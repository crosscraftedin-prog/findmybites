// Live Dynamic Sitemap Generator (used by both Vercel /api/sitemap and Express /sitemap.xml)
// Automatically discovers active vendors, cities, localities, and categories from Supabase
// and combines them with Programmatic City × Locality × Category SEO landing pages.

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
  area?: string | null;
  category?: string | null;
  specialties?: string[] | null;
  custom_links?: Array<Record<string, unknown>> | null;
  service_areas?: string[] | null;
  updated_at?: string | null;
}

interface ActiveCloudVendor {
  slug: string;
  citySlug?: string;
  areaSlug?: string;
  categorySlug?: string;
  extraCategorySlugs: string[];
  tagHaystack: string;
  serviceAreaSlugs: string[];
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
        .filter(Boolean);
    }
  }
  return [];
}

async function fetchActiveCloudVendors(): Promise<ActiveCloudVendor[]> {
  const supaUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !supaKey) return [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `${supaUrl}/rest/v1/vendors?select=slug,bio_handle,city,area,category,specialties,custom_links,service_areas,updated_at&status=eq.active&order=updated_at.desc&limit=500`,
      {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!resp.ok) return [];
    const rows = (await resp.json()) as SupabaseVendorRow[];
    const out: ActiveCloudVendor[] = [];
    for (const row of rows) {
      const slug = sanitizeSlugSegment(row.slug || '');
      if (!slug || DEMO_VENDOR_SLUGS.has(slug)) continue;
      const bio = sanitizeSlugSegment(row.bio_handle || '');
      if (bio && DEMO_VENDOR_SLUGS.has(bio)) continue;
      const citySlug = sanitizeSlugSegment(row.city || '');
      const areaSlug = sanitizeSlugSegment(row.area || '');
      const categorySlug = sanitizeSlugSegment(row.category || '');
      const extraCategorySlugs = extractExtraCategories(row.custom_links);
      const specialtiesText = Array.isArray(row.specialties)
        ? row.specialties.map((s) => String(s || '')).join(' ')
        : '';
      const tagHaystack = [row.category || '', specialtiesText, ...extraCategorySlugs]
        .join(' ')
        .toLowerCase();
      const serviceAreaSlugs = Array.isArray(row.service_areas)
        ? row.service_areas.map((s) => sanitizeSlugSegment(String(s || ''))).filter(Boolean)
        : [];
      const lastmod = typeof row.updated_at === 'string' ? row.updated_at.slice(0, 10) : undefined;
      out.push({
        slug,
        citySlug: citySlug || undefined,
        areaSlug: areaSlug || undefined,
        categorySlug: categorySlug || undefined,
        extraCategorySlugs,
        tagHaystack,
        serviceAreaSlugs,
        lastmod,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function buildDynamicSitemapXml(origin = DEFAULT_SITE_ORIGIN): Promise<string> {
  const siteOrigin = origin.replace(/\/$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const cloudVendors = await fetchActiveCloudVendors();

  const seen = new Set<string>();
  const entries: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [];

  const pushUrl = (loc: string, priority: string, changefreq: string, lastmod = today) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc, lastmod, changefreq, priority });
  };

  // 1. Homepage & Corporate Gifting
  pushUrl(`${siteOrigin}/`, '1.0', 'daily');
  pushUrl(`${siteOrigin}/box-and-bite`, '0.9', 'weekly');

  // 2. Live Cloud Supabase Vendors + ONLY Cities, Localities & Categories with >= 1 active non-demo vendor
  const activeCategories = new Set<string>();
  for (const v of cloudVendors) {
    if (v.categorySlug) activeCategories.add(v.categorySlug);
    for (const extra of v.extraCategorySlugs) activeCategories.add(extra);
  }
  for (const cat of activeCategories) {
    pushUrl(`${siteOrigin}/category/${encodeURIComponent(cat)}`, '0.85', 'weekly');
  }

  for (const v of cloudVendors) {
    const lm = v.lastmod || today;
    // Canonical storefront URL only (/v/:slug — omit duplicate /fmb/:bioHandle URLs)
    pushUrl(`${siteOrigin}/v/${encodeURIComponent(v.slug)}`, '0.95', 'daily', lm);

    // Derive ONLY locality-category slugs that genuinely match this vendor's category/tags
    const matchingCategorySlugs = new Set<string>();
    if (v.categorySlug) matchingCategorySlugs.add(v.categorySlug);
    for (const extra of v.extraCategorySlugs) matchingCategorySlugs.add(extra);
    if (/\bhome\s*baker|\bbaker(s|y)?\b/.test(v.tagHaystack)) {
      matchingCategorySlugs.add('home-bakers');
    }
    if (/\bcustom\s*cake|\bcake(s)?\b/.test(v.tagHaystack)) {
      matchingCategorySlugs.add('custom-cakes');
    }
    if (/\beggless\b/.test(v.tagHaystack)) {
      matchingCategorySlugs.add('eggless-cakes');
    }
    if (/\bbirthday\b/.test(v.tagHaystack) && /\bcake|baker/.test(v.tagHaystack)) {
      matchingCategorySlugs.add('birthday-cakes');
    }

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
          (loc): loc is string => Boolean(loc) && loc !== v.citySlug
        )
      );
      for (const loc of vendorLocalities) {
        for (const catSlug of matchingCategorySlugs) {
          pushUrl(
            `${siteOrigin}/${encodeURIComponent(v.citySlug)}/${encodeURIComponent(loc)}/${encodeURIComponent(catSlug)}`,
            '0.8',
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
