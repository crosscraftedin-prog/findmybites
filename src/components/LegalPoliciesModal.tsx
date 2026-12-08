import { useEffect } from 'react';
import {
  ExternalLink,
  FileText,
  Info,
  Mail,
  MapPin,
  Phone,
  RefreshCcw,
  Shield,
  Truck,
  X,
} from 'lucide-react';
import {
  DEFAULT_LEAD_RETENTION_DAYS,
  LEAD_POLICY_EFFECTIVE_DATE,
  LEAD_POLICY_VERSION,
} from '../data/leads';
import {
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
} from '../utils/discoverySettings';

export const PRIVACY_LEADS_SECTION_ID = 'privacy-quote-requests';

export type LegalPolicyTab = 'about' | 'contact' | 'terms' | 'privacy' | 'refund' | 'shipping';

export const LEGAL_ENTITY_INFO = {
  legalName: 'JOSHUASUSHEEL KUMAR GOWADA',
  brandName: 'FindMyBites',
  sisterBrandName: 'PimpMyParty',
  email: 'hello@findmybites.com',
  supportEmail: 'hello@findmybites.com',
  phoneDisplay: '+91 90526 81374',
  phoneDigits: '919052681374',
  location: 'Hyderabad, Telangana, India',
  website: 'https://www.findmybites.com',
  lastUpdated: 'December 2026',
} as const;

export const LEGAL_POLICY_PATHS: Record<LegalPolicyTab, string> = {
  about: '/about',
  contact: '/contact',
  terms: '/terms',
  privacy: '/privacy',
  refund: '/refund-policy',
  shipping: '/shipping-policy',
};

export function resolveLegalTabFromPath(pathname: string): LegalPolicyTab | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/about' || clean === '/about-us') return 'about';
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
  sectionAnchor?: string | null;
  businessName?: string;
  contactEmail?: string;
  contactPhone?: string;
  googleBusinessProfileUrl?: string;
  googleReviewUrl?: string;
  grievanceOfficerName?: string;
  grievanceOfficerAddress?: string;
  leadRetentionDays?: number;
  onSelectTab: (tab: LegalPolicyTab) => void;
  onClose: () => void;
}

const TABS: Array<{ id: LegalPolicyTab; label: string; icon: typeof FileText }> = [
  { id: 'about', label: 'About Us', icon: Info },
  { id: 'contact', label: 'Contact Us', icon: Phone },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'privacy', label: 'Privacy Policy', icon: Shield },
  { id: 'refund', label: 'Refund & Cancellation', icon: RefreshCcw },
  { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
];

