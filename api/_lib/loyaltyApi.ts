import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_GROWTH_ADDONS,
  DEFAULT_YEARLY_PLANS,
  classifyFoodOutletCategory,
  createDefaultOutletLoyaltyConfig,
  sanitizeCsvCell,
  type AiExtractedMenuItem,
  type BusinessSupportTicket,
  type DigitalGiftCard,
  type DirectoryListingReport,
  type DirectoryReportReason,
  type FlashDeal,
  type GamificationCampaign,
  type GrowthAddonDefinition,
  type GstTaxInvoice,
  type LoyaltyDailyMetric,
  type LoyaltyPlanId,
  type LoyaltyProgram,
  type LoyaltyTransaction,
  type OutletBranch,
  type OutletLoyaltyConfig,
  type OutletStaffMember,
  type PlatformPromoCoupon,
  type ResellerPartner,
  type RewardCatalogItem,
  type RewardCatalogType,
  type StaffFraudAlert,
  type StampApprovalRequest,
  type WalletCustomerProfile,
  type WalletLanguageCode,
  type WalletVoucher,
  type YearlyPlanDefinition,
} from '../../src/data/loyalty.ts';

interface DecodedUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

interface MicroReq {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  rawBody?: string;
  ip?: string;
  user?: DecodedUser;
}

interface MicroRes {
  headersSent?: boolean;
  status: (code: number) => MicroRes;
  json: (payload: unknown) => unknown;
}

type MicroNext = () => void | Promise<unknown>;
type MicroHandler = (req: MicroReq, res: MicroRes, next: MicroNext) => unknown | Promise<unknown>;

export interface LoyaltyMicroRouter {
  get: (path: string, ...handlers: MicroHandler[]) => void;
  post: (path: string, ...handlers: MicroHandler[]) => void;
  put: (path: string, ...handlers: MicroHandler[]) => void;
  patch: (path: string, ...handlers: MicroHandler[]) => void;
  delete: (path: string, ...handlers: MicroHandler[]) => void;
}

export interface LoyaltyRouterDeps {
  getSupabase: () => SupabaseClient;
  requireAuth: MicroHandler;
  requireAdmin: MicroHandler;
  verifyFirebaseIdToken: (token: string) => Promise<DecodedUser>;
  isRootAdmin: (user?: DecodedUser) => boolean;
  mediaBucket: string;
  handleApiError: (res: MicroRes, err: unknown, fallback: string) => void;
  recordAdminAuditLog?: (
    supabase: SupabaseClient,
    user: DecodedUser | undefined,
    entry: {
      action: string;
      targetType: string;
      targetId: string;
      targetLabel?: string;
      details?: string;
    }
  ) => Promise<void>;
}

interface EncryptedSecretBlob {
  iv: string;
  authTag: string;
  ciphertext: string;
  tokenLast4: string;
  updatedAtIso: string;
}

interface OtpChallengeRecord {
  phone: string;
  otpHash: string;
  expiresAtMs: number;
  attempts: number;
  lastSentAtMs: number;
  deliveryMode: 'meta_whatsapp_cloud' | 'sandbox_preview';
}

interface CounterQrTokenRecord {
  token: string;
  phone: string;
  vendorId: string;
  createdAtMs: number;
  expiresAtMs: number;
  used: boolean;
}

interface CooldownRecord {
  lastPlayedAtMs: number;
}

interface LoyaltyStateStore {
  version: number;
  plans: YearlyPlanDefinition[];
  addons: GrowthAddonDefinition[];
  outlets: Record<string, OutletLoyaltyConfig>;
  whatsappSecrets: Record<string, EncryptedSecretBlob>;
  customers: Record<string, WalletCustomerProfile>;
  giftCards: Record<string, DigitalGiftCard>;
  transactions: LoyaltyTransaction[];
  stampRequests: StampApprovalRequest[];
  fraudAlerts: StaffFraudAlert[];
  invoices: GstTaxInvoice[];
  verifiedPaymentIds?: string[];
  resellers: ResellerPartner[];
  promoCoupons: PlatformPromoCoupon[];
  supportTickets: BusinessSupportTicket[];
  directoryReports: DirectoryListingReport[];
  playCooldowns: Record<string, CooldownRecord>; // key: `${phone}:${vendorId}:${kind}`
  webhookEvents: Array<{
    id: string;
    receivedAtIso: string;
    status?: string;
    recipientId?: string;
    messageId?: string;
  }>;
  updatedAtIso: string;
}

const LOYALTY_STORE_OBJECT = 'loyalty-state/store-v1.json';
const LEGACY_PUBLIC_BUCKET = 'marketplace-media';
const PLATFORM_LEGAL_NAME = 'FindMyBites Technologies (Hyderabad)';
const PLATFORM_STATE = (process.env.PLATFORM_GST_STATE || 'Telangana').trim();

// Server-only volatile caches (never exposed to client)
const otpChallenges = new Map<string, OtpChallengeRecord>();
const counterQrTokens = new Map<string, CounterQrTokenRecord>();
const reportRateLimitByIp = new Map<string, number[]>();
let memoryStoreCache: LoyaltyStateStore | null = null;
let storeWriteLock: Promise<unknown> = Promise.resolve();

export function isLoyaltyModuleEnabled(): boolean {
  return String(process.env.LOYALTY_MODULE_ENABLED || '').trim().toLowerCase() === 'true';
}

function isProductionRuntime(): boolean {
  return (
    String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production' ||
    String(process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production'
  );
}

function isLoyaltySandboxAllowed(): boolean {
  return (
    String(process.env.LOYALTY_SANDBOX || '').trim().toLowerCase() === 'true' &&
    !isProductionRuntime()
  );
}

function getConfiguredPlatformGstin(): string {
  return (process.env.PLATFORM_GSTIN || '').trim();
}

export function resolveLoyaltyPrivateBucket(): string {
  const bucket = (process.env.LOYALTY_PRIVATE_BUCKET || '').trim();
  if (!bucket || bucket.toLowerCase() === LEGACY_PUBLIC_BUCKET) {
    throw Object.assign(
      new Error(
        'Loyalty private storage bucket is not configured. Set LOYALTY_PRIVATE_BUCKET to a private bucket (not marketplace-media).'
      ),
      { status: 503 }
    );
  }
  return bucket;
}

function getEncryptionKey(): Buffer {
  const raw = (process.env.LOYALTY_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    throw Object.assign(
      new Error('Server configuration error: LOYALTY_ENCRYPTION_KEY is not configured.'),
      { status: 503 }
    );
  }
  return crypto.createHash('sha256').update(raw).digest();
}

function getWalletSessionSecret(): Buffer {
  const raw = (process.env.WALLET_SESSION_SECRET || '').trim();
  if (!raw) {
    throw Object.assign(
      new Error('Server configuration error: WALLET_SESSION_SECRET is not configured.'),
      { status: 503 }
    );
  }
  return crypto.createHash('sha256').update(`wallet-session:${raw}`).digest();
}

export function encryptWhatsAppToken(plainToken: string): EncryptedSecretBlob {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    tokenLast4: plainToken.slice(-4),
    updatedAtIso: new Date().toISOString(),
  };
}

export function decryptWhatsAppToken(blob: EncryptedSecretBlob): string {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(blob.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(blob.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(blob.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function hashStaffPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyStaffPin(pin: string, storedHash: string | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function normalizeIndianPhone(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

function cleanText(raw: unknown, maxLen = 200): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function safeId(raw: unknown, maxLen = 90): string {
  return cleanText(raw, maxLen).replace(/[^a-zA-Z0-9_-]/g, '');
}

function signWalletBearerToken(phone: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      phone,
      iat: Date.now(),
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getWalletSessionSecret())
    .update(payload)
    .digest('base64url');
  return `fmbw.${payload}.${sig}`;
}

function verifyWalletBearerToken(req: MicroReq): string | null {
  const header = req.headers.authorization || req.headers['x-wallet-authorization'];
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw || typeof raw !== 'string') return null;
  const token = raw.replace(/^Bearer\s+/i, '').trim();
  if (!token.startsWith('fmbw.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getWalletSessionSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      phone?: string;
      exp?: number;
    };
    if (!parsed.phone || !parsed.exp || parsed.exp < Date.now()) return null;
    return normalizeIndianPhone(parsed.phone);
  } catch {
    return null;
  }
}

function createEmptyStore(): LoyaltyStateStore {
  return {
    version: 1,
    plans: DEFAULT_YEARLY_PLANS.map((p) => ({ ...p, highlights: [...p.highlights], features: { ...p.features } })),
    addons: DEFAULT_GROWTH_ADDONS.map((a) => ({ ...a })),
    outlets: {},
    whatsappSecrets: {},
    customers: {},
    giftCards: {},
    transactions: [],
    stampRequests: [],
    fraudAlerts: [],
    invoices: [],
    verifiedPaymentIds: [],
    resellers: [],
    promoCoupons: [],
    supportTickets: [],
    directoryReports: [],
    playCooldowns: {},
    webhookEvents: [],
    updatedAtIso: new Date().toISOString(),
  };
}

function hydrateStorePayload(rawText: string): LoyaltyStateStore {
  const parsed = JSON.parse(rawText) as Partial<LoyaltyStateStore>;
  return {
    ...createEmptyStore(),
    ...parsed,
    plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : DEFAULT_YEARLY_PLANS,
    addons: Array.isArray(parsed.addons) && parsed.addons.length > 0 ? parsed.addons : DEFAULT_GROWTH_ADDONS,
    outlets: parsed.outlets && typeof parsed.outlets === 'object' ? parsed.outlets : {},
    whatsappSecrets:
      parsed.whatsappSecrets && typeof parsed.whatsappSecrets === 'object'
        ? parsed.whatsappSecrets
        : {},
    customers: parsed.customers && typeof parsed.customers === 'object' ? parsed.customers : {},
    giftCards: parsed.giftCards && typeof parsed.giftCards === 'object' ? parsed.giftCards : {},
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    stampRequests: Array.isArray(parsed.stampRequests) ? parsed.stampRequests : [],
    fraudAlerts: Array.isArray(parsed.fraudAlerts) ? parsed.fraudAlerts : [],
    invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
    verifiedPaymentIds: Array.isArray(parsed.verifiedPaymentIds) ? parsed.verifiedPaymentIds : [],
    resellers: Array.isArray(parsed.resellers) ? parsed.resellers : [],
    promoCoupons: Array.isArray(parsed.promoCoupons) ? parsed.promoCoupons : [],
    supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
    directoryReports: Array.isArray(parsed.directoryReports) ? parsed.directoryReports : [],
    playCooldowns:
      parsed.playCooldowns && typeof parsed.playCooldowns === 'object'
        ? parsed.playCooldowns
        : {},
    webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
  };
}

function isStorageNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { statusCode?: string | number; status?: number; message?: string };
  const code = Number(e.statusCode ?? e.status);
  if (code === 404) return true;
  const msg = String(e.message || '').toLowerCase();
  return msg.includes('object not found') || msg.includes('not_found') || msg.includes('not found');
}

function hasSupabaseStorageCredentials(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL || '').trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  );
}

function withLoyaltyLock<T>(task: () => Promise<T>): Promise<T> {
  const next = storeWriteLock.then(task, task);
  storeWriteLock = next.catch(() => {});
  return next;
}

async function readLoyaltyStore(
  getSupabase: () => SupabaseClient,
  _unusedBucket?: string
): Promise<LoyaltyStateStore> {
  const privateBucket = resolveLoyaltyPrivateBucket();

  if (!hasSupabaseStorageCredentials()) {
    if (isProductionRuntime()) {
      throw Object.assign(
        new Error('Loyalty storage backend credentials are not configured.'),
        { status: 503 }
      );
    }
    if (!memoryStoreCache) {
      memoryStoreCache = createEmptyStore();
    }
    return memoryStoreCache;
  }

  let supabase: SupabaseClient;
  try {
    supabase = getSupabase();
  } catch {
    throw Object.assign(new Error('Loyalty storage client is unavailable.'), { status: 503 });
  }

  const { data, error } = await supabase.storage
    .from(privateBucket)
    .download(LOYALTY_STORE_OBJECT);

  if (!error && data) {
    const text = await data.text();
    if (text.trim()) {
      const hydrated = hydrateStorePayload(text);
      memoryStoreCache = hydrated;
      return hydrated;
    }
    const empty = createEmptyStore();
    memoryStoreCache = empty;
    return empty;
  }

  if (error && !isStorageNotFoundError(error)) {
    throw Object.assign(
      new Error('Could not read loyalty state from private storage.'),
      { status: 503 }
    );
  }

  // Object does not yet exist in private bucket — attempt one-time copy migration from legacy public bucket
  // (never deletes the old file in marketplace-media)
  const { data: legacyData, error: legacyError } = await supabase.storage
    .from(LEGACY_PUBLIC_BUCKET)
    .download(LOYALTY_STORE_OBJECT);

  if (!legacyError && legacyData) {
    const legacyText = await legacyData.text();
    if (legacyText.trim()) {
      const migrated = hydrateStorePayload(legacyText);
      const copyBuffer = Buffer.from(legacyText, 'utf8');
      const { error: copyErr } = await supabase.storage
        .from(privateBucket)
        .upload(LOYALTY_STORE_OBJECT, copyBuffer, {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: false,
        });
      if (copyErr) {
        // If another instance already copied concurrently, re-read from privateBucket; otherwise fail closed
        const { data: retryData, error: retryErr } = await supabase.storage
          .from(privateBucket)
          .download(LOYALTY_STORE_OBJECT);
        if (!retryErr && retryData) {
          const retryText = await retryData.text();
          if (retryText.trim()) {
            const hydrated = hydrateStorePayload(retryText);
            memoryStoreCache = hydrated;
            return hydrated;
          }
        }
        throw Object.assign(
          new Error('Could not migrate loyalty state into private storage bucket.'),
          { status: 503 }
        );
      }
      memoryStoreCache = migrated;
      return migrated;
    }
  }

  // Fresh store (neither private nor legacy object exists yet)
  const fresh = createEmptyStore();
  memoryStoreCache = fresh;
  return fresh;
}

async function writeLoyaltyStore(
  getSupabase: () => SupabaseClient,
  _unusedBucket: string | undefined,
  store: LoyaltyStateStore
): Promise<void> {
  const privateBucket = resolveLoyaltyPrivateBucket();

  store.updatedAtIso = new Date().toISOString();
  // Keep logs bounded so JSON file remains compact
  if (store.transactions.length > 2500) {
    store.transactions = store.transactions.slice(0, 2500);
  }
  if (store.stampRequests.length > 400) {
    store.stampRequests = store.stampRequests.slice(0, 400);
  }
  if (store.fraudAlerts.length > 400) {
    store.fraudAlerts = store.fraudAlerts.slice(0, 400);
  }
  if (store.supportTickets.length > 400) {
    store.supportTickets = store.supportTickets.slice(0, 400);
  }
  if (store.directoryReports.length > 400) {
    store.directoryReports = store.directoryReports.slice(0, 400);
  }
  if (store.webhookEvents.length > 300) {
    store.webhookEvents = store.webhookEvents.slice(0, 300);
  }
  if (Array.isArray(store.verifiedPaymentIds) && store.verifiedPaymentIds.length > 2000) {
    store.verifiedPaymentIds = store.verifiedPaymentIds.slice(0, 2000);
  }

  if (!hasSupabaseStorageCredentials()) {
    if (isProductionRuntime()) {
      throw Object.assign(
        new Error('Loyalty storage backend credentials are not configured.'),
        { status: 503 }
      );
    }
    memoryStoreCache = store;
    return;
  }

  const supabase = getSupabase();
  const buffer = Buffer.from(JSON.stringify(store), 'utf8');
  const { error } = await supabase.storage
    .from(privateBucket)
    .upload(LOYALTY_STORE_OBJECT, buffer, {
      contentType: 'application/json',
      cacheControl: '0',
      upsert: true,
    });
  if (error) {
    throw Object.assign(
      new Error('Could not persist loyalty state to private storage.'),
      { status: 503 }
    );
  }
  memoryStoreCache = store;
}

function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function sanitizeOutletForPublic(cfg: OutletLoyaltyConfig): OutletLoyaltyConfig {
  const nowMs = Date.now();
  return {
    ...cfg,
    staff: [], // never expose staff to public
    flashDeals: (cfg.flashDeals || []).filter((d) => {
      if (!d.active) return false;
      const endMs = Date.parse(d.endsAtIso);
      return Number.isFinite(endMs) && endMs > nowMs;
    }),
    whatsapp: {
      connected: Boolean(cfg.whatsapp?.connected),
      templates: [],
      totalMessagesSent: 0,
    },
  };
}

function sanitizeOutletForOwner(cfg: OutletLoyaltyConfig): OutletLoyaltyConfig {
  return {
    ...cfg,
    staff: (cfg.staff || []).map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      branchId: s.branchId,
      pinLast2: s.pinLast2,
      active: s.active,
      createdAtIso: s.createdAtIso,
    })),
  };
}

