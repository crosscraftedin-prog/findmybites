import type { User } from 'firebase/auth';
import type {
  AiExtractedMenuItem,
  BusinessSupportTicket,
  DigitalGiftCard,
  DirectoryListingReport,
  DirectoryReportReason,
  GrowthAddonDefinition,
  GstTaxInvoice,
  LoyaltyDailyMetric,
  LoyaltyPlanId,
  LoyaltyTransaction,
  OutletLoyaltyConfig,
  OutletStaffMember,
  OutletWhatsappPublicConfig,
  PlatformPromoCoupon,
  ResellerPartner,
  StaffFraudAlert,
  StampApprovalRequest,
  WalletCustomerProfile,
  WalletLanguageCode,
  WalletVoucher,
  YearlyPlanDefinition,
} from '../data/loyalty';

// Hold customer WhatsApp Wallet Bearer token strictly in memory (never localStorage/sessionStorage)
let walletBearerTokenInMemory: string | null = null;

export function getWalletBearerToken(): string | null {
  return walletBearerTokenInMemory;
}

export function setWalletBearerToken(token: string | null): void {
  walletBearerTokenInMemory = token;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

async function authHeaders(user: User): Promise<Record<string, string>> {
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function walletHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(walletBearerTokenInMemory
      ? { Authorization: `Bearer ${walletBearerTokenInMemory}` }
      : {}),
  };
}

export interface LoyaltyPublicSummary {
  plans: YearlyPlanDefinition[];
  addons: GrowthAddonDefinition[];
  outlets: Record<string, OutletLoyaltyConfig>;
  featuredVendorIds: string[];
}

export async function fetchPlatformFeatures(): Promise<{ loyaltyModuleEnabled: boolean }> {
  try {
    const res = await fetchJson<{ loyaltyModuleEnabled?: boolean }>('/api/db/features', {
      cache: 'no-store',
    });
    return { loyaltyModuleEnabled: res.loyaltyModuleEnabled === true };
  } catch {
    return { loyaltyModuleEnabled: false };
  }
}

export function fetchLoyaltyPublicSummary(): Promise<LoyaltyPublicSummary> {
  return fetchJson<LoyaltyPublicSummary>('/api/db/loyalty/public/summary');
}

export function fetchPublicOutletLoyalty(slugOrId: string): Promise<{ outlet: OutletLoyaltyConfig }> {
  return fetchJson<{ outlet: OutletLoyaltyConfig }>(
    `/api/db/loyalty/public/outlet/${encodeURIComponent(slugOrId)}`
  );
}

// Customer WhatsApp OTP Wallet APIs
export function requestWalletWhatsappOtp(phone: string): Promise<{
  ok: boolean;
  deliveryMode: 'meta_whatsapp_cloud' | 'sandbox_preview';
  maskedPhone: string;
  expiresInSeconds: number;
  sandboxPreviewOtp?: string;
  notice?: string;
}> {
  return fetchJson('/api/db/loyalty/otp/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
}

export async function verifyWalletWhatsappOtp(args: {
  phone: string;
  otp: string;
  name?: string;
  language?: WalletLanguageCode;
}): Promise<{ ok: boolean; token: string; wallet: WalletCustomerProfile }> {
  const res = await fetchJson<{ ok: boolean; token: string; wallet: WalletCustomerProfile }>(
    '/api/db/loyalty/otp/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }
  );
  setWalletBearerToken(res.token);
  return res;
}

export function fetchMyWallet(): Promise<{ wallet: WalletCustomerProfile }> {
  return fetchJson('/api/db/loyalty/wallet/me', {
    headers: walletHeaders(),
  });
}

export function updateMyWalletPreferences(patch: {
  name?: string;
  language?: WalletLanguageCode;
}): Promise<{ wallet: WalletCustomerProfile }> {
  return fetchJson('/api/db/loyalty/wallet/preferences', {
    method: 'PATCH',
    headers: walletHeaders(),
    body: JSON.stringify(patch),
  });
}

export function joinOutletLoyaltyCard(vendorIdOrSlug: string): Promise<{
  wallet: WalletCustomerProfile;
}> {
  return fetchJson('/api/db/loyalty/wallet/join', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify({ vendorId: vendorIdOrSlug, vendorSlug: vendorIdOrSlug }),
  });
}

