import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkServerlessRateLimit, hashRateLimitKey } from './rateLimit.ts';
import { sendAdminAlert } from './alerts.ts';
import {
  normalizeIndianE164,
  notifyWhatsAppTrigger,
  scrubWhatsAppSecrets,
} from './whatsappCloudApi.ts';

export const WHATSAPP_FLOW_OFFER_TEXT =
  'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.';

export const WHATSAPP_FLOW_CATEGORIES = [
  'Bakers & Cakes',
  'Home Food',
  'Catering',
  'Party/Event Services',
  'Other',
] as const;

export type WhatsAppFlowCategory = (typeof WHATSAPP_FLOW_CATEGORIES)[number];

export const WHATSAPP_FLOW_EGGLESS_OPTIONS = ['yes', 'no', 'not_applicable'] as const;
export type WhatsAppFlowEgglessChoice = (typeof WHATSAPP_FLOW_EGGLESS_OPTIONS)[number];

const ORDERING_CONFIG_LINK_ID = '__fmb_ordering_config__';
const UTM_ATTRIBUTION_LINK_ID = '__fmb_utm_attribution__';
const WHATSAPP_FLOW_META_LINK_ID = '__fmb_wa_flow_meta__';

const SPAM_URL_RE = /\b(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|in|net|org|xyz|io|co|me|ly|link))\b/i;

export interface FlowTokenPayload {
  phone?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  iat?: number;
}

export interface FlowPublicKeyInspection {
  configured: boolean;
  pemValid: boolean;
  canonicalPem: string;
  keyLength: number;
  keyType: string | null;
  modulusBits: number | null;
  keyFingerprint: string | null;
  validationError: string | null;
}

export interface WhatsAppFlowConfigStatus {
  privateKeyConfigured: boolean;
  publicKeyConfigured: boolean;
  appSecretConfigured: boolean;
  flowIdConfigured: boolean;
  ready: boolean;
}

function stripSurroundingQuotes(raw: string): string {
  let out = String(raw || '').trim();
  while (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith("'") && out.endsWith("'")))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

function wrapBase6464(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += 64) {
    lines.push(clean.slice(i, i + 64));
  }
  return lines.join('\n');
}

export function normalizePemEnvValue(raw: string, defaultLabel: 'PUBLIC KEY' | 'PRIVATE KEY'): string {
  let s = stripSurroundingQuotes(raw);
  if (!s) return '';
  // Normalize Windows CRLF and literal escaped \n / \\n sequences
  s = s
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .trim();

  // Reconstruct canonical 64-char-wrapped PEM even if an env UI flattened newlines into spaces
  const pemMatch = s.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]+?)-----END ([A-Z0-9 ]+)-----/);
  if (pemMatch) {
    const label = pemMatch[1].trim();
    const body = wrapBase6464(pemMatch[2]);
    return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
  }

  // If raw base64 was pasted without BEGIN/END headers, wrap with default PEM markers for crypto validation
  const compact = s.replace(/\s+/g, '');
  if (compact.length >= 128 && /^[A-Za-z0-9+/=]+$/.test(compact)) {
    return `-----BEGIN ${defaultLabel}-----\n${wrapBase6464(compact)}\n-----END ${defaultLabel}-----`;
  }

  return s;
}

export function getFlowPrivateKeyPem(): string {
  return normalizePemEnvValue(process.env.WHATSAPP_FLOW_PRIVATE_KEY || '', 'PRIVATE KEY');
}

export function getFlowPublicKeyPem(): string {
  return normalizePemEnvValue(process.env.WHATSAPP_FLOW_PUBLIC_KEY || '', 'PUBLIC KEY');
}

export function inspectFlowPublicKeyPem(rawOverride?: string): FlowPublicKeyInspection {
  const raw = rawOverride !== undefined ? rawOverride : process.env.WHATSAPP_FLOW_PUBLIC_KEY || '';
  const normalized = normalizePemEnvValue(raw, 'PUBLIC KEY');
  if (!normalized) {
    return {
      configured: false,
      pemValid: false,
      canonicalPem: '',
      keyLength: 0,
      keyType: null,
      modulusBits: null,
      keyFingerprint: null,
      validationError: 'Flow public key is not configured on the server.',
    };
  }

  if (
    !/^-----BEGIN [A-Z0-9 ]*PUBLIC KEY-----\n[\s\S]+\n-----END [A-Z0-9 ]*PUBLIC KEY-----$/.test(
      normalized
    )
  ) {
    return {
      configured: true,
      pemValid: false,
      canonicalPem: '',
      keyLength: normalized.length,
      keyType: null,
      modulusBits: null,
      keyFingerprint: null,
      validationError:
        'Flow public key is missing valid BEGIN PUBLIC KEY / END PUBLIC KEY PEM boundaries.',
    };
  }

  try {
    const keyObj = crypto.createPublicKey(normalized);
    if (keyObj.type !== 'public') {
      return {
        configured: true,
        pemValid: false,
        canonicalPem: '',
        keyLength: normalized.length,
        keyType: keyObj.type,
        modulusBits: null,
        keyFingerprint: null,
        validationError: 'Configured PEM is not a public key.',
      };
    }

    const asymType = keyObj.asymmetricKeyType || null;
    const modulusBits =
      typeof keyObj.asymmetricKeyDetails?.modulusLength === 'number'
        ? keyObj.asymmetricKeyDetails.modulusLength
        : null;
    const der = keyObj.export({ type: 'spki', format: 'der' }) as Buffer;
    const keyFingerprint = `sha256:${crypto.createHash('sha256').update(der).digest('hex').slice(0, 16)}`;
    const canonicalPem = String(keyObj.export({ type: 'spki', format: 'pem' })).trim();

    if (asymType !== 'rsa' || modulusBits !== 2048) {
      return {
        configured: true,
        pemValid: false,
        canonicalPem: '',
        keyLength: canonicalPem.length,
        keyType: asymType,
        modulusBits,
        keyFingerprint,
        validationError: `Flow public key must be an RSA 2048-bit public key (found ${asymType || 'unknown'}${modulusBits ? `-${modulusBits}` : ''}).`,
      };
    }

    return {
      configured: true,
      pemValid: true,
      canonicalPem,
      keyLength: canonicalPem.length,
      keyType: 'rsa',
      modulusBits: 2048,
      keyFingerprint,
      validationError: null,
    };
  } catch {
    return {
      configured: true,
      pemValid: false,
      canonicalPem: '',
      keyLength: normalized.length,
      keyType: null,
      modulusBits: null,
      keyFingerprint: null,
      validationError:
        'Flow public key could not be parsed as a valid RSA 2048 PEM public key. Verify the full PEM was copied cleanly without truncation.',
    };
  }
}

export function getWhatsAppFlowConfigStatus(): WhatsAppFlowConfigStatus {
  const privateKeyConfigured = Boolean(getFlowPrivateKeyPem());
  const publicKeyConfigured = Boolean(getFlowPublicKeyPem());
  const appSecretConfigured = Boolean(stripSurroundingQuotes(process.env.WHATSAPP_APP_SECRET || ''));
  const flowIdConfigured = Boolean(stripSurroundingQuotes(process.env.WHATSAPP_FLOW_ID || ''));
  return {
    privateKeyConfigured,
    publicKeyConfigured,
    appSecretConfigured,
    flowIdConfigured,
    ready: privateKeyConfigured && appSecretConfigured,
  };
}

