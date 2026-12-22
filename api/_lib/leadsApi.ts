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
import { sendAdminAlert } from './alerts.ts';
import {
  DEFAULT_STAMP_RETENTION_MONTHS,
  runStampRetentionPurge,
} from './stampCardsApi.ts';
import {
  isFindMyBitesSenderPhone,
  loadWhatsAppCloudState,
  notifyWhatsAppTrigger,
  recordCustomerMarketingOptIn,
  registerWhatsAppDeliveryStatusHook,
  type WhatsAppDeliveryStatusUpdate,
} from './whatsappCloudApi.ts';
import {
  AUTO_REASSIGN_MINUTES,
  AUTO_REMINDER_MINUTES,
  MAX_AUTO_ASSIGNED_VENDORS,
  applyDeliveryStatusUpdateToDispatches,
  buildBakerRespondUrl,
  buildCustomerToBakerWhatsAppChatUrl,
  computeActiveIstMinutes,
  dispatchLeadWhatsAppIdempotent,
  emailAdminLeadSendFailure,
  emailAdminNoBakerAccepted,
  findBestMatchingFallbackVendor,
  generateBakerActionNonce,
  isAfterEventDateIst,
  isIstQuietHours,
  parseBakerActionToken,
  resolvePublicSiteOrigin,
  verifyBakerActionSecret,
  type LeadDispatchPersistenceAdapter,
  type LeadWhatsAppDeliveryEntry,
} from './leadRoutingEngine.ts';

export const LEAD_NOTE_PREFIX = '[FMB_LEAD_V1]';
export const LEAD_POLICY_VERSION = '2026-12-07';
export const DEFAULT_LEAD_REMINDER_TEMPLATE =
  'Hi {vendor}, you have a new enquiry on FindMyBites for {item}, needed on {date}. Please open your dashboard and reply today: {dashboard link}. If you are not available, reply NO and we will offer it to another baker.';
export const DEFAULT_LEAD_DASHBOARD_URL = 'https://www.findmybites.com/?dashboard=leads';
export const DEFAULT_LEAD_RETENTION_DAYS = 180;

export type LeadStatus =
  | 'pending_review'
  | 'new'
  | 'seen'
  | 'accepted'
  | 'replied'
  | 'ordered'
  | 'lost'
  | 'rejected_spam';
export type LeadUnlockMode = 'free_for_all' | 'business_only' | 'paid';
export type LeadRoutingMode = 'direct_to_vendor' | 'admin_review' | 'admin_review_auto';

export const DEFAULT_LEAD_ROUTING_MODE: LeadRoutingMode = 'direct_to_vendor';
export const DEFAULT_LEAD_AUTO_SEND_MINUTES = 45;

export type DecodedUser = NonNullable<ApiRequest['user']>;

export type AuthedRequest = ApiRequest;

export interface LeadSettingsRowData {
  leadModeMasterEnabled: boolean;
  leadUnlockMode: LeadUnlockMode;
  leadRoutingMode: LeadRoutingMode;
  leadAutoSendMinutes: number;
  allowDirectOrderingOnLeadMode: boolean;
  leadReminderTemplate: string;
  leadDashboardUrl: string;
  leadRetentionDays: number;
  stampRetentionMonths: number;
}

interface StoredLeadEnvelope {
  v: 1;
  groupId: string;
  status: LeadStatus;
  chosenVendorId?: string;
  chosenVendorName?: string;
  routingModeAtCreate?: LeadRoutingMode;
  sentToVendorAtIso?: string;
  sentBy?: 'admin' | 'auto' | 'direct';
  adminNote?: string;
  rejectedAtIso?: string;
  rejectedReason?: string;
  rejectedBy?: string;
  customerName: string;
  customerPhone: string;
  phoneLast4: string;
  phoneHash: string;
  itemNeeded: string;
  productId?: string;
  dateNeeded: string;
  locality: string;
  budgetInr?: number;
  notes?: string;
  consentAcceptedAt: string;
  consentPolicyVersion: string;
  whatsappOptIn?: boolean;
  whatsappMarketingOptIn?: boolean;
  whatsappMarketingOptInAtIso?: string;
  whatsappMarketingOptInSource?: string;
  seenAtIso?: string;
  acceptedAtIso?: string;
  repliedAtIso?: string;
  orderedAtIso?: string;
  lostAtIso?: string;
  orderValueInr?: number;
  lostReason?: string;
  spamReported?: boolean;
  spamReportReason?: string;
  spamReportedAtIso?: string;
  reminderCount: number;
  lastReminderAtIso?: string;
  lastReminderBy?: string;
  reassignedFromLeadId?: string;
  assignedVendorIds: string[];
  customerReassignNote?: string;
  piiDeletedAtIso?: string;
  // Automatic routing, private baker action link, and delivery tracking
  bakerActionNonce?: string;
  declinedAtIso?: string;
  pendingAutoReassign?: boolean;
  noBakerAcceptedAlertAtIso?: string;
  reviewInviteSentAtIso?: string;
  dispatches?: Record<string, LeadWhatsAppDeliveryEntry>;
  adminFailureAlertsSent?: Record<string, string>;
}

export interface LeadsRouteDeps {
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
  verifyFirebaseIdToken?: (token: string) => Promise<DecodedUser>;
}

const SPAM_PATTERNS: RegExp[] = [
  /<\s*script/i,
  /javascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
  /https?:\/\//i,
  /\bwww\./i,
  /\b(bit\.ly|tinyurl\.com|t\.me\/|wa\.me\/)\b/i,
  /\b(porn|xxx|escort|betting\s+app|casino|crypto\s+profit|forex\s+signal|instant\s+loan|seo\s+service|whatsapp\s+group|telegram\s+channel|click\s+here|win\s+cash)\b/i,
];

function stripHtmlAndControl(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function containsSpam(text: string): boolean {
  if (!text) return false;
  for (const re of SPAM_PATTERNS) {
    if (re.test(text)) return true;
  }
  // Obvious keyboard mash / repeated single character > 8 times
  if (/(.)\1{8,}/.test(text)) return true;
  return false;
}

function normalizeIndianMobileServer(raw: unknown): { ok: true; normalized: string; digits10: string; last4: string } | { ok: false; error: string } {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  }
  if (digits.startsWith('00') && digits.length > 10) digits = digits.slice(2);
  if (digits.startsWith('910') && digits.length === 13) digits = digits.slice(3);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      ok: false,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    };
  }
  if (/^(\d)\1{9}$/.test(digits) || digits === '9876543210' || digits === '9820001122') {
    return { ok: false, error: 'Please enter your real mobile number.' };
  }
  return {
    ok: true,
    normalized: `+91${digits}`,
    digits10: digits,
    last4: digits.slice(-4),
  };
}

let warnedMissingLeadHashSecret = false;

function hashPhoneLegacy(normalizedPhone: string): string {
  return crypto.createHash('sha256').update(`fmb-lead-phone:${normalizedPhone}`).digest('hex').slice(0, 32);
}

function hashPhone(normalizedPhone: string): string {
  const secret = (process.env.LEAD_HASH_SECRET || '').trim();
  if (secret) {
    return crypto
      .createHmac('sha256', secret)
      .update(`fmb-lead-phone:${normalizedPhone}`)
      .digest('hex')
      .slice(0, 32);
  }
  if (!warnedMissingLeadHashSecret) {
    warnedMissingLeadHashSecret = true;
    console.warn(
      '[Leads] LEAD_HASH_SECRET is not configured; falling back to legacy SHA-256 phone hashing.'
    );
  }
  return hashPhoneLegacy(normalizedPhone);
}

function getAllPhoneHashVariants(normalizedPhone: string): string[] {
  const primary = hashPhone(normalizedPhone);
  const legacy = hashPhoneLegacy(normalizedPhone);
  return primary === legacy ? [primary] : [primary, legacy];
}

function bookingStatusForLead(status: LeadStatus): string {
  // Must stay strictly within bookings_status_check:
  // ('Confirmed Enquiry', 'Awaiting Vendor Reply', 'Completed', 'Cancelled')
  // Granular lead status ('pending_review', 'rejected_spam', etc.) is stored in bookings.notes JSON envelope.
  if (status === 'pending_review' || status === 'new' || status === 'seen') {
    return 'Awaiting Vendor Reply';
  }
  if (status === 'accepted' || status === 'replied') return 'Confirmed Enquiry';
  if (status === 'ordered') return 'Completed';
  return 'Cancelled';
}

export function isPlatformLeadRow(row: Record<string, unknown>): boolean {
  const id = typeof row.id === 'string' ? row.id : '';
  const notes = typeof row.notes === 'string' ? row.notes : '';
  return id.startsWith('lead-') || notes.startsWith(LEAD_NOTE_PREFIX);
}

function parseLeadEnvelope(row: Record<string, unknown>): StoredLeadEnvelope | null {
  const notes = typeof row.notes === 'string' ? row.notes : '';
  if (!notes.startsWith(LEAD_NOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(notes.slice(LEAD_NOTE_PREFIX.length)) as StoredLeadEnvelope;
    if (!parsed || parsed.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function encodeLeadEnvelope(env: StoredLeadEnvelope): string {
  return `${LEAD_NOTE_PREFIX}${JSON.stringify(env)}`;
}

function extractVendorLeadTerms(customLinksRaw: unknown): {
  leadTermsAcceptedAt: string | null;
  leadTermsVersion: string | null;
} {
  if (!Array.isArray(customLinksRaw)) {
    return { leadTermsAcceptedAt: null, leadTermsVersion: null };
  }
  for (const item of customLinksRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.id !== '__fmb_legal_consent__') continue;
    const consent = obj.consent;
    if (consent && typeof consent === 'object') {
      const c = consent as Record<string, unknown>;
      const acceptedAt =
        typeof c.leadTermsAcceptedAt === 'string' && c.leadTermsAcceptedAt.trim()
          ? c.leadTermsAcceptedAt.trim()
          : null;
      const version =
        typeof c.leadTermsVersion === 'string' && c.leadTermsVersion.trim()
          ? c.leadTermsVersion.trim()
          : null;
      return { leadTermsAcceptedAt: acceptedAt, leadTermsVersion: version };
    }
  }
  return { leadTermsAcceptedAt: null, leadTermsVersion: null };
}

function computeResponseMinutes(createdAtIso: string, acceptedAtIso?: string): number | null {
  if (!acceptedAtIso) return null;
  const start = Date.parse(createdAtIso);
  const end = Date.parse(acceptedAtIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round(((end - start) / 60000) * 10) / 10;
}

export function parseLeadSettingsRow(row?: Record<string, unknown> | null): LeadSettingsRowData {
  const rawMode = typeof row?.site_title === 'string' ? row.site_title.trim() : '';
  const leadUnlockMode: LeadUnlockMode =
    rawMode === 'business_only' || rawMode === 'paid' ? rawMode : 'free_for_all';
  const leadReminderTemplate =
    typeof row?.site_description === 'string' && row.site_description.trim()
      ? row.site_description.trim()
      : DEFAULT_LEAD_REMINDER_TEMPLATE;
  const leadDashboardUrl =
    typeof row?.promo_text === 'string' && row.promo_text.trim()
      ? row.promo_text.trim()
      : DEFAULT_LEAD_DASHBOARD_URL;
  let leadRetentionDays = DEFAULT_LEAD_RETENTION_DAYS;
  let stampRetentionMonths = DEFAULT_STAMP_RETENTION_MONTHS;
  let leadRoutingMode: LeadRoutingMode = DEFAULT_LEAD_ROUTING_MODE;
  let leadAutoSendMinutes = DEFAULT_LEAD_AUTO_SEND_MINUTES;
  let allowDirectOrderingOnLeadMode = false;
  if (typeof row?.site_keywords === 'string' && row.site_keywords.trim()) {
    try {
      const parsed = JSON.parse(row.site_keywords) as Record<string, unknown>;
      const n = Math.round(Number(parsed.leadRetentionDays));
      if (Number.isFinite(n) && n >= 7 && n <= 3650) {
        leadRetentionDays = n;
      }
      const m = Math.round(Number(parsed.stampRetentionMonths));
      if (Number.isFinite(m) && m >= 1 && m <= 60) {
        stampRetentionMonths = m;
      }
      if (
        parsed.leadRoutingMode === 'direct_to_vendor' ||
        parsed.leadRoutingMode === 'admin_review' ||
        parsed.leadRoutingMode === 'admin_review_auto'
      ) {
        leadRoutingMode = parsed.leadRoutingMode;
      }
      const autoMins = Math.round(Number(parsed.leadAutoSendMinutes));
      if (Number.isFinite(autoMins) && autoMins >= 1 && autoMins <= 1440) {
        leadAutoSendMinutes = autoMins;
      }
      if (typeof parsed.allowDirectOrderingOnLeadMode === 'boolean') {
        allowDirectOrderingOnLeadMode = parsed.allowDirectOrderingOnLeadMode;
      }
    } catch {
      // use defaults
    }
  }
  const leadModeMasterEnabled = row ? Boolean(row.promo_enabled) : true;
  return {
    leadModeMasterEnabled,
    leadUnlockMode,
    leadRoutingMode,
    leadAutoSendMinutes,
    allowDirectOrderingOnLeadMode,
    leadReminderTemplate,
    leadDashboardUrl,
    leadRetentionDays,
    stampRetentionMonths,
  };
}

async function fetchLeadSettings(supabase: SupabaseClient): Promise<LeadSettingsRowData> {
  const { data } = await supabase
    .from('site_settings')
    .select('*')
    .eq('id', 'lead_controls')
    .maybeSingle();
  return parseLeadSettingsRow(data as Record<string, unknown> | null);
}

export interface LeadFunnelPersistedState {
  formOpened: number;
  lastPurgeAtIso: string | null;
  lastPurgeCount: number | null;
  lastPurgeBy: string | null;
}

async function readLeadFunnelState(supabase: SupabaseClient): Promise<LeadFunnelPersistedState> {
  const { data } = await supabase
    .from('site_settings')
    .select('site_keywords')
    .eq('id', 'lead_funnel_stats')
    .maybeSingle();
  const fallback: LeadFunnelPersistedState = {
    formOpened: 0,
    lastPurgeAtIso: null,
    lastPurgeCount: null,
    lastPurgeBy: null,
  };
  if (!data || typeof data.site_keywords !== 'string') return fallback;
  try {
    const parsed = JSON.parse(data.site_keywords) as Record<string, unknown>;
    const n = Math.round(Number(parsed.formOpened));
    const lastPurgeCountRaw =
      typeof parsed.lastPurgeCount === 'number' && Number.isFinite(parsed.lastPurgeCount)
        ? Math.max(0, Math.round(parsed.lastPurgeCount))
        : null;
    return {
      formOpened: Number.isFinite(n) && n >= 0 ? n : 0,
      lastPurgeAtIso:
        typeof parsed.lastPurgeAtIso === 'string' && parsed.lastPurgeAtIso.trim()
          ? parsed.lastPurgeAtIso.trim()
          : null,
      lastPurgeCount: lastPurgeCountRaw,
      lastPurgeBy:
        typeof parsed.lastPurgeBy === 'string' && parsed.lastPurgeBy.trim()
          ? parsed.lastPurgeBy.trim()
          : null,
    };
  } catch {
    return fallback;
  }
}

async function writeLeadFunnelState(
  supabase: SupabaseClient,
  nextState: LeadFunnelPersistedState,
  updatedBy = 'system'
): Promise<void> {
  const nowIso = new Date().toISOString();
  await supabase.from('site_settings').upsert(
    {
      id: 'lead_funnel_stats',
      require_vendor_approval: false,
      snowfall_enabled: false,
      promo_enabled: false,
      promo_text: '',
      promo_cta_label: '',
      site_title: 'lead_funnel_stats',
      site_description: 'Real platform lead funnel counters and retention purge log',
      site_keywords: JSON.stringify(nextState),
      updated_by: updatedBy,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );
}

async function incrementFormOpenedCount(supabase: SupabaseClient): Promise<void> {
  const current = await readLeadFunnelState(supabase);
  await writeLeadFunnelState(
    supabase,
    {
      ...current,
      formOpened: current.formOpened + 1,
    },
    'system'
  );
}

export function verifyCronSecretHeader(
  headers: Record<string, string | string[] | undefined>
): { ok: true } | { ok: false; status: number; error: string } {
  const configured = (process.env.CRON_SECRET || '').trim();
  if (!configured || configured.length < 16) {
    return {
      ok: false,
      status: 503,
      error: 'Automatic retention purge is not configured on the server (missing CRON_SECRET).',
    };
  }

  const rawAuth = headers['authorization'] ?? headers['Authorization'];
  const authStr = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || '';
  const bearerMatch = authStr.match(/^Bearer\s+(.+)$/i);
  const rawHeaderSecret = headers['x-cron-secret'] ?? headers['X-Cron-Secret'];
  const headerStr = Array.isArray(rawHeaderSecret) ? rawHeaderSecret[0] : rawHeaderSecret || '';
  const provided = (bearerMatch ? bearerMatch[1] : headerStr).trim();

  if (!provided) {
    return { ok: false, status: 401, error: 'Missing cron authorization secret.' };
  }

  const expectedDigest = crypto.createHash('sha256').update(configured).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    return { ok: false, status: 403, error: 'Invalid cron authorization secret.' };
  }

  return { ok: true };
}

const LEAD_BATCH_SIZE = 200;
const LEAD_MAX_PURGE_BATCHES = 50;

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

async function countExpiredPendingPurgeLeads(
  supabase: SupabaseClient,
  retentionDays: number
): Promise<number> {
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  let pending = 0;
  let offset = 0;
  const pageSize = 500;

  for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
    const { data: oldRows, error } = await supabase
      .from('bookings')
      .select('id, notes')
      .like('id', 'lead-%')
      .lt('created_at', cutoffIso)
      .neq('customer_email', 'deleted')
      .order('created_at', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(oldRows) || oldRows.length === 0) break;

    for (const r of oldRows as Array<Record<string, unknown>>) {
      const env = parseLeadEnvelope(r);
      if (env && !env.piiDeletedAtIso) {
        pending += 1;
      }
    }
    if (oldRows.length < pageSize) break;
    offset += pageSize;
  }

  return pending;
}

export async function runLeadRetentionPurge(
  supabase: SupabaseClient,
  actor: { uid: string; email?: string; source: 'admin' | 'cron' },
  recordAudit?: LeadsRouteDeps['recordAdminAuditLog']
): Promise<{
  ok: true;
  purgedCount: number;
  remainingExpiredCount: number;
  retentionDays: number;
  lastPurgeAtIso: string;
}> {
  const leadSettings = await fetchLeadSettings(supabase);
  const retentionDays = leadSettings.leadRetentionDays;
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const nowIso = new Date().toISOString();
  let purgedCount = 0;

  for (let batch = 0; batch < LEAD_MAX_PURGE_BATCHES; batch += 1) {
    const { data: oldRows, error } = await supabase
      .from('bookings')
      .select('*')
      .like('id', 'lead-%')
      .lt('created_at', cutoffIso)
      .neq('customer_email', 'deleted')
      .order('created_at', { ascending: true })
      .limit(LEAD_BATCH_SIZE);
    if (error) throw new Error(error.message);
    if (!oldRows || oldRows.length === 0) break;

    let progressed = 0;
    for (const r of oldRows as Array<Record<string, unknown>>) {
      const env = parseLeadEnvelope(r);
      if (!env) {
        // Ensure malformed/non-envelope expired lead rows do not stall subsequent batches
        const { error: markErr } = await supabase
          .from('bookings')
          .update({ customer_email: 'deleted', updated_at: nowIso })
          .eq('id', String(r.id));
        if (!markErr) progressed += 1;
        continue;
      }
      if (env.piiDeletedAtIso) {
        // Backfill customer_email = 'deleted' on already-redacted rows so they are skipped in future queries
        const { error: markErr } = await supabase
          .from('bookings')
          .update({ customer_email: 'deleted', updated_at: nowIso })
          .eq('id', String(r.id));
        if (!markErr) progressed += 1;
        continue;
      }

      env.customerName = '[Deleted - Retention]';
      env.customerPhone = '';
      env.phoneLast4 = '••••';
      env.phoneHash = '';
      env.notes = '';
      env.locality = 'Redacted';
      env.customerReassignNote = undefined;
      env.piiDeletedAtIso = nowIso;

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          customer_name: 'Customer data deleted',
          customer_email: 'deleted',
          notes: encodeLeadEnvelope(env),
          updated_at: nowIso,
        })
        .eq('id', String(r.id));
      if (!updErr) {
        purgedCount += 1;
        progressed += 1;
      }
    }

    if (oldRows.length < LEAD_BATCH_SIZE || progressed === 0) break;
  }

  const currentFunnel = await readLeadFunnelState(supabase);
  const purgeByLabel = actor.source === 'cron' ? 'cron' : actor.email || actor.uid || 'admin';
  await writeLeadFunnelState(
    supabase,
    {
      ...currentFunnel,
      lastPurgeAtIso: nowIso,
      lastPurgeCount: purgedCount,
      lastPurgeBy: purgeByLabel,
    },
    purgeByLabel
  );

  if (recordAudit) {
    await recordAudit(
      supabase,
      { uid: actor.uid, email: actor.email || (actor.source === 'cron' ? 'cron@system' : undefined) },
      {
        action: 'lead_retention_purge',
        targetType: 'lead',
        targetId: 'retention',
        targetLabel: `${retentionDays} days (${actor.source})`,
        details: `Purged personal data from ${purgedCount} lead(s) older than ${retentionDays} days via ${actor.source}.`,
      }
    );
  }

  const remainingExpiredCount = await countExpiredPendingPurgeLeads(supabase, retentionDays);
  return {
    ok: true,
    purgedCount,
    remainingExpiredCount,
    retentionDays,
    lastPurgeAtIso: nowIso,
  };
}

function buildLeadReviewUrl(params: {
  vendorId: string;
  vendorSlug?: string;
  reference: string;
  customerName?: string;
}): string {
  const origin = resolvePublicSiteOrigin();
  const slug = (params.vendorSlug || '').trim();
  const reviewSecret = (process.env.REVIEW_TOKEN_SECRET || '').trim();
  if (slug && reviewSecret.length >= 32) {
    const jti = crypto.randomBytes(16).toString('hex');
    const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
    const payload = {
      jti,
      vendorId: params.vendorId,
      orderReference: params.reference,
      orderVerifiedInFindMyBites: true,
      inviteSource: 'lead',
      ...(params.customerName ? { customerName: params.customerName } : {}),
      exp,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', reviewSecret).update(encoded).digest('base64url');
    const token = `${encoded}.${sig}`;
    return `${origin}/v/${encodeURIComponent(slug)}?reviewRef=${encodeURIComponent(params.reference)}&reviewToken=${encodeURIComponent(token)}#reviews`;
  }
  return slug ? `${origin}/v/${encodeURIComponent(slug)}#reviews` : `${origin}/`;
}

function createSupabaseLeadDispatchAdapter(
  supabase: SupabaseClient
): LeadDispatchPersistenceAdapter<StoredLeadEnvelope> {
  return {
    async loadRow(leadId: string) {
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error || !data) return null;
      const env = parseLeadEnvelope(data as Record<string, unknown>);
      if (!env) return null;
      return { row: data as Record<string, unknown>, env };
    },
    async atomicClaimDispatch(
      leadId: string,
      prevUpdatedAt: string,
      nextEnv: StoredLeadEnvelope,
      nowIso: string
    ) {
      let q = supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(nextEnv),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (prevUpdatedAt) {
        q = q.eq('updated_at', prevUpdatedAt);
      }
      const { data, error } = await q.select('id');
      return !error && Array.isArray(data) && data.length > 0;
    },
    async saveEnv(leadId: string, nextEnv: StoredLeadEnvelope, nowIso: string) {
      await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(nextEnv),
          updated_at: nowIso,
        })
        .eq('id', leadId);
    },
  };
}