export function toggleFollowOutlet(vendorId: string): Promise<{
  wallet: WalletCustomerProfile;
  following: boolean;
}> {
  return fetchJson('/api/db/loyalty/wallet/follow', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify({ vendorId }),
  });
}

export function issueCounterQrToken(vendorId: string): Promise<{
  token: string;
  qrPayload: string;
  expiresAtIso: string;
  ttlSeconds: number;
}> {
  return fetchJson('/api/db/loyalty/wallet/qr-token', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify({ vendorId }),
  });
}

export function requestOutletStamp(args: {
  vendorId: string;
  branchId?: string;
  stampsRequested?: number;
  billAmountInr?: number;
  note?: string;
}): Promise<{ ok: boolean; request: StampApprovalRequest }> {
  return fetchJson('/api/db/loyalty/wallet/request-stamp', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify(args),
  });
}

export function playOutletGame(
  kind: 'scratch' | 'spin',
  vendorId: string
): Promise<{
  prize: {
    id: string;
    label: string;
    rewardType: 'discount' | 'free_item' | 'points' | 'better_luck';
    valueLabel: string;
  };
  prizeIndex: number;
  voucher: WalletVoucher | null;
  wallet: WalletCustomerProfile;
  nextEligibleAtIso: string;
}> {
  return fetchJson(`/api/db/loyalty/play/${kind}`, {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify({ vendorId }),
  });
}

export function buyWalletGiftCard(args: {
  vendorId: string;
  recipientPhone: string;
  recipientName: string;
  senderName?: string;
  message?: string;
  amountInr: number;
}): Promise<{ giftCard: DigitalGiftCard }> {
  return fetchJson('/api/db/loyalty/wallet/gift-cards/buy', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify(args),
  });
}

export function redeemPointsCatalogReward(args: {
  vendorId: string;
  rewardId: string;
}): Promise<{ ok: boolean; voucher: WalletVoucher; wallet: WalletCustomerProfile }> {
  return fetchJson('/api/db/loyalty/wallet/rewards/redeem', {
    method: 'POST',
    headers: walletHeaders(),
    body: JSON.stringify(args),
  });
}

export function submitDirectoryListingReport(args: {
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  reason: DirectoryReportReason;
  details: string;
  reporterContact?: string;
}): Promise<{ ok: boolean; report: DirectoryListingReport }> {
  return fetchJson('/api/db/loyalty/public/report-listing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
}

// Business Owner Hub APIs
export interface OwnerLoyaltyDashboardData {
  outlet: OutletLoyaltyConfig;
  plans: YearlyPlanDefinition[];
  addons: GrowthAddonDefinition[];
  customers: Array<{
    phone: string;
    name: string;
    language: WalletLanguageCode;
    stamps: number;
    points: number;
    visits: number;
    totalSpentInr: number;
    lastVisitAtIso?: string;
    joinedAtIso: string;
    inactiveDays: number;
    activeVouchers: number;
    marketingConsent: boolean;
    branchVisits: Record<string, number>;
    vipTierName?: string;
  }>;
  giftCards: DigitalGiftCard[];
  transactions: LoyaltyTransaction[];
  pendingStampRequests: StampApprovalRequest[];
  fraudAlerts: StaffFraudAlert[];
  invoices: GstTaxInvoice[];
  branchStats: Array<{
    branchId: string;
    branchName: string;
    locality: string;
    stampsAwarded: number;
    pointsAwarded: number;
    redemptions: number;
    uniqueDiners: number;
    totalScans: number;
  }>;
  dailyAnalytics: LoyaltyDailyMetric[];
  supportTickets: BusinessSupportTicket[];
  cohorts: {
    inactive30d: number;
    inactive60d: number;
    unusedRewards: number;
  };
}

export async function fetchOwnerLoyaltyDashboard(
  user: User,
  vendorId: string
): Promise<OwnerLoyaltyDashboardData> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}`, {
    headers: await authHeaders(user),
  });
}

export async function saveOwnerLoyaltyConfig(
  user: User,
  vendorId: string,
  config: Partial<OutletLoyaltyConfig>
): Promise<{ outlet: OutletLoyaltyConfig }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}`, {
    method: 'PUT',
    headers: await authHeaders(user),
    body: JSON.stringify(config),
  });
}

