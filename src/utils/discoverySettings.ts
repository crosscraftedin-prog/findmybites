import { APPROVED_OFFER_TEXT, normalizeOfferPolicyText } from '../data/forBakersContent';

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
  const candidates: string[] = [];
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
    '- **Free Plan (₹0 forever)**: Free one-page storefront (`/v/slug`), bio-link (`/@handle`), free printable QR menu poster, up to 10 products, and quote inbox.',
    '- **Business Plan (₹299/month · Founding ₹199/month · ₹2,990/year, 30-day free trial)**: For home bakers, caterers, private chefs & event teams — unlimited products, custom menu builders, order board, promo codes, analytics, AI writer, and priority ranking.',
    '- **Cafe & Shop Plan (₹399/month · Founding ₹249/month · ₹3,990/year, 30-day free trial)**: For cafes, restaurants, bakeries & walk-in shops — everything in Business Plan plus Digital Stamp Cards & printable Counter QR Standee.',
    '- Founding pricing covers the first 50 paid stores shared across Business and Cafe & Shop plans for as long as the subscription stays active.',
    '',
    '## Hyderabad Categories',
    '',
    '- [Custom Cakes in Hyderabad](https://www.findmybites.com/hyderabad/custom-cakes)',
    '- [Home Bakers in Hyderabad](https://www.findmybites.com/hyderabad/home-bakers)',
    '- [Eggless Cakes in Hyderabad](https://www.findmybites.com/hyderabad/eggless-cakes)',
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

export function buildHomepageFaqs(settings: DiscoverySettingsFields): HomepageFaqItem[] {
  const brandName = (settings.businessName || '').trim() || DEFAULT_BUSINESS_NAME;
  const commissionPolicy =
    normalizeOfferPolicyText(settings.commissionPolicyText) || DEFAULT_COMMISSION_POLICY;

  return [
    {
      question: `How do I order custom cakes, catering, or party decor on ${brandName} Hyderabad?`,
      answer: `Browse local home bakers, custom cake artists, caterers, snack box kitchens, and party decorators across Hyderabad & Secunderabad (including Kompally, Kukatpally, Kondapur, Madhapur, Gachibowli, Banjara Hills, and Jubilee Hills), compare transparent menus in INR, and send a quote request directly from any storefront on ${brandName}.`,
    },
    {
      question: `Can I find eggless custom cakes, corporate snack boxes, and live counters in Hyderabad?`,
      answer: `Yes. Use the category and dietary filters to discover eggless, pure veg, sugar-free, bento, and wedding cakes alongside bulk catering, live food counters, Mystery Gift Boxes, and BOX & BITE corporate hampers across Hyderabad.`,
    },
    {
      question: `How do fees and commissions work on ${brandName}?`,
      answer: commissionPolicy,
    },
    {
      question: `Can Hyderabad home bakers, cafes, caterers, and decorators list their business for free?`,
      answer: `Yes. Start free forever on the Free Plan (₹0) with a one-page storefront, shareable /@handle bio-link, free printable QR menu poster, up to 10 products, and a quote inbox. Paid upgrades include the Business Plan (₹299/month · Founding ₹199/month · ₹2,990/year) for home bakers, caterers, and event teams, and the Cafe & Shop Plan (₹399/month · Founding ₹249/month · ₹3,990/year) for walk-in cafes and shops with Digital Stamp Cards & a Counter QR Standee. Both paid plans include a 30-day free trial and share the 50-store Founding cap. ${commissionPolicy}`,
    },
  ];
}
