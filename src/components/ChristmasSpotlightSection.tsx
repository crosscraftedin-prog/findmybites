import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Cake,
  Check,
  Crown,
  Edit3,
  ExternalLink,
  Gift,
  MapPin,
  MessageCircle,
  Package,
  PartyPopper,
  Share2,
  Sparkles,
  Star,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import {
  CurrencyCode,
  LaunchCountry,
  SiteSettings,
  Vendor,
  buildWhatsAppUrl,
  formatMoney,
  getCustomBuilderModeConfig,
  hasActiveBusinessPlan,
  isChristmasVendor,
  isCustomBuilderActive,
  isVendorLeadModeActive,
  planRankWeight,
  suggestBuilderModeForCategory,
  vendorCoversState,
  vendorSavedDeliveryCoversArea,
} from '../data/vendors';
import type { CustomMenuDish } from '../data/christmasMenu';
import { ChristmasCustomMenuBuilder } from './ChristmasCustomMenuBuilder';
import { normalizeLocationDisplay, normalizeLocationSlug } from '../utils/locationNormalization';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getEffectiveVendorTagline,
  hasConfirmedNewYearAvailability,
  isActualCakeOrBakeryVendor,
  isVendorVerified,
} from '../utils/vendorCatalogRules';
import { getEffectiveProductPriceUsd } from '../utils/shopVisibility';

type FestiveTab = 'all' | 'bakers' | 'hampers' | 'catering' | 'dinner-lunch' | 'decor';

interface ChristmasSpotlightSectionProps {
  vendors: Vendor[];
  currency: CurrencyCode;
  christmasDishes?: CustomMenuDish[];
  isHyderabadEligible?: boolean;
  selectedCountry?: LaunchCountry;
  selectedState?: string;
  selectedCity?: string;
  openDinnerSignal?: number;
  canEditVendor: (vendor: Vendor) => boolean;
  recentlySharedVendorId?: string | null;
  onSelectVendor: (vendor: Vendor) => void;
  onShareVendor?: (vendor: Vendor) => void;
  onEditVendor: (vendor: Vendor) => void;
  onOpenChristmasListModal: () => void;
  onTrackWhatsAppClick: (vendorId: string) => void;
  onNotify?: (message: string) => void;
  siteSettings?: SiteSettings;
  onGetQuote?: (vendor: Vendor, prefillItem?: string, productId?: string) => void;
  onOpenNewYearPage?: () => void;
  onOpenChristmasPage?: () => void;
}

const BASE_FESTIVE_TABS: Array<{ id: Exclude<FestiveTab, 'dinner-lunch'>; label: string }> = [
  { id: 'all', label: 'All New Year' },
  { id: 'bakers', label: 'New Year Cakes & Bakers' },
  { id: 'hampers', label: 'Party Hampers & Sweets' },
  { id: 'catering', label: 'NYE Bars & Catering' },
  { id: 'decor', label: 'NYE Party & Decor' },
];

const LEGACY_CHRISTMAS_COPY_RE = /\b(christmas|xmas|yule|secret santa|gingerbread)\b/i;

function sanitizeSeasonalOffer(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (LEGACY_CHRISTMAS_COPY_RE.test(trimmed)) return '';
  return trimmed;
}

function matchesFestiveTab(v: Vendor, tab: FestiveTab): boolean {
  if (tab === 'all') return true;
  const hay = `${v.category} ${v.tagline} ${v.christmasOffer ?? ''} ${v.specialties.join(' ')}`.toLowerCase();
  if (tab === 'bakers') {
    return (
      v.category.includes('Baker') ||
      v.category.includes('Dessert') ||
      hay.includes('cake') ||
      hay.includes('bento') ||
      hay.includes('brownie') ||
      hay.includes('cupcake') ||
      hay.includes('pastry')
    );
  }
  if (tab === 'hampers') {
    return (
      v.category.includes('Gifting') ||
      v.category.includes('Mithai') ||
      v.category.includes('Snack') ||
      hay.includes('hamper') ||
      hay.includes('gift') ||
      hay.includes('chocolate')
    );
  }
  if (tab === 'catering') {
    return (
      v.category.includes('Bar') ||
      v.category.includes('Catering') ||
      v.category.includes('Chef') ||
      v.category.includes('Live Counters')
    );
  }
  return v.marketplace === 'party';
}

