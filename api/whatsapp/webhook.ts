import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';
import {
  isLoyaltyModuleEnabled,
  recordMetaWebhookPayload,
  verifyMetaWebhookSignature,
} from '../_lib/loyaltyApi.js';
import { isRootAdmin, verifyFirebaseIdToken } from '../_lib/supabaseApi.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

type ReqLike = IncomingMessage & {
  query?: unknown;
  rawBody?: string;
  body?: unknown;
};

async function isVerifiedAdminRequest(req: ReqLike): Promise<boolean> {
  const rawAuth = req.headers.authorization;
  const header = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!header || !header.startsWith('Bearer ')) return false;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return false;
  try {
    const decoded = await verifyFirebaseIdToken(token);
    return isRootAdmin(decoded);
  } catch {
    return false;
  }
}

async function readRawBody(req: ReqLike): Promise<string> {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (req.readableEnded) {
    if (typeof req.body === 'string') return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    return '';
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 2 * 1024 * 1024) {
      throw new Error('Webhook payload too large.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function getSupabaseLazy() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default async function handler(req: ReqLike, res: ServerResponse) {
  if (!isLoyaltyModuleEnabled()) {
    const isAdmin = await isVerifiedAdminRequest(req);
    if (!isAdmin) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Not found.' }));
      return;
    }
  }

  const method = (req.method || 'GET').toUpperCase();
  const parsedUrl = new URL(req.url || '/api/whatsapp/webhook', 'http://localhost');

  if (method === 'GET') {
    const mode = parsedUrl.searchParams.get('hub.mode') || '';
    const token = parsedUrl.searchParams.get('hub.verify_token') || '';
    const challenge = parsedUrl.searchParams.get('hub.challenge') || '';
    const expectedToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

    if (!expectedToken) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN not configured.' }));
      return;
    }

    const a = Buffer.from(token);
    const b = Buffer.from(expectedToken);
    if (mode === 'subscribe' && a.length === b.length && crypto.timingSafeEqual(a, b)) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(challenge);
      return;
    }

    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Webhook verification failed.' }));
    return;
  }

  if (method === 'POST') {
    try {
      const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
      const rawBody = await readRawBody(req);
      const sigHeader = req.headers['x-hub-signature-256'];
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!appSecret) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'WHATSAPP_APP_SECRET not configured.' }));
        return;
      }

      if (!verifyMetaWebhookSignature(rawBody, sig, appSecret)) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Invalid X-Hub-Signature-256 signature.' }));
        return;
      }

      const payload = rawBody.trim() ? JSON.parse(rawBody) : {};
      await recordMetaWebhookPayload(getSupabaseLazy, payload);

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true }));
      return;
    } catch (err) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number' &&
        (err as { status: number }).status === 503
          ? 503
          : 400;
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error:
            status === 503
              ? err instanceof Error
                ? err.message
                : 'Loyalty private storage is not configured.'
              : 'Malformed webhook payload.',
        })
      );
      return;
    }
  }

  res.statusCode = 405;
  res.end('Method Not Allowed');
}
