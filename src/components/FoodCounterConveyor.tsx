import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  MessageCircle,
  Minus,
  PartyPopper,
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
import bakeryCounterBackdrop from '../assets/images/bakery_counter_backdrop_1797952352281.webp';
import partyCounterBackdrop from '../assets/images/party_counter_backdrop_1797954341171.webp';

export interface ConveyorFoodEntry {
  key: string;
  vendor: Vendor;
  product: VendorProduct;
  effectivePriceUsd: number;
  hasVariantRange: boolean;
  isPerGuest: boolean;
}

export type CounterShowcaseMode = 'all' | 'food' | 'party';

interface BasketLine {
  entryKey: string;
  vendorId: string;
  productId: string;
  quantity: number;
}

interface FoodCounterConveyorProps {
  entries: ConveyorFoodEntry[];
  catalogEntries?: ConveyorFoodEntry[];
  mode?: CounterShowcaseMode;
  currency: CurrencyCode;
  siteSettings: SiteSettings;
  onOpenPreview: (entryKey: string) => void;
  onSelectVendor: (vendor: Vendor) => void;
  onGetQuote: (vendor: Vendor, itemSummary: string, productId: string) => void;
}

const BASKET_STORAGE_KEY = 'fmb_shop_counter_basket_v1';
const LEGACY_BASKET_STORAGE_KEY = 'fmb_food_counter_basket_v1';

