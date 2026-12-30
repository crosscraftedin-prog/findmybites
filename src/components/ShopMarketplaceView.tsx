import { useEffect, useMemo, useState } from 'react';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  Check,
  Cookie,
  ExternalLink,
  Gift,
  MapPin,
  MessageCircle,
  Package,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  CURRENCIES,
  CurrencyCode,
  SiteSettings,
  Vendor,
  VendorProduct,
  buildWhatsAppUrl,
  formatMoney,
  getVendorAllCategories,
  hasActiveBusinessPlan,
  isVendorLeadModeActive,
  planRankWeight,
  usdToLocal,
} from '../data/vendors';
import {
  applyShopAntiFlooding,
  buildShopProductSlug,
  findShopProductBySlug,
  formatPerGuestPriceLabel,
  getProductShopEligibility,
  isCateringOrLiveCounterVendor,
  isLiveNonDemoVendor,
} from '../utils/shopVisibility';
import { slugifySeoSegment } from '../utils/seoDirectory';
import { computeReliableDistanceKm } from '../utils/locationNormalization';
import { vendorHasCookieBoxBuilder } from '../utils/cookieBox';
import { vendorHasSnackBoxBuilder } from '../utils/snackBox';
import { FoodCounterConveyor } from './FoodCounterConveyor';
import { ShopBuyNowModal } from './ShopBuyNowModal';

interface ShopMarketplaceViewProps {
  vendors: Vendor[];
  isLoading?: boolean;
  currency: CurrencyCode;
  onChangeCurrency: (next: CurrencyCode) => void;
  siteSettings: SiteSettings;
  userCoords?: { lat: number; lng: number; label: string } | null;
  initialQuery?: string;
  initialCategorySlug?: string | null;
  initialProductTarget?: { vendorSlug: string; productSlug: string } | null;
  onClose: () => void;
  onSelectVendor: (vendor: Vendor) => void;
  onGetQuote: (vendor: Vendor, itemName: string, productId: string) => void;
  onOpenListBusiness: (initialCategory?: string) => void;
  onOpenCateringDirectory?: () => void;
  onOpenCookiesPage?: () => void;
  onOpenSnackBoxesPage?: () => void;
  onSelectCategorySlug?: (categorySlug: string | null) => void;
  onProductPreviewChange?: (target: { vendor: Vendor; product: VendorProduct } | null) => void;
}

interface CatalogProductEntry {
  key: string;
  vendor: Vendor;
  product: VendorProduct;
  effectivePriceUsd: number;
  hasVariantRange: boolean;
  distanceKm: number | null;
  isEggless: boolean;
  isPerGuest: boolean;
  categories: string[];
  searchBlob: string;
}

type MarketplaceFilter = 'all' | 'food' | 'party';
type DietaryFilter = 'all' | 'veg' | 'non-veg' | 'eggless';
type PriceBucket = 'any' | 'under-500' | '500-1500' | '1500-5000' | '5000-plus';
type ShopSortOption = 'featured' | 'price-asc' | 'price-desc' | 'nearest';

const PAGE_SIZE = 24;

