import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BOX_AND_BITE_CONFIG } from '../../src/data/boxAndBiteConfig.ts';
import {
  BOX_BUILDER_ITEMS,
  BOX_BUILDER_SIZES,
  CORPORATE_BOX_PRODUCTS,
} from '../../src/data/boxAndBiteCatalog.ts';
import {
  checkServerlessRateLimit,
  extractClientIp,
  hashRateLimitKey,
} from './rateLimit.ts';

const USD_TO_INR_RATE = 84;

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
  verifyFirebaseIdToken?: (token: string) => Promise<DecodedUser>;
  mediaBucket: string;
  adminEmail: string;
  handleApiError: (res: MicroRes, err: unknown, fallback: string) => unknown;
}

export type RazorpayBillingCycle = 'monthly' | 'annual';
export type RazorpayPaidPlanTier = 'business' | 'pro';
export type RazorpayPlanKey =
  | 'monthly'
  | 'founding_monthly'
  | 'annual'
  | 'pro_monthly'
  | 'pro_founding_monthly'
  | 'pro_annual';
export type RazorpayPricingTier = 'regular' | 'founding';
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
  pricingTier?: RazorpayPricingTier;
  amountInr: number;
  freeTrialDays?: number;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  paidCount?: number;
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
  test?: Partial<Record<RazorpayPlanKey, string>>;
  live?: Partial<Record<RazorpayPlanKey, string>>;
}

interface RazorpayPlanApiResponse {
  id?: string;
  item?: {
    amount?: number;
    currency?: string;
    name?: string;
  };
}

interface RazorpaySubApiResponse {
  id?: string;
  plan_id?: string;
  status?: string;
  short_url?: string;
  charge_at?: number;
  start_at?: number;
  current_start?: number;
  current_end?: number;
  paid_count?: number;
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

// Server-authoritative Business Plan pricing in INR (Home Bakers, Freelancers, Caterers & Events)
export const BUSINESS_PLAN_PRICING_INR = {
  monthly: 299,
  foundingMonthly: 199,
  annual: 2990,
} as const;

// Server-authoritative Cafe & Shop Plan pricing in INR (Business Plan + Digital Stamp Cards)
export const CAFE_SHOP_PRO_PRICING_INR = {
  monthly: 399,
  foundingMonthly: 249,
  annual: 3990,
} as const;

export const FOUNDING_VENDOR_LIMIT = 50;
export const FREE_TRIAL_DAYS = 30;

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
  // Strict: never fall back to RAZORPAY_KEY_SECRET for webhooks
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const mode: 'test' | 'live' = keyId.startsWith('rzp_live_') ? 'live' : 'test';

  return {
    keyId,
    keySecret,
    webhookSecret,
    mode,
    configured: Boolean(keyId && keySecret),
  };
}

// Separate Razorpay account strictly for one-time Product payments (NEVER falls back to Subscription keys)
export function getRazorpayProductsCredentials() {
  const keyId = (process.env.RAZORPAY_PRODUCTS_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_PRODUCTS_KEY_SECRET || '').trim();
  // Strict: never fall back to RAZORPAY_PRODUCTS_KEY_SECRET or RAZORPAY_WEBHOOK_SECRET
  const webhookSecret = (process.env.RAZORPAY_PRODUCTS_WEBHOOK_SECRET || '').trim();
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

async function razorpayApiCall<T>(
  creds: { keyId: string; keySecret: string; configured: boolean },
  notConfiguredMessage: string,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  if (!creds.configured) {
    throw Object.assign(new Error(notConfiguredMessage), { status: 503 });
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
      status: resp.status === 401 ? 401 : resp.status >= 400 && resp.status < 500 ? 400 : 502,
    });
  }

  return parsed as T;
}

export async function razorpayRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  return razorpayApiCall<T>(
    getRazorpayCredentials(),
    'Razorpay Subscriptions is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your server environment variables.',
    path,
    options
  );
}

export async function razorpayProductsRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  return razorpayApiCall<T>(
    getRazorpayProductsCredentials(),
    'Products Razorpay Payment Gateway is not configured on the server yet. Add RAZORPAY_PRODUCTS_KEY_ID and RAZORPAY_PRODUCTS_KEY_SECRET in your server environment variables.',
    path,
    options
  );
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

