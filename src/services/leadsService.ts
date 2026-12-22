import type { User } from 'firebase/auth';
import type {
  LeadAdminSettingsSnapshot,
  LeadFunnelStats,
  LeadRoutingMode,
  LeadUnlockMode,
  PlatformLead,
  VendorResponsiveness,
} from '../data/leads';

const API_BASE = '/api/db';

async function leadApiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    user?: User | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.user) {
    const token = await options.user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof json.error === 'string' && json.error.trim()
        ? json.error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export async function trackLeadFormOpened(): Promise<void> {
  try {
    await fetch(`${API_BASE}/leads/track-open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
  } catch {
    // non-fatal funnel ping
  }
}

export async function fetchVendorResponseHint(
  vendorId: string
): Promise<{ avgReplyHours: number | null; sampleCount: number }> {
  try {
    return await leadApiFetch<{ avgReplyHours: number | null; sampleCount: number }>(
      `/leads/vendor-response-hint/${encodeURIComponent(vendorId)}`
    );
  } catch {
    return { avgReplyHours: null, sampleCount: 0 };
  }
}

export interface SubmitLeadPayload {
  vendorId: string;
  name: string;
  phone: string;
  itemNeeded: string;
  productId?: string;
  dateNeeded: string;
  locality: string;
  budgetInr?: number;
  notes?: string;
  consentAccepted: boolean;
  whatsappOptIn?: boolean;
  whatsappMarketingOptIn?: boolean;
  website?: string; // honeypot
}

export interface SubmitLeadResult {
  ok: boolean;
  leadId: string;
  reference: string;
  routingMode?: LeadRoutingMode;
  vendorName?: string;
  avgReplyHours?: number | null;
  quietHoursActive?: boolean;
}

export async function submitCustomerLead(
  payload: SubmitLeadPayload,
  user?: User | null
): Promise<SubmitLeadResult> {
  return leadApiFetch<SubmitLeadResult>('/leads', {
    method: 'POST',
    user,
    body: payload,
  });
}

export interface SubmitPlannerLeadPayload {
  name: string;
  phone: string;
  itemNeeded: string;
  dateNeeded: string;
  locality: string;
  budgetInr?: number;
  notes?: string;
  consentAccepted: boolean;
  website?: string; // honeypot
}

export async function submitPlannerLead(
  payload: SubmitPlannerLeadPayload,
  user?: User | null
): Promise<SubmitLeadResult> {
  return leadApiFetch<SubmitLeadResult>('/leads/planner', {
    method: 'POST',
    user,
    body: payload,
  });
}

export interface VendorLeadsResponse {
  leads: PlatformLead[];
  newCount: number;
  unlockMode: LeadUnlockMode;
  responsiveness: Record<string, VendorResponsiveness>;
  leadTermsRequired?: boolean;
}

export async function fetchVendorPlatformLeads(user: User): Promise<VendorLeadsResponse> {
  return leadApiFetch<VendorLeadsResponse>('/leads/vendor', { user });
}

export async function markVendorLeadSeen(leadId: string, user: User): Promise<PlatformLead> {
  const res = await leadApiFetch<{ lead: PlatformLead }>(
    `/leads/${encodeURIComponent(leadId)}/seen`,
    { method: 'POST', user, body: {} }
  );
  return res.lead;
}

export async function acceptVendorLead(leadId: string, user: User): Promise<PlatformLead> {
  const res = await leadApiFetch<{ lead: PlatformLead }>(
    `/leads/${encodeURIComponent(leadId)}/accept`,
    { method: 'POST', user, body: {} }
  );
  return res.lead;
}

export async function updateVendorLeadStatus(
  leadId: string,
  payload: { status: 'replied' | 'ordered' | 'lost'; orderValueInr?: number; lostReason?: string },
  user: User
): Promise<PlatformLead> {
  const res = await leadApiFetch<{ lead: PlatformLead }>(
    `/leads/${encodeURIComponent(leadId)}/status`,
    { method: 'PATCH', user, body: payload }
  );
  return res.lead;
}

export async function reportVendorLeadSpam(
  leadId: string,
  reason: string,
  user: User
): Promise<PlatformLead> {
  const res = await leadApiFetch<{ lead: PlatformLead }>(
    `/leads/${encodeURIComponent(leadId)}/report-spam`,
    { method: 'POST', user, body: { reason } }
  );
  return res.lead;
}

export interface LeadRetentionSummary {
  retentionDays: number;
  expiredPendingPurgeCount: number;
  lastPurgeAtIso: string | null;
  lastPurgeCount: number | null;
  lastPurgeBy?: string | null;
}

export interface AdminVendorLeadTermsRow {
  vendorId: string;
  vendorName: string;
  city: string;
  status: string;
  planTier: string;
  leadTermsAcceptedAt: string | null;
  leadTermsVersion: string | null;
}

export interface AdminLeadsPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface AdminLeadsResponse {
  leads: PlatformLead[];
  pendingCount?: number;
  autoSentCount?: number;
  pagination?: AdminLeadsPagination;
  funnel: LeadFunnelStats;
  responsiveness: Record<string, VendorResponsiveness>;
  settings: LeadAdminSettingsSnapshot;
  retention?: LeadRetentionSummary;
  vendorTerms?: AdminVendorLeadTermsRow[];
}

export interface AdminPendingLeadCountResponse {
  pendingCount: number;
  routingMode: LeadRoutingMode;
  autoSentCount?: number;
  latestPendingAtIso?: string | null;
}

export async function fetchAdminPendingLeadCount(
  user: User
): Promise<AdminPendingLeadCountResponse> {
  return leadApiFetch<AdminPendingLeadCountResponse>('/leads/admin/pending-count', { user });
}

export async function adminSendPendingLead(
  leadId: string,
  payload: {
    mode: 'chosen' | 'replace' | 'multi';
    vendorIds?: string[];
    adminNote?: string;
  },
  user: User
): Promise<{
  ok: boolean;
  sentCount: number;
  sentVendorNames: string[];
  lead?: PlatformLead;
  createdLeads?: PlatformLead[];
}> {
  return leadApiFetch(`/leads/admin/${encodeURIComponent(leadId)}/send`, {
    method: 'POST',
    user,
    body: payload,
  });
}

export async function adminBulkSendPendingLeads(
  leadIds: string[],
  user: User
): Promise<{ ok: boolean; sentCount: number; skippedCount: number }> {
  return leadApiFetch('/leads/admin/bulk-send', {
    method: 'POST',
    user,
    body: { leadIds },
  });
}

export async function adminRejectLeadAsSpam(
  leadId: string,
  reason: string,
  user: User
): Promise<{ ok: boolean; lead: PlatformLead }> {
  return leadApiFetch(`/leads/admin/${encodeURIComponent(leadId)}/reject`, {
    method: 'POST',
    user,
    body: { reason },
  });
}

export async function adminUpdateLeadNote(
  leadId: string,
  adminNote: string,
  user: User
): Promise<{ ok: boolean; lead: PlatformLead }> {
  return leadApiFetch(`/leads/admin/${encodeURIComponent(leadId)}/note`, {
    method: 'POST',
    user,
    body: { adminNote },
  });
}

export async function fetchAdminPlatformLeads(
  user: User,
  opts?: { page?: number; pageSize?: number }
): Promise<AdminLeadsResponse> {
  const params = new URLSearchParams();
  if (opts?.page && opts.page > 0) params.set('page', String(Math.floor(opts.page)));
  if (opts?.pageSize && opts.pageSize > 0) params.set('pageSize', String(Math.floor(opts.pageSize)));
  const qs = params.toString();
  return leadApiFetch<AdminLeadsResponse>(qs ? `/leads/admin?${qs}` : '/leads/admin', { user });
}

export async function revealAdminLeadContact(
  leadId: string,
  user: User
): Promise<{ customerName: string; customerPhone: string }> {
  return leadApiFetch<{ customerName: string; customerPhone: string }>(
    `/leads/admin/${encodeURIComponent(leadId)}/reveal`,
    { method: 'POST', user, body: {} }
  );
}

export async function remindVendorForLead(
  leadId: string,
  user: User
): Promise<{
  ok: boolean;
  waUrl: string;
  message: string;
  reminderCount: number;
  lastReminderAtIso: string;
  lastReminderBy: string;
}> {
  return leadApiFetch(
    `/leads/admin/${encodeURIComponent(leadId)}/remind`,
    { method: 'POST', user, body: {} }
  );
}

export async function reassignAdminLead(
  leadId: string,
  targetVendorIds: string[],
  customerNote: string,
  user: User
): Promise<{
  ok: boolean;
  createdLeads: PlatformLead[];
  assignedVendorCount: number;
  customerNote: string;
}> {
  return leadApiFetch(
    `/leads/admin/${encodeURIComponent(leadId)}/reassign`,
    { method: 'POST', user, body: { targetVendorIds, customerNote } }
  );
}

export async function deleteAdminLeadCustomerData(
  leadId: string,
  deleteAllForCustomer: boolean,
  user: User
): Promise<{ ok: boolean; redactedCount: number }> {
  return leadApiFetch(
    `/leads/admin/${encodeURIComponent(leadId)}/delete-pii`,
    { method: 'POST', user, body: { deleteAllForCustomer } }
  );
}

export async function purgeExpiredLeadCustomerData(
  user: User
): Promise<{
  ok: boolean;
  purgedCount: number;
  remainingExpiredCount?: number;
  retentionDays: number;
  lastPurgeAtIso?: string;
}> {
  return leadApiFetch('/leads/admin/purge-expired', {
    method: 'POST',
    user,
    body: {},
  });
}

export interface BakerRespondLeadDetails {
  reference: string;
  vendorName: string;
  status: PlatformLead['status'];
  itemNeeded: string;
  dateNeeded: string;
  locality: string;
  budgetInr?: number;
  notes?: string;
  customerNameMasked?: string;
  createdAtIso?: string;
  acceptedAtIso?: string;
  declinedAtIso?: string;
  lostReason?: string;
  customerName?: string;
  customerPhone?: string;
  vendorReplyWaUrl?: string | null;
}

export interface BakerRespondActionResult {
  ok: boolean;
  action: 'accepted' | 'declined';
  lead?: BakerRespondLeadDetails;
  reassignmentOutcome?: 'reassigned' | 'queued_quiet_hours' | 'exhausted' | 'already_reassigned';
  message?: string;
}

export async function fetchBakerRespondLead(
  token: string
): Promise<{ ok: boolean; lead: BakerRespondLeadDetails }> {
  return leadApiFetch<{ ok: boolean; lead: BakerRespondLeadDetails }>(
    `/leads/respond/${encodeURIComponent(token)}`
  );
}

export async function submitBakerLeadResponse(
  token: string,
  payload: { action: 'accept' | 'decline'; reason?: string }
): Promise<BakerRespondActionResult> {
  return leadApiFetch<BakerRespondActionResult>(
    `/leads/respond/${encodeURIComponent(token)}`,
    {
      method: 'POST',
      body: payload,
    }
  );
}

export interface LeadRoutingSchedulerSummary {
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

export async function triggerAdminLeadScheduler(
  user: User
): Promise<LeadRoutingSchedulerSummary> {
  return leadApiFetch<LeadRoutingSchedulerSummary>('/leads/admin/run-scheduler', {
    method: 'POST',
    user,
    body: {},
  });
}
