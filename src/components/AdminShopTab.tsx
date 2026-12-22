import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  ImageOff,
  Loader2,
  MessageCircle,
  Search,
  Star,
  Store,
} from 'lucide-react';
import {
  CurrencyCode,
  ShopItemType,
  Vendor,
  VendorProduct,
  formatMoney,
} from '../data/vendors';
import {
  adminHideAllMenuItemsFromShop,
  adminUpdateProductShopStatus,
  updateVendorInCloud,
} from '../services/firestoreService';
import {
  ProductShopEligibility,
  formatPerGuestPriceLabel,
  getProductShopEligibility,
  getVendorShopVisibility,
  isLiveNonDemoVendor,
} from '../utils/shopVisibility';

interface AdminShopTabProps {
  vendors: Vendor[];
  currency: CurrencyCode;
  onPreviewVendor: (vendor: Vendor) => void;
  onToast: (message: string) => void;
}

interface AdminShopRow {
  key: string;
  vendor: Vendor;
  product: VendorProduct;
  eligibility: ProductShopEligibility;
}

type StatusFilter =
  | 'all'
  | 'shown'
  | 'hidden'
  | 'admin_hidden'
  | 'featured'
  | 'missing_photo_or_price';

type SubView = 'catalog' | 'missing_report';

export function AdminShopTab({
  vendors,
  currency,
  onPreviewVendor,
  onToast,
}: AdminShopTabProps) {
  const [subView, setSubView] = useState<SubView>('catalog');
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [itemTypeFilter, setItemTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Inline reason editor when hiding an item from Shop
  const [hidingKey, setHidingKey] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState('');
  const [copiedVendorId, setCopiedVendorId] = useState<string | null>(null);

  const liveVendors = useMemo(
    () => vendors.filter((v) => !v.isDemo),
    [vendors]
  );

  const allRows = useMemo<AdminShopRow[]>(() => {
    const list: AdminShopRow[] = [];
    for (const vendor of liveVendors) {
      const products = Array.isArray(vendor.products) ? vendor.products : [];
      for (const product of products) {
        if (!product) continue;
        const eligibility = getProductShopEligibility(vendor, product);
        list.push({
          key: `${vendor.id}:${product.id}`,
          vendor,
          product,
          eligibility,
        });
      }
    }
    return list;
  }, [liveVendors]);

  const stats = useMemo(() => {
    let shown = 0;
    let adminHidden = 0;
    let featured = 0;
    let missingPhotoOrPrice = 0;
    const shownStoreIds = new Set<string>();
    for (const r of allRows) {
      if (r.eligibility.shownInShop) {
        shown += 1;
        shownStoreIds.add(r.vendor.id);
      }
      if (r.eligibility.adminHidden) adminHidden += 1;
      if (r.eligibility.adminFeatured) featured += 1;
      if (r.eligibility.photoStatus !== 'real' || r.eligibility.priceStatus !== 'real') {
        missingPhotoOrPrice += 1;
      }
    }
    return {
      total: allRows.length,
      shown,
      shownStores: shownStoreIds.size,
      hidden: allRows.length - shown,
      adminHidden,
      featured,
      missingPhotoOrPrice,
    };
  }, [allRows]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const v of liveVendors) {
      if (v.category) set.add(v.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [liveVendors]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (vendorFilter !== 'all' && row.vendor.id !== vendorFilter) return false;
      if (categoryFilter !== 'all' && row.vendor.category !== categoryFilter) return false;
      if (itemTypeFilter !== 'all' && row.eligibility.itemType !== itemTypeFilter) return false;

      if (statusFilter === 'shown' && !row.eligibility.shownInShop) return false;
      if (statusFilter === 'hidden' && row.eligibility.shownInShop) return false;
      if (statusFilter === 'admin_hidden' && !row.eligibility.adminHidden) return false;
      if (statusFilter === 'featured' && !row.eligibility.adminFeatured) return false;
      if (
        statusFilter === 'missing_photo_or_price' &&
        row.eligibility.photoStatus === 'real' &&
        row.eligibility.priceStatus === 'real'
      ) {
        return false;
      }

      if (q) {
        const hay = `${row.product.name} ${row.vendor.name} ${row.vendor.category} ${row.product.serves || ''} ${row.eligibility.adminHiddenReason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, search, vendorFilter, categoryFilter, itemTypeFilter, statusFilter]);

  // Missing Photo / Price Report grouped by vendor
  const missingReportGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        vendor: Vendor;
        items: AdminShopRow[];
        missingPhotoCount: number;
        missingPriceCount: number;
      }
    >();

    for (const row of allRows) {
      if (!isLiveNonDemoVendor(row.vendor)) continue;
      const missingPhoto = row.eligibility.photoStatus !== 'real';
      const missingPrice = row.eligibility.priceStatus !== 'real';
      if (!missingPhoto && !missingPrice) continue;

      let group = map.get(row.vendor.id);
      if (!group) {
        group = {
          vendor: row.vendor,
          items: [],
          missingPhotoCount: 0,
          missingPriceCount: 0,
        };
        map.set(row.vendor.id, group);
      }
      group.items.push(row);
      if (missingPhoto) group.missingPhotoCount += 1;
      if (missingPrice) group.missingPriceCount += 1;
    }

    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [allRows]);

  const handleHideWithReason = async (row: AdminShopRow) => {
    const trimmed = hideReason.trim();
    if (!trimmed) {
      onToast('Please enter a short reason before hiding this item.');
      return;
    }
    setBusyKey(row.key);
    try {
      await adminUpdateProductShopStatus(row.vendor.id, row.product.id, {
        adminHiddenFromShop: true,
        adminHiddenReason: trimmed,
      });
      setHidingKey(null);
      setHideReason('');
      onToast(`Hidden "${row.product.name}" from the Shop (logged in audit log).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not hide item.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnhide = async (row: AdminShopRow) => {
    setBusyKey(row.key);
    try {
      await adminUpdateProductShopStatus(row.vendor.id, row.product.id, {
        adminHiddenFromShop: false,
      });
      onToast(`Removed admin hide on "${row.product.name}" (logged in audit log).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not unhide item.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleFeatured = async (row: AdminShopRow) => {
    setBusyKey(row.key);
    try {
      const next = !row.eligibility.adminFeatured;
      await adminUpdateProductShopStatus(row.vendor.id, row.product.id, {
        adminFeaturedInShop: next,
      });
      onToast(
        next
          ? `Featured "${row.product.name}" in the Shop (logged in audit log).`
          : `Unfeatured "${row.product.name}" in the Shop (logged in audit log).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update featured state.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleShowInShop = async (row: AdminShopRow) => {
    setBusyKey(row.key);
    try {
      const next = !row.eligibility.effectiveShowInShop;
      await adminUpdateProductShopStatus(row.vendor.id, row.product.id, {
        showInShop: next,
        itemType: row.eligibility.itemType,
      });
      onToast(
        next
          ? `Set Show in Shop ON for "${row.product.name}" (logged in audit log).`
          : `Set Show in Shop OFF for "${row.product.name}" (logged in audit log).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update Show in Shop.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleChangeItemType = async (row: AdminShopRow, nextType: ShopItemType) => {
    setBusyKey(row.key);
    try {
      await adminUpdateProductShopStatus(row.vendor.id, row.product.id, {
        itemType: nextType,
        ...(nextType === 'menu_item' ? { showInShop: false } : {}),
      });
      onToast(`Updated "${row.product.name}" type to ${nextType} (logged in audit log).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update item type.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleVendorShopVisibility = async (vendor: Vendor) => {
    setBusyKey(`vendor:${vendor.id}`);
    try {
      const next = getVendorShopVisibility(vendor) === 'hide_all' ? 'selected_items' : 'hide_all';
      await updateVendorInCloud(vendor.id, { shopVisibility: next });
      onToast(
        next === 'hide_all'
          ? `Hidden all products of ${vendor.name} from the Shop (logged in audit log).`
          : `Enabled Shop visibility for ${vendor.name} (logged in audit log).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update store Shop visibility.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkHideMenuItems = async () => {
    setBulkBusy(true);
    try {
      const res = await adminHideAllMenuItemsFromShop();
      setBulkConfirming(false);
      onToast(
        res.updatedItemsCount > 0
          ? `Hidden ${res.updatedItemsCount} menu item(s) across ${res.updatedVendorsCount} store(s) from the Shop (logged in audit log).`
          : 'All menu items are already hidden from the Shop.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bulk hide failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const buildVendorWhatsAppMessage = (group: {
    vendor: Vendor;
    items: AdminShopRow[];
  }) => {
    const sampleNames = group.items
      .slice(0, 8)
      .map((r) => {
        const missingParts: string[] = [];
        if (r.eligibility.photoStatus !== 'real') missingParts.push('real photo');
        if (r.eligibility.priceStatus !== 'real') missingParts.push('price');
        return `- ${r.product.name} (needs ${missingParts.join(' & ')})`;
      })
      .join('\n');
    const extraLine =
      group.items.length > 8
        ? `\n...and ${group.items.length - 8} more item(s).`
        : '';

    return [
      `Hi ${group.vendor.name} team,`,
      ``,
      `We are featuring real-photo products on the FindMyBites Shop so customers can discover and request quotes easily.`,
      `${group.items.length} of your item(s) are currently hidden from the Shop because they need a real product photo or price:`,
      sampleNames + extraLine,
      ``,
      `Please sign in to your FindMyBites Vendor Dashboard, add real photos and prices, and turn "Show this item in the Shop" ON for the items you want featured.`,
      `Store link: https://www.findmybites.com/v/${group.vendor.slug}`,
      ``,
      `Thank you! — Team FindMyBites`,
    ].join('\n');
  };

  const handleCopyWhatsAppMessage = (group: { vendor: Vendor; items: AdminShopRow[] }) => {
    const msg = buildVendorWhatsAppMessage(group);
    navigator.clipboard?.writeText(msg).catch(() => undefined);
    setCopiedVendorId(group.vendor.id);
    onToast(`Copied WhatsApp message for ${group.vendor.name}.`);
    window.setTimeout(() => {
      setCopiedVendorId((prev) => (prev === group.vendor.id ? null : prev));
    }, 2500);
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary KPIs */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-foreground">Shop Catalog &amp; Visibility</h3>
          <p className="text-xs text-muted-foreground">
            Control which vendor items appear in the Shop, hide or feature items, and review missing photos/prices. Every admin change is logged.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bulkConfirming ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs">
              <span className="font-semibold text-amber-900 dark:text-amber-200">
                Hide all menu items from Shop?
              </span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkHideMenuItems()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {bulkBusy && <Loader2 className="size-3 animate-spin" />}
                Confirm
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setBulkConfirming(false)}
                className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBulkConfirming(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-500/20 dark:text-amber-200"
            >
              <EyeOff className="size-3.5" aria-hidden="true" />
              Hide all menu items from Shop
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[11px] font-semibold text-muted-foreground">Shown in Shop</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
            {stats.shown}
          </p>
          <p className="text-[10px] text-muted-foreground">across {stats.shownStores} store(s)</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[11px] font-semibold text-muted-foreground">Total Live Items</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-foreground">
            {stats.total}
          </p>
          <p className="text-[10px] text-muted-foreground">{stats.hidden} hidden / store-only</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[11px] font-semibold text-muted-foreground">Admin Hidden</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-rose-700 dark:text-rose-300">
            {stats.adminHidden}
          </p>
          <p className="text-[10px] text-muted-foreground">moderated with reason</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[11px] font-semibold text-muted-foreground">Admin Featured</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-brand">
            {stats.featured}
          </p>
          <p className="text-[10px] text-muted-foreground">boosted in Shop</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-[11px] font-semibold text-muted-foreground">Missing Photo / Price</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
            {stats.missingPhotoOrPrice}
          </p>
          <p className="text-[10px] text-muted-foreground">across {missingReportGroups.length} store(s)</p>
        </div>
      </div>

      {/* Sub-view Switch */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setSubView('catalog')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
            subView === 'catalog'
              ? 'bg-brand text-brand-foreground'
              : 'border border-border bg-card text-foreground hover:border-brand'
          }`}
        >
          <Eye className="size-3.5" aria-hidden="true" />
          All Shop Items ({allRows.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('missing_report')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
            subView === 'missing_report'
              ? 'bg-brand text-brand-foreground'
              : 'border border-border bg-card text-foreground hover:border-brand'
          }`}
        >
          <ImageOff className="size-3.5" aria-hidden="true" />
          Missing Photo / Price Report ({missingReportGroups.length} stores)
        </button>
      </div>

      {subView === 'missing_report' ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Items hidden from the Shop because they have no photo, a placeholder/stock photo, or price ₹0 — grouped by store.
          </p>
          {missingReportGroups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
              Every active vendor product currently has a real photo and a real price.
            </div>
          ) : (
            missingReportGroups.map((group) => (
              <div
                key={group.vendor.id}
                className="rounded-2xl border border-border bg-card p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-extrabold text-foreground">
                        {group.vendor.name}
                      </h4>
                      <span className="rounded border border-border bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {group.vendor.category}
                      </span>
                      <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        {group.items.length} item{group.items.length === 1 ? '' : 's'} incomplete
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {group.missingPhotoCount} missing/placeholder photo · {group.missingPriceCount} missing price · WhatsApp +{group.vendor.whatsappNumber}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsAppMessage(group)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                    >
                      {copiedVendorId === group.vendor.id ? (
                        <>
                          <Check className="size-3.5" aria-hidden="true" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <MessageCircle className="size-3.5" aria-hidden="true" />
                          Copy WhatsApp message to vendor
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewVendor(group.vendor)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                    >
                      <Store className="size-3.5" aria-hidden="true" />
                      Store
                    </button>
                  </div>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate font-semibold text-foreground">
                        {item.product.name}
                      </span>
                      <span className="shrink-0 font-semibold text-amber-700 dark:text-amber-300">
                        {[
                          item.eligibility.photoStatus === 'missing'
                            ? 'No photo'
                            : item.eligibility.photoStatus === 'placeholder'
                              ? 'Stock photo'
                              : '',
                          item.eligibility.priceStatus === 'missing'
                            ? 'Price ₹0'
                            : item.eligibility.priceStatus === 'unconfirmed'
                              ? 'Price unconfirmed'
                              : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, vendor, category, or reason..."
                className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by vendor"
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            >
              <option value="all">All vendors ({liveVendors.length})</option>
              {liveVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.products.length})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by item type"
              value={itemTypeFilter}
              onChange={(e) => setItemTypeFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            >
              <option value="all">All item types</option>
              <option value="product">Product</option>
              <option value="menu_item">Menu item</option>
              <option value="package">Package</option>
            </select>

            <select
              aria-label="Filter by Shop status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            >
              <option value="all">All statuses</option>
              <option value="shown">Shown in Shop ({stats.shown})</option>
              <option value="hidden">Hidden / Store only ({stats.hidden})</option>
              <option value="admin_hidden">Admin hidden ({stats.adminHidden})</option>
              <option value="featured">Featured ({stats.featured})</option>
              <option value="missing_photo_or_price">
                Missing photo / price ({stats.missingPhotoOrPrice})
              </option>
            </select>
          </div>

          <p className="text-[11px] font-semibold text-muted-foreground">
            Showing {filteredRows.length} of {allRows.length} item(s).
          </p>

          {/* Items List */}
          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
              No items match your current filters.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRows.slice(0, 150).map((row) => {
                const { vendor, product, eligibility } = row;
                const isBusy = busyKey === row.key || busyKey === `vendor:${vendor.id}`;
                const isHidingThis = hidingKey === row.key;
                const vendorVis = getVendorShopVisibility(vendor);
                const formattedPrice =
                  eligibility.effectivePriceUsd > 0
                    ? eligibility.isPerGuest
                      ? formatPerGuestPriceLabel(
                          formatMoney(eligibility.effectivePriceUsd, currency),
                          product
                        )
                      : formatMoney(eligibility.effectivePriceUsd, currency)
                    : '₹0 (Missing)';

                return (
                  <div
                    key={row.key}
                    className={`rounded-xl border p-3 text-xs transition-colors ${
                      eligibility.adminHidden
                        ? 'border-rose-500/35 bg-rose-500/5'
                        : eligibility.adminFeatured
                          ? 'border-brand/45 bg-brand-soft/15'
                          : 'border-border bg-card'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        {eligibility.photoStatus === 'real' ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            width={48}
                            height={48}
                            loading="lazy"
                            decoding="async"
                            className="size-12 shrink-0 rounded-lg border border-border object-cover"
                          />
                        ) : (
                          <div className="grid size-12 shrink-0 place-items-center rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                            <ImageOff className="size-4" aria-hidden="true" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-foreground">{product.name}</span>
                            {eligibility.shownInShop ? (
                              <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                In Shop
                              </span>
                            ) : (
                              <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                Not in Shop
                              </span>
                            )}
                            {eligibility.adminFeatured && (
                              <span className="inline-flex items-center gap-0.5 rounded border border-brand/40 bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                <Star className="size-2.5 fill-current" aria-hidden="true" />
                                Featured
                              </span>
                            )}
                            {eligibility.priceStatus === 'unconfirmed' && (
                              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                                Price unconfirmed
                              </span>
                            )}
                            {eligibility.adminHidden && (
                              <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                Admin Hidden
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => onPreviewVendor(vendor)}
                              className="cursor-pointer font-semibold text-foreground hover:text-brand hover:underline"
                            >
                              {vendor.name}
                            </button>
                            <span>·</span>
                            <span>{vendor.category}</span>
                            <span>·</span>
                            <span
                              className={`font-mono font-semibold ${
                                eligibility.priceStatus === 'missing'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : eligibility.priceStatus === 'unconfirmed'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-foreground'
                              }`}
                            >
                              {formattedPrice}
                            </span>
                            <span>·</span>
                            <span
                              className={
                                eligibility.photoStatus === 'real'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'font-semibold text-amber-700 dark:text-amber-300'
                              }
                            >
                              {eligibility.photoStatus === 'real'
                                ? 'Real photo'
                                : eligibility.photoStatus === 'placeholder'
                                  ? 'Stock / placeholder photo'
                                  : 'No photo'}
                            </span>
                            {vendorVis === 'hide_all' && (
                              <span className="font-semibold text-amber-700 dark:text-amber-300">
                                · Store hidden from Shop
                              </span>
                            )}
                          </div>

                          {eligibility.reasons.length > 0 && (
                            <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                              <AlertTriangle className="size-3 shrink-0 text-amber-600" aria-hidden="true" />
                              {eligibility.reasons.join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Admin Controls */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`Item type for ${product.name}`}
                          disabled={isBusy}
                          value={eligibility.itemType}
                          onChange={(e) =>
                            void handleChangeItemType(row, e.target.value as ShopItemType)
                          }
                          className="min-h-[44px] rounded-md border border-border bg-background px-2 text-xs font-semibold text-foreground sm:min-h-[28px] sm:px-1.5 sm:text-[11px]"
                        >
                          <option value="product">Product</option>
                          <option value="menu_item">Menu item</option>
                          <option value="package">Package</option>
                        </select>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleShowInShop(row)}
                          className={`min-h-[44px] cursor-pointer rounded-md border px-2.5 text-xs font-bold transition-colors disabled:opacity-50 sm:min-h-[28px] sm:px-2 sm:text-[11px] ${
                            eligibility.effectiveShowInShop
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                              : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-foreground'
                          }`}
                        >
                          {eligibility.effectiveShowInShop ? 'Show: ON' : 'Show: OFF'}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleFeatured(row)}
                          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-bold transition-colors disabled:opacity-50 sm:min-h-[28px] sm:px-2 sm:text-[11px] ${
                            eligibility.adminFeatured
                              ? 'border-brand bg-brand text-brand-foreground'
                              : 'border-border bg-background text-foreground hover:border-brand hover:text-brand'
                          }`}
                        >
                          <Star className="size-3" aria-hidden="true" />
                          {eligibility.adminFeatured ? 'Unfeature' : 'Feature'}
                        </button>

                        {eligibility.adminHidden ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnhide(row)}
                            className="min-h-[44px] cursor-pointer rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-200 sm:min-h-[28px] sm:px-2 sm:text-[11px]"
                          >
                            Unhide
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setHidingKey(isHidingThis ? null : row.key);
                              setHideReason('');
                            }}
                            className="min-h-[44px] cursor-pointer rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300 sm:min-h-[28px] sm:px-2 sm:text-[11px]"
                          >
                            Hide w/ reason
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleVendorShopVisibility(vendor)}
                          title="Toggle entire store Shop visibility"
                          className="min-h-[44px] cursor-pointer rounded-md border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-foreground disabled:opacity-50 sm:min-h-[28px] sm:px-2 sm:text-[10px]"
                        >
                          {vendorVis === 'hide_all' ? 'Show Store' : 'Hide Store'}
                        </button>
                      </div>
                    </div>

                    {isHidingThis && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
                        <input
                          type="text"
                          value={hideReason}
                          onChange={(e) => setHideReason(e.target.value)}
                          maxLength={200}
                          placeholder="Reason for hiding from Shop (e.g. blurry stock photo, duplicate, menu item)..."
                          className="min-w-[220px] flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !hideReason.trim()}
                          onClick={() => void handleHideWithReason(row)}
                          className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Confirm Hide
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHidingKey(null);
                            setHideReason('');
                          }}
                          className="cursor-pointer px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredRows.length > 150 && (
                <p className="py-2 text-center text-xs text-muted-foreground">
                  Showing first 150 matching items. Use vendor, category, or search filters to narrow down.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
