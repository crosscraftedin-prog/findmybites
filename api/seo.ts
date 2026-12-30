// Crawler & Social Preview Pre-Render Endpoint for Search Bots (Googlebot, Bingbot, WhatsApp, etc.)
// Serves semantic HTML, OpenGraph tags, Breadcrumbs, real vendor/product data, and compliant JSON-LD Schema
// directly from live Supabase while human browsers load the interactive React SPA.

import {
  buildShopProductSlug,
  findShopProductBySlug,
  formatPerGuestPriceLabel,
  getDefaultProductVariantIndex,
  getProductShopEligibility,
  type ShopItemType,
  type VendorShopVisibility,
} from '../src/utils/shopVisibility.ts';
import {
  DEFAULT_BUSINESS_NAME,
  buildHomepageFaqs,
  buildLlmsMarkdownFromSettings,
  buildOrganizationAlternateNames,
  buildOrganizationSameAs,
  normalizeOfficialSupportPhone,
  normalizePhoneForSchema,
  normalizeSupportPhoneDigits,
  parseDiscoverySettingsJson,
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
} from '../src/utils/discoverySettings.ts';
import { FINDMYBITES_SOCIAL_LINKS } from '../src/utils/socialLinks.ts';
import { isLoyaltyModuleEnabled } from './_lib/loyaltyApi.ts';
import { DEFAULT_STAMP_RETENTION_MONTHS, isStampCardsEnabled } from './_lib/stampCardsApi.ts';
import { DEFAULT_LEAD_RETENTION_DAYS } from '../src/data/leads.ts';
import {
  buildFoundingWaitlistWhatsAppUrl,
  getBusinessPlan,
  getCafeShopPlan,
  getFreePlan,
} from '../src/data/vendors.ts';
import {
  APPROVED_OFFER_TEXT,
  FOR_BAKERS_BENEFITS,
  FOR_BAKERS_FAQS,
  FOR_BAKERS_FOCUS_AREAS,
  FOR_BAKERS_FOCUS_AREAS_HEADLINE,
  FOR_BAKERS_H1,
  FOR_BAKERS_PRIMARY_CTA,
  FOR_BAKERS_SEASONAL_BANNER,
  FOR_BAKERS_SECONDARY_CTA,
  FOR_BAKERS_SEO_DESCRIPTION,
  FOR_BAKERS_SEO_TITLE,
  FOR_BAKERS_STEPS,
  FOR_BAKERS_SUBHEADING,
  buildForBakersWhatsAppHelpUrl,
  normalizeOfferPolicyText,
  selectRealHyderabadExampleBaker,
} from '../src/data/forBakersContent.ts';
import {
  renderLegalTabToHtml,
  type LegalPolicyTab,
} from '../src/data/legalPoliciesContent.ts';
import {
  HYDERABAD_LOCALITY_COORDS,
  buildVendorPageTitle,
  computeReliableDistanceKm,
  doesVendorExplicitlyServeLocality,
  getCanonicalLocationRedirectPath,
  hasDanglingTitleEnding,
  isVendorInCity,
  isVendorLocatedInLocality,
  normalizeLocationDisplay,
  normalizeLocationSlug,
  normalizeServiceAreas,
  trimTitleCleanly,
} from '../src/utils/locationNormalization.ts';
import {
  areAllVendorsInHyderabad,
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  getEffectiveVendorDescription,
  getEffectiveVendorTagline,
  getSpecificServiceAreas,
  hasConfirmedNewYearAvailability,
  isActualCakeOrBakeryVendor,
  isJunkOrTestVendor,
  isProductPriceUnconfirmed,
  isVendorVerified,
  vendorHasConfirmedEggless,
  vendorMatchesSeoCategoryStrict,
} from '../src/utils/vendorCatalogRules.ts';

