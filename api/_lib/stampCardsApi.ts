import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ApiRequest,
  ApiResponse,
  MicroRouter,
  RouteHandler,
} from './supabaseApi.ts';
import {
  checkServerlessRateLimit,
  extractClientIp,
  hashRateLimitKey,
} from './rateLimit.ts';
import { findPhoneOrContactMatch } from './contactFilter.ts';
import { getCafeShopPlan } from '../../src/data/vendors.ts';
import { STAMP_POLICY_VERSION } from '../../src/data/legalPoliciesContent.ts';

export const DEFAULT_STAMP_RETENTION_MONTHS = 12;
export const STAMP_BILLING_GRACE_DAYS = 7;

export type StampCardAccessSource =
  | 'admin_pilot'
  | 'business_plan'
  | 'grace_period'
  | 'paused_billing'
  | 'none';

export interface StampCardAccessInfo {
  source: StampCardAccessSource;
  canManage: boolean;
  canStampAndJoin: boolean;
  canCustomersViewCards: boolean;
  graceEndsAt: string | null;
  graceDaysRemaining: number | null;
  subscriptionStatus: string | null;
}

export type DecodedUser = NonNullable<ApiRequest['user']>;

export interface StampCardsRouteDeps {
  getSupabase: () => SupabaseClient;
  requireAuth: RouteHandler;
  requireAdmin: RouteHandler;
  isRootAdmin: (user: DecodedUser | undefined) => boolean;
  handleApiError: (res: ApiResponse, err: unknown, fallback: string) => void;
  recordAdminAuditLog: (
    supabase: SupabaseClient,
    actor: DecodedUser | undefined,
    entry: {
      action: string;
      targetType: string;
      targetId: string;
      targetLabel?: string;
      details?: string;
    }
  ) => Promise<void>;
}

interface VendorStampRow {
  id: string;
  slug: string;
  name: string;
  owner_id: string | null;
  status: string | null;
  is_demo: boolean | null;
  plan_tier?: string | null;
  custom_links: unknown;
}

interface LoyaltyCardRow {
  id: string;
  vendor_id: string;
  name: string;
  stamps_required: number;
  reward_text: string;
  min_minutes_between_stamps?: number | null;
  max_stamps_per_day?: number | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface LoyaltyMemberRow {
  id: string;
  card_id: string;
  vendor_id?: string | null;
  name?: string | null;
  phone_hash?: string | null;
  phone_last4?: string | null;
  token_hash?: string | null;
  stamps?: number | null;
  current_stamps?: number | null;
  stamps_count?: number | null;
  last_stamp_at?: string | null;
  consent_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

const GENERIC_URL_RE =
  /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|in|co|net|org|io|app|me|ly|link|shop|store|site|xyz|biz|info)\b)/i;

const CARD_TOKEN_PARAM_RE = /^[A-Za-z0-9_-]{20,128}$/;

export function isStampCardsEnabled(): boolean {
  return String(process.env.STAMP_CARDS_ENABLED || '').trim().toLowerCase() === 'true';
}

function getStampsPhoneHashSecret(): string | null {
  const secret = String(process.env.STAMPS_PHONE_HASH_SECRET || '').trim();
  return secret.length > 0 ? secret : null;
}

function stripControlChars(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeIndianMobile(raw: unknown): { digits10: string; last4: string } | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return {
    digits10: digits,
    last4: digits.slice(-4),
  };
}

function hashPhoneNumber(digits10: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(digits10).digest('hex');
}

function generateCardToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

function hashCardToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sanitizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 8 || cleaned.length > 120) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(cleaned)) return null;
  return cleaned;
}

function readMemberStamps(row: LoyaltyMemberRow | Record<string, unknown> | null | undefined): number {
  if (!row) return 0;
  const r = row as Record<string, unknown>;
  const val = r.stamps ?? r.current_stamps ?? r.stamps_count ?? r.new_stamps ?? 0;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function hasStampCardsFlagOnVendor(vendor: VendorStampRow | null | undefined): boolean {
  if (!vendor || !Array.isArray(vendor.custom_links)) return false;
  for (const item of vendor.custom_links) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.id !== '__fmb_ordering_config__') continue;
    const raw = typeof rec.url === 'string' ? rec.url : typeof rec.title === 'string' ? rec.title : '';
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return parsed.stampCardsEnabled === true;
    } catch {
      return false;
    }
  }
  return false;
}

function checkTextNoPhoneOrLinks(text: string): string | null {
  if (findPhoneOrContactMatch(text)) {
    return 'Phone numbers and contact handles are not allowed here.';
  }
  if (GENERIC_URL_RE.test(text)) {
    return 'Links and website URLs are not allowed here.';
  }
  return null;
}

function serializeCard(card: LoyaltyCardRow) {
  return {
    id: card.id,
    vendorId: card.vendor_id,
    name: card.name,
    stampsRequired: Number(card.stamps_required) || 5,
    rewardText: card.reward_text,
    minMinutesBetweenStamps:
      card.min_minutes_between_stamps !== null && card.min_minutes_between_stamps !== undefined
        ? Number(card.min_minutes_between_stamps)
        : 60,
    maxStampsPerDay:
      card.max_stamps_per_day !== null && card.max_stamps_per_day !== undefined
        ? Number(card.max_stamps_per_day)
        : 1,
    isActive: card.is_active !== false,
    createdAt: card.created_at || null,
    updatedAt: card.updated_at || null,
  };
}

function extractFirstRpcRecord(data: unknown): Record<string, unknown> {
  if (Array.isArray(data)) {
    const first = data[0];
    if (first && typeof first === 'object') return first as Record<string, unknown>;
    if (typeof first === 'string') return { status: first };
    return {};
  }
  if (data && typeof data === 'object') {
    return data as Record<string, unknown>;
  }
  if (typeof data === 'string') {
    return { status: data };
  }
  return {};
}

async function callRpcWithSignatures(
  supabase: SupabaseClient,
  fnName: string,
  candidates: Array<Record<string, unknown>>
): Promise<{ data: unknown; error: { code?: string; message?: string } | null }> {
  let lastResult: { data: unknown; error: { code?: string; message?: string } | null } = {
    data: null,
    error: { code: 'PGRST202', message: 'Function signature mismatch' },
  };
  for (const args of candidates) {
    const res = await supabase.rpc(fnName, args);
    lastResult = {
      data: res.data,
      error: res.error ? { code: res.error.code, message: res.error.message } : null,
    };
    if (!res.error) {
      return lastResult;
    }
    if (res.error.code !== 'PGRST202') {
      return lastResult;
    }
  }
  return lastResult;
}

type AwardStatus = 'ok' | 'duplicate' | 'too_soon' | 'daily_limit' | 'card_full' | 'not_found';

