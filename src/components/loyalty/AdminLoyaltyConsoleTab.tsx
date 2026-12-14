import { FormEvent, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  Flag,
  IndianRupee,
  LifeBuoy,
  Loader2,
  Plus,
  Printer,
  Save,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import type { Vendor } from '../../data/vendors';
import type {
  BusinessSupportTicket,
  DirectoryListingReport,
  GrowthAddonDefinition,
  LoyaltyPlanId,
  YearlyPlanDefinition,
} from '../../data/loyalty';
import {
  adminCreatePromoCoupon,
  adminCreateResellerPartner,
  adminDeletePromoCoupon,
  adminLinkOutletToReseller,
  adminRecordResellerPayout,
  adminToggleOutletSpotlight,
  adminTogglePromoCoupon,
  adminUpdateDirectoryReport,
  adminUpdateSupportTicket,
  adminUpdateYearlyPricing,
  fetchAdminLoyaltyOverview,
  type AdminLoyaltyOverview,
} from '../../services/loyaltyService';
import { updateVendorInCloud } from '../../services/firestoreService';
import { printGstTaxInvoicePdf } from '../../utils/gstInvoicePrint';

interface AdminLoyaltyConsoleTabProps {
  adminUser: User;
  vendors: Vendor[];
  onToast: (msg: string) => void;
}

export function AdminLoyaltyConsoleTab({
  adminUser,
  vendors,
  onToast,
}: AdminLoyaltyConsoleTabProps) {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<AdminLoyaltyOverview | null>(null);
  const [planDrafts, setPlanDrafts] = useState<YearlyPlanDefinition[]>([]);
  const [addonDrafts, setAddonDrafts] = useState<GrowthAddonDefinition[]>([]);
  const [savingPricing, setSavingPricing] = useState(false);

  // Reseller Form
  const [resName, setResName] = useState('');
  const [resPhone, setResPhone] = useState('');
  const [resEmail, setResEmail] = useState('');
  const [resCity, setResCity] = useState('Hyderabad');
  const [resCommission, setResCommission] = useState(20);
  const [resCode, setResCode] = useState('');
  const [linkVendorIdByReseller, setLinkVendorIdByReseller] = useState<Record<string, string>>({});
  const [payoutAmtByReseller, setPayoutAmtByReseller] = useState<Record<string, number>>({});

  // Promo Coupon Form
  const [cpnCode, setCpnCode] = useState('');
  const [cpnDesc, setCpnDesc] = useState('Early Bird Launch Offer');
  const [cpnType, setCpnType] = useState<'percent' | 'fixed'>('percent');
  const [cpnVal, setCpnVal] = useState(25);
  const [cpnMaxUses, setCpnMaxUses] = useState('');
  const [cpnExpiry, setCpnExpiry] = useState('');

  // Support Ticket & Directory Report Reply Drafts
  const [ticketReplyDraft, setTicketReplyDraft] = useState<Record<string, string>>({});
  const [reportNoteDraft, setReportNoteDraft] = useState<Record<string, string>>({});

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await fetchAdminLoyaltyOverview(adminUser);
      setOverview(res);
      setPlanDrafts(res.plans);
      setAddonDrafts(res.addons);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load Super Admin loyalty console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const realFoodVendors = vendors.filter((v) => !v.isDemo && v.marketplace === 'food');

  const handleToggleSpotlight = async (vendor: Vendor, currentlyActive: boolean) => {
    try {
      await adminToggleOutletSpotlight(adminUser, vendor.id, {
        enabled: !currentlyActive,
        days: 14,
        vendorName: vendor.name,
      });
      onToast(
        !currentlyActive
          ? `${vendor.name} pinned with 14-Day Featured Spotlight on /discover!`
          : `Featured Spotlight removed from ${vendor.name}.`
      );
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not toggle spotlight.');
    }
  };

  const handleToggleVendorStatus = async (vendor: Vendor) => {
    const nextStatus = vendor.status === 'active' ? 'paused' : 'active';
    try {
      await updateVendorInCloud(vendor.id, { status: nextStatus });
      onToast(`${vendor.name} status updated to ${nextStatus}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update outlet status.');
    }
  };

  const handleSavePricing = async () => {
    setSavingPricing(true);
    try {
      await adminUpdateYearlyPricing(adminUser, {
        plans: planDrafts.map((p) => ({
          id: p.id as LoyaltyPlanId,
          priceInr: p.priceInr,
          maxOutlets: p.maxOutlets,
          featuredSpotlightDaysPerYear: p.featuredSpotlightDaysPerYear,
        })),
        addons: addonDrafts.map((a) => ({ id: a.id, priceInr: a.priceInr })),
      });
      onToast('Yearly plan & add-on pricing updated live!');
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update pricing.');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleCreateReseller = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminCreateResellerPartner(adminUser, {
        name: resName.trim(),
        phone: resPhone.trim(),
        email: resEmail.trim(),
        cityTerritory: resCity.trim(),
        commissionPct: resCommission,
        partnerCode: resCode.trim() || undefined,
      });
      setResName('');
      setResPhone('');
      setResEmail('');
      setResCode('');
      onToast(`Reseller partner created with code ${res.reseller.partnerCode}!`);
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create reseller partner.');
    }
  };

  const handleCreatePromoCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!cpnCode.trim()) return;
    try {
      const res = await adminCreatePromoCoupon(adminUser, {
        code: cpnCode.trim().toUpperCase(),
        description: cpnDesc.trim() || 'Yearly Plan Promo',
        discountType: cpnType,
        discountValue: cpnVal,
        maxUses: cpnMaxUses.trim() ? Number(cpnMaxUses) : null,
        expiresAtIso: cpnExpiry ? new Date(`${cpnExpiry}T23:59:59Z`).toISOString() : undefined,
      });
      setCpnCode('');
      setCpnMaxUses('');
      setCpnExpiry('');
      onToast(`Promo coupon ${res.coupon.code} created!`);
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create promo coupon.');
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    status: BusinessSupportTicket['status']
  ) => {
    try {
      await adminUpdateSupportTicket(adminUser, ticketId, {
        status,
        adminReply: ticketReplyDraft[ticketId]?.trim() || undefined,
      });
      onToast(`Support ticket updated (${status.replace('_', ' ')}).`);
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update support ticket.');
    }
  };

  const handleUpdateReport = async (
    reportId: string,
    status: DirectoryListingReport['status']
  ) => {
    try {
      await adminUpdateDirectoryReport(adminUser, reportId, {
        status,
        adminNote: reportNoteDraft[reportId]?.trim() || undefined,
      });
      onToast(`Listing report marked ${status.replace('_', ' ')}.`);
      await loadOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update listing report.');
    }
  };

  if (loading || !overview) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-10 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <span>Loading Super Admin Loyalty &amp; Revenue Console...</span>
      </div>
    );
  }

  const nowMs = Date.now();
  const outletById = new Map(overview.outlets.map((o) => [o.vendorId, o]));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Wallet Diners</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
            {overview.metrics.totalWalletDiners.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Active Featured Spotlights</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-brand tabular-nums">
            {overview.metrics.activeSpotlights}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Issued Digital Gift Cards</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
            {overview.metrics.totalGiftCards}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total GST Plan Revenue</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            ₹{overview.metrics.totalGstRevenueInr.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* 1. Food Outlets Approval, Suspension & 14-Day Featured Spotlight Boosts */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Food Outlets &amp; 14-Day Featured Spotlight Boosts ({realFoodVendors.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Approve/suspend real food outlets or pin any outlet to the top of /discover for 14 days
            </p>
          </div>
          <Store className="size-4 text-brand" aria-hidden="true" />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-3">Outlet</th>
                <th className="py-2 pr-3">City / Area</th>
                <th className="py-2 pr-3">Plan</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {realFoodVendors.map((v) => {
                const cfg = outletById.get(v.id);
                const isFeatured = Boolean(
                  cfg?.featuredUntilIso && Date.parse(cfg.featuredUntilIso) > nowMs
                );
                return (
                  <tr key={v.id} className="border-b border-border/60">
                    <td className="py-2.5 pr-3 font-semibold text-foreground">{v.name}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {v.area ? `${v.area}, ` : ''}{v.city}
                    </td>
                    <td className="py-2.5 pr-3 capitalize">{cfg?.planId || 'launchpad'}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-semibold capitalize ${
                          v.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {v.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleSpotlight(v, isFeatured)}
                          className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap ${
                            isFeatured
                              ? 'border-brand bg-brand text-brand-foreground'
                              : 'border-border bg-background text-foreground hover:border-brand'
                          }`}
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          <span>{isFeatured ? 'Spotlight Active' : '14d Spotlight'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleVendorStatus(v)}
                          className="min-h-[32px] cursor-pointer rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:border-brand whitespace-nowrap"
                        >
                          {v.status === 'active' ? 'Suspend' : 'Approve'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Inline Yearly Plan & Add-On Pricing Editor */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Edit Yearly Plan &amp; Add-On Pricing Inline
            </h3>
            <p className="text-xs text-muted-foreground">
              Updates pricing immediately across the landing page, /how-it-works, and Business checkout
            </p>
          </div>
          <button
            type="button"
            disabled={savingPricing}
            onClick={handleSavePricing}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
          >
            <Save className="size-3.5" aria-hidden="true" />
            <span>{savingPricing ? 'Saving...' : 'Save Pricing'}</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {planDrafts.map((plan, idx) => (
            <div key={plan.id} className="space-y-2 rounded-xl border border-border bg-background p-3.5">
              <p className="text-xs font-bold text-foreground">{plan.name}</p>
              <div>
                <label className="block text-[10px] text-muted-foreground">Yearly Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={plan.priceInr}
                  onChange={(e) => {
                    const next = [...planDrafts];
                    next[idx] = { ...plan, priceInr: Number(e.target.value) };
                    setPlanDrafts(next);
                  }}
                  className="mt-0.5 h-8 w-full rounded-lg border border-input bg-card px-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-muted-foreground">Max Outlets</label>
                  <input
                    type="number"
                    min={1}
                    value={plan.maxOutlets}
                    onChange={(e) => {
                      const next = [...planDrafts];
                      next[idx] = { ...plan, maxOutlets: Number(e.target.value) };
                      setPlanDrafts(next);
                    }}
                    className="mt-0.5 h-8 w-full rounded-lg border border-input bg-card px-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-foreground">Spotlight Days</label>
                  <input
                    type="number"
                    min={0}
                    value={plan.featuredSpotlightDaysPerYear}
                    onChange={(e) => {
                      const next = [...planDrafts];
                      next[idx] = { ...plan, featuredSpotlightDaysPerYear: Number(e.target.value) };
                      setPlanDrafts(next);
                    }}
                    className="mt-0.5 h-8 w-full rounded-lg border border-input bg-card px-2 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {addonDrafts.map((addon, idx) => (
            <div key={addon.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2">
              <span className="text-xs font-medium text-foreground truncate">{addon.name}</span>
              <input
                type="number"
                min={0}
                value={addon.priceInr}
                onChange={(e) => {
                  const next = [...addonDrafts];
                  next[idx] = { ...addon, priceInr: Number(e.target.value) };
                  setAddonDrafts(next);
                }}
                className="h-8 w-20 rounded-lg border border-input bg-card px-2 font-mono text-xs text-right tabular-nums"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 3. GST Tax Invoices & Renewal Watchlist */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-7">
          <div className="flex items-center gap-2">
            <IndianRupee className="size-4 text-brand" aria-hidden="true" />
            <h3 className="text-sm font-bold text-foreground">
              All GST Tax Invoices ({overview.invoices.length})
            </h3>
          </div>
          {overview.invoices.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No GST invoices issued yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {overview.invoices.slice(0, 15).map((inv) => (
                <div key={inv.invoiceNumber} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs">
                  <div>
                    <p className="font-mono font-bold text-foreground">
                      {inv.invoiceNumber} · {inv.vendorName}
                    </p>
                    <p className="text-muted-foreground">
                      {inv.itemDescription} · ₹{inv.totalInr.toLocaleString('en-IN')} ({inv.vendorState})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => printGstTaxInvoicePdf(inv)}
                    className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold hover:border-brand"
                  >
                    <Printer className="size-3.5" aria-hidden="true" />
                    <span>PDF</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-amber-500" aria-hidden="true" />
            <h3 className="text-sm font-bold text-foreground">
              Renewal Watchlist ({overview.renewalWatchlist.length})
            </h3>
          </div>
          {overview.renewalWatchlist.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No active yearly subscriptions expiring soon.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {overview.renewalWatchlist.map((r) => (
                <div key={r.vendorId} className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs">
                  <div>
                    <p className="font-semibold text-foreground">{r.vendorName}</p>
                    <p className="text-muted-foreground capitalize">{r.planId} plan</p>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      r.daysRemaining <= 30 ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    {r.daysRemaining}d left
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. City Sales Agent / Reseller Partner Portal */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-brand" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">
            City Sales Agent / Reseller Partner Portal ({overview.resellers.length})
          </h3>
        </div>

        <form onSubmit={handleCreateReseller} className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="text"
            required
            value={resName}
            onChange={(e) => setResName(e.target.value)}
            placeholder="Partner Name"
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
          />
          <input
            type="tel"
            value={resPhone}
            onChange={(e) => setResPhone(e.target.value)}
            placeholder="Phone"
            className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
          />
          <input
            type="email"
            value={resEmail}
            onChange={(e) => setResEmail(e.target.value)}
            placeholder="Email"
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
          />
          <input
            type="text"
            required
            value={resCity}
            onChange={(e) => setResCity(e.target.value)}
            placeholder="City Territory"
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
          />
          <input
            type="number"
            min={1}
            max={50}
            value={resCommission}
            onChange={(e) => setResCommission(Number(e.target.value))}
            placeholder="Commission %"
            className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
          />
          <button
            type="submit"
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg bg-brand px-3 text-xs font-semibold text-brand-foreground hover:bg-brand-hover"
          >
            <Plus className="size-3.5" />
            <span>Add Agent</span>
          </button>
        </form>

        <div className="mt-4 space-y-3">
          {overview.resellers.map((r) => {
            const pendingInr = Math.max(0, r.totalEarnedInr - r.totalPaidInr);
            return (
              <div key={r.id} className="rounded-xl border border-border bg-background p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-foreground">
                      {r.name} · <span className="font-mono text-brand">{r.partnerCode}</span>
                    </p>
                    <p className="text-muted-foreground">
                      Territory: {r.cityTerritory} · Commission: {r.commissionPct}% · Onboarded:{' '}
                      <strong className="text-foreground">{r.onboardedVendorIds.length} outlets</strong>
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="font-bold text-foreground">
                      Earned: ₹{r.totalEarnedInr.toLocaleString('en-IN')} · Paid: ₹
                      {r.totalPaidInr.toLocaleString('en-IN')}
                    </p>
                    <p className="text-emerald-600 dark:text-emerald-400">
                      Balance Due: ₹{pendingInr.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <select
                    value={linkVendorIdByReseller[r.id] || ''}
                    onChange={(e) =>
                      setLinkVendorIdByReseller((p) => ({ ...p, [r.id]: e.target.value }))
                    }
                    className="h-8 rounded-lg border border-input bg-card px-2 text-xs"
                  >
                    <option value="">Link onboarded outlet...</option>
                    {realFoodVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.city})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const vid = linkVendorIdByReseller[r.id];
                      if (!vid) return;
                      await adminLinkOutletToReseller(adminUser, r.id, vid);
                      onToast('Outlet linked to sales agent!');
                      await loadOverview();
                    }}
                    className="h-8 cursor-pointer rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:border-brand"
                  >
                    Link Outlet
                  </button>

                  <input
                    type="number"
                    min={1}
                    placeholder="Payout ₹"
                    value={payoutAmtByReseller[r.id] || ''}
                    onChange={(e) =>
                      setPayoutAmtByReseller((p) => ({ ...p, [r.id]: Number(e.target.value) }))
                    }
                    className="ml-auto h-8 w-24 rounded-lg border border-input bg-card px-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const amt = payoutAmtByReseller[r.id] || 0;
                      if (amt <= 0) return;
                      await adminRecordResellerPayout(adminUser, r.id, {
                        amountInr: amt,
                        reference: `UTR-${Date.now()}`,
                      });
                      setPayoutAmtByReseller((p) => ({ ...p, [r.id]: 0 }));
                      onToast(`Recorded ₹${amt} payout for ${r.name}!`);
                      await loadOverview();
                    }}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="size-3.5" />
                    <span>Record Payout</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Promotional Subscription Coupons */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Promotional Subscription Coupons ({(overview.promoCoupons || []).length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Create discount codes for yearly plans — validated strictly on the server during checkout
            </p>
          </div>
          <Tag className="size-4 text-brand" aria-hidden="true" />
        </div>

        <form onSubmit={handleCreatePromoCoupon} className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="text"
            required
            value={cpnCode}
            onChange={(e) => setCpnCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            placeholder="Code (e.g. LAUNCH25)"
            className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs uppercase"
          />
          <input
            type="text"
            value={cpnDesc}
            onChange={(e) => setCpnDesc(e.target.value)}
            placeholder="Description"
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
          />
          <select
            value={cpnType}
            onChange={(e) => setCpnType(e.target.value as 'percent' | 'fixed')}
            className="h-9 rounded-lg border border-input bg-background px-2 text-xs"
          >
            <option value="percent">% Off</option>
            <option value="fixed">Fixed ₹ Off</option>
          </select>
          <input
            type="number"
            min={1}
            max={cpnType === 'percent' ? 95 : 50000}
            value={cpnVal}
            onChange={(e) => setCpnVal(Number(e.target.value))}
            placeholder={cpnType === 'percent' ? 'Percent' : '₹ Amount'}
            className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
          />
          <input
            type="number"
            min={1}
            value={cpnMaxUses}
            onChange={(e) => setCpnMaxUses(e.target.value)}
            placeholder="Max uses (∞)"
            className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
          />
          <button
            type="submit"
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg bg-brand px-3 text-xs font-semibold text-brand-foreground hover:bg-brand-hover"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Create Coupon</span>
          </button>
        </form>

        {(overview.promoCoupons || []).length > 0 && (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(overview.promoCoupons || []).map((cpn) => (
              <div
                key={cpn.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background p-3.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-extrabold text-brand">
                    {cpn.code}{' '}
                    <span className="font-sans font-semibold text-foreground">
                      ({cpn.discountType === 'percent' ? `${cpn.discountValue}% OFF` : `₹${cpn.discountValue} OFF`})
                    </span>
                  </p>
                  <p className="mt-0.5 text-muted-foreground">{cpn.description}</p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    Used: {cpn.usedCount} / {cpn.maxUses ?? '∞'} ·{' '}
                    <span className={cpn.active ? 'text-emerald-600' : 'text-amber-600'}>
                      {cpn.active ? 'ACTIVE' : 'PAUSED'}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await adminTogglePromoCoupon(adminUser, cpn.id, !cpn.active);
                      onToast(`Coupon ${cpn.code} ${cpn.active ? 'paused' : 'activated'}.`);
                      await loadOverview();
                    }}
                    className="h-7 cursor-pointer rounded-lg border border-border bg-card px-2 text-[11px] font-semibold hover:border-brand"
                  >
                    {cpn.active ? 'Pause' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminDeletePromoCoupon(adminUser, cpn.id);
                      onToast(`Deleted coupon ${cpn.code}.`);
                      await loadOverview();
                    }}
                    aria-label={`Delete coupon ${cpn.code}`}
                    className="grid size-7 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Business Support Tickets & Directory Listing Reports Moderation */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Support Tickets */}
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LifeBuoy className="size-4 text-brand" aria-hidden="true" />
              <h3 className="text-sm font-bold text-foreground">
                Business Support Tickets ({overview.metrics.openSupportTickets ?? 0} open)
              </h3>
            </div>
          </div>

          {(overview.supportTickets || []).length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No support tickets submitted by outlets yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {(overview.supportTickets || []).slice(0, 12).map((tkt) => (
                <div
                  key={tkt.id}
                  className="rounded-xl border border-border bg-background p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-foreground">
                      {tkt.vendorName} · {tkt.subject}
                    </p>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase ${
                        tkt.status === 'resolved'
                          ? 'text-emerald-600'
                          : tkt.priority === 'high'
                            ? 'text-rose-600'
                            : 'text-amber-600'
                      }`}
                    >
                      {tkt.priority === 'high' ? 'HIGH · ' : ''}
                      {tkt.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{tkt.message}</p>
                  {tkt.adminReply && (
                    <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Reply: {tkt.adminReply}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={ticketReplyDraft[tkt.id] ?? tkt.adminReply ?? ''}
                      onChange={(e) =>
                        setTicketReplyDraft((p) => ({ ...p, [tkt.id]: e.target.value }))
                      }
                      placeholder="Write reply for business owner..."
                      className="h-8 flex-1 min-w-[160px] rounded-lg border border-input bg-card px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateTicket(tkt.id, 'in_progress')}
                      className="h-8 cursor-pointer rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold hover:border-brand"
                    >
                      In Progress
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateTicket(tkt.id, 'resolved')}
                      className="h-8 cursor-pointer rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Directory Listing Abuse Reports */}
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flag className="size-4 text-amber-500" aria-hidden="true" />
              <h3 className="text-sm font-bold text-foreground">
                Directory Listing Reports ({overview.metrics.openDirectoryReports ?? 0} open)
              </h3>
            </div>
          </div>

          {(overview.directoryReports || []).length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No diner listing reports in the moderation queue.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {(overview.directoryReports || []).slice(0, 12).map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-border bg-background p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-foreground">
                      {rep.vendorName}{' '}
                      <span className="font-normal text-muted-foreground">
                        ({rep.reason.replace(/_/g, ' ')})
                      </span>
                    </p>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase ${
                        rep.status === 'open'
                          ? 'text-amber-600'
                          : rep.status === 'action_taken'
                            ? 'text-emerald-600'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {rep.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{rep.details}</p>
                  {rep.reporterContact && (
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Reporter: {rep.reporterContact}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={reportNoteDraft[rep.id] ?? rep.adminNote ?? ''}
                      onChange={(e) =>
                        setReportNoteDraft((p) => ({ ...p, [rep.id]: e.target.value }))
                      }
                      placeholder="Moderation note..."
                      className="h-8 flex-1 min-w-[140px] rounded-lg border border-input bg-card px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateReport(rep.id, 'action_taken')}
                      className="h-8 cursor-pointer rounded-lg bg-brand px-2.5 text-[11px] font-semibold text-brand-foreground hover:bg-brand-hover"
                    >
                      Action Taken
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateReport(rep.id, 'dismissed')}
                      className="h-8 cursor-pointer rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