const SITE_ORIGIN = 'https://www.findmybites.com';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-cover.png`;
const DEFAULT_OG_IMAGE_ALT = 'FindMyBites Hyderabad - Custom Cakes, Catering & Party Vendors';
const DEFAULT_CONTACT_EMAIL = 'hello@findmybites.com';
const DEFAULT_CONTACT_PHONE = '+91 77998 74374';
const LEGAL_ENTITY_NAME = 'JOSHUASUSHEEL KUMAR GOWADA';
const MEDIA_BUCKET = 'marketplace-media';
const BOXBITE_CATALOG_OBJECT = 'box-and-bite/catalog.json';

const COUNTRY_ISO: Record<string, string> = {
  India: 'IN',
  'Dubai / UAE': 'AE',
  'Sri Lanka': 'LK',
  Pakistan: 'PK',
  Bangladesh: 'BD',
  Nepal: 'NP',
};

const COUNTRY_CURRENCY: Record<string, { code: string; rate: number; symbol: string }> = {
  India: { code: 'INR', rate: 84, symbol: '₹' },
  'Dubai / UAE': { code: 'AED', rate: 3.67, symbol: 'AED ' },
  'Sri Lanka': { code: 'LKR', rate: 295, symbol: 'LKR ' },
  Pakistan: { code: 'PKR', rate: 278, symbol: 'PKR ' },
  Bangladesh: { code: 'BDT', rate: 119, symbol: '৳' },
  Nepal: { code: 'NPR', rate: 134, symbol: 'NPR ' },
};

const UPPERCASE_WORDS = new Set(['kphb', 'ncr', 'hsr', 'jp', 'btm', 'dlf', 'omr', 'hitec', 'upi', 'qr', 'dj', 'djs', 'av', 'nye']);

const STATE_NAME_SLUGS = new Set([
  'telangana',
  'andhra-pradesh',
  'karnataka',
  'maharashtra',
  'tamil-nadu',
  'delhi',
  'kerala',
  'west-bengal',
  'gujarat',
  'rajasthan',
  'uttar-pradesh',
  'madhya-pradesh',
  'punjab',
  'haryana',
  'bihar',
  'odisha',
  'assam',
  'goa',
  'india',
]);

// Duplicate category slugs consolidated via canonical to a single primary slug
const CANONICAL_CATEGORY_ALIAS: Record<string, string> = {
  'birthday-cakes': 'custom-cakes',
  'custom-birthday-cakes': 'custom-cakes',
  'cakes-near-me': 'custom-cakes',
  'christmas-plum-cakes': 'christmas-cakes',
  'plum-cakes': 'christmas-cakes',
  'nye-cakes': 'new-year-cakes',
  'new-year-cake': 'new-year-cakes',
  'brownies-near-me': 'brownies',
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function slugifySegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatWord(w: string): string {
  const lower = w.toLowerCase();
  if (!lower) return '';
  if (lower === 'and' || lower === '&') return '&';
  if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function humanizeSlug(slug: string): string {
  const normalizedSlug = normalizeLocationSlug(slug) || slug;
  const display = normalizeLocationDisplay(normalizedSlug.replace(/-/g, ' '));
  if (display) return display;
  return normalizedSlug
    .split('-')
    .filter(Boolean)
    .map((w) => formatWord(w))
    .join(' ')
    .replace(/\s+&\s+/g, ' & ');
}

function titleCasePlace(raw: string): string {
  return normalizeLocationDisplay(raw);
}

function trimAtWordBoundary(raw: string, maxLen: number): string {
  return trimTitleCleanly(raw, maxLen);
}

function buildSafeTitle(primary: string, brand = 'FindMyBites'): string {
  const suffix = ` | ${brand}`;
  const cleanPrimary = primary.replace(/\s+/g, ' ').trim();
  const full = `${cleanPrimary}${suffix}`;
  if (full.length <= 68) return full;
  const maxPrimary = 68 - suffix.length;
  if (maxPrimary >= 20) {
    return `${trimTitleCleanly(cleanPrimary, maxPrimary)}${suffix}`;
  }
  return trimTitleCleanly(cleanPrimary, 68);
}

function buildSafeDescription(raw: string): string {
  return trimTitleCleanly(raw, 155);
}

function formatPriceRangeForCountry(priceTier: string, country: string): string {
  const count = Math.max(1, Math.min(4, (priceTier || '$$').length));
  if (country === 'India') return '₹'.repeat(count);
  if (country === 'Bangladesh') return '৳'.repeat(count);
  return '$'.repeat(count);
}

interface VendorRecord {
  id: string;
  slug: string;
  bioHandle: string;
  name: string;
  category: string;
  extraCategories: string[];
  marketplace: string;
  city: string;
  state: string;
  country: string;
  area: string;
  serviceAreas: string[];
  specialties: string[];
  lat: number;
  lng: number;
  whatsappNumber: string;
  leadModeEnabled: boolean;
  priceTier: string;
  startingPriceUsd: number;
  rating: number;
  reviewCount: number;
  verified: boolean;
  claimStatus: 'none' | 'pending' | 'claimed';
  tagline: string;
  description: string;
  image: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  googleMapsUrl?: string;
  instagramUrl?: string;
  isDemo?: boolean;
  christmasSpecial?: boolean;
  shopVisibility?: VendorShopVisibility;
  orderingConfig?: {
    shopVisibility?: VendorShopVisibility;
    deliveryFeeUsd?: number;
    freeDeliveryAboveUsd?: number;
    minAdvanceHours?: number;
    minAdvanceHoursConfirmed?: boolean;
    minOrderUsd?: number;
    deliveryEnabled?: boolean;
    pickupEnabled?: boolean;
  };
  products: Array<{
    id: string;
    name: string;
    description: string;
    priceUsd: number;
    priceUnconfirmed?: boolean;
    priceConfirmed?: boolean;
    serves?: string;
    unitType?: string;
    foodType?: string;
    dietaryTags?: string[];
    variants?: Array<{ priceUsd?: number; label?: string; serves?: string }>;
    inStock?: boolean;
    image?: string;
    menuSection?: string;
    builderSection?: string;
    isPackage?: boolean;
    minOrderQty?: number;
    showInShop?: boolean;
    itemType?: ShopItemType;
    adminHiddenFromShop?: boolean;
    adminHiddenReason?: string;
    adminFeaturedInShop?: boolean;
  }>;
}

const DEFAULT_COMMISSION_POLICY_TEXT = APPROVED_OFFER_TEXT;

interface SiteContactAndPayment {
  businessName: string;
  contactEmail: string;
  contactPhone: string;
  grievanceOfficerName: string;
  grievanceOfficerAddress: string;
  leadRetentionDays: number;
  stampRetentionMonths: number;
  razorpayLive: boolean;
  commissionPolicyText: string;
  leadModeMasterEnabled: boolean;
  googleBusinessProfileUrl: string;
  googleReviewUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  youtubeUrl: string;
  linkedinUrl: string;
  whatsappBusinessUrl: string;
  googleSiteVerification: string;
  bingSiteVerification: string;
  appleDomainVerification: string;
}

interface PublicBoxBiteProduct {
  name: string;
  description: string;
  samplePriceInr?: number;
  bulkStartingPriceInr?: number;
  minOrderQty?: number;
}

const DEMO_VENDOR_SLUGS = new Set([
  'saffron-crumb-mumbai',
  'saffron-crumb-atelier-mumbai',
  'saffron-crumb',
  'royal-chaat-live-delhi',
  'chaat-royal-live-delhi',
  'chaat-royal-live',
  'botanical-bar-dubai',
  'marigold-decor-dubai',
  'velvet-petal-decor-dubai',
  'velvet-petal-decor',
  'festive-hamper-bengaluru',
  'ceylon-feast-colombo',
  'cinnamon-coast-caterers-colombo',
  'cinnamon-coast-caterers',
  'lahore-shahi-caterers',
  'shahi-tandoor-lahore',
  'dhaka-velvet-bakes',
  'himalayan-bloom-kathmandu',
  'marigold-house-kathmandu',
  'pulse-nights-mumbai',
  'karachi-sweet-home-baker',
  'colombo-moments-photo',
  'pastel-pop-balloons-bengaluru',
  'pop-and-twirl-balloons-bengaluru',
  'pop-twirl-balloons',
  'qasr-dates-mithai-dubai',
  'oasis-mocktail-cart-dubai',
  'oasis-mocktail-cart',
  'chhatarpur-villa-lawns-delhi',
  'spin360-booths-mumbai',
]);

function isDemoVendorKey(raw: string): boolean {
  const clean = raw.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  return Boolean(clean && DEMO_VENDOR_SLUGS.has(clean));
}

function normalizeLocalAssetImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.replace(/^(\/src\/assets\/images\/[^?#]+?)\.jpe?g([?#].*)?$/i, '$1.webp$2');
}

const PARTY_CATEGORY_SLUGS = new Set([
  'wedding-and-party-decor',
  'balloon-and-theme-birthday-decor',
  'event-and-wedding-planners',
  'djs-sound-and-live-bands',
  'photographers-and-videographers',
  'venues-farmhouses-and-villas',
  'photo-booths-and-360-spinners',
  'kids-entertainment-and-mascots',
  'anchors-emcees-and-performers',
  'makeup-hair-and-mehendi-artists',
  'event-rentals-furniture-and-tents',
  'lighting-av-and-cold-fireworks',
]);

const NON_BAKER_FOOD_SLUGS = new Set([
  'catering-services',
  'live-counters-and-food-stalls',
  'bar-mocktails-and-beverage-carts',
  'snack-boxes-and-party-platters',
  'mithai-chocolatiers-and-dates',
  'gifting-hampers-and-return-favors',
]);

function isPartyCategorySlug(slug: string): boolean {
  if (!slug) return false;
  if (PARTY_CATEGORY_SLUGS.has(slug)) return true;
  if (slug.includes('party-platters') || slug.includes('catering')) return false;
  return /(wedding-and-party|balloon|event-and-wedding|event-planner|wedding-planner|djs-|sound-and-live|photographer|videographer|venue|farmhouse|photo-booth|360-spinner|kids-entertainment|mascot|anchor|emcee|makeup|mehendi|event-rental|tent|lighting|cold-firework|decor)/.test(
    slug
  );
}

function isBakeryCategoryName(cat: string): boolean {
  const lower = cat.toLowerCase();
  return lower.includes('baker') || lower.includes('cake') || lower.includes('dessert');
}

function getVendorAllCategoryNames(v: VendorRecord): string[] {
  const out = new Set<string>([v.category]);
  for (const extra of v.extraCategories) {
    if (extra.trim()) out.add(extra.trim());
  }
  return Array.from(out);
}

function isVendorBaker(v: VendorRecord): boolean {
  return isActualCakeOrBakeryVendor(v);
}

function hasCustomPhoto(vendor: VendorRecord): boolean {
  return (
    Boolean(vendor.image) &&
    !vendor.image.includes('cat-bakers.png') &&
    !vendor.image.includes('images.unsplash.com/photo-1578985545062')
  );
}

function isIndexableVendor(vendor: VendorRecord): boolean {
  return !vendor.isDemo && !isJunkOrTestVendor(vendor) && vendor.products.length > 0 && hasCustomPhoto(vendor);
}

function extractExtraCategories(customLinks: unknown): string[] {
  if (!Array.isArray(customLinks)) return [];
  for (const item of customLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_extra_categories__' &&
      Array.isArray((item as Record<string, unknown>).categories)
    ) {
      return ((item as Record<string, unknown>).categories as unknown[])
        .map((c) => String(c || '').trim())
        .filter(Boolean);
    }
  }
  return [];
}

function extractShopVisibility(customLinks: unknown): VendorShopVisibility {
  if (!Array.isArray(customLinks)) return 'selected_items';
  for (const item of customLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_ordering_config__'
    ) {
      const cfg = (item as Record<string, unknown>).config as Record<string, unknown> | undefined;
      if (cfg?.shopVisibility === 'hide_all') return 'hide_all';
    }
  }
  return 'selected_items';
}

function extractOrderingConfig(customLinks: unknown): VendorRecord['orderingConfig'] | undefined {
  if (!Array.isArray(customLinks)) return undefined;
  for (const item of customLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_ordering_config__'
    ) {
      const cfg = (item as Record<string, unknown>).config as Record<string, unknown> | undefined;
      if (!cfg) return undefined;
      return {
        shopVisibility: cfg.shopVisibility === 'hide_all' ? 'hide_all' : 'selected_items',
        deliveryFeeUsd:
          typeof cfg.deliveryFeeUsd === 'number' && Number.isFinite(cfg.deliveryFeeUsd)
            ? cfg.deliveryFeeUsd
            : undefined,
        freeDeliveryAboveUsd:
          typeof cfg.freeDeliveryAboveUsd === 'number' && Number.isFinite(cfg.freeDeliveryAboveUsd)
            ? cfg.freeDeliveryAboveUsd
            : undefined,
        minAdvanceHours:
          typeof cfg.minAdvanceHours === 'number' && Number.isFinite(cfg.minAdvanceHours)
            ? cfg.minAdvanceHours
            : undefined,
        minAdvanceHoursConfirmed: cfg.minAdvanceHoursConfirmed === true ? true : undefined,
        minOrderUsd:
          typeof cfg.minOrderUsd === 'number' && Number.isFinite(cfg.minOrderUsd)
            ? cfg.minOrderUsd
            : undefined,
        deliveryEnabled: typeof cfg.deliveryEnabled === 'boolean' ? cfg.deliveryEnabled : undefined,
        pickupEnabled: typeof cfg.pickupEnabled === 'boolean' ? cfg.pickupEnabled : undefined,
      };
    }
  }
  return undefined;
}

function extractGoogleMapsUrlFromLinks(customLinks: unknown): string | undefined {
  if (!Array.isArray(customLinks)) return undefined;
  for (const item of customLinks) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).id === '__fmb_gbp_maps__'
    ) {
      const url = (item as Record<string, unknown>).url;
      if (typeof url === 'string' && url.trim()) return url.trim();
    }
  }
  return undefined;
}

function parseSupabaseVendor(row: Record<string, unknown>): VendorRecord | null {
  const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
  const name = typeof row.name === 'string' ? row.name.trim() : '';
  if (!slug || !name) return null;
  const marketplace = row.marketplace === 'party' ? 'party' : 'food';
  const rawProducts = Array.isArray(row.products) ? row.products : [];
  const products: VendorRecord['products'] = [];
  for (const item of rawProducts) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const rawVariants = Array.isArray(p.variants) ? p.variants : undefined;
    const variants = rawVariants
      ?.map((v) => {
        if (!v || typeof v !== 'object') return null;
        const vr = v as Record<string, unknown>;
        return {
          priceUsd: typeof vr.priceUsd === 'number' && Number.isFinite(vr.priceUsd) ? vr.priceUsd : undefined,
          label: typeof vr.label === 'string' ? vr.label.trim() : undefined,
          serves: typeof vr.serves === 'string' ? vr.serves.trim() : undefined,
        };
      })
      .filter((v): v is { priceUsd: number | undefined; label: string | undefined; serves: string | undefined } => v !== null);
    const rawItemType = p.itemType;
    const itemType: ShopItemType | undefined =
      rawItemType === 'product' || rawItemType === 'menu_item' || rawItemType === 'package'
        ? rawItemType
        : undefined;
    products.push({
      id: typeof p.id === 'string' ? p.id.trim() : '',
      name: typeof p.name === 'string' ? p.name.trim() : '',
      description: typeof p.description === 'string' ? p.description.trim() : '',
      priceUsd: typeof p.priceUsd === 'number' && Number.isFinite(p.priceUsd) && p.priceUsd > 0 ? p.priceUsd : 0,
      priceUnconfirmed: p.priceUnconfirmed === true ? true : undefined,
      priceConfirmed: p.priceConfirmed === true ? true : undefined,
      serves: typeof p.serves === 'string' && p.serves.trim() ? p.serves.trim() : undefined,
      unitType: typeof p.unitType === 'string' && p.unitType.trim() ? p.unitType.trim() : undefined,
      foodType: typeof p.foodType === 'string' && p.foodType.trim() ? p.foodType.trim() : undefined,
      dietaryTags: Array.isArray(p.dietaryTags)
        ? p.dietaryTags.map((t) => String(t || '').trim()).filter(Boolean)
        : undefined,
      variants: variants && variants.length > 0 ? variants : undefined,
      inStock: p.inStock === false ? false : true,
      image: normalizeLocalAssetImageUrl(p.image) || undefined,
      menuSection: typeof p.menuSection === 'string' && p.menuSection.trim() ? p.menuSection.trim() : undefined,
      builderSection: typeof p.builderSection === 'string' && p.builderSection.trim() ? p.builderSection.trim() : undefined,
      isPackage: p.isPackage === true ? true : undefined,
      minOrderQty:
        typeof p.minOrderQty === 'number' && Number.isFinite(p.minOrderQty) && p.minOrderQty > 0
          ? Math.round(p.minOrderQty)
          : undefined,
      showInShop: typeof p.showInShop === 'boolean' ? p.showInShop : undefined,
      itemType,
      adminHiddenFromShop: p.adminHiddenFromShop === true ? true : undefined,
      adminHiddenReason:
        typeof p.adminHiddenReason === 'string' && p.adminHiddenReason.trim()
          ? p.adminHiddenReason.trim()
          : undefined,
      adminFeaturedInShop: p.adminFeaturedInShop === true ? true : undefined,
    });
  }
  const dedupedProducts = filterPublicVendorProducts(products);

  const city =
    typeof row.city === 'string' && row.city.trim()
      ? normalizeLocationDisplay(row.city)
      : 'Hyderabad';
  const rawArea = typeof row.area === 'string' && row.area.trim() ? row.area.trim() : city;
  const area = normalizeLocationDisplay(rawArea) || city;
  const serviceAreas = normalizeServiceAreas(
    Array.isArray(row.service_areas)
      ? row.service_areas.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : []
  );
  const specialties = Array.isArray(row.specialties)
    ? row.specialties.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  const extraCategories = extractExtraCategories(row.custom_links);

  // Starting price is ALWAYS computed from the lowest visible item price (never stored separately)
  const startingPriceUsd = computeVendorStartingPriceUsd({ products: dedupedProducts });

  const claimStatus: 'none' | 'pending' | 'claimed' =
    row.claim_status === 'pending' || row.claim_status === 'claimed'
      ? row.claim_status
      : 'none';

  return {
    id: typeof row.id === 'string' ? row.id.trim() : slug,
    slug,
    bioHandle:
      typeof row.bio_handle === 'string' && row.bio_handle.trim() ? row.bio_handle.trim() : slug,
    name,
    category:
      typeof row.category === 'string' && row.category.trim()
        ? row.category.trim()
        : marketplace === 'party'
          ? 'Event & Wedding Planners'
          : 'Bakers & Cakes',
    extraCategories,
    marketplace,
    city,
    state:
      typeof row.state === 'string' && row.state.trim()
        ? normalizeLocationDisplay(row.state)
        : 'Telangana',
    country: typeof row.country === 'string' && row.country.trim() ? row.country.trim() : 'India',
    area,
    serviceAreas,
    specialties,
    lat: typeof row.lat === 'number' ? row.lat : 17.385,
    lng: typeof row.lng === 'number' ? row.lng : 78.4867,
    whatsappNumber: typeof row.whatsapp_number === 'string' ? row.whatsapp_number : '',
    leadModeEnabled: extractVendorLeadMode(row.custom_links),
    priceTier: typeof row.price_tier === 'string' ? row.price_tier : '$$',
    startingPriceUsd,
    rating:
      (typeof row.review_count === 'number' ? row.review_count : 0) > 0 &&
      typeof row.rating === 'number'
        ? row.rating
        : 0,
    reviewCount: typeof row.review_count === 'number' ? row.review_count : 0,
    verified: claimStatus !== 'pending' && row.verified === true,
    claimStatus,
    tagline: typeof row.tagline === 'string' ? row.tagline.trim() : '',
    description: typeof row.description === 'string' ? row.description.trim() : '',
    image: normalizeLocalAssetImageUrl(row.image),
    seoTitle:
      typeof row.seo_title === 'string' && row.seo_title.trim() ? row.seo_title.trim() : undefined,
    seoDescription:
      typeof row.seo_description === 'string' && row.seo_description.trim()
        ? row.seo_description.trim()
        : undefined,
    seoKeywords:
      typeof row.seo_keywords === 'string' && row.seo_keywords.trim()
        ? row.seo_keywords.trim()
        : undefined,
    googleMapsUrl:
      (typeof row.google_maps_url === 'string' && row.google_maps_url.trim()
        ? row.google_maps_url.trim()
        : undefined) || extractGoogleMapsUrlFromLinks(row.custom_links),
    instagramUrl:
      typeof row.instagram_url === 'string' && row.instagram_url.trim()
        ? row.instagram_url.trim()
        : undefined,
    isDemo:
      row.is_demo === true ||
      row.isDemo === true ||
      isDemoVendorKey(slug) ||
      (typeof row.bio_handle === 'string' && isDemoVendorKey(row.bio_handle)),
    christmasSpecial: Boolean(row.christmas_special),
    shopVisibility: extractShopVisibility(row.custom_links),
    orderingConfig: extractOrderingConfig(row.custom_links),
    products: dedupedProducts,
  };
}

function getSupabaseEnv(): { supaUrl: string; supaKey: string } | null {
  const supaUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !supaKey) return null;
  return { supaUrl, supaKey };
}

async function queryActiveVendors(options?: {
  fieldPath?: 'slug' | 'bioHandle';
  value?: string;
  cityFilter?: string;
}): Promise<VendorRecord[]> {
  const env = getSupabaseEnv();
  if (!env) return [];

  // Single-record lookup
  if (options?.fieldPath && options.value) {
    const params = new URLSearchParams({
      select: '*',
      status: 'eq.active',
      limit: '2',
    });
    const column = options.fieldPath === 'bioHandle' ? 'bio_handle' : options.fieldPath;
    params.set(column, `eq.${options.value}`);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(`${env.supaUrl}/rest/v1/vendors?${params.toString()}`, {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!resp.ok) return [];
      const rows = (await resp.json()) as Array<Record<string, unknown>>;
      return rows.map(parseSupabaseVendor).filter((v): v is VendorRecord => Boolean(v));
    } catch {
      return [];
    }
  }

  // Paginated fetch with optional SQL city filter (no fixed limit=100 cap)
  const pageSize = 200;
  const maxPages = 10;
  const out: VendorRecord[] = [];
  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      select: '*',
      status: 'eq.active',
      order: 'updated_at.desc',
      limit: String(pageSize),
      offset: String(page * pageSize),
    });
    if (options?.cityFilter) {
      const cleanCity = options.cityFilter.replace(/[*(),]/g, '').trim();
      if (cleanCity) {
        if (cleanCity.toLowerCase() === 'secunderabad') {
          params.set('or', '(city.ilike.*secunderabad*,city.ilike.*hyderabad*)');
        } else {
          params.set('city', `ilike.*${cleanCity}*`);
        }
      }
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(`${env.supaUrl}/rest/v1/vendors?${params.toString()}`, {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!resp.ok) break;
      const rows = (await resp.json()) as Array<Record<string, unknown>>;
      for (const r of rows) {
        const parsed = parseSupabaseVendor(r);
        if (parsed) out.push(parsed);
      }
      if (rows.length < pageSize) break;
    } catch {
      break;
    }
  }
  return out;
}

interface ApprovedPublicReview {
  id: string;
  authorName: string;
  rating: number;
  eventType: string;
  comment: string;
  orderReference?: string;
  vendorReply?: string;
  vendorRepliedAt?: string;
  createdAt: string;
}

const SEO_REVIEW_META_PREFIX = '__FMB_REV_META__:';

function parseApprovedReviewRow(row: Record<string, unknown>): ApprovedPublicReview | null {
  const rawComment = typeof row.comment === 'string' ? row.comment : '';
  let status = typeof row.status === 'string' ? row.status.trim().toLowerCase() : '';
  let comment = rawComment;
  let orderReference =
    typeof row.order_reference === 'string' && row.order_reference.trim()
      ? row.order_reference.trim()
      : undefined;
  let vendorReply =
    typeof row.vendor_reply === 'string' && row.vendor_reply.trim()
      ? row.vendor_reply.trim()
      : undefined;
  let vendorRepliedAt =
    typeof row.vendor_replied_at === 'string' && row.vendor_replied_at.trim()
      ? row.vendor_replied_at.trim()
      : undefined;

  if (rawComment.startsWith(SEO_REVIEW_META_PREFIX)) {
    const nl = rawComment.indexOf('\n');
    const jsonPart =
      nl >= 0
        ? rawComment.slice(SEO_REVIEW_META_PREFIX.length, nl)
        : rawComment.slice(SEO_REVIEW_META_PREFIX.length);
    comment = nl >= 0 ? rawComment.slice(nl + 1) : '';
    try {
      const meta = JSON.parse(jsonPart) as Record<string, unknown>;
      if (!status && typeof meta.status === 'string') {
        status = meta.status.trim().toLowerCase();
      }
      if (!orderReference && typeof meta.orderReference === 'string' && meta.orderReference.trim()) {
        orderReference = meta.orderReference.trim();
      }
      if (!vendorReply && typeof meta.vendorReply === 'string' && meta.vendorReply.trim()) {
        vendorReply = meta.vendorReply.trim();
      }
      if (!vendorRepliedAt && typeof meta.vendorRepliedAt === 'string' && meta.vendorRepliedAt.trim()) {
        vendorRepliedAt = meta.vendorRepliedAt.trim();
      }
    } catch {
      // ignore malformed envelope
    }
  }

  // Only approved reviews are ever shown publicly or included in ratings/JSON-LD
  if (status && status !== 'approved') return null;

  const rating = Number(row.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;

  return {
    id: String(row.id || ''),
    authorName:
      typeof row.author_name === 'string' && row.author_name.trim()
        ? row.author_name.trim()
        : 'Verified Customer',
    rating,
    eventType:
      typeof row.event_type === 'string' && row.event_type.trim()
        ? row.event_type.trim()
        : 'Customer Order',
    comment: comment.trim(),
    orderReference,
    vendorReply,
    vendorRepliedAt,
    createdAt:
      typeof row.created_at === 'string' && row.created_at.trim()
        ? row.created_at.slice(0, 10)
        : '',
  };
}

async function fetchApprovedVendorReviews(vendorId: string): Promise<ApprovedPublicReview[]> {
  const env = getSupabaseEnv();
  if (!env || !vendorId) return [];
  try {
    const params = new URLSearchParams({
      select: '*',
      vendor_id: `eq.${vendorId}`,
      order: 'created_at.desc',
      limit: '50',
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`${env.supaUrl}/rest/v1/reviews?${params.toString()}`, {
      headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<Record<string, unknown>>;
    return rows
      .map(parseApprovedReviewRow)
      .filter((r): r is ApprovedPublicReview => Boolean(r));
  } catch {
    return [];
  }
}

function extractVendorLeadMode(rawCustomLinks: unknown): boolean {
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

async function fetchSiteContactAndPayment(): Promise<SiteContactAndPayment> {
  const defaults: SiteContactAndPayment = {
    businessName: DEFAULT_BUSINESS_NAME,
    contactEmail: DEFAULT_CONTACT_EMAIL,
    contactPhone: DEFAULT_CONTACT_PHONE,
    grievanceOfficerName: '',
    grievanceOfficerAddress: '',
    leadRetentionDays: DEFAULT_LEAD_RETENTION_DAYS,
    stampRetentionMonths: DEFAULT_STAMP_RETENTION_MONTHS,
    razorpayLive: false,
    commissionPolicyText: DEFAULT_COMMISSION_POLICY_TEXT,
    leadModeMasterEnabled: true,
    googleBusinessProfileUrl: '',
    googleReviewUrl: '',
    instagramUrl: '',
    facebookUrl: '',
    youtubeUrl: '',
    linkedinUrl: '',
    whatsappBusinessUrl: '',
    googleSiteVerification: '',
    bingSiteVerification: '',
    appleDomainVerification: '',
  };
  const env = getSupabaseEnv();
  if (!env) return defaults;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(
      `${env.supaUrl}/rest/v1/site_settings?select=id,promo_enabled,site_title,site_description,site_keywords&id=in.(contact_info,payment_controls,commission_controls,lead_controls,discovery_controls)`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return defaults;
    const rows = (await resp.json()) as Array<Record<string, unknown>>;
    const contactRow = rows.find((r) => r.id === 'contact_info');
    const payRow = rows.find((r) => r.id === 'payment_controls');
    const commRow = rows.find((r) => r.id === 'commission_controls');
    const leadRow = rows.find((r) => r.id === 'lead_controls');
    const discoveryRow = rows.find((r) => r.id === 'discovery_controls');
    const discovery = parseDiscoverySettingsJson(discoveryRow?.site_keywords);

    let grievanceOfficerName = '';
    let grievanceOfficerAddress = '';
    if (contactRow && typeof contactRow.site_keywords === 'string' && contactRow.site_keywords.trim()) {
      try {
        const parsedContact = JSON.parse(contactRow.site_keywords) as Record<string, unknown>;
        if (typeof parsedContact.grievanceOfficerName === 'string') {
          grievanceOfficerName = parsedContact.grievanceOfficerName.trim();
        }
        if (typeof parsedContact.grievanceOfficerAddress === 'string') {
          grievanceOfficerAddress = parsedContact.grievanceOfficerAddress.trim();
        }
      } catch {
        // ignore malformed legacy value
      }
    }

    let leadRetentionDays = DEFAULT_LEAD_RETENTION_DAYS;
    let stampRetentionMonths = DEFAULT_STAMP_RETENTION_MONTHS;
    if (leadRow && typeof leadRow.site_keywords === 'string' && leadRow.site_keywords.trim()) {
      try {
        const parsedLead = JSON.parse(leadRow.site_keywords) as Record<string, unknown>;
        const rawDays = Math.round(Number(parsedLead.leadRetentionDays));
        if (Number.isFinite(rawDays) && rawDays >= 7 && rawDays <= 3650) {
          leadRetentionDays = rawDays;
        }
        const rawMonths = Math.round(Number(parsedLead.stampRetentionMonths));
        if (Number.isFinite(rawMonths) && rawMonths >= 1 && rawMonths <= 60) {
          stampRetentionMonths = rawMonths;
        }
      } catch {
        // ignore malformed JSON
      }
    }

    return {
      businessName: discovery.businessName || DEFAULT_BUSINESS_NAME,
      contactEmail:
        typeof contactRow?.site_title === 'string' && contactRow.site_title.trim()
          ? contactRow.site_title.trim()
          : DEFAULT_CONTACT_EMAIL,
      contactPhone: normalizeOfficialSupportPhone(
        typeof contactRow?.site_description === 'string' && contactRow.site_description.trim()
          ? contactRow.site_description.trim()
          : DEFAULT_CONTACT_PHONE
      ),
      grievanceOfficerName,
      grievanceOfficerAddress,
      leadRetentionDays,
      stampRetentionMonths,
      razorpayLive: Boolean(payRow?.promo_enabled),
      commissionPolicyText: normalizeOfferPolicyText(
        typeof commRow?.site_description === 'string' ? commRow.site_description : undefined
      ),
      leadModeMasterEnabled: leadRow ? Boolean(leadRow.promo_enabled) : true,
      googleBusinessProfileUrl: discovery.googleBusinessProfileUrl,
      googleReviewUrl: discovery.googleReviewUrl,
      instagramUrl: discovery.instagramUrl,
      facebookUrl: discovery.facebookUrl,
      youtubeUrl: discovery.youtubeUrl,
      linkedinUrl: discovery.linkedinUrl,
      whatsappBusinessUrl: discovery.whatsappBusinessUrl,
      googleSiteVerification: discovery.googleSiteVerification,
      bingSiteVerification: discovery.bingSiteVerification,
      appleDomainVerification: discovery.appleDomainVerification,
    };
  } catch {
    return defaults;
  }
}

async function fetchPublicBoxBiteProducts(): Promise<PublicBoxBiteProduct[]> {
  const env = getSupabaseEnv();
  if (!env) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `${env.supaUrl}/storage/v1/object/${MEDIA_BUCKET}/${BOXBITE_CATALOG_OBJECT}`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const parsed = (await resp.json()) as { products?: Array<Record<string, unknown>> };
    const products = Array.isArray(parsed.products) ? parsed.products : [];
    return products
      .filter((p) => p && p.active !== false && typeof p.name === 'string' && p.name.trim())
      .map((p) => ({
        name: String(p.name).trim(),
        description: typeof p.description === 'string' ? p.description.trim() : '',
        samplePriceInr:
          typeof p.samplePriceInr === 'number' && p.samplePriceInr > 0
            ? Math.round(p.samplePriceInr)
            : undefined,
        bulkStartingPriceInr:
          typeof p.bulkStartingPriceInr === 'number' && p.bulkStartingPriceInr > 0
            ? Math.round(p.bulkStartingPriceInr)
            : undefined,
        minOrderQty:
          typeof p.minOrderQty === 'number' && p.minOrderQty > 0 ? Math.round(p.minOrderQty) : undefined,
      }));
  } catch {
    return [];
  }
}

function safePublicImage(img?: string): string {
  const trimmed = img?.trim();
  if (!trimmed || trimmed.startsWith('data:')) return DEFAULT_OG_IMAGE;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  return `${SITE_ORIGIN}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

function buildServesCuisine(vendor: VendorRecord): string[] {
  const out = new Set<string>();
  const lower = vendor.category.toLowerCase();
  if (lower.includes('baker') || lower.includes('cake')) {
    out.add('Bakery');
    out.add('Desserts');
  } else if (lower.includes('catering') || lower.includes('counter')) {
    out.add('Indian Catering');
  } else {
    out.add(vendor.category);
  }
  for (const s of vendor.specialties.slice(0, 4)) {
    if (s.trim()) out.add(s.trim());
  }
  return Array.from(out);
}