function getOrCreateCustomer(
  store: LoyaltyStateStore,
  phone: string,
  name?: string,
  language: WalletLanguageCode = 'en'
): WalletCustomerProfile {
  if (!store.customers[phone]) {
    const nowIso = new Date().toISOString();
    store.customers[phone] = {
      phone,
      name: cleanText(name, 80) || `Diner ••••${phone.slice(-4)}`,
      language,
      followedVendorIds: [],
      visitStreakCount: 0,
      memberships: [],
      vouchers: [],
      giftCards: [],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } else if (name && cleanText(name, 80)) {
    store.customers[phone].name = cleanText(name, 80);
  }
  return store.customers[phone];
}

function ensureMembership(
  customer: WalletCustomerProfile,
  outlet: OutletLoyaltyConfig,
  vendorImage?: string
) {
  let membership = customer.memberships.find((m) => m.vendorId === outlet.vendorId);
  if (!membership) {
    membership = {
      vendorId: outlet.vendorId,
      vendorSlug: outlet.vendorSlug,
      vendorName: outlet.vendorName,
      vendorImage,
      vendorCategory: outlet.foodCategory,
      joinedAtIso: new Date().toISOString(),
      stamps: 0,
      points: 0,
      visits: 0,
      totalSpentInr: 0,
      marketingConsent: true,
      referralCode: `FMB-${customer.phone.slice(-4)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      branchVisits: {},
    };
    customer.memberships.unshift(membership);
  } else {
    membership.vendorName = outlet.vendorName;
    membership.vendorSlug = outlet.vendorSlug;
    if (outlet.foodCategory) membership.vendorCategory = outlet.foodCategory;
  }
  return membership;
}

function generateGiftCardCode(): string {
  const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
  const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `FMBGC-${partA}-${partB}`;
}

function generateVoucherCode(prefix = 'FMB'): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function computeGstBreakdown(
  totalInr: number,
  vendorState: string
): { subtotalInr: number; cgstInr: number; sgstInr: number; igstInr: number; totalInr: number } {
  // Prices are GST-inclusive or base+GST? Standard Indian SaaS billing: add 18% GST on subtotal OR split cleanly.
  // We compute taxable value = total / 1.18 so displayed yearly plan prices remain exact ₹1,799 / ₹3,999 / ₹7,999 inclusive of 18% GST.
  const roundedTotal = Math.round(totalInr * 100) / 100;
  const subtotalInr = Math.round((roundedTotal / 1.18) * 100) / 100;
  const gstTotal = Math.round((roundedTotal - subtotalInr) * 100) / 100;
  const isSameState =
    vendorState.trim().toLowerCase() === PLATFORM_STATE.trim().toLowerCase();
  if (isSameState) {
    const half = Math.round((gstTotal / 2) * 100) / 100;
    const otherHalf = Math.round((gstTotal - half) * 100) / 100;
    return { subtotalInr, cgstInr: half, sgstInr: otherHalf, igstInr: 0, totalInr: roundedTotal };
  }
  return { subtotalInr, cgstInr: 0, sgstInr: 0, igstInr: gstTotal, totalInr: roundedTotal };
}

function computeDailyAnalytics(transactions: LoyaltyTransaction[], days = 14): LoyaltyDailyMetric[] {
  const now = new Date();
  const buckets = new Map<string, LoyaltyDailyMetric>();
  const orderedKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const dateKey = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    orderedKeys.push(dateKey);
    buckets.set(dateKey, {
      dateKey,
      label,
      scans: 0,
      stamps: 0,
      points: 0,
      redemptions: 0,
      revenueInr: 0,
    });
  }
  for (const tx of transactions) {
    if (tx.status === 'reversed' || tx.type === 'reversal') continue;
    const key = (tx.atIso || '').slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.scans += 1;
    if (tx.deltaStamps && tx.deltaStamps > 0) bucket.stamps += tx.deltaStamps;
    if (tx.deltaPoints && tx.deltaPoints > 0) bucket.points += tx.deltaPoints;
    if (
      tx.type === 'redeem_voucher' ||
      tx.type === 'redeem_gift_card' ||
      tx.type === 'redeem_points_reward'
    ) {
      bucket.redemptions += 1;
    }
    if (tx.amountInr && tx.amountInr > 0) bucket.revenueInr += tx.amountInr;
  }
  return orderedKeys.map((k) => buckets.get(k)!);
}

function evaluatePromoCoupon(
  store: LoyaltyStateStore,
  rawCode: unknown,
  planId: LoyaltyPlanId | undefined,
  baseAmountInr: number
): { coupon: PlatformPromoCoupon | null; discountInr: number; finalAmountInr: number } {
  const code = cleanText(rawCode, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) {
    return { coupon: null, discountInr: 0, finalAmountInr: baseAmountInr };
  }
  if (!planId || baseAmountInr <= 0) {
    throw Object.assign(new Error('Promo coupons apply only to paid yearly plans.'), { status: 400 });
  }
  const coupon = (store.promoCoupons || []).find((c) => c.code === code);
  if (!coupon || !coupon.active) {
    throw Object.assign(new Error('Invalid or inactive promo coupon code.'), { status: 400 });
  }
  if (coupon.expiresAtIso && Date.parse(coupon.expiresAtIso) < Date.now()) {
    throw Object.assign(new Error('This promo coupon has expired.'), { status: 400 });
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw Object.assign(new Error('This promo coupon has reached its maximum usage limit.'), { status: 400 });
  }
  if (
    Array.isArray(coupon.applicablePlanIds) &&
    coupon.applicablePlanIds.length > 0 &&
    !coupon.applicablePlanIds.includes(planId)
  ) {
    throw Object.assign(new Error(`Coupon ${coupon.code} is not valid for this plan tier.`), {
      status: 400,
    });
  }
  const rawDiscount =
    coupon.discountType === 'percent'
      ? Math.round((baseAmountInr * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue);
  const discountInr = Math.max(0, Math.min(baseAmountInr, rawDiscount));
  const finalAmountInr = Math.max(0, baseAmountInr - discountInr);
  return { coupon, discountInr, finalAmountInr };
}

async function sendMetaWhatsAppTemplate(args: {
  accessToken: string;
  phoneNumberId: string;
  toIndianPhone10: string;
  templateName: string;
  languageCode?: string;
  bodyParams?: string[];
  isOtpButton?: boolean;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(args.phoneNumberId)}/messages`;
  const components: Array<Record<string, unknown>> = [];
  if (args.bodyParams && args.bodyParams.length > 0) {
    components.push({
      type: 'body',
      parameters: args.bodyParams.map((text) => ({ type: 'text', text })),
    });
  }
  if (args.isOtpButton && args.bodyParams && args.bodyParams[0]) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: args.bodyParams[0] }],
    });
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${args.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: `91${args.toIndianPhone10}`,
        type: 'template',
        template: {
          name: args.templateName,
          language: { code: args.languageCode || 'en' },
          ...(components.length > 0 ? { components } : {}),
        },
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!resp.ok) {
      return { ok: false, error: json.error?.message || `Meta API HTTP ${resp.status}` };
    }
    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Meta Graph request failed' };
  }
}

async function fetchVendorRow(
  getSupabase: () => SupabaseClient,
  vendorIdOrSlug: string
): Promise<Record<string, unknown> | null> {
  try {
    const supabase = getSupabase();
    const clean = vendorIdOrSlug.trim();
    if (!clean) return null;
    const { data: byId } = await supabase
      .from('vendors')
      .select('*')
      .eq('id', clean)
      .maybeSingle();
    if (byId) return byId as Record<string, unknown>;
    const { data: bySlug } = await supabase
      .from('vendors')
      .select('*')
      .eq('slug', clean)
      .maybeSingle();
    return (bySlug as Record<string, unknown>) || null;
  } catch {
    return null;
  }
}

async function verifyVendorOwnerOrAdmin(
  deps: LoyaltyRouterDeps,
  req: MicroReq,
  vendorId: string
): Promise<{ ok: boolean; vendorRow: Record<string, unknown> | null }> {
  const vendorRow = await fetchVendorRow(deps.getSupabase, vendorId);
  if (deps.isRootAdmin(req.user)) {
    return { ok: true, vendorRow };
  }
  if (!req.user?.uid) return { ok: false, vendorRow: null };
  if (vendorRow && String(vendorRow.owner_id || '') === req.user.uid) {
    return { ok: true, vendorRow };
  }
  return { ok: false, vendorRow };
}

