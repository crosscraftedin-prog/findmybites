import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Crown,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Globe2,
  ImagePlus,
  Instagram,
  Link2,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  QrCode,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  BALLOON_COLOR_PRESETS,
  BALLOON_COLOR_QUICK_PACKS,
  BUILDER_PRESET_OPTIONS,
  BillingCycle,
  BioTheme,
  BookingEnquiry,
  BuilderPresetId,
  CAKE_WEIGHT_PRESETS,
  COUNTRY_REGION_LABEL,
  CURRENCIES,
  CUSTOM_BUILDER_MODES,
  CloudVendorMetric,
  CurrencyCode,
  CustomBuilderMode,
  DEFAULT_COMMISSION_POLICY_TEXT,
  DEFAULT_ORDERING_TIME_SLOTS,
  EventRequest,
  FESTIVAL_PREORDER_OPTIONS,
  FOOD_CATEGORIES,
  FestivalPreorderName,
  PARTY_CATEGORIES,
  PRODUCT_DIETARY_OPTIONS,
  PRODUCT_UNIT_OPTIONS,
  PlanTier,
  ProductFoodType,
  ProductUnitType,
  SAAS_PLANS,
  STARTING_PRICE_UNIT_OPTIONS,
  STATES_BY_COUNTRY,
  Vendor,
  VendorBioLink,
  VendorOrderingConfig,
  VendorProduct,
  VendorProductVariant,
  VendorPromoCode,
  buildFoundingWaitlistWhatsAppUrl,
  formatMoney,
  formatPlanPrice,
  formatProductServesLabel,
  getBalloonColorSwatchHex,
  getBusinessPlan,
  getCustomBuilderModeConfig,
  getEffectiveProductColorOptions,
  getVendorBioHandle,
  getVendorStartingPriceUnit,
  isBalloonDecorProduct,
  isPaidPlanTier,
  isValidStartingPriceLabel,
  planTierRank,
  localToUsd,
  parseProductUnitFromServes,
  suggestBuilderModeForCategory,
  usdToLocal,
} from '../data/vendors';
import {
  ShopItemType,
  getProductShopEligibility,
  getVendorShopVisibility,
  hasRealProductPhoto,
  inferProductItemType,
  isCateringOrLiveCounterVendor,
  resolveProductShowInShop,
} from '../utils/shopVisibility';
import {
  acceptMyVendorLeadTermsInCloud,
  deleteVendorInCloud,
  generateProductCopyWithAi,
  generateStoreBioWithAi,
  refreshCloudVendors,
  submitEventQuoteInCloud,
  subscribeVendorMetric,
  updateBookingStatusInCloud,
  updateVendorInCloud,
} from '../services/firestoreService';
import { requestBrowserGpsLocation } from '../utils/geolocation';
import {
  compressDataUrlImage,
  compressImageFile,
  extractGoogleMapsUrl,
  resolveCoordsFromMapsLink,
} from '../utils/imageUpload';
import {
  FREE_PLAN_MAX_PRODUCTS,
  isValidUpiId,
  normalizeWhatsAppNumber,
} from '../utils/vendorValidation';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  isBoilerplateDescription,
} from '../utils/vendorCatalogRules';
import {
  findPhoneOrContactMatch,
  formatVendorContactBlockMessage,
  validateVendorLeadModeContactText,
} from '../utils/contactFilter';
import { RazorpaySubscriptionModal } from './RazorpaySubscriptionModal';
import { FoodTypeBadge, FoodTypeIcon } from './FoodTypeBadge';
import { PromoCardModal } from './PromoCardModal';
import { QrPosterModal } from './QrPosterModal';
import { StateCoveragePicker } from './StateCoveragePicker';
import { VendorGoogleToolkit } from './VendorGoogleToolkit';
import { VendorLeadsInbox } from './VendorLeadsInbox';
import {
  OrderWorkspaceViewMode,
  VendorKitchenBoardView,
} from './VendorKitchenBoardView';
import {
  CURATED_STOREFRONT_ACCENTS,
  extractDominantBrandColorFromImage,
  normalizeHexColor,
} from '../utils/brandColorExtractor';
import { BusinessLoyaltyHubTab } from './loyalty/BusinessLoyaltyHubTab';
import { VendorStampCardTab } from './stamps/VendorStampCardTab';
import type { LeadUnlockMode, PlatformLead } from '../data/leads';
import { fetchVendorPlatformLeads } from '../services/leadsService';
import { formatUserDisplayLabel } from '../firebase';

interface VendorDashboardModalProps {
  isOpen: boolean;
  user: User | null;
  isAdmin?: boolean;
  myVendors: Vendor[];
  vendorLeads: BookingEnquiry[];
  openEventRequests: EventRequest[];
  currency: CurrencyCode;
  razorpayLive?: boolean;
  loyaltyEnabled?: boolean;
  stampCardsEnabled?: boolean;
  leadModeMasterEnabled?: boolean;
  businessPhone?: string;
  commissionPolicyText?: string;
  initialEditVendorId?: string | null;
  onClearInitialEdit?: () => void;
  initialTab?: 'storefronts' | 'stamp-card' | 'loyalty' | 'growth' | 'board' | 'leads' | null;
  onClearInitialTab?: () => void;
  onNewLeadCountChange?: (count: number) => void;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenListModal: (plan?: PlanTier) => void;
  onOpenVendorWebsite: (vendor: Vendor) => void;
  onOpenPublicOutlet?: (slug: string) => void;
  onOpenBioLink?: (vendor: Vendor) => void;
  onOpenPricingKit?: () => void;
  onOpenGrowthHub?: () => void;
  onOpenLegalPolicy?: (tab: 'terms' | 'privacy' | 'refunds', sectionId?: string) => void;
  onTrackShare?: (vendorId: string) => void;
  onNotify: (msg: string) => void;
}

