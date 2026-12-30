import { useEffect } from 'react';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  ChevronDown,
  ExternalLink,
  Globe2,
  Instagram,
  Leaf,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  QrCode,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import {
  DEFAULT_COMMISSION_POLICY_TEXT,
  SAAS_PLANS,
  Vendor,
  buildFoundingWaitlistWhatsAppUrl,
  formatMoney,
  getBusinessPlan,
  getCafeShopPlan,
  getFreePlan,
  usdToLocal,
} from '../data/vendors';
import {
  FOR_BAKERS_BENEFITS,
  FOR_BAKERS_FAQS,
  FOR_BAKERS_FOCUS_AREAS,
  FOR_BAKERS_FOCUS_AREAS_HEADLINE,
  FOR_BAKERS_H1,
  FOR_BAKERS_PRIMARY_CTA,
  FOR_BAKERS_SEASONAL_BANNER,
  FOR_BAKERS_SECONDARY_CTA,
  FOR_BAKERS_STEPS,
  FOR_BAKERS_SUBHEADING,
  buildForBakersWhatsAppHelpUrl,
  normalizeOfferPolicyText,
} from '../data/forBakersContent';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  isVendorVerified,
} from '../utils/vendorCatalogRules';
import { captureUtmParamsFromUrl } from '../utils/utmAttribution';
import { trackEvent } from '../utils/analytics';

interface ForBakersPageProps {
  razorpayLive?: boolean;
  contactPhone?: string;
  contactEmail?: string;
  commissionPolicyText?: string;
  exampleVendor?: Vendor | null;
  onClose: () => void;
  onStartFreeListing: () => void;
  onOpenVendor?: (vendor: Vendor) => void;
  onNavigateSeoPath?: (path: string) => void;
}

const BENEFIT_ICONS: Record<string, typeof Store> = {
  'inr-menu': UtensilsCrossed,
  'delivery-areas': MapPin,
  'eggless-tags': Leaf,
  'instagram-bio': Instagram,
  'qr-poster': QrCode,
  'local-discovery': Globe2,
};

