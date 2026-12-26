/**
 * Shared single source of truth for the FindMyBites offer wording and
 * /for-bakers landing page content.
 *
 * Imported by:
 * - src/components/ForBakersPage.tsx (React SPA)
 * - src/hooks/useSeoMeta.ts (Client-side meta & FAQPage JSON-LD)
 * - api/seo.ts (Server-rendered HTML & FAQPage JSON-LD — 1:1 SSR/CSR parity)
 *
 * Keep this file browser- and Node-safe (no DOM/window globals or image imports).
 */

export const APPROVED_OFFER_TEXT =
  'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.';

export const LEGACY_DEFAULT_OFFER_TEXT =
  'No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.';

const UNQUALIFIED_ZERO_COMM_RE =
  /\b(0%\s*commission\s*,?\s*always|zero\s*commission\s*,?\s*always)\b/i;

/**
 * Returns the approved offer text, upgrading older saved defaults or any
 * unqualified legacy string while still allowing intentional custom admin edits.
 */
export function normalizeOfferPolicyText(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return APPROVED_OFFER_TEXT;
  if (trimmed === LEGACY_DEFAULT_OFFER_TEXT) return APPROVED_OFFER_TEXT;
  if (UNQUALIFIED_ZERO_COMM_RE.test(trimmed)) return APPROVED_OFFER_TEXT;
  return trimmed;
}

export const FOR_BAKERS_SEO_TITLE = 'Free Storefront for Hyderabad Home Bakers | FindMyBites';

export const FOR_BAKERS_SEO_DESCRIPTION =
  'Free storefront for Hyderabad home bakers. List cakes with INR prices, delivery areas & get WhatsApp enquiries. No monthly fee. 0% commission on WhatsApp orders.';

export const FOR_BAKERS_H1 = 'Free storefront for Hyderabad home bakers';

export const FOR_BAKERS_SUBHEADING =
  'List your cakes with prices, show your delivery areas, and get enquiries directly on WhatsApp. No monthly fee. 0% commission on WhatsApp orders.';

export const FOR_BAKERS_PRIMARY_CTA = 'List your bakery free';

export const FOR_BAKERS_SECONDARY_CTA = 'Get help setting up on WhatsApp';

export const FOR_BAKERS_WHATSAPP_HELP_MESSAGE =
  'Hi, I want to list my bakery on FindMyBites. Please help me set up.';

/**
 * Seasonal campaign banner — flip `enabled: false` or update `text` anytime.
 */
export const FOR_BAKERS_SEASONAL_BANNER = {
  enabled: true,
  label: 'New Year season',
  text: 'New Year cake & party orders are live — get listed before customers start searching.',
} as const;

export interface ForBakersStep {
  number: string;
  title: string;
  description: string;
}

export const FOR_BAKERS_STEPS: readonly ForBakersStep[] = [
  {
    number: '1',
    title: 'Create your free storefront',
    description:
      'Add your bakery name, Hyderabad locality, and WhatsApp number. No monthly fee and no credit card needed.',
  },
  {
    number: '2',
    title: 'Add cakes, prices, photos and delivery areas',
    description:
      'Upload real photos of your cakes and bakes with INR prices, eggless tags, and the Hyderabad areas you serve.',
  },
  {
    number: '3',
    title: 'Share your link and receive WhatsApp enquiries',
    description:
      'Put your storefront link in your Instagram bio, print your free QR poster, and reply to customers directly on WhatsApp.',
  },
] as const;

export interface ForBakersBenefit {
  id: string;
  title: string;
  description: string;
}

export const FOR_BAKERS_BENEFITS: readonly ForBakersBenefit[] = [
  {
    id: 'inr-menu',
    title: 'Clear menu with INR prices',
    description:
      'Show your custom cakes, bento cakes, brownies, and party boxes with photos and honest INR pricing so customers enquire faster.',
  },
  {
    id: 'delivery-areas',
    title: 'Show your delivery areas',
    description:
      'List the exact Hyderabad neighbourhoods you deliver to — or offer home-kitchen pickup — so you get relevant local enquiries.',
  },
  {
    id: 'eggless-tags',
    title: 'Eggless & veg dietary tags',
    description:
      'Highlight 100% eggless, pure veg, or theme cake options clearly so Hyderabad families searching for eggless cakes can find you.',
  },
  {
    id: 'instagram-bio',
    title: 'Shareable link for Instagram bio',
    description:
      'Get a clean storefront URL (/v/your-bakery) and short bio link ready for Instagram, WhatsApp Business profiles, and Status updates.',
  },
  {
    id: 'qr-poster',
    title: 'Free printable QR menu poster',
    description:
      'Download an A4/A5 QR poster from your dashboard for cake boxes, pop-up stalls, apartment events, and counter stands.',
  },
  {
    id: 'local-discovery',
    title: 'Google & AI local discoverability',
    description:
      'Your real menu, prices, and Hyderabad locality are structured for Google Search and AI assistants alongside Hyderabad area pages.',
  },
] as const;

export interface ForBakersLocalityLink {
  name: string;
  slug: string;
  href: string;
}

export const FOR_BAKERS_FOCUS_AREAS_HEADLINE =
  'Now onboarding bakers in Gachibowli, Kondapur, Madhapur, Kukatpally, KPHB, Miyapur, Banjara Hills, Jubilee Hills and Secunderabad.';