export async function addOutletStaffMember(
  user: User,
  vendorId: string,
  payload: { name: string; branchId: string; role: 'cashier' | 'manager'; pin: string }
): Promise<{ staff: OutletStaffMember[] }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/staff`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function removeOutletStaffMember(
  user: User,
  vendorId: string,
  staffId: string
): Promise<{ staff: OutletStaffMember[] }> {
  return fetchJson(
    `/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/staff/${encodeURIComponent(staffId)}`,
    {
      method: 'DELETE',
      headers: await authHeaders(user),
    }
  );
}

export async function scanCustomerCounterQr(
  user: User | null,
  vendorId: string,
  payload: {
    qrToken: string;
    branchId: string;
    staffId?: string;
    staffPin?: string;
    action: 'award_stamp' | 'award_points' | 'redeem_voucher';
    stampsCount?: number;
    billAmountInr?: number;
    voucherCode?: string;
  }
): Promise<{
  ok: boolean;
  transaction: LoyaltyTransaction;
  autoIssuedReward: WalletVoucher | null;
  fraudAlert: StaffFraudAlert | null;
}> {
  const headers: Record<string, string> =
    user && !payload.staffPin
      ? await authHeaders(user)
      : { 'Content-Type': 'application/json' };
  return fetchJson(`/api/db/loyalty/pos/${encodeURIComponent(vendorId)}/scan`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export async function resolveStampRequest(
  user: User | null,
  vendorId: string,
  requestId: string,
  payload: {
    decision: 'approve' | 'reject';
    stampsCount?: number;
    staffId?: string;
    staffPin?: string;
  }
): Promise<{
  ok: boolean;
  request: StampApprovalRequest;
  autoIssuedReward: WalletVoucher | null;
  fraudAlert: StaffFraudAlert | null;
}> {
  const headers: Record<string, string> =
    user && !payload.staffPin
      ? await authHeaders(user)
      : { 'Content-Type': 'application/json' };
  return fetchJson(
    `/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/stamp-requests/${encodeURIComponent(requestId)}/resolve`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    }
  );
}

export async function reversePosTransaction(
  user: User | null,
  vendorId: string,
  txId: string,
  payload: {
    reason: string;
    staffId?: string;
    staffPin?: string;
  }
): Promise<{
  ok: boolean;
  reversedTransaction: LoyaltyTransaction;
  reversalTransaction: LoyaltyTransaction;
}> {
  const headers: Record<string, string> =
    user && !payload.staffPin
      ? await authHeaders(user)
      : { 'Content-Type': 'application/json' };
  return fetchJson(
    `/api/db/loyalty/pos/${encodeURIComponent(vendorId)}/transactions/${encodeURIComponent(txId)}/reverse`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    }
  );
}

export async function createBusinessSupportTicket(
  user: User,
  vendorId: string,
  payload: {
    category: BusinessSupportTicket['category'];
    subject: string;
    message: string;
    priority?: 'normal' | 'high';
  }
): Promise<{ ok: boolean; ticket: BusinessSupportTicket }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/support-tickets`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function scanMenuWithAi(
  user: User,
  vendorId: string,
  payload: {
    imageBase64?: string;
    mimeType?: string;
    csvText?: string;
    outletName?: string;
  }
): Promise<{ ok: boolean; items: AiExtractedMenuItem[]; model: string }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/ai-menu-scan`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function issueOwnerGiftCard(
  user: User,
  vendorId: string,
  payload: { recipientPhone: string; recipientName: string; amountInr: number; message?: string }
): Promise<{ giftCard: DigitalGiftCard }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/gift-cards`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function redeemOwnerGiftCard(
  user: User,
  vendorId: string,
  code: string,
  payload: { amountInr: number; branchId: string; note?: string }
): Promise<{ giftCard: DigitalGiftCard }> {
  return fetchJson(
    `/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/gift-cards/${encodeURIComponent(code)}/redeem`,
    {
      method: 'POST',
      headers: await authHeaders(user),
      body: JSON.stringify(payload),
    }
  );
}

