import { useState } from 'react';
import {
  BadgeCheck,
  Check,
  Clock,
  Crown,
  Edit3,
  ExternalLink,
  Globe2,
  Heart,
  Leaf,
  MapPin,
  MessageCircle,
  MessageSquareQuote,
  Package,
  PartyPopper,
  Share2,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import {
  CurrencyCode,
  Vendor,
  buildWhatsAppUrl,
  formatMoney,
  getCustomBuilderModeConfig,
  getVendorAllCategories,
  getVendorCoverageLabel,
  getVendorStartingPriceUnit,
  hasActiveBusinessPlan,
  isCustomBuilderActive,
  isVendorFssaiVerified,
  suggestBuilderModeForCategory,
} from '../data/vendors';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  getEffectiveVendorTagline,
  vendorHasConfirmedEggless,
} from '../utils/vendorCatalogRules';

interface VendorCardProps {
  vendor: Vendor;
  currency: CurrencyCode;
  isSaved: boolean;
  isRecentlyShared?: boolean;
  distanceKm?: number | null;
  browsingState?: string;
  browsingCity?: string;
  canEdit?: boolean;
  leadModeActive?: boolean;
  onToggleSave: (vendorId: string) => void;
  onSelect: (vendor: Vendor) => void;
  onGetQuote?: (vendor: Vendor) => void;
  onShare?: (vendor: Vendor) => void;
  onEdit?: (vendor: Vendor) => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
}

