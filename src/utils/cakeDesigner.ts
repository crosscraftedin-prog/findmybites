import { CurrencyCode, Vendor, VendorProduct, formatMoney } from '../data/vendors';
import { isProductPriceUnconfirmed } from './vendorCatalogRules';

export type CakeShapeId = 'round' | 'heart' | 'square';
export type CakeDesignId = 'drip' | 'flowers' | 'sprinkles' | 'classic';
export type CakeWeightId = '0.5kg' | '1kg' | '1.5kg' | '2kg' | '3kg';

export interface CakeFlavourOption {
  id: string;
  name: string;
  shortName: string;
  frosting: string;
  frostingShade: string;
  sponge: string;
  drip: string;
  accent: string;
  textColor: string;
  swatchRing: string;
  description: string;
}

export interface CakeWeightOption {
  id: CakeWeightId;
  label: string;
  serves: string;
  tiers: 1 | 2;
  multiplier: number;
}

export interface CakeShapeOption {
  id: CakeShapeId;
  label: string;
}

export interface CakeDesignOption {
  id: CakeDesignId;
  label: string;
  hint: string;
}

export interface ComposedCustomCakePayload {
  displayName: string;
  flavour: CakeFlavourOption;
  weight: CakeWeightOption;
  shape: CakeShapeOption;
  design: CakeDesignOption;
  eggless: boolean;
  cakeText: string;
  cardMessage: string;
  occasionDate: string;
  estimatedUsd: number | null;
  referenceProduct: VendorProduct;
  summaryNotes: string;
}

export const CAKE_FLAVOURS: CakeFlavourOption[] = [
  {
    id: 'chocolate-truffle',
    name: 'Belgian Chocolate Truffle',
    shortName: 'Chocolate',
    frosting: '#6D3F2A',
    frostingShade: '#4B2819',
    sponge: '#3D1F13',
    drip: '#2A130B',
    accent: '#C9976B',
    textColor: '#FFF5E8',
    swatchRing: '#4B2819',
    description: 'Silky dark ganache over rich cocoa sponge',
  },
  {
    id: 'red-velvet',
    name: 'Red Velvet Cream Cheese',
    shortName: 'Red Velvet',
    frosting: '#FBF5EE',
    frostingShade: '#EADBC9',
    sponge: '#8F2131',
    drip: '#A62639',
    accent: '#9E2235',
    textColor: '#7C1A28',
    swatchRing: '#A62639',
    description: 'Velvety crimson crumb with tangy cream cheese',
  },
  {
    id: 'vanilla-berry',
    name: 'Madagascar Vanilla Berry',
    shortName: 'Vanilla Berry',
    frosting: '#FFF9F0',
    frostingShade: '#EFE2CC',
    sponge: '#F2D9AA',
    drip: '#D8677B',
    accent: '#D8677B',
    textColor: '#5B3424',
    swatchRing: '#D8677B',
    description: 'Whipped vanilla bean cream & berry compote',
  },
  {
    id: 'butterscotch',
    name: 'Caramel Butterscotch',
    shortName: 'Butterscotch',
    frosting: '#F9E4BE',
    frostingShade: '#E2C088',
    sponge: '#D9A55A',
    drip: '#B4681E',
    accent: '#C97B2B',
    textColor: '#582F0E',
    swatchRing: '#C97B2B',
    description: 'Toasted praline crunch & golden caramel',
  },
  {
    id: 'strawberry',
    name: 'Fresh Strawberry Cream',
    shortName: 'Strawberry',
    frosting: '#FCDFE6',
    frostingShade: '#EEBAC8',
    sponge: '#F3B4C2',
    drip: '#C84363',
    accent: '#D95575',
    textColor: '#7A2037',
    swatchRing: '#D95575',
    description: 'Light berry cream & fresh strawberry glaze',
  },
  {
    id: 'rasmalai',
    name: 'Saffron Rasmalai',
    shortName: 'Rasmalai',
    frosting: '#FBF0CE',
    frostingShade: '#E9D294',
    sponge: '#F0D388',
    drip: '#D2921F',
    accent: '#98A852',
    textColor: '#663D09',
    swatchRing: '#D2921F',
    description: 'Cardamom-saffron milk soak & pistachio crumble',
  },
  {
    id: 'lotus-biscoff',
    name: 'Lotus Biscoff Caramel',
    shortName: 'Biscoff',
    frosting: '#EACBA4',
    frostingShade: '#CE9F6B',
    sponge: '#BD864E',
    drip: '#8C4E1F',
    accent: '#9E5A25',
    textColor: '#4A250C',
    swatchRing: '#9E5A25',
    description: 'Spiced caramelized biscuit spread & crunch',
  },
  {
    id: 'pistachio-rose',
    name: 'Pistachio Rose',
    shortName: 'Pistachio',
    frosting: '#DCE8C9',
    frostingShade: '#B8CC98',
    sponge: '#A9C283',
    drip: '#C86D86',
    accent: '#C86D86',
    textColor: '#344A1E',
    swatchRing: '#7E9C55',
    description: 'Roasted pistachio cream & fragrant rose petals',
  },
];

