import { normalizeLocationDisplay, normalizeLocationSlug } from './locationNormalization.js';

export interface VendorProductLike {
  id?: string;
  name?: string;
  description?: string;
  priceUsd?: number;
  priceUnconfirmed?: boolean;
  priceConfirmed?: boolean;
  serves?: string;
  unitType?: string;
  foodType?: 'veg' | 'non-veg' | string;
  dietaryTags?: string[];
  minOrderQty?: number;
  inStock?: boolean;
  image?: string;
  variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
}

export interface VendorOrderingConfigLike {
  deliveryFeeUsd?: number;
  freeDeliveryAboveUsd?: number;
  minAdvanceHours?: number;
  minAdvanceHoursConfirmed?: boolean;
  minOrderUsd?: number;
  deliveryEnabled?: boolean;
  pickupEnabled?: boolean;
}

export interface VendorCatalogLike {
  id?: string;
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
  verified?: boolean;
  planTier?: string;
  christmasSpecial?: boolean;
  christmasOffer?: string;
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
  'nye-cakes': 'new-year-cakes',
  'new-year-cake': 'new-year-cakes',
  'brownies-near-me': 'brownies',
};

const CONFIRMED_NEW_YEAR_RE = /\b(new\s*year(?:'s|s)?|nye|happy\s*new\s*year|2026|2027)\b/i;

/**
 * Returns true ONLY if the baker's real database listing (products, offer banner, or promo banner)
 * explicitly mentions New Year availability. Never assumes or invents 31 Dec availability.
 */
export function hasConfirmedNewYearAvailability(
  v: VendorCatalogLike & { christmasOffer?: string | null; promoBanner?: string | null }
): boolean {
  const hay = [
    v.christmasOffer || '',
    v.promoBanner || '',
    ...(v.products || []).map((p) => `${p.name || ''} ${p.description || ''}`),
  ].join(' ');
  return CONFIRMED_NEW_YEAR_RE.test(hay);
}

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

  if (catSlug === 'new-year-cakes') {
    return isActualCakeOrBakeryVendor(v);
  }

  if (catSlug === 'christmas-cakes') {
    const hasChristmasProduct = /\b(christmas|plum\s*cake|yule\s*log|xmas)\b/i.test(productHaystack);
    return (
      isActualCakeOrBakeryVendor(v) &&
      (v.christmasSpecial === true || hasChristmasProduct)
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

const KNOWN_JUNK_VENDOR_IDS = new Set(['custom-1796389160572']);
const KNOWN_JUNK_VENDOR_SLUGS = new Set(['govada-foods-hyderabad']);

const STOCK_PLACEHOLDER_IMG_RE =
  /(\/src\/assets\/images\/|cat-bakers\.png|unsplash\.com|pexels\.com|placeholder|og-cover\.png)/i;

/**
 * Identifies junk/test storefront rows (such as the unverified "Govada Foods" test record
 * whose only product is a stock-photo item named "govada foods") so they never pollute
 * public directories, hero counts, Shop, Christmas Spotlight, SSR pages, or sitemaps.
 * Never affects real verified businesses like "Govada catering & events".
 */
export function isJunkOrTestVendor(v: VendorCatalogLike | null | undefined): boolean {
  if (!v) return true;
  const id = String(v.id || '').trim().toLowerCase();
  const slug = String(v.slug || '').trim().toLowerCase();
  if (id && KNOWN_JUNK_VENDOR_IDS.has(id)) return true;
  if (slug && KNOWN_JUNK_VENDOR_SLUGS.has(slug)) return true;

  if (v.verified) return false;
  if (v.planTier === 'business' || v.planTier === 'pro') return false;

  const products = Array.isArray(v.products) ? v.products : [];
  if (products.length === 1) {
    const normVendor = String(v.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const onlyProd = products[0];
    const normProd = String(onlyProd?.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const isStockImg = !onlyProd?.image || STOCK_PLACEHOLDER_IMG_RE.test(String(onlyProd.image));
    if (normVendor && normProd === normVendor && isStockImg) {
      return true;
    }
  }
  return false;
}

const BOILERPLATE_SUFFIX_RE =
  /\s*Published(?:\s+directly)?\s+on\s+FindMyBites(?:\s*[×x]\s*PimpMyParty)?\s+with\s+a\s+dedicated[\s\S]*$/i;

const BOILERPLATE_TAGLINE_PATTERNS: RegExp[] = [
  /^Handcrafted custom cakes,\s*plum cakes\s*&\s*party desserts\.?$/i,
  /^Complete event planning,\s*custom decor\s*&\s*seamless celebration management\.?$/i,
  /·\s*Request a Quote on FindMyBites\.?$/i,
  /·\s*Direct WhatsApp Orders\.?$/i,
  /—\s*explore menus,\s*free QR menu\s*&\s*ordering on FindMyBites\.?$/i,
  /—\s*explore menus\s*(?:&|and)\s*request quotes on FindMyBites\.?$/i,
  /^(?:Bakers & Cakes|Home Bakers & Cloud Kitchens|Home Food & Cloud Kitchens|Catering Services|Live Counters & Food Stalls|Private Chefs & Home Dining|Bar, Mocktails & Beverage Carts|Snack Boxes & Party Platters|Dessert Tables & Sweet Stations|Gifting, Hampers & Return Favors|Mithai, Chocolatiers & Dates|Food Trucks & Pop-Up Carts|Healthy, Vegan & Diet Catering|Wedding & Party Decor|Balloon & Theme Birthday Decor|Event & Wedding Planners|DJs, Sound & Live Bands|Photographers & Videographers|Venues, Farmhouses & Villas|Photo Booths & 360 Spinners|Kids Entertainment & Mascots|Anchors, Emcees & Performers|Makeup, Hair & Mehendi Artists|Event Rentals, Furniture & Tents|Lighting, AV & Cold Fireworks)\s+in\s+[^.,]{2,60}$/i,
  /^Published(?:\s+directly)?\s+on\s+FindMyBites\b/i,
  /^Listed on FindMyBites\b/i,
];

const BOILERPLATE_DESC_PATTERNS: RegExp[] = [
  /^Freshly baked to order with premium ingredients\.\s*Message us on WhatsApp for custom birthday cakes,\s*wedding tiers,\s*and festive hampers\.?$/i,
  /^End-to-end event setup,\s*theme styling,\s*and on-site coordination for weddings,\s*birthdays,\s*corporate events\s*&\s*private celebrations\.?/i,
  /^Published(?:\s+directly)?\s+on\s+FindMyBites\s*[×x]\s*PimpMyParty\s+with\s+a\s+dedicated/i,
  /^(Handcrafted|Professional)\s+.+\s+serving\s+.+\.$/i,
  /^Listed on FindMyBites\b/i,
  /·\s*Request a Quote on FindMyBites\.?$/i,
  /·\s*Direct WhatsApp Orders\.?$/i,
  /—\s*explore menus,\s*free QR menu\s*&\s*ordering on FindMyBites\.?$/i,
  /—\s*explore menus\s*(?:&|and)\s*request quotes on FindMyBites\.?$/i,
];

const BOILERPLATE_PRODUCT_DESC_RE =
  /^(Direct WhatsApp booking|Custom quote\s*&\s*order booking)\s+with\s+.+/i;

/**
 * Removes auto-appended FindMyBites boilerplate suffixes while preserving any genuine
 * vendor-written intro sentence (e.g. Bite Bloom's real tagline before "Published directly...").
 */
export function stripBoilerplateSuffix(text?: string | null): string {
  return String(text || '')
    .replace(BOILERPLATE_SUFFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBoilerplateTagline(tagline?: string | null): boolean {
  const clean = stripBoilerplateSuffix(tagline);
  if (!clean) return true;
  return BOILERPLATE_TAGLINE_PATTERNS.some((re) => re.test(clean));
}

export function getEffectiveVendorTagline(v: Pick<VendorCatalogLike, 'tagline'>): string {
  const cleaned = stripBoilerplateSuffix(v.tagline);
  if (!cleaned || isBoilerplateTagline(cleaned)) return '';
  return cleaned;
}

/**
 * Detects auto-generated boilerplate descriptions so they are never shown as unique
 * vendor copy and are flagged in the Admin Data Completeness checklist.
 */
export function isBoilerplateDescription(desc?: string | null): boolean {
  const clean = stripBoilerplateSuffix(desc);
  if (clean.length < 25) return true;
  if (BOILERPLATE_DESC_PATTERNS.some((re) => re.test(clean))) {
    return true;
  }
  if (BOILERPLATE_TAGLINE_PATTERNS.some((re) => re.test(clean))) {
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
  const itemCount = filterPublicVendorProducts(v.products).length;
  const noun = v.marketplace === 'party' ? (itemCount === 1 ? 'package' : 'packages') : itemCount === 1 ? 'item' : 'items';
  const itemPhrase = itemCount > 0 ? ` with ${itemCount} listed ${noun}` : '';
  const kindWord = v.marketplace === 'party' ? 'service' : 'store';
  return `${v.name} — ${v.category} ${kindWord} in ${place}${itemPhrase}.`;
}

/**
 * Returns the vendor's real unique description if present and non-boilerplate,
 * otherwise returns the factual summary.
 */
export function getEffectiveVendorDescription(v: VendorCatalogLike): string {
  const stripped = stripBoilerplateSuffix(v.description);
  if (stripped && !isBoilerplateDescription(stripped)) {
    return stripped;
  }
  const realTagline = getEffectiveVendorTagline(v);
  if (realTagline && realTagline.length >= 18) {
    return realTagline;
  }
  return buildFactualVendorSummary(v);
}

export function cleanProductName(raw?: string | null): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\bSoked\b/g, 'Soaked')
    .replace(/\bsoked\b/g, 'soaked')
    .trim();
}

export function cleanProductDescription(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (BOILERPLATE_PRODUCT_DESC_RE.test(trimmed)) return '';
  return trimmed;
}

function parseWeightKg(serves?: string | null): number | null {
  const s = String(serves || '').trim().toLowerCase();
  const kgMatch = s.match(/(\d+(?:\.\d+)?)\s*kg\b/);
  if (kgMatch) return parseFloat(kgMatch[1]);
  const gMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams)\b/);
  if (gMatch) return parseFloat(gMatch[1]) / 1000;
  return null;
}

/**
 * Cleans product titles (collapsing double spaces & fixing known typos like "Soked" -> "Soaked"),
 * strips boilerplate auto-descriptions, and deduplicates duplicate product names within a single
 * vendor by merging coherent weight/size options into variants and dropping anomalous duplicates.
 */
export function normalizeAndDedupeVendorProducts<
  T extends {
    id?: string;
    name?: string;
    description?: string;
    priceUsd?: number;
    serves?: string;
    variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
  },
>(rawProducts: ReadonlyArray<T> | null | undefined): T[] {
  if (!Array.isArray(rawProducts) || rawProducts.length === 0) return [];

  const grouped = new Map<string, T[]>();
  const order: string[] = [];

  for (const item of rawProducts) {
    if (!item || typeof item !== 'object') continue;
    const cleanedName = cleanProductName(item.name);
    if (!cleanedName) continue;
    const cleanedDesc =
      typeof item.description === 'string' ? cleanProductDescription(item.description) : item.description;
    const cleanedItem: T = {
      ...item,
      name: cleanedName,
      ...(typeof item.description === 'string' ? { description: cleanedDesc } : {}),
    };
    const key = cleanedName.toLowerCase();
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, [cleanedItem]);
      order.push(key);
    } else {
      existing.push(cleanedItem);
    }
  }

  const out: T[] = [];
  for (const key of order) {
    const items = grouped.get(key)!;
    if (items.length === 1) {
      out.push(items[0]);
      continue;
    }

    // Multiple entries share the exact same product name on this vendor.
    // Check if they represent coherent weight/size options (smaller weight costs <= larger weight)
    // vs. accidental/corrupted duplicates (e.g. 0.5 kg priced higher than 1 kg).
    const sorted = [...items].sort((a, b) => {
      const wa = parseWeightKg(a.serves);
      const wb = parseWeightKg(b.serves);
      if (wa !== null && wb !== null && wa !== wb) return wa - wb;
      return (Number(a.priceUsd) || 0) - (Number(b.priceUsd) || 0);
    });

    // Drop any smaller-weight duplicate whose price is anomalously higher than a larger-weight entry
    const coherent: T[] = [];
    for (const candidate of sorted) {
      const wCand = parseWeightKg(candidate.serves);
      const pCand = Number(candidate.priceUsd) || 0;
      const isAnomalousPrice =
        wCand !== null &&
        pCand > 0 &&
        sorted.some((other) => {
          const wOther = parseWeightKg(other.serves);
          const pOther = Number(other.priceUsd) || 0;
          return wOther !== null && wOther > wCand && pOther > 0 && pCand > pOther * 1.15;
        });
      if (isAnomalousPrice) continue;
      // Avoid duplicate serves+price pairs
      const dupServe = coherent.some(
        (c) =>
          String(c.serves || '').trim().toLowerCase() ===
            String(candidate.serves || '').trim().toLowerCase() &&
          Math.abs((Number(c.priceUsd) || 0) - pCand) < 0.05
      );
      if (!dupServe) coherent.push(candidate);
    }

    const usable = coherent.length > 0 ? coherent : [sorted[0]];
    if (usable.length === 1) {
      out.push(usable[0]);
      continue;
    }

    // Merge distinct coherent sizes into one clean product with variants
    const primary = usable[0];
    const existingVariants = Array.isArray(primary.variants) ? primary.variants : [];
    const mergedVariants =
      existingVariants.length > 0
        ? existingVariants
        : usable
            .filter((u) => (Number(u.priceUsd) || 0) > 0)
            .map((u, idx) => ({
              id: u.id || `var-${idx}`,
              label: (u.serves || `Option ${idx + 1}`).trim(),
              priceUsd: Number(u.priceUsd) || 0,
              serves: u.serves || undefined,
            }));

    const minPrice = usable.reduce((min, u) => {
      const p = Number(u.priceUsd) || 0;
      return p > 0 && (min === 0 || p < min) ? p : min;
    }, 0);

    out.push({
      ...primary,
      priceUsd: minPrice > 0 ? minPrice : primary.priceUsd,
      serves: usable
        .map((u) => (u.serves || '').trim())
        .filter(Boolean)
        .join(' / ') || primary.serves,
      ...(mergedVariants.length > 1 ? { variants: mergedVariants } : {}),
    });
  }

  return out;
}

const INR_PER_USD_PLACEHOLDER_RATE = 84;
const GENERIC_DEFAULT_ADVANCE_HOURS = new Set([2, 6, 12, 24]);

/**
 * Detects legacy ₹84 ($1 USD) placeholder prices auto-populated when a product was saved
 * without an actual vendor-confirmed INR price.
 */
export function isUnconfirmedPlaceholderPriceUsd(priceUsd?: number | null): boolean {
  const n = Number(priceUsd);
  if (!Number.isFinite(n) || n <= 0) return false;
  return Math.round(n * INR_PER_USD_PLACEHOLDER_RATE) === INR_PER_USD_PLACEHOLDER_RATE;
}

/**
 * True when an item has an unconfirmed placeholder price (₹84 / $1 default) or is explicitly
 * flagged `priceUnconfirmed: true`, pending vendor confirmation.
 */
export function isProductPriceUnconfirmed(
  product: Pick<VendorProductLike, 'priceUsd' | 'priceUnconfirmed' | 'priceConfirmed' | 'variants'> | null | undefined
): boolean {
  if (!product) return false;
  if (product.priceUnconfirmed === true) return true;
  if (product.priceConfirmed === true) return false;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const positiveVariants = product.variants
      .map((v) => Number(v?.priceUsd))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (positiveVariants.length > 0) {
      return positiveVariants.every((p) => isUnconfirmedPlaceholderPriceUsd(p));
    }
  }
  return isUnconfirmedPlaceholderPriceUsd(product.priceUsd);
}

/**
 * Public-facing product list: deduplicates and cleans typos/boilerplate while keeping
 * every vendor-uploaded product visible (marking any legacy unconfirmed ₹84 placeholder
 * item with `priceUnconfirmed: true` so UI displays "Ask for price" instead of hiding
 * the product or showing a misleading ₹84 price).
 */
export function filterPublicVendorProducts<
  T extends {
    id?: string;
    name?: string;
    description?: string;
    priceUsd?: number;
    priceUnconfirmed?: boolean;
    priceConfirmed?: boolean;
    serves?: string;
    inStock?: boolean;
    variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
  },
>(rawProducts: ReadonlyArray<T> | null | undefined): T[] {
  const deduped = normalizeAndDedupeVendorProducts(rawProducts);
  const visible: T[] = [];
  for (const item of deduped) {
    if (isProductPriceUnconfirmed(item)) {
      visible.push({ ...item, priceUnconfirmed: true });
      continue;
    }
    if (Array.isArray(item.variants) && item.variants.length > 0 && item.priceConfirmed !== true) {
      const cleanVariants = item.variants.filter((v) => !isUnconfirmedPlaceholderPriceUsd(v?.priceUsd));
      if (cleanVariants.length > 0 && cleanVariants.length !== item.variants.length) {
        const minVarPrice = cleanVariants.reduce((min, v) => {
          const p = Number(v?.priceUsd) || 0;
          return p > 0 && (min === 0 || p < min) ? p : min;
        }, 0);
        visible.push({
          ...item,
          variants: cleanVariants,
          ...(minVarPrice > 0 ? { priceUsd: minVarPrice } : {}),
        });
        continue;
      }
    }
    visible.push(item);
  }
  return visible;
}

/**
 * Admin/Owner product list: preserves EVERY saved item (never deletes data) and marks
 * unconfirmed ₹84 placeholder items with `priceUnconfirmed: true`.
 */
export function annotateVendorProductsForAdmin<
  T extends {
    id?: string;
    name?: string;
    description?: string;
    priceUsd?: number;
    priceUnconfirmed?: boolean;
    priceConfirmed?: boolean;
    serves?: string;
    variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
  },
>(rawProducts: ReadonlyArray<T> | null | undefined): T[] {
  const deduped = normalizeAndDedupeVendorProducts(rawProducts);
  return deduped.map((item) =>
    isProductPriceUnconfirmed(item) ? { ...item, priceUnconfirmed: true } : item
  );
}

/**
 * Computes a vendor's `From` price strictly from the lowest visible public item price.
 * Never trusts a separately stored `startingPriceUsd` field. Returns 0 when no visible
 * priced items exist (so UI renders "Ask for Quote" instead of a stale stored number).
 */
export function computeVendorStartingPriceUsd(
  vendor: { products?: ReadonlyArray<VendorProductLike> | null } | null | undefined
): number {
  if (!vendor) return 0;
  const visible = filterPublicVendorProducts(vendor.products).filter(
    (p) => !isProductPriceUnconfirmed(p)
  );
  if (visible.length === 0) return 0;
  const inStockVisible = visible.filter((p) => p.inStock !== false);
  const pool = inStockVisible.length > 0 ? inStockVisible : visible;
  let lowest = 0;
  for (const prod of pool) {
    let prodMin = 0;
    if (Array.isArray(prod.variants) && prod.variants.length > 0) {
      for (const v of prod.variants) {
        const p = Number(v?.priceUsd);
        if (Number.isFinite(p) && p > 0 && (prodMin === 0 || p < prodMin)) {
          prodMin = p;
        }
      }
    }
    if (prodMin === 0) {
      const p = Number(prod.priceUsd);
      if (Number.isFinite(p) && p > 0) prodMin = p;
    }
    if (prodMin > 0 && (lowest === 0 || prodMin < lowest)) {
      lowest = prodMin;
    }
  }
  return lowest;
}

/**
 * Returns advance-notice hours ONLY when explicitly set/confirmed by the vendor or admin.
 * Suppresses generic legacy form defaults (2h, 6h, 12h, 24h) unless `minAdvanceHoursConfirmed === true`.
 */
export function getConfirmedAdvanceNoticeHours(
  orderingConfig?: VendorOrderingConfigLike | null
): number | null {
  if (!orderingConfig) return null;
  const raw = orderingConfig.minAdvanceHours;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  const rounded = Math.round(raw);
  if (orderingConfig.minAdvanceHoursConfirmed === true) {
    return rounded;
  }
  if (GENERIC_DEFAULT_ADVANCE_HOURS.has(rounded)) {
    return null;
  }
  return rounded;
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
  const hasLeadTime = getConfirmedAdvanceNoticeHours(oc) !== null;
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

/**
 * Single canonical rule for Verified badges and Verified vendor counts across
 * the homepage, category/city listing pages, storefronts, and server-rendered SEO pages.
 */
export function isVendorVerified(vendor: {
  status?: string;
  isDemo?: boolean;
  claimStatus?: string;
  verified?: boolean;
}): boolean {
  if (vendor.isDemo === true) return false;
  if (vendor.status === 'paused' || vendor.status === 'pending_review') return false;
  if (vendor.claimStatus === 'pending') return false;
  return vendor.verified === true;
}

