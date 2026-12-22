import { BookingEnquiry, CURRENCIES, CurrencyCode, usdToLocal } from '../data/vendors';

export interface VendorSalesSummary {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  dueTodayCount: number;
  totalRevenueLocal: number;
  completedRevenueLocal: number;
  uniqueCustomerCount: number;
}

export interface VendorCustomerSummaryRow {
  customerName: string;
  customerContact: string;
  orderCount: number;
  totalSpentLocal: number;
  lastOrderDate: string;
  storesOrderedFrom: string;
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection (=, +, -, @).
 */
export function escapeCsvCell(raw: unknown): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeOrderEventDate(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalIsoDate(parsed);
  }
  return '';
}

export function computeVendorSalesSummary(
  orders: BookingEnquiry[],
  currency: CurrencyCode,
  todayIso: string = getLocalIsoDate()
): VendorSalesSummary {
  let activeOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let dueTodayCount = 0;
  let totalRevenueLocal = 0;
  let completedRevenueLocal = 0;
  const customerKeys = new Set<string>();

  for (const order of orders) {
    const localAmount = usdToLocal(order.estimatedUsd || 0, currency);
    const contactKey = (order.customerEmail || order.customerName || order.id)
      .trim()
      .toLowerCase();
    if (contactKey) customerKeys.add(contactKey);

    if (order.status === 'Cancelled') {
      cancelledOrders += 1;
      continue;
    }

    totalRevenueLocal += localAmount;
    if (order.status === 'Completed') {
      completedOrders += 1;
      completedRevenueLocal += localAmount;
    } else {
      activeOrders += 1;
      if (normalizeOrderEventDate(order.eventDate) === todayIso) {
        dueTodayCount += 1;
      }
    }
  }

  return {
    totalOrders: orders.length,
    activeOrders,
    completedOrders,
    cancelledOrders,
    dueTodayCount,
    totalRevenueLocal,
    completedRevenueLocal,
    uniqueCustomerCount: customerKeys.size,
  };
}

export function buildCustomerSummaryRows(
  orders: BookingEnquiry[],
  currency: CurrencyCode
): VendorCustomerSummaryRow[] {
  const map = new Map<
    string,
    {
      customerName: string;
      customerContact: string;
      orderCount: number;
      totalSpentLocal: number;
      lastOrderDate: string;
      stores: Set<string>;
    }
  >();

  for (const order of orders) {
    const contact = (order.customerEmail || '').trim();
    const name = (order.customerName || 'Customer').trim();
    const key = (contact || name).toLowerCase();
    if (!key) continue;

    const amount = order.status === 'Cancelled' ? 0 : usdToLocal(order.estimatedUsd || 0, currency);
    const eventIso = normalizeOrderEventDate(order.eventDate) || normalizeOrderEventDate(order.createdAt);

    const existing = map.get(key);
    if (existing) {
      existing.orderCount += 1;
      existing.totalSpentLocal += amount;
      if (eventIso && (!existing.lastOrderDate || eventIso > existing.lastOrderDate)) {
        existing.lastOrderDate = eventIso;
      }
      if (order.vendorName) existing.stores.add(order.vendorName);
    } else {
      map.set(key, {
        customerName: name,
        customerContact: contact || '—',
        orderCount: 1,
        totalSpentLocal: amount,
        lastOrderDate: eventIso || order.eventDate || '',
        stores: new Set(order.vendorName ? [order.vendorName] : []),
      });
    }
  }

  return Array.from(map.values())
    .map((entry) => ({
      customerName: entry.customerName,
      customerContact: entry.customerContact,
      orderCount: entry.orderCount,
      totalSpentLocal: entry.totalSpentLocal,
      lastOrderDate: entry.lastOrderDate,
      storesOrderedFrom: Array.from(entry.stores).join(' / '),
    }))
    .sort((a, b) => b.totalSpentLocal - a.totalSpentLocal || b.orderCount - a.orderCount);
}

export function buildOrdersCsv(orders: BookingEnquiry[], currency: CurrencyCode): string {
  const curCode = CURRENCIES[currency]?.code || 'INR';
  const header = [
    'Order Reference',
    'Status',
    'Store Name',
    'Event / Delivery Date',
    'Customer Name',
    'Customer Contact',
    'Items / Package',
    'Guests',
    `Estimated Total (${curCode})`,
    'Notes',
    'Created At',
  ];
  const rows = orders.map((o) => [
    o.reference,
    o.status,
    o.vendorName,
    o.eventDate,
    o.customerName,
    o.customerEmail,
    o.packageName,
    o.guests,
    usdToLocal(o.estimatedUsd || 0, currency),
    o.notes || '',
    o.createdAt,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildCustomersCsv(orders: BookingEnquiry[], currency: CurrencyCode): string {
  const curCode = CURRENCIES[currency]?.code || 'INR';
  const rows = buildCustomerSummaryRows(orders, currency);
  const header = [
    'Customer Name',
    'Contact (Email / Phone)',
    'Total Orders',
    `Total Spent (${curCode})`,
    'Last Order Date',
    'Stores Ordered From',
  ];
  return [
    header,
    ...rows.map((r) => [
      r.customerName,
      r.customerContact,
      r.orderCount,
      r.totalSpentLocal,
      r.lastOrderDate,
      r.storesOrderedFrom,
    ]),
  ]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
