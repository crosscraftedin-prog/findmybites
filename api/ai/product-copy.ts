import { ProductCopyError, generateProductCopy } from '../_lib/productAiWriter.js';
import { guardProductCopyRequest } from '../_lib/aiGuards.js';

interface VercelRequestLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  setHeader?: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const guarded = await guardProductCopyRequest(req.headers, req.body);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds && res.setHeader) {
        res.setHeader('Retry-After', String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }

    const result = await generateProductCopy(guarded.data);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[/api/ai/product-copy] Error:', err);
    const httpStatus =
      err instanceof ProductCopyError && err.httpStatus >= 400 ? err.httpStatus : 503;
    const message =
      err instanceof ProductCopyError
        ? err.message
        : 'AI Writer could not generate copy right now. Please try again.';
    return res.status(httpStatus).json({ error: message });
  }
}
