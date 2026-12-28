import { isProductPriceUnconfirmed } from './vendorCatalogRules.js';

export type ShopItemType = 'product' | 'menu_item' | 'package';
export type VendorShopVisibility = 'selected_items' | 'hide_all';
export type ProductPhotoStatus = 'real' | 'missing' | 'placeholder';
export type ProductPriceStatus = 'real' | 'missing' | 'unconfirmed';

export interface ShopVendorLike {
  id?: string;
  slug?: string;
  name?: string;
  status?: string;
  isDemo?: boolean;
  category?: string;
  extraCategories?: string[];
  marketplace?: 'food' | 'party' | string;
  planTier?: string;
  shopVisibility?: VendorShopVisibility | string;
  orderingConfig?: {
    shopVisibility?: VendorShopVisibility | string;
  } | null;
}

export interface ShopProductLike {
  id?: string;
  name?: string;
  serves?: string;
  unitType?: string;
  priceUsd?: number;
  priceUnconfirmed?: boolean;
  priceConfirmed?: boolean;
  variants?: Array<{ priceUsd?: number; label?: string; serves?: string }>;
  image?: string;
  inStock?: boolean;
  menuSection?: string;
  builderSection?: string;
  isPackage?: boolean;
  minOrderQty?: number;
  showInShop?: boolean;
  itemType?: ShopItemType | string;
  adminHiddenFromShop?: boolean;
  adminHiddenReason?: string;
  adminFeaturedInShop?: boolean;
}

export interface ProductShopEligibility {
  shownInShop: boolean;
  itemType: ShopItemType;
  effectiveShowInShop: boolean;
  isExplicitShowInShop: boolean;
  photoStatus: ProductPhotoStatus;
  priceStatus: ProductPriceStatus;
  effectivePriceUsd: number;
  isPerGuest: boolean;
  perGuestUnit: 'guest' | 'plate' | 'pax' | null;
  vendorShopVisibility: VendorShopVisibility;
  adminHidden: boolean;
  adminHiddenReason?: string;
  adminFeatured: boolean;
  reasons: string[];
}

const CATERING_OR_LIVE_COUNTER_RE = /\b(catering|live\s+counters?)\b/i;
const PER_GUEST_UNIT_RE =
  /\b(per\s*(guest|plate|pax|person|head)|serves\s*1\s*pax)\b|\/\s*(guest|plate|pax|person)\b/i;
const ADDON_MENU_RE = /\b(add[\s-]?ons?)\b/i;
const PACKAGE_NAME_RE = /\b(package|hamper|combo|party\s+pack|gift\s+box|meal\s+box|snack\s+box)\b/i;

const PLACEHOLDER_IMAGE_PATTERNS = [
  '/src/assets/images/',
  'cat-bakers.png',
  'images.unsplash.com',
  'unsplash.com/',
  'images.pexels.com',
  'pexels.com/',
  'pixabay.com/',
  'placeholder',
  'og-cover.png',
  'data:image/svg+xml',
];

export function isValidShopItemType(val: unknown): val is ShopItemType {
  return val === 'product' || val === 'menu_item' || val === 'package';
}

export function isValidVendorShopVisibility(val: unknown): val is VendorShopVisibility {
  return val === 'selected_items' || val === 'hide_all';
}

export function getVendorShopVisibility(vendor: ShopVendorLike | null | undefined): VendorShopVisibility {
  if (!vendor) return 'selected_items';
  if (vendor.shopVisibility === 'hide_all') return 'hide_all';
  if (vendor.orderingConfig?.shopVisibility === 'hide_all') return 'hide_all';
  return 'selected_items';
}

export function isCateringOrLiveCounterVendor(vendor: ShopVendorLike | null | undefined): boolean {
  if (!vendor) return false;
  const cats = [vendor.category || '', ...(Array.isArray(vendor.extraCategories) ? vendor.extraCategories : [])];
  return cats.some((c) => CATERING_OR_LIVE_COUNTER_RE.test(c));
}

export function getProductPhotoStatus(image?: string | null): ProductPhotoStatus {
  const trimmed = typeof image === 'string' ? image.trim() : '';
  if (!trimmed) return 'missing';
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_IMAGE_PATTERNS.some((pat) => lower.includes(pat))) {
    return 'placeholder';
  }
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/') ||
    lower.startsWith('/')
  ) {
    return 'real';
  }
  return 'placeholder';
}

export function hasRealProductPhoto(image?: string | null): boolean {
  return getProductPhotoStatus(image) === 'real';
}

