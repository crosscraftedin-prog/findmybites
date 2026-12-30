import { useEffect, useMemo, useState } from 'react';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  ExternalLink,
  MapPin,
  Package,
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
  getVendorSnackBoxItems,
  isExplicitSnackBoxVendor,
  vendorHasSnackBoxBuilder,
} from '../utils/snackBox';
import { isProductPriceUnconfirmed } from '../utils/vendorCatalogRules';
import {
  ComposedSnackBoxPayload,
  SnackBoxBuilder,
} from './SnackBoxBuilder';
import {
  DirectCheckoutItem,
  DirectOrderCheckoutModal,
} from './DirectOrderCheckoutModal';
import { FoodTypeIcon } from './FoodTypeBadge';

interface SnackBoxesMarketplacePageProps {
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

export function SnackBoxesMarketplacePage({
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
}: SnackBoxesMarketplacePageProps) {
  const liveVendors = useMemo(
    () =>
      vendors.filter(
        (v) => v.status === 'active' && v.marketplace !== 'party' && isLiveNonDemoVendor(v)
      ),
    [vendors]
  );

  // Explicit Snack Box stores (like Bite Bloom) listed first, followed by other qualifying snack kitchens
  const snackBoxVendors = useMemo(() => {
    const qualified = liveVendors.filter((v) => vendorHasSnackBoxBuilder(v));
    return [...qualified].sort((a, b) => {
      const aExp = isExplicitSnackBoxVendor(a) ? 0 : 1;
      const bExp = isExplicitSnackBoxVendor(b) ? 0 : 1;
      if (aExp !== bExp) return aExp - bExp;
      return getVendorSnackBoxItems(b).length - getVendorSnackBoxItems(a).length;
    });
  }, [liveVendors]);

  const allSnackEntries = useMemo(() => {
    const out: Array<{ vendor: Vendor; product: Vendor['products'][number] }> = [];
    for (const v of snackBoxVendors) {
      for (const p of getVendorSnackBoxItems(v)) {
        out.push({ vendor: v, product: p });
      }
    }
    return out;
  }, [snackBoxVendors]);

  const [selectedVendorId, setSelectedVendorId] = useState<string>(
    snackBoxVendors[0]?.id ?? ''
  );
  const [activeBoxSlotCount, setActiveBoxSlotCount] = useState<number>(0);
  const [pendingVendorSwitch, setPendingVendorSwitch] = useState<Vendor | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<{
    vendor: Vendor;
    items: DirectCheckoutItem[];
  } | null>(null);

  useEffect(() => {
    if (
      snackBoxVendors.length > 0 &&
      !snackBoxVendors.some((v) => v.id === selectedVendorId)
    ) {
      setSelectedVendorId(snackBoxVendors[0].id);
      setActiveBoxSlotCount(0);
    }
  }, [snackBoxVendors, selectedVendorId]);

  useEffect(() => {
    if (!pendingVendorSwitch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingVendorSwitch(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingVendorSwitch]);

  const activeSnackVendor =
    snackBoxVendors.find((v) => v.id === selectedVendorId) ?? snackBoxVendors[0] ?? null;

  const handleRequestVendorSwitch = (nextVendor: Vendor) => {
    if (!activeSnackVendor || nextVendor.id === activeSnackVendor.id) return;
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

  const activeLeadMode = activeSnackVendor
    ? isVendorLeadModeActive(activeSnackVendor, siteSettings)
    : false;
  const allowDirectOrder =
    !activeLeadMode || siteSettings.allowDirectOrderingOnLeadMode !== false;

  const handleAddComposedBox = (payload: ComposedSnackBoxPayload) => {
    if (!activeSnackVendor) return;
    setCheckoutTarget({
      vendor: activeSnackVendor,
      items: [
        {
          key: `snack-box-${payload.boxSize}-${Date.now()}`,
          product: payload.referenceProduct,
          displayName: payload.displayName,
          unitPriceUsd: payload.perBoxUsd,
          qty: payload.boxCount,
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
              href="#snack-box-studio"
              className="whitespace-nowrap transition-colors hover:text-foreground"
            >
              Compose Snack Box
            </a>
            <a
              href="#all-snacks"
              className="whitespace-nowrap transition-colors hover:text-foreground"
            >
              All Snack Items ({allSnackEntries.length})
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenListBusiness}
            className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background whitespace-nowrap transition-opacity hover:opacity-90"
          >
            List Snack Boxes
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Editorial Intro */}
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-muted-foreground">
            Custom Snack Boxes · Office Meetings &amp; Party Platters · Hyderabad
          </p>
          <h1
            className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-5xl"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Custom snack boxes, packed your way.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Choose a local kitchen below, pick 4, 6, or 8 compartments, and watch each snack drop
            into your custom gift box live.
          </p>
        </div>

        {/* Interactive 3D Snack Box Studio */}
        <section id="snack-box-studio" className="mt-8 sm:mt-10">
          {activeSnackVendor ? (
            <div className="space-y-4">
              <div className="space-y-2 border-b border-border pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    className="flex flex-wrap items-center gap-2"
                    role="tablist"
                    aria-label="Select a snack box vendor"
                  >
                    {snackBoxVendors.map((v) => {
                      const selected = v.id === activeSnackVendor.id;
                      const itemCount = getVendorSnackBoxItems(v).length;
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
                              ? 'border-[#583D2B] bg-[#583D2B] font-semibold text-[#FFF8EF] dark:border-[#EFE0CC] dark:bg-[#EFE0CC] dark:text-[#23170F]'
                              : 'border-border bg-card font-medium text-foreground hover:border-foreground/40'
                          }`}
                        >
                          <span>{v.name}</span>
                          <span
                            className={`ml-1.5 ${selected ? 'opacity-80' : 'text-muted-foreground'}`}
                          >
                            · {areaLabel} ({itemCount})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectVendor(activeSnackVendor)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground underline-offset-4 hover:text-brand hover:underline"
                  >
                    <Store className="size-3.5" aria-hidden="true" />
                    Open {activeSnackVendor.name} Storefront
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  One store per box · Every item in a snack box comes fresh from a single vendor ({activeSnackVendor.name}).
                </p>
              </div>

              <SnackBoxBuilder
                key={activeSnackVendor.id}
                vendor={activeSnackVendor}
                currency={currency}
                shareUrl={`findmybites.com/v/${activeSnackVendor.slug}`}
                leadModeActive={activeLeadMode}
                allowDirectOrder={allowDirectOrder}
                onAddCustomSnackBoxToBasket={handleAddComposedBox}
                onGetQuote={onGetQuote}
                onTrackWhatsAppClick={onTrackWhatsAppClick}
                onSlotCountChange={setActiveBoxSlotCount}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center sm:p-12">
              <Package className="mx-auto size-10 text-muted-foreground/60" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold text-foreground">
                Snack Box Studio activates automatically for snack box kitchens
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                When a vendor lists under Snack Boxes &amp; Party Platters or adds snack box items,
                their branded interactive 3D Snack Box builder goes live here automatically.
              </p>
              <button
                type="button"
                onClick={onOpenListBusiness}
                className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
              >
                List Your Snack Box Kitchen Free
              </button>
            </div>
          )}
        </section>

        {/* All Snack Box Items Grid */}
        {allSnackEntries.length > 0 && (
          <section id="all-snacks" className="mt-14 border-t border-border pt-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Mix &amp; match menu</p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  All Snack Box Items Available Today
                </h2>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {allSnackEntries.length} {allSnackEntries.length === 1 ? 'item' : 'items'} ·{' '}
                {snackBoxVendors.length}{' '}
                {snackBoxVendors.length === 1 ? 'vendor' : 'vendors'}
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {allSnackEntries.map(({ vendor, product }) => {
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
                          <Package className="size-10 opacity-50" aria-hidden="true" />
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
      {pendingVendorSwitch && activeSnackVendor && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snack-single-store-title"
          onClick={() => setPendingVendorSwitch(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#8A5A35] dark:text-[#D8AE82]">
                  One store per snack box
                </p>
                <h3
                  id="snack-single-store-title"
                  className="mt-1 text-lg font-extrabold tracking-tight text-foreground"
                >
                  Switch from {activeSnackVendor.name} to {pendingVendorSwitch.name}?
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
                {activeBoxSlotCount} {activeBoxSlotCount === 1 ? 'item' : 'items'}
              </span>{' '}
              from <span className="font-semibold text-foreground">{activeSnackVendor.name}</span>.
              Each snack box can only include items from one store — you can&apos;t mix snacks from
              different vendors in the same box.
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
                Keep {activeSnackVendor.name} box
              </button>
              <button
                type="button"
                onClick={confirmVendorSwitch}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-[#583D2B] px-4 text-xs font-bold text-[#FFF8EF] transition-colors hover:bg-[#442E20] dark:bg-[#EFE0CC] dark:text-[#23170F]"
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