function rowToSubscriptionRecord(row: Record<string, unknown>): RazorpaySubscriptionRecord {
  return {
    subscriptionId: String(row.subscription_id || ''),
    planId: String(row.plan_id || ''),
    shortUrl: typeof row.short_url === 'string' && row.short_url ? row.short_url : undefined,
    vendorId: String(row.vendor_id || ''),
    vendorName: String(row.vendor_name || ''),
    ownerUid: String(row.owner_uid || ''),
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    billingCycle: row.billing_cycle === 'annual' ? 'annual' : 'monthly',
    pricingTier: row.pricing_tier === 'founding' ? 'founding' : 'regular',
    amountInr: Number(row.amount_inr) || 0,
    freeTrialDays: Number(row.free_trial_days) || 0,
    trialEndsAt: typeof row.trial_ends_at === 'string' && row.trial_ends_at ? row.trial_ends_at : undefined,
    currentPeriodEnd:
      typeof row.current_period_end === 'string' && row.current_period_end
        ? row.current_period_end
        : undefined,
    paidCount: Number(row.paid_count) || 0,
    status: String(row.status || 'created').toLowerCase(),
    mode: row.mode === 'live' ? 'live' : 'test',
    razorpayPaymentId:
      typeof row.razorpay_payment_id === 'string' && row.razorpay_payment_id
        ? row.razorpay_payment_id
        : undefined,
    nextChargeAt:
      typeof row.next_charge_at === 'string' && row.next_charge_at ? row.next_charge_at : undefined,
    lastWebhookEvent:
      typeof row.last_webhook_event === 'string' && row.last_webhook_event
        ? row.last_webhook_event
        : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function rowToPgOrderRecord(row: Record<string, unknown>): RazorpayPgOrderRecord {
  return {
    orderId: String(row.order_id || ''),
    razorpayOrderId: String(row.razorpay_order_id || ''),
    razorpayPaymentId:
      typeof row.razorpay_payment_id === 'string' && row.razorpay_payment_id
        ? row.razorpay_payment_id
        : undefined,
    source: row.source === 'box_and_bite' ? 'box_and_bite' : 'storefront',
    vendorId: typeof row.vendor_id === 'string' && row.vendor_id ? row.vendor_id : undefined,
    vendorName: String(row.vendor_name || ''),
    bookingId: typeof row.booking_id === 'string' && row.booking_id ? row.booking_id : undefined,
    orderRef: typeof row.order_ref === 'string' && row.order_ref ? row.order_ref : undefined,
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    amountInr: Number(row.amount_inr) || 0,
    status: String(row.status || 'created').toLowerCase(),
    mode: row.mode === 'live' ? 'live' : 'test',
    lastWebhookEvent:
      typeof row.last_webhook_event === 'string' && row.last_webhook_event
        ? row.last_webhook_event
        : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

async function getSubscriptionById(
  supabase: SupabaseClient,
  subscriptionId: string
): Promise<RazorpaySubscriptionRecord | null> {
  const { data, error } = await supabase
    .from('razorpay_subscriptions')
    .select('*')
    .eq('subscription_id', subscriptionId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read subscription record: ${error.message}`);
  return data ? rowToSubscriptionRecord(data as Record<string, unknown>) : null;
}

async function getSubscriptionsByVendor(
  supabase: SupabaseClient,
  vendorId: string
): Promise<RazorpaySubscriptionRecord[]> {
  const { data, error } = await supabase
    .from('razorpay_subscriptions')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('updated_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(`Failed to read vendor subscriptions: ${error.message}`);
  return (data || []).map((r) => rowToSubscriptionRecord(r as Record<string, unknown>));
}

async function upsertSubscriptionRecord(
  supabase: SupabaseClient,
  record: RazorpaySubscriptionRecord
): Promise<void> {
  const { error } = await supabase.from('razorpay_subscriptions').upsert(
    {
      subscription_id: record.subscriptionId,
      plan_id: record.planId,
      short_url: record.shortUrl || null,
      vendor_id: record.vendorId,
      vendor_name: record.vendorName,
      owner_uid: record.ownerUid,
      customer_name: record.customerName,
      customer_email: record.customerEmail,
      customer_phone: record.customerPhone,
      billing_cycle: record.billingCycle,
      pricing_tier: record.pricingTier || 'regular',
      amount_inr: record.amountInr,
      free_trial_days: record.freeTrialDays || 0,
      trial_ends_at: record.trialEndsAt || null,
      current_period_end: record.currentPeriodEnd || null,
      paid_count: record.paidCount || 0,
      status: record.status,
      mode: record.mode,
      razorpay_payment_id: record.razorpayPaymentId || null,
      next_charge_at: record.nextChargeAt || null,
      last_webhook_event: record.lastWebhookEvent || null,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    },
    { onConflict: 'subscription_id' }
  );
  if (error) {
    throw new Error(`Failed to persist Razorpay subscription: ${error.message}`);
  }
}

async function getPgOrderByIdOrRzpId(
  supabase: SupabaseClient,
  orderId: string,
  razorpayOrderId: string
): Promise<RazorpayPgOrderRecord | null> {
  if (orderId) {
    const { data, error } = await supabase
      .from('razorpay_orders')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (error) throw new Error(`Failed to load payment order: ${error.message}`);
    if (data) return rowToPgOrderRecord(data as Record<string, unknown>);
  }
  if (razorpayOrderId) {
    const { data, error } = await supabase
      .from('razorpay_orders')
      .select('*')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();
    if (error) throw new Error(`Failed to load payment order: ${error.message}`);
    if (data) return rowToPgOrderRecord(data as Record<string, unknown>);
  }
  return null;
}

async function upsertPgOrderRecord(
  supabase: SupabaseClient,
  record: RazorpayPgOrderRecord
): Promise<void> {
  const { error } = await supabase.from('razorpay_orders').upsert(
    {
      order_id: record.orderId,
      razorpay_order_id: record.razorpayOrderId,
      razorpay_payment_id: record.razorpayPaymentId || null,
      source: record.source,
      vendor_id: record.vendorId || null,
      vendor_name: record.vendorName || '',
      booking_id: record.bookingId || null,
      order_ref: record.orderRef || null,
      customer_name: record.customerName,
      customer_email: record.customerEmail,
      customer_phone: record.customerPhone,
      amount_inr: record.amountInr,
      status: record.status,
      mode: record.mode,
      last_webhook_event: record.lastWebhookEvent || null,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    },
    { onConflict: 'order_id' }
  );
  if (error) {
    throw new Error(`Failed to persist Razorpay order: ${error.message}`);
  }
}

function getPlanAmountInr(planKey: RazorpayPlanKey): number {
  switch (planKey) {
    case 'annual':
      return BUSINESS_PLAN_PRICING_INR.annual;
    case 'founding_monthly':
      return BUSINESS_PLAN_PRICING_INR.foundingMonthly;
    case 'monthly':
      return BUSINESS_PLAN_PRICING_INR.monthly;
    case 'pro_annual':
      return CAFE_SHOP_PRO_PRICING_INR.annual;
    case 'pro_founding_monthly':
      return CAFE_SHOP_PRO_PRICING_INR.foundingMonthly;
    case 'pro_monthly':
      return CAFE_SHOP_PRO_PRICING_INR.monthly;
  }
}

function isProSubscriptionAmount(amountInr: number): boolean {
  return (
    amountInr === CAFE_SHOP_PRO_PRICING_INR.monthly ||
    amountInr === CAFE_SHOP_PRO_PRICING_INR.foundingMonthly ||
    amountInr === CAFE_SHOP_PRO_PRICING_INR.annual
  );
}

async function resolveSubscriptionTargetPlanTier(
  supabase: SupabaseClient,
  record: Pick<RazorpaySubscriptionRecord, 'planId' | 'amountInr'>
): Promise<RazorpayPaidPlanTier> {
  if (record.planId) {
    try {
      const { data } = await supabase
        .from('razorpay_plan_cache')
        .select('cache_key')
        .eq('plan_id', record.planId)
        .maybeSingle();
      const key = typeof data?.cache_key === 'string' ? data.cache_key : '';
      if (key.includes(':pro_')) return 'pro';
      if (key) return 'business';
    } catch {
      // fall through to deterministic amount check
    }
  }
  return isProSubscriptionAmount(Number(record.amountInr) || 0) ? 'pro' : 'business';
}

export const FOUNDING_RESERVATION_TTL_MINUTES = 30;

export async function releaseExpiredFoundingVendorSlots(
  supabase: SupabaseClient,
  ttlMinutes: number = FOUNDING_RESERVATION_TTL_MINUTES
): Promise<number> {
  try {
    const cutoffIso = new Date(Date.now() - Math.max(1, ttlMinutes) * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('founding_vendor_slots')
      .delete()
      .eq('status', 'reserved')
      .lt('updated_at', cutoffIso)
      .select('vendor_id');
    if (error) {
      return 0;
    }
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

async function countUsedFoundingVendorSpotsDb(supabase: SupabaseClient): Promise<number> {
  await releaseExpiredFoundingVendorSlots(supabase);
  const { count, error } = await supabase
    .from('founding_vendor_slots')
    .select('vendor_id', { count: 'exact', head: true })
    .in('status', ['reserved', 'active']);
  if (error) {
    throw new Error(`Failed to count founding vendor slots: ${error.message}`);
  }
  return Number(count || 0);
}

async function claimFoundingVendorSlotAtomic(
  supabase: SupabaseClient,
  vendorId: string,
  subscriptionId: string
): Promise<{ claimed: boolean; usedCount: number; remainingCount: number }> {
  const { data, error } = await supabase.rpc('claim_founding_vendor_slot', {
    p_vendor_id: vendorId,
    p_subscription_id: subscriptionId,
    p_limit: FOUNDING_VENDOR_LIMIT,
  });
  if (error) {
    throw new Error(`Failed to claim Founding Vendor slot: ${error.message}`);
  }
  const row = Array.isArray(data) && data.length > 0 ? (data[0] as Record<string, unknown>) : null;
  return {
    claimed: row?.claimed === true,
    usedCount: Number(row?.used_count) || 0,
    remainingCount: Number(row?.remaining_count) || 0,
  };
}

async function setFoundingVendorSlotStatus(
  supabase: SupabaseClient,
  vendorId: string,
  status: 'active' | 'released'
): Promise<void> {
  try {
    if (status === 'released') {
      await supabase
        .from('founding_vendor_slots')
        .delete()
        .eq('vendor_id', vendorId);
    } else {
      await supabase
        .from('founding_vendor_slots')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('vendor_id', vendorId);
    }
  } catch {
    // non-fatal cleanup
  }
}

async function ensureRazorpayPlanId(
  supabase: SupabaseClient,
  planKey: RazorpayPlanKey,
  mode: 'test' | 'live'
): Promise<string> {
  const envOverrideMap: Record<RazorpayPlanKey, string> = {
    annual: (process.env.RAZORPAY_PLAN_ANNUAL_ID || '').trim(),
    founding_monthly: (process.env.RAZORPAY_PLAN_FOUNDING_MONTHLY_ID || '').trim(),
    monthly: (process.env.RAZORPAY_PLAN_MONTHLY_ID || '').trim(),
    pro_annual: (process.env.RAZORPAY_PLAN_PRO_ANNUAL_ID || '').trim(),
    pro_founding_monthly: (process.env.RAZORPAY_PLAN_PRO_FOUNDING_MONTHLY_ID || '').trim(),
    pro_monthly: (process.env.RAZORPAY_PLAN_PRO_MONTHLY_ID || '').trim(),
  };
  const envOverride = envOverrideMap[planKey];
  if (envOverride) return envOverride;

  const amountInr = getPlanAmountInr(planKey);
  const expectedAmountPaise = amountInr * 100;
  const cacheKey = `${mode}:${planKey}`;

  try {
    const { data } = await supabase
      .from('razorpay_plan_cache')
      .select('plan_id, amount_inr')
      .eq('cache_key', cacheKey)
      .maybeSingle();
    const cachedId = typeof data?.plan_id === 'string' ? data.plan_id.trim() : '';
    if (cachedId && Number(data?.amount_inr) === amountInr) {
      const existingPlan = await razorpayRequest<RazorpayPlanApiResponse>(
        `/plans/${encodeURIComponent(cachedId)}`,
        { method: 'GET' }
      );
      if (Number(existingPlan?.item?.amount) === expectedAmountPaise) {
        return cachedId;
      }
    }
  } catch {
    // Fall through to create a fresh plan for the current account/mode/price
  }

  const isPro = planKey.startsWith('pro_');
  const isAnnual = planKey === 'annual' || planKey === 'pro_annual';
  const isFounding = planKey === 'founding_monthly' || planKey === 'pro_founding_monthly';
  const planTitlePrefix = isPro ? 'FindMyBites Cafe & Shop Plan' : 'FindMyBites Business Plan';
  const created = await razorpayRequest<{ id?: string }>('/plans', {
    method: 'POST',
    body: {
      period: isAnnual ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name: isAnnual
          ? `${planTitlePrefix} (Yearly)`
          : isFounding
            ? `${planTitlePrefix} (Founding Offer Monthly)`
            : `${planTitlePrefix} (Monthly)`,
        amount: expectedAmountPaise,
        currency: 'INR',
        description: isPro
          ? isAnnual
            ? 'FindMyBites Cafe & Shop Plan — Storefront + Digital Stamp Cards (Yearly, 2 months free)'
            : isFounding
              ? 'FindMyBites Cafe & Shop Plan — Founding Shop offer with Storefront + Digital Stamp Cards'
              : 'FindMyBites Cafe & Shop Plan — Monthly recurring auto-pay with Storefront + Digital Stamp Cards'
          : isAnnual
            ? 'FindMyBites Business Plan — Annual recurring subscription (2 months free)'
            : isFounding
              ? 'FindMyBites Business Plan — Founding Vendor limited monthly offer (first 50 vendors)'
              : 'FindMyBites Business Plan — Monthly recurring auto-pay subscription',
      },
      notes: {
        platform: 'FindMyBites',
        planTier: isPro ? 'pro' : 'business',
        planKey,
        amountInr: String(amountInr),
      },
    },
  });

  const planId = String(created.id || '').trim();
  if (!planId) {
    throw new Error('Razorpay did not return a plan ID. Ensure Razorpay Subscriptions is enabled.');
  }

  await supabase.from('razorpay_plan_cache').upsert(
    {
      cache_key: cacheKey,
      plan_id: planId,
      amount_inr: amountInr,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'cache_key' }
  );
  return planId;
}

function hasActivePaidPeriodRemaining(record: RazorpaySubscriptionRecord): boolean {
  const nowMs = Date.now();
  const paidCount = Number(record.paidCount || 0);
  const trialEndsMs = record.trialEndsAt ? Date.parse(record.trialEndsAt) : Number.NaN;
  const inFreeTrial = Number.isFinite(trialEndsMs) && nowMs < trialEndsMs && paidCount <= 0;
  if (inFreeTrial) {
    return false;
  }
  const periodEndMs = record.currentPeriodEnd ? Date.parse(record.currentPeriodEnd) : Number.NaN;
  return paidCount > 0 && Number.isFinite(periodEndMs) && periodEndMs > nowMs;
}

async function syncVendorPlanFromSubscription(
  supabase: SupabaseClient,
  record: RazorpaySubscriptionRecord
): Promise<void> {
  const normalizedStatus = String(record.status || '').toLowerCase();
  const nowIso = new Date().toISOString();

  if (ENTITLED_SUB_STATUSES.has(normalizedStatus)) {
    const targetPlanTier = await resolveSubscriptionTargetPlanTier(supabase, record);
    const { error } = await supabase
      .from('vendors')
      .update({
        plan_tier: targetPlanTier,
        monthly_auto_pay: record.billingCycle === 'monthly',
        updated_at: nowIso,
      })
      .eq('id', record.vendorId);
    if (error) {
      throw new Error(`Failed to activate vendor plan: ${error.message}`);
    }
    if (record.pricingTier === 'founding') {
      await setFoundingVendorSlotStatus(supabase, record.vendorId, 'active');
    }
  } else if (TERMINATED_SUB_STATUSES.has(normalizedStatus)) {
    const keepUntilPaidPeriodEnds = hasActivePaidPeriodRemaining(record);
    const updatePayload = keepUntilPaidPeriodEnds
      ? {
          monthly_auto_pay: false,
          updated_at: nowIso,
        }
      : {
          plan_tier: 'free',
          monthly_auto_pay: false,
          custom_builder_enabled: false,
          updated_at: nowIso,
        };

    const { error } = await supabase
      .from('vendors')
      .update(updatePayload)
      .eq('id', record.vendorId);
    if (error) {
      throw new Error(`Failed to sync terminated vendor plan: ${error.message}`);
    }

    // Release founding slot if cancelled before any paid billing cycle completed
    if (record.pricingTier === 'founding' && Number(record.paidCount || 0) <= 0) {
      await setFoundingVendorSlotStatus(supabase, record.vendorId, 'released');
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

interface StoredOrderingConfigLike {
  deliveryFeeUsd?: number;
  freeDeliveryAboveUsd?: number;
  advancePaymentEnabled?: boolean;
  advancePercent?: number;
  promoCodes?: Array<{
    code?: string;
    type?: 'percent' | 'flat';
    value?: number;
    minOrderUsd?: number;
    expiresAt?: string;
    active?: boolean;
  }>;
}

interface IncomingOrderItem {
  productId?: string;
  variantLabel?: string;
  qty?: number;
  kind?: 'catalog' | 'custom-box';
  builderSizeId?: 'petite-4' | 'signature-6' | 'grand-9';
  builderItems?: Array<{ id?: string; qty?: number }>;
}

function extractOrderingConfigFromCustomLinks(rawLinks: unknown): StoredOrderingConfigLike | undefined {
  if (!Array.isArray(rawLinks)) return undefined;
  for (const item of rawLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_ordering_config__'
    ) {
      const cfg = (item as Record<string, unknown>).config;
      if (cfg && typeof cfg === 'object') {
        return cfg as StoredOrderingConfigLike;
      }
    }
  }
  return undefined;
}

async function computeStorefrontOrderAmountInr(
  supabase: SupabaseClient,
  vendorId: string,
  rawItems: unknown,
  fulfillment: 'delivery' | 'pickup',
  promoCodeRaw: unknown,
  applyAdvance: boolean
): Promise<{ amountInr: number; grandTotalInr: number }> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw Object.assign(
      new Error('Order items are required to calculate the server-verified checkout total.'),
      { status: 400 }
    );
  }

  const { data: vendor, error } = await supabase
    .from('vendors')
    .select('id, plan_tier, products, custom_links')
    .eq('id', vendorId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!vendor) {
    throw Object.assign(new Error('Storefront not found.'), { status: 404 });
  }

  const storedProducts = Array.isArray(vendor.products)
    ? (vendor.products as Array<Record<string, unknown>>)
    : [];
  const productById = new Map<string, Record<string, unknown>>();
  for (const p of storedProducts) {
    const id = typeof p?.id === 'string' ? p.id.trim() : '';
    if (id) productById.set(id, p);
  }

  let subtotalUsd = 0;
  for (const rawItem of rawItems.slice(0, 50)) {
    const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as IncomingOrderItem;
    const productId = String(item.productId || '').trim();
    const qty = Math.round(Number(item.qty) || 0);
    if (!productId || qty < 1 || qty > 500) {
      throw Object.assign(new Error('Invalid item or quantity in checkout cart.'), { status: 400 });
    }
    const stored = productById.get(productId);
    if (!stored) {
      throw Object.assign(new Error(`Product "${productId}" was not found in this storefront catalog.`), {
        status: 400,
      });
    }
    if (stored.inStock === false) {
      throw Object.assign(new Error(`"${String(stored.name || productId)}" is currently sold out.`), {
        status: 400,
      });
    }

    let unitPriceUsd = Number(stored.priceUsd) || 0;
    const variantLabel = typeof item.variantLabel === 'string' ? item.variantLabel.trim() : '';
    if (variantLabel && Array.isArray(stored.variants)) {
      const matchedVariant = (stored.variants as Array<Record<string, unknown>>).find(
        (v) => typeof v?.label === 'string' && v.label.trim().toLowerCase() === variantLabel.toLowerCase()
      );
      if (matchedVariant && Number(matchedVariant.priceUsd) > 0) {
        unitPriceUsd = Number(matchedVariant.priceUsd);
      }
    }

    if (!Number.isFinite(unitPriceUsd) || unitPriceUsd <= 0) {
      throw Object.assign(new Error(`Invalid price configured for "${String(stored.name || productId)}".`), {
        status: 400,
      });
    }
    subtotalUsd += unitPriceUsd * qty;
  }

  const cfg = extractOrderingConfigFromCustomLinks(vendor.custom_links);
  const isPaidVendor = vendor.plan_tier === 'business' || vendor.plan_tier === 'pro';

  let deliveryFeeUsd = 0;
  if (fulfillment === 'delivery') {
    const baseFee = Number(cfg?.deliveryFeeUsd) || 0;
    const freeAbove = Number(cfg?.freeDeliveryAboveUsd) || 0;
    if (baseFee > 0 && !(freeAbove > 0 && subtotalUsd >= freeAbove)) {
      deliveryFeeUsd = baseFee;
    }
  }

  let discountUsd = 0;
  const cleanedPromo = String(promoCodeRaw || '').trim().toUpperCase();
  if (cleanedPromo && Array.isArray(cfg?.promoCodes)) {
    const matched = cfg.promoCodes.find(
      (p) => p && p.active !== false && String(p.code || '').trim().toUpperCase() === cleanedPromo
    );
    if (!matched) {
      throw Object.assign(new Error(`Promo code "${cleanedPromo}" is not valid.`), { status: 400 });
    }
    if (matched.expiresAt && Number.isFinite(Date.parse(matched.expiresAt)) && Date.now() > Date.parse(matched.expiresAt)) {
      throw Object.assign(new Error(`Promo code "${cleanedPromo}" has expired.`), { status: 400 });
    }
    const minOrderUsd = Number(matched.minOrderUsd) || 0;
    if (minOrderUsd > 0 && subtotalUsd < minOrderUsd) {
      throw Object.assign(new Error(`Order subtotal does not meet the minimum for "${cleanedPromo}".`), {
        status: 400,
      });
    }
    const val = Number(matched.value) || 0;
    if (matched.type === 'percent') {
      discountUsd = Number(((subtotalUsd * Math.min(80, Math.max(0, val))) / 100).toFixed(2));
    } else {
      discountUsd = Math.min(subtotalUsd, Math.max(0, val));
    }
  }

  const grandTotalUsd = Math.max(0, Number((subtotalUsd + deliveryFeeUsd - discountUsd).toFixed(2)));
  const grandTotalInr = Math.max(1, Math.round(grandTotalUsd * USD_TO_INR_RATE));

  const advancePercent =
    isPaidVendor && applyAdvance && cfg?.advancePaymentEnabled
      ? Math.max(10, Math.min(90, Math.round(Number(cfg.advancePercent) || 30)))
      : 0;
  const payNowUsd =
    advancePercent > 0 ? Number(((grandTotalUsd * advancePercent) / 100).toFixed(2)) : grandTotalUsd;
  const amountInr = Math.max(1, Math.round(payNowUsd * USD_TO_INR_RATE));

  return { amountInr, grandTotalInr };
}

async function computeBoxAndBiteOrderAmountInr(
  supabase: SupabaseClient,
  rawItems: unknown,
  promoCodeRaw: unknown
): Promise<number> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw Object.assign(
      new Error('Cart items are required to calculate the server-verified BOX & BITE total.'),
      { status: 400 }
    );
  }

  const [{ data: cloudProducts }, { data: cloudBuilderItems }] = await Promise.all([
    supabase.from('box_bite_products').select('*').limit(300),
    supabase.from('box_bite_builder_items').select('*').limit(300),
  ]);

  const productMap = new Map<
    string,
    { samplePriceInr: number; variants?: Array<{ label?: string; priceDeltaInr?: number }> }
  >();
  for (const p of CORPORATE_BOX_PRODUCTS) {
    productMap.set(p.id, { samplePriceInr: p.samplePriceInr, variants: p.variants });
  }
  for (const row of (cloudProducts || []) as Array<Record<string, unknown>>) {
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const payload = (row.data && typeof row.data === 'object' ? row.data : row) as Record<
      string,
      unknown
    >;
    if (!id) continue;
    const samplePriceInr = Number(payload.samplePriceInr ?? row.sample_price_inr) || 0;
    if (samplePriceInr > 0) {
      productMap.set(id, {
        samplePriceInr,
        variants: Array.isArray(payload.variants)
          ? (payload.variants as Array<{ label?: string; priceDeltaInr?: number }>)
          : undefined,
      });
    }
  }

  const builderItemMap = new Map<string, number>();
  for (const b of BOX_BUILDER_ITEMS) {
    builderItemMap.set(b.id, b.priceInr);
  }
  for (const row of (cloudBuilderItems || []) as Array<Record<string, unknown>>) {
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const payload = (row.data && typeof row.data === 'object' ? row.data : row) as Record<
      string,
      unknown
    >;
    const priceInr = Number(payload.priceInr ?? row.price_inr) || 0;
    if (id && priceInr > 0) builderItemMap.set(id, priceInr);
  }

  let subtotalInr = 0;
  for (const rawItem of rawItems.slice(0, 50)) {
    const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as IncomingOrderItem;
    const qty = Math.round(Number(item.qty) || 0);
    if (qty < 1 || qty > 500) {
      throw Object.assign(new Error('Invalid cart quantity.'), { status: 400 });
    }

    if (item.kind === 'custom-box') {
      const size = BOX_BUILDER_SIZES.find((s) => s.id === item.builderSizeId);
      if (!size || !Array.isArray(item.builderItems) || item.builderItems.length === 0) {
        throw Object.assign(new Error('Invalid custom box configuration.'), { status: 400 });
      }
      let boxTotal = size.boxBaseInr;
      for (const bi of item.builderItems.slice(0, 20)) {
        const biId = String(bi?.id || '').trim();
        const biQty = Math.round(Number(bi?.qty) || 0);
        const unitPrice = builderItemMap.get(biId);
        if (!unitPrice || biQty < 1 || biQty > 20) {
          throw Object.assign(new Error('Invalid custom box item selection.'), { status: 400 });
        }
        boxTotal += unitPrice * biQty;
      }
      subtotalInr += boxTotal * qty;
    } else {
      const productId = String(item.productId || '').trim();
      const prod = productMap.get(productId);
      if (!prod) {
        throw Object.assign(new Error(`BOX & BITE product "${productId}" was not found.`), {
          status: 400,
        });
      }
      let unitInr = prod.samplePriceInr;
      const variantLabel = typeof item.variantLabel === 'string' ? item.variantLabel.trim() : '';
      if (variantLabel && Array.isArray(prod.variants)) {
        const matchedVar = prod.variants.find(
          (v) => typeof v?.label === 'string' && v.label.trim().toLowerCase() === variantLabel.toLowerCase()
        );
        if (matchedVar && Number.isFinite(Number(matchedVar.priceDeltaInr))) {
          unitInr += Number(matchedVar.priceDeltaInr);
        }
      }
      subtotalInr += Math.max(1, unitInr) * qty;
    }
  }

  let discountInr = 0;
  const cleanedPromo = String(promoCodeRaw || '').trim().toUpperCase();
  if (cleanedPromo) {
    const matched = BOX_AND_BITE_CONFIG.promoCodes.find(
      (p) => p.code.toUpperCase() === cleanedPromo
    );
    if (!matched) {
      throw Object.assign(new Error(`Promo code "${cleanedPromo}" is not valid.`), { status: 400 });
    }
    if (subtotalInr < matched.minSubtotalInr) {
      throw Object.assign(
        new Error(`Subtotal must be at least ₹${matched.minSubtotalInr} to use ${matched.code}.`),
        { status: 400 }
      );
    }
    discountInr =
      matched.type === 'percent'
        ? Math.round((subtotalInr * matched.value) / 100)
        : matched.value;
  }

  const afterDiscountInr = Math.max(0, subtotalInr - discountInr);
  const shippingInr =
    subtotalInr === 0 || afterDiscountInr >= BOX_AND_BITE_CONFIG.shipping.freeShippingThresholdInr
      ? 0
      : BOX_AND_BITE_CONFIG.shipping.sampleFlatInr;
  return Math.max(1, Math.round(afterDiscountInr + shippingInr));
}

export function registerRazorpayRoutes(router: RazorpayMicroRouterLike, deps: RazorpayDeps): void {
  const { getSupabase, requireAuth, isRootAdmin, mediaBucket, adminEmail, handleApiError } = deps;

  async function isRazorpayLiveSettingEnabled(supabase: SupabaseClient): Promise<boolean> {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('promo_enabled')
        .eq('id', 'payment_controls')
        .maybeSingle();
      return Boolean(data?.promo_enabled);
    } catch {
      return false;
    }
  }

  // =========================================================================
  // 1. PUBLIC CAPABILITY & PRICING CONFIG (never returns keySecret)
  // =========================================================================
  router.get('/subscriptions/razorpay/config', async (_req, res) => {
    const creds = getRazorpayCredentials();
    let foundingSpotsRemaining = FOUNDING_VENDOR_LIMIT;
    let razorpayLive = false;
    try {
      const supabase = getSupabase();
      const [usedFounding, liveFlag] = await Promise.all([
        countUsedFoundingVendorSpotsDb(supabase),
        isRazorpayLiveSettingEnabled(supabase),
      ]);
      foundingSpotsRemaining = Math.max(0, FOUNDING_VENDOR_LIMIT - usedFounding);
      razorpayLive = liveFlag;
    } catch {
      foundingSpotsRemaining = FOUNDING_VENDOR_LIMIT;
      razorpayLive = false;
    }
    const activeConfigured = razorpayLive && creds.configured;
    res.json({
      configured: activeConfigured,
      razorpayLive,
      mode: creds.mode,
      keyId: activeConfigured ? creds.keyId : null,
      currency: 'INR',
      plans: {
        monthlyInr: BUSINESS_PLAN_PRICING_INR.monthly,
        foundingMonthlyInr: BUSINESS_PLAN_PRICING_INR.foundingMonthly,
        foundingVendorLimit: FOUNDING_VENDOR_LIMIT,
        foundingSpotsRemaining,
        annualInr: BUSINESS_PLAN_PRICING_INR.annual,
        proMonthlyInr: CAFE_SHOP_PRO_PRICING_INR.monthly,
        proFoundingMonthlyInr: CAFE_SHOP_PRO_PRICING_INR.foundingMonthly,
        proAnnualInr: CAFE_SHOP_PRO_PRICING_INR.annual,
        freeTrialDays: FREE_TRIAL_DAYS,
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

      const records = await getSubscriptionsByVendor(supabase, vendorId);
      const latest = records[0] || null;
      let effectivePlanTier = String(vendor.plan_tier || 'free');
      let effectiveAutoPay = Boolean(vendor.monthly_auto_pay);

      // Enforce downgrade automatically once a cancelled subscription's paid period ends
      if (
        latest &&
        TERMINATED_SUB_STATUSES.has(String(latest.status || '').toLowerCase()) &&
        (effectivePlanTier === 'business' || effectivePlanTier === 'pro') &&
        !hasActivePaidPeriodRemaining(latest)
      ) {
        await syncVendorPlanFromSubscription(supabase, latest);
        effectivePlanTier = 'free';
        effectiveAutoPay = false;
      }

      const creds = getRazorpayCredentials();

      res.json({
        configured: creds.configured,
        mode: creds.mode,
        keyId: creds.configured ? creds.keyId : null,
        vendorPlanTier: effectivePlanTier,
        monthlyAutoPay: effectiveAutoPay,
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
      const razorpayLive = await isRazorpayLiveSettingEnabled(supabase);
      if (!razorpayLive) {
        return res.status(503).json({
          error:
            'Online plan payments open soon. Join the Founding Vendor waitlist on WhatsApp!',
          razorpayLive: false,
        });
      }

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
      const requestedPlanTier: RazorpayPaidPlanTier =
        body.planTier === 'pro' ? 'pro' : 'business';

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

      const vendorSubs = await getSubscriptionsByVendor(supabase, vendorId);
      const requestedFounding = Boolean(body.foundingOffer) && billingCycle === 'monthly';
      let reservedFoundingSlot = false;

      if (requestedFounding) {
        await releaseExpiredFoundingVendorSlots(supabase);
        const slotClaim = await claimFoundingVendorSlotAtomic(
          supabase,
          vendorId,
          `pending-${Date.now()}`
        );
        if (!slotClaim.claimed) {
          return res.status(400).json({
            error:
              requestedPlanTier === 'pro'
                ? 'All 50 Founding Shop spots have been claimed. Please select the regular ₹399/month or ₹3,990/year plan.'
                : 'All 50 Founding Vendor spots have been claimed. Please select the regular ₹299/month or ₹2,990/year plan.',
          });
        }
        reservedFoundingSlot = true;
      }

      const requestedFreeTrial = Boolean(body.freeTrial);
      const alreadyHadPriorSub = vendorSubs.some(
        (r) =>
          ENTITLED_SUB_STATUSES.has(String(r.status || '').toLowerCase()) ||
          TERMINATED_SUB_STATUSES.has(String(r.status || '').toLowerCase())
      );
      const applyFreeTrial = requestedFreeTrial && (admin || !alreadyHadPriorSub);
      const startAtUnix = applyFreeTrial
        ? Math.floor(Date.now() / 1000) + FREE_TRIAL_DAYS * 24 * 60 * 60
        : undefined;

      const planKey: RazorpayPlanKey =
        requestedPlanTier === 'pro'
          ? billingCycle === 'annual'
            ? 'pro_annual'
            : requestedFounding
              ? 'pro_founding_monthly'
              : 'pro_monthly'
          : billingCycle === 'annual'
            ? 'annual'
            : requestedFounding
              ? 'founding_monthly'
              : 'monthly';
      const pricingTier: RazorpayPricingTier = requestedFounding ? 'founding' : 'regular';
      const amountInr = getPlanAmountInr(planKey);

      let rzpSub: RazorpaySubApiResponse;
      let planId: string;
      try {
        planId = await ensureRazorpayPlanId(supabase, planKey, creds.mode);
        rzpSub = await razorpayRequest<RazorpaySubApiResponse>('/subscriptions', {
          method: 'POST',
          body: {
            plan_id: planId,
            total_count: billingCycle === 'annual' ? 10 : 60,
            quantity: 1,
            customer_notify: 1,
            ...(startAtUnix ? { start_at: startAtUnix } : {}),
            notes: {
              vendorId,
              vendorName: String(vendor.name || 'Storefront').slice(0, 80),
              ownerUid: user.uid,
              planTier: requestedPlanTier,
              billingCycle,
              pricingTier,
              freeTrialDays: String(applyFreeTrial ? FREE_TRIAL_DAYS : 0),
              customerEmail,
              customerPhone,
            },
          },
        });
      } catch (rzpErr) {
        if (reservedFoundingSlot) {
          await setFoundingVendorSlotStatus(supabase, vendorId, 'released');
        }
        throw rzpErr;
      }

      const subscriptionId = String(rzpSub.id || '').trim();
      if (!subscriptionId) {
        if (reservedFoundingSlot) {
          await setFoundingVendorSlotStatus(supabase, vendorId, 'released');
        }
        throw new Error(
          'Razorpay did not return a subscription ID. Ensure Razorpay Subscriptions is enabled on your account.'
        );
      }

      if (reservedFoundingSlot) {
        await claimFoundingVendorSlotAtomic(supabase, vendorId, subscriptionId);
      }

      const now = new Date().toISOString();
      const trialEndsAt =
        applyFreeTrial && startAtUnix ? new Date(startAtUnix * 1000).toISOString() : undefined;
      const currentPeriodEnd =
        typeof rzpSub.current_end === 'number' && rzpSub.current_end > 0
          ? new Date(rzpSub.current_end * 1000).toISOString()
          : undefined;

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
        pricingTier,
        amountInr,
        freeTrialDays: applyFreeTrial ? FREE_TRIAL_DAYS : 0,
        trialEndsAt,
        currentPeriodEnd,
        paidCount: Number(rzpSub.paid_count || 0),
        status: String(rzpSub.status || 'created').toLowerCase(),
        mode: creds.mode,
        nextChargeAt: rzpSub.charge_at
          ? new Date(rzpSub.charge_at * 1000).toISOString()
          : trialEndsAt,
        createdAt: now,
        updatedAt: now,
      };

      await upsertSubscriptionRecord(supabase, record);

      res.status(201).json({
        subscriptionId: record.subscriptionId,
        planId: record.planId,
        shortUrl: record.shortUrl,
        keyId: creds.keyId,
        status: record.status,
        mode: creds.mode,
        amountInr: record.amountInr,
        billingCycle: record.billingCycle,
        pricingTier: record.pricingTier,
        freeTrialDays: record.freeTrialDays,
        trialEndsAt: record.trialEndsAt,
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

      const existing = await getSubscriptionById(supabase, subscriptionId);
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

      const razorpayLive = await isRazorpayLiveSettingEnabled(supabase);
      if (!razorpayLive && !signatureVerified) {
        return res.status(503).json({
          error:
            'Online plan payments are currently turned off. Existing subscriptions can only be verified with a valid Razorpay payment signature.',
          razorpayLive: false,
        });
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
        paidCount:
          typeof rzpSub.paid_count === 'number'
            ? rzpSub.paid_count
            : existing.paidCount || 0,
        currentPeriodEnd:
          typeof rzpSub.current_end === 'number' && rzpSub.current_end > 0
            ? new Date(rzpSub.current_end * 1000).toISOString()
            : existing.currentPeriodEnd,
        nextChargeAt: rzpSub.charge_at
          ? new Date(rzpSub.charge_at * 1000).toISOString()
          : existing.nextChargeAt,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      const activated = ENTITLED_SUB_STATUSES.has(liveStatus) || signatureVerified;
      const targetTier = await resolveSubscriptionTargetPlanTier(supabase, updatedRecord);
      const planLabel = targetTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan';

      res.json({
        subscription: updatedRecord,
        status: liveStatus,
        activated,
        vendorId: updatedRecord.vendorId,
        planTier: targetTier,
        message: activated
          ? `${planLabel} activated via Razorpay (${updatedRecord.billingCycle === 'monthly' ? 'Monthly Auto-Pay' : 'Annual'})!`
          : `Current Razorpay subscription status: ${liveStatus.toUpperCase()}. Complete payment to activate ${planLabel}.`,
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

      const existing = await getSubscriptionById(supabase, subscriptionId);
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
        paidCount:
          typeof rzpSub.paid_count === 'number'
            ? rzpSub.paid_count
            : existing.paidCount || 0,
        currentPeriodEnd:
          typeof rzpSub.current_end === 'number' && rzpSub.current_end > 0
            ? new Date(rzpSub.current_end * 1000).toISOString()
            : existing.currentPeriodEnd,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      const keptUntilEnd = hasActivePaidPeriodRemaining(updatedRecord);
      res.json({
        subscription: updatedRecord,
        status: nextStatus,
        message: keptUntilEnd
          ? 'Razorpay recurring auto-pay has been cancelled. Your Business Plan stays active until the end of your already-paid billing period.'
          : 'Razorpay subscription cancelled and storefront reverted to the Free Plan.',
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to cancel Razorpay subscription.');
    }
  });

  // =========================================================================
  // 6. ONE-TIME PRODUCT PAYMENT GATEWAY (SEPARATE RAZORPAY ACCOUNT)
  // =========================================================================
  router.get('/payments/razorpay/store-eligibility/:vendorId', async (_req, res) => {
    const creds = getRazorpayProductsCredentials();
    return res.json({
      razorpayAvailable: false,
      configured: creds.configured,
      razorpayLive: false,
      mode: creds.mode,
      keyId: null,
    });
  });

  // =========================================================================
  // 7. ONE-TIME PRODUCT PAYMENT GATEWAY: CREATE ORDER (PENDING SEPARATE PG SETUP)
  // =========================================================================
  router.post('/payments/razorpay/create-order', async (_req, res) => {
    return res.status(403).json({
      error:
        'Direct product checkout via the separate Products Razorpay gateway is not enabled yet. Subscriptions and Product Payments are kept strictly separate.',
      razorpayLive: false,
    });
  });


  // =========================================================================
  // 8. ONE-TIME PRODUCT PAYMENT GATEWAY: VERIFY ORDER (USES SEPARATE PRODUCTS KEYS)
  // =========================================================================
  router.post('/payments/razorpay/verify-order', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('rzp-verify-order-ip', clientIp),
        15 * 60,
        20
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many payment verification attempts. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds,
        });
      }

      const creds = getRazorpayProductsCredentials();
      if (!creds.configured) {
        return res.status(503).json({
          error:
            'Products Razorpay Payment Gateway is not configured on the server yet (RAZORPAY_PRODUCTS_KEY_ID / RAZORPAY_PRODUCTS_KEY_SECRET).',
        });
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const orderId = sanitizeId(body.orderId);
      const razorpayOrderId = sanitizeId(body.razorpayOrderId || body.razorpay_order_id);
      const razorpayPaymentId = sanitizeId(body.razorpayPaymentId || body.razorpay_payment_id);
      const razorpaySignature = String(
        body.razorpaySignature || body.razorpay_signature || ''
      ).trim();
      const suppliedOrderRef = String(
        body.orderRef || body.orderToken || body.reference || ''
      ).trim();

      if (!orderId && !razorpayOrderId) {
        return res.status(400).json({ error: 'orderId or razorpayOrderId is required.' });
      }

      const existing = await getPgOrderByIdOrRzpId(supabase, orderId, razorpayOrderId);
      if (!existing) {
        return res.status(404).json({ error: 'Payment order record not found.' });
      }

      // Require caller to be signed in as the order owner (or admin), OR supply the order's own reference token
      let isAuthorizedCaller = false;
      try {
        const rawAuth = req.headers.authorization;
        const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
        if (authHeader && authHeader.startsWith('Bearer ') && deps.verifyFirebaseIdToken) {
          const decoded = await deps.verifyFirebaseIdToken(authHeader.slice('Bearer '.length).trim());
          if (isRootAdmin(decoded)) {
            isAuthorizedCaller = true;
          } else {
            const callerEmail = String(decoded.email || '').trim().toLowerCase();
            const orderEmail = String(existing.customerEmail || '').trim().toLowerCase();
            if (callerEmail && orderEmail && callerEmail === orderEmail) {
              isAuthorizedCaller = true;
            } else if (existing.bookingId) {
              const { data: bkRow } = await supabase
                .from('bookings')
                .select('customer_id, vendor_owner_id')
                .eq('id', existing.bookingId)
                .maybeSingle();
              if (
                bkRow &&
                (String(bkRow.customer_id || '') === decoded.uid ||
                  String(bkRow.vendor_owner_id || '') === decoded.uid)
              ) {
                isAuthorizedCaller = true;
              }
            }
          }
        }
      } catch {
        // Fall through to order reference token check
      }

      if (!isAuthorizedCaller && suppliedOrderRef && existing.orderRef) {
        const expectedBuf = crypto.createHash('sha256').update(existing.orderRef.trim()).digest();
        const suppliedBuf = crypto.createHash('sha256').update(suppliedOrderRef).digest();
        if (crypto.timingSafeEqual(expectedBuf, suppliedBuf)) {
          isAuthorizedCaller = true;
        }
      }

      if (!isAuthorizedCaller) {
        return res.status(403).json({
          error: 'Sign in as the order owner or provide the matching order reference to verify this order.',
        });
      }

      let signatureValid = false;
      if (razorpayPaymentId || razorpaySignature) {
        if (!razorpayPaymentId || !razorpaySignature) {
          return res.status(400).json({
            error: 'Both razorpay_payment_id and razorpay_signature are required for verification.',
          });
        }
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

      const rzpOrder = await razorpayProductsRequest<RazorpayOrderApiResponse>(
        `/orders/${encodeURIComponent(existing.razorpayOrderId)}`,
        { method: 'GET' }
      );

      let paymentCaptured = false;
      if (razorpayPaymentId) {
        try {
          const rzpPay = await razorpayProductsRequest<RazorpayPaymentApiResponse>(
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

      await upsertPgOrderRecord(supabase, updated);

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
  // 9A. SUBSCRIPTIONS RAZORPAY WEBHOOK ONLY (Account #1: RAZORPAY_WEBHOOK_SECRET)
  // =========================================================================
  const handleRazorpaySubscriptionWebhook: MicroHandler = async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      if (!creds.webhookSecret) {
        return res.status(503).json({
          error:
            'RAZORPAY_WEBHOOK_SECRET is not configured on the server. Set RAZORPAY_WEBHOOK_SECRET in your environment variables (never reuse RAZORPAY_KEY_SECRET).',
        });
      }

      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader : '';
      const rawBody =
        typeof req.rawBody === 'string' && req.rawBody.length > 0
          ? req.rawBody
          : typeof req.body === 'string'
            ? req.body
            : '';

      if (!rawBody) {
        return res.status(400).json({ error: 'Raw webhook request body is missing.' });
      }

      if (!verifyRazorpayHmac(rawBody, signature, creds.webhookSecret)) {
        return res.status(401).json({ error: 'Invalid Razorpay subscription webhook signature.' });
      }

      const payload = (
        typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(rawBody)
      ) as Record<string, unknown>;
      const event = String(payload.event || '').trim();
      const entityPayload = (payload.payload || {}) as Record<string, unknown>;
      const supabase = getSupabase();

      // Strictly handle ONLY subscription.* lifecycle events on this webhook
      if (event.startsWith('subscription.')) {
        const subWrap = (entityPayload.subscription || {}) as Record<string, unknown>;
        const subEntity = (subWrap.entity || {}) as Record<string, unknown>;
        const payWrap = (entityPayload.payment || {}) as Record<string, unknown>;
        const payEntity = (payWrap.entity || {}) as Record<string, unknown>;

        const subscriptionId = sanitizeId(subEntity.id);
        if (!subscriptionId) {
          return res.status(200).json({ ok: true, ignored: true });
        }

        const existing = await getSubscriptionById(supabase, subscriptionId);
        if (!existing) {
          return res.status(200).json({ ok: true, ignored: true });
        }

        const nextStatus = String(
          subEntity.status ||
            (event === 'subscription.cancelled'
              ? 'cancelled'
              : event === 'subscription.expired'
                ? 'expired'
                : event === 'subscription.halted'
                  ? 'halted'
                  : event === 'subscription.completed'
                    ? 'completed'
                    : event === 'subscription.activated' || event === 'subscription.charged'
                      ? 'active'
                      : event === 'subscription.authenticated'
                        ? 'authenticated'
                        : existing.status)
        ).toLowerCase();

        const paidCountFromSub =
          typeof subEntity.paid_count === 'number'
            ? subEntity.paid_count
            : event === 'subscription.charged'
              ? (existing.paidCount || 0) + 1
              : existing.paidCount || 0;

        const currentPeriodEnd =
          typeof subEntity.current_end === 'number' && subEntity.current_end > 0
            ? new Date(subEntity.current_end * 1000).toISOString()
            : existing.currentPeriodEnd;

        const updatedRecord: RazorpaySubscriptionRecord = {
          ...existing,
          status: nextStatus,
          razorpayPaymentId: payEntity.id ? String(payEntity.id) : existing.razorpayPaymentId,
          paidCount: paidCountFromSub,
          currentPeriodEnd,
          nextChargeAt:
            typeof subEntity.charge_at === 'number'
              ? new Date(subEntity.charge_at * 1000).toISOString()
              : existing.nextChargeAt,
          lastWebhookEvent: event,
          updatedAt: new Date().toISOString(),
        };

        await upsertSubscriptionRecord(supabase, updatedRecord);
        await syncVendorPlanFromSubscription(supabase, updatedRecord);
        return res.status(200).json({ ok: true, handled: 'subscription', status: nextStatus });
      }

      return res.status(200).json({ ok: true, ignored: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to process Razorpay subscription webhook.');
    }
  };

  // =========================================================================
  // 9B. PRODUCTS PAYMENT GATEWAY WEBHOOK ONLY (Account #2: RAZORPAY_PRODUCTS_WEBHOOK_SECRET)
  // =========================================================================
  const handleRazorpayProductsWebhook: MicroHandler = async (req, res) => {
    try {
      const creds = getRazorpayProductsCredentials();
      if (!creds.webhookSecret) {
        return res.status(503).json({
          error:
            'RAZORPAY_PRODUCTS_WEBHOOK_SECRET is not configured on the server. Set RAZORPAY_PRODUCTS_WEBHOOK_SECRET for your separate Products Razorpay gateway.',
        });
      }

      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader : '';
      const rawBody =
        typeof req.rawBody === 'string' && req.rawBody.length > 0
          ? req.rawBody
          : typeof req.body === 'string'
            ? req.body
            : '';

      if (!rawBody) {
        return res.status(400).json({ error: 'Raw webhook request body is missing.' });
      }

      if (!verifyRazorpayHmac(rawBody, signature, creds.webhookSecret)) {
        return res.status(401).json({ error: 'Invalid Razorpay products webhook signature.' });
      }

      const payload = (
        typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(rawBody)
      ) as Record<string, unknown>;
      const event = String(payload.event || '').trim();
      const entityPayload = (payload.payload || {}) as Record<string, unknown>;
      const supabase = getSupabase();

      // Strictly handle ONLY one-time product payment events on this webhook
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
        void paidInr;

        // Storefront / BOX & BITE product orders
        if (razorpayOrderId || noteOrderId) {
          const existing = await getPgOrderByIdOrRzpId(supabase, noteOrderId, razorpayOrderId);
          if (existing) {
            const updated: RazorpayPgOrderRecord = {
              ...existing,
              razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
              status: 'paid',
              lastWebhookEvent: event,
              updatedAt: new Date().toISOString(),
            };
            await upsertPgOrderRecord(supabase, updated);
            await syncBookingPaidStatus(supabase, updated);
            return res.status(200).json({ ok: true, handled: 'order', status: 'paid' });
          }
        }
      }

      return res.status(200).json({ ok: true, ignored: true });
    } catch (err) {
      handleApiError(res, err, 'Failed to process Razorpay products webhook.');
    }
  };

  router.post('/subscriptions/razorpay/webhook', handleRazorpaySubscriptionWebhook);
  router.post('/payments/razorpay/webhook', handleRazorpayProductsWebhook);
}
