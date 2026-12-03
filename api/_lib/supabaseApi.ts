import crypto from 'crypto';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { registerMysteryBoxRoutes } from './mysteryBoxApi.ts';
import { registerRazorpayRoutes } from './razorpayApi.ts';
import { checkServerlessRateLimit, extractClientIp, hashRateLimitKey } from './rateLimit.ts';

const ADMIN_EMAIL = 'crosscraftedin@gmail.com';
const MEDIA_BUCKET = 'marketplace-media';
const DEFAULT_FALLBACK_IMAGE = '/src/assets/images/vendor_wedding_cake_1795190931172.webp';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function loadFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  const fallback = {
    projectId: (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'gen-lang-client-0613198330'
    ).trim(),
    firestoreDatabaseId: 'ai-studio-findmybitespimpm-e62e8cda-3b00-4f15-9a37-e7c06c6009f7',
  };
  try {
    const raw = fs.readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: parsed.projectId || fallback.projectId,
      firestoreDatabaseId: parsed.firestoreDatabaseId || fallback.firestoreDatabaseId,
    };
  } catch {
    return fallback;
  }
}

const firebaseConfig = loadFirebaseConfig();

const claimLookupAttempts = new Map<string, { count: number; resetAt: number }>();
function checkClaimLookupRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 25;
  const entry = claimLookupAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    claimLookupAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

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
          error: err instanceof Error ? err.message : 'Internal server error.',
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
  return Boolean(
    user?.email_verified === true &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === ADMIN_EMAIL
  );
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

function clampStr(raw: unknown, min: number, max: number, fallback: string): string {
  const trimmed = typeof raw === 'string' ? raw.trim().slice(0, max) : '';
  return trimmed.length >= min ? trimmed : fallback;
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

async function uploadDataUrlIfNeeded(
  supabase: SupabaseClient,
  value: unknown,
  folder: string
): Promise<string> {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('data:')) {
    return trimmed.slice(0, 2000);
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
  rawProducts: unknown
): Promise<Record<string, unknown>[]> {
  if (!Array.isArray(rawProducts)) return [];
  const validUnits = new Set(['kg', 'g', 'pcs', 'box', 'dozen', 'pax', 'custom']);
  const validPresets = new Set(['veg', 'non-veg', 'party']);

  const bounded = rawProducts.slice(0, 300);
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
      return out;
    })
  );
}

const GBP_MAPS_LINK_ID = '__gbp_maps__';
const GBP_REVIEW_LINK_ID = '__gbp_review__';
const ORDERING_CONFIG_LINK_ID = '__fmb_ordering_config__';
const EXTRA_CATEGORIES_LINK_ID = '__fmb_extra_categories__';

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
}

function sanitizeOrderingConfig(
  raw: unknown,
  opts?: { allowAdminVerificationFields?: boolean; existing?: StoredOrderingConfig; strictFssai?: boolean }
): StoredOrderingConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const upiId =
    typeof o.upiId === 'string' ? o.upiId.trim().replace(/\s+/g, '').slice(0, 80) : undefined;
  const upiPayeeName =
    typeof o.upiPayeeName === 'string' && o.upiPayeeName.trim()
      ? o.upiPayeeName.trim().slice(0, 60)
      : undefined;
  const paymentLinkUrl = sanitizeSafeHttpUrl(o.paymentLinkUrl);
  const timeSlots = Array.isArray(o.timeSlots)
    ? o.timeSlots
        .map((s) => (typeof s === 'string' ? s.trim().slice(0, 40) : ''))
        .filter(Boolean)
        .slice(0, 8)
    : undefined;
  const promoCodes = Array.isArray(o.promoCodes)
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

  // FSSAI & phoneVerified are admin-only verification fields.
  let resolvedFssai: string | undefined;
  let resolvedPhoneVerified: boolean | undefined;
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
  } else if (opts && opts.allowAdminVerificationFields === false) {
    // Non-admin write: always preserve existing admin-approved values and ignore client attempts
    resolvedFssai = opts.existing?.fssaiNumber;
    resolvedPhoneVerified = opts.existing?.phoneVerified;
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
    ...(typeof o.maxOrdersPerDay === 'number' && o.maxOrdersPerDay >= 1
      ? { maxOrdersPerDay: Math.min(500, Math.round(o.maxOrdersPerDay)) }
      : {}),
    ...(Array.isArray(o.blockedDates)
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
    ...(o.advancePaymentEnabled === true ? { advancePaymentEnabled: true } : {}),
    ...(typeof o.advancePercent === 'number' && o.advancePercent >= 10 && o.advancePercent <= 90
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
      ? { startingPriceUnit: o.startingPriceUnit.trim().slice(0, 32) }
      : {}),
    ...(typeof o.startingPriceLabel === 'string' && o.startingPriceLabel.trim()
      ? { startingPriceLabel: o.startingPriceLabel.trim().slice(0, 40) }
      : {}),
    ...(o.customStartingPrice === true ? { customStartingPrice: true } : {}),
    ...(typeof o.secondaryStartingPriceUsd === 'number' && o.secondaryStartingPriceUsd > 0
      ? { secondaryStartingPriceUsd: Math.min(100000, Number(o.secondaryStartingPriceUsd)) }
      : {}),
    ...(typeof o.secondaryStartingPriceUnit === 'string' && o.secondaryStartingPriceUnit.trim()
      ? { secondaryStartingPriceUnit: o.secondaryStartingPriceUnit.trim().slice(0, 32) }
      : {}),
    ...(typeof o.secondaryStartingPriceLabel === 'string' && o.secondaryStartingPriceLabel.trim()
      ? { secondaryStartingPriceLabel: o.secondaryStartingPriceLabel.trim().slice(0, 40) }
      : {}),
  };
}