export function ChristmasSpotlightSection({
  vendors,
  currency,
  christmasDishes,
  isHyderabadEligible = true,
  selectedCountry = 'India',
  selectedState = 'Telangana',
  selectedCity = 'Hyderabad',
  openDinnerSignal = 0,
  canEditVendor,
  recentlySharedVendorId = null,
  onSelectVendor,
  onShareVendor,
  onEditVendor,
  onOpenChristmasListModal,
  onTrackWhatsAppClick,
  onNotify,
  siteSettings,
  onGetQuote,
  onOpenNewYearPage,
  onOpenChristmasPage,
}: ChristmasSpotlightSectionProps) {
  const [activeTab, setActiveTab] = useState<FestiveTab>('bakers');

  useEffect(() => {
    if (!isHyderabadEligible && activeTab === 'dinner-lunch') {
      setActiveTab('all');
    }
  }, [isHyderabadEligible, activeTab]);

  useEffect(() => {
    if (openDinnerSignal > 0 && isHyderabadEligible) {
      setActiveTab('dinner-lunch');
    }
  }, [openDinnerSignal, isHyderabadEligible]);

  const visibleTabs = useMemo<Array<{ id: FestiveTab; label: string }>>(() => {
    if (!isHyderabadEligible) return BASE_FESTIVE_TABS;
    return [
      BASE_FESTIVE_TABS[0],
      BASE_FESTIVE_TABS[1],
      BASE_FESTIVE_TABS[2],
      BASE_FESTIVE_TABS[3],
      { id: 'dinner-lunch', label: 'New Year Party Menu (Hyderabad)' },
      BASE_FESTIVE_TABS[4],
    ];
  }, [isHyderabadEligible]);

  const festiveVendors = useMemo(() => {
    if (activeTab === 'dinner-lunch') return [];
    return vendors
      .filter((v) => !v.isDemo)
      .filter((v) =>
        selectedState && selectedState !== 'All'
          ? vendorCoversState(v, selectedState, selectedCountry)
          : selectedCountry === 'All' || v.country === selectedCountry
      )
      .filter((v) => {
        if (activeTab === 'bakers') return isActualCakeOrBakeryVendor(v);
        if (activeTab === 'all') return isActualCakeOrBakeryVendor(v) || isChristmasVendor(v);
        return isChristmasVendor(v) && matchesFestiveTab(v, activeTab);
      })
      .sort((a, b) => {
        const cityLower = selectedCity.trim().toLowerCase();
        const aLocal = cityLower && a.city.trim().toLowerCase() === cityLower ? 1 : 0;
        const bLocal = cityLower && b.city.trim().toLowerCase() === cityLower ? 1 : 0;
        if (bLocal !== aLocal) return bLocal - aLocal;
        const aConfirmedNy = hasConfirmedNewYearAvailability(a) ? 1 : 0;
        const bConfirmedNy = hasConfirmedNewYearAvailability(b) ? 1 : 0;
        if (bConfirmedNy !== aConfirmedNy) return bConfirmedNy - aConfirmedNy;
        const aPriced = computeVendorStartingPriceUsd(a) > 0 ? 1 : 0;
        const bPriced = computeVendorStartingPriceUsd(b) > 0 ? 1 : 0;
        if (bPriced !== aPriced) return bPriced - aPriced;
        const planDiff = planRankWeight(b.planTier) - planRankWeight(a.planTier);
        if (planDiff !== 0) return planDiff;
        const aRating = a.reviewCount > 0 ? a.rating : 0;
        const bRating = b.reviewCount > 0 ? b.rating : 0;
        return bRating - aRating;
      })
      .slice(0, 9);
  }, [vendors, activeTab, selectedState, selectedCountry, selectedCity]);

  const promoShareText = encodeURIComponent(
    `Browse real Hyderabad home bakers and cake menus for New Year on FindMyBites:\nhttps://www.findmybites.com/hyderabad/new-year-cakes`
  );

  return (
    <section
      id="new-year-special"
      className="relative overflow-hidden border-b border-amber-500/20 bg-[#14100E] py-12 text-[#FAF4EA] sm:py-16"
    >
      {/* Backwards-compatible anchor alias for any existing bookmarks/links */}
      <span id="christmas-special" className="sr-only" aria-hidden="true" />

      {/* Warm champagne ambient lighting — restrained & appetizing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-amber-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 size-80 rounded-full bg-orange-500/10 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header Row */}
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300">
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span>New Year Cakes &amp; Celebration Spotlight</span>
            </p>

            <h2
              className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              New Year Cakes from Local Bakers{' '}
              <span className="text-amber-300">in Hyderabad</span>
            </h2>

            <p className="mt-2.5 text-sm leading-relaxed text-[#D8C9BC] sm:text-base">
              Browse real menus and live prices from active home bakers and vendors in Hyderabad
              &amp; Secunderabad. Ask each baker directly via WhatsApp or Get a quote to confirm New
              Year availability.
            </p>
          </div>

          {/* Promotional Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/hyderabad/new-year-cakes"
              onClick={(e) => {
                if (!onOpenNewYearPage || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenNewYearPage();
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-neutral-950 shadow-lg transition-colors hover:bg-amber-300 sm:text-sm"
            >
              <Cake className="size-4" aria-hidden="true" />
              View All New Year Cakes →
            </a>

            <button
              type="button"
              onClick={onOpenChristmasListModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/15 sm:text-sm"
            >
              <Sparkles className="size-4 text-amber-300" aria-hidden="true" />
              List Free
            </button>

            <a
              href={`https://wa.me/?text=${promoShareText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/15 sm:text-sm"
            >
              <Share2 className="size-4" aria-hidden="true" />
              Share
            </a>
          </div>
        </div>

        {/* Sub-Category Filter Tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.id;
            const isDinnerTab = tab.id === 'dinner-lunch';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? 'border-amber-300 bg-amber-400 text-neutral-950 shadow-sm'
                    : isDinnerTab
                      ? 'border-amber-300/45 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                      : 'border-white/15 bg-white/5 text-[#EDE4DC] hover:bg-white/12'
                }`}
              >
                {tab.id === 'dinner-lunch' && <UtensilsCrossed className="size-3.5" aria-hidden="true" />}
                {tab.id === 'bakers' && <Cake className="size-3.5" aria-hidden="true" />}
                {tab.id === 'hampers' && <Gift className="size-3.5" aria-hidden="true" />}
                {tab.id === 'catering' && <Wine className="size-3.5" aria-hidden="true" />}
                {tab.id === 'decor' && <PartyPopper className="size-3.5" aria-hidden="true" />}
                {tab.id === 'all' && <Sparkles className="size-3.5" aria-hidden="true" />}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Hyderabad-Only Custom New Year Party Menu Builder OR Vendor Grid */}
        {activeTab === 'dinner-lunch' && isHyderabadEligible ? (
          <ChristmasCustomMenuBuilder dishes={christmasDishes} onOrderSent={onNotify} />
        ) : festiveVendors.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-white/12 bg-[#1D1714] p-8 text-center">
            <p className="text-base font-bold text-white">
              Be the first baker or vendor featured in this New Year category!
            </p>
            <p className="mt-1 text-xs text-[#CBBBAE]">
              List your New Year cakes, gift hampers, or party packages for free and get
              highlighted right here.
            </p>
            <button
              type="button"
              onClick={onOpenChristmasListModal}
              className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-neutral-950 hover:bg-amber-300"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Add My New Year Listing
            </button>
          </div>
        ) : (
          <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {festiveVendors.map((vendor) => {
              const editable = canEditVendor(vendor);
              const builderModeConfig = isCustomBuilderActive(vendor)
                ? getCustomBuilderModeConfig(
                    vendor.customBuilderMode ?? suggestBuilderModeForCategory(vendor.category)
                  )
                : null;
              const festiveHeadline =
                (vendor.christmasSpecial && sanitizeSeasonalOffer(vendor.christmasOffer)) ||
                sanitizeSeasonalOffer(vendor.promoBanner);
              const cleanTagline = getEffectiveVendorTagline(vendor);
              const areaDisplay = normalizeLocationDisplay(vendor.area || '');
              const cityDisplay = normalizeLocationDisplay(vendor.city || '') || vendor.city;
              const ownAreaLabel =
                areaDisplay && cityDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
                  ? `${areaDisplay}, ${cityDisplay}`
                  : areaDisplay || cityDisplay || vendor.country;
              const cleanTargetCity = (selectedCity || '').trim();
              const targetSlug = cleanTargetCity ? normalizeLocationSlug(cleanTargetCity) : '';
              const isTargetOwnLocation = Boolean(
                targetSlug &&
                  (targetSlug === normalizeLocationSlug(areaDisplay) ||
                    targetSlug === normalizeLocationSlug(cityDisplay))
              );
              const deliversToSelectedCity = Boolean(
                cleanTargetCity &&
                  !isTargetOwnLocation &&
                  vendorSavedDeliveryCoversArea(vendor, cleanTargetCity, selectedState)
              );
              const isCoverLogo = Boolean(vendor.logo && vendor.image && vendor.logo === vendor.image);

              const confirmedNewYear = hasConfirmedNewYearAvailability(vendor);
              const visibleProducts = filterPublicVendorProducts(vendor.products);

              return (
                <article
                  key={`nye-${vendor.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#1D1714] text-white shadow-xl transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300/50"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-black/40">
                    <img
                      src={vendor.image}
                      alt={`${vendor.name} — ${vendor.category} in ${ownAreaLabel}`}
                      width={480}
                      height={300}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0 && img.naturalWidth / img.naturalHeight >= 2.2) {
                          img.classList.remove('object-cover');
                          img.classList.add('object-contain', 'p-3', 'bg-black/40');
                        }
                      }}
                      className={
                        isCoverLogo
                          ? 'h-full w-full bg-white p-3 object-contain transition-transform duration-500 group-hover:scale-[1.03]'
                          : 'h-full w-full object-cover transition-transform duration-500 group-hover:scale-105'
                      }
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25" />

                    {(confirmedNewYear || builderModeConfig) && (
                      <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
                        {confirmedNewYear && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/45 bg-[#14100E]/85 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-sm">
                            <Sparkles className="size-3 text-amber-300" aria-hidden="true" />
                            New Year Special
                          </span>
                        )}
                        {builderModeConfig && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-neutral-950/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                            <Package className="size-3 text-amber-300" aria-hidden="true" />
                            {builderModeConfig.customerTitle}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="absolute right-3 top-3 flex items-center gap-1.5">
                      {hasActiveBusinessPlan(vendor) && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-1 text-[10px] font-extrabold text-neutral-950 shadow">
                          <Crown className="size-3" aria-hidden="true" />
                          Top Listed
                        </span>
                      )}
                      {onShareVendor && (
                        <button
                          type="button"
                          aria-label={`Share ${vendor.name}`}
                          title={`Share ${vendor.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onShareVendor(vendor);
                          }}
                          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-bold shadow-md backdrop-blur-md transition-colors ${
                            recentlySharedVendorId === vendor.id
                              ? 'bg-emerald-500 text-white'
                              : 'bg-black/65 text-white hover:bg-amber-400 hover:text-neutral-950'
                          }`}
                        >
                          {recentlySharedVendorId === vendor.id ? (
                            <>
                              <Check className="size-3.5" aria-hidden="true" />
                              <span>Shared!</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="size-3.5" aria-hidden="true" />
                              <span>Share</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                        <MapPin className="size-3 text-amber-300" aria-hidden="true" />
                        {deliversToSelectedCity ? `Delivers to ${cleanTargetCity}` : ownAreaLabel}
                      </span>
                      {(() => {
                        const computedStart = computeVendorStartingPriceUsd(vendor);
                        return computedStart > 0 ? (
                          <span className="rounded-md bg-black/75 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-amber-300 backdrop-blur-sm">
                            from {formatMoney(computedStart, currency)}
                          </span>
                        ) : null;
                      })()}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    {/* Seasonal Offer Highlight Bar — only when non-legacy vendor offer is set */}
                    {festiveHeadline && (
                      <div className="mb-2.5 rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-100">
                        <Sparkles className="mr-1 inline size-3.5 text-amber-300" aria-hidden="true" />
                        {festiveHeadline}
                      </div>
                    )}

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectVendor(vendor)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectVendor(vendor);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {vendor.logo && (
                            <img
                              src={vendor.logo}
                              alt={`${vendor.name} logo`}
                              width={32}
                              height={32}
                              loading="lazy"
                              decoding="async"
                              className="size-8 shrink-0 rounded-lg border border-white/25 bg-white p-0.5 object-contain"
                            />
                          )}
                          <h3 className="line-clamp-1 text-base font-bold text-white transition-colors group-hover:text-amber-200">
                            {vendor.name}
                          </h3>
                        </div>
                        {isVendorVerified(vendor) && (
                          <BadgeCheck
                            className="size-4 shrink-0 text-amber-300"
                            aria-label="Verified by FindMyBites"
                          />
                        )}
                      </div>

                      {cleanTagline && (
                        <p className="mt-1 line-clamp-2 text-xs text-[#CBBBAE]">
                          {cleanTagline}
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center justify-between text-xs text-[#D6C6B9]">
                        <span className="truncate font-semibold text-[#F4EAE1]">{vendor.category}</span>
                        {vendor.reviewCount > 0 ? (
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <Star
                              className="size-3.5 fill-amber-400 text-amber-400"
                              aria-hidden="true"
                            />
                            <span className="font-mono font-bold tabular-nums text-white">
                              {vendor.rating.toFixed(1)}
                            </span>
                            <span>({vendor.reviewCount})</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                            New
                          </span>
                        )}
                      </div>
                      {/* Real DB Menu Preview */}
                      {visibleProducts.length > 0 && (
                        <div className="mt-3 rounded-lg border border-white/10 bg-black/25 p-2.5">
                          <ul className="space-y-1 text-xs">
                            {visibleProducts.slice(0, 3).map((item) => {
                              const effPrice = getEffectiveProductPriceUsd(item);
                              return (
                                <li
                                  key={item.id}
                                  className="flex items-baseline justify-between gap-2 text-[#EFE5DC]"
                                >
                                  <span className="truncate">{item.name}</span>
                                  {effPrice > 0 && (
                                    <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-amber-300">
                                      {formatMoney(effPrice, currency)}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {!confirmedNewYear && (
                        <p className="mt-2.5 rounded-lg border border-amber-300/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                          Ask baker to confirm New Year availability
                        </p>
                      )}
                    </div>

                    <div className="mt-auto space-y-2 border-t border-white/10 pt-3 mt-4">
                      {editable && (
                        <button
                          type="button"
                          onClick={() => onEditVendor(vendor)}
                          className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-neutral-950 hover:bg-amber-300"
                        >
                          <Edit3 className="size-3.5" aria-hidden="true" />
                          Edit My Storefront
                        </button>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={`/v/${encodeURIComponent(vendor.slug)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            onSelectVendor(vendor);
                          }}
                          className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                            builderModeConfig
                              ? 'border-amber-300 bg-amber-400 text-neutral-950 hover:bg-amber-300'
                              : 'border-white/20 bg-white/5 text-white hover:bg-white/15'
                          }`}
                        >
                          {builderModeConfig ? (
                            <>
                              <Package className="size-3.5" aria-hidden="true" />
                              Build {builderModeConfig.id === 'catering' ? 'Plate' : 'Box'}
                            </>
                          ) : (
                            <>
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                              View Website
                            </>
                          )}
                        </a>
                        {isVendorLeadModeActive(vendor, siteSettings) ||
                        !vendor.whatsappNumber?.trim() ? (
                          <button
                            type="button"
                            onClick={() =>
                              onGetQuote
                                ? onGetQuote(
                                    vendor,
                                    'New Year Cake Enquiry — please confirm New Year availability'
                                  )
                                : onSelectVendor(vendor)
                            }
                            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Get a quote
                          </button>
                        ) : (
                          <a
                            href={buildWhatsAppUrl(
                              vendor,
                              `Hi ${vendor.name}! I found your storefront on FindMyBites (www.findmybites.com). Could you confirm New Year cake availability and share available options?`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onTrackWhatsAppClick(vendor.id)}
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Clear footer links to dedicated New Year & Christmas Cakes pages */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-[#D6C6B9]">
          <a
            href="/hyderabad/new-year-cakes"
            onClick={(e) => {
              if (!onOpenNewYearPage || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenNewYearPage();
            }}
            className="font-bold text-amber-300 hover:underline"
          >
            Browse all Hyderabad New Year Cakes &amp; live baker menus →
          </a>
          <a
            href="/hyderabad/christmas-cakes"
            onClick={(e) => {
              if (!onOpenChristmasPage || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenChristmasPage();
            }}
            className="font-semibold text-[#D6C6B9] hover:text-white hover:underline"
          >
            Christmas Cakes in Hyderabad →
          </a>
        </div>
      </div>
    </section>
  );
}