export const FOR_BAKERS_FOCUS_AREAS: readonly ForBakersLocalityLink[] = [
  { name: 'Gachibowli', slug: 'gachibowli', href: '/hyderabad/gachibowli/custom-cakes' },
  { name: 'Kondapur', slug: 'kondapur', href: '/hyderabad/kondapur/custom-cakes' },
  { name: 'Madhapur', slug: 'madhapur', href: '/hyderabad/madhapur/custom-cakes' },
  { name: 'Kukatpally', slug: 'kukatpally', href: '/hyderabad/kukatpally/custom-cakes' },
  { name: 'KPHB', slug: 'kphb', href: '/hyderabad/kphb/custom-cakes' },
  { name: 'Miyapur', slug: 'miyapur', href: '/hyderabad/miyapur/custom-cakes' },
  { name: 'Banjara Hills', slug: 'banjara-hills', href: '/hyderabad/banjara-hills/custom-cakes' },
  { name: 'Jubilee Hills', slug: 'jubilee-hills', href: '/hyderabad/jubilee-hills/custom-cakes' },
  { name: 'Secunderabad', slug: 'secunderabad', href: '/hyderabad/secunderabad/custom-cakes' },
] as const;

export interface ForBakersFaqItem {
  question: string;
  answer: string;
}

export const FOR_BAKERS_FAQS: readonly ForBakersFaqItem[] = [
  {
    question: 'Is it really free?',
    answer:
      'Yes. The Free Plan is ₹0 forever with no monthly fee. You get your own one-page storefront, shareable Instagram bio link, up to 10 menu items with INR prices and photos, free printable QR poster, and customer enquiries. Paid plans (Business Plan and Cafe & Shop Plan) are completely optional if you later want unlimited items, custom box builders, analytics, or priority listing.',
  },
  {
    question: 'What commission do you charge?',
    answer:
      'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.',
  },
  {
    question: 'How do customers order?',
    answer:
      'Customers browse your storefront menu, photos, prices, and delivery areas, then enquire directly via WhatsApp or the FindMyBites quote request form with their occasion, date, flavour, and locality so you can confirm customisation and availability.',
  },
  {
    question: 'How do I get paid?',
    answer:
      'For WhatsApp orders, customers pay you directly using your own UPI ID, bank transfer, or cash on pickup/delivery — FindMyBites does not hold your money or deduct a cut. For any future orders paid through FindMyBites online checkout, payouts follow the checkout settlement schedule shown in your Vendor Dashboard.',
  },
  {
    question: 'Who handles delivery?',
    answer:
      'You stay in full control of delivery and pickup. Most Hyderabad home bakers offer home-kitchen self-pickup or send cakes via Uber Package, Porter, Rapido, or their own local delivery partner, and you can list your exact delivery areas and fees on your page.',
  },
  {
    question: 'Can I list eggless-only items?',
    answer:
      'Yes. You can tag individual cakes as 100% eggless or veg, mention eggless-only baking in your storefront bio and specialties, and appear on FindMyBites Eggless Cakes in Hyderabad pages once your eggless items are listed.',
  },
  {
    question: 'How long does setup take?',
    answer:
      'About 2 to 3 minutes on your phone. Enter your bakery name, locality, WhatsApp number, and your first few cakes with prices. You can edit prices, add more photos, or update delivery areas anytime — or tap WhatsApp help and our Hyderabad team will help you set it up.',
  },
  {
    question: 'Can I remove my listing?',
    answer:
      'Yes, anytime. You can pause or delete your storefront from your Vendor Dashboard, or message us on WhatsApp or email hello@findmybites.com and we will remove it promptly.',
  },
] as const;

export function buildForBakersWhatsAppHelpUrl(contactPhone?: string): string {
  const rawDigits = (contactPhone || '+917799874374').replace(/[^0-9]/g, '');
  const isRetired = rawDigits === '9052681374' || rawDigits === '919052681374';
  const normalized = isRetired
    ? '917799874374'
    : rawDigits.length === 10
      ? `91${rawDigits}`
      : rawDigits.length >= 10
        ? rawDigits
        : '917799874374';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(FOR_BAKERS_WHATSAPP_HELP_MESSAGE)}`;
}

/**
 * Selects a real, active, indexable Hyderabad baker with products and a real photo
 * to display as the live example storefront preview on /for-bakers.
 * Never invents or falls back to fake/demo vendors.
 */
export function selectRealHyderabadExampleBaker<
  T extends {
    slug?: string;
    city?: string;
    state?: string;
    category?: string;
    marketplace?: string;
    status?: string;
    isDemo?: boolean;
    image?: string;
    products?: unknown[];
  },
>(vendors: readonly T[]): T | null {
  const candidates = vendors.filter((v) => {
    if (v.isDemo) return false;
    if (v.status === 'paused' || v.status === 'pending_review') return false;
    if (v.marketplace === 'party') return false;
    const cityLower = (v.city || '').trim().toLowerCase();
    const stateLower = (v.state || '').trim().toLowerCase();
    const isHyd =
      cityLower.includes('hyderabad') ||
      cityLower.includes('secunderabad') ||
      stateLower === 'telangana';
    if (!isHyd) return false;
    const catLower = (v.category || '').trim().toLowerCase();
    const isBaker =
      catLower.includes('baker') || catLower.includes('cake') || catLower.includes('dessert');
    if (!isBaker) return false;
    const img = (v.image || '').trim();
    if (!img || img.includes('cat-bakers.png') || img.includes('images.unsplash.com/photo-1578985545062')) {
      return false;
    }
    return Array.isArray(v.products) && v.products.length > 0;
  });

  if (candidates.length === 0) return null;

  // Prefer the real flagship Hyderabad baker if present, else pick the one with most products.
  const preferred = candidates.find(
    (v) => (v.slug || '').toLowerCase() === 'the-sweet-tooth-cakes-hyderabad'
  );
  if (preferred) return preferred;

  return [...candidates].sort(
    (a, b) => (b.products?.length ?? 0) - (a.products?.length ?? 0)
  )[0];
}