async function sendBakerLeadRequestWhatsApp(
  supabase: SupabaseClient,
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: {
    bakerWhatsapp?: string | null;
    isReminder?: boolean;
    now?: Date;
    fetchImpl?: typeof fetch;
  }
) {
  const leadId = String(row.id || '');
  const reference = String(row.reference || leadId);
  const vendorName = String(row.vendor_name || 'Baker');
  const dispatchKey = opts.isReminder ? 'baker_reminder_30m' : 'baker_new_lead';
  const trigger = opts.isReminder ? 'vendor_lead_reminder' : 'vendor_lead_request';
  const adapter = createSupabaseLeadDispatchAdapter(supabase);

  let bakerWa = (opts.bakerWhatsapp || '').trim();
  if (!bakerWa) {
    const { data: vRow } = await supabase
      .from('vendors')
      .select('whatsapp_number')
      .eq('id', String(row.vendor_id || ''))
      .maybeSingle();
    bakerWa = typeof vRow?.whatsapp_number === 'string' ? vRow.whatsapp_number.trim() : '';
  }

  const nonce = env.bakerActionNonce || generateBakerActionNonce();
  if (!env.bakerActionNonce) {
    env.bakerActionNonce = nonce;
    await adapter.saveEnv(leadId, env, new Date().toISOString());
  }

  const respondUrl = buildBakerRespondUrl(leadId, nonce);
  const itemSummary = env.locality ? `${env.itemNeeded} (${env.locality})` : env.itemNeeded;

  if (!bakerWa) {
    // No WhatsApp number registered on baker — record failure and alert admin via email
    const nowIso = (opts.now ?? new Date()).toISOString();
    const loaded = await adapter.loadRow(leadId);
    if (loaded) {
      const nextEnv = loaded.env;
      nextEnv.dispatches = {
        ...(nextEnv.dispatches || {}),
        [dispatchKey]: {
          dispatchKey,
          recipientRole: 'baker',
          toLast4: '••••',
          trigger,
          status: 'failed',
          reason: 'missing_vendor_whatsapp',
          error: 'Baker does not have a valid WhatsApp number on file.',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        },
      };
      const shouldEmail = !nextEnv.adminFailureAlertsSent?.[dispatchKey];
      if (shouldEmail) {
        nextEnv.adminFailureAlertsSent = {
          ...(nextEnv.adminFailureAlertsSent || {}),
          [dispatchKey]: nowIso,
        };
      }
      await adapter.saveEnv(leadId, nextEnv, nowIso);
      if (shouldEmail) {
        await emailAdminLeadSendFailure({
          reference,
          leadId,
          vendorName,
          recipientRole: 'baker',
          trigger,
          reason: 'missing_vendor_whatsapp',
          error: 'Baker does not have a valid WhatsApp number on file.',
        });
      }
    }
    return { status: 'failed' as const, reason: 'missing_vendor_whatsapp' };
  }

  const params = opts.isReminder
    ? [reference, `${env.itemNeeded} · ${env.dateNeeded}`, respondUrl]
    : [reference, itemSummary, env.dateNeeded, respondUrl];

  return dispatchLeadWhatsAppIdempotent(supabase, adapter, {
    leadId,
    reference,
    vendorName,
    dispatchKey,
    recipientRole: 'baker',
    to: bakerWa,
    trigger,
    params,
    respectQuietHours: true,
    now: opts.now,
    fetchImpl: opts.fetchImpl,
  });
}

async function sendCustomerLeadConfirmationWhatsApp(
  supabase: SupabaseClient,
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: { now?: Date; fetchImpl?: typeof fetch } = {}
) {
  if (!env.customerPhone || env.piiDeletedAtIso) return null;
  const leadId = String(row.id || '');
  const reference = String(row.reference || leadId);
  const vendorName = String(row.vendor_name || 'FindMyBites');
  const adapter = createSupabaseLeadDispatchAdapter(supabase);

  return dispatchLeadWhatsAppIdempotent(supabase, adapter, {
    leadId,
    reference,
    vendorName,
    dispatchKey: 'customer_confirmation',
    recipientRole: 'customer',
    to: env.customerPhone,
    trigger: 'customer_confirmation',
    params: [env.customerName || 'Customer', vendorName, reference],
    respectQuietHours: false,
    now: opts.now,
    fetchImpl: opts.fetchImpl,
  });
}

async function sendAdminLeadCopyWhatsApp(
  supabase: SupabaseClient,
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: { now?: Date; fetchImpl?: typeof fetch } = {}
) {
  const waState = await loadWhatsAppCloudState(supabase);
  const triggerCfg = waState.triggers.admin_new_lead;
  const adminPhone = (
    waState.adminAlertPhone ||
    process.env.WHATSAPP_ADMIN_ALERT_PHONE ||
    ''
  ).trim();
  if (
    !adminPhone ||
    isFindMyBitesSenderPhone(adminPhone) ||
    !triggerCfg ||
    !triggerCfg.enabled ||
    !triggerCfg.templateName ||
    triggerCfg.manualApprovalStatus !== 'approved'
  ) {
    return {
      status: 'skipped' as const,
      reason:
        !adminPhone || isFindMyBitesSenderPhone(adminPhone) ? 'invalid_phone' : 'trigger_disabled',
    };
  }

  const leadId = String(row.id || '');
  const reference = String(row.reference || leadId);
  const vendorName = String(row.vendor_name || 'Vendor');
  const itemSummary = env.locality ? `${env.itemNeeded} (${env.locality})` : env.itemNeeded;
  const adapter = createSupabaseLeadDispatchAdapter(supabase);

  return dispatchLeadWhatsAppIdempotent(supabase, adapter, {
    leadId,
    reference,
    vendorName,
    dispatchKey: 'admin_lead_copy',
    recipientRole: 'admin',
    to: adminPhone,
    trigger: 'admin_new_lead',
    params: [reference, vendorName, itemSummary, env.dateNeeded],
    respectQuietHours: false,
    now: opts.now,
    fetchImpl: opts.fetchImpl,
  });
}

async function sendCustomerLeadAcceptedWhatsApp(
  supabase: SupabaseClient,
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: { bakerWhatsapp?: string | null; now?: Date; fetchImpl?: typeof fetch } = {}
) {
  if (!env.customerPhone || env.piiDeletedAtIso) return null;
  const leadId = String(row.id || '');
  const reference = String(row.reference || leadId);
  const vendorName = String(row.vendor_name || 'Your baker');
  const adapter = createSupabaseLeadDispatchAdapter(supabase);

  let bakerWa = (opts.bakerWhatsapp || '').trim();
  let vendorSlug = '';
  if (!bakerWa) {
    const { data: vRow } = await supabase
      .from('vendors')
      .select('whatsapp_number, slug')
      .eq('id', String(row.vendor_id || ''))
      .maybeSingle();
    bakerWa = typeof vRow?.whatsapp_number === 'string' ? vRow.whatsapp_number.trim() : '';
    vendorSlug = typeof vRow?.slug === 'string' ? vRow.slug.trim() : '';
  }

  const chatUrl =
    buildCustomerToBakerWhatsAppChatUrl({
      bakerWhatsapp: bakerWa,
      bakerName: vendorName,
      reference,
      itemNeeded: env.itemNeeded,
      dateNeeded: env.dateNeeded,
    }) ||
    (vendorSlug
      ? `${resolvePublicSiteOrigin()}/v/${encodeURIComponent(vendorSlug)}`
      : resolvePublicSiteOrigin());

  return dispatchLeadWhatsAppIdempotent(supabase, adapter, {
    leadId,
    reference,
    vendorName,
    dispatchKey: 'customer_accepted',
    recipientRole: 'customer',
    to: env.customerPhone,
    trigger: 'customer_lead_accepted',
    params: [env.customerName || 'Customer', vendorName, chatUrl],
    respectQuietHours: false,
    now: opts.now,
    fetchImpl: opts.fetchImpl,
  });
}

async function sendCustomerPostEventReviewWhatsApp(
  supabase: SupabaseClient,
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: { now?: Date; fetchImpl?: typeof fetch } = {}
) {
  if (!env.customerPhone || env.piiDeletedAtIso) return null;
  const leadId = String(row.id || '');
  const reference = String(row.reference || leadId);
  const vendorId = String(row.vendor_id || '');
  const vendorName = String(row.vendor_name || 'FindMyBites');
  const adapter = createSupabaseLeadDispatchAdapter(supabase);

  const { data: vRow } = await supabase
    .from('vendors')
    .select('slug')
    .eq('id', vendorId)
    .maybeSingle();
  const vendorSlug = typeof vRow?.slug === 'string' ? vRow.slug.trim() : undefined;

  const reviewUrl = buildLeadReviewUrl({
    vendorId,
    vendorSlug,
    reference,
    customerName: env.customerName,
  });

  const result = await dispatchLeadWhatsAppIdempotent(supabase, adapter, {
    leadId,
    reference,
    vendorName,
    dispatchKey: 'customer_review',
    recipientRole: 'customer',
    to: env.customerPhone,
    trigger: 'review_invite',
    params: [env.customerName || 'Customer', vendorName, reviewUrl],
    respectQuietHours: true,
    now: opts.now,
    fetchImpl: opts.fetchImpl,
  });

  if (result.status === 'sent' || result.status === 'delivered' || result.status === 'read' || result.status === 'skipped') {
    const loaded = await adapter.loadRow(leadId);
    if (loaded && !loaded.env.reviewInviteSentAtIso) {
      loaded.env.reviewInviteSentAtIso = (opts.now ?? new Date()).toISOString();
      await adapter.saveEnv(leadId, loaded.env, loaded.env.reviewInviteSentAtIso);
    }
  }

  return result;
}