export function getFlowPrivateKeyPassphrase(): string | undefined {
  const raw = stripSurroundingQuotes(process.env.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE || '');
  return raw || undefined;
}

export interface ScrubbedMetaErrorDetail {
  message?: string;
  type?: string;
  code?: number | string;
  error_subcode?: number | string;
  details?: string;
  fbtrace_id?: string;
}

export interface SignFlowPublicKeyDiagnostics {
  phoneIdLast4: string;
  keyLength: number;
  pemValid: boolean;
  modulusBits: number | null;
  keyFingerprint: string | null;
  graphVersion: string;
  contentType: string;
  fieldName: string;
}

export interface SignFlowPublicKeyResult {
  ok: boolean;
  httpStatus: number;
  signatureStatus?: string;
  error?: string;
  metaError?: ScrubbedMetaErrorDetail;
  diagnostics?: SignFlowPublicKeyDiagnostics;
}

const META_FLOW_ENCRYPTION_GRAPH_VERSION = 'v27.0';

function extractSafeMetaError(
  payload: Record<string, unknown>,
  fallback: string
): { summary: string; detail: ScrubbedMetaErrorDetail } {
  const errObj = payload.error as Record<string, unknown> | undefined;
  const errData =
    errObj?.error_data && typeof errObj.error_data === 'object'
      ? (errObj.error_data as Record<string, unknown>)
      : undefined;

  const cleanStr = (v: unknown, maxLen = 280): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const trimmed = scrubWhatsAppSecrets(v).trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };
  const cleanCode = (v: unknown): number | string | undefined => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) return scrubWhatsAppSecrets(v.trim()).slice(0, 40);
    return undefined;
  };

  const detail: ScrubbedMetaErrorDetail = {
    ...(cleanStr(errObj?.message) ? { message: cleanStr(errObj?.message) } : {}),
    ...(cleanStr(errObj?.type, 80) ? { type: cleanStr(errObj?.type, 80) } : {}),
    ...(cleanCode(errObj?.code) !== undefined ? { code: cleanCode(errObj?.code) } : {}),
    ...(cleanCode(errObj?.error_subcode) !== undefined
      ? { error_subcode: cleanCode(errObj?.error_subcode) }
      : {}),
    ...(cleanStr(errData?.details || errObj?.error_user_msg, 320)
      ? { details: cleanStr(errData?.details || errObj?.error_user_msg, 320) }
      : {}),
    ...(cleanStr(errObj?.fbtrace_id, 80) ? { fbtrace_id: cleanStr(errObj?.fbtrace_id, 80) } : {}),
  };

  const parts: string[] = [];
  if (detail.message) parts.push(detail.message);
  if (detail.type) parts.push(`[${detail.type}]`);
  if (detail.code !== undefined) parts.push(`code=${detail.code}`);
  if (detail.error_subcode !== undefined) parts.push(`subcode=${detail.error_subcode}`);
  if (detail.details) parts.push(`details: ${detail.details}`);
  if (detail.fbtrace_id) parts.push(`fbtrace_id=${detail.fbtrace_id}`);

  const summary = scrubWhatsAppSecrets(parts.join(' · ').trim() || fallback).slice(0, 500);
  return { summary, detail };
}

/**
 * Admin-only one-off helper to upload & verify the WhatsApp Flow RSA public key with Meta:
 * 1) POST https://graph.facebook.com/v27.0/{WHATSAPP_PHONE_NUMBER_ID}/whatsapp_business_encryption
 *    Content-Type: application/x-www-form-urlencoded, single field: business_public_key
 * 2) GET  https://graph.facebook.com/v27.0/{WHATSAPP_PHONE_NUMBER_ID}/whatsapp_business_encryption
 * Fails closed if any required env var is missing; NEVER logs or returns tokens, private keys, or public keys.
 */
export async function signWhatsAppFlowPublicKey(opts: {
  fetchImpl?: typeof fetch;
} = {}): Promise<SignFlowPublicKeyResult> {
  const accessToken = stripSurroundingQuotes(process.env.WHATSAPP_ACCESS_TOKEN || '');
  const phoneNumberId = stripSurroundingQuotes(process.env.WHATSAPP_PHONE_NUMBER_ID || '');
  const keyInspection = inspectFlowPublicKeyPem();
  const phoneIdLast4 = phoneNumberId.length >= 4 ? phoneNumberId.slice(-4) : phoneNumberId || 'none';

  const diagnostics: SignFlowPublicKeyDiagnostics = {
    phoneIdLast4,
    keyLength: keyInspection.keyLength,
    pemValid: keyInspection.pemValid,
    modulusBits: keyInspection.modulusBits,
    keyFingerprint: keyInspection.keyFingerprint,
    graphVersion: META_FLOW_ENCRYPTION_GRAPH_VERSION,
    contentType: 'application/x-www-form-urlencoded',
    fieldName: 'business_public_key',
  };

  console.info(
    `[WhatsAppFlow] signPublicKey preflight: phoneIdLast4=${phoneIdLast4} keyLength=${keyInspection.keyLength} pemValid=${keyInspection.pemValid ? 'yes' : 'no'} modulusBits=${keyInspection.modulusBits ?? 'none'} fingerprint=${keyInspection.keyFingerprint || 'none'}`
  );

  if (!accessToken || !phoneNumberId || !keyInspection.configured) {
    return {
      ok: false,
      httpStatus: 503,
      error:
        'Required server credentials are not configured. Set the WhatsApp access token, phone number ID, and Flow public key on the server first.',
      diagnostics,
    };
  }

  if (!/^\d{5,30}$/.test(phoneNumberId)) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Configured WhatsApp phone number ID is not a valid numeric ID.',
      diagnostics,
    };
  }

  if (!keyInspection.pemValid || !keyInspection.canonicalPem) {
    return {
      ok: false,
      httpStatus: 400,
      error:
        keyInspection.validationError ||
        'Configured Flow public key is not a valid RSA 2048 PEM public key.',
      diagnostics,
    };
  }

  const fetchImpl = opts.fetchImpl || fetch;
  const endpointUrl = `https://graph.facebook.com/${META_FLOW_ENCRYPTION_GRAPH_VERSION}/${phoneNumberId}/whatsapp_business_encryption`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    // Strictly x-www-form-urlencoded with single field business_public_key and no extra params
    const formParams = new URLSearchParams();
    formParams.set('business_public_key', keyInspection.canonicalPem);
    const formBody = formParams.toString();

    const postRes = await fetchImpl(endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formBody,
      signal: controller.signal,
    });

    let postJson: Record<string, unknown> = {};
    try {
      postJson = (await postRes.json()) as Record<string, unknown>;
    } catch {
      postJson = {};
    }

    if (!postRes.ok || postJson.success === false) {
      const parsedErr = extractSafeMetaError(
        postJson,
        `Meta Graph API rejected public key upload (HTTP ${postRes.status}).`
      );
      console.warn(
        `[WhatsAppFlow] signPublicKey POST failed: phoneIdLast4=${phoneIdLast4} http=${postRes.status} code=${parsedErr.detail.code ?? 'none'} subcode=${parsedErr.detail.error_subcode ?? 'none'} fbtrace=${parsedErr.detail.fbtrace_id || 'none'}`
      );
      return {
        ok: false,
        httpStatus: postRes.status >= 400 ? postRes.status : 502,
        error: parsedErr.summary,
        metaError: parsedErr.detail,
        diagnostics,
      };
    }

    const getRes = await fetchImpl(endpointUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: controller.signal,
    });

    let getJson: Record<string, unknown> = {};
    try {
      getJson = (await getRes.json()) as Record<string, unknown>;
    } catch {
      getJson = {};
    }

    if (!getRes.ok) {
      const parsedErr = extractSafeMetaError(
        getJson,
        `Uploaded public key, but status check failed (HTTP ${getRes.status}).`
      );
      return {
        ok: false,
        httpStatus: getRes.status >= 400 ? getRes.status : 502,
        error: parsedErr.summary,
        metaError: parsedErr.detail,
        diagnostics,
      };
    }

    const dataArr = Array.isArray(getJson.data)
      ? (getJson.data as Array<Record<string, unknown>>)
      : [];
    const rawStatus =
      typeof dataArr[0]?.business_public_key_signature_status === 'string'
        ? dataArr[0].business_public_key_signature_status
        : typeof getJson.business_public_key_signature_status === 'string'
          ? getJson.business_public_key_signature_status
          : '';
    const signatureStatus = rawStatus
      .replace(/[^A-Za-z0-9_-]/g, '')
      .toUpperCase()
      .slice(0, 40);

    if (signatureStatus === 'VALID') {
      return {
        ok: true,
        httpStatus: 200,
        signatureStatus: 'VALID',
        diagnostics,
      };
    }

    return {
      ok: false,
      httpStatus: 502,
      signatureStatus: signatureStatus || 'UNKNOWN',
      error: `Public key uploaded, but Meta signature status returned "${signatureStatus || 'UNKNOWN'}" instead of VALID.`,
      diagnostics,
    };
  } catch (err) {
    const safeMsg = scrubWhatsAppSecrets(
      err instanceof Error ? err.message : 'Network error communicating with Meta Graph API.'
    ).slice(0, 260);
    return {
      ok: false,
      httpStatus: 502,
      error: safeMsg,
      diagnostics,
    };
  } finally {
    clearTimeout(timer);
  }
}

