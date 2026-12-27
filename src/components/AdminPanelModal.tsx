import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  BadgeCheck,
  Briefcase,
  Cake,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Globe2,
  KeyRound,
  Loader2,
  Clock,
  MessageCircle,
  MessageSquareWarning,
  Navigation,
  Package,
  PartyPopper,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  AdminTransferRecord,
  BookingEnquiry,
  CATEGORY_CARDS,
  COUNTRY_DEFAULT_CURRENCY,
  COUNTRY_REGION_LABEL,
  CURRENCIES,
  CUSTOM_BUILDER_MODES,
  CloudVendorMetric,
  CurrencyCode,
  CustomBuilderMode,
  EventRequest,
  FOOD_CATEGORIES,
  IMG_CAKE,
  LAUNCH_COUNTRIES,
  LaunchCountry,
  PARTY_CATEGORIES,
  PASSCODE_LOCK_DAYS,
  PlanTier,
  STARTING_PRICE_UNIT_OPTIONS,
  STATES_BY_COUNTRY,
  SiteSettings,
  StoreClaim,
  Vendor,
  VendorProduct,
  formatDisplayPasscode,
  generateTransferPasscode,
  getCustomBuilderModeConfig,
  getVendorBioHandle,
  isBuilderSuggestedCategory,
  localToUsd,
  normalizePasscode,
  normalizePhoneDigits,
  suggestBuilderModeForCategory,
  suggestStartingPriceUnitForCategory,
} from '../data/vendors';
import {
  AdminReviewRecord,
  adminCreateStoreWithTransfer,
  adminIssueTransferForExistingStore,
  adminLogHandoverSent,
  adminRevokeTransfer,
} from '../services/firestoreService';
import {
  compressImageFile,
  extractGoogleMapsUrl,
  resolveCoordsFromMapsLink,
} from '../utils/imageUpload';
import { maskPhone, maskSecretCode } from '../utils/adminSafety';
import {
  FREE_PLAN_MAX_PRODUCTS,
  HYDERABAD_LOCALITIES,
  hasDisallowedText,
  normalizeWhatsAppNumber,
  sanitizePlainText,
} from '../utils/vendorValidation';
import { StateCoveragePicker } from './StateCoveragePicker';
import {
  AdminApprovalsTab,
  AdminCampaignsTab,
  AdminModerationTab,
  AdminOverviewTab,
  AdminSeoManagerTab,
} from './AdminCommandTabs';
import { AdminChristmasMenuTab } from './AdminChristmasMenuTab';
import { AdminBoxBiteTab } from './AdminBoxBiteTab';
import { CustomMenuDish, mergeChristmasDishes } from '../data/christmasMenu';
import {
  BoxBuilderItem,
  CorporateBoxProduct,
  mergeBoxBiteProducts,
} from '../data/boxAndBiteCatalog';
import { AdminLeadsTab } from './AdminLeadsTab';
import { AdminShopTab } from './AdminShopTab';
import { AdminLoyaltyConsoleTab } from './loyalty/AdminLoyaltyConsoleTab';
import { AdminDataCompletenessTab } from './AdminDataCompletenessTab';
import { computeVendorCompleteness } from '../utils/vendorCatalogRules';

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  adminUser: User;
  cloudVendors: Vendor[];
  allCatalogVendors: Vendor[];
  cloudChristmasDishes: CustomMenuDish[];
  cloudBoxBiteProducts: CorporateBoxProduct[];
  cloudBoxBiteBuilderItems: BoxBuilderItem[];
  transfers: AdminTransferRecord[];
  claims: StoreClaim[];
  bookings: BookingEnquiry[];
  reviews: AdminReviewRecord[];
  eventRequests: EventRequest[];
  vendorMetrics: CloudVendorMetric[];
  siteSettings: SiteSettings;
  currency: CurrencyCode;
  onEditVendor: (vendor: Vendor) => void;
  onPreviewVendor: (vendor: Vendor) => void;
  onPreviewBoxAndBite: () => void;
  onNavigateSeoPath: (path: string) => void;
  onToast: (message: string) => void;
  initialTab?: AdminTab;
  pendingLeadCount?: number;
  leadSoundEnabled?: boolean;
  onToggleLeadSound?: (enabled: boolean) => void;
  onPendingLeadCountChange?: (count: number) => void;
  loyaltyEnabled?: boolean;
}

export type AdminTab =
  | 'overview'
  | 'loyalty'
  | 'leads'
  | 'shop'
  | 'approvals'
  | 'completeness'
  | 'christmas-menu'
  | 'box-and-bite'
  | 'create'
  | 'transfers'
  | 'seo'
  | 'moderation'
  | 'outreach'
  | 'campaigns';

const COUNTRY_PHONE_CODES: Record<Exclude<LaunchCountry, 'All'>, string> = {
  India: '91',
  'Dubai / UAE': '971',
  'Sri Lanka': '94',
  Pakistan: '92',
  Bangladesh: '880',
  Nepal: '977',
};

const FOOD_DEFAULT_TAGLINE = '';
const FOOD_DEFAULT_DESCRIPTION = '';
const PARTY_DEFAULT_TAGLINE = '';
const PARTY_DEFAULT_DESCRIPTION = '';

function getSiteOrigin(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (
      host.includes('findmybites.com') ||
      host.endsWith('.run.app') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return 'https://www.findmybites.com';
    }
    return window.location.origin;
  }
  return 'https://www.findmybites.com';
}

function buildHandoverWhatsAppMessage(
  vendorName: string,
  vendorSlug: string,
  bioHandle: string,
  targetPhone: string,
  passcode: string
): string {
  const origin = getSiteOrigin();
  const storeUrl = `${origin}/v/${vendorSlug}`;
  const bioUrl = `${origin}/fmb/${bioHandle}`;
  const claimUrl = `${origin}/claim/${vendorSlug}`;
  const displayCode = formatDisplayPasscode(passcode);
  return [
    `Hi ${vendorName}! 👋`,
    ``,
    `Your FREE online store on FindMyBites is ready! (మీ FindMyBites ఫ్రీ స్టోర్ సిద్ధంగా ఉంది / आपका फ्री स्टोर तैयार है)`,
    ``,
    `Store preview: ${storeUrl}`,
    `Instagram bio link: ${bioUrl}`,
    ``,
    `How to take ownership (takes 30 seconds):`,
    `1️⃣ Open your claim link: ${claimUrl}`,
    `2️⃣ Enter WhatsApp: +${targetPhone}`,
    `3️⃣ Enter Secret Code: ${displayCode}`,
    `4️⃣ Sign in with Google OR set a 6-letter password to edit photos, menu & prices anytime. Includes your free storefront & free QR poster.`,
    ``,
    `⏳ This code is valid for 14 days.`,
    `❓ Code not working or need help? Just reply to this WhatsApp message and we will send a fresh code.`,
  ].join('\n');
}

