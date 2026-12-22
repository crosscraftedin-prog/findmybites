import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkServerlessRateLimit, hashRateLimitKey } from './rateLimit.ts';

export const WHATSAPP_CLOUD_SETTINGS_ROW_ID = 'whatsapp_cloud_state';
export const WHATSAPP_MARKETING_OPTINS_ROW_ID = 'whatsapp_marketing_optins';
export const WHATSAPP_GRAPH_API_VERSION = 'v27.0';
const GRAPH_API_VERSION = WHATSAPP_GRAPH_API_VERSION;
const SEND_TIMEOUT_MS = 6000;
const MAX_WEBHOOK_EVENT_LOGS = 100;
const MAX_SEND_AUDIT_LOGS = 100;
const MAX_OPT_OUT_RECORDS = 5000;
const MAX_MARKETING_OPTIN_RECORDS = 5000;

export const REQUIRED_WHATSAPP_ENV_VARS = [
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_WABA_ID',
  'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
  'WHATSAPP_APP_SECRET',
] as const;

export type WhatsAppTriggerKey =
  | 'admin_new_listing'
  | 'admin_new_lead'
  | 'vendor_welcome'
  | 'vendor_new_order_or_lead'
  | 'vendor_lead_request'
  | 'vendor_lead_reminder'
  | 'customer_confirmation'
  | 'customer_lead_accepted'
  | 'review_invite';

export const ALLOWED_WHATSAPP_TRIGGERS: readonly WhatsAppTriggerKey[] = [
  'admin_new_listing',
  'admin_new_lead',
  'vendor_welcome',
  'vendor_new_order_or_lead',
  'vendor_lead_request',
  'vendor_lead_reminder',
  'customer_confirmation',
  'customer_lead_accepted',
  'review_invite',
] as const;

// FindMyBites official WhatsApp Business sender number — MUST NEVER be used as an admin recipient
export const FINDMYBITES_SENDER_WHATSAPP_E164 = '+917799874374';

// Exact 5 templates verified Active/Approved in Meta WhatsApp Manager (checked 22 Dec 2026).
// admin_new_lead_copy does NOT exist yet in Meta and MUST remain not_submitted / disabled until approved.
export const META_VERIFIED_APPROVED_TEMPLATES: Partial<
  Record<
    WhatsAppTriggerKey,
    {
      templateName: string;
      languageCode: string;
      category: 'UTILITY' | 'MARKETING';
      paramCount: number;
    }
  >
> = {
  admin_new_listing: {
    templateName: 'admin_new_listing_alert',
    languageCode: 'en',
    category: 'UTILITY',
    paramCount: 4,
  },
  vendor_welcome: {
    templateName: 'vendor_welcome_published',
    languageCode: 'en',
    category: 'MARKETING',
    paramCount: 2,
  },
  vendor_new_order_or_lead: {
    templateName: 'vendor_new_order_alert',
    languageCode: 'en',
    category: 'UTILITY',
    paramCount: 3,
  },
  customer_confirmation: {
    templateName: 'customer_order_confirmation',
    languageCode: 'en',
    category: 'UTILITY',
    paramCount: 3,
  },
  review_invite: {
    templateName: 'customer_review_invite',
    languageCode: 'en',
    category: 'UTILITY',
    paramCount: 3,
  },
};

export const TRIGGER_EXPECTED_PARAM_COUNT: Record<WhatsAppTriggerKey, number> = {
  admin_new_listing: 4,
  admin_new_lead: 4,
  vendor_welcome: 2,
  vendor_new_order_or_lead: 3,
  vendor_lead_request: 4,
  vendor_lead_reminder: 3,
  customer_confirmation: 3,
  customer_lead_accepted: 3,
  review_invite: 3,
};

export type ManualTemplateApprovalStatus =
  | 'not_submitted'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'paused';

export const ALLOWED_MANUAL_TEMPLATE_STATUSES: readonly ManualTemplateApprovalStatus[] = [
  'not_submitted',
  'pending',
  'approved',
  'rejected',
  'paused',
] as const;

export type WhatsAppMarketingTemplateKey = 'customer_cakes_offer' | 'customer_event_services';

export const ALLOWED_MARKETING_TEMPLATES: readonly WhatsAppMarketingTemplateKey[] = [
  'customer_cakes_offer',
  'customer_event_services',
] as const;

export const MARKETING_TEMPLATE_BODIES: Record<WhatsAppMarketingTemplateKey, string> = {
  customer_cakes_offer:
    'Hi {{1}}, fresh cakes from home bakers near {{2}} are live on FindMyBites. See menus and order on WhatsApp: {{3}} Reply STOP to opt out.',
  customer_event_services:
    'Hi {{1}}, planning a birthday or event in {{2}}? Find cakes, catering and party services near you on FindMyBites: {{3}} Reply STOP to opt out.',
};

export interface WhatsAppTriggerConfig {
  enabled: boolean;
  templateName: string;
  languageCode: string;
  manualApprovalStatus: ManualTemplateApprovalStatus;
  lastMetaStatusEvent?: string;
  lastMetaStatusAtIso?: string;
}

export interface WhatsAppMarketingTemplateConfig {
  templateName: WhatsAppMarketingTemplateKey;
  languageCode: string;
  manualApprovalStatus: ManualTemplateApprovalStatus;
  bodyText: string;
  lastMetaStatusEvent?: string;
  lastMetaStatusAtIso?: string;
}

export interface WhatsAppWebhookEventEntry {
  id: string;
  receivedAtIso: string;
  kind:
    | 'message'
    | 'status'
    | 'template_update'
    | 'smb_echo'
    | 'history'
    | 'signature_rejected'
    | 'unknown';
  webhookField?: string;
  phoneNumberIdLast4?: string;
  status?: string;
  messageId?: string;
  templateName?: string;
  templateEvent?: string;
  fromLast4?: string;
  optOutAction?: 'opted_out' | 'opted_in';
  keywordMatched?:
    | 'vendor_signup'
    | 'vendor_ad_welcome'
    | 'customer_help'
    | 'marketing_optin_yes'
    | 'marketing_optin_no'
    | 'stop'
    | 'start'
    | 'none';
  replyResult?: string;
  replyHttpStatus?: number;
  replyErrorCode?: string;
  replyErrorMessage?: string;
}

export interface WhatsAppSendAuditEntry {
  id: string;
  sentAtIso: string;
  trigger?: WhatsAppTriggerKey | 'direct' | 'keyword_reply';
  templateName: string;
  toLast4: string;
  paramCount: number;
  ok: boolean;
  reason?: string;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  fbtraceId?: string;
  messageId?: string;
}

export interface WhatsAppOptOutRecord {
  phoneHash: string;
  phoneLast4: string;
  optedOutAtIso: string;
  source: 'webhook_stop' | 'admin';
}

export interface WhatsAppCloudStoredState {
  version: number;
  adminAlertPhone: string;
  triggers: Record<WhatsAppTriggerKey, WhatsAppTriggerConfig>;
  marketingTemplates: Record<WhatsAppMarketingTemplateKey, WhatsAppMarketingTemplateConfig>;
  lastWebhookAtIso: string | null;
  lastWebhookKind?: string | null;
  lastWebhookField?: string | null;
  optOuts: Record<string, WhatsAppOptOutRecord>;
  greetedSenders?: Record<string, string>;
  webhookEvents: WhatsAppWebhookEventEntry[];
  sendAuditLog: WhatsAppSendAuditEntry[];
  updatedAtIso: string;
}

export interface WhatsAppEnvConfigStatus {
  configured: boolean;
  sendingConfigured: boolean;
  webhookVerifyConfigured: boolean;
  webhookSignatureConfigured: boolean;
  checks: {
    accessToken: boolean;
    phoneNumberId: boolean;
    wabaId: boolean;
    webhookVerifyToken: boolean;
    appSecret: boolean;
  };
  envFlags: {
    WHATSAPP_ACCESS_TOKEN: boolean;
    WHATSAPP_PHONE_NUMBER_ID: boolean;
    WHATSAPP_WABA_ID: boolean;
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: boolean;
    WHATSAPP_APP_SECRET: boolean;
  };
  missingEnvVars: string[];
}

export interface SendWhatsAppTemplateOptions {
  languageCode?: string;
  optedIn?: boolean;
  trigger?: WhatsAppTriggerKey | 'direct';
  supabase?: SupabaseClient | null;
  fetchImpl?: typeof fetch;
  skipOptInCheck?: boolean;
  skipRateLimit?: boolean;
  skipAuditLog?: boolean;
}

export interface SendWhatsAppTemplateResult {
  ok: boolean;
  skipped?: boolean;
  reason?:
    | 'not_configured'
    | 'invalid_phone'
    | 'invalid_template'
    | 'not_opted_in'
    | 'opted_out'
    | 'rate_limited'
    | 'trigger_disabled'
    | 'template_not_approved'
    | 'graph_error'
    | 'network_error';
  messageId?: string;
  httpStatus?: number;
  error?: string;
}

// In-memory state fallback / cache (primarily for tests or before Supabase is configured)
let memoryState: WhatsAppCloudStoredState | null = null;
const memoryOptOuts = new Set<string>();
const memoryGreetedSenders = new Set<string>();
const memoryKeywordRateLimits = new Map<string, { count: number; resetAtMs: number }>();

export interface StoredCustomerMarketingOptIn {
  phoneHash: string;
  phoneLast4: string;
  e164: string;
  name: string;
  city: string;
  area: string;
  category: string;
  marketingOptIn: boolean;
  optedInAtIso: string;
  source: 'lead_quote_form' | 'direct_order_checkout' | 'whatsapp_keyword_reply';
  updatedAtIso: string;
}

let memoryMarketingOptIns: Record<string, StoredCustomerMarketingOptIn> | null = null;

function createDefaultTriggerConfig(): WhatsAppTriggerConfig {
  return {
    enabled: false,
    templateName: '',
    languageCode: 'en',
    manualApprovalStatus: 'not_submitted',
  };
}

function createDefaultMarketingTemplates(): Record<
  WhatsAppMarketingTemplateKey,
  WhatsAppMarketingTemplateConfig
> {
  return {
    customer_cakes_offer: {
      templateName: 'customer_cakes_offer',
      languageCode: 'en',
      manualApprovalStatus: 'not_submitted',
      bodyText: MARKETING_TEMPLATE_BODIES.customer_cakes_offer,
    },
    customer_event_services: {
      templateName: 'customer_event_services',
      languageCode: 'en',
      manualApprovalStatus: 'not_submitted',
      bodyText: MARKETING_TEMPLATE_BODIES.customer_event_services,
    },
  };
}