async function autoReassignLeadToNextBaker(
  supabase: SupabaseClient,
  sourceRow: Record<string, unknown>,
  sourceEnv: StoredLeadEnvelope,
  opts: {
    triggerReason: string;
    alreadyMarkedLost?: boolean;
    now?: Date;
    recordAudit?: LeadsRouteDeps['recordAdminAuditLog'];
  }
): Promise<{
  outcome: 'reassigned' | 'queued_quiet_hours' | 'no_baker_available' | 'already_handled';
  newLeadId?: string;
  newVendorName?: string;
}> {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const leadId = String(sourceRow.id || '');
  const groupId = safeId(sourceEnv.groupId || leadId);

  if (sourceEnv.piiDeletedAtIso) {
    return { outcome: 'already_handled' };
  }

  // If overnight quiet hours (9pm–9am IST), mark pendingAutoReassign and pause until 9am IST
  if (isIstQuietHours(now)) {
    sourceEnv.pendingAutoReassign = true;
    await supabase
      .from('bookings')
      .update({
        notes: encodeLeadEnvelope(sourceEnv),
        updated_at: nowIso,
      })
      .eq('id', leadId);
    return { outcome: 'queued_quiet_hours' };
  }

  // Atomically mark current row lost (unless already marked lost by Decline handler)
  if (!opts.alreadyMarkedLost) {
    const nextSourceEnv: StoredLeadEnvelope = {
      ...sourceEnv,
      status: 'lost',
      lostAtIso: sourceEnv.lostAtIso || nowIso,
      lostReason: opts.triggerReason,
      pendingAutoReassign: false,
    };
    const { data: claimed, error: claimErr } = await supabase
      .from('bookings')
      .update({
        notes: encodeLeadEnvelope(nextSourceEnv),
        status: bookingStatusForLead('lost'),
        updated_at: nowIso,
      })
      .eq('id', leadId)
      .or('notes.ilike.%"status":"new"%,notes.ilike.%"status":"seen"%')
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) {
      return { outcome: 'already_handled' };
    }
    sourceEnv = nextSourceEnv;
  } else if (sourceEnv.pendingAutoReassign) {
    sourceEnv.pendingAutoReassign = false;
    await supabase
      .from('bookings')
      .update({
        notes: encodeLeadEnvelope(sourceEnv),
        updated_at: nowIso,
      })
      .eq('id', leadId);
  }

  // Scan all rows in this lead group to enforce MAX_AUTO_ASSIGNED_VENDORS and avoid double-assigning if another accepted
  const escapedGroup = escapeLikePattern(groupId);
  const { data: matchedRows } = await supabase
    .from('bookings')
    .select('*')
    .like('id', 'lead-%')
    .or(`id.eq.${groupId},notes.ilike.%"groupId":"${escapedGroup}"%`)
    .order('created_at', { ascending: true })
    .limit(20);

  const groupRows: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
  const triedVendorIds = new Set<string>(sourceEnv.assignedVendorIds || [String(sourceRow.vendor_id || '')]);
  const triedVendorNames: string[] = [];
  let alreadyNotifiedNoBaker = false;

  for (const r of (matchedRows || []) as Array<Record<string, unknown>>) {
    const env = parseLeadEnvelope(r);
    if (!env) continue;
    if ((env.groupId || String(r.id)) !== groupId) continue;
    groupRows.push({ row: r, env });
    triedVendorIds.add(String(r.vendor_id || ''));
    const vn = String(r.vendor_name || '').trim();
    if (vn && !triedVendorNames.includes(vn)) triedVendorNames.push(vn);
    if (
      env.status === 'accepted' ||
      env.status === 'replied' ||
      env.status === 'ordered' ||
      Boolean(env.acceptedAtIso)
    ) {
      return { outcome: 'already_handled' };
    }
    if (env.noBakerAcceptedAlertAtIso) {
      alreadyNotifiedNoBaker = true;
    }
  }

  let nextVendor = null;
  if (triedVendorIds.size < MAX_AUTO_ASSIGNED_VENDORS) {
    nextVendor = await findBestMatchingFallbackVendor(supabase, {
      excludeVendorIds: triedVendorIds,
      category: String(sourceRow.vendor_category || 'Bakers & Cakes'),
      city: String(sourceRow.vendor_city || 'Hyderabad'),
      locality: sourceEnv.locality || '',
    });
  }

  if (!nextVendor) {
    if (!alreadyNotifiedNoBaker) {
      for (const gr of groupRows) {
        gr.env.noBakerAcceptedAlertAtIso = nowIso;
        gr.env.pendingAutoReassign = false;
        await supabase
          .from('bookings')
          .update({ notes: encodeLeadEnvelope(gr.env), updated_at: nowIso })
          .eq('id', String(gr.row.id));
      }
      await emailAdminNoBakerAccepted({
        reference: String(sourceRow.reference || leadId),
        itemNeeded: sourceEnv.itemNeeded,
        dateNeeded: sourceEnv.dateNeeded,
        locality: sourceEnv.locality,
        triedVendorNames,
      });
      if (opts.recordAudit) {
        await opts.recordAudit(
          supabase,
          { uid: 'auto-routing', email: 'auto@system' },
          {
            action: 'lead_no_baker_accepted',
            targetType: 'lead',
            targetId: leadId,
            targetLabel: String(sourceRow.reference || leadId),
            details: `No matching baker accepted after trying ${triedVendorNames.length} baker(s): ${triedVendorNames.join(', ')}. Admin emailed.`,
          }
        );
      }
    }
    return { outcome: 'no_baker_available' };
  }

  const nextVendorId = String(nextVendor.id);
  const nextVendorName = String(nextVendor.name || 'Baker').slice(0, 120);
  const updatedAssignedIds = Array.from(new Set([...triedVendorIds, nextVendorId]));
  const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
  const newLeadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
  const baseRef = String(sourceRow.reference || leadId).replace(/-R\d+$/i, '');
  const newRef = `${baseRef}-R${updatedAssignedIds.length - 1}`;

  const clonedEnv: StoredLeadEnvelope = {
    v: 1,
    groupId,
    status: 'new',
    chosenVendorId: sourceEnv.chosenVendorId || String(sourceRow.vendor_id || ''),
    chosenVendorName: sourceEnv.chosenVendorName || String(sourceRow.vendor_name || ''),
    routingModeAtCreate: 'direct_to_vendor',
    sentToVendorAtIso: nowIso,
    sentBy: 'auto',
    customerName: sourceEnv.customerName,
    customerPhone: sourceEnv.customerPhone,
    phoneLast4: sourceEnv.phoneLast4,
    phoneHash: sourceEnv.phoneHash,
    itemNeeded: sourceEnv.itemNeeded,
    ...(sourceEnv.productId ? { productId: sourceEnv.productId } : {}),
    dateNeeded: sourceEnv.dateNeeded,
    locality: sourceEnv.locality,
    ...(sourceEnv.budgetInr ? { budgetInr: sourceEnv.budgetInr } : {}),
    ...(sourceEnv.notes ? { notes: sourceEnv.notes } : {}),
    consentAcceptedAt: sourceEnv.consentAcceptedAt,
    consentPolicyVersion: sourceEnv.consentPolicyVersion,
    ...(sourceEnv.whatsappOptIn ? { whatsappOptIn: true } : {}),
    reminderCount: 0,
    reassignedFromLeadId: leadId,
    assignedVendorIds: updatedAssignedIds,
    bakerActionNonce: generateBakerActionNonce(),
  };

  const insertRow = {
    id: newLeadId,
    reference: newRef,
    customer_id: String(sourceRow.customer_id || 'lead-guest'),
    vendor_id: nextVendorId,
    vendor_owner_id: String(nextVendor.owner_id || 'platform'),
    vendor_name: nextVendorName,
    vendor_city: String(nextVendor.city || sourceRow.vendor_city || 'Hyderabad').slice(0, 120),
    vendor_category: String(nextVendor.category || sourceRow.vendor_category || 'Bakers & Cakes').slice(0, 80),
    package_name: sourceEnv.itemNeeded.slice(0, 240),
    estimated_usd: Number(sourceRow.estimated_usd || 0),
    event_date: sourceEnv.dateNeeded,
    guests: 1,
    customer_name: `Customer •••• ${sourceEnv.phoneLast4}`,
    customer_email: 'lead-private',
    notes: encodeLeadEnvelope(clonedEnv),
    status: bookingStatusForLead('new'),
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { error: insErr } = await supabase.from('bookings').insert(insertRow);
  if (insErr) throw new Error(insErr.message);

  for (const gr of groupRows) {
    gr.env.assignedVendorIds = updatedAssignedIds;
    gr.env.pendingAutoReassign = false;
    await supabase
      .from('bookings')
      .update({ notes: encodeLeadEnvelope(gr.env), updated_at: nowIso })
      .eq('id', String(gr.row.id));
  }

  // Automatically notify the new matching baker via approved WhatsApp template
  await sendBakerLeadRequestWhatsApp(supabase, insertRow, clonedEnv, {
    bakerWhatsapp: typeof nextVendor.whatsapp_number === 'string' ? nextVendor.whatsapp_number : '',
    isReminder: false,
    now,
  });

  if (opts.recordAudit) {
    await opts.recordAudit(
      supabase,
      { uid: 'auto-routing', email: 'auto@system' },
      {
        action: 'lead_auto_reassigned',
        targetType: 'lead',
        targetId: newLeadId,
        targetLabel: `${newRef} -> ${nextVendorName}`,
        details: `Auto-reassigned from ${String(sourceRow.vendor_name)} (${opts.triggerReason}) to matching baker ${nextVendorName} (${updatedAssignedIds.length}/${MAX_AUTO_ASSIGNED_VENDORS}).`,
      }
    );
  }

  return {
    outcome: 'reassigned',
    newLeadId,
    newVendorName: nextVendorName,
  };
}

export async function syncLeadWhatsAppDeliveryStatus(
  supabase: SupabaseClient | null,
  update: WhatsAppDeliveryStatusUpdate
): Promise<void> {
  if (!supabase || !update.messageId) return;
  const escapedMsgId = escapeLikePattern(update.messageId);
  const { data: rows, error } = await supabase
    .from('bookings')
    .select('*')
    .like('id', 'lead-%')
    .ilike('notes', `%"messageId":"${escapedMsgId}"%`)
    .limit(5);
  if (error || !Array.isArray(rows) || rows.length === 0) return;

  for (const row of rows as Array<Record<string, unknown>>) {
    const env = parseLeadEnvelope(row);
    if (!env) continue;
    const applied = applyDeliveryStatusUpdateToDispatches(env.dispatches, update);
    if (!applied.changed) continue;
    env.dispatches = applied.nextDispatches;

    let shouldEmailFailure = false;
    if (applied.failedEntry) {
      const alertKey = `webhook_fail:${applied.failedEntry.dispatchKey}`;
      if (!env.adminFailureAlertsSent?.[alertKey]) {
        env.adminFailureAlertsSent = {
          ...(env.adminFailureAlertsSent || {}),
          [alertKey]: update.receivedAtIso,
        };
        shouldEmailFailure = true;
      }
    }

    await supabase
      .from('bookings')
      .update({
        notes: encodeLeadEnvelope(env),
        updated_at: update.receivedAtIso,
      })
      .eq('id', String(row.id));

    if (shouldEmailFailure && applied.failedEntry) {
      await emailAdminLeadSendFailure({
        reference: String(row.reference || row.id),
        leadId: String(row.id),
        vendorName: String(row.vendor_name || 'Baker'),
        recipientRole: applied.failedEntry.recipientRole,
        trigger: applied.failedEntry.trigger,
        reason: applied.failedEntry.reason || 'webhook_delivery_failed',
        error: applied.failedEntry.error,
      });
    }
  }
}

export interface LeadRoutingSchedulerResult {
  ok: true;
  quietHoursPaused: boolean;
  checkedCount: number;
  releasedQueuedCount: number;
  reminded30mCount: number;
  reassigned2hCount: number;
  noBakerAlertedCount: number;
  reviewInvitesSentCount: number;
  ranAtIso: string;
}

/**
 * Scheduled server job for automatic lead routing:
 * - Pauses overnight 9:00 PM – 9:00 AM IST (no baker pings, reminders, reassignments, or reviews overnight)
 * - Releases leads queued during overnight quiet hours (and any legacy pending_review leads)
 * - Reminds baker after 30 active daytime minutes
 * - Auto-reassigns to next matching baker after 2 active daytime hours (or pending overnight Decline)
 * - Sends post-event review requests after dateNeeded for accepted leads
 */
export async function runLeadRoutingScheduler(
  supabase: SupabaseClient,
  opts: {
    now?: Date;
    recordAudit?: LeadsRouteDeps['recordAdminAuditLog'];
  } = {}
): Promise<LeadRoutingSchedulerResult> {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();

  if (isIstQuietHours(now)) {
    return {
      ok: true,
      quietHoursPaused: true,
      checkedCount: 0,
      releasedQueuedCount: 0,
      reminded30mCount: 0,
      reassigned2hCount: 0,
      noBakerAlertedCount: 0,
      reviewInvitesSentCount: 0,
      ranAtIso: nowIso,
    };
  }

  const thirtyFiveDaysAgoIso = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await supabase
    .from('bookings')
    .select('*')
    .like('id', 'lead-%')
    .gte('created_at', thirtyFiveDaysAgoIso)
    .neq('customer_email', 'deleted')
    .order('created_at', { ascending: true })
    .limit(250);

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return {
      ok: true,
      quietHoursPaused: false,
      checkedCount: 0,
      releasedQueuedCount: 0,
      reminded30mCount: 0,
      reassigned2hCount: 0,
      noBakerAlertedCount: 0,
      reviewInvitesSentCount: 0,
      ranAtIso: nowIso,
    };
  }

  let releasedQueuedCount = 0;
  let reminded30mCount = 0;
  let reassigned2hCount = 0;
  let noBakerAlertedCount = 0;
  let reviewInvitesSentCount = 0;

  for (const row of rows as Array<Record<string, unknown>>) {
    const leadId = String(row.id || '');
    const vendorId = String(row.vendor_id || '');
    if (!leadId || !vendorId || vendorId === 'platform-event-planner') continue;

    const env = parseLeadEnvelope(row);
    if (!env || env.piiDeletedAtIso || env.spamReported || env.status === 'rejected_spam') continue;

    // 1. Auto-release any legacy pending_review leads immediately
    if (env.status === 'pending_review') {
      env.status = 'new';
      env.sentToVendorAtIso = nowIso;
      env.sentBy = 'auto';
      env.bakerActionNonce = env.bakerActionNonce || generateBakerActionNonce();
      const { data: claimed } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead('new'),
          updated_at: nowIso,
        })
        .eq('id', leadId)
        .like('notes', '%"status":"pending_review"%')
        .select('id');
      if (Array.isArray(claimed) && claimed.length > 0) {
        releasedQueuedCount += 1;
        await sendBakerLeadRequestWhatsApp(supabase, row, env, { isReminder: false, now });
      }
      continue;
    }

    // 2. Process declined leads that waited overnight for auto-reassignment
    if (env.status === 'lost' && env.pendingAutoReassign) {
      const reassignRes = await autoReassignLeadToNextBaker(supabase, row, env, {
        triggerReason: env.lostReason || 'Baker declined overnight',
        alreadyMarkedLost: true,
        now,
        recordAudit: opts.recordAudit,
      });
      if (reassignRes.outcome === 'reassigned') reassigned2hCount += 1;
      else if (reassignRes.outcome === 'no_baker_available') noBakerAlertedCount += 1;
      continue;
    }

    // 3. Active unaccepted leads (new or seen)
    if (env.status === 'new' || env.status === 'seen') {
      const bakerDispatch = env.dispatches?.baker_new_lead;

      // 3a. Release baker alert queued during overnight quiet hours (resetting timer to 9am wake-up)
      if (bakerDispatch?.status === 'queued_quiet_hours') {
        env.sentToVendorAtIso = nowIso;
        await supabase
          .from('bookings')
          .update({ notes: encodeLeadEnvelope(env), updated_at: nowIso })
          .eq('id', leadId);
        const sendRes = await sendBakerLeadRequestWhatsApp(supabase, row, env, {
          isReminder: false,
          now,
        });
        if (sendRes.status === 'sent') releasedQueuedCount += 1;
        continue;
      }

      const sentAtMs = Date.parse(env.sentToVendorAtIso || String(row.created_at || ''));
      if (!Number.isFinite(sentAtMs)) continue;
      const activeMins = computeActiveIstMinutes(sentAtMs, now.getTime());

      // 3b. Reassign at 2 active hours (120 mins)
      if (activeMins >= AUTO_REASSIGN_MINUTES) {
        const reassignRes = await autoReassignLeadToNextBaker(supabase, row, env, {
          triggerReason: 'No baker response within 2 active hours — auto-reassigned',
          now,
          recordAudit: opts.recordAudit,
        });
        if (reassignRes.outcome === 'reassigned') reassigned2hCount += 1;
        else if (reassignRes.outcome === 'no_baker_available') noBakerAlertedCount += 1;
        continue;
      }

      // 3c. Remind baker at 30 active minutes (only once, prevented by idempotent dispatchKey)
      if (activeMins >= AUTO_REMINDER_MINUTES && !env.dispatches?.baker_reminder_30m) {
        const remRes = await sendBakerLeadRequestWhatsApp(supabase, row, env, {
          isReminder: true,
          now,
        });
        if (remRes.status === 'sent') {
          reminded30mCount += 1;
          const adapter = createSupabaseLeadDispatchAdapter(supabase);
          const refreshed = await adapter.loadRow(leadId);
          if (refreshed) {
            refreshed.env.reminderCount = Number(refreshed.env.reminderCount || 0) + 1;
            refreshed.env.lastReminderAtIso = nowIso;
            refreshed.env.lastReminderBy = 'auto-scheduler';
            await adapter.saveEnv(leadId, refreshed.env, nowIso);
          }
        }
      }
      continue;
    }

    // 4. Post-event review request for accepted / replied / ordered leads after event date
    if (
      (env.status === 'accepted' || env.status === 'replied' || env.status === 'ordered') &&
      !env.reviewInviteSentAtIso &&
      !env.dispatches?.customer_review &&
      isAfterEventDateIst(env.dateNeeded, now)
    ) {
      const revRes = await sendCustomerPostEventReviewWhatsApp(supabase, row, env, { now });
      if (revRes && revRes.status === 'sent') {
        reviewInvitesSentCount += 1;
      }
    }
  }

  return {
    ok: true,
    quietHoursPaused: false,
    checkedCount: rows.length,
    releasedQueuedCount,
    reminded30mCount,
    reassigned2hCount,
    noBakerAlertedCount,
    reviewInvitesSentCount,
    ranAtIso: nowIso,
  };
}

