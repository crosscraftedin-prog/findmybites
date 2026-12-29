import {
  ALL_CATEGORIES,
  DEFAULT_COMMISSION_POLICY_TEXT,
  FOOD_CATEGORIES,
  LaunchCountry,
  QuickFilterTag,
  STATES_BY_COUNTRY,
  Vendor,
  getVendorAllCategories,
  getVendorBioHandle,
} from '../data/vendors';
import {
  buildVendorPageTitle,
  normalizeLocationDisplay,
  normalizeLocationSlug,
  trimTitleCleanly,
} from './locationNormalization';

export interface SeoCityEntry {
  slug: string;
  city: string;
  state: string;
  country: Exclude<LaunchCountry, 'All'>;
  lat: number;
  lng: number;
}

export interface SeoCategoryEntry {
  slug: string;
  category: string;
  marketplace: 'food' | 'party';
  isChristmasHub?: boolean;
  isNewYearHub?: boolean;
  displayLabel?: string;
  shortLabel?: string;
  searchKeyword?: string;
  quickTag?: QuickFilterTag;
  startingPriceInr?: string;
}

export interface ResolvedSeoDirectoryRoute {
  cityEntry: SeoCityEntry | null;
  localitySlug: string | null;
  localityName: string | null;
  categoryEntry: SeoCategoryEntry | null;
  canonicalPath: string;
  h1: string;
  title: string;
  description: string;
  introParagraph: string;
  keywords: string;
  faqs: Array<{ question: string; answer: string }>;
}

export function slugifySeoSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const UPPERCASE_SEO_WORDS = new Set(['ncr', 'hsr', 'jp', 'btm', 'dlf', 'kphb', 'omr', 'hitec', 'upi', 'qr', 'dj', 'djs', 'av']);