function buildVendorCatalogHaystack(v: VendorRecord): string {
  return [
    v.name,
    v.category,
    ...v.extraCategories,
    ...v.specialties,
    v.tagline,
    v.description,
    ...v.products.map((p) => `${p.name} ${p.description}`),
  ]
    .join(' ')
    .toLowerCase();
}

function vendorMatchesLocality(v: VendorRecord, localitySlug: string): boolean {
  if (!localitySlug) return true;
  if (STATE_NAME_SLUGS.has(localitySlug)) return false;
  const locClean = localitySlug.replace(/-/g, ' ');
  const areaSlug = slugifySegment(v.area);
  if (areaSlug === localitySlug || v.area.toLowerCase().includes(locClean)) return true;
  return v.serviceAreas.some((sa) => {
    const saSlug = slugifySegment(sa);
    if (STATE_NAME_SLUGS.has(saSlug)) return false;
    return saSlug === localitySlug || sa.toLowerCase().includes(locClean);
  });
}

function vendorMatchesCategorySlug(v: VendorRecord, catSlug: string): boolean {
  return vendorMatchesSeoCategoryStrict(v, catSlug);
}

function buildActiveFooterHtml(
  indexableVendors: VendorRecord[],
  contact: SiteContactAndPayment,
  isParty = false
): string {
  // Only include cities and categories that actually have >= 1 active indexable vendor
  const cityMap = new Map<string, string>();
  const hydCatMap = new Map<string, string>();
  for (const v of indexableVendors) {
    const cSlug = normalizeLocationSlug(v.city);
    if (cSlug && !STATE_NAME_SLUGS.has(cSlug)) {
      cityMap.set(cSlug, normalizeLocationDisplay(v.city));
    }
    if (isVendorInCity(v, 'hyderabad')) {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug === 'home-bakers-and-cloud-kitchens' && !isVendorBaker(v)) {
          hydCatMap.set('home-food-and-cloud-kitchens', 'Home Food & Cloud Kitchens');
        } else if (catSlug) {
          hydCatMap.set(catSlug, catName);
        }
      }
      if (isVendorBaker(v)) {
        hydCatMap.set('new-year-cakes', 'New Year Cakes');
        hydCatMap.set('custom-cakes', 'Custom Cakes');
        hydCatMap.set('home-bakers', 'Home Bakers');
        if (vendorMatchesCategorySlug(v, 'christmas-cakes')) {
          hydCatMap.set('christmas-cakes', 'Christmas Cakes');
        }
        if (vendorMatchesCategorySlug(v, 'eggless-cakes')) {
          hydCatMap.set('eggless-cakes', 'Eggless Cakes');
        }
      }
    }
  }

  const cityLinks = Array.from(cityMap.entries())
    .map(
      ([slug, label]) =>
        `<a href="${SITE_ORIGIN}/city/${encodeURIComponent(slug)}">${escapeHtml(label)}</a>`
    )
    .join(' · ');

  const hydCatLinks = Array.from(hydCatMap.entries())
    .map(
      ([slug, label]) =>
        `<a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(slug)}">${escapeHtml(label)} in Hyderabad</a>`
    )
    .join(' · ');

  const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;
  const phoneDigits = contact.contactPhone.replace(/[^\d+]/g, '');
  const gbpUrlCheck = validateGoogleBusinessProfileUrl(contact.googleBusinessProfileUrl);
  const reviewUrlCheck = validateGoogleReviewUrl(contact.googleReviewUrl);
  const googleFooterParts: string[] = [];
  if (gbpUrlCheck.ok && gbpUrlCheck.value) {
    googleFooterParts.push(
      `<a href="${escapeHtml(gbpUrlCheck.value)}" rel="noopener noreferrer">Google Profile</a>`
    );
  }
  if (reviewUrlCheck.ok && reviewUrlCheck.value) {
    googleFooterParts.push(
      `<a href="${escapeHtml(reviewUrlCheck.value)}" rel="noopener noreferrer">Leave a Google Review</a>`
    );
  }
  const googleFooterSuffix = googleFooterParts.length ? ` · ${googleFooterParts.join(' · ')}` : '';

  const followSocialHtml = FINDMYBITES_SOCIAL_LINKS.map(
    (s) =>
      `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(s.ariaLabel)}">${escapeHtml(s.name)}</a>`
  ).join(' · ');

  return `<footer style="margin-top:40px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:13px;color:#555;">
    <nav aria-label="Active Hyderabad Categories and Pages">
      ${cityLinks ? `<p><strong>Active Cities:</strong> ${cityLinks}</p>` : ''}
      ${hydCatLinks ? `<p><strong>Hyderabad Categories:</strong> ${hydCatLinks}</p>` : ''}
      <p><strong>Explore ${escapeHtml(brandName)}:</strong>
        ${isLoyaltyModuleEnabled() ? `<a href="${SITE_ORIGIN}/discover">Discover Food &amp; Rewards</a> ·` : ''}
        <a href="${SITE_ORIGIN}/shop">Shop Products &amp; Packages</a> ·
        <a href="${SITE_ORIGIN}/box-and-bite">BOX &amp; BITE Corporate Gifting</a> ·
        <a href="${SITE_ORIGIN}/for-bakers">For Bakers &amp; Decorators (Free Store)</a>
      </p>
      <p><strong>Follow FindMyBites:</strong> ${followSocialHtml}</p>
      <p><strong>Legal &amp; Support:</strong>
        <a href="${SITE_ORIGIN}/about">About Us</a> ·
        <a href="${SITE_ORIGIN}/contact">Contact Us</a> ·
        <a href="${SITE_ORIGIN}/terms">Terms &amp; Conditions</a> ·
        <a href="${SITE_ORIGIN}/privacy">Privacy Policy</a> ·
        <a href="${SITE_ORIGIN}/refund-policy">Refund &amp; Cancellation Policy</a> ·
        <a href="${SITE_ORIGIN}/shipping-policy">Shipping &amp; Delivery Policy</a>
      </p>
    </nav>
    <p><strong>${isParty ? `PimpMyParty by ${escapeHtml(brandName)}` : escapeHtml(brandName)}</strong> · Operated by ${escapeHtml(LEGAL_ENTITY_NAME)} (Hyderabad, Telangana, India) · <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a> · <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact.contactPhone)}</a>${googleFooterSuffix}</p>
  </footer>`;
}

