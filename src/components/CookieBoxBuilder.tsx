import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cookie,
  Gift,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Shuffle,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  Vendor,
  VendorProduct,
  buildWhatsAppUrl,
  formatMoney,
} from '../data/vendors';
import {
  COOKIE_BOX_SIZES,
  CookieBoxSize,
  CookieBoxSlotItem,
  formatCookieBoxDisplayName,
  getVendorCookieFlavors,
  isPerPieceCookieProduct,
  resolveCookieBoxPricing,
  summarizeCookieBoxMix,
} from '../utils/cookieBox';
import {
  getEffectiveVendorTagline,
  isProductPriceUnconfirmed,
} from '../utils/vendorCatalogRules';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import { FoodTypeIcon } from './FoodTypeBadge';
import {
  EditorialBoxReceipt,
  GiftRibbonOverlay,
} from './TactileStorefrontElements';

export interface ComposedCookieBoxPayload {
  boxSize: CookieBoxSize;
  slots: CookieBoxSlotItem[];
  displayName: string;
  totalUsd: number;
  referenceProduct: VendorProduct;
}

interface CookieBoxBuilderProps {
  vendor: Vendor;
  currency: CurrencyCode;
  shareUrl?: string;
  leadModeActive?: boolean;
  allowDirectOrder?: boolean;
  onAddCustomBoxToBasket?: (payload: ComposedCookieBoxPayload) => void;
  onGetQuote?: (vendor: Vendor, prefillItem?: string, productId?: string) => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
  onSlotCountChange?: (count: number) => void;
}

