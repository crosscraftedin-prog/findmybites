import type { IncomingMessage, ServerResponse } from 'http';
import { createSupabaseApiRouter, type ApiRequest, type ApiResponse } from './_lib/supabaseApi.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const apiRouter = createSupabaseApiRouter();
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB

type VercelRequestLike = IncomingMessage & {
  body?: unknown;
  query?: Record<string, unknown>;
};

type VercelResponseLike = ServerResponse & {
  status?: (code: number) => VercelResponseLike;
  json?: (payload: unknown) => unknown;
};

async function readJsonBody(
  req: VercelRequestLike,
  requireExactRawBytes = false
): Promise<{ body: unknown; rawBody?: string }> {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { body: {}, rawBody: '' };
  }

  // Always prefer reading exact raw bytes from the incoming stream when still readable
  if (!req.readableEnded) {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        throw Object.assign(new Error('Request payload exceeds 12MB limit.'), { status: 413 });
      }
      chunks.push(buf);
    }

    if (chunks.length > 0) {
      const rawOriginal = Buffer.concat(chunks).toString('utf8');
      const raw = rawOriginal.trim();
      if (!raw) return { body: {}, rawBody: rawOriginal };
      try {
        return { body: JSON.parse(raw), rawBody: rawOriginal };
      } catch {
        throw Object.assign(new Error('Invalid JSON request body.'), { status: 400 });
      }
    }
  }

  // Fallback only if runtime already consumed stream into req.body
  try {
    const existing = req.body;
    if (existing !== undefined && existing !== null) {
      if (typeof existing === 'string') {
        const trimmed = existing.trim();
        return { body: trimmed ? JSON.parse(trimmed) : {}, rawBody: existing };
      }
      if (Buffer.isBuffer(existing)) {
        const text = existing.toString('utf8');
        const trimmed = text.trim();
        return { body: trimmed ? JSON.parse(trimmed) : {}, rawBody: text };
      }
      if (typeof existing === 'object') {
        if (requireExactRawBytes) {
          throw Object.assign(
            new Error(
              'Raw request body unavailable for webhook signature verification. Ensure bodyParser is disabled.'
            ),
            { status: 400 }
          );
        }
        return { body: existing, rawBody: '' };
      }
    }
  } catch (err) {
    if (requireExactRawBytes) throw err;
  }

  return { body: {}, rawBody: '' };
}

function createApiResponse(res: VercelResponseLike): ApiResponse {
  let statusCode = res.statusCode || 200;
  const wrapped: ApiResponse = {
    get headersSent() {
      return res.headersSent;
    },
    status(code: number) {
      statusCode = code;
      res.statusCode = code;
      return wrapped;
    },
    json(payload: unknown) {
      if (!res.headersSent) {
        res.statusCode = statusCode;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(payload));
      }
      return wrapped;
    },
  };
  return wrapped;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  const apiRes = createApiResponse(res);
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');

    let targetPath = parsed.pathname;
    const subpath = parsed.searchParams.get('__subpath');
    const rewritePath = parsed.searchParams.get('path');
    if (subpath !== null) {
      parsed.searchParams.delete('__subpath');
      targetPath = `/${subpath.replace(/^\/+/, '')}`;
    } else if (rewritePath !== null) {
      parsed.searchParams.delete('path');
      targetPath = `/${rewritePath.replace(/^\/+/, '')}`;
    } else if (targetPath === '/api/db' || targetPath.startsWith('/api/db/')) {
      targetPath = targetPath.slice('/api/db'.length) || '/';
    }

    const query: Record<string, string> = {};
    parsed.searchParams.forEach((v, k) => {
      if (k !== '__subpath' && k !== 'path') query[k] = v;
    });
    const remainingQs = parsed.searchParams.toString();
    const normalizedUrl = `${targetPath}${remainingQs ? `?${remainingQs}` : ''}`;

    const isWebhookRoute =
      targetPath === '/payments/razorpay/webhook' ||
      targetPath === '/subscriptions/razorpay/webhook';
    const { body, rawBody } = await readJsonBody(req, isWebhookRoute);
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : undefined) ||
      req.socket?.remoteAddress ||
      'unknown';

    const apiReq: ApiRequest = {
      method: (req.method || 'GET').toUpperCase(),
      url: normalizedUrl,
      headers: (req.headers || {}) as Record<string, string | string[] | undefined>,
      params: {},
      query,
      body,
      rawBody,
      ip,
    };

    await apiRouter.handle(apiReq, apiRes);
  } catch (err) {
    console.error('[Vercel /api/db error]:', err);
    if (!apiRes.headersSent) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      apiRes.status(status).json({
        error: status === 413 ? 'Request payload too large.' : 'Unexpected server error.',
      });
    }
  }
}