export function createDefaultWhatsAppCloudState(): WhatsAppCloudStoredState {
  return {
    version: 1,
    // Intentionally empty — Josh must enter his personal WhatsApp number in Admin UI (never hardcoded, never sender +91 77998 74374)
    adminAlertPhone: '',
    triggers: {
      admin_new_listing: {
        enabled: true,
        templateName: 'admin_new_listing_alert',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      admin_new_lead: {
        enabled: false,
        templateName: 'admin_new_lead_copy',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      vendor_welcome: {
        enabled: true,
        templateName: 'vendor_welcome_published',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      vendor_new_order_or_lead: {
        enabled: true,
        templateName: 'vendor_new_order_alert',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      vendor_lead_request: createDefaultTriggerConfig(),
      vendor_lead_reminder: createDefaultTriggerConfig(),
      customer_confirmation: {
        enabled: true,
        templateName: 'customer_order_confirmation',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      customer_lead_accepted: createDefaultTriggerConfig(),
      review_invite: {
        enabled: true,
        templateName: 'customer_review_invite',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
    },
    marketingTemplates: createDefaultMarketingTemplates(),
    lastWebhookAtIso: null,
    lastWebhookKind: null,
    lastWebhookField: null,
    optOuts: {},
    greetedSenders: {},
    webhookEvents: [],
    sendAuditLog: [],
    updatedAtIso: new Date().toISOString(),
  };
}

export function resetWhatsAppMemoryStateForTests(): void {
  memoryState = null;
  memoryOptOuts.clear();
  memoryGreetedSenders.clear();
  memoryMarketingOptIns = null;
  memoryKeywordRateLimits.clear();
}

function stripSurroundingQuotes(raw: string): string {
  let out = raw.trim();
  while (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith("'") && out.endsWith("'")))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

export function getWhatsAppEnvValue(
  name: (typeof REQUIRED_WHATSAPP_ENV_VARS)[number] | 'WHATSAPP_FLOW_ID'
): string {
  return stripSurroundingQuotes(String(process.env[name] || ''));
}

function getEnvValue(name: (typeof REQUIRED_WHATSAPP_ENV_VARS)[number]): string {
  return getWhatsAppEnvValue(name);
}

/**
 * Returns non-secret boolean status of WhatsApp Cloud API env vars.
 * Never returns any secret or token value.
 */
export function getWhatsAppConfigStatus(): WhatsAppEnvConfigStatus {
  const envFlags = {
    WHATSAPP_ACCESS_TOKEN: Boolean(getEnvValue('WHATSAPP_ACCESS_TOKEN')),
    WHATSAPP_PHONE_NUMBER_ID: Boolean(getEnvValue('WHATSAPP_PHONE_NUMBER_ID')),
    WHATSAPP_WABA_ID: Boolean(getEnvValue('WHATSAPP_WABA_ID')),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: Boolean(getEnvValue('WHATSAPP_WEBHOOK_VERIFY_TOKEN')),
    WHATSAPP_APP_SECRET: Boolean(getEnvValue('WHATSAPP_APP_SECRET')),
  };

  const missingEnvVars = REQUIRED_WHATSAPP_ENV_VARS.filter((k) => !envFlags[k]);
  const sendingConfigured =
    envFlags.WHATSAPP_ACCESS_TOKEN &&
    envFlags.WHATSAPP_PHONE_NUMBER_ID &&
    envFlags.WHATSAPP_WABA_ID;
  const webhookVerifyConfigured = envFlags.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const webhookSignatureConfigured = envFlags.WHATSAPP_APP_SECRET;

  return {
    configured: missingEnvVars.length === 0,
    sendingConfigured,
    webhookVerifyConfigured,
    webhookSignatureConfigured,
    checks: {
      accessToken: envFlags.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: envFlags.WHATSAPP_PHONE_NUMBER_ID,
      wabaId: envFlags.WHATSAPP_WABA_ID,
      webhookVerifyToken: envFlags.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
      appSecret: envFlags.WHATSAPP_APP_SECRET,
    },
    envFlags,
    missingEnvVars,
  };
}

/**
 * Strips any accidental occurrence of configured WhatsApp secrets from text before logging/returning.
 */
export function scrubWhatsAppSecrets(raw: string): string {
  let out = String(raw || '');
  for (const key of [
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
  ] as const) {
    const val = getEnvValue(key);
    if (val && val.length >= 6 && out.includes(val)) {
      out = out.split(val).join('[REDACTED]');
    }
  }
  for (const rawKey of [
    'WHATSAPP_FLOW_PRIVATE_KEY',
    'WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE',
    'WHATSAPP_FLOW_PUBLIC_KEY',
  ] as const) {
    const rawVal = String(process.env[rawKey] || '').trim();
    const normVal = rawVal.includes('\\n') ? rawVal.replace(/\\n/g, '\n') : rawVal;
    for (const candidate of [rawVal, normVal]) {
      if (candidate && candidate.length >= 6 && out.includes(candidate)) {
        out = out.split(candidate).join('[REDACTED]');
      }
    }
  }
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*/g, '[REDACTED_PRIVATE_KEY]');
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PUBLIC KEY-----[\s\S]*?-----END [A-Z0-9 ]*PUBLIC KEY-----/g, '[REDACTED_PUBLIC_KEY]');
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PUBLIC KEY-----[\s\S]*/g, '[REDACTED_PUBLIC_KEY]');
  // Also redact Bearer tokens defensively
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]');
  return out;
}

/**
 * Strict E.164 normalization & validation for Indian mobile numbers (+91[6-9]XXXXXXXXX).
 * Accepts: "9848012345", "09848012345", "919848012345", "+91 98480-12345".
 * Rejects non-Indian numbers, landlines, short/long numbers, and invalid prefixes (<6).
 */
export function isFindMyBitesSenderPhone(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const parsed = normalizeIndianE164(raw);
  if (parsed.ok) {
    return parsed.e164 === FINDMYBITES_SENDER_WHATSAPP_E164;
  }
  const digits = raw.replace(/\D/g, '');
  return digits === '917799874374' || digits === '7799874374' || digits === '07799874374';
}

export function normalizeIndianE164(
  rawPhone: unknown
): { ok: true; e164: string; graphDigits: string; last4: string } | { ok: false; error: string } {
  const raw = String(rawPhone ?? '').trim();
  if (!raw) {
    return { ok: false, error: 'Phone number is required.' };
  }
  // Reject non-Indian international prefixes explicitly (e.g. +1..., +44...)
  if (raw.startsWith('+') && !raw.replace(/[\s()-]/g, '').startsWith('+91')) {
    return { ok: false, error: 'Only Indian E.164 mobile numbers (+91) are supported.' };
  }

  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0091') && digits.length === 14) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  }

  if (!/^91[6-9]\d{9}$/.test(digits)) {
    return {
      ok: false,
      error: 'Invalid Indian mobile number. Expected 10-digit mobile starting with 6-9 (+91).',
    };
  }

  return {
    ok: true,
    e164: `+${digits}`,
    graphDigits: digits,
    last4: digits.slice(-4),
  };
}

export function hashPhoneForOptOut(e164: string): string {
  const salt = getEnvValue('WHATSAPP_APP_SECRET') || 'findmybites-wa-optout-v1';
  return crypto.createHmac('sha256', salt).update(e164).digest('hex').slice(0, 32);
}

/**
 * Verifies Meta X-Hub-Signature-256 HMAC-SHA256 signature using constant-time comparison.
 * Fails closed when appSecret is missing or signature header is malformed.
 */
export function verifyWhatsAppWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined | null,
  appSecretOverride?: string
): boolean {
  const secret = (appSecretOverride ?? getEnvValue('WHATSAPP_APP_SECRET')).trim();
  if (!secret || !signatureHeader) return false;
  const trimmedSig = signatureHeader.trim();
  if (!trimmedSig.startsWith('sha256=')) return false;
  const providedHex = trimmedSig.slice('sha256='.length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies Meta GET webhook challenge with constant-time token comparison.
 * Fails closed (503) if verify token env var is missing.
 */
export function verifyWhatsAppWebhookChallenge(
  mode: string | null | undefined,
  verifyToken: string | null | undefined,
  challenge: string | null | undefined,
  expectedTokenOverride?: string
): { status: 200; challenge: string } | { status: 403 | 503; error: string } {
  const expected = (expectedTokenOverride ?? getEnvValue('WHATSAPP_WEBHOOK_VERIFY_TOKEN')).trim();
  if (!expected) {
    return { status: 503, error: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.' };
  }
  const cleanMode = String(mode || '').trim();
  const cleanToken = String(verifyToken || '').trim();
  const cleanChallenge = String(challenge || '').replace(/[\r\n]/g, '').slice(0, 256);

  const a = Buffer.from(cleanToken, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (cleanMode === 'subscribe' && a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { status: 200, challenge: cleanChallenge };
  }
  return { status: 403, error: 'Webhook verification failed.' };
}

export function sanitizeTemplateName(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 128);
  return /^[a-z][a-z0-9_]{1,127}$/.test(cleaned) ? cleaned : '';
}

export function sanitizeLanguageCode(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 16);
  return cleaned || 'en';
}

export function sanitizeTemplateParam(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 160);
}

const STOP_KEYWORDS = new Set([
  'stop',
  'stopall',
  'stop all',
  'unsubscribe',
  'cancel',
  'end',
  'quit',
  'opt out',
  'optout',
  'opt-out',
  'dont message',
  "don't message",
]);

const RESUBSCRIBE_KEYWORDS = new Set(['start', 'unstop', 'subscribe', 'opt in', 'optin', 'opt-in']);

export function detectOptOutKeyword(text: unknown): 'stop' | 'start' | null {
  const normalized = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[!.,?]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 40) return null;
  if (STOP_KEYWORDS.has(normalized)) return 'stop';
  if (RESUBSCRIBE_KEYWORDS.has(normalized)) return 'start';
  return null;
}

export const VENDOR_AD_WELCOME_REPLY_TEXT =
  'Hi thanks for messaging FindMyBites! Please share your menu with pricing, bakery name and area. Listing is FREE on www.findmybites.com.';

const VENDOR_SIGNUP_KEYWORDS = new Set(['list', 'join', 'bakery']);
const CUSTOMER_HELP_KEYWORDS = new Set(['cake', 'cakes', 'order', 'event', 'events']);
const VENDOR_AD_INFO_KEYWORDS = new Set([
  'hello',
  'hi',
  'hey',
  'hii',
  'hiii',
  'info',
  'information',
  'details',
  'detail',
  'more',
  'interested',
  'register',
  'signup',
  'namaste',
  'help',
  'how',
  'price',
  'cost',
  'charges',
  'free',
]);

export function detectInboundKeywordIntent(
  text: unknown
): 'vendor_signup' | 'customer_help' | 'vendor_ad_welcome' | null {
  const normalized = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || normalized.length > 300) return null;
  const words = normalized.split(' ');
  if (words.some((w) => VENDOR_SIGNUP_KEYWORDS.has(w))) return 'vendor_signup';
  if (words.some((w) => CUSTOMER_HELP_KEYWORDS.has(w))) return 'customer_help';
  if (words.some((w) => VENDOR_AD_INFO_KEYWORDS.has(w))) return 'vendor_ad_welcome';
  return null;
}

function hydrateStoredState(raw: unknown): WhatsAppCloudStoredState {
  const defaults = createDefaultWhatsAppCloudState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const triggers = { ...defaults.triggers };
  if (obj.triggers && typeof obj.triggers === 'object') {
    const rawTriggers = obj.triggers as Record<string, unknown>;
    for (const key of ALLOWED_WHATSAPP_TRIGGERS) {
      const entry = rawTriggers[key];
      if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>;
        const rawStatus = String(e.manualApprovalStatus || 'not_submitted');
        const manualApprovalStatus: ManualTemplateApprovalStatus =
          ALLOWED_MANUAL_TEMPLATE_STATUSES.includes(rawStatus as ManualTemplateApprovalStatus)
            ? (rawStatus as ManualTemplateApprovalStatus)
            : 'not_submitted';
        const storedTemplateName =
          typeof e.templateName === 'string' ? sanitizeTemplateName(e.templateName) : '';
        const storedEnabled = Boolean(e.enabled);

        // If an older DB row still has an untouched blank entry for one of the 5 Meta-verified
        // approved templates, prefill from defaults while preserving any explicit admin edits.
        const isUntouchedBlank =
          !storedTemplateName && manualApprovalStatus === 'not_submitted' && !storedEnabled;
        if (isUntouchedBlank && META_VERIFIED_APPROVED_TEMPLATES[key]) {
          triggers[key] = { ...defaults.triggers[key] };
          continue;
        }
        if (key === 'admin_new_lead' && isUntouchedBlank) {
          triggers[key] = { ...defaults.triggers.admin_new_lead };
          continue;
        }

        triggers[key] = {
          enabled: storedEnabled,
          templateName: storedTemplateName,
          languageCode: sanitizeLanguageCode(e.languageCode || 'en'),
          manualApprovalStatus,
          ...(typeof e.lastMetaStatusEvent === 'string' && e.lastMetaStatusEvent
            ? { lastMetaStatusEvent: e.lastMetaStatusEvent.slice(0, 64) }
            : {}),
          ...(typeof e.lastMetaStatusAtIso === 'string' && e.lastMetaStatusAtIso
            ? { lastMetaStatusAtIso: e.lastMetaStatusAtIso.slice(0, 40) }
            : {}),
        };
      }
    }
  }

  const optOuts: Record<string, WhatsAppOptOutRecord> = {};
  if (obj.optOuts && typeof obj.optOuts === 'object') {
    for (const [k, v] of Object.entries(obj.optOuts as Record<string, unknown>).slice(
      0,
      MAX_OPT_OUT_RECORDS
    )) {
      if (v && typeof v === 'object') {
        const rec = v as Record<string, unknown>;
        if (typeof rec.phoneHash === 'string' && typeof rec.optedOutAtIso === 'string') {
          optOuts[k] = {
            phoneHash: rec.phoneHash.slice(0, 64),
            phoneLast4: String(rec.phoneLast4 || '****').slice(0, 8),
            optedOutAtIso: rec.optedOutAtIso.slice(0, 40),
            source: rec.source === 'admin' ? 'admin' : 'webhook_stop',
          };
        }
      }
    }
  }

  const webhookEvents = Array.isArray(obj.webhookEvents)
    ? (obj.webhookEvents as WhatsAppWebhookEventEntry[]).slice(0, MAX_WEBHOOK_EVENT_LOGS)
    : [];
  const sendAuditLog = Array.isArray(obj.sendAuditLog)
    ? (obj.sendAuditLog as WhatsAppSendAuditEntry[]).slice(0, MAX_SEND_AUDIT_LOGS)
    : [];

  const marketingTemplates = createDefaultMarketingTemplates();
  if (obj.marketingTemplates && typeof obj.marketingTemplates === 'object') {
    const rawMkt = obj.marketingTemplates as Record<string, unknown>;
    for (const key of ALLOWED_MARKETING_TEMPLATES) {
      const entry = rawMkt[key];
      if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>;
        const rawStatus = String(e.manualApprovalStatus || 'not_submitted');
        const manualApprovalStatus: ManualTemplateApprovalStatus =
          ALLOWED_MANUAL_TEMPLATE_STATUSES.includes(rawStatus as ManualTemplateApprovalStatus)
            ? (rawStatus as ManualTemplateApprovalStatus)
            : 'not_submitted';
        marketingTemplates[key] = {
          templateName: key,
          languageCode: sanitizeLanguageCode(e.languageCode || 'en'),
          manualApprovalStatus,
          bodyText: MARKETING_TEMPLATE_BODIES[key],
          ...(typeof e.lastMetaStatusEvent === 'string' && e.lastMetaStatusEvent
            ? { lastMetaStatusEvent: e.lastMetaStatusEvent.slice(0, 64) }
            : {}),
          ...(typeof e.lastMetaStatusAtIso === 'string' && e.lastMetaStatusAtIso
            ? { lastMetaStatusAtIso: e.lastMetaStatusAtIso.slice(0, 40) }
            : {}),
        };
      }
    }
  }

  const rawStoredAdminPhone =
    typeof obj.adminAlertPhone === 'string' ? obj.adminAlertPhone.slice(0, 32) : '';
  const safeAdminAlertPhone = isFindMyBitesSenderPhone(rawStoredAdminPhone)
    ? ''
    : rawStoredAdminPhone;

  const greetedSenders: Record<string, string> = {};
  if (obj.greetedSenders && typeof obj.greetedSenders === 'object') {
    for (const [k, v] of Object.entries(obj.greetedSenders as Record<string, unknown>).slice(
      0,
      MAX_OPT_OUT_RECORDS
    )) {
      if (typeof k === 'string' && typeof v === 'string') {
        greetedSenders[k.slice(0, 64)] = v.slice(0, 40);
      }
    }
  }

  return {
    version: 1,
    adminAlertPhone: safeAdminAlertPhone,
    triggers,
    marketingTemplates,
    lastWebhookAtIso: typeof obj.lastWebhookAtIso === 'string' ? obj.lastWebhookAtIso : null,
    lastWebhookKind: typeof obj.lastWebhookKind === 'string' ? obj.lastWebhookKind.slice(0, 48) : null,
    lastWebhookField:
      typeof obj.lastWebhookField === 'string' ? obj.lastWebhookField.slice(0, 48) : null,
    optOuts,
    greetedSenders,
    webhookEvents,
    sendAuditLog,
    updatedAtIso: typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso : defaults.updatedAtIso,
  };
}