export function VendorCard({
  vendor,
  currency,
  isSaved,
  isRecentlyShared = false,
  distanceKm,
  browsingState,
  browsingCity,
  canEdit = false,
  leadModeActive = false,
  onToggleSave,
  onSelect,
  onGetQuote,
  onShare,
  onEdit,
  onTrackWhatsAppClick,
}: VendorCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const isUnclaimed = vendor.claimStatus === 'pending';
  const isPaid = hasActiveBusinessPlan(vendor);
  const showFeaturedBadge = isPaid && !isUnclaimed;
  const showVerifiedBadge = !isUnclaimed && (vendor.verified || isVendorFssaiVerified(vendor));
  const areaDisplay = normalizeLocationDisplay(vendor.area || '');
  const cityDisplay = normalizeLocationDisplay(vendor.city || '');
  const stateDisplay = normalizeLocationDisplay(vendor.state || '');
  const coverageLabel = getVendorCoverageLabel(vendor, browsingState, browsingCity);
  const isMultiState = Boolean(coverageLabel);
  const isDifferentCity = Boolean(
    browsingCity && cityDisplay.trim().toLowerCase() !== browsingCity.trim().toLowerCase()
  );
  const reliableDistanceKm =
    typeof distanceKm === 'number' && Number.isFinite(distanceKm) && distanceKm >= 0.2
      ? distanceKm
      : null;
  const cleanTagline = getEffectiveVendorTagline(vendor);
  const visibleProducts = filterPublicVendorProducts(vendor.products);
  const cleanProductCount = visibleProducts.length;
  const computedStartingPriceUsd = computeVendorStartingPriceUsd({ products: visibleProducts });
  const confirmedLeadTimeHours = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
  const confirmedEggless = vendorHasConfirmedEggless(vendor);
  const hasCustomBuilder = isCustomBuilderActive(vendor);
  const builderModeConfig = hasCustomBuilder
    ? getCustomBuilderModeConfig(
        vendor.customBuilderMode ?? suggestBuilderModeForCategory(vendor.category)
      )
    : null;
  const cardWaText =
    browsingState && browsingState !== vendor.state && isMultiState
      ? `Hi ${vendor.name}, I found your storefront on FindMyBites while browsing ${browsingState}. I'd like to enquire about an order for ${browsingState}!`
      : undefined;

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
        isPaid
          ? 'border-brand/60 ring-1 ring-brand/15'
          : 'border-border hover:border-brand-border'
      }`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        {!imgFailed ? (
          <img
            src={vendor.image}
            alt={`${vendor.name} - ${vendor.category} in ${areaDisplay || cityDisplay}${areaDisplay && cityDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase() ? `, ${cityDisplay}` : ''}`}
            width={640}
            height={400}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted px-6 text-center text-muted-foreground">
            {vendor.marketplace === 'food' ? (
              <UtensilsCrossed className="size-8 text-brand" aria-hidden="true" />
            ) : (
              <PartyPopper className="size-8 text-brand" aria-hidden="true" />
            )}
            <span className="text-sm font-semibold text-foreground">{vendor.name}</span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />

        {/* Top-Left Card Badges: DEMO Label + Unclaimed Listing + Paid Priority Featured Label + Custom Box / Plate Builder Highlight */}
        {(vendor.isDemo || isUnclaimed || showFeaturedBadge || builderModeConfig) && (
          <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
            {vendor.isDemo && (
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-neutral-950 shadow-md">
                DEMO
              </div>
            )}
            {isUnclaimed && (
              <div
                className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-neutral-900/85 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-md backdrop-blur-md"
                title="Listing created from public information and not yet claimed or verified by the business owner"
              >
                Unclaimed listing
              </div>
            )}
            {showFeaturedBadge && (
              <div className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-brand-foreground shadow-md">
                <Crown className="size-3" aria-hidden="true" />
                Featured
              </div>
            )}
            {builderModeConfig && (
              <div className="inline-flex items-center gap-1 rounded-full bg-neutral-950/85 px-2.5 py-1 text-[11px] font-extrabold text-white ring-1 ring-brand/80 shadow-md backdrop-blur-md">
                <Package className="size-3 text-brand" aria-hidden="true" />
                {builderModeConfig.customerTitle}
              </div>
            )}
          </div>
        )}

        {/* Top-Right Quick Actions: Share + Save */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {onShare && (
            <button
              type="button"
              aria-label={`Share ${vendor.name}`}
              title={`Share ${vendor.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onShare(vendor);
              }}
              className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-xs font-bold shadow-sm backdrop-blur-md transition-all sm:min-h-[36px] sm:min-w-0 ${
                isRecentlyShared
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/90 text-neutral-800 hover:bg-white hover:text-brand dark:bg-neutral-900/85 dark:text-neutral-100'
              }`}
            >
              {isRecentlyShared ? (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>Shared!</span>
                </>
              ) : (
                <>
                  <Share2 className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            aria-label={isSaved ? `Remove ${vendor.name} from saved` : `Save ${vendor.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(vendor.id);
            }}
            className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/90 text-neutral-700 shadow-sm backdrop-blur-md transition-colors hover:bg-white hover:text-brand dark:bg-neutral-900/85 dark:text-neutral-200 sm:size-9"
          >
            <Heart
              className={`size-4 ${isSaved ? 'fill-brand text-brand' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {reliableDistanceKm != null ? (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md">
            {isMultiState && (reliableDistanceKm > 60 || isDifferentCity) ? (
              <>
                <Globe2 className="size-3 text-emerald-400" aria-hidden="true" />
                {browsingCity && isDifferentCity
                  ? `Delivers to ${browsingCity} from ${cityDisplay}`
                  : vendor.allStatesCoverage
                    ? vendor.country === 'India'
                      ? 'Pan-India Delivery'
                      : `All ${vendor.country} Delivery`
                    : 'Delivers to Your Area'}
              </>
            ) : (
              <>
                <MapPin className="size-3 text-brand" aria-hidden="true" />
                {reliableDistanceKm < 1
                  ? `${Math.round(reliableDistanceKm * 1000)} m away`
                  : `${reliableDistanceKm < 50 ? reliableDistanceKm.toFixed(1) : Math.round(reliableDistanceKm).toLocaleString()} km away`}
              </>
            )}
          </div>
        ) : coverageLabel ? (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
            <Globe2 className="size-3" aria-hidden="true" />
            {browsingCity && isDifferentCity
              ? `Delivers to ${browsingCity} from ${cityDisplay}`
              : coverageLabel}
          </div>
        ) : null}

        <div className="absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white backdrop-blur-md">
          {computedStartingPriceUsd > 0 ? (
            <>
              from {formatMoney(computedStartingPriceUsd, currency)}
              {(() => {
                const unit = getVendorStartingPriceUnit(vendor);
                return unit && unit !== 'onwards' ? (
                  <span className="ml-1 font-sans text-[10px] font-medium text-white/80">
                    {unit}
                  </span>
                ) : null;
              })()}
            </>
          ) : (
            <span className="font-sans text-[11px] font-semibold">Ask for Quote</span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <a
          href={`/v/${encodeURIComponent(vendor.slug)}`}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onSelect(vendor);
          }}
          className="block cursor-pointer focus-visible:outline-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {vendor.logo && (
                <img
                  src={vendor.logo}
                  alt={`${vendor.name} logo - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
                  width={28}
                  height={28}
                  loading="lazy"
                  decoding="async"
                  className="size-7 shrink-0 rounded-lg border border-border object-cover"
                />
              )}
              <h3 className="line-clamp-1 text-base font-bold leading-tight text-foreground transition-colors group-hover:text-brand">
                {vendor.name}
              </h3>
            </div>
            {showVerifiedBadge ? (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                title={
                  isVendorFssaiVerified(vendor)
                    ? `Verified — Identity, menu & FSSAI Lic. ${vendor.orderingConfig?.fssaiNumber} confirmed by FindMyBites`
                    : 'Verified — Identity & menu confirmed by FindMyBites'
                }
              >
                <BadgeCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Verified</span>
              </span>
            ) : isUnclaimed ? (
              <span
                className="inline-flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground"
                title="Unclaimed listing — not yet claimed or verified by the business owner"
              >
                Unclaimed
              </span>
            ) : null}
          </div>

          {(vendor.ownerName || vendor.ownerPhoto) && (
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {vendor.ownerPhoto && (
                <img
                  src={vendor.ownerPhoto}
                  alt={vendor.ownerName ? `${vendor.ownerName} — ${vendor.name}` : `${vendor.name} owner`}
                  width={20}
                  height={20}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-5 shrink-0 rounded-full border border-border object-cover"
                />
              )}
              <span className="truncate font-medium text-foreground/80">
                {vendor.ownerName
                  ? `${
                      vendor.marketplace !== 'party' && /(baker|cake|dessert)/i.test(vendor.category || '')
                        ? 'Baked by'
                        : 'By'
                    } ${vendor.ownerName}`
                  : vendor.marketplace !== 'party' && /(baker|cake|dessert)/i.test(vendor.category || '')
                    ? 'Baker & Owner'
                    : 'Owner'}
              </span>
            </div>
          )}

          {cleanTagline && (
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{cleanTagline}</p>
          )}

          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {areaDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
                ? `${areaDisplay}, ${cityDisplay}`
                : cityDisplay || areaDisplay}
              {stateDisplay ? ` · ${stateDisplay}, ${vendor.country}` : ` · ${vendor.country}`}
            </span>
          </div>

          {(coverageLabel || builderModeConfig || confirmedLeadTimeHours !== null || confirmedEggless) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {confirmedLeadTimeHours !== null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                  <Clock className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>
                    {confirmedLeadTimeHours >= 48 && confirmedLeadTimeHours % 24 === 0
                      ? `${confirmedLeadTimeHours / 24}d notice`
                      : `${confirmedLeadTimeHours}h notice`}
                  </span>
                </span>
              )}
              {confirmedEggless && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Leaf className="size-3 shrink-0" aria-hidden="true" />
                  <span>Eggless options</span>
                </span>
              )}
              {builderModeConfig && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand">
                  <Package className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{builderModeConfig.customerTitle}</span>
                </span>
              )}
              {coverageLabel && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  <Globe2 className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{coverageLabel}</span>
                </span>
              )}
            </div>
          )}

          {showVerifiedBadge && (
            <p className="mt-1.5 text-[10px] text-emerald-700/90 dark:text-emerald-300/90">
              Identity &amp; menu confirmed by FindMyBites
            </p>
          )}

          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            {(() => {
              const allCats = getVendorAllCategories(vendor);
              const extraCount = allCats.length - 1;
              return (
                <span
                  className="flex min-w-0 items-center gap-1.5 font-medium text-foreground"
                  title={allCats.join(' · ')}
                >
                  <span className="truncate">
                    {vendor.category}
                    {cleanProductCount > 0
                      ? ` · ${cleanProductCount} ${
                          vendor.marketplace === 'party'
                            ? cleanProductCount === 1
                              ? 'package'
                              : 'packages'
                            : cleanProductCount === 1
                              ? 'product'
                              : 'products'
                        }`
                      : ''}
                  </span>
                  {extraCount > 0 && (
                    <span className="shrink-0 rounded-md border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                      +{extraCount} more
                    </span>
                  )}
                </span>
              );
            })()}
            {vendor.reviewCount > 0 && vendor.rating > 0 ? (
              <span className="inline-flex items-center gap-1 shrink-0">
                <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {vendor.rating.toFixed(1)}
                </span>
                <span className="tabular-nums">({vendor.reviewCount})</span>
              </span>
            ) : (
              <span
                className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                title="New on FindMyBites — no verified customer reviews yet"
              >
                New
              </span>
            )}
          </div>
        </a>

        {/* Direct Action Row: Open One-Page Website + Direct WhatsApp (+ Owner Edit Storefront) */}
        <div className="mt-auto space-y-2 border-t border-border/70 pt-3 mt-4">
          {canEdit && onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(vendor);
              }}
              className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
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
                onSelect(vendor);
              }}
              className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                builderModeConfig
                  ? 'border-brand bg-brand text-brand-foreground hover:bg-brand-hover'
                  : 'border-border bg-background font-semibold text-foreground hover:border-brand hover:text-brand'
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

            {(leadModeActive || !vendor.whatsappNumber?.trim()) && onGetQuote ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onGetQuote(vendor);
                }}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
              >
                <MessageSquareQuote className="size-3.5" aria-hidden="true" />
                Get quote
              </button>
            ) : !vendor.whatsappNumber?.trim() ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(vendor);
                }}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
              >
                <MessageSquareQuote className="size-3.5" aria-hidden="true" />
                Get quote
              </button>
            ) : (
              <a
                href={buildWhatsAppUrl(vendor, cardWaText)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  onTrackWhatsAppClick?.(vendor.id);
                }}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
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
}
