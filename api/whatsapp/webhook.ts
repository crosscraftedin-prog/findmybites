import type { IncomingMessage, ServerResponse } from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isLoyaltyModuleEnabled, recordMetaWebhookPayload } from '../_lib/loyaltyApi.js';
import {
  processWhatsAppWebhookPayload,
  scrubWhatsAppSecrets,
  verifyWhatsAppWebhookChallenge,
  verifyWhatsAppWebhookSignature,
} from '../_lib/whatsappCloudApi.js';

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

function getSupabaseIfConfigured(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseLazyForLoyalty(): SupabaseClient {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default async function handler(req: ReqLike, res: ServerResponse) {
  const method = (req.method || 'GET').toUpperCase();
  const parsedUrl = new URL(req.url || '/api/whatsapp/webhook', 'http://localhost');

  if (method === 'GET') {
    const mode = parsedUrl.searchParams.get('hub.mode');
    const token = parsedUrl.searchParams.get('hub.verify_token');
    const challenge = parsedUrl.searchParams.get('hub.challenge');

    const result = verifyWhatsAppWebhookChallenge(mode, token, challenge);
    if (result.status === 200) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(result.challenge);
      return;
    }

    res.statusCode = result.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: result.error }));
    return;
  }

  if (method === 'POST') {
    try {
      const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
      if (!appSecret) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'WHATSAPP_APP_SECRET not configured.' }));
        return;
      }

      const rawBody = await readRawBody(req);
      const sigHeader = req.headers['x-hub-signature-256'];
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!verifyWhatsAppWebhookSignature(rawBody, sig, appSecret)) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Invalid X-Hub-Signature-256 signature.' }));
        return;
      }

      const payload = rawBody.trim() ? JSON.parse(rawBody) : {};
      const supabase = getSupabaseIfConfigured();

      // Store minimal event log & process STOP/START opt-out keywords
      await processWhatsAppWebhookPayload(supabase, payload);

      // Preserve optional Loyalty module webhook forwarding without blocking or failing 200 OK
      if (isLoyaltyModuleEnabled()) {
        void recordMetaWebhookPayload(getSupabaseLazyForLoyalty, payload).catch((err) => {
          console.warn(
            '[WhatsAppWebhook] Optional loyalty forward skipped:',
            scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
          );
        });
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true }));
      return;
    } catch (err) {
      console.warn(
        '[WhatsAppWebhook] Request rejected:',
        scrubWhatsAppSecrets(err instanceof Error ? err.message : 'Malformed payload')
      );
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Malformed webhook payload.' }));
      return;
    }
  }

  res.statusCode = 405;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Method Not Allowed' }));
}
