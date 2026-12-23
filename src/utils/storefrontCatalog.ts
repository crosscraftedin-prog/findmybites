import {
  CURRENCIES,
  CurrencyCode,
  VendorProduct,
  usdToLocal,
} from '../data/vendors';
import { isCookieItem } from './cookieBox';

export type StorefrontSortKey = 'featured' | 'price-asc' | 'price-desc' | 'name-asc';

export interface StorefrontCategoryOption {
  id: string;
  label: string;
  count: number;
}

export interface StorefrontPriceBucket {
  id: string;
  label: string;
  minLocal: number;
  maxLocal: number | null;
  count: number;
}

export interface StorefrontDietaryOption {
  id: string;
  label: string;
  kind: 'foodType' | 'tag';
  value: string;
  count: number;
}

export interface StorefrontFilterState {
  searchQuery: string;
  categoryId: string; // 'all' or category id
  foodType: 'all' | 'veg' | 'non-veg';
  dietaryTag: string; // 'all' or exact lowercased tag
  priceBucketId: string; // 'all' or bucket id
  inStockOnly: boolean;
  quickOrderOnly: boolean;
  sortBy: StorefrontSortKey;
}

export const DEFAULT_STOREFRONT_FILTER_STATE: StorefrontFilterState = {
  searchQuery: '',
  categoryId: 'all',
  foodType: 'all',
  dietaryTag: 'all',
  priceBucketId: 'all',
  inStockOnly: false,
  quickOrderOnly: false,
  sortBy: 'featured',
};

function cleanLabel(raw: string | undefined): string {
  return (raw || '').replace(/\s+/g, ' ').trim();
}

function toCategoryId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'menu';
}

/**
 * Resolves a real, human-friendly category label for a vendor product without inventing fake categories.
 */
export function resolveStorefrontProductCategory(
  product: VendorProduct,
  isPartyStore: boolean
): { id: string; label: string } {
  const section = cleanLabel(product.menuSection);
  if (section) {
    return { id: toCategoryId(section), label: section };
  }

  const builderSec = cleanLabel(product.builderSection);
  if (builderSec) {
    return { id: toCategoryId(builderSec), label: builderSec };
  }

  if (product.isPackage || product.itemType === 'package') {
    const label = isPartyStore ? 'Event Packages' : 'Packages & Combos';
    return { id: toCategoryId(label), label };
  }

  if (!isPartyStore && isCookieItem(product)) {
    return { id: 'cookies', label: 'Cookies' };
  }

  if (product.itemType === 'menu_item') {
    const label = isPartyStore ? 'Catering & Menus' : 'Menu Items';
    return { id: toCategoryId(label), label };
  }

  const fallback = isPartyStore ? 'Event Services' : 'Signature Menu';
  return { id: toCategoryId(fallback), label: fallback };
}

/**
 * Returns the effective starting price in local currency (lowest variant price if variants exist).
 * Returns 0 for price-on-request items.
 */
export function getProductEffectivePriceLocal(
  product: VendorProduct,
  currency: CurrencyCode
): number {
  const variantPrices =
    product.variants && product.variants.length > 0
      ? product.variants.map((v) => v.priceUsd).filter((p) => Number.isFinite(p) && p > 0)
      : [];
  const baseUsd =
    variantPrices.length > 0
      ? Math.min(...variantPrices)
      : Number.isFinite(product.priceUsd) && product.priceUsd > 0
        ? product.priceUsd
        : 0;
  if (baseUsd <= 0) return 0;
  return usdToLocal(baseUsd, currency);
}

/**
 * Builds ordered category list with real product counts.
 */
export function buildStorefrontCategories(
  products: VendorProduct[],
  isPartyStore: boolean
): StorefrontCategoryOption[] {
  const map = new Map<string, StorefrontCategoryOption>();
  for (const product of products) {
    const resolved = resolveStorefrontProductCategory(product, isPartyStore);
    const existing = map.get(resolved.id);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(resolved.id, { id: resolved.id, label: resolved.label, count: 1 });
    }
  }
  return Array.from(map.values());
}

/**
 * Dynamically creates currency-appropriate price range buckets containing only buckets with >= 1 item.
 */
export function buildStorefrontPriceBuckets(
  products: VendorProduct[],
  currency: CurrencyCode
): StorefrontPriceBucket[] {
  const priced = products
    .map((p) => getProductEffectivePriceLocal(p, currency))
    .filter((v) => v > 0);
  if (priced.length < 2) return [];

  const minVal = Math.min(...priced);
  const maxVal = Math.max(...priced);
  if (maxVal <= minVal) return [];

  const sym = CURRENCIES[currency]?.symbol || '₹';
  const formatNum = (n: number) =>
    currency === 'INR' ? `${sym}${n.toLocaleString('en-IN')}` : `${sym}${n.toLocaleString('en-US')}`;

  const rawDefs: Array<{ id: string; minLocal: number; maxLocal: number | null; label: string }> =
    currency === 'INR'
      ? [
          { id: 'under-500', minLocal: 1, maxLocal: 500, label: `Under ${formatNum(500)}` },
          { id: '500-1500', minLocal: 500, maxLocal: 1500, label: `${formatNum(500)} – ${formatNum(1500)}` },
          { id: '1500-3500', minLocal: 1500, maxLocal: 3500, label: `${formatNum(1500)} – ${formatNum(3500)}` },
          { id: 'over-3500', minLocal: 3500, maxLocal: null, label: `${formatNum(3500)}+` },
        ]
      : [
          { id: 'under-25', minLocal: 1, maxLocal: 25, label: `Under ${formatNum(25)}` },
          { id: '25-75', minLocal: 25, maxLocal: 75, label: `${formatNum(25)} – ${formatNum(75)}` },
          { id: '75-200', minLocal: 75, maxLocal: 200, label: `${formatNum(75)} – ${formatNum(200)}` },
          { id: 'over-200', minLocal: 200, maxLocal: null, label: `${formatNum(200)}+` },
        ];

  const nonEmpty: StorefrontPriceBucket[] = [];
  for (const def of rawDefs) {
    const count = priced.filter((price) => {
      if (price < def.minLocal) return false;
      if (def.maxLocal !== null && price >= def.maxLocal) return false;
      return true;
    }).length;
    if (count > 0) {
      nonEmpty.push({ ...def, count });
    }
  }

  // Only show price buckets if products actually span at least 2 distinct brackets
  return nonEmpty.length >= 2 ? nonEmpty : [];
}