export async function runAutoSendPendingLeads(
  supabase: SupabaseClient,
  recordAudit?: LeadsRouteDeps['recordAdminAuditLog']
): Promise<{ autoSentCount: number; checked: number }> {
  const res = await runLeadRoutingScheduler(supabase, { recordAudit });
  return {
    autoSentCount: res.releasedQueuedCount,
    checked: res.checkedCount,
  };
}

function serializeLeadForClient(
  row: Record<string, unknown>,
  env: StoredLeadEnvelope,
  opts: {
    unlockContact: boolean;
    vendorMeta?: { slug?: string; planTier?: string; whatsappNumber?: string };
    includeVendorWhatsapp?: boolean;
  }
) {
  const createdAtIso = typeof row.created_at === 'string' ? row.created_at : new Date().toISOString();
  const isDeleted = Boolean(env.piiDeletedAtIso);
  const last4 = isDeleted ? '••••' : env.phoneLast4 || '••••';
  const customerNameMasked = isDeleted ? 'Customer data deleted' : `Customer •••• ${last4}`;
  const customerPhoneMasked = isDeleted ? 'Deleted' : `••••••${last4}`;
  const responseTimeMinutes = computeResponseMinutes(
    env.sentToVendorAtIso || createdAtIso,
    env.acceptedAtIso
  );
  const showContact = opts.unlockContact && !isDeleted;

  return {
    id: String(row.id || ''),
    reference: String(row.reference || row.id || ''),
    groupId: env.groupId || String(row.id || ''),
    vendorId: String(row.vendor_id || ''),
    vendorOwnerId: String(row.vendor_owner_id || ''),
    vendorName: String(row.vendor_name || ''),
    vendorSlug: opts.vendorMeta?.slug,
    vendorCity: String(row.vendor_city || ''),
    vendorCategory: String(row.vendor_category || ''),
    vendorPlanTier: opts.vendorMeta?.planTier,
    ...(opts.includeVendorWhatsapp && opts.vendorMeta?.whatsappNumber
      ? { vendorWhatsapp: opts.vendorMeta.whatsappNumber }
      : {}),
    chosenVendorId: env.chosenVendorId || String(row.vendor_id || ''),
    chosenVendorName: env.chosenVendorName || String(row.vendor_name || ''),
    status: env.status,
    routingModeAtCreate: env.routingModeAtCreate,
    sentToVendorAtIso: env.sentToVendorAtIso,
    sentBy: env.sentBy,
    adminNote: env.adminNote,
    rejectedAtIso: env.rejectedAtIso,
    rejectedReason: env.rejectedReason,
    isContactUnlocked: showContact,
    customerNameMasked,
    customerPhoneMasked,
    phoneLast4: last4,
    ...(showContact
      ? {
          customerName: env.customerName,
          customerPhone: env.customerPhone,
        }
      : {}),
    itemNeeded: env.itemNeeded || String(row.package_name || ''),
    productId: env.productId,
    dateNeeded: env.dateNeeded || String(row.event_date || ''),
    locality: isDeleted ? 'Redacted' : env.locality || String(row.vendor_city || ''),
    budgetInr: typeof env.budgetInr === 'number' && env.budgetInr > 0 ? env.budgetInr : undefined,
    notes: isDeleted ? undefined : env.notes,
    consentAcceptedAt: env.consentAcceptedAt,
    consentPolicyVersion: env.consentPolicyVersion || '2026-12-01',
    createdAtIso,
    seenAtIso: env.seenAtIso,
    acceptedAtIso: env.acceptedAtIso,
    repliedAtIso: env.repliedAtIso,
    orderedAtIso: env.orderedAtIso,
    lostAtIso: env.lostAtIso,
    responseTimeMinutes,
    orderValueInr: env.orderValueInr,
    lostReason: env.lostReason,
    spamReported: Boolean(env.spamReported),
    spamReportReason: env.spamReportReason,
    spamReportedAtIso: env.spamReportedAtIso,
    reminderCount: Number(env.reminderCount || 0),
    lastReminderAtIso: env.lastReminderAtIso,
    lastReminderBy: env.lastReminderBy,
    reassignedFromLeadId: env.reassignedFromLeadId,
    reassignedVendorCount: Array.isArray(env.assignedVendorIds)
      ? Math.max(1, env.assignedVendorIds.length)
      : 1,
    assignedVendorIds: Array.isArray(env.assignedVendorIds) ? env.assignedVendorIds : [String(row.vendor_id || '')],
    customerReassignNote: env.customerReassignNote,
    piiDeletedAtIso: env.piiDeletedAtIso,
    declinedAtIso: env.declinedAtIso,
    pendingAutoReassign: Boolean(env.pendingAutoReassign),
    noBakerAcceptedAlertAtIso: env.noBakerAcceptedAlertAtIso,
    reviewInviteSentAtIso: env.reviewInviteSentAtIso,
    whatsappDeliveries: env.dispatches ? Object.values(env.dispatches) : [],
  };
}

function buildResponsivenessByVendor(
  rows: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }>
): Record<
  string,
  {
    vendorId: string;
    totalLeads: number;
    acceptedCount: number;
    acceptRatePercent: number | null;
    avgAcceptMinutes: number | null;
  }
> {
  const byVendor: Record<string, { total: number; accepted: number; totalAcceptMins: number; timedAccepts: number }> = {};
  for (const { row, env } of rows) {
    if (env.spamReported || env.status === 'pending_review' || env.status === 'rejected_spam') continue;
    const vid = String(row.vendor_id || '');
    if (!vid || vid === 'platform-event-planner') continue;
    if (!byVendor[vid]) {
      byVendor[vid] = { total: 0, accepted: 0, totalAcceptMins: 0, timedAccepts: 0 };
    }
    byVendor[vid].total += 1;
    const isAccepted =
      Boolean(env.acceptedAtIso) ||
      env.status === 'accepted' ||
      env.status === 'replied' ||
      env.status === 'ordered';
    if (isAccepted) {
      byVendor[vid].accepted += 1;
      const mins = computeResponseMinutes(
        env.sentToVendorAtIso || String(row.created_at || ''),
        env.acceptedAtIso
      );
      if (mins !== null) {
        byVendor[vid].totalAcceptMins += mins;
        byVendor[vid].timedAccepts += 1;
      }
    }
  }

  const out: Record<
    string,
    {
      vendorId: string;
      totalLeads: number;
      acceptedCount: number;
      acceptRatePercent: number | null;
      avgAcceptMinutes: number | null;
    }
  > = {};
  for (const [vendorId, stats] of Object.entries(byVendor)) {
    out[vendorId] = {
      vendorId,
      totalLeads: stats.total,
      acceptedCount: stats.accepted,
      acceptRatePercent:
        stats.total > 0 ? Math.round((stats.accepted / stats.total) * 100) : null,
      avgAcceptMinutes:
        stats.timedAccepts > 0
          ? Math.round((stats.totalAcceptMins / stats.timedAccepts) * 10) / 10
          : null,
    };
  }
  return out;
}

function extractVendorLeadModeFromCustomLinks(rawCustomLinks: unknown): boolean {
  if (!Array.isArray(rawCustomLinks)) return true;
  for (const item of rawCustomLinks) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.id === '__fmb_ordering_config__' && obj.config && typeof obj.config === 'object') {
      const cfg = obj.config as Record<string, unknown>;
      return cfg.leadModeEnabled !== false;
    }
  }
  return true;
}

function extractVendorWhatsappOptInFromCustomLinks(rawCustomLinks: unknown): boolean {
  if (!Array.isArray(rawCustomLinks)) return false;
  for (const item of rawCustomLinks) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.id === '__fmb_ordering_config__' && obj.config && typeof obj.config === 'object') {
      const cfg = obj.config as Record<string, unknown>;
      return cfg.whatsappNotificationsOptIn === true;
    }
  }
  return false;
}

function formatReminderMessageServer(
  template: string,
  params: { vendorName: string; itemNeeded: string; dateNeeded: string; dashboardUrl: string }
): string {
  const base = (template || '').trim() || DEFAULT_LEAD_REMINDER_TEMPLATE;
  return base
    .replace(/\{vendor\}/gi, params.vendorName)
    .replace(/\{item\}/gi, params.itemNeeded)
    .replace(/\{date\}/gi, params.dateNeeded)
    .replace(/\{dashboard link\}/gi, params.dashboardUrl)
    .replace(/\{dashboard_link\}/gi, params.dashboardUrl);
}

function safeId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
}

