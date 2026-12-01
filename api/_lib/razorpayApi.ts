import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { verifyMysteryBoxOrderFromRazorpayWebhook } from './mysteryBoxApi.ts';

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

export interface RazorpayMicroRouterLike {
  get: (path: string, ...handlers: MicroHandler[]) => void;
  post: (path: string, ...handlers: MicroHandler[]) => void;
}

export interface RazorpayDeps {
  getSupabase: () => SupabaseClient;
  requireAuth: MicroHandler;
  isRootAdmin: (user?: DecodedUser) => boolean;
  mediaBucket: string;
  adminEmail: string;
  handleApiError: (res: MicroRes, err: unknown, fallback: string) => unknown;
}

export type RazorpayBillingCycle = 'monthly' | 'annual';
export type RazorpayOrderSource = 'storefront' | 'box_and_bite';

export interface RazorpaySubscriptionRecord {
  subscriptionId: string;
  planId: string;
  shortUrl?: string;
  vendorId: string;
  vendorName: string;
  ownerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingCycle: RazorpayBillingCycle;
  amountInr: number;
  status: string;
  mode: 'test' | 'live';
  razorpayPaymentId?: string;
  nextChargeAt?: string;
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

export interface RazorpayPgOrderRecord {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  source: RazorpayOrderSource;
  vendorId?: string;
  vendorName?: string;
  bookingId?: string;
  orderRef?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amountInr: number;
  status: string;
  mode: 'test' | 'live';
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

interface RazorpayPlanCache {
  test?: Partial<Record<RazorpayBillingCycle, string>>;
  live?: Partial<Record<RazorpayBillingCycle, string>>;
}

interface RazorpaySubApiResponse {
  id?: string;
  plan_id?: string;
  status?: string;
  short_url?: string;
  charge_at?: number;
  current_end?: number;
  notes?: Record<string, string>;
}

interface RazorpayOrderApiResponse {
  id?: string;
  amount?: number;
  amount_paid?: number;
  currency?: string;
  receipt?: string;
  status?: string;
  notes?: Record<string, string>;
}

interface RazorpayPaymentApiResponse {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  captured?: boolean;
}

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const SUBSCRIPTIONS_OBJECT = 'subscriptions/razorpay-subscriptions.json';
const PLANS_OBJECT = 'subscriptions/razorpay-plans.json';
const PG_ORDERS_OBJECT = 'payments/razorpay-orders.json';

// Server-authoritative Business Plan pricing in INR (matches SAAS_PLANS in src/data/vendors.ts)
export const BUSINESS_PLAN_PRICING_INR: Record<RazorpayBillingCycle, number> = {
  monthly: 499,
  annual: 4990,
};

// Razorpay subscription statuses that grant active Business Plan access
const ENTITLED_SUB_STATUSES = new Set(['authenticated', 'active']);

// Razorpay subscription statuses that terminate recurring auto-pay
const TERMINATED_SUB_STATUSES = new Set(['cancelled', 'completed', 'expired', 'halted']);

// Owned store brand patterns eligible for FindMyBites' Razorpay Payment Gateway
const OWNED_STORE_BRAND_PATTERNS = [
  'govada',
  'partypop',
  'party-pop',
  'party pop',
  'box-and-bite',
  'boxandbite',
  'box & bite',
  'boxbite',
  'findmybites',
  'find my bites',
];

export function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || keySecret).trim();
  const mode: 'test' | 'live' = keyId.startsWith('rzp_live_') ? 'live' : 'test';

  return {
    keyId,
    keySecret,
    webhookSecret,
    mode,
    configured: Boolean(keyId && keySecret),
  };
}

export function sanitizeId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
}

export function sanitizePhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return '';
}

