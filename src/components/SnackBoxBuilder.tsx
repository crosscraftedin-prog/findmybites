import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Gift,
  MessageCircle,
  Minus,
  Package,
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
  SNACK_BOX_SIZES,
  SnackBoxSize,
  SnackBoxSlotItem,
  formatSnackBoxDisplayName,
  getVendorSnackBoxItems,
  getVendorSnackBoxMinQty,
  resolveSnackBoxPricing,
  summarizeSnackBoxMix,
} from '../utils/snackBox';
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

export interface ComposedSnackBoxPayload {
  boxSize: SnackBoxSize;
  slots: SnackBoxSlotItem[];
  displayName: string;
  perBoxUsd: number;
  boxCount: number;
  referenceProduct: VendorProduct;
}

interface SnackBoxBuilderProps {
  vendor: Vendor;
  currency: CurrencyCode;
  shareUrl?: string;
  leadModeActive?: boolean;
  allowDirectOrder?: boolean;
  onAddCustomSnackBoxToBasket?: (payload: ComposedSnackBoxPayload) => void;
  onGetQuote?: (vendor: Vendor, prefillItem?: string, productId?: string) => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
  onSlotCountChange?: (count: number) => void;
}

function SnackThumbImage({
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
        className={`grid place-items-center bg-gradient-to-br from-[#D8B48A] via-[#A97B50] to-[#6E492D] text-[#FFF8EF] ${className || ''}`}
      >
        <Package className="size-7 opacity-85" aria-hidden="true" />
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

export function SnackBoxBuilder({
  vendor,
  currency,
  shareUrl,
  leadModeActive = false,
  allowDirectOrder = true,
  onAddCustomSnackBoxToBasket,
  onGetQuote,
  onTrackWhatsAppClick,
  onSlotCountChange,
}: SnackBoxBuilderProps) {
  const allItems = useMemo(() => getVendorSnackBoxItems(vendor), [vendor]);
  const allowedItemIds = useMemo(() => new Set(allItems.map((p) => p.id)), [allItems]);
  const minBoxes = useMemo(() => getVendorSnackBoxMinQty(vendor), [vendor]);

  const [boxSize, setBoxSize] = useState<SnackBoxSize>(6);
  const [boxCount, setBoxCount] = useState<number>(minBoxes);
  const [slots, setSlots] = useState<SnackBoxSlotItem[]>([]);
  const [activeSection, setActiveSection] = useState<string>('all');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [makeItGift, setMakeItGift] = useState(false);
  const [giftNote, setGiftNote] = useState('');
  const [justAdded, setJustAdded] = useState(false);
  const slotSeqRef = useRef(0);

  // Reset slots cleanly if vendor changes (guarantees one store per box)
  useEffect(() => {
    setSlots([]);
    setBoxCount(minBoxes);
    setActiveSection('all');
    setDietFilter('all');
    setMakeItGift(false);
    setGiftNote('');
    setJustAdded(false);
  }, [vendor.id, minBoxes]);

  useEffect(() => {
    onSlotCountChange?.(slots.length);
  }, [slots.length, onSlotCountChange]);

  const handleSelectBoxSize = (nextSize: SnackBoxSize) => {
    setBoxSize(nextSize);
    setSlots((prev) => (prev.length > nextSize ? prev.slice(0, nextSize) : prev));
    setJustAdded(false);
  };

  const sectionTabs = useMemo(() => {
    const set = new Set<string>();
    for (const p of allItems) {
      const sec = (p.builderSection || p.menuSection || '').trim();
      if (sec) set.add(sec);
    }
    return Array.from(set);
  }, [allItems]);

  const hasMixedFoodTypes = useMemo(
    () =>
      allItems.some((p) => p.foodType === 'veg') &&
      allItems.some((p) => p.foodType === 'non-veg'),
    [allItems]
  );

  const visibleItems = useMemo(() => {
    return allItems.filter((p) => {
      if (dietFilter !== 'all' && p.foodType !== dietFilter) return false;
      if (activeSection !== 'all') {
        const sec = (p.builderSection || p.menuSection || '').trim();
        if (sec !== activeSection) return false;
      }
      return true;
    });
  }, [allItems, dietFilter, activeSection]);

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
    () => resolveSnackBoxPricing(vendor, slots, boxCount, currency),
    [vendor, slots, boxCount, currency]
  );

  const mixSummary = useMemo(() => summarizeSnackBoxMix(slots), [slots]);

  const quickBoxQuantities = useMemo(() => {
    const step = minBoxes >= 50 ? 25 : minBoxes >= 10 ? 10 : 5;
    const raw =
      minBoxes === 1
        ? [1, 5, 10, 25, 50]
        : [minBoxes, minBoxes + step, minBoxes + step * 2, 50, 100];
    return Array.from(new Set(raw.filter((n) => n >= minBoxes && n <= 5000)))
      .sort((a, b) => a - b)
      .slice(0, 5);
  }, [minBoxes]);

  const addSnackItem = (product: VendorProduct) => {
    if (!allowedItemIds.has(product.id)) return;
    setSlots((prev) => {
      if (prev.length >= boxSize) return prev;
      slotSeqRef.current += 1;
      return [...prev, { slotId: `snack-${slotSeqRef.current}-${product.id}`, product }];
    });
    setJustAdded(false);
  };

  const removeLastOfItem = (productId: string) => {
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
    const pool = visibleItems.length > 0 ? visibleItems : allItems;
    if (pool.length === 0) return;
    setSlots((prev) => {
      const next = [...prev];
      let cursor = prev.length;
      while (next.length < boxSize) {
        const pick = pool[cursor % pool.length];
        slotSeqRef.current += 1;
        next.push({ slotId: `snack-${slotSeqRef.current}-${pick.id}`, product: pick });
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
      .map((item) => {
        const unconfirmed =
          isProductPriceUnconfirmed(item.product) || !(Number(item.product.priceUsd) > 0);
        return unconfirmed
          ? `• ${item.qty}× ${item.product.name}`
          : `• ${item.qty}× ${item.product.name} (${formatMoney(item.product.priceUsd * item.qty, currency)})`;
      })
      .join('\n');
    const giftLine = makeItGift
      ? giftNote.trim()
        ? `Gift Ribbon: Yes · Note: "${giftNote.trim()}"`
        : 'Gift Ribbon: Yes (satin gift ribbon & tag)'
      : '';
    return [
      `Hi ${vendor.name}! I composed a Custom Snack Box (${boxSize} items per box) on FindMyBites:`,
      '',
      `Quantity: ${pricing.boxCount} ${pricing.boxCount === 1 ? 'box' : 'boxes'}`,
      '',
      'Inside each box:',
      breakdownLines,
      pricing.hasExactTotal && pricing.packagingUsd > 0
        ? `• Box Packaging: ${formatMoney(pricing.packagingUsd, currency)} / box`
        : '',
      giftLine,
      '',
      pricing.hasExactTotal
        ? `Per Box: ${formatMoney(pricing.perBoxTotalUsd, currency)}`
        : 'Please confirm the exact per-box total for this custom snack box.',
      pricing.hasExactTotal
        ? `Estimated Total (${pricing.boxCount} ${pricing.boxCount === 1 ? 'box' : 'boxes'}): ${formatMoney(pricing.grandTotalUsd, currency)}`
        : '',
      shareUrl ? `\nStorefront: https://${shareUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handlePrimaryAction = () => {
    if (!isBoxFull || slots.length === 0) return;
    const baseDisplayName = formatSnackBoxDisplayName(boxSize, slots);
    const giftSuffix = makeItGift
      ? giftNote.trim()
        ? ` [Gift Ribbon · Note: "${giftNote.trim()}"]`
        : ' [Gift Ribbon]'
      : '';
    const displayName = `${baseDisplayName}${giftSuffix}`;
    const refProd = slots[0].product;

    if (pricing.hasExactTotal && allowDirectOrder && onAddCustomSnackBoxToBasket) {
      onAddCustomSnackBoxToBasket({
        boxSize,
        slots,
        displayName,
        perBoxUsd: pricing.perBoxTotalUsd,
        boxCount: pricing.boxCount,
        referenceProduct: refProd,
      });
      setJustAdded(true);
      return;
    }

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

    onGetQuote?.(
      vendor,
      pricing.hasExactTotal
        ? `${pricing.boxCount}× ${displayName} (${formatMoney(pricing.grandTotalUsd, currency)})`
        : `${pricing.boxCount}× ${displayName}`,
      refProd.id
    );
  };

  const lidSubtitle = useMemo(() => {
    const cleanTagline = getEffectiveVendorTagline(vendor);
    if (cleanTagline && cleanTagline.length <= 68) {
      return cleanTagline;
    }
    const area = normalizeLocationDisplay(vendor.area || '');
    const city = normalizeLocationDisplay(vendor.city || 'Hyderabad') || 'Hyderabad';
    return area && area.toLowerCase() !== city.toLowerCase()
      ? `Freshly packed in ${area}, ${city}`
      : `Freshly packed in ${city}`;
  }, [vendor]);

  if (allItems.length === 0) {
    return null;
  }

  const slotGridCols =
    boxSize === 4
      ? 'grid-cols-2 max-w-[300px] sm:max-w-[340px] gap-3 sm:gap-4'
      : boxSize === 8
        ? 'grid-cols-4 gap-2 sm:gap-2.5'
        : 'grid-cols-3 gap-2.5 sm:gap-3.5';

  const canDirectCheckout =
    pricing.hasExactTotal && allowDirectOrder && Boolean(onAddCustomSnackBoxToBasket);

  const boxLabel = pricing.boxCount === 1 ? '1 Box' : `${pricing.boxCount} Boxes`;
  const priceSuffix = pricing.hasExactTotal
    ? ` · ${formatMoney(pricing.grandTotalUsd, currency)}`
    : '';
  const primaryCtaLabel = !isBoxFull
    ? `Add ${remainingSlots} more ${remainingSlots === 1 ? 'item' : 'items'} to fill box`
    : justAdded
      ? 'Added to Basket'
      : canDirectCheckout
        ? `Add ${boxLabel} to Basket${priceSuffix}`
        : !hideDirectWhatsApp
          ? `Order ${boxLabel} on WhatsApp${priceSuffix}`
          : `Request Quote (${boxLabel})${priceSuffix}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E6DAC9] bg-[#FBF7F0] p-5 text-[#2B1F16] shadow-xs sm:p-8 lg:p-10 dark:border-[#30271F] dark:bg-[#171310] dark:text-[#F6EFE7]">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {/* RIGHT COLUMN ON DESKTOP, TOP PREVIEW ON MOBILE: 3D Open Hinged Kraft Bento Snack Box */}
        <div className="order-1 lg:order-2 lg:col-span-6 lg:sticky lg:top-24">
          <div className="mx-auto max-w-[540px]">
            {/* 3D Perspective Stage */}
            <div className="relative pt-2 pb-4" style={{ perspective: '1200px' }}>
              {/* Open Hinged Artisan Kraft Lid */}
              <div
                className="relative mx-auto w-[92%] origin-bottom rounded-t-2xl border-[5px] border-b-0 border-[#583D2B] bg-gradient-to-b from-[#F3E6D3] via-[#ECDBBF] to-[#E1CCA9] px-5 pt-7 pb-8 text-center shadow-[0_-4px_20px_rgba(44,28,14,0.12)] sm:px-8 sm:pt-9 sm:pb-10 dark:border-[#3E2A1D]"
                style={{
                  transform: 'rotateX(11deg)',
                  transformStyle: 'preserve-3d',
                }}
              >
                <div
                  className="pointer-events-none absolute inset-2 rounded-t-xl border border-[#C7AA84]/60"
                  aria-hidden="true"
                />
                <p
                  className="relative truncate text-2xl font-semibold tracking-tight text-[#4D3220] sm:text-3xl"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {vendor.name}
                </p>
                <p
                  className="relative mx-auto mt-1.5 max-w-[34ch] truncate text-xs italic text-[#73533C] sm:text-[13px]"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {lidSubtitle}
                </p>
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#3B2516]/28 to-transparent"
                  aria-hidden="true"
                />
              </div>

              {/* 3D Compartmentalized Craft Bento Box Base */}
              <div
                className="relative -mt-1.5 rounded-2xl border-[5px] border-[#583D2B] bg-gradient-to-b from-[#78573F] via-[#654733] to-[#4E3524] p-3.5 shadow-[0_22px_38px_-14px_rgba(34,20,10,0.46),inset_0_2px_0_rgba(255,235,205,0.18)] sm:p-5 dark:border-[#3E2A1D] dark:shadow-[0_24px_42px_-12px_rgba(0,0,0,0.75)]"
                style={{
                  transform: 'rotateX(-5deg)',
                }}
              >
                <GiftRibbonOverlay
                  visible={makeItGift}
                  tone="berry"
                  giftNote={giftNote}
                />
                {/* Molded Bento Compartments */}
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
                            aria-label={`Remove ${filled.product.name} from compartment ${idx + 1}`}
                            className="group relative block h-full w-full cursor-pointer rounded-xl p-[5%] transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                            style={{
                              background:
                                'linear-gradient(145deg, #3D281A 0%, #573B28 52%, #7D5B42 100%)',
                              boxShadow:
                                'inset 0 8px 16px rgba(20, 10, 4, 0.7), inset 0 -2px 5px rgba(255, 232, 200, 0.16)',
                            }}
                          >
                            <div
                              key={filled.slotId}
                              className="animate-cookie-drop relative h-full w-full overflow-hidden rounded-lg shadow-[0_8px_14px_rgba(20,10,4,0.58)] ring-1 ring-black/20 transition-transform duration-150 group-hover:scale-95"
                            >
                              <SnackThumbImage
                                src={filled.product.image}
                                alt={filled.product.name}
                                className="h-full w-full object-cover"
                              />
                              {/* Clean bottom legibility scrim on hover + remove affordance */}
                              <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#23150C]/62 p-1.5 text-center opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                                <span className="grid size-6 place-items-center rounded-full bg-white/95 text-[#2B1F16] shadow-sm">
                                  <X className="size-3.5" aria-hidden="true" />
                                </span>
                                <span className="mt-1 line-clamp-2 text-[10px] font-semibold leading-tight text-white">
                                  {filled.product.name}
                                </span>
                              </span>
                            </div>
                          </button>
                        ) : (
                          <div
                            aria-label={`Empty snack compartment ${idx + 1}`}
                            className="grid h-full w-full place-items-center rounded-xl"
                            style={{
                              background:
                                'linear-gradient(145deg, #3C271A 0%, #5D412D 55%, #846248 100%)',
                              boxShadow:
                                'inset 0 10px 18px rgba(20, 10, 4, 0.72), inset 0 -2px 6px rgba(255, 232, 200, 0.16), 0 1px 0 rgba(255, 235, 205, 0.12)',
                            }}
                          >
                            <span className="text-[11px] font-medium text-[#F0DEC7]/30 select-none tabular-nums">
                              {idx + 1}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3D Front Kraft Wall Thickness */}
              <div
                className="mx-auto -mt-2 h-4 w-[97%] rounded-b-xl bg-gradient-to-b from-[#452E1E] to-[#2F1E13] shadow-[0_14px_24px_rgba(32,18,8,0.34)]"
                aria-hidden="true"
              />
            </div>

            {/* Tactile "Make it a gift" Ribbon Switch */}
            <div className="mt-2 rounded-xl border border-[#E6DAC9] bg-white/80 px-4 py-3 dark:border-[#30271F] dark:bg-[#1E1915]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Gift
                    className={`size-4 shrink-0 transition-colors ${
                      makeItGift
                        ? 'text-[#9C2D49] dark:text-[#E88DA2]'
                        : 'text-[#89715E] dark:text-[#A59384]'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#2B1F16] dark:text-[#FBF7F2]">
                      Make it a gift
                    </p>
                    <p className="text-[11px] text-[#79614E] dark:text-[#A99889]">
                      Wrap with a festive satin ribbon &amp; optional tag
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={makeItGift}
                  aria-label="Make it a gift with festive ribbon wrap"
                  onClick={() => {
                    setMakeItGift((prev) => !prev);
                    setJustAdded(false);
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    makeItGift
                      ? 'border-[#8D2842] bg-[#B13B57]'
                      : 'border-[#D5C3AE] bg-[#E8DCCB] dark:border-[#3F342A] dark:bg-[#2B241E]'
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
                <div className="mt-2.5 border-t border-[#EFE4D5] pt-2.5 dark:border-[#30271F]">
                  <input
                    type="text"
                    value={giftNote}
                    onChange={(e) => {
                      setGiftNote(e.target.value.slice(0, 80));
                      setJustAdded(false);
                    }}
                    placeholder="Optional event or gift tag (e.g., Team Celebration!)"
                    className="w-full rounded-lg border border-[#DECBB3] bg-[#FBF7F0] px-3 py-2 text-xs text-[#2B1F16] placeholder:text-[#967E69] focus:border-[#583D2B] focus:outline-none dark:border-[#3D3127] dark:bg-[#171310] dark:text-[#F6EFE7] dark:placeholder:text-[#867668]"
                  />
                </div>
              )}
            </div>

            {/* Clean Live Paper Receipt Below Box */}
            <EditorialBoxReceipt
              vendorName={vendor.name}
              boxTitle={`${boxSize}-Compartment Snack Box · ${pricing.boxCount} ${
                pricing.boxCount === 1 ? 'box' : 'boxes'
              }`}
              lines={mixSummary.map((item) => {
                const unconfirmed =
                  isProductPriceUnconfirmed(item.product) ||
                  !(Number(item.product.priceUsd) > 0);
                return {
                  id: item.product.id,
                  label: item.product.name,
                  qty: item.qty,
                  priceText: unconfirmed
                    ? 'Ask'
                    : formatMoney(item.product.priceUsd * item.qty, currency),
                };
              })}
              giftWrapped={makeItGift}
              giftNote={giftNote}
              totalLabel={
                pricing.hasExactTotal
                  ? `${pricing.boxCount} ${pricing.boxCount === 1 ? 'box' : 'boxes'} total`
                  : `${pricing.boxCount} ${pricing.boxCount === 1 ? 'box' : 'boxes'} · quote`
              }
              totalValue={
                slots.length === 0
                  ? '—'
                  : pricing.hasExactTotal
                    ? formatMoney(pricing.grandTotalUsd, currency)
                    : 'Custom quote'
              }
              subNote={
                slots.length === 0
                  ? 'Tap any snack item to fill your compartments'
                  : pricing.hasExactTotal
                    ? `${formatMoney(pricing.perBoxTotalUsd, currency)} / box · ${
                        isBoxFull
                          ? 'ready to order'
                          : `${remainingSlots} more ${remainingSlots === 1 ? 'item' : 'items'} left`
                      }`
                    : isBoxFull
                      ? 'Exact total confirmed on quote'
                      : `${remainingSlots} more ${remainingSlots === 1 ? 'item' : 'items'} to fill box`
              }
            />
          </div>
        </div>

        {/* LEFT COLUMN ON DESKTOP: Editorial Header, Compartment Size, Section Filters, Snack Grid & Order Bar */}
        <div className="order-2 lg:order-1 lg:col-span-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p
                className="text-sm italic text-[#8A5A35] dark:text-[#D8AE82]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Custom snack boxes
              </p>
              <h2
                className="mt-0.5 text-2xl font-bold tracking-tight text-[#2B1F16] sm:text-3xl dark:text-[#FBF7F2]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Compose your snack box.
              </h2>
              <p className="mt-1 text-xs text-[#735D4B] sm:text-sm dark:text-[#AE9D8D]">
                One store per box · Pick your items from {vendor.name} for meetings, parties, or gifting.
              </p>
            </div>

            {/* Compartment Count Switcher (4 / 6 / 8) */}
            <div
              className="inline-flex items-center gap-1 rounded-lg bg-[#EFE5D6] p-1 dark:bg-[#251E18]"
              role="group"
              aria-label="Choose snack box compartment count"
            >
              {SNACK_BOX_SIZES.map((size) => {
                const active = boxSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => handleSelectBoxSize(size)}
                    className={`min-h-[36px] cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#583D2B] text-[#FFF8EF] shadow-xs dark:bg-[#EFE0CC] dark:text-[#23170F]'
                        : 'text-[#6A523F] hover:text-[#2B1F16] dark:text-[#B4A392] dark:hover:text-[#FBF7F2]'
                    }`}
                  >
                    {size} items
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Section & Diet Filter Tabs (only rendered when vendor has multiple sections or Veg/Non-Veg) */}
          {(sectionTabs.length > 1 || hasMixedFoodTypes) && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {sectionTabs.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveSection('all')}
                    className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      activeSection === 'all'
                        ? 'bg-[#2B1F16] text-[#FBF7F0] dark:bg-[#F3E6D3] dark:text-[#23170F]'
                        : 'bg-[#EFE5D6]/75 text-[#6A523F] hover:text-[#2B1F16] dark:bg-[#251E18] dark:text-[#B4A392]'
                    }`}
                  >
                    All ({allItems.length})
                  </button>
                  {sectionTabs.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setActiveSection(sec)}
                      className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        activeSection === sec
                          ? 'bg-[#2B1F16] text-[#FBF7F0] dark:bg-[#F3E6D3] dark:text-[#23170F]'
                          : 'bg-[#EFE5D6]/75 text-[#6A523F] hover:text-[#2B1F16] dark:bg-[#251E18] dark:text-[#B4A392]'
                      }`}
                    >
                      {sec}
                    </button>
                  ))}
                </>
              )}
              {hasMixedFoodTypes && (
                <div className="ml-auto inline-flex items-center gap-1">
                  {(['all', 'veg', 'non-veg'] as const).map((ft) => (
                    <button
                      key={ft}
                      type="button"
                      onClick={() => setDietFilter(ft)}
                      className={`min-h-[32px] cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        dietFilter === ft
                          ? 'bg-[#583D2B] text-[#FFF8EF] dark:bg-[#EFE0CC] dark:text-[#23170F]'
                          : 'bg-[#EFE5D6]/75 text-[#6A523F] hover:text-[#2B1F16] dark:bg-[#251E18] dark:text-[#B4A392]'
                      }`}
                    >
                      {ft === 'all' ? 'All diets' : ft === 'veg' ? 'Veg' : 'Non-Veg'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3-Column Snack Item Selector Grid */}
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
            {visibleItems.map((item) => {
              const qty = countByProductId.get(item.id) ?? 0;
              const shortDesc =
                item.description &&
                item.description.trim().toLowerCase() !== item.name.trim().toLowerCase()
                  ? item.description.trim()
                  : item.serves || '';

              return (
                <div key={item.id} className="group flex flex-col items-center text-center">
                  {/* Rounded Bento Tile Thumbnail */}
                  <button
                    type="button"
                    disabled={isBoxFull}
                    onClick={() => addSnackItem(item)}
                    aria-label={`Add ${item.name} to snack box`}
                    className={`relative aspect-square w-24 cursor-pointer rounded-2xl transition-transform duration-150 sm:w-28 ${
                      isBoxFull
                        ? 'cursor-not-allowed opacity-80'
                        : 'hover:-translate-y-1 active:scale-95'
                    }`}
                  >
                    <div
                      className={`h-full w-full overflow-hidden rounded-2xl shadow-[0_12px_20px_-8px_rgba(44,28,14,0.3)] ring-2 transition-all duration-150 ${
                        qty > 0
                          ? 'ring-[#583D2B] dark:ring-[#E8CCA9]'
                          : 'ring-white/85 dark:ring-[#322820]'
                      }`}
                    >
                      <SnackThumbImage
                        src={item.image}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    {qty > 0 && (
                      <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-[#583D2B] text-[11px] font-bold text-[#FFF8EF] shadow-sm tabular-nums dark:bg-[#F3E6D3] dark:text-[#23170F]">
                        {qty}
                      </span>
                    )}
                  </button>

                  {/* Title & Clean Unboxed Metadata */}
                  <div className="mt-3 flex flex-1 flex-col items-center">
                    <div className="flex items-center justify-center gap-1">
                      {item.foodType && <FoodTypeIcon foodType={item.foodType} size="xs" />}
                      <h3 className="text-xs font-semibold leading-snug text-[#2B1F16] sm:text-[13px] dark:text-[#FBF7F2]">
                        {item.name}
                      </h3>
                    </div>

                    {shortDesc && (
                      <p className="mt-0.5 line-clamp-2 max-w-[18ch] text-[11px] leading-snug text-[#79614E] dark:text-[#A99889]">
                        {shortDesc}
                      </p>
                    )}

                    <p className="mt-1.5 text-xs font-semibold text-[#583D2B] tabular-nums dark:text-[#E8CCA9]">
                      {isProductPriceUnconfirmed(item) || !(Number(item.priceUsd) > 0)
                        ? 'Ask for price'
                        : formatMoney(item.priceUsd, currency)}
                      {item.serves ? (
                        <span className="font-normal text-[#8D7562] dark:text-[#9D8D7E]">
                          {' '}
                          · {item.serves}
                        </span>
                      ) : null}
                    </p>
                  </div>

                  {/* Clean Tactile - / count / + Stepper */}
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={qty === 0}
                      onClick={() => removeLastOfItem(item.id)}
                      aria-label={`Remove one ${item.name}`}
                      className="grid size-9 cursor-pointer place-items-center rounded-full border border-[#D8C9B6] bg-white text-[#583D2B] transition-colors hover:border-[#583D2B] disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#3A2F26] dark:bg-[#221B16] dark:text-[#F3E6D3] dark:hover:border-[#E8CCA9]"
                    >
                      <Minus className="size-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[1.25rem] text-center text-xs font-semibold tabular-nums text-[#2B1F16] dark:text-[#FBF7F2]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      disabled={isBoxFull}
                      onClick={() => addSnackItem(item)}
                      aria-label={`Add one ${item.name}`}
                      className="grid size-9 cursor-pointer place-items-center rounded-full border border-[#D8C9B6] bg-white text-[#583D2B] transition-colors hover:border-[#583D2B] hover:bg-[#583D2B] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#3A2F26] dark:bg-[#221B16] dark:text-[#F3E6D3] dark:hover:border-[#F3E6D3] dark:hover:bg-[#F3E6D3] dark:hover:text-[#23170F]"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Box Quantity & Progress Action Bar */}
          <div className="mt-7 space-y-4 border-t border-[#E6DAC9] pt-5 dark:border-[#30271F]">
            {/* How Many Boxes Selector (respects vendor minQty, e.g. 10 for Bite Bloom) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#2B1F16] dark:text-[#FBF7F2]">
                  Number of boxes
                </p>
                <p className="text-[11px] text-[#79614E] dark:text-[#A99889]">
                  {minBoxes > 1 ? `Minimum ${minBoxes} boxes for ${vendor.name}` : 'Order any quantity'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {quickBoxQuantities.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setBoxCount(q);
                      setJustAdded(false);
                    }}
                    className={`min-h-[34px] cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      pricing.boxCount === q
                        ? 'bg-[#583D2B] text-[#FFF8EF] dark:bg-[#EFE0CC] dark:text-[#23170F]'
                        : 'bg-[#EFE5D6] text-[#6A523F] hover:text-[#2B1F16] dark:bg-[#251E18] dark:text-[#B4A392]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
                <input
                  type="number"
                  min={minBoxes}
                  max={5000}
                  value={boxCount}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) {
                      setBoxCount(Math.max(1, Math.min(5000, Math.round(n))));
                      setJustAdded(false);
                    }
                  }}
                  onBlur={() => setBoxCount((prev) => Math.max(minBoxes, prev || minBoxes))}
                  aria-label="Custom number of snack boxes"
                  className="min-h-[34px] w-16 rounded-md border border-[#D8C9B6] bg-white px-2 text-center text-xs font-semibold tabular-nums text-[#2B1F16] focus:border-[#583D2B] focus:outline-none dark:border-[#3A2F26] dark:bg-[#221B16] dark:text-[#FBF7F2]"
                />
              </div>
            </div>

            {/* Progress Dots + Surprise Mix / Clear */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: boxSize }).map((_, idx) => {
                    const filled = idx < slots.length;
                    return (
                      <span
                        key={idx}
                        className={`block size-2.5 rounded-sm transition-transform duration-150 ${
                          filled
                            ? 'scale-105 bg-[#583D2B] dark:bg-[#E8CCA9]'
                            : 'bg-[#DDD0BE] dark:bg-[#382F26]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-semibold text-[#473324] tabular-nums dark:text-[#E5D8C9]">
                  {slots.length} / {boxSize} items
                </span>
              </div>

              <div className="flex items-center gap-3">
                {!isBoxFull && (
                  <button
                    type="button"
                    onClick={handleSurpriseMix}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#7A4B2A] underline-offset-4 hover:underline dark:text-[#E2B88C]"
                  >
                    <Shuffle className="size-3.5" aria-hidden="true" />
                    Surprise mix
                  </button>
                )}
                {slots.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearBox}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-xs font-medium text-[#8B735F] hover:text-[#2B1F16] dark:text-[#9E8D7E] dark:hover:text-[#FBF7F2]"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-[#79614E] dark:text-[#A99889]">
              {pricing.pricingNote}
            </p>

            {/* Primary CTA */}
            <button
              type="button"
              disabled={!isBoxFull}
              onClick={handlePrimaryAction}
              className={`inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                isBoxFull
                  ? justAdded
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'bg-[#583D2B] text-[#FFF8EF] shadow-sm hover:bg-[#442E20] dark:bg-[#EFE0CC] dark:text-[#23170F] dark:hover:bg-[#E4CFB4]'
                  : 'cursor-not-allowed bg-[#EAE0D2] text-[#9A836F] dark:bg-[#261F19] dark:text-[#6E5E50]'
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
