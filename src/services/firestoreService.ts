import type { User } from 'firebase/auth';
import { getStoredUtmAttribution } from '../utils/utmAttribution';
import {
  AdminTransferRecord,
  BioTheme,
  BookingEnquiry,
  CloudVendorMetric,
  CustomBuilderMode,
  DEFAULT_SITE_SETTINGS,
  EventQuote,
  EventRequest,
  LaunchCountry,
  PlanTier,
  SiteSettings,
  ShopItemType,
  StoreClaim,
  Vendor,
  VendorBioLink,
  VendorOrderingConfig,
  VendorProduct,
  VendorReview,
  VendorShopVisibility,
  computeClaimId,
  normalizePasscode,
  normalizePhoneDigits,
} from '../data/vendors';
import { CustomMenuDish } from '../data/christmasMenu';
import type { BoxBuilderItem, CorporateBoxProduct } from '../data/boxAndBiteCatalog';
import { auth } from '../firebase';
import { normalizeWhatsAppNumber } from '../utils/vendorValidation';

type TopicName =
  | 'vendors'
  | 'bookings'
  | 'reviews'
  | 'eventRequests'
  | 'quotes'
  | 'metrics'
  | 'concierge'
  | 'siteSettings'
  | 'christmasDishes'
  | 'boxBiteCatalog';

const topicListeners = new Map<TopicName, Set<() => void>>();

