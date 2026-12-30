import crypto from 'crypto';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { registerRazorpayRoutes } from './razorpayApi.ts';
import { registerPasswordResetRoutes } from './passwordResetApi.ts';
import { isLoyaltyModuleEnabled, registerLoyaltyRoutes } from './loyaltyApi.ts';
import {
  DEFAULT_STAMP_RETENTION_MONTHS,
  isStampCardsEnabled,
  registerStampCardsRoutes,
} from './stampCardsApi.ts';
import {
  DEFAULT_LEAD_AUTO_SEND_MINUTES,
  DEFAULT_LEAD_DASHBOARD_URL,
  DEFAULT_LEAD_REMINDER_TEMPLATE,
  DEFAULT_LEAD_RETENTION_DAYS,
  DEFAULT_LEAD_ROUTING_MODE,
  isPlatformLeadRow,
  parseLeadSettingsRow,
  registerLeadsRoutes,
} from './leadsApi.ts';
import { checkServerlessRateLimit, extractClientIp, hashRateLimitKey } from './rateLimit.ts';
import { sendAdminAlert } from './alerts.ts';
import {
  exportCustomerMarketingOptInsCsv,
  getAdminWhatsAppSettings,
  getCustomerMarketingSegments,
  manageWabaAppSubscription,
  notifyWhatsAppTrigger,
  recordCustomerMarketingOptIn,
  sendManualMarketingCampaign,
  updateAdminWhatsAppSettings,
  type WhatsAppMarketingTemplateKey,
} from './whatsappCloudApi.ts';
import {
  inspectFlowPublicKeyPem,
  signWhatsAppFlowPublicKey,
  WHATSAPP_VENDOR_SIGNUP_FLOW_JSON,
} from './whatsappFlowApi.ts';
import {
  findPhoneOrContactMatch,
  formatVendorContactBlockMessage,
  isBlockedContactCustomLinkUrl,
  validateVendorLeadModeContactText,
} from './contactFilter.ts';
import {
  inferProductItemType,
  isCateringOrLiveCounterVendor,
  isPerGuestPriced,
  isValidShopItemType,
  isValidVendorShopVisibility,
} from '../../src/utils/shopVisibility.ts';
import {
  DEFAULT_BUSINESS_NAME,
  DEFAULT_SUPPORT_PHONE,
  normalizeOfficialSupportPhone,
  parseDiscoverySettingsJson,
  sanitizeVerificationMetaContent,
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
  validateHttpsUrl,
  validateSupportWhatsAppBusinessUrl,
} from '../../src/utils/discoverySettings.ts';
import {
  APPROVED_OFFER_TEXT,
  normalizeOfferPolicyText,
} from '../../src/data/forBakersContent.ts';
import {
  normalizeLocationDisplay,
  normalizeServiceAreas,
} from '../../src/utils/locationNormalization.ts';
import {
  annotateVendorProductsForAdmin,
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  isJunkOrTestVendor,
  type VendorProductLike,
} from '../../src/utils/vendorCatalogRules.ts';

const FALLBACK_ADMIN_EMAIL = 'crosscraftedin@gmail.com';
let warnedMissingAdminEmailsEnv = false;

function getAdminEmails(): string[] {
  const raw = (process.env.ADMIN_EMAILS || '').trim();
  if (raw) {
    const parsed = raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.includes('@'));
    if (parsed.length > 0) {
      return parsed;
    }
  }
  if (!warnedMissingAdminEmailsEnv) {
    warnedMissingAdminEmailsEnv = true;
    console.warn(
      '[Admin Auth] ADMIN_EMAILS environment variable is not set; falling back to the default server admin email. Set ADMIN_EMAILS in your deployment environment variables.'
    );
  }
  return [FALLBACK_ADMIN_EMAIL];
}

function getPrimaryAdminEmail(): string {
  return getAdminEmails()[0] || FALLBACK_ADMIN_EMAIL;
}

const MEDIA_BUCKET = 'marketplace-media';
const DEFAULT_FALLBACK_IMAGE = '/src/assets/images/vendor_wedding_cake_1795190931172.webp';
const LOCAL_ASSET_JPG_RE = /^(\/src\/assets\/images\/[^?#]+?)\.jpe?g([?#].*)?$/i;

function normalizeLocalAssetImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed === '/src/assets/images/cat-bakers.png') return DEFAULT_FALLBACK_IMAGE;
  return trimmed.replace(LOCAL_ASSET_JPG_RE, '$1.webp$2');
}

function normalizeVendorProducts(
  rawProducts: unknown,
  opts?: { includeUnconfirmed?: boolean }
): unknown[] {
  if (!Array.isArray(rawProducts)) return [];
  const imageNormalized = rawProducts
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((prod) => {
      const nextImage =
        typeof prod.image === 'string' ? normalizeLocalAssetImageUrl(prod.image) : undefined;
      const rawGallery = Array.isArray(prod.gallery) ? prod.gallery : null;
      const nextGallery = rawGallery
        ? rawGallery.map((g) => (typeof g === 'string' ? normalizeLocalAssetImageUrl(g) || g : g))
        : undefined;
      const imageChanged = typeof prod.image === 'string' && nextImage !== prod.image;
      const galleryChanged =
        rawGallery !== null &&
        nextGallery !== undefined &&
        nextGallery.some((val, idx) => val !== rawGallery[idx]);
      if (!imageChanged && !galleryChanged) return prod;
      return {
        ...prod,
        ...(imageChanged ? { image: nextImage } : {}),
        ...(galleryChanged ? { gallery: nextGallery } : {}),
      };
    });
  const typed = imageNormalized as Array<{
    id?: string;
    name?: string;
    description?: string;
    priceUsd?: number;
    priceUnconfirmed?: boolean;
    priceConfirmed?: boolean;
    serves?: string;
    inStock?: boolean;
    variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
  }>;
  return opts?.includeUnconfirmed
    ? annotateVendorProductsForAdmin(typed)
    : filterPublicVendorProducts(typed);
}

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function loadFirebaseConfig(): { projectId: string } {
  const fallback = {
    projectId: (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'gen-lang-client-0613198330'
    ).trim(),
  };
  try {
    const raw = fs.readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return {
      projectId: parsed.projectId || fallback.projectId,
    };
  } catch {
    return fallback;
  }
}

const firebaseConfig = loadFirebaseConfig();

export interface DecodedIdToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  firebase?: {
    sign_in_provider?: string;
  };
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + ttlSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Firebase ID token header.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!sigValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    firebase?: { sign_in_provider?: string };
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Firebase ID token missing subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued-at time is invalid.');
  }
  if (
    payload.auth_time !== undefined &&
    (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300)
  ) {
    throw new Error('Firebase ID token auth_time is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    firebase: payload.firebase,
  };
}

let cachedSupabase: SupabaseClient | null = null;
let cachedSupabaseKeySignature = '';

function getSupabase(): SupabaseClient {
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) {
    throw new Error(
      'Supabase is not configured on the server yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Settings -> Secrets.'
    );
  }
  const sig = `${url}:${serviceKey.length}`;
  if (!cachedSupabase || cachedSupabaseKeySignature !== sig) {
    cachedSupabase = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedSupabaseKeySignature = sig;
  }
  return cachedSupabase;
}

export function getSupabaseOrNull(): SupabaseClient | null {
  try {
    return getSupabase();
  } catch {
    return null;
  }
}

export async function userOwnsActiveBusinessVendor(uid: string): Promise<boolean> {
  const supabase = getSupabaseOrNull();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from('vendors')
    .select('id, plan_tier, status')
    .eq('owner_id', uid)
    .in('plan_tier', ['business', 'pro'])
    .neq('status', 'paused')
    .limit(1);
  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}

export async function userOwnsAnyVendor(uid: string): Promise<boolean> {
  const supabase = getSupabaseOrNull();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from('vendors')
    .select('id, status')
    .eq('owner_id', uid)
    .neq('status', 'paused')
    .limit(1);
  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}

export interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string>;
  query: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  rawBody?: string;
  ip?: string;
  user?: DecodedIdToken;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (payload: unknown) => unknown;
  setHeader?: (name: string, value: string) => void;
  headersSent?: boolean;
}

export type NextFunction = () => void | Promise<unknown>;
export type RouteHandler = (
  req: AuthedRequest,
  res: ApiResponse,
  next: NextFunction
) => unknown | Promise<unknown>;

interface AuthedRequest extends ApiRequest {
  user?: DecodedIdToken;
}

type Request = ApiRequest;
type Response = ApiResponse;

interface RegisteredRoute {
  method: string;
  segments: string[];
  handlers: RouteHandler[];
}

export interface MicroRouter {
  (req: IncomingMessage & Partial<ApiRequest>, res: ServerResponse & Partial<ApiResponse>, next?: NextFunction): void;
  get: (path: string, ...handlers: RouteHandler[]) => void;
  post: (path: string, ...handlers: RouteHandler[]) => void;
  put: (path: string, ...handlers: RouteHandler[]) => void;
  patch: (path: string, ...handlers: RouteHandler[]) => void;
  delete: (path: string, ...handlers: RouteHandler[]) => void;
  handle: (req: ApiRequest, res: ApiResponse) => Promise<void>;
}

function splitPath(pathname: string): string[] {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return [];
  return clean.replace(/^\/+/, '').split('/');
}

function matchRoute(
  patternSegments: string[],
  requestSegments: string[]
): Record<string, string> | null {
  if (patternSegments.length !== requestSegments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternSegments.length; i++) {
    const pat = patternSegments[i];
    const seg = requestSegments[i];
    if (pat.startsWith(':')) {
      try {
        params[pat.slice(1)] = decodeURIComponent(seg);
      } catch {
        params[pat.slice(1)] = seg;
      }
    } else if (pat !== seg) {
      return null;
    }
  }
  return params;
}

function wrapNodeResponse(res: ServerResponse & Partial<ApiResponse>): ApiResponse {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res as unknown as ApiResponse;
  }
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
    setHeader(name: string, value: string) {
      if (!res.headersSent) {
        res.setHeader(name, value);
      }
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

function createMicroRouter(): MicroRouter {
  const routes: RegisteredRoute[] = [];

  const register = (method: string, path: string, handlers: RouteHandler[]) => {
    routes.push({
      method: method.toUpperCase(),
      segments: splitPath(path),
      handlers,
    });
  };

  const handle = async (req: ApiRequest, res: ApiResponse): Promise<void> => {
    const method = (req.method || 'GET').toUpperCase();
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const reqSegments = splitPath(parsedUrl.pathname);

    if (!req.query || typeof req.query !== 'object') {
      const q: Record<string, string> = {};
      parsedUrl.searchParams.forEach((v, k) => {
        q[k] = v;
      });
      req.query = q;
    }
    if (!req.params || typeof req.params !== 'object') {
      req.params = {};
    }

    for (const route of routes) {
      if (route.method !== method) continue;
      const params = matchRoute(route.segments, reqSegments);
      if (!params) continue;
      req.params = params;

      let idx = 0;
      const runNext = async (): Promise<void> => {
        if (res.headersSent || idx >= route.handlers.length) return;
        const fn = route.handlers[idx++];
        await fn(req, res, runNext);
      };
      await runNext();
      return;
    }

    if (!res.headersSent) {
      res.status(404).json({ error: `API route not found: ${method} ${parsedUrl.pathname}` });
    }
  };

  const callable = ((
    rawReq: IncomingMessage & Partial<ApiRequest>,
    rawRes: ServerResponse & Partial<ApiResponse>,
    _next?: NextFunction
  ) => {
    const parsedUrl = new URL(rawReq.url || '/', 'http://localhost');
    const query: Record<string, unknown> =
      rawReq.query && typeof rawReq.query === 'object' ? { ...rawReq.query } : {};
    parsedUrl.searchParams.forEach((v, k) => {
      if (!(k in query)) query[k] = v;
    });

    const apiReq: ApiRequest = {
      method: rawReq.method || 'GET',
      url: rawReq.url || '/',
      headers: (rawReq.headers || {}) as Record<string, string | string[] | undefined>,
      params: (rawReq.params || {}) as Record<string, string>,
      query,
      body: rawReq.body ?? {},
      rawBody: rawReq.rawBody,
      ip: rawReq.ip || rawReq.socket?.remoteAddress || 'unknown',
    };
    const apiRes = wrapNodeResponse(rawRes);

    handle(apiReq, apiRes).catch((err) => {
      console.error('[Supabase API Unhandled Error]:', err);
      if (!apiRes.headersSent) {
        apiRes.status(500).json({
          error: 'Internal server error.',
        });
      }
    });
  }) as MicroRouter;

  callable.get = (path, ...handlers) => register('GET', path, handlers);
  callable.post = (path, ...handlers) => register('POST', path, handlers);
  callable.put = (path, ...handlers) => register('PUT', path, handlers);
  callable.patch = (path, ...handlers) => register('PATCH', path, handlers);
  callable.delete = (path, ...handlers) => register('DELETE', path, handlers);
  callable.handle = handle;

  return callable;
}

export function isRootAdmin(user: DecodedIdToken | undefined): boolean {
  if (user?.email_verified !== true || typeof user.email !== 'string') {
    return false;
  }
  const normalized = user.email.trim().toLowerCase();
  return getAdminEmails().includes(normalized);
}

function isAuthenticatedAccount(user: DecodedIdToken): boolean {
  const provider =
    typeof user.firebase?.sign_in_provider === 'string'
      ? user.firebase.sign_in_provider
      : '';
  return user.email_verified === true || provider === 'password';
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const rawHeader = req.headers.authorization;
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' });
  }
  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (!isAuthenticatedAccount(decoded)) {
      return res.status(403).json({ error: 'Verified account required.' });
    }
    req.user = decoded;
    return await next();
  } catch (err) {
    console.error('[Auth verifyFirebaseIdToken failed]:', err instanceof Error ? err.message : err);
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, async () => {
    if (!isRootAdmin(req.user)) {
      return res.status(403).json({ error: 'Admin privileges required.' });
    }
    return await next();
  });
}

function sanitizeId(raw: unknown, fallbackPrefix = 'id'): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length >= 2 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeSlug(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return cleaned.length >= 2 ? cleaned : `vendor-${Date.now()}`;
}

function sanitizeBioHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return cleaned.length >= 2 ? cleaned : null;
}

async function ensureUniqueVendorSlug(
  supabase: SupabaseClient,
  desiredRaw: unknown,
  excludeVendorId?: string
): Promise<string> {
  const base = sanitizeSlug(desiredRaw).slice(0, 84);
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate =
      attempt === 0
        ? base
        : attempt < 6
          ? `${base}-${attempt + 1}`
          : `${base}-${crypto.randomBytes(2).toString('hex')}`;
    const { data } = await supabase
      .from('vendors')
      .select('id')
      .eq('slug', candidate)
      .maybeSingle();
    if (!data || (excludeVendorId && data.id === excludeVendorId)) {
      return candidate;
    }
  }
  return `${base}-${Date.now().toString().slice(-6)}`;
}

const FREE_PLAN_MAX_PRODUCTS = 10;
const LEGACY_LEGAL_CONSENT_VERSION = '2026-12-01';
const LEGAL_CONSENT_VERSION = '2026-12-05';

const BLOCKED_CONTENT_PATTERNS: RegExp[] = [
  /<\s*script/i,
  /javascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
  /\b(porn|xxx|escort|betting\s+app|casino\s+bonus|telegram\s+drugs)\b/i,
];

function stripHtmlAndControl(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function assertCleanUserText(raw: unknown, fieldLabel: string): void {
  if (typeof raw !== 'string' || !raw.trim()) return;
  for (const pattern of BLOCKED_CONTENT_PATTERNS) {
    if (pattern.test(raw)) {
      throw createHttpError(
        400,
        `${fieldLabel} contains disallowed markup or restricted content. Please use plain text.`
      );
    }
  }
}

function clampStr(raw: unknown, min: number, max: number, fallback: string): string {
  const cleaned = typeof raw === 'string' ? stripHtmlAndControl(raw).slice(0, max) : '';
  return cleaned.length >= min ? cleaned : fallback;
}

function validateAndNormalizePhone(raw: unknown, countryRaw?: unknown): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    throw createHttpError(400, 'Please enter a valid WhatsApp number.');
  }
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }
  const country = typeof countryRaw === 'string' ? countryRaw.trim().toLowerCase() : 'india';
  const isIndia = !country || country === 'india';

  if (isIndia) {
    if (digits.startsWith('0') && digits.length === 11) {
      digits = digits.slice(1);
    } else if (digits.startsWith('910') && digits.length === 13) {
      digits = `91${digits.slice(3)}`;
    }
    if (digits.length === 10) {
      digits = `91${digits}`;
    }
    if (!/^91[6-9]\d{9}$/.test(digits)) {
      throw createHttpError(
        400,
        'Enter a valid 10-digit Indian WhatsApp number starting with 6, 7, 8, or 9.'
      );
    }
    const local10 = digits.slice(2);
    if (/^(\d)\1{9}$/.test(local10) || local10 === '9876543210' || local10 === '9820001122') {
      throw createHttpError(400, 'Please enter your real WhatsApp number so customers can reach you.');
    }
    return digits;
  }

  digits = digits.replace(/^0+/, '');
  if (digits.length < 8 || digits.length > 15 || /^(\d)\1{7,}$/.test(digits)) {
    throw createHttpError(400, 'Enter a valid WhatsApp number with country code (8–15 digits).');
  }
  return digits;
}

function sanitizeDigits(raw: unknown): string {
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '').slice(0, 18) : '';
  return digits.length >= 7 ? digits : '919820001122';
}

function sanitizeSafeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return undefined;
}

function formatDateLabel(ts: unknown): string {
  if (typeof ts !== 'string' || !ts) {
    return new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Automatically uploads inline base64 data:image/* payloads to Supabase Storage
 * (`marketplace-media`) and returns a fast public CDN URL so PostgreSQL rows stay tiny.
 */
function createHttpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function countInlineDataUrls(payload: Record<string, unknown>): number {
  let count = 0;
  const check = (val: unknown) => {
    if (typeof val === 'string' && val.trim().startsWith('data:')) count += 1;
  };
  check(payload.image);
  check(payload.logo);
  if (Array.isArray(payload.gallery)) {
    for (const g of payload.gallery) check(g);
  }
  if (Array.isArray(payload.products)) {
    for (const p of payload.products) {
      if (p && typeof p === 'object') check((p as Record<string, unknown>).image);
    }
  }
  return count;
}

async function enforceImageUploadRateLimit(
  supabase: SupabaseClient,
  uid: string,
  clientIp: string,
  uploadCount: number
): Promise<void> {
  if (uploadCount <= 0) return;
  if (uploadCount > 15) {
    throw createHttpError(400, 'You can upload at most 15 images per save. Please save in smaller batches.');
  }
  const userRl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey('vendor-img-upload-user', uid),
    60 * 60,
    40
  );
  if (!userRl.allowed) {
    throw createHttpError(
      429,
      `Hourly image upload limit reached. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`
    );
  }
  const ipRl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey('vendor-img-upload-ip', clientIp),
    60 * 60,
    60
  );
  if (!ipRl.allowed) {
    throw createHttpError(
      429,
      `Too many image uploads from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
    );
  }
}

async function uploadDataUrlIfNeeded(
  supabase: SupabaseClient,
  value: unknown,
  folder: string
): Promise<string> {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('data:')) {
    const safeUrl = sanitizeSafeHttpUrl(trimmed);
    if (!safeUrl) {
      throw createHttpError(400, 'Invalid image URL. Please upload a JPEG, PNG, or WebP photo.');
    }
    return safeUrl.slice(0, 2000);
  }

  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw createHttpError(400, 'Invalid image format. Only JPEG, PNG, and WebP images are allowed.');
  }

  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 2 * 1024 * 1024) {
    throw createHttpError(400, 'Uploaded image exceeds the 2 MB maximum size.');
  }

  const isValidJpeg =
    buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isValidPng =
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isValidWebp =
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const matchesMime =
    (mime === 'image/jpeg' && isValidJpeg) ||
    (mime === 'image/png' && isValidPng) ||
    (mime === 'image/webp' && isValidWebp);
  if (!matchesMime) {
    throw createHttpError(
      400,
      'Invalid image file content. Only genuine JPEG, PNG, and WebP images are allowed.'
    );
  }

  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 24);
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 60) || 'uploads';
  const objectPath = `${safeFolder}/${hash}.${ext}`;

  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(objectPath, buffer, {
    contentType: mime,
    cacheControl: '31536000',
    upsert: true,
  });
  if (error) {
    console.error('[uploadDataUrlIfNeeded] Storage upload failed:', error.message);
    throw createHttpError(502, 'Could not upload image to storage. Please try again.');
  }
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw createHttpError(502, 'Could not resolve uploaded image URL. Please try again.');
  }
  return data.publicUrl;
}

async function normalizeProductsForStorage(
  supabase: SupabaseClient,
  vendorId: string,
  rawProducts: unknown,
  maxProducts = 300,
  opts?: {
    allowAdminShopFields?: boolean;
    existingProducts?: unknown;
  }
): Promise<Record<string, unknown>[]> {
  if (!Array.isArray(rawProducts)) return [];
  const validUnits = new Set(['kg', 'g', 'pcs', 'box', 'dozen', 'pax', 'custom']);
  const validPresets = new Set(['veg', 'non-veg', 'party']);
  const existingById = new Map<string, Record<string, unknown>>();
  if (Array.isArray(opts?.existingProducts)) {
    for (const item of opts.existingProducts) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        if (typeof rec.id === 'string' && rec.id.trim()) {
          existingById.set(rec.id.trim(), rec);
        }
      }
    }
  }

  const bounded = rawProducts.slice(0, maxProducts);
  return Promise.all(
    bounded.map(async (item, idx) => {
      const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const imageUrl = await uploadDataUrlIfNeeded(
        supabase,
        p.image || DEFAULT_FALLBACK_IMAGE,
        `vendors/${sanitizeId(vendorId)}/products`
      );
      const dietaryTags = Array.isArray(p.dietaryTags)
        ? p.dietaryTags
            .map((t) => (typeof t === 'string' ? t.trim().slice(0, 32) : ''))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      const builderPresets = Array.isArray(p.builderPresets)
        ? Array.from(
            new Set(
              p.builderPresets.filter(
                (pr): pr is string => typeof pr === 'string' && validPresets.has(pr)
              )
            )
          ).slice(0, 3)
        : [];

      const rawVariants = Array.isArray(p.variants) ? p.variants : [];
      const variants = rawVariants
        .slice(0, 12)
        .map((v, vIdx) => {
          const vo = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
          const label = typeof vo.label === 'string' ? vo.label.trim().slice(0, 32) : '';
          const priceUsd = Math.max(0, Math.min(100000, Number(vo.priceUsd) || 0));
          if (!label || priceUsd <= 0) return null;
          const serves =
            typeof vo.serves === 'string' && vo.serves.trim()
              ? vo.serves.trim().slice(0, 40)
              : undefined;
          return {
            id: sanitizeId(vo.id || `var-${vIdx + 1}`, 'var'),
            label,
            priceUsd,
            ...(serves ? { serves } : {}),
          };
        })
        .filter((v): v is { id: string; label: string; priceUsd: number; serves?: string } => Boolean(v));

      const out: Record<string, unknown> = {
        id: sanitizeId(p.id || `prod-${idx + 1}`, 'prod'),
        name: clampStr(p.name, 1, 100, 'Signature Package'),
        serves: clampStr(p.serves || 'Custom', 1, 60, 'Custom'),
        priceUsd: Math.max(0, Math.min(100000, Number(p.priceUsd) || 0)),
        description: clampStr(p.description || p.name, 1, 400, 'Custom package'),
        image:
          imageUrl && imageUrl !== '/src/assets/images/cat-bakers.png'
            ? imageUrl
            : DEFAULT_FALLBACK_IMAGE,
      };
      if (typeof p.unitQuantity === 'string' && p.unitQuantity.trim()) {
        out.unitQuantity = p.unitQuantity.trim().slice(0, 16);
      }
      if (typeof p.unitType === 'string' && validUnits.has(p.unitType)) {
        out.unitType = p.unitType;
      }
      if (p.foodType === 'veg' || p.foodType === 'non-veg') {
        out.foodType = p.foodType;
      } else if (
        dietaryTags.some((t) => /^(eggless|pure\s*veg|vegan|jain)$/i.test(t.trim()))
      ) {
        out.foodType = 'veg';
      }
      if (dietaryTags.length > 0) {
        out.dietaryTags = dietaryTags;
      }
      if (typeof p.builderSection === 'string' && p.builderSection.trim()) {
        out.builderSection = p.builderSection.trim().slice(0, 60);
      }
      if (builderPresets.length > 0) {
        out.builderPresets = builderPresets;
      }
      if (variants.length > 0) {
        out.variants = variants;
      }
      if (typeof p.tag === 'string' && p.tag.trim()) {
        out.tag = p.tag.trim().slice(0, 40);
      }
      if (p.inStock === false) {
        out.inStock = false;
      }
      if (typeof p.menuSection === 'string' && p.menuSection.trim()) {
        out.menuSection = p.menuSection.trim().slice(0, 50);
      }
      if (typeof p.advanceHours === 'number' && Number.isFinite(p.advanceHours) && p.advanceHours > 0) {
        out.advanceHours = Math.min(336, Math.round(p.advanceHours));
      }
      if (p.isPackage === true) {
        out.isPackage = true;
      }
      if (Array.isArray(p.includedItems)) {
        const cleanedIncluded = p.includedItems
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 80))
          .slice(0, 40);
        if (cleanedIncluded.length > 0) {
          out.includedItems = cleanedIncluded;
        }
      }
      if (typeof p.minOrderQty === 'number' && Number.isFinite(p.minOrderQty) && p.minOrderQty > 0) {
        out.minOrderQty = Math.min(5000, Math.round(p.minOrderQty));
      }
      if (Array.isArray(p.colorOptions)) {
        const seenColors = new Set<string>();
        const cleanedColors: string[] = [];
        for (const c of p.colorOptions) {
          if (typeof c !== 'string') continue;
          const clean = c.trim().slice(0, 36);
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seenColors.has(key)) continue;
          seenColors.add(key);
          cleanedColors.push(clean);
          if (cleanedColors.length >= 24) break;
        }
        if (cleanedColors.length > 0) {
          out.colorOptions = cleanedColors;
        }
      }
      if (p.disableColorSelector === true) {
        out.disableColorSelector = true;
      }
      if (typeof p.showInShop === 'boolean') {
        out.showInShop = p.showInShop;
      }
      if (isValidShopItemType(p.itemType)) {
        out.itemType = p.itemType;
      }
      if (p.priceUnconfirmed === true) {
        out.priceUnconfirmed = true;
      }
      if (p.priceConfirmed === true) {
        out.priceConfirmed = true;
      }

      // Admin-only Shop moderation/feature overrides: non-admin callers cannot clear or forge these
      const prodId = String(out.id || '');
      const existingProd = existingById.get(prodId);
      if (opts?.allowAdminShopFields === true) {
        if (p.adminHiddenFromShop === true) {
          out.adminHiddenFromShop = true;
          if (typeof p.adminHiddenReason === 'string' && p.adminHiddenReason.trim()) {
            out.adminHiddenReason = stripHtmlAndControl(p.adminHiddenReason).slice(0, 200);
          }
        }
        if (p.adminFeaturedInShop === true) {
          out.adminFeaturedInShop = true;
        }
      } else if (existingProd) {
        if (existingProd.adminHiddenFromShop === true) {
          out.adminHiddenFromShop = true;
          if (typeof existingProd.adminHiddenReason === 'string' && existingProd.adminHiddenReason.trim()) {
            out.adminHiddenReason = stripHtmlAndControl(existingProd.adminHiddenReason).slice(0, 200);
          }
        }
        if (existingProd.adminFeaturedInShop === true) {
          out.adminFeaturedInShop = true;
        }
      }
      return out;
    })
  );
}

const GBP_MAPS_LINK_ID = '__gbp_maps__';
const GBP_REVIEW_LINK_ID = '__gbp_review__';
const ORDERING_CONFIG_LINK_ID = '__fmb_ordering_config__';
const EXTRA_CATEGORIES_LINK_ID = '__fmb_extra_categories__';
const LEGAL_CONSENT_LINK_ID = '__fmb_legal_consent__';
const UTM_ATTRIBUTION_LINK_ID = '__fmb_utm_attribution__';
export const WHATSAPP_FLOW_META_LINK_ID = '__fmb_wa_flow_meta__';
const OWNER_PROFILE_LINK_ID = '__fmb_owner_profile__';

interface StoredOwnerProfile {
  name?: string;
  photo?: string;
}

export interface StoredWhatsAppFlowMeta {
  source: 'whatsapp_flow' | 'web';
  ownerName?: string;
  duplicatePhoneFlaggedAtIso?: string;
  duplicatePhoneAttempts?: number;
  whatsappNotificationsOptIn?: boolean;
  whatsappNotificationsOptInAtIso?: string;
  whatsappNotificationsOptInSource?: string;
  marketingOptIn?: boolean;
  marketingOptInAtIso?: string;
  marketingOptInSource?: string;
}

interface StoredLegalConsent {
  acceptedAt: string;
  acceptedByUid: string;
  termsVersion: string;
  privacyVersion: string;
  leadTermsAcceptedAt?: string;
  leadTermsVersion?: string;
}

interface StoredUtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  landingPath?: string;
  capturedAt?: string;
}

function sanitizeUtmAttribution(raw: unknown): StoredUtmAttribution | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const cleanField = (val: unknown, maxLen = 80): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const cleaned = stripHtmlAndControl(val).trim().slice(0, maxLen);
    return cleaned || undefined;
  };
  const utm_source = cleanField(o.utm_source);
  const utm_medium = cleanField(o.utm_medium);
  const utm_campaign = cleanField(o.utm_campaign);
  const utm_content = cleanField(o.utm_content);
  if (!utm_source && !utm_medium && !utm_campaign && !utm_content) return undefined;
  const landingPath = cleanField(o.landingPath, 140);
  const capturedAt = cleanField(o.capturedAt, 40);
  return {
    ...(utm_source ? { utm_source } : {}),
    ...(utm_medium ? { utm_medium } : {}),
    ...(utm_campaign ? { utm_campaign } : {}),
    ...(utm_content ? { utm_content } : {}),
    ...(landingPath ? { landingPath } : {}),
    ...(capturedAt ? { capturedAt } : {}),
  };
}

function sanitizeExtraCategories(raw: unknown, primaryCategory?: string): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const primaryLower = (primaryCategory || '').trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === primaryLower || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 15) break;
  }
  return out.length > 0 ? out : undefined;
}

interface StoredOrderingConfig {
  enabled: boolean;
  acceptingOrders?: boolean;
  pickupEnabled?: boolean;
  deliveryEnabled?: boolean;
  deliveryFeeUsd?: number;
  freeDeliveryAboveUsd?: number;
  minAdvanceHours?: number;
  minAdvanceHoursConfirmed?: boolean;
  maxOrdersPerDay?: number;
  blockedDates?: string[];
  advancePaymentEnabled?: boolean;
  advancePercent?: number;
  festivalPreorderOpen?: boolean;
  festivalName?: 'Christmas' | 'Diwali' | "Valentine's";
  fssaiNumber?: string;
  phoneVerified?: boolean;
  timeSlots?: string[];
  upiId?: string;
  upiPayeeName?: string;
  paymentLinkUrl?: string;
  codEnabled?: boolean;
  promoCodes?: Array<{
    code: string;
    type: 'percent' | 'flat';
    value: number;
    minOrderUsd?: number;
    expiresAt?: string;
    active?: boolean;
  }>;
  billingCycle?: 'monthly' | 'annual';
  startingPriceUnit?: string;
  startingPriceLabel?: string;
  customStartingPrice?: boolean;
  secondaryStartingPriceUsd?: number;
  secondaryStartingPriceUnit?: string;
  secondaryStartingPriceLabel?: string;
  leadModeEnabled?: boolean;
  shopVisibility?: 'selected_items' | 'hide_all';
  stampCardsEnabled?: boolean;
  whatsappNotificationsOptIn?: boolean;
  whatsappNotificationsOptInAtIso?: string;
  whatsappNotificationsOptInSource?: string;
  marketingOptIn?: boolean;
  marketingOptInAtIso?: string;
  marketingOptInSource?: string;
}

function sanitizeOrderingConfig(
  raw: unknown,
  opts?: {
    allowAdminVerificationFields?: boolean;
    allowPaidOrderingFeatures?: boolean;
    existing?: StoredOrderingConfig;
    strictFssai?: boolean;
    resetPhoneVerified?: boolean;
  }
): StoredOrderingConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const allowPaid = opts?.allowPaidOrderingFeatures !== false;
  const rawUpi =
    typeof o.upiId === 'string' ? o.upiId.trim().replace(/\s+/g, '').slice(0, 80) : undefined;
  if (rawUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(rawUpi)) {
    throw createHttpError(400, 'Please enter a valid UPI ID (for example: yourname@okaxis).');
  }
  const upiId = rawUpi || undefined;
  const upiPayeeName =
    typeof o.upiPayeeName === 'string' && o.upiPayeeName.trim()
      ? stripHtmlAndControl(o.upiPayeeName).slice(0, 60)
      : undefined;
  const paymentLinkUrl = sanitizeSafeHttpUrl(o.paymentLinkUrl);
  const timeSlots = Array.isArray(o.timeSlots)
    ? o.timeSlots
        .map((s) => (typeof s === 'string' ? stripHtmlAndControl(s).slice(0, 40) : ''))
        .filter(Boolean)
        .slice(0, 8)
    : undefined;
  const promoCodes =
    allowPaid && Array.isArray(o.promoCodes)
      ? o.promoCodes
          .slice(0, 12)
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const p = item as Record<string, unknown>;
            const code =
              typeof p.code === 'string'
                ? p.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24)
                : '';
            if (!code) return null;
            const type: 'percent' | 'flat' = p.type === 'flat' ? 'flat' : 'percent';
            const value = Math.max(0, Math.min(type === 'percent' ? 80 : 10000, Number(p.value) || 0));
            if (value <= 0) return null;
            const minOrderUsd =
              typeof p.minOrderUsd === 'number' && p.minOrderUsd > 0
                ? Math.min(10000, Number(p.minOrderUsd))
                : undefined;
            const expiresAt =
              typeof p.expiresAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt.trim())
                ? p.expiresAt.trim()
                : undefined;
            return {
              code,
              type,
              value,
              ...(minOrderUsd ? { minOrderUsd } : {}),
              ...(expiresAt ? { expiresAt } : {}),
              active: p.active !== false,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
      : undefined;

  // FSSAI, phoneVerified & stampCardsEnabled are admin-only fields.
  let resolvedFssai: string | undefined;
  let resolvedPhoneVerified: boolean | undefined;
  let resolvedStampCardsEnabled: boolean | undefined;
  if (opts?.allowAdminVerificationFields) {
    if (typeof o.fssaiNumber === 'string' && o.fssaiNumber.trim()) {
      const cleanedFssai = o.fssaiNumber.replace(/[\s-]+/g, '');
      if (!/^\d{14}$/.test(cleanedFssai)) {
        throw createHttpError(400, 'FSSAI license number must be exactly 14 digits.');
      }
      resolvedFssai = cleanedFssai;
    } else if (o.fssaiNumber === '') {
      resolvedFssai = undefined;
    } else {
      resolvedFssai = opts.existing?.fssaiNumber;
    }
    resolvedPhoneVerified =
      o.phoneVerified !== undefined ? o.phoneVerified === true : opts.existing?.phoneVerified;
    resolvedStampCardsEnabled =
      o.stampCardsEnabled !== undefined
        ? o.stampCardsEnabled === true
        : opts.existing?.stampCardsEnabled;
  } else if (opts && opts.allowAdminVerificationFields === false) {
    // Non-admin write: always preserve existing admin-approved values (unless phone changed -> reset phoneVerified)
    resolvedFssai = opts.existing?.fssaiNumber;
    resolvedPhoneVerified = opts.resetPhoneVerified ? false : opts.existing?.phoneVerified;
    resolvedStampCardsEnabled = opts.existing?.stampCardsEnabled;
  } else {
    // Reading stored JSON from DB
    if (typeof o.fssaiNumber === 'string') {
      const cleanedFssai = o.fssaiNumber.replace(/[\s-]+/g, '');
      if (/^\d{14}$/.test(cleanedFssai)) {
        resolvedFssai = cleanedFssai;
      }
    }
    if (o.phoneVerified === true) {
      resolvedPhoneVerified = true;
    }
    if (o.stampCardsEnabled === true) {
      resolvedStampCardsEnabled = true;
    }
  }

  return {
    enabled: o.enabled !== false,
    acceptingOrders: o.acceptingOrders !== false,
    pickupEnabled: o.pickupEnabled !== false,
    deliveryEnabled: o.deliveryEnabled !== false,
    ...(typeof o.deliveryFeeUsd === 'number' && o.deliveryFeeUsd >= 0
      ? { deliveryFeeUsd: Math.min(500, Number(o.deliveryFeeUsd)) }
      : {}),
    ...(typeof o.freeDeliveryAboveUsd === 'number' && o.freeDeliveryAboveUsd > 0
      ? { freeDeliveryAboveUsd: Math.min(5000, Number(o.freeDeliveryAboveUsd)) }
      : {}),
    ...(typeof o.minAdvanceHours === 'number' && o.minAdvanceHours >= 0
      ? { minAdvanceHours: Math.min(336, Math.round(o.minAdvanceHours)) }
      : {}),
    ...(o.minAdvanceHoursConfirmed === true ? { minAdvanceHoursConfirmed: true } : {}),
    ...(allowPaid && typeof o.maxOrdersPerDay === 'number' && o.maxOrdersPerDay >= 1
      ? { maxOrdersPerDay: Math.min(500, Math.round(o.maxOrdersPerDay)) }
      : {}),
    ...(allowPaid && Array.isArray(o.blockedDates)
      ? (() => {
          const validDates = Array.from(
            new Set(
              o.blockedDates
                .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
                .map((d) => d.trim())
            )
          )
            .sort()
            .slice(0, 60);
          return validDates.length > 0 ? { blockedDates: validDates } : {};
        })()
      : {}),
    ...(allowPaid && o.advancePaymentEnabled === true ? { advancePaymentEnabled: true } : {}),
    ...(allowPaid && typeof o.advancePercent === 'number' && o.advancePercent >= 10 && o.advancePercent <= 90
      ? { advancePercent: Math.round(o.advancePercent) }
      : {}),
    ...(o.festivalPreorderOpen === true ? { festivalPreorderOpen: true } : {}),
    ...(o.festivalName === 'Christmas' ||
    o.festivalName === 'Diwali' ||
    o.festivalName === "Valentine's"
      ? { festivalName: o.festivalName }
      : {}),
    ...(resolvedFssai ? { fssaiNumber: resolvedFssai } : {}),
    ...(resolvedPhoneVerified === true ? { phoneVerified: true } : {}),
    ...(timeSlots && timeSlots.length > 0 ? { timeSlots } : {}),
    ...(upiId ? { upiId } : {}),
    ...(upiPayeeName ? { upiPayeeName } : {}),
    ...(paymentLinkUrl ? { paymentLinkUrl: paymentLinkUrl.slice(0, 350) } : {}),
    codEnabled: o.codEnabled !== false,
    ...(promoCodes && promoCodes.length > 0 ? { promoCodes } : {}),
    ...(o.billingCycle === 'annual' || o.billingCycle === 'monthly'
      ? { billingCycle: o.billingCycle }
      : {}),
    ...(typeof o.startingPriceUnit === 'string' && o.startingPriceUnit.trim()
      ? { startingPriceUnit: stripHtmlAndControl(o.startingPriceUnit).slice(0, 32) }
      : {}),
    ...(typeof o.startingPriceLabel === 'string' &&
    /[a-zA-Z]/.test(stripHtmlAndControl(o.startingPriceLabel).trim())
      ? { startingPriceLabel: stripHtmlAndControl(o.startingPriceLabel).slice(0, 40) }
      : {}),
    ...(o.customStartingPrice === true ? { customStartingPrice: true } : {}),
    ...(typeof o.secondaryStartingPriceUsd === 'number' && o.secondaryStartingPriceUsd > 0
      ? { secondaryStartingPriceUsd: Math.min(100000, Number(o.secondaryStartingPriceUsd)) }
      : {}),
    ...(typeof o.secondaryStartingPriceUnit === 'string' && o.secondaryStartingPriceUnit.trim()
      ? { secondaryStartingPriceUnit: stripHtmlAndControl(o.secondaryStartingPriceUnit).slice(0, 32) }
      : {}),
    ...(typeof o.secondaryStartingPriceLabel === 'string' &&
    /[a-zA-Z]/.test(stripHtmlAndControl(o.secondaryStartingPriceLabel).trim())
      ? { secondaryStartingPriceLabel: stripHtmlAndControl(o.secondaryStartingPriceLabel).slice(0, 40) }
      : {}),
    leadModeEnabled: o.leadModeEnabled !== false,
    ...(isValidVendorShopVisibility(o.shopVisibility)
      ? { shopVisibility: o.shopVisibility }
      : opts?.existing?.shopVisibility
        ? { shopVisibility: opts.existing.shopVisibility }
        : {}),
    ...(resolvedStampCardsEnabled === true ? { stampCardsEnabled: true } : {}),
    ...(o.whatsappNotificationsOptIn === true
      ? { whatsappNotificationsOptIn: true }
      : o.whatsappNotificationsOptIn === false
        ? { whatsappNotificationsOptIn: false }
        : opts?.existing?.whatsappNotificationsOptIn === true
          ? { whatsappNotificationsOptIn: true }
          : {}),
    ...(typeof o.whatsappNotificationsOptInAtIso === 'string' && o.whatsappNotificationsOptInAtIso.trim()
      ? { whatsappNotificationsOptInAtIso: o.whatsappNotificationsOptInAtIso.trim().slice(0, 40) }
      : opts?.existing?.whatsappNotificationsOptInAtIso
        ? { whatsappNotificationsOptInAtIso: opts.existing.whatsappNotificationsOptInAtIso }
        : {}),
    ...(typeof o.whatsappNotificationsOptInSource === 'string' && o.whatsappNotificationsOptInSource.trim()
      ? { whatsappNotificationsOptInSource: stripHtmlAndControl(o.whatsappNotificationsOptInSource).slice(0, 40) }
      : opts?.existing?.whatsappNotificationsOptInSource
        ? { whatsappNotificationsOptInSource: opts.existing.whatsappNotificationsOptInSource }
        : {}),
    ...(o.marketingOptIn === true
      ? { marketingOptIn: true }
      : o.marketingOptIn === false
        ? { marketingOptIn: false }
        : opts?.existing?.marketingOptIn === true
          ? { marketingOptIn: true }
          : {}),
    ...(typeof o.marketingOptInAtIso === 'string' && o.marketingOptInAtIso.trim()
      ? { marketingOptInAtIso: o.marketingOptInAtIso.trim().slice(0, 40) }
      : opts?.existing?.marketingOptInAtIso
        ? { marketingOptInAtIso: opts.existing.marketingOptInAtIso }
        : {}),
    ...(typeof o.marketingOptInSource === 'string' && o.marketingOptInSource.trim()
      ? { marketingOptInSource: stripHtmlAndControl(o.marketingOptInSource).slice(0, 40) }
      : opts?.existing?.marketingOptInSource
        ? { marketingOptInSource: opts.existing.marketingOptInSource }
        : {}),
  };
}

function extractGbpAndCustomLinks(raw: unknown): {
  customLinks?: Array<{ id: string; title: string; url: string; badge?: string }>;
  googleMapsUrl?: string;
  googleReviewUrl?: string;
  orderingConfig?: StoredOrderingConfig;
  extraCategories?: string[];
  legalConsent?: StoredLegalConsent;
  utmAttribution?: StoredUtmAttribution;
  whatsappFlowMeta?: StoredWhatsAppFlowMeta;
  ownerProfile?: StoredOwnerProfile;
} {
  if (!Array.isArray(raw)) return {};
  let googleMapsUrl: string | undefined;
  let googleReviewUrl: string | undefined;
  let orderingConfig: StoredOrderingConfig | undefined;
  let extraCategories: string[] | undefined;
  let legalConsent: StoredLegalConsent | undefined;
  let utmAttribution: StoredUtmAttribution | undefined;
  let whatsappFlowMeta: StoredWhatsAppFlowMeta | undefined;
  let ownerProfile: StoredOwnerProfile | undefined;
  const regular: Array<{ id: string; title: string; url: string; badge?: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id : '';
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (id === GBP_MAPS_LINK_ID) {
      if (url) googleMapsUrl = url;
      continue;
    }
    if (id === GBP_REVIEW_LINK_ID) {
      if (url) googleReviewUrl = url;
      continue;
    }
    if (id === ORDERING_CONFIG_LINK_ID) {
      orderingConfig = sanitizeOrderingConfig(obj.config);
      continue;
    }
    if (id === EXTRA_CATEGORIES_LINK_ID) {
      extraCategories = sanitizeExtraCategories(obj.categories);
      continue;
    }
    if (id === LEGAL_CONSENT_LINK_ID) {
      if (obj.consent && typeof obj.consent === 'object') {
        const c = obj.consent as Record<string, unknown>;
        if (typeof c.acceptedAt === 'string' && typeof c.acceptedByUid === 'string') {
          legalConsent = {
            acceptedAt: c.acceptedAt,
            acceptedByUid: c.acceptedByUid,
            termsVersion:
              typeof c.termsVersion === 'string' ? c.termsVersion : LEGACY_LEGAL_CONSENT_VERSION,
            privacyVersion:
              typeof c.privacyVersion === 'string'
                ? c.privacyVersion
                : LEGACY_LEGAL_CONSENT_VERSION,
            ...(typeof c.leadTermsAcceptedAt === 'string'
              ? { leadTermsAcceptedAt: c.leadTermsAcceptedAt }
              : {}),
            ...(typeof c.leadTermsVersion === 'string'
              ? { leadTermsVersion: c.leadTermsVersion }
              : {}),
          };
        }
      }
      continue;
    }
    if (id === UTM_ATTRIBUTION_LINK_ID) {
      utmAttribution = sanitizeUtmAttribution(obj.utm);
      continue;
    }
    if (id === WHATSAPP_FLOW_META_LINK_ID) {
      if (obj.meta && typeof obj.meta === 'object') {
        const m = obj.meta as Record<string, unknown>;
        whatsappFlowMeta = {
          source: m.source === 'whatsapp_flow' ? 'whatsapp_flow' : 'web',
          ...(typeof m.ownerName === 'string' && m.ownerName.trim()
            ? { ownerName: stripHtmlAndControl(m.ownerName).slice(0, 80) }
            : {}),
          ...(typeof m.duplicatePhoneFlaggedAtIso === 'string' && m.duplicatePhoneFlaggedAtIso.trim()
            ? { duplicatePhoneFlaggedAtIso: m.duplicatePhoneFlaggedAtIso.trim().slice(0, 40) }
            : {}),
          ...(typeof m.duplicatePhoneAttempts === 'number' && m.duplicatePhoneAttempts > 0
            ? { duplicatePhoneAttempts: Math.round(m.duplicatePhoneAttempts) }
            : {}),
          ...(typeof m.whatsappNotificationsOptIn === 'boolean'
            ? { whatsappNotificationsOptIn: m.whatsappNotificationsOptIn }
            : {}),
          ...(typeof m.whatsappNotificationsOptInAtIso === 'string'
            ? { whatsappNotificationsOptInAtIso: m.whatsappNotificationsOptInAtIso.slice(0, 40) }
            : {}),
          ...(typeof m.whatsappNotificationsOptInSource === 'string'
            ? { whatsappNotificationsOptInSource: stripHtmlAndControl(m.whatsappNotificationsOptInSource).slice(0, 40) }
            : {}),
          ...(typeof m.marketingOptIn === 'boolean' ? { marketingOptIn: m.marketingOptIn } : {}),
          ...(typeof m.marketingOptInAtIso === 'string'
            ? { marketingOptInAtIso: m.marketingOptInAtIso.slice(0, 40) }
            : {}),
          ...(typeof m.marketingOptInSource === 'string'
            ? { marketingOptInSource: stripHtmlAndControl(m.marketingOptInSource).slice(0, 40) }
            : {}),
        };
      }
      continue;
    }
    if (id === OWNER_PROFILE_LINK_ID) {
      const p =
        obj.profile && typeof obj.profile === 'object'
          ? (obj.profile as Record<string, unknown>)
          : {};
      const cleanName =
        typeof p.name === 'string' && p.name.trim()
          ? stripHtmlAndControl(p.name).slice(0, 80)
          : undefined;
      const cleanPhoto =
        typeof p.photo === 'string' && p.photo.trim()
          ? normalizeLocalAssetImageUrl(p.photo)
          : undefined;
      if (cleanName || cleanPhoto) {
        ownerProfile = {
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanPhoto ? { photo: cleanPhoto } : {}),
        };
      }
      continue;
    }
    if (url && typeof obj.title === 'string' && obj.title.trim()) {
      regular.push({
        id: id || `link-${regular.length + 1}`,
        title: obj.title.trim(),
        url,
        ...(typeof obj.badge === 'string' && obj.badge.trim() ? { badge: obj.badge.trim() } : {}),
      });
    }
  }
  return {
    customLinks: regular.length > 0 ? regular : undefined,
    googleMapsUrl,
    googleReviewUrl,
    orderingConfig,
    extraCategories,
    legalConsent,
    utmAttribution,
    whatsappFlowMeta,
    ownerProfile,
  };
}

function buildStoredCustomLinks(
  existingRaw: unknown,
  nextCustomLinks: unknown,
  nextGoogleMapsUrl: unknown,
  nextGoogleReviewUrl: unknown,
  nextOrderingConfig?: unknown,
  nextExtraCategories?: unknown,
  primaryCategory?: string,
  allowAdminVerificationFields = false,
  allowPaidOrderingFeatures = true,
  newLegalConsent?: StoredLegalConsent,
  resetPhoneVerified = false,
  newUtmAttribution?: StoredUtmAttribution,
  nextOwnerProfile?: { name?: string | null; photo?: string | null }
): Array<Record<string, unknown>> {
  const existing = extractGbpAndCustomLinks(existingRaw);
  const regularSource = Array.isArray(nextCustomLinks)
    ? nextCustomLinks
    : existing.customLinks || [];
  const regular: Array<Record<string, unknown>> = [];
  for (let idx = 0; idx < Math.min(8, regularSource.length); idx += 1) {
    const item = regularSource[idx];
    const l = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = sanitizeId(l.id || `link-${idx + 1}`, 'link');
    if (
      id === GBP_MAPS_LINK_ID ||
      id === GBP_REVIEW_LINK_ID ||
      id === ORDERING_CONFIG_LINK_ID ||
      id === EXTRA_CATEGORIES_LINK_ID ||
      id === LEGAL_CONSENT_LINK_ID ||
      id === UTM_ATTRIBUTION_LINK_ID ||
      id === WHATSAPP_FLOW_META_LINK_ID ||
      id === OWNER_PROFILE_LINK_ID
    ) {
      continue;
    }
    const safeUrl = sanitizeSafeHttpUrl(l.url);
    const title = typeof l.title === 'string' ? stripHtmlAndControl(l.title).slice(0, 60) : '';
    if (!safeUrl || !title) continue;
    regular.push({
      id,
      title,
      url: safeUrl.slice(0, 300),
      ...(typeof l.badge === 'string' && l.badge.trim()
        ? { badge: stripHtmlAndControl(l.badge).slice(0, 24) }
        : {}),
    });
  }

  const resolvedMaps =
    nextGoogleMapsUrl !== undefined
      ? sanitizeSafeHttpUrl(nextGoogleMapsUrl)
      : existing.googleMapsUrl;
  const resolvedReview =
    nextGoogleReviewUrl !== undefined
      ? sanitizeSafeHttpUrl(nextGoogleReviewUrl)
      : existing.googleReviewUrl;
  const resolvedOrdering =
    nextOrderingConfig !== undefined
      ? sanitizeOrderingConfig(nextOrderingConfig, {
          allowAdminVerificationFields,
          allowPaidOrderingFeatures,
          existing: existing.orderingConfig,
          resetPhoneVerified,
        })
      : resetPhoneVerified && existing.orderingConfig
        ? sanitizeOrderingConfig(existing.orderingConfig, {
            allowAdminVerificationFields,
            allowPaidOrderingFeatures,
            existing: existing.orderingConfig,
            resetPhoneVerified: true,
          })
        : existing.orderingConfig;
  const resolvedExtraCategories =
    nextExtraCategories !== undefined
      ? sanitizeExtraCategories(nextExtraCategories, primaryCategory)
      : sanitizeExtraCategories(existing.extraCategories, primaryCategory);
  const resolvedLegalConsent = newLegalConsent ?? existing.legalConsent;

  if (resolvedMaps) {
    regular.push({
      id: GBP_MAPS_LINK_ID,
      title: 'Google Maps',
      url: resolvedMaps.slice(0, 400),
    });
  }
  if (resolvedReview) {
    regular.push({
      id: GBP_REVIEW_LINK_ID,
      title: 'Google Reviews',
      url: resolvedReview.slice(0, 400),
    });
  }
  if (resolvedOrdering) {
    regular.push({
      id: ORDERING_CONFIG_LINK_ID,
      title: 'Ordering Config',
      url: '',
      config: resolvedOrdering,
    });
  }
  if (resolvedExtraCategories && resolvedExtraCategories.length > 0) {
    regular.push({
      id: EXTRA_CATEGORIES_LINK_ID,
      title: 'Extra Categories',
      url: '',
      categories: resolvedExtraCategories,
    });
  }
  if (resolvedLegalConsent) {
    regular.push({
      id: LEGAL_CONSENT_LINK_ID,
      title: 'Legal Consent',
      url: '',
      consent: resolvedLegalConsent,
    });
  }
  const resolvedUtm = newUtmAttribution ?? existing.utmAttribution;
  if (resolvedUtm) {
    regular.push({
      id: UTM_ATTRIBUTION_LINK_ID,
      title: 'UTM Attribution',
      url: '',
      utm: resolvedUtm,
    });
  }
  if (existing.whatsappFlowMeta) {
    regular.push({
      id: WHATSAPP_FLOW_META_LINK_ID,
      title: 'WhatsApp Flow Meta',
      url: '',
      meta: existing.whatsappFlowMeta,
    });
  }
  const resolvedOwnerName =
    nextOwnerProfile && nextOwnerProfile.name !== undefined
      ? nextOwnerProfile.name
        ? stripHtmlAndControl(nextOwnerProfile.name).slice(0, 80)
        : undefined
      : existing.ownerProfile?.name;
  const resolvedOwnerPhoto =
    nextOwnerProfile && nextOwnerProfile.photo !== undefined
      ? nextOwnerProfile.photo
        ? normalizeLocalAssetImageUrl(nextOwnerProfile.photo)
        : undefined
      : existing.ownerProfile?.photo;
  if (resolvedOwnerName || resolvedOwnerPhoto) {
    regular.push({
      id: OWNER_PROFILE_LINK_ID,
      title: 'Owner Profile',
      url: '',
      profile: {
        ...(resolvedOwnerName ? { name: resolvedOwnerName } : {}),
        ...(resolvedOwnerPhoto ? { photo: resolvedOwnerPhoto } : {}),
      },
    });
  }
  return regular;
}

export const PUBLIC_VENDOR_ALLOWLIST_KEYS = [
  'id',
  'status',
  'slug',
  'name',
  'ownerName',
  'ownerPhoto',
  'marketplace',
  'category',
  'extraCategories',
  'country',
  'state',
  'city',
  'area',
  'lat',
  'lng',
  'whatsappNumber',
  'planTier',
  'monthlyAutoPay',
  'priceTier',
  'startingPriceUsd',
  'rating',
  'reviewCount',
  'responseTime',
  'verified',
  'tagline',
  'description',
  'promoBanner',
  'christmasSpecial',
  'christmasOffer',
  'bioHandle',
  'bioTheme',
  'instagramHandle',
  'googleMapsUrl',
  'googleReviewUrl',
  'customLinks',
  'orderingConfig',
  'shopVisibility',
  'serviceAreas',
  'allStatesCoverage',
  'serviceStates',
  'specialties',
  'image',
  'logo',
  'gallery',
  'products',
  'customBuilderEnabled',
  'customBuilderMode',
  'customBuilderMinQty',
  'customBuilderPackagingUsd',
  'seoTitle',
  'seoDescription',
  'seoKeywords',
  'reviews',
  'isCloud',
] as const;

/**
 * Strict allowlist serializer for ALL public vendor API responses.
 * Never returns claimedByToken, ownerId, utmAttribution, createdAt, whatsappFlowMeta,
 * legal consent timestamps, or any token/secret/hash/internal fields.
 */
export function toPublicVendorResponse(
  mapped: Record<string, unknown>,
  opts: { redactContactForLeadMode?: boolean } = {}
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PUBLIC_VENDOR_ALLOWLIST_KEYS) {
    if (mapped[key] !== undefined) {
      out[key] = mapped[key];
    }
  }

  if (out.orderingConfig && typeof out.orderingConfig === 'object') {
    const oc = { ...(out.orderingConfig as Record<string, unknown>) };
    // Strip internal opt-in audit metadata from public responses
    delete oc.whatsappNotificationsOptIn;
    delete oc.whatsappNotificationsOptInAtIso;
    delete oc.whatsappNotificationsOptInSource;
    delete oc.marketingOptIn;
    delete oc.marketingOptInAtIso;
    delete oc.marketingOptInSource;
    if (opts.redactContactForLeadMode) {
      delete oc.upiId;
      delete oc.upiPayeeName;
      delete oc.paymentLinkUrl;
    }
    out.orderingConfig = oc;
  }

  if (opts.redactContactForLeadMode) {
    out.whatsappNumber = '';
    if (Array.isArray(out.customLinks)) {
      out.customLinks = (out.customLinks as Array<{ url?: string }>).filter(
        (link) => !isBlockedContactCustomLinkUrl(link?.url)
      );
    }
  }

  return out;
}

let claimedTokenRotationAttempted = false;

/**
 * Invalidates/rotates any previously exposed vendors.claimed_by_token values and revokes
 * any pending store_claims matching them. Safe and idempotent.
 */
export async function rotateExposedClaimedByTokens(
  supabase: SupabaseClient
): Promise<{ clearedVendors: number; revokedClaims: number }> {
  try {
    const { data: exposedRows, error } = await supabase
      .from('vendors')
      .select('id, claimed_by_token')
      .not('claimed_by_token', 'is', null)
      .limit(500);
    if (error || !exposedRows || exposedRows.length === 0) {
      return { clearedVendors: 0, revokedClaims: 0 };
    }

    const exposedTokens = Array.from(
      new Set(
        exposedRows
          .map((r) => String((r as Record<string, unknown>).claimed_by_token || '').trim())
          .filter((t) => Boolean(t))
      )
    );
    const vendorIds = exposedRows.map((r) => String((r as Record<string, unknown>).id));
    const nowIso = new Date().toISOString();

    let revokedClaims = 0;
    if (exposedTokens.length > 0) {
      const { data: revoked } = await supabase
        .from('store_claims')
        .update({ status: 'revoked', updated_at: nowIso })
        .in('claim_id', exposedTokens)
        .eq('status', 'pending')
        .select('claim_id');
      revokedClaims = Array.isArray(revoked) ? revoked.length : 0;
    }

    const { error: updErr } = await supabase
      .from('vendors')
      .update({ claimed_by_token: null, updated_at: nowIso })
      .in('id', vendorIds);
    if (updErr) {
      return { clearedVendors: 0, revokedClaims };
    }

    return { clearedVendors: vendorIds.length, revokedClaims };
  } catch {
    return { clearedVendors: 0, revokedClaims: 0 };
  }
}

export function rowToVendor(
  row: Record<string, unknown>,
  opts: {
    includeLegalConsent?: boolean;
    includeAdminMeta?: boolean;
    includeOwnerId?: boolean;
    includeUnconfirmedProducts?: boolean;
  } = {}
) {
  const {
    customLinks,
    googleMapsUrl,
    googleReviewUrl,
    orderingConfig,
    extraCategories,
    legalConsent,
    utmAttribution: linkUtmAttribution,
    whatsappFlowMeta,
    ownerProfile,
  } = extractGbpAndCustomLinks(row.custom_links);
  const resolvedOwnerName = ownerProfile?.name || undefined;
  const resolvedOwnerPhoto = ownerProfile?.photo || undefined;
  const nativeUtm = sanitizeUtmAttribution({
    utm_source: row.utm_source,
    utm_medium: row.utm_medium,
    utm_campaign: row.utm_campaign,
    utm_content: row.utm_content,
  });
  const utmAttribution = nativeUtm ?? linkUtmAttribution;
  const primaryCategory = typeof row.category === 'string' ? row.category : 'Bakers & Cakes';
  const cleanedExtraCategories = sanitizeExtraCategories(extraCategories, primaryCategory);
  const keepUnconfirmed = Boolean(
    opts.includeUnconfirmedProducts || opts.includeAdminMeta || opts.includeOwnerId
  );
  const normalizedProducts = normalizeVendorProducts(row.products, {
    includeUnconfirmed: keepUnconfirmed,
  });
  const computedStartingPriceUsd = computeVendorStartingPriceUsd({
    products: normalizedProducts as VendorProductLike[],
  });
  return {
    id: String(row.id || ''),
    ...(opts.includeOwnerId || opts.includeAdminMeta
      ? { ownerId: typeof row.owner_id === 'string' ? row.owner_id : undefined }
      : {}),
    status:
      row.status === 'paused' || row.status === 'pending_review' ? row.status : 'active',
    slug: typeof row.slug === 'string' ? row.slug : sanitizeSlug(row.id),
    name: typeof row.name === 'string' ? row.name : 'Vendor',
    ...(resolvedOwnerName ? { ownerName: resolvedOwnerName } : {}),
    ...(resolvedOwnerPhoto ? { ownerPhoto: resolvedOwnerPhoto } : {}),
    ...(opts.includeLegalConsent && legalConsent?.leadTermsAcceptedAt
      ? {
          leadTermsAcceptedAt: legalConsent.leadTermsAcceptedAt,
          leadTermsVersion: legalConsent.leadTermsVersion || legalConsent.termsVersion,
        }
      : {}),
    ...(opts.includeAdminMeta && utmAttribution ? { utmAttribution } : {}),
    ...(opts.includeAdminMeta && whatsappFlowMeta ? { whatsappFlowMeta } : {}),
    ...(opts.includeAdminMeta && typeof row.created_at === 'string' && row.created_at
      ? { createdAt: row.created_at }
      : {}),
    marketplace: row.marketplace === 'party' ? 'party' : 'food',
    category: primaryCategory,
    ...(cleanedExtraCategories && cleanedExtraCategories.length > 0
      ? { extraCategories: cleanedExtraCategories }
      : {}),
    country: typeof row.country === 'string' ? row.country : 'India',
    state:
      normalizeLocationDisplay(typeof row.state === 'string' ? row.state : 'Maharashtra') ||
      'Maharashtra',
    city:
      normalizeLocationDisplay(typeof row.city === 'string' ? row.city : 'Mumbai') || 'Mumbai',
    area:
      normalizeLocationDisplay(typeof row.area === 'string' ? row.area : 'City Center') ||
      'City Center',
    lat: typeof row.lat === 'number' ? row.lat : 19.076,
    lng: typeof row.lng === 'number' ? row.lng : 72.8777,
    whatsappNumber:
      typeof row.whatsapp_number === 'string' ? row.whatsapp_number : '919820001122',
    planTier:
      row.plan_tier === 'pro' ? 'pro' : row.plan_tier === 'business' ? 'business' : 'free',
    monthlyAutoPay: Boolean(row.monthly_auto_pay),
    priceTier: typeof row.price_tier === 'string' ? row.price_tier : '$$',
    startingPriceUsd: computedStartingPriceUsd,
    rating:
      (typeof row.review_count === 'number' ? row.review_count : 0) > 0 &&
      typeof row.rating === 'number'
        ? row.rating
        : 0,
    reviewCount: typeof row.review_count === 'number' ? row.review_count : 0,
    responseTime:
      typeof row.response_time === 'string'
        ? row.response_time
        : 'Replies within 15 mins on WhatsApp',
    verified: Boolean(row.verified),
    tagline: typeof row.tagline === 'string' ? row.tagline : '',
    description: typeof row.description === 'string' ? row.description : '',
    promoBanner:
      typeof row.promo_banner === 'string' && row.promo_banner.trim()
        ? row.promo_banner
        : undefined,
    christmasSpecial: Boolean(row.christmas_special),
    christmasOffer:
      Boolean(row.christmas_special) &&
      typeof row.christmas_offer === 'string' &&
      row.christmas_offer.trim()
        ? row.christmas_offer
        : undefined,
    bioHandle:
      typeof row.bio_handle === 'string' && row.bio_handle.trim().length >= 2
        ? row.bio_handle
        : undefined,
    bioTheme:
      row.bio_theme === 'saffron' ||
      row.bio_theme === 'midnight' ||
      row.bio_theme === 'party' ||
      row.bio_theme === 'cream'
        ? row.bio_theme
        : undefined,
    instagramHandle:
      typeof row.instagram_handle === 'string' && row.instagram_handle.trim()
        ? row.instagram_handle
        : undefined,
    googleMapsUrl,
    googleReviewUrl,
    customLinks,
    ...(orderingConfig ? { orderingConfig } : {}),
    shopVisibility:
      orderingConfig?.shopVisibility === 'hide_all' ? 'hide_all' : 'selected_items',
    serviceAreas: normalizeServiceAreas(
      Array.isArray(row.service_areas) ? (row.service_areas as string[]) : []
    ),
    allStatesCoverage: Boolean(row.all_states_coverage),
    serviceStates: Array.isArray(row.service_states) ? row.service_states : undefined,
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    image: normalizeLocalAssetImageUrl(row.image) || DEFAULT_FALLBACK_IMAGE,
    logo: normalizeLocalAssetImageUrl(row.logo),
    gallery: Array.isArray(row.gallery)
      ? row.gallery.map((g) => (typeof g === 'string' ? normalizeLocalAssetImageUrl(g) || g : g))
      : undefined,
    products: normalizedProducts,
    customBuilderEnabled:
      Boolean(row.custom_builder_enabled) &&
      (row.plan_tier === 'business' || row.plan_tier === 'pro'),
    customBuilderMode:
      row.custom_builder_mode === 'snackbox' ||
      row.custom_builder_mode === 'mealbox' ||
      row.custom_builder_mode === 'catering'
        ? row.custom_builder_mode
        : undefined,
    customBuilderMinQty:
      typeof row.custom_builder_min_qty === 'number' && row.custom_builder_min_qty >= 1
        ? row.custom_builder_min_qty
        : undefined,
    customBuilderPackagingUsd:
      typeof row.custom_builder_packaging_usd === 'number' &&
      row.custom_builder_packaging_usd >= 0
        ? row.custom_builder_packaging_usd
        : undefined,
    ...(opts.includeAdminMeta || opts.includeOwnerId
      ? {
          claimStatus:
            row.claim_status === 'pending' || row.claim_status === 'claimed'
              ? row.claim_status
              : 'none',
        }
      : {}),
    seoTitle:
      typeof row.seo_title === 'string' && row.seo_title.trim() ? row.seo_title : undefined,
    seoDescription:
      typeof row.seo_description === 'string' && row.seo_description.trim()
        ? row.seo_description
        : undefined,
    seoKeywords:
      typeof row.seo_keywords === 'string' && row.seo_keywords.trim()
        ? row.seo_keywords
        : undefined,
    reviews: [],
    isCloud: true,
  };
}

function rowToBooking(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    reference: String(row.reference || row.id || ''),
    customerId: typeof row.customer_id === 'string' ? row.customer_id : undefined,
    vendorOwnerId: typeof row.vendor_owner_id === 'string' ? row.vendor_owner_id : undefined,
    vendorId: String(row.vendor_id || ''),
    vendorName: String(row.vendor_name || ''),
    vendorCity: String(row.vendor_city || ''),
    vendorCategory: String(row.vendor_category || ''),
    packageName: String(row.package_name || ''),
    estimatedUsd: typeof row.estimated_usd === 'number' ? row.estimated_usd : 0,
    eventDate: String(row.event_date || ''),
    guests: typeof row.guests === 'number' ? row.guests : 10,
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    notes: String(row.notes || ''),
    createdAt: formatDateLabel(row.created_at),
    status: String(row.status || 'Confirmed Enquiry'),
  };
}

const REVIEW_META_SENTINEL = '\n\n__FMB_REV_META__:';
const REVIEW_TOKEN_EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString('hex');
let warnedReviewTokenDevFallback = false;

type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type ReviewInviteSource = 'booking' | 'lead' | 'vendor_unverified_order';

interface ReviewMetadataEnvelope {
  status: ReviewStatus;
  orderReference?: string;
  verificationSource?: string;
  orderVerifiedInFindMyBites?: boolean;
  inviteSource?: ReviewInviteSource;
  tokenJti?: string;
  reviewerPhone?: string;
  suspectedSelfReview?: boolean;
  moderationReason?: string;
  moderatedBy?: string;
  moderatedAt?: string;
  vendorReply?: string;
  vendorRepliedAt?: string;
  vendorRepliedBy?: string;
}

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL_ENV === 'production' ||
    process.env.ENFORCE_REVIEW_TOKEN_SECRET === 'true'
  );
}

export function resolveReviewTokenSecret(): string {
  const configured = (process.env.REVIEW_TOKEN_SECRET || '').trim();
  if (configured.length >= 32) {
    return configured;
  }
  if (isProductionRuntime()) {
    const err = new Error(
      'Verified review links are temporarily unavailable: REVIEW_TOKEN_SECRET is not configured on the server (requires at least 32 characters).'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  if (!warnedReviewTokenDevFallback) {
    warnedReviewTokenDevFallback = true;
    console.warn(
      '[Reviews] REVIEW_TOKEN_SECRET is not set (min 32 chars). Using an ephemeral dev-only secret. Production will fail closed with HTTP 503 until REVIEW_TOKEN_SECRET is set.'
    );
  }
  return REVIEW_TOKEN_EPHEMERAL_FALLBACK;
}

export function normalizePhoneDigitsForMatch(raw: unknown): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export function phonesLikelyMatch(a: unknown, b: unknown): boolean {
  const da = normalizePhoneDigitsForMatch(a);
  const db = normalizePhoneDigitsForMatch(b);
  if (da.length < 7 || db.length < 7) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10)) {
    return true;
  }
  return false;
}

export function signReviewInviteToken(payload: {
  jti?: string;
  vendorId: string;
  orderReference: string;
  orderVerifiedInFindMyBites: boolean;
  inviteSource: ReviewInviteSource;
  customerName?: string;
  exp: number;
}): { token: string; jti: string } {
  const secret = resolveReviewTokenSecret();
  const jti =
    payload.jti && payload.jti.trim().length >= 8
      ? payload.jti.trim().slice(0, 64)
      : crypto.randomBytes(16).toString('hex');
  const signedPayload = {
    jti,
    vendorId: payload.vendorId,
    orderReference: payload.orderReference,
    orderVerifiedInFindMyBites: Boolean(payload.orderVerifiedInFindMyBites),
    inviteSource: payload.inviteSource,
    ...(payload.customerName ? { customerName: payload.customerName } : {}),
    exp: payload.exp,
  };
  const encoded = Buffer.from(JSON.stringify(signedPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, jti };
}

export function verifyReviewInviteToken(
  token: string,
  expectedVendorId: string
):
  | {
      valid: true;
      jti: string;
      orderReference: string;
      orderVerifiedInFindMyBites: boolean;
      inviteSource: ReviewInviteSource;
      customerName?: string;
    }
  | { valid: false; reason: string } {
  const secret = resolveReviewTokenSecret();
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'Invalid review link token.' };
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Review link signature could not be verified.' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      jti?: string;
      vendorId?: string;
      orderReference?: string;
      orderVerifiedInFindMyBites?: boolean;
      inviteSource?: ReviewInviteSource;
      customerName?: string;
      exp?: number;
    };
    if (!parsed.vendorId || parsed.vendorId !== expectedVendorId) {
      return { valid: false, reason: 'This review link belongs to a different storefront.' };
    }
    if (!parsed.exp || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return { valid: false, reason: 'This review link has expired. Ask the vendor for a fresh link.' };
    }
    const ref = String(parsed.orderReference || '').trim();
    if (ref.length < 3) {
      return { valid: false, reason: 'Review link is missing an order reference.' };
    }
    const jti = String(parsed.jti || '').trim();
    if (jti.length < 8) {
      return { valid: false, reason: 'This review link is outdated. Ask the vendor for a fresh single-use link.' };
    }
    const inviteSource: ReviewInviteSource =
      parsed.inviteSource === 'booking' ||
      parsed.inviteSource === 'lead' ||
      parsed.inviteSource === 'vendor_unverified_order'
        ? parsed.inviteSource
        : parsed.orderVerifiedInFindMyBites
          ? 'booking'
          : 'vendor_unverified_order';
    return {
      valid: true,
      jti,
      orderReference: ref,
      orderVerifiedInFindMyBites: Boolean(parsed.orderVerifiedInFindMyBites),
      inviteSource,
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName.trim() : undefined,
    };
  } catch {
    return { valid: false, reason: 'Malformed review link token.' };
  }
}

function parseReviewRowData(row: Record<string, unknown>): {
  cleanComment: string;
  meta: ReviewMetadataEnvelope;
} {
  const rawComment = String(row.comment || '');
  let cleanComment = rawComment;
  let embedded: Partial<ReviewMetadataEnvelope> = {};
  const idx = rawComment.indexOf(REVIEW_META_SENTINEL);
  if (idx >= 0) {
    cleanComment = rawComment.slice(0, idx).trim();
    const jsonStr = rawComment.slice(idx + REVIEW_META_SENTINEL.length).trim();
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object') {
        embedded = parsed as Partial<ReviewMetadataEnvelope>;
      }
    } catch {
      // ignore corrupted metadata tail
    }
  }

  const rawStatus =
    typeof row.status === 'string' && row.status
      ? row.status
      : typeof embedded.status === 'string'
        ? embedded.status
        : 'pending';
  const status: ReviewStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';

  const verificationSource =
    typeof row.verification_source === 'string' && row.verification_source
      ? row.verification_source
      : typeof embedded.verificationSource === 'string'
        ? embedded.verificationSource
        : undefined;

  const orderVerifiedInFindMyBites =
    typeof embedded.orderVerifiedInFindMyBites === 'boolean'
      ? embedded.orderVerifiedInFindMyBites
      : verificationSource === 'verified_booking_order' ||
          verificationSource === 'verified_quote_enquiry'
        ? true
        : false;

  const inviteSource: ReviewInviteSource | undefined =
    embedded.inviteSource === 'booking' ||
    embedded.inviteSource === 'lead' ||
    embedded.inviteSource === 'vendor_unverified_order'
      ? embedded.inviteSource
      : verificationSource === 'verified_booking_order'
        ? 'booking'
        : verificationSource === 'verified_quote_enquiry'
          ? 'lead'
          : verificationSource === 'post_order_whatsapp_link'
            ? 'vendor_unverified_order'
            : undefined;

  return {
    cleanComment,
    meta: {
      status,
      orderReference:
        typeof row.order_reference === 'string' && row.order_reference
          ? row.order_reference
          : typeof embedded.orderReference === 'string'
            ? embedded.orderReference
            : undefined,
      verificationSource,
      orderVerifiedInFindMyBites,
      inviteSource,
      tokenJti: typeof embedded.tokenJti === 'string' ? embedded.tokenJti : undefined,
      reviewerPhone: typeof embedded.reviewerPhone === 'string' ? embedded.reviewerPhone : undefined,
      suspectedSelfReview: Boolean(embedded.suspectedSelfReview),
      moderationReason:
        typeof row.moderation_reason === 'string' && row.moderation_reason
          ? row.moderation_reason
          : typeof embedded.moderationReason === 'string'
            ? embedded.moderationReason
            : undefined,
      moderatedBy:
        typeof row.moderated_by === 'string' && row.moderated_by
          ? row.moderated_by
          : typeof embedded.moderatedBy === 'string'
            ? embedded.moderatedBy
            : undefined,
      moderatedAt:
        typeof row.moderated_at === 'string' && row.moderated_at
          ? row.moderated_at
          : typeof embedded.moderatedAt === 'string'
            ? embedded.moderatedAt
            : undefined,
      vendorReply:
        typeof row.vendor_reply === 'string' && row.vendor_reply
          ? row.vendor_reply
          : typeof embedded.vendorReply === 'string'
            ? embedded.vendorReply
            : undefined,
      vendorRepliedAt:
        typeof row.vendor_replied_at === 'string' && row.vendor_replied_at
          ? row.vendor_replied_at
          : typeof embedded.vendorRepliedAt === 'string'
            ? embedded.vendorRepliedAt
            : undefined,
      vendorRepliedBy:
        typeof row.vendor_replied_by === 'string' && row.vendor_replied_by
          ? row.vendor_replied_by
          : typeof embedded.vendorRepliedBy === 'string'
            ? embedded.vendorRepliedBy
            : undefined,
    },
  };
}

function encodeReviewCommentWithMeta(cleanComment: string, meta: ReviewMetadataEnvelope): string {
  return `${cleanComment.trim()}${REVIEW_META_SENTINEL}${JSON.stringify(meta)}`;
}

async function extractOptionalUser(req: AuthedRequest): Promise<DecodedIdToken | null> {
  const rawHeader = req.headers.authorization;
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    const decoded = await verifyFirebaseIdToken(token);
    return isAuthenticatedAccount(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

async function recalculateVendorRating(
  supabase: ReturnType<typeof getSupabase>,
  vendorId: string
): Promise<{ rating: number; reviewCount: number }> {
  const { data: rows, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('vendor_id', vendorId)
    .limit(500);
  if (error) throw new Error(error.message);

  const approved = (rows || []).filter(
    (r) => parseReviewRowData(r as Record<string, unknown>).meta.status === 'approved'
  );
  const reviewCount = approved.length;
  const rating =
    reviewCount > 0
      ? Number(
          (
            approved.reduce((sum, r) => {
              const val = typeof r.rating === 'number' ? Math.min(5, Math.max(1, r.rating)) : 5;
              return sum + val;
            }, 0) / reviewCount
          ).toFixed(2)
        )
      : 0;

  await supabase
    .from('vendors')
    .update({ rating, review_count: reviewCount, updated_at: new Date().toISOString() })
    .eq('id', vendorId);

  return { rating, reviewCount };
}

function rowToReview(row: Record<string, unknown>) {
  const { cleanComment, meta } = parseReviewRowData(row);
  return {
    id: String(row.id || ''),
    authorId: typeof row.author_id === 'string' ? row.author_id : undefined,
    author: String(row.author_name || 'Verified Customer'),
    role: String(row.event_type || 'Verified Order'),
    date: formatDateLabel(row.created_at),
    rating: typeof row.rating === 'number' ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: cleanComment,
    isCloud: true,
    status: meta.status,
    orderReference: meta.orderReference,
    verificationSource: meta.verificationSource,
    moderationReason: meta.moderationReason,
    vendorReply: meta.vendorReply,
    vendorRepliedAt: meta.vendorRepliedAt ? formatDateLabel(meta.vendorRepliedAt) : undefined,
  };
}

function rowToAdminReview(row: Record<string, unknown>) {
  const { cleanComment, meta } = parseReviewRowData(row);
  return {
    id: String(row.id || ''),
    vendorId: String(row.vendor_id || ''),
    authorId: String(row.author_id || ''),
    authorName: String(row.author_name || 'Customer'),
    eventType: String(row.event_type || 'Order'),
    rating: typeof row.rating === 'number' ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: cleanComment,
    createdAt: formatDateLabel(row.created_at),
    status: meta.status,
    orderReference: meta.orderReference || '',
    verificationSource: meta.verificationSource || '',
    orderVerifiedInFindMyBites: Boolean(meta.orderVerifiedInFindMyBites),
    inviteSource: meta.inviteSource || '',
    reviewerPhone: meta.reviewerPhone || '',
    suspectedSelfReview: Boolean(meta.suspectedSelfReview),
    moderationReason: meta.moderationReason || '',
    moderatedBy: meta.moderatedBy || '',
    moderatedAt: meta.moderatedAt ? formatDateLabel(meta.moderatedAt) : '',
    vendorReply: meta.vendorReply || '',
    vendorRepliedAt: meta.vendorRepliedAt ? formatDateLabel(meta.vendorRepliedAt) : '',
  };
}

function rowToEventRequest(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    customerId: String(row.customer_id || ''),
    customerName: String(row.customer_name || 'Host'),
    occasion: String(row.occasion || 'Celebration'),
    categories: Array.isArray(row.categories) ? row.categories : [],
    country: String(row.country || 'India'),
    state: String(row.state || ''),
    city: String(row.city || ''),
    eventDate: String(row.event_date || ''),
    guests: typeof row.guests === 'number' ? row.guests : 50,
    budgetUsd: typeof row.budget_usd === 'number' ? row.budget_usd : 200,
    details: String(row.details || ''),
    status: row.status === 'closed' ? 'closed' : 'open',
    createdAt: formatDateLabel(row.created_at),
  };
}

function rowToEventQuote(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    requestId: String(row.request_id || ''),
    requestCustomerId: String(row.request_customer_id || ''),
    vendorOwnerId: String(row.vendor_owner_id || ''),
    vendorId: String(row.vendor_id || ''),
    vendorName: String(row.vendor_name || 'Vendor'),
    vendorSlug: String(row.vendor_slug || ''),
    vendorWhatsapp: String(row.vendor_whatsapp || ''),
    priceUsd: typeof row.price_usd === 'number' ? row.price_usd : 50,
    message: String(row.message || ''),
    createdAt: formatDateLabel(row.created_at),
  };
}

function rowToChristmasDish(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    name: String(row.name || 'Untitled Dish'),
    category: String(row.category || 'christmas-specials'),
    foodType: row.food_type === 'non-veg' ? 'non-veg' : 'veg',
    priceInrPerGuest:
      typeof row.price_inr_per_guest === 'number' ? row.price_inr_per_guest : 99,
    portion: String(row.portion || '1 serving'),
    description: String(row.description || ''),
    image: normalizeLocalAssetImageUrl(row.image),
    popular: Boolean(row.popular),
    presets: Array.isArray(row.presets) ? row.presets : undefined,
    active: row.active !== false,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : undefined,
    isCloudSaved: true,
  };
}

const CLAIM_EXPIRY_DAYS = 14;
const CLAIM_EXPIRY_MS = CLAIM_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
const EXPIRED_CLAIM_ERROR = 'This claim link has expired. Ask FindMyBites for a new one.';

function isClaimExpired(row: Record<string, unknown>): boolean {
  const raw = typeof row.expires_at === 'string' ? row.expires_at.trim() : '';
  if (!raw) return false;
  const expiresMs = Date.parse(raw);
  return Number.isFinite(expiresMs) && expiresMs <= Date.now();
}

function rowToStoreClaim(row: Record<string, unknown>) {
  const rawExpires = typeof row.expires_at === 'string' && row.expires_at ? row.expires_at : '';
  const expiresMs = rawExpires ? Date.parse(rawExpires) : NaN;
  const expiresAtIso = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : undefined;
  return {
    id: String(row.claim_id || ''),
    vendorId: String(row.vendor_id || ''),
    vendorSlug: String(row.vendor_slug || ''),
    vendorName: String(row.vendor_name || 'Storefront'),
    phoneLast4: String(row.phone_last4 || '0000'),
    status:
      row.status === 'claimed' || row.status === 'revoked' ? row.status : 'pending',
    createdBy: String(row.created_by || ''),
    claimedBy: typeof row.claimed_by === 'string' ? row.claimed_by : undefined,
    createdAt: formatDateLabel(row.created_at),
    updatedAt: formatDateLabel(row.updated_at),
    expiresAt: expiresAtIso ? formatDateLabel(expiresAtIso) : undefined,
    expiresAtIso,
  };
}

const PASSCODE_LOCK_DAYS = 30;
const PASSCODE_LOCK_MS = PASSCODE_LOCK_DAYS * 24 * 60 * 60 * 1000;

function rowToAdminTransfer(
  row: Record<string, unknown>,
  claimRow?: Record<string, unknown> | null
) {
  const rawCreated = typeof row.created_at === 'string' && row.created_at ? row.created_at : '';
  const createdMs = rawCreated ? Date.parse(rawCreated) : NaN;
  const createdAtIso = Number.isFinite(createdMs) ? new Date(createdMs).toISOString() : undefined;
  const rawUpdated = typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : '';
  const updatedMs = rawUpdated ? Date.parse(rawUpdated) : NaN;
  const updatedAtIso = Number.isFinite(updatedMs) ? new Date(updatedMs).toISOString() : undefined;
  const rawIssued = rawUpdated || rawCreated;
  const issuedMs = rawIssued ? Date.parse(rawIssued) : NaN;
  const issuedAtIso = Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : undefined;
  const lockedUntilIso = Number.isFinite(issuedMs)
    ? new Date(issuedMs + PASSCODE_LOCK_MS).toISOString()
    : undefined;
  const rawExpires =
    claimRow && typeof claimRow.expires_at === 'string' && claimRow.expires_at
      ? claimRow.expires_at
      : '';
  const expiresMs = rawExpires ? Date.parse(rawExpires) : NaN;
  const expiresAtIso = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : undefined;

  return {
    vendorId: String(row.vendor_id || ''),
    vendorName: String(row.vendor_name || 'Storefront'),
    vendorSlug: String(row.vendor_slug || ''),
    targetPhone: String(row.target_phone || ''),
    passcode: String(row.passcode || ''),
    claimId: String(row.claim_id || ''),
    status:
      row.status === 'claimed' || row.status === 'revoked' ? row.status : 'pending',
    createdBy: String(row.created_by || ''),
    createdAt: formatDateLabel(row.created_at),
    updatedAt: formatDateLabel(row.updated_at),
    createdAtIso,
    updatedAtIso,
    issuedAtIso,
    lockedUntilIso,
    expiresAt: expiresAtIso ? formatDateLabel(expiresAtIso) : undefined,
    expiresAtIso,
  };
}

function handleApiError(res: Response, err: unknown, fallback: string) {
  const rawMessage = err instanceof Error ? err.message : '';
  const explicitStatus =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const hasExplicitClientStatus =
    Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus < 500;
  const status =
    Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus <= 599
      ? explicitStatus
      : rawMessage.includes('not configured on the server')
        ? 503
        : 500;
  if (status === 503) {
    console.warn('[Supabase API 503]:', rawMessage || fallback);
  } else {
    console.error('[Supabase API Error]:', err);
  }
  const safeMessage =
    (hasExplicitClientStatus || status === 503) && rawMessage ? rawMessage : fallback;
  return res.status(status).json({ error: safeMessage });
}

export interface AdminAuditEntry {
  id: string;
  at: string;
  actorEmail: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel?: string;
  details?: string;
}

const LEGACY_ADMIN_AUDIT_ROW_ID = 'admin_audit_log';
const SAFE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SAFE_UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,40}$/;

let adminAuditLegacyMigrated = false;

async function ensureAdminAuditLogMigrated(supabase: SupabaseClient): Promise<void> {
  if (adminAuditLegacyMigrated) return;
  try {
    const { count, error: countErr } = await supabase
      .from('admin_audit_logs')
      .select('id', { count: 'exact', head: true });
    if (countErr) {
      console.warn('[Admin Audit Log migration check warning]:', countErr.message);
      return;
    }
    if ((count ?? 0) > 0) {
      adminAuditLegacyMigrated = true;
      return;
    }

    const { data, error } = await supabase
      .from('site_settings')
      .select('site_keywords')
      .eq('id', LEGACY_ADMIN_AUDIT_ROW_ID)
      .maybeSingle();
    adminAuditLegacyMigrated = true;

    if (error || !data || typeof data.site_keywords !== 'string' || !data.site_keywords.trim()) {
      return;
    }
    const parsed = JSON.parse(data.site_keywords);
    if (!Array.isArray(parsed) || parsed.length === 0) return;

    const nowIso = new Date().toISOString();
    const rows = (parsed as AdminAuditEntry[])
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && item.id)
      .map((item) => ({
        id: String(item.id).slice(0, 120),
        created_at:
          typeof item.at === 'string' && !Number.isNaN(Date.parse(item.at)) ? item.at : nowIso,
        actor_email: String(item.actorEmail || 'admin').slice(0, 120),
        actor_uid: String(item.actorUid || '').slice(0, 80),
        action: String(item.action || 'admin_action').slice(0, 60),
        target_type: String(item.targetType || 'resource').slice(0, 40),
        target_id: String(item.targetId || '').slice(0, 120),
        target_label: item.targetLabel ? String(item.targetLabel).slice(0, 120) : '',
        details: item.details ? String(item.details).slice(0, 240) : '',
      }));

    if (rows.length > 0) {
      const { error: upsertErr } = await supabase
        .from('admin_audit_logs')
        .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
      if (upsertErr) {
        console.warn('[Admin Audit Log legacy import warning]:', upsertErr.message);
      }
    }
  } catch (err) {
    console.warn(
      '[Admin Audit Log legacy import warning]:',
      err instanceof Error ? err.message : err
    );
  }
}

interface AdminAuditLogPageResult {
  entries: AdminAuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

async function readAdminAuditLog(
  supabase: SupabaseClient,
  pageRaw = 1,
  pageSizeRaw = 20
): Promise<AdminAuditLogPageResult> {
  await ensureAdminAuditLogMigrated(supabase);
  const page = Math.max(1, Math.floor(Number(pageRaw) || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(pageSizeRaw) || 20)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await supabase
    .from('admin_audit_logs')
    .select(
      'id, created_at, actor_email, actor_uid, action, target_type, target_id, target_label, details',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    if (error.code === '42501' || /permission denied/i.test(String(error.message || ''))) {
      console.warn(
        `[Admin Audit Log] Permission denied reading public.admin_audit_logs (${error.message}). Grant service_role access on public.admin_audit_logs in Supabase SQL Editor.`
      );
      return {
        entries: [],
        total: 0,
        page,
        pageSize,
        hasMore: false,
      };
    }
    throw new Error(`Failed to read admin audit log: ${error.message}`);
  }

  const entries: AdminAuditEntry[] = (data || []).map((row) => {
    const r = row as Record<string, unknown>;
    const targetLabel = typeof r.target_label === 'string' && r.target_label ? r.target_label : undefined;
    const details = typeof r.details === 'string' && r.details ? r.details : undefined;
    return {
      id: String(r.id || ''),
      at: String(r.created_at || ''),
      actorEmail: String(r.actor_email || 'admin'),
      actorUid: String(r.actor_uid || ''),
      action: String(r.action || 'admin_action'),
      targetType: String(r.target_type || 'resource'),
      targetId: String(r.target_id || ''),
      ...(targetLabel ? { targetLabel } : {}),
      ...(details ? { details } : {}),
    };
  });

  const total = typeof count === 'number' ? count : entries.length;
  return {
    entries,
    total,
    page,
    pageSize,
    hasMore: from + entries.length < total,
  };
}

async function recordAdminAuditLog(
  supabase: SupabaseClient,
  user: DecodedIdToken | undefined,
  entry: {
    action: string;
    targetType: string;
    targetId: string;
    targetLabel?: string;
    details?: string;
  }
): Promise<void> {
  try {
    await ensureAdminAuditLogMigrated(supabase);
    const nowIso = new Date().toISOString();
    const row = {
      id: `aud-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      created_at: nowIso,
      actor_email: String(user?.email || (user ? 'admin' : 'system')).slice(0, 120),
      actor_uid: String(user?.uid || 'system').slice(0, 80),
      action: String(entry.action || 'admin_action').slice(0, 60),
      target_type: String(entry.targetType || 'resource').slice(0, 40),
      target_id: String(entry.targetId || '').slice(0, 120),
      target_label: entry.targetLabel ? String(entry.targetLabel).slice(0, 120) : '',
      details: entry.details ? String(entry.details).slice(0, 240) : '',
    };
    const { error } = await supabase.from('admin_audit_logs').insert(row);
    if (error) {
      console.warn('[Admin Audit Log write warning]:', error.message);
    }
  } catch (err) {
    console.warn('[Admin Audit Log write warning]:', err instanceof Error ? err.message : err);
  }
}

export function createSupabaseApiRouter(): MicroRouter {
  const router = createMicroRouter();

  // --- Health / config check ---
  router.get('/health', (_req, res) => {
    const configured = Boolean(
      process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    );
    res.json({ ok: configured });
  });

  router.get('/features', (_req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    res.json({
      loyaltyModuleEnabled: isLoyaltyModuleEnabled(),
      stampCardsEnabled: isStampCardsEnabled(),
    });
  });

  // --- Resolve short Google Maps share links (maps.app.goo.gl, goo.gl/maps, g.page, share.google) to exact lat/lng ---
  router.get('/resolve-maps-link', async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    const rawUrl = String(req.query?.url || '').trim();
    if (!rawUrl || rawUrl.length > 600) {
      return res.status(400).json({ ok: false, error: 'Missing or invalid Google Maps URL.' });
    }

    const isAllowedGoogleMapsHost = (urlObj: URL): boolean => {
      if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') return false;
      const host = urlObj.hostname.toLowerCase();
      if (host === 'maps.app.goo.gl' || host === 'g.page' || host === 'share.google') return true;
      if (host === 'goo.gl' && urlObj.pathname.toLowerCase().startsWith('/maps')) return true;
      if (/^maps\.google\.[a-z.]{2,6}$/.test(host)) return true;
      if (/^(?:www\.)?google\.[a-z.]{2,6}$/.test(host)) {
        return (
          urlObj.pathname.toLowerCase().startsWith('/maps') ||
          urlObj.pathname.toLowerCase().startsWith('/search') ||
          urlObj.pathname === '/'
        );
      }
      return false;
    };

    const parseCoordsFromUrl = (target: string): { lat: number; lng: number } | null => {
      const patterns = [
        /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
        /[?&](?:q|ll|query)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i,
        /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
      ];
      for (const re of patterns) {
        const m = target.match(re);
        if (m) {
          const lat = Number(m[1]);
          const lng = Number(m[2]);
          if (
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            lat >= -90 &&
            lat <= 90 &&
            lng >= -180 &&
            lng <= 180
          ) {
            return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
          }
        }
      }
      // Fallback: DMS format like 17°23'55.2"N+78°35'27.3"E
      const decoded = decodeURIComponent(target);
      const dms = decoded.match(
        /(\d{1,2})°(\d{1,2})'(\d{1,2}(?:\.\d+)?)"([NS])[\s+]+(\d{1,3})°(\d{1,2})'(\d{1,2}(?:\.\d+)?)"([EW])/i
      );
      if (dms) {
        const latAbs = Number(dms[1]) + Number(dms[2]) / 60 + Number(dms[3]) / 3600;
        const lngAbs = Number(dms[5]) + Number(dms[6]) / 60 + Number(dms[7]) / 3600;
        const lat = dms[4].toUpperCase() === 'S' ? -latAbs : latAbs;
        const lng = dms[8].toUpperCase() === 'W' ? -lngAbs : lngAbs;
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        }
      }
      return null;
    };

    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid URL format.' });
    }

    if (!isAllowedGoogleMapsHost(currentUrl)) {
      return res.status(400).json({ ok: false, error: 'Only Google Maps links are supported.' });
    }

    const direct = parseCoordsFromUrl(currentUrl.toString());
    if (direct) {
      return res.json({ ok: true, ...direct, resolvedUrl: currentUrl.toString() });
    }

    try {
      let urlToFollow = currentUrl;
      for (let hop = 0; hop < 5; hop++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const resp = await fetch(urlToFollow.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; FindMyBitesMapsResolver/1.0)',
              Accept: 'text/html,application/xhtml+xml',
            },
          });
          clearTimeout(timer);

          const loc = resp.headers.get('location');
          if (loc && resp.status >= 300 && resp.status < 400) {
            const nextUrl = new URL(loc, urlToFollow);
            const coords = parseCoordsFromUrl(nextUrl.toString());
            if (coords) {
              return res.json({ ok: true, ...coords, resolvedUrl: nextUrl.toString() });
            }
            if (!isAllowedGoogleMapsHost(nextUrl)) {
              break;
            }
            urlToFollow = nextUrl;
            continue;
          }

          // Some Google pages include coordinates inside meta/canonical or body links
          const finalCoords = parseCoordsFromUrl(resp.url || urlToFollow.toString());
          if (finalCoords) {
            return res.json({
              ok: true,
              ...finalCoords,
              resolvedUrl: resp.url || urlToFollow.toString(),
            });
          }
          break;
        } finally {
          clearTimeout(timer);
        }
      }
      return res.json({
        ok: false,
        resolvedUrl: urlToFollow.toString(),
        error: 'Could not extract coordinates from this Google Maps link.',
      });
    } catch {
      return res.status(502).json({ ok: false, error: 'Failed to resolve Google Maps link.' });
    }
  });

  // --- AUTH STATUS (server-verified Firebase token -> admin capability flag) ---
  router.get('/auth/me', async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    const rawHeader = req.headers.authorization;
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!header || !header.startsWith('Bearer ')) {
      return res.json({ authenticated: false, isAdmin: false });
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      return res.json({ authenticated: false, isAdmin: false });
    }
    try {
      const decoded = await verifyFirebaseIdToken(token);
      if (!isAuthenticatedAccount(decoded)) {
        return res.json({ authenticated: false, isAdmin: false });
      }
      return res.json({
        authenticated: true,
        isAdmin: isRootAdmin(decoded),
        uid: decoded.uid,
      });
    } catch {
      return res.status(401).json({
        authenticated: false,
        isAdmin: false,
        error: 'Invalid or expired session.',
      });
    }
  });

  // --- ADMIN AUDIT LOG (strictly admin-only, backed by public.admin_audit_logs with pagination) ---
  router.get('/admin/audit-log', requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const page = Number(req.query?.page) || 1;
      const pageSize = Number(req.query?.pageSize) || 20;
      const result = await readAdminAuditLog(supabase, page, pageSize);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to load admin audit log.');
    }
  });

  // --- VENDORS ---
  router.get('/vendors', async (req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();

      // Optional caller auth so store owners and admins still receive their whatsappNumber
      let callerUid = '';
      let callerIsAdmin = false;
      try {
        const rawHeader = req.headers.authorization;
        const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
        if (header && header.startsWith('Bearer ')) {
          const decoded = await verifyFirebaseIdToken(header.slice('Bearer '.length).trim());
          callerUid = decoded.uid || '';
          callerIsAdmin = isRootAdmin(decoded);
        }
      } catch {
        callerUid = '';
        callerIsAdmin = false;
      }

      const [{ data, error }, { data: leadSettingsRow }] = await Promise.all([
        supabase
          .from('vendors')
          .select('*')
          .eq('status', 'active')
          .order('updated_at', { ascending: false })
          .limit(250),
        supabase
          .from('site_settings')
          .select('promo_enabled')
          .eq('id', 'lead_controls')
          .maybeSingle(),
      ]);
      if (error) throw new Error(error.message);

      if (!claimedTokenRotationAttempted) {
        claimedTokenRotationAttempted = true;
        void rotateExposedClaimedByTokens(supabase);
      }

      const leadModeMasterEnabled = leadSettingsRow ? Boolean(leadSettingsRow.promo_enabled) : true;
      const vendors = (data || [])
        .map((raw) => {
          const r = raw as Record<string, unknown>;
          const isOwner = Boolean(callerUid && String(r.owner_id || '') === callerUid);
          const mapped = rowToVendor(r, {
            includeUnconfirmedProducts: callerIsAdmin || isOwner,
          });
          return { r, mapped, isOwner };
        })
        .filter(({ mapped }) => callerIsAdmin || !isJunkOrTestVendor(mapped as never))
        .map(({ mapped, isOwner }) => {
          const storeLeadModeOn =
            leadModeMasterEnabled && mapped.orderingConfig?.leadModeEnabled !== false;
          return toPublicVendorResponse(mapped as unknown as Record<string, unknown>, {
            redactContactForLeadMode: storeLeadModeOn && !callerIsAdmin && !isOwner,
          });
        });
      res.json({ vendors });
    } catch (err) {
      handleApiError(res, err, 'Failed to load vendors.');
    }
  });

  router.get('/vendors/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const admin = isRootAdmin(req.user);
      const query = supabase.from('vendors').select('*');
      const scoped = admin
        ? query.order('updated_at', { ascending: false }).limit(500)
        : query.eq('owner_id', req.user!.uid).order('updated_at', { ascending: false });
      const { data, error } = await scoped;
      if (error) throw new Error(error.message);
      res.json({
        vendors: (data || []).map((r) =>
          rowToVendor(r as Record<string, unknown>, {
            includeLegalConsent: true,
            includeOwnerId: true,
            includeAdminMeta: admin,
          })
        ),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load your storefronts.');
    }
  });

  // One-time updated Terms acceptance for existing vendors (stores timestamp & version in __fmb_legal_consent__)
  router.post('/vendors/mine/accept-lead-terms', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const clientIp = extractClientIp(req.headers, req.ip);
      const rateCheck = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('vendor-accept-lead-terms', `${user.uid}:${clientIp}`),
        3600,
        20
      );
      if (!rateCheck.allowed) {
        return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      }

      const { data: rows, error } = await supabase
        .from('vendors')
        .select('*')
        .eq('owner_id', user.uid)
        .limit(100);
      if (error) throw new Error(error.message);

      const nowIso = new Date().toISOString();
      let updatedCount = 0;
      const updatedVendors: ReturnType<typeof rowToVendor>[] = [];

      for (const rawRow of (rows || []) as Array<Record<string, unknown>>) {
        const vendorId = String(rawRow.id || '');
        if (!vendorId) continue;
        const extracted = extractGbpAndCustomLinks(rawRow.custom_links);
        const existingConsent = extracted.legalConsent;

        if (
          existingConsent?.leadTermsAcceptedAt &&
          existingConsent.leadTermsVersion === LEGAL_CONSENT_VERSION
        ) {
          updatedVendors.push(rowToVendor(rawRow, { includeLegalConsent: true }));
          continue;
        }

        const nextConsent: StoredLegalConsent = {
          acceptedAt: existingConsent?.acceptedAt || nowIso,
          acceptedByUid: existingConsent?.acceptedByUid || user.uid,
          termsVersion: LEGAL_CONSENT_VERSION,
          privacyVersion: existingConsent?.privacyVersion || LEGAL_CONSENT_VERSION,
          leadTermsAcceptedAt: nowIso,
          leadTermsVersion: LEGAL_CONSENT_VERSION,
        };

        const primaryCategory =
          typeof rawRow.category === 'string' ? rawRow.category : 'Bakers & Cakes';
        const isPaid = rawRow.plan_tier === 'business' || rawRow.plan_tier === 'pro';
        const nextCustomLinks = buildStoredCustomLinks(
          rawRow.custom_links,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          primaryCategory,
          true,
          isPaid,
          nextConsent
        );

        const { data: savedRow, error: updErr } = await supabase
          .from('vendors')
          .update({
            custom_links: nextCustomLinks,
            updated_at: nowIso,
          })
          .eq('id', vendorId)
          .eq('owner_id', user.uid)
          .select('*')
          .maybeSingle();

        if (updErr) throw new Error(updErr.message);
        updatedCount += 1;
        updatedVendors.push(
          rowToVendor((savedRow || { ...rawRow, custom_links: nextCustomLinks }) as Record<string, unknown>, {
            includeLegalConsent: true,
          })
        );
      }

      if (updatedCount > 0) {
        await recordAdminAuditLog(supabase, user, {
          action: 'vendor_lead_terms_accepted',
          targetType: 'vendor',
          targetId: updatedVendors[0]?.id || user.uid,
          targetLabel: updatedVendors.map((v) => v.name).slice(0, 3).join(', '),
          details: `Accepted updated Terms for quote requests (version ${LEGAL_CONSENT_VERSION}) across ${updatedCount} storefront(s).`,
        });
      }

      res.json({
        ok: true,
        updatedCount,
        leadTermsAcceptedAt: nowIso,
        leadTermsVersion: LEGAL_CONSENT_VERSION,
        vendors: updatedVendors,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not record your acceptance of the updated Terms.');
    }
  });

  router.get('/vendors/admin', requireAdmin, async (_req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('vendors')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      res.json({
        vendors: (data || []).map((r) =>
          rowToVendor(r as Record<string, unknown>, {
            includeLegalConsent: true,
            includeOwnerId: true,
            includeAdminMeta: true,
          })
        ),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all storefronts.');
    }
  });

  // Admin Shop item moderation & featuring (audited, stored inside existing vendors.products JSON)
  router.patch(
    '/vendors/admin/:vendorId/products/:productId/shop',
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const supabase = getSupabase();
        const user = req.user!;
        const vendorId = sanitizeId(req.params.vendorId);
        const productId = sanitizeId(req.params.productId);
        const body = (req.body || {}) as Record<string, unknown>;

        const { data: existing, error: fetchErr } = await supabase
          .from('vendors')
          .select('id, name, products')
          .eq('id', vendorId)
          .maybeSingle();
        if (fetchErr) throw new Error(fetchErr.message);
        if (!existing) {
          return res.status(404).json({ error: 'Storefront not found.' });
        }

        const currentProducts = Array.isArray(existing.products)
          ? (existing.products as Array<Record<string, unknown>>)
          : [];
        const targetIdx = currentProducts.findIndex((p) => String(p?.id || '') === productId);
        if (targetIdx < 0) {
          return res.status(404).json({ error: 'Product not found on this storefront.' });
        }

        const target = { ...currentProducts[targetIdx] };
        const detailParts: string[] = [];

        if (typeof body.showInShop === 'boolean') {
          target.showInShop = body.showInShop;
          detailParts.push(`showInShop=${String(body.showInShop)}`);
        }
        if (isValidShopItemType(body.itemType)) {
          target.itemType = body.itemType;
          detailParts.push(`itemType=${body.itemType}`);
        }
        if (typeof body.adminHiddenFromShop === 'boolean') {
          if (body.adminHiddenFromShop) {
            const reason =
              typeof body.adminHiddenReason === 'string'
                ? stripHtmlAndControl(body.adminHiddenReason).slice(0, 200)
                : '';
            if (!reason) {
              return res
                .status(400)
                .json({ error: 'Please enter a short reason before hiding an item from the Shop.' });
            }
            target.adminHiddenFromShop = true;
            target.adminHiddenReason = reason;
            detailParts.push(`adminHidden=true (reason: ${reason})`);
          } else {
            delete target.adminHiddenFromShop;
            delete target.adminHiddenReason;
            detailParts.push('adminHidden=false');
          }
        }
        if (typeof body.adminFeaturedInShop === 'boolean') {
          if (body.adminFeaturedInShop) {
            target.adminFeaturedInShop = true;
            detailParts.push('featured=true');
          } else {
            delete target.adminFeaturedInShop;
            detailParts.push('featured=false');
          }
        }

        if (detailParts.length === 0) {
          return res.status(400).json({ error: 'No valid Shop fields provided.' });
        }

        const nextProducts = currentProducts.map((p, idx) => (idx === targetIdx ? target : p));
        const nowIso = new Date().toISOString();
        const { data: savedRow, error: updErr } = await supabase
          .from('vendors')
          .update({ products: nextProducts, updated_at: nowIso })
          .eq('id', vendorId)
          .select('*')
          .single();
        if (updErr) throw new Error(updErr.message);

        const prodName = typeof target.name === 'string' ? target.name : productId;
        await recordAdminAuditLog(supabase, user, {
          action: 'admin_shop_item_updated',
          targetType: 'vendor_product',
          targetId: `${vendorId}:${productId}`,
          targetLabel: `${String(existing.name || vendorId)} — ${prodName}`,
          details: detailParts.join(' · '),
        });

        res.json({
          vendor: rowToVendor(savedRow as Record<string, unknown>, { includeLegalConsent: true }),
        });
      } catch (err) {
        handleApiError(res, err, 'Failed to update Shop item settings.');
      }
    }
  );

  // Admin Shop bulk action: hide all menu items from Shop across all stores
  router.post(
    '/vendors/admin/shop/hide-all-menu-items',
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const supabase = getSupabase();
        const user = req.user!;
        const { data: rows, error } = await supabase
          .from('vendors')
          .select('id, name, category, custom_links, products')
          .limit(500);
        if (error) throw new Error(error.message);

        const nowIso = new Date().toISOString();
        let updatedVendorsCount = 0;
        let updatedItemsCount = 0;

        for (const rawRow of (rows || []) as Array<Record<string, unknown>>) {
          const vendorId = String(rawRow.id || '');
          if (!vendorId) continue;
          const products = Array.isArray(rawRow.products)
            ? (rawRow.products as Array<Record<string, unknown>>)
            : [];
          if (products.length === 0) continue;

          const extracted = extractGbpAndCustomLinks(rawRow.custom_links);
          const vendorMeta = {
            id: vendorId,
            category: typeof rawRow.category === 'string' ? rawRow.category : '',
            extraCategories: extracted.extraCategories,
          };

          let vendorChanged = false;
          const nextProducts = products.map((p) => {
            const inferred = inferProductItemType(vendorMeta, p);
            const isMenuCandidate =
              inferred === 'menu_item' ||
              isCateringOrLiveCounterVendor(vendorMeta) ||
              isPerGuestPriced(p);
            if (!isMenuCandidate) return p;

            const needsShowUpdate = p.showInShop !== false;
            const needsTypeUpdate = !isValidShopItemType(p.itemType) || p.itemType === 'product';
            if (!needsShowUpdate && !needsTypeUpdate) return p;

            vendorChanged = true;
            updatedItemsCount += 1;
            return {
              ...p,
              showInShop: false,
              itemType: p.itemType === 'package' ? 'package' : 'menu_item',
            };
          });

          if (vendorChanged) {
            const { error: updErr } = await supabase
              .from('vendors')
              .update({ products: nextProducts, updated_at: nowIso })
              .eq('id', vendorId);
            if (updErr) throw new Error(updErr.message);
            updatedVendorsCount += 1;
          }
        }

        await recordAdminAuditLog(supabase, user, {
          action: 'admin_shop_hide_menu_items',
          targetType: 'shop',
          targetId: 'all-menu-items',
          targetLabel: 'Bulk hide menu items from Shop',
          details: `Hidden ${updatedItemsCount} menu item(s) across ${updatedVendorsCount} store(s).`,
        });

        res.json({
          ok: true,
          updatedVendorsCount,
          updatedItemsCount,
        });
      } catch (err) {
        handleApiError(res, err, 'Failed to hide menu items from Shop.');
      }
    }
  );

  // Public "Claim Later" free storefront signup (no Google login required upfront;
  // always saved as pending_review + unclaimed + free plan, strictly rate-limited)
  router.post('/vendors/public-signup', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const vendor = (body.vendor && typeof body.vendor === 'object'
        ? body.vendor
        : body) as Record<string, unknown>;

      // Require explicit Terms, Privacy, Refund & Lead-Terms acceptance
      if (body.legalConsentAccepted !== true) {
        return res.status(400).json({
          error:
            'Please accept the Terms of Service, Privacy Policy & Refund Policy before submitting your store.',
        });
      }
      if (body.leadTermsAccepted !== true) {
        return res.status(400).json({
          error:
            'Please agree to the Vendor responsibilities for leads in the Terms before submitting your store.',
        });
      }

      assertCleanUserText(vendor.name, 'Business name');
      assertCleanUserText(vendor.tagline, 'Headline');
      assertCleanUserText(vendor.description, 'Description');
      assertCleanUserText(vendor.promoBanner, 'Promo banner');
      assertCleanUserText(vendor.christmasOffer, 'Seasonal offer');

      const rawName = stripHtmlAndControl(String(vendor.name || '')).trim();
      if (rawName.length < 2) {
        return res.status(400).json({
          error: 'Please enter your Business / Home Kitchen Name (at least 2 characters).',
        });
      }

      const rawCity = stripHtmlAndControl(String(vendor.city || 'Hyderabad')).trim();
      const rawArea = stripHtmlAndControl(String(vendor.area || '')).trim();
      if (rawCity.length < 2 || rawArea.length < 2) {
        return res.status(400).json({
          error: 'Please choose your Area / Locality from the dropdown (no GPS needed now).',
        });
      }

      const resolvedCountry = clampStr(vendor.country, 2, 60, 'India');
      const normalizedWhatsApp = validateAndNormalizePhone(vendor.whatsappNumber, resolvedCountry);

      if (!Array.isArray(vendor.products) || vendor.products.length === 0) {
        return res.status(400).json({
          error: 'Please add at least 1 cake or menu item with a price to submit your free listing.',
        });
      }
      if (vendor.products.length > FREE_PLAN_MAX_PRODUCTS) {
        return res.status(400).json({
          error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items to continue.`,
        });
      }

      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);

      // Strict per-IP and per-phone rate limits for unauthenticated Claim-Later submissions
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('vendor-public-signup-ip', clientIp),
        60 * 60,
        3
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many store submissions from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds,
        });
      }
      const phoneRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('vendor-public-signup-phone', normalizedWhatsApp),
        60 * 60,
        2
      );
      if (!phoneRl.allowed) {
        return res.status(429).json({
          error: `A listing was already submitted for this WhatsApp number recently. Please try again in ${Math.ceil(phoneRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: phoneRl.retryAfterSeconds,
        });
      }
      await enforceImageUploadRateLimit(
        supabase,
        `public-signup:${clientIp}`,
        clientIp,
        countInlineDataUrls(vendor)
      );

      const { data: postLeadCtrl } = await supabase
        .from('site_settings')
        .select('promo_enabled')
        .eq('id', 'lead_controls')
        .maybeSingle();
      const postLeadMasterOn = postLeadCtrl ? Boolean(postLeadCtrl.promo_enabled) : true;
      const postVendorOrderingCfg =
        vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
          ? (vendor.orderingConfig as Record<string, unknown>)
          : undefined;
      const postStoreLeadModeOn =
        postLeadMasterOn && postVendorOrderingCfg?.leadModeEnabled !== false;
      if (postStoreLeadModeOn) {
        const contactBlockErr = validateVendorLeadModeContactText(vendor);
        if (contactBlockErr) {
          return res.status(400).json({ error: contactBlockErr });
        }
      }

      // Check for duplicate WhatsApp number unless explicitly confirmed
      if (body.confirmDuplicatePhone !== true) {
        const suffix10 = normalizedWhatsApp.slice(-10);
        const { data: dupRows } = await supabase
          .from('vendors')
          .select('id, name, slug, whatsapp_number, status')
          .in('whatsapp_number', [normalizedWhatsApp, suffix10])
          .limit(1);
        const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
        if (dup) {
          return res.status(409).json({
            error: `A store named "${String(dup.name || 'Existing Store')}" is already registered with this WhatsApp number.`,
            code: 'DUPLICATE_PHONE',
            existingVendorName: String(dup.name || 'Existing Store'),
            existingVendorSlug: String(dup.slug || ''),
          });
        }
      }

      let vendorId = sanitizeId(
        `${sanitizeSlug(vendor.slug || rawName)}-${Date.now().toString().slice(-4)}`,
        'vendor'
      );
      const { data: existingIdRow } = await supabase
        .from('vendors')
        .select('id')
        .eq('id', vendorId)
        .maybeSingle();
      if (existingIdRow) {
        vendorId = sanitizeId(
          `${vendorId.slice(0, 96)}-${crypto.randomBytes(3).toString('hex')}`,
          'vendor'
        );
      }

      const slug = await ensureUniqueVendorSlug(supabase, vendor.slug || rawName);

      const rawImage =
        typeof vendor.image === 'string' && vendor.image.trim() !== '/src/assets/images/cat-bakers.png'
          ? vendor.image
          : DEFAULT_FALLBACK_IMAGE;
      const image =
        (await uploadDataUrlIfNeeded(supabase, rawImage, `vendors/${vendorId}/cover`)) ||
        DEFAULT_FALLBACK_IMAGE;
      const logo = vendor.logo
        ? await uploadDataUrlIfNeeded(supabase, vendor.logo, `vendors/${vendorId}/logo`)
        : null;
      const ownerPhoto =
        typeof vendor.ownerPhoto === 'string' && vendor.ownerPhoto.trim()
          ? await uploadDataUrlIfNeeded(supabase, vendor.ownerPhoto, `vendors/${vendorId}/owner`)
          : null;
      const ownerNameClean =
        typeof vendor.ownerName === 'string' && vendor.ownerName.trim()
          ? stripHtmlAndControl(vendor.ownerName).slice(0, 80)
          : undefined;
      const products = await normalizeProductsForStorage(
        supabase,
        vendorId,
        vendor.products,
        FREE_PLAN_MAX_PRODUCTS
      );
      if (products.length === 0) {
        return res.status(400).json({
          error: 'Please add at least 1 valid cake or menu item with a price.',
        });
      }

      const nowIso = new Date().toISOString();
      const legalConsentRecord: StoredLegalConsent = {
        acceptedAt: nowIso,
        acceptedByUid: 'unclaimed-signup',
        termsVersion: LEGAL_CONSENT_VERSION,
        privacyVersion: LEGAL_CONSENT_VERSION,
        leadTermsAcceptedAt: nowIso,
        leadTermsVersion: LEGAL_CONSENT_VERSION,
      };
      const resolvedCategory = clampStr(vendor.category, 2, 80, 'Bakers & Cakes');
      const resolvedCity = clampStr(rawCity, 2, 80, 'Hyderabad');
      const resolvedArea = clampStr(rawArea, 2, 100, resolvedCity);

      // GPS is optional: fall back cleanly to Hyderabad city-center coordinates if omitted/blank
      const rawLat =
        vendor.lat !== '' && vendor.lat !== null && vendor.lat !== undefined
          ? Number(vendor.lat)
          : NaN;
      const rawLng =
        vendor.lng !== '' && vendor.lng !== null && vendor.lng !== undefined
          ? Number(vendor.lng)
          : NaN;
      const resolvedLat =
        Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 && rawLat !== 0
          ? rawLat
          : 17.385;
      const resolvedLng =
        Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 && rawLng !== 0
          ? rawLng
          : 78.4867;

      const row = {
        id: vendorId,
        owner_id: 'unclaimed-signup',
        slug,
        name: clampStr(rawName, 2, 100, 'My Vendor Studio'),
        marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
        category: resolvedCategory,
        country: resolvedCountry,
        state: clampStr(vendor.state, 1, 80, 'Telangana'),
        city: resolvedCity,
        area: resolvedArea,
        lat: resolvedLat,
        lng: resolvedLng,
        whatsapp_number: normalizedWhatsApp,
        plan_tier: 'free',
        monthly_auto_pay: false,
        price_tier:
          vendor.priceTier === '$' ||
          vendor.priceTier === '$$' ||
          vendor.priceTier === '$$$' ||
          vendor.priceTier === '$$$$'
            ? vendor.priceTier
            : '$$',
        starting_price_usd: Math.max(0, Math.min(100000, Number(vendor.startingPriceUsd) || 0)),
        rating: 0,
        review_count: 0,
        response_time: clampStr(
          vendor.responseTime || 'Replies within 30 mins on WhatsApp',
          2,
          80,
          'Replies within 30 mins on WhatsApp'
        ),
        verified: false,
        status: 'pending_review',
        tagline: clampStr(vendor.tagline, 0, 200, ''),
        description: clampStr(vendor.description || vendor.tagline, 0, 1500, ''),
        promo_banner: null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer:
          typeof vendor.christmasOffer === 'string' && vendor.christmasOffer.trim()
            ? stripHtmlAndControl(vendor.christmasOffer).slice(0, 160) || null
            : null,
        service_areas: Array.isArray(vendor.serviceAreas)
          ? vendor.serviceAreas
              .map((s) => stripHtmlAndControl(String(s)).slice(0, 100))
              .filter(Boolean)
              .slice(0, 25)
          : [resolvedArea, resolvedCity],
        all_states_coverage: false,
        service_states: [],
        specialties: Array.isArray(vendor.specialties)
          ? vendor.specialties
              .map((s) => stripHtmlAndControl(String(s)).slice(0, 100))
              .filter(Boolean)
              .slice(0, 10)
          : [resolvedCategory],
        image,
        logo,
        gallery: [],
        products,
        custom_builder_enabled: false,
        custom_builder_mode: null,
        custom_builder_min_qty: null,
        custom_builder_packaging_usd: null,
        bio_handle: sanitizeBioHandle(vendor.bioHandle),
        bio_theme: null,
        instagram_handle:
          typeof vendor.instagramHandle === 'string' && vendor.instagramHandle.trim()
            ? stripHtmlAndControl(vendor.instagramHandle).slice(0, 80)
            : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
            ? { leadModeEnabled: true, ...(vendor.orderingConfig as Record<string, unknown>) }
            : { enabled: true, leadModeEnabled: true },
          vendor.extraCategories,
          resolvedCategory,
          false,
          false,
          legalConsentRecord,
          false,
          sanitizeUtmAttribution(
            (vendor as Record<string, unknown>).utmAttribution ?? req.body?.utmAttribution
          ),
          ownerNameClean || ownerPhoto
            ? { name: ownerNameClean ?? null, photo: ownerPhoto ?? null }
            : undefined
        ),
        claim_status: 'pending',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const savedUtm = sanitizeUtmAttribution(
        (vendor as Record<string, unknown>).utmAttribution ?? req.body?.utmAttribution
      );
      const rowWithUtm: Record<string, unknown> = {
        ...row,
        ...(savedUtm
          ? {
              utm_source: savedUtm.utm_source ?? null,
              utm_medium: savedUtm.utm_medium ?? null,
              utm_campaign: savedUtm.utm_campaign ?? null,
              utm_content: savedUtm.utm_content ?? null,
            }
          : {}),
      };

      let inserted = await supabase.from('vendors').insert(rowWithUtm).select('*').single();
      if (
        inserted.error &&
        savedUtm &&
        /utm_source|utm_medium|utm_campaign|utm_content|column/i.test(inserted.error.message || '')
      ) {
        inserted = await supabase.from('vendors').insert(row).select('*').single();
      }
      const { data, error } = inserted;
      if (error) throw new Error(error.message);

      const utmLogPart = savedUtm
        ? ` · utm=${[savedUtm.utm_source, savedUtm.utm_medium, savedUtm.utm_campaign].filter(Boolean).join('/')}`
        : '';

      await recordAdminAuditLog(supabase, undefined, {
        action: 'vendor_public_claim_later_signup',
        targetType: 'vendor',
        targetId: vendorId,
        targetLabel: row.name,
        details: `claimLater=true · status=pending_review · area=${resolvedArea} · city=${resolvedCity} · category=${resolvedCategory} · products=${products.length} · terms=${LEGAL_CONSENT_VERSION}${utmLogPart}`,
      });

      const storefrontUrl = `https://www.findmybites.com/v/${encodeURIComponent(String(row.slug || vendorId))}`;
      const utmSummary = savedUtm
        ? [savedUtm.utm_source, savedUtm.utm_medium, savedUtm.utm_campaign, savedUtm.utm_content]
            .filter(Boolean)
            .join(' / ')
        : 'Direct / Meta Ad';

      void sendAdminAlert({
        kind: 'new_vendor_listing',
        title: `New Claim-Later Listing: ${row.name}`,
        lines: [
          `Area / City: ${resolvedArea}, ${resolvedCity} (GPS optional)`,
          `Category: ${resolvedCategory}`,
          `WhatsApp: ${row.whatsapp_number}`,
          `Products added: ${products.length} · Status: pending_review (Claim Later)`,
          `UTM Attribution: ${utmSummary}`,
          `Storefront: ${storefrontUrl}`,
        ],
        url: 'https://www.findmybites.com/?admin=approvals',
      });

      void notifyWhatsAppTrigger(supabase, 'admin_new_listing', {
        params: [row.name, `${resolvedArea}, ${resolvedCity}`, resolvedCategory, 'pending_review (claim later)'],
        optedIn: true,
      });

      res.status(201).json({
        vendor: rowToVendor(data as Record<string, unknown>),
        claimLater: true,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to submit free listing.');
    }
  });

  router.post('/vendors', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const clientIp = extractClientIp(req.headers, req.ip);
      const body = (req.body || {}) as Record<string, unknown>;
      const vendor = (body.vendor && typeof body.vendor === 'object'
        ? body.vendor
        : body) as Record<string, unknown>;

      // Rate-limit store creation and inline image uploads for non-admin accounts
      if (!admin) {
        const userRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey('vendor-create-user', user.uid),
          60 * 60,
          5
        );
        if (!userRl.allowed) {
          return res.status(429).json({
            error: `Store creation limit reached (5/hour). Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: userRl.retryAfterSeconds,
          });
        }
        const ipRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey('vendor-create-ip', clientIp),
          60 * 60,
          10
        );
        if (!ipRl.allowed) {
          return res.status(429).json({
            error: `Too many store signups from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: ipRl.retryAfterSeconds,
          });
        }
        await enforceImageUploadRateLimit(
          supabase,
          user.uid,
          clientIp,
          countInlineDataUrls(vendor)
        );
      }

      // Require explicit Terms, Privacy, Refund & Lead-Terms acceptance for self-signup
      if (!admin && body.legalConsentAccepted !== true) {
        return res.status(400).json({
          error: 'Please accept the Terms of Service, Privacy Policy & Refund Policy before creating your store.',
        });
      }
      if (!admin && body.leadTermsAccepted !== true) {
        return res.status(400).json({
          error: 'Please agree to the Vendor responsibilities for leads in the Terms before creating your store.',
        });
      }

      assertCleanUserText(vendor.name, 'Business name');
      assertCleanUserText(vendor.tagline, 'Headline');
      assertCleanUserText(vendor.description, 'Description');
      assertCleanUserText(vendor.promoBanner, 'Promo banner');
      assertCleanUserText(vendor.christmasOffer, 'Seasonal offer');

      const { data: postLeadCtrl } = await supabase
        .from('site_settings')
        .select('promo_enabled')
        .eq('id', 'lead_controls')
        .maybeSingle();
      const postLeadMasterOn = postLeadCtrl ? Boolean(postLeadCtrl.promo_enabled) : true;
      const postVendorOrderingCfg =
        vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
          ? (vendor.orderingConfig as Record<string, unknown>)
          : undefined;
      const postStoreLeadModeOn =
        postLeadMasterOn && postVendorOrderingCfg?.leadModeEnabled !== false;
      if (postStoreLeadModeOn) {
        const contactBlockErr = validateVendorLeadModeContactText(vendor);
        if (contactBlockErr) {
          return res.status(400).json({ error: contactBlockErr });
        }
      }

      const resolvedCountry = clampStr(vendor.country, 2, 60, 'India');
      const normalizedWhatsApp = validateAndNormalizePhone(vendor.whatsappNumber, resolvedCountry);

      // Check for duplicate WhatsApp number unless explicitly confirmed by the user
      if (!admin && body.confirmDuplicatePhone !== true) {
        const suffix10 = normalizedWhatsApp.slice(-10);
        const { data: dupRows } = await supabase
          .from('vendors')
          .select('id, name, slug, whatsapp_number, status')
          .or(`whatsapp_number.eq.${normalizedWhatsApp},whatsapp_number.eq.${suffix10}`)
          .limit(1);
        const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
        if (dup) {
          return res.status(409).json({
            error: `A store named "${String(dup.name || 'Existing Store')}" is already registered with this WhatsApp number.`,
            code: 'DUPLICATE_PHONE',
            existingVendorName: String(dup.name || 'Existing Store'),
            existingVendorSlug: String(dup.slug || ''),
          });
        }
      }

      // Server-side enforcement of Require Admin Approval setting (never trust client initialStatus)
      let resolvedStatus: 'active' | 'pending_review' = 'active';
      if (!admin) {
        const { data: settingsRow } = await supabase
          .from('site_settings')
          .select('require_vendor_approval')
          .eq('id', 'global')
          .maybeSingle();
        if (settingsRow?.require_vendor_approval === true) {
          resolvedStatus = 'pending_review';
        }
      }

      const resolvedPlanTier =
        admin && (vendor.planTier === 'pro' || vendor.planTier === 'business')
          ? vendor.planTier
          : 'free';
      const isPaidStore = resolvedPlanTier === 'business' || resolvedPlanTier === 'pro';

      if (!admin && !isPaidStore && Array.isArray(vendor.products) && vendor.products.length > FREE_PLAN_MAX_PRODUCTS) {
        return res.status(400).json({
          error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items or upgrade to the Business Plan for unlimited products.`,
        });
      }

      let vendorId = sanitizeId(
        vendor.id || `${sanitizeSlug(vendor.slug || vendor.name)}-${Date.now().toString().slice(-4)}`,
        'vendor'
      );
      // Prevent overwriting an existing storefront (ownership protection)
      const { data: existingIdRow } = await supabase
        .from('vendors')
        .select('id')
        .eq('id', vendorId)
        .maybeSingle();
      if (existingIdRow) {
        vendorId = sanitizeId(`${vendorId.slice(0, 96)}-${crypto.randomBytes(3).toString('hex')}`, 'vendor');
      }

      const slug = await ensureUniqueVendorSlug(supabase, vendor.slug || vendor.name);

      const rawImage =
        typeof vendor.image === 'string' && vendor.image.trim() !== '/src/assets/images/cat-bakers.png'
          ? vendor.image
          : DEFAULT_FALLBACK_IMAGE;
      const image =
        (await uploadDataUrlIfNeeded(supabase, rawImage, `vendors/${vendorId}/cover`)) ||
        DEFAULT_FALLBACK_IMAGE;
      const logo = vendor.logo
        ? await uploadDataUrlIfNeeded(supabase, vendor.logo, `vendors/${vendorId}/logo`)
        : null;
      const ownerPhoto =
        typeof vendor.ownerPhoto === 'string' && vendor.ownerPhoto.trim()
          ? await uploadDataUrlIfNeeded(supabase, vendor.ownerPhoto, `vendors/${vendorId}/owner`)
          : null;
      const ownerNameClean =
        typeof vendor.ownerName === 'string' && vendor.ownerName.trim()
          ? stripHtmlAndControl(vendor.ownerName).slice(0, 80)
          : undefined;
      const gallery = Array.isArray(vendor.gallery)
        ? (
            await Promise.all(
              vendor.gallery
                .slice(0, 6)
                .map((g) => uploadDataUrlIfNeeded(supabase, g, `vendors/${vendorId}/gallery`))
            )
          ).filter(Boolean)
        : [];
      const products = await normalizeProductsForStorage(
        supabase,
        vendorId,
        vendor.products,
        admin || isPaidStore ? 300 : FREE_PLAN_MAX_PRODUCTS
      );

      const nowIso = new Date().toISOString();
      const legalConsentRecord: StoredLegalConsent | undefined =
        body.legalConsentAccepted === true || body.leadTermsAccepted === true
          ? {
              acceptedAt: nowIso,
              acceptedByUid: user.uid,
              termsVersion: LEGAL_CONSENT_VERSION,
              privacyVersion: LEGAL_CONSENT_VERSION,
              ...(body.leadTermsAccepted === true
                ? {
                    leadTermsAcceptedAt: nowIso,
                    leadTermsVersion: LEGAL_CONSENT_VERSION,
                  }
                : {}),
            }
          : undefined;
      const resolvedCategory = clampStr(vendor.category, 2, 80, 'Bakers & Cakes');
      const resolvedCity = clampStr(vendor.city, 2, 80, 'Hyderabad');
      const row = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name: clampStr(vendor.name, 2, 100, 'My Vendor Studio'),
        marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
        category: resolvedCategory,
        country: resolvedCountry,
        state: clampStr(vendor.state, 1, 80, 'Telangana'),
        city: resolvedCity,
        area: clampStr(vendor.area || resolvedCity, 1, 100, resolvedCity),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: normalizedWhatsApp,
        // Non-admin storefronts start on Free until Razorpay subscription payment is verified;
        // admin-granted plans do not activate Razorpay AutoPay
        plan_tier: resolvedPlanTier,
        monthly_auto_pay: false,
        price_tier:
          vendor.priceTier === '$' ||
          vendor.priceTier === '$$' ||
          vendor.priceTier === '$$$' ||
          vendor.priceTier === '$$$$'
            ? vendor.priceTier
            : '$$',
        starting_price_usd: Math.max(0, Math.min(100000, Number(vendor.startingPriceUsd) || 0)),
        rating: 0,
        review_count: 0,
        response_time: clampStr(
          vendor.responseTime || 'Replies within 15 mins on WhatsApp',
          2,
          80,
          'Replies within 15 mins on WhatsApp'
        ),
        verified: admin ? Boolean(vendor.verified) : false,
        status: resolvedStatus,
        tagline: clampStr(vendor.tagline, 0, 200, ''),
        description: clampStr(vendor.description || vendor.tagline, 0, 1500, ''),
        promo_banner:
          typeof vendor.promoBanner === 'string' && vendor.promoBanner.trim()
            ? stripHtmlAndControl(vendor.promoBanner).slice(0, 140) || null
            : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer:
          typeof vendor.christmasOffer === 'string' && vendor.christmasOffer.trim()
            ? stripHtmlAndControl(vendor.christmasOffer).slice(0, 160) || null
            : null,
        service_areas: Array.isArray(vendor.serviceAreas)
          ? vendor.serviceAreas.map((s) => stripHtmlAndControl(String(s)).slice(0, 100)).filter(Boolean).slice(0, 25)
          : [resolvedCity],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates)
          ? vendor.serviceStates.map((s) => stripHtmlAndControl(String(s)).slice(0, 80)).filter(Boolean).slice(0, 40)
          : [],
        specialties: Array.isArray(vendor.specialties)
          ? vendor.specialties.map((s) => stripHtmlAndControl(String(s)).slice(0, 100)).filter(Boolean).slice(0, 10)
          : [resolvedCategory],
        image,
        logo,
        gallery,
        products,
        custom_builder_enabled: admin && isPaidStore && Boolean(vendor.customBuilderEnabled),
        custom_builder_mode:
          vendor.customBuilderMode === 'snackbox' ||
          vendor.customBuilderMode === 'mealbox' ||
          vendor.customBuilderMode === 'catering'
            ? vendor.customBuilderMode
            : null,
        custom_builder_min_qty:
          vendor.customBuilderMinQty !== undefined
            ? Math.max(1, Math.min(5000, Math.round(Number(vendor.customBuilderMinQty) || 10)))
            : null,
        custom_builder_packaging_usd:
          vendor.customBuilderPackagingUsd !== undefined
            ? Math.max(0, Math.min(500, Number(vendor.customBuilderPackagingUsd) || 0))
            : null,
        bio_handle: sanitizeBioHandle(vendor.bioHandle),
        bio_theme:
          vendor.bioTheme === 'saffron' ||
          vendor.bioTheme === 'midnight' ||
          vendor.bioTheme === 'party' ||
          vendor.bioTheme === 'cream'
            ? vendor.bioTheme
            : null,
        instagram_handle:
          typeof vendor.instagramHandle === 'string' && vendor.instagramHandle.trim()
            ? stripHtmlAndControl(vendor.instagramHandle).slice(0, 80)
            : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
            ? { leadModeEnabled: true, ...(vendor.orderingConfig as Record<string, unknown>) }
            : { enabled: true, leadModeEnabled: true },
          vendor.extraCategories,
          resolvedCategory,
          admin,
          admin || isPaidStore,
          legalConsentRecord,
          false,
          sanitizeUtmAttribution(
            (vendor as Record<string, unknown>).utmAttribution ?? req.body?.utmAttribution
          ),
          ownerNameClean || ownerPhoto
            ? { name: ownerNameClean ?? null, photo: ownerPhoto ?? null }
            : undefined
        ),
        claim_status: 'none',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const savedUtm = sanitizeUtmAttribution(
        (vendor as Record<string, unknown>).utmAttribution ?? req.body?.utmAttribution
      );
      const rowWithUtm: Record<string, unknown> = {
        ...row,
        ...(savedUtm
          ? {
              utm_source: savedUtm.utm_source ?? null,
              utm_medium: savedUtm.utm_medium ?? null,
              utm_campaign: savedUtm.utm_campaign ?? null,
              utm_content: savedUtm.utm_content ?? null,
            }
          : {}),
      };

      let inserted = await supabase.from('vendors').insert(rowWithUtm).select('*').single();
      if (
        inserted.error &&
        savedUtm &&
        /utm_source|utm_medium|utm_campaign|utm_content|column/i.test(inserted.error.message || '')
      ) {
        inserted = await supabase.from('vendors').insert(row).select('*').single();
      }
      const { data, error } = inserted;
      if (error) throw new Error(error.message);

      const utmLogPart = savedUtm
        ? ` · utm=${[savedUtm.utm_source, savedUtm.utm_medium, savedUtm.utm_campaign].filter(Boolean).join('/')}`
        : '';

      await recordAdminAuditLog(supabase, user, {
        action: admin ? 'vendor_created_by_admin' : 'vendor_signup',
        targetType: 'vendor',
        targetId: vendorId,
        targetLabel: row.name,
        details: `status=${resolvedStatus} · city=${resolvedCity} · category=${resolvedCategory} · products=${products.length}${legalConsentRecord ? ` · terms=${LEGAL_CONSENT_VERSION}` : ''}${utmLogPart}`,
      });

      if (!admin) {
        const storefrontUrl = `https://www.findmybites.com/v/${encodeURIComponent(String(row.slug || vendorId))}`;
        const utmSummary = savedUtm
          ? [savedUtm.utm_source, savedUtm.utm_medium, savedUtm.utm_campaign, savedUtm.utm_content]
              .filter(Boolean)
              .join(' / ')
          : 'Direct / organic';
        void sendAdminAlert({
          kind: 'new_vendor_listing',
          title: `New Vendor Listing: ${row.name}`,
          lines: [
            `Area / City: ${row.area}, ${resolvedCity}`,
            `Category: ${resolvedCategory}`,
            `WhatsApp: ${row.whatsapp_number}`,
            `Products added: ${products.length} · Status: ${resolvedStatus}`,
            `UTM Attribution: ${utmSummary}`,
            `Storefront: ${storefrontUrl}`,
          ],
          url: 'https://www.findmybites.com/?admin=approvals',
        });

        // WhatsApp Cloud API Trigger #1: Admin alert on new listing
        void notifyWhatsAppTrigger(supabase, 'admin_new_listing', {
          params: [row.name, `${row.area}, ${resolvedCity}`, resolvedCategory, resolvedStatus],
          optedIn: true,
        });

        // WhatsApp Cloud API Trigger #2: Vendor welcome on immediate publish (opt-in required)
        const vendorWaOptIn =
          req.body?.whatsappOptIn === true ||
          (vendor.orderingConfig &&
            typeof vendor.orderingConfig === 'object' &&
            (vendor.orderingConfig as Record<string, unknown>).whatsappNotificationsOptIn === true);
        if (resolvedStatus === 'active' && vendorWaOptIn) {
          void notifyWhatsAppTrigger(supabase, 'vendor_welcome', {
            to: String(row.whatsapp_number || ''),
            params: [row.name, storefrontUrl],
            optedIn: true,
          });
        }
      }

      res.status(201).json({
        vendor: rowToVendor(data as Record<string, unknown>, {
          includeLegalConsent: true,
          includeAdminMeta: admin,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create storefront.');
    }
  });

  router.patch('/vendors/:vendorId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId(req.params.vendorId);

      const { data: existing, error: fetchErr } = await supabase
        .from('vendors')
        .select('id, owner_id, status, plan_tier, category, country, whatsapp_number, custom_links, products')
        .eq('id', vendorId)
        .maybeSingle();

      if (fetchErr) throw new Error(fetchErr.message);
      if (!existing) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (!admin && existing.owner_id !== user.uid) {
        return res.status(403).json({ error: 'You do not have permission to edit this storefront.' });
      }

      const updates = (req.body || {}) as Record<string, unknown>;
      if (!admin) {
        const clientIp = extractClientIp(req.headers, req.ip);
        await enforceImageUploadRateLimit(
          supabase,
          user.uid,
          clientIp,
          countInlineDataUrls(updates)
        );
      }

      assertCleanUserText(updates.name, 'Business name');
      assertCleanUserText(updates.tagline, 'Headline');
      assertCleanUserText(updates.description, 'Description');
      assertCleanUserText(updates.promoBanner, 'Promo banner');
      assertCleanUserText(updates.christmasOffer, 'Seasonal offer');

      const { data: patchLeadCtrl } = await supabase
        .from('site_settings')
        .select('promo_enabled')
        .eq('id', 'lead_controls')
        .maybeSingle();
      const patchLeadMasterOn = patchLeadCtrl ? Boolean(patchLeadCtrl.promo_enabled) : true;
      const existingOrderingCheck = extractGbpAndCustomLinks(existing.custom_links).orderingConfig;
      const incomingOrderingCheck =
        updates.orderingConfig && typeof updates.orderingConfig === 'object'
          ? (updates.orderingConfig as Record<string, unknown>)
          : undefined;
      const effectiveStoreLeadFlag =
        incomingOrderingCheck && typeof incomingOrderingCheck.leadModeEnabled === 'boolean'
          ? incomingOrderingCheck.leadModeEnabled
          : existingOrderingCheck?.leadModeEnabled !== false;
      if (patchLeadMasterOn && effectiveStoreLeadFlag) {
        const contactBlockErr = validateVendorLeadModeContactText(updates);
        if (contactBlockErr) {
          return res.status(400).json({ error: contactBlockErr });
        }
      }

      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.name !== undefined) patch.name = clampStr(updates.name, 2, 100, 'Vendor');
      if (updates.category !== undefined) {
        patch.category = clampStr(updates.category, 2, 80, 'Bakers & Cakes');
      }
      if (updates.slug !== undefined) {
        patch.slug = await ensureUniqueVendorSlug(supabase, updates.slug, vendorId);
      }
      if (updates.tagline !== undefined) patch.tagline = clampStr(updates.tagline, 1, 200, 'Local vendor');
      if (updates.description !== undefined)
        patch.description = clampStr(updates.description, 1, 1500, 'Local vendor');
      if (updates.promoBanner !== undefined)
        patch.promo_banner = stripHtmlAndControl(String(updates.promoBanner || '')).slice(0, 140) || null;
      if (updates.christmasSpecial !== undefined)
        patch.christmas_special = Boolean(updates.christmasSpecial);
      if (updates.christmasOffer !== undefined)
        patch.christmas_offer = stripHtmlAndControl(String(updates.christmasOffer || '')).slice(0, 160) || null;
      if (updates.bioHandle !== undefined) {
        const cleanHandle = String(updates.bioHandle || '')
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50);
        patch.bio_handle = cleanHandle.length >= 2 ? cleanHandle : null;
      }
      if (
        updates.bioTheme === 'saffron' ||
        updates.bioTheme === 'midnight' ||
        updates.bioTheme === 'party' ||
        updates.bioTheme === 'cream'
      ) {
        patch.bio_theme = updates.bioTheme;
      }
      if (updates.instagramHandle !== undefined)
        patch.instagram_handle = stripHtmlAndControl(String(updates.instagramHandle || '')).slice(0, 80) || null;
      let phoneChangedByNonAdmin = false;
      if (updates.whatsappNumber !== undefined) {
        const nextWhatsApp = validateAndNormalizePhone(
          updates.whatsappNumber,
          (typeof updates.country === 'string' && updates.country.trim()) || existing.country || 'India'
        );
        const prevWhatsAppDigits = sanitizeDigits(existing.whatsapp_number);
        const phoneActuallyChanged =
          nextWhatsApp !== prevWhatsAppDigits &&
          nextWhatsApp.slice(-10) !== prevWhatsAppDigits.slice(-10);

        if (phoneActuallyChanged) {
          if (!(admin && updates.confirmDuplicatePhone === true)) {
            const suffix10 = nextWhatsApp.slice(-10);
            const { data: dupRows } = await supabase
              .from('vendors')
              .select('id, name, slug, whatsapp_number, status')
              .neq('id', vendorId)
              .or(`whatsapp_number.eq.${nextWhatsApp},whatsapp_number.eq.${suffix10}`)
              .limit(1);
            const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
            if (dup) {
              return res.status(409).json({
                error: `A store named "${String(dup.name || 'Existing Store')}" is already registered with this WhatsApp number.`,
                code: 'DUPLICATE_PHONE',
                existingVendorName: String(dup.name || 'Existing Store'),
                existingVendorSlug: String(dup.slug || ''),
              });
            }
          }
          if (!admin) {
            phoneChangedByNonAdmin = true;
          }
        }
        patch.whatsapp_number = nextWhatsApp;
      }
      if (
        admin &&
        (updates.planTier === 'free' || updates.planTier === 'pro' || updates.planTier === 'business')
      ) {
        // Non-admin PATCH must never modify plan_tier; upgrades/downgrades happen only via Razorpay subscriptions/webhooks or admins.
        // Admin-granted plans (and downgrades) always have monthly_auto_pay = false because Razorpay AutoPay is not active for admin grants.
        patch.plan_tier = updates.planTier;
        if (updates.planTier !== existing.plan_tier || updates.planTier === 'free') {
          patch.monthly_auto_pay = false;
        }
      }
      const effectivePlanTier =
        (typeof patch.plan_tier === 'string' ? patch.plan_tier : existing.plan_tier) || 'free';
      const effectiveIsPaid = effectivePlanTier === 'business' || effectivePlanTier === 'pro';

      const hasShopVisibilityUpdate = isValidVendorShopVisibility(updates.shopVisibility);
      const hasOwnerProfileUpdate =
        updates.ownerName !== undefined || updates.ownerPhoto !== undefined;
      if (
        Array.isArray(updates.customLinks) ||
        updates.googleMapsUrl !== undefined ||
        updates.googleReviewUrl !== undefined ||
        updates.orderingConfig !== undefined ||
        hasShopVisibilityUpdate ||
        updates.extraCategories !== undefined ||
        updates.category !== undefined ||
        hasOwnerProfileUpdate ||
        phoneChangedByNonAdmin
      ) {
        const resolvedPrimaryCategory = String(
          patch.category || existing.category || 'Bakers & Cakes'
        );
        const existingOrderingForMerge =
          extractGbpAndCustomLinks(existing.custom_links).orderingConfig;
        const mergedOrderingConfig =
          updates.orderingConfig !== undefined
            ? {
                ...(updates.orderingConfig as Record<string, unknown>),
                ...(hasShopVisibilityUpdate ? { shopVisibility: updates.shopVisibility } : {}),
              }
            : hasShopVisibilityUpdate
              ? {
                  ...(existingOrderingForMerge || { enabled: true }),
                  shopVisibility: updates.shopVisibility,
                }
              : undefined;
        let nextOwnerPhotoResolved: string | null | undefined = undefined;
        if (updates.ownerPhoto !== undefined) {
          nextOwnerPhotoResolved =
            typeof updates.ownerPhoto === 'string' && updates.ownerPhoto.trim()
              ? await uploadDataUrlIfNeeded(supabase, updates.ownerPhoto, `vendors/${vendorId}/owner`)
              : null;
        }
        const nextOwnerNameResolved: string | null | undefined =
          updates.ownerName !== undefined
            ? typeof updates.ownerName === 'string' && updates.ownerName.trim()
              ? stripHtmlAndControl(updates.ownerName).slice(0, 80)
              : null
            : undefined;
        patch.custom_links = buildStoredCustomLinks(
          existing.custom_links,
          updates.customLinks,
          updates.googleMapsUrl,
          updates.googleReviewUrl,
          mergedOrderingConfig,
          updates.extraCategories,
          resolvedPrimaryCategory,
          admin,
          admin || effectiveIsPaid,
          undefined,
          phoneChangedByNonAdmin,
          undefined,
          hasOwnerProfileUpdate
            ? { name: nextOwnerNameResolved, photo: nextOwnerPhotoResolved }
            : undefined
        );
      }
      if (updates.monthlyAutoPay === false) {
        patch.monthly_auto_pay = false;
      }
      if (updates.startingPriceUsd !== undefined) {
        patch.starting_price_usd = Math.max(
          0,
          Math.min(100000, Number(updates.startingPriceUsd) || 0)
        );
      }
      if (updates.status === 'active' || updates.status === 'paused' || updates.status === 'pending_review') {
        // Non-admin owners cannot self-approve pending_review storefronts
        if (admin || (existing.status !== 'pending_review' && updates.status !== 'pending_review')) {
          patch.status = updates.status;
        }
      }
      if (updates.lat !== undefined)
        patch.lat = Math.max(-90, Math.min(90, Number(updates.lat) || 0));
      if (updates.lng !== undefined)
        patch.lng = Math.max(-180, Math.min(180, Number(updates.lng) || 0));

      if (updates.image !== undefined) {
        const rawPatchImage =
          typeof updates.image === 'string' &&
          updates.image.trim() !== '/src/assets/images/cat-bakers.png'
            ? updates.image
            : DEFAULT_FALLBACK_IMAGE;
        patch.image =
          (await uploadDataUrlIfNeeded(supabase, rawPatchImage, `vendors/${vendorId}/cover`)) ||
          DEFAULT_FALLBACK_IMAGE;
      }
      if (updates.logo !== undefined) {
        patch.logo = updates.logo
          ? await uploadDataUrlIfNeeded(supabase, updates.logo, `vendors/${vendorId}/logo`)
          : null;
      }
      if (Array.isArray(updates.gallery)) {
        patch.gallery = (
          await Promise.all(
            updates.gallery
              .slice(0, 6)
              .map((g) => uploadDataUrlIfNeeded(supabase, g, `vendors/${vendorId}/gallery`))
          )
        ).filter(Boolean);
      }
      if (Array.isArray(updates.products)) {
        if (!admin && !effectiveIsPaid && updates.products.length > FREE_PLAN_MAX_PRODUCTS) {
          return res.status(400).json({
            error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Upgrade to the Business Plan for unlimited products.`,
          });
        }
        patch.products = await normalizeProductsForStorage(
          supabase,
          vendorId,
          updates.products,
          admin || effectiveIsPaid ? 300 : FREE_PLAN_MAX_PRODUCTS,
          {
            allowAdminShopFields: admin,
            existingProducts: existing.products,
          }
        );
      }
      if (updates.customBuilderEnabled !== undefined) {
        patch.custom_builder_enabled = effectiveIsPaid && Boolean(updates.customBuilderEnabled);
      } else if (!effectiveIsPaid && patch.plan_tier === 'free') {
        patch.custom_builder_enabled = false;
      }
      if (
        updates.customBuilderMode === 'snackbox' ||
        updates.customBuilderMode === 'mealbox' ||
        updates.customBuilderMode === 'catering'
      ) {
        patch.custom_builder_mode = updates.customBuilderMode;
      }
      if (updates.customBuilderMinQty !== undefined) {
        patch.custom_builder_min_qty = Math.max(
          1,
          Math.min(5000, Math.round(Number(updates.customBuilderMinQty) || 10))
        );
      }
      if (updates.customBuilderPackagingUsd !== undefined) {
        patch.custom_builder_packaging_usd = Math.max(
          0,
          Math.min(500, Number(updates.customBuilderPackagingUsd) || 0)
        );
      }

      if (typeof updates.city === 'string' && updates.city.trim()) {
        patch.city = clampStr(updates.city, 2, 80, 'Hyderabad');
      }
      if (typeof updates.state === 'string' && updates.state.trim()) {
        patch.state = clampStr(updates.state, 2, 80, 'Telangana');
      }
      if (typeof updates.area === 'string' && updates.area.trim()) {
        patch.area = clampStr(updates.area, 1, 100, 'City Center');
      }
      if (Array.isArray(updates.serviceAreas)) {
        patch.service_areas = updates.serviceAreas
          .map((s) => String(s).trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 25);
      }
      if (updates.allStatesCoverage !== undefined) {
        patch.all_states_coverage = Boolean(updates.allStatesCoverage);
      }
      if (Array.isArray(updates.serviceStates)) {
        patch.service_states = updates.serviceStates
          .map((s) => String(s).trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 40);
      }

      // Admin-only fields
      if (admin) {
        if (updates.verified !== undefined) {
          if (updates.verified === true) {
            const effectiveCustomLinks = patch.custom_links ?? existing.custom_links;
            const effectiveOrdering = extractGbpAndCustomLinks(effectiveCustomLinks).orderingConfig;
            const submittedFssai =
              updates.orderingConfig &&
              typeof updates.orderingConfig === 'object' &&
              typeof (updates.orderingConfig as Record<string, unknown>).fssaiNumber === 'string'
                ? String((updates.orderingConfig as Record<string, unknown>).fssaiNumber).replace(/[\s-]+/g, '')
                : effectiveOrdering?.fssaiNumber;
            if (submittedFssai && !/^\d{14}$/.test(submittedFssai)) {
              return res.status(400).json({
                error: 'FSSAI license number must be exactly 14 digits before approving verification.',
              });
            }
          }
          patch.verified = Boolean(updates.verified);
        }
        if (updates.seoTitle !== undefined)
          patch.seo_title = String(updates.seoTitle || '').trim().slice(0, 120) || null;
        if (updates.seoDescription !== undefined)
          patch.seo_description = String(updates.seoDescription || '').trim().slice(0, 240) || null;
        if (updates.seoKeywords !== undefined)
          patch.seo_keywords = String(updates.seoKeywords || '').trim().slice(0, 300) || null;
      }

      const { data, error } = await supabase
        .from('vendors')
        .update(patch)
        .eq('id', vendorId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      if (admin) {
        const changedKeys = Object.keys(patch).filter((k) => k !== 'updated_at');
        const detailParts: string[] = [];
        if (patch.status !== undefined) detailParts.push(`status=${String(patch.status)}`);
        if (patch.plan_tier !== undefined) detailParts.push(`plan=${String(patch.plan_tier)}`);
        if (patch.verified !== undefined) detailParts.push(`verified=${String(patch.verified)}`);
        if (detailParts.length === 0) detailParts.push(`fields: ${changedKeys.slice(0, 5).join(', ')}`);
        await recordAdminAuditLog(supabase, user, {
          action: 'vendor_updated',
          targetType: 'vendor',
          targetId: vendorId,
          targetLabel: String((data as Record<string, unknown>)?.name || vendorId),
          details: detailParts.join(' · '),
        });

        // WhatsApp Cloud API Trigger #2: Vendor welcome when admin publishes a pending listing (opt-in required)
        if (existing.status !== 'active' && patch.status === 'active') {
          const updatedRow = data as Record<string, unknown>;
          const effectiveOrdering = extractGbpAndCustomLinks(
            updatedRow.custom_links ?? existing.custom_links
          ).orderingConfig;
          const storefrontUrl = `https://www.findmybites.com/v/${encodeURIComponent(
            String(updatedRow.slug || vendorId)
          )}`;
          void notifyWhatsAppTrigger(supabase, 'vendor_welcome', {
            to: String(updatedRow.whatsapp_number || ''),
            params: [String(updatedRow.name || 'Partner'), storefrontUrl],
            optedIn: effectiveOrdering?.whatsappNotificationsOptIn === true,
          });
        }
      }
      res.json({ vendor: rowToVendor(data as Record<string, unknown>) });
    } catch (err) {
      handleApiError(res, err, 'Failed to update storefront.');
    }
  });

  router.delete('/vendors/:vendorId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId(req.params.vendorId);

      const { data: existing } = await supabase
        .from('vendors')
        .select('owner_id, name')
        .eq('id', vendorId)
        .maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (!admin && existing.owner_id !== user.uid) {
        return res.status(403).json({ error: 'Not allowed to delete this storefront.' });
      }
      const { error } = await supabase.from('vendors').delete().eq('id', vendorId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'vendor_deleted',
          targetType: 'vendor',
          targetId: vendorId,
          targetLabel: String(existing.name || vendorId),
          details: 'Storefront permanently deleted',
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete storefront.');
    }
  });

  // --- USER PROFILES & SAVED VENDORS ---
  router.post('/users/ensure', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const fallbackSaved = Array.isArray(req.body?.fallbackSavedIds)
        ? req.body.fallbackSavedIds.slice(0, 50).map((s: unknown) => String(s).slice(0, 100))
        : [];

      const { data: existing, error: getErr } = await supabase
        .from('user_profiles')
        .select('saved_vendor_ids')
        .eq('uid', user.uid)
        .maybeSingle();
      if (getErr) throw new Error(getErr.message);

      if (existing) {
        return res.json({
          savedVendorIds: Array.isArray(existing.saved_vendor_ids)
            ? existing.saved_vendor_ids
            : fallbackSaved,
        });
      }

      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await supabase.from('user_profiles').upsert(
        {
          uid: user.uid,
          display_name: clampStr(
            req.body?.displayName || user.name || user.email?.split('@')[0] || 'Member',
            1,
            100,
            'Member'
          ),
          email: clampStr(user.email || 'user@example.com', 3, 160, 'user@example.com'),
          saved_vendor_ids: fallbackSaved,
          created_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'uid', ignoreDuplicates: true }
      );
      if (upsertErr) throw new Error(upsertErr.message);

      const { data: confirmed } = await supabase
        .from('user_profiles')
        .select('saved_vendor_ids')
        .eq('uid', user.uid)
        .maybeSingle();
      res.json({
        savedVendorIds: Array.isArray(confirmed?.saved_vendor_ids)
          ? confirmed.saved_vendor_ids
          : fallbackSaved,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to sync user profile.');
    }
  });

  router.put('/users/saved', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const saved = Array.isArray(req.body?.savedVendorIds)
        ? req.body.savedVendorIds.slice(0, 50).map((s: unknown) => String(s).slice(0, 100))
        : [];
      const { error } = await supabase
        .from('user_profiles')
        .upsert(
          {
            uid: user.uid,
            display_name: clampStr(user.name || user.email?.split('@')[0] || 'Member', 1, 100, 'Member'),
            email: clampStr(user.email || 'user@example.com', 3, 160, 'user@example.com'),
            saved_vendor_ids: saved,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'uid' }
        );
      if (error) throw new Error(error.message);
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to save shortlist.');
    }
  });

  // --- BOOKINGS ---
  // Safe public order status tracker (returns ONLY non-PII tracking fields; never email/phone/address)
  router.get('/order-status', async (req, res) => {
    try {
      const rawRef = String(req.query.ref || '')
        .trim()
        .replace(/^#/, '')
        .toUpperCase();
      if (!rawRef || !/^[A-Z0-9-]{4,40}$/.test(rawRef)) {
        return res.status(400).json({
          found: false,
          error: 'Please enter a valid order reference (for example, FMB-1234).',
        });
      }

      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('order-status-ip', clientIp),
        5 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({
          found: false,
          error: 'Too many tracking requests. Please wait a moment and try again.',
        });
      }

      const { data, error } = await supabase
        .from('bookings')
        .select(
          'id, reference, vendor_id, vendor_name, vendor_city, vendor_category, package_name, event_date, status, notes, created_at'
        )
        .ilike('reference', rawRef)
        .limit(1)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data || isPlatformLeadRow(data as Record<string, unknown>)) {
        return res.json({ found: false });
      }

      const notesText = String(data.notes || '');
      const slotMatch = notesText.match(/(?:Time\s*Slot|Slot|Delivery\s*Slot)\s*:\s*([^|\n]{2,48})/i);
      const fulfillmentMatch = notesText.match(/(?:Fulfillment|Type)\s*:\s*(Pickup|Self-pickup|Delivery|Doorstep delivery)/i);
      const inferredFulfillment = fulfillmentMatch
        ? /pickup/i.test(fulfillmentMatch[1])
          ? 'Self-pickup'
          : 'Doorstep delivery'
        : /\b(self[- ]?pickup|pickup)\b/i.test(notesText)
          ? 'Self-pickup'
          : 'Doorstep delivery';

      return res.json({
        found: true,
        order: {
          reference: String(data.reference || rawRef),
          vendorId: String(data.vendor_id || ''),
          vendorName: String(data.vendor_name || ''),
          vendorCity: String(data.vendor_city || ''),
          vendorCategory: String(data.vendor_category || ''),
          packageName: String(data.package_name || ''),
          eventDate: String(data.event_date || ''),
          status: String(data.status || 'New Order'),
          fulfillment: inferredFulfillment,
          timeSlot: slotMatch ? slotMatch[1].trim() : '',
          createdAt: formatDateLabel(data.created_at),
        },
      });
    } catch (err) {
      handleApiError(res, err, 'Could not look up order status right now.');
    }
  });

  router.get('/bookings/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('customer_id', req.user!.uid)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || [])
          .filter((r) => !isPlatformLeadRow(r as Record<string, unknown>))
          .map((r) => rowToBooking(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load your bookings.');
    }
  });

  router.get('/bookings/leads', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('vendor_owner_id', req.user!.uid)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || [])
          .filter((r) => !isPlatformLeadRow(r as Record<string, unknown>))
          .map((r) => rowToBooking(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load vendor leads.');
    }
  });

  router.get('/bookings/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .not('id', 'like', 'lead-%')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || [])
          .filter((r) => !isPlatformLeadRow(r as Record<string, unknown>))
          .map((r) => rowToBooking(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all bookings.');
    }
  });

  // Public store abuse/impersonation report endpoint (stored in event_requests for Admin triage, hidden from public/vendor Event Board)
  router.post('/vendors/:vendorId/report', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('store-report-ip', clientIp),
        15 * 60,
        5
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many reports submitted from this device. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: rl.retryAfterSeconds,
        });
      }

      const vendorId = sanitizeId(req.params.vendorId);
      const { data: vendorRow } = await supabase
        .from('vendors')
        .select('id, name, slug, city, state, country')
        .eq('id', vendorId)
        .maybeSingle();
      if (!vendorRow) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }

      let reporterUid = 'guest';
      let reporterEmail = '';
      try {
        const authHeader = String(req.headers?.authorization || '');
        if (authHeader.startsWith('Bearer ')) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) {
            reporterUid = decoded.uid;
            reporterEmail = decoded.email || '';
          }
        }
      } catch {
        // guest reporting stays allowed
      }

      const reason = clampStr(req.body?.reason, 3, 100, 'Store issue');
      const rawDetails = clampStr(req.body?.details, 5, 600, '');
      if (!rawDetails || rawDetails.length < 5) {
        return res.status(400).json({ error: 'Please share a brief note (at least 5 characters) explaining the issue.' });
      }
      const reporterContact = clampStr(
        req.body?.reporterContact || reporterEmail,
        0,
        80,
        'Anonymous visitor'
      );

      const reportId = sanitizeId(`rep-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, 'rep');
      const nowIso = new Date().toISOString();
      const formattedDetails = `[STORE REPORT] Store: ${String(vendorRow.name)} (/v/${String(vendorRow.slug)} · id:${String(vendorRow.id)}) | Reason: ${reason} | Details: ${rawDetails} | Reporter: ${reporterContact}`.slice(0, 800);

      const row = {
        id: reportId,
        customer_id: reporterUid,
        customer_name: reporterContact.slice(0, 60) || 'Visitor',
        occasion: 'Store Report',
        categories: ['Store Report'],
        country: String(vendorRow.country || 'India'),
        state: String(vendorRow.state || 'Telangana'),
        city: String(vendorRow.city || 'Hyderabad'),
        event_date: nowIso.slice(0, 10),
        guests: 1,
        budget_usd: 0,
        details: formattedDetails,
        status: 'open',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { error } = await supabase.from('event_requests').insert(row);
      if (error) throw new Error(error.message);

      await recordAdminAuditLog(
        supabase,
        { uid: reporterUid, email: reporterEmail || undefined, name: reporterContact },
        {
          action: 'store_reported',
          targetType: 'vendor',
          targetId: String(vendorRow.id),
          targetLabel: String(vendorRow.name),
          details: `${reason} — ${rawDetails.slice(0, 120)}`,
        }
      );

      res.status(201).json({ ok: true, id: reportId });
    } catch (err) {
      handleApiError(res, err, 'Could not submit store report.');
    }
  });

  router.post('/bookings', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const clientIp = extractClientIp(req.headers, req.ip);
      const userRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('booking-create-user', user.uid),
        15 * 60,
        15
      );
      if (!userRl.allowed) {
        return res.status(429).json({
          error: `Too many enquiries sent. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('booking-create-ip', clientIp),
        15 * 60,
        25
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many enquiries from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }
      const b = (req.body?.booking || req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(b.vendorId || 'vendor');
      let resolvedVendorOwnerId = 'platform';
      if (vendorId !== 'box-and-bite') {
        const [{ data: vendorRow, error: vendorErr }, { data: leadCtrlRow }] = await Promise.all([
          supabase
            .from('vendors')
            .select('id, owner_id, custom_links')
            .eq('id', vendorId)
            .maybeSingle(),
          supabase
            .from('site_settings')
            .select('promo_enabled')
            .eq('id', 'lead_controls')
            .maybeSingle(),
        ]);
        if (vendorErr) throw new Error(vendorErr.message);
        if (!vendorRow) {
          return res.status(404).json({ error: 'Storefront not found.' });
        }
        const leadModeMasterEnabled = leadCtrlRow ? Boolean(leadCtrlRow.promo_enabled) : true;
        const extractedBookingVendor = extractGbpAndCustomLinks(vendorRow.custom_links);
        const storeLeadModeOn =
          leadModeMasterEnabled && extractedBookingVendor.orderingConfig?.leadModeEnabled !== false;
        if (storeLeadModeOn && !isRootAdmin(user)) {
          return res.status(403).json({
            error:
              'Direct booking enquiries are disabled for this store. Please use Get quote to submit your request.',
          });
        }
        resolvedVendorOwnerId = String(vendorRow.owner_id || 'platform');
      }
      const bookingId = sanitizeId(b.id || `bk-${Date.now()}`, 'bk');
      const nowIso = new Date().toISOString();
      const row = {
        id: bookingId,
        reference: sanitizeId(b.reference || bookingId, 'ref'),
        customer_id: user.uid,
        vendor_id: vendorId,
        vendor_owner_id: resolvedVendorOwnerId,
        vendor_name: clampStr(b.vendorName, 1, 120, 'Vendor'),
        vendor_city: clampStr(b.vendorCity, 1, 120, 'City'),
        vendor_category: clampStr(b.vendorCategory, 1, 80, 'Events'),
        package_name: clampStr(b.packageName, 1, 240, 'Event Package'),
        estimated_usd: Math.max(0, Math.min(500000, Number(b.estimatedUsd) || 0)),
        event_date: clampStr(b.eventDate, 6, 30, '2026-12-20'),
        guests: Math.max(1, Math.min(100000, Math.round(Number(b.guests) || 50))),
        customer_name: clampStr(b.customerName, 1, 100, 'Customer'),
        customer_email: clampStr(b.customerEmail, 3, 160, user.email || 'customer@example.com'),
        notes: typeof b.notes === 'string' ? stripHtmlAndControl(b.notes).slice(0, 1000) : '',
        status: 'Confirmed Enquiry',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { data, error } = await supabase.from('bookings').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      void sendAdminAlert({
        kind: 'new_booking',
        title: `New Booking Enquiry (${row.reference}) — ${row.vendor_name}`,
        lines: [
          `Ref: ${row.reference}`,
          `Vendor: ${row.vendor_name}`,
          `City: ${row.vendor_city}`,
          `Item: ${row.package_name}`,
          `Date: ${row.event_date}`,
        ],
        url: 'https://www.findmybites.com/?admin=leads',
      });
      res.status(201).json({
        booking: rowToBooking(data as Record<string, unknown>),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create booking enquiry.');
    }
  });

  // Public non-PII daily order counts for enforcing Business Plan maxOrdersPerDay
  router.get('/vendors/:vendorId/order-counts', async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId(req.params.vendorId);
      const todayIso = new Date().toISOString().split('T')[0];
      const { data, error } = await supabase
        .from('bookings')
        .select('id, event_date, status')
        .eq('vendor_id', vendorId)
        .gte('event_date', todayIso);
      if (error) throw new Error(error.message);
      const countsByDate: Record<string, number> = {};
      for (const row of data || []) {
        const rec = row as Record<string, unknown>;
        if (typeof rec.id === 'string' && rec.id.startsWith('lead-')) continue;
        const st = String(rec.status || '');
        if (st === 'Cancelled') continue;
        const dt = String(rec.event_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
        countsByDate[dt] = (countsByDate[dt] || 0) + 1;
      }
      res.json({ countsByDate });
    } catch (err) {
      handleApiError(res, err, 'Failed to load daily order availability.');
    }
  });

  // Helper: parse slot start hour ("10:00 AM - 12:00 PM" -> 10, "2:30 PM - 5:00 PM" -> 14.5)
  function parseTimeSlotStartHour(slotRaw: unknown): number | null {
    if (typeof slotRaw !== 'string' || !slotRaw.trim()) return null;
    const m = slotRaw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (!m) return null;
    let h = Number(m[1]);
    const mins = m[2] ? Number(m[2]) : 0;
    const ampm = m[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h + mins / 60;
  }

  // Public guest-friendly Direct Online Ordering checkout endpoint (+ /bookings/direct alias)
  const handleCreateDirectOrder = async (req: AuthedRequest, res: Response) => {
    try {
      const supabase = getSupabase();
      // Optional auth if logged in
      let customerId = 'guest';
      let customerEmailFallback = '';
      try {
        const authHeader = String(req.headers?.authorization || '');
        if (authHeader.startsWith('Bearer ')) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) {
            customerId = decoded.uid;
            customerEmailFallback = decoded.email || '';
          }
        }
      } catch {
        // guest checkout stays allowed
      }

      // Per-IP and per-user serverless rate limits for ALL direct order callers (guests and signed-in)
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('orders-direct-ip', clientIp),
        15 * 60,
        customerId === 'guest' ? 10 : 20
      );
      if (!ipRl.allowed) {
        res.status(429).json({
          error: `Too many order requests from this device. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds,
        });
        return;
      }
      if (customerId !== 'guest') {
        const userRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey('orders-direct-user', customerId),
          15 * 60,
          10
        );
        if (!userRl.allowed) {
          res.status(429).json({
            error: `Too many order requests from this account. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: userRl.retryAfterSeconds,
          });
          return;
        }
      }

      const b = (req.body?.order || req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(b.vendorId || 'vendor');
      const [{ data: vendorRow }, { data: leadCtrlRow }] = await Promise.all([
        supabase
          .from('vendors')
          .select('id, owner_id, name, city, area, category, plan_tier, whatsapp_number, custom_links, products')
          .eq('id', vendorId)
          .maybeSingle(),
        supabase
          .from('site_settings')
          .select('*')
          .eq('id', 'lead_controls')
          .maybeSingle(),
      ]);

      const eventDate = clampStr(b.eventDate, 6, 30, new Date().toISOString().split('T')[0]);
      const normalizedDate = eventDate.slice(0, 10);

      const extracted = vendorRow ? extractGbpAndCustomLinks(vendorRow.custom_links) : {};
      const oc = extracted.orderingConfig;
      const leadCfg = parseLeadSettingsRow(leadCtrlRow as Record<string, unknown> | null);
      const storeLeadModeOn = Boolean(
        vendorRow && leadCfg.leadModeMasterEnabled && oc?.leadModeEnabled !== false
      );
      if (storeLeadModeOn && !leadCfg.allowDirectOrderingOnLeadMode) {
        res.status(403).json({
          error:
            'Direct online ordering is disabled for this store. Please use Get quote to submit your request.',
        });
        return;
      }

      const vendorPlan = String(vendorRow?.plan_tier || 'free');
      const isBusinessVendor = Boolean(vendorRow && (vendorPlan === 'business' || vendorPlan === 'pro'));

      // Direct online ordering checkout is a Business Plan feature
      if (vendorRow && !isBusinessVendor) {
        res.status(403).json({
          error: 'Direct online ordering is available on Business Plan stores. Please tap WhatsApp to send your order directly to this vendor.',
        });
        return;
      }

      // Enforce Business Plan holiday dates and daily order limits server-side
      if (isBusinessVendor && vendorRow) {
        if (oc?.blockedDates && oc.blockedDates.includes(normalizedDate)) {
          res.status(400).json({
            error: `Orders are closed on ${normalizedDate} (vendor holiday). Please choose another date.`,
          });
          return;
        }
        if (oc?.maxOrdersPerDay && oc.maxOrdersPerDay > 0 && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
          const { data: existingOrders } = await supabase
            .from('bookings')
            .select('id, status')
            .eq('vendor_id', vendorRow.id)
            .eq('event_date', normalizedDate);
          const activeCount = (existingOrders || []).filter(
            (r) => String((r as Record<string, unknown>).status || '') !== 'Cancelled'
          ).length;
          if (activeCount >= oc.maxOrdersPerDay) {
            res.status(400).json({
              error: `All ${oc.maxOrdersPerDay} order slots for ${normalizedDate} are booked. Please choose another date.`,
            });
            return;
          }
        }
      }

      // Server-side itemized price & product advance-hours verification
      const storedProducts = Array.isArray(vendorRow?.products)
        ? (vendorRow.products as Array<Record<string, unknown>>)
        : [];
      const rawItems = Array.isArray(b.items) ? b.items : [];
      let serverSubtotalUsd: number | null = null;
      let maxItemAdvanceHours = 0;

      if (vendorRow && rawItems.length > 0 && storedProducts.length > 0) {
        let computed = 0;
        let matchedAny = false;
        for (const rawItem of rawItems.slice(0, 50)) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const it = rawItem as Record<string, unknown>;
          const productId = typeof it.productId === 'string' ? it.productId.trim() : '';
          const qty = Math.max(1, Math.min(200, Math.round(Number(it.qty) || 1)));
          const product = storedProducts.find((p) => String(p.id || '') === productId);
          if (!product) continue;
          if (product.inStock === false) {
            res.status(400).json({
              error: `"${String(product.name || 'Item')}" is currently sold out.`,
            });
            return;
          }
          let unitUsd = Number(product.priceUsd) || 0;
          const variantLabel = typeof it.variantLabel === 'string' ? it.variantLabel.trim() : '';
          if (variantLabel && Array.isArray(product.variants)) {
            const matchedVariant = (product.variants as Array<Record<string, unknown>>).find(
              (v) => String(v.label || '').trim().toLowerCase() === variantLabel.toLowerCase()
            );
            if (matchedVariant && Number(matchedVariant.priceUsd) > 0) {
              unitUsd = Number(matchedVariant.priceUsd);
            }
          }
          const itemAdv = Number(product.advanceHours) || 0;
          if (itemAdv > maxItemAdvanceHours) maxItemAdvanceHours = itemAdv;
          computed += unitUsd * qty;
          matchedAny = true;
        }
        if (matchedAny) {
          serverSubtotalUsd = Number(computed.toFixed(2));
        }
      }

      // Enforce minAdvanceHours (store-level and product-level) server-side
      const requiredAdvanceHours = Math.max(
        Math.max(0, Number(oc?.minAdvanceHours) || 0),
        maxItemAdvanceHours
      );
      if (requiredAdvanceHours > 0 && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
        const slotHour = parseTimeSlotStartHour(b.timeSlot);
        const hh = slotHour !== null ? Math.floor(slotHour) : 23;
        const mm = slotHour !== null ? Math.round((slotHour - hh) * 60) : 59;
        const pad2 = (n: number) => String(Math.max(0, Math.min(59, n))).padStart(2, '0');
        // Interpret vendor slot time in IST (+05:30)
        const targetMs = Date.parse(`${normalizedDate}T${pad2(hh)}:${pad2(mm)}:00+05:30`);
        if (Number.isFinite(targetMs)) {
          const minAllowedMs = Date.now() + requiredAdvanceHours * 3600_000 - 5 * 60_000;
          if (targetMs < minAllowedMs) {
            res.status(400).json({
              error: `This order requires at least ${requiredAdvanceHours} hours advance notice (lead time). Please choose a later date or time slot.`,
            });
            return;
          }
        }
      }

      // Server-side delivery fee & promo code validation and recalculation
      const fulfillmentMode = b.fulfillment === 'pickup' ? 'pickup' : 'delivery';
      const baseSubtotalUsd =
        serverSubtotalUsd !== null
          ? serverSubtotalUsd
          : Math.max(0, Math.min(500000, Number(b.estimatedUsd) || 0));

      let discountUsd = 0;
      const submittedPromoCode =
        typeof b.promoCode === 'string' ? b.promoCode.trim().toUpperCase() : '';
      if (submittedPromoCode && vendorRow) {
        const activePromos = (oc?.promoCodes || []).filter((p) => p.active !== false);
        const matchedPromo = activePromos.find(
          (p) => p.code.trim().toUpperCase() === submittedPromoCode
        );
        if (!matchedPromo) {
          res.status(400).json({
            error: `Promo code "${submittedPromoCode}" is invalid or no longer active.`,
          });
          return;
        }
        if (matchedPromo.expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(matchedPromo.expiresAt)) {
          const todayIst = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
          if (todayIst > matchedPromo.expiresAt) {
            res.status(400).json({
              error: `Promo code "${submittedPromoCode}" has expired.`,
            });
            return;
          }
        }
        if (matchedPromo.minOrderUsd && baseSubtotalUsd < matchedPromo.minOrderUsd) {
          res.status(400).json({
            error: `Order does not meet the minimum order value for promo code "${submittedPromoCode}".`,
          });
          return;
        }
        discountUsd =
          matchedPromo.type === 'percent'
            ? (baseSubtotalUsd * matchedPromo.value) / 100
            : matchedPromo.value;
        discountUsd = Math.min(baseSubtotalUsd, Math.max(0, Number(discountUsd.toFixed(2))));
      }

      let finalEstimatedUsd = Math.max(0, Math.min(500000, Number(b.estimatedUsd) || 0));
      if (serverSubtotalUsd !== null) {
        let deliveryFeeUsd = 0;
        if (fulfillmentMode === 'delivery' && (oc?.deliveryFeeUsd || 0) > 0) {
          const freeAbove = oc?.freeDeliveryAboveUsd || 0;
          deliveryFeeUsd = freeAbove > 0 && serverSubtotalUsd >= freeAbove ? 0 : oc!.deliveryFeeUsd!;
        }
        finalEstimatedUsd = Math.max(
          0,
          Number((serverSubtotalUsd + deliveryFeeUsd - discountUsd).toFixed(2))
        );
      }

      const randomCode = Math.floor(1000 + Math.random() * 9000);
      const orderRef = sanitizeId(b.reference || `ORD-${randomCode}`, 'ORD');
      const orderId = sanitizeId(b.id || `ord-${Date.now()}-${randomCode}`, 'ord');
      const nowIso = new Date().toISOString();

      if (typeof b.notes === 'string') {
        assertCleanUserText(b.notes, 'Order notes');
      }
      const customerWhatsappOptIn = b.whatsappOptIn === true;
      const rawCleanNotes =
        typeof b.notes === 'string' ? stripHtmlAndControl(b.notes).slice(0, 1180) : '';
      const storedNotes = customerWhatsappOptIn
        ? `${rawCleanNotes}${rawCleanNotes ? ' ' : ''}[WA_OPT_IN]`.slice(0, 1200)
        : rawCleanNotes;
      const row = {
        id: orderId,
        reference: orderRef,
        customer_id: customerId,
        vendor_id: vendorRow?.id || vendorId,
        vendor_owner_id: String(vendorRow?.owner_id || 'platform'),
        vendor_name: clampStr(vendorRow?.name || b.vendorName, 1, 120, 'Vendor'),
        vendor_city: clampStr(vendorRow?.city || b.vendorCity, 1, 120, 'City'),
        vendor_category: clampStr(vendorRow?.category || b.vendorCategory, 1, 80, 'Online Order'),
        package_name: clampStr(b.packageName, 1, 240, 'Online Order'),
        estimated_usd: finalEstimatedUsd,
        event_date: eventDate,
        guests: Math.max(1, Math.min(10000, Math.round(Number(b.guests) || 1))),
        customer_name: clampStr(b.customerName, 1, 100, 'Customer'),
        customer_email: clampStr(
          b.customerEmail || b.customerPhone || customerEmailFallback,
          3,
          160,
          'guest-order'
        ),
        notes: storedNotes,
        status: 'New Order',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { data, error } = await supabase.from('bookings').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      void sendAdminAlert({
        kind: 'new_direct_order',
        title: `New Direct Order (${row.reference}) — ${row.vendor_name}`,
        lines: [
          `Ref: ${row.reference}`,
          `Vendor: ${row.vendor_name}`,
          `City: ${row.vendor_city}`,
          `Item: ${row.package_name}`,
          `Date: ${row.event_date}`,
        ],
        url: 'https://www.findmybites.com/?admin=leads',
      });

      // WhatsApp Cloud API Trigger #3: Vendor alert on new direct order (opt-in required)
      if (vendorRow?.whatsapp_number) {
        void notifyWhatsAppTrigger(supabase, 'vendor_new_order_or_lead', {
          to: String(vendorRow.whatsapp_number),
          params: [row.reference, row.package_name, row.event_date],
          optedIn: oc?.whatsappNotificationsOptIn === true,
        });
      }

      // WhatsApp Cloud API Trigger #4: Customer confirmation (explicit opt-in required)
      const directCustomerPhone =
        typeof b.customerPhone === 'string' ? b.customerPhone.trim() : '';
      if (customerWhatsappOptIn && directCustomerPhone) {
        void notifyWhatsAppTrigger(supabase, 'customer_confirmation', {
          to: directCustomerPhone,
          params: [row.customer_name, row.vendor_name, row.reference],
          optedIn: true,
        });
      }

      // WhatsApp Cloud API: Simultaneous FindMyBites admin WhatsApp copy (if enabled & approved)
      void notifyWhatsAppTrigger(supabase, 'admin_new_lead', {
        params: [
          row.reference,
          row.vendor_name,
          row.vendor_city ? `${row.package_name} (${row.vendor_city})` : row.package_name,
          row.event_date,
        ],
        optedIn: true,
        skipOptInCheck: true,
      });

      // Separate customer marketing opt-in (cake & event offers near me; unchecked by default)
      if (b.whatsappMarketingOptIn === true && directCustomerPhone) {
        void recordCustomerMarketingOptIn(supabase, {
          phone: directCustomerPhone,
          optedIn: true,
          source: 'direct_order_checkout',
          name: row.customer_name,
          city: row.vendor_city,
          area:
            typeof vendorRow?.area === 'string' && vendorRow.area.trim()
              ? vendorRow.area.trim()
              : row.vendor_city,
          category: row.vendor_category,
        });
      }

      res.status(201).json({
        booking: rowToBooking(data as Record<string, unknown>),
        ...(storeLeadModeOn ? {} : { vendorWhatsapp: sanitizeDigits(vendorRow?.whatsapp_number) }),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to place direct online order.');
    }
  };

  router.post('/orders/direct', handleCreateDirectOrder);
  router.post('/bookings/direct', handleCreateDirectOrder);

  // Shop "Buy Now" WhatsApp Order Logger + Instant Vendor Notification
  // Ensures the vendor is notified via WhatsApp Cloud API (vendor_new_order_alert) and Dashboard
  // even when the customer's wa.me message routes through FindMyBites support or the admin is busy.
  router.post('/orders/shop-notify', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('shop-order-notify', clientIp),
        15 * 60,
        20
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: 'Too many order notifications from this device. Please try again in a few minutes.',
        });
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(b.vendorId || '', '');
      if (!vendorId) {
        return res.status(400).json({ error: 'Valid vendorId is required.' });
      }

      const { data: vendorRow, error: vendorErr } = await supabase
        .from('vendors')
        .select('id, owner_id, slug, name, city, area, category, whatsapp_number, custom_links, products')
        .eq('id', vendorId)
        .maybeSingle();
      if (vendorErr) throw new Error(vendorErr.message);
      if (!vendorRow) {
        return res.status(404).json({ error: 'Vendor not found.' });
      }

      const storedProducts = Array.isArray(vendorRow.products)
        ? (vendorRow.products as Array<Record<string, unknown>>)
        : [];
      const productId = typeof b.productId === 'string' ? b.productId.trim().slice(0, 120) : '';
      const matchedProduct = productId
        ? storedProducts.find((p) => String(p.id || '') === productId)
        : undefined;

      const qty = Math.max(1, Math.min(200, Math.round(Number(b.qty) || 1)));
      const variantLabel = stripHtmlAndControl(
        typeof b.variantLabel === 'string' ? b.variantLabel : ''
      ).slice(0, 80);

      let unitPriceUsd = 0;
      if (matchedProduct) {
        if (variantLabel && Array.isArray(matchedProduct.variants)) {
          const mv = (matchedProduct.variants as Array<Record<string, unknown>>).find(
            (v) =>
              String(v.label || v.serves || '')
                .trim()
                .toLowerCase() === variantLabel.toLowerCase()
          );
          if (mv && Number(mv.priceUsd) > 0) unitPriceUsd = Number(mv.priceUsd);
        }
        if (unitPriceUsd <= 0) {
          unitPriceUsd = Number(matchedProduct.priceUsd) || 0;
        }
      }
      const estimatedUsd = Number((Math.max(0, unitPriceUsd) * qty).toFixed(2));
      const productName = clampStr(
        matchedProduct?.name || b.productName,
        1,
        140,
        'Shop Item'
      );
      const fulfillment = b.fulfillment === 'Self Pickup' ? 'Self Pickup' : 'Delivery';
      const rawNeededDate = typeof b.neededDate === 'string' ? b.neededDate.trim() : '';
      const neededDate = /^\d{4}-\d{2}-\d{2}$/.test(rawNeededDate)
        ? rawNeededDate
        : new Date().toISOString().split('T')[0];
      const timeSlot = stripHtmlAndControl(
        typeof b.timeSlot === 'string' ? b.timeSlot : ''
      ).slice(0, 50);
      const customerName = clampStr(b.customerName, 1, 80, 'Shop Customer');
      const customerPhoneDigits = sanitizeDigits(
        typeof b.customerPhone === 'string' ? b.customerPhone : ''
      ).slice(0, 15);
      const areaAddress = stripHtmlAndControl(
        typeof b.areaAddress === 'string' ? b.areaAddress : ''
      ).slice(0, 220);
      const rawNotes = stripHtmlAndControl(
        typeof b.notes === 'string' ? b.notes : ''
      ).slice(0, 240);
      const directToVendorWhatsApp = b.directToVendorWhatsApp === true;

      const randomCode = Math.floor(1000 + Math.random() * 9000);
      const orderRef = sanitizeId(`SHP-${randomCode}`, 'SHP');
      const orderId = sanitizeId(`shop-ord-${Date.now()}-${randomCode}`, 'shop-ord');
      const nowIso = new Date().toISOString();

      const itemLabel = `${productName}${variantLabel ? ` (${variantLabel})` : ''} × ${qty}`;
      const dateSummary = timeSlot ? `${neededDate} (${timeSlot})` : neededDate;
      const inrApprox = estimatedUsd > 0 ? `₹${Math.round(estimatedUsd * 84).toLocaleString('en-IN')}` : '';

      const noteLines = [
        `Shop Buy Now WhatsApp Order (${directToVendorWhatsApp ? 'Direct to Vendor WA' : 'Via FindMyBites WA'})`,
        `Item: ${itemLabel}${inrApprox ? ` · Est. ${inrApprox}` : ''}`,
        `Fulfillment: ${fulfillment}`,
        `Needed: ${dateSummary}`,
        areaAddress ? `Area / Address: ${areaAddress}` : '',
        customerName !== 'Shop Customer' ? `Customer: ${customerName}` : '',
        customerPhoneDigits ? `Phone: +${customerPhoneDigits}` : '',
        rawNotes ? `Notes: ${rawNotes}` : '',
      ]
        .filter(Boolean)
        .join(' | ')
        .slice(0, 1180);

      const row = {
        id: orderId,
        reference: orderRef,
        customer_id: 'shop-guest',
        vendor_id: String(vendorRow.id),
        vendor_owner_id: String(vendorRow.owner_id || 'platform'),
        vendor_name: clampStr(vendorRow.name, 1, 120, 'Vendor'),
        vendor_city: clampStr(vendorRow.city, 1, 120, 'Hyderabad'),
        vendor_category: clampStr(vendorRow.category, 1, 80, 'Shop Order'),
        package_name: itemLabel.slice(0, 240),
        estimated_usd: estimatedUsd,
        event_date: neededDate,
        guests: qty,
        customer_name: customerName,
        customer_email: customerPhoneDigits ? `+${customerPhoneDigits}` : 'shop-whatsapp',
        notes: noteLines,
        status: 'New Order',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { error: insertErr } = await supabase.from('bookings').insert(row);
      if (insertErr) {
        console.warn('[ShopOrderNotify] Could not persist booking row:', insertErr.message);
      }

      const extracted = extractGbpAndCustomLinks(vendorRow.custom_links);
      const oc = extracted.orderingConfig;
      const vendorWaOptIn = oc?.whatsappNotificationsOptIn === true;
      const vendorWaNumber =
        typeof vendorRow.whatsapp_number === 'string' ? vendorRow.whatsapp_number.trim() : '';

      // Immediately alert the vendor via Meta-approved Utility template (vendor_new_order_alert)
      // whenever the order did NOT already open directly in the vendor's WhatsApp.
      const templateItemSummary = [
        itemLabel,
        inrApprox,
        customerName !== 'Shop Customer' ? customerName : '',
        areaAddress ? areaAddress.slice(0, 45) : '',
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 160);

      let vendorNotified = false;
      if (vendorWaNumber && !directToVendorWhatsApp) {
        const waRes = await notifyWhatsAppTrigger(supabase, 'vendor_new_order_or_lead', {
          to: vendorWaNumber,
          params: [orderRef, templateItemSummary, dateSummary.slice(0, 80)],
          optedIn: vendorWaOptIn,
        });
        vendorNotified = waRes.ok === true;
      }

      // Always alert FindMyBites Admin (email + optional WhatsApp copy) so admin stays in the loop
      void sendAdminAlert({
        kind: 'new_direct_order',
        title: `Shop Buy Now (${orderRef}) — ${row.vendor_name}`,
        lines: [
          `Ref: ${orderRef}`,
          `Vendor: ${row.vendor_name} (${row.vendor_city})`,
          `Item: ${itemLabel}${inrApprox ? ` (${inrApprox})` : ''}`,
          `Fulfillment: ${fulfillment}`,
          `Needed: ${dateSummary}`,
          areaAddress ? `Address: ${areaAddress}` : '',
          `Customer: ${customerName}${customerPhoneDigits ? ` (+${customerPhoneDigits})` : ''}`,
          `Vendor Notified: ${directToVendorWhatsApp ? 'Direct customer WhatsApp' : vendorNotified ? 'WhatsApp Cloud alert sent' : 'Logged in Vendor Dashboard'}`,
        ].filter(Boolean),
        url: 'https://www.findmybites.com/?admin=leads',
      });

      void notifyWhatsAppTrigger(supabase, 'admin_new_lead', {
        params: [
          orderRef,
          row.vendor_name,
          `${itemLabel}${areaAddress ? ` (${areaAddress.slice(0, 40)})` : ''}`.slice(0, 140),
          dateSummary.slice(0, 80),
        ],
        optedIn: true,
        skipOptInCheck: true,
      });

      return res.status(201).json({
        ok: true,
        reference: orderRef,
        vendorNotified: directToVendorWhatsApp || vendorNotified,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not record shop order notification.');
    }
  });

  router.patch('/bookings/:bookingId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const bookingId = sanitizeId(req.params.bookingId);
      if (bookingId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Quote leads cannot be modified through this endpoint.' });
      }
      const nextStatus = req.body?.status;
      const validStatuses = new Set([
        'New Order',
        'Accepted',
        'Preparing',
        'Out for Delivery',
        'Confirmed Enquiry',
        'Completed',
        'Cancelled',
      ]);
      if (typeof nextStatus !== 'string' || !validStatuses.has(nextStatus)) {
        return res.status(400).json({ error: 'Invalid booking or order status.' });
      }

      const { data: existing } = await supabase
        .from('bookings')
        .select(
          'customer_id, vendor_owner_id, vendor_id, vendor_name, reference, customer_name, customer_email, notes, status'
        )
        .eq('id', bookingId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Booking not found.' });

      const isCustomer = existing.customer_id === user.uid;
      const isVendorOwner = existing.vendor_owner_id === user.uid;
      if (!admin && !isCustomer && !isVendorOwner) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      if (!admin && (existing.status === 'Completed' || existing.status === 'Cancelled')) {
        return res.status(400).json({ error: 'Order is already finalized.' });
      }
      if (!admin && isCustomer && !isVendorOwner && nextStatus !== 'Cancelled') {
        return res.status(403).json({ error: 'Customers can only cancel an order.' });
      }

      const { error } = await supabase
        .from('bookings')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', bookingId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'booking_status_updated',
          targetType: 'booking',
          targetId: bookingId,
          details: `status=${nextStatus}`,
        });
      }

      // WhatsApp Cloud API Trigger #5: Review invite after order completion (explicit customer opt-in required)
      if (existing.status !== 'Completed' && nextStatus === 'Completed' && existing.vendor_id) {
        const customerOptedIn =
          String(existing.notes || '').includes('[WA_OPT_IN]') ||
          req.body?.customerWhatsappOptIn === true;
        const candidatePhone =
          typeof req.body?.customerPhone === 'string' && req.body.customerPhone.trim()
            ? req.body.customerPhone.trim()
            : String(existing.customer_email || '').trim();
        if (customerOptedIn && candidatePhone && !candidatePhone.includes('@')) {
          void (async () => {
            try {
              resolveReviewTokenSecret();
              const { data: vRow } = await supabase
                .from('vendors')
                .select('id, slug, name')
                .eq('id', existing.vendor_id)
                .maybeSingle();
              if (!vRow) return;
              const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
              const orderRef = String(existing.reference || bookingId);
              const { token } = signReviewInviteToken({
                vendorId: String(vRow.id),
                orderReference: orderRef,
                orderVerifiedInFindMyBites: true,
                inviteSource: 'booking',
                ...(existing.customer_name
                  ? { customerName: String(existing.customer_name).slice(0, 60) }
                  : {}),
                exp,
              });
              const origin =
                process.env.APP_URL?.trim().replace(/\/+$/, '') || 'https://www.findmybites.com';
              const reviewUrl = `${origin}/v/${encodeURIComponent(String(vRow.slug))}?reviewRef=${encodeURIComponent(orderRef)}&reviewToken=${encodeURIComponent(token)}#reviews`;
              await notifyWhatsAppTrigger(supabase, 'review_invite', {
                to: candidatePhone,
                params: [
                  String(existing.customer_name || 'Customer'),
                  String(vRow.name || existing.vendor_name || 'FindMyBites'),
                  reviewUrl,
                ],
                optedIn: true,
              });
            } catch {
              // Non-blocking: never fail order completion if review secret or WhatsApp config is absent
            }
          })();
        }
      }

      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to update booking status.');
    }
  });

  router.delete('/bookings/:bookingId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const bookingId = sanitizeId(req.params.bookingId);
      if (bookingId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Quote leads cannot be deleted through this endpoint.' });
      }

      const { data: existing } = await supabase
        .from('bookings')
        .select('customer_id, reference, vendor_name')
        .eq('id', bookingId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Booking not found.' });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'booking_deleted',
          targetType: 'booking',
          targetId: bookingId,
          targetLabel: String(existing.reference || existing.vendor_name || bookingId),
          details: 'Booking record deleted by admin',
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete booking.');
    }
  });

  // --- REVIEWS (Moderated, Order-Verified, One Vendor Reply Per Approved Review) ---
  router.get('/reviews', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId(req.query.vendorId);
      const optionalUser = await extractOptionalUser(req);
      const { data, error } = await supabase
        .from('reviews')
        .select('*')
        .eq('vendor_id', vendorId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);

      const allMapped = (data || []).map((r) => rowToReview(r as Record<string, unknown>));
      const approvedReviews = allMapped.filter((r) => r.status === 'approved');
      const myPendingReviews = optionalUser
        ? allMapped.filter(
            (r) => r.authorId === optionalUser.uid && r.status !== 'approved'
          )
        : [];

      res.json({
        reviews: approvedReviews,
        myPendingReviews,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load reviews.');
    }
  });

  router.get('/reviews/recent', async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data: reviewRows, error } = await supabase
        .from('reviews')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);
      if (error) throw new Error(error.message);

      const approvedRaw = ((reviewRows || []) as Array<Record<string, unknown>>).filter(
        (r) => parseReviewRowData(r).meta.status === 'approved'
      );
      const vendorIds = Array.from(
        new Set(
          approvedRaw
            .map((r) => (typeof r.vendor_id === 'string' ? r.vendor_id : ''))
            .filter(Boolean)
        )
      );
      if (vendorIds.length === 0) {
        return res.json({ reviews: [] });
      }

      const { data: vendorRows, error: vendorErr } = await supabase
        .from('vendors')
        .select('id, name, slug, city, area, category, status')
        .in('id', vendorIds)
        .eq('status', 'active');
      if (vendorErr) throw new Error(vendorErr.message);

      const activeVendorMap = new Map<string, Record<string, unknown>>();
      for (const v of (vendorRows || []) as Array<Record<string, unknown>>) {
        const vid = typeof v.id === 'string' ? v.id : '';
        if (vid) activeVendorMap.set(vid, v);
      }

      const publicReviews = approvedRaw
        .map((r) => {
          const vid = typeof r.vendor_id === 'string' ? r.vendor_id : '';
          const v = activeVendorMap.get(vid);
          if (!v) return null;
          const { cleanComment, meta } = parseReviewRowData(r);
          return {
            id: String(r.id || ''),
            vendorId: vid,
            vendorName: String(v.name || ''),
            vendorSlug: String(v.slug || ''),
            vendorCity: String(v.city || ''),
            vendorArea: String(v.area || ''),
            vendorCategory: String(v.category || ''),
            author: String(r.author_name || 'Verified Customer'),
            eventType: String(r.event_type || 'Celebration'),
            rating: Number(r.rating || 5),
            comment: cleanComment,
            date: formatDateLabel(r.created_at),
            vendorReply: meta.vendorReply,
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item && item.comment.trim()))
        .slice(0, 12);

      res.json({ reviews: publicReviews });
    } catch (err) {
      handleApiError(res, err, 'Failed to load recent reviews.');
    }
  });

  router.get('/reviews/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('reviews')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      res.json({
        reviews: (data || []).map((r) => rowToAdminReview(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all reviews.');
    }
  });

  // Generate a signed single-use post-order WhatsApp review link for a real delivered order/enquiry
  router.post('/reviews/invite-link', requireAuth, async (req: AuthedRequest, res) => {
    try {
      // Fail closed with HTTP 503 in production if REVIEW_TOKEN_SECRET is unset or < 32 chars
      resolveReviewTokenSecret();

      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId(req.body?.vendorId);
      const rawRef = String(req.body?.orderReference || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 48);
      if (rawRef.length < 3) {
        return res.status(400).json({
          error: 'Please enter an order or WhatsApp enquiry reference (at least 3 letters/numbers).',
        });
      }
      const customerName = String(req.body?.customerName || '').trim().slice(0, 60);

      const { data: vendor, error: vErr } = await supabase
        .from('vendors')
        .select('id, slug, name, owner_id')
        .eq('id', vendorId)
        .maybeSingle();
      if (vErr) throw new Error(vErr.message);
      if (!vendor) return res.status(404).json({ error: 'Storefront not found.' });
      if (!admin && vendor.owner_id !== user.uid) {
        return res.status(403).json({ error: 'Only the store owner or an admin can generate review links.' });
      }

      // Per-vendor hourly rate limit (max 20 invite links / hour)
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('review-invite-vendor-hr', vendorId),
        60 * 60,
        20
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: 'Too many review links generated this hour (limit 20/hour). Please try again later.',
        });
      }

      // Check whether this orderReference matches a real FindMyBites booking or quote lead for this vendor
      let normalizedOrderRef = rawRef;
      let orderVerifiedInFindMyBites = false;
      let inviteSource: ReviewInviteSource = 'vendor_unverified_order';
      const normRef = rawRef.toLowerCase();

      const [{ data: matchedBookings }, { data: matchedLeads, error: leadsErr }] = await Promise.all([
        supabase
          .from('bookings')
          .select('id, reference, vendor_id')
          .eq('vendor_id', vendorId)
          .limit(200),
        supabase
          .from('leads')
          .select('id, lead_code, vendor_id')
          .eq('vendor_id', vendorId)
          .limit(200),
      ]);

      const foundBooking = (matchedBookings || []).find((b) => {
        const bId = String(b.id || '').toLowerCase();
        const bRef = String(b.reference || '').toLowerCase();
        return bId === normRef || bRef === normRef;
      });
      if (foundBooking) {
        normalizedOrderRef = String(foundBooking.reference || foundBooking.id);
        orderVerifiedInFindMyBites = true;
        inviteSource = 'booking';
      } else if (!leadsErr) {
        const foundLead = (matchedLeads || []).find((l) => {
          const lId = String(l.id || '').toLowerCase();
          const lCode = String((l as Record<string, unknown>).lead_code || '').toLowerCase();
          return lId === normRef || (lCode && lCode === normRef);
        });
        if (foundLead) {
          normalizedOrderRef = String((foundLead as Record<string, unknown>).lead_code || foundLead.id);
          orderVerifiedInFindMyBites = true;
          inviteSource = 'lead';
        }
      }

      const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days single-use validity
      const { token } = signReviewInviteToken({
        vendorId: String(vendor.id),
        orderReference: normalizedOrderRef,
        orderVerifiedInFindMyBites,
        inviteSource,
        ...(customerName ? { customerName } : {}),
        exp,
      });

      const origin = process.env.APP_URL?.trim().replace(/\/+$/, '') || 'https://www.findmybites.com';
      const reviewUrl = `${origin}/v/${encodeURIComponent(String(vendor.slug))}?reviewRef=${encodeURIComponent(normalizedOrderRef)}&reviewToken=${encodeURIComponent(token)}#reviews`;

      // WhatsApp Cloud API Trigger #5: Review invite after order (opt-in required)
      if (
        req.body?.sendViaWhatsApp === true &&
        req.body?.customerWhatsappOptIn === true &&
        typeof req.body?.customerPhone === 'string' &&
        req.body.customerPhone.trim()
      ) {
        void notifyWhatsAppTrigger(supabase, 'review_invite', {
          to: req.body.customerPhone.trim(),
          params: [customerName || 'Customer', String(vendor.name || 'FindMyBites'), reviewUrl],
          optedIn: true,
        });
      }

      res.json({
        ok: true,
        reviewUrl,
        orderReference: normalizedOrderRef,
        reviewToken: token,
        expiresAt: new Date(exp).toISOString(),
        orderVerifiedInFindMyBites,
        inviteSource,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to generate review link.');
    }
  });

  // Submit a customer review tied to a verified order, booking, lead, or signed single-use post-order invite link.
  // Always starts as status = 'pending' until approved by an admin (never auto-approved).
  router.post('/reviews', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const optionalUser = await extractOptionalUser(req);
      const clientIp = extractClientIp(req.headers, req.ip);

      const vendorId = sanitizeId(req.body?.vendorId);
      const rawOrderRef = String(req.body?.orderReference || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64);
      const rawReviewToken = String(req.body?.reviewToken || '').trim();
      const rawReviewerPhone = String(req.body?.reviewerPhone || '').trim();
      const reviewerPhoneDigits = normalizePhoneDigitsForMatch(rawReviewerPhone);

      let verifiedOrderRef = rawOrderRef;
      let verificationSource = '';
      let tokenCustomerName = '';
      let tokenJti: string | undefined;
      let orderVerifiedInFindMyBites = false;
      let inviteSource: ReviewInviteSource = 'vendor_unverified_order';

      if (rawReviewToken) {
        // Fails closed with HTTP 503 in production if REVIEW_TOKEN_SECRET is unset or < 32 chars
        const verified = verifyReviewInviteToken(rawReviewToken, vendorId);
        if (!verified.valid) {
          return res.status(400).json({ error: verified.reason });
        }
        const explicitAuthorName = String(req.body?.authorName || verified.customerName || '').trim();
        if (explicitAuthorName.length < 2) {
          return res.status(400).json({
            error: 'Please enter your name (at least 2 characters) to submit a review.',
          });
        }
        if (reviewerPhoneDigits.length < 10 || reviewerPhoneDigits.length > 15) {
          return res.status(400).json({
            error: 'Please enter a valid 10-digit mobile / WhatsApp number used for your order (kept private for moderation only).',
          });
        }
        verifiedOrderRef = verified.orderReference;
        verificationSource = 'post_order_whatsapp_link';
        tokenCustomerName = verified.customerName || '';
        tokenJti = verified.jti;
        orderVerifiedInFindMyBites = verified.orderVerifiedInFindMyBites;
        inviteSource = verified.inviteSource;
      } else {
        if (!optionalUser) {
          return res.status(401).json({
            error: 'Please sign in or use the verified review link sent by your baker after delivery.',
          });
        }
        if (rawOrderRef.length < 3) {
          return res.status(400).json({
            error: 'Please enter your FindMyBites order or booking reference (or open the review link shared after delivery).',
          });
        }
        // Verify against real bookings/orders for this vendor
        const { data: matchedBookings } = await supabase
          .from('bookings')
          .select('id, reference, customer_id, vendor_id')
          .eq('vendor_id', vendorId)
          .limit(200);
        const normRef = rawOrderRef.toLowerCase();
        const foundBooking = (matchedBookings || []).find((b) => {
          const bId = String(b.id || '').toLowerCase();
          const bRef = String(b.reference || '').toLowerCase();
          return bId === normRef || bRef === normRef;
        });

        if (foundBooking) {
          verifiedOrderRef = String(foundBooking.reference || foundBooking.id);
          verificationSource = 'verified_booking_order';
          orderVerifiedInFindMyBites = true;
          inviteSource = 'booking';
        } else {
          // Also check verified leads / quote requests table if present
          const { data: matchedLeads, error: leadsErr } = await supabase
            .from('leads')
            .select('id, lead_code, vendor_id')
            .eq('vendor_id', vendorId)
            .limit(200);
          const foundLead = !leadsErr
            ? (matchedLeads || []).find((l) => {
                const lId = String(l.id || '').toLowerCase();
                const lCode = String((l as Record<string, unknown>).lead_code || '').toLowerCase();
                return lId === normRef || (lCode && lCode === normRef);
              })
            : null;
          if (foundLead) {
            verifiedOrderRef = String(
              (foundLead as Record<string, unknown>).lead_code || foundLead.id
            );
            verificationSource = 'verified_quote_enquiry';
            orderVerifiedInFindMyBites = true;
            inviteSource = 'lead';
          } else {
            return res.status(400).json({
              error:
                'We could not match that order or enquiry reference for this store. Please check your booking reference or ask the vendor for your post-order review link.',
            });
          }
        }
      }

      const actorKey = optionalUser?.uid || `token:${tokenJti || verifiedOrderRef.toLowerCase()}`;
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('review-create-user', actorKey),
        15 * 60,
        5
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many reviews posted. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('review-create-ip', clientIp),
        15 * 60,
        10
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many reviews from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }

      // Check vendor exists & prevent vendor self-review (also fetch whatsapp_number for self-review phone check)
      const { data: vendorRow } = await supabase
        .from('vendors')
        .select('id, owner_id, whatsapp_number')
        .eq('id', vendorId)
        .maybeSingle();
      if (!vendorRow) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (optionalUser && !isRootAdmin(optionalUser) && vendorRow.owner_id === optionalUser.uid) {
        return res.status(403).json({ error: 'Store owners cannot submit reviews for their own listing.' });
      }

      // Enforce single-use token (jti) across ALL reviews (even rejected) AND prevent duplicate non-rejected order references
      const { data: existingReviews, error: existErr } = await supabase
        .from('reviews')
        .select('*')
        .eq('vendor_id', vendorId)
        .limit(300);
      if (existErr) throw new Error(existErr.message);

      if (tokenJti) {
        const usedToken = (existingReviews || []).find((r) => {
          const parsed = parseReviewRowData(r as Record<string, unknown>);
          return parsed.meta.tokenJti && parsed.meta.tokenJti === tokenJti;
        });
        if (usedToken) {
          return res.status(409).json({
            error: 'This single-use review link has already been used.',
          });
        }
      }

      const normVerifiedRef = verifiedOrderRef.trim().toLowerCase();
      const duplicate = (existingReviews || []).find((r) => {
        const parsed = parseReviewRowData(r as Record<string, unknown>);
        return (
          parsed.meta.status !== 'rejected' &&
          parsed.meta.orderReference &&
          parsed.meta.orderReference.trim().toLowerCase() === normVerifiedRef
        );
      });
      if (duplicate) {
        return res.status(409).json({
          error: 'A review has already been submitted for this order reference.',
        });
      }

      const rawComment = String(req.body?.comment || '').trim();
      if (rawComment.length < 10) {
        return res.status(400).json({
          error: 'Please write at least 10 characters about your order experience.',
        });
      }
      assertCleanUserText(rawComment, 'Review comment');

      const ratingNum = Math.round(Number(req.body?.rating));
      if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        return res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
      }

      const suspectedSelfReview =
        reviewerPhoneDigits.length >= 10 &&
        phonesLikelyMatch(reviewerPhoneDigits, vendorRow.whatsapp_number);

      const cleanComment = clampStr(rawComment, 10, 600, rawComment.slice(0, 600));
      const authorName = clampStr(
        req.body?.authorName ||
          tokenCustomerName ||
          optionalUser?.name ||
          optionalUser?.email?.split('@')[0] ||
          'Verified Customer',
        2,
        80,
        'Verified Customer'
      );
      const reviewId = sanitizeId(`rev-${vendorId.slice(0, 24)}-${Date.now()}`, 'rev');
      const meta: ReviewMetadataEnvelope = {
        status: 'pending',
        orderReference: verifiedOrderRef,
        verificationSource,
        orderVerifiedInFindMyBites,
        inviteSource,
        ...(tokenJti ? { tokenJti } : {}),
        ...(reviewerPhoneDigits.length >= 10 ? { reviewerPhone: reviewerPhoneDigits.slice(0, 15) } : {}),
        ...(suspectedSelfReview ? { suspectedSelfReview: true } : {}),
      };
      const encodedComment = encodeReviewCommentWithMeta(cleanComment, meta);

      const row = {
        id: reviewId,
        vendor_id: vendorId,
        author_id: optionalUser?.uid || `verified-order:${normVerifiedRef.slice(0, 48)}`,
        author_name: authorName,
        event_type: clampStr(req.body?.eventType, 2, 60, 'Verified Order'),
        rating: ratingNum,
        comment: encodedComment,
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('reviews').insert(row);
      if (error) throw new Error(error.message);

      res.status(201).json({
        ok: true,
        id: reviewId,
        status: 'pending',
        message: 'Thank you! Your review has been submitted for moderation and will appear once approved.',
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to submit review.');
    }
  });

  // Admin moderation: approve or reject (with reason) + recalculate vendor rating strictly from approved reviews
  router.patch('/reviews/:reviewId/moderate', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const adminUser = req.user!;
      const reviewId = sanitizeId(req.params.reviewId);
      const nextStatus = req.body?.status === 'approved' || req.body?.status === 'rejected'
        ? (req.body.status as 'approved' | 'rejected')
        : null;
      if (!nextStatus) {
        return res.status(400).json({ error: 'Status must be "approved" or "rejected".' });
      }
      const reason = String(req.body?.reason || '').trim().slice(0, 240);
      if (nextStatus === 'rejected' && reason.length < 3) {
        return res.status(400).json({ error: 'Please provide a brief rejection reason.' });
      }

      const { data: existing, error: fetchErr } = await supabase
        .from('reviews')
        .select('*')
        .eq('id', reviewId)
        .maybeSingle();
      if (fetchErr) throw new Error(fetchErr.message);
      if (!existing) return res.status(404).json({ error: 'Review not found.' });

      const { cleanComment, meta } = parseReviewRowData(existing as Record<string, unknown>);
      const nextMeta: ReviewMetadataEnvelope = {
        ...meta,
        status: nextStatus,
        moderationReason: reason || (nextStatus === 'approved' ? 'Verified order review approved' : ''),
        moderatedBy: adminUser.email || adminUser.uid,
        moderatedAt: new Date().toISOString(),
      };

      const encodedComment = encodeReviewCommentWithMeta(cleanComment, nextMeta);
      const { error: updErr } = await supabase
        .from('reviews')
        .update({ comment: encodedComment })
        .eq('id', reviewId);
      if (updErr) throw new Error(updErr.message);

      const vendorId = String(existing.vendor_id || '');
      const stats = vendorId ? await recalculateVendorRating(supabase, vendorId) : { rating: 0, reviewCount: 0 };

      await recordAdminAuditLog(supabase, adminUser, {
        action: `review_${nextStatus}`,
        targetType: 'review',
        targetId: reviewId,
        targetLabel: String(existing.author_name || reviewId),
        details: `vendorId=${vendorId}; status=${nextStatus}; reason=${reason || 'none'}`,
      });

      res.json({
        ok: true,
        id: reviewId,
        status: nextStatus,
        vendorRating: stats.rating,
        vendorReviewCount: stats.reviewCount,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to moderate review.');
    }
  });

  // Vendor public reply: one public reply per approved review (vendors cannot edit or delete customer reviews)
  router.post('/reviews/:reviewId/reply', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const reviewId = sanitizeId(req.params.reviewId);
      const rawReply = String(req.body?.reply || '').trim();
      if (rawReply.length < 5 || rawReply.length > 500) {
        return res.status(400).json({ error: 'Reply must be between 5 and 500 characters.' });
      }
      assertCleanUserText(rawReply, 'Vendor reply');

      const { data: existing, error: fetchErr } = await supabase
        .from('reviews')
        .select('*')
        .eq('id', reviewId)
        .maybeSingle();
      if (fetchErr) throw new Error(fetchErr.message);
      if (!existing) return res.status(404).json({ error: 'Review not found.' });

      const vendorId = String(existing.vendor_id || '');
      const { data: vendor } = await supabase
        .from('vendors')
        .select('id, owner_id, name')
        .eq('id', vendorId)
        .maybeSingle();
      if (!vendor) return res.status(404).json({ error: 'Storefront not found.' });
      if (!admin && vendor.owner_id !== user.uid) {
        return res.status(403).json({ error: 'Only the store owner can reply to reviews on this listing.' });
      }

      const { cleanComment, meta } = parseReviewRowData(existing as Record<string, unknown>);
      if (meta.status !== 'approved') {
        return res.status(400).json({ error: 'You can only reply to approved public reviews.' });
      }
      if (meta.vendorReply && meta.vendorReply.trim().length > 0) {
        return res.status(409).json({ error: 'You have already posted a public reply to this review.' });
      }

      const nextMeta: ReviewMetadataEnvelope = {
        ...meta,
        vendorReply: rawReply,
        vendorRepliedAt: new Date().toISOString(),
        vendorRepliedBy: user.uid,
      };
      const encodedComment = encodeReviewCommentWithMeta(cleanComment, nextMeta);
      const { error: updErr } = await supabase
        .from('reviews')
        .update({ comment: encodedComment })
        .eq('id', reviewId);
      if (updErr) throw new Error(updErr.message);

      res.json({
        ok: true,
        id: reviewId,
        vendorReply: rawReply,
        vendorRepliedAt: formatDateLabel(nextMeta.vendorRepliedAt),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to post vendor reply.');
    }
  });

  // Delete review: strictly Admin or original Customer Author ONLY (never vendor owner)
  router.delete('/reviews/:reviewId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const reviewId = sanitizeId(req.params.reviewId);
      const { data: existing } = await supabase
        .from('reviews')
        .select('author_id, author_name, vendor_id, rating, comment')
        .eq('id', reviewId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Review not found.' });
      if (!admin && existing.author_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied. Vendors cannot delete customer reviews.' });
      }
      const { meta: prevMeta } = parseReviewRowData(existing as Record<string, unknown>);
      const { error } = await supabase.from('reviews').delete().eq('id', reviewId);
      if (error) throw new Error(error.message);
      const vendorId = String(existing.vendor_id || '');
      const stats = vendorId
        ? await recalculateVendorRating(supabase, vendorId)
        : { rating: 0, reviewCount: 0 };
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'review_deleted',
          targetType: 'review',
          targetId: reviewId,
          targetLabel: String(existing.author_name || reviewId),
          details: `vendorId=${vendorId}; rating=${Number(existing.rating || 0)}; prevStatus=${prevMeta.status || 'approved'}; orderRef=${prevMeta.orderReference || 'none'}`,
        });
      }
      res.json({
        ok: true,
        id: reviewId,
        vendorRating: stats.rating,
        vendorReviewCount: stats.reviewCount,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete review.');
    }
  });

  // --- EVENT REQUESTS & QUOTES ---
  router.get('/event-requests/open', requireAuth, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('event_requests')
        .select('*')
        .eq('status', 'open')
        .neq('occasion', 'Store Report')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load open event requests.');
    }
  });

  router.get('/event-requests/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('event_requests')
        .select('*')
        .eq('customer_id', req.user!.uid)
        .neq('occasion', 'Store Report')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load your event requests.');
    }
  });

  router.get('/event-requests/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('event_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all event requests.');
    }
  });

  router.post('/event-requests', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('event-req-user', user.uid),
        15 * 60,
        10
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many event requests posted. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('event-req-ip', clientIp),
        15 * 60,
        20
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many requests from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }
      const input = (req.body || {}) as Record<string, unknown>;
      assertCleanUserText(input.details, 'Event details');
      const requestId = sanitizeId(`req-${Date.now()}`, 'req');
      const rawOccasion = clampStr(input.occasion, 2, 60, 'Celebration');
      const safeOccasion =
        rawOccasion.toLowerCase() === 'store report' ? 'Celebration' : rawOccasion;
      const categories = Array.isArray(input.categories)
        ? input.categories
            .map((c) => stripHtmlAndControl(String(c)).slice(0, 80))
            .filter((c) => c && c.toLowerCase() !== 'store report')
            .slice(0, 4)
        : ['Bakers & Cakes'];
      const nowIso = new Date().toISOString();
      const row = {
        id: requestId,
        customer_id: user.uid,
        customer_name: clampStr(
          (String(input.customerName || user.name || user.email?.split('@')[0] || 'Host')).split(' ')[0],
          1,
          80,
          'Host'
        ),
        occasion: safeOccasion,
        categories: categories.length > 0 ? categories : ['Bakers & Cakes'],
        country: clampStr(input.country, 2, 60, 'India'),
        state: clampStr(input.state, 2, 80, 'Telangana'),
        city: clampStr(input.city, 2, 80, 'Hyderabad'),
        event_date: clampStr(input.eventDate, 6, 30, '2026-12-20'),
        guests: Math.max(1, Math.min(100000, Math.round(Number(input.guests) || 50))),
        budget_usd: Math.max(0, Math.min(500000, Number(input.budgetUsd) || 0)),
        details: clampStr(input.details, 5, 800, 'Looking for quotes from local vendors.'),
        status: 'open',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { error } = await supabase.from('event_requests').insert(row);
      if (error) throw new Error(error.message);
      void sendAdminAlert({
        kind: 'new_event_request',
        title: `New Event Request (${requestId}) — ${row.occasion}`,
        lines: [
          `Ref: ${requestId}`,
          `Vendor: Event Board (${row.categories.join(', ')})`,
          `City: ${row.city}`,
          `Item: ${row.occasion}`,
          `Date: ${row.event_date}`,
        ],
        url: 'https://www.findmybites.com/?admin=leads',
      });
      res.status(201).json({ id: requestId });
    } catch (err) {
      handleApiError(res, err, 'Failed to post event request.');
    }
  });

  router.patch('/event-requests/:requestId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId(req.params.requestId);
      const status = req.body?.status === 'open' ? 'open' : 'closed';

      const { data: existing } = await supabase
        .from('event_requests')
        .select('customer_id, status')
        .eq('id', requestId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event request not found.' });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      if (!admin && status !== 'closed') {
        return res.status(403).json({ error: 'Only admins can reopen closed requests.' });
      }
      const { error } = await supabase
        .from('event_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', requestId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'event_request_updated',
          targetType: 'event_request',
          targetId: requestId,
          details: `status=${status}`,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to update event request.');
    }
  });

  router.delete('/event-requests/:requestId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId(req.params.requestId);

      const { data: existing } = await supabase
        .from('event_requests')
        .select('customer_id, occasion')
        .eq('id', requestId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event request not found.' });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      const { error } = await supabase.from('event_requests').delete().eq('id', requestId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: 'event_request_deleted',
          targetType: 'event_request',
          targetId: requestId,
          targetLabel: String(existing.occasion || requestId),
          details: 'Event request permanently deleted',
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete event request.');
    }
  });

  router.get('/event-requests/:requestId/quotes', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId(req.params.requestId);

      let query = supabase
        .from('event_quotes')
        .select('*')
        .eq('request_id', requestId)
        .order('created_at', { ascending: false });

      if (!admin) {
        query = query.or(`request_customer_id.eq.${user.uid},vendor_owner_id.eq.${user.uid}`);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rawQuotes = (data || []) as Array<Record<string, unknown>>;
      const quoteVendorIds = Array.from(
        new Set(rawQuotes.map((r) => String(r.vendor_id || '')).filter(Boolean))
      );
      let leadModeMasterEnabled = true;
      const leadModeByVendorId = new Map<string, boolean>();
      if (!admin && quoteVendorIds.length > 0) {
        const [{ data: leadCtrl }, { data: vRows }] = await Promise.all([
          supabase.from('site_settings').select('promo_enabled').eq('id', 'lead_controls').maybeSingle(),
          supabase.from('vendors').select('id, owner_id, custom_links').in('id', quoteVendorIds),
        ]);
        leadModeMasterEnabled = leadCtrl ? Boolean(leadCtrl.promo_enabled) : true;
        for (const vr of (vRows || []) as Array<Record<string, unknown>>) {
          const ext = extractGbpAndCustomLinks(vr.custom_links);
          const leadOn = leadModeMasterEnabled && ext.orderingConfig?.leadModeEnabled !== false;
          leadModeByVendorId.set(String(vr.id), leadOn);
        }
      }
      const quotes = rawQuotes.map((r) => {
        const q = rowToEventQuote(r);
        const isVendorOwner = String(r.vendor_owner_id || '') === user.uid;
        if (!admin && !isVendorOwner && leadModeByVendorId.get(q.vendorId) === true) {
          return { ...q, vendorWhatsapp: '' };
        }
        return q;
      });
      res.json({ quotes });
    } catch (err) {
      handleApiError(res, err, 'Failed to load quotes.');
    }
  });

  router.post('/event-requests/:requestId/quotes', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const clientIp = extractClientIp(req.headers, req.ip);

      const userRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('event-quote-user', user.uid),
        15 * 60,
        15
      );
      if (!userRl.allowed) {
        return res.status(429).json({
          error: `Too many quotes sent. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: userRl.retryAfterSeconds,
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('event-quote-ip', clientIp),
        15 * 60,
        25
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many quotes sent from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds,
        });
      }

      const requestId = sanitizeId(req.params.requestId);

      const { data: parentReq } = await supabase
        .from('event_requests')
        .select('id, customer_id, status, occasion')
        .eq('id', requestId)
        .maybeSingle();
      if (!parentReq || parentReq.status !== 'open' || parentReq.occasion === 'Store Report') {
        return res.status(400).json({ error: 'This event request is no longer open.' });
      }

      const vendorInput = (req.body?.vendor || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(vendorInput.id || req.body?.vendorId || '');
      if (!vendorId) {
        return res.status(400).json({ error: 'A valid vendorId is required to send a quote.' });
      }

      const [{ data: vendorRow, error: vendorErr }, { data: quoteLeadCtrl }] = await Promise.all([
        supabase
          .from('vendors')
          .select('id, owner_id, name, slug, whatsapp_number, custom_links')
          .eq('id', vendorId)
          .maybeSingle(),
        supabase
          .from('site_settings')
          .select('promo_enabled')
          .eq('id', 'lead_controls')
          .maybeSingle(),
      ]);
      if (vendorErr) throw new Error(vendorErr.message);
      if (!vendorRow) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (String(vendorRow.owner_id || '') !== user.uid) {
        return res.status(403).json({ error: 'You can only send quotes from a storefront you own.' });
      }

      if (typeof req.body?.message === 'string') {
        assertCleanUserText(req.body.message, 'Quote message');
        const quoteLeadMasterOn = quoteLeadCtrl ? Boolean(quoteLeadCtrl.promo_enabled) : true;
        const quoteVendorExtracted = extractGbpAndCustomLinks(vendorRow.custom_links);
        const quoteStoreLeadModeOn =
          quoteLeadMasterOn && quoteVendorExtracted.orderingConfig?.leadModeEnabled !== false;
        if (quoteStoreLeadModeOn) {
          const quoteHit = findPhoneOrContactMatch(req.body.message);
          if (quoteHit) {
            return res
              .status(400)
              .json({ error: formatVendorContactBlockMessage(quoteHit, 'Quote message') });
          }
        }
      }

      const storedVendorName = clampStr(vendorRow.name, 2, 100, 'Vendor');
      const storedVendorSlug = sanitizeSlug(vendorRow.slug || storedVendorName);
      const storedVendorWhatsapp = sanitizeDigits(vendorRow.whatsapp_number);
      const quoteId = sanitizeId(`q-${vendorId.slice(0, 24)}-${Date.now()}`, 'q');
      const row = {
        id: quoteId,
        request_id: requestId,
        request_customer_id: String(parentReq.customer_id),
        vendor_owner_id: user.uid,
        vendor_id: String(vendorRow.id),
        vendor_name: storedVendorName,
        vendor_slug: storedVendorSlug,
        vendor_whatsapp: storedVendorWhatsapp,
        price_usd: Math.max(1, Math.min(500000, Number(req.body?.priceUsd) || 1)),
        message: clampStr(req.body?.message, 5, 600, 'We would love to cater/decorate your event!'),
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('event_quotes').insert(row);
      if (error) throw new Error(error.message);
      res.status(201).json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to send quote.');
    }
  });

  // --- VENDOR METRICS ---
  router.get('/metrics/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from('vendor_metrics').select('*').limit(500);
      if (error) throw new Error(error.message);
      res.json({
        metrics: (data || []).map((d) => ({
          vendorId: String(d.vendor_id),
          views: Number(d.views) || 0,
          whatsappClicks: Number(d.whatsapp_clicks) || 0,
          shares: Number(d.shares) || 0,
        })),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load metrics.');
    }
  });

  router.get('/metrics/:vendorId', async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId(req.params.vendorId);
      const { data } = await supabase
        .from('vendor_metrics')
        .select('*')
        .eq('vendor_id', vendorId)
        .maybeSingle();
      res.json({
        metric: {
          vendorId,
          views: Number(data?.views) || 0,
          whatsappClicks: Number(data?.whatsapp_clicks) || 0,
          shares: Number(data?.shares) || 0,
        },
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load vendor metric.');
    }
  });

  router.post('/metrics/:vendorId/increment', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('metrics-inc', clientIp),
        10 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: 'Rate limit exceeded for metric updates.',
          retryAfterSeconds: rl.retryAfterSeconds,
        });
      }

      const vendorId = sanitizeId(req.params.vendorId);
      const field = req.body?.field;
      if (field !== 'views' && field !== 'whatsappClicks' && field !== 'shares') {
        return res.status(400).json({ error: 'Invalid metric field.' });
      }
      const { data: vendorRow } = await supabase
        .from('vendors')
        .select('id')
        .eq('id', vendorId)
        .maybeSingle();
      if (!vendorRow) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      const { data: existing } = await supabase
        .from('vendor_metrics')
        .select('views, whatsapp_clicks, shares')
        .eq('vendor_id', vendorId)
        .maybeSingle();

      const nextViews = (Number(existing?.views) || 0) + (field === 'views' ? 1 : 0);
      const nextWa =
        (Number(existing?.whatsapp_clicks) || 0) + (field === 'whatsappClicks' ? 1 : 0);
      const nextShares = (Number(existing?.shares) || 0) + (field === 'shares' ? 1 : 0);

      await supabase.from('vendor_metrics').upsert(
        {
          vendor_id: vendorId,
          views: nextViews,
          whatsapp_clicks: nextWa,
          shares: nextShares,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vendor_id' }
      );
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  // --- SITE SETTINGS ---
  const DEFAULT_COMMISSION_POLICY = APPROVED_OFFER_TEXT;

  function parseCommissionNumericRow(rawJson: unknown): {
    freeCommissionPercent: number;
    businessCommissionPercent: number;
    payoutDelayDays: number;
  } {
    const fallback = {
      freeCommissionPercent: 0,
      businessCommissionPercent: 0,
      payoutDelayDays: 0,
    };
    if (typeof rawJson !== 'string' || !rawJson.trim()) return fallback;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const toSafeNum = (val: unknown): number => {
        const n = Number(val);
        if (!Number.isFinite(n) || n < 0 || n > 30) return 0;
        return Math.round(n * 100) / 100;
      };
      return {
        freeCommissionPercent: toSafeNum(parsed.freeCommissionPercent),
        businessCommissionPercent: toSafeNum(parsed.businessCommissionPercent),
        payoutDelayDays: toSafeNum(parsed.payoutDelayDays),
      };
    } catch {
      return fallback;
    }
  }

  function validateCommissionNumberField(
    raw: unknown,
    fieldLabel: string
  ): { ok: true; value: number } | { ok: false; error: string } {
    if (raw === undefined || raw === null || raw === '') {
      return { ok: true, value: 0 };
    }
    const str = String(raw).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      return {
        ok: false,
        error: `${fieldLabel} must be a number between 0 and 30 with at most 2 decimal places.`,
      };
    }
    const n = Number(str);
    if (!Number.isFinite(n) || n < 0 || n > 30) {
      return {
        ok: false,
        error: `${fieldLabel} must be between 0 and 30 (at most 2 decimal places).`,
      };
    }
    return { ok: true, value: Math.round(n * 100) / 100 };
  }

  router.get('/site-settings', async (req, res) => {
    try {
      const supabase = getSupabase();
      let isAdminCaller = false;
      try {
        const rawHeader = req.headers.authorization;
        const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
        if (header && header.startsWith('Bearer ')) {
          const decoded = await verifyFirebaseIdToken(header.slice('Bearer '.length).trim());
          isAdminCaller = isRootAdmin(decoded);
        }
      } catch {
        isAdminCaller = false;
      }

      const { data: rows } = await supabase
        .from('site_settings')
        .select('*')
        .in('id', [
          'global',
          'contact_info',
          'payment_controls',
          'commission_controls',
          'lead_controls',
          'discovery_controls',
        ]);
      const list = (rows || []) as Array<Record<string, unknown>>;
      const data = list.find((r) => r.id === 'global');
      const contactRow = list.find((r) => r.id === 'contact_info');
      const paymentRow = list.find((r) => r.id === 'payment_controls');
      const commissionRow = list.find((r) => r.id === 'commission_controls');
      const leadRow = list.find((r) => r.id === 'lead_controls');
      const discoveryRow = list.find((r) => r.id === 'discovery_controls');
      if (!data && !contactRow && !paymentRow && !commissionRow && !leadRow && !discoveryRow) {
        return res.json({ settings: null });
      }
      const commissionNums = parseCommissionNumericRow(commissionRow?.site_keywords);
      const leadCfg = parseLeadSettingsRow(leadRow);
      const discoveryCfg = parseDiscoverySettingsJson(discoveryRow?.site_keywords);
      const commissionPolicyText = normalizeOfferPolicyText(
        commissionRow && typeof commissionRow.site_description === 'string'
          ? commissionRow.site_description
          : undefined
      );

      let grievanceOfficerName = '';
      let grievanceOfficerAddress = '';
      if (contactRow && typeof contactRow.site_keywords === 'string' && contactRow.site_keywords.trim()) {
        try {
          const parsed = JSON.parse(contactRow.site_keywords) as Record<string, unknown>;
          if (typeof parsed.grievanceOfficerName === 'string') {
            grievanceOfficerName = parsed.grievanceOfficerName.trim();
          }
          if (typeof parsed.grievanceOfficerAddress === 'string') {
            grievanceOfficerAddress = parsed.grievanceOfficerAddress.trim();
          }
        } catch {
          // ignore malformed legacy value
        }
      }

      if (isAdminCaller) {
        res.setHeader?.('Cache-Control', 'no-store');
      }

      res.json({
        settings: {
          requireVendorApproval: Boolean(data?.require_vendor_approval),
          snowfallEnabled: data ? Boolean(data.snowfall_enabled) : true,
          promoEnabled: Boolean(data?.promo_enabled),
          promoText: String(data?.promo_text || ''),
          promoCtaLabel: String(data?.promo_cta_label || ''),
          siteTitle: String(data?.site_title || ''),
          siteDescription: String(data?.site_description || ''),
          siteKeywords: String(data?.site_keywords || ''),
          razorpayLive: Boolean(paymentRow?.promo_enabled),
          ...(paymentRow && typeof paymentRow.site_title === 'string' && paymentRow.site_title.trim()
            ? { manualUpiId: paymentRow.site_title.trim() }
            : {}),
          ...(paymentRow &&
          typeof paymentRow.site_description === 'string' &&
          paymentRow.site_description.trim()
            ? { manualUpiMerchantName: paymentRow.site_description.trim() }
            : {}),
          ...(paymentRow && typeof paymentRow.promo_text === 'string' && paymentRow.promo_text.trim()
            ? { manualUpiQrUrl: paymentRow.promo_text.trim() }
            : { manualUpiQrUrl: '' }),
          businessName: discoveryCfg.businessName || DEFAULT_BUSINESS_NAME,
          ...(contactRow && typeof contactRow.site_title === 'string' && contactRow.site_title.trim()
            ? { contactEmail: contactRow.site_title.trim() }
            : {}),
          ...(contactRow &&
          typeof contactRow.site_description === 'string' &&
          contactRow.site_description.trim()
            ? { contactPhone: normalizeOfficialSupportPhone(contactRow.site_description.trim()) }
            : { contactPhone: DEFAULT_SUPPORT_PHONE }),
          ...(grievanceOfficerName ? { grievanceOfficerName } : {}),
          ...(grievanceOfficerAddress ? { grievanceOfficerAddress } : {}),
          googleBusinessProfileUrl: discoveryCfg.googleBusinessProfileUrl,
          googleReviewUrl: discoveryCfg.googleReviewUrl,
          instagramUrl: discoveryCfg.instagramUrl,
          facebookUrl: discoveryCfg.facebookUrl,
          youtubeUrl: discoveryCfg.youtubeUrl,
          linkedinUrl: discoveryCfg.linkedinUrl,
          whatsappBusinessUrl: discoveryCfg.whatsappBusinessUrl,
          googleSiteVerification: discoveryCfg.googleSiteVerification,
          bingSiteVerification: discoveryCfg.bingSiteVerification,
          appleDomainVerification: discoveryCfg.appleDomainVerification,
          commissionPolicyText,
          leadModeMasterEnabled: leadCfg.leadModeMasterEnabled,
          allowDirectOrderingOnLeadMode: leadCfg.allowDirectOrderingOnLeadMode,
          leadUnlockMode: leadCfg.leadUnlockMode,
          leadRoutingMode: leadCfg.leadRoutingMode,
          leadAutoSendMinutes: leadCfg.leadAutoSendMinutes,
          leadDashboardUrl: leadCfg.leadDashboardUrl,
          leadRetentionDays: leadCfg.leadRetentionDays,
          stampRetentionMonths: leadCfg.stampRetentionMonths,
          ...(isAdminCaller
            ? {
                freeCommissionPercent: commissionNums.freeCommissionPercent,
                businessCommissionPercent: commissionNums.businessCommissionPercent,
                payoutDelayDays: commissionNums.payoutDelayDays,
                onlineCheckoutCommissionMode: Boolean(commissionRow?.promo_enabled),
                leadReminderTemplate: leadCfg.leadReminderTemplate,
                updatedBy: typeof data?.updated_by === 'string' ? data.updated_by : undefined,
              }
            : {}),
        },
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load site settings.');
    }
  });

  router.put('/site-settings', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const s = (req.body || {}) as Record<string, unknown>;
      const nowIso = new Date().toISOString();

      // Validate contact email & manual UPI handle before writing
      if (typeof s.contactEmail === 'string' && s.contactEmail.trim()) {
        if (!SAFE_EMAIL_RE.test(s.contactEmail.trim())) {
          return res.status(400).json({ error: 'Please enter a valid support email address.' });
        }
      }
      if (typeof s.manualUpiId === 'string' && s.manualUpiId.trim()) {
        if (!SAFE_UPI_RE.test(s.manualUpiId.trim())) {
          return res.status(400).json({
            error: 'Manual UPI ID must be in valid handle@bank format (e.g. findmybites@okaxis).',
          });
        }
      }
      if (typeof s.manualUpiQrUrl === 'string' && s.manualUpiQrUrl.trim()) {
        const rawQrCheck = s.manualUpiQrUrl.trim();
        if (!rawQrCheck.startsWith('data:image/') && !/^https:\/\//i.test(rawQrCheck)) {
          return res.status(400).json({
            error: 'UPI QR URL must be an HTTPS link or an uploaded image.',
          });
        }
      }

      // Validate commission settings (0 to 30, at most 2 decimals — prep only, not wired to payments)
      const hasCommissionPayload =
        typeof s.commissionPolicyText === 'string' ||
        s.freeCommissionPercent !== undefined ||
        s.businessCommissionPercent !== undefined ||
        s.payoutDelayDays !== undefined ||
        typeof s.onlineCheckoutCommissionMode === 'boolean';

      let validatedFreeComm = 0;
      let validatedBizComm = 0;
      let validatedPayoutDelay = 0;
      let validatedPolicyText = DEFAULT_COMMISSION_POLICY;
      let validatedCommissionMode = false;

      if (hasCommissionPayload) {
        const freeCheck = validateCommissionNumberField(
          s.freeCommissionPercent,
          'Free plan commission (%)'
        );
        if (!freeCheck.ok) return res.status(400).json({ error: freeCheck.error });
        const bizCheck = validateCommissionNumberField(
          s.businessCommissionPercent,
          'Business plan commission (%)'
        );
        if (!bizCheck.ok) return res.status(400).json({ error: bizCheck.error });
        const delayCheck = validateCommissionNumberField(
          s.payoutDelayDays,
          'Payout delay (days)'
        );
        if (!delayCheck.ok) return res.status(400).json({ error: delayCheck.error });

        validatedFreeComm = freeCheck.value;
        validatedBizComm = bizCheck.value;
        validatedPayoutDelay = delayCheck.value;
        validatedPolicyText = clampStr(
          s.commissionPolicyText,
          10,
          300,
          DEFAULT_COMMISSION_POLICY
        );
        validatedCommissionMode = Boolean(s.onlineCheckoutCommissionMode);
      }

      // Validate discovery settings (https-only URLs, support-number wa.me link, public Google profile/review URLs, verification meta content)
      const hasDiscoveryPayload =
        typeof s.businessName === 'string' ||
        typeof s.googleBusinessProfileUrl === 'string' ||
        typeof s.googleReviewUrl === 'string' ||
        typeof s.instagramUrl === 'string' ||
        typeof s.facebookUrl === 'string' ||
        typeof s.youtubeUrl === 'string' ||
        typeof s.linkedinUrl === 'string' ||
        typeof s.whatsappBusinessUrl === 'string' ||
        typeof s.googleSiteVerification === 'string' ||
        typeof s.bingSiteVerification === 'string' ||
        typeof s.appleDomainVerification === 'string';

      let validatedDiscovery = {
        businessName: DEFAULT_BUSINESS_NAME,
        googleBusinessProfileUrl: '',
        googleReviewUrl: '',
        instagramUrl: '',
        facebookUrl: '',
        youtubeUrl: '',
        linkedinUrl: '',
        whatsappBusinessUrl: '',
        googleSiteVerification: '',
        bingSiteVerification: '',
        appleDomainVerification: '',
      };

      if (hasDiscoveryPayload) {
        const effectiveContactPhone =
          typeof s.contactPhone === 'string' && s.contactPhone.trim()
            ? normalizeOfficialSupportPhone(s.contactPhone.trim())
            : DEFAULT_SUPPORT_PHONE;
        const gbpCheck = validateGoogleBusinessProfileUrl(s.googleBusinessProfileUrl);
        if (!gbpCheck.ok) return res.status(400).json({ error: gbpCheck.error });
        const reviewCheck = validateGoogleReviewUrl(s.googleReviewUrl);
        if (!reviewCheck.ok) return res.status(400).json({ error: reviewCheck.error });
        const igCheck = validateHttpsUrl(s.instagramUrl, 'Instagram URL');
        if (!igCheck.ok) return res.status(400).json({ error: igCheck.error });
        const fbCheck = validateHttpsUrl(s.facebookUrl, 'Facebook Page URL');
        if (!fbCheck.ok) return res.status(400).json({ error: fbCheck.error });
        const ytCheck = validateHttpsUrl(s.youtubeUrl, 'YouTube URL');
        if (!ytCheck.ok) return res.status(400).json({ error: ytCheck.error });
        const liCheck = validateHttpsUrl(s.linkedinUrl, 'LinkedIn URL');
        if (!liCheck.ok) return res.status(400).json({ error: liCheck.error });
        const waCheck = validateSupportWhatsAppBusinessUrl(
          s.whatsappBusinessUrl,
          effectiveContactPhone
        );
        if (!waCheck.ok) return res.status(400).json({ error: waCheck.error });

        const googleVerCheck = sanitizeVerificationMetaContent(
          s.googleSiteVerification,
          'Google Search Console meta tag content'
        );
        if (!googleVerCheck.ok) return res.status(400).json({ error: googleVerCheck.error });
        const bingVerCheck = sanitizeVerificationMetaContent(
          s.bingSiteVerification,
          'Bing Webmaster meta tag content'
        );
        if (!bingVerCheck.ok) return res.status(400).json({ error: bingVerCheck.error });
        const appleVerCheck = sanitizeVerificationMetaContent(
          s.appleDomainVerification,
          'Apple domain verification'
        );
        if (!appleVerCheck.ok) return res.status(400).json({ error: appleVerCheck.error });

        validatedDiscovery = {
          businessName: clampStr(s.businessName, 2, 80, DEFAULT_BUSINESS_NAME),
          googleBusinessProfileUrl: gbpCheck.value,
          googleReviewUrl: reviewCheck.value,
          instagramUrl: igCheck.value,
          facebookUrl: fbCheck.value,
          youtubeUrl: ytCheck.value,
          linkedinUrl: liCheck.value,
          whatsappBusinessUrl: waCheck.value,
          googleSiteVerification: googleVerCheck.value,
          bingSiteVerification: bingVerCheck.value,
          appleDomainVerification: appleVerCheck.value,
        };
      }

      const row = {
        id: 'global',
        require_vendor_approval: Boolean(s.requireVendorApproval),
        snowfall_enabled: Boolean(s.snowfallEnabled),
        promo_enabled: Boolean(s.promoEnabled),
        promo_text: clampStr(s.promoText, 0, 200, ''),
        promo_cta_label: clampStr(s.promoCtaLabel, 0, 60, ''),
        site_title: clampStr(s.siteTitle, 5, 120, 'FindMyBites x PimpMyParty'),
        site_description: clampStr(s.siteDescription, 10, 240, 'Local food and event marketplace'),
        site_keywords: clampStr(s.siteKeywords, 0, 400, ''),
        updated_by: req.user!.uid,
        updated_at: nowIso,
      };
      const { error } = await supabase
        .from('site_settings')
        .upsert(row, { onConflict: 'id' });
      if (error) throw new Error(error.message);

      if (
        typeof s.contactEmail === 'string' ||
        typeof s.contactPhone === 'string' ||
        typeof s.grievanceOfficerName === 'string' ||
        typeof s.grievanceOfficerAddress === 'string'
      ) {
        const contactEmail = clampStr(s.contactEmail, 3, 120, 'hello@findmybites.com');
        const contactPhone = normalizeOfficialSupportPhone(
          clampStr(s.contactPhone, 5, 40, DEFAULT_SUPPORT_PHONE)
        );
        const grievanceOfficerName = clampStr(s.grievanceOfficerName, 0, 120, '');
        const grievanceOfficerAddress = clampStr(s.grievanceOfficerAddress, 0, 300, '');
        const grievanceJson =
          grievanceOfficerName || grievanceOfficerAddress
            ? JSON.stringify({
                grievanceOfficerName,
                grievanceOfficerAddress,
              })
            : '';
        const { error: contactErr } = await supabase.from('site_settings').upsert(
          {
            id: 'contact_info',
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: false,
            promo_text: '',
            promo_cta_label: '',
            site_title: contactEmail,
            site_description: contactPhone,
            site_keywords: grievanceJson,
            updated_by: req.user!.uid,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
        if (contactErr) throw new Error(contactErr.message);
      }

      if (
        typeof s.razorpayLive === 'boolean' ||
        typeof s.manualUpiId === 'string' ||
        typeof s.manualUpiMerchantName === 'string' ||
        typeof s.manualUpiQrUrl === 'string'
      ) {
        let manualUpiQrUrl = '';
        if (typeof s.manualUpiQrUrl === 'string' && s.manualUpiQrUrl.trim()) {
          const rawQr = s.manualUpiQrUrl.trim();
          if (rawQr.startsWith('data:image/')) {
            const uploaded = await uploadDataUrlIfNeeded(supabase, rawQr, 'site-settings/upi-qr');
            manualUpiQrUrl = uploaded || '';
          } else if (/^https:\/\//i.test(rawQr)) {
            manualUpiQrUrl = rawQr.slice(0, 500);
          }
        }
        const manualUpiId = clampStr(s.manualUpiId, 0, 120, 'findmybites@upi');
        const manualUpiMerchantName = clampStr(s.manualUpiMerchantName, 0, 80, 'FindMyBites');
        const { error: paymentErr } = await supabase.from('site_settings').upsert(
          {
            id: 'payment_controls',
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: Boolean(s.razorpayLive),
            promo_text: manualUpiQrUrl,
            promo_cta_label: '',
            site_title: manualUpiId,
            site_description: manualUpiMerchantName,
            site_keywords: '',
            updated_by: req.user!.uid,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
        if (paymentErr) throw new Error(paymentErr.message);
      }

      if (hasCommissionPayload) {
        const { data: prevCommRow } = await supabase
          .from('site_settings')
          .select('site_description, site_keywords, promo_enabled')
          .eq('id', 'commission_controls')
          .maybeSingle();

        const prevNums = parseCommissionNumericRow(prevCommRow?.site_keywords);
        const prevPolicy =
          typeof prevCommRow?.site_description === 'string' && prevCommRow.site_description.trim()
            ? prevCommRow.site_description.trim()
            : DEFAULT_COMMISSION_POLICY;
        const prevMode = Boolean(prevCommRow?.promo_enabled);

        const { error: commErr } = await supabase.from('site_settings').upsert(
          {
            id: 'commission_controls',
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: validatedCommissionMode,
            promo_text: '',
            promo_cta_label: '',
            site_title: 'commission_controls',
            site_description: validatedPolicyText,
            site_keywords: JSON.stringify({
              freeCommissionPercent: validatedFreeComm,
              businessCommissionPercent: validatedBizComm,
              payoutDelayDays: validatedPayoutDelay,
            }),
            updated_by: req.user!.uid,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
        if (commErr) throw new Error(commErr.message);

        const diffs: string[] = [];
        if (prevNums.freeCommissionPercent !== validatedFreeComm) {
          diffs.push(`free%=${prevNums.freeCommissionPercent}->${validatedFreeComm}`);
        }
        if (prevNums.businessCommissionPercent !== validatedBizComm) {
          diffs.push(`business%=${prevNums.businessCommissionPercent}->${validatedBizComm}`);
        }
        if (prevNums.payoutDelayDays !== validatedPayoutDelay) {
          diffs.push(`payoutDelayDays=${prevNums.payoutDelayDays}->${validatedPayoutDelay}`);
        }
        if (prevMode !== validatedCommissionMode) {
          diffs.push(`commissionMode=${prevMode}->${validatedCommissionMode}`);
        }
        if (prevPolicy !== validatedPolicyText) {
          diffs.push(`policyTextUpdated`);
        }

        if (diffs.length > 0 || !prevCommRow) {
          await recordAdminAuditLog(supabase, req.user, {
            action: 'commission_settings_updated',
            targetType: 'site_settings',
            targetId: 'commission_controls',
            targetLabel: 'Commission Controls',
            details:
              diffs.length > 0
                ? diffs.join(' · ')
                : `free%=${validatedFreeComm} · business%=${validatedBizComm} · payoutDelayDays=${validatedPayoutDelay} · commissionMode=${validatedCommissionMode}`,
          });
        }
      }

      const hasLeadPayload =
        typeof s.leadModeMasterEnabled === 'boolean' ||
        typeof s.allowDirectOrderingOnLeadMode === 'boolean' ||
        typeof s.leadUnlockMode === 'string' ||
        typeof s.leadRoutingMode === 'string' ||
        s.leadAutoSendMinutes !== undefined ||
        typeof s.leadReminderTemplate === 'string' ||
        typeof s.leadDashboardUrl === 'string' ||
        s.leadRetentionDays !== undefined ||
        s.stampRetentionMonths !== undefined;

      if (hasLeadPayload) {
        const { data: prevLeadRow } = await supabase
          .from('site_settings')
          .select('*')
          .eq('id', 'lead_controls')
          .maybeSingle();
        const prevLeadCfg = parseLeadSettingsRow(prevLeadRow as Record<string, unknown> | null);

        const rawUnlock = typeof s.leadUnlockMode === 'string' ? s.leadUnlockMode.trim() : prevLeadCfg.leadUnlockMode;
        const validUnlock =
          rawUnlock === 'business_only' || rawUnlock === 'paid' ? rawUnlock : 'free_for_all';
        const rawRouting =
          typeof s.leadRoutingMode === 'string' ? s.leadRoutingMode.trim() : prevLeadCfg.leadRoutingMode;
        const validRouting =
          rawRouting === 'direct_to_vendor' ||
          rawRouting === 'admin_review' ||
          rawRouting === 'admin_review_auto'
            ? rawRouting
            : DEFAULT_LEAD_ROUTING_MODE;
        const autoSendRaw = Math.round(
          Number(s.leadAutoSendMinutes ?? prevLeadCfg.leadAutoSendMinutes ?? DEFAULT_LEAD_AUTO_SEND_MINUTES)
        );
        if (!Number.isFinite(autoSendRaw) || autoSendRaw < 1 || autoSendRaw > 1440) {
          return res.status(400).json({
            error: 'Auto-send delay must be a whole number between 1 and 1440 minutes.',
          });
        }
        const retentionRaw = Math.round(
          Number(s.leadRetentionDays ?? prevLeadCfg.leadRetentionDays ?? DEFAULT_LEAD_RETENTION_DAYS)
        );
        if (!Number.isFinite(retentionRaw) || retentionRaw < 7 || retentionRaw > 3650) {
          return res.status(400).json({
            error: 'Lead data retention days must be a whole number between 7 and 3650.',
          });
        }
        const stampRetentionRaw = Math.round(
          Number(
            s.stampRetentionMonths ??
              prevLeadCfg.stampRetentionMonths ??
              DEFAULT_STAMP_RETENTION_MONTHS
          )
        );
        if (!Number.isFinite(stampRetentionRaw) || stampRetentionRaw < 1 || stampRetentionRaw > 60) {
          return res.status(400).json({
            error: 'Stamp card retention months must be a whole number between 1 and 60.',
          });
        }
        const safeDashUrl = sanitizeSafeHttpUrl(s.leadDashboardUrl) || prevLeadCfg.leadDashboardUrl || DEFAULT_LEAD_DASHBOARD_URL;
        const safeReminder = clampStr(
          s.leadReminderTemplate ?? prevLeadCfg.leadReminderTemplate,
          10,
          600,
          DEFAULT_LEAD_REMINDER_TEMPLATE
        );
        const masterOn =
          typeof s.leadModeMasterEnabled === 'boolean'
            ? s.leadModeMasterEnabled
            : prevLeadCfg.leadModeMasterEnabled;
        const allowDirectOnLead =
          typeof s.allowDirectOrderingOnLeadMode === 'boolean'
            ? s.allowDirectOrderingOnLeadMode
            : prevLeadCfg.allowDirectOrderingOnLeadMode;

        const { error: leadErr } = await supabase.from('site_settings').upsert(
          {
            id: 'lead_controls',
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: masterOn,
            promo_text: safeDashUrl.slice(0, 300),
            promo_cta_label: '',
            site_title: validUnlock,
            site_description: safeReminder,
            site_keywords: JSON.stringify({
              leadRetentionDays: retentionRaw,
              stampRetentionMonths: stampRetentionRaw,
              leadRoutingMode: validRouting,
              leadAutoSendMinutes: autoSendRaw,
              allowDirectOrderingOnLeadMode: allowDirectOnLead,
            }),
            updated_by: req.user!.uid,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
        if (leadErr) throw new Error(leadErr.message);

        const routingDiff =
          prevLeadCfg.leadRoutingMode !== validRouting
            ? ` · routingMode=${prevLeadCfg.leadRoutingMode}->${validRouting}`
            : ` · routingMode=${validRouting}`;
        const timerDiff =
          prevLeadCfg.leadAutoSendMinutes !== autoSendRaw
            ? ` · autoSendMins=${prevLeadCfg.leadAutoSendMinutes}->${autoSendRaw}`
            : ` · autoSendMins=${autoSendRaw}`;
        const directOrderDiff =
          prevLeadCfg.allowDirectOrderingOnLeadMode !== allowDirectOnLead
            ? ` · allowDirectOnLead=${prevLeadCfg.allowDirectOrderingOnLeadMode}->${allowDirectOnLead}`
            : ` · allowDirectOnLead=${allowDirectOnLead}`;

        await recordAdminAuditLog(supabase, req.user, {
          action: 'lead_settings_updated',
          targetType: 'site_settings',
          targetId: 'lead_controls',
          targetLabel: 'Lead Controls',
          details: `master=${masterOn} · unlockMode=${validUnlock}${routingDiff}${timerDiff}${directOrderDiff} · retentionDays=${retentionRaw} · stampRetentionMonths=${stampRetentionRaw}`,
        });
      }

      if (hasDiscoveryPayload) {
        const { data: prevDiscoveryRow } = await supabase
          .from('site_settings')
          .select('site_keywords')
          .eq('id', 'discovery_controls')
          .maybeSingle();
        const prevDiscovery = parseDiscoverySettingsJson(prevDiscoveryRow?.site_keywords);

        const nextDiscovery = {
          businessName:
            typeof s.businessName === 'string'
              ? validatedDiscovery.businessName
              : prevDiscovery.businessName || DEFAULT_BUSINESS_NAME,
          googleBusinessProfileUrl:
            typeof s.googleBusinessProfileUrl === 'string'
              ? validatedDiscovery.googleBusinessProfileUrl
              : prevDiscovery.googleBusinessProfileUrl,
          googleReviewUrl:
            typeof s.googleReviewUrl === 'string'
              ? validatedDiscovery.googleReviewUrl
              : prevDiscovery.googleReviewUrl,
          instagramUrl:
            typeof s.instagramUrl === 'string'
              ? validatedDiscovery.instagramUrl
              : prevDiscovery.instagramUrl,
          facebookUrl:
            typeof s.facebookUrl === 'string'
              ? validatedDiscovery.facebookUrl
              : prevDiscovery.facebookUrl,
          youtubeUrl:
            typeof s.youtubeUrl === 'string'
              ? validatedDiscovery.youtubeUrl
              : prevDiscovery.youtubeUrl,
          linkedinUrl:
            typeof s.linkedinUrl === 'string'
              ? validatedDiscovery.linkedinUrl
              : prevDiscovery.linkedinUrl,
          whatsappBusinessUrl:
            typeof s.whatsappBusinessUrl === 'string'
              ? validatedDiscovery.whatsappBusinessUrl
              : prevDiscovery.whatsappBusinessUrl,
          googleSiteVerification:
            typeof s.googleSiteVerification === 'string'
              ? validatedDiscovery.googleSiteVerification
              : prevDiscovery.googleSiteVerification,
          bingSiteVerification:
            typeof s.bingSiteVerification === 'string'
              ? validatedDiscovery.bingSiteVerification
              : prevDiscovery.bingSiteVerification,
          appleDomainVerification:
            typeof s.appleDomainVerification === 'string'
              ? validatedDiscovery.appleDomainVerification
              : prevDiscovery.appleDomainVerification,
        };

        const { error: discErr } = await supabase.from('site_settings').upsert(
          {
            id: 'discovery_controls',
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: false,
            promo_text: '',
            promo_cta_label: '',
            site_title: nextDiscovery.businessName,
            site_description: 'Discovery, social profiles & verification settings',
            site_keywords: JSON.stringify(nextDiscovery),
            updated_by: req.user!.uid,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
        if (discErr) throw new Error(discErr.message);

        const changedKeys = (Object.keys(nextDiscovery) as Array<keyof typeof nextDiscovery>).filter(
          (k) => (prevDiscovery[k] || '') !== (nextDiscovery[k] || '')
        );
        if (changedKeys.length > 0 || !prevDiscoveryRow) {
          await recordAdminAuditLog(supabase, req.user, {
            action: 'discovery_settings_updated',
            targetType: 'site_settings',
            targetId: 'discovery_controls',
            targetLabel: 'Discovery & Verification Settings',
            details:
              changedKeys.length > 0
                ? `updated=${changedKeys.join(',')}`
                : 'initialized discovery settings',
          });
        }
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: 'site_settings_updated',
        targetType: 'site_settings',
        targetId: 'global',
        targetLabel: 'Site Controls',
        details: `razorpayLive=${Boolean(s.razorpayLive)} · requireApproval=${Boolean(s.requireVendorApproval)} · promo=${Boolean(s.promoEnabled)}${
          hasCommissionPayload
            ? ` · freeComm=${validatedFreeComm}% · bizComm=${validatedBizComm}% · payoutDelay=${validatedPayoutDelay}d · commissionMode=${validatedCommissionMode}`
            : ''
        }`,
      });

      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to save site settings.');
    }
  });

  // --- ADMIN WHATSAPP CLOUD API SETTINGS (No secrets/tokens ever returned) ---
  const buildFlowPublicKeyMeta = () => {
    const info = inspectFlowPublicKeyPem();
    const rawPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim().replace(/^["']|["']$/g, '');
    return {
      phoneIdLast4: rawPhoneId.length >= 4 ? rawPhoneId.slice(-4) : rawPhoneId || 'none',
      keyLength: info.keyLength,
      pemValid: info.pemValid,
      modulusBits: info.modulusBits,
      keyFingerprint: info.keyFingerprint,
      validationError: info.validationError,
    };
  };

  router.get('/admin/whatsapp-settings', requireAdmin, async (_req: AuthedRequest, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const settings = await getAdminWhatsAppSettings(supabase);
      res.json({
        ...settings,
        flowConfig: {
          ...settings.flowConfig,
          publicKeyMeta: buildFlowPublicKeyMeta(),
        },
        flowJson: WHATSAPP_VENDOR_SIGNUP_FLOW_JSON,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load WhatsApp Cloud API settings.');
    }
  });

  router.put('/admin/whatsapp-settings', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const updated = await updateAdminWhatsAppSettings(supabase, {
        ...(typeof body.adminAlertPhone === 'string'
          ? { adminAlertPhone: body.adminAlertPhone }
          : {}),
        ...(body.triggers && typeof body.triggers === 'object'
          ? { triggers: body.triggers as Parameters<typeof updateAdminWhatsAppSettings>[1]['triggers'] }
          : {}),
        ...(body.marketingTemplates && typeof body.marketingTemplates === 'object'
          ? {
              marketingTemplates: body.marketingTemplates as Parameters<
                typeof updateAdminWhatsAppSettings
              >[1]['marketingTemplates'],
            }
          : {}),
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: 'whatsapp_settings_updated',
        targetType: 'site_settings',
        targetId: 'whatsapp_cloud_state',
        targetLabel: 'WhatsApp Cloud API Settings',
        details: `configured=${updated.config.configured} · enabledTriggers=${Object.values(updated.triggers).filter((t) => t.enabled).length}/5`,
      });
      res.json({
        ...updated,
        flowConfig: {
          ...updated.flowConfig,
          publicKeyMeta: buildFlowPublicKeyMeta(),
        },
        flowJson: WHATSAPP_VENDOR_SIGNUP_FLOW_JSON,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to save WhatsApp Cloud API settings.');
    }
  });

  // --- ADMIN-ONLY WHATSAPP MARKETING SEGMENTS, CSV EXPORT & MANUAL CAMPAIGN SEND ---
  router.get('/admin/whatsapp-marketing/segments', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const area = typeof req.query?.area === 'string' ? req.query.area.trim().slice(0, 80) : undefined;
      const category =
        typeof req.query?.category === 'string' ? req.query.category.trim().slice(0, 80) : undefined;
      const segments = await getCustomerMarketingSegments(supabase, { area, category });
      res.json(segments);
    } catch (err) {
      handleApiError(res, err, 'Failed to load WhatsApp marketing opt-in segments.');
    }
  });

  router.get('/admin/whatsapp-marketing/export', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const csv = await exportCustomerMarketingOptInsCsv(supabase);
      await recordAdminAuditLog(supabase, req.user, {
        action: 'whatsapp_marketing_export',
        targetType: 'site_settings',
        targetId: 'whatsapp_marketing_optins',
        targetLabel: 'Customer Marketing Opt-In CSV Export',
        details: `rows=${Math.max(0, csv.split('\n').length - 1)}`,
      });
      const filename = `findmybites-whatsapp-marketing-optins-${new Date().toISOString().slice(0, 10)}.csv`;
      res.status(200).json({ csv, filename });
    } catch (err) {
      handleApiError(res, err, 'Failed to export marketing opt-in list.');
    }
  });

  router.post('/admin/whatsapp-marketing/send', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const templateKeyRaw = typeof body.templateKey === 'string' ? body.templateKey.trim() : '';
      if (
        templateKeyRaw !== 'customer_cakes_offer' &&
        templateKeyRaw !== 'customer_event_services'
      ) {
        return res.status(400).json({ error: 'Invalid marketing template key.' });
      }
      const confirmedCount = Number(body.confirmedRecipientCount);
      if (!Number.isFinite(confirmedCount) || confirmedCount <= 0) {
        return res.status(400).json({
          error: 'Explicit recipient count confirmation is required before sending a campaign.',
        });
      }
      const area = typeof body.area === 'string' ? body.area.trim().slice(0, 80) : undefined;
      const category =
        typeof body.category === 'string' ? body.category.trim().slice(0, 80) : undefined;
      const browseUrl =
        typeof body.browseUrl === 'string' ? body.browseUrl.trim().slice(0, 240) : undefined;

      const result = await sendManualMarketingCampaign(supabase, {
        templateKey: templateKeyRaw as WhatsAppMarketingTemplateKey,
        area: area || undefined,
        category: category || undefined,
        browseUrl: browseUrl || undefined,
        confirmedRecipientCount: Math.round(confirmedCount),
      });

      await recordAdminAuditLog(supabase, req.user, {
        action: 'whatsapp_marketing_campaign_send',
        targetType: 'whatsapp_marketing',
        targetId: templateKeyRaw,
        targetLabel: templateKeyRaw,
        details: `ok=${result.ok} · matched=${result.matchedCount} · sent=${result.sentCount} · failed=${result.failedCount}`,
      });

      if (!result.ok) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to send manual WhatsApp marketing campaign.');
    }
  });

  router.post(
    '/admin/whatsapp-flow/sign-public-key',
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        res.setHeader?.('Cache-Control', 'no-store');
        const supabase = getSupabase();
        const result = await signWhatsAppFlowPublicKey();
        await recordAdminAuditLog(supabase, req.user, {
          action: 'whatsapp_flow_sign_public_key',
          targetType: 'whatsapp_flow',
          targetId: 'business_public_key',
          targetLabel: 'WhatsApp Flow Public Key Sign',
          details: `ok=${result.ok} · status=${result.signatureStatus || 'none'} · http=${result.httpStatus} · phoneLast4=${result.diagnostics?.phoneIdLast4 || 'none'} · keyLen=${result.diagnostics?.keyLength ?? 0} · pemValid=${result.diagnostics?.pemValid ? 'yes' : 'no'} · metaCode=${result.metaError?.code ?? 'none'} · metaSubcode=${result.metaError?.error_subcode ?? 'none'}`,
        });
        if (!result.ok) {
          return res.status(result.httpStatus >= 400 ? result.httpStatus : 502).json({
            ok: false,
            ...(result.signatureStatus ? { signatureStatus: result.signatureStatus } : {}),
            error: result.error || 'Failed to sign WhatsApp Flow public key.',
            ...(result.metaError ? { metaError: result.metaError } : {}),
            ...(result.diagnostics ? { diagnostics: result.diagnostics } : {}),
          });
        }
        res.status(200).json({
          ok: true,
          signatureStatus: result.signatureStatus || 'VALID',
          ...(result.diagnostics ? { diagnostics: result.diagnostics } : {}),
        });
      } catch (err) {
        handleApiError(res, err, 'Failed to sign WhatsApp Flow public key.');
      }
    }
  );

  router.get(
    '/admin/whatsapp/waba-subscription',
    requireAdmin,
    async (_req: AuthedRequest, res) => {
      try {
        res.setHeader?.('Cache-Control', 'no-store');
        const result = await manageWabaAppSubscription({ subscribeIfMissing: false });
        if (!result.ok) {
          return res.status(result.httpStatus >= 400 ? result.httpStatus : 502).json(result);
        }
        res.status(200).json(result);
      } catch (err) {
        handleApiError(res, err, 'Failed to check WABA app subscription status.');
      }
    }
  );

  router.post(
    '/admin/whatsapp/waba-subscription',
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        res.setHeader?.('Cache-Control', 'no-store');
        const supabase = getSupabase();
        const result = await manageWabaAppSubscription({ subscribeIfMissing: true });
        await recordAdminAuditLog(supabase, req.user, {
          action: 'whatsapp_waba_subscribe_app',
          targetType: 'whatsapp_waba',
          targetId: `waba_${result.diagnostics.wabaIdLast4}`,
          targetLabel: 'WABA Subscribe to Meta App',
          details: `ok=${result.ok} · http=${result.httpStatus} · postPerformed=${result.postPerformed} · targetSubscribed=${result.targetAppSubscribed} · apps=${result.subscribedApps.length} · altOverride=${Boolean(result.webhookConfiguration?.hasAlternateCallbackOverride)} · metaCode=${result.metaError?.code ?? 'none'} · metaSubcode=${result.metaError?.error_subcode ?? 'none'}`,
        });
        if (!result.ok) {
          return res.status(result.httpStatus >= 400 ? result.httpStatus : 502).json(result);
        }
        res.status(200).json(result);
      } catch (err) {
        handleApiError(res, err, 'Failed to subscribe WABA to Meta app.');
      }
    }
  );

  router.post('/admin/security/rotate-claim-tokens', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const rotated = await rotateExposedClaimedByTokens(supabase);
      await recordAdminAuditLog(supabase, req.user, {
        action: 'rotate_exposed_claim_tokens',
        targetType: 'vendors',
        targetId: 'claimed_by_token',
        targetLabel: 'ClaimedByToken Cleanup',
        details: `clearedVendors=${rotated.clearedVendors} · revokedClaims=${rotated.revokedClaims}`,
      });
      res.json({ ok: true, ...rotated });
    } catch (err) {
      handleApiError(res, err, 'Failed to rotate exposed claim tokens.');
    }
  });

  // --- CHRISTMAS DISHES ---
  router.get('/christmas-dishes', async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('christmas_dishes')
        .select('*')
        .order('sort_order', { ascending: true })
        .limit(200);
      if (error) throw new Error(error.message);
      res.json({
        dishes: (data || []).map((r) => rowToChristmasDish(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load Christmas menu dishes.');
    }
  });

  router.put('/christmas-dishes/:dishId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const dishId = sanitizeId(req.params.dishId, 'xmas-dish');
      const d = (req.body || {}) as Record<string, unknown>;
      const imageUrl = d.image
        ? await uploadDataUrlIfNeeded(supabase, d.image, `christmas/${dishId}`)
        : null;
      const validPresets = new Set(['christmas-veg', 'christmas-non-veg', 'cocktail-snacks']);
      const presets = Array.isArray(d.presets)
        ? Array.from(
            new Set(
              d.presets.filter(
                (p): p is string => typeof p === 'string' && validPresets.has(p)
              )
            )
          ).slice(0, 3)
        : [];
      const nowIso = new Date().toISOString();
      const row = {
        id: dishId,
        name: clampStr(d.name, 2, 120, 'Christmas Special Dish'),
        category: clampStr(d.category, 2, 40, 'christmas-specials'),
        food_type: d.foodType === 'non-veg' ? 'non-veg' : 'veg',
        price_inr_per_guest: Math.max(1, Math.min(50000, Math.round(Number(d.priceInrPerGuest) || 99))),
        portion: clampStr(d.portion, 1, 60, '1 serving'),
        description: typeof d.description === 'string' ? d.description.trim().slice(0, 400) : '',
        image: imageUrl || null,
        popular: Boolean(d.popular),
        presets,
        active: d.active !== false,
        sort_order:
          typeof d.sortOrder === 'number' && Number.isFinite(d.sortOrder)
            ? Math.max(0, Math.min(10000, Math.round(d.sortOrder)))
            : 50,
        updated_by: req.user!.uid,
        updated_at: nowIso,
      };
      const { data, error } = await supabase
        .from('christmas_dishes')
        .upsert(row, { onConflict: 'id' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(supabase, req.user, {
        action: 'christmas_dish_saved',
        targetType: 'christmas_dish',
        targetId: dishId,
        targetLabel: row.name,
        details: `₹${row.price_inr_per_guest}/guest · active=${row.active}`,
      });
      res.json({ dish: rowToChristmasDish(data as Record<string, unknown>) });
    } catch (err) {
      handleApiError(res, err, 'Failed to save Christmas dish.');
    }
  });

  router.delete('/christmas-dishes/:dishId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const dishId = sanitizeId(req.params.dishId);
      const { error } = await supabase.from('christmas_dishes').delete().eq('id', dishId);
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(supabase, req.user, {
        action: 'christmas_dish_deleted',
        targetType: 'christmas_dish',
        targetId: dishId,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete Christmas dish.');
    }
  });

  // --- CONCIERGE STORE CLAIMS & TRANSFERS ---
  router.get('/concierge/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const [transfersRes, claimsRes] = await Promise.all([
        supabase.from('admin_transfers').select('*').order('created_at', { ascending: false }),
        supabase.from('store_claims').select('*').order('created_at', { ascending: false }),
      ]);
      if (transfersRes.error) throw new Error(transfersRes.error.message);
      if (claimsRes.error) throw new Error(claimsRes.error.message);
      const claimRows = (claimsRes.data || []) as Record<string, unknown>[];
      const claimsByClaimId = new Map<string, Record<string, unknown>>();
      for (const c of claimRows) {
        const id = String(c.claim_id || '');
        if (id) claimsByClaimId.set(id, c);
      }
      res.json({
        transfers: (transfersRes.data || []).map((r) => {
          const row = r as Record<string, unknown>;
          return rowToAdminTransfer(row, claimsByClaimId.get(String(row.claim_id || '')));
        }),
        claims: claimRows.map((r) => rowToStoreClaim(r)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load store transfers.');
    }
  });

  router.post('/concierge/create-store', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const createRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('concierge-create', user.uid),
        60 * 60,
        30
      );
      if (!createRl.allowed) {
        res.setHeader?.('Retry-After', String(createRl.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many stores created in the last hour. Please pause and try again shortly.',
        });
      }

      const {
        vendor,
        targetPhone,
        passcode,
        claimId,
        confirmGrantBusiness,
        confirmDuplicatePhone,
      } = req.body as {
        vendor: Record<string, unknown>;
        targetPhone: string;
        passcode: string;
        claimId: string;
        confirmGrantBusiness?: boolean;
        confirmDuplicatePhone?: boolean;
      };

      if (!vendor || typeof vendor !== 'object') {
        return res.status(400).json({ error: 'Vendor details are required.' });
      }

      const resolvedCountry = clampStr(vendor.country, 2, 60, 'India');
      const cleanPhone = validateAndNormalizePhone(targetPhone, resolvedCountry);
      const cleanPasscode = String(passcode || '')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 24);
      if (cleanPasscode.replace(/-/g, '').length < 6) {
        return res.status(400).json({ error: 'Secret key must be at least 6 characters.' });
      }
      const safeClaimId = String(claimId || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

      assertCleanUserText(vendor.name, 'Business name');
      assertCleanUserText(vendor.tagline, 'Headline');
      assertCleanUserText(vendor.description, 'Description');
      assertCleanUserText(vendor.promoBanner, 'Promo banner');
      assertCleanUserText(vendor.christmasOffer, 'Seasonal offer');

      const { data: conciergeLeadCtrl } = await supabase
        .from('site_settings')
        .select('promo_enabled')
        .eq('id', 'lead_controls')
        .maybeSingle();
      const conciergeLeadMasterOn = conciergeLeadCtrl ? Boolean(conciergeLeadCtrl.promo_enabled) : true;
      const conciergeOrderingCheck =
        vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
          ? (vendor.orderingConfig as Record<string, unknown>)
          : undefined;
      if (conciergeLeadMasterOn && conciergeOrderingCheck?.leadModeEnabled !== false) {
        const contactBlockErr = validateVendorLeadModeContactText(vendor);
        if (contactBlockErr) {
          return res.status(400).json({ error: contactBlockErr });
        }
      }

      const resolvedPlanTier: 'free' | 'business' | 'pro' =
        vendor.planTier === 'pro' || vendor.planTier === 'business' ? vendor.planTier : 'free';
      const isPaidPlan = resolvedPlanTier === 'business' || resolvedPlanTier === 'pro';

      if (isPaidPlan && confirmGrantBusiness !== true) {
        return res.status(400).json({
          error:
            'Please tick the Business Plan confirmation checkbox before granting a paid plan without Razorpay billing.',
        });
      }

      if (
        !isPaidPlan &&
        Array.isArray(vendor.products) &&
        vendor.products.length > FREE_PLAN_MAX_PRODUCTS
      ) {
        return res.status(400).json({
          error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items or grant Business Plan.`,
        });
      }

      // Validate FSSAI format on server if provided
      const rawOrderingConfig =
        vendor.orderingConfig && typeof vendor.orderingConfig === 'object'
          ? { ...(vendor.orderingConfig as Record<string, unknown>) }
          : undefined;
      let hasFssai = false;
      if (rawOrderingConfig && typeof rawOrderingConfig.fssaiNumber === 'string') {
        const cleanedFssai = rawOrderingConfig.fssaiNumber.replace(/[\s-]+/g, '');
        if (cleanedFssai) {
          if (!/^\d{14}$/.test(cleanedFssai)) {
            return res.status(400).json({
              error: 'FSSAI license number must be exactly 14 digits.',
            });
          }
          rawOrderingConfig.fssaiNumber = cleanedFssai;
          hasFssai = true;
        } else {
          delete rawOrderingConfig.fssaiNumber;
        }
      }
      // Do not mark phoneVerified on unclaimed admin-created stores
      if (rawOrderingConfig) {
        delete rawOrderingConfig.phoneVerified;
      }

      // Duplicate WhatsApp number guard unless admin explicitly confirmed
      if (confirmDuplicatePhone !== true) {
        const suffix10 = cleanPhone.slice(-10);
        const { data: dupRows } = await supabase
          .from('vendors')
          .select('id, name, slug, whatsapp_number, status')
          .or(`whatsapp_number.eq.${cleanPhone},whatsapp_number.eq.${suffix10}`)
          .limit(1);
        const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
        if (dup) {
          return res.status(409).json({
            error: `A store named "${String(dup.name || 'Existing Store')}" already uses this WhatsApp number.`,
            code: 'DUPLICATE_PHONE',
            existingVendorName: String(dup.name || 'Existing Store'),
            existingVendorSlug: String(dup.slug || ''),
          });
        }
      }

      await enforceImageUploadRateLimit(
        supabase,
        user.uid,
        extractClientIp(req.headers, req.ip),
        countInlineDataUrls(vendor)
      );

      let vendorId = sanitizeId(
        vendor.id || `${sanitizeSlug(vendor.slug || vendor.name)}-${Date.now().toString().slice(-4)}`,
        'vendor'
      );
      const { data: existingConciergeId } = await supabase
        .from('vendors')
        .select('id')
        .eq('id', vendorId)
        .maybeSingle();
      if (existingConciergeId) {
        vendorId = sanitizeId(
          `${vendorId.slice(0, 96)}-${crypto.randomBytes(3).toString('hex')}`,
          'vendor'
        );
      }

      const slug = await ensureUniqueVendorSlug(supabase, vendor.slug || vendor.name);
      const name = clampStr(vendor.name, 2, 100, 'Partner Storefront');
      const phoneLast4 = cleanPhone.slice(-4).padStart(4, '0');
      const nowIso = new Date().toISOString();

      const rawConciergeImg =
        typeof vendor.image === 'string' && vendor.image.trim() !== '/src/assets/images/cat-bakers.png'
          ? vendor.image
          : DEFAULT_FALLBACK_IMAGE;
      const image =
        (await uploadDataUrlIfNeeded(supabase, rawConciergeImg, `vendors/${vendorId}/cover`)) ||
        DEFAULT_FALLBACK_IMAGE;
      const logo = vendor.logo
        ? await uploadDataUrlIfNeeded(supabase, vendor.logo, `vendors/${vendorId}/logo`)
        : null;
      const products = await normalizeProductsForStorage(
        supabase,
        vendorId,
        vendor.products,
        isPaidPlan ? 300 : FREE_PLAN_MAX_PRODUCTS
      );

      const resolvedCategory = clampStr(vendor.category, 2, 80, 'Bakers & Cakes');
      const vendorRow = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name,
        marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
        category: resolvedCategory,
        country: resolvedCountry,
        state: clampStr(vendor.state, 1, 80, 'Telangana'),
        city: clampStr(vendor.city, 2, 80, 'Hyderabad'),
        area: clampStr(vendor.area || vendor.city, 1, 100, String(vendor.city || 'Hyderabad')),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: cleanPhone,
        plan_tier: resolvedPlanTier,
        // Admin-granted Business plans do not have Razorpay AutoPay active
        monthly_auto_pay: false,
        price_tier: typeof vendor.priceTier === 'string' ? vendor.priceTier : '$$',
        starting_price_usd: Math.max(0, Math.min(100000, Number(vendor.startingPriceUsd) || 0)),
        rating: 0,
        review_count: 0,
        response_time: clampStr(
          vendor.responseTime || 'Replies within 15 mins on WhatsApp',
          2,
          80,
          'Replies within 15 mins on WhatsApp'
        ),
        // Never mark unclaimed admin-created stores as Verified publicly before the owner claims
        verified: false,
        status: 'active',
        tagline: clampStr(vendor.tagline, 1, 200, 'Artisan cakes & custom local orders'),
        description: clampStr(
          vendor.description || vendor.tagline,
          1,
          1500,
          'Freshly handcrafted local cakes, desserts and custom event orders.'
        ),
        promo_banner:
          typeof vendor.promoBanner === 'string' && vendor.promoBanner.trim()
            ? stripHtmlAndControl(vendor.promoBanner).slice(0, 140)
            : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer:
          typeof vendor.christmasOffer === 'string' && vendor.christmasOffer.trim()
            ? stripHtmlAndControl(vendor.christmasOffer).slice(0, 160)
            : null,
        service_areas: Array.isArray(vendor.serviceAreas)
          ? vendor.serviceAreas
              .map((s) => stripHtmlAndControl(String(s)).slice(0, 100))
              .filter(Boolean)
              .slice(0, 10)
          : [clampStr(vendor.city, 2, 80, 'Hyderabad')],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates)
          ? vendor.serviceStates
              .map((s) => stripHtmlAndControl(String(s)).slice(0, 80))
              .filter(Boolean)
              .slice(0, 40)
          : [],
        specialties: Array.isArray(vendor.specialties)
          ? vendor.specialties
              .map((s) => stripHtmlAndControl(String(s)).slice(0, 100))
              .filter(Boolean)
              .slice(0, 10)
          : [resolvedCategory],
        image,
        logo,
        products,
        custom_builder_enabled: isPaidPlan && Boolean(vendor.customBuilderEnabled),
        custom_builder_mode:
          isPaidPlan &&
          (vendor.customBuilderMode === 'snackbox' ||
            vendor.customBuilderMode === 'mealbox' ||
            vendor.customBuilderMode === 'catering')
            ? vendor.customBuilderMode
            : null,
        custom_builder_min_qty:
          isPaidPlan && vendor.customBuilderMinQty !== undefined
            ? Math.max(1, Math.min(5000, Math.round(Number(vendor.customBuilderMinQty) || 10)))
            : null,
        custom_builder_packaging_usd:
          isPaidPlan && vendor.customBuilderPackagingUsd !== undefined
            ? Math.max(0, Math.min(500, Number(vendor.customBuilderPackagingUsd) || 0))
            : null,
        bio_handle: sanitizeBioHandle(vendor.bioHandle),
        bio_theme:
          vendor.bioTheme === 'saffron' ||
          vendor.bioTheme === 'midnight' ||
          vendor.bioTheme === 'party' ||
          vendor.bioTheme === 'cream'
            ? vendor.bioTheme
            : null,
        instagram_handle:
          typeof vendor.instagramHandle === 'string' && vendor.instagramHandle.trim()
            ? stripHtmlAndControl(vendor.instagramHandle).slice(0, 80)
            : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          rawOrderingConfig,
          vendor.extraCategories,
          resolvedCategory,
          true,
          isPaidPlan
        ),
        claim_status: 'pending',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { data: savedVendor, error: vErr } = await supabase
        .from('vendors')
        .insert(vendorRow)
        .select('*')
        .single();
      if (vErr) throw new Error(vErr.message);

      const expiresAtIso = new Date(Date.now() + CLAIM_EXPIRY_MS).toISOString();
      const { error: cErr } = await supabase.from('store_claims').upsert(
        {
          claim_id: safeClaimId,
          vendor_id: vendorId,
          vendor_slug: slug,
          vendor_name: name,
          phone_last4: phoneLast4,
          status: 'pending',
          created_by: user.uid,
          created_at: nowIso,
          updated_at: nowIso,
          expires_at: expiresAtIso,
        },
        { onConflict: 'claim_id' }
      );
      if (cErr) throw new Error(cErr.message);

      const transferRow = {
        vendor_id: vendorId,
        vendor_name: name,
        vendor_slug: slug,
        target_phone: cleanPhone,
        passcode: cleanPasscode,
        claim_id: safeClaimId,
        status: 'pending',
        created_by: user.uid,
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { data: savedTransfer, error: tErr } = await supabase
        .from('admin_transfers')
        .upsert(transferRow, { onConflict: 'vendor_id' })
        .select('*')
        .single();
      if (tErr) throw new Error(tErr.message);

      await recordAdminAuditLog(supabase, user, {
        action: isPaidPlan ? 'concierge_store_created_business_grant' : 'concierge_store_created',
        targetType: 'vendor',
        targetId: vendorId,
        targetLabel: name,
        details: `plan=${resolvedPlanTier} · verified=false · fssai=${hasFssai} · phoneLast4=${phoneLast4} · expiresAt=${expiresAtIso}${confirmDuplicatePhone ? ' · duplicatePhoneConfirmed=true' : ''}`,
      });

      res.status(201).json({
        vendor: rowToVendor(savedVendor as Record<string, unknown>),
        transfer: rowToAdminTransfer(savedTransfer as Record<string, unknown>, {
          expires_at: expiresAtIso,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create concierge store transfer.');
    }
  });

  router.post('/concierge/issue-transfer', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const issueRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('concierge-issue', user.uid),
        60 * 60,
        40
      );
      if (!issueRl.allowed) {
        res.setHeader?.('Retry-After', String(issueRl.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many passcode operations in the last hour. Please pause and retry.' });
      }
      const body = req.body as Record<string, unknown>;
      const vendorId = String(body.vendorId || '');
      const vendorName = String(body.vendorName || '');
      const vendorSlug = String(body.vendorSlug || '');
      const targetPhone = String(body.targetPhone || '');
      const passcode = String(body.passcode || '');
      const claimId = String(body.claimId || '');
      const previousClaimId = String(body.previousClaimId || '');
      const forceRegenerate = body.forceRegenerate === true;

      const safeVendorId = sanitizeId(vendorId);
      const { data: vendorRowMeta } = await supabase
        .from('vendors')
        .select('country')
        .eq('id', safeVendorId)
        .maybeSingle();
      const vendorCountry =
        vendorRowMeta && typeof vendorRowMeta.country === 'string' && vendorRowMeta.country
          ? vendorRowMeta.country
          : 'India';
      const cleanPhone = validateAndNormalizePhone(targetPhone, vendorCountry);
      const cleanPasscode = passcode
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 24);
      if (cleanPasscode.length < 6) {
        return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
      }
      const safeClaimId = claimId.toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

      const { data: existingTransfer } = await supabase
        .from('admin_transfers')
        .select('*')
        .eq('vendor_id', safeVendorId)
        .maybeSingle();

      let existingClaimExpired = false;
      const existingClaimId =
        existingTransfer && typeof existingTransfer.claim_id === 'string'
          ? existingTransfer.claim_id.toLowerCase()
          : '';
      if (existingClaimId && /^[a-f0-9]{64}$/.test(existingClaimId)) {
        const { data: existingClaimRow } = await supabase
          .from('store_claims')
          .select('status, expires_at')
          .eq('claim_id', existingClaimId)
          .maybeSingle();
        if (
          existingClaimRow &&
          (existingClaimRow.status === 'revoked' ||
            isClaimExpired(existingClaimRow as Record<string, unknown>))
        ) {
          existingClaimExpired = true;
        }
      }

      // Preserve existing code on accidental duplicate clicks unless admin explicitly clicked Regenerate or the claim expired
      if (
        !forceRegenerate &&
        !existingClaimExpired &&
        existingTransfer &&
        existingTransfer.status === 'pending'
      ) {
        const rawIssued =
          typeof existingTransfer.updated_at === 'string' && existingTransfer.updated_at
            ? existingTransfer.updated_at
            : typeof existingTransfer.created_at === 'string'
              ? existingTransfer.created_at
              : '';
        const issuedMs = rawIssued ? Date.parse(rawIssued) : NaN;
        if (Number.isFinite(issuedMs)) {
          const unlockMs = issuedMs + PASSCODE_LOCK_MS;
          if (Date.now() < unlockMs) {
            if (existingClaimId === safeClaimId) {
              return res.json({
                transfer: rowToAdminTransfer(existingTransfer as Record<string, unknown>),
              });
            }
            const unlockLabel = formatDateLabel(new Date(unlockMs).toISOString());
            return res.status(409).json({
              error: `Active passcode is locked until ${unlockLabel}. Use Regenerate in the Passcodes tab to issue a new code.`,
            });
          }
        }
      }

      const nowIso = new Date().toISOString();
      const expiresAtIso = new Date(Date.now() + CLAIM_EXPIRY_MS).toISOString();

      const oldClaimIdsToRevoke = Array.from(
        new Set(
          [previousClaimId.toLowerCase(), existingClaimId].filter(
            (id) => id && id !== safeClaimId && /^[a-f0-9]{64}$/.test(id)
          )
        )
      );
      for (const oldId of oldClaimIdsToRevoke) {
        await supabase
          .from('store_claims')
          .update({ status: 'revoked', updated_at: nowIso })
          .eq('claim_id', oldId)
          .eq('status', 'pending');
      }

      await supabase
        .from('vendors')
        .update({ whatsapp_number: cleanPhone, claim_status: 'pending', updated_at: nowIso })
        .eq('id', safeVendorId);

      const slug = sanitizeSlug(vendorSlug || vendorName);
      const name = clampStr(vendorName, 2, 100, 'Storefront');
      const phoneLast4 = cleanPhone.slice(-4).padStart(4, '0');

      const { error: cErr } = await supabase.from('store_claims').upsert(
        {
          claim_id: safeClaimId,
          vendor_id: safeVendorId,
          vendor_slug: slug,
          vendor_name: name,
          phone_last4: phoneLast4,
          status: 'pending',
          created_by: user.uid,
          created_at: nowIso,
          updated_at: nowIso,
          expires_at: expiresAtIso,
        },
        { onConflict: 'claim_id' }
      );
      if (cErr) throw new Error(cErr.message);

      const { data: savedTransfer, error: tErr } = await supabase
        .from('admin_transfers')
        .upsert(
          {
            vendor_id: safeVendorId,
            vendor_name: name,
            vendor_slug: slug,
            target_phone: cleanPhone,
            passcode: cleanPasscode,
            claim_id: safeClaimId,
            status: 'pending',
            created_by: user.uid,
            updated_at: nowIso,
          },
          { onConflict: 'vendor_id' }
        )
        .select('*')
        .single();
      if (tErr) throw new Error(tErr.message);

      await recordAdminAuditLog(supabase, user, {
        action: forceRegenerate ? 'passcode_regenerated' : 'passcode_issued',
        targetType: 'transfer',
        targetId: safeVendorId,
        targetLabel: name,
        details: `phoneLast4=${phoneLast4} · expiresAt=${expiresAtIso}`,
      });

      res.json({
        transfer: rowToAdminTransfer(savedTransfer as Record<string, unknown>, {
          expires_at: expiresAtIso,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to issue transfer.');
    }
  });

  router.post('/concierge/revoke', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const revokeRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('concierge-revoke', user.uid),
        60 * 60,
        40
      );
      if (!revokeRl.allowed) {
        res.setHeader?.('Retry-After', String(revokeRl.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many revoke requests in the last hour.' });
      }
      const safeVendorId = sanitizeId(req.body?.vendorId);
      const claimId = String(req.body?.claimId || '').toLowerCase();
      const nowIso = new Date().toISOString();

      if (/^[a-f0-9]{64}$/.test(claimId)) {
        await supabase
          .from('store_claims')
          .update({ status: 'revoked', updated_at: nowIso })
          .eq('claim_id', claimId)
          .eq('status', 'pending');
      }
      await supabase
        .from('vendors')
        .update({ claim_status: 'none', updated_at: nowIso })
        .eq('id', safeVendorId);
      await supabase
        .from('admin_transfers')
        .update({ status: 'revoked', updated_at: nowIso })
        .eq('vendor_id', safeVendorId);
      await recordAdminAuditLog(supabase, req.user, {
        action: 'passcode_revoked',
        targetType: 'transfer',
        targetId: safeVendorId,
        details: 'Transfer passcode revoked',
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to revoke transfer.');
    }
  });

  router.post('/concierge/log-send', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('concierge-send-log', user.uid),
        15 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({ error: 'Rate limit reached.' });
      }
      const safeVendorId = sanitizeId(req.body?.vendorId);
      const vendorName = clampStr(req.body?.vendorName, 1, 100, 'Storefront');
      const channel = req.body?.channel === 'copy' ? 'copy' : 'whatsapp';
      await recordAdminAuditLog(supabase, user, {
        action: 'handover_sent',
        targetType: 'transfer',
        targetId: safeVendorId,
        targetLabel: vendorName,
        details: `Handover message ${channel === 'copy' ? 'copied' : 'opened in WhatsApp'}`,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to log handover send.');
    }
  });

  router.post('/concierge/claim-lookup', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('claim-lookup', clientIp),
        15 * 60,
        15
      );
      if (!ipRl.allowed) {
        res.setHeader?.('Retry-After', String(ipRl.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many passcode attempts. Please wait 15 minutes or ask FindMyBites on WhatsApp for help.',
        });
      }

      const rawClaimIds: string[] = Array.isArray(req.body?.claimIds)
        ? (req.body.claimIds as unknown[]).map((c) => String(c || '').trim().toLowerCase())
        : [String(req.body?.claimId || '').trim().toLowerCase()];
      const validClaimIds = Array.from(
        new Set(rawClaimIds.filter((c) => /^[a-f0-9]{64}$/.test(c)))
      )
        .sort()
        .slice(0, 6);

      // Per-lookup lockout: key strictly on normalized lookup value (never client-supplied storeKey)
      const normalizedLookupScope =
        validClaimIds.length > 0
          ? crypto.createHash('sha256').update(validClaimIds.join('|')).digest('hex').slice(0, 24)
          : clientIp;
      const storeRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('claim-store-lock', normalizedLookupScope),
        15 * 60,
        5
      );
      if (!storeRl.allowed) {
        if (storeRl.currentCount === 6) {
          await recordAdminAuditLog(supabase, undefined, {
            action: 'claim_lockout',
            targetType: 'transfer',
            targetId: normalizedLookupScope,
            details: `Store claim lookup locked for 15 minutes after 5 failed attempts`,
          });
        }
        res.setHeader?.('Retry-After', String(storeRl.retryAfterSeconds));
        return res.status(429).json({
          error:
            'Too many wrong passcode attempts for this store. Locked for 15 minutes — reply to FindMyBites on WhatsApp if you need a fresh code.',
        });
      }

      if (validClaimIds.length === 0) {
        return res.json({ claim: null });
      }

      const { data: rows } = await supabase
        .from('store_claims')
        .select('*')
        .in('claim_id', validClaimIds);
      const list = (rows || []) as Record<string, unknown>[];
      const data =
        list.find((r) => r.status === 'pending') ||
        list.find((r) => r.status === 'claimed') ||
        list[0];
      if (!data) {
        return res.json({ claim: null });
      }
      if (data.status === 'pending' && isClaimExpired(data)) {
        return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
      }
      if (data.status === 'revoked') {
        return res.json({ claim: null });
      }
      if (data.status === 'claimed') {
        return res.status(409).json({
          error:
            'This store has already been claimed. Switch to the "Sign In" tab to open your Vendor Portal.',
        });
      }
      res.json({
        claim: rowToStoreClaim(data),
        claimId: String(data.claim_id || ''),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to look up store claim.');
    }
  });

  router.post('/concierge/redeem', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const clientIp = extractClientIp(req.headers, req.ip);
      const claimId = String(req.body?.claimId || '').toLowerCase();
      const vendorId = sanitizeId(req.body?.vendorId);
      if (!/^[a-f0-9]{64}$/.test(claimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

      const [userRl, storeRl, ipRl] = await Promise.all([
        checkServerlessRateLimit(supabase, hashRateLimitKey('claim-redeem-user', user.uid), 15 * 60, 5),
        checkServerlessRateLimit(supabase, hashRateLimitKey('claim-redeem-store', vendorId), 15 * 60, 5),
        checkServerlessRateLimit(supabase, hashRateLimitKey('claim-redeem-ip', clientIp), 15 * 60, 10),
      ]);
      if (!userRl.allowed || !storeRl.allowed || !ipRl.allowed) {
        if (storeRl.currentCount === 6 || userRl.currentCount === 6) {
          await recordAdminAuditLog(supabase, user, {
            action: 'claim_lockout',
            targetType: 'transfer',
            targetId: vendorId,
            details: 'Redeem rate limit triggered after repeated attempts',
          });
        }
        const retryAfter = Math.max(userRl.retryAfterSeconds, storeRl.retryAfterSeconds, ipRl.retryAfterSeconds);
        res.setHeader?.('Retry-After', String(retryAfter));
        return res.status(429).json({
          error: 'Too many claim attempts. Please wait 15 minutes and try again.',
        });
      }

      const { data: claim } = await supabase
        .from('store_claims')
        .select('*')
        .eq('claim_id', claimId)
        .maybeSingle();
      if (!claim || claim.vendor_id !== vendorId) {
        return res.status(400).json({
          error: 'Could not verify this store claim. Please double-check your phone number and secret code.',
        });
      }
      if (claim.status === 'claimed') {
        return res.status(409).json({
          error: 'This store has already been claimed. Switch to "Sign In" to access your Vendor Portal.',
        });
      }
      if (claim.status !== 'pending') {
        return res.status(400).json({
          error: 'This claim link is no longer active. Ask FindMyBites on WhatsApp for a fresh code.',
        });
      }
      if (isClaimExpired(claim as Record<string, unknown>)) {
        return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
      }
      if (typeof claim.created_by === 'string' && claim.created_by === user.uid) {
        return res.status(400).json({
          error:
            'You are signed into the FindMyBites admin account that created this store. Sign out or switch to the baker’s Google/phone account to claim it.',
        });
      }

      const legalConsentAccepted = req.body?.legalConsentAccepted === true;
      if (!legalConsentAccepted) {
        return res.status(400).json({
          error:
            'Please tick the box to accept the Terms & Conditions (including lead terms) and Privacy Policy before claiming your storefront.',
        });
      }

      const nowIso = new Date().toISOString();
      const { data: claimedRow, error: cErr } = await supabase
        .from('store_claims')
        .update({ status: 'claimed', claimed_by: user.uid, updated_at: nowIso })
        .eq('claim_id', claimId)
        .eq('status', 'pending')
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .select('claim_id')
        .maybeSingle();
      if (cErr) throw new Error(cErr.message);
      if (!claimedRow) {
        const { data: latestClaim } = await supabase
          .from('store_claims')
          .select('status, expires_at')
          .eq('claim_id', claimId)
          .maybeSingle();
        if (
          latestClaim &&
          latestClaim.status === 'pending' &&
          isClaimExpired(latestClaim as Record<string, unknown>)
        ) {
          return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
        }
        return res.status(409).json({
          error: 'This store has already been claimed. Switch to "Sign In" to access your Vendor Portal.',
        });
      }

      const { data: existingVendorRow } = await supabase
        .from('vendors')
        .select('category, plan_tier, custom_links')
        .eq('id', vendorId)
        .maybeSingle();

      const nextConsent: StoredLegalConsent = {
        acceptedAt: nowIso,
        acceptedByUid: user.uid,
        termsVersion: LEGAL_CONSENT_VERSION,
        privacyVersion: LEGAL_CONSENT_VERSION,
        leadTermsAcceptedAt: nowIso,
        leadTermsVersion: LEGAL_CONSENT_VERSION,
      };
      const primaryCategory =
        typeof existingVendorRow?.category === 'string'
          ? existingVendorRow.category
          : 'Bakers & Cakes';
      const isPaid =
        existingVendorRow?.plan_tier === 'business' || existingVendorRow?.plan_tier === 'pro';
      const nextCustomLinks = buildStoredCustomLinks(
        existingVendorRow?.custom_links,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        primaryCategory,
        true,
        isPaid,
        nextConsent
      );

      const { data: updatedVendor, error: vErr } = await supabase
        .from('vendors')
        .update({
          owner_id: user.uid,
          claim_status: 'claimed',
          claimed_by_token: null,
          custom_links: nextCustomLinks,
          updated_at: nowIso,
        })
        .eq('id', vendorId)
        .select('*')
        .maybeSingle();
      if (vErr) throw new Error(vErr.message);

      await supabase
        .from('admin_transfers')
        .update({ status: 'claimed', updated_at: nowIso })
        .eq('vendor_id', vendorId);

      await recordAdminAuditLog(supabase, user, {
        action: 'store_claimed',
        targetType: 'vendor',
        targetId: vendorId,
        targetLabel: String(claim.vendor_name || updatedVendor?.name || 'Storefront'),
        details: `Claimed by user ${user.uid.slice(0, 12)}… (accepted Terms, Privacy & Lead Terms v${LEGAL_CONSENT_VERSION})`,
      });

      res.json({
        ok: true,
        vendor: updatedVendor
          ? rowToVendor(updatedVendor as Record<string, unknown>, { includeLegalConsent: true })
          : undefined,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to claim storefront.');
    }
  });


  // =========================================================================
  // BOX & BITE SELF-OWNED CORPORATE CATALOG (Admin Upload + Supabase Storage)
  // =========================================================================
  const BOXBITE_CATALOG_OBJECT = 'box-and-bite/catalog.json';
  const BOXBITE_FALLBACK_IMAGE = '/src/assets/images/boxbite_hero_editorial_1795424832776.webp';

  interface StoredBoxBiteCatalog {
    products: Array<Record<string, unknown>>;
    builderItems: Array<Record<string, unknown>>;
    updatedAt?: string;
  }

  async function readBoxBiteCatalog(supabase: SupabaseClient): Promise<StoredBoxBiteCatalog> {
    try {
      const { data, error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .download(BOXBITE_CATALOG_OBJECT);
      if (error || !data) {
        return { products: [], builderItems: [] };
      }
      const text = await data.text();
      if (!text.trim()) {
        return { products: [], builderItems: [] };
      }
      const parsed = JSON.parse(text) as Partial<StoredBoxBiteCatalog>;
      return {
        products: Array.isArray(parsed.products) ? parsed.products : [],
        builderItems: Array.isArray(parsed.builderItems) ? parsed.builderItems : [],
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      };
    } catch {
      return { products: [], builderItems: [] };
    }
  }

  async function writeBoxBiteCatalog(
    supabase: SupabaseClient,
    catalog: StoredBoxBiteCatalog
  ): Promise<void> {
    const payload: StoredBoxBiteCatalog = {
      products: catalog.products,
      builderItems: catalog.builderItems,
      updatedAt: new Date().toISOString(),
    };
    const buffer = Buffer.from(JSON.stringify(payload), 'utf8');
    const { error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(BOXBITE_CATALOG_OBJECT, buffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true,
      });
    if (error) {
      throw new Error(error.message);
    }
  }

  router.get('/box-bite-catalog', async (_req, res) => {
    try {
      const supabase = getSupabase();
      const catalog = await readBoxBiteCatalog(supabase);
      res.json({
        products: catalog.products,
        builderItems: catalog.builderItems,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load BOX & BITE catalog.');
    }
  });

  router.put('/box-bite-products/:productId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const productId = sanitizeId(req.params.productId, 'bb-prod');
      const p = (req.body || {}) as Record<string, unknown>;

      const validCategoryIds = new Set([
        'welcome-onboarding',
        'employee-appreciation',
        'executive-client',
        'conference-townhall',
        'boardroom-meals',
        'festive-hampers',
        'bulk-chocolates-cookies',
      ]);
      const categoryId =
        typeof p.categoryId === 'string' && validCategoryIds.has(p.categoryId)
          ? p.categoryId
          : 'welcome-onboarding';

      const dietary =
        p.dietary === 'non-veg' || p.dietary === 'mixed' ? p.dietary : 'veg';

      const samplePriceInr = Math.max(
        50,
        Math.min(250000, Math.round(Number(p.samplePriceInr) || 990))
      );
      const bulkStartingPriceInr = Math.max(
        50,
        Math.min(250000, Math.round(Number(p.bulkStartingPriceInr) || samplePriceInr))
      );
      const moqBulk = Math.max(2, Math.min(5000, Math.round(Number(p.moqBulk) || 10)));

      const mainImage = p.image
        ? await uploadDataUrlIfNeeded(supabase, p.image, `box-and-bite/products/${productId}`)
        : BOXBITE_FALLBACK_IMAGE;

      const rawGallery = Array.isArray(p.gallery) ? p.gallery.slice(0, 4) : [];
      const resolvedGallery: string[] = [];
      for (let i = 0; i < rawGallery.length; i++) {
        const g = rawGallery[i];
        if (typeof g !== 'string' || !g.trim()) continue;
        const uploaded = await uploadDataUrlIfNeeded(
          supabase,
          g,
          `box-and-bite/products/${productId}-g${i + 1}`
        );
        if (uploaded) resolvedGallery.push(uploaded);
      }
      const finalImage = mainImage || resolvedGallery[0] || BOXBITE_FALLBACK_IMAGE;
      const gallery = resolvedGallery.length > 0 ? resolvedGallery : [finalImage];

      const contents = Array.isArray(p.contents)
        ? p.contents
            .map((c) => (typeof c === 'string' ? c.trim().slice(0, 180) : ''))
            .filter(Boolean)
            .slice(0, 15)
        : [];

      const rawTiers = Array.isArray(p.tiers) ? p.tiers.slice(0, 5) : [];
      const tiers = rawTiers
        .map((t, idx) => {
          const obj = (t || {}) as Record<string, unknown>;
          const minQty = Math.max(1, Math.min(5000, Math.round(Number(obj.minQty) || 1)));
          const unitPriceInr = Math.max(
            50,
            Math.min(250000, Math.round(Number(obj.unitPriceInr) || samplePriceInr))
          );
          const maxQtyRaw = Number(obj.maxQty);
          return {
            id: sanitizeId(obj.id || `tier-${idx + 1}`, 'tier'),
            label: clampStr(obj.label, 2, 80, `Tier ${idx + 1}`),
            minQty,
            ...(Number.isFinite(maxQtyRaw) && maxQtyRaw >= minQty
              ? { maxQty: Math.round(maxQtyRaw) }
              : {}),
            unitPriceInr,
            note: clampStr(obj.note, 0, 120, ''),
          };
        })
        .filter((t) => Boolean(t.label));

      const rawVariants = Array.isArray(p.variants) ? p.variants.slice(0, 6) : [];
      const variants = rawVariants.map((v, idx) => {
        const obj = (v || {}) as Record<string, unknown>;
        return {
          id: sanitizeId(obj.id || `var-${idx + 1}`, 'var'),
          label: clampStr(obj.label, 2, 100, `Variant ${idx + 1}`),
          dietary: obj.dietary === 'non-veg' ? 'non-veg' : 'veg',
          priceDeltaInr: Math.max(-5000, Math.min(50000, Math.round(Number(obj.priceDeltaInr) || 0))),
          contentsNote: clampStr(obj.contentsNote, 0, 200, ''),
        };
      });

      const cust = (p.customisationSupported || {}) as Record<string, unknown>;
      const disc = (p.disclosures || {}) as Record<string, unknown>;
      const name = clampStr(p.name, 2, 120, 'BOX & BITE Corporate Box');

      const sanitizedProduct: Record<string, unknown> = {
        id: productId,
        slug: sanitizeSlug(p.slug || name),
        sku: clampStr(p.sku, 2, 32, 'BB-CUS-01').toUpperCase(),
        name,
        categoryId,
        categoryName: clampStr(p.categoryName, 2, 90, 'Employee Welcome / Onboarding Boxes'),
        subtitle: clampStr(p.subtitle, 2, 220, 'Curated corporate gifting box'),
        description: clampStr(p.description, 2, 1000, 'Custom curated Indian corporate gift box.'),
        dietary,
        dietaryBadgeText: clampStr(
          p.dietaryBadgeText,
          2,
          50,
          dietary === 'veg'
            ? '100% Vegetarian'
            : dietary === 'non-veg'
              ? 'Non-Vegetarian'
              : 'Veg & Non-Veg Options'
        ),
        servingsInfo: clampStr(p.servingsInfo, 2, 100, 'Curated for 1 recipient'),
        netWeightOrCount: clampStr(p.netWeightOrCount, 2, 100, '400g net'),
        moqSingleSample: p.moqSingleSample !== false,
        moqBulk,
        samplePriceInr,
        bulkStartingPriceInr,
        isDemoPrice: Boolean(p.isDemoPrice),
        featured: Boolean(p.featured),
        image: finalImage,
        gallery,
        contents:
          contents.length > 0
            ? contents
            : ['Assorted BOX & BITE artisanal assortment'],
        tiers:
          tiers.length > 0
            ? tiers
            : [
                {
                  id: 'sample',
                  label: 'Single Sample Box',
                  minQty: 1,
                  maxQty: 1,
                  unitPriceInr: samplePriceInr,
                  note: 'Sample dispatch rate',
                },
                {
                  id: 'bulk-moq',
                  label: `Corporate Pack (${moqBulk}+ boxes)`,
                  minQty: moqBulk,
                  unitPriceInr: bulkStartingPriceInr,
                  note: 'Includes custom logo sleeve option',
                },
              ],
        variants:
          variants.length > 0
            ? variants
            : [
                {
                  id: 'standard-veg',
                  label:
                    dietary === 'non-veg'
                      ? 'Non-Vegetarian Standard Edition'
                      : '100% Vegetarian Standard Edition',
                  dietary: dietary === 'non-veg' ? 'non-veg' : 'veg',
                  priceDeltaInr: 0,
                  contentsNote: 'Prepared fresh in BOX & BITE partner kitchen.',
                },
              ],
        customisationSupported: {
          logoBellySleeve: cust.logoBellySleeve !== false,
          ribbonChoice: cust.ribbonChoice !== false,
          printedWelcomeCard: cust.printedWelcomeCard !== false,
          foilStampingMinQty: Math.max(
            10,
            Math.min(1000, Math.round(Number(cust.foilStampingMinQty) || 25))
          ),
        },
        disclosures: {
          ingredientsPlaceholder: clampStr(
            disc.ingredientsPlaceholder,
            2,
            600,
            'Placeholder ingredient list — final kitchen ingredient sheet provided with confirmed corporate batch.'
          ),
          allergensPlaceholder: clampStr(
            disc.allergensPlaceholder,
            2,
            600,
            'Prepared in a kitchen handling dairy, wheat/gluten, soy, peanuts, and tree nuts. Request batch-specific allergen sheet before dispatch.'
          ),
          shelfLifeAndStorage: clampStr(
            disc.shelfLifeAndStorage,
            2,
            300,
            'Store in a cool, dry place below 24°C away from direct sunlight.'
          ),
          deliveryTimeline: clampStr(
            disc.deliveryTimeline,
            2,
            300,
            'Samples dispatch in 2–4 business days; bulk branded batches ship in 5–8 business days.'
          ),
        },
        active: p.active !== false,
        isCloudSaved: true,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.uid,
      };

      const catalog = await readBoxBiteCatalog(supabase);
      const nextProducts = catalog.products.filter((item) => item.id !== productId);
      nextProducts.unshift(sanitizedProduct);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        products: nextProducts,
      });

      await recordAdminAuditLog(supabase, req.user, {
        action: 'box_bite_product_saved',
        targetType: 'box_bite_product',
        targetId: productId,
        targetLabel: name,
        details: `sample=₹${samplePriceInr} · active=${sanitizedProduct.active}`,
      });

      res.json({ product: sanitizedProduct });
    } catch (err) {
      handleApiError(res, err, 'Failed to save BOX & BITE product.');
    }
  });

  router.delete('/box-bite-products/:productId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const productId = sanitizeId(req.params.productId);
      const catalog = await readBoxBiteCatalog(supabase);
      const nextProducts = catalog.products.filter((item) => item.id !== productId);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        products: nextProducts,
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: 'box_bite_product_deleted',
        targetType: 'box_bite_product',
        targetId: productId,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete BOX & BITE product.');
    }
  });

  router.put('/box-bite-builder-items/:itemId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const itemId = sanitizeId(req.params.itemId, 'bb-item');
      const b = (req.body || {}) as Record<string, unknown>;
      const validGroups = new Set([
        'Snacks & Savouries',
        'Roasted Nuts',
        'Artisanal Chocolates',
        'Cookies & Brownies',
        'Beverages',
      ]);
      const group =
        typeof b.group === 'string' && validGroups.has(b.group)
          ? b.group
          : 'Snacks & Savouries';

      const sanitizedItem: Record<string, unknown> = {
        id: itemId,
        name: clampStr(b.name, 2, 110, 'Custom Builder Item'),
        group,
        portion: clampStr(b.portion, 1, 60, '80g pack'),
        dietary: b.dietary === 'non-veg' ? 'non-veg' : 'veg',
        priceInr: Math.max(20, Math.min(25000, Math.round(Number(b.priceInr) || 150))),
        available: b.available !== false,
        ...(typeof b.unavailableReason === 'string' && b.unavailableReason.trim()
          ? { unavailableReason: b.unavailableReason.trim().slice(0, 80) }
          : {}),
        note: clampStr(b.note, 0, 160, ''),
        active: b.active !== false,
        isCloudSaved: true,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.uid,
      };

      const catalog = await readBoxBiteCatalog(supabase);
      const nextItems = catalog.builderItems.filter((i) => i.id !== itemId);
      nextItems.unshift(sanitizedItem);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        builderItems: nextItems,
      });

      await recordAdminAuditLog(supabase, req.user, {
        action: 'box_bite_item_saved',
        targetType: 'box_bite_item',
        targetId: itemId,
        targetLabel: String(sanitizedItem.name || itemId),
        details: `available=${String(sanitizedItem.available)}`,
      });

      res.json({ item: sanitizedItem });
    } catch (err) {
      handleApiError(res, err, 'Failed to save builder item.');
    }
  });

  router.delete('/box-bite-builder-items/:itemId', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const itemId = sanitizeId(req.params.itemId);
      const catalog = await readBoxBiteCatalog(supabase);
      const nextItems = catalog.builderItems.filter((i) => i.id !== itemId);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        builderItems: nextItems,
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: 'box_bite_item_deleted',
        targetType: 'box_bite_item',
        targetId: itemId,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete builder item.');
    }
  });

  registerRazorpayRoutes(router, {
    getSupabase,
    requireAuth,
    isRootAdmin,
    verifyFirebaseIdToken,
    mediaBucket: MEDIA_BUCKET,
    adminEmail: getPrimaryAdminEmail(),
    handleApiError,
  });

  registerLeadsRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    handleApiError,
    recordAdminAuditLog,
    verifyFirebaseIdToken,
  });

  registerLoyaltyRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    verifyFirebaseIdToken,
    mediaBucket: MEDIA_BUCKET,
    handleApiError,
    recordAdminAuditLog,
  });

  registerStampCardsRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    handleApiError,
    recordAdminAuditLog,
  });

  registerPasswordResetRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    handleApiError,
    recordAdminAuditLog,
  });

  // Lightweight rate-limited production client crash logger (no DB table required)
  router.post('/client-error', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('client-error', clientIp),
        15 * 60,
        10
      );
      if (!rl.allowed) {
        return res.status(200).json({ ok: true });
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const message = stripHtmlAndControl(String(body.message || '')).slice(0, 400);
      if (!message) {
        return res.status(200).json({ ok: true });
      }
      const path = stripHtmlAndControl(String(body.path || '/')).slice(0, 200);
      const source = stripHtmlAndControl(String(body.source || 'client')).slice(0, 40);
      const stack = stripHtmlAndControl(String(body.stack || '')).slice(0, 1000);
      const uaHeader = req.headers?.['user-agent'];
      const ua = stripHtmlAndControl(
        Array.isArray(uaHeader) ? uaHeader[0] || '' : String(uaHeader || '')
      ).slice(0, 180);

      console.error(
        '[ClientError]',
        JSON.stringify({ source, path, message, ua, ...(stack ? { stack } : {}) })
      );

      if (String(process.env.ALERT_ON_CLIENT_ERRORS || '').toLowerCase() === 'true') {
        void sendAdminAlert({
          kind: 'client_error',
          title: `Client Crash (${source}) on ${path}`,
          lines: [
            `Message: ${message}`,
            `Path: ${path}`,
            ...(ua ? [`Device: ${ua}`] : []),
          ],
        });
      }
      return res.status(200).json({ ok: true });
    } catch {
      return res.status(200).json({ ok: true });
    }
  });

  // =========================================================================
  // Campaign & Onboarding Funnel Analytics Event Log
  // Dual-mode: writes to public.analytics_events if migrated, otherwise stores
  // a capped ring buffer in site_settings (id = 'campaign_analytics_log').
  // =========================================================================
  const ALLOWED_CAMPAIGN_ANALYTICS_EVENTS = new Set([
    'landing_page_view',
    'cta_list_free_click',
    'cta_whatsapp_help_click',
    'onboarding_started',
    'onboarding_step_completed',
    'listing_submitted',
    'listing_published',
  ]);
  const ANALYTICS_FALLBACK_SETTINGS_ID = 'campaign_analytics_log';
  const MAX_FALLBACK_ANALYTICS_EVENTS = 500;

  interface StoredCampaignEvent {
    id: string;
    event_name: string;
    path: string;
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    utm_content: string | null;
    props: Record<string, string | number | boolean>;
    created_at: string;
  }

  let analyticsTableUnavailable = false;

  function shouldFallbackFromAnalyticsTable(err: { code?: string; message?: string } | null): boolean {
    if (!err) return false;
    const msg = String(err.message || '');
    return (
      err.code === '42P01' ||
      err.code === 'PGRST205' ||
      err.code === '42501' ||
      /permission denied/i.test(msg) ||
      (/analytics_events/i.test(msg) && /does not exist|could not find the table/i.test(msg))
    );
  }

  router.post('/analytics/event', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('analytics-event', clientIp),
        10 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({ ok: false, error: 'Rate limit exceeded.' });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawName = typeof body.eventName === 'string' ? body.eventName.trim() : '';
      if (!ALLOWED_CAMPAIGN_ANALYTICS_EVENTS.has(rawName)) {
        return res.status(400).json({ ok: false, error: 'Unsupported analytics event name.' });
      }

      const cleanOpt = (val: unknown, maxLen = 80): string | null => {
        if (typeof val !== 'string') return null;
        const c = stripHtmlAndControl(val).trim().slice(0, maxLen);
        return c || null;
      };

      const pathStr = cleanOpt(body.path, 160) || '/';
      const utm_source = cleanOpt(body.utm_source, 80);
      const utm_medium = cleanOpt(body.utm_medium, 80);
      const utm_campaign = cleanOpt(body.utm_campaign, 80);
      const utm_content = cleanOpt(body.utm_content, 80);

      const safeProps: Record<string, string | number | boolean> = {};
      if (body.props && typeof body.props === 'object' && !Array.isArray(body.props)) {
        const entries = Object.entries(body.props as Record<string, unknown>).slice(0, 12);
        for (const [k, v] of entries) {
          const cleanKey = k.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40);
          if (!cleanKey) continue;
          if (typeof v === 'string') {
            safeProps[cleanKey] = stripHtmlAndControl(v).trim().slice(0, 120);
          } else if (typeof v === 'number' && Number.isFinite(v)) {
            safeProps[cleanKey] = v;
          } else if (typeof v === 'boolean') {
            safeProps[cleanKey] = v;
          }
        }
      }

      const eventRecord: StoredCampaignEvent = {
        id: `evt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        event_name: rawName,
        path: pathStr,
        utm_source,
        utm_medium,
        utm_campaign,
        utm_content,
        props: safeProps,
        created_at: new Date().toISOString(),
      };

      if (!analyticsTableUnavailable) {
        const { error: insertErr } = await supabase.from('analytics_events').insert(eventRecord);
        if (!insertErr) {
          return res.status(201).json({ ok: true, id: eventRecord.id, storageMode: 'table' });
        }

        if (!shouldFallbackFromAnalyticsTable(insertErr)) {
          console.error('[analytics/event] table insert failed:', insertErr.message);
          return res.status(500).json({ ok: false, error: 'Failed to log analytics event.' });
        }
        analyticsTableUnavailable = true;
      }

      // Fallback when analytics_events table is not yet migrated/granted: append to capped ring buffer in site_settings
      const { data: existingRow } = await supabase
        .from('site_settings')
        .select('site_keywords')
        .eq('id', ANALYTICS_FALLBACK_SETTINGS_ID)
        .maybeSingle();

      let list: StoredCampaignEvent[] = [];
      if (existingRow && typeof existingRow.site_keywords === 'string' && existingRow.site_keywords.trim()) {
        try {
          const parsed = JSON.parse(existingRow.site_keywords);
          if (Array.isArray(parsed)) {
            list = parsed as StoredCampaignEvent[];
          }
        } catch {
          list = [];
        }
      }

      list.unshift(eventRecord);
      if (list.length > MAX_FALLBACK_ANALYTICS_EVENTS) {
        list = list.slice(0, MAX_FALLBACK_ANALYTICS_EVENTS);
      }

      const { error: upsertErr } = await supabase.from('site_settings').upsert(
        {
          id: ANALYTICS_FALLBACK_SETTINGS_ID,
          require_vendor_approval: false,
          snowfall_enabled: false,
          promo_enabled: false,
          promo_text: '',
          promo_cta_label: '',
          site_title: 'Campaign Analytics Event Log',
          site_description:
            'Lightweight campaign funnel events (auto-migrates to analytics_events table when created).',
          site_keywords: JSON.stringify(list),
          updated_by: 'analytics',
          updated_at: eventRecord.created_at,
        },
        { onConflict: 'id' }
      );
      if (upsertErr) {
        console.error('[analytics/event] fallback upsert failed:', upsertErr.message);
        return res.status(500).json({ ok: false, error: 'Failed to log analytics event.' });
      }

      return res
        .status(201)
        .json({ ok: true, id: eventRecord.id, storageMode: 'site_settings_fallback' });
    } catch (err) {
      handleApiError(res, err, 'Failed to log analytics event.');
    }
  });

  router.get('/analytics/events', requireAdmin, async (_req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      res.setHeader?.('Cache-Control', 'no-store');

      let events: StoredCampaignEvent[] = [];
      let storageMode: 'table' | 'site_settings_fallback' = 'table';

      let useFallback = analyticsTableUnavailable;
      if (!useFallback) {
        const { data: tableRows, error: tableErr } = await supabase
          .from('analytics_events')
          .select('id, event_name, path, utm_source, utm_medium, utm_campaign, utm_content, props, created_at')
          .order('created_at', { ascending: false })
          .limit(500);

        if (!tableErr && Array.isArray(tableRows)) {
          events = tableRows as StoredCampaignEvent[];
        } else if (shouldFallbackFromAnalyticsTable(tableErr)) {
          analyticsTableUnavailable = true;
          useFallback = true;
        } else if (tableErr) {
          throw new Error(tableErr.message);
        }
      }

      if (useFallback) {
        storageMode = 'site_settings_fallback';
        const { data: fallbackRow } = await supabase
          .from('site_settings')
          .select('site_keywords')
          .eq('id', ANALYTICS_FALLBACK_SETTINGS_ID)
          .maybeSingle();
        if (fallbackRow && typeof fallbackRow.site_keywords === 'string' && fallbackRow.site_keywords.trim()) {
          try {
            const parsed = JSON.parse(fallbackRow.site_keywords);
            if (Array.isArray(parsed)) {
              events = parsed as StoredCampaignEvent[];
            }
          } catch {
            events = [];
          }
        }
      }

      const countsByEvent: Record<string, number> = {};
      const countsBySource: Record<string, number> = {};
      const countsByCampaign: Record<string, number> = {};

      for (const evt of events) {
        countsByEvent[evt.event_name] = (countsByEvent[evt.event_name] || 0) + 1;
        const srcKey = evt.utm_source || '(direct)';
        countsBySource[srcKey] = (countsBySource[srcKey] || 0) + 1;
        if (evt.utm_campaign) {
          countsByCampaign[evt.utm_campaign] = (countsByCampaign[evt.utm_campaign] || 0) + 1;
        }
      }

      return res.json({
        ok: true,
        storageMode,
        totalEvents: events.length,
        countsByEvent,
        countsBySource,
        countsByCampaign,
        recentEvents: events.slice(0, 100),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load campaign analytics events.');
    }
  });

  return router;
}
