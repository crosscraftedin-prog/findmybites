import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, CheckCircle2, Loader2 } from 'lucide-react';
import {
  PublicStampCardInfo,
  StampApiError,
  fetchPublicStampCard,
  joinPublicStampCard,
} from '../../services/stampCardsService';
import { STAMP_POLICY_VERSION } from '../../data/legalPoliciesContent';

interface PublicStampJoinPageProps {
  vendorSlug: string;
  onOpenCardPath: (cardPath: string) => void;
  onOpenStampPrivacy: () => void;
  onBackHome: () => void;
}

function getStoredCardPath(vendorSlug: string): string | null {
  try {
    const raw = window.localStorage.getItem(`fmb_stamp_card_${vendorSlug.toLowerCase()}`);
    if (raw && raw.startsWith('/c/')) return raw;
    return null;
  } catch {
    return null;
  }
}

function saveStoredCardPath(vendorSlug: string, cardPath: string): void {
  try {
    window.localStorage.setItem(`fmb_stamp_card_${vendorSlug.toLowerCase()}`, cardPath);
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function PublicStampJoinPage({
  vendorSlug,
  onOpenCardPath,
  onOpenStampPrivacy,
  onBackHome,
}: PublicStampJoinPageProps) {
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [info, setInfo] = useState<PublicStampCardInfo | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [alreadyMemberMsg, setAlreadyMemberMsg] = useState<string | null>(null);
  const [joinedCardPath, setJoinedCardPath] = useState<string | null>(null);
  const [savedCardPath, setSavedCardPath] = useState<string | null>(() =>
    getStoredCardPath(vendorSlug)
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setUnavailable(false);
    setLoadError(null);
    setJoinedCardPath(null);
    setAlreadyMemberMsg(null);
    setSubmitError(null);
    setSavedCardPath(getStoredCardPath(vendorSlug));

    fetchPublicStampCard(vendorSlug)
      .then((data) => {
        if (!active) return;
        setInfo(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof StampApiError && err.status === 404) {
          setUnavailable(true);
        } else {
          setLoadError(err instanceof Error ? err.message : 'Could not load this stamp card.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [vendorSlug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!info || submitting) return;
    setSubmitError(null);
    setAlreadyMemberMsg(null);

    if (!consent) {
      setSubmitError('Please check the box to accept the Stamp cards privacy notice.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await joinPublicStampCard(info.vendorSlug, {
        ...(name.trim() ? { name: name.trim() } : {}),
        phone: phone.trim(),
        consent: true,
        policyVersion: STAMP_POLICY_VERSION,
      });
      if (res.cardPath) {
        saveStoredCardPath(info.vendorSlug, res.cardPath);
        setSavedCardPath(res.cardPath);
        setJoinedCardPath(res.cardPath);
      }
    } catch (err) {
      if (err instanceof StampApiError && err.status === 409) {
        setAlreadyMemberMsg(
          err.message ||
            'You are already a member. Ask the cashier to resend your card link.'
        );
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Could not join this stamp card.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center px-4 py-12">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading stamp card…
        </div>
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="text-2xl font-extrabold text-foreground">Coming soon</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page is not available yet. Please check back later.
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="mt-6 min-h-[44px] cursor-pointer rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground hover:border-brand"
        >
          Back to FindMyBites
        </button>
      </div>
    );
  }

  if (loadError || !info) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
          {loadError || 'Could not load this stamp card.'}
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="mt-5 min-h-[44px] cursor-pointer rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground"
        >
          Back to FindMyBites
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-[80vh] max-w-md px-4 py-8 sm:py-12">
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="bg-brand px-5 py-6 text-brand-foreground">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-foreground/85">
            {info.card.name}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight">{info.storeName}</h1>
          <p className="mt-2 text-sm font-semibold text-brand-foreground/95">
            Collect {info.card.stampsRequired} stamps. Get {info.card.rewardText}.
          </p>

          <div
            className="mt-4 flex flex-wrap gap-1.5"
            aria-label={`${info.card.stampsRequired} stamps needed for reward`}
          >
            {Array.from({ length: Math.min(20, Math.max(3, info.card.stampsRequired)) }).map(
              (_, i) => (
                <span
                  key={i}
                  className="grid size-7 place-items-center rounded-full border border-white/45 bg-white/15 text-[11px] font-bold text-white"
                >
                  {i + 1}
                </span>
              )
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {joinedCardPath ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-extrabold">You&apos;re in!</p>
                  <p className="mt-1 text-sm">
                    Show your phone number at the counter to collect stamps.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenCardPath(joinedCardPath)}
                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-extrabold text-brand-foreground hover:bg-brand-hover"
              >
                Open my stamp card
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>

              <p className="text-center text-xs text-muted-foreground">
                We saved your card link on this phone so you can check your stamps anytime.
              </p>
            </div>
          ) : info.pausedForBilling ? (
            <div className="space-y-4">
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 text-amber-900 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-extrabold">New sign-ups paused</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    New stamp card sign-ups are temporarily paused for {info.storeName}. If you
                    already have a stamp card, your saved stamps remain safe.
                  </p>
                </div>
              </div>

              {savedCardPath && (
                <button
                  type="button"
                  onClick={() => onOpenCardPath(savedCardPath)}
                  className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-extrabold text-brand-foreground hover:bg-brand-hover"
                >
                  Open my saved stamp card
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {savedCardPath && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3">
                  <span className="text-xs font-semibold text-foreground">
                    Already have a card saved on this phone?
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenCardPath(savedCardPath)}
                    className="min-h-[44px] shrink-0 cursor-pointer rounded-lg bg-background px-3 text-xs font-bold text-brand hover:underline"
                  >
                    Open card
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="join-stamp-phone"
                  className="mb-1.5 block text-xs font-bold text-foreground"
                >
                  Mobile number *
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-border bg-background focus-within:border-brand">
                  <span className="select-none border-r border-border bg-muted/40 px-3.5 py-3 text-sm font-semibold text-muted-foreground">
                    +91
                  </span>
                  <input
                    id="join-stamp-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className="min-h-[48px] w-full bg-transparent px-3.5 text-base font-semibold text-foreground focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="join-stamp-name"
                  className="mb-1.5 block text-xs font-bold text-foreground"
                >
                  Your name (optional)
                </label>
                <input
                  id="join-stamp-name"
                  type="text"
                  maxLength={80}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="First name"
                  className="min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/25 p-3.5">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-brand"
                />
                <span className="text-xs leading-relaxed text-foreground">
                  I am 18+ and agree to join {info.storeName}&apos;s stamp card and have my stamps
                  tracked using my mobile number. Read{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenStampPrivacy();
                    }}
                    className="cursor-pointer font-bold text-brand underline"
                  >
                    Privacy Policy (Stamp cards, v{STAMP_POLICY_VERSION})
                  </button>
                  . No marketing messages will be sent.
                </span>
              </label>

              {alreadyMemberMsg && (
                <div
                  role="status"
                  className="space-y-2 rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs font-semibold text-amber-900 dark:text-amber-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{alreadyMemberMsg}</span>
                  </div>
                  {savedCardPath && (
                    <button
                      type="button"
                      onClick={() => onOpenCardPath(savedCardPath)}
                      className="min-h-[44px] w-full cursor-pointer rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      Open my saved card on this phone
                    </button>
                  )}
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Joining…
                  </>
                ) : (
                  <>
                    <Check className="size-5" aria-hidden="true" />
                    Join stamp card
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
