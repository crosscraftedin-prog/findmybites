import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChefHat,
  ClipboardCheck,
  Copy,
  Flame,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { LetterTileStrip } from './TactileStorefrontElements';

export interface PublicTrackedOrder {
  reference: string;
  vendorId?: string;
  vendorName: string;
  vendorCity?: string;
  vendorCategory?: string;
  packageName?: string;
  eventDate?: string;
  status: string;
  fulfillment?: string;
  timeSlot?: string;
  createdAt?: string;
}

interface OrderStage {
  id: string;
  label: string;
  shortLabel: string;
  caption: string;
}

const ORDER_STAGES: OrderStage[] = [
  {
    id: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    caption: 'Received by the bakery kitchen',
  },
  {
    id: 'accepted',
    label: 'Accepted',
    shortLabel: 'Accepted',
    caption: 'Baker confirmed ingredients & slot',
  },
  {
    id: 'preparing',
    label: 'Baking & Decorating',
    shortLabel: 'Baking',
    caption: 'Freshly baked & hand-finished',
  },
  {
    id: 'out_for_delivery',
    label: 'Out for Delivery',
    shortLabel: 'On the Way',
    caption: 'Packed safely & heading to you',
  },
  {
    id: 'completed',
    label: 'Delivered',
    shortLabel: 'Delivered',
    caption: 'Enjoy your celebration treats',
  },
];

function resolveStageIndex(statusRaw: string): {
  index: number;
  cancelled: boolean;
  displayStatus: string;
} {
  const s = (statusRaw || '').trim().toLowerCase();
  if (s === 'cancelled' || s === 'declined') {
    return { index: -1, cancelled: true, displayStatus: statusRaw || 'Cancelled' };
  }
  if (s === 'completed' || s === 'delivered') {
    return { index: 4, cancelled: false, displayStatus: 'Delivered' };
  }
  if (s === 'out for delivery' || s === 'dispatched') {
    return { index: 3, cancelled: false, displayStatus: 'Out for Delivery' };
  }
  if (s === 'preparing' || s === 'baking') {
    return { index: 2, cancelled: false, displayStatus: 'Baking & Decorating' };
  }
  if (s === 'accepted' || s === 'confirmed') {
    return { index: 1, cancelled: false, displayStatus: 'Accepted by Baker' };
  }
  return { index: 0, cancelled: false, displayStatus: 'Order Placed' };
}