export async function loadWhatsAppCloudState(
  supabase: SupabaseClient | null
): Promise<WhatsAppCloudStoredState> {
  if (!supabase) {
    if (!memoryState) memoryState = createDefaultWhatsAppCloudState();
    return memoryState;
  }
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('site_keywords')
      .eq('id', WHATSAPP_CLOUD_SETTINGS_ROW_ID)
      .maybeSingle();
    if (!error && data && typeof data.site_keywords === 'string' && data.site_keywords.trim()) {
      const hydrated = hydrateStoredState(JSON.parse(data.site_keywords));
      memoryState = hydrated;
      return hydrated;
    }
  } catch (err) {
    console.warn(
      '[WhatsAppCloud] State load fallback:',
      scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
    );
  }
  if (!memoryState) memoryState = createDefaultWhatsAppCloudState();
  return memoryState;
}

export async function saveWhatsAppCloudState(
  supabase: SupabaseClient | null,
  state: WhatsAppCloudStoredState
): Promise<void> {
  const nextState: WhatsAppCloudStoredState = {
    ...state,
    webhookEvents: state.webhookEvents.slice(0, MAX_WEBHOOK_EVENT_LOGS),
    sendAuditLog: state.sendAuditLog.slice(0, MAX_SEND_AUDIT_LOGS),
    updatedAtIso: new Date().toISOString(),
  };
  memoryState = nextState;

  if (!supabase) return;
  try {
    const { error } = await supabase.from('site_settings').upsert(
      {
        id: WHATSAPP_CLOUD_SETTINGS_ROW_ID,
        site_title: 'WhatsApp Cloud API State',
        site_description: 'Server-side WhatsApp Cloud API config, webhook logs, and send audit',
        require_vendor_approval: false,
        snowfall_enabled: false,
        promo_enabled: false,
        promo_text: '',
        promo_cta_label: '',
        site_keywords: JSON.stringify(nextState),
        updated_by: 'system',
        updated_at: nextState.updatedAtIso,
      },
      { onConflict: 'id' }
    );
    if (error) {
      console.warn('[WhatsAppCloud] State persist warning:', scrubWhatsAppSecrets(error.message));
    }
  } catch (err) {
    console.warn(
      '[WhatsAppCloud] State persist exception:',
      scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
    );
  }
}

export async function isPhoneOptedOut(
  supabase: SupabaseClient | null,
  e164: string
): Promise<boolean> {
  const hash = hashPhoneForOptOut(e164);
  if (memoryOptOuts.has(hash)) return true;
  const state = await loadWhatsAppCloudState(supabase);
  return Boolean(state.optOuts[hash]);
}

export async function setPhoneOptOut(
  supabase: SupabaseClient | null,
  rawPhone: string,
  optedOut: boolean,
  source: 'webhook_stop' | 'admin' = 'webhook_stop'
): Promise<{ ok: boolean; e164?: string; last4?: string }> {
  const parsed = normalizeIndianE164(rawPhone);
  if (!parsed.ok) return { ok: false };
  const hash = hashPhoneForOptOut(parsed.e164);
  const state = await loadWhatsAppCloudState(supabase);
  if (optedOut) {
    memoryOptOuts.add(hash);
    state.optOuts[hash] = {
      phoneHash: hash,
      phoneLast4: parsed.last4,
      optedOutAtIso: new Date().toISOString(),
      source,
    };
  } else {
    memoryOptOuts.delete(hash);
    delete state.optOuts[hash];
  }
  await saveWhatsAppCloudState(supabase, state);
  return { ok: true, e164: parsed.e164, last4: parsed.last4 };
}

