import type { IncomingMessage, ServerResponse } from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isLoyaltyModuleEnabled, recordMetaWebhookPayload } from '../_lib/loyaltyApi.js';
import {
  getWhatsAppEnvValue,
  processWhatsAppWebhookPayload,
  recordWhatsAppWebhookSignatureRejection,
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
  rawBodyBuffer?: Buffer;
  body?: unknown;
};

async function readRawBodyBuffer(req: ReqLike): Promise<Buffer> {
  if (Buffer.isBuffer(req.rawBodyBuffer)) return req.rawBodyBuffer;
  if (typeof req.rawBody === 'string') return Buffer.from(req.rawBody, 'utf8');
  if (req.readableEnded) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
    return Buffer.alloc(0);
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
  return Buffer.concat(chunks);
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
      const appSecret = getWhatsAppEnvValue('WHATSAPP_APP_SECRET');
      if (!appSecret) {
        console.warn('[WhatsAppWebhook] Rejected 503: WHATSAPP_APP_SECRET missing.');
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'WHATSAPP_APP_SECRET not configured.' }));
        return;
      }

      const rawBuffer = await readRawBodyBuffer(req);
      const rawBody = rawBuffer.toString('utf8');
      const sigHeader = req.headers['x-hub-signature-256'];
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const supabase = getSupabaseIfConfigured();

      if (!verifyWhatsAppWebhookSignature(rawBuffer, sig, appSecret)) {
        const hasSig = Boolean(sig && sig.trim());
        console.warn(
          `[WhatsAppWebhook] Rejected 401: signature mismatch (hasSig=${hasSig}, bytes=${rawBuffer.length})`
        );
        await recordWhatsAppWebhookSignatureRejection(supabase, {
          hasSignatureHeader: hasSig,
          bodyBytes: rawBuffer.length,
        });
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Invalid X-Hub-Signature-256 signature.' }));
        return;
      }

      const payload = rawBody.trim() ? JSON.parse(rawBody) : {};

      // Store minimal event log, process STOP/START, coexistence echoes, and keyword replies
      const summary = await processWhatsAppWebhookPayload(supabase, payload);
      console.log(
        `[WhatsAppWebhook] 200 processed: events=${summary.eventsRecorded} replies=${summary.keywordRepliesTriggered} optOuts=${summary.optOutsUpdated} mktOptIns=${summary.marketingOptInsUpdated}`
      );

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
