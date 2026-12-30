import { useEffect } from 'react';
import {
  COUNTRY_DEFAULT_CURRENCY,
  DEFAULT_SITE_SETTINGS,
  LaunchCountry,
  SiteSettings,
  Vendor,
  getCommissionPolicyText,
  getVendorAllCategories,
  isVendorLeadModeActive,
  usdToLocal,
  vendorCoversState,
} from '../data/vendors';
import {
  ResolvedSeoDirectoryRoute,
  buildShortSeoTitle,
  humanizeSeoSegment,
  slugifySeoSegment,
  trimSeoTextAtWordBoundary,
} from '../utils/seoDirectory';
import {
  buildVendorPageTitle,
  hasDanglingTitleEnding,
  normalizeLocationDisplay,
} from '../utils/locationNormalization';
import {
  areAllVendorsInHyderabad,
  getEffectiveVendorDescription,
} from '../utils/vendorCatalogRules';
import {
  buildShopProductSlug,
  findShopProductBySlug,
  getProductShopEligibility,
} from '../utils/shopVisibility';
import {
  DEFAULT_BUSINESS_NAME,
  DEFAULT_SUPPORT_EMAIL,
  DEFAULT_SUPPORT_PHONE,
  buildHomepageFaqs,
  buildOrganizationAlternateNames,
  buildOrganizationSameAs,
  normalizePhoneForSchema,
} from '../utils/discoverySettings';
import {
  FOR_BAKERS_FAQS,
  FOR_BAKERS_SEO_DESCRIPTION,
  FOR_BAKERS_SEO_TITLE,
} from '../data/forBakersContent';

export type ActiveStandaloneSeoView =
  | 'home'
  | 'shop'
  | 'for-bakers'
  | 'box-and-bite'
  | 'about'
  | 'contact'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'shipping'
  | 'coming-soon'
  | 'stamp-join'
  | 'stamp-card'
  | 'not-found';

interface SeoMetaOptions {
  activeVendor: Vendor | null;
  seoDirectoryRoute?: ResolvedSeoDirectoryRoute | null;
  activeView?: ActiveStandaloneSeoView;
  matchingVendors?: Vendor[];
  siteSettings?: SiteSettings;
  selectedCategory: string;
  selectedCountry: LaunchCountry;
  selectedState: string;
  ecosystem: 'FINDMYBITES' | 'PIMPMYPARTY';
  shopCategorySlug?: string | null;
  shopProductTarget?: { vendorSlug: string; productSlug: string } | null;
  allVendors?: Vendor[];
}

const DEFAULT_HYDERABAD_TITLE =
  'FindMyBites Hyderabad | Custom Cakes, New Year Cakes, Catering & Decor';
const DEFAULT_HYDERABAD_DESCRIPTION =
  'Order custom cakes, New Year cakes, party catering and decor from local home bakers and vendors in Hyderabad & Secunderabad.';
const DEFAULT_HYDERABAD_KEYWORDS =
  'new year cakes hyderabad, custom cakes hyderabad, home bakers hyderabad, party catering hyderabad, party decor hyderabad, christmas cakes hyderabad, FindMyBites';

const STALE_MULTI_COUNTRY_RE = /\b(dubai|sri\s*lanka|pakistan|bangladesh|nepal)\b/i;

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

const COUNTRY_ISO_CODE: Record<string, string> = {
  India: 'IN',
  'Dubai / UAE': 'AE',
  'Sri Lanka': 'LK',
  Pakistan: 'PK',
  Bangladesh: 'BD',
  Nepal: 'NP',
};

function formatPriceRangeForCountry(priceTier: string, country: string): string {
  const count = Math.max(1, Math.min(4, (priceTier || '$$').length));
  if (country === 'India') return '₹'.repeat(count);
  if (country === 'Bangladesh') return '৳'.repeat(count);
  return '$'.repeat(count);
}

function buildServesCuisine(vendor: Vendor): string[] {
  const items = new Set<string>();
  const catLower = vendor.category.toLowerCase();
  if (catLower.includes('baker') || catLower.includes('cake')) {
    items.add('Bakery');
    items.add('Custom Cakes');
    items.add('Desserts');
  } else if (catLower.includes('catering') || catLower.includes('counter')) {
    items.add('Indian Catering');
    items.add('Live Food Counters');
    items.add('Party Food');
  } else if (catLower.includes('bar') || catLower.includes('mocktail')) {
    items.add('Mocktails & Beverages');
  } else {
    items.add(vendor.category);
  }
  for (const spec of vendor.specialties.slice(0, 4)) {
    if (spec.trim()) items.add(spec.trim());
  }
  return Array.from(items);
}

