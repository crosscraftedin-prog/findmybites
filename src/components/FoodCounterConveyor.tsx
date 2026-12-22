import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  MessageCircle,
  Minus,
  Pause,
  Play,
  Plus,
  Send,
  ShoppingBasket,
  Store,
  Trash2,
  UtensilsCrossed,
  X,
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
import bakeryCounterBackdrop from '../assets/images/bakery_counter_backdrop_1797952352281.jpg';

export interface ConveyorFoodEntry {
  key: string;
  vendor: Vendor;
  product: VendorProduct;
  effectivePriceUsd: number;
  hasVariantRange: boolean;
  isPerGuest: boolean;
}

interface BasketLine {
  entryKey: string;
  vendorId: string;
  productId: string;
  quantity: number;
}

interface FoodCounterConveyorProps {
  entries: ConveyorFoodEntry[];
  currency: CurrencyCode;
  siteSettings: SiteSettings;
  onOpenPreview: (entryKey: string) => void;
  onSelectVendor: (vendor: Vendor) => void;
  onGetQuote: (vendor: Vendor, itemSummary: string, productId: string) => void;
}

const BASKET_STORAGE_KEY = 'fmb_food_counter_basket_v1';

function TrayThumb({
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
        className={`flex flex-col items-center justify-center bg-stone-200/90 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300 ${className ?? ''}`}
      >
        <UtensilsCrossed className="size-6 opacity-70" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={240}
      height={240}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/**
 * Custom woven wire artisan bakery basket SVG — sits in the center of the counter
 * and visually fills with real thumbnails of items dropped in.
 */
function ArtisanWireBasketVisual({
  items,
  isDragOver,
  justDropped,
}: {
  items: Array<{ key: string; name: string; image?: string; quantity: number }>;
  isDragOver: boolean;
  justDropped: boolean;
}) {
  const visibleThumbs = items.slice(0, 5);
  const extraCount = Math.max(0, items.length - visibleThumbs.length);

  return (
    <div
      className={`relative mx-auto flex h-[118px] w-[206px] items-end justify-center transition-transform duration-200 ease-out ${
        isDragOver ? 'scale-[1.07]' : justDropped ? 'scale-[1.04]' : 'scale-100'
      }`}
    >
      {/* Dropped food thumbnails nestled inside the basket */}
      {visibleThumbs.length > 0 && (
        <div
          className="pointer-events-none absolute bottom-[34px] left-1/2 z-10 flex -translate-x-1/2 items-end justify-center -space-x-3"
          aria-hidden="true"
        >
          {visibleThumbs.map((item, idx) => (
            <div
              key={item.key}
              style={{
                transform: `translateY(${idx % 2 === 0 ? '0px' : '-4px'}) rotate(${(idx - (visibleThumbs.length - 1) / 2) * 5}deg)`,
              }}
              className="relative size-12 overflow-hidden rounded-full border-2 border-white bg-stone-100 shadow-md dark:border-neutral-900"
            >
              <TrayThumb src={item.image} alt={item.name} className="size-full object-cover" />
              {item.quantity > 1 && (
                <span className="absolute bottom-0 right-0 rounded-full bg-neutral-900/90 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                  ×{item.quantity}
                </span>
              )}
            </div>
          ))}
          {extraCount > 0 && (
            <div className="grid size-10 place-items-center rounded-full border-2 border-white bg-brand text-[11px] font-bold text-brand-foreground shadow-md dark:border-neutral-900">
              +{extraCount}
            </div>
          )}
        </div>
      )}

      {/* Woven Wire Basket SVG (Back rim + Front mesh) */}
      <svg
        viewBox="0 0 220 120"
        className={`relative z-20 h-[108px] w-[206px] drop-shadow-sm transition-colors duration-200 ${
          isDragOver
            ? 'text-brand'
            : 'text-[#c98b7b] dark:text-[#d99b8a]'
        }`}
        fill="none"
        aria-hidden="true"
      >
        {/* Subtle ground shadow */}
        <ellipse cx="110" cy="111" rx="74" ry="6" fill="currentColor" fillOpacity="0.16" />

        {/* Back curved handle */}
        <path
          d="M32 34 C38 8, 182 8, 188 34"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.72"
        />

        {/* Subtle translucent basket fill so thumbnails peek through naturally */}
        <path
          d="M22 36 L198 36 L180 104 C178 108 174 110 168 110 L52 110 C46 110 42 108 40 104 Z"
          fill="currentColor"
          fillOpacity={isDragOver ? '0.16' : '0.08'}
        />

        {/* Horizontal wire rails */}
        <path d="M24 44 L196 44" stroke="currentColor" strokeWidth="1.6" opacity="0.75" />
        <path d="M28 60 L192 60" stroke="currentColor" strokeWidth="1.5" opacity="0.75" />
        <path d="M33 76 L187 76" stroke="currentColor" strokeWidth="1.5" opacity="0.75" />
        <path d="M38 92 L182 92" stroke="currentColor" strokeWidth="1.6" opacity="0.8" />

        {/* Vertical woven wires */}
        <path d="M44 36 L55 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M66 36 L73 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M88 36 L91 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M110 36 L110 109" stroke="currentColor" strokeWidth="1.6" opacity="0.85" />
        <path d="M132 36 L129 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M154 36 L147 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M176 36 L165 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />

        {/* Outer structural frame & top rim */}
        <path
          d="M20 35 L200 35 L181 103 C179 108 175 110 169 110 L51 110 C45 110 41 108 39 103 Z"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <rect x="16" y="31" width="188" height="7" rx="3.5" fill="currentColor" />
      </svg>

      {/* Center prompt label */}
      <span
        className={`pointer-events-none absolute bottom-3.5 z-30 rounded-md px-2.5 py-1 text-[11px] font-semibold shadow-xs transition-colors ${
          isDragOver
            ? 'bg-brand text-brand-foreground'
            : 'bg-background/95 text-foreground ring-1 ring-border/80'
        }`}
      >
        {isDragOver
          ? 'Release to drop in basket'
          : items.length > 0
            ? `${items.reduce((s, i) => s + i.quantity, 0)} picked · Tap to view`
            : 'Drop your picks here'}
      </span>
    </div>
  );
}

export function FoodCounterConveyor({
  entries,
  currency,
  siteSettings,
  onOpenPreview,
  onSelectVendor,
  onGetQuote,
}: FoodCounterConveyorProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerHoverRef = useRef(false);
  const pointerScrubRef = useRef<{ active: boolean; startX: number; startScroll: number; moved: boolean }>({
    active: false,
    startX: 0,
    startScroll: 0,
    moved: false,
  });

  const [isPaused, setIsPaused] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    return false;
  });
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [isDragOverBasket, setIsDragOverBasket] = useState(false);
  const [justDroppedLabel, setJustDroppedLabel] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [basketLines, setBasketLines] = useState<BasketLine[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.sessionStorage.getItem(BASKET_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify(basketLines));
    } catch {
      // ignore storage quota issues
    }
  }, [basketLines]);

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Map live entries by key for O(1) lookup
  const entryByKey = useMemo(() => {
    const map = new Map<string, ConveyorFoodEntry>();
    for (const e of entries) map.set(e.key, e);
    return map;
  }, [entries]);

  // Limit belt pool cleanly to top 36 food items (already anti-flooded & featured-sorted by Shop)
  // Duplicate once when >= 4 items so the horizontal conveyor loops seamlessly forever
  const beltSource = useMemo(() => entries.slice(0, 36), [entries]);
  const shouldLoop = beltSource.length >= 4;
  const renderedBeltItems = useMemo(
    () => (shouldLoop ? [...beltSource, ...beltSource] : beltSource),
    [beltSource, shouldLoop]
  );

  const vendorCount = useMemo(() => {
    const ids = new Set(entries.map((e) => e.vendor.id));
    return ids.size;
  }, [entries]);

  // Smooth continuous conveyor animation using requestAnimationFrame
  useEffect(() => {
    if (isPaused || !shouldLoop) return;
    let rafId = 0;
    let lastTs = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(64, now - lastTs);
      lastTs = now;
      const el = trackRef.current;

      if (el && !pointerHoverRef.current && !pointerScrubRef.current.active && !draggingKey) {
        // Gentle boutique counter glide (~34 px/s)
        carry += (dt / 1000) * 34;
        if (carry >= 0.5) {
          const step = Math.floor(carry);
          carry -= step;
          el.scrollLeft += step;
          const half = el.scrollWidth / 2;
          if (half > 0 && el.scrollLeft >= half) {
            el.scrollLeft -= half;
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPaused, shouldLoop, draggingKey]);

  const nudgeBelt = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = 240 * direction;
    const half = el.scrollWidth / 2;
    if (shouldLoop && direction === -1 && el.scrollLeft <= 240 && half > 0) {
      el.scrollLeft += half;
    }
    el.scrollBy({ left: step, behavior: 'smooth' });
  };

  const addToBasket = (entry: ConveyorFoodEntry) => {
    setBasketLines((prev) => {
      const existing = prev.find((l) => l.entryKey === entry.key);
      if (existing) {
        return prev.map((l) =>
          l.entryKey === entry.key ? { ...l, quantity: Math.min(99, l.quantity + 1) } : l
        );
      }
      return [
        ...prev,
        {
          entryKey: entry.key,
          vendorId: entry.vendor.id,
          productId: entry.product.id,
          quantity: 1,
        },
      ];
    });
    setJustDroppedLabel(entry.product.name);
    window.setTimeout(() => {
      setJustDroppedLabel((curr) => (curr === entry.product.name ? null : curr));
    }, 1800);
  };

  const updateLineQuantity = (entryKey: string, delta: number) => {
    setBasketLines((prev) =>
      prev
        .map((l) => (l.entryKey === entryKey ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const removeLine = (entryKey: string) => {
    setBasketLines((prev) => prev.filter((l) => l.entryKey !== entryKey));
  };

  const clearBasket = () => {
    setBasketLines([]);
  };

  // Resolve live basket lines against current food catalog
  const resolvedBasket = useMemo(() => {
    const items: Array<{ entry: ConveyorFoodEntry; quantity: number; lineUsd: number }> = [];
    for (const line of basketLines) {
      const entry = entryByKey.get(line.entryKey);
      if (!entry) continue;
      items.push({
        entry,
        quantity: line.quantity,
        lineUsd: entry.effectivePriceUsd * line.quantity,
      });
    }
    return items;
  }, [basketLines, entryByKey]);

  const quantityByEntryKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of resolvedBasket) {
      map.set(item.entry.key, item.quantity);
    }
    return map;
  }, [resolvedBasket]);

  const totalItemCount = useMemo(
    () => resolvedBasket.reduce((sum, i) => sum + i.quantity, 0),
    [resolvedBasket]
  );

  const totalUsd = useMemo(
    () => resolvedBasket.reduce((sum, i) => sum + i.lineUsd, 0),
    [resolvedBasket]
  );

  // Group basket items by food vendor so customers can request a quote or order cleanly per bakery
  const basketByVendor = useMemo(() => {
    const map = new Map<
      string,
      {
        vendor: Vendor;
        items: Array<{ entry: ConveyorFoodEntry; quantity: number; lineUsd: number }>;
        subtotalUsd: number;
        totalQty: number;
      }
    >();
    for (const item of resolvedBasket) {
      const vid = item.entry.vendor.id;
      const group = map.get(vid);
      if (group) {
        group.items.push(item);
        group.subtotalUsd += item.lineUsd;
        group.totalQty += item.quantity;
      } else {
        map.set(vid, {
          vendor: item.entry.vendor,
          items: [item],
          subtotalUsd: item.lineUsd,
          totalQty: item.quantity,
        });
      }
    }
    return Array.from(map.values());
  }, [resolvedBasket]);

  // Drag handlers for trays & basket drop zone
  const handleTrayDragStart = (e: DragEvent<HTMLElement>, entry: ConveyorFoodEntry) => {
    setDraggingKey(entry.key);
    e.dataTransfer.setData('text/plain', entry.key);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleTrayDragEnd = () => {
    setDraggingKey(null);
    setIsDragOverBasket(false);
  };

  const handleBasketDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverBasket) setIsDragOverBasket(true);
  };

  const handleBasketDragLeave = (e: DragEvent<HTMLElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setIsDragOverBasket(false);
  };

  const handleBasketDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragOverBasket(false);
    const key = e.dataTransfer.getData('text/plain') || draggingKey;
    setDraggingKey(null);
    if (!key) return;
    const matched = entryByKey.get(key);
    if (matched) {
      addToBasket(matched);
    }
  };

  if (entries.length === 0) return null;

  return (
    <section
      aria-label="Food and bakery conveyor counter"
      className="mt-5 overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      {/* Upper Stage: Luxury Arched Bakery Wall + Gliding Silver Serving Trays */}
      <div className="relative overflow-hidden bg-[#d8c7b3] dark:bg-neutral-900">
        {/* Architectural Bakery Niche Backdrop */}
        <img
          src={bakeryCounterBackdrop}
          alt=""
          aria-hidden="true"
          width={1440}
          height={640}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 size-full select-none object-cover object-center opacity-90 dark:opacity-45"
        />
        {/* Measured Contrast Scrim for Top Editorial Copy */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-stone-950/60 via-stone-900/20 to-stone-950/55"
        />

        {/* Editorial Headline Centered in the Arched Showcase */}
        <div className="relative z-10 px-4 pt-6 text-center sm:px-6 sm:pt-8">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-amber-100/95 uppercase">
            Fresh From Local Kitchens
          </p>
          <h2 className="mx-auto mt-1.5 max-w-xl font-serif text-2xl font-bold tracking-tight text-white drop-shadow-xs sm:text-4xl">
            The Food &amp; Bakery Counter
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-stone-100/90 sm:text-sm">
            Drag any cake, pastry, or treat straight off the belt into your basket — or tap to add.
          </p>
        </div>

        {/* Continuous Brushed-Steel Conveyor Track */}
        <div className="relative z-10 mt-5 sm:mt-7">
          {/* Brushed Metallic Conveyor Rail behind the trays */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-[82px] h-7 border-y border-white/40 bg-gradient-to-b from-stone-300/90 via-stone-100/95 to-stone-400/90 shadow-inner dark:border-white/15 dark:from-neutral-700 dark:via-neutral-600 dark:to-neutral-800"
          />

          <div
            ref={trackRef}
            onMouseEnter={() => {
              pointerHoverRef.current = true;
            }}
            onMouseLeave={() => {
              pointerHoverRef.current = false;
              pointerScrubRef.current.active = false;
            }}
            onScroll={() => {
              if (!shouldLoop) return;
              const el = trackRef.current;
              if (!el) return;
              const half = el.scrollWidth / 2;
              if (half > 0 && el.scrollLeft >= half) {
                el.scrollLeft -= half;
              }
            }}
            className="flex gap-4 overflow-x-auto px-4 pb-5 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-5 sm:px-6"
          >
            {renderedBeltItems.map((entry, idx) => {
              const qty = quantityByEntryKey.get(entry.key) ?? 0;
              const isDraggingThis = draggingKey === entry.key;

              return (
                <article
                  key={`${entry.key}::${idx}`}
                  draggable
                  onDragStart={(e) => handleTrayDragStart(e, entry)}
                  onDragEnd={handleTrayDragEnd}
                  className={`group relative flex w-[184px] shrink-0 select-none flex-col items-center transition-transform duration-200 sm:w-[204px] ${
                    isDraggingThis ? 'scale-95 opacity-55' : 'hover:-translate-y-1'
                  }`}
                >
                  {/* Food Dish Sitting on Metallic Silver Serving Tray */}
                  <div className="relative flex w-full flex-col items-center pt-1">
                    {/* Product Food Portrait */}
                    <button
                      type="button"
                      onClick={() => onOpenPreview(entry.key)}
                      title={`View ${entry.product.name} — or drag onto the basket below`}
                      className="relative z-10 size-[126px] cursor-grab overflow-hidden rounded-full border-[3px] border-white/95 bg-stone-100 shadow-[0_12px_24px_-8px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-[1.03] active:cursor-grabbing dark:border-neutral-800 sm:size-[138px]"
                    >
                      <TrayThumb
                        src={entry.product.image}
                        alt={entry.product.name}
                        className="size-full object-cover"
                      />
                    </button>

                    {/* Metallic Silver Serving Plate / Tray */}
                    <svg
                      viewBox="0 0 210 38"
                      className="pointer-events-none -mt-6 h-[34px] w-[178px] drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)] sm:w-[194px]"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`trayRim-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#9ca3af" />
                          <stop offset="22%" stopColor="#f3f4f6" />
                          <stop offset="50%" stopColor="#d1d5db" />
                          <stop offset="78%" stopColor="#ffffff" />
                          <stop offset="100%" stopColor="#6b7280" />
                        </linearGradient>
                        <radialGradient id={`trayCenter-${idx}`} cx="50%" cy="42%" r="55%">
                          <stop offset="0%" stopColor="#f9fafb" />
                          <stop offset="68%" stopColor="#d1d5db" />
                          <stop offset="100%" stopColor="#9ca3af" />
                        </radialGradient>
                      </defs>
                      <ellipse cx="105" cy="21" rx="98" ry="15" fill={`url(#trayRim-${idx})`} />
                      <ellipse cx="105" cy="18.5" rx="86" ry="11" fill={`url(#trayCenter-${idx})`} />
                      <ellipse
                        cx="105"
                        cy="18"
                        rx="64"
                        ry="6.5"
                        fill="#1f2937"
                        fillOpacity="0.18"
                      />
                    </svg>
                  </div>

                  {/* Clean Ivory Counter Placard */}
                  <div className="mt-1.5 flex w-full flex-col rounded-xl border border-stone-200/90 bg-white/95 px-3 py-2.5 text-center shadow-sm backdrop-blur-xs dark:border-neutral-700 dark:bg-neutral-900/95">
                    <button
                      type="button"
                      onClick={() => onOpenPreview(entry.key)}
                      className="cursor-pointer truncate text-xs font-bold text-stone-900 transition-colors hover:text-brand dark:text-stone-100"
                    >
                      {entry.product.name}
                    </button>
                    <p className="mt-0.5 truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {entry.vendor.name}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-stone-200/80 pt-2 dark:border-neutral-800">
                      <span className="font-mono text-xs font-extrabold tabular-nums text-stone-900 dark:text-stone-100">
                        {entry.hasVariantRange && (
                          <span className="mr-0.5 font-sans text-[10px] font-medium text-stone-500">
                            From
                          </span>
                        )}
                        {formatMoney(entry.effectivePriceUsd, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToBasket(entry)}
                        aria-label={`Add ${entry.product.name} to basket`}
                        className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                          qty > 0
                            ? 'bg-brand text-brand-foreground hover:bg-brand-hover'
                            : 'bg-stone-900 text-white hover:bg-brand dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-brand dark:hover:text-white'
                        }`}
                      >
                        <Plus className="size-3" aria-hidden="true" />
                        <span>{qty > 0 ? `In basket (${qty})` : 'Add'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Warm Oak Counter Ledge with Serving Hint & Belt Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-950/20 bg-gradient-to-r from-[#8f6a47] via-[#a9815a] to-[#87613f] px-4 py-2.5 text-xs text-amber-50 sm:px-6">
            <span className="font-medium text-amber-50/95">
              Now serving · {entries.length} food {entries.length === 1 ? 'treat' : 'treats'} from{' '}
              {vendorCount} {vendorCount === 1 ? 'kitchen' : 'kitchens'}
            </span>

            <span className="hidden items-center gap-1.5 text-[11px] text-amber-100/90 md:inline-flex">
              <GripHorizontal className="size-3.5" aria-hidden="true" />
              Drag any plate to the basket or swipe to explore
            </span>

            {/* Belt Playback & Nudge Controls */}
            <div className="inline-flex items-center rounded-full bg-white/95 p-0.5 text-stone-800 shadow-xs dark:bg-neutral-900 dark:text-stone-100">
              <button
                type="button"
                aria-label="Scroll belt left"
                onClick={() => nudgeBelt(-1)}
                className="grid size-8 cursor-pointer place-items-center rounded-full transition-colors hover:bg-stone-200/80 dark:hover:bg-neutral-800"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={isPaused ? 'Play conveyor belt' : 'Pause conveyor belt'}
                onClick={() => setIsPaused((prev) => !prev)}
                className="grid size-8 cursor-pointer place-items-center rounded-full transition-colors hover:bg-stone-200/80 dark:hover:bg-neutral-800"
              >
                {isPaused ? (
                  <Play className="size-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <Pause className="size-3.5 fill-current" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label="Scroll belt right"
                onClick={() => nudgeBelt(1)}
                className="grid size-8 cursor-pointer place-items-center rounded-full transition-colors hover:bg-stone-200/80 dark:hover:bg-neutral-800"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lower Counter Bar: Headline + Drag-Drop Wire Basket + Live Register Display */}
      <div className="grid grid-cols-1 items-center gap-5 bg-card px-5 py-5 sm:px-6 lg:grid-cols-12 lg:gap-6">
        {/* Left: Counter Copy */}
        <div className="text-center lg:col-span-4 lg:text-left">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
            The Counter
          </p>
          <h3 className="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
            Build your treat basket.
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Scroll the belt, click any item for details, or drag it straight into your basket.
          </p>
          {justDroppedLabel && (
            <p
              role="status"
              className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            >
              Added &ldquo;{justDroppedLabel}&rdquo; to your basket
            </p>
          )}
        </div>

        {/* Center: Tactile Drag-and-Drop Artisan Wire Basket */}
        <div className="lg:col-span-4">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            onDragOver={handleBasketDragOver}
            onDragLeave={handleBasketDragLeave}
            onDrop={handleBasketDrop}
            aria-label="Treat basket drop zone — drag food items here or click to review basket"
            className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-2.5 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDragOverBasket
                ? 'border-brand bg-brand-soft/60 shadow-sm'
                : 'border-border/80 bg-muted/25 hover:border-brand/60 hover:bg-muted/45'
            }`}
          >
            <ArtisanWireBasketVisual
              items={resolvedBasket.map((i) => ({
                key: i.entry.key,
                name: i.entry.product.name,
                image: i.entry.product.image,
                quantity: i.quantity,
              }))}
              isDragOver={isDragOverBasket}
              justDropped={Boolean(justDroppedLabel)}
            />
          </button>
        </div>

        {/* Right: Sleek Counter POS Register Display */}
        <div className="lg:col-span-4">
          <div className="mx-auto max-w-xs rounded-2xl border border-neutral-700/70 bg-neutral-900 p-3.5 text-white shadow-md lg:ml-auto lg:mr-0">
            <div className="rounded-xl bg-neutral-950 px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-[10px] font-medium tracking-[0.14em] text-neutral-400 uppercase">
                <span>Your Treat Basket</span>
                <span>
                  {basketByVendor.length > 0
                    ? `${basketByVendor.length} ${basketByVendor.length === 1 ? 'kitchen' : 'kitchens'}`
                    : 'Food only'}
                </span>
              </div>
              <p className="mt-1.5 text-right font-mono text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl">
                {formatMoney(totalUsd, currency)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className={`mt-2.5 flex min-h-[42px] w-full cursor-pointer items-center justify-between rounded-xl px-4 text-xs font-bold transition-colors ${
                totalItemCount > 0
                  ? 'bg-brand text-brand-foreground hover:bg-brand-hover'
                  : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
              }`}
            >
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <ShoppingBasket className="size-4" aria-hidden="true" />
                <span>
                  Basket ·{' '}
                  <span className="font-mono tabular-nums">{totalItemCount}</span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>{totalItemCount > 0 ? 'Review & Order' : 'Open'}</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Treat Basket Summary Drawer (Grouped by Baker / Food Vendor) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[75] flex justify-end bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Your Food Basket"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold tracking-tight text-foreground">
                  Your Treat Basket
                </h3>
                <p className="text-xs text-muted-foreground">
                  {totalItemCount === 0
                    ? 'Drag items from the counter belt or tap + Add'
                    : `${totalItemCount} ${totalItemCount === 1 ? 'item' : 'items'} across ${basketByVendor.length} ${basketByVendor.length === 1 ? 'food store' : 'food stores'}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close treat basket"
                onClick={() => setDrawerOpen(false)}
                className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {basketByVendor.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
                  <ShoppingBasket className="size-9 text-muted-foreground/60" aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold text-foreground">Your basket is empty</p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    Drag any cake, dessert, or snack off the scrolling counter into the basket, or tap Add on any plate.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="mt-4 inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                  >
                    Back to the Counter
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {basketByVendor.map((group) => {
                    const leadMode =
                      isVendorLeadModeActive(group.vendor, siteSettings) ||
                      !group.vendor.whatsappNumber?.trim();
                    const itemLinesSummary = group.items
                      .map((it) => `${it.quantity}× ${it.entry.product.name}`)
                      .join(', ');
                    const formattedSubtotal = formatMoney(group.subtotalUsd, currency);
                    const waText = `Hi ${group.vendor.name}, I built a basket on FindMyBites Shop:\n${group.items
                      .map(
                        (it) =>
                          `• ${it.quantity}× ${it.entry.product.name} (${formatMoney(it.lineUsd, currency)})`
                      )
                      .join('\n')}\nEstimated total: ${formattedSubtotal}\nPlease confirm availability & delivery.`;
                    const waHref = leadMode ? '' : buildWhatsAppUrl(group.vendor, waText);

                    return (
                      <div
                        key={group.vendor.id}
                        className="rounded-2xl border border-border bg-background p-4"
                      >
                        <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-2.5">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerOpen(false);
                                onSelectVendor(group.vendor);
                              }}
                              className="cursor-pointer truncate text-left text-sm font-bold text-foreground hover:text-brand hover:underline"
                            >
                              {group.vendor.name}
                            </button>
                            <p className="text-[11px] text-muted-foreground">
                              {[group.vendor.area, group.vendor.city].filter(Boolean).join(', ')}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-extrabold tabular-nums text-foreground">
                            {formattedSubtotal}
                          </span>
                        </div>

                        <ul className="divide-y divide-border/60">
                          {group.items.map(({ entry, quantity, lineUsd }) => (
                            <li
                              key={entry.key}
                              className="flex items-center gap-3 py-3"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setDrawerOpen(false);
                                  onOpenPreview(entry.key);
                                }}
                                className="size-12 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-border bg-muted"
                              >
                                <TrayThumb
                                  src={entry.product.image}
                                  alt={entry.product.name}
                                  className="size-full object-cover"
                                />
                              </button>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-foreground">
                                  {entry.product.name}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-muted-foreground">
                                  {formatMoney(entry.effectivePriceUsd, currency)} each ·{' '}
                                  <span className="text-foreground">
                                    {formatMoney(lineUsd, currency)}
                                  </span>
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${entry.product.name}`}
                                  onClick={() => updateLineQuantity(entry.key, -1)}
                                  className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border text-foreground hover:bg-accent"
                                >
                                  <Minus className="size-3.5" aria-hidden="true" />
                                </button>
                                <span className="w-6 text-center font-mono text-xs font-bold tabular-nums text-foreground">
                                  {quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${entry.product.name}`}
                                  onClick={() => updateLineQuantity(entry.key, 1)}
                                  className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border text-foreground hover:bg-accent"
                                >
                                  <Plus className="size-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${entry.product.name}`}
                                  onClick={() => removeLine(entry.key)}
                                  className="ml-0.5 grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                          {leadMode ? (
                            <button
                              type="button"
                              onClick={() => {
                                const firstProdId = group.items[0]?.entry.product.id || '';
                                setDrawerOpen(false);
                                onGetQuote(
                                  group.vendor,
                                  `${itemLinesSummary} (Est. ${formattedSubtotal})`,
                                  firstProdId
                                );
                              }}
                              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
                            >
                              <Send className="size-3.5" aria-hidden="true" />
                              Request Quote ({group.totalQty})
                            </button>
                          ) : (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3.5 text-xs font-extrabold text-white transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
                            >
                              <MessageCircle className="size-3.5" aria-hidden="true" />
                              Order on WhatsApp ({group.totalQty})
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              onSelectVendor(group.vendor);
                            }}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
                          >
                            <Store className="size-3.5" aria-hidden="true" />
                            Store
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Drawer Footer */}
            {basketByVendor.length > 0 && (
              <div className="border-t border-border bg-card px-5 py-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Estimated Basket Total
                  </span>
                  <span className="font-mono text-xl font-extrabold tabular-nums text-foreground">
                    {formatMoney(totalUsd, currency)}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={clearBasket}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3.5 text-xs font-semibold text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Clear basket
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center rounded-xl bg-foreground px-4 text-xs font-bold text-background hover:opacity-90"
                  >
                    Keep browsing counter
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
