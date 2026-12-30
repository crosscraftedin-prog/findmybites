import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from './utils/lazyWithRetry';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Cookie,
  Crown,
  Gift,
  Globe2,
  Heart,
  Home,
  Loader2,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquare,
  MessageSquareHeart,
  Navigation,
  Package,
  PartyPopper,
  Phone,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  User,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { trackEvent } from './utils/analytics';
import { captureUtmParamsFromUrl } from './utils/utmAttribution';
import { selectRealHyderabadExampleBaker } from './data/forBakersContent';
import {
  buildHomepageFaqs,
  extractActiveCatalogFacts,
  normalizeOfficialSupportPhone,
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
} from './utils/discoverySettings';
import { CityCategorySeoBanner } from './components/CityCategorySeoBanner';
import type { ClaimModalInitialTab } from './components/ClaimStoreModal';
import { Ecosystem, Header } from './components/Header';
import type { SelectedLocation } from './components/LocationPickerModal';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAUpdatePrompt,
} from './components/PWAInstallBanner';
import { LetterTileStrip } from './components/TactileStorefrontElements';
import { ProductDetailPage } from './components/ProductDetailPage';
import { VendorCard } from './components/VendorCard';
import { FindMyBitesSocialLinks } from './components/FindMyBitesSocialLinks';
import type { VendorMetrics } from './components/VendorWebsiteView';
import { BOXBITE_IMAGES } from './data/boxAndBiteCatalog';
import { BOX_AND_BITE_CONFIG } from './data/boxAndBiteConfig';
import floatingCakeImg from './assets/images/floating-cake.webp';
import floatingEventsDjImg from './assets/images/floating-events-dj.png';
import {
  buildShopProductSlug,
  findShopProductBySlug,
  getProductShopEligibility,
  isProductShownInShop,
} from './utils/shopVisibility';
import {
  HYDERABAD_LOCALITY_COORDS,
  computeReliableDistanceKm,
  doesVendorExplicitlyServeLocality,
  getCanonicalLocationRedirectPath,
  isVendorInCity,
  isVendorLocatedInLocality,
  normalizeLocationDisplay,
} from './utils/locationNormalization';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  hasConfirmedNewYearAvailability,
  isActualCakeOrBakeryVendor,
  isJunkOrTestVendor,
  isVendorVerified,
  vendorMatchesSeoCategoryStrict,
} from './utils/vendorCatalogRules';

// Lazy-load heavy campaign sections, modals & portals so the initial customer storefront loads fast
const ChristmasSpotlightSection = lazyWithRetry(() =>
  import('./components/ChristmasSpotlightSection').then((m) => ({
    default: m.ChristmasSpotlightSection,
  }))
);
const JoshPlannerDrawer = lazyWithRetry(() =>
  import('./components/JoshPlannerDrawer').then((m) => ({
    default: m.JoshPlannerDrawer,
  }))
);
const AdminPanelModal = lazyWithRetry(() =>
  import('./components/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal }))
);
import type { AdminTab } from './components/AdminPanelModal';
const CakePricingKitModal = lazyWithRetry(() =>
  import('./components/CakePricingKitModal').then((m) => ({ default: m.CakePricingKitModal }))
);
const ClaimStoreModal = lazyWithRetry(() =>
  import('./components/ClaimStoreModal').then((m) => ({ default: m.ClaimStoreModal }))
);
const RazorpaySubscriptionModal = lazyWithRetry(() =>
  import('./components/RazorpaySubscriptionModal').then((m) => ({
    default: m.RazorpaySubscriptionModal,
  }))
);
const LegalPoliciesModal = lazyWithRetry(() =>
  import('./components/LegalPoliciesModal').then((m) => ({
    default: m.LegalPoliciesModal,
  }))
);
const ListBusinessModal = lazyWithRetry(() =>
  import('./components/ListBusinessModal').then((m) => ({ default: m.ListBusinessModal }))
);
const LocationPickerModal = lazyWithRetry(() =>
  import('./components/LocationPickerModal').then((m) => ({ default: m.LocationPickerModal }))
);
const PostEventRequestModal = lazyWithRetry(() =>
  import('./components/PostEventRequestModal').then((m) => ({ default: m.PostEventRequestModal }))
);
const PromoCardModal = lazyWithRetry(() =>
  import('./components/PromoCardModal').then((m) => ({ default: m.PromoCardModal }))
);
const SavedBookingsDrawer = lazyWithRetry(() =>
  import('./components/SavedBookingsDrawer').then((m) => ({ default: m.SavedBookingsDrawer }))
);
const OrderTrackerModal = lazyWithRetry(() =>
  import('./components/LiveOrderTracker').then((m) => ({ default: m.OrderTrackerModal }))
);
const VendorBioLinkView = lazyWithRetry(() =>
  import('./components/VendorBioLinkView').then((m) => ({ default: m.VendorBioLinkView }))
);
const VendorDashboardModal = lazyWithRetry(() =>
  import('./components/VendorDashboardModal').then((m) => ({ default: m.VendorDashboardModal }))
);
const VendorGrowthHubModal = lazyWithRetry(() =>
  import('./components/VendorGrowthHubModal').then((m) => ({ default: m.VendorGrowthHubModal }))
);
const VendorShareModal = lazyWithRetry(() =>
  import('./components/VendorShareModal').then((m) => ({ default: m.VendorShareModal }))
);
const VendorWebsiteView = lazyWithRetry(() =>
  import('./components/VendorWebsiteView').then((m) => ({ default: m.VendorWebsiteView }))
);
const BoxBitePortal = lazyWithRetry(() =>
  import('./components/boxbite/BoxBitePortal').then((m) => ({ default: m.BoxBitePortal }))
);
const ForBakersPage = lazyWithRetry(() =>
  import('./components/ForBakersPage').then((m) => ({ default: m.ForBakersPage }))
);
const LeadQuoteModal = lazyWithRetry(() =>
  import('./components/LeadQuoteModal').then((m) => ({ default: m.LeadQuoteModal }))
);
const ShopMarketplaceView = lazyWithRetry(() =>
  import('./components/ShopMarketplaceView').then((m) => ({ default: m.ShopMarketplaceView }))
);
const CookiesMarketplacePage = lazyWithRetry(() =>
  import('./components/CookiesMarketplacePage').then((m) => ({
    default: m.CookiesMarketplacePage,
  }))
);
const SnackBoxesMarketplacePage = lazyWithRetry(() =>
  import('./components/SnackBoxesMarketplacePage').then((m) => ({
    default: m.SnackBoxesMarketplacePage,
  }))
);
const FoodDiscoverPage = lazyWithRetry(() =>
  import('./components/loyalty/FoodDiscoverPage').then((m) => ({ default: m.FoodDiscoverPage }))
);
const OutletPublicPage = lazyWithRetry(() =>
  import('./components/loyalty/OutletPublicPage').then((m) => ({ default: m.OutletPublicPage }))
);
const HowItWorksPage = lazyWithRetry(() =>
  import('./components/loyalty/HowItWorksPage').then((m) => ({ default: m.HowItWorksPage }))
);
const CustomerWalletPage = lazyWithRetry(() =>
  import('./components/loyalty/CustomerWalletPage').then((m) => ({
    default: m.CustomerWalletPage,
  }))
);
const QrLoyaltyShowcaseSection = lazyWithRetry(() =>
  import('./components/loyalty/QrLoyaltyShowcaseSection').then((m) => ({
    default: m.QrLoyaltyShowcaseSection,
  }))
);
const YearlyPricingRoiSection = lazyWithRetry(() =>
  import('./components/loyalty/YearlyPricingRoiSection').then((m) => ({
    default: m.YearlyPricingRoiSection,
  }))
);
import {
  DEFAULT_GROWTH_ADDONS,
  DEFAULT_YEARLY_PLANS,
  type GrowthAddonDefinition,
  type OutletLoyaltyConfig,
  type YearlyPlanDefinition,
} from './data/loyalty';
const PublicStampJoinPage = lazyWithRetry(() =>
  import('./components/stamps/PublicStampJoinPage').then((m) => ({
    default: m.PublicStampJoinPage,
  }))
);
const CustomerStampCardPage = lazyWithRetry(() =>
  import('./components/stamps/CustomerStampCardPage').then((m) => ({
    default: m.CustomerStampCardPage,
  }))
);
const BakerLeadRespondPage = lazyWithRetry(() =>
  import('./components/BakerLeadRespondPage').then((m) => ({
    default: m.BakerLeadRespondPage,
  }))
);
import { fetchLoyaltyPublicSummary, fetchPlatformFeatures } from './services/loyaltyService';
import { fetchStampCardsFeatureFlag } from './services/stampCardsService';
import {
  AdminTransferRecord,
  BookingEnquiry,
  CATEGORY_CARDS,
  COUNTRY_DEFAULT_CURRENCY,
  COUNTRY_REGION_LABEL,
  CURRENCIES,
  CloudVendorMetric,
  CurrencyCode,
  BillingCycle,
  DEFAULT_SITE_SETTINGS,
  EventRequest,
  FOOD_CATEGORIES,
  HERO_FOOD_IMAGE,
  HERO_PARTY_IMAGE,
  INITIAL_VENDORS,
  LAUNCH_COUNTRIES,
  LaunchCountry,
  PARTY_CATEGORIES,
  PlanTier,
  PriceTier,
  QUICK_FILTER_TAGS,
  QuickFilterTag,
  SAAS_PLANS,
  STATES_BY_COUNTRY,
  SiteSettings,
  StoreClaim,
  Vendor,
  buildFoundingWaitlistWhatsAppUrl,
  formatPlanPrice,
  getBusinessPlan,
  getBusinessWhatsAppDigits,
  getCommissionPolicyText,
  getVendorAllCategories,
  getVendorBioHandle,
  getVendorQuickTags,
  hasActiveBusinessPlan,
  haversineKm,
  isVendorLeadModeActive,
  planRankWeight,
  vendorCoversLocationQuery,
  vendorCoversState,
  vendorMatchesCategory,
} from './data/vendors';
import { BakerSavingsCalculatorSection } from './components/BakerSavingsCalculatorSection';
import {
  fetchAdminPendingLeadCount,
  fetchVendorPlatformLeads,
} from './services/leadsService';
import { auth, formatUserDisplayLabel, signOutUser } from './firebase';
import { ActiveStandaloneSeoView, useSeoMeta } from './hooks/useSeoMeta';
import {
  AdminReviewRecord,
  createBookingInCloud,
  createVendorInCloud,
  ensureUserProfile,
  fetchAuthMe,
  fetchRecentPublicReviews,
  incrementVendorMetricInCloud,
  subscribeActiveVendors,
  subscribeAdminStoreClaims,
  subscribeAdminTransfers,
  subscribeAllBookingsForAdmin,
  subscribeAllEventRequestsForAdmin,
  subscribeAllReviewsForAdmin,
  subscribeAllVendorMetricsForAdmin,
  subscribeAllVendorsForAdmin,
  subscribeBoxBiteCatalog,
  subscribeChristmasDishes,
  subscribeMyBookings,
  subscribeMyEventRequests,
  subscribeMyVendors,
  subscribeOpenEventRequests,
  subscribeSiteSettings,
  subscribeVendorLeads,
  refreshCloudVendors,
  syncSavedVendorsToCloud,
  updateBookingStatusInCloud,
  type BoxBiteCloudCatalog,
  type PublicHomepageReview,
} from './services/firestoreService';
import {
  LEGAL_ENTITY_INFO,
  LEGAL_POLICY_PATHS,
  PRIVACY_LEADS_SECTION_ID,
  PRIVACY_STAMPS_SECTION_ID,
  resolveLegalTabFromPath,
  type LegalPolicyTab,
} from './components/LegalPoliciesModal';
import {
  CHRISTMAS_BOOKING_WHATSAPP,
  CustomMenuDish,
  mergeChristmasDishes,
} from './data/christmasMenu';
import {
  DEFAULT_LAUNCH_LOCATION,
  isLocationInHyderabad,
  requestBrowserGpsLocation,
  resolveRegionFromCoords,
} from './utils/geolocation';
import {
  POPULAR_LOCALITIES_BY_CITY,
  ResolvedSeoDirectoryRoute,
  SEO_CATEGORIES,
  SEO_CITIES,
  TOP_CAKE_SEO_CATEGORY_SLUGS,
  TOP_INDIA_SEO_CITY_SLUGS,
  buildCityCategoryPath,
  resolveSeoDirectoryRoute,
  slugifySeoSegment,
} from './utils/seoDirectory';

function slugifySeo(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const POPULAR_LOCAL_SEARCHES: Array<{
  label: string;
  category: string;
  ecosystem: Ecosystem;
  country: Exclude<LaunchCountry, 'All'>;
  state: string;
  cityHint: string;
}> = [
  {
    label: 'Home Bakers & Custom Cakes in Hyderabad',
    category: 'Bakers & Cakes',
    ecosystem: 'FINDMYBITES',
    country: 'India',
    state: 'Telangana',
    cityHint: 'Hyderabad',
  },
  {
    label: 'Party Catering & Live Counters in Hyderabad',
    category: 'Catering Services',
    ecosystem: 'FINDMYBITES',
    country: 'India',
    state: 'Telangana',
    cityHint: 'Hyderabad',
  },
  {
    label: 'Birthday & Wedding Decor in Hyderabad',
    category: 'Wedding & Party Decor',
    ecosystem: 'PIMPMYPARTY',
    country: 'India',
    state: 'Telangana',
    cityHint: 'Hyderabad',
  },
  {
    label: 'Bakers & Wedding Cakes in Mumbai',
    category: 'Bakers & Cakes',
    ecosystem: 'FINDMYBITES',
    country: 'India',
    state: 'Maharashtra',
    cityHint: 'Mumbai',
  },
  {
    label: 'Live Chaat Counters in Delhi NCR',
    category: 'Live Counters & Food Stalls',
    ecosystem: 'FINDMYBITES',
    country: 'India',
    state: 'Delhi NCR',
    cityHint: 'Delhi NCR',
  },
  {
    label: 'Balloon Birthday Decor in Bengaluru',
    category: 'Balloon & Theme Birthday Decor',
    ecosystem: 'PIMPMYPARTY',
    country: 'India',
    state: 'Karnataka',
    cityHint: 'Bengaluru',
  },
  {
    label: 'Gifting Hampers & Favors in Bengaluru',
    category: 'Gifting, Hampers & Return Favors',
    ecosystem: 'FINDMYBITES',
    country: 'India',
    state: 'Karnataka',
    cityHint: 'Bengaluru',
  },
  {
    label: 'Venues & Farmhouses in Delhi NCR',
    category: 'Venues, Farmhouses & Villas',
    ecosystem: 'PIMPMYPARTY',
    country: 'India',
    state: 'Delhi NCR',
    cityHint: 'Delhi NCR',
  },
  {
    label: '360 Photo Booths in Mumbai',
    category: 'Photo Booths & 360 Spinners',
    ecosystem: 'PIMPMYPARTY',
    country: 'India',
    state: 'Maharashtra',
    cityHint: 'Mumbai',
  },
];

function buildSeoFaqs(commissionPolicyText: string, activeVendors?: Vendor[]) {
  const facts = extractActiveCatalogFacts(activeVendors);
  const areasList =
    facts.areas.length > 0
      ? facts.areas.join(', ')
      : facts.cities.length > 0
        ? facts.cities.join(', ')
        : 'Hyderabad and Secunderabad';
  const categoriesList =
    facts.categories.length > 0
      ? facts.categories.join(', ')
      : 'bakers, cakes, catering, home food, and party decor';

  return [
    {
      question: 'How do I find local bakers, caterers, or party vendors near me?',
      answer: `Tap Find Vendors Near Me or browse the directory to explore active local listings across ${categoriesList}. Each vendor has a one-page storefront with their menu, pricing, and direct quote request button.`,
    },
    {
      question: 'How do customers request quotes from bakers and event vendors?',
      answer:
        'Tap Get quote on any vendor card or storefront product to share your date, area, and requirements. FindMyBites matches your request with suitable local vendors so they can reply with pricing and availability.',
    },
    {
      question: 'How much does it cost for bakers, cafes, and event vendors to list their business?',
      answer: `Listing is live and ₹0 forever on our Free Plan — including a one-page storefront, bio-link, printable QR menu poster, and customer quote requests. Paid Business (₹299/month, Founding ₹199/month) and Cafe & Shop (₹399/month, Founding ₹249/month) plans are currently waitlist-only (no charge today), with planned features launching soon. ${commissionPolicyText}`,
    },
    {
      question: 'Which areas currently have active vendors on FindMyBites?',
      answer: `Active listings today cover ${areasList}, with more neighborhoods and cities added as local vendors onboard.`,
    },
    {
      question: 'How does Plan your Event work?',
      answer:
        'Click Plan your Event to share your occasion, city, guest count, and budget — you will receive a structured budget split, menu and decor ideas, an action checklist, and matched active local vendors you can request quotes from.',
    },
  ];
}

type SortOption = 'featured' | 'rating' | 'price-asc' | 'nearest';
type RadiusOption = 5 | 15 | 35 | 100 | 0; // 0 = Any distance

const STORAGE_SAVED = 'fmb_saved_ids_v2';
const STORAGE_BOOKINGS = 'fmb_bookings_v2';
const STORAGE_CUSTOM_VENDORS = 'fmb_custom_vendors_v2';
const STORAGE_ANALYTICS = 'fmb_vendor_analytics_v2';
const STORAGE_ADMIN_LEAD_SOUND = 'fmb_admin_lead_sound_v1';

function playNewLeadChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 gentle chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.26);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore autoplay/WebAudio restrictions
  }
}

const TRUST_ITEMS = [
  { icon: Navigation, label: 'Hyderabad First', desc: 'Hyderabad & Secunderabad' },
  { icon: MessageCircle, label: 'Direct Quotes', desc: 'Matched with local bakers' },
  { icon: Globe2, label: 'Free Storefronts', desc: 'Free menu page & QR poster' },
  { icon: Crown, label: 'Paid Plans Waitlist', desc: 'Founding waitlist open' },
  { icon: Sparkles, label: 'Event Planner', desc: 'Guided budget & menu plan' },
  { icon: BadgeCheck, label: 'Vendor Mini-Sites', desc: 'Full catalog on 1 page' },
];

const VENDOR_BENEFITS = [
  {
    icon: Crown,
    title: 'Priority placement (Planned · Coming soon)',
    desc: 'Founding Business Plan waitlist members will get priority placement in search & Near Me when paid plans open.',
  },
  {
    icon: Globe2,
    title: 'Free one-page storefront & QR poster',
    desc: 'Shareable findmybites.com/v/your-brand page plus a free printable QR menu poster listing all cakes, catering & packages.',
  },
  {
    icon: MessageCircle,
    title: 'Customer quote leads',
    desc: 'Every product card lets customers send a structured quote request straight into your FindMyBites leads inbox.',
  },
  {
    icon: Sparkles,
    title: 'Event Planner matching',
    desc: 'Plan your Event matches active local storefronts directly inside custom event plans.',
  },
  {
    icon: TrendingUp,
    title: 'Hyper-local Hyderabad reach',
    desc: 'Reach celebration shoppers across active Hyderabad & Secunderabad neighborhoods as listings grow.',
  },
  {
    icon: BarChart3,
    title: 'Free forever to start',
    desc: '₹0 monthly fee on the Free plan today, with optional paid Business & Cafe plans opening soon via Founding Waitlist.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    icon: Navigation,
    title: 'Press Near Me or Plan your Event',
    description:
      'Tap Near Me to see bakers, live counters, caterers, bars, gifting & decor around your area — or use Plan your Event to build a complete celebration plan.',
    accent: 'from-amber-400 to-orange-500',
  },
  {
    icon: MessageSquareHeart,
    title: 'Browse Storefronts & Request a Quote',
    description:
      'Explore each vendor’s one-page storefront with full product catalogs and send a quote request on FindMyBites.',
    accent: 'from-rose-400 to-fuchsia-500',
  },
  {
    icon: PartyPopper,
    title: 'Celebrate & Review',
    description:
      'Get matched with the right vendor, confirm your order details, host an unforgettable celebration, and leave a verified review.',
    accent: 'from-fuchsia-500 to-purple-600',
  },
];

const HERO_META = {
  FINDMYBITES: {
    eyebrow: 'New Year Cakes · Hyderabad & Secunderabad · Local Bakers, Catering & Decor',
    headlineLead: 'Custom Cakes, New Year Cakes,',
    headlineAccent: 'Party Catering & Decor in Hyderabad',
    subtitle:
      'Order custom cakes, New Year cakes, party catering and decor from local home bakers and vendors in Hyderabad & Secunderabad. Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.',
    searchPlaceholder: 'Search New Year cakes, custom cakes, brownies, catering in Hyderabad…',
    image: HERO_FOOD_IMAGE,
    overlay: 'from-amber-950/85 via-orange-950/70 to-rose-950/45',
    chips: [
      'Bakers & Cakes',
      'Live Counters & Food Stalls',
      'Catering Services',
      'Bar, Mocktails & Beverage Carts',
      'Snack Boxes & Party Platters',
      'Gifting, Hampers & Return Favors',
      'Mithai, Chocolatiers & Dates',
    ],
  },
  PIMPMYPARTY: {
    eyebrow: 'PimpMyParty Hyderabad · Decor, Balloon, Venue, DJ, Photo Booth & Celebration Vendors',
    headlineLead: 'Every party decor, DJ &',
    headlineAccent: 'event vendor in Hyderabad',
    subtitle:
      'Find trusted wedding decor, balloon birthday themes, farmhouses, DJs, photographers, 360 photo booths, mehendi artists & event planners in Hyderabad and nearby cities on FindMyBites.',
    searchPlaceholder: 'Search party decor, balloon themes, DJs, venues in Hyderabad…',
    image: HERO_PARTY_IMAGE,
    overlay: 'from-fuchsia-950/85 via-purple-950/70 to-pink-950/45',
    chips: [
      'Wedding & Party Decor',
      'Balloon & Theme Birthday Decor',
      'DJs, Sound & Live Bands',
      'Photographers & Videographers',
      'Venues, Farmhouses & Villas',
      'Photo Booths & 360 Spinners',
    ],
  },
} as const;

const COMING_SOON_CITIES = ['Bengaluru', 'Mumbai', 'Delhi NCR'] as const;

