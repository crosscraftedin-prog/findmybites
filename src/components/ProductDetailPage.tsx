import { useEffect, useMemo, useState } from 'react';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import {
  CurrencyCode,
  SiteSettings,
  Vendor,
  VendorProduct,
  buildWhatsAppUrl,
  formatMoney,
  isVendorLeadModeActive,
} from '../data/vendors';
import {
  buildShopProductSlug,
  findShopProductBySlug,
  formatPerGuestPriceLabel,
  getDefaultProductVariantIndex,
  getProductShopEligibility,
} from '../utils/shopVisibility';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import {
  getConfirmedAdvanceNoticeHours,
  getSpecificServiceAreas,
} from '../utils/vendorCatalogRules';
import { slugifySeoSegment } from '../utils/seoDirectory';
import { FoodTypeBadge } from './FoodTypeBadge';
import { ShopBuyNowModal } from './ShopBuyNowModal';

interface ProductDetailPageProps {
  vendors: Vendor[];
  vendorSlug: string;
  productSlug: string;
  isLoading?: boolean;
  currency: CurrencyCode;
  siteSettings: SiteSettings;
  onBackToShop: () => void;
  onNavigateCategory: (catSlug: string) => void;
  onSelectVendor: (vendor: Vendor) => void;
  onSelectProduct: (vendorSlug: string, productSlug: string) => void;
  onGetQuote: (vendor: Vendor, itemName: string, productId?: string) => void;
  onNotify?: (msg: string) => void;
}

function readSsrBootstrapVendor(vendorSlug: string, productSlug: string): Vendor | null {
  if (typeof document === 'undefined') return null;
  try {
    const el = document.getElementById('__fmb_ssr_product__');
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent) as {
      vendorSlug?: string;
      productSlug?: string;
      vendor?: Vendor;
    };
    if (
      parsed?.vendor &&
      typeof parsed.vendorSlug === 'string' &&
      parsed.vendorSlug.toLowerCase() === vendorSlug.toLowerCase() &&
      typeof parsed.productSlug === 'string' &&
      parsed.productSlug.toLowerCase() === productSlug.toLowerCase()
    ) {
      return parsed.vendor;
    }
  } catch {
    // ignore malformed or absent SSR bootstrap script
  }
  return null;
}

