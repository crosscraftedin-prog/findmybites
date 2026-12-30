import { useEffect, useMemo, useState } from 'react';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  Cookie,
  ExternalLink,
  MapPin,
  Store,
  X,
} from 'lucide-react';
import {
  BookingEnquiry,
  CurrencyCode,
  SiteSettings,
  Vendor,
  formatMoney,
  isVendorLeadModeActive,
} from '../data/vendors';
import { isLiveNonDemoVendor } from '../utils/shopVisibility';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import {
  getVendorCookieFlavors,
  isCookieItem,
  vendorHasCookieBoxBuilder,
} from '../utils/cookieBox';
import {
  filterPublicVendorProducts,
  isProductPriceUnconfirmed,
} from '../utils/vendorCatalogRules';
import {
  ComposedCookieBoxPayload,
  CookieBoxBuilder,
} from './CookieBoxBuilder';
import {
  DirectCheckoutItem,
  DirectOrderCheckoutModal,
} from './DirectOrderCheckoutModal';
import { FoodTypeIcon } from './FoodTypeBadge';

interface CookiesMarketplacePageProps {
  vendors: Vendor[];
  currency: CurrencyCode;
  siteSettings: SiteSettings;
  userDisplayName?: string;
  userEmail?: string;
  razorpayLive?: boolean;
  onClose: () => void;
  onSelectVendor: (vendor: Vendor) => void;
  onGetQuote: (vendor: Vendor, prefillItem?: string, productId?: string) => void;
  onCreateBooking: (booking: BookingEnquiry) => void;
  onTrackWhatsAppClick: (vendorId: string) => void;
  onOpenListBusiness: () => void;
}

