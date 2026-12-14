import {
  ArrowLeft,
  ArrowRight,
  Gift,
  MessageCircle,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
} from 'lucide-react';
import {
  DEFAULT_GROWTH_ADDONS,
  DEFAULT_YEARLY_PLANS,
  type GrowthAddonDefinition,
  type LoyaltyPlanId,
  type YearlyPlanDefinition,
} from '../../data/loyalty';
import { YearlyPricingRoiSection } from './YearlyPricingRoiSection';

interface HowItWorksPageProps {
  plans?: YearlyPlanDefinition[];
  addons?: GrowthAddonDefinition[];
  onBackHome: () => void;
  onOpenDiscover: () => void;
  onOpenWallet: () => void;
  onOpenBusinessPortal: (planId?: LoyaltyPlanId) => void;
}

const FIVE_STEPS = [
  {
    step: '01',
    title: 'Set Up Your Outlet & Rewards in 3 Minutes',
    forOutlet: 'Create your Digital Stamp Card, Points rule, Flash Deals, or Spin-the-Wheel in your FindMyBites Business Portal.',
    forDiner: 'Find real nearby cafes, bakeries, and restaurants on /discover without creating an account.',
  },
  {
    step: '02',
    title: 'Print Your Counter QR Standee (300 DPI)',
    forOutlet: 'Auto-fill your tabletop standee with your real rewards, download a 300 DPI PNG or exact A5/A4 PDF, and place it at billing.',
    forDiner: 'Scan the tabletop QR code directly with your phone camera — zero app download required.',
  },
  {
    step: '03',
    title: 'Instant WhatsApp OTP Wallet Login',
    forOutlet: 'Capture 100% verified Indian mobile numbers with clean marketing consent in one tap.',
    forDiner: 'Enter your 10-digit WhatsApp number, enter the 6-digit OTP, and switch between 7 Indian languages.',
  },
  {
    step: '04',
    title: 'Staff-Verified Counter Scans (Zero Fraud)',
    forOutlet: 'Cashiers scan the customer’s short-lived 120s Counter QR token in Branch Staff POS to award stamps, points, or redeem gift cards.',
    forDiner: 'Watch stamps fill up, build your Visit Streak, and unlock verified vouchers automatically.',
  },
  {
    step: '05',
    title: 'Automated Win-Back & Google Reviews',
    forOutlet: 'Send compliant Meta WhatsApp Cloud API win-back offers to 30/60-day inactive diners and boost Google Maps reviews.',
    forDiner: 'Play Scratch & Win or Spin-the-Wheel and spend digital gift cards (FMBGC) across visits.',
  },
];

const FAQS = [
  {
    q: 'Do my diners need to install a mobile app?',
    a: 'No. Customers simply point their phone camera at your counter QR standee, verify once with a 6-digit WhatsApp OTP, and save their FindMyBites Wallet Pass PNG or install the lightweight PWA if they wish.',
  },
  {
    q: 'Can customers cheat or self-award stamps?',
    a: 'Never. Customer wallets only display a short-lived 120-second one-time verification QR token. Stamps, points, and redemptions can only be granted when your branch staff or owner scans that token inside Counter POS.',
  },
  {
    q: 'How does the Official Meta WhatsApp Cloud API work?',
    a: 'On Accelerator and Empire plans, you connect your own Meta Phone Number ID, WABA ID, and permanent access token. FindMyBites encrypts your token with AES-256-GCM on the server and sends approved Meta templates directly from your business number.',
  },
  {
    q: 'Are GST tax invoices provided for yearly plans?',
    a: 'Yes. Every paid yearly plan (Storefront, Accelerator, Empire) and growth add-on generates a printable GST-compliant tax invoice under SAC 998314 with CGST + SGST (Telangana) or IGST (inter-state).',
  },
];