function getFlowTokenHmacKey(): string {
  return (
    (process.env.WHATSAPP_APP_SECRET || '').trim() ||
    (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim()
  );
}

/**
 * Signs a compact flow_token so the Flow endpoint can safely prefill sender WhatsApp number
 * and capture UTM fields without trusting unsigned client input.
 */
export function createSignedFlowToken(payload: FlowTokenPayload): string {
  const secret = getFlowTokenHmacKey();
  const cleanPayload: FlowTokenPayload = {
    ...(payload.phone ? { phone: payload.phone } : {}),
    ...(payload.utm_source ? { utm_source: sanitizeText(payload.utm_source, 40) } : {}),
    ...(payload.utm_medium ? { utm_medium: sanitizeText(payload.utm_medium, 40) } : {}),
    ...(payload.utm_campaign ? { utm_campaign: sanitizeText(payload.utm_campaign, 60) } : {}),
    ...(payload.utm_content ? { utm_content: sanitizeText(payload.utm_content, 60) } : {}),
    iat: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(cleanPayload), 'utf8').toString('base64url');
  if (!secret) {
    return `fmb_v0.${encoded}`;
  }
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url').slice(0, 24);
  return `fmb_v1.${encoded}.${sig}`;
}

export function parseFlowToken(rawToken: unknown): FlowTokenPayload {
  const token = String(rawToken || '').trim();
  if (!token) return {};

  // Signed v1 format: fmb_v1.<base64url>.<sig>
  if (token.startsWith('fmb_v1.')) {
    const parts = token.split('.');
    if (parts.length !== 3) return {};
    const [, encoded, providedSig] = parts;
    const secret = getFlowTokenHmacKey();
    if (!secret) return {};
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url')
      .slice(0, 24);
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return {};
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as FlowTokenPayload;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  // Fallback query-style UTM parsing in Meta campaign flow_tokens (e.g. "utm_source=ig&utm_campaign=hyd")
  if (token.includes('=')) {
    try {
      const sp = new URLSearchParams(token);
      const out: FlowTokenPayload = {};
      const utmSource = sp.get('utm_source');
      const utmMedium = sp.get('utm_medium');
      const utmCampaign = sp.get('utm_campaign');
      const utmContent = sp.get('utm_content');
      if (utmSource) out.utm_source = sanitizeText(utmSource, 40);
      if (utmMedium) out.utm_medium = sanitizeText(utmMedium, 40);
      if (utmCampaign) out.utm_campaign = sanitizeText(utmCampaign, 60);
      if (utmContent) out.utm_content = sanitizeText(utmContent, 60);
      return out;
    } catch {
      return {};
    }
  }

  return {};
}

export interface EncryptedFlowPayload {
  encrypted_aes_key: string;
  encrypted_flow_data: string;
  initial_vector: string;
}

export interface DecryptedFlowRequest {
  decryptedBody: Record<string, unknown>;
  aesKeyBuffer: Buffer;
  initialVectorBuffer: Buffer;
}

/**
 * Decrypts Meta WhatsApp Flows Data Exchange request using RSA-OAEP-SHA256 + AES-128-GCM.
 * Never logs private keys, passphrases, AES keys, or decrypted payloads.
 */
export function decryptWhatsAppFlowRequest(
  body: EncryptedFlowPayload,
  privateKeyPemOverride?: string,
  passphraseOverride?: string
): DecryptedFlowRequest {
  const privateKeyPem = (privateKeyPemOverride ?? getFlowPrivateKeyPem()).trim();
  if (!privateKeyPem) {
    throw Object.assign(new Error('WHATSAPP_FLOW_PRIVATE_KEY is not configured.'), {
      status: 503,
    });
  }

  const encryptedAesKey = Buffer.from(String(body.encrypted_aes_key || ''), 'base64');
  const initialVectorBuffer = Buffer.from(String(body.initial_vector || ''), 'base64');
  const encryptedFlowData = Buffer.from(String(body.encrypted_flow_data || ''), 'base64');

  if (encryptedAesKey.length === 0 || initialVectorBuffer.length < 12 || encryptedFlowData.length <= 16) {
    throw Object.assign(new Error('Invalid encrypted flow payload.'), { status: 421 });
  }

  const passphrase = passphraseOverride ?? getFlowPrivateKeyPassphrase();
  let aesKeyBuffer: Buffer;
  try {
    aesKeyBuffer = crypto.privateDecrypt(
      {
        key: privateKeyPem,
        ...(passphrase ? { passphrase } : {}),
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      encryptedAesKey
    );
  } catch {
    throw Object.assign(new Error('Failed to decrypt flow AES key.'), { status: 421 });
  }

  const TAG_LENGTH = 16;
  const encryptedBody = encryptedFlowData.subarray(0, encryptedFlowData.length - TAG_LENGTH);
  const authTag = encryptedFlowData.subarray(encryptedFlowData.length - TAG_LENGTH);

  const cipherAlg = aesKeyBuffer.length === 32 ? 'aes-256-gcm' : 'aes-128-gcm';
  try {
    const decipher = crypto.createDecipheriv(cipherAlg, aesKeyBuffer, initialVectorBuffer);
    decipher.setAuthTag(authTag);
    const decryptedJson = Buffer.concat([decipher.update(encryptedBody), decipher.final()]).toString(
      'utf8'
    );
    const decryptedBody = JSON.parse(decryptedJson) as Record<string, unknown>;
    return { decryptedBody, aesKeyBuffer, initialVectorBuffer };
  } catch {
    throw Object.assign(new Error('Failed to decrypt flow data.'), { status: 421 });
  }
}

/**
 * Encrypts Meta WhatsApp Flows Data Exchange response using AES-GCM with bitwise-inverted IV.
 */
export function encryptWhatsAppFlowResponse(
  response: Record<string, unknown>,
  aesKeyBuffer: Buffer,
  initialVectorBuffer: Buffer
): string {
  const flippedIv = Buffer.alloc(initialVectorBuffer.length);
  for (let i = 0; i < initialVectorBuffer.length; i += 1) {
    flippedIv[i] = initialVectorBuffer[i] ^ 0xff;
  }

  const cipherAlg = aesKeyBuffer.length === 32 ? 'aes-256-gcm' : 'aes-128-gcm';
  const cipher = crypto.createCipheriv(cipherAlg, aesKeyBuffer, flippedIv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(response), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return encrypted.toString('base64');
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isSpammyText(val: string): boolean {
  if (!val) return false;
  if (SPAM_URL_RE.test(val)) return true;
  if (/(.)\1{9,}/.test(val)) return true;
  return false;
}

function mapCategoryToMarketplace(cat: WhatsAppFlowCategory): {
  category: string;
  marketplace: 'food' | 'party';
} {
  switch (cat) {
    case 'Bakers & Cakes':
      return { category: 'Bakers & Cakes', marketplace: 'food' };
    case 'Home Food':
      return { category: 'Home Chefs & Tiffins', marketplace: 'food' };
    case 'Catering':
      return { category: 'Catering & Live Counters', marketplace: 'party' };
    case 'Party/Event Services':
      return { category: 'Balloon & Theme Decorators', marketplace: 'party' };
    default:
      return { category: 'Other', marketplace: 'food' };
  }
}

function normalizeCategoryInput(raw: unknown): WhatsAppFlowCategory {
  const s = sanitizeText(raw, 40);
  if ((WHATSAPP_FLOW_CATEGORIES as readonly string[]).includes(s)) {
    return s as WhatsAppFlowCategory;
  }
  const lower = s.toLowerCase();
  if (lower.includes('bak') || lower.includes('cake')) return 'Bakers & Cakes';
  if (lower.includes('home') || lower.includes('food') || lower.includes('tiffin')) return 'Home Food';
  if (lower.includes('cater')) return 'Catering';
  if (lower.includes('party') || lower.includes('event') || lower.includes('decor')) {
    return 'Party/Event Services';
  }
  return 'Other';
}

function normalizeEgglessInput(raw: unknown): WhatsAppFlowEgglessChoice {
  const lower = sanitizeText(raw, 24).toLowerCase();
  if (lower === 'yes' || lower === 'eggless' || lower === 'true') return 'yes';
  if (lower === 'no' || lower === 'contains_egg' || lower === 'false') return 'no';
  return 'not_applicable';
}

function parseDeliveryAreas(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => sanitizeText(item, 60))
          .filter((item) => item.length >= 2 && !isSpammyText(item))
      )
    ).slice(0, 15);
  }
  const text = sanitizeText(raw, 300);
  if (!text) return [];
  return Array.from(
    new Set(
      text
        .split(/[,;/\n]+/)
        .map((s) => sanitizeText(s, 60))
        .filter((s) => s.length >= 2 && !isSpammyText(s))
    )
  ).slice(0, 15);
}

function buildSlugBase(businessName: string, city: string): string {
  const base = `${businessName}-${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return base || `store-${Date.now().toString(36)}`;
}

// In-memory store for unit tests when Supabase is not attached
export interface MemoryFlowVendorRecord {
  id: string;
  slug: string;
  name: string;
  whatsapp_number: string;
  status: string;
  city: string;
  area: string;
  category: string;
  marketplace: 'food' | 'party';
  owner_id: string;
  custom_links: Array<Record<string, unknown>>;
  products: Array<Record<string, unknown>>;
  service_areas: string[];
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  created_at: string;
  updated_at: string;
}

const memoryFlowVendors: MemoryFlowVendorRecord[] = [];
const memoryFlowAuditLogs: Array<{ action: string; targetId: string; details: string }> = [];

export function resetWhatsAppFlowMemoryForTests(): void {
  memoryFlowVendors.length = 0;
  memoryFlowAuditLogs.length = 0;
}

export function getWhatsAppFlowMemoryForTests(): {
  vendors: MemoryFlowVendorRecord[];
  auditLogs: Array<{ action: string; targetId: string; details: string }>;
} {
  return { vendors: memoryFlowVendors, auditLogs: memoryFlowAuditLogs };
}

async function findExistingVendorByPhone(
  supabase: SupabaseClient | null,
  normalizedGraphDigits: string
): Promise<{ id: string; slug: string; name: string; custom_links?: unknown } | null> {
  const last10 = normalizedGraphDigits.slice(-10);
  if (!supabase) {
    const hit = memoryFlowVendors.find((v) => {
      const digits = String(v.whatsapp_number || '').replace(/\D/g, '');
      return digits.endsWith(last10) && digits.length >= 10;
    });
    return hit
      ? { id: hit.id, slug: hit.slug, name: hit.name, custom_links: hit.custom_links }
      : null;
  }

  const { data } = await supabase
    .from('vendors')
    .select('id, slug, name, whatsapp_number, custom_links')
    .or(`whatsapp_number.eq.${normalizedGraphDigits},whatsapp_number.eq.+${normalizedGraphDigits},whatsapp_number.eq.${last10},whatsapp_number.ilike.%${last10}`)
    .limit(10);

  for (const row of (data || []) as Array<Record<string, unknown>>) {
    const digits = String(row.whatsapp_number || '').replace(/\D/g, '');
    if (digits.length >= 10 && digits.slice(-10) === last10) {
      return {
        id: String(row.id),
        slug: String(row.slug || row.id),
        name: String(row.name || 'Storefront'),
        custom_links: row.custom_links,
      };
    }
  }
  return null;
}

async function flagDuplicatePhoneInAdmin(
  supabase: SupabaseClient | null,
  existing: { id: string; slug: string; name: string; custom_links?: unknown },
  phoneLast4: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const links = Array.isArray(existing.custom_links)
    ? [...(existing.custom_links as Array<Record<string, unknown>>)]
    : [];
  const metaIdx = links.findIndex((item) => item && item.id === WHATSAPP_FLOW_META_LINK_ID);
  const existingMeta =
    metaIdx >= 0 && links[metaIdx]?.meta && typeof links[metaIdx].meta === 'object'
      ? ({ ...(links[metaIdx].meta as Record<string, unknown>) } as Record<string, unknown>)
      : { source: 'web' };

  const prevAttempts =
    typeof existingMeta.duplicatePhoneAttempts === 'number' ? existingMeta.duplicatePhoneAttempts : 0;
  const nextMeta = {
    ...existingMeta,
    duplicatePhoneFlaggedAtIso: nowIso,
    duplicatePhoneAttempts: prevAttempts + 1,
  };
  const nextEntry = {
    id: WHATSAPP_FLOW_META_LINK_ID,
    title: 'WhatsApp Flow Meta',
    url: '',
    meta: nextMeta,
  };
  if (metaIdx >= 0) links[metaIdx] = nextEntry;
  else links.push(nextEntry);

  if (!supabase) {
    const mem = memoryFlowVendors.find((v) => v.id === existing.id);
    if (mem) {
      mem.custom_links = links;
      mem.updated_at = nowIso;
    }
    memoryFlowAuditLogs.push({
      action: 'whatsapp_flow_duplicate_phone',
      targetId: existing.id,
      details: `Duplicate WhatsApp Flow sign-up attempt blocked for ••••${phoneLast4}`,
    });
    return;
  }

  await supabase
    .from('vendors')
    .update({ custom_links: links, updated_at: nowIso })
    .eq('id', existing.id);

  try {
    await supabase.from('admin_audit_logs').insert({
      id: `audit_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      action: 'whatsapp_flow_duplicate_phone',
      actor_uid: 'whatsapp-flow',
      actor_email: 'whatsapp-flow@system',
      target_type: 'vendor',
      target_id: existing.id,
      target_label: existing.name.slice(0, 120),
      details: `Duplicate WhatsApp Flow sign-up blocked (phone ••••${phoneLast4})`,
      created_at: nowIso,
    });
  } catch {
    // Non-blocking audit log
  }
}