function extractGbpAndCustomLinks(raw: unknown): {
  customLinks?: Array<{ id: string; title: string; url: string; badge?: string }>;
  googleMapsUrl?: string;
  googleReviewUrl?: string;
  orderingConfig?: StoredOrderingConfig;
  extraCategories?: string[];
} {
  if (!Array.isArray(raw)) return {};
  let googleMapsUrl: string | undefined;
  let googleReviewUrl: string | undefined;
  let orderingConfig: StoredOrderingConfig | undefined;
  let extraCategories: string[] | undefined;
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
  allowAdminVerificationFields = false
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
      id === EXTRA_CATEGORIES_LINK_ID
    ) {
      continue;
    }
    const safeUrl = sanitizeSafeHttpUrl(l.url);
    const title = typeof l.title === 'string' ? l.title.trim().slice(0, 60) : '';
    if (!safeUrl || !title) continue;
    regular.push({
      id,
      title,
      url: safeUrl.slice(0, 300),
      ...(typeof l.badge === 'string' && l.badge.trim()
        ? { badge: l.badge.trim().slice(0, 24) }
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
          existing: existing.orderingConfig,
        })
      : existing.orderingConfig;
  const resolvedExtraCategories =
    nextExtraCategories !== undefined
      ? sanitizeExtraCategories(nextExtraCategories, primaryCategory)
      : sanitizeExtraCategories(existing.extraCategories, primaryCategory);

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
  return regular;
}

function rowToVendor(row: Record<string, unknown>) {
  const { customLinks, googleMapsUrl, googleReviewUrl, orderingConfig, extraCategories } =
    extractGbpAndCustomLinks(row.custom_links);
  const primaryCategory = typeof row.category === 'string' ? row.category : 'Bakers & Cakes';
  const cleanedExtraCategories = sanitizeExtraCategories(extraCategories, primaryCategory);
  return {
    id: String(row.id || ''),
    ownerId: typeof row.owner_id === 'string' ? row.owner_id : undefined,
    status:
      row.status === 'paused' || row.status === 'pending_review' ? row.status : 'active',
    slug: typeof row.slug === 'string' ? row.slug : sanitizeSlug(row.id),
    name: typeof row.name === 'string' ? row.name : 'Vendor',
    marketplace: row.marketplace === 'party' ? 'party' : 'food',
    category: primaryCategory,
    ...(cleanedExtraCategories && cleanedExtraCategories.length > 0
      ? { extraCategories: cleanedExtraCategories }
      : {}),
    country: typeof row.country === 'string' ? row.country : 'India',
    state: typeof row.state === 'string' ? row.state : 'Maharashtra',
    city: typeof row.city === 'string' ? row.city : 'Mumbai',
    area: typeof row.area === 'string' ? row.area : 'City Center',
    lat: typeof row.lat === 'number' ? row.lat : 19.076,
    lng: typeof row.lng === 'number' ? row.lng : 72.8777,
    whatsappNumber:
      typeof row.whatsapp_number === 'string' ? row.whatsapp_number : '919820001122',
    planTier:
      row.plan_tier === 'pro' || row.plan_tier === 'business' ? 'business' : 'free',
    monthlyAutoPay: Boolean(row.monthly_auto_pay),
    priceTier: typeof row.price_tier === 'string' ? row.price_tier : '$$',
    startingPriceUsd:
      typeof row.starting_price_usd === 'number' ? row.starting_price_usd : 50,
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
      typeof row.christmas_offer === 'string' && row.christmas_offer.trim()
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
    serviceAreas: Array.isArray(row.service_areas) ? row.service_areas : [],
    allStatesCoverage: Boolean(row.all_states_coverage),
    serviceStates: Array.isArray(row.service_states) ? row.service_states : undefined,
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    image:
      typeof row.image === 'string' &&
      row.image.trim() &&
      row.image.trim() !== '/src/assets/images/cat-bakers.png'
        ? row.image
        : DEFAULT_FALLBACK_IMAGE,
    logo: typeof row.logo === 'string' && row.logo.trim() ? row.logo : undefined,
    gallery: Array.isArray(row.gallery) ? row.gallery : undefined,
    products: Array.isArray(row.products) ? row.products : [],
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
    claimStatus:
      row.claim_status === 'pending' || row.claim_status === 'claimed'
        ? row.claim_status
        : 'none',
    claimedByToken:
      typeof row.claimed_by_token === 'string' && row.claimed_by_token.trim()
        ? row.claimed_by_token
        : undefined,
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

function rowToReview(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    authorId: typeof row.author_id === 'string' ? row.author_id : undefined,
    author: String(row.author_name || 'Verified Customer'),
    role: String(row.event_type || 'Verified Booking'),
    date: formatDateLabel(row.created_at),
    rating: typeof row.rating === 'number' ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: String(row.comment || ''),
    isCloud: true,
  };
}

function rowToAdminReview(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    vendorId: String(row.vendor_id || ''),
    authorId: String(row.author_id || ''),
    authorName: String(row.author_name || 'Customer'),
    eventType: String(row.event_type || 'Booking'),
    rating: typeof row.rating === 'number' ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: String(row.comment || ''),
    createdAt: formatDateLabel(row.created_at),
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
    image: typeof row.image === 'string' && row.image.trim() ? row.image.trim() : undefined,
    popular: Boolean(row.popular),
    presets: Array.isArray(row.presets) ? row.presets : undefined,
    active: row.active !== false,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : undefined,
    isCloudSaved: true,
  };
}

