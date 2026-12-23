import {
  CurrencyCode,
  Vendor,
  VendorProduct,
  formatMoney,
  localToUsd,
  usdToLocal,
} from '../data/vendors';
import {
  filterPublicVendorProducts,
  isProductPriceUnconfirmed,
} from './vendorCatalogRules';

export type SnackBoxSize = 4 | 6 | 8;

export const SNACK_BOX_SIZES: readonly SnackBoxSize[] = [4, 6, 8] as const;

const SNACK_CATEGORY_RE = /\b(snack\s*box(?:es)?|party\s*platter|snack\s*platter)\b/i;
const CATERING_EXCLUDE_RE = /\b(catering|live\s*counter|biryani|meal\s*box|thali|tiffin)\b/i;
const SNACK_SECTION_RE =
  /\b(snack|snacks|savories|savoury|sweets\s*&\s*muffins|muffins|jar\s*cakes?|cupcakes?|brownies?|donuts?|doughnuts?|drinks?\s*&\s*juices?|beverages?|sandwiches?|wraps?|puffs?|tarts?)\b/i;
const SNACK_ITEM_NAME_RE =
  /\b(samosa|puff|sandwich|slider|wrap|croissant|muffin|cupcake|jar\s*cake|custard\s*jar|velvet\s*jar|cake\s*jar|brownie|donut|doughnut|tart|cutlet|spring\s*roll|dhokla|kachori|vada|juice|frooti|paperboat|mocktail|chaat|quiche|macaron|pastry|pastries|eclair|blondie|snack\s*box)\b/i;
const FULL_CAKE_OR_HAMPER_EXCLUDE_RE =
  /\b(birthday\s*cake|wedding\s*cake|tier\s*cake|theme\s*cake|photo\s*cake|plum\s*cake|christmas\s*cake|kg\s*cake|gift\s*hamper)\b/i;

export interface SnackBoxSlotItem {
  slotId: string;
  product: VendorProduct;
}

export interface SnackBoxPricingResult {
  perBoxItemsUsd: number;
  packagingUsd: number;
  perBoxTotalUsd: number;
  boxCount: number;
  grandTotalUsd: number;
  minBoxes: number;
  hasUnconfirmedItems: boolean;
  hasExactTotal: boolean;
  pricingNote: string;
}

/**
 * Returns true if the vendor is explicitly a Snack Box / Party Platter store.
 */