async function appendSendAudit(
  supabase: SupabaseClient | null,
  entry: Omit<WhatsAppSendAuditEntry, 'id' | 'sentAtIso'>
): Promise<void> {
  const state = await loadWhatsAppCloudState(supabase);
  state.sendAuditLog.unshift({
    id: `wa_send_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    sentAtIso: new Date().toISOString(),
    ...entry,
  });
  state.sendAuditLog = state.sendAuditLog.slice(0, MAX_SEND_AUDIT_LOGS);
  await saveWhatsAppCloudState(supabase, state);
}

/**
 * Server-only WhatsApp Cloud API template sender using Meta Graph API.
 * - Fails closed if WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, or WHATSAPP_WABA_ID are missing.
 * - Validates Indian E.164 numbers (+91[6-9]XXXXXXXXX).
 * - Enforces opt-in flag & STOP opt-out registry.
 * - Applies per-recipient & global rate limits.
 * - Writes minimal audit log WITHOUT message body/parameter secrets or tokens.
 * - Never logs access tokens.
 */
export async function sendWhatsAppTemplate(
  to: string,
  template: string,
  params: Array<string | number> = [],
  options: SendWhatsAppTemplateOptions = {}
): Promise<SendWhatsAppTemplateResult> {
  const {
    languageCode = 'en',
    optedIn = true,
    trigger = 'direct',
    supabase = null,
    fetchImpl = fetch,
    skipOptInCheck = false,
    skipRateLimit = false,
    skipAuditLog = false,
  } = options;

  const accessToken = getEnvValue('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = getEnvValue('WHATSAPP_PHONE_NUMBER_ID');
  const wabaId = getEnvValue('WHATSAPP_WABA_ID');

  // Fail closed when env vars are missing
  if (!accessToken || !phoneNumberId || !wabaId) {
    return {
      ok: false,
      skipped: true,
      reason: 'not_configured',
      error: 'WhatsApp Cloud API is not configured.',
    };
  }

  const cleanTemplate = sanitizeTemplateName(template);
  if (!cleanTemplate) {
    return {
      ok: false,
      skipped: true,
      reason: 'invalid_template',
      error: 'Invalid WhatsApp template name.',
    };
  }

  const parsedPhone = normalizeIndianE164(to);
  if (!parsedPhone.ok) {
    return {
      ok: false,
      skipped: true,
      reason: 'invalid_phone',
      error: parsedPhone.error,
    };
  }

  if (!skipOptInCheck && optedIn !== true) {
    if (!skipAuditLog) {
      await appendSendAudit(supabase, {
        trigger,
        templateName: cleanTemplate,
        toLast4: parsedPhone.last4,
        paramCount: params.length,
        ok: false,
        reason: 'not_opted_in',
      });
    }
    return {
      ok: false,
      skipped: true,
      reason: 'not_opted_in',
      error: 'Recipient has not opted in to WhatsApp notifications.',
    };
  }

  if (await isPhoneOptedOut(supabase, parsedPhone.e164)) {
    if (!skipAuditLog) {
      await appendSendAudit(supabase, {
        trigger,
        templateName: cleanTemplate,
        toLast4: parsedPhone.last4,
        paramCount: params.length,
        ok: false,
        reason: 'opted_out',
      });
    }
    return {
      ok: false,
      skipped: true,
      reason: 'opted_out',
      error: 'Recipient opted out via STOP.',
    };
  }

  if (!skipRateLimit) {
    const [recipientRl, globalRl] = await Promise.all([
      checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('wa-cloud-rcpt-hr', parsedPhone.e164),
        60 * 60,
        5
      ),
      checkServerlessRateLimit(supabase, 'wa-cloud-global-min', 60, 60),
    ]);
    if (!recipientRl.allowed || !globalRl.allowed) {
      if (!skipAuditLog) {
        await appendSendAudit(supabase, {
          trigger,
          templateName: cleanTemplate,
          toLast4: parsedPhone.last4,
          paramCount: params.length,
          ok: false,
          reason: 'rate_limited',
        });
      }
      return {
        ok: false,
        skipped: true,
        reason: 'rate_limited',
        error: 'WhatsApp notification rate limit reached.',
      };
    }
  }

  const cleanParams = params
    .slice(0, 10)
    .map((p) => sanitizeTemplateParam(p) || '-');

  const bodyPayload: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: parsedPhone.graphDigits,
    type: 'template',
    template: {
      name: cleanTemplate,
      language: { code: sanitizeLanguageCode(languageCode) },
      ...(cleanParams.length > 0
        ? {
            components: [
              {
                type: 'body',
                parameters: cleanParams.map((text) => ({ type: 'text', text })),
              },
            ],
          }
        : {}),
    },
  };

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    let responseJson: Record<string, unknown> = {};
    try {
      responseJson = (await response.json()) as Record<string, unknown>;
    } catch {
      responseJson = {};
    }

    if (!response.ok) {
      const metaErr = parseScrubbedGraphError(responseJson, response.status);
      const safeErrCode = metaErr.errorCode
        ? `Graph HTTP ${response.status} (${metaErr.errorCode})`
        : `Graph HTTP ${response.status}`;
      if (!skipAuditLog) {
        await appendSendAudit(supabase, {
          trigger,
          templateName: cleanTemplate,
          toLast4: parsedPhone.last4,
          paramCount: cleanParams.length,
          ok: false,
          reason: 'graph_error',
          httpStatus: response.status,
          errorCode: metaErr.errorCode,
          errorMessage: metaErr.errorMessage,
          fbtraceId: metaErr.fbtraceId,
        });
      }
      console.warn(
        `[WhatsAppCloud] Send failed for template="${cleanTemplate}": ${scrubWhatsAppSecrets(safeErrCode)} ${metaErr.errorMessage || ''}`.trim()
      );
      return {
        ok: false,
        reason: 'graph_error',
        httpStatus: response.status,
        error: safeErrCode,
      };
    }

    const messagesArr = Array.isArray(responseJson.messages)
      ? (responseJson.messages as Array<{ id?: unknown }>)
      : [];
    const messageId =
      typeof messagesArr[0]?.id === 'string' ? messagesArr[0].id.slice(0, 120) : undefined;

    if (!skipAuditLog) {
      await appendSendAudit(supabase, {
        trigger,
        templateName: cleanTemplate,
        toLast4: parsedPhone.last4,
        paramCount: cleanParams.length,
        ok: true,
        httpStatus: response.status,
        messageId,
      });
    }

    return {
      ok: true,
      httpStatus: response.status,
      messageId,
    };
  } catch (err) {
    if (!skipAuditLog) {
      await appendSendAudit(supabase, {
        trigger,
        templateName: cleanTemplate,
        toLast4: parsedPhone.last4,
        paramCount: cleanParams.length,
        ok: false,
        reason: 'network_error',
      });
    }
    const safeMsg = scrubWhatsAppSecrets(err instanceof Error ? err.message : 'Network error');
    console.warn(`[WhatsAppCloud] Network error for template="${cleanTemplate}":`, safeMsg);
    return {
      ok: false,
      reason: 'network_error',
      error: safeMsg,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * High-level trigger dispatcher enforcing the strict 5-trigger allowlist,
 * manual admin template approval status, opt-in flags, and STOP opt-outs.
 * Never throws so core order/listing/lead endpoints stay fast and reliable.
 */
export async function notifyWhatsAppTrigger(
  supabase: SupabaseClient | null,
  trigger: WhatsAppTriggerKey,
  input: {
    to?: string | null;
    params: Array<string | number>;
    optedIn: boolean;
    skipOptInCheck?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<SendWhatsAppTemplateResult> {
  try {
    if (!ALLOWED_WHATSAPP_TRIGGERS.includes(trigger)) {
      return { ok: false, skipped: true, reason: 'trigger_disabled' };
    }
    const cfgStatus = getWhatsAppConfigStatus();
    if (!cfgStatus.sendingConfigured) {
      return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const state = await loadWhatsAppCloudState(supabase);
    const triggerCfg = state.triggers[trigger];
    if (!triggerCfg || !triggerCfg.enabled) {
      return { ok: false, skipped: true, reason: 'trigger_disabled' };
    }
    if (!triggerCfg.templateName || triggerCfg.manualApprovalStatus !== 'approved') {
      return { ok: false, skipped: true, reason: 'template_not_approved' };
    }

    const isAdminTrigger = trigger === 'admin_new_listing' || trigger === 'admin_new_lead';
    const envAdminPhone = (process.env.WHATSAPP_ADMIN_ALERT_PHONE || '').trim();
    const recipientPhone = isAdminTrigger
      ? (input.to || state.adminAlertPhone || envAdminPhone || '').trim()
      : String(input.to || '').trim();
    if (!recipientPhone) {
      return { ok: false, skipped: true, reason: 'invalid_phone' };
    }
    if (isAdminTrigger && isFindMyBitesSenderPhone(recipientPhone)) {
      return {
        ok: false,
        skipped: true,
        reason: 'invalid_phone',
        error: 'Admin alert recipient cannot be the FindMyBites sender number (+91 77998 74374).',
      };
    }

    return await sendWhatsAppTemplate(recipientPhone, triggerCfg.templateName, input.params, {
      languageCode: triggerCfg.languageCode || 'en',
      optedIn: isAdminTrigger || input.skipOptInCheck ? true : input.optedIn,
      skipOptInCheck: isAdminTrigger || Boolean(input.skipOptInCheck),
      trigger,
      supabase,
      fetchImpl: input.fetchImpl,
    });
  } catch (err) {
    console.warn(
      `[WhatsAppCloud] Trigger "${trigger}" skipped:`,
      scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
    );
    return { ok: false, skipped: true, reason: 'network_error' };
  }
}

export interface WhatsAppDeliveryStatusUpdate {
  messageId: string;
  status: string;
  errorCode?: string;
  errorMessage?: string;
  receivedAtIso: string;
}

type DeliveryStatusHook = (
  supabase: SupabaseClient | null,
  update: WhatsAppDeliveryStatusUpdate
) => Promise<void>;

let deliveryStatusHook: DeliveryStatusHook | null = null;

export function registerWhatsAppDeliveryStatusHook(hook: DeliveryStatusHook | null): void {
  deliveryStatusHook = hook;
}

// ============================================================================
// CUSTOMER MARKETING OPT-IN STORE (Server-side & Admin-only; never public API)
// ============================================================================

async function loadMarketingOptIns(
  supabase: SupabaseClient | null
): Promise<Record<string, StoredCustomerMarketingOptIn>> {
  if (!supabase) {
    if (!memoryMarketingOptIns) memoryMarketingOptIns = {};
    return memoryMarketingOptIns;
  }
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('site_keywords')
      .eq('id', WHATSAPP_MARKETING_OPTINS_ROW_ID)
      .maybeSingle();
    if (error || !data || typeof data.site_keywords !== 'string' || !data.site_keywords.trim()) {
      return memoryMarketingOptIns || {};
    }
    const parsed = JSON.parse(data.site_keywords) as Record<string, StoredCustomerMarketingOptIn>;
    if (parsed && typeof parsed === 'object') {
      memoryMarketingOptIns = parsed;
      return parsed;
    }
  } catch {
    // Fallback cleanly
  }
  return memoryMarketingOptIns || {};
}

async function saveMarketingOptIns(
  supabase: SupabaseClient | null,
  records: Record<string, StoredCustomerMarketingOptIn>
): Promise<void> {
  const entries = Object.entries(records).slice(-MAX_MARKETING_OPTIN_RECORDS);
  const pruned = Object.fromEntries(entries);
  memoryMarketingOptIns = pruned;
  if (!supabase) return;
  try {
    const nowIso = new Date().toISOString();
    await supabase.from('site_settings').upsert(
      {
        id: WHATSAPP_MARKETING_OPTINS_ROW_ID,
        require_vendor_approval: false,
        snowfall_enabled: false,
        promo_enabled: false,
        promo_text: '',
        promo_cta_label: '',
        site_title: 'WhatsApp Marketing Opt-Ins',
        site_description: 'Server-side customer marketing opt-in registry (Admin-only)',
        site_keywords: JSON.stringify(pruned),
        updated_by: 'system',
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    );
  } catch (err) {
    console.warn(
      '[WhatsAppCloud] Failed to persist marketing opt-ins:',
      scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
    );
  }
}

function cleanSegmentLabel(raw: unknown, fallback: string): string {
  const s = String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  return s || fallback;
}

export async function recordCustomerMarketingOptIn(
  supabase: SupabaseClient | null,
  input: {
    phone: string;
    optedIn: boolean;
    source: 'lead_quote_form' | 'direct_order_checkout' | 'whatsapp_keyword_reply';
    name?: string;
    city?: string;
    area?: string;
    category?: string;
  }
): Promise<{ ok: boolean; reason?: string }> {
  const parsed = normalizeIndianE164(input.phone);
  if (!parsed.ok) return { ok: false, reason: 'invalid_phone' };

  const records = await loadMarketingOptIns(supabase);
  const phoneHash = hashPhoneForOptOut(parsed.e164);
  const nowIso = new Date().toISOString();
  const prev = records[phoneHash];

  records[phoneHash] = {
    phoneHash,
    phoneLast4: parsed.last4,
    e164: parsed.e164,
    name: cleanSegmentLabel(input.name || prev?.name, 'Customer'),
    city: cleanSegmentLabel(input.city || prev?.city, 'Hyderabad'),
    area: cleanSegmentLabel(input.area || prev?.area, 'Hyderabad'),
    category: cleanSegmentLabel(input.category || prev?.category, 'Bakers & Cakes'),
    marketingOptIn: input.optedIn === true,
    optedInAtIso: input.optedIn === true ? nowIso : prev?.optedInAtIso || nowIso,
    source: input.source,
    updatedAtIso: nowIso,
  };

  await saveMarketingOptIns(supabase, records);
  return { ok: true };
}

export interface CustomerMarketingSegmentsSummary {
  totalOptedInActive: number;
  totalSuppressedByStop: number;
  filteredCount: number;
  byArea: Array<{ area: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  recentMasked: Array<{
    phoneLast4: string;
    area: string;
    category: string;
    source: string;
    optedInAtIso: string;
  }>;
}

export async function getCustomerMarketingSegments(
  supabase: SupabaseClient | null,
  filter?: { area?: string; category?: string }
): Promise<CustomerMarketingSegmentsSummary> {
  const [state, records] = await Promise.all([
    loadWhatsAppCloudState(supabase),
    loadMarketingOptIns(supabase),
  ]);

  const optedInAll = Object.values(records).filter((rec) => rec.marketingOptIn === true);
  const active = optedInAll.filter(
    (rec) => !state.optOuts[rec.phoneHash] && !memoryOptOuts.has(rec.phoneHash)
  );
  const totalSuppressedByStop = optedInAll.length - active.length;

  const areaCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();

  for (const rec of active) {
    const areaKey = rec.area || rec.city || 'Hyderabad';
    const catKey = rec.category || 'Bakers & Cakes';
    areaCounts.set(areaKey, (areaCounts.get(areaKey) || 0) + 1);
    categoryCounts.set(catKey, (categoryCounts.get(catKey) || 0) + 1);
  }

  const areaFilter = (filter?.area || '').trim().toLowerCase();
  const catFilter = (filter?.category || '').trim().toLowerCase();
  const filteredCount = active.filter((rec) => {
    if (areaFilter && areaFilter !== 'all' && rec.area.toLowerCase() !== areaFilter) return false;
    if (catFilter && catFilter !== 'all' && rec.category.toLowerCase() !== catFilter) return false;
    return true;
  }).length;

  const byArea = Array.from(areaCounts.entries())
    .map(([area, count]) => ({ area, count }))
    .sort((a, b) => b.count - a.count);
  const byCategory = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const recentMasked = [...active]
    .sort((a, b) => b.optedInAtIso.localeCompare(a.optedInAtIso))
    .slice(0, 25)
    .map((r) => ({
      phoneLast4: r.phoneLast4,
      area: r.area,
      category: r.category,
      source: r.source,
      optedInAtIso: r.optedInAtIso,
    }));

  return {
    totalOptedInActive: active.length,
    totalSuppressedByStop,
    filteredCount,
    byArea,
    byCategory,
    recentMasked,
  };
}

function csvCell(val: string): string {
  let s = String(val || '').replace(/\r?\n/g, ' ');
  // Neutralize spreadsheet formula prefixes while keeping valid Indian +91 phone numbers intact
  if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^\+91[6-9]\d{9}$/.test(s))) {
    s = `'${s}`;
  }
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function exportCustomerMarketingOptInsCsv(
  supabase: SupabaseClient | null
): Promise<string> {
  const [state, records] = await Promise.all([
    loadWhatsAppCloudState(supabase),
    loadMarketingOptIns(supabase),
  ]);
  const active = Object.values(records).filter(
    (rec) => rec.marketingOptIn === true && !state.optOuts[rec.phoneHash] && !memoryOptOuts.has(rec.phoneHash)
  );
  const header = ['phone_e164', 'name', 'city', 'area', 'category', 'source', 'opted_in_at_iso'];
  const rows = active.map((r) =>
    [r.e164, r.name, r.city, r.area, r.category, r.source, r.optedInAtIso].map(csvCell).join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export async function sendManualMarketingCampaign(
  supabase: SupabaseClient | null,
  input: {
    templateKey: WhatsAppMarketingTemplateKey;
    area?: string;
    category?: string;
    confirmedRecipientCount: number;
    browseUrl?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<{
  ok: boolean;
  error?: string;
  matchedCount: number;
  sentCount: number;
  failedCount: number;
}> {
  if (!ALLOWED_MARKETING_TEMPLATES.includes(input.templateKey)) {
    return {
      ok: false,
      error: 'Unsupported marketing template.',
      matchedCount: 0,
      sentCount: 0,
      failedCount: 0,
    };
  }

  const [state, records] = await Promise.all([
    loadWhatsAppCloudState(supabase),
    loadMarketingOptIns(supabase),
  ]);

  const tpl = state.marketingTemplates[input.templateKey];
  if (!tpl || tpl.manualApprovalStatus !== 'approved') {
    return {
      ok: false,
      error: `Template "${input.templateKey}" is not marked Approved in Meta. Sending blocked.`,
      matchedCount: 0,
      sentCount: 0,
      failedCount: 0,
    };
  }

  const areaFilter = (input.area || '').trim().toLowerCase();
  const catFilter = (input.category || '').trim().toLowerCase();

  const matched = Object.values(records).filter((rec) => {
    if (rec.marketingOptIn !== true) return false;
    if (state.optOuts[rec.phoneHash] || memoryOptOuts.has(rec.phoneHash)) return false;
    if (areaFilter && areaFilter !== 'all' && rec.area.toLowerCase() !== areaFilter) return false;
    if (catFilter && catFilter !== 'all' && rec.category.toLowerCase() !== catFilter) return false;
    return true;
  });

  if (matched.length === 0) {
    return {
      ok: false,
      error: 'No opted-in recipients match the selected segment.',
      matchedCount: 0,
      sentCount: 0,
      failedCount: 0,
    };
  }

  if (Number(input.confirmedRecipientCount) !== matched.length) {
    return {
      ok: false,
      error: `Confirmation count mismatch: expected ${matched.length} recipient(s). Please review and confirm again.`,
      matchedCount: matched.length,
      sentCount: 0,
      failedCount: 0,
    };
  }

  const origin =
    (process.env.APP_URL || '').trim().replace(/\/+$/, '') || 'https://www.findmybites.com';
  const safeBrowseUrl =
    input.browseUrl && /^https:\/\/[a-z0-9.-]+/i.test(input.browseUrl.trim())
      ? input.browseUrl.trim().slice(0, 200)
      : `${origin}/`;

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of matched) {
    const res = await sendWhatsAppTemplate(
      recipient.e164,
      tpl.templateName,
      [recipient.name || 'there', recipient.area || recipient.city || 'Hyderabad', safeBrowseUrl],
      {
        languageCode: tpl.languageCode || 'en',
        optedIn: true,
        trigger: 'direct',
        supabase,
        fetchImpl: input.fetchImpl,
      }
    );
    if (res.ok) sentCount += 1;
    else failedCount += 1;
  }

  return {
    ok: true,
    matchedCount: matched.length,
    sentCount,
    failedCount,
  };
}

// ============================================================================
// SCRUBBED META GRAPH ERROR PARSER
// ============================================================================

function parseScrubbedGraphError(
  responseJson: Record<string, unknown>,
  httpStatus: number
): {
  errorCode: string;
  errorMessage?: string;
  fbtraceId?: string;
} {
  const errObj =
    responseJson && typeof responseJson.error === 'object' && responseJson.error !== null
      ? (responseJson.error as Record<string, unknown>)
      : {};
  const code = errObj.code !== undefined ? String(errObj.code).slice(0, 24) : '';
  const subcode = errObj.error_subcode !== undefined ? String(errObj.error_subcode).slice(0, 24) : '';
  const errData =
    errObj.error_data && typeof errObj.error_data === 'object'
      ? (errObj.error_data as Record<string, unknown>)
      : {};
  const rawMessage = typeof errObj.message === 'string' ? errObj.message : '';
  const rawDetails = typeof errData.details === 'string' ? errData.details : '';
  const combinedMsg = [rawMessage, rawDetails].filter(Boolean).join(' — ');
  const errorMessage = combinedMsg
    ? scrubWhatsAppSecrets(combinedMsg).replace(/[\r\n]+/g, ' ').slice(0, 220)
    : undefined;
  const fbtraceId =
    typeof errObj.fbtrace_id === 'string'
      ? scrubWhatsAppSecrets(errObj.fbtrace_id).slice(0, 80)
      : undefined;

  const parts: string[] = [];
  if (code) parts.push(`code=${code}`);
  if (subcode) parts.push(`subcode=${subcode}`);
  const errorCode = parts.length > 0 ? parts.join(' ') : `http=${httpStatus}`;

  return { errorCode, errorMessage, fbtraceId };
}

function resolveSafeHttpsOrigin(): string {
  const raw = stripSurroundingQuotes(String(process.env.APP_URL || '')).replace(/\/+$/, '');
  if (/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(raw)) {
    return raw;
  }
  return 'https://www.findmybites.com';
}

// ============================================================================
// CLICK-TO-WHATSAPP 24H INTERACTIVE KEYWORD REPLIES
// ============================================================================

function buildSignedFlowTokenForSender(e164: string): string {
  const payload = { phone: e164, utm_source: 'whatsapp_flow', utm_medium: 'keyword_reply', iat: Date.now() };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const secret =
    getEnvValue('WHATSAPP_APP_SECRET') || getEnvValue('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
  if (!secret) return `fmb_v0.${encoded}`;
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url').slice(0, 24);
  return `fmb_v1.${encoded}.${sig}`;
}

export interface SendInteractiveReplyResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  mode?: 'flow' | 'cta_url' | 'button' | 'text' | 'text_fallback';
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  fbtraceId?: string;
  messageId?: string;
  auditEntry?: WhatsAppSendAuditEntry;
}

async function postGraphMessage(
  endpoint: string,
  accessToken: string,
  bodyPayload: Record<string, unknown>,
  fetchFn: typeof fetch
): Promise<{
  ok: boolean;
  httpStatus?: number;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  fbtraceId?: string;
  networkError?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });
    let responseJson: Record<string, unknown> = {};
    try {
      responseJson = (await response.json()) as Record<string, unknown>;
    } catch {
      responseJson = {};
    }
    if (!response.ok) {
      const metaErr = parseScrubbedGraphError(responseJson, response.status);
      return {
        ok: false,
        httpStatus: response.status,
        errorCode: metaErr.errorCode,
        errorMessage: metaErr.errorMessage,
        fbtraceId: metaErr.fbtraceId,
      };
    }
    const messagesArr = Array.isArray(responseJson.messages)
      ? (responseJson.messages as Array<{ id?: unknown }>)
      : [];
    const messageId =
      typeof messagesArr[0]?.id === 'string' ? messagesArr[0].id.slice(0, 120) : undefined;
    return { ok: true, httpStatus: response.status, messageId };
  } catch (err) {
    return {
      ok: false,
      networkError: scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err)).slice(
        0,
        180
      ),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendWhatsAppInteractiveReply(
  to: string,
  kind:
    | 'vendor_signup'
    | 'vendor_ad_welcome'
    | 'customer_help'
    | 'marketing_optin_ack'
    | 'marketing_optout_ack',
  options: {
    supabase?: SupabaseClient | null;
    fetchImpl?: typeof fetch;
    skipAuditLog?: boolean;
  } = {}
): Promise<SendInteractiveReplyResult> {
  const makeAudit = (
    partial: Omit<WhatsAppSendAuditEntry, 'id' | 'sentAtIso' | 'trigger' | 'paramCount'>
  ): WhatsAppSendAuditEntry => ({
    id: `wa_send_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    sentAtIso: new Date().toISOString(),
    trigger: 'keyword_reply',
    paramCount: 0,
    ...partial,
  });

  const finalize = async (result: SendInteractiveReplyResult): Promise<SendInteractiveReplyResult> => {
    if (!options.skipAuditLog && result.auditEntry) {
      await appendSendAudit(options.supabase ?? null, {
        trigger: result.auditEntry.trigger,
        templateName: result.auditEntry.templateName,
        toLast4: result.auditEntry.toLast4,
        paramCount: result.auditEntry.paramCount,
        ok: result.auditEntry.ok,
        reason: result.auditEntry.reason,
        httpStatus: result.auditEntry.httpStatus,
        errorCode: result.auditEntry.errorCode,
        errorMessage: result.auditEntry.errorMessage,
        fbtraceId: result.auditEntry.fbtraceId,
        messageId: result.auditEntry.messageId,
      });
    }
    return result;
  };

  const parsed = normalizeIndianE164(to);
  if (!parsed.ok) {
    const auditEntry = makeAudit({
      templateName: `keyword:${kind}`,
      toLast4: '****',
      ok: false,
      reason: 'invalid_phone',
      errorMessage: parsed.error,
    });
    return finalize({ ok: false, skipped: true, reason: 'invalid_phone', auditEntry });
  }

  const cfg = getWhatsAppConfigStatus();
  if (!cfg.sendingConfigured) {
    const auditEntry = makeAudit({
      templateName: `keyword:${kind}`,
      toLast4: parsed.last4,
      ok: false,
      reason: 'not_configured',
      errorMessage: `Missing env: ${cfg.missingEnvVars.join(', ')}`,
    });
    return finalize({ ok: false, skipped: true, reason: 'not_configured', auditEntry });
  }

  const optedOut = await isPhoneOptedOut(options.supabase ?? null, parsed.e164);
  if (optedOut) {
    const auditEntry = makeAudit({
      templateName: `keyword:${kind}`,
      toLast4: parsed.last4,
      ok: false,
      reason: 'opted_out',
    });
    return finalize({ ok: false, skipped: true, reason: 'opted_out', auditEntry });
  }

  // Per-phone keyword reply rate limit (max 6 replies / hour)
  const rlKey = hashPhoneForOptOut(parsed.e164);
  if (options.supabase) {
    const rl = await checkServerlessRateLimit(
      options.supabase,
      hashRateLimitKey('wa-keyword-reply', parsed.e164),
      60 * 60,
      6
    );
    if (!rl.allowed) {
      const auditEntry = makeAudit({
        templateName: `keyword:${kind}`,
        toLast4: parsed.last4,
        ok: false,
        reason: 'rate_limited',
      });
      return finalize({ ok: false, skipped: true, reason: 'rate_limited', auditEntry });
    }
  } else {
    const now = Date.now();
    const bucket = memoryKeywordRateLimits.get(rlKey);
    if (bucket && now < bucket.resetAtMs && bucket.count >= 6) {
      const auditEntry = makeAudit({
        templateName: `keyword:${kind}`,
        toLast4: parsed.last4,
        ok: false,
        reason: 'rate_limited',
      });
      return finalize({ ok: false, skipped: true, reason: 'rate_limited', auditEntry });
    }
    if (!bucket || now >= bucket.resetAtMs) {
      memoryKeywordRateLimits.set(rlKey, { count: 1, resetAtMs: now + 60 * 60 * 1000 });
    } else {
      bucket.count += 1;
    }
  }

  const origin = resolveSafeHttpsOrigin();
  const flowId = getWhatsAppEnvValue('WHATSAPP_FLOW_ID');
  const listingUrl = `${origin}/for-bakers?utm_source=whatsapp_keyword`;

  let primaryMode: 'flow' | 'cta_url' | 'button' | 'text' = 'text';
  let messageBody: Record<string, unknown>;
  let fallbackTextBody: Record<string, unknown> | null = null;

  if (kind === 'vendor_signup') {
    fallbackTextBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: `List your bakery free on FindMyBites!\n\nFree storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.\n\nStart your free listing here: ${listingUrl}\n\nReply STOP anytime to opt out.`,
      },
    };
    if (flowId) {
      primaryMode = 'flow';
      messageBody = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: parsed.graphDigits,
        type: 'interactive',
        interactive: {
          type: 'flow',
          header: { type: 'text', text: 'List your bakery free on FindMyBites' },
          body: {
            text: 'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.',
          },
          footer: { text: 'Takes under 2 minutes · Reply STOP to opt out' },
          action: {
            name: 'flow',
            parameters: {
              flow_message_version: '3',
              flow_token: buildSignedFlowTokenForSender(parsed.e164),
              flow_id: flowId,
              flow_cta: 'List my bakery free',
              flow_action: 'data_exchange',
            },
          },
        },
      };
    } else {
      primaryMode = 'cta_url';
      messageBody = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: parsed.graphDigits,
        type: 'interactive',
        interactive: {
          type: 'cta_url',
          header: { type: 'text', text: 'List your bakery free on FindMyBites' },
          body: {
            text: 'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.',
          },
          footer: { text: 'Reply STOP anytime to opt out' },
          action: {
            name: 'cta_url',
            parameters: {
              display_text: 'List my bakery free',
              url: listingUrl,
            },
          },
        },
      };
    }
  } else if (kind === 'vendor_ad_welcome') {
    primaryMode = 'text';
    messageBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: VENDOR_AD_WELCOME_REPLY_TEXT,
      },
    };
  } else if (kind === 'customer_help') {
    primaryMode = 'button';
    fallbackTextBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: `Looking for custom cakes, home food, catering, or party services? Browse local Hyderabad menus on FindMyBites: ${origin}/\n\nReply STOP anytime to opt out.`,
      },
    };
    messageBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: {
          text: `Looking for custom cakes, home food, catering, or party services? Browse local Hyderabad menus here: ${origin}/\n\nWant cake and event offers near you on WhatsApp? (Reply STOP anytime to opt out)`,
        },
        action: {
          buttons: [
            { type: 'reply', reply: { id: 'FMB_MKT_OPTIN_YES', title: 'Yes' } },
            { type: 'reply', reply: { id: 'FMB_MKT_OPTIN_NO', title: 'No' } },
          ],
        },
      },
    };
  } else if (kind === 'marketing_optin_ack') {
    primaryMode = 'text';
    messageBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'text',
      text: {
        body: `Saved! You're subscribed to FindMyBites cake & event offers near you. Browse anytime: ${origin}/ — Reply STOP to opt out.`,
      },
    };
  } else {
    primaryMode = 'text';
    messageBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: parsed.graphDigits,
      type: 'text',
      text: {
        body: `No problem—we won't send promotional offers. You can browse local bakers & event services anytime at ${origin}/`,
      },
    };
  }

  const accessToken = getEnvValue('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = getEnvValue('WHATSAPP_PHONE_NUMBER_ID');
  const phoneIdLast4 = phoneNumberId.length >= 4 ? phoneNumberId.slice(-4) : phoneNumberId || 'none';
  const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`;
  const fetchFn = options.fetchImpl ?? fetch;

  const primaryRes = await postGraphMessage(endpoint, accessToken, messageBody, fetchFn);
  if (primaryRes.ok) {
    const auditEntry = makeAudit({
      templateName: `keyword:${kind}(${primaryMode})`,
      toLast4: parsed.last4,
      ok: true,
      httpStatus: primaryRes.httpStatus,
      messageId: primaryRes.messageId,
    });
    return finalize({
      ok: true,
      mode: primaryMode,
      httpStatus: primaryRes.httpStatus,
      messageId: primaryRes.messageId,
      auditEntry,
    });
  }

  if (primaryRes.networkError) {
    console.warn(
      `[WhatsAppCloud] Keyword reply network error: kind=${kind} mode=${primaryMode} phoneIdLast4=${phoneIdLast4} err=${primaryRes.networkError}`
    );
    const auditEntry = makeAudit({
      templateName: `keyword:${kind}(${primaryMode})`,
      toLast4: parsed.last4,
      ok: false,
      reason: 'network_error',
      errorCode: 'network_error',
      errorMessage: primaryRes.networkError,
    });
    return finalize({
      ok: false,
      reason: 'network_error',
      mode: primaryMode,
      errorCode: 'network_error',
      errorMessage: primaryRes.networkError,
      auditEntry,
    });
  }

  console.warn(
    `[WhatsAppCloud] Keyword reply Graph error: kind=${kind} mode=${primaryMode} phoneIdLast4=${phoneIdLast4} http=${primaryRes.httpStatus} ${primaryRes.errorCode || ''} fbtrace=${primaryRes.fbtraceId || 'none'}`
  );

  // If an interactive message (cta_url / flow / button) fails with HTTP 400, automatically fall back to plain text with the link!
  if (fallbackTextBody && primaryRes.httpStatus === 400) {
    const fbRes = await postGraphMessage(endpoint, accessToken, fallbackTextBody, fetchFn);
    if (fbRes.ok) {
      console.log(
        `[WhatsAppCloud] Keyword reply plain-text fallback succeeded after ${primaryMode} HTTP 400 (${primaryRes.errorCode || ''})`
      );
      const auditEntry = makeAudit({
        templateName: `keyword:${kind}(text_fallback)`,
        toLast4: parsed.last4,
        ok: true,
        httpStatus: fbRes.httpStatus,
        errorCode: primaryRes.errorCode ? `primary:${primaryRes.errorCode}` : undefined,
        messageId: fbRes.messageId,
      });
      return finalize({
        ok: true,
        mode: 'text_fallback',
        httpStatus: fbRes.httpStatus,
        errorCode: primaryRes.errorCode ? `primary:${primaryRes.errorCode}` : undefined,
        messageId: fbRes.messageId,
        auditEntry,
      });
    }
    console.warn(
      `[WhatsAppCloud] Keyword reply plain-text fallback also failed: http=${fbRes.httpStatus || 0} ${fbRes.errorCode || fbRes.networkError || ''}`
    );
  }

  const auditEntry = makeAudit({
    templateName: `keyword:${kind}(${primaryMode})`,
    toLast4: parsed.last4,
    ok: false,
    reason: 'graph_error',
    httpStatus: primaryRes.httpStatus,
    errorCode: primaryRes.errorCode,
    errorMessage: primaryRes.errorMessage,
    fbtraceId: primaryRes.fbtraceId,
  });
  return finalize({
    ok: false,
    reason: 'graph_error',
    mode: primaryMode,
    httpStatus: primaryRes.httpStatus,
    errorCode: primaryRes.errorCode,
    errorMessage: primaryRes.errorMessage,
    fbtraceId: primaryRes.fbtraceId,
    auditEntry,
  });
}

/**
 * Records a scrubbed signature_rejected event when Meta POST hits /api/whatsapp/webhook
 * with a missing or mismatched X-Hub-Signature-256 header. Never stores raw body or secrets.
 */
export async function recordWhatsAppWebhookSignatureRejection(
  supabase: SupabaseClient | null,
  info: { hasSignatureHeader: boolean; bodyBytes: number }
): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const state = await loadWhatsAppCloudState(supabase);
    state.lastWebhookAtIso = nowIso;
    state.lastWebhookKind = 'signature_rejected';
    state.lastWebhookField = 'signature_check';
    state.webhookEvents.unshift({
      id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      receivedAtIso: nowIso,
      kind: 'signature_rejected',
      webhookField: 'signature_check',
      replyErrorCode: info.hasSignatureHeader ? 'invalid_hmac' : 'missing_header',
      replyErrorMessage: `X-Hub-Signature-256 failed (bytes=${info.bodyBytes})`,
    });
    state.webhookEvents = state.webhookEvents.slice(0, MAX_WEBHOOK_EVENT_LOGS);
    await saveWhatsAppCloudState(supabase, state);
  } catch (err) {
    console.warn(
      '[WhatsAppCloud] Failed to record signature rejection:',
      scrubWhatsAppSecrets(err instanceof Error ? err.message : String(err))
    );
  }
}

function normalizeDigitsOnly(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/**
 * Processes Meta WhatsApp webhook POST payloads:
 * - messages (handles STOP / START opt-out keywords, interactive Yes/No marketing opt-in,
 *   and LIST/JOIN/BAKERY or CAKE/ORDER/EVENT keyword replies without storing raw message body text)
 * - smb_message_echoes / history (Coexistence outbound echoes & history sync — logged safely, NEVER replied to)
 * - statuses (delivered / read / failed delivery receipts)
 * - message_template_status_update (records Meta status event without fabricating approval)
 * Persists a minimal, scrubbed event + send audit log and updates lastWebhookAtIso/Kind/Field.
 */
export async function processWhatsAppWebhookPayload(
  supabase: SupabaseClient | null,
  payload: unknown,
  opts: { fetchImpl?: typeof fetch; disableKeywordReplies?: boolean } = {}
): Promise<{
  eventsRecorded: number;
  optOutsUpdated: number;
  keywordRepliesTriggered: number;
  marketingOptInsUpdated: number;
  lastWebhookAtIso: string;
}> {
  const nowIso = new Date().toISOString();
  const state = await loadWhatsAppCloudState(supabase);
  state.lastWebhookAtIso = nowIso;

  const newEvents: WhatsAppWebhookEventEntry[] = [];
  const newAudits: WhatsAppSendAuditEntry[] = [];
  const seenMessageIds = new Set<string>(
    state.webhookEvents
      .filter((e) => e.kind === 'message' && typeof e.messageId === 'string' && e.messageId)
      .map((e) => e.messageId as string)
  );
  let optOutsUpdated = 0;
  let keywordRepliesTriggered = 0;
  let marketingOptInsUpdated = 0;

  const entries =
    payload &&
    typeof payload === 'object' &&
    Array.isArray((payload as { entry?: unknown }).entry)
      ? ((payload as { entry: unknown[] }).entry as Array<Record<string, unknown>>)
      : [];

  for (const entry of entries.slice(0, 20)) {
    const changes = Array.isArray(entry?.changes)
      ? (entry.changes as Array<Record<string, unknown>>)
      : [];

    for (const change of changes.slice(0, 20)) {
      const field = typeof change?.field === 'string' ? change.field.trim() : '';
      const value =
        change?.value && typeof change.value === 'object'
          ? (change.value as Record<string, unknown>)
          : {};
      const metadata =
        value.metadata && typeof value.metadata === 'object'
          ? (value.metadata as Record<string, unknown>)
          : {};
      const metaPhoneNumberId =
        typeof metadata.phone_number_id === 'string' ? metadata.phone_number_id.trim() : '';
      const phoneNumberIdLast4 =
        metaPhoneNumberId.length >= 4 ? metaPhoneNumberId.slice(-4) : metaPhoneNumberId || undefined;
      const businessDisplayDigits = normalizeDigitsOnly(metadata.display_phone_number);

      // 1. Template status updates from Meta
      if (field === 'message_template_status_update') {
        const templateName = sanitizeTemplateName(value.message_template_name);
        const templateEvent = String(value.event || 'UNKNOWN')
          .replace(/[^A-Za-z0-9_ -]/g, '')
          .slice(0, 64);

        newEvents.push({
          id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          receivedAtIso: nowIso,
          kind: 'template_update',
          webhookField: field,
          templateName: templateName || undefined,
          templateEvent,
        });

        // Attach observed Meta event metadata without fabricating approval
        if (templateName) {
          for (const key of ALLOWED_WHATSAPP_TRIGGERS) {
            if (state.triggers[key].templateName === templateName) {
              state.triggers[key].lastMetaStatusEvent = templateEvent;
              state.triggers[key].lastMetaStatusAtIso = nowIso;
            }
          }
          for (const key of ALLOWED_MARKETING_TEMPLATES) {
            if (state.marketingTemplates[key].templateName === templateName) {
              state.marketingTemplates[key].lastMetaStatusEvent = templateEvent;
              state.marketingTemplates[key].lastMetaStatusAtIso = nowIso;
            }
          }
        }
        continue;
      }

      // 2. Coexistence SMB Business App outbound echoes — log safely and NEVER reply (avoid loops!)
      if (field === 'smb_message_echoes') {
        const echoes = Array.isArray(value.message_echoes)
          ? (value.message_echoes as Array<Record<string, unknown>>)
          : Array.isArray(value.messages)
            ? (value.messages as Array<Record<string, unknown>>)
            : [];
        if (echoes.length === 0) {
          newEvents.push({
            id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
            receivedAtIso: nowIso,
            kind: 'smb_echo',
            webhookField: field,
            phoneNumberIdLast4,
            replyResult: 'ignored:smb_echo',
          });
        } else {
          for (const echo of echoes.slice(0, 30)) {
            const toDigits = normalizeDigitsOnly(echo.to || echo.from);
            newEvents.push({
              id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
              receivedAtIso: nowIso,
              kind: 'smb_echo',
              webhookField: field,
              phoneNumberIdLast4,
              messageId: typeof echo.id === 'string' ? echo.id.slice(0, 120) : undefined,
              fromLast4: toDigits.length >= 4 ? toDigits.slice(-4) : undefined,
              replyResult: 'ignored:smb_echo',
            });
          }
        }
        continue;
      }

      // 3. Coexistence chat history sync — log safely and NEVER auto-reply to historical messages!
      if (field === 'history' || field === 'smb_app_state_sync') {
        newEvents.push({
          id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          receivedAtIso: nowIso,
          kind: 'history',
          webhookField: field,
          phoneNumberIdLast4,
          replyResult: 'ignored:history_sync',
        });
        continue;
      }

      // 4. Delivery / Read / Failed message statuses
      if (Array.isArray(value.statuses)) {
        for (const st of (value.statuses as Array<Record<string, unknown>>).slice(0, 30)) {
          const recipientRaw = typeof st.recipient_id === 'string' ? st.recipient_id : '';
          const parsedRecipient = normalizeIndianE164(recipientRaw);
          const statusErrors = Array.isArray(st.errors)
            ? (st.errors as Array<Record<string, unknown>>)
            : [];
          const firstErr = statusErrors[0];
          const errCode =
            firstErr?.code !== undefined ? `code=${String(firstErr.code).slice(0, 24)}` : undefined;
          const errTitle =
            typeof firstErr?.title === 'string'
              ? scrubWhatsAppSecrets(firstErr.title).slice(0, 140)
              : undefined;
          const statusVal = typeof st.status === 'string' ? st.status.slice(0, 32) : 'unknown';
          const statusMsgId = typeof st.id === 'string' ? st.id.slice(0, 120) : undefined;
          newEvents.push({
            id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
            receivedAtIso: nowIso,
            kind: 'status',
            webhookField: field || 'messages',
            phoneNumberIdLast4,
            status: statusVal,
            messageId: statusMsgId,
            fromLast4: parsedRecipient.ok ? parsedRecipient.last4 : undefined,
            replyErrorCode: errCode,
            replyErrorMessage: errTitle,
          });
          if (statusMsgId && deliveryStatusHook) {
            try {
              await deliveryStatusHook(supabase, {
                messageId: statusMsgId,
                status: statusVal,
                errorCode: errCode,
                errorMessage: errTitle,
                receivedAtIso: nowIso,
              });
            } catch {
              // Non-fatal: webhook must always return 200 fast
            }
          }
        }
      }

      // 5. Incoming user messages (only on field === 'messages' or unspecified legacy test field)
      if ((field === '' || field === 'messages') && Array.isArray(value.messages)) {
        for (const msg of (value.messages as Array<Record<string, unknown>>).slice(0, 30)) {
          const fromRaw = typeof msg.from === 'string' ? msg.from : '';
          const fromDigits = normalizeDigitsOnly(fromRaw);
          const parsedFrom = normalizeIndianE164(fromRaw);
          const msgId = typeof msg.id === 'string' ? msg.id.slice(0, 120) : undefined;
          const msgType = typeof msg.type === 'string' ? msg.type : 'unknown';

          // Guard against own-number echo loop (Coexistence / self-send)
          if (
            (businessDisplayDigits && fromDigits && fromDigits === businessDisplayDigits) ||
            (metaPhoneNumberId && fromRaw === metaPhoneNumberId)
          ) {
            newEvents.push({
              id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
              receivedAtIso: nowIso,
              kind: 'smb_echo',
              webhookField: field || 'messages',
              phoneNumberIdLast4,
              messageId: msgId,
              fromLast4: fromDigits.length >= 4 ? fromDigits.slice(-4) : undefined,
              replyResult: 'ignored:own_echo',
            });
            continue;
          }

          // Dedupe repeated webhook deliveries of the exact same wamid
          if (msgId && seenMessageIds.has(msgId)) {
            newEvents.push({
              id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
              receivedAtIso: nowIso,
              kind: 'message',
              webhookField: field || 'messages',
              phoneNumberIdLast4,
              messageId: msgId,
              fromLast4: parsedFrom.ok ? parsedFrom.last4 : undefined,
              replyResult: 'skipped:duplicate_wamid',
            });
            continue;
          }
          if (msgId) seenMessageIds.add(msgId);

          let inboundText = '';
          let buttonReplyId = '';
          if (msgType === 'text' && msg.text && typeof msg.text === 'object') {
            inboundText = String((msg.text as { body?: unknown }).body || '');
          } else if (msgType === 'button' && msg.button && typeof msg.button === 'object') {
            inboundText = String(
              (msg.button as { text?: unknown; payload?: unknown }).text ||
                (msg.button as { payload?: unknown }).payload ||
                ''
            );
          } else if (msgType === 'interactive' && msg.interactive && typeof msg.interactive === 'object') {
            const inter = msg.interactive as {
              button_reply?: { id?: unknown; title?: unknown };
            };
            if (inter.button_reply) {
              buttonReplyId = String(inter.button_reply.id || '').trim();
              inboundText = String(inter.button_reply.title || '');
            }
          }

          const keywordAction = detectOptOutKeyword(inboundText);
          let optOutAction: 'opted_out' | 'opted_in' | undefined;
          let keywordMatched: WhatsAppWebhookEventEntry['keywordMatched'] = 'none';
          let replyResult: string | undefined;
          let replyHttpStatus: number | undefined;
          let replyErrorCode: string | undefined;
          let replyErrorMessage: string | undefined;

          if (parsedFrom.ok && keywordAction === 'stop') {
            const hash = hashPhoneForOptOut(parsedFrom.e164);
            memoryOptOuts.add(hash);
            state.optOuts[hash] = {
              phoneHash: hash,
              phoneLast4: parsedFrom.last4,
              optedOutAtIso: nowIso,
              source: 'webhook_stop',
            };
            optOutAction = 'opted_out';
            keywordMatched = 'stop';
            replyResult = 'opted_out_recorded';
            optOutsUpdated += 1;
          } else if (parsedFrom.ok && keywordAction === 'start') {
            const hash = hashPhoneForOptOut(parsedFrom.e164);
            memoryOptOuts.delete(hash);
            delete state.optOuts[hash];
            optOutAction = 'opted_in';
            keywordMatched = 'start';
            replyResult = 'opted_in_recorded';
            optOutsUpdated += 1;
          } else if (
            parsedFrom.ok &&
            (buttonReplyId === 'FMB_MKT_OPTIN_YES' || buttonReplyId === 'FMB_MKT_OPTIN_NO')
          ) {
            const optedIn = buttonReplyId === 'FMB_MKT_OPTIN_YES';
            keywordMatched = optedIn ? 'marketing_optin_yes' : 'marketing_optin_no';
            await recordCustomerMarketingOptIn(supabase, {
              phone: parsedFrom.e164,
              optedIn,
              source: 'whatsapp_keyword_reply',
            });
            marketingOptInsUpdated += 1;
            if (!opts.disableKeywordReplies) {
              const r = await sendWhatsAppInteractiveReply(
                parsedFrom.e164,
                optedIn ? 'marketing_optin_ack' : 'marketing_optout_ack',
                { supabase, fetchImpl: opts.fetchImpl, skipAuditLog: true }
              );
              if (r.auditEntry) newAudits.push(r.auditEntry);
              if (r.ok) {
                keywordRepliesTriggered += 1;
                replyResult = `sent:${r.mode || 'text'}`;
              } else {
                replyResult = `${r.skipped ? 'skipped' : 'error'}:${r.reason || 'unknown'}`;
              }
              replyHttpStatus = r.httpStatus;
              replyErrorCode = r.errorCode;
              replyErrorMessage = r.errorMessage;
            }
          } else {
            const explicitIntent = detectInboundKeywordIntent(inboundText);
            const senderHash = parsedFrom.ok ? hashPhoneForOptOut(parsedFrom.e164) : '';
            const alreadyGreeted =
              Boolean(senderHash) &&
              (memoryGreetedSenders.has(senderHash) || Boolean(state.greetedSenders?.[senderHash]));
            const isFirstMessageFallback =
              !explicitIntent &&
              parsedFrom.ok &&
              !alreadyGreeted &&
              inboundText.trim().length > 0;
            const intent = explicitIntent || (isFirstMessageFallback ? 'vendor_ad_welcome' : null);
            if (intent) {
              keywordMatched = intent;
              if (intent === 'vendor_ad_welcome' && senderHash) {
                memoryGreetedSenders.add(senderHash);
                state.greetedSenders = state.greetedSenders || {};
                state.greetedSenders[senderHash] = nowIso;
                const keys = Object.keys(state.greetedSenders);
                if (keys.length > MAX_OPT_OUT_RECORDS) {
                  delete state.greetedSenders[keys[0]];
                }
              }
              if (!parsedFrom.ok) {
                replyResult = 'skipped:invalid_phone';
                replyErrorMessage = parsedFrom.error;
              } else if (!opts.disableKeywordReplies) {
                const r = await sendWhatsAppInteractiveReply(parsedFrom.e164, intent, {
                  supabase,
                  fetchImpl: opts.fetchImpl,
                  skipAuditLog: true,
                });
                if (r.auditEntry) newAudits.push(r.auditEntry);
                if (r.ok) {
                  keywordRepliesTriggered += 1;
                  replyResult = `sent:${r.mode || 'interactive'}`;
                } else {
                  replyResult = `${r.skipped ? 'skipped' : 'error'}:${r.reason || 'unknown'}`;
                }
                replyHttpStatus = r.httpStatus;
                replyErrorCode = r.errorCode;
                replyErrorMessage = r.errorMessage;
              }
            }
          }

          newEvents.push({
            id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
            receivedAtIso: nowIso,
            kind: 'message',
            webhookField: field || 'messages',
            phoneNumberIdLast4,
            messageId: msgId,
            fromLast4: parsedFrom.ok
              ? parsedFrom.last4
              : fromDigits.length >= 4
                ? fromDigits.slice(-4)
                : undefined,
            optOutAction,
            keywordMatched,
            replyResult,
            replyHttpStatus,
            replyErrorCode,
            replyErrorMessage,
          });
        }
      }
    }
  }

  if (newEvents.length === 0) {
    newEvents.push({
      id: `wa_evt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      receivedAtIso: nowIso,
      kind: 'unknown',
    });
  }

  state.lastWebhookKind = newEvents[0]?.kind || 'unknown';
  state.lastWebhookField = newEvents[0]?.webhookField || null;
  state.webhookEvents = [...newEvents, ...state.webhookEvents].slice(0, MAX_WEBHOOK_EVENT_LOGS);
  if (newAudits.length > 0) {
    state.sendAuditLog = [...newAudits, ...state.sendAuditLog].slice(0, MAX_SEND_AUDIT_LOGS);
  }
  await saveWhatsAppCloudState(supabase, state);

  return {
    eventsRecorded: newEvents.length,
    optOutsUpdated,
    keywordRepliesTriggered,
    marketingOptInsUpdated,
    lastWebhookAtIso: nowIso,
  };
}

