import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendAdminAlert } from './alerts.ts';
import {
  isPhoneOptedOut,
  notifyWhatsAppTrigger,
  type SendWhatsAppTemplateResult,
  type WhatsAppDeliveryStatusUpdate,
  type WhatsAppTriggerKey,
} from './whatsappCloudApi.ts';

// ============================================================================
// AUTOMATIC LEAD ROUTING ENGINE
// - Zero manual "Send to baker" step: instant automatic dispatch on save
// - Private HMAC-backed Accept/Decline tokens (never stored plaintext in DB)
// - IST Quiet Hours (9:00 PM – 9:00 AM IST): pauses baker alerts, reminders,
//   reassignments, and post-event review requests overnight
// - 30-min active reminder, 2-hour active auto-reassignment or immediate on Decline
// - Post-event review request for accepted leads after dateNeeded
// - Atomic conditional DB updates prevent duplicate WhatsApp sends
// - Emails admin ONLY on send failure or when no baker accepts
// ============================================================================

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const IST_QUIET_START_HOUR = 21; // 9:00 PM IST
export const IST_QUIET_END_HOUR = 9; // 9:00 AM IST
export const AUTO_REMINDER_MINUTES = 30;
export const AUTO_REASSIGN_MINUTES = 120; // 2 hours
export const MAX_AUTO_ASSIGNED_VENDORS = 3;

export type LeadWhatsAppDispatchStatus =
  | 'queued_quiet_hours'
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'skipped';

export interface LeadWhatsAppDeliveryEntry {
  dispatchKey: string;
  recipientRole: 'baker' | 'customer' | 'admin';
  toLast4: string;
  trigger: WhatsAppTriggerKey;
  status: LeadWhatsAppDispatchStatus;
  messageId?: string;
  reason?: string;
  error?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getBakerActionSigningSecret(): string {
  const fromEnv =
    (process.env.LEAD_ACTION_TOKEN_SECRET || '').trim() ||
    (process.env.LEAD_HASH_SECRET || '').trim() ||
    (process.env.REVIEW_TOKEN_SECRET || '').trim() ||
    (process.env.CRON_SECRET || '').trim();
  return fromEnv || EPHEMERAL_FALLBACK_SECRET;
}

export function resolvePublicSiteOrigin(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (raw && /^https?:\/\//i.test(raw) && !raw.includes('MY_APP_URL')) {
    return raw.replace(/\/+$/, '');
  }
  return 'https://www.findmybites.com';
}

export function generateBakerActionNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function deriveBakerActionSecret(leadId: string, nonce: string): string {
  return crypto
    .createHmac('sha256', getBakerActionSigningSecret())
    .update(`fmb-baker-lead-action:${leadId}:${nonce}`)
    .digest('base64url')
    .slice(0, 32);
}

export function buildBakerActionToken(leadId: string, nonce: string): string {
  return `${leadId}.${deriveBakerActionSecret(leadId, nonce)}`;
}

export function buildBakerRespondUrl(leadId: string, nonce: string): string {
  const token = buildBakerActionToken(leadId, nonce);
  return `${resolvePublicSiteOrigin()}/lead-respond/${encodeURIComponent(token)}`;
}

export function parseBakerActionToken(
  rawToken: unknown
): { leadId: string; secret: string } | null {
  if (typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 5 || dotIdx >= trimmed.length - 10) return null;
  const leadId = trimmed.slice(0, dotIdx);
  const secret = trimmed.slice(dotIdx + 1);
  if (!/^lead-[a-zA-Z0-9_-]{4,80}$/.test(leadId)) return null;
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(secret)) return null;
  return { leadId, secret };
}

export function verifyBakerActionSecret(
  leadId: string,
  nonce: string | undefined,
  providedSecret: string
): boolean {
  if (!nonce || !providedSecret) return false;
  const expected = deriveBakerActionSecret(leadId, nonce);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedSecret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ============================================================================
// IST TIMEZONE & QUIET HOURS HELPERS (9:00 PM – 9:00 AM IST)
// ============================================================================

export function getIstDateParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateKey: string;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, dateKey };
}

