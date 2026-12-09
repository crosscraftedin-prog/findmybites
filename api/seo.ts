// Crawler & Social Preview Pre-Render Endpoint for Search Bots (Googlebot, Bingbot, WhatsApp, etc.)
// Serves semantic HTML, OpenGraph tags, Breadcrumbs, real vendor/product data, and compliant JSON-LD Schema
// directly from live Supabase while human browsers load the interactive React SPA.

import {
  buildShopProductSlug,
  formatPerGuestPriceLabel,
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
  normalizePhoneForSchema,
  parseDiscoverySettingsJson,
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
} from '../src/utils/discoverySettings.ts';

const SITE_ORIGIN = 'https://www.findmybites.com';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-cover.png`;
const DEFAULT_OG_IMAGE_ALT = 'FindMyBites Hyderabad - Custom Cakes, Catering & Party Vendors';
const DEFAULT_CONTACT_EMAIL = 'hello@findmybites.com';
const DEFAULT_CONTACT_PHONE = '+91 90526 81374';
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
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => formatWord(w))
    .join(' ')
    .replace(/\s+&\s+/g, ' & ');
}

function titleCasePlace(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  return clean
    .split(/(\s+|\/|-)/)
    .map((part) => {
      if (!part || /^(\s+|\/|-)$/.test(part)) return part;
      const lower = part.toLowerCase();
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
      if (lower === 'and' || lower === '&') return '&';
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

function trimAtWordBoundary(raw: string, maxLen: number): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const slice = normalized.slice(0, maxLen + 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : normalized.slice(0, maxLen);
  return cut.replace(/[\s,|–\-·:;]+$/, '').trim();
}

function buildSafeTitle(primary: string, brand = 'FindMyBites'): string {
  const suffix = ` | ${brand}`;
  const full = `${primary.trim()}${suffix}`;
  if (full.length <= 60) return full;
  const maxPrimary = 60 - suffix.length;
  if (maxPrimary >= 20) {
    return `${trimAtWordBoundary(primary, maxPrimary)}${suffix}`;
  }
  return trimAtWordBoundary(primary, 60);
}

function buildSafeDescription(raw: string): string {
  return trimAtWordBoundary(raw, 155);
}

function formatPriceRangeForCountry(priceTier: string, country: string): string {
  const count = Math.max(1, Math.min(4, (priceTier || '$$').length));
  if (country === 'India') return '₹'.repeat(count);
  if (country === 'Bangladesh') return '৳'.repeat(count);
  return '$'.repeat(count);
}

interface VendorRecord {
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
  tagline: string;
  description: string;
  image: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  googleMapsUrl?: string;
  instagramUrl?: string;
  isDemo?: boolean;
  shopVisibility?: VendorShopVisibility;
  products: Array<{
    id: string;
    name: string;
    description: string;
    priceUsd: number;
    serves?: string;
    unitType?: string;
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

const DEFAULT_COMMISSION_POLICY_TEXT =
  'No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.';

interface SiteContactAndPayment {
  businessName: string;
  contactEmail: string;
  contactPhone: string;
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

interface PublicMysteryBoxPackage {
  name: string;
  tagline: string;
  description: string;
  priceInr: number;
  itemCount: number;
  estimatedRetailValueInr: number;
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
  return getVendorAllCategoryNames(v).some((c) => isBakeryCategoryName(c));
}

function hasCustomPhoto(vendor: VendorRecord): boolean {
  return (
    Boolean(vendor.image) &&
    !vendor.image.includes('cat-bakers.png') &&
    !vendor.image.includes('images.unsplash.com/photo-1578985545062')
  );
}

function isIndexableVendor(vendor: VendorRecord): boolean {
  return !vendor.isDemo && vendor.products.length > 0 && hasCustomPhoto(vendor);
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
      serves: typeof p.serves === 'string' && p.serves.trim() ? p.serves.trim() : undefined,
      unitType: typeof p.unitType === 'string' && p.unitType.trim() ? p.unitType.trim() : undefined,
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

  const city = typeof row.city === 'string' && row.city.trim() ? titleCasePlace(row.city) : 'Hyderabad';
  const rawArea = typeof row.area === 'string' && row.area.trim() ? row.area.trim() : city;
  const area = titleCasePlace(rawArea);
  const serviceAreas = Array.isArray(row.service_areas)
    ? row.service_areas
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => titleCasePlace(s))
    : [];
  const specialties = Array.isArray(row.specialties)
    ? row.specialties.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  const extraCategories = extractExtraCategories(row.custom_links);

  // Real starting price only: use explicit starting_price_usd > 0 or lowest priced product > 0; otherwise 0 (omit)
  const rawStarting =
    typeof row.starting_price_usd === 'number' && Number.isFinite(row.starting_price_usd) && row.starting_price_usd > 0
      ? row.starting_price_usd
      : 0;
  const pricedProducts = products.map((p) => p.priceUsd).filter((n) => n > 0);
  const startingPriceUsd =
    rawStarting > 0 ? rawStarting : pricedProducts.length > 0 ? Math.min(...pricedProducts) : 0;

  return {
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
    state: typeof row.state === 'string' && row.state.trim() ? titleCasePlace(row.state) : 'Telangana',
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
    verified: row.verified === true,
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
      typeof row.google_maps_url === 'string' && row.google_maps_url.trim()
        ? row.google_maps_url.trim()
        : undefined,
    instagramUrl:
      typeof row.instagram_url === 'string' && row.instagram_url.trim()
        ? row.instagram_url.trim()
        : undefined,
    isDemo:
      row.is_demo === true ||
      row.isDemo === true ||
      isDemoVendorKey(slug) ||
      (typeof row.bio_handle === 'string' && isDemoVendorKey(row.bio_handle)),
    shopVisibility: extractShopVisibility(row.custom_links),
    products,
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
    return {
      businessName: discovery.businessName || DEFAULT_BUSINESS_NAME,
      contactEmail:
        typeof contactRow?.site_title === 'string' && contactRow.site_title.trim()
          ? contactRow.site_title.trim()
          : DEFAULT_CONTACT_EMAIL,
      contactPhone:
        typeof contactRow?.site_description === 'string' && contactRow.site_description.trim()
          ? contactRow.site_description.trim()
          : DEFAULT_CONTACT_PHONE,
      razorpayLive: Boolean(payRow?.promo_enabled),
      commissionPolicyText:
        typeof commRow?.site_description === 'string' && commRow.site_description.trim()
          ? commRow.site_description.trim()
          : DEFAULT_COMMISSION_POLICY_TEXT,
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

async function fetchPublicMysteryBoxPackages(): Promise<PublicMysteryBoxPackage[]> {
  const env = getSupabaseEnv();
  if (!env) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `${env.supaUrl}/rest/v1/mystery_box_packages?select=id,payload`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{ id?: string; payload?: Record<string, unknown> }>;
    const pkgs: PublicMysteryBoxPackage[] = [];
    for (const r of rows) {
      const p = r.payload;
      if (!p || p.isActive === false || p.active === false) continue;
      const name = typeof p.name === 'string' ? p.name.trim() : '';
      const priceInr = typeof p.priceInr === 'number' && p.priceInr > 0 ? Math.round(p.priceInr) : 0;
      if (!name || !priceInr) continue;
      // Expose strictly customer-safe fields only (never curatedItems or vendorContributionCostInr)
      pkgs.push({
        name,
        tagline: typeof p.tagline === 'string' ? p.tagline.trim() : '',
        description: typeof p.description === 'string' ? p.description.trim() : '',
        priceInr,
        itemCount: typeof p.itemCount === 'number' && p.itemCount > 0 ? p.itemCount : 0,
        estimatedRetailValueInr:
          typeof p.estimatedRetailValueInr === 'number' && p.estimatedRetailValueInr > 0
            ? Math.round(p.estimatedRetailValueInr)
            : 0,
      });
    }
    return pkgs.sort((a, b) => a.priceInr - b.priceInr);
  } catch {
    return [];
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
  if (!catSlug) return true;
  const effectiveSlug = CANONICAL_CATEGORY_ALIAS[catSlug] || catSlug;
  const allCatSlugs = getVendorAllCategoryNames(v).map(slugifySegment);

  // Strict Christmas / plum cake match: bakers & cake vendors ONLY
  if (effectiveSlug === 'christmas-cakes') {
    return isVendorBaker(v);
  }

  // Strict specialty matches: require real matching products/specialties/tags
  const haystack = buildVendorCatalogHaystack(v);
  if (effectiveSlug === 'eggless-cakes') {
    return isVendorBaker(v) && /\b(eggless|egg-free|egg free|without egg)\b/.test(haystack);
  }
  if (effectiveSlug === 'bento-cakes') {
    return isVendorBaker(v) && /\bbento\b/.test(haystack);
  }
  if (effectiveSlug === 'brownies') {
    return v.marketplace === 'food' && /\bbrownie(s)?\b/.test(haystack);
  }
  if (effectiveSlug === 'wedding-cakes') {
    return isVendorBaker(v) && /\bwedding\b/.test(haystack);
  }
  if (effectiveSlug === 'cupcakes-and-desserts') {
    return v.marketplace === 'food' && /\b(cupcake|cheesecake|jar cake|mousse|tart|fudge|dessert)\b/.test(haystack);
  }

  // General bakery hubs
  if (
    effectiveSlug === 'bakers-and-cakes' ||
    effectiveSlug === 'home-bakers' ||
    effectiveSlug === 'custom-cakes'
  ) {
    return isVendorBaker(v);
  }

  // Direct category or extra_categories match
  if (allCatSlugs.includes(effectiveSlug)) return true;
  const firstToken = effectiveSlug.split('-')[0];
  if (firstToken && firstToken.length > 3) {
    return allCatSlugs.some((c) => c.includes(effectiveSlug) || c.startsWith(firstToken));
  }
  return false;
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
    const cSlug = slugifySegment(v.city);
    if (cSlug && !STATE_NAME_SLUGS.has(cSlug)) {
      cityMap.set(cSlug, titleCasePlace(v.city));
    }
    if (cSlug === 'hyderabad') {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug) hydCatMap.set(catSlug, catName);
      }
      if (isVendorBaker(v)) {
        hydCatMap.set('custom-cakes', 'Custom Cakes');
        hydCatMap.set('home-bakers', 'Home Bakers');
        hydCatMap.set('christmas-cakes', 'Christmas Cakes');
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

  return `<footer style="margin-top:40px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:13px;color:#555;">
    <nav aria-label="Active Hyderabad Categories and Pages">
      ${cityLinks ? `<p><strong>Active Cities:</strong> ${cityLinks}</p>` : ''}
      ${hydCatLinks ? `<p><strong>Hyderabad Categories:</strong> ${hydCatLinks}</p>` : ''}
      <p><strong>Explore ${escapeHtml(brandName)}:</strong>
        <a href="${SITE_ORIGIN}/shop">Shop Products &amp; Packages</a> ·
        <a href="${SITE_ORIGIN}/mystery-boxes">Mystery Gift Boxes</a> ·
        <a href="${SITE_ORIGIN}/box-and-bite">BOX &amp; BITE Corporate Gifting</a> ·
        <a href="${SITE_ORIGIN}/for-bakers">For Bakers &amp; Decorators (Free Store)</a>
      </p>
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
  ${jsonLdTags}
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