function isVendorIndexable(vendor: Vendor): boolean {
  if (vendor.isDemo) return false;
  if (!vendor.products || vendor.products.length === 0) return false;
  const img = (vendor.image || '').trim();
  if (!img || img.includes('cat-bakers.png') || img.includes('images.unsplash.com/photo-1578985545062')) {
    return false;
  }
  return true;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMeta(attr: 'name' | 'property', key: string) {
  const el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (el && el.getAttribute('data-static-verification') !== 'true') {
    el.remove();
  }
}

function upsertOptionalMeta(attr: 'name' | 'property', key: string, content?: string) {
  const trimmed = (content || '').trim();
  if (trimmed) {
    upsertMeta(attr, key, trimmed);
  } else {
    removeMeta(attr, key);
  }
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(id: string, payload: Record<string, unknown> | null) {
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (!payload) {
    existing?.remove();
    return;
  }
  const script = existing ?? document.createElement('script');
  script.id = id;
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(payload);
  if (!existing) {
    document.head.appendChild(script);
  }
}

function resolveHomepageTitleAndDescription(siteSettings: SiteSettings): {
  title: string;
  description: string;
  keywords: string;
} {
  const rawTitle = (siteSettings.siteTitle || '').trim();
  const rawDesc = (siteSettings.siteDescription || '').trim();
  const rawKw = (siteSettings.siteKeywords || '').trim();

  const titleHasStaleSeasonal = /\bchristmas\b/i.test(rawTitle);
  const descHasStaleSeasonal = /\bchristmas\b/i.test(rawDesc);

  const titleIsValidHyderabad =
    Boolean(rawTitle) &&
    !STALE_MULTI_COUNTRY_RE.test(rawTitle) &&
    !titleHasStaleSeasonal &&
    /new\s*year/i.test(rawTitle) &&
    /hyderabad/i.test(rawTitle);
  const descIsValidHyderabad =
    Boolean(rawDesc) &&
    !STALE_MULTI_COUNTRY_RE.test(rawDesc) &&
    !descHasStaleSeasonal &&
    /new\s*year/i.test(rawDesc) &&
    /secunderabad/i.test(rawDesc) &&
    /hyderabad/i.test(rawDesc);

  const policyText = getCommissionPolicyText(siteSettings);
  const descHasLegacyZeroComm =
    /0%\s*commission\s*,?\s*always|zero\s*commission\s*,?\s*always/i.test(rawDesc);

  return {
    title: titleIsValidHyderabad
      ? trimSeoTextAtWordBoundary(rawTitle, 72)
      : DEFAULT_HYDERABAD_TITLE,
    description:
      descIsValidHyderabad && !descHasLegacyZeroComm && rawDesc.includes(policyText)
        ? rawDesc
        : `${DEFAULT_HYDERABAD_DESCRIPTION} ${policyText}`,
    keywords:
      rawKw && !STALE_MULTI_COUNTRY_RE.test(rawKw) ? rawKw : DEFAULT_HYDERABAD_KEYWORDS,
  };
}

export function useSeoMeta({
  activeVendor,
  seoDirectoryRoute = null,
  activeView = 'home',
  matchingVendors = [],
  siteSettings = DEFAULT_SITE_SETTINGS,
  selectedCategory,
  selectedCountry,
  selectedState,
  ecosystem,
  shopCategorySlug = null,
  shopProductTarget = null,
  allVendors = [],
}: SeoMetaOptions) {
  useEffect(() => {
    const rawHost = window.location.hostname.toLowerCase();
    const origin =
      rawHost === 'findmybites.com' || rawHost === 'www.findmybites.com'
        ? 'https://www.findmybites.com'
        : window.location.origin;
    const homeDefaults = resolveHomepageTitleAndDescription(siteSettings);

    let title = homeDefaults.title;
    let description = homeDefaults.description;
    let keywords = homeDefaults.keywords;
    let canonical = `${origin}/`;
    let robotsContent = 'index, follow, max-image-preview:large, max-snippet:-1';

    if (activeVendor) {
      const isPartyVendor = activeVendor.marketplace === 'party';
      const isBakerVendor =
        !isPartyVendor &&
        (activeVendor.category.toLowerCase().includes('baker') ||
          activeVendor.category.toLowerCase().includes('cake') ||
          activeVendor.category.toLowerCase().includes('dessert'));
      const areaDisplay = normalizeLocationDisplay(activeVendor.area || '');
      const cityDisplay = normalizeLocationDisplay(activeVendor.city || 'Hyderabad') || 'Hyderabad';
      const activeLocForSeo =
        selectedState &&
        selectedState !== 'All' &&
        selectedState !== activeVendor.state &&
        vendorCoversState(activeVendor, selectedState)
          ? selectedState
          : areaDisplay && slugifySeoSegment(areaDisplay) !== slugifySeoSegment(cityDisplay)
            ? `${areaDisplay}, ${cityDisplay}`
            : cityDisplay;
      const activeCityOrState =
        selectedState &&
        selectedState !== 'All' &&
        selectedState !== activeVendor.state &&
        vendorCoversState(activeVendor, selectedState)
          ? selectedState
          : cityDisplay;

      const brandLabel = isPartyVendor ? 'PimpMyParty' : 'FindMyBites';
      const cleanedSavedTitle = activeVendor.seoTitle
        ? activeVendor.seoTitle
            .replace(/sesunderabad/gi, 'Secunderabad')
            .replace(/\bhafeezpet\b/g, 'Hafeezpet')
            .trim()
        : '';
      title =
        cleanedSavedTitle && !hasDanglingTitleEnding(cleanedSavedTitle)
          ? buildShortSeoTitle(
              cleanedSavedTitle.replace(/\s*\|\s*(FindMyBites|PimpMyParty)\s*$/i, ''),
              brandLabel
            )
          : buildVendorPageTitle({
              name: activeVendor.name,
              category: activeVendor.category,
              area: areaDisplay,
              city: cityDisplay,
              brand: brandLabel,
            });
      description = trimSeoTextAtWordBoundary(
        activeVendor.seoDescription?.trim() ||
          `${activeVendor.tagline || activeVendor.category} ${isPartyVendor ? 'View packages & book' : 'View menu & order from'} ${activeVendor.name} in ${activeLocForSeo} on FindMyBites.`,
        155
      );
      const allCatKeywords = getVendorAllCategories(activeVendor)
        .map((c) => `${c} in ${activeCityOrState}`)
        .join(', ');
      keywords =
        activeVendor.seoKeywords?.trim() ||
        (isPartyVendor
          ? `${activeVendor.name}, ${allCatKeywords}, ${activeLocForSeo} ${activeVendor.category.toLowerCase()}, event vendors in ${activeCityOrState}`
          : isBakerVendor
            ? `${activeVendor.name}, ${allCatKeywords}, ${activeLocForSeo} ${activeVendor.category.toLowerCase()}, home bakers in ${activeCityOrState}`
            : `${activeVendor.name}, ${allCatKeywords}, ${activeLocForSeo} ${activeVendor.category.toLowerCase()}, party catering in ${activeCityOrState}`);
      canonical = `${origin}/v/${activeVendor.slug}`;
      if (activeVendor.isDemo) {
        robotsContent = 'noindex, nofollow';
      } else if (!isVendorIndexable(activeVendor)) {
        robotsContent = 'noindex, follow';
      }
    } else if (activeView === 'shop') {
      if (shopProductTarget) {
        let targetVendor = allVendors.find(
          (v) => v.slug.toLowerCase() === shopProductTarget.vendorSlug.toLowerCase()
        );
        let ssrCanonicalProductSlug: string | null = null;
        if (!targetVendor && typeof document !== 'undefined') {
          try {
            const el = document.getElementById('__fmb_ssr_product__');
            if (el?.textContent) {
              const parsed = JSON.parse(el.textContent) as {
                vendorSlug?: string;
                productSlug?: string;
                vendor?: Vendor;
              };
              if (
                parsed?.vendor &&
                parsed.vendorSlug?.toLowerCase() === shopProductTarget.vendorSlug.toLowerCase() &&
                parsed.productSlug?.toLowerCase() === shopProductTarget.productSlug.toLowerCase()
              ) {
                targetVendor = parsed.vendor;
                ssrCanonicalProductSlug = parsed.productSlug || null;
              }
            }
          } catch {
            // ignore
          }
        }
        const targetProd = targetVendor
          ? findShopProductBySlug(targetVendor.products || [], shopProductTarget.productSlug)
          : undefined;
        const elig =
          targetVendor && targetProd ? getProductShopEligibility(targetVendor, targetProd) : null;
        const isOutOfStockOnly = Boolean(
          targetProd &&
            targetProd.inStock === false &&
            elig &&
            elig.reasons.length === 1 &&
            elig.reasons[0] === 'Sold out'
        );
        if (targetVendor && targetProd && (elig?.shownInShop || isOutOfStockOnly)) {
          const resolvedSlug =
            ssrCanonicalProductSlug || buildShopProductSlug(targetProd, targetVendor.products);
          title = buildShortSeoTitle(`${targetProd.name} by ${targetVendor.name}`, 'FindMyBites');
          description = trimSeoTextAtWordBoundary(
            targetProd.description ||
              `${targetProd.name} from ${targetVendor.name} in ${targetVendor.city} on FindMyBites Shop.`,
            155
          );
          keywords = `${targetProd.name}, ${targetVendor.name}, ${targetVendor.category}, FindMyBites Shop`;
          canonical = `${origin}/shop/p/${encodeURIComponent(targetVendor.slug)}/${encodeURIComponent(resolvedSlug)}`;
        } else {
          title = 'Shop | FindMyBites';
          description = 'Browse available cakes, bakes, and party packages on FindMyBites Shop.';
          canonical = targetVendor ? `${origin}/v/${targetVendor.slug}` : `${origin}/shop`;
          robotsContent = 'noindex, nofollow';
        }
      } else if (shopCategorySlug) {
        const catSlug = shopCategorySlug.toLowerCase();
        const catShownCount = allVendors.reduce((acc, v) => {
          const matchesCat =
            slugifySeoSegment(v.category) === catSlug ||
            (v.extraCategories || []).some((c) => slugifySeoSegment(c) === catSlug);
          if (!matchesCat) return acc;
          return (
            acc +
            v.products.filter((p) => getProductShopEligibility(v, p).shownInShop).length
          );
        }, 0);
        const catLabel = humanizeSeoSegment(catSlug);
        title = buildShortSeoTitle(`${catLabel} – Shop Hyderabad`, 'FindMyBites');
        description = trimSeoTextAtWordBoundary(
          `Browse ${catLabel.toLowerCase()} products and packages with real photos and INR prices from local vendors on FindMyBites Shop.`,
          155
        );
        keywords = `${catLabel} hyderabad, shop ${catLabel.toLowerCase()}, FindMyBites shop`;
        canonical = `${origin}/shop/category/${encodeURIComponent(catSlug)}`;
        if (catShownCount === 0) {
          robotsContent = 'noindex, follow';
        }
      } else {
        title = 'Shop Custom Cakes, Bakes & Party Packages | FindMyBites';
        description =
          'Search cakes, brownies, snack boxes, and party decor packages across local bakers and event vendors with real photos and INR prices.';
        keywords =
          'shop custom cakes hyderabad, eggless cakes hyderabad, brownies hyderabad, party packages hyderabad, FindMyBites shop';
        canonical = `${origin}/shop`;
      }
    } else if (activeView === 'for-bakers') {
      title = FOR_BAKERS_SEO_TITLE;
      description = trimSeoTextAtWordBoundary(FOR_BAKERS_SEO_DESCRIPTION, 155);
      keywords =
        'free storefront hyderabad home bakers, list bakery hyderabad, home baker website hyderabad, whatsapp cake orders hyderabad, FindMyBites for bakers';
      canonical = `${origin}/for-bakers`;
    } else if (activeView === 'box-and-bite') {
      title = 'BOX & BITE Corporate Gifting Hyderabad | FindMyBites';
      description =
        'Order curated corporate gift hampers, festive boxes and return gifts in Hyderabad from BOX & BITE by FindMyBites. Samples and bulk pricing in INR.';
      keywords =
        'corporate gifting hyderabad, return gifts hyderabad, christmas hampers hyderabad, box and bite findmybites';
      canonical = `${origin}/box-and-bite`;
    } else if (activeView === 'about') {
      title = 'About FindMyBites Hyderabad | Local Bakers & Party Vendors';
      description =
        'Learn who runs FindMyBites and PimpMyParty in Hyderabad, what the platform does for customers and independent local vendors, and how to reach us.';
      canonical = `${origin}/about`;
    } else if (activeView === 'contact') {
      title = 'Contact FindMyBites Hyderabad | Support & Inquiries';
      description =
        'Contact FindMyBites in Hyderabad for custom cake orders, curated dessert boxes, corporate gifting and vendor onboarding support.';
      canonical = `${origin}/contact`;
    } else if (activeView === 'terms') {
      title = 'Terms & Conditions | FindMyBites Hyderabad';
      description =
        'Terms and conditions governing FindMyBites storefront listings, curated gifting boxes, and vendor subscriptions in Hyderabad.';
      canonical = `${origin}/terms`;
    } else if (activeView === 'privacy') {
      title = 'Privacy Policy | FindMyBites Hyderabad';
      description =
        'Privacy policy explaining how FindMyBites collects, uses, and protects customer and vendor information.';
      canonical = `${origin}/privacy`;
    } else if (activeView === 'refund') {
      title = 'Refund & Cancellation Policy | FindMyBites Hyderabad';
      description =
        'Refund and cancellation policy for bakery orders, curated dessert boxes, corporate hampers, and vendor Business Plan subscriptions on FindMyBites.';
      canonical = `${origin}/refund-policy`;
    } else if (activeView === 'shipping') {
      title = 'Shipping & Delivery Policy | FindMyBites Hyderabad';
      description =
        'Shipping and local delivery timelines for fresh cakes, dessert boxes, and BOX & BITE corporate gifting hampers in Hyderabad.';
      canonical = `${origin}/shipping-policy`;
    } else if (activeView === 'coming-soon') {
      title = 'Coming soon | FindMyBites';
      description = 'This page is coming soon.';
      canonical = `${origin}${window.location.pathname}`;
      robotsContent = 'noindex, nofollow';
    } else if (activeView === 'stamp-join') {
      title = 'Join Stamp Card | FindMyBites';
      description = 'Join this business stamp card on FindMyBites.';
      canonical = `${origin}${window.location.pathname}`;
      robotsContent = 'noindex, nofollow';
    } else if (activeView === 'stamp-card') {
      title = 'Your Stamp Card | FindMyBites';
      description = 'Check your stamp card progress on FindMyBites.';
      canonical = `${origin}${window.location.pathname}`;
      robotsContent = 'noindex, nofollow';
    } else if (activeView === 'not-found') {
      title = 'Page Not Found | FindMyBites';
      description = 'The page you are looking for could not be found on FindMyBites.';
      canonical = `${origin}/`;
      robotsContent = 'noindex, nofollow';
    } else if (seoDirectoryRoute) {
      const allInHyderabad =
        !seoDirectoryRoute.cityEntry && areAllVendorsInHyderabad(matchingVendors);
      const catSubject =
        seoDirectoryRoute.categoryEntry?.shortLabel ||
        seoDirectoryRoute.categoryEntry?.displayLabel ||
        seoDirectoryRoute.categoryEntry?.category ||
        'Local Vendors';
      const dirBrand =
        seoDirectoryRoute.categoryEntry?.marketplace === 'party' ? 'PimpMyParty' : 'FindMyBites';
      title = allInHyderabad
        ? buildShortSeoTitle(`${catSubject} in Hyderabad`, dirBrand)
        : trimSeoTextAtWordBoundary(seoDirectoryRoute.title, 60);
      description = trimSeoTextAtWordBoundary(seoDirectoryRoute.description, 155);
      keywords = allInHyderabad
        ? `${catSubject.toLowerCase()} hyderabad, ${seoDirectoryRoute.keywords}`
        : seoDirectoryRoute.keywords;
      canonical =
        allInHyderabad && seoDirectoryRoute.categoryEntry
          ? `${origin}/hyderabad/${seoDirectoryRoute.categoryEntry.slug}`
          : `${origin}${seoDirectoryRoute.canonicalPath}`;

      const indexableMatches = matchingVendors.filter((v) => isVendorIndexable(v));
      const isStateAsLocality = Boolean(
        seoDirectoryRoute.localitySlug &&
          STATE_NAME_SLUGS.has(seoDirectoryRoute.localitySlug.toLowerCase())
      );
      if (indexableMatches.length === 0 || isStateAsLocality) {
        robotsContent = 'noindex, follow';
      }
    } else if (
      selectedCategory !== 'All' ||
      (selectedState !== 'All' && selectedState !== 'Telangana') ||
      (selectedCountry !== 'All' && selectedCountry !== 'India') ||
      ecosystem === 'PIMPMYPARTY'
    ) {
      const isPartyMode = ecosystem === 'PIMPMYPARTY';
      const subject =
        selectedCategory !== 'All'
          ? selectedCategory
          : ecosystem === 'FINDMYBITES'
            ? 'Home Bakers, Custom Cakes & Catering'
            : 'Party Decor, Catering & Event Vendors';
      const placeParts = [
        selectedState !== 'All' ? selectedState : '',
        selectedCountry !== 'All' ? selectedCountry : '',
      ].filter(Boolean);
      const place = placeParts.length > 0 ? ` in ${placeParts.join(', ')}` : ' in Hyderabad';
      title = buildShortSeoTitle(`${subject}${place}`, 'FindMyBites');
      description = trimSeoTextAtWordBoundary(
        isPartyMode
          ? `Browse ${subject.toLowerCase()}${place} on FindMyBites. View menus and packages in INR and enquire on PimpMyParty.`
          : `Browse ${subject.toLowerCase()}${place} on FindMyBites. View menus in INR and order from local bakers and kitchens.`,
        155
      );
      canonical = `${origin}/`;
    } else {
      canonical = `${origin}/`;
    }

    const DEFAULT_OG_IMAGE = 'https://www.findmybites.com/og-cover.png';
    const DEFAULT_OG_IMAGE_ALT = 'FindMyBites - custom cakes and party vendors in Hyderabad';

    const resolvePublicImage = (img?: string) => {
      const trimmed = img?.trim();
      if (!trimmed || trimmed.startsWith('data:')) return DEFAULT_OG_IMAGE;
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
      return `${origin}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
    };

    const activeShopProduct =
      activeView === 'shop' && shopProductTarget
        ? (() => {
            const v = allVendors.find(
              (item) => item.slug.toLowerCase() === shopProductTarget.vendorSlug.toLowerCase()
            );
            const p = v
              ? findShopProductBySlug(v.products || [], shopProductTarget.productSlug)
              : undefined;
            return v && p ? { vendor: v, product: p } : null;
          })()
        : null;

    const ogImage = activeShopProduct
      ? (() => {
          const prodImg = resolvePublicImage(activeShopProduct.product.image);
          return prodImg !== DEFAULT_OG_IMAGE
            ? prodImg
            : resolvePublicImage(activeShopProduct.vendor.image);
        })()
      : activeVendor
        ? resolvePublicImage(activeVendor.image)
        : DEFAULT_OG_IMAGE;

    const ogImageAlt =
      activeShopProduct && ogImage !== DEFAULT_OG_IMAGE
        ? `${activeShopProduct.product.name} by ${activeShopProduct.vendor.name} in ${humanizeSeoSegment(activeShopProduct.vendor.city || 'Hyderabad')}`
        : activeVendor && ogImage !== DEFAULT_OG_IMAGE
          ? `${activeVendor.name} – ${activeVendor.category} in ${humanizeSeoSegment(activeVendor.area || '')}, ${humanizeSeoSegment(activeVendor.city || 'Hyderabad')}`
          : DEFAULT_OG_IMAGE_ALT;

    document.title = title;
    upsertMeta('name', 'robots', robotsContent);
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'keywords', keywords);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:image', ogImage);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
    upsertMeta('property', 'og:image:alt', ogImageAlt);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', ogImage);
    upsertMeta('name', 'twitter:image:alt', ogImageAlt);
    upsertCanonical(canonical);

    // Emit webmaster verification meta tags on the home page only when filled in
    const isHomePage = !activeVendor && !seoDirectoryRoute && activeView === 'home';
    if (isHomePage) {
      upsertOptionalMeta('name', 'google-site-verification', siteSettings.googleSiteVerification);
      upsertOptionalMeta('name', 'msvalidate.01', siteSettings.bingSiteVerification);
      upsertOptionalMeta('name', 'apple-domain-verification', siteSettings.appleDomainVerification);
    } else {
      removeMeta('name', 'google-site-verification');
      removeMeta('name', 'msvalidate.01');
      removeMeta('name', 'apple-domain-verification');
    }

    // Keep base Organization & WebSite JSON-LD synced with siteSettings (omit sameAs when empty)
    const baseSchemaEl = document.getElementById('fmb-base-schema') as HTMLScriptElement | null;
    if (baseSchemaEl && baseSchemaEl.textContent) {
      try {
        const parsedBase = JSON.parse(baseSchemaEl.textContent) as {
          '@context'?: string;
          '@graph'?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(parsedBase['@graph'])) {
          const resolvedName = (siteSettings.businessName || '').trim() || DEFAULT_BUSINESS_NAME;
          const resolvedEmail = (siteSettings.contactEmail || '').trim() || DEFAULT_SUPPORT_EMAIL;
          const resolvedPhone = (siteSettings.contactPhone || '').trim() || DEFAULT_SUPPORT_PHONE;
          const schemaPhone = normalizePhoneForSchema(resolvedPhone);
          const sameAs = buildOrganizationSameAs(siteSettings);

          for (const node of parsedBase['@graph']) {
            if (node['@type'] === 'Organization') {
              node.name = resolvedName;
              node.alternateName = buildOrganizationAlternateNames(resolvedName);
              node.email = resolvedEmail;
              node.telephone = schemaPhone;
              node.contactPoint = [
                {
                  '@type': 'ContactPoint',
                  telephone: schemaPhone,
                  email: resolvedEmail,
                  contactType: 'customer support',
                  areaServed: 'IN',
                },
              ];
              if (isHomePage && sameAs.length > 0) {
                node.sameAs = sameAs;
              } else {
                delete node.sameAs;
              }
            } else if (node['@type'] === 'WebSite') {
              node.name = resolvedName;
            }
          }
          baseSchemaEl.textContent = JSON.stringify(parsedBase);
        }
      } catch {
        // leave base schema untouched if malformed
      }
    }

    // 1. Vendor Bakery / LocalBusiness + Product Offers (INR) + BreadcrumbList JSON-LD
    if (activeVendor) {
      const isParty = activeVendor.marketplace === 'party';
      const isBaker =
        !isParty &&
        (activeVendor.category.toLowerCase().includes('baker') ||
          activeVendor.category.toLowerCase().includes('cake') ||
          activeVendor.category.toLowerCase().includes('dessert'));
      const schemaType = isBaker
        ? 'Bakery'
        : !isParty && activeVendor.marketplace === 'food'
          ? 'FoodEstablishment'
          : 'LocalBusiness';
      const currencyCode = COUNTRY_DEFAULT_CURRENCY[activeVendor.country] || 'INR';
      const isoCountry = COUNTRY_ISO_CODE[activeVendor.country] || 'IN';
      const cityDisplay = humanizeSeoSegment(activeVendor.city || 'Hyderabad');
      const areaDisplay = humanizeSeoSegment(activeVendor.area || '');
      const citySlug = slugifySeoSegment(activeVendor.city);
      const areaSlug = slugifySeoSegment(activeVendor.area || '');
      const catSlug = slugifySeoSegment(activeVendor.category);

      // Emit clean Offer items with guaranteed availability & canonical Shop product URL (never emit bare Product without Offer/availability)
      const catalogItems = activeVendor.products
        .slice(0, 12)
        .map((p) => {
          const elig = getProductShopEligibility(activeVendor, p);
          const effectiveUsd = elig.effectivePriceUsd > 0 ? elig.effectivePriceUsd : p.priceUsd;
          const localPrice = usdToLocal(effectiveUsd, currencyCode);
          if (localPrice <= 0) return null;
          const offerUrl = elig.shownInShop
            ? `${origin}/shop/p/${encodeURIComponent(activeVendor.slug)}/${encodeURIComponent(buildShopProductSlug(p, activeVendor.products))}`
            : canonical;
          const itemOffered: Record<string, unknown> = {
            '@type': isParty ? 'Service' : 'Product',
            name: p.name,
            description:
              p.description ||
              `${p.name} by ${activeVendor.name} in ${areaDisplay || cityDisplay}`,
            image: resolvePublicImage(p.image),
            ...(isParty
              ? { provider: { '@type': 'LocalBusiness', name: activeVendor.name } }
              : { brand: { '@type': 'Brand', name: activeVendor.name } }),
          };
          return {
            '@type': 'Offer',
            price: localPrice,
            priceCurrency: currencyCode,
            availability:
              p.inStock === false
                ? 'https://schema.org/OutOfStock'
                : 'https://schema.org/InStock',
            url: offerUrl,
            itemOffered,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      const businessNode: Record<string, unknown> = {
        '@type': schemaType,
        '@id': `${canonical}#business`,
        name: activeVendor.name,
        description: getEffectiveVendorDescription(activeVendor),
        url: canonical,
        image: ogImage,
        ...(!isVendorLeadModeActive(activeVendor, siteSettings) && activeVendor.whatsappNumber
          ? { telephone: `+${activeVendor.whatsappNumber}` }
          : {}),
        priceRange: formatPriceRangeForCountry(activeVendor.priceTier, activeVendor.country),
        sameAs: [
          activeVendor.googleMapsUrl,
          activeVendor.instagramHandle
            ? activeVendor.instagramHandle.startsWith('http')
              ? activeVendor.instagramHandle
              : `https://instagram.com/${activeVendor.instagramHandle.replace(/^@/, '')}`
            : undefined,
        ].filter(Boolean),
        geo: {
          '@type': 'GeoCoordinates',
          latitude: activeVendor.lat,
          longitude: activeVendor.lng,
        },
        address: {
          '@type': 'PostalAddress',
          streetAddress: areaDisplay || cityDisplay,
          addressLocality: cityDisplay,
          addressRegion: activeVendor.state,
          addressCountry: isoCountry,
        },
        ...(activeVendor.reviewCount > 0 && activeVendor.rating > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: activeVendor.rating,
                reviewCount: activeVendor.reviewCount,
              },
            }
          : {}),
        ...(catalogItems.length > 0
          ? {
              hasOfferCatalog: {
                '@type': 'OfferCatalog',
                name: isParty
                  ? `${activeVendor.name} Event Packages & Services`
                  : isBaker
                    ? `${activeVendor.name} Signature Cakes & Menu`
                    : `${activeVendor.name} Menu & Catering Packages`,
                itemListElement: catalogItems,
              },
            }
          : {}),
      };

      if (!isParty) {
        businessNode.servesCuisine = buildServesCuisine(activeVendor);
      }

      const breadcrumbList: Array<Record<string, unknown>> = [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        {
          '@type': 'ListItem',
          position: 2,
          name: cityDisplay,
          item: `${origin}/city/${citySlug}`,
        },
      ];
      let pos = 3;
      if (areaSlug && areaSlug !== citySlug && !STATE_NAME_SLUGS.has(areaSlug)) {
        breadcrumbList.push({
          '@type': 'ListItem',
          position: pos++,
          name: areaDisplay,
          item: `${origin}/${citySlug}/${areaSlug}/${isBaker ? 'custom-cakes' : catSlug}`,
        });
      }
      breadcrumbList.push(
        {
          '@type': 'ListItem',
          position: pos++,
          name: activeVendor.category,
          item: `${origin}/${citySlug}/${catSlug}`,
        },
        {
          '@type': 'ListItem',
          position: pos,
          name: activeVendor.name,
          item: canonical,
        }
      );

      upsertJsonLd('dynamic-vendor-jsonld', {
        '@context': 'https://schema.org',
        '@graph': [
          businessNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: breadcrumbList,
          },
        ],
      });
      upsertJsonLd('dynamic-directory-jsonld', null);
      upsertJsonLd('dynamic-faq-jsonld', null);
    } else if (seoDirectoryRoute && activeView === 'home') {
      upsertJsonLd('dynamic-vendor-jsonld', null);

      const indexableMatches = matchingVendors.filter((v) => isVendorIndexable(v));
      const isNoindexDir = robotsContent.startsWith('noindex');

      if (isNoindexDir) {
        // Never emit ItemList or FAQPage JSON-LD on noindex / empty directory pages
        upsertJsonLd('dynamic-directory-jsonld', null);
        upsertJsonLd('dynamic-faq-jsonld', null);
      } else {
        const breadcrumbItems: Array<Record<string, unknown>> = [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        ];
        let nextPos = 2;

        if (seoDirectoryRoute.cityEntry) {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: nextPos++,
            name: seoDirectoryRoute.cityEntry.city,
            item: `${origin}/city/${seoDirectoryRoute.cityEntry.slug}`,
          });
        }
        if (seoDirectoryRoute.cityEntry && seoDirectoryRoute.localitySlug && seoDirectoryRoute.localityName) {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: nextPos++,
            name: seoDirectoryRoute.localityName,
            item: `${origin}/${seoDirectoryRoute.cityEntry.slug}/${seoDirectoryRoute.localitySlug}/${seoDirectoryRoute.categoryEntry?.slug || 'home-bakers'}`,
          });
        }
        if (seoDirectoryRoute.categoryEntry) {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: nextPos++,
            name:
              seoDirectoryRoute.categoryEntry.shortLabel ||
              seoDirectoryRoute.categoryEntry.displayLabel ||
              seoDirectoryRoute.categoryEntry.category,
            item: canonical,
          });
        }

        upsertJsonLd('dynamic-directory-jsonld', {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'BreadcrumbList',
              itemListElement: breadcrumbItems,
            },
            {
              '@type': 'ItemList',
              name: seoDirectoryRoute.h1,
              numberOfItems: indexableMatches.length,
              itemListElement: indexableMatches.slice(0, 20).map((v, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                url: `${origin}/v/${v.slug}`,
                name: v.name,
              })),
            },
          ],
        });

        upsertJsonLd('dynamic-faq-jsonld', {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: seoDirectoryRoute.faqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer,
            },
          })),
        });
      }
    } else {
      upsertJsonLd('dynamic-vendor-jsonld', null);
      upsertJsonLd('dynamic-directory-jsonld', null);
      if (isHomePage) {
        const homeFaqs = buildHomepageFaqs(siteSettings, allVendors);
        upsertJsonLd('dynamic-faq-jsonld', {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: homeFaqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer,
            },
          })),
        });
      } else if (activeView === 'for-bakers') {
        upsertJsonLd('dynamic-directory-jsonld', {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'For Bakers', item: `${origin}/for-bakers` },
          ],
        });
        upsertJsonLd('dynamic-faq-jsonld', {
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
        });
      } else {
        upsertJsonLd('dynamic-faq-jsonld', null);
      }
    }
  }, [
    activeVendor,
    seoDirectoryRoute,
    activeView,
    matchingVendors,
    siteSettings,
    selectedCategory,
    selectedCountry,
    selectedState,
    ecosystem,
    shopCategorySlug,
    shopProductTarget,
    allVendors,
  ]);
}
