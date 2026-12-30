import { APPROVED_OFFER_TEXT, normalizeOfferPolicyText } from '../data/forBakersContent';
import { normalizeLocationDisplay, normalizeLocationSlug } from './locationNormalization';
import {
  filterPublicVendorProducts,
  isJunkOrTestVendor,
  vendorHasConfirmedEggless,
} from './vendorCatalogRules';
import { FINDMYBITES_SOCIAL_SAME_AS_URLS } from './socialLinks';

export interface DiscoverySettingsFields {
  businessName?: string;
  contactEmail?: string;
  contactPhone?: string;
  googleBusinessProfileUrl?: string;
  googleReviewUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  linkedinUrl?: string;
  whatsappBusinessUrl?: string;
  googleSiteVerification?: string;
  bingSiteVerification?: string;
  appleDomainVerification?: string;
  commissionPolicyText?: string;
}

export const DEFAULT_BUSINESS_NAME = 'FindMyBites';
export const DEFAULT_ORGANIZATION_ALTERNATE_NAMES = [
  'Find My Bites',
  'FindMyBites × PimpMyParty',
  'PimpMyParty',
  'BOX & BITE by FindMyBites',
] as const;
export const DEFAULT_SUPPORT_EMAIL = 'hello@findmybites.com';
export const DEFAULT_SUPPORT_PHONE = '+91 77998 74374';
const RETIRED_SUPPORT_PHONE_DIGITS = new Set(['9052681374', '919052681374']);
const DEFAULT_COMMISSION_POLICY = APPROVED_OFFER_TEXT;

export function normalizeOfficialSupportPhone(contactPhone?: string | null): string {
  const trimmed = String(contactPhone || '').trim();
  if (!trimmed) return DEFAULT_SUPPORT_PHONE;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits || RETIRED_SUPPORT_PHONE_DIGITS.has(digits)) {
    return DEFAULT_SUPPORT_PHONE;
  }
  return trimmed;
}

export function normalizeSupportPhoneDigits(contactPhone?: string): string {
  const digits = normalizeOfficialSupportPhone(contactPhone).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits || '917799874374';
}

export function normalizePhoneForSchema(contactPhone?: string): string {
  const digits = normalizeSupportPhoneDigits(contactPhone);
  return `+${digits}`;
}

export function validateHttpsUrl(
  raw: unknown,
  label: string
): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: '' };
  const trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 300) {
    return { ok: false, error: `${label} must be 300 characters or fewer.` };
  }
  if (!/^https:\/\//i.test(trimmed)) {
    return { ok: false, error: `${label} must start with https://` };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: `${label} must use https:// only.` };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.') || /\s/.test(trimmed)) {
      return { ok: false, error: `Please enter a valid ${label}.` };
    }
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, error: `Please enter a valid ${label} starting with https://` };
  }
}

export function validateSupportWhatsAppBusinessUrl(
  raw: unknown,
  contactPhone?: string
): { ok: true; value: string } | { ok: false; error: string } {
  const baseCheck = validateHttpsUrl(raw, 'WhatsApp Business link');
  if (!baseCheck.ok) return baseCheck;
  if (!baseCheck.value) return { ok: true, value: '' };

  try {
    const parsed = new URL(baseCheck.value);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'wa.me') {
      return {
        ok: false,
        error:
          'WhatsApp Business link must be an https://wa.me/ link for the FindMyBites support number.',
      };
    }
    const pathDigits = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!/^\d{8,15}$/.test(pathDigits)) {
      return {
        ok: false,
        error:
          'WhatsApp Business link must be in the format https://wa.me/<support-number> using digits only.',
      };
    }
    const expectedDigits = normalizeSupportPhoneDigits(contactPhone);
    const normalizedPathDigits = pathDigits.length === 10 ? `91${pathDigits}` : pathDigits;
    if (pathDigits !== expectedDigits && normalizedPathDigits !== expectedDigits) {
      return {
        ok: false,
        error: `WhatsApp Business link must match the FindMyBites support number (https://wa.me/${expectedDigits}).`,
      };
    }
    return { ok: true, value: `https://wa.me/${expectedDigits}` };
  } catch {
    return {
      ok: false,
      error:
        'WhatsApp Business link must be an https://wa.me/ link for the FindMyBites support number.',
    };
  }
}