/**
 * Returns true during overnight quiet hours in India Standard Time:
 * 9:00 PM (21:00) through 8:59:59 AM (08:59:59) IST.
 */
export function isIstQuietHours(now: Date = new Date()): boolean {
  const { hour } = getIstDateParts(now);
  return hour >= IST_QUIET_START_HOUR || hour < IST_QUIET_END_HOUR;
}

/**
 * Computes elapsed active daytime minutes between startMs and endMs,
 * counting ONLY hours inside 09:00–21:00 IST (excluding 9pm–9am IST quiet hours).
 */
export function computeActiveIstMinutes(startMs: number, endMs: number): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  const DAY_MS = 24 * 60 * 60 * 1000;
  const startIstMs = startMs + IST_OFFSET_MS;
  const endIstMs = endMs + IST_OFFSET_MS;

  const firstDayStartIst = Math.floor(startIstMs / DAY_MS) * DAY_MS;
  const lastDayStartIst = Math.floor(endIstMs / DAY_MS) * DAY_MS;

  let activeMs = 0;
  // Cap at 60 days to guarantee bounded execution even on corrupted timestamps
  const maxDays = 60;
  let daysVisited = 0;

  for (let dayStart = firstDayStartIst; dayStart <= lastDayStartIst && daysVisited < maxDays; dayStart += DAY_MS) {
    daysVisited += 1;
    const windowStart = dayStart + IST_QUIET_END_HOUR * 60 * 60 * 1000; // 09:00 IST
    const windowEnd = dayStart + IST_QUIET_START_HOUR * 60 * 60 * 1000; // 21:00 IST
    const overlapStart = Math.max(startIstMs, windowStart);
    const overlapEnd = Math.min(endIstMs, windowEnd);
    if (overlapEnd > overlapStart) {
      activeMs += overlapEnd - overlapStart;
    }
  }

  return Math.round((activeMs / 60000) * 10) / 10;
}

/**
 * Returns true if today in IST is strictly after the lead's event date (YYYY-MM-DD),
 * and within 30 days after the event date so stale historical leads aren't spammed.
 */
export function isAfterEventDateIst(eventDateYmd: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDateYmd)) return false;
  const { dateKey } = getIstDateParts(now);
  if (dateKey <= eventDateYmd) return false;
  const eventMs = Date.parse(`${eventDateYmd}T00:00:00Z`);
  const todayMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(eventMs) || !Number.isFinite(todayMs)) return false;
  const daysAfter = Math.floor((todayMs - eventMs) / (24 * 60 * 60 * 1000));
  return daysAfter >= 1 && daysAfter <= 30;
}