function onTopic(topic: TopicName, fn: () => void): () => void {
  let set = topicListeners.get(topic);
  if (!set) {
    set = new Set();
    topicListeners.set(topic, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
  };
}

function emitTopics(...topics: TopicName[]) {
  for (const topic of topics) {
    const set = topicListeners.get(topic);
    if (!set) continue;
    for (const fn of set) {
      fn();
    }
  }
}

async function getAuthHeader(
  userOverride?: User | null,
  forceRefresh = false
): Promise<Record<string, string>> {
  const user = userOverride ?? auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken(forceRefresh);
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
    optionalAuth?: boolean;
    authUser?: User | null;
    forceRefreshToken?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireAuth || options.optionalAuth) {
    const authHdr = await getAuthHeader(options.authUser, Boolean(options.forceRefreshToken));
    Object.assign(headers, authHdr);
  }

  const response = await fetch(`/api/db${path}`, {
    method: options.method || 'GET',
    cache: 'no-store',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Request failed (${response.status})`;
    const apiErr = Object.assign(new Error(msg), {
      status: response.status,
      code: typeof parsed.code === 'string' ? parsed.code : undefined,
      existingVendorName:
        typeof parsed.existingVendorName === 'string' ? parsed.existingVendorName : undefined,
      existingVendorSlug:
        typeof parsed.existingVendorSlug === 'string' ? parsed.existingVendorSlug : undefined,
    });
    throw apiErr;
  }

  return parsed as T;
}

function createPollingSubscription<T>(
  topic: TopicName,
  fetcher: () => Promise<T>,
  onData: (value: T) => void,
  fallbackValue?: T
): () => void {
  let cancelled = false;
  let inFlight = false;
  let queuedReload = false;

  const load = async () => {
    if (cancelled) return;
    if (inFlight) {
      queuedReload = true;
      return;
    }
    inFlight = true;
    try {
      const result = await fetcher();
      if (!cancelled) {
        onData(result);
      }
    } catch (err) {
      if (!cancelled && fallbackValue !== undefined) {
        onData(fallbackValue);
      }
      console.warn(`[Supabase sync:${topic}]`, err instanceof Error ? err.message : err);
    } finally {
      inFlight = false;
      if (queuedReload && !cancelled) {
        queuedReload = false;
        void load();
      }
    }
  };

  void load();
  const offTopic = onTopic(topic, () => {
    void load();
  });

  return () => {
    cancelled = true;
    offTopic();
  };
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length >= 2 ? cleaned : `id-${Date.now()}`;
}

// ============================================================================
// AUTH CAPABILITY CHECK (/api/db/auth/me)
// ============================================================================

export interface AuthMeStatus {
  authenticated: boolean;
  isAdmin: boolean;
  uid?: string;
}

export async function fetchAuthMe(user?: User | null): Promise<AuthMeStatus> {
  const activeUser = user ?? auth.currentUser;
  if (!activeUser) {
    return { authenticated: false, isAdmin: false };
  }
  try {
    const res = await apiFetch<{ authenticated?: boolean; isAdmin?: boolean; uid?: string }>(
      '/auth/me',
      {
        requireAuth: true,
        authUser: activeUser,
      }
    );
    return {
      authenticated: Boolean(res.authenticated),
      isAdmin: Boolean(res.isAdmin),
      ...(typeof res.uid === 'string' ? { uid: res.uid } : {}),
    };
  } catch {
    return { authenticated: false, isAdmin: false };
  }
}

// ============================================================================
// VENDORS (/api/db/vendors)
// ============================================================================

export function subscribeActiveVendors(onData: (vendors: Vendor[]) => void): () => void {
  return createPollingSubscription(
    'vendors',
    async () => {
      const res = await apiFetch<{ vendors: Vendor[] }>('/vendors', { optionalAuth: true });
      return Array.isArray(res.vendors) ? res.vendors : [];
    },
    onData
  );
}

export function subscribeMyVendors(
  _uid: string,
  onData: (vendors: Vendor[]) => void
): () => void {
  return createPollingSubscription(
    'vendors',
    async () => {
      const res = await apiFetch<{ vendors: Vendor[] }>('/vendors/mine', { requireAuth: true });
      return Array.isArray(res.vendors) ? res.vendors : [];
    },
    onData
  );
}

export async function createVendorInCloud(
  vendor: Vendor,
  _ownerId: string,
  _isAdminUser = false,
  initialStatus: 'active' | 'pending_review' = 'active',
  extra?: {
    legalConsentAccepted?: boolean;
    leadTermsAccepted?: boolean;
    confirmDuplicatePhone?: boolean;
  }
): Promise<Vendor> {
  const resolvedUtm = vendor.utmAttribution ?? getStoredUtmAttribution() ?? undefined;
  const res = await apiFetch<{ vendor: Vendor }>('/vendors', {
    method: 'POST',
    requireAuth: true,
    body: {
      vendor: resolvedUtm ? { ...vendor, utmAttribution: resolvedUtm } : vendor,
      ...(resolvedUtm ? { utmAttribution: resolvedUtm } : {}),
      initialStatus,
      legalConsentAccepted: extra?.legalConsentAccepted === true,
      leadTermsAccepted: extra?.leadTermsAccepted === true,
      confirmDuplicatePhone: extra?.confirmDuplicatePhone === true,
    },
  });
  emitTopics('vendors');
  return res.vendor;
}

export async function submitPublicClaimLaterVendor(
  vendor: Vendor,
  extra?: {
    legalConsentAccepted?: boolean;
    leadTermsAccepted?: boolean;
    confirmDuplicatePhone?: boolean;
  }
): Promise<Vendor> {
  const resolvedUtm = vendor.utmAttribution ?? getStoredUtmAttribution() ?? undefined;
  const res = await apiFetch<{ vendor: Vendor; claimLater?: boolean }>('/vendors/public-signup', {
    method: 'POST',
    requireAuth: false,
    body: {
      vendor: resolvedUtm ? { ...vendor, utmAttribution: resolvedUtm } : vendor,
      ...(resolvedUtm ? { utmAttribution: resolvedUtm } : {}),
      legalConsentAccepted: extra?.legalConsentAccepted === true,
      leadTermsAccepted: extra?.leadTermsAccepted === true,
      confirmDuplicatePhone: extra?.confirmDuplicatePhone === true,
    },
  });
  emitTopics('vendors');
  return res.vendor;
}

export async function acceptMyVendorLeadTermsInCloud(): Promise<{
  ok: boolean;
  updatedCount: number;
  leadTermsAcceptedAt: string;
  leadTermsVersion: string;
  vendors: Vendor[];
}> {
  const res = await apiFetch<{
    ok: boolean;
    updatedCount: number;
    leadTermsAcceptedAt: string;
    leadTermsVersion: string;
    vendors: Vendor[];
  }>('/vendors/mine/accept-lead-terms', {
    method: 'POST',
    requireAuth: true,
    body: {},
  });
  emitTopics('vendors');
  return res;
}

export async function reportStoreInCloud(
  vendorId: string,
  payload: { reason: string; details: string; reporterContact?: string }
): Promise<{ ok: boolean; id: string }> {
  const authHdr = await getAuthHeader();
  const res = await fetch(`/api/db/vendors/${encodeURIComponent(sanitizeId(vendorId))}/report`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHdr,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }
  if (!res.ok) {
    throw new Error(
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : 'Could not submit store report right now.'
    );
  }
  return { ok: true, id: String(parsed.id || '') };
}

export async function updateVendorInCloud(
  vendorId: string,
  updates: Partial<{
    name: string;
    ownerName: string;
    ownerPhoto: string;
    category: string;
    extraCategories: string[];
    slug: string;
    tagline: string;
    description: string;
    promoBanner: string;
    christmasSpecial: boolean;
    christmasOffer: string;
    bioHandle: string;
    bioTheme: BioTheme;
    instagramHandle: string;
    googleMapsUrl: string;
    googleReviewUrl: string;
    customLinks: VendorBioLink[];
    whatsappNumber: string;
    planTier: PlanTier;
    monthlyAutoPay: boolean;
    startingPriceUsd: number;
    status: 'active' | 'pending_review' | 'paused';
    verified: boolean;
    seoTitle: string;
    seoDescription: string;
    seoKeywords: string;
    city: string;
    state: string;
    area: string;
    serviceAreas: string[];
    allStatesCoverage: boolean;
    serviceStates: string[];
    image: string;
    logo: string;
    gallery: string[];
    lat: number;
    lng: number;
    products: VendorProduct[];
    customBuilderEnabled: boolean;
    customBuilderMode: CustomBuilderMode;
    customBuilderMinQty: number;
    customBuilderPackagingUsd: number;
    orderingConfig: VendorOrderingConfig;
    shopVisibility: VendorShopVisibility;
  }>
): Promise<void> {
  await apiFetch(`/vendors/${encodeURIComponent(sanitizeId(vendorId))}`, {
    method: 'PATCH',
    requireAuth: true,
    body: updates,
  });
  emitTopics('vendors');
}

export async function adminUpdateProductShopStatus(
  vendorId: string,
  productId: string,
  payload: {
    showInShop?: boolean;
    itemType?: ShopItemType;
    adminHiddenFromShop?: boolean;
    adminHiddenReason?: string;
    adminFeaturedInShop?: boolean;
  }
): Promise<Vendor> {
  const res = await apiFetch<{ vendor: Vendor }>(
    `/vendors/admin/${encodeURIComponent(sanitizeId(vendorId))}/products/${encodeURIComponent(sanitizeId(productId))}/shop`,
    {
      method: 'PATCH',
      requireAuth: true,
      body: payload,
    }
  );
  emitTopics('vendors');
  return res.vendor;
}

export async function adminHideAllMenuItemsFromShop(): Promise<{
  ok: boolean;
  updatedVendorsCount: number;
  updatedItemsCount: number;
}> {
  const res = await apiFetch<{
    ok: boolean;
    updatedVendorsCount: number;
    updatedItemsCount: number;
  }>('/vendors/admin/shop/hide-all-menu-items', {
    method: 'POST',
    requireAuth: true,
    body: {},
  });
  emitTopics('vendors');
  return res;
}

export function refreshCloudVendors(): void {
  emitTopics('vendors');
}

export async function deleteVendorInCloud(vendorId: string): Promise<void> {
  await apiFetch(`/vendors/${encodeURIComponent(sanitizeId(vendorId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('vendors', 'concierge');
}

// ============================================================================
// USER PROFILES & SAVED SHORTLIST (/api/db/users)
// ============================================================================

export async function ensureUserProfile(
  user: User,
  fallbackSavedIds: string[]
): Promise<string[]> {
  const res = await apiFetch<{ savedVendorIds: string[] }>('/users/ensure', {
    method: 'POST',
    requireAuth: true,
    authUser: user,
    forceRefreshToken: true,
    body: {
      displayName: user.displayName || user.email?.split('@')[0] || 'Member',
      fallbackSavedIds,
    },
  });
  return Array.isArray(res.savedVendorIds) ? res.savedVendorIds : fallbackSavedIds;
}

export async function syncSavedVendorsToCloud(
  _uid: string,
  savedVendorIds: string[]
): Promise<void> {
  await apiFetch('/users/saved', {
    method: 'PUT',
    requireAuth: true,
    body: { savedVendorIds },
  });
}

// ============================================================================
// BOOKINGS & ENQUIRIES (/api/db/bookings)
// ============================================================================

export async function createBookingInCloud(
  booking: BookingEnquiry,
  _customerId: string,
  vendorOwnerId: string
): Promise<BookingEnquiry> {
  const res = await apiFetch<{ booking: BookingEnquiry }>('/bookings', {
    method: 'POST',
    requireAuth: true,
    body: { booking, vendorOwnerId },
  });
  emitTopics('bookings');
  return res.booking;
}

export function subscribeMyBookings(
  _uid: string,
  onData: (bookings: BookingEnquiry[]) => void
): () => void {
  return createPollingSubscription(
    'bookings',
    async () => {
      const res = await apiFetch<{ bookings: BookingEnquiry[] }>('/bookings/mine', {
        requireAuth: true,
      });
      return Array.isArray(res.bookings) ? res.bookings : [];
    },
    onData
  );
}

export function subscribeVendorLeads(
  _uid: string,
  onData: (bookings: BookingEnquiry[]) => void
): () => void {
  return createPollingSubscription(
    'bookings',
    async () => {
      const res = await apiFetch<{ bookings: BookingEnquiry[] }>('/bookings/leads', {
        requireAuth: true,
      });
      return Array.isArray(res.bookings) ? res.bookings : [];
    },
    onData
  );
}

export async function createDirectOrderInCloud(
  order: BookingEnquiry,
  vendorOwnerId?: string,
  meta?: {
    items?: Array<{ productId: string; variantLabel?: string; qty: number }>;
    fulfillment?: 'delivery' | 'pickup';
    timeSlot?: string;
    promoCode?: string;
    customerPhone?: string;
    whatsappOptIn?: boolean;
    whatsappMarketingOptIn?: boolean;
  }
): Promise<BookingEnquiry & { postOrderVendorWhatsapp?: string }> {
  const res = await apiFetch<{ booking: BookingEnquiry; vendorWhatsapp?: string }>('/orders/direct', {
    method: 'POST',
    requireAuth: false,
    body: { order: { ...order, vendorOwnerId, ...meta } },
  });
  emitTopics('bookings');
  return {
    ...res.booking,
    ...(res.vendorWhatsapp ? { postOrderVendorWhatsapp: res.vendorWhatsapp } : {}),
  };
}

export async function updateBookingStatusInCloud(
  bookingId: string,
  status:
    | 'New Order'
    | 'Accepted'
    | 'Preparing'
    | 'Out for Delivery'
    | 'Confirmed Enquiry'
    | 'Completed'
    | 'Cancelled'
): Promise<void> {
  await apiFetch(`/bookings/${encodeURIComponent(sanitizeId(bookingId))}`, {
    method: 'PATCH',
    requireAuth: true,
    body: { status },
  });
  emitTopics('bookings');
}

export async function fetchVendorDailyOrderCounts(
  vendorId: string
): Promise<Record<string, number>> {
  try {
    const res = await apiFetch<{ countsByDate?: Record<string, number> }>(
      `/vendors/${encodeURIComponent(sanitizeId(vendorId))}/order-counts`
    );
    return res.countsByDate && typeof res.countsByDate === 'object' ? res.countsByDate : {};
  } catch {
    return {};
  }
}

export async function generateProductCopyWithAi(payload: {
  productName: string;
  category?: string;
  vendorName?: string;
  city?: string;
  priceLabel?: string;
  existingNotes?: string;
  foodType?: string;
  dietaryTags?: string[];
  variants?: string[];
  imageDataUrl?: string;
}): Promise<{ description: string; instagramCaption: string }> {
  const authHdr = await getAuthHeader();
  const response = await fetch('/api/ai/product-copy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHdr,
    },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }
  if (!response.ok) {
    throw new Error(
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `AI Writer failed (${response.status})`
    );
  }
  return {
    description: typeof parsed.description === 'string' ? parsed.description : '',
    instagramCaption: typeof parsed.instagramCaption === 'string' ? parsed.instagramCaption : '',
  };
}

export async function generateStoreBioWithAi(payload: {
  vendorName: string;
  category?: string;
  extraCategories?: string[];
  area?: string;
  city?: string;
  serviceAreas?: string[];
  menuItems?: string[];
  dietaryTags?: string[];
  deliverySummary?: string;
  existingNotes?: string;
}): Promise<{ description: string; tagline: string }> {
  const authHdr = await getAuthHeader();
  const response = await fetch('/api/ai/product-copy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHdr,
    },
    body: JSON.stringify({
      ...payload,
      mode: 'store_bio',
    }),
  });
  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }
  if (!response.ok) {
    throw new Error(
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `AI Bio Writer failed (${response.status})`
    );
  }
  return {
    description: typeof parsed.description === 'string' ? parsed.description : '',
    tagline: typeof parsed.tagline === 'string' ? parsed.tagline : '',
  };
}

// ============================================================================
// CUSTOMER REVIEWS (/api/db/reviews)
// ============================================================================

export function subscribeVendorReviews(
  vendorId: string,
  onData: (reviews: VendorReview[]) => void
): () => void {
  const safeId = sanitizeId(vendorId);
  return createPollingSubscription(
    'reviews',
    async () => {
      const res = await apiFetch<{ reviews: VendorReview[] }>(
        `/reviews?vendorId=${encodeURIComponent(safeId)}`
      );
      return Array.isArray(res.reviews) ? res.reviews : [];
    },
    onData
  );
}

export async function createReviewInCloud(
  vendorId: string,
  user: User | null,
  input: {
    rating: number;
    eventType: string;
    comment: string;
    orderReference?: string;
    reviewToken?: string;
    authorName?: string;
    reviewerPhone?: string;
  }
): Promise<{ id: string; status: 'pending'; message?: string }> {
  const res = await apiFetch<{ id: string; status: 'pending'; message?: string }>('/reviews', {
    method: 'POST',
    requireAuth: !input.reviewToken,
    body: {
      vendorId: sanitizeId(vendorId),
      authorName:
        input.authorName?.trim() ||
        user?.displayName ||
        user?.email?.split('@')[0] ||
        'Verified Customer',
      eventType: input.eventType,
      rating: input.rating,
      comment: input.comment,
      ...(input.orderReference ? { orderReference: input.orderReference.trim() } : {}),
      ...(input.reviewToken ? { reviewToken: input.reviewToken.trim() } : {}),
      ...(input.reviewerPhone?.trim() ? { reviewerPhone: input.reviewerPhone.trim() } : {}),
    },
  });
  emitTopics('reviews');
  return res;
}

export async function createReviewInviteLinkInCloud(input: {
  vendorId: string;
  orderReference: string;
  customerName?: string;
}): Promise<{
  reviewUrl: string;
  orderReference: string;
  reviewToken: string;
  expiresAt: string;
  orderVerifiedInFindMyBites?: boolean;
  inviteSource?: 'booking' | 'lead' | 'vendor_unverified_order';
}> {
  return apiFetch<{
    reviewUrl: string;
    orderReference: string;
    reviewToken: string;
    expiresAt: string;
    orderVerifiedInFindMyBites?: boolean;
    inviteSource?: 'booking' | 'lead' | 'vendor_unverified_order';
  }>('/reviews/invite-link', {
    method: 'POST',
    requireAuth: true,
    body: {
      vendorId: sanitizeId(input.vendorId),
      orderReference: input.orderReference.trim(),
      ...(input.customerName?.trim() ? { customerName: input.customerName.trim() } : {}),
    },
  });
}

export async function moderateReviewInCloud(
  reviewId: string,
  input: { status: 'approved' | 'rejected'; reason?: string }
): Promise<{ vendorRating: number; vendorReviewCount: number }> {
  const res = await apiFetch<{ vendorRating: number; vendorReviewCount: number }>(
    `/reviews/${encodeURIComponent(sanitizeId(reviewId))}/moderate`,
    {
      method: 'PATCH',
      requireAuth: true,
      body: {
        status: input.status,
        ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
      },
    }
  );
  emitTopics('reviews');
  emitTopics('vendors');
  return res;
}

export async function replyToReviewInCloud(
  reviewId: string,
  reply: string
): Promise<{ vendorReply: string; vendorRepliedAt: string }> {
  const res = await apiFetch<{ vendorReply: string; vendorRepliedAt: string }>(
    `/reviews/${encodeURIComponent(sanitizeId(reviewId))}/reply`,
    {
      method: 'POST',
      requireAuth: true,
      body: { reply: reply.trim() },
    }
  );
  emitTopics('reviews');
  return res;
}

export async function deleteReviewInCloud(reviewId: string): Promise<void> {
  await apiFetch(`/reviews/${encodeURIComponent(sanitizeId(reviewId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('reviews');
  emitTopics('vendors');
}

// ============================================================================
// EVENT REQUESTS & VENDOR QUOTES (/api/db/event-requests)
// ============================================================================

export async function createEventRequestInCloud(
  user: User,
  input: {
    occasion: string;
    categories: string[];
    country: Exclude<LaunchCountry, 'All'>;
    state: string;
    city: string;
    eventDate: string;
    guests: number;
    budgetUsd: number;
    details: string;
  }
): Promise<string> {
  const res = await apiFetch<{ id: string }>('/event-requests', {
    method: 'POST',
    requireAuth: true,
    body: {
      ...input,
      customerName: user.displayName || user.email?.split('@')[0] || 'Event Host',
    },
  });
  emitTopics('eventRequests');
  return res.id;
}

export function subscribeOpenEventRequests(
  onData: (requests: EventRequest[]) => void
): () => void {
  return createPollingSubscription(
    'eventRequests',
    async () => {
      const res = await apiFetch<{ requests: EventRequest[] }>('/event-requests/open', {
        requireAuth: true,
      });
      return Array.isArray(res.requests) ? res.requests : [];
    },
    onData
  );
}

export function subscribeMyEventRequests(
  _uid: string,
  onData: (requests: EventRequest[]) => void
): () => void {
  return createPollingSubscription(
    'eventRequests',
    async () => {
      const res = await apiFetch<{ requests: EventRequest[] }>('/event-requests/mine', {
        requireAuth: true,
      });
      return Array.isArray(res.requests) ? res.requests : [];
    },
    onData
  );
}

export async function closeEventRequestInCloud(requestId: string): Promise<void> {
  await apiFetch(`/event-requests/${encodeURIComponent(sanitizeId(requestId))}`, {
    method: 'PATCH',
    requireAuth: true,
    body: { status: 'closed' },
  });
  emitTopics('eventRequests');
}

export async function submitEventQuoteInCloud(
  request: EventRequest,
  _vendorOwnerId: string,
  vendor: Vendor,
  priceUsd: number,
  message: string
): Promise<void> {
  await apiFetch(`/event-requests/${encodeURIComponent(sanitizeId(request.id))}/quotes`, {
    method: 'POST',
    requireAuth: true,
    body: { vendor, priceUsd, message },
  });
  emitTopics('quotes');
}

export function subscribeRequestQuotesForCustomer(
  requestId: string,
  _customerUid: string,
  onData: (quotes: EventQuote[]) => void
): () => void {
  const safeId = sanitizeId(requestId);
  return createPollingSubscription(
    'quotes',
    async () => {
      const res = await apiFetch<{ quotes: EventQuote[] }>(
        `/event-requests/${encodeURIComponent(safeId)}/quotes`,
        { requireAuth: true }
      );
      return Array.isArray(res.quotes) ? res.quotes : [];
    },
    onData
  );
}

// ============================================================================
// VENDOR METRICS (/api/db/metrics)
// ============================================================================

export async function incrementVendorMetricInCloud(
  vendorId: string,
  field: 'views' | 'whatsappClicks' | 'shares'
): Promise<void> {
  try {
    await apiFetch(`/metrics/${encodeURIComponent(sanitizeId(vendorId))}/increment`, {
      method: 'POST',
      body: { field },
    });
  } catch {
    // Non-blocking analytics increment
  }
}

export function subscribeVendorMetric(
  vendorId: string,
  onData: (metric: CloudVendorMetric) => void
): () => void {
  const safeId = sanitizeId(vendorId);
  return createPollingSubscription(
    'metrics',
    async () => {
      const res = await apiFetch<{ metric: CloudVendorMetric }>(
        `/metrics/${encodeURIComponent(safeId)}`
      );
      return res.metric || { vendorId: safeId, views: 0, whatsappClicks: 0, shares: 0 };
    },
    onData,
    { vendorId: safeId, views: 0, whatsappClicks: 0, shares: 0 }
  );
}

// ============================================================================
// ADMIN CONCIERGE STORE BUILDER & PASSCODE TRANSFER (/api/db/concierge)
// ============================================================================

export interface AdminCreateStoreTransferResult {
  vendor: Vendor;
  transfer: AdminTransferRecord;
}

export async function adminCreateStoreWithTransfer(
  vendor: Vendor,
  _adminUid: string,
  targetPhoneRaw: string,
  passcodeRaw: string,
  options?: { confirmGrantBusiness?: boolean; confirmDuplicatePhone?: boolean }
): Promise<AdminCreateStoreTransferResult> {
  const normalizedPhone = normalizeWhatsAppNumber(targetPhoneRaw, vendor.country || 'India');
  if (!normalizedPhone.ok) {
    throw new Error(
      normalizedPhone.error ||
        'Please enter a valid baker phone number with country code (at least 7 digits).'
    );
  }
  const targetPhone = normalizedPhone.digits;
  const cleanPasscode = normalizePasscode(passcodeRaw);
  if (cleanPasscode.length < 6) {
    throw new Error('Passcode must be at least 6 characters (letters/numbers).');
  }
  const claimId = await computeClaimId(targetPhone, cleanPasscode);
  const res = await apiFetch<AdminCreateStoreTransferResult>('/concierge/create-store', {
    method: 'POST',
    requireAuth: true,
    body: {
      vendor,
      targetPhone,
      passcode: cleanPasscode,
      claimId,
      confirmGrantBusiness: Boolean(options?.confirmGrantBusiness),
      confirmDuplicatePhone: Boolean(options?.confirmDuplicatePhone),
    },
  });
  emitTopics('vendors', 'concierge');
  return res;
}

export async function adminIssueTransferForExistingStore(
  vendor: Vendor,
  _adminUid: string,
  targetPhoneRaw: string,
  passcodeRaw: string,
  previousClaimId?: string,
  options?: { forceRegenerate?: boolean }
): Promise<AdminTransferRecord> {
  const normalizedPhone = normalizeWhatsAppNumber(targetPhoneRaw, vendor.country || 'India');
  if (!normalizedPhone.ok) {
    throw new Error(
      normalizedPhone.error ||
        'Please enter a valid baker phone number with country code (at least 7 digits).'
    );
  }
  const targetPhone = normalizedPhone.digits;
  const cleanPasscode = normalizePasscode(passcodeRaw);
  if (cleanPasscode.length < 6) {
    throw new Error('Passcode must be at least 6 characters.');
  }
  const claimId = await computeClaimId(targetPhone, cleanPasscode);
  const res = await apiFetch<{ transfer: AdminTransferRecord }>('/concierge/issue-transfer', {
    method: 'POST',
    requireAuth: true,
    body: {
      vendorId: vendor.id,
      vendorName: vendor.name,
      vendorSlug: vendor.slug,
      targetPhone,
      passcode: cleanPasscode,
      claimId,
      previousClaimId,
      forceRegenerate: Boolean(options?.forceRegenerate),
    },
  });
  emitTopics('vendors', 'concierge');
  return res.transfer;
}

export async function adminRevokeTransfer(vendorId: string, claimId: string): Promise<void> {
  await apiFetch('/concierge/revoke', {
    method: 'POST',
    requireAuth: true,
    body: { vendorId, claimId },
  });
  emitTopics('vendors', 'concierge');
}

export async function adminLogHandoverSent(
  vendorId: string,
  vendorName: string,
  channel: 'whatsapp' | 'copy'
): Promise<void> {
  await apiFetch('/concierge/log-send', {
    method: 'POST',
    requireAuth: true,
    body: { vendorId, vendorName, channel },
  });
}

export function subscribeAdminTransfers(
  onData: (records: AdminTransferRecord[]) => void
): () => void {
  return createPollingSubscription(
    'concierge',
    async () => {
      const res = await apiFetch<{ transfers: AdminTransferRecord[] }>('/concierge/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.transfers) ? res.transfers : [];
    },
    onData
  );
}

export function subscribeAdminStoreClaims(onData: (claims: StoreClaim[]) => void): () => void {
  return createPollingSubscription(
    'concierge',
    async () => {
      const res = await apiFetch<{ claims: StoreClaim[] }>('/concierge/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.claims) ? res.claims : [];
    },
    onData
  );
}

export async function lookupStoreClaim(
  phoneRaw: string,
  passcodeRaw: string,
  storeKey?: string
): Promise<{ claim: StoreClaim; claimId: string } | null> {
  const phone = normalizePhoneDigits(phoneRaw);
  const passcode = normalizePasscode(passcodeRaw);
  if (phone.length < 7 || passcode.length < 6) {
    return null;
  }
  const claimId = await computeClaimId(phone, passcode);
  const res = await apiFetch<{ claim: StoreClaim | null; claimId?: string }>(
    '/concierge/claim-lookup',
    {
      method: 'POST',
      body: { claimId, storeKey: storeKey || undefined },
    }
  );
  if (!res.claim) return null;
  return { claim: res.claim, claimId: res.claimId || claimId };
}

export async function lookupStoreClaimCandidates(
  candidates: Array<{ phone: string; passcode: string }>,
  storeKey?: string
): Promise<{ claim: StoreClaim; claimId: string; matchedPhone: string } | null> {
  const pairs: Array<{ claimId: string; phone: string }> = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const phone = normalizePhoneDigits(item.phone);
    const passcode = normalizePasscode(item.passcode);
    if (phone.length < 7 || passcode.length < 6) continue;
    const claimId = await computeClaimId(phone, passcode);
    if (!seen.has(claimId)) {
      seen.add(claimId);
      pairs.push({ claimId, phone });
    }
  }
  if (pairs.length === 0) return null;
  const res = await apiFetch<{ claim: StoreClaim | null; claimId?: string }>(
    '/concierge/claim-lookup',
    {
      method: 'POST',
      body: {
        claimIds: pairs.map((p) => p.claimId),
        storeKey: storeKey || undefined,
      },
    }
  );
  if (!res.claim) return null;
  const resolvedId = res.claimId || pairs[0].claimId;
  const matched = pairs.find((p) => p.claimId === resolvedId) || pairs[0];
  return { claim: res.claim, claimId: resolvedId, matchedPhone: matched.phone };
}

export async function redeemStoreClaim(
  claimId: string,
  vendorId: string,
  _bakerUid: string,
  authUser?: User | null,
  options?: { legalConsentAccepted?: boolean; termsVersion?: string }
): Promise<Vendor | undefined> {
  const res = await apiFetch<{ ok: boolean; vendor?: Vendor }>('/concierge/redeem', {
    method: 'POST',
    requireAuth: true,
    authUser,
    forceRefreshToken: true,
    body: {
      claimId,
      vendorId,
      legalConsentAccepted: options?.legalConsentAccepted === true,
      ...(options?.termsVersion ? { termsVersion: options.termsVersion } : {}),
    },
  });
  emitTopics('vendors', 'concierge');
  return res.vendor;
}

// ============================================================================
// SITE SETTINGS (/api/db/site-settings)
// ============================================================================

export function subscribeSiteSettings(onData: (settings: SiteSettings) => void): () => void {
  return createPollingSubscription(
    'siteSettings',
    async () => {
      const res = await apiFetch<{ settings: SiteSettings | null }>('/site-settings', {
        optionalAuth: true,
      });
      if (!res.settings) return DEFAULT_SITE_SETTINGS;
      return {
        ...DEFAULT_SITE_SETTINGS,
        ...res.settings,
      };
    },
    onData,
    DEFAULT_SITE_SETTINGS
  );
}

export async function saveSiteSettingsInCloud(
  settings: SiteSettings,
  _adminUid: string
): Promise<void> {
  await apiFetch('/site-settings', {
    method: 'PUT',
    requireAuth: true,
    body: settings,
  });
  emitTopics('siteSettings');
}

export interface PublicHomepageReview {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorCity: string;
  vendorArea: string;
  vendorCategory: string;
  author: string;
  eventType: string;
  rating: number;
  comment: string;
  date: string;
}

export async function fetchRecentPublicReviews(): Promise<PublicHomepageReview[]> {
  try {
    const res = await apiFetch<{ reviews: PublicHomepageReview[] }>('/reviews/recent');
    return Array.isArray(res.reviews) ? res.reviews : [];
  } catch {
    return [];
  }
}

// ============================================================================
// FULL ADMIN MODERATION & ANALYTICS SUBSCRIPTIONS
// ============================================================================

export interface AdminReviewRecord {
  id: string;
  vendorId: string;
  authorId: string;
  authorName: string;
  eventType: string;
  rating: number;
  comment: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  orderReference: string;
  verificationSource: string;
  orderVerifiedInFindMyBites?: boolean;
  inviteSource?: 'booking' | 'lead' | 'vendor_unverified_order' | '';
  reviewerPhone?: string;
  suspectedSelfReview?: boolean;
  moderationReason: string;
  moderatedBy: string;
  moderatedAt: string;
  vendorReply: string;
  vendorRepliedAt: string;
}

export function subscribeAllVendorsForAdmin(onData: (vendors: Vendor[]) => void): () => void {
  return createPollingSubscription(
    'vendors',
    async () => {
      const res = await apiFetch<{ vendors: Vendor[] }>('/vendors/admin', { requireAuth: true });
      return Array.isArray(res.vendors) ? res.vendors : [];
    },
    onData
  );
}

export function subscribeAllBookingsForAdmin(
  onData: (bookings: BookingEnquiry[]) => void
): () => void {
  return createPollingSubscription(
    'bookings',
    async () => {
      const res = await apiFetch<{ bookings: BookingEnquiry[] }>('/bookings/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.bookings) ? res.bookings : [];
    },
    onData
  );
}

export function subscribeAllReviewsForAdmin(
  onData: (reviews: AdminReviewRecord[]) => void
): () => void {
  return createPollingSubscription(
    'reviews',
    async () => {
      const res = await apiFetch<{ reviews: AdminReviewRecord[] }>('/reviews/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.reviews) ? res.reviews : [];
    },
    onData
  );
}

export function subscribeAllEventRequestsForAdmin(
  onData: (requests: EventRequest[]) => void
): () => void {
  return createPollingSubscription(
    'eventRequests',
    async () => {
      const res = await apiFetch<{ requests: EventRequest[] }>('/event-requests/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.requests) ? res.requests : [];
    },
    onData
  );
}

export function subscribeAllVendorMetricsForAdmin(
  onData: (metrics: CloudVendorMetric[]) => void
): () => void {
  return createPollingSubscription(
    'metrics',
    async () => {
      const res = await apiFetch<{ metrics: CloudVendorMetric[] }>('/metrics/admin', {
        requireAuth: true,
      });
      return Array.isArray(res.metrics) ? res.metrics : [];
    },
    onData,
    []
  );
}

export async function adminUpdateEventRequestStatus(
  requestId: string,
  status: 'open' | 'closed'
): Promise<void> {
  await apiFetch(`/event-requests/${encodeURIComponent(sanitizeId(requestId))}`, {
    method: 'PATCH',
    requireAuth: true,
    body: { status },
  });
  emitTopics('eventRequests');
}

export async function adminDeleteEventRequestInCloud(requestId: string): Promise<void> {
  await apiFetch(`/event-requests/${encodeURIComponent(sanitizeId(requestId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('eventRequests');
}

export async function adminDeleteBookingInCloud(bookingId: string): Promise<void> {
  await apiFetch(`/bookings/${encodeURIComponent(sanitizeId(bookingId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('bookings');
}

// ============================================================================
// CHRISTMAS LUNCH & DINNER CUSTOM MENU (HYDERABAD)
// ============================================================================

export function subscribeChristmasDishes(
  onData: (dishes: CustomMenuDish[]) => void
): () => void {
  return createPollingSubscription(
    'christmasDishes',
    async () => {
      const res = await apiFetch<{ dishes: CustomMenuDish[] }>('/christmas-dishes');
      return Array.isArray(res.dishes) ? res.dishes : [];
    },
    onData
  );
}

export async function adminSaveChristmasDish(
  dish: Omit<CustomMenuDish, 'id'> & { id?: string },
  _adminUid: string
): Promise<CustomMenuDish> {
  const dishId = dish.id
    ? sanitizeId(dish.id)
    : sanitizeId(`xmas-dish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const res = await apiFetch<{ dish: CustomMenuDish }>(
    `/christmas-dishes/${encodeURIComponent(dishId)}`,
    {
      method: 'PUT',
      requireAuth: true,
      body: dish,
    }
  );
  emitTopics('christmasDishes');
  return res.dish;
}

export async function adminDeleteChristmasDish(
  dish: CustomMenuDish,
  adminUid: string,
  isBuiltIn: boolean
): Promise<void> {
  const dishId = sanitizeId(dish.id);
  if (isBuiltIn) {
    await adminSaveChristmasDish({ ...dish, id: dishId, active: false }, adminUid);
  } else {
    await apiFetch(`/christmas-dishes/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
      requireAuth: true,
    });
    emitTopics('christmasDishes');
  }
}

export async function adminRestoreChristmasDish(dishId: string): Promise<void> {
  await apiFetch(`/christmas-dishes/${encodeURIComponent(sanitizeId(dishId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('christmasDishes');
}

// ============================================================================
// BOX & BITE SELF-OWNED CORPORATE GIFTING CATALOG (ADMIN-MANAGED)
// ============================================================================

export interface BoxBiteCloudCatalog {
  products: CorporateBoxProduct[];
  builderItems: BoxBuilderItem[];
}

export function subscribeBoxBiteCatalog(
  onData: (catalog: BoxBiteCloudCatalog) => void
): () => void {
  return createPollingSubscription(
    'boxBiteCatalog',
    async () => {
      const res = await apiFetch<{
        products?: CorporateBoxProduct[];
        builderItems?: BoxBuilderItem[];
      }>('/box-bite-catalog');
      return {
        products: Array.isArray(res.products) ? res.products : [],
        builderItems: Array.isArray(res.builderItems) ? res.builderItems : [],
      };
    },
    onData,
    { products: [], builderItems: [] }
  );
}

export async function adminSaveBoxBiteProduct(
  product: Omit<CorporateBoxProduct, 'id'> & { id?: string }
): Promise<CorporateBoxProduct> {
  const productId = product.id
    ? sanitizeId(product.id)
    : sanitizeId(`bb-prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const res = await apiFetch<{ product: CorporateBoxProduct }>(
    `/box-bite-products/${encodeURIComponent(productId)}`,
    {
      method: 'PUT',
      requireAuth: true,
      body: { ...product, id: productId },
    }
  );
  emitTopics('boxBiteCatalog');
  return res.product;
}

export async function adminDeleteBoxBiteProduct(
  product: CorporateBoxProduct,
  isBuiltIn: boolean
): Promise<void> {
  const productId = sanitizeId(product.id);
  if (isBuiltIn) {
    await adminSaveBoxBiteProduct({ ...product, id: productId, active: false });
  } else {
    await apiFetch(`/box-bite-products/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
      requireAuth: true,
    });
    emitTopics('boxBiteCatalog');
  }
}

export async function adminRestoreBoxBiteProduct(productId: string): Promise<void> {
  await apiFetch(`/box-bite-products/${encodeURIComponent(sanitizeId(productId))}`, {
    method: 'DELETE',
    requireAuth: true,
  });
  emitTopics('boxBiteCatalog');
}

export async function adminSaveBoxBiteBuilderItem(
  item: Omit<BoxBuilderItem, 'id'> & { id?: string }
): Promise<BoxBuilderItem> {
  const itemId = item.id
    ? sanitizeId(item.id)
    : sanitizeId(`bb-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const res = await apiFetch<{ item: BoxBuilderItem }>(
    `/box-bite-builder-items/${encodeURIComponent(itemId)}`,
    {
      method: 'PUT',
      requireAuth: true,
      body: { ...item, id: itemId },
    }
  );
  emitTopics('boxBiteCatalog');
  return res.item;
}

export async function adminDeleteBoxBiteBuilderItem(
  item: BoxBuilderItem,
  isBuiltIn: boolean
): Promise<void> {
  const itemId = sanitizeId(item.id);
  if (isBuiltIn) {
    await adminSaveBoxBiteBuilderItem({ ...item, id: itemId, active: false });
  } else {
    await apiFetch(`/box-bite-builder-items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      requireAuth: true,
    });
    emitTopics('boxBiteCatalog');
  }
}

// ============================================================================
// ADMIN ACTIVITY AUDIT LOG (/api/db/admin/audit-log)
// ============================================================================

export interface AdminAuditLogEntry {
  id: string;
  at: string;
  actorEmail: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel?: string;
  details?: string;
}

export interface AdminAuditLogPage {
  entries: AdminAuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export async function fetchAdminAuditLog(
  user?: User | null,
  options?: { page?: number; pageSize?: number }
): Promise<AdminAuditLogPage> {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(options?.pageSize ?? 20)));
  const res = await apiFetch<{
    entries?: AdminAuditLogEntry[];
    total?: number;
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
  }>(`/admin/audit-log?page=${page}&pageSize=${pageSize}`, {
    requireAuth: true,
    authUser: user,
  });
  const entries = Array.isArray(res.entries) ? res.entries : [];
  const total = typeof res.total === 'number' ? res.total : entries.length;
  return {
    entries,
    total,
    page: typeof res.page === 'number' ? res.page : page,
    pageSize: typeof res.pageSize === 'number' ? res.pageSize : pageSize,
    hasMore: typeof res.hasMore === 'boolean' ? res.hasMore : page * pageSize < total,
  };
}

// ============================================================================
// CAMPAIGN FUNNEL & UTM ANALYTICS (/api/db/analytics/events)
// ============================================================================

export interface CampaignAnalyticsEventRecord {
  id: string;
  event_name: string;
  path: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  props: Record<string, string | number | boolean>;
  created_at: string;
}

export interface CampaignAnalyticsSummary {
  storageMode: 'table' | 'site_settings_fallback';
  totalEvents: number;
  countsByEvent: Record<string, number>;
  countsBySource: Record<string, number>;
  countsByCampaign: Record<string, number>;
  recentEvents: CampaignAnalyticsEventRecord[];
}

export async function fetchCampaignAnalyticsInCloud(
  user?: User | null
): Promise<CampaignAnalyticsSummary> {
  const res = await apiFetch<{
    ok?: boolean;
    storageMode?: 'table' | 'site_settings_fallback';
    totalEvents?: number;
    countsByEvent?: Record<string, number>;
    countsBySource?: Record<string, number>;
    countsByCampaign?: Record<string, number>;
    recentEvents?: CampaignAnalyticsEventRecord[];
  }>('/analytics/events', {
    requireAuth: true,
    authUser: user,
  });
  return {
    storageMode: res.storageMode === 'table' ? 'table' : 'site_settings_fallback',
    totalEvents: typeof res.totalEvents === 'number' ? res.totalEvents : 0,
    countsByEvent: res.countsByEvent || {},
    countsBySource: res.countsBySource || {},
    countsByCampaign: res.countsByCampaign || {},
    recentEvents: Array.isArray(res.recentEvents) ? res.recentEvents : [],
  };
}

// ============================================================================
// ADMIN WHATSAPP CLOUD API SETTINGS (/api/db/admin/whatsapp-settings)
// Never returns or exposes token/secret values.
// ============================================================================

export type WhatsAppTriggerKey =
  | 'admin_new_listing'
  | 'admin_new_lead'
  | 'vendor_welcome'
  | 'vendor_new_order_or_lead'
  | 'vendor_lead_request'
  | 'vendor_lead_reminder'
  | 'customer_confirmation'
  | 'customer_lead_accepted'
  | 'review_invite';

export type ManualTemplateApprovalStatus =
  | 'not_submitted'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'paused';

export interface AdminWhatsAppTriggerConfig {
  enabled: boolean;
  templateName: string;
  languageCode: string;
  manualApprovalStatus: ManualTemplateApprovalStatus;
  lastMetaStatusEvent?: string;
  lastMetaStatusAtIso?: string;
}

export interface AdminWhatsAppWebhookEvent {
  id: string;
  receivedAtIso: string;
  kind:
    | 'message'
    | 'status'
    | 'template_update'
    | 'smb_echo'
    | 'history'
    | 'signature_rejected'
    | 'unknown';
  webhookField?: string;
  phoneNumberIdLast4?: string;
  status?: string;
  messageId?: string;
  templateName?: string;
  templateEvent?: string;
  fromLast4?: string;
  optOutAction?: 'opted_out' | 'opted_in';
  keywordMatched?:
    | 'vendor_signup'
    | 'vendor_ad_welcome'
    | 'customer_help'
    | 'marketing_optin_yes'
    | 'marketing_optin_no'
    | 'stop'
    | 'start'
    | 'none';
  replyResult?: string;
  replyHttpStatus?: number;
  replyErrorCode?: string;
  replyErrorMessage?: string;
}

export interface AdminWhatsAppSendAudit {
  id: string;
  sentAtIso: string;
  trigger?: WhatsAppTriggerKey | 'direct' | 'keyword_reply';
  templateName: string;
  toLast4: string;
  paramCount: number;
  ok: boolean;
  reason?: string;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  fbtraceId?: string;
  messageId?: string;
}

export type WhatsAppMarketingTemplateKey =
  | 'customer_cakes_offer'
  | 'customer_event_services';

export interface AdminWhatsAppMarketingTemplateConfig {
  templateName: WhatsAppMarketingTemplateKey;
  languageCode: string;
  manualApprovalStatus: ManualTemplateApprovalStatus;
  bodyText: string;
  lastMetaStatusEvent?: string;
  lastMetaStatusAtIso?: string;
}

export interface AdminWhatsAppSettingsData {
  config: {
    configured: boolean;
    sendingConfigured: boolean;
    webhookVerifyConfigured: boolean;
    webhookSignatureConfigured: boolean;
    checks: {
      accessToken: boolean;
      phoneNumberId: boolean;
      wabaId: boolean;
      webhookVerifyToken: boolean;
      appSecret: boolean;
    };
  };
  flowConfig?: {
    privateKeyConfigured: boolean;
    publicKeyConfigured?: boolean;
    appSecretConfigured: boolean;
    flowIdConfigured: boolean;
    ready: boolean;
    flowEndpointUrl: string;
    publicKeyMeta?: {
      phoneIdLast4: string;
      keyLength: number;
      pemValid: boolean;
      modulusBits: number | null;
      keyFingerprint: string | null;
      validationError: string | null;
    };
  };
  flowJson?: Record<string, unknown>;
  webhookUrl: string;
  adminAlertPhone: string;
  lastWebhookAtIso: string | null;
  lastWebhookKind?: string | null;
  lastWebhookField?: string | null;
  optOutCount: number;
  triggers: Record<WhatsAppTriggerKey, AdminWhatsAppTriggerConfig>;
  marketingTemplates?: Record<
    WhatsAppMarketingTemplateKey,
    AdminWhatsAppMarketingTemplateConfig
  >;
  recentWebhookEvents: AdminWhatsAppWebhookEvent[];
  recentSendAudit: AdminWhatsAppSendAudit[];
  updatedAtIso: string;
}

export interface AdminWhatsAppMarketingSegments {
  totalOptedInActive: number;
  totalSuppressedByStop: number;
  filteredCount: number;
  byArea: Array<{ area: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  recentMasked: Array<{
    phoneLast4: string;
    area: string;
    category: string;
    source: string;
    optedInAtIso: string;
  }>;
}

export interface AdminWhatsAppMarketingCampaignResult {
  ok: boolean;
  error?: string;
  matchedCount: number;
  sentCount: number;
  failedCount: number;
}

export async function fetchAdminWhatsAppSettings(
  user?: User | null
): Promise<AdminWhatsAppSettingsData> {
  return apiFetch<AdminWhatsAppSettingsData>('/admin/whatsapp-settings', {
    requireAuth: true,
    authUser: user,
  });
}

export async function saveAdminWhatsAppSettings(
  payload: {
    adminAlertPhone?: string;
    triggers?: Partial<
      Record<
        WhatsAppTriggerKey,
        {
          enabled?: boolean;
          templateName?: string;
          languageCode?: string;
          manualApprovalStatus?: ManualTemplateApprovalStatus;
        }
      >
    >;
    marketingTemplates?: Partial<
      Record<
        WhatsAppMarketingTemplateKey,
        {
          languageCode?: string;
          manualApprovalStatus?: ManualTemplateApprovalStatus;
        }
      >
    >;
  },
  user?: User | null
): Promise<AdminWhatsAppSettingsData> {
  return apiFetch<AdminWhatsAppSettingsData>('/admin/whatsapp-settings', {
    method: 'PUT',
    requireAuth: true,
    authUser: user,
    body: payload,
  });
}

export async function fetchAdminWhatsAppMarketingSegments(
  user?: User | null,
  filter?: { area?: string; category?: string }
): Promise<AdminWhatsAppMarketingSegments> {
  const params = new URLSearchParams();
  if (filter?.area && filter.area !== 'all') params.set('area', filter.area);
  if (filter?.category && filter.category !== 'all') params.set('category', filter.category);
  const qs = params.toString();
  return apiFetch<AdminWhatsAppMarketingSegments>(
    `/admin/whatsapp-marketing/segments${qs ? `?${qs}` : ''}`,
    {
      requireAuth: true,
      authUser: user,
    }
  );
}

export async function downloadAdminWhatsAppMarketingCsv(
  user?: User | null
): Promise<string> {
  const res = await apiFetch<{ csv: string; filename?: string }>(
    '/admin/whatsapp-marketing/export',
    {
      requireAuth: true,
      authUser: user,
    }
  );
  return res.csv || '';
}

export async function sendAdminWhatsAppMarketingCampaign(
  payload: {
    templateKey: WhatsAppMarketingTemplateKey;
    area?: string;
    category?: string;
    browseUrl?: string;
    confirmedRecipientCount: number;
  },
  user?: User | null
): Promise<AdminWhatsAppMarketingCampaignResult> {
  return apiFetch<AdminWhatsAppMarketingCampaignResult>('/admin/whatsapp-marketing/send', {
    method: 'POST',
    requireAuth: true,
    authUser: user,
    body: payload,
  });
}

export interface WhatsAppMetaErrorDetail {
  message?: string;
  type?: string;
  code?: number | string;
  error_subcode?: number | string;
  details?: string;
  fbtrace_id?: string;
}

export interface SignWhatsAppFlowKeyResult {
  ok: boolean;
  signatureStatus?: string;
  error?: string;
  metaError?: WhatsAppMetaErrorDetail;
  diagnostics?: {
    phoneIdLast4: string;
    keyLength: number;
    pemValid: boolean;
    modulusBits: number | null;
    keyFingerprint: string | null;
    graphVersion: string;
    contentType: string;
    fieldName: string;
  };
}

export async function signWhatsAppFlowPublicKeyInCloud(
  user?: User | null
): Promise<SignWhatsAppFlowKeyResult> {
  const headers = await getAuthHeader(user);
  const response = await fetch('/api/db/admin/whatsapp-flow/sign-public-key', {
    method: 'POST',
    cache: 'no-store',
    headers,
  });
  const text = await response.text();
  let parsed: Partial<SignWhatsAppFlowKeyResult> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Partial<SignWhatsAppFlowKeyResult>;
    } catch {
      parsed = { error: text };
    }
  }
  return {
    ok: response.ok && parsed.ok === true,
    ...(parsed.signatureStatus ? { signatureStatus: parsed.signatureStatus } : {}),
    ...(parsed.error
      ? { error: parsed.error }
      : !response.ok
        ? { error: `Request failed (HTTP ${response.status})` }
        : {}),
    ...(parsed.metaError ? { metaError: parsed.metaError } : {}),
    ...(parsed.diagnostics ? { diagnostics: parsed.diagnostics } : {}),
  };
}

export interface WabaSubscribedAppItem {
  id: string;
  name: string;
}

export interface WabaPhoneWebhookConfigResult {
  checked: boolean;
  hasAlternateCallbackOverride: boolean;
  phoneNumberOverridePresent: boolean;
  wabaOverridePresent: boolean;
  applicationCallbackPresent: boolean;
  phoneNumberOverrideUrl?: string;
  wabaOverrideUrl?: string;
  applicationCallbackUrl?: string;
  metaError?: WhatsAppMetaErrorDetail;
}

export interface WabaSubscriptionResult {
  ok: boolean;
  mode?: 'check' | 'subscribe';
  targetAppIdSuffix?: string;
  targetAppSubscribed?: boolean;
  alreadySubscribed?: boolean;
  postPerformed?: boolean;
  subscribedApps?: WabaSubscribedAppItem[];
  webhookConfiguration?: WabaPhoneWebhookConfigResult;
  error?: string;
  metaError?: WhatsAppMetaErrorDetail;
  diagnostics?: {
    graphVersion: string;
    wabaIdLast4: string;
    phoneIdLast4: string;
  };
}

async function callWabaSubscriptionEndpoint(
  method: 'GET' | 'POST',
  user?: User | null
): Promise<WabaSubscriptionResult> {
  const headers = await getAuthHeader(user);
  const response = await fetch('/api/db/admin/whatsapp/waba-subscription', {
    method,
    cache: 'no-store',
    headers,
  });
  const text = await response.text();
  let parsed: Partial<WabaSubscriptionResult> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Partial<WabaSubscriptionResult>;
    } catch {
      parsed = { error: text };
    }
  }
  return {
    ok: response.ok && parsed.ok === true,
    ...(parsed.mode ? { mode: parsed.mode } : {}),
    ...(parsed.targetAppIdSuffix ? { targetAppIdSuffix: parsed.targetAppIdSuffix } : {}),
    ...(typeof parsed.targetAppSubscribed === 'boolean'
      ? { targetAppSubscribed: parsed.targetAppSubscribed }
      : {}),
    ...(typeof parsed.alreadySubscribed === 'boolean'
      ? { alreadySubscribed: parsed.alreadySubscribed }
      : {}),
    ...(typeof parsed.postPerformed === 'boolean' ? { postPerformed: parsed.postPerformed } : {}),
    ...(Array.isArray(parsed.subscribedApps) ? { subscribedApps: parsed.subscribedApps } : {}),
    ...(parsed.webhookConfiguration
      ? { webhookConfiguration: parsed.webhookConfiguration }
      : {}),
    ...(parsed.error
      ? { error: parsed.error }
      : !response.ok
        ? { error: `Request failed (HTTP ${response.status})` }
        : {}),
    ...(parsed.metaError ? { metaError: parsed.metaError } : {}),
    ...(parsed.diagnostics ? { diagnostics: parsed.diagnostics } : {}),
  };
}

export async function checkWabaAppSubscriptionInCloud(
  user?: User | null
): Promise<WabaSubscriptionResult> {
  return callWabaSubscriptionEndpoint('GET', user);
}

export async function subscribeWabaToAppInCloud(
  user?: User | null
): Promise<WabaSubscriptionResult> {
  return callWabaSubscriptionEndpoint('POST', user);
}

export async function rotateExposedClaimTokensInCloud(
  user?: User | null
): Promise<{ ok: boolean; clearedVendors: number; revokedClaims: number }> {
  return apiFetch<{ ok: boolean; clearedVendors: number; revokedClaims: number }>(
    '/admin/security/rotate-claim-tokens',
    {
      method: 'POST',
      requireAuth: true,
      authUser: user,
    }
  );
}

export async function resolvePhoneLoginAlias(
  phone: string
): Promise<{ ok: boolean; version: number; authEmail: string }> {
  return apiFetch<{ ok: boolean; version: number; authEmail: string }>(
    '/auth/phone-login-alias',
    {
      method: 'POST',
      body: { phone },
    }
  );
}

export interface VendorPasswordResetOtpRequestResult {
  ok: boolean;
  deliveryMode: 'whatsapp_otp' | 'whatsapp_support_code';
  maskedPhone: string;
  expiresInSeconds: number;
  storeCount: number;
}

export async function requestVendorPasswordResetOtp(
  phone: string
): Promise<VendorPasswordResetOtpRequestResult> {
  return apiFetch<VendorPasswordResetOtpRequestResult>('/auth/password-reset/request-otp', {
    method: 'POST',
    body: { phone },
  });
}

export interface VendorPasswordResetOtpVerifyResult {
  ok: boolean;
  resetToken: string;
  nextAuthEmail: string;
  maskedPhone: string;
}

export async function verifyVendorPasswordResetOtp(
  phone: string,
  otp: string
): Promise<VendorPasswordResetOtpVerifyResult> {
  return apiFetch<VendorPasswordResetOtpVerifyResult>('/auth/password-reset/verify-otp', {
    method: 'POST',
    body: { phone, otp },
  });
}

export async function completeVendorPasswordReset(
  resetToken: string,
  authUser: User
): Promise<{ ok: boolean; transferredCount: number; vendorNames: string[] }> {
  return apiFetch<{ ok: boolean; transferredCount: number; vendorNames: string[] }>(
    '/auth/password-reset/complete',
    {
      method: 'POST',
      requireAuth: true,
      authUser,
      body: { resetToken },
    }
  );
}

export interface AdminGeneratedResetOtpResult {
  ok: boolean;
  otp: string;
  phone12: string;
  maskedPhone: string;
  expiresInMinutes: number;
  autoSentViaCloudApi: boolean;
  whatsappMessage: string;
}

export async function adminGenerateVendorResetOtp(
  phone: string,
  vendorName?: string,
  user?: User | null
): Promise<AdminGeneratedResetOtpResult> {
  return apiFetch<AdminGeneratedResetOtpResult>('/admin/password-reset/generate-otp', {
    method: 'POST',
    requireAuth: true,
    authUser: user,
    body: { phone, vendorName },
  });
}

