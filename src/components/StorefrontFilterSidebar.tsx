import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { Vendor } from '../data/vendors';
import { getConfirmedAdvanceNoticeHours } from '../utils/vendorCatalogRules';
import { FoodTypeIcon } from './FoodTypeBadge';
import {
  type StorefrontCategoryOption,
  type StorefrontDietaryOption,
  type StorefrontFilterState,
  type StorefrontPriceBucket,
  type StorefrontSortKey,
  countActiveStorefrontFilters,
} from '../utils/storefrontCatalog';

interface StorefrontFilterControlsProps {
  vendor: Vendor;
  totalCatalogCount: number;
  filteredCount: number;
  categories: StorefrontCategoryOption[];
  priceBuckets: StorefrontPriceBucket[];
  dietaryTags: StorefrontDietaryOption[];
  vegCount: number;
  nonVegCount: number;
  hasOutOfStockItems: boolean;
  quickOrderCount: number;
  filters: StorefrontFilterState;
  onChangeFilters: (updater: (prev: StorefrontFilterState) => StorefrontFilterState) => void;
  onResetFilters: () => void;
  isPartyStore: boolean;
  showSortInPanel?: boolean;
}

function FilterPanelBody({
  vendor,
  totalCatalogCount,
  categories,
  priceBuckets,
  dietaryTags,
  vegCount,
  nonVegCount,
  hasOutOfStockItems,
  quickOrderCount,
  filters,
  onChangeFilters,
  onResetFilters,
  isPartyStore,
  showSortInPanel = false,
}: StorefrontFilterControlsProps) {
  const activeCount = countActiveStorefrontFilters(filters);
  const hasFoodType = !isPartyStore && (vegCount > 0 || nonVegCount > 0);
  const hasDietarySection = hasFoodType || dietaryTags.length > 0;
  const hasAvailabilitySection = hasOutOfStockItems || quickOrderCount > 0;
  const showBakerCredit = Boolean(vendor.ownerName?.trim() || vendor.ownerPhoto);
  const isBakerProfile =
    vendor.marketplace !== 'party' && /(baker|cake|dessert)/i.test(vendor.category || '');
  const ownerDisplay = vendor.ownerName?.trim() || vendor.name;

  return (
    <div className="space-y-6">
      {/* Header + Reset */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground">
          Browse &amp; Filter
        </span>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onResetFilters}
            className="cursor-pointer text-xs font-semibold text-brand hover:underline whitespace-nowrap shrink-0"
          >
            Clear all ({activeCount})
          </button>
        )}
      </div>

      {/* Search within storefront menu */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          value={filters.searchQuery}
          onChange={(e) =>
            onChangeFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
          }
          placeholder={isPartyStore ? 'Search packages…' : 'Search menu items…'}
          aria-label={isPartyStore ? 'Search event packages' : 'Search store menu'}
          className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
        />
        {filters.searchQuery && (
          <button
            type="button"
            onClick={() => onChangeFilters((prev) => ({ ...prev, searchQuery: '' }))}
            aria-label="Clear menu search"
            className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Sort (shown inside mobile drawer) */}
      {showSortInPanel && (
        <div className="border-t border-border pt-5">
          <label
            htmlFor="storefront-mobile-sort"
            className="block text-sm font-semibold text-foreground"
          >
            Sort by
          </label>
          <select
            id="storefront-mobile-sort"
            value={filters.sortBy}
            onChange={(e) =>
              onChangeFilters((prev) => ({
                ...prev,
                sortBy: e.target.value as StorefrontSortKey,
              }))
            }
            className="mt-2 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground focus:border-brand focus:outline-none"
          >
            <option value="featured">Featured order</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="name-asc">Name: A to Z</option>
          </select>
        </div>
      )}

      {/* Categories List */}
      {categories.length > 0 && (
        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-semibold text-foreground">Categories</h3>
          <nav
            aria-label="Storefront categories"
            className="mt-2.5 space-y-1"
          >
            <button
              type="button"
              onClick={() => onChangeFilters((prev) => ({ ...prev, categoryId: 'all' }))}
              aria-current={filters.categoryId === 'all' ? 'true' : undefined}
              className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                filters.categoryId === 'all'
                  ? 'bg-foreground font-semibold text-background'
                  : 'text-foreground/85 hover:bg-muted/70 hover:text-foreground'
              }`}
            >
              <span className="truncate">
                {isPartyStore ? 'All Packages & Services' : 'All Menu Items'}
              </span>
              <span
                className={`shrink-0 text-xs tabular-nums ${
                  filters.categoryId === 'all' ? 'text-background/80' : 'text-muted-foreground'
                }`}
              >
                {totalCatalogCount}
              </span>
            </button>

            {categories.map((cat) => {
              const active = filters.categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, categoryId: cat.id }))}
                  aria-current={active ? 'true' : undefined}
                  className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    active
                      ? 'bg-foreground font-semibold text-background'
                      : 'text-foreground/85 hover:bg-muted/70 hover:text-foreground'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                  <span
                    className={`shrink-0 text-xs tabular-nums ${
                      active ? 'text-background/80' : 'text-muted-foreground'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Dietary Preferences (only when real tags exist) */}
      {hasDietarySection && (
        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-semibold text-foreground">Dietary</h3>

          {hasFoodType && (
            <div
              className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
              role="group"
              aria-label="Filter by Veg or Non-Veg"
            >
              <button
                type="button"
                onClick={() => onChangeFilters((prev) => ({ ...prev, foodType: 'all' }))}
                className={`min-h-[34px] cursor-pointer rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filters.foodType === 'all'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All
              </button>
              {vegCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      foodType: prev.foodType === 'veg' ? 'all' : 'veg',
                    }))
                  }
                  className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    filters.foodType === 'veg'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-foreground/85 hover:bg-background/70'
                  }`}
                >
                  <FoodTypeIcon foodType="veg" size="xs" />
                  <span>Veg</span>
                </button>
              )}
              {nonVegCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      foodType: prev.foodType === 'non-veg' ? 'all' : 'non-veg',
                    }))
                  }
                  className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    filters.foodType === 'non-veg'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'text-foreground/85 hover:bg-background/70'
                  }`}
                >
                  <FoodTypeIcon foodType="non-veg" size="xs" />
                  <span>Non-Veg</span>
                </button>
              )}
            </div>
          )}

          {dietaryTags.length > 0 && (
            <div className="mt-2.5 space-y-1">
              {dietaryTags.map((tag) => {
                const active = filters.dietaryTag === tag.value;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        dietaryTag: prev.dietaryTag === tag.value ? 'all' : tag.value,
                      }))
                    }
                    className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-brand-soft font-semibold text-brand'
                        : 'text-foreground/80 hover:bg-muted/60 hover:text-foreground'
                    }`}
                  >
                    <span className="truncate">{tag.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{tag.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Price Range (dynamic non-empty buckets only) */}
      {priceBuckets.length >= 2 && (
        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-semibold text-foreground">Price Range</h3>
          <div className="mt-2.5 space-y-1" role="radiogroup" aria-label="Filter by price range">
            <button
              type="button"
              role="radio"
              aria-checked={filters.priceBucketId === 'all'}
              onClick={() => onChangeFilters((prev) => ({ ...prev, priceBucketId: 'all' }))}
              className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                filters.priceBucketId === 'all'
                  ? 'bg-muted font-semibold text-foreground'
                  : 'text-foreground/80 hover:bg-muted/50 hover:text-foreground'
              }`}
            >
              <span>Any price</span>
              <span className="tabular-nums text-muted-foreground">{totalCatalogCount}</span>
            </button>
            {priceBuckets.map((bucket) => {
              const active = filters.priceBucketId === bucket.id;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      priceBucketId: prev.priceBucketId === bucket.id ? 'all' : bucket.id,
                    }))
                  }
                  className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-foreground font-semibold text-background'
                      : 'text-foreground/80 hover:bg-muted/50 hover:text-foreground'
                  }`}
                >
                  <span className="truncate tabular-nums">{bucket.label}</span>
                  <span
                    className={`shrink-0 tabular-nums ${
                      active ? 'text-background/80' : 'text-muted-foreground'
                    }`}
                  >
                    {bucket.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Availability & Lead Time */}
      {hasAvailabilitySection && (
        <div className="border-t border-border pt-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-foreground">Availability</h3>
          {hasOutOfStockItems && (
            <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 text-xs text-foreground">
              <span>In stock only</span>
              <input
                type="checkbox"
                checked={filters.inStockOnly}
                onChange={(e) =>
                  onChangeFilters((prev) => ({ ...prev, inStockOnly: e.target.checked }))
                }
                className="size-4 accent-[#ef6c22]"
              />
            </label>
          )}
          {quickOrderCount > 0 && (
            <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 text-xs text-foreground">
              <span>Ready within 24h ({quickOrderCount})</span>
              <input
                type="checkbox"
                checked={filters.quickOrderOnly}
                onChange={(e) =>
                  onChangeFilters((prev) => ({ ...prev, quickOrderOnly: e.target.checked }))
                }
                className="size-4 accent-[#ef6c22]"
              />
            </label>
          )}
        </div>
      )}

      {/* Subtle Kitchen / Owner Anchor at Bottom of Desktop Sidebar */}
      {!showSortInPanel && (
        <div className="border-t border-border pt-5 space-y-2.5 text-xs text-muted-foreground">
          {showBakerCredit && (
            <div className="flex items-center gap-2.5">
              {vendor.ownerPhoto ? (
                <img
                  src={vendor.ownerPhoto}
                  alt={ownerDisplay}
                  width={36}
                  height={36}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-9 shrink-0 rounded-full border border-border object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-muted text-xs font-bold text-foreground"
                >
                  {ownerDisplay.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{ownerDisplay}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {isBakerProfile ? 'Head Baker & Owner' : 'Founder & Owner'}
                </p>
              </div>
            </div>
          )}
          <p className="leading-relaxed">
            {[vendor.area, vendor.city].filter(Boolean).join(', ')}
            {(() => {
              const hrs = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
              return hrs !== null ? ` · ${hrs}h advance notice` : '';
            })()}
          </p>
        </div>
      )}
    </div>
  );
}

export function StorefrontDesktopSidebar(props: StorefrontFilterControlsProps) {
  return (
    <aside
      aria-label="Storefront categories and filters"
      className="hidden lg:block lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-4"
    >
      <FilterPanelBody {...props} showSortInPanel={false} />
    </aside>
  );
}

interface StorefrontMobileFilterBarProps extends StorefrontFilterControlsProps {
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onCloseDrawer: () => void;
}

export function StorefrontMobileFilterControls({
  drawerOpen,
  onOpenDrawer,
  onCloseDrawer,
  ...rest
}: StorefrontMobileFilterBarProps) {
  const activeCount = countActiveStorefrontFilters(rest.filters);

  return (
    <>
      {/* Mobile / Tablet Compact Category Strip + Filter & Sort Trigger */}
      <div className="lg:hidden space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={rest.filters.searchQuery}
              onChange={(e) =>
                rest.onChangeFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
              }
              placeholder={rest.isPartyStore ? 'Search packages…' : 'Search menu…'}
              aria-label="Search store menu"
              className="h-11 w-full rounded-lg border border-border bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
            />
            {rest.filters.searchQuery && (
              <button
                type="button"
                onClick={() => rest.onChangeFilters((prev) => ({ ...prev, searchQuery: '' }))}
                aria-label="Clear menu search"
                className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenDrawer}
            className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeCount > 0
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-card text-foreground hover:border-brand'
            }`}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>Filters{activeCount > 0 ? ` (${activeCount})` : ''}</span>
          </button>
        </div>

        {/* Horizontal scrollable category bar on mobile */}
        {rest.categories.length > 1 && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
            role="tablist"
            aria-label="Storefront categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={rest.filters.categoryId === 'all'}
              onClick={() => rest.onChangeFilters((prev) => ({ ...prev, categoryId: 'all' }))}
              className={`min-h-[38px] shrink-0 cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                rest.filters.categoryId === 'all'
                  ? 'bg-foreground text-background'
                  : 'bg-muted/70 text-foreground/80 hover:bg-muted'
              }`}
            >
              All ({rest.totalCatalogCount})
            </button>
            {rest.categories.map((cat) => {
              const active = rest.filters.categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() =>
                    rest.onChangeFilters((prev) => ({ ...prev, categoryId: cat.id }))
                  }
                  className={`min-h-[38px] shrink-0 cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-foreground text-background'
                      : 'bg-muted/70 text-foreground/80 hover:bg-muted'
                  }`}
                >
                  {cat.label} ({cat.count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile Slide-Up Filter & Sort Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Filter and sort menu"
          onClick={onCloseDrawer}
        >
          <div
            className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-background shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">Filter &amp; Sort</h2>
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Close filters"
                className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <FilterPanelBody {...rest} showSortInPanel={true} />
            </div>

            <div className="flex items-center gap-3 border-t border-border bg-background px-5 py-4">
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={rest.onResetFilters}
                  className="h-11 cursor-pointer rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted whitespace-nowrap"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={onCloseDrawer}
                className="h-11 flex-1 cursor-pointer rounded-lg bg-brand px-5 text-sm font-bold text-brand-foreground hover:bg-brand-hover whitespace-nowrap"
              >
                Show {rest.filteredCount} {rest.filteredCount === 1 ? 'item' : 'items'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
