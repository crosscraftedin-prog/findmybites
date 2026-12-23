import {
  CurrencyCode,
  Vendor,
  VendorProduct,
  formatMoney,
} from '../data/vendors';
import {
  filterPublicVendorProducts,
  isProductPriceUnconfirmed,
} from './vendorCatalogRules';

export type CookieBoxSize = 4 | 6 | 12;

export const COOKIE_BOX_SIZES: readonly CookieBoxSize[] = [4, 6, 12] as const;

const COOKIE_KEYWORD_RE = /\b(cookie|cookies|brookie|brookies)\b/i;
const ASSORTED_BOX_RE = /\b(assorted|box|boxes|combo|hamper|gift\s*pack|gift\s*box|tin|platter|pack\s*of\s*(?:4|6|8|10|12))\b/i;
const MULTI_ITEM_HAMPER_RE = /\b(hamper|gift\s*basket|festive\s*hamper)\b/i;
const PER_PIECE_RE = /\b(1\s*(?:pc|pcs|piece|pieces|cookie|cookies|unit|nos)|per\s*(?:pc|piece|cookie)|each|single)\b/i;

export interface CookieBoxSlotItem {
  slotId: string;
  product: VendorProduct;
}

export interface CookieBoxPricingResult {
  /**
   * 'per_piece' -> every cookie flavor is priced per single cookie; totalUsd is exact sum.
   * 'assorted_box' -> vendor lists an Assorted Cookie Box product matching this box size; totalUsd is that real SKU price.
   * 'quote_required' -> vendor lists cookies by weight pack (e.g. 250g) with no matching box SKU; never invent a fake checkout price.
   */
  mode: 'per_piece' | 'assorted_box' | 'quote_required';
  totalUsd: number | null;
  referenceProduct?: VendorProduct;
  pricingNote: string;
}

/**
 * Returns true if a product represents a cookie item (flavor or assorted cookie box).
 */
