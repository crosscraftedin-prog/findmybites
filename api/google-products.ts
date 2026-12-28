// Live Google Merchant Center RSS 2.0 Product Feed (used by Vercel /api/google-products & Express /google-products.xml)
// Emits ONLY live, approved physical food & bakery products with a real product photo and confirmed INR price.
// Strictly excludes Party & Events, services, rentals, decorations, entertainment, catering, live counters, and PartyPop items.

import {
  buildShopProductSlug,
  getProductShopEligibility,
  hasRealProductPhoto,
  isCateringOrLiveCounterVendor,
  type ShopProductLike,
  type VendorShopVisibility,
} from '../src/utils/shopVisibility.ts';
import { normalizeLocationDisplay } from '../src/utils/locationNormalization.ts';
import {
  filterPublicVendorProducts,
  isJunkOrTestVendor,
} from '../src/utils/vendorCatalogRules.ts';

const EXCLUDED_VENDOR_BRAND_RE =
  /\b(partypop|party\s*pop|pimpmyparty|pimp\s*my\s*party)\b/i;

const EXCLUDED_VENDOR_CATEGORY_RE =
  /\b(party|events?|decor|decorations?|balloons?|entertainment|mascots?|magicians?|magic\s*show|dj|sound|lighting|photography|videography|photo\s*booth|360|rentals?|rent|tents?|venues?|lawns?|banquets?|planners?|anchors?|emcees?|artists?|bartenders?|bar\s*services?|mocktail\s*carts?|caterers?|catering|live\s*counters?|live\s*stalls?|live\s*stations?|chaat\s*counters?|services?)\b/i;

const EXCLUDED_PRODUCT_SERVICE_RE =
  /\b(partypop|party\s*pop|for\s+rent|on\s+rent|rentals?|bouncy\s*castle|trampoline|ball\s*pool|ball\s*pit|magician|caricature|game\s*organis|tattoo\s*artist|guitarist|pottery|balloons?|sculptor|anchor|emcee|face\s*painting|nail\s*art|puppet\s*show|crafty\s*corner|hair\s*beading|mascot|juggling|pebble\s*stone|photo\s*booth|360\s*degree|clown|mirror\s*man|clay\s*art|photography|videography|charlie\s*chaplin|ventriloquist|mehndi|cartoon\s*character|live\s*counter|live\s*stall|live\s*station|cotton\s*candy\s*stall|pop\s*corn\s*stall|popcorn\s*stall|ice\s*gola\s*counter|chocolate\s*fountain|decorations?|decor|backdrop|neon\s*light|setup\s*service|catering\s*service|per\s*plate|per\s*guest|per\s*pax|per\s*person|full\s*event|video\s*call|event\s*planning|dj\s*night|sound\s*system)\b/i;