function normalizeAwardStatus(raw: unknown): AwardStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'ok' || s === 'awarded' || s === 'stamped' || s === 'success') return 'ok';
  if (s === 'duplicate' || s === 'idempotent' || s === 'already_processed') return 'duplicate';
  if (s === 'too_soon' || s === 'cooldown' || s === 'rate_limited') return 'too_soon';
  if (s === 'daily_limit' || s === 'daily_cap' || s === 'max_daily') return 'daily_limit';
  if (s === 'card_full' || s === 'full' || s === 'reward_ready' || s === 'complete') return 'card_full';
  if (s === 'not_found' || s === 'missing_member') return 'not_found';
  return 'ok';
}

function awardStatusMessage(status: AwardStatus): string {
  switch (status) {
    case 'ok':
      return 'Stamp added.';
    case 'duplicate':
      return 'This stamp was already recorded.';
    case 'too_soon':
      return 'Too soon since the last stamp for this customer.';
    case 'daily_limit':
      return 'Daily stamp limit reached for this customer.';
    case 'card_full':
      return 'Card is already full. Redeem the reward first.';
    case 'not_found':
      return 'No member found for this phone number.';
  }
}

async function fetchVendorById(
  supabase: SupabaseClient,
  vendorId: string
): Promise<VendorStampRow | null> {
  const { data, error } = await supabase
    .from('vendors')
    .select('id, slug, name, owner_id, status, is_demo, plan_tier, custom_links')
    .eq('id', vendorId)
    .maybeSingle();
  if (error || !data) return null;
  return data as VendorStampRow;
}

async function fetchVendorBySlug(
  supabase: SupabaseClient,
  vendorSlug: string
): Promise<VendorStampRow | null> {
  const cleanSlug = vendorSlug.trim().toLowerCase();
  if (!cleanSlug || cleanSlug.length > 140) return null;
  const { data, error } = await supabase
    .from('vendors')
    .select('id, slug, name, owner_id, status, is_demo, plan_tier, custom_links')
    .eq('slug', cleanSlug)
    .maybeSingle();
  if (error || !data) return null;
  return data as VendorStampRow;
}

interface LatestSubscriptionSummary {
  status: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  updated_at: string | null;
}

const GRACE_ELIGIBLE_SUB_STATUSES = new Set([
  'pending',
  'halted',
  'cancelled',
  'completed',
  'expired',
]);

async function fetchLatestVendorSubscription(
  supabase: SupabaseClient,
  vendorId: string
): Promise<LatestSubscriptionSummary | null> {
  const { data, error } = await supabase
    .from('razorpay_subscriptions')
    .select('status, current_period_end, trial_ends_at, updated_at')
    .eq('vendor_id', vendorId)
    .order('updated_at', { ascending: false })
    .limit(1);
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as LatestSubscriptionSummary;
}

function computeGraceWindow(sub: LatestSubscriptionSummary): {
  inGrace: boolean;
  graceEndsAt: string | null;
  graceDaysRemaining: number | null;
} {
  const candidates = [sub.current_period_end, sub.trial_ends_at]
    .map((iso) => (iso ? Date.parse(iso) : Number.NaN))
    .filter((ms) => Number.isFinite(ms));
  if (candidates.length === 0) {
    return { inGrace: false, graceEndsAt: null, graceDaysRemaining: null };
  }
  const referenceMs = Math.max(...candidates);
  const graceMs = STAMP_BILLING_GRACE_DAYS * 24 * 60 * 60 * 1000;
  const graceEndsMs = referenceMs + graceMs;
  const nowMs = Date.now();
  if (nowMs < graceEndsMs) {
    const remainingDays = Math.max(1, Math.ceil((graceEndsMs - nowMs) / (24 * 60 * 60 * 1000)));
    return {
      inGrace: true,
      graceEndsAt: new Date(graceEndsMs).toISOString(),
      graceDaysRemaining: remainingDays,
    };
  }
  return {
    inGrace: false,
    graceEndsAt: new Date(graceEndsMs).toISOString(),
    graceDaysRemaining: 0,
  };
}

async function resolveStampCardAccess(
  supabase: SupabaseClient,
  vendor: VendorStampRow,
  existingCard?: LoyaltyCardRow | null
): Promise<StampCardAccessInfo> {
  // 1. Admin pilot override always grants full access (for free 30-day physical-shop pilots)
  if (hasStampCardsFlagOnVendor(vendor)) {
    return {
      source: 'admin_pilot',
      canManage: true,
      canStampAndJoin: true,
      canCustomersViewCards: true,
      graceEndsAt: null,
      graceDaysRemaining: null,
      subscriptionStatus: null,
    };
  }

  const normalizedPlan = String(vendor.plan_tier || 'free').trim().toLowerCase();
  const hasLoyaltyPlan = normalizedPlan === 'pro';
  const latestSub = await fetchLatestVendorSubscription(supabase, vendor.id);
  const subStatus = latestSub?.status ? String(latestSub.status).trim().toLowerCase() : null;

  // 2. Active Cafe & Shop Plan (plan_tier === 'pro')
  if (hasLoyaltyPlan) {
    if (latestSub && (subStatus === 'pending' || subStatus === 'halted')) {
      const grace = computeGraceWindow(latestSub);
      if (grace.inGrace) {
        return {
          source: 'grace_period',
          canManage: true,
          canStampAndJoin: true,
          canCustomersViewCards: true,
          graceEndsAt: grace.graceEndsAt,
          graceDaysRemaining: grace.graceDaysRemaining,
          subscriptionStatus: subStatus,
        };
      }
      return {
        source: 'paused_billing',
        canManage: true,
        canStampAndJoin: false,
        canCustomersViewCards: true,
        graceEndsAt: grace.graceEndsAt,
        graceDaysRemaining: 0,
        subscriptionStatus: subStatus,
      };
    }

    return {
      source: 'business_plan',
      canManage: true,
      canStampAndJoin: true,
      canCustomersViewCards: true,
      graceEndsAt: null,
      graceDaysRemaining: null,
      subscriptionStatus: subStatus,
    };
  }

  // 3. Previously had a Stamp Card (lapsed Cafe & Shop plan or ended pilot):
  //    7-day grace window if their subscription recently lapsed, then soft-lock
  const card = existingCard !== undefined ? existingCard : await fetchCardForVendor(supabase, vendor.id);
  if (card && latestSub && subStatus && GRACE_ELIGIBLE_SUB_STATUSES.has(subStatus)) {
    const grace = computeGraceWindow(latestSub);
    if (grace.inGrace) {
      return {
        source: 'grace_period',
        canManage: true,
        canStampAndJoin: true,
        canCustomersViewCards: true,
        graceEndsAt: grace.graceEndsAt,
        graceDaysRemaining: grace.graceDaysRemaining,
        subscriptionStatus: subStatus,
      };
    }
  }

  if (card) {
    return {
      source: 'paused_billing',
      canManage: true,
      canStampAndJoin: false,
      canCustomersViewCards: true,
      graceEndsAt: null,
      graceDaysRemaining: 0,
      subscriptionStatus: subStatus,
    };
  }

  // 4. Free Plan or Business Plan (Home Bakers/Caterers/Events) without Cafe & Shop Plan or pilot
  return {
    source: 'none',
    canManage: false,
    canStampAndJoin: false,
    canCustomersViewCards: false,
    graceEndsAt: null,
    graceDaysRemaining: null,
    subscriptionStatus: subStatus,
  };
}

