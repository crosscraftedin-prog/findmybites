import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  User,
  XCircle,
} from 'lucide-react';
import {
  BakerRespondLeadDetails,
  fetchBakerRespondLead,
  submitBakerLeadResponse,
} from '../services/leadsService';

interface BakerLeadRespondPageProps {
  token: string;
  onBackHome: () => void;
}

const QUICK_DECLINE_REASONS = [
  'Fully booked for this date',
  'Outside my delivery area',
  'Item not on my menu',
  'Unable to take orders right now',
];

export const BakerLeadRespondPage: React.FC<BakerLeadRespondPageProps> = ({
  token,
  onBackHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lead, setLead] = useState<BakerRespondLeadDetails | null>(null);

  const [submitting, setSubmitting] = useState<'accept' | 'decline' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declineMessage, setDeclineMessage] = useState<string | null>(null);
  const [justAccepted, setJustAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setDeclineMessage(null);
    setJustAccepted(false);

    fetchBakerRespondLead(token)
      .then((res) => {
        if (!active) return;
        setLead(res.lead);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Could not load this enquiry.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!lead || submitting) return;
    setSubmitting('accept');
    setActionError(null);
    try {
      const res = await submitBakerLeadResponse(token, { action: 'accept' });
      if (res.lead) {
        setLead(res.lead);
      }
      setJustAccepted(true);
      setDeclineOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not accept this enquiry.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleDecline = async () => {
    if (!lead || submitting) return;
    setSubmitting('decline');
    setActionError(null);
    try {
      const res = await submitBakerLeadResponse(token, {
        action: 'decline',
        reason: declineReason.trim() || undefined,
      });
      setDeclineMessage(
        res.message ||
          'Thank you for letting us know. We have passed this enquiry to another matching baker.'
      );
      setLead((prev) =>
        prev
          ? {
              ...prev,
              status: 'lost',
              declinedAtIso: new Date().toISOString(),
              lostReason: declineReason.trim() || prev.lostReason,
            }
          : prev
      );
      setDeclineOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not decline this enquiry.');
    } finally {
      setSubmitting(null);
    }
  };

  const isAccepted =
    Boolean(lead) &&
    (lead!.status === 'accepted' ||
      lead!.status === 'replied' ||
      lead!.status === 'ordered' ||
      Boolean(lead!.acceptedAtIso));

  const isDeclinedOrClosed =
    Boolean(lead) &&
    !isAccepted &&
    (lead!.status === 'lost' ||
      lead!.status === 'rejected_spam' ||
      Boolean(lead!.declinedAtIso));

  const isActionable = Boolean(lead) && !isAccepted && !isDeclinedOrClosed;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900 flex flex-col">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur px-4 py-3.5">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="text-left focus:outline-none"
          >
            <div className="text-base font-extrabold tracking-tight text-stone-900">
              FindMyBites
            </div>
            <div className="text-[11px] font-medium text-stone-500">
              Baker Enquiry Response
            </div>
          </button>
          {lead?.reference && (
            <span className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-mono font-bold text-stone-700">
              {lead.reference}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:py-10">
        <div className="max-w-lg mx-auto">
          {loading ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
              <Loader2 className="w-7 h-7 animate-spin text-amber-700 mx-auto mb-3" />
              <p className="text-sm font-semibold text-stone-700">
                Loading enquiry details…
              </p>
            </div>
          ) : loadError || !lead ? (
            <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-stone-900">
                  Link unavailable
                </h1>
                <p className="text-sm text-stone-600 mt-1">
                  {loadError || 'This enquiry link is invalid or has expired.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-stone-800 transition-colors"
              >
                Go to FindMyBites
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Baker Greeting & Status Banner */}
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                      For {lead.vendorName}
                    </p>
                    <h1 className="text-xl font-extrabold text-stone-900 mt-0.5 leading-tight">
                      {lead.itemNeeded}
                    </h1>
                  </div>
                  {isAccepted ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Accepted
                    </span>
                  ) : isDeclinedOrClosed ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-600">
                      <XCircle className="w-3.5 h-3.5" />
                      Declined
                    </span>
                  ) : (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                      <Clock className="w-3.5 h-3.5" />
                      Awaiting Reply
                    </span>
                  )}
                </div>

                {/* Key Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-stone-50 border border-stone-200/80 p-3.5 text-sm">
                  <div className="flex items-start gap-2.5">
                    <Calendar className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                        Event / Needed Date
                      </div>
                      <div className="font-bold text-stone-900">{lead.dateNeeded}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                        Area / Locality
                      </div>
                      <div className="font-bold text-stone-900">{lead.locality}</div>
                    </div>
                  </div>

                  {typeof lead.budgetInr === 'number' && lead.budgetInr > 0 && (
                    <div className="flex items-start gap-2.5">
                      <IndianRupee className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                          Approx. Budget
                        </div>
                        <div className="font-bold text-stone-900">
                          ₹{lead.budgetInr.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2.5">
                    <User className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                        Customer
                      </div>
                      <div className="font-bold text-stone-900">
                        {isAccepted && lead.customerName
                          ? lead.customerName
                          : lead.customerNameMasked || 'Protected until accepted'}
                      </div>
                    </div>
                  </div>
                </div>

                {lead.notes && (
                  <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500 mb-1">
                      Customer Notes
                    </div>
                    <p className="text-sm text-stone-800 whitespace-pre-wrap leading-relaxed">
                      {lead.notes}
                    </p>
                  </div>
                )}

                {actionError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{actionError}</span>
                  </div>
                )}

                {/* State 1: Actionable (Accept or Decline) */}
                {isActionable && (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>0% commission on WhatsApp orders.</strong> Tap{' '}
                        <strong>Accept Enquiry</strong> to unlock the customer&apos;s phone number
                        and automatically send them your direct WhatsApp chat link.
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={handleAccept}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                    >
                      {submitting === 'accept' ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Accepting…
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-5 h-5" />
                          Accept Enquiry &amp; Unlock Contact
                        </>
                      )}
                    </button>

                    {!declineOpen ? (
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => setDeclineOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-60 transition-colors"
                      >
                        <XCircle className="w-4 h-4 text-stone-500" />
                        Decline — Pass to Another Baker
                      </button>
                    ) : (
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3">
                        <div className="text-xs font-bold text-stone-800">
                          Can&apos;t take this order? We&apos;ll pass it to another matching baker right away.
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_DECLINE_REASONS.map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setDeclineReason(r)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                declineReason === r
                                  ? 'border-stone-900 bg-stone-900 text-white'
                                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                          maxLength={180}
                          placeholder="Optional reason (e.g. booked on this date)"
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={submitting !== null}
                            onClick={handleDecline}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
                          >
                            {submitting === 'decline' ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Passing enquiry…
                              </>
                            ) : (
                              'Confirm Decline'
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={submitting !== null}
                            onClick={() => setDeclineOpen(false)}
                            className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-100"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-center text-stone-500 leading-relaxed">
                      If not accepted within 2 daytime hours (9:00 AM – 9:00 PM IST), this enquiry
                      automatically moves to another matching baker.
                    </p>
                  </div>
                )}

                {/* State 2: Accepted — Show Unlocked Contact & Direct WhatsApp Reply */}
                {isAccepted && (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        {justAccepted
                          ? 'Enquiry accepted! Customer contact unlocked.'
                          : 'You have accepted this enquiry.'}
                      </div>
                      <p className="text-xs text-emerald-800 leading-relaxed">
                        We&apos;ve also sent the customer your direct WhatsApp chat link so they
                        know you&apos;re available. Reach out now to confirm flavours, customisation,
                        and pricing.
                      </p>

                      {lead.customerPhone && (
                        <div className="rounded-lg bg-white border border-emerald-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                              Customer Phone
                            </div>
                            <div className="text-base font-extrabold text-stone-900">
                              {lead.customerName ? `${lead.customerName} · ` : ''}
                              {lead.customerPhone}
                            </div>
                          </div>
                          <a
                            href={`tel:${lead.customerPhone.replace(/[^\d+]/g, '')}`}
                            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            Call
                          </a>
                        </div>
                      )}
                    </div>

                    {lead.vendorReplyWaUrl && (
                      <a
                        href={lead.vendorReplyWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-[#1ebe5d] transition-colors"
                      >
                        <MessageCircle className="w-5 h-5" />
                        Message Customer on WhatsApp
                      </a>
                    )}
                  </div>
                )}

                {/* State 3: Declined / Passed */}
                {isDeclinedOrClosed && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-1.5">
                    <div className="text-sm font-extrabold text-stone-900">
                      Enquiry closed for your kitchen
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {declineMessage ||
                        'This enquiry has been declined or reassigned to another matching baker on FindMyBites.'}
                    </p>
                  </div>
                )}
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="text-xs font-semibold text-stone-500 hover:text-stone-800 underline underline-offset-2"
                >
                  Open FindMyBites
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