export function HowItWorksPage({
  plans = DEFAULT_YEARLY_PLANS,
  addons = DEFAULT_GROWTH_ADDONS,
  onBackHome,
  onOpenDiscover,
  onOpenWallet,
  onOpenBusinessPortal,
}: HowItWorksPageProps) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>FindMyBites</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenDiscover}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg px-3 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground whitespace-nowrap shrink-0"
            >
              Discover
            </button>
            <button
              type="button"
              onClick={onOpenWallet}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap shrink-0"
            >
              <Wallet className="size-3.5" aria-hidden="true" />
              <span>Open Wallet</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hero */}
      <section className="border-b border-border bg-card py-14 sm:py-20">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold text-brand">
              How FindMyBites Loyalty Works · Cafes, Restaurants, Bakeries &amp; Hotels
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl">
              Turn every counter scan into a repeat diner in 5 simple steps
            </h1>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              One unified platform on <strong className="text-foreground">www.findmybites.com</strong>{' '}
              combining printable QR tabletop standees, a 7-language WhatsApp OTP customer wallet,
              anti-fraud staff counter POS, and official Meta WhatsApp retention.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenBusinessPortal()}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap"
              >
                <Store className="size-4" aria-hidden="true" />
                <span>Launch Free for Your Outlet</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenWallet}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-5 text-sm font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
              >
                <Smartphone className="size-4" aria-hidden="true" />
                <span>Try Customer Wallet</span>
              </button>
            </div>
          </div>

          {/* QR-to-Wallet Visual Flow Strip */}
          <div className="mt-10 grid gap-4 rounded-2xl border border-border bg-background p-5 sm:grid-cols-4">
            {[
              { icon: Printer, title: '1. Counter Standee', desc: 'A5/A4 300 DPI QR placed at billing counter' },
              { icon: QrCode, title: '2. Phone Camera Scan', desc: 'Opens /b/:slug & WhatsApp OTP in 5 seconds' },
              { icon: ShieldCheck, title: '3. Staff POS Verify', desc: '120s one-time QR prevents fake self-stamps' },
              { icon: MessageCircle, title: '4. Auto Win-Back', desc: 'Meta WhatsApp reminders bring diners back' },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <item.icon className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-foreground">{item.title}</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5-Step Journey */}
      <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          The 5-step journey for outlets &amp; diners
        </h2>
        <div className="mt-8 space-y-4">
          {FIVE_STEPS.map((s) => (
            <div
              key={s.step}
              className="grid gap-4 rounded-2xl border border-border bg-card p-6 md:grid-cols-12"
            >
              <div className="md:col-span-4">
                <span className="font-mono text-xs font-bold text-brand">Step {s.step}</span>
                <h3 className="mt-1 text-base font-bold text-foreground">{s.title}</h3>
              </div>
              <div className="md:col-span-4">
                <p className="text-xs font-semibold text-foreground">For Food Outlets</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.forOutlet}</p>
              </div>
              <div className="md:col-span-4">
                <p className="text-xs font-semibold text-foreground">For Diners</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.forDiner}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Feature Cards */}
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Printer,
              title: 'Print-Ready QR Standee Studio',
              desc: '5 commercial print themes, A5 standees, A4 posters, Square bag stickers — exported at 300 DPI PNG or exact @page PDF.',
            },
            {
              icon: Sparkles,
              title: 'Server-Verified Play & Win',
              desc: 'Cryptographic Scratch & Win and Spin-the-Wheel campaigns with cooldown limits, finite stock caps, and instant wallet vouchers.',
            },
            {
              icon: Gift,
              title: 'Digital Gift Cards (FMBGC)',
              desc: 'Sell and share WhatsApp gift cards with partial counter redemptions and strict over-redemption blocking.',
            },
          ].map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-card p-6">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                <f.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-bold text-foreground">{f.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Yearly Pricing + ROI Calculator */}
      <YearlyPricingRoiSection
        plans={plans}
        addons={addons}
        onSelectPlan={(planId) => onOpenBusinessPortal(planId)}
        onSelectAddon={() => onOpenBusinessPortal()}
      />

      {/* FAQs */}
      <section className="border-t border-border bg-card py-14">
        <div className="mx-auto max-w-[1000px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Frequently Asked Questions
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {FAQS.map((item) => (
              <div key={item.q} className="rounded-2xl border border-border bg-background p-5">
                <h3 className="text-sm font-bold text-foreground">{item.q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