function rowToStoreClaim(row: Record<string, unknown>) {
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
  };
}

const PASSCODE_LOCK_DAYS = 30;
const PASSCODE_LOCK_MS = PASSCODE_LOCK_DAYS * 24 * 60 * 60 * 1000;

function rowToAdminTransfer(row: Record<string, unknown>) {
  const rawIssued =
    typeof row.updated_at === 'string' && row.updated_at
      ? row.updated_at
      : typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : '';
  const issuedMs = rawIssued ? Date.parse(rawIssued) : NaN;
  const issuedAtIso = Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : undefined;
  const lockedUntilIso = Number.isFinite(issuedMs)
    ? new Date(issuedMs + PASSCODE_LOCK_MS).toISOString()
    : undefined;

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
    issuedAtIso,
    lockedUntilIso,
  };
}

function handleApiError(res: Response, err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : fallback;
  const explicitStatus =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const status =
    Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus <= 599
      ? explicitStatus
      : message.includes('not configured on the server')
        ? 503
        : 500;
  console.error('[Supabase API Error]:', err);
  return res.status(status).json({ error: message || fallback });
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

  // --- VENDORS ---
  router.get('/vendors', async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('vendors')
        .select('*')
        .eq('status', 'active')
        .order('updated_at', { ascending: false })
        .limit(250);
      if (error) throw new Error(error.message);
      res.json({ vendors: (data || []).map((r) => rowToVendor(r as Record<string, unknown>)) });
    } catch (err) {
      handleApiError(res, err, 'Failed to load vendors.');
    }
  });

  router.get('/vendors/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const query = supabase.from('vendors').select('*');
      const scoped = isRootAdmin(req.user)
        ? query.order('updated_at', { ascending: false }).limit(500)
        : query.eq('owner_id', req.user!.uid).order('updated_at', { ascending: false });
      const { data, error } = await scoped;
      if (error) throw new Error(error.message);
      res.json({ vendors: (data || []).map((r) => rowToVendor(r as Record<string, unknown>)) });
    } catch (err) {
      handleApiError(res, err, 'Failed to load your storefronts.');
    }
  });

  router.get('/vendors/admin', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('vendors')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      res.json({ vendors: (data || []).map((r) => rowToVendor(r as Record<string, unknown>)) });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all storefronts.');
    }
  });

  router.post('/vendors', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const body = (req.body || {}) as Record<string, unknown>;
      const vendor = (body.vendor && typeof body.vendor === 'object'
        ? body.vendor
        : body) as Record<string, unknown>;
      const requestedStatus =
        body.initialStatus === 'pending_review' ? 'pending_review' : 'active';
      const resolvedStatus = admin ? 'active' : requestedStatus;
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
      const gallery = Array.isArray(vendor.gallery)
        ? (
            await Promise.all(
              vendor.gallery
                .slice(0, 6)
                .map((g) => uploadDataUrlIfNeeded(supabase, g, `vendors/${vendorId}/gallery`))
            )
          ).filter(Boolean)
        : [];
      const products = await normalizeProductsForStorage(supabase, vendorId, vendor.products);

      const nowIso = new Date().toISOString();
      const row = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name: clampStr(vendor.name, 2, 100, 'My Vendor Studio'),
        marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
        category: clampStr(vendor.category, 2, 80, 'Bakers & Cakes'),
        country: clampStr(vendor.country, 2, 60, 'India'),
        state: clampStr(vendor.state, 1, 80, 'Telangana'),
        city: clampStr(vendor.city, 2, 80, 'Hyderabad'),
        area: clampStr(vendor.area || vendor.city, 1, 100, String(vendor.city || 'City Center')),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: sanitizeDigits(vendor.whatsappNumber),
        // Non-admin storefronts start on Free until Razorpay subscription payment is verified
        plan_tier:
          admin && (vendor.planTier === 'pro' || vendor.planTier === 'business')
            ? vendor.planTier
            : 'free',
        monthly_auto_pay: admin ? Boolean(vendor.monthlyAutoPay) : false,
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
        tagline: clampStr(vendor.tagline, 1, 200, 'Local event specialist'),
        description: clampStr(
          vendor.description || vendor.tagline,
          1,
          1500,
          'Local event specialist.'
        ),
        promo_banner:
          typeof vendor.promoBanner === 'string' && vendor.promoBanner.trim()
            ? vendor.promoBanner.trim().slice(0, 140)
            : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer:
          typeof vendor.christmasOffer === 'string' && vendor.christmasOffer.trim()
            ? vendor.christmasOffer.trim().slice(0, 160)
            : null,
        service_areas: Array.isArray(vendor.serviceAreas)
          ? vendor.serviceAreas.map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 25)
          : [String(vendor.city || 'Hyderabad')],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates)
          ? vendor.serviceStates.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 40)
          : [],
        specialties: Array.isArray(vendor.specialties)
          ? vendor.specialties.map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 10)
          : [String(vendor.category || 'Bakers & Cakes')],
        image,
        logo,
        gallery,
        products,
        custom_builder_enabled:
          (vendor.planTier === 'pro' || vendor.planTier === 'business') &&
          Boolean(vendor.customBuilderEnabled),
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
            ? vendor.instagramHandle.trim().slice(0, 80)
            : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          vendor.orderingConfig,
          vendor.extraCategories,
          clampStr(vendor.category, 2, 80, 'Bakers & Cakes'),
          admin
        ),
        claim_status: 'none',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { data, error } = await supabase.from('vendors').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      res.status(201).json({ vendor: rowToVendor(data as Record<string, unknown>) });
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
        .select('id, owner_id, status, plan_tier, category, custom_links')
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
        patch.promo_banner = String(updates.promoBanner || '').trim().slice(0, 140) || null;
      if (updates.christmasSpecial !== undefined)
        patch.christmas_special = Boolean(updates.christmasSpecial);
      if (updates.christmasOffer !== undefined)
        patch.christmas_offer = String(updates.christmasOffer || '').trim().slice(0, 160) || null;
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
        patch.instagram_handle = String(updates.instagramHandle || '').trim().slice(0, 80) || null;
      if (
        Array.isArray(updates.customLinks) ||
        updates.googleMapsUrl !== undefined ||
        updates.googleReviewUrl !== undefined ||
        updates.orderingConfig !== undefined ||
        updates.extraCategories !== undefined ||
        updates.category !== undefined
      ) {
        const resolvedPrimaryCategory = String(
          patch.category || existing.category || 'Bakers & Cakes'
        );
        patch.custom_links = buildStoredCustomLinks(
          existing.custom_links,
          updates.customLinks,
          updates.googleMapsUrl,
          updates.googleReviewUrl,
          updates.orderingConfig,
          updates.extraCategories,
          resolvedPrimaryCategory,
          admin
        );
      }
      if (updates.whatsappNumber !== undefined)
        patch.whatsapp_number = sanitizeDigits(updates.whatsappNumber);
      if (updates.planTier === 'free' || updates.planTier === 'pro' || updates.planTier === 'business') {
        const currentlyPaid = existing.plan_tier === 'business' || existing.plan_tier === 'pro';
        const wantsPaid = updates.planTier === 'business' || updates.planTier === 'pro';
        // Non-admin users can downgrade to free anytime, but upgrading to Business Plan requires verified Razorpay checkout
        if (admin || !wantsPaid || currentlyPaid) {
          patch.plan_tier = updates.planTier;
        }
      }
      if (updates.monthlyAutoPay !== undefined) {
        if (admin || updates.monthlyAutoPay === false) {
          patch.monthly_auto_pay = Boolean(updates.monthlyAutoPay);
        }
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
        patch.products = await normalizeProductsForStorage(supabase, vendorId, updates.products);
      }
      const effectivePlanTier =
        (typeof patch.plan_tier === 'string' ? patch.plan_tier : existing.plan_tier) || 'free';
      const effectiveIsPaid = effectivePlanTier === 'business' || effectivePlanTier === 'pro';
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
        .select('owner_id')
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
  router.get('/bookings/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('customer_id', req.user!.uid)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({ bookings: (data || []).map((r) => rowToBooking(r as Record<string, unknown>)) });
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
      res.json({ bookings: (data || []).map((r) => rowToBooking(r as Record<string, unknown>)) });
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
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw new Error(error.message);
      res.json({ bookings: (data || []).map((r) => rowToBooking(r as Record<string, unknown>)) });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all bookings.');
    }
  });

  router.post('/bookings', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const b = (req.body?.booking || req.body || {}) as Record<string, unknown>;
      const bookingId = sanitizeId(b.id || `bk-${Date.now()}`, 'bk');
      const nowIso = new Date().toISOString();
      const row = {
        id: bookingId,
        reference: sanitizeId(b.reference || bookingId, 'ref'),
        customer_id: user.uid,
        vendor_id: sanitizeId(b.vendorId || 'vendor'),
        vendor_owner_id: sanitizeId(req.body?.vendorOwnerId || b.vendorOwnerId || 'platform'),
        vendor_name: clampStr(b.vendorName, 1, 120, 'Vendor'),
        vendor_city: clampStr(b.vendorCity, 1, 120, 'City'),
        vendor_category: clampStr(b.vendorCategory, 1, 80, 'Events'),
        package_name: clampStr(b.packageName, 1, 240, 'Event Package'),
        estimated_usd: Math.max(0, Math.min(500000, Number(b.estimatedUsd) || 0)),
        event_date: clampStr(b.eventDate, 6, 30, '2026-12-20'),
        guests: Math.max(1, Math.min(100000, Math.round(Number(b.guests) || 50))),
        customer_name: clampStr(b.customerName, 1, 100, 'Customer'),
        customer_email: clampStr(b.customerEmail, 3, 160, user.email || 'customer@example.com'),
        notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 1000) : '',
        status: 'Confirmed Enquiry',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { data, error } = await supabase.from('bookings').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      res.status(201).json({ booking: rowToBooking(data as Record<string, unknown>) });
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
        .select('event_date, status')
        .eq('vendor_id', vendorId)
        .gte('event_date', todayIso);
      if (error) throw new Error(error.message);
      const countsByDate: Record<string, number> = {};
      for (const row of data || []) {
        const st = String((row as Record<string, unknown>).status || '');
        if (st === 'Cancelled') continue;
        const dt = String((row as Record<string, unknown>).event_date || '').slice(0, 10);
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

      // Per-IP serverless rate limit for guest direct orders (10 orders per 15 min)
      if (customerId === 'guest') {
        const clientIp = extractClientIp(req.headers, req.ip);
        const rl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey('orders-direct-guest', clientIp),
          15 * 60,
          10
        );
        if (!rl.allowed) {
          res.status(429).json({
            error: `Too many order requests from this device. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: rl.retryAfterSeconds,
          });
          return;
        }
      }

      const b = (req.body?.order || req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(b.vendorId || 'vendor');
      const { data: vendorRow } = await supabase
        .from('vendors')
        .select('id, owner_id, name, city, category, plan_tier, custom_links, products')
        .eq('id', vendorId)
        .maybeSingle();

      const eventDate = clampStr(b.eventDate, 6, 30, new Date().toISOString().split('T')[0]);
      const normalizedDate = eventDate.slice(0, 10);

      const extracted = vendorRow ? extractGbpAndCustomLinks(vendorRow.custom_links) : {};
      const oc = extracted.orderingConfig;
      const vendorPlan = String(vendorRow?.plan_tier || 'free');
      const isBusinessVendor = Boolean(vendorRow && (vendorPlan === 'business' || vendorPlan === 'pro'));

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

      const row = {
        id: orderId,
        reference: orderRef,
        customer_id: customerId,
        vendor_id: vendorRow?.id || vendorId,
        vendor_owner_id: String(vendorRow?.owner_id || b.vendorOwnerId || 'platform'),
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
        notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 1200) : '',
        status: 'New Order',
        created_at: nowIso,
        updated_at: nowIso,
      };
      const { data, error } = await supabase.from('bookings').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      res.status(201).json({ booking: rowToBooking(data as Record<string, unknown>) });
    } catch (err) {
      handleApiError(res, err, 'Failed to place direct online order.');
    }
  };

  router.post('/orders/direct', handleCreateDirectOrder);
  router.post('/bookings/direct', handleCreateDirectOrder);

  router.patch('/bookings/:bookingId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const bookingId = sanitizeId(req.params.bookingId);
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
        .select('customer_id, vendor_owner_id, status')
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

      const { data: existing } = await supabase
        .from('bookings')
        .select('customer_id')
        .eq('id', bookingId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Booking not found.' });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
      if (error) throw new Error(error.message);
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete booking.');
    }
  });

  // --- REVIEWS ---
  router.get('/reviews', async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId(req.query.vendorId);
      const { data, error } = await supabase
        .from('reviews')
        .select('*')
        .eq('vendor_id', vendorId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      res.json({ reviews: (data || []).map((r) => rowToReview(r as Record<string, unknown>)) });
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
        .limit(30);
      if (error) throw new Error(error.message);

      const rawReviews = (reviewRows || []) as Array<Record<string, unknown>>;
      const vendorIds = Array.from(
        new Set(
          rawReviews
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

      const publicReviews = rawReviews
        .map((r) => {
          const vid = typeof r.vendor_id === 'string' ? r.vendor_id : '';
          const v = activeVendorMap.get(vid);
          if (!v) return null;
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
            comment: String(r.comment || ''),
            date: formatDateLabel(r.created_at),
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
        .limit(150);
      if (error) throw new Error(error.message);
      res.json({
        reviews: (data || []).map((r) => rowToAdminReview(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load all reviews.');
    }
  });

  router.post('/reviews', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const vendorId = sanitizeId(req.body?.vendorId);
      const reviewId = sanitizeId(`rev-${vendorId.slice(0, 24)}-${Date.now()}`, 'rev');
      const row = {
        id: reviewId,
        vendor_id: vendorId,
        author_id: user.uid,
        author_name: clampStr(
          req.body?.authorName || user.name || user.email?.split('@')[0] || 'Customer',
          1,
          80,
          'Customer'
        ),
        event_type: clampStr(req.body?.eventType, 2, 60, 'Event Booking'),
        rating: Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5))),
        comment: clampStr(req.body?.comment, 5, 600, 'Wonderful experience and service.'),
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('reviews').insert(row);
      if (error) throw new Error(error.message);
      res.status(201).json({ ok: true, id: reviewId });
    } catch (err) {
      handleApiError(res, err, 'Failed to submit review.');
    }
  });

  router.delete('/reviews/:reviewId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const reviewId = sanitizeId(req.params.reviewId);
      const { data: existing } = await supabase
        .from('reviews')
        .select('author_id')
        .eq('id', reviewId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Review not found.' });
      if (!admin && existing.author_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      const { error } = await supabase.from('reviews').delete().eq('id', reviewId);
      if (error) throw new Error(error.message);
      res.json({ ok: true });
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
      const input = (req.body || {}) as Record<string, unknown>;
      const requestId = sanitizeId(`req-${Date.now()}`, 'req');
      const categories = Array.isArray(input.categories)
        ? input.categories.map((c) => String(c).trim().slice(0, 80)).filter(Boolean).slice(0, 4)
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
        occasion: clampStr(input.occasion, 2, 60, 'Celebration'),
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
        .select('customer_id')
        .eq('id', requestId)
        .maybeSingle();
      if (!existing) return res.status(404).json({ error: 'Event request not found.' });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }
      const { error } = await supabase.from('event_requests').delete().eq('id', requestId);
      if (error) throw new Error(error.message);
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
      res.json({ quotes: (data || []).map((r) => rowToEventQuote(r as Record<string, unknown>)) });
    } catch (err) {
      handleApiError(res, err, 'Failed to load quotes.');
    }
  });

  router.post('/event-requests/:requestId/quotes', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const requestId = sanitizeId(req.params.requestId);

      const { data: parentReq } = await supabase
        .from('event_requests')
        .select('id, customer_id, status')
        .eq('id', requestId)
        .maybeSingle();
      if (!parentReq || parentReq.status !== 'open') {
        return res.status(400).json({ error: 'This event request is no longer open.' });
      }

      const vendor = (req.body?.vendor || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(vendor.id || 'vendor');
      const quoteId = sanitizeId(`q-${vendorId.slice(0, 24)}-${Date.now()}`, 'q');
      const row = {
        id: quoteId,
        request_id: requestId,
        request_customer_id: String(parentReq.customer_id),
        vendor_owner_id: user.uid,
        vendor_id: vendorId,
        vendor_name: clampStr(vendor.name, 2, 100, 'Vendor'),
        vendor_slug: sanitizeSlug(vendor.slug || vendor.name),
        vendor_whatsapp: sanitizeDigits(vendor.whatsappNumber),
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
  router.get('/site-settings', async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data: rows } = await supabase
        .from('site_settings')
        .select('*')
        .in('id', ['global', 'contact_info', 'payment_controls']);
      const list = (rows || []) as Array<Record<string, unknown>>;
      const data = list.find((r) => r.id === 'global');
      const contactRow = list.find((r) => r.id === 'contact_info');
      const paymentRow = list.find((r) => r.id === 'payment_controls');
      if (!data && !contactRow && !paymentRow) return res.json({ settings: null });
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
          ...(contactRow && typeof contactRow.site_title === 'string' && contactRow.site_title.trim()
            ? { contactEmail: contactRow.site_title.trim() }
            : {}),
          ...(contactRow &&
          typeof contactRow.site_description === 'string' &&
          contactRow.site_description.trim()
            ? { contactPhone: contactRow.site_description.trim() }
            : {}),
          updatedBy: typeof data?.updated_by === 'string' ? data.updated_by : undefined,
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

      if (typeof s.contactEmail === 'string' || typeof s.contactPhone === 'string') {
        const contactEmail = clampStr(s.contactEmail, 3, 120, 'hello@findmybites.com');
        const contactPhone = clampStr(s.contactPhone, 5, 40, '+91 90526 81374');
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
            site_keywords: '',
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
          } else if (/^https?:\/\//i.test(rawQr)) {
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

      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to save site settings.');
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
      res.json({
        transfers: (transfersRes.data || []).map((r) =>
          rowToAdminTransfer(r as Record<string, unknown>)
        ),
        claims: (claimsRes.data || []).map((r) => rowToStoreClaim(r as Record<string, unknown>)),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load store transfers.');
    }
  });

  router.post('/concierge/create-store', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const { vendor, targetPhone, passcode, claimId } = req.body as {
        vendor: Record<string, unknown>;
        targetPhone: string;
        passcode: string;
        claimId: string;
      };
      const cleanPhone = sanitizeDigits(targetPhone);
      const cleanPasscode = String(passcode || '')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 24);
      const safeClaimId = String(claimId || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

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
        vendorId = sanitizeId(`${vendorId.slice(0, 96)}-${crypto.randomBytes(3).toString('hex')}`, 'vendor');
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
      const products = await normalizeProductsForStorage(supabase, vendorId, vendor.products);

      const vendorRow = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name,
        marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
        category: clampStr(vendor.category, 2, 80, 'Bakers & Cakes'),
        country: clampStr(vendor.country, 2, 60, 'India'),
        state: clampStr(vendor.state, 1, 80, 'Telangana'),
        city: clampStr(vendor.city, 2, 80, 'Hyderabad'),
        area: clampStr(vendor.area || vendor.city, 1, 100, String(vendor.city || 'Hyderabad')),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: cleanPhone,
        plan_tier:
          vendor.planTier === 'pro' || vendor.planTier === 'business' ? vendor.planTier : 'free',
        monthly_auto_pay: Boolean(vendor.monthlyAutoPay),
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
        verified: Boolean(vendor.verified),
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
            ? vendor.promoBanner.trim().slice(0, 140)
            : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer:
          typeof vendor.christmasOffer === 'string' && vendor.christmasOffer.trim()
            ? vendor.christmasOffer.trim().slice(0, 160)
            : null,
        service_areas: Array.isArray(vendor.serviceAreas)
          ? vendor.serviceAreas.map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 10)
          : [String(vendor.city || 'Hyderabad')],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates)
          ? vendor.serviceStates.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 40)
          : [],
        specialties: Array.isArray(vendor.specialties)
          ? vendor.specialties.map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 10)
          : [String(vendor.category || 'Bakers & Cakes')],
        image,
        logo,
        products,
        custom_builder_enabled:
          (vendor.planTier === 'pro' || vendor.planTier === 'business') &&
          Boolean(vendor.customBuilderEnabled),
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
            ? vendor.instagramHandle.trim().slice(0, 80)
            : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          vendor.orderingConfig,
          vendor.extraCategories,
          clampStr(vendor.category, 2, 80, 'Bakers & Cakes')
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

      res.status(201).json({
        vendor: rowToVendor(savedVendor as Record<string, unknown>),
        transfer: rowToAdminTransfer(savedTransfer as Record<string, unknown>),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create concierge store transfer.');
    }
  });

  router.post('/concierge/issue-transfer', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const { vendorId, vendorName, vendorSlug, targetPhone, passcode, claimId, previousClaimId } =
        req.body as Record<string, string>;
      const safeVendorId = sanitizeId(vendorId);
      const cleanPhone = sanitizeDigits(targetPhone);
      const cleanPasscode = String(passcode || '')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 24);
      const safeClaimId = String(claimId || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

      // Enforce 30-day passcode lock: keep the exact same passcode unchanged for 1 month
      const { data: existingTransfer } = await supabase
        .from('admin_transfers')
        .select('*')
        .eq('vendor_id', safeVendorId)
        .maybeSingle();

      if (existingTransfer && existingTransfer.status === 'pending') {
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
            if (String(existingTransfer.claim_id || '').toLowerCase() === safeClaimId) {
              return res.json({
                transfer: rowToAdminTransfer(existingTransfer as Record<string, unknown>),
              });
            }
            const unlockLabel = formatDateLabel(new Date(unlockMs).toISOString());
            return res.status(409).json({
              error: `Passcode ${String(existingTransfer.passcode || '')} is locked for 30 days (until ${unlockLabel}) so the same code stays valid for the baker.`,
            });
          }
        }
      }

      const nowIso = new Date().toISOString();

      if (previousClaimId && previousClaimId !== safeClaimId && /^[a-f0-9]{64}$/.test(previousClaimId)) {
        await supabase
          .from('store_claims')
          .update({ status: 'revoked', updated_at: nowIso })
          .eq('claim_id', previousClaimId)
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

      res.json({ transfer: rowToAdminTransfer(savedTransfer as Record<string, unknown>) });
    } catch (err) {
      handleApiError(res, err, 'Failed to issue transfer.');
    }
  });

  router.post('/concierge/revoke', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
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
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to revoke transfer.');
    }
  });

  router.post('/concierge/claim-lookup', async (req, res) => {
    try {
      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0].trim()
          : req.ip) || 'unknown';
      if (!checkClaimLookupRateLimit(clientIp)) {
        return res
          .status(429)
          .json({ error: 'Too many passcode attempts. Please wait a few minutes and try again.' });
      }
      const supabase = getSupabase();
      const claimId = String(req.body?.claimId || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(claimId)) {
        return res.json({ claim: null });
      }
      const { data } = await supabase
        .from('store_claims')
        .select('*')
        .eq('claim_id', claimId)
        .maybeSingle();
      if (!data) return res.json({ claim: null });
      res.json({ claim: rowToStoreClaim(data as Record<string, unknown>), claimId });
    } catch (err) {
      handleApiError(res, err, 'Failed to look up store claim.');
    }
  });

  router.post('/concierge/redeem', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const claimId = String(req.body?.claimId || '').toLowerCase();
      const vendorId = sanitizeId(req.body?.vendorId);
      if (!/^[a-f0-9]{64}$/.test(claimId)) {
        return res.status(400).json({ error: 'Invalid claim token.' });
      }

      const { data: claim } = await supabase
        .from('store_claims')
        .select('*')
        .eq('claim_id', claimId)
        .maybeSingle();
      if (!claim || claim.status !== 'pending' || claim.vendor_id !== vendorId) {
        return res.status(400).json({ error: 'Claim ticket is invalid or already redeemed.' });
      }

      const nowIso = new Date().toISOString();
      const { data: claimedRow, error: cErr } = await supabase
        .from('store_claims')
        .update({ status: 'claimed', claimed_by: user.uid, updated_at: nowIso })
        .eq('claim_id', claimId)
        .eq('status', 'pending')
        .select('claim_id')
        .maybeSingle();
      if (cErr) throw new Error(cErr.message);
      if (!claimedRow) {
        return res.status(409).json({ error: 'This store claim ticket was already redeemed.' });
      }

      const { data: updatedVendor, error: vErr } = await supabase
        .from('vendors')
        .update({
          owner_id: user.uid,
          claim_status: 'claimed',
          claimed_by_token: claimId,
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

      res.json({
        ok: true,
        vendor: updatedVendor ? rowToVendor(updatedVendor as Record<string, unknown>) : undefined,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to claim storefront.');
    }
  });

  // --- ONE-TIME ADMIN MIGRATION: Import Bite Bloom (+21 products) from Firestore into Supabase + Storage ---
  router.post('/admin/migrate-bitebloom', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/vendors/custom-1795253095228`;
      const resp = await fetch(firestoreUrl);
      if (!resp.ok) {
        return res.status(502).json({ error: `Could not fetch Bite Bloom from Firestore (${resp.status}).` });
      }
      const doc = (await resp.json()) as { fields?: Record<string, unknown> };
      const f = doc.fields || {};
      const str = (k: string, fb = '') => {
        const entry = f[k] as { stringValue?: string } | undefined;
        return typeof entry?.stringValue === 'string' ? entry.stringValue : fb;
      };
      const num = (k: string, fb = 0) => {
        const entry = f[k] as { doubleValue?: number; integerValue?: string } | undefined;
        if (typeof entry?.doubleValue === 'number') return entry.doubleValue;
        if (typeof entry?.integerValue === 'string') return Number(entry.integerValue) || fb;
        return fb;
      };
      const bool = (k: string, fb = false) => {
        const entry = f[k] as { booleanValue?: boolean } | undefined;
        return typeof entry?.booleanValue === 'boolean' ? entry.booleanValue : fb;
      };
      const strArr = (k: string) => {
        const entry = f[k] as { arrayValue?: { values?: Array<{ stringValue?: string }> } } | undefined;
        return (entry?.arrayValue?.values || [])
          .map((v) => v.stringValue || '')
          .filter(Boolean);
      };

      const rawProdValues =
        ((f.products as { arrayValue?: { values?: Array<{ mapValue?: { fields?: Record<string, unknown> } }> } })
          ?.arrayValue?.values || []);

      const parsedProducts = rawProdValues.map((pv, idx) => {
        const pf = pv.mapValue?.fields || {};
        const pStr = (k: string, fb = '') => {
          const e = pf[k] as { stringValue?: string } | undefined;
          return typeof e?.stringValue === 'string' ? e.stringValue : fb;
        };
        const pNum = (k: string, fb = 0) => {
          const e = pf[k] as { doubleValue?: number; integerValue?: string } | undefined;
          if (typeof e?.doubleValue === 'number') return e.doubleValue;
          if (typeof e?.integerValue === 'string') return Number(e.integerValue) || fb;
          return fb;
        };
        const pStrArr = (k: string) => {
          const e = pf[k] as { arrayValue?: { values?: Array<{ stringValue?: string }> } } | undefined;
          return (e?.arrayValue?.values || []).map((v) => v.stringValue || '').filter(Boolean);
        };
        return {
          id: pStr('id', `prod-${idx + 1}`),
          name: pStr('name', `Product ${idx + 1}`),
          serves: pStr('serves', '1 pc'),
          unitQuantity: pStr('unitQuantity') || undefined,
          unitType: pStr('unitType') || undefined,
          foodType: pStr('foodType') || undefined,
          dietaryTags: pStrArr('dietaryTags'),
          builderSection: pStr('builderSection') || undefined,
          builderPresets: pStrArr('builderPresets'),
          priceUsd: pNum('priceUsd', 1),
          description: pStr('description', ''),
          image: pStr('image', '/src/assets/images/cat-bakers.png'),
          tag: pStr('tag') || undefined,
        };
      });

      const vendorId = 'custom-1795253095228';
      const coverUrl = await uploadDataUrlIfNeeded(supabase, str('image'), `vendors/${vendorId}/cover`);
      const logoUrl = str('logo')
        ? await uploadDataUrlIfNeeded(supabase, str('logo'), `vendors/${vendorId}/logo`)
        : null;
      const products = await normalizeProductsForStorage(supabase, vendorId, parsedProducts);

      const nowIso = new Date().toISOString();
      const row = {
        id: vendorId,
        owner_id: str('ownerId'),
        slug: str('slug', 'bite-bloom'),
        name: str('name', 'Bite Bloom'),
        marketplace: str('marketplace', 'food'),
        category: str('category', 'Snack Boxes & Party Platters'),
        country: str('country', 'India'),
        state: str('state', 'Telangana'),
        city: str('city', 'Hyderabad'),
        area: str('area', 'Hyderabad'),
        lat: num('lat', 17.526227),
        lng: num('lng', 78.496478),
        whatsapp_number: str('whatsappNumber', '919052681374'),
        plan_tier: str('planTier', 'business'),
        monthly_auto_pay: bool('monthlyAutoPay', true),
        price_tier: str('priceTier', '$$'),
        starting_price_usd: num('startingPriceUsd', 1.12),
        rating: num('rating', 5),
        review_count: Math.round(num('reviewCount', 0)),
        response_time: str('responseTime', 'Replies within 30 mins on WhatsApp'),
        verified: bool('verified', true),
        status: str('status', 'active'),
        tagline: str('tagline', 'Curated Snack Boxes for Every Occasion'),
        description: str('description', 'Curated Snack Boxes for Every Occasion.'),
        christmas_special: bool('christmasSpecial', false),
        service_areas: strArr('serviceAreas'),
        specialties: strArr('specialties'),
        image: coverUrl || '/src/assets/images/cat-bakers.png',
        logo: logoUrl,
        products,
        custom_builder_enabled: bool('customBuilderEnabled', true),
        custom_builder_mode: str('customBuilderMode', 'snackbox') || 'snackbox',
        custom_builder_min_qty: Math.round(num('customBuilderMinQty', 10)) || 10,
        claim_status: 'none',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { data, error } = await supabase
        .from('vendors')
        .upsert(row, { onConflict: 'id' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      res.json({
        ok: true,
        productCount: products.length,
        vendor: rowToVendor(data as Record<string, unknown>),
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to migrate Bite Bloom.');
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
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to delete builder item.');
    }
  });

  registerMysteryBoxRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    mediaBucket: MEDIA_BUCKET,
    uploadDataUrlIfNeeded,
    handleApiError,
  });

  registerRazorpayRoutes(router, {
    getSupabase,
    requireAuth,
    isRootAdmin,
    mediaBucket: MEDIA_BUCKET,
    adminEmail: ADMIN_EMAIL,
    handleApiError,
  });

  return router;
}