async function fetchCardForVendor(
  supabase: SupabaseClient,
  vendorId: string
): Promise<LoyaltyCardRow | null> {
  const { data, error } = await supabase
    .from('loyalty_cards')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as LoyaltyCardRow;
}

function sanitizePostgrestSearchTerm(raw: string): string {
  return raw.replace(/[,%()'"\\]/g, '').trim().slice(0, 60);
}

export async function runStampRetentionPurge(
  supabase: SupabaseClient,
  actor: { uid: string; email: string; source: 'cron' | 'admin' },
  recordAdminAuditLog?: StampCardsRouteDeps['recordAdminAuditLog']
): Promise<{
  ok: true;
  retentionMonths: number;
  cutoffIso: string;
  purgedMembersCount: number;
}> {
  const { data: leadRow } = await supabase
    .from('site_settings')
    .select('site_keywords')
    .eq('id', 'lead_controls')
    .maybeSingle();
  let retentionMonths = DEFAULT_STAMP_RETENTION_MONTHS;
  if (typeof leadRow?.site_keywords === 'string' && leadRow.site_keywords.trim()) {
    try {
      const parsed = JSON.parse(leadRow.site_keywords) as Record<string, unknown>;
      const m = Math.round(Number(parsed.stampRetentionMonths));
      if (Number.isFinite(m) && m >= 1 && m <= 60) {
        retentionMonths = m;
      }
    } catch {
      // use default
    }
  }

  const cutoff = new Date();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - retentionMonths);
  const cutoffIso = cutoff.toISOString();

  let purgedMembersCount = 0;
  const BATCH_SIZE = 100;
  const MAX_BATCHES = 25;

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data: inactiveRows, error: queryErr } = await supabase
      .from('loyalty_members')
      .select('id')
      .or(`last_stamp_at.lt.${cutoffIso},and(last_stamp_at.is.null,created_at.lt.${cutoffIso})`)
      .limit(BATCH_SIZE);

    if (queryErr) {
      console.error('[StampCards retention purge query error]', queryErr.code || 'unknown');
      break;
    }

    const memberIds = Array.isArray(inactiveRows)
      ? inactiveRows
          .map((r) => String((r as { id?: unknown }).id || '').trim())
          .filter(Boolean)
      : [];

    if (memberIds.length === 0) {
      break;
    }

    const { error: eventsDelErr } = await supabase
      .from('loyalty_events')
      .delete()
      .in('member_id', memberIds);
    if (eventsDelErr) {
      console.error('[StampCards retention purge events error]', eventsDelErr.code || 'unknown');
      break;
    }

    const { error: membersDelErr } = await supabase
      .from('loyalty_members')
      .delete()
      .in('id', memberIds);
    if (membersDelErr) {
      console.error('[StampCards retention purge members error]', membersDelErr.code || 'unknown');
      break;
    }

    purgedMembersCount += memberIds.length;
    if (memberIds.length < BATCH_SIZE) {
      break;
    }
  }

  if (purgedMembersCount > 0 && recordAdminAuditLog) {
    try {
      await recordAdminAuditLog(
        supabase,
        { uid: actor.uid, email: actor.email },
        {
          action: 'stamps_retention_purged',
          targetType: 'loyalty_members',
          targetId: 'retention_purge',
          targetLabel: 'Stamp Cards Retention Purge',
          details: `source=${actor.source} · retentionMonths=${retentionMonths} · purgedMembers=${purgedMembersCount}`,
        }
      );
    } catch {
      // ignore audit write errors in cron
    }
  }

  return {
    ok: true,
    retentionMonths,
    cutoffIso,
    purgedMembersCount,
  };
}