export function getEffectiveProductPriceUsd(product: ShopProductLike | null | undefined): number {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const validPrices = product.variants
      .map((v) => Number(v?.priceUsd))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (validPrices.length > 0) {
      return Math.min(...validPrices);
    }
  }
  const base = Number(product.priceUsd);
  return Number.isFinite(base) && base > 0 ? base : 0;
}

/**
 * Returns the variant index whose price matches getEffectiveProductPriceUsd (the lowest
 * positive-priced variant, or 0 if no variant has a positive price). Ensures the default
 * variant shown on /shop/p/:vendor/:product always matches the exact price in google-products.xml.
 */
export function getDefaultProductVariantIndex(product: ShopProductLike | null | undefined): number {
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) {
    return 0;
  }
  let bestIdx = -1;
  let bestPrice = Infinity;
  for (let i = 0; i < product.variants.length; i += 1) {
    const p = Number(product.variants[i]?.priceUsd);
    if (Number.isFinite(p) && p > 0 && p < bestPrice) {
      bestPrice = p;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? bestIdx : 0;
}

export function detectPerGuestUnit(product: ShopProductLike | null | undefined): 'guest' | 'plate' | 'pax' | null {
  if (!product) return null;
  const serves = (product.serves || '').trim();
  const name = (product.name || '').trim();
  const section = (product.menuSection || '').trim();
  const combined = `${serves} ${name} ${section}`;

  if (/\bper\s*plate\b|\/\s*plate\b/i.test(combined)) return 'plate';
  if (/\bper\s*(guest|person|head)\b|\/\s*(guest|person)\b/i.test(combined)) return 'guest';
  if (product.unitType === 'pax' || /\b(per\s*pax|serves\s*1\s*pax)\b|\/\s*pax\b/i.test(combined)) {
    return 'pax';
  }
  return null;
}

export function isPerGuestPriced(product: ShopProductLike | null | undefined): boolean {
  if (!product) return false;
  if (product.unitType === 'pax') return true;
  const combined = `${product.serves || ''} ${product.name || ''} ${product.menuSection || ''}`;
  return PER_GUEST_UNIT_RE.test(combined);
}

export function inferProductItemType(
  vendor: ShopVendorLike | null | undefined,
  product: ShopProductLike | null | undefined
): ShopItemType {
  if (!product) return 'product';
  if (isValidShopItemType(product.itemType)) {
    return product.itemType;
  }
  if (product.isPackage === true) {
    return 'package';
  }
  const sectionText = `${product.menuSection || ''} ${product.builderSection || ''}`;
  if (
    isCateringOrLiveCounterVendor(vendor) ||
    isPerGuestPriced(product) ||
    ADDON_MENU_RE.test(sectionText) ||
    ADDON_MENU_RE.test(product.name || '')
  ) {
    return 'menu_item';
  }
  if (PACKAGE_NAME_RE.test(product.name || '')) {
    return 'package';
  }
  return 'product';
}

export function resolveProductShowInShop(
  vendor: ShopVendorLike | null | undefined,
  product: ShopProductLike | null | undefined
): boolean {
  if (!product) return false;
  // Never overwrite an explicit choice set by a vendor or admin
  if (typeof product.showInShop === 'boolean') {
    return product.showInShop;
  }
  const inferredType = inferProductItemType(vendor, product);
  if (
    inferredType === 'menu_item' ||
    isCateringOrLiveCounterVendor(vendor) ||
    isPerGuestPriced(product)
  ) {
    return false;
  }
  const hasName = Boolean((product.name || '').trim());
  const hasPhoto = hasRealProductPhoto(product.image);
  const hasPrice = getEffectiveProductPriceUsd(product) > 0;
  return hasName && hasPhoto && hasPrice;
}

export function isLiveNonDemoVendor(vendor: ShopVendorLike | null | undefined): boolean {
  if (!vendor) return false;
  if (vendor.isDemo) return false;
  if (vendor.status === 'paused' || vendor.status === 'pending_review') return false;
  return true;
}

export function getProductShopEligibility(
  vendor: ShopVendorLike | null | undefined,
  product: ShopProductLike | null | undefined
): ProductShopEligibility {
  const itemType = inferProductItemType(vendor, product);
  const isExplicitShowInShop = typeof product?.showInShop === 'boolean';
  const effectiveShowInShop = resolveProductShowInShop(vendor, product);
  const photoStatus = getProductPhotoStatus(product?.image);
  const effectivePriceUsd = getEffectiveProductPriceUsd(product);
  const priceUnconfirmed = isProductPriceUnconfirmed(product);
  const priceStatus: ProductPriceStatus = priceUnconfirmed
    ? 'unconfirmed'
    : effectivePriceUsd > 0
      ? 'real'
      : 'missing';
  const perGuestUnit = detectPerGuestUnit(product);
  const isPerGuest = Boolean(perGuestUnit) || isPerGuestPriced(product);
  const vendorShopVisibility = getVendorShopVisibility(vendor);
  const adminHidden = product?.adminHiddenFromShop === true;
  const adminHiddenReason = product?.adminHiddenReason?.trim() || undefined;
  const adminFeatured = product?.adminFeaturedInShop === true;

  const reasons: string[] = [];
  if (!isLiveNonDemoVendor(vendor)) {
    reasons.push(vendor?.isDemo ? 'Demo store' : 'Store not active');
  }
  if (vendorShopVisibility === 'hide_all') {
    reasons.push('Store hidden from Shop');
  }
  if (adminHidden) {
    reasons.push(adminHiddenReason ? `Admin hidden: ${adminHiddenReason}` : 'Hidden by admin');
  }
  if (!effectiveShowInShop) {
    reasons.push(
      itemType === 'menu_item' && !isExplicitShowInShop
        ? 'Menu item (store page only by default)'
        : 'Show in Shop is OFF'
    );
  }
  if (product?.inStock === false) {
    reasons.push('Sold out');
  }
  if (!(product?.name || '').trim()) {
    reasons.push('Missing product name');
  }
  if (photoStatus === 'missing') {
    reasons.push('Missing product photo');
  } else if (photoStatus === 'placeholder') {
    reasons.push('Placeholder or stock photo');
  }
  if (priceStatus === 'unconfirmed') {
    reasons.push('Price unconfirmed (₹84 placeholder — pending vendor confirmation)');
  } else if (priceStatus === 'missing') {
    reasons.push('Missing price');
  }

  return {
    shownInShop: reasons.length === 0,
    itemType,
    effectiveShowInShop,
    isExplicitShowInShop,
    photoStatus,
    priceStatus,
    effectivePriceUsd,
    isPerGuest,
    perGuestUnit,
    vendorShopVisibility,
    adminHidden,
    adminHiddenReason,
    adminFeatured,
    reasons,
  };
}

export function isProductShownInShop(
  vendor: ShopVendorLike | null | undefined,
  product: ShopProductLike | null | undefined
): boolean {
  return getProductShopEligibility(vendor, product).shownInShop;
}

export function formatPerGuestPriceLabel(
  formattedPrice: string,
  product: ShopProductLike | null | undefined
): string {
  const unit = detectPerGuestUnit(product);
  const unitWord = unit === 'plate' ? 'per plate' : 'per guest';
  const minQty =
    typeof product?.minOrderQty === 'number' && Number.isFinite(product.minOrderQty) && product.minOrderQty > 1
      ? Math.round(product.minOrderQty)
      : null;
  if (minQty) {
    const noun = unit === 'plate' ? 'plates' : 'guests';
    return `${formattedPrice} ${unitWord}, minimum ${minQty} ${noun}`;
  }
  return `${formattedPrice} ${unitWord}`;
}

export function formatShopItemTypeLabel(itemType: ShopItemType): string {
  if (itemType === 'menu_item') return 'Menu item (catering add-on)';
  if (itemType === 'package') return 'Package';
  return 'Product';
}

function normalizeProductBaseSlug(name?: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Legacy slug format (`<name>-<last6OfId>`) kept solely so old indexed URLs
 * resolve and permanently 301-redirect to the clean canonical product slug.
 */
export function buildLegacyShopProductSlug(
  product: Pick<ShopProductLike, 'id' | 'name'>
): string {
  const base = normalizeProductBaseSlug(product.name);
  const suffix = (product.id || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(-6);
  if (!base) return suffix || 'item';
  return suffix ? `${base}-${suffix}` : base;
}

/**
 * Clean canonical Shop product slug (e.g. `chocolate-rum-cake`).
 * Never appends ugly internal IDs like `preset-1` or `prod-1795...`.
 * When `siblingProducts` contains multiple items with the exact same name on
 * the same storefront, deterministically appends `-2`, `-3`, etc. for the
 * 2nd/3rd occurrence so every item keeps a unique, readable URL.
 */
export function buildShopProductSlug(
  product: Pick<ShopProductLike, 'id' | 'name'>,
  siblingProducts?: ReadonlyArray<Pick<ShopProductLike, 'id' | 'name'>>
): string {
  const base = normalizeProductBaseSlug(product.name);
  if (!base) {
    const cleanId = (product.id || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    return cleanId || 'item';
  }
  if (siblingProducts && siblingProducts.length > 1) {
    const sameBase = siblingProducts.filter(
      (s) => normalizeProductBaseSlug(s.name) === base
    );
    if (sameBase.length > 1) {
      let idx = -1;
      if (product.id) {
        idx = sameBase.findIndex((s) => s.id === product.id);
      }
      if (idx === -1) {
        idx = sameBase.indexOf(product);
      }
      if (idx > 0) {
        return `${base}-${idx + 1}`;
      }
    }
  }
  return base;
}

/**
 * Resolves a product from a vendor's product array using:
 *  1. Clean canonical slug (`chocolate-rum-cake`, `red-velvet-jar-2`)
 *  2. Legacy 6-char suffix slug (`chocolate-rum-cake-reset1`)
 *  3. Raw product ID (`preset-1`, `prod-1795441911393`, `christmas-...`)
 *  4. Exact normalized base name fallback
 */
export function findShopProductBySlug<T extends Pick<ShopProductLike, 'id' | 'name'>>(
  products: ReadonlyArray<T>,
  rawSlug: string
): T | undefined {
  const needle = (rawSlug || '').trim().toLowerCase();
  if (!needle || !products.length) return undefined;

  const byCanonical = products.find(
    (p) => buildShopProductSlug(p, products).toLowerCase() === needle
  );
  if (byCanonical) return byCanonical;

  const byLegacy = products.find(
    (p) => buildLegacyShopProductSlug(p).toLowerCase() === needle
  );
  if (byLegacy) return byLegacy;

  const byId = products.find((p) => (p.id || '').toLowerCase() === needle);
  if (byId) return byId;

  return products.find((p) => normalizeProductBaseSlug(p.name) === needle);
}

/**
 * Interleave Shop items across vendors in round-robin order so that each page of
 * `pageSize` items contains at most `maxPerVendorPerPage` items from any single vendor.
 * Admin-featured items still appear first within each vendor's queue (and featured vendors
 * are prioritized in the round-robin order).
 */
export function applyShopAntiFlooding<
  T extends {
    vendor: { id: string; planTier?: string };
    product: { adminFeaturedInShop?: boolean; id: string };
  },
>(entries: T[], maxPerVendorPerPage = 6, pageSize = 24): T[] {
  if (entries.length <= 1) return entries;

  const queues = new Map<string, T[]>();
  const vendorPriority = new Map<string, number>();

  for (const entry of entries) {
    const vid = entry.vendor.id;
    let q = queues.get(vid);
    if (!q) {
      q = [];
      queues.set(vid, q);
      vendorPriority.set(vid, 0);
    }
    q.push(entry);
    const curPrio = vendorPriority.get(vid) ?? 0;
    const itemPrio =
      (entry.product.adminFeaturedInShop ? 4 : 0) +
      (entry.vendor.planTier === 'business' || entry.vendor.planTier === 'pro' ? 2 : 1);
    if (itemPrio > curPrio) {
      vendorPriority.set(vid, itemPrio);
    }
  }

  // Within each vendor queue, put admin-featured items first
  for (const q of queues.values()) {
    q.sort((a, b) => {
      const af = a.product.adminFeaturedInShop ? 1 : 0;
      const bf = b.product.adminFeaturedInShop ? 1 : 0;
      return bf - af;
    });
  }

  const vendorOrder = Array.from(queues.keys()).sort(
    (a, b) => (vendorPriority.get(b) ?? 0) - (vendorPriority.get(a) ?? 0)
  );

  const result: T[] = [];
  const total = entries.length;
  let guard = 0;

  while (result.length < total && guard < total + vendorOrder.length * 4) {
    guard += 1;
    const pageCounts = new Map<string, number>();
    let pageAdded = 0;
    let madeProgressInPage = true;

    while (pageAdded < pageSize && result.length < total && madeProgressInPage) {
      madeProgressInPage = false;
      for (const vid of vendorOrder) {
        if (pageAdded >= pageSize || result.length >= total) break;
        const q = queues.get(vid);
        if (!q || q.length === 0) continue;
        const used = pageCounts.get(vid) ?? 0;
        if (used >= maxPerVendorPerPage) continue;
        const nextItem = q.shift();
        if (!nextItem) continue;
        result.push(nextItem);
        pageCounts.set(vid, used + 1);
        pageAdded += 1;
        madeProgressInPage = true;
      }
    }

    if (pageAdded === 0) break;
  }

  return result;
}