export const CAKE_WEIGHTS: CakeWeightOption[] = [
  { id: '0.5kg', label: '0.5 kg', serves: 'Serves 4–6', tiers: 1, multiplier: 0.58 },
  { id: '1kg', label: '1 kg', serves: 'Serves 8–10', tiers: 1, multiplier: 1 },
  { id: '1.5kg', label: '1.5 kg', serves: 'Serves 12–15', tiers: 1, multiplier: 1.46 },
  { id: '2kg', label: '2 kg', serves: 'Serves 18–22', tiers: 2, multiplier: 1.95 },
  { id: '3kg', label: '3 kg · 2-Tier', serves: 'Serves 28–35', tiers: 2, multiplier: 2.85 },
];

export const CAKE_SHAPES: CakeShapeOption[] = [
  { id: 'round', label: 'Round' },
  { id: 'heart', label: 'Heart' },
  { id: 'square', label: 'Square' },
];

export const CAKE_DESIGNS: CakeDesignOption[] = [
  { id: 'drip', label: 'Ganache Drip', hint: 'Glossy hand-poured drip' },
  { id: 'flowers', label: 'Buttercream Florals', hint: 'Hand-piped rosettes' },
  { id: 'sprinkles', label: 'Festive Sprinkles', hint: 'Confetti & gold pearls' },
  { id: 'classic', label: 'Minimalist Satin', hint: 'Smooth artisanal finish' },
];

const CAKE_CATEGORY_REGEX =
  /\b(bakers?\s*&?\s*cakes?|custom\s*cakes?|home\s*bakers?|bakery|patisserie|cake\s*shop|cakes?)\b/i;

const NON_CAKE_CATEGORY_REGEX =
  /\b(catering|snack\s*box|party\s*platter|home\s*food|tiffin|biryani|chaat|pickle|masala|balloon|decor|event|planner|entertainment|mascot)\b/i;

/**
 * Returns true when a storefront is a bakery, home baker, or custom cake shop
 * and should offer the interactive Visual Custom Cake Designer.
 */
export function vendorHasCustomCakeDesigner(vendor: Vendor): boolean {
  if (!vendor || vendor.marketplace === 'party') return false;

  const categoryText = `${vendor.category || ''} ${(vendor.extraCategories || []).join(' ')}`;
  if (CAKE_CATEGORY_REGEX.test(categoryText)) {
    return true;
  }

  // Do not attach a custom cake builder to catering, snack-box, or general home-food stores
  if (NON_CAKE_CATEGORY_REGEX.test(categoryText)) {
    return false;
  }

  const headerText = `${vendor.name || ''} ${vendor.tagline || ''}`;
  if (CAKE_CATEGORY_REGEX.test(headerText)) {
    return true;
  }

  const products = vendor.products || [];
  const wholeCakeCount = products.filter((p) => {
    const text = `${p.name || ''} ${p.menuSection || ''}`;
    return /\b(cake|cakes|bento|torte|gateau|cheesecake|fondant)\b/i.test(text);
  }).length;

  return wholeCakeCount >= 2;
}

/**
 * Finds a confirmed per-kg base cake price from the vendor's actual menu so we
 * never fabricate prices. Returns null when pricing should be quoted directly.
 */