export default function App() {
  const [ecosystem, setEcosystem] = useState<Ecosystem>('FINDMYBITES');
  const [darkMode, setDarkMode] = useState(false);
  const [pricingBillingCycle, setPricingBillingCycle] = useState<BillingCycle>('monthly');

  const [customVendors, setCustomVendors] = useState<Vendor[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_VENDORS);
      return raw ? (JSON.parse(raw) as Vendor[]) : [];
    } catch {
      return [];
    }
  });

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SAVED);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [bookings, setBookings] = useState<BookingEnquiry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BOOKINGS);
      return raw ? (JSON.parse(raw) as BookingEnquiry[]) : [];
    } catch {
      return [];
    }
  });

  const [searchQuery, setSearchQuery] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('q')?.trim() || '';
    } catch {
      return '';
    }
  });
  const [locationQuery, setLocationQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedCountry, setSelectedCountry] = useState<LaunchCountry>(
    DEFAULT_LAUNCH_LOCATION.country
  );
  const [selectedState, setSelectedState] = useState<string>(DEFAULT_LAUNCH_LOCATION.state);
  const [selectedTierFilter, setSelectedTierFilter] = useState<'all' | 'paid' | 'free'>('all');
  const [selectedQuickTag, setSelectedQuickTag] = useState<QuickFilterTag | 'All'>('All');
  const [selectedPrice, setSelectedPrice] = useState<PriceTier | 'All'>('All');
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [language, setLanguage] = useState('English');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [vendorAnalytics, setVendorAnalytics] = useState<Record<string, VendorMetrics>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_ANALYTICS);
      return raw ? (JSON.parse(raw) as Record<string, VendorMetrics>) : {};
    } catch {
      return {};
    }
  });

  // Near Me Location State — defaults to Hyderabad, Telangana
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
    label: string;
    country?: Exclude<LaunchCountry, 'All'>;
  } | null>({
    lat: DEFAULT_LAUNCH_LOCATION.lat,
    lng: DEFAULT_LAUNCH_LOCATION.lng,
    label: DEFAULT_LAUNCH_LOCATION.label,
    country: DEFAULT_LAUNCH_LOCATION.country,
  });
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<RadiusOption>(0);
  const [nearMeAllEcosystems, setNearMeAllEcosystems] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [locationBannerDismissed, setLocationBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('fmb_loc_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [activeVendor, setActiveVendor] = useState<Vendor | null>(null);
  const [bioVendor, setBioVendor] = useState<Vendor | null>(null);
  const [shareVendor, setShareVendor] = useState<Vendor | null>(null);
  const [promoStoryVendor, setPromoStoryVendor] = useState<Vendor | null>(null);
  const [recentlySharedVendorId, setRecentlySharedVendorId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'saved' | 'bookings' | null>(null);
  const [aiPlannerOpen, setAiPlannerOpen] = useState(false);
  const [eventRequestModalOpen, setEventRequestModalOpen] = useState(false);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [listModalPlan, setListModalPlan] = useState<PlanTier>('free');
  const [listModalChristmas, setListModalChristmas] = useState(false);
  const [listModalCategory, setListModalCategory] = useState<string | undefined>(undefined);
  const [openDinnerSignal, setOpenDinnerSignal] = useState(0);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [razorpayCheckoutState, setRazorpayCheckoutState] = useState<{
    vendor: Vendor;
    billingCycle: BillingCycle;
    planTier: 'business' | 'pro';
  } | null>(null);
  const [legalPolicyTab, setLegalPolicyTab] = useState<LegalPolicyTab | null>(() =>
    typeof window !== 'undefined' ? resolveLegalTabFromPath(window.location.pathname) : null
  );
  const [legalPolicySection, setLegalPolicySection] = useState<string | null>(() =>
    typeof window !== 'undefined' && window.location.hash
      ? window.location.hash.replace(/^#/, '')
      : null
  );
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('overview');
  const [adminPendingLeadCount, setAdminPendingLeadCount] = useState(0);
  const [adminLeadSoundEnabled, setAdminLeadSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_ADMIN_LEAD_SOUND) === 'true';
    } catch {
      return false;
    }
  });
  const pendingAdminDeepLinkRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('admin') === 'leads'
  );
  const prevPendingLeadCountRef = useRef<number | null>(null);
  const adminLeadSoundEnabledRef = useRef<boolean>(adminLeadSoundEnabled);
  adminLeadSoundEnabledRef.current = adminLeadSoundEnabled;
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimModalTab, setClaimModalTab] = useState<ClaimModalInitialTab>('claim');
  const [claimHintSlug, setClaimHintSlug] = useState<string | null>(null);
  const [editVendorId, setEditVendorId] = useState<string | null>(null);
  const [pricingKitOpen, setPricingKitOpen] = useState(false);
  const [growthHubOpen, setGrowthHubOpen] = useState(false);
  const [forBakersOpen, setForBakersOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    return p === '/shop' || p.startsWith('/shop/');
  });
  const [cookiesPageOpen, setCookiesPageOpen] = useState(false);
  const [snackBoxesPageOpen, setSnackBoxesPageOpen] = useState(false);
  const [shopCategorySlug, setShopCategorySlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const segs = window.location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (segs.length === 3 && segs[0].toLowerCase() === 'shop' && segs[1].toLowerCase() === 'category') {
      try {
        return decodeURIComponent(segs[2]).toLowerCase();
      } catch {
        return segs[2].toLowerCase();
      }
    }
    return null;
  });
  const [shopProductTarget, setShopProductTarget] = useState<{
    vendorSlug: string;
    productSlug: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const segs = window.location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (segs.length === 4 && segs[0].toLowerCase() === 'shop' && segs[1].toLowerCase() === 'p') {
      try {
        return {
          vendorSlug: decodeURIComponent(segs[2]).toLowerCase(),
          productSlug: decodeURIComponent(segs[3]).toLowerCase(),
        };
      } catch {
        return {
          vendorSlug: segs[2].toLowerCase(),
          productSlug: segs[3].toLowerCase(),
        };
      }
    }
    return null;
  });
  const [boxAndBiteOpen, setBoxAndBiteOpen] = useState(false);
  const [boxAndBiteSection, setBoxAndBiteSection] = useState<'top' | 'builder' | 'quote'>('top');
  const [loyaltyModuleEnabled, setLoyaltyModuleEnabled] = useState(false);
  const [stampCardsMasterEnabled, setStampCardsMasterEnabled] = useState(false);
  const [stampJoinSlug, setStampJoinSlug] = useState<string | null>(null);
  const [stampCardToken, setStampCardToken] = useState<string | null>(null);
  const [bakerRespondToken, setBakerRespondToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = window.location.pathname.replace(/\/+$/, '');
    if (p.startsWith('/lead-respond/')) {
      return decodeURIComponent(p.slice('/lead-respond/'.length)).trim() || 'invalid';
    }
    return null;
  });
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [outletSlug, setOutletSlug] = useState<string | null>(null);
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const [orderTrackerOpen, setOrderTrackerOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    return p === '/track' || Boolean(params.get('track')?.trim());
  });
  const [orderTrackerInitialRef, setOrderTrackerInitialRef] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('track') || params.get('ref') || '').trim().toUpperCase();
  });
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletOutletSlug, setWalletOutletSlug] = useState<string | null>(null);
  const [loyaltyOutlets, setLoyaltyOutlets] = useState<Record<string, OutletLoyaltyConfig>>({});
  const [loyaltyFeaturedIds, setLoyaltyFeaturedIds] = useState<string[]>([]);
  const [loyaltyPlans, setLoyaltyPlans] = useState<YearlyPlanDefinition[]>(DEFAULT_YEARLY_PLANS);
  const [loyaltyAddons, setLoyaltyAddons] = useState<GrowthAddonDefinition[]>(DEFAULT_GROWTH_ADDONS);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareFriendToastOpen, setShareFriendToastOpen] = useState(false);
  const [showDemoVendors, setShowDemoVendors] = useState(false);
  const [publicReviews, setPublicReviews] = useState<PublicHomepageReview[]>([]);
  const [isFooterInView, setIsFooterInView] = useState(false);
  const footerRef = useRef<HTMLElement | null>(null);

  // Firebase Auth & Live Cloud Firestore State
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudVendors, setCloudVendors] = useState<Vendor[]>([]);
  const [cloudVendorsLoaded, setCloudVendorsLoaded] = useState(false);
  const [notFoundPath, setNotFoundPath] = useState<string | null>(null);
  const [swUpdateVisible, setSwUpdateVisible] = useState(false);
  const [myCloudVendors, setMyCloudVendors] = useState<Vendor[]>([]);
  const [cloudBookings, setCloudBookings] = useState<BookingEnquiry[]>([]);
  const [vendorLeads, setVendorLeads] = useState<BookingEnquiry[]>([]);
  const [myEventRequests, setMyEventRequests] = useState<EventRequest[]>([]);
  const [openEventRequests, setOpenEventRequests] = useState<EventRequest[]>([]);
  const [adminTransfers, setAdminTransfers] = useState<AdminTransferRecord[]>([]);
  const [adminStoreClaims, setAdminStoreClaims] = useState<StoreClaim[]>([]);
  const [adminAllVendors, setAdminAllVendors] = useState<Vendor[]>([]);
  const [adminAllBookings, setAdminAllBookings] = useState<BookingEnquiry[]>([]);
  const [adminAllReviews, setAdminAllReviews] = useState<AdminReviewRecord[]>([]);
  const [adminAllEventRequests, setAdminAllEventRequests] = useState<EventRequest[]>([]);
  const [adminAllMetrics, setAdminAllMetrics] = useState<CloudVendorMetric[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const commissionPolicyText = getCommissionPolicyText(siteSettings);
  const [cloudChristmasDishes, setCloudChristmasDishes] = useState<CustomMenuDish[]>([]);
  const [cloudBoxBiteCatalog, setCloudBoxBiteCatalog] = useState<BoxBiteCloudCatalog>({
    products: [],
    builderItems: [],
  });
  const [seoDirectoryRoute, setSeoDirectoryRoute] = useState<ResolvedSeoDirectoryRoute | null>(
    null
  );
  const [leadQuoteTarget, setLeadQuoteTarget] = useState<{
    vendor: Vendor;
    initialItem?: string;
    initialProductId?: string;
  } | null>(null);
  const [dashboardInitialTab, setDashboardInitialTab] = useState<
    'storefronts' | 'stamp-card' | 'loyalty' | 'growth' | 'board' | 'leads' | null
  >(null);
  const [vendorNewLeadCount, setVendorNewLeadCount] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPlatformFeatures(), fetchStampCardsFeatureFlag()]).then(
      ([features, stampsOn]) => {
        if (!active) return;
        setLoyaltyModuleEnabled(features.loyaltyModuleEnabled);
        setStampCardsMasterEnabled(stampsOn);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loyaltyModuleEnabled) return;
    let active = true;
    fetchLoyaltyPublicSummary()
      .then((res) => {
        if (!active || !res) return;
        if (res.outlets) setLoyaltyOutlets(res.outlets);
        if (Array.isArray(res.featuredVendorIds)) setLoyaltyFeaturedIds(res.featuredVendorIds);
        if (Array.isArray(res.plans) && res.plans.length > 0) setLoyaltyPlans(res.plans);
        if (Array.isArray(res.addons) && res.addons.length > 0) setLoyaltyAddons(res.addons);
      })
      .catch(() => {
        // Fallback defaults remain active when offline or local preview
      });
    return () => {
      active = false;
    };
  }, [loyaltyModuleEnabled]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Keep Header badge updated with real new-lead count for signed-in vendors
  useEffect(() => {
    if (!authUser) {
      setVendorNewLeadCount(0);
      return;
    }
    let active = true;
    fetchVendorPlatformLeads(authUser)
      .then((res) => {
        if (active) setVendorNewLeadCount(res.newCount);
      })
      .catch(() => {
        // Non-fatal if offline
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  useEffect(() => {
    let unsubVendors: (() => void) | undefined;
    let unsubSettings: (() => void) | undefined;
    let unsubChristmasDishes: (() => void) | undefined;
    let unsubBoxBite: (() => void) | undefined;
    try {
      unsubVendors = subscribeActiveVendors((list) => {
        setCloudVendors(list);
        setCloudVendorsLoaded(true);
      });
      unsubSettings = subscribeSiteSettings((cfg) => {
        setSiteSettings(cfg);
      });
      unsubChristmasDishes = subscribeChristmasDishes((list) => {
        setCloudChristmasDishes(list);
      });
      unsubBoxBite = subscribeBoxBiteCatalog((catalog) => {
        setCloudBoxBiteCatalog(catalog);
      });
    } catch {
      setCloudVendorsLoaded(true);
    }
    return () => {
      unsubVendors?.();
      unsubSettings?.();
      unsubChristmasDishes?.();
      unsubBoxBite?.();
    };
  }, []);

  const activeChristmasDishes = useMemo(
    () => mergeChristmasDishes(cloudChristmasDishes).activeDishes,
    [cloudChristmasDishes]
  );

  useEffect(() => {
    if (!authReady || !authUser) {
      setMyCloudVendors([]);
      setCloudBookings([]);
      setVendorLeads([]);
      setMyEventRequests([]);
      setOpenEventRequests([]);
      return;
    }

    let active = true;
    void ensureUserProfile(authUser, savedIds)
      .then((cloudSaved) => {
        if (active && cloudSaved.length > 0) {
          setSavedIds(cloudSaved);
        }
      })
      .catch(() => {
        // non-blocking profile sync fallback
      });

    const unsubBookings = subscribeMyBookings(authUser.uid, setCloudBookings);
    const unsubMyRequests = subscribeMyEventRequests(authUser.uid, setMyEventRequests);

    return () => {
      active = false;
      unsubBookings();
      unsubMyRequests();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authUser]);

  const [isAdminUser, setIsAdminUser] = useState(false);
  const [adminCheckDone, setAdminCheckDone] = useState(false);

  // Verify admin capability on the server via Firebase ID token (no admin email in client bundle)
  useEffect(() => {
    let active = true;
    if (!authReady) return;
    if (!authUser) {
      setIsAdminUser(false);
      setAdminCheckDone(true);
      return;
    }
    setAdminCheckDone(false);
    void fetchAuthMe(authUser)
      .then((status) => {
        if (active) {
          setIsAdminUser(Boolean(status.isAdmin));
          setAdminCheckDone(true);
        }
      })
      .catch(() => {
        if (active) {
          setIsAdminUser(false);
          setAdminCheckDone(true);
        }
      });
    return () => {
      active = false;
    };
  }, [authReady, authUser]);

  // Persist optional admin lead sound toggle (default OFF)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ADMIN_LEAD_SOUND, String(adminLeadSoundEnabled));
    } catch {
      // ignore storage errors
    }
  }, [adminLeadSoundEnabled]);

  // Deep link /?admin=leads opens Admin > Leads directly (for phone home-screen bookmark)
  useEffect(() => {
    if (!pendingAdminDeepLinkRef.current || !authReady) return;
    if (!authUser) {
      setClaimHintSlug(null);
      setClaimModalTab('login');
      setClaimModalOpen(true);
      setNotice('Sign in with your admin account to open Admin > Leads.');
      return;
    }
    if (!adminCheckDone) return;
    pendingAdminDeepLinkRef.current = false;
    if (isAdminUser) {
      setAdminInitialTab('leads');
      setAdminPanelOpen(true);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('admin');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch {
        // ignore history errors
      }
    } else {
      setNotice('Admin access is required to view Admin > Leads.');
    }
  }, [authReady, authUser, adminCheckDone, isAdminUser]);

  // Poll pending admin leads every 45 seconds while signed in as admin (zero paid services)
  useEffect(() => {
    if (!authReady || !authUser || !isAdminUser) {
      setAdminPendingLeadCount(0);
      prevPendingLeadCountRef.current = null;
      return;
    }
    let active = true;
    const poll = () => {
      fetchAdminPendingLeadCount(authUser)
        .then((res) => {
          if (!active) return;
          const next = res.pendingCount;
          if (
            prevPendingLeadCountRef.current !== null &&
            next > prevPendingLeadCountRef.current &&
            adminLeadSoundEnabledRef.current
          ) {
            playNewLeadChime();
          }
          prevPendingLeadCountRef.current = next;
          setAdminPendingLeadCount(next);
        })
        .catch(() => {
          // Non-fatal if temporarily offline
        });
    };
    poll();
    const timer = window.setInterval(poll, 45000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authReady, authUser, isAdminUser, adminPanelOpen]);

  // Reflect pending lead count in the browser tab title while admin panel is open or leads wait
  useEffect(() => {
    if (!isAdminUser || (!adminPanelOpen && adminPendingLeadCount <= 0)) return;
    const prevTitle = document.title;
    document.title =
      adminPendingLeadCount > 0
        ? `(${adminPendingLeadCount}) FindMyBites Admin`
        : 'FindMyBites Admin';
    return () => {
      document.title = prevTitle;
    };
  }, [isAdminUser, adminPanelOpen, adminPendingLeadCount]);

  // Attach owner-scoped vendor & lead listeners only when needed (avoids duplicating active vendor reads)
  useEffect(() => {
    if (!authReady || !authUser) {
      setMyCloudVendors([]);
      setVendorLeads([]);
      setOpenEventRequests([]);
      return;
    }

    const unsubs: Array<() => void> = [];
    if (!isAdminUser || (dashboardOpen && !adminPanelOpen)) {
      unsubs.push(subscribeMyVendors(authUser.uid, setMyCloudVendors));
    }
    if (dashboardOpen) {
      unsubs.push(subscribeVendorLeads(authUser.uid, setVendorLeads));
      unsubs.push(subscribeOpenEventRequests(setOpenEventRequests));
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, authUser, isAdminUser, dashboardOpen, adminPanelOpen]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ecosystem', ecosystem);
    setHeroImgFailed(false);
  }, [ecosystem]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED, JSON.stringify(savedIds));
    } catch {
      // ignore storage quota errors
    }
  }, [savedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BOOKINGS, JSON.stringify(bookings));
    } catch {
      // ignore storage quota errors
    }
  }, [bookings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_VENDORS, JSON.stringify(customVendors));
    } catch {
      // ignore storage quota errors
    }
  }, [customVendors]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ANALYTICS, JSON.stringify(vendorAnalytics));
    } catch {
      // ignore storage quota errors
    }
  }, [vendorAnalytics]);

  useEffect(() => {
    if (!activeVendor) return;
    const id = activeVendor.id;
    setVendorAnalytics((prev) => {
      const current = prev[id] ?? { views: 0, whatsappClicks: 0 };
      return {
        ...prev,
        [id]: { ...current, views: current.views + 1 },
      };
    });
    void incrementVendorMetricInCloud(id, 'views');
    trackEvent('storefront_view', { vendor_slug: activeVendor.slug, city: activeVendor.city });
  }, [activeVendor]);

  const trackWhatsAppClick = (vendorId: string) => {
    setVendorAnalytics((prev) => {
      const current = prev[vendorId] ?? { views: 0, whatsappClicks: 0 };
      return {
        ...prev,
        [vendorId]: { ...current, whatsappClicks: current.whatsappClicks + 1 },
      };
    });
    void incrementVendorMetricInCloud(vendorId, 'whatsappClicks');
    trackEvent('whatsapp_click', { vendor_id: vendorId });
    setShareFriendToastOpen(true);
  };

  const trackShare = (vendorId: string) => {
    void incrementVendorMetricInCloud(vendorId, 'shares');
  };

  const handleSharedFeedback = (vendor: Vendor, message: string) => {
    setNotice(message);
    setRecentlySharedVendorId(vendor.id);
    window.setTimeout(() => {
      setRecentlySharedVendorId((prev) => (prev === vendor.id ? null : prev));
    }, 2600);
  };

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!shareFriendToastOpen) return;
    const t = window.setTimeout(() => setShareFriendToastOpen(false), 10000);
    return () => window.clearTimeout(t);
  }, [shareFriendToastOpen]);

  const allowDemoVendors = isAdminUser && showDemoVendors;

  useEffect(() => {
    let active = true;
    const demoIds = new Set(INITIAL_VENDORS.map((v) => v.id));
    const demoSlugs = new Set(INITIAL_VENDORS.map((v) => v.slug));
    void fetchRecentPublicReviews().then((list) => {
      if (!active) return;
      const realOnly = list.filter(
        (r) => !demoIds.has(r.vendorId) && !demoSlugs.has(r.vendorSlug)
      );
      setPublicReviews(realOnly);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIsFooterInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const allVendors = useMemo(() => {
    const seen = new Set<string>();
    const merged: Vendor[] = [];
    const sources = allowDemoVendors
      ? [...cloudVendors, ...customVendors, ...INITIAL_VENDORS]
      : [...cloudVendors, ...customVendors];
    for (const v of sources) {
      if (!allowDemoVendors && v.isDemo === true) continue;
      if (!seen.has(v.id)) {
        seen.add(v.id);
        merged.push(v);
      }
    }
    return merged;
  }, [cloudVendors, customVendors, allowDemoVendors]);

  const activeNonDemoVendors = useMemo(
    () =>
      allVendors
        .filter(
          (v) =>
            !v.isDemo &&
            v.status !== 'paused' &&
            v.status !== 'pending_review' &&
            !isJunkOrTestVendor(v)
        )
        .map((v) => {
          const cleanArea = normalizeLocationDisplay(v.area || '') || normalizeLocationDisplay(v.city || '') || v.area;
          const cleanCity = normalizeLocationDisplay(v.city || '') || v.city;
          const cleanState = normalizeLocationDisplay(v.state || '') || v.state;
          const publicProducts = filterPublicVendorProducts(v.products);
          return {
            ...v,
            area: cleanArea,
            city: cleanCity,
            state: cleanState,
            christmasOffer: v.christmasSpecial === true ? v.christmasOffer : undefined,
            products: publicProducts,
            startingPriceUsd: computeVendorStartingPriceUsd({ products: publicProducts }),
          };
        }),
    [allVendors]
  );

  const seoFaqs = useMemo(
    () => buildSeoFaqs(commissionPolicyText, activeNonDemoVendors),
    [commissionPolicyText, activeNonDemoVendors]
  );
  const homepageFaqs = useMemo(
    () => buildHomepageFaqs(siteSettings, activeNonDemoVendors),
    [siteSettings, activeNonDemoVendors]
  );

  const resolvedActiveVendor = useMemo(() => {
    if (!activeVendor) return null;
    const match = allVendors.find((v) => v.id === activeVendor.id) ?? activeVendor;
    if (!allowDemoVendors && match.isDemo === true) return null;
    return match;
  }, [activeVendor, allVendors, allowDemoVendors]);

  const resolvedBioVendor = useMemo(() => {
    if (!bioVendor) return null;
    const match = allVendors.find((v) => v.id === bioVendor.id) ?? bioVendor;
    if (!allowDemoVendors && match.isDemo === true) return null;
    return match;
  }, [bioVendor, allVendors, allowDemoVendors]);

  useEffect(() => {
    if (!authReady || !isAdminUser) {
      setAdminTransfers([]);
      setAdminStoreClaims([]);
      setAdminAllVendors([]);
      setAdminAllBookings([]);
      setAdminAllReviews([]);
      setAdminAllEventRequests([]);
      setAdminAllMetrics([]);
      return;
    }

    const unsubs: Array<() => void> = [];
    if (adminPanelOpen || dashboardOpen) {
      unsubs.push(subscribeAllVendorsForAdmin(setAdminAllVendors));
    }
    if (adminPanelOpen) {
      unsubs.push(
        subscribeAdminTransfers(setAdminTransfers),
        subscribeAdminStoreClaims(setAdminStoreClaims),
        subscribeAllBookingsForAdmin(setAdminAllBookings),
        subscribeAllReviewsForAdmin(setAdminAllReviews),
        subscribeAllEventRequestsForAdmin(setAdminAllEventRequests),
        subscribeAllVendorMetricsForAdmin(setAdminAllMetrics)
      );
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, isAdminUser, adminPanelOpen, dashboardOpen]);

  const effectiveAdminVendors = useMemo(
    () => (adminAllVendors.length > 0 ? adminAllVendors : cloudVendors),
    [adminAllVendors, cloudVendors]
  );

  const pendingApprovalCount = useMemo(
    () => effectiveAdminVendors.filter((v) => v.status === 'pending_review').length,
    [effectiveAdminVendors]
  );

  const openStoreReportsCount = useMemo(
    () =>
      adminAllEventRequests.filter(
        (r) => r.occasion === 'Store Report' && r.status === 'open'
      ).length,
    [adminAllEventRequests]
  );

  const pendingTransferCount = useMemo(() => {
    const claimedIds = new Set(
      adminStoreClaims.filter((c) => c.status === 'claimed').map((c) => c.id)
    );
    return adminTransfers.filter((t) => t.status === 'pending' && !claimedIds.has(t.claimId))
      .length;
  }, [adminTransfers, adminStoreClaims]);

  const dashboardVendors = useMemo(() => {
    if (!isAdminUser) return myCloudVendors;
    const seen = new Set<string>();
    const combined: Vendor[] = [];
    for (const v of [...myCloudVendors, ...effectiveAdminVendors]) {
      if (!seen.has(v.id)) {
        seen.add(v.id);
        combined.push(v);
      }
    }
    return combined;
  }, [isAdminUser, myCloudVendors, effectiveAdminVendors]);

  const dashboardVendorIds = useMemo(
    () => new Set(dashboardVendors.map((v) => v.id)),
    [dashboardVendors]
  );

  const canEditVendor = (vendor: Vendor): boolean =>
    Boolean(authUser && dashboardVendorIds.has(vendor.id));

  const handleEditStorefront = (vendor: Vendor) => {
    setActiveVendor(null);
    setBioVendor(null);
    setEditVendorId(vendor.id);
    setDashboardOpen(true);
  };

  const handleOpenBioLink = (vendor: Vendor) => {
    setActiveVendor(null);
    setBioVendor(vendor);
  };

  const handleOpenStorefrontFromBio = (vendor: Vendor) => {
    setBioVendor(null);
    setActiveVendor(vendor);
  };

  const effectiveBookings = authUser ? cloudBookings : bookings;
  const ecoKey: 'food' | 'party' = ecosystem === 'FINDMYBITES' ? 'food' : 'party';

  const applySeoDirectoryRoute = (resolved: ResolvedSeoDirectoryRoute) => {
    setSeoDirectoryRoute(resolved);
    setActiveVendor(null);
    setBioVendor(null);
    setClaimModalOpen(false);
    if (resolved.categoryEntry) {
      setEcosystem(resolved.categoryEntry.marketplace === 'party' ? 'PIMPMYPARTY' : 'FINDMYBITES');
      setSelectedCategory(resolved.categoryEntry.category);
      setNearMeAllEcosystems(false);
      setSelectedQuickTag(resolved.categoryEntry.quickTag ?? 'All');
      setSearchQuery(resolved.categoryEntry.searchKeyword ?? '');
    } else {
      setSelectedCategory('All');
      setSelectedQuickTag('All');
      setSearchQuery('');
      setNearMeAllEcosystems(true);
    }
    if (resolved.cityEntry) {
      setSelectedCountry(resolved.cityEntry.country);
      setCurrency(COUNTRY_DEFAULT_CURRENCY[resolved.cityEntry.country]);
      setSelectedState(resolved.cityEntry.state);
      const localityCoords =
        resolved.localitySlug && HYDERABAD_LOCALITY_COORDS[resolved.localitySlug]
          ? HYDERABAD_LOCALITY_COORDS[resolved.localitySlug]
          : null;
      setUserCoords({
        lat: localityCoords ? localityCoords.lat : resolved.cityEntry.lat,
        lng: localityCoords ? localityCoords.lng : resolved.cityEntry.lng,
        label: resolved.localityName
          ? `${resolved.localityName}, ${resolved.cityEntry.city}`
          : `${resolved.cityEntry.city}, ${resolved.cityEntry.state}`,
        country: resolved.cityEntry.country,
      });
      setNearMeRadiusKm(0);
      setSortBy('nearest');
    } else {
      setSelectedState('All');
      setUserCoords(null);
    }
    setLocationQuery('');
  };

  const handleNavigateSeoPath = (path: string) => {
    const clean = path.replace(/\/+$/, '').toLowerCase();
    if (clean === '/shop') {
      setForBakersOpen(false);
      setCookiesPageOpen(false);
      setSnackBoxesPageOpen(false);
      openShop();
      return;
    }
    if (clean === '/cookies' || clean === '/cookie-box') {
      setForBakersOpen(false);
      setShopOpen(false);
      setSnackBoxesPageOpen(false);
      openCookiesPage();
      return;
    }
    if (clean === '/snack-boxes' || clean === '/snack-box') {
      setForBakersOpen(false);
      setShopOpen(false);
      setCookiesPageOpen(false);
      openSnackBoxesPage();
      return;
    }
    if (clean === '/box-and-bite') {
      setForBakersOpen(false);
      setShopOpen(false);
      setCookiesPageOpen(false);
      setSnackBoxesPageOpen(false);
      openBoxAndBite('top');
      return;
    }
    if (clean === '/for-bakers') {
      setShopOpen(false);
      setCookiesPageOpen(false);
      setSnackBoxesPageOpen(false);
      openForBakers();
      return;
    }
    const resolved = resolveSeoDirectoryRoute(path, commissionPolicyText);
    if (!resolved) return;
    setForBakersOpen(false);
    setShopOpen(false);
    applySeoDirectoryRoute(resolved);
    try {
      window.history.pushState({ seoPath: resolved.canonicalPath }, '', resolved.canonicalPath);
    } catch {
      // ignore sandbox history restrictions
    }
    window.setTimeout(() => {
      document.getElementById('seo-directory-top')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleClearSeoRoute = () => {
    setSeoDirectoryRoute(null);
    resetFilters();
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // ignore
    }
  };

  // Track cloud view when Bio Link opens
  useEffect(() => {
    if (!bioVendor) return;
    void incrementVendorMetricInCloud(bioVendor.id, 'views');
  }, [bioVendor]);

  // Hydrate /v/<slug>, /fmb/<handle>, /@<handle>, /claim/<slug>, and Programmatic City × Category SEO URLs
  useEffect(() => {
    const findVendorBySlugOrAlias = (raw: string) => {
      const target = raw.trim().toLowerCase();
      if (!target) return undefined;
      return (
        allVendors.find(
          (v) =>
            v.slug.toLowerCase() === target ||
            getVendorBioHandle(v).toLowerCase() === target ||
            v.id.toLowerCase() === target
        ) ??
        allVendors.find(
          (v) =>
            slugifySeo(v.name) === target ||
            v.slug.toLowerCase().startsWith(`${target}-`)
        )
      );
    };

    const syncRouteFromUrl = (fromPopState: boolean) => {
      let pathname = window.location.pathname;
      const canonicalRedirect = getCanonicalLocationRedirectPath(pathname);
      if (canonicalRedirect) {
        pathname = canonicalRedirect;
        try {
          window.history.replaceState(
            window.history.state,
            '',
            `${canonicalRedirect}${window.location.search}${window.location.hash}`
          );
        } catch {
          // ignore sandbox history restrictions
        }
      }
      const cleanPath = pathname.replace(/\/+$/, '') || '/';
      const trackParam = new URLSearchParams(window.location.search).get('track')?.trim() || '';
      if (cleanPath === '/track' || trackParam) {
        const refParam =
          trackParam || new URLSearchParams(window.location.search).get('ref')?.trim() || '';
        setNotFoundPath(null);
        setOrderTrackerInitialRef(refParam.toUpperCase());
        setOrderTrackerOpen(true);
      }
      if (cleanPath === '/track') {
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
      } else if (cleanPath === '/discover') {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOpen(false);
        setDiscoverOpen(true);
      } else if (cleanPath === '/how-it-works') {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setWalletOpen(false);
        setHowItWorksOpen(true);
      } else if (cleanPath === '/wallet') {
        const outletParam = new URLSearchParams(window.location.search).get('outlet');
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOutletSlug(outletParam ? outletParam.trim() : null);
        setWalletOpen(true);
      } else if (cleanPath === '/b' || cleanPath.startsWith('/b/')) {
        const slugPart = decodeURIComponent(cleanPath.slice(3)).replace(/\/$/, '').toLowerCase();
        if (!loyaltyModuleEnabled) {
          setNotFoundPath(null);
          setActiveVendor(null);
          setBioVendor(null);
          setSeoDirectoryRoute(null);
          setPricingKitOpen(false);
          setGrowthHubOpen(false);
          setBoxAndBiteOpen(false);
          setForBakersOpen(false);
          setShopOpen(false);
          setDiscoverOpen(false);
          setHowItWorksOpen(false);
          setWalletOpen(false);
          setOutletSlug(slugPart || 'coming-soon');
        } else {
          const matched = findVendorBySlugOrAlias(slugPart);
          if (matched && !matched.isDemo && matched.status !== 'paused' && matched.status !== 'pending_review') {
            setNotFoundPath(null);
            setActiveVendor(null);
            setBioVendor(null);
            setSeoDirectoryRoute(null);
            setPricingKitOpen(false);
            setGrowthHubOpen(false);
            setBoxAndBiteOpen(false);
            setForBakersOpen(false);
            setShopOpen(false);
            setDiscoverOpen(false);
            setHowItWorksOpen(false);
            setWalletOpen(false);
            setOutletSlug(matched.slug);
          } else if (cloudVendorsLoaded) {
            setOutletSlug(null);
            setNotFoundPath(cleanPath);
          } else if (slugPart) {
            setOutletSlug(slugPart);
          }
        }
      } else if (cleanPath.startsWith('/s/')) {
        const slugPart = decodeURIComponent(cleanPath.slice(3)).replace(/\/+$/, '').trim();
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOpen(false);
        setStampCardToken(null);
        setStampJoinSlug(slugPart || 'coming-soon');
      } else if (cleanPath.startsWith('/lead-respond/')) {
        const tokenPart = decodeURIComponent(cleanPath.slice('/lead-respond/'.length))
          .replace(/\/+$/, '')
          .trim();
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOpen(false);
        setStampJoinSlug(null);
        setStampCardToken(null);
        setBakerRespondToken(tokenPart || 'invalid');
      } else if (cleanPath.startsWith('/c/')) {
        const tokenPart = decodeURIComponent(cleanPath.slice(3)).replace(/\/+$/, '').trim();
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOpen(false);
        setStampJoinSlug(null);
        setBakerRespondToken(null);
        setStampCardToken(tokenPart || 'invalid');
      } else if (cleanPath === '/shop' || cleanPath.startsWith('/shop/')) {
        setStampJoinSlug(null);
        setStampCardToken(null);
        setBakerRespondToken(null);
        setDiscoverOpen(false);
        setOutletSlug(null);
        setHowItWorksOpen(false);
        setWalletOpen(false);
        const shopSegs = cleanPath.split('/').filter(Boolean);
        // /shop/p/:vendorSlug/:productSlug
        if (shopSegs.length === 4 && shopSegs[1].toLowerCase() === 'p') {
          const vSlug = decodeURIComponent(shopSegs[2]).toLowerCase();
          const pSlug = decodeURIComponent(shopSegs[3]).toLowerCase();
          const matchedVendor = findVendorBySlugOrAlias(vSlug);
          if (matchedVendor) {
            const matchedProduct = findShopProductBySlug(matchedVendor.products || [], pSlug);
            const prodElig = matchedProduct
              ? getProductShopEligibility(matchedVendor, matchedProduct)
              : null;
            const isOutOfStockOnly = Boolean(
              matchedProduct &&
                matchedProduct.inStock === false &&
                prodElig &&
                prodElig.reasons.length === 1 &&
                prodElig.reasons[0] === 'Sold out'
            );
            if (!matchedProduct || (!isProductShownInShop(matchedVendor, matchedProduct) && !isOutOfStockOnly)) {
              // Hidden or ineligible Shop item -> redirect cleanly to vendor storefront with a short notice
              setNotFoundPath(null);
              setShopOpen(false);
              setShopCategorySlug(null);
              setShopProductTarget(null);
              setBioVendor(null);
              setSeoDirectoryRoute(null);
              setForBakersOpen(false);
              setActiveVendor(matchedVendor);
              setNotice(
                `Showing ${matchedVendor.name}'s store page — that item is not listed in the Shop.`
              );
              try {
                window.history.replaceState(
                  { vendorSlug: matchedVendor.slug },
                  '',
                  `/v/${matchedVendor.slug}`
                );
              } catch {
                // ignore sandbox history restrictions
              }
              return;
            }
            const cleanSlug = buildShopProductSlug(matchedProduct, matchedVendor.products);
            if (cleanSlug.toLowerCase() !== pSlug) {
              try {
                window.history.replaceState(
                  { shopProduct: cleanSlug },
                  '',
                  `/shop/p/${encodeURIComponent(matchedVendor.slug)}/${encodeURIComponent(cleanSlug)}`
                );
              } catch {
                // ignore sandbox history restrictions
              }
            }
            setNotFoundPath(null);
            setShopCategorySlug(null);
            setShopProductTarget({ vendorSlug: matchedVendor.slug, productSlug: cleanSlug });
          } else if (cloudVendorsLoaded) {
            setShopOpen(false);
            setShopCategorySlug(null);
            setShopProductTarget(null);
            setActiveVendor(null);
            setBioVendor(null);
            setNotFoundPath(cleanPath);
            return;
          } else {
            setShopCategorySlug(null);
            setShopProductTarget({ vendorSlug: vSlug, productSlug: pSlug });
          }
        } else if (shopSegs.length === 3 && shopSegs[1].toLowerCase() === 'category') {
          setNotFoundPath(null);
          setShopCategorySlug(decodeURIComponent(shopSegs[2]).toLowerCase());
          setShopProductTarget(null);
        } else if (shopSegs.length === 1) {
          setNotFoundPath(null);
          setShopCategorySlug(null);
          setShopProductTarget(null);
        } else {
          setShopOpen(false);
          setShopCategorySlug(null);
          setShopProductTarget(null);
          setNotFoundPath(cleanPath);
          return;
        }
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setCookiesPageOpen(false);
        setSnackBoxesPageOpen(false);
        setShopOpen(true);
      } else if (
        cleanPath === '/cookies' ||
        cleanPath === '/cookie-box'
      ) {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setSnackBoxesPageOpen(false);
        setCookiesPageOpen(true);
      } else if (
        cleanPath === '/snack-boxes' ||
        cleanPath === '/snack-box'
      ) {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setForBakersOpen(false);
        setShopOpen(false);
        setCookiesPageOpen(false);
        setSnackBoxesPageOpen(true);
      } else if (pathname === '/for-bakers' || pathname === '/for-bakers/') {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setBoxAndBiteOpen(false);
        setShopOpen(false);
        setCookiesPageOpen(false);
        setSnackBoxesPageOpen(false);
        setForBakersOpen(true);
      } else if (
        pathname === '/box-and-bite' ||
        pathname.startsWith('/box-and-bite/') ||
        pathname === '/corporate-gifting' ||
        pathname.startsWith('/corporate-gifting/')
      ) {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setPricingKitOpen(false);
        setGrowthHubOpen(false);
        setForBakersOpen(false);
        setBoxAndBiteSection(pathname.includes('builder') ? 'builder' : pathname.includes('quote') ? 'quote' : 'top');
        setBoxAndBiteOpen(true);
      } else if (
        pathname === '/growth-tips' ||
        pathname === '/vendor-guide' ||
        pathname === '/vendor-tips' ||
        pathname.startsWith('/growth-tips/') ||
        pathname.startsWith('/vendor-guide/')
      ) {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setBoxAndBiteOpen(false);
        setPricingKitOpen(false);
        setForBakersOpen(false);
        setGrowthHubOpen(true);
      } else if (
        pathname === '/pricing-kit' ||
        pathname === '/cake-pricing-kit' ||
        pathname.startsWith('/pricing-kit/')
      ) {
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setBoxAndBiteOpen(false);
        setGrowthHubOpen(false);
        setForBakersOpen(false);
        setPricingKitOpen(true);
      } else if (pathname === '/claim' || pathname.startsWith('/claim/')) {
        const slugPart = pathname.startsWith('/claim/')
          ? decodeURIComponent(pathname.slice(7)).replace(/\/$/, '').toLowerCase()
          : '';
        setNotFoundPath(null);
        setActiveVendor(null);
        setBioVendor(null);
        setSeoDirectoryRoute(null);
        setForBakersOpen(false);
        setClaimHintSlug(slugPart || null);
        setClaimModalTab('claim');
        setClaimModalOpen(true);
      } else if (pathname.startsWith('/fmb/')) {
        const handle = decodeURIComponent(pathname.slice(5)).replace(/\/$/, '').toLowerCase();
        const matched = findVendorBySlugOrAlias(handle);
        if (matched) {
          setNotFoundPath(null);
          setForBakersOpen(false);
          setActiveVendor(null);
          setBioVendor((prev) => (prev?.id === matched.id ? prev : matched));
        } else if (cloudVendorsLoaded) {
          setBioVendor(null);
          setActiveVendor(null);
          setNotFoundPath(cleanPath);
        }
      } else if (pathname.startsWith('/@')) {
        const handle = decodeURIComponent(pathname.slice(2)).replace(/\/$/, '').toLowerCase();
        const matched = findVendorBySlugOrAlias(handle);
        if (matched) {
          setNotFoundPath(null);
          setForBakersOpen(false);
          setActiveVendor(null);
          setBioVendor((prev) => (prev?.id === matched.id ? prev : matched));
        } else if (cloudVendorsLoaded) {
          setBioVendor(null);
          setActiveVendor(null);
          setNotFoundPath(cleanPath);
        }
      } else if (pathname.startsWith('/v/')) {
        const slug = decodeURIComponent(pathname.slice(3)).replace(/\/$/, '').toLowerCase();
        const matched = findVendorBySlugOrAlias(slug);
        if (matched) {
          setNotFoundPath(null);
          setForBakersOpen(false);
          setBioVendor(null);
          setActiveVendor((prev) => (prev?.id === matched.id ? prev : matched));
        } else if (cloudVendorsLoaded) {
          setActiveVendor(null);
          setBioVendor(null);
          setNotFoundPath(cleanPath);
        }
      } else {
        const legalMatched = resolveLegalTabFromPath(pathname);
        const seoResolved = resolveSeoDirectoryRoute(pathname, commissionPolicyText);
        if (seoResolved) {
          setNotFoundPath(null);
          setForBakersOpen(false);
          applySeoDirectoryRoute(seoResolved);
        } else if (cleanPath === '/' || legalMatched) {
          setNotFoundPath(null);
          if (fromPopState) {
            setActiveVendor(null);
            setBioVendor(null);
            setClaimModalOpen(false);
            setPricingKitOpen(false);
            setGrowthHubOpen(false);
            setForBakersOpen(false);
            setShopOpen(false);
            setCookiesPageOpen(false);
            setSnackBoxesPageOpen(false);
            setBoxAndBiteOpen(false);
            setDiscoverOpen(false);
            setOutletSlug(null);
            setHowItWorksOpen(false);
            setWalletOpen(false);
            setStampJoinSlug(null);
            setStampCardToken(null);
            setSeoDirectoryRoute(null);
          }
        } else {
          setActiveVendor(null);
          setBioVendor(null);
          setClaimModalOpen(false);
          setPricingKitOpen(false);
          setGrowthHubOpen(false);
          setForBakersOpen(false);
          setShopOpen(false);
          setCookiesPageOpen(false);
          setSnackBoxesPageOpen(false);
          setBoxAndBiteOpen(false);
          setDiscoverOpen(false);
          setOutletSlug(null);
          setHowItWorksOpen(false);
          setWalletOpen(false);
          setStampJoinSlug(null);
          setStampCardToken(null);
          setSeoDirectoryRoute(null);
          setNotFoundPath(cleanPath);
        }
      }
    };

    syncRouteFromUrl(false);
    const onPopState = () => syncRouteFromUrl(true);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allVendors, cloudVendorsLoaded, loyaltyModuleEnabled]);

  // Keep browser address bar synced with /fmb/<handle> or /v/<slug> on www.findmybites.com
  useEffect(() => {
    const pathname = window.location.pathname;
    if (resolvedBioVendor) {
      const bioHandle = getVendorBioHandle(resolvedBioVendor);
      const targetFmb = `/fmb/${bioHandle}`;
      const targetAt = `/@${bioHandle}`;
      if (pathname !== targetFmb && pathname !== targetAt) {
        try {
          window.history.pushState({ bioHandle }, '', targetFmb);
        } catch {
          // ignore sandbox history restrictions
        }
      }
    } else if (resolvedActiveVendor) {
      const targetPath = `/v/${resolvedActiveVendor.slug}`;
      if (pathname !== targetPath) {
        try {
          const itemQuery = new URLSearchParams(window.location.search).get('item');
          const nextUrl = itemQuery
            ? `${targetPath}?item=${encodeURIComponent(itemQuery)}`
            : targetPath;
          window.history.pushState({ vendorSlug: resolvedActiveVendor.slug }, '', nextUrl);
        } catch {
          // ignore sandbox history restrictions
        }
      }
    } else if (pathname.startsWith('/v/') || pathname.startsWith('/fmb/') || pathname.startsWith('/@')) {
      const raw = pathname.startsWith('/fmb/')
        ? pathname.slice(5)
        : pathname.startsWith('/@')
          ? pathname.slice(2)
          : pathname.slice(3);
      const key = decodeURIComponent(raw).replace(/\/$/, '').toLowerCase();
      const existsInCatalog = allVendors.some(
        (v) =>
          v.slug.toLowerCase() === key ||
          getVendorBioHandle(v).toLowerCase() === key ||
          v.id.toLowerCase() === key ||
          slugifySeo(v.name) === key ||
          v.slug.toLowerCase().startsWith(`${key}-`)
      );
      if (existsInCatalog) {
        try {
          window.history.pushState({}, '', '/');
        } catch {
          // ignore sandbox history restrictions
        }
      }
    }
  }, [resolvedActiveVendor, resolvedBioVendor, allVendors]);

  const openShop = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopCategorySlug(null);
    setShopProductTarget(null);
    setShopOpen(true);
    try {
      window.history.pushState({ shop: true }, '', '/shop');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeShop = () => {
    setShopOpen(false);
    setShopCategorySlug(null);
    setShopProductTarget(null);
    try {
      if (window.location.pathname === '/shop' || window.location.pathname.startsWith('/shop/')) {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openCookiesPage = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setSnackBoxesPageOpen(false);
    setCookiesPageOpen(true);
    try {
      window.history.pushState({ cookies: true }, '', '/cookies');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeCookiesPage = () => {
    setCookiesPageOpen(false);
    try {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (p === '/cookies' || p === '/cookie-box') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openSnackBoxesPage = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setCookiesPageOpen(false);
    setSnackBoxesPageOpen(true);
    try {
      window.history.pushState({ snackBoxes: true }, '', '/snack-boxes');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeSnackBoxesPage = () => {
    setSnackBoxesPageOpen(false);
    try {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (p === '/snack-boxes' || p === '/snack-box') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openDiscover = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setOutletSlug(null);
    setHowItWorksOpen(false);
    setWalletOpen(false);
    setDiscoverOpen(true);
    try {
      window.history.pushState({ discover: true }, '', '/discover');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeDiscover = () => {
    setDiscoverOpen(false);
    try {
      if (window.location.pathname === '/discover') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openOutletPage = (slug: string) => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setDiscoverOpen(false);
    setHowItWorksOpen(false);
    setWalletOpen(false);
    setOutletSlug(slug);
    try {
      window.history.pushState({ outletSlug: slug }, '', `/b/${encodeURIComponent(slug)}`);
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openHowItWorks = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setDiscoverOpen(false);
    setOutletSlug(null);
    setWalletOpen(false);
    setHowItWorksOpen(true);
    try {
      window.history.pushState({ howItWorks: true }, '', '/how-it-works');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeHowItWorks = () => {
    setHowItWorksOpen(false);
    try {
      if (window.location.pathname === '/how-it-works') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openWallet = (outletSlugParam?: string | null) => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setForBakersOpen(false);
    setShopOpen(false);
    setDiscoverOpen(false);
    setOutletSlug(null);
    setHowItWorksOpen(false);
    setWalletOutletSlug(outletSlugParam || null);
    setWalletOpen(true);
    try {
      const targetUrl = outletSlugParam
        ? `/wallet?outlet=${encodeURIComponent(outletSlugParam)}`
        : '/wallet';
      window.history.pushState({ wallet: true, outlet: outletSlugParam || null }, '', targetUrl);
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeWallet = () => {
    setWalletOpen(false);
    setWalletOutletSlug(null);
    try {
      if (window.location.pathname === '/wallet') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openForBakers = () => {
    setActiveVendor(null);
    setBioVendor(null);
    setSeoDirectoryRoute(null);
    setBoxAndBiteOpen(false);
    setShopOpen(false);
    setForBakersOpen(true);
    try {
      window.history.pushState({ forBakers: true }, '', '/for-bakers');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeForBakers = () => {
    setForBakersOpen(false);
    try {
      if (window.location.pathname === '/for-bakers' || window.location.pathname === '/for-bakers/') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const openBoxAndBite = (section: 'top' | 'builder' | 'quote' = 'top') => {
    setBoxAndBiteSection(section);
    setBoxAndBiteOpen(true);
    try {
      window.history.pushState({ boxAndBite: section }, '', '/box-and-bite');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeBoxAndBite = () => {
    setBoxAndBiteOpen(false);
    const pathname = window.location.pathname;
    if (pathname.startsWith('/box-and-bite') || pathname.startsWith('/corporate-gifting')) {
      try {
        window.history.pushState({}, '', '/');
      } catch {
        // ignore sandbox history restrictions
      }
    }
  };

  const openGrowthHub = () => {
    setGrowthHubOpen(true);
    try {
      window.history.pushState({ growthHub: true }, '', '/growth-tips');
    } catch {
      // ignore sandbox history restrictions
    }
  };

  const closeGrowthHub = () => {
    setGrowthHubOpen(false);
    const pathname = window.location.pathname;
    if (
      pathname.startsWith('/growth-tips') ||
      pathname.startsWith('/vendor-guide') ||
      pathname.startsWith('/vendor-tips')
    ) {
      try {
        window.history.pushState({}, '', '/');
      } catch {
        // ignore sandbox history restrictions
      }
    }
  };

  // Hydrate query deep links from Google Search / sitemap.xml (?q=, ?country=, ?category=)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get('q');
    const countryParam = params.get('country');
    const categoryParam = params.get('category');
    const dashboardParam = params.get('dashboard');

    if (dashboardParam === 'leads') {
      setDashboardInitialTab('leads');
      setDashboardOpen(true);
    }

    if (qParam) {
      setSearchQuery(qParam);
      setNearMeAllEcosystems(true);
    }

    if (countryParam) {
      const norm = slugifySeo(countryParam);
      const matchedCountry = LAUNCH_COUNTRIES.find(
        (c) => c !== 'All' && slugifySeo(c) === norm
      );
      if (matchedCountry) {
        setSelectedCountry(matchedCountry);
      }
    }

    if (categoryParam) {
      const norm = slugifySeo(categoryParam);
      const matchedFood = FOOD_CATEGORIES.find((cat) => slugifySeo(cat) === norm);
      const matchedParty = PARTY_CATEGORIES.find((cat) => slugifySeo(cat) === norm);
      if (matchedFood) {
        setEcosystem('FINDMYBITES');
        setSelectedCategory(matchedFood);
      } else if (matchedParty) {
        setEcosystem('PIMPMYPARTY');
        setSelectedCategory(matchedParty);
      }
    }
    // Run once on initial mount for query deep-link hydration
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const countryScopedAllVendors = useMemo(
    () =>
      selectedCountry === 'All'
        ? allVendors
        : allVendors.filter((v) => v.country === selectedCountry),
    [allVendors, selectedCountry]
  );

  const ecoVendors = useMemo(
    () => allVendors.filter((v) => v.marketplace === ecoKey),
    [allVendors, ecoKey]
  );

  const [categoryTab, setCategoryTab] = useState<'eco' | 'all'>('eco');

  const ecoCategories = ecosystem === 'FINDMYBITES' ? FOOD_CATEGORIES : PARTY_CATEGORIES;

  const displayedCategoryCards = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const v of countryScopedAllVendors) {
      if (v.isDemo && !allowDemoVendors) continue;
      if (v.status === 'paused' || v.status === 'pending_review') continue;
      for (const cat of getVendorAllCategories(v)) {
        countMap.set(cat, (countMap.get(cat) ?? 0) + 1);
      }
    }
    const source =
      categoryTab === 'all'
        ? CATEGORY_CARDS
        : CATEGORY_CARDS.filter((c) => c.ecosystem === ecoKey);
    return source
      .map((c) => ({
        ...c,
        count: countMap.get(c.id) ?? 0,
      }))
      .filter((c) => c.count > 0);
  }, [categoryTab, ecoKey, countryScopedAllVendors, allowDemoVendors]);

  const handleChangeEcosystem = (nextEco: Ecosystem) => {
    setEcosystem(nextEco);
    setSelectedCategory('All');
    setNearMeAllEcosystems(false);
    setCategoryTab('eco');
  };

  const detectDefaultCountry = (): Exclude<LaunchCountry, 'All'> => {
    if (selectedCountry !== 'All') return selectedCountry;
    return DEFAULT_LAUNCH_LOCATION.country;
  };

  const handleCountrySelect = (nextCountry: LaunchCountry) => {
    setSelectedCountry(nextCountry);
    setSelectedState('All');
    setUserCoords(null);
    if (nextCountry !== 'All') {
      setCurrency(COUNTRY_DEFAULT_CURRENCY[nextCountry]);
    }
  };

  const handleStateSelect = (nextState: string) => {
    setSelectedState(nextState);
    if (nextState === 'All' || selectedCountry === 'All') {
      setUserCoords(null);
      return;
    }
    const region = STATES_BY_COUNTRY[selectedCountry].find((s) => s.name === nextState);
    if (region) {
      setUserCoords({
        lat: region.lat,
        lng: region.lng,
        label: `${region.name}, ${selectedCountry}`,
        country: selectedCountry,
      });
      setNearMeRadiusKm(0);
      setNearMeAllEcosystems(true);
      setSortBy('nearest');
    }
  };

  const handleSelectLocation = (loc: SelectedLocation) => {
    setSelectedCountry(loc.country);
    setCurrency(COUNTRY_DEFAULT_CURRENCY[loc.country]);
    setSelectedState(loc.state);
    setUserCoords({
      lat: loc.lat,
      lng: loc.lng,
      label: loc.label,
      country: loc.country,
    });
    setNearMeRadiusKm(0);
    setNearMeAllEcosystems(true);
    setSortBy('nearest');
    setLocationBannerDismissed(true);
    setNotice(`Showing vendors in ${loc.label}, ${loc.country} (Paid partners on top).`);
    document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleRequestLiveLocation = async (options?: {
    silentError?: boolean;
    scroll?: boolean;
    autoStartup?: boolean;
  }) => {
    setGpsDetecting(true);
    try {
      const coords = await requestBrowserGpsLocation();
      const resolved = await resolveRegionFromCoords(coords.lat, coords.lng);
      const inHyderabad = isLocationInHyderabad(
        coords.lat,
        coords.lng,
        resolved.label,
        resolved.city,
        resolved.state
      );

      // During automatic startup geolocation, never auto-switch away from Hyderabad, Telangana.
      // Only refine coordinates if the visitor is in Hyderabad; users outside Hyderabad can still
      // manually pick another city via the Location Picker.
      if (options?.autoStartup && !inHyderabad) {
        setLocationBannerDismissed(true);
        return;
      }

      setUserCoords({
        lat: coords.lat,
        lng: coords.lng,
        label: resolved.label,
        country: resolved.exactCountryMatched ? resolved.country : undefined,
      });
      if (resolved.exactCountryMatched) {
        setSelectedCountry(resolved.country);
        setCurrency(COUNTRY_DEFAULT_CURRENCY[resolved.country]);
        setSelectedState(resolved.state);
      }
      if (!options?.autoStartup) {
        setNearMeRadiusKm(0);
        setNearMeAllEcosystems(true);
        setSortBy('nearest');
        setNotice(`Location detected: ${resolved.label}, ${resolved.country} — showing local vendors near you.`);
      } else {
        setSortBy('nearest');
      }
      setLocationBannerDismissed(true);
      if (options?.scroll) {
        document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
      }
    } catch (err) {
      if (!options?.silentError) {
        setNotice(
          err instanceof Error
            ? err.message
            : 'Location access blocked. Click "Search by City instead" to pick your area.'
        );
      }
    } finally {
      setGpsDetecting(false);
    }
  };

  // Capture campaign UTM parameters (utm_source, utm_medium, utm_campaign, utm_content) on landing
  useEffect(() => {
    captureUtmParamsFromUrl();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'list-free') {
        handleOpenListModal('free');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger browser's native "Allow location" prompt once when a visitor opens the website
  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) return;
    try {
      if (sessionStorage.getItem('fmb_geo_auto_prompted') === '1') return;
      sessionStorage.setItem('fmb_geo_auto_prompted', '1');
    } catch {
      // ignore storage errors
    }
    const timer = window.setTimeout(() => {
      void handleRequestLiveLocation({ silentError: true, scroll: false, autoStartup: true });
    }, 650);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNearMe = () => {
    setLocationPickerOpen(true);
  };

  const availableStates =
    selectedCountry === 'All' ? [] : STATES_BY_COUNTRY[selectedCountry];

  // Base pool: when Near Me is active, show BOTH Food & Event vendors near the user unless they filter a specific category
  const activeVendorPool = nearMeAllEcosystems ? allVendors : ecoVendors;

  // Precompute sidebar category counts scoped to active country so counts match visible vendors
  const sidebarCategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const v of activeVendorPool) {
      if (selectedCountry !== 'All' && v.country !== selectedCountry) continue;
      total += 1;
      for (const cat of getVendorAllCategories(v)) {
        map.set(cat, (map.get(cat) ?? 0) + 1);
      }
    }
    return { map, total };
  }, [activeVendorPool, selectedCountry]);

  const filteredVendors = useMemo(() => {
    const qRaw = searchQuery.trim().toLowerCase();
    const loc = locationQuery.trim().toLowerCase();
    const STOP_WORDS = new Set([
      'near',
      'me',
      'in',
      'at',
      'best',
      'top',
      'order',
      'online',
      'buy',
      'for',
      'the',
      'and',
      'with',
      'delivery',
      'shop',
      'shops',
      'store',
    ]);
    const queryTokens = qRaw
      ? qRaw
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
      : [];

    const seoCatSlug = seoDirectoryRoute?.categoryEntry?.slug || '';
    const seoCitySlug = seoDirectoryRoute?.cityEntry?.slug || '';
    const seoLocalitySlug = seoDirectoryRoute?.localitySlug || '';

    const list = activeVendorPool.filter((v) => {
      if (selectedCategory !== 'All') {
        if (seoCatSlug && selectedCategory === seoDirectoryRoute?.categoryEntry?.category) {
          if (!vendorMatchesSeoCategoryStrict(v, seoCatSlug)) return false;
        } else if (!vendorMatchesCategory(v, selectedCategory)) {
          return false;
        }
      }
      // Strict country isolation: never mix Pakistan/Nepal/UAE/Sri Lanka/Bangladesh into India or vice versa
      if (selectedCountry !== 'All' && v.country !== selectedCountry) return false;

      // On programmatic city / locality SEO pages, strictly isolate vendors to that city
      // (and locality / explicit delivery area) so out-of-city or Pan-India stores never leak in.
      if (seoCitySlug) {
        if (!isVendorInCity(v, seoCitySlug)) return false;
        if (
          seoLocalitySlug &&
          !isVendorLocatedInLocality(v, seoLocalitySlug) &&
          !doesVendorExplicitlyServeLocality(v, seoLocalitySlug, seoCitySlug)
        ) {
          return false;
        }
      } else if (selectedState !== 'All' && !vendorCoversState(v, selectedState, selectedCountry)) {
        return false;
      }

      if (selectedTierFilter === 'paid' && v.planTier === 'free') return false;
      if (selectedTierFilter === 'free' && v.planTier !== 'free') return false;
      if (selectedQuickTag !== 'All' && !getVendorQuickTags(v).includes(selectedQuickTag)) return false;
      if (selectedPrice !== 'All' && v.priceTier !== selectedPrice) return false;
      if (minRating > 0 && (v.reviewCount > 0 ? v.rating : 0) < minRating) return false;

      if (userCoords && nearMeRadiusKm > 0) {
        // Prevent cross-border radius leaks (e.g. Amritsar vs Lahore)
        if (userCoords.country && v.country !== userCoords.country) {
          return false;
        }
        const d = computeReliableDistanceKm(userCoords, v, seoLocalitySlug);
        if (d != null && d > nearMeRadiusKm) {
          const coversUserArea =
            (selectedState !== 'All' && vendorCoversState(v, selectedState, selectedCountry)) ||
            (Boolean(userCoords.label) &&
              userCoords.label
                .split(',')
                .some(
                  (part) => part.trim().length >= 2 && vendorCoversLocationQuery(v, part.trim())
                )) ||
            (Boolean(v.allStatesCoverage) &&
              (selectedCountry === 'All' || v.country === selectedCountry));
          if (!coversUserArea) return false;
        }
      }

      if (loc && !vendorCoversLocationQuery(v, loc)) {
        return false;
      }

      if (qRaw) {
        const prodHay = v.products
          .map(
            (p) =>
              `${p.name} ${p.description || ''} ${p.foodType || ''} ${(p.dietaryTags || []).join(' ')}`
          )
          .join(' ');
        const stateExtras = v.allStatesCoverage
          ? `pan-india all states ${v.country}`
          : (v.serviceStates || []).join(' ');
        const hay = `${v.name} ${getVendorAllCategories(v).join(' ')} ${v.city} ${v.area} ${v.state} ${stateExtras} ${v.country} ${v.tagline} ${v.description || ''} ${v.specialties.join(' ')} ${prodHay}`.toLowerCase();
        if (queryTokens.length > 0) {
          const allTokensMatch = queryTokens.every((tok) => {
            if (hay.includes(tok)) return true;
            // Handle simple plural/singular matching (cakes <-> cake, brownies <-> brownie, cupcakes <-> cupcake)
            if (tok.endsWith('ies') && hay.includes(`${tok.slice(0, -3)}y`)) return true;
            if (tok.endsWith('s') && tok.length > 3 && hay.includes(tok.slice(0, -1))) return true;
            return false;
          });
          if (!allTokensMatch) return false;
        } else if (!hay.includes(qRaw)) {
          return false;
        }
      }

      return true;
    });

    const isLiveCloudStore = (v: Vendor) => Boolean(v.isCloud || v.ownerId);

    // Real cloud storefronts rank ahead of static demo showcase listings,
    // primary locality vendors rank strictly ahead of delivery-only vendors on /[city]/[locality]/[category],
    // and paid SaaS listings (Business / Cafe & Shop > Free) rank at the top.
    return [...list].sort((a, b) => {
      if (seoLocalitySlug) {
        const aPrimary = isVendorLocatedInLocality(a, seoLocalitySlug) ? 1 : 0;
        const bPrimary = isVendorLocatedInLocality(b, seoLocalitySlug) ? 1 : 0;
        if (aPrimary !== bPrimary) return bPrimary - aPrimary;
      }
      const rankDiff = planRankWeight(b.planTier) - planRankWeight(a.planTier);
      const cloudDiff = Number(isLiveCloudStore(b)) - Number(isLiveCloudStore(a));

      if (sortBy === 'nearest' && userCoords) {
        const distA =
          computeReliableDistanceKm(userCoords, a, seoLocalitySlug) ?? Number.POSITIVE_INFINITY;
        const distB =
          computeReliableDistanceKm(userCoords, b, seoLocalitySlug) ?? Number.POSITIVE_INFINITY;
        const localA = distA <= 60 ? 1 : 0;
        const localB = distB <= 60 ? 1 : 0;
        if (localA !== localB) return localB - localA;
        if (cloudDiff !== 0) return cloudDiff;
        if (rankDiff !== 0) return rankDiff;
        return distA - distB;
      }

      if (cloudDiff !== 0) return cloudDiff;
      if (rankDiff !== 0) return rankDiff;
      const effRatingA = a.reviewCount > 0 ? a.rating : 0;
      const effRatingB = b.reviewCount > 0 ? b.rating : 0;
      if (sortBy === 'rating') return effRatingB - effRatingA;
      if (sortBy === 'price-asc') {
        const priceA = computeVendorStartingPriceUsd(a);
        const priceB = computeVendorStartingPriceUsd(b);
        return (priceA > 0 ? priceA : Number.POSITIVE_INFINITY) - (priceB > 0 ? priceB : Number.POSITIVE_INFINITY);
      }
      return effRatingB - effRatingA;
    });
  }, [
    activeVendorPool,
    selectedCategory,
    selectedCountry,
    selectedState,
    selectedTierFilter,
    selectedQuickTag,
    selectedPrice,
    minRating,
    searchQuery,
    locationQuery,
    sortBy,
    userCoords,
    nearMeRadiusKm,
    seoDirectoryRoute,
  ]);

  const localityVendorSections = useMemo(() => {
    const locSlug = seoDirectoryRoute?.localitySlug;
    if (!locSlug) return null;
    const primary: Vendor[] = [];
    const delivery: Vendor[] = [];
    for (const v of filteredVendors) {
      if (isVendorLocatedInLocality(v, locSlug)) {
        primary.push(v);
      } else {
        delivery.push(v);
      }
    }
    return { primary, delivery };
  }, [filteredVendors, seoDirectoryRoute]);

  const cityElsewhereVendors = useMemo(() => {
    const locSlug = seoDirectoryRoute?.localitySlug;
    const citySlug = seoDirectoryRoute?.cityEntry?.slug;
    if (!locSlug || !citySlug || filteredVendors.length > 0) return [];
    const catSlug = seoDirectoryRoute?.categoryEntry?.slug || '';
    return activeVendorPool.filter((v) => {
      if (!isVendorInCity(v, citySlug)) return false;
      if (catSlug && !vendorMatchesSeoCategoryStrict(v, catSlug)) return false;
      return true;
    });
  }, [activeVendorPool, filteredVendors.length, seoDirectoryRoute]);

  const isLoyaltyRouteActive = Boolean(discoverOpen || outletSlug || howItWorksOpen || walletOpen);
  const isStampRouteActive = Boolean(stampJoinSlug || stampCardToken);
  const activeSeoView: ActiveStandaloneSeoView =
    (!loyaltyModuleEnabled && isLoyaltyRouteActive) ||
    (!stampCardsMasterEnabled && isStampRouteActive)
      ? 'coming-soon'
      : stampJoinSlug
        ? 'stamp-join'
        : stampCardToken
          ? 'stamp-card'
          : notFoundPath
            ? 'not-found'
            : shopOpen
              ? 'shop'
              : forBakersOpen
                ? 'for-bakers'
                : boxAndBiteOpen
                  ? 'box-and-bite'
                  : legalPolicyTab ?? 'home';

  useSeoMeta({
    activeVendor: resolvedActiveVendor ?? resolvedBioVendor,
    seoDirectoryRoute,
    activeView: activeSeoView,
    matchingVendors: filteredVendors,
    siteSettings,
    selectedCategory,
    selectedCountry,
    selectedState,
    ecosystem,
    shopCategorySlug,
    shopProductTarget,
    allVendors,
  });

  const activeSelectedCity = useMemo(() => {
    if (seoDirectoryRoute?.cityEntry?.city) return seoDirectoryRoute.cityEntry.city;
    if (userCoords?.label) {
      const firstPart = userCoords.label.split(',')[0]?.trim();
      if (firstPart) return firstPart;
    }
    if (selectedState === 'Telangana') return 'Hyderabad';
    if (selectedState !== 'All') return selectedState;
    return undefined;
  }, [seoDirectoryRoute, userCoords, selectedState]);

  const featuredVendors = useMemo(() => {
    const cityLower = (activeSelectedCity || '').trim().toLowerCase();
    return [...ecoVendors]
      .filter((v) => !v.isDemo)
      .filter((v) => hasActiveBusinessPlan(v))
      .filter((v) => selectedCountry === 'All' || v.country === selectedCountry)
      .filter((v) =>
        selectedState !== 'All' ? vendorCoversState(v, selectedState, selectedCountry) : true
      )
      .sort((a, b) => {
        const aLocal = cityLower && a.city.trim().toLowerCase() === cityLower ? 1 : 0;
        const bLocal = cityLower && b.city.trim().toLowerCase() === cityLower ? 1 : 0;
        if (bLocal !== aLocal) return bLocal - aLocal;
        return (
          Number(Boolean(b.isCloud || b.ownerId)) - Number(Boolean(a.isCloud || a.ownerId)) ||
          planRankWeight(b.planTier) - planRankWeight(a.planTier) ||
          (b.reviewCount > 0 ? b.rating : 0) - (a.reviewCount > 0 ? a.rating : 0)
        );
      })
      .slice(0, 3);
  }, [ecoVendors, selectedCountry, selectedState, activeSelectedCity]);

  const savedVendors = useMemo(
    () => allVendors.filter((v) => savedIds.includes(v.id)),
    [allVendors, savedIds]
  );

  // Christmas Dinner & Lunch Custom Menu Builder is Hyderabad-only for now
  const isHyderabadEligible = useMemo(() => {
    const hydRegex =
      /hyderabad|secunderabad|telangana|gachibowli|jubilee|banjara|madhapur|kondapur|kukatpally|begumpet|hitec|miyapur|manikonda|kompally|dilsukhnagar|sainikpuri|begum bazar|somajiguda|abids/i;

    if (selectedCountry !== 'All' && selectedCountry !== 'India') return false;
    if (selectedState !== 'All') {
      return selectedState.toLowerCase() === 'telangana';
    }
    if (locationQuery.trim().length > 0) {
      return hydRegex.test(locationQuery.trim());
    }
    if (seoDirectoryRoute?.cityEntry) {
      return hydRegex.test(
        `${seoDirectoryRoute.cityEntry.slug} ${seoDirectoryRoute.cityEntry.city} ${seoDirectoryRoute.cityEntry.state}`
      );
    }
    if (userCoords) {
      const distToHydKm = haversineKm(userCoords.lat, userCoords.lng, 17.385, 78.4867);
      return distToHydKm <= 75 || hydRegex.test(userCoords.label || '');
    }
    return true;
  }, [selectedCountry, selectedState, locationQuery, seoDirectoryRoute, userCoords]);

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedCountry !== DEFAULT_LAUNCH_LOCATION.country ||
    selectedState !== DEFAULT_LAUNCH_LOCATION.state ||
    selectedTierFilter !== 'all' ||
    selectedQuickTag !== 'All' ||
    selectedPrice !== 'All' ||
    minRating > 0 ||
    searchQuery.trim().length > 0 ||
    locationQuery.trim().length > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setLocationQuery('');
    setSelectedCategory('All');
    setSelectedCountry(DEFAULT_LAUNCH_LOCATION.country);
    setSelectedState(DEFAULT_LAUNCH_LOCATION.state);
    setCurrency('INR');
    setSelectedTierFilter('all');
    setSelectedQuickTag('All');
    setSelectedPrice('All');
    setMinRating(0);
    setUserCoords({
      lat: DEFAULT_LAUNCH_LOCATION.lat,
      lng: DEFAULT_LAUNCH_LOCATION.lng,
      label: DEFAULT_LAUNCH_LOCATION.label,
      country: DEFAULT_LAUNCH_LOCATION.country,
    });
    setNearMeRadiusKm(0);
    setNearMeAllEcosystems(false);
    setSortBy('featured');
  };

  const handleSignIn = async () => {
    setClaimHintSlug(null);
    setClaimModalTab('login');
    setClaimModalOpen(true);
  };

  const handleSignOut = async () => {
    await signOutUser();
    setDashboardOpen(false);
    setNotice('Signed out cleanly.');
  };

  const toggleSave = (vendorId: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(vendorId)
        ? prev.filter((id) => id !== vendorId)
        : [...prev, vendorId];
      if (authUser) {
        void syncSavedVendorsToCloud(authUser.uid, next).catch(() => {});
      }
      return next;
    });
  };

  const handleCreateBooking = (booking: BookingEnquiry) => {
    if (authUser) {
      const targetVendor = allVendors.find((v) => v.id === booking.vendorId);
      const vendorOwnerId = targetVendor?.ownerId || 'platform';
      void createBookingInCloud(booking, authUser.uid, vendorOwnerId)
        .then(() => {
          setNotice(`Enquiry ${booking.reference} saved to Cloud for ${booking.vendorName}.`);
        })
        .catch(() => {
          setBookings((prev) => [booking, ...prev]);
          setNotice(`Enquiry ${booking.reference} saved locally for ${booking.vendorName}.`);
        });
      return;
    }
    setBookings((prev) => [booking, ...prev]);
    setNotice(`Enquiry ${booking.reference} saved for ${booking.vendorName}.`);
  };

  const handleCancelBooking = (bookingId: string) => {
    if (authUser) {
      void updateBookingStatusInCloud(bookingId, 'Cancelled')
        .then(() => setNotice('Booking enquiry cancelled.'))
        .catch(() => {});
      return;
    }
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
  };

  const handleOpenListModal = (
    plan: PlanTier = 'free',
    christmasDefault = false,
    defaultCategory?: string
  ) => {
    const wantsPaidUpgrade = plan === 'business' || plan === 'pro';
    if (
      wantsPaidUpgrade &&
      razorpayLive &&
      authUser &&
      !isAdminUser &&
      dashboardVendors.length > 0
    ) {
      const targetPlan: 'business' | 'pro' = plan === 'pro' ? 'pro' : 'business';
      const targetVendor =
        (targetPlan === 'pro'
          ? dashboardVendors.find((v) => v.planTier !== 'pro')
          : dashboardVendors.find((v) => v.planTier !== 'business' && v.planTier !== 'pro')) ||
        dashboardVendors[0];
      setRazorpayCheckoutState({
        vendor: targetVendor,
        billingCycle: pricingBillingCycle,
        planTier: targetPlan,
      });
      return;
    }
    setListModalPlan(plan);
    setListModalChristmas(christmasDefault);
    setListModalCategory(defaultCategory);
    setListModalOpen(true);
  };

  // Keep browser URL in sync when opening or navigating legal policy pages (/contact, /terms, /privacy, /refund-policy, /shipping-policy)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setLegalPolicyTab(resolveLegalTabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openLegalPolicy = (tab: LegalPolicyTab, sectionId?: string | null) => {
    setLegalPolicyTab(tab);
    setLegalPolicySection(sectionId ?? null);
    try {
      const nextUrl = `${LEGAL_POLICY_PATHS[tab]}${sectionId ? `#${sectionId}` : ''}`;
      window.history.pushState({}, '', nextUrl);
    } catch {
      // ignore
    }
  };

  const closeLegalPolicy = () => {
    setLegalPolicyTab(null);
    setLegalPolicySection(null);
    try {
      if (resolveLegalTabFromPath(window.location.pathname)) {
        const restorePath = stampJoinSlug
          ? `/s/${stampJoinSlug}`
          : stampCardToken
            ? `/c/${stampCardToken}`
            : '/';
        window.history.pushState({}, '', restorePath);
      }
    } catch {
      // ignore
    }
  };

  const razorpayLive = Boolean(siteSettings.razorpayLive);
  const foundingWaitlistHref = buildFoundingWaitlistWhatsAppUrl(siteSettings.contactPhone);
  const cityWaitlistHref = `https://wa.me/${getBusinessWhatsAppDigits(siteSettings.contactPhone)}?text=${encodeURIComponent(
    "Hi, I'd love FindMyBites in my city! Please add me to the city waitlist."
  )}`;

  const handleAddVendor = async (
    vendor: Vendor,
    options?: {
      wantsBusinessCheckout?: boolean;
      requestedPlanTier?: 'business' | 'pro';
      billingCycle?: BillingCycle;
      legalConsentAccepted?: boolean;
      leadTermsAccepted?: boolean;
      confirmDuplicatePhone?: boolean;
    }
  ): Promise<Vendor> => {
    let savedVendor = vendor;
    const requiresApproval = !isAdminUser && siteSettings.requireVendorApproval;
    if (authUser) {
      savedVendor = await createVendorInCloud(
        vendor,
        authUser.uid,
        isAdminUser,
        requiresApproval ? 'pending_review' : 'active',
        {
          legalConsentAccepted: options?.legalConsentAccepted,
          leadTermsAccepted: options?.leadTermsAccepted,
          confirmDuplicatePhone: options?.confirmDuplicatePhone,
        }
      );
    } else {
      setCustomVendors((prev) => [vendor, ...prev]);
    }

    setEcosystem(savedVendor.marketplace === 'party' ? 'PIMPMYPARTY' : 'FINDMYBITES');
    setSelectedCategory('All');
    setSelectedCountry(savedVendor.country);
    setCurrency(COUNTRY_DEFAULT_CURRENCY[savedVendor.country]);
    setSelectedState('All');
    setNearMeAllEcosystems(false);
    const liveUrl = `findmybites.com/v/${savedVendor.slug}`;

    if (razorpayLive && authUser && !isAdminUser && options?.wantsBusinessCheckout) {
      const checkoutPlanTier: 'business' | 'pro' =
        options.requestedPlanTier === 'pro' || vendor.planTier === 'pro' ? 'pro' : 'business';
      const checkoutPlanName =
        checkoutPlanTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan';
      setRazorpayCheckoutState({
        vendor: savedVendor,
        billingCycle: options.billingCycle || 'monthly',
        planTier: checkoutPlanTier,
      });
      setNotice(
        `${savedVendor.name} created! Complete Razorpay Auto-Pay below to activate your ${checkoutPlanName}.`
      );
      return savedVendor;
    }

    const savedPlanName =
      savedVendor.planTier === 'pro' ? 'Cafe & Shop Plan' : 'Business Plan';
    setNotice(
      savedVendor.status === 'pending_review'
        ? `"${savedVendor.name}" submitted for Admin Review! Your link (${liveUrl}) will go live once approved.`
        : savedVendor.planTier === 'free'
          ? `${savedVendor.name} is LIVE at ${liveUrl}! Share your link or QR poster below.`
          : `${savedVendor.name} is LIVE at ${liveUrl} on the ${savedPlanName}!`
    );
    return savedVendor;
  };

  const handleHeroSearch = (e: FormEvent) => {
    e.preventDefault();
    document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
  };

  const jumpToCategory = (cat: string, targetEco?: Ecosystem) => {
    if (targetEco) setEcosystem(targetEco);
    setNearMeAllEcosystems(false);
    setSelectedCategory(cat);
    document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
  };

  const jumpToCountry = (c: LaunchCountry) => {
    setSelectedCountry(c);
    if (c !== 'All') {
      setCurrency(COUNTRY_DEFAULT_CURRENCY[c]);
    }
    setSelectedState('All');
    setUserCoords(null);
    setNearMeAllEcosystems(c !== 'All');
    document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
  };

  const activeHyderabadLocalityCount = useMemo(() => {
    const hydVendors = activeNonDemoVendors.filter((v) => {
      const c = v.city.trim().toLowerCase();
      return c === 'hyderabad' || c === 'secunderabad';
    });
    const localities = new Set<string>();
    for (const loc of POPULAR_LOCALITIES_BY_CITY.hyderabad || []) {
      if (hydVendors.some((v) => vendorCoversLocationQuery(v, loc))) {
        localities.add(loc.toLowerCase());
      }
    }
    for (const v of hydVendors) {
      const areaNorm = normalizeLocationDisplay(v.area || '').trim().toLowerCase();
      if (areaNorm && areaNorm !== 'city center') {
        localities.add(areaNorm);
      }
    }
    return localities.size;
  }, [activeNonDemoVendors]);

  const hero = HERO_META[ecosystem];
  // Compute hero counts strictly from live active non-demo DB vendors matching the visible directory
  // (never inflate counts, never count junk/unclaimed listings as Verified).
  const visibleListedVendorCount = filteredVendors.length;
  const visibleVerifiedVendorCount = filteredVendors.filter(isVendorVerified).length;
  const heroStats = [
    {
      label: 'Active Vendors',
      value: visibleListedVendorCount,
      suffix: '',
      icon: Users,
    },
    ...(visibleVerifiedVendorCount > 0
      ? [
          {
            label: 'Verified Vendors',
            value: visibleVerifiedVendorCount,
            suffix: '',
            icon: ShieldCheck,
          },
        ]
      : []),
    ...(activeHyderabadLocalityCount > 0
      ? [
          {
            label: 'Hyderabad Areas',
            value: activeHyderabadLocalityCount,
            suffix: '',
            icon: MapPin,
          },
        ]
      : []),
    ...(effectiveBookings.length > 0
      ? [
          {
            label: 'AI Plans Built',
            value: effectiveBookings.length,
            suffix: '',
            icon: Sparkles,
          },
        ]
      : []),
  ];

  const sidebarCategories = nearMeAllEcosystems
    ? [...FOOD_CATEGORIES, ...PARTY_CATEGORIES]
    : ecoCategories;

  // Render direct /shop/p/:vendorSlug/:productSlug landing pages standalone (never mount homepage behind/before it)
  if (shopOpen && shopProductTarget && !notFoundPath && !resolvedActiveVendor && !legalPolicyTab) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <ProductDetailPage
          vendors={allVendors.filter(
            (v) => !v.isDemo && v.status !== 'paused' && v.status !== 'pending_review'
          )}
          vendorSlug={shopProductTarget.vendorSlug}
          productSlug={shopProductTarget.productSlug}
          isLoading={!cloudVendorsLoaded}
          currency={currency}
          siteSettings={siteSettings}
          onBackToShop={() => {
            setShopProductTarget(null);
            try {
              window.history.pushState(
                { shop: true },
                '',
                shopCategorySlug
                  ? `/shop/category/${encodeURIComponent(shopCategorySlug)}`
                  : '/shop'
              );
            } catch {
              // ignore sandbox history restrictions
            }
          }}
          onNavigateCategory={(catSlug) => {
            setShopProductTarget(null);
            closeShop();
            handleNavigateSeoPath(`/category/${catSlug}`);
          }}
          onSelectVendor={(vendor) => {
            setShopProductTarget(null);
            closeShop();
            setActiveVendor(vendor);
          }}
          onSelectProduct={(vSlug, pSlug) => {
            setShopProductTarget({ vendorSlug: vSlug, productSlug: pSlug });
            try {
              window.history.pushState(
                { shopProduct: pSlug },
                '',
                `/shop/p/${encodeURIComponent(vSlug)}/${encodeURIComponent(pSlug)}`
              );
            } catch {
              // ignore sandbox history restrictions
            }
          }}
          onGetQuote={(vendor, itemName, productId) => {
            setLeadQuoteTarget({
              vendor,
              initialItem: itemName,
              initialProductId: productId,
            });
          }}
          onNotify={setNotice}
        />

        {notice && (
          <div
            role="status"
            className="fixed bottom-4 left-3 right-3 z-50 rounded-xl border border-border bg-foreground px-3.5 py-2.5 text-xs font-medium text-background shadow-xl sm:left-auto sm:right-4 sm:max-w-sm"
          >
            {notice}
          </div>
        )}

        <Suspense fallback={null}>
          {leadQuoteTarget && (
            <LeadQuoteModal
              vendor={leadQuoteTarget.vendor}
              initialItem={leadQuoteTarget.initialItem}
              initialProductId={leadQuoteTarget.initialProductId}
              defaultLocality={locationQuery.trim() || userCoords?.label || undefined}
              leadRoutingMode={siteSettings.leadRoutingMode}
              user={authUser}
              onClose={() => setLeadQuoteTarget(null)}
              onOpenPrivacyPolicy={() => openLegalPolicy('privacy', PRIVACY_LEADS_SECTION_ID)}
            />
          )}
        </Suspense>
      </div>
    );
  }

  return (
    <div
      id="top"
      className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0"
    >
      <PWAInstallBanner onInstalledToast={setNotice} />
      <Header
        ecosystem={ecosystem}
        onChangeEcosystem={handleChangeEcosystem}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        savedCount={savedVendors.length}
        bookingsCount={effectiveBookings.length}
        user={authUser}
        isAdmin={isAdminUser}
        pendingTransferCount={pendingTransferCount}
        pendingApprovalCount={pendingApprovalCount}
        openStoreReportsCount={openStoreReportsCount}
        pendingLeadCount={adminPendingLeadCount}
        myVendorCount={dashboardVendors.length}
        newLeadCount={vendorNewLeadCount}
        onOpenSaved={() => setDrawerTab('saved')}
        onOpenBookings={() => setDrawerTab('bookings')}
        onOpenListBusiness={() => handleOpenListModal('free')}
        onOpenDashboard={() => setDashboardOpen(true)}
        onOpenAdminPanel={() => {
          setAdminInitialTab('overview');
          setAdminPanelOpen(true);
        }}
        onOpenClaimStore={() => {
          setClaimHintSlug(null);
          setClaimModalTab('claim');
          setClaimModalOpen(true);
        }}
        onOpenShop={openShop}
        loyaltyEnabled={loyaltyModuleEnabled}
        onOpenDiscover={openDiscover}
        onOpenWallet={() => openWallet()}
        onOpenHowItWorks={openHowItWorks}
        onOpenBoxAndBite={() => openBoxAndBite('top')}
        onOpenNewYearCakes={() => handleNavigateSeoPath('/hyderabad/new-year-cakes')}
        onOpenCorporateGifting={() => {
          setActiveVendor(null);
          setBioVendor(null);
          setSeoDirectoryRoute(null);
          setShopOpen(false);
          setBoxAndBiteOpen(false);
          setCookiesPageOpen(false);
          setSnackBoxesPageOpen(false);
          setForBakersOpen(false);
          setEcosystem('FINDMYBITES');
          setSelectedCategory('Corporate Gifting');
          window.setTimeout(() => {
            document
              .getElementById('corporate-gifting-hub')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
        onSignIn={() => {
          setClaimHintSlug(null);
          setClaimModalTab('login');
          setClaimModalOpen(true);
        }}
        onNotice={setNotice}
      />
      <OfflineIndicator />

      {/* Admin-only Demo Preview Switch (Default OFF — demo vendors hidden from everyone unless enabled) */}
      {isAdminUser && (
        <div className="border-b border-amber-500/30 bg-amber-500/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6 lg:px-8">
            <span className="font-semibold text-amber-900 dark:text-amber-200">
              Admin View · {showDemoVendors ? 'Showing DEMO sample vendors (labeled DEMO)' : 'Public live vendors only'}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-amber-950 dark:text-amber-100">
              <span>Show demo vendors</span>
              <input
                type="checkbox"
                checked={showDemoVendors}
                onChange={(e) => setShowDemoVendors(e.target.checked)}
                className="peer sr-only"
              />
              <span className="relative inline-block h-5 w-9 rounded-full bg-muted transition-colors peer-checked:bg-amber-500 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
            </label>
          </div>
        </div>
      )}

      {/* Location Access Banner — matches live website Allow Location + Search by City bar */}
      {!userCoords && !locationBannerDismissed && (
        <div className="border-b border-brand-border bg-brand-soft/70 backdrop-blur-sm">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-soft-foreground sm:text-sm">
              <MapPin className="size-4 shrink-0 text-brand" aria-hidden="true" />
              <span>Allow location access to find vendors near you</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={gpsDetecting}
                onClick={() => void handleRequestLiveLocation({ scroll: true })}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover disabled:opacity-60 sm:min-h-0 sm:py-1.5"
              >
                {gpsDetecting ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Navigation className="size-3.5" aria-hidden="true" />
                )}
                {gpsDetecting ? 'Locating…' : 'Allow Location'}
              </button>
              <button
                type="button"
                onClick={() => setLocationPickerOpen(true)}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand sm:min-h-0 sm:py-1.5"
              >
                <Search className="size-3.5" aria-hidden="true" />
                Search by City instead
              </button>
              <button
                type="button"
                aria-label="Dismiss location bar"
                onClick={() => {
                  setLocationBannerDismissed(true);
                  try {
                    sessionStorage.setItem('fmb_loc_banner_dismissed', '1');
                  } catch {
                    // ignore
                  }
                }}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 sm:size-8"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keep at most ONE floating bottom bar above the mobile bottom nav on 360px screens */}
      {notice ? (
        <div
          role="status"
          className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-3 right-3 z-50 rounded-xl border border-border bg-foreground px-3.5 py-2.5 text-xs font-medium text-background shadow-xl sm:left-auto sm:right-4 sm:max-w-sm lg:bottom-6"
        >
          {notice}
        </div>
      ) : (
        <PWAUpdatePrompt onVisibilityChange={setSwUpdateVisible} />
      )}

      {shareFriendToastOpen && !notice && !swUpdateVisible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-3 right-3 z-50 flex items-center justify-between gap-2.5 rounded-xl border border-emerald-500/40 bg-card px-3 py-2 text-foreground shadow-2xl sm:left-auto sm:right-4 sm:max-w-sm lg:bottom-6"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
              <Share2 className="size-3.5" aria-hidden="true" />
            </span>
            <p className="truncate text-xs font-semibold text-foreground">
              Share FindMyBites with a friend
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                'Check out FindMyBites for custom cakes, local cafes, loyalty rewards & party catering in Hyderabad: https://www.findmybites.com'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setShareFriendToastOpen(false)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1ebe5d] whitespace-nowrap sm:min-h-[34px] sm:text-[11px]"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              Share
            </a>
            <button
              type="button"
              aria-label="Dismiss share prompt"
              onClick={() => setShareFriendToastOpen(false)}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground sm:size-8"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {notFoundPath ? (
        <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
          <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-brand">404</p>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              Page not found
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              We could not find <span className="font-mono text-foreground">{notFoundPath}</span>.
              The page may have moved or the link may be out of date.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href="/"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setNotFoundPath(null);
                  try {
                    window.history.pushState({}, '', '/');
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover sm:w-auto"
              >
                <Home className="size-4" aria-hidden="true" />
                Back to Home
              </a>
              <a
                href="/shop"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setNotFoundPath(null);
                  openShop();
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand sm:w-auto"
              >
                <ShoppingBag className="size-4 text-brand" aria-hidden="true" />
                Browse Shop
              </a>
            </div>
          </div>
        </main>
      ) : (
      <main id="main-content" className="flex-1">
        {/* Dynamic Seasonal Promotion Strip (Controlled Live from Admin Site Controls) */}
        {siteSettings.promoEnabled && (
          <div className="border-b border-amber-500/25 bg-gradient-to-r from-[#1A130F] via-[#261A13] to-[#3A2212] text-white">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6 lg:px-8">
              <div className="flex items-center gap-2 font-semibold">
                <Sparkles className="size-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  {/christmas|plum cake|yule/i.test(siteSettings.promoText || '')
                    ? DEFAULT_SITE_SETTINGS.promoText
                    : siteSettings.promoText}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isHyderabadEligible && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDinnerSignal((s) => s + 1);
                      document
                        .getElementById('new-year-special')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-amber-100 transition-colors hover:bg-white/25"
                  >
                    <UtensilsCrossed className="size-3" aria-hidden="true" />
                    New Year Party Menu (Hyd)
                  </button>
                )}
                <a
                  href="/hyderabad/new-year-cakes"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    handleNavigateSeoPath('/hyderabad/new-year-cakes');
                  }}
                  className="rounded-full bg-amber-400 px-3 py-1 text-[11px] font-extrabold text-neutral-950 transition-colors hover:bg-amber-300"
                >
                  {/christmas/i.test(siteSettings.promoCtaLabel || '')
                    ? DEFAULT_SITE_SETTINGS.promoCtaLabel
                    : siteSettings.promoCtaLabel}
                </a>
                <button
                  type="button"
                  onClick={() => handleOpenListModal('free', true)}
                  className="cursor-pointer rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-bold text-white transition-colors hover:bg-white/20"
                >
                  List New Year Cakes Free
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Programmatic City / Locality × Category Local SEO Directory Banner */}
        {seoDirectoryRoute && (
          <div id="seo-directory-top">
            <CityCategorySeoBanner
              route={seoDirectoryRoute}
              matchingCount={filteredVendors.length}
              isLoading={!cloudVendorsLoaded}
              matchingVendors={filteredVendors}
              allActiveVendors={activeNonDemoVendors}
              currency={currency}
              onNavigateSeoPath={handleNavigateSeoPath}
              onClearRoute={handleClearSeoRoute}
              onOpenEventRequest={() => setEventRequestModalOpen(true)}
              onOpenListBusiness={() => handleOpenListModal('free')}
            />
          </div>
        )}

        {/* 1. EXACT PREMIUM HERO FROM WWW.FINDMYBITES.COM — hidden on focused category/locality pages */}
        {!seoDirectoryRoute && (
        <>
        <section className="relative overflow-hidden border-b border-border bg-[#1B110B]">
          <div className="absolute inset-0">
            {!heroImgFailed ? (
              <img
                src={hero.image}
                alt=""
                aria-hidden="true"
                width={1600}
                height={900}
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover opacity-60"
              />
            ) : (
              <div
                className={`h-full w-full bg-gradient-to-br ${
                  ecosystem === 'FINDMYBITES'
                    ? 'from-[#3A2116] via-[#26150E] to-[#170C07]'
                    : 'from-[#361630] via-[#241023] to-[#150914]'
                }`}
              />
            )}
            <div
              className={`absolute inset-0 ${
                ecosystem === 'FINDMYBITES'
                  ? 'bg-gradient-to-b from-[#1A0F0A]/75 via-[#22140D]/68 to-[#170D08]/95'
                  : 'bg-gradient-to-b from-[#200C1C]/75 via-[#261023]/68 to-[#160814]/95'
              }`}
            />
          </div>

          <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24 xl:max-w-7xl">
            <div className="mx-auto max-w-4xl text-center xl:grid xl:max-w-none xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start xl:gap-10 xl:text-left">
              <div className="pointer-events-none mx-auto mb-5 flex w-[140px] flex-col items-center select-none xl:order-2 xl:mx-0 xl:mb-0 xl:mt-1 xl:w-[300px]">
                <div className="animate-hero-cake-float grid w-full place-items-center">
                  <img
                    src={floatingCakeImg}
                    alt=""
                    aria-hidden={ecosystem !== 'FINDMYBITES'}
                    width={620}
                    height={700}
                    loading="eager"
                    decoding="async"
                    className={`col-start-1 row-start-1 block h-auto w-full object-contain transition-opacity duration-500 ease-in-out ${
                      ecosystem === 'FINDMYBITES' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  <img
                    src={floatingEventsDjImg}
                    alt="Party decor and DJ setup in Hyderabad"
                    aria-hidden={ecosystem !== 'PIMPMYPARTY'}
                    width={620}
                    height={620}
                    loading="eager"
                    decoding="async"
                    className={`col-start-1 row-start-1 block h-auto w-full object-contain transition-opacity duration-500 ease-in-out ${
                      ecosystem === 'PIMPMYPARTY' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="animate-hero-cake-shadow -mt-1.5 block h-4 w-[70%] rounded-full bg-black/45 blur-md xl:-mt-2 xl:h-6 xl:blur-lg"
                />
              </div>

              <div className="xl:order-1">
                <p
                  className={`text-xs font-semibold tracking-[0.16em] uppercase ${
                    ecosystem === 'FINDMYBITES' ? 'text-[#D3E39A]' : 'text-[#F6C2E8]'
                  }`}
                >
                  {hero.eyebrow}
                </p>

                {seoDirectoryRoute ||
                resolvedActiveVendor ||
                resolvedBioVendor ||
                forBakersOpen ||
                cookiesPageOpen ||
                snackBoxesPageOpen ||
                boxAndBiteOpen ? (
                  <h2
                    className="mx-auto mt-4 max-w-4xl text-3xl font-bold leading-[1.08] tracking-tight text-[#FFFBF5] sm:text-5xl lg:text-[3.75rem] xl:mx-0"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    {hero.headlineLead}{' '}
                    <span
                      className={`italic font-medium ${
                        ecosystem === 'FINDMYBITES' ? 'text-[#EBD4AF]' : 'text-[#F7C5EA]'
                      }`}
                    >
                      {hero.headlineAccent}
                    </span>
                  </h2>
                ) : (
                  <h1
                    className="mx-auto mt-4 max-w-4xl text-3xl font-bold leading-[1.08] tracking-tight text-[#FFFBF5] sm:text-5xl lg:text-[3.75rem] xl:mx-0"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    {hero.headlineLead}{' '}
                    <span
                      className={`italic font-medium ${
                        ecosystem === 'FINDMYBITES' ? 'text-[#EBD4AF]' : 'text-[#F7C5EA]'
                      }`}
                    >
                      {hero.headlineAccent}
                    </span>
                  </h1>
                )}

                <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#F2E6DA]/85 sm:text-lg xl:mx-0">
                  {hero.subtitle}
                </p>

                {/* Refined Warm-Ivory Search Bar */}
                <form onSubmit={handleHeroSearch} className="mx-auto mt-8 max-w-3xl xl:mx-0">
                  <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[#F0E3D5]/25 bg-[#FFFDF9]/96 p-2 shadow-[0_24px_48px_-16px_rgba(10,5,2,0.55)] backdrop-blur-xl sm:grid-cols-2 lg:flex lg:flex-row lg:items-center dark:border-white/15 dark:bg-[#1C1613]/96">
                    <div className="relative sm:col-span-2 lg:flex-1">
                      <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#7B6457] dark:text-[#A9968A]"
                        aria-hidden="true"
                      />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={hero.searchPlaceholder}
                        aria-label="Search vendors"
                        className="h-12 w-full rounded-xl bg-transparent pl-10 pr-3 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none"
                      />
                    </div>

                    <div className="relative border-t border-border/60 lg:border-l lg:border-t-0">
                      <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        aria-label="Select category"
                        className="h-12 w-full appearance-none rounded-xl bg-transparent px-3 pr-8 text-sm font-medium text-foreground focus:outline-none lg:w-44"
                      >
                        <option value="All">All categories</option>
                        {ecoCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="relative border-t border-border/60 sm:border-l lg:border-t-0">
                      <MapPin
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        value={locationQuery}
                        onChange={(e) => setLocationQuery(e.target.value)}
                        placeholder="Area / City"
                        aria-label="Area or City"
                        className="h-12 w-full rounded-xl bg-transparent pl-9 pr-3 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none lg:w-36"
                      />
                    </div>

                    <button
                      type="submit"
                      className="inline-flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover sm:col-span-2 lg:px-7 whitespace-nowrap"
                    >
                      <Search className="size-4" aria-hidden="true" />
                      <span>Search</span>
                    </button>
                  </div>

                  {/* Hero Quick Actions — One-tap New Year Cakes CTA above the fold on mobile & desktop */}
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 text-xs font-semibold text-[#F5EBE1] xl:justify-start">
                    <a
                      href="/hyderabad/new-year-cakes"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        handleNavigateSeoPath('/hyderabad/new-year-cakes');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 font-extrabold text-neutral-950 shadow-sm transition-colors hover:bg-amber-300 whitespace-nowrap"
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Explore New Year Cakes
                    </a>
                    <button
                      type="button"
                      onClick={openCookiesPage}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-[#FFFBF5] backdrop-blur-sm transition-colors hover:border-[#EBD4AF]/50 hover:bg-white/15 whitespace-nowrap"
                    >
                      <Cookie className="size-3.5 text-[#EBD4AF]" aria-hidden="true" />
                      Build Cookie Box
                    </button>
                    <button
                      type="button"
                      onClick={openSnackBoxesPage}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-[#FFFBF5] backdrop-blur-sm transition-colors hover:border-[#EBD4AF]/50 hover:bg-white/15 whitespace-nowrap"
                    >
                      <Package className="size-3.5 text-[#EBD4AF]" aria-hidden="true" />
                      Build Snack Box
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Clean Hairline-Divided Editorial Metrics Strip */}
            {cloudVendorsLoaded ? (
              <div className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-8 gap-y-4 border-t border-white/15 pt-6">
                {heroStats.map((s) => (
                  <div key={s.label} className="text-center">
                    <p
                      className="text-2xl font-bold leading-none tabular-nums text-[#FFFBF5] sm:text-[1.7rem]"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      {s.value.toLocaleString()}
                      {s.suffix}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-[#D8C7B8]/80">{s.label}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="mx-auto mt-10 flex max-w-2xl items-center justify-center gap-8 border-t border-white/15 pt-6"
                aria-busy="true"
              >
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-10 w-24 rounded-lg bg-white/10 animate-pulse"
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 1A. INTERACTIVE QR LOYALTY, STAMP CARDS, SCRATCH CARDS & AI DIGITAL MENU SHOWCASE */}
        {loyaltyModuleEnabled && (
          <Suspense fallback={null}>
            <QrLoyaltyShowcaseSection
              onLaunchLoyalty={() => {
                if (authUser) {
                  setDashboardInitialTab('loyalty');
                  setDashboardOpen(true);
                } else {
                  handleOpenListModal('free');
                }
              }}
              onOpenWallet={() => openWallet()}
              onOpenDiscover={openDiscover}
              onOpenHowItWorks={openHowItWorks}
            />
          </Suspense>
        )}

        {/* 1B. CHRISTMAS SPOTLIGHT (code-split) */}
        <Suspense fallback={null}>
          <ChristmasSpotlightSection
            vendors={activeNonDemoVendors}
            currency={currency}
            christmasDishes={activeChristmasDishes}
            isHyderabadEligible={isHyderabadEligible}
            selectedCountry={selectedCountry}
            selectedState={selectedState}
            selectedCity={activeSelectedCity}
            openDinnerSignal={openDinnerSignal}
            canEditVendor={canEditVendor}
            recentlySharedVendorId={recentlySharedVendorId}
            siteSettings={siteSettings}
            onSelectVendor={setActiveVendor}
            onEditVendor={handleEditStorefront}
            onShareVendor={setShareVendor}
            onOpenChristmasListModal={() => handleOpenListModal('free', true)}
            onTrackWhatsAppClick={trackWhatsAppClick}
            onGetQuote={(v, prefillItem) =>
              setLeadQuoteTarget({
                vendor: v,
                initialItem: prefillItem || 'New Year Cake Enquiry — please confirm New Year availability',
              })
            }
            onOpenNewYearPage={() => handleNavigateSeoPath('/hyderabad/new-year-cakes')}
            onOpenChristmasPage={() => handleNavigateSeoPath('/hyderabad/christmas-cakes')}
            onNotify={setNotice}
          />
        </Suspense>

        {/* 2. EDITORIAL TRUST PROMISE BAND & INTERACTIVE BOX BUILDERS */}
        <section
          className="border-b border-[#E8DED3] bg-[#FAF6F1] dark:border-border dark:bg-[#14110F]"
          aria-label="Platform highlights and interactive box builders"
        >
          <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
              {TRUST_ITEMS.map((item) => (
                <div key={item.label} className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#2C1D16] dark:text-[#F6EFE8]">
                    {item.label}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#7A6254] dark:text-[#A39287]">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>

            {/* Tactile Interactive Box Builders Entry Band */}
            <div className="mt-7 grid grid-cols-1 gap-4 border-t border-[#E6DACB] pt-7 md:grid-cols-2 dark:border-border">
              <button
                type="button"
                onClick={openCookiesPage}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#4D3226] bg-[#2C1A13] p-6 text-left text-[#FAF4EA] shadow-[0_14px_30px_-14px_rgba(24,12,6,0.55)] transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div>
                  <LetterTileStrip text="COOKIE BOX" size="sm" tone="cream" />
                  <h3
                    className="mt-3 text-2xl font-bold leading-snug text-[#FFF8F0]"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Compose your own warm cookie box
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#CEB9AA]">
                    Pick 4, 6, or 12 flavors from a local baker, drop them into your 3D box, add a
                    satin gift ribbon, and order directly.
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#C8DB82] transition-transform group-hover:translate-x-0.5">
                  Build a Cookie Box
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={openSnackBoxesPage}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E2D3C0] bg-[#FFFBF5] p-6 text-left text-[#2B1F16] shadow-[0_10px_24px_-14px_rgba(44,24,16,0.18)] transition-transform duration-150 hover:-translate-y-0.5 dark:border-[#342A23] dark:bg-[#1E1915] dark:text-[#F6EFE7]"
              >
                <div>
                  <LetterTileStrip text="SNACK BOX" size="sm" tone="matcha" />
                  <h3
                    className="mt-3 text-2xl font-bold leading-snug text-[#2B1F16] dark:text-[#FFF8F0]"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Pack a custom party &amp; office snack box
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#725B4A] dark:text-[#B5A394]">
                    Fill 4, 6, or 8 compartments with muffins, brownies, jars, and drinks for
                    meetings, birthdays, and gifting.
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#5A3927] transition-transform group-hover:translate-x-0.5 dark:text-[#E8CCA9]">
                  Build a Snack Box
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>

            {/* Quick Planning Shortcuts & Hyderabad Neighborhoods (moved below hero) */}
            <div className="mt-7 flex flex-col gap-3 border-t border-[#E6DACB] pt-6 dark:border-border">
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-semibold text-[#5A3927] dark:text-[#E6D7C8]">
                <button
                  type="button"
                  onClick={handleNearMe}
                  className={`inline-flex cursor-pointer items-center gap-1.5 py-1 transition-colors whitespace-nowrap ${
                    userCoords
                      ? 'text-brand underline underline-offset-4'
                      : 'hover:text-brand'
                  }`}
                >
                  <Navigation className="size-3.5" aria-hidden="true" />
                  {userCoords ? `Near Me · ${userCoords.label}` : 'Near Me'}
                </button>
                <span className="text-[#C8B9AA] dark:text-white/20" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCountry('India');
                    setSelectedState('Telangana');
                    setCurrency('INR');
                    setOpenDinnerSignal((s) => s + 1);
                    document
                      .getElementById('new-year-special')
                      ?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 py-1 transition-colors hover:text-brand whitespace-nowrap"
                >
                  New Year Catering
                </button>
                <span className="text-[#C8B9AA] dark:text-white/20" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setAiPlannerOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 py-1 transition-colors hover:text-brand whitespace-nowrap"
                >
                  AI Event Planner
                </button>
                <span className="text-[#C8B9AA] dark:text-white/20" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setEventRequestModalOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 py-1 transition-colors hover:text-brand whitespace-nowrap"
                >
                  Post Request
                  {myEventRequests.length > 0 && (
                    <span className="font-mono text-[11px] font-bold text-brand">
                      ({myEventRequests.length})
                    </span>
                  )}
                </button>
                {loyaltyModuleEnabled && (
                  <>
                    <span className="text-[#C8B9AA] dark:text-white/20" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={openDiscover}
                      className="inline-flex cursor-pointer items-center gap-1.5 py-1 transition-colors hover:text-brand whitespace-nowrap"
                    >
                      Cafes &amp; Rewards
                    </button>
                  </>
                )}
                <span className="text-[#C8B9AA] dark:text-white/20" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleOpenListModal('free')}
                  className="inline-flex cursor-pointer items-center gap-1.5 py-1 font-bold text-brand underline underline-offset-4 transition-colors hover:text-brand-hover whitespace-nowrap"
                >
                  List Your Business Free
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#7A6254] dark:text-[#B5A394]">
                <span className="font-semibold text-[#5A3927] dark:text-[#E6D7C8]">Hyderabad:</span>
                {(POPULAR_LOCALITIES_BY_CITY.hyderabad || []).map((areaName) => {
                  const isActiveArea =
                    locationQuery.trim().toLowerCase() === areaName.toLowerCase();
                  return (
                    <button
                      key={areaName}
                      type="button"
                      onClick={() => {
                        setSelectedCountry('India');
                        setSelectedState('Telangana');
                        setCurrency('INR');
                        setLocationQuery(isActiveArea ? '' : areaName);
                        setUserCoords({
                          lat: DEFAULT_LAUNCH_LOCATION.lat,
                          lng: DEFAULT_LAUNCH_LOCATION.lng,
                          label: `${areaName}, Hyderabad`,
                          country: 'India',
                        });
                        document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={`cursor-pointer py-0.5 transition-colors whitespace-nowrap ${
                        isActiveArea
                          ? 'font-bold text-brand underline underline-offset-4'
                          : 'hover:text-[#2C1D16] hover:underline hover:underline-offset-4 dark:hover:text-white'
                      }`}
                    >
                      {areaName}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setLocationPickerOpen(true)}
                  className="cursor-pointer font-semibold text-brand transition-colors hover:text-brand-hover whitespace-nowrap"
                >
                  + Other Cities
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2B. BOX & BITE CORPORATE GIFTING SUB-BRAND SHOWCASE */}
        <section
          aria-label="BOX & BITE Corporate Food Gifting"
          className="border-b py-10 sm:py-12"
          style={{
            backgroundColor: BOX_AND_BITE_CONFIG.colors.cream,
            borderColor: BOX_AND_BITE_CONFIG.colors.hairline,
            color: BOX_AND_BITE_CONFIG.colors.chocolate,
          }}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              className="grid grid-cols-1 items-center gap-8 overflow-hidden rounded-2xl border p-6 sm:p-8 lg:grid-cols-12"
              style={{
                backgroundColor: BOX_AND_BITE_CONFIG.colors.beige,
                borderColor: BOX_AND_BITE_CONFIG.colors.hairline,
              }}
            >
              <div className="lg:col-span-7">
                <p
                  className="text-xs font-semibold uppercase tracking-[0.18em]"
                  style={{ color: BOX_AND_BITE_CONFIG.colors.olive }}
                >
                  {BOX_AND_BITE_CONFIG.subBrandDescriptor} · {BOX_AND_BITE_CONFIG.tagline}
                </p>
                <h2
                  className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {BOX_AND_BITE_CONFIG.brandName} — Upscale Indian Corporate Gifting
                </h2>
                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed opacity-85">
                  {BOX_AND_BITE_CONFIG.heroSupportingCopy} Custom logo belly sleeves, satin ribbons,
                  boardroom meals, interactive Build-Your-Own-Box, and pan-India dispatch.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => openBoxAndBite('top')}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold tracking-wider transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: BOX_AND_BITE_CONFIG.colors.chocolate,
                      color: BOX_AND_BITE_CONFIG.colors.cream,
                    }}
                  >
                    Explore {BOX_AND_BITE_CONFIG.brandName}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openBoxAndBite('builder')}
                    className="cursor-pointer rounded-lg border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap"
                    style={{
                      borderColor: BOX_AND_BITE_CONFIG.colors.chocolate,
                      color: BOX_AND_BITE_CONFIG.colors.chocolate,
                    }}
                  >
                    Build a Custom Corporate Box
                  </button>
                  <button
                    type="button"
                    onClick={() => openBoxAndBite('quote')}
                    className="cursor-pointer px-2 py-2.5 text-xs font-semibold underline opacity-85 hover:opacity-100 whitespace-nowrap"
                  >
                    Request a Corporate Quote
                  </button>
                </div>
              </div>
              <div className="lg:col-span-5">
                <div
                  onClick={() => openBoxAndBite('top')}
                  className="aspect-[16/9] w-full cursor-pointer overflow-hidden rounded-xl border shadow-sm"
                  style={{ borderColor: BOX_AND_BITE_CONFIG.colors.hairline }}
                >
                  <img
                    src={BOXBITE_IMAGES.heroEditorial}
                    alt="BOX & BITE corporate food gift box packaging"
                    width={640}
                    height={360}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                  />
                </div>
              </div>

              {/* Corporate Gifting Marketplace & Vendor Invite Strip */}
              <div
                id="corporate-gifting-hub"
                className="lg:col-span-12 mt-2 scroll-mt-24 border-t pt-6"
                style={{ borderColor: BOX_AND_BITE_CONFIG.colors.hairline }}
              >
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="max-w-3xl">
                    <p
                      className="text-[11px] font-bold uppercase tracking-[0.16em]"
                      style={{ color: BOX_AND_BITE_CONFIG.colors.olive }}
                    >
                      New Marketplace Category · Now Inviting Gifting Vendors
                    </p>
                    <h3
                      className="mt-1 text-xl font-semibold sm:text-2xl"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      Corporate Gifting &amp; Custom Branded Merchandise
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed opacity-85 sm:text-sm">
                      List or order custom-printed mugs, laser-engraved vacuum flasks, 3-in-1 &amp;
                      5-in-1 executive gift sets, diaries &amp; metal pens, logo T-shirts, 3D
                      crystal photo keepsakes, and employee welcome kits.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {[
                        'Corporate Gift Sets (3-in-1 / 5-in-1)',
                        'Sublimation Mugs & Bottles',
                        'Laser Engraved Pens & Diaries',
                        'Custom Logo T-Shirts',
                        'Crystal & Photo Keepsakes',
                        'Employee Welcome Kits',
                      ].map((item) => (
                        <span
                          key={item}
                          className="rounded-md border px-2.5 py-1 text-[11px] font-semibold"
                          style={{
                            borderColor: BOX_AND_BITE_CONFIG.colors.hairline,
                            backgroundColor: 'rgba(255,255,255,0.65)',
                          }}
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEcosystem('FINDMYBITES');
                        setSelectedCategory('Corporate Gifting');
                        document
                          .getElementById('vendors')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap"
                      style={{
                        borderColor: BOX_AND_BITE_CONFIG.colors.chocolate,
                        color: BOX_AND_BITE_CONFIG.colors.chocolate,
                      }}
                    >
                      Browse Corporate Gifting
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenListModal('free', false, 'Corporate Gifting')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover whitespace-nowrap"
                    >
                      List as Gifting Vendor (Free)
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        'Hi! We launched the Corporate Gifting category on FindMyBites Hyderabad for custom mugs, engraved bottles, diaries & pens, logo T-shirts, 3-in-1/5-in-1 gift sets, crystal frames & employee welcome kits. List your gifting catalog for FREE (0% commission on WhatsApp orders): https://www.findmybites.com/category/corporate-gifting'
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
                    >
                      <MessageCircle className="size-3.5" aria-hidden="true" />
                      Invite Gifting Vendor
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. BROWSE BY CATEGORY (4:5 visual cards matching CategoriesSection) */}
        <section id="categories" className="border-b border-border bg-background">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wide text-brand">
                  Browse by category
                </p>
                <h2
                  className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {categoryTab === 'all'
                    ? `All ${CATEGORY_CARDS.length} FindMyBites & PimpMyParty categories`
                    : ecosystem === 'FINDMYBITES'
                      ? `${FOOD_CATEGORIES.length} FindMyBites food, beverage & gifting categories`
                      : '12 PimpMyParty decor, venue & entertainment categories'}
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  {categoryTab === 'all'
                    ? 'Everything from wedding cakes, live chaat counters, mithai & mocktail bars to balloon decor, venues, 360 photo booths & cold fireworks.'
                    : ecosystem === 'FINDMYBITES'
                      ? 'Every culinary category for weddings, birthdays, corporate events and house parties — click any category to browse local vendors.'
                      : 'Every decor, entertainment, venue, lighting and hospitality category to make any celebration unforgettable.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-muted p-1 self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleChangeEcosystem('FINDMYBITES');
                    setCategoryTab('eco');
                  }}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    categoryTab === 'eco' && ecosystem === 'FINDMYBITES'
                      ? 'bg-[#ef6c22] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  FindMyBites (12)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleChangeEcosystem('PIMPMYPARTY');
                    setCategoryTab('eco');
                  }}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    categoryTab === 'eco' && ecosystem === 'PIMPMYPARTY'
                      ? 'bg-[#db2fb2] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  PimpMyParty (12)
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryTab('all')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    categoryTab === 'all'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All 24
                </button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {displayedCategoryCards.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    jumpToCategory(cat.id, cat.ecosystem === 'food' ? 'FINDMYBITES' : 'PIMPMYPARTY')
                  }
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-border hover:shadow-lg"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-muted">
                    <img
                      src={cat.image}
                      alt={cat.label}
                      width={240}
                      height={300}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                    <div
                      className={`absolute left-3 top-3 grid size-8 place-items-center rounded-xl text-white backdrop-blur-md ${
                        cat.ecosystem === 'food' ? 'bg-[#ef6c22]/85' : 'bg-[#db2fb2]/85'
                      }`}
                    >
                      {cat.ecosystem === 'food' ? (
                        <UtensilsCrossed className="size-4" aria-hidden="true" />
                      ) : (
                        <PartyPopper className="size-4" aria-hidden="true" />
                      )}
                    </div>
                    {cloudVendorsLoaded ? (
                      <div className="absolute right-3 top-3 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-md">
                        {cat.count} {cat.count === 1 ? 'vendor' : 'vendors'}
                      </div>
                    ) : (
                      <div className="absolute right-3 top-3 h-5 w-14 rounded-full bg-black/40 animate-pulse backdrop-blur-md" />
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-3">
                      <p className="text-sm font-bold leading-tight text-white">{cat.label}</p>
                      <p className="mt-1 line-clamp-1 text-[11px] text-white/80">{cat.subtitle}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="truncate text-xs text-muted-foreground">
                      {cat.ecosystem === 'food' ? 'FindMyBites' : 'PimpMyParty'}
                    </span>
                    <ArrowUpRight
                      className="size-3.5 text-muted-foreground transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              ))}

              {/* Final CTA Card for Unlisted Categories */}
              <button
                type="button"
                onClick={() => handleOpenListModal('free')}
                className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/40 p-5 text-center transition-all duration-300 hover:-translate-y-1 hover:border-brand hover:bg-brand-soft hover:shadow-md"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-brand text-brand-foreground shadow-sm transition-transform group-hover:scale-105">
                  <Plus className="size-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-extrabold text-foreground">
                  Your category here?
                </p>
                <p className="mt-1 text-xs font-semibold text-brand">
                  List your store free
                </p>
              </button>
            </div>
          </div>
        </section>

        {/* 4. TOP PAID SPOTLIGHT PARTNERS */}
        {featuredVendors.length > 0 && (
          <section id="featured" className="border-b border-border bg-muted/30">
            <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-brand">
                    Top Listed Paid Partners
                  </p>
                  <h2
                    className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    {ecosystem === 'FINDMYBITES'
                      ? 'Spotlight food & catering vendors'
                      : 'Spotlight decor & event partners'}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                    Business Plan partners rank above Free listings with Online Ordering &amp; UPI
                    checkout — open their storefront or request a quote.
                  </p>
                </div>
                {razorpayLive ? (
                  <button
                    type="button"
                    onClick={() => handleOpenListModal('business')}
                    className="cursor-pointer self-start text-xs font-bold text-brand hover:underline sm:self-auto whitespace-nowrap"
                  >
                    Want top placement + online ordering? Upgrade to Business →
                  </button>
                ) : (
                  <a
                    href={foundingWaitlistHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start text-xs font-bold text-[#25D366] hover:underline sm:self-auto whitespace-nowrap"
                  >
                    Join the Founding Vendor waitlist →
                  </a>
                )}
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {featuredVendors.map((vendor) => (
                  <VendorCard
                    key={`feat-${vendor.id}`}
                    vendor={vendor}
                    currency={currency}
                    isSaved={savedIds.includes(vendor.id)}
                    isRecentlyShared={recentlySharedVendorId === vendor.id}
                    distanceKm={
                      userCoords
                        ? computeReliableDistanceKm(userCoords, vendor)
                        : null
                    }
                    browsingState={selectedState !== 'All' ? selectedState : undefined}
                    browsingCity={activeSelectedCity}
                    canEdit={canEditVendor(vendor)}
                    onToggleSave={toggleSave}
                    onSelect={setActiveVendor}
                    onEdit={handleEditStorefront}
                    onShare={setShareVendor}
                    leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                    onGetQuote={(v) => setLeadQuoteTarget({ vendor: v, initialItem: v.category })}
                  />
                ))}
              </div>
            </div>
          </section>
        )}
        </>
        )}

        {/* 5. THE MARKETPLACE + INSTANT NEAR ME DISCOVERY BAR */}
        <section id="explore" className="border-b border-border bg-background">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wide text-brand">
                  {userCoords ? `Near Me · ${userCoords.label}` : 'The marketplace'}
                </p>
                <h2
                  className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {userCoords
                    ? `All food & event vendors near ${userCoords.label}`
                    : 'Explore vendors across 6 launch countries'}
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  Paid monthly SaaS partners appear first, followed by Free listings. Verified means
                  identity &amp; menu confirmed by FindMyBites; unclaimed listings are clearly
                  labelled. Click any card to open the vendor&apos;s one-page website or request a
                  quote.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={openShop}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
                >
                  <ShoppingBag className="size-3.5" aria-hidden="true" />
                  Shop All Products
                </button>
                <button
                  type="button"
                  onClick={() => setEventRequestModalOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand/40 bg-brand-soft px-3 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                >
                  <Megaphone className="size-3.5" aria-hidden="true" />
                  Post Event Request
                  {myEventRequests.length > 0 && (
                    <span className="rounded-full bg-brand px-1.5 py-0.5 font-mono text-[10px] text-brand-foreground">
                      {myEventRequests.length}
                    </span>
                  )}
                </button>
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {cloudVendorsLoaded
                    ? `${filteredVendors.length} ${filteredVendors.length === 1 ? 'vendor' : 'vendors'}`
                    : 'Loading…'}
                </span>
                <select
                  aria-label="Currency selector"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="max-w-full min-w-0 cursor-pointer rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                >
                  {Object.values(CURRENCIES).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol.trim()})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort vendors"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="max-w-full min-w-0 cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
                >
                  <option value="featured">Sort: Paid on Top</option>
                  {userCoords && <option value="nearest">Sort: Near Me (Paid first)</option>}
                  <option value="rating">Sort: Customer reviews</option>
                  <option value="price-asc">Sort: Price low to high</option>
                </select>
              </div>
            </div>

            {/* Country -> State/Province -> City Near Me Location Bar */}
            <div className="mt-6 rounded-2xl border border-brand-border bg-brand-soft/40 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLocationPickerOpen(true)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                      userCoords
                        ? 'bg-[#25D366] text-white hover:bg-[#1ebe5d]'
                        : 'bg-brand text-brand-foreground hover:bg-brand-hover'
                    }`}
                  >
                    <Navigation className="size-3.5" aria-hidden="true" />
                    {userCoords ? `Location: ${userCoords.label} (Change)` : 'Choose State & City'}
                  </button>

                  {/* Quick Country dropdown */}
                  <select
                    aria-label="Filter by country"
                    value={selectedCountry}
                    onChange={(e) => handleCountrySelect(e.target.value as LaunchCountry)}
                    className="max-w-full min-w-0 cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                  >
                    {(['All', 'India'] as const).map((c) => (
                      <option key={c} value={c}>
                        {c === 'All' ? 'All of India' : c}
                      </option>
                    ))}
                  </select>

                  {/* Dynamic State / Emirate / Province dropdown */}
                  {selectedCountry !== 'All' && (
                    <select
                      aria-label={`Filter by ${COUNTRY_REGION_LABEL[selectedCountry]}`}
                      value={selectedState}
                      onChange={(e) => handleStateSelect(e.target.value)}
                      className="max-w-full min-w-0 cursor-pointer rounded-full border border-brand bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                    >
                      <option value="All">
                        All {COUNTRY_REGION_LABEL[selectedCountry]}s in {selectedCountry}
                      </option>
                      {availableStates.map((st) => (
                        <option key={st.name} value={st.name}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {userCoords && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserCoords(null);
                        setSelectedState('All');
                        setNearMeRadiusKm(0);
                        setSortBy('featured');
                      }}
                      className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
                    >
                      Clear location
                    </button>
                  )}
                </div>

                {userCoords && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-muted-foreground">Radius:</span>
                    {([0, 15, 35, 100] as const).map((km) => (
                      <button
                        key={km}
                        type="button"
                        onClick={() => setNearMeRadiusKm(km)}
                        className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                          nearMeRadiusKm === km
                            ? 'border-brand bg-brand text-brand-foreground'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {km === 0 ? 'All in State' : `${km} km`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Dietary, Halal & Occasion Quick Filters */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-brand-border/60 pt-3">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Quick filters:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedQuickTag('All')}
                  className={`min-h-[44px] cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 sm:py-1 ${
                    selectedQuickTag === 'All'
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All
                </button>
                {QUICK_FILTER_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setSelectedQuickTag((prev) => (prev === tag ? 'All' : tag))
                    }
                    className={`min-h-[44px] cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 sm:py-1 ${
                      selectedQuickTag === tag
                        ? 'border-brand bg-brand text-brand-foreground'
                        : 'border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile & iPad collapsible Filters toggle so vendors show immediately without scrolling past sidebar */}
            <div className="mt-6 flex items-center justify-between gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-bold text-foreground shadow-xs hover:border-brand"
              >
                <SlidersHorizontal className="size-4 text-brand" aria-hidden="true" />
                {mobileFiltersOpen ? 'Hide Filters & Categories' : 'Filters & Categories'}
                {selectedCategory !== 'All' && (
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                    {selectedCategory}
                  </span>
                )}
              </button>
              <span className="text-xs font-semibold text-muted-foreground">
                {cloudVendorsLoaded
                  ? `${filteredVendors.length} ${filteredVendors.length === 1 ? 'store' : 'stores'}${
                      selectedCountry !== 'All' ? ` · ${selectedCountry}` : ''
                    }`
                  : 'Loading stores…'}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-8 lg:mt-8 lg:grid-cols-12">
              {/* Left Filter Sidebar (collapsible on mobile/iPad, always visible on desktop) */}
              <aside
                className={`${mobileFiltersOpen ? 'block' : 'hidden'} h-fit space-y-6 rounded-2xl border border-border bg-card p-5 lg:col-span-3 lg:block`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-foreground">Filters</h3>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="cursor-pointer text-xs font-semibold text-brand hover:underline"
                    >
                      Reset all
                    </button>
                  )}
                </div>

                {/* Scope toggle: Food + Events together when Near Me */}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Marketplace View
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setNearMeAllEcosystems(true);
                        setSelectedCategory('All');
                      }}
                      className={`cursor-pointer rounded-md py-1.5 transition-colors ${
                        nearMeAllEcosystems
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeEcosystem('FINDMYBITES')}
                      className={`cursor-pointer rounded-md py-1.5 transition-colors ${
                        !nearMeAllEcosystems && ecosystem === 'FINDMYBITES'
                          ? 'bg-[#ef6c22] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Food
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeEcosystem('PIMPMYPARTY')}
                      className={`cursor-pointer rounded-md py-1.5 transition-colors ${
                        !nearMeAllEcosystems && ecosystem === 'PIMPMYPARTY'
                          ? 'bg-[#db2fb2] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Events
                    </button>
                  </div>
                </div>

                <div className="border-t border-border pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Categories ({sidebarCategories.length})
                  </p>
                  <div className="mt-2.5 flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('All');
                        setMobileFiltersOpen(false);
                      }}
                      className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                        selectedCategory === 'All'
                          ? 'bg-brand-soft font-semibold text-brand-soft-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      }`}
                    >
                      <span>All categories</span>
                      <span className="font-mono tabular-nums">
                        {cloudVendorsLoaded ? `(${sidebarCategoryCounts.total})` : '…'}
                      </span>
                    </button>
                    {sidebarCategories.map((cat) => {
                      const count = sidebarCategoryCounts.map.get(cat) ?? 0;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setSelectedCategory(cat);
                            setMobileFiltersOpen(false);
                          }}
                          className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                            selectedCategory === cat
                              ? 'bg-brand-soft font-semibold text-brand-soft-foreground'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                          }`}
                        >
                          <span>{cat}</span>
                          <span className="font-mono tabular-nums">
                            {cloudVendorsLoaded ? `(${count})` : '…'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 border-t border-border pt-5">
                  <div>
                    <label
                      htmlFor="sidebar-country"
                      className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      Launch Country
                    </label>
                    <select
                      id="sidebar-country"
                      value={selectedCountry}
                      onChange={(e) => handleCountrySelect(e.target.value as LaunchCountry)}
                      className="mt-2 w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
                    >
                      {(['All', 'India'] as const).map((c) => (
                        <option key={c} value={c}>
                          {c === 'All' ? 'All of India' : c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCountry !== 'All' && (
                    <div>
                      <label
                        htmlFor="sidebar-state"
                        className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {COUNTRY_REGION_LABEL[selectedCountry]}
                      </label>
                      <select
                        id="sidebar-state"
                        value={selectedState}
                        onChange={(e) => handleStateSelect(e.target.value)}
                        className="mt-1.5 w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
                      >
                        <option value="All">
                          All {COUNTRY_REGION_LABEL[selectedCountry]}s
                        </option>
                        {availableStates.map((st) => (
                          <option key={st.name} value={st.name}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="border-t border-border pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Listing Plan
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'paid', label: 'Paid Top' },
                        { id: 'free', label: 'Free' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedTierFilter(opt.id)}
                        className={`cursor-pointer rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                          selectedTierFilter === opt.id
                            ? 'border-brand bg-brand text-brand-foreground'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-border pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Price range
                  </p>
                  <div className="mt-2 grid grid-cols-5 gap-1">
                    {(['All', '$', '$$', '$$$', '$$$$'] as const).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setSelectedPrice(tier)}
                        className={`cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-semibold transition-colors ${
                          selectedPrice === tier
                            ? 'border-brand bg-brand text-brand-foreground'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {tier === 'All' ? 'Any' : tier}
                      </button>
                    ))}
                  </div>
                </div>

                {activeVendorPool.some((v) => v.reviewCount > 0 && v.rating > 0) && (
                  <div className="border-t border-border pt-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Minimum rating
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { label: 'Any', value: 0 },
                        { label: '4.5+', value: 4.5 },
                        { label: '4.8+', value: 4.8 },
                        { label: '4.9+', value: 4.9 },
                      ].map((r) => (
                        <button
                          key={r.label}
                          type="button"
                          onClick={() => setMinRating(r.value)}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            minRating === r.value
                              ? 'border-brand bg-brand text-brand-foreground'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* Main Marketplace Grid */}
              <div className="lg:col-span-9">
                {!cloudVendorsLoaded && filteredVendors.length === 0 ? (
                  <div
                    className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
                    aria-busy="true"
                  >
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs animate-pulse"
                      >
                        <div className="aspect-[16/10] w-full bg-muted" />
                        <div className="space-y-2.5 p-4">
                          <div className="h-4 w-3/4 rounded bg-muted" />
                          <div className="h-3 w-full rounded bg-muted" />
                          <div className="h-3 w-1/2 rounded bg-muted" />
                          <div className="mt-4 grid grid-cols-2 gap-2">
                            <div className="h-9 rounded-lg bg-muted" />
                            <div className="h-9 rounded-lg bg-muted" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredVendors.length === 0 ? (
                  <div className="space-y-8">
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
                      <h3 className="text-lg font-bold text-foreground">
                        {selectedCategory === 'Corporate Gifting'
                          ? 'Now Inviting Corporate Gifting Vendors in Hyderabad'
                          : seoDirectoryRoute?.localityName
                            ? `No active ${
                                seoDirectoryRoute.categoryEntry?.shortLabel?.toLowerCase() || 'vendors'
                              } listed in ${seoDirectoryRoute.localityName} yet`
                            : seoDirectoryRoute?.categoryEntry
                              ? `No confirmed ${
                                  seoDirectoryRoute.categoryEntry.shortLabel?.toLowerCase() ||
                                  seoDirectoryRoute.categoryEntry.category.toLowerCase()
                                } listed yet`
                              : 'No vendors found within these filters'}
                      </h3>
                      <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
                        {selectedCategory === 'Corporate Gifting'
                          ? 'Sell custom-printed mugs, laser-engraved bottles, office diaries & metal pens, logo T-shirts, crystal photo frames, 3-in-1/5-in-1 gift sets, or employee welcome kits? List your store for FREE with 0% commission on WhatsApp orders.'
                          : seoDirectoryRoute?.localityName && seoDirectoryRoute.cityEntry
                            ? cityElsewhereVendors.length > 0
                              ? `We do not have a confirmed baker in ${seoDirectoryRoute.localityName} yet. You can browse verified kitchens elsewhere in ${seoDirectoryRoute.cityEntry.city} below.`
                              : `Browse all ${seoDirectoryRoute.cityEntry.city} listings or list your bakery free.`
                            : 'Expand your Near Me radius to All, switch cities, or click Plan your Event to get matched with nearby options.'}
                      </p>
                      <div className="mt-5 flex flex-wrap justify-center gap-3">
                        {selectedCategory === 'Corporate Gifting' ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenListModal('free', false, 'Corporate Gifting')
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand px-5 py-2.5 text-xs font-bold text-brand-foreground shadow-xs hover:bg-brand-hover"
                            >
                              List Your Gifting Store Free
                              <ArrowRight className="size-3.5" aria-hidden="true" />
                            </button>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(
                                'Hi! We launched the Corporate Gifting category on FindMyBites Hyderabad for custom mugs, engraved bottles, diaries & pens, logo T-shirts, 3-in-1/5-in-1 gift sets, crystal frames & employee welcome kits. List your gifting catalog for FREE (0% commission on WhatsApp orders): https://www.findmybites.com/category/corporate-gifting'
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1ebe5d]"
                            >
                              <MessageCircle className="size-3.5" aria-hidden="true" />
                              Invite a Gifting Vendor
                            </a>
                            <button
                              type="button"
                              onClick={resetFilters}
                              className="cursor-pointer rounded-full border border-border bg-background px-5 py-2.5 text-xs font-semibold text-foreground hover:bg-accent"
                            >
                              View all categories
                            </button>
                          </>
                        ) : (
                          <>
                            {seoDirectoryRoute?.cityEntry ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleNavigateSeoPath(
                                    seoDirectoryRoute.categoryEntry
                                      ? `/${seoDirectoryRoute.cityEntry!.slug}/${seoDirectoryRoute.categoryEntry.slug}`
                                      : `/city/${seoDirectoryRoute.cityEntry!.slug}`
                                  )
                                }
                                className="cursor-pointer rounded-full bg-brand px-5 py-2 text-xs font-semibold text-brand-foreground"
                              >
                                Browse all {seoDirectoryRoute.cityEntry.city} listings
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={resetFilters}
                                className="cursor-pointer rounded-full bg-brand px-5 py-2 text-xs font-semibold text-brand-foreground"
                              >
                                Reset filters
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenListModal(
                                  'free',
                                  false,
                                  selectedCategory !== 'All' ? selectedCategory : undefined
                                )
                              }
                              className="cursor-pointer rounded-full border border-border bg-background px-5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                            >
                              Be the first, list free
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {cityElsewhereVendors.length > 0 && seoDirectoryRoute?.cityEntry && (
                      <div className="border-t border-border pt-6">
                        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-lg font-extrabold text-foreground">
                            {seoDirectoryRoute.categoryEntry?.marketplace === 'party'
                              ? `${
                                  seoDirectoryRoute.categoryEntry.shortLabel ||
                                  seoDirectoryRoute.categoryEntry.category
                                } elsewhere in ${seoDirectoryRoute.cityEntry.city}`
                              : `Bakers elsewhere in ${seoDirectoryRoute.cityEntry.city}`}{' '}
                            <span className="font-mono text-sm font-semibold text-muted-foreground">
                              ({cityElsewhereVendors.length})
                            </span>
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                          {cityElsewhereVendors.map((vendor) => (
                            <VendorCard
                              key={vendor.id}
                              vendor={vendor}
                              currency={currency}
                              isSaved={savedIds.includes(vendor.id)}
                              isRecentlyShared={recentlySharedVendorId === vendor.id}
                              distanceKm={
                                userCoords
                                  ? computeReliableDistanceKm(
                                      userCoords,
                                      vendor,
                                      seoDirectoryRoute.localitySlug
                                    )
                                  : null
                              }
                              browsingState={selectedState !== 'All' ? selectedState : undefined}
                              browsingCity={activeSelectedCity}
                              canEdit={canEditVendor(vendor)}
                              onToggleSave={toggleSave}
                              onSelect={setActiveVendor}
                              onEdit={handleEditStorefront}
                              onShare={setShareVendor}
                              onTrackWhatsAppClick={trackWhatsAppClick}
                              leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                              onGetQuote={(v) =>
                                setLeadQuoteTarget({ vendor: v, initialItem: v.category })
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : localityVendorSections && seoDirectoryRoute?.localityName ? (
                  <div className="space-y-8">
                    <div>
                      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-lg font-extrabold text-foreground">
                          {seoDirectoryRoute.categoryEntry?.shortLabel ||
                            seoDirectoryRoute.categoryEntry?.displayLabel ||
                            seoDirectoryRoute.categoryEntry?.category ||
                            'Vendors'}{' '}
                          in {seoDirectoryRoute.localityName}{' '}
                          <span className="font-mono text-sm font-semibold text-muted-foreground">
                            ({localityVendorSections.primary.length})
                          </span>
                        </h3>
                      </div>
                      {localityVendorSections.primary.length > 0 ? (
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                          {localityVendorSections.primary.map((vendor) => (
                            <VendorCard
                              key={vendor.id}
                              vendor={vendor}
                              currency={currency}
                              isSaved={savedIds.includes(vendor.id)}
                              isRecentlyShared={recentlySharedVendorId === vendor.id}
                              distanceKm={
                                userCoords
                                  ? computeReliableDistanceKm(
                                      userCoords,
                                      vendor,
                                      seoDirectoryRoute.localitySlug
                                    )
                                  : null
                              }
                              browsingState={selectedState !== 'All' ? selectedState : undefined}
                              browsingCity={activeSelectedCity}
                              canEdit={canEditVendor(vendor)}
                              onToggleSave={toggleSave}
                              onSelect={setActiveVendor}
                              onEdit={handleEditStorefront}
                              onShare={setShareVendor}
                              onTrackWhatsAppClick={trackWhatsAppClick}
                              leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                              onGetQuote={(v) =>
                                setLeadQuoteTarget({ vendor: v, initialItem: v.category })
                              }
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                          No vendors are currently located directly inside{' '}
                          {seoDirectoryRoute.localityName}. See nearby kitchens below that deliver
                          to {seoDirectoryRoute.localityName}.
                        </p>
                      )}
                    </div>

                    {localityVendorSections.delivery.length > 0 && (
                      <div className="border-t border-border pt-6">
                        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-lg font-extrabold text-foreground">
                            {seoDirectoryRoute.categoryEntry?.marketplace === 'party'
                              ? seoDirectoryRoute.categoryEntry.shortLabel ||
                                seoDirectoryRoute.categoryEntry.category
                              : 'Bakers'}{' '}
                            who deliver to {seoDirectoryRoute.localityName}{' '}
                            <span className="font-mono text-sm font-semibold text-muted-foreground">
                              ({localityVendorSections.delivery.length})
                            </span>
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                          {localityVendorSections.delivery.map((vendor) => (
                            <VendorCard
                              key={vendor.id}
                              vendor={vendor}
                              currency={currency}
                              isSaved={savedIds.includes(vendor.id)}
                              isRecentlyShared={recentlySharedVendorId === vendor.id}
                              distanceKm={
                                userCoords
                                  ? computeReliableDistanceKm(
                                      userCoords,
                                      vendor,
                                      seoDirectoryRoute.localitySlug
                                    )
                                  : null
                              }
                              browsingState={selectedState !== 'All' ? selectedState : undefined}
                              browsingCity={activeSelectedCity}
                              canEdit={canEditVendor(vendor)}
                              onToggleSave={toggleSave}
                              onSelect={setActiveVendor}
                              onEdit={handleEditStorefront}
                              onShare={setShareVendor}
                              onTrackWhatsAppClick={trackWhatsAppClick}
                              leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                              onGetQuote={(v) =>
                                setLeadQuoteTarget({ vendor: v, initialItem: v.category })
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : seoDirectoryRoute && !seoDirectoryRoute.cityEntry ? (
                  (() => {
                    const groups = new Map<string, Vendor[]>();
                    for (const v of filteredVendors) {
                      const cityLabel = isVendorInCity(v, 'hyderabad')
                        ? 'Hyderabad'
                        : normalizeLocationDisplay(v.city || 'Other Cities') || 'Other Cities';
                      const list = groups.get(cityLabel) || [];
                      list.push(v);
                      groups.set(cityLabel, list);
                    }
                    const sortedGroups = Array.from(groups.entries()).sort(([a], [b]) => {
                      if (a === 'Hyderabad') return -1;
                      if (b === 'Hyderabad') return 1;
                      return a.localeCompare(b);
                    });
                    const catHeading =
                      seoDirectoryRoute.categoryEntry?.shortLabel ||
                      seoDirectoryRoute.categoryEntry?.displayLabel ||
                      seoDirectoryRoute.categoryEntry?.category ||
                      'Vendors';
                    const hydHref = seoDirectoryRoute.categoryEntry
                      ? `/hyderabad/${seoDirectoryRoute.categoryEntry.slug}`
                      : null;

                    return (
                      <div className="space-y-8">
                        {hydHref && groups.has('Hyderabad') && sortedGroups.length > 1 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border bg-brand-soft/40 px-4 py-2.5 text-xs">
                            <span className="font-medium text-foreground">
                              Showing {catHeading.toLowerCase()} grouped by city across active locations.
                            </span>
                            <a
                              href={hydHref}
                              onClick={(e) => {
                                e.preventDefault();
                                handleNavigateSeoPath(hydHref);
                              }}
                              className="font-bold text-brand hover:underline"
                            >
                              Browse Hyderabad-only {catHeading} →
                            </a>
                          </div>
                        )}
                        {sortedGroups.map(([cityLabel, cityVendors]) => (
                          <div key={cityLabel}>
                            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                              <h3 className="text-lg font-extrabold text-foreground">
                                {catHeading} in {cityLabel}{' '}
                                <span className="font-mono text-sm font-semibold text-muted-foreground">
                                  ({cityVendors.length})
                                </span>
                              </h3>
                            </div>
                            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                              {cityVendors.map((vendor) => (
                                <VendorCard
                                  key={vendor.id}
                                  vendor={vendor}
                                  currency={currency}
                                  isSaved={savedIds.includes(vendor.id)}
                                  isRecentlyShared={recentlySharedVendorId === vendor.id}
                                  distanceKm={
                                    userCoords
                                      ? computeReliableDistanceKm(
                                          userCoords,
                                          vendor,
                                          seoDirectoryRoute?.localitySlug
                                        )
                                      : null
                                  }
                                  browsingState={selectedState !== 'All' ? selectedState : undefined}
                                  browsingCity={activeSelectedCity}
                                  canEdit={canEditVendor(vendor)}
                                  onToggleSave={toggleSave}
                                  onSelect={setActiveVendor}
                                  onEdit={handleEditStorefront}
                                  onShare={setShareVendor}
                                  onTrackWhatsAppClick={trackWhatsAppClick}
                                  leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                                  showMenuPreview={Boolean(seoDirectoryRoute?.categoryEntry?.isNewYearHub)}
                                  newYearAvailabilityNote={
                                    seoDirectoryRoute?.categoryEntry?.isNewYearHub &&
                                    !hasConfirmedNewYearAvailability(vendor)
                                      ? 'Ask baker to confirm New Year availability'
                                      : undefined
                                  }
                                  customWhatsAppText={
                                    seoDirectoryRoute?.categoryEntry?.isNewYearHub
                                      ? `Hi ${vendor.name}! I found your storefront on FindMyBites (www.findmybites.com/hyderabad/new-year-cakes). Could you confirm New Year cake availability and share available options?`
                                      : undefined
                                  }
                                  onGetQuote={(v) =>
                                    setLeadQuoteTarget({
                                      vendor: v,
                                      initialItem: seoDirectoryRoute?.categoryEntry?.isNewYearHub
                                        ? 'New Year Cake Enquiry — please confirm New Year availability'
                                        : v.category,
                                    })
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredVendors.map((vendor) => (
                      <VendorCard
                        key={vendor.id}
                        vendor={vendor}
                        currency={currency}
                        isSaved={savedIds.includes(vendor.id)}
                        isRecentlyShared={recentlySharedVendorId === vendor.id}
                        distanceKm={
                          userCoords
                            ? computeReliableDistanceKm(
                                userCoords,
                                vendor,
                                seoDirectoryRoute?.localitySlug
                              )
                            : null
                        }
                        browsingState={selectedState !== 'All' ? selectedState : undefined}
                        browsingCity={activeSelectedCity}
                        canEdit={canEditVendor(vendor)}
                        onToggleSave={toggleSave}
                        onSelect={setActiveVendor}
                        onEdit={handleEditStorefront}
                        onShare={setShareVendor}
                        onTrackWhatsAppClick={trackWhatsAppClick}
                        leadModeActive={isVendorLeadModeActive(vendor, siteSettings)}
                        showMenuPreview={Boolean(seoDirectoryRoute?.categoryEntry?.isNewYearHub)}
                        newYearAvailabilityNote={
                          seoDirectoryRoute?.categoryEntry?.isNewYearHub &&
                          !hasConfirmedNewYearAvailability(vendor)
                            ? 'Ask baker to confirm New Year availability'
                            : undefined
                        }
                        customWhatsAppText={
                          seoDirectoryRoute?.categoryEntry?.isNewYearHub
                            ? `Hi ${vendor.name}! I found your storefront on FindMyBites (www.findmybites.com/hyderabad/new-year-cakes). Could you confirm New Year cake availability and share available options?`
                            : undefined
                        }
                        onGetQuote={(v) =>
                          setLeadQuoteTarget({
                            vendor: v,
                            initialItem: seoDirectoryRoute?.categoryEntry?.isNewYearHub
                              ? 'New Year Cake Enquiry — please confirm New Year availability'
                              : v.category,
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 6. LAUNCHING IN HYDERABAD — homepage-only sections hidden on category/locality pages */}
        {!seoDirectoryRoute && (
        <>
        <section className="border-b border-border bg-muted/30">
          <div className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6 lg:px-8 lg:py-20">
            <p className="text-xs font-semibold tracking-wide text-brand">
              Hyderabad &amp; Secunderabad
            </p>
            <h2
              className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Launching in Hyderabad
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-base text-muted-foreground">
              Trusted home bakers, caterers and party vendors in Hyderabad &amp; Secunderabad. More
              cities coming soon.
            </p>

            <div className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-7">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Coming soon
              </p>
              <ul className="mt-4 flex flex-wrap items-center justify-center gap-3">
                {COMING_SOON_CITIES.map((cityName) => (
                  <li
                    key={cityName}
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground"
                  >
                    <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                    <span>{cityName}</span>
                    <span className="text-xs font-medium text-muted-foreground">· Coming soon</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6">
                <a
                  href={cityWaitlistHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Want us in your city? Join the waitlist
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 6B. FOR HOME BAKERS & CAKE SHOPS — 0% COMMISSION SAVINGS CALCULATOR */}
        <BakerSavingsCalculatorSection
          currency={currency}
          onCreateFreeStorefront={() => handleOpenListModal('free')}
        />

        {/* 7. SIMPLE 3-PLAN PRICING (FREE + BUSINESS + CAFE & SHOP) */}
        <section id="pricing" className="border-b border-border bg-background">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wide text-brand">
                Simple Pricing · Free Storefronts &amp; QR Posters
              </p>
              <h2
                className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {currency === 'INR'
                  ? 'Start Free forever. Business from ₹199/mo · Cafe & Shop with Stamp Cards from ₹249/mo'
                  : `Start Free forever. Business from ${formatPlanPrice(getBusinessPlan(), currency, 'monthly')}/mo · Cafe & Shop with Stamp Cards from ${formatPlanPrice(SAAS_PLANS.find((p) => p.id === 'pro') ?? getBusinessPlan(), currency, 'monthly')}/mo`}
              </h2>
              <p className="mt-2 text-muted-foreground">
                {commissionPolicyText} Pay monthly with simple auto-pay or pay yearly for 10 months
                and get 2 months free. First 50 paid stores (shared across Business &amp; Cafe plans) get Founding pricing for as long as their subscription stays active.
              </p>

              {!razorpayLive && (
                <p className="mt-4 inline-flex items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Free Plan (₹0 forever) is live now. Paid plans are on the Founding Waitlist — online billing opens soon, no payment collected today.
                </p>
              )}

              {/* Monthly Auto-Pay vs Yearly (2 Months Free) Toggle */}
              <div className="mt-6 inline-flex items-center rounded-xl border border-border bg-muted/60 p-1">
                <button
                  type="button"
                  onClick={() => setPricingBillingCycle('monthly')}
                  className={`cursor-pointer rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                    pricingBillingCycle === 'monthly'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Monthly · Auto-Pay
                </button>
                <button
                  type="button"
                  onClick={() => setPricingBillingCycle('annual')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                    pricingBillingCycle === 'annual'
                      ? 'bg-brand text-brand-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Yearly · 2 Months Free
                </button>
              </div>
            </div>

            <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-6 md:grid-cols-3">
              {SAAS_PLANS.map((plan) => {
                const isPaid = plan.id !== 'free';
                const isPro = plan.id === 'pro';
                const showFoundingInr =
                  isPaid &&
                  currency === 'INR' &&
                  pricingBillingCycle === 'monthly' &&
                  typeof plan.foundingMonthlyInr === 'number';
                const displayPrice = formatPlanPrice(
                  plan,
                  currency,
                  isPaid ? pricingBillingCycle : 'monthly'
                );
                const headlinePrice = showFoundingInr
                  ? `₹${plan.foundingMonthlyInr!.toLocaleString('en-IN')}`
                  : displayPrice;
                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col rounded-2xl border p-6 transition-all sm:p-7 ${
                      plan.highlighted
                        ? 'border-brand bg-brand-soft/35 shadow-xl ring-2 ring-brand/20'
                        : isPro
                          ? 'border-emerald-500/50 bg-card shadow-lg ring-1 ring-emerald-500/20'
                          : 'border-border bg-card shadow-sm'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {plan.audience && (
                          <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                            {plan.audience}
                          </p>
                        )}
                        <h3 className="mt-0.5 text-xl font-extrabold text-foreground">
                          {plan.name}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          plan.id === 'free'
                            ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                            : !razorpayLive
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                              : isPro
                                ? 'bg-emerald-600 text-white'
                                : 'bg-brand text-brand-foreground'
                        }`}
                      >
                        {plan.id === 'free'
                          ? 'Live Now · ₹0 Forever'
                          : !razorpayLive
                            ? 'Waitlist · Coming Soon'
                            : pricingBillingCycle === 'annual'
                              ? '2 Months Free'
                              : showFoundingInr
                                ? `Founding · First ${plan.foundingVendorLimit ?? 50}`
                                : plan.badge}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap items-baseline gap-2">
                      <span className="font-mono text-4xl font-extrabold tracking-tight text-foreground">
                        {headlinePrice}
                      </span>
                      {showFoundingInr && (
                        <span className="font-mono text-lg font-bold text-muted-foreground line-through">
                          {displayPrice}
                        </span>
                      )}
                      <span className="text-xs font-medium text-muted-foreground">
                        {plan.id === 'free'
                          ? '/ forever'
                          : pricingBillingCycle === 'annual'
                            ? '/ year (2 months free)'
                            : '/ month'}
                      </span>
                    </div>
                    {isPaid && !razorpayLive ? (
                      <p className="mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                        Waitlist Only · No charge today · Founding rate ₹{plan.foundingMonthlyInr ?? 199}/mo locked for first{' '}
                        {plan.foundingVendorLimit ?? 50} shops when billing opens.
                      </p>
                    ) : showFoundingInr ? (
                      <p className="mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                        Founding Price: ₹{plan.foundingMonthlyInr}/mo for the first{' '}
                        {plan.foundingVendorLimit ?? 50} (Regular {displayPrice}/mo) · 30-day free
                        trial
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs font-semibold text-brand">
                        {isPaid && pricingBillingCycle === 'annual'
                          ? plan.yearlyBillingNote
                          : plan.billingNote}
                      </p>
                    )}
                    <p className="mt-3 text-sm text-muted-foreground">{plan.tagline}</p>

                    <div className="mt-5 flex-1 border-t border-border pt-5 text-sm">
                      <ul className="space-y-2.5">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2 text-foreground">
                            <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                      {plan.plannedFeatures && plan.plannedFeatures.length > 0 && (
                        <div className="mt-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-3">
                          <p className="text-[11px] font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                            Planned (Coming soon)
                          </p>
                          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                            {plan.plannedFeatures.map((feat) => (
                              <li key={feat} className="flex items-start gap-2">
                                <span
                                  aria-hidden="true"
                                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-500"
                                />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {isPaid && !razorpayLive ? (
                      <a
                        href={buildFoundingWaitlistWhatsAppUrl(
                          siteSettings.contactPhone,
                          plan.id === 'pro' ? 'pro' : 'business'
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-4" aria-hidden="true" />
                        Join Founding {plan.name} Waitlist (No Charge Today)
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenListModal(plan.id)}
                        className={`mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
                          isPro
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : plan.highlighted || isPaid
                              ? 'bg-brand text-brand-foreground hover:bg-brand-hover'
                              : 'border border-border bg-background text-foreground hover:border-brand hover:text-brand'
                        }`}
                      >
                        {plan.id === 'free'
                          ? 'Create Free Storefront'
                          : pricingBillingCycle === 'annual'
                            ? `Start 30-Day Free Trial (${displayPrice}/yr)`
                            : showFoundingInr
                              ? `Claim Founding Offer (${headlinePrice}/mo · 30-Day Free Trial)`
                              : `Start 30-Day Free Trial (${displayPrice}/mo)`}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Food & Cafe Digital Loyalty Yearly Plans, ROI Calculator & Growth Add-On Boosters */}
            {loyaltyModuleEnabled && (
              <div className="mt-16 border-t border-border pt-14">
                <Suspense fallback={null}>
                  <YearlyPricingRoiSection
                    plans={loyaltyPlans}
                    addons={loyaltyAddons}
                    onSelectPlan={() => {
                      if (authUser) {
                        setDashboardInitialTab('loyalty');
                        setDashboardOpen(true);
                      } else {
                        handleOpenListModal('free');
                      }
                    }}
                    onSelectAddon={() => {
                      if (authUser) {
                        setDashboardInitialTab('loyalty');
                        setDashboardOpen(true);
                      } else {
                        setClaimHintSlug(null);
                        setClaimModalTab('login');
                        setClaimModalOpen(true);
                      }
                    }}
                  />
                </Suspense>
              </div>
            )}

            {/* Vendor CTA Grid */}
            <div className="mt-14 overflow-hidden rounded-3xl border border-brand-border bg-gradient-to-br from-brand-soft via-background to-brand-soft p-6 sm:p-10 lg:p-12">
              <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-5">
                  <span className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-background/85 px-3 py-1 text-xs font-semibold text-brand-soft-foreground">
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    Built for Bakers, Caterers &amp; Event Pros
                  </span>
                  <h3 className="mt-4 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                    Your website, online ordering &amp; customer leads in one place.
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    Launch your free storefront and printable QR poster in 2 minutes, receive
                    verified customer quote requests, and manage every order live. {commissionPolicyText}
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenListModal(razorpayLive ? 'business' : 'free')}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-brand-foreground shadow-lg transition-transform hover:scale-105 hover:bg-brand-hover"
                    >
                      <Sparkles className="size-4" aria-hidden="true" />
                      Launch My Vendor Page
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiPlannerOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground hover:bg-accent"
                    >
                      Try AI Event Planner
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
                  {VENDOR_BENEFITS.map((b) => {
                    const Icon = b.icon;
                    return (
                      <div
                        key={b.title}
                        className="rounded-xl border border-border bg-background/90 p-4 backdrop-blur transition-shadow hover:shadow-md"
                      >
                        <div className="grid size-9 place-items-center rounded-lg bg-brand text-brand-foreground">
                          <Icon className="size-4" aria-hidden="true" />
                        </div>
                        <h4 className="mt-2.5 text-sm font-bold text-foreground">{b.title}</h4>
                        <p className="mt-0.5 text-xs text-muted-foreground">{b.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. REAL CUSTOMER REVIEWS (Hidden unless >= 3 real reviews exist for non-demo vendors) */}
        {publicReviews.length >= 3 && (
          <section id="reviews" className="border-b border-border bg-muted/30">
            <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
              <div>
                <p className="text-xs font-semibold tracking-wide text-brand">
                  Verified Customer Reviews
                </p>
                <h2
                  className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  What customers say about local vendors
                </h2>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {publicReviews.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="grid size-9 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                          {r.author.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">{r.author}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {r.eventType} · {r.vendorName}
                            {r.vendorCity ? ` (${r.vendorCity})` : ''}
                          </p>
                        </div>
                      </div>
                      <Quote className="size-5 shrink-0 text-muted-foreground/30" aria-hidden="true" />
                    </div>
                    <div className="mt-3 flex items-center gap-0.5 text-amber-400">
                      {Array.from({ length: Math.max(1, Math.min(5, Math.round(r.rating))) }).map(
                        (_, i) => (
                          <Star key={i} className="size-3.5 fill-amber-400" aria-hidden="true" />
                        )
                      )}
                    </div>
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                      “{r.comment}”
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 9. HOW IT WORKS */}
        <section id="how-it-works" className="border-b border-border bg-background">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wide text-brand">How it works</p>
              <h2
                className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                From craving to celebration in 3 simple steps
              </h2>
            </div>

            <div className="relative mt-12 grid gap-8 md:grid-cols-3">
              <div className="absolute left-0 right-0 top-8 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block" />
              {HOW_IT_WORKS_STEPS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <div key={s.title} className="relative flex flex-col items-center text-center">
                    <div
                      className={`relative grid size-16 place-items-center rounded-2xl bg-gradient-to-br ${s.accent} text-white shadow-lg`}
                    >
                      <Icon className="size-8" aria-hidden="true" />
                      <span className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-background font-mono text-xs font-bold text-foreground shadow-md ring-1 ring-border">
                        {i + 1}
                      </span>
                    </div>
                    <h3 className="mt-5 text-lg font-bold text-foreground">{s.title}</h3>
                    <p className="mt-2 max-w-xs text-sm text-muted-foreground">{s.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 9B. POPULAR LOCAL SEARCHES & FAQ (GOOGLE SEO INDEXABLE SECTION) */}
        <section id="faq" className="border-b border-border bg-muted/20">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div>
              <p className="text-xs font-semibold tracking-wide text-brand">
                Popular local searches
              </p>
              <h2
                className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Explore bakers, caterers &amp; event vendors by city
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                Jump directly to local home bakers, caterers, and party professionals in
                Hyderabad and other cities.
              </p>

              <div className="mt-6 flex flex-wrap gap-2.5">
                {POPULAR_LOCAL_SEARCHES.map((item) => {
                  const href = buildCityCategoryPath(item.cityHint, item.category);
                  return (
                    <a
                      key={item.label}
                      href={href}
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigateSeoPath(href);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand"
                    >
                      <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                      {item.label}
                    </a>
                  );
                })}
              </div>
            </div>

            <div className="mt-12 border-t border-border pt-12">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-wide text-brand">
                  Frequently asked questions
                </p>
                <h2
                  className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Everything about FindMyBites × PimpMyParty
                </h2>
              </div>

              <div className="mt-8 grid gap-4 md:grid-cols-2">
                {seoFaqs.map((faq) => (
                  <article
                    key={faq.question}
                    className="rounded-2xl border border-border bg-card p-5 shadow-sm"
                  >
                    <h3 className="text-base font-bold text-foreground">{faq.question}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {faq.answer}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
        </>
        )}

        {/* Visible Homepage Frequently Asked Questions — 1:1 parity with FAQPage JSON-LD & crawler HTML */}
        {!seoDirectoryRoute && (
          <section
            aria-labelledby="homepage-faq-heading"
            className="mx-auto max-w-5xl px-4 pb-12 sm:px-6 lg:px-8"
          >
            <div className="rounded-2xl border border-border bg-card/70 p-6 sm:p-8">
              <div className="mb-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                  Hyderabad Ordering &amp; Vendor Guide
                </p>
                <h2
                  id="homepage-faq-heading"
                  className="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl"
                >
                  Frequently Asked Questions
                </h2>
              </div>
              <div className="divide-y divide-border">
                {homepageFaqs.map((item, idx) => (
                  <details key={item.question} open={idx === 0} className="group py-3.5 first:pt-0 last:pb-0">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-foreground hover:text-brand">
                      <span>{item.question}</span>
                      <ChevronDown
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
      )}

      {/* 10. SITE FOOTER MATCHING WWW.FINDMYBITES.COM */}
      <footer ref={footerRef} className="mt-auto border-t border-border bg-background">
        <div className="border-b border-border bg-gradient-to-r from-amber-500/5 via-fuchsia-500/5 to-purple-500/5">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-center sm:px-6 lg:flex-row lg:px-8 lg:text-left">
            <div>
              <h3 className="text-xl font-bold tracking-tight text-foreground">
                Ready to list your bakery or party business in Hyderabad?
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {commissionPolicyText}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setOrderTrackerInitialRef('');
                  setOrderTrackerOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground hover:bg-accent whitespace-nowrap"
              >
                Track Order
              </button>
              <button
                type="button"
                onClick={() => setAiPlannerOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground hover:bg-accent whitespace-nowrap"
              >
                <Sparkles className="size-4 text-[#FF6B35]" aria-hidden="true" />
                Plan Event with AI
              </button>
              <button
                type="button"
                onClick={() => handleOpenListModal('free')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-brand-foreground shadow-sm transition-transform hover:scale-105 hover:bg-brand-hover whitespace-nowrap"
              >
                <Crown className="size-4" aria-hidden="true" />
                List your business free
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4 lg:grid-cols-6">
            <div className="col-span-2">
              <div className="flex items-center gap-2 font-bold">
                <span className="relative flex items-center">
                  <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white">
                    <UtensilsCrossed className="size-4" aria-hidden="true" />
                  </span>
                  <span className="grid size-8 -ml-2 place-items-center rounded-lg bg-gradient-to-br from-fuchsia-500 to-purple-600 text-white ring-2 ring-background">
                    <PartyPopper className="size-4" aria-hidden="true" />
                  </span>
                </span>
                <span className="text-sm leading-none text-foreground">
                  FindMyBites<span className="mx-1 text-muted-foreground">×</span>PimpMyParty
                </span>
              </div>
              <p className="mt-4 max-w-xs text-sm text-muted-foreground">
                The dual marketplace for bakers, live counters, catering, bars, snack boxes,
                gifting &amp; event decor with one-page vendor websites, quote matching &amp; AI
                event planning.
              </p>
              <FindMyBitesSocialLinks variant="footer" className="mt-5" />
            </div>

            <div>
              <h4 className="text-sm font-semibold text-foreground">FindMyBites</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                {FOOD_CATEGORIES.map((cat) => (
                  <li key={cat}>
                    <button
                      type="button"
                      onClick={() => jumpToCategory(cat, 'FINDMYBITES')}
                      className="cursor-pointer transition-colors hover:text-brand"
                    >
                      {cat}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-foreground">PimpMyParty</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                {PARTY_CATEGORIES.map((cat) => (
                  <li key={cat}>
                    <button
                      type="button"
                      onClick={() => jumpToCategory(cat, 'PIMPMYPARTY')}
                      className="cursor-pointer transition-colors hover:text-brand"
                    >
                      {cat}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-foreground">Launch Markets</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCountry('India');
                      setSelectedState('Telangana');
                      setCurrency('INR');
                      setLocationQuery('');
                      document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-foreground transition-colors hover:text-brand"
                  >
                    <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    Hyderabad &amp; Secunderabad
                  </button>
                </li>
                <li className="pt-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80">
                  Coming soon
                </li>
                {[
                  { label: 'India (more cities soon)', country: 'India' as const },
                ].map((m) => (
                  <li key={m.label}>
                    <button
                      type="button"
                      onClick={() => jumpToCountry(m.country)}
                      className="cursor-pointer text-xs text-muted-foreground/85 transition-colors hover:text-brand"
                    >
                      {m.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-foreground">Vendors &amp; AI</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <a
                    href="/for-bakers"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        openForBakers();
                      }
                    }}
                    className="font-semibold text-foreground transition-colors hover:text-brand"
                  >
                    For Bakers &amp; Party Vendors
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleOpenListModal('free')}
                    className="cursor-pointer transition-colors hover:text-brand"
                  >
                    Free Listing
                  </button>
                </li>
                <li>
                  <a href="#pricing" className="transition-colors hover:text-brand">
                    Plans &amp; Pricing
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setEventRequestModalOpen(true)}
                    className="cursor-pointer transition-colors hover:text-brand"
                  >
                    Post an Event Request
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setAiPlannerOpen(true)}
                    className="cursor-pointer transition-colors hover:text-brand"
                  >
                    Plan your Event
                  </button>
                </li>
                <li>
                  <a
                    href="/pricing-kit"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        setPricingKitOpen(true);
                        try {
                          window.history.pushState({}, '', '/pricing-kit');
                        } catch {
                          // ignore
                        }
                      }
                    }}
                    className="transition-colors hover:text-brand"
                  >
                    Cake Pricing Kit (For Bakers)
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setDrawerTab('bookings')}
                    className="cursor-pointer transition-colors hover:text-brand"
                  >
                    My Bookings
                  </button>
                </li>
                <li>
                  <a
                    href="/box-and-bite"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        openBoxAndBite('top');
                      }
                    }}
                    className="font-semibold transition-colors hover:text-brand"
                  >
                    BOX &amp; BITE Corporate Gifting
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Internal Linking SEO Architecture: Popular Cities, Localities & Top Cake Categories */}
          <nav
            aria-label="Popular Cities and Localities"
            className="mt-10 border-t border-border pt-8"
          >
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <h3 className="text-sm font-extrabold tracking-tight text-foreground">
                  Popular Cities &amp; Localities — Order Cakes Direct from Home Bakers
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Explore trusted local home bakers, custom birthday cakes, bento cakes &amp; fresh bakes in Hyderabad and active cities.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
                {TOP_CAKE_SEO_CATEGORY_SLUGS.map((catSlug) => {
                  const cat = SEO_CATEGORIES.find((c) => c.slug === catSlug);
                  if (!cat) return null;
                  const hasLiveMatches = activeNonDemoVendors.some((v) =>
                    vendorMatchesSeoCategoryStrict(v, cat.slug)
                  );
                  if (!hasLiveMatches) return null;
                  const path = `/category/${cat.slug}`;
                  return (
                    <a
                      key={cat.slug}
                      href={path}
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigateSeoPath(path);
                      }}
                      className="text-brand hover:underline"
                    >
                      {cat.shortLabel || cat.displayLabel || cat.category}
                    </a>
                  );
                })}
              </div>
            </div>

            {(() => {
              const hydCoreLocalities = POPULAR_LOCALITIES_BY_CITY.hyderabad || [
                'Kukatpally',
                'KPHB',
                'Madhapur',
                'Gachibowli',
                'Kondapur',
                'Banjara Hills',
                'Jubilee Hills',
                'Miyapur',
                'Secunderabad',
              ];

              const countVendorsInCity = (cityName: string, citySlug: string) =>
                activeNonDemoVendors.filter(
                  (v) =>
                    isVendorInCity(v, citySlug) ||
                    v.city.toLowerCase().includes(cityName.toLowerCase())
                ).length;

              const activeHydLocalities = hydCoreLocalities.filter((loc) => {
                const locSlug = slugifySeoSegment(loc);
                if (locSlug === 'secunderabad') {
                  return activeNonDemoVendors.some(
                    (v) => isActualCakeOrBakeryVendor(v) && isVendorInCity(v, 'secunderabad')
                  );
                }
                return activeNonDemoVendors.some(
                  (v) =>
                    isActualCakeOrBakeryVendor(v) &&
                    isVendorInCity(v, 'hyderabad') &&
                    (isVendorLocatedInLocality(v, locSlug) ||
                      doesVendorExplicitlyServeLocality(v, locSlug, 'hyderabad'))
                );
              });

              const otherActiveCities = TOP_INDIA_SEO_CITY_SLUGS.filter(
                (s) => s !== 'hyderabad' && s !== 'secunderabad'
              )
                .map((citySlug) => {
                  const cityEntry = SEO_CITIES.find((c) => c.slug === citySlug);
                  if (!cityEntry) return null;
                  const cityCount = countVendorsInCity(cityEntry.city, citySlug);
                  if (cityCount === 0) return null;
                  const hasEggless = activeNonDemoVendors.some(
                    (v) =>
                      isVendorInCity(v, citySlug) &&
                      vendorMatchesSeoCategoryStrict(v, 'eggless-cakes')
                  );
                  const activeLocs = (POPULAR_LOCALITIES_BY_CITY[citySlug] || []).filter((loc) => {
                    const locSlug = slugifySeoSegment(loc);
                    return activeNonDemoVendors.some(
                      (v) =>
                        isActualCakeOrBakeryVendor(v) &&
                        isVendorInCity(v, citySlug) &&
                        (isVendorLocatedInLocality(v, locSlug) ||
                          doesVendorExplicitlyServeLocality(v, locSlug, citySlug))
                    );
                  });
                  return { citySlug, cityEntry, activeLocs, hasEggless };
                })
                .filter((x): x is NonNullable<typeof x> => Boolean(x));

              return (
                <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Only link Hyderabad & Secunderabad localities that currently have active bakers */}
                  <div className="sm:col-span-2 space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                      <a
                        href="/hyderabad/bakers-and-cakes"
                        onClick={(e) => {
                          e.preventDefault();
                          handleNavigateSeoPath('/hyderabad/bakers-and-cakes');
                        }}
                        className="hover:text-brand"
                      >
                        Active Hyderabad &amp; Secunderabad Localities
                      </a>
                    </h4>
                    <ul className="grid grid-cols-1 gap-1.5 text-xs text-muted-foreground sm:grid-cols-2">
                      <li>
                        <a
                          href="/hyderabad/new-year-cakes"
                          onClick={(e) => {
                            e.preventDefault();
                            handleNavigateSeoPath('/hyderabad/new-year-cakes');
                          }}
                          className="font-semibold text-brand hover:underline"
                        >
                          New Year Cakes in Hyderabad
                        </a>
                      </li>
                      <li>
                        <a
                          href="/hyderabad/christmas-cakes"
                          onClick={(e) => {
                            e.preventDefault();
                            handleNavigateSeoPath('/hyderabad/christmas-cakes');
                          }}
                          className="font-medium text-foreground hover:text-brand"
                        >
                          Christmas Cakes in Hyderabad
                        </a>
                      </li>
                      <li>
                        <a
                          href="/hyderabad/bakers-and-cakes"
                          onClick={(e) => {
                            e.preventDefault();
                            handleNavigateSeoPath('/hyderabad/bakers-and-cakes');
                          }}
                          className="font-medium text-foreground hover:text-brand"
                        >
                          Bakers &amp; Cakes in Hyderabad
                        </a>
                      </li>
                      <li>
                        <a
                          href="/hyderabad/custom-cakes"
                          onClick={(e) => {
                            e.preventDefault();
                            handleNavigateSeoPath('/hyderabad/custom-cakes');
                          }}
                          className="font-medium text-foreground hover:text-brand"
                        >
                          Custom Cakes in Hyderabad
                        </a>
                      </li>
                      {activeHydLocalities.map((loc) => {
                        const locSlug = slugifySeoSegment(loc);
                        const isSec = locSlug === 'secunderabad';
                        const locPath = isSec
                          ? '/secunderabad/bakers-and-cakes'
                          : `/hyderabad/${locSlug}/custom-cakes`;
                        return (
                          <li key={locSlug}>
                            <a
                              href={locPath}
                              onClick={(e) => {
                                e.preventDefault();
                                handleNavigateSeoPath(locPath);
                              }}
                              className="font-medium text-foreground hover:text-brand"
                            >
                              {isSec ? 'Secunderabad' : loc}
                            </a>
                          </li>
                        );
                      })}
                      <li>
                        <button
                          type="button"
                          onClick={() => handleOpenListModal('free')}
                          className="cursor-pointer font-semibold text-brand hover:underline"
                        >
                          + Baker in another area? List free
                        </button>
                      </li>
                    </ul>
                  </div>

                  {/* Other cities only appear when they have >= 1 active non-demo vendor */}
                  {otherActiveCities.map(({ citySlug, cityEntry, activeLocs, hasEggless }) => (
                    <div key={citySlug} className="space-y-1.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                        <a
                          href={`/${citySlug}/home-bakers`}
                          onClick={(e) => {
                            e.preventDefault();
                            handleNavigateSeoPath(`/${citySlug}/home-bakers`);
                          }}
                          className="hover:text-brand"
                        >
                          {cityEntry.city} Home Bakers
                        </a>
                      </h4>
                      <ul className="space-y-1 text-xs text-muted-foreground">
                        {hasEggless && (
                          <li>
                            <a
                              href={`/${citySlug}/eggless-cakes`}
                              onClick={(e) => {
                                e.preventDefault();
                                handleNavigateSeoPath(`/${citySlug}/eggless-cakes`);
                              }}
                              className="hover:text-brand"
                            >
                              Eggless Cakes in {cityEntry.city}
                            </a>
                          </li>
                        )}
                        {activeLocs.slice(0, 4).map((loc) => {
                          const locSlug = slugifySeoSegment(loc);
                          const locPath = `/${citySlug}/${locSlug}/custom-cakes`;
                          return (
                            <li key={locSlug}>
                              <a
                                href={locPath}
                                onClick={(e) => {
                                  e.preventDefault();
                                  handleNavigateSeoPath(locPath);
                                }}
                                className="hover:text-brand"
                              >
                                Custom Cakes in {loc}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })()}
          </nav>

          {/* Legal & Payment Gateway Compliance Bar */}
          <div className="mt-8 border-t border-border pt-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  © 2026 {siteSettings.businessName?.trim() || DEFAULT_SITE_SETTINGS.businessName || 'FindMyBites'}. Operated by{' '}
                  <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> ({LEGAL_ENTITY_INFO.location}).
                </p>
                {(() => {
                  const footerEmail =
                    siteSettings.contactEmail?.trim() ||
                    DEFAULT_SITE_SETTINGS.contactEmail ||
                    'hello@findmybites.com';
                  const footerPhone = normalizeOfficialSupportPhone(
                    siteSettings.contactPhone?.trim() || DEFAULT_SITE_SETTINGS.contactPhone
                  );
                  const footerPhoneDigits = footerPhone.replace(/[^\d+]/g, '');
                  const gbpFooterCheck = validateGoogleBusinessProfileUrl(
                    siteSettings.googleBusinessProfileUrl
                  );
                  const reviewFooterCheck = validateGoogleReviewUrl(siteSettings.googleReviewUrl);
                  return (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <a
                        href={`mailto:${footerEmail}`}
                        className="inline-flex items-center gap-1 hover:text-brand"
                      >
                        <Mail className="size-3.5" aria-hidden="true" />
                        {footerEmail}
                      </a>
                      <a
                        href={`tel:${footerPhoneDigits}`}
                        className="inline-flex items-center gap-1 font-mono hover:text-brand"
                      >
                        <Phone className="size-3.5" aria-hidden="true" />
                        {footerPhone}
                      </a>
                      {gbpFooterCheck.ok && gbpFooterCheck.value && (
                        <a
                          href={gbpFooterCheck.value}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold hover:text-brand hover:underline"
                        >
                          Google Profile
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {reviewFooterCheck.ok && reviewFooterCheck.value && (
                        <a
                          href={reviewFooterCheck.value}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold hover:text-brand hover:underline"
                        >
                          Leave a Google Review
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-muted-foreground">
                <a
                  href="/about"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('about');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  About Us
                </a>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('contact');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  Contact Us
                </a>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('terms');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  Terms &amp; Conditions
                </a>
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('privacy');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  Privacy Policy
                </a>
                <a
                  href="/refund-policy"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('refund');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  Refund &amp; Cancellation
                </a>
                <a
                  href="/shipping-policy"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalPolicy('shipping');
                  }}
                  className="hover:text-brand hover:underline"
                >
                  Shipping &amp; Delivery
                </a>
                <select
                  aria-label="Language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-xs font-normal text-foreground"
                >
                {['English', 'हिन्दी', 'العربية', 'اردو', 'বাংলা', 'नेपाली', 'සිංහල'].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <select
                aria-label="Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} {c.symbol.trim()}
                  </option>
                ))}
              </select>
            </div>
          </div>
          </div>
        </div>
      </footer>

      {/* Sticky Mobile WhatsApp Button — hidden whenever a toast, update prompt, or overlay is active so at most one floating bottom bar shows */}
      {!notice &&
        !shareFriendToastOpen &&
        !swUpdateVisible &&
        !notFoundPath &&
        !shopOpen &&
        !cookiesPageOpen &&
        !snackBoxesPageOpen &&
        !resolvedActiveVendor &&
        !resolvedBioVendor &&
        !forBakersOpen &&
        !boxAndBiteOpen && (
          <a
            href={`https://wa.me/${CHRISTMAS_BOOKING_WHATSAPP}?text=${encodeURIComponent(
              'Hi, I want to order a New Year cake'
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="fixed bottom-[calc(64px+env(safe-area-inset-bottom))] left-3 right-3 z-40 flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-xs font-extrabold text-white shadow-lg ring-1 ring-white/25 transition-colors hover:bg-[#1ebe5d] lg:hidden"
          >
            <MessageCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>WhatsApp for New Year Cakes</span>
          </a>
        )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-border bg-card/95 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
      >
        <a
          href="#top"
          className="flex flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-medium text-brand"
        >
          <Home className="size-5" aria-hidden="true" />
          Home
        </a>
        <button
          type="button"
          onClick={handleNearMe}
          className="flex cursor-pointer flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground"
        >
          <Navigation className="size-5" aria-hidden="true" />
          Near Me
        </button>
        <button
          type="button"
          onClick={() => setAiPlannerOpen(true)}
          className="flex cursor-pointer flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-medium text-[#FF6B35]"
        >
          <Sparkles className="size-5" aria-hidden="true" />
          AI Plan
        </button>
        <button
          type="button"
          onClick={() => setDrawerTab('saved')}
          className="flex cursor-pointer flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground"
        >
          <Heart className="size-5" aria-hidden="true" />
          Saved
        </button>
        <button
          type="button"
          onClick={() => (authUser ? setDashboardOpen(true) : handleOpenListModal('free'))}
          className="flex cursor-pointer flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground"
        >
          <User className="size-5" aria-hidden="true" />
          {authUser ? 'Portal' : 'List Store'}
        </button>
      </nav>

      {/* Real Gemini-Powered AI Event Planner Chatbot — code-split & fed with live non-demo vendors */}
      <Suspense fallback={null}>
        <JoshPlannerDrawer
          isOpen={aiPlannerOpen}
          onOpenChange={setAiPlannerOpen}
          vendors={activeNonDemoVendors}
          currency={currency}
          selectedCountry={selectedCountry}
          selectedState={selectedState}
          userLocationLabel={userCoords?.label}
          christmasDishes={activeChristmasDishes}
          boxBiteProducts={cloudBoxBiteCatalog.products}
          siteSettings={siteSettings}
          onSelectVendor={setActiveVendor}
          onOpenBoxAndBite={() => openBoxAndBite('top')}
          onOpenListBusiness={() => handleOpenListModal('free')}
          onJumpToChristmas={() =>
            document.getElementById('new-year-special')?.scrollIntoView({ behavior: 'smooth' })
          }
          onTrackWhatsAppClick={trackWhatsAppClick}
          onGetQuote={(v, prefillItem) =>
            setLeadQuoteTarget({
              vendor: v,
              initialItem: prefillItem || v.category,
            })
          }
          onOpenPrivacyPolicy={() => openLegalPolicy('privacy', PRIVACY_LEADS_SECTION_ID)}
          commissionPolicyText={commissionPolicyText}
          footerVisible={isFooterInView}
          user={authUser}
        />
      </Suspense>

      {/* Lazy-Loaded Storefront Views & Modals for Instant Initial Page Load */}
      <Suspense fallback={null}>
        {resolvedActiveVendor && (
          <VendorWebsiteView
            vendor={resolvedActiveVendor}
            currency={currency}
            isSaved={savedIds.includes(resolvedActiveVendor.id)}
            metrics={vendorAnalytics[resolvedActiveVendor.id]}
            browsingLocation={
              [locationQuery.trim(), selectedState !== 'All' ? selectedState : '']
                .filter((part, idx, arr) => part && arr.indexOf(part) === idx)
                .join(', ') || userCoords?.label || undefined
            }
            selectedState={selectedState}
            onChangeSelectedState={(nextState) => setSelectedState(nextState)}
            user={authUser}
            canEdit={canEditVendor(resolvedActiveVendor)}
            onSignIn={handleSignIn}
            onEditStorefront={handleEditStorefront}
            onOpenBioLink={handleOpenBioLink}
            onNavigateSeoPath={handleNavigateSeoPath}
            relatedVendors={activeNonDemoVendors}
            onSelectVendor={(nextVendor) => setActiveVendor(nextVendor)}
            onClose={() => setActiveVendor(null)}
            onToggleSave={toggleSave}
            onCreateBooking={handleCreateBooking}
            onOpenBookings={() => setDrawerTab('bookings')}
            onTrackWhatsAppClick={trackWhatsAppClick}
            onTrackShare={trackShare}
            razorpayLive={false}
            siteSettings={siteSettings}
            leadModeActive={isVendorLeadModeActive(resolvedActiveVendor, siteSettings)}
            allowDirectOrderingOnLeadMode={Boolean(siteSettings.allowDirectOrderingOnLeadMode)}
            onGetQuote={(v, prefillItem, productId) =>
              setLeadQuoteTarget({
                vendor: v,
                initialItem: prefillItem || v.category,
                initialProductId: productId,
              })
            }
            onClaimStore={(v) => {
              setActiveVendor(null);
              setBioVendor(null);
              setClaimHintSlug(v.slug.toLowerCase());
              setClaimModalTab('claim');
              setClaimModalOpen(true);
              try {
                window.history.pushState({}, '', `/claim/${encodeURIComponent(v.slug)}`);
              } catch {
                // ignore history restrictions
              }
            }}
          />
        )}

        {leadQuoteTarget && (
          <LeadQuoteModal
            vendor={leadQuoteTarget.vendor}
            initialItem={leadQuoteTarget.initialItem}
            initialProductId={leadQuoteTarget.initialProductId}
            defaultLocality={locationQuery.trim() || userCoords?.label || undefined}
            leadRoutingMode={siteSettings.leadRoutingMode}
            user={authUser}
            onClose={() => setLeadQuoteTarget(null)}
            onOpenPrivacyPolicy={() => openLegalPolicy('privacy', PRIVACY_LEADS_SECTION_ID)}
          />
        )}

        {resolvedBioVendor && (
          <VendorBioLinkView
            vendor={resolvedBioVendor}
            currency={currency}
            canEdit={canEditVendor(resolvedBioVendor)}
            siteSettings={siteSettings}
            leadModeActive={isVendorLeadModeActive(resolvedBioVendor, siteSettings)}
            onGetQuote={(v, prefillItem) =>
              setLeadQuoteTarget({
                vendor: v,
                initialItem: prefillItem || v.category,
              })
            }
            onClose={() => setBioVendor(null)}
            onOpenStorefront={handleOpenStorefrontFromBio}
            onEditStorefront={handleEditStorefront}
            onClaimOwnBioLink={() => {
              setBioVendor(null);
              handleOpenListModal('free');
            }}
            onTrackWhatsAppClick={trackWhatsAppClick}
            onTrackShare={trackShare}
          />
        )}

        {drawerTab && (
          <SavedBookingsDrawer
            activeTab={drawerTab}
            onChangeTab={setDrawerTab}
            onClose={() => setDrawerTab(null)}
            savedVendors={savedVendors}
            bookings={effectiveBookings}
            currency={currency}
            siteSettings={siteSettings}
            onSelectVendor={setActiveVendor}
            onToggleSave={toggleSave}
            onCancelBooking={handleCancelBooking}
            onTrackWhatsAppClick={trackWhatsAppClick}
            onGetQuote={(v, prefillItem) =>
              setLeadQuoteTarget({
                vendor: v,
                initialItem: prefillItem || v.category,
              })
            }
            onOpenOrderTracker={(ref) => {
              setOrderTrackerInitialRef(ref || '');
              setOrderTrackerOpen(true);
            }}
          />
        )}

        {orderTrackerOpen && (
          <OrderTrackerModal
            open={orderTrackerOpen}
            initialReference={orderTrackerInitialRef}
            onClose={() => {
              setOrderTrackerOpen(false);
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                if (url.pathname === '/track' || url.searchParams.has('track')) {
                  url.searchParams.delete('track');
                  const nextPath = url.pathname === '/track' ? '/' : url.pathname;
                  window.history.replaceState({}, '', `${nextPath}${url.search}${url.hash}`);
                }
              }
            }}
          />
        )}

        {listModalOpen && (
          <ListBusinessModal
            isOpen={listModalOpen}
            initialPlanTier={listModalPlan}
            initialBillingCycle={pricingBillingCycle}
            initialChristmasSpecial={listModalChristmas}
            initialCategory={listModalCategory}
            defaultCountry={detectDefaultCountry()}
            existingSlugs={allVendors.flatMap((v) => [v.slug, getVendorBioHandle(v)])}
            currency={currency}
            user={authUser}
            isAdmin={isAdminUser}
            razorpayLive={razorpayLive}
            businessPhone={siteSettings.contactPhone}
            commissionPolicyText={commissionPolicyText}
            onSignIn={handleSignIn}
            onClose={() => setListModalOpen(false)}
            onOpenLegalPolicy={(tab, sectionId) =>
              openLegalPolicy(tab === 'refunds' ? 'refund' : tab, sectionId)
            }
            onOpenStorefront={(v) => {
              setListModalOpen(false);
              setActiveVendor(v);
            }}
            onOpenDashboard={(v) => {
              setListModalOpen(false);
              setEditVendorId(v.id);
              setDashboardOpen(true);
            }}
            onAddVendor={handleAddVendor}
          />
        )}

        {dashboardOpen && (
          <VendorDashboardModal
            isOpen={dashboardOpen}
            user={authUser}
            isAdmin={isAdminUser}
            myVendors={dashboardVendors}
            vendorLeads={vendorLeads}
            openEventRequests={openEventRequests}
            currency={currency}
            razorpayLive={razorpayLive}
            loyaltyEnabled={loyaltyModuleEnabled}
            stampCardsEnabled={stampCardsMasterEnabled}
            leadModeMasterEnabled={siteSettings.leadModeMasterEnabled !== false}
            businessPhone={siteSettings.contactPhone}
            commissionPolicyText={commissionPolicyText}
            initialEditVendorId={editVendorId}
            onClearInitialEdit={() => setEditVendorId(null)}
            initialTab={dashboardInitialTab}
            onClearInitialTab={() => setDashboardInitialTab(null)}
            onNewLeadCountChange={setVendorNewLeadCount}
            onClose={() => setDashboardOpen(false)}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onOpenListModal={handleOpenListModal}
            onOpenVendorWebsite={setActiveVendor}
            onOpenPublicOutlet={(slug) => openOutletPage(slug)}
            onOpenBioLink={handleOpenBioLink}
            onOpenPricingKit={
              isAdminUser ||
              dashboardVendors.some((v) => {
                const hay = `${v.category} ${v.name} ${v.tagline} ${(v.specialties || []).join(' ')}`.toLowerCase();
                return (
                  v.category === 'Bakers & Cakes' ||
                  v.category === 'Home Bakers & Cloud Kitchens' ||
                  /\b(baker|bakery|cake|cakes|patisserie|cupcake|pastry|dessert)\b/.test(hay)
                );
              })
                ? () => setPricingKitOpen(true)
                : undefined
            }
            onOpenGrowthHub={openGrowthHub}
            onOpenLegalPolicy={(tab, sectionId) =>
              openLegalPolicy(tab === 'refunds' ? 'refund' : tab, sectionId)
            }
            onTrackShare={trackShare}
            onNotify={setNotice}
          />
        )}

        {razorpayLive && razorpayCheckoutState && (
          <RazorpaySubscriptionModal
            isOpen={Boolean(razorpayCheckoutState)}
            vendor={razorpayCheckoutState.vendor}
            user={authUser}
            initialBillingCycle={razorpayCheckoutState.billingCycle}
            initialPlanTier={razorpayCheckoutState.planTier}
            onClose={() => {
              const createdVendor = razorpayCheckoutState.vendor;
              setRazorpayCheckoutState(null);
              setActiveVendor(createdVendor);
            }}
            onSubscriptionUpdated={() => {
              refreshCloudVendors();
            }}
            onNotify={setNotice}
          />
        )}

        {legalPolicyTab && (
          <LegalPoliciesModal
            activeTab={legalPolicyTab}
            sectionAnchor={legalPolicySection}
            businessName={siteSettings.businessName}
            contactEmail={siteSettings.contactEmail}
            contactPhone={siteSettings.contactPhone}
            googleBusinessProfileUrl={siteSettings.googleBusinessProfileUrl}
            googleReviewUrl={siteSettings.googleReviewUrl}
            grievanceOfficerName={siteSettings.grievanceOfficerName}
            grievanceOfficerAddress={siteSettings.grievanceOfficerAddress}
            leadRetentionDays={siteSettings.leadRetentionDays}
            stampRetentionMonths={siteSettings.stampRetentionMonths}
            onSelectTab={(tab) => openLegalPolicy(tab)}
            onClose={closeLegalPolicy}
          />
        )}

        {eventRequestModalOpen && (
          <PostEventRequestModal
            isOpen={eventRequestModalOpen}
            user={authUser}
            currency={currency}
            defaultCountry={detectDefaultCountry()}
            myRequests={myEventRequests}
            onClose={() => setEventRequestModalOpen(false)}
            onSignIn={handleSignIn}
            onNotify={setNotice}
          />
        )}

        {locationPickerOpen && (
          <LocationPickerModal
            isOpen={locationPickerOpen}
            defaultCountry={detectDefaultCountry()}
            onClose={() => setLocationPickerOpen(false)}
            onSelectLocation={handleSelectLocation}
          />
        )}

        {isAdminUser && authUser && adminPanelOpen && (
          <AdminPanelModal
            open={adminPanelOpen}
            onClose={() => setAdminPanelOpen(false)}
            adminUser={authUser}
            cloudVendors={effectiveAdminVendors}
            allCatalogVendors={allVendors}
            cloudChristmasDishes={cloudChristmasDishes}
            cloudBoxBiteProducts={cloudBoxBiteCatalog.products}
            cloudBoxBiteBuilderItems={cloudBoxBiteCatalog.builderItems}
            transfers={adminTransfers}
            claims={adminStoreClaims}
            bookings={adminAllBookings}
            reviews={adminAllReviews}
            eventRequests={adminAllEventRequests}
            vendorMetrics={adminAllMetrics}
            siteSettings={siteSettings}
            currency={currency}
            onEditVendor={handleEditStorefront}
            onPreviewVendor={setActiveVendor}
            onPreviewBoxAndBite={() => {
              setAdminPanelOpen(false);
              openBoxAndBite('top');
            }}
            onNavigateSeoPath={handleNavigateSeoPath}
            onToast={setNotice}
            initialTab={adminInitialTab}
            pendingLeadCount={adminPendingLeadCount}
            leadSoundEnabled={adminLeadSoundEnabled}
            onToggleLeadSound={setAdminLeadSoundEnabled}
            onPendingLeadCountChange={setAdminPendingLeadCount}
            loyaltyEnabled={loyaltyModuleEnabled}
          />
        )}

        {claimModalOpen && (
          <ClaimStoreModal
            open={claimModalOpen}
            onClose={() => {
              setClaimModalOpen(false);
              if (window.location.pathname.startsWith('/claim')) {
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore history restrictions
                }
              }
            }}
            initialTab={claimModalTab}
            hintVendorSlug={claimHintSlug || undefined}
            hintVendorName={
              claimHintSlug
                ? allVendors.find(
                    (v) =>
                      v.slug.toLowerCase() === claimHintSlug ||
                      getVendorBioHandle(v).toLowerCase() === claimHintSlug
                  )?.name
                : undefined
            }
            currentUser={authUser}
            isAdminUser={isAdminUser}
            businessPhone={siteSettings.contactPhone}
            onOpenLegalPolicy={(tab, sectionId) => openLegalPolicy(tab, sectionId)}
            onClaimSuccess={(claimedVendorId, claimedVendorName, claimedVendor) => {
              if (claimedVendor) {
                setMyCloudVendors((prev) => [
                  claimedVendor,
                  ...prev.filter((v) => v.id !== claimedVendor.id),
                ]);
                setCloudVendors((prev) => [
                  claimedVendor,
                  ...prev.filter((v) => v.id !== claimedVendor.id),
                ]);
              }
              setNotice(
                `Welcome! You now own "${claimedVendorName}". Opening your Storefront Editor so you can customize anything.`
              );
              setEditVendorId(claimedVendorId);
              setDashboardOpen(true);
              if (window.location.pathname.startsWith('/claim')) {
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore
                }
              }
            }}
            onLoginSuccess={(loggedInUser) => {
              setNotice(
                `Signed in as ${formatUserDisplayLabel(loggedInUser)}. Cloud sync is active!`
              );
            }}
          />
        )}

        {pricingKitOpen && (
          <CakePricingKitModal
            isOpen={pricingKitOpen}
            onClose={() => {
              setPricingKitOpen(false);
              if (
                window.location.pathname.startsWith('/pricing-kit') ||
                window.location.pathname === '/cake-pricing-kit'
              ) {
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore
                }
              }
            }}
            currency={currency}
            onChangeCurrency={setCurrency}
            user={authUser}
            isProUnlocked={
              isAdminUser ||
              dashboardVendors.some((v) => v.planTier === 'pro' || v.planTier === 'business')
            }
            isAdmin={isAdminUser}
            myVendors={dashboardVendors}
            razorpayLive={razorpayLive}
            businessPhone={siteSettings.contactPhone}
            onUpgradePlan={() => handleOpenListModal(razorpayLive ? 'business' : 'free')}
            onSignIn={() => {
              setPricingKitOpen(false);
              setClaimHintSlug(null);
              setClaimModalTab('login');
              setClaimModalOpen(true);
            }}
            onToast={setNotice}
          />
        )}

        {shareVendor && (
          <VendorShareModal
            vendor={shareVendor}
            currency={currency}
            onClose={() => setShareVendor(null)}
            onOpenInstagramStory={(vendor) => setPromoStoryVendor(vendor)}
            onTrackShare={trackShare}
            onSharedFeedback={handleSharedFeedback}
          />
        )}

        {promoStoryVendor && (
          <PromoCardModal
            vendor={promoStoryVendor}
            currency={currency}
            leadModeActive={isVendorLeadModeActive(promoStoryVendor, siteSettings)}
            onClose={() => setPromoStoryVendor(null)}
            onTrackShare={trackShare}
          />
        )}

        {growthHubOpen && (
          <VendorGrowthHubModal
            isOpen={growthHubOpen}
            onClose={closeGrowthHub}
            currency={currency}
            myVendors={dashboardVendors}
            razorpayLive={razorpayLive}
            businessPhone={siteSettings.contactPhone}
            commissionPolicyText={commissionPolicyText}
            onOpenListModal={(plan) => handleOpenListModal(plan)}
            onOpenDashboard={() => setDashboardOpen(true)}
            onOpenBioLink={handleOpenBioLink}
            onNotify={setNotice}
          />
        )}

        {shopOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            {shopProductTarget ? (
              <ProductDetailPage
                vendors={allVendors.filter(
                  (v) => !v.isDemo && v.status !== 'paused' && v.status !== 'pending_review'
                )}
                vendorSlug={shopProductTarget.vendorSlug}
                productSlug={shopProductTarget.productSlug}
                isLoading={!cloudVendorsLoaded}
                currency={currency}
                siteSettings={siteSettings}
                onBackToShop={() => {
                  setShopProductTarget(null);
                  try {
                    window.history.pushState(
                      { shop: true },
                      '',
                      shopCategorySlug
                        ? `/shop/category/${encodeURIComponent(shopCategorySlug)}`
                        : '/shop'
                    );
                  } catch {
                    // ignore sandbox history restrictions
                  }
                }}
                onNavigateCategory={(catSlug) => {
                  setShopProductTarget(null);
                  closeShop();
                  handleNavigateSeoPath(`/category/${catSlug}`);
                }}
                onSelectVendor={(vendor) => {
                  setShopProductTarget(null);
                  closeShop();
                  setActiveVendor(vendor);
                }}
                onSelectProduct={(vSlug, pSlug) => {
                  setShopProductTarget({ vendorSlug: vSlug, productSlug: pSlug });
                  try {
                    window.history.pushState(
                      { shopProduct: pSlug },
                      '',
                      `/shop/p/${encodeURIComponent(vSlug)}/${encodeURIComponent(pSlug)}`
                    );
                  } catch {
                    // ignore sandbox history restrictions
                  }
                }}
                onGetQuote={(vendor, itemName, productId) => {
                  setLeadQuoteTarget({
                    vendor,
                    initialItem: itemName,
                    initialProductId: productId,
                  });
                }}
                onNotify={setNotice}
              />
            ) : (
              <ShopMarketplaceView
                vendors={allVendors.filter(
                  (v) => !v.isDemo && v.status !== 'paused' && v.status !== 'pending_review'
                )}
                isLoading={!cloudVendorsLoaded}
                currency={currency}
                onChangeCurrency={setCurrency}
                siteSettings={siteSettings}
                userCoords={userCoords}
                initialQuery={searchQuery}
                initialCategorySlug={shopCategorySlug}
                initialProductTarget={null}
                onClose={closeShop}
                onSelectVendor={(vendor) => {
                  closeShop();
                  setActiveVendor(vendor);
                }}
                onGetQuote={(vendor, itemName, productId) => {
                  setLeadQuoteTarget({
                    vendor,
                    initialItem: itemName,
                    initialProductId: productId,
                  });
                }}
                onOpenListBusiness={(initialCategory) =>
                  handleOpenListModal('free', false, initialCategory)
                }
                onOpenCateringDirectory={() => {
                  closeShop();
                  handleNavigateSeoPath('/hyderabad/catering-services');
                }}
                onOpenCookiesPage={() => {
                  closeShop();
                  openCookiesPage();
                }}
                onOpenSnackBoxesPage={() => {
                  closeShop();
                  openSnackBoxesPage();
                }}
                onSelectCategorySlug={(catSlug) => {
                  setShopCategorySlug(catSlug);
                  setShopProductTarget(null);
                  try {
                    window.history.pushState(
                      { shop: true, catSlug },
                      '',
                      catSlug ? `/shop/category/${encodeURIComponent(catSlug)}` : '/shop'
                    );
                  } catch {
                    // ignore sandbox history restrictions
                  }
                }}
                onProductPreviewChange={(target) => {
                  try {
                    if (target) {
                      const pSlug = buildShopProductSlug(target.product, target.vendor.products);
                      setShopProductTarget({ vendorSlug: target.vendor.slug, productSlug: pSlug });
                      window.history.pushState(
                        { shopProduct: pSlug },
                        '',
                        `/shop/p/${encodeURIComponent(target.vendor.slug)}/${encodeURIComponent(pSlug)}`
                      );
                    } else if (window.location.pathname.startsWith('/shop/p/')) {
                      setShopProductTarget(null);
                      window.history.pushState(
                        { shop: true },
                        '',
                        shopCategorySlug
                          ? `/shop/category/${encodeURIComponent(shopCategorySlug)}`
                          : '/shop'
                      );
                    }
                  } catch {
                    // ignore sandbox history restrictions
                  }
                }}
              />
            )}
          </div>
        )}

        {cookiesPageOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <CookiesMarketplacePage
              vendors={allVendors}
              currency={currency}
              siteSettings={siteSettings}
              userDisplayName={authUser?.displayName || ''}
              userEmail={authUser?.email || ''}
              razorpayLive={razorpayLive}
              onClose={closeCookiesPage}
              onSelectVendor={(vendor) => {
                setCookiesPageOpen(false);
                setActiveVendor(vendor);
              }}
              onGetQuote={(vendor, itemName, productId) => {
                setLeadQuoteTarget({
                  vendor,
                  initialItem: itemName,
                  initialProductId: productId,
                });
              }}
              onCreateBooking={handleCreateBooking}
              onTrackWhatsAppClick={trackWhatsAppClick}
              onOpenListBusiness={() => {
                setCookiesPageOpen(false);
                handleOpenListModal('free');
              }}
            />
          </div>
        )}

        {snackBoxesPageOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <SnackBoxesMarketplacePage
              vendors={allVendors}
              currency={currency}
              siteSettings={siteSettings}
              userDisplayName={authUser?.displayName || ''}
              userEmail={authUser?.email || ''}
              razorpayLive={razorpayLive}
              onClose={closeSnackBoxesPage}
              onSelectVendor={(vendor) => {
                setSnackBoxesPageOpen(false);
                setActiveVendor(vendor);
              }}
              onGetQuote={(vendor, itemName, productId) => {
                setLeadQuoteTarget({
                  vendor,
                  initialItem: itemName,
                  initialProductId: productId,
                });
              }}
              onCreateBooking={handleCreateBooking}
              onTrackWhatsAppClick={trackWhatsAppClick}
              onOpenListBusiness={() => {
                setSnackBoxesPageOpen(false);
                handleOpenListModal('free');
              }}
            />
          </div>
        )}

        {forBakersOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <ForBakersPage
              razorpayLive={razorpayLive}
              contactPhone={siteSettings.contactPhone}
              contactEmail={siteSettings.contactEmail}
              commissionPolicyText={commissionPolicyText}
              exampleVendor={selectRealHyderabadExampleBaker(allVendors)}
              onClose={closeForBakers}
              onStartFreeListing={() => {
                closeForBakers();
                handleOpenListModal('free');
              }}
              onOpenVendor={(vendor) => {
                setActiveVendor(vendor);
              }}
              onNavigateSeoPath={handleNavigateSeoPath}
            />
          </div>
        )}

        {boxAndBiteOpen && (
          <BoxBitePortal
            isOpen={boxAndBiteOpen}
            initialSection={boxAndBiteSection}
            selectedState={selectedState}
            onChangeSelectedState={(nextState) => setSelectedState(nextState)}
            cloudProducts={cloudBoxBiteCatalog.products}
            cloudBuilderItems={cloudBoxBiteCatalog.builderItems}
            razorpayLive={false}
            onBackToFindMyBites={closeBoxAndBite}
          />
        )}

        {((!loyaltyModuleEnabled && isLoyaltyRouteActive) ||
          (!stampCardsMasterEnabled && isStampRouteActive)) && (
          <div className="fixed inset-0 z-[57] flex items-center justify-center bg-background px-6 text-center">
            <div className="max-w-md space-y-4">
              <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Coming soon</h1>
              <p className="text-sm text-muted-foreground">
                This section is not available yet. Please check back later.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDiscoverOpen(false);
                  setOutletSlug(null);
                  setHowItWorksOpen(false);
                  setWalletOpen(false);
                  setStampJoinSlug(null);
                  setStampCardToken(null);
                  try {
                    window.history.pushState({}, '', '/');
                  } catch {
                    // ignore sandbox history restrictions
                  }
                }}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-brand px-5 text-sm font-bold text-brand-foreground hover:bg-brand-hover"
              >
                Back to Home
              </button>
            </div>
          </div>
        )}

        {stampCardsMasterEnabled && stampJoinSlug && (
          <div className="fixed inset-0 z-[57] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <PublicStampJoinPage
              vendorSlug={stampJoinSlug}
              onOpenCardPath={(cardPath) => {
                const token = cardPath.replace(/^\/c\//, '').trim();
                setStampJoinSlug(null);
                setStampCardToken(token);
                try {
                  window.history.pushState({}, '', `/c/${token}`);
                } catch {
                  // ignore sandbox history restrictions
                }
              }}
              onOpenStampPrivacy={() =>
                openLegalPolicy('privacy', PRIVACY_STAMPS_SECTION_ID)
              }
              onBackHome={() => {
                setStampJoinSlug(null);
                setStampCardToken(null);
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore sandbox history restrictions
                }
              }}
            />
          </div>
        )}

        {stampCardsMasterEnabled && stampCardToken && (
          <div className="fixed inset-0 z-[57] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <CustomerStampCardPage
              token={stampCardToken}
              onBackHome={() => {
                setStampJoinSlug(null);
                setStampCardToken(null);
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore sandbox history restrictions
                }
              }}
            />
          </div>
        )}

        {bakerRespondToken && (
          <div className="fixed inset-0 z-[58] overflow-y-auto overflow-x-hidden overscroll-x-none bg-[#FAF7F2]">
            <BakerLeadRespondPage
              token={bakerRespondToken}
              onBackHome={() => {
                setBakerRespondToken(null);
                try {
                  window.history.pushState({}, '', '/');
                } catch {
                  // ignore sandbox history restrictions
                }
              }}
            />
          </div>
        )}

        {loyaltyModuleEnabled && discoverOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <FoodDiscoverPage
              vendors={allVendors}
              loyaltyOutlets={loyaltyOutlets}
              featuredVendorIds={loyaltyFeaturedIds}
              onBackHome={closeDiscover}
              onOpenOutletPage={openOutletPage}
              onOpenWallet={() => openWallet()}
              onOpenHowItWorks={openHowItWorks}
              onOpenListBusiness={() => {
                closeDiscover();
                handleOpenListModal('free');
              }}
            />
          </div>
        )}

        {loyaltyModuleEnabled && outletSlug && (() => {
          const matchedOutlet = allVendors.find(
            (v) =>
              !v.isDemo &&
              v.status !== 'paused' &&
              v.status !== 'pending_review' &&
              (v.slug.toLowerCase() === outletSlug.toLowerCase() ||
                v.id.toLowerCase() === outletSlug.toLowerCase())
          );
          if (!matchedOutlet) return null;
          return (
            <div className="fixed inset-0 z-[56] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
              <OutletPublicPage
                vendor={matchedOutlet}
                initialLoyalty={loyaltyOutlets[matchedOutlet.id]}
                currency={currency}
                authUser={authUser}
                onBackDiscover={openDiscover}
                onOpenWalletForOutlet={(slug) => openWallet(slug)}
                onRequestSignIn={() => {
                  setClaimHintSlug(null);
                  setClaimModalTab('login');
                  setClaimModalOpen(true);
                }}
                onToast={setNotice}
              />
            </div>
          );
        })()}

        {loyaltyModuleEnabled && howItWorksOpen && (
          <div className="fixed inset-0 z-[55] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <HowItWorksPage
              plans={loyaltyPlans}
              addons={loyaltyAddons}
              onBackHome={closeHowItWorks}
              onOpenDiscover={openDiscover}
              onOpenWallet={() => openWallet()}
              onOpenBusinessPortal={() => {
                closeHowItWorks();
                if (authUser) {
                  setDashboardInitialTab('loyalty');
                  setDashboardOpen(true);
                } else {
                  handleOpenListModal('free');
                }
              }}
            />
          </div>
        )}

        {loyaltyModuleEnabled && walletOpen && (
          <div className="fixed inset-0 z-[57] overflow-y-auto overflow-x-hidden overscroll-x-none bg-background">
            <CustomerWalletPage
              vendors={allVendors}
              loyaltyOutlets={loyaltyOutlets}
              initialOutletSlug={walletOutletSlug}
              onBackHome={closeWallet}
              onOpenDiscover={openDiscover}
              onOpenOutletPage={openOutletPage}
              onToast={setNotice}
            />
          </div>
        )}
      </Suspense>
    </div>
  );
}
