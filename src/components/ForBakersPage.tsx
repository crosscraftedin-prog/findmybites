import {
  ArrowLeft,
  Check,
  Crown,
  Link2,
  MessageCircle,
  QrCode,
  Sparkles,
  Store,
} from 'lucide-react';
import { DEFAULT_COMMISSION_POLICY_TEXT, getBusinessPlan } from '../data/vendors';

interface ForBakersPageProps {
  razorpayLive?: boolean;
  contactPhone?: string;
  contactEmail?: string;
  commissionPolicyText?: string;
  onClose: () => void;
  onStartFreeListing: () => void;
  onNavigateSeoPath?: (path: string) => void;
}

const FREE_PLAN_FEATURES = [
  'Your own free storefront website at findmybites.com/v/your-store',
  'Instagram Bio-Link page (/fmb/your-store) to share in your bio and WhatsApp status',
  'Free printable QR Menu Poster for cake boxes, stalls and flyers',
  '"Get quote" leads inbox & WhatsApp enquiry workflow for every product',
  'Up to 10 products or packages searchable in FindMyBites Shop with INR pricing',
  'Searchable listing in Hyderabad locality and category pages',
];

export function ForBakersPage({
  razorpayLive = false,
  contactPhone = '+91 90526 81374',
  contactEmail = 'hello@findmybites.com',
  commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT,
  onClose,
  onStartFreeListing,
  onNavigateSeoPath,
}: ForBakersPageProps) {
  const businessPlan = getBusinessPlan();
  const policyText = commissionPolicyText.trim() || DEFAULT_COMMISSION_POLICY_TEXT;
  const digits = contactPhone.replace(/\D/g, '') || '919052681374';
  const waPhone = digits.startsWith('91') || digits.length > 10 ? digits : `91${digits}`;
  const waitlistHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(
    'Hi FindMyBites, I would like to join the Founding Vendor Business Plan waitlist for my Hyderabad store.'
  )}`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-accent"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to FindMyBites
          </a>
          <button
            type="button"
            onClick={onStartFreeListing}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-extrabold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
          >
            <Store className="size-3.5" aria-hidden="true" />
            Create Free Store
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 lg:py-14">
        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand">
            <Sparkles className="size-3.5" aria-hidden="true" />
            For Hyderabad Bakers, Caterers &amp; Party Decorators
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Free website and WhatsApp orders for Hyderabad bakers and decorators
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            List your home bakery, catering kitchen, snack box menu, or balloon &amp; birthday decor
            service on FindMyBites with a free storefront and free printable QR poster. Share one
            clean link on Instagram and WhatsApp. {policyText}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartFreeListing}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
            >
              <Store className="size-4" aria-hidden="true" />
              List Your Store Free
            </button>
            <a
              href={waitlistHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-5 py-3 text-sm font-bold text-foreground transition-colors hover:bg-accent"
            >
              <MessageCircle className="size-4 text-[#25D366]" aria-hidden="true" />
              Ask Us on WhatsApp
            </a>
          </div>
        </section>

        {/* 4-Step Vendor Sign-Up Flow */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                2-Minute Vendor Onboarding
              </p>
              <h2 className="mt-1 text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                How vendor sign-up works
              </h2>
            </div>
            <button
              type="button"
              onClick={onStartFreeListing}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover"
            >
              Start Step 1 Free
            </button>
          </div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '01',
                title: 'Enter 4 store details',
                desc: 'Add your business name, WhatsApp number, area, and category. Sign in free with Google, Email, or Phone + Password.',
              },
              {
                step: '02',
                title: 'Add your menu items',
                desc: 'Add your first cake, snack box, catering plate, or decor package with INR prices right during setup or in your dashboard.',
              },
              {
                step: '03',
                title: 'Go live in Shop & search',
                desc: 'Get your storefront URL, Instagram Bio-Link, free QR poster, and automatic visibility in FindMyBites Shop.',
              },
              {
                step: '04',
                title: 'Receive & accept leads',
                desc: 'Customers tap "Get quote" on your store or items. Open Dashboard → Leads, tap Accept, and reply on WhatsApp.',
              },
            ].map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-border bg-background p-4"
              >
                <span className="font-mono text-xs font-extrabold text-brand">{item.step}</span>
                <h3 className="mt-1.5 text-sm font-bold text-foreground">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* How It Helps */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-5">
            <div className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
              <Link2 className="size-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-foreground">
              One Link for Instagram &amp; WhatsApp
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Replace scattered menu screenshots with your own free storefront URL and Bio-Link page
              showing prices, photos, eggless options and your service areas in Hyderabad.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <div className="grid size-10 place-items-center rounded-xl bg-[#25D366]/10 text-[#1da851]">
              <MessageCircle className="size-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-foreground">
              Simple, Transparent Pricing
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {policyText}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <div className="grid size-10 place-items-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <QrCode className="size-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-foreground">
              Free Printable QR Menu Poster Included
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Download your ready-to-print QR poster from the Vendor Portal to place on cake boxes,
              tasting stalls, and event counters so repeat customers scan and order again.
            </p>
          </div>
        </section>

        {/* Plans Comparison (True Implemented Features Only) */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              Free Plan vs. Business Plan
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Start on the Free Plan with no credit card required, and upgrade only when you want
              unlimited products and online ordering tools. {policyText}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Free Plan */}
            <div className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Free Forever
                </p>
                <h3 className="mt-1 text-2xl font-extrabold text-foreground">Free Plan</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Everything a Hyderabad home baker, caterer or decorator needs to launch online.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-foreground">
                  {FREE_PLAN_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={onStartFreeListing}
                className="mt-6 w-full cursor-pointer rounded-xl bg-brand px-4 py-3 text-sm font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                Create Your Free Storefront
              </button>
            </div>

            {/* Business Plan */}
            <div className="flex flex-col justify-between rounded-2xl border border-brand/40 bg-card p-6 shadow-sm">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand">
                  <Crown className="size-3.5" aria-hidden="true" />
                  For Growing Kitchens &amp; Studios
                </p>
                <h3 className="mt-1 text-2xl font-extrabold text-foreground">
                  {businessPlan.name}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  ₹{businessPlan.pricesByCurrency.INR}/month (Founding Vendor offer: ₹
                  {businessPlan.foundingMonthlyInr ?? 199}/month for the first{' '}
                  {businessPlan.foundingVendorLimit ?? 50} vendors) or ₹
                  {businessPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN')}/year.
                </p>

                {!razorpayLive && (
                  <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-950 dark:text-amber-200">
                    <p className="font-extrabold">Online Business Plan billing is opening soon</p>
                    <p className="mt-1">
                      You can launch your Free Plan store today and join the Founding Vendor
                      waitlist on WhatsApp to lock in the ₹{businessPlan.foundingMonthlyInr ?? 199}
                      /mo rate when online upgrades go live.
                    </p>
                  </div>
                )}

                <ul className="mt-5 space-y-2.5 text-sm text-foreground">
                  {businessPlan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-col gap-2">
                {razorpayLive ? (
                  <button
                    type="button"
                    onClick={onStartFreeListing}
                    className="w-full cursor-pointer rounded-xl bg-foreground px-4 py-3 text-sm font-extrabold text-background transition-opacity hover:opacity-90"
                  >
                    Start Free &amp; Upgrade Inside Portal
                  </button>
                ) : (
                  <a
                    href={waitlistHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-extrabold text-white transition-colors hover:bg-[#1ebe5d]"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Join Founding Vendor Waitlist on WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Explore Active Hyderabad Pages */}
        <section className="rounded-2xl border border-border bg-muted/30 p-5">
          <h2 className="text-sm font-extrabold text-foreground">
            Explore FindMyBites Hyderabad
          </h2>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            {[
              { href: '/shop', label: 'Shop All Products' },
              { href: '/city/hyderabad', label: 'All Hyderabad Vendors' },
              { href: '/hyderabad/custom-cakes', label: 'Custom Cakes in Hyderabad' },
              { href: '/hyderabad/catering-services', label: 'Party Catering in Hyderabad' },
              { href: '/mystery-boxes', label: 'Mystery Boxes' },
              { href: '/box-and-bite', label: 'BOX & BITE Corporate Gifting' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  if (onNavigateSeoPath && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    onNavigateSeoPath(item.href);
                  }
                }}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:border-brand hover:text-brand"
              >
                {item.label}
              </a>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Need help onboarding your store? Reach FindMyBites at{' '}
            <a href={`mailto:${contactEmail}`} className="font-semibold text-brand hover:underline">
              {contactEmail}
            </a>{' '}
            or {contactPhone}.
          </p>
        </section>
      </main>
    </div>
  );
}