export function humanizeSeoSegment(slug: string): string {
  const normalized = normalizeLocationSlug(slug) || slug;
  const display = normalizeLocationDisplay(normalized.replace(/-/g, ' '));
  if (display) return display;
  return normalized
    .split('-')
    .filter(Boolean)
    .map((w) => {
      const lower = w.toLowerCase();
      if (lower === 'and') return '&';
      if (UPPERCASE_SEO_WORDS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ')
    .replace(/\s+&\s+/g, ' & ');
}

export function trimSeoTextAtWordBoundary(raw: string, maxLen: number): string {
  return trimTitleCleanly(raw, maxLen);
}

export function buildShortSeoTitle(primary: string, brand = 'FindMyBites'): string {
  const suffix = ` | ${brand}`;
  const cleanPrimary = primary.replace(/\s+/g, ' ').trim();
  const full = `${cleanPrimary}${suffix}`;
  if (full.length <= 68) return full;
  const maxPrimary = 68 - suffix.length;
  if (maxPrimary >= 18) {
    return `${trimTitleCleanly(cleanPrimary, maxPrimary)}${suffix}`;
  }
  return trimTitleCleanly(cleanPrimary, 68);
}

export const CANONICAL_CATEGORY_ALIAS: Record<string, string> = {
  'birthday-cakes': 'custom-cakes',
  'custom-birthday-cakes': 'custom-cakes',
  'cakes-near-me': 'custom-cakes',
  'christmas-plum-cakes': 'christmas-cakes',
  'plum-cakes': 'christmas-cakes',
  'nye-cakes': 'new-year-cakes',
  'new-year-cake': 'new-year-cakes',
  'brownies-near-me': 'brownies',
};

const RESERVED_TOP_LEVEL_SLUGS = new Set([
  'v',
  'fmb',
  'claim',
  'api',
  'assets',
  'city',
  'category',
  'sitemap.xml',
  'google-products.xml',
  'robots.txt',
  'box-and-bite',
  'discover',
  'how-it-works',
  'wallet',
  'for-bakers',
  'pricing-kit',
  'growth-tips',
  'contact',
  'terms',
  'privacy',
  'refund-policy',
  'shipping-policy',
]);

// Curated popular hyper-local Indian neighborhoods for internal linking & programmatic sitemap
export const POPULAR_LOCALITIES_BY_CITY: Record<string, string[]> = {
  hyderabad: [
    'Kukatpally',
    'KPHB',
    'Madhapur',
    'Gachibowli',
    'Kondapur',
    'Banjara Hills',
    'Jubilee Hills',
    'Miyapur',
    'Secunderabad',
  ],
  secunderabad: [
    'Bolarum',
    'Sainikpuri',
    'Yapral',
    'Trimulgherry',
    'Alwal',
    'Marredpally',
  ],
  bengaluru: [
    'Indiranagar',
    'Koramangala',
    'Whitefield',
    'HSR Layout',
    'Jayanagar',
    'JP Nagar',
  ],
  mumbai: [
    'Bandra',
    'Powai',
    'Andheri',
    'Juhu',
    'Lower Parel',
    'Thane West',
  ],
  'delhi-ncr': [
    'South Delhi',
    'Gurugram',
    'Noida',
    'Vasant Kunj',
    'Saket',
    'Dwarka',
  ],
  chennai: [
    'Anna Nagar',
    'Adyar',
    'Velachery',
    'T Nagar',
    'Besant Nagar',
    'OMR',
  ],
  pune: [
    'Koregaon Park',
    'Baner',
    'Kothrud',
    'Viman Nagar',
    'Wakad',
    'Kalyani Nagar',
  ],
  kolkata: [
    'Salt Lake',
    'Park Street',
    'Ballygunge',
    'New Town',
    'Alipore',
    'South Kolkata',
  ],
};

// Top 8 Indian SEO city hubs for footer internal linking & hyper-local discovery
export const TOP_INDIA_SEO_CITY_SLUGS = [
  'hyderabad',
  'secunderabad',
  'bengaluru',
  'mumbai',
  'delhi-ncr',
  'chennai',
  'pune',
  'kolkata',
] as const;

// Top cake & baker categories for footer & hub internal linking
export const TOP_CAKE_SEO_CATEGORY_SLUGS = [
  'new-year-cakes',
  'christmas-cakes',
  'eggless-cakes',
  'bento-cakes',
  'custom-birthday-cakes',
  'brownies',
  'wedding-cakes',
  'home-bakers',
  'custom-cakes',
  'corporate-gifting',
] as const;

// Top PimpMyParty event & celebration categories for internal linking
export const TOP_PARTY_SEO_CATEGORY_SLUGS = [
  'event-and-wedding-planners',
  'wedding-and-party-decor',
  'balloon-and-theme-birthday-decor',
  'photographers-and-videographers',
  'djs-sound-and-live-bands',
  'venues-farmhouses-and-villas',
  'makeup-hair-and-mehendi-artists',
  'photo-booths-and-360-spinners',
  'anchors-emcees-and-performers',
] as const;

// Build full deduplicated index of all supported cities across all 6 launch countries
export const SEO_CITIES: SeoCityEntry[] = (() => {
  const seen = new Set<string>();
  const out: SeoCityEntry[] = [];
  for (const [country, regions] of Object.entries(STATES_BY_COUNTRY) as Array<
    [Exclude<LaunchCountry, 'All'>, (typeof STATES_BY_COUNTRY)['India']]
  >) {
    for (const region of regions) {
      for (const city of region.cities) {
        const slug = slugifySeoSegment(city);
        if (!slug || seen.has(slug) || RESERVED_TOP_LEVEL_SLUGS.has(slug)) continue;
        seen.add(slug);
        out.push({
          slug,
          city,
          state: region.name,
          country,
          lat: region.lat,
          lng: region.lng,
        });
      }
    }
  }
  return out;
})();

export const SEO_CATEGORIES: SeoCategoryEntry[] = [
  ...ALL_CATEGORIES.map((category) => {
    const isFood = (FOOD_CATEGORIES as readonly string[]).includes(category);
    return {
      slug: slugifySeoSegment(category),
      category,
      marketplace: (isFood ? 'food' : 'party') as 'food' | 'party',
    };
  }),
  {
    slug: 'cakes-near-me',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Custom Cakes & Home Bakers',
    shortLabel: 'Custom Cakes',
  },
  {
    slug: 'birthday-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Custom Cakes',
    shortLabel: 'Custom Cakes',
    searchKeyword: 'birthday',
  },
  {
    slug: 'custom-birthday-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Custom Cakes',
    shortLabel: 'Custom Cakes',
    searchKeyword: 'birthday',
  },
  {
    slug: 'eggless-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Eggless Cakes',
    shortLabel: 'Eggless Cakes',
    quickTag: 'Eggless',
  },
  {
    slug: 'bento-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Bento Cakes',
    shortLabel: 'Bento Cakes',
    searchKeyword: 'bento',
  },
  {
    slug: 'brownies',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Brownies & Dessert Boxes',
    shortLabel: 'Brownies',
    searchKeyword: 'brownie',
  },
  {
    slug: 'brownies-near-me',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Brownies & Dessert Boxes',
    shortLabel: 'Brownies',
    searchKeyword: 'brownie',
  },
  {
    slug: 'custom-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Custom Cakes',
    shortLabel: 'Custom Cakes',
  },
  {
    slug: 'wedding-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Wedding Cakes',
    shortLabel: 'Wedding Cakes',
    quickTag: 'Wedding Ready',
    searchKeyword: 'wedding',
  },
  {
    slug: 'home-bakers',
    category: 'Home Bakers & Cloud Kitchens',
    marketplace: 'food',
    displayLabel: 'Home Bakers',
    shortLabel: 'Home Bakers',
  },
  {
    slug: 'cupcakes-and-desserts',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Cupcakes & Desserts',
    shortLabel: 'Cupcakes & Desserts',
    searchKeyword: 'cupcake',
  },
  {
    slug: 'new-year-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'New Year Cakes',
    shortLabel: 'New Year Cakes',
    isNewYearHub: true,
  },
  {
    slug: 'christmas-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Christmas Plum Cakes',
    shortLabel: 'Christmas Cakes',
    isChristmasHub: true,
  },
  {
    slug: 'christmas-plum-cakes',
    category: 'Bakers & Cakes',
    marketplace: 'food',
    displayLabel: 'Christmas Plum Cakes',
    shortLabel: 'Christmas Plum Cakes',
    isChristmasHub: true,
  },
  {
    slug: 'corporate-gifts',
    category: 'Corporate Gifting',
    marketplace: 'food',
    displayLabel: 'Corporate Gifts & Custom Merchandise',
    shortLabel: 'Corporate Gifts',
  },
  {
    slug: 'custom-mugs-and-gifts',
    category: 'Corporate Gifting',
    marketplace: 'food',
    displayLabel: 'Custom Printed Mugs, Bottles & Photo Gifts',
    shortLabel: 'Custom Mugs & Gifts',
  },
  {
    slug: 'employee-welcome-kits',
    category: 'Corporate Gifting',
    marketplace: 'food',
    displayLabel: 'Employee Welcome Kits & Logo Gift Sets',
    shortLabel: 'Employee Welcome Kits',
  },
];

// Top high-traffic priority cities for sitemap & cross-linking spider web
export const PRIORITY_SEO_CITY_SLUGS = [
  'hyderabad',
  'secunderabad',
  'bengaluru',
  'mumbai',
  'delhi-ncr',
  'chennai',
  'pune',
  'kolkata',
  'kochi',
  'ahmedabad',
  'jaipur',
  'dubai',
  'abu-dhabi',
  'colombo',
  'lahore',
  'karachi',
  'dhaka',
  'kathmandu',
];

export function findSeoCityBySlug(slug: string): SeoCityEntry | null {
  const target = normalizeLocationSlug(slug);
  return SEO_CITIES.find((c) => c.slug === target) ?? null;
}

export function findSeoCategoryBySlug(slug: string): SeoCategoryEntry | null {
  const target = slugifySeoSegment(slug);
  return SEO_CATEGORIES.find((c) => c.slug === target) ?? null;
}

export function buildCityCategoryPath(cityName: string, categoryName: string): string {
  return `/${slugifySeoSegment(cityName)}/${slugifySeoSegment(categoryName)}`;
}

export function buildCityLocalityCategoryPath(
  cityName: string,
  localityName: string,
  categoryName: string
): string {
  return `/${slugifySeoSegment(cityName)}/${slugifySeoSegment(localityName)}/${slugifySeoSegment(categoryName)}`;
}

const NON_BAKER_FOOD_SLUGS = new Set([
  'catering-services',
  'live-counters-and-food-stalls',
  'bar-mocktails-and-beverage-carts',
  'snack-boxes-and-party-platters',
  'mithai-chocolatiers-and-dates',
  'gifting-hampers-and-return-favors',
]);

export function buildLocalFaqs(
  cityName: string | null,
  localityName: string | null,
  categoryLabel: string,
  _startingPriceInr?: string,
  isChristmasHub?: boolean,
  marketplace: 'food' | 'party' = 'food',
  categorySlug = '',
  commissionPolicyText: string = DEFAULT_COMMISSION_POLICY_TEXT
): Array<{ question: string; answer: string }> {
  const areaLabel = localityName
    ? `${localityName}${cityName ? `, ${cityName}` : ''}`
    : cityName || 'Hyderabad';
  const cityLabel = cityName || 'Hyderabad';
  const policy = commissionPolicyText.trim() || DEFAULT_COMMISSION_POLICY_TEXT;

  if (marketplace === 'party') {
    return [
      {
        question: `How do I book ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
        answer: `Browse local ${categoryLabel.toLowerCase()} listed in ${areaLabel} on PimpMyParty by FindMyBites, compare their packages and photos, and enquire on their storefront. ${policy}`,
      },
      {
        question: `How do fees work for ${categoryLabel.toLowerCase()} on FindMyBites?`,
        answer: policy,
      },
      {
        question: `How can a party vendor in ${areaLabel} get listed?`,
        answer: `Local decorators, planners, and event vendors in ${areaLabel} can create a free storefront with up to 10 packages and a free QR poster on FindMyBites. ${policy}`,
      },
    ];
  }

  if (categorySlug === 'new-year-cakes') {
    return [
      {
        question: `How do I order New Year cakes in ${areaLabel}?`,
        answer: `Browse active local home bakers in ${areaLabel} on FindMyBites, check their real cake menus and INR prices, and use Get a quote or WhatsApp to ask the baker to confirm New Year availability and delivery options. ${policy}`,
      },
      {
        question: `How do fees and commissions work on FindMyBites?`,
        answer: policy,
      },
      {
        question: `Can home bakers list their cakes in ${areaLabel} for free?`,
        answer: `Yes. Home bakers in ${areaLabel} can publish a free storefront with up to 10 products and a free QR poster. ${policy}`,
      },
    ];
  }

  if (isChristmasHub) {
    return [
      {
        question: `How do I order Christmas cakes in ${areaLabel}?`,
        answer: `Browse local bakers in ${areaLabel} on FindMyBites, review their real cake menus and prices, and place your enquiry or order. ${policy}`,
      },
      {
        question: `How do fees and commissions work on FindMyBites?`,
        answer: policy,
      },
      {
        question: `Can home bakers list their Christmas plum cakes in ${areaLabel} for free?`,
        answer: `Yes. Home bakers in ${areaLabel} can publish a free storefront with up to 10 products and a free QR poster. ${policy}`,
      },
    ];
  }

  if (NON_BAKER_FOOD_SLUGS.has(categorySlug)) {
    return [
      {
        question: `How do I book ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
        answer: `Browse local ${categoryLabel.toLowerCase()} in ${areaLabel} on FindMyBites, compare listed menus, and enquire or order on their storefront. ${policy}`,
      },
      {
        question: `How do fees work on catering or food box orders?`,
        answer: policy,
      },
      {
        question: `Can caterers and snack box kitchens in ${areaLabel} list for free?`,
        answer: `Yes. Any caterer or kitchen in ${areaLabel} can create a free storefront page and free QR poster. ${policy}`,
      },
    ];
  }

  return [
    {
      question: `How do I order ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
      answer: `Browse local home bakers and kitchens in ${areaLabel} on FindMyBites, view their real product menus and photos, and enquire or order. ${policy}`,
    },
    {
      question: `How do fees and commissions work on cake orders in ${cityLabel}?`,
      answer: policy,
    },
    {
      question: `Can home bakers in ${areaLabel} list their bakery for free?`,
      answer: `Yes. Home bakers in ${areaLabel} can launch a free storefront page with a bio-link, free QR poster, and up to 10 products. ${policy}`,
    },
  ];
}

export function resolveSeoDirectoryRoute(
  pathname: string,
  commissionPolicyText: string = DEFAULT_COMMISSION_POLICY_TEXT
): ResolvedSeoDirectoryRoute | null {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '');
  if (!trimmed) return null;
  const parts = trimmed.split('/').map((p) => {
    try {
      return decodeURIComponent(p).toLowerCase();
    } catch {
      return p.toLowerCase();
    }
  });

  if (
    parts[0] === 'v' ||
    parts[0] === 'fmb' ||
    parts[0] === 'claim' ||
    parts[0] === 'api' ||
    parts[0] === 'assets' ||
    parts[0].startsWith('@')
  ) {
    return null;
  }

  let cityEntry: SeoCityEntry | null = null;
  let localitySlug: string | null = null;
  let localityName: string | null = null;
  let categoryEntry: SeoCategoryEntry | null = null;

  if (parts.length === 3) {
    // Pattern 2: /[city]/[locality]/[category]
    cityEntry = findSeoCityBySlug(parts[0]);
    categoryEntry = findSeoCategoryBySlug(parts[2]);
    const cleanLocality = normalizeLocationSlug(parts[1]);
    if (!cityEntry || !categoryEntry || !cleanLocality || RESERVED_TOP_LEVEL_SLUGS.has(cleanLocality)) {
      return null;
    }
    localitySlug = cleanLocality;
    const knownLocalities = POPULAR_LOCALITIES_BY_CITY[cityEntry.slug] || [];
    const matchedKnown = knownLocalities.find((loc) => normalizeLocationSlug(loc) === cleanLocality);
    localityName = matchedKnown || normalizeLocationDisplay(cleanLocality.replace(/-/g, ' ')) || humanizeSeoSegment(cleanLocality);
  } else if (parts.length === 2 && parts[0] === 'city') {
    cityEntry = findSeoCityBySlug(parts[1]);
  } else if (parts.length === 2 && parts[0] === 'category') {
    categoryEntry = findSeoCategoryBySlug(parts[1]);
  } else if (parts.length === 2) {
    // Pattern 1: /[city]/[category]
    cityEntry = findSeoCityBySlug(parts[0]);
    categoryEntry = findSeoCategoryBySlug(parts[1]);
    if (!cityEntry || !categoryEntry) return null;
  } else if (parts.length === 1) {
    cityEntry = findSeoCityBySlug(parts[0]);
    if (!cityEntry) {
      categoryEntry = findSeoCategoryBySlug(parts[0]);
    }
  } else {
    return null;
  }

  if (!cityEntry && !categoryEntry) return null;

  const subject = categoryEntry?.isChristmasHub
    ? 'Christmas Cakes & Plum Cakes'
    : categoryEntry?.shortLabel ||
      categoryEntry?.displayLabel ||
      categoryEntry?.category ||
      'Home Bakers, Caterers & Party Vendors';

  const canonicalCategorySlug = categoryEntry
    ? CANONICAL_CATEGORY_ALIAS[categoryEntry.slug] || categoryEntry.slug
    : null;

  const canonicalPath =
    cityEntry && localitySlug && canonicalCategorySlug
      ? `/${cityEntry.slug}/${localitySlug}/${canonicalCategorySlug}`
      : cityEntry && canonicalCategorySlug
        ? `/${cityEntry.slug}/${canonicalCategorySlug}`
        : cityEntry
          ? `/city/${cityEntry.slug}`
          : `/category/${canonicalCategorySlug!}`;

  const placeHeading =
    localityName && cityEntry
      ? `${localityName}, ${cityEntry.city}`
      : cityEntry
        ? cityEntry.city
        : 'Hyderabad & India';

  const h1 = cityEntry
    ? `${subject} in ${placeHeading}`
    : `${subject} on FindMyBites`;

  const isParty = categoryEntry?.marketplace === 'party';
  const isNonBakerFood = !isParty && Boolean(categoryEntry && NON_BAKER_FOOD_SLUGS.has(categoryEntry.slug));

  const title = buildShortSeoTitle(
    cityEntry ? `${subject} in ${placeHeading}` : subject,
    isParty ? 'PimpMyParty' : 'FindMyBites'
  );

  const isNewYear = Boolean(categoryEntry?.isNewYearHub);
  const introParagraph = isParty
    ? cityEntry
      ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. View packages and enquire on PimpMyParty by FindMyBites.`
      : `Browse local ${subject.toLowerCase()} on PimpMyParty by FindMyBites. View packages and enquire easily.`
    : isNewYear
      ? cityEntry
        ? `Browse active local home bakers in ${placeHeading} with their real menus and INR prices. Ask each baker to confirm New Year availability via Get a quote or WhatsApp on FindMyBites.`
        : `Browse active local home bakers with their real menus and INR prices. Ask each baker to confirm New Year availability via Get a quote or WhatsApp on FindMyBites.`
      : isNonBakerFood
        ? cityEntry
          ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. Compare listed menus and order on FindMyBites.`
          : `Browse local ${subject.toLowerCase()} on FindMyBites. Compare listed menus and order easily.`
        : cityEntry
          ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. View real menus and order on FindMyBites.`
          : `Browse local ${subject.toLowerCase()} on FindMyBites. View real menus and order easily.`;

  const description = trimSeoTextAtWordBoundary(introParagraph, 160);

  const keywords = `${subject.toLowerCase()} in ${placeHeading.toLowerCase()}, ${isParty ? 'PimpMyParty' : 'FindMyBites'}`;

  return {
    cityEntry,
    localitySlug,
    localityName,
    categoryEntry,
    canonicalPath,
    h1,
    title,
    description,
    introParagraph,
    keywords,
    faqs: buildLocalFaqs(
      cityEntry?.city ?? null,
      localityName,
      subject,
      undefined,
      categoryEntry?.isChristmasHub,
      isParty ? 'party' : 'food',
      canonicalCategorySlug || '',
      commissionPolicyText
    ),
  };
}

export function generateAutoStoreSeo(vendor: Vendor): {
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
} {
  const topProds = vendor.products
    .slice(0, 3)
    .map((p) => p.name)
    .join(', ');
  const isParty = vendor.marketplace === 'party';
  const isBaker =
    !isParty &&
    (vendor.category.toLowerCase().includes('baker') ||
      vendor.category.toLowerCase().includes('cake') ||
      vendor.category.toLowerCase().includes('dessert'));

  const normArea = normalizeLocationDisplay(vendor.area || '');
  const normCity = normalizeLocationDisplay(vendor.city || 'Hyderabad') || 'Hyderabad';
  const normState = normalizeLocationDisplay(vendor.state || '');
  const placeLabel =
    normArea && normArea.toLowerCase() !== normCity.toLowerCase()
      ? `${normArea}, ${normCity}`
      : normCity;

  if (isParty) {
    const seoTitle = buildVendorPageTitle({
      name: vendor.name,
      category: vendor.category,
      area: normArea,
      city: normCity,
      brand: 'PimpMyParty',
    });
    const seoDescription =
      `Book ${vendor.name} in ${placeLabel}${normState ? `, ${normState}` : ''}. ${
        topProds ? `Packages: ${topProds}. ` : ''
      }View transparent INR event packages, photos & enquire on PimpMyParty.`.slice(
        0,
        215
      );
    const seoKeywords = [
      vendor.name,
      `${vendor.category} in ${normCity}`,
      normArea ? `${vendor.category} in ${normArea}` : '',
      normArea ? `event vendors in ${normArea}` : '',
      `party planners in ${normCity}`,
      'PimpMyParty',
      ...vendor.specialties.slice(0, 4),
    ]
      .filter(Boolean)
      .join(', ')
      .slice(0, 235);

    return { seoTitle, seoDescription, seoKeywords };
  }

  const seoTitle = buildVendorPageTitle({
    name: vendor.name,
    category: vendor.category,
    area: normArea,
    city: normCity,
    brand: 'FindMyBites',
  });
  const seoDescription =
    `Order from ${vendor.name} in ${placeLabel}${normState ? `, ${normState}` : ''}. ${
      topProds ? `Popular: ${topProds}. ` : ''
    }View INR menu prices, ${isBaker ? 'cake photos' : 'package menus'} & order on FindMyBites.`.slice(
      0,
      215
    );
  const seoKeywords = [
    vendor.name,
    `${vendor.category} in ${normCity}`,
    normArea ? `${vendor.category} in ${normArea}` : '',
    normArea ? (isBaker ? `home bakers in ${normArea}` : `catering in ${normArea}`) : '',
    isBaker ? `cakes in ${normCity}` : `party food in ${normCity}`,
    vendor.christmasSpecial ? `Christmas plum cakes ${vendor.city}` : '',
    ...vendor.specialties.slice(0, 4),
  ]
    .filter(Boolean)
    .join(', ')
    .slice(0, 235);

  return { seoTitle, seoDescription, seoKeywords };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateLiveSitemapXml(
  vendors: Vendor[],
  origin = 'https://www.findmybites.com',
  includeLoyalty = false
): string {
  const today = new Date().toISOString().slice(0, 10);
  const urls: Array<{ loc: string; priority: string; changefreq: string }> = [
    { loc: `${origin}/`, priority: '1.0', changefreq: 'daily' },
    ...(includeLoyalty
      ? [
          { loc: `${origin}/discover`, priority: '0.9', changefreq: 'daily' },
          { loc: `${origin}/how-it-works`, priority: '0.85', changefreq: 'weekly' },
        ]
      : []),
    { loc: `${origin}/box-and-bite`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${origin}/for-bakers`, priority: '0.85', changefreq: 'weekly' },
    { loc: `${origin}/contact`, priority: '0.6', changefreq: 'monthly' },
  ];
  const seenLocs = new Set<string>(urls.map((u) => u.loc));

  const pushUrl = (loc: string, priority: string, changefreq: string) => {
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    urls.push({ loc, priority, changefreq });
  };

  for (const v of vendors) {
    if (v.isDemo || v.status === 'paused' || v.status === 'pending_review') continue;
    if (!v.products || v.products.length === 0) continue;
    pushUrl(`${origin}/v/${encodeURIComponent(v.slug)}`, '0.95', 'daily');
    const citySlug = slugifySeoSegment(v.city);
    const areaSlug = slugifySeoSegment(v.area);
    const stateSlug = slugifySeoSegment(v.state);
    if (citySlug) {
      pushUrl(`${origin}/city/${citySlug}`, '0.85', 'daily');
    }
    for (const catName of getVendorAllCategories(v)) {
      const catSlug = CANONICAL_CATEGORY_ALIAS[slugifySeoSegment(catName)] || slugifySeoSegment(catName);
      if (catSlug) {
        pushUrl(`${origin}/category/${catSlug}`, '0.85', 'weekly');
      }
      if (citySlug && catSlug) {
        pushUrl(`${origin}/${citySlug}/${catSlug}`, '0.8', 'weekly');
        if (areaSlug && areaSlug !== citySlug && areaSlug !== stateSlug) {
          pushUrl(`${origin}/${citySlug}/${areaSlug}/${catSlug}`, '0.78', 'weekly');
        }
      }
    }
  }

  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