function hasPersonalGoogleSessionParams(parsed: URL): boolean {
  return (
    parsed.searchParams.has('authuser') ||
    parsed.searchParams.has('mat') ||
    parsed.searchParams.has('stick')
  );
}

export function validateGoogleBusinessProfileUrl(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  const baseCheck = validateHttpsUrl(raw, 'Google Business Profile URL');
  if (!baseCheck.ok) return baseCheck;
  if (!baseCheck.value) return { ok: true, value: '' };

  try {
    const parsed = new URL(baseCheck.value);
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();

    if (hasPersonalGoogleSessionParams(parsed) || pathLower === '/search') {
      return {
        ok: false,
        error:
          'Do not paste a Google Search URL with authuser/session parameters. Click the Share button on your Google Business Profile and paste the public link (https://share.google/..., https://maps.app.goo.gl/..., or https://g.page/...).',
      };
    }

    const isAllowedHost =
      host === 'maps.app.goo.gl' ||
      host === 'g.page' ||
      host === 'share.google' ||
      host === 'maps.google.com' ||
      ((host === 'www.google.com' || host === 'google.com') && pathLower.startsWith('/maps'));

    if (!isAllowedHost) {
      return {
        ok: false,
        error:
          'Google Business Profile URL must be a public Google link (https://share.google/..., https://maps.app.goo.gl/..., https://g.page/..., or https://www.google.com/maps/...).',
      };
    }

    return { ok: true, value: baseCheck.value };
  } catch {
    return {
      ok: false,
      error: 'Please enter a valid https:// Google Business Profile share link.',
    };
  }
}

export function validateGoogleReviewUrl(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  const baseCheck = validateHttpsUrl(raw, 'Google Review link');
  if (!baseCheck.ok) return baseCheck;
  if (!baseCheck.value) return { ok: true, value: '' };

  try {
    const parsed = new URL(baseCheck.value);
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();

    if (hasPersonalGoogleSessionParams(parsed) || pathLower === '/search') {
      return {
        ok: false,
        error:
          'Use the public "Ask for reviews" link from your Google Business Profile (for example https://g.page/r/.../review), without personal session parameters.',
      };
    }

    const isAllowedHost =
      host === 'g.page' ||
      host === 'maps.app.goo.gl' ||
      host === 'share.google' ||
      (host === 'search.google.com' && pathLower.startsWith('/local/writereview')) ||
      ((host === 'www.google.com' || host === 'google.com') && pathLower.startsWith('/maps'));

    if (!isAllowedHost) {
      return {
        ok: false,
        error:
          'Google Review link must be a public Google review URL (https://g.page/r/.../review or https://search.google.com/local/writereview?placeid=...).',
      };
    }

    return { ok: true, value: baseCheck.value };
  } catch {
    return {
      ok: false,
      error: 'Please enter a valid https:// Google Review link.',
    };
  }
}