export function isExplicitSnackBoxVendor(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories' | 'customBuilderMode'>
): boolean {
  if (vendor.marketplace === 'party') return false;
  if (vendor.customBuilderMode === 'snackbox') return true;
  if (SNACK_CATEGORY_RE.test(vendor.category || '')) return true;
  if (
    Array.isArray(vendor.extraCategories) &&
    vendor.extraCategories.some((c) => SNACK_CATEGORY_RE.test(c || ''))
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true if a product is a selectable individual snack-box item.
 */
export function isSelectableSnackItem(
  product: VendorProduct,
  explicitSnackVendor: boolean
): boolean {
  if (product.isPackage) return false;
  if (product.inStock === false) return false;
  if (!String(product.name || '').trim()) return false;

  // On dedicated Snack Box stores (e.g. Bite Bloom), all visible non-package items are selectable
  if (explicitSnackVendor) {
    return true;
  }

  const name = product.name || '';
  if (FULL_CAKE_OR_HAMPER_EXCLUDE_RE.test(name)) return false;
  const section = `${product.builderSection || ''} ${product.menuSection || ''}`;
  if (SNACK_SECTION_RE.test(section)) return true;
  if (SNACK_ITEM_NAME_RE.test(name)) return true;
  return false;
}

/**
 * Extracts all visible, selectable snack-box items for a vendor.
 * Automatically filters out unconfirmed placeholder items via filterPublicVendorProducts.
 */
export function getVendorSnackBoxItems(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories' | 'customBuilderMode' | 'products'>
): VendorProduct[] {
  if (vendor.marketplace === 'party') return [];
  const explicit = isExplicitSnackBoxVendor(vendor);
  if (!explicit && (vendor.customBuilderMode === 'catering' || CATERING_EXCLUDE_RE.test(vendor.category || ''))) {
    return [];
  }
  const publicProducts = filterPublicVendorProducts(vendor.products || []);
  return publicProducts.filter((p) => isSelectableSnackItem(p, explicit));
}

/**
 * Returns true when a vendor automatically qualifies for the interactive 3D Compose Your Snack Box builder.
 * - Explicit Snack Box stores (category "Snack Boxes & Party Platters" or customBuilderMode === 'snackbox'): activates with 2+ items.
 * - Other food bakers/kitchens (excluding pure catering): activates automatically once they list 3+ snack-box items.
 */
export function vendorHasSnackBoxBuilder(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories' | 'customBuilderMode' | 'products'>
): boolean {
  if (vendor.marketplace === 'party') return false;
  const explicit = isExplicitSnackBoxVendor(vendor);
  const items = getVendorSnackBoxItems(vendor);
  return explicit ? items.length >= 2 : items.length >= 3;
}

/**
 * Returns true if the storefront should open directly into the 3D Compose Your Snack Box view by default.
 */
export function isSnackBoxFocusedStore(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories' | 'customBuilderMode' | 'products'>
): boolean {
  if (!vendorHasSnackBoxBuilder(vendor)) return false;
  if (isExplicitSnackBoxVendor(vendor)) return true;
  const publicProducts = filterPublicVendorProducts(vendor.products || []);
  if (publicProducts.length === 0) return false;
  const snackCount = getVendorSnackBoxItems(vendor).length;
  return snackCount / publicProducts.length >= 0.7;
}

/**
 * Resolves the minimum number of snack boxes for a vendor (defaults to 1 unless the vendor set a bulk min).
 */
export function getVendorSnackBoxMinQty(
  vendor: Pick<
    Vendor,
    'marketplace' | 'customBuilderMinQty' | 'customBuilderMode' | 'category' | 'extraCategories'
  >
): number {
  if (
    typeof vendor.customBuilderMinQty === 'number' &&
    Number.isFinite(vendor.customBuilderMinQty) &&
    vendor.customBuilderMinQty > 0
  ) {
    return Math.max(1, Math.min(5000, Math.round(vendor.customBuilderMinQty)));
  }
  return isExplicitSnackBoxVendor(vendor) ? 10 : 1;
}

/**
 * Computes transparent per-box and bulk totals using ONLY the vendor's real item prices + optional packaging fee.
 */
export function resolveSnackBoxPricing(
  vendor: Pick<
    Vendor,
    | 'marketplace'
    | 'customBuilderPackagingUsd'
    | 'customBuilderMinQty'
    | 'customBuilderMode'
    | 'category'
    | 'extraCategories'
  >,
  slots: SnackBoxSlotItem[],
  requestedBoxCount: number,
  currency: CurrencyCode
): SnackBoxPricingResult {
  const minBoxes = getVendorSnackBoxMinQty(vendor);
  const boxCount = Math.max(minBoxes, Math.min(5000, Math.round(requestedBoxCount || minBoxes)));
  const rawPackagingUsd =
    typeof vendor.customBuilderPackagingUsd === 'number' &&
    Number.isFinite(vendor.customBuilderPackagingUsd) &&
    vendor.customBuilderPackagingUsd > 0
      ? vendor.customBuilderPackagingUsd
      : 0;

  const hasUnconfirmedItems = slots.some(
    (s) =>
      isProductPriceUnconfirmed(s.product) ||
      !Number.isFinite(Number(s.product.priceUsd)) ||
      Number(s.product.priceUsd) <= 0
  );

  let perBoxItemsUsd: number;
  let packagingUsd: number;
  let perBoxTotalUsd: number;
  let grandTotalUsd: number;

  if (hasUnconfirmedItems) {
    perBoxItemsUsd = 0;
    packagingUsd = rawPackagingUsd;
    perBoxTotalUsd = 0;
    grandTotalUsd = 0;
  } else if (currency !== 'USD') {
    const perBoxItemsLocal = slots.reduce(
      (sum, s) => sum + usdToLocal(Number(s.product.priceUsd) || 0, currency),
      0
    );
    const packagingLocal = rawPackagingUsd > 0 ? usdToLocal(rawPackagingUsd, currency) : 0;
    const perBoxTotalLocal = slots.length > 0 ? perBoxItemsLocal + packagingLocal : 0;
    const grandTotalLocal = perBoxTotalLocal * boxCount;
    perBoxItemsUsd = localToUsd(perBoxItemsLocal, currency);
    packagingUsd = localToUsd(packagingLocal, currency);
    perBoxTotalUsd = localToUsd(perBoxTotalLocal, currency);
    grandTotalUsd = localToUsd(grandTotalLocal, currency);
  } else {
    perBoxItemsUsd = slots.reduce((sum, s) => sum + (Number(s.product.priceUsd) || 0), 0);
    packagingUsd = rawPackagingUsd;
    perBoxTotalUsd = slots.length > 0 ? perBoxItemsUsd + packagingUsd : 0;
    grandTotalUsd = perBoxTotalUsd * boxCount;
  }

  const hasExactTotal = slots.length > 0 && !hasUnconfirmedItems && perBoxTotalUsd > 0;

  const parts: string[] = [];
  if (hasUnconfirmedItems) {
    parts.push('Exact box price confirmed on quote');
  } else if (perBoxTotalUsd > 0) {
    parts.push(`${formatMoney(perBoxTotalUsd, currency)} per box`);
  }
  if (!hasUnconfirmedItems && packagingUsd > 0) {
    parts.push(`includes ${formatMoney(packagingUsd, currency)} box packaging`);
  }
  if (minBoxes > 1) {
    parts.push(`minimum ${minBoxes} boxes`);
  } else {
    parts.push('order from 1 box onwards');
  }

  return {
    perBoxItemsUsd,
    packagingUsd,
    perBoxTotalUsd,
    boxCount,
    grandTotalUsd,
    minBoxes,
    hasUnconfirmedItems,
    hasExactTotal,
    pricingNote: parts.join(' · '),
  };
}

export function summarizeSnackBoxMix(
  slots: SnackBoxSlotItem[]
): Array<{ product: VendorProduct; qty: number }> {
  const map = new Map<string, { product: VendorProduct; qty: number }>();
  for (const s of slots) {
    const existing = map.get(s.product.id);
    if (existing) {
      existing.qty += 1;
    } else {
      map.set(s.product.id, { product: s.product, qty: 1 });
    }
  }
  return Array.from(map.values());
}

export function formatSnackBoxDisplayName(
  boxSize: SnackBoxSize,
  slots: SnackBoxSlotItem[]
): string {
  const mix = summarizeSnackBoxMix(slots);
  const mixText = mix.map((m) => `${m.qty}× ${m.product.name}`).join(', ');
  return `Custom Snack Box (${boxSize} items): ${mixText}`;
}