function renderVendorListItemHtml(v: VendorRecord): string {
  const curr = COUNTRY_CURRENCY[v.country] || COUNTRY_CURRENCY.India;
  const priceText =
    v.startingPriceUsd > 0
      ? ` · From ${escapeHtml(curr.symbol)}${Math.round(v.startingPriceUsd * curr.rate).toLocaleString('en-IN')}`
      : '';
  const verifiedBadge = v.verified ? ' · Verified' : '';
  const areaLabel =
    v.area && v.area.toLowerCase() !== v.city.toLowerCase() ? `${v.area}, ${v.city}` : v.city;
  return `<li style="margin-bottom:12px;">
    <a href="${SITE_ORIGIN}/v/${encodeURIComponent(v.slug)}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(v.name)}</a>
    <span> — ${escapeHtml(v.category)} in ${escapeHtml(areaLabel)}${priceText}${verifiedBadge}</span>
    ${v.tagline ? `<p style="margin:4px 0 0;color:#444;font-size:14px;">${escapeHtml(v.tagline)}</p>` : ''}
  </li>`;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  const rawPathParam = req.query?.path;
  const rawPath = Array.isArray(rawPathParam) ? rawPathParam[0] || '' : rawPathParam || '';
  const cleanPath = rawPath.replace(/^\/+|\/+$/g, '').slice(0, 180);
  const segments = cleanPath ? cleanPath.split('/').map(safeDecodeSegment) : [];

  if (cleanPath.toLowerCase() === 'llms.txt') {
    const contact = await fetchSiteContactAndPayment();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    res.status(200).send(buildLlmsMarkdownFromSettings(contact));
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

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');

  // =========================================================================
  // Case 0A: Homepage (/)
  // =========================================================================
  if (segments.length === 0) {
    const [allActive, contact] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const hydVendors = indexable.filter((v) => slugifySegment(v.city) === 'hyderabad');

    const hydCategories = new Map<string, string>();
    const hydLocalities = new Map<string, { label: string; catSlug: string; catLabel: string }>();
    const hydEgglessLocalities = new Map<string, string>();
    for (const v of hydVendors) {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug) hydCategories.set(catSlug, catName);
      }
      const matchesEggless = isVendorBaker(v) && vendorMatchesCategorySlug(v, 'eggless-cakes');
      if (isVendorBaker(v)) {
        hydCategories.set('custom-cakes', 'Custom Cakes');
        hydCategories.set('home-bakers', 'Home Bakers');
        hydCategories.set('christmas-cakes', 'Christmas Cakes');
        if (matchesEggless) {
          hydCategories.set('eggless-cakes', 'Eggless Cakes');
        }
      }
      const areaSlug = slugifySegment(v.area);
      const primaryCatSlug = isVendorBaker(v) ? 'custom-cakes' : slugifySegment(v.category);
      if (areaSlug && areaSlug !== 'hyderabad' && !STATE_NAME_SLUGS.has(areaSlug) && primaryCatSlug) {
        if (!hydLocalities.has(areaSlug)) {
          hydLocalities.set(areaSlug, {
            label: v.area,
            catSlug: primaryCatSlug,
            catLabel: isVendorBaker(v) ? 'Custom Cakes' : v.category,
          });
        }
        if (matchesEggless && !hydEgglessLocalities.has(areaSlug)) {
          hydEgglessLocalities.set(areaSlug, v.area);
        }
      }
      if (matchesEggless) {
        for (const sa of v.serviceAreas) {
          const saSlug = slugifySegment(sa);
          if (saSlug && saSlug !== 'hyderabad' && !STATE_NAME_SLUGS.has(saSlug) && !hydEgglessLocalities.has(saSlug)) {
            hydEgglessLocalities.set(saSlug, sa);
          }
        }
      }
    }

    const homepageFaqs = buildHomepageFaqs(contact);

    const vendorsHtml = hydVendors.length
      ? `<section><h2>Active Hyderabad Bakers, Caterers &amp; Party Vendors</h2><ul style="padding-left:18px;">${hydVendors
          .map(renderVendorListItemHtml)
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

    const coreLinksHtml = `<section><h2>Gifting &amp; For Vendors</h2><ul style="padding-left:18px;">
      <li><a href="${SITE_ORIGIN}/mystery-boxes">Curated Mystery Gift Boxes in Hyderabad</a></li>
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

    const html = renderHtml({
      title: `${brandName} Hyderabad | Custom Cakes, Catering & Decor`,
      description: buildSafeDescription(
        `Order custom cakes, Christmas boxes, party catering and decor from local home bakers and vendors in Hyderabad. ${contact.commissionPolicyText}`
      ),
      keywords:
        `custom cakes Hyderabad, home bakers Hyderabad, party catering Hyderabad, Christmas cakes Hyderabad, ${brandName}`,
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: '',
      h1: 'Custom Cakes, Christmas Boxes, Party Catering & Decor in Hyderabad',
      introParagraph: `Order from local home bakers, caterers, snack box kitchens, and celebration vendors in Hyderabad & Secunderabad. ${contact.commissionPolicyText}`,
      bodyHtml: `${vendorsHtml}${categoriesHtml}${localitiesHtml}${coreLinksHtml}${faqHtml}`,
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
  // /mystery-boxes, /box-and-bite, /contact, /for-bakers, and Legal Policies
  // =========================================================================
  const singlePageSlug = segments.length === 1 ? segments[0] : '';

  if (singlePageSlug === 'mystery-boxes') {
    const [packages, allActive, contact] = await Promise.all([
      fetchPublicMysteryBoxPackages(),
      queryActiveVendors(),
      fetchSiteContactAndPayment(),
    ]);
    const indexable = allActive.filter(isIndexableVendor);
    const minPkg = packages.length > 0 ? packages[0].priceInr : 0;
    const pkgHtml = packages.length
      ? `<section><h2>Available Mystery Box Packages</h2><div style="display:grid;gap:12px;">${packages
          .map(
            (p) =>
              `<article style="border:1px solid #e5e7eb;padding:14px;border-radius:10px;"><h3>${escapeHtml(p.name)} — ₹${p.priceInr.toLocaleString('en-IN')}</h3>${
                p.tagline ? `<p><strong>${escapeHtml(p.tagline)}</strong></p>` : ''
              }${p.description ? `<p>${escapeHtml(p.description)}</p>` : ''}${
                p.itemCount > 0 ? `<p>Includes ${p.itemCount} curated bakery &amp; treat surprises from local Hyderabad makers.</p>` : ''
              }</article>`
          )
          .join('')}</div></section>`
      : `<section><p>Explore curated mystery dessert and gift boxes in Hyderabad on FindMyBites.</p></section>`;

    const canonical = `${SITE_ORIGIN}/mystery-boxes`;
    const html = renderHtml({
      title: buildSafeTitle('Mystery Gift Boxes in Hyderabad'),
      description: buildSafeDescription(
        minPkg > 0
          ? `Order curated mystery dessert and gift boxes in Hyderabad starting from ₹${minPkg.toLocaleString('en-IN')}. Fresh treats from local home bakers on FindMyBites.`
          : 'Order curated mystery dessert and gift boxes in Hyderabad filled with treats from local home bakers on FindMyBites.'
      ),
      keywords: 'mystery gift box Hyderabad, dessert mystery box Hyderabad, gifting Hyderabad, FindMyBites',
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Mystery Boxes</span></nav>`,
      h1: 'Curated Mystery Gift Boxes in Hyderabad',
      introParagraph:
        'Unwrap curated mystery dessert and gift boxes in Hyderabad packed with freshly made bakes and festive treats from local kitchens.',
      bodyHtml: pkgHtml,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Mystery Boxes', item: canonical },
          ],
        },
      ],
    });
    res.status(200).send(html);
    return;
  }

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
    const phoneDigits = contact.contactPhone.replace(/[^\d]/g, '');
    const waWaitlistHref = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
      'Hi FindMyBites, I want to list my Hyderabad bakery / business and join the Founding Vendor waitlist!'
    )}`;
    const pricingNote = contact.razorpayLive
      ? `Founding Vendor plan is ₹199/month for the first 50 vendors (regular ₹299/month) with a 30-day free trial. ${contact.commissionPolicyText}`
      : `Start on the Free Plan today. Online Business Plan upgrades are currently waitlist-only while live Razorpay billing is being enabled — Founding Vendor pricing (₹199/mo for the first 50 vendors, regular ₹299/mo) can be reserved via WhatsApp waitlist. ${contact.commissionPolicyText}`;

    const canonical = `${SITE_ORIGIN}/for-bakers`;
    const bodyHtml = `<section>
        <h2>Free Plan — Free Storefront &amp; QR Poster</h2>
        <p>${escapeHtml(contact.commissionPolicyText)}</p>
        <ul>
          <li>Dedicated storefront page (<code>findmybites.com/v/your-store</code>) and shareable Bio-Link</li>
          <li>Free printable QR poster for boxes, packaging, and counter displays</li>
          <li>WhatsApp enquiry button and shareable menu for your customers</li>
          <li>List up to 10 products or packages with photos and prices</li>
          <li>Listed in Hyderabad local directory and Near Me search with your Google Maps link</li>
        </ul>
      </section>
      <section>
        <h2>Business Plan Features</h2>
        <ul>
          <li>Direct online ordering and payments (launching with online checkout)</li>
          <li>Custom menu, box, and plate builder for bakers and caterers</li>
          <li>Order board, sold-out toggles, promo codes, daily order limits, and holiday dates</li>
          <li>Unlimited products, clean QR menu, Featured badge, live store views and click stats, and AI product descriptions</li>
        </ul>
        <p>${escapeHtml(pricingNote)}</p>
      </section>
      <section>
        <h2>Get Started</h2>
        <p><a href="${SITE_ORIGIN}/">Open FindMyBites and tap &ldquo;List Store&rdquo; to publish your free page</a> · <a href="${escapeHtml(waWaitlistHref)}">Join the Founding Vendor Waitlist on WhatsApp</a></p>
      </section>`;

    const html = renderHtml({
      title: buildSafeTitle('Free Website for Hyderabad Bakers & Decorators'),
      description: buildSafeDescription(
        `Create a free storefront with QR poster, bio-link and up to 10 products for Hyderabad home bakers, caterers and decorators. ${contact.commissionPolicyText}`
      ),
      keywords:
        'free website for bakers, list your bakery online free Hyderabad, sell cakes online from home Hyderabad, home baker website with WhatsApp ordering',
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>For Bakers &amp; Decorators</span></nav>`,
      h1: 'Free website and ordering tools for Hyderabad bakers and decorators',
      introParagraph: `Publish your home bakery, catering kitchen, or party decor storefront in minutes with a shareable link and free QR poster. ${contact.commissionPolicyText}`,
      bodyHtml,
      footerHtml: buildActiveFooterHtml(indexable, contact),
      siteContact: contact,
      jsonLdList: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'For Bakers & Decorators', item: canonical },
          ],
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
    const phoneDigits = contact.contactPhone.replace(/[^\d+]/g, '');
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
    const html = renderHtml({
      title: buildSafeTitle(pageTitle, brandName),
      description: buildSafeDescription(
        `Contact ${brandName} in Hyderabad for custom bakery orders, corporate gifting, vendor listings, or support. Email ${contact.contactEmail} or call ${contact.contactPhone}.`
      ),
      keywords: `contact ${brandName}, ${brandName} Hyderabad phone, ${brandName} support email`,
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>Contact Us</span></nav>`,
      h1: pageTitle,
      introParagraph:
        `Reach our Hyderabad team for help with custom cake orders, Mystery Boxes, BOX & BITE corporate gifting, or listing your business on ${brandName}.`,
      bodyHtml: `<section>
        <h2>Business Details</h2>
        <p><strong>Brand:</strong> ${escapeHtml(brandName)} &amp; PimpMyParty</p>
        <p><strong>Operator:</strong> ${escapeHtml(LEGAL_ENTITY_NAME)}</p>
        <p><strong>Location:</strong> Hyderabad, Telangana, India</p>
        <p><strong>Email:</strong> <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a></p>
        <p><strong>Phone / WhatsApp:</strong> <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact.contactPhone)}</a></p>
        ${googleContactHtml}
      </section>`,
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

  const LEGAL_PAGES: Record<string, { title: string; h1: string; desc: string; body: string }> = {
    about: {
      title: 'About FindMyBites',
      h1: 'About FindMyBites Hyderabad',
      desc: 'Learn about FindMyBites and PimpMyParty — Hyderabad’s local marketplace for home bakers, custom cakes, party catering, decor, and corporate gifting.',
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connects customers with independent home bakers, custom cake artists, party caterers, balloon decorators, and corporate gifting kitchens across Hyderabad and Secunderabad.</p><p>Bakers and event pros get a free one-page storefront and free printable QR menu poster. __COMMISSION_POLICY__</p>`,
    },
    'about-us': {
      title: 'About Us — FindMyBites Hyderabad',
      h1: 'About Us — FindMyBites & PimpMyParty',
      desc: 'Meet the operator behind FindMyBites and PimpMyParty in Hyderabad, how our local marketplace works for customers and independent vendors, and how to reach us.',
      body: `<p>FindMyBites and PimpMyParty (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connect customers with independent local bakers, home kitchens, party caterers, and event decorators in Hyderabad.</p><p>Vendors publish menus, shareable links, and printable QR posters directly on the platform. __COMMISSION_POLICY__</p>`,
    },
    terms: {
      title: 'Terms & Conditions',
      h1: 'Terms & Conditions — FindMyBites',
      desc: 'Terms and conditions for customers and independent food and event vendors using FindMyBites in Hyderabad.',
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connects customers with independent local home bakers, caterers, and event vendors. Vendors are responsible for food preparation, ingredients, licences, pricing, and delivery for orders fulfilled by them.</p>`,
    },
    'terms-and-conditions': {
      title: 'Terms and Conditions — FindMyBites',
      h1: 'Terms and Conditions — FindMyBites Hyderabad',
      desc: 'Full terms and conditions for using FindMyBites storefronts, quote requests, Mystery Boxes, and vendor plans in Hyderabad.',
      body: `<p>These Terms and Conditions govern your use of FindMyBites and PimpMyParty (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India). Independent vendors listed on the platform are solely responsible for preparing, pricing, and fulfilling orders placed with them, and for handling customer contact details shared via quote requests.</p>`,
    },
    privacy: {
      title: 'Privacy Policy',
      h1: 'Privacy Policy — FindMyBites',
      desc: 'How FindMyBites collects, uses, and protects customer and vendor account information.',
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) collects only the details needed to operate vendor storefronts, route quote requests, process platform orders (such as Mystery Boxes), and provide customer support. We do not sell personal data to third parties.</p>`,
    },
    'privacy-policy': {
      title: 'Privacy Policy — FindMyBites Hyderabad',
      h1: 'Privacy Policy — FindMyBites & PimpMyParty',
      desc: 'How FindMyBites collects, stores, retains, and deletes personal details for customers, quote requests, and independent vendors.',
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) stores and processes account, order, and quote-request information using hosting and login service providers so we can operate the platform and connect you with the vendors you choose. You can ask us to correct or delete your personal details at any time.</p>`,
    },
    'refund-policy': {
      title: 'Refund & Cancellation Policy',
      h1: 'Refund & Cancellation Policy — FindMyBites',
      desc: 'Cancellation and refund policy for direct vendor orders, Mystery Boxes, and vendor plans on FindMyBites.',
      body: `<p>For perishable made-to-order bakery and catering orders placed directly with a vendor, cancellation and refund timelines are governed by that vendor&apos;s store policy. For platform-fulfilled orders or billing questions, contact FindMyBites support.</p>`,
    },
    'shipping-policy': {
      title: 'Shipping & Delivery Policy',
      h1: 'Shipping & Delivery Policy — FindMyBites',
      desc: 'Delivery slots, local courier handoff, and kitchen pickup policy for FindMyBites Hyderabad orders.',
      body: `<p>Delivery coverage, fees, and pickup options across Hyderabad &amp; Secunderabad are set per vendor or per Mystery Box checkout slot. Always confirm delivery timing and address directly before dispatch.</p>`,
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
    const renderedBody = page.body
      .replace(/FindMyBites/g, escapeHtml(brandName))
      .replace('__COMMISSION_POLICY__', escapeHtml(contact.commissionPolicyText));
    const html = renderHtml({
      title: buildSafeTitle(resolvedTitle, brandName),
      description: buildSafeDescription(resolvedDesc),
      keywords: `${resolvedTitle}, ${brandName} Hyderabad`,
      canonical,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <span>${escapeHtml(resolvedTitle)}</span></nav>`,
      h1: resolvedH1,
      introParagraph: resolvedDesc,
      bodyHtml: `<section>${renderedBody}<p>Support: <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a> · <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact.contactPhone)}</a> · <a href="${SITE_ORIGIN}/contact">Contact Us</a></p></section>`,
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

      const matchedProduct = vendor.products.find(
        (p) =>
          buildShopProductSlug(p).toLowerCase() === productSlugParam ||
          (p.id && p.id.toLowerCase() === productSlugParam)
      );
      const eligibility = matchedProduct
        ? getProductShopEligibility(vendor, matchedProduct)
        : null;

      // Hidden / ineligible item on a Shop product URL -> noindex + redirect to vendor storefront
      if (!matchedProduct || !eligibility?.shownInShop) {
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

      const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
      const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
      const formattedPrice = `${curr.symbol}${localPrice.toLocaleString('en-IN')}`;
      const displayPrice = eligibility.isPerGuest
        ? formatPerGuestPriceLabel(formattedPrice, matchedProduct)
        : formattedPrice;
      const prodCanonicalSlug = buildShopProductSlug(matchedProduct);
      const canonical = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(prodCanonicalSlug)}`;
      const vendorUrl = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
      const catSlug = slugifySegment(vendor.category);
      const catUrl = `${SITE_ORIGIN}/shop/category/${encodeURIComponent(catSlug)}`;
      const prodImage = safePublicImage(matchedProduct.image);
      const placeLabel =
        vendor.area && vendor.area.toLowerCase() !== vendor.city.toLowerCase()
          ? `${vendor.area}, ${vendor.city}`
          : vendor.city;

      const html = renderHtml({
        title: buildSafeTitle(`${matchedProduct.name} by ${vendor.name}`),
        description: buildSafeDescription(
          `${matchedProduct.name} (${displayPrice}) from ${vendor.name} in ${placeLabel}. ${matchedProduct.description || `View details and order on FindMyBites.`}`
        ),
        keywords: `${matchedProduct.name}, ${vendor.name}, ${vendor.category} ${vendor.city}, FindMyBites Shop`,
        canonical,
        ogImage: prodImage,
        ogImageAlt: `${matchedProduct.name} by ${vendor.name}`,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> › <a href="${SITE_ORIGIN}/shop">Shop</a> › <a href="${catUrl}">${escapeHtml(vendor.category)}</a> › <span>${escapeHtml(matchedProduct.name)}</span></nav>`,
        h1: `${matchedProduct.name} — ${displayPrice}`,
        introParagraph:
          matchedProduct.description ||
          `${matchedProduct.name} by ${vendor.name} in ${placeLabel}.`,
        bodyHtml: `<section>
          <img src="${escapeHtml(prodImage)}" alt="${escapeHtml(matchedProduct.name)}" width="480" height="360" style="max-width:360px;height:auto;border-radius:12px;margin-bottom:16px;" />
          <p><strong>Price:</strong> ${escapeHtml(displayPrice)}</p>
          <p><strong>Sold by:</strong> <a href="${vendorUrl}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.category)} · ${escapeHtml(placeLabel)})</p>
          ${matchedProduct.serves ? `<p><strong>Details:</strong> ${escapeHtml(matchedProduct.serves)}</p>` : ''}
          <p><a href="${vendorUrl}">More from ${escapeHtml(vendor.name)}</a> · <a href="${catUrl}">Browse ${escapeHtml(vendor.category)} in Shop</a></p>
        </section>`,
        footerHtml: buildActiveFooterHtml(indexableAll, contact, vendor.marketplace === 'party'),
        siteContact: contact,
        isParty: vendor.marketplace === 'party',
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
              availability: 'https://schema.org/InStock',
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
              const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`;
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
          : `Browse ${catMatches.length} available ${catLabel.toLowerCase()} items from verified local stores.`,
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
                  url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`,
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
              const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`;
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
                  url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`,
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
      const citySlug = slugifySegment(vendor.city);
      const areaSlug = slugifySegment(vendor.area);
      const catSlug = slugifySegment(vendor.category);
      const hasDistinctLocality =
        Boolean(areaSlug) && areaSlug !== citySlug && !STATE_NAME_SLUGS.has(areaSlug);
      const localityCatSlug = isVendorBaker(vendor) ? 'custom-cakes' : catSlug;
      const localityHref = `${SITE_ORIGIN}/${encodeURIComponent(citySlug)}/${encodeURIComponent(areaSlug)}/${encodeURIComponent(localityCatSlug)}`;
      const isParty = vendor.marketplace === 'party' || isPartyCategorySlug(catSlug);
      const isBaker = !isParty && isBakeryCategoryName(vendor.category);
      const brandLabel = isParty ? 'PimpMyParty' : 'FindMyBites';

      const placeLabel = hasDistinctLocality ? `${vendor.area}, ${vendor.city}` : vendor.city;
      const title = vendor.seoTitle
        ? trimAtWordBoundary(vendor.seoTitle, 60)
        : buildSafeTitle(`${vendor.name} – ${vendor.category} in ${placeLabel}`, brandLabel);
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

      const productListHtml = vendor.products.length
        ? `<section><h2>${catalogHeading}</h2><div style="display:grid;gap:14px;">${vendor.products
            .slice(0, 20)
            .map((p) => {
              const localPrice = p.priceUsd > 0 ? Math.round(p.priceUsd * curr.rate) : 0;
              const priceSuffix =
                localPrice > 0 ? ` — ${escapeHtml(curr.symbol)}${localPrice.toLocaleString('en-IN')}` : '';
              const altText = `${p.name} by ${vendor.name} - ${vendor.category} in ${placeLabel}`;
              const imgHtml = p.image
                ? `<img src="${escapeHtml(safePublicImage(p.image))}" alt="${escapeHtml(altText)}" width="400" height="300" loading="lazy" style="max-width:200px;height:auto;border-radius:8px;" />`
                : '';
              return `<article style="border:1px solid #e5e7eb;padding:12px;border-radius:10px;">${imgHtml}<h3>${escapeHtml(p.name)}${priceSuffix}</h3>${
                p.description ? `<p>${escapeHtml(p.description)}</p>` : ''
              }</article>`;
            })
            .join('')}</div></section>`
        : '';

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
            .map(renderVendorListItemHtml)
            .join('')}</ul></section>`
        : '';

      // Single clean Offer per priced item (NO price: 0, NO nested duplicate Offer, NO ?item= URL)
      const offerCatalogEntries = vendor.products
        .slice(0, 12)
        .filter((p) => p.priceUsd > 0)
        .map((p) => {
          const localPrice = Math.round(p.priceUsd * curr.rate);
          return {
            '@type': 'Offer',
            url: canonical,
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
        ...(vendor.reviewCount > 0 && vendor.rating > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: vendor.rating,
                reviewCount: vendor.reviewCount,
              },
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

      const html = renderHtml({
        title,
        description,
        keywords,
        canonical,
        ogImage,
        ogImageAlt: `${vendor.name} – ${vendor.category} in ${placeLabel}`,
        breadcrumbsHtml,
        h1: `${vendor.name} · ${vendor.category} in ${placeLabel}`,
        introParagraph: vendor.description || vendor.tagline || description,
        bodyHtml: `${productListHtml}${localityLinkHtml}<p><a href="${escapeHtml(canonical)}">${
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

  const canonicalCatSlug = rawCatSlug ? CANONICAL_CATEGORY_ALIAS[rawCatSlug] || rawCatSlug : '';
  const isDuplicateCategoryAlias = Boolean(rawCatSlug && canonicalCatSlug !== rawCatSlug);
  const isStateAsLocality = Boolean(localitySlug && STATE_NAME_SLUGS.has(localitySlug));

  const isPartyCategory = isPartyCategorySlug(canonicalCatSlug);
  const isNonBakerFood = !isPartyCategory && NON_BAKER_FOOD_SLUGS.has(canonicalCatSlug);
  const isChristmas = canonicalCatSlug === 'christmas-cakes';

  const cityName = citySlug ? humanizeSlug(citySlug) : '';
  const localityName = localitySlug ? humanizeSlug(localitySlug) : '';
  const catLabel = isChristmas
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
    const vCitySlug = slugifySegment(v.city);
    const cityOk =
      !citySlug ||
      vCitySlug === citySlug ||
      (citySlug === 'secunderabad' && vCitySlug === 'hyderabad') ||
      v.city.toLowerCase().includes(cityName.toLowerCase());
    if (!cityOk) return false;
    return vendorMatchesCategorySlug(v, canonicalCatSlug);
  });

  const strictMatching = localitySlug
    ? isStateAsLocality
      ? []
      : cityAndCatMatching.filter((v) => vendorMatchesLocality(v, localitySlug))
    : cityAndCatMatching;

  // Empty city, empty locality, empty /category/:cat, or state-as-locality => noindex, follow
  const isNoIndexDirectory = strictMatching.length === 0 || isStateAsLocality;
  if (isNoIndexDirectory) {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  const canonicalPath =
    citySlug && localitySlug && canonicalCatSlug
      ? `/${citySlug}/${localitySlug}/${canonicalCatSlug}`
      : citySlug && canonicalCatSlug
        ? `/${citySlug}/${canonicalCatSlug}`
        : citySlug
          ? `/city/${citySlug}`
          : canonicalCatSlug
            ? `/category/${canonicalCatSlug}`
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

  const h1 = cityName ? `${catLabel} in ${placeHeading}` : `${catLabel} on FindMyBites`;
  const brandSuffix = isPartyCategory ? 'PimpMyParty' : 'FindMyBites';
  const title = buildSafeTitle(
    cityName ? `${catLabel} in ${placeHeading}` : `${catLabel}`,
    brandSuffix
  );

  const introParagraph = isNoIndexDirectory
    ? `No active ${catLabel.toLowerCase()} are listed in ${placeHeading} yet. Be the first local vendor here and launch a free storefront and free QR poster on FindMyBites. ${contact.commissionPolicyText}`
    : isPartyCategory
      ? `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} View packages and enquire on PimpMyParty by FindMyBites.`
      : isNonBakerFood
        ? `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} Compare menus and order on FindMyBites.`
        : `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} View menus and order on FindMyBites.`;

  const description = buildSafeDescription(introParagraph);
  const keywords = `${catLabel.toLowerCase()} ${placeHeading.toLowerCase()}, ${brandSuffix}`;

  const breadcrumbsHtml = `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;">
    <a href="${SITE_ORIGIN}/">Home</a>
    ${cityName ? ` › <a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">${escapeHtml(cityName)}</a>` : ''}
    ${localityName && cityName ? ` › <span>${escapeHtml(localityName)}</span>` : ''}
    ${canonicalCatSlug ? ` › <span>${escapeHtml(catLabel)}</span>` : ''}
  </nav>`;

  const listHtml = isNoIndexDirectory
    ? `<section>
        <h2>Be the first, list free</h2>
        <p>Are you a local baker, caterer, or decorator serving ${escapeHtml(placeHeading)}? <a href="${SITE_ORIGIN}/for-bakers">List your store free on FindMyBites</a> with a free storefront and free QR poster. ${escapeHtml(contact.commissionPolicyText)}</p>
        ${
          cityName && citySlug
            ? `<p><a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">Browse all active listings in ${escapeHtml(cityName)}</a></p>`
            : ''
        }
      </section>`
    : `<section><h2>${escapeHtml(catLabel)} in ${escapeHtml(placeHeading)}</h2><ul style="padding-left:18px;">${strictMatching
        .slice(0, 30)
        .map(renderVendorListItemHtml)
        .join('')}</ul></section>`;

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