export function registerLeadsRoutes(router: MicroRouter, deps: LeadsRouteDeps): void {
  const {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    handleApiError,
    recordAdminAuditLog,
    verifyFirebaseIdToken,
  } = deps;

  // Register webhook delivery status sync hook for lead WhatsApp messages
  registerWhatsAppDeliveryStatusHook(syncLeadWhatsAppDeliveryStatus);

  // 1. Public funnel open tracker (rate-limited per IP, no PII)
  router.post('/leads/track-open', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-open-ip', clientIp),
        15 * 60,
        40
      );
      if (!rl.allowed) {
        return res.json({ ok: true, throttled: true });
      }
      await incrementFormOpenedCount(supabase);
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  // 2. Public real vendor response-time hint (never invents data, returns null if no accepted leads)
  router.get('/leads/vendor-response-hint/:vendorId', async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = safeId(req.params.vendorId);
      if (!vendorId) return res.json({ avgReplyHours: null, sampleCount: 0 });
      const { data, error } = await supabase
        .from('bookings')
        .select('id, vendor_id, notes, created_at')
        .eq('vendor_id', vendorId)
        .like('id', 'lead-%')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);

      const acceptedMins: number[] = [];
      for (const r of (data || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(r);
        if (
          !env ||
          env.spamReported ||
          env.status === 'pending_review' ||
          env.status === 'rejected_spam' ||
          !env.acceptedAtIso
        ) {
          continue;
        }
        const mins = computeResponseMinutes(
          env.sentToVendorAtIso || String(r.created_at || ''),
          env.acceptedAtIso
        );
        if (mins !== null) acceptedMins.push(mins);
      }
      if (acceptedMins.length === 0) {
        return res.json({ avgReplyHours: null, sampleCount: 0 });
      }
      const avgMins = acceptedMins.reduce((s, v) => s + v, 0) / acceptedMins.length;
      const avgHours = Math.max(0.5, Math.round((avgMins / 60) * 10) / 10);
      res.json({ avgReplyHours: avgHours, sampleCount: acceptedMins.length });
    } catch {
      res.json({ avgReplyHours: null, sampleCount: 0 });
    }
  });

  // 3. Public Customer Lead Submission
  router.post('/leads', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

      // Honeypot check
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return res.status(400).json({ error: 'Unable to submit request.' });
      }

      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-create-ip', clientIp),
        15 * 60,
        6
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many quote requests from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }

      const phoneCheck = normalizeIndianMobileServer(body.phone);
      if (!phoneCheck.ok) {
        return res.status(400).json({ error: phoneCheck.error });
      }

      // Per-phone rate limit (hashed, never stored as plaintext key)
      const phoneRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-create-phone', phoneCheck.normalized),
        15 * 60,
        3
      );
      if (!phoneRl.allowed) {
        return res.status(429).json({
          error: `You have sent several requests recently. Please try again in ${Math.ceil(phoneRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }

      if (body.consentAccepted !== true) {
        return res.status(400).json({
          error: 'Please tick the consent checkbox to share your request with the vendor and FindMyBites.',
        });
      }

      const vendorId = safeId(body.vendorId);
      if (!vendorId) {
        return res.status(400).json({ error: 'Please select a valid vendor.' });
      }

      const customerName = stripHtmlAndControl(body.name, 80);
      const itemNeeded = stripHtmlAndControl(body.itemNeeded, 160);
      const locality = stripHtmlAndControl(body.locality, 100);
      const notes = stripHtmlAndControl(body.notes, 500);
      const productId = safeId(body.productId) || undefined;
      const dateNeeded = stripHtmlAndControl(body.dateNeeded, 20);

      if (customerName.length < 2) {
        return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      }
      if (itemNeeded.length < 2) {
        return res.status(400).json({ error: 'Please tell us what you need.' });
      }
      if (locality.length < 2) {
        return res.status(400).json({ error: 'Please enter your locality or city.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateNeeded)) {
        return res.status(400).json({ error: 'Please select the date needed (YYYY-MM-DD).' });
      }

      // Allow today (with 24h timezone buffer) or future up to 2 years ahead
      const minDateMs = Date.now() - 36 * 60 * 60 * 1000;
      const maxDateMs = Date.now() + 730 * 24 * 60 * 60 * 1000;
      const parsedDateMs = Date.parse(`${dateNeeded}T12:00:00Z`);
      if (!Number.isFinite(parsedDateMs) || parsedDateMs < minDateMs || parsedDateMs > maxDateMs) {
        return res.status(400).json({ error: 'Please pick a valid upcoming date.' });
      }

      if (
        containsSpam(customerName) ||
        containsSpam(itemNeeded) ||
        containsSpam(locality) ||
        containsSpam(notes)
      ) {
        return res.status(400).json({
          error: 'Please remove links or promotional text and describe your order clearly.',
        });
      }

      let budgetInr: number | undefined;
      if (body.budgetInr !== undefined && body.budgetInr !== null && body.budgetInr !== '') {
        const parsedBudget = Math.round(Number(body.budgetInr));
        if (!Number.isFinite(parsedBudget) || parsedBudget < 0 || parsedBudget > 10_000_000) {
          return res.status(400).json({ error: 'Budget must be a valid amount in ₹.' });
        }
        if (parsedBudget > 0) budgetInr = parsedBudget;
      }

      const leadSettings = await fetchLeadSettings(supabase);
      if (!leadSettings.leadModeMasterEnabled) {
        return res.status(400).json({
          error: 'Quote requests are currently turned off. Please contact the vendor directly.',
        });
      }

      const { data: vendorRow, error: vendorErr } = await supabase
        .from('vendors')
        .select('id, owner_id, name, slug, city, category, status, whatsapp_number, custom_links')
        .eq('id', vendorId)
        .maybeSingle();
      if (vendorErr) throw new Error(vendorErr.message);
      if (!vendorRow || vendorRow.status === 'paused') {
        return res.status(404).json({ error: 'This store is currently unavailable.' });
      }

      if (!extractVendorLeadModeFromCustomLinks(vendorRow.custom_links)) {
        return res.status(400).json({
          error: 'This store uses direct WhatsApp enquiries instead of quote forms.',
        });
      }

      // Optional signed-in customer UID
      let customerUid = 'lead-guest';
      try {
        const authHeader = String(req.headers?.authorization || '');
        if (authHeader.startsWith('Bearer ') && verifyFirebaseIdToken) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) customerUid = decoded.uid;
        }
      } catch {
        // guest allowed
      }

      const pHash = hashPhone(phoneCheck.normalized);
      const matchingPhoneHashes = new Set(getAllPhoneHashVariants(phoneCheck.normalized));
      const normalizedItemKey = itemNeeded.toLowerCase();
      const thirtyMinsAgoIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

      // Prevent duplicate leads for same phone, vendor, and product within 30 minutes
      const { data: recentVendorLeads } = await supabase
        .from('bookings')
        .select('id, reference, notes, created_at')
        .eq('vendor_id', vendorId)
        .like('id', 'lead-%')
        .gte('created_at', thirtyMinsAgoIso)
        .limit(50);

      for (const recent of (recentVendorLeads || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(recent);
        if (!env || env.piiDeletedAtIso) continue;
        if (
          matchingPhoneHashes.has(env.phoneHash) &&
          (env.itemNeeded || '').trim().toLowerCase() === normalizedItemKey
        ) {
          return res.status(409).json({
            error: `You already sent this quote request to ${String(vendorRow.name)} within the last 30 minutes (Ref: ${String(recent.reference)}).`,
            reference: String(recent.reference),
          });
        }
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const leadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
      const reference = `FMB-L${randCode}`;

      // Fully automatic lead routing — no manual admin-review hold step
      const initialStatus: LeadStatus = 'new';

      const envelope: StoredLeadEnvelope = {
        v: 1,
        groupId: leadId,
        status: initialStatus,
        chosenVendorId: String(vendorRow.id),
        chosenVendorName: String(vendorRow.name || 'Vendor').slice(0, 120),
        routingModeAtCreate: 'direct_to_vendor',
        sentToVendorAtIso: nowIso,
        sentBy: 'auto',
        customerName,
        customerPhone: phoneCheck.normalized,
        phoneLast4: phoneCheck.last4,
        phoneHash: pHash,
        itemNeeded,
        ...(productId ? { productId } : {}),
        dateNeeded,
        locality,
        ...(budgetInr ? { budgetInr } : {}),
        ...(notes ? { notes } : {}),
        consentAcceptedAt: nowIso,
        consentPolicyVersion: LEAD_POLICY_VERSION,
        whatsappOptIn: true,
        ...(body.whatsappMarketingOptIn === true
          ? {
              whatsappMarketingOptIn: true,
              whatsappMarketingOptInAtIso: nowIso,
              whatsappMarketingOptInSource: 'lead_quote_form',
            }
          : {}),
        reminderCount: 0,
        assignedVendorIds: [String(vendorRow.id)],
        bakerActionNonce: generateBakerActionNonce(),
      };

      const row = {
        id: leadId,
        reference,
        customer_id: customerUid,
        vendor_id: String(vendorRow.id),
        vendor_owner_id: String(vendorRow.owner_id || 'platform'),
        vendor_name: String(vendorRow.name || 'Vendor').slice(0, 120),
        vendor_city: String(vendorRow.city || 'Hyderabad').slice(0, 120),
        vendor_category: String(vendorRow.category || 'Bakers & Cakes').slice(0, 80),
        package_name: itemNeeded.slice(0, 240),
        estimated_usd: budgetInr ? Math.round((budgetInr / 84) * 100) / 100 : 0,
        event_date: dateNeeded,
        guests: 1,
        // Never expose raw customer name/phone in the top-level booking columns
        customer_name: `Customer •••• ${phoneCheck.last4}`,
        customer_email: 'lead-private',
        notes: encodeLeadEnvelope(envelope),
        status: bookingStatusForLead(initialStatus),
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { error: insertErr } = await supabase.from('bookings').insert(row);
      if (insertErr) throw new Error(insertErr.message);

      // Compute REAL vendor average reply hours
      let avgReplyHours: number | null = null;
      const { data: priorVendorLeads } = await supabase
        .from('bookings')
        .select('id, notes, created_at')
        .eq('vendor_id', vendorId)
        .like('id', 'lead-%')
        .limit(100);
      const minsList: number[] = [];
      for (const r of (priorVendorLeads || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(r);
        if (
          !env ||
          env.spamReported ||
          env.status === 'pending_review' ||
          env.status === 'rejected_spam' ||
          !env.acceptedAtIso
        ) {
          continue;
        }
        const m = computeResponseMinutes(
          env.sentToVendorAtIso || String(r.created_at || ''),
          env.acceptedAtIso
        );
        if (m !== null) minsList.push(m);
      }
      if (minsList.length > 0) {
        const avgMins = minsList.reduce((a, b) => a + b, 0) / minsList.length;
        avgReplyHours = Math.max(0.5, Math.round((avgMins / 60) * 10) / 10);
      }

      // Automatically send approved WhatsApp templates to baker (with private Accept/Decline link,
      // pausing 9pm–9am IST), customer (immediate confirmation), and FindMyBites admin alert WhatsApp
      // (when enabled & approved). Executed sequentially on the lead row so atomic updated_at claims
      // never collide and drop a recipient.
      await sendBakerLeadRequestWhatsApp(supabase, row, envelope, {
        bakerWhatsapp: typeof vendorRow.whatsapp_number === 'string' ? vendorRow.whatsapp_number : '',
        isReminder: false,
        now,
      }).catch(() => {});
      await sendCustomerLeadConfirmationWhatsApp(supabase, row, envelope, { now }).catch(() => {});
      await sendAdminLeadCopyWhatsApp(supabase, row, envelope, { now }).catch(() => {});

      // Separate customer marketing opt-in (cake & event offers near me; unchecked by default)
      if (body.whatsappMarketingOptIn === true) {
        void recordCustomerMarketingOptIn(supabase, {
          phone: phoneCheck.normalized,
          optedIn: true,
          source: 'lead_quote_form',
          name: customerName,
          city: String(vendorRow.city || 'Hyderabad'),
          area: locality,
          category: String(vendorRow.category || 'Bakers & Cakes'),
        });
      }

      res.status(201).json({
        ok: true,
        leadId,
        reference,
        routingMode: 'direct_to_vendor',
        vendorName: String(vendorRow.name),
        avgReplyHours,
        quietHoursActive: isIstQuietHours(now),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not submit your quote request. Please try again.');
    }
  });

  // 3c. Private Tokenized Baker Lead Response (GET summary / POST Accept or Decline)
  router.get('/leads/respond/:token', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-respond-get', clientIp),
        15 * 60,
        40
      );
      if (!rl.allowed) {
        return res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      }

      const parsed = parseBakerActionToken(req.params.token);
      if (!parsed) {
        return res.status(404).json({ error: 'Invalid or expired lead link.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', parsed.leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Invalid or expired lead link.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env || !verifyBakerActionSecret(parsed.leadId, env.bakerActionNonce, parsed.secret)) {
        return res.status(404).json({ error: 'Invalid or expired lead link.' });
      }
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: 'This enquiry has expired and customer data was removed.' });
      }

      // Mark seen when baker opens the link for the first time
      if (env.status === 'new') {
        const nowIso = new Date().toISOString();
        env.status = 'seen';
        env.seenAtIso = env.seenAtIso || nowIso;
        await supabase
          .from('bookings')
          .update({
            notes: encodeLeadEnvelope(env),
            status: bookingStatusForLead('seen'),
            updated_at: nowIso,
          })
          .eq('id', parsed.leadId);
      }

      const isAccepted =
        env.status === 'accepted' ||
        env.status === 'replied' ||
        env.status === 'ordered' ||
        Boolean(env.acceptedAtIso);
      const customerDigits = isAccepted ? env.customerPhone.replace(/\D/g, '') : '';
      const vendorReplyWaUrl =
        isAccepted && customerDigits.length >= 10
          ? `https://wa.me/${customerDigits}?text=${encodeURIComponent(
              `Hi ${env.customerName || 'there'}, this is ${String(row.vendor_name)} replying to your FindMyBites enquiry (${String(row.reference)}) for "${env.itemNeeded}" needed on ${env.dateNeeded}.`
            )}`
          : null;

      return res.json({
        ok: true,
        lead: {
          reference: String(row.reference || parsed.leadId),
          vendorName: String(row.vendor_name || 'Baker'),
          status: env.status,
          itemNeeded: env.itemNeeded,
          dateNeeded: env.dateNeeded,
          locality: env.locality,
          budgetInr: env.budgetInr,
          notes: env.notes,
          customerNameMasked: `Customer •••• ${env.phoneLast4}`,
          createdAtIso: String(row.created_at || ''),
          acceptedAtIso: env.acceptedAtIso,
          declinedAtIso: env.declinedAtIso,
          lostReason: env.lostReason,
          ...(isAccepted
            ? {
                customerName: env.customerName,
                customerPhone: env.customerPhone,
                vendorReplyWaUrl,
              }
            : {}),
        },
      });
    } catch (err) {
      handleApiError(res, err, 'Could not load this enquiry.');
    }
  });

  router.post('/leads/respond/:token', async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-respond-post', clientIp),
        15 * 60,
        25
      );
      if (!rl.allowed) {
        return res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      }

      const parsed = parseBakerActionToken(req.params.token);
      if (!parsed) {
        return res.status(404).json({ error: 'Invalid or expired lead link.' });
      }

      const actionRaw = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
      if (actionRaw !== 'accept' && actionRaw !== 'decline') {
        return res.status(400).json({ error: 'Action must be "accept" or "decline".' });
      }
      const declineReason = stripHtmlAndControl(req.body?.reason, 200);

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', parsed.leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Invalid or expired lead link.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env || !verifyBakerActionSecret(parsed.leadId, env.bakerActionNonce, parsed.secret)) {
        return res.status(404).json({ error: 'Invalid or expired lead link.' });
      }
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: 'This enquiry has expired.' });
      }

      const now = new Date();
      const nowIso = now.toISOString();

      if (actionRaw === 'accept') {
        if (env.status === 'lost' || env.status === 'rejected_spam' || env.declinedAtIso) {
          return res.status(409).json({
            error: 'This enquiry was already declined or reassigned to another baker.',
          });
        }

        const alreadyAccepted = Boolean(env.acceptedAtIso);
        if (!alreadyAccepted) {
          env.status = 'accepted';
          env.seenAtIso = env.seenAtIso || nowIso;
          env.acceptedAtIso = nowIso;
          const { data: updated, error: updErr } = await supabase
            .from('bookings')
            .update({
              notes: encodeLeadEnvelope(env),
              status: bookingStatusForLead('accepted'),
              updated_at: nowIso,
            })
            .eq('id', parsed.leadId)
            .or('notes.ilike.%"status":"new"%,notes.ilike.%"status":"seen"%')
            .select('id');
          if (updErr) throw new Error(updErr.message);
          if (!Array.isArray(updated) || updated.length === 0) {
            return res.status(409).json({
              error: 'This enquiry was already updated. Please refresh the page.',
            });
          }
        }

        // Send customer the direct WhatsApp chat link via approved template (idempotent)
        await sendCustomerLeadAcceptedWhatsApp(supabase, row as Record<string, unknown>, env, {
          now,
        });

        const customerDigits = env.customerPhone.replace(/\D/g, '');
        const vendorReplyWaUrl =
          customerDigits.length >= 10
            ? `https://wa.me/${customerDigits}?text=${encodeURIComponent(
                `Hi ${env.customerName || 'there'}, this is ${String(row.vendor_name)} replying to your FindMyBites enquiry (${String(row.reference)}) for "${env.itemNeeded}" needed on ${env.dateNeeded}.`
              )}`
            : null;

        return res.json({
          ok: true,
          action: 'accepted',
          lead: {
            reference: String(row.reference || parsed.leadId),
            vendorName: String(row.vendor_name || 'Baker'),
            status: 'accepted',
            itemNeeded: env.itemNeeded,
            dateNeeded: env.dateNeeded,
            locality: env.locality,
            budgetInr: env.budgetInr,
            notes: env.notes,
            acceptedAtIso: env.acceptedAtIso,
            customerName: env.customerName,
            customerPhone: env.customerPhone,
            vendorReplyWaUrl,
          },
        });
      }

      // action === 'decline'
      if (
        env.status === 'accepted' ||
        env.status === 'replied' ||
        env.status === 'ordered' ||
        Boolean(env.acceptedAtIso)
      ) {
        return res.status(409).json({
          error: 'You have already accepted this enquiry.',
        });
      }
      if (env.status === 'lost' || env.declinedAtIso) {
        return res.json({
          ok: true,
          action: 'declined',
          message: 'This enquiry has already been declined and passed to another matching baker.',
        });
      }

      env.status = 'lost';
      env.declinedAtIso = nowIso;
      env.lostAtIso = nowIso;
      env.lostReason = declineReason || 'Baker declined via private link';

      const { data: updated, error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead('lost'),
          updated_at: nowIso,
        })
        .eq('id', parsed.leadId)
        .or('notes.ilike.%"status":"new"%,notes.ilike.%"status":"seen"%')
        .select('id');
      if (updErr) throw new Error(updErr.message);
      if (!Array.isArray(updated) || updated.length === 0) {
        return res.status(409).json({
          error: 'This enquiry was already updated.',
        });
      }

      const reassignResult = await autoReassignLeadToNextBaker(
        supabase,
        row as Record<string, unknown>,
        env,
        {
          triggerReason: env.lostReason,
          alreadyMarkedLost: true,
          now,
          recordAudit: recordAdminAuditLog,
        }
      );

      return res.json({
        ok: true,
        action: 'declined',
        reassignmentOutcome: reassignResult.outcome,
        message:
          reassignResult.outcome === 'reassigned'
            ? 'Thank you for letting us know. We have automatically passed this enquiry to another matching baker.'
            : reassignResult.outcome === 'queued_quiet_hours'
              ? 'Thank you for letting us know. We will pass this enquiry to another matching baker at 9:00 AM IST.'
              : 'Thank you for letting us know. Our team has been notified to assist the customer.',
      });
    } catch (err) {
      handleApiError(res, err, 'Could not process your response.');
    }
  });

  // 3b. Plan your Event Concierge Quote Request (guest-friendly, saved to Admin Leads + Telegram alert)
  router.post('/leads/planner', async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

      // Honeypot check
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return res.status(400).json({ error: 'Unable to submit request.' });
      }

      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('planner-lead-ip', clientIp),
        15 * 60,
        5
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many quote requests from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }

      const phoneCheck = normalizeIndianMobileServer(body.phone);
      if (!phoneCheck.ok) {
        return res.status(400).json({ error: phoneCheck.error });
      }

      const phoneRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('planner-lead-phone', phoneCheck.normalized),
        15 * 60,
        3
      );
      if (!phoneRl.allowed) {
        return res.status(429).json({
          error: `You have sent several requests recently. Please try again in ${Math.ceil(phoneRl.retryAfterSeconds / 60)} minute(s).`,
        });
      }

      if (body.consentAccepted !== true) {
        return res.status(400).json({
          error: 'Please tick the consent checkbox so FindMyBites can connect you with local vendors.',
        });
      }

      const customerName = stripHtmlAndControl(body.name, 80);
      const itemNeeded = stripHtmlAndControl(body.itemNeeded, 160);
      const locality = stripHtmlAndControl(body.locality, 100);
      const notes = stripHtmlAndControl(body.notes, 500);
      const dateNeeded = stripHtmlAndControl(body.dateNeeded, 20);

      if (customerName.length < 2) {
        return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      }
      if (itemNeeded.length < 3) {
        return res.status(400).json({ error: 'Please briefly describe your event or order.' });
      }
      if (locality.length < 2) {
        return res.status(400).json({ error: 'Please enter your locality or city.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateNeeded)) {
        return res.status(400).json({ error: 'Please select the event date (YYYY-MM-DD).' });
      }

      const minDateMs = Date.now() - 36 * 60 * 60 * 1000;
      const maxDateMs = Date.now() + 730 * 24 * 60 * 60 * 1000;
      const parsedDateMs = Date.parse(`${dateNeeded}T12:00:00Z`);
      if (!Number.isFinite(parsedDateMs) || parsedDateMs < minDateMs || parsedDateMs > maxDateMs) {
        return res.status(400).json({ error: 'Please pick a valid upcoming date.' });
      }

      if (
        containsSpam(customerName) ||
        containsSpam(itemNeeded) ||
        containsSpam(locality) ||
        containsSpam(notes)
      ) {
        return res.status(400).json({
          error: 'Please remove links or promotional text and describe your event clearly.',
        });
      }

      let budgetInr: number | undefined;
      if (body.budgetInr !== undefined && body.budgetInr !== null && body.budgetInr !== '') {
        const parsedBudget = Math.round(Number(body.budgetInr));
        if (!Number.isFinite(parsedBudget) || parsedBudget < 0 || parsedBudget > 10_000_000) {
          return res.status(400).json({ error: 'Budget must be a valid amount in ₹.' });
        }
        if (parsedBudget > 0) budgetInr = parsedBudget;
      }

      // Optional signed-in customer UID
      let customerUid = 'planner-guest';
      try {
        const authHeader = String(req.headers?.authorization || '');
        if (authHeader.startsWith('Bearer ') && verifyFirebaseIdToken) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) customerUid = decoded.uid;
        }
      } catch {
        // guest allowed
      }

      const pHash = hashPhone(phoneCheck.normalized);
      const matchingPhoneHashes = new Set(getAllPhoneHashVariants(phoneCheck.normalized));
      const normalizedItemKey = itemNeeded.toLowerCase();
      const thirtyMinsAgoIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

      const { data: recentPlannerLeads } = await supabase
        .from('bookings')
        .select('id, reference, notes, created_at')
        .eq('vendor_id', 'platform-event-planner')
        .like('id', 'lead-%')
        .gte('created_at', thirtyMinsAgoIso)
        .limit(50);

      for (const recent of (recentPlannerLeads || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(recent);
        if (!env || env.piiDeletedAtIso) continue;
        if (
          matchingPhoneHashes.has(env.phoneHash) &&
          (env.itemNeeded || '').trim().toLowerCase() === normalizedItemKey
        ) {
          return res.status(409).json({
            error: `We already received this event plan request within the last 30 minutes (Ref: ${String(recent.reference)}).`,
            reference: String(recent.reference),
          });
        }
      }

      const nowIso = new Date().toISOString();
      const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const leadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
      const reference = `FMB-P${randCode}`;

      const leadSettings = await fetchLeadSettings(supabase);
      const isAdminFirst = leadSettings.leadRoutingMode !== 'direct_to_vendor';
      const plannerStatus: LeadStatus = isAdminFirst ? 'pending_review' : 'new';

      const envelope: StoredLeadEnvelope = {
        v: 1,
        groupId: leadId,
        status: plannerStatus,
        chosenVendorId: 'platform-event-planner',
        chosenVendorName: 'Plan your Event (Concierge)',
        routingModeAtCreate: leadSettings.leadRoutingMode,
        customerName,
        customerPhone: phoneCheck.normalized,
        phoneLast4: phoneCheck.last4,
        phoneHash: pHash,
        itemNeeded,
        dateNeeded,
        locality,
        ...(budgetInr ? { budgetInr } : {}),
        ...(notes ? { notes: `[Plan your Event] ${notes}`.slice(0, 500) } : { notes: '[Plan your Event] Submitted from AI Event Planner' }),
        consentAcceptedAt: nowIso,
        consentPolicyVersion: LEAD_POLICY_VERSION,
        reminderCount: 0,
        assignedVendorIds: ['platform-event-planner'],
      };

      const row = {
        id: leadId,
        reference,
        customer_id: customerUid,
        vendor_id: 'platform-event-planner',
        vendor_owner_id: 'platform',
        vendor_name: 'Plan your Event (Concierge)',
        vendor_city: locality.slice(0, 120),
        vendor_category: 'Event Planner Inquiry',
        package_name: itemNeeded.slice(0, 240),
        estimated_usd: budgetInr ? Math.round((budgetInr / 84) * 100) / 100 : 0,
        event_date: dateNeeded,
        guests: 1,
        customer_name: `Customer •••• ${phoneCheck.last4}`,
        customer_email: 'lead-private',
        notes: encodeLeadEnvelope(envelope),
        status: bookingStatusForLead(plannerStatus),
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { error: insertErr } = await supabase.from('bookings').insert(row);
      if (insertErr) throw new Error(insertErr.message);

      void sendAdminAlert({
        kind: 'new_quote_lead',
        title: `Plan your Event Inquiry (${reference})`,
        lines: [
          `Ref: ${reference}`,
          `Vendor: Plan your Event (Concierge)`,
          `City: ${locality}`,
          `Item: ${itemNeeded}`,
          `Date: ${dateNeeded}`,
          `Notes provided: ${notes ? 'yes' : 'no'}`,
        ],
        url: 'https://www.findmybites.com/?admin=leads',
      });

      res.status(201).json({
        ok: true,
        leadId,
        reference,
        routingMode: leadSettings.leadRoutingMode,
        avgReplyHours: null,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not submit your event quote request. Please try again.');
    }
  });

  // 4. Vendor Leads Inbox (server enforces vendor_owner_id === req.user.uid and hides pending_review/rejected_spam)
  router.get('/leads/vendor', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);

      // Run auto-send timer sweep when vendor inbox loads (only acts in admin_review_auto mode)
      try {
        await runAutoSendPendingLeads(supabase, recordAdminAuditLog);
      } catch {
        // non-fatal sweep error should not block vendor inbox
      }

      // Load vendors owned by this user to attach plan tier / slug / lead-terms status
      const vendorQuery = admin
        ? supabase.from('vendors').select('id, owner_id, slug, plan_tier, name, custom_links').limit(300)
        : supabase
            .from('vendors')
            .select('id, owner_id, slug, plan_tier, name, custom_links')
            .eq('owner_id', user.uid);
      const { data: vendorRows } = await vendorQuery;
      const vendorMap = new Map<string, { slug?: string; planTier?: string }>();
      let leadTermsRequired = false;
      for (const v of (vendorRows || []) as Array<Record<string, unknown>>) {
        vendorMap.set(String(v.id), {
          slug: typeof v.slug === 'string' ? v.slug : undefined,
          planTier: typeof v.plan_tier === 'string' ? v.plan_tier : 'free',
        });
        if (!admin && !extractVendorLeadTerms(v.custom_links).leadTermsAcceptedAt) {
          leadTermsRequired = true;
        }
      }

      let leadsQuery = supabase
        .from('bookings')
        .select('*')
        .like('id', 'lead-%')
        .order('created_at', { ascending: false })
        .limit(300);

      // Enforce strictly on server that non-admin vendors read ONLY their own leads
      if (!admin) {
        leadsQuery = leadsQuery.eq('vendor_owner_id', user.uid);
      }

      const { data, error } = await leadsQuery;
      if (error) throw new Error(error.message);

      const leadSettings = await fetchLeadSettings(supabase);
      const parsedEntries: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
      for (const r of (data || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(r);
        if (!env) continue;
        // Never expose pending_review or rejected_spam leads in the vendor inbox, counts, or badges
        if (env.status === 'pending_review' || env.status === 'rejected_spam') continue;
        if (String(r.vendor_id || '') === 'platform-event-planner') continue;
        parsedEntries.push({ row: r, env });
      }

      const leads = parsedEntries.map(({ row, env }) => {
        const unlocked =
          env.status === 'accepted' ||
          env.status === 'replied' ||
          env.status === 'ordered' ||
          Boolean(env.acceptedAtIso);
        return serializeLeadForClient(row, env, {
          unlockContact: unlocked,
          vendorMeta: vendorMap.get(String(row.vendor_id || '')),
          includeVendorWhatsapp: false,
        });
      });

      // Sort NEW leads first, then newest first
      leads.sort((a, b) => {
        const aNew = a.status === 'new' ? 0 : 1;
        const bNew = b.status === 'new' ? 0 : 1;
        if (aNew !== bNew) return aNew - bNew;
        return Date.parse(b.sentToVendorAtIso || b.createdAtIso) - Date.parse(a.sentToVendorAtIso || a.createdAtIso);
      });

      const newCount = leads.filter((l) => l.status === 'new').length;
      const responsiveness = buildResponsivenessByVendor(parsedEntries);

      res.json({
        leads,
        newCount,
        unlockMode: leadSettings.leadUnlockMode,
        responsiveness,
        leadTermsRequired,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load your leads.');
    }
  });

  // 5. Vendor marks lead as Seen
  router.post('/leads/:leadId/seen', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Invalid lead ID.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });
      if (env.status === 'pending_review' || env.status === 'rejected_spam') {
        return res.status(404).json({ error: 'Lead not found.' });
      }

      if (env.status === 'new') {
        const nowIso = new Date().toISOString();
        env.status = 'seen';
        env.seenAtIso = env.seenAtIso || nowIso;
        const { error: updErr } = await supabase
          .from('bookings')
          .update({
            notes: encodeLeadEnvelope(env),
            status: bookingStatusForLead('seen'),
            updated_at: nowIso,
          })
          .eq('id', leadId);
        if (updErr) throw new Error(updErr.message);
      }

      res.json({
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: Boolean(env.acceptedAtIso),
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not mark lead as seen.');
    }
  });

  // 6. Vendor Accepts Lead (unlocks phone & name per leadUnlockMode, records acceptedAtIso)
  router.post('/leads/:leadId/accept', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Invalid lead ID.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });
      if (env.status === 'pending_review' || env.status === 'rejected_spam') {
        return res.status(404).json({ error: 'Lead not found.' });
      }
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: 'Customer personal data for this lead has been deleted.' });
      }

      const leadSettings = await fetchLeadSettings(supabase);
      if (!admin && !env.acceptedAtIso) {
        const { data: vendorRow } = await supabase
          .from('vendors')
          .select('plan_tier, custom_links')
          .eq('id', String(row.vendor_id))
          .maybeSingle();

        const leadTerms = extractVendorLeadTerms(vendorRow?.custom_links);
        if (!leadTerms.leadTermsAcceptedAt) {
          return res.status(403).json({
            error:
              'Please accept our updated Terms about quote requests (leads) before accepting a lead.',
            code: 'LEAD_TERMS_REQUIRED',
          });
        }

        if (leadSettings.leadUnlockMode === 'paid') {
          return res.status(403).json({
            error: 'Paid lead unlock mode is currently a placeholder and not yet active. Please contact FindMyBites admin.',
          });
        }
        if (leadSettings.leadUnlockMode === 'business_only') {
          const tier = String(vendorRow?.plan_tier || 'free').toLowerCase();
          if (tier !== 'business' && tier !== 'pro') {
            return res.status(403).json({
              error: 'Lead contact unlock is currently set to Business Plan vendors only. Upgrade to Business Plan to unlock customer contact details.',
            });
          }
        }
      }

      const nowIso = new Date().toISOString();
      if (!env.seenAtIso) env.seenAtIso = nowIso;
      if (!env.acceptedAtIso) env.acceptedAtIso = nowIso;
      if (env.status === 'new' || env.status === 'seen') {
        env.status = 'accepted';
      }

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead(env.status),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      // Automatically send the customer their direct WhatsApp chat link with the accepting baker (idempotent)
      await sendCustomerLeadAcceptedWhatsApp(supabase, row as Record<string, unknown>, env);

      res.json({
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: true,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not accept this lead.');
    }
  });

  // 7. Vendor Updates Lead Status (replied / ordered / lost)
  router.patch('/leads/:leadId/status', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Invalid lead ID.' });
      }

      const nextStatus = req.body?.status as LeadStatus;
      if (nextStatus !== 'replied' && nextStatus !== 'ordered' && nextStatus !== 'lost') {
        return res.status(400).json({ error: 'Status must be replied, ordered, or lost.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });

      if ((nextStatus === 'replied' || nextStatus === 'ordered') && !env.acceptedAtIso) {
        return res.status(400).json({ error: 'Please accept the lead first before marking it replied or ordered.' });
      }

      const nowIso = new Date().toISOString();
      env.status = nextStatus;
      if (nextStatus === 'replied') {
        env.repliedAtIso = env.repliedAtIso || nowIso;
      } else if (nextStatus === 'ordered') {
        env.repliedAtIso = env.repliedAtIso || nowIso;
        env.orderedAtIso = nowIso;
        if (req.body?.orderValueInr !== undefined && req.body?.orderValueInr !== null && req.body?.orderValueInr !== '') {
          const val = Math.round(Number(req.body.orderValueInr));
          if (!Number.isFinite(val) || val < 0 || val > 10_000_000) {
            return res.status(400).json({ error: 'Order value must be a valid ₹ amount.' });
          }
          if (val > 0) env.orderValueInr = val;
        }
      } else if (nextStatus === 'lost') {
        env.lostAtIso = nowIso;
        const reason = stripHtmlAndControl(req.body?.lostReason, 200);
        if (reason) env.lostReason = reason;
      }

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead(env.status),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      res.json({
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: Boolean(env.acceptedAtIso),
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not update lead status.');
    }
  });

  // 8. Vendor Reports Lead as Spam
  router.post('/leads/:leadId/report-spam', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user!;
      const admin = isRootAdmin(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith('lead-')) {
        return res.status(400).json({ error: 'Invalid lead ID.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: 'Permission denied.' });
      }

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });

      const nowIso = new Date().toISOString();
      const reason = stripHtmlAndControl(req.body?.reason, 200) || 'Reported as spam by vendor';
      env.spamReported = true;
      env.spamReportReason = reason;
      env.spamReportedAtIso = nowIso;
      env.status = 'lost';
      env.lostAtIso = env.lostAtIso || nowIso;
      env.lostReason = env.lostReason || 'Reported as spam';

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead('lost'),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      await recordAdminAuditLog(supabase, user, {
        action: 'lead_reported_spam',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(row.reference)} · ${String(row.vendor_name)}`,
        details: `Customer •••• ${env.phoneLast4} · reason=${reason}`,
      });

      res.json({
        ok: true,
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: Boolean(env.acceptedAtIso),
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not report lead as spam.');
    }
  });

  // 8b. Lightweight Admin Pending Review Count (for 30-60s header/tab/title alerts & auto-send check)
  router.get('/leads/admin/pending-count', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      let autoSentCount = 0;
      try {
        const autoRes = await runAutoSendPendingLeads(supabase, recordAdminAuditLog);
        autoSentCount = autoRes.autoSentCount;
      } catch {
        // non-fatal
      }

      const [leadSettings, { data: pendingRows, error }] = await Promise.all([
        fetchLeadSettings(supabase),
        supabase
          .from('bookings')
          .select('id, created_at, notes')
          .like('id', 'lead-%')
          .like('notes', '%"status":"pending_review"%')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);
      if (error) throw new Error(error.message);

      let pendingCount = 0;
      let latestPendingAtIso: string | null = null;
      for (const r of (pendingRows || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(r);
        if (!env || env.status !== 'pending_review') continue;
        pendingCount += 1;
        if (!latestPendingAtIso && typeof r.created_at === 'string') {
          latestPendingAtIso = r.created_at;
        }
      }

      res.json({
        pendingCount,
        routingMode: leadSettings.leadRoutingMode,
        autoSentCount,
        latestPendingAtIso,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not fetch pending lead count.');
    }
  });

  // 8c. Admin Send Pending Lead (chosen vendor, replace with another vendor, or send to up to 3 vendors)
  router.post('/leads/admin/:leadId/send', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'chosen';
      const mode: 'chosen' | 'replace' | 'multi' =
        modeRaw === 'replace' || modeRaw === 'multi' ? modeRaw : 'chosen';
      const rawNote =
        typeof req.body?.adminNote === 'string'
          ? stripHtmlAndControl(req.body.adminNote, 400)
          : undefined;

      const { data: sourceRow, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!sourceRow) return res.status(404).json({ error: 'Lead not found.' });

      const sourceEnv = parseLeadEnvelope(sourceRow as Record<string, unknown>);
      if (!sourceEnv) return res.status(400).json({ error: 'Invalid lead record.' });
      if (sourceEnv.piiDeletedAtIso) {
        return res.status(410).json({ error: 'Customer personal data for this lead has been deleted.' });
      }
      if (sourceEnv.status !== 'pending_review') {
        return res.status(409).json({
          error: 'This lead has already been sent or rejected.',
        });
      }

      const nowIso = new Date().toISOString();
      if (rawNote !== undefined) {
        sourceEnv.adminNote = rawNote || undefined;
      }

      if (mode === 'chosen') {
        const chosenId = String(sourceRow.vendor_id || '');
        if (!chosenId || chosenId === 'platform-event-planner') {
          return res.status(400).json({
            error: 'This concierge lead has no chosen vendor yet. Pick a vendor using "Send to another vendor" or "Send to up to 3 vendors".',
          });
        }
        sourceEnv.status = 'new';
        sourceEnv.sentToVendorAtIso = nowIso;
        sourceEnv.sentBy = 'admin';
        sourceEnv.assignedVendorIds = [chosenId];

        const { data: updatedRows, error: updErr } = await supabase
          .from('bookings')
          .update({
            notes: encodeLeadEnvelope(sourceEnv),
            status: bookingStatusForLead('new'),
            updated_at: nowIso,
          })
          .eq('id', leadId)
          .like('notes', '%"status":"pending_review"%')
          .select('*');
        if (updErr) throw new Error(updErr.message);
        if (!updatedRows || updatedRows.length === 0) {
          return res.status(409).json({ error: 'This lead was already sent.' });
        }

        await recordAdminAuditLog(supabase, req.user, {
          action: 'lead_sent_to_vendor',
          targetType: 'lead',
          targetId: leadId,
          targetLabel: `${String(sourceRow.reference)} -> ${String(sourceRow.vendor_name)}`,
          details: 'Admin sent pending lead to chosen vendor.',
        });

        return res.json({
          ok: true,
          sentCount: 1,
          sentVendorNames: [String(sourceRow.vendor_name || 'Vendor')],
          lead: serializeLeadForClient(updatedRows[0] as Record<string, unknown>, sourceEnv, {
            unlockContact: false,
            includeVendorWhatsapp: false,
          }),
        });
      }

      // 'replace' (1 vendor) or 'multi' (1-3 vendors)
      const maxTargets = mode === 'replace' ? 1 : 3;
      const rawTargets = Array.isArray(req.body?.vendorIds) ? req.body.vendorIds : [];
      const targetIds: string[] = Array.from(
        new Set<string>(
          rawTargets
            .map((id: unknown) => safeId(id))
            .filter((s: string): s is string => Boolean(s) && s !== 'platform-event-planner')
        )
      ).slice(0, maxTargets);

      if (targetIds.length === 0) {
        return res.status(400).json({
          error:
            mode === 'replace'
              ? 'Please pick 1 vendor to send this lead to.'
              : 'Please pick between 1 and 3 vendors to send this lead to.',
        });
      }

      const { data: targetVendorsRaw, error: vErr } = await supabase
        .from('vendors')
        .select(
          'id, owner_id, name, slug, city, category, status, plan_tier, whatsapp_number, custom_links'
        )
        .in('id', targetIds);
      if (vErr) throw new Error(vErr.message);
      const targetVendors = (targetVendorsRaw || []) as Array<Record<string, unknown>>;
      if (targetVendors.length === 0) {
        return res.status(404).json({ error: 'Selected vendor(s) not found.' });
      }

      // Preserve requested ordering
      const vendorById = new Map(targetVendors.map((v) => [String(v.id), v]));
      const orderedVendors = targetIds
        .map((id) => vendorById.get(id))
        .filter((v): v is Record<string, unknown> => Boolean(v));
      const allAssignedIds = orderedVendors.map((v) => String(v.id));
      const primaryVendor = orderedVendors[0];
      const groupId = safeId(sourceEnv.groupId || leadId);

      // Update primary row atomically to primaryVendor
      sourceEnv.groupId = groupId;
      sourceEnv.status = 'new';
      sourceEnv.sentToVendorAtIso = nowIso;
      sourceEnv.sentBy = 'admin';
      sourceEnv.assignedVendorIds = allAssignedIds;

      const { data: updatedPrimaryRows, error: updErr } = await supabase
        .from('bookings')
        .update({
          vendor_id: String(primaryVendor.id),
          vendor_owner_id: String(primaryVendor.owner_id || 'platform'),
          vendor_name: String(primaryVendor.name || 'Vendor').slice(0, 120),
          vendor_city: String(primaryVendor.city || sourceRow.vendor_city || 'Hyderabad').slice(0, 120),
          vendor_category: String(primaryVendor.category || sourceRow.vendor_category || 'Bakers & Cakes').slice(0, 80),
          notes: encodeLeadEnvelope(sourceEnv),
          status: bookingStatusForLead('new'),
          updated_at: nowIso,
        })
        .eq('id', leadId)
        .like('notes', '%"status":"pending_review"%')
        .select('*');
      if (updErr) throw new Error(updErr.message);
      if (!updatedPrimaryRows || updatedPrimaryRows.length === 0) {
        return res.status(409).json({ error: 'This lead was already sent.' });
      }

      const createdLeads: Array<ReturnType<typeof serializeLeadForClient>> = [];

      // Insert clones for remaining vendors (up to 3 total)
      for (let i = 1; i < orderedVendors.length; i += 1) {
        const tv = orderedVendors[i];
        const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
        const newLeadId = `lead-${Date.now()}-${i}-${randCode.toLowerCase()}`;
        const newRef = `${String(sourceRow.reference)}-R${i}`;

        const clonedEnv: StoredLeadEnvelope = {
          v: 1,
          groupId,
          status: 'new',
          chosenVendorId: sourceEnv.chosenVendorId,
          chosenVendorName: sourceEnv.chosenVendorName,
          routingModeAtCreate: sourceEnv.routingModeAtCreate,
          sentToVendorAtIso: nowIso,
          sentBy: 'admin',
          ...(sourceEnv.adminNote ? { adminNote: sourceEnv.adminNote } : {}),
          customerName: sourceEnv.customerName,
          customerPhone: sourceEnv.customerPhone,
          phoneLast4: sourceEnv.phoneLast4,
          phoneHash: sourceEnv.phoneHash,
          itemNeeded: sourceEnv.itemNeeded,
          ...(sourceEnv.productId ? { productId: sourceEnv.productId } : {}),
          dateNeeded: sourceEnv.dateNeeded,
          locality: sourceEnv.locality,
          ...(sourceEnv.budgetInr ? { budgetInr: sourceEnv.budgetInr } : {}),
          ...(sourceEnv.notes ? { notes: sourceEnv.notes } : {}),
          consentAcceptedAt: sourceEnv.consentAcceptedAt,
          consentPolicyVersion: sourceEnv.consentPolicyVersion,
          ...(sourceEnv.whatsappOptIn ? { whatsappOptIn: true } : {}),
          ...(sourceEnv.whatsappMarketingOptIn
            ? {
                whatsappMarketingOptIn: true,
                ...(sourceEnv.whatsappMarketingOptInAtIso
                  ? { whatsappMarketingOptInAtIso: sourceEnv.whatsappMarketingOptInAtIso }
                  : {}),
                ...(sourceEnv.whatsappMarketingOptInSource
                  ? { whatsappMarketingOptInSource: sourceEnv.whatsappMarketingOptInSource }
                  : {}),
              }
            : {}),
          reminderCount: 0,
          reassignedFromLeadId: leadId,
          assignedVendorIds: allAssignedIds,
        };

        const insertRow = {
          id: newLeadId,
          reference: newRef,
          customer_id: String(sourceRow.customer_id || 'lead-guest'),
          vendor_id: String(tv.id),
          vendor_owner_id: String(tv.owner_id || 'platform'),
          vendor_name: String(tv.name || 'Vendor').slice(0, 120),
          vendor_city: String(tv.city || sourceRow.vendor_city || 'Hyderabad').slice(0, 120),
          vendor_category: String(tv.category || sourceRow.vendor_category || 'Bakers & Cakes').slice(0, 80),
          package_name: sourceEnv.itemNeeded.slice(0, 240),
          estimated_usd: Number(sourceRow.estimated_usd || 0),
          event_date: sourceEnv.dateNeeded,
          guests: 1,
          customer_name: `Customer •••• ${sourceEnv.phoneLast4}`,
          customer_email: 'lead-private',
          notes: encodeLeadEnvelope(clonedEnv),
          status: bookingStatusForLead('new'),
          created_at: nowIso,
          updated_at: nowIso,
        };

        const { error: insErr } = await supabase.from('bookings').insert(insertRow);
        if (insErr) throw new Error(insErr.message);

        createdLeads.push(
          serializeLeadForClient(insertRow, clonedEnv, {
            unlockContact: false,
            vendorMeta: {
              slug: typeof tv.slug === 'string' ? tv.slug : undefined,
              planTier: typeof tv.plan_tier === 'string' ? tv.plan_tier : 'free',
              whatsappNumber: typeof tv.whatsapp_number === 'string' ? tv.whatsapp_number : undefined,
            },
            includeVendorWhatsapp: true,
          })
        );
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: orderedVendors.length > 1 ? 'lead_sent_to_vendors' : 'lead_sent_to_vendor',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(sourceRow.reference)} -> ${orderedVendors.map((v) => String(v.name)).join(', ')}`,
        details: `Admin routed pending lead (${mode}) to ${orderedVendors.length}/3 vendor(s).`,
      });

      // WhatsApp Cloud API Trigger #3: Vendor alert for routed lead(s) (opt-in required per vendor)
      for (let i = 0; i < orderedVendors.length; i += 1) {
        const tv = orderedVendors[i];
        if (!tv.whatsapp_number) continue;
        const vendorRef = i === 0 ? String(sourceRow.reference) : `${String(sourceRow.reference)}-R${i}`;
        void notifyWhatsAppTrigger(supabase, 'vendor_new_order_or_lead', {
          to: String(tv.whatsapp_number),
          params: [vendorRef, sourceEnv.itemNeeded, sourceEnv.dateNeeded],
          optedIn: extractVendorWhatsappOptInFromCustomLinks(tv.custom_links),
        });
      }

      return res.json({
        ok: true,
        sentCount: orderedVendors.length,
        sentVendorNames: orderedVendors.map((v) => String(v.name || 'Vendor')),
        lead: serializeLeadForClient(updatedPrimaryRows[0] as Record<string, unknown>, sourceEnv, {
          unlockContact: false,
          vendorMeta: {
            slug: typeof primaryVendor.slug === 'string' ? primaryVendor.slug : undefined,
            planTier: typeof primaryVendor.plan_tier === 'string' ? primaryVendor.plan_tier : 'free',
            whatsappNumber: typeof primaryVendor.whatsapp_number === 'string' ? primaryVendor.whatsapp_number : undefined,
          },
          includeVendorWhatsapp: true,
        }),
        createdLeads,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not send lead to vendor.');
    }
  });

  // 8d. Admin Bulk Send Selected Pending Leads to their Chosen Vendors
  router.post('/leads/admin/bulk-send', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const rawIds = Array.isArray(req.body?.leadIds) ? req.body.leadIds : [];
      const leadIds: string[] = Array.from(
        new Set<string>(
          rawIds
            .map((id: unknown) => safeId(id))
            .filter((id: string): id is string => id.startsWith('lead-'))
        )
      ).slice(0, 50);

      if (leadIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one pending lead to send.' });
      }

      const { data: rows, error } = await supabase
        .from('bookings')
        .select('*')
        .in('id', leadIds)
        .like('notes', '%"status":"pending_review"%');
      if (error) throw new Error(error.message);

      const nowIso = new Date().toISOString();
      let sentCount = 0;
      let skippedCount = 0;
      const sentRefs: string[] = [];

      for (const r of (rows || []) as Array<Record<string, unknown>>) {
        const rid = String(r.id || '');
        const vid = String(r.vendor_id || '');
        const env = parseLeadEnvelope(r);
        if (!env || env.status !== 'pending_review' || env.piiDeletedAtIso || !vid || vid === 'platform-event-planner') {
          skippedCount += 1;
          continue;
        }
        env.status = 'new';
        env.sentToVendorAtIso = nowIso;
        env.sentBy = 'admin';
        env.assignedVendorIds = [vid];

        const { data: updated, error: updErr } = await supabase
          .from('bookings')
          .update({
            notes: encodeLeadEnvelope(env),
            status: bookingStatusForLead('new'),
            updated_at: nowIso,
          })
          .eq('id', rid)
          .like('notes', '%"status":"pending_review"%')
          .select('id');
        if (!updErr && Array.isArray(updated) && updated.length > 0) {
          sentCount += 1;
          sentRefs.push(String(r.reference || rid));
        } else {
          skippedCount += 1;
        }
      }

      if (sentCount > 0) {
        await recordAdminAuditLog(supabase, req.user, {
          action: 'lead_bulk_sent',
          targetType: 'lead',
          targetId: 'bulk',
          targetLabel: `${sentCount} lead(s)`,
          details: `Bulk sent to chosen vendors: ${sentRefs.slice(0, 15).join(', ')}${sentRefs.length > 15 ? '…' : ''}`,
        });
      }

      res.json({ ok: true, sentCount, skippedCount });
    } catch (err) {
      handleApiError(res, err, 'Could not bulk send selected leads.');
    }
  });

  // 8e. Admin Reject Pending Lead as Spam (with required reason; never shown to vendor)
  router.post('/leads/admin/:leadId/reject', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const reason = stripHtmlAndControl(req.body?.reason, 300);
      if (reason.length < 2) {
        return res.status(400).json({ error: 'Please enter a short reason for rejecting this lead as spam.' });
      }

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });

      const nowIso = new Date().toISOString();
      const actorLabel = req.user?.email || req.user?.uid || 'admin';
      env.status = 'rejected_spam';
      env.spamReported = true;
      env.spamReportReason = reason;
      env.spamReportedAtIso = nowIso;
      env.rejectedAtIso = nowIso;
      env.rejectedReason = reason;
      env.rejectedBy = actorLabel;

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead('rejected_spam'),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_rejected_spam',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(row.reference)} · ${String(row.vendor_name)}`,
        details: `Admin rejected lead as spam (Customer •••• ${env.phoneLast4}) · reason=${reason}`,
      });

      res.json({
        ok: true,
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: false,
          includeVendorWhatsapp: false,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not reject lead as spam.');
    }
  });

  // 8f. Admin Add / Update Internal Review Note on a Lead
  router.post('/leads/admin/:leadId/note', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const adminNote = stripHtmlAndControl(req.body?.adminNote, 400);

      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });

      const nowIso = new Date().toISOString();
      env.adminNote = adminNote || undefined;

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_admin_note_updated',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(row.reference)} · ${String(row.vendor_name)}`,
        details: adminNote ? `Saved admin note (${adminNote.length} chars).` : 'Cleared admin note.',
      });

      res.json({
        ok: true,
        lead: serializeLeadForClient(row as Record<string, unknown>, env, {
          unlockContact: false,
          includeVendorWhatsapp: false,
        }),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not save admin note.');
    }
  });

  // 9. Admin Leads List (masked by default + real funnel + real vendor responsiveness + retention status + pagination)
  router.get('/leads/admin', requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      // Run auto-send timer sweep before reading admin queue (only acts in admin_review_auto mode)
      let autoSentCount = 0;
      try {
        const autoRes = await runAutoSendPendingLeads(supabase, recordAdminAuditLog);
        autoSentCount = autoRes.autoSentCount;
      } catch {
        // non-fatal
      }

      const page = Math.max(1, Math.floor(Number(req.query?.page) || 1));
      const pageSize = Math.max(1, Math.min(200, Math.floor(Number(req.query?.pageSize) || 50)));
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      const [
        { data: pageBookingRows, error, count: totalLeadCount },
        { data: vendorRows },
        leadSettings,
        funnelState,
      ] = await Promise.all([
        supabase
          .from('bookings')
          .select('*', { count: 'exact' })
          .like('id', 'lead-%')
          .order('created_at', { ascending: false })
          .range(from, to),
        supabase
          .from('vendors')
          .select('id, slug, plan_tier, whatsapp_number, name, city, status, custom_links')
          .limit(500),
        fetchLeadSettings(supabase),
        readLeadFunnelState(supabase),
      ]);
      if (error) throw new Error(error.message);

      const expiredPendingPurgeCount = await countExpiredPendingPurgeLeads(
        supabase,
        leadSettings.leadRetentionDays
      );

      const vendorMap = new Map<string, { slug?: string; planTier?: string; whatsappNumber?: string }>();
      const vendorTerms: Array<{
        vendorId: string;
        vendorName: string;
        city: string;
        status: string;
        planTier: string;
        leadTermsAcceptedAt: string | null;
        leadTermsVersion: string | null;
      }> = [];
      for (const v of (vendorRows || []) as Array<Record<string, unknown>>) {
        const vid = String(v.id);
        const planTier = typeof v.plan_tier === 'string' ? v.plan_tier : 'free';
        vendorMap.set(vid, {
          slug: typeof v.slug === 'string' ? v.slug : undefined,
          planTier,
          whatsappNumber: typeof v.whatsapp_number === 'string' ? v.whatsapp_number : undefined,
        });
        const lt = extractVendorLeadTerms(v.custom_links);
        vendorTerms.push({
          vendorId: vid,
          vendorName: typeof v.name === 'string' ? v.name : 'Vendor',
          city: typeof v.city === 'string' ? v.city : '',
          status: typeof v.status === 'string' ? v.status : 'active',
          planTier,
          leadTermsAcceptedAt: lt.leadTermsAcceptedAt,
          leadTermsVersion: lt.leadTermsVersion,
        });
      }
      vendorTerms.sort((a, b) => {
        const aAcc = a.leadTermsAcceptedAt ? 1 : 0;
        const bAcc = b.leadTermsAcceptedAt ? 1 : 0;
        if (aAcc !== bAcc) return aAcc - bAcc;
        return a.vendorName.localeCompare(b.vendorName);
      });

      const pageEntries: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
      for (const r of (pageBookingRows || []) as Array<Record<string, unknown>>) {
        const env = parseLeadEnvelope(r);
        if (!env) continue;
        pageEntries.push({ row: r, env });
      }

      // Compute accurate funnel & responsiveness across all leads via paginated lightweight scan
      const summaryEntries: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
      let scanOffset = 0;
      const scanBatch = 500;
      for (let b = 0; b < 20; b += 1) {
        const { data: scanRows, error: scanErr } = await supabase
          .from('bookings')
          .select('id, vendor_id, vendor_name, notes, created_at')
          .like('id', 'lead-%')
          .order('created_at', { ascending: false })
          .range(scanOffset, scanOffset + scanBatch - 1);
        if (scanErr || !Array.isArray(scanRows) || scanRows.length === 0) break;
        for (const r of scanRows as Array<Record<string, unknown>>) {
          const env = parseLeadEnvelope(r);
          if (env) summaryEntries.push({ row: r, env });
        }
        if (scanRows.length < scanBatch) break;
        scanOffset += scanBatch;
      }

      // Compute real funnel counts (deduplicated by groupId for submitted so reassignments don't inflate submitted count)
      const submittedGroups = new Set<string>();
      const acceptedGroups = new Set<string>();
      const repliedGroups = new Set<string>();
      const orderedGroups = new Set<string>();
      let pendingCount = 0;

      for (const { row, env } of summaryEntries) {
        if (env.status === 'pending_review') pendingCount += 1;
        const gid = env.groupId || String(row.id);
        submittedGroups.add(gid);
        if (env.acceptedAtIso || env.status === 'accepted' || env.status === 'replied' || env.status === 'ordered') {
          acceptedGroups.add(gid);
        }
        if (env.repliedAtIso || env.status === 'replied' || env.status === 'ordered') {
          repliedGroups.add(gid);
        }
        if (env.orderedAtIso || env.status === 'ordered') {
          orderedGroups.add(gid);
        }
      }

      // Mask customer names & phones by default in Admin list!
      const leads = pageEntries.map(({ row, env }) =>
        serializeLeadForClient(row, env, {
          unlockContact: false,
          vendorMeta: vendorMap.get(String(row.vendor_id || '')),
          includeVendorWhatsapp: true,
        })
      );

      const responsiveness = buildResponsivenessByVendor(summaryEntries);
      const total = typeof totalLeadCount === 'number' ? totalLeadCount : summaryEntries.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));

      res.json({
        leads,
        pendingCount,
        autoSentCount,
        pagination: {
          page,
          pageSize,
          total,
          totalPages,
          hasMore: from + leads.length < total,
        },
        funnel: {
          formOpened: funnelState.formOpened,
          submitted: submittedGroups.size,
          accepted: acceptedGroups.size,
          replied: repliedGroups.size,
          ordered: orderedGroups.size,
        },
        responsiveness,
        settings: leadSettings,
        retention: {
          retentionDays: leadSettings.leadRetentionDays,
          expiredPendingPurgeCount,
          lastPurgeAtIso: funnelState.lastPurgeAtIso,
          lastPurgeCount: funnelState.lastPurgeCount,
          lastPurgeBy: funnelState.lastPurgeBy,
        },
        vendorTerms,
      });
    } catch (err) {
      handleApiError(res, err, 'Failed to load admin leads.');
    }
  });

  // 10. Admin Explicit Reveal of Single Lead Contact (audited, never logs raw phone)
  router.post('/leads/admin/:leadId/reveal', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: 'Customer personal data has been deleted for this lead.' });
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_contact_revealed',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(row.reference)} · ${String(row.vendor_name)}`,
        details: `Admin revealed masked contact Customer •••• ${env.phoneLast4}`,
      });

      res.json({
        customerName: env.customerName,
        customerPhone: env.customerPhone,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not reveal lead contact.');
    }
  });

  // 11. Admin Remind Vendor (logs audit + increments reminder count + returns prefilled wa.me link)
  router.post('/leads/admin/:leadId/remind', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const { data: row, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: 'Lead not found.' });

      const env = parseLeadEnvelope(row as Record<string, unknown>);
      if (!env) return res.status(400).json({ error: 'Invalid lead record.' });

      const [{ data: vendorRow }, leadSettings] = await Promise.all([
        supabase
          .from('vendors')
          .select('id, name, whatsapp_number, slug, plan_tier')
          .eq('id', String(row.vendor_id))
          .maybeSingle(),
        fetchLeadSettings(supabase),
      ]);

      const rawWa = String(vendorRow?.whatsapp_number || '').replace(/\D/g, '');
      const waDigits = rawWa.length === 10 ? `91${rawWa}` : rawWa;
      if (waDigits.length < 10) {
        return res.status(400).json({ error: 'Vendor does not have a valid WhatsApp number registered.' });
      }

      const nowIso = new Date().toISOString();
      const actorLabel = req.user?.email || req.user?.uid || 'admin';
      env.reminderCount = Number(env.reminderCount || 0) + 1;
      env.lastReminderAtIso = nowIso;
      env.lastReminderBy = actorLabel;

      const { error: updErr } = await supabase
        .from('bookings')
        .update({
          notes: encodeLeadEnvelope(env),
          updated_at: nowIso,
        })
        .eq('id', leadId);
      if (updErr) throw new Error(updErr.message);

      const message = formatReminderMessageServer(leadSettings.leadReminderTemplate, {
        vendorName: String(vendorRow?.name || row.vendor_name || 'Partner'),
        itemNeeded: env.itemNeeded || String(row.package_name || 'Order enquiry'),
        dateNeeded: env.dateNeeded || String(row.event_date || ''),
        dashboardUrl: leadSettings.leadDashboardUrl || DEFAULT_LEAD_DASHBOARD_URL,
      });

      const waUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_vendor_reminded',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(row.reference)} · ${String(row.vendor_name)}`,
        details: `reminder #${env.reminderCount} by ${actorLabel} at ${nowIso} · item=${env.itemNeeded.slice(0, 60)}`,
      });

      res.json({
        ok: true,
        waUrl,
        message,
        reminderCount: env.reminderCount,
        lastReminderAtIso: nowIso,
        lastReminderBy: actorLabel,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not log vendor reminder.');
    }
  });

  // 12. Admin Reassign Lead to 1 or 2 other suitable vendors (MAX 3 vendors total per lead group)
  router.post('/leads/admin/:leadId/reassign', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const rawTargets = Array.isArray(req.body?.targetVendorIds) ? req.body.targetVendorIds : [];
      const targetVendorIds: string[] = Array.from(
        new Set<string>(
          rawTargets
            .map((id: unknown) => safeId(id))
            .filter((s: string): s is string => Boolean(s))
        )
      ).slice(0, 2);

      if (targetVendorIds.length === 0) {
        return res.status(400).json({ error: 'Select 1 or 2 suitable vendors to reassign this lead to.' });
      }

      const { data: sourceRow, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!sourceRow) return res.status(404).json({ error: 'Lead not found.' });

      const sourceEnv = parseLeadEnvelope(sourceRow as Record<string, unknown>);
      if (!sourceEnv) return res.status(400).json({ error: 'Invalid lead record.' });
      if (sourceEnv.piiDeletedAtIso) {
        return res.status(410).json({ error: 'Cannot reassign a lead whose customer data was deleted.' });
      }

      const groupId = safeId(sourceEnv.groupId || leadId);

      // Query directly by leadGroupId with pagination to strictly enforce MAX 3 vendors per lead
      const groupRows: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
      const existingVendorIds = new Set<string>();
      const seenGroupRowIds = new Set<string>();
      const escapedGroup = escapeLikePattern(groupId);
      let groupOffset = 0;

      for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
        const { data: matchedRows, error: groupErr } = await supabase
          .from('bookings')
          .select('*')
          .like('id', 'lead-%')
          .or(`id.eq.${groupId},notes.ilike.%"groupId":"${escapedGroup}"%`)
          .order('created_at', { ascending: true })
          .range(groupOffset, groupOffset + LEAD_BATCH_SIZE - 1);
        if (groupErr) throw new Error(groupErr.message);
        if (!matchedRows || matchedRows.length === 0) break;

        for (const r of matchedRows as Array<Record<string, unknown>>) {
          const rid = String(r.id);
          if (seenGroupRowIds.has(rid)) continue;
          const env = parseLeadEnvelope(r);
          if (!env) continue;
          if ((env.groupId || rid) === groupId) {
            seenGroupRowIds.add(rid);
            groupRows.push({ row: r, env });
            existingVendorIds.add(String(r.vendor_id));
          }
        }
        if (matchedRows.length < LEAD_BATCH_SIZE) break;
        groupOffset += LEAD_BATCH_SIZE;
      }

      const freshTargets = targetVendorIds.filter((vid) => !existingVendorIds.has(vid));
      if (freshTargets.length === 0) {
        return res.status(400).json({ error: 'Selected vendor(s) already received this lead.' });
      }
      if (existingVendorIds.size + freshTargets.length > 3) {
        const remaining = Math.max(0, 3 - existingVendorIds.size);
        return res.status(400).json({
          error:
            remaining === 0
              ? 'This lead has already reached the maximum of 3 vendors.'
              : `A lead can be assigned to at most 3 vendors total. You can add at most ${remaining} more vendor(s).`,
        });
      }

      const { data: targetVendors, error: vErr } = await supabase
        .from('vendors')
        .select('id, owner_id, name, slug, city, category, status, plan_tier, whatsapp_number')
        .in('id', freshTargets);
      if (vErr) throw new Error(vErr.message);
      if (!targetVendors || targetVendors.length === 0) {
        return res.status(404).json({ error: 'Target vendor(s) not found.' });
      }

      const customerNote =
        stripHtmlAndControl(req.body?.customerNote, 300) ||
        `Hi! Your FindMyBites request (${String(sourceRow.reference)}) for "${sourceEnv.itemNeeded}" was also shared with ${targetVendors.map((v) => String(v.name)).join(' & ')} so you get a faster reply.`;

      const updatedAssignedIds = Array.from(
        new Set([...existingVendorIds, ...targetVendors.map((v) => String(v.id))])
      );

      const nowIso = new Date().toISOString();
      const createdLeads: Array<ReturnType<typeof serializeLeadForClient>> = [];

      for (const tv of targetVendors as Array<Record<string, unknown>>) {
        const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
        const newLeadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
        const newRef = `${String(sourceRow.reference)}-R${updatedAssignedIds.indexOf(String(tv.id))}`;

        const clonedEnv: StoredLeadEnvelope = {
          v: 1,
          groupId,
          status: 'new',
          customerName: sourceEnv.customerName,
          customerPhone: sourceEnv.customerPhone,
          phoneLast4: sourceEnv.phoneLast4,
          phoneHash: sourceEnv.phoneHash,
          itemNeeded: sourceEnv.itemNeeded,
          ...(sourceEnv.productId ? { productId: sourceEnv.productId } : {}),
          dateNeeded: sourceEnv.dateNeeded,
          locality: sourceEnv.locality,
          ...(sourceEnv.budgetInr ? { budgetInr: sourceEnv.budgetInr } : {}),
          ...(sourceEnv.notes ? { notes: sourceEnv.notes } : {}),
          consentAcceptedAt: sourceEnv.consentAcceptedAt,
          consentPolicyVersion: sourceEnv.consentPolicyVersion,
          reminderCount: 0,
          reassignedFromLeadId: leadId,
          assignedVendorIds: updatedAssignedIds,
          customerReassignNote: customerNote,
        };

        const insertRow = {
          id: newLeadId,
          reference: newRef,
          customer_id: String(sourceRow.customer_id || 'lead-guest'),
          vendor_id: String(tv.id),
          vendor_owner_id: String(tv.owner_id || 'platform'),
          vendor_name: String(tv.name || 'Vendor').slice(0, 120),
          vendor_city: String(tv.city || sourceRow.vendor_city || 'Hyderabad').slice(0, 120),
          vendor_category: String(tv.category || sourceRow.vendor_category || 'Bakers & Cakes').slice(0, 80),
          package_name: sourceEnv.itemNeeded.slice(0, 240),
          estimated_usd: Number(sourceRow.estimated_usd || 0),
          event_date: sourceEnv.dateNeeded,
          guests: 1,
          customer_name: `Customer •••• ${sourceEnv.phoneLast4}`,
          customer_email: 'lead-private',
          notes: encodeLeadEnvelope(clonedEnv),
          status: bookingStatusForLead('new'),
          created_at: nowIso,
          updated_at: nowIso,
        };

        const { error: insErr } = await supabase.from('bookings').insert(insertRow);
        if (insErr) throw new Error(insErr.message);

        createdLeads.push(
          serializeLeadForClient(insertRow, clonedEnv, {
            unlockContact: false,
            vendorMeta: {
              slug: typeof tv.slug === 'string' ? tv.slug : undefined,
              planTier: typeof tv.plan_tier === 'string' ? tv.plan_tier : 'free',
              whatsappNumber: typeof tv.whatsapp_number === 'string' ? tv.whatsapp_number : undefined,
            },
            includeVendorWhatsapp: true,
          })
        );
      }

      // Update existing group rows so reassignedVendorCount & customerReassignNote stay in sync
      for (const gr of groupRows) {
        gr.env.assignedVendorIds = updatedAssignedIds;
        gr.env.customerReassignNote = customerNote;
        await supabase
          .from('bookings')
          .update({ notes: encodeLeadEnvelope(gr.env), updated_at: nowIso })
          .eq('id', String(gr.row.id));
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_reassigned',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: `${String(sourceRow.reference)} -> ${targetVendors.map((v) => String(v.name)).join(', ')}`,
        details: `Assigned to ${updatedAssignedIds.length}/3 vendors total. Customer note saved.`,
      });

      res.json({
        ok: true,
        createdLeads,
        assignedVendorCount: updatedAssignedIds.length,
        customerNote,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not reassign lead.');
    }
  });

  // 13. Admin "Delete this customer's data" (redacts PII while preserving anonymized metrics)
  router.post('/leads/admin/:leadId/delete-pii', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const leadId = safeId(req.params.leadId);
      const deleteAllMatchingCustomer = req.body?.deleteAllForCustomer !== false;

      const { data: targetRow, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!targetRow) return res.status(404).json({ error: 'Lead not found.' });

      const targetEnv = parseLeadEnvelope(targetRow as Record<string, unknown>);
      if (!targetEnv) return res.status(400).json({ error: 'Invalid lead record.' });

      const targetHashes = new Set<string>();
      if (targetEnv.phoneHash) targetHashes.add(targetEnv.phoneHash);
      if (targetEnv.customerPhone) {
        for (const h of getAllPhoneHashVariants(targetEnv.customerPhone)) {
          if (h) targetHashes.add(h);
        }
      }
      const nowIso = new Date().toISOString();
      let redactedCount = 0;

      const rowsToRedact: Array<{ row: Record<string, unknown>; env: StoredLeadEnvelope }> = [];
      const seenRedactIds = new Set<string>();
      const pushRedactRow = (row: Record<string, unknown>, env: StoredLeadEnvelope) => {
        const rid = String(row.id);
        if (seenRedactIds.has(rid)) return;
        seenRedactIds.add(rid);
        rowsToRedact.push({ row, env });
      };

      pushRedactRow(targetRow as Record<string, unknown>, targetEnv);

      if (deleteAllMatchingCustomer && targetHashes.size > 0) {
        const safeHashes = Array.from(targetHashes).filter((h) => /^[a-f0-9]{16,64}$/i.test(h));
        if (safeHashes.length > 0) {
          const orFilter = safeHashes
            .map((h) => `notes.ilike.%"phoneHash":"${escapeLikePattern(h)}"%`)
            .join(',');
          let piiOffset = 0;
          for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
            const { data: matchedRows, error: matchErr } = await supabase
              .from('bookings')
              .select('*')
              .like('id', 'lead-%')
              .neq('customer_email', 'deleted')
              .or(orFilter)
              .order('created_at', { ascending: true })
              .range(piiOffset, piiOffset + LEAD_BATCH_SIZE - 1);
            if (matchErr) throw new Error(matchErr.message);
            if (!matchedRows || matchedRows.length === 0) break;

            for (const r of matchedRows as Array<Record<string, unknown>>) {
              const env = parseLeadEnvelope(r);
              if (!env) continue;
              if (env.phoneHash && targetHashes.has(env.phoneHash)) {
                pushRedactRow(r, env);
              }
            }
            if (matchedRows.length < LEAD_BATCH_SIZE) break;
            piiOffset += LEAD_BATCH_SIZE;
          }
        }
      }

      for (const { row, env } of rowsToRedact) {
        if (env.piiDeletedAtIso) continue;
        env.customerName = '[Deleted]';
        env.customerPhone = '';
        env.phoneLast4 = '••••';
        env.phoneHash = '';
        env.notes = '';
        env.locality = 'Redacted';
        env.customerReassignNote = undefined;
        env.piiDeletedAtIso = nowIso;

        const { error: updErr } = await supabase
          .from('bookings')
          .update({
            customer_name: 'Customer data deleted',
            customer_email: 'deleted',
            notes: encodeLeadEnvelope(env),
            updated_at: nowIso,
          })
          .eq('id', String(row.id));
        if (updErr) throw new Error(updErr.message);
        redactedCount += 1;
      }

      await recordAdminAuditLog(supabase, req.user, {
        action: 'lead_customer_data_deleted',
        targetType: 'lead',
        targetId: leadId,
        targetLabel: String(targetRow.reference || leadId),
        details: `Redacted customer personal data across ${redactedCount} lead record(s).`,
      });

      res.json({ ok: true, redactedCount });
    } catch (err) {
      handleApiError(res, err, 'Could not delete customer data.');
    }
  });

  // 14. Admin Retention Purge (deletes customer PII older than configured leadRetentionDays)
  router.post('/leads/admin/purge-expired', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const result = await runLeadRetentionPurge(
        supabase,
        {
          uid: req.user?.uid || 'admin',
          email: req.user?.email,
          source: 'admin',
        },
        recordAdminAuditLog
      );
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not purge expired lead personal data.');
    }
  });

  // 14b. Admin Manual Lead Routing Scheduler Trigger (runs 30m reminder, 2h auto-reassign, quiet-hour flush, post-event reviews)
  router.post('/leads/admin/run-scheduler', requireAdmin, async (_req: AuthedRequest, res) => {
    try {
      const supabase = getSupabase();
      const result = await runLeadRoutingScheduler(supabase, {
        recordAudit: recordAdminAuditLog,
      });
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Could not run automatic lead routing scheduler.');
    }
  });

  // 15. Secret-protected Daily Retention Purge & Lead Routing Cron Route (for Hostinger cron)
  const handleCronPurge: RouteHandler = async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rateCheck = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('lead-retention-cron', clientIp),
        3600,
        12
      );
      if (!rateCheck.allowed) {
        return res.status(429).json({ error: 'Too many purge attempts. Try again later.' });
      }

      const authCheck = verifyCronSecretHeader(req.headers || {});
      if (!authCheck.ok) {
        return res.status(authCheck.status).json({ error: authCheck.error });
      }

      const [routingResult, purgeResult, stampPurgeResult] = await Promise.all([
        runLeadRoutingScheduler(supabase, { recordAudit: recordAdminAuditLog }),
        runLeadRetentionPurge(
          supabase,
          { uid: 'cron', email: 'cron@system', source: 'cron' },
          recordAdminAuditLog
        ),
        runStampRetentionPurge(
          supabase,
          { uid: 'cron', email: 'cron@system', source: 'cron' },
          recordAdminAuditLog
        ),
      ]);
      res.json({
        ...purgeResult,
        autoSentCount: routingResult.releasedQueuedCount,
        leadRouting: routingResult,
        stampMembersPurgedCount: stampPurgeResult.purgedMembersCount,
        stampRetentionMonths: stampPurgeResult.retentionMonths,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not complete scheduled retention purge.');
    }
  };

  router.get('/leads/cron/purge-expired', handleCronPurge);
  router.post('/leads/cron/purge-expired', handleCronPurge);
}
