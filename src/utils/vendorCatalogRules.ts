import { normalizeLocationDisplay, normalizeLocationSlug } from './locationNormalization.js';

export interface VendorProductLike {
  id?: string;
  name?: string;
  description?: string;
  priceUsd?: number;
  serves?: string;
  unitType?: string;
  foodType?: 'veg' | 'non-veg' | string;
  dietaryTags?: string[];
  minOrderQty?: number;
  inStock?: boolean;
  image?: string;
}

export interface VendorOrderingConfigLike {
  deliveryFeeUsd?: number;
  freeDeliveryAboveUsd?: number;
  minAdvanceHours?: number;
  minOrderUsd?: number;
  deliveryEnabled?: boolean;
  pickupEnabled?: boolean;
}

export interface VendorCatalogLike {
  slug?: string;
  name: string;
  marketplace?: 'food' | 'party' | string;
  category: string;
  extraCategories?: string[];
  city?: string;
  state?: string;
  area?: string;
  lat?: number;
  lng?: number;
  googleMapsUrl?: string;
  serviceAreas?: string[];
  specialties?: string[];
  tagline?: string;
  description?: string;
  products?: VendorProductLike[];
  orderingConfig?: VendorOrderingConfigLike;
  customBuilderMinQty?: number;
  isDemo?: boolean;
}

const CAKE_BAKERY_PRODUCT_RE =
  /\b(cake|cakes|cupcake|cupcakes|brownie|brownies|bento|pastry|pastries|truffle|fondant|cheesecake|mousse|cookie|cookies|donut|doughnut|tart|tarts|dessert|desserts|plum\s*cake|macaron|muffin|tiramisu|pudding|bread|loaf|pie|waffle|croissant|eclair|baklava|chocolat|fudge|ganache|bake|bakery|baked|sweet\s*box|jar\s*cake|tres\s*leches|red\s*velvet|butterscotch|black\s*forest|rasmalai\s*cake|pinata|pull\s*me\s*up)\b/i;

const SAVORY_MAIN_COURSE_RE =
  /\b(biryani|pulav|pulao|chicken\s*65|chicken\s*curry|mutton|haleem|mandi|kebab|kabab|fried\s*rice|noodles|manchurian|curry|dal|roti|chapati|paratha|thali|tiffin|meal\s*box|shawarma|dosa|idli|sambar|pulihora|tandoori|tikka|masala|gravy|starter|non-veg\s*meals|veg\s*meals)\b/i;

const EGGLESS_CONFIRMED_RE = /\b(eggless|egg-free|egg\s+free|without\s+egg|no\s+egg)\b/i;

const STATE_SLUGS = new Set([
  'telangana',
  'andhra-pradesh',
  'maharashtra',
  'karnataka',
  'tamil-nadu',
  'uttar-pradesh',
  'delhi-ncr',
  'kerala',
  'west-bengal',
  'gujarat',
  'rajasthan',
]);

const GENERIC_AREA_WORDS = new Set([
  'india',
  'telangana',
  'hyderabad',
  'secunderabad',
  'andhra-pradesh',
  'maharashtra',
  'karnataka',
  'tamil-nadu',
  'kerala',
  'delhi-ncr',
  'pan-india',
  'all-india',
]);

// Default city center fallbacks used when a vendor hasn't pinned exact coordinates yet
const DEFAULT_FALLBACK_CENTERS: Array<{ lat: number; lng: number }> = [
  { lat: 17.385, lng: 78.4867 }, // Hyderabad default
  { lat: 19.076, lng: 72.8777 }, // Mumbai default
  { lat: 12.9716, lng: 77.5946 }, // Bengaluru default
  { lat: 28.6139, lng: 77.209 }, // Delhi default
  { lat: 13.0827, lng: 80.2707 }, // Chennai default
];