export function ProductDetailPage({
  vendors,
  vendorSlug,
  productSlug,
  isLoading = false,
  currency,
  siteSettings,
  onBackToShop,
  onNavigateCategory,
  onSelectVendor,
  onSelectProduct,
  onGetQuote,
  onNotify,
}: ProductDetailPageProps) {
  const ssrFallbackVendor = useMemo(
    () => readSsrBootstrapVendor(vendorSlug, productSlug),
    [vendorSlug, productSlug]
  );

  const resolved = useMemo(() => {
    const vSlugLower = vendorSlug.toLowerCase();
    const pSlugLower = productSlug.toLowerCase();
    const vendor =
      vendors.find((v) => !v.isDemo && v.slug.toLowerCase() === vSlugLower) ||
      ssrFallbackVendor;
    if (!vendor) return null;
    const product = findShopProductBySlug(vendor.products || [], pSlugLower) ?? null;
    if (!product) return { vendor, product: null, eligibility: null };
    const eligibility = getProductShopEligibility(vendor, product);
    return { vendor, product, eligibility };
  }, [vendors, vendorSlug, productSlug, ssrFallbackVendor]);

  const defaultVariantIdx = useMemo(
    () => getDefaultProductVariantIndex(resolved?.product),
    [resolved?.product]
  );

  const [selectedVariantIdx, setSelectedVariantIdx] = useState(defaultVariantIdx);
  const [buyNowOpen, setBuyNowOpen] = useState(false);

  useEffect(() => {
    setSelectedVariantIdx(defaultVariantIdx);
  }, [vendorSlug, productSlug, defaultVariantIdx]);

  if (isLoading && !resolved) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8" aria-busy="true">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="mt-6 grid gap-8 lg:grid-cols-12">
          <div className="aspect-[4/3] animate-pulse rounded-2xl bg-muted lg:col-span-6" />
          <div className="space-y-4 lg:col-span-6">
            <div className="h-8 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-6 w-32 animate-pulse rounded bg-muted" />
            <div className="h-20 w-full animate-pulse rounded bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  const isOutOfStockOnly = Boolean(
    resolved?.product &&
      resolved.product.inStock === false &&
      resolved.eligibility &&
      resolved.eligibility.reasons.length === 1 &&
      resolved.eligibility.reasons[0] === 'Sold out'
  );

  if (!resolved || !resolved.product || (!resolved.eligibility?.shownInShop && !isOutOfStockOnly)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-extrabold text-foreground">Product Not Available</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {resolved?.vendor
            ? `This item is not currently listed in the Shop. Visit ${resolved.vendor.name}'s full storefront to view their current menu.`
            : 'The product page you requested could not be found.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {resolved?.vendor && (
            <button
              type="button"
              onClick={() => onSelectVendor(resolved.vendor)}
              className="cursor-pointer rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
            >
              Visit {resolved.vendor.name} Storefront
            </button>
          )}
          <button
            type="button"
            onClick={onBackToShop}
            className="cursor-pointer rounded-xl border border-border bg-card px-5 py-2.5 text-xs font-bold text-foreground hover:border-brand"
          >
            Browse All Shop Items
          </button>
        </div>
      </div>
    );
  }

  const { vendor, product, eligibility } = resolved;
  const isAvailable = product.inStock !== false;
  const variants = product.variants && product.variants.length > 0 ? product.variants : [];
  const safeVariantIdx =
    selectedVariantIdx >= 0 && selectedVariantIdx < variants.length
      ? selectedVariantIdx
      : defaultVariantIdx;
  const activeVariant = variants[safeVariantIdx] ?? variants[0] ?? null;
  const activeVariantLabel = activeVariant?.label || activeVariant?.serves || '';
  const activePriceUsd =
    activeVariant && typeof activeVariant.priceUsd === 'number' && activeVariant.priceUsd > 0
      ? activeVariant.priceUsd
      : eligibility!.effectivePriceUsd;
  const formattedBasePrice = formatMoney(activePriceUsd, currency);
  const displayPrice = eligibility!.isPerGuest
    ? formatPerGuestPriceLabel(formattedBasePrice, product)
    : formattedBasePrice;

  const areaDisplay = normalizeLocationDisplay(vendor.area || '');
  const cityDisplay = normalizeLocationDisplay(vendor.city || 'Hyderabad') || 'Hyderabad';
  const placeLabel =
    areaDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
      ? `${areaDisplay}, ${cityDisplay}`
      : cityDisplay;
  const catSlug = slugifySeoSegment(vendor.category);
  const imgAlt = `${product.name} by ${vendor.name} in ${placeLabel}`;
  const specificAreas = getSpecificServiceAreas(vendor);
  const oc = vendor.orderingConfig;
  const leadMode = isVendorLeadModeActive(vendor, siteSettings);

  const sameVendorRelated: VendorProduct[] = vendor.products
    .filter((p) => p.id !== product.id && getProductShopEligibility(vendor, p).shownInShop)
    .slice(0, 6);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${product.name} by ${vendor.name}`,
          text: `${product.name} (${displayPrice}) from ${vendor.name} in ${placeLabel}`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        onNotify?.('Product link copied to clipboard.');
      }
    } catch {
      // ignore user cancellation
    }
  };

  const whatsappDirectUrl =
    isAvailable && !leadMode && vendor.whatsappNumber
      ? buildWhatsAppUrl(
          vendor,
          `Hi ${vendor.name}, I saw "${product.name}"${activeVariantLabel ? ` (${activeVariantLabel})` : ''} at ${displayPrice} on FindMyBites and would like to order.`
        )
      : null;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background pb-[env(safe-area-inset-bottom)]">
      {/* Top Bar */}
      <div className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to Shop
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
          >
            <Share2 className="size-3.5" aria-hidden="true" />
            Share
          </button>
        </div>
      </div>

      <article className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        {/* Semantic Breadcrumbs matching BreadcrumbList JSON-LD */}
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onBackToShop();
            }}
            className="font-semibold hover:text-brand"
          >
            Home
          </a>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <a
            href="/shop"
            onClick={(e) => {
              e.preventDefault();
              onBackToShop();
            }}
            className="font-semibold hover:text-brand"
          >
            Shop
          </a>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <a
            href={`/shop/category/${encodeURIComponent(catSlug)}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigateCategory(catSlug);
            }}
            className="font-semibold hover:text-brand"
          >
            {vendor.category}
          </a>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <a
            href={`/v/${encodeURIComponent(vendor.slug)}`}
            onClick={(e) => {
              e.preventDefault();
              onSelectVendor(vendor);
            }}
            className="font-semibold hover:text-brand"
          >
            {vendor.name}
          </a>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span className="font-bold text-foreground">{product.name}</span>
        </nav>

        {/* Main 2-column Standalone Product View */}
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Product Image */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-border bg-muted shadow-sm">
              <img
                src={product.image || vendor.image}
                alt={imgAlt}
                width={800}
                height={600}
                decoding="async"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>

          {/* Product Details & Order CTA */}
          <div className="flex flex-col lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              {product.foodType && <FoodTypeBadge foodType={product.foodType} />}
              {(product.dietaryTags || []).map((tag) => (
                <span
                  key={tag}
                  className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                >
                  {tag}
                </span>
              ))}
              {product.serves && (
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {product.serves}
                </span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              {product.name}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <span
                data-fmb-product-price="true"
                className="font-mono text-2xl font-extrabold text-brand sm:text-3xl"
              >
                {displayPrice}
              </span>
              {isAvailable ? (
                <span
                  data-fmb-availability="in_stock"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  In Stock
                </span>
              ) : (
                <span
                  data-fmb-availability="out_of_stock"
                  className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-300"
                >
                  Out of Stock
                </span>
              )}
              {product.minOrderQty && product.minOrderQty > 1 && (
                <span className="text-xs font-semibold text-muted-foreground">
                  · Min order {product.minOrderQty}
                </span>
              )}
            </div>

            <p className="mt-2 text-xs font-semibold text-muted-foreground">
              Sold by{' '}
              <a
                href={`/v/${encodeURIComponent(vendor.slug)}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectVendor(vendor);
                }}
                className="font-extrabold text-foreground hover:text-brand hover:underline"
              >
                {vendor.name}
              </a>{' '}
              · {placeLabel}
            </p>

            {/* Variant / Weight Selector */}
            {variants.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Select Weight / Option
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {variants.map((vr, idx) => {
                    const isSelected = idx === safeVariantIdx;
                    const vrPrice =
                      typeof vr.priceUsd === 'number' && vr.priceUsd > 0
                        ? formatMoney(vr.priceUsd, currency)
                        : '';
                    return (
                      <button
                        key={vr.id || `${vr.label}-${idx}`}
                        type="button"
                        onClick={() => setSelectedVariantIdx(idx)}
                        className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                          isSelected
                            ? 'border-brand bg-brand-soft text-brand'
                            : 'border-border bg-card text-foreground hover:border-brand/50'
                        }`}
                      >
                        {vr.label || vr.serves || `Option ${idx + 1}`}
                        {vrPrice ? ` · ${vrPrice}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Primary Order / Quote CTAs — positioned above the fold */}
            {isAvailable ? (
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  data-fmb-buy-now="true"
                  onClick={() => setBuyNowOpen(true)}
                  className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-extrabold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
                >
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Buy Now
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onGetQuote(
                      vendor,
                      activeVariantLabel
                        ? `${product.name} (${activeVariantLabel} — ${displayPrice})`
                        : `${product.name} (${displayPrice})`,
                      product.id
                    )
                  }
                  className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                >
                  Request Quote
                </button>
                {whatsappDirectUrl && (
                  <a
                    href={whatsappDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-3 text-sm font-bold text-[#15803d] transition-colors hover:bg-[#25D366]/20 dark:text-[#4ade80]"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Ask Baker
                  </a>
                )}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-700 dark:text-rose-300">
                Currently out of stock and unavailable for purchase. Browse other available items from {vendor.name} below.
              </div>
            )}

            {product.description && (
              <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
                {product.description}
              </p>
            )}

            {/* Fulfillment & Ordering Details (only shown when real vendor data exists) */}
            {(() => {
              const confirmedAdvanceHours = getConfirmedAdvanceNoticeHours(oc);
              if (
                confirmedAdvanceHours === null &&
                typeof oc?.deliveryFeeUsd !== 'number' &&
                !(oc?.minOrderUsd && oc.minOrderUsd > 0) &&
                specificAreas.length === 0
              ) {
                return null;
              }
              return (
              <div className="mt-5 space-y-2 rounded-2xl border border-border bg-card p-4 text-xs">
                <p className="font-extrabold uppercase tracking-wider text-muted-foreground">
                  Ordering &amp; Delivery Details
                </p>
                {confirmedAdvanceHours !== null && (
                  <p className="flex items-center gap-2 text-foreground">
                    <Clock className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      <strong>Advance notice:</strong> {confirmedAdvanceHours}{' '}
                      {confirmedAdvanceHours === 1 ? 'hour' : 'hours'}
                    </span>
                  </p>
                )}
                {typeof oc?.deliveryFeeUsd === 'number' && (
                  <p className="flex items-center gap-2 text-foreground">
                    <Truck className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      <strong>Delivery fee:</strong>{' '}
                      {oc.deliveryFeeUsd === 0
                        ? 'Free delivery'
                        : formatMoney(oc.deliveryFeeUsd, currency)}
                    </span>
                  </p>
                )}
                {typeof oc?.minOrderUsd === 'number' && oc.minOrderUsd > 0 && (
                  <p className="flex items-center gap-2 text-foreground">
                    <Package className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      <strong>Minimum order:</strong> {formatMoney(oc.minOrderUsd, currency)}
                    </span>
                  </p>
                )}
                {specificAreas.length > 0 && (
                  <p className="flex items-start gap-2 text-foreground">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      <strong>Delivery areas:</strong> {specificAreas.join(', ')}
                    </span>
                  </p>
                )}
              </div>
              );
            })()}

            {/* Vendor Card */}
            <div className="mt-6 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Sold by
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-foreground">
                    <a
                      href={`/v/${encodeURIComponent(vendor.slug)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onSelectVendor(vendor);
                      }}
                      className="hover:text-brand hover:underline"
                    >
                      {vendor.name}
                    </a>
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      {vendor.category} · {placeLabel}
                    </span>
                  </p>
                  {vendor.verified && vendor.claimStatus !== 'pending' ? (
                    <p
                      title="Verified means identity & menu confirmed by FindMyBites"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      <BadgeCheck className="size-3.5" aria-hidden="true" />
                      Verified vendor · Identity &amp; menu confirmed by FindMyBites
                    </p>
                  ) : vendor.claimStatus === 'pending' ? (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <ShieldAlert className="size-3.5" aria-hidden="true" />
                      Unclaimed listing (not yet verified by the owner)
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectVendor(vendor)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
                >
                  <Store className="size-3.5" aria-hidden="true" />
                  Full Menu
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* More from Same Vendor */}
        {sameVendorRelated.length > 0 && (
          <section className="mt-12 border-t border-border pt-8">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-foreground sm:text-xl">
                More from {vendor.name}
              </h2>
              <button
                type="button"
                onClick={() => onSelectVendor(vendor)}
                className="cursor-pointer text-xs font-bold text-brand hover:underline"
              >
                View all items →
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {sameVendorRelated.map((item) => {
                const itemElig = getProductShopEligibility(vendor, item);
                const itemPrice = formatMoney(itemElig.effectivePriceUsd, currency);
                const itemSlug = buildShopProductSlug(item, vendor.products);
                return (
                  <a
                    key={item.id}
                    href={`/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(itemSlug)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setSelectedVariantIdx(0);
                      onSelectProduct(vendor.slug, itemSlug);
                    }}
                    className="group overflow-hidden rounded-2xl border border-border bg-card transition-all hover:border-brand hover:shadow-md"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-muted">
                      <img
                        src={item.image || vendor.image}
                        alt={`${item.name} by ${vendor.name} in ${placeLabel}`}
                        width={400}
                        height={300}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3">
                      <p className="line-clamp-1 text-sm font-bold text-foreground group-hover:text-brand">
                        {item.name}
                      </p>
                      <p className="mt-1 font-mono text-xs font-extrabold text-brand">
                        {itemPrice}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </article>

      <FindMyBitesSocialLinks variant="footer-bar" />

      {isAvailable && (
        <ShopBuyNowModal
          isOpen={buyNowOpen}
          vendor={vendor}
          product={product}
          initialVariantIndex={safeVariantIdx}
          currency={currency}
          siteSettings={siteSettings}
          onClose={() => setBuyNowOpen(false)}
        />
      )}
    </div>
  );
}