function StoreOnboardingChecklist({
  vendor,
  onEditStore,
  onAddProduct,
  onOpenQr,
  onShared,
}: {
  vendor: Vendor;
  onEditStore: () => void;
  onAddProduct: () => void;
  onOpenQr: () => void;
  onShared: (vendorId: string) => void;
}) {
  const storageKey = `fmb_store_shared_${vendor.id}`;
  const igBioKey = `fmb_opt_ig_bio_${vendor.id}`;
  const gbpKey = `fmb_opt_gbp_${vendor.id}`;
  const hideOptionalKey = `fmb_opt_checklist_hidden_${vendor.id}`;

  const readFlag = (key: string): boolean => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  };
  const writeFlag = (key: string, val: boolean) => {
    try {
      if (val) window.localStorage.setItem(key, '1');
      else window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  };

  const [sharedDone, setSharedDone] = useState<boolean>(() => readFlag(storageKey));
  const [igBioDone, setIgBioDone] = useState<boolean>(() => readFlag(igBioKey));
  const [gbpDone, setGbpDone] = useState<boolean>(() => readFlag(gbpKey));
  const [optionalDismissed, setOptionalDismissed] = useState<boolean>(() =>
    readFlag(hideOptionalKey)
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBioLink, setCopiedBioLink] = useState(false);
  const [copiedGbpLink, setCopiedGbpLink] = useState(false);

  const hasCustomPhoto = Boolean(
    vendor.image &&
      !vendor.image.startsWith('/src/assets/images/') &&
      !vendor.image.includes('cat-bakers.png')
  );
  const hasThreeProducts = vendor.products.length >= 3;
  const hasValidWhatsApp = normalizeWhatsAppNumber(vendor.whatsappNumber, vendor.country).ok;

  const completedCount =
    (hasCustomPhoto ? 1 : 0) +
    (hasThreeProducts ? 1 : 0) +
    (hasValidWhatsApp ? 1 : 0) +
    (sharedDone ? 1 : 0);
  const optionalDoneCount = (igBioDone ? 1 : 0) + (gbpDone ? 1 : 0);

  if (completedCount === 4 && (optionalDoneCount === 2 || optionalDismissed)) return null;

  const origin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://www.findmybites.com';
  const liveUrl = `${origin}/v/${vendor.slug}`;
  const bioLinkUrl = vendor.bioHandle ? `${origin}/@${vendor.bioHandle}` : liveUrl;
  const waShareHref = `https://wa.me/?text=${encodeURIComponent(
    `Hi! Order fresh from ${vendor.name} (${vendor.area || vendor.city}) on FindMyBites!\n${liveUrl}`
  )}`;

  const markShared = () => {
    setSharedDone(true);
    writeFlag(storageKey, true);
    onShared(vendor.id);
  };

  const toggleIgBio = () => {
    const next = !igBioDone;
    setIgBioDone(next);
    writeFlag(igBioKey, next);
  };

  const toggleGbp = () => {
    const next = !gbpDone;
    setGbpDone(next);
    writeFlag(gbpKey, next);
  };

  const dismissOptional = () => {
    setOptionalDismissed(true);
    writeFlag(hideOptionalKey, true);
  };

  return (
    <div className="mt-3 rounded-xl border border-brand-border/70 bg-brand-soft/25 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-foreground">
            Store Setup Checklist · {completedCount}/4 done
          </p>
          <p className="text-[11px] text-muted-foreground">
            {completedCount < 4
              ? 'Complete these 4 quick steps so Hyderabad customers trust & order from your page faster.'
              : 'Core setup complete! Try these optional steps to bring more customers from Instagram & Google.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${(completedCount / 4) * 100}%` }}
            />
          </div>
          {completedCount === 4 && (
            <button
              type="button"
              onClick={dismissOptional}
              className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              Hide
            </button>
          )}
        </div>
      </div>

      {completedCount < 4 && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <CheckCircle2
                className={`size-4 shrink-0 ${hasCustomPhoto ? 'text-emerald-500' : 'text-muted-foreground/40'}`}
              />
              Add your own cover photo
            </span>
            {!hasCustomPhoto && (
              <button
                type="button"
                onClick={onEditStore}
                className="shrink-0 cursor-pointer rounded-md bg-brand-soft px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
              >
                Upload
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <CheckCircle2
                className={`size-4 shrink-0 ${hasThreeProducts ? 'text-emerald-500' : 'text-muted-foreground/40'}`}
              />
              Add 3+ products ({Math.min(vendor.products.length, 3)}/3)
            </span>
            {!hasThreeProducts && (
              <button
                type="button"
                onClick={onAddProduct}
                className="shrink-0 cursor-pointer rounded-md bg-brand-soft px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
              >
                + Add
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <CheckCircle2
                className={`size-4 shrink-0 ${hasValidWhatsApp ? 'text-emerald-500' : 'text-amber-500'}`}
              />
              Confirm WhatsApp number
            </span>
            {!hasValidWhatsApp && (
              <button
                type="button"
                onClick={onEditStore}
                className="shrink-0 cursor-pointer rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-500 hover:text-white dark:text-amber-300"
              >
                Fix
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <CheckCircle2
                className={`size-4 shrink-0 ${sharedDone ? 'text-emerald-500' : 'text-muted-foreground/40'}`}
              />
              Share link &amp; QR poster
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(liveUrl);
                  setCopiedLink(true);
                  markShared();
                  window.setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="cursor-pointer rounded-md border border-border px-2 py-1 text-[10px] font-bold text-foreground hover:border-brand"
              >
                {copiedLink ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => {
                  markShared();
                  onOpenQr();
                }}
                className="cursor-pointer rounded-md border border-border px-2 py-1 text-[10px] font-bold text-foreground hover:border-brand"
              >
                QR
              </button>
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={markShared}
                className="rounded-md bg-[#25D366] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#1ebe5d]"
              >
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Optional Discovery Steps */}
      <div className="mt-3 border-t border-border/60 pt-2.5">
        <p className="mb-2 text-[11px] font-bold text-muted-foreground">
          Optional growth steps ({optionalDoneCount}/2)
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-card px-3 py-2 text-xs">
            <button
              type="button"
              onClick={toggleIgBio}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-semibold text-foreground"
            >
              <CheckCircle2
                className={`size-4 shrink-0 ${igBioDone ? 'text-emerald-500' : 'text-muted-foreground/40'}`}
              />
              <span>
                Add your FindMyBites link to your Instagram bio{' '}
                <span className="font-normal text-muted-foreground">(Optional)</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(bioLinkUrl);
                setCopiedBioLink(true);
                window.setTimeout(() => setCopiedBioLink(false), 2000);
              }}
              className="shrink-0 cursor-pointer rounded-md border border-border px-2 py-1 text-[10px] font-bold text-foreground hover:border-brand"
            >
              {copiedBioLink ? 'Copied' : 'Copy link'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-card px-3 py-2 text-xs">
            <button
              type="button"
              onClick={toggleGbp}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-semibold text-foreground"
            >
              <CheckCircle2
                className={`size-4 shrink-0 ${gbpDone ? 'text-emerald-500' : 'text-muted-foreground/40'}`}
              />
              <span>
                Create your own Google Business Profile and use your FindMyBites page as the website{' '}
                <span className="font-normal text-muted-foreground">(Optional)</span>
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(liveUrl);
                  setCopiedGbpLink(true);
                  window.setTimeout(() => setCopiedGbpLink(false), 2000);
                }}
                className="cursor-pointer rounded-md border border-border px-2 py-1 text-[10px] font-bold text-foreground hover:border-brand"
              >
                {copiedGbpLink ? 'Copied' : 'Copy URL'}
              </button>
              <a
                href="https://business.google.com/create"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md bg-brand-soft px-2 py-1 text-[10px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
              >
                Open
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StorefrontAnalyticsStrip({
  vendor,
  currency,
  razorpayLive = false,
  businessPhone,
  commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT,
  onUpgradePlan,
}: {
  vendor: Vendor;
  currency: CurrencyCode;
  razorpayLive?: boolean;
  businessPhone?: string;
  commissionPolicyText?: string;
  onUpgradePlan: (vendor: Vendor, plan: PlanTier) => void;
}) {
  const [metric, setMetric] = useState<CloudVendorMetric>({
    vendorId: vendor.id,
    views: 0,
    whatsappClicks: 0,
    shares: 0,
  });

  useEffect(() => {
    const unsub = subscribeVendorMetric(vendor.id, setMetric);
    return () => unsub();
  }, [vendor.id]);

  const conversion =
    metric.views > 0 ? Math.min(100, Math.round((metric.whatsappClicks / metric.views) * 100)) : 0;
  const businessPlan = getBusinessPlan();

  return (
    <div className="mt-4 space-y-2.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-2.5">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
            <Eye className="size-3 text-brand" aria-hidden="true" />
            Views
          </p>
          <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground">{metric.views}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-2.5">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
            <MessageCircle className="size-3 text-[#25D366]" aria-hidden="true" />
            WA Clicks
          </p>
          <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground">
            {metric.whatsappClicks}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-2.5">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
            <Share2 className="size-3 text-brand" aria-hidden="true" />
            Story/QR
          </p>
          <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground">{metric.shares}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-2.5">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
            <BarChart3 className="size-3 text-amber-500" aria-hidden="true" />
            Lead Rate
          </p>
          <p className="mt-0.5 font-mono text-lg font-extrabold text-foreground">{conversion}%</p>
        </div>
      </div>

      {vendor.planTier === 'free' && (() => {
        const cafePlan = SAAS_PLANS.find((p) => p.id === 'pro') ?? businessPlan;
        return (
        <div className="space-y-2 rounded-xl border border-brand-border bg-brand-soft/45 px-3.5 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-foreground">
              <Crown className="mr-1 inline size-3.5 text-brand" aria-hidden="true" />
              {razorpayLive ? (
                <>
                  Upgrade to <strong>Business Plan</strong> (
                  <strong>{formatPlanPrice(businessPlan, currency, 'monthly')}/mo</strong> ·{' '}
                  <strong>{formatPlanPrice(businessPlan, currency, 'annual')}/yr</strong>) or{' '}
                  <strong>Cafe &amp; Shop Plan</strong> (
                  <strong>{formatPlanPrice(cafePlan, currency, 'monthly')}/mo</strong> ·{' '}
                  <strong>{formatPlanPrice(cafePlan, currency, 'annual')}/yr</strong> with Digital Stamp Cards).
                </>
              ) : (
                <>
                  <strong>Business Plan</strong> (Founding ₹{businessPlan.foundingMonthlyInr ?? 199}/mo) or{' '}
                  <strong>Cafe &amp; Shop Plan</strong> (Founding ₹{cafePlan.foundingMonthlyInr ?? 249}/mo with Digital Stamp Cards) — first 50 stores shared. Payments opening soon.
                </>
              )}
            </span>
            {razorpayLive ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpgradePlan(vendor, 'business')}
                  className="cursor-pointer rounded-lg bg-brand px-3 py-1 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover"
                >
                  Upgrade to Business
                </button>
                <button
                  type="button"
                  onClick={() => onUpgradePlan(vendor, 'pro')}
                  className="cursor-pointer rounded-lg border border-brand bg-background px-3 py-1 text-[11px] font-bold text-brand hover:bg-brand-soft"
                >
                  Cafe &amp; Shop Plan
                </button>
              </div>
            ) : (
              <a
                href={buildFoundingWaitlistWhatsAppUrl(businessPhone, 'business')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle className="size-3" aria-hidden="true" />
                Join the Founding waitlist
              </a>
            )}
          </div>
          <ul className="grid grid-cols-1 gap-1 border-t border-brand-border/50 pt-2 text-[11px] text-foreground/90 sm:grid-cols-2">
            {businessPlan.features.map((feat) => (
              <li key={feat} className="flex items-start gap-1.5">
                <Check className="mt-0.5 size-3 shrink-0 text-brand" aria-hidden="true" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-muted-foreground">{commissionPolicyText}</p>
        </div>
        );
      })()}
    </div>
  );
}

export function VendorDashboardModal({
  isOpen,
  user,
  isAdmin = false,
  myVendors,
  vendorLeads,
  openEventRequests,
  currency,
  razorpayLive = false,
  loyaltyEnabled = false,
  stampCardsEnabled = false,
  leadModeMasterEnabled = true,
  businessPhone,
  commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT,
  initialEditVendorId,
  onClearInitialEdit,
  initialTab = null,
  onClearInitialTab,
  onNewLeadCountChange,
  onClose,
  onSignIn,
  onSignOut,
  onOpenListModal,
  onOpenVendorWebsite,
  onOpenPublicOutlet,
  onOpenBioLink,
  onOpenPricingKit,
  onOpenGrowthHub,
  onOpenLegalPolicy,
  onTrackShare,
  onNotify,
}: VendorDashboardModalProps) {
  const isRootAdminUser = Boolean(isAdmin);
  const foundingWaitlistHref = buildFoundingWaitlistWhatsAppUrl(businessPhone);
  const showStampCardTab = stampCardsEnabled && myVendors.length > 0;
  const [tab, setTab] = useState<
    'storefronts' | 'stamp-card' | 'loyalty' | 'growth' | 'board' | 'leads'
  >('storefronts');
  const [stampQrPoster, setStampQrPoster] = useState<{
    rewardText: string;
    cardName?: string;
  } | null>(null);
  const [leadsSubTab, setLeadsSubTab] = useState<'quotes' | 'orders'>('quotes');
  const [platformLeads, setPlatformLeads] = useState<PlatformLead[]>([]);
  const [platformLeadUnlockMode, setPlatformLeadUnlockMode] =
    useState<LeadUnlockMode>('free_for_all');
  const [platformLeadsLoading, setPlatformLeadsLoading] = useState(false);
  const [serverLeadTermsRequired, setServerLeadTermsRequired] = useState(false);
  const [acceptingLeadTerms, setAcceptingLeadTerms] = useState(false);
  const [leadTermsError, setLeadTermsError] = useState<string | null>(null);
  const [localLeadTermsAccepted, setLocalLeadTermsAccepted] = useState(false);
  const [didAutoFocusNewLeads, setDidAutoFocusNewLeads] = useState(false);
  const [addingProductForId, setAddingProductForId] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [confirmDeleteProdKey, setConfirmDeleteProdKey] = useState<string | null>(null);
  const [confirmDeleteVendorId, setConfirmDeleteVendorId] = useState<string | null>(null);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [editSection, setEditSection] = useState<'basics' | 'photos' | 'delivery' | 'more'>('basics');
  const [moreToolsVendorId, setMoreToolsVendorId] = useState<string | null>(null);
  const [copiedStoreId, setCopiedStoreId] = useState<string | null>(null);

  // Add / Edit product state
  const [prodName, setProdName] = useState('');
  const [prodUnitQty, setProdUnitQty] = useState('1');
  const [prodUnitType, setProdUnitType] = useState<ProductUnitType>('kg');
  const [prodServes, setProdServes] = useState('1 kg');
  const [prodFoodType, setProdFoodType] = useState<ProductFoodType | ''>('');
  const [prodDietaryTags, setProdDietaryTags] = useState<string[]>([]);
  const [prodColorOptions, setProdColorOptions] = useState<string[]>([]);
  const [prodDisableColorSelector, setProdDisableColorSelector] = useState(false);
  const [prodCustomColorInput, setProdCustomColorInput] = useState('');
  const [prodPriceLocal, setProdPriceLocal] = useState(usdToLocal(40, currency));
  const [prodDesc, setProdDesc] = useState('');
  const [prodImage, setProdImage] = useState('');
  const [prodMenuSection, setProdMenuSection] = useState('');
  const [prodAdvanceHours, setProdAdvanceHours] = useState('');
  const [prodBuilderSection, setProdBuilderSection] = useState('');
  const [prodBuilderPresets, setProdBuilderPresets] = useState<BuilderPresetId[]>([]);
  const [prodVariants, setProdVariants] = useState<
    Array<{ id: string; label: string; priceLocal: string; serves: string }>
  >([]);
  const [prodIsPackage, setProdIsPackage] = useState(false);
  const [prodIncludedItemsText, setProdIncludedItemsText] = useState('');
  const [prodMinOrderQty, setProdMinOrderQty] = useState('');
  const [prodDishPickerSearch, setProdDishPickerSearch] = useState('');
  const [prodItemType, setProdItemType] = useState<ShopItemType>('product');
  const [prodShowInShop, setProdShowInShop] = useState(true);
  const [prodListFilter, setProdListFilter] = useState<
    'all' | 'in_shop' | 'not_in_shop' | 'missing_photo' | 'packages' | 'items'
  >('all');
  const [selectedProductIdsByVendor, setSelectedProductIdsByVendor] = useState<
    Record<string, string[]>
  >({});

  // Storefront full editor state
  const [editSaveError, setEditSaveError] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editOwnerPhoto, setEditOwnerPhoto] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editExtraCategories, setEditExtraCategories] = useState<string[]>([]);
  const [editTagline, setEditTagline] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editPromoBanner, setEditPromoBanner] = useState('');
  const [editChristmasSpecial, setEditChristmasSpecial] = useState(false);
  const [editChristmasOffer, setEditChristmasOffer] = useState('');
  const [editCustomBuilderEnabled, setEditCustomBuilderEnabled] = useState(false);
  const [editCustomBuilderMode, setEditCustomBuilderMode] = useState<CustomBuilderMode>('snackbox');
  const [editCustomBuilderMinQty, setEditCustomBuilderMinQty] = useState(10);
  const [editCustomBuilderPackagingLocal, setEditCustomBuilderPackagingLocal] = useState(0);
  const [editBioHandle, setEditBioHandle] = useState('');
  const [editBioTheme, setEditBioTheme] = useState<BioTheme>('saffron');
  const [editInstagram, setEditInstagram] = useState('');
  const [editGoogleMapsUrl, setEditGoogleMapsUrl] = useState('');
  const [editGoogleReviewUrl, setEditGoogleReviewUrl] = useState('');
  const [editCustomLinks, setEditCustomLinks] = useState<VendorBioLink[]>([]);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkBadge, setNewLinkBadge] = useState('');
  const [editPlanTier, setEditPlanTier] = useState<PlanTier>('free');
  const [editBillingCycle, setEditBillingCycle] = useState<BillingCycle>('monthly');
  const [razorpayBillingVendor, setRazorpayBillingVendor] = useState<Vendor | null>(null);
  const [razorpayBillingPlanTier, setRazorpayBillingPlanTier] = useState<'business' | 'pro' | undefined>(
    undefined
  );
  const [razorpayBillingCycle, setRazorpayBillingCycle] = useState<BillingCycle>('monthly');
  const [editLogo, setEditLogo] = useState('');
  const [editBrandAccentColor, setEditBrandAccentColor] = useState('');
  const [extractingBrandColor, setExtractingBrandColor] = useState(false);
  const [orderWorkspaceMode, setOrderWorkspaceMode] = useState<OrderWorkspaceViewMode>('board');
  const [editCover, setEditCover] = useState('');
  const [editGallery, setEditGallery] = useState<string[]>([]);
  const [editState, setEditState] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editCustomCityMode, setEditCustomCityMode] = useState(false);
  const [editArea, setEditArea] = useState('');
  const [editExtraCities, setEditExtraCities] = useState('');
  const [editAllStatesCoverage, setEditAllStatesCoverage] = useState(false);
  const [editServiceStates, setEditServiceStates] = useState<string[]>([]);
  const [editStartingPriceLocal, setEditStartingPriceLocal] = useState('');
  const [editStartingPriceUnit, setEditStartingPriceUnit] = useState('per plate');
  const [editStartingPriceLabel, setEditStartingPriceLabel] = useState('');
  const [editSecondaryPriceLocal, setEditSecondaryPriceLocal] = useState('');
  const [editSecondaryPriceUnit, setEditSecondaryPriceUnit] = useState('per plate');
  const [editSecondaryPriceLabel, setEditSecondaryPriceLabel] = useState('');
  const [editShowSecondaryPrice, setEditShowSecondaryPrice] = useState(false);

  // Direct Online Ordering & UPI editor state
  const [editOrderAccepting, setEditOrderAccepting] = useState(true);
  const [editLeadModeEnabled, setEditLeadModeEnabled] = useState(true);
  const [editOrderDelivery, setEditOrderDelivery] = useState(true);
  const [editOrderPickup, setEditOrderPickup] = useState(true);
  const [editOrderCod, setEditOrderCod] = useState(true);
  const [editOrderDeliveryFeeLocal, setEditOrderDeliveryFeeLocal] = useState(0);
  const [editOrderFreeDeliveryLocal, setEditOrderFreeDeliveryLocal] = useState(0);
  const [editOrderMinOrderLocal, setEditOrderMinOrderLocal] = useState('');
  const [editOrderMinAdvanceHours, setEditOrderMinAdvanceHours] = useState('');
  const [editOrderMaxPerDay, setEditOrderMaxPerDay] = useState(0);
  const [editOrderBlockedDates, setEditOrderBlockedDates] = useState<string[]>([]);
  const [newBlockedDateInput, setNewBlockedDateInput] = useState('');
  const [editOrderAdvanceEnabled, setEditOrderAdvanceEnabled] = useState(false);
  const [editOrderAdvancePercent, setEditOrderAdvancePercent] = useState(30);
  const [editFestivalPreorderOpen, setEditFestivalPreorderOpen] = useState(false);
  const [editFestivalName, setEditFestivalName] = useState<FestivalPreorderName>('New Year');
  const isAdminEditor = Boolean(isAdmin);
  const [editFssaiNumber, setEditFssaiNumber] = useState('');
  const [editVerified, setEditVerified] = useState(false);
  const [editOrderTimeSlots, setEditOrderTimeSlots] = useState(
    DEFAULT_ORDERING_TIME_SLOTS.join(', ')
  );
  const [editOrderUpiId, setEditOrderUpiId] = useState('');
  const [editOrderUpiName, setEditOrderUpiName] = useState('');
  const [editOrderPaymentLink, setEditOrderPaymentLink] = useState('');
  const [editOrderPromoCodes, setEditOrderPromoCodes] = useState<VendorPromoCode[]>([]);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'flat'>('percent');
  const [newPromoValue, setNewPromoValue] = useState('10');
  const [newPromoMinLocal, setNewPromoMinLocal] = useState('0');
  const [customSectionOptions, setCustomSectionOptions] = useState<string[]>([]);
  const [addingCustomSection, setAddingCustomSection] = useState(false);
  const [newSectionInput, setNewSectionInput] = useState('');

  // AI Writer state (product editor & store bio editor)
  const [prodAiWriting, setProdAiWriting] = useState(false);
  const [prodAiError, setProdAiError] = useState<string | null>(null);
  const [prodAiInstagramCaption, setProdAiInstagramCaption] = useState('');
  const [copiedAiCaption, setCopiedAiCaption] = useState(false);
  const [storeBioAiWriting, setStoreBioAiWriting] = useState(false);
  const [storeBioAiError, setStoreBioAiError] = useState<string | null>(null);

  // Order Board filter state
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');

  // Event Board quoting state
  const [quotingRequestId, setQuotingRequestId] = useState<string | null>(null);
  const [quoteVendorId, setQuoteVendorId] = useState<string>('');
  const [quotePriceLocal, setQuotePriceLocal] = useState(usdToLocal(180, currency));
  const [quoteMessage, setQuoteMessage] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrVendor, setQrVendor] = useState<Vendor | null>(null);
  const [promoVendor, setPromoVendor] = useState<Vendor | null>(null);

  useEffect(() => {
    setProdPriceLocal(usdToLocal(40, currency));
    setQuotePriceLocal(usdToLocal(180, currency));
  }, [currency]);

  useEffect(() => {
    if (myVendors.length > 0 && !quoteVendorId) {
      setQuoteVendorId(myVendors[0].id);
    }
  }, [myVendors, quoteVendorId]);

  const populateVendorEditForm = useCallback(
    (v: Vendor) => {
      setEditingVendorId(v.id);
      setEditSaveError(null);
      setEditName(v.name);
      setEditOwnerName(v.ownerName || '');
      setEditOwnerPhoto(v.ownerPhoto || '');
      setEditCategory(v.category);
      setEditExtraCategories(
        Array.isArray(v.extraCategories)
          ? v.extraCategories.filter((c) => c && c !== v.category)
          : []
      );
      setEditTagline(v.tagline);
      setEditDescription(v.description);
      setEditWhatsapp(v.whatsappNumber);
      setEditPromoBanner(v.promoBanner || '');
      setEditChristmasSpecial(Boolean(v.christmasSpecial));
      setEditChristmasOffer(v.christmasOffer || '');
      const suggestedMode = v.customBuilderMode ?? suggestBuilderModeForCategory(v.category);
      setEditCustomBuilderEnabled(Boolean(v.customBuilderEnabled));
      setEditCustomBuilderMode(suggestedMode);
      setEditCustomBuilderMinQty(
        v.customBuilderMinQty ?? getCustomBuilderModeConfig(suggestedMode).defaultMinQty
      );
      setEditCustomBuilderPackagingLocal(
        v.customBuilderPackagingUsd && v.customBuilderPackagingUsd > 0
          ? usdToLocal(v.customBuilderPackagingUsd, currency)
          : 0
      );
      setEditBioHandle(getVendorBioHandle(v));
      setEditBioTheme(v.bioTheme ?? (v.marketplace === 'party' ? 'party' : 'saffron'));
      setEditInstagram(v.instagramHandle || '');
      setEditGoogleMapsUrl(v.googleMapsUrl || '');
      setEditGoogleReviewUrl(v.googleReviewUrl || '');
      setEditCustomLinks(v.customLinks ? [...v.customLinks] : []);
      setNewLinkTitle('');
      setNewLinkUrl('');
      setNewLinkBadge('');
      setEditPlanTier(v.planTier);
      setEditBillingCycle(v.orderingConfig?.billingCycle ?? 'monthly');
      setEditLogo(v.logo || '');
      setEditCover(v.image);
      setEditGallery(v.gallery ? [...v.gallery] : []);

      const countryRegions = STATES_BY_COUNTRY[v.country] || [];
      const rawState = (v.state || '').trim();
      const matchedState =
        countryRegions.find((s) => s.name.toLowerCase() === rawState.toLowerCase()) ||
        countryRegions[0];
      const resolvedState = matchedState
        ? rawState && matchedState.name.toLowerCase() === rawState.toLowerCase()
          ? matchedState.name
          : rawState || matchedState.name
        : rawState;
      const rawCity = (v.city || '').trim();
      const matchedCity = matchedState?.cities.find(
        (c) => c.toLowerCase() === rawCity.toLowerCase()
      );
      const resolvedCity = matchedCity || rawCity || matchedState?.cities[0] || '';

      setEditState(resolvedState);
      setEditCity(resolvedCity);
      setEditCustomCityMode(
        Boolean(resolvedCity && matchedState && !matchedState.cities.includes(resolvedCity))
      );
      setEditArea(v.area || '');
      setEditExtraCities(
        (v.serviceAreas || [])
          .filter(
            (a) =>
              a &&
              a !== v.city &&
              a !== v.area &&
              a !== v.state &&
              a !== `${v.city} Metro`
          )
          .join(', ')
      );
      setEditAllStatesCoverage(Boolean(v.allStatesCoverage));
      setEditServiceStates(Array.isArray(v.serviceStates) ? [...v.serviceStates] : []);

      const oc = v.orderingConfig;
      const resolvedUnit = getVendorStartingPriceUnit(v);
      setEditStartingPriceLocal(
        v.startingPriceUsd > 0 ? String(usdToLocal(v.startingPriceUsd, currency)) : ''
      );
      setEditStartingPriceUnit(resolvedUnit);
      setEditStartingPriceLabel(
        isValidStartingPriceLabel(oc?.startingPriceLabel) ? oc!.startingPriceLabel!.trim() : ''
      );
      const hasSec = Boolean(oc?.secondaryStartingPriceUsd && oc.secondaryStartingPriceUsd > 0);
      setEditShowSecondaryPrice(hasSec);
      setEditSecondaryPriceLocal(
        hasSec && oc?.secondaryStartingPriceUsd
          ? String(usdToLocal(oc.secondaryStartingPriceUsd, currency))
          : ''
      );
      setEditSecondaryPriceUnit(oc?.secondaryStartingPriceUnit || resolvedUnit);
      setEditSecondaryPriceLabel(
        isValidStartingPriceLabel(oc?.secondaryStartingPriceLabel)
          ? oc!.secondaryStartingPriceLabel!.trim()
          : ''
      );
      setEditOrderAccepting(oc?.acceptingOrders !== false);
      setEditLeadModeEnabled(oc?.leadModeEnabled !== false);
      setEditOrderDelivery(oc?.deliveryEnabled !== false);
      setEditOrderPickup(oc?.pickupEnabled !== false);
      setEditOrderCod(oc?.codEnabled !== false);
      setEditOrderDeliveryFeeLocal(
        oc?.deliveryFeeUsd && oc.deliveryFeeUsd > 0 ? usdToLocal(oc.deliveryFeeUsd, currency) : 0
      );
      setEditOrderFreeDeliveryLocal(
        oc?.freeDeliveryAboveUsd && oc.freeDeliveryAboveUsd > 0
          ? usdToLocal(oc.freeDeliveryAboveUsd, currency)
          : 0
      );
      setEditOrderMinOrderLocal(
        oc?.minOrderUsd && oc.minOrderUsd > 0 ? String(usdToLocal(oc.minOrderUsd, currency)) : ''
      );
      const confirmedAdvanceHours = getConfirmedAdvanceNoticeHours(oc);
      setEditOrderMinAdvanceHours(
        confirmedAdvanceHours !== null ? String(confirmedAdvanceHours) : ''
      );
      setEditOrderMaxPerDay(oc?.maxOrdersPerDay ?? 0);
      setEditOrderBlockedDates(Array.isArray(oc?.blockedDates) ? [...oc.blockedDates] : []);
      setNewBlockedDateInput('');
      setEditOrderAdvanceEnabled(Boolean(oc?.advancePaymentEnabled));
      setEditOrderAdvancePercent(oc?.advancePercent ?? 30);
      setEditFestivalPreorderOpen(Boolean(oc?.festivalPreorderOpen));
      setEditFestivalName(oc?.festivalName || 'New Year');
      setEditFssaiNumber(oc?.fssaiNumber || '');
      setEditVerified(Boolean(v.verified));
      setEditOrderTimeSlots(
        oc?.timeSlots && oc.timeSlots.length > 0
          ? oc.timeSlots.join(', ')
          : DEFAULT_ORDERING_TIME_SLOTS.join(', ')
      );
      setEditOrderUpiId(oc?.upiId || '');
      setEditOrderUpiName(oc?.upiPayeeName || v.name);
      setEditOrderPaymentLink(oc?.paymentLinkUrl || '');
      setEditBrandAccentColor(oc?.brandAccentColor || '');
      setEditOrderPromoCodes(oc?.promoCodes ? [...oc.promoCodes] : []);
      setNewPromoCode('');
      setNewPromoType('percent');
      setNewPromoValue('10');
      setNewPromoMinLocal('0');
    },
    [currency]
  );

  useEffect(() => {
    setLocalLeadTermsAccepted(false);
    setLeadTermsError(null);
  }, [user?.uid]);

  const needsLeadTermsAcceptance =
    Boolean(user) &&
    !isRootAdminUser &&
    !localLeadTermsAccepted &&
    (myVendors.some((v) => !v.leadTermsAcceptedAt) || serverLeadTermsRequired);

  const loadPlatformLeads = useCallback(async () => {
    if (!user) {
      setPlatformLeads([]);
      setServerLeadTermsRequired(false);
      onNewLeadCountChange?.(0);
      return;
    }
    setPlatformLeadsLoading(true);
    try {
      const res = await fetchVendorPlatformLeads(user);
      setPlatformLeads(res.leads);
      setPlatformLeadUnlockMode(res.unlockMode);
      setServerLeadTermsRequired(Boolean(res.leadTermsRequired));
      onNewLeadCountChange?.(res.newCount);
    } catch {
      // Keep existing state silently if offline
    } finally {
      setPlatformLeadsLoading(false);
    }
  }, [user, onNewLeadCountChange]);

  const handleAcceptUpdatedLeadTerms = async () => {
    setAcceptingLeadTerms(true);
    setLeadTermsError(null);
    try {
      await acceptMyVendorLeadTermsInCloud();
      setLocalLeadTermsAccepted(true);
      setServerLeadTermsRequired(false);
      refreshCloudVendors();
      await loadPlatformLeads();
      onNotify('Thank you! You accepted the updated Terms for quote requests (leads).');
    } catch (err) {
      setLeadTermsError(
        err instanceof Error
          ? err.message
          : 'Could not save your acceptance right now. Please try again.'
      );
    } finally {
      setAcceptingLeadTerms(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !user) return;
    void loadPlatformLeads();
  }, [isOpen, user, loadPlatformLeads]);

  useEffect(() => {
    if (!user) {
      setDidAutoFocusNewLeads(false);
      setPlatformLeads([]);
    }
  }, [user]);

  const newPlatformLeadCount = useMemo(
    () => platformLeads.filter((l) => l.status === 'new').length,
    [platformLeads]
  );

  useEffect(() => {
    onNewLeadCountChange?.(newPlatformLeadCount);
  }, [newPlatformLeadCount, onNewLeadCountChange]);

  useEffect(() => {
    if (!isOpen || !initialTab) return;
    if (initialTab === 'loyalty' && !loyaltyEnabled) {
      setTab('storefronts');
    } else if (initialTab === 'stamp-card' && !showStampCardTab) {
      setTab('storefronts');
    } else {
      setTab(initialTab);
    }
    if (initialTab === 'leads') setLeadsSubTab('quotes');
    onClearInitialTab?.();
  }, [isOpen, initialTab, loyaltyEnabled, showStampCardTab, onClearInitialTab]);

  // Show new leads first on the vendor's login/dashboard open when new leads are waiting
  useEffect(() => {
    if (
      isOpen &&
      user &&
      !initialEditVendorId &&
      !initialTab &&
      !didAutoFocusNewLeads &&
      newPlatformLeadCount > 0
    ) {
      setTab('leads');
      setLeadsSubTab('quotes');
      setDidAutoFocusNewLeads(true);
    }
  }, [
    isOpen,
    user,
    initialEditVendorId,
    initialTab,
    didAutoFocusNewLeads,
    newPlatformLeadCount,
  ]);

  useEffect(() => {
    if (!isOpen || !initialEditVendorId) return;
    const target = myVendors.find((v) => v.id === initialEditVendorId);
    if (!target) return;
    setTab('storefronts');
    populateVendorEditForm(target);
    onClearInitialEdit?.();
  }, [isOpen, initialEditVendorId, myVendors, populateVendorEditForm, onClearInitialEdit]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !qrVendor && !promoVendor) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, qrVendor, promoVendor, onClose]);

  if (!isOpen) return null;

  const currencyMeta = CURRENCIES[currency];

  const startEditingVendor = (
    v: Vendor,
    section: 'basics' | 'photos' | 'delivery' | 'more' = 'basics'
  ) => {
    if (editingVendorId === v.id && editSection === section) {
      setEditingVendorId(null);
      return;
    }
    setEditSection(section);
    if (editingVendorId !== v.id) {
      populateVendorEditForm(v);
    }
  };

  const handleToggleChristmasHighlight = async (v: Vendor) => {
    setBusyId(v.id);
    try {
      const next = !v.christmasSpecial;
      await updateVendorInCloud(v.id, {
        christmasSpecial: next,
        ...(next ? {} : { christmasOffer: '' }),
      });
      onNotify(
        next
          ? `${v.name} is now highlighted in the New Year Cakes Spotlight!`
          : `Removed ${v.name} from the New Year Cakes Spotlight.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.toLowerCase().includes('permission')
          ? 'Could not update — permission denied. Please refresh or sign in again.'
          : msg || 'Could not update New Year Spotlight highlight. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCustomBuilder = async (v: Vendor) => {
    if (!isPaidPlanTier(v.planTier)) {
      onNotify(
        'Custom Plate / Box Menu Builder is a Business Plan feature. Free stores can add per-plate packages & catering offerings under Products & Packages.'
      );
      if (editingVendorId !== v.id) startEditingVendor(v);
      return;
    }
    setBusyId(v.id);
    try {
      const next = !v.customBuilderEnabled;
      const mode = v.customBuilderMode ?? suggestBuilderModeForCategory(v.category);
      const modeCfg = getCustomBuilderModeConfig(mode);
      await updateVendorInCloud(v.id, {
        customBuilderEnabled: next,
        customBuilderMode: mode,
        customBuilderMinQty: v.customBuilderMinQty ?? modeCfg.defaultMinQty,
      });
      if (editingVendorId === v.id) {
        setEditCustomBuilderEnabled(next);
        setEditCustomBuilderMode(mode);
      }
      onNotify(
        next
          ? `Enabled ${modeCfg.label} on ${v.name}! Customers can now build custom boxes/plates.`
          : `Turned OFF Custom Builder on ${v.name}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.toLowerCase().includes('permission')
          ? 'Could not toggle Custom Builder — permission denied. Please check your sign-in.'
          : 'Could not toggle Custom Builder. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCustomBioLink = () => {
    const title = newLinkTitle.trim();
    const url = newLinkUrl.trim();
    if (!title || !url || editCustomLinks.length >= 8) return;
    setEditCustomLinks((prev) => [
      ...prev,
      {
        id: `link-${Date.now()}`,
        title: title.slice(0, 60),
        url: url.slice(0, 300),
        ...(newLinkBadge.trim() ? { badge: newLinkBadge.trim().slice(0, 24) } : {}),
      },
    ]);
    setNewLinkTitle('');
    setNewLinkUrl('');
    setNewLinkBadge('');
  };

  const handleAddPromoCode = () => {
    const code = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
    const valNum = Number(newPromoValue);
    if (!code || !Number.isFinite(valNum) || valNum <= 0 || editOrderPromoCodes.length >= 10) {
      return;
    }
    const minLocal = Math.max(0, Number(newPromoMinLocal) || 0);
    const nextPromo: VendorPromoCode = {
      code,
      type: newPromoType,
      value:
        newPromoType === 'percent'
          ? Math.min(90, Math.round(valNum))
          : Math.max(0.5, Number(localToUsd(valNum, currency).toFixed(2))),
      ...(minLocal > 0 ? { minOrderUsd: Number(localToUsd(minLocal, currency).toFixed(2)) } : {}),
      active: true,
    };
    setEditOrderPromoCodes((prev) => [
      ...prev.filter((p) => p.code !== code),
      nextPromo,
    ]);
    setNewPromoCode('');
    setNewPromoValue('10');
    setNewPromoMinLocal('0');
  };

  const handleSaveVendorEdit = async (e: FormEvent, vendor: Vendor) => {
    e.preventDefault();
    setEditSaveError(null);
    setBusyId(vendor.id);
    try {
      const parsedSlots = editOrderTimeSlots
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      const nextStartingPriceUsd = computeVendorStartingPriceUsd(vendor);
      const parsedSecLocal = Number(editSecondaryPriceLocal);
      const nextSecondaryUsd =
        editShowSecondaryPrice && Number.isFinite(parsedSecLocal) && parsedSecLocal > 0
          ? Math.max(0.5, Number(localToUsd(parsedSecLocal, currency).toFixed(2)))
          : undefined;

      const isBusinessEdit = isPaidPlanTier(editPlanTier);
      const phoneCheck = normalizeWhatsAppNumber(editWhatsapp, vendor.country);
      if (!phoneCheck.ok) {
        const errMsg = phoneCheck.error || 'Please enter a valid WhatsApp number before saving.';
        setEditSaveError(errMsg);
        onNotify(errMsg);
        setBusyId(null);
        return;
      }
      if (editOrderUpiId.trim() && !isValidUpiId(editOrderUpiId.trim())) {
        const errMsg = 'Please enter a valid UPI ID (for example: yourname@okaxis).';
        setEditSaveError(errMsg);
        onNotify(errMsg);
        setBusyId(null);
        return;
      }
      const cleanedFssai = editFssaiNumber.replace(/[\s-]+/g, '');
      if (isAdminEditor && cleanedFssai.length > 0 && !/^\d{14}$/.test(cleanedFssai)) {
        const errMsg = 'FSSAI license number must be exactly 14 digits before saving.';
        setEditSaveError(errMsg);
        onNotify(errMsg);
        setBusyId(null);
        return;
      }
      if (leadModeMasterEnabled && editLeadModeEnabled) {
        const contactErr = validateVendorLeadModeContactText({
          tagline: editTagline,
          description: editDescription,
          promoBanner: editPromoBanner,
          customLinks: editCustomLinks,
        });
        if (contactErr) {
          setEditSaveError(contactErr);
          onNotify(contactErr);
          setBusyId(null);
          return;
        }
      }
      const cleanedBlockedDates = Array.from(
        new Set(editOrderBlockedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
      )
        .sort()
        .slice(0, 60);

      const orderingConfig: VendorOrderingConfig = {
        enabled: true,
        acceptingOrders: editOrderAccepting,
        leadModeEnabled: editLeadModeEnabled,
        deliveryEnabled: editOrderDelivery,
        pickupEnabled: editOrderPickup,
        codEnabled: editOrderCod,
        deliveryFeeUsd:
          editOrderDeliveryFeeLocal > 0
            ? Number(localToUsd(editOrderDeliveryFeeLocal, currency).toFixed(2))
            : 0,
        freeDeliveryAboveUsd:
          editOrderFreeDeliveryLocal > 0
            ? Number(localToUsd(editOrderFreeDeliveryLocal, currency).toFixed(2))
            : 0,
        ...(editOrderMinOrderLocal.trim() !== '' &&
        Number.isFinite(Number(editOrderMinOrderLocal)) &&
        Number(editOrderMinOrderLocal) > 0
          ? {
              minOrderUsd: Number(
                localToUsd(Number(editOrderMinOrderLocal), currency).toFixed(2)
              ),
            }
          : {}),
        ...(editOrderMinAdvanceHours.trim() !== '' &&
        Number.isFinite(Number(editOrderMinAdvanceHours)) &&
        Number(editOrderMinAdvanceHours) > 0
          ? {
              minAdvanceHours: Math.max(
                1,
                Math.min(168, Math.round(Number(editOrderMinAdvanceHours)))
              ),
              minAdvanceHoursConfirmed: true,
            }
          : {}),
        ...(isBusinessEdit && editOrderMaxPerDay > 0
          ? { maxOrdersPerDay: Math.max(1, Math.min(500, Math.round(editOrderMaxPerDay))) }
          : {}),
        ...(isBusinessEdit && cleanedBlockedDates.length > 0
          ? { blockedDates: cleanedBlockedDates }
          : {}),
        ...(isBusinessEdit && editOrderAdvanceEnabled
          ? {
              advancePaymentEnabled: true,
              advancePercent: Math.max(
                10,
                Math.min(90, Math.round(editOrderAdvancePercent || 30))
              ),
            }
          : {}),
        ...(isBusinessEdit && editFestivalPreorderOpen
          ? {
              festivalPreorderOpen: true,
              festivalName: editFestivalName,
            }
          : {}),
        ...(isAdminEditor
          ? {
              fssaiNumber: cleanedFssai,
              ...(editVerified ? { phoneVerified: true } : {}),
            }
          : {}),
        ...(vendor.orderingConfig?.stampCardsEnabled
          ? { stampCardsEnabled: true }
          : {}),
        ...(normalizeHexColor(editBrandAccentColor)
          ? { brandAccentColor: normalizeHexColor(editBrandAccentColor)! }
          : {}),
        timeSlots: parsedSlots.length > 0 ? parsedSlots : [...DEFAULT_ORDERING_TIME_SLOTS],
        ...(editOrderUpiId.trim() ? { upiId: editOrderUpiId.trim().slice(0, 80) } : {}),
        ...(editOrderUpiName.trim() ? { upiPayeeName: editOrderUpiName.trim().slice(0, 80) } : {}),
        ...(editOrderPaymentLink.trim()
          ? { paymentLinkUrl: editOrderPaymentLink.trim().slice(0, 300) }
          : {}),
        promoCodes: editOrderPromoCodes,
        billingCycle: editBillingCycle,
        startingPriceUnit: editStartingPriceUnit.trim() || getVendorStartingPriceUnit(vendor),
        ...(isValidStartingPriceLabel(editStartingPriceLabel)
          ? { startingPriceLabel: editStartingPriceLabel.trim().slice(0, 40) }
          : {}),
        ...(nextSecondaryUsd
          ? {
              secondaryStartingPriceUsd: nextSecondaryUsd,
              secondaryStartingPriceUnit:
                editSecondaryPriceUnit.trim() ||
                editStartingPriceUnit.trim() ||
                getVendorStartingPriceUnit(vendor),
              ...(isValidStartingPriceLabel(editSecondaryPriceLabel)
                ? { secondaryStartingPriceLabel: editSecondaryPriceLabel.trim().slice(0, 40) }
                : {}),
            }
          : {}),
      };

      const resolvedPrimaryCategory = editCategory.trim() || vendor.category;
      const cleanedExtraCategories = editExtraCategories.filter(
        (c) => c && c !== resolvedPrimaryCategory
      );

      const cleanMapsUrl =
        extractGoogleMapsUrl(editGoogleMapsUrl) || editGoogleMapsUrl.trim();
      const mapsUrlChanged = cleanMapsUrl !== (vendor.googleMapsUrl || '').trim();
      const resolvedMapsCoords =
        cleanMapsUrl && mapsUrlChanged ? await resolveCoordsFromMapsLink(cleanMapsUrl) : null;

      await updateVendorInCloud(vendor.id, {
        name: editName,
        ownerName: editOwnerName.trim(),
        ownerPhoto: editOwnerPhoto,
        category: resolvedPrimaryCategory,
        extraCategories: cleanedExtraCategories,
        tagline: editTagline,
        description: editDescription,
        whatsappNumber: phoneCheck.digits,
        promoBanner: editPromoBanner,
        startingPriceUsd: nextStartingPriceUsd,
        christmasSpecial: editChristmasSpecial,
        christmasOffer: editChristmasSpecial ? editChristmasOffer : '',
        customBuilderEnabled:
          isPaidPlanTier(isAdminEditor ? editPlanTier : vendor.planTier) &&
          editCustomBuilderEnabled,
        customBuilderMode: editCustomBuilderMode,
        customBuilderMinQty: Math.max(1, Math.min(5000, Math.round(editCustomBuilderMinQty || 10))),
        customBuilderPackagingUsd:
          editCustomBuilderPackagingLocal > 0
            ? Math.max(0, Math.min(500, localToUsd(editCustomBuilderPackagingLocal, currency)))
            : 0,
        bioHandle: editBioHandle,
        bioTheme: editBioTheme,
        instagramHandle: editInstagram,
        googleMapsUrl: cleanMapsUrl,
        ...(resolvedMapsCoords
          ? { lat: resolvedMapsCoords.lat, lng: resolvedMapsCoords.lng }
          : {}),
        googleReviewUrl: editGoogleReviewUrl.trim(),
        customLinks: editCustomLinks,
        orderingConfig,
        ...(isAdminEditor
          ? {
              verified: editVerified,
              planTier: editPlanTier,
              ...(editPlanTier !== vendor.planTier || editPlanTier === 'free'
                ? { monthlyAutoPay: false }
                : {}),
            }
          : {}),
        logo: editLogo,
        image: editCover,
        gallery: editGallery,
        state: editState.trim() || vendor.state,
        city: editCity.trim() || vendor.city,
        area: editArea.trim() || editCity.trim() || vendor.area,
        serviceAreas: [
          editArea.trim() || editCity.trim() || vendor.city,
          editCity.trim() || vendor.city,
          editState.trim() || vendor.state,
          ...editExtraCities
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ].filter((val, idx, arr) => val && arr.indexOf(val) === idx),
        allStatesCoverage: editAllStatesCoverage,
        serviceStates: editAllStatesCoverage
          ? []
          : editServiceStates.filter((s) => s && s !== (editState.trim() || vendor.state)),
      });
      const isRootAdmin = Boolean(isAdmin);
      const needsRazorpayUpgrade =
        razorpayLive && !isRootAdmin && planTierRank(editPlanTier) > planTierRank(vendor.planTier);
      setEditSaveError(null);
      setEditingVendorId(null);
      if (needsRazorpayUpgrade) {
        setRazorpayBillingPlanTier(editPlanTier === 'pro' ? 'pro' : 'business');
        setRazorpayBillingCycle(editBillingCycle);
        setRazorpayBillingVendor(vendor);
        onNotify(
          `Saved storefront updates for ${editName}. Complete Razorpay Auto-Pay to activate ${editPlanTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan'}!`
        );
      } else {
        onNotify(`Saved storefront, UPI & Direct Ordering updates for ${editName}!`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const displayErr = msg.toLowerCase().includes('permission')
        ? 'Could not save storefront — permission denied. Please check your sign-in.'
        : msg || 'Could not save storefront updates. Please check your inputs and try again.';
      setEditSaveError(displayErr);
      onNotify(displayErr);
    } finally {
      setBusyId(null);
    }
  };

  const handleEditLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 220,
        maxHeight: 220,
        quality: 0.8,
        maxChars: 55000,
      });
      setEditLogo(dataUrl);
      // Auto-pick a harmonious storefront accent color from the uploaded logo if none is chosen yet
      if (!editBrandAccentColor) {
        const extracted = await extractDominantBrandColorFromImage(dataUrl);
        if (extracted) {
          setEditBrandAccentColor(extracted);
          onNotify(`Matched your storefront brand color (${extracted}) to your logo!`);
        }
      }
    } catch {
      onNotify('Could not process logo image. Try JPG or PNG.');
    }
  };

  const handleExtractBrandColorFromLogo = async () => {
    const source = editLogo || editCover;
    if (!source) {
      onNotify('Upload a logo or cover photo first to auto-pick your brand color.');
      return;
    }
    setExtractingBrandColor(true);
    try {
      const extracted = await extractDominantBrandColorFromImage(source);
      if (extracted) {
        setEditBrandAccentColor(extracted);
        onNotify(`Picked storefront accent color ${extracted} from your brand image.`);
      } else {
        onNotify('Could not extract a bright accent color from that image. Pick a swatch below.');
      }
    } finally {
      setExtractingBrandColor(false);
    }
  };

  const handleEditOwnerPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 320,
        maxHeight: 320,
        quality: 0.82,
        maxChars: 75000,
      });
      setEditOwnerPhoto(dataUrl);
    } catch {
      onNotify('Could not process baker/owner photo. Try JPG or PNG.');
    }
  };

  const handleEditCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 540,
        quality: 0.76,
        maxChars: 130000,
      });
      setEditCover(dataUrl);
    } catch {
      onNotify('Could not process cover photo. Try JPG or PNG.');
    }
  };

  const handleAddGalleryPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || editGallery.length >= 6) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 640,
        maxHeight: 480,
        quality: 0.7,
        maxChars: 85000,
      });
      setEditGallery((prev) => [...prev, dataUrl].slice(0, 6));
    } catch {
      onNotify('Could not process gallery photo. Try JPG or PNG.');
    }
  };

  const handleProductPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 420,
        maxHeight: 320,
        quality: 0.62,
        maxChars: 24000,
      });
      setProdImage(dataUrl);
    } catch {
      onNotify('Could not read product photo. Please try a JPG or PNG.');
    }
  };

  const handleToggleStatus = async (vendor: Vendor) => {
    const nextStatus = vendor.status === 'paused' ? 'active' : 'paused';
    setBusyId(vendor.id);
    try {
      await updateVendorInCloud(vendor.id, { status: nextStatus });
      onNotify(
        nextStatus === 'active'
          ? `${vendor.name} is now live in public search.`
          : `${vendor.name} paused — hidden from public search.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleUpgradePlan = async (vendor: Vendor, nextPlan: PlanTier) => {
    const isRootAdmin = Boolean(isAdmin);
    if (nextPlan !== 'free' && !isRootAdmin) {
      if (!razorpayLive) {
        onNotify('Online plan payments open soon. Join the Founding Vendor waitlist on WhatsApp.');
        return;
      }
      setRazorpayBillingPlanTier(nextPlan === 'pro' ? 'pro' : 'business');
      setRazorpayBillingCycle('monthly');
      setRazorpayBillingVendor(vendor);
      return;
    }
    setBusyId(vendor.id);
    try {
      await updateVendorInCloud(vendor.id, {
        planTier: nextPlan,
        monthlyAutoPay: false,
      });
      const planLabel =
        nextPlan === 'pro'
          ? 'Cafe & Shop Plan'
          : nextPlan === 'business'
            ? 'Business Plan'
            : 'Free Plan';
      onNotify(`${vendor.name} updated to ${planLabel}!`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProductStock = async (vendor: Vendor, productId: string) => {
    setBusyId(vendor.id);
    try {
      const target = vendor.products.find((p) => p.id === productId);
      if (!target) return;
      const nextInStock = target.inStock === false;
      const updatedProducts = vendor.products.map((p) =>
        p.id === productId ? { ...p, inStock: nextInStock } : p
      );
      await updateVendorInCloud(vendor.id, { products: updatedProducts });
      onNotify(
        nextInStock
          ? `"${target.name}" is back In Stock.`
          : `"${target.name}" marked as Sold Out on your storefront.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVendorShopVisibility = async (vendor: Vendor) => {
    setBusyId(vendor.id);
    try {
      const current = getVendorShopVisibility(vendor);
      const next = current === 'hide_all' ? 'selected_items' : 'hide_all';
      await updateVendorInCloud(vendor.id, { shopVisibility: next });
      onNotify(
        next === 'hide_all'
          ? `${vendor.name} products are now hidden from the Shop. Your store page still shows all items.`
          : `${vendor.name} selected products are now eligible to appear in the Shop.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update Shop visibility right now.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProductShowInShop = async (vendor: Vendor, productId: string) => {
    setBusyId(vendor.id);
    try {
      const target = vendor.products.find((p) => p.id === productId);
      if (!target) return;
      const currentEffective = resolveProductShowInShop(vendor, target);
      const nextShow = !currentEffective;
      const updatedProducts = vendor.products.map((p) =>
        p.id === productId
          ? {
              ...p,
              showInShop: nextShow,
              itemType: inferProductItemType(vendor, p),
            }
          : p
      );
      await updateVendorInCloud(vendor.id, { products: updatedProducts });
      const eligibility = getProductShopEligibility(vendor, {
        ...target,
        showInShop: nextShow,
        itemType: inferProductItemType(vendor, target),
      });
      if (nextShow && !eligibility.shownInShop) {
        onNotify(
          `Turned Show in Shop ON for "${target.name}", but it still needs: ${eligibility.reasons.join(', ')}.`
        );
      } else {
        onNotify(
          nextShow
            ? `"${target.name}" will now appear in the Shop.`
            : `"${target.name}" hidden from the Shop (still visible on your store page).`
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update Shop visibility for this item.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const toggleProductSelected = (vendorId: string, productId: string) => {
    setSelectedProductIdsByVendor((prev) => {
      const existing = prev[vendorId] || [];
      const next = existing.includes(productId)
        ? existing.filter((id) => id !== productId)
        : [...existing, productId];
      return { ...prev, [vendorId]: next };
    });
  };

  const toggleSelectAllProducts = (vendorId: string, visibleIds: string[]) => {
    setSelectedProductIdsByVendor((prev) => {
      const existing = prev[vendorId] || [];
      const allSelected =
        visibleIds.length > 0 && visibleIds.every((id) => existing.includes(id));
      return {
        ...prev,
        [vendorId]: allSelected ? [] : [...visibleIds],
      };
    });
  };

  const handleBulkShopVisibility = async (vendor: Vendor, showInShop: boolean) => {
    const selectedIds = new Set(selectedProductIdsByVendor[vendor.id] || []);
    if (selectedIds.size === 0) return;
    setBusyId(vendor.id);
    try {
      const updatedProducts = vendor.products.map((p) =>
        selectedIds.has(p.id)
          ? {
              ...p,
              showInShop,
              itemType: inferProductItemType(vendor, p),
            }
          : p
      );
      await updateVendorInCloud(vendor.id, { products: updatedProducts });
      setSelectedProductIdsByVendor((prev) => ({ ...prev, [vendor.id]: [] }));
      onNotify(
        showInShop
          ? `Turned Show in Shop ON for ${selectedIds.size} item(s). Items with a real photo and price will appear in the Shop.`
          : `Hidden ${selectedIds.size} item(s) from the Shop. They remain on your store page.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not apply bulk Shop update right now.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const resetProductForm = () => {
    setProdName('');
    setProdUnitQty('1');
    setProdUnitType('kg');
    setProdServes('1 kg');
    setProdFoodType('');
    setProdDietaryTags([]);
    setProdColorOptions([]);
    setProdDisableColorSelector(false);
    setProdCustomColorInput('');
    setProdPriceLocal(usdToLocal(40, currency));
    setProdDesc('');
    setProdImage('');
    setProdMenuSection('');
    setProdAdvanceHours('');
    setProdBuilderSection('');
    setProdBuilderPresets([]);
    setProdVariants([]);
    setProdIsPackage(false);
    setProdIncludedItemsText('');
    setProdMinOrderQty('');
    setProdDishPickerSearch('');
    setProdItemType('product');
    setProdShowInShop(true);
    setEditingProductId(null);
    setAddingCustomSection(false);
    setNewSectionInput('');
    setProdAiError(null);
    setProdAiInstagramCaption('');
    setCopiedAiCaption(false);
  };

  const handleWriteProductWithAi = async (vendor: Vendor) => {
    if (!prodName.trim()) {
      setProdAiError('Enter a product name first so AI can write your description.');
      return;
    }
    setProdAiError(null);
    setProdAiWriting(true);
    try {
      const symbol = CURRENCIES[currency].symbol;
      const priceLabel = prodPriceLocal > 0 ? `${symbol}${prodPriceLocal}` : undefined;
      const variantSummaries = prodVariants
        .map((vr) => {
          const lbl = vr.label.trim();
          const p = Number(vr.priceLocal);
          if (!lbl) return '';
          return Number.isFinite(p) && p > 0 ? `${lbl} (${symbol}${p})` : lbl;
        })
        .filter(Boolean);
      const result = await generateProductCopyWithAi({
        productName: prodName.trim(),
        category: vendor.category,
        vendorName: vendor.name,
        city: vendor.city,
        priceLabel,
        existingNotes: prodDesc.trim() || undefined,
        foodType: prodFoodType || undefined,
        dietaryTags: prodDietaryTags.length > 0 ? prodDietaryTags : undefined,
        variants: variantSummaries.length > 0 ? variantSummaries : undefined,
        imageDataUrl: prodImage.startsWith('data:image/') ? prodImage : undefined,
      });
      if (result.description) {
        setProdDesc(result.description);
      }
      setProdAiInstagramCaption(result.instagramCaption || '');
      onNotify('AI drafted your product description — review & edit before saving.');
    } catch (err) {
      setProdAiError(
        err instanceof Error ? err.message : 'AI Writer could not draft copy right now.'
      );
    } finally {
      setProdAiWriting(false);
    }
  };

  const handleWriteStoreBioWithAi = async (vendor: Vendor) => {
    const storeName = editName.trim() || vendor.name.trim();
    if (!storeName) {
      setStoreBioAiError('Enter your business or bakery name first.');
      return;
    }
    setStoreBioAiError(null);
    setStoreBioAiWriting(true);
    try {
      const visibleProducts = filterPublicVendorProducts(vendor.products);
      const sourceProducts = visibleProducts.length > 0 ? visibleProducts : vendor.products || [];
      const menuItems = sourceProducts.map((p) => p.name).filter(Boolean).slice(0, 12);
      const dietaryTags = Array.from(
        new Set(
          sourceProducts.flatMap((p) => (Array.isArray(p.dietaryTags) ? p.dietaryTags : []))
        )
      ).slice(0, 8);
      const deliveryParts: string[] = [];
      if (editOrderDelivery) deliveryParts.push('local delivery');
      if (editOrderPickup) deliveryParts.push('self-pickup');
      const rawDraft = editDescription.trim();
      const existingNotes = rawDraft && !isBoilerplateDescription(rawDraft) ? rawDraft : undefined;

      const result = await generateStoreBioWithAi({
        vendorName: storeName,
        category: editCategory.trim() || vendor.category,
        extraCategories: editExtraCategories,
        area: editArea.trim() || vendor.area,
        city: editCity.trim() || vendor.city,
        serviceAreas: editExtraCities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        menuItems,
        dietaryTags,
        deliverySummary: deliveryParts.length > 0 ? deliveryParts.join(' & ') : undefined,
        existingNotes,
      });

      if (result.description) {
        setEditDescription(result.description);
      }
      if (result.tagline && (!editTagline.trim() || isBoilerplateDescription(editTagline))) {
        setEditTagline(result.tagline);
      }
      onNotify('AI drafted your bakery/store description — review & edit before saving.');
    } catch (err) {
      setStoreBioAiError(
        err instanceof Error ? err.message : 'AI Bio Writer could not draft a description right now.'
      );
    } finally {
      setStoreBioAiWriting(false);
    }
  };

  const scrollToProductForm = (vendorId: string) => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`vendor-product-form-${vendorId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const openAddProductForm = (vendorId: string, asPackage = false) => {
    if (addingProductForId === vendorId && !editingProductId && prodIsPackage === asPackage) {
      setAddingProductForId(null);
      resetProductForm();
      return;
    }
    resetProductForm();
    const targetVendor = myVendors.find((item) => item.id === vendorId);
    const isPartyVendor = targetVendor?.marketplace === 'party';
    const isCateringStore = isCateringOrLiveCounterVendor(targetVendor);
    if (isPartyVendor) {
      setProdUnitType('custom');
      setProdServes('Full Event · Custom');
      setProdItemType('package');
      setProdShowInShop(true);
    } else if (asPackage) {
      setProdIsPackage(true);
      setProdUnitType('custom');
      setProdServes('Per Plate');
      setProdPriceLocal(usdToLocal(3, currency)); // ~₹250 default in INR
      setProdMinOrderQty('20');
      setProdItemType('package');
      setProdShowInShop(!isCateringStore);
    } else if (isCateringStore) {
      setProdItemType('menu_item');
      setProdShowInShop(false);
    } else {
      setProdItemType('product');
      setProdShowInShop(true);
    }
    setAddingProductForId(vendorId);
    setConfirmDeleteProdKey(null);
    scrollToProductForm(vendorId);
  };

  const openEditProductForm = (vendorId: string, product: VendorProduct) => {
    const parsed = parseProductUnitFromServes(
      product.serves,
      product.unitQuantity,
      product.unitType
    );
    setAddingProductForId(vendorId);
    setEditingProductId(product.id);
    setConfirmDeleteProdKey(null);
    setProdName(product.name);
    setProdUnitQty(parsed.qty);
    setProdUnitType(parsed.unit);
    setProdServes(parsed.custom);
    setProdFoodType(product.foodType || '');
    setProdDietaryTags(product.dietaryTags ? [...product.dietaryTags] : []);
    const targetVendor = myVendors.find((item) => item.id === vendorId);
    const effectiveColors = targetVendor
      ? getEffectiveProductColorOptions(targetVendor, product)
      : product.colorOptions ?? [];
    setProdColorOptions([...effectiveColors]);
    setProdDisableColorSelector(Boolean(product.disableColorSelector));
    setProdCustomColorInput('');
    setProdPriceLocal(Math.max(1, usdToLocal(product.priceUsd, currency)));
    setProdDesc(product.description || '');
    setProdImage(hasRealProductPhoto(product.image) ? product.image : '');
    setProdMenuSection(product.menuSection || '');
    setProdAdvanceHours(
      product.advanceHours && product.advanceHours > 0 ? String(product.advanceHours) : ''
    );
    setProdBuilderSection(product.builderSection || '');
    setProdBuilderPresets(product.builderPresets ? [...product.builderPresets] : []);
    setProdIsPackage(Boolean(product.isPackage));
    setProdItemType(inferProductItemType(targetVendor, product));
    setProdShowInShop(resolveProductShowInShop(targetVendor, product));
    setProdIncludedItemsText(
      product.includedItems && product.includedItems.length > 0
        ? product.includedItems.join('\n')
        : ''
    );
    setProdMinOrderQty(
      product.minOrderQty && product.minOrderQty > 0 ? String(product.minOrderQty) : ''
    );
    setProdDishPickerSearch('');
    setProdVariants(
      product.variants && product.variants.length > 0
        ? product.variants.map((v) => ({
            id: v.id,
            label: v.label,
            priceLocal: String(Math.max(1, usdToLocal(v.priceUsd, currency))),
            serves: v.serves || '',
          }))
        : []
    );
    scrollToProductForm(vendorId);
  };

  const getPresetWeightGrams = (presetId: string): number | null => {
    switch (presetId) {
      case 'w-250g':
        return 250;
      case 'w-500g':
        return 500;
      case 'w-1kg':
        return 1000;
      case 'w-1-5kg':
        return 1500;
      case 'w-2kg':
        return 2000;
      case 'w-3kg':
        return 3000;
      case 'w-4kg':
        return 4000;
      case 'w-5kg':
        return 5000;
      default:
        return null;
    }
  };

  const getCurrentProductWeightGrams = (): number | null => {
    const qtyNum = Number(prodUnitQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) return null;
    if (prodUnitType === 'g') return Math.round(qtyNum);
    if (prodUnitType === 'kg') return Math.round(qtyNum * 1000);
    return null;
  };

  const getBaseOneKgLocalPrice = () => {
    const qtyNum = Number(prodUnitQty);
    if (prodUnitType === 'kg' && Number.isFinite(qtyNum) && qtyNum > 0) {
      return prodPriceLocal / qtyNum;
    }
    if (prodUnitType === 'g' && Number.isFinite(qtyNum) && qtyNum > 0) {
      if (Math.round(qtyNum) === 500) return prodPriceLocal / 0.55;
      if (Math.round(qtyNum) === 250) return prodPriceLocal / 0.3;
      return (prodPriceLocal * 1000) / qtyNum;
    }
    return prodPriceLocal;
  };

  const roundNicePrice = (raw: number) => {
    if (raw >= 200) return Math.max(10, Math.round(raw / 10) * 10);
    return Math.max(1, Math.round(raw));
  };

  const toggleWeightPreset = (preset: (typeof CAKE_WEIGHT_PRESETS)[number]) => {
    setProdVariants((prev) => {
      const exists = prev.some(
        (v) => v.id === preset.id || v.label.toLowerCase() === preset.label.toLowerCase()
      );
      if (exists) {
        return prev.filter(
          (v) => v.id !== preset.id && v.label.toLowerCase() !== preset.label.toLowerCase()
        );
      }
      const presetGrams = getPresetWeightGrams(preset.id);
      const currentGrams = getCurrentProductWeightGrams();
      // Preserve the exact base price the vendor typed when the preset matches the
      // product's current weight OR when adding the first weight chip on a non-weight unit
      // (prevents a ₹350 500g cake from being silently multiplied by 0.55 into ₹193).
      const shouldKeepExactBasePrice =
        (presetGrams !== null && currentGrams !== null && presetGrams === currentGrams) ||
        (prev.length === 0 && currentGrams === null);
      const base1Kg = getBaseOneKgLocalPrice();
      const suggested = shouldKeepExactBasePrice
        ? Math.max(1, Math.round(prodPriceLocal))
        : roundNicePrice(base1Kg * preset.kgRatio);
      const next = [
        ...prev,
        {
          id: preset.id,
          label: preset.label,
          priceLocal: String(suggested),
          serves: preset.serves,
        },
      ];
      // Keep standard cake presets ordered naturally (250g -> 5 kg)
      const orderMap = new Map(CAKE_WEIGHT_PRESETS.map((p, i) => [p.id, i]));
      return next.sort((a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99));
    });
  };

  const autoFillCakeWeights = () => {
    const base1Kg = getBaseOneKgLocalPrice();
    const currentGrams = getCurrentProductWeightGrams();
    const standardIds = new Set(['w-250g', 'w-500g', 'w-1kg', 'w-2kg', 'w-3kg', 'w-5kg']);
    const generated = CAKE_WEIGHT_PRESETS.filter((p) => standardIds.has(p.id)).map((preset) => {
      const presetGrams = getPresetWeightGrams(preset.id);
      const exactMatch = presetGrams !== null && currentGrams !== null && presetGrams === currentGrams;
      return {
        id: preset.id,
        label: preset.label,
        priceLocal: String(
          exactMatch ? Math.max(1, Math.round(prodPriceLocal)) : roundNicePrice(base1Kg * preset.kgRatio)
        ),
        serves: preset.serves,
      };
    });
    setProdVariants(generated);
  };

  const addCustomVariantRow = () => {
    if (prodVariants.length >= 12) return;
    setProdVariants((prev) => [
      ...prev,
      {
        id: `var-${Date.now()}-${prev.length + 1}`,
        label: '',
        priceLocal: String(Math.max(1, prodPriceLocal)),
        serves: '',
      },
    ]);
  };

  const toggleProdDietaryTag = (tag: string) => {
    setProdDietaryTags((prev) => {
      const adding = !prev.includes(tag);
      if (adding && !prodFoodType && /^(eggless|pure\s*veg|vegan|jain)$/i.test(tag.trim())) {
        setProdFoodType('veg');
      }
      return adding ? [...prev, tag] : prev.filter((t) => t !== tag);
    });
  };

  const toggleProdColorOption = (colorName: string) => {
    setProdDisableColorSelector(false);
    setProdColorOptions((prev) =>
      prev.some((c) => c.toLowerCase() === colorName.toLowerCase())
        ? prev.filter((c) => c.toLowerCase() !== colorName.toLowerCase())
        : prev.length < 24
          ? [...prev, colorName]
          : prev
    );
  };

  const addCustomProdColor = () => {
    const cleaned = prodCustomColorInput.trim().slice(0, 36);
    if (!cleaned) return;
    setProdDisableColorSelector(false);
    setProdColorOptions((prev) => {
      if (prev.length >= 24 || prev.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return [...prev, cleaned];
    });
    setProdCustomColorInput('');
  };

  const toggleProdBuilderPreset = (presetId: BuilderPresetId) => {
    setProdBuilderPresets((prev) =>
      prev.includes(presetId) ? prev.filter((p) => p !== presetId) : [...prev, presetId]
    );
  };

  const handleSaveProduct = async (e: FormEvent, vendor: Vendor) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    if (
      !isAdminEditor &&
      !isPaidPlanTier(vendor.planTier) &&
      !editingProductId &&
      vendor.products.length >= FREE_PLAN_MAX_PRODUCTS
    ) {
      onNotify(
        `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Upgrade to the Business Plan for unlimited products.`
      );
      return;
    }
    if (leadModeMasterEnabled && vendor.orderingConfig?.leadModeEnabled !== false) {
      const prodHit = findPhoneOrContactMatch(prodDesc);
      if (prodHit) {
        onNotify(formatVendorContactBlockMessage(prodHit, 'Product description'));
        return;
      }
    }
    setBusyId(vendor.id);
    try {
      const cleanedVariants: VendorProductVariant[] = prodVariants
        .map((v, idx) => {
          const label = v.label.trim().slice(0, 32);
          const localVal = Number(v.priceLocal);
          if (!label || !Number.isFinite(localVal) || localVal <= 0) return null;
          return {
            id: v.id || `var-${idx + 1}`,
            label,
            priceUsd: Math.max(0.1, localToUsd(localVal, currency)),
            ...(v.serves.trim() ? { serves: v.serves.trim().slice(0, 40) } : {}),
          };
        })
        .filter((v): v is VendorProductVariant => Boolean(v))
        .slice(0, 12);

      const formattedServes =
        cleanedVariants.length >= 2
          ? `${cleanedVariants[0].label} – ${cleanedVariants[cleanedVariants.length - 1].label}`
          : cleanedVariants.length === 1
            ? cleanedVariants[0].label
            : formatProductServesLabel(prodUnitQty, prodUnitType, prodServes);

      const resolvedPriceUsd =
        cleanedVariants.length > 0
          ? Math.min(...cleanedVariants.map((v) => v.priceUsd))
          : Math.max(0.1, localToUsd(prodPriceLocal, currency));

      let resolvedImage = prodImage.trim();
      if (resolvedImage.startsWith('data:image/') && resolvedImage.length > 24000) {
        try {
          resolvedImage = await compressDataUrlImage(resolvedImage, {
            maxWidth: 420,
            maxHeight: 320,
            quality: 0.62,
            maxChars: 22000,
          });
        } catch {
          // Keep original if canvas re-compression fails
        }
      }

      const parsedAdvanceHours = Math.max(0, Math.min(168, Math.round(Number(prodAdvanceHours) || 0)));
      const parsedMinOrderQty = Math.max(0, Math.min(5000, Math.round(Number(prodMinOrderQty) || 0)));
      const parsedIncludedItems = prodIsPackage
        ? Array.from(
            new Set(
              prodIncludedItemsText
                .split(/[\n,]+/)
                .map((s) => s.replace(/^[-•*\d.)\s]+/, '').trim())
                .filter(Boolean)
                .map((s) => s.slice(0, 80))
            )
          ).slice(0, 40)
        : [];
      const existingProduct = editingProductId
        ? vendor.products.find((p) => p.id === editingProductId)
        : undefined;

      const isPartyStore = vendor.marketplace === 'party';
      const resolvedFoodType =
        prodFoodType ||
        (!isPartyStore &&
        prodDietaryTags.some((t) => /^(eggless|pure\s*veg|vegan|jain)$/i.test(t.trim()))
          ? 'veg'
          : '');
      const nextProd: VendorProduct = {
        id: editingProductId || `prod-${Date.now()}`,
        name: prodName.trim().slice(0, 100),
        serves: formattedServes.slice(0, 60),
        ...(!isPartyStore && prodUnitType !== 'custom' ? { unitQuantity: prodUnitQty.trim() || '1' } : {}),
        unitType: isPartyStore ? 'custom' : prodUnitType,
        ...(!isPartyStore && resolvedFoodType ? { foodType: resolvedFoodType } : {}),
        ...(!isPartyStore && prodDietaryTags.length > 0 ? { dietaryTags: prodDietaryTags } : {}),
        ...(isPartyStore && prodColorOptions.length > 0 ? { colorOptions: prodColorOptions } : {}),
        ...(isPartyStore &&
        prodColorOptions.length === 0 &&
        (prodDisableColorSelector ||
          (editingProductId &&
            isBalloonDecorProduct(vendor, {
              name: prodName.trim(),
              description: prodDesc.trim(),
              menuSection: prodMenuSection.trim(),
            })))
          ? { disableColorSelector: true }
          : {}),
        ...(prodMenuSection.trim() ? { menuSection: prodMenuSection.trim().slice(0, 48) } : {}),
        ...(parsedAdvanceHours > 0 ? { advanceHours: parsedAdvanceHours } : {}),
        ...(existingProduct?.inStock === false ? { inStock: false } : {}),
        ...(!isPartyStore && !prodIsPackage && prodBuilderSection.trim()
          ? { builderSection: prodBuilderSection.trim().slice(0, 60) }
          : {}),
        ...(!isPartyStore && !prodIsPackage && prodBuilderPresets.length > 0
          ? { builderPresets: prodBuilderPresets }
          : {}),
        ...(!isPartyStore && !prodIsPackage && cleanedVariants.length > 0 ? { variants: cleanedVariants } : {}),
        ...(!isPartyStore && prodIsPackage ? { isPackage: true } : {}),
        ...(!isPartyStore && prodIsPackage && parsedIncludedItems.length > 0
          ? { includedItems: parsedIncludedItems }
          : {}),
        ...(!isPartyStore && prodIsPackage && parsedMinOrderQty > 0 ? { minOrderQty: parsedMinOrderQty } : {}),
        showInShop: prodShowInShop,
        itemType: prodItemType,
        ...(existingProduct?.adminHiddenFromShop ? { adminHiddenFromShop: true } : {}),
        ...(existingProduct?.adminHiddenReason
          ? { adminHiddenReason: existingProduct.adminHiddenReason }
          : {}),
        ...(existingProduct?.adminFeaturedInShop ? { adminFeaturedInShop: true } : {}),
        priceUsd: resolvedPriceUsd,
        priceConfirmed: true,
        description:
          prodDesc.trim().slice(0, 400) ||
          (!isPartyStore && prodIsPackage && parsedIncludedItems.length > 0
            ? `Includes ${parsedIncludedItems.slice(0, 4).join(', ')}${parsedIncludedItems.length > 4 ? ` + ${parsedIncludedItems.length - 4} more` : ''}`
            : prodName.trim()),
        image: resolvedImage,
      };
      let updatedProducts = editingProductId
        ? vendor.products.map((p) =>
            p.id === editingProductId ? { ...nextProd, ...(p.tag ? { tag: p.tag } : {}) } : p
          )
        : [...vendor.products, nextProd];

      // Auto-optimize oversized inline product thumbnails to keep total vendor document compact
      // (well under Firestore's 1MB doc cap and cutting read/write quota usage by ~70%)
      const totalImageChars = updatedProducts.reduce(
        (sum, p) => sum + (p.image?.startsWith('data:image/') ? p.image.length : 0),
        0
      );
      if (totalImageChars > 420000) {
        const targetPerPhoto = Math.max(
          10000,
          Math.min(20000, Math.floor(420000 / Math.max(1, updatedProducts.length)))
        );
        updatedProducts = await Promise.all(
          updatedProducts.map(async (p) => {
            if (!p.image || !p.image.startsWith('data:image/') || p.image.length <= targetPerPhoto) {
              return p;
            }
            try {
              const smaller = await compressDataUrlImage(p.image, {
                maxWidth: 360,
                maxHeight: 270,
                quality: 0.58,
                maxChars: targetPerPhoto,
              });
              return { ...p, image: smaller };
            } catch {
              return p;
            }
          })
        );
      }

      const nextStartingUsd = computeVendorStartingPriceUsd({
        products: updatedProducts,
      });

      await updateVendorInCloud(vendor.id, {
        products: updatedProducts,
        startingPriceUsd: nextStartingUsd,
      });
      const wasEdit = Boolean(editingProductId);
      resetProductForm();
      setAddingProductForId(null);
      onNotify(
        wasEdit
          ? `Updated "${nextProd.name}" on ${vendor.name} in the cloud!`
          : `Added "${nextProd.name}" to ${vendor.name} in the cloud!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const lower = msg.toLowerCase();
      onNotify(
        lower.includes('quota') || lower.includes('resource-exhausted')
          ? 'Firestore daily quota temporarily reached. Your existing products are safe — wait a moment or upgrade quota in Firebase Console.'
          : lower.includes('permission')
            ? 'Could not save product — permission denied. Please refresh or sign in again.'
            : lower.includes('exceeds the maximum') || lower.includes('too large')
              ? 'Storefront photo data is too large. Try using smaller or fewer product photos.'
              : msg || 'Could not save product right now. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveProduct = async (vendor: Vendor, productId: string) => {
    setBusyId(vendor.id);
    try {
      const remaining = vendor.products.filter((p) => p.id !== productId);
      await updateVendorInCloud(vendor.id, {
        products: remaining,
        startingPriceUsd: computeVendorStartingPriceUsd({ products: remaining }),
      });
      if (editingProductId === productId) {
        resetProductForm();
        setAddingProductForId(null);
      }
      setConfirmDeleteProdKey(null);
      onNotify(`Deleted product from ${vendor.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.toLowerCase().includes('permission')
          ? 'Could not remove product — permission denied. Please refresh or sign in again.'
          : 'Could not remove product right now. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteVendor = async (vendor: Vendor) => {
    setBusyId(vendor.id);
    try {
      await deleteVendorInCloud(vendor.id);
      setConfirmDeleteVendorId(null);
      onNotify(`${vendor.name} removed from cloud directory.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.toLowerCase().includes('permission')
          ? 'Could not delete storefront — permission denied. Please refresh or sign in again.'
          : 'Could not delete storefront right now. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateVendorGps = async (vendor: Vendor) => {
    setBusyId(vendor.id);
    try {
      const coords = await requestBrowserGpsLocation();
      await updateVendorInCloud(vendor.id, { lat: coords.lat, lng: coords.lng });
      onNotify(`Updated ${vendor.name} GPS pin to ${coords.lat}, ${coords.lng}.`);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Could not read GPS location. Allow location permission and try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitQuote = async (e: FormEvent, req: EventRequest) => {
    e.preventDefault();
    if (!user) return;
    const chosenVendor = myVendors.find((v) => v.id === quoteVendorId) ?? myVendors[0];
    if (!chosenVendor) {
      onNotify('Publish a storefront first so you can send quotes on Event Board leads!');
      return;
    }
    if (quoteMessage.trim().length < 5) return;
    if (leadModeMasterEnabled && chosenVendor.orderingConfig?.leadModeEnabled !== false) {
      const quoteHit = findPhoneOrContactMatch(quoteMessage);
      if (quoteHit) {
        onNotify(formatVendorContactBlockMessage(quoteHit, 'Quote message'));
        return;
      }
    }

    setBusyId(req.id);
    try {
      await submitEventQuoteInCloud(
        req,
        user.uid,
        chosenVendor,
        Math.max(1, localToUsd(quotePriceLocal, currency)),
        quoteMessage.trim()
      );
      setQuotingRequestId(null);
      setQuoteMessage('');
      onNotify(`Quote sent to ${req.customerName} for ${req.occasion} in ${req.city}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(msg || 'Could not send quote right now. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeadStatus = async (
    leadId: string,
    status:
      | 'New Order'
      | 'Accepted'
      | 'Preparing'
      | 'Out for Delivery'
      | 'Confirmed Enquiry'
      | 'Completed'
      | 'Cancelled'
  ) => {
    setBusyId(leadId);
    try {
      await updateBookingStatusInCloud(leadId, status);
      onNotify(`Order status updated to "${status}".`);
    } finally {
      setBusyId(null);
    }
  };

  const buildOrderStatusWhatsAppHref = (lead: BookingEnquiry) => {
    const rawDigits = (lead.customerEmail || '').replace(/[^\d]/g, '');
    const hasPhone = rawDigits.length >= 10 && rawDigits.length <= 15;
    const msg = [
      `Hi ${lead.customerName}!`,
      `Update on your order ${lead.reference} with ${lead.vendorName}:`,
      `Status: ${lead.status}`,
      `Order: ${lead.packageName}`,
      `Date: ${lead.eventDate}`,
      `Thank you for ordering directly with us!`,
    ].join('\n');
    return hasPhone
      ? `https://wa.me/${rawDigits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Vendor Cloud Dashboard"
      onClick={() => {
        if (!needsLeadTermsAcceptance) onClose();
      }}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
              <Store className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-foreground">
                My Store Dashboard
              </h2>
              <p className="truncate text-xs text-muted-foreground">
                {user
                  ? `Signed in as ${formatUserDisplayLabel(user)}`
                  : 'Sign in with Google, Mobile Number, or Email'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {user && onOpenGrowthHub && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGrowthHub();
                }}
                className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground md:inline-flex"
              >
                <BookOpen className="size-3.5" aria-hidden="true" />
                <span>Growth Tips</span>
              </button>
            )}
            {onOpenPricingKit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPricingKit();
                }}
                className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground md:inline-flex"
              >
                <Calculator className="size-3.5" aria-hidden="true" />
                Cake Pricing Kit
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground sm:px-3"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Store Dashboard"
              className="grid size-9 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!user ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
              <Store className="size-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold text-foreground">
              Sign in to manage your store
            </h3>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Edit menu items &amp; prices, upload photos, reply to customer leads, and share your
              WhatsApp menu link — with Google, Mobile Number, or Email.
            </p>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="mt-6 inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-extrabold text-brand-foreground shadow-md transition-transform hover:scale-[1.02] hover:bg-brand-hover"
            >
              <LogIn className="size-4" aria-hidden="true" />
              Sign In / Create Account
            </button>
          </div>
        ) : (
          <>
            {/* Blocking one-time updated Terms card for existing vendors */}
            {needsLeadTermsAcceptance && (
              <div
                role="alert"
                className="border-b border-amber-500/45 bg-amber-500/12 px-6 py-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
                      <ShieldCheck className="size-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1 text-xs">
                      <h3 className="text-sm font-extrabold text-foreground">
                        Please accept our updated Terms about quote requests (leads)
                      </h3>
                      <p className="leading-relaxed text-muted-foreground">
                        Before you can tap <strong className="text-foreground">Accept lead</strong>{' '}
                        and unlock customer contact details, please review and agree to{' '}
                        <button
                          type="button"
                          onClick={() => onOpenLegalPolicy?.('terms', 'terms-vendor-leads')}
                          className="cursor-pointer font-bold text-brand underline"
                        >
                          Terms section 6 (Vendor responsibilities for leads)
                        </button>{' '}
                        (version <code className="font-mono font-semibold text-foreground">2026-12-05</code>).
                        You can still see incoming leads in your inbox with contact details hidden
                        until you agree.
                      </p>
                      {leadTermsError && (
                        <p className="font-semibold text-red-700 dark:text-red-300">
                          {leadTermsError}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenLegalPolicy?.('terms', 'terms-vendor-leads')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
                    >
                      Read Terms section 6
                    </button>
                    <button
                      type="button"
                      disabled={acceptingLeadTerms}
                      onClick={() => void handleAcceptUpdatedLeadTerms()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover disabled:opacity-50"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      {acceptingLeadTerms ? 'Saving…' : 'I agree'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2.5 sm:px-6 sm:py-3">
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setTab('storefronts')}
                  className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    tab === 'storefronts'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Store className="size-3.5 text-brand" aria-hidden="true" />
                  My Store{myVendors.length > 0 ? ` (${myVendors.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('leads')}
                  className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    tab === 'leads'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <ShoppingBag className="size-3.5 text-brand" aria-hidden="true" />
                  Leads &amp; Orders ({platformLeads.length + vendorLeads.length})
                  {newPlatformLeadCount > 0 && (
                    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-brand-foreground">
                      {newPlatformLeadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('board')}
                  className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    tab === 'board'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Megaphone className="size-3.5 text-brand" aria-hidden="true" />
                  Event Board ({openEventRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('growth')}
                  className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    tab === 'growth'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Globe2 className="size-3.5 text-brand" aria-hidden="true" />
                  Grow &amp; Tools
                </button>
                {showStampCardTab && (
                  <button
                    type="button"
                    onClick={() => setTab('stamp-card')}
                    className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      tab === 'stamp-card'
                        ? 'bg-brand text-brand-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <QrCode className="size-3.5" aria-hidden="true" />
                    Stamp Card
                  </button>
                )}
                {loyaltyEnabled && (
                  <button
                    type="button"
                    onClick={() => setTab('loyalty')}
                    className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      tab === 'loyalty'
                        ? 'bg-brand text-brand-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <QrCode className="size-3.5" aria-hidden="true" />
                    Loyalty &amp; QR
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenListModal('free');
                }}
                className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover whitespace-nowrap"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Add Store</span>
                <span className="sm:hidden">New</span>
              </button>
            </div>

            {newPlatformLeadCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand/30 bg-brand-soft/60 px-6 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <span className="inline-flex size-2 rounded-full bg-brand" aria-hidden="true" />
                  <span>
                    Leads waiting: You have {newPlatformLeadCount} new customer quote{' '}
                    {newPlatformLeadCount === 1 ? 'request' : 'requests'} waiting for a reply.
                  </span>
                </div>
                {tab !== 'leads' && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('leads');
                      setLeadsSubTab('quotes');
                    }}
                    className="cursor-pointer rounded-lg bg-brand px-3 py-1 text-[11px] font-extrabold text-brand-foreground hover:bg-brand-hover"
                  >
                    Open Leads Inbox
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3.5 sm:p-6">
              {tab === 'storefronts' ? (
                myVendors.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border p-8 text-center sm:p-10">
                    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
                      <Store className="size-6" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-base font-extrabold text-foreground">
                      Create your free storefront in 2 minutes
                    </p>
                    <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
                      Add your bakery name, WhatsApp number, and 1st cake photo to get your own
                      shareable menu link &amp; free QR poster. {commissionPolicyText}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenListModal('free');
                      }}
                      className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Create My Free Storefront
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {myVendors.map((v) => {
                      const isBusy = busyId === v.id;
                      const isPaused = v.status === 'paused';
                      const isEditing = editingVendorId === v.id;
                      const moreToolsOpen = moreToolsVendorId === v.id;
                      const storeLiveUrl =
                        typeof window !== 'undefined' && window.location.origin.startsWith('http')
                          ? `${window.location.origin}/v/${v.slug}`
                          : `https://www.findmybites.com/v/${v.slug}`;
                      const waShareUrl = `https://wa.me/?text=${encodeURIComponent(
                        `Hi! Check out my menu & order fresh from ${v.name} (${v.area || v.city}) on FindMyBites:\n${storeLiveUrl}`
                      )}`;
                      return (
                        <div
                          key={v.id}
                          className="rounded-2xl border border-border bg-background p-4 sm:p-5"
                        >
                          {/* Clean Store Header Strip */}
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex min-w-0 items-start gap-3">
                              {(v.logo || v.image) && (
                                <img
                                  src={v.logo || v.image}
                                  alt={v.name}
                                  width={48}
                                  height={48}
                                  loading="lazy"
                                  decoding="async"
                                  className={
                                    v.logo
                                      ? 'size-12 shrink-0 rounded-xl border border-border bg-white p-1 object-contain'
                                      : 'size-12 shrink-0 rounded-xl border border-border object-cover'
                                  }
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h3 className="text-base font-extrabold text-foreground">
                                    {v.name}
                                  </h3>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      v.status === 'pending_review'
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : isPaused
                                          ? 'bg-amber-500/15 text-amber-600'
                                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {v.status === 'pending_review'
                                      ? 'Pending Review'
                                      : isPaused
                                        ? 'Paused'
                                        : 'Live'}
                                  </span>
                                  {v.planTier !== 'free' && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                                      <Crown className="size-3" aria-hidden="true" />
                                      Business
                                    </span>
                                  )}
                                  {v.customBuilderEnabled && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                                      <Package className="size-3" aria-hidden="true" />
                                      {
                                        getCustomBuilderModeConfig(
                                          v.customBuilderMode ??
                                            suggestBuilderModeForCategory(v.category)
                                        ).label
                                      }
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {v.category} · {v.area ? `${v.area}, ` : ''}
                                  {v.city} · {v.products.length}{' '}
                                  {v.products.length === 1 ? 'item' : 'items'}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="truncate font-mono font-semibold text-brand">
                                    findmybites.com/v/{v.slug}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(storeLiveUrl).catch(() => {});
                                      setCopiedStoreId(v.id);
                                      onNotify(`Copied storefront link for ${v.name}`);
                                      window.setTimeout(
                                        () => setCopiedStoreId((cur) => (cur === v.id ? null : cur)),
                                        2200
                                      );
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                                  >
                                    {copiedStoreId === v.id ? (
                                      <>
                                        <Check className="size-3 text-emerald-600" />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="size-3" />
                                        Copy Link
                                      </>
                                    )}
                                  </button>
                                </div>
                                {v.promoBanner && (
                                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand">
                                    <Sparkles className="size-3" aria-hidden="true" />
                                    Offer: {v.promoBanner}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenVendorWebsite(v);
                                }}
                                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
                              >
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                                View Live Page
                              </button>
                              {onOpenBioLink && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenBioLink(v);
                                  }}
                                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                >
                                  <Link2 className="size-3.5" aria-hidden="true" />
                                  Bio Link
                                </button>
                              )}
                            </div>
                          </div>

                          {/* 4 Everyday Primary Quick Actions */}
                          <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <button
                              type="button"
                              onClick={() => openAddProductForm(v.id, false)}
                              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-extrabold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
                            >
                              <Plus className="size-4 shrink-0" aria-hidden="true" />
                              Add Menu Item
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingVendor(v, 'basics')}
                              className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                                isEditing
                                  ? 'border-brand bg-brand-soft text-brand'
                                  : 'border-border bg-card text-foreground hover:border-brand hover:text-brand'
                              }`}
                            >
                              <Edit3 className="size-4 shrink-0 text-brand" aria-hidden="true" />
                              {isEditing ? 'Close Editor' : 'Edit Store Info'}
                            </button>
                            <a
                              href={waShareUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => onTrackShare?.(v.id)}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#1ebe5d]"
                            >
                              <Share2 className="size-4 shrink-0" aria-hidden="true" />
                              Share WhatsApp
                            </a>
                            <button
                              type="button"
                              onClick={() => setQrVendor(v)}
                              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-extrabold text-foreground transition-colors hover:border-brand hover:text-brand"
                            >
                              <QrCode className="size-4 shrink-0 text-brand" aria-hidden="true" />
                              QR Poster
                            </button>
                          </div>

                          {/* Quick-Jump Shortcuts + Collapsible More Settings */}
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditingVendor(v, 'photos')}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                              >
                                <ImagePlus className="size-3.5 text-brand" aria-hidden="true" />
                                Photos &amp; Cover
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditingVendor(v, 'delivery')}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                              >
                                <Truck className="size-3.5 text-brand" aria-hidden="true" />
                                Delivery &amp; UPI
                              </button>
                              <button
                                type="button"
                                onClick={() => setPromoVendor(v)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-brand-border bg-brand-soft/60 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand-soft"
                              >
                                <Instagram className="size-3.5" aria-hidden="true" />
                                Story Card
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setMoreToolsVendorId((cur) => (cur === v.id ? null : v.id))
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:border-brand/50 hover:text-foreground"
                            >
                              <SlidersHorizontal className="size-3" aria-hidden="true" />
                              More tools
                              {moreToolsOpen ? (
                                <ChevronUp className="size-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="size-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>

                          {/* Collapsible Advanced / Infrequent Store Controls */}
                          {moreToolsOpen && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/25 p-2.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateVendorGps(v)}
                                title={`Current pin: ${v.lat}, ${v.lng}`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
                              >
                                <LocateFixed className="size-3.5 text-brand" aria-hidden="true" />
                                Set GPS Pin
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleCustomBuilder(v)}
                                title={
                                  isPaidPlanTier(v.planTier)
                                    ? 'Toggle Custom Plate / Box Menu Builder'
                                    : 'Business Plan feature — Free stores list per-plate packages & catering offerings'
                                }
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                                  !isPaidPlanTier(v.planTier)
                                    ? 'border-border bg-muted/60 text-muted-foreground hover:border-brand/50 hover:text-foreground'
                                    : v.customBuilderEnabled
                                      ? 'border-brand bg-brand text-brand-foreground hover:bg-brand-hover'
                                      : 'border-brand-border bg-brand-soft/45 text-brand hover:bg-brand-soft'
                                }`}
                              >
                                {isPaidPlanTier(v.planTier) ? (
                                  <Package className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <Crown className="size-3.5 text-brand" aria-hidden="true" />
                                )}
                                {!isPaidPlanTier(v.planTier)
                                  ? 'Menu Builder · Business'
                                  : v.customBuilderEnabled
                                    ? 'Builder ON'
                                    : 'Custom Builder'}
                              </button>
                              {razorpayLive ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRazorpayBillingCycle('monthly');
                                    setRazorpayBillingVendor(v);
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                                    isPaidPlanTier(v.planTier)
                                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                                      : 'border-brand bg-brand text-brand-foreground hover:bg-brand-hover'
                                  }`}
                                >
                                  <CreditCard className="size-3.5" aria-hidden="true" />
                                  {isPaidPlanTier(v.planTier)
                                    ? 'Razorpay Billing'
                                    : 'Subscribe · Razorpay'}
                                </button>
                              ) : !isPaidPlanTier(v.planTier) ? (
                                <a
                                  href={foundingWaitlistHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1ebe5d]"
                                >
                                  <MessageCircle className="size-3.5" aria-hidden="true" />
                                  Founding Vendor Waitlist
                                </a>
                              ) : null}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleChristmasHighlight(v)}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                                  v.christmasSpecial
                                    ? 'border-amber-500 bg-amber-500 text-neutral-950 hover:bg-amber-400'
                                    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300'
                                }`}
                              >
                                <Sparkles className="size-3.5" aria-hidden="true" />
                                {v.christmasSpecial ? 'In New Year Spotlight' : 'Feature New Year'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleStatus(v)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-50"
                              >
                                {isPaused ? (
                                  <>
                                    <PlayCircle className="size-3.5 text-emerald-500" />
                                    Resume Store
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="size-3.5 text-amber-500" />
                                    Pause Store
                                  </>
                                )}
                              </button>
                              {confirmDeleteVendorId === v.id ? (
                                <span className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2 py-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteVendor(v)}
                                    className="cursor-pointer rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteVendorId(null)}
                                    className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteVendorId(v.id)}
                                  aria-label={`Delete ${v.name}`}
                                  title="Delete storefront"
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:border-red-500 hover:text-red-500 disabled:opacity-50"
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                  Delete
                                </button>
                              )}
                            </div>
                          )}

                          {/* Onboarding Setup Checklist (until all 4 milestones complete) */}
                          <StoreOnboardingChecklist
                            vendor={v}
                            onEditStore={() => startEditingVendor(v, 'basics')}
                            onAddProduct={() => openAddProductForm(v.id, false)}
                            onOpenQr={() => setQrVendor(v)}
                            onShared={(vid) => onTrackShare?.(vid)}
                          />

                          {/* Real Cloud Analytics Strip */}
                          <StorefrontAnalyticsStrip
                            vendor={v}
                            currency={currency}
                            razorpayLive={razorpayLive}
                            businessPhone={businessPhone}
                            onUpgradePlan={(target, plan) => void handleUpgradePlan(target, plan)}
                          />

                          {/* Clean 4-Tab Storefront Editor */}
                          {isEditing && (
                            <form
                              onSubmit={(e) => void handleSaveVendorEdit(e, v)}
                              className="mt-4 space-y-3.5 rounded-2xl border border-brand-border bg-brand-soft/20 p-3.5 sm:p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-extrabold uppercase tracking-wide text-brand">
                                  Edit Storefront
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setEditingVendorId(null)}
                                  className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                                >
                                  Close
                                </button>
                              </div>

                              {/* 4-Tab Section Switcher */}
                              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background p-1 sm:grid-cols-4">
                                {(
                                  [
                                    { id: 'basics' as const, label: '1. Store Info' },
                                    { id: 'photos' as const, label: '2. Photos & Plan' },
                                    { id: 'delivery' as const, label: '3. Delivery & UPI' },
                                    { id: 'more' as const, label: '4. Bio Link & Builder' },
                                  ] as const
                                ).map((sec) => (
                                  <button
                                    key={sec.id}
                                    type="button"
                                    onClick={() => setEditSection(sec.id)}
                                    className={`min-h-[36px] cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                                      editSection === sec.id
                                        ? 'bg-brand text-brand-foreground shadow-xs'
                                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                                    }`}
                                  >
                                    {sec.label}
                                  </button>
                                ))}
                              </div>

                              {editSection === 'basics' && (
                              <div className="space-y-3">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    Business Name
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    {v.marketplace === 'party' ? 'Owner Name (Optional)' : 'Baker / Owner Name (Optional)'}
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={80}
                                    value={editOwnerName}
                                    onChange={(e) => setEditOwnerName(e.target.value)}
                                    placeholder="e.g. Priya Sharma"
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    WhatsApp Number
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={editWhatsapp}
                                    onChange={(e) => setEditWhatsapp(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                  />
                                </div>
                              </div>

                              {/* Primary + Multi-Select Categories */}
                              {(() => {
                                const availableCats: readonly string[] =
                                  v.marketplace === 'party' ? PARTY_CATEGORIES : FOOD_CATEGORIES;
                                const extraOptions = availableCats.filter(
                                  (c) => c !== editCategory
                                );
                                return (
                                  <div className="space-y-2.5 rounded-xl border border-border bg-background/80 p-3">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-foreground">
                                        {v.marketplace === 'party'
                                          ? 'Primary Event Category'
                                          : 'Primary Food Category'}
                                      </label>
                                      <select
                                        value={editCategory}
                                        onChange={(e) => {
                                          const nextCat = e.target.value;
                                          setEditCategory(nextCat);
                                          setEditExtraCategories((prev) =>
                                            prev.filter((c) => c !== nextCat)
                                          );
                                        }}
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                      >
                                        {!availableCats.includes(editCategory) && editCategory && (
                                          <option value={editCategory}>{editCategory}</option>
                                        )}
                                        {availableCats.map((cat) => (
                                          <option key={cat} value={cat}>
                                            {cat}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        <label className="block text-[11px] font-semibold text-foreground">
                                          Also List This Store Under (Multi-Select Categories)
                                        </label>
                                        <span className="text-[10px] font-semibold text-brand">
                                          {editExtraCategories.length + 1}{' '}
                                          {editExtraCategories.length === 0
                                            ? 'category'
                                            : 'categories'}{' '}
                                          selected
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                                        Select all services this store offers so customers find it under every selected category without creating another store.
                                      </p>
                                      <div className="mt-2 flex flex-wrap gap-1.5">
                                        {extraOptions.map((cat) => {
                                          const checked = editExtraCategories.includes(cat);
                                          return (
                                            <button
                                              key={cat}
                                              type="button"
                                              onClick={() =>
                                                setEditExtraCategories((prev) =>
                                                  prev.includes(cat)
                                                    ? prev.filter((item) => item !== cat)
                                                    : [...prev, cat]
                                                )
                                              }
                                              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                                checked
                                                  ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                                                  : 'border-border bg-card text-foreground hover:border-brand/60 hover:bg-brand-soft/40'
                                              }`}
                                            >
                                              {checked && (
                                                <Check className="size-3 shrink-0" aria-hidden="true" />
                                              )}
                                              {cat}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })()}

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    Tagline
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={editTagline}
                                    onChange={(e) => setEditTagline(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    Seasonal / Festival Promo Banner (Optional)
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={120}
                                    value={editPromoBanner}
                                    onChange={(e) => setEditPromoBanner(e.target.value)}
                                    placeholder="e.g. 10% Off Wedding Cakes this month!"
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    About Description
                                  </label>
                                  <button
                                    type="button"
                                    disabled={storeBioAiWriting}
                                    onClick={() => void handleWriteStoreBioWithAi(v)}
                                    title="Use AI to write or polish your bakery/store bio from your name, area & menu items"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-brand bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
                                  >
                                    {storeBioAiWriting ? (
                                      <>
                                        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                                        Writing…
                                      </>
                                    ) : (
                                      <>
                                        <Sparkles className="size-3" aria-hidden="true" />
                                        Write with AI
                                      </>
                                    )}
                                  </button>
                                </div>
                                <textarea
                                  rows={3}
                                  required
                                  value={editDescription}
                                  onChange={(e) => {
                                    setEditDescription(e.target.value);
                                    setStoreBioAiError(null);
                                  }}
                                  placeholder="Tell customers about your bakery, specialties, or event services — or click Write with AI."
                                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                />
                                {storeBioAiError && (
                                  <p className="mt-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                    {storeBioAiError}
                                  </p>
                                )}
                              </div>

                              {/* Starting Price Box Editor */}
                              <div className="space-y-2.5 rounded-xl border border-brand-border/70 bg-brand-soft/30 p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-foreground">
                                    Starting Price Card (Shown at Top Right of Storefront)
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => setEditShowSecondaryPrice((prev) => !prev)}
                                    className="cursor-pointer rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-bold text-foreground hover:border-brand hover:text-brand"
                                  >
                                    {editShowSecondaryPrice ? 'Hide 2nd Row' : '+ Add 2nd Price Row'}
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-foreground">
                                      Starting Price ({CURRENCIES[currency].symbol.trim()})
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={editStartingPriceLocal}
                                      onChange={(e) => setEditStartingPriceLocal(e.target.value)}
                                      placeholder={v.marketplace === 'party' ? 'e.g. 15000' : 'e.g. 200'}
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs font-semibold text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-foreground">
                                      Price Unit
                                    </label>
                                    <select
                                      value={editStartingPriceUnit}
                                      onChange={(e) => setEditStartingPriceUnit(e.target.value)}
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    >
                                      {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                                        <option key={unit} value={unit}>
                                          {unit}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-foreground">
                                      Right-Side Label
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={40}
                                      value={editStartingPriceLabel}
                                      onChange={(e) => setEditStartingPriceLabel(e.target.value)}
                                      placeholder={v.marketplace === 'party' ? 'e.g. Starting Package' : 'e.g. Veg Price'}
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                </div>
                                {editShowSecondaryPrice && (
                                  <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-3">
                                    <div>
                                      <label className="block text-[10px] font-semibold text-foreground">
                                        2nd Price ({CURRENCIES[currency].symbol.trim()})
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={editSecondaryPriceLocal}
                                        onChange={(e) => setEditSecondaryPriceLocal(e.target.value)}
                                        placeholder={v.marketplace === 'party' ? 'e.g. 50000' : 'e.g. 350'}
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs font-semibold text-foreground"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold text-foreground">
                                        2nd Unit
                                      </label>
                                      <select
                                        value={editSecondaryPriceUnit}
                                        onChange={(e) => setEditSecondaryPriceUnit(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                      >
                                        {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                                          <option key={unit} value={unit}>
                                            {unit}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold text-foreground">
                                        2nd Label
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={40}
                                        value={editSecondaryPriceLabel}
                                        onChange={(e) => setEditSecondaryPriceLabel(e.target.value)}
                                        placeholder={v.marketplace === 'party' ? 'e.g. Wedding Package' : 'e.g. Non-Veg Price'}
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Location, Custom City & Pan-India / Multi-State Delivery Coverage */}
                              {(() => {
                                const editRegions = STATES_BY_COUNTRY[v.country] || [];
                                const activeEditState = editState || v.state || editRegions[0]?.name || '';
                                const editStateObj =
                                  editRegions.find(
                                    (s) => s.name.toLowerCase() === activeEditState.toLowerCase()
                                  ) || editRegions[0];
                                const hasCustomStateOption =
                                  Boolean(activeEditState) &&
                                  !editRegions.some(
                                    (s) => s.name.toLowerCase() === activeEditState.toLowerCase()
                                  );
                                return (
                                  <div className="space-y-3 rounded-xl border border-border bg-card p-3">
                                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-foreground">
                                      <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                                      Location, Custom Cities &amp; Delivery Coverage ({v.country})
                                    </p>
                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-foreground">
                                          {COUNTRY_REGION_LABEL[v.country]}
                                        </label>
                                        <select
                                          value={editStateObj && !hasCustomStateOption ? editStateObj.name : activeEditState}
                                          onChange={(e) => {
                                            const nextSt = e.target.value;
                                            setEditState(nextSt);
                                            const stObj = editRegions.find((s) => s.name === nextSt);
                                            if (stObj) {
                                              setEditCity(stObj.cities[0] || stObj.name);
                                              setEditCustomCityMode(false);
                                            }
                                          }}
                                          className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                        >
                                          {hasCustomStateOption && (
                                            <option value={activeEditState}>{activeEditState}</option>
                                          )}
                                          {editRegions.map((st) => (
                                            <option key={st.name} value={st.name}>
                                              {st.name}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      <div>
                                        <div className="flex items-center justify-between gap-1">
                                          <label className="block text-[11px] font-semibold text-foreground">
                                            City
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (editCustomCityMode) {
                                                setEditCustomCityMode(false);
                                                if (
                                                  editStateObj?.cities[0] &&
                                                  !editStateObj.cities.includes(editCity)
                                                ) {
                                                  setEditCity(editStateObj.cities[0]);
                                                }
                                              } else {
                                                setEditCustomCityMode(true);
                                                setEditCity('');
                                              }
                                            }}
                                            className="cursor-pointer text-[10px] font-bold text-brand hover:underline"
                                          >
                                            {editCustomCityMode ? 'Pick list' : '+ Custom City'}
                                          </button>
                                        </div>
                                        {editCustomCityMode ||
                                        (editStateObj &&
                                          !editStateObj.cities.includes(editCity) &&
                                          editCity.trim() !== '') ? (
                                          <input
                                            type="text"
                                            required
                                            value={editCity}
                                            onChange={(e) => setEditCity(e.target.value)}
                                            placeholder="Type custom city name"
                                            className="mt-1 w-full rounded-lg border border-brand/60 bg-background px-2.5 py-1.5 text-xs text-foreground"
                                          />
                                        ) : (
                                          <select
                                            value={editCity}
                                            onChange={(e) => {
                                              if (e.target.value === '__custom__') {
                                                setEditCustomCityMode(true);
                                                setEditCity('');
                                              } else {
                                                setEditCity(e.target.value);
                                              }
                                            }}
                                            className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                          >
                                            {(editStateObj?.cities || [editCity]).map((ct) => (
                                              <option key={ct} value={ct}>
                                                {ct}
                                              </option>
                                            ))}
                                            <option value="__custom__">+ Create Custom City…</option>
                                          </select>
                                        )}
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-semibold text-foreground">
                                          Locality / Area
                                        </label>
                                        <input
                                          type="text"
                                          value={editArea}
                                          onChange={(e) => setEditArea(e.target.value)}
                                          placeholder="e.g. Jubilee Hills"
                                          className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-semibold text-foreground">
                                        Additional Delivery Cities (Optional, comma separated)
                                      </label>
                                      <input
                                        type="text"
                                        value={editExtraCities}
                                        onChange={(e) => setEditExtraCities(e.target.value)}
                                        placeholder="e.g. Secunderabad, Vijayawada, Khammam"
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                      />
                                    </div>

                                    <StateCoveragePicker
                                      country={v.country}
                                      primaryState={editState || v.state}
                                      allStatesCoverage={editAllStatesCoverage}
                                      serviceStates={editServiceStates}
                                      onChangeAllStates={setEditAllStatesCoverage}
                                      onChangeServiceStates={setEditServiceStates}
                                      compact
                                    />
                                  </div>
                                );
                              })()}

                              {/* New Year Cakes Spotlight Controls */}
                              <div className="rounded-xl border border-amber-500/35 bg-[#1B1410] p-3 text-white">
                                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-amber-200">
                                  <input
                                    type="checkbox"
                                    checked={editChristmasSpecial}
                                    onChange={(e) => setEditChristmasSpecial(e.target.checked)}
                                    className="size-4 accent-amber-400"
                                  />
                                  <Sparkles className="size-3.5" aria-hidden="true" />
                                  <span>Highlight in New Year Cakes Spotlight</span>
                                </label>
                                {editChristmasSpecial && (
                                  <input
                                    type="text"
                                    maxLength={140}
                                    value={editChristmasOffer}
                                    onChange={(e) => setEditChristmasOffer(e.target.value)}
                                    placeholder="New Year cake highlight (e.g. Custom New Year Cakes, Bento Boxes & Party Hampers)"
                                    className="mt-2 w-full rounded-lg border border-white/25 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder:text-white/50"
                                  />
                                )}
                              </div>
                              </div>
                              )}

                              {/* Custom Plate / Snack Box / Meal Box Builder Controls (Food Only, Business Plan) */}
                              {editSection === 'more' && v.marketplace !== 'party' && (
                              <div className="rounded-xl border border-brand-border bg-card p-3">
                                {!isPaidPlanTier(editPlanTier) ? (
                                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                                    <div className="flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                          <Package className="size-3.5 text-brand" aria-hidden="true" />
                                          Custom Plate / Snack Box / Meal Box Menu Builder
                                        </span>
                                        <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-brand-foreground">
                                          <Crown className="size-2.5" aria-hidden="true" />
                                          Business Plan Only
                                        </span>
                                      </div>
                                      <p className="mt-1 text-[11px] text-muted-foreground">
                                        Free stores can add per-plate packages &amp; list what you offer in catering under <strong>Products &amp; Packages</strong> below. Upgrade to the Business Plan above to unlock the interactive Build Your Own Plate / Box Menu Builder.
                                      </p>
                                    </div>
                                    {razorpayLive || isRootAdminUser ? (
                                      <button
                                        type="button"
                                        onClick={() => setEditPlanTier('business')}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover"
                                      >
                                        <Crown className="size-3" aria-hidden="true" />
                                        Switch to Business
                                      </button>
                                    ) : (
                                      <a
                                        href={foundingWaitlistHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#1ebe5d]"
                                      >
                                        <MessageCircle className="size-3" aria-hidden="true" />
                                        Join the Founding Vendor waitlist
                                      </a>
                                    )}
                                  </div>
                                ) : (
                                  <>
                                    <label className="flex cursor-pointer items-start gap-2 text-xs font-bold text-foreground">
                                      <input
                                        type="checkbox"
                                        checked={editCustomBuilderEnabled}
                                        onChange={(e) => setEditCustomBuilderEnabled(e.target.checked)}
                                        className="mt-0.5 size-4 accent-[#ef6c22]"
                                      />
                                      <div className="flex-1">
                                        <span className="inline-flex items-center gap-1.5 text-brand">
                                          <Package className="size-3.5" aria-hidden="true" />
                                          Enable Custom Plate / Snack Box / Meal Box Builder
                                        </span>
                                        <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                                          Let customers pick individual items from your catalog to build their own custom box or catering plate &amp; order directly on WhatsApp.
                                        </p>
                                      </div>
                                    </label>
                                  </>
                                )}

                                {isPaidPlanTier(editPlanTier) && editCustomBuilderEnabled && (
                                  <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-3">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-foreground">
                                        Builder Mode
                                      </label>
                                      <select
                                        value={editCustomBuilderMode}
                                        onChange={(e) => {
                                          const nextMode = e.target.value as CustomBuilderMode;
                                          setEditCustomBuilderMode(nextMode);
                                          setEditCustomBuilderMinQty(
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
                                      <label className="block text-[11px] font-semibold text-foreground">
                                        Minimum{' '}
                                        {getCustomBuilderModeConfig(editCustomBuilderMode).unitPlural}
                                      </label>
                                      <input
                                        type="number"
                                        min={1}
                                        max={5000}
                                        value={editCustomBuilderMinQty}
                                        onChange={(e) =>
                                          setEditCustomBuilderMinQty(
                                            Math.max(1, Math.min(5000, Number(e.target.value) || 1))
                                          )
                                        }
                                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-foreground">
                                        Box / Plate Fee ({currencyMeta.symbol.trim()}, optional)
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={50000}
                                        value={editCustomBuilderPackagingLocal}
                                        onChange={(e) =>
                                          setEditCustomBuilderPackagingLocal(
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

                              {/* Direct Online Ordering, UPI, Time Slots & Promo Codes */}
                              {editSection === 'delivery' && (
                              <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-card p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                      <ShoppingBag className="size-3.5" aria-hidden="true" />
                                      Online Ordering &amp; UPI Checkout
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      Accept Pickup/Delivery orders with date/time slots, cake message, promo codes &amp; direct UPI QR.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const url = `https://www.findmybites.com/v/${v.slug}?menu=1`;
                                      navigator.clipboard?.writeText(url).catch(() => {});
                                      onNotify(`Copied Clean QR Menu link: ${url}`);
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                                  >
                                    <Copy className="size-3" aria-hidden="true" />
                                    Copy QR Menu Link
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-4 border-b border-border pb-2.5 text-xs">
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-foreground">
                                    <input
                                      type="checkbox"
                                      checked={editOrderAccepting}
                                      onChange={(e) => setEditOrderAccepting(e.target.checked)}
                                      className="size-4 accent-emerald-600"
                                    />
                                    Store Open (Accepting Online Orders)
                                  </label>
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-foreground">
                                    <input
                                      type="checkbox"
                                      checked={editLeadModeEnabled}
                                      onChange={(e) => setEditLeadModeEnabled(e.target.checked)}
                                      className="size-4 accent-[#ef6c22]"
                                    />
                                    Platform Lead Mode (&ldquo;Get quote&rdquo; button)
                                  </label>
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-foreground">
                                    <input
                                      type="checkbox"
                                      checked={editOrderDelivery}
                                      onChange={(e) => setEditOrderDelivery(e.target.checked)}
                                      className="size-3.5 accent-[#ef6c22]"
                                    />
                                    Delivery
                                  </label>
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-foreground">
                                    <input
                                      type="checkbox"
                                      checked={editOrderPickup}
                                      onChange={(e) => setEditOrderPickup(e.target.checked)}
                                      className="size-3.5 accent-[#ef6c22]"
                                    />
                                    Self Pickup
                                  </label>
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-foreground">
                                    <input
                                      type="checkbox"
                                      checked={editOrderCod}
                                      onChange={(e) => setEditOrderCod(e.target.checked)}
                                      className="size-3.5 accent-[#ef6c22]"
                                    />
                                    Pay on Delivery/Pickup
                                  </label>
                                </div>

                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Delivery Fee ({currencyMeta.symbol.trim()})
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={50000}
                                      value={editOrderDeliveryFeeLocal}
                                      onChange={(e) =>
                                        setEditOrderDeliveryFeeLocal(
                                          Math.max(0, Number(e.target.value) || 0)
                                        )
                                      }
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Free Delivery Above ({currencyMeta.symbol.trim()})
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={500000}
                                      value={editOrderFreeDeliveryLocal}
                                      onChange={(e) =>
                                        setEditOrderFreeDeliveryLocal(
                                          Math.max(0, Number(e.target.value) || 0)
                                        )
                                      }
                                      placeholder="0 = disabled"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Minimum Order ({currencyMeta.symbol.trim()})
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={500000}
                                      value={editOrderMinOrderLocal}
                                      onChange={(e) => setEditOrderMinOrderLocal(e.target.value)}
                                      placeholder="Optional"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Min Pre-Order Notice (Hours)
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={168}
                                      value={editOrderMinAdvanceHours}
                                      onChange={(e) => setEditOrderMinAdvanceHours(e.target.value)}
                                      placeholder="Optional (leave blank if flexible)"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-semibold text-foreground">
                                    Delivery / Pickup Time Slots (comma separated)
                                  </label>
                                  <input
                                    type="text"
                                    value={editOrderTimeSlots}
                                    onChange={(e) => setEditOrderTimeSlots(e.target.value)}
                                    placeholder="10:00 AM – 12:00 PM, 12:00 PM – 3:00 PM, 3:00 PM – 6:00 PM, 6:00 PM – 9:00 PM"
                                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                  />
                                </div>

                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Storefront UPI ID (QR Payment)
                                    </label>
                                    <input
                                      type="text"
                                      value={editOrderUpiId}
                                      onChange={(e) => setEditOrderUpiId(e.target.value)}
                                      placeholder="yourbakery@okicici"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      UPI Account / Business Name
                                    </label>
                                    <input
                                      type="text"
                                      value={editOrderUpiName}
                                      onChange={(e) => setEditOrderUpiName(e.target.value)}
                                      placeholder={v.name}
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Razorpay / Stripe Link (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      value={editOrderPaymentLink}
                                      onChange={(e) => setEditOrderPaymentLink(e.target.value)}
                                      placeholder="https://rzp.io/l/..."
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                </div>

                                {/* Business Plan Order Limits, Holiday Dates, Advance Payment, Festival Mode & FSSAI */}
                                {!isPaidPlanTier(editPlanTier) ? (
                                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <p className="font-extrabold text-foreground">
                                          Business Plan Order Controls
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                          Upgrade to Business Plan to set daily order limits, blocked
                                          holiday dates, advance payment %, festival pre-order banners,
                                          and FSSAI Verified badge.
                                        </p>
                                      </div>
                                      {razorpayLive || isRootAdminUser ? (
                                        <button
                                          type="button"
                                          onClick={() => setEditPlanTier('business')}
                                          className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover"
                                        >
                                          Select Business Plan
                                        </button>
                                      ) : (
                                        <a
                                          href={foundingWaitlistHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1ebe5d]"
                                        >
                                          <MessageCircle className="size-3" aria-hidden="true" />
                                          Join the Founding Vendor waitlist
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-3 border-t border-border pt-3">
                                    {/* PART 2: Order Limits & Blocked Holiday Dates */}
                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-foreground">
                                          Max Orders Per Day (0 = unlimited)
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          max={500}
                                          value={editOrderMaxPerDay}
                                          onChange={(e) =>
                                            setEditOrderMaxPerDay(
                                              Math.max(0, Math.min(500, Number(e.target.value) || 0))
                                            )
                                          }
                                          placeholder="e.g. 10"
                                          className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                        />
                                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                                          Dates reaching this limit become unavailable in customer checkout.
                                        </p>
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-semibold text-foreground">
                                          Blocked Dates / Holidays ({editOrderBlockedDates.length})
                                        </label>
                                        <div className="mt-1 flex gap-1.5">
                                          <input
                                            type="date"
                                            value={newBlockedDateInput}
                                            onChange={(e) => setNewBlockedDateInput(e.target.value)}
                                            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (!/^\d{4}-\d{2}-\d{2}$/.test(newBlockedDateInput)) return;
                                              setEditOrderBlockedDates((prev) =>
                                                prev.includes(newBlockedDateInput)
                                                  ? prev
                                                  : [...prev, newBlockedDateInput].sort().slice(0, 60)
                                              );
                                              setNewBlockedDateInput('');
                                            }}
                                            className="cursor-pointer rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-bold text-background hover:opacity-90"
                                          >
                                            + Block
                                          </button>
                                        </div>
                                        {editOrderBlockedDates.length > 0 && (
                                          <div className="mt-1.5 flex flex-wrap gap-1">
                                            {editOrderBlockedDates.map((dt) => (
                                              <span
                                                key={dt}
                                                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300"
                                              >
                                                {dt}
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setEditOrderBlockedDates((prev) =>
                                                      prev.filter((d) => d !== dt)
                                                    )
                                                  }
                                                  aria-label={`Unblock ${dt}`}
                                                  className="cursor-pointer hover:text-rose-900"
                                                >
                                                  <X className="size-3" />
                                                </button>
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* PART 3: Advance Payment Requirement */}
                                    <div className="rounded-xl border border-brand-border/60 bg-brand-soft/20 p-3 space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                                          <input
                                            type="checkbox"
                                            checked={editOrderAdvanceEnabled}
                                            onChange={(e) =>
                                              setEditOrderAdvanceEnabled(e.target.checked)
                                            }
                                            className="size-4 accent-[#ef6c22]"
                                          />
                                          Require advance payment for custom / cake orders
                                        </label>
                                        {editOrderAdvanceEnabled && (
                                          <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-semibold text-foreground">
                                              Advance %:
                                            </label>
                                            <input
                                              type="number"
                                              min={10}
                                              max={90}
                                              value={editOrderAdvancePercent}
                                              onChange={(e) =>
                                                setEditOrderAdvancePercent(
                                                  Math.max(
                                                    10,
                                                    Math.min(90, Number(e.target.value) || 30)
                                                  )
                                                )
                                              }
                                              className="w-16 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs font-bold text-foreground"
                                            />
                                            <span className="text-xs font-bold text-muted-foreground">%</span>
                                          </div>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-muted-foreground">
                                        Collected via your UPI QR or payment link. Live Order Board
                                        shows Advance paid &amp; Balance due.
                                      </p>
                                    </div>

                                    {/* PART 7: Festival Pre-Order Mode & FSSAI Verified Badge */}
                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-2">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                                          <input
                                            type="checkbox"
                                            checked={editFestivalPreorderOpen}
                                            onChange={(e) =>
                                              setEditFestivalPreorderOpen(e.target.checked)
                                            }
                                            className="size-4 accent-emerald-600"
                                          />
                                          Festival pre-orders open
                                        </label>
                                        {editFestivalPreorderOpen && (
                                          <div>
                                            <label className="block text-[10px] font-semibold text-muted-foreground">
                                              Festival Banner Name
                                            </label>
                                            <select
                                              value={editFestivalName}
                                              onChange={(e) =>
                                                setEditFestivalName(
                                                  e.target.value as FestivalPreorderName
                                                )
                                              }
                                              className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                                            >
                                              {FESTIVAL_PREORDER_OPTIONS.map((fest) => (
                                                <option key={fest} value={fest}>
                                                  {fest}
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                        )}
                                        <p className="text-[10px] text-muted-foreground">
                                          Shows a festive pre-order banner on your storefront and
                                          shareable Promo Card.
                                        </p>
                                      </div>

                                      <div className="rounded-xl border border-border bg-background p-3 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="flex items-center gap-1 text-xs font-bold text-foreground">
                                            <BadgeCheck
                                              className="size-3.5 text-[#25D366]"
                                              aria-hidden="true"
                                            />
                                            Verified Badge &amp; FSSAI
                                          </span>
                                          <span
                                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                              v.verified
                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                : 'bg-muted text-muted-foreground'
                                            }`}
                                          >
                                            {v.verified ? 'Admin Verified' : 'Pending Review'}
                                          </span>
                                        </div>
                                        {isAdminEditor ? (
                                          <>
                                            <input
                                              type="text"
                                              inputMode="numeric"
                                              maxLength={14}
                                              value={editFssaiNumber}
                                              onChange={(e) =>
                                                setEditFssaiNumber(
                                                  e.target.value.replace(/\D/g, '').slice(0, 14)
                                                )
                                              }
                                              placeholder="Exact 14-digit FSSAI License No."
                                              className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs text-foreground"
                                            />
                                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-foreground">
                                              <input
                                                type="checkbox"
                                                checked={editVerified}
                                                onChange={(e) => setEditVerified(e.target.checked)}
                                                className="size-3.5 accent-emerald-600"
                                              />
                                              Admin-approved Verified Badge
                                            </label>
                                            <p className="text-[10px] text-muted-foreground">
                                              Admin only: FSSAI must be exactly 14 digits if provided.
                                            </p>
                                          </>
                                        ) : (
                                          <div className="space-y-1 text-[11px] text-muted-foreground">
                                            {v.orderingConfig?.fssaiNumber && (
                                              <p className="font-mono font-semibold text-foreground">
                                                Approved FSSAI: {v.orderingConfig.fssaiNumber}
                                              </p>
                                            )}
                                            <p>
                                              Verified badges and 14-digit FSSAI numbers are reviewed
                                              and approved by the FindMyBites team to keep listings
                                              trustworthy.
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Promo Codes Builder */}
                                <div className="border-t border-border pt-2.5">
                                  <p className="flex items-center gap-1 text-[11px] font-bold text-foreground">
                                    <Tag className="size-3 text-brand" aria-hidden="true" />
                                    Promo / Discount Codes ({editOrderPromoCodes.length}/10)
                                  </p>
                                  {editOrderPromoCodes.length > 0 && (
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                      {editOrderPromoCodes.map((pc) => (
                                        <span
                                          key={pc.code}
                                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-200"
                                        >
                                          {pc.code} ·{' '}
                                          {pc.type === 'percent'
                                            ? `${pc.value}% OFF`
                                            : `${formatMoney(pc.value, currency)} OFF`}
                                          {pc.minOrderUsd
                                            ? ` (min ${formatMoney(pc.minOrderUsd, currency)})`
                                            : ''}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditOrderPromoCodes((prev) =>
                                                prev.filter((item) => item.code !== pc.code)
                                              )
                                            }
                                            className="cursor-pointer text-muted-foreground hover:text-rose-600"
                                            aria-label={`Remove promo ${pc.code}`}
                                          >
                                            <X className="size-3" />
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {editOrderPromoCodes.length < 10 && (
                                    <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-12">
                                      <input
                                        type="text"
                                        value={newPromoCode}
                                        onChange={(e) =>
                                          setNewPromoCode(e.target.value.toUpperCase())
                                        }
                                        placeholder="Code (e.g. FEST10)"
                                        className="rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-xs uppercase text-foreground sm:col-span-3"
                                      />
                                      <select
                                        value={newPromoType}
                                        onChange={(e) =>
                                          setNewPromoType(e.target.value as 'percent' | 'flat')
                                        }
                                        className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs font-semibold text-foreground sm:col-span-3"
                                      >
                                        <option value="percent">% Discount</option>
                                        <option value="flat">
                                          Flat {currencyMeta.symbol.trim()} Off
                                        </option>
                                      </select>
                                      <input
                                        type="number"
                                        min={1}
                                        value={newPromoValue}
                                        onChange={(e) => setNewPromoValue(e.target.value)}
                                        placeholder="Value"
                                        className="rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground sm:col-span-2"
                                      />
                                      <input
                                        type="number"
                                        min={0}
                                        value={newPromoMinLocal}
                                        onChange={(e) => setNewPromoMinLocal(e.target.value)}
                                        placeholder={`Min ${currencyMeta.symbol.trim()}`}
                                        className="rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground sm:col-span-2"
                                      />
                                      <button
                                        type="button"
                                        onClick={handleAddPromoCode}
                                        className="col-span-2 cursor-pointer rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-bold text-background hover:opacity-90 sm:col-span-2"
                                      >
                                        + Add
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                              )}

                              {/* Branding + Plan (Free vs Business · Monthly Auto-Pay or Yearly 2 Months Free) */}
                              {editSection === 'photos' && (
                              <div className="space-y-4">
                              {/* Baker / Owner Portrait Preview & Upload */}
                              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/80 p-3">
                                <div className="flex items-center gap-3">
                                  <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-muted">
                                    {editOwnerPhoto ? (
                                      <img
                                        src={editOwnerPhoto}
                                        alt={editOwnerName || 'Baker or owner portrait'}
                                        className="h-full w-full object-cover"
                                        width={48}
                                        height={48}
                                      />
                                    ) : (
                                      <ChefHat className="size-5 text-muted-foreground" aria-hidden="true" />
                                    )}
                                  </div>
                                  <div>
                                    <p className="text-xs font-bold text-foreground">
                                      {v.marketplace === 'party' ? 'Owner Photo' : 'Baker / Owner Photo'}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      {editOwnerName.trim()
                                        ? `Shown alongside "${editOwnerName.trim()}" on your storefront`
                                        : 'Shown in the Meet the Baker / Owner section on your storefront'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                                    <ImagePlus className="size-3.5" aria-hidden="true" />
                                    {editOwnerPhoto ? 'Change Owner Photo' : 'Upload Owner Photo'}
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => void handleEditOwnerPhotoUpload(e)}
                                      className="hidden"
                                    />
                                  </label>
                                  {editOwnerPhoto && (
                                    <button
                                      type="button"
                                      onClick={() => setEditOwnerPhoto('')}
                                      className="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:border-red-500/40 hover:text-red-500"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                                  <ImagePlus className="size-3.5" aria-hidden="true" />
                                  {editLogo ? 'Change Logo' : 'Upload Logo'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => void handleEditLogoUpload(e)}
                                    className="hidden"
                                  />
                                </label>
                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                                  <ImagePlus className="size-3.5" aria-hidden="true" />
                                  Change Cover Photo
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => void handleEditCoverUpload(e)}
                                    className="hidden"
                                  />
                                </label>
                              </div>

                              {/* Storefront Custom Brand Color (Logo-Matched Theme) */}
                              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-bold text-foreground">
                                      Storefront Brand Color Theme
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      Styles your standalone website buttons, badges, and category highlights.
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {(editLogo || editCover) && (
                                      <button
                                        type="button"
                                        disabled={extractingBrandColor}
                                        onClick={() => void handleExtractBrandColorFromLogo()}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-brand/40 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
                                      >
                                        <Sparkles className="size-3" aria-hidden="true" />
                                        {extractingBrandColor ? 'Picking…' : 'Match Logo'}
                                      </button>
                                    )}
                                    {editBrandAccentColor && (
                                      <button
                                        type="button"
                                        onClick={() => setEditBrandAccentColor('')}
                                        className="cursor-pointer rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                      >
                                        Reset Default
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {CURATED_STOREFRONT_ACCENTS.map((preset) => {
                                    const active =
                                      normalizeHexColor(editBrandAccentColor) === preset.hex;
                                    return (
                                      <button
                                        key={preset.hex}
                                        type="button"
                                        onClick={() => setEditBrandAccentColor(preset.hex)}
                                        title={`${preset.name} (${preset.hex})`}
                                        aria-label={`Select ${preset.name} brand color`}
                                        className={`size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                                          active
                                            ? 'border-foreground scale-110 ring-2 ring-foreground/25'
                                            : 'border-white shadow-xs'
                                        }`}
                                        style={{ backgroundColor: preset.hex }}
                                      />
                                    );
                                  })}
                                  <label
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground"
                                    title="Pick any custom hex brand color"
                                  >
                                    <input
                                      type="color"
                                      value={normalizeHexColor(editBrandAccentColor) || '#ef6c22'}
                                      onChange={(e) => setEditBrandAccentColor(e.target.value)}
                                      className="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
                                    />
                                    <span className="font-mono text-[10px]">
                                      {normalizeHexColor(editBrandAccentColor) || 'Default'}
                                    </span>
                                  </label>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label="Listing plan tier"
                                  value={editPlanTier}
                                  onChange={(e) => setEditPlanTier(e.target.value as PlanTier)}
                                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                                >
                                  {SAAS_PLANS.map((plan) => {
                                    const lockedWhilePreActivation =
                                      plan.id !== 'free' &&
                                      !razorpayLive &&
                                      !isRootAdminUser &&
                                      planTierRank(plan.id) > planTierRank(v.planTier);
                                    const lockedDowngrade =
                                      !isRootAdminUser &&
                                      planTierRank(plan.id) < planTierRank(v.planTier);
                                    return (
                                      <option
                                        key={plan.id}
                                        value={plan.id}
                                        disabled={lockedWhilePreActivation || lockedDowngrade}
                                      >
                                        {plan.name} (
                                        {lockedDowngrade
                                          ? 'Cancel subscription to downgrade'
                                          : plan.id === 'free'
                                            ? `${formatPlanPrice(plan, currency)} forever`
                                            : lockedWhilePreActivation
                                              ? `Founding ₹${plan.foundingMonthlyInr ?? 199}/mo · Payments opening soon`
                                              : editBillingCycle === 'annual'
                                                ? `${formatPlanPrice(plan, currency, 'annual')}/yr · 2 mo free`
                                                : `${formatPlanPrice(plan, currency, 'monthly')}/mo Auto-Pay`}
                                        )
                                      </option>
                                    );
                                  })}
                                </select>
                                {editPlanTier !== 'free' && (
                                  <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-bold">
                                    <button
                                      type="button"
                                      onClick={() => setEditBillingCycle('monthly')}
                                      className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
                                        editBillingCycle === 'monthly'
                                          ? 'bg-brand text-brand-foreground'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      Monthly Auto-Pay
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditBillingCycle('annual')}
                                      className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
                                        editBillingCycle === 'annual'
                                          ? 'bg-emerald-600 text-white'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      Yearly (2 Mo Free)
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Portfolio Gallery (up to 6) */}
                              <div className="border-t border-border pt-3">
                                <div className="flex items-center justify-between">
                                  <p className="text-[11px] font-bold text-foreground">
                                    Portfolio Gallery ({editGallery.length}/6 photos)
                                  </p>
                                  {editGallery.length < 6 && (
                                    <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline">
                                      <Plus className="size-3.5" aria-hidden="true" />
                                      Add Gallery Photo
                                      <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => void handleAddGalleryPhoto(e)}
                                        className="hidden"
                                      />
                                    </label>
                                  )}
                                </div>
                                {editGallery.length > 0 && (
                                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                                    {editGallery.map((imgUrl, i) => (
                                      <div
                                        key={`${imgUrl.slice(0, 20)}-${i}`}
                                        className="relative aspect-square overflow-hidden rounded-lg border border-border"
                                      >
                                        <img
                                          src={imgUrl}
                                          alt={`Gallery ${i + 1}`}
                                          className="h-full w-full object-cover"
                                          width={640}
                                          height={400}
                                          loading="lazy"
                                          decoding="async"
                                        />
                                        <button
                                          type="button"
                                          aria-label="Remove gallery photo"
                                          onClick={() =>
                                            setEditGallery((prev) =>
                                              prev.filter((_, idx) => idx !== i)
                                            )
                                          }
                                          className="absolute right-1 top-1 grid size-5 cursor-pointer place-items-center rounded-full bg-black/70 text-white hover:bg-red-600"
                                        >
                                          <X className="size-3" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              </div>
                              )}

                              {/* FMB Bio-Link (Linktree) Settings */}
                              {editSection === 'more' && (
                              <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-brand">
                                    <Link2 className="size-3.5" aria-hidden="true" />
                                    FindMyBites Link-in-Bio (Your Short Bio Page)
                                  </p>
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    findmybites.com/fmb/{editBioHandle || v.slug}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Short Bio Handle
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={50}
                                      value={editBioHandle}
                                      onChange={(e) =>
                                        setEditBioHandle(
                                          e.target.value
                                            .toLowerCase()
                                            .replace(/[^a-z0-9-]+/g, '-')
                                        )
                                      }
                                      placeholder="e.g. govada-bakery"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Bio Page Theme
                                    </label>
                                    <select
                                      value={editBioTheme}
                                      onChange={(e) => setEditBioTheme(e.target.value as BioTheme)}
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                                    >
                                      <option value="saffron">Sunset Saffron (Food)</option>
                                      <option value="party">PimpMyParty Neon (Events)</option>
                                      <option value="cream">Artisan Cream (Bakery)</option>
                                      <option value="midnight">Midnight Luxe (Gold)</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Instagram Handle (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={80}
                                      value={editInstagram}
                                      onChange={(e) => setEditInstagram(e.target.value)}
                                      placeholder="@yourbakery"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Google Maps Place Link (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={300}
                                      value={editGoogleMapsUrl}
                                      onChange={(e) => setEditGoogleMapsUrl(e.target.value)}
                                      placeholder="https://maps.app.goo.gl/..."
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-foreground">
                                      Google Review Link (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={300}
                                      value={editGoogleReviewUrl}
                                      onChange={(e) => setEditGoogleReviewUrl(e.target.value)}
                                      placeholder="https://g.page/r/.../review"
                                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                    />
                                  </div>
                                </div>

                                {/* Custom External Bio Links (Swiggy, Zomato, Talabat, Reviews, Website, Reels) */}
                                <div className="rounded-xl border border-border bg-card p-3">
                                  <p className="text-[11px] font-bold text-foreground">
                                    Extra Bio Links ({editCustomLinks.length}/8) — Swiggy, Zomato,
                                    Talabat, Google Reviews, Menu PDF, YouTube
                                  </p>

                                  {editCustomLinks.length > 0 && (
                                    <div className="mt-2 space-y-1.5">
                                      {editCustomLinks.map((lnk) => (
                                        <div
                                          key={lnk.id}
                                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                                        >
                                          <div className="min-w-0">
                                            <span className="font-semibold text-foreground">
                                              {lnk.title}
                                            </span>
                                            {lnk.badge && (
                                              <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                                {lnk.badge}
                                              </span>
                                            )}
                                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                                              {lnk.url}
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            aria-label={`Remove ${lnk.title}`}
                                            onClick={() =>
                                              setEditCustomLinks((prev) =>
                                                prev.filter((item) => item.id !== lnk.id)
                                              )
                                            }
                                            className="cursor-pointer text-muted-foreground hover:text-red-500"
                                          >
                                            <Trash2 className="size-3.5" />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {editCustomLinks.length < 8 && (
                                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-12">
                                      <input
                                        type="text"
                                        value={newLinkTitle}
                                        onChange={(e) => setNewLinkTitle(e.target.value)}
                                        placeholder="Button title (e.g. Order on Zomato)"
                                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground sm:col-span-4"
                                      />
                                      <input
                                        type="text"
                                        value={newLinkUrl}
                                        onChange={(e) => setNewLinkUrl(e.target.value)}
                                        placeholder="https://..."
                                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground sm:col-span-4"
                                      />
                                      <input
                                        type="text"
                                        value={newLinkBadge}
                                        onChange={(e) => setNewLinkBadge(e.target.value)}
                                        placeholder="Subtitle (optional)"
                                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground sm:col-span-2"
                                      />
                                      <button
                                        type="button"
                                        onClick={handleAddCustomBioLink}
                                        className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-bold text-background hover:opacity-90 sm:col-span-2"
                                      >
                                        <Plus className="size-3.5" />
                                        Add
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                              )}

                              {editSaveError && (
                                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                                  {editSaveError}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                                <button
                                  type="button"
                                  onClick={() => setEditingVendorId(null)}
                                  className="min-h-[40px] cursor-pointer rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={isBusy}
                                  className="min-h-[40px] cursor-pointer rounded-xl bg-brand px-5 py-2 text-xs font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover disabled:opacity-50"
                                >
                                  {isBusy ? 'Saving…' : 'Save Changes'}
                                </button>
                              </div>
                            </form>
                          )}

                          {/* Live Product Catalog Editor */}
                          {(() => {
                            const vendorShopVis = getVendorShopVisibility(v);
                            const eligibilityByProdId = new Map(
                              v.products.map((p) => [p.id, getProductShopEligibility(v, p)])
                            );
                            const shownInShopCount = v.products.filter(
                              (p) => eligibilityByProdId.get(p.id)?.shownInShop
                            ).length;
                            const missingPhotoProducts = v.products.filter(
                              (p) => eligibilityByProdId.get(p.id)?.photoStatus !== 'real'
                            );
                            const missingPriceProducts = v.products.filter(
                              (p) => eligibilityByProdId.get(p.id)?.priceStatus !== 'real'
                            );
                            const incompleteForShop = v.products.filter((p) => {
                              const el = eligibilityByProdId.get(p.id);
                              return el && (el.photoStatus !== 'real' || el.priceStatus !== 'real');
                            });
                            const filteredProducts = v.products.filter((p) => {
                              const el = eligibilityByProdId.get(p.id);
                              if (prodListFilter === 'in_shop') return Boolean(el?.shownInShop);
                              if (prodListFilter === 'not_in_shop') return !el?.shownInShop;
                              if (prodListFilter === 'missing_photo') {
                                return el?.photoStatus !== 'real';
                              }
                              if (prodListFilter === 'packages') return Boolean(p.isPackage);
                              if (prodListFilter === 'items') return !p.isPackage;
                              return true;
                            });
                            const selectedIds = selectedProductIdsByVendor[v.id] || [];
                            const visibleIds = filteredProducts.map((p) => p.id);
                            const allVisibleSelected =
                              visibleIds.length > 0 &&
                              visibleIds.every((id) => selectedIds.includes(id));

                            return (
                          <div className="mt-4 border-t border-border pt-4">
                            {/* Store-level Shop Visibility Switch */}
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-foreground">
                                  Show my products in the Shop
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {vendorShopVis === 'hide_all'
                                    ? 'Shop listing is OFF for this store. Your store page still shows all items.'
                                    : `${shownInShopCount} of ${v.products.length} item${v.products.length === 1 ? '' : 's'} currently shown in the Shop. Your store page always shows all items.`}
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={vendorShopVis !== 'hide_all'}
                                disabled={isBusy}
                                onClick={() => void handleToggleVendorShopVisibility(v)}
                                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-extrabold transition-colors disabled:opacity-50 ${
                                  vendorShopVis !== 'hide_all'
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-200'
                                    : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-foreground'
                                }`}
                              >
                                {vendorShopVis !== 'hide_all' ? (
                                  <>
                                    <Eye className="size-3.5" aria-hidden="true" />
                                    Shop: ON
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="size-3.5" aria-hidden="true" />
                                    Shop: Hidden
                                  </>
                                )}
                              </button>
                            </div>

                            {/* Checklist hint for items missing a real photo or price */}
                            {incompleteForShop.length > 0 && (
                              <div className="mb-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-950 dark:text-amber-100">
                                <div className="flex items-start gap-2">
                                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                  <div className="min-w-0 flex-1">
                                    <p className="font-bold">
                                      {incompleteForShop.length} item{incompleteForShop.length === 1 ? '' : 's'} cannot appear in the Shop until updated
                                      {missingPhotoProducts.length > 0 ? ` (${missingPhotoProducts.length} missing real photo` : ''}
                                      {missingPhotoProducts.length > 0 && missingPriceProducts.length > 0 ? ', ' : missingPriceProducts.length > 0 ? ' (' : ''}
                                      {missingPriceProducts.length > 0 ? `${missingPriceProducts.length} missing price` : ''}
                                      {missingPhotoProducts.length > 0 || missingPriceProducts.length > 0 ? ')' : ''}.
                                    </p>
                                    <p className="mt-0.5 text-amber-900/80 dark:text-amber-200/80">
                                      Add a real product photo and price to list them in the Shop:{' '}
                                      {incompleteForShop
                                        .slice(0, 5)
                                        .map((item) => item.name)
                                        .join(', ')}
                                      {incompleteForShop.length > 5
                                        ? ` + ${incompleteForShop.length - 5} more`
                                        : ''}
                                      .
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-foreground">
                                Products &amp; Ready Packages ({v.products.length})
                              </p>
                              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-0.5 text-[11px] font-bold">
                                {(
                                  [
                                    { id: 'all', label: `All (${v.products.length})` },
                                    { id: 'in_shop', label: `In Shop (${shownInShopCount})` },
                                    {
                                      id: 'not_in_shop',
                                      label: `Not in Shop (${v.products.length - shownInShopCount})`,
                                    },
                                    {
                                      id: 'missing_photo',
                                      label: `Missing photo (${missingPhotoProducts.length})`,
                                    },
                                    ...(v.products.some((p) => p.isPackage)
                                      ? [
                                          {
                                            id: 'packages' as const,
                                            label: `Packages (${v.products.filter((p) => p.isPackage).length})`,
                                          },
                                        ]
                                      : []),
                                  ] as const
                                ).map((tabOpt) => (
                                  <button
                                    key={tabOpt.id}
                                    type="button"
                                    onClick={() => setProdListFilter(tabOpt.id)}
                                    className={`cursor-pointer rounded-md px-2 py-0.5 transition-colors ${
                                      prodListFilter === tabOpt.id
                                        ? 'bg-brand text-brand-foreground'
                                        : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                  >
                                    {tabOpt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Bulk Selection & Actions Bar */}
                            {filteredProducts.length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/70 px-2.5 py-1.5 text-[11px]">
                                <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-foreground">
                                  <input
                                    type="checkbox"
                                    checked={allVisibleSelected}
                                    onChange={() => toggleSelectAllProducts(v.id, visibleIds)}
                                    className="size-3.5 rounded border-border accent-brand"
                                  />
                                  Select all shown ({filteredProducts.length})
                                </label>
                                {selectedIds.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-brand">
                                      {selectedIds.length} selected:
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleBulkShopVisibility(v, true)}
                                      className="cursor-pointer rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-800 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-200"
                                    >
                                      Show in Shop
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleBulkShopVisibility(v, false)}
                                      className="cursor-pointer rounded-md border border-border bg-muted px-2 py-0.5 font-bold text-foreground hover:border-brand disabled:opacity-50"
                                    >
                                      Hide from Shop
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedProductIdsByVendor((prev) => ({
                                          ...prev,
                                          [v.id]: [],
                                        }))
                                      }
                                      className="cursor-pointer px-1 text-muted-foreground hover:text-foreground"
                                    >
                                      Clear
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {v.products.length === 0 ? (
                              <p className="mt-2 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                                No products listed yet. Click <strong>+ Add Product</strong> or{' '}
                                <strong>+ Add Ready-Made Package</strong> below.
                              </p>
                            ) : filteredProducts.length === 0 ? (
                              <p className="mt-2 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                                No products match this filter.
                              </p>
                            ) : (
                              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                                {filteredProducts.map((p) => {
                                  const delKey = `${v.id}:${p.id}`;
                                  const isEditingThis =
                                    addingProductForId === v.id && editingProductId === p.id;
                                  const eligibility =
                                    eligibilityByProdId.get(p.id) ||
                                    getProductShopEligibility(v, p);
                                  const isChecked = selectedIds.includes(p.id);
                                  return (
                                    <div
                                      key={p.id}
                                      className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                                        isEditingThis
                                          ? 'border-brand bg-brand-soft/30'
                                          : p.isPackage
                                            ? 'border-amber-500/40 bg-amber-500/5'
                                            : 'border-border bg-card'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2.5">
                                        <div className="flex min-w-0 flex-1 items-start gap-2">
                                          <input
                                            type="checkbox"
                                            aria-label={`Select ${p.name}`}
                                            checked={isChecked}
                                            onChange={() => toggleProductSelected(v.id, p.id)}
                                            className="mt-1 size-3.5 shrink-0 cursor-pointer rounded border-border accent-brand"
                                          />
                                          {p.image && (
                                            <div className="flex aspect-[4/3] w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white dark:bg-neutral-900">
                                              <img
                                                src={p.image}
                                                alt={p.name}
                                                className="h-full w-full object-contain object-center"
                                                width={640}
                                                height={400}
                                                loading="lazy"
                                                decoding="async"
                                              />
                                            </div>
                                          )}
                                          <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <p className="truncate font-semibold text-foreground">
                                                {p.name}
                                              </p>
                                              <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                                                {eligibility.itemType === 'menu_item'
                                                  ? 'Menu item'
                                                  : eligibility.itemType === 'package'
                                                    ? 'Package'
                                                    : 'Product'}
                                              </span>
                                              {eligibility.shownInShop ? (
                                                <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                                  In Shop
                                                </span>
                                              ) : eligibility.adminHidden ? (
                                                <span className="rounded border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                                  Admin hidden
                                                </span>
                                              ) : (
                                                <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                                  Store only
                                                </span>
                                              )}
                                              <FoodTypeBadge foodType={p.foodType} size="xs" />
                                            </div>
                                            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                                              {p.variants && p.variants.length > 1 ? 'From ' : ''}
                                              {formatMoney(p.priceUsd, currency)} · {p.serves}
                                              {p.minOrderQty ? ` · Min ${p.minOrderQty}` : ''}
                                            </p>
                                            {eligibility.adminHidden && eligibility.adminHiddenReason && (
                                              <p className="mt-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                                Hidden from Shop by admin: {eligibility.adminHiddenReason}
                                              </p>
                                            )}
                                            {!eligibility.adminHidden &&
                                              eligibility.effectiveShowInShop &&
                                              !eligibility.shownInShop && (
                                                <p className="mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                                  Not in Shop yet: {eligibility.reasons.join(' · ')}
                                                </p>
                                              )}
                                            {p.isPackage &&
                                              p.includedItems &&
                                              p.includedItems.length > 0 && (
                                                <p className="mt-1 line-clamp-2 text-[11px] text-foreground/80">
                                                  <strong className="text-brand">
                                                    {p.includedItems.length} items:
                                                  </strong>{' '}
                                                  {p.includedItems.join(', ')}
                                                </p>
                                              )}
                                            {p.variants && p.variants.length > 0 && (
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {p.variants.map((variant) => (
                                                  <span
                                                    key={variant.id}
                                                    className="rounded border border-brand-border bg-brand-soft/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-foreground"
                                                  >
                                                    {variant.label} ·{' '}
                                                    {formatMoney(variant.priceUsd, currency)}
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                            {(p.builderSection ||
                                              (p.builderPresets && p.builderPresets.length > 0)) && (
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {p.builderSection && (
                                                  <span className="rounded border border-brand-border bg-brand-soft/60 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                                    {p.builderSection}
                                                  </span>
                                                )}
                                                {p.builderPresets?.map((pid) => {
                                                  const meta = BUILDER_PRESET_OPTIONS.find(
                                                    (opt) => opt.id === pid
                                                  );
                                                  return (
                                                    <span
                                                      key={pid}
                                                      className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                                                    >
                                                      {meta?.shortLabel ?? pid}
                                                    </span>
                                                  );
                                                })}
                                              </div>
                                            )}
                                            {p.dietaryTags && p.dietaryTags.length > 0 && (
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {p.dietaryTags.map((tag) => (
                                                  <span
                                                    key={tag}
                                                    className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                                  >
                                                    {tag}
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                            {p.colorOptions && p.colorOptions.length > 0 && (
                                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                                {p.colorOptions.slice(0, 6).map((colorName) => (
                                                  <span
                                                    key={colorName}
                                                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-foreground"
                                                  >
                                                    <span
                                                      className="size-2.5 shrink-0 rounded-full border border-black/20"
                                                      style={{ backgroundColor: getBalloonColorSwatchHex(colorName) }}
                                                      aria-hidden="true"
                                                    />
                                                    {colorName}
                                                  </span>
                                                ))}
                                                {p.colorOptions.length > 6 && (
                                                  <span className="text-[10px] font-bold text-brand">
                                                    +{p.colorOptions.length - 6} colors
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-foreground">
                                          <input
                                            type="checkbox"
                                            disabled={isBusy}
                                            checked={eligibility.effectiveShowInShop}
                                            onChange={() =>
                                              void handleToggleProductShowInShop(v, p.id)
                                            }
                                            className="size-3.5 cursor-pointer rounded border-border accent-brand"
                                          />
                                          <span>Show this item in the Shop</span>
                                        </label>

                                        <div className="flex shrink-0 flex-wrap items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => void handleToggleProductStock(v, p.id)}
                                            title={
                                              p.inStock === false
                                                ? 'Mark back In Stock'
                                                : 'Mark Sold Out on menu'
                                            }
                                            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                              p.inStock === false
                                                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300'
                                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                                            }`}
                                          >
                                            {p.inStock === false ? 'Sold Out' : 'In Stock'}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => openEditProductForm(v.id, p)}
                                            aria-label={`Edit ${p.name}`}
                                            title="Edit product"
                                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
                                          >
                                            <Edit3 className="size-3" aria-hidden="true" />
                                            Edit
                                          </button>

                                          {confirmDeleteProdKey === delKey ? (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => void handleRemoveProduct(v, p.id)}
                                              className="cursor-pointer rounded-md bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                            >
                                              Confirm
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => setConfirmDeleteProdKey(delKey)}
                                              aria-label={`Delete ${p.name}`}
                                              title="Delete product"
                                              className="grid size-7 cursor-pointer place-items-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:border-rose-500/50 hover:text-rose-600 disabled:opacity-50"
                                            >
                                              <Trash2 className="size-3.5" aria-hidden="true" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {!isAdminEditor &&
                            !isPaidPlanTier(v.planTier) &&
                            v.products.length >= FREE_PLAN_MAX_PRODUCTS ? (
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                                <span className="font-semibold text-amber-900 dark:text-amber-200">
                                  Free Plan limit reached ({v.products.length}/{FREE_PLAN_MAX_PRODUCTS} products). Edit or remove an existing item, or upgrade for unlimited products.
                                </span>
                                {razorpayLive ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRazorpayBillingCycle('monthly');
                                      setRazorpayBillingVendor(v);
                                    }}
                                    className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover"
                                  >
                                    Upgrade to Business Plan
                                  </button>
                                ) : (
                                  <a
                                    href={foundingWaitlistHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#1ebe5d]"
                                  >
                                    <MessageCircle className="size-3.5" aria-hidden="true" />
                                    Join the Founding Vendor waitlist
                                  </a>
                                )}
                              </div>
                            ) : (
                              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                                {!isAdminEditor && !isPaidPlanTier(v.planTier) && (
                                  <span className="mr-auto text-[11px] font-semibold text-muted-foreground">
                                    Free Plan: {v.products.length}/{FREE_PLAN_MAX_PRODUCTS} products used
                                  </span>
                                )}
                                {v.marketplace !== 'party' && (
                                  <button
                                    type="button"
                                    onClick={() => openAddProductForm(v.id, true)}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold text-amber-900 transition-colors hover:bg-amber-500 hover:text-white dark:text-amber-200"
                                  >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                    {addingProductForId === v.id && !editingProductId && prodIsPackage
                                      ? 'Close Package Form'
                                      : 'Add Ready-Made Package'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openAddProductForm(v.id, false)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand bg-brand-soft/70 px-3.5 py-2 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                                >
                                  <Plus className="size-3.5" aria-hidden="true" />
                                  {addingProductForId === v.id && !editingProductId && !prodIsPackage
                                    ? 'Close Form'
                                    : v.marketplace === 'party'
                                      ? 'Add Event Package / Service'
                                      : 'Add Product / Dish'}
                                </button>
                              </div>
                            )}

                            {addingProductForId === v.id && (
                              <form
                                id={`vendor-product-form-${v.id}`}
                                onSubmit={(e) => void handleSaveProduct(e, v)}
                                className="mt-3 space-y-3 rounded-xl border border-brand-border bg-brand-soft/25 p-3.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs font-extrabold text-foreground">
                                      {v.marketplace === 'party'
                                        ? editingProductId
                                          ? 'Edit Event Package / Service'
                                          : 'Add New Event Package / Service'
                                        : editingProductId
                                          ? prodIsPackage
                                            ? 'Edit Ready-Made Package'
                                            : 'Edit Product Details'
                                          : prodIsPackage
                                            ? 'Add Ready-Made Per-Plate Package / Deal'
                                            : 'Add New Product / Dish'}
                                    </p>
                                    {v.marketplace !== 'party' && (
                                      <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-bold">
                                        <button
                                          type="button"
                                          onClick={() => setProdIsPackage(false)}
                                          className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                                            !prodIsPackage
                                              ? 'bg-brand text-brand-foreground'
                                              : 'text-muted-foreground hover:text-foreground'
                                          }`}
                                        >
                                          Single Dish / Product
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setProdIsPackage(true);
                                            if (prodUnitType !== 'custom') {
                                              setProdUnitType('custom');
                                              setProdServes('Per Plate');
                                            }
                                          }}
                                          className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                                            prodIsPackage
                                              ? 'bg-amber-600 text-white'
                                              : 'text-muted-foreground hover:text-foreground'
                                          }`}
                                        >
                                          Ready-Made Package (₹/plate)
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      resetProductForm();
                                      setAddingProductForId(null);
                                    }}
                                    className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                  >
                                    Cancel
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                  <input
                                    type="text"
                                    required
                                    value={prodName}
                                    onChange={(e) => setProdName(e.target.value)}
                                    placeholder={
                                      v.marketplace === 'party'
                                        ? 'Package / Service Name (e.g. Wedding Stage Decor)'
                                        : prodIsPackage
                                          ? 'Package Name (e.g. ₹250 Classic Veg Catering Plate)'
                                          : 'Product Name (e.g. Belgian Truffle Cake)'
                                    }
                                    className="rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:col-span-5"
                                  />

                                  {/* Scope / Duration (Party) OR Quantity + Unit (Food) */}
                                  <div className="flex items-center gap-1.5 sm:col-span-4">
                                    {v.marketplace === 'party' ? (
                                      <input
                                        type="text"
                                        value={prodServes}
                                        onChange={(e) => setProdServes(e.target.value)}
                                        placeholder="e.g. Full Event / 4 Hours / Up to 150 Guests"
                                        className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                                      />
                                    ) : (
                                      <>
                                        {prodUnitType === 'custom' ? (
                                          <input
                                            type="text"
                                            value={prodServes}
                                            onChange={(e) => setProdServes(e.target.value)}
                                            placeholder="e.g. Serves 10-12"
                                            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                                          />
                                        ) : (
                                          <input
                                            type="number"
                                            step="any"
                                            min="0.1"
                                            value={prodUnitQty}
                                            onChange={(e) => setProdUnitQty(e.target.value)}
                                            placeholder="Qty"
                                            aria-label="Quantity"
                                            className="w-20 rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                                          />
                                        )}
                                        <select
                                          aria-label="Product Unit"
                                          value={prodUnitType}
                                          onChange={(e) =>
                                            setProdUnitType(e.target.value as ProductUnitType)
                                          }
                                          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                                        >
                                          {PRODUCT_UNIT_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </>
                                    )}
                                  </div>

                                  <div className="relative sm:col-span-3">
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                                      {currencyMeta.symbol.trim()}
                                    </span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50000000}
                                      required
                                      value={prodPriceLocal}
                                      onChange={(e) =>
                                        setProdPriceLocal(Math.max(1, Number(e.target.value) || 0))
                                      }
                                      placeholder={`Price (${currencyMeta.code})`}
                                      className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-2.5 font-mono text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                                    />
                                  </div>
                                </div>

                                {/* Balloon / Decor Color Options (Event & Party Stores) */}
                                {v.marketplace === 'party' && (
                                  <div className="space-y-2.5 rounded-xl border border-brand-border/70 bg-background/85 p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <p className="text-[11px] font-extrabold text-foreground">
                                          Balloon / Decor Color Options (Optional)
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                          Choose the balloon colors customers can select when booking this decor package.
                                        </p>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {BALLOON_COLOR_QUICK_PACKS.map((pack) => (
                                          <button
                                            key={pack.label}
                                            type="button"
                                            onClick={() => {
                                              setProdDisableColorSelector(false);
                                              setProdColorOptions((prev) =>
                                                Array.from(new Set([...prev, ...pack.colors])).slice(0, 24)
                                              );
                                            }}
                                            className="cursor-pointer rounded-md bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                                          >
                                            + {pack.label}
                                          </button>
                                        ))}
                                        {prodColorOptions.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setProdColorOptions([]);
                                              setProdDisableColorSelector(true);
                                            }}
                                            className="cursor-pointer rounded-md border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground hover:border-rose-500/50 hover:text-rose-600"
                                          >
                                            Clear ({prodColorOptions.length})
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                      {BALLOON_COLOR_PRESETS.map((preset) => {
                                        const selected = prodColorOptions.some(
                                          (c) => c.toLowerCase() === preset.name.toLowerCase()
                                        );
                                        return (
                                          <button
                                            key={preset.name}
                                            type="button"
                                            onClick={() => toggleProdColorOption(preset.name)}
                                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                              selected
                                                ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                                                : 'border-border bg-card text-foreground hover:border-brand/60'
                                            }`}
                                          >
                                            <span
                                              className="size-3 shrink-0 rounded-full border border-black/20 shadow-2xs"
                                              style={{ backgroundColor: preset.hex }}
                                              aria-hidden="true"
                                            />
                                            <span>{preset.name}</span>
                                            {selected && <Check className="size-3 shrink-0" aria-hidden="true" />}
                                          </button>
                                        );
                                      })}
                                      {prodColorOptions
                                        .filter(
                                          (c) =>
                                            !BALLOON_COLOR_PRESETS.some(
                                              (p) => p.name.toLowerCase() === c.toLowerCase()
                                            )
                                        )
                                        .map((customColor) => (
                                          <button
                                            key={customColor}
                                            type="button"
                                            onClick={() => toggleProdColorOption(customColor)}
                                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-brand bg-brand px-2.5 py-1 text-[11px] font-semibold text-brand-foreground shadow-xs"
                                          >
                                            <span
                                              className="size-3 shrink-0 rounded-full border border-white/40"
                                              style={{ backgroundColor: getBalloonColorSwatchHex(customColor) }}
                                              aria-hidden="true"
                                            />
                                            <span>{customColor}</span>
                                            <X className="size-3 shrink-0" aria-hidden="true" />
                                          </button>
                                        ))}
                                    </div>

                                    <div className="flex items-center gap-1.5 pt-0.5">
                                      <input
                                        type="text"
                                        value={prodCustomColorInput}
                                        onChange={(e) => setProdCustomColorInput(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            addCustomProdColor();
                                          }
                                        }}
                                        maxLength={36}
                                        placeholder="Add custom balloon color (e.g. Confetti Gold, Teal, Burgundy)"
                                        className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] text-foreground focus:border-brand focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={addCustomProdColor}
                                        disabled={!prodCustomColorInput.trim() || prodColorOptions.length >= 24}
                                        className="cursor-pointer rounded-lg border border-brand bg-brand-soft px-2.5 py-1.5 text-[11px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
                                      >
                                        + Add Color
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {v.marketplace !== 'party' && (
                                  prodIsPackage ? (
                                  /* Ready-Made Package / Per-Plate Deal: Included Food List + Min Plates */
                                  <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <p className="text-xs font-extrabold text-foreground">
                                          Included Food List in This Package
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                          Type one dish per line (or separated by commas) — customers will see this exact menu under your Ready Packages tab.
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <label className="text-[11px] font-bold text-foreground">
                                          Min Plates / Qty:
                                        </label>
                                        <input
                                          type="number"
                                          min={1}
                                          max={5000}
                                          value={prodMinOrderQty}
                                          onChange={(e) => setProdMinOrderQty(e.target.value)}
                                          placeholder="e.g. 20"
                                          className="w-20 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                                        />
                                      </div>
                                    </div>

                                    <textarea
                                      rows={4}
                                      value={prodIncludedItemsText}
                                      onChange={(e) => setProdIncludedItemsText(e.target.value)}
                                      placeholder={`Welcome Drink\nPaneer Tikka (Starter)\nVeg Dum Biryani\nPaneer Butter Masala\nRumali Roti & Dal Tadka\nGulab Jamun, Raita & Salad`}
                                      className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs leading-relaxed text-foreground focus:border-brand focus:outline-none"
                                    />

                                    {/* 1-Tap Quick Picker from Vendor's Existing Individual Dishes */}
                                    {v.products.some((p) => !p.isPackage) && (() => {
                                      const existingDishes = v.products.filter((p) => !p.isPackage);
                                      const currentList = prodIncludedItemsText
                                        .split(/[\n,]+/)
                                        .map((s) => s.trim().toLowerCase())
                                        .filter(Boolean);
                                      const q = prodDishPickerSearch.trim().toLowerCase();
                                      const filteredDishes = existingDishes
                                        .filter((d) => !q || d.name.toLowerCase().includes(q))
                                        .slice(0, 24);

                                      const toggleDishInPackage = (dishName: string) => {
                                        const lines = prodIncludedItemsText
                                          .split(/[\n,]+/)
                                          .map((s) => s.trim())
                                          .filter(Boolean);
                                        const existsIdx = lines.findIndex(
                                          (l) => l.toLowerCase() === dishName.toLowerCase()
                                        );
                                        if (existsIdx >= 0) {
                                          lines.splice(existsIdx, 1);
                                        } else {
                                          lines.push(dishName);
                                        }
                                        setProdIncludedItemsText(lines.join('\n'));
                                      };

                                      return (
                                        <div className="space-y-1.5 border-t border-amber-500/25 pt-2">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold text-foreground">
                                              Quick-pick from your existing dishes ({existingDishes.length}):
                                            </span>
                                            <input
                                              type="text"
                                              value={prodDishPickerSearch}
                                              onChange={(e) => setProdDishPickerSearch(e.target.value)}
                                              placeholder="Search your dishes..."
                                              className="w-44 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground focus:border-brand focus:outline-none"
                                            />
                                          </div>
                                          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                                            {filteredDishes.map((dish) => {
                                              const isAdded = currentList.includes(
                                                dish.name.toLowerCase()
                                              );
                                              return (
                                                <button
                                                  key={dish.id}
                                                  type="button"
                                                  onClick={() => toggleDishInPackage(dish.name)}
                                                  className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                                    isAdded
                                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                                      : 'border-border bg-background text-foreground hover:border-brand hover:text-brand'
                                                  }`}
                                                >
                                                  {isAdded ? '✓ ' : '+ '}
                                                  {dish.name}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                ) : (
                                  <>
                                {/* 1-Tap Quick Weight / Pieces Presets */}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-muted-foreground">
                                    Quick Size:
                                  </span>
                                  {(
                                    [
                                      { qty: '0.5', unit: 'kg', label: '0.5 kg' },
                                      { qty: '1', unit: 'kg', label: '1 kg' },
                                      { qty: '2', unit: 'kg', label: '2 kg' },
                                      { qty: '6', unit: 'pcs', label: '6 pcs' },
                                      { qty: '12', unit: 'pcs', label: '12 pcs' },
                                      { qty: '1', unit: 'box', label: '1 box' },
                                    ] as const
                                  ).map((preset) => {
                                    const active =
                                      prodUnitType === preset.unit && prodUnitQty === preset.qty;
                                    return (
                                      <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => {
                                          setProdUnitQty(preset.qty);
                                          setProdUnitType(preset.unit);
                                        }}
                                        className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                                          active
                                            ? 'border-brand bg-brand text-brand-foreground'
                                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                                        }`}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Multiple Weight / Size Options on the Same Product (250g – 5 kg & custom) */}
                                <div className="space-y-2 rounded-lg border border-brand-border/80 bg-background/80 p-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="text-[11px] font-extrabold text-foreground">
                                        Multiple Weight / Size Options (Same Product)
                                      </p>
                                      <p className="text-[10px] text-muted-foreground">
                                        Offer 250g, 500g, 1 kg up to 5 kg — or add any custom gram, box, or pack size.
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={autoFillCakeWeights}
                                        className="cursor-pointer rounded-md bg-brand/15 px-2 py-1 text-[10px] font-extrabold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                                      >
                                        Auto-fill 250g – 5 kg
                                      </button>
                                      <button
                                        type="button"
                                        onClick={addCustomVariantRow}
                                        className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-[10px] font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                                      >
                                        + Custom Size / Gram
                                      </button>
                                    </div>
                                  </div>

                                  {/* 1-Tap Weight Toggle Chips (500g to 5 kg) */}
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {CAKE_WEIGHT_PRESETS.map((preset) => {
                                      const selected = prodVariants.some(
                                        (v) =>
                                          v.id === preset.id ||
                                          v.label.toLowerCase() === preset.label.toLowerCase()
                                      );
                                      return (
                                        <button
                                          key={preset.id}
                                          type="button"
                                          onClick={() => toggleWeightPreset(preset)}
                                          className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                                            selected
                                              ? 'border-brand bg-brand text-brand-foreground'
                                              : 'border-border bg-muted/40 text-muted-foreground hover:border-brand/60 hover:text-foreground'
                                          }`}
                                        >
                                          {selected ? '✓ ' : '+ '}
                                          {preset.label}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* Editable Price Rows for Enabled Weights */}
                                  {prodVariants.length > 0 && (
                                    <div className="space-y-1.5 pt-1">
                                      <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                        Verify each weight&apos;s price below — the lowest size price is shown on your storefront card.
                                      </p>
                                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                      {prodVariants.map((variant) => (
                                        <div
                                          key={variant.id}
                                          className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5"
                                        >
                                          <input
                                            type="text"
                                            value={variant.label}
                                            onChange={(e) =>
                                              setProdVariants((prev) =>
                                                prev.map((row) =>
                                                  row.id === variant.id
                                                    ? { ...row, label: e.target.value }
                                                    : row
                                                )
                                              )
                                            }
                                            placeholder="e.g. 250g / Box of 6"
                                            aria-label="Variant weight or size"
                                            className="w-28 min-w-0 rounded border border-border bg-background px-2 py-1 font-mono text-[11px] font-bold text-foreground focus:border-brand focus:outline-none"
                                          />
                                          <div className="relative flex-1">
                                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-bold text-muted-foreground">
                                              {currencyMeta.symbol.trim()}
                                            </span>
                                            <input
                                              type="number"
                                              min={1}
                                              max={50000000}
                                              value={variant.priceLocal}
                                              onChange={(e) =>
                                                setProdVariants((prev) =>
                                                  prev.map((row) =>
                                                    row.id === variant.id
                                                      ? { ...row, priceLocal: e.target.value }
                                                      : row
                                                  )
                                                )
                                              }
                                              placeholder="Price"
                                              aria-label={`Price for ${variant.label || 'size'}`}
                                              className="w-full rounded border border-border bg-background py-1 pl-7 pr-2 font-mono text-[11px] tabular-nums text-foreground focus:border-brand focus:outline-none"
                                            />
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setProdVariants((prev) =>
                                                prev.filter((row) => row.id !== variant.id)
                                              )
                                            }
                                            aria-label={`Remove ${variant.label || 'size'}`}
                                            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                                          >
                                            <X className="size-3" aria-hidden="true" />
                                          </button>
                                        </div>
                                      ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                                  </>
                                  )
                                )}

                                {/* Veg / Non-Veg Food Type Selector (Food Stores Only) */}
                                {v.marketplace !== 'party' && (
                                  <>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-muted-foreground">
                                    Food Type:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProdFoodType((prev) => (prev === 'veg' ? '' : 'veg'))
                                    }
                                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                      prodFoodType === 'veg'
                                        ? 'border-emerald-600 bg-emerald-600 text-white'
                                        : 'border-emerald-600/35 bg-background text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                                    }`}
                                  >
                                    <FoodTypeIcon foodType="veg" size="xs" />
                                    Veg
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProdFoodType((prev) =>
                                        prev === 'non-veg' ? '' : 'non-veg'
                                      )
                                    }
                                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                      prodFoodType === 'non-veg'
                                        ? 'border-red-600 bg-red-600 text-white'
                                        : 'border-red-600/35 bg-background text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40'
                                    }`}
                                  >
                                    <FoodTypeIcon foodType="non-veg" size="xs" />
                                    Non-Veg
                                  </button>
                                  {prodFoodType && (
                                    <button
                                      type="button"
                                      onClick={() => setProdFoodType('')}
                                      className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>

                                {/* Sweetener & Dietary Options (Sugar-Free, Jaggery, Stevia, Eggless, etc.) */}
                                <div>
                                  <p className="text-[11px] font-semibold text-muted-foreground">
                                    Sweetener &amp; Dietary Options (Optional — tap to select):
                                  </p>
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {PRODUCT_DIETARY_OPTIONS.map((option) => {
                                      const selected = prodDietaryTags.includes(option);
                                      return (
                                        <button
                                          key={option}
                                          type="button"
                                          onClick={() => toggleProdDietaryTag(option)}
                                          className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                            selected
                                              ? 'border-emerald-600 bg-emerald-600 text-white'
                                              : 'border-border bg-background text-foreground/80 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                                          }`}
                                        >
                                          {selected ? `✓ ${option}` : option}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                  </>
                                )}

                                {/* Custom Builder Section & Quick-Start Presets (Business Plan Only, Food Individual Dishes) */}
                                {v.marketplace !== 'party' &&
                                  !prodIsPackage &&
                                  isPaidPlanTier(v.planTier) &&
                                  (v.customBuilderEnabled ||
                                    prodBuilderSection ||
                                    prodBuilderPresets.length > 0) && (() => {
                                  const modeCfg = getCustomBuilderModeConfig(
                                    v.customBuilderMode ?? suggestBuilderModeForCategory(v.category)
                                  );
                                  const availableSections = Array.from(
                                    new Set([
                                      ...modeCfg.sections,
                                      ...v.products
                                        .map((p) => p.builderSection?.trim() || '')
                                        .filter(Boolean),
                                      ...customSectionOptions,
                                      ...(prodBuilderSection.trim()
                                        ? [prodBuilderSection.trim()]
                                        : []),
                                    ])
                                  );
                                  const commitNewSection = () => {
                                    const cleaned = newSectionInput.trim().slice(0, 60);
                                    if (!cleaned) return;
                                    setCustomSectionOptions((prev) =>
                                      prev.includes(cleaned) ? prev : [...prev, cleaned]
                                    );
                                    setProdBuilderSection(cleaned);
                                    setNewSectionInput('');
                                    setAddingCustomSection(false);
                                  };
                                  return (
                                    <div className="space-y-2 rounded-lg border border-brand-border bg-card p-2.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <label className="text-[11px] font-bold text-foreground">
                                          {modeCfg.label} Section:
                                        </label>
                                        <select
                                          value={prodBuilderSection}
                                          onChange={(e) => {
                                            if (e.target.value === '__add_new__') {
                                              setAddingCustomSection(true);
                                              return;
                                            }
                                            setProdBuilderSection(e.target.value);
                                          }}
                                          className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground"
                                        >
                                          <option value="">General / All Items</option>
                                          {availableSections.map((sec) => (
                                            <option key={sec} value={sec}>
                                              {sec}
                                            </option>
                                          ))}
                                          <option value="__add_new__">+ Add New Category...</option>
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => setAddingCustomSection((prev) => !prev)}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand-border bg-brand-soft/60 px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
                                        >
                                          <Plus className="size-3" aria-hidden="true" />
                                          Add Category
                                        </button>
                                      </div>
                                      {addingCustomSection && (
                                        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-brand-border/70 bg-brand-soft/20 p-2">
                                          <input
                                            type="text"
                                            value={newSectionInput}
                                            onChange={(e) => setNewSectionInput(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                commitNewSection();
                                              }
                                            }}
                                            maxLength={60}
                                            placeholder="New category name (e.g. Live Counters, Chaat, Salads, Ice Creams)"
                                            className="min-w-[180px] flex-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground focus:border-brand focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={commitNewSection}
                                            disabled={!newSectionInput.trim()}
                                            className="cursor-pointer rounded-md bg-brand px-2.5 py-1 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                                          >
                                            Add
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAddingCustomSection(false);
                                              setNewSectionInput('');
                                            }}
                                            className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      )}
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-semibold text-muted-foreground">
                                          Include in Quick-Start Presets:
                                        </span>
                                        {BUILDER_PRESET_OPTIONS.map((preset) => {
                                          const active = prodBuilderPresets.includes(preset.id);
                                          return (
                                            <button
                                              key={preset.id}
                                              type="button"
                                              onClick={() => toggleProdBuilderPreset(preset.id)}
                                              className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                                                active
                                                  ? 'border-brand bg-brand text-brand-foreground'
                                                  : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-foreground'
                                              }`}
                                            >
                                              {active
                                                ? `✓ ${preset.modeLabels[modeCfg.id]}`
                                                : preset.modeLabels[modeCfg.id]}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })()}

                                {/* Menu Section & Advance Pre-Order Hours */}
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  <input
                                    type="text"
                                    value={prodMenuSection}
                                    onChange={(e) => setProdMenuSection(e.target.value)}
                                    placeholder="Menu Section (e.g. Cakes, Brownies, Hampers)"
                                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={168}
                                    value={prodAdvanceHours}
                                    onChange={(e) => setProdAdvanceHours(e.target.value)}
                                    placeholder="Advance Pre-Order Notice in hours (e.g. 24)"
                                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                                  />
                                </div>

                                {/* Shop Visibility & Item Type Controls */}
                                <div className="rounded-xl border border-border bg-background/80 p-3 space-y-2.5">
                                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:items-center">
                                    <div>
                                      <label
                                        htmlFor={`prod-item-type-${v.id}`}
                                        className="block text-[11px] font-bold text-foreground mb-1"
                                      >
                                        Item type
                                      </label>
                                      <select
                                        id={`prod-item-type-${v.id}`}
                                        value={prodItemType}
                                        onChange={(e) => {
                                          const nextType = e.target.value as ShopItemType;
                                          setProdItemType(nextType);
                                          if (nextType === 'menu_item') {
                                            setProdShowInShop(false);
                                          }
                                        }}
                                        className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                                      >
                                        <option value="product">Product</option>
                                        <option value="menu_item">Menu item (catering add-on)</option>
                                        <option value="package">Package</option>
                                      </select>
                                    </div>
                                    <div className="flex flex-col justify-center">
                                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                                        <input
                                          type="checkbox"
                                          checked={prodShowInShop}
                                          onChange={(e) => setProdShowInShop(e.target.checked)}
                                          className="size-4 cursor-pointer rounded border-border accent-brand"
                                        />
                                        <span>Show this item in the Shop</span>
                                      </label>
                                      {prodItemType === 'menu_item' ? (
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                          Menu items stay on your store page and are not listed in the Shop
                                        </p>
                                      ) : !hasRealProductPhoto(prodImage) && prodShowInShop ? (
                                        <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                          Upload a real product photo below so this item can appear in the Shop.
                                        </p>
                                      ) : (
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                          {prodShowInShop
                                            ? 'Listed in the Shop when it has a real photo and price.'
                                            : 'Shown only on your store page, not in the Shop.'}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                                      <ImagePlus className="size-3.5" aria-hidden="true" />
                                      {prodImage ? 'Photo Ready ✓' : 'Upload Product Photo'}
                                      <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => void handleProductPhotoUpload(e)}
                                        className="hidden"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      disabled={prodAiWriting}
                                      onClick={() => void handleWriteProductWithAi(v)}
                                      title="Use AI to write or polish the description from your product name, notes, tags & photo"
                                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
                                    >
                                      {prodAiWriting ? (
                                        <>
                                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                          Writing…
                                        </>
                                      ) : (
                                        <>
                                          <Sparkles className="size-3.5" aria-hidden="true" />
                                          Write with AI
                                        </>
                                      )}
                                    </button>
                                    <input
                                      type="text"
                                      value={prodDesc}
                                      onChange={(e) => setProdDesc(e.target.value)}
                                      placeholder="Short description (flavors, fillings, inclusions...)"
                                      className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      disabled={isBusy}
                                      className="cursor-pointer rounded-lg bg-brand px-4 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                                    >
                                      {editingProductId ? 'Update Product' : 'Save to Cloud'}
                                    </button>
                                  </div>

                                  {prodAiError && (
                                    <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                      {prodAiError}
                                    </p>
                                  )}

                                  {prodAiInstagramCaption && (
                                    <div className="rounded-lg border border-brand-border/70 bg-background p-2.5 space-y-1.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1 text-[11px] font-bold text-foreground">
                                          <Instagram className="size-3.5 text-brand" aria-hidden="true" />
                                          AI Instagram Caption (Editable)
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard
                                              ?.writeText(prodAiInstagramCaption)
                                              .catch(() => undefined);
                                            setCopiedAiCaption(true);
                                            window.setTimeout(() => setCopiedAiCaption(false), 2000);
                                          }}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[10px] font-bold text-foreground hover:border-brand hover:text-brand"
                                        >
                                          {copiedAiCaption ? (
                                            <>
                                              <Check className="size-3 text-emerald-600" />
                                              Copied
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="size-3" />
                                              Copy Caption
                                            </>
                                          )}
                                        </button>
                                      </div>
                                      <textarea
                                        rows={3}
                                        value={prodAiInstagramCaption}
                                        onChange={(e) => setProdAiInstagramCaption(e.target.value)}
                                        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                                      />
                                    </div>
                                  )}
                                </div>
                              </form>
                            )}
                          </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : showStampCardTab && tab === 'stamp-card' && user ? (
                <VendorStampCardTab
                  user={user}
                  vendors={myVendors}
                  isAdmin={isRootAdminUser}
                  razorpayLive={razorpayLive}
                  foundingWaitlistHref={buildFoundingWaitlistWhatsAppUrl(businessPhone, 'pro')}
                  onUpgradeVendor={(vendor) => {
                    setRazorpayBillingPlanTier('pro');
                    setRazorpayBillingVendor(vendor);
                  }}
                  onOpenStampQrPoster={(vendor, cardMeta) => {
                    setStampQrPoster(cardMeta);
                    setQrVendor(vendor);
                  }}
                  onNotify={onNotify}
                />
              ) : loyaltyEnabled && tab === 'loyalty' ? (
                <BusinessLoyaltyHubTab
                  user={user}
                  myVendors={myVendors}
                  onOpenPublicOutlet={(slug) => {
                    onClose();
                    onOpenPublicOutlet?.(slug);
                  }}
                  onToast={onNotify}
                />
              ) : tab === 'growth' ? (
                <div className="space-y-4">
                  {(onOpenGrowthHub || onOpenPricingKit) && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {onOpenGrowthHub && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenGrowthHub();
                          }}
                          className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-brand-soft/45 px-4 py-3 text-left transition-colors hover:bg-brand-soft"
                        >
                          <BookOpen className="size-5 shrink-0 text-brand" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-foreground">Baker Growth Tips</p>
                            <p className="text-[11px] text-muted-foreground">
                              WhatsApp scripts &amp; Instagram guides to get more orders
                            </p>
                          </div>
                        </button>
                      )}
                      {onOpenPricingKit && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPricingKit();
                          }}
                          className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-brand-soft/45 px-4 py-3 text-left transition-colors hover:bg-brand-soft"
                        >
                          <Calculator className="size-5 shrink-0 text-brand" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-foreground">Cake Pricing Kit</p>
                            <p className="text-[11px] text-muted-foreground">
                              Calculate ingredient costs &amp; fair cake margins in seconds
                            </p>
                          </div>
                        </button>
                      )}
                    </div>
                  )}
                  <VendorGoogleToolkit
                    vendors={myVendors}
                    onNotify={onNotify}
                    onOpenGrowthHub={
                      onOpenGrowthHub
                        ? () => {
                            onClose();
                            onOpenGrowthHub();
                          }
                        : undefined
                    }
                    onOpenVendorWebsite={(vendor) => {
                      onClose();
                      onOpenVendorWebsite(vendor);
                    }}
                  />
                </div>
              ) : tab === 'board' ? (
                openEventRequests.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border p-10 text-center">
                    <Megaphone className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
                    <p className="mt-3 text-base font-bold text-foreground">
                      No open event requests on the board yet
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      When customers broadcast birthday, wedding, or corporate requirements, they
                      appear here live so you can send a quote right away.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {myVendors.length === 0 && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                        Publish a free storefront first so you can send official quotes with your
                        WhatsApp link on these customer event requests.
                      </div>
                    )}
                    {openEventRequests.map((req) => {
                      const isQuoting = quotingRequestId === req.id;
                      return (
                        <div
                          key={req.id}
                          className="rounded-2xl border border-border bg-background p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-sm font-extrabold text-foreground">
                                  {req.occasion} — Posted by {req.customerName}
                                </h4>
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600">
                                  Open Lead
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                                  {req.city}, {req.state}, {req.country}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="size-3.5" aria-hidden="true" />
                                  {req.eventDate}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Users className="size-3.5" aria-hidden="true" />
                                  {req.guests} guests
                                </span>
                                <span className="font-mono font-bold text-foreground">
                                  Budget: {formatMoney(req.budgetUsd, currency)}
                                </span>
                              </div>
                            </div>

                            {myVendors.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuotingRequestId((cur) => (cur === req.id ? null : req.id));
                                  setQuotePriceLocal(usdToLocal(req.budgetUsd || 150, currency));
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                              >
                                <Send className="size-3.5" aria-hidden="true" />
                                {isQuoting ? 'Close' : 'Send Quote'}
                              </button>
                            )}
                          </div>

                          <p className="mt-2 text-xs text-muted-foreground">{req.details}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {req.categories.map((c) => (
                              <span
                                key={c}
                                className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground"
                              >
                                {c}
                              </span>
                            ))}
                          </div>

                          {isQuoting && myVendors.length > 0 && (
                            <form
                              onSubmit={(e) => void handleSubmitQuote(e, req)}
                              className="mt-3 space-y-2.5 rounded-xl border border-brand-border bg-brand-soft/30 p-3"
                            >
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <select
                                  aria-label="Quote as vendor"
                                  value={quoteVendorId}
                                  onChange={(e) => setQuoteVendorId(e.target.value)}
                                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                                >
                                  {myVendors.map((mv) => (
                                    <option key={mv.id} value={mv.id}>
                                      Quote as: {mv.name}
                                    </option>
                                  ))}
                                </select>
                                <div className="relative">
                                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                                    {currencyMeta.symbol.trim()}
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={50000000}
                                    required
                                    value={quotePriceLocal}
                                    onChange={(e) =>
                                      setQuotePriceLocal(Math.max(1, Number(e.target.value) || 0))
                                    }
                                    placeholder={`Your Quote (${currencyMeta.code})`}
                                    className="w-full rounded-lg border border-border bg-background py-1.5 pl-9 pr-2.5 font-mono text-xs font-bold text-foreground"
                                  />
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  required
                                  minLength={5}
                                  maxLength={600}
                                  value={quoteMessage}
                                  onChange={(e) => setQuoteMessage(e.target.value)}
                                  placeholder="What's included in your quote? (menu, delivery, setup, availability)"
                                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                                />
                                <button
                                  type="submit"
                                  disabled={busyId === req.id}
                                  className="cursor-pointer rounded-lg bg-[#25D366] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5d] disabled:opacity-50"
                                >
                                  Send Quote to Customer
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  <div className="inline-flex flex-wrap rounded-xl bg-muted p-1">
                    <button
                      type="button"
                      onClick={() => setLeadsSubTab('quotes')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        leadsSubTab === 'quotes'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Quote Leads ({platformLeads.length})
                      {newPlatformLeadCount > 0 && (
                        <span className="inline-flex rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                          {newPlatformLeadCount} new
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeadsSubTab('orders')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        leadsSubTab === 'orders'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Direct Orders &amp; Bookings ({vendorLeads.length})
                    </button>
                  </div>

                  {leadsSubTab === 'quotes' ? (
                    <VendorLeadsInbox
                      user={user}
                      leads={platformLeads}
                      unlockMode={platformLeadUnlockMode}
                      loading={platformLeadsLoading}
                      leadTermsBlocked={needsLeadTermsAcceptance}
                      onRefresh={loadPlatformLeads}
                      onLeadUpdated={(updated) => {
                        setPlatformLeads((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                      }}
                      onNotify={onNotify}
                    />
                  ) : vendorLeads.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-10 text-center">
                  <ShoppingBag className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
                  <p className="mt-3 text-base font-bold text-foreground">
                    No online orders or enquiries yet
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    When customers place direct online orders or booking enquiries on your storefront or
                    QR menu, they appear here live so you can accept, prepare, and update them on WhatsApp.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <VendorKitchenBoardView
                    orders={vendorLeads}
                    vendors={myVendors}
                    currency={currency}
                    busyId={busyId}
                    viewMode={orderWorkspaceMode}
                    onChangeViewMode={setOrderWorkspaceMode}
                    onUpdateStatus={(leadId, status) => void handleLeadStatus(leadId, status)}
                    buildWhatsAppHref={buildOrderStatusWhatsAppHref}
                    onNotify={onNotify}
                  />

                  {orderWorkspaceMode === 'list' && (
                    <>
                      {/* Live Order Stage Filter Bar */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'New Order', label: 'New Orders' },
                            { id: 'Accepted', label: 'Accepted' },
                            { id: 'Preparing', label: 'Preparing' },
                            { id: 'Out for Delivery', label: 'Out for Delivery' },
                            { id: 'Completed', label: 'Completed' },
                            { id: 'Cancelled', label: 'Cancelled' },
                          ] as const
                        ).map((st) => {
                          const count =
                            st.id === 'all'
                              ? vendorLeads.length
                              : vendorLeads.filter((l) => l.status === st.id).length;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setOrderStatusFilter(st.id)}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                                orderStatusFilter === st.id
                                  ? 'border-brand bg-brand text-brand-foreground'
                                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {st.label} ({count})
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-3">
                        {vendorLeads
                          .filter(
                        (lead) =>
                          orderStatusFilter === 'all' || lead.status === orderStatusFilter
                      )
                      .map((lead) => {
                        const isTerminal =
                          lead.status === 'Completed' || lead.status === 'Cancelled';
                        const statusStyle =
                          lead.status === 'New Order'
                            ? 'bg-brand/15 text-brand'
                            : lead.status === 'Accepted'
                              ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                              : lead.status === 'Preparing'
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : lead.status === 'Out for Delivery'
                                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                  : lead.status === 'Completed'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : lead.status === 'Cancelled'
                                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                      : 'bg-muted text-foreground';
                        return (
                          <div
                            key={lead.id}
                            className="rounded-2xl border border-border bg-background p-4"
                          >
                            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-extrabold text-foreground">
                                    {lead.reference}
                                  </span>
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${statusStyle}`}
                                  >
                                    {lead.status}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground">
                                    {lead.vendorName}
                                  </span>
                                </div>
                                <h4 className="mt-1 text-sm font-bold text-foreground">
                                  {lead.customerName} — {lead.packageName}
                                </h4>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  Date: <strong className="text-foreground">{lead.eventDate}</strong> ·{' '}
                                  Total:{' '}
                                  <span className="font-mono font-bold text-foreground">
                                    {formatMoney(lead.estimatedUsd, currency)}
                                  </span>
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Customer Contact:{' '}
                                  <strong className="text-foreground">{lead.customerEmail}</strong>
                                </p>
                                {(() => {
                                  const notesStr = lead.notes || '';
                                  const advMatch = /Advance Paid:\s*([^|]+)/i.exec(notesStr);
                                  const balMatch = /Balance Due:\s*([^|]+)/i.exec(notesStr);
                                  const advanceText = advMatch ? advMatch[1].trim() : '';
                                  const balanceText = balMatch ? balMatch[1].trim() : '';
                                  if (!advanceText && !balanceText) return null;
                                  return (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                                        Advance paid: {advanceText || formatMoney(0, currency)}
                                      </span>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                        Balance due: {balanceText || formatMoney(0, currency)}
                                      </span>
                                    </div>
                                  );
                                })()}
                                {lead.notes && (
                                  <p className="mt-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-xs text-foreground/90">
                                    {lead.notes}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 sm:max-w-[260px] sm:justify-end">
                                {!isTerminal &&
                                  (lead.status === 'New Order' ||
                                    lead.status === 'Confirmed Enquiry' ||
                                    lead.status === 'Awaiting Vendor Reply') && (
                                    <button
                                      type="button"
                                      disabled={busyId === lead.id}
                                      onClick={() => void handleLeadStatus(lead.id, 'Accepted')}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                      Accept Order
                                    </button>
                                  )}
                                {!isTerminal && lead.status === 'Accepted' && (
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() => void handleLeadStatus(lead.id, 'Preparing')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    <ChefHat className="size-3.5" aria-hidden="true" />
                                    Start Preparing
                                  </button>
                                )}
                                {!isTerminal && lead.status === 'Preparing' && (
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() =>
                                      void handleLeadStatus(lead.id, 'Out for Delivery')
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                                  >
                                    <Truck className="size-3.5" aria-hidden="true" />
                                    Out for Delivery
                                  </button>
                                )}
                                {!isTerminal && (
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() => void handleLeadStatus(lead.id, 'Completed')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                    Complete
                                  </button>
                                )}
                                <a
                                  href={buildOrderStatusWhatsAppHref(lead)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                                >
                                  <MessageCircle className="size-3.5" aria-hidden="true" />
                                  Notify WA
                                </a>
                                {!isTerminal && (
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() => void handleLeadStatus(lead.id, 'Cancelled')}
                                    className="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:border-rose-500/50 hover:text-rose-600 disabled:opacity-50"
                                  >
                                    Cancel
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    </>
                  )}
                </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div onClick={(e) => e.stopPropagation()}>
        <QrPosterModal
          vendor={qrVendor}
          stampCardPoster={stampQrPoster}
          onClose={() => {
            setQrVendor(null);
            setStampQrPoster(null);
          }}
        />
        <PromoCardModal
          vendor={promoVendor}
          currency={currency}
          onClose={() => setPromoVendor(null)}
          onTrackShare={onTrackShare}
        />
        {razorpayLive && (
          <RazorpaySubscriptionModal
            isOpen={Boolean(razorpayBillingVendor)}
            vendor={razorpayBillingVendor}
            user={user}
            initialPlanTier={razorpayBillingPlanTier}
            initialBillingCycle={razorpayBillingCycle}
            onClose={() => {
              setRazorpayBillingVendor(null);
              setRazorpayBillingPlanTier(undefined);
            }}
            onSubscriptionUpdated={() => {
              refreshCloudVendors();
            }}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
}
