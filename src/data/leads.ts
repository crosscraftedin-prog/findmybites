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

export function isAdminReviewRoutingMode(_mode?: LeadRoutingMode | null): boolean {
  // Lead routing is fully automatic; no manual admin-review hold step
  return false;
}

export const LEAD_POLICY_VERSION = '2026-12-07';
export const LEAD_POLICY_EFFECTIVE_DATE = '7 December 2026';

export const DEFAULT_LEAD_REMINDER_TEMPLATE =
  'Hi {vendor}, you have a new enquiry on FindMyBites for {item}, needed on {date}. Please open your dashboard and reply today: {dashboard link}. If you are not available, reply NO and we will offer it to another baker.';

export const DEFAULT_LEAD_DASHBOARD_URL = 'https://www.findmybites.com/?dashboard=leads';

export const DEFAULT_LEAD_RETENTION_DAYS = 180;

export interface PlatformLead {
  id: string;
  reference: string;
  groupId: string;
  vendorId: string;
  vendorOwnerId: string;
  vendorName: string;
  vendorSlug?: string;
  vendorCity: string;
  vendorCategory: string;
  vendorPlanTier?: string;
  vendorWhatsapp?: string;
  chosenVendorId?: string;
  chosenVendorName?: string;
  status: LeadStatus;
  routingModeAtCreate?: LeadRoutingMode;
  sentToVendorAtIso?: string;
  sentBy?: 'admin' | 'auto' | 'direct';
  adminNote?: string;
  rejectedAtIso?: string;
  rejectedReason?: string;
  isContactUnlocked: boolean;
  customerNameMasked: string;
  customerPhoneMasked: string;
  phoneLast4: string;
  customerName?: string;
  customerPhone?: string;
  itemNeeded: string;
  productId?: string;
  dateNeeded: string;
  locality: string;
  budgetInr?: number;
  notes?: string;
  consentAcceptedAt: string;
  consentPolicyVersion: string;
  createdAtIso: string;
  seenAtIso?: string;
  acceptedAtIso?: string;
  repliedAtIso?: string;
  orderedAtIso?: string;
  lostAtIso?: string;
  responseTimeMinutes: number | null;
  orderValueInr?: number;
  lostReason?: string;
  spamReported?: boolean;
  spamReportReason?: string;
  spamReportedAtIso?: string;
  reminderCount: number;
  lastReminderAtIso?: string;
  lastReminderBy?: string;
  reassignedFromLeadId?: string;
  reassignedVendorCount: number;
  assignedVendorIds?: string[];
  customerReassignNote?: string;
  piiDeletedAtIso?: string;
  declinedAtIso?: string;
  pendingAutoReassign?: boolean;
  noBakerAcceptedAlertAtIso?: string;
  reviewInviteSentAtIso?: string;
  whatsappDeliveries?: Array<{
    dispatchKey: string;
    recipientRole: 'baker' | 'customer' | 'admin';
    toLast4: string;
    trigger: string;
    status: 'queued_quiet_hours' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';
    messageId?: string;
    reason?: string;
    error?: string;
    createdAtIso: string;
    updatedAtIso: string;
  }>;
}

export interface VendorResponsiveness {
  vendorId: string;
  totalLeads: number;
  acceptedCount: number;
  acceptRatePercent: number | null;
  avgAcceptMinutes: number | null;
}

export interface LeadFunnelStats {
  formOpened: number;
  submitted: number;
  accepted: number;
  replied: number;
  ordered: number;
}

export interface LeadAdminSettingsSnapshot {
  leadModeMasterEnabled: boolean;
  leadUnlockMode: LeadUnlockMode;
  leadRoutingMode: LeadRoutingMode;
  leadAutoSendMinutes: number;
  allowDirectOrderingOnLeadMode?: boolean;
  leadReminderTemplate: string;
  leadDashboardUrl: string;
  leadRetentionDays: number;
}

/**
 * Validates an Indian mobile number (`[6-9]\d{9}`), normalizing to `+91XXXXXXXXXX`.
 */
export function normalizeIndianMobile(raw: string): { ok: true; normalized: string; digits10: string } | { ok: false; error: string } {
  const cleaned = String(raw || '').trim();
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    return { ok: false, error: 'Please enter your 10-digit Indian mobile number.' };
  }
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('910') && digits.length === 13) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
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
  };
}

export function maskLeadCustomerLabel(phoneLast4: string): string {
  const clean4 = (phoneLast4 || '').replace(/\D/g, '').slice(-4) || '••••';
  return `Customer •••• ${clean4}`;
}

export function maskLeadPhone(phoneLast4: string): string {
  const clean4 = (phoneLast4 || '').replace(/\D/g, '').slice(-4) || '••••';
  return `••••••${clean4}`;
}

export function formatLeadAge(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffMins = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const hrs = Math.floor(diffMins / 60);
  if (hrs < 24) return `${hrs}h ${diffMins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h ago`;
}

export function formatResponseMinutes(mins: number | null | undefined): string {
  if (mins == null || !Number.isFinite(mins) || mins < 0) return '—';
  if (mins < 60) return `${Math.max(1, Math.round(mins))} min`;
  const hrs = mins / 60;
  if (hrs < 24) return `${hrs < 10 ? hrs.toFixed(1) : Math.round(hrs)} hr`;
  return `${(hrs / 24).toFixed(1)} d`;
}

export function buildVendorLeadReplyWhatsAppUrl(lead: PlatformLead): string | null {
  if (!lead.customerPhone) return null;
  const digits = lead.customerPhone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const msg = `Hi ${lead.customerName || 'there'}, this is ${lead.vendorName} replying to your FindMyBites quote request (${lead.reference}) for "${lead.itemNeeded}" needed on ${lead.dateNeeded}${lead.locality ? ` in ${lead.locality}` : ''}. I'd love to share options & pricing!`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

export function formatReminderMessage(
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

/**
 * Builds a privacy-safe wa.me link (contact picker) to forward a lead summary
 * from the admin's WhatsApp to a backup vendor. Explicitly excludes customer
 * phone numbers, customer names, free-text notes, and internal admin URLs.
 */
export function buildForwardToVendorWhatsAppUrl(
  lead: Pick<PlatformLead, 'reference' | 'itemNeeded' | 'locality' | 'dateNeeded' | 'budgetInr'>
): string {
  const lines = [
    `New FindMyBites enquiry (${lead.reference}):`,
    `• Item: ${lead.itemNeeded}`,
    lead.locality ? `• Locality: ${lead.locality}` : '',
    lead.dateNeeded ? `• Needed on: ${lead.dateNeeded}` : '',
    typeof lead.budgetInr === 'number' && lead.budgetInr > 0
      ? `• Budget: ₹${lead.budgetInr.toLocaleString('en-IN')}`
      : '',
    '',
    'Reply YES with your quote if you can take this order.',
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