export function isCookieItem(product: Pick<VendorProduct, 'name' | 'menuSection' | 'builderSection' | 'description'>): boolean {
  const nameAndSec = `${product.name || ''} ${product.menuSection || ''} ${product.builderSection || ''}`;
  if (COOKIE_KEYWORD_RE.test(nameAndSec)) {
    // Exclude general holiday gift hampers that only mention "cookies" inside a hamper name
    if (MULTI_ITEM_HAMPER_RE.test(product.name || '') && !/\bcookies?\s+hamper\b/i.test(product.name || '')) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Returns true if a product is a selectable individual cookie flavor (not an assorted box/hamper).
 */
export function isSelectableCookieFlavor(product: VendorProduct): boolean {
  if (!isCookieItem(product)) return false;
  if (product.isPackage) return false;
  if (ASSORTED_BOX_RE.test(product.name || '')) return false;
  return true;
}

/**
 * Returns true if the cookie flavor is priced per individual cookie piece (rather than a 250g/500g pack).
 */
export function isPerPieceCookieProduct(product: VendorProduct): boolean {
  if (isProductPriceUnconfirmed(product) || !(Number(product.priceUsd) > 0)) {
    return false;
  }
  const qty = Number(product.unitQuantity);
  if (product.unitType === 'pcs' && (!Number.isFinite(qty) || qty <= 1)) {
    return true;
  }
  if (PER_PIECE_RE.test(product.serves || '')) {
    return true;
  }
  return false;
}

/**
 * Extracts all visible, selectable cookie flavor products for a vendor.
 * Automatically excludes hidden unconfirmed-price placeholders via filterPublicVendorProducts.
 */
export function getVendorCookieFlavors(vendor: Pick<Vendor, 'products'>): VendorProduct[] {
  const publicProducts = filterPublicVendorProducts(vendor.products || []);
  const individualFlavors = publicProducts.filter(
    (p) => p.inStock !== false && isSelectableCookieFlavor(p)
  );
  if (individualFlavors.length >= 2) {
    return individualFlavors;
  }
  // Fallback: include out-of-stock or box-named cookie items only if still clearly cookie SKUs
  const allCookies = publicProducts.filter(
    (p) => p.inStock !== false && isCookieItem(p) && !MULTI_ITEM_HAMPER_RE.test(p.name || '')
  );
  return allCookies;
}

/**
 * Finds the vendor's real Assorted Cookies Box SKU if they listed one (e.g. "Assorted Cookies Box").
 */
export function findVendorAssortedCookieBoxSku(vendor: Pick<Vendor, 'products'>): VendorProduct | undefined {
  const publicProducts = filterPublicVendorProducts(vendor.products || []);
  return publicProducts.find(
    (p) =>
      p.inStock !== false &&
      isCookieItem(p) &&
      ASSORTED_BOX_RE.test(p.name || '') &&
      !MULTI_ITEM_HAMPER_RE.test(p.name || '') &&
      !isProductPriceUnconfirmed(p) &&
      Number.isFinite(p.priceUsd) &&
      p.priceUsd > 0
  );
}

/**
 * Returns true when a vendor qualifies for the interactive "Compose Your Cookie Box" builder.
 * Automatically activates as soon as a vendor lists 2+ visible cookie flavors.
 */
export function vendorHasCookieBoxBuilder(vendor: Pick<Vendor, 'marketplace' | 'products'>): boolean {
  if (vendor.marketplace === 'party') return false;
  return getVendorCookieFlavors(vendor).length >= 2;
}

/**
 * Returns true if cookies make up the majority (>= 60%) of a vendor's visible menu,
 * so their storefront opens directly into the Compose Your Cookie Box experience.
 */
export function isCookieFocusedStore(vendor: Pick<Vendor, 'marketplace' | 'products'>): boolean {
  if (!vendorHasCookieBoxBuilder(vendor)) return false;
  const publicProducts = filterPublicVendorProducts(vendor.products || []);
  if (publicProducts.length === 0) return false;
  const cookieCount = publicProducts.filter((p) => isCookieItem(p)).length;
  return cookieCount / publicProducts.length >= 0.6;
}

/**
 * Computes honest, transparent box pricing without ever fabricating unconfirmed prices.
 */
export function resolveCookieBoxPricing(
  vendor: Pick<Vendor, 'products'>,
  selectedSlots: CookieBoxSlotItem[],
  boxSize: CookieBoxSize,
  currency: CurrencyCode
): CookieBoxPricingResult {
  const flavors = getVendorCookieFlavors(vendor);
  const allPerPiece =
    flavors.length > 0 &&
    (selectedSlots.length > 0
      ? selectedSlots.every((s) => isPerPieceCookieProduct(s.product))
      : flavors.every((f) => isPerPieceCookieProduct(f)));

  if (allPerPiece) {
    const totalUsd = selectedSlots.reduce((sum, s) => sum + (Number(s.product.priceUsd) || 0), 0);
    return {
      mode: 'per_piece',
      totalUsd,
      pricingNote: 'Total updates live from each cookie’s listed price.',
    };
  }

  const assortedBoxSku = findVendorAssortedCookieBoxSku(vendor);
  if (assortedBoxSku) {
    // Match exact real SKU price for Box of 6 (standard assorted box), or confirm for other sizes
    const skuNameAndServes = `${assortedBoxSku.name || ''} ${assortedBoxSku.serves || ''}`;
    const explicitCountMatch = skuNameAndServes.match(/\b(?:box\s*of|pack\s*of)?\s*(4|6|12)\s*(?:pcs|pieces|cookies)?\b/i);
    const skuBoxSize: CookieBoxSize = explicitCountMatch
      ? (Number(explicitCountMatch[1]) as CookieBoxSize)
      : 6;

    if (boxSize === skuBoxSize) {
      return {
        mode: 'assorted_box',
        totalUsd: assortedBoxSku.priceUsd,
        referenceProduct: assortedBoxSku,
        pricingNote: `Priced using ${assortedBoxSku.name}${assortedBoxSku.serves ? ` (${assortedBoxSku.serves})` : ''} · ${formatMoney(assortedBoxSku.priceUsd, currency)}`,
      };
    }

    return {
      mode: 'quote_required',
      totalUsd: null,
      referenceProduct: assortedBoxSku,
      pricingNote: `Vendor lists ${assortedBoxSku.name} at ${formatMoney(assortedBoxSku.priceUsd, currency)} (box of ${skuBoxSize}). Exact price for a box of ${boxSize} will be confirmed by the baker.`,
    };
  }

  return {
    mode: 'quote_required',
    totalUsd: null,
    pricingNote:
      'Flavors are listed by pack weight — the baker will confirm your custom assorted box total on order.',
  };
}

/**
 * Formats a clean human-readable breakdown of the composed cookie box for cart, checkout, and WhatsApp.
 */
export function summarizeCookieBoxMix(slots: CookieBoxSlotItem[]): Array<{ product: VendorProduct; qty: number }> {
  const counts = new Map<string, { product: VendorProduct; qty: number }>();
  for (const slot of slots) {
    const existing = counts.get(slot.product.id);
    if (existing) {
      existing.qty += 1;
    } else {
      counts.set(slot.product.id, { product: slot.product, qty: 1 });
    }
  }
  return Array.from(counts.values());
}

export function formatCookieBoxDisplayName(boxSize: CookieBoxSize, slots: CookieBoxSlotItem[]): string {
  const mix = summarizeCookieBoxMix(slots);
  const mixText = mix.map((m) => `${m.qty}× ${m.product.name}`).join(', ');
  return `Custom Cookie Box (${boxSize} pcs): ${mixText}`;
}
