import { FormEvent, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MapPin,
  MessageSquareQuote,
  Phone,
  ShieldCheck,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { formatMoney, type Vendor } from '../data/vendors';
import {
  DEFAULT_LEAD_ROUTING_MODE,
  type LeadRoutingMode,
  isAdminReviewRoutingMode,
  normalizeIndianMobile,
} from '../data/leads';
import {
  formatPerGuestPriceLabel,
  getEffectiveProductPriceUsd,
  isPerGuestPriced,
} from '../utils/shopVisibility';
import {
  fetchVendorResponseHint,
  submitCustomerLead,
  trackLeadFormOpened,
  type SubmitLeadResult,
} from '../services/leadsService';

interface LeadQuoteModalProps {
  vendor: Vendor | null;
  initialItem?: string;
  initialProductId?: string;
  defaultLocality?: string;
  leadRoutingMode?: LeadRoutingMode;
  user?: User | null;
  onClose: () => void;
  onOpenPrivacyPolicy?: () => void;
}

function getDefaultDateIso(): string {
  const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function LeadQuoteModal({
  vendor,
  initialItem,
  initialProductId,
  defaultLocality,
  leadRoutingMode = DEFAULT_LEAD_ROUTING_MODE,
  user,
  onClose,
  onOpenPrivacyPolicy,
}: LeadQuoteModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [itemNeeded, setItemNeeded] = useState('');
  const [dateNeeded, setDateNeeded] = useState(getDefaultDateIso);
  const [locality, setLocality] = useState('');
  const [budgetInr, setBudgetInr] = useState('');
  const [guestCount, setGuestCount] = useState('');
  const [notes, setNotes] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [whatsappMarketingOptIn, setWhatsappMarketingOptIn] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitLeadResult | null>(null);
  const [avgReplyHoursHint, setAvgReplyHoursHint] = useState<number | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const trackedVendorIdRef = useRef<string | null>(null);

  const selectedProduct =
    vendor && initialProductId
      ? vendor.products.find((p) => p.id === initialProductId) ?? null
      : null;
  const requiresGuestCount = Boolean(selectedProduct && isPerGuestPriced(selectedProduct));
  const minGuestCount =
    selectedProduct?.minOrderQty && selectedProduct.minOrderQty > 1
      ? selectedProduct.minOrderQty
      : 1;

  useEffect(() => {
    if (!vendor) {
      trackedVendorIdRef.current = null;
      return;
    }
    const matchedProd = initialProductId
      ? vendor.products.find((p) => p.id === initialProductId) ?? null
      : null;
    setName(user?.displayName || '');
    setPhone('');
    setItemNeeded(initialItem?.trim() || vendor.category || '');
    setDateNeeded(getDefaultDateIso());
    setLocality(defaultLocality?.trim() || [vendor.area, vendor.city].filter(Boolean).join(', '));
    setBudgetInr('');
    setGuestCount(
      matchedProd && isPerGuestPriced(matchedProd) && matchedProd.minOrderQty && matchedProd.minOrderQty > 1
        ? String(matchedProd.minOrderQty)
        : ''
    );
    setNotes('');
    setConsentAccepted(false);
    setWhatsappOptIn(false);
    setWhatsappMarketingOptIn(false);
    setHoneypot('');
    setErrorMsg(null);
    setResult(null);
    setAvgReplyHoursHint(null);
    setCopiedRef(false);

    if (trackedVendorIdRef.current !== vendor.id) {
      trackedVendorIdRef.current = vendor.id;
      void trackLeadFormOpened();
    }

    let cancelled = false;
    if (!isAdminReviewRoutingMode(leadRoutingMode)) {
      void fetchVendorResponseHint(vendor.id).then((res) => {
        if (!cancelled) {
          setAvgReplyHoursHint(res.avgReplyHours);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [vendor, initialItem, initialProductId, defaultLocality, leadRoutingMode, user]);

  useEffect(() => {
    if (!vendor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vendor, onClose]);

  if (!vendor) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your name.');
      return;
    }

    const phoneCheck = normalizeIndianMobile(phone);
    if (!phoneCheck.ok) {
      setErrorMsg(phoneCheck.error);
      return;
    }

    const trimmedItem = itemNeeded.trim();
    if (trimmedItem.length < 2) {
      setErrorMsg('Please describe what you need.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateNeeded)) {
      setErrorMsg('Please select the date you need it.');
      return;
    }

    const trimmedLocality = locality.trim();
    if (trimmedLocality.length < 2) {
      setErrorMsg('Please enter your locality or city.');
      return;
    }

    if (!consentAccepted) {
      setErrorMsg(
        'Please tick the consent box to share these details with FindMyBites and the vendors it chooses.'
      );
      return;
    }

    const parsedBudget = budgetInr.trim() ? Number(budgetInr.trim()) : undefined;
    if (parsedBudget !== undefined && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      setErrorMsg('Please enter a valid budget amount.');
      return;
    }

    let guestNotePrefix = '';
    if (requiresGuestCount) {
      const parsedGuests = Math.round(Number(guestCount));
      if (!Number.isFinite(parsedGuests) || parsedGuests < minGuestCount || parsedGuests > 20000) {
        setErrorMsg(
          minGuestCount > 1
            ? `Please enter guest count (minimum ${minGuestCount} guests for this item).`
            : 'Please enter the estimated guest count.'
        );
        return;
      }
      guestNotePrefix = `Guest count: ${parsedGuests}`;
    }

    const combinedNotes = [guestNotePrefix, notes.trim()].filter(Boolean).join(' · ') || undefined;

    setSubmitting(true);
    try {
      const submitted = await submitCustomerLead(
        {
          vendorId: vendor.id,
          name: trimmedName,
          phone: phoneCheck.normalized,
          itemNeeded: trimmedItem,
          productId: initialProductId,
          dateNeeded,
          locality: trimmedLocality,
          budgetInr: parsedBudget && parsedBudget > 0 ? Math.round(parsedBudget) : undefined,
          notes: combinedNotes,
          consentAccepted: true,
          whatsappOptIn,
          whatsappMarketingOptIn,
          website: honeypot,
        },
        user
      );
      setResult(submitted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send your quote request.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAdminFirst = isAdminReviewRoutingMode(result?.routingMode ?? leadRoutingMode);
  const replyHoursToShow = isAdminFirst ? null : (result?.avgReplyHours ?? avgReplyHoursHint);

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-quote-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-brand">
              <MessageSquareQuote className="size-3.5" aria-hidden="true" />
              Get a Quote on FindMyBites
            </p>
            <h2 id="lead-quote-modal-title" className="mt-0.5 truncate text-lg font-extrabold text-foreground">
              {result && isAdminFirst ? 'Request received' : vendor.name}
            </h2>
            {!(result && isAdminFirst) && (
              <p className="truncate text-xs text-muted-foreground">
                {vendor.category} · {vendor.area ? `${vendor.area}, ` : ''}{vendor.city}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quote form"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-5">
          {result ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="size-6" aria-hidden="true" />
                </span>
                {isAdminFirst ? (
                  <h3 className="mt-3 text-base font-extrabold text-foreground leading-snug">
                    Request received. We will match you with the right baker and they will reply to
                    you soon.
                  </h3>
                ) : (
                  <>
                    <h3 className="mt-3 text-lg font-extrabold text-foreground">
                      Request sent to {result.vendorName || vendor.name}.
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Keep your reference number handy while the vendor reviews your request.
                    </p>
                  </>
                )}

                <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2">
                  <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                    Ref:
                  </span>
                  <span className="font-mono text-sm font-extrabold text-foreground">
                    {result.reference}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(result.reference);
                      setCopiedRef(true);
                      window.setTimeout(() => setCopiedRef(false), 2000);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                  >
                    {copiedRef ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                    {copiedRef ? 'Copied' : 'Copy'}
                  </button>
                </div>

                {!isAdminFirst && replyHoursToShow !== null && (
                  <p className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-full bg-background/80 px-3 py-1 text-xs font-semibold text-foreground">
                    <Clock className="size-3.5 text-brand" aria-hidden="true" />
                    Usually replies within {replyHoursToShow}{' '}
                    {replyHoursToShow === 1 ? 'hour' : 'hours'}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full cursor-pointer rounded-xl bg-brand px-4 py-3 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Honeypot field hidden from real users */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="lead-website">Website</label>
                <input
                  id="lead-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {!isAdminFirst && avgReplyHoursHint !== null && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Usually replies within {avgReplyHoursHint}{' '}
                  {avgReplyHoursHint === 1 ? 'hour' : 'hours'}
                </div>
              )}

              {/* 1. Name */}
              <div>
                <label htmlFor="lead-name" className="block text-xs font-bold text-foreground">
                  1. Your Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1">
                  <UserIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="lead-name"
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* 2. Indian Mobile Number */}
              <div>
                <label htmlFor="lead-phone" className="block text-xs font-bold text-foreground">
                  2. Mobile Number (India) <span className="text-rose-500">*</span>
                </label>
                <div className="mt-1 flex items-center overflow-hidden rounded-xl border border-border bg-background focus-within:border-brand">
                  <span className="inline-flex items-center gap-1 border-r border-border bg-muted/60 px-3 py-2.5 font-mono text-xs font-bold text-muted-foreground">
                    <Phone className="size-3.5" aria-hidden="true" />
                    +91
                  </span>
                  <input
                    id="lead-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={15}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-mono text-sm text-foreground focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isAdminFirst
                    ? 'Your number stays masked until a matched vendor accepts your request.'
                    : `Your number stays masked until ${vendor.name} accepts your request.`}
                </p>
              </div>

              {/* 3. What they need */}
              <div>
                <label htmlFor="lead-item" className="block text-xs font-bold text-foreground">
                  3. What do you need? <span className="text-rose-500">*</span>
                </label>
                <input
                  id="lead-item"
                  type="text"
                  required
                  maxLength={160}
                  value={itemNeeded}
                  onChange={(e) => setItemNeeded(e.target.value)}
                  placeholder="e.g. 1 kg Eggless Belgian Chocolate Birthday Cake"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              {requiresGuestCount && selectedProduct && (
                <div>
                  <label htmlFor="lead-guests" className="block text-xs font-bold text-foreground">
                    Guest count <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative mt-1">
                    <Users className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="lead-guests"
                      type="number"
                      required
                      min={minGuestCount}
                      max={20000}
                      value={guestCount}
                      onChange={(e) => setGuestCount(e.target.value)}
                      placeholder={minGuestCount > 1 ? `Minimum ${minGuestCount} guests` : 'e.g. 50'}
                      className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  {getEffectiveProductPriceUsd(selectedProduct) > 0 && (
                    <p className="mt-1 text-[11px] font-medium text-muted-foreground">
                      Priced at{' '}
                      {formatPerGuestPriceLabel(
                        formatMoney(getEffectiveProductPriceUsd(selectedProduct), 'INR'),
                        selectedProduct
                      )}
                      .
                    </p>
                  )}
                </div>
              )}

              {/* 4 & 5. Date Needed + Locality / City */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="lead-date" className="block text-xs font-bold text-foreground">
                    4. Date Needed <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative mt-1">
                    <Calendar className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="lead-date"
                      type="date"
                      required
                      min={getTodayIso()}
                      value={dateNeeded}
                      onChange={(e) => setDateNeeded(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="lead-locality" className="block text-xs font-bold text-foreground">
                    5. Locality or City <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative mt-1">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="lead-locality"
                      type="text"
                      required
                      maxLength={100}
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      placeholder="e.g. Kukatpally, Hyderabad"
                      className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 6. Details / Message & Optional Budget (visible by default so bakers get real requirements) */}
              <div className="space-y-3 rounded-xl border border-border/80 bg-muted/25 p-3">
                <div>
                  <label htmlFor="lead-notes" className="block text-xs font-bold text-foreground">
                    6. Quantity, Flavour or Details{' '}
                    <span className="font-normal text-muted-foreground">(Helpful for accurate quotes)</span>
                  </label>
                  <textarea
                    id="lead-notes"
                    rows={2}
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Need 1 kg / 2 boxes, eggless, delivery time, message on cake, or any question..."
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-budget" className="block text-[11px] font-semibold text-muted-foreground">
                    Approximate Budget in ₹ (optional)
                  </label>
                  <input
                    id="lead-budget"
                    type="number"
                    min={0}
                    max={10000000}
                    value={budgetInr}
                    onChange={(e) => setBudgetInr(e.target.value)}
                    placeholder="e.g. 1500"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {/* Required Consent Checkbox */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background p-3 text-xs">
                <input
                  type="checkbox"
                  required
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#ef6c22]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  I agree to share these details with FindMyBites and the vendors it chooses to
                  respond to my request. Read our{' '}
                  {onOpenPrivacyPolicy ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onOpenPrivacyPolicy();
                      }}
                      className="cursor-pointer font-bold text-brand underline hover:opacity-80"
                    >
                      Privacy Policy (Quote requests)
                    </button>
                  ) : (
                    <a
                      href="/privacy#privacy-quote-requests"
                      className="font-bold text-brand underline hover:opacity-80"
                    >
                      Privacy Policy (Quote requests)
                    </a>
                  )}
                  .
                </span>
              </label>

              {/* Optional WhatsApp Cloud Notification Opt-In (unchecked by default) */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#16a34a]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Optional:</strong> Send me a WhatsApp
                  confirmation for this enquiry (reply <strong>STOP</strong> anytime to opt out).
                </span>
              </label>

              {/* Separate Customer Marketing Opt-In (unchecked by default) */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={whatsappMarketingOptIn}
                  onChange={(e) => setWhatsappMarketingOptIn(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#16a34a]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Optional offers:</strong> Send me cake and
                  event offers near me on WhatsApp (reply <strong>STOP</strong> anytime to opt out).
                </span>
              </label>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Sending Request…
                  </>
                ) : (
                  <>
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    Send Quote Request
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
