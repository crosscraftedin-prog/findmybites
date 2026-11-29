import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cashfreeRequest,
  getCashfreeCredentials,
  resolveSafeOrigin,
  sanitizeEmail,
  sanitizeId,
  sanitizePhone,
  verifyCashfreeWebhookSignature,
  type CashfreeMicroRouterLike,
} from './cashfreeSubscriptionApi.ts';
import { verifyMysteryBoxOrderFromCashfreeWebhook } from './mysteryBoxApi.ts';

interface MicroRes {
  headersSent?: boolean;
  status: (code: number) => MicroRes;
  json: (payload: unknown) => unknown;
}

export interface CashfreeOrdersDeps {
  getSupabase: () => SupabaseClient;
  mediaBucket: string;
  adminEmail: string;
  handleApiError: (res: MicroRes, err: unknown, fallback: string) => unknown;
}

export type CashfreeOrderSource = 'storefront' | 'box_and_bite';

export interface CashfreePgOrderRecord {
  orderId: string;
  cfOrderId?: string;
  paymentSessionId?: string;
  source: CashfreeOrderSource;
  vendorId?: string;
  vendorName?: string;
  bookingId?: string;
  orderRef?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amountInr: number;
  status: string;
  mode: 'sandbox' | 'production';
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

interface CashfreePgOrderApiResponse {
  cf_order_id?: string | number;
  order_id?: string;
  order_status?: string;
  order_amount?: number;
  payment_session_id?: string;
}

const PG_ORDERS_OBJECT = 'payments/cashfree-orders.json';

// Owned store brand patterns eligible for the platform's Cashfree Payment Gateway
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
    const { data } = await supabase
      .from('users')
      .select('uid')
      .ilike('email', adminEmail);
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

async function checkVendorCashfreeEligibility(
  supabase: SupabaseClient,
  vendorId: string,
  adminEmail: string
): Promise<{
  eligible: boolean;
  vendorName: string;
}> {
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
      (item as Record<string, unknown>).id === '__fmb_ordering_config__' &&
      typeof (item as Record<string, unknown>).label === 'string'
    ) {
      try {
        const parsed = JSON.parse((item as Record<string, unknown>).label as string) as {
          config?: { cashfreeEnabled?: boolean };
        };
        if (parsed?.config?.cashfreeEnabled === true) {
          return { eligible: true, vendorName };
        }
      } catch {
        // ignore malformed config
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

async function readPgOrdersStore(
  supabase: SupabaseClient,
  bucket: string
): Promise<CashfreePgOrderRecord[]> {
  try {
    const { data, error } = await supabase.storage.from(bucket).download(PG_ORDERS_OBJECT);
    if (error || !data) return [];
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as CashfreePgOrderRecord[]) : [];
  } catch {
    return [];
  }
}

async function writePgOrdersStore(
  supabase: SupabaseClient,
  bucket: string,
  records: CashfreePgOrderRecord[]
): Promise<void> {
  const payload = Buffer.from(JSON.stringify(records, null, 2), 'utf8');
  const { error } = await supabase.storage.from(bucket).upload(PG_ORDERS_OBJECT, payload, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(`Failed to persist Cashfree order records: ${error.message}`);
  }
}

async function upsertPgOrderRecord(
  supabase: SupabaseClient,
  bucket: string,
  record: CashfreePgOrderRecord
): Promise<void> {
  const existing = await readPgOrdersStore(supabase, bucket);
  const idx = existing.findIndex((r) => r.orderId === record.orderId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  await writePgOrdersStore(supabase, bucket, existing.slice(0, 3000));
}

async function syncBookingPaidStatus(
  supabase: SupabaseClient,
  record: CashfreePgOrderRecord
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
    const refTag = record.cfOrderId ? `CF-${record.cfOrderId}` : record.orderId;
    const paidMarker = `Cashfree PAID (${refTag})`;
    const nextNotes = prevNotes.includes('Cashfree PAID')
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
    console.warn('[Cashfree Booking Sync Note]:', err instanceof Error ? err.message : err);
  }
}

export function registerCashfreeOrderRoutes(
  router: CashfreeMicroRouterLike,
  deps: CashfreeOrdersDeps
): void {
  const { getSupabase, mediaBucket, adminEmail, handleApiError } = deps;

  // 1. Public store eligibility check (returns no secrets, no owner UIDs)
  router.get('/payments/cashfree/store-eligibility/:vendorId', async (req, res) => {
    try {
      const creds = getCashfreeCredentials();
      const vendorId = sanitizeId(req.params.vendorId);
      if (!vendorId) {
        return res.json({ cashfreeAvailable: false, configured: creds.configured, mode: creds.mode });
      }
      if (!creds.configured) {
        return res.json({ cashfreeAvailable: false, configured: false, mode: creds.mode });
      }
      const supabase = getSupabase();
      const { eligible } = await checkVendorCashfreeEligibility(supabase, vendorId, adminEmail);
      res.json({
        cashfreeAvailable: eligible,
        configured: creds.configured,
        mode: creds.mode,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to check Cashfree eligibility.');
    }
  });

  // 2. Create a one-time Cashfree Payment Gateway order (UPI / GPay / PhonePe / QR / Cards / NetBanking)
  router.post('/payments/cashfree/create-order', async (req, res) => {
    try {
      const creds = getCashfreeCredentials();
      if (!creds.configured) {
        return res.status(503).json({
          error:
            'Cashfree Payment Gateway is not configured on the server yet. Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY in environment variables.',
          needsSetup: true,
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const source: CashfreeOrderSource =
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
        const eligibility = await checkVendorCashfreeEligibility(supabase, vendorId, adminEmail);
        if (!eligibility.eligible) {
          return res.status(403).json({
            error:
              'Online Cashfree checkout is only enabled for FindMyBites official stores. Please use direct UPI or Pay on Delivery for this partner.',
          });
        }
        vendorName = eligibility.vendorName || String(body.vendorName || 'Storefront').slice(0, 80);
      }

      const customerName = String(body.customerName || 'FindMyBites Customer')
        .trim()
        .slice(0, 80);
      const customerPhone = sanitizePhone(body.customerPhone);
      const customerEmail = sanitizeEmail(body.customerEmail) || 'orders@findmybites.com';

      if (!customerPhone) {
        return res.status(400).json({
          error: 'Please enter a valid 10-digit Indian mobile number to pay online via Cashfree.',
        });
      }

      const bookingId = sanitizeId(body.bookingId);
      const orderRef = String(body.orderRef || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 32);
      const prefix = source === 'box_and_bite' ? 'fmb_bb' : 'fmb_st';
      const rand = crypto.randomBytes(4).toString('hex');
      const orderId = `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, 45);
      const customerId = `cust_${customerPhone}_${crypto.randomBytes(2).toString('hex')}`;

      const origin = resolveSafeOrigin(req);
      const returnUrl = `${origin}/?cf_order_id=${encodeURIComponent(orderId)}&cf_source=${encodeURIComponent(source)}`;

      const orderNote = String(
        body.note || `${vendorName}${orderRef ? ` (${orderRef})` : ''}`
      )
        .trim()
        .slice(0, 120);

      const cfData = await cashfreeRequest<CashfreePgOrderApiResponse>('/orders', {
        method: 'POST',
        body: {
          order_id: orderId,
          order_amount: amountInr,
          order_currency: 'INR',
          customer_details: {
            customer_id: customerId,
            customer_name: customerName || 'FindMyBites Customer',
            customer_email: customerEmail,
            customer_phone: customerPhone,
          },
          order_meta: {
            return_url: returnUrl,
          },
          order_note: orderNote,
        },
      });

      const paymentSessionId = String(cfData.payment_session_id || '').trim();
      if (!paymentSessionId) {
        throw new Error('Cashfree did not return a payment session ID. Please check your Payment Gateway credentials.');
      }

      const now = new Date().toISOString();
      const record: CashfreePgOrderRecord = {
        orderId,
        cfOrderId: cfData.cf_order_id ? String(cfData.cf_order_id) : undefined,
        paymentSessionId,
        source,
        ...(vendorId ? { vendorId } : {}),
        vendorName,
        ...(bookingId ? { bookingId } : {}),
        ...(orderRef ? { orderRef } : {}),
        customerName,
        customerEmail,
        customerPhone,
        amountInr,
        status: String(cfData.order_status || 'ACTIVE').toUpperCase(),
        mode: creds.mode,
        createdAt: now,
        updatedAt: now,
      };

      await upsertPgOrderRecord(supabase, mediaBucket, record);

      res.status(201).json({
        orderId: record.orderId,
        cfOrderId: record.cfOrderId,
        paymentSessionId: record.paymentSessionId,
        status: record.status,
        mode: creds.mode,
        amountInr: record.amountInr,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to create Cashfree payment order.');
    }
  });

  // 3. Server-authoritative payment verification against Cashfree GET /pg/orders/{order_id}
  router.post('/payments/cashfree/verify-order', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const orderId = sanitizeId(body.orderId);
      if (!orderId) {
        return res.status(400).json({ error: 'orderId is required.' });
      }

      const supabase = getSupabase();
      const records = await readPgOrdersStore(supabase, mediaBucket);
      const existing = records.find((r) => r.orderId === orderId);
      if (!existing) {
        return res.status(404).json({ error: 'Payment order record not found.' });
      }

      const cfData = await cashfreeRequest<CashfreePgOrderApiResponse>(
        `/orders/${encodeURIComponent(orderId)}`,
        { method: 'GET' }
      );

      const liveStatus = String(cfData.order_status || existing.status || 'ACTIVE').toUpperCase();
      const liveAmount = Number(cfData.order_amount || 0);
      const amountValid = liveAmount + 0.5 >= existing.amountInr;
      const paid = liveStatus === 'PAID' && amountValid;

      const updated: CashfreePgOrderRecord = {
        ...existing,
        cfOrderId: cfData.cf_order_id ? String(cfData.cf_order_id) : existing.cfOrderId,
        status: liveStatus,
        updatedAt: new Date().toISOString(),
      };

      await upsertPgOrderRecord(supabase, mediaBucket, updated);

      if (paid) {
        await syncBookingPaidStatus(supabase, updated);
      }

      res.json({
        paid,
        status: liveStatus,
        orderId: updated.orderId,
        cfOrderId: updated.cfOrderId,
        amountInr: updated.amountInr,
        source: updated.source,
        vendorName: updated.vendorName,
        orderRef: updated.orderRef,
        message: paid
          ? `Payment of ₹${updated.amountInr.toLocaleString('en-IN')} verified via Cashfree (${updated.cfOrderId ? `Ref CF-${updated.cfOrderId}` : updated.orderId})!`
          : `Current Cashfree payment status: ${liveStatus}. Complete payment to confirm your order.`,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to verify Cashfree payment.');
    }
  });

  // 4. Cashfree Payment Gateway Webhook (HMAC-SHA256 verified against rawBody)
  router.post('/payments/cashfree/webhook', async (req, res) => {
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
      const orderObj = (data.order || {}) as Record<string, unknown>;
      const paymentObj = (data.payment || {}) as Record<string, unknown>;

      const orderId = sanitizeId(orderObj.order_id || data.order_id);
      if (!orderId) {
        // Cashfree test webhook pings may not include a live order_id
        return res.status(200).json({ ok: true, ignored: true });
      }

      const paymentStatus = String(
        paymentObj.payment_status ||
          orderObj.order_status ||
          (eventType === 'PAYMENT_SUCCESS_WEBHOOK' ? 'SUCCESS' : '')
      ).toUpperCase();
      const isPaid =
        paymentStatus === 'SUCCESS' ||
        paymentStatus === 'PAID' ||
        eventType === 'PAYMENT_SUCCESS_WEBHOOK';
      const cfRef = String(
        paymentObj.cf_payment_id || orderObj.cf_order_id || ''
      ).trim();
      const paidAmount = Number(paymentObj.payment_amount || orderObj.order_amount || 0);

      const supabase = getSupabase();

      // A. Settle Mystery Box orders (`mbo-*`) in the background
      if (orderId.startsWith('mbo-')) {
        if (isPaid) {
          await verifyMysteryBoxOrderFromCashfreeWebhook(
            supabase,
            mediaBucket,
            orderId,
            cfRef ? `CF-${cfRef}` : orderId,
            paidAmount
          );
        }
        return res.status(200).json({ ok: true, handled: 'mystery_box', status: isPaid ? 'PAID' : paymentStatus });
      }

      // B. Settle Storefront / BOX & BITE orders
      const records = await readPgOrdersStore(supabase, mediaBucket);
      const existing = records.find((r) => r.orderId === orderId);
      if (!existing) {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const nextStatus = isPaid ? 'PAID' : paymentStatus || existing.status;
      const updated: CashfreePgOrderRecord = {
        ...existing,
        cfOrderId: cfRef || existing.cfOrderId,
        status: nextStatus,
        lastWebhookEvent: eventType || 'WEBHOOK_UPDATE',
        updatedAt: new Date().toISOString(),
      };

      await upsertPgOrderRecord(supabase, mediaBucket, updated);
      if (isPaid) {
        await syncBookingPaidStatus(supabase, updated);
      }

      res.status(200).json({ ok: true, status: nextStatus });
    } catch (err) {
      handleApiError(res, err, 'Failed to process Cashfree payment webhook.');
    }
  });
}