/**
 * Collects real dietary tags from vendor products (only if actually tagged).
 */
export function buildStorefrontDietaryTags(
  products: VendorProduct[],
  isPartyStore: boolean
): StorefrontDietaryOption[] {
  if (isPartyStore) return [];
  const counts = new Map<string, { label: string; count: number }>();
  for (const p of products) {
    if (!Array.isArray(p.dietaryTags)) continue;
    const seenOnProduct = new Set<string>();
    for (const rawTag of p.dietaryTags) {
      const cleaned = cleanLabel(rawTag);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (key === 'veg' || key === 'non-veg' || key === 'non veg' || seenOnProduct.has(key)) {
        continue;
      }
      seenOnProduct.add(key);
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label: cleaned, count: 1 });
      }
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label))
    .slice(0, 8)
    .map(([key, info]) => ({
      id: `tag:${key}`,
      label: info.label,
      kind: 'tag',
      value: key,
      count: info.count,
    }));
}

/**
 * Determines whether the adaptive storefront sidebar should be shown on desktop.
 * Shows automatically when the catalog has 4+ items or 2+ categories so small 1-3 item menus never look sparse.
 */
export function shouldShowStorefrontSidebar(
  products: VendorProduct[],
  categories: StorefrontCategoryOption[]
): boolean {
  return products.length >= 4 || categories.length >= 2;
}

export function countActiveStorefrontFilters(filters: StorefrontFilterState): number {
  let count = 0;
  if (filters.searchQuery.trim()) count += 1;
  if (filters.categoryId !== 'all') count += 1;
  if (filters.foodType !== 'all') count += 1;
  if (filters.dietaryTag !== 'all') count += 1;
  if (filters.priceBucketId !== 'all') count += 1;
  if (filters.inStockOnly) count += 1;
  if (filters.quickOrderOnly) count += 1;
  return count;
}

/**
 * Filters and sorts storefront products cleanly without mutating the source array.
 */
export function filterAndSortStorefrontProducts(
  products: VendorProduct[],
  filters: StorefrontFilterState,
  opts: {
    currency: CurrencyCode;
    isPartyStore: boolean;
    priceBuckets: StorefrontPriceBucket[];
  }
): VendorProduct[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const activeBucket =
    filters.priceBucketId !== 'all'
      ? opts.priceBuckets.find((b) => b.id === filters.priceBucketId) ?? null
      : null;

  const filtered = products.filter((product) => {
    if (filters.categoryId !== 'all') {
      const cat = resolveStorefrontProductCategory(product, opts.isPartyStore);
      if (cat.id !== filters.categoryId) return false;
    }

    if (filters.foodType !== 'all' && product.foodType !== filters.foodType) {
      return false;
    }

    if (filters.dietaryTag !== 'all') {
      const tags = (product.dietaryTags || []).map((t) => cleanLabel(t).toLowerCase());
      if (!tags.includes(filters.dietaryTag)) return false;
    }

    if (activeBucket) {
      const localPrice = getProductEffectivePriceLocal(product, opts.currency);
      if (localPrice <= 0) return false;
      if (localPrice < activeBucket.minLocal) return false;
      if (activeBucket.maxLocal !== null && localPrice >= activeBucket.maxLocal) return false;
    }

    if (filters.inStockOnly && product.inStock === false) {
      return false;
    }

    if (filters.quickOrderOnly) {
      if (typeof product.advanceHours !== 'number' || product.advanceHours > 24) {
        return false;
      }
    }

    if (query) {
      const haystack = [
        product.name,
        product.description,
        product.menuSection,
        product.builderSection,
        product.tag,
        product.serves,
        ...(product.dietaryTags || []),
        ...(product.includedItems || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  if (filters.sortBy === 'featured') {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'name-asc') {
      return a.name.localeCompare(b.name);
    }
    const priceA = getProductEffectivePriceLocal(a, opts.currency);
    const priceB = getProductEffectivePriceLocal(b, opts.currency);
    // Keep price-on-request items (0) at the end when sorting by price
    if (priceA === 0 && priceB > 0) return 1;
    if (priceB === 0 && priceA > 0) return -1;
    return filters.sortBy === 'price-asc' ? priceA - priceB : priceB - priceA;
  });
}