export function buildCustomerToBakerWhatsAppChatUrl(params: {
  bakerWhatsapp: string;
  bakerName: string;
  reference: string;
  itemNeeded: string;
  dateNeeded: string;
}): string | null {
  const digitsRaw = String(params.bakerWhatsapp || '').replace(/\D/g, '');
  const digits = digitsRaw.length === 10 ? `91${digitsRaw}` : digitsRaw;
  if (digits.length < 10) return null;
  const text = `Hi ${params.bakerName}, I am following up on my accepted FindMyBites enquiry (${params.reference}) for "${params.itemNeeded}" needed on ${params.dateNeeded}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// ============================================================================
// STATUS RANKING FOR WEBHOOK DELIVERY RECEIPTS
// ============================================================================

const DELIVERY_STATUS_RANK: Record<LeadWhatsAppDispatchStatus, number> = {
  queued_quiet_hours: 0,
  sending: 1,
  skipped: 2,
  sent: 3,
  delivered: 4,
  read: 5,
  failed: 6,
};

export function mapWebhookStatusToDispatchStatus(raw: string): LeadWhatsAppDispatchStatus | null {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'sent') return 'sent';
  if (lower === 'delivered') return 'delivered';
  if (lower === 'read') return 'read';
  if (lower === 'failed') return 'failed';
  return null;
}

export function shouldAdvanceDeliveryStatus(
  current: LeadWhatsAppDispatchStatus,
  incoming: LeadWhatsAppDispatchStatus
): boolean {
  if (incoming === 'failed') return current !== 'failed';
  if (current === 'failed') return false;
  return DELIVERY_STATUS_RANK[incoming] > DELIVERY_STATUS_RANK[current];
}

// ============================================================================
// EMAIL-ONLY ADMIN FAILURE / UNACCEPTED NOTIFICATIONS (DEDUPLICATED)
// ============================================================================

export async function emailAdminLeadSendFailure(params: {
  reference: string;
  leadId: string;
  vendorName: string;
  recipientRole: 'baker' | 'customer' | 'admin';
  trigger: WhatsAppTriggerKey;
  reason?: string;
  error?: string;
}): Promise<void> {
  const recipientLabel =
    params.recipientRole === 'baker'
      ? `Baker (${params.vendorName})`
      : params.recipientRole === 'admin'
        ? 'FindMyBites Admin WhatsApp'
        : 'Customer';
  await sendAdminAlert({
    kind: 'lead_whatsapp_send_failed',
    emailOnly: true,
    title: `WhatsApp send failed for lead ${params.reference} (${params.recipientRole})`,
    lines: [
      `Ref: ${params.reference}`,
      `Recipient: ${recipientLabel}`,
      `Template trigger: ${params.trigger}`,
      `Reason: ${params.reason || 'send_failed'}`,
      ...(params.error ? [`Details: ${params.error}`] : []),
    ],
    url: `${resolvePublicSiteOrigin()}/?admin=leads`,
  });
}

export async function emailAdminNoBakerAccepted(params: {
  reference: string;
  itemNeeded: string;
  dateNeeded: string;
  locality: string;
  triedVendorNames: string[];
}): Promise<void> {
  await sendAdminAlert({
    kind: 'lead_no_baker_accepted',
    emailOnly: true,
    title: `No baker accepted lead ${params.reference}`,
    lines: [
      `Ref: ${params.reference}`,
      `Item: ${params.itemNeeded}`,
      `Date needed: ${params.dateNeeded}`,
      `Locality: ${params.locality}`,
      `Bakers tried (${params.triedVendorNames.length}): ${params.triedVendorNames.join(', ') || 'None available'}`,
      `Action: Follow up manually or assign another baker in Admin -> Leads.`,
    ],
    url: `${resolvePublicSiteOrigin()}/?admin=leads`,
  });
}

// ============================================================================
// MATCHING BAKER SELECTION FOR AUTOMATIC REASSIGNMENT
// ============================================================================

export interface CandidateVendorRow {
  id: string;
  owner_id?: string | null;
  name?: string | null;
  slug?: string | null;
  city?: string | null;
  area?: string | null;
  category?: string | null;
  status?: string | null;
  verified?: boolean | null;
  plan_tier?: string | null;
  whatsapp_number?: string | null;
  delivery_areas?: unknown;
  custom_links?: unknown;
  is_demo?: boolean | null;
}

function isVendorEligibleForAutoLead(row: CandidateVendorRow): boolean {
  if (!row.id || row.status === 'paused' || row.status === 'pending_review') return false;
  if (row.is_demo) return false;
  const digits = String(row.whatsapp_number || '').replace(/\D/g, '');
  if (digits.length < 10) return false;
  if (Array.isArray(row.custom_links)) {
    for (const item of row.custom_links) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (obj.id === '__fmb_ordering_config__' && obj.config && typeof obj.config === 'object') {
        const cfg = obj.config as Record<string, unknown>;
        if (cfg.leadModeEnabled === false) return false;
      }
    }
  }
  return true;
}

export async function findBestMatchingFallbackVendor(
  supabase: SupabaseClient,
  criteria: {
    excludeVendorIds: Set<string>;
    category: string;
    city: string;
    locality: string;
  }
): Promise<CandidateVendorRow | null> {
  const { data: rows, error } = await supabase
    .from('vendors')
    .select(
      'id, owner_id, name, slug, city, area, category, status, verified, plan_tier, whatsapp_number, delivery_areas, custom_links'
    )
    .eq('status', 'active')
    .limit(300);
  if (error || !Array.isArray(rows) || rows.length === 0) return null;

  const targetCat = (criteria.category || '').trim().toLowerCase();
  const targetCity = (criteria.city || '').trim().toLowerCase();
  const targetLoc = (criteria.locality || '').trim().toLowerCase();
  const targetIsBaker = /(baker|cake|dessert)/i.test(targetCat);

  const scored: Array<{ row: CandidateVendorRow; score: number }> = [];
  for (const raw of rows as CandidateVendorRow[]) {
    if (criteria.excludeVendorIds.has(String(raw.id))) continue;
    if (!isVendorEligibleForAutoLead(raw)) continue;

    // Respect STOP opt-out strictly
    const waPhone = String(raw.whatsapp_number || '');
    if (await isPhoneOptedOut(supabase, waPhone)) continue;

    let score = 0;
    const vCat = String(raw.category || '').trim().toLowerCase();
    const vCity = String(raw.city || '').trim().toLowerCase();
    const vArea = String(raw.area || '').trim().toLowerCase();

    if (targetCat && vCat === targetCat) {
      score += 10;
    } else if (targetIsBaker && /(baker|cake|dessert)/i.test(vCat)) {
      score += 6;
    } else if (targetCat && vCat && !targetIsBaker && vCat.includes(targetCat)) {
      score += 5;
    } else {
      // Do not cross-route cake leads to unrelated party/balloon vendors if category doesn't align
      continue;
    }

    if (targetCity && vCity && vCity === targetCity) {
      score += 8;
    }

    if (targetLoc) {
      if (vArea && (targetLoc.includes(vArea) || vArea.includes(targetLoc))) {
        score += 6;
      } else if (Array.isArray(raw.delivery_areas)) {
        const areasText = raw.delivery_areas.map((a) => String(a || '').toLowerCase()).join(' ');
        if (areasText && (areasText.includes(targetLoc) || targetLoc.split(/[,\s]+/).some((w) => w.length >= 4 && areasText.includes(w)))) {
          score += 5;
        }
      }
    }

    if (raw.verified) score += 3;
    if (String(raw.plan_tier || '').toLowerCase() === 'business') score += 2;

    scored.push({ row: raw, score });
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score || String(a.row.name || '').localeCompare(String(b.row.name || '')));
  return scored[0].row;
}

// ============================================================================
// GENERIC IDEMPOTENT WHATSAPP DISPATCH HELPER FOR LEADS
// ============================================================================

export interface LeadDispatchPersistenceAdapter<TEnv> {
  loadRow: (leadId: string) => Promise<{ row: Record<string, unknown>; env: TEnv } | null>;
  atomicClaimDispatch: (
    leadId: string,
    prevUpdatedAt: string,
    nextEnv: TEnv,
    nowIso: string
  ) => Promise<boolean>;
  saveEnv: (leadId: string, nextEnv: TEnv, nowIso: string) => Promise<void>;
}

export interface LeadEnvelopeWithRouting {
  dispatches?: Record<string, LeadWhatsAppDeliveryEntry>;
  adminFailureAlertsSent?: Record<string, string>;
}

export async function dispatchLeadWhatsAppIdempotent<TEnv extends LeadEnvelopeWithRouting>(
  supabase: SupabaseClient | null,
  adapter: LeadDispatchPersistenceAdapter<TEnv>,
  opts: {
    leadId: string;
    reference: string;
    vendorName: string;
    dispatchKey: string;
    recipientRole: 'baker' | 'customer' | 'admin';
    to: string;
    trigger: WhatsAppTriggerKey;
    params: Array<string | number>;
    respectQuietHours?: boolean;
    now?: Date;
    fetchImpl?: typeof fetch;
    notifyImpl?: typeof notifyWhatsAppTrigger;
    emailFailImpl?: typeof emailAdminLeadSendFailure;
  }
): Promise<{
  status: LeadWhatsAppDispatchStatus;
  alreadyHandled?: boolean;
  messageId?: string;
  reason?: string;
  error?: string;
}> {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const loaded = await adapter.loadRow(opts.leadId);
  if (!loaded) {
    return { status: 'failed', reason: 'lead_not_found', error: 'Lead record not found.' };
  }

  const { row, env } = loaded;
  const dispatches = { ...(env.dispatches || {}) };
  const existing = dispatches[opts.dispatchKey];

  // Prevent duplicate sends for already-claimed or completed dispatches
  if (
    existing &&
    (existing.status === 'sending' ||
      existing.status === 'sent' ||
      existing.status === 'delivered' ||
      existing.status === 'read' ||
      existing.status === 'skipped')
  ) {
    return {
      status: existing.status,
      alreadyHandled: true,
      messageId: existing.messageId,
      reason: existing.reason,
    };
  }

  const toDigits = String(opts.to || '').replace(/\D/g, '');
  const toLast4 = toDigits.length >= 4 ? toDigits.slice(-4) : '••••';

  // Overnight quiet hours check (9:00 PM – 9:00 AM IST)
  if (opts.respectQuietHours && isIstQuietHours(now)) {
    if (existing?.status === 'queued_quiet_hours') {
      return { status: 'queued_quiet_hours', alreadyHandled: true, reason: 'quiet_hours_ist' };
    }
    dispatches[opts.dispatchKey] = {
      dispatchKey: opts.dispatchKey,
      recipientRole: opts.recipientRole,
      toLast4,
      trigger: opts.trigger,
      status: 'queued_quiet_hours',
      reason: 'quiet_hours_ist',
      createdAtIso: existing?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };
    env.dispatches = dispatches;
    await adapter.saveEnv(opts.leadId, env, nowIso);
    return { status: 'queued_quiet_hours', reason: 'quiet_hours_ist' };
  }

  // Atomically claim the dispatch slot to prevent concurrent duplicate sends
  const prevUpdatedAt = String(row.updated_at || '');
  dispatches[opts.dispatchKey] = {
    dispatchKey: opts.dispatchKey,
    recipientRole: opts.recipientRole,
    toLast4,
    trigger: opts.trigger,
    status: 'sending',
    createdAtIso: existing?.createdAtIso || nowIso,
    updatedAtIso: nowIso,
  };
  env.dispatches = dispatches;

  const claimed = await adapter.atomicClaimDispatch(opts.leadId, prevUpdatedAt, env, nowIso);
  if (!claimed) {
    return { status: 'sending', alreadyHandled: true, reason: 'concurrent_claim' };
  }

  const sendFn = opts.notifyImpl ?? notifyWhatsAppTrigger;
  let sendResult: SendWhatsAppTemplateResult;
  try {
    sendResult = await sendFn(supabase, opts.trigger, {
      to: opts.to,
      params: opts.params,
      optedIn: true,
      skipOptInCheck: true,
      fetchImpl: opts.fetchImpl,
    });
  } catch (err) {
    sendResult = {
      ok: false,
      reason: 'network_error',
      error: err instanceof Error ? err.message : 'Unexpected send error',
    };
  }

  const finishedIso = new Date().toISOString();
  const isOptionalAdminSkip =
    opts.recipientRole === 'admin' &&
    sendResult.skipped === true &&
    (sendResult.reason === 'trigger_disabled' ||
      sendResult.reason === 'template_not_approved' ||
      sendResult.reason === 'not_configured' ||
      sendResult.reason === 'invalid_phone');
  const nextStatus: LeadWhatsAppDispatchStatus = sendResult.ok
    ? 'sent'
    : sendResult.reason === 'opted_out' || isOptionalAdminSkip
      ? 'skipped'
      : 'failed';

  // Reload latest envelope so we don't clobber concurrent field edits
  const refreshed = (await adapter.loadRow(opts.leadId)) ?? { row, env };
  const finalEnv = refreshed.env;
  const finalDispatches = { ...(finalEnv.dispatches || {}) };
  finalDispatches[opts.dispatchKey] = {
    dispatchKey: opts.dispatchKey,
    recipientRole: opts.recipientRole,
    toLast4,
    trigger: opts.trigger,
    status: nextStatus,
    ...(sendResult.messageId ? { messageId: sendResult.messageId } : {}),
    ...(sendResult.reason ? { reason: sendResult.reason } : {}),
    ...(sendResult.error ? { error: sendResult.error.slice(0, 200) } : {}),
    createdAtIso: existing?.createdAtIso || nowIso,
    updatedAtIso: finishedIso,
  };
  finalEnv.dispatches = finalDispatches;

  // Email admin ONLY on send failure (never on normal success or recipient STOP opt-out)
  const shouldEmailFailure =
    nextStatus === 'failed' && !finalEnv.adminFailureAlertsSent?.[opts.dispatchKey];
  if (shouldEmailFailure) {
    finalEnv.adminFailureAlertsSent = {
      ...(finalEnv.adminFailureAlertsSent || {}),
      [opts.dispatchKey]: finishedIso,
    };
  }

  await adapter.saveEnv(opts.leadId, finalEnv, finishedIso);

  if (shouldEmailFailure) {
    const emailFn = opts.emailFailImpl ?? emailAdminLeadSendFailure;
    await emailFn({
      reference: opts.reference,
      leadId: opts.leadId,
      vendorName: opts.vendorName,
      recipientRole: opts.recipientRole,
      trigger: opts.trigger,
      reason: sendResult.reason,
      error: sendResult.error,
    });
  }

  return {
    status: nextStatus,
    messageId: sendResult.messageId,
    reason: sendResult.reason,
    error: sendResult.error,
  };
}

export function applyDeliveryStatusUpdateToDispatches(
  dispatches: Record<string, LeadWhatsAppDeliveryEntry> | undefined,
  update: WhatsAppDeliveryStatusUpdate
): {
  changed: boolean;
  nextDispatches: Record<string, LeadWhatsAppDeliveryEntry>;
  failedEntry?: LeadWhatsAppDeliveryEntry;
} {
  if (!dispatches) return { changed: false, nextDispatches: {} };
  const mappedStatus = mapWebhookStatusToDispatchStatus(update.status);
  if (!mappedStatus) return { changed: false, nextDispatches: dispatches };

  const next = { ...dispatches };
  let changed = false;
  let failedEntry: LeadWhatsAppDeliveryEntry | undefined;

  for (const [key, entry] of Object.entries(next)) {
    if (entry.messageId !== update.messageId) continue;
    if (!shouldAdvanceDeliveryStatus(entry.status, mappedStatus)) continue;
    const updatedEntry: LeadWhatsAppDeliveryEntry = {
      ...entry,
      status: mappedStatus,
      ...(mappedStatus === 'failed'
        ? {
            reason: update.errorCode || 'webhook_delivery_failed',
            error: update.errorMessage || update.errorCode || 'Meta reported delivery failed',
          }
        : {}),
      updatedAtIso: update.receivedAtIso,
    };
    next[key] = updatedEntry;
    changed = true;
    if (mappedStatus === 'failed') {
      failedEntry = updatedEntry;
    }
  }

  return { changed, nextDispatches: next, failedEntry };
}