export async function importOutletCrmCsv(
  user: User,
  vendorId: string,
  payload: {
    marketingConsentConfirmed: boolean;
    rows: Array<{ phone: string; name?: string; stamps?: number; visits?: number }>;
  }
): Promise<{ ok: boolean; imported: number; skipped: number }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/crm/import`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function exportOutletCrmCsv(
  user: User,
  vendorId: string
): Promise<{ filename: string; csv: string; rowCount: number }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/crm/export`, {
    headers: await authHeaders(user),
  });
}

export async function connectOutletWhatsApp(
  user: User,
  vendorId: string,
  payload: {
    phoneNumberId: string;
    wabaId: string;
    displayPhone?: string;
    accessToken: string;
  }
): Promise<{ ok: boolean; whatsapp: OutletWhatsappPublicConfig }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/whatsapp/connect`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function syncOutletWhatsAppTemplates(
  user: User,
  vendorId: string
): Promise<{ templates: OutletWhatsappPublicConfig['templates']; syncedFromMeta: boolean }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/whatsapp/sync-templates`, {
    method: 'POST',
    headers: await authHeaders(user),
  });
}

export async function sendOutletWhatsAppCampaign(
  user: User,
  vendorId: string,
  payload: { templateName: string; cohort: string; offerParam: string }
): Promise<{ ok: boolean; targeted: number; delivered: number; failedOrSandbox: number }> {
  return fetchJson(`/api/db/loyalty/owner/${encodeURIComponent(vendorId)}/whatsapp/campaign`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function validatePromoCoupon(
  user: User,
  payload: { couponCode: string; planId: LoyaltyPlanId }
): Promise<{
  ok: boolean;
  coupon: {
    code: string;
    description: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
  };
  originalAmountInr: number;
  discountInr: number;
  finalAmountInr: number;
}> {
  return fetchJson('/api/db/loyalty/billing/validate-coupon', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function startLoyaltySubscriptionCheckout(
  user: User,
  vendorId: string,
  payload: {
    planId?: LoyaltyPlanId;
    addonId?: GrowthAddonDefinition['id'];
    couponCode?: string;
    vendorGstin?: string;
    vendorState?: string;
  }
): Promise<{
  mode: 'razorpay_live' | 'free_activated';
  keyId?: string;
  orderId?: string;
  amountInr?: number;
  discountInr?: number;
  couponCode?: string;
  description?: string;
  outlet?: OutletLoyaltyConfig;
  invoice?: GstTaxInvoice | null;
}> {
  return fetchJson(`/api/db/loyalty/billing/${encodeURIComponent(vendorId)}/checkout`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function verifyLoyaltyRazorpayPayment(
  user: User,
  vendorId: string,
  payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    planId?: LoyaltyPlanId;
    addonId?: GrowthAddonDefinition['id'];
    couponCode?: string;
    vendorGstin?: string;
    vendorState?: string;
  }
): Promise<{
  ok: boolean;
  outlet: OutletLoyaltyConfig;
  invoice: GstTaxInvoice | null;
  invoiceNotice?: string;
}> {
  return fetchJson(`/api/db/loyalty/billing/${encodeURIComponent(vendorId)}/verify`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

// Super Admin APIs
export interface AdminLoyaltyOverview {
  plans: YearlyPlanDefinition[];
  addons: GrowthAddonDefinition[];
  outlets: OutletLoyaltyConfig[];
  invoices: GstTaxInvoice[];
  renewalWatchlist: Array<{
    vendorId: string;
    vendorName: string;
    planId: LoyaltyPlanId;
    planExpiresAtIso: string;
    daysRemaining: number;
  }>;
  resellers: ResellerPartner[];
  promoCoupons: PlatformPromoCoupon[];
  supportTickets: BusinessSupportTicket[];
  directoryReports: DirectoryListingReport[];
  fraudAlerts: StaffFraudAlert[];
  webhookEvents: Array<{
    id: string;
    receivedAtIso: string;
    status?: string;
    recipientId?: string;
    messageId?: string;
  }>;
  metrics: {
    totalWalletDiners: number;
    totalGiftCards: number;
    totalGstRevenueInr: number;
    activeSpotlights: number;
    openSupportTickets?: number;
    openDirectoryReports?: number;
  };
}

export async function fetchAdminLoyaltyOverview(user: User): Promise<AdminLoyaltyOverview> {
  return fetchJson('/api/db/loyalty/admin/overview', {
    headers: await authHeaders(user),
  });
}

export async function adminToggleOutletSpotlight(
  user: User,
  vendorId: string,
  payload: { enabled: boolean; days?: number; vendorName?: string }
): Promise<{ ok: boolean; outlet: OutletLoyaltyConfig }> {
  return fetchJson(`/api/db/loyalty/admin/spotlight/${encodeURIComponent(vendorId)}`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateYearlyPricing(
  user: User,
  payload: {
    plans: Array<{ id: LoyaltyPlanId; priceInr: number; maxOutlets?: number; featuredSpotlightDaysPerYear?: number }>;
    addons: Array<{ id: GrowthAddonDefinition['id']; priceInr: number }>;
  }
): Promise<{ ok: boolean; plans: YearlyPlanDefinition[]; addons: GrowthAddonDefinition[] }> {
  return fetchJson('/api/db/loyalty/admin/pricing', {
    method: 'PUT',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminCreateResellerPartner(
  user: User,
  payload: {
    name: string;
    phone: string;
    email: string;
    cityTerritory: string;
    commissionPct: number;
    partnerCode?: string;
  }
): Promise<{ ok: boolean; reseller: ResellerPartner }> {
  return fetchJson('/api/db/loyalty/admin/resellers', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminLinkOutletToReseller(
  user: User,
  resellerId: string,
  vendorId: string
): Promise<{ ok: boolean; reseller: ResellerPartner }> {
  return fetchJson(`/api/db/loyalty/admin/resellers/${encodeURIComponent(resellerId)}/link-outlet`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({ vendorId }),
  });
}

export async function adminRecordResellerPayout(
  user: User,
  resellerId: string,
  payload: { amountInr: number; reference: string; note?: string }
): Promise<{ ok: boolean; reseller: ResellerPartner }> {
  return fetchJson(`/api/db/loyalty/admin/resellers/${encodeURIComponent(resellerId)}/payout`, {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminCreatePromoCoupon(
  user: User,
  payload: {
    code: string;
    description: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    maxUses?: number | null;
    expiresAtIso?: string;
    applicablePlanIds?: LoyaltyPlanId[];
  }
): Promise<{ ok: boolean; coupon: PlatformPromoCoupon }> {
  return fetchJson('/api/db/loyalty/admin/coupons', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminTogglePromoCoupon(
  user: User,
  couponId: string,
  active: boolean
): Promise<{ ok: boolean; coupon: PlatformPromoCoupon }> {
  return fetchJson(`/api/db/loyalty/admin/coupons/${encodeURIComponent(couponId)}`, {
    method: 'PATCH',
    headers: await authHeaders(user),
    body: JSON.stringify({ active }),
  });
}

export async function adminDeletePromoCoupon(
  user: User,
  couponId: string
): Promise<{ ok: boolean }> {
  return fetchJson(`/api/db/loyalty/admin/coupons/${encodeURIComponent(couponId)}`, {
    method: 'DELETE',
    headers: await authHeaders(user),
  });
}

export async function adminUpdateSupportTicket(
  user: User,
  ticketId: string,
  payload: { status?: BusinessSupportTicket['status']; adminReply?: string }
): Promise<{ ok: boolean; ticket: BusinessSupportTicket }> {
  return fetchJson(`/api/db/loyalty/admin/support-tickets/${encodeURIComponent(ticketId)}`, {
    method: 'PATCH',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateDirectoryReport(
  user: User,
  reportId: string,
  payload: { status?: DirectoryListingReport['status']; adminNote?: string }
): Promise<{ ok: boolean; report: DirectoryListingReport }> {
  return fetchJson(`/api/db/loyalty/admin/directory-reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
}
