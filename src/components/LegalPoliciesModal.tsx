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
  LEGAL_ENTITY_INFO,
  PRIVACY_LEADS_SECTION_ID,
  PRIVACY_STAMPS_SECTION_ID,
  STAMP_POLICY_EFFECTIVE_DATE,
  STAMP_POLICY_VERSION,
  TERMS_STAMP_CARDS_SECTION_ID,
  TERMS_VENDOR_LEADS_SECTION_ID,
  buildLegalTabDocument,
  resolveLegalParams,
  type LegalPolicyTab,
} from '../data/legalPoliciesContent';
import {
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
} from '../utils/discoverySettings';

export {
  LEGAL_ENTITY_INFO,
  PRIVACY_LEADS_SECTION_ID,
  PRIVACY_STAMPS_SECTION_ID,
  STAMP_POLICY_EFFECTIVE_DATE,
  STAMP_POLICY_VERSION,
  TERMS_STAMP_CARDS_SECTION_ID,
  TERMS_VENDOR_LEADS_SECTION_ID,
  type LegalPolicyTab,
};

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
  stampRetentionMonths?: number;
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

function renderInlineLegalText(text: string, email: string) {
  if (!email || !text.includes(email)) return text;
  const parts = text.split(email);
  return parts.map((segment, idx) => (
    <span key={idx}>
      {segment}
      {idx < parts.length - 1 && (
        <a href={`mailto:${email}`} className="font-semibold text-brand underline">
          {email}
        </a>
      )}
    </span>
  ));
}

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
  stampRetentionMonths,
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
    if (!activeTab || !sectionAnchor) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(sectionAnchor);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeTab, sectionAnchor]);

  if (!activeTab) return null;

  const legalParams = {
    businessName,
    contactEmail,
    contactPhone,
    grievanceOfficerName,
    grievanceOfficerAddress,
    leadRetentionDays,
    stampRetentionMonths,
  };
  const resolved = resolveLegalParams(legalParams);
  const doc = buildLegalTabDocument(activeTab, legalParams);

  const gbpCheck = validateGoogleBusinessProfileUrl(googleBusinessProfileUrl);
  const resolvedGbpUrl = gbpCheck.ok ? gbpCheck.value : '';
  const reviewCheck = validateGoogleReviewUrl(googleReviewUrl);
  const resolvedGoogleReviewUrl = reviewCheck.ok ? reviewCheck.value : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border bg-background px-5 py-4">
          <div>
            <h2 id="legal-modal-title" className="text-lg font-extrabold text-foreground">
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

        {/* Content Body — rendered from shared legalPoliciesContent.ts (identical to crawler HTML) */}
        <div className="space-y-4 overflow-y-auto p-5 text-sm leading-relaxed text-muted-foreground sm:p-6">
          {activeTab === 'contact' ? (
            <div className="space-y-4">
              <p className="text-foreground">{doc.intro}</p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Registered Merchant / Legal Name
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-foreground">
                    {LEGAL_ENTITY_INFO.legalName}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Brands: {resolved.brandName} &amp; {LEGAL_ENTITY_INFO.sisterBrandName}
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
                      href={resolved.telHref}
                      className="flex items-center gap-1.5 font-mono text-sm font-bold text-brand hover:underline"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {resolved.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Official Email Support
                  </p>
                  <div className="mt-1">
                    <a
                      href={`mailto:${resolved.email}`}
                      className="flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
                    >
                      <Mail className="size-4" aria-hidden="true" />
                      {resolved.email}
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

              {resolved.hasGrievanceOfficer && (
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Grievance Officer
                  </p>
                  {resolved.grievanceName && (
                    <p className="mt-1 text-sm font-bold text-foreground">
                      {resolved.grievanceName}
                    </p>
                  )}
                  {resolved.grievanceAddress && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {resolved.grievanceAddress}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              <p className="text-foreground">{doc.intro}</p>

              {doc.sections.map((section) => {
                const cardClass =
                  section.highlight === 'brand'
                    ? 'scroll-mt-4 space-y-2.5 rounded-xl border border-brand/30 bg-brand-soft/20 p-4'
                    : section.highlight === 'neutral'
                      ? 'scroll-mt-4 space-y-2.5 rounded-xl border border-border bg-background/70 p-4'
                      : 'scroll-mt-4 space-y-2.5';

                return (
                  <section key={section.heading} id={section.id} className={cardClass}>
                    {section.meta ? (
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/70 pb-2">
                        <h3 className="font-bold text-foreground">{section.heading}</h3>
                        <p className="text-xs text-muted-foreground">
                          Effective date:{' '}
                          <strong className="text-foreground">
                            {section.meta.effectiveDate}
                          </strong>{' '}
                          · Policy version:{' '}
                          <code className="font-mono text-xs font-semibold text-foreground">
                            {section.meta.policyVersion}
                          </code>
                        </p>
                      </div>
                    ) : (
                      <h3 className="font-bold text-foreground">
                        {section.heading}
                      </h3>
                    )}

                    {section.paragraphs?.map((p, idx) => (
                      <p key={idx}>
                        {p.lead && (
                          <>
                            <strong className="text-foreground">{p.lead}:</strong>{' '}
                          </>
                        )}
                        {renderInlineLegalText(p.text, resolved.email)}
                      </p>
                    ))}

                    {section.bullets && section.bullets.length > 0 && (
                      <ul className="list-disc space-y-1.5 pl-5">
                        {section.bullets.map((b, idx) => (
                          <li key={idx}>
                            {b.lead && (
                              <>
                                <strong className="text-foreground">{b.lead}:</strong>{' '}
                              </>
                            )}
                            {renderInlineLegalText(b.text, resolved.email)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-5 py-3 text-xs text-muted-foreground">
          <span>
            {resolved.brandName} · {LEGAL_ENTITY_INFO.legalName} ·{' '}
            <a href={`mailto:${resolved.email}`} className="text-brand underline">
              {resolved.email}
            </a>{' '}
            ·{' '}
            <a href={resolved.telHref} className="text-brand underline">
              {resolved.phoneDisplay}
            </a>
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