export function ForBakersPage({
  razorpayLive = false,
  contactPhone = '+91 77998 74374',
  contactEmail = 'hello@findmybites.com',
  commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT,
  exampleVendor = null,
  onClose,
  onStartFreeListing,
  onOpenVendor,
  onNavigateSeoPath,
}: ForBakersPageProps) {
  const freePlan = getFreePlan();
  const businessPlan = getBusinessPlan();
  const cafeShopPlan = getCafeShopPlan();
  const resolvedOfferText = normalizeOfferPolicyText(commissionPolicyText);
  const resolvedEmail = (contactEmail || '').trim() || 'hello@findmybites.com';
  const rawPhoneDigits = (contactPhone || '').replace(/\D/g, '');
  const resolvedPhone =
    !rawPhoneDigits || rawPhoneDigits === '9052681374' || rawPhoneDigits === '919052681374'
      ? '+91 77998 74374'
      : (contactPhone || '').trim();
  const whatsAppHelpUrl = buildForBakersWhatsAppHelpUrl(resolvedPhone);

  useEffect(() => {
    captureUtmParamsFromUrl();
    trackEvent('landing_page_view', { page: '/for-bakers' });
  }, []);

  const handleListFreeClick = (location: string) => {
    trackEvent('cta_list_free_click', { location, page: '/for-bakers' });
    onStartFreeListing();
  };

  const handleWhatsAppHelpClick = (location: string) => {
    trackEvent('cta_whatsapp_help_click', { location, page: '/for-bakers' });
  };

  const handleNavigateLink = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!onNavigateSeoPath || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onClose();
    onNavigateSeoPath(href);
  };

  const visibleExampleProducts = exampleVendor
    ? filterPublicVendorProducts(exampleVendor.products)
    : [];
  const exampleProducts = visibleExampleProducts.slice(0, 3);
  const exampleStartingUsd = exampleVendor
    ? computeVendorStartingPriceUsd({ products: visibleExampleProducts })
    : 0;
  const exampleStartingInr = exampleStartingUsd > 0 ? usdToLocal(exampleStartingUsd, 'INR') : 0;
  const exampleArea = exampleVendor
    ? normalizeLocationDisplay(exampleVendor.area || '') ||
      normalizeLocationDisplay(exampleVendor.city || 'Hyderabad')
    : '';

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top navigation bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to FindMyBites</span>
          </button>

          <button
            type="button"
            onClick={() => handleListFreeClick('header')}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
          >
            <span>{FOR_BAKERS_PRIMARY_CTA}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Optional seasonal campaign strip — controlled by FOR_BAKERS_SEASONAL_BANNER */}
      {FOR_BAKERS_SEASONAL_BANNER.enabled && (
        <div className="border-b border-amber-500/30 bg-amber-500/10">
          <div className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-2.5 text-center text-xs font-semibold text-amber-950 dark:text-amber-200 sm:px-6 sm:text-sm">
            <CalendarClock className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <span>{FOR_BAKERS_SEASONAL_BANNER.text}</span>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pb-28 pt-8 sm:px-6 sm:pb-16 sm:pt-12">
        {/* 1. Mobile-first Hero above the fold */}
        <section aria-labelledby="for-bakers-hero-heading" className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-wider text-brand">
            FindMyBites Hyderabad · For Home Bakers &amp; Party Vendors
          </p>

          <h1
            id="for-bakers-hero-heading"
            className="mt-2.5 text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl sm:leading-[1.1]"
          >
            {FOR_BAKERS_H1}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
            {FOR_BAKERS_SUBHEADING}
          </p>

          {/* Primary + Secondary CTAs above the fold */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => handleListFreeClick('hero')}
              className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-extrabold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover sm:w-auto sm:text-base"
            >
              <span>{FOR_BAKERS_PRIMARY_CTA}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>

            <a
              href={whatsAppHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleWhatsAppHelpClick('hero')}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-600/35 bg-emerald-600/10 px-5 py-3 text-sm font-bold text-emerald-800 transition-colors hover:bg-emerald-600/15 dark:text-emerald-300 sm:w-auto"
            >
              <MessageCircle className="size-4 shrink-0 text-[#25D366]" aria-hidden="true" />
              <span>{FOR_BAKERS_SECONDARY_CTA}</span>
            </a>
          </div>

          {/* Honest, single consistent offer policy statement */}
          <p className="mt-4 text-xs font-medium leading-relaxed text-muted-foreground sm:text-sm">
            {resolvedOfferText}
          </p>
        </section>

        {/* 2. How it works — 3 clear steps */}
        <section aria-labelledby="how-it-works-heading" className="mt-12 border-t border-border pt-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">How it works</p>
            <h2
              id="how-it-works-heading"
              className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
            >
              Go live in 3 simple steps
            </h2>
          </div>

          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {FOR_BAKERS_STEPS.map((step) => (
              <li
                key={step.number}
                className="flex flex-col rounded-2xl border border-border bg-card p-5"
              >
                <span className="grid size-9 place-items-center rounded-xl bg-brand/10 font-mono text-sm font-extrabold text-brand">
                  {step.number}
                </span>
                <h3 className="mt-4 text-base font-extrabold text-foreground">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* 3. Real example vendor storefront (live Hyderabad baker — zero fake mockups) */}
        <section
          aria-labelledby="example-storefront-heading"
          className="mt-12 border-t border-border pt-10"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-brand">
                Real live storefront example
              </p>
              <h2
                id="example-storefront-heading"
                className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
              >
                See what your bakery page looks like
              </h2>
            </div>
            <a
              href="/hyderabad/home-bakers"
              onClick={(e) => handleNavigateLink(e, '/hyderabad/home-bakers')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
            >
              <span>Browse Hyderabad home bakers</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>

          {exampleVendor ? (
            <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
              <div className="grid gap-0 md:grid-cols-12">
                <div className="relative aspect-[16/10] bg-muted md:col-span-5 md:aspect-auto">
                  <img
                    src={exampleVendor.image}
                    alt={`${exampleVendor.name} — real bakery storefront on FindMyBites Hyderabad`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="flex flex-col justify-between p-5 sm:p-6 md:col-span-7">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl font-extrabold text-foreground">
                        {exampleVendor.name}
                      </h3>
                      {isVendorVerified(exampleVendor) && (
                        <BadgeCheck
                          className="size-5 shrink-0 text-sky-500"
                          aria-label="Verified storefront"
                        />
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground sm:text-sm">
                      <span>{exampleVendor.category}</span>
                      <span>·</span>
                      <span>
                        {exampleArea}, {normalizeLocationDisplay(exampleVendor.city || 'Hyderabad')}
                      </span>
                      {exampleStartingInr > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-mono font-bold text-foreground">
                            From ₹{exampleStartingInr.toLocaleString('en-IN')}
                          </span>
                        </>
                      )}
                    </p>
                    {exampleVendor.tagline && (
                      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                        {exampleVendor.tagline}
                      </p>
                    )}

                    {exampleProducts.length > 0 && (
                      <div className="mt-4 border-t border-border pt-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Sample items from this live menu ({visibleExampleProducts.length} listed)
                        </p>
                        <ul className="mt-2 space-y-1.5 text-sm">
                          {exampleProducts.map((prod) => (
                            <li
                              key={prod.id}
                              className="flex items-baseline justify-between gap-3 text-foreground"
                            >
                              <span className="truncate font-medium">{prod.name}</span>
                              {prod.priceUsd > 0 && (
                                <span className="shrink-0 font-mono text-xs font-bold text-muted-foreground">
                                  {formatMoney(prod.priceUsd, 'INR')}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                    <a
                      href={`/v/${exampleVendor.slug}`}
                      onClick={(e) => {
                        if (
                          onOpenVendor &&
                          !e.metaKey &&
                          !e.ctrlKey &&
                          !e.shiftKey &&
                          !e.altKey &&
                          e.button === 0
                        ) {
                          e.preventDefault();
                          onClose();
                          onOpenVendor(exampleVendor);
                        }
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                    >
                      <span>View live storefront</span>
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                    <span className="font-mono text-xs text-muted-foreground">
                      findmybites.com/v/{exampleVendor.slug}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-border bg-card p-6">
              <p className="text-sm text-muted-foreground">
                Explore active Hyderabad home bakers and see live menus with INR prices directly in
                the directory.
              </p>
              <a
                href="/hyderabad/home-bakers"
                onClick={(e) => handleNavigateLink(e, '/hyderabad/home-bakers')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-bold text-foreground hover:border-brand hover:text-brand"
              >
                <span>Open Hyderabad Home Bakers directory</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
          )}
        </section>

        {/* 4. What you get — real features only */}
        <section aria-labelledby="benefits-heading" className="mt-12 border-t border-border pt-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Included in your free storefront
            </p>
            <h2
              id="benefits-heading"
              className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
            >
              Everything a Hyderabad home baker needs to get orders
            </h2>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FOR_BAKERS_BENEFITS.map((benefit) => {
              const Icon = BENEFIT_ICONS[benefit.id] || Store;
              return (
                <div
                  key={benefit.id}
                  className="rounded-2xl border border-border bg-card p-5"
                >
                  <div className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3.5 text-base font-bold text-foreground">{benefit.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {benefit.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. Focus areas across Hyderabad */}
        <section aria-labelledby="focus-areas-heading" className="mt-12 border-t border-border pt-10">
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Hyderabad launch neighbourhoods
            </p>
            <h2
              id="focus-areas-heading"
              className="mt-1.5 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl"
            >
              {FOR_BAKERS_FOCUS_AREAS_HEADLINE}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Customers search FindMyBites by neighbourhood for custom birthday cakes, eggless
              cakes, brownies, and party food. Listing your delivery areas helps nearby buyers find
              you first.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {FOR_BAKERS_FOCUS_AREAS.map((area) => (
                <a
                  key={area.slug}
                  href={area.href}
                  onClick={(e) => handleNavigateLink(e, area.href)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
                >
                  <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                  <span>{area.name}</span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Free Plan vs Optional Paid Plans */}
        <section aria-labelledby="plans-heading" className="mt-12 border-t border-border pt-10">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Transparent pricing
            </p>
            <h2
              id="plans-heading"
              className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
            >
              Free to list — optional paid upgrades only if you want more
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {resolvedOfferText} Paid plans are completely optional and never required to create or
              keep your storefront live.
            </p>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {/* Free Plan */}
            <div className="flex flex-col rounded-2xl border-2 border-brand bg-card p-6">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-extrabold text-foreground">{freePlan.name}</h3>
                <span className="font-mono text-xs font-bold uppercase text-brand">
                  Live Now · Free
                </span>
              </div>
              <p className="mt-3 font-mono text-3xl font-extrabold text-foreground">
                ₹0 <span className="font-sans text-xs font-medium text-muted-foreground">/ forever</span>
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{freePlan.tagline}</p>
              <ul className="mt-5 flex-1 space-y-2.5 border-t border-border pt-4 text-sm text-foreground">
                {freePlan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => handleListFreeClick('free_plan_card')}
                className="mt-6 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                <span>{FOR_BAKERS_PRIMARY_CTA}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Optional Paid Plans (Business & Cafe & Shop) */}
            {[businessPlan, cafeShopPlan].map((plan) => {
              const isPro = plan.id === 'pro';
              const foundingPrice = plan.foundingMonthlyInr ?? (isPro ? 249 : 199);
              const regularPrice = plan.pricesByCurrency.INR;
              const yearlyPrice = plan.yearlyPricesByCurrency.INR;
              return (
                <div
                  key={plan.id}
                  className="flex flex-col rounded-2xl border border-border bg-card p-6"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-extrabold text-foreground">{plan.name}</h3>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {razorpayLive ? 'Optional' : 'Waitlist · Coming Soon'}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-3xl font-extrabold text-foreground">
                      ₹{foundingPrice}
                    </span>
                    <span className="font-mono text-sm text-muted-foreground line-through">
                      ₹{regularPrice}
                    </span>
                    <span className="text-xs text-muted-foreground">/ month</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    {razorpayLive
                      ? `Founding price for first ${plan.foundingVendorLimit ?? 50} paid stores (shared across both paid plans) · Regular ₹${regularPrice}/mo or ₹${yearlyPrice.toLocaleString('en-IN')}/yr (2 months free) · 30-day free trial.`
                      : `No payment collected today · Founding waitlist price (₹${foundingPrice}/mo vs regular ₹${regularPrice}/mo) locked for the first ${plan.foundingVendorLimit ?? 50} shops when billing opens.`}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">{plan.tagline}</p>

                  <div className="mt-5 flex-1 border-t border-border pt-4">
                    <ul className="space-y-2.5 text-sm text-foreground">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                    {plan.plannedFeatures && plan.plannedFeatures.length > 0 && (
                      <div className="mt-4 border-t border-dashed border-border pt-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                          Planned (Coming soon)
                        </p>
                        <ul className="mt-2 space-y-2 text-xs text-muted-foreground">
                          {plan.plannedFeatures.map((feat) => (
                            <li key={feat} className="flex items-start gap-2">
                              <CalendarClock
                                className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                aria-hidden="true"
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {razorpayLive ? (
                    <button
                      type="button"
                      onClick={() => handleListFreeClick(`optional_${plan.id}_card`)}
                      className="mt-6 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                    >
                      <span>Start free, upgrade anytime</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <a
                      href={buildFoundingWaitlistWhatsAppUrl(
                        resolvedPhone,
                        isPro ? 'pro' : 'business'
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                    >
                      <MessageCircle className="size-4 text-[#25D366]" aria-hidden="true" />
                      <span>Join Founding Waitlist (No Charge Today)</span>
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          {/* Transparent ranking & verification notes */}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
              <strong className="font-bold text-foreground">How search ranking works:</strong> Paid
              plan stores ({SAAS_PLANS.filter((p) => p.id !== 'free').map((p) => p.name).join(' & ')})
              appear above Free stores in default city &amp; category results, while customers can
              still sort by nearest distance or filter by locality and eggless tags.
            </div>
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
              <strong className="font-bold text-foreground">How Verified badges work:</strong>{' '}
              Verified checkmarks are never sold. They are granted only after FindMyBites confirms a
              vendor&apos;s phone/WhatsApp and business details (including FSSAI where applicable).
            </div>
          </div>
        </section>

        {/* 7. FAQ Section — 8 essential baker questions (matches FAQPage JSON-LD 1:1) */}
        <section aria-labelledby="for-bakers-faq-heading" className="mt-12 border-t border-border pt-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Frequently asked questions
            </p>
            <h2
              id="for-bakers-faq-heading"
              className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
            >
              Common questions from Hyderabad home bakers
            </h2>
          </div>

          <div className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card px-5 py-2 sm:px-6">
            {FOR_BAKERS_FAQS.map((faq, idx) => (
              <details key={faq.question} open={idx < 2} className="group py-4">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-foreground transition-colors hover:text-brand sm:text-base">
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 pr-6 text-sm leading-relaxed text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* 8. Final CTA + Contact block */}
        <section
          aria-labelledby="for-bakers-contact-heading"
          className="mt-12 rounded-2xl border border-border bg-card p-6 sm:p-8"
        >
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <h2
                id="for-bakers-contact-heading"
                className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl"
              >
                Ready to list your bakery in Hyderabad?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {resolvedOfferText} Need help uploading your menu or photos? Message our Hyderabad
                team and we will set up your storefront with you.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground sm:text-sm">
                <a
                  href={`mailto:${resolvedEmail}`}
                  className="inline-flex items-center gap-1.5 text-foreground hover:text-brand"
                >
                  <Mail className="size-4 text-brand" aria-hidden="true" />
                  <span>{resolvedEmail}</span>
                </a>
                <a
                  href={`tel:${resolvedPhone.replace(/[^+\d]/g, '')}`}
                  className="inline-flex items-center gap-1.5 text-foreground hover:text-brand"
                >
                  <Phone className="size-4 text-brand" aria-hidden="true" />
                  <span>{resolvedPhone}</span>
                </a>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row md:flex-col lg:flex-row">
              <button
                type="button"
                onClick={() => handleListFreeClick('bottom_cta')}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>{FOR_BAKERS_PRIMARY_CTA}</span>
              </button>
              <a
                href={whatsAppHelpUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleWhatsAppHelpClick('bottom_cta')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-600/35 bg-emerald-600/10 px-5 py-3 text-sm font-bold text-emerald-800 transition-colors hover:bg-emerald-600/15 dark:text-emerald-300"
              >
                <MessageCircle className="size-4 text-[#25D366]" aria-hidden="true" />
                <span>WhatsApp help</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <FindMyBitesSocialLinks variant="footer-bar" className="pb-24 sm:pb-6" />

      {/* Sticky mobile bottom CTA bar (<10% viewport height, >=44px touch targets) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleListFreeClick('sticky_mobile_bar')}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover"
          >
            <span>List free</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
          <a
            href={whatsAppHelpUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleWhatsAppHelpClick('sticky_mobile_bar')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-600/40 bg-emerald-600/10 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300"
          >
            <MessageCircle className="size-3.5 shrink-0 text-[#25D366]" aria-hidden="true" />
            <span>WhatsApp help</span>
          </a>
        </div>
      </div>
    </div>
  );
}