function getClaimExpiryInfo(
  expiresAtIso?: string,
  fallbackLabel?: string
): {
  expired: boolean;
  daysLeft: number;
  dateLabel: string;
} {
  const expiresMs = expiresAtIso ? Date.parse(expiresAtIso) : NaN;
  if (!Number.isFinite(expiresMs)) {
    return { expired: false, daysLeft: 0, dateLabel: fallbackLabel || '' };
  }
  const dateLabel = new Date(expiresMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const remainingMs = expiresMs - Date.now();
  if (remainingMs <= 0) {
    return { expired: true, daysLeft: 0, dateLabel };
  }
  return {
    expired: false,
    daysLeft: Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
    dateLabel,
  };
}

function getPasscodeLockInfo(t: AdminTransferRecord): {
  locked: boolean;
  daysLeft: number;
  unlockDateLabel: string;
} {
  const lockMs = PASSCODE_LOCK_DAYS * 24 * 60 * 60 * 1000;
  let unlockMs = NaN;
  if (t.lockedUntilIso) {
    unlockMs = Date.parse(t.lockedUntilIso);
  } else {
    const baseStr = t.issuedAtIso || t.updatedAt || t.createdAt;
    const baseMs = baseStr ? Date.parse(baseStr) : NaN;
    if (Number.isFinite(baseMs)) {
      unlockMs = baseMs + lockMs;
    }
  }
  if (!Number.isFinite(unlockMs)) {
    return { locked: false, daysLeft: 0, unlockDateLabel: '' };
  }
  const remainingMs = unlockMs - Date.now();
  const unlockDateLabel = new Date(unlockMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (remainingMs <= 0) {
    return { locked: false, daysLeft: 0, unlockDateLabel };
  }
  return {
    locked: true,
    daysLeft: Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
    unlockDateLabel,
  };
}

export function AdminPanelModal({
  open,
  onClose,
  adminUser,
  cloudVendors,
  allCatalogVendors,
  cloudChristmasDishes,
  cloudBoxBiteProducts,
  cloudBoxBiteBuilderItems,
  transfers,
  claims,
  bookings,
  reviews,
  eventRequests,
  vendorMetrics,
  siteSettings,
  currency,
  onEditVendor,
  onPreviewVendor,
  onPreviewBoxAndBite,
  onNavigateSeoPath,
  onToast,
  initialTab,
  pendingLeadCount = 0,
  leadSoundEnabled = false,
  onToggleLeadSound,
  onPendingLeadCountChange,
  loyaltyEnabled = false,
}: AdminPanelModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialTab && (initialTab !== 'loyalty' || loyaltyEnabled) ? initialTab : 'overview'
  );
  useEffect(() => {
    if (open && initialTab) {
      setActiveTab(initialTab === 'loyalty' && !loyaltyEnabled ? 'overview' : initialTab);
    }
  }, [open, initialTab, loyaltyEnabled]);
  useEffect(() => {
    if (!loyaltyEnabled && activeTab === 'loyalty') {
      setActiveTab('overview');
    }
  }, [loyaltyEnabled, activeTab]);
  const activeChristmasDishCount = useMemo(
    () => mergeChristmasDishes(cloudChristmasDishes).activeDishes.length,
    [cloudChristmasDishes]
  );
  const activeBoxBiteProductCount = useMemo(
    () => mergeBoxBiteProducts(cloudBoxBiteProducts).activeProducts.length,
    [cloudBoxBiteProducts]
  );
  const incompleteVendorCount = useMemo(
    () =>
      allCatalogVendors.filter(
        (v) =>
          !v.isDemo &&
          v.status !== 'paused' &&
          v.status !== 'pending_review' &&
          computeVendorCompleteness(v).percent < 100
      ).length,
    [allCatalogVendors]
  );

  // --- Outreach Tab State ---
  const [outreachVendorId, setOutreachVendorId] = useState('');
  const [outreachName, setOutreachName] = useState('');
  const [outreachSpecialty, setOutreachSpecialty] = useState('');
  const [outreachViews, setOutreachViews] = useState('');
  const [outreachClicks, setOutreachClicks] = useState('');
  const [copiedOutreachId, setCopiedOutreachId] = useState<string | null>(null);

  const outreachVendorOptions = useMemo(() => {
    const byId = new Map<string, Vendor>();
    for (const v of cloudVendors) {
      if (!v.isDemo) byId.set(v.id, v);
    }
    for (const v of allCatalogVendors) {
      if (!v.isDemo && !byId.has(v.id)) byId.set(v.id, v);
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [cloudVendors, allCatalogVendors]);

  const metricsByVendorId = useMemo(() => {
    const map = new Map<string, CloudVendorMetric>();
    for (const m of vendorMetrics) {
      map.set(m.vendorId, m);
    }
    return map;
  }, [vendorMetrics]);

  const handleSelectOutreachVendor = (vendorId: string) => {
    setOutreachVendorId(vendorId);
    if (!vendorId) return;
    const selected = outreachVendorOptions.find((v) => v.id === vendorId);
    if (!selected) return;
    setOutreachName(selected.name);
    setOutreachSpecialty(selected.category || selected.tagline || '');
    const metric = metricsByVendorId.get(selected.id);
    setOutreachViews(String(metric?.views ?? 0));
    setOutreachClicks(String(metric?.whatsappClicks ?? 0));
  };

  const outreachNameVal = outreachName.trim() || '{Name}';
  const outreachSpecialtyVal = outreachSpecialty.trim() || '{Specialty}';
  const outreachViewsVal = outreachViews.trim() || '{Views}';
  const outreachClicksVal = outreachClicks.trim() || '{Clicks}';

  const commissionPolicy =
    (siteSettings.commissionPolicyText || '').trim() ||
    'No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.';

  const outreachTemplates = [
    {
      id: 'first-dm',
      badge: 'Template 1',
      title: 'First DM',
      subtitle: 'Cold outreach to invite a home baker or local vendor onto a free FindMyBites storefront.',
      body: `Hi ${outreachNameVal}! 👋 Loved your ${outreachSpecialtyVal}. I'm Josh from FindMyBites, a Hyderabad marketplace where people discover home bakers and local vendors. ${commissionPolicy} I'd like to set up a free storefront for you: your own page, a free QR poster for your packaging, and a menu link you can share anywhere. Takes me 10 minutes and I do it for you. Want me to set it up? www.findmybites.com`,
    },
    {
      id: 'follow-up',
      badge: 'Template 2',
      title: 'Follow-up',
      subtitle: 'Gentle nudge after preparing a preview of their storefront page.',
      body: `Hi ${outreachNameVal}, just checking in! I've already put together a preview of your FindMyBites page. Happy to send it over if you'd like a look. No pressure at all. 🙏`,
    },
    {
      id: 'paid-pitch',
      badge: 'Template 3',
      title: 'Business Plan pitch (Home Bakers / Caterers / Events)',
      subtitle: 'Upgrade existing vendors to the Business Plan (₹199/mo Founding · ₹299/mo regular · 30-day free trial) using live views & WhatsApp clicks.',
      body: `Hi ${outreachNameVal}! Quick update: in the last 2 weeks your FindMyBites page had ${outreachViewsVal} views and ${outreachClicksVal} WhatsApp clicks. 🎉 We're opening the Business Plan with custom menu builders, order board, promo codes, and priority ranking in your area. Founding price: ₹199/month (regular ₹299/month or ₹2,990/year) for as long as your subscription stays active (first 50 paid stores shared across Business & Cafe plans). 30-day free trial: ₹0 charged today, cancel anytime before Day 30 (UPI AutoPay or card authorisation required). ${commissionPolicy} Want me to switch it on for you?`,
    },
    {
      id: 'cafe-shop-pitch',
      badge: 'Template 4',
      title: 'Cafe & Shop Plan pitch (Walk-In Shops + Stamp Cards)',
      subtitle: 'Pitch physical cafes, bakeries & restaurants on the Cafe & Shop Plan (₹249/mo Founding · ₹399/mo regular · Digital Stamp Cards).',
      body: `Hi ${outreachNameVal}! 👋 For walk-in cafes, bakeries & shops, our Cafe & Shop Plan includes everything in Business Plan plus Digital Stamp Cards & a printable Counter QR Standee (no customer app needed). Founding price: ₹249/month (regular ₹399/month or ₹3,990/year) for as long as your subscription stays active (first 50 paid stores shared across Business & Cafe plans). 30-day free trial: ₹0 charged today, cancel anytime before Day 30 (UPI AutoPay or card authorisation required). ${commissionPolicy} Want a quick look?`,
    },
  ] as const;

  const handleCopyOutreachTemplate = (id: string, title: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedOutreachId(id);
    onToast(`Copied "${title}" message to clipboard.`);
    window.setTimeout(() => {
      setCopiedOutreachId((prev) => (prev === id ? null : prev));
    }, 2000);
  };

  // --- Create & Transfer Store Form State ---
  const [marketplace, setMarketplace] = useState<'food' | 'party'>('food');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(FOOD_CATEGORIES[0]);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [country, setCountry] = useState<Exclude<LaunchCountry, 'All'>>('India');
  const [stateName, setStateName] = useState('Telangana');
  const [city, setCity] = useState('Hyderabad');
  const [customCityMode, setCustomCityMode] = useState(false);
  const [extraCities, setExtraCities] = useState('');
  const [area, setArea] = useState('');
  const [allStatesCoverage, setAllStatesCoverage] = useState(false);
  const [serviceStates, setServiceStates] = useState<string[]>([]);
  const [lat, setLat] = useState(17.385);
  const [lng, setLng] = useState(78.4867);
  const [phoneCode, setPhoneCode] = useState('91');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [bioHandle, setBioHandle] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [resolvingMapsPin, setResolvingMapsPin] = useState(false);
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [tagline, setTagline] = useState(FOOD_DEFAULT_TAGLINE);
  const [description, setDescription] = useState(FOOD_DEFAULT_DESCRIPTION);
  const [planTier, setPlanTier] = useState<PlanTier>('free');
  const [confirmGrantBusiness, setConfirmGrantBusiness] = useState(false);
  const [duplicatePhoneWarning, setDuplicatePhoneWarning] = useState<{
    existingName: string;
    existingSlug?: string;
  } | null>(null);
  const [revealCreatedPasscode, setRevealCreatedPasscode] = useState(false);

  // --- Passcodes Tab Search / Filter / Pagination / PII Masking / Confirm ---
  const [transferSearch, setTransferSearch] = useState('');
  const [transferStatusFilter, setTransferStatusFilter] = useState<
    'all' | 'pending' | 'stale7d' | 'expired' | 'claimed' | 'revoked'
  >('all');
  const [transferPage, setTransferPage] = useState(1);
  const TRANSFER_PAGE_SIZE = 15;
  const [revealedTransferIds, setRevealedTransferIds] = useState<Record<string, boolean>>({});
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmRegenerateId, setConfirmRegenerateId] = useState<string | null>(null);
  const [adminFssaiNumber, setAdminFssaiNumber] = useState('');
  const [christmasSpecial, setChristmasSpecial] = useState(false);
  const [christmasOffer, setChristmasOffer] = useState('');
  const [customBuilderEnabled, setCustomBuilderEnabled] = useState(false);
  const [customBuilderMode, setCustomBuilderMode] = useState<CustomBuilderMode>('snackbox');
  const [customBuilderMinQty, setCustomBuilderMinQty] = useState(10);
  const [customBuilderPackagingLocal, setCustomBuilderPackagingLocal] = useState(0);
  const [startingPriceLocal, setStartingPriceLocal] = useState('');
  const [startingPriceUnit, setStartingPriceUnit] = useState('per kg');
  const [startingPriceLabel, setStartingPriceLabel] = useState('');
  const [secondaryPriceLocal, setSecondaryPriceLocal] = useState('');
  const [secondaryPriceUnit, setSecondaryPriceUnit] = useState('per plate');
  const [secondaryPriceLabel, setSecondaryPriceLabel] = useState('');
  const [showSecondaryPrice, setShowSecondaryPrice] = useState(false);
  const [coverImage, setCoverImage] = useState(IMG_CAKE);
  const [passcode, setPasscode] = useState(() => generateTransferPasscode());

  interface StarterProductDraft {
    id: string;
    name: string;
    priceLocal: string;
    serves: string;
    foodType: 'veg' | 'eggless' | 'non-veg';
    showInShop: boolean;
    image: string;
  }
  const [starterProducts, setStarterProducts] = useState<StarterProductDraft[]>([]);
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [bulkMenuText, setBulkMenuText] = useState('');
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdHandover, setCreatedHandover] = useState<{
    vendor: Vendor;
    transfer: AdminTransferRecord;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [busyVendorId, setBusyVendorId] = useState<string | null>(null);

  const formCurrency: CurrencyCode = COUNTRY_DEFAULT_CURRENCY[country] || currency;
  const currencySymbol = CURRENCIES[formCurrency].symbol;

  const statesForCountry = STATES_BY_COUNTRY[country] || [];
  const activeStateObj =
    statesForCountry.find((s) => s.name === stateName) || statesForCountry[0];

  const isParty = marketplace === 'party';
  const availableCategories = isParty ? PARTY_CATEGORIES : FOOD_CATEGORIES;

  const categoryDefaultImg = useMemo(() => {
    const meta = CATEGORY_CARDS.find((c) => c.label === category);
    return meta?.image || IMG_CAKE;
  }, [category]);

  const claimsById = useMemo(() => {
    const map = new Map<string, StoreClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const vendorsById = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of cloudVendors) map.set(v.id, v);
    return map;
  }, [cloudVendors]);

  // Compute live status for every transfer by cross-checking live /storeClaims & /vendors
  const enrichedTransfers = useMemo(() => {
    const nowMs = Date.now();
    return transfers.map((t) => {
      const liveClaim = claimsById.get(t.claimId);
      const liveVendor = vendorsById.get(t.vendorId);
      const liveStatus: 'pending' | 'claimed' | 'revoked' =
        liveClaim?.status === 'claimed' || liveVendor?.claimStatus === 'claimed'
          ? 'claimed'
          : liveClaim?.status === 'revoked' || t.status === 'revoked'
            ? 'revoked'
            : 'pending';
      const expiresAtIso = liveClaim?.expiresAtIso || t.expiresAtIso;
      const expiresAtFallback = liveClaim?.expiresAt || t.expiresAt;
      const expiryInfo = getClaimExpiryInfo(expiresAtIso, expiresAtFallback);
      const createdBaseIso = t.createdAtIso || t.issuedAtIso || t.createdAt;
      const createdMs = createdBaseIso ? Date.parse(createdBaseIso) : NaN;
      const ageDays = Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((nowMs - createdMs) / (24 * 60 * 60 * 1000)))
        : 0;
      const isExpiredPending = liveStatus === 'pending' && expiryInfo.expired;
      const isStale7d = liveStatus === 'pending' && !expiryInfo.expired && ageDays >= 7;
      return {
        ...t,
        liveStatus,
        liveVendor,
        claimedByUid: liveClaim?.claimedBy,
        claimedAt: liveClaim?.status === 'claimed' ? liveClaim.updatedAt : undefined,
        expiresAtIso,
        expiryInfo,
        ageDays,
        isExpiredPending,
        isStale7d,
      };
    });
  }, [transfers, claimsById, vendorsById]);

  const pendingCount = enrichedTransfers.filter(
    (t) => t.liveStatus === 'pending' && !t.isExpiredPending
  ).length;
  const expiredCount = enrichedTransfers.filter((t) => t.isExpiredPending).length;
  const stale7dCount = enrichedTransfers.filter((t) => t.isStale7d).length;
  const claimedCount = enrichedTransfers.filter((t) => t.liveStatus === 'claimed').length;
  const revokedCount = enrichedTransfers.filter((t) => t.liveStatus === 'revoked').length;
  const pendingApprovalCount = cloudVendors.filter((v) => v.status === 'pending_review').length;

  const LAST_SEEN_LISTINGS_KEY = 'fmb_admin_last_seen_listings_at';
  const [lastSeenListingsAt, setLastSeenListingsAt] = useState<string>(() => {
    try {
      const stored = window.localStorage.getItem(LAST_SEEN_LISTINGS_KEY);
      if (stored) return stored;
      // Default to 7 days ago on first admin login so recent signups are immediately surfaced
      return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    } catch {
      return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    }
  });

  const newListingsSinceLastLogin = useMemo(() => {
    const cutoffMs = Date.parse(lastSeenListingsAt);
    if (!Number.isFinite(cutoffMs)) return [];
    return cloudVendors.filter((v) => {
      if (v.isDemo) return false;
      if (!v.createdAt) return false;
      const createdMs = Date.parse(v.createdAt);
      return Number.isFinite(createdMs) && createdMs > cutoffMs;
    });
  }, [cloudVendors, lastSeenListingsAt]);

  const markNewListingsSeen = () => {
    const nowIso = new Date().toISOString();
    setLastSeenListingsAt(nowIso);
    try {
      window.localStorage.setItem(LAST_SEEN_LISTINGS_KEY, nowIso);
    } catch {
      // Ignore storage quota errors
    }
  };

  const approvalsAttentionCount = Math.max(pendingApprovalCount, newListingsSinceLastLogin.length);
  const openStoreReportsCount = eventRequests.filter(
    (r) => r.occasion === 'Store Report' && r.status === 'open'
  ).length;

  if (!open) return null;

  const handleCountryChange = (nextCountry: Exclude<LaunchCountry, 'All'>) => {
    setCountry(nextCountry);
    setPhoneCode(COUNTRY_PHONE_CODES[nextCountry] || '91');
    setAllStatesCoverage(false);
    setServiceStates([]);
    setCustomCityMode(false);
    const regions = STATES_BY_COUNTRY[nextCountry] || [];
    if (regions[0]) {
      setStateName(regions[0].name);
      setCity(regions[0].cities[0] || regions[0].name);
      setLat(regions[0].lat);
      setLng(regions[0].lng);
    }
  };

  const handleStateChange = (nextState: string) => {
    setStateName(nextState);
    setCustomCityMode(false);
    const region = statesForCountry.find((s) => s.name === nextState);
    if (region) {
      setCity(region.cities[0] || region.name);
      setLat(region.lat);
      setLng(region.lng);
    }
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLng(Number(pos.coords.longitude.toFixed(5)));
        setLocating(false);
        onToast('GPS coordinates captured!');
      },
      () => {
        setLocating(false);
        setError('Could not read GPS location. Using city coordinates instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAdminGoogleMapsChange = (rawValue: string) => {
    setGoogleMapsUrl(rawValue);
    const cleanUrl = extractGoogleMapsUrl(rawValue);
    if (!cleanUrl && !/-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(rawValue)) return;
    setResolvingMapsPin(true);
    void resolveCoordsFromMapsLink(cleanUrl || rawValue)
      .then((coords) => {
        if (coords) {
          setLat(Number(coords.lat.toFixed(6)));
          setLng(Number(coords.lng.toFixed(6)));
          onToast(`Extracted GPS pin from Google Maps: ${coords.lat}, ${coords.lng}`);
        }
      })
      .finally(() => {
        setResolvingMapsPin(false);
      });
  };

  const handleCoverUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 900,
        maxHeight: 640,
        quality: 0.72,
        maxChars: 130000,
      });
      setCoverImage(dataUrl);
    } catch {
      setError('Could not process cover photo. Try a smaller JPG/PNG.');
    } finally {
      setUploadingCover(false);
    }
  };

  const maxQuickProducts = planTier === 'free' ? FREE_PLAN_MAX_PRODUCTS : 20;

  const handleAddStarterProduct = () => {
    if (starterProducts.length >= maxQuickProducts) {
      onToast(
        planTier === 'free'
          ? `Free Plan allows up to ${FREE_PLAN_MAX_PRODUCTS} starter products.`
          : 'You can add up to 20 quick items here and more anytime in Edit Products.'
      );
      return;
    }
    setStarterProducts((prev) => [
      ...prev,
      {
        id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        priceLocal: '',
        serves: '',
        foodType: 'veg',
        showInShop: true,
        image: '',
      },
    ]);
  };

  const handleStarterProductPhoto = async (draftId: string, file: File | null) => {
    if (!file) return;
    setUploadingProductId(draftId);
    setError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 720,
        maxHeight: 540,
        quality: 0.72,
        maxChars: 110000,
      });
      setStarterProducts((prev) =>
        prev.map((item) => (item.id === draftId ? { ...item, image: dataUrl } : item))
      );
    } catch {
      setError('Could not process product photo. Try a smaller JPG/PNG.');
    } finally {
      setUploadingProductId(null);
    }
  };

  const handleParseBulkMenu = () => {
    const lines = bulkMenuText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const remainingSlots = Math.max(0, maxQuickProducts - starterProducts.length);
    if (remainingSlots === 0) {
      onToast(`Reached the limit of ${maxQuickProducts} starter items.`);
      return;
    }

    const parsed: StarterProductDraft[] = [];
    for (const rawLine of lines) {
      if (parsed.length >= remainingSlots) break;
      // Match formats like "Chocolate Truffle 1kg - 950", "Cupcakes: ₹450", "Brownies | 399"
      const match = rawLine.match(/^(.+?)\s*[-–—:|]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)\s*$/i);
      let itemName = rawLine;
      let itemPrice = '';
      if (match) {
        itemName = match[1].trim();
        itemPrice = match[2].replace(/,/g, '');
      } else {
        const trailingNum = rawLine.match(/^(.+?)\s+(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)\s*$/i);
        if (trailingNum) {
          itemName = trailingNum[1].trim();
          itemPrice = trailingNum[2].replace(/,/g, '');
        }
      }
      const cleanName = sanitizePlainText(itemName, 100);
      if (!cleanName) continue;
      const lower = cleanName.toLowerCase();
      const detectedFoodType: 'veg' | 'eggless' | 'non-veg' =
        lower.includes('eggless')
          ? 'eggless'
          : /\b(chicken|mutton|fish|prawn|egg\b|non[- ]?veg)\b/i.test(lower)
            ? 'non-veg'
            : 'veg';
      parsed.push({
        id: `sp-${Date.now()}-${parsed.length}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        priceLocal: itemPrice,
        serves: '',
        foodType: detectedFoodType,
        showInShop: true,
        image: '',
      });
    }

    if (parsed.length === 0) {
      onToast('Could not find items to add. Use one item per line, e.g. Chocolate Cake 1kg - 950');
      return;
    }

    setStarterProducts((prev) => [...prev, ...parsed]);
    setBulkMenuText('');
    setBulkMenuOpen(false);
    onToast(`Added ${parsed.length} starter item${parsed.length === 1 ? '' : 's'}!`);
  };

  const handleMarketplaceChange = (nextMarket: 'food' | 'party') => {
    if (nextMarket === marketplace) return;
    setMarketplace(nextMarket);
    const nextIsParty = nextMarket === 'party';
    const nextCat = nextIsParty ? PARTY_CATEGORIES[0] : FOOD_CATEGORIES[0];
    setCategory(nextCat);
    setExtraCategories([]);
    const nextUnit = suggestStartingPriceUnitForCategory(nextCat, nextMarket);
    setStartingPriceUnit(nextUnit);
    setSecondaryPriceUnit(nextUnit);
    const nextMeta = CATEGORY_CARDS.find((c) => c.label === nextCat);
    const nextImg = nextMeta?.image || IMG_CAKE;

    if (!coverImage || !coverImage.startsWith('data:image/')) {
      setCoverImage(nextImg);
    }

    if (nextIsParty) {
      setChristmasSpecial(false);
      setCustomBuilderEnabled(false);
    }
  };

  const copyText = (text: string, key: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    onToast(`${label} copied!`);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
  };

  const resetBuilder = () => {
    setName('');
    setExtraCategories([]);
    setArea('');
    setCustomCityMode(false);
    setExtraCities('');
    setAllStatesCoverage(false);
    setServiceStates([]);
    setCustomBuilderEnabled(false);
    setCustomBuilderPackagingLocal(0);
    setPhoneLocal('');
    setBioHandle('');
    setGoogleMapsUrl('');
    setGoogleReviewUrl('');
    setTagline(isParty ? PARTY_DEFAULT_TAGLINE : FOOD_DEFAULT_TAGLINE);
    setDescription(isParty ? PARTY_DEFAULT_DESCRIPTION : FOOD_DEFAULT_DESCRIPTION);
    setChristmasSpecial(false);
    setAdminFssaiNumber('');
    setPlanTier('free');
    setConfirmGrantBusiness(false);
    setDuplicatePhoneWarning(null);
    setRevealCreatedPasscode(false);
    setStartingPriceLocal('');
    const defaultUnit = suggestStartingPriceUnitForCategory(category, marketplace);
    setStartingPriceUnit(defaultUnit);
    setStartingPriceLabel('');
    setSecondaryPriceLocal('');
    setSecondaryPriceUnit(defaultUnit);
    setSecondaryPriceLabel('');
    setShowSecondaryPrice(false);
    setCoverImage(categoryDefaultImg);
    setStarterProducts([]);
    setBulkMenuText('');
    setBulkMenuOpen(false);
    setPasscode(generateTransferPasscode());
    setCreatedHandover(null);
    setError(null);
  };

  const handleCreateAndGenerateTransfer = async (
    e?: FormEvent,
    overrideConfirmDuplicate = false
  ) => {
    if (e) e.preventDefault();
    setError(null);
    if (!overrideConfirmDuplicate) {
      setDuplicatePhoneWarning(null);
    }

    const trimmedName = sanitizePlainText(name, 100);
    if (trimmedName.length < 2) {
      setError('Please enter the business / vendor name.');
      return;
    }
    const cleanTagline = sanitizePlainText(tagline, 200);
    const cleanDescription = sanitizePlainText(description, 1500);
    const cleanChristmasOffer = sanitizePlainText(christmasOffer, 160);

    if (
      hasDisallowedText(trimmedName) ||
      hasDisallowedText(cleanTagline) ||
      hasDisallowedText(cleanDescription) ||
      hasDisallowedText(cleanChristmasOffer)
    ) {
      setError('Please remove any HTML tags, scripts, or restricted wording from the store text.');
      return;
    }

    const rawPhoneCandidate =
      phoneLocal.trim().startsWith('+') ||
      (phoneLocal.replace(/\D/g, '').startsWith(phoneCode) &&
        phoneLocal.replace(/\D/g, '').length >= 11)
        ? phoneLocal
        : `${phoneCode}${phoneLocal}`;
    const phoneValidation = normalizeWhatsAppNumber(rawPhoneCandidate, country);
    if (!phoneValidation.ok) {
      setError(phoneValidation.error || 'Please enter a valid WhatsApp number.');
      return;
    }
    const fullPhone = phoneValidation.digits;

    const cleanPass = normalizePasscode(passcode);
    if (cleanPass.replace(/-/g, '').length < 6) {
      setError('Secret key must be at least 6 letters/numbers (e.g., 7K4M9P2X).');
      return;
    }

    const isFood = !isParty;

    // Validate & build optional starter products added directly in Create & Transfer
    const builtStarterProducts: VendorProduct[] = [];
    for (let idx = 0; idx < starterProducts.length; idx += 1) {
      const draft = starterProducts[idx];
      const cleanProdName = sanitizePlainText(draft.name, 100);
      if (!cleanProdName) continue;
      if (hasDisallowedText(cleanProdName)) {
        setError(`Starter item "${cleanProdName}" contains restricted wording or HTML.`);
        return;
      }
      const parsedPriceLocal = Number(draft.priceLocal);
      const priceUsd =
        Number.isFinite(parsedPriceLocal) && parsedPriceLocal > 0
          ? Math.max(0.5, Number(localToUsd(parsedPriceLocal, formCurrency).toFixed(2)))
          : 0;
      if (priceUsd <= 0) {
        setError(`Please enter a valid price for "${cleanProdName}" (or remove the item).`);
        return;
      }
      const cleanServes = sanitizePlainText(draft.serves, 60);
      builtStarterProducts.push({
        id: `prod-${Date.now().toString(36)}-${idx + 1}`,
        name: cleanProdName,
        description: cleanServes
          ? `${cleanProdName} (${cleanServes}) by ${trimmedName}.`
          : `Freshly prepared ${cleanProdName} by ${trimmedName}.`,
        priceUsd,
        serves: cleanServes || (isParty ? 'Standard package' : 'Freshly made to order'),
        image: draft.image || coverImage || categoryDefaultImg,
        inStock: true,
        showInShop: draft.showInShop,
        ...(isFood
          ? { foodType: draft.foodType === 'non-veg' ? ('non-veg' as const) : ('veg' as const) }
          : {}),
        ...(isFood && draft.foodType === 'eggless' ? { dietaryTags: ['Eggless'] } : {}),
      });
    }

    if (planTier === 'free' && builtStarterProducts.length > FREE_PLAN_MAX_PRODUCTS) {
      setError(
        `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items or grant Business Plan.`
      );
      return;
    }

    const parsedStartingLocal = Number(startingPriceLocal);
    const hasCustomStartingPrice = Number.isFinite(parsedStartingLocal) && parsedStartingLocal > 0;
    const lowestStarterPriceUsd =
      builtStarterProducts.length > 0
        ? Math.min(...builtStarterProducts.map((p) => p.priceUsd))
        : 0;
    const resolvedStartingPriceUsd = hasCustomStartingPrice
      ? Math.max(0.5, localToUsd(parsedStartingLocal, formCurrency))
      : lowestStarterPriceUsd;
    const parsedSecondaryLocal = Number(secondaryPriceLocal);
    const secondaryStartingPriceUsd =
      showSecondaryPrice && Number.isFinite(parsedSecondaryLocal) && parsedSecondaryLocal > 0
        ? Math.max(0.5, localToUsd(parsedSecondaryLocal, formCurrency))
        : undefined;
    const slugBase = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const slug = `${slugBase || (isParty ? 'events' : 'bakery')}-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}`;

    const cleanedAdminFssai = adminFssaiNumber.replace(/[\s-]+/g, '');
    if (cleanedAdminFssai && !/^\d{14}$/.test(cleanedAdminFssai)) {
      setError('FSSAI license number must be exactly 14 digits.');
      return;
    }

    if (planTier !== 'free' && !confirmGrantBusiness) {
      setError('Please check the confirmation box before granting a Business Plan store without Razorpay billing.');
      return;
    }

    const draftVendor: Vendor = {
      id: `${slug}-${Date.now().toString().slice(-4)}`,
      slug,
      name: trimmedName,
      marketplace: isParty ? 'party' : 'food',
      category,
      ...(extraCategories.filter((c) => c && c !== category).length > 0
        ? { extraCategories: extraCategories.filter((c) => c && c !== category) }
        : {}),
      country,
      state: stateName,
      city,
      area: sanitizePlainText(area, 100) || city,
      lat,
      lng,
      whatsappNumber: fullPhone,
      planTier,
      monthlyAutoPay: false,
      priceTier:
        resolvedStartingPriceUsd <= 0
          ? '$$'
          : resolvedStartingPriceUsd < 25
            ? '$'
            : resolvedStartingPriceUsd < 75
              ? '$$'
              : '$$$',
      startingPriceUsd: resolvedStartingPriceUsd,
      orderingConfig: {
        enabled: true,
        acceptingOrders: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        codEnabled: true,
        ...(cleanedAdminFssai ? { fssaiNumber: cleanedAdminFssai } : {}),
        startingPriceUnit:
          startingPriceUnit.trim() || suggestStartingPriceUnitForCategory(category, marketplace),
        ...(startingPriceLabel.trim()
          ? { startingPriceLabel: sanitizePlainText(startingPriceLabel, 40) }
          : {}),
        ...(hasCustomStartingPrice ? { customStartingPrice: true } : {}),
        ...(secondaryStartingPriceUsd
          ? {
              secondaryStartingPriceUsd,
              secondaryStartingPriceUnit:
                secondaryPriceUnit.trim() ||
                startingPriceUnit.trim() ||
                suggestStartingPriceUnitForCategory(category, marketplace),
              ...(secondaryPriceLabel.trim()
                ? { secondaryStartingPriceLabel: sanitizePlainText(secondaryPriceLabel, 40) }
                : {}),
            }
          : {}),
      },
      rating: 0,
      reviewCount: 0,
      responseTime: 'Replies within 15 mins on WhatsApp',
      verified: false,
      tagline:
        cleanTagline ||
        (isParty ? `Premier ${category} in ${city}` : `Artisan ${category} in ${city}`),
      description: cleanDescription,
      christmasSpecial: isFood && christmasSpecial,
      christmasOffer: isFood && christmasSpecial ? cleanChristmasOffer : undefined,
      customBuilderEnabled: isFood && planTier !== 'free' && customBuilderEnabled,
      customBuilderMode:
        isFood && planTier !== 'free' && customBuilderEnabled ? customBuilderMode : undefined,
      customBuilderMinQty:
        isFood && planTier !== 'free' && customBuilderEnabled
          ? Math.max(1, Math.min(5000, Math.round(customBuilderMinQty || 10)))
          : undefined,
      customBuilderPackagingUsd:
        isFood && planTier !== 'free' && customBuilderEnabled && customBuilderPackagingLocal > 0
          ? Math.max(0, Math.min(500, localToUsd(customBuilderPackagingLocal, formCurrency)))
          : undefined,
      bioHandle: bioHandle.trim() || slugBase,
      bioTheme: isParty ? 'party' : 'saffron',
      ...((extractGoogleMapsUrl(googleMapsUrl) || googleMapsUrl.trim())
        ? { googleMapsUrl: extractGoogleMapsUrl(googleMapsUrl) || googleMapsUrl.trim() }
        : {}),
      ...(googleReviewUrl.trim() ? { googleReviewUrl: googleReviewUrl.trim() } : {}),
      serviceAreas: [
        sanitizePlainText(area, 100) || city.trim(),
        city.trim(),
        ...extraCities
          .split(',')
          .map((s) => sanitizePlainText(s, 100))
          .filter(Boolean),
      ].filter((v, i, arr) => v && arr.indexOf(v) === i),
      allStatesCoverage,
      serviceStates: allStatesCoverage
        ? []
        : serviceStates.filter((s) => s && s !== stateName),
      specialties: [category, ...extraCategories.filter((c) => c && c !== category)],
      image: coverImage || categoryDefaultImg,
      products: builtStarterProducts,
      reviews: [],
      status: 'active',
      claimStatus: 'pending',
    };

    setSubmitting(true);
    try {
      const result = await adminCreateStoreWithTransfer(
        draftVendor,
        adminUser.uid,
        fullPhone,
        cleanPass,
        {
          confirmGrantBusiness: planTier !== 'free' ? confirmGrantBusiness : false,
          confirmDuplicatePhone: overrideConfirmDuplicate,
        }
      );
      setDuplicatePhoneWarning(null);
      setRevealCreatedPasscode(false);
      setCreatedHandover(result);
      onToast(`Store "${result.vendor.name}" created & ready to transfer!`);
    } catch (err) {
      const apiErr = err as Error & {
        code?: string;
        existingVendorName?: string;
        existingVendorSlug?: string;
      };
      if (apiErr?.code === 'DUPLICATE_PHONE') {
        setDuplicatePhoneWarning({
          existingName: apiErr.existingVendorName || 'an existing store',
          existingSlug: apiErr.existingVendorSlug,
        });
      } else {
        setError(err instanceof Error ? err.message : 'Failed to create store & transfer ticket.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueTransferForExistingVendor = async (
    vendor: Vendor,
    phone: string,
    pass: string
  ) => {
    setError(null);
    try {
      const prevTransfer = transfers.find((t) => t.vendorId === vendor.id);
      const prevClaim = prevTransfer ? claimsById.get(prevTransfer.claimId) : undefined;
      const prevExpired = getClaimExpiryInfo(
        prevClaim?.expiresAtIso || prevTransfer?.expiresAtIso,
        prevClaim?.expiresAt || prevTransfer?.expiresAt
      ).expired;
      if (prevTransfer && prevTransfer.status === 'pending' && !prevExpired) {
        const lockInfo = getPasscodeLockInfo(prevTransfer);
        if (lockInfo.locked) {
          setRevealCreatedPasscode(false);
          setCreatedHandover({ vendor, transfer: prevTransfer });
          setActiveTab('create');
          onToast(
            `An active secret key is already valid for ${vendor.name}. Use Regenerate in Passcodes tab to replace it.`
          );
          return;
        }
      }
      const record = await adminIssueTransferForExistingStore(
        vendor,
        adminUser.uid,
        phone,
        pass,
        prevTransfer?.claimId
      );
      setRevealCreatedPasscode(false);
      setCreatedHandover({ vendor, transfer: record });
      setActiveTab('create');
      onToast(`Transfer secret key generated for ${vendor.name} (valid for 14 days)!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue transfer secret key.');
    }
  };

  const handleRegeneratePasscode = async (t: AdminTransferRecord) => {
    const vendor =
      vendorsById.get(t.vendorId) ||
      ({ id: t.vendorId, name: t.vendorName, slug: t.vendorSlug } as Vendor);
    const nextCode = generateTransferPasscode();
    setBusyVendorId(t.vendorId);
    try {
      await adminIssueTransferForExistingStore(
        vendor,
        adminUser.uid,
        t.targetPhone,
        nextCode,
        t.claimId,
        { forceRegenerate: true }
      );
      onToast(`New secret key issued for ${t.vendorName} — old key revoked, expires in 14 days.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not regenerate passcode.');
    } finally {
      setBusyVendorId(null);
    }
  };

  const handleRevoke = async (t: AdminTransferRecord) => {
    setBusyVendorId(t.vendorId);
    try {
      await adminRevokeTransfer(t.vendorId, t.claimId);
      onToast(`Transfer passcode revoked for ${t.vendorName}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not revoke transfer.');
    } finally {
      setBusyVendorId(null);
    }
  };

  const origin = getSiteOrigin();

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-neutral-950/75 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Concierge Panel"
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-border bg-background shadow-2xl">
        {/* Top Admin Header */}
        <div className="flex items-center justify-between gap-2.5 border-b border-border bg-gradient-to-r from-neutral-950 via-neutral-900 to-emerald-950 px-3.5 py-3 text-white sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30 sm:size-10">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="truncate text-sm font-extrabold tracking-tight sm:text-lg">
                  FindMyBites Admin Command Center
                </h2>
                <span className="hidden rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 sm:inline-block">
                  Full Control
                </span>
              </div>
              <p className="hidden text-xs text-white/70 sm:block">
                Approve vendors, review stores, manage Google SEO &amp; live sitemap, moderate leads, and transfer baker storefronts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Panel"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Horizontally Scrollable Navigation Bar (360px Mobile-Friendly) */}
        <div className="border-b border-border bg-muted/40 px-2.5 py-2 sm:px-5 sm:py-2.5">
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {(
              [
                { id: 'overview', label: 'Overview', icon: BarChart3, badge: 0 },
                {
                  id: 'leads',
                  label: 'Leads',
                  icon: MessageCircle,
                  badge: pendingLeadCount,
                  badgeTone: 'bg-orange-500 text-white',
                },
                { id: 'shop', label: 'Shop', icon: ShoppingBag, badge: 0 },
                {
                  id: 'approvals',
                  label: 'Approvals & Stores',
                  icon: ClipboardCheck,
                  badge: approvalsAttentionCount,
                  badgeTone: 'bg-rose-600 text-white',
                },
                {
                  id: 'completeness',
                  label: 'Data Checklist',
                  icon: BadgeCheck,
                  badge: incompleteVendorCount,
                  badgeTone: 'bg-amber-500 text-white',
                },
                {
                  id: 'christmas-menu',
                  label: 'New Year Menu',
                  icon: UtensilsCrossed,
                  badge: activeChristmasDishCount,
                  badgeTone: 'bg-emerald-600 text-white',
                },
                {
                  id: 'box-and-bite',
                  label: 'BOX & BITE',
                  icon: Briefcase,
                  badge: activeBoxBiteProductCount,
                  badgeTone: 'bg-[#38231E] text-[#FFF8EF]',
                },
                ...(loyaltyEnabled
                  ? [
                      {
                        id: 'loyalty' as const,
                        label: 'Loyalty & Revenue',
                        icon: QrCode,
                        badge: 0,
                      },
                    ]
                  : []),
                { id: 'create', label: 'Create & Transfer', icon: Cake, badge: 0 },
                {
                  id: 'transfers',
                  label: 'Passcodes',
                  icon: KeyRound,
                  badge: pendingCount,
                  badgeTone: 'bg-amber-500 text-white',
                },
                { id: 'seo', label: 'SEO & Google', icon: Globe2, badge: 0 },
                {
                  id: 'moderation',
                  label: 'Reviews & Leads',
                  icon: MessageSquareWarning,
                  badge: openStoreReportsCount,
                  badgeTone: 'bg-rose-600 text-white',
                },
                { id: 'outreach', label: 'Outreach', icon: Send, badge: 0 },
                { id: 'campaigns', label: 'Site Controls', icon: Settings2, badge: 0 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    isActive
                      ? 'bg-brand text-brand-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none ${
                        'badgeTone' in tab ? tab.badgeTone : 'bg-amber-500 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top Leads Waiting Alert Banner */}
        {pendingLeadCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/15 px-3.5 py-2.5 text-xs sm:px-5">
            <div className="flex items-center gap-2 font-extrabold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <span>
                Leads waiting: {pendingLeadCount} pending lead{pendingLeadCount === 1 ? '' : 's'}{' '}
                waiting for your review.
              </span>
            </div>
            {activeTab !== 'leads' && (
              <button
                type="button"
                onClick={() => setActiveTab('leads')}
                className="cursor-pointer rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-extrabold text-white shadow-xs hover:bg-amber-700"
              >
                Open Leads Queue
              </button>
            )}
          </div>
        )}

        {/* New Vendor Listings Fallback Banner (always visible even if email/Telegram alerts are not configured) */}
        {(pendingApprovalCount > 0 || newListingsSinceLastLogin.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:px-5">
            <div className="flex flex-wrap items-center gap-2 font-extrabold text-rose-900 dark:text-rose-200">
              <ClipboardCheck className="size-4 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
              <span>
                {newListingsSinceLastLogin.length > 0
                  ? `${newListingsSinceLastLogin.length} new vendor listing${newListingsSinceLastLogin.length === 1 ? '' : 's'} since your last check`
                  : `${pendingApprovalCount} vendor listing${pendingApprovalCount === 1 ? '' : 's'} waiting for review`}
                {pendingApprovalCount > 0 && newListingsSinceLastLogin.length > 0
                  ? ` (${pendingApprovalCount} pending approval)`
                  : ''}
                .
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activeTab !== 'approvals' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('approvals');
                    markNewListingsSeen();
                  }}
                  className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-extrabold text-white shadow-xs hover:bg-rose-700"
                >
                  Review Listings
                </button>
              )}
              {newListingsSinceLastLogin.length > 0 && (
                <button
                  type="button"
                  onClick={markNewListingsSeen}
                  className="cursor-pointer rounded-lg border border-rose-500/40 bg-background/80 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-500/15 dark:text-rose-200"
                >
                  Mark seen
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* TAB 1: OVERVIEW & LIVE KPIs */}
          {activeTab === 'overview' && (
            <AdminOverviewTab
              adminUser={adminUser}
              allCloudVendors={cloudVendors}
              allCatalogVendors={allCatalogVendors}
              pendingTransfersCount={pendingCount}
              claimedTransfersCount={claimedCount}
              bookings={bookings}
              reviews={reviews}
              eventRequests={eventRequests}
              vendorMetrics={vendorMetrics}
              onSwitchTab={(t) => setActiveTab(t)}
              onPreviewVendor={(v) => {
                onClose();
                onPreviewVendor(v);
              }}
            />
          )}

          {/* TAB 1B: PLATFORM LEADS INBOX & SLA */}
          {activeTab === 'leads' && (
            <AdminLeadsTab
              adminUser={adminUser}
              allVendors={allCatalogVendors}
              siteSettings={siteSettings}
              onToast={onToast}
              leadSoundEnabled={leadSoundEnabled}
              onToggleLeadSound={onToggleLeadSound}
              onPendingCountChange={onPendingLeadCountChange}
            />
          )}

          {/* TAB 1C: SHOP VISIBILITY & MODERATION */}
          {activeTab === 'shop' && (
            <AdminShopTab
              vendors={allCatalogVendors}
              currency={currency}
              onPreviewVendor={(v) => {
                onClose();
                onPreviewVendor(v);
              }}
              onToast={onToast}
            />
          )}

          {/* TAB 2: APPROVALS & STORE REVIEW QUEUE */}
          {activeTab === 'approvals' && (
            <AdminApprovalsTab
              adminUser={adminUser}
              allCloudVendors={cloudVendors}
              transfers={transfers}
              currency={currency}
              onEditVendor={(v) => {
                onClose();
                onEditVendor(v);
              }}
              onPreviewVendor={(v) => {
                onClose();
                onPreviewVendor(v);
              }}
              onIssueTransfer={handleIssueTransferForExistingVendor}
              onToast={onToast}
            />
          )}

          {/* TAB 2B: DATA COMPLETENESS CHECKLIST */}
          {activeTab === 'completeness' && (
            <AdminDataCompletenessTab
              vendors={allCatalogVendors}
              onEditVendor={(v) => {
                onClose();
                onEditVendor(v);
              }}
              onPreviewVendor={(v) => {
                onClose();
                onPreviewVendor(v);
              }}
              onToast={onToast}
            />
          )}

          {/* TAB 3: CREATE & TRANSFER STORE */}
          {activeTab === 'create' && (
            createdHandover ? (
              /* INSTANT HANDOVER SUCCESS KIT */
              <div className="mx-auto max-w-2xl space-y-5 py-2">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg">
                    <Check className="size-6" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3 text-xl font-extrabold text-foreground">
                    Store Live &amp; Handover Passcode Ready!
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <strong>{createdHandover.vendor.name}</strong> is live right now with{' '}
                    {createdHandover.vendor.products.length} product(s). Send the message below to{' '}
                    <span className="font-mono font-bold text-foreground">
                      +{createdHandover.transfer.targetPhone}
                    </span>{' '}
                    so she can enter the passcode and set her password.
                  </p>
                </div>

                {/* Credentials Box */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Baker Phone Number
                    </p>
                    <p className="mt-1 font-mono text-lg font-extrabold text-foreground">
                      {revealCreatedPasscode
                        ? `+${createdHandover.transfer.targetPhone}`
                        : maskPhone(createdHandover.transfer.targetPhone)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Valid for 14 days
                      {createdHandover.transfer.expiresAt
                        ? ` (until ${createdHandover.transfer.expiresAt})`
                        : ''}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        Secret Claim Passcode
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRevealCreatedPasscode((prev) => !prev)}
                          className="inline-flex min-h-[44px] sm:min-h-[30px] cursor-pointer items-center gap-1 rounded-lg border border-amber-500/40 bg-background px-2 py-1 text-[11px] font-bold text-amber-900 dark:text-amber-200"
                        >
                          {revealCreatedPasscode ? (
                            <>
                              <EyeOff className="size-3" />
                              Hide
                            </>
                          ) : (
                            <>
                              <Eye className="size-3" />
                              Show
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              formatDisplayPasscode(createdHandover.transfer.passcode),
                              'pass',
                              'Secret key'
                            )
                          }
                          className="inline-flex min-h-[44px] sm:min-h-[30px] cursor-pointer items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-500/30 dark:text-amber-200"
                        >
                          {copiedKey === 'pass' ? <Check className="size-3" /> : <Copy className="size-3" />}
                          Copy
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 font-mono text-xl font-black tracking-widest text-amber-900 dark:text-amber-200">
                      {revealCreatedPasscode
                        ? formatDisplayPasscode(createdHandover.transfer.passcode)
                        : maskSecretCode(createdHandover.transfer.passcode)}
                    </p>
                  </div>
                </div>

                {/* Links Box */}
                <div className="space-y-2 rounded-2xl border border-border bg-card p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-muted-foreground">Claim Link:</span>
                    <div className="flex min-w-0 items-center gap-2">
                      <code className="truncate font-mono text-foreground">
                        {origin}/claim/{createdHandover.transfer.vendorSlug}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `${origin}/claim/${createdHandover.transfer.vendorSlug}`,
                            'claimUrl',
                            'Claim link'
                          )
                        }
                        className="min-h-[44px] sm:min-h-[32px] shrink-0 cursor-pointer rounded-md border border-border px-2 py-1 font-semibold hover:border-brand"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-muted-foreground">Live Storefront:</span>
                    <div className="flex min-w-0 items-center gap-2">
                      <code className="truncate font-mono text-foreground">
                        {origin}/v/{createdHandover.transfer.vendorSlug}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `${origin}/v/${createdHandover.transfer.vendorSlug}`,
                            'storeUrl',
                            'Store link'
                          )
                        }
                        className="min-h-[44px] sm:min-h-[32px] shrink-0 cursor-pointer rounded-md border border-border px-2 py-1 font-semibold hover:border-brand"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                </div>

                {/* Primary WhatsApp Handover Button */}
                {(() => {
                  const bio = getVendorBioHandle(createdHandover.vendor);
                  const waMessage = buildHandoverWhatsAppMessage(
                    createdHandover.vendor.name,
                    createdHandover.transfer.vendorSlug,
                    bio,
                    createdHandover.transfer.targetPhone,
                    createdHandover.transfer.passcode
                  );
                  const waUrl = `https://wa.me/${normalizePhoneDigits(createdHandover.transfer.targetPhone)}?text=${encodeURIComponent(waMessage)}`;
                  return (
                    <div className="space-y-3">
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          void adminLogHandoverSent(
                            createdHandover.vendor.id,
                            createdHandover.vendor.name,
                            'whatsapp'
                          )
                        }
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 py-3.5 text-center text-sm font-extrabold text-white shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
                        Send Store Link &amp; Passcode to Baker on WhatsApp
                      </a>

                      <div className="grid gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => {
                            copyText(waMessage, 'fullmsg', 'WhatsApp handover message');
                            void adminLogHandoverSent(
                              createdHandover.vendor.id,
                              createdHandover.vendor.name,
                              'copy'
                            );
                          }}
                          className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-bold text-foreground hover:border-brand"
                        >
                          <Copy className="size-3.5" aria-hidden="true" />
                          Copy WhatsApp Message
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPreviewVendor(createdHandover.vendor);
                          }}
                          className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-bold text-foreground hover:border-brand"
                        >
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                          Preview Live Store
                        </button>
                        <button
                          type="button"
                          onClick={resetBuilder}
                          className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          {isParty ? 'Build Next Event Store' : 'Build Next Food Store'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              /* FAST STOREFRONT BUILDER FORM (FindMyBites OR PimpMyParty) */
              <form onSubmit={(e) => void handleCreateAndGenerateTransfer(e)} className="space-y-6">
                {/* Marketplace Selector: FindMyBites vs PimpMyParty */}
                <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                    Choose Platform / Listing Type *
                  </p>
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => handleMarketplaceChange('food')}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3.5 text-left transition-all ${
                        !isParty
                          ? 'border-[#ef6c22] bg-[#ef6c22]/10 shadow-xs'
                          : 'border-border bg-background hover:border-foreground/30'
                      }`}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#ef6c22] text-white">
                        <UtensilsCrossed className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-foreground">FindMyBites</p>
                        <p className="text-[11px] text-muted-foreground">
                          Home Bakers, Cakes, Catering, Live Counters &amp; Food
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMarketplaceChange('party')}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3.5 text-left transition-all ${
                        isParty
                          ? 'border-[#db2777] bg-[#db2777]/10 shadow-xs'
                          : 'border-border bg-background hover:border-foreground/30'
                      }`}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#db2777] text-white">
                        <PartyPopper className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-foreground">PimpMyParty</p>
                        <p className="text-[11px] text-muted-foreground">
                          Event Planners, Decor, DJs, Venues, Photography &amp; Rentals
                        </p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Section 1: Vendor Details & Transfer Phone */}
                <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-foreground">
                        {isParty
                          ? '1. Event / Party Vendor Details & Phone Number'
                          : '1. Baker / Food Store Details & Phone Number'}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        The store will be assigned to this phone number so the{' '}
                        {isParty ? 'event vendor' : 'baker / vendor'} can claim it with their passcode.
                      </p>
                    </div>
                    <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
                      Currency: {formCurrency} ({currencySymbol.trim()})
                    </span>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        {isParty ? 'Event / Business Name *' : 'Bakery / Store Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={isParty ? 'e.g. Thanusri Event Management' : "e.g. Riya's Cake Studio"}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        {isParty ? 'Primary Event Category *' : 'Primary Food Category *'}
                      </label>
                      <select
                        value={category}
                        onChange={(e) => {
                          const nextCat = e.target.value;
                          setCategory(nextCat);
                          setExtraCategories((prev) => prev.filter((c) => c !== nextCat));
                          const suggestedUnit = suggestStartingPriceUnitForCategory(
                            nextCat,
                            marketplace
                          );
                          setStartingPriceUnit(suggestedUnit);
                          setSecondaryPriceUnit(suggestedUnit);
                          if (!isParty) {
                            const suggestedMode = suggestBuilderModeForCategory(nextCat);
                            setCustomBuilderMode(suggestedMode);
                            setCustomBuilderMinQty(
                              getCustomBuilderModeConfig(suggestedMode).defaultMinQty
                            );
                          }
                          const nextMeta = CATEGORY_CARDS.find((c) => c.label === nextCat);
                          if (nextMeta && (!coverImage || !coverImage.startsWith('data:image/'))) {
                            setCoverImage(nextMeta.image);
                          }
                        }}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      >
                        {availableCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2 rounded-xl border border-border bg-muted/25 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <label className="block text-xs font-bold text-foreground">
                          Also List Store Under (Optional — Multi-Select Categories)
                        </label>
                        <span className="text-[11px] font-semibold text-brand">
                          {extraCategories.length + 1}{' '}
                          {extraCategories.length === 0 ? 'category' : 'categories'} selected
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Pick any additional {isParty ? 'event' : 'food'} categories so this single storefront appears in every selected category.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {availableCategories
                          .filter((c) => c !== category)
                          .map((c) => {
                            const selected = extraCategories.includes(c);
                            return (
                              <button
                                key={c}
                                type="button"
                                onClick={() =>
                                  setExtraCategories((prev) =>
                                    prev.includes(c)
                                      ? prev.filter((item) => item !== c)
                                      : [...prev, c]
                                  )
                                }
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  selected
                                    ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                                    : 'border-border bg-background text-foreground hover:border-brand/60 hover:bg-brand-soft/40'
                                }`}
                              >
                                {selected && <Check className="size-3 shrink-0" aria-hidden="true" />}
                                {c}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {isParty
                          ? 'Vendor Phone / WhatsApp (Transfer Target) *'
                          : 'Baker Phone / WhatsApp (Transfer Target) *'}
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={phoneCode}
                          onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="91"
                          aria-label="Country code"
                          className="w-16 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-2.5 py-2 text-center font-mono text-sm font-bold text-foreground focus:border-emerald-600 focus:outline-none"
                        />
                        <input
                          type="tel"
                          required
                          value={phoneLocal}
                          onChange={(e) => setPhoneLocal(e.target.value)}
                          placeholder="9876543210"
                          className="flex-1 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 font-mono text-sm font-semibold text-foreground focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">Country</label>
                      <select
                        value={country}
                        onChange={(e) =>
                          handleCountryChange(e.target.value as Exclude<LaunchCountry, 'All'>)
                        }
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      >
                        {LAUNCH_COUNTRIES.filter((c) => c !== 'All').map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        {COUNTRY_REGION_LABEL[country]}
                      </label>
                      <select
                        value={stateName}
                        onChange={(e) => handleStateChange(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      >
                        {statesForCountry.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <label className="block text-xs font-bold text-foreground">City</label>
                        <button
                          type="button"
                          onClick={() => {
                            if (customCityMode) {
                              setCustomCityMode(false);
                              if (activeStateObj?.cities[0] && !activeStateObj.cities.includes(city)) {
                                setCity(activeStateObj.cities[0]);
                              }
                            } else {
                              setCustomCityMode(true);
                              setCity('');
                            }
                          }}
                          className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                        >
                          {customCityMode ? 'Pick from list' : '+ Custom City'}
                        </button>
                      </div>
                      {customCityMode ||
                      (activeStateObj && !activeStateObj.cities.includes(city) && city.trim() !== '') ? (
                        <input
                          type="text"
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Type new city name (e.g. Khammam, Secunderabad)"
                          className="w-full rounded-xl border border-brand/60 bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                      ) : (
                        <select
                          value={city}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              setCustomCityMode(true);
                              setCity('');
                            } else {
                              setCity(e.target.value);
                            }
                          }}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                        >
                          {(activeStateObj?.cities || [city]).map((ct) => (
                            <option key={ct} value={ct}>
                              {ct}
                            </option>
                          ))}
                          <option value="__custom__">+ Create / Type Custom City…</option>
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Locality / Area
                      </label>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        placeholder="e.g. Kukatpally / Madhapur / Banjara Hills"
                        className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                      {(city.toLowerCase().includes('hyderabad') ||
                        city.toLowerCase().includes('secunderabad')) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {HYDERABAD_LOCALITIES.slice(0, 8).map((loc) => (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => setArea(loc)}
                              className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                area.trim().toLowerCase() === loc.toLowerCase()
                                  ? 'border-brand bg-brand/10 text-brand'
                                  : 'border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground'
                              }`}
                            >
                              {loc}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Additional Delivery Cities / Towns (Optional)
                      </label>
                      <input
                        type="text"
                        value={extraCities}
                        onChange={(e) => setExtraCities(e.target.value)}
                        placeholder="Add extra city names (comma separated, e.g. Secunderabad, Vijayawada, Guntur)"
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    {/* Starting Price Card Display Settings */}
                    <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-brand-border/70 bg-brand-soft/30 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-foreground">
                            Storefront Starting Price Box (Shown at Top Right)
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Leave blank to auto-use the lowest package/item price, or enter an exact starting price (e.g. {currencySymbol.trim()}200 per plate · Veg Price).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowSecondaryPrice((prev) => !prev)}
                          className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                        >
                          {showSecondaryPrice ? 'Hide 2nd Price Row' : '+ Add 2nd Price Row'}
                        </button>
                      </div>

                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-foreground">
                            Starting Price ({currencySymbol.trim()})
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={startingPriceLocal}
                            onChange={(e) => setStartingPriceLocal(e.target.value)}
                            placeholder={isParty ? 'e.g. 15000' : 'e.g. 200'}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-foreground">
                            Price Unit
                          </label>
                          <select
                            value={startingPriceUnit}
                            onChange={(e) => setStartingPriceUnit(e.target.value)}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                          >
                            {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                              <option key={unit} value={unit}>
                                {unit}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-foreground">
                            Right-Side Label (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={startingPriceLabel}
                            onChange={(e) => setStartingPriceLabel(e.target.value)}
                            placeholder={isParty ? 'e.g. Starting Package' : 'e.g. Veg Price'}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                      </div>

                      {showSecondaryPrice && (
                        <div className="mt-2.5 grid gap-2.5 border-t border-border/60 pt-2.5 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-foreground">
                              2nd Price ({currencySymbol.trim()})
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={secondaryPriceLocal}
                              onChange={(e) => setSecondaryPriceLocal(e.target.value)}
                              placeholder={isParty ? 'e.g. 50000' : 'e.g. 350'}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-foreground">
                              2nd Unit
                            </label>
                            <select
                              value={secondaryPriceUnit}
                              onChange={(e) => setSecondaryPriceUnit(e.target.value)}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                            >
                              {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                                <option key={unit} value={unit}>
                                  {unit}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-foreground">
                              2nd Label
                            </label>
                            <input
                              type="text"
                              maxLength={40}
                              value={secondaryPriceLabel}
                              onChange={(e) => setSecondaryPriceLabel(e.target.value)}
                              placeholder={isParty ? 'e.g. Wedding Package' : 'e.g. Non-Veg Price'}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Short Bio-Link Handle (/fmb/...)
                      </label>
                      <input
                        type="text"
                        value={bioHandle}
                        onChange={(e) =>
                          setBioHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                        }
                        placeholder={isParty ? 'e.g. thanusri-events' : 'e.g. riyas-cakes'}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        GPS Pin (Near Me)
                      </label>
                      <button
                        type="button"
                        onClick={handleUseMyGps}
                        disabled={locating}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold text-foreground hover:border-brand disabled:opacity-60"
                      >
                        {locating ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Navigation className="size-3.5 text-brand" />
                        )}
                        {lat.toFixed(3)}, {lng.toFixed(3)} · Tap GPS
                      </button>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Google Maps Place Link (Auto-fills GPS Pin)
                      </label>
                      <input
                        type="url"
                        value={googleMapsUrl}
                        onChange={(e) => handleAdminGoogleMapsChange(e.target.value)}
                        placeholder="https://maps.app.goo.gl/..."
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                      {resolvingMapsPin && (
                        <p className="mt-1 text-[11px] font-medium text-brand">
                          Extracting GPS coordinates from Google Maps link…
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Google Review Link (Optional)
                      </label>
                      <input
                        type="url"
                        value={googleReviewUrl}
                        onChange={(e) => setGoogleReviewUrl(e.target.value)}
                        placeholder="https://g.page/r/.../review"
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Multi-State / Pan-India Coverage Selector */}
                  <div className="mt-4">
                    <StateCoveragePicker
                      country={country}
                      primaryState={stateName}
                      allStatesCoverage={allStatesCoverage}
                      serviceStates={serviceStates}
                      onChangeAllStates={setAllStatesCoverage}
                      onChangeServiceStates={setServiceStates}
                      compact
                    />
                  </div>

                  {/* Tagline, Description & Cover Image */}
                  <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                    <div className="space-y-3">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-foreground">
                          Store Tagline
                        </label>
                        <input
                          type="text"
                          value={tagline}
                          onChange={(e) => setTagline(e.target.value)}
                          maxLength={180}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-foreground">
                          {isParty ? 'About the Event Business' : 'About the Baker / Store'}
                        </label>
                        <textarea
                          rows={2}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          maxLength={1200}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={coverImage}
                          alt="Store cover preview"
                          className="h-16 w-24 rounded-lg object-cover ring-1 ring-border"
                          width={640}
                          height={400}
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-foreground">Storefront Cover Photo</p>
                          <p className="text-[11px] text-muted-foreground">
                            {isParty
                              ? 'Upload event setup or portfolio cover photo or keep the default.'
                              : "Upload baker's best cake photo or keep the default."}
                          </p>
                          <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold hover:border-brand">
                            {uploadingCover ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Upload className="size-3" />
                            )}
                            Upload Cover
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleCoverUpload(e.target.files?.[0] || null)}
                            />
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 border-t border-border pt-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                          <BadgeCheck className="size-3.5 shrink-0 text-amber-600" />
                          Verified &amp; Featured stay hidden publicly until claimed
                        </span>
                        {!isParty && (
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={14}
                            value={adminFssaiNumber}
                            onChange={(e) =>
                              setAdminFssaiNumber(e.target.value.replace(/\D/g, '').slice(0, 14))
                            }
                            placeholder="14-digit FSSAI (optional)"
                            className="min-h-[44px] sm:min-h-[36px] w-full rounded-lg border border-border bg-background px-2.5 py-1 font-mono text-xs text-foreground sm:w-44"
                          />
                        )}
                        {!isParty && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                            <input
                              type="checkbox"
                              checked={christmasSpecial}
                              onChange={(e) => setChristmasSpecial(e.target.checked)}
                              className="size-4 accent-amber-500"
                            />
                            <Sparkles className="size-3.5" />
                            Feature in New Year Cakes
                          </label>
                        )}
                        <select
                          value={planTier}
                          onChange={(e) => {
                            const nextPlan = e.target.value as PlanTier;
                            setPlanTier(nextPlan);
                            setConfirmGrantBusiness(false);
                            if (nextPlan === 'free') setCustomBuilderEnabled(false);
                          }}
                          className="min-h-[44px] sm:min-h-[36px] w-full rounded-lg border border-border bg-background px-2 py-1 text-xs font-bold sm:ml-auto sm:w-auto sm:max-w-full"
                        >
                          <option value="free">Free Plan (₹0)</option>
                          <option value="business">Business Plan (₹299/mo · Founding ₹199/mo · Direct Ordering)</option>
                          <option value="pro">Cafe &amp; Shop Plan (₹399/mo · Founding ₹249/mo · Storefront + Stamp Cards)</option>
                        </select>
                      </div>

                      {planTier !== 'free' && (
                        <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                          <input
                            type="checkbox"
                            checked={confirmGrantBusiness}
                            onChange={(e) => setConfirmGrantBusiness(e.target.checked)}
                            className="mt-0.5 size-4 shrink-0 accent-amber-600"
                          />
                          <span>
                            <strong className="inline-flex items-center gap-1">
                              <AlertTriangle className="size-3.5" />
                              Confirm {planTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan'} grant:
                            </strong>{' '}
                            Creating a {planTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan'} store here bypasses Razorpay billing and is recorded in the admin audit log. Check this box to confirm this is intentional.
                          </span>
                        </label>
                      )}
                    </div>
                  </div>

                  {!isParty && christmasSpecial && (
                    <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                      <label className="mb-1 block text-xs font-bold text-amber-800 dark:text-amber-300">
                        New Year Cakes Offer Banner
                      </label>
                      <input
                        type="text"
                        value={christmasOffer}
                        onChange={(e) => setChristmasOffer(e.target.value)}
                        maxLength={140}
                        placeholder="e.g. Custom New Year Theme Cakes & Party Hampers · Pre-order now"
                        className="w-full rounded-lg border border-amber-500/30 bg-background px-3 py-1.5 text-xs text-foreground focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Custom Plate / Snack Box / Meal Box Builder Setup (Business Plan Only, Food Only) */}
                  {!isParty && (FOOD_CATEGORIES as readonly string[]).includes(category) && (
                    <div className="mt-3 rounded-xl border border-brand-border bg-brand-soft/25 p-3">
                      {planTier === 'free' ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="inline-flex items-center gap-1.5 font-extrabold text-foreground">
                              <Package className="size-3.5 text-brand" aria-hidden="true" />
                              Custom Menu Builder · Business Plan Only
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Free stores list ready-made packages &amp; menu items once claimed. Switch plan above to Business to unlock the interactive builder.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPlanTier('business');
                              setCustomBuilderEnabled(true);
                            }}
                            className="cursor-pointer rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover"
                          >
                            Switch to Business
                          </button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                          <input
                            type="checkbox"
                            checked={customBuilderEnabled}
                            onChange={(e) => setCustomBuilderEnabled(e.target.checked)}
                            className="mt-0.5 size-4 accent-[#ef6c22]"
                          />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 font-extrabold text-brand">
                                <Package className="size-3.5" aria-hidden="true" />
                                Enable Custom Plate / Snack Box / Meal Box Builder
                              </span>
                              {isBuilderSuggestedCategory(category) && (
                                <span className="rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold text-brand-foreground">
                                  Best for {category}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Once claimed, the business owner can add individual menu items in Edit Storefront so customers can build their own custom Snack Box, Meal Box, or Catering Plate.
                            </p>
                          </div>
                        </label>
                      )}

                      {planTier !== 'free' && customBuilderEnabled && (
                        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-brand-border/60 pt-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-[11px] font-bold text-foreground">
                              Builder Mode
                            </label>
                            <select
                              value={customBuilderMode}
                              onChange={(e) => {
                                const nextMode = e.target.value as CustomBuilderMode;
                                setCustomBuilderMode(nextMode);
                                setCustomBuilderMinQty(
                                  getCustomBuilderModeConfig(nextMode).defaultMinQty
                                );
                              }}
                              className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                            >
                              {CUSTOM_BUILDER_MODES.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-foreground">
                              Min {getCustomBuilderModeConfig(customBuilderMode).unitPlural}
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              value={customBuilderMinQty}
                              onChange={(e) =>
                                setCustomBuilderMinQty(
                                  Math.max(1, Math.min(5000, Number(e.target.value) || 1))
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-foreground">
                              Box / Plate Fee ({currencySymbol.trim()}, optional)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={50000}
                              value={customBuilderPackagingLocal}
                              onChange={(e) =>
                                setCustomBuilderPackagingLocal(
                                  Math.max(0, Number(e.target.value) || 0)
                                )
                              }
                              placeholder="0"
                              className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Section 2: Quick-Add Starter Products / Menu Items (Optional) */}
                <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-foreground">
                        2. Quick-Add {isParty ? 'Starter Packages' : 'Starter Products / Menu'} (Optional ·{' '}
                        {starterProducts.length}/{maxQuickProducts})
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Add 3–5 signature items right here so the store &amp; Shop look full before you send the claim link.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBulkMenuOpen((prev) => !prev)}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand"
                      >
                        <ClipboardCheck className="size-3.5 text-brand" aria-hidden="true" />
                        {bulkMenuOpen ? 'Hide Bulk Paste' : 'Bulk Paste Menu'}
                      </button>
                      <button
                        type="button"
                        onClick={handleAddStarterProduct}
                        disabled={starterProducts.length >= maxQuickProducts}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Add Item
                      </button>
                    </div>
                  </div>

                  {bulkMenuOpen && (
                    <div className="mt-3 rounded-xl border border-brand-border/70 bg-brand-soft/20 p-3">
                      <label className="block text-xs font-bold text-foreground">
                        Paste menu lines from WhatsApp (one item per line: Name - Price in {currencySymbol.trim()})
                      </label>
                      <textarea
                        rows={4}
                        value={bulkMenuText}
                        onChange={(e) => setBulkMenuText(e.target.value)}
                        placeholder={
                          isParty
                            ? 'Birthday Balloon Arch Setup - 3500\nTheme Backdrop with Neon Sign - 6500\nKids Party Full Package - 12000'
                            : 'Belgian Chocolate Truffle 1kg - 950\nEggless Rasmalai Cake 1kg - 1100\nFudgy Brownie Box (6 pcs) - 450'
                        }
                        className="mt-1.5 w-full rounded-xl border border-border bg-background p-2.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          Auto-detects Eggless / Non-Veg from item names. You can upload photos for each item after parsing.
                        </span>
                        <button
                          type="button"
                          onClick={handleParseBulkMenu}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover"
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          Parse &amp; Add Items
                        </button>
                      </div>
                    </div>
                  )}

                  {starterProducts.length > 0 && (
                    <div className="mt-3 space-y-2.5">
                      {starterProducts.map((item, idx) => (
                        <div
                          key={item.id}
                          className="grid gap-2.5 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-12 sm:items-center"
                        >
                          <div className="flex items-center gap-2 sm:col-span-2">
                            <img
                              src={item.image || coverImage || categoryDefaultImg}
                              alt={item.name || `Item ${idx + 1}`}
                              width={56}
                              height={56}
                              loading="lazy"
                              decoding="async"
                              className="size-12 shrink-0 rounded-lg object-cover ring-1 ring-border"
                            />
                            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-bold hover:border-brand">
                              {uploadingProductId === item.id ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Upload className="size-3" />
                              )}
                              Photo
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  void handleStarterProductPhoto(item.id, e.target.files?.[0] || null)
                                }
                              />
                            </label>
                          </div>

                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) =>
                                setStarterProducts((prev) =>
                                  prev.map((p) =>
                                    p.id === item.id ? { ...p, name: e.target.value } : p
                                  )
                                )
                              }
                              placeholder={
                                isParty ? 'e.g. Birthday Balloon Backdrop' : 'e.g. Chocolate Truffle 1kg'
                              }
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                            <input
                              type="number"
                              min={1}
                              value={item.priceLocal}
                              onChange={(e) =>
                                setStarterProducts((prev) =>
                                  prev.map((p) =>
                                    p.id === item.id ? { ...p, priceLocal: e.target.value } : p
                                  )
                                )
                              }
                              placeholder={`Price (${currencySymbol.trim()})`}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-bold text-foreground focus:border-brand focus:outline-none"
                            />
                            <input
                              type="text"
                              value={item.serves}
                              onChange={(e) =>
                                setStarterProducts((prev) =>
                                  prev.map((p) =>
                                    p.id === item.id ? { ...p, serves: e.target.value } : p
                                  )
                                )
                              }
                              placeholder={isParty ? 'e.g. 8x8 ft' : 'e.g. 1kg / 6 pcs'}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                            {!isParty && (
                              <select
                                aria-label="Food type"
                                value={item.foodType}
                                onChange={(e) =>
                                  setStarterProducts((prev) =>
                                    prev.map((p) =>
                                      p.id === item.id
                                        ? {
                                            ...p,
                                            foodType: e.target.value as 'veg' | 'eggless' | 'non-veg',
                                          }
                                        : p
                                    )
                                  )
                                }
                                className="rounded-lg border border-border bg-background px-2 py-1.5 text-[11px] font-bold text-foreground"
                              >
                                <option value="veg">Veg</option>
                                <option value="eggless">Eggless</option>
                                <option value="non-veg">Non-Veg</option>
                              </select>
                            )}
                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                              <input
                                type="checkbox"
                                checked={item.showInShop}
                                onChange={(e) =>
                                  setStarterProducts((prev) =>
                                    prev.map((p) =>
                                      p.id === item.id
                                        ? { ...p, showInShop: e.target.checked }
                                        : p
                                    )
                                  )
                                }
                                className="size-3.5 accent-brand"
                              />
                              Shop
                            </label>
                            <button
                              type="button"
                              aria-label="Remove item"
                              onClick={() =>
                                setStarterProducts((prev) => prev.filter((p) => p.id !== item.id))
                              }
                              className="grid size-9 cursor-pointer place-items-center rounded-lg border border-rose-500/30 bg-rose-500/5 text-rose-600 hover:bg-rose-500/15"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 3: Secret Claim Passcode & Publish */}
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5">
                  {duplicatePhoneWarning && (
                    <div className="mb-4 rounded-xl border border-amber-500/50 bg-background p-3 text-xs">
                      <p className="flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="size-4 shrink-0" />
                        WhatsApp number already belongs to &ldquo;{duplicatePhoneWarning.existingName}&rdquo;
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        Double-check whether this baker already has a storefront before creating a second one.
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleCreateAndGenerateTransfer(undefined, true)}
                          className="min-h-[44px] sm:min-h-[38px] cursor-pointer rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          Yes, Create Second Store Anyway
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuplicatePhoneWarning(null)}
                          className="min-h-[44px] sm:min-h-[38px] cursor-pointer rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        3. Secret Transfer Key (8-char random code · Expires in 14 days)
                      </label>
                      <p className="mb-2 text-xs text-amber-900/80 dark:text-amber-200/80">
                        Share this code on WhatsApp (never put it in a URL). Once the owner claims the storefront, they can edit or add more {isParty ? 'event packages, photos & prices' : 'products, menu items & prices'} in Edit Storefront.
                      </p>
                      <div className="flex max-w-md flex-wrap gap-2 sm:flex-nowrap">
                        <input
                          type="text"
                          required
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="e.g. 7K4M9P2X"
                          className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-amber-500/40 bg-background px-3.5 py-2.5 font-mono text-base font-black uppercase tracking-widest text-foreground focus:border-amber-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setPasscode(generateTransferPasscode())}
                          className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/40 bg-background px-3 py-2 text-xs font-bold text-foreground hover:bg-amber-500/10"
                        >
                          <RefreshCw className="size-3.5" />
                          New Code
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-foreground shadow-lg transition-transform hover:scale-[1.01] hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
                    >
                      {submitting ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                      Create Store &amp; Generate Handover
                    </button>
                  </div>
                </div>
              </form>
            )
          )}

          {/* TAB 2: PENDING & CLAIMED TRANSFERS */}
          {activeTab === 'transfers' && (() => {
            const q = transferSearch.trim().toLowerCase();
            const filteredTransfers = enrichedTransfers.filter((t) => {
              if (transferStatusFilter === 'pending' && !(t.liveStatus === 'pending' && !t.isExpiredPending)) {
                return false;
              }
              if (transferStatusFilter === 'stale7d' && !t.isStale7d) return false;
              if (transferStatusFilter === 'expired' && !t.isExpiredPending) return false;
              if (transferStatusFilter === 'claimed' && t.liveStatus !== 'claimed') return false;
              if (transferStatusFilter === 'revoked' && t.liveStatus !== 'revoked') return false;
              if (q) {
                const hay = `${t.vendorName} ${t.vendorSlug} ${t.targetPhone}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });
            const transferTotalPages = Math.max(1, Math.ceil(filteredTransfers.length / TRANSFER_PAGE_SIZE));
            const safeTransferPage = Math.min(transferPage, transferTotalPages);
            const paginatedTransfers = filteredTransfers.slice(
              (safeTransferPage - 1) * TRANSFER_PAGE_SIZE,
              safeTransferPage * TRANSFER_PAGE_SIZE
            );

            return (
              <div className="space-y-3">
                {enrichedTransfers.length > 0 && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                      {(
                        [
                          { id: 'all', label: `All (${enrichedTransfers.length})` },
                          { id: 'pending', label: `Unclaimed (${pendingCount})` },
                          { id: 'stale7d', label: `Unclaimed 7+ days (${stale7dCount})` },
                          { id: 'expired', label: `Expired (${expiredCount})` },
                          { id: 'claimed', label: `Claimed (${claimedCount})` },
                          { id: 'revoked', label: `Revoked (${revokedCount})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setTransferStatusFilter(f.id);
                            setTransferPage(1);
                          }}
                          className={`min-h-[44px] sm:min-h-[38px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold ${
                            transferStatusFilter === f.id
                              ? 'bg-brand text-brand-foreground'
                              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={transferSearch}
                        onChange={(e) => {
                          setTransferSearch(e.target.value);
                          setTransferPage(1);
                        }}
                        placeholder="Search store or phone..."
                        className="min-h-[44px] sm:min-h-[38px] w-full rounded-xl border border-border bg-card py-2 pl-8 pr-3 text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {enrichedTransfers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border p-10 text-center">
                    <KeyRound className="mx-auto size-8 text-muted-foreground" />
                    <h3 className="mt-3 text-base font-bold text-foreground">
                      No store transfers yet
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Use &quot;Create &amp; Transfer Store&quot; to build a baker&apos;s storefront and generate a WhatsApp claim passcode.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('create')}
                      className="mt-4 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-foreground"
                    >
                      <Plus className="size-3.5" />
                      Create First Baker Store
                    </button>
                  </div>
                ) : filteredTransfers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                    No passcode transfers match your search or filter.
                  </div>
                ) : (
                  <>
                    {paginatedTransfers.map((t) => {
                      const vendor = t.liveVendor;
                      const bioHandle = vendor ? getVendorBioHandle(vendor) : t.vendorSlug;
                      const waMessage = buildHandoverWhatsAppMessage(
                        t.vendorName,
                        t.vendorSlug,
                        bioHandle,
                        t.targetPhone,
                        t.passcode
                      );
                      const waUrl = `https://wa.me/${normalizePhoneDigits(t.targetPhone)}?text=${encodeURIComponent(waMessage)}`;
                      const claimUrl = `${origin}/claim/${t.vendorSlug}`;
                      const isBusy = busyVendorId === t.vendorId;
                      const expiryInfo = t.expiryInfo;
                      const isExpiredPending = t.isExpiredPending;
                      const secretsVisible = Boolean(revealedTransferIds[t.vendorId]);

                      return (
                        <div
                          key={t.vendorId}
                          className="rounded-2xl border border-border bg-card p-3.5 transition-colors hover:border-brand/40 sm:p-4"
                        >
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="break-words text-sm font-extrabold text-foreground">
                                  {t.vendorName}
                                </h4>
                                {t.liveStatus === 'claimed' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                    <Check className="size-3" />
                                    Claimed &amp; Owned by Baker
                                  </span>
                                ) : t.liveStatus === 'revoked' ? (
                                  <span className="rounded-full bg-neutral-500/15 px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                                    Revoked
                                  </span>
                                ) : isExpiredPending ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                                    <AlertTriangle className="size-3" />
                                    Expired
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                    <KeyRound className="size-3" />
                                    Created by FindMyBites · Not yet claimed
                                  </span>
                                )}
                                {t.isStale7d && (
                                  <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-extrabold text-orange-800 dark:text-orange-300">
                                    Unclaimed {t.ageDays}d
                                  </span>
                                )}
                                {expiryInfo.dateLabel && t.liveStatus !== 'claimed' && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      isExpiredPending
                                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                        : 'bg-muted text-muted-foreground'
                                    }`}
                                  >
                                    <Clock className="size-2.5" />
                                    {expiryInfo.expired
                                      ? `Expired ${expiryInfo.dateLabel}`
                                      : `Expires ${expiryInfo.dateLabel}${
                                          t.liveStatus === 'pending' && expiryInfo.daysLeft > 0
                                            ? ` (${expiryInfo.daysLeft}d left)`
                                            : ''
                                        }`}
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                                <span>
                                  Phone:{' '}
                                  <strong className="font-mono text-foreground">
                                    {secretsVisible ? `+${t.targetPhone}` : maskPhone(t.targetPhone)}
                                  </strong>
                                </span>
                                <span>
                                  Secret Key:{' '}
                                  <strong className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-amber-900 dark:text-amber-200">
                                    {secretsVisible
                                      ? formatDisplayPasscode(t.passcode)
                                      : maskSecretCode(t.passcode)}
                                  </strong>
                                </span>
                                <span>
                                  Created: <strong className="text-foreground">{t.createdAt}</strong>
                                </span>
                                {t.liveStatus === 'claimed' ? (
                                  <span>
                                    Claimed:{' '}
                                    <strong className="text-emerald-700 dark:text-emerald-300">
                                      {t.claimedAt || t.updatedAt}
                                    </strong>
                                    {t.claimedByUid ? (
                                      <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                                        (UID …{t.claimedByUid.slice(-6)})
                                      </span>
                                    ) : null}
                                  </span>
                                ) : (
                                  <span>
                                    Expiry:{' '}
                                    <strong
                                      className={
                                        isExpiredPending
                                          ? 'text-rose-700 dark:text-rose-300'
                                          : 'text-foreground'
                                      }
                                    >
                                      {expiryInfo.dateLabel || 'Not set'}
                                    </strong>
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedTransferIds((prev) => ({
                                      ...prev,
                                      [t.vendorId]: !prev[t.vendorId],
                                    }))
                                  }
                                  className="min-h-[28px] cursor-pointer rounded border border-border bg-background px-2 py-0.5 text-[10px] font-bold text-foreground hover:border-brand"
                                >
                                  {secretsVisible ? 'Hide Phone & Key' : 'Show Phone & Key'}
                                </button>
                                {vendor && (
                                  <span>
                                    Products: <strong className="text-foreground">{vendor.products.length}</strong>
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {t.liveStatus === 'pending' && !isExpiredPending && (
                                <>
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() =>
                                      void adminLogHandoverSent(t.vendorId, t.vendorName, 'whatsapp')
                                    }
                                    className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                                  >
                                    <MessageCircle className="size-3.5" />
                                    Send WhatsApp
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      copyText(waMessage, `wamsg-${t.vendorId}`, 'WhatsApp handover message');
                                      void adminLogHandoverSent(t.vendorId, t.vendorName, 'copy');
                                    }}
                                    className="inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-[#25D366]/20 dark:text-emerald-300"
                                  >
                                    {copiedKey === `wamsg-${t.vendorId}` ? (
                                      <Check className="size-3" />
                                    ) : (
                                      <Copy className="size-3" />
                                    )}
                                    Copy WhatsApp Msg
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyText(claimUrl, `link-${t.vendorId}`, 'Claim link')}
                                    className="inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-semibold hover:border-brand"
                                  >
                                    <Copy className="size-3" />
                                    Claim Link
                                  </button>
                                </>
                              )}
                              {t.liveStatus !== 'claimed' && (
                                <>
                                  {confirmRegenerateId === t.vendorId ? (
                                    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs font-bold">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          await handleRegeneratePasscode(t);
                                          setConfirmRegenerateId(null);
                                        }}
                                        className="min-h-[44px] sm:min-h-[32px] cursor-pointer rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                                      >
                                        Confirm New Key
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRegenerateId(null)}
                                        className="min-h-[44px] sm:min-h-[32px] cursor-pointer px-2 text-[11px] text-foreground"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setConfirmRevokeId(null);
                                        setConfirmRegenerateId(t.vendorId);
                                      }}
                                      title="Issue a new passcode, revoke the old one, and reset expiry to 14 days"
                                      className={`inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-55 ${
                                        isExpiredPending || t.liveStatus === 'revoked'
                                          ? 'bg-brand text-brand-foreground hover:bg-brand-hover'
                                          : 'border border-border bg-background text-foreground hover:border-brand'
                                      }`}
                                    >
                                      <RefreshCw className={`size-3 ${isBusy ? 'animate-spin' : ''}`} />
                                      Regenerate
                                    </button>
                                  )}
                                </>
                              )}
                              {t.liveStatus === 'pending' && (
                                <>
                                  {confirmRevokeId === t.vendorId ? (
                                    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs font-bold">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          await handleRevoke(t);
                                          setConfirmRevokeId(null);
                                        }}
                                        className="min-h-[44px] sm:min-h-[32px] cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                                      >
                                        Confirm Revoke
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRevokeId(null)}
                                        className="min-h-[44px] sm:min-h-[32px] cursor-pointer px-2 text-[11px] text-foreground"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setConfirmRegenerateId(null);
                                        setConfirmRevokeId(t.vendorId);
                                      }}
                                      className="inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300 disabled:opacity-50"
                                    >
                                      Revoke
                                    </button>
                                  )}
                                </>
                              )}
                              {vendor && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onEditVendor(vendor);
                                  }}
                                  className="inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-bold hover:border-brand"
                                >
                                  <Edit3 className="size-3" />
                                  Edit Products
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {transferTotalPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
                        <span className="text-muted-foreground">
                          Showing {(safeTransferPage - 1) * TRANSFER_PAGE_SIZE + 1}–
                          {Math.min(safeTransferPage * TRANSFER_PAGE_SIZE, filteredTransfers.length)} of{' '}
                          {filteredTransfers.length} transfers
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safeTransferPage <= 1}
                            onClick={() => setTransferPage((p) => Math.max(1, p - 1))}
                            className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
                          >
                            <ChevronLeft className="size-3.5" />
                            Prev
                          </button>
                          <span className="px-2 font-mono font-bold">
                            {safeTransferPage} / {transferTotalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeTransferPage >= transferTotalPages}
                            onClick={() => setTransferPage((p) => Math.min(transferTotalPages, p + 1))}
                            className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
                          >
                            Next
                            <ChevronRight className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {/* TAB 5: SEO & GOOGLE RANKING MANAGER */}
          {activeTab === 'seo' && (
            <AdminSeoManagerTab
              adminUser={adminUser}
              siteSettings={siteSettings}
              allCloudVendors={cloudVendors}
              allCatalogVendors={allCatalogVendors}
              onNavigateSeoPath={(path) => {
                onClose();
                onNavigateSeoPath(path);
              }}
              onToast={onToast}
            />
          )}

          {/* TAB 6: REVIEWS, BOOKINGS & EVENT LEADS MODERATION */}
          {activeTab === 'moderation' && (
            <AdminModerationTab
              reviews={reviews}
              bookings={bookings}
              eventRequests={eventRequests}
              allCatalogVendors={allCatalogVendors}
              currency={currency}
              onToast={onToast}
            />
          )}

          {/* TAB 2B: HYDERABAD CHRISTMAS LUNCH & DINNER MENU MANAGER */}
          {activeTab === 'christmas-menu' && (
            <AdminChristmasMenuTab
              adminUser={adminUser}
              cloudChristmasDishes={cloudChristmasDishes}
              onToast={onToast}
            />
          )}

          {/* TAB 2C: SELF-OWNED BOX & BITE CORPORATE GIFTING CATALOG */}
          {activeTab === 'box-and-bite' && (
            <AdminBoxBiteTab
              cloudProducts={cloudBoxBiteProducts}
              cloudBuilderItems={cloudBoxBiteBuilderItems}
              onPreviewStorefront={onPreviewBoxAndBite}
              onToast={onToast}
            />
          )}

          {/* TAB: OUTREACH DM TEMPLATES */}
          {activeTab === 'outreach' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-border bg-muted/30 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-base font-extrabold text-foreground">
                      <Send className="size-4 text-brand" aria-hidden="true" />
                      Vendor Outreach Templates
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Fill in the fields below or pick an existing vendor to auto-fill their live views and WhatsApp clicks. All 3 templates update live.
                    </p>
                  </div>
                  {(outreachVendorId || outreachName || outreachSpecialty || outreachViews || outreachClicks) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOutreachVendorId('');
                        setOutreachName('');
                        setOutreachSpecialty('');
                        setOutreachViews('');
                        setOutreachClicks('');
                      }}
                      className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:border-brand hover:text-foreground"
                    >
                      Reset Fields
                    </button>
                  )}
                </div>

                {/* Optional Vendor Picker to Pre-Fill Template 3 Metrics */}
                <div className="mt-4">
                  <label
                    htmlFor="outreach-vendor-select"
                    className="block text-[11px] font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    Pre-fill from existing vendor (Optional — loads Views &amp; WhatsApp Clicks)
                  </label>
                  <select
                    id="outreach-vendor-select"
                    value={outreachVendorId}
                    onChange={(e) => handleSelectOutreachVendor(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                  >
                    <option value="">— Type manually (new prospect) —</option>
                    {outreachVendorOptions.map((v) => {
                      const m = metricsByVendorId.get(v.id);
                      const viewsCount = m?.views ?? 0;
                      const clicksCount = m?.whatsappClicks ?? 0;
                      return (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.city} · {v.category}) — {viewsCount} views / {clicksCount} clicks
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Primary Inputs: {Name} and {Specialty} */}
                <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="outreach-name"
                      className="block text-xs font-bold text-foreground"
                    >
                      {'{Name}'}
                    </label>
                    <input
                      id="outreach-name"
                      type="text"
                      value={outreachName}
                      onChange={(e) => setOutreachName(e.target.value)}
                      placeholder="e.g. Priya / Sweet Crumb Bakery"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="outreach-specialty"
                      className="block text-xs font-bold text-foreground"
                    >
                      {'{Specialty}'}
                    </label>
                    <input
                      id="outreach-specialty"
                      type="text"
                      value={outreachSpecialty}
                      onChange={(e) => setOutreachSpecialty(e.target.value)}
                      placeholder="e.g. custom bento cakes & Christmas hampers"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                {/* Optional Template 3 Inputs: {Views} and {Clicks} */}
                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="outreach-views"
                      className="block text-xs font-bold text-foreground"
                    >
                      {'{Views}'}{' '}
                      <span className="font-normal text-muted-foreground">
                        (Optional — for Template 3)
                      </span>
                    </label>
                    <input
                      id="outreach-views"
                      type="number"
                      min={0}
                      value={outreachViews}
                      onChange={(e) => setOutreachViews(e.target.value)}
                      placeholder="e.g. 142"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="outreach-clicks"
                      className="block text-xs font-bold text-foreground"
                    >
                      {'{Clicks}'}{' '}
                      <span className="font-normal text-muted-foreground">
                        (Optional — for Template 3)
                      </span>
                    </label>
                    <input
                      id="outreach-clicks"
                      type="number"
                      min={0}
                      value={outreachClicks}
                      onChange={(e) => setOutreachClicks(e.target.value)}
                      placeholder="e.g. 28"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 3 Live Message Template Cards */}
              <div className="grid grid-cols-1 gap-4">
                {outreachTemplates.map((tpl) => {
                  const isCopied = copiedOutreachId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wide text-brand">
                              {tpl.badge}
                            </span>
                            <h4 className="text-sm font-extrabold text-foreground">{tpl.title}</h4>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{tpl.subtitle}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyOutreachTemplate(tpl.id, tpl.title, tpl.body)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                            isCopied
                              ? 'bg-emerald-600 text-white'
                              : 'bg-brand text-brand-foreground hover:bg-brand-hover'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="size-3.5" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="size-3.5" aria-hidden="true" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3.5 text-sm leading-relaxed text-foreground whitespace-pre-wrap select-all">
                        {tpl.body}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 7: CAMPAIGNS & GLOBAL SITE CONTROLS */}
          {activeTab === 'campaigns' && (
            <AdminCampaignsTab
              adminUser={adminUser}
              siteSettings={siteSettings}
              onToast={onToast}
            />
          )}

          {/* TAB 8: FOOD LOYALTY, PRICING, GST BILLING & RESELLER CONSOLE */}
          {loyaltyEnabled && activeTab === 'loyalty' && (
            <AdminLoyaltyConsoleTab
              adminUser={adminUser}
              vendors={allCatalogVendors}
              onToast={onToast}
            />
          )}
        </div>
      </div>
    </div>
  );
}
