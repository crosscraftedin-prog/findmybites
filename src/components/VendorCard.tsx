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
  suggestBuilderModeForCategory,
  vendorSavedDeliveryCoversArea,
} from '../data/vendors';
import { normalizeLocationDisplay, normalizeLocationSlug } from '../utils/locationNormalization';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  getEffectiveVendorTagline,
  isVendorVerified,
  vendorHasConfirmedEggless,
} from '../utils/vendorCatalogRules';
import { getEffectiveProductPriceUsd } from '../utils/shopVisibility';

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
  showMenuPreview?: boolean;
  newYearAvailabilityNote?: string;
  customWhatsAppText?: string;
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
  showMenuPreview = false,
  newYearAvailabilityNote,
  customWhatsAppText,
  onToggleSave,
  onSelect,
  onGetQuote,
  onShare,
  onEdit,
  onTrackWhatsAppClick,
}: VendorCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [containCoverImage, setContainCoverImage] = useState<boolean>(() =>
    Boolean(vendor.logo && vendor.image && vendor.logo === vendor.image)
  );
  const isUnclaimed = vendor.claimStatus === 'pending';
  const isPaid = hasActiveBusinessPlan(vendor);
  const showFeaturedBadge = isPaid && !isUnclaimed;
  const showVerifiedBadge = isVendorVerified(vendor);
  const areaDisplay = normalizeLocationDisplay(vendor.area || '');
  const cityDisplay = normalizeLocationDisplay(vendor.city || '');
  const stateDisplay = normalizeLocationDisplay(vendor.state || '');
  const ownAreaLabel =
    areaDisplay && cityDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
      ? `${areaDisplay}, ${cityDisplay}`
      : areaDisplay || cityDisplay || stateDisplay;
  const cleanBrowsingArea = browsingCity?.trim() || '';
  const browsingAreaSlug = cleanBrowsingArea ? normalizeLocationSlug(cleanBrowsingArea) : '';
  const isSameAsOwnLocation = Boolean(
    browsingAreaSlug &&
      (browsingAreaSlug === normalizeLocationSlug(areaDisplay) ||
        browsingAreaSlug === normalizeLocationSlug(cityDisplay))
  );
  const deliversToBrowsingArea = Boolean(
    cleanBrowsingArea &&
      !isSameAsOwnLocation &&
      vendorSavedDeliveryCoversArea(vendor, cleanBrowsingArea, browsingState)
  );
  const coverageLabel = getVendorCoverageLabel(vendor, browsingState, browsingCity);
  const isMultiState = Boolean(coverageLabel);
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
    customWhatsAppText ||
    (browsingState && browsingState !== vendor.state && isMultiState
      ? `Hi ${vendor.name}, I found your storefront on FindMyBites while browsing ${browsingState}. I'd like to enquire about an order for ${browsingState}!`
      : undefined);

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
          <>
            {containCoverImage && (
              <img
                src={vendor.image}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-xl"
              />
            )}
            <img
              src={vendor.image}
              alt={`${vendor.name} - ${vendor.category} in ${areaDisplay || cityDisplay}${areaDisplay && cityDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase() ? `, ${cityDisplay}` : ''}`}
              width={640}
              height={400}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  const ratio = img.naturalWidth / img.naturalHeight;
                  if (ratio >= 2.2) {
                    setContainCoverImage(true);
                  }
                }
              }}
              onError={() => setImgFailed(true)}
              className={
                containCoverImage
                  ? 'relative h-full w-full object-contain p-3 transition-transform duration-500 group-hover:scale-[1.03]'
                  : 'h-full w-full object-cover transition-transform duration-500 group-hover:scale-105'
              }
            />
          </>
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

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A100B]/70 via-transparent to-[#1A100B]/20" />

        {/* Single Top-Left Editorial Marker (max 1 tag to avoid pill clutter) */}
        {(vendor.isDemo || isUnclaimed || builderModeConfig || showFeaturedBadge) && (
          <div className="absolute left-3 top-3">
            {vendor.isDemo ? (
              <span className="inline-flex items-center rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-neutral-950 shadow-sm">
                Demo
              </span>
            ) : isUnclaimed ? (
              <span
                className="inline-flex items-center rounded-md bg-[#1C130E]/85 px-2 py-0.5 text-[10px] font-semibold text-white/95 backdrop-blur-md"
                title="Listing created from public information and not yet claimed or verified by the business owner"
              >
                Unclaimed
              </span>
            ) : builderModeConfig ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#2C1A13]/90 px-2.5 py-1 text-[11px] font-semibold text-[#F8EFE6] shadow-sm backdrop-blur-md">
                <Package className="size-3 text-[#C8DB82]" aria-hidden="true" />
                {builderModeConfig.customerTitle}
              </span>
            ) : showFeaturedBadge ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#2C1A13]/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#EBD4AF] shadow-sm backdrop-blur-md">
                <Crown className="size-3" aria-hidden="true" />
                Spotlight
              </span>
            ) : null}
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
              className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-xs font-semibold shadow-sm backdrop-blur-md transition-all sm:min-h-[34px] sm:min-w-0 ${
                isRecentlyShared
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#FFFDF9]/92 text-[#2C1D16] hover:bg-white hover:text-brand dark:bg-[#1E1916]/90 dark:text-[#F6EFE8]'
              }`}
            >
              {isRecentlyShared ? (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>Shared</span>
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
            className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-[#FFFDF9]/92 text-[#4A352A] shadow-sm backdrop-blur-md transition-colors hover:bg-white hover:text-brand dark:bg-[#1E1916]/90 dark:text-[#E5D9CF] sm:size-8.5"
          >
            <Heart
              className={`size-4 ${isSaved ? 'fill-brand text-brand' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Bottom Image Overlay: Verified Delivery Coverage or Own Area (left) + Starting Price (right) */}
        {deliversToBrowsingArea ? (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-xs font-semibold text-white drop-shadow-sm">
            <Globe2 className="size-3.5 text-[#C8DB82]" aria-hidden="true" />
            <span>Delivers to {cleanBrowsingArea}</span>
          </div>
        ) : reliableDistanceKm != null && !(isMultiState && reliableDistanceKm > 60) ? (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-xs font-semibold text-white drop-shadow-sm">
            <MapPin className="size-3.5 text-[#EBD4AF]" aria-hidden="true" />
            <span className="tabular-nums">
              {reliableDistanceKm < 1
                ? `${Math.round(reliableDistanceKm * 1000)} m away`
                : `${reliableDistanceKm < 50 ? reliableDistanceKm.toFixed(1) : Math.round(reliableDistanceKm).toLocaleString()} km away`}
            </span>
          </div>
        ) : ownAreaLabel ? (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-xs font-semibold text-white drop-shadow-sm">
            <MapPin className="size-3.5 text-[#EBD4AF]" aria-hidden="true" />
            <span>{ownAreaLabel}</span>
          </div>
        ) : null}

        <div className="absolute bottom-3 right-3 rounded-md bg-[#1C120D]/80 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[#FFFBF5] backdrop-blur-md">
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

      <div className="flex flex-1 flex-col p-5">
        <a
          href={`/v/${encodeURIComponent(vendor.slug)}`}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onSelect(vendor);
          }}
          className="block cursor-pointer focus-visible:outline-2"
        >
          {/* Quiet Category & Rating Header Line */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate font-medium" title={getVendorAllCategories(vendor).join(' · ')}>
              {vendor.category}
              {cleanProductCount > 0
                ? ` · ${cleanProductCount} ${
                    vendor.marketplace === 'party'
                      ? cleanProductCount === 1
                        ? 'package'
                        : 'packages'
                      : cleanProductCount === 1
                        ? 'item'
                        : 'items'
                  }`
                : ''}
            </span>
            {vendor.reviewCount > 0 && vendor.rating > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {vendor.rating.toFixed(1)}
                </span>
                <span className="tabular-nums">({vendor.reviewCount})</span>
              </span>
            ) : (
              <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                New
              </span>
            )}
          </div>

          {/* Editorial Serif Vendor Title */}
          <div className="mt-1.5 flex items-center gap-2">
            {vendor.logo && (
              <img
                src={vendor.logo}
                alt={`${vendor.name} logo - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
                width={32}
                height={32}
                loading="lazy"
                decoding="async"
                className="size-8 shrink-0 rounded-lg border border-border bg-white p-0.5 object-contain"
              />
            )}
            <h3
              className="line-clamp-1 text-lg font-bold leading-snug text-foreground transition-colors group-hover:text-brand"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              {vendor.name}
            </h3>
            {showVerifiedBadge && (
              <BadgeCheck
                className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-label="Verified by FindMyBites"
              />
            )}
          </div>

          {(vendor.ownerName || vendor.ownerPhoto) && (
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {vendor.ownerPhoto && (
                <img
                  src={vendor.ownerPhoto}
                  alt={vendor.ownerName ? `${vendor.ownerName} — ${vendor.name}` : `${vendor.name} owner`}
                  width={18}
                  height={18}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-4.5 shrink-0 rounded-full border border-border object-cover"
                />
              )}
              <span className="truncate font-medium text-foreground/75">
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
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {cleanTagline}
            </p>
          )}

          {/* Clean Unboxed Location & Attributes Line (zero pill badge spam) */}
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="size-3 shrink-0" aria-hidden="true" />
              {areaDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
                ? `${areaDisplay}, ${cityDisplay}`
                : cityDisplay || areaDisplay}
            </span>
            {confirmedLeadTimeHours !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3 shrink-0" aria-hidden="true" />
                  {confirmedLeadTimeHours >= 48 && confirmedLeadTimeHours % 24 === 0
                    ? `${confirmedLeadTimeHours / 24}d notice`
                    : `${confirmedLeadTimeHours}h notice`}
                </span>
              </>
            )}
            {confirmedEggless && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Leaf className="size-3 shrink-0" aria-hidden="true" />
                  Eggless
                </span>
              </>
            )}
          </p>
        </a>

        {/* Real DB Menu Preview & Honest Availability Note (shown on New Year Cakes page) */}
        {showMenuPreview && visibleProducts.length > 0 && (
          <div className="mt-3 rounded-xl border border-border/80 bg-muted/40 p-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Real Menu Items ({visibleProducts.length})
            </p>
            <ul className="mt-1.5 space-y-1 text-xs">
              {visibleProducts.slice(0, 4).map((item) => {
                const effPrice = getEffectiveProductPriceUsd(item);
                return (
                  <li
                    key={item.id}
                    className="flex items-baseline justify-between gap-2 text-foreground"
                  >
                    <span className="truncate font-medium">{item.name}</span>
                    {effPrice > 0 && (
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-brand">
                        {formatMoney(effPrice, currency)}
                      </span>
                    )}
                  </li>
                );
              })}
              {visibleProducts.length > 4 && (
                <li className="text-[11px] text-muted-foreground">
                  +{visibleProducts.length - 4} more on storefront
                </li>
              )}
            </ul>
          </div>
        )}

        {newYearAvailabilityNote && (
          <p className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            {newYearAvailabilityNote}
          </p>
        )}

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