function renderHtml(params: {
  title: string;
  description: string;
  keywords: string;
  canonical: string;
  ogImage: string;
  ogImageAlt?: string;
  breadcrumbsHtml: string;
  h1: string;
  introParagraph: string;
  bodyHtml: string;
  footerHtml: string;
  jsonLdList: unknown[];
  isParty?: boolean;
  noIndex?: boolean;
  robotsContent?: string;
  siteContact?: SiteContactAndPayment;
  extraHeadHtml?: string;
}): string {
  const jsonLdTags = params.jsonLdList
    .map((schema) => `<script type="application/ld+json">${safeJsonLd(schema)}</script>`)
    .join('\n  ');
  const isParty = Boolean(params.isParty);
  const robotsContent =
    params.robotsContent ||
    (params.noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
  const brandName = params.siteContact?.businessName || DEFAULT_BUSINESS_NAME;
  const siteName = isParty ? `PimpMyParty by ${brandName}` : brandName;
  const brandColor = isParty ? '#db2777' : '#d95b16';
  const headerText = isParty
    ? `PimpMyParty by ${brandName} — Hyderabad Event & Party Vendors`
    : `${brandName} Hyderabad — Home Bakers, Catering & Party Vendors`;
  const resolvedOgImage = params.ogImage || DEFAULT_OG_IMAGE;
  const resolvedOgImageAlt =
    params.ogImageAlt && resolvedOgImage !== DEFAULT_OG_IMAGE
      ? params.ogImageAlt
      : DEFAULT_OG_IMAGE_ALT;

  const verificationMetaLines: string[] = [];
  if (params.siteContact?.googleSiteVerification) {
    verificationMetaLines.push(
      `<meta name="google-site-verification" content="${escapeHtml(params.siteContact.googleSiteVerification)}" />`
    );
  }
  const resolvedBingVerification =
    params.siteContact?.bingSiteVerification || '734C7DC88DCCD9D5ED2E45C791F2F85E';
  if (resolvedBingVerification) {
    verificationMetaLines.push(
      `<meta name="msvalidate.01" content="${escapeHtml(resolvedBingVerification)}" />`
    );
  }
  if (params.siteContact?.appleDomainVerification) {
    verificationMetaLines.push(
      `<meta name="apple-domain-verification" content="${escapeHtml(params.siteContact.appleDomainVerification)}" />`
    );
  }
  verificationMetaLines.push(
    `<meta name="p:domain_verify" content="775f42c14c4be0e35a370d80e007c471" />`
  );
  const verificationBlock = verificationMetaLines.length
    ? `\n  ${verificationMetaLines.join('\n  ')}`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
  <meta name="description" content="${escapeHtml(params.description)}" />
  <meta name="keywords" content="${escapeHtml(params.keywords)}" />
  <meta name="robots" content="${robotsContent}" />${verificationBlock}
  <link rel="canonical" href="${escapeHtml(params.canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(siteName)}" />
  <meta property="og:title" content="${escapeHtml(params.title)}" />
  <meta property="og:description" content="${escapeHtml(params.description)}" />
  <meta property="og:url" content="${escapeHtml(params.canonical)}" />
  <meta property="og:image" content="${escapeHtml(resolvedOgImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(resolvedOgImageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(params.title)}" />
  <meta name="twitter:description" content="${escapeHtml(params.description)}" />
  <meta name="twitter:image" content="${escapeHtml(resolvedOgImage)}" />
  <meta name="twitter:image:alt" content="${escapeHtml(resolvedOgImageAlt)}" />
  ${jsonLdTags}${params.extraHeadHtml ? `\n  ${params.extraHeadHtml}` : ''}
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#111;line-height:1.6;">
  <header style="padding-bottom:14px;border-bottom:1px solid #e5e7eb;margin-bottom:18px;">
    <a href="${SITE_ORIGIN}/" style="font-weight:800;text-decoration:none;color:${brandColor};font-size:18px;">${escapeHtml(headerText)}</a>
  </header>
  ${params.breadcrumbsHtml}
  <main>
    <h1>${escapeHtml(params.h1)}</h1>
    <p>${escapeHtml(params.introParagraph)}</p>
    ${params.bodyHtml}
  </main>
  ${params.footerHtml}
</body>
</html>`;
}

export interface VercelRequestLike {
  query?: Record<string, string | string[] | undefined>;
}

export interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  setHeader: (key: string, value: string) => void;
  send: (body: string) => void;
}

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

function renderVendorListItemHtml(
  v: VendorRecord,
  options?: {
    distanceKm?: number | null;
    distanceRefLabel?: string;
    deliveryFromLabel?: string;
    newYearMode?: boolean;
  }
): string {
  const curr = COUNTRY_CURRENCY[v.country] || COUNTRY_CURRENCY.India;
  const priceText =
    v.startingPriceUsd > 0
      ? ` · From ${escapeHtml(curr.symbol)}${Math.round(v.startingPriceUsd * curr.rate).toLocaleString('en-IN')}`
      : '';
  const confirmedLeadHours = getConfirmedAdvanceNoticeHours(v.orderingConfig);
  const leadTimeText =
    confirmedLeadHours !== null ? ` · ${confirmedLeadHours}h advance notice` : '';
  const egglessText = vendorHasConfirmedEggless(v) ? ' · Eggless options' : '';
  const ratingText =
    v.reviewCount > 0 && v.rating > 0
      ? ` · Rated ${v.rating.toFixed(1)}/5 (${v.reviewCount})`
      : ' · New on FindMyBites';
  const statusBadge =
    v.claimStatus === 'pending'
      ? ' · Unclaimed listing'
      : isVendorVerified(v)
        ? ' · Verified (identity & menu confirmed by FindMyBites)'
        : '';
  const deliveryNote = options?.deliveryFromLabel
    ? ` · ${escapeHtml(options.deliveryFromLabel)}`
    : '';
  const areaLabel =
    v.area && v.area.toLowerCase() !== v.city.toLowerCase() ? `${v.area}, ${v.city}` : v.city;
  const distKm = options?.distanceKm;
  const distanceText =
    typeof distKm === 'number' && Number.isFinite(distKm) && distKm >= 0.2
      ? ` · ~${distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`}${
          options?.distanceRefLabel ? ` from ${escapeHtml(options.distanceRefLabel)}` : ' away'
        }`
      : '';
  const maxItems = options?.newYearMode ? 6 : 3;
  const sampleProducts = v.products
    .filter((p) => p.name && p.name.trim())
    .slice(0, maxItems)
    .map((p) => {
      const elig = getProductShopEligibility(v, p);
      const effectiveUsd = elig.effectivePriceUsd > 0 ? elig.effectivePriceUsd : p.priceUsd;
      const localPrice =
        !isProductPriceUnconfirmed(p) && effectiveUsd > 0 ? Math.round(effectiveUsd * curr.rate) : 0;
      return localPrice > 0
        ? `${escapeHtml(p.name)} (${escapeHtml(curr.symbol)}${localPrice.toLocaleString('en-IN')})`
        : escapeHtml(p.name);
    });
  const extraCount = v.products.filter((p) => p.name && p.name.trim()).length - sampleProducts.length;
  const productsLine =
    sampleProducts.length > 0
      ? `<p style="margin:3px 0 0;color:#555;font-size:13px;">Menu items: ${sampleProducts.join(' · ')}${extraCount > 0 ? ` · +${extraCount} more on storefront` : ''}</p>`
      : '';
  const newYearNoteLine =
    options?.newYearMode && !hasConfirmedNewYearAvailability(v)
      ? `<p style="margin:4px 0 0;color:#92400e;font-size:13px;font-weight:600;">Ask baker to confirm New Year availability · <a href="${SITE_ORIGIN}/v/${encodeURIComponent(v.slug)}" style="color:#d95b16;font-weight:700;">View Storefront &amp; Get a quote</a></p>`
      : options?.newYearMode
        ? `<p style="margin:4px 0 0;color:#047857;font-size:13px;font-weight:600;"><a href="${SITE_ORIGIN}/v/${encodeURIComponent(v.slug)}" style="color:#d95b16;font-weight:700;">View Storefront &amp; Get a quote</a></p>`
        : '';
  const cleanTagline = getEffectiveVendorTagline(v);
  return `<li style="margin-bottom:14px;">
    <a href="${SITE_ORIGIN}/v/${encodeURIComponent(v.slug)}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(v.name)}</a>
    <span> — ${escapeHtml(v.category)} in ${escapeHtml(areaLabel)}${deliveryNote}${distanceText}${priceText}${leadTimeText}${egglessText}${ratingText}${statusBadge}</span>
    ${cleanTagline ? `<p style="margin:4px 0 0;color:#444;font-size:14px;">${escapeHtml(cleanTagline)}</p>` : ''}
    ${productsLine}
    ${newYearNoteLine}
  </li>`;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  const rawPathParam = req.query?.path;
  const rawPath = Array.isArray(rawPathParam) ? rawPathParam[0] || '' : rawPathParam || '';
  const cleanPath = rawPath.replace(/^\/+|\/+$/g, '').slice(0, 180);

  // Permanent 301 redirect for typo location URLs (e.g. /hyderabad/sesunderabad/custom-cakes -> /hyderabad/secunderabad/custom-cakes)
  if (cleanPath) {
    const redirectPath = getCanonicalLocationRedirectPath(`/${cleanPath}`);
    if (redirectPath) {
      res.setHeader('Location', `${SITE_ORIGIN}${redirectPath}`);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(301).send('');
      return;
    }
  }

  const segments = cleanPath ? cleanPath.split('/').map(safeDecodeSegment) : [];

  if (cleanPath.toLowerCase() === 'llms.txt') {
    const [contact, allActive] = await Promise.all([
      fetchSiteContactAndPayment(),
      queryActiveVendors(),
    ]);
    const liveVendors = allActive.filter(isIndexableVendor).map((v) => {
      const curr = COUNTRY_CURRENCY[v.country] || COUNTRY_CURRENCY.India;
      const startingPriceInr =
        v.startingPriceUsd > 0 && curr.code === 'INR'
          ? Math.round(v.startingPriceUsd * curr.rate)
          : undefined;
      return {
        name: v.name,
        slug: v.slug,
        category: v.category,
        area: v.area,
        city: v.city,
        startingPriceInr,
      };
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).send(
      buildLlmsMarkdownFromSettings(contact, {
        includeLoyalty: isLoyaltyModuleEnabled(),
        activeVendors: liveVendors,
      })
    );
    return;
  }

  if (cleanPath.toLowerCase() === 'bingsiteauth.xml') {
    const contact = await fetchSiteContactAndPayment();
    const bingKey = (contact.bingSiteVerification || '734C7DC88DCCD9D5ED2E45C791F2F85E').trim();
    const xml = `<?xml version="1.0"?>\n<users>\n\t<user>${escapeHtml(bingKey)}</user>\n</users>\n`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    res.status(200).send(xml);
    return;
  }

  if (
    !isLoyaltyModuleEnabled() &&
    segments.length > 0 &&
    (segments[0] === 'discover' ||
      segments[0] === 'how-it-works' ||
      segments[0] === 'wallet' ||
      segments[0] === 'b')
  ) {
    const contact = await fetchSiteContactAndPayment();
    const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const html = renderHtml({
      title: `Coming soon | ${brandName}`,
      description: 'This page is coming soon.',
      keywords: brandName,
      canonical: `${SITE_ORIGIN}/${cleanPath}`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: '',
      h1: 'Coming soon',
      introParagraph: 'This section is not available yet. Please check back later.',
      bodyHtml: `<p><a href="${SITE_ORIGIN}/">Return to ${escapeHtml(brandName)}</a></p>`,
      footerHtml: '',
      siteContact: contact,
      noIndex: true,
      robotsContent: 'noindex, nofollow',
      jsonLdList: [],
    });
    res.status(200).send(html);
    return;
  }

  if (segments.length > 0 && (segments[0] === 's' || segments[0] === 'c')) {
    const contact = await fetchSiteContactAndPayment();
    const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;
    const enabled = isStampCardsEnabled();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const html = renderHtml({
      title: enabled ? `Stamp Card | ${brandName}` : `Coming soon | ${brandName}`,
      description: enabled
        ? 'Digital stamp card on FindMyBites.'
        : 'This page is coming soon.',
      keywords: brandName,
      canonical: `${SITE_ORIGIN}/${cleanPath}`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: '',
      h1: enabled ? 'Stamp Card' : 'Coming soon',
      introParagraph: enabled
        ? 'Open this page in your browser to view or join this stamp card.'
        : 'This section is not available yet. Please check back later.',
      bodyHtml: `<p><a href="${SITE_ORIGIN}/">Return to ${escapeHtml(brandName)}</a></p>`,
      footerHtml: '',
      siteContact: contact,
      noIndex: true,
      robotsContent: 'noindex, nofollow',
      jsonLdList: [],
    });
    res.status(200).send(html);
    return;
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  // =========================================================================
  // Case 0A: Homepage (/)
  // =========================================================================
  if (segments.length === 0) {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const hydVendors = indexable.filter((v) => isVendorInCity(v, 'hyderabad'));

    const hydCategories = new Map<string, string>();
    const hydLocalities = new Map<string, { label: string; catSlug: string; catLabel: string }>();
    const hydEgglessLocalities = new Map<string, string>();
    for (const v of hydVendors) {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug === 'home-bakers-and-cloud-kitchens' && !isVendorBaker(v)) {
          hydCategories.set('home-food-and-cloud-kitchens', 'Home Food & Cloud Kitchens');
        } else if (catSlug) {
          hydCategories.set(catSlug, catName);
        }
      }
      const matchesEggless = isVendorBaker(v) && vendorMatchesCategorySlug(v, 'eggless-cakes');
      if (isVendorBaker(v)) {
        hydCategories.set('new-year-cakes', 'New Year Cakes');
        hydCategories.set('custom-cakes', 'Custom Cakes');
        hydCategories.set('home-bakers', 'Home Bakers');
        if (vendorMatchesCategorySlug(v, 'christmas-cakes')) {
          hydCategories.set('christmas-cakes', 'Christmas Cakes');
        }
        if (matchesEggless) {
          hydCategories.set('eggless-cakes', 'Eggless Cakes');
        }
      }
      const areaSlug = normalizeLocationSlug(v.area);
      const primaryCatSlug = isVendorBaker(v)
        ? 'custom-cakes'
        : slugifySegment(v.category) === 'home-bakers-and-cloud-kitchens'
          ? 'home-food-and-cloud-kitchens'
          : slugifySegment(v.category);
      if (areaSlug && areaSlug !== 'hyderabad' && !STATE_NAME_SLUGS.has(areaSlug) && primaryCatSlug) {
        if (!hydLocalities.has(areaSlug)) {
          hydLocalities.set(areaSlug, {
            label: v.area,
            catSlug: primaryCatSlug,
            catLabel: isVendorBaker(v)
              ? 'Custom Cakes'
              : primaryCatSlug === 'home-food-and-cloud-kitchens'
                ? 'Home Food & Cloud Kitchens'
                : v.category,
          });
        }
        if (matchesEggless && !hydEgglessLocalities.has(areaSlug)) {
          hydEgglessLocalities.set(areaSlug, v.area);
        }
      }
      if (matchesEggless) {
        for (const sa of v.serviceAreas) {
          const saSlug = normalizeLocationSlug(sa);
          if (saSlug && saSlug !== 'hyderabad' && !STATE_NAME_SLUGS.has(saSlug) && !hydEgglessLocalities.has(saSlug)) {
            hydEgglessLocalities.set(saSlug, sa);
          }
        }
      }
    }

    const homepageFaqs = buildHomepageFaqs(contact, indexable);
    const verifiedHydCount = hydVendors.filter(isVendorVerified).length;
    const totalHydProducts = hydVendors.reduce((sum, v) => sum + v.products.length, 0);
    const countSummaryLine = hydVendors.length
      ? `<p style="font-size:14px;color:#444;">Showing <strong>${hydVendors.length}</strong> active ${
          hydVendors.length === 1 ? 'vendor' : 'vendors'
        }${verifiedHydCount > 0 ? ` (${verifiedHydCount} verified — identity &amp; menu confirmed by FindMyBites)` : ''} with <strong>${totalHydProducts}</strong> menu ${
          totalHydProducts === 1 ? 'item' : 'items'
        } across Hyderabad &amp; Secunderabad. Paid partner storefronts may appear first.</p>`
      : '';

    const vendorsHtml = hydVendors.length
      ? `<section><h2>Active Hyderabad &amp; Secunderabad Bakers, Caterers &amp; Party Vendors (${hydVendors.length})</h2>${countSummaryLine}<ul style="padding-left:18px;">${hydVendors
          .map((v) => renderVendorListItemHtml(v))
          .join('')}</ul></section>`
      : '';

    const categoriesHtml = hydCategories.size
      ? `<section><h2>Browse Hyderabad Categories</h2><ul style="padding-left:18px;">${Array.from(
          hydCategories.entries()
        )
          .map(
            ([slug, label]) =>
              `<li><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(slug)}">${escapeHtml(label)} in Hyderabad</a></li>`
          )
          .join('')}</ul></section>`
      : '';

    const localitiesHtml =
      hydLocalities.size || hydEgglessLocalities.size
        ? `<section><h2>Hyderabad Neighbourhoods with Active Listings</h2><ul style="padding-left:18px;">${Array.from(
            hydLocalities.entries()
          )
            .map(
              ([locSlug, info]) =>
                `<li><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(locSlug)}/${encodeURIComponent(info.catSlug)}">${escapeHtml(info.catLabel)} in ${escapeHtml(info.label)}, Hyderabad</a></li>`
            )
            .join('')}${Array.from(hydEgglessLocalities.entries())
            .slice(0, 12)
            .map(
              ([locSlug, label]) =>
                `<li><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(locSlug)}/eggless-cakes">Eggless Cakes in ${escapeHtml(label)}, Hyderabad</a></li>`
            )
            .join('')}<li><a href="${SITE_ORIGIN}/city/hyderabad">All Hyderabad Vendors</a></li></ul></section>`
        : `<section><h2>Explore Hyderabad</h2><p><a href="${SITE_ORIGIN}/city/hyderabad">Browse all Hyderabad listings</a></p></section>`;

    const coreLinksHtml = `<section><h2>Discovery, Gifting &amp; For Vendors</h2><ul style="padding-left:18px;">
      ${isLoyaltyModuleEnabled() ? `<li><a href="${SITE_ORIGIN}/discover">Discover Cafes, Bakeries, Restaurants &amp; Digital Rewards</a></li>` : ''}
      <li><a href="${SITE_ORIGIN}/box-and-bite">BOX &amp; BITE Corporate Gifting &amp; Snack Boxes</a></li>
      <li><a href="${SITE_ORIGIN}/for-bakers">Free Website, QR Poster &amp; Quote Inbox for Bakers and Decorators</a></li>
    </ul></section>`;

    const faqHtml = `<section style="margin-top:24px;"><h2>Frequently Asked Questions</h2>${homepageFaqs
      .map((f) => `<h3 style="margin-bottom:4px;">${escapeHtml(f.question)}</h3><p style="margin-top:0;">${escapeHtml(f.answer)}</p>`)
      .join('')}</section>`;

    const schemaPhone = normalizePhoneForSchema(contact.contactPhone);
    const sameAs = buildOrganizationSameAs(contact);
    const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;

    const orgSchema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: brandName,
      alternateName: buildOrganizationAlternateNames(brandName),
      legalName: LEGAL_ENTITY_NAME,
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/pwa-512x512.png`,
      email: contact.contactEmail,
      telephone: schemaPhone,
      contactPoint: [
        {
          '@type': 'ContactPoint',
          telephone: schemaPhone,
          email: contact.contactEmail,
          contactType: 'customer support',
          areaServed: 'IN',
        },
      ],
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Hyderabad',
        addressRegion: 'Telangana',
        addressCountry: 'IN',
      },
      areaServed: { '@type': 'City', name: 'Hyderabad' },
    };
    if (sameAs.length > 0) {
      orgSchema.sameAs = sameAs;
    }

    const hydNewYearBakers = hydVendors.filter((v) =>
      vendorMatchesCategorySlug(v, 'new-year-cakes')
    );
    const hydNewYearItemCount = hydNewYearBakers.reduce(
      (sum, v) => sum + v.products.filter((p) => p.name && p.name.trim()).length,
      0
    );
    const newYearFeatureHtml = hydNewYearBakers.length
      ? `<section style="margin-bottom:20px;padding:16px;border:1px solid #f59e0b;border-radius:12px;background:#fffbeb;">
          <h2 style="margin-top:0;">New Year Cakes in Hyderabad (${hydNewYearBakers.length} Active Bakers · ${hydNewYearItemCount} Menu Items)</h2>
          <p style="margin:6px 0 10px;font-size:14px;color:#444;">Browse real active Hyderabad &amp; Secunderabad bakers and their listed menus and INR prices. Ask each baker to confirm New Year availability via Get a quote or WhatsApp.</p>
          <p style="margin:0;"><a href="${SITE_ORIGIN}/hyderabad/new-year-cakes" style="font-weight:700;color:#d95b16;">Browse New Year Cakes in Hyderabad →</a> · <a href="${SITE_ORIGIN}/hyderabad/christmas-cakes" style="color:#555;">Christmas Cakes in Hyderabad</a></p>
        </section>`
      : '';

    const html = renderHtml({
      title: `${brandName} Hyderabad | Custom Cakes, New Year Cakes, Catering & Decor`,
      description: `Order custom cakes, New Year cakes, party catering and decor from local home bakers and vendors in Hyderabad & Secunderabad. ${contact.commissionPolicyText}`,
      keywords:
        `new year cakes Hyderabad, custom cakes Hyderabad, home bakers Hyderabad, party catering Hyderabad, Christmas cakes Hyderabad, ${brandName}`,
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: '',
      h1: 'Custom Cakes, New Year Cakes, Party Catering & Decor in Hyderabad',
      introParagraph: `Order custom cakes, New Year cakes, party catering & decor from local home bakers and vendors in Hyderabad & Secunderabad. ${contact.commissionPolicyText}`,
      bodyHtml: `${newYearFeatureHtml}${vendorsHtml}${categoriesHtml}${localitiesHtml}${coreLinksHtml}${faqHtml}`,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        orgSchema,
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: brandName,
          url: `${SITE_ORIGIN}/`,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${SITE_ORIGIN}/?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: homepageFaqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: { '@type': 'Answer', text: f.answer },
          })),
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

  // =========================================================================
  // Case 0B: Dedicated Static / Core Platform Pages
  // /box-and-bite, /contact, /for-bakers, and Legal Policies
  // =========================================================================
  const singlePageSlug = segments.length === 1 ? segments[0] : '';

  if (singlePageSlug === 'box-and-bite') {
    const [products, allActive, contact] = await Promise.all([
      fetchPublicBoxBiteProducts(),
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const catalogHtml = products.length
      ? `<section><h2>Curated Corporate Boxes &amp; Hampers</h2><div style="display:grid;gap:12px;">${products
          .map((p) => {
            const priceLine =
              p.bulkStartingPriceInr || p.samplePriceInr
                ? ` — ₹${(p.bulkStartingPriceInr || p.samplePriceInr)!.toLocaleString('en-IN')}`
                : '';
            const moqLine = p.minOrderQty ? ` (Minimum order: ${p.minOrderQty})` : '';
            return `<article style="border:1px solid #e5e7eb;padding:14px;border-radius:10px;"><h3>${escapeHtml(p.name)}${priceLine}</h3><p>${escapeHtml(p.description)}${escapeHtml(moqLine)}</p></article>`;
          })
          .join('')}</div></section>`
      : `<section><p>Request custom corporate snack boxes, onboarding hampers, and festive office gifting quotes in Hyderabad directly via WhatsApp.</p></section>`;

    const canonical = `${SITE_ORIGIN}/box-and-bite`;
    const html = renderHtml({
      title: buildSafeTitle('BOX & BITE Corporate Gifting Hyderabad'),
      description: buildSafeDescription(
        'Corporate gifting hampers, festive office boxes, and custom snack boxes in Hyderabad by BOX & BITE on FindMyBites. Request custom quotes on WhatsApp.'
      ),
      keywords:
        'corporate gifting Hyderabad, snack boxes Hyderabad, festive hampers Hyderabad, BOX & BITE, FindMyBites',
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>BOX &amp; BITE Corporate Gifting</span></nav>`,
      h1: 'BOX & BITE Corporate Gifting & Snack Boxes in Hyderabad',
      introParagraph:
        'Curated corporate gifting hampers, team celebration boxes, and snack boxes for offices and events across Hyderabad.',
      bodyHtml: `${catalogHtml}<p><a href="${SITE_ORIGIN}/contact">Contact our Hyderabad corporate gifting team</a></p>`,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'BOX & BITE', item: canonical },
          ],
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

  if (singlePageSlug === 'for-bakers') {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const freePlan = getFreePlan();
    const businessPlan = getBusinessPlan();
    const cafeShopPlan = getCafeShopPlan();
    const whatsAppHelpUrl = buildForBakersWhatsAppHelpUrl(contact.contactPhone);
    const bizWaitlistHref = buildFoundingWaitlistWhatsAppUrl(contact.contactPhone, 'business');
    const cafeWaitlistHref = buildFoundingWaitlistWhatsAppUrl(contact.contactPhone, 'pro');
    const bizMonthly = businessPlan.pricesByCurrency.INR;
    const bizFounding = businessPlan.foundingMonthlyInr ?? 199;
    const bizYearly = businessPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN');
    const cafeMonthly = cafeShopPlan.pricesByCurrency.INR;
    const cafeFounding = cafeShopPlan.foundingMonthlyInr ?? 249;
    const cafeYearly = cafeShopPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN');
    const foundingLimit = businessPlan.foundingVendorLimit ?? 50;
    const trialDays = businessPlan.freeTrialDays ?? 30;
    const exampleVendor = selectRealHyderabadExampleBaker(indexable);

    const exampleProducts = exampleVendor?.products?.slice(0, 3) || [];
    const exampleStartingInr = exampleVendor
      ? exampleVendor.startingPriceUsd > 0
        ? Math.round(exampleVendor.startingPriceUsd * 84)
        : (exampleVendor.products || []).reduce((min, p) => {
            const val = Math.round((Number(p.priceUsd) || 0) * 84);
            return val > 0 && (min === 0 || val < min) ? val : min;
          }, 0)
      : 0;

    const seasonalHtml = FOR_BAKERS_SEASONAL_BANNER.enabled
      ? `<p><strong>${escapeHtml(FOR_BAKERS_SEASONAL_BANNER.label)}:</strong> ${escapeHtml(FOR_BAKERS_SEASONAL_BANNER.text)}</p>`
      : '';

    const exampleHtml = exampleVendor
      ? `<section>
        <h2>See what your bakery page looks like (Real Live Example)</h2>
        <article>
          <h3><a href="${SITE_ORIGIN}/v/${encodeURIComponent(exampleVendor.slug)}">${escapeHtml(exampleVendor.name)}</a></h3>
          <p>${escapeHtml(exampleVendor.category)} · ${escapeHtml(normalizeLocationDisplay(exampleVendor.area || exampleVendor.city || 'Hyderabad'))}, ${escapeHtml(normalizeLocationDisplay(exampleVendor.city || 'Hyderabad'))}${exampleStartingInr > 0 ? ` · From ₹${exampleStartingInr.toLocaleString('en-IN')}` : ''}</p>
          ${exampleVendor.tagline ? `<p>${escapeHtml(exampleVendor.tagline)}</p>` : ''}
          ${
            exampleProducts.length > 0
              ? `<ul>${exampleProducts
                  .map((p) => {
                    const inr = Math.round((Number(p.priceUsd) || 0) * 84);
                    return `<li>${escapeHtml(p.name)}${inr > 0 ? ` — ₹${inr.toLocaleString('en-IN')}` : ''}</li>`;
                  })
                  .join('')}</ul>`
              : ''
          }
          <p><a href="${SITE_ORIGIN}/v/${encodeURIComponent(exampleVendor.slug)}">View live storefront (${escapeHtml(SITE_ORIGIN)}/v/${escapeHtml(exampleVendor.slug)})</a></p>
        </article>
      </section>`
      : `<section>
        <h2>See live Hyderabad bakeries on FindMyBites</h2>
        <p><a href="${SITE_ORIGIN}/hyderabad/home-bakers">Browse active Hyderabad home bakers and live INR menus</a></p>
      </section>`;

    const canonical = `${SITE_ORIGIN}/for-bakers`;
    const bodyHtml = `${seasonalHtml}
      <section>
        <p><strong>${escapeHtml(contact.commissionPolicyText)}</strong></p>
        <p><a href="${SITE_ORIGIN}/?action=list-free">${escapeHtml(FOR_BAKERS_PRIMARY_CTA)}</a> · <a href="${escapeHtml(whatsAppHelpUrl)}" rel="noopener noreferrer">${escapeHtml(FOR_BAKERS_SECONDARY_CTA)}</a></p>
      </section>
      <section>
        <h2>How it works — Go live in 3 simple steps</h2>
        <ol>
          ${FOR_BAKERS_STEPS.map(
            (s) => `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.description)}</li>`
          ).join('')}
        </ol>
      </section>
      ${exampleHtml}
      <section>
        <h2>Included in your free storefront</h2>
        <ul>
          ${FOR_BAKERS_BENEFITS.map(
            (b) => `<li><strong>${escapeHtml(b.title)}:</strong> ${escapeHtml(b.description)}</li>`
          ).join('')}
        </ul>
      </section>
      <section>
        <h2>${escapeHtml(FOR_BAKERS_FOCUS_AREAS_HEADLINE)}</h2>
        <p>${FOR_BAKERS_FOCUS_AREAS.map(
          (a) => `<a href="${SITE_ORIGIN}${escapeHtml(a.href)}">${escapeHtml(a.name)} Custom Cakes</a>`
        ).join(' · ')}</p>
      </section>
      <section>
        <h2>Free Plan (₹0 forever) vs Optional Paid Plans</h2>
        <p>${escapeHtml(contact.commissionPolicyText)} Paid plans are completely optional and never required to list.</p>
        <h3>${escapeHtml(freePlan.name)} — ₹0 / forever (Live Now)</h3>
        <ul>${freePlan.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
        <h3>${escapeHtml(businessPlan.name)} (Waitlist · Coming Soon) — ₹${bizMonthly}/month (Founding ₹${bizFounding}/month) or ₹${bizYearly}/year</h3>
        <p>Optional upgrade for home bakers, caterers &amp; event teams (${trialDays}-day free trial · first ${foundingLimit} paid stores shared across both paid plans get Founding pricing · no payment collected today).</p>
        <ul>${businessPlan.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
        ${businessPlan.plannedFeatures?.length ? `<h4>Planned (Coming soon)</h4><ul>${businessPlan.plannedFeatures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : ''}
        <h3>${escapeHtml(cafeShopPlan.name)} (Waitlist · Coming Soon) — ₹${cafeMonthly}/month (Founding ₹${cafeFounding}/month) or ₹${cafeYearly}/year</h3>
        <p>Optional upgrade for cafes, bakeries &amp; walk-in shops (${trialDays}-day free trial · no payment collected today).</p>
        <ul>${cafeShopPlan.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
        ${cafeShopPlan.plannedFeatures?.length ? `<h4>Planned (Coming soon)</h4><ul>${cafeShopPlan.plannedFeatures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : ''}
        <p><a href="${escapeHtml(bizWaitlistHref)}" rel="noopener noreferrer">Join optional Founding Business Plan Waitlist</a> · <a href="${escapeHtml(cafeWaitlistHref)}" rel="noopener noreferrer">Join optional Founding Cafe &amp; Shop Waitlist</a></p>
      </section>
      <section>
        <h2>Frequently Asked Questions</h2>
        ${FOR_BAKERS_FAQS.map(
          (faq) => `<article><h3>${escapeHtml(faq.question)}</h3><p>${escapeHtml(faq.answer)}</p></article>`
        ).join('')}
      </section>
      <section>
        <h2>Need help setting up?</h2>
        <p>Email <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a> · Phone <a href="tel:${escapeHtml(contact.contactPhone.replace(/[^+\d]/g, ''))}">${escapeHtml(contact.contactPhone)}</a> · <a href="${escapeHtml(whatsAppHelpUrl)}" rel="noopener noreferrer">${escapeHtml(FOR_BAKERS_SECONDARY_CTA)}</a></p>
      </section>`;

    const html = renderHtml({
      title: FOR_BAKERS_SEO_TITLE,
      description: buildSafeDescription(FOR_BAKERS_SEO_DESCRIPTION),
      keywords:
        'free storefront hyderabad home bakers, list bakery hyderabad, home baker website hyderabad, whatsapp cake orders hyderabad, FindMyBites for bakers',
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>For Bakers</span></nav>`,
      h1: FOR_BAKERS_H1,
      introParagraph: FOR_BAKERS_SUBHEADING,
      bodyHtml,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'For Bakers', item: canonical },
          ],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: FOR_BAKERS_FAQS.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer,
            },
          })),
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

  if (singlePageSlug === 'contact' || singlePageSlug === 'contact-us') {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const canonical = `${SITE_ORIGIN}/${singlePageSlug}`;
    const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;
    const pageTitle =
      singlePageSlug === 'contact-us'
        ? `Contact Us — ${brandName} Hyderabad`
        : `Contact ${brandName} Hyderabad`;
    const gbpUrlCheck = validateGoogleBusinessProfileUrl(contact.googleBusinessProfileUrl);
    const reviewUrlCheck = validateGoogleReviewUrl(contact.googleReviewUrl);
    const googleContactHtml = [
      gbpUrlCheck.ok && gbpUrlCheck.value
        ? `<p><strong>Google Business Profile:</strong> <a href="${escapeHtml(gbpUrlCheck.value)}" rel="noopener noreferrer">View ${escapeHtml(brandName)} on Google</a></p>`
        : '',
      reviewUrlCheck.ok && reviewUrlCheck.value
        ? `<p><strong>Customer Reviews:</strong> <a href="${escapeHtml(reviewUrlCheck.value)}" rel="noopener noreferrer">Leave a Google Review</a></p>`
        : '',
    ]
      .filter(Boolean)
      .join('\n        ');
    const contactBodyHtml = renderLegalTabToHtml('contact', {
      businessName: brandName,
      contactEmail: contact.contactEmail,
      contactPhone: contact.contactPhone,
      grievanceOfficerName: contact.grievanceOfficerName,
      grievanceOfficerAddress: contact.grievanceOfficerAddress,
      leadRetentionDays: contact.leadRetentionDays,
      stampRetentionMonths: contact.stampRetentionMonths,
    });
    const html = renderHtml({
      title: buildSafeTitle(pageTitle, brandName),
      description: buildSafeDescription(
        `Contact ${brandName} in Hyderabad for custom bakery orders, corporate gifting, vendor listings, digital stamp cards, or support. Email ${contact.contactEmail} or call ${contact.contactPhone}.`
      ),
      keywords: `contact ${brandName}, ${brandName} Hyderabad phone, ${brandName} support email`,
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Contact Us</span></nav>`,
      h1: pageTitle,
      introParagraph:
        `Reach our Hyderabad team for help with custom cake orders, BOX & BITE corporate gifting, digital stamp cards, or listing your business on ${brandName}.`,
      bodyHtml: `${contactBodyHtml}${googleContactHtml ? `<section>${googleContactHtml}</section>` : ''}`,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: pageTitle,
          url: canonical,
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

  const LEGAL_PAGES: Record<string, { tab: LegalPolicyTab; title: string; h1: string; desc: string }> = {
    about: {
      tab: 'about',
      title: 'About FindMyBites',
      h1: 'About FindMyBites Hyderabad',
      desc: 'Learn about FindMyBites and PimpMyParty — Hyderabad’s local marketplace for home bakers, custom cakes, cafes, party catering, decor, and corporate gifting.',
    },
    'about-us': {
      tab: 'about',
      title: 'About Us — FindMyBites Hyderabad',
      h1: 'About Us — FindMyBites & PimpMyParty',
      desc: 'Meet the operator behind FindMyBites and PimpMyParty in Hyderabad, how our local marketplace works for customers and independent vendors, and how to reach us.',
    },
    terms: {
      tab: 'terms',
      title: 'Terms & Conditions',
      h1: 'Terms & Conditions — FindMyBites',
      desc: 'Terms and conditions for customers, stamp card members, and independent food and event vendors using FindMyBites in Hyderabad.',
    },
    'terms-and-conditions': {
      tab: 'terms',
      title: 'Terms and Conditions — FindMyBites',
      h1: 'Terms and Conditions — FindMyBites Hyderabad',
      desc: 'Full terms and conditions for using FindMyBites storefronts, quote requests, digital stamp cards, and vendor plans in Hyderabad.',
    },
    privacy: {
      tab: 'privacy',
      title: 'Privacy Policy',
      h1: 'Privacy Policy — FindMyBites',
      desc: 'How FindMyBites collects, uses, hashes, retains, and deletes customer, stamp card, quote request, and vendor account information.',
    },
    'privacy-policy': {
      tab: 'privacy',
      title: 'Privacy Policy — FindMyBites Hyderabad',
      h1: 'Privacy Policy — FindMyBites & PimpMyParty',
      desc: 'How FindMyBites collects, stores, retains, and deletes personal details for customers, quote requests, stamp cards, and independent vendors.',
    },
    'refund-policy': {
      tab: 'refund',
      title: 'Refund & Cancellation Policy',
      h1: 'Refund & Cancellation Policy — FindMyBites',
      desc: 'Cancellation and refund policy for direct vendor orders, BOX & BITE corporate gifting, Business Plan, and Cafe & Shop Plan subscriptions on FindMyBites.',
    },
    'shipping-policy': {
      tab: 'shipping',
      title: 'Shipping & Delivery Policy',
      h1: 'Shipping & Delivery Policy — FindMyBites',
      desc: 'Delivery slots, local courier handoff, kitchen pickup, and digital storefront plan delivery policy for FindMyBites Hyderabad.',
    },
  };

  if (singlePageSlug && LEGAL_PAGES[singlePageSlug]) {
    const page = LEGAL_PAGES[singlePageSlug];
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const brandName = contact.businessName || DEFAULT_BUSINESS_NAME;
    const phoneDigits = contact.contactPhone.replace(/[^\d+]/g, '');
    const canonical = `${SITE_ORIGIN}/${singlePageSlug}`;
    const resolvedTitle = page.title.replace(/FindMyBites/g, brandName);
    const resolvedH1 = page.h1.replace(/FindMyBites/g, brandName);
    const resolvedDesc = page.desc.replace(/FindMyBites/g, brandName);
    const renderedBody = renderLegalTabToHtml(page.tab, {
      businessName: brandName,
      contactEmail: contact.contactEmail,
      contactPhone: contact.contactPhone,
      grievanceOfficerName: contact.grievanceOfficerName,
      grievanceOfficerAddress: contact.grievanceOfficerAddress,
      leadRetentionDays: contact.leadRetentionDays,
      stampRetentionMonths: contact.stampRetentionMonths,
    });
    const html = renderHtml({
      title: buildSafeTitle(resolvedTitle, brandName),
      description: buildSafeDescription(resolvedDesc),
      keywords: `${resolvedTitle}, ${brandName} Hyderabad`,
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>${escapeHtml(resolvedTitle)}</span></nav>`,
      h1: resolvedH1,
      introParagraph: resolvedDesc,
      bodyHtml: `${renderedBody}<section><p>Support: <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a> · <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact.contactPhone)}</a> · <a href="${SITE_ORIGIN}/contact">Contact Us</a></p></section>`,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: resolvedTitle, item: canonical },
          ],
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

  // =========================================================================
  // Case 0C: Shop Marketplace (/shop), Shop Category (/shop/category/:slug),
  // and Shop Product Detail (/shop/p/:vendorSlug/:productSlug)
  // =========================================================================
  if (segments[0] === 'shop') {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexableAll = allActive.filter(isIndexableVendor);

    // /shop/p/:vendorSlug/:productSlug
    if (segments.length === 4 && segments[1] === 'p') {
      const vendorSlugParam = segments[2].replace(/[^a-z0-9-]/g, '');
      const productSlugParam = segments[3];
      let vendor = allActive.find((v) => v.slug.toLowerCase() === vendorSlugParam);
      if (!vendor && vendorSlugParam) {
        const direct = await queryActiveVendors({ fieldPath: 'slug', value: vendorSlugParam });
        vendor = direct[0];
      }

      if (!vendor || vendor.isDemo || isDemoVendorKey(vendorSlugParam)) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        const notFoundHtml = renderHtml({
          title: buildSafeTitle('Product Not Found'),
          description: buildSafeDescription(
            'This Shop product could not be found. Browse active products on FindMyBites Shop.'
          ),
          keywords: 'FindMyBites Shop',
          canonical: `${SITE_ORIGIN}/shop`,
          ogImage: DEFAULT_OG_IMAGE,
          breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <a href="${SITE_ORIGIN}/shop">Shop</a></nav>`,
          h1: 'Product Not Found',
          introParagraph: 'The Shop item you requested is not available.',
          bodyHtml: `<p><a href="${SITE_ORIGIN}/shop">Browse available items in the FindMyBites Shop</a></p>`,
          footerHtml: buildActiveFooterHtml(indexableAll, contact),
          siteContact: contact,
          jsonLdList: [],
          noIndex: true,
        });
        res.status(404).send(notFoundHtml);
        return;
      }

      const matchedProduct = findShopProductBySlug(vendor.products, productSlugParam);
      const eligibility = matchedProduct
        ? getProductShopEligibility(vendor, matchedProduct)
        : null;

      // Distinguish an explicitly out-of-stock product (show Out of Stock page with no Buy button)
      // from truly hidden/ineligible items (noindex + redirect to vendor storefront).
      const isOutOfStockOnly = Boolean(
        matchedProduct &&
          matchedProduct.inStock === false &&
          eligibility &&
          eligibility.reasons.length === 1 &&
          eligibility.reasons[0] === 'Sold out'
      );

      // Hidden / ineligible item on a Shop product URL -> noindex + redirect to vendor storefront
      if (!matchedProduct || !eligibility || (!eligibility.shownInShop && !isOutOfStockOnly)) {
        const vendorUrl = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.setHeader('Cache-Control', 'public, s-maxage=60');
        res.setHeader('Location', vendorUrl);
        const redirectHtml = renderHtml({
          title: buildSafeTitle(vendor.name),
          description: buildSafeDescription(
            `This item is available on ${vendor.name}'s store page on FindMyBites.`
          ),
          keywords: `${vendor.name}, FindMyBites`,
          canonical: vendorUrl,
          ogImage: safePublicImage(vendor.image),
          breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <a href="${vendorUrl}">${escapeHtml(vendor.name)}</a></nav>`,
          h1: `View ${vendor.name} Storefront`,
          introParagraph: `This item is not listed in the Shop. Visit ${vendor.name}'s store page to view their full menu.`,
          bodyHtml: `<p><a href="${vendorUrl}">Continue to ${escapeHtml(vendor.name)}</a></p>`,
          footerHtml: buildActiveFooterHtml(indexableAll, contact),
          siteContact: contact,
          jsonLdList: [],
          noIndex: true,
        });
        res.status(302).send(redirectHtml);
        return;
      }

      const prodCanonicalSlug = buildShopProductSlug(matchedProduct, vendor.products);
      const canonical = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(prodCanonicalSlug)}`;

      // Permanent HTTP 301 redirect from legacy/ugly product slugs (e.g. preset-1, prod-..., or old -suffix) to the clean canonical slug
      if (productSlugParam.toLowerCase() !== prodCanonicalSlug.toLowerCase()) {
        res.setHeader('Location', canonical);
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.status(301).send('');
        return;
      }

      const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
      const defaultVariantIdx = getDefaultProductVariantIndex(matchedProduct);
      const defaultVariant =
        matchedProduct.variants && matchedProduct.variants.length > 0
          ? matchedProduct.variants[defaultVariantIdx] ?? matchedProduct.variants[0] ?? null
          : null;
      const defaultVariantPriceUsd =
        defaultVariant && typeof defaultVariant.priceUsd === 'number' && defaultVariant.priceUsd > 0
          ? defaultVariant.priceUsd
          : eligibility.effectivePriceUsd;
      const localPrice = Math.round(defaultVariantPriceUsd * curr.rate);
      const formattedPrice = `${curr.symbol}${localPrice.toLocaleString('en-IN')}`;
      const displayPrice = eligibility.isPerGuest
        ? formatPerGuestPriceLabel(formattedPrice, matchedProduct)
        : formattedPrice;
      const isAvailable = matchedProduct.inStock !== false;
      const availabilityLabel = isAvailable ? 'In Stock' : 'Out of Stock';
      const defaultVariantLabel = defaultVariant?.label || defaultVariant?.serves || '';
      const vendorUrl = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
      const catSlug = slugifySegment(vendor.category);
      const catUrl = `${SITE_ORIGIN}/shop/category/${encodeURIComponent(catSlug)}`;
      const prodImage = safePublicImage(matchedProduct.image);
      const placeLabel =
        vendor.area && vendor.area.toLowerCase() !== vendor.city.toLowerCase()
          ? `${vendor.area}, ${vendor.city}`
          : vendor.city;

      const supportWhatsappDigits = normalizeSupportPhoneDigits(contact.contactPhone);
      const rawVendorWaDigits = String(vendor.whatsappNumber || '').replace(/\D/g, '');
      const normalizedVendorWaDigits =
        rawVendorWaDigits.length === 10 ? `91${rawVendorWaDigits}` : rawVendorWaDigits;
      const routeSsrDirectToVendor = Boolean(
        !vendor.leadModeEnabled && normalizedVendorWaDigits.length >= 10
      );
      const isGiftingVendor = /(corporate\s*gifting|gifting|hamper)/i.test(vendor.category || '');
      const waOrderLines = [
        routeSsrDirectToVendor
          ? `Hi ${vendor.name}! I want to order this item from your FindMyBites Shop:`
          : 'Hi FindMyBites! I want to buy this item from the Shop:',
        '',
        `*Product:* ${matchedProduct.name}`,
        defaultVariantLabel ? `*Option / Size:* ${defaultVariantLabel}` : '',
        '*Quantity:* 1',
        localPrice > 0 ? `*Price:* ${displayPrice}` : '',
        `*${isGiftingVendor ? 'Gifting Store' : 'Baker / Store'}:* ${vendor.name} (${placeLabel})`,
        `*Link:* ${canonical}`,
        '',
        'Please confirm availability & share payment details!',
      ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
      const buyNowTargetDigits = routeSsrDirectToVendor
        ? normalizedVendorWaDigits
        : supportWhatsappDigits;
      const buyNowWhatsAppHref = `https://wa.me/${buyNowTargetDigits}?text=${encodeURIComponent(waOrderLines.join('\n'))}`;

      const prodAlt = `${matchedProduct.name} by ${vendor.name} in ${placeLabel}`;
      const prodDietBadges: string[] = [];
      if (matchedProduct.foodType === 'veg') prodDietBadges.push('Veg');
      if (matchedProduct.foodType === 'non-veg') prodDietBadges.push('Non-Veg');
      for (const tag of matchedProduct.dietaryTags || []) {
        if (tag && !prodDietBadges.includes(tag)) prodDietBadges.push(tag);
      }
      const prodVariantsHtml =
        matchedProduct.variants && matchedProduct.variants.length > 0
          ? `<p><strong>Options:</strong> ${matchedProduct.variants
              .map((vr) => {
                const vPrice =
                  typeof vr.priceUsd === 'number' && vr.priceUsd > 0
                    ? ` (${curr.symbol}${Math.round(vr.priceUsd * curr.rate).toLocaleString('en-IN')})`
                    : '';
                return escapeHtml(`${vr.label || vr.serves || 'Option'}${vPrice}`);
              })
              .join(' · ')}</p>`
          : '';
      const prodFulfillmentLines: string[] = [];
      const confirmedProdAdvanceHours = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
      if (confirmedProdAdvanceHours !== null) {
        prodFulfillmentLines.push(`Advance notice: ${confirmedProdAdvanceHours} hours`);
      }
      if (typeof vendor.orderingConfig?.deliveryFeeUsd === 'number') {
        const feeLocal = Math.round(vendor.orderingConfig.deliveryFeeUsd * curr.rate);
        prodFulfillmentLines.push(
          feeLocal === 0 ? 'Delivery fee: Free' : `Delivery fee: ${curr.symbol}${feeLocal.toLocaleString('en-IN')}`
        );
      }
      if (matchedProduct.minOrderQty && matchedProduct.minOrderQty > 0) {
        prodFulfillmentLines.push(`Minimum order quantity: ${matchedProduct.minOrderQty}`);
      }
      const specificAreas = getSpecificServiceAreas(vendor);
      if (specificAreas.length > 0) {
        prodFulfillmentLines.push(`Delivery areas: ${specificAreas.join(', ')}`);
      }
      const sameVendorOthers = vendor.products
        .filter((other) => other.id !== matchedProduct.id && getProductShopEligibility(vendor, other).shownInShop)
        .slice(0, 6);
      const relatedItemsHtml = sameVendorOthers.length
        ? `<section style="margin-top:20px;"><h2>More from ${escapeHtml(vendor.name)}</h2><ul style="padding-left:18px;">${sameVendorOthers
            .map((op) => {
              const opElig = getProductShopEligibility(vendor, op);
              const opPrice = Math.round(opElig.effectivePriceUsd * curr.rate);
              const opHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(op, vendor.products))}`;
              return `<li><a href="${opHref}">${escapeHtml(op.name)}</a> — ${escapeHtml(curr.symbol)}${opPrice.toLocaleString('en-IN')}</li>`;
            })
            .join('')}</ul></section>`
        : '';

      const purchaseCtaHtml = isAvailable
        ? `<div style="margin:14px 0 18px;display:flex;flex-wrap:wrap;align-items:center;gap:12px;">
            <a href="${escapeHtml(buyNowWhatsAppHref)}" target="_blank" rel="noopener noreferrer" role="button" data-fmb-buy-now="true" style="display:inline-block;background:#ef6c22;color:#ffffff;font-weight:800;font-size:16px;padding:12px 28px;border-radius:12px;text-decoration:none;">Buy Now</a>
            <span style="display:inline-block;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;font-weight:700;font-size:13px;padding:6px 12px;border-radius:999px;">${escapeHtml(availabilityLabel)}</span>
          </div>`
        : `<div style="margin:14px 0 18px;">
            <p style="display:inline-block;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;font-weight:700;font-size:14px;padding:8px 14px;border-radius:10px;margin:0;">Currently Out of Stock — Unavailable for purchase</p>
          </div>`;

      // Safe public SSR hydration payload so the React ProductDetailPage renders immediately at t=0ms
      // with zero homepage flash and zero loading skeleton (never includes private owner fields).
      const ssrBootstrapPayload = {
        vendorSlug: vendor.slug,
        productSlug: prodCanonicalSlug,
        vendor: {
          id: vendor.id,
          slug: vendor.slug,
          bioHandle: vendor.bioHandle,
          name: vendor.name,
          category: vendor.category,
          extraCategories: vendor.extraCategories,
          marketplace: vendor.marketplace === 'party' ? 'party' : 'food',
          city: vendor.city,
          state: vendor.state,
          country: vendor.country,
          area: vendor.area,
          serviceAreas: vendor.serviceAreas,
          specialties: vendor.specialties,
          lat: vendor.lat,
          lng: vendor.lng,
          whatsappNumber: vendor.leadModeEnabled ? '' : vendor.whatsappNumber,
          priceTier: vendor.priceTier,
          startingPriceUsd: vendor.startingPriceUsd,
          rating: vendor.rating,
          reviewCount: vendor.reviewCount,
          verified: vendor.verified,
          claimStatus: vendor.claimStatus,
          tagline: vendor.tagline,
          description: vendor.description,
          image: vendor.image,
          isDemo: false,
          status: 'active',
          shopVisibility: vendor.shopVisibility,
          orderingConfig: vendor.orderingConfig
            ? {
                ...vendor.orderingConfig,
                leadModeEnabled: vendor.leadModeEnabled,
              }
            : { leadModeEnabled: vendor.leadModeEnabled },
          products: [matchedProduct, ...sameVendorOthers],
        },
      };

      const html = renderHtml({
        title: buildSafeTitle(`${matchedProduct.name} by ${vendor.name}`),
        description: buildSafeDescription(
          `${matchedProduct.name} (${displayPrice}, ${availabilityLabel}) from ${vendor.name} in ${placeLabel}. ${matchedProduct.description || 'Order now on FindMyBites.'}`
        ),
        keywords: `${matchedProduct.name}, ${vendor.name}, ${vendor.category} ${vendor.city}, FindMyBites Shop`,
        canonical,
        ogImage: prodImage,
        ogImageAlt: prodAlt,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <a href="${SITE_ORIGIN}/shop">Shop</a> › <a href="${catUrl}">${escapeHtml(vendor.category)}</a> › <a href="${vendorUrl}">${escapeHtml(vendor.name)}</a> › <span>${escapeHtml(matchedProduct.name)}</span></nav>`,
        h1: matchedProduct.name,
        introParagraph: `${displayPrice}${defaultVariantLabel ? ` · ${defaultVariantLabel}` : ''} · ${availabilityLabel} · Sold by ${vendor.name} (${placeLabel})`,
        bodyHtml: `<section>
          ${purchaseCtaHtml}
          <img src="${escapeHtml(prodImage)}" alt="${escapeHtml(prodAlt)}" width="480" height="360" style="max-width:360px;height:auto;border-radius:12px;margin-bottom:16px;" />
          <p><strong>Price:</strong> ${escapeHtml(displayPrice)}</p>
          <p><strong>Availability:</strong> ${escapeHtml(availabilityLabel)}</p>
          <p><strong>Sold by:</strong> <a href="${vendorUrl}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.category)} · ${escapeHtml(placeLabel)})${isVendorVerified(vendor) ? ' · Verified vendor' : vendor.claimStatus === 'pending' ? ' · Unclaimed listing' : ''}</p>
          ${matchedProduct.description ? `<p>${escapeHtml(matchedProduct.description)}</p>` : ''}
          ${prodDietBadges.length ? `<p><strong>Dietary:</strong> ${escapeHtml(prodDietBadges.join(' · '))}</p>` : ''}
          ${matchedProduct.serves ? `<p><strong>Weight / Serves:</strong> ${escapeHtml(matchedProduct.serves)}</p>` : ''}
          ${prodVariantsHtml}
          ${prodFulfillmentLines.length ? `<p><strong>Fulfillment:</strong> ${escapeHtml(prodFulfillmentLines.join(' · '))}</p>` : ''}
          <p><a href="${vendorUrl}">View full menu from ${escapeHtml(vendor.name)}</a> · <a href="${catUrl}">Browse ${escapeHtml(vendor.category)} in Shop</a></p>
        </section>${relatedItemsHtml}`,
        footerHtml: buildActiveFooterHtml(indexableAll, contact, vendor.marketplace === 'party'),
        siteContact: contact,
        isParty: vendor.marketplace === 'party',
        extraHeadHtml: `<script id="__fmb_ssr_product__" type="application/json">${safeJsonLd(ssrBootstrapPayload)}</script>`,
        jsonLdList: [
          {
            '@context': 'https://schema.org',
            '@type': vendor.marketplace === 'party' ? 'Service' : 'Product',
            name: matchedProduct.name,
            description:
              matchedProduct.description ||
              `${matchedProduct.name} by ${vendor.name} in ${placeLabel}`,
            image: prodImage,
            url: canonical,
            ...(vendor.marketplace === 'party'
              ? { provider: { '@type': 'LocalBusiness', name: vendor.name, url: vendorUrl } }
              : { brand: { '@type': 'Brand', name: vendor.name } }),
            offers: {
              '@type': 'Offer',
              url: canonical,
              price: localPrice,
              priceCurrency: curr.code,
              availability: isAvailable
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
              seller: { '@type': 'LocalBusiness', name: vendor.name, url: vendorUrl },
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
              { '@type': 'ListItem', position: 2, name: 'Shop', item: `${SITE_ORIGIN}/shop` },
              { '@type': 'ListItem', position: 3, name: vendor.category, item: catUrl },
              { '@type': 'ListItem', position: 4, name: matchedProduct.name, item: canonical },
            ],
          },
        ],
      });
      res.status(200).send(html);
      return;
    }

    // Collect all Shop-eligible items across active non-demo vendors
    const shownEntries: Array<{
      vendor: VendorRecord;
      product: VendorRecord['products'][number];
      eligibility: ReturnType<typeof getProductShopEligibility>;
    }> = [];
    for (const v of allActive) {
      for (const p of v.products) {
        const elig = getProductShopEligibility(v, p);
        if (elig.shownInShop) {
          shownEntries.push({ vendor: v, product: p, eligibility: elig });
        }
      }
    }

    // /shop/category/:catSlug
    if (segments.length === 3 && segments[1] === 'category') {
      const catSlug = segments[2];
      const catMatches = shownEntries.filter(
        ({ vendor }) =>
          slugifySegment(vendor.category) === catSlug ||
          vendor.extraCategories.some((c) => slugifySegment(c) === catSlug)
      );
      const catLabel =
        catMatches[0]?.vendor.category && slugifySegment(catMatches[0].vendor.category) === catSlug
          ? catMatches[0].vendor.category
          : humanizeSlug(catSlug);
      const canonical = `${SITE_ORIGIN}/shop/category/${encodeURIComponent(catSlug)}`;
      const isEmptyCat = catMatches.length === 0;
      if (isEmptyCat) {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }

      const itemsHtml = isEmptyCat
        ? `<section><p>No items are currently listed under ${escapeHtml(catLabel)} in the Shop.</p><p><a href="${SITE_ORIGIN}/shop">Browse all Shop items</a></p></section>`
        : `<section><h2>${escapeHtml(catLabel)} (${catMatches.length} items)</h2><ul style="padding-left:18px;">${catMatches
            .slice(0, 60)
            .map(({ vendor, product, eligibility }) => {
              const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
              const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
              const basePrice = `${curr.symbol}${localPrice.toLocaleString('en-IN')}`;
              const displayPrice = eligibility.isPerGuest
                ? formatPerGuestPriceLabel(basePrice, product)
                : basePrice;
              const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`;
              return `<li style="margin-bottom:10px;"><a href="${prodHref}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(product.name)}</a> — ${escapeHtml(displayPrice)} · by <a href="${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.area || vendor.city)})</li>`;
            })
            .join('')}</ul></section>`;

      const html = renderHtml({
        title: buildSafeTitle(`${catLabel} — Shop Hyderabad`),
        description: buildSafeDescription(
          isEmptyCat
            ? `Browse ${catLabel} on FindMyBites Shop in Hyderabad.`
            : `Shop ${catMatches.length} ${catLabel.toLowerCase()} items with real photos and prices from local vendors in Hyderabad on FindMyBites.`
        ),
        keywords: `${catLabel} Hyderabad, shop ${catLabel.toLowerCase()}, FindMyBites Shop`,
        canonical,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <a href="${SITE_ORIGIN}/shop">Shop</a> › <span>${escapeHtml(catLabel)}</span></nav>`,
        h1: `${catLabel} in FindMyBites Shop`,
        introParagraph: isEmptyCat
          ? `Explore custom cakes, bakery treats, and celebration packages on FindMyBites Shop.`
          : `Browse ${catMatches.length} available ${catLabel.toLowerCase()} items from local stores.`,
        bodyHtml: itemsHtml,
        footerHtml: buildActiveFooterHtml(indexableAll, contact),
        siteContact: contact,
        robotsContent: isEmptyCat ? 'noindex, follow' : undefined,
        jsonLdList: isEmptyCat
          ? []
          : [
              {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: `${catLabel} — FindMyBites Shop`,
                numberOfItems: catMatches.length,
                itemListElement: catMatches.slice(0, 30).map(({ vendor, product }, idx) => ({
                  '@type': 'ListItem',
                  position: idx + 1,
                  url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`,
                  name: product.name,
                })),
              },
              {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
                  { '@type': 'ListItem', position: 2, name: 'Shop', item: `${SITE_ORIGIN}/shop` },
                  { '@type': 'ListItem', position: 3, name: catLabel, item: canonical },
                ],
              },
            ],
      });
      res.status(200).send(html);
      return;
    }

    // /shop (root Shop marketplace)
    if (segments.length === 1) {
      const storeCount = new Set(shownEntries.map((e) => e.vendor.slug)).size;
      const shopCats = new Map<string, string>();
      for (const { vendor } of shownEntries) {
        const s = slugifySegment(vendor.category);
        if (s) shopCats.set(s, vendor.category);
      }
      const isEmptyShop = shownEntries.length === 0;
      if (isEmptyShop) {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }
      const canonical = `${SITE_ORIGIN}/shop`;
      const catNavHtml = shopCats.size
        ? `<section><h2>Shop Categories</h2><p>${Array.from(shopCats.entries())
            .map(
              ([slug, label]) =>
                `<a href="${SITE_ORIGIN}/shop/category/${encodeURIComponent(slug)}">${escapeHtml(label)}</a>`
            )
            .join(' · ')}</p></section>`
        : '';
      const productListHtml = shownEntries.length
        ? `<section><h2>Available Products &amp; Packages (${shownEntries.length} items from ${storeCount} stores)</h2><ul style="padding-left:18px;">${shownEntries
            .slice(0, 60)
            .map(({ vendor, product, eligibility }) => {
              const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
              const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
              const basePrice = `${curr.symbol}${localPrice.toLocaleString('en-IN')}`;
              const displayPrice = eligibility.isPerGuest
                ? formatPerGuestPriceLabel(basePrice, product)
                : basePrice;
              const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`;
              return `<li style="margin-bottom:10px;"><a href="${prodHref}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(product.name)}</a> — ${escapeHtml(displayPrice)} · by <a href="${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.area || vendor.city)})</li>`;
            })
            .join('')}</ul></section>`
        : `<section><p>Browse local Hyderabad bakers, caterers, and party vendors on FindMyBites.</p></section>`;

      const html = renderHtml({
        title: buildSafeTitle('Shop Custom Cakes, Bakes & Party Packages'),
        description: buildSafeDescription(
          `Browse ${shownEntries.length} products and packages from ${storeCount} local Hyderabad stores with real photos and INR prices on FindMyBites Shop.`
        ),
        keywords:
          'shop custom cakes Hyderabad, brownies Hyderabad, balloon decor packages Hyderabad, FindMyBites Shop',
        canonical,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Shop</span></nav>`,
        h1: 'FindMyBites Shop — Cakes, Bakes & Celebration Packages',
        introParagraph: `Explore ${shownEntries.length} products and packages from ${storeCount} local stores in Hyderabad with real photos and transparent INR pricing.`,
        bodyHtml: `${catNavHtml}${productListHtml}`,
        footerHtml: buildActiveFooterHtml(indexableAll, contact),
        siteContact: contact,
        robotsContent: isEmptyShop ? 'noindex, follow' : undefined,
        jsonLdList: isEmptyShop
          ? []
          : [
              {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: 'FindMyBites Shop',
                numberOfItems: shownEntries.length,
                itemListElement: shownEntries.slice(0, 30).map(({ vendor, product }, idx) => ({
                  '@type': 'ListItem',
                  position: idx + 1,
                  url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`,
                  name: product.name,
                })),
              },
              {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
                  { '@type': 'ListItem', position: 2, name: 'Shop', item: canonical },
                ],
              },
            ],
      });
      res.status(200).send(html);
      return;
    }
  }

  // =========================================================================
  // Case 0.5: Storefront Claim Handover Links (/claim and /claim/:slug)
  // Noindex for search engines, clean OpenGraph preview card for WhatsApp/social sharing
  // =========================================================================
  if (segments[0] === 'claim') {
    const rawSlug = (segments[1] || '').replace(/[^a-z0-9-]/g, '');
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexableAll = allActive.filter(isIndexableVendor);
    const matchedVendor = rawSlug
      ? allActive.find(
          (v) =>
            !v.isDemo &&
            (v.slug.toLowerCase() === rawSlug || v.bioHandle.toLowerCase() === rawSlug)
        )
      : undefined;

    const isParty = matchedVendor?.marketplace === 'party';
    const brandName = isParty ? 'PimpMyParty' : 'FindMyBites';
    const claimTitle = matchedVendor
      ? buildSafeTitle(`Claim ${matchedVendor.name}`, brandName)
      : buildSafeTitle('Claim Your Storefront', 'FindMyBites');
    const claimDesc = buildSafeDescription(
      matchedVendor
        ? `Enter your WhatsApp number and secret code to claim ownership of ${matchedVendor.name} on ${brandName} and edit your menu, photos, and prices anytime.`
        : 'Enter your WhatsApp number and secret code to claim ownership of your FindMyBites storefront and manage your menu, photos, and prices.'
    );
    const claimOgImage =
      matchedVendor?.image && /^https?:\/\//i.test(matchedVendor.image)
        ? matchedVendor.image
        : DEFAULT_OG_IMAGE;

    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const claimHtml = renderHtml({
      title: claimTitle,
      description: claimDesc,
      keywords: `${brandName}, claim storefront`,
      canonical: `${SITE_ORIGIN}/`,
      ogImage: claimOgImage,
      ogImageAlt: matchedVendor
        ? `Claim ${matchedVendor.name} on ${brandName}`
        : 'Claim your storefront on FindMyBites',
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Claim Storefront</span></nav>`,
      h1: matchedVendor ? `Claim ${matchedVendor.name}` : 'Claim Your Storefront',
      introParagraph: claimDesc,
      bodyHtml: matchedVendor
        ? `<p><a href="${SITE_ORIGIN}/v/${encodeURIComponent(matchedVendor.slug)}">Preview ${escapeHtml(matchedVendor.name)} storefront</a></p>`
        : `<p><a href="${SITE_ORIGIN}/">Visit FindMyBites</a></p>`,
      footerHtml: buildActiveFooterHtml(indexableAll, contact, isParty),
      siteContact: contact,
      isParty,
      noIndex: true,
      robotsContent: 'noindex, nofollow',
      jsonLdList: [],
    });
    res.status(200).send(claimHtml);
    return;
  }

  // =========================================================================
  // Case 1: Vendor Storefront (/v/:slug), Bio-Link (/fmb/:handle), or Short Handle (/@:handle)
  // =========================================================================
  const isAtHandle = segments.length === 1 && segments[0].startsWith('@') && segments[0].length > 1;
  if (isAtHandle || (segments.length === 2 && (segments[0] === 'v' || segments[0] === 'fmb'))) {
    const rawKey = isAtHandle ? segments[0].slice(1) : segments[1];
    const key = rawKey.replace(/[^a-z0-9-]/g, '');
    const isBioMode = isAtHandle || segments[0] === 'fmb';

    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexableAll = allActive.filter(isIndexableVendor);

    if (isDemoVendorKey(key)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      const demoHtml = renderHtml({
        title: buildSafeTitle('Storefront Unavailable'),
        description: buildSafeDescription(
          'This sample storefront preview is not publicly indexed. Browse active local home bakers, caterers, and event vendors in Hyderabad on FindMyBites.'
        ),
        keywords: 'FindMyBites, Hyderabad home bakers',
        canonical: `${SITE_ORIGIN}/`,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a></nav>`,
        h1: 'Sample Storefront Preview',
        introParagraph:
          'This page is an internal demo preview and is not listed for public customers.',
        bodyHtml: `<p><a href="${SITE_ORIGIN}/">Browse active Hyderabad vendors on FindMyBites</a></p>`,
        footerHtml: buildActiveFooterHtml(indexableAll, contact),
        siteContact: contact,
        jsonLdList: [],
        noIndex: true,
      });
      res.status(200).send(demoHtml);
      return;
    }

    const fieldPath = isBioMode ? 'bioHandle' : 'slug';
    let vendor =
      allActive.find((v) => (fieldPath === 'bioHandle' ? v.bioHandle.toLowerCase() === key : v.slug.toLowerCase() === key)) ||
      (isBioMode ? allActive.find((v) => v.slug.toLowerCase() === key) : undefined) ||
      allActive.find(
        (v) =>
          v.bioHandle.toLowerCase() === key ||
          v.slug.toLowerCase() === key ||
          v.slug.toLowerCase().startsWith(`${key}-`) ||
          slugifySegment(v.name) === key
      );

    if (!vendor && key) {
      const direct = await queryActiveVendors({ fieldPath, value: key });
      vendor = direct[0];
    }

    if (vendor) {
      const isThinStorefront = !isIndexableVendor(vendor);
      if (vendor.isDemo) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      } else if (isThinStorefront) {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }

      // Always canonicalise /v/:slug?item=... back to clean /v/:slug
      const canonical = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
      const ogImage = safePublicImage(vendor.image);
      const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
      const isoCountry = COUNTRY_ISO[vendor.country] || 'IN';
      const citySlug = normalizeLocationSlug(vendor.city);
      const areaSlug = normalizeLocationSlug(vendor.area);
      const catSlug = slugifySegment(vendor.category);
      const hasDistinctLocality =
        Boolean(areaSlug) && areaSlug !== citySlug && !STATE_NAME_SLUGS.has(areaSlug);
      const localityCatSlug = isVendorBaker(vendor) ? 'custom-cakes' : catSlug;
      const localityHref = `${SITE_ORIGIN}/${encodeURIComponent(citySlug)}/${encodeURIComponent(areaSlug)}/${encodeURIComponent(localityCatSlug)}`;
      const isParty = vendor.marketplace === 'party' || isPartyCategorySlug(catSlug);
      const isBaker = !isParty && isBakeryCategoryName(vendor.category);
      const brandLabel = isParty ? 'PimpMyParty' : 'FindMyBites';

      const placeLabel = hasDistinctLocality ? `${vendor.area}, ${vendor.city}` : vendor.city;
      const cleanedSavedSeoTitle = vendor.seoTitle
        ? vendor.seoTitle
            .replace(/sesunderabad/gi, 'Secunderabad')
            .replace(/\bhafeezpet\b/g, 'Hafeezpet')
            .trim()
        : '';
      const title =
        cleanedSavedSeoTitle && !hasDanglingTitleEnding(cleanedSavedSeoTitle)
          ? buildSafeTitle(
              cleanedSavedSeoTitle.replace(/\s*\|\s*(FindMyBites|PimpMyParty)\s*$/i, ''),
              brandLabel
            )
          : buildVendorPageTitle({
              name: vendor.name,
              category: vendor.category,
              area: vendor.area,
              city: vendor.city,
              brand: brandLabel,
            });
      const description = buildSafeDescription(
        vendor.seoDescription ||
          `${vendor.tagline || vendor.description || `${vendor.name} in ${placeLabel}.`} ${
            isParty ? 'View packages & book' : 'View menu & order'
          } on ${brandLabel}.`
      );
      const keywords =
        vendor.seoKeywords ||
        `${vendor.name}, ${vendor.category} in ${vendor.city}, ${vendor.area} ${vendor.category.toLowerCase()}, ${brandLabel}`;

      const schemaType = isBaker
        ? 'Bakery'
        : !isParty && vendor.marketplace === 'food'
          ? 'FoodEstablishment'
          : 'LocalBusiness';

      const breadcrumbsHtml = `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;">
        <a href="${SITE_ORIGIN}/">Home</a> ›
        <a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">${escapeHtml(vendor.city)}</a> ›
        ${
          hasDistinctLocality
            ? `<a href="${localityHref}">${escapeHtml(vendor.area)}</a> › `
            : ''
        }<a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)}</a> ›
        <span>${escapeHtml(vendor.name)}</span>
      </nav>`;

      const breadcrumbListItems: Array<Record<string, unknown>> = [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: vendor.city, item: `${SITE_ORIGIN}/city/${citySlug}` },
      ];
      let nextPos = 3;
      if (hasDistinctLocality) {
        breadcrumbListItems.push({
          '@type': 'ListItem',
          position: nextPos++,
          name: vendor.area,
          item: localityHref,
        });
      }
      breadcrumbListItems.push(
        {
          '@type': 'ListItem',
          position: nextPos++,
          name: vendor.category,
          item: `${SITE_ORIGIN}/${citySlug}/${catSlug}`,
        },
        { '@type': 'ListItem', position: nextPos, name: vendor.name, item: canonical }
      );

      const catalogHeading = isParty
        ? 'Event Packages &amp; Services'
        : isBaker
          ? 'Signature Cakes, Menu &amp; Packages'
          : 'Menu, Platters &amp; Catering Packages';

      const effectiveVendorDesc = getEffectiveVendorDescription(vendor);
      const fulfillmentParts: string[] = [];
      const confirmedStoreAdvanceHours = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
      if (confirmedStoreAdvanceHours !== null) {
        fulfillmentParts.push(`Advance notice: ${confirmedStoreAdvanceHours} hours`);
      }
      if (typeof vendor.orderingConfig?.deliveryFeeUsd === 'number') {
        const feeInr = Math.round(vendor.orderingConfig.deliveryFeeUsd * curr.rate);
        fulfillmentParts.push(
          feeInr === 0 ? 'Delivery fee: Free' : `Delivery fee: ${curr.symbol}${feeInr.toLocaleString('en-IN')}`
        );
      }
      if (typeof vendor.orderingConfig?.minOrderUsd === 'number' && vendor.orderingConfig.minOrderUsd > 0) {
        const minInr = Math.round(vendor.orderingConfig.minOrderUsd * curr.rate);
        fulfillmentParts.push(`Minimum order: ${curr.symbol}${minInr.toLocaleString('en-IN')}`);
      }
      const specificDeliveryAreas = getSpecificServiceAreas(vendor);
      if (specificDeliveryAreas.length > 0) {
        fulfillmentParts.push(`Delivers to: ${specificDeliveryAreas.join(', ')}`);
      }
      const fulfillmentHtml = fulfillmentParts.length
        ? `<section style="margin:14px 0;padding:10px 14px;border:1px solid #e5e7eb;border-radius:10px;font-size:14px;"><strong>Fulfillment &amp; Ordering Details:</strong> ${escapeHtml(fulfillmentParts.join(' · '))}</section>`
        : '';

      const productListHtml = vendor.products.length
        ? `<section><h2>${catalogHeading}</h2><div style="display:grid;gap:14px;">${vendor.products
            .slice(0, 20)
            .map((p) => {
              const localPrice =
                !isProductPriceUnconfirmed(p) && p.priceUsd > 0
                  ? Math.round(p.priceUsd * curr.rate)
                  : 0;
              const priceSuffix =
                localPrice > 0 ? ` — ${escapeHtml(curr.symbol)}${localPrice.toLocaleString('en-IN')}` : '';
              const altText = `${p.name} by ${vendor.name} - ${vendor.category} in ${placeLabel}`;
              const imgHtml = p.image
                ? `<img src="${escapeHtml(safePublicImage(p.image))}" alt="${escapeHtml(altText)}" width="400" height="300" loading="lazy" style="max-width:200px;height:auto;border-radius:8px;" />`
                : '';
              const metaBadges: string[] = [];
              if (p.serves) metaBadges.push(p.serves);
              if (p.foodType === 'veg') metaBadges.push('Veg');
              if (p.foodType === 'non-veg') metaBadges.push('Non-Veg');
              for (const tag of p.dietaryTags || []) {
                if (tag && !metaBadges.includes(tag)) metaBadges.push(tag);
              }
              const metaLine = metaBadges.length
                ? `<p style="margin:4px 0;font-size:12px;color:#555;">${escapeHtml(metaBadges.join(' · '))}</p>`
                : '';
              const prodHref = getProductShopEligibility(vendor, p).shownInShop
                ? `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(p, vendor.products))}`
                : '';
              const titleHtml = prodHref
                ? `<a href="${prodHref}" style="color:#111;text-decoration:none;">${escapeHtml(p.name)}</a>${priceSuffix}`
                : `${escapeHtml(p.name)}${priceSuffix}`;
              return `<article style="border:1px solid #e5e7eb;padding:12px;border-radius:10px;">${imgHtml}<h3>${titleHtml}</h3>${metaLine}${
                p.description ? `<p>${escapeHtml(p.description)}</p>` : ''
              }</article>`;
            })
            .join('')}</div></section>`
        : '';

      const approvedReviews = await fetchApprovedVendorReviews(vendor.id);
      const approvedReviewCount = approvedReviews.length;
      const approvedAvgRating =
        approvedReviewCount > 0
          ? Number(
              (
                approvedReviews.reduce((sum, r) => sum + r.rating, 0) / approvedReviewCount
              ).toFixed(2)
            )
          : 0;

      const reviewsSummaryHtml =
        approvedReviewCount > 0
          ? `<section style="margin-top:20px;"><h2>Customer Reviews (${approvedReviewCount})</h2><p>Rated <strong>${approvedAvgRating.toFixed(1)} / 5</strong> based on ${approvedReviewCount} verified customer ${approvedReviewCount === 1 ? 'review' : 'reviews'}.</p><div style="display:grid;gap:10px;margin-top:10px;">${approvedReviews
              .slice(0, 10)
              .map(
                (rev) =>
                  `<article style="border:1px solid #e5e7eb;padding:10px 12px;border-radius:8px;"><p style="margin:0;font-size:13px;"><strong>${escapeHtml(rev.authorName)}</strong> · ${rev.rating.toFixed(1)}/5 · ${escapeHtml(rev.eventType)}${rev.createdAt ? ` · ${escapeHtml(rev.createdAt)}` : ''}</p><p style="margin:6px 0 0;font-size:14px;color:#333;">“${escapeHtml(rev.comment)}”</p>${
                    rev.vendorReply
                      ? `<p style="margin:8px 0 0;padding:8px 10px;background:#f8fafc;border-radius:6px;font-size:13px;color:#444;"><strong>Response from ${escapeHtml(vendor.name)}:</strong> ${escapeHtml(rev.vendorReply)}</p>`
                      : ''
                  }</article>`
              )
              .join('')}</div></section>`
          : `<section style="margin-top:20px;"><h2>Customer Reviews</h2><p style="font-size:14px;color:#555;">New on FindMyBites — no verified customer reviews yet.</p></section>`;

      // Related vendors in the same locality or same city + category
      const relatedVendors = indexableAll
        .filter((other) => {
          if (other.slug === vendor.slug) return false;
          if (slugifySegment(other.city) !== citySlug) return false;
          const sameLocality = hasDistinctLocality && vendorMatchesLocality(other, areaSlug);
          const sameCategory =
            slugifySegment(other.category) === catSlug ||
            (isBaker && isVendorBaker(other));
          return sameLocality || sameCategory;
        })
        .slice(0, 6);

      const localityLinkHtml = hasDistinctLocality
        ? `<p>Explore more <a href="${localityHref}">${escapeHtml(
            isBaker ? 'Custom Cakes' : vendor.category
          )} in ${escapeHtml(vendor.area)}, ${escapeHtml(vendor.city)}</a> or browse all <a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)} in ${escapeHtml(vendor.city)}</a>.</p>`
        : `<p>Browse more <a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)} in ${escapeHtml(vendor.city)}</a>.</p>`;

      const relatedHtml = relatedVendors.length
        ? `<section style="margin-top:24px;"><h2>More Local Vendors in ${escapeHtml(vendor.city)}</h2><ul style="padding-left:18px;">${relatedVendors
            .map((rv) => renderVendorListItemHtml(rv))
            .join('')}</ul></section>`
        : '';

      // Single clean Offer per priced item (NO price: 0, NO nested duplicate Offer, NO ?item= URL)
      const offerCatalogEntries = vendor.products
        .slice(0, 12)
        .map((p) => {
          const elig = getProductShopEligibility(vendor, p);
          const effectivePriceUsd = elig.effectivePriceUsd > 0 ? elig.effectivePriceUsd : p.priceUsd;
          return { p, elig, effectivePriceUsd };
        })
        .filter(({ p, effectivePriceUsd }) => effectivePriceUsd > 0 && !isProductPriceUnconfirmed(p))
        .map(({ p, elig, effectivePriceUsd }) => {
          const localPrice = Math.round(effectivePriceUsd * curr.rate);
          const offerUrl = elig.shownInShop
            ? `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(p, vendor.products))}`
            : canonical;
          return {
            '@type': 'Offer',
            url: offerUrl,
            price: localPrice,
            priceCurrency: curr.code,
            availability:
              p.inStock === false
                ? 'https://schema.org/OutOfStock'
                : 'https://schema.org/InStock',
            itemOffered: {
              '@type': isParty ? 'Service' : 'Product',
              name: p.name,
              description: p.description || `${p.name} by ${vendor.name} in ${placeLabel}`,
              image: safePublicImage(p.image || vendor.image),
              ...(isParty
                ? { provider: { '@type': 'LocalBusiness', name: vendor.name } }
                : { brand: { '@type': 'Brand', name: vendor.name } }),
            },
          };
        });

      const businessJsonLd: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': schemaType,
        '@id': `${canonical}#business`,
        name: vendor.name,
        description: vendor.description || vendor.tagline || `${vendor.name} in ${placeLabel}`,
        url: canonical,
        image: ogImage,
        ...(!contact.leadModeMasterEnabled || !vendor.leadModeEnabled
          ? vendor.whatsappNumber
            ? { telephone: `+${vendor.whatsappNumber}` }
            : {}
          : {}),
        priceRange: formatPriceRangeForCountry(vendor.priceTier, vendor.country),
        ...(vendor.googleMapsUrl || vendor.instagramUrl
          ? { sameAs: [vendor.googleMapsUrl, vendor.instagramUrl].filter(Boolean) }
          : {}),
        geo: {
          '@type': 'GeoCoordinates',
          latitude: vendor.lat,
          longitude: vendor.lng,
        },
        address: {
          '@type': 'PostalAddress',
          streetAddress: vendor.area,
          addressLocality: vendor.city,
          addressRegion: vendor.state,
          addressCountry: isoCountry,
        },
        ...(approvedReviewCount > 0 && approvedAvgRating > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: approvedAvgRating,
                reviewCount: approvedReviewCount,
              },
              review: approvedReviews.slice(0, 5).map((rev) => ({
                '@type': 'Review',
                author: { '@type': 'Person', name: rev.authorName },
                datePublished: rev.createdAt || undefined,
                reviewBody: rev.comment,
                reviewRating: {
                  '@type': 'Rating',
                  ratingValue: rev.rating,
                  bestRating: 5,
                  worstRating: 1,
                },
              })),
            }
          : {}),
        ...(offerCatalogEntries.length > 0
          ? {
              hasOfferCatalog: {
                '@type': 'OfferCatalog',
                name: isParty
                  ? `${vendor.name} Event Packages & Services`
                  : isBaker
                    ? `${vendor.name} Signature Cakes & Menu`
                    : `${vendor.name} Menu & Catering Packages`,
                itemListElement: offerCatalogEntries,
              },
            }
          : {}),
      };

      if (!isParty) {
        businessJsonLd.servesCuisine = buildServesCuisine(vendor);
      }

      const trustStatusHtml =
        vendor.claimStatus === 'pending'
          ? `<p style="font-size:13px;color:#555;background:#f8fafc;border:1px solid #e2e8f0;padding:10px 12px;border-radius:8px;"><strong>Unclaimed listing:</strong> This page was created from public details and has not yet been claimed or verified by the business owner. If you own ${escapeHtml(vendor.name)}, <a href="${SITE_ORIGIN}/claim">claim this listing</a>.</p>`
          : isVendorVerified(vendor)
            ? `<p style="font-size:13px;color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;padding:10px 12px;border-radius:8px;"><strong>Verified vendor:</strong> Identity &amp; menu confirmed by FindMyBites.</p>`
            : '';

      const html = renderHtml({
        title,
        description,
        keywords,
        canonical,
        ogImage,
        ogImageAlt: `${vendor.name} – ${vendor.category} in ${placeLabel}`,
        breadcrumbsHtml,
        h1: `${vendor.name} · ${vendor.category} in ${placeLabel}`,
        introParagraph: effectiveVendorDesc,
        bodyHtml: `${trustStatusHtml}${fulfillmentHtml}${productListHtml}${reviewsSummaryHtml}${localityLinkHtml}<p><a href="${escapeHtml(canonical)}">${
          isParty
            ? 'View packages and enquire on PimpMyParty'
            : 'View menu and order on FindMyBites'
        }</a></p>${relatedHtml}`,
        footerHtml: buildActiveFooterHtml(indexableAll, contact, isParty),
        siteContact: contact,
        isParty,
        noIndex: Boolean(vendor.isDemo),
        robotsContent: vendor.isDemo
          ? 'noindex, nofollow'
          : isThinStorefront
            ? 'noindex, follow'
            : undefined,
        jsonLdList:
          vendor.isDemo || isThinStorefront
            ? []
            : [
                businessJsonLd,
                {
                  '@context': 'https://schema.org',
                  '@type': 'BreadcrumbList',
                  itemListElement: breadcrumbListItems,
                },
              ],
      });
      res.status(200).send(html);
      return;
    }

    // Storefront slug / handle did not match any active vendor -> genuine HTTP 404
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const notFoundVendorHtml = renderHtml({
      title: buildSafeTitle('Storefront Not Found (404)'),
      description: buildSafeDescription(
        'The storefront you requested could not be found. Browse active local home bakers, caterers, and party vendors in Hyderabad on FindMyBites.'
      ),
      keywords: 'FindMyBites Hyderabad',
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Storefront Not Found</span></nav>`,
      h1: 'Storefront Not Found',
      introParagraph: 'We could not find an active storefront at this link.',
      bodyHtml: `<p><a href="${SITE_ORIGIN}/city/hyderabad">Browse active Hyderabad bakers &amp; vendors</a> or <a href="${SITE_ORIGIN}/shop">explore the FindMyBites Shop</a>.</p>`,
      footerHtml: buildActiveFooterHtml(indexableAll, contact),
      siteContact: contact,
      jsonLdList: [],
      noIndex: true,
    });
    res.status(404).send(notFoundVendorHtml);
    return;
  }

  // =========================================================================
  // Case 2: Programmatic Hyper-Local Directory
  // Pattern 1: /[city]/[category], /city/[city], /category/[category]
  // Pattern 2: /[city]/[locality]/[category]
  // =========================================================================
  if (segments.length === 1 || segments.length > 3) {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexableAll = allActive.filter(isIndexableVendor);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const notFoundHtml = renderHtml({
      title: buildSafeTitle('Page Not Found (404)'),
      description: buildSafeDescription(
        'The page you requested could not be found on FindMyBites Hyderabad.'
      ),
      keywords: 'FindMyBites Hyderabad',
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>404 Not Found</span></nav>`,
      h1: 'Page Not Found',
      introParagraph: 'The URL you requested does not exist on FindMyBites.',
      bodyHtml: `<p><a href="${SITE_ORIGIN}/">Return to FindMyBites Hyderabad homepage</a> or explore <a href="${SITE_ORIGIN}/city/hyderabad">Hyderabad vendors</a>.</p>`,
      footerHtml: buildActiveFooterHtml(indexableAll, contact),
      siteContact: contact,
      jsonLdList: [],
      noIndex: true,
    });
    res.status(404).send(notFoundHtml);
    return;
  }

  let citySlug = '';
  let localitySlug = '';
  let rawCatSlug = '';
  if (segments.length === 3) {
    citySlug = segments[0];
    localitySlug = segments[1];
    rawCatSlug = segments[2];
  } else if (segments.length === 2 && segments[0] === 'city') {
    citySlug = segments[1];
  } else if (segments.length === 2 && segments[0] === 'category') {
    rawCatSlug = segments[1];
  } else if (segments.length === 2) {
    citySlug = segments[0];
    rawCatSlug = segments[1];
  }

  citySlug = citySlug ? normalizeLocationSlug(citySlug) : '';
  localitySlug = localitySlug ? normalizeLocationSlug(localitySlug) : '';

  const canonicalCatSlug = rawCatSlug ? CANONICAL_CATEGORY_ALIAS[rawCatSlug] || rawCatSlug : '';
  const isDuplicateCategoryAlias = Boolean(rawCatSlug && canonicalCatSlug !== rawCatSlug);
  const isStateAsLocality = Boolean(localitySlug && STATE_NAME_SLUGS.has(localitySlug));

  const isPartyCategory = isPartyCategorySlug(canonicalCatSlug);
  const isNonBakerFood = !isPartyCategory && NON_BAKER_FOOD_SLUGS.has(canonicalCatSlug);
  const isChristmas = canonicalCatSlug === 'christmas-cakes';
  const isNewYear = canonicalCatSlug === 'new-year-cakes';

  const cityName = citySlug ? humanizeSlug(citySlug) : '';
  const localityName = localitySlug ? humanizeSlug(localitySlug) : '';
  const catLabel = isNewYear
    ? 'New Year Cakes'
    : isChristmas
      ? 'Christmas Cakes & Plum Cakes'
      : canonicalCatSlug
        ? humanizeSlug(canonicalCatSlug)
        : 'Home Bakers, Caterers & Party Vendors';

  const placeHeading =
    localityName && cityName ? `${localityName}, ${cityName}` : cityName || 'Hyderabad & India';

  const [allActive, contact] = await Promise.all([
    queryActiveVendors(),
    fetchSiteContactAndPayment(),
  ]);
  const indexableAll = allActive.filter(isIndexableVendor);

  const cityAndCatMatching = indexableAll.filter((v) => {
    const cityOk = !citySlug || isVendorInCity(v, citySlug);
    if (!cityOk) return false;
    return vendorMatchesCategorySlug(v, canonicalCatSlug);
  });

  // On locality pages, separate vendors ACTUALLY located in the locality from
  // same-city vendors who explicitly list that locality in their delivery/service areas.
  const primaryLocalityMatching = localitySlug
    ? isStateAsLocality
      ? []
      : cityAndCatMatching.filter((v) => isVendorLocatedInLocality(v, localitySlug))
    : cityAndCatMatching;

  const deliveryLocalityMatching =
    localitySlug && !isStateAsLocality
      ? cityAndCatMatching.filter((v) =>
          doesVendorExplicitlyServeLocality(v, localitySlug, citySlug)
        )
      : [];

  const strictMatching = localitySlug
    ? [...primaryLocalityMatching, ...deliveryLocalityMatching]
    : primaryLocalityMatching;

  // Empty city, empty locality, empty /category/:cat, or state-as-locality => noindex, follow
  const isNoIndexDirectory = strictMatching.length === 0 || isStateAsLocality;
  if (isNoIndexDirectory) {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  const allMatchesInHyderabad = !cityName && areAllVendorsInHyderabad(strictMatching);

  // When 100% of /category/<slug> vendors are in Hyderabad, canonicalize to /hyderabad/<slug>
  // so there are no duplicate indexable pages competing with each other.
  const canonicalPath =
    citySlug && localitySlug && canonicalCatSlug
      ? `/${citySlug}/${localitySlug}/${canonicalCatSlug}`
      : citySlug && canonicalCatSlug
        ? `/${citySlug}/${canonicalCatSlug}`
        : citySlug
          ? `/city/${citySlug}`
          : canonicalCatSlug
            ? allMatchesInHyderabad && strictMatching.length > 0
              ? `/hyderabad/${canonicalCatSlug}`
              : `/category/${canonicalCatSlug}`
            : '/';
  const canonical = `${SITE_ORIGIN}${canonicalPath}`;

  // Real starting price ONLY if matched vendors have startingPriceUsd > 0; otherwise omit completely
  const pricedVendors = strictMatching
    .map((v) => v.startingPriceUsd)
    .filter((n) => Number.isFinite(n) && n > 0);
  const minPriceInr = pricedVendors.length > 0 ? Math.round(Math.min(...pricedVendors) * 84) : null;
  const pricePhrase = minPriceInr
    ? ` Menus start from ₹${minPriceInr.toLocaleString('en-IN')}.`
    : '';

  const effectivePlaceHeading = cityName
    ? placeHeading
    : allMatchesInHyderabad
      ? 'Hyderabad'
      : 'Hyderabad & India';

  const h1 = cityName
    ? `${catLabel} in ${placeHeading}`
    : allMatchesInHyderabad
      ? `${catLabel} in Hyderabad`
      : `${catLabel} on FindMyBites`;
  const brandSuffix = isPartyCategory ? 'PimpMyParty' : 'FindMyBites';
  const title = buildSafeTitle(
    cityName
      ? `${catLabel} in ${placeHeading}`
      : allMatchesInHyderabad
        ? `${catLabel} in Hyderabad`
        : `${catLabel}`,
    brandSuffix
  );

  const totalMatchingMenuItems = strictMatching.reduce(
    (sum, v) => sum + v.products.filter((p) => p.name && p.name.trim()).length,
    0
  );
  const introParagraph = isNoIndexDirectory
    ? `No active ${catLabel.toLowerCase()} are listed in ${placeHeading} yet. Be the first local vendor here and launch a free storefront and free QR poster on FindMyBites. ${contact.commissionPolicyText}`
    : isNewYear
      ? `Browse ${strictMatching.length} active local home bakers (${totalMatchingMenuItems} real menu items) in ${effectivePlaceHeading}.${pricePhrase} Ask baker to confirm New Year availability via Get a quote or WhatsApp on FindMyBites.`
      : isPartyCategory
        ? `Browse ${strictMatching.length} local ${catLabel.toLowerCase()} for ${effectivePlaceHeading}.${pricePhrase} View packages and enquire on PimpMyParty by FindMyBites.`
        : isNonBakerFood
          ? `Browse ${strictMatching.length} local ${catLabel.toLowerCase()} for ${effectivePlaceHeading}.${pricePhrase} Compare menus and order on FindMyBites.`
          : `Browse ${strictMatching.length} local ${catLabel.toLowerCase()} for ${effectivePlaceHeading}.${pricePhrase} View menus and order on FindMyBites.`;

  const description = buildSafeDescription(introParagraph);
  const keywords = `${catLabel.toLowerCase()} ${effectivePlaceHeading.toLowerCase()}, ${brandSuffix}`;

  const breadcrumbsHtml = `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;">
    <a href="${SITE_ORIGIN}/">Home</a>
    ${cityName ? ` › <a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">${escapeHtml(cityName)}</a>` : ''}
    ${localityName && cityName ? ` › <span>${escapeHtml(localityName)}</span>` : ''}
    ${canonicalCatSlug ? ` › <span>${escapeHtml(catLabel)}</span>` : ''}
  </nav>`;

  const localityRefCoords = localitySlug ? HYDERABAD_LOCALITY_COORDS[localitySlug] || null : null;
  const deliverySubjectLabel = isPartyCategory
    ? catLabel
    : isNonBakerFood
      ? catLabel
      : 'Bakers';

  let listHtml: string;
  if (isNoIndexDirectory) {
    // On empty locality pages (e.g. Gachibowli custom cakes with 0 bakers), show an honest empty state
    // PLUS a clearly labelled "Bakers elsewhere in Hyderabad" section (actual category matches ONLY).
    const elsewhereInCityHtml =
      localitySlug && cityName && cityAndCatMatching.length > 0
        ? `<section style="margin-top:22px;">
            <h2>${escapeHtml(deliverySubjectLabel)} elsewhere in ${escapeHtml(cityName)} (${cityAndCatMatching.length})</h2>
            <p style="font-size:13px;color:#555;">These ${escapeHtml(deliverySubjectLabel.toLowerCase())} are based in other parts of ${escapeHtml(cityName)}. Check each storefront to confirm delivery availability to ${escapeHtml(localityName || cityName)}.</p>
            <ul style="padding-left:18px;">${cityAndCatMatching
              .slice(0, 20)
              .map((v) =>
                renderVendorListItemHtml(v, {
                  distanceKm: computeReliableDistanceKm(localityRefCoords, v, localitySlug),
                  distanceRefLabel: localityName || undefined,
                })
              )
              .join('')}</ul>
          </section>`
        : '';

    listHtml = `<section>
        <h2>Be the first, list free</h2>
        <p>Are you a local baker, caterer, or decorator serving ${escapeHtml(placeHeading)}? <a href="${SITE_ORIGIN}/for-bakers">List your store free on FindMyBites</a> with a free storefront and free QR poster. ${escapeHtml(contact.commissionPolicyText)}</p>
        ${
          cityName && citySlug
            ? `<p><a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">Browse all active listings in ${escapeHtml(cityName)}</a></p>`
            : ''
        }
      </section>${elsewhereInCityHtml}`;
  } else if (localitySlug && localityName) {
    const verifiedLocalityCount = strictMatching.filter(isVendorVerified).length;
    const verifiedLocalityNote =
      verifiedLocalityCount > 0 ? ` (${verifiedLocalityCount} verified)` : '';
    const primarySectionHtml = primaryLocalityMatching.length
      ? `<section><h2>${escapeHtml(catLabel)} located in ${escapeHtml(localityName)} (${primaryLocalityMatching.length})</h2><p style="font-size:13px;color:#555;">Showing ${strictMatching.length} active ${strictMatching.length === 1 ? 'listing' : 'listings'}${verifiedLocalityNote}. Paid partner storefronts may appear first. Verified means identity &amp; menu confirmed by FindMyBites.</p><ul style="padding-left:18px;">${primaryLocalityMatching
          .slice(0, 30)
          .map((v) => renderVendorListItemHtml(v))
          .join('')}</ul></section>`
      : `<section><h2>${escapeHtml(catLabel)} located in ${escapeHtml(localityName)}</h2><p>No ${escapeHtml(catLabel.toLowerCase())} are currently located directly inside ${escapeHtml(localityName)}.</p></section>`;

    const deliverySectionHtml = deliveryLocalityMatching.length
      ? `<section style="margin-top:20px;"><h2>${escapeHtml(deliverySubjectLabel)} who deliver to ${escapeHtml(localityName)} (${deliveryLocalityMatching.length})</h2><ul style="padding-left:18px;">${deliveryLocalityMatching
          .slice(0, 30)
          .map((v) =>
            renderVendorListItemHtml(v, {
              distanceKm: computeReliableDistanceKm(localityRefCoords, v, localitySlug),
              distanceRefLabel: localityName,
              deliveryFromLabel:
                cityName && normalizeLocationSlug(v.city) !== citySlug
                  ? `Delivers to ${localityName} from ${v.city}`
                  : undefined,
            })
          )
          .join('')}</ul></section>`
      : '';
    listHtml = `${primarySectionHtml}${deliverySectionHtml}`;
  } else if (!cityName) {
    // Global /category/<slug>: group listings cleanly by city (Hyderabad first, then other cities)
    const cityGroups = new Map<string, VendorRecord[]>();
    for (const v of strictMatching) {
      const normalizedCity = isVendorInCity(v, 'hyderabad')
        ? 'Hyderabad'
        : normalizeLocationDisplay(v.city || 'Other Cities') || 'Other Cities';
      const bucket = cityGroups.get(normalizedCity) || [];
      bucket.push(v);
      cityGroups.set(normalizedCity, bucket);
    }
    const sortedCities = Array.from(cityGroups.entries()).sort(([a], [b]) => {
      if (a === 'Hyderabad') return -1;
      if (b === 'Hyderabad') return 1;
      return a.localeCompare(b);
    });
    const hydQuickLink =
      canonicalCatSlug && cityGroups.has('Hyderabad')
        ? `<p style="font-size:13px;"><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(canonicalCatSlug)}" style="font-weight:700;color:#d95b16;">Browse Hyderabad-only ${escapeHtml(catLabel)} →</a></p>`
        : '';
    const verifiedGlobalCount = strictMatching.filter(isVendorVerified).length;
    listHtml = `${hydQuickLink}<p style="font-size:13px;color:#555;">Showing ${strictMatching.length} active ${strictMatching.length === 1 ? 'listing' : 'listings'}${verifiedGlobalCount > 0 ? ` (${verifiedGlobalCount} verified)` : ''}. Paid partner storefronts may appear first. Verified means identity &amp; menu confirmed by FindMyBites.</p>${sortedCities
      .map(
        ([grpCity, grpVendors]) =>
          `<section style="margin-top:18px;"><h2>${escapeHtml(catLabel)} in ${escapeHtml(grpCity)} (${grpVendors.length})</h2><ul style="padding-left:18px;">${grpVendors
            .slice(0, 30)
            .map((v) => renderVendorListItemHtml(v))
            .join('')}</ul></section>`
      )
      .join('')}`;
  } else {
    const verifiedCityCount = strictMatching.filter(isVendorVerified).length;
    const newYearNoticeHtml = isNewYear
      ? `<p style="font-size:13px;color:#92400e;background:#fffbeb;border:1px solid #fcd34d;padding:10px 12px;border-radius:8px;margin-bottom:12px;"><strong>Note:</strong> Menus and INR prices below are each baker&apos;s live listings on FindMyBites. Where New Year availability is not marked, ask the baker to confirm New Year availability before ordering. Looking for plum cakes? <a href="${SITE_ORIGIN}/hyderabad/christmas-cakes" style="color:#d95b16;font-weight:700;">View Christmas Cakes in Hyderabad</a>.</p>`
      : '';
    listHtml = `<section><h2>${escapeHtml(catLabel)} in ${escapeHtml(effectivePlaceHeading)} (${strictMatching.length})</h2>${newYearNoticeHtml}<p style="font-size:13px;color:#555;">Showing ${strictMatching.length} active ${strictMatching.length === 1 ? 'listing' : 'listings'}${verifiedCityCount > 0 ? ` (${verifiedCityCount} verified)` : ''}. Paid partner storefronts may appear first. Verified means identity &amp; menu confirmed by FindMyBites.</p><ul style="padding-left:18px;">${strictMatching
      .slice(0, 30)
      .map((v) => renderVendorListItemHtml(v, { newYearMode: isNewYear }))
      .join('')}</ul></section>`;
  }

  // Only render visible FAQs & FAQPage JSON-LD on indexable pages (never on noindex pages)
  const faqs = isNoIndexDirectory
    ? []
    : [
        {
          question: `How do I order ${catLabel.toLowerCase()} in ${placeHeading}?`,
          answer: `Open any listed storefront in ${placeHeading} on FindMyBites, review their real menu and photos, and place your enquiry or order. ${contact.commissionPolicyText}`,
        },
        ...(minPriceInr
          ? [
              {
                question: `What is the starting price for ${catLabel.toLowerCase()} in ${placeHeading}?`,
                answer: `Currently listed ${catLabel.toLowerCase()} in ${placeHeading} start from ₹${minPriceInr.toLocaleString('en-IN')}. Confirm custom designs and delivery timing on the vendor storefront.`,
              },
            ]
          : []),
        {
          question: `Can I list my business under ${catLabel} in ${placeHeading}?`,
          answer: `Yes. Local vendors in ${placeHeading} can create a free storefront with up to 10 products and a free QR poster on FindMyBites. ${contact.commissionPolicyText}`,
        },
      ];

  const faqHtml = faqs.length
    ? `<section style="margin-top:24px;"><h2>Frequently Asked Questions</h2>${faqs
        .map(
          (f) =>
            `<h3 style="margin-bottom:4px;">${escapeHtml(f.question)}</h3><p style="margin-top:0;">${escapeHtml(f.answer)}</p>`
        )
        .join('')}</section>`
    : '';

  const breadcrumbItems: Array<Record<string, unknown>> = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
  ];
  let pos = 2;
  if (cityName) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: pos++,
      name: cityName,
      item: `${SITE_ORIGIN}/city/${citySlug}`,
    });
  }
  if (localityName && cityName) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: pos++,
      name: localityName,
      item: canonical,
    });
  }
  if (canonicalCatSlug) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: pos,
      name: catLabel,
      item: canonical,
    });
  }

  // Never output ItemList or FAQPage JSON-LD on noindex pages (or duplicate alias pages)
  const jsonLdList: unknown[] = isNoIndexDirectory
    ? []
    : [
        {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: h1,
          numberOfItems: strictMatching.length,
          itemListElement: strictMatching.slice(0, 30).map((v, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${SITE_ORIGIN}/v/${v.slug}`,
            name: v.name,
          })),
        },
        ...(faqs.length > 0 && !isDuplicateCategoryAlias
          ? [
              {
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: faqs.map((f) => ({
                  '@type': 'Question',
                  name: f.question,
                  acceptedAnswer: { '@type': 'Answer', text: f.answer },
                })),
              },
            ]
          : []),
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbItems,
        },
      ];

  const html = renderHtml({
    title,
    description,
    keywords,
    canonical,
    ogImage: DEFAULT_OG_IMAGE,
    breadcrumbsHtml,
    h1,
    introParagraph,
    bodyHtml: `${listHtml}${faqHtml}`,
    footerHtml: buildActiveFooterHtml(indexableAll, contact, isPartyCategory),
    siteContact: contact,
    isParty: isPartyCategory,
    robotsContent: isNoIndexDirectory ? 'noindex, follow' : undefined,
    jsonLdList,
  });

  res.status(200).send(html);
}

export interface CapturedSeoRender {
  status: number;
  headers: Record<string, string>;
  html: string;
  headMetaHtml: string;
  bodyInnerHtml: string;
}

/**
 * Captures the server-rendered SEO HTML so Express (server.ts) can inject the
 * exact same semantic HTML & metadata into index.html for BOTH human browsers
 * and search crawlers — eliminating user-agent cloaking risk and ensuring
 * JS-disabled / initial HTML responses contain real H1s, vendors, and prices.
 */
export async function captureSeoRender(
  pathname: string,
  item?: string
): Promise<CapturedSeoRender> {
  let status = 200;
  const headers: Record<string, string> = {};
  let body = '';

  const mockRes: VercelResponseLike = {
    status(code: number) {
      status = code;
      return mockRes;
    },
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value;
    },
    send(content: string) {
      body = content;
    },
  };

  await handler({ query: { path: pathname, item } }, mockRes);

  const headMatch = body.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const bodyMatch = body.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const rawHead = headMatch ? headMatch[1] : '';
  // Strip charset & viewport from injected head snippet (index.html already declares them)
  const headMetaHtml = rawHead
    .replace(/<meta\s+charset=[^>]*>/gi, '')
    .replace(/<meta\s+name="viewport"[^>]*>/gi, '')
    .trim();
  const bodyInnerHtml = bodyMatch ? bodyMatch[1].trim() : '';

  return {
    status,
    headers,
    html: body,
    headMetaHtml,
    bodyInnerHtml,
  };
}