function ProductImage({
  src,
  alt,
  fallbackCategory,
  className,
}: {
  src?: string;
  alt: string;
  fallbackCategory: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-muted/70 px-4 text-center text-muted-foreground ${className ?? ''}`}
      >
        <UtensilsCrossed className="size-7 text-brand/60" aria-hidden="true" />
        <p className="mt-2 line-clamp-1 text-xs font-semibold text-foreground/75">{alt}</p>
        <p className="text-[11px] text-muted-foreground">{fallbackCategory}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={640}
      height={400}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function getEffectiveProductPrice(product: VendorProduct): {
  priceUsd: number;
  hasVariantRange: boolean;
} {
  const variants = product.variants?.filter((v) => Number.isFinite(v.priceUsd) && v.priceUsd > 0) ?? [];
  if (variants.length > 0) {
    const prices = variants.map((v) => v.priceUsd);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return {
      priceUsd: min,
      hasVariantRange: max > min,
    };
  }
  return {
    priceUsd: Number.isFinite(product.priceUsd) && product.priceUsd > 0 ? product.priceUsd : 0,
    hasVariantRange: false,
  };
}

function checkIsEggless(product: VendorProduct): boolean {
  const tags = product.dietaryTags ?? [];
  if (tags.some((t) => /eggless|egg-free|vegan/i.test(t))) return true;
  if (/eggless|egg-free/i.test(product.name) || /eggless|egg-free/i.test(product.description || '')) {
    return true;
  }
  return false;
}

export function ShopMarketplaceView({
  vendors,
  currency,
  onChangeCurrency,
  siteSettings,
  userCoords = null,
  initialQuery = '',
  initialCategorySlug = null,
  initialProductTarget = null,
  isLoading = false,
  onClose,
  onSelectVendor,
  onGetQuote,
  onOpenListBusiness,
  onOpenCateringDirectory,
  onOpenCookiesPage,
  onOpenSnackBoxesPage,
  onSelectCategorySlug,
  onProductPreviewChange,
}: ShopMarketplaceViewProps) {
  const hasCookieBoxVendors = useMemo(
    () =>
      vendors.some(
        (v) => v.status === 'active' && isLiveNonDemoVendor(v) && vendorHasCookieBoxBuilder(v)
      ),
    [vendors]
  );
  const hasSnackBoxVendors = useMemo(
    () =>
      vendors.some(
        (v) => v.status === 'active' && isLiveNonDemoVendor(v) && vendorHasSnackBoxBuilder(v)
      ),
    [vendors]
  );
  const [query, setQuery] = useState(initialQuery);
  const [marketplaceFilter, setMarketplaceFilter] = useState<MarketplaceFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedLocality, setSelectedLocality] = useState<string>('All');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilter>('all');
  const [priceBucket, setPriceBucket] = useState<PriceBucket>('any');
  const [sortBy, setSortBy] = useState<ShopSortOption>('featured');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [previewEntry, setPreviewEntry] = useState<CatalogProductEntry | null>(null);

  const [buyNowTarget, setBuyNowTarget] = useState<{
    vendor: Vendor;
    product: VendorProduct;
  } | null>(null);

  const openPreview = (entry: CatalogProductEntry | null) => {
    setPreviewEntry(entry);
    onProductPreviewChange?.(entry ? { vendor: entry.vendor, product: entry.product } : null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (buyNowTarget) {
          setBuyNowTarget(null);
        } else if (previewEntry) {
          openPreview(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [buyNowTarget, previewEntry, onClose]);

  // Flatten ONLY eligible, shown Shop products across active non-demo vendors
  const allEntries = useMemo<CatalogProductEntry[]>(() => {
    const entries: CatalogProductEntry[] = [];
    for (const vendor of vendors) {
      if (!isLiveNonDemoVendor(vendor)) continue;
      const products = Array.isArray(vendor.products) ? vendor.products : [];
      const categories = getVendorAllCategories(vendor);
      const distanceKm = userCoords
        ? computeReliableDistanceKm(userCoords, vendor)
        : null;

      for (const product of products) {
        if (!product) continue;
        const eligibility = getProductShopEligibility(vendor, product);
        if (!eligibility.shownInShop) continue;

        const { priceUsd, hasVariantRange } = getEffectiveProductPrice(product);
        if (priceUsd <= 0) continue;

        const isEggless = checkIsEggless(product);
        const searchBlob = [
          product.name,
          product.description,
          product.serves,
          product.menuSection,
          ...(product.dietaryTags ?? []),
          ...(product.includedItems ?? []),
          vendor.name,
          vendor.category,
          ...categories,
          vendor.area,
          vendor.city,
          vendor.state,
          ...(vendor.serviceAreas ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        entries.push({
          key: `${vendor.id}::${product.id}`,
          vendor,
          product,
          effectivePriceUsd: priceUsd,
          hasVariantRange,
          distanceKm,
          isEggless,
          isPerGuest: eligibility.isPerGuest,
          categories,
          searchBlob,
        });
      }
    }
    return entries;
  }, [vendors, userCoords]);

  // Catering / live-counter stores that have only menu items (not listed in Shop)
  const cateringOnlyVendors = useMemo(() => {
    const shownVendorIds = new Set(allEntries.map((e) => e.vendor.id));
    return vendors.filter(
      (v) =>
        isLiveNonDemoVendor(v) &&
        isCateringOrLiveCounterVendor(v) &&
        !shownVendorIds.has(v.id) &&
        Array.isArray(v.products) &&
        v.products.length > 0
    );
  }, [vendors, allEntries]);

  // Derive real categories and localities from actual live shown Shop items
  // Always keep 'Corporate Gifting' selectable when viewing All or Food so vendors & buyers can discover it immediately
  const availableCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of allEntries) {
      if (marketplaceFilter !== 'all' && entry.vendor.marketplace !== marketplaceFilter) continue;
      for (const cat of entry.categories) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }
    if (marketplaceFilter !== 'party' && !counts.has('Corporate Gifting')) {
      counts.set('Corporate Gifting', 0);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([cat]) => cat);
  }, [allEntries, marketplaceFilter]);

  // Sync deep-linked Shop category URL (/shop/category/:slug)
  useEffect(() => {
    if (!initialCategorySlug) return;
    const targetSlug = initialCategorySlug.toLowerCase();
    const matched = availableCategories.find(
      (cat) => slugifySeoSegment(cat).toLowerCase() === targetSlug
    );
    if (matched) {
      setSelectedCategory(matched);
    }
  }, [initialCategorySlug, availableCategories]);

  // Sync deep-linked Shop product URL (/shop/p/:vendorSlug/:productSlug)
  useEffect(() => {
    if (!initialProductTarget) return;
    const vSlug = initialProductTarget.vendorSlug.toLowerCase();
    const pSlug = initialProductTarget.productSlug.toLowerCase();
    const vendorEntries = allEntries.filter(
      (e) => e.vendor.slug.toLowerCase() === vSlug
    );
    const matchedVendor = vendorEntries[0]?.vendor;
    const matchedProduct = matchedVendor
      ? findShopProductBySlug(matchedVendor.products || [], pSlug)
      : undefined;
    const matched = matchedProduct
      ? vendorEntries.find((e) => e.product.id === matchedProduct.id)
      : vendorEntries.find(
          (e) =>
            buildShopProductSlug(e.product, e.vendor.products).toLowerCase() === pSlug ||
            e.product.id.toLowerCase() === pSlug
        );
    if (matched) {
      setPreviewEntry(matched);
    }
  }, [initialProductTarget, allEntries]);

  const availableLocalities = useMemo(() => {
    const set = new Set<string>();
    for (const entry of allEntries) {
      const area = entry.vendor.area?.trim();
      const city = entry.vendor.city?.trim();
      if (area && city && area.toLowerCase() !== city.toLowerCase()) {
        set.add(`${area}, ${city}`);
      } else if (city) {
        set.add(city);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const inrThresholdToUsd = (inr: number) => inr / CURRENCIES.INR.rate;

    const list = allEntries.filter((entry) => {
      if (marketplaceFilter !== 'all' && entry.vendor.marketplace !== marketplaceFilter) {
        return false;
      }

      if (selectedCategory !== 'All' && !entry.categories.includes(selectedCategory)) {
        return false;
      }

      if (selectedLocality !== 'All') {
        const area = entry.vendor.area?.trim() || '';
        const city = entry.vendor.city?.trim() || '';
        const combined =
          area && city && area.toLowerCase() !== city.toLowerCase() ? `${area}, ${city}` : city;
        if (combined !== selectedLocality) return false;
      }

      if (dietaryFilter === 'veg') {
        if (entry.product.foodType !== 'veg') return false;
      } else if (dietaryFilter === 'non-veg') {
        if (entry.product.foodType !== 'non-veg') return false;
      } else if (dietaryFilter === 'eggless') {
        if (!entry.isEggless) return false;
      }

      if (priceBucket !== 'any') {
        const pUsd = entry.effectivePriceUsd;
        if (pUsd <= 0) return false;
        const t500 = inrThresholdToUsd(500);
        const t1500 = inrThresholdToUsd(1500);
        const t5000 = inrThresholdToUsd(5000);
        if (priceBucket === 'under-500' && pUsd >= t500) return false;
        if (priceBucket === '500-1500' && (pUsd < t500 || pUsd > t1500)) return false;
        if (priceBucket === '1500-5000' && (pUsd < t1500 || pUsd > t5000)) return false;
        if (priceBucket === '5000-plus' && pUsd <= t5000) return false;
      }

      if (tokens.length > 0) {
        for (const token of tokens) {
          if (!entry.searchBlob.includes(token)) return false;
        }
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'price-asc') {
        const pa = a.effectivePriceUsd || Number.MAX_SAFE_INTEGER;
        const pb = b.effectivePriceUsd || Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      if (sortBy === 'price-desc') {
        return b.effectivePriceUsd - a.effectivePriceUsd;
      }
      if (sortBy === 'nearest' && userCoords) {
        const da = a.distanceKm ?? Number.MAX_SAFE_INTEGER;
        const db = b.distanceKm ?? Number.MAX_SAFE_INTEGER;
        if (Math.abs(da - db) > 0.5) return da - db;
      }
      // Featured: Admin-featured items first, then Business plan vendors, then name
      const featDiff =
        (b.product.adminFeaturedInShop ? 1 : 0) - (a.product.adminFeaturedInShop ? 1 : 0);
      if (featDiff !== 0) return featDiff;
      const planDiff = planRankWeight(b.vendor.planTier) - planRankWeight(a.vendor.planTier);
      if (planDiff !== 0) return planDiff;
      return a.product.name.localeCompare(b.product.name);
    });

    if (sortBy === 'featured') {
      return applyShopAntiFlooding(list, 6, PAGE_SIZE);
    }

    return list;
  }, [
    allEntries,
    query,
    marketplaceFilter,
    selectedCategory,
    selectedLocality,
    dietaryFilter,
    priceBucket,
    sortBy,
    userCoords,
  ]);

  const activeVendorCount = useMemo(() => {
    const ids = new Set(allEntries.map((e) => e.vendor.id));
    return ids.size;
  }, [allEntries]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    marketplaceFilter !== 'all' ||
    selectedCategory !== 'All' ||
    selectedLocality !== 'All' ||
    dietaryFilter !== 'all' ||
    priceBucket !== 'any';

  const resetFilters = () => {
    setQuery('');
    setMarketplaceFilter('all');
    setSelectedCategory('All');
    setSelectedLocality('All');
    setDietaryFilter('all');
    setPriceBucket('any');
    setSortBy('featured');
    setVisibleCount(PAGE_SIZE);
    onSelectCategorySlug?.(null);
  };

  const priceLabels = useMemo(() => {
    const sym = CURRENCIES[currency].symbol.trim();
    const f = (inr: number) =>
      `${sym}${usdToLocal(inr / CURRENCIES.INR.rate, currency).toLocaleString('en-IN')}`;
    return {
      under500: `Under ${f(500)}`,
      mid1: `${f(500)} – ${f(1500)}`,
      mid2: `${f(1500)} – ${f(5000)}`,
      high: `${f(5000)}+`,
    };
  }, [currency]);

  const visibleEntries = filteredEntries.slice(0, visibleCount);

  const entryLookupByKey = useMemo(() => {
    const map = new Map<string, CatalogProductEntry>();
    for (const entry of allEntries) map.set(entry.key, entry);
    return map;
  }, [allEntries]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background pb-[env(safe-area-inset-bottom)] text-foreground">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 w-full overflow-x-clip border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent whitespace-nowrap sm:min-h-[36px] sm:px-3"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Marketplace</span>
              <span className="sm:hidden">Back</span>
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-foreground sm:text-base">
                Shop All Products
              </h1>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                {isLoading && allEntries.length === 0 ? (
                  <span>Loading local menus &amp; stores…</span>
                ) : (
                  <>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {allEntries.length}
                    </span>{' '}
                    {allEntries.length === 1 ? 'item' : 'items'} across{' '}
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {activeVendorCount}
                    </span>{' '}
                    {activeVendorCount === 1 ? 'store' : 'stores'}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <select
              aria-label="Currency selector"
              value={currency}
              onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
              className="min-h-[44px] max-w-[108px] min-w-0 cursor-pointer rounded-lg border border-border bg-card px-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none sm:min-h-[36px] sm:max-w-none sm:px-2.5"
            >
              {Object.values(CURRENCIES).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol.trim()})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenListBusiness();
              }}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0 sm:min-h-[36px] sm:px-3"
            >
              <Store className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">List Your Menu</span>
              <span className="sm:hidden">Sell</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Search & Filter Bar */}
        <section
          aria-label="Search and filter products"
          className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Search cakes, brownies, corporate gifts, mugs, snack boxes, area, or vendor..."
                className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-12 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground sm:right-2 sm:size-8"
                >
                  <X className="size-4 sm:size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Marketplace Segmented Switch */}
            <div
              role="group"
              aria-label="Marketplace type"
              className="grid w-full grid-cols-3 rounded-xl border border-border bg-muted/60 p-1 sm:inline-flex sm:w-auto sm:shrink-0"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'food', label: 'Food & Bakery' },
                  { id: 'party', label: 'Party & Events' },
                ] as const
              ).map((tab) => {
                const active = marketplaceFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMarketplaceFilter(tab.id);
                      setSelectedCategory('All');
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[44px] min-w-0 cursor-pointer truncate rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap sm:min-h-[36px] sm:shrink-0 sm:px-3 sm:text-xs ${
                      active
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Dropdowns & Dietary Controls */}
          <div className="mt-3.5 flex min-w-0 flex-wrap items-center gap-2 border-t border-border/70 pt-3.5">
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold text-muted-foreground">
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Filters
            </span>

            <select
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => {
                const nextCat = e.target.value;
                setSelectedCategory(nextCat);
                setVisibleCount(PAGE_SIZE);
                onSelectCategorySlug?.(nextCat === 'All' ? null : slugifySeoSegment(nextCat));
              }}
              className="min-h-[44px] w-full max-w-full min-w-0 cursor-pointer truncate rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:min-h-[36px] sm:w-auto sm:max-w-[220px]"
            >
              <option value="All">All categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by area or city"
              value={selectedLocality}
              onChange={(e) => {
                setSelectedLocality(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              className="min-h-[44px] w-full max-w-full min-w-0 cursor-pointer truncate rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:min-h-[36px] sm:w-auto sm:max-w-[220px]"
            >
              <option value="All">All areas &amp; cities</option>
              {availableLocalities.map((loc) => (
                <option key={loc} value={loc}>
                  {loc.length > 42 ? `${loc.slice(0, 39).trimEnd()}…` : loc}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by price range"
              value={priceBucket}
              onChange={(e) => {
                setPriceBucket(e.target.value as PriceBucket);
                setVisibleCount(PAGE_SIZE);
              }}
              className="min-h-[44px] w-full max-w-full min-w-0 cursor-pointer truncate rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:min-h-[36px] sm:w-auto sm:max-w-[200px]"
            >
              <option value="any">Any price</option>
              <option value="under-500">{priceLabels.under500}</option>
              <option value="500-1500">{priceLabels.mid1}</option>
              <option value="1500-5000">{priceLabels.mid2}</option>
              <option value="5000-plus">{priceLabels.high}</option>
            </select>

            {/* Dietary interactive buttons */}
            {marketplaceFilter !== 'party' && (
              <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1 sm:p-0.5">
                {(
                  [
                    { id: 'all', label: 'Any diet' },
                    { id: 'veg', label: 'Veg' },
                    { id: 'eggless', label: 'Eggless' },
                    { id: 'non-veg', label: 'Non-Veg' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDietaryFilter(opt.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[44px] cursor-pointer rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[32px] sm:px-2.5 ${
                      dietaryFilter === opt.id
                        ? 'bg-brand text-brand-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  const nextIsCorp = selectedCategory !== 'Corporate Gifting';
                  if (nextIsCorp && marketplaceFilter === 'party') {
                    setMarketplaceFilter('all');
                  }
                  const nextCat = nextIsCorp ? 'Corporate Gifting' : 'All';
                  setSelectedCategory(nextCat);
                  setVisibleCount(PAGE_SIZE);
                  onSelectCategorySlug?.(nextCat === 'All' ? null : slugifySeoSegment(nextCat));
                }}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold whitespace-nowrap transition-colors sm:min-h-[36px] ${
                  selectedCategory === 'Corporate Gifting'
                    ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-800 hover:bg-rose-500/20 dark:text-rose-200'
                }`}
              >
                <Gift className="size-3.5 shrink-0" aria-hidden="true" />
                Corporate Gifting
              </button>
              {hasSnackBoxVendors && onOpenSnackBoxesPage && marketplaceFilter !== 'party' && (
                <button
                  type="button"
                  onClick={onOpenSnackBoxesPage}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#583D2B] px-3 text-xs font-semibold text-[#FFF8EF] whitespace-nowrap transition-colors hover:bg-[#442E20] sm:min-h-[36px] dark:bg-[#EFE0CC] dark:text-[#23170F]"
                >
                  <Package className="size-3.5 shrink-0" aria-hidden="true" />
                  Compose Snack Box
                </button>
              )}
              {hasCookieBoxVendors && onOpenCookiesPage && marketplaceFilter !== 'party' && (
                <button
                  type="button"
                  onClick={onOpenCookiesPage}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#4A2C23] px-3 text-xs font-semibold text-[#FFF8F2] whitespace-nowrap transition-colors hover:bg-[#3A211A] sm:min-h-[36px] dark:bg-[#EFE0D2] dark:text-[#231510]"
                >
                  <Cookie className="size-3.5 shrink-0" aria-hidden="true" />
                  Compose Cookie Box
                </button>
              )}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] cursor-pointer rounded-lg px-3 text-xs font-semibold text-brand hover:bg-brand-soft whitespace-nowrap sm:min-h-[36px] sm:px-2.5"
                >
                  Reset filters
                </button>
              )}
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ShopSortOption)}
                className="min-h-[44px] w-full max-w-full min-w-0 cursor-pointer truncate rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:min-h-[36px] sm:w-auto sm:max-w-[220px]"
              >
                <option value="featured">Sort: Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                {userCoords && <option value="nearest">Nearest to {userCoords.label}</option>}
              </select>
            </div>
          </div>
        </section>

        {/* Interactive Counter Conveyor (Food & Bakery, Party & Events, and All) */}
        {filteredEntries.length > 0 && (
          <FoodCounterConveyor
            entries={filteredEntries}
            catalogEntries={allEntries}
            mode={marketplaceFilter}
            currency={currency}
            siteSettings={siteSettings}
            onOpenPreview={(entryKey) => {
              const matched = entryLookupByKey.get(entryKey);
              if (matched) openPreview(matched);
            }}
            onSelectVendor={onSelectVendor}
            onGetQuote={onGetQuote}
          />
        )}

        {/* Results Count Line */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p>
            {isLoading && filteredEntries.length === 0 ? (
              <span>Loading products…</span>
            ) : (
              <>
                Showing{' '}
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {filteredEntries.length}
                </span>{' '}
                {filteredEntries.length === 1 ? 'product' : 'products'}
                {query.trim() ? (
                  <>
                    {' '}
                    matching{' '}
                    <span className="font-semibold text-foreground">&ldquo;{query.trim()}&rdquo;</span>
                  </>
                ) : null}
              </>
            )}
          </p>
          {userCoords && (
            <p className="inline-flex items-center gap-1">
              <MapPin className="size-3.5 text-brand" aria-hidden="true" />
              Location: <span className="font-medium text-foreground">{userCoords.label}</span>
            </p>
          )}
        </div>

        {/* Catering Stores Link Banner (menu-item caterers stay on their store pages) */}
        {cateringOnlyVendors.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <UtensilsCrossed className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold text-foreground">
                  Looking for Catering &amp; Event Menus?
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Per-guest catering menus live on each caterer&apos;s store page:{' '}
                  {cateringOnlyVendors.slice(0, 4).map((cv, idx) => (
                    <span key={cv.id}>
                      {idx > 0 ? ', ' : ''}
                      <button
                        type="button"
                        onClick={() => onSelectVendor(cv)}
                        className="cursor-pointer font-semibold text-brand hover:underline"
                      >
                        {cv.name}
                      </button>
                    </span>
                  ))}
                  {cateringOnlyVendors.length > 4
                    ? ` + ${cateringOnlyVendors.length - 4} more`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {cateringOnlyVendors.length === 1 ? (
                <button
                  type="button"
                  onClick={() => onSelectVendor(cateringOnlyVendors[0])}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-brand/40 bg-brand-soft px-3 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground whitespace-nowrap sm:min-h-[36px]"
                >
                  View Catering Store
                </button>
              ) : onOpenCateringDirectory ? (
                <button
                  type="button"
                  onClick={onOpenCateringDirectory}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-brand/40 bg-brand-soft px-3 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground whitespace-nowrap sm:min-h-[36px]"
                >
                  Browse Catering
                </button>
              ) : null}
            </div>
          </div>
        )}

        {/* Product Grid, Loading Skeleton, or Honest Empty State */}
        {isLoading && visibleEntries.length === 0 ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs animate-pulse"
              >
                <div className="aspect-[16/10] w-full bg-muted" />
                <div className="space-y-2.5 p-4">
                  <div className="h-4 w-3/4 rounded bg-muted" />
                  <div className="h-3 w-1/2 rounded bg-muted" />
                  <div className="h-8 w-full rounded-lg bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
            {selectedCategory === 'Corporate Gifting' ? (
              <Gift className="mx-auto size-10 text-rose-500" aria-hidden="true" />
            ) : (
              <Package className="mx-auto size-10 text-muted-foreground/60" aria-hidden="true" />
            )}
            <h2 className="mt-3 text-lg font-bold text-foreground">
              {selectedCategory === 'Corporate Gifting'
                ? 'Corporate Gifting Marketplace — Now Inviting Vendors'
                : allEntries.length === 0
                ? 'No vendor products listed yet'
                : 'No products match your search'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted-foreground">
              {selectedCategory === 'Corporate Gifting'
                ? 'Be among the first corporate gifting stores to list custom sublimation mugs, laser-engraved bottles, 3-in-1 & 5-in-1 executive gift sets, diaries & metal pens, logo T-shirts, crystal photo frames, and employee welcome kits — with 0% commission on direct WhatsApp orders.'
                : allEntries.length === 0
                ? 'Live menus appear here automatically as soon as bakers, caterers, and decorators publish products to their stores.'
                : 'Try clearing a filter, searching a broader term like "cake", "brownie", or "decor", or browsing all stores.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {selectedCategory === 'Corporate Gifting' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenListBusiness('Corporate Gifting');
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                  >
                    <Gift className="size-3.5" aria-hidden="true" />
                    List Your Gifting Products Free
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      'Hi! We launched the Corporate Gifting category on FindMyBites Hyderabad for custom mugs, engraved bottles, diaries & pens, logo T-shirts, 3-in-1/5-in-1 gift sets, crystal frames & employee welcome kits. List your gifting catalog for FREE (0% commission on WhatsApp orders): https://www.findmybites.com/category/corporate-gifting'
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#25D366] px-4 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                  >
                    <MessageCircle className="size-3.5" aria-hidden="true" />
                    Invite a Gifting Vendor
                  </a>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-accent"
                  >
                    View all Shop products
                  </button>
                </>
              ) : (
                <>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                    >
                      Clear all filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-accent"
                  >
                    Browse all stores
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenListBusiness();
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-brand/40 bg-brand-soft px-4 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground"
                  >
                    List your menu free
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {visibleEntries.map((entry) => {
                const {
                  vendor,
                  product,
                  effectivePriceUsd,
                  hasVariantRange,
                  distanceKm,
                  isEggless,
                  isPerGuest,
                } = entry;
                const locationText =
                  vendor.area && vendor.area.toLowerCase() !== vendor.city.toLowerCase()
                    ? `${vendor.area}, ${vendor.city}`
                    : vendor.city;
                const foodLabel =
                  product.foodType === 'veg'
                    ? isEggless
                      ? 'Veg · Eggless'
                      : 'Veg'
                    : product.foodType === 'non-veg'
                      ? 'Non-Veg'
                      : isEggless
                        ? 'Eggless'
                        : '';
                const variantCount = product.variants?.length ?? 0;
                const formattedPrice = formatMoney(effectivePriceUsd, currency);
                const perGuestPriceText = isPerGuest
                  ? formatPerGuestPriceLabel(formattedPrice, product)
                  : null;

                return (
                  <article
                    key={entry.key}
                    className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-brand/50"
                  >
                    {/* 4:3 Real Product Image (never falls back to store cover) */}
                    <button
                      type="button"
                      onClick={() => openPreview(entry)}
                      className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-muted text-left focus:outline-none"
                    >
                      <ProductImage
                        src={product.image}
                        alt={product.name}
                        fallbackCategory={vendor.category}
                        className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {(product.isPackage || product.itemType === 'package') && (
                        <span className="absolute left-3 top-3 rounded-md bg-neutral-950/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Package
                        </span>
                      )}
                    </button>

                    {/* Product Details */}
                    <div className="flex min-w-0 flex-1 flex-col p-4">
                      {/* Unboxed Metadata Line (Zero static pills) */}
                      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => onSelectVendor(vendor)}
                          className="max-w-[180px] cursor-pointer truncate font-semibold text-foreground hover:text-brand hover:underline"
                        >
                          {vendor.name}
                        </button>
                        {(product.adminFeaturedInShop || hasActiveBusinessPlan(vendor)) && (
                          <span className="text-[11px] font-semibold text-brand">· Featured</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="min-w-0 max-w-full truncate">{locationText}</span>
                        {distanceKm !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{distanceKm.toFixed(1)} km</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => openPreview(entry)}
                        className="mt-2 cursor-pointer text-left text-base font-bold leading-snug text-foreground transition-colors hover:text-brand line-clamp-2"
                      >
                        {product.name}
                      </button>

                      {product.description && (
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                          {product.description}
                        </p>
                      )}

                      <p className="mt-2 text-xs text-muted-foreground">
                        {[
                          !isPerGuest ? product.serves : '',
                          variantCount > 1 ? `${variantCount} options` : '',
                          foodLabel,
                          !isPerGuest && product.minOrderQty && product.minOrderQty > 1
                            ? `Min. ${product.minOrderQty}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>

                      {/* Bottom Aligned Price & Actions */}
                      <div className="mt-auto space-y-2 border-t border-border/60 pt-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            {perGuestPriceText ? (
                              <p className="text-xs font-extrabold text-foreground">
                                {perGuestPriceText}
                              </p>
                            ) : (
                              <p className="font-mono text-base font-extrabold tabular-nums text-foreground">
                                {hasVariantRange && (
                                  <span className="mr-1 font-sans text-[11px] font-medium text-muted-foreground">
                                    From
                                  </span>
                                )}
                                {formattedPrice}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setBuyNowTarget({ vendor, product })}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-extrabold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover whitespace-nowrap"
                            >
                              <ShoppingBag className="size-3.5" aria-hidden="true" />
                              Buy Now
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => onSelectVendor(vendor)}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-brand hover:underline"
                          >
                            <Store className="size-3" aria-hidden="true" />
                            More from this store
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredEntries.length > visibleCount && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-6 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                >
                  Load more products ({filteredEntries.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <FindMyBitesSocialLinks variant="footer-bar" />

      {/* Quick Product Preview Modal */}
      {previewEntry && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={previewEntry.product.name}
          onClick={() => openPreview(null)}
        >
          <div
            className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
              <ProductImage
                src={previewEntry.product.image}
                alt={previewEntry.product.name}
                fallbackCategory={previewEntry.vendor.category}
                className="size-full object-cover"
              />
              <button
                type="button"
                aria-label="Close product preview"
                onClick={() => openPreview(null)}
                className="absolute right-3 top-3 grid size-11 cursor-pointer place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/80 sm:size-9"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{previewEntry.vendor.name}</span>
                <span aria-hidden="true">·</span>
                <span>{previewEntry.vendor.category}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {previewEntry.vendor.area
                    ? `${previewEntry.vendor.area}, ${previewEntry.vendor.city}`
                    : previewEntry.vendor.city}
                </span>
              </div>

              <h2 className="mt-2 text-xl font-extrabold tracking-tight text-foreground">
                {previewEntry.product.name}
              </h2>

              <p className="mt-1.5 font-mono text-xl font-extrabold tabular-nums text-foreground">
                {previewEntry.isPerGuest ? (
                  <span className="font-sans text-base font-extrabold text-foreground">
                    {formatPerGuestPriceLabel(
                      formatMoney(previewEntry.effectivePriceUsd, currency),
                      previewEntry.product
                    )}
                  </span>
                ) : (
                  <>
                    {previewEntry.hasVariantRange && (
                      <span className="mr-1.5 font-sans text-xs font-medium text-muted-foreground">
                        From
                      </span>
                    )}
                    {formatMoney(previewEntry.effectivePriceUsd, currency)}
                  </>
                )}
                {!previewEntry.isPerGuest && previewEntry.product.serves && (
                  <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">
                    · {previewEntry.product.serves}
                  </span>
                )}
              </p>

              {previewEntry.product.description && (
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {previewEntry.product.description}
                </p>
              )}

              {/* Variants Table */}
              {previewEntry.product.variants && previewEntry.product.variants.length > 0 && (
                <div className="mt-4 rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Available Sizes &amp; Options
                  </p>
                  <div className="mt-2 divide-y divide-border/70">
                    {previewEntry.product.variants.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="font-medium text-foreground">{v.label}</span>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {formatMoney(v.priceUsd, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Package Included Items */}
              {previewEntry.product.includedItems && previewEntry.product.includedItems.length > 0 && (
                <div className="mt-4 rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Included in this package
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-foreground">
                    {previewEntry.product.includedItems.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewEntry;
                    openPreview(null);
                    setBuyNowTarget({ vendor: target.vendor, product: target.product });
                  }}
                  className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover"
                >
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Buy Now
                </button>

                {isVendorLeadModeActive(previewEntry.vendor, siteSettings) ||
                !previewEntry.vendor.whatsappNumber?.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewEntry;
                      openPreview(null);
                      onGetQuote(target.vendor, target.product.name, target.product.id);
                    }}
                    className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                  >
                    <Send className="size-4" aria-hidden="true" />
                    Get quote
                  </button>
                ) : (
                  <a
                    href={buildWhatsAppUrl(
                      previewEntry.vendor,
                      `Hi ${previewEntry.vendor.name}, I saw "${previewEntry.product.name}" on FindMyBites Shop and would like to enquire about ordering it.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Ask Baker
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const v = previewEntry.vendor;
                    openPreview(null);
                    onSelectVendor(v);
                  }}
                  className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Store
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Buy Now → Direct WhatsApp Order Modal */}
      <ShopBuyNowModal
        isOpen={Boolean(buyNowTarget)}
        vendor={buyNowTarget?.vendor ?? null}
        product={buyNowTarget?.product ?? null}
        currency={currency}
        siteSettings={siteSettings}
        onClose={() => setBuyNowTarget(null)}
      />
    </div>
  );
}
