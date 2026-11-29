import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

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

export interface CashfreeMicroRouterLike {
  get: (path: string, ...handlers: MicroHandler[]) => void;
  post: (path: string, ...handlers: MicroHandler[]) => void;
}

export interface CashfreeSubscriptionDeps {
  getSupabase: () => SupabaseClient;
  requireAuth: MicroHandler;
  isRootAdmin: (user?: DecodedUser) => boolean;
  mediaBucket: string;
  handleApiError: (res: MicroRes, err: unknown, fallback: string) => unknown;
}

export type CashfreeBillingCycle = 'monthly' | 'annual';

export interface CashfreeSubscriptionRecord {
  subscriptionId: string;
  cfSubscriptionId?: string;
  subsSessionId?: string;
  authLink?: string;
  vendorId: string;
  vendorName: string;
  ownerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingCycle: CashfreeBillingCycle;
  amountInr: number;
  status: string;
  mode: 'sandbox' | 'production';
  nextScheduleDate?: string;
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

const CASHFREE_API_VERSION = '2025-01-01';
const SUBSCRIPTIONS_OBJECT = 'subscriptions/cashfree-subscriptions.json';

// Server-authoritative Business Plan pricing in INR (matches SAAS_PLANS in src/data/vendors.ts)
export const BUSINESS_PLAN_PRICING_INR: Record<CashfreeBillingCycle, number> = {
  monthly: 499,
  annual: 4990,
};

// Cashfree subscription statuses that indicate an authorized/active recurring mandate
const ENTITLED_STATUSES = new Set([
  'ACTIVE',
  'BANK_APPROVAL_PENDING',
  'AUTHENTICATED',
]);

// Cashfree subscription statuses that indicate cancellation/termination
const TERMINATED_STATUSES = new Set([
  'CANCELLED',
  'CUSTOMER_CANCELLED',
  'EXPIRED',
  'COMPLETED',
  'LINK_EXPIRED',
  'FAILED',
]);

export function getCashfreeCredentials() {
  const appId = (process.env.CASHFREE_APP_ID || '').trim();
  const secretKey = (process.env.CASHFREE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.CASHFREE_WEBHOOK_SECRET || secretKey).trim();
  const envRaw = (process.env.CASHFREE_ENV || 'sandbox').trim().toLowerCase();
  const mode: 'sandbox' | 'production' =
    envRaw === 'production' || envRaw === 'prod' || envRaw === 'live' ? 'production' : 'sandbox';
  const baseUrl =
    mode === 'production'
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg';

  return {
    appId,
    secretKey,
    webhookSecret,
    mode,
    baseUrl,
    configured: Boolean(appId && secretKey),
  };
}

export function isCashfreeConfigured(): boolean {
  return getCashfreeCredentials().configured;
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

export function resolveSafeOrigin(req: { headers: Record<string, string | string[] | undefined> }): string {
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && !appUrl.includes('MY_APP_URL') && /^https?:\/\//i.test(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader && /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }
  const protoRaw = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoRaw === 'string' && (protoRaw === 'http' || protoRaw === 'https')
      ? protoRaw
      : 'https';
  const hostRaw = req.headers['x-forwarded-host'] || req.headers.host;
  const host = typeof hostRaw === 'string' ? hostRaw.trim() : '';
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    return `${proto}://${host}`;
  }
  return 'https://www.findmybites.com';
}

async function readSubscriptionsStore(
  supabase: SupabaseClient,
  bucket: string
): Promise<CashfreeSubscriptionRecord[]> {
  try {
    const { data, error } = await supabase.storage.from(bucket).download(SUBSCRIPTIONS_OBJECT);
    if (error || !data) return [];
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as CashfreeSubscriptionRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeSubscriptionsStore(
  supabase: SupabaseClient,
  bucket: string,
  records: CashfreeSubscriptionRecord[]
): Promise<void> {
  const payload = Buffer.from(JSON.stringify(records, null, 2), 'utf8');
  const { error } = await supabase.storage.from(bucket).upload(SUBSCRIPTIONS_OBJECT, payload, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(`Failed to persist subscription records: ${error.message}`);
  }
}

async function upsertSubscriptionRecord(
  supabase: SupabaseClient,
  bucket: string,
  record: CashfreeSubscriptionRecord
): Promise<void> {
  const existing = await readSubscriptionsStore(supabase, bucket);
  const idx = existing.findIndex((r) => r.subscriptionId === record.subscriptionId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  await writeSubscriptionsStore(supabase, bucket, existing.slice(0, 2000));
}

export async function cashfreeRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const creds = getCashfreeCredentials();
  if (!creds.configured) {
    throw Object.assign(
      new Error(
        'Cashfree Subscriptions is not configured yet. Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Settings -> Secrets.'
      ),
      { status: 503 }
    );
  }

  const resp = await fetch(`${creds.baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': creds.appId,
      'x-client-secret': creds.secretKey,
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { message: text };
    }
  }

  if (!resp.ok) {
    const cfMsg =
      typeof parsed.message === 'string' && parsed.message.trim()
        ? parsed.message.trim()
        : `Cashfree API error (${resp.status})`;
    const cfCode =
      typeof parsed.code === 'string' && parsed.code.trim() ? ` [${parsed.code.trim()}]` : '';
    throw Object.assign(new Error(`${cfMsg}${cfCode}`), {
      status: resp.status >= 400 && resp.status < 500 ? 400 : 502,
    });
  }

  return parsed as T;
}

async function syncVendorPlanFromSubscription(
  supabase: SupabaseClient,
  record: CashfreeSubscriptionRecord
): Promise<void> {
  const normalizedStatus = String(record.status || '').toUpperCase();
  if (ENTITLED_STATUSES.has(normalizedStatus)) {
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
  } else if (TERMINATED_STATUSES.has(normalizedStatus)) {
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

export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string,
  signature: string,
  secret: string
): boolean {
  if (!rawBody || !timestamp || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}${rawBody}`)
    .digest('base64');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

interface CashfreeSubApiResponse {
  subscription_id?: string;
  cf_subscription_id?: string;
  subscription_session_id?: string;
  subscription_status?: string;
  next_schedule_date?: string;
  authorisation_details?: {
    authorization_status?: string;
  };
  authorization_details?: {
    authorization_status?: string;
  };
  subscription_meta?: {
    return_url?: string;
  };
  plan_details?: {
    plan_amount?: number;
  };
  auth_link?: string;
}

export function registerCashfreeSubscriptionRoutes(
  router: CashfreeMicroRouterLike,
  deps: CashfreeSubscriptionDeps
): void {
  const { getSupabase, requireAuth, isRootAdmin, mediaBucket, handleApiError } = deps;

  // 1. Public capability & pricing check (zero secrets returned)
  router.get('/subscriptions/cashfree/config', async (_req, res) => {
    const creds = getCashfreeCredentials();
    res.json({
      configured: creds.configured,
      mode: creds.mode,
      currency: 'INR',
      plans: {
        monthlyInr: BUSINESS_PLAN_PRICING_INR.monthly,
        annualInr: BUSINESS_PLAN_PRICING_INR.annual,
      },
    });
  });

  // 2. Fetch latest Cashfree subscription status for a vendor storefront
  router.get('/subscriptions/cashfree/vendor/:vendorId', requireAuth, async (req, res) => {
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

      const records = await readSubscriptionsStore(supabase, mediaBucket);
      const latest = records.find((r) => r.vendorId === vendorId) || null;
      const creds = getCashfreeCredentials();

      res.json({
        configured: creds.configured,
        mode: creds.mode,
        vendorPlanTier: vendor.plan_tier,
        monthlyAutoPay: Boolean(vendor.monthly_auto_pay),
        subscription: latest,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to fetch subscription details.');
    }
  });

  // 3. Create a Cashfree Subscription (Monthly Auto-Pay or Yearly) for a vendor
  router.post('/subscriptions/cashfree/create', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const creds = getCashfreeCredentials();

      if (!creds.configured) {
        return res.status(503).json({
          error:
            'Cashfree Payments is not configured on the server yet. Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Settings -> Secrets.',
          needsSetup: true,
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const vendorId = sanitizeId(body.vendorId);
      const billingCycle: CashfreeBillingCycle =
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
        return res.status(403).json({ error: 'You do not have permission to manage billing for this storefront.' });
      }

      const customerName = String(body.customerName || user.name || vendor.name || 'FindMyBites Vendor')
        .trim()
        .slice(0, 80);
      const customerEmail = sanitizeEmail(body.customerEmail || user.email);
      const customerPhone = sanitizePhone(body.customerPhone || vendor.whatsapp_number);

      if (!customerEmail) {
        return res.status(400).json({ error: 'Please provide a valid email address for billing receipts.' });
      }
      if (!customerPhone) {
        return res.status(400).json({ error: 'Please provide a valid 10-digit Indian mobile number for UPI/eNACH auto-pay.' });
      }

      const amountInr = BUSINESS_PLAN_PRICING_INR[billingCycle];
      const planId =
        billingCycle === 'annual' ? 'fmb_biz_annual_4990' : 'fmb_biz_monthly_499';
      const planName =
        billingCycle === 'annual'
          ? 'FindMyBites Business Annual'
          : 'FindMyBites Business Monthly';

      // Ensure the reusable Cashfree Plan exists (idempotent: ignore if already created)
      try {
        await cashfreeRequest('/plans', {
          method: 'POST',
          body: {
            plan_id: planId,
            plan_name: planName,
            plan_type: 'PERIODIC',
            plan_currency: 'INR',
            plan_recurring_amount: amountInr,
            plan_max_amount: amountInr,
            plan_max_cycles: billingCycle === 'annual' ? 10 : 60,
            plan_intervals: 1,
            plan_interval_type: billingCycle === 'annual' ? 'YEAR' : 'MONTH',
            plan_note:
              billingCycle === 'annual'
                ? 'FindMyBites Business Plan Annual'
                : 'FindMyBites Business Plan Monthly',
          },
        });
      } catch (planErr) {
        const msg = planErr instanceof Error ? planErr.message.toLowerCase() : '';
        const alreadyExists =
          msg.includes('already exist') ||
          msg.includes('duplicate') ||
          msg.includes('exists');
        if (!alreadyExists) {
          console.warn('[Cashfree Plan Create Note]:', planErr instanceof Error ? planErr.message : planErr);
        }
      }

      const formatIstIso = (date: Date): string => {
        const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
        const d = new Date(istMs);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
          d.getUTCHours()
        )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`;
      };

      const shortVendor = vendorId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'store';
      const rand = crypto.randomBytes(4).toString('hex');
      const subscriptionId = `fmb_${shortVendor}_${Date.now().toString(36)}_${rand}`.slice(0, 48);

      const origin = resolveSafeOrigin(req);
      const returnUrl = `${origin}/?cf_sub_id=${encodeURIComponent(subscriptionId)}&vendor_id=${encodeURIComponent(vendorId)}`;

      // First period is collected during mandate authorization (authorization_amount_refund: false);
      // schedule first recurring auto-debit 1 month (or 1 year) later in IST (+05:30)
      const firstCharge = new Date();
      if (billingCycle === 'annual') {
        firstCharge.setFullYear(firstCharge.getFullYear() + 1);
      } else {
        firstCharge.setMonth(firstCharge.getMonth() + 1);
      }
      const expiry = new Date();
      expiry.setFullYear(expiry.getFullYear() + 5);

      const cfPayload = {
        subscription_id: subscriptionId,
        customer_details: {
          customer_name: customerName,
          customer_email: customerEmail,
          customer_phone: customerPhone,
        },
        plan_details: {
          plan_id: planId,
        },
        authorization_details: {
          authorization_amount: amountInr,
          authorization_amount_refund: false,
          payment_methods: ['upi', 'card', 'enach'],
        },
        subscription_meta: {
          return_url: returnUrl,
          notification_channel: ['EMAIL', 'SMS'],
        },
        subscription_expiry_time: formatIstIso(expiry),
        subscription_first_charge_time: formatIstIso(firstCharge),
        subscription_note: `Storefront ${String(vendor.name || vendorId).slice(0, 60)}`,
      };

      const cfData = await cashfreeRequest<CashfreeSubApiResponse>('/subscriptions', {
        method: 'POST',
        body: cfPayload,
      });

      const subsSessionId = String(cfData.subscription_session_id || '').trim();
      if (!subsSessionId) {
        throw new Error('Cashfree did not return a subscription session ID. Check Cashfree Subscriptions activation on your merchant account.');
      }

      const now = new Date().toISOString();
      const record: CashfreeSubscriptionRecord = {
        subscriptionId,
        cfSubscriptionId: cfData.cf_subscription_id ? String(cfData.cf_subscription_id) : undefined,
        subsSessionId,
        authLink: cfData.auth_link ? String(cfData.auth_link) : undefined,
        vendorId,
        vendorName: String(vendor.name || 'Storefront'),
        ownerUid: user.uid,
        customerName,
        customerEmail,
        customerPhone,
        billingCycle,
        amountInr,
        status: String(cfData.subscription_status || 'INITIALIZED').toUpperCase(),
        mode: creds.mode,
        nextScheduleDate: cfData.next_schedule_date,
        createdAt: now,
        updatedAt: now,
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, record);

      res.status(201).json({
        subscriptionId: record.subscriptionId,
        cfSubscriptionId: record.cfSubscriptionId,
        subsSessionId: record.subsSessionId,
        authLink: record.authLink,
        status: record.status,
        mode: creds.mode,
        amountInr: record.amountInr,
        billingCycle: record.billingCycle,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create Cashfree subscription.');
    }
  });

  // 4. Verify a Cashfree Subscription directly with Cashfree API & activate Business Plan
  router.post('/subscriptions/cashfree/verify', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);

      const body = (req.body || {}) as Record<string, unknown>;
      const subscriptionId = sanitizeId(body.subscriptionId);
      if (!subscriptionId) {
        return res.status(400).json({ error: 'subscriptionId is required.' });
      }

      const records = await readSubscriptionsStore(supabase, mediaBucket);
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

      const cfData = await cashfreeRequest<CashfreeSubApiResponse>(
        `/subscriptions/${encodeURIComponent(subscriptionId)}`,
        { method: 'GET' }
      );

      const liveStatus = String(cfData.subscription_status || existing.status || 'INITIALIZED').toUpperCase();
      const updatedRecord: CashfreeSubscriptionRecord = {
        ...existing,
        cfSubscriptionId: cfData.cf_subscription_id
          ? String(cfData.cf_subscription_id)
          : existing.cfSubscriptionId,
        status: liveStatus,
        nextScheduleDate: cfData.next_schedule_date || existing.nextScheduleDate,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      const activated = ENTITLED_STATUSES.has(liveStatus);

      res.json({
        subscription: updatedRecord,
        status: liveStatus,
        activated,
        vendorId: updatedRecord.vendorId,
        message: activated
          ? `Business Plan activated via Cashfree (${updatedRecord.billingCycle === 'monthly' ? 'Monthly Auto-Pay' : 'Annual'})!`
          : `Current Cashfree subscription status: ${liveStatus}. Complete mandate authorization to activate Business Plan.`,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to verify Cashfree subscription.');
    }
  });

  // 5. Cancel recurring auto-pay subscription in Cashfree
  router.post('/subscriptions/cashfree/cancel', requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);

      const body = (req.body || {}) as Record<string, unknown>;
      const subscriptionId = sanitizeId(body.subscriptionId);
      if (!subscriptionId) {
        return res.status(400).json({ error: 'subscriptionId is required.' });
      }

      const records = await readSubscriptionsStore(supabase, mediaBucket);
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

      const cfData = await cashfreeRequest<CashfreeSubApiResponse>(
        `/subscriptions/${encodeURIComponent(subscriptionId)}/manage`,
        {
          method: 'POST',
          body: {
            subscription_id: subscriptionId,
            action: 'CANCEL',
          },
        }
      );

      const nextStatus = String(cfData.subscription_status || 'CANCELLED').toUpperCase();
      const updatedRecord: CashfreeSubscriptionRecord = {
        ...existing,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      res.json({
        subscription: updatedRecord,
        status: nextStatus,
        message: 'Cashfree recurring auto-pay has been cancelled.',
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to cancel Cashfree subscription.');
    }
  });

  // 6. Cashfree Webhook endpoint (HMAC-SHA256 verified against rawBody)
  router.post('/subscriptions/cashfree/webhook', async (req, res) => {
    try {
      const creds = getCashfreeCredentials();
      if (!creds.webhookSecret) {
        return res.status(503).json({ error: 'Cashfree webhook secret is not configured.' });
      }

      const sigHeader = req.headers['x-webhook-signature'];
      const tsHeader = req.headers['x-webhook-timestamp'];
      const signature = typeof sigHeader === 'string' ? sigHeader : '';
      const timestamp = typeof tsHeader === 'string' ? tsHeader : '';
      const rawBody =
        typeof req.rawBody === 'string' && req.rawBody.length > 0
          ? req.rawBody
          : typeof req.body === 'string'
            ? req.body
            : '';

      if (!verifyCashfreeWebhookSignature(rawBody, timestamp, signature, creds.webhookSecret)) {
        return res.status(401).json({ error: 'Invalid Cashfree webhook signature.' });
      }

      const payload = (req.body || {}) as Record<string, unknown>;
      const eventType = String(payload.type || '').trim();
      const data = (payload.data || {}) as Record<string, unknown>;
      const subDetails = (data.subscription_details || data) as Record<string, unknown>;
      const subscriptionId = sanitizeId(
        subDetails.subscription_id || data.subscription_id
      );

      if (!subscriptionId) {
        // Cashfree test webhooks may ping without a real subscription_id
        return res.status(200).json({ ok: true, ignored: true });
      }

      const supabase = getSupabase();
      const records = await readSubscriptionsStore(supabase, mediaBucket);
      const existing = records.find((r) => r.subscriptionId === subscriptionId);
      if (!existing) {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const nextStatus = String(
        subDetails.subscription_status ||
          data.subscription_status ||
          (eventType === 'SUBSCRIPTION_CANCELLED' ? 'CANCELLED' : existing.status)
      ).toUpperCase();

      const updatedRecord: CashfreeSubscriptionRecord = {
        ...existing,
        cfSubscriptionId: subDetails.cf_subscription_id
          ? String(subDetails.cf_subscription_id)
          : existing.cfSubscriptionId,
        status: nextStatus,
        nextScheduleDate:
          typeof subDetails.next_schedule_date === 'string'
            ? subDetails.next_schedule_date
            : existing.nextScheduleDate,
        lastWebhookEvent: eventType || 'WEBHOOK_UPDATE',
        updatedAt: new Date().toISOString(),
      };

      await upsertSubscriptionRecord(supabase, mediaBucket, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);

      res.status(200).json({ ok: true, status: nextStatus });
    } catch (err) {
      handleApiError(res, err, 'Failed to process Cashfree webhook.');
    }
  });
}
