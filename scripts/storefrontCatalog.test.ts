import assert from 'node:assert/strict';
import {
  DEFAULT_STOREFRONT_FILTER_STATE,
  buildStorefrontCategories,
  buildStorefrontDietaryTags,
  buildStorefrontPriceBuckets,
  countActiveStorefrontFilters,
  filterAndSortStorefrontProducts,
  getProductEffectivePriceLocal,
  resolveStorefrontProductCategory,
  shouldShowStorefrontSidebar,
} from '../src/utils/storefrontCatalog';
import type { VendorProduct } from '../src/data/vendors';

let passed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const sampleProducts: VendorProduct[] = [
  {
    id: 'p1',
    name: 'Belgian Dark Chocolate Truffle Cake',
    description: 'Rich 54% couverture ganache sponge',
    priceUsd: 14, // ~₹1,176
    serves: '8-10',
    tag: 'Bestseller',
    image: '',
    menuSection: 'Signature Cakes',
    foodType: 'veg',
    dietaryTags: ['Eggless', 'Veg', 'Nut-Free'],
    inStock: true,
    advanceHours: 12,
  },
  {
    id: 'p2',
    name: 'Assorted Cupcake Box (6 pcs)',
    description: 'Vanilla bean and salted caramel',
    priceUsd: 0,
    variants: [
      { id: 'v1', label: 'Box of 6', priceUsd: 5 }, // ~₹420
      { id: 'v2', label: 'Box of 12', priceUsd: 9 }, // ~₹756
    ],
    serves: '6',
    image: '',
    itemType: 'menu_item',
    foodType: 'veg',
    dietaryTags: ['Eggless', 'Sugar-Free'],
    inStock: true,
    advanceHours: 24,
  },
  {
    id: 'p3',
    name: 'Chicken Puff Platter',
    description: 'Flaky hand-rolled puffs for tea parties',
    priceUsd: 24, // ~₹2,016
    serves: '12',
    image: '',
    builderSection: 'Savoury Platters',
    foodType: 'non-veg',
    dietaryTags: ['Non-Veg'],
    inStock: false,
    advanceHours: 48,
  },
  {
    id: 'p4',
    name: 'Luxury Wedding Tier Cake',
    description: 'Bespoke floral three-tier celebration centerpiece',
    priceUsd: 0, // Price on request
    serves: '50+',
    image: '',
    isPackage: true,
    foodType: 'veg',
    inStock: true,
    advanceHours: 72,
  },
  {
    id: 'p5',
    name: 'Classic Fudge Brownies',
    description: 'Crinkle-top dark chocolate squares',
    priceUsd: 48, // ~₹4,032
    serves: '16',
    image: '',
    foodType: 'veg',
    inStock: true,
    advanceHours: 18,
  },
];

test('resolveStorefrontProductCategory prioritizes menuSection -> builderSection -> package -> menu_item -> fallback', () => {
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[0], false), {
    id: 'signature-cakes',
    label: 'Signature Cakes',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[1], false), {
    id: 'menu-items',
    label: 'Menu Items',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[1], true), {
    id: 'catering-menus',
    label: 'Catering & Menus',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[2], false), {
    id: 'savoury-platters',
    label: 'Savoury Platters',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[3], false), {
    id: 'packages-combos',
    label: 'Packages & Combos',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[3], true), {
    id: 'event-packages',
    label: 'Event Packages',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[4], false), {
    id: 'signature-menu',
    label: 'Signature Menu',
  });
  assert.deepEqual(resolveStorefrontProductCategory(sampleProducts[4], true), {
    id: 'event-services',
    label: 'Event Services',
  });
});

test('getProductEffectivePriceLocal uses lowest variant price and handles price-on-request', () => {
  const cupcakeLocal = getProductEffectivePriceLocal(sampleProducts[1], 'INR');
  assert.ok(cupcakeLocal > 0 && cupcakeLocal < 500, `Expected lowest variant price under ₹500, got ${cupcakeLocal}`);
  assert.equal(getProductEffectivePriceLocal(sampleProducts[3], 'INR'), 0);
});

test('buildStorefrontCategories aggregates accurate counts in encounter order', () => {
  const categories = buildStorefrontCategories(
    [sampleProducts[0], { ...sampleProducts[0], id: 'p1b', name: 'Red Velvet' }, sampleProducts[1]],
    false
  );
  assert.deepEqual(categories, [
    { id: 'signature-cakes', label: 'Signature Cakes', count: 2 },
    { id: 'menu-items', label: 'Menu Items', count: 1 },
  ]);
});

