import { useEffect } from 'react';
import {
  FileText,
  Mail,
  MapPin,
  Phone,
  RefreshCcw,
  Shield,
  Truck,
  X,
} from 'lucide-react';

export type LegalPolicyTab = 'contact' | 'terms' | 'privacy' | 'refund' | 'shipping';

export const LEGAL_ENTITY_INFO = {
  legalName: 'JOSHUASUSHEEL KUMAR GOWADA',
  brandName: 'FindMyBites (FindMyBites × PimpMyParty · BOX & BITE)',
  email: 'bookingjosh@gmail.com',
  secondaryEmail: 'govadafc@gmail.com',
  supportEmail: 'hello@findmybites.com',
  phoneDisplay: '+91 90526 81374',
  phoneDigits: '9052681374',
  secondaryPhoneDisplay: '+91 77998 74374',
  secondaryPhoneDigits: '7799874374',
  location: 'Hyderabad, Telangana, India',
  website: 'https://www.findmybites.com',
  lastUpdated: 'December 2026',
} as const;

export const LEGAL_POLICY_PATHS: Record<LegalPolicyTab, string> = {
  contact: '/contact',
  terms: '/terms',
  privacy: '/privacy',
  refund: '/refund-policy',
  shipping: '/shipping-policy',
};

export function resolveLegalTabFromPath(pathname: string): LegalPolicyTab | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/contact' || clean === '/contact-us') return 'contact';
  if (clean === '/terms' || clean === '/terms-and-conditions') return 'terms';
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/refund' || clean === '/refund-policy' || clean === '/cancellation-policy') {
    return 'refund';
  }
  if (clean === '/shipping' || clean === '/shipping-policy' || clean === '/delivery-policy') {
    return 'shipping';
  }
  return null;
}

interface LegalPoliciesModalProps {
  activeTab: LegalPolicyTab | null;
  onSelectTab: (tab: LegalPolicyTab) => void;
  onClose: () => void;
}

const TABS: Array<{ id: LegalPolicyTab; label: string; icon: typeof FileText }> = [
  { id: 'contact', label: 'Contact Us', icon: Phone },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'privacy', label: 'Privacy Policy', icon: Shield },
  { id: 'refund', label: 'Refund & Cancellation', icon: RefreshCcw },
  { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
];

