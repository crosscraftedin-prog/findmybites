import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  IndianRupee,
  LayoutGrid,
  List,
  MessageCircle,
  Monitor,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import {
  BookingEnquiry,
  CurrencyCode,
  Vendor,
  formatMoney,
} from '../data/vendors';
import {
  buildCustomersCsv,
  buildOrdersCsv,
  computeVendorSalesSummary,
  getLocalIsoDate,
  normalizeOrderEventDate,
  triggerCsvDownload,
} from '../utils/vendorExport';

export type OrderWorkspaceViewMode = 'board' | 'calendar' | 'kitchen' | 'list';
export type VendorUpdatableOrderStatus = Exclude<
  BookingEnquiry['status'],
  'Awaiting Vendor Reply'
>;

interface VendorKitchenBoardViewProps {
  orders: BookingEnquiry[];
  vendors: Vendor[];
  currency: CurrencyCode;
  busyId: string | null;
  viewMode: OrderWorkspaceViewMode;
  onChangeViewMode: (mode: OrderWorkspaceViewMode) => void;
  onUpdateStatus: (leadId: string, status: VendorUpdatableOrderStatus) => void;
  buildWhatsAppHref: (lead: BookingEnquiry) => string;
  onNotify: (msg: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parsePaymentSnippets(notes?: string): { advanceText: string; balanceText: string } {
  const str = notes || '';
  const advMatch = /Advance Paid:\s*([^|]+)/i.exec(str);
  const balMatch = /Balance Due:\s*([^|]+)/i.exec(str);
  return {
    advanceText: advMatch ? advMatch[1].trim() : '',
    balanceText: balMatch ? balMatch[1].trim() : '',
  };
}

function getNextWorkflowAction(
  status: BookingEnquiry['status']
): { nextStatus: VendorUpdatableOrderStatus; label: string; colorClass: string } | null {
  switch (status) {
    case 'New Order':
    case 'Confirmed Enquiry':
    case 'Awaiting Vendor Reply':
      return {
        nextStatus: 'Accepted',
        label: 'Accept Order',
        colorClass: 'bg-blue-600 text-white hover:bg-blue-700',
      };
    case 'Accepted':
      return {
        nextStatus: 'Preparing',
        label: 'Start Baking',
        colorClass: 'bg-amber-600 text-white hover:bg-amber-700',
      };
    case 'Preparing':
      return {
        nextStatus: 'Out for Delivery',
        label: 'Out for Delivery',
        colorClass: 'bg-indigo-600 text-white hover:bg-indigo-700',
      };
    case 'Out for Delivery':
      return {
        nextStatus: 'Completed',
        label: 'Mark Completed',
        colorClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
      };
    default:
      return null;
  }
}

export function VendorKitchenBoardView({
  orders,
  vendors,
  currency,
  busyId,
  viewMode,
  onChangeViewMode,
  onUpdateStatus,
  buildWhatsAppHref,
  onNotify,
}: VendorKitchenBoardViewProps) {
  const todayIso = useMemo(() => getLocalIsoDate(), []);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [kitchenDateFilter, setKitchenDateFilter] = useState<'today' | 'upcoming' | 'all'>('upcoming');

  const summary = useMemo(
    () => computeVendorSalesSummary(orders, currency, todayIso),
    [orders, currency, todayIso]
  );

  // Aggregate blocked dates across owned vendors so bakers see off-days right on the calendar
  const blockedDateSet = useMemo(() => {
    const set = new Set<string>();
    for (const v of vendors) {
      for (const d of v.orderingConfig?.blockedDates || []) {
        const clean = normalizeOrderEventDate(d);
        if (clean) set.add(clean);
      }
    }
    return set;
  }, [vendors]);

  // Group non-cancelled orders by ISO eventDate for calendar
  const ordersByDate = useMemo(() => {
    const map = new Map<string, BookingEnquiry[]>();
    for (const order of orders) {
      const iso = normalizeOrderEventDate(order.eventDate);
      if (!iso) continue;
      const list = map.get(iso) || [];
      list.push(order);
      map.set(iso, list);
    }
    return map;
  }, [orders]);

  // Kanban columns
  const boardColumns = useMemo(() => {
    const incoming = orders.filter(
      (o) =>
        o.status === 'New Order' ||
        o.status === 'Confirmed Enquiry' ||
        o.status === 'Awaiting Vendor Reply'
    );
    const accepted = orders.filter((o) => o.status === 'Accepted');
    const preparing = orders.filter((o) => o.status === 'Preparing');
    const outForDelivery = orders.filter((o) => o.status === 'Out for Delivery');
    return [
      {
        id: 'incoming',
        title: 'New Orders',
        dotClass: 'bg-brand',
        items: incoming,
      },
      {
        id: 'accepted',
        title: 'Accepted',
        dotClass: 'bg-blue-500',
        items: accepted,
      },
      {
        id: 'preparing',
        title: 'Baking / Prep',
        dotClass: 'bg-amber-500',
        items: preparing,
      },
      {
        id: 'delivery',
        title: 'Out for Delivery',
        dotClass: 'bg-indigo-500',
        items: outForDelivery,
      },
    ];
  }, [orders]);

  // Kitchen screen sorted queue (active orders sorted soonest event date first)
  const kitchenOrders = useMemo(() => {
    const active = orders.filter(
      (o) => o.status !== 'Completed' && o.status !== 'Cancelled'
    );
    const filtered = active.filter((o) => {
      const iso = normalizeOrderEventDate(o.eventDate);
      if (kitchenDateFilter === 'today') return iso === todayIso;
      if (kitchenDateFilter === 'upcoming') return !iso || iso >= todayIso;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const da = normalizeOrderEventDate(a.eventDate) || '9999-99-99';
      const db = normalizeOrderEventDate(b.eventDate) || '9999-99-99';
      return da.localeCompare(db);
    });
  }, [orders, kitchenDateFilter, todayIso]);

  // Calendar grid days
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [calendarMonth]);

  const monthLabel = calendarMonth.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const selectedDayOrders = useMemo(
    () => ordersByDate.get(selectedDayIso) || [],
    [ordersByDate, selectedDayIso]
  );

  const handleExportOrders = () => {
    const csv = buildOrdersCsv(orders, currency);
    triggerCsvDownload(`findmybites-orders-${todayIso}.csv`, csv);
    onNotify(`Downloaded ${orders.length} order(s) as CSV.`);
  };

  const handleExportCustomers = () => {
    const csv = buildCustomersCsv(orders, currency);
    triggerCsvDownload(`findmybites-customers-${todayIso}.csv`, csv);
    onNotify(`Downloaded ${summary.uniqueCustomerCount} unique customer(s) as CSV.`);
  };

  const formatLocalValue = (val: number) =>
    currency === 'INR'
      ? `₹${val.toLocaleString('en-IN')}`
      : `${formatMoney(val / (currency === 'USD' ? 1 : 84), currency)}`;

  return (
    <div className="space-y-4">
      {/* 1. Compact Sales & Kitchen Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Active Queue</span>
            <ShoppingBag className="size-3.5 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
            {summary.activeOrders}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {summary.dueTodayCount > 0
              ? `${summary.dueTodayCount} due today`
              : `${summary.completedOrders} completed`}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Order Volume</span>
            <IndianRupee className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
            {formatLocalValue(summary.totalRevenueLocal)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {summary.totalOrders} total {summary.totalOrders === 1 ? 'order' : 'orders'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Completed Sales</span>
            <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
            {formatLocalValue(summary.completedRevenueLocal)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {summary.completedOrders} fulfilled
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Customers</span>
            <Users className="size-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
            {summary.uniqueCustomerCount}
          </p>
          <p className="text-[11px] text-muted-foreground">100% yours to export</p>
        </div>
      </div>

      {/* 2. View Mode Switcher + CSV Export Controls */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/50 p-1"
          role="tablist"
          aria-label="Order workspace view mode"
        >
          {(
            [
              { id: 'board', label: 'Order Board', Icon: LayoutGrid },
              { id: 'calendar', label: 'Delivery Calendar', Icon: Calendar },
              { id: 'kitchen', label: 'Kitchen Screen', Icon: Monitor },
              { id: 'list', label: 'List View', Icon: List },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={viewMode === id}
              onClick={() => onChangeViewMode(id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                viewMode === id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={orders.length === 0}
            onClick={handleExportOrders}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand disabled:opacity-45"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Orders CSV
          </button>
          <button
            type="button"
            disabled={summary.uniqueCustomerCount === 0}
            onClick={handleExportCustomers}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand disabled:opacity-45"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Customers CSV
          </button>
        </div>
      </div>

      {/* 3A. KANBAN BAKING ORDER BOARD */}
      {viewMode === 'board' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {boardColumns.map((col) => (
            <div
              key={col.id}
              className="flex flex-col rounded-2xl border border-border bg-muted/25 p-3"
            >
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${col.dotClass}`} aria-hidden="true" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-foreground">
                    {col.title}
                  </h4>
                </div>
                <span className="rounded-md bg-background px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground border border-border">
                  {col.items.length}
                </span>
              </div>

              {col.items.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/70 py-8 text-center text-[11px] text-muted-foreground">
                  No orders here
                </div>
              ) : (
                <div className="space-y-2.5">
                  {col.items.map((order) => {
                    const action = getNextWorkflowAction(order.status);
                    const isToday = normalizeOrderEventDate(order.eventDate) === todayIso;
                    const { advanceText } = parsePaymentSnippets(order.notes);
                    return (
                      <div
                        key={order.id}
                        className={`rounded-xl border bg-background p-3 shadow-xs ${
                          isToday ? 'border-brand/50' : 'border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-extrabold text-foreground">
                            {order.reference}
                          </span>
                          <span
                            className={`text-[10px] font-bold ${
                              isToday ? 'text-brand' : 'text-muted-foreground'
                            }`}
                          >
                            {isToday ? 'DUE TODAY' : order.eventDate}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-bold text-foreground line-clamp-2">
                          {order.packageName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                          {order.customerName} · {order.guests} guests
                        </p>
                        <div className="mt-2 flex items-center justify-between border-t border-border/70 pt-2">
                          <span className="font-mono text-xs font-extrabold tabular-nums text-foreground">
                            {formatMoney(order.estimatedUsd, currency)}
                          </span>
                          {advanceText && (
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              Adv: {advanceText}
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          {action && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => onUpdateStatus(order.id, action.nextStatus)}
                              className={`flex-1 cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${action.colorClass}`}
                            >
                              {action.label}
                            </button>
                          )}
                          <a
                            href={buildWhatsAppHref(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Message ${order.customerName} on WhatsApp`}
                            className="inline-flex items-center justify-center rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 p-1.5 text-[#128C7E] hover:bg-[#25D366]/20 dark:text-[#25D366]"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 3B. VISUAL DELIVERY CALENDAR */}
      {viewMode === 'calendar' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-border bg-card p-4 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-foreground">{monthLabel}</h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDayIso(todayIso);
                  }}
                  className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                    )
                  }
                  aria-label="Previous month"
                  className="cursor-pointer rounded-lg border border-border bg-background p-1.5 text-foreground hover:border-brand"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                    )
                  }
                  aria-label="Next month"
                  className="cursor-pointer rounded-lg border border-border bg-background p-1.5 text-foreground hover:border-brand"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.iso || cell.dayNum === null) {
                  return <div key={`empty-${idx}`} className="h-14 rounded-lg bg-muted/20" />;
                }
                const dayOrders = ordersByDate.get(cell.iso) || [];
                const activeCount = dayOrders.filter((o) => o.status !== 'Cancelled').length;
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDayIso;
                const isBlocked = blockedDateSet.has(cell.iso);

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDayIso(cell.iso!)}
                    className={`flex h-14 cursor-pointer flex-col items-start justify-between rounded-xl border p-1.5 text-left transition-all ${
                      isSelected
                        ? 'border-brand bg-brand/10 ring-2 ring-brand/25'
                        : isBlocked
                          ? 'border-rose-500/30 bg-rose-500/5 hover:border-rose-500/50'
                          : isToday
                            ? 'border-brand/50 bg-brand-soft/30 hover:border-brand'
                            : 'border-border bg-background hover:border-brand/40'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isToday ? 'text-brand' : 'text-foreground'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="flex w-full items-center justify-between gap-1">
                      {activeCount > 0 ? (
                        <span className="rounded bg-brand px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-brand-foreground">
                          {activeCount}
                        </span>
                      ) : isBlocked ? (
                        <span className="text-[9px] font-bold uppercase text-rose-600 dark:text-rose-400">
                          Off
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Schedule Panel */}
          <div className="rounded-2xl border border-border bg-card p-4 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Orders Scheduled For
                </p>
                <h4 className="font-mono text-sm font-extrabold text-foreground">
                  {selectedDayIso}
                  {selectedDayIso === todayIso ? ' (Today)' : ''}
                </h4>
              </div>
              {blockedDateSet.has(selectedDayIso) && (
                <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                  Blocked Day
                </span>
              )}
            </div>

            {selectedDayOrders.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No orders scheduled for {selectedDayIso}. Tap any highlighted date on the calendar to
                inspect its baking queue.
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {selectedDayOrders.map((order) => {
                  const action = getNextWorkflowAction(order.status);
                  return (
                    <div
                      key={order.id}
                      className="rounded-xl border border-border bg-background p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-foreground">
                          {order.reference}
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-foreground">
                          {order.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-bold text-foreground">
                        {order.customerName} — {order.packageName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {order.guests} guests ·{' '}
                        <span className="font-mono font-bold text-foreground">
                          {formatMoney(order.estimatedUsd, currency)}
                        </span>
                      </p>
                      {order.notes && (
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-muted-foreground">
                          {order.notes}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {action && (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => onUpdateStatus(order.id, action.nextStatus)}
                            className={`cursor-pointer rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${action.colorClass}`}
                          >
                            {action.label}
                          </button>
                        )}
                        <a
                          href={buildWhatsAppHref(order)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#128C7E] hover:bg-[#25D366]/20 dark:text-[#25D366]"
                        >
                          <MessageCircle className="size-3.5" aria-hidden="true" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3C. BIG-PRINT KITCHEN SCREEN (KOS) */}
      {viewMode === 'kitchen' && (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 text-neutral-50 sm:p-5">
          <div className="flex flex-col gap-3 border-b border-neutral-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-brand text-brand-foreground">
                <ChefHat className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h4 className="text-base font-extrabold tracking-tight text-white">
                  Kitchen Baking Screen
                </h4>
                <p className="text-xs text-neutral-400">
                  Large-print live production tickets — keep open on your counter tablet or phone.
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl border border-neutral-800 bg-neutral-900 p-1">
              {(
                [
                  { id: 'today', label: 'Due Today' },
                  { id: 'upcoming', label: 'Today & Upcoming' },
                  { id: 'all', label: 'All Active' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKitchenDateFilter(opt.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    kitchenDateFilter === opt.id
                      ? 'bg-brand text-brand-foreground'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {kitchenOrders.length === 0 ? (
            <div className="py-14 text-center">
              <Flame className="mx-auto size-8 text-neutral-600" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-neutral-200">
                Kitchen queue is clear
              </p>
              <p className="mt-1 text-xs text-neutral-400">
                No active orders match this timeframe. Switch to &ldquo;All Active&rdquo; to view earlier open tickets.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {kitchenOrders.map((order) => {
                const action = getNextWorkflowAction(order.status);
                const isToday = normalizeOrderEventDate(order.eventDate) === todayIso;
                const { advanceText, balanceText } = parsePaymentSnippets(order.notes);
                return (
                  <div
                    key={order.id}
                    className={`flex flex-col justify-between rounded-2xl border-2 p-4 ${
                      isToday
                        ? 'border-brand bg-neutral-900'
                        : 'border-neutral-800 bg-neutral-900/80'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-base font-black tracking-wide text-white">
                          {order.reference}
                        </span>
                        <span
                          className={`rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${
                            isToday
                              ? 'bg-brand text-brand-foreground'
                              : 'bg-neutral-800 text-neutral-200'
                          }`}
                        >
                          {isToday ? `DUE TODAY · ${order.eventDate}` : order.eventDate}
                        </span>
                      </div>

                      <p className="mt-3 text-lg font-extrabold leading-snug text-white">
                        {order.packageName}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-neutral-300">
                        <span className="font-bold text-white">{order.customerName}</span>
                        <span>·</span>
                        <span className="font-mono font-bold text-amber-300">
                          {order.guests} guests
                        </span>
                        <span>·</span>
                        <span className="font-mono font-bold text-emerald-400">
                          {formatMoney(order.estimatedUsd, currency)}
                        </span>
                      </div>

                      {(advanceText || balanceText) && (
                        <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-mono font-bold">
                          {advanceText && (
                            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
                              Advance: {advanceText}
                            </span>
                          )}
                          {balanceText && (
                            <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-amber-300">
                              Balance: {balanceText}
                            </span>
                          )}
                        </div>
                      )}

                      {order.notes && (
                        <p className="mt-3 rounded-xl border border-neutral-700 bg-neutral-950/70 p-3 text-sm leading-relaxed text-neutral-200">
                          {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-800 pt-3">
                      <span className="rounded-lg bg-neutral-800 px-2.5 py-1.5 text-xs font-bold text-neutral-200">
                        Stage: {order.status}
                      </span>
                      {action && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => onUpdateStatus(order.id, action.nextStatus)}
                          className={`ml-auto inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold transition-colors disabled:opacity-50 ${action.colorClass}`}
                        >
                          {action.nextStatus === 'Out for Delivery' ? (
                            <Truck className="size-4" aria-hidden="true" />
                          ) : action.nextStatus === 'Preparing' ? (
                            <ChefHat className="size-4" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                          )}
                          {action.label}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