const SERVICE_DURATION_SERVES_RE =
  /\b(\d+(?:\.\d+)?\s*(?:hr|hrs|hour|hours|hour's|min|mins|minute|minutes)|full\s*event)\b/i;

function isExcludedMerchantVendor(params: {
  marketplace: string;
  vendorName: string;
  vendorSlug: string;
  bioHandle: string;
  vendorCategory: string;
  extraCategories: string[];
}): boolean {
  if (params.marketplace !== 'food') return true;
  const identityText = `${params.vendorName} ${params.vendorSlug} ${params.bioHandle}`;
  if (EXCLUDED_VENDOR_BRAND_RE.test(identityText)) return true;

  const categories = [params.vendorCategory, ...params.extraCategories].filter(Boolean);
  if (categories.some((cat) => EXCLUDED_VENDOR_CATEGORY_RE.test(cat))) {
    // Allow physical packaged snack/party platter boxes if the category is specifically "Snack Boxes & Party Platters"
    const allNonPlatterExcluded = categories.some(
      (cat) =>
        !/^\s*snack\s+boxes?\s*&\s*party\s+platters?\s*$/i.test(cat) &&
        EXCLUDED_VENDOR_CATEGORY_RE.test(cat)
    );
    if (allNonPlatterExcluded) return true;
  }

  return false;
}

function isExcludedMerchantProduct(product: RawFeedProduct): boolean {
  const combined = `${product.name || ''} ${product.description || ''} ${product.menuSection || ''} ${product.builderSection || ''}`;
  if (EXCLUDED_PRODUCT_SERVICE_RE.test(combined)) return true;
  if (SERVICE_DURATION_SERVES_RE.test(String(product.serves || ''))) return true;
  return false;
}

const DEFAULT_SITE_ORIGIN = 'https://www.findmybites.com';
const INR_PER_USD = 84;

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

// Exact columns guaranteed by supabase/schema.sql (never select non-existent columns like is_demo)
const VENDOR_FEED_SELECT_COLUMNS = [
  'id',
  'slug',
  'bio_handle',
  'name',
  'marketplace',
  'category',
  'area',
  'city',
  'state',
  'country',
  'image',
  'custom_links',
  'products',
  'status',
  'updated_at',
].join(',');

export interface SupabaseVendorFeedRow {
  id?: string;
  slug?: string;
  bio_handle?: string | null;
  name?: string | null;
  marketplace?: string | null;
  category?: string | null;
  area?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  image?: string | null;
  custom_links?: Array<Record<string, unknown>> | null;
  products?: Array<Record<string, unknown>> | null;
  status?: string | null;
  is_demo?: boolean | null;
  updated_at?: string | null;
}

interface RawFeedProduct extends ShopProductLike {
  description?: string;
  dietaryTags?: string[];
  foodType?: string;
  gallery?: string[];
}

export interface GoogleMerchantFeedResult {
  xml: string;
  itemCount: number;
  vendorCount: number;
}

function stripXmlControlChars(str: string): string {
  // XML 1.0 forbids ASCII control characters except tab (0x09), LF (0x0A), CR (0x0D)
  return str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function cleanMerchantText(str: string, maxLen: number): string {
  const cleaned = stripXmlControlChars(str)
    .replace(/\*\*/g, '')
    .replace(/__+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function escapeXml(str: string): string {
  return stripXmlControlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSlugSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

function extractExtraCategoryNames(customLinks: unknown): string[] {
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

function resolvePublicImageUrl(rawImage: unknown, siteOrigin: string): string | null {
  if (typeof rawImage !== 'string') return null;
  const trimmed = rawImage.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  // Google Merchant Center does not accept base64 data URIs or non-http(s) URLs
  if (lower.startsWith('data:') || lower.startsWith('javascript:') || lower.startsWith('blob:')) {
    return null;
  }
  if (!hasRealProductPhoto(trimmed)) {
    return null;
  }
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith('/')) {
    return `${siteOrigin}${trimmed}`;
  }
  return null;
}

function buildShortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function buildMerchantOfferId(vendorSlug: string, productSlug: string, seenIds: Set<string>): string {
  const raw = `${vendorSlug}_${productSlug}`.replace(/[^a-zA-Z0-9_-]+/g, '-');
  let candidate =
    raw.length <= 50 ? raw : `${raw.slice(0, 41)}-${buildShortHash(raw).slice(0, 8)}`;
  let counter = 2;
  while (seenIds.has(candidate)) {
    const suffix = `-${counter}`;
    candidate = `${candidate.slice(0, 50 - suffix.length)}${suffix}`;
    counter += 1;
  }
  seenIds.add(candidate);
  return candidate;
}

function mapGoogleProductCategory(
  category: string,
  productName: string
): string {
  const haystack = `${category} ${productName}`.toLowerCase();
  if (/\b(mug|flask|bottle|tumbler|sipper|drinkware)\b/.test(haystack)) {
    return 'Home & Garden > Kitchen & Dining > Tableware > Drinkware';
  }
  if (/\b(t-shirt|tshirt|tee|polo|cap|apparel)\b/.test(haystack)) {
    return 'Apparel & Accessories > Clothing > Shirts & Tops';
  }
  if (/\b(diary|notebook|planner|pen|stationery|desk)\b/.test(haystack)) {
    return 'Office Supplies > General Office Supplies';
  }
  if (/\b(wallet|card\s*holder|keychain|crystal|photo\s*frame|cushion|pillow)\b/.test(haystack)) {
    return 'Arts & Entertainment > Hobbies & Creative Arts > Collectibles';
  }
  if (/\b(corporate\s*gift|welcome\s*kit|gift\s*set|executive\s*combo)\b/.test(haystack)) {
    return 'Arts & Entertainment > Party & Celebration > Gift Giving';
  }
  if (/\b(cookie|biscuit|macaron)\b/.test(haystack)) {
    return 'Food, Beverages & Tobacco > Food Items > Bakery > Cookies';
  }
  if (
    /\b(brownie|cake|cupcake|pastry|cheesecake|tiramisu|plum|yule|hamper|dessert|tart|muffin|donut|jar)\b/.test(
      haystack
    )
  ) {
    return 'Food, Beverages & Tobacco > Food Items > Bakery > Cakes & Dessert Bars';
  }
  if (/\b(chocolate|truffle|fudge|praline)\b/.test(haystack)) {
    return 'Food, Beverages & Tobacco > Food Items > Candy & Chocolate';
  }
  if (/\b(snack|samosa|chaat|savory|savoury|box|platter|sandwich|puff|chikki|chicky)\b/.test(haystack)) {
    return 'Food, Beverages & Tobacco > Food Items > Snack Foods';
  }
  if (/\b(baker|bakery|bread|sourdough|bun)\b/.test(haystack)) {
    return 'Food, Beverages & Tobacco > Food Items > Bakery';
  }
  return 'Food, Beverages & Tobacco > Food Items';
}

async function fetchActiveVendorsForFeed(): Promise<SupabaseVendorFeedRow[]> {
  const supaUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !supaKey) {
    console.warn('[GoogleProductsFeed] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    return [];
  }

  try {
    const rows: SupabaseVendorFeedRow[] = [];
    const pageSize = 200;
    for (let offset = 0; offset < 2000; offset += pageSize) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url = `${supaUrl}/rest/v1/vendors?select=${VENDOR_FEED_SELECT_COLUMNS}&status=eq.active&order=updated_at.desc&limit=${pageSize}&offset=${offset}`;
      const resp = await fetch(url, {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        console.error(
          `[GoogleProductsFeed] Supabase query failed (${resp.status}) at offset ${offset}:`,
          errBody.slice(0, 300)
        );
        break;
      }
      const batch = (await resp.json()) as SupabaseVendorFeedRow[];
      if (!Array.isArray(batch) || batch.length === 0) break;
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return rows;
  } catch (err) {
    console.error('[GoogleProductsFeed] Failed to fetch active vendors:', err);
    return [];
  }
}

function normalizeFeedOrigin(origin: string): string {
  const cleaned = (origin || DEFAULT_SITE_ORIGIN).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname.toLowerCase();
    if (host === 'findmybites.com' || host === 'www.findmybites.com') {
      return DEFAULT_SITE_ORIGIN;
    }
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
  return cleaned || DEFAULT_SITE_ORIGIN;
}

export function renderGoogleMerchantFeedFromRows(
  vendorRows: SupabaseVendorFeedRow[],
  origin = DEFAULT_SITE_ORIGIN
): GoogleMerchantFeedResult {
  const siteOrigin = normalizeFeedOrigin(origin);
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const includedVendorSlugs = new Set<string>();
  const itemBlocks: string[] = [];

  for (const row of vendorRows) {
    if (row.is_demo === true) continue;
    if (row.status === 'paused' || row.status === 'pending_review') continue;

    const vendorSlug = sanitizeSlugSegment(row.slug || '');
    if (!vendorSlug || DEMO_VENDOR_SLUGS.has(vendorSlug)) continue;
    const bio = sanitizeSlugSegment(row.bio_handle || '');
    if (bio && DEMO_VENDOR_SLUGS.has(bio)) continue;

    const rawProducts = Array.isArray(row.products) ? row.products : [];
    if (rawProducts.length === 0) continue;

    const vendorName = cleanMerchantText(String(row.name || vendorSlug), 70) || 'FindMyBites';
    const vendorCategory = cleanMerchantText(String(row.category || 'Local Bakery & Food'), 100);
    const marketplace = row.marketplace === 'party' ? 'party' : 'food';
    const city = cleanMerchantText(
      normalizeLocationDisplay(String(row.city || '')) || 'Hyderabad',
      60
    );
    const area = cleanMerchantText(normalizeLocationDisplay(String(row.area || '')) || '', 60);
    const placeLabel =
      area && area.toLowerCase() !== city.toLowerCase() ? `${area}, ${city}` : city;

    if (
      isJunkOrTestVendor({
        slug: vendorSlug,
        name: vendorName,
        category: vendorCategory,
        products: rawProducts as Array<{ name?: string; image?: string }>,
      })
    ) {
      continue;
    }

    const publicProducts = filterPublicVendorProducts(
      rawProducts.filter((rawProd): rawProd is Record<string, unknown> =>
        Boolean(rawProd && typeof rawProd === 'object')
      ) as Array<{
        id?: string;
        name?: string;
        description?: string;
        priceUsd?: number;
        priceUnconfirmed?: boolean;
        priceConfirmed?: boolean;
        serves?: string;
      }>
    ) as unknown as RawFeedProduct[];

    const extraCategoryNames = extractExtraCategoryNames(row.custom_links);
    if (
      isExcludedMerchantVendor({
        marketplace,
        vendorName,
        vendorSlug,
        bioHandle: bio,
        vendorCategory,
        extraCategories: extraCategoryNames,
      })
    ) {
      continue;
    }

    const shopVisibility = extractShopVisibility(row.custom_links);
    const vendorForShop = {
      id: row.id || vendorSlug,
      slug: vendorSlug,
      name: vendorName,
      status: 'active',
      isDemo: false,
      category: vendorCategory,
      extraCategories: extraCategoryNames,
      marketplace,
      shopVisibility,
    };

    if (isCateringOrLiveCounterVendor(vendorForShop)) {
      continue;
    }

    for (const product of publicProducts) {
      if (product.inStock === false) continue;
      if (isExcludedMerchantProduct(product)) continue;

      const eligibility = getProductShopEligibility(vendorForShop, product);
      if (!eligibility.shownInShop) continue;
      if (eligibility.isPerGuest) continue;

      const priceInr = Math.round(eligibility.effectivePriceUsd * INR_PER_USD);
      if (!Number.isFinite(priceInr) || priceInr <= 0) continue;

      // Require the product's own real public HTTPS photo (never fall back to a generic vendor cover photo)
      const imageLink = resolvePublicImageUrl(product.image, siteOrigin);
      if (!imageLink) continue;

      const productSlug = buildShopProductSlug(product, publicProducts);
      if (!productSlug) continue;
      const productUrl = `${siteOrigin}/shop/p/${encodeURIComponent(vendorSlug)}/${encodeURIComponent(productSlug)}`;
      if (seenUrls.has(productUrl)) continue;
      seenUrls.add(productUrl);
      const offerId = buildMerchantOfferId(vendorSlug, productSlug, seenIds);

      const rawName = cleanMerchantText(String(product.name || ''), 120);
      if (!rawName) continue;
      const servesClean = cleanMerchantText(String(product.serves || ''), 30);
      const title = cleanMerchantText(
        servesClean && !rawName.toLowerCase().includes(servesClean.toLowerCase())
          ? `${rawName} (${servesClean})`
          : rawName,
        150
      );

      const dietParts: string[] = [];
      if (product.foodType === 'veg') dietParts.push('Veg');
      else if (product.foodType === 'non-veg') dietParts.push('Non-Veg');
      if (Array.isArray(product.dietaryTags)) {
        for (const tag of product.dietaryTags) {
          const cleanTag = cleanMerchantText(String(tag || ''), 30);
          if (cleanTag && !dietParts.includes(cleanTag)) dietParts.push(cleanTag);
        }
      }

      const rawDesc = cleanMerchantText(String(product.description || ''), 4500);
      const fallbackDesc = `${rawName} by ${vendorName} in ${placeLabel}.${
        dietParts.length ? ` Dietary: ${dietParts.join(', ')}.` : ''
      } Order directly via FindMyBites.`;
      const description = cleanMerchantText(
        rawDesc.length >= 20 ? `${rawDesc} Sold by ${vendorName} (${placeLabel}).` : fallbackDesc,
        5000
      );

      const googleCategory = mapGoogleProductCategory(vendorCategory, rawName);
      const productType = cleanMerchantText(
        `FindMyBites > Food & Bakery > ${vendorCategory}`,
        750
      );

      const additionalImages: string[] = [];
      if (Array.isArray(product.gallery)) {
        for (const gImg of product.gallery) {
          const resolved = resolvePublicImageUrl(gImg, siteOrigin);
          if (resolved && resolved !== imageLink && !additionalImages.includes(resolved)) {
            additionalImages.push(resolved);
            if (additionalImages.length >= 10) break;
          }
        }
      }

      const lines = [
        '    <item>',
        `      <g:id>${escapeXml(offerId)}</g:id>`,
        `      <g:title>${escapeXml(title)}</g:title>`,
        `      <g:description>${escapeXml(description)}</g:description>`,
        `      <g:link>${escapeXml(productUrl)}</g:link>`,
        `      <g:image_link>${escapeXml(imageLink)}</g:image_link>`,
        ...additionalImages.map(
          (extraUrl) =>
            `      <g:additional_image_link>${escapeXml(extraUrl)}</g:additional_image_link>`
        ),
        '      <g:availability>in_stock</g:availability>',
        `      <g:price>${priceInr}.00 INR</g:price>`,
        `      <g:brand>${escapeXml(vendorName)}</g:brand>`,
        '      <g:condition>new</g:condition>',
        '      <g:identifier_exists>no</g:identifier_exists>',
        `      <g:google_product_category>${escapeXml(googleCategory)}</g:google_product_category>`,
        `      <g:product_type>${escapeXml(productType)}</g:product_type>`,
        `      <g:custom_label_0>${escapeXml(city)}</g:custom_label_0>`,
        '      <g:custom_label_1>Food &amp; Bakery</g:custom_label_1>',
        ...(area && area.toLowerCase() !== city.toLowerCase()
          ? [`      <g:custom_label_2>${escapeXml(area)}</g:custom_label_2>`]
          : []),
        '    </item>',
      ];

      includedVendorSlugs.add(vendorSlug);
      itemBlocks.push(lines.join('\n'));
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    '    <title>FindMyBites Shop — Hyderabad Custom Cakes, Bakery &amp; Food Products</title>',
    `    <link>${escapeXml(`${siteOrigin}/shop`)}</link>`,
    '    <description>Live product catalog of handcrafted cakes, brownies, cookies, fudges, and bakery boxes from verified local food vendors on FindMyBites.</description>',
    ...itemBlocks,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  return {
    xml,
    itemCount: itemBlocks.length,
    vendorCount: includedVendorSlugs.size,
  };
}

export function renderGoogleMerchantFeedXmlFromRows(
  vendorRows: SupabaseVendorFeedRow[],
  origin = DEFAULT_SITE_ORIGIN
): string {
  return renderGoogleMerchantFeedFromRows(vendorRows, origin).xml;
}

export async function buildGoogleMerchantFeed(
  origin = DEFAULT_SITE_ORIGIN
): Promise<GoogleMerchantFeedResult> {
  const vendorRows = await fetchActiveVendorsForFeed();
  return renderGoogleMerchantFeedFromRows(vendorRows, origin);
}

export async function buildGoogleMerchantFeedXml(origin = DEFAULT_SITE_ORIGIN): Promise<string> {
  const result = await buildGoogleMerchantFeed(origin);
  return result.xml;
}

interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  setHeader: (key: string, value: string) => void;
  send: (body: string) => void;
}

export default async function handler(_req: VercelRequestLike, res: VercelResponseLike) {
  const result = await buildGoogleMerchantFeed(DEFAULT_SITE_ORIGIN);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('X-Feed-Item-Count', String(result.itemCount));
  res.setHeader('X-Feed-Vendor-Count', String(result.vendorCount));
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=1800');
  res.status(200).send(result.xml);
}
