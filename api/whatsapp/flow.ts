import type { IncomingMessage, ServerResponse } from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  scrubWhatsAppSecrets,
  verifyWhatsAppWebhookSignature,
} from '../_lib/whatsappCloudApi.js';
import {
  decryptWhatsAppFlowRequest,
  encryptWhatsAppFlowResponse,
  getFlowPrivateKeyPem,
  handleWhatsAppFlowAction,
  type EncryptedFlowPayload,
} from '../_lib/whatsappFlowApi.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

type ReqLike = IncomingMessage & {
  rawBody?: string;
  body?: unknown;
};

async function readRawBody(req: ReqLike): Promise<string> {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (req.readableEnded) {
    if (typeof req.body === 'string') return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
    return '';
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024 * 1024) {
      throw Object.assign(new Error('Flow payload too large.'), { status: 413 });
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

export default async function handler(req: ReqLike, res: ServerResponse) {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  // Fail closed when required server secrets are missing
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
  const privateKeyPem = getFlowPrivateKeyPem();
  if (!appSecret || !privateKeyPem) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'WhatsApp Flow endpoint is not configured.' }));
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const sigHeader = req.headers['x-hub-signature-256'];
    const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

    if (!verifyWhatsAppWebhookSignature(rawBody, sig, appSecret)) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Invalid X-Hub-Signature-256 signature.' }));
      return;
    }

    const parsed = rawBody.trim() ? (JSON.parse(rawBody) as EncryptedFlowPayload) : null;
    if (
      !parsed ||
      typeof parsed.encrypted_aes_key !== 'string' ||
      typeof parsed.encrypted_flow_data !== 'string' ||
      typeof parsed.initial_vector !== 'string'
    ) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Invalid encrypted Flow payload.' }));
      return;
    }

    const { decryptedBody, aesKeyBuffer, initialVectorBuffer } = decryptWhatsAppFlowRequest(parsed);
    const supabase = getSupabaseIfConfigured();

    const flowResponse = await handleWhatsAppFlowAction(decryptedBody, { supabase });
    const encryptedResponseBase64 = encryptWhatsAppFlowResponse(
      flowResponse,
      aesKeyBuffer,
      initialVectorBuffer
    );

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(encryptedResponseBase64);
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    // Never log keys, passphrases, tokens, or decrypted PII
    console.error(
      '[WhatsAppFlow] Error status',
      status,
      scrubWhatsAppSecrets(err instanceof Error ? err.message : 'Flow processing error')
    );
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: status === 421 ? 'Flow decryption failed.' : 'Flow endpoint error.',
      })
    );
  }
}