function evaluateAntiFraud(
  store: LoyaltyStateStore,
  tx: LoyaltyTransaction
): StaffFraudAlert | null {
  const nowMs = Date.now();
  const tenMinsAgo = nowMs - 10 * 60 * 1000;
  const oneHourAgo = nowMs - 60 * 60 * 1000;

  // Rule 1: Rapid repeat stamps for same customer at same outlet within 10 minutes
  if (tx.type === 'award_stamp') {
    const recentSameCustomer = store.transactions.filter(
      (t) =>
        t.vendorId === tx.vendorId &&
        t.type === 'award_stamp' &&
        t.customerPhone === tx.customerPhone &&
        Date.parse(t.atIso) >= tenMinsAgo
    );
    if (recentSameCustomer.length >= 2) {
      return {
        id: `frd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        vendorId: tx.vendorId,
        branchId: tx.branchId,
        branchName: tx.branchName || tx.branchId,
        staffId: tx.staffId,
        staffName: tx.staffName,
        severity: 'high',
        reason: 'Rapid Repeat Stamp Award',
        details: `${tx.staffName} issued ${recentSameCustomer.length + 1} stamp awards to ••••${tx.customerPhone.slice(-4)} within 10 minutes.`,
        atIso: new Date().toISOString(),
      };
    }
    if ((tx.deltaStamps || 0) >= 5) {
      return {
        id: `frd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        vendorId: tx.vendorId,
        branchId: tx.branchId,
        branchName: tx.branchName || tx.branchId,
        staffId: tx.staffId,
        staffName: tx.staffName,
        severity: 'medium',
        reason: 'Large Single-Bill Stamp Grant',
        details: `${tx.staffName} granted ${tx.deltaStamps} stamps in a single scan to ••••${tx.customerPhone.slice(-4)}.`,
        atIso: new Date().toISOString(),
      };
    }
  }

  // Rule 2: Burst of > 12 staff transactions in 1 hour
  const staffHourly = store.transactions.filter(
    (t) =>
      t.vendorId === tx.vendorId &&
      t.staffId === tx.staffId &&
      Date.parse(t.atIso) >= oneHourAgo
  );
  if (staffHourly.length >= 12) {
    return {
      id: `frd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      vendorId: tx.vendorId,
      branchId: tx.branchId,
      branchName: tx.branchName || tx.branchId,
      staffId: tx.staffId,
      staffName: tx.staffName,
      severity: 'medium',
      reason: 'High-Frequency Staff Activity',
      details: `${tx.staffName} recorded ${staffHourly.length + 1} counter loyalty actions in the last 60 minutes.`,
      atIso: new Date().toISOString(),
    };
  }

  return null;
}

export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader || !appSecret) return false;
  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')}`;
  const a = Buffer.from(signatureHeader.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function recordMetaWebhookPayload(
  getSupabase: () => SupabaseClient,
  payload: unknown
): Promise<void> {
  // Always enforce private bucket check even if webhook contains no statuses
  resolveLoyaltyPrivateBucket();
  const body = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{ id?: string; status?: string; recipient_id?: string }>;
        };
      }>;
    }>;
  };
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  const extracted: LoyaltyStateStore['webhookEvents'] = [];
  const nowIso = new Date().toISOString();
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      for (const st of change.value?.statuses || []) {
        extracted.push({
          id: `wh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          receivedAtIso: nowIso,
          status: st.status,
          recipientId: st.recipient_id ? `••••${String(st.recipient_id).slice(-4)}` : undefined,
          messageId: st.id,
        });
      }
    }
  }
  if (extracted.length === 0) return;
  await withLoyaltyLock(async () => {
    const store = await readLoyaltyStore(getSupabase);
    store.webhookEvents = [...extracted, ...store.webhookEvents].slice(0, 300);
    await writeLoyaltyStore(getSupabase, undefined, store);
  });
}

export function registerLoyaltyRoutes(baseRouter: LoyaltyMicroRouter, deps: LoyaltyRouterDeps) {
  const {
    getSupabase,
    requireAuth,
    requireAdmin,
    verifyFirebaseIdToken,
    isRootAdmin,
    mediaBucket,
    handleApiError,
    recordAdminAuditLog,
  } = deps;

  // Master switch gate: when LOYALTY_MODULE_ENABLED !== 'true', EVERY /api/db/loyalty/* route
  // returns 404 for everyone except verified root admins.
  const requireLoyaltyEnabledOrAdmin: MicroHandler = async (req, res, next) => {
    if (isLoyaltyModuleEnabled()) {
      return await next();
    }
    const rawHeader = req.headers.authorization;
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      if (token && !token.startsWith('fmbw.')) {
        try {
          const decoded = await verifyFirebaseIdToken(token);
          if (isRootAdmin(decoded)) {
            req.user = decoded;
            return await next();
          }
        } catch {
          // Fall through to 404
        }
      }
    }
    return res.status(404).json({ error: 'Not found.' });
  };

  const router: LoyaltyMicroRouter = {
    get: (p, ...handlers) => baseRouter.get(p, requireLoyaltyEnabledOrAdmin, ...handlers),
    post: (p, ...handlers) => baseRouter.post(p, requireLoyaltyEnabledOrAdmin, ...handlers),
    put: (p, ...handlers) => baseRouter.put(p, requireLoyaltyEnabledOrAdmin, ...handlers),
    patch: (p, ...handlers) => baseRouter.patch(p, requireLoyaltyEnabledOrAdmin, ...handlers),
    delete: (p, ...handlers) => baseRouter.delete(p, requireLoyaltyEnabledOrAdmin, ...handlers),
  };

  // =========================================================================
  // 1. PUBLIC DISCOVERY, PLANS & OUTLET LOYALTY PROFILES
  // =========================================================================

  router.get('/loyalty/public/summary', async (_req, res) => {
    try {
      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      const nowMs = Date.now();
      const publicOutlets: Record<string, OutletLoyaltyConfig> = {};
      for (const [vid, cfg] of Object.entries(store.outlets)) {
        publicOutlets[vid] = sanitizeOutletForPublic(cfg);
      }
      const featuredVendorIds = Object.values(store.outlets)
        .filter((o) => o.featuredUntilIso && Date.parse(o.featuredUntilIso) > nowMs)
        .map((o) => o.vendorId);

      res.json({
        plans: store.plans,
        addons: store.addons,
        outlets: publicOutlets,
        featuredVendorIds,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not load loyalty summary.');
    }
  });

  router.get('/loyalty/public/outlet/:slugOrId', async (req, res) => {
    try {
      const slugOrId = cleanText(req.params.slugOrId, 120);
      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      let found =
        store.outlets[slugOrId] ||
        Object.values(store.outlets).find(
          (o) => o.vendorSlug.toLowerCase() === slugOrId.toLowerCase()
        );
      if (!found) {
        const vendorRow = await fetchVendorRow(getSupabase, slugOrId);
        if (vendorRow) {
          found = createDefaultOutletLoyaltyConfig({
            id: String(vendorRow.id),
            slug: String(vendorRow.slug),
            name: String(vendorRow.name),
            city: typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
            tagline: typeof vendorRow.tagline === 'string' ? vendorRow.tagline : undefined,
            specialties: Array.isArray(vendorRow.specialties)
              ? (vendorRow.specialties as string[])
              : undefined,
            whatsappNumber:
              typeof vendorRow.whatsapp_number === 'string' ? vendorRow.whatsapp_number : undefined,
          });
        }
      }
      if (!found) {
        return res.status(404).json({ error: 'Outlet not found.' });
      }
      res.json({ outlet: sanitizeOutletForPublic(found) });
    } catch (err) {
      handleApiError(res, err, 'Could not load outlet loyalty page.');
    }
  });

  // =========================================================================
  // 2. CUSTOMER DIGITAL WALLET — WHATSAPP OTP LOGIN & MULTI-OUTLET WALLET
  // =========================================================================

  router.post('/loyalty/otp/request', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const phone = normalizeIndianPhone(body.phone);
      if (!phone) {
        return res
          .status(400)
          .json({ error: 'Please enter a valid 10-digit Indian WhatsApp mobile number.' });
      }

      const metaToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
      const metaPhoneNumberId = (process.env.WHATSAPP_OTP_PHONE_NUMBER_ID || '').trim();
      const templateName = (process.env.WHATSAPP_OTP_TEMPLATE || 'findmybites_otp_auth').trim();
      const hasMetaConfig = Boolean(metaToken && metaPhoneNumberId);

      if (!hasMetaConfig && !isLoyaltySandboxAllowed()) {
        return res.status(503).json({ error: 'Wallet login is not available yet' });
      }

      const existing = otpChallenges.get(phone);
      if (existing && Date.now() - existing.lastSentAtMs < 25_000) {
        return res
          .status(429)
          .json({ error: 'Please wait 25 seconds before requesting another OTP.' });
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const otpHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');

      if (hasMetaConfig) {
        const sent = await sendMetaWhatsAppTemplate({
          accessToken: metaToken,
          phoneNumberId: metaPhoneNumberId,
          toIndianPhone10: phone,
          templateName,
          languageCode: 'en',
          bodyParams: [otp],
          isOtpButton: true,
        });
        if (!sent.ok) {
          return res.status(502).json({
            error: `WhatsApp OTP delivery failed: ${sent.error || 'Meta Cloud API error'}`,
          });
        }
        otpChallenges.set(phone, {
          phone,
          otpHash,
          expiresAtMs: Date.now() + 5 * 60 * 1000,
          attempts: 0,
          lastSentAtMs: Date.now(),
          deliveryMode: 'meta_whatsapp_cloud',
        });
        return res.json({
          ok: true,
          deliveryMode: 'meta_whatsapp_cloud',
          maskedPhone: `+91 ••••••${phone.slice(-4)}`,
          expiresInSeconds: 300,
        });
      }

      // Sandbox preview ONLY when LOYALTY_SANDBOX=true AND NODE_ENV !== 'production'
      otpChallenges.set(phone, {
        phone,
        otpHash,
        expiresAtMs: Date.now() + 5 * 60 * 1000,
        attempts: 0,
        lastSentAtMs: Date.now(),
        deliveryMode: 'sandbox_preview',
      });
      return res.json({
        ok: true,
        deliveryMode: 'sandbox_preview',
        maskedPhone: `+91 ••••••${phone.slice(-4)}`,
        expiresInSeconds: 300,
        sandboxPreviewOtp: otp,
        notice: 'Sandbox preview OTP active (non-production only).',
      });
    } catch (err) {
      handleApiError(res, err, 'Could not send WhatsApp OTP.');
    }
  });

  router.post('/loyalty/otp/verify', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const phone = normalizeIndianPhone(body.phone);
      const otp = String(body.otp || '').replace(/\D/g, '');
      const name = cleanText(body.name, 80);
      const language = (['en', 'hi', 'kn', 'ta', 'te', 'mr', 'gu'].includes(String(body.language))
        ? String(body.language)
        : 'en') as WalletLanguageCode;

      if (!phone || otp.length !== 6) {
        return res.status(400).json({ error: 'Enter a valid 10-digit number and 6-digit OTP.' });
      }

      const challenge = otpChallenges.get(phone);
      if (!challenge || challenge.expiresAtMs < Date.now()) {
        otpChallenges.delete(phone);
        return res.status(400).json({ error: 'OTP expired. Please request a fresh WhatsApp OTP.' });
      }
      if (challenge.attempts >= 5) {
        otpChallenges.delete(phone);
        return res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
      }

      const submittedHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
      const a = Buffer.from(submittedHash);
      const b = Buffer.from(challenge.otpHash);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        challenge.attempts += 1;
        return res.status(401).json({ error: 'Incorrect 6-digit OTP. Please try again.' });
      }
      const verifiedViaRealWhatsapp = challenge.deliveryMode === 'meta_whatsapp_cloud';
      otpChallenges.delete(phone);

      // Fail closed if WALLET_SESSION_SECRET is missing before mutating state
      const token = signWalletBearerToken(phone);

      const profile = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const customer = getOrCreateCustomer(store, phone, name, language);
        const nowIso = new Date().toISOString();
        if (verifiedViaRealWhatsapp) {
          customer.whatsappVerified = true;
          customer.whatsappVerifiedAtIso = nowIso;
        }
        customer.giftCards = Object.values(store.giftCards).filter(
          (gc) => gc.recipientPhone === phone
        );
        customer.updatedAtIso = nowIso;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return customer;
      });

      res.json({ ok: true, token, wallet: profile });
    } catch (err) {
      handleApiError(res, err, 'Could not verify WhatsApp OTP.');
    }
  });

  router.get('/loyalty/wallet/me', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Please sign in with WhatsApp OTP.' });
      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      const customer = getOrCreateCustomer(store, phone);
      customer.giftCards = Object.values(store.giftCards).filter(
        (gc) => gc.recipientPhone === phone
      );
      res.json({ wallet: customer });
    } catch (err) {
      handleApiError(res, err, 'Could not load wallet.');
    }
  });

  router.patch('/loyalty/wallet/preferences', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in required.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const wallet = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const customer = getOrCreateCustomer(store, phone);
        if (typeof body.name === 'string' && cleanText(body.name, 80)) {
          customer.name = cleanText(body.name, 80);
        }
        if (
          typeof body.language === 'string' &&
          ['en', 'hi', 'kn', 'ta', 'te', 'mr', 'gu'].includes(body.language)
        ) {
          customer.language = body.language as WalletLanguageCode;
        }
        customer.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return customer;
      });
      res.json({ wallet });
    } catch (err) {
      handleApiError(res, err, 'Could not update wallet preferences.');
    }
  });

  // Join an outlet loyalty card & optionally toggle follow
  router.post('/loyalty/wallet/join', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Please log in with WhatsApp OTP first.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const vendorIdOrSlug = cleanText(body.vendorId || body.vendorSlug, 120);
      if (!vendorIdOrSlug) return res.status(400).json({ error: 'Outlet ID is required.' });

      const vendorRow = await fetchVendorRow(getSupabase, vendorIdOrSlug);
      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        let outlet =
          store.outlets[vendorIdOrSlug] ||
          Object.values(store.outlets).find((o) => o.vendorSlug === vendorIdOrSlug);
        if (!outlet && vendorRow) {
          outlet = createDefaultOutletLoyaltyConfig({
            id: String(vendorRow.id),
            slug: String(vendorRow.slug),
            name: String(vendorRow.name),
            city: typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
            whatsappNumber:
              typeof vendorRow.whatsapp_number === 'string' ? vendorRow.whatsapp_number : undefined,
          });
          store.outlets[outlet.vendorId] = outlet;
        }
        if (!outlet) {
          throw Object.assign(new Error('Outlet not found.'), { status: 404 });
        }

        // Enforce Launchpad 150-customer limit on new joins
        const plan = store.plans.find((p) => p.id === outlet!.planId) || store.plans[0];
        const customer = getOrCreateCustomer(store, phone);
        const alreadyJoined = customer.memberships.some((m) => m.vendorId === outlet!.vendorId);
        if (!alreadyJoined && plan.maxCustomers !== null) {
          const existingOutletMembers = Object.values(store.customers).filter((c) =>
            c.memberships.some((m) => m.vendorId === outlet!.vendorId)
          ).length;
          if (existingOutletMembers >= plan.maxCustomers) {
            throw Object.assign(
              new Error(
                `${outlet.vendorName} has reached its Launchpad limit (${plan.maxCustomers} members). Ask the outlet to upgrade to Storefront for unlimited members.`
              ),
              { status: 403 }
            );
          }
        }

        const membership = ensureMembership(
          customer,
          outlet,
          vendorRow && typeof vendorRow.image === 'string' ? vendorRow.image : undefined
        );
        if (!customer.followedVendorIds.includes(outlet.vendorId)) {
          customer.followedVendorIds.push(outlet.vendorId);
        }
        customer.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { wallet: customer, membership };
      });
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not join outlet loyalty card.');
    }
  });

  router.post('/loyalty/wallet/follow', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in with WhatsApp OTP to follow outlets.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      if (!vendorId) return res.status(400).json({ error: 'vendorId is required.' });

      const wallet = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const customer = getOrCreateCustomer(store, phone);
        const exists = customer.followedVendorIds.includes(vendorId);
        customer.followedVendorIds = exists
          ? customer.followedVendorIds.filter((id) => id !== vendorId)
          : [...customer.followedVendorIds, vendorId];
        customer.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return customer;
      });
      res.json({ wallet, following: wallet.followedVendorIds.includes(vendorId) });
    } catch (err) {
      handleApiError(res, err, 'Could not update follow state.');
    }
  });

  // One-time short-lived Counter Verification QR Token (120 seconds, single use, staff-scanned only)
  router.post('/loyalty/wallet/qr-token', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in with WhatsApp OTP first.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      if (!vendorId) return res.status(400).json({ error: 'Outlet ID is required.' });

      // Purge expired tokens
      const now = Date.now();
      for (const [k, rec] of counterQrTokens.entries()) {
        if (rec.expiresAtMs < now || rec.used) counterQrTokens.delete(k);
      }

      const token = `FMB-SCAN-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const expiresAtMs = now + 120_000;
      counterQrTokens.set(token, {
        token,
        phone,
        vendorId,
        createdAtMs: now,
        expiresAtMs,
        used: false,
      });

      res.json({
        token,
        qrPayload: JSON.stringify({ t: token, v: vendorId }),
        expiresAtIso: new Date(expiresAtMs).toISOString(),
        ttlSeconds: 120,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not issue counter verification QR.');
    }
  });

  // 1-Tap Customer Stamp Request (goes into outlet cashier's live Approval Queue — Druto style)
  router.post('/loyalty/wallet/request-stamp', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Please sign in with WhatsApp OTP first.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const vendorIdOrSlug = cleanText(body.vendorId || body.vendorSlug, 120);
      const branchIdInput = safeId(body.branchId);
      const billAmountInr = Math.max(0, Math.min(250000, Math.round(Number(body.billAmountInr) || 0)));
      const stampsRequested = Math.max(1, Math.min(5, Math.round(Number(body.stampsRequested) || 1)));
      const note = cleanText(body.note, 140);
      if (!vendorIdOrSlug) return res.status(400).json({ error: 'Outlet ID is required.' });

      const vendorRow = await fetchVendorRow(getSupabase, vendorIdOrSlug);
      const requestRecord = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        let outlet =
          store.outlets[vendorIdOrSlug] ||
          Object.values(store.outlets).find((o) => o.vendorSlug === vendorIdOrSlug);
        if (!outlet && vendorRow) {
          outlet = createDefaultOutletLoyaltyConfig({
            id: String(vendorRow.id),
            slug: String(vendorRow.slug),
            name: String(vendorRow.name),
            city: typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
            whatsappNumber:
              typeof vendorRow.whatsapp_number === 'string' ? vendorRow.whatsapp_number : undefined,
          });
          store.outlets[outlet.vendorId] = outlet;
        }
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });

        const existingPending = store.stampRequests.find(
          (r) => r.vendorId === outlet!.vendorId && r.customerPhone === phone && r.status === 'pending'
        );
        if (existingPending) {
          throw Object.assign(
            new Error('You already have a pending stamp request waiting for counter approval at this outlet.'),
            { status: 409 }
          );
        }

        const customer = getOrCreateCustomer(store, phone);
        ensureMembership(customer, outlet);
        const matchedBranch =
          outlet.branches.find((b) => b.id === branchIdInput) || outlet.branches[0];

        const record: StampApprovalRequest = {
          id: `srq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId: outlet.vendorId,
          branchId: matchedBranch?.id || 'main',
          branchName: matchedBranch?.name || outlet.vendorName,
          customerPhone: phone,
          customerName: customer.name,
          stampsRequested,
          billAmountInr: billAmountInr > 0 ? billAmountInr : undefined,
          note: note || undefined,
          status: 'pending',
          createdAtIso: new Date().toISOString(),
        };
        store.stampRequests.unshift(record);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return record;
      });

      res.json({ ok: true, request: requestRecord });
    } catch (err) {
      handleApiError(res, err, 'Could not submit stamp request.');
    }
  });

  // Server-Verified Gamification: Scratch & Win + Spin-the-Wheel (cryptographic randomness + cooldown + stock)
  router.post('/loyalty/play/:kind', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in with WhatsApp OTP to play.' });
      const kind = req.params.kind === 'spin' ? 'spin' : req.params.kind === 'scratch' ? 'scratch' : null;
      if (!kind) return res.status(400).json({ error: 'Invalid game kind.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      if (!vendorId) return res.status(400).json({ error: 'vendorId is required.' });

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet loyalty programme not found.'), { status: 404 });

        const campaign = kind === 'scratch' ? outlet.scratchCampaign : outlet.spinCampaign;
        if (!campaign || !campaign.active || !Array.isArray(campaign.prizes) || campaign.prizes.length === 0) {
          throw Object.assign(new Error(`No active ${kind === 'scratch' ? 'Scratch & Win' : 'Spin-the-Wheel'} campaign right now.`), {
            status: 404,
          });
        }

        const cooldownKey = `${phone}:${vendorId}:${kind}`;
        const prev = store.playCooldowns[cooldownKey];
        const cooldownMs = Math.max(1, campaign.cooldownHours || 24) * 3600 * 1000;
        if (prev && Date.now() - prev.lastPlayedAtMs < cooldownMs) {
          const nextEligibleAtIso = new Date(prev.lastPlayedAtMs + cooldownMs).toISOString();
          throw Object.assign(
            new Error(`You already played recently. Try again after ${new Date(nextEligibleAtIso).toLocaleString('en-IN')}.`),
            { status: 429 }
          );
        }

        const eligiblePrizes = campaign.prizes.filter(
          (p) => p.weight > 0 && (p.stockRemaining === -1 || p.stockRemaining > 0)
        );
        if (eligiblePrizes.length === 0) {
          throw Object.assign(new Error('All prizes in this campaign have been claimed.'), { status: 409 });
        }

        const totalWeight = eligiblePrizes.reduce((sum, p) => sum + Math.max(1, Math.floor(p.weight)), 0);
        let roll = crypto.randomInt(0, totalWeight);
        let chosen = eligiblePrizes[eligiblePrizes.length - 1];
        for (const p of eligiblePrizes) {
          const w = Math.max(1, Math.floor(p.weight));
          if (roll < w) {
            chosen = p;
            break;
          }
          roll -= w;
        }

        // Decrement stock atomically
        const prizeIdx = campaign.prizes.findIndex((p) => p.id === chosen.id);
        if (prizeIdx >= 0 && campaign.prizes[prizeIdx].stockRemaining > 0) {
          campaign.prizes[prizeIdx].stockRemaining -= 1;
        }

        store.playCooldowns[cooldownKey] = { lastPlayedAtMs: Date.now() };

        const customer = getOrCreateCustomer(store, phone);
        const membership = ensureMembership(customer, outlet);
        let issuedVoucher: WalletVoucher | null = null;

        if (chosen.rewardType === 'points') {
          const pts = parseInt(chosen.valueLabel.replace(/\D/g, ''), 10) || 25;
          membership.points += pts;
        } else if (chosen.rewardType !== 'better_luck') {
          issuedVoucher = {
            id: `vch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            code: generateVoucherCode(kind === 'scratch' ? 'SCR' : 'SPN'),
            vendorId: outlet.vendorId,
            vendorName: outlet.vendorName,
            vendorSlug: outlet.vendorSlug,
            title: `${chosen.label} (${chosen.valueLabel})`,
            source: kind,
            issuedAtIso: new Date().toISOString(),
            expiresAtIso: new Date(Date.now() + 30 * 86400_000).toISOString(),
            status: 'active',
          };
          customer.vouchers.unshift(issuedVoucher);
        }

        store.transactions.unshift({
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId: outlet.vendorId,
          branchId: outlet.branches[0]?.id || 'main',
          branchName: outlet.branches[0]?.name || 'Main Outlet',
          customerPhone: phone,
          customerName: customer.name,
          staffId: 'system-gamification',
          staffName: 'Server Verified Game',
          type: kind === 'scratch' ? 'play_scratch' : 'play_spin',
          referenceCode: issuedVoucher?.code,
          note: `${chosen.label} — ${chosen.valueLabel}`,
          atIso: new Date().toISOString(),
        });

        customer.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);

        return {
          prize: chosen,
          prizeIndex: prizeIdx >= 0 ? prizeIdx : 0,
          voucher: issuedVoucher,
          wallet: customer,
          nextEligibleAtIso: new Date(Date.now() + cooldownMs).toISOString(),
        };
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not complete play.');
    }
  });

  // Customer Digital Gift Card Purchase / Issue from Wallet
  router.post('/loyalty/wallet/gift-cards/buy', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in with WhatsApp OTP first.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      const recipientPhone = normalizeIndianPhone(body.recipientPhone || phone);
      const recipientName = cleanText(body.recipientName, 80) || 'Friend';
      const senderName = cleanText(body.senderName, 80);
      const message = cleanText(body.message, 200);
      const amountInr = Math.round(Number(body.amountInr || 0));

      if (!vendorId || !recipientPhone || amountInr < 100 || amountInr > 25000) {
        return res
          .status(400)
          .json({ error: 'Provide a valid outlet, 10-digit recipient phone, and amount between ₹100 and ₹25,000.' });
      }

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });

        const code = generateGiftCardCode();
        const nowIso = new Date().toISOString();
        const card: DigitalGiftCard = {
          code,
          vendorId: outlet.vendorId,
          vendorName: outlet.vendorName,
          vendorSlug: outlet.vendorSlug,
          recipientPhone,
          recipientName,
          senderName: senderName || store.customers[phone]?.name || `Diner ••••${phone.slice(-4)}`,
          message: message || undefined,
          originalAmountInr: amountInr,
          balanceInr: amountInr,
          status: 'active',
          issuedAtIso: nowIso,
          expiresAtIso: new Date(Date.now() + 365 * 86400_000).toISOString(),
          transactions: [
            {
              id: `gctx-${Date.now()}`,
              type: 'issue',
              amountInr,
              balanceAfterInr: amountInr,
              note: `Issued via FindMyBites Wallet`,
              atIso: nowIso,
            },
          ],
        };
        store.giftCards[code] = card;
        const recipient = getOrCreateCustomer(store, recipientPhone, recipientName);
        recipient.giftCards = Object.values(store.giftCards).filter(
          (gc) => gc.recipientPhone === recipientPhone
        );
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { giftCard: card };
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not issue gift card.');
    }
  });

  // Customer Points Reward Catalogue Redemption (deducts points atomically -> issues counter voucher)
  router.post('/loyalty/wallet/rewards/redeem', async (req, res) => {
    try {
      const phone = verifyWalletBearerToken(req);
      if (!phone) return res.status(401).json({ error: 'Sign in with WhatsApp OTP first.' });
      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      const rewardId = safeId(body.rewardId);
      if (!vendorId || !rewardId) {
        return res.status(400).json({ error: 'Select an outlet and reward item to redeem.' });
      }

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });
        const reward = (outlet.rewardCatalogue || []).find((r) => r.id === rewardId && r.active);
        if (!reward) {
          throw Object.assign(new Error('This reward item is no longer available.'), { status: 404 });
        }
        if (reward.stockRemaining === 0) {
          throw Object.assign(new Error('This reward is currently out of stock.'), { status: 409 });
        }

        const customer = getOrCreateCustomer(store, phone);
        const membership = ensureMembership(customer, outlet);
        if (membership.points < reward.pointsCost) {
          throw Object.assign(
            new Error(
              `You need ${reward.pointsCost} pts to redeem "${reward.title}" (current balance: ${membership.points} pts).`
            ),
            { status: 400 }
          );
        }

        const nowIso = new Date().toISOString();
        membership.points -= reward.pointsCost;
        if (reward.stockRemaining > 0) {
          reward.stockRemaining -= 1;
        }

        const voucher: WalletVoucher = {
          id: `vch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          code: generateVoucherCode('RWD'),
          vendorId: outlet.vendorId,
          vendorName: outlet.vendorName,
          vendorSlug: outlet.vendorSlug,
          title: `${reward.title} (${reward.valueLabel})`,
          source: 'points_reward',
          issuedAtIso: nowIso,
          expiresAtIso: new Date(Date.now() + 60 * 86400_000).toISOString(),
          status: 'active',
        };
        customer.vouchers.unshift(voucher);
        customer.updatedAtIso = nowIso;

        store.transactions.unshift({
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId: outlet.branches[0]?.id || 'main',
          branchName: outlet.branches[0]?.name || 'Main Outlet',
          customerPhone: customer.phone,
          customerName: customer.name,
          staffId: 'wallet-self',
          staffName: 'Wallet Catalogue',
          type: 'redeem_points_reward',
          deltaPoints: -reward.pointsCost,
          referenceCode: voucher.code,
          note: `Redeemed ${reward.pointsCost} pts for ${reward.title}`,
          status: 'completed',
          atIso: nowIso,
        });

        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { ok: true, voucher, wallet: customer };
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not redeem reward.');
    }
  });

  // Public Directory Listing Abuse / Inaccuracy Report (IP rate-limited, no login required)
  router.post('/loyalty/public/report-listing', async (req, res) => {
    try {
      const ipKey = cleanText(req.ip || String(req.headers['x-forwarded-for'] || 'unknown'), 80);
      const nowMs = Date.now();
      const windowStart = nowMs - 3600_000;
      const recent = (reportRateLimitByIp.get(ipKey) || []).filter((ts) => ts >= windowStart);
      if (recent.length >= 5) {
        return res.status(429).json({
          error: 'Too many listing reports submitted recently. Please try again in an hour.',
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = cleanText(body.vendorId, 120);
      const vendorSlug = cleanText(body.vendorSlug, 120);
      const vendorName = cleanText(body.vendorName, 100);
      const allowedReasons: DirectoryReportReason[] = [
        'permanently_closed',
        'wrong_menu_or_price',
        'fake_or_spam',
        'wrong_location_or_phone',
        'inappropriate_content',
      ];
      const reason = allowedReasons.includes(body.reason as DirectoryReportReason)
        ? (body.reason as DirectoryReportReason)
        : 'wrong_menu_or_price';
      const details = cleanText(body.details, 400);
      const reporterContact = cleanText(body.reporterContact, 80);

      if (!vendorId || details.length < 8) {
        return res.status(400).json({
          error: 'Please select a reason and share at least a brief note (8+ characters).',
        });
      }

      recent.push(nowMs);
      reportRateLimitByIp.set(ipKey, recent);

      const report = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const nowIso = new Date().toISOString();
        const entry: DirectoryListingReport = {
          id: `rep-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          vendorSlug: vendorSlug || store.outlets[vendorId]?.vendorSlug || vendorId,
          vendorName: vendorName || store.outlets[vendorId]?.vendorName || 'Outlet',
          reason,
          details,
          reporterContact: reporterContact || undefined,
          status: 'open',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        store.directoryReports.unshift(entry);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return entry;
      });

      res.json({ ok: true, report });
    } catch (err) {
      handleApiError(res, err, 'Could not submit listing report.');
    }
  });

  // =========================================================================
  // 3. BUSINESS OWNER DASHBOARD, LOYALTY PROGRAMS, CRM, POS & WHATSAPP CLOUD
  // =========================================================================

  router.get('/loyalty/owner/:vendorId', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok, vendorRow } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized to manage this outlet.' });

      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      let outlet = store.outlets[vendorId];
      if (!outlet) {
        outlet = createDefaultOutletLoyaltyConfig({
          id: vendorId,
          slug: vendorRow ? String(vendorRow.slug) : vendorId,
          name: vendorRow ? String(vendorRow.name) : 'Food Outlet',
          city: vendorRow && typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
          area: vendorRow && typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
          category: vendorRow && typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
          whatsappNumber:
            vendorRow && typeof vendorRow.whatsapp_number === 'string'
              ? vendorRow.whatsapp_number
              : undefined,
        });
      }

      const nowMs = Date.now();
      const outletCustomers = Object.values(store.customers)
        .map((c) => {
          const m = c.memberships.find((x) => x.vendorId === vendorId);
          if (!m) return null;
          const activeVouchers = c.vouchers.filter(
            (v) => v.vendorId === vendorId && v.status === 'active'
          ).length;
          const lastMs = m.lastVisitAtIso ? Date.parse(m.lastVisitAtIso) : Date.parse(m.joinedAtIso);
          const inactiveDays = Number.isFinite(lastMs)
            ? Math.floor((nowMs - lastMs) / 86400_000)
            : 0;
          return {
            phone: c.phone,
            name: c.name,
            language: c.language,
            stamps: m.stamps,
            points: m.points,
            visits: m.visits,
            totalSpentInr: m.totalSpentInr,
            lastVisitAtIso: m.lastVisitAtIso,
            joinedAtIso: m.joinedAtIso,
            inactiveDays,
            activeVouchers,
            marketingConsent: m.marketingConsent,
            branchVisits: m.branchVisits,
            vipTierName: m.vipTierName,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const outletGiftCards = Object.values(store.giftCards).filter((g) => g.vendorId === vendorId);
      const outletTransactions = store.transactions
        .filter((t) => t.vendorId === vendorId)
        .slice(0, 150);
      const outletFraudAlerts = store.fraudAlerts
        .filter((a) => a.vendorId === vendorId)
        .slice(0, 50);
      const outletInvoices = store.invoices.filter((inv) => inv.vendorId === vendorId);

      // Branch performance comparison
      const branchStats = (outlet.branches || []).map((br) => {
        const txs = outletTransactions.filter((t) => t.branchId === br.id);
        const stampsAwarded = txs.reduce((s, t) => s + (t.deltaStamps || 0), 0);
        const pointsAwarded = txs.reduce((s, t) => s + (t.deltaPoints || 0), 0);
        const redemptions = txs.filter(
          (t) => t.type === 'redeem_voucher' || t.type === 'redeem_gift_card'
        ).length;
        const uniqueDiners = new Set(txs.map((t) => t.customerPhone)).size;
        return {
          branchId: br.id,
          branchName: br.name,
          locality: br.locality,
          stampsAwarded,
          pointsAwarded,
          redemptions,
          uniqueDiners,
          totalScans: txs.length,
        };
      });

      // Win-back cohorts
      const cohorts = {
        inactive30d: outletCustomers.filter((c) => c.inactiveDays >= 30 && c.inactiveDays < 60).length,
        inactive60d: outletCustomers.filter((c) => c.inactiveDays >= 60).length,
        unusedRewards: outletCustomers.filter((c) => c.activeVouchers > 0).length,
      };

      const pendingStampRequests = (store.stampRequests || [])
        .filter((r) => r.vendorId === vendorId && r.status === 'pending')
        .slice(0, 60);

      const dailyAnalytics = computeDailyAnalytics(outletTransactions, 14);
      const supportTickets = (store.supportTickets || [])
        .filter((t) => t.vendorId === vendorId)
        .slice(0, 50);

      res.json({
        outlet: sanitizeOutletForOwner(outlet),
        plans: store.plans,
        addons: store.addons,
        customers: outletCustomers,
        giftCards: outletGiftCards,
        transactions: outletTransactions,
        pendingStampRequests,
        fraudAlerts: outletFraudAlerts,
        invoices: outletInvoices,
        branchStats,
        dailyAnalytics,
        supportTickets,
        cohorts,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not load business loyalty hub.');
    }
  });

  // Save outlet loyalty config (programs, deals, gamification, branches, hours, GSTIN)
  router.put('/loyalty/owner/:vendorId', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok, vendorRow } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized to update this outlet.' });

      const body = (req.body || {}) as Partial<OutletLoyaltyConfig>;
      const updated = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const current =
          store.outlets[vendorId] ||
          createDefaultOutletLoyaltyConfig({
            id: vendorId,
            slug: vendorRow ? String(vendorRow.slug) : vendorId,
            name: vendorRow ? String(vendorRow.name) : 'Food Outlet',
            city: vendorRow && typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: vendorRow && typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: vendorRow && typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
          });

        const nextBranches: OutletBranch[] = Array.isArray(body.branches) && body.branches.length > 0
          ? body.branches.slice(0, 25).map((b, idx) => ({
              id: safeId(b.id) || `branch-${idx + 1}`,
              name: cleanText(b.name, 80) || `Branch ${idx + 1}`,
              locality: cleanText(b.locality, 80) || current.branches[0]?.locality || 'Hyderabad',
              city: cleanText(b.city, 80) || 'Hyderabad',
              pincode: cleanText(b.pincode, 10) || undefined,
              address: cleanText(b.address, 200) || undefined,
              hours: cleanText(b.hours, 80) || undefined,
              phone: cleanText(b.phone, 20) || undefined,
              lat:
                typeof b.lat === 'number' && Number.isFinite(b.lat) && b.lat >= -90 && b.lat <= 90
                  ? Math.round(b.lat * 1_000_000) / 1_000_000
                  : undefined,
              lng:
                typeof b.lng === 'number' && Number.isFinite(b.lng) && b.lng >= -180 && b.lng <= 180
                  ? Math.round(b.lng * 1_000_000) / 1_000_000
                  : undefined,
            }))
          : current.branches;

        const nextPrograms: LoyaltyProgram[] = Array.isArray(body.programs)
          ? body.programs.slice(0, 12).map((p) => ({
              id: safeId(p.id) || `prg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              type: (['stamps', 'points', 'visits', 'vip_tier', 'referral'].includes(p.type)
                ? p.type
                : 'stamps') as LoyaltyProgram['type'],
              title: cleanText(p.title, 80) || 'Loyalty Stamp Card',
              description: cleanText(p.description, 220),
              targetCount: Math.max(1, Math.min(100000, Math.round(Number(p.targetCount) || 6))),
              pointsPer100Inr:
                typeof p.pointsPer100Inr === 'number'
                  ? Math.max(1, Math.min(500, Math.round(p.pointsPer100Inr)))
                  : undefined,
              rewardTitle: cleanText(p.rewardTitle, 100) || 'Free Treat on Next Visit',
              rewardValueInr:
                typeof p.rewardValueInr === 'number' ? Math.max(0, Math.round(p.rewardValueInr)) : undefined,
              vipTiers: Array.isArray(p.vipTiers) ? p.vipTiers.slice(0, 5) : undefined,
              referralRewardCustomer: cleanText(p.referralRewardCustomer, 100) || undefined,
              referralRewardFriend: cleanText(p.referralRewardFriend, 100) || undefined,
              active: p.active !== false,
              createdAtIso: p.createdAtIso || new Date().toISOString(),
            }))
          : current.programs;

        const nextDeals: FlashDeal[] = Array.isArray(body.flashDeals)
          ? body.flashDeals.slice(0, 12).map((d) => ({
              id: safeId(d.id) || `deal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              title: cleanText(d.title, 90) || 'Flash Deal',
              description: cleanText(d.description, 220),
              discountLabel: cleanText(d.discountLabel, 30) || '15% OFF',
              code: cleanText(d.code, 24) || undefined,
              startsAtIso: d.startsAtIso || new Date().toISOString(),
              endsAtIso: d.endsAtIso || new Date(Date.now() + 24 * 3600_000).toISOString(),
              maxClaims:
                typeof d.maxClaims === 'number' && d.maxClaims > 0 ? Math.round(d.maxClaims) : undefined,
              claimedCount: Math.max(0, Math.round(Number(d.claimedCount) || 0)),
              active: d.active !== false,
            }))
          : current.flashDeals;

        const sanitizeCampaign = (
          c: GamificationCampaign | undefined,
          kind: 'scratch' | 'spin'
        ): GamificationCampaign | undefined => {
          if (!c) return undefined;
          return {
            id: safeId(c.id) || `${kind}-${vendorId}`,
            kind,
            title: cleanText(c.title, 80) || (kind === 'scratch' ? 'Scratch & Win' : 'Spin & Win'),
            subtitle: cleanText(c.subtitle, 160),
            cooldownHours: Math.max(1, Math.min(720, Math.round(Number(c.cooldownHours) || 24))),
            active: Boolean(c.active),
            prizes: Array.isArray(c.prizes)
              ? c.prizes.slice(0, 10).map((p, idx) => ({
                  id: safeId(p.id) || `pz-${idx + 1}`,
                  label: cleanText(p.label, 50) || `Prize ${idx + 1}`,
                  rewardType: (['discount', 'free_item', 'points', 'better_luck'].includes(p.rewardType)
                    ? p.rewardType
                    : 'discount') as GamificationCampaign['prizes'][number]['rewardType'],
                  valueLabel: cleanText(p.valueLabel, 40) || '10% OFF',
                  weight: Math.max(1, Math.min(100, Math.round(Number(p.weight) || 10))),
                  stockRemaining:
                    typeof p.stockRemaining === 'number' ? Math.round(p.stockRemaining) : -1,
                  colorHex: cleanText(p.colorHex, 16) || undefined,
                }))
              : [],
          };
        };

        const allowedRewardTypes: RewardCatalogType[] = [
          'free_product',
          'percent_off',
          'fixed_off',
          'bogo',
          'free_delivery',
        ];
        const nextRewardCatalogue: RewardCatalogItem[] = Array.isArray(body.rewardCatalogue)
          ? body.rewardCatalogue.slice(0, 30).map((r) => ({
              id: safeId(r.id) || `rwd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              title: cleanText(r.title, 80) || 'Loyalty Reward',
              description: cleanText(r.description, 180) || undefined,
              rewardType: allowedRewardTypes.includes(r.rewardType)
                ? r.rewardType
                : 'free_product',
              valueLabel: cleanText(r.valueLabel, 50) || 'Free Treat',
              pointsCost: Math.max(10, Math.min(100000, Math.round(Number(r.pointsCost) || 100))),
              stockRemaining:
                typeof r.stockRemaining === 'number' && Number.isFinite(r.stockRemaining)
                  ? Math.max(-1, Math.min(10000, Math.round(r.stockRemaining)))
                  : -1,
              active: r.active !== false,
              createdAtIso: r.createdAtIso || new Date().toISOString(),
            }))
          : current.rewardCatalogue || [];

        const merged: OutletLoyaltyConfig = {
          ...current,
          foodCategory: body.foodCategory || current.foodCategory || classifyFoodOutletCategory({
            category: vendorRow ? String(vendorRow.category || '') : '',
            name: current.vendorName,
            tagline: '',
            specialties: [],
          }),
          address: body.address !== undefined ? cleanText(body.address, 200) : current.address,
          pincode: body.pincode !== undefined ? cleanText(body.pincode, 10) : current.pincode,
          hours: body.hours !== undefined ? cleanText(body.hours, 80) : current.hours,
          phone: body.phone !== undefined ? cleanText(body.phone, 20) : current.phone,
          googleMapsUrl:
            body.googleMapsUrl !== undefined ? cleanText(body.googleMapsUrl, 300) : current.googleMapsUrl,
          googleReviewUrl:
            body.googleReviewUrl !== undefined
              ? cleanText(body.googleReviewUrl, 300)
              : current.googleReviewUrl,
          gstin: body.gstin !== undefined ? cleanText(body.gstin, 20).toUpperCase() : current.gstin,
          businessState:
            body.businessState !== undefined ? cleanText(body.businessState, 60) : current.businessState,
          branches: nextBranches,
          programs: nextPrograms,
          rewardCatalogue: nextRewardCatalogue,
          flashDeals: nextDeals,
          scratchCampaign:
            body.scratchCampaign !== undefined
              ? sanitizeCampaign(body.scratchCampaign, 'scratch')
              : current.scratchCampaign,
          spinCampaign:
            body.spinCampaign !== undefined
              ? sanitizeCampaign(body.spinCampaign, 'spin')
              : current.spinCampaign,
          updatedAtIso: new Date().toISOString(),
        };

        store.outlets[vendorId] = merged;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return merged;
      });

      res.json({ outlet: sanitizeOutletForOwner(updated) });
    } catch (err) {
      handleApiError(res, err, 'Could not save outlet loyalty configuration.');
    }
  });

  // Manage branch-isolated staff members
  router.post('/loyalty/owner/:vendorId/staff', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const name = cleanText(body.name, 60);
      const branchId = safeId(body.branchId) || 'main';
      const role = body.role === 'manager' ? 'manager' : 'cashier';
      const pin = String(body.pin || '').replace(/\D/g, '');

      if (!name || pin.length < 4 || pin.length > 6) {
        return res.status(400).json({ error: 'Provide staff name and a 4 to 6 digit numeric PIN.' });
      }

      const staffList = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Save outlet loyalty setup first.'), { status: 404 });
        const member: OutletStaffMember = {
          id: `stf-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          name,
          role,
          branchId,
          pinHash: hashStaffPin(pin),
          pinLast2: pin.slice(-2),
          active: true,
          createdAtIso: new Date().toISOString(),
        };
        outlet.staff = [member, ...(outlet.staff || [])].slice(0, 40);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return sanitizeOutletForOwner(outlet).staff;
      });

      res.json({ staff: staffList });
    } catch (err) {
      handleApiError(res, err, 'Could not add staff member.');
    }
  });

  router.delete('/loyalty/owner/:vendorId/staff/:staffId', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const staffId = safeId(req.params.staffId);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const staffList = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) return [];
        outlet.staff = (outlet.staff || []).filter((s) => s.id !== staffId);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return sanitizeOutletForOwner(outlet).staff;
      });
      res.json({ staff: staffList });
    } catch (err) {
      handleApiError(res, err, 'Could not remove staff member.');
    }
  });

  // Branch Staff Counter POS Scan & Action (supports owner session OR branch-isolated staff PIN)
  router.post('/loyalty/pos/:vendorId/scan', async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const body = (req.body || {}) as Record<string, unknown>;
      const rawToken = cleanText(body.qrToken, 240);
      const branchId = safeId(body.branchId) || 'main';
      const staffIdInput = safeId(body.staffId);
      const staffPin = String(body.staffPin || '').replace(/\D/g, '');
      const action = cleanText(body.action, 40); // 'award_stamp' | 'award_points' | 'redeem_voucher'
      const stampsCount = Math.max(1, Math.min(20, Math.round(Number(body.stampsCount) || 1)));
      const billAmountInr = Math.max(0, Math.min(500000, Math.round(Number(body.billAmountInr) || 0)));
      const voucherCode = cleanText(body.voucherCode, 40).toUpperCase();

      // Parse QR payload JSON or raw FMB-SCAN-... token
      let tokenString = rawToken;
      if (rawToken.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawToken) as { t?: string };
          if (parsed.t) tokenString = parsed.t;
        } catch {
          // keep raw
        }
      }

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet loyalty setup not found.'), { status: 404 });

        // Authenticate either as branch staff PIN or Firebase Owner (if Authorization header present)
        let actorStaffId = 'owner';
        let actorStaffName = 'Outlet Owner';
        let actorBranchId = branchId;

        if (staffIdInput && staffPin) {
          const staffMember = (outlet.staff || []).find(
            (s) => s.id === staffIdInput && s.active
          );
          if (!staffMember || !verifyStaffPin(staffPin, staffMember.pinHash)) {
            throw Object.assign(new Error('Invalid staff member or PIN.'), { status: 401 });
          }
          if (staffMember.branchId !== branchId) {
            throw Object.assign(
              new Error('Branch isolation violation: staff member is not assigned to this branch.'),
              { status: 403 }
            );
          }
          actorStaffId = staffMember.id;
          actorStaffName = `${staffMember.name} (${staffMember.role})`;
          actorBranchId = staffMember.branchId;
        } else {
          // Verify Firebase owner auth via deps.requireAuth inline
          let authed = false;
          await new Promise<void>((resolve) => {
            void deps.requireAuth(req, res, () => {
              authed = true;
              resolve();
            });
          });
          if (!authed) return null;
          const ownerCheck = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
          if (!ownerCheck.ok) {
            throw Object.assign(new Error('Owner or branch staff authentication required.'), { status: 403 });
          }
          actorStaffName = req.user?.name || req.user?.email || 'Outlet Owner';
        }

        // Verify One-Time Counter QR Token (strictly prevents customers self-awarding stamps)
        const tokenRec = counterQrTokens.get(tokenString);
        if (!tokenRec || tokenRec.used || tokenRec.expiresAtMs < Date.now()) {
          throw Object.assign(
            new Error('Customer QR token is invalid, expired, or already used. Ask the diner to refresh their Counter QR.'),
            { status: 400 }
          );
        }
        if (tokenRec.vendorId !== vendorId) {
          throw Object.assign(
            new Error('This QR token belongs to a different outlet.'),
            { status: 403 }
          );
        }
        tokenRec.used = true;

        const branchObj =
          outlet.branches.find((b) => b.id === actorBranchId) || outlet.branches[0];
        const customer = getOrCreateCustomer(store, tokenRec.phone);
        const membership = ensureMembership(customer, outlet);
        const nowIso = new Date().toISOString();

        // Update visit streak
        const currentWeek = getIsoWeekKey();
        if (customer.lastStreakWeekKey !== currentWeek) {
          customer.visitStreakCount = (customer.visitStreakCount || 0) + 1;
          customer.lastStreakWeekKey = currentWeek;
        }

        membership.visits += 1;
        membership.totalSpentInr += billAmountInr;
        membership.lastVisitAtIso = nowIso;
        membership.branchVisits[actorBranchId] = (membership.branchVisits[actorBranchId] || 0) + 1;

        let autoIssuedReward: WalletVoucher | null = null;
        let txType: LoyaltyTransaction['type'] = 'award_stamp';
        let deltaStamps = 0;
        let deltaPoints = 0;
        let note = '';

        if (action === 'redeem_voucher') {
          const vIdx = customer.vouchers.findIndex(
            (v) =>
              v.vendorId === vendorId &&
              v.status === 'active' &&
              (!voucherCode || v.code.toUpperCase() === voucherCode)
          );
          if (vIdx === -1) {
            throw Object.assign(new Error('No matching active voucher found in customer wallet.'), {
              status: 404,
            });
          }
          customer.vouchers[vIdx].status = 'redeemed';
          customer.vouchers[vIdx].redeemedAtIso = nowIso;
          customer.vouchers[vIdx].redeemedBranchId = actorBranchId;
          txType = 'redeem_voucher';
          note = `Redeemed ${customer.vouchers[vIdx].title} (${customer.vouchers[vIdx].code})`;
        } else if (action === 'award_points') {
          const ptsProgram = outlet.programs.find((p) => p.type === 'points' && p.active);
          const rate = ptsProgram?.pointsPer100Inr || 10;
          deltaPoints = Math.max(10, Math.round((billAmountInr / 100) * rate));
          membership.points += deltaPoints;
          txType = 'award_points';
          note = `Earned +${deltaPoints} pts on ₹${billAmountInr} bill`;
          if (ptsProgram && membership.points >= ptsProgram.targetCount) {
            membership.points -= ptsProgram.targetCount;
            autoIssuedReward = {
              id: `vch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              code: generateVoucherCode('PTS'),
              vendorId: outlet.vendorId,
              vendorName: outlet.vendorName,
              vendorSlug: outlet.vendorSlug,
              title: ptsProgram.rewardTitle,
              source: 'points_reward',
              issuedAtIso: nowIso,
              expiresAtIso: new Date(Date.now() + 60 * 86400_000).toISOString(),
              status: 'active',
            };
            customer.vouchers.unshift(autoIssuedReward);
          }
        } else {
          // award_stamp
          deltaStamps = stampsCount;
          membership.stamps += deltaStamps;
          txType = 'award_stamp';
          note = `Awarded +${deltaStamps} stamp${deltaStamps > 1 ? 's' : ''}`;
          const stampProg = outlet.programs.find((p) => p.type === 'stamps' && p.active);
          if (stampProg && membership.stamps >= stampProg.targetCount) {
            membership.stamps -= stampProg.targetCount;
            autoIssuedReward = {
              id: `vch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              code: generateVoucherCode('STP'),
              vendorId: outlet.vendorId,
              vendorName: outlet.vendorName,
              vendorSlug: outlet.vendorSlug,
              title: stampProg.rewardTitle,
              source: 'stamp_reward',
              issuedAtIso: nowIso,
              expiresAtIso: new Date(Date.now() + 60 * 86400_000).toISOString(),
              status: 'active',
            };
            customer.vouchers.unshift(autoIssuedReward);
          }
        }

        // Update VIP tier if configured
        const vipProg = outlet.programs.find((p) => p.type === 'vip_tier' && p.active && p.vipTiers?.length);
        if (vipProg?.vipTiers) {
          const sorted = [...vipProg.vipTiers].sort((a, b) => b.minVisits - a.minVisits);
          const matchedTier = sorted.find((t) => membership.visits >= t.minVisits);
          if (matchedTier) membership.vipTierName = matchedTier.name;
        }

        const tx: LoyaltyTransaction = {
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId: actorBranchId,
          branchName: branchObj?.name || actorBranchId,
          customerPhone: customer.phone,
          customerName: customer.name,
          staffId: actorStaffId,
          staffName: actorStaffName,
          type: txType,
          deltaStamps: deltaStamps || undefined,
          deltaPoints: deltaPoints || undefined,
          amountInr: billAmountInr || undefined,
          referenceCode: autoIssuedReward?.code || voucherCode || undefined,
          note,
          atIso: nowIso,
        };

        const alert = evaluateAntiFraud(store, tx);
        if (alert) {
          tx.flaggedReason = alert.reason;
          store.fraudAlerts.unshift(alert);
        }

        store.transactions.unshift(tx);
        customer.updatedAtIso = nowIso;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);

        return {
          ok: true,
          transaction: tx,
          membership,
          autoIssuedReward,
          fraudAlert: alert,
        };
      });

      if (result) {
        res.json(result);
      }
    } catch (err) {
      handleApiError(res, err, 'Counter POS scan failed.');
    }
  });

  // 1-Tap Counter Stamp Approval Queue Resolution (Approve or Reject customer stamp request)
  router.post('/loyalty/owner/:vendorId/stamp-requests/:requestId/resolve', async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const requestId = safeId(req.params.requestId);
      const body = (req.body || {}) as Record<string, unknown>;
      const decision = body.decision === 'reject' ? 'reject' : 'approve';
      const staffIdInput = safeId(body.staffId);
      const staffPin = String(body.staffPin || '').replace(/\D/g, '');
      const overrideStamps =
        typeof body.stampsCount === 'number'
          ? Math.max(1, Math.min(10, Math.round(body.stampsCount)))
          : undefined;

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet loyalty setup not found.'), { status: 404 });

        let actorStaffId = 'owner';
        let actorStaffName = 'Outlet Owner';
        let actorBranchId: string | null = null;

        if (staffIdInput && staffPin) {
          const staffMember = (outlet.staff || []).find((s) => s.id === staffIdInput && s.active);
          if (!staffMember || !verifyStaffPin(staffPin, staffMember.pinHash)) {
            throw Object.assign(new Error('Invalid staff member or PIN.'), { status: 401 });
          }
          actorStaffId = staffMember.id;
          actorStaffName = `${staffMember.name} (${staffMember.role})`;
          actorBranchId = staffMember.branchId;
        } else {
          let authed = false;
          await new Promise<void>((resolve) => {
            void deps.requireAuth(req, res, () => {
              authed = true;
              resolve();
            });
          });
          if (!authed) return null;
          const ownerCheck = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
          if (!ownerCheck.ok) {
            throw Object.assign(new Error('Not authorized to resolve stamp requests.'), { status: 403 });
          }
          actorStaffName = req.user?.name || req.user?.email || 'Outlet Owner';
        }

        const stampReq = (store.stampRequests || []).find(
          (r) => r.id === requestId && r.vendorId === vendorId
        );
        if (!stampReq || stampReq.status !== 'pending') {
          throw Object.assign(new Error('Stamp request not found or already resolved.'), { status: 404 });
        }
        if (actorBranchId && stampReq.branchId !== actorBranchId) {
          throw Object.assign(
            new Error('Branch isolation: this request belongs to another branch.'),
            { status: 403 }
          );
        }

        const nowIso = new Date().toISOString();
        stampReq.resolvedAtIso = nowIso;
        stampReq.resolvedBy = actorStaffName;

        if (decision === 'reject') {
          stampReq.status = 'rejected';
          await writeLoyaltyStore(getSupabase, mediaBucket, store);
          return { ok: true, request: stampReq, autoIssuedReward: null, fraudAlert: null };
        }

        stampReq.status = 'approved';
        const customer = getOrCreateCustomer(store, stampReq.customerPhone, stampReq.customerName);
        const membership = ensureMembership(customer, outlet);
        const currentWeek = getIsoWeekKey();
        if (customer.lastStreakWeekKey !== currentWeek) {
          customer.visitStreakCount = (customer.visitStreakCount || 0) + 1;
          customer.lastStreakWeekKey = currentWeek;
        }

        const deltaStamps = overrideStamps || stampReq.stampsRequested || 1;
        membership.visits += 1;
        membership.stamps += deltaStamps;
        if (stampReq.billAmountInr) {
          membership.totalSpentInr += stampReq.billAmountInr;
        }
        membership.lastVisitAtIso = nowIso;
        membership.branchVisits[stampReq.branchId] = (membership.branchVisits[stampReq.branchId] || 0) + 1;

        let autoIssuedReward: WalletVoucher | null = null;
        const stampProg = outlet.programs.find((p) => p.type === 'stamps' && p.active);
        if (stampProg && membership.stamps >= stampProg.targetCount) {
          membership.stamps -= stampProg.targetCount;
          autoIssuedReward = {
            id: `vch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            code: generateVoucherCode('STP'),
            vendorId: outlet.vendorId,
            vendorName: outlet.vendorName,
            vendorSlug: outlet.vendorSlug,
            title: stampProg.rewardTitle,
            source: 'stamp_reward',
            issuedAtIso: nowIso,
            expiresAtIso: new Date(Date.now() + 60 * 86400_000).toISOString(),
            status: 'active',
          };
          customer.vouchers.unshift(autoIssuedReward);
        }

        const vipProg = outlet.programs.find((p) => p.type === 'vip_tier' && p.active && p.vipTiers?.length);
        if (vipProg?.vipTiers) {
          const sorted = [...vipProg.vipTiers].sort((a, b) => b.minVisits - a.minVisits);
          const matchedTier = sorted.find((t) => membership.visits >= t.minVisits);
          if (matchedTier) membership.vipTierName = matchedTier.name;
        }

        const tx: LoyaltyTransaction = {
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId: stampReq.branchId,
          branchName: stampReq.branchName,
          customerPhone: customer.phone,
          customerName: customer.name,
          staffId: actorStaffId,
          staffName: actorStaffName,
          type: 'award_stamp',
          deltaStamps,
          amountInr: stampReq.billAmountInr,
          referenceCode: autoIssuedReward?.code || stampReq.id,
          note: `1-Tap Approved +${deltaStamps} stamp${deltaStamps > 1 ? 's' : ''}`,
          atIso: nowIso,
        };

        const alert = evaluateAntiFraud(store, tx);
        if (alert) {
          tx.flaggedReason = alert.reason;
          store.fraudAlerts.unshift(alert);
        }
        store.transactions.unshift(tx);
        customer.updatedAtIso = nowIso;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);

        return { ok: true, request: stampReq, transaction: tx, autoIssuedReward, fraudAlert: alert };
      });

      if (result) res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not resolve stamp request.');
    }
  });

  // POS Transaction Reversal (Owner or Branch Manager only; terminal audit lock blocks double-reversal)
  router.post('/loyalty/pos/:vendorId/transactions/:txId/reverse', async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const txId = safeId(req.params.txId);
      const body = (req.body || {}) as Record<string, unknown>;
      const reason = cleanText(body.reason, 180) || 'Mistaken entry reversed by counter manager';
      const staffIdInput = safeId(body.staffId);
      const staffPin = String(body.staffPin || '').replace(/\D/g, '');

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });

        let actorStaffId = 'owner';
        let actorStaffName = 'Outlet Owner';
        let actorBranchId: string | null = null;

        if (staffIdInput && staffPin) {
          const staffMember = (outlet.staff || []).find((s) => s.id === staffIdInput && s.active);
          if (!staffMember || !verifyStaffPin(staffPin, staffMember.pinHash)) {
            throw Object.assign(new Error('Invalid staff member or PIN.'), { status: 401 });
          }
          if (staffMember.role !== 'manager') {
            throw Object.assign(
              new Error('Only Outlet Owners or Branch Managers can reverse POS transactions.'),
              { status: 403 }
            );
          }
          actorStaffId = staffMember.id;
          actorStaffName = `${staffMember.name} (manager)`;
          actorBranchId = staffMember.branchId;
        } else {
          let authed = false;
          await new Promise<void>((resolve) => {
            void deps.requireAuth(req, res, () => {
              authed = true;
              resolve();
            });
          });
          if (!authed) return null;
          const ownerCheck = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
          if (!ownerCheck.ok) {
            throw Object.assign(new Error('Not authorized to reverse transactions.'), { status: 403 });
          }
          actorStaffName = req.user?.name || req.user?.email || 'Outlet Owner';
        }

        const original = store.transactions.find((t) => t.id === txId && t.vendorId === vendorId);
        if (!original) {
          throw Object.assign(new Error('Transaction not found for this outlet.'), { status: 404 });
        }
        if (actorBranchId && original.branchId !== actorBranchId) {
          throw Object.assign(
            new Error('Branch isolation: manager can only reverse transactions from their assigned branch.'),
            { status: 403 }
          );
        }
        if (original.status === 'reversed') {
          throw Object.assign(
            new Error('Terminal audit lock: this transaction was already reversed.'),
            { status: 409 }
          );
        }
        if (original.type !== 'award_stamp' && original.type !== 'award_points') {
          throw Object.assign(
            new Error('Only stamp or points award transactions can be reversed.'),
            { status: 400 }
          );
        }

        const nowIso = new Date().toISOString();
        original.status = 'reversed';
        original.reversedAtIso = nowIso;
        original.reversedBy = actorStaffName;
        original.reversalReason = reason;

        const customer = store.customers[original.customerPhone];
        if (customer) {
          const membership = customer.memberships.find((m) => m.vendorId === vendorId);
          if (membership) {
            if (original.deltaStamps && original.deltaStamps > 0) {
              membership.stamps = Math.max(0, membership.stamps - original.deltaStamps);
            }
            if (original.deltaPoints && original.deltaPoints > 0) {
              membership.points = Math.max(0, membership.points - original.deltaPoints);
            }
            if (original.amountInr && original.amountInr > 0) {
              membership.totalSpentInr = Math.max(0, membership.totalSpentInr - original.amountInr);
            }
            membership.visits = Math.max(0, membership.visits - 1);
          }
          customer.updatedAtIso = nowIso;
        }

        const reversalTx: LoyaltyTransaction = {
          id: `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId: original.branchId,
          branchName: original.branchName,
          customerPhone: original.customerPhone,
          customerName: original.customerName,
          staffId: actorStaffId,
          staffName: actorStaffName,
          type: 'reversal',
          deltaStamps: original.deltaStamps ? -original.deltaStamps : undefined,
          deltaPoints: original.deltaPoints ? -original.deltaPoints : undefined,
          referenceCode: original.id,
          reversalOfTxId: original.id,
          reversalReason: reason,
          note: `Reversed ${original.type} (${reason})`,
          status: 'completed',
          atIso: nowIso,
        };
        store.transactions.unshift(reversalTx);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);

        return { ok: true, reversedTransaction: original, reversalTransaction: reversalTx };
      });

      if (result) res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not reverse transaction.');
    }
  });

  // Business Owner Support Tickets (Submit ticket to FindMyBites Super Admin)
  router.post('/loyalty/owner/:vendorId/support-tickets', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok, vendorRow } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const allowedCategories = ['billing', 'whatsapp', 'qr_standee', 'pos', 'other'] as const;
      const category = allowedCategories.includes(body.category as typeof allowedCategories[number])
        ? (body.category as BusinessSupportTicket['category'])
        : 'other';
      const subject = cleanText(body.subject, 120);
      const message = cleanText(body.message, 800);
      const priority = body.priority === 'high' ? 'high' : 'normal';

      if (subject.length < 4 || message.length < 10) {
        return res.status(400).json({
          error: 'Please enter a subject and at least 10 characters describing your request.',
        });
      }

      const ticket = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const nowIso = new Date().toISOString();
        const entry: BusinessSupportTicket = {
          id: `tkt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          vendorName:
            store.outlets[vendorId]?.vendorName ||
            (vendorRow ? String(vendorRow.name || 'Food Outlet') : 'Food Outlet'),
          ownerEmail: req.user?.email,
          category,
          subject,
          message,
          priority,
          status: 'open',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        store.supportTickets.unshift(entry);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return entry;
      });

      res.json({ ok: true, ticket });
    } catch (err) {
      handleApiError(res, err, 'Could not submit support ticket.');
    }
  });

  // AI Digital Menu Scanner (Photo of printed menu OR CSV/text -> Structured QR Digital Menu via Gemini)
  router.post('/loyalty/owner/:vendorId/ai-menu-scan', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok, vendorRow } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized to scan menus for this outlet.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const imageBase64Raw = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeTypeRaw = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
      const csvText = typeof body.csvText === 'string' ? body.csvText.trim().slice(0, 60_000) : '';
      const outletName =
        cleanText(body.outletName, 90) || (vendorRow ? String(vendorRow.name || 'Food Outlet') : 'Food Outlet');

      if (!imageBase64Raw && !csvText) {
        return res.status(400).json({ error: 'Upload a menu photo or paste CSV/menu text to scan.' });
      }

      let cleanBase64 = imageBase64Raw;
      let resolvedMime = mimeTypeRaw;
      const dataUrlMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(imageBase64Raw);
      if (dataUrlMatch) {
        resolvedMime = dataUrlMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1].toLowerCase();
        cleanBase64 = dataUrlMatch[2];
      }
      if (cleanBase64) {
        const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!allowedMimes.has(resolvedMime)) {
          return res.status(400).json({ error: 'Only JPEG, PNG, or WEBP menu photos are supported.' });
        }
        const approxBytes = Math.ceil((cleanBase64.length * 3) / 4);
        if (approxBytes > 8 * 1024 * 1024) {
          return res.status(400).json({ error: 'Menu photo is too large. Keep images under 8 MB.' });
        }
      }

      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(503).json({
          error: 'AI Menu Scanner requires GEMINI_API_KEY configured on the server.',
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const promptParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (cleanBase64) {
        promptParts.push({
          inlineData: { mimeType: resolvedMime, data: cleanBase64 },
        });
      }
      promptParts.push({
        text: [
          `You are converting a real printed menu or menu list for "${outletName}" in India into a clean structured Digital QR Menu.`,
          'Extract every legible dish, coffee, beverage, cake, or dessert item.',
          'Rules:',
          '1. Group items into clear menuSection titles (e.g. "Signature Coffees", "Cakes & Pastries", "Starters", "Main Course", "Beverages").',
          '2. priceInr must be a realistic non-negative integer in INR from the source (0 only if no price is shown).',
          '3. foodType must be "non-veg" if the dish contains chicken, mutton, fish, prawn, seafood, egg (unless explicitly eggless), bacon, pepperoni, or non-veg indicator; otherwise "veg".',
          '4. Keep description concise (1 short sentence, under 110 characters). Never invent dishes not present in the source.',
          '5. Return at most 50 distinct items.',
          csvText ? `\nMenu text / CSV source:\n${csvText}` : '',
        ].join('\n'),
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: promptParts }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    menuSection: { type: Type.STRING },
                    priceInr: { type: Type.NUMBER },
                    foodType: { type: Type.STRING, enum: ['veg', 'non-veg'] },
                    description: { type: Type.STRING },
                  },
                  required: ['name', 'menuSection', 'priceInr', 'foodType', 'description'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = response.text || '';
      const parsed = JSON.parse(rawText) as { items?: Array<Partial<AiExtractedMenuItem>> };
      const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
      const items: AiExtractedMenuItem[] = rawItems
        .slice(0, 50)
        .map((it): AiExtractedMenuItem => ({
          name: cleanText(it.name, 80),
          menuSection: cleanText(it.menuSection, 50) || 'Menu Specials',
          priceInr: Math.max(0, Math.min(250000, Math.round(Number(it.priceInr) || 0))),
          foodType: it.foodType === 'non-veg' ? 'non-veg' : 'veg',
          description: cleanText(it.description, 140),
        }))
        .filter((it) => it.name.length >= 2);

      if (items.length === 0) {
        return res.status(422).json({
          error: 'No readable menu items were detected. Try a sharper photo or clearer menu text.',
        });
      }

      res.json({ ok: true, items, model: 'gemini-4-hydrogen' });
    } catch (err) {
      handleApiError(res, err, 'AI Menu Scanner could not process this menu right now.');
    }
  });

  // Issue Digital Gift Card at Counter
  router.post('/loyalty/owner/:vendorId/gift-cards', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const recipientPhone = normalizeIndianPhone(body.recipientPhone);
      const recipientName = cleanText(body.recipientName, 80) || 'Guest';
      const amountInr = Math.round(Number(body.amountInr || 0));
      const message = cleanText(body.message, 200);

      if (!recipientPhone || amountInr < 50 || amountInr > 50000) {
        return res
          .status(400)
          .json({ error: 'Enter a valid 10-digit Indian phone and gift card value (₹50–₹50,000).' });
      }

      const giftCard = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });
        const code = generateGiftCardCode();
        const nowIso = new Date().toISOString();
        const card: DigitalGiftCard = {
          code,
          vendorId: outlet.vendorId,
          vendorName: outlet.vendorName,
          vendorSlug: outlet.vendorSlug,
          recipientPhone,
          recipientName,
          message: message || undefined,
          originalAmountInr: amountInr,
          balanceInr: amountInr,
          status: 'active',
          issuedAtIso: nowIso,
          expiresAtIso: new Date(Date.now() + 365 * 86400_000).toISOString(),
          transactions: [
            {
              id: `gctx-${Date.now()}`,
              type: 'issue',
              amountInr,
              balanceAfterInr: amountInr,
              staffName: req.user?.name || req.user?.email || 'Owner',
              note: 'Issued at counter',
              atIso: nowIso,
            },
          ],
        };
        store.giftCards[code] = card;
        const recipient = getOrCreateCustomer(store, recipientPhone, recipientName);
        recipient.giftCards = Object.values(store.giftCards).filter(
          (g) => g.recipientPhone === recipientPhone
        );
        store.transactions.unshift({
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId: outlet.branches[0]?.id || 'main',
          branchName: outlet.branches[0]?.name || 'Main Outlet',
          customerPhone: recipientPhone,
          customerName: recipientName,
          staffId: req.user?.uid || 'owner',
          staffName: req.user?.name || 'Owner',
          type: 'issue_gift_card',
          amountInr,
          referenceCode: code,
          note: `Issued gift card ${code} (₹${amountInr})`,
          atIso: nowIso,
        });
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return card;
      });

      res.json({ giftCard });
    } catch (err) {
      handleApiError(res, err, 'Could not issue digital gift card.');
    }
  });

  // Partial Counter Gift Card Redemption (strictly blocks over-redemption)
  router.post('/loyalty/owner/:vendorId/gift-cards/:code/redeem', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const code = cleanText(req.params.code, 40).toUpperCase();
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const redeemAmountInr = Math.round(Number(body.amountInr || 0));
      const branchId = safeId(body.branchId) || 'main';
      if (redeemAmountInr <= 0) {
        return res.status(400).json({ error: 'Enter a redemption amount greater than ₹0.' });
      }

      const giftCard = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const card = store.giftCards[code];
        if (!card || card.vendorId !== vendorId) {
          throw Object.assign(new Error('Gift card not found for this outlet.'), { status: 404 });
        }
        if (card.status !== 'active' || card.balanceInr <= 0) {
          throw Object.assign(new Error('This gift card has zero remaining balance.'), { status: 409 });
        }
        if (redeemAmountInr > card.balanceInr) {
          throw Object.assign(
            new Error(
              `Over-redemption blocked: requested ₹${redeemAmountInr}, but remaining balance is ₹${card.balanceInr}.`
            ),
            { status: 400 }
          );
        }

        const nowIso = new Date().toISOString();
        card.balanceInr -= redeemAmountInr;
        if (card.balanceInr === 0) card.status = 'depleted';
        card.transactions.unshift({
          id: `gctx-${Date.now()}`,
          type: 'redeem',
          amountInr: redeemAmountInr,
          balanceAfterInr: card.balanceInr,
          branchId,
          staffName: req.user?.name || req.user?.email || 'Owner',
          note: cleanText(body.note, 120) || 'Counter partial redemption',
          atIso: nowIso,
        });

        store.transactions.unshift({
          id: `tx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          vendorId,
          branchId,
          customerPhone: card.recipientPhone,
          customerName: card.recipientName,
          staffId: req.user?.uid || 'owner',
          staffName: req.user?.name || 'Owner',
          type: 'redeem_gift_card',
          amountInr: redeemAmountInr,
          referenceCode: code,
          note: `Redeemed ₹${redeemAmountInr} from ${code} (balance ₹${card.balanceInr})`,
          atIso: nowIso,
        });

        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return card;
      });

      res.json({ giftCard });
    } catch (err) {
      handleApiError(res, err, 'Could not redeem gift card.');
    }
  });

  // Bulk CSV Customer Import (requires explicit marketingConsentConfirmed === true)
  router.post('/loyalty/owner/:vendorId/crm/import', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      if (body.marketingConsentConfirmed !== true) {
        return res.status(400).json({
          error:
            'You must confirm explicit customer WhatsApp marketing consent before importing contacts.',
        });
      }
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
      if (rows.length === 0) {
        return res.status(400).json({ error: 'No valid CSV rows provided.' });
      }

      const summary = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });

        let imported = 0;
        let skipped = 0;
        for (const r of rows as Array<Record<string, unknown>>) {
          const phone = normalizeIndianPhone(r.phone);
          if (!phone) {
            skipped += 1;
            continue;
          }
          const customer = getOrCreateCustomer(store, phone, cleanText(r.name, 80));
          const m = ensureMembership(customer, outlet);
          m.marketingConsent = true;
          if (typeof r.stamps === 'number' && r.stamps > 0) {
            m.stamps = Math.max(m.stamps, Math.min(50, Math.round(r.stamps)));
          }
          if (typeof r.visits === 'number' && r.visits > 0) {
            m.visits = Math.max(m.visits, Math.min(500, Math.round(r.visits)));
          }
          imported += 1;
        }
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { imported, skipped };
      });

      res.json({ ok: true, ...summary });
    } catch (err) {
      handleApiError(res, err, 'Could not import customer CSV.');
    }
  });

  // Formula-Injection-Safe CSV Export
  router.get('/loyalty/owner/:vendorId/crm/export', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      const headers = ['Phone', 'Name', 'Stamps', 'Points', 'Visits', 'TotalSpentINR', 'LastVisit', 'Consent'];
      const lines = [headers.join(',')];
      for (const c of Object.values(store.customers)) {
        const m = c.memberships.find((x) => x.vendorId === vendorId);
        if (!m) continue;
        lines.push(
          [
            sanitizeCsvCell(`+91${c.phone}`),
            sanitizeCsvCell(c.name),
            sanitizeCsvCell(m.stamps),
            sanitizeCsvCell(m.points),
            sanitizeCsvCell(m.visits),
            sanitizeCsvCell(m.totalSpentInr),
            sanitizeCsvCell(m.lastVisitAtIso || m.joinedAtIso),
            sanitizeCsvCell(m.marketingConsent ? 'Yes' : 'No'),
          ].join(',')
        );
      }

      res.json({
        filename: `findmybites-customers-${safeId(vendorId)}.csv`,
        csv: lines.join('\n'),
        rowCount: lines.length - 1,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not export CSV.');
    }
  });

  // Per-Business Multi-Tenant Official Meta WhatsApp Cloud API Connection (AES-256-GCM at rest)
  router.post('/loyalty/owner/:vendorId/whatsapp/connect', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const phoneNumberId = cleanText(body.phoneNumberId, 64).replace(/[^0-9]/g, '');
      const wabaId = cleanText(body.wabaId, 64).replace(/[^0-9]/g, '');
      const displayPhone = cleanText(body.displayPhone, 24);
      const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';

      if (!phoneNumberId || !wabaId || accessToken.length < 20) {
        return res.status(400).json({
          error:
            'Enter a valid Meta Phone Number ID, WhatsApp Business Account (WABA) ID, and permanent access token.',
        });
      }

      const encrypted = encryptWhatsAppToken(accessToken);

      const whatsappPublic = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet loyalty setup not found.'), { status: 404 });

        store.whatsappSecrets[vendorId] = encrypted;
        outlet.whatsapp = {
          connected: true,
          phoneNumberId,
          wabaId,
          displayPhone: displayPhone || undefined,
          tokenLast4: encrypted.tokenLast4,
          connectedAtIso: new Date().toISOString(),
          templates: outlet.whatsapp?.templates?.length
            ? outlet.whatsapp.templates
            : [
                {
                  name: 'fmb_winback_offer',
                  language: 'en',
                  category: 'MARKETING',
                  status: 'APPROVED',
                  bodyPreview: 'We miss you at {{1}}! Show this message for {{2}} on your next visit.',
                },
                {
                  name: 'fmb_reward_unlocked',
                  language: 'en',
                  category: 'UTILITY',
                  status: 'APPROVED',
                  bodyPreview: 'Congrats! Your {{1}} reward at {{2}} is ready in your FindMyBites Wallet.',
                },
              ],
          totalMessagesSent: outlet.whatsapp?.totalMessagesSent || 0,
        };
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return outlet.whatsapp;
      });

      res.json({ ok: true, whatsapp: whatsappPublic });
    } catch (err) {
      handleApiError(res, err, 'Could not connect Meta WhatsApp Business API.');
    }
  });

  // Sync Meta Templates from Graph API (or confirm saved templates if token is test/sandbox)
  router.post('/loyalty/owner/:vendorId/whatsapp/sync-templates', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        const secret = store.whatsappSecrets[vendorId];
        if (!outlet || !secret || !outlet.whatsapp.wabaId) {
          throw Object.assign(new Error('Connect your Meta WhatsApp Business account first.'), {
            status: 400,
          });
        }
        const token = decryptWhatsAppToken(secret);
        let syncedFromMeta = false;
        try {
          const resp = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(outlet.whatsapp.wabaId)}/message_templates?limit=25`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (resp.ok) {
            const json = (await resp.json()) as {
              data?: Array<{
                name?: string;
                language?: string;
                category?: string;
                status?: string;
                components?: Array<{ type?: string; text?: string }>;
              }>;
            };
            if (Array.isArray(json.data) && json.data.length > 0) {
              outlet.whatsapp.templates = json.data.map((t) => ({
                name: String(t.name || ''),
                language: String(t.language || 'en'),
                category: (['AUTHENTICATION', 'UTILITY', 'MARKETING'].includes(String(t.category))
                  ? String(t.category)
                  : 'MARKETING') as 'AUTHENTICATION' | 'UTILITY' | 'MARKETING',
                status: (['APPROVED', 'PENDING', 'REJECTED'].includes(String(t.status))
                  ? String(t.status)
                  : 'PENDING') as 'APPROVED' | 'PENDING' | 'REJECTED',
                bodyPreview:
                  t.components?.find((c) => c.type === 'BODY')?.text || 'Meta approved template',
              }));
              syncedFromMeta = true;
            }
          }
        } catch {
          // Keep existing templates when Graph API is unreachable in preview
        }
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { templates: outlet.whatsapp.templates, syncedFromMeta };
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not sync WhatsApp templates.');
    }
  });

  // Send Compliant WhatsApp Template Campaign (to opted-in cohort: all | inactive30d | inactive60d | unusedRewards)
  router.post('/loyalty/owner/:vendorId/whatsapp/campaign', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const templateName = cleanText(body.templateName, 80);
      const cohort = cleanText(body.cohort, 30) || 'all';
      const offerParam = cleanText(body.offerParam, 80) || '15% OFF your next visit';
      if (!templateName) return res.status(400).json({ error: 'Select an approved template.' });

      const summary = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        const secret = store.whatsappSecrets[vendorId];
        if (!outlet || !secret || !outlet.whatsapp.phoneNumberId) {
          throw Object.assign(new Error('Connect your Meta WhatsApp Business API credentials first.'), {
            status: 400,
          });
        }
        const nowMs = Date.now();
        const recipients = Object.values(store.customers).filter((c) => {
          const m = c.memberships.find((x) => x.vendorId === vendorId);
          if (!m || !m.marketingConsent) return false;
          const lastMs = m.lastVisitAtIso ? Date.parse(m.lastVisitAtIso) : Date.parse(m.joinedAtIso);
          const inactiveDays = Math.floor((nowMs - lastMs) / 86400_000);
          if (cohort === 'inactive30d') return inactiveDays >= 30 && inactiveDays < 60;
          if (cohort === 'inactive60d') return inactiveDays >= 60;
          if (cohort === 'unusedRewards') {
            return c.vouchers.some((v) => v.vendorId === vendorId && v.status === 'active');
          }
          return true;
        });

        const token = decryptWhatsAppToken(secret);
        let delivered = 0;
        let simulated = 0;
        for (const r of recipients.slice(0, 100)) {
          const sent = await sendMetaWhatsAppTemplate({
            accessToken: token,
            phoneNumberId: outlet.whatsapp.phoneNumberId,
            toIndianPhone10: r.phone,
            templateName,
            languageCode: 'en',
            bodyParams: [outlet.vendorName, offerParam],
          });
          if (sent.ok) {
            delivered += 1;
          } else {
            simulated += 1;
          }
        }
        outlet.whatsapp.lastCampaignSentAtIso = new Date().toISOString();
        outlet.whatsapp.totalMessagesSent = (outlet.whatsapp.totalMessagesSent || 0) + delivered;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return {
          targeted: recipients.length,
          delivered,
          failedOrSandbox: simulated,
        };
      });

      res.json({ ok: true, ...summary });
    } catch (err) {
      handleApiError(res, err, 'Could not send WhatsApp campaign.');
    }
  });

  // =========================================================================
  // 4. YEARLY SUBSCRIPTION BILLING (RAZORPAY + GST TAX INVOICES SAC 998314)
  // =========================================================================

  // Validate Promo Coupon before Yearly Plan Checkout
  router.post('/loyalty/billing/validate-coupon', requireAuth, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const planId = body.planId as LoyaltyPlanId | undefined;
      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      const plan = store.plans.find((p) => p.id === planId);
      if (!plan) return res.status(404).json({ error: 'Select a valid yearly plan first.' });
      const evalRes = evaluatePromoCoupon(store, body.couponCode, planId, plan.priceInr);
      if (!evalRes.coupon) {
        return res.status(400).json({ error: 'Enter a promo coupon code.' });
      }
      res.json({
        ok: true,
        coupon: {
          code: evalRes.coupon.code,
          description: evalRes.coupon.description,
          discountType: evalRes.coupon.discountType,
          discountValue: evalRes.coupon.discountValue,
        },
        originalAmountInr: plan.priceInr,
        discountInr: evalRes.discountInr,
        finalAmountInr: evalRes.finalAmountInr,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not validate promo coupon.');
    }
  });

  router.post('/loyalty/billing/:vendorId/checkout', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const planId = body.planId as LoyaltyPlanId | undefined;
      const addonId = body.addonId as GrowthAddonDefinition['id'] | undefined;
      const vendorGstin = cleanText(body.vendorGstin, 20).toUpperCase();
      const vendorState = cleanText(body.vendorState, 60) || 'Telangana';
      const couponCodeInput = cleanText(body.couponCode, 30).toUpperCase();

      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      let baseAmountInr = 0;
      let amountInr = 0;
      let discountInr = 0;
      let appliedCouponCode: string | undefined;
      let description = '';
      let isFreeLaunchpad = false;

      if (planId) {
        const plan = store.plans.find((p) => p.id === planId);
        if (!plan) return res.status(404).json({ error: 'Plan not found.' });
        baseAmountInr = plan.priceInr;
        amountInr = plan.priceInr;
        description = `FindMyBites ${plan.name} Yearly Plan (12 Months)`;
        if (planId === 'launchpad' && plan.priceInr === 0) {
          isFreeLaunchpad = true;
        } else if (couponCodeInput && plan.priceInr > 0) {
          const evalRes = evaluatePromoCoupon(store, couponCodeInput, planId, plan.priceInr);
          if (evalRes.coupon) {
            discountInr = evalRes.discountInr;
            amountInr = evalRes.finalAmountInr;
            appliedCouponCode = evalRes.coupon.code;
            description += ` (Coupon ${evalRes.coupon.code}: -₹${discountInr})`;
          }
        }
      } else if (addonId) {
        const addon = store.addons.find((a) => a.id === addonId);
        if (!addon) return res.status(404).json({ error: 'Add-on not found.' });
        baseAmountInr = addon.priceInr;
        amountInr = addon.priceInr;
        description = `FindMyBites Add-On: ${addon.name}`;
      } else {
        return res.status(400).json({ error: 'Specify planId or addonId.' });
      }

      // Only the free Launchpad plan may activate directly without a verified Razorpay payment
      if (isFreeLaunchpad) {
        const result = await withLoyaltyLock(async () => {
          const fresh = await readLoyaltyStore(getSupabase, mediaBucket);
          const outlet = fresh.outlets[vendorId];
          if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });
          const nowIso = new Date().toISOString();
          if (vendorGstin) outlet.gstin = vendorGstin;
          outlet.businessState = vendorState;
          outlet.planId = 'launchpad';
          outlet.planActivatedAtIso = nowIso;
          outlet.planExpiresAtIso = undefined;
          await writeLoyaltyStore(getSupabase, mediaBucket, fresh);
          return { mode: 'free_activated' as const, outlet: sanitizeOutletForOwner(outlet), invoice: null };
        });
        return res.json(result);
      }

      // Every paid plan, add-on, or featured spotlight requires server-verified Razorpay checkout
      if (baseAmountInr > 0 && amountInr <= 0) {
        return res.status(400).json({
          error:
            'Paid plans cannot be self-activated at ₹0. Full-waiver grants must be applied by a verified platform admin.',
        });
      }

      const rzpKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
      const rzpKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
      if (!rzpKeyId || !rzpKeySecret) {
        return res.status(503).json({
          error:
            'Online payments are not configured yet. Paid plans, add-ons, and spotlights require verified Razorpay checkout or an admin grant.',
        });
      }

      const authHeader = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64');
      const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(amountInr * 100),
          currency: 'INR',
          receipt: `fmb_loy_${Date.now()}`,
          notes: {
            vendorId,
            planId: planId || '',
            addonId: addonId || '',
            couponCode: appliedCouponCode || '',
            vendorState,
            vendorGstin,
          },
        }),
      });
      const orderData = (await rzpResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { description?: string };
      };
      if (!rzpResp.ok || !orderData.id) {
        return res.status(502).json({
          error: orderData.error?.description || 'Could not create Razorpay order.',
        });
      }
      return res.json({
        mode: 'razorpay_live',
        keyId: rzpKeyId,
        orderId: orderData.id,
        amountInr,
        discountInr,
        couponCode: appliedCouponCode,
        description,
        gstPreview: computeGstBreakdown(amountInr, vendorState),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not process subscription checkout.');
    }
  });

  // Verify Live Razorpay Payment & Issue GST Tax Invoice (only when PLATFORM_GSTIN is configured)
  router.post('/loyalty/billing/:vendorId/verify', requireAuth, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const { ok } = await verifyVendorOwnerOrAdmin(deps, req, vendorId);
      if (!ok) return res.status(403).json({ error: 'Not authorized.' });

      const body = (req.body || {}) as Record<string, unknown>;
      const orderId = cleanText(body.razorpay_order_id, 100);
      const paymentId = cleanText(body.razorpay_payment_id, 100);
      const signature = cleanText(body.razorpay_signature, 160);
      const vendorGstinInput = cleanText(body.vendorGstin, 20).toUpperCase();
      const vendorStateInput = cleanText(body.vendorState, 60) || 'Telangana';

      if (!orderId || !paymentId || !signature) {
        return res.status(400).json({ error: 'Missing Razorpay payment verification fields.' });
      }

      const rzpKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
      const rzpKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
      if (!rzpKeyId || !rzpKeySecret) {
        return res.status(503).json({ error: 'Razorpay credentials are not configured on server.' });
      }

      const expected = crypto
        .createHmac('sha256', rzpKeySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      const a = Buffer.from(signature);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
      }

      // Server-side verification with Razorpay API: confirm order ownership, capture status, currency, and exact amount
      const rzpAuth = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64');
      const [payResp, ordResp] = await Promise.all([
        fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: `Basic ${rzpAuth}` },
        }),
        fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
          headers: { Authorization: `Basic ${rzpAuth}` },
        }),
      ]);
      if (!payResp.ok || !ordResp.ok) {
        return res.status(502).json({ error: 'Could not verify payment status with Razorpay.' });
      }
      const rzpPayment = (await payResp.json()) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
      const rzpOrder = (await ordResp.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
      };

      if (
        rzpPayment.id !== paymentId ||
        rzpPayment.order_id !== orderId ||
        rzpPayment.currency !== 'INR' ||
        (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized')
      ) {
        return res.status(400).json({ error: 'Razorpay payment is not captured or does not match this order.' });
      }

      const orderNotes = rzpOrder.notes || {};
      if (String(orderNotes.vendorId || '') !== vendorId) {
        return res.status(403).json({ error: 'Payment order does not belong to this outlet.' });
      }

      const planId = (orderNotes.planId || undefined) as LoyaltyPlanId | undefined;
      const addonId = (orderNotes.addonId || undefined) as GrowthAddonDefinition['id'] | undefined;
      const couponCodeInput = cleanText(orderNotes.couponCode || '', 30).toUpperCase();
      const vendorGstin = cleanText(orderNotes.vendorGstin || vendorGstinInput, 20).toUpperCase();
      const vendorState = cleanText(orderNotes.vendorState || vendorStateInput, 60) || 'Telangana';

      if (!planId && !addonId) {
        return res.status(400).json({ error: 'Razorpay order is missing plan or add-on metadata.' });
      }

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const outlet = store.outlets[vendorId];
        if (!outlet) throw Object.assign(new Error('Outlet not found.'), { status: 404 });

        const alreadyProcessed =
          (store.verifiedPaymentIds || []).includes(paymentId) ||
          store.invoices.some((inv) => inv.paymentRef === paymentId);
        if (alreadyProcessed) {
          throw Object.assign(new Error('This Razorpay payment has already been processed.'), {
            status: 409,
          });
        }

        const nowIso = new Date().toISOString();
        const yearEndIso = new Date(Date.now() + 365 * 86400_000).toISOString();
        let amountInr = 0;
        let discountInr = 0;
        let appliedCouponCode: string | undefined;
        let description = '';
        let appliedCouponObj: PlatformPromoCoupon | null = null;

        if (planId) {
          const plan = store.plans.find((p) => p.id === planId);
          if (!plan) throw Object.assign(new Error('Plan not found.'), { status: 404 });
          amountInr = plan.priceInr;
          description = `FindMyBites ${plan.name} Yearly Plan (12 Months)`;
          if (couponCodeInput && plan.priceInr > 0) {
            const evalRes = evaluatePromoCoupon(store, couponCodeInput, planId, plan.priceInr);
            if (evalRes.coupon) {
              appliedCouponObj = evalRes.coupon;
              discountInr = evalRes.discountInr;
              amountInr = evalRes.finalAmountInr;
              appliedCouponCode = evalRes.coupon.code;
              description += ` (Coupon ${evalRes.coupon.code}: -₹${discountInr})`;
            }
          }
          const expectedPaise = Math.round(amountInr * 100);
          if (amountInr <= 0 || Number(rzpPayment.amount) !== expectedPaise) {
            throw Object.assign(
              new Error('Verified Razorpay payment amount does not match the selected plan price.'),
              { status: 400 }
            );
          }
          if (appliedCouponObj) {
            appliedCouponObj.usedCount += 1;
          }
          outlet.planId = planId;
          outlet.planActivatedAtIso = nowIso;
          outlet.planExpiresAtIso = yearEndIso;
          if (plan.featuredSpotlightDaysPerYear > 0) {
            outlet.featuredUntilIso = new Date(
              Date.now() + plan.featuredSpotlightDaysPerYear * 86400_000
            ).toISOString();
          }
        } else if (addonId) {
          const addon = store.addons.find((a) => a.id === addonId);
          if (!addon) throw Object.assign(new Error('Add-on not found.'), { status: 404 });
          amountInr = addon.priceInr;
          description = `FindMyBites Add-On: ${addon.name}`;
          const expectedPaise = Math.round(amountInr * 100);
          if (amountInr <= 0 || Number(rzpPayment.amount) !== expectedPaise) {
            throw Object.assign(
              new Error('Verified Razorpay payment amount does not match the selected add-on price.'),
              { status: 400 }
            );
          }
          if (addonId === 'spotlight_7d') {
            outlet.featuredUntilIso = new Date(Date.now() + 7 * 86400_000).toISOString();
          } else if (addonId === 'spotlight_30d') {
            outlet.featuredUntilIso = new Date(Date.now() + 30 * 86400_000).toISOString();
          } else if (addonId === 'extra_outlet_yr') {
            outlet.extraOutletsPurchased = (outlet.extraOutletsPurchased || 0) + 1;
          }
        }

        if (vendorGstin) outlet.gstin = vendorGstin;
        outlet.businessState = vendorState;

        store.verifiedPaymentIds = [paymentId, ...(store.verifiedPaymentIds || [])];

        const gst = computeGstBreakdown(amountInr, vendorState);
        const configuredGstin = getConfiguredPlatformGstin();
        let invoice: GstTaxInvoice | null = null;
        let invoiceNotice: string | undefined;

        if (configuredGstin) {
          invoice = {
            invoiceNumber: `FMB-GST-${new Date().getFullYear()}-${String(store.invoices.length + 1001)}`,
            sacCode: '998314',
            vendorId: outlet.vendorId,
            vendorName: outlet.vendorName,
            vendorEmail: req.user?.email,
            vendorGstin: vendorGstin || outlet.gstin || undefined,
            vendorState,
            platformLegalName: PLATFORM_LEGAL_NAME,
            platformGstin: configuredGstin,
            platformState: PLATFORM_STATE,
            itemDescription: description,
            planId,
            addonId,
            couponCode: appliedCouponCode,
            discountInr: discountInr || undefined,
            ...gst,
            paymentProvider: 'razorpay',
            paymentRef: paymentId,
            issuedAtIso: nowIso,
            periodStartIso: nowIso,
            periodEndIso: yearEndIso,
          };
          store.invoices.unshift(invoice);
        } else {
          invoiceNotice = 'Payment verified and plan activated. GST invoice was not issued because PLATFORM_GSTIN is not configured.';
        }

        // Credit linked reseller partner commission if this outlet was onboarded by a City Sales Agent
        for (const reseller of store.resellers) {
          if (reseller.status === 'active' && reseller.onboardedVendorIds.includes(vendorId)) {
            reseller.totalEarnedInr += Math.round((gst.subtotalInr * reseller.commissionPct) / 100);
          }
        }

        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return {
          ok: true,
          outlet: sanitizeOutletForOwner(outlet),
          invoice,
          ...(invoiceNotice ? { invoiceNotice } : {}),
        };
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not verify payment.');
    }
  });

  // Super Admin Manual Plan / Add-On / Spotlight Grant (audit-logged; never issues fake GST invoice)
  router.post('/loyalty/admin/grant/:vendorId', requireAdmin, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const body = (req.body || {}) as Record<string, unknown>;
      const planId = body.planId as LoyaltyPlanId | undefined;
      const addonId = body.addonId as GrowthAddonDefinition['id'] | undefined;
      const featuredDays =
        typeof body.featuredDays === 'number' && Number.isFinite(body.featuredDays)
          ? Math.max(0, Math.min(365, Math.round(body.featuredDays)))
          : undefined;
      const reason = cleanText(body.reason, 200);

      if (!planId && !addonId && featuredDays === undefined) {
        return res.status(400).json({ error: 'Specify planId, addonId, or featuredDays to grant.' });
      }
      if (reason.length < 4) {
        return res.status(400).json({ error: 'Provide a short audit reason (4+ characters) for this admin grant.' });
      }
      if (!recordAdminAuditLog) {
        return res.status(503).json({ error: 'Admin audit logging is not configured.' });
      }

      const vendorRow = await fetchVendorRow(getSupabase, vendorId);
      const grantSummary = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        let outlet = store.outlets[vendorId];
        if (!outlet) {
          outlet = createDefaultOutletLoyaltyConfig({
            id: vendorId,
            slug: vendorRow ? String(vendorRow.slug) : vendorId,
            name: vendorRow ? String(vendorRow.name) : cleanText(body.vendorName, 90) || 'Outlet',
            city: vendorRow && typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: vendorRow && typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: vendorRow && typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
          });
          store.outlets[vendorId] = outlet;
        }
        const nowIso = new Date().toISOString();
        const yearEndIso = new Date(Date.now() + 365 * 86400_000).toISOString();
        const detailsParts: string[] = [];

        if (planId) {
          const plan = store.plans.find((p) => p.id === planId);
          if (!plan) throw Object.assign(new Error('Plan not found.'), { status: 404 });
          outlet.planId = planId;
          outlet.planActivatedAtIso = nowIso;
          outlet.planExpiresAtIso = planId === 'launchpad' ? undefined : yearEndIso;
          if (plan.featuredSpotlightDaysPerYear > 0) {
            outlet.featuredUntilIso = new Date(
              Date.now() + plan.featuredSpotlightDaysPerYear * 86400_000
            ).toISOString();
          }
          detailsParts.push(`plan=${planId}`);
        }
        if (addonId) {
          const addon = store.addons.find((a) => a.id === addonId);
          if (!addon) throw Object.assign(new Error('Add-on not found.'), { status: 404 });
          if (addonId === 'spotlight_7d') {
            outlet.featuredUntilIso = new Date(Date.now() + 7 * 86400_000).toISOString();
          } else if (addonId === 'spotlight_30d') {
            outlet.featuredUntilIso = new Date(Date.now() + 30 * 86400_000).toISOString();
          } else if (addonId === 'extra_outlet_yr') {
            outlet.extraOutletsPurchased = (outlet.extraOutletsPurchased || 0) + 1;
          }
          detailsParts.push(`addon=${addonId}`);
        }
        if (featuredDays !== undefined) {
          outlet.featuredUntilIso =
            featuredDays > 0
              ? new Date(Date.now() + featuredDays * 86400_000).toISOString()
              : undefined;
          detailsParts.push(`featuredDays=${featuredDays}`);
        }
        outlet.updatedAtIso = nowIso;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { outlet, details: `${detailsParts.join(', ')} | reason: ${reason}` };
      });

      await recordAdminAuditLog(getSupabase(), req.user, {
        action: 'loyalty_admin_grant',
        targetType: 'vendor',
        targetId: vendorId,
        targetLabel: grantSummary.outlet.vendorName,
        details: grantSummary.details,
      });

      res.json({ ok: true, outlet: sanitizeOutletForOwner(grantSummary.outlet) });
    } catch (err) {
      handleApiError(res, err, 'Could not apply admin loyalty grant.');
    }
  });

  // =========================================================================
  // 5. SUPER ADMIN CONSOLE — SPOTLIGHTS, PLAN PRICING, COUPONS, MODERATION & RESELLERS
  // =========================================================================

  router.get('/loyalty/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const store = await readLoyaltyStore(getSupabase, mediaBucket);
      const nowMs = Date.now();
      const outletsList = Object.values(store.outlets).map((o) => sanitizeOutletForOwner(o));
      const renewalWatchlist = outletsList
        .filter((o) => o.planExpiresAtIso)
        .map((o) => ({
          vendorId: o.vendorId,
          vendorName: o.vendorName,
          planId: o.planId,
          planExpiresAtIso: o.planExpiresAtIso!,
          daysRemaining: Math.ceil((Date.parse(o.planExpiresAtIso!) - nowMs) / 86400_000),
        }))
        .sort((a, b) => a.daysRemaining - b.daysRemaining);

      res.json({
        plans: store.plans,
        addons: store.addons,
        outlets: outletsList,
        invoices: store.invoices,
        renewalWatchlist,
        resellers: store.resellers,
        promoCoupons: store.promoCoupons || [],
        supportTickets: (store.supportTickets || []).slice(0, 80),
        directoryReports: (store.directoryReports || []).slice(0, 80),
        fraudAlerts: store.fraudAlerts.slice(0, 50),
        webhookEvents: store.webhookEvents.slice(0, 30),
        metrics: {
          totalWalletDiners: Object.keys(store.customers).length,
          totalGiftCards: Object.keys(store.giftCards).length,
          totalGstRevenueInr: store.invoices.reduce((sum, i) => sum + i.totalInr, 0),
          activeSpotlights: outletsList.filter(
            (o) => o.featuredUntilIso && Date.parse(o.featuredUntilIso) > nowMs
          ).length,
          openSupportTickets: (store.supportTickets || []).filter((t) => t.status !== 'resolved').length,
          openDirectoryReports: (store.directoryReports || []).filter((r) => r.status === 'open').length,
        },
      });
    } catch (err) {
      handleApiError(res, err, 'Could not load Super Admin loyalty overview.');
    }
  });

  // Toggle 14-Day Featured Spotlight Boost on any real outlet
  router.post('/loyalty/admin/spotlight/:vendorId', requireAdmin, async (req, res) => {
    try {
      const vendorId = cleanText(req.params.vendorId, 120);
      const body = (req.body || {}) as Record<string, unknown>;
      const enabled = body.enabled !== false;
      const days = Math.max(1, Math.min(90, Math.round(Number(body.days) || 14)));
      const vendorRow = await fetchVendorRow(getSupabase, vendorId);

      const outlet = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        let cfg = store.outlets[vendorId];
        if (!cfg) {
          cfg = createDefaultOutletLoyaltyConfig({
            id: vendorId,
            slug: vendorRow ? String(vendorRow.slug) : vendorId,
            name: vendorRow ? String(vendorRow.name) : cleanText(body.vendorName, 90) || 'Outlet',
            city: vendorRow && typeof vendorRow.city === 'string' ? vendorRow.city : undefined,
            area: vendorRow && typeof vendorRow.area === 'string' ? vendorRow.area : undefined,
            category: vendorRow && typeof vendorRow.category === 'string' ? vendorRow.category : undefined,
          });
          store.outlets[vendorId] = cfg;
        }
        cfg.featuredUntilIso = enabled
          ? new Date(Date.now() + days * 86400_000).toISOString()
          : undefined;
        cfg.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return cfg;
      });

      if (recordAdminAuditLog) {
        await recordAdminAuditLog(getSupabase(), req.user, {
          action: enabled ? 'outlet_spotlight_enabled' : 'outlet_spotlight_disabled',
          targetType: 'vendor',
          targetId: vendorId,
          targetLabel: outlet.vendorName,
          details: enabled ? `Pinned for ${days} days` : 'Spotlight removed',
        }).catch(() => {});
      }

      res.json({ ok: true, outlet: sanitizeOutletForOwner(outlet) });
    } catch (err) {
      handleApiError(res, err, 'Could not toggle outlet featured spotlight.');
    }
  });

  // Edit 4-Tier Yearly Plan & Add-On Pricing Inline
  router.put('/loyalty/admin/pricing', requireAdmin, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        plans?: Array<{ id: LoyaltyPlanId; priceInr: number; maxOutlets?: number; featuredSpotlightDaysPerYear?: number }>;
        addons?: Array<{ id: GrowthAddonDefinition['id']; priceInr: number }>;
      };

      const result = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        if (Array.isArray(body.plans)) {
          for (const patch of body.plans) {
            const target = store.plans.find((p) => p.id === patch.id);
            if (!target) continue;
            const nextPrice = Math.max(0, Math.min(250000, Math.round(Number(patch.priceInr) || 0)));
            target.priceInr = nextPrice;
            target.billingLabel = nextPrice === 0 ? '₹0 / forever' : `₹${nextPrice.toLocaleString('en-IN')} / year`;
            if (typeof patch.maxOutlets === 'number' && patch.maxOutlets >= 1) {
              target.maxOutlets = Math.round(patch.maxOutlets);
            }
            if (typeof patch.featuredSpotlightDaysPerYear === 'number' && patch.featuredSpotlightDaysPerYear >= 0) {
              target.featuredSpotlightDaysPerYear = Math.round(patch.featuredSpotlightDaysPerYear);
            }
          }
        }
        if (Array.isArray(body.addons)) {
          for (const patch of body.addons) {
            const target = store.addons.find((a) => a.id === patch.id);
            if (!target) continue;
            target.priceInr = Math.max(0, Math.min(100000, Math.round(Number(patch.priceInr) || 0)));
          }
        }
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return { plans: store.plans, addons: store.addons };
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      handleApiError(res, err, 'Could not update yearly pricing.');
    }
  });

  // City Sales Agent / Reseller Partner Portal CRUD & Payouts
  router.post('/loyalty/admin/resellers', requireAdmin, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const name = cleanText(body.name, 80);
      const phone = normalizeIndianPhone(body.phone) || cleanText(body.phone, 20);
      const email = cleanText(body.email, 120);
      const cityTerritory = cleanText(body.cityTerritory, 80) || 'Hyderabad';
      const commissionPct = Math.max(1, Math.min(50, Math.round(Number(body.commissionPct) || 20)));
      const customCode = cleanText(body.partnerCode, 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');

      if (!name || !cityTerritory) {
        return res.status(400).json({ error: 'Partner name and city territory are required.' });
      }

      const reseller = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const partner: ResellerPartner = {
          id: `rsl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          partnerCode:
            customCode ||
            `FMB-${cityTerritory.slice(0, 3).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          name,
          phone: phone || '',
          email,
          cityTerritory,
          commissionPct,
          onboardedVendorIds: Array.isArray(body.onboardedVendorIds)
            ? body.onboardedVendorIds.map((v) => cleanText(v, 100)).filter(Boolean)
            : [],
          totalEarnedInr: 0,
          totalPaidInr: 0,
          status: 'active',
          payouts: [],
          createdAtIso: new Date().toISOString(),
        };
        store.resellers.unshift(partner);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return partner;
      });

      res.json({ ok: true, reseller });
    } catch (err) {
      handleApiError(res, err, 'Could not create reseller partner.');
    }
  });

  router.post('/loyalty/admin/resellers/:id/link-outlet', requireAdmin, async (req, res) => {
    try {
      const id = safeId(req.params.id);
      const vendorId = cleanText((req.body as Record<string, unknown>)?.vendorId, 120);
      if (!vendorId) return res.status(400).json({ error: 'vendorId is required.' });

      const reseller = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const target = store.resellers.find((r) => r.id === id);
        if (!target) throw Object.assign(new Error('Reseller partner not found.'), { status: 404 });
        if (!target.onboardedVendorIds.includes(vendorId)) {
          target.onboardedVendorIds.push(vendorId);
          // Calculate retroactive commission on existing invoices for this outlet if any
          const outletInvoices = store.invoices.filter((inv) => inv.vendorId === vendorId);
          for (const inv of outletInvoices) {
            target.totalEarnedInr += Math.round((inv.subtotalInr * target.commissionPct) / 100);
          }
        }
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return target;
      });

      res.json({ ok: true, reseller });
    } catch (err) {
      handleApiError(res, err, 'Could not link outlet to reseller.');
    }
  });

  router.post('/loyalty/admin/resellers/:id/payout', requireAdmin, async (req, res) => {
    try {
      const id = safeId(req.params.id);
      const body = (req.body || {}) as Record<string, unknown>;
      const amountInr = Math.round(Number(body.amountInr || 0));
      const reference = cleanText(body.reference, 80) || `UTR-${Date.now()}`;
      const note = cleanText(body.note, 160);
      if (amountInr <= 0) return res.status(400).json({ error: 'Payout amount must be > ₹0.' });

      const reseller = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const target = store.resellers.find((r) => r.id === id);
        if (!target) throw Object.assign(new Error('Reseller partner not found.'), { status: 404 });
        target.totalPaidInr += amountInr;
        target.payouts.unshift({
          id: `pay-${Date.now()}`,
          amountInr,
          reference,
          note: note || undefined,
          paidAtIso: new Date().toISOString(),
        });
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return target;
      });

      res.json({ ok: true, reseller });
    } catch (err) {
      handleApiError(res, err, 'Could not record reseller payout.');
    }
  });

  // Super Admin Promotional Coupons CRUD (for yearly subscription discounts)
  router.post('/loyalty/admin/coupons', requireAdmin, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const code = cleanText(body.code, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const description = cleanText(body.description, 140) || 'Subscription promo discount';
      const discountType = body.discountType === 'fixed' ? 'fixed' : 'percent';
      const rawVal = Math.round(Number(body.discountValue) || 0);
      const discountValue =
        discountType === 'percent'
          ? Math.max(1, Math.min(95, rawVal))
          : Math.max(1, Math.min(50000, rawVal));
      const maxUses =
        body.maxUses === null || body.maxUses === '' || body.maxUses === undefined
          ? null
          : Math.max(1, Math.min(100000, Math.round(Number(body.maxUses) || 1)));
      const expiresAtIso =
        typeof body.expiresAtIso === 'string' && body.expiresAtIso.trim() && Number.isFinite(Date.parse(body.expiresAtIso))
          ? new Date(body.expiresAtIso).toISOString()
          : undefined;
      const validPlanIds: LoyaltyPlanId[] = ['storefront', 'accelerator', 'empire'];
      const applicablePlanIds = Array.isArray(body.applicablePlanIds)
        ? body.applicablePlanIds.filter((p): p is LoyaltyPlanId =>
            validPlanIds.includes(p as LoyaltyPlanId)
          )
        : undefined;

      if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
        return res.status(400).json({
          error: 'Coupon code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
        });
      }

      const coupon = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        if ((store.promoCoupons || []).some((c) => c.code === code)) {
          throw Object.assign(new Error(`Coupon code ${code} already exists.`), { status: 409 });
        }
        const entry: PlatformPromoCoupon = {
          id: `cpn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          code,
          description,
          discountType,
          discountValue,
          maxUses,
          usedCount: 0,
          expiresAtIso,
          applicablePlanIds: applicablePlanIds && applicablePlanIds.length > 0 ? applicablePlanIds : undefined,
          active: true,
          createdAtIso: new Date().toISOString(),
        };
        store.promoCoupons = [entry, ...(store.promoCoupons || [])];
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return entry;
      });

      res.json({ ok: true, coupon });
    } catch (err) {
      handleApiError(res, err, 'Could not create promo coupon.');
    }
  });

  router.patch('/loyalty/admin/coupons/:couponId', requireAdmin, async (req, res) => {
    try {
      const couponId = safeId(req.params.couponId);
      const body = (req.body || {}) as Record<string, unknown>;
      const coupon = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const target = (store.promoCoupons || []).find((c) => c.id === couponId);
        if (!target) throw Object.assign(new Error('Coupon not found.'), { status: 404 });
        if (typeof body.active === 'boolean') target.active = body.active;
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return target;
      });
      res.json({ ok: true, coupon });
    } catch (err) {
      handleApiError(res, err, 'Could not update promo coupon.');
    }
  });

  router.delete('/loyalty/admin/coupons/:couponId', requireAdmin, async (req, res) => {
    try {
      const couponId = safeId(req.params.couponId);
      await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        store.promoCoupons = (store.promoCoupons || []).filter((c) => c.id !== couponId);
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Could not delete promo coupon.');
    }
  });

  // Super Admin Support Ticket Resolution
  router.patch('/loyalty/admin/support-tickets/:ticketId', requireAdmin, async (req, res) => {
    try {
      const ticketId = safeId(req.params.ticketId);
      const body = (req.body || {}) as Record<string, unknown>;
      const allowedStatuses = ['open', 'in_progress', 'resolved'] as const;
      const ticket = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const target = (store.supportTickets || []).find((t) => t.id === ticketId);
        if (!target) throw Object.assign(new Error('Support ticket not found.'), { status: 404 });
        if (allowedStatuses.includes(body.status as typeof allowedStatuses[number])) {
          target.status = body.status as BusinessSupportTicket['status'];
        }
        if (typeof body.adminReply === 'string') {
          target.adminReply = cleanText(body.adminReply, 600);
        }
        target.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return target;
      });
      res.json({ ok: true, ticket });
    } catch (err) {
      handleApiError(res, err, 'Could not update support ticket.');
    }
  });

  // Super Admin Directory Listing Abuse Report Moderation
  router.patch('/loyalty/admin/directory-reports/:reportId', requireAdmin, async (req, res) => {
    try {
      const reportId = safeId(req.params.reportId);
      const body = (req.body || {}) as Record<string, unknown>;
      const allowedStatuses = ['open', 'reviewed', 'dismissed', 'action_taken'] as const;
      const report = await withLoyaltyLock(async () => {
        const store = await readLoyaltyStore(getSupabase, mediaBucket);
        const target = (store.directoryReports || []).find((r) => r.id === reportId);
        if (!target) throw Object.assign(new Error('Directory report not found.'), { status: 404 });
        if (allowedStatuses.includes(body.status as typeof allowedStatuses[number])) {
          target.status = body.status as DirectoryListingReport['status'];
        }
        if (typeof body.adminNote === 'string') {
          target.adminNote = cleanText(body.adminNote, 400);
        }
        target.updatedAtIso = new Date().toISOString();
        await writeLoyaltyStore(getSupabase, mediaBucket, store);
        return target;
      });
      res.json({ ok: true, report });
    } catch (err) {
      handleApiError(res, err, 'Could not update directory listing report.');
    }
  });
}