export interface AdminWhatsAppSettingsResponse {
  config: WhatsAppEnvConfigStatus;
  flowConfig: {
    privateKeyConfigured: boolean;
    publicKeyConfigured: boolean;
    appSecretConfigured: boolean;
    flowIdConfigured: boolean;
    ready: boolean;
    flowEndpointUrl: string;
  };
  webhookUrl: string;
  adminAlertPhone: string;
  lastWebhookAtIso: string | null;
  lastWebhookKind: string | null;
  lastWebhookField: string | null;
  optOutCount: number;
  triggers: Record<WhatsAppTriggerKey, WhatsAppTriggerConfig>;
  marketingTemplates: Record<WhatsAppMarketingTemplateKey, WhatsAppMarketingTemplateConfig>;
  recentWebhookEvents: WhatsAppWebhookEventEntry[];
  recentSendAudit: WhatsAppSendAuditEntry[];
  updatedAtIso: string;
}

export async function getAdminWhatsAppSettings(
  supabase: SupabaseClient | null
): Promise<AdminWhatsAppSettingsResponse> {
  const state = await loadWhatsAppCloudState(supabase);
  const origin = resolveSafeHttpsOrigin();
  const privateKeyConfigured = Boolean((process.env.WHATSAPP_FLOW_PRIVATE_KEY || '').trim());
  const publicKeyConfigured = Boolean((process.env.WHATSAPP_FLOW_PUBLIC_KEY || '').trim());
  const appSecretConfigured = Boolean(getWhatsAppEnvValue('WHATSAPP_APP_SECRET'));
  const flowIdConfigured = Boolean(getWhatsAppEnvValue('WHATSAPP_FLOW_ID'));

  return {
    config: getWhatsAppConfigStatus(),
    flowConfig: {
      privateKeyConfigured,
      publicKeyConfigured,
      appSecretConfigured,
      flowIdConfigured,
      ready: privateKeyConfigured && appSecretConfigured,
      flowEndpointUrl: `${origin}/api/whatsapp/flow`,
    },
    webhookUrl: `${origin}/api/whatsapp/webhook`,
    adminAlertPhone: state.adminAlertPhone,
    lastWebhookAtIso: state.lastWebhookAtIso,
    lastWebhookKind: state.lastWebhookKind ?? state.webhookEvents[0]?.kind ?? null,
    lastWebhookField: state.lastWebhookField ?? state.webhookEvents[0]?.webhookField ?? null,
    optOutCount: Object.keys(state.optOuts).length,
    triggers: state.triggers,
    marketingTemplates: state.marketingTemplates,
    recentWebhookEvents: state.webhookEvents.slice(0, 25),
    recentSendAudit: state.sendAuditLog.slice(0, 25),
    updatedAtIso: state.updatedAtIso,
  };
}