export async function fetchPublicOrderStatus(
  reference: string
): Promise<{ found: boolean; order?: PublicTrackedOrder; error?: string }> {
  const clean = reference.trim().replace(/^#/, '').toUpperCase();
  if (!clean) return { found: false, error: 'Enter an order reference.' };
  const res = await fetch(`/api/db/order-status?ref=${encodeURIComponent(clean)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const json = (await res.json().catch(() => ({}))) as {
    found?: boolean;
    order?: PublicTrackedOrder;
    error?: string;
  };
  if (!res.ok) {
    return { found: false, error: json.error || 'Could not check order status right now.' };
  }
  return { found: Boolean(json.found && json.order), order: json.order, error: json.error };
}

function StageIcon({ stageIndex, active }: { stageIndex: number; active: boolean }) {
  const cls = `size-4 ${active ? 'scale-105' : ''} transition-transform`;
  switch (stageIndex) {
    case 0:
      return <ClipboardCheck className={cls} aria-hidden="true" />;
    case 1:
      return <ChefHat className={cls} aria-hidden="true" />;
    case 2:
      return <Flame className={cls} aria-hidden="true" />;
    case 3:
      return <Truck className={cls} aria-hidden="true" />;
    default:
      return <PackageCheck className={cls} aria-hidden="true" />;
  }
}

/* -------------------------------------------------------------------------- */
/* 1. Embedded Live Order Tracker Card (Checkout Confirmation & Bookings Tab) */
/* -------------------------------------------------------------------------- */

interface LiveOrderTrackerCardProps {
  order: PublicTrackedOrder;
  compact?: boolean;
  showCopyLink?: boolean;
  autoFetchOnMount?: boolean;
}

export function LiveOrderTrackerCard({
  order: initialOrder,
  compact = false,
  showCopyLink = true,
  autoFetchOnMount = false,
}: LiveOrderTrackerCardProps) {
  const [order, setOrder] = useState<PublicTrackedOrder>(initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder]);

  const handleRefresh = useCallback(async () => {
    if (!order.reference) return;
    setRefreshing(true);
    try {
      const result = await fetchPublicOrderStatus(order.reference);
      if (result.found && result.order) {
        setOrder((prev) => ({ ...prev, ...result.order }));
      }
      setLastUpdated(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      // keep existing status silently
    } finally {
      setRefreshing(false);
    }
  }, [order.reference]);

  useEffect(() => {
    if (autoFetchOnMount) {
      void handleRefresh();
    }
  }, [autoFetchOnMount, handleRefresh]);

  const { index: stageIdx, cancelled, displayStatus } = resolveStageIndex(order.status);

  const handleCopyTrackingLink = () => {
    if (typeof window === 'undefined' || !order.reference) return;
    const url = `${window.location.origin}/?track=${encodeURIComponent(order.reference)}`;
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  return (
    <div
      className={`rounded-2xl border border-[#E7DCD0] bg-[#FAF6F1] text-[#2C1A13] dark:border-[#2F241E] dark:bg-[#191310] dark:text-[#FBF6F1] ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold tracking-wide text-[#8A5D44] uppercase dark:text-[#D9B49B]">
            Live Bakery Tracker
          </p>
          <p
            className="mt-0.5 text-base font-semibold text-[#2C1A13] dark:text-[#FBF6F1]"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            {cancelled ? 'Order Cancelled' : displayStatus}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DCCBB9] bg-[#FFFDF9] px-2.5 py-1.5 text-[11px] font-bold text-[#3B251B] transition-colors hover:bg-[#F3E9DE] disabled:opacity-60 dark:border-[#362922] dark:bg-[#231B17] dark:text-[#EFE0D2] dark:hover:bg-[#2D231E]"
          >
            <RefreshCw
              className={`size-3 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {refreshing ? 'Checking…' : 'Refresh'}
          </button>

          {showCopyLink && (
            <button
              type="button"
              onClick={handleCopyTrackingLink}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2C1A13] px-2.5 py-1.5 text-[11px] font-bold text-[#FAF6F1] transition-colors hover:bg-[#41281E] dark:bg-[#EFE0D2] dark:text-[#231510] dark:hover:bg-[#E1CCB7]"
            >
              {copiedLink ? (
                <>
                  <Check className="size-3" aria-hidden="true" />
                  Link Copied
                </>
              ) : (
                <>
                  <Copy className="size-3" aria-hidden="true" />
                  Copy Track Link
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Cancelled Notice or 5-Step Kitchen-to-Doorstep Track */}
      {cancelled ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <XCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>This order was marked as {order.status}. Contact {order.vendorName} for details.</span>
        </div>
      ) : (
        <div className="mt-4">
          {/* Progress Rail */}
          <div className="relative grid grid-cols-5 gap-1">
            {/* Connecting track line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[10%] right-[10%] top-4 h-0.5 bg-[#E2D3C2] dark:bg-[#332721]"
            >
              <div
                className="h-full bg-[#2C1A13] transition-all duration-500 dark:bg-[#C8DB82]"
                style={{ width: `${Math.max(0, Math.min(100, (stageIdx / 4) * 100))}%` }}
              />
            </div>

            {ORDER_STAGES.map((stage, i) => {
              const completed = i < stageIdx;
              const current = i === stageIdx;
              const reached = i <= stageIdx;
              return (
                <div key={stage.id} className="relative z-10 flex flex-col items-center text-center">
                  <div
                    className={`grid size-8 place-items-center rounded-full border transition-colors ${
                      current
                        ? 'border-[#2C1A13] bg-[#2C1A13] text-[#FAF6F1] shadow-[0_0_0_4px_rgba(44,26,19,0.12)] dark:border-[#C8DB82] dark:bg-[#C8DB82] dark:text-[#231510] dark:shadow-[0_0_0_4px_rgba(200,219,130,0.18)]'
                        : completed
                          ? 'border-[#5D7A2F] bg-[#5D7A2F] text-white dark:border-[#8BAE4C] dark:bg-[#8BAE4C] dark:text-[#1B240D]'
                          : 'border-[#DCCBB9] bg-[#FFFDF9] text-[#9A8375] dark:border-[#372B24] dark:bg-[#231B17] dark:text-[#7F6D62]'
                    }`}
                  >
                    {completed ? (
                      <Check className="size-4" aria-hidden="true" />
                    ) : (
                      <StageIcon stageIndex={i} active={current} />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-[10px] leading-tight sm:text-[11px] ${
                      reached
                        ? 'font-bold text-[#2C1A13] dark:text-[#FBF6F1]'
                        : 'font-medium text-[#8B7366] dark:text-[#8E7B70]'
                    }`}
                  >
                    {compact ? stage.shortLabel : stage.label}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Current Stage Description */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#DFCFBE] pt-2.5 text-xs text-[#6F5548] dark:border-[#332721] dark:text-[#B8A599]">
            <span>
              <strong className="text-[#2C1A13] dark:text-[#FBF6F1]">
                {ORDER_STAGES[stageIdx]?.label}:
              </strong>{' '}
              {ORDER_STAGES[stageIdx]?.caption}
            </span>
            {lastUpdated && (
              <span className="font-mono text-[10px] tabular-nums">
                Updated {lastUpdated}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Standalone Live Order Tracker Modal (/track or /?track=FMB-...)         */
/* -------------------------------------------------------------------------- */

interface OrderTrackerModalProps {
  open: boolean;
  initialReference?: string;
  onClose: () => void;
}

export function OrderTrackerModal({
  open,
  initialReference = '',
  onClose,
}: OrderTrackerModalProps) {
  const [queryRef, setQueryRef] = useState(initialReference);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<PublicTrackedOrder | null>(null);

  const runLookup = useCallback(async (refToSearch: string) => {
    const clean = refToSearch.trim().replace(/^#/, '').toUpperCase();
    if (!clean) {
      setError('Enter your FindMyBites order reference (for example, FMB-1234).');
      return;
    }
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await fetchPublicOrderStatus(clean);
      if (res.error) {
        setError(res.error);
        setTrackedOrder(null);
      } else if (!res.found || !res.order) {
        setNotFound(true);
        setTrackedOrder(null);
      } else {
        setTrackedOrder(res.order);
      }
    } catch {
      setError('Could not connect to the order tracker. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (initialReference.trim()) {
      setQueryRef(initialReference.trim().toUpperCase());
      void runLookup(initialReference.trim());
    }
  }, [open, initialReference, runLookup]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runLookup(queryRef);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-order-tracker-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E7DCD0] bg-[#FFFDF9] shadow-2xl dark:border-[#2F241E] dark:bg-[#191310]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E7DCD0] bg-[#FAF6F1] px-5 py-4 dark:border-[#2F241E] dark:bg-[#1E1713]">
          <div>
            <p className="text-[11px] font-bold tracking-wide text-[#8C5B42] uppercase dark:text-[#D9B49B]">
              FindMyBites Kitchen Status
            </p>
            <h2
              id="live-order-tracker-title"
              className="mt-0.5 text-xl font-semibold text-[#2C1A13] dark:text-[#FBF6F1]"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Track your bakery order live
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order tracker"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-[#E0D2C2] bg-[#FFFDF9] text-[#2C1A13] hover:bg-[#F3E9DE] dark:border-[#362922] dark:bg-[#241C18] dark:text-[#FBF6F1]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto p-5 sm:p-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#8C7366]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={queryRef}
                onChange={(e) => setQueryRef(e.target.value.toUpperCase())}
                placeholder="Enter order reference (e.g., FMB-4821)"
                className="w-full rounded-xl border border-[#DFD1C1] bg-[#FAF6F1] py-2.5 pl-10 pr-3.5 font-mono text-sm font-semibold uppercase text-[#2C1A13] placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-[#9A8478] focus:border-[#2C1A13] focus:outline-none dark:border-[#362922] dark:bg-[#241C18] dark:text-[#FBF6F1]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2C1A13] px-5 py-2.5 text-sm font-bold text-[#FAF6F1] transition-colors hover:bg-[#41281E] disabled:opacity-60 dark:bg-[#EFE0D2] dark:text-[#231510] dark:hover:bg-[#E1CCB7]"
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Checking…
                </>
              ) : (
                'Track Order'
              )}
            </button>
          </form>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          {notFound && (
            <div className="rounded-xl border border-[#E7DCD0] bg-[#FAF6F1] p-4 text-center dark:border-[#312620] dark:bg-[#211A16]">
              <p className="text-sm font-semibold text-[#2C1A13] dark:text-[#FBF6F1]">
                No order found for &ldquo;{queryRef}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[#7A6154] dark:text-[#A8968B]">
                Double-check the reference from your FindMyBites confirmation slip or WhatsApp message.
              </p>
            </div>
          )}

          {trackedOrder && (
            <div className="space-y-4">
              {/* Espresso Header Slip with Wooden Letter Tiles */}
              <div className="rounded-2xl bg-[#2C1A13] p-4 text-[#FAF4EA] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-[#D6B89C]">
                      Order Reference
                    </p>
                    <div className="mt-1.5">
                      <LetterTileStrip text={trackedOrder.reference} size="sm" tone="matcha" animate />
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs font-semibold text-[#FAF4EA]">
                      {trackedOrder.vendorName}
                    </p>
                    {trackedOrder.vendorCity && (
                      <p className="text-[11px] text-[#CBB5A4]">{trackedOrder.vendorCity}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-3 text-xs sm:grid-cols-3">
                  {trackedOrder.packageName && (
                    <div className="col-span-2 sm:col-span-3">
                      <p className="text-[10px] uppercase tracking-wide text-[#CBB5A4]">Order Summary</p>
                      <p className="mt-0.5 font-medium text-[#FAF4EA]">{trackedOrder.packageName}</p>
                    </div>
                  )}
                  {trackedOrder.eventDate && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-[#CBB5A4]">Date</p>
                      <p className="mt-0.5 font-mono font-semibold text-[#FAF4EA] tabular-nums">
                        {trackedOrder.eventDate}
                      </p>
                    </div>
                  )}
                  {trackedOrder.fulfillment && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-[#CBB5A4]">Fulfillment</p>
                      <p className="mt-0.5 font-semibold text-[#FAF4EA]">{trackedOrder.fulfillment}</p>
                    </div>
                  )}
                  {trackedOrder.timeSlot && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-[#CBB5A4]">Slot</p>
                      <p className="mt-0.5 font-semibold text-[#FAF4EA]">{trackedOrder.timeSlot}</p>
                    </div>
                  )}
                </div>
              </div>

              <LiveOrderTrackerCard order={trackedOrder} showCopyLink />
            </div>
          )}

          {!trackedOrder && !notFound && !loading && (
            <p className="text-xs text-[#7E6558] dark:text-[#A69489]">
              Every time the baker updates your order from <strong>Accepted</strong> to{' '}
              <strong>Baking &amp; Decorating</strong> to <strong>Out for Delivery</strong>, it updates right here in real time.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