export function LegalPoliciesModal({
  activeTab,
  sectionAnchor = null,
  businessName,
  contactEmail,
  contactPhone,
  googleBusinessProfileUrl,
  googleReviewUrl,
  grievanceOfficerName,
  grievanceOfficerAddress,
  leadRetentionDays,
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

  useEffect(() => {
    if (!activeTab) return;
    const hashId =
      typeof window !== 'undefined' && window.location.hash
        ? window.location.hash.replace(/^#/, '')
        : '';
    const targetId = sectionAnchor || hashId;
    if (!targetId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeTab, sectionAnchor]);

  if (!activeTab) return null;

  const resolvedRetentionDays =
    typeof leadRetentionDays === 'number' && Number.isFinite(leadRetentionDays) && leadRetentionDays >= 1
      ? Math.round(leadRetentionDays)
      : DEFAULT_LEAD_RETENTION_DAYS;

  const resolvedBrandName = (businessName || '').trim() || LEGAL_ENTITY_INFO.brandName;
  const resolvedEmail = (contactEmail || '').trim() || LEGAL_ENTITY_INFO.email;
  const resolvedPhoneDisplay = (contactPhone || '').trim() || LEGAL_ENTITY_INFO.phoneDisplay;
  const gbpCheck = validateGoogleBusinessProfileUrl(googleBusinessProfileUrl);
  const resolvedGbpUrl = gbpCheck.ok ? gbpCheck.value : '';
  const reviewCheck = validateGoogleReviewUrl(googleReviewUrl);
  const resolvedGoogleReviewUrl = reviewCheck.ok ? reviewCheck.value : '';
  const resolvedGrievanceName = (grievanceOfficerName || '').trim();
  const resolvedGrievanceAddress = (grievanceOfficerAddress || '').trim();
  const hasGrievanceOfficer = Boolean(resolvedGrievanceName || resolvedGrievanceAddress);
  const rawDigits = resolvedPhoneDisplay.replace(/\D/g, '');
  const resolvedTelHref = rawDigits
    ? `tel:+${rawDigits.startsWith('91') || rawDigits.length > 10 ? rawDigits : `91${rawDigits}`}`
    : `tel:+${LEGAL_ENTITY_INFO.phoneDigits}`;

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
              {resolvedBrandName} Legal &amp; Support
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
          {activeTab === 'about' && (
            <div className="space-y-4">
              <p className="text-foreground">
                <strong className="text-foreground">{resolvedBrandName}</strong> (together
                with <strong className="text-foreground">{LEGAL_ENTITY_INFO.sisterBrandName}</strong>{' '}
                and curated gifting label <strong className="text-foreground">BOX &amp; BITE</strong>)
                is a local discovery and storefront platform based in{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.location}</strong>.
              </p>

              <div className="space-y-2.5">
                <h3 className="font-bold text-foreground">Who runs {resolvedBrandName}</h3>
                <p>
                  {resolvedBrandName} and {LEGAL_ENTITY_INFO.sisterBrandName} are owned and operated by{' '}
                  <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> from{' '}
                  {LEGAL_ENTITY_INFO.location}.
                </p>

                <h3 className="font-bold text-foreground">What we do</h3>
                <p>
                  We help customers discover and request quotes from independent home bakers, custom
                  cake makers, caterers, live food counters, decorators, and party vendors. For local
                  vendors, {resolvedBrandName} provides a simple one-page online storefront, shareable
                  bio-link, printable QR menu poster, and lead inbox so customers can reach them
                  easily.
                </p>

                <h3 className="font-bold text-foreground">Where we operate</h3>
                <p>
                  We are based in <strong className="text-foreground">Hyderabad, Telangana</strong>{' '}
                  and are launching across Hyderabad and Secunderabad first, with more Indian cities
                  coming soon.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background p-4 text-xs">
                <p className="font-bold text-foreground">Need help or want to partner with us?</p>
                <p className="mt-1 text-muted-foreground">
                  Email{' '}
                  <a href={`mailto:${resolvedEmail}`} className="font-semibold text-brand underline">
                    {resolvedEmail}
                  </a>{' '}
                  or reach us on phone / WhatsApp at{' '}
                  <a href={resolvedTelHref} className="font-mono font-semibold text-brand underline">
                    {resolvedPhoneDisplay}
                  </a>
                  .
                </p>
              </div>
            </div>
          )}

          {activeTab === 'contact' && (
            <div className="space-y-4">
              <p className="text-foreground">
                We are here to help with custom bakery enquiries, curated dessert &amp; gifting
                boxes, catering inquiries, vendor storefronts, and support in Hyderabad.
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
                    Brands: {resolvedBrandName} &amp; {LEGAL_ENTITY_INFO.sisterBrandName}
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
                  <div className="mt-1">
                    <a
                      href={resolvedTelHref}
                      className="flex items-center gap-1.5 font-mono text-sm font-bold text-brand hover:underline"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {resolvedPhoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Official Email Support
                  </p>
                  <div className="mt-1">
                    <a
                      href={`mailto:${resolvedEmail}`}
                      className="flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
                    >
                      <Mail className="size-4" aria-hidden="true" />
                      {resolvedEmail}
                    </a>
                  </div>
                </div>
              </div>

              {(resolvedGbpUrl || resolvedGoogleReviewUrl) && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Google Business Profile
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Find our official listing on Google or share feedback about your experience.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {resolvedGbpUrl && (
                      <a
                        href={resolvedGbpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
                      >
                        View on Google
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                    {resolvedGoogleReviewUrl && (
                      <a
                        href={resolvedGoogleReviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                      >
                        Leave a Google Review
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {hasGrievanceOfficer && (
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Grievance Officer
                  </p>
                  {resolvedGrievanceName && (
                    <p className="mt-1 text-sm font-bold text-foreground">
                      {resolvedGrievanceName}
                    </p>
                  )}
                  {resolvedGrievanceAddress && (
                    <p className="mt-1 text-xs text-muted-foreground">{resolvedGrievanceAddress}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3.5">
              <p>
                Welcome to <strong className="text-foreground">{LEGAL_ENTITY_INFO.brandName}</strong>{' '}
                and <strong className="text-foreground">{LEGAL_ENTITY_INFO.sisterBrandName}</strong> (
                <code className="font-mono text-xs">{LEGAL_ENTITY_INFO.website}</code>), owned and
                operated by <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>{' '}
                in {LEGAL_ENTITY_INFO.location}. By browsing the platform, requesting quotes,
                ordering curated boxes, or listing a vendor storefront, you agree to these Terms
                &amp; Conditions.
              </p>

              <h3 className="font-bold text-foreground">
                1. Services Provided &amp; Marketplace Role
              </h3>
              <p>
                FindMyBites and PimpMyParty provide (a) online storefront listings, quote-request
                tools, and Business Plan storefront features for independent local home bakers,
                caterers, and event vendors, and (b) curated gifting and dessert boxes offered under
                FindMyBites&apos; BOX &amp; BITE and Mystery Box labels.
              </p>
              <p>
                <strong className="text-foreground">
                  Independent vendors and marketplace role:
                </strong>{' '}
                FindMyBites connects customers with independent vendors. Each vendor operates their
                own business and is solely responsible for their products, food preparation,
                ingredients, licensing, pricing, services, and delivery. FindMyBites does not bake,
                cook, decorate, or deliver independent vendor orders.
              </p>

              <h3 className="font-bold text-foreground">2. Pricing &amp; Payments</h3>
              <p>
                All prices are listed in Indian Rupees (INR) unless otherwise displayed. Online
                checkout and automated subscriptions are launching soon. Current bookings, Mystery
                Boxes, and vendor plan requests are confirmed directly over WhatsApp or UPI. Once
                online checkout launches, online payments will be processed through Razorpay (UPI,
                Cards, NetBanking), and FindMyBites will not store your raw card or UPI PIN details.
              </p>

              <h3 className="font-bold text-foreground">
                3. Vendor Storefront Plans &amp; Online Checkout Commission
              </h3>
              <p>
                Vendor Business Plans are priced at ₹299/month (Founding Vendor offer: ₹199/month
                for the first 50 vendors) or ₹2,990/year (annual, 2 months free), with an optional
                30-day free trial. Automated recurring subscriptions are launching soon; until then,
                plan requests and renewals are confirmed directly over WhatsApp or UPI. Once
                recurring billing is active, vendors may cancel from their Vendor Dashboard before
                the next billing cycle.
              </p>
              <p>
                <strong className="text-foreground">Online checkout commission:</strong> If online
                checkout launches on FindMyBites, a commission at the rate shown in the Vendor
                Dashboard will apply to orders paid through FindMyBites. We will give vendors at
                least 15 days&apos; advance notice before any commission rate change takes effect.
              </p>

              <h3 className="font-bold text-foreground">4. Food Allergens &amp; Custom Orders</h3>
              <p>
                Bakery, catering, and dessert items are freshly prepared in kitchens that may handle
                nuts, dairy, gluten, soy, and egg products. Customers must confirm dietary
                preferences (such as 100% eggless or nut-free) directly with the vendor before
                placing an order.
              </p>

              <h3 className="font-bold text-foreground">
                5. Minimum Age, Reviews &amp; User Content
              </h3>
              <p>
                <strong className="text-foreground">Minimum age:</strong> You must be at least 18
                years old to create an account, list a vendor storefront, place an order, or submit
                a quote request on FindMyBites.
              </p>
              <p>
                <strong className="text-foreground">Reviews and user content:</strong> Any reviews,
                photos, listings, or messages you submit must be genuine, respectful, and accurate.
                We may remove content or suspend accounts that break these rules or appear abusive,
                spammy, misleading, or unlawful.
              </p>

              <h3 id="terms-vendor-leads" className="scroll-mt-4 font-bold text-foreground">
                6. Vendor responsibilities for leads
              </h3>
              <p>
                Once FindMyBites has passed a customer&apos;s quote request (&quot;lead&quot;) to a
                vendor, the vendor must reply within a reasonable time and accept or decline the
                request promptly. Vendors must keep customer details confidential and use them only
                to respond to that specific request. Vendors must not misuse leads, share customer
                contact details with anyone else, add customers to marketing or broadcast lists
                without permission, or submit false spam reports.
              </p>
              <p>
                For customers: FindMyBites reviews each quote request and passes it to one or more
                suitable vendors (at most three in total). A vendor sees your phone number only
                after accepting. Each independent vendor is responsible for the quotes, food,
                products, delivery, and services they provide, as stated elsewhere in these Terms.
              </p>

              <h3 className="font-bold text-foreground">
                7. Contact for Complaints &amp; Governing Law
              </h3>
              <p>
                If you have a complaint, dispute, or support issue, contact{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> by email
                at{' '}
                <a href={`mailto:${resolvedEmail}`} className="text-brand underline">
                  {resolvedEmail}
                </a>{' '}
                or by phone / WhatsApp at{' '}
                <a href={resolvedTelHref} className="text-brand underline">
                  {resolvedPhoneDisplay}
                </a>
                .
              </p>
              {hasGrievanceOfficer && (
                <p>
                  <strong className="text-foreground">Grievance Officer:</strong>{' '}
                  {resolvedGrievanceName ? (
                    <strong className="text-foreground">{resolvedGrievanceName}</strong>
                  ) : null}
                  {resolvedGrievanceName && resolvedGrievanceAddress ? ' — ' : null}
                  {resolvedGrievanceAddress || null}
                </p>
              )}
              <p>
                These Terms are governed by the laws of India, with courts in Hyderabad, Telangana
                having jurisdiction.
              </p>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-3.5">
              <p>
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>{' '}
                (&quot;{LEGAL_ENTITY_INFO.brandName}&quot; and &quot;
                {LEGAL_ENTITY_INFO.sisterBrandName}&quot;) respects your privacy. We collect only the
                personal details needed to run storefronts, pass on quote requests and orders, and
                provide support, and we handle that information carefully.
              </p>

              <h3 className="font-bold text-foreground">1. Information We Collect</h3>
              <p>
                We collect information you provide directly when creating an account, listing a
                storefront, requesting a quote, or placing an order: name, email address,
                phone/WhatsApp number, delivery address or locality, and order or event details.
              </p>

              <h3 className="font-bold text-foreground">2. How We Use Information</h3>
              <p>
                Your information is used to pass enquiries to vendors, coordinate orders and
                delivery slots, manage vendor storefronts and plan requests, and provide support.
                Order and booking confirmations are shared directly over WhatsApp (and by email once
                enabled).
              </p>

              <h3 className="font-bold text-foreground">3. Payment Details</h3>
              <p>
                Online checkout and automated subscriptions are launching soon. Current bookings,
                Mystery Boxes, and plan requests are confirmed directly over WhatsApp or UPI. Once
                online payments launch through <strong className="text-foreground">Razorpay</strong>,
                we will only store non-sensitive payment references (such as an order ID or payment
                reference) for verification and refund handling, never your raw card or UPI PIN
                details.
              </p>

              <h3 className="font-bold text-foreground">4. Cookies and Local Storage</h3>
              <p>
                We use browser cookies and local storage to keep you signed in, remember saved items
                and preferences, and cache app data so FindMyBites loads faster. You can clear
                cookies and site data in your browser settings at any time, though doing so may sign
                you out or reset saved items.
              </p>

              <h3 className="font-bold text-foreground">5. Data Sharing &amp; Deletion</h3>
              <p>
                We do not sell your personal data. For direct orders, information is shared with the
                vendor you order from and delivery partners when needed for fulfilment. For quote
                requests, FindMyBites reviews each request and passes it to one or more suitable
                vendors (at most three in total), as explained in Section 6 below. We also use
                service providers that host and secure the platform. To request data deletion or
                corrections, email{' '}
                <a href={`mailto:${resolvedEmail}`} className="text-brand underline">
                  {resolvedEmail}
                </a>
                .
              </p>

              <section
                id={PRIVACY_LEADS_SECTION_ID}
                className="scroll-mt-4 space-y-2.5 rounded-xl border border-border bg-background/70 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/70 pb-2">
                  <h3 className="font-bold text-foreground">6. Quote requests (leads)</h3>
                  <p className="text-xs text-muted-foreground">
                    Effective date:{' '}
                    <strong className="text-foreground">{LEAD_POLICY_EFFECTIVE_DATE}</strong> ·
                    Policy version:{' '}
                    <code className="font-mono text-xs font-semibold text-foreground">
                      {LEAD_POLICY_VERSION}
                    </code>
                  </p>
                </div>
                <p>
                  <strong className="text-foreground">Who we are:</strong>{' '}
                  {LEGAL_ENTITY_INFO.brandName} is operated by{' '}
                  <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong> in{' '}
                  {LEGAL_ENTITY_INFO.location}.
                </p>
                <p>
                  <strong className="text-foreground">What we collect:</strong> When you tap Get
                  quote, we collect your name, phone number, what you need, the date you need it,
                  your locality or city, any optional budget and notes you choose to add, and the
                  time you agreed to this policy (along with the policy version).
                </p>
                <p>
                  <strong className="text-foreground">Why we collect it:</strong> We use these
                  details to review your request and pass it to one or more suitable vendors so they
                  can reply to you, to improve FindMyBites, and to prevent spam and abuse.
                </p>
                <p>
                  <strong className="text-foreground">Who sees your details:</strong> FindMyBites
                  reviews each request and passes it to one or more suitable vendors (at most three
                  in total); a vendor sees your phone number only after accepting; FindMyBites
                  admins can see lead details to review and match requests, and each time an admin
                  views full contact details that access is logged.
                </p>
                <p>
                  <strong className="text-foreground">Service providers:</strong> We store and
                  process this information with service providers that host and secure our service
                  (for example, database and login providers). Our team may also receive limited,
                  non-sensitive alerts (such as a reference number, item, date, and locality)
                  through messaging or email services we use. If a vendor replies through WhatsApp
                  or a phone call, that service&apos;s own terms apply.
                </p>
                <p>
                  <strong className="text-foreground">How long we keep it:</strong> We keep personal
                  details in quote requests for{' '}
                  <strong className="text-foreground">{resolvedRetentionDays} days</strong>, then
                  remove them. You can ask us to delete your details earlier at any time by
                  contacting us.
                </p>
                <p>
                  <strong className="text-foreground">What deletion means:</strong> If you ask us to
                  delete your details, we remove them from FindMyBites, but a vendor who already
                  accepted your request may still hold your number. Vendors must delete it when you
                  ask, and you can ask us to pass the request on.
                </p>
                <p>
                  <strong className="text-foreground">Your choices:</strong> You can ask us to
                  correct your details or withdraw your consent, and we will respond as soon as
                  reasonably possible.
                </p>
                <p>
                  <strong className="text-foreground">Vendors&apos; own duties:</strong> Vendors
                  must use your details only to respond to that request. They must not share your
                  details with others, add you to marketing lists without your consent, or contact
                  you through other channels for unrelated offers.
                </p>
                <p>
                  <strong className="text-foreground">Spam and safety:</strong> We may use phone
                  number checks, duplicate-request checks, and rate limits to prevent abuse and keep
                  the platform safe.
                </p>
                <p>
                  <strong className="text-foreground">Contact us about your data:</strong> For
                  questions, corrections, withdrawing consent, or asking us to delete your lead
                  details earlier, email{' '}
                  <a href={`mailto:${resolvedEmail}`} className="text-brand underline">
                    {resolvedEmail}
                  </a>{' '}
                  or contact us on{' '}
                  <a href={resolvedTelHref} className="text-brand underline">
                    {resolvedPhoneDisplay}
                  </a>
                  .
                </p>
              </section>

              <h3 className="font-bold text-foreground">7. Contact for Complaints</h3>
              <p>
                If you have a privacy question or complaint, email{' '}
                <a href={`mailto:${resolvedEmail}`} className="text-brand underline">
                  {resolvedEmail}
                </a>{' '}
                or contact us on phone / WhatsApp at{' '}
                <a href={resolvedTelHref} className="text-brand underline">
                  {resolvedPhoneDisplay}
                </a>
                .
              </p>
              {hasGrievanceOfficer && (
                <p>
                  <strong className="text-foreground">Grievance Officer:</strong>{' '}
                  {resolvedGrievanceName ? (
                    <strong className="text-foreground">{resolvedGrievanceName}</strong>
                  ) : null}
                  {resolvedGrievanceName && resolvedGrievanceAddress ? ' — ' : null}
                  {resolvedGrievanceAddress || null}
                </p>
              )}
            </div>
          )}

          {activeTab === 'refund' && (
            <div className="space-y-3.5">
              <p>
                At <strong className="text-foreground">{LEGAL_ENTITY_INFO.brandName}</strong>{' '}
                (operated by <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>
                ), we aim to keep cancellations and refunds clear and fair for freshly prepared food
                orders and vendor plans.
              </p>
              <h3 className="font-bold text-foreground">
                1. Curated Boxes &amp; Direct Vendor Orders
              </h3>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="text-foreground">Independent Vendor Orders:</strong> Orders
                  confirmed directly with an independent vendor over WhatsApp or UPI follow that
                  vendor&apos;s own cancellation and refund terms.
                </li>
                <li>
                  <strong className="text-foreground">
                    FindMyBites Curated Boxes (Mystery Boxes &amp; BOX &amp; BITE):
                  </strong>{' '}
                  Orders cancelled at least <strong>24 hours</strong> before the scheduled delivery
                  date (or 4 hours before the preparation slot for standard curated boxes) are
                  eligible for a full refund.
                </li>
                <li>
                  <strong className="text-foreground">Perishable / Custom Orders:</strong> Once
                  baking, custom decoration, or catering preparation has started, cancellations are
                  not eligible for a refund.
                </li>
                <li>
                  <strong className="text-foreground">Damaged or Wrong Item:</strong> If a curated
                  box arrives damaged in transit or differs from your confirmed order, share a photo
                  on WhatsApp ({resolvedPhoneDisplay}) or email ({resolvedEmail}) within{' '}
                  <strong>4 hours</strong> of delivery for a full refund or free replacement.
                </li>
              </ul>
              <h3 className="font-bold text-foreground">2. Vendor Business Plan Requests</h3>
              <p>
                Automated recurring subscriptions are launching soon; current plan requests are
                confirmed directly over WhatsApp or UPI. Once recurring billing is live, vendors can
                cancel monthly or annual auto-pay anytime from the Vendor Dashboard to stop future
                renewals, while already-billed periods stay active until the end of the current
                cycle. Duplicate or accidental charges reported within 7 days are refunded in full.
              </p>
              <h3 className="font-bold text-foreground">3. Refund Processing Timeline</h3>
              <p>
                Approved refunds for direct UPI payments are initiated within{' '}
                <strong>2 business days</strong>. Once online checkout launches, approved online
                refunds will be initiated within <strong>2 business days</strong> and typically
                credited to the original payment method within <strong>5–7 business days</strong> via
                Razorpay.
              </p>
            </div>
          )}

          {activeTab === 'shipping' && (
            <div className="space-y-3.5">
              <p>
                This Shipping &amp; Delivery Policy applies to curated boxes and storefront services
                offered through{' '}
                <strong className="text-foreground">{LEGAL_ENTITY_INFO.brandName}</strong> (operated
                by <strong className="text-foreground">{LEGAL_ENTITY_INFO.legalName}</strong>).
              </p>
              <h3 className="font-bold text-foreground">
                1. Independent Vendor Orders &amp; Curated Boxes
              </h3>
              <p>
                Independent vendors manage their own delivery areas, pickup slots, and delivery fees
                directly with customers. FindMyBites curated dessert and Mystery Boxes are made to
                order and delivered across Hyderabad on the delivery date and slot confirmed on
                WhatsApp (standard advance notice is <strong>24 hours</strong>).
              </p>
              <h3 className="font-bold text-foreground">
                2. BOX &amp; BITE Corporate Gifting Hampers
              </h3>
              <p>
                Sample hampers ship within <strong>2–4 business days</strong> via tracked courier
                partners (Hyderabad metro deliveries typically arrive within 24–48 hours). Bulk
                corporate orders are dispatched according to the schedule confirmed directly with
                our team.
              </p>
              <h3 className="font-bold text-foreground">3. Digital Vendor Storefront Plans</h3>
              <p>
                FindMyBites Vendor Business Plan features are digital services with no physical
                shipping required. Current plan requests are activated after confirmation over
                WhatsApp or UPI, and once automated subscriptions launch, activation will happen
                automatically after payment confirmation.
              </p>
              <h3 className="font-bold text-foreground">4. Delivery Support</h3>
              <p>
                For delivery tracking or rescheduling, reach us at{' '}
                <strong className="text-foreground">{resolvedPhoneDisplay}</strong> or{' '}
                <a href={`mailto:${resolvedEmail}`} className="text-brand underline">
                  {resolvedEmail}
                </a>
                .
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-5 py-3 text-xs text-muted-foreground">
          <span>
            {LEGAL_ENTITY_INFO.brandName} · {LEGAL_ENTITY_INFO.legalName} · {resolvedEmail} ·{' '}
            {resolvedPhoneDisplay}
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