export async function updateAdminWhatsAppSettings(
  supabase: SupabaseClient | null,
  input: {
    adminAlertPhone?: string;
    triggers?: Partial<
      Record<
        WhatsAppTriggerKey,
        {
          enabled?: boolean;
          templateName?: string;
          languageCode?: string;
          manualApprovalStatus?: ManualTemplateApprovalStatus;
        }
      >
    >;
    marketingTemplates?: Partial<
      Record<
        WhatsAppMarketingTemplateKey,
        {
          languageCode?: string;
          manualApprovalStatus?: ManualTemplateApprovalStatus;
        }
      >
    >;
  }
): Promise<AdminWhatsAppSettingsResponse> {
  const state = await loadWhatsAppCloudState(supabase);

  if (typeof input.adminAlertPhone === 'string') {
    const trimmed = input.adminAlertPhone.trim();
    if (!trimmed) {
      state.adminAlertPhone = '';
    } else {
      const parsed = normalizeIndianE164(trimmed);
      if (!parsed.ok) {
        throw Object.assign(new Error(`Admin WhatsApp alert number: ${parsed.error}`), {
          status: 400,
        });
      }
      if (isFindMyBitesSenderPhone(parsed.e164)) {
        throw Object.assign(
          new Error(
            'Admin Alert WhatsApp number cannot be the FindMyBites sender number (+91 77998 74374). Enter Josh\'s personal WhatsApp number instead.'
          ),
          { status: 400 }
        );
      }
      state.adminAlertPhone = parsed.e164;
    }
  }

  if (input.triggers && typeof input.triggers === 'object') {
    for (const key of ALLOWED_WHATSAPP_TRIGGERS) {
      const patch = input.triggers[key];
      if (!patch || typeof patch !== 'object') continue;
      const current = state.triggers[key];
      const nextTemplateName =
        typeof patch.templateName === 'string'
          ? patch.templateName.trim()
            ? sanitizeTemplateName(patch.templateName)
            : ''
          : current.templateName;

      if (typeof patch.templateName === 'string' && patch.templateName.trim() && !nextTemplateName) {
        throw Object.assign(
          new Error(
            `Template name for "${key}" must use lowercase letters, numbers, and underscores only (e.g. fmb_vendor_welcome).`
          ),
          { status: 400 }
        );
      }

      const nextStatus: ManualTemplateApprovalStatus =
        typeof patch.manualApprovalStatus === 'string' &&
        ALLOWED_MANUAL_TEMPLATE_STATUSES.includes(
          patch.manualApprovalStatus as ManualTemplateApprovalStatus
        )
          ? (patch.manualApprovalStatus as ManualTemplateApprovalStatus)
          : current.manualApprovalStatus;

      state.triggers[key] = {
        ...current,
        enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
        templateName: nextTemplateName,
        languageCode:
          typeof patch.languageCode === 'string'
            ? sanitizeLanguageCode(patch.languageCode)
            : current.languageCode,
        manualApprovalStatus: nextStatus,
      };
    }
  }

  if (input.marketingTemplates && typeof input.marketingTemplates === 'object') {
    for (const key of ALLOWED_MARKETING_TEMPLATES) {
      const patch = input.marketingTemplates[key];
      if (!patch || typeof patch !== 'object') continue;
      const current = state.marketingTemplates[key];
      const nextStatus: ManualTemplateApprovalStatus =
        typeof patch.manualApprovalStatus === 'string' &&
        ALLOWED_MANUAL_TEMPLATE_STATUSES.includes(
          patch.manualApprovalStatus as ManualTemplateApprovalStatus
        )
          ? (patch.manualApprovalStatus as ManualTemplateApprovalStatus)
          : current.manualApprovalStatus;

      state.marketingTemplates[key] = {
        ...current,
        templateName: key,
        bodyText: MARKETING_TEMPLATE_BODIES[key],
        languageCode:
          typeof patch.languageCode === 'string'
            ? sanitizeLanguageCode(patch.languageCode)
            : current.languageCode,
        manualApprovalStatus: nextStatus,
      };
    }
  }

  await saveWhatsAppCloudState(supabase, state);
  return getAdminWhatsAppSettings(supabase);
}