export function findVendorBaseCakePricing(vendor: Vendor): {
  pricePerKgUsd: number;
  referenceProduct: VendorProduct;
} | null {
  const products = vendor.products || [];
  const cakeCandidates = products.filter((p) => {
    if (isProductPriceUnconfirmed(p) || !p.priceUsd || p.priceUsd <= 0) return false;
    const text = `${p.name || ''} ${p.menuSection || ''} ${p.tag || ''} ${p.description || ''}`;
    return /\b(cake|bento|truffle|velvet|cheesecake|gateau|torte)\b/i.test(text);
  });

  if (cakeCandidates.length === 0) return null;

  // Prefer an explicit 1 kg or 0.5 kg cake product or variant
  for (const product of cakeCandidates) {
    if (product.variants && product.variants.length > 0) {
      const oneKgVariant = product.variants.find(
        (v) =>
          v.priceUsd > 0 &&
          /\b(1\s*kg|1000\s*g)\b/i.test(v.label)
      );
      if (oneKgVariant) {
        return { pricePerKgUsd: oneKgVariant.priceUsd, referenceProduct: product };
      }
      const halfKgVariant = product.variants.find(
        (v) =>
          v.priceUsd > 0 &&
          /\b(0\.5\s*kg|500\s*g|half\s*kg)\b/i.test(v.label)
      );
      if (halfKgVariant) {
        return {
          pricePerKgUsd: Number((halfKgVariant.priceUsd / 0.58).toFixed(2)),
          referenceProduct: product,
        };
      }
    }

    const labelText = `${product.name} ${product.unitQuantity || ''} ${product.serves || ''}`;
    if (/\b(0\.5\s*kg|500\s*g|half\s*kg)\b/i.test(labelText)) {
      return {
        pricePerKgUsd: Number((product.priceUsd / 0.58).toFixed(2)),
        referenceProduct: product,
      };
    }
    if (/\b(1\s*kg|1000\s*g)\b/i.test(labelText)) {
      return { pricePerKgUsd: product.priceUsd, referenceProduct: product };
    }
  }

  // Fallback to median confirmed cake price as 1 kg reference
  const sorted = [...cakeCandidates].sort((a, b) => a.priceUsd - b.priceUsd);
  const mid = sorted[Math.floor(sorted.length / 2)];
  return { pricePerKgUsd: mid.priceUsd, referenceProduct: mid };
}

export function buildCustomCakeSummaryNotes(payload: {
  flavourName: string;
  weightLabel: string;
  shapeLabel: string;
  designLabel: string;
  eggless: boolean;
  cakeText: string;
  cardMessage: string;
  occasionDate: string;
}): string {
  const parts = [
    `Flavour: ${payload.flavourName}`,
    `Weight: ${payload.weightLabel}`,
    `Shape: ${payload.shapeLabel}`,
    `Finish: ${payload.designLabel}`,
    `Dietary: ${payload.eggless ? '100% Eggless' : 'Regular (With Egg)'}`,
  ];
  if (payload.cakeText.trim()) {
    parts.push(`Text on Cake: "${payload.cakeText.trim()}"`);
  }
  if (payload.cardMessage.trim()) {
    parts.push(`Message Card: "${payload.cardMessage.trim()}"`);
  }
  if (payload.occasionDate.trim()) {
    parts.push(`Occasion Date: ${payload.occasionDate.trim()}`);
  }
  return parts.join(' | ');
}

export function buildCustomCakeWhatsAppMessage(params: {
  vendor: Vendor;
  currency: CurrencyCode;
  shareUrl?: string;
  flavour: CakeFlavourOption;
  weight: CakeWeightOption;
  shape: CakeShapeOption;
  design: CakeDesignOption;
  eggless: boolean;
  cakeText: string;
  cardMessage: string;
  occasionDate: string;
  estimatedUsd: number | null;
}): string {
  const lines = [
    `Hi ${params.vendor.name}! I designed a custom cake on FindMyBites and would love to order it:`,
    '',
    `• Flavour: ${params.flavour.name}`,
    `• Weight & Size: ${params.weight.label} (${params.weight.serves})`,
    `• Shape: ${params.shape.label}`,
    `• Design Finish: ${params.design.label}`,
    `• Egg Preference: ${params.eggless ? '100% Eggless' : 'Regular (Contains Egg)'}`,
    `• Text on Cake: ${params.cakeText.trim() ? `"${params.cakeText.trim()}"` : 'None'}`,
  ];
  if (params.cardMessage.trim()) {
    lines.push(`• Gift Message Card: "${params.cardMessage.trim()}"`);
  }
  if (params.occasionDate.trim()) {
    lines.push(`• Occasion Date: ${params.occasionDate.trim()}`);
  }
  if (params.estimatedUsd !== null && params.estimatedUsd > 0) {
    lines.push(`• Estimated Price: ${formatMoney(params.estimatedUsd, params.currency)}`);
  } else {
    lines.push('• Please share your best price quote & availability.');
  }
  if (params.shareUrl) {
    lines.push('', `Storefront: ${params.shareUrl}`);
  }
  return lines.join('\n');
}