export function sanitizeVerificationMetaContent(
  raw: unknown,
  label: string
): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: '' };
  let trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, value: '' };

  // Gracefully extract the content="..." attribute if the admin pasted a full <meta ...> tag
  if (/^<meta\b/i.test(trimmed)) {
    const match = trimmed.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
    if (match && match[1]) {
      trimmed = match[1].trim();
    } else {
      return {
        ok: false,
        error: `${label}: paste only the content value from the verification meta tag.`,
      };
    }
  }

  if (trimmed.length > 256) {
    return { ok: false, error: `${label} must be 256 characters or fewer.` };
  }
  if (/[<>"'\r\n\t]/.test(trimmed)) {
    return {
      ok: false,
      error: `${label} contains invalid characters. Paste only the meta tag content value.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function buildOrganizationSameAs(settings: DiscoverySettingsFields): string[] {
  const candidates: string[] = [...FINDMYBITES_SOCIAL_SAME_AS_URLS];
  const gbpChecked = validateGoogleBusinessProfileUrl(settings.googleBusinessProfileUrl);
  if (gbpChecked.ok && gbpChecked.value) {
    candidates.push(gbpChecked.value);
  }
  const socialFields = [
    settings.instagramUrl,
    settings.facebookUrl,
    settings.youtubeUrl,
    settings.linkedinUrl,
  ];
  for (const raw of socialFields) {
    const checked = validateHttpsUrl(raw, 'Social URL');
    if (checked.ok && checked.value) {
      candidates.push(checked.value);
    }
  }
  const waChecked = validateSupportWhatsAppBusinessUrl(
    settings.whatsappBusinessUrl,
    settings.contactPhone
  );
  if (waChecked.ok && waChecked.value) {
    candidates.push(waChecked.value);
  }
  return Array.from(new Set(candidates));
}

export function buildOrganizationAlternateNames(businessName?: string): string[] {
  const cleanName = (businessName || '').trim().toLowerCase();
  const names = new Set<string>(DEFAULT_ORGANIZATION_ALTERNATE_NAMES);
  if (cleanName && cleanName !== 'findmybites') {
    names.add('FindMyBites');
  }
  return Array.from(names).filter((n) => n.toLowerCase() !== cleanName);
}

export function parseDiscoverySettingsJson(rawJson: unknown): {
  businessName: string;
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
} {
  const empty = {
    businessName: '',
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
  if (typeof rawJson !== 'string' || !rawJson.trim()) return empty;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const str = (key: string): string =>
      typeof parsed[key] === 'string' ? (parsed[key] as string).trim() : '';
    return {
      businessName: str('businessName'),
      googleBusinessProfileUrl: str('googleBusinessProfileUrl'),
      googleReviewUrl: str('googleReviewUrl'),
      instagramUrl: str('instagramUrl'),
      facebookUrl: str('facebookUrl'),
      youtubeUrl: str('youtubeUrl'),
      linkedinUrl: str('linkedinUrl'),
      whatsappBusinessUrl: str('whatsappBusinessUrl'),
      googleSiteVerification: str('googleSiteVerification'),
      bingSiteVerification: str('bingSiteVerification'),
      appleDomainVerification: str('appleDomainVerification'),
    };
  } catch {
    return empty;
  }
}

export interface LlmsVendorEntry {
  name: string;
  slug: string;
  category: string;
  area?: string;
  city?: string;
  startingPriceInr?: number;
}

export function buildLlmsMarkdownFromSettings(
  settings: DiscoverySettingsFields,
  options?: { includeLoyalty?: boolean; activeVendors?: LlmsVendorEntry[] }
): string {
  const includeLoyalty = options?.includeLoyalty === true;
  const businessName = (settings.businessName || '').trim() || DEFAULT_BUSINESS_NAME;
  const email = (settings.contactEmail || '').trim() || DEFAULT_SUPPORT_EMAIL;
  const phone = (settings.contactPhone || '').trim() || DEFAULT_SUPPORT_PHONE;
  const commissionPolicy =
    normalizeOfferPolicyText(settings.commissionPolicyText) || DEFAULT_COMMISSION_POLICY;
  const sameAs = buildOrganizationSameAs(settings);
  const reviewUrlCheck = validateGoogleReviewUrl(settings.googleReviewUrl);

  const lines = [
    `# ${businessName}`,
    '',
    `> ${businessName} (also known as Find My Bites; operating with PimpMyParty and BOX & BITE) is a Hyderabad-first local marketplace connecting customers with independent home bakers, custom cake artists, party caterers, balloon and theme decorators, and corporate gifting kitchens. Bakers and vendors get free storefronts and free QR posters — ${commissionPolicy}`,
    '',
    '## Core Pages',
    '',
    `- [${businessName} Homepage](https://www.findmybites.com/): Discover Hyderabad home bakers, custom cakes, Christmas boxes, party catering, and decor vendors.`,
    '- [Hyderabad Vendors Directory](https://www.findmybites.com/city/hyderabad): Browse active local bakers, caterers, and event vendors across Hyderabad and Secunderabad.',
    '- [Shop Products & Packages](https://www.findmybites.com/shop): Browse cakes, bakes, and party packages listed by local Hyderabad vendors.',
    ...(includeLoyalty
      ? [
          '- [Discover Food & Loyalty Rewards](https://www.findmybites.com/discover): Browse real cafes, bakeries, restaurants, flash deals, and digital loyalty rewards.',
        ]
      : []),
    '- [BOX & BITE Corporate Gifting](https://www.findmybites.com/box-and-bite): Artisanal corporate hampers, meeting snack boxes, and custom-branded team gifting boxes.',
    '- [For Bakers & Vendors](https://www.findmybites.com/for-bakers): Free one-page online storefront, QR menu poster, and lead inbox for home bakers, cafes, caterers, and party decorators.',
    '',
    '## Vendor Plans',
    '',
    '- **Free Plan (₹0 forever — Live Now)**: Free one-page storefront (`/v/slug`), bio-link (`/@handle`), free printable QR menu poster, up to 10 products, and quote inbox.',
    '- **Business Plan (Founding Waitlist · ₹199/month founding, ₹299/month regular · ₹2,990/year)**: Unlimited products, custom menu builders, order board, and SEO storefront; Planned (Coming soon): priority ranking, analytics dashboard, AI product writer, promo codes, and direct online checkout.',
    '- **Cafe & Shop Plan (Founding Waitlist · ₹249/month founding, ₹399/month regular · ₹3,990/year)**: Everything in Business Plan; Planned (Coming soon): Digital Stamp Cards & printable Counter QR Standee.',
    '- Founding pricing covers the first 50 paid stores shared across Business and Cafe & Shop plans when paid billing opens.',
    '',
    '## Hyderabad Categories',
    '',
    '- [Custom Cakes in Hyderabad](https://www.findmybites.com/hyderabad/custom-cakes)',
    '- [Home Bakers in Hyderabad](https://www.findmybites.com/hyderabad/home-bakers)',
    '- [Christmas Cakes in Hyderabad](https://www.findmybites.com/hyderabad/christmas-cakes)',
    '- [Party Catering in Hyderabad](https://www.findmybites.com/hyderabad/catering-services)',
    '- [Home Food & Cloud Kitchens in Hyderabad](https://www.findmybites.com/hyderabad/home-food-and-cloud-kitchens)',
  ];

  const liveVendors = (options?.activeVendors || []).filter((v) => v.name && v.slug);
  if (liveVendors.length > 0) {
    lines.push('', '## Active Local Storefronts', '');
    for (const v of liveVendors.slice(0, 40)) {
      const place =
        v.area && v.city && v.area.toLowerCase() !== v.city.toLowerCase()
          ? `${v.area}, ${v.city}`
          : v.city || v.area || 'Hyderabad';
      const priceNote =
        typeof v.startingPriceInr === 'number' && v.startingPriceInr > 0
          ? ` — From ₹${Math.round(v.startingPriceInr).toLocaleString('en-IN')}`
          : '';
      lines.push(
        `- [${v.name}](https://www.findmybites.com/v/${encodeURIComponent(v.slug)}): ${v.category} in ${place}${priceNote}`
      );
    }
  }

  lines.push(
    '',
    '## Company, Contact & Legal',
    '',
    `- [About ${businessName}](https://www.findmybites.com/about): Platform overview and Hyderabad coverage.`,
    `- [Contact Us](https://www.findmybites.com/contact): Reach ${businessName} Hyderabad via ${email} or ${phone}.`,
    '- [Terms & Conditions](https://www.findmybites.com/terms): Platform and independent vendor terms.',
    '- [Privacy Policy](https://www.findmybites.com/privacy): Customer and vendor data privacy policy.',
    '- [Refund & Cancellation Policy](https://www.findmybites.com/refund-policy): Order cancellation and refund terms.',
    '- [Shipping & Delivery Policy](https://www.findmybites.com/shipping-policy): Delivery slots and kitchen pickup policy.',
    '',
    '## How Enquiries & Ordering Work',
    '',
    `- Customers browse local Hyderabad vendors, compare starting prices in INR, and send a quote request or order through ${businessName}.`,
    `- Storefront URLs follow \`https://www.findmybites.com/v/<vendor-slug>\`, link-in-bio pages follow \`https://www.findmybites.com/@<handle>\`, and product pages follow \`https://www.findmybites.com/shop/p/<vendor-slug>/<product-slug>\`.`,
    `- Vendor phone numbers are hidden on lead-mode storefronts; quote requests are routed through ${businessName} before connecting the customer and vendor.`
  );

  if (sameAs.length > 0 || (reviewUrlCheck.ok && reviewUrlCheck.value)) {
    lines.push('', '## Official Profiles', '');
    for (const url of sameAs) {
      lines.push(`- ${url}`);
    }
    if (reviewUrlCheck.ok && reviewUrlCheck.value) {
      lines.push(`- [Leave a Google Review](${reviewUrlCheck.value})`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

export interface HomepageFaqItem {
  question: string;
  answer: string;
}

export interface HomepageFaqVendorLike {
  id?: string;
  slug?: string;
  name?: string;
  category?: string;
  extraCategories?: string[];
  area?: string;
  city?: string;
  marketplace?: string;
  isDemo?: boolean;
  status?: string;
  verified?: boolean;
  planTier?: string;
  christmasSpecial?: boolean;
  specialties?: string[];
  products?: Array<{
    id?: string;
    name?: string;
    description?: string;
    priceUsd?: number;
    priceUnconfirmed?: boolean;
    priceConfirmed?: boolean;
    serves?: string;
    inStock?: boolean;
    foodType?: string;
    dietaryTags?: string[];
    variants?: Array<{ id?: string; label?: string; priceUsd?: number; serves?: string }>;
  }>;
}

function formatNaturalList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function extractActiveCatalogFacts(
  activeVendors?: ReadonlyArray<HomepageFaqVendorLike> | null
): {
  activeCount: number;
  areas: string[];
  cities: string[];
  categories: string[];
  hasEggless: boolean;
  hasChristmas: boolean;
} {
  const valid = (activeVendors || []).filter(
    (v) =>
      v &&
      !v.isDemo &&
      v.status !== 'paused' &&
      v.status !== 'pending_review' &&
      !isJunkOrTestVendor({
        id: v.id,
        slug: v.slug,
        name: v.name || '',
        category: v.category || '',
        verified: v.verified,
        planTier: v.planTier,
        products: v.products,
      })
  );

  const areaMap = new Map<string, string>();
  const cityMap = new Map<string, string>();
  const categoryMap = new Map<string, string>();
  let hasEggless = false;
  let hasChristmas = false;

  const GENERIC_AREA_SLUGS = new Set([
    'hyderabad',
    'telangana',
    'india',
    'city-center',
    'andhra-pradesh',
  ]);

  for (const v of valid) {
    const city = normalizeLocationDisplay(v.city || '');
    const citySlug = normalizeLocationSlug(city);
    if (city && citySlug && !cityMap.has(citySlug)) {
      cityMap.set(citySlug, city);
    }

    const area = normalizeLocationDisplay(v.area || '');
    const areaSlug = normalizeLocationSlug(area);
    if (area && areaSlug && !GENERIC_AREA_SLUGS.has(areaSlug) && !areaMap.has(areaSlug)) {
      areaMap.set(areaSlug, area);
    }

    const primaryCat = (v.category || '').trim();
    if (primaryCat) {
      const key = primaryCat.toLowerCase();
      if (!categoryMap.has(key)) categoryMap.set(key, primaryCat);
    }

    const publicProducts = filterPublicVendorProducts(v.products);
    if (
      vendorHasConfirmedEggless({
        name: v.name || '',
        category: v.category || '',
        extraCategories: v.extraCategories,
        marketplace: v.marketplace,
        specialties: v.specialties,
        products: publicProducts,
      })
    ) {
      hasEggless = true;
    }
    if (v.christmasSpecial === true) {
      hasChristmas = true;
    }
  }

  return {
    activeCount: valid.length,
    areas: Array.from(areaMap.values()).sort((a, b) => a.localeCompare(b)),
    cities: Array.from(cityMap.values()).sort((a, b) => a.localeCompare(b)),
    categories: Array.from(categoryMap.values()).sort((a, b) => a.localeCompare(b)),
    hasEggless,
    hasChristmas,
  };
}

export function buildHomepageFaqs(
  settings: DiscoverySettingsFields,
  activeVendors?: ReadonlyArray<HomepageFaqVendorLike> | null
): HomepageFaqItem[] {
  const brandName = (settings.businessName || '').trim() || DEFAULT_BUSINESS_NAME;
  const commissionPolicy =
    normalizeOfferPolicyText(settings.commissionPolicyText) || DEFAULT_COMMISSION_POLICY;
  const facts = extractActiveCatalogFacts(activeVendors);

  const areaPhrase =
    facts.areas.length > 0
      ? `active listings in ${formatNaturalList(facts.areas)}`
      : facts.cities.length > 0
        ? `active listings in ${formatNaturalList(facts.cities)}`
        : 'active local listings across Hyderabad & Secunderabad';

  const categoryPhrase =
    facts.categories.length > 0
      ? formatNaturalList(facts.categories)
      : 'local home bakers, caterers, and event vendors';

  const discoveryExtras: string[] = [];
  if (facts.hasChristmas) {
    discoveryExtras.push('seasonal Christmas cakes from tagged bakers');
  }
  if (facts.hasEggless) {
    discoveryExtras.push('vendor-marked eggless options on individual bakery menus');
  }
  discoveryExtras.push('BOX & BITE corporate gifting boxes');

  const q2Answer =
    facts.categories.length > 0
      ? `Active listings currently cover ${categoryPhrase}, along with ${formatNaturalList(discoveryExtras)}. Check each vendor storefront menu for live INR prices, availability, and vendor-marked dietary tags before sending a quote request.`
      : `Browse active local storefronts on ${brandName} and check each vendor's storefront menu for live INR prices, availability, and vendor-marked dietary tags before sending a quote request.`;

  return [
    {
      question: `How do I order from local bakers, caterers, or party vendors on ${brandName}?`,
      answer: `Browse ${areaPhrase} covering ${categoryPhrase}. Compare visible INR menus directly on each vendor storefront and send a quote request through ${brandName}.`,
    },
    {
      question: `Which categories and areas have active listings on ${brandName} today?`,
      answer: q2Answer,
    },
    {
      question: `How do fees and commissions work on ${brandName}?`,
      answer: commissionPolicy,
    },
    {
      question: `Can home bakers, caterers, and event vendors list their business for free?`,
      answer: `Yes. The Free Plan (₹0 forever) is live now with a one-page storefront, shareable /@handle bio-link, free printable QR menu poster, up to 10 products, and a quote inbox. Optional paid plans (Business Plan — Founding ₹199/month, regular ₹299/month; Cafe & Shop Plan — Founding ₹249/month, regular ₹399/month) are currently open via the Founding Waitlist with no charge today as planned features roll out. ${commissionPolicy}`,
    },
  ];
}
