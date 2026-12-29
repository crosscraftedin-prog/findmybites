// Live Dynamic Sitemap Generator (used by both Vercel /api/sitemap and Express /sitemap.xml)
// Emits ONLY indexable canonical URLs backed by live non-demo vendors with real products & photos.

import {
  buildShopProductSlug,
  isProductShownInShop,
  type ShopProductLike,
  type VendorShopVisibility,
} from '../src/utils/shopVisibility.ts';
import { isLoyaltyModuleEnabled } from './_lib/loyaltyApi.ts';
import { normalizeLocationSlug } from '../src/utils/locationNormalization.ts';
import {
  filterPublicVendorProducts,
  isActualCakeOrBakeryVendor,
  isJunkOrTestVendor,
  vendorHasConfirmedEggless,
  type VendorCatalogLike,
} from '../src/utils/vendorCatalogRules.ts';

const DEFAULT_SITE_ORIGIN = 'https://www.findmybites.com';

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

// State names that must never be emitted as locality URLs (e.g. /hyderabad/telangana/...)
const STATE_NAME_SLUGS = new Set([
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

// Duplicate category aliases that canonicalise to a primary slug and must not appear in sitemap
const DUPLICATE_CATEGORY_SLUGS = new Set([
  'birthday-cakes',
  'custom-birthday-cakes',
  'cakes-near-me',
  'christmas-plum-cakes',
  'plum-cakes',
  'brownies-near-me',
]);

function escapeXml(str: string): string {
  return str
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

interface SupabaseVendorRow {
  slug?: string;
  bio_handle?: string | null;
  city?: string | null;
  state?: string | null;
  area?: string | null;
  category?: string | null;
  specialties?: string[] | null;
  custom_links?: Array<Record<string, unknown>> | null;
  service_areas?: string[] | null;
  products?: Array<Record<string, unknown>> | null;
  image?: string | null;
  updated_at?: string | null;
}

interface ActiveCloudVendor {
  slug: string;
  citySlug?: string;
  stateSlug?: string;
  areaSlug?: string;
  categorySlug?: string;
  extraCategorySlugs: string[];
  isBaker: boolean;
  hasConfirmedEggless: boolean;
  isStorefrontIndexable: boolean;
  catalogHaystack: string;
  serviceAreaSlugs: string[];
  shownShopProductSlugs: string[];
  shownShopCategorySlugs: string[];
  lastmod?: string;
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
        .map((c) => sanitizeSlugSegment(String(c || '')))
        .filter((s) => Boolean(s) && !DUPLICATE_CATEGORY_SLUGS.has(s));
    }
  }
  return [];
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

function hasCustomPhoto(image?: string | null): boolean {
  const img = String(image || '').trim();
  if (!img) return false;
  if (img.includes('cat-bakers.png')) return false;
  if (img.includes('images.unsplash.com/photo-1578985545062')) return false;
  return true;
}

async function fetchIndexableCloudVendors(): Promise<ActiveCloudVendor[]> {
  const supaUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !supaKey) return [];

  try {
    const rows: SupabaseVendorRow[] = [];
    const pageSize = 200;
    for (let offset = 0; offset < 2000; offset += pageSize) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(
        `${supaUrl}/rest/v1/vendors?select=slug,bio_handle,city,state,area,category,specialties,custom_links,service_areas,products,image,updated_at&status=eq.active&order=updated_at.desc&limit=${pageSize}&offset=${offset}`,
        {
          headers: {
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`,
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!resp.ok) break;
      const batch = (await resp.json()) as SupabaseVendorRow[];
      if (!Array.isArray(batch) || batch.length === 0) break;
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }

    const out: ActiveCloudVendor[] = [];
    for (const row of rows) {
      const slug = sanitizeSlugSegment(row.slug || '');
      if (!slug || DEMO_VENDOR_SLUGS.has(slug)) continue;
      const bio = sanitizeSlugSegment(row.bio_handle || '');
      if (bio && DEMO_VENDOR_SLUGS.has(bio)) continue;

      // Require real catalog products for either storefront or Shop
      const rawProducts = Array.isArray(row.products) ? row.products : [];
      if (rawProducts.length === 0) continue;
      if (
        isJunkOrTestVendor({
          slug,
          name: slug,
          category: row.category || '',
          products: rawProducts as Array<{ name?: string; image?: string }>,
        })
      ) {
        continue;
      }
      const products = filterPublicVendorProducts(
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
      ) as unknown as Array<Record<string, unknown>>;

      const isStorefrontIndexable = hasCustomPhoto(row.image);
      const extraCategoryNames = extractExtraCategoryNames(row.custom_links);
      const shopVisibility = extractShopVisibility(row.custom_links);
      const vendorForShop = {
        slug,
        status: 'active',
        isDemo: false,
        category: row.category || '',
        extraCategories: extraCategoryNames,
        shopVisibility,
      };
      const validProducts: ShopProductLike[] = products as unknown as ShopProductLike[];
      const shownShopProductSlugs: string[] = [];
      for (const p of validProducts) {
        if (isProductShownInShop(vendorForShop, p)) {
          shownShopProductSlugs.push(buildShopProductSlug(p, validProducts));
        }
      }
      if (!isStorefrontIndexable && shownShopProductSlugs.length === 0) continue;

      const citySlug = normalizeLocationSlug(row.city || '');
      const stateSlug = normalizeLocationSlug(row.state || '');
      const areaSlug = normalizeLocationSlug(row.area || '');
      const categorySlug = sanitizeSlugSegment(row.category || '');
      const extraCategorySlugs = extractExtraCategories(row.custom_links);

      const catalogLike: VendorCatalogLike = {
        slug,
        name: slug,
        marketplace: 'food',
        category: row.category || '',
        extraCategories: extraCategoryNames,
        specialties: Array.isArray(row.specialties)
          ? row.specialties.map((s) => String(s || ''))
          : [],
        products: products
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .map((p) => ({
            name: typeof p.name === 'string' ? p.name : '',
            description: typeof p.description === 'string' ? p.description : '',
            dietaryTags: Array.isArray(p.dietaryTags)
              ? p.dietaryTags.map((t) => String(t || ''))
              : undefined,
            foodType: typeof p.foodType === 'string' ? p.foodType : undefined,
          })),
      };
      const isBaker = isActualCakeOrBakeryVendor(catalogLike);
      const hasConfirmedEggless = vendorHasConfirmedEggless(catalogLike);

      const specialtiesText = Array.isArray(row.specialties)
        ? row.specialties.map((s) => String(s || '')).join(' ')
        : '';
      const productText = products
        .map((p) => `${String(p?.name || '')} ${String(p?.description || '')}`)
        .join(' ');
      const catalogHaystack = `${specialtiesText} ${productText}`.toLowerCase();

      const serviceAreaSlugs = Array.isArray(row.service_areas)
        ? row.service_areas
            .map((s) => normalizeLocationSlug(String(s || '')))
            .filter(
              (s) =>
                Boolean(s) &&
                s !== citySlug &&
                s !== stateSlug &&
                !STATE_NAME_SLUGS.has(s)
            )
        : [];

      const shownShopCategorySlugs: string[] = [];
      if (shownShopProductSlugs.length > 0 && categorySlug) {
        shownShopCategorySlugs.push(categorySlug);
      }

      const lastmod = typeof row.updated_at === 'string' ? row.updated_at.slice(0, 10) : undefined;
      out.push({
        slug,
        citySlug: citySlug || undefined,
        stateSlug: stateSlug || undefined,
        areaSlug:
          areaSlug &&
          areaSlug !== citySlug &&
          areaSlug !== stateSlug &&
          !STATE_NAME_SLUGS.has(areaSlug)
            ? areaSlug
            : undefined,
        categorySlug:
          categorySlug && !DUPLICATE_CATEGORY_SLUGS.has(categorySlug)
            ? categorySlug === 'home-bakers-and-cloud-kitchens' && !isBaker
              ? 'home-food-and-cloud-kitchens'
              : categorySlug
            : undefined,
        extraCategorySlugs,
        isBaker,
        hasConfirmedEggless,
        isStorefrontIndexable,
        catalogHaystack,
        serviceAreaSlugs,
        shownShopProductSlugs,
        shownShopCategorySlugs,
        lastmod,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function getCanonicalCategorySlugsForVendor(v: ActiveCloudVendor): string[] {
  const slugs = new Set<string>();
  if (v.categorySlug) slugs.add(v.categorySlug);
  for (const extra of v.extraCategorySlugs) slugs.add(extra);

  if (v.isBaker) {
    slugs.add('new-year-cakes');
    slugs.add('home-bakers');
    slugs.add('custom-cakes');
    if (v.hasConfirmedEggless) {
      slugs.add('eggless-cakes');
    }
    if (/\bbento\b/.test(v.catalogHaystack)) {
      slugs.add('bento-cakes');
    }
    if (/\bbrownie/.test(v.catalogHaystack)) {
      slugs.add('brownies');
    }
    if (/\bchristmas\b|\bplum\b/.test(v.catalogHaystack)) {
      slugs.add('christmas-cakes');
    }
  }

  return Array.from(slugs).filter((s) => !DUPLICATE_CATEGORY_SLUGS.has(s));
}

export async function buildDynamicSitemapXml(origin = DEFAULT_SITE_ORIGIN): Promise<string> {
  const siteOrigin = origin.replace(/\/$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const cloudVendors = await fetchIndexableCloudVendors();

  const seen = new Set<string>();
  const entries: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [];

  const pushUrl = (loc: string, priority: string, changefreq: string, lastmod = today) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc, lastmod, changefreq, priority });
  };

  // 1. Core crawler-readable landing pages
  pushUrl(`${siteOrigin}/`, '1.0', 'daily');
  if (isLoyaltyModuleEnabled()) {
    pushUrl(`${siteOrigin}/discover`, '0.9', 'daily');
    pushUrl(`${siteOrigin}/how-it-works`, '0.85', 'weekly');
  }
  pushUrl(`${siteOrigin}/box-and-bite`, '0.9', 'weekly');
  pushUrl(`${siteOrigin}/for-bakers`, '0.85', 'weekly');
  pushUrl(`${siteOrigin}/about`, '0.7', 'monthly');
  pushUrl(`${siteOrigin}/contact`, '0.6', 'monthly');

  // 2. Active categories backed by >= 1 indexable non-demo vendor.
  // Only include global /category/<slug> when vendors span more than Hyderabad;
  // when 100% of matching vendors are in Hyderabad, /hyderabad/<slug> is canonical.
  const storefrontVendors = cloudVendors.filter((v) => v.isStorefrontIndexable);
  const categoryCities = new Map<string, Set<string>>();
  for (const v of storefrontVendors) {
    for (const catSlug of getCanonicalCategorySlugsForVendor(v)) {
      let cities = categoryCities.get(catSlug);
      if (!cities) {
        cities = new Set<string>();
        categoryCities.set(catSlug, cities);
      }
      if (v.citySlug) cities.add(v.citySlug);
    }
  }
  for (const [cat, cities] of categoryCities.entries()) {
    const allInHyderabad =
      cities.size > 0 && Array.from(cities).every((c) => c === 'hyderabad' || c === 'secunderabad');
    if (!allInHyderabad) {
      pushUrl(`${siteOrigin}/category/${encodeURIComponent(cat)}`, '0.82', 'weekly');
    }
  }

  // 2B. Shop landing, populated Shop category pages, and Shop-eligible product URLs ONLY
  const activeShopCategories = new Set<string>();
  let totalShownShopItems = 0;
  for (const v of cloudVendors) {
    totalShownShopItems += v.shownShopProductSlugs.length;
    for (const sc of v.shownShopCategorySlugs) activeShopCategories.add(sc);
  }
  if (totalShownShopItems > 0) {
    pushUrl(`${siteOrigin}/shop`, '0.92', 'daily');
    for (const catSlug of activeShopCategories) {
      pushUrl(`${siteOrigin}/shop/category/${encodeURIComponent(catSlug)}`, '0.84', 'daily');
    }
    for (const v of cloudVendors) {
      const lm = v.lastmod || today;
      for (const productSlug of v.shownShopProductSlugs) {
        pushUrl(
          `${siteOrigin}/shop/p/${encodeURIComponent(v.slug)}/${encodeURIComponent(productSlug)}`,
          '0.8',
          'weekly',
          lm
        );
      }
    }
  }

  // 3. Indexable vendor storefronts + real City, City×Category & City×Locality×Category pages
  for (const v of storefrontVendors) {
    const lm = v.lastmod || today;
    // Canonical storefront URL only (/v/:slug — omit duplicate /fmb/:bioHandle URLs)
    pushUrl(`${siteOrigin}/v/${encodeURIComponent(v.slug)}`, '0.95', 'daily', lm);

    const matchingCategorySlugs = getCanonicalCategorySlugsForVendor(v);

    if (v.citySlug) {
      pushUrl(`${siteOrigin}/city/${encodeURIComponent(v.citySlug)}`, '0.85', 'daily', lm);
      for (const catSlug of matchingCategorySlugs) {
        pushUrl(
          `${siteOrigin}/${encodeURIComponent(v.citySlug)}/${encodeURIComponent(catSlug)}`,
          '0.82',
          'weekly',
          lm
        );
      }

      const vendorLocalities = new Set<string>(
        [v.areaSlug, ...v.serviceAreaSlugs].filter(
          (loc): loc is string =>
            typeof loc === 'string' &&
            loc.length > 0 &&
            loc !== v.citySlug &&
            loc !== v.stateSlug &&
            !STATE_NAME_SLUGS.has(loc)
        )
      );

      for (const loc of vendorLocalities) {
        for (const catSlug of matchingCategorySlugs) {
          pushUrl(
            `${siteOrigin}/${encodeURIComponent(v.citySlug)}/${encodeURIComponent(loc)}/${encodeURIComponent(catSlug)}`,
            '0.78',
            'weekly',
            lm
          );
        }
      }
    }
  }

  const xmlBody = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${escapeXml(e.lastmod)}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlBody}\n</urlset>\n`;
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
  const xml = await buildDynamicSitemapXml(DEFAULT_SITE_ORIGIN);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
  res.status(200).send(xml);
}