function TrayThumb({
  src,
  alt,
  isParty,
  className,
}: {
  src?: string;
  alt: string;
  isParty?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-stone-200/90 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300 ${className ?? ''}`}
      >
        {isParty ? (
          <PartyPopper className="size-6 opacity-70" aria-hidden="true" />
        ) : (
          <UtensilsCrossed className="size-6 opacity-70" aria-hidden="true" />
        )}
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
 * Custom woven wire artisan counter basket SVG — sits in the center of the counter
 * and visually fills with real thumbnails of items dropped in.
 */
function ArtisanWireBasketVisual({
  items,
  isPartyMode,
  isDragOver,
  justDropped,
}: {
  items: Array<{ key: string; name: string; image?: string; quantity: number; isParty: boolean }>;
  isPartyMode: boolean;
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
      {/* Dropped item thumbnails nestled inside the basket */}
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
              <TrayThumb
                src={item.image}
                alt={item.name}
                isParty={item.isParty}
                className="size-full object-cover"
              />
              {item.quantity > 1 && (
                <span className="absolute bottom-0 right-0 rounded-full bg-neutral-900/90 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                  ×{item.quantity}
                </span>
              )}
            </div>
          ))}
          {extraCount > 0 && (
            <div
              className={`grid size-10 place-items-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-md dark:border-neutral-900 ${
                isPartyMode ? 'bg-[#db2fb2]' : 'bg-brand'
              }`}
            >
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
            ? isPartyMode
              ? 'text-[#db2fb2]'
              : 'text-brand'
            : isPartyMode
              ? 'text-[#b85a98] dark:text-[#e386c3]'
              : 'text-[#c98b7b] dark:text-[#d99b8a]'
        }`}
        fill="none"
        aria-hidden="true"
      >
        <ellipse cx="110" cy="111" rx="74" ry="6" fill="currentColor" fillOpacity="0.16" />
        <path
          d="M32 34 C38 8, 182 8, 188 34"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.72"
        />
        <path
          d="M22 36 L198 36 L180 104 C178 108 174 110 168 110 L52 110 C46 110 42 108 40 104 Z"
          fill="currentColor"
          fillOpacity={isDragOver ? '0.18' : '0.09'}
        />
        <path d="M24 44 L196 44" stroke="currentColor" strokeWidth="1.6" opacity="0.75" />
        <path d="M28 60 L192 60" stroke="currentColor" strokeWidth="1.5" opacity="0.75" />
        <path d="M33 76 L187 76" stroke="currentColor" strokeWidth="1.5" opacity="0.75" />
        <path d="M38 92 L182 92" stroke="currentColor" strokeWidth="1.6" opacity="0.8" />
        <path d="M44 36 L55 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M66 36 L73 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M88 36 L91 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M110 36 L110 109" stroke="currentColor" strokeWidth="1.6" opacity="0.85" />
        <path d="M132 36 L129 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M154 36 L147 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
        <path d="M176 36 L165 109" stroke="currentColor" strokeWidth="1.5" opacity="0.8" />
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
            ? isPartyMode
              ? 'bg-[#db2fb2] text-white'
              : 'bg-brand text-brand-foreground'
            : 'bg-background/95 text-foreground ring-1 ring-border/80'
        }`}
      >
        {isDragOver
          ? 'Release to drop in basket'
          : items.length > 0
            ? `${items.reduce((s, i) => s + i.quantity, 0)} picked · Tap to view`
            : isPartyMode
              ? 'Drop your party picks here'
              : 'Drop your picks here'}
      </span>
    </div>
  );
}

export function FoodCounterConveyor({
  entries,
  catalogEntries,
  mode = 'all',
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

  const isPartyMode = mode === 'party';
  const isFoodMode = mode === 'food';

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
  const [pendingVendorSwitch, setPendingVendorSwitch] = useState<ConveyorFoodEntry | null>(null);

  const [basketLines, setBasketLines] = useState<BasketLine[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw =
        window.sessionStorage.getItem(BASKET_STORAGE_KEY) ||
        window.sessionStorage.getItem(LEGACY_BASKET_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return [];
      // Strictly enforce one store per basket even if an older session had mixed vendors
      const firstVendorId = parsed[0]?.vendorId;
      if (!firstVendorId) return [];
      return parsed.filter((line: BasketLine) => line && line.vendorId === firstVendorId);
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

  // Reset scroll offset gently when switching tabs so loop starts cleanly
  useEffect(() => {
    if (trackRef.current) {
      trackRef.current.scrollLeft = 0;
    }
  }, [mode]);

  // Close drawer or confirmation dialog on Escape
  useEffect(() => {
    if (!drawerOpen && !pendingVendorSwitch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingVendorSwitch) {
          setPendingVendorSwitch(null);
        } else {
          setDrawerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, pendingVendorSwitch]);

  // Resolve basket against full catalog so picks stay intact when toggling Food <-> Party tabs
  const lookupSource = catalogEntries && catalogEntries.length > 0 ? catalogEntries : entries;
  const entryByKey = useMemo(() => {
    const map = new Map<string, ConveyorFoodEntry>();
    for (const e of lookupSource) map.set(e.key, e);
    for (const e of entries) map.set(e.key, e);
    return map;
  }, [lookupSource, entries]);

  // Limit belt pool cleanly to top 36 items; duplicate once when >= 4 for seamless infinite loop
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

  const resolvedBasket = useMemo(() => {
    const items: Array<{ entry: ConveyorFoodEntry; quantity: number; lineUsd: number }> = [];
    let lockedVendorId: string | null = null;
    for (const line of basketLines) {
      const entry = entryByKey.get(line.entryKey);
      if (!entry) continue;
      if (!lockedVendorId) {
        lockedVendorId = entry.vendor.id;
      } else if (entry.vendor.id !== lockedVendorId) {
        continue;
      }
      items.push({
        entry,
        quantity: line.quantity,
        lineUsd: entry.effectivePriceUsd * line.quantity,
      });
    }
    return items;
  }, [basketLines, entryByKey]);

  const activeBasketVendor = resolvedBasket[0]?.entry.vendor ?? null;

  const commitAddEntry = (entry: ConveyorFoodEntry, replaceExisting = false) => {
    setBasketLines((prev) => {
      if (replaceExisting) {
        return [
          {
            entryKey: entry.key,
            vendorId: entry.vendor.id,
            productId: entry.product.id,
            quantity: 1,
          },
        ];
      }
      const sameVendorLines = prev.filter((l) => l.vendorId === entry.vendor.id);
      const existing = sameVendorLines.find((l) => l.entryKey === entry.key);
      if (existing) {
        return sameVendorLines.map((l) =>
          l.entryKey === entry.key ? { ...l, quantity: Math.min(99, l.quantity + 1) } : l
        );
      }
      return [
        ...sameVendorLines,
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

  const addToBasket = (entry: ConveyorFoodEntry) => {
    // Strictly enforce one store per basket — never mix items from two different vendors
    if (activeBasketVendor && activeBasketVendor.id !== entry.vendor.id) {
      setPendingVendorSwitch(entry);
      return;
    }
    commitAddEntry(entry, false);
  };

  const confirmSwitchStoreAndAdd = () => {
    if (!pendingVendorSwitch) return;
    commitAddEntry(pendingVendorSwitch, true);
    setPendingVendorSwitch(null);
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

  // Single-vendor basket summary (always at most 1 store)
  const basketByVendor = useMemo(() => {
    if (resolvedBasket.length === 0) return [];
    const vendor = resolvedBasket[0].entry.vendor;
    const subtotalUsd = resolvedBasket.reduce((sum, i) => sum + i.lineUsd, 0);
    const totalQty = resolvedBasket.reduce((sum, i) => sum + i.quantity, 0);
    return [
      {
        vendor,
        items: resolvedBasket,
        subtotalUsd,
        totalQty,
      },
    ];
  }, [resolvedBasket]);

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

  const copy = isPartyMode
    ? {
        sectionLabel: 'Party and events showcase conveyor',
        kicker: 'Curated For Your Celebration',
        title: 'The Party & Events Showcase',
        subtitle:
          'Drag any photo booth, decor, or party package straight off the belt into your event basket — or tap to add.',
        ledgeSummary: `Now showcasing · ${entries.length} party ${entries.length === 1 ? 'package' : 'packages'} from ${vendorCount} event ${vendorCount === 1 ? 'team' : 'teams'}`,
        ledgeHint: 'Drag any package to your event basket or swipe to explore',
        counterKicker: 'The Event Counter',
        counterTitle: 'Build your party lineup.',
        counterSubtitle:
          'Scroll the showcase, click any setup for details, or drag it straight into your event basket.',
        registerTitle: 'Your Event Basket',
        registerScope: 'Party & Events',
        drawerTitle: 'Your Celebration Basket',
      }
    : isFoodMode
      ? {
          sectionLabel: 'Food and bakery conveyor counter',
          kicker: 'Fresh From Local Kitchens',
          title: 'The Food & Bakery Counter',
          subtitle:
            'Drag any cake, pastry, or treat straight off the belt into your basket — or tap to add.',
          ledgeSummary: `Now serving · ${entries.length} food ${entries.length === 1 ? 'treat' : 'treats'} from ${vendorCount} ${vendorCount === 1 ? 'kitchen' : 'kitchens'}`,
          ledgeHint: 'Drag any plate to the basket or swipe to explore',
          counterKicker: 'The Counter',
          counterTitle: 'Build your treat basket.',
          counterSubtitle:
            'Scroll the belt, click any dish for details, or drag it straight into your basket.',
          registerTitle: 'Your Treat Basket',
          registerScope: 'Food & Bakery',
          drawerTitle: 'Your Treat Basket',
        }
      : {
          sectionLabel: 'FindMyBites food and party counter conveyor',
          kicker: 'Fresh Bakes & Party Favorites',
          title: 'The FindMyBites Counter',
          subtitle:
            'Drag any cake, dessert, or party package straight off the belt into your basket — or tap to add.',
          ledgeSummary: `Now serving · ${entries.length} ${entries.length === 1 ? 'item' : 'items'} across ${vendorCount} local ${vendorCount === 1 ? 'store' : 'stores'}`,
          ledgeHint: 'Drag any food or party pick to your basket or swipe to explore',
          counterKicker: 'The Counter',
          counterTitle: 'Build your celebration basket.',
          counterSubtitle:
            'Order from one store at a time — click any item for details or drag it straight into your basket.',
          registerTitle: 'Your Celebration Basket',
          registerScope: 'One store per order',
          drawerTitle: 'Your Celebration Basket',
        };

  const backdropSrc = isPartyMode ? partyCounterBackdrop : bakeryCounterBackdrop;

  return (
    <section
      aria-label={copy.sectionLabel}
      className="mt-5 overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      {/* Upper Stage: Architectural Backdrop + Gliding Serving Trays / Pedestals */}
      <div
        className={`relative overflow-hidden ${
          isPartyMode
            ? 'bg-[#361c2e] dark:bg-neutral-900'
            : 'bg-[#d8c7b3] dark:bg-neutral-900'
        }`}
      >
        <img
          src={backdropSrc}
          alt=""
          aria-hidden="true"
          width={1440}
          height={640}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 size-full select-none object-cover object-center opacity-90 dark:opacity-50"
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${
            isPartyMode
              ? 'bg-gradient-to-b from-[#1f0d1b]/65 via-[#2a1224]/25 to-[#1f0d1b]/65'
              : 'bg-gradient-to-b from-stone-950/60 via-stone-900/20 to-stone-950/55'
          }`}
        />

        {/* Editorial Headline Centered in the Arched Showcase */}
        <div className="relative z-10 px-4 pt-6 text-center sm:px-6 sm:pt-8">
          <p
            className={`text-[11px] font-semibold tracking-[0.2em] uppercase ${
              isPartyMode ? 'text-pink-100/95' : 'text-amber-100/95'
            }`}
          >
            {copy.kicker}
          </p>
          <h2 className="mx-auto mt-1.5 max-w-xl font-serif text-2xl font-bold tracking-tight text-white drop-shadow-xs sm:text-4xl">
            {copy.title}
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-stone-100/90 sm:text-sm">
            {copy.subtitle}
          </p>
        </div>

        {/* Continuous Brushed-Metallic Conveyor Track */}
        <div className="relative z-10 mt-5 sm:mt-7">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 bottom-[82px] h-7 border-y shadow-inner ${
              isPartyMode
                ? 'border-amber-200/45 bg-gradient-to-b from-[#d8b878]/90 via-[#f6e7c1]/95 to-[#a88443]/90 dark:border-amber-200/20 dark:from-[#5c4524] dark:via-[#7a5d32] dark:to-[#3f2f17]'
                : 'border-white/40 bg-gradient-to-b from-stone-300/90 via-stone-100/95 to-stone-400/90 dark:border-white/15 dark:from-neutral-700 dark:via-neutral-600 dark:to-neutral-800'
            }`}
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
            className="flex gap-4 overflow-x-auto overscroll-x-contain px-4 pb-5 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-5 sm:px-6"
          >
            {renderedBeltItems.map((entry, idx) => {
              const qty = quantityByEntryKey.get(entry.key) ?? 0;
              const isDraggingThis = draggingKey === entry.key;
              const isPartyItem = entry.vendor.marketplace === 'party';
              const useGoldPedestal = isPartyMode || isPartyItem;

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
                  {/* Item Portrait Resting on Silver Tray (Food) or Champagne-Gold Pedestal (Party) */}
                  <div className="relative flex w-full flex-col items-center pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenPreview(entry.key)}
                      title={`View ${entry.product.name} — or drag onto the basket below`}
                      className={`relative z-10 size-[126px] cursor-grab overflow-hidden rounded-full border-[3px] bg-stone-100 shadow-[0_12px_24px_-8px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-[1.03] active:cursor-grabbing dark:border-neutral-800 sm:size-[138px] ${
                        useGoldPedestal ? 'border-amber-100/95' : 'border-white/95'
                      }`}
                    >
                      <TrayThumb
                        src={entry.product.image}
                        alt={entry.product.name}
                        isParty={isPartyItem}
                        className="size-full object-cover"
                      />
                    </button>

                    <svg
                      viewBox="0 0 210 38"
                      className="pointer-events-none -mt-6 h-[34px] w-[178px] drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)] sm:w-[194px]"
                      aria-hidden="true"
                    >
                      <defs>
                        {useGoldPedestal ? (
                          <>
                            <linearGradient id={`trayRim-${mode}-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor="#9f7a34" />
                              <stop offset="22%" stopColor="#fbf0cc" />
                              <stop offset="50%" stopColor="#d7b368" />
                              <stop offset="78%" stopColor="#fff8e1" />
                              <stop offset="100%" stopColor="#7c5b20" />
                            </linearGradient>
                            <radialGradient id={`trayCenter-${mode}-${idx}`} cx="50%" cy="42%" r="55%">
                              <stop offset="0%" stopColor="#fffaf0" />
                              <stop offset="68%" stopColor="#e2c686" />
                              <stop offset="100%" stopColor="#a7823a" />
                            </radialGradient>
                          </>
                        ) : (
                          <>
                            <linearGradient id={`trayRim-${mode}-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor="#9ca3af" />
                              <stop offset="22%" stopColor="#f3f4f6" />
                              <stop offset="50%" stopColor="#d1d5db" />
                              <stop offset="78%" stopColor="#ffffff" />
                              <stop offset="100%" stopColor="#6b7280" />
                            </linearGradient>
                            <radialGradient id={`trayCenter-${mode}-${idx}`} cx="50%" cy="42%" r="55%">
                              <stop offset="0%" stopColor="#f9fafb" />
                              <stop offset="68%" stopColor="#d1d5db" />
                              <stop offset="100%" stopColor="#9ca3af" />
                            </radialGradient>
                          </>
                        )}
                      </defs>
                      <ellipse cx="105" cy="21" rx="98" ry="15" fill={`url(#trayRim-${mode}-${idx})`} />
                      <ellipse cx="105" cy="18.5" rx="86" ry="11" fill={`url(#trayCenter-${mode}-${idx})`} />
                      <ellipse cx="105" cy="18" rx="64" ry="6.5" fill="#1f2937" fillOpacity="0.18" />
                    </svg>
                  </div>

                  {/* Clean Counter Placard */}
                  <div className="mt-1.5 flex w-full flex-col rounded-xl border border-stone-200/90 bg-white/95 px-3 py-2.5 text-center shadow-sm backdrop-blur-xs dark:border-neutral-700 dark:bg-neutral-900/95">
                    <button
                      type="button"
                      onClick={() => onOpenPreview(entry.key)}
                      className={`cursor-pointer truncate text-xs font-bold text-stone-900 transition-colors dark:text-stone-100 ${
                        isPartyItem ? 'hover:text-[#db2fb2]' : 'hover:text-brand'
                      }`}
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
                        aria-label={`Add ${entry.product.name} from ${entry.vendor.name} to basket`}
                        className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                          qty > 0
                            ? isPartyMode || isPartyItem
                              ? 'bg-[#db2fb2] text-white hover:bg-[#c1229b]'
                              : 'bg-brand text-brand-foreground hover:bg-brand-hover'
                            : activeBasketVendor && activeBasketVendor.id !== entry.vendor.id
                              ? 'border border-stone-300 bg-stone-100 text-stone-700 hover:border-stone-900 hover:text-stone-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-stone-200'
                              : isPartyMode || isPartyItem
                                ? 'bg-stone-900 text-white hover:bg-[#db2fb2] dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-[#db2fb2] dark:hover:text-white'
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

          {/* Counter Ledge with Serving Hint & Belt Playback Controls */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs sm:px-6 ${
              isPartyMode
                ? 'border-pink-200/20 bg-gradient-to-r from-[#5e1c47] via-[#7c265e] to-[#51173d] text-pink-50'
                : 'border-amber-950/20 bg-gradient-to-r from-[#8f6a47] via-[#a9815a] to-[#87613f] text-amber-50'
            }`}
          >
            <span className="font-medium opacity-95">{copy.ledgeSummary}</span>

            <span className="hidden items-center gap-1.5 text-[11px] opacity-90 md:inline-flex">
              <GripHorizontal className="size-3.5" aria-hidden="true" />
              {copy.ledgeHint}
            </span>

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
        <div className="text-center lg:col-span-4 lg:text-left">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
            {copy.counterKicker}
          </p>
          <h3 className="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
            {copy.counterTitle}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {copy.counterSubtitle}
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

        <div className="lg:col-span-4">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            onDragOver={handleBasketDragOver}
            onDragLeave={handleBasketDragLeave}
            onDrop={handleBasketDrop}
            aria-label="Basket drop zone — drag items here or click to review basket"
            className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-2.5 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDragOverBasket
                ? isPartyMode
                  ? 'border-[#db2fb2] bg-[#ffeaf8]/70 shadow-sm dark:bg-[#521942]/45'
                  : 'border-brand bg-brand-soft/60 shadow-sm'
                : isPartyMode
                  ? 'border-border/80 bg-muted/25 hover:border-[#db2fb2]/60 hover:bg-muted/45'
                  : 'border-border/80 bg-muted/25 hover:border-brand/60 hover:bg-muted/45'
            }`}
          >
            <ArtisanWireBasketVisual
              items={resolvedBasket.map((i) => ({
                key: i.entry.key,
                name: i.entry.product.name,
                image: i.entry.product.image,
                quantity: i.quantity,
                isParty: i.entry.vendor.marketplace === 'party',
              }))}
              isPartyMode={isPartyMode}
              isDragOver={isDragOverBasket}
              justDropped={Boolean(justDroppedLabel)}
            />
          </button>
        </div>

        <div className="lg:col-span-4">
          <div className="mx-auto max-w-xs rounded-2xl border border-neutral-700/70 bg-neutral-900 p-3.5 text-white shadow-md lg:ml-auto lg:mr-0">
            <div className="rounded-xl bg-neutral-950 px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-[10px] font-medium tracking-[0.14em] text-neutral-400 uppercase">
                <span className="shrink-0">{copy.registerTitle}</span>
                <span className="truncate">
                  {activeBasketVendor ? activeBasketVendor.name : copy.registerScope}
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
                  ? isPartyMode
                    ? 'bg-[#db2fb2] text-white hover:bg-[#c1229b]'
                    : 'bg-brand text-brand-foreground hover:bg-brand-hover'
                  : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
              }`}
            >
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <ShoppingBasket className="size-4" aria-hidden="true" />
                <span>
                  Basket · <span className="font-mono tabular-nums">{totalItemCount}</span>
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

      {/* Unified Basket Summary Drawer (Grouped by Vendor — Food & Party) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[75] flex justify-end bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={copy.drawerTitle}
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold tracking-tight text-foreground">
                  {copy.drawerTitle}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {totalItemCount === 0
                    ? 'Drag items from the counter belt or tap + Add (one store per basket)'
                    : `${totalItemCount} ${totalItemCount === 1 ? 'item' : 'items'} from ${activeBasketVendor?.name ?? '1 store'} · One store per order`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close basket"
                onClick={() => setDrawerOpen(false)}
                className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {basketByVendor.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
                  <ShoppingBasket className="size-9 text-muted-foreground/60" aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold text-foreground">Your basket is empty</p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    Drag any cake, treat, photo booth, or party package off the scrolling showcase into your basket, or tap Add on any item.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className={`mt-4 inline-flex min-h-[40px] cursor-pointer items-center rounded-xl px-4 text-xs font-bold text-white ${
                      isPartyMode
                        ? 'bg-[#db2fb2] hover:bg-[#c1229b]'
                        : 'bg-brand hover:bg-brand-hover'
                    }`}
                  >
                    Back to the Counter
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {basketByVendor.map((group) => {
                    const isPartyVendor = group.vendor.marketplace === 'party';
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
                      .join('\n')}\nEstimated total: ${formattedSubtotal}\nPlease confirm availability & booking details.`;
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
                              {[
                                isPartyVendor ? 'Party & Events' : 'Food & Bakery',
                                group.vendor.area,
                                group.vendor.city,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-extrabold tabular-nums text-foreground">
                            {formattedSubtotal}
                          </span>
                        </div>

                        <ul className="divide-y divide-border/60">
                          {group.items.map(({ entry, quantity, lineUsd }) => (
                            <li key={entry.key} className="flex items-center gap-3 py-3">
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
                                  isParty={isPartyVendor}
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
                              className={`inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold text-white transition-colors whitespace-nowrap ${
                                isPartyVendor
                                  ? 'bg-[#db2fb2] hover:bg-[#c1229b]'
                                  : 'bg-brand hover:bg-brand-hover'
                              }`}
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
      {/* Single-Store Basket Confirmation Modal */}
      {pendingVendorSwitch && activeBasketVendor && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="counter-single-store-title"
          onClick={() => setPendingVendorSwitch(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-brand">One store per basket</p>
                <h3
                  id="counter-single-store-title"
                  className="mt-1 text-lg font-extrabold tracking-tight text-foreground"
                >
                  Replace your {activeBasketVendor.name} basket?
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
              Your basket currently has{' '}
              <span className="font-semibold text-foreground">
                {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
              </span>{' '}
              from <span className="font-semibold text-foreground">{activeBasketVendor.name}</span>.
              You can only order products from one store at a time — items from different stores
              cannot be mixed in the same basket.
            </p>

            <p className="mt-2.5 text-sm text-foreground">
              Start a fresh basket with{' '}
              <span className="font-semibold">{pendingVendorSwitch.product.name}</span> from{' '}
              <span className="font-semibold">{pendingVendorSwitch.vendor.name}</span>?
            </p>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPendingVendorSwitch(null)}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-4 text-xs font-bold text-foreground transition-colors hover:bg-accent"
              >
                Keep {activeBasketVendor.name}
              </button>
              <button
                type="button"
                onClick={confirmSwitchStoreAndAdd}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                Replace &amp; Add from {pendingVendorSwitch.vendor.name}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