export function CookiesMarketplacePage({
  vendors,
  currency,
  siteSettings,
  userDisplayName,
  userEmail,
  razorpayLive = false,
  onClose,
  onSelectVendor,
  onGetQuote,
  onCreateBooking,
  onTrackWhatsAppClick,
  onOpenListBusiness,
}: CookiesMarketplacePageProps) {
  const liveVendors = useMemo(
    () =>
      vendors.filter(
        (v) => v.status === 'active' && v.marketplace !== 'party' && isLiveNonDemoVendor(v)
      ),
    [vendors]
  );

  // Vendors eligible for the interactive 3D Compose Your Cookie Box builder (2+ cookie flavors)
  const cookieBoxVendors = useMemo(
    () => liveVendors.filter((v) => vendorHasCookieBoxBuilder(v)),
    [liveVendors]
  );

  // All individual cookie listings across every active vendor (including stores with 1 cookie SKU)
  const allCookieEntries = useMemo(() => {
    const out: Array<{ vendor: Vendor; product: Vendor['products'][number] }> = [];
    for (const v of liveVendors) {
      const visible = filterPublicVendorProducts(v.products || []);
      for (const p of visible) {
        if (p.inStock !== false && isCookieItem(p)) {
          out.push({ vendor: v, product: p });
        }
      }
    }
    return out;
  }, [liveVendors]);

  const [selectedVendorId, setSelectedVendorId] = useState<string>(
    cookieBoxVendors[0]?.id ?? ''
  );
  const [activeBoxSlotCount, setActiveBoxSlotCount] = useState<number>(0);
  const [pendingVendorSwitch, setPendingVendorSwitch] = useState<Vendor | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<{
    vendor: Vendor;
    items: DirectCheckoutItem[];
  } | null>(null);

  useEffect(() => {
    if (
      cookieBoxVendors.length > 0 &&
      !cookieBoxVendors.some((v) => v.id === selectedVendorId)
    ) {
      setSelectedVendorId(cookieBoxVendors[0].id);
      setActiveBoxSlotCount(0);
    }
  }, [cookieBoxVendors, selectedVendorId]);

  useEffect(() => {
    if (!pendingVendorSwitch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingVendorSwitch(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingVendorSwitch]);

  const activeCookieVendor =
    cookieBoxVendors.find((v) => v.id === selectedVendorId) ?? cookieBoxVendors[0] ?? null;

  const handleRequestVendorSwitch = (nextVendor: Vendor) => {
    if (!activeCookieVendor || nextVendor.id === activeCookieVendor.id) return;
    if (activeBoxSlotCount > 0) {
      setPendingVendorSwitch(nextVendor);
      return;
    }
    setSelectedVendorId(nextVendor.id);
    setActiveBoxSlotCount(0);
  };

  const confirmVendorSwitch = () => {
    if (!pendingVendorSwitch) return;
    setSelectedVendorId(pendingVendorSwitch.id);
    setActiveBoxSlotCount(0);
    setPendingVendorSwitch(null);
  };

  const activeLeadMode = activeCookieVendor
    ? isVendorLeadModeActive(activeCookieVendor, siteSettings)
    : false;
  const allowDirectOrder =
    !activeLeadMode || siteSettings.allowDirectOrderingOnLeadMode !== false;

  const handleAddComposedBox = (payload: ComposedCookieBoxPayload) => {
    if (!activeCookieVendor) return;
    setCheckoutTarget({
      vendor: activeCookieVendor,
      items: [
        {
          key: `cookie-box-${payload.boxSize}-${Date.now()}`,
          product: payload.referenceProduct,
          displayName: payload.displayName,
          unitPriceUsd: payload.totalUsd,
          qty: 1,
        },
      ],
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-semibold text-foreground whitespace-nowrap transition-colors hover:text-brand"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            FindMyBites
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <a
              href="#cookie-box-studio"
              className="whitespace-nowrap transition-colors hover:text-foreground"
            >
              Compose Box
            </a>
            <a
              href="#all-cookies"
              className="whitespace-nowrap transition-colors hover:text-foreground"
            >
              All Cookies ({allCookieEntries.length})
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenListBusiness}
            className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background whitespace-nowrap transition-opacity hover:opacity-90"
          >
            List Your Cookies
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Editorial Intro */}
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-muted-foreground">
            Artisanal Cookies · Custom Gift Boxes · Hyderabad
          </p>
          <h1
            className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-5xl"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Handcrafted cookie boxes, composed to order.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pick a local home baker below, choose your box size, and watch every cookie flavor drop
            into your custom gift box live.
          </p>
        </div>

        {/* Interactive Cookie Box Studio Section */}
        <section id="cookie-box-studio" className="mt-8 sm:mt-10">
          {activeCookieVendor ? (
            <div className="space-y-4">
              {/* Vendor Selector Strip (clean interactive tabs, zero pill clutter) */}
              <div className="space-y-2 border-b border-border pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Select a cookie baker">
                    {cookieBoxVendors.map((v) => {
                      const selected = v.id === activeCookieVendor.id;
                      const flavorCount = getVendorCookieFlavors(v).length;
                      const areaLabel = normalizeLocationDisplay(v.area || v.city || 'Hyderabad');
                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => handleRequestVendorSwitch(v)}
                          className={`min-h-[40px] cursor-pointer rounded-lg border px-3.5 py-2 text-left text-xs transition-colors ${
                            selected
                              ? 'border-[#4A2C23] bg-[#4A2C23] font-semibold text-[#FFF8F2] dark:border-[#EFE0D2] dark:bg-[#EFE0D2] dark:text-[#231510]'
                              : 'border-border bg-card font-medium text-foreground hover:border-foreground/40'
                          }`}
                        >
                          <span>{v.name}</span>
                          <span className={`ml-1.5 ${selected ? 'opacity-80' : 'text-muted-foreground'}`}>
                            · {areaLabel} ({flavorCount})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectVendor(activeCookieVendor)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground underline-offset-4 hover:text-brand hover:underline"
                  >
                    <Store className="size-3.5" aria-hidden="true" />
                    Open {activeCookieVendor.name} Storefront
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  One store per box · Every cookie in a box comes fresh from a single baker ({activeCookieVendor.name}).
                </p>
              </div>

              <CookieBoxBuilder
                key={activeCookieVendor.id}
                vendor={activeCookieVendor}
                currency={currency}
                shareUrl={`findmybites.com/v/${activeCookieVendor.slug}`}
                leadModeActive={activeLeadMode}
                allowDirectOrder={allowDirectOrder}
                onAddCustomBoxToBasket={handleAddComposedBox}
                onGetQuote={onGetQuote}
                onTrackWhatsAppClick={onTrackWhatsAppClick}
                onSlotCountChange={setActiveBoxSlotCount}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center sm:p-12">
              <Cookie className="mx-auto size-10 text-muted-foreground/60" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold text-foreground">
                Cookie Box Studio activates automatically for cookie bakers
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                As soon as a baker lists 2 or more cookie flavors on FindMyBites, their branded
                interactive Cookie Box builder goes live here and on their storefront automatically.
              </p>
              <button
                type="button"
                onClick={onOpenListBusiness}
                className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
              >
                List Your Cookies Free
              </button>
            </div>
          )}
        </section>

        {/* All Listed Cookies Across Active Bakers */}
        {allCookieEntries.length > 0 && (
          <section id="all-cookies" className="mt-14 border-t border-border pt-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Freshly listed menu</p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  All Cookies Available Today
                </h2>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {allCookieEntries.length} {allCookieEntries.length === 1 ? 'item' : 'items'} ·{' '}
                {cookieBoxVendors.length}{' '}
                {cookieBoxVendors.length === 1 ? 'cookie baker' : 'cookie bakers'}
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {allCookieEntries.map(({ vendor, product }) => {
                const area = normalizeLocationDisplay(vendor.area || vendor.city || 'Hyderabad');
                return (
                  <article
                    key={`${vendor.id}-${product.id}`}
                    className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVendor(vendor)}
                      className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-muted text-left"
                    >
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-muted-foreground">
                          <Cookie className="size-10 opacity-50" aria-hidden="true" />
                        </div>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate font-medium text-foreground/80">
                          {vendor.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 truncate">
                          <MapPin className="size-3 shrink-0" aria-hidden="true" />
                          {area}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-start gap-1.5">
                        {product.foodType && (
                          <span className="mt-0.5 shrink-0">
                            <FoodTypeIcon foodType={product.foodType} size="xs" />
                          </span>
                        )}
                        <h3 className="text-base font-semibold leading-snug text-foreground">
                          {product.name}
                        </h3>
                      </div>

                      {product.description &&
                        product.description.trim().toLowerCase() !==
                          product.name.trim().toLowerCase() && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {product.description}
                          </p>
                        )}

                      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                        <div>
                          <p className="text-sm font-bold text-foreground tabular-nums">
                            {isProductPriceUnconfirmed(product) || !(Number(product.priceUsd) > 0)
                              ? 'Ask for price'
                              : formatMoney(product.priceUsd, currency)}
                          </p>
                          {product.serves && (
                            <p className="text-[11px] text-muted-foreground">{product.serves}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectVendor(vendor)}
                          className="inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-lg border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground"
                        >
                          View Store
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <FindMyBitesSocialLinks variant="footer-bar" />

      <DirectOrderCheckoutModal
        vendor={checkoutTarget?.vendor ?? null}
        items={checkoutTarget?.items ?? []}
        currency={currency}
        razorpayLive={razorpayLive}
        leadModeActive={
          checkoutTarget ? isVendorLeadModeActive(checkoutTarget.vendor, siteSettings) : false
        }
        defaultCustomerName={userDisplayName || ''}
        defaultCustomerContact={userEmail || ''}
        onClose={() => setCheckoutTarget(null)}
        onOrderPlaced={(order) => {
          onCreateBooking(order);
          setCheckoutTarget(null);
        }}
        onTrackWhatsAppClick={onTrackWhatsAppClick}
      />

      {/* Single-Store Box Confirmation Modal */}
      {pendingVendorSwitch && activeCookieVendor && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-single-store-title"
          onClick={() => setPendingVendorSwitch(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#8D5A47] dark:text-[#D5A38C]">
                  One store per cookie box
                </p>
                <h3
                  id="cookie-single-store-title"
                  className="mt-1 text-lg font-extrabold tracking-tight text-foreground"
                >
                  Switch from {activeCookieVendor.name} to {pendingVendorSwitch.name}?
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setPendingVendorSwitch(null)}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Your box currently has{' '}
              <span className="font-semibold text-foreground">
                {activeBoxSlotCount} {activeBoxSlotCount === 1 ? 'cookie' : 'cookies'}
              </span>{' '}
              from <span className="font-semibold text-foreground">{activeCookieVendor.name}</span>.
              Each box can only include cookies from one store — you can&apos;t mix cookies from
              different bakers in the same box.
            </p>

            <p className="mt-2.5 text-sm text-foreground">
              Start a fresh box from{' '}
              <span className="font-semibold">{pendingVendorSwitch.name}</span> instead?
            </p>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPendingVendorSwitch(null)}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-4 text-xs font-bold text-foreground transition-colors hover:bg-accent"
              >
                Keep {activeCookieVendor.name} box
              </button>
              <button
                type="button"
                onClick={confirmVendorSwitch}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-[#4A2C23] px-4 text-xs font-bold text-[#FFF8F2] transition-colors hover:bg-[#3A211A] dark:bg-[#EFE0D2] dark:text-[#231510]"
              >
                Switch to {pendingVendorSwitch.name}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
