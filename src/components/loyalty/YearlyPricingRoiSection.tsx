import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  Sparkles,
  Store,
  TrendingUp,
} from 'lucide-react';
import {
  DEFAULT_GROWTH_ADDONS,
  DEFAULT_YEARLY_PLANS,
  type GrowthAddonDefinition,
  type LoyaltyPlanId,
  type YearlyPlanDefinition,
} from '../../data/loyalty';

interface YearlyPricingRoiSectionProps {
  plans?: YearlyPlanDefinition[];
  addons?: GrowthAddonDefinition[];
  currentPlanId?: LoyaltyPlanId;
  onSelectPlan?: (planId: LoyaltyPlanId) => void;
  onSelectAddon?: (addonId: GrowthAddonDefinition['id']) => void;
  compact?: boolean;
}

export function YearlyPricingRoiSection({
  plans = DEFAULT_YEARLY_PLANS,
  addons = DEFAULT_GROWTH_ADDONS,
  currentPlanId,
  onSelectPlan,
  onSelectAddon,
  compact = false,
}: YearlyPricingRoiSectionProps) {
  const [dailyBills, setDailyBills] = useState(45);
  const [avgBillInr, setAvgBillInr] = useState(320);
  const [repeatRatePct, setRepeatRatePct] = useState(18);

  const roi = useMemo(() => {
    const monthlyBills = dailyBills * 30;
    const incrementalMonthlyVisits = Math.round(monthlyBills * (repeatRatePct / 100) * 0.25);
    const extraMonthlyRevenueInr = incrementalMonthlyVisits * avgBillInr;
    const extraYearlyRevenueInr = extraMonthlyRevenueInr * 12;
    const acceleratorPrice =
      plans.find((p) => p.id === 'accelerator')?.priceInr ?? 3999;
    const paybackDays =
      extraMonthlyRevenueInr > 0
        ? Math.max(1, Math.ceil((acceleratorPrice / extraMonthlyRevenueInr) * 30))
        : 30;
    const roiMultiple =
      acceleratorPrice > 0
        ? Math.round((extraYearlyRevenueInr / acceleratorPrice) * 10) / 10
        : 0;

    return {
      incrementalMonthlyVisits,
      extraMonthlyRevenueInr,
      extraYearlyRevenueInr,
      paybackDays,
      roiMultiple,
      acceleratorPrice,
    };
  }, [dailyBills, avgBillInr, repeatRatePct, plans]);

  return (
    <section
      id="yearly-loyalty-pricing"
      className={compact ? 'py-8' : 'border-t border-border bg-background py-14 sm:py-20'}
    >
      <div className={compact ? '' : 'mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8'}>
        {/* Header */}
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-wide text-brand">
            Simple Yearly Plans · GST Compliant · Zero Hidden Commissions
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            Digital loyalty &amp; WhatsApp retention built for Indian food businesses
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Start free with Launchpad and upgrade only as your customer list, outlets, and
            WhatsApp automation grow. Every paid plan includes printable GST tax invoices (SAC 998314).
          </p>
        </div>

        {/* Interactive ROI Calculator */}
        <div className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand">
                <Calculator className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Outlet Repeat-Visit ROI Calculator
                </h3>
                <p className="text-xs text-muted-foreground">
                  Estimate annual revenue lift from QR stamp cards &amp; automated 30-day WhatsApp win-back
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <TrendingUp className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>
                Pays for Accelerator (₹{roi.acceleratorPrice.toLocaleString('en-IN')}/yr) in{' '}
                <strong className="font-semibold text-foreground tabular-nums">
                  ~{roi.paybackDays} days
                </strong>
              </span>
            </div>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="roi-daily-bills" className="font-medium text-foreground">
                    Daily counter bills / orders
                  </label>
                  <span className="font-mono font-bold text-foreground tabular-nums">
                    {dailyBills} / day
                  </span>
                </div>
                <input
                  id="roi-daily-bills"
                  type="range"
                  min={10}
                  max={300}
                  step={5}
                  value={dailyBills}
                  onChange={(e) => setDailyBills(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--brand)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="roi-avg-bill" className="font-medium text-foreground">
                    Average bill value (₹)
                  </label>
                  <span className="font-mono font-bold text-foreground tabular-nums">
                    ₹{avgBillInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <input
                  id="roi-avg-bill"
                  type="range"
                  min={80}
                  max={2500}
                  step={20}
                  value={avgBillInr}
                  onChange={(e) => setAvgBillInr(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--brand)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="roi-repeat-lift" className="font-medium text-foreground">
                    Diners joining QR loyalty
                  </label>
                  <span className="font-mono font-bold text-foreground tabular-nums">
                    {repeatRatePct}%
                  </span>
                </div>
                <input
                  id="roi-repeat-lift"
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={repeatRatePct}
                  onChange={(e) => setRepeatRatePct(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--brand)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
              <div className="rounded-xl border border-border bg-secondary/50 p-4">
                <p className="text-xs text-muted-foreground">Est. Extra Monthly Visits</p>
                <p className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
                  +{roi.incrementalMonthlyVisits.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-secondary/50 p-4">
                <p className="text-xs text-muted-foreground">Est. Extra Yearly Revenue</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ₹{roi.extraYearlyRevenueInr.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-soft/40 p-4">
                <p className="text-xs text-muted-foreground">Projected Annual ROI</p>
                <p className="mt-1 font-mono text-2xl font-bold text-brand tabular-nums">
                  {roi.roiMultiple}x return
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Tier Yearly Plan Cards */}
        <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const isCurrent = currentPlanId === plan.id;
            const isPopular = Boolean(plan.popular);
            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 transition-colors ${
                  isPopular
                    ? 'border-brand bg-card shadow-sm ring-1 ring-brand/25'
                    : 'border-border bg-card'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-foreground">{plan.name}</h3>
                    {isPopular && (
                      <span className="text-xs font-semibold text-brand">Most Popular</span>
                    )}
                    {isCurrent && !isPopular && (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Current Plan
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {plan.tagline}
                  </p>

                  <div className="mt-5 border-b border-border pb-5">
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-3xl font-extrabold tracking-tight text-foreground tabular-nums">
                        ₹{plan.priceInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {plan.priceInr === 0 ? '/ forever' : '/ year'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                      {plan.maxOutlets === 1
                        ? '1 Outlet'
                        : `Up to ${plan.maxOutlets} Outlets`}{' '}
                      ·{' '}
                      {plan.maxCustomers === null
                        ? 'Unlimited customers'
                        : `Up to ${plan.maxCustomers} customers`}
                    </p>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs leading-relaxed text-foreground">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPlan?.(plan.id)}
                  className={`mt-6 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : isPopular
                        ? 'bg-brand text-brand-foreground hover:bg-brand-hover'
                        : 'border border-border bg-secondary text-foreground hover:border-brand hover:text-brand'
                  }`}
                >
                  <span>
                    {isCurrent
                      ? 'Active Plan'
                      : plan.priceInr === 0
                        ? 'Start Free on Launchpad'
                        : `Choose ${plan.name}`}
                  </span>
                  {!isCurrent && <ArrowRight className="size-4" aria-hidden="true" />}
                </button>
              </div>
            );
          })}
        </div>

        {/* Optional Growth Add-On Boosters */}
        <div className="mt-10 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-foreground">
                Optional Growth Add-On Boosters
              </h3>
              <p className="text-xs text-muted-foreground">
                Add city discovery spotlights, extra branches, or physical acrylic QR standees anytime
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-brand" aria-hidden="true" />
              GST invoice included on all add-ons
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {addons.map((addon) => (
              <div
                key={addon.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-background p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">{addon.name}</h4>
                    <span className="font-mono text-sm font-bold text-brand tabular-nums shrink-0">
                      ₹{addon.priceInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{addon.unitLabel}</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {addon.description}
                  </p>
                </div>
                {onSelectAddon && (
                  <button
                    type="button"
                    onClick={() => onSelectAddon(addon.id)}
                    className="mt-3 inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                  >
                    <Store className="size-3.5" aria-hidden="true" />
                    <span>Add to Outlet</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