// ============================================================================
// ADMIN-ONLY WABA -> APP SUBSCRIPTION (subscribed_apps + webhook_configuration)
// ============================================================================

export interface WabaSubscribedAppInfo {
  id: string;
  name: string;
}

export interface WabaScrubbedMetaError {
  message?: string;
  type?: string;
  code?: number | string;
  error_subcode?: number | string;
  details?: string;
  fbtrace_id?: string;
}

export interface PhoneWebhookConfigInfo {
  checked: boolean;
  hasAlternateCallbackOverride: boolean;
  phoneNumberOverridePresent: boolean;
  wabaOverridePresent: boolean;
  applicationCallbackPresent: boolean;
  phoneNumberOverrideUrl?: string;
  wabaOverrideUrl?: string;
  applicationCallbackUrl?: string;
  metaError?: WabaScrubbedMetaError;
}

export interface ManageWabaSubscriptionResult {
  ok: boolean;
  httpStatus: number;
  mode: 'check' | 'subscribe';
  targetAppIdSuffix: string;
  targetAppSubscribed: boolean;
  alreadySubscribed: boolean;
  postPerformed: boolean;
  subscribedApps: WabaSubscribedAppInfo[];
  webhookConfiguration?: PhoneWebhookConfigInfo;
  error?: string;
  metaError?: WabaScrubbedMetaError;
  diagnostics: {
    graphVersion: string;
    wabaIdLast4: string;
    phoneIdLast4: string;
  };
}