function CookieMedallionImage({
  src,
  alt,
  className,
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`grid place-items-center bg-gradient-to-br from-[#C89367] via-[#9C653D] to-[#6B3F22] text-[#FFF6EB] ${className || ''}`}
      >
        <Cookie className="size-7 opacity-85" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function CookieBoxBuilder({
  vendor,
  currency,
  shareUrl,
  leadModeActive = false,
  allowDirectOrder = true,
  onAddCustomBoxToBasket,
  onGetQuote,
  onTrackWhatsAppClick,
  onSlotCountChange,
}: CookieBoxBuilderProps) {
  const allFlavors = useMemo(() => getVendorCookieFlavors(vendor), [vendor]);
  const allowedFlavorIds = useMemo(() => new Set(allFlavors.map((p) => p.id)), [allFlavors]);
  const [boxSize, setBoxSize] = useState<CookieBoxSize>(6);
  const [slots, setSlots] = useState<CookieBoxSlotItem[]>([]);
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'eggless'>('all');
  const [makeItGift, setMakeItGift] = useState(false);
  const [giftNote, setGiftNote] = useState('');
  const [justAdded, setJustAdded] = useState(false);
  const slotSeqRef = useRef(0);

  // Reset slots cleanly if vendor changes (guarantees one store per box)
  useEffect(() => {
    setSlots([]);
    setDietFilter('all');
    setMakeItGift(false);
    setGiftNote('');
    setJustAdded(false);
  }, [vendor.id]);

  useEffect(() => {
    onSlotCountChange?.(slots.length);
  }, [slots.length, onSlotCountChange]);

  // Trim extra slots gracefully when shrinking box size (e.g. 12 -> 6 -> 4)
  const handleSelectBoxSize = (nextSize: CookieBoxSize) => {
    setBoxSize(nextSize);
    setSlots((prev) => (prev.length > nextSize ? prev.slice(0, nextSize) : prev));
    setJustAdded(false);
  };

  const hasVegFilter = useMemo(
    () =>
      allFlavors.some((p) => p.foodType === 'veg') &&
      allFlavors.some((p) => p.foodType === 'non-veg'),
    [allFlavors]
  );

  const hasEgglessFilter = useMemo(
    () =>
      allFlavors.some((p) =>
        (p.dietaryTags || []).some((t) => /eggless/i.test(t))
      ) &&
      allFlavors.some(
        (p) => !(p.dietaryTags || []).some((t) => /eggless/i.test(t))
      ),
    [allFlavors]
  );

  const visibleFlavors = useMemo(() => {
    if (dietFilter === 'veg') {
      return allFlavors.filter((p) => p.foodType === 'veg');
    }
    if (dietFilter === 'eggless') {
      return allFlavors.filter((p) =>
        (p.dietaryTags || []).some((t) => /eggless/i.test(t))
      );
    }
    return allFlavors;
  }, [allFlavors, dietFilter]);

  const countByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of slots) {
      map.set(s.product.id, (map.get(s.product.id) ?? 0) + 1);
    }
    return map;
  }, [slots]);

  const remainingSlots = Math.max(0, boxSize - slots.length);
  const isBoxFull = slots.length === boxSize;

  const pricing = useMemo(
    () => resolveCookieBoxPricing(vendor, slots, boxSize, currency),
    [vendor, slots, boxSize, currency]
  );

  const mixSummary = useMemo(() => summarizeCookieBoxMix(slots), [slots]);

  const addCookieFlavor = (product: VendorProduct) => {
    if (!allowedFlavorIds.has(product.id)) return;
    setSlots((prev) => {
      if (prev.length >= boxSize) return prev;
      slotSeqRef.current += 1;
      return [...prev, { slotId: `slot-${slotSeqRef.current}-${product.id}`, product }];
    });
    setJustAdded(false);
  };

  const removeLastOfFlavor = (productId: string) => {
    setSlots((prev) => {
      const idx = [...prev].reverse().findIndex((s) => s.product.id === productId);
      if (idx === -1) return prev;
      const realIndex = prev.length - 1 - idx;
      return [...prev.slice(0, realIndex), ...prev.slice(realIndex + 1)];
    });
    setJustAdded(false);
  };

  const removeSlotByIndex = (slotIndex: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== slotIndex));
    setJustAdded(false);
  };

  const handleSurpriseMix = () => {
    const pool = visibleFlavors.length > 0 ? visibleFlavors : allFlavors;
    if (pool.length === 0) return;
    setSlots((prev) => {
      const next = [...prev];
      let cursor = prev.length;
      while (next.length < boxSize) {
        const pick = pool[cursor % pool.length];
        slotSeqRef.current += 1;
        next.push({ slotId: `slot-${slotSeqRef.current}-${pick.id}`, product: pick });
        cursor += 1;
      }
      return next;
    });
    setJustAdded(false);
  };

  const handleClearBox = () => {
    setSlots([]);
    setJustAdded(false);
  };

  const hideDirectWhatsApp = leadModeActive || !vendor.whatsappNumber?.trim();

  const buildOrderMessage = () => {
    const breakdownLines = mixSummary
      .map((item) => `• ${item.qty}× ${item.product.name}`)
      .join('\n');
    const priceLine =
      pricing.totalUsd !== null
        ? `\nListed Total: ${formatMoney(pricing.totalUsd, currency)}`
        : '\nPlease confirm the exact total for this custom cookie box.';
    const giftLine = makeItGift
      ? giftNote.trim()
        ? `\nGift Ribbon: Yes · Note: "${giftNote.trim()}"`
        : '\nGift Ribbon: Yes (please include satin gift ribbon)'
      : '';
    return [
      `Hi ${vendor.name}! I just composed a Custom Cookie Box (${boxSize} cookies) on FindMyBites:`,
      '',
      breakdownLines,
      giftLine,
      priceLine,
      shareUrl ? `\nStorefront: https://${shareUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handlePrimaryAction = () => {
    if (!isBoxFull || slots.length === 0) return;
    const baseDisplayName = formatCookieBoxDisplayName(boxSize, slots);
    const giftSuffix = makeItGift
      ? giftNote.trim()
        ? ` [Gift Ribbon · Note: "${giftNote.trim()}"]`
        : ' [Gift Ribbon]'
      : '';
    const displayName = `${baseDisplayName}${giftSuffix}`;
    const refProd = pricing.referenceProduct || slots[0].product;

    // 1. Direct basket checkout when exact confirmed price exists & basket callback is available
    if (pricing.totalUsd !== null && pricing.totalUsd > 0 && allowDirectOrder && onAddCustomBoxToBasket) {
      onAddCustomBoxToBasket({
        boxSize,
        slots,
        displayName,
        totalUsd: pricing.totalUsd,
        referenceProduct: refProd,
      });
      setJustAdded(true);
      return;
    }

    // 2. Direct WhatsApp order when WhatsApp is active
    if (!hideDirectWhatsApp && vendor.whatsappNumber?.trim()) {
      onTrackWhatsAppClick?.(vendor.id);
      const waUrl = buildWhatsAppUrl(vendor, buildOrderMessage());
      const a = document.createElement('a');
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }

    // 3. Lead/Quote modal fallback
    onGetQuote?.(vendor, displayName, refProd.id);
  };

  const lidSubtitle = useMemo(() => {
    const cleanTagline = getEffectiveVendorTagline(vendor);
    if (cleanTagline && cleanTagline.length <= 68) {
      return cleanTagline;
    }
    const area = normalizeLocationDisplay(vendor.area || '');
    const city = normalizeLocationDisplay(vendor.city || 'Hyderabad') || 'Hyderabad';
    return area && area.toLowerCase() !== city.toLowerCase()
      ? `Handcrafted fresh in ${area}, ${city}`
      : `Handcrafted fresh in ${city}`;
  }, [vendor]);

  if (allFlavors.length === 0) {
    return null;
  }

  const slotGridCols =
    boxSize === 4
      ? 'grid-cols-2 max-w-[280px] sm:max-w-[320px] gap-4 sm:gap-5'
      : boxSize === 12
        ? 'grid-cols-4 gap-2 sm:gap-2.5'
        : 'grid-cols-3 gap-3 sm:gap-4';

  const canDirectCheckout =
    pricing.totalUsd !== null && pricing.totalUsd > 0 && allowDirectOrder && Boolean(onAddCustomBoxToBasket);

  const primaryCtaLabel = !isBoxFull
    ? `Add ${remainingSlots} more ${remainingSlots === 1 ? 'cookie' : 'cookies'}`
    : justAdded
      ? 'Added to Basket'
      : canDirectCheckout && pricing.totalUsd !== null
        ? `Add Box to Basket · ${formatMoney(pricing.totalUsd, currency)}`
        : !hideDirectWhatsApp
          ? pricing.totalUsd !== null
            ? `Order Box on WhatsApp · ${formatMoney(pricing.totalUsd, currency)}`
            : `Order Box of ${boxSize} on WhatsApp`
          : pricing.totalUsd !== null
            ? `Request Box · ${formatMoney(pricing.totalUsd, currency)}`
            : `Request Box of ${boxSize} Quote`;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E7DCD0] bg-[#FAF6F1] p-5 text-[#2C1D16] shadow-xs sm:p-8 lg:p-10 dark:border-[#2E2520] dark:bg-[#161210] dark:text-[#F6EFE9]">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {/* RIGHT COLUMN ON DESKTOP, TOP PREVIEW ON MOBILE: 3D Open Luxury Hinged Cookie Box */}
        <div className="order-1 lg:order-2 lg:col-span-6 lg:sticky lg:top-24">
          <div className="mx-auto max-w-[540px]">
            {/* 3D Perspective Stage */}
            <div className="relative pt-2 pb-4" style={{ perspective: '1200px' }}>
              {/* Open Hinged Back Lid */}
              <div
                className="relative mx-auto w-[92%] origin-bottom rounded-t-2xl border-[5px] border-b-0 border-[#4A2C23] bg-gradient-to-b from-[#F5E4D6] via-[#EFE0D2] to-[#E5CEBA] px-5 pt-7 pb-8 text-center shadow-[0_-4px_20px_rgba(44,24,16,0.12)] sm:px-8 sm:pt-9 sm:pb-10 dark:border-[#3A211A]"
                style={{
                  transform: 'rotateX(11deg)',
                  transformStyle: 'preserve-3d',
                }}
              >
                {/* Inner soft linen bevel */}
                <div
                  className="pointer-events-none absolute inset-2 rounded-t-xl border border-[#D4B8A3]/55"
                  aria-hidden="true"
                />
                <p
                  className="relative truncate text-2xl font-semibold tracking-tight text-[#5E372B] sm:text-3xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {vendor.name}
                </p>
                <p
                  className="relative mx-auto mt-1.5 max-w-[34ch] truncate text-xs italic text-[#7D5346] sm:text-[13px]"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {lidSubtitle}
                </p>
                {/* Subtle bottom crease shadow at lid hinge */}
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#3B2018]/30 to-transparent"
                  aria-hidden="true"
                />
              </div>

                {/* Molded 3D Chocolate-Cocoa Box Base */}
                <div
                  className="relative -mt-1.5 rounded-2xl border-[5px] border-[#4A2C23] bg-gradient-to-b from-[#6B463A] via-[#59392F] to-[#452A21] p-4 shadow-[0_22px_38px_-14px_rgba(32,16,10,0.48),inset_0_2px_0_rgba(255,228,205,0.16)] sm:p-6 dark:border-[#3A211A] dark:shadow-[0_24px_42px_-12px_rgba(0,0,0,0.75)]"
                  style={{
                    transform: 'rotateX(-5deg)',
                  }}
                >
                  <GiftRibbonOverlay
                    visible={makeItGift}
                    tone="matcha"
                    giftNote={giftNote}
                  />
                  {/* Recessed Molded Insert Wells */}
                  <div className={`mx-auto grid ${slotGridCols}`}>
                    {Array.from({ length: boxSize }).map((_, idx) => {
                      const filled = slots[idx];
                      return (
                        <div key={idx} className="relative aspect-square">
                          {filled ? (
                            <button
                              type="button"
                              onClick={() => removeSlotByIndex(idx)}
                              title={`${filled.product.name} — click to remove`}
                              aria-label={`Remove ${filled.product.name} from slot ${idx + 1}`}
                              className="group relative block h-full w-full cursor-pointer rounded-full p-[5%] transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                              style={{
                                background:
                                  'radial-gradient(circle at 60% 65%, #7B5245 0%, #52342B 58%, #341E17 100%)',
                                boxShadow:
                                  'inset 0 8px 16px rgba(18, 7, 3, 0.72), inset 0 -2px 5px rgba(255, 224, 200, 0.14)',
                              }}
                            >
                              <div
                                key={filled.slotId}
                                className="animate-cookie-drop relative h-full w-full overflow-hidden rounded-full shadow-[0_8px_14px_rgba(18,8,4,0.62)] ring-1 ring-black/25 transition-transform duration-150 group-hover:scale-95"
                              >
                                <CookieMedallionImage
                                  src={filled.product.image}
                                  alt={filled.product.name}
                                  className="h-full w-full object-cover"
                                />
                                {/* Subtle remove affordance on hover */}
                                <span className="pointer-events-none absolute inset-0 grid place-items-center bg-[#24130D]/55 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                                  <span className="grid size-7 place-items-center rounded-full bg-white/95 text-[#2C1D16] shadow-sm">
                                    <X className="size-3.5" aria-hidden="true" />
                                  </span>
                                </span>
                              </div>
                            </button>
                          ) : (
                            <div
                              aria-label={`Empty cookie slot ${idx + 1}`}
                              className="grid h-full w-full place-items-center rounded-full"
                              style={{
                                background:
                                  'radial-gradient(circle at 62% 66%, #83594C 0%, #5C3C32 54%, #361F18 100%)',
                                boxShadow:
                                  'inset 0 10px 18px rgba(18, 7, 3, 0.74), inset 0 -2px 6px rgba(255, 224, 200, 0.14), 0 1px 0 rgba(255, 232, 212, 0.12)',
                              }}
                            >
                              <span className="text-[11px] font-medium text-[#EBD6C6]/25 select-none tabular-nums">
                                {idx + 1}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3D Front Box Thickness Lip */}
                <div
                  className="mx-auto -mt-2 h-4 w-[97%] rounded-b-xl bg-gradient-to-b from-[#3E241C] to-[#2B1711] shadow-[0_14px_24px_rgba(32,16,10,0.34)]"
                  aria-hidden="true"
                />
              </div>

              {/* Tactile "Make it a gift" Ribbon Switch */}
              <div className="mt-2 rounded-xl border border-[#E7DCD0] bg-white/80 px-4 py-3 dark:border-[#2E2520] dark:bg-[#1E1916]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Gift
                      className={`size-4 shrink-0 transition-colors ${
                        makeItGift
                          ? 'text-[#6D8B32] dark:text-[#C5DF82]'
                          : 'text-[#8D7367] dark:text-[#A49186]'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[#2C1D16] dark:text-[#FBF7F4]">
                        Make it a gift
                      </p>
                      <p className="text-[11px] text-[#7B6256] dark:text-[#A9968B]">
                        Wrap with a satin ribbon &amp; optional message card
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={makeItGift}
                    aria-label="Make it a gift with ribbon wrap"
                    onClick={() => {
                      setMakeItGift((prev) => !prev);
                      setJustAdded(false);
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      makeItGift
                        ? 'border-[#739236] bg-[#95B652]'
                        : 'border-[#D4C3B4] bg-[#E8DDD1] dark:border-[#3F332C] dark:bg-[#2B231E]'
                    }`}
                  >
                    <span
                      className={`inline-block size-4 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                        makeItGift ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {makeItGift && (
                  <div className="mt-2.5 border-t border-[#EFE5DA] pt-2.5 dark:border-[#2E2520]">
                    <input
                      type="text"
                      value={giftNote}
                      onChange={(e) => {
                        setGiftNote(e.target.value.slice(0, 80));
                        setJustAdded(false);
                      }}
                      placeholder="Optional gift card note (e.g., Happy Birthday Maya!)"
                      className="w-full rounded-lg border border-[#DECBB8] bg-[#FAF6F1] px-3 py-2 text-xs text-[#2C1D16] placeholder:text-[#967E71] focus:border-[#5E372B] focus:outline-none dark:border-[#3A2F29] dark:bg-[#161210] dark:text-[#F6EFE9] dark:placeholder:text-[#847369]"
                    />
                  </div>
                )}
              </div>

              {/* Clean Live Paper Receipt Below Box */}
              <EditorialBoxReceipt
                vendorName={vendor.name}
                boxTitle={`Box of ${boxSize} Cookies`}
                lines={mixSummary.map((item) => ({
                  id: item.product.id,
                  label: item.product.name,
                  qty: item.qty,
                  priceText:
                    isPerPieceCookieProduct(item.product) &&
                    !isProductPriceUnconfirmed(item.product)
                      ? formatMoney(item.product.priceUsd * item.qty, currency)
                      : undefined,
                }))}
                giftWrapped={makeItGift}
                giftNote={giftNote}
                totalLabel={
                  isBoxFull
                    ? 'Box total'
                    : `Progress (${slots.length}/${boxSize})`
                }
                totalValue={
                  pricing.totalUsd !== null
                    ? formatMoney(pricing.totalUsd, currency)
                    : slots.length === 0
                      ? '—'
                      : 'Custom quote'
                }
                subNote={
                  isBoxFull
                    ? 'Box complete — ready to order'
                    : `${remainingSlots} more ${remainingSlots === 1 ? 'cookie' : 'cookies'} to fill your box`
                }
              />
            </div>
        </div>

        {/* LEFT COLUMN ON DESKTOP: Editorial Title, Size Selector, Cookie Flavor Grid & Action Bar */}
        <div className="order-2 lg:order-1 lg:col-span-6">
          {/* Editorial Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p
                className="text-sm italic text-[#8D5A47] dark:text-[#D5A38C]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Custom cookie boxes
              </p>
              <h2
                className="mt-0.5 text-2xl font-bold tracking-tight text-[#2C1D16] sm:text-3xl dark:text-[#FBF7F4]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Compose your box.
              </h2>
              <p className="mt-1 text-xs text-[#745C51] sm:text-sm dark:text-[#AE9B90]">
                One store per box · Choose flavors from {vendor.name} to fill your custom gift box.
              </p>
            </div>

            {/* Box Size Segmented Control (4 / 6 / 12) */}
            <div
              className="inline-flex items-center gap-1 rounded-lg bg-[#EFE6DC] p-1 dark:bg-[#241D19]"
              role="group"
              aria-label="Choose cookie box size"
            >
              {COOKIE_BOX_SIZES.map((size) => {
                const active = boxSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => handleSelectBoxSize(size)}
                    className={`min-h-[36px] cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#4A2C23] text-[#FFF8F2] shadow-xs dark:bg-[#EFE0D2] dark:text-[#231510]'
                        : 'text-[#6A5145] hover:text-[#2C1D16] dark:text-[#B4A196] dark:hover:text-[#FBF7F4]'
                    }`}
                  >
                    Box of {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Clean Dietary Filter Bar (only when store has mixed Veg/Non-Veg or Eggless cookies) */}
          {(hasVegFilter || hasEgglessFilter) && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDietFilter('all')}
                className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  dietFilter === 'all'
                    ? 'bg-[#2C1D16] text-[#FAF6F1] dark:bg-[#F5E4D6] dark:text-[#231510]'
                    : 'bg-[#EFE6DC]/70 text-[#6A5145] hover:text-[#2C1D16] dark:bg-[#241D19] dark:text-[#B4A196]'
                }`}
              >
                All flavors ({allFlavors.length})
              </button>
              {hasVegFilter && (
                <button
                  type="button"
                  onClick={() => setDietFilter('veg')}
                  className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    dietFilter === 'veg'
                      ? 'bg-[#2C1D16] text-[#FAF6F1] dark:bg-[#F5E4D6] dark:text-[#231510]'
                      : 'bg-[#EFE6DC]/70 text-[#6A5145] hover:text-[#2C1D16] dark:bg-[#241D19] dark:text-[#B4A196]'
                  }`}
                >
                  Veg only
                </button>
              )}
              {hasEgglessFilter && (
                <button
                  type="button"
                  onClick={() => setDietFilter('eggless')}
                  className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    dietFilter === 'eggless'
                      ? 'bg-[#2C1D16] text-[#FAF6F1] dark:bg-[#F5E4D6] dark:text-[#231510]'
                      : 'bg-[#EFE6DC]/70 text-[#6A5145] hover:text-[#2C1D16] dark:bg-[#241D19] dark:text-[#B4A196]'
                  }`}
                >
                  Eggless
                </button>
              )}
            </div>
          )}

          {/* 3-Column Circular Cookie Flavor Grid (matching video layout) */}
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
            {visibleFlavors.map((cookie) => {
              const qty = countByProductId.get(cookie.id) ?? 0;
              const isPerPiece = isPerPieceCookieProduct(cookie);
              const shortDesc =
                cookie.description &&
                cookie.description.trim().toLowerCase() !== cookie.name.trim().toLowerCase()
                  ? cookie.description.trim()
                  : cookie.serves
                    ? cookie.serves
                    : '';
              return (
                <div
                  key={cookie.id}
                  className="group flex flex-col items-center text-center"
                >
                  {/* Circular Overhead Cookie Medallion */}
                  <button
                    type="button"
                    disabled={isBoxFull}
                    onClick={() => addCookieFlavor(cookie)}
                    aria-label={`Add ${cookie.name} to cookie box`}
                    className={`relative aspect-square w-24 cursor-pointer rounded-full transition-transform duration-150 sm:w-28 ${
                      isBoxFull
                        ? 'cursor-not-allowed opacity-80'
                        : 'hover:-translate-y-1 active:scale-95'
                    }`}
                  >
                    <div
                      className={`h-full w-full overflow-hidden rounded-full shadow-[0_12px_20px_-8px_rgba(44,24,16,0.34)] ring-2 transition-all duration-150 ${
                        qty > 0
                          ? 'ring-[#5A362B] dark:ring-[#E7C6AE]'
                          : 'ring-white/80 dark:ring-[#2F2621]'
                      }`}
                    >
                      <CookieMedallionImage
                        src={cookie.image}
                        alt={cookie.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    {qty > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 grid size-6 place-items-center rounded-full bg-[#4A2C23] text-[11px] font-bold text-[#FFF8F2] shadow-sm tabular-nums dark:bg-[#F2DFD0] dark:text-[#231510]">
                        {qty}
                      </span>
                    )}
                  </button>

                  {/* Cookie Title & Clean Unboxed Metadata */}
                  <div className="mt-3 flex flex-1 flex-col items-center">
                    <div className="flex items-center justify-center gap-1">
                      {cookie.foodType && <FoodTypeIcon foodType={cookie.foodType} size="xs" />}
                      <h3 className="text-xs font-semibold leading-snug text-[#2C1D16] sm:text-[13px] dark:text-[#FBF7F4]">
                        {cookie.name}
                      </h3>
                    </div>

                    {shortDesc && (
                      <p className="mt-0.5 line-clamp-2 max-w-[18ch] text-[11px] leading-snug text-[#7B6256] dark:text-[#A9968B]">
                        {shortDesc}
                      </p>
                    )}

                    <p className="mt-1.5 text-xs font-semibold text-[#4A2C23] tabular-nums dark:text-[#E8CBB6]">
                      {isProductPriceUnconfirmed(cookie) ? (
                        <span className="font-medium text-[#8D7367] dark:text-[#9D8A80]">
                          Ask for price
                        </span>
                      ) : (
                        <>
                          {formatMoney(cookie.priceUsd, currency)}
                          {!isPerPiece && cookie.serves ? (
                            <span className="font-normal text-[#8D7367] dark:text-[#9D8A80]">
                              {' '}
                              / {cookie.serves}
                            </span>
                          ) : null}
                        </>
                      )}
                    </p>
                  </div>

                  {/* Clean Circular - / count / + Stepper */}
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={qty === 0}
                      onClick={() => removeLastOfFlavor(cookie.id)}
                      aria-label={`Remove one ${cookie.name}`}
                      className="grid size-9 cursor-pointer place-items-center rounded-full border border-[#D8C8BA] bg-white text-[#4A2C23] transition-colors hover:border-[#4A2C23] disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#3A2F29] dark:bg-[#221B18] dark:text-[#F2DFD0] dark:hover:border-[#E8CBB6]"
                    >
                      <Minus className="size-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[1.25rem] text-center text-xs font-semibold tabular-nums text-[#2C1D16] dark:text-[#FBF7F4]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      disabled={isBoxFull}
                      onClick={() => addCookieFlavor(cookie)}
                      aria-label={`Add one ${cookie.name}`}
                      className="grid size-9 cursor-pointer place-items-center rounded-full border border-[#D8C8BA] bg-white text-[#4A2C23] transition-colors hover:border-[#4A2C23] hover:bg-[#4A2C23] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#3A2F29] dark:bg-[#221B18] dark:text-[#F2DFD0] dark:hover:border-[#F2DFD0] dark:hover:bg-[#F2DFD0] dark:hover:text-[#231510]"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Progress Dots + Action Bar (just like video footer bar) */}
          <div className="mt-7 space-y-3 border-t border-[#E7DCD0] pt-5 dark:border-[#2E2520]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Slot Progress Dots + Counter */}
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: boxSize }).map((_, idx) => {
                    const filled = idx < slots.length;
                    return (
                      <span
                        key={idx}
                        className={`block rounded-full transition-transform duration-150 ${
                          boxSize === 12 ? 'size-2' : 'size-2.5'
                        } ${
                          filled
                            ? 'scale-105 bg-[#4A2C23] dark:bg-[#E8CBB6]'
                            : 'bg-[#DCCEC2] dark:bg-[#382E29]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-semibold text-[#4A3329] tabular-nums dark:text-[#E5D7CE]">
                  {slots.length} / {boxSize} cookies
                </span>
              </div>

              {/* Quick Utilities: Surprise Mix & Clear */}
              <div className="flex items-center gap-3">
                {!isBoxFull && (
                  <button
                    type="button"
                    onClick={handleSurpriseMix}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#6F4334] underline-offset-4 hover:underline dark:text-[#E3BEA6]"
                  >
                    <Shuffle className="size-3.5" aria-hidden="true" />
                    Surprise mix
                  </button>
                )}
                {slots.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearBox}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-xs font-medium text-[#8B7165] hover:text-[#2C1D16] dark:text-[#9E8B81] dark:hover:text-[#FBF7F4]"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Pricing Transparency Note */}
            <p className="text-[11px] leading-relaxed text-[#7D6458] dark:text-[#A9968B]">
              {pricing.pricingNote}
            </p>

            {/* Primary CTA Button */}
            <button
              type="button"
              disabled={!isBoxFull}
              onClick={handlePrimaryAction}
              className={`inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                isBoxFull
                  ? justAdded
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'bg-[#4A2C23] text-[#FFF8F2] shadow-sm hover:bg-[#3A211A] dark:bg-[#EFE0D2] dark:text-[#231510] dark:hover:bg-[#E4CFC0]'
                  : 'cursor-not-allowed bg-[#E9DDD2] text-[#9A8276] dark:bg-[#261F1B] dark:text-[#6E5D55]'
              }`}
            >
              {justAdded ? (
                <Check className="size-4" aria-hidden="true" />
              ) : canDirectCheckout ? (
                <ShoppingBag className="size-4" aria-hidden="true" />
              ) : (
                <MessageCircle className="size-4" aria-hidden="true" />
              )}
              {primaryCtaLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
