import { useState } from 'react';
import { ArrowRight, Calculator, Check, Sparkles } from 'lucide-react';
import { CurrencyCode, CURRENCIES } from '../data/vendors';

interface BakerSavingsCalculatorSectionProps {
  currency: CurrencyCode;
  onCreateFreeStorefront: () => void;
}

export function BakerSavingsCalculatorSection({
  currency,
  onCreateFreeStorefront,
}: BakerSavingsCalculatorSectionProps) {
  const [monthlyOrders, setMonthlyOrders] = useState(60);
  const [avgOrderInr, setAvgOrderInr] = useState(900);

  const isInr = currency === 'INR';
  const sym = CURRENCIES[currency]?.symbol || '₹';
  const rateScale = isInr ? 1 : (CURRENCIES[currency]?.rate || 1) / (CURRENCIES.INR.rate || 84);

  const avgOrderDisplay = Math.round(avgOrderInr * rateScale);
  const monthlyRevenue = monthlyOrders * avgOrderDisplay;

  // Delivery apps typically take ~25% commission per order
  const deliveryAppCutMonthly = Math.round(monthlyRevenue * 0.25);
  const deliveryAppCutYearly = deliveryAppCutMonthly * 12;

  // Typical paid bakery SaaS plan in India (₹2,499/mo standard tier)
  const paidSaasMonthly = Math.round(2499 * rateScale);
  const paidSaasYearly = paidSaasMonthly * 12;

  // FindMyBites Free storefront = 0/mo forever (Business optional ₹199/mo founding)
  const foundingBizMonthly = Math.round(199 * rateScale);

  const formatAmt = (n: number) =>
    isInr ? `${sym}${n.toLocaleString('en-IN')}` : `${sym}${n.toLocaleString('en-US')}`;

  return (
    <section
      aria-label="Home baker and cake shop savings calculator"
      className="border-b border-border bg-muted/30"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Left Column: Value Proposition + Sliders */}
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-brand">
              <Calculator className="size-3.5" aria-hidden="true" />
              For Home Bakers, Cake Shops &amp; Event Kitchens
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              Keep your margins. Get a real bakery website + local buyers — starting at {formatAmt(0)}/month.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              Unlike delivery apps that take 20–30% per cake, or bakery SaaS tools that charge{' '}
              {formatAmt(paidSaasMonthly)}/month before bringing you a single customer, FindMyBites
              gives you a custom-branded storefront, Baking Order Board, Delivery Calendar, QR
              Poster, and local Hyderabad discovery in one place.
            </p>

            {/* Interactive Sliders */}
            <div className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-5">
              <div>
                <div className="flex items-center justify-between text-xs font-bold">
                  <label htmlFor="calc-orders-slider" className="text-foreground">
                    Orders per month
                  </label>
                  <span className="font-mono text-base font-extrabold tabular-nums text-brand">
                    {monthlyOrders} orders
                  </span>
                </div>
                <input
                  id="calc-orders-slider"
                  type="range"
                  min={10}
                  max={300}
                  step={5}
                  value={monthlyOrders}
                  onChange={(e) => setMonthlyOrders(Number(e.target.value))}
                  className="mt-2 w-full cursor-pointer accent-brand"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                  <span>10/mo (Home baker)</span>
                  <span>150/mo (Cake shop)</span>
                  <span>300/mo</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-bold">
                  <label htmlFor="calc-aov-slider" className="text-foreground">
                    Average order value
                  </label>
                  <span className="font-mono text-base font-extrabold tabular-nums text-brand">
                    {formatAmt(avgOrderDisplay)}
                  </span>
                </div>
                <input
                  id="calc-aov-slider"
                  type="range"
                  min={300}
                  max={3500}
                  step={100}
                  value={avgOrderInr}
                  onChange={(e) => setAvgOrderInr(Number(e.target.value))}
                  className="mt-2 w-full cursor-pointer accent-brand"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                  <span>{formatAmt(Math.round(300 * rateScale))}</span>
                  <span>{formatAmt(Math.round(1500 * rateScale))}</span>
                  <span>{formatAmt(Math.round(3500 * rateScale))}</span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                <span className="font-semibold text-muted-foreground">Estimated monthly sales</span>
                <span className="font-mono text-sm font-extrabold tabular-nums text-foreground">
                  {formatAmt(monthlyRevenue)} / month
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Side-by-Side Comparison Card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="space-y-3">
                {/* Row 1: Delivery Aggregators */}
                <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/40 px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-foreground">
                      Delivery Apps (25% avg commission)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatAmt(deliveryAppCutYearly)} / year lost in commissions
                    </p>
                  </div>
                  <p className="font-mono text-base font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                    -{formatAmt(deliveryAppCutMonthly)}/mo
                  </p>
                </div>

                {/* Row 2: Paid Bakery SaaS */}
                <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/40 px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-foreground">
                      Paid Bakery SaaS Apps (typical plan)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatAmt(paidSaasYearly)} / year fixed fee · bring your own traffic
                    </p>
                  </div>
                  <p className="font-mono text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-400">
                    -{formatAmt(paidSaasMonthly)}/mo
                  </p>
                </div>

                {/* Row 3: FindMyBites Highlight */}
                <div className="rounded-2xl border-2 border-brand bg-brand-soft/35 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-brand">
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        FindMyBites Storefront
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Free forever · Optional Business Plan {formatAmt(foundingBizMonthly)}/mo
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-2xl font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                        Keep {formatAmt(deliveryAppCutMonthly)}/mo
                      </p>
                      <p className="font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
                        = {formatAmt(deliveryAppCutYearly)} saved per year
                      </p>
                    </div>
                  </div>

                  <ul className="mt-4 grid grid-cols-1 gap-1.5 border-t border-brand/20 pt-3 text-xs text-foreground sm:grid-cols-2">
                    {[
                      'Own website with logo-matched colors',
                      'Baking Order Board & Kitchen Screen',
                      'Visual Delivery Calendar & CSV export',
                      'Free QR Poster & WhatsApp direct orders',
                      'Local Hyderabad SEO & AI Event Planner leads',
                      '100% ownership of your customer list',
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-1.5">
                        <Check
                          className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={onCreateFreeStorefront}
                    className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover"
                  >
                    Create Your Free Storefront in 2 Minutes
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