function extractDetailedScrubbedMetaError(
  payload: Record<string, unknown>,
  fallback: string
): { summary: string; detail: WabaScrubbedMetaError } {
  const errObj =
    payload.error && typeof payload.error === 'object'
      ? (payload.error as Record<string, unknown>)
      : undefined;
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

  const detail: WabaScrubbedMetaError = {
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

  return {
    summary: scrubWhatsAppSecrets(parts.join(' · ').trim() || fallback).slice(0, 500),
    detail,
  };
}

function parseSubscribedAppsList(payload: Record<string, unknown>): WabaSubscribedAppInfo[] {
  const rows = Array.isArray(payload.data) ? (payload.data as Array<Record<string, unknown>>) : [];
  const apps: WabaSubscribedAppInfo[] = [];
  for (const row of rows.slice(0, 50)) {
    const inner =
      row?.whatsapp_business_api_data && typeof row.whatsapp_business_api_data === 'object'
        ? (row.whatsapp_business_api_data as Record<string, unknown>)
        : row;
    const rawId = inner?.id !== undefined ? String(inner.id).trim() : '';
    const rawName = typeof inner?.name === 'string' ? inner.name.trim() : '';
    if (!rawId && !rawName) continue;
    apps.push({
      id: scrubWhatsAppSecrets(rawId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64),
      name: scrubWhatsAppSecrets(rawName || 'Unnamed Meta App').slice(0, 120),
    });
  }
  return apps;
}

function scrubCallbackUrlOriginPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = scrubWhatsAppSecrets(raw.trim());
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    return `${parsed.origin}${parsed.pathname}`.slice(0, 200);
  } catch {
    return trimmed.split('?')[0].slice(0, 200);
  }
}

/**
 * Admin-only server helper to inspect and subscribe our Meta WABA to the Meta App via:
 * 1) GET  https://graph.facebook.com/v27.0/{WHATSAPP_WABA_ID}/subscribed_apps
 * 2) If subscribeIfMissing=true and app ending in targetAppIdSuffix (default "0805") is not listed:
 *    POST https://graph.facebook.com/v27.0/{WHATSAPP_WABA_ID}/subscribed_apps (NO callback override)
 *    then re-GET subscribed_apps to confirm.
 * 3) Also GET https://graph.facebook.com/v27.0/{WHATSAPP_PHONE_NUMBER_ID}?fields=webhook_configuration
 *    to check whether an alternate phone/WABA callback override exists.
 * Uses server env vars only; fails closed if missing; never logs or returns tokens.
 */
export async function manageWabaAppSubscription(opts: {
  subscribeIfMissing?: boolean;
  expectedAppIdSuffix?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<ManageWabaSubscriptionResult> {
  const mode: 'check' | 'subscribe' = opts.subscribeIfMissing ? 'subscribe' : 'check';
  const targetAppIdSuffix = (opts.expectedAppIdSuffix || '0805').trim() || '0805';
  const accessToken = getWhatsAppEnvValue('WHATSAPP_ACCESS_TOKEN');
  const wabaId = getWhatsAppEnvValue('WHATSAPP_WABA_ID');
  const phoneNumberId = getWhatsAppEnvValue('WHATSAPP_PHONE_NUMBER_ID');

  const wabaIdLast4 = wabaId.length >= 4 ? wabaId.slice(-4) : wabaId || 'none';
  const phoneIdLast4 = phoneNumberId.length >= 4 ? phoneNumberId.slice(-4) : phoneNumberId || 'none';
  const diagnostics = {
    graphVersion: GRAPH_API_VERSION,
    wabaIdLast4,
    phoneIdLast4,
  };

  if (!accessToken || !wabaId) {
    return {
      ok: false,
      httpStatus: 503,
      mode,
      targetAppIdSuffix,
      targetAppSubscribed: false,
      alreadySubscribed: false,
      postPerformed: false,
      subscribedApps: [],
      error:
        'Required server credentials are not configured. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_WABA_ID in Hostinger env vars first.',
      diagnostics,
    };
  }

  if (!/^\d{5,30}$/.test(wabaId)) {
    return {
      ok: false,
      httpStatus: 400,
      mode,
      targetAppIdSuffix,
      targetAppSubscribed: false,
      alreadySubscribed: false,
      postPerformed: false,
      subscribedApps: [],
      error: 'Configured WHATSAPP_WABA_ID is not a valid numeric WABA ID.',
      diagnostics,
    };
  }

  const fetchFn = opts.fetchImpl ?? fetch;
  const subscribedAppsUrl = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(wabaId)}/subscribed_apps`;

  const callGraph = async (
    url: string,
    method: 'GET' | 'POST'
  ): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetchFn(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: controller.signal,
      });
      let json: Record<string, unknown> = {};
      try {
        json = (await response.json()) as Record<string, unknown>;
      } catch {
        json = {};
      }
      return { ok: response.ok, status: response.status, json };
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchPhoneWebhookConfig = async (): Promise<PhoneWebhookConfigInfo | undefined> => {
    if (!phoneNumberId || !/^\d{5,30}$/.test(phoneNumberId)) {
      return undefined;
    }
    const phoneUrl = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}?fields=webhook_configuration`;
    try {
      const res = await callGraph(phoneUrl, 'GET');
      if (!res.ok) {
        const { detail } = extractDetailedScrubbedMetaError(
          res.json,
          `Phone webhook_configuration check failed (HTTP ${res.status}).`
        );
        return {
          checked: false,
          hasAlternateCallbackOverride: false,
          phoneNumberOverridePresent: false,
          wabaOverridePresent: false,
          applicationCallbackPresent: false,
          metaError: detail,
        };
      }
      const wc =
        res.json.webhook_configuration && typeof res.json.webhook_configuration === 'object'
          ? (res.json.webhook_configuration as Record<string, unknown>)
          : {};
      const phoneNumberOverrideUrl = scrubCallbackUrlOriginPath(wc.phone_number);
      const wabaOverrideUrl = scrubCallbackUrlOriginPath(wc.whatsapp_business_account);
      const applicationCallbackUrl = scrubCallbackUrlOriginPath(wc.application);
      const phoneNumberOverridePresent = Boolean(phoneNumberOverrideUrl);
      const wabaOverridePresent = Boolean(wabaOverrideUrl);
      const applicationCallbackPresent = Boolean(applicationCallbackUrl);
      return {
        checked: true,
        hasAlternateCallbackOverride: phoneNumberOverridePresent || wabaOverridePresent,
        phoneNumberOverridePresent,
        wabaOverridePresent,
        applicationCallbackPresent,
        ...(phoneNumberOverrideUrl ? { phoneNumberOverrideUrl } : {}),
        ...(wabaOverrideUrl ? { wabaOverrideUrl } : {}),
        ...(applicationCallbackUrl ? { applicationCallbackUrl } : {}),
      };
    } catch (err) {
      return {
        checked: false,
        hasAlternateCallbackOverride: false,
        phoneNumberOverridePresent: false,
        wabaOverridePresent: false,
        applicationCallbackPresent: false,
        metaError: {
          message: scrubWhatsAppSecrets(
            err instanceof Error ? err.message : 'Network error checking webhook_configuration'
          ).slice(0, 200),
        },
      };
    }
  };

  try {
    // Step 1: GET /{WABA_ID}/subscribed_apps
    const initialGet = await callGraph(subscribedAppsUrl, 'GET');
    if (!initialGet.ok) {
      const { summary, detail } = extractDetailedScrubbedMetaError(
        initialGet.json,
        `Meta GET subscribed_apps failed (HTTP ${initialGet.status}).`
      );
      const webhookConfiguration = await fetchPhoneWebhookConfig();
      console.warn(
        `[WhatsAppCloud] WABA subscribed_apps GET failed: wabaIdLast4=${wabaIdLast4} http=${initialGet.status} code=${detail.code ?? 'none'} subcode=${detail.error_subcode ?? 'none'} fbtrace=${detail.fbtrace_id ?? 'none'}`
      );
      return {
        ok: false,
        httpStatus: initialGet.status,
        mode,
        targetAppIdSuffix,
        targetAppSubscribed: false,
        alreadySubscribed: false,
        postPerformed: false,
        subscribedApps: [],
        webhookConfiguration,
        error: summary,
        metaError: detail,
        diagnostics,
      };
    }

    let subscribedApps = parseSubscribedAppsList(initialGet.json);
    const alreadySubscribed = subscribedApps.some((a) => a.id.endsWith(targetAppIdSuffix));
    let targetAppSubscribed = alreadySubscribed;
    let postPerformed = false;

    // Step 2: If subscribing and our app is not listed, POST /{WABA_ID}/subscribed_apps (NO callback override) then re-GET
    if (mode === 'subscribe' && !alreadySubscribed) {
      postPerformed = true;
      const postRes = await callGraph(subscribedAppsUrl, 'POST');
      if (!postRes.ok) {
        const { summary, detail } = extractDetailedScrubbedMetaError(
          postRes.json,
          `Meta POST subscribed_apps failed (HTTP ${postRes.status}).`
        );
        const webhookConfiguration = await fetchPhoneWebhookConfig();
        console.warn(
          `[WhatsAppCloud] WABA subscribed_apps POST failed: wabaIdLast4=${wabaIdLast4} http=${postRes.status} code=${detail.code ?? 'none'} subcode=${detail.error_subcode ?? 'none'} fbtrace=${detail.fbtrace_id ?? 'none'}`
        );
        return {
          ok: false,
          httpStatus: postRes.status,
          mode,
          targetAppIdSuffix,
          targetAppSubscribed: false,
          alreadySubscribed: false,
          postPerformed: true,
          subscribedApps,
          webhookConfiguration,
          error: summary,
          metaError: detail,
          diagnostics,
        };
      }

      // Step 3: Re-GET to confirm subscription
      const confirmGet = await callGraph(subscribedAppsUrl, 'GET');
      if (!confirmGet.ok) {
        const { summary, detail } = extractDetailedScrubbedMetaError(
          confirmGet.json,
          `Meta re-GET subscribed_apps failed (HTTP ${confirmGet.status}).`
        );
        const webhookConfiguration = await fetchPhoneWebhookConfig();
        return {
          ok: false,
          httpStatus: confirmGet.status,
          mode,
          targetAppIdSuffix,
          targetAppSubscribed: false,
          alreadySubscribed: false,
          postPerformed: true,
          subscribedApps,
          webhookConfiguration,
          error: summary,
          metaError: detail,
          diagnostics,
        };
      }

      subscribedApps = parseSubscribedAppsList(confirmGet.json);
      targetAppSubscribed = subscribedApps.some((a) => a.id.endsWith(targetAppIdSuffix));
    }

    // Step 4: Check Phone Number webhook_configuration for any alternate callback override
    const webhookConfiguration = await fetchPhoneWebhookConfig();

    console.info(
      `[WhatsAppCloud] WABA subscribed_apps ${mode}: wabaIdLast4=${wabaIdLast4} phoneIdLast4=${phoneIdLast4} postPerformed=${postPerformed ? 'yes' : 'no'} apps=${subscribedApps.length} targetSubscribed=${targetAppSubscribed ? 'yes' : 'no'} altOverride=${webhookConfiguration?.hasAlternateCallbackOverride ? 'yes' : 'no'}`
    );

    return {
      ok: true,
      httpStatus: 200,
      mode,
      targetAppIdSuffix,
      targetAppSubscribed,
      alreadySubscribed,
      postPerformed,
      subscribedApps,
      webhookConfiguration,
      diagnostics,
    };
  } catch (err) {
    const safeMsg = scrubWhatsAppSecrets(
      err instanceof Error ? err.message : 'Network error contacting Meta Graph API.'
    ).slice(0, 300);
    console.warn(
      `[WhatsAppCloud] WABA subscribed_apps network error: wabaIdLast4=${wabaIdLast4} err=${safeMsg}`
    );
    return {
      ok: false,
      httpStatus: 502,
      mode,
      targetAppIdSuffix,
      targetAppSubscribed: false,
      alreadySubscribed: false,
      postPerformed: false,
      subscribedApps: [],
      error: safeMsg,
      diagnostics,
    };
  }
}