test('shouldShowStorefrontSidebar adapts for small vs rich catalogs', () => {
  const singleCatSmall = [sampleProducts[0], { ...sampleProducts[0], id: 'p1b' }, { ...sampleProducts[0], id: 'p1c' }];
  assert.equal(
    shouldShowStorefrontSidebar(singleCatSmall, buildStorefrontCategories(singleCatSmall, false)),
    false
  );

  const twoCatsTwoItems = [sampleProducts[0], sampleProducts[1]];
  assert.equal(
    shouldShowStorefrontSidebar(twoCatsTwoItems, buildStorefrontCategories(twoCatsTwoItems, false)),
    true
  );

  const fourItemsSingleCat = [
    sampleProducts[0],
    { ...sampleProducts[0], id: 'p1b' },
    { ...sampleProducts[0], id: 'p1c' },
    { ...sampleProducts[0], id: 'p1d' },
  ];
  assert.equal(
    shouldShowStorefrontSidebar(fourItemsSingleCat, buildStorefrontCategories(fourItemsSingleCat, false)),
    true
  );
});

test('buildStorefrontPriceBuckets returns only non-empty brackets when spanning >= 2 brackets', () => {
  const buckets = buildStorefrontPriceBuckets(sampleProducts, 'INR');
  assert.equal(buckets.length, 4);
  assert.deepEqual(
    buckets.map((b) => ({ id: b.id, count: b.count })),
    [
      { id: 'under-500', count: 1 },
      { id: '500-1500', count: 1 },
      { id: '1500-3500', count: 1 },
      { id: 'over-3500', count: 1 },
    ]
  );

  // Products in the same bracket should yield empty bucket list (no pointless filter)
  const sameBracket = [
    sampleProducts[0],
    { ...sampleProducts[0], id: 'p1b', priceUsd: 12 },
  ];
  assert.deepEqual(buildStorefrontPriceBuckets(sameBracket, 'INR'), []);
});

test('buildStorefrontDietaryTags excludes Veg/Non-Veg duplicates and skips party stores', () => {
  const tags = buildStorefrontDietaryTags(sampleProducts, false);
  assert.deepEqual(
    tags.map((t) => ({ value: t.value, count: t.count })),
    [
      { value: 'eggless', count: 2 },
      { value: 'nut-free', count: 1 },
      { value: 'sugar-free', count: 1 },
    ]
  );
  assert.deepEqual(buildStorefrontDietaryTags(sampleProducts, true), []);
});

test('filterAndSortStorefrontProducts filters across category, search, dietary, stock, quick order, and price bucket', () => {
  const priceBuckets = buildStorefrontPriceBuckets(sampleProducts, 'INR');

  // Filter by Veg + Eggless + quickOrderOnly
  const egglessQuick = filterAndSortStorefrontProducts(
    sampleProducts,
    {
      ...DEFAULT_STOREFRONT_FILTER_STATE,
      foodType: 'veg',
      dietaryTag: 'eggless',
      quickOrderOnly: true,
    },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    egglessQuick.map((p) => p.id),
    ['p1', 'p2']
  );

  // Filter by inStockOnly excludes p3
  const inStock = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, inStockOnly: true },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.equal(inStock.some((p) => p.id === 'p3'), false);
  assert.equal(inStock.length, 4);

  // Filter by price bucket under-500 matches variant cupcake p2
  const under500 = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, priceBucketId: 'under-500' },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    under500.map((p) => p.id),
    ['p2']
  );

  // Search query matches description/tag
  const searchMatch = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, searchQuery: 'couverture' },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    searchMatch.map((p) => p.id),
    ['p1']
  );
});

test('sorting keeps price-on-request items last for price-asc and price-desc, and supports name-asc', () => {
  const priceBuckets = buildStorefrontPriceBuckets(sampleProducts, 'INR');

  const asc = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, sortBy: 'price-asc' },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    asc.map((p) => p.id),
    ['p2', 'p1', 'p3', 'p5', 'p4']
  );

  const desc = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, sortBy: 'price-desc' },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    desc.map((p) => p.id),
    ['p5', 'p3', 'p1', 'p2', 'p4']
  );

  const nameAsc = filterAndSortStorefrontProducts(
    sampleProducts,
    { ...DEFAULT_STOREFRONT_FILTER_STATE, sortBy: 'name-asc' },
    { currency: 'INR', isPartyStore: false, priceBuckets }
  );
  assert.deepEqual(
    nameAsc.map((p) => p.id),
    ['p2', 'p1', 'p3', 'p5', 'p4']
  );
});

test('countActiveStorefrontFilters counts every active filter accurately', () => {
  assert.equal(countActiveStorefrontFilters(DEFAULT_STOREFRONT_FILTER_STATE), 0);
  assert.equal(
    countActiveStorefrontFilters({
      ...DEFAULT_STOREFRONT_FILTER_STATE,
      searchQuery: 'cake',
      categoryId: 'signature-cakes',
      foodType: 'veg',
      inStockOnly: true,
    }),
    4
  );
});

console.log(`\nAll ${passed} storefront catalog tests passed.`);