function slugifyCat(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getAllCategories(v: VendorCatalogLike): string[] {
  const out = new Set<string>();
  if (v.category && v.category.trim()) out.add(v.category.trim());
  for (const extra of v.extraCategories || []) {
    if (extra && extra.trim()) out.add(extra.trim());
  }
  return Array.from(out);
}

function getProductHaystack(v: VendorCatalogLike): string {
  return (v.products || [])
    .map((p) => `${p.name || ''} ${p.description || ''} ${(p.dietaryTags || []).join(' ')}`)
    .join(' ');
}

function getFullHaystack(v: VendorCatalogLike): string {
  return [
    v.name,
    v.category,
    ...(v.extraCategories || []),
    ...(v.specialties || []),
    v.tagline || '',
    v.description || '',
    getProductHaystack(v),
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * Strictly determines whether a vendor actually sells cakes or baked goods.
 * Prevents savory-only cloud kitchens (e.g. biryani kitchens under legacy
 * "Home Bakers & Cloud Kitchens" or "Home Food & Cloud Kitchens") from
 * appearing on cake/baker pages.
 */
export function isActualCakeOrBakeryVendor(v: VendorCatalogLike): boolean {
  if (v.marketplace === 'party') return false;

  const allCats = getAllCategories(v).map((c) => c.toLowerCase());
  const products = (v.products || []).filter((p) => Boolean((p.name || '').trim()));
  const productText = getProductHaystack(v);
  const hasBakedProduct = products.length > 0 && CAKE_BAKERY_PRODUCT_RE.test(productText);
  const hasSavoryProduct = products.length > 0 && SAVORY_MAIN_COURSE_RE.test(productText);

  // Explicitly recategorised home-food / cloud kitchen vendors only match cake pages
  // if they genuinely sell cake/bakery items on their menu.
  if (allCats.every((c) => c.includes('home food') || c === 'cloud kitchens')) {
    return hasBakedProduct;
  }

  const isDedicatedBakeryCategory = allCats.some(
    (c) =>
      c.includes('bakers & cakes') ||
      c.includes('bakers and cakes') ||
      c.includes('cake shop') ||
      c.includes('dessert tables') ||
      c === 'home bakers'
  );

  if (isDedicatedBakeryCategory) {
    // Even if someone picked "Bakers & Cakes", reject if all listed menu items are savory main courses with zero baked goods
    if (products.length > 0 && hasSavoryProduct && !hasBakedProduct) {
      return false;
    }
    return true;
  }

  // Legacy combined category "Home Bakers & Cloud Kitchens" — must verify actual baked goods
  const isHybridBakerCloudKitchen = allCats.some(
    (c) => c.includes('baker') && c.includes('cloud kitchen')
  );
  if (isHybridBakerCloudKitchen) {
    if (products.length > 0) {
      return hasBakedProduct;
    }
    const profileText = `${v.name} ${v.tagline || ''} ${v.description || ''} ${(v.specialties || []).join(' ')}`;
    return CAKE_BAKERY_PRODUCT_RE.test(profileText) && !SAVORY_MAIN_COURSE_RE.test(profileText);
  }

  // Other food categories (catering, mithai, etc.) only match if they have baked products AND an explicit bakery extra category
  return false;
}

/**
 * True ONLY when the vendor has at least one product explicitly confirmed
 * as Eggless (via dietaryTags or product title/description/specialties).
 * Never assumes Veg == Eggless.
 */
export function vendorHasConfirmedEggless(v: VendorCatalogLike): boolean {
  if (!isActualCakeOrBakeryVendor(v)) return false;
  const products = v.products || [];
  for (const p of products) {
    const tags = Array.isArray(p.dietaryTags) ? p.dietaryTags : [];
    if (tags.some((t) => EGGLESS_CONFIRMED_RE.test(String(t || '')))) {
      return true;
    }
    if (EGGLESS_CONFIRMED_RE.test(`${p.name || ''} ${p.description || ''}`)) {
      return true;
    }
  }
  const specialties = (v.specialties || []).join(' ');
  if (EGGLESS_CONFIRMED_RE.test(specialties)) {
    return true;
  }
  return false;
}

const CANONICAL_CAT_ALIAS: Record<string, string> = {
  'birthday-cakes': 'custom-cakes',
  'custom-birthday-cakes': 'custom-cakes',
  'cakes-near-me': 'custom-cakes',
  'christmas-plum-cakes': 'christmas-cakes',
  'plum-cakes': 'christmas-cakes',
  'brownies-near-me': 'brownies',
};

/**
 * Strict, unified category matcher used across frontend, SSR (/api/seo), and /api/sitemap.
 */
export function vendorMatchesSeoCategoryStrict(v: VendorCatalogLike, rawCatSlug: string): boolean {
  if (!rawCatSlug) return true;
  const catSlug = CANONICAL_CAT_ALIAS[rawCatSlug.toLowerCase()] || rawCatSlug.toLowerCase();
  const allCatSlugs = getAllCategories(v).map(slugifyCat);
  const haystack = getFullHaystack(v);
  const productHaystack = getProductHaystack(v).toLowerCase();

  // Bakery & cake hubs — strictly require actual cake/bakery vendors (never savory-only cloud kitchens)
  if (
    catSlug === 'bakers-and-cakes' ||
    catSlug === 'home-bakers' ||
    catSlug === 'custom-cakes'
  ) {
    return isActualCakeOrBakeryVendor(v);
  }

  if (catSlug === 'eggless-cakes') {
    return vendorHasConfirmedEggless(v);
  }

  if (catSlug === 'bento-cakes') {
    return isActualCakeOrBakeryVendor(v) && /\bbento\b/.test(`${productHaystack} ${(v.specialties || []).join(' ').toLowerCase()}`);
  }

  if (catSlug === 'brownies') {
    return (
      v.marketplace !== 'party' &&
      /\bbrownie(s)?\b/.test(`${productHaystack} ${(v.specialties || []).join(' ').toLowerCase()}`)
    );
  }

  if (catSlug === 'wedding-cakes') {
    return (
      isActualCakeOrBakeryVendor(v) &&
      /\bwedding\b/.test(`${productHaystack} ${(v.specialties || []).join(' ').toLowerCase()} ${(v.tagline || '').toLowerCase()}`)
    );
  }

  if (catSlug === 'christmas-cakes') {
    return (
      isActualCakeOrBakeryVendor(v) &&
      /\b(christmas|plum\s*cake|xmas|festive\s*cake)\b/.test(haystack)
    );
  }

  if (catSlug === 'cupcakes-and-desserts') {
    return (
      v.marketplace !== 'party' &&
      /\b(cupcake|cheesecake|jar\s*cake|mousse|tart|fudge|dessert|brownie)\b/.test(
        `${productHaystack} ${(v.specialties || []).join(' ').toLowerCase()}`
      )
    );
  }

  if (catSlug === 'home-food-and-cloud-kitchens') {
    if (allCatSlugs.includes('home-food-and-cloud-kitchens')) return true;
    // Also surface savory-only legacy "Home Bakers & Cloud Kitchens" vendors here
    if (
      allCatSlugs.includes('home-bakers-and-cloud-kitchens') &&
      !isActualCakeOrBakeryVendor(v)
    ) {
      return true;
    }
    return false;
  }

  // Exact category or extra category match
  if (allCatSlugs.includes(catSlug)) return true;

  // Fallback prefix match for multi-word category slugs
  const firstToken = catSlug.split('-')[0];
  if (firstToken && firstToken.length > 3) {
    return allCatSlugs.some((c) => c.includes(catSlug) || c.startsWith(firstToken));
  }
  return false;
}

/**
 * Detects auto-generated boilerplate descriptions so they are never shown as unique
 * vendor copy and are flagged in the Admin Data Completeness checklist.
 */
export function isBoilerplateDescription(desc?: string | null): boolean {
  const clean = (desc || '').trim();
  if (clean.length < 25) return true;
  if (/Published on FindMyBites\s*[×x]\s*PimpMyParty\s+with a dedicated storefront/i.test(clean)) {
    return true;
  }
  if (/^(Handcrafted|Professional)\s+.+\s+serving\s+.+\.$/i.test(clean)) {
    return true;
  }
  if (/^Listed on FindMyBites\b/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Builds a concise, purely factual summary from real vendor fields when the
 * stored description is missing or detected as old boilerplate. Never invents
 * ratings, claims, or delivery areas.
 */
export function buildFactualVendorSummary(v: VendorCatalogLike): string {
  const areaDisplay = normalizeLocationDisplay(v.area || '');
  const cityDisplay = normalizeLocationDisplay(v.city || 'Hyderabad') || 'Hyderabad';
  const place =
    areaDisplay && normalizeLocationSlug(areaDisplay) !== normalizeLocationSlug(cityDisplay)
      ? `${areaDisplay}, ${cityDisplay}`
      : cityDisplay;
  const itemCount = (v.products || []).filter((p) => Boolean((p.name || '').trim())).length;
  const itemPhrase =
    itemCount > 0 ? ` with ${itemCount} listed ${itemCount === 1 ? 'item' : 'items'}` : '';
  return `${v.name} is a ${v.category} kitchen in ${place}${itemPhrase} on FindMyBites.`;
}

/**
 * Returns the vendor's real unique description if present and non-boilerplate,
 * otherwise returns the factual summary.
 */
export function getEffectiveVendorDescription(v: VendorCatalogLike): string {
  const raw = (v.description || '').trim();
  if (raw && !isBoilerplateDescription(raw)) {
    return raw;
  }
  return buildFactualVendorSummary(v);
}

export interface VendorCompletenessItem {
  key:
    | 'serviceAreas'
    | 'coordinates'
    | 'leadTime'
    | 'deliveryFee'
    | 'minOrder'
    | 'dietaryTags'
    | 'description';
  label: string;
  complete: boolean;
  hint: string;
}

export interface VendorCompletenessReport {
  score: number;
  total: number;
  percent: number;
  checks: VendorCompletenessItem[];
  missing: VendorCompletenessItem[];
}

export function hasExactVendorCoordinates(v: VendorCatalogLike): boolean {
  const lat = v.lat;
  const lng = v.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) return false;
  const matchesFallback = DEFAULT_FALLBACK_CENTERS.some(
    (c) => Math.abs(c.lat - lat) < 0.0005 && Math.abs(c.lng - lng) < 0.0005
  );
  return !matchesFallback;
}

export function getSpecificServiceAreas(v: VendorCatalogLike): string[] {
  const citySlug = normalizeLocationSlug(v.city || '');
  const stateSlug = normalizeLocationSlug(v.state || '');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of v.serviceAreas || []) {
    const clean = normalizeLocationDisplay(String(raw || ''));
    const slug = normalizeLocationSlug(clean);
    if (
      !clean ||
      !slug ||
      slug === citySlug ||
      slug === stateSlug ||
      STATE_SLUGS.has(slug) ||
      GENERIC_AREA_WORDS.has(slug) ||
      seen.has(slug)
    ) {
      continue;
    }
    seen.add(slug);
    out.push(clean);
  }
  return out;
}

/**
 * Evaluates all 7 vendor data completeness dimensions without ever fabricating defaults.
 */
export function computeVendorCompleteness(v: VendorCatalogLike): VendorCompletenessReport {
  const isFood = v.marketplace !== 'party';
  const specificAreas = getSpecificServiceAreas(v);
  const hasServiceAreas = specificAreas.length > 0;
  const hasExactPin = hasExactVendorCoordinates(v);

  const oc = v.orderingConfig;
  const hasLeadTime =
    typeof oc?.minAdvanceHours === 'number' && Number.isFinite(oc.minAdvanceHours) && oc.minAdvanceHours > 0;
  const hasDeliveryFee =
    typeof oc?.deliveryFeeUsd === 'number' && Number.isFinite(oc.deliveryFeeUsd) && oc.deliveryFeeUsd >= 0;
  const hasMinOrder =
    (typeof oc?.minOrderUsd === 'number' && Number.isFinite(oc.minOrderUsd) && oc.minOrderUsd >= 0) ||
    (typeof v.customBuilderMinQty === 'number' && v.customBuilderMinQty > 0) ||
    (v.products || []).some((p) => typeof p.minOrderQty === 'number' && p.minOrderQty > 0);

  const hasDietaryConfirmation = !isFood
    ? true
    : (v.products || []).some(
        (p) =>
          p.foodType === 'veg' ||
          p.foodType === 'non-veg' ||
          (Array.isArray(p.dietaryTags) && p.dietaryTags.length > 0)
      );

  const hasUniqueDescription = !isBoilerplateDescription(v.description);

  const checks: VendorCompletenessItem[] = [
    {
      key: 'serviceAreas',
      label: 'Delivery localities (service_areas)',
      complete: hasServiceAreas,
      hint: 'Add specific Hyderabad localities this store delivers to (not just city/state).',
    },
    {
      key: 'coordinates',
      label: 'Exact location pin (lat/lng)',
      complete: hasExactPin,
      hint: 'Pin exact kitchen/shop coordinates or paste Google Maps pin so distance is accurate.',
    },
    {
      key: 'leadTime',
      label: 'Advance notice / lead time',
      complete: hasLeadTime,
      hint: 'Set minimum advance hours required before delivery or pickup.',
    },
    {
      key: 'deliveryFee',
      label: 'Delivery fee confirmed',
      complete: hasDeliveryFee,
      hint: 'Confirm exact delivery fee in INR (enter 0 if free delivery).',
    },
    {
      key: 'minOrder',
      label: 'Minimum order confirmed',
      complete: hasMinOrder,
      hint: 'Set minimum order amount in INR (or 0 if no minimum).',
    },
    ...(isFood
      ? [
          {
            key: 'dietaryTags' as const,
            label: 'Veg / Non-Veg & Eggless per product',
            complete: hasDietaryConfirmation,
            hint: 'Confirm Veg/Non-Veg or Eggless availability on menu items (only if confirmed by vendor).',
          },
        ]
      : []),
    {
      key: 'description',
      label: 'Unique business description',
      complete: hasUniqueDescription,
      hint: 'Replace templated or empty description with the vendor’s real story and specialties.',
    },
  ];

  const score = checks.filter((c) => c.complete).length;
  const total = checks.length;
  const percent = total > 0 ? Math.round((score / total) * 100) : 100;
  return {
    score,
    total,
    percent,
    checks,
    missing: checks.filter((c) => !c.complete),
  };
}

/**
 * Checks whether all provided active vendors belong to Hyderabad / Secunderabad.
 * Used to include "in Hyderabad" in /category/<slug> titles & H1s when all listings are local.
 */
export function areAllVendorsInHyderabad(vendors: Array<{ city?: string }>): boolean {
  if (vendors.length === 0) return false;
  return vendors.every((v) => {
    const slug = normalizeLocationSlug(v.city || '');
    return slug === 'hyderabad' || slug === 'secunderabad';
  });
}