export function registerStampCardsRoutes(router: MicroRouter, deps: StampCardsRouteDeps): void {
  const { getSupabase, requireAuth, isRootAdmin, recordAdminAuditLog } = deps;

  const requireMasterSwitch: RouteHandler = (_req, res, next) => {
    if (!isStampCardsEnabled()) {
      return res.status(404).json({ error: 'Not found.' });
    }
    return next();
  };

  async function resolveOwnerVendorAndGate(
    req: ApiRequest,
    res: ApiResponse,
    mode: 'overview' | 'manage' | 'stamp_write' = 'manage'
  ): Promise<{ supabase: SupabaseClient; vendor: VendorStampRow; access: StampCardAccessInfo } | null> {
    const vendorId = String(req.params.vendorId || '').trim();
    if (!vendorId || vendorId.length > 120) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return null;
    }
    const supabase = getSupabase();
    const vendor = await fetchVendorById(supabase, vendorId);
    if (!vendor) {
      res.status(404).json({ error: 'Not found.' });
      return null;
    }
    const user = req.user;
    if (!user || (!isRootAdmin(user) && vendor.owner_id !== user.uid)) {
      res.status(403).json({ error: 'You do not have permission to manage this business.' });
      return null;
    }
    const access = await resolveStampCardAccess(supabase, vendor);
    const cafePlan = getCafeShopPlan();
    const cafePriceSummary = `${cafePlan.name} (₹${cafePlan.pricesByCurrency.INR}/mo · Founding ₹${cafePlan.foundingMonthlyInr ?? 249}/mo · ₹${cafePlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN')}/yr)`;
    if (mode === 'manage' && !access.canManage) {
      res.status(403).json({
        error: `Upgrade to the ${cafePriceSummary} to use Digital Stamp Cards.`,
      });
      return null;
    }
    if (mode === 'stamp_write' && !access.canStampAndJoin) {
      const status = access.source === 'paused_billing' ? 402 : 403;
      const msg =
        access.source === 'paused_billing'
          ? `Stamp card is paused because your ${cafePlan.name} needs renewal. Renew your ${cafePlan.name} to resume adding stamps.`
          : `Upgrade to the ${cafePriceSummary} to activate Digital Stamp Cards.`;
      res.status(status).json({ error: msg });
      return null;
    }
    return { supabase, vendor, access };
  }

  // =========================================================================
  // OWNER ROUTES (/api/db/stamps/mine/:vendorId...)
  // =========================================================================

  // 1. GET /stamps/mine/:vendorId — active card + stats + billing access state
  router.get('/stamps/mine/:vendorId', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const ctx = await resolveOwnerVendorAndGate(req, res, 'overview');
      if (!ctx) return;
      const { supabase, vendor, access } = ctx;

      if (!access.canManage) {
        return res.json({
          vendor: { id: vendor.id, name: vendor.name, slug: vendor.slug },
          access,
          card: null,
          stats: { members: 0, stampsThisWeek: 0, rewardsRedeemed: 0 },
        });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card) {
        return res.json({
          vendor: { id: vendor.id, name: vendor.name, slug: vendor.slug },
          access,
          card: null,
          stats: { members: 0, stampsThisWeek: 0, rewardsRedeemed: 0 },
        });
      }

      const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [membersRes, weekEventsRes, redeemEventsRes] = await Promise.all([
        supabase
          .from('loyalty_members')
          .select('id', { count: 'exact', head: true })
          .eq('card_id', card.id),
        supabase
          .from('loyalty_events')
          .select('id, event_type, delta')
          .eq('card_id', card.id)
          .gte('created_at', weekAgoIso),
        supabase
          .from('loyalty_events')
          .select('id', { count: 'exact', head: true })
          .eq('card_id', card.id)
          .in('event_type', ['redeem', 'redeemed', 'reward_redeemed']),
      ]);

      let stampsThisWeek = 0;
      if (Array.isArray(weekEventsRes.data)) {
        for (const ev of weekEventsRes.data as Array<{ event_type?: string; delta?: number }>) {
          const evType = String(ev.event_type || '').toLowerCase();
          if (evType === 'stamp' || evType === 'award' || evType === 'stamp_awarded') {
            stampsThisWeek += 1;
          } else if (evType === 'void' || evType === 'void_stamp' || evType === 'stamp_voided') {
            stampsThisWeek = Math.max(0, stampsThisWeek - 1);
          }
        }
      }

      return res.json({
        vendor: { id: vendor.id, name: vendor.name, slug: vendor.slug },
        access,
        card: serializeCard(card),
        stats: {
          members: membersRes.count ?? 0,
          stampsThisWeek,
          rewardsRedeemed: redeemEventsRes.count ?? 0,
        },
      });
    } catch (err) {
      console.error('[StampCards GET /mine error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not load stamp card details.' });
    }
  });

  // 2. PUT /stamps/mine/:vendorId/card — create or edit the single active card
  router.put('/stamps/mine/:vendorId/card', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const ctx = await resolveOwnerVendorAndGate(req, res, 'stamp_write');
      if (!ctx) return;
      const { supabase, vendor } = ctx;

      const body = (req.body || {}) as Record<string, unknown>;
      const name = stripControlChars(String(body.name || ''));
      const rewardText = stripControlChars(String(body.reward_text ?? body.rewardText ?? ''));
      const stampsRequired = Math.round(Number(body.stamps_required ?? body.stampsRequired));
      const minMinutesRaw =
        body.min_minutes_between_stamps ?? body.minMinutesBetweenStamps ?? 60;
      const minMinutesBetweenStamps = Math.round(Number(minMinutesRaw));
      const maxPerDayRaw = body.max_stamps_per_day ?? body.maxStampsPerDay ?? 1;
      const maxStampsPerDay = Math.round(Number(maxPerDayRaw));
      const isActive =
        body.is_active !== undefined
          ? body.is_active === true
          : body.isActive !== undefined
            ? body.isActive === true
            : true;

      if (name.length < 2 || name.length > 80) {
        return res.status(400).json({ error: 'Card name must be between 2 and 80 characters.' });
      }
      if (rewardText.length < 3 || rewardText.length > 140) {
        return res.status(400).json({ error: 'Reward text must be between 3 and 140 characters.' });
      }
      const nameBlock = checkTextNoPhoneOrLinks(name);
      if (nameBlock) {
        return res.status(400).json({ error: `Card name: ${nameBlock}` });
      }
      const rewardBlock = checkTextNoPhoneOrLinks(rewardText);
      if (rewardBlock) {
        return res.status(400).json({ error: `Reward text: ${rewardBlock}` });
      }
      if (!Number.isFinite(stampsRequired) || stampsRequired < 3 || stampsRequired > 20) {
        return res.status(400).json({ error: 'Stamps required must be a whole number between 3 and 20.' });
      }
      if (
        !Number.isFinite(minMinutesBetweenStamps) ||
        minMinutesBetweenStamps < 0 ||
        minMinutesBetweenStamps > 1440
      ) {
        return res
          .status(400)
          .json({ error: 'Cooldown between stamps must be between 0 and 1440 minutes.' });
      }
      if (!Number.isFinite(maxStampsPerDay) || maxStampsPerDay < 1 || maxStampsPerDay > 10) {
        return res.status(400).json({ error: 'Max stamps per day must be between 1 and 10.' });
      }

      const existing = await fetchCardForVendor(supabase, vendor.id);
      if (existing) {
        if (stampsRequired < Number(existing.stamps_required || 0)) {
          const { data: membersData, error: membersErr } = await supabase
            .from('loyalty_members')
            .select('stamps')
            .eq('card_id', existing.id)
            .order('stamps', { ascending: false })
            .limit(1);

          if (membersErr) {
            console.error('[StampCards check max stamps error]', membersErr.code || 'unknown');
            return res.status(500).json({ error: 'Could not verify existing member progress.' });
          }

          const highestStamps =
            Array.isArray(membersData) && membersData.length > 0
              ? readMemberStamps(membersData[0] as LoyaltyMemberRow)
              : 0;

          if (stampsRequired < highestStamps) {
            return res.status(400).json({
              error: `Cannot lower stamps required below ${highestStamps} because an existing customer already has ${highestStamps} stamp${highestStamps === 1 ? '' : 's'}.`,
            });
          }
        }

        const { data: updated, error: updateErr } = await supabase
          .from('loyalty_cards')
          .update({
            name,
            stamps_required: stampsRequired,
            reward_text: rewardText,
            min_minutes_between_stamps: minMinutesBetweenStamps,
            max_stamps_per_day: maxStampsPerDay,
            is_active: isActive,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id)
          .select('*')
          .single();

        if (updateErr || !updated) {
          console.error('[StampCards update card error]', updateErr?.code || 'unknown');
          return res.status(500).json({ error: 'Could not save stamp card.' });
        }

        await recordAdminAuditLog(supabase, req.user, {
          action: 'stamp_card_updated',
          targetType: 'loyalty_cards',
          targetId: existing.id,
          targetLabel: vendor.name,
          details: `vendor=${vendor.id} · stampsRequired=${stampsRequired} · cooldownMins=${minMinutesBetweenStamps} · maxPerDay=${maxStampsPerDay} · active=${isActive}`,
        });

        return res.json({ ok: true, card: serializeCard(updated as LoyaltyCardRow) });
      }

      const { data: created, error: insertErr } = await supabase
        .from('loyalty_cards')
        .insert({
          vendor_id: vendor.id,
          name,
          stamps_required: stampsRequired,
          reward_text: rewardText,
          min_minutes_between_stamps: minMinutesBetweenStamps,
          max_stamps_per_day: maxStampsPerDay,
          is_active: isActive,
        })
        .select('*')
        .single();

      if (insertErr || !created) {
        console.error('[StampCards create card error]', insertErr?.code || 'unknown');
        return res.status(500).json({ error: 'Could not create stamp card.' });
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: 'stamp_card_created',
        targetType: 'loyalty_cards',
        targetId: (created as LoyaltyCardRow).id,
        targetLabel: vendor.name,
        details: `vendor=${vendor.id} · stampsRequired=${stampsRequired} · cooldownMins=${minMinutesBetweenStamps} · maxPerDay=${maxStampsPerDay} · active=${isActive}`,
      });

      return res.status(201).json({ ok: true, card: serializeCard(created as LoyaltyCardRow) });
    } catch (err) {
      console.error('[StampCards PUT /card error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not save stamp card.' });
    }
  });

  // 3. POST /stamps/mine/:vendorId/award — { phone, idempotencyKey }
  router.post('/stamps/mine/:vendorId/award', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const secret = getStampsPhoneHashSecret();
      if (!secret) {
        return res.status(503).json({ error: 'Stamp cards service is temporarily unavailable.' });
      }
      const ctx = await resolveOwnerVendorAndGate(req, res, 'stamp_write');
      if (!ctx) return;
      const { supabase, vendor } = ctx;

      const body = (req.body || {}) as Record<string, unknown>;
      const phone = normalizeIndianMobile(body.phone);
      if (!phone) {
        return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      }
      const idempotencyKey = sanitizeIdempotencyKey(body.idempotencyKey);
      if (!idempotencyKey) {
        return res.status(400).json({ error: 'Missing request key. Please try again.' });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card || card.is_active === false) {
        return res.status(400).json({ error: 'Create and activate a stamp card first.' });
      }

      const phoneHash = hashPhoneNumber(phone.digits10, secret);

      const { data: memberRow, error: memberErr } = await supabase
        .from('loyalty_members')
        .select('id, card_id, name, phone_last4, stamps, last_stamp_at')
        .eq('card_id', card.id)
        .eq('phone_hash', phoneHash)
        .maybeSingle();

      if (memberErr) {
        console.error('[StampCards award member lookup error]', memberErr.code || 'unknown');
        return res.status(500).json({ error: 'Could not process stamp right now.' });
      }

      if (!memberRow) {
        return res.json({
          status: 'not_found' as AwardStatus,
          message: awardStatusMessage('not_found'),
        });
      }

      const member = memberRow as LoyaltyMemberRow;

      const rpcRes = await callRpcWithSignatures(supabase, 'loyalty_award_stamp', [
        {
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_idempotency_key: idempotencyKey,
          p_actor_uid: req.user!.uid,
        },
        {
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_idempotency_key: idempotencyKey,
          p_actor_id: req.user!.uid,
        },
        {
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_idempotency_key: idempotencyKey,
        },
        {
          p_member_id: member.id,
          p_idempotency_key: idempotencyKey,
          p_actor_uid: req.user!.uid,
        },
        {
          p_member_id: member.id,
          p_idempotency_key: idempotencyKey,
          p_actor_id: req.user!.uid,
        },
        {
          p_member_id: member.id,
          p_idempotency_key: idempotencyKey,
        },
      ]);

      if (rpcRes.error) {
        console.error('[StampCards award rpc error]', rpcRes.error.code || 'unknown');
        return res.status(500).json({ error: 'Could not add stamp right now. Please try again.' });
      }

      const parsed = extractFirstRpcRecord(rpcRes.data);
      const status = normalizeAwardStatus(parsed.status ?? parsed.result ?? parsed.outcome ?? 'ok');

      // Re-read member's latest stamp count cleanly (never returning raw phone)
      const { data: refreshed } = await supabase
        .from('loyalty_members')
        .select('id, name, phone_last4, stamps, last_stamp_at')
        .eq('id', member.id)
        .maybeSingle();

      const latest = (refreshed as LoyaltyMemberRow | null) || member;
      const latestStamps =
        parsed.stamps !== undefined || parsed.new_stamps !== undefined
          ? readMemberStamps(parsed)
          : readMemberStamps(latest);

      await recordAdminAuditLog(supabase, req.user, {
        action: 'stamp_award_attempted',
        targetType: 'loyalty_members',
        targetId: member.id,
        targetLabel: vendor.name,
        details: `vendor=${vendor.id} · last4=${phone.last4} · status=${status} · stamps=${latestStamps}/${card.stamps_required}`,
      });

      return res.json({
        status,
        message: awardStatusMessage(status),
        member: {
          id: latest.id,
          name: latest.name || null,
          phoneLast4: latest.phone_last4 || phone.last4,
          stamps: latestStamps,
          stampsRequired: Number(card.stamps_required),
          rewardReady: latestStamps >= Number(card.stamps_required),
          lastStampAt: latest.last_stamp_at || null,
        },
      });
    } catch (err) {
      console.error('[StampCards POST /award error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not add stamp right now.' });
    }
  });

  // 4. POST /stamps/mine/:vendorId/redeem — { memberId, idempotencyKey }
  router.post('/stamps/mine/:vendorId/redeem', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const ctx = await resolveOwnerVendorAndGate(req, res);
      if (!ctx) return;
      const { supabase, vendor } = ctx;

      const body = (req.body || {}) as Record<string, unknown>;
      const memberId = String(body.memberId || '').trim();
      const idempotencyKey = sanitizeIdempotencyKey(body.idempotencyKey);
      if (!memberId || memberId.length > 120) {
        return res.status(400).json({ error: 'Invalid member ID.' });
      }
      if (!idempotencyKey) {
        return res.status(400).json({ error: 'Missing request key. Please try again.' });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card) {
        return res.status(404).json({ error: 'Stamp card not found.' });
      }

      const { data: memberRow, error: memberErr } = await supabase
        .from('loyalty_members')
        .select('id, card_id, name, phone_last4, stamps, last_stamp_at')
        .eq('id', memberId)
        .eq('card_id', card.id)
        .maybeSingle();

      if (memberErr || !memberRow) {
        return res.status(404).json({ error: 'Member not found on this stamp card.' });
      }

      const rpcRes = await callRpcWithSignatures(supabase, 'loyalty_redeem_reward', [
        {
          p_member_id: memberId,
          p_idempotency_key: idempotencyKey,
          p_actor_uid: req.user!.uid,
        },
        {
          p_member_id: memberId,
          p_idempotency_key: idempotencyKey,
          p_actor_id: req.user!.uid,
        },
        {
          p_member_id: memberId,
          p_idempotency_key: idempotencyKey,
        },
        {
          p_card_id: card.id,
          p_member_id: memberId,
          p_idempotency_key: idempotencyKey,
          p_actor_uid: req.user!.uid,
        },
      ]);

      if (rpcRes.error) {
        console.error('[StampCards redeem rpc error]', rpcRes.error.code || 'unknown');
        return res.status(500).json({ error: 'Could not redeem reward right now.' });
      }

      const parsed = extractFirstRpcRecord(rpcRes.data);
      const rawStatus = String(parsed.status ?? parsed.result ?? 'ok').trim().toLowerCase();

      const { data: refreshed } = await supabase
        .from('loyalty_members')
        .select('id, name, phone_last4, stamps, last_stamp_at')
        .eq('id', memberId)
        .maybeSingle();

      const latest = (refreshed as LoyaltyMemberRow | null) || (memberRow as LoyaltyMemberRow);
      const latestStamps = readMemberStamps(latest);

      await recordAdminAuditLog(supabase, req.user, {
        action: 'stamp_reward_redeemed',
        targetType: 'loyalty_members',
        targetId: memberId,
        targetLabel: vendor.name,
        details: `vendor=${vendor.id} · last4=${latest.phone_last4 || '****'} · status=${rawStatus}`,
      });

      if (rawStatus === 'not_enough_stamps' || rawStatus === 'insufficient_stamps' || rawStatus === 'not_ready') {
        return res.status(400).json({
          status: 'not_ready',
          error: 'Customer does not have enough stamps to redeem yet.',
        });
      }

      return res.json({
        ok: true,
        status: rawStatus === 'duplicate' ? 'duplicate' : 'ok',
        message:
          rawStatus === 'duplicate'
            ? 'Reward was already redeemed for this request.'
            : 'Reward redeemed and stamps reset.',
        member: {
          id: latest.id,
          name: latest.name || null,
          phoneLast4: latest.phone_last4 || '****',
          stamps: latestStamps,
          stampsRequired: Number(card.stamps_required),
          rewardReady: latestStamps >= Number(card.stamps_required),
          lastStampAt: latest.last_stamp_at || null,
        },
      });
    } catch (err) {
      console.error('[StampCards POST /redeem error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not redeem reward right now.' });
    }
  });

  // 5. POST /stamps/mine/:vendorId/void-last — { memberId, reason }
  router.post('/stamps/mine/:vendorId/void-last', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const ctx = await resolveOwnerVendorAndGate(req, res);
      if (!ctx) return;
      const { supabase, vendor } = ctx;

      const body = (req.body || {}) as Record<string, unknown>;
      const memberId = String(body.memberId || '').trim();
      const reason = stripControlChars(String(body.reason || 'Cashier undo')).slice(0, 140) || 'Cashier undo';
      if (!memberId || memberId.length > 120) {
        return res.status(400).json({ error: 'Invalid member ID.' });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card) {
        return res.status(404).json({ error: 'Stamp card not found.' });
      }

      const { data: memberRow, error: memberErr } = await supabase
        .from('loyalty_members')
        .select('id, card_id, name, phone_last4, stamps, last_stamp_at')
        .eq('id', memberId)
        .eq('card_id', card.id)
        .maybeSingle();

      if (memberErr || !memberRow) {
        return res.status(404).json({ error: 'Member not found on this stamp card.' });
      }

      const rpcRes = await callRpcWithSignatures(supabase, 'loyalty_void_last_stamp', [
        {
          p_member_id: memberId,
          p_reason: reason,
          p_actor_uid: req.user!.uid,
        },
        {
          p_member_id: memberId,
          p_reason: reason,
          p_actor_id: req.user!.uid,
        },
        {
          p_member_id: memberId,
          p_reason: reason,
        },
        {
          p_card_id: card.id,
          p_member_id: memberId,
          p_reason: reason,
          p_actor_uid: req.user!.uid,
        },
      ]);

      if (rpcRes.error) {
        console.error('[StampCards void-last rpc error]', rpcRes.error.code || 'unknown');
        return res.status(500).json({ error: 'Could not undo the last stamp right now.' });
      }

      const parsed = extractFirstRpcRecord(rpcRes.data);
      const rawStatus = String(parsed.status ?? parsed.result ?? 'ok').trim().toLowerCase();

      const { data: refreshed } = await supabase
        .from('loyalty_members')
        .select('id, name, phone_last4, stamps, last_stamp_at')
        .eq('id', memberId)
        .maybeSingle();

      const latest = (refreshed as LoyaltyMemberRow | null) || (memberRow as LoyaltyMemberRow);
      const latestStamps = readMemberStamps(latest);

      await recordAdminAuditLog(supabase, req.user, {
        action: 'stamp_last_voided',
        targetType: 'loyalty_members',
        targetId: memberId,
        targetLabel: vendor.name,
        details: `vendor=${vendor.id} · last4=${latest.phone_last4 || '****'} · status=${rawStatus} · reason=${reason.slice(0, 80)}`,
      });

      if (rawStatus === 'no_stamp_to_void' || rawStatus === 'empty' || rawStatus === 'nothing_to_void') {
        return res.status(400).json({ error: 'There is no recent stamp to undo for this customer.' });
      }

      return res.json({
        ok: true,
        status: 'ok',
        message: 'Last stamp undone.',
        member: {
          id: latest.id,
          name: latest.name || null,
          phoneLast4: latest.phone_last4 || '****',
          stamps: latestStamps,
          stampsRequired: Number(card.stamps_required),
          rewardReady: latestStamps >= Number(card.stamps_required),
          lastStampAt: latest.last_stamp_at || null,
        },
      });
    } catch (err) {
      console.error('[StampCards POST /void-last error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not undo the last stamp right now.' });
    }
  });

  // 6. GET /stamps/mine/:vendorId/members?page=&q= — paginated list (no phone, no token hash)
  router.get('/stamps/mine/:vendorId/members', requireMasterSwitch, requireAuth, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const ctx = await resolveOwnerVendorAndGate(req, res);
      if (!ctx) return;
      const { supabase, vendor } = ctx;

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card) {
        return res.json({ members: [], page: 1, pageSize: 20, total: 0, totalPages: 1 });
      }

      const rawPage = Number(req.query.page || 1);
      const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(500, Math.floor(rawPage)) : 1;
      const pageSize = 20;
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const q = sanitizePostgrestSearchTerm(String(req.query.q || ''));

      let query = supabase
        .from('loyalty_members')
        .select('id, name, phone_last4, stamps, last_stamp_at, created_at', { count: 'exact' })
        .eq('card_id', card.id);

      if (q) {
        if (/^\d{1,4}$/.test(q)) {
          query = query.or(`phone_last4.ilike.%${q}%,name.ilike.%${q}%`);
        } else {
          query = query.ilike('name', `%${q}%`);
        }
      }

      const { data, count, error } = await query
        .order('last_stamp_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) {
        console.error('[StampCards GET /members error]', error.code || 'unknown');
        return res.status(500).json({ error: 'Could not load members right now.' });
      }

      const total = count ?? 0;
      const members = Array.isArray(data)
        ? (data as LoyaltyMemberRow[]).map((m) => ({
            id: m.id,
            name: m.name || null,
            phoneLast4: m.phone_last4 || '****',
            stamps: readMemberStamps(m),
            lastStampAt: m.last_stamp_at || null,
          }))
        : [];

      return res.json({
        members,
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      });
    } catch (err) {
      console.error('[StampCards GET /members exception]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not load members right now.' });
    }
  });

  // 7. POST /stamps/mine/:vendorId/members/:memberId/resend-link — rotate token, return new link once
  router.post(
    '/stamps/mine/:vendorId/members/:memberId/resend-link',
    requireMasterSwitch,
    requireAuth,
    async (req, res) => {
      res.setHeader?.('Cache-Control', 'no-store');
      try {
        const ctx = await resolveOwnerVendorAndGate(req, res);
        if (!ctx) return;
        const { supabase, vendor } = ctx;

        const memberId = String(req.params.memberId || '').trim();
        if (!memberId || memberId.length > 120) {
          return res.status(400).json({ error: 'Invalid member ID.' });
        }

        const card = await fetchCardForVendor(supabase, vendor.id);
        if (!card) {
          return res.status(404).json({ error: 'Stamp card not found.' });
        }

        const { data: memberRow, error: memberErr } = await supabase
          .from('loyalty_members')
          .select('id, card_id, phone_last4')
          .eq('id', memberId)
          .eq('card_id', card.id)
          .maybeSingle();

        if (memberErr || !memberRow) {
          return res.status(404).json({ error: 'Member not found on this stamp card.' });
        }

        const { rawToken, tokenHash } = generateCardToken();

        const rpcRes = await callRpcWithSignatures(supabase, 'loyalty_rotate_token', [
          {
            p_member_id: memberId,
            p_new_token_hash: tokenHash,
            p_actor_uid: req.user!.uid,
          },
          {
            p_member_id: memberId,
            p_token_hash: tokenHash,
            p_actor_uid: req.user!.uid,
          },
          {
            p_member_id: memberId,
            p_new_token_hash: tokenHash,
            p_actor_id: req.user!.uid,
          },
          {
            p_member_id: memberId,
            p_token_hash: tokenHash,
            p_actor_id: req.user!.uid,
          },
          {
            p_member_id: memberId,
            p_new_token_hash: tokenHash,
          },
          {
            p_member_id: memberId,
            p_token_hash: tokenHash,
          },
        ]);

        if (rpcRes.error) {
          console.error('[StampCards rotate_token rpc error]', rpcRes.error.code || 'unknown');
          return res.status(500).json({ error: 'Could not generate a new card link right now.' });
        }

        const last4 = (memberRow as LoyaltyMemberRow).phone_last4 || '****';
        await recordAdminAuditLog(supabase, req.user, {
          action: 'stamp_member_link_rotated',
          targetType: 'loyalty_members',
          targetId: memberId,
          targetLabel: vendor.name,
          details: `vendor=${vendor.id} · last4=${last4}`,
        });

        return res.json({
          ok: true,
          cardPath: `/c/${rawToken}`,
        });
      } catch (err) {
        console.error('[StampCards resend-link error]', err instanceof Error ? err.name : 'unknown');
        return res.status(500).json({ error: 'Could not generate a new card link right now.' });
      }
    }
  );

  // 8. DELETE /stamps/mine/:vendorId/members/:memberId — delete member & events
  router.delete(
    '/stamps/mine/:vendorId/members/:memberId',
    requireMasterSwitch,
    requireAuth,
    async (req, res) => {
      res.setHeader?.('Cache-Control', 'no-store');
      try {
        const ctx = await resolveOwnerVendorAndGate(req, res);
        if (!ctx) return;
        const { supabase, vendor } = ctx;

        const memberId = String(req.params.memberId || '').trim();
        if (!memberId || memberId.length > 120) {
          return res.status(400).json({ error: 'Invalid member ID.' });
        }

        const card = await fetchCardForVendor(supabase, vendor.id);
        if (!card) {
          return res.status(404).json({ error: 'Stamp card not found.' });
        }

        const { data: memberRow, error: memberErr } = await supabase
          .from('loyalty_members')
          .select('id, card_id, phone_last4')
          .eq('id', memberId)
          .eq('card_id', card.id)
          .maybeSingle();

        if (memberErr || !memberRow) {
          return res.status(404).json({ error: 'Member not found on this stamp card.' });
        }

        const { error: eventsDelErr } = await supabase
          .from('loyalty_events')
          .delete()
          .eq('member_id', memberId);

        if (eventsDelErr) {
          console.error('[StampCards delete events error]', eventsDelErr.code || 'unknown');
          return res.status(500).json({ error: 'Could not delete customer data right now.' });
        }

        const { error: memberDelErr } = await supabase
          .from('loyalty_members')
          .delete()
          .eq('id', memberId)
          .eq('card_id', card.id);

        if (memberDelErr) {
          console.error('[StampCards delete member error]', memberDelErr.code || 'unknown');
          return res.status(500).json({ error: 'Could not delete customer data right now.' });
        }

        const last4 = (memberRow as LoyaltyMemberRow).phone_last4 || '****';
        await recordAdminAuditLog(supabase, req.user, {
          action: 'stamp_member_deleted',
          targetType: 'loyalty_members',
          targetId: memberId,
          targetLabel: vendor.name,
          details: `vendor=${vendor.id} · last4=${last4}`,
        });

        return res.json({ ok: true });
      } catch (err) {
        console.error('[StampCards DELETE /members error]', err instanceof Error ? err.name : 'unknown');
        return res.status(500).json({ error: 'Could not delete customer data right now.' });
      }
    }
  );

  // =========================================================================
  // PUBLIC ROUTES (/api/db/stamps/public/:vendorSlug... & /api/db/stamps/card/:token)
  // =========================================================================

  // 9. GET /stamps/public/:vendorSlug — public card summary
  router.get('/stamps/public/:vendorSlug', requireMasterSwitch, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const supabase = getSupabase();
      const vendor = await fetchVendorBySlug(supabase, String(req.params.vendorSlug || ''));
      if (!vendor || vendor.status !== 'active' || vendor.is_demo === true) {
        return res.status(404).json({ error: 'Not found.' });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card || card.is_active === false) {
        return res.status(404).json({ error: 'Not found.' });
      }

      const access = await resolveStampCardAccess(supabase, vendor, card);
      if (access.source === 'none') {
        return res.status(404).json({ error: 'Not found.' });
      }

      return res.json({
        storeName: vendor.name,
        vendorSlug: vendor.slug,
        pausedForBilling: !access.canStampAndJoin,
        card: {
          name: card.name,
          stampsRequired: Number(card.stamps_required),
          rewardText: card.reward_text,
        },
      });
    } catch (err) {
      console.error('[StampCards GET /public error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not load stamp card.' });
    }
  });

  // 10. POST /stamps/public/:vendorSlug/join — { name?, phone, consent: true }
  router.post('/stamps/public/:vendorSlug/join', requireMasterSwitch, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const secret = getStampsPhoneHashSecret();
      if (!secret) {
        return res.status(503).json({ error: 'Stamp cards service is temporarily unavailable.' });
      }

      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);

      // Rate limit: 10 joins per hour per IP
      const ipLimit = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('stamps-join-ip', clientIp),
        3600,
        10
      );
      if (!ipLimit.allowed) {
        res.setHeader?.('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many join attempts. Please try again later.' });
      }

      const vendor = await fetchVendorBySlug(supabase, String(req.params.vendorSlug || ''));
      if (!vendor || vendor.status !== 'active' || vendor.is_demo === true) {
        return res.status(404).json({ error: 'Not found.' });
      }

      const card = await fetchCardForVendor(supabase, vendor.id);
      if (!card || card.is_active === false) {
        return res.status(404).json({ error: 'Not found.' });
      }

      const access = await resolveStampCardAccess(supabase, vendor, card);
      if (access.source === 'none') {
        return res.status(404).json({ error: 'Not found.' });
      }
      if (!access.canStampAndJoin) {
        return res.status(403).json({
          error: 'New sign-ups are temporarily paused for this store.',
        });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      if (body.consent !== true) {
        return res.status(400).json({ error: 'Please accept the privacy notice to join.' });
      }

      const phone = normalizeIndianMobile(body.phone);
      if (!phone) {
        return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      }

      const rawName = typeof body.name === 'string' ? stripControlChars(body.name) : '';
      if (rawName.length > 80) {
        return res.status(400).json({ error: 'Name must be 80 characters or fewer.' });
      }
      if (rawName) {
        const nameIssue = checkTextNoPhoneOrLinks(rawName);
        if (nameIssue) {
          return res.status(400).json({ error: nameIssue });
        }
      }

      const phoneHash = hashPhoneNumber(phone.digits10, secret);

      // Rate limit: 3 joins per hour per phone hash
      const phoneLimit = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('stamps-join-phone', phoneHash),
        3600,
        3
      );
      if (!phoneLimit.allowed) {
        res.setHeader?.('Retry-After', String(phoneLimit.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many attempts for this number. Please try again later.' });
      }

      const { rawToken, tokenHash } = generateCardToken();
      const consentAtIso = new Date().toISOString();
      const consentVersion = STAMP_POLICY_VERSION;

      const rpcRes = await callRpcWithSignatures(supabase, 'loyalty_join_card', [
        {
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_phone_last4: phone.last4,
          p_name: rawName || null,
          p_token_hash: tokenHash,
          p_consent_at: consentAtIso,
          p_consent_version: consentVersion,
        },
        {
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_phone_last4: phone.last4,
          p_name: rawName || null,
          p_token_hash: tokenHash,
          p_consent_version: consentVersion,
        },
        {
          p_vendor_id: vendor.id,
          p_card_id: card.id,
          p_phone_hash: phoneHash,
          p_phone_last4: phone.last4,
          p_name: rawName || null,
          p_token_hash: tokenHash,
          p_consent_version: consentVersion,
        },
      ]);

      if (rpcRes.error) {
        // Unique constraint violation (23505) means member already exists
        if (rpcRes.error.code === '23505') {
          return res.status(409).json({
            alreadyMember: true,
            message: 'You are already a member. Ask the cashier to resend your card link.',
          });
        }
        console.error('[StampCards join rpc error]', rpcRes.error.code || 'unknown');
        return res.status(500).json({ error: 'Could not join this stamp card right now.' });
      }

      const parsed = extractFirstRpcRecord(rpcRes.data);
      const joinStatus = String(parsed.status ?? parsed.result ?? '').trim().toLowerCase();
      if (
        joinStatus === 'already_member' ||
        joinStatus === 'exists' ||
        joinStatus === 'duplicate' ||
        parsed.already_member === true ||
        parsed.is_existing === true ||
        parsed.created === false
      ) {
        return res.status(409).json({
          alreadyMember: true,
          message: 'You are already a member. Ask the cashier to resend your card link.',
        });
      }

      await recordAdminAuditLog(
        supabase,
        { uid: 'customer', email: 'stamp-join@public' },
        {
          action: 'stamp_member_joined',
          targetType: 'loyalty_card',
          targetId: card.id,
          targetLabel: vendor.name,
          details: `consentVersion=${consentVersion}, last4=${phone.last4}, consentAt=${consentAtIso}`,
        }
      );

      return res.status(201).json({
        ok: true,
        cardPath: `/c/${rawToken}`,
        policyVersion: consentVersion,
        storeName: vendor.name,
        card: {
          name: card.name,
          stampsRequired: Number(card.stamps_required),
          rewardText: card.reward_text,
        },
      });
    } catch (err) {
      console.error('[StampCards POST /join error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not join this stamp card right now.' });
    }
  });

  // 11. GET /stamps/card/:token — public customer card view (no phone, no other members)
  router.get('/stamps/card/:token', requireMasterSwitch, async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);

      // Rate limit: 60 card views per hour per IP
      const ipLimit = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('stamps-card-view-ip', clientIp),
        3600,
        60
      );
      if (!ipLimit.allowed) {
        res.setHeader?.('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many requests. Please try again later.' });
      }

      const rawToken = String(req.params.token || '').trim();
      if (!CARD_TOKEN_PARAM_RE.test(rawToken)) {
        return res.status(404).json({ error: 'Card not found.' });
      }

      const tokenHash = hashCardToken(rawToken);
      const { data: memberRow, error: memberErr } = await supabase
        .from('loyalty_members')
        .select('id, card_id, stamps, last_stamp_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (memberErr || !memberRow) {
        return res.status(404).json({ error: 'Card not found.' });
      }

      const member = memberRow as LoyaltyMemberRow;

      const { data: cardRow, error: cardErr } = await supabase
        .from('loyalty_cards')
        .select('id, vendor_id, name, stamps_required, reward_text, is_active')
        .eq('id', member.card_id)
        .maybeSingle();

      if (cardErr || !cardRow) {
        return res.status(404).json({ error: 'Card not found.' });
      }

      const card = cardRow as LoyaltyCardRow;
      const vendor = await fetchVendorById(supabase, card.vendor_id);
      if (!vendor || vendor.status !== 'active' || vendor.is_demo === true) {
        return res.status(404).json({ error: 'Card not found.' });
      }

      // Existing customer card links remain readable even if the shop's billing is paused
      const access = await resolveStampCardAccess(supabase, vendor, card);
      if (!access.canCustomersViewCards) {
        return res.status(404).json({ error: 'Card not found.' });
      }

      const stamps = readMemberStamps(member);
      const stampsRequired = Number(card.stamps_required) || 5;

      return res.json({
        storeName: vendor.name,
        vendorSlug: vendor.slug,
        cardName: card.name,
        stamps,
        stampsRequired,
        rewardText: card.reward_text,
        rewardReady: stamps >= stampsRequired,
        lastStampAt: member.last_stamp_at || null,
        pausedForBilling: !access.canStampAndJoin,
      });
    } catch (err) {
      console.error('[StampCards GET /card/:token error]', err instanceof Error ? err.name : 'unknown');
      return res.status(500).json({ error: 'Could not load your stamp card.' });
    }
  });
}
