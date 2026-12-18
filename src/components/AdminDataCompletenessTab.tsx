import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Search,
  XCircle,
} from 'lucide-react';
import { Vendor } from '../data/vendors';
import {
  computeVendorCompleteness,
  isBoilerplateDescription,
} from '../utils/vendorCatalogRules';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import { formatUtmBadgeLabel } from '../utils/utmAttribution';

interface AdminDataCompletenessTabProps {
  vendors: Vendor[];
  onEditVendor: (vendor: Vendor) => void;
  onPreviewVendor: (vendor: Vendor) => void;
}

export function AdminDataCompletenessTab({
  vendors,
  onEditVendor,
  onPreviewVendor,
}: AdminDataCompletenessTabProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'incomplete' | 'complete'>('all');

  const rows = useMemo(() => {
    const activeNonDemo = vendors.filter(
      (v) => !v.isDemo && v.status !== 'paused' && v.status !== 'pending_review'
    );
    return activeNonDemo
      .map((vendor) => ({
        vendor,
        report: computeVendorCompleteness(vendor),
        hasBoilerplate: isBoilerplateDescription(vendor.description),
      }))
      .sort((a, b) => a.report.percent - b.report.percent || a.vendor.name.localeCompare(b.vendor.name));
  }, [vendors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(({ vendor, report }) => {
      if (filterMode === 'incomplete' && report.missing.length === 0) return false;
      if (filterMode === 'complete' && report.missing.length > 0) return false;
      if (!q) return true;
      const utmLabel = (formatUtmBadgeLabel(vendor.utmAttribution) || '').toLowerCase();
      return (
        vendor.name.toLowerCase().includes(q) ||
        vendor.city.toLowerCase().includes(q) ||
        vendor.area.toLowerCase().includes(q) ||
        vendor.category.toLowerCase().includes(q) ||
        utmLabel.includes(q) ||
        report.missing.some((m) => m.label.toLowerCase().includes(q))
      );
    });
  }, [rows, query, filterMode]);

  const summary = useMemo(() => {
    const total = rows.length;
    const fullyComplete = rows.filter((r) => r.report.missing.length === 0).length;
    const avgPercent =
      total > 0 ? Math.round(rows.reduce((sum, r) => sum + r.report.percent, 0) / total) : 0;
    const missingCounts = {
      serviceAreas: rows.filter((r) => r.report.missing.some((m) => m.key === 'serviceAreas')).length,
      coordinates: rows.filter((r) => r.report.missing.some((m) => m.key === 'coordinates')).length,
      leadTime: rows.filter((r) => r.report.missing.some((m) => m.key === 'leadTime')).length,
      deliveryFee: rows.filter((r) => r.report.missing.some((m) => m.key === 'deliveryFee')).length,
      minOrder: rows.filter((r) => r.report.missing.some((m) => m.key === 'minOrder')).length,
      dietaryTags: rows.filter((r) => r.report.missing.some((m) => m.key === 'dietaryTags')).length,
      description: rows.filter((r) => r.report.missing.some((m) => m.key === 'description')).length,
    };
    return { total, fullyComplete, avgPercent, missingCounts };
  }, [rows]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-foreground">
              Vendor Data Completeness Checklist
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Track missing real data for every active storefront. Never fabricate or auto-fill
              unconfirmed delivery areas, fees, lead times, or eggless claims — confirm directly
              with each vendor before saving.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-foreground">
                {summary.fullyComplete}/{summary.total}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                100% Complete
              </p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-soft px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-brand">{summary.avgPercent}%</p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-brand">
                Avg Score
              </p>
            </div>
          </div>
        </div>

        {/* Missing Field Counters */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {(
            [
              { label: 'Delivery Areas', count: summary.missingCounts.serviceAreas },
              { label: 'Exact Map Pin', count: summary.missingCounts.coordinates },
              { label: 'Lead Time', count: summary.missingCounts.leadTime },
              { label: 'Delivery Fee', count: summary.missingCounts.deliveryFee },
              { label: 'Min Order', count: summary.missingCounts.minOrder },
              { label: 'Veg / Eggless', count: summary.missingCounts.dietaryTags },
              { label: 'Unique Bio', count: summary.missingCounts.description },
            ] as const
          ).map((item) => (
            <div
              key={item.label}
              className={`rounded-xl border px-2.5 py-2 text-center ${
                item.count > 0
                  ? 'border-amber-500/35 bg-amber-500/10'
                  : 'border-emerald-500/35 bg-emerald-500/10'
              }`}
            >
              <p className="font-mono text-sm font-extrabold text-foreground">{item.count}</p>
              <p className="text-[10px] font-semibold text-muted-foreground">
                missing {item.label}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vendor name, area, category, or missing field…"
            className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/50 p-1">
          {(
            [
              { id: 'all', label: `All (${rows.length})` },
              {
                id: 'incomplete',
                label: `Needs Data (${rows.filter((r) => r.report.missing.length > 0).length})`,
              },
              { id: 'complete', label: `Complete (${summary.fullyComplete})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterMode(opt.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                filterMode === opt.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vendor Checklist Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No active vendors match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ vendor, report, hasBoilerplate }) => {
            const areaDisplay = normalizeLocationDisplay(vendor.area || '');
            const cityDisplay = normalizeLocationDisplay(vendor.city || 'Hyderabad');
            const isComplete = report.missing.length === 0;
            return (
              <div
                key={vendor.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-xs"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-extrabold text-foreground">{vendor.name}</h4>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {vendor.category}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                          isComplete
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : report.percent >= 50
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {report.score}/{report.total} ({report.percent}%)
                      </span>
                      {hasBoilerplate && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Templated / Missing Bio
                        </span>
                      )}
                      {formatUtmBadgeLabel(vendor.utmAttribution) && (
                        <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-800 dark:text-sky-300">
                          Source: {formatUtmBadgeLabel(vendor.utmAttribution)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {areaDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
                        ? `${areaDisplay}, ${cityDisplay}`
                        : cityDisplay}{' '}
                      · {vendor.products.length}{' '}
                      {vendor.products.length === 1 ? 'product' : 'products'} ·{' '}
                      <span className="font-mono">/v/{vendor.slug}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onEditVendor(vendor)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                    >
                      <Edit3 className="size-3.5" aria-hidden="true" />
                      Edit / Fix Data
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewVendor(vendor)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      View
                    </button>
                  </div>
                </div>

                {/* Per-field checklist grid */}
                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
                  {report.checks.map((check) => (
                    <div
                      key={check.key}
                      title={check.hint}
                      className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                        check.complete
                          ? 'border-emerald-500/25 bg-emerald-500/5 text-foreground'
                          : 'border-amber-500/35 bg-amber-500/10 text-foreground'
                      }`}
                    >
                      {check.complete ? (
                        <CheckCircle2
                          className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold leading-snug">{check.label}</p>
                        {!check.complete && (
                          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                            {check.hint}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