async function generateUniqueSlug(
  supabase: SupabaseClient | null,
  businessName: string,
  city: string
): Promise<string> {
  const base = buildSlugBase(businessName, city);
  if (!supabase) {
    const exists = memoryFlowVendors.some((v) => v.slug === base);
    return exists ? `${base}-${crypto.randomBytes(2).toString('hex')}` : base;
  }
  const { data } = await supabase.from('vendors').select('id').eq('slug', base).maybeSingle();
  if (!data) return base;
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export interface HandleFlowActionOptions {
  supabase: SupabaseClient | null;
  fetchImpl?: typeof fetch;
}

function buildFlowScreenResponse(
  screen: 'WELCOME' | 'BUSINESS' | 'FIRST_ITEM' | 'CONSENT' | 'SUCCESS',
  data: Record<string, unknown>
): { screen: string; data: Record<string, unknown> } {
  const errorMessage = typeof data.error_message === 'string' ? data.error_message.trim() : '';
  return {
    screen,
    data: {
      ...data,
      error_visible: errorMessage.length > 0,
    },
  };
}

/**
 * Core Meta WhatsApp Flows state machine for Vendor Sign-Up.
 * Handles: ping, INIT, data_exchange (WELCOME -> BUSINESS -> FIRST_ITEM -> CONSENT -> SUCCESS).
 */
export async function handleWhatsAppFlowAction(
  decryptedBody: Record<string, unknown>,
  opts: HandleFlowActionOptions
): Promise<Record<string, unknown>> {
  const action = String(decryptedBody.action || '').trim();
  const screen = String(decryptedBody.screen || '').trim().toUpperCase();
  const data =
    decryptedBody.data && typeof decryptedBody.data === 'object'
      ? (decryptedBody.data as Record<string, unknown>)
      : {};
  const tokenPayload = parseFlowToken(decryptedBody.flow_token);

  // 1. Health check ping
  if (action === 'ping') {
    return { data: { status: 'active' } };
  }

  // 2. INIT — render Welcome screen with exact offer copy
  if (action === 'INIT') {
    const prefillCheck = tokenPayload.phone ? normalizeIndianE164(tokenPayload.phone) : null;
    return buildFlowScreenResponse('WELCOME', {
      headline: 'List your bakery free on FindMyBites',
      offer_text: WHATSAPP_FLOW_OFFER_TEXT,
      prefill_whatsapp: prefillCheck && prefillCheck.ok ? prefillCheck.e164 : '',
      error_message: '',
    });
  }

  if (action !== 'data_exchange') {
    return buildFlowScreenResponse('WELCOME', {
      headline: 'List your bakery free on FindMyBites',
      offer_text: WHATSAPP_FLOW_OFFER_TEXT,
      error_message: 'Unsupported Flow action.',
    });
  }

  // 3. WELCOME -> BUSINESS
  if (screen === 'WELCOME') {
    const prefillCheck = tokenPayload.phone ? normalizeIndianE164(tokenPayload.phone) : null;
    return buildFlowScreenResponse('BUSINESS', {
      default_city: 'Hyderabad',
      prefill_whatsapp: prefillCheck && prefillCheck.ok ? prefillCheck.e164 : '',
      error_message: '',
    });
  }

  // 4. BUSINESS -> validate -> FIRST_ITEM
  if (screen === 'BUSINESS') {
    const businessName = sanitizeText(data.business_name, 80);
    const ownerName = sanitizeText(data.owner_name, 60);
    const category = normalizeCategoryInput(data.category);
    const city = sanitizeText(data.city || 'Hyderabad', 60) || 'Hyderabad';
    const area = sanitizeText(data.area, 80);
    const deliveryAreas = parseDeliveryAreas(data.delivery_areas);
    const rawWa = sanitizeText(data.whatsapp_number || tokenPayload.phone || '', 30);
    const phoneCheck = normalizeIndianE164(rawWa);

    if (businessName.length < 2 || isSpammyText(businessName)) {
      return buildFlowScreenResponse('BUSINESS', {
        default_city: city,
        prefill_whatsapp: rawWa,
        error_message: 'Please enter a valid bakery or business name (no links).',
      });
    }
    if (ownerName.length < 2 || isSpammyText(ownerName)) {
      return buildFlowScreenResponse('BUSINESS', {
        default_city: city,
        prefill_whatsapp: rawWa,
        error_message: 'Please enter the owner name.',
      });
    }
    if (area.length < 2 || isSpammyText(area)) {
      return buildFlowScreenResponse('BUSINESS', {
        default_city: city,
        prefill_whatsapp: rawWa,
        error_message: 'Please enter your area / locality.',
      });
    }
    if (!phoneCheck.ok) {
      return buildFlowScreenResponse('BUSINESS', {
        default_city: city,
        prefill_whatsapp: rawWa,
        error_message: 'Please enter a valid Indian WhatsApp mobile number (+91 followed by 10 digits).',
      });
    }

    return buildFlowScreenResponse('FIRST_ITEM', {
      business_name: businessName,
      owner_name: ownerName,
      category,
      city,
      area,
      delivery_areas_csv: deliveryAreas.join(', '),
      whatsapp_e164: phoneCheck.e164,
      error_message: '',
    });
  }

  // 5. FIRST_ITEM -> validate -> CONSENT
  if (screen === 'FIRST_ITEM') {
    const businessName = sanitizeText(data.business_name, 80);
    const ownerName = sanitizeText(data.owner_name, 60);
    const category = normalizeCategoryInput(data.category);
    const city = sanitizeText(data.city || 'Hyderabad', 60) || 'Hyderabad';
    const area = sanitizeText(data.area, 80);
    const deliveryAreasCsv = sanitizeText(data.delivery_areas_csv, 300);
    const whatsappE164 = sanitizeText(data.whatsapp_e164, 20);

    const itemName = sanitizeText(data.item_name, 90);
    const priceInrRaw = Number(String(data.price_inr ?? '').replace(/[^\d.]/g, ''));
    const eggless = normalizeEgglessInput(data.eggless);
    const leadTime = sanitizeText(data.lead_time || '24 hours', 40) || '24 hours';

    if (itemName.length < 2 || isSpammyText(itemName)) {
      return buildFlowScreenResponse('FIRST_ITEM', {
        business_name: businessName,
        owner_name: ownerName,
        category,
        city,
        area,
        delivery_areas_csv: deliveryAreasCsv,
        whatsapp_e164: whatsappE164,
        error_message: 'Please enter a valid item name (no links).',
      });
    }
    if (!Number.isFinite(priceInrRaw) || priceInrRaw < 1 || priceInrRaw > 500000) {
      return buildFlowScreenResponse('FIRST_ITEM', {
        business_name: businessName,
        owner_name: ownerName,
        category,
        city,
        area,
        delivery_areas_csv: deliveryAreasCsv,
        whatsapp_e164: whatsappE164,
        error_message: 'Please enter a valid price in INR (₹1 to ₹5,00,000).',
      });
    }

    return buildFlowScreenResponse('CONSENT', {
      business_name: businessName,
      owner_name: ownerName,
      category,
      city,
      area,
      delivery_areas_csv: deliveryAreasCsv,
      whatsapp_e164: whatsappE164,
      item_name: itemName,
      price_inr: String(Math.round(priceInrRaw)),
      eggless,
      lead_time: leadTime,
      error_message: '',
    });
  }

  // 6. CONSENT -> dedupe / create pending_review draft storefront -> SUCCESS
  if (screen === 'CONSENT') {
    const businessName = sanitizeText(data.business_name, 80);
    const ownerName = sanitizeText(data.owner_name, 60);
    const category = normalizeCategoryInput(data.category);
    const city = sanitizeText(data.city || 'Hyderabad', 60) || 'Hyderabad';
    const area = sanitizeText(data.area, 80);
    const deliveryAreas = parseDeliveryAreas(data.delivery_areas_csv || data.delivery_areas);
    const phoneCheck = normalizeIndianE164(data.whatsapp_e164 || tokenPayload.phone || '');
    const itemName = sanitizeText(data.item_name, 90);
    const priceInr = Math.round(Number(String(data.price_inr ?? '').replace(/[^\d.]/g, '')) || 0);
    const eggless = normalizeEgglessInput(data.eggless);
    const leadTime = sanitizeText(data.lead_time || '24 hours', 40) || '24 hours';

    // Explicit opt-ins (checkboxes start unchecked; booleans or single-item arrays from Meta CheckboxGroup)
    const parseOptIn = (v: unknown): boolean => {
      if (v === true) return true;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'string') return v.toLowerCase() === 'true' || v === 'yes' || v === 'opt_in';
      return false;
    };
    const whatsappNotificationsOptIn = parseOptIn(data.notifications_opt_in);
    const marketingOptIn = parseOptIn(data.marketing_opt_in);

    if (!phoneCheck.ok || businessName.length < 2 || area.length < 2 || itemName.length < 2 || priceInr < 1) {
      return buildFlowScreenResponse('CONSENT', {
        business_name: businessName,
        owner_name: ownerName,
        category,
        city,
        area,
        delivery_areas_csv: deliveryAreas.join(', '),
        whatsapp_e164: phoneCheck.ok ? phoneCheck.e164 : '',
        item_name: itemName,
        price_inr: String(priceInr || ''),
        eggless,
        lead_time: leadTime,
        error_message: 'Missing or invalid details. Please go back and check your inputs.',
      });
    }

    // Per-phone rate limit (max 3 submissions / hour; hashed key, no raw phone stored)
    if (opts.supabase) {
      const rl = await checkServerlessRateLimit(
        opts.supabase,
        hashRateLimitKey('wa-flow-submit-phone', phoneCheck.e164),
        60 * 60,
        3
      );
      if (!rl.allowed) {
        return buildFlowScreenResponse('CONSENT', {
          business_name: businessName,
          owner_name: ownerName,
          category,
          city,
          area,
          delivery_areas_csv: deliveryAreas.join(', '),
          whatsapp_e164: phoneCheck.e164,
          item_name: itemName,
          price_inr: String(priceInr),
          eggless,
          lead_time: leadTime,
          error_message: 'Too many submissions from this number. Please try again in an hour.',
        });
      }
    }

    const origin =
      (process.env.APP_URL || '').trim().replace(/\/+$/, '') || 'https://www.findmybites.com';

    // Dedupe: if same WhatsApp number already has a listing, return existing storefront link + flag in Admin
    const existingVendor = await findExistingVendorByPhone(opts.supabase, phoneCheck.graphDigits);
    if (existingVendor) {
      await flagDuplicatePhoneInAdmin(opts.supabase, existingVendor, phoneCheck.last4);
      const existingUrl = `${origin}/v/${encodeURIComponent(existingVendor.slug)}`;
      const editUrl = `${origin}/?dashboard=menu&vendor=${encodeURIComponent(existingVendor.slug)}`;
      return buildFlowScreenResponse('SUCCESS', {
        is_duplicate: true,
        storefront_url: existingUrl,
        edit_url: editUrl,
        confirmation_text: `You're in! Your draft storefront: ${existingUrl}. Add photos and full menu here: ${editUrl}`,
      });
    }

    // Create new DRAFT / PENDING REVIEW vendor listing (NEVER auto-publish!)
    const nowIso = new Date().toISOString();
    const vendorId = `wa-flow-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const slug = await generateUniqueSlug(opts.supabase, businessName, city);
    const { category: mappedCategory, marketplace } = mapCategoryToMarketplace(category);
    const startingPriceUsd = Number(Math.max(0.5, priceInr / 84).toFixed(2));

    const firstProduct: Record<string, unknown> = {
      id: `prod-${Date.now().toString(36)}`,
      name: itemName,
      priceUsd: startingPriceUsd,
      description: `Lead time: ${leadTime}`,
      leadTime,
      ...(eggless === 'yes' ? { isEggless: true } : {}),
    };

    const utmPayload = {
      utm_source: tokenPayload.utm_source || 'whatsapp_flow',
      ...(tokenPayload.utm_medium ? { utm_medium: tokenPayload.utm_medium } : {}),
      ...(tokenPayload.utm_campaign ? { utm_campaign: tokenPayload.utm_campaign } : {}),
      ...(tokenPayload.utm_content ? { utm_content: tokenPayload.utm_content } : {}),
      capturedAt: nowIso,
    };

    const customLinks: Array<Record<string, unknown>> = [
      {
        id: ORDERING_CONFIG_LINK_ID,
        title: 'Ordering Config',
        url: '',
        config: {
          enabled: true,
          acceptingOrders: true,
          leadModeEnabled: true,
          deliveryEnabled: true,
          pickupEnabled: true,
          codEnabled: true,
          whatsappNotificationsOptIn,
          ...(whatsappNotificationsOptIn
            ? {
                whatsappNotificationsOptInAtIso: nowIso,
                whatsappNotificationsOptInSource: 'whatsapp_flow',
              }
            : {}),
          marketingOptIn,
          ...(marketingOptIn
            ? {
                marketingOptInAtIso: nowIso,
                marketingOptInSource: 'whatsapp_flow',
              }
            : {}),
        },
      },
      {
        id: UTM_ATTRIBUTION_LINK_ID,
        title: 'UTM Attribution',
        url: '',
        utm: utmPayload,
      },
      {
        id: WHATSAPP_FLOW_META_LINK_ID,
        title: 'WhatsApp Flow Meta',
        url: '',
        meta: {
          source: 'whatsapp_flow',
          ownerName,
          whatsappNotificationsOptIn,
          ...(whatsappNotificationsOptIn
            ? {
                whatsappNotificationsOptInAtIso: nowIso,
                whatsappNotificationsOptInSource: 'whatsapp_flow',
              }
            : {}),
          marketingOptIn,
          ...(marketingOptIn
            ? {
                marketingOptInAtIso: nowIso,
                marketingOptInSource: 'whatsapp_flow',
              }
            : {}),
        },
      },
    ];

    const serviceAreas = deliveryAreas.length > 0 ? deliveryAreas : [area];
    const row: Record<string, unknown> = {
      id: vendorId,
      owner_id: 'whatsapp-flow',
      status: 'pending_review',
      slug,
      name: businessName,
      marketplace,
      category: mappedCategory,
      country: 'India',
      state: city.toLowerCase().includes('hyderabad') ? 'Telangana' : 'Telangana',
      city,
      area,
      lat: 17.385,
      lng: 78.4867,
      whatsapp_number: phoneCheck.graphDigits,
      plan_tier: 'free',
      monthly_auto_pay: false,
      price_tier: priceInr <= 500 ? '$' : priceInr <= 1500 ? '$$' : '$$$',
      starting_price_usd: startingPriceUsd,
      rating: 0,
      review_count: 0,
      response_time: 'Replies on WhatsApp',
      verified: false,
      tagline: `${businessName} · ${area}, ${city}`.slice(0, 120),
      description: `Submitted via FindMyBites WhatsApp Flow. Owner: ${ownerName}. Lead time: ${leadTime}.`,
      service_areas: serviceAreas,
      all_states_coverage: false,
      specialties: [mappedCategory],
      image: '',
      products: [firstProduct],
      custom_links: customLinks,
      claim_status: 'none',
      created_at: nowIso,
      updated_at: nowIso,
    };

    const rowWithUtm: Record<string, unknown> = {
      ...row,
      utm_source: utmPayload.utm_source,
      utm_medium: utmPayload.utm_medium ?? null,
      utm_campaign: utmPayload.utm_campaign ?? null,
      utm_content: utmPayload.utm_content ?? null,
    };

    if (!opts.supabase) {
      memoryFlowVendors.push(rowWithUtm as unknown as MemoryFlowVendorRecord);
      memoryFlowAuditLogs.push({
        action: 'vendor_signup_whatsapp_flow',
        targetId: vendorId,
        details: `status=pending_review · source=whatsapp_flow · city=${city} · notifOptIn=${whatsappNotificationsOptIn} · mktOptIn=${marketingOptIn}`,
      });
    } else {
      let inserted = await opts.supabase.from('vendors').insert(rowWithUtm);
      if (
        inserted.error &&
        /utm_source|utm_medium|utm_campaign|utm_content|column/i.test(inserted.error.message || '')
      ) {
        inserted = await opts.supabase.from('vendors').insert(row);
      }
      if (inserted.error) {
        throw new Error(scrubWhatsAppSecrets(inserted.error.message));
      }

      try {
        await opts.supabase.from('admin_audit_logs').insert({
          id: `audit_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          action: 'vendor_signup_whatsapp_flow',
          actor_uid: 'whatsapp-flow',
          actor_email: 'whatsapp-flow@system',
          target_type: 'vendor',
          target_id: vendorId,
          target_label: businessName,
          details: `status=pending_review · source=whatsapp_flow · city=${city} · notifOptIn=${whatsappNotificationsOptIn} · mktOptIn=${marketingOptIn}`,
          created_at: nowIso,
        });
      } catch {
        // Non-blocking audit log
      }
    }

    const storefrontUrl = `${origin}/v/${encodeURIComponent(slug)}`;
    const editUrl = `${origin}/?dashboard=menu&vendor=${encodeURIComponent(slug)}`;

    // Non-blocking admin alert (existing channel + existing WhatsApp Cloud API trigger gated on Approved status)
    void sendAdminAlert({
      kind: 'new_vendor_listing',
      title: `New WhatsApp Flow Draft: ${businessName}`,
      lines: [
        `Area / City: ${area}, ${city}`,
        `Category: ${mappedCategory}`,
        `Status: pending_review (Photos & full menu pending)`,
        `Opt-ins: Updates=${whatsappNotificationsOptIn ? 'Yes' : 'No'} · Marketing=${marketingOptIn ? 'Yes' : 'No'}`,
        `Draft URL: ${storefrontUrl}`,
      ],
      url: `${origin}/?admin=approvals`,
    });

    void notifyWhatsAppTrigger(opts.supabase, 'admin_new_listing', {
      params: [businessName, `${area}, ${city}`, mappedCategory, 'pending_review'],
      optedIn: true,
      fetchImpl: opts.fetchImpl,
    });

    return buildFlowScreenResponse('SUCCESS', {
      is_duplicate: false,
      storefront_url: storefrontUrl,
      edit_url: editUrl,
      confirmation_text: `You're in! Your draft storefront: ${storefrontUrl}. Add photos and full menu here: ${editUrl}`,
    });
  }

  return buildFlowScreenResponse('WELCOME', {
    headline: 'List your bakery free on FindMyBites',
    offer_text: WHATSAPP_FLOW_OFFER_TEXT,
    error_message: '',
  });
}