export function LegalPoliciesModal({
  activeTab,
  onSelectTab,
  onClose,
}: LegalPoliciesModalProps) {
  useEffect(() => {
    if (!activeTab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, onClose]);

  if (!activeTab) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policy-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-background px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
              FindMyBites Legal &amp; Compliance
            </p>
            <h2 id="legal-policy-title" className="mt-0.5 text-lg font-extrabold text-foreground">
              {TABS.find((t) => t.id === activeTab)?.label}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Operated by <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> · Updated{' '}
              {LEGAL_ENTITY_INFO.lastUpdated}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policy"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground hover:bg-accent"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-border bg-muted/40 px-4 py-2.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === id
                  ? 'bg-brand text-brand-foreground shadow-xs'
                  : 'bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="space-y-4 overflow-y-auto p-5 text-sm leading-relaxed text-muted-foreground sm:p-6">
          {activeTab === 'contact' && (
            <div className="space-y-4">
              <p className="text-foreground">
                We are here to help with custom bakery orders, curated dessert &amp; gifting boxes,
                catering inquiries, vendor storefront subscriptions, and payment or refund support.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Registered Merchant / Legal Name
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-foreground">
                    {LEGAL_ENTITY_INFO.legalName}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Brand: {LEGAL_ENTITY_INFO.brandName}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Operating Location
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-foreground">
                    <MapPin className="size-4 text-brand" aria-hidden="true" />
                    {LEGAL_ENTITY_INFO.location}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Support Hours: Mon – Sun, 9:00 AM – 9:00 PM IST
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Phone / WhatsApp Support
                  </p>
                  <div className="mt-1 space-y-1">
                    <a
                      href={`tel:+91${LEGAL_ENTITY_INFO.phoneDigits}`}
                      className="flex items-center gap-1.5 font-mono text-sm font-bold text-brand hover:underline"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {LEGAL_ENTITY_INFO.phoneDisplay}
                    </a>
                    <a
                      href={`tel:+91${LEGAL_ENTITY_INFO.secondaryPhoneDigits}`}
                      className="flex items-center gap-1.5 font-mono text-sm font-bold text-brand hover:underline"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {LEGAL_ENTITY_INFO.secondaryPhoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Official Email Support
                  </p>
                  <div className="mt-1 space-y-1">
                    <a
                      href={`mailto:${LEGAL_ENTITY_INFO.email}`}
                      className="flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
                    >
                      <Mail className="size-4" aria-hidden="true" />
                      {LEGAL_ENTITY_INFO.email}
                    </a>
                    <a
                      href={`mailto:${LEGAL_ENTITY_INFO.secondaryEmail}`}
                      className="flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
                    >
                      <Mail className="size-4" aria-hidden="true" />
                      {LEGAL_ENTITY_INFO.secondaryEmail}
                    </a>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    General inquiries: {LEGAL_ENTITY_INFO.supportEmail}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3.5">
              <p>
                Welcome to <strong className="text-foreground">FindMyBites</strong> (
                <code className="font-mono text-xs">{LEGAL_ENTITY_INFO.website}</code>), owned and
                operated by <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>
                . By accessing our platform, purchasing curated gifting/bakery boxes, ordering from
                our official stores, or subscribing to a Business Plan storefront, you agree to
                these Terms &amp; Conditions.
              </p>
              <h3 className="font-bold text-foreground">1. Services Provided</h3>
              <p>
                FindMyBites provides (a) SaaS storefront listings and recurring Business Plan
                subscriptions for local home bakers, caterers, and event vendors, and (b) direct
                online ordering for FindMyBites&apos; own curated brands including BOX &amp; BITE
                gifting hampers, curated dessert boxes, Govada Catering &amp; Events, and PartyPop
                Crew.
              </p>
              <h3 className="font-bold text-foreground">2. Pricing &amp; Payments</h3>
              <p>
                All prices are listed in Indian Rupees (INR) unless otherwise displayed. Online
                payments and recurring Business Plan subscriptions are securely processed via
                Razorpay (UPI, UPI AutoPay, Credit/Debit Cards, NetBanking). FindMyBites does not
                store your raw card or UPI PIN credentials.
              </p>
              <h3 className="font-bold text-foreground">3. Vendor Storefront Subscriptions</h3>
              <p>
                Vendor Business Plans are billed at ₹299/month (Founding Vendor offer: ₹199/month
                for the first 50 vendors) or ₹2,990/year (annual, 2 months free), with an optional
                30-day free trial. Vendors may cancel their recurring subscription at any time from
                their Vendor Dashboard before the next billing cycle.
              </p>
              <h3 className="font-bold text-foreground">4. Food Allergens &amp; Custom Orders</h3>
              <p>
                Bakery, catering, and dessert items are freshly prepared in kitchens that may handle
                nuts, dairy, gluten, soy, and egg products. Customers must specify dietary
                preferences (such as 100% eggless) before placing an order.
              </p>
              <h3 className="font-bold text-foreground">5. Governing Law &amp; Grievance Contact</h3>
              <p>
                These terms are governed by the laws of India, with jurisdiction in Hyderabad,
                Telangana. For any dispute or support query, contact{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> at{' '}
                <a href={`mailto:${LEGAL_ENTITY_INFO.email}`} className="text-brand underline">
                  {LEGAL_ENTITY_INFO.email}
                </a>{' '}
                /{' '}
                <a href={`mailto:${LEGAL_ENTITY_INFO.secondaryEmail}`} className="text-brand underline">
                  {LEGAL_ENTITY_INFO.secondaryEmail}
                </a>{' '}
                or{' '}
                <a href={`tel:+91${LEGAL_ENTITY_INFO.phoneDigits}`} className="text-brand underline">
                  {LEGAL_ENTITY_INFO.phoneDisplay}
                </a>{' '}
                /{' '}
                <a
                  href={`tel:+91${LEGAL_ENTITY_INFO.secondaryPhoneDigits}`}
                  className="text-brand underline"
                >
                  {LEGAL_ENTITY_INFO.secondaryPhoneDisplay}
                </a>
                .
              </p>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-3.5">
              <p>
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>{' '}
                (&quot;FindMyBites&quot;) respects your privacy and is committed to protecting your
                personal information in accordance with applicable Indian data protection laws.
              </p>
              <h3 className="font-bold text-foreground">1. Information We Collect</h3>
              <p>
                We collect information you provide directly when creating an account, listing a
                storefront, or placing an order: name, email address, phone/WhatsApp number,
                delivery address, and order details.
              </p>
              <h3 className="font-bold text-foreground">2. How We Use Information</h3>
              <p>
                Your information is used solely to fulfill orders, coordinate delivery slots,
                activate and manage Business Plan subscriptions, send order and billing receipts,
                and provide customer support.
              </p>
              <h3 className="font-bold text-foreground">3. Payment Security</h3>
              <p>
                All online transactions are processed via PCI-DSS compliant payment gateway{' '}
                <strong className="text-foreground">Razorpay</strong>. We only store non-sensitive
                payment references (such as Razorpay Order ID and Payment ID) for verification and
                refund handling.
              </p>
              <h3 className="font-bold text-foreground">4. Data Sharing &amp; Deletion</h3>
              <p>
                We never sell your personal data. Information is shared only with delivery partners
                or the specific baker/storefront you choose to order from. To request data deletion
                or updates, email{' '}
                <a href={`mailto:${LEGAL_ENTITY_INFO.email}`} className="text-brand underline">
                  {LEGAL_ENTITY_INFO.email}
                </a>
                .
              </p>
            </div>
          )}

          {activeTab === 'refund' && (
            <div className="space-y-3.5">
              <p>
                At <strong className="text-foreground">FindMyBites</strong> (operated by{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>), we
                follow a clear and fair Refund &amp; Cancellation Policy for perishable bakery/food
                orders and digital SaaS subscriptions.
              </p>
              <h3 className="font-bold text-foreground">1. Bakery, Catering &amp; Gifting Box Orders</h3>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="text-foreground">Free Cancellation:</strong> Orders cancelled
                  at least <strong>24 hours</strong> before the scheduled delivery date (or 4 hours
                  before scheduled preparation slot for standard curated boxes) are eligible for a
                  100% refund.
                </li>
                <li>
                  <strong className="text-foreground">Perishable / Custom Orders:</strong> Once
                  baking, custom decoration, or catering preparation has started, cancellations are
                  not eligible for a refund.
                </li>
                <li>
                  <strong className="text-foreground">Damaged or Wrong Item:</strong> If an order
                  arrives damaged in transit or differs from your confirmed order, share a photo on
                  WhatsApp ({LEGAL_ENTITY_INFO.phoneDisplay}) or email ({LEGAL_ENTITY_INFO.email})
                  within <strong>4 hours</strong> of delivery for a full refund or free replacement.
                </li>
              </ul>
              <h3 className="font-bold text-foreground">2. Vendor Business Plan Subscriptions</h3>
              <p>
                Vendors can cancel monthly or annual auto-pay anytime from the Vendor Dashboard.
                Cancellation stops future automatic renewals immediately; already-billed periods
                remain active until the end of the current cycle. Duplicate or accidental charges
                reported within 7 days are refunded in full.
              </p>
              <h3 className="font-bold text-foreground">3. Refund Processing Timeline</h3>
              <p>
                Approved refunds are initiated within <strong>2 business days</strong> and credited
                back to the original payment source (UPI / Card / Bank Account) within{' '}
                <strong>5–7 business days</strong> via Razorpay.
              </p>
            </div>
          )}

          {activeTab === 'shipping' && (
            <div className="space-y-3.5">
              <p>
                This Shipping &amp; Delivery Policy applies to all orders placed through{' '}
                <strong className="text-foreground">FindMyBites</strong> (operated by{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>).
              </p>
              <h3 className="font-bold text-foreground">1. Fresh Bakery, Catering &amp; Curated Boxes</h3>
              <p>
                All freshly baked cakes, brownies, catering spreads, and curated dessert boxes are
                made to order and delivered via temperature-safe local delivery across Hyderabad (and
                applicable partner cities) on your selected date and time slot. Standard advance
                notice is <strong>24 hours</strong> (no same-day dispatch for curated boxes).
              </p>
              <h3 className="font-bold text-foreground">2. BOX &amp; BITE Corporate Gifting Hampers</h3>
              <p>
                Sample hampers ship within <strong>2–4 business days</strong> across India via
                tracked courier partners (Hyderabad metro deliveries typically arrive within 24–48
                hours). Bulk corporate orders are dispatched according to the agreed event schedule.
              </p>
              <h3 className="font-bold text-foreground">3. Digital SaaS Storefront Subscriptions</h3>
              <p>
                FindMyBites Vendor Business Plan features are digital services activated{' '}
                <strong>instantly</strong> upon successful payment verification—no physical shipping
                is required.
              </p>
              <h3 className="font-bold text-foreground">4. Delivery Support</h3>
              <p>
                For delivery tracking or rescheduling, reach us at{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.phoneDisplay}</strong> or{' '}
                <a href={`mailto:${LEGAL_ENTITY_INFO.email}`} className="text-brand underline">
                  {LEGAL_ENTITY_INFO.email}
                </a>
                .
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-5 py-3 text-xs text-muted-foreground">
          <span>
            {LEGAL_ENTITY_INFO.legalName} · {LEGAL_ENTITY_INFO.email} ·{' '}
            {LEGAL_ENTITY_INFO.secondaryEmail} · {LEGAL_ENTITY_INFO.phoneDisplay} ·{' '}
            {LEGAL_ENTITY_INFO.secondaryPhoneDisplay}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg bg-brand px-4 py-1.5 font-bold text-brand-foreground hover:bg-brand-hover"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