export function sanitizeEmail(raw: unknown): string {
  const email = String(raw || '').trim().toLowerCase().slice(0, 120);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

export async function razorpayRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    throw Object.assign(
      new Error(
        'Razorpay is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets.'
      ),
      { status: 503 }
    );
  }

  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
  const resp = await fetch(`${RAZORPAY_API_BASE}${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: { description: text } };
    }
  }

  if (!resp.ok) {
    const errObj = (parsed.error && typeof parsed.error === 'object'
      ? parsed.error
      : {}) as Record<string, unknown>;
    const rzpMsg =
      typeof errObj.description === 'string' && errObj.description.trim()
        ? errObj.description.trim()
        : typeof errObj.reason === 'string' && errObj.reason.trim()
          ? errObj.reason.trim()
          : `Razorpay API error (${resp.status})`;
    const rzpCode =
      typeof errObj.code === 'string' && errObj.code.trim() ? ` [${errObj.code.trim()}]` : '';
    throw Object.assign(new Error(`${rzpMsg}${rzpCode}`), {
      status: resp.status >= 400 && resp.status < 500 ? 400 : 502,
    });
  }

  return parsed as T;
}

export function verifyRazorpayHmac(payload: string, signature: string, secret: string): boolean {
  if (!payload || !signature || !secret) return false;
  const cleanSig = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanSig)) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  const providedBuf = Buffer.from(cleanSig, 'hex');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function readJsonArray<T>(
  supabase: SupabaseClient,
  bucket: string,
  objectPath: string
): Promise<T[]> {
  try {
    const { data, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error || !data) return [];
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeJsonObject(
  supabase: SupabaseClient,
  bucket: string,
  objectPath: string,
  value: unknown
): Promise<void> {
  const payload = Buffer.from(JSON.stringify(value, null, 2), 'utf8');
  const { error } = await supabase.storage.from(bucket).upload(objectPath, payload, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(`Failed to persist Razorpay records: ${error.message}`);
  }
}

async function upsertSubscriptionRecord(
  supabase: SupabaseClient,
  bucket: string,
  record: RazorpaySubscriptionRecord
): Promise<void> {
  const existing = await readJsonArray<RazorpaySubscriptionRecord>(
    supabase,
    bucket,
    SUBSCRIPTIONS_OBJECT
  );
  const idx = existing.findIndex((r) => r.subscriptionId === record.subscriptionId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  await writeJsonObject(supabase, bucket, SUBSCRIPTIONS_OBJECT, existing.slice(0, 2000));
}

async function upsertPgOrderRecord(
  supabase: SupabaseClient,
  bucket: string,
  record: RazorpayPgOrderRecord
): Promise<void> {
  const existing = await readJsonArray<RazorpayPgOrderRecord>(supabase, bucket, PG_ORDERS_OBJECT);
  const idx = existing.findIndex(
    (r) => r.orderId === record.orderId || r.razorpayOrderId === record.razorpayOrderId
  );
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  await writeJsonObject(supabase, bucket, PG_ORDERS_OBJECT, existing.slice(0, 3000));
}

async function ensureRazorpayPlanId(
  supabase: SupabaseClient,
  bucket: string,
  cycle: RazorpayBillingCycle,
  mode: 'test' | 'live'
): Promise<string> {
  const envOverride =
    cycle === 'annual'
      ? (process.env.RAZORPAY_PLAN_ANNUAL_ID || '').trim()
      : (process.env.RAZORPAY_PLAN_MONTHLY_ID || '').trim();
  if (envOverride) return envOverride;

  let cache: RazorpayPlanCache = {};
  try {
    const { data, error } = await supabase.storage.from(bucket).download(PLANS_OBJECT);
    if (!error && data) {
      const parsed = JSON.parse(await data.text()) as RazorpayPlanCache;
      if (parsed && typeof parsed === 'object') {
        cache = parsed;
      }
    }
  } catch {
    cache = {};
  }

  const cachedId = cache[mode]?.[cycle];
  if (cachedId) {
    // Verify the cached plan still exists under the active Razorpay key
    try {
      await razorpayRequest(`/plans/${encodeURIComponent(cachedId)}`, { method: 'GET' });
      return cachedId;
    } catch {
      // Fall through to create a fresh plan for the current account/mode
    }
  }

  const amountInr = BUSINESS_PLAN_PRICING_INR[cycle];
  const created = await razorpayRequest<{ id?: string }>('/plans', {
    method: 'POST',
    body: {
      period: cycle === 'annual' ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name:
          cycle === 'annual'
            ? 'FindMyBites Business Plan (Yearly)'
            : 'FindMyBites Business Plan (Monthly)',
        amount: amountInr * 100,
        currency: 'INR',
        description:
          cycle === 'annual'
            ? 'FindMyBites Business Plan — Annual recurring subscription (2 months free)'
            : 'FindMyBites Business Plan — Monthly recurring auto-pay subscription',
      },
      notes: {
        platform: 'FindMyBites',
        billingCycle: cycle,
      },
    },
  });

  const planId = String(created.id || '').trim();
  if (!planId) {
    throw new Error('Razorpay did not return a plan ID. Ensure Razorpay Subscriptions is enabled.');
  }

  cache[mode] = {
    ...(cache[mode] || {}),
    [cycle]: planId,
  };
  await writeJsonObject(supabase, bucket, PLANS_OBJECT, cache);
  return planId;
}

async function syncVendorPlanFromSubscription(
  supabase: SupabaseClient,
  record: RazorpaySubscriptionRecord
): Promise<void> {
  const normalizedStatus = String(record.status || '').toLowerCase();
  if (ENTITLED_SUB_STATUSES.has(normalizedStatus)) {
    const { error } = await supabase
      .from('vendors')
      .update({
        plan_tier: 'business',
        monthly_auto_pay: record.billingCycle === 'monthly',
        updated_at: new Date().toISOString(),
      })
      .eq('id', record.vendorId);
    if (error) {
      throw new Error(`Failed to activate vendor Business Plan: ${error.message}`);
    }
  } else if (TERMINATED_SUB_STATUSES.has(normalizedStatus)) {
    const { error } = await supabase
      .from('vendors')
      .update({
        monthly_auto_pay: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', record.vendorId);
    if (error) {
      throw new Error(`Failed to update vendor auto-pay flag: ${error.message}`);
    }
  }
}

let cachedAdminUids: { uids: Set<string>; expiresAt: number } | null = null;

async function getPlatformOwnerUids(
  supabase: SupabaseClient,
  adminEmail: string
): Promise<Set<string>> {
  const now = Date.now();
  if (cachedAdminUids && now < cachedAdminUids.expiresAt) {
    return cachedAdminUids.uids;
  }
  const uids = new Set<string>();
  try {
    const { data } = await supabase.from('users').select('uid').ilike('email', adminEmail);
    if (Array.isArray(data)) {
      for (const row of data) {
        if (row && typeof row.uid === 'string' && row.uid.trim()) {
          uids.add(row.uid.trim());
        }
      }
    }
  } catch {
    // ignore lookup errors; brand-name matching still applies
  }
  cachedAdminUids = { uids, expiresAt: now + 5 * 60 * 1000 };
  return uids;
}

function matchesOwnedBrandText(text: unknown): boolean {
  if (typeof text !== 'string' || !text.trim()) return false;
  const lower = text.toLowerCase();
  return OWNED_STORE_BRAND_PATTERNS.some((pat) => lower.includes(pat));
}

async function checkVendorRazorpayEligibility(
  supabase: SupabaseClient,
  vendorId: string,
  adminEmail: string
): Promise<{ eligible: boolean; vendorName: string }> {
  if (matchesOwnedBrandText(vendorId)) {
    return { eligible: true, vendorName: vendorId };
  }

  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, owner_id, name, slug, custom_links')
    .eq('id', vendorId)
    .maybeSingle();

  if (!vendor) {
    return { eligible: false, vendorName: '' };
  }

  const vendorName = String(vendor.name || 'Storefront');
  const rawLinks = Array.isArray(vendor.custom_links) ? vendor.custom_links : [];
  for (const item of rawLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_ordering_config__'
    ) {
      const cfg = (item as Record<string, unknown>).config as
        | { razorpayEnabled?: boolean; cashfreeEnabled?: boolean }
        | undefined;
      if (cfg?.razorpayEnabled === true || cfg?.cashfreeEnabled === true) {
        return { eligible: true, vendorName };
      }
    }
  }

  if (matchesOwnedBrandText(vendor.name) || matchesOwnedBrandText(vendor.slug)) {
    return { eligible: true, vendorName };
  }

  if (typeof vendor.owner_id === 'string' && vendor.owner_id.trim()) {
    const ownerUids = await getPlatformOwnerUids(supabase, adminEmail);
    if (ownerUids.has(vendor.owner_id.trim())) {
      return { eligible: true, vendorName };
    }
  }

  return { eligible: false, vendorName };
}

async function syncBookingPaidStatus(
  supabase: SupabaseClient,
  record: RazorpayPgOrderRecord
): Promise<void> {
  if (!record.bookingId) return;
  try {
    let query = supabase
      .from('bookings')
      .select('id, vendor_id, status, notes')
      .eq('id', record.bookingId);
    if (record.vendorId) {
      query = query.eq('vendor_id', record.vendorId);
    }
    const { data: booking } = await query.maybeSingle();

    if (!booking) return;
    const prevNotes = typeof booking.notes === 'string' ? booking.notes : '';
    const refTag = record.razorpayPaymentId || record.razorpayOrderId;
    const paidMarker = `Razorpay PAID (${refTag})`;
    const nextNotes = prevNotes.includes('Razorpay PAID')
      ? prevNotes
      : `${prevNotes ? `${prevNotes} | ` : ''}${paidMarker}`;

    let updateQuery = supabase
      .from('bookings')
      .update({
        status: 'Accepted',
        notes: nextNotes,
      })
      .eq('id', record.bookingId);
    if (record.vendorId) {
      updateQuery = updateQuery.eq('vendor_id', record.vendorId);
    }
    await updateQuery;
  } catch (err) {
    console.warn('[Razorpay Booking Sync Note]:', err instanceof Error ? err.message : err);
  }
}

export function registerRazorpayRoutes(router: RazorpayMicroRouterLike, deps: RazorpayDeps): void {
  const { getSupabase, requireAuth, isRootAdmin, mediaBucket, adminEmail, handleApiError } = deps;

  // =========================================================================
  // 1. PUBLIC CAPABILITY & PRICING CONFIG (never returns keySecret)
  // =========================================================================
  router.get('/subscriptions/razorpay/config', async (_req, res) => {
    const creds = getRazorpayCredentials();
    res.json({
      configured: creds.configured,
      mode: creds.mode,
      keyId: creds.configured ? creds.keyId : null,
      currency: 'INR',
      plans: {
        monthlyInr: BUSINESS_PLAN_PRICING_INR.monthly,
        annualInr: BUSINESS_PLAN_PRICING_INR.annual,
      },
    });
  });

  // =========================================================================
  // 2. VENDOR SUBSCRIPTION STATUS
  // =========================================================================
  router.get('/subscriptions/razorpay/vendor/:vendorId', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId(req.params.vendorId);
      if (!vendorId) {
        return res.status(400).json({ error: 'Invalid vendor ID.' });
      }

      const { data: vendor, error: vErr } = await supabase
        .from('vendors')
        .select('id, owner_id, name, plan_tier, monthly_auto_pay')
        .eq('id', vendorId)
        .maybeSingle();

      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (!admin && vendor.owner_id !== user.uid) {
        return res.status(403).json({ error: 'Not authorized to view billing for this storefront.' });
      }

      const records = await readJsonArray<RazorpaySubscriptionRecord>(
        supabase,
        mediaBucket,
        SUBSCRIPTIONS_OBJECT
      );
      const latest = records.find((r) => r.vendorId === vendorId) || null;
      const creds = getRazorpayCredentials();

      res.json({
        configured: creds.configured,
        mode: creds.mode,
        keyId: creds.configured ? creds.keyId : null,
        vendorPlanTier: vendor.plan_tier,
        monthlyAutoPay: Boolean(vendor.monthly_auto_pay),
        subscription: latest,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to fetch Razorpay subscription details.');
    }
  });

  // =========================================================================
  // 3. CREATE RAZORPAY SUBSCRIPTION (Monthly Auto-Pay or Yearly)
  // =========================================================================
  router.post('/subscriptions/razorpay/create', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const creds = getRazorpayCredentials();

      if (!creds.configured) {
        return res.status(503).json({
          error:
            'Razorpay is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets.',
          needsSetup: true,
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(body.vendorId);
      const billingCycle: RazorpayBillingCycle =
        body.billingCycle === 'annual' ? 'annual' : 'monthly';

      if (!vendorId) {
        return res.status(400).json({ error: 'Valid vendorId is required.' });
      }

      const { data: vendor, error: vErr } = await supabase
        .from('vendors')
        .select('id, owner_id, name, whatsapp_number')
        .eq('id', vendorId)
        .maybeSingle();

      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (!admin && vendor.owner_id !== user.uid) {
        return res
          .status(403)
          .json({ error: 'You do not have permission to manage billing for this storefront.' });
      }

      const customerName = String(body.customerName || user.name || vendor.name || 'FindMyBites Vendor')
        .trim()
        .slice(0, 80);
      const customerEmail = sanitizeEmail(body.customerEmail || user.email);
      const customerPhone = sanitizePhone(body.customerPhone || vendor.whatsapp_number);

      if (!customerEmail) {
        return res
          .status(400)
          .json({ error: 'Please provide a valid email address for billing receipts.' });
      }
      if (!customerPhone) {
        return res
          .status(400)
          .json({ error: 'Please provide a valid 10-digit Indian mobile number for UPI AutoPay / Cards.' });
      }

      const amountInr = BUSINESS_PLAN_PRICING_INR[billingCycle];
      const planId = await ensureRazorpayPlanId(supabase, mediaBucket, billingCycle, creds.mode);

      const rzpSub = await razorpayRequest<RazorpaySubApiResponse>('/subscriptions', {
        method: 'POST',
        body: {
          plan_id: planId,
          total_count: billingCycle === 'annual' ? 10 : 60,
          quantity: 1,
          customer_notify: 1,
          notes: {
            vendorId,
            vendorName: String(vendor.name || 'Storefront').slice(0, 80),
            ownerUid: user.uid,
            billingCycle,
            customerEmail,
            customerPhone,
          },
        },
      });

      const subscriptionId = String(rzpSub.id || '').trim();
      if (!subscriptionId) {
        throw new Error(
          'Razorpay did not return a subscription ID. Ensure Razorpay Subscriptions is enabled on your account.'
        );
      }

      const now = new Date().toISOString();
      const record: RazorpaySubscriptionRecord = {
        subscriptionId,
        planId,
        shortUrl: rzpSub.short_url ? String(rzpSub.short_url) : undefined,
        vendorId,
        vendorName: String(vendor.name || 'Storefront'),
        ownerUid: user.uid,
        customerName,
        customerEmail,
        customerPhone,
        billingCycle,
        amountInr,
        status: String(rzpSub.status || 'created').toLowerCase(),
        mode: creds.mode,
        nextChargeAt: rzpSub.charge_at
          ? new Date(rzpSub.charge_at * 1000).toISOString()
          : undefined,
        createdAt: now,
        updatedAt: now,
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, record);

      res.status(201).json({
        subscriptionId: record.subscriptionId,
        planId: record.planId,
        shortUrl: record.shortUrl,
        keyId: creds.keyId,
        status: record.status,
        mode: creds.mode,
        amountInr: record.amountInr,
        billingCycle: record.billingCycle,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create Razorpay subscription.');
    }
  });

  // =========================================================================
  // 4. VERIFY RAZORPAY SUBSCRIPTION (HMAC + live Razorpay API check)
  // =========================================================================
  router.post('/subscriptions/razorpay/verify', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const creds = getRazorpayCredentials();

      const body = (req.body || {}) as Record<string, unknown>;
      const subscriptionId = sanitizeId(body.subscriptionId || body.razorpay_subscription_id);
      const razorpayPaymentId = sanitizeId(body.razorpayPaymentId || body.razorpay_payment_id);
      const razorpaySignature = String(
        body.razorpaySignature || body.razorpay_signature || ''
      ).trim();

      if (!subscriptionId) {
        return res.status(400).json({ error: 'subscriptionId is required.' });
      }

      const records = await readJsonArray<RazorpaySubscriptionRecord>(
        supabase,
        mediaBucket,
        SUBSCRIPTIONS_OBJECT
      );
      const existing = records.find((r) => r.subscriptionId === subscriptionId);
      if (!existing) {
        return res.status(404).json({ error: 'Subscription record not found.' });
      }

      const { data: vendor, error: vErr } = await supabase
        .from('vendors')
        .select('id, owner_id, name')
        .eq('id', existing.vendorId)
        .maybeSingle();

      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: 'Associated storefront not found.' });
      }
      if (!admin && vendor.owner_id !== user.uid && existing.ownerUid !== user.uid) {
        return res.status(403).json({ error: 'Not authorized to verify this subscription.' });
      }

      let signatureVerified = false;
      if (razorpayPaymentId && razorpaySignature) {
        if (
          !verifyRazorpayHmac(
            `${razorpayPaymentId}|${subscriptionId}`,
            razorpaySignature,
            creds.keySecret
          )
        ) {
          return res.status(400).json({ error: 'Razorpay subscription signature verification failed.' });
        }
        signatureVerified = true;
      }

      const rzpSub = await razorpayRequest<RazorpaySubApiResponse>(
        `/subscriptions/${encodeURIComponent(subscriptionId)}`,
        { method: 'GET' }
      );

      let liveStatus = String(rzpSub.status || existing.status || 'created').toLowerCase();
      if (signatureVerified && liveStatus === 'created') {
        liveStatus = 'authenticated';
      }

      const updatedRecord: RazorpaySubscriptionRecord = {
        ...existing,
        status: liveStatus,
        shortUrl: rzpSub.short_url ? String(rzpSub.short_url) : existing.shortUrl,
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        nextChargeAt: rzpSub.charge_at
          ? new Date(rzpSub.charge_at * 1000).toISOString()
          : existing.nextChargeAt,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      const activated = ENTITLED_SUB_STATUSES.has(liveStatus) || signatureVerified;

      res.json({
        subscription: updatedRecord,
        status: liveStatus,
        activated,
        vendorId: updatedRecord.vendorId,
        message: activated
          ? `Business Plan activated via Razorpay (${updatedRecord.billingCycle === 'monthly' ? 'Monthly Auto-Pay' : 'Annual'})!`
          : `Current Razorpay subscription status: ${liveStatus.toUpperCase()}. Complete payment to activate Business Plan.`,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to verify Razorpay subscription.');
    }
  });

  // =========================================================================
  // 5. CANCEL RAZORPAY SUBSCRIPTION
  // =========================================================================
  router.post('/subscriptions/razorpay/cancel', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);

      const body = (req.body || {}) as Record<string, unknown>;
      const subscriptionId = sanitizeId(body.subscriptionId);
      if (!subscriptionId) {
        return res.status(400).json({ error: 'subscriptionId is required.' });
      }

      const records = await readJsonArray<RazorpaySubscriptionRecord>(
        supabase,
        mediaBucket,
        SUBSCRIPTIONS_OBJECT
      );
      const existing = records.find((r) => r.subscriptionId === subscriptionId);
      if (!existing) {
        return res.status(404).json({ error: 'Subscription record not found.' });
      }

      const { data: vendor, error: vErr } = await supabase
        .from('vendors')
        .select('id, owner_id')
        .eq('id', existing.vendorId)
        .maybeSingle();

      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: 'Storefront not found.' });
      }
      if (!admin && vendor.owner_id !== user.uid && existing.ownerUid !== user.uid) {
        return res.status(403).json({ error: 'Not authorized to cancel this subscription.' });
      }

      const rzpSub = await razorpayRequest<RazorpaySubApiResponse>(
        `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
        {
          method: 'POST',
          body: { cancel_at_cycle_end: 0 },
        }
      );

      const nextStatus = String(rzpSub.status || 'cancelled').toLowerCase();
      const updatedRecord: RazorpaySubscriptionRecord = {
        ...existing,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      res.json({
        subscription: updatedRecord,
        status: nextStatus,
        message: 'Razorpay recurring auto-pay has been cancelled.',
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to cancel Razorpay subscription.');
    }
  });

  // =========================================================================
  // 6. ONE-TIME PAYMENT GATEWAY: STORE ELIGIBILITY (Govada, PartyPop, BOX & BITE, Admin stores)
  // =========================================================================
  router.get('/payments/razorpay/store-eligibility/:vendorId', async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      const vendorId = sanitizeId(req.params.vendorId);
      if (!vendorId || !creds.configured) {
        return res.json({
          razorpayAvailable: false,
          configured: creds.configured,
          mode: creds.mode,
          keyId: null,
        });
      }
      const supabase = getSupabase();
      const { eligible } = await checkVendorRazorpayEligibility(supabase, vendorId, adminEmail);
      res.json({
        razorpayAvailable: eligible,
        configured: creds.configured,
        mode: creds.mode,
        keyId: eligible ? creds.keyId : null,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to check Razorpay eligibility.');
    }
  });

  // =========================================================================
  // 7. ONE-TIME PAYMENT GATEWAY: CREATE ORDER (Storefront & BOX & BITE)
  // =========================================================================
  router.post('/payments/razorpay/create-order', async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      if (!creds.configured) {
        return res.status(503).json({
          error:
            'Razorpay Payment Gateway is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in environment variables.',
          needsSetup: true,
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const source: RazorpayOrderSource =
        body.source === 'box_and_bite' ? 'box_and_bite' : 'storefront';
      const amountInr = Math.round(Number(body.amountInr) * 100) / 100;

      if (!Number.isFinite(amountInr) || amountInr < 1 || amountInr > 500000) {
        return res.status(400).json({ error: 'Order amount must be between ₹1 and ₹5,00,000.' });
      }

      const supabase = getSupabase();
      let vendorId = '';
      let vendorName = source === 'box_and_bite' ? 'BOX & BITE by FindMyBites' : '';

      if (source === 'storefront') {
        vendorId = sanitizeId(body.vendorId);
        if (!vendorId) {
          return res.status(400).json({ error: 'Valid vendorId is required for storefront checkout.' });
        }
        const eligibility = await checkVendorRazorpayEligibility(supabase, vendorId, adminEmail);
        if (!eligibility.eligible) {
          return res.status(403).json({
            error:
              'Online Razorpay checkout is only enabled for FindMyBites official stores. Please use direct UPI or Pay on Delivery for this partner.',
          });
        }
        vendorName = eligibility.vendorName || String(body.vendorName || 'Storefront').slice(0, 80);
      }

      const customerName = String(body.customerName || 'FindMyBites Customer')
        .trim()
        .slice(0, 80);
      const customerPhone = sanitizePhone(body.customerPhone);
      const customerEmail = sanitizeEmail(body.customerEmail) || 'bookingjosh@gmail.com';

      if (!customerPhone) {
        return res.status(400).json({
          error: 'Please enter a valid 10-digit Indian mobile number to pay online via Razorpay.',
        });
      }

      const bookingId = sanitizeId(body.bookingId);
      const orderRef = String(body.orderRef || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 32);
      const prefix = source === 'box_and_bite' ? 'fmb_bb' : 'fmb_st';
      const rand = crypto.randomBytes(4).toString('hex');
      const orderId = `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, 40);
      const amountPaise = Math.round(amountInr * 100);

      const rzpOrder = await razorpayRequest<RazorpayOrderApiResponse>('/orders', {
        method: 'POST',
        body: {
          amount: amountPaise,
          currency: 'INR',
          receipt: orderId,
          notes: {
            orderId,
            source,
            vendorId: vendorId || 'box_and_bite',
            vendorName: vendorName.slice(0, 80),
            orderRef: orderRef || orderId,
          },
        },
      });

      const razorpayOrderId = String(rzpOrder.id || '').trim();
      if (!razorpayOrderId) {
        throw new Error('Razorpay did not return an order ID. Check your Razorpay API credentials.');
      }

      const now = new Date().toISOString();
      const record: RazorpayPgOrderRecord = {
        orderId,
        razorpayOrderId,
        source,
        ...(vendorId ? { vendorId } : {}),
        vendorName,
        ...(bookingId ? { bookingId } : {}),
        ...(orderRef ? { orderRef } : {}),
        customerName,
        customerEmail,
        customerPhone,
        amountInr,
        status: String(rzpOrder.status || 'created').toLowerCase(),
        mode: creds.mode,
        createdAt: now,
        updatedAt: now,
      };

      await upsertPgOrderRecord(supabase, mediaBucket, record);

      res.status(201).json({
        orderId: record.orderId,
        razorpayOrderId: record.razorpayOrderId,
        keyId: creds.keyId,
        amountPaise,
        amountInr: record.amountInr,
        currency: 'INR',
        status: record.status,
        mode: creds.mode,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create Razorpay payment order.');
    }
  });

  // =========================================================================
  // 8. ONE-TIME PAYMENT GATEWAY: VERIFY ORDER (HMAC + live Razorpay API check)
  // =========================================================================
  router.post('/payments/razorpay/verify-order', async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      const body = (req.body || {}) as Record<string, unknown>;
      const orderId = sanitizeId(body.orderId);
      const razorpayOrderId = sanitizeId(body.razorpayOrderId || body.razorpay_order_id);
      const razorpayPaymentId = sanitizeId(body.razorpayPaymentId || body.razorpay_payment_id);
      const razorpaySignature = String(
        body.razorpaySignature || body.razorpay_signature || ''
      ).trim();

      if (!orderId && !razorpayOrderId) {
        return res.status(400).json({ error: 'orderId or razorpayOrderId is required.' });
      }

      const supabase = getSupabase();
      const records = await readJsonArray<RazorpayPgOrderRecord>(
        supabase,
        mediaBucket,
        PG_ORDERS_OBJECT
      );
      const existing = records.find(
        (r) =>
          (orderId && r.orderId === orderId) ||
          (razorpayOrderId && r.razorpayOrderId === razorpayOrderId)
      );
      if (!existing) {
        return res.status(404).json({ error: 'Payment order record not found.' });
      }

      let signatureValid = false;
      if (razorpayPaymentId && razorpaySignature) {
        if (
          !verifyRazorpayHmac(
            `${existing.razorpayOrderId}|${razorpayPaymentId}`,
            razorpaySignature,
            creds.keySecret
          )
        ) {
          return res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
        }
        signatureValid = true;
      }

      const rzpOrder = await razorpayRequest<RazorpayOrderApiResponse>(
        `/orders/${encodeURIComponent(existing.razorpayOrderId)}`,
        { method: 'GET' }
      );

      let paymentCaptured = false;
      if (razorpayPaymentId) {
        try {
          const rzpPay = await razorpayRequest<RazorpayPaymentApiResponse>(
            `/payments/${encodeURIComponent(razorpayPaymentId)}`,
            { method: 'GET' }
          );
          const pStatus = String(rzpPay.status || '').toLowerCase();
          const orderMatches = !rzpPay.order_id || rzpPay.order_id === existing.razorpayOrderId;
          paymentCaptured =
            orderMatches &&
            (pStatus === 'captured' || pStatus === 'authorized') &&
            Number(rzpPay.amount || 0) + 50 >= Math.round(existing.amountInr * 100);
        } catch {
          paymentCaptured = false;
        }
      }

      const liveStatus = String(rzpOrder.status || existing.status || 'created').toLowerCase();
      const amountPaidPaise = Number(rzpOrder.amount_paid || 0);
      const paidByOrder =
        liveStatus === 'paid' && amountPaidPaise + 50 >= Math.round(existing.amountInr * 100);
      const paid = paidByOrder || (signatureValid && paymentCaptured);

      const updated: RazorpayPgOrderRecord = {
        ...existing,
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        status: paid ? 'paid' : liveStatus,
        updatedAt: new Date().toISOString(),
      };

      await upsertPgOrderRecord(supabase, mediaBucket, updated);

      if (paid) {
        await syncBookingPaidStatus(supabase, updated);
      }

      res.json({
        paid,
        status: updated.status,
        orderId: updated.orderId,
        razorpayOrderId: updated.razorpayOrderId,
        razorpayPaymentId: updated.razorpayPaymentId,
        amountInr: updated.amountInr,
        source: updated.source,
        vendorName: updated.vendorName,
        orderRef: updated.orderRef,
        message: paid
          ? `Payment of ₹${updated.amountInr.toLocaleString('en-IN')} verified via Razorpay (${updated.razorpayPaymentId || updated.razorpayOrderId})!`
          : `Current Razorpay payment status: ${liveStatus.toUpperCase()}. Complete payment to confirm your order.`,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to verify Razorpay payment.');
    }
  });

  // =========================================================================
  // 9. UNIFIED RAZORPAY WEBHOOK (HMAC-SHA256 verified against rawBody)
  // =========================================================================
  const handleRazorpayWebhook: MicroHandler = async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      if (!creds.webhookSecret) {
        return res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
      }

      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader : '';
      const rawBody =
        typeof req.rawBody === 'string' && req.rawBody.length > 0
          ? req.rawBody
          : typeof req.body === 'string'
            ? req.body
            : '';

      if (!verifyRazorpayHmac(rawBody, signature, creds.webhookSecret)) {
        return res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
      }

      const payload = (req.body || {}) as Record<string, unknown>;
      const event = String(payload.event || '').trim();
      const entityPayload = (payload.payload || {}) as Record<string, unknown>;
      const supabase = getSupabase();

      // A. Subscription lifecycle webhooks
      if (event.startsWith('subscription.')) {
        const subWrap = (entityPayload.subscription || {}) as Record<string, unknown>;
        const subEntity = (subWrap.entity || {}) as Record<string, unknown>;
        const payWrap = (entityPayload.payment || {}) as Record<string, unknown>;
        const payEntity = (payWrap.entity || {}) as Record<string, unknown>;

        const subscriptionId = sanitizeId(subEntity.id);
        if (!subscriptionId) {
          return res.status(200).json({ ok: true, ignored: true });
        }

        const records = await readJsonArray<RazorpaySubscriptionRecord>(
          supabase,
          mediaBucket,
          SUBSCRIPTIONS_OBJECT
        );
        const existing = records.find((r) => r.subscriptionId === subscriptionId);
        if (!existing) {
          return res.status(200).json({ ok: true, ignored: true });
        }

        const nextStatus = String(
          subEntity.status ||
            (event === 'subscription.cancelled'
              ? 'cancelled'
              : event === 'subscription.activated' || event === 'subscription.charged'
                ? 'active'
                : event === 'subscription.authenticated'
                  ? 'authenticated'
                  : existing.status)
        ).toLowerCase();

        const updatedRecord: RazorpaySubscriptionRecord = {
          ...existing,
          status: nextStatus,
          razorpayPaymentId: payEntity.id ? String(payEntity.id) : existing.razorpayPaymentId,
          nextChargeAt:
            typeof subEntity.charge_at === 'number'
              ? new Date(subEntity.charge_at * 1000).toISOString()
              : existing.nextChargeAt,
          lastWebhookEvent: event,
          updatedAt: new Date().toISOString(),
        };

        await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
        await syncVendorPlanFromSubscription(supabase, updatedRecord);
        return res.status(200).json({ ok: true, handled: 'subscription', status: nextStatus });
      }

      // B. One-time Payment / Order captured webhooks
      if (event === 'payment.captured' || event === 'order.paid') {
        const payWrap = (entityPayload.payment || {}) as Record<string, unknown>;
        const payEntity = (payWrap.entity || {}) as Record<string, unknown>;
        const orderWrap = (entityPayload.order || {}) as Record<string, unknown>;
        const orderEntity = (orderWrap.entity || {}) as Record<string, unknown>;

        const razorpayOrderId = sanitizeId(orderEntity.id || payEntity.order_id);
        const razorpayPaymentId = sanitizeId(payEntity.id);
        const notes = (orderEntity.notes || payEntity.notes || {}) as Record<string, unknown>;
        const noteOrderId = sanitizeId(notes.orderId);
        const amountPaise = Number(payEntity.amount || orderEntity.amount_paid || orderEntity.amount || 0);
        const paidInr = Math.round(amountPaise / 100);

        // Mystery Box orders (`mbo-*`)
        if (noteOrderId.startsWith('mbo-')) {
          await verifyMysteryBoxOrderFromRazorpayWebhook(
            supabase,
            mediaBucket,
            noteOrderId,
            razorpayPaymentId || razorpayOrderId,
            paidInr
          );
          return res.status(200).json({ ok: true, handled: 'mystery_box', status: 'paid' });
        }

        // Storefront / BOX & BITE orders
        if (razorpayOrderId || noteOrderId) {
          const records = await readJsonArray<RazorpayPgOrderRecord>(
            supabase,
            mediaBucket,
            PG_ORDERS_OBJECT
          );
          const existing = records.find(
            (r) =>
              (razorpayOrderId && r.razorpayOrderId === razorpayOrderId) ||
              (noteOrderId && r.orderId === noteOrderId)
          );
          if (existing) {
            const updated: RazorpayPgOrderRecord = {
              ...existing,
              razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
              status: 'paid',
              lastWebhookEvent: event,
              updatedAt: new Date().toISOString(),
            };
            await upsertPgOrderRecord(supabase, mediaBucket, updated);
            await syncBookingPaidStatus(supabase, updated);
            return res.status(200).json({ ok: true, handled: 'order', status: 'paid' });
          }
        }
      }

      return res.status(200).json({ ok: true, ignored: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to process Razorpay webhook.');
    }
  };

  router.post('/payments/razorpay/webhook', handleRazorpayWebhook);
  router.post('/subscriptions/razorpay/webhook', handleRazorpayWebhook);
}