/**
 * Meta WhatsApp Flows JSON (v7.3) — ready to paste into Meta WhatsApp Manager -> Flows.
 * Do NOT claim saved or published until pasted, validated, and published in Meta WhatsApp Manager.
 */
export const WHATSAPP_VENDOR_SIGNUP_FLOW_JSON = {
  version: '7.3',
  data_api_version: '3.0',
  routing_model: {
    WELCOME: ['BUSINESS'],
    BUSINESS: ['FIRST_ITEM'],
    FIRST_ITEM: ['CONSENT'],
    CONSENT: ['SUCCESS'],
    SUCCESS: [],
  },
  screens: [
    {
      id: 'WELCOME',
      title: 'FindMyBites',
      data: {
        headline: {
          type: 'string',
          __example__: 'List your bakery free on FindMyBites',
        },
        offer_text: {
          type: 'string',
          __example__: WHATSAPP_FLOW_OFFER_TEXT,
        },
        prefill_whatsapp: {
          type: 'string',
          __example__: '+919876543210',
        },
      },
      layout: {
        type: 'SingleColumnLayout',
        children: [
          { type: 'TextHeading', text: '${data.headline}' },
          { type: 'TextBody', text: '${data.offer_text}' },
          {
            type: 'Footer',
            label: 'Start Free Listing',
            'on-click-action': {
              name: 'data_exchange',
              payload: {},
            },
          },
        ],
      },
    },
    {
      id: 'BUSINESS',
      title: 'Your Business',
      data: {
        default_city: { type: 'string', __example__: 'Hyderabad' },
        prefill_whatsapp: { type: 'string', __example__: '+919876543210' },
        error_message: { type: 'string', __example__: '' },
        error_visible: { type: 'boolean', __example__: false },
      },
      layout: {
        type: 'SingleColumnLayout',
        children: [
          { type: 'TextCaption', text: '${data.error_message}', visible: '${data.error_visible}' },
          { type: 'TextInput', name: 'business_name', label: 'Bakery / Business Name', required: true },
          { type: 'TextInput', name: 'owner_name', label: 'Owner Name', required: true },
          {
            type: 'Dropdown',
            name: 'category',
            label: 'Category',
            required: true,
            'data-source': [
              { id: 'Bakers & Cakes', title: 'Bakers & Cakes' },
              { id: 'Home Food', title: 'Home Food' },
              { id: 'Catering', title: 'Catering' },
              { id: 'Party/Event Services', title: 'Party/Event Services' },
              { id: 'Other', title: 'Other' },
            ],
          },
          {
            type: 'TextInput',
            name: 'city',
            label: 'City',
            required: true,
            'init-value': '${data.default_city}',
          },
          { type: 'TextInput', name: 'area', label: 'Area / Locality', required: true },
          {
            type: 'TextInput',
            name: 'delivery_areas',
            label: 'Delivery Areas (comma-separated)',
            required: false,
          },
          {
            type: 'TextInput',
            name: 'whatsapp_number',
            label: 'WhatsApp Number (+91...)',
            'input-type': 'phone',
            required: true,
            'init-value': '${data.prefill_whatsapp}',
          },
          {
            type: 'Footer',
            label: 'Next: First Item',
            'on-click-action': {
              name: 'data_exchange',
              payload: {
                business_name: '${form.business_name}',
                owner_name: '${form.owner_name}',
                category: '${form.category}',
                city: '${form.city}',
                area: '${form.area}',
                delivery_areas: '${form.delivery_areas}',
                whatsapp_number: '${form.whatsapp_number}',
              },
            },
          },
        ],
      },
    },
    {
      id: 'FIRST_ITEM',
      title: 'Add Your First Item',
      data: {
        business_name: { type: 'string', __example__: 'Sweet Crumb Bakery' },
        owner_name: { type: 'string', __example__: 'Ananya' },
        category: { type: 'string', __example__: 'Bakers & Cakes' },
        city: { type: 'string', __example__: 'Hyderabad' },
        area: { type: 'string', __example__: 'Jubilee Hills' },
        delivery_areas_csv: { type: 'string', __example__: 'Jubilee Hills, Banjara Hills' },
        whatsapp_e164: { type: 'string', __example__: '+919876543210' },
        error_message: { type: 'string', __example__: '' },
        error_visible: { type: 'boolean', __example__: false },
      },
      layout: {
        type: 'SingleColumnLayout',
        children: [
          { type: 'TextCaption', text: '${data.error_message}', visible: '${data.error_visible}' },
          { type: 'TextInput', name: 'item_name', label: 'First Item Name', required: true },
          {
            type: 'TextInput',
            name: 'price_inr',
            label: 'Price in INR (₹)',
            'input-type': 'number',
            required: true,
          },
          {
            type: 'RadioButtonsGroup',
            name: 'eggless',
            label: 'Is this item Eggless?',
            required: true,
            'data-source': [
              { id: 'yes', title: 'Yes (Eggless)' },
              { id: 'no', title: 'No (Contains Egg)' },
              { id: 'not_applicable', title: 'Not applicable' },
            ],
          },
          {
            type: 'Dropdown',
            name: 'lead_time',
            label: 'Order Lead Time',
            required: true,
            'data-source': [
              { id: 'Same day (4-6 hrs)', title: 'Same day (4-6 hrs)' },
              { id: '24 hours', title: '24 hours advance' },
              { id: '2 days', title: '2 days advance' },
              { id: '3+ days', title: '3+ days advance' },
            ],
          },
          {
            type: 'Footer',
            label: 'Next: Consent',
            'on-click-action': {
              name: 'data_exchange',
              payload: {
                business_name: '${data.business_name}',
                owner_name: '${data.owner_name}',
                category: '${data.category}',
                city: '${data.city}',
                area: '${data.area}',
                delivery_areas_csv: '${data.delivery_areas_csv}',
                whatsapp_e164: '${data.whatsapp_e164}',
                item_name: '${form.item_name}',
                price_inr: '${form.price_inr}',
                eggless: '${form.eggless}',
                lead_time: '${form.lead_time}',
              },
            },
          },
        ],
      },
    },
    {
      id: 'CONSENT',
      title: 'WhatsApp Preferences',
      data: {
        business_name: { type: 'string', __example__: 'Sweet Crumb Bakery' },
        owner_name: { type: 'string', __example__: 'Ananya' },
        category: { type: 'string', __example__: 'Bakers & Cakes' },
        city: { type: 'string', __example__: 'Hyderabad' },
        area: { type: 'string', __example__: 'Jubilee Hills' },
        delivery_areas_csv: { type: 'string', __example__: 'Jubilee Hills' },
        whatsapp_e164: { type: 'string', __example__: '+919876543210' },
        item_name: { type: 'string', __example__: 'Chocolate Truffle Cake 1kg' },
        price_inr: { type: 'string', __example__: '1200' },
        eggless: { type: 'string', __example__: 'yes' },
        lead_time: { type: 'string', __example__: '24 hours' },
        error_message: { type: 'string', __example__: '' },
        error_visible: { type: 'boolean', __example__: false },
      },
      layout: {
        type: 'SingleColumnLayout',
        children: [
          { type: 'TextCaption', text: '${data.error_message}', visible: '${data.error_visible}' },
          {
            type: 'CheckboxGroup',
            name: 'notifications_opt_in',
            label: 'Listing & Order Notifications',
            required: false,
            'data-source': [
              { id: 'opt_in', title: 'Send me WhatsApp updates about my listing and orders' },
            ],
          },
          {
            type: 'CheckboxGroup',
            name: 'marketing_opt_in',
            label: 'Offers & Tips (Optional)',
            required: false,
            'data-source': [{ id: 'opt_in', title: 'Send me offers and tips on WhatsApp' }],
          },
          {
            type: 'TextCaption',
            text: 'Your listing is reviewed before going live. Reply STOP anytime to opt out of WhatsApp messages.',
          },
          {
            type: 'Footer',
            label: 'Create Draft Storefront',
            'on-click-action': {
              name: 'data_exchange',
              payload: {
                business_name: '${data.business_name}',
                owner_name: '${data.owner_name}',
                category: '${data.category}',
                city: '${data.city}',
                area: '${data.area}',
                delivery_areas_csv: '${data.delivery_areas_csv}',
                whatsapp_e164: '${data.whatsapp_e164}',
                item_name: '${data.item_name}',
                price_inr: '${data.price_inr}',
                eggless: '${data.eggless}',
                lead_time: '${data.lead_time}',
                notifications_opt_in: '${form.notifications_opt_in}',
                marketing_opt_in: '${form.marketing_opt_in}',
              },
            },
          },
        ],
      },
    },
    {
      id: 'SUCCESS',
      title: 'Draft Created',
      terminal: true,
      success: true,
      data: {
        is_duplicate: { type: 'boolean', __example__: false },
        storefront_url: { type: 'string', __example__: 'https://www.findmybites.com/v/my-bakery' },
        edit_url: {
          type: 'string',
          __example__: 'https://www.findmybites.com/?dashboard=menu&vendor=my-bakery',
        },
        confirmation_text: {
          type: 'string',
          __example__:
            "You're in! Your draft storefront: https://www.findmybites.com/v/my-bakery. Add photos and full menu here: https://www.findmybites.com/?dashboard=menu&vendor=my-bakery",
        },
      },
      layout: {
        type: 'SingleColumnLayout',
        children: [
          { type: 'TextHeading', text: "You're in!" },
          { type: 'TextBody', text: '${data.confirmation_text}' },
          {
            type: 'Footer',
            label: 'Done',
            'on-click-action': {
              name: 'complete',
              payload: {
                storefront_url: '${data.storefront_url}',
                edit_url: '${data.edit_url}',
              },
            },
          },
        ],
      },
    },
  ],
} as const;
