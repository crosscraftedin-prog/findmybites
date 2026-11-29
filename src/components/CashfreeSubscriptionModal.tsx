import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Vendor } from '../data/vendors';
import {
  cancelCashfreeSubscription,
  createCashfreeSubscription,
  getCashfreeConfig,
  getVendorCashfreeSubscription,
  launchCashfreeSubscriptionCheckout,
  verifyCashfreeSubscription,
  type CashfreeBillingCycle,
  type CashfreeConfigResponse,
  type CashfreeSubscriptionRecord,
} from '../services/cashfreeSubscriptionService';

interface CashfreeSubscriptionModalProps {
  isOpen: boolean;
  vendor: Vendor | null;
  user: User | null;
  initialBillingCycle?: CashfreeBillingCycle;
  onClose: () => void;
  onSubscriptionUpdated: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const ACTIVE_STATUSES = new Set(['ACTIVE', 'BANK_APPROVAL_PENDING', 'AUTHENTICATED']);

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function CashfreeSubscriptionModal({
  isOpen,
  vendor,
  user,
  initialBillingCycle = 'monthly',
  onClose,
  onSubscriptionUpdated,
  onNotify,
}: CashfreeSubscriptionModalProps) {
  const [billingCycle, setBillingCycle] = useState<CashfreeBillingCycle>(initialBillingCycle);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [config, setConfig] = useState<CashfreeConfigResponse | null>(null);
  const [existingSub, setExistingSub] = useState<CashfreeSubscriptionRecord | null>(null);
  const [pendingSubId, setPendingSubId] = useState<string | null>(null);
  const [pendingAuthLink, setPendingAuthLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !vendor) return;
    setBillingCycle(initialBillingCycle);
    setCustomerName(user?.displayName || vendor.name || '');
    setCustomerEmail(user?.email || '');
    const digits = (vendor.whatsappNumber || '').replace(/\D/g, '');
    setCustomerPhone(digits.length >= 10 ? digits.slice(-10) : digits);
    setErrorMsg(null);
    setStatusMsg(null);
    setConfirmCancel(false);
    setPendingSubId(null);
    setPendingAuthLink(null);

    let cancelled = false;
    setLoading(true);
    Promise.all([
      getCashfreeConfig(),
      user ? getVendorCashfreeSubscription(vendor.id, user).catch(() => null) : Promise.resolve(null),
    ])
      .then(([cfg, subInfo]) => {
        if (cancelled) return;
        setConfig(cfg);
        setExistingSub(subInfo?.subscription ?? null);
        if (
          subInfo?.subscription &&
          !ACTIVE_STATUSES.has(subInfo.subscription.status) &&
          subInfo.subscription.status !== 'CANCELLED'
        ) {
          setPendingSubId(subInfo.subscription.subscriptionId);
          setPendingAuthLink(subInfo.subscription.authLink || null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load Cashfree configuration.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, vendor, user, initialBillingCycle]);

  if (!isOpen || !vendor) return null;

  const monthlyInr = config?.plans.monthlyInr ?? 499;
  const annualInr = config?.plans.annualInr ?? 4990;
  const selectedAmount = billingCycle === 'annual' ? annualInr : monthlyInr;
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/db/subscriptions/cashfree/webhook`
      : 'https://www.findmybites.com/api/db/subscriptions/cashfree/webhook';

  const isAlreadyActive =
    Boolean(existingSub && ACTIVE_STATUSES.has(existingSub.status.toUpperCase()));

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setStatusMsg(`Webhook URL: ${webhookUrl}`);
    }
  };

  const handleStartCheckout = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (!customerName.trim()) {
      setErrorMsg('Please enter your billing name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setErrorMsg('Please enter a valid email address for receipts.');
      return;
    }
    if (cleanPhone.length < 10) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number for UPI AutoPay / eNACH.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createCashfreeSubscription(
        {
          vendorId: vendor.id,
          billingCycle,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: cleanPhone.slice(-10),
        },
        user
      );

      setPendingSubId(created.subscriptionId);
      setPendingAuthLink(created.authLink || null);
      try {
        sessionStorage.setItem(
          'fmb_pending_cf_sub',
          JSON.stringify({ subscriptionId: created.subscriptionId, vendorId: vendor.id })
        );
      } catch {
        // ignore storage errors
      }

      setStatusMsg('Opening Cashfree Subscriptions checkout…');
      const launchRes = await launchCashfreeSubscriptionCheckout(
        created.subsSessionId,
        created.mode
      );
      if (launchRes.error) {
        setErrorMsg(launchRes.error);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start Cashfree subscription checkout.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyStatus = async (subIdToVerify?: string) => {
    const targetSubId = subIdToVerify || pendingSubId || existingSub?.subscriptionId;
    if (!targetSubId) return;
    setErrorMsg(null);
    setVerifying(true);
    try {
      const result = await verifyCashfreeSubscription(targetSubId, user);
      setExistingSub(result.subscription);
      setStatusMsg(result.message);
      if (result.activated) {
        await onSubscriptionUpdated();
        onNotify(result.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not verify Cashfree subscription.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!existingSub?.subscriptionId) return;
    setErrorMsg(null);
    setCancelling(true);
    try {
      const res = await cancelCashfreeSubscription(existingSub.subscriptionId, user);
      setExistingSub(res.subscription);
      setConfirmCancel(false);
      setStatusMsg(res.message);
      await onSubscriptionUpdated();
      onNotify('Cashfree monthly auto-pay cancelled.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to cancel subscription.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cf-sub-modal-title"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Cashfree subscription checkout"
          className="absolute right-4 top-4 grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        <div className="pr-8">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Cashfree Payments · Recurring Auto-Pay
            {config?.mode === 'sandbox' && (
              <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] uppercase text-amber-700 dark:text-amber-300">
                Sandbox
              </span>
            )}
          </div>
          <h2 id="cf-sub-modal-title" className="mt-2 text-lg font-extrabold text-foreground">
            Business Plan Subscription
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Storefront: <strong className="text-foreground">{vendor.name}</strong> · 0% commission
            direct ordering, UPI checkout &amp; priority ranking.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-brand" />
            Loading Cashfree billing details…
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Active Subscription Card */}
            {isAlreadyActive && existingSub && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="text-xs">
                      <p className="font-extrabold text-emerald-800 dark:text-emerald-200">
                        Active Cashfree Subscription ({existingSub.status})
                      </p>
                      <p className="mt-0.5 text-emerald-900/80 dark:text-emerald-200/80">
                        {existingSub.billingCycle === 'annual'
                          ? `Annual Plan · ${formatInr(existingSub.amountInr)}/year`
                          : `Monthly Auto-Pay · ${formatInr(existingSub.amountInr)}/month`}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                        ID: {existingSub.subscriptionId}
                      </p>
                      {existingSub.nextScheduleDate && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Next billing: {new Date(existingSub.nextScheduleDate).toLocaleDateString('en-IN')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifyStatus(existingSub.subscriptionId)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand disabled:opacity-50"
                  >
                    <RefreshCw className={`size-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    Sync Status
                  </button>

                  {!confirmCancel ? (
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      Cancel Auto-Pay
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => void handleCancelSubscription()}
                        className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {cancelling ? 'Cancelling…' : 'Confirm Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(false)}
                        className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-muted-foreground"
                      >
                        Keep Plan
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Setup Notice when Cashfree env vars are not yet added */}
            {config && !config.configured && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-2">
                    <p className="font-extrabold text-foreground">
                      Cashfree API Keys Not Configured Yet
                    </p>
                    <p className="text-muted-foreground">
                      Add <code className="rounded bg-background px-1 py-0.5 font-mono">CASHFREE_APP_ID</code>,{' '}
                      <code className="rounded bg-background px-1 py-0.5 font-mono">CASHFREE_SECRET_KEY</code>,{' '}
                      <code className="rounded bg-background px-1 py-0.5 font-mono">CASHFREE_WEBHOOK_SECRET</code>, and{' '}
                      <code className="rounded bg-background px-1 py-0.5 font-mono">CASHFREE_ENV</code> in{' '}
                      <strong>Settings → Secrets</strong> to activate live or sandbox Cashfree Auto-Pay checkout.
                    </p>
                    <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5">
                      <span className="truncate font-mono text-[11px] text-foreground">
                        {webhookUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyWebhook()}
                        className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded bg-muted px-2 py-1 text-[11px] font-bold text-foreground hover:bg-accent"
                      >
                        {copiedWebhook ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                        {copiedWebhook ? 'Copied' : 'Copy Webhook'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Checkout Form (shown when not already active) */}
            {!isAlreadyActive && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      billingCycle === 'monthly'
                        ? 'border-brand bg-brand-soft/40'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-foreground">Monthly Auto-Pay</p>
                    <p className="mt-1 text-lg font-black text-brand">
                      {formatInr(monthlyInr)}
                      <span className="text-xs font-semibold text-muted-foreground">/mo</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      UPI AutoPay · Card · eNACH
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      billingCycle === 'annual'
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-border bg-background hover:border-emerald-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-extrabold text-foreground">Yearly Plan</p>
                      <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        2 Mo Free
                      </span>
                    </div>
                    <p className="mt-1 text-lg font-black text-emerald-600 dark:text-emerald-400">
                      {formatInr(annualInr)}
                      <span className="text-xs font-semibold text-muted-foreground">/yr</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Auto-renews annually · Save ₹998
                    </p>
                  </button>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-background p-3.5">
                  <p className="text-xs font-extrabold text-foreground">
                    Billing Contact (for Cashfree Mandate &amp; Receipts)
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="block text-xs">
                      <span className="font-semibold text-muted-foreground">Full Name</span>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Owner / Business name"
                        className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-brand"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-muted-foreground">10-Digit Mobile (UPI/SMS)</span>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="9876543210"
                        className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-brand"
                      />
                    </label>
                  </div>
                  <label className="block text-xs">
                    <span className="font-semibold text-muted-foreground">Billing Email</span>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="owner@bakery.com"
                      className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-brand"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Sparkles className="size-3.5 text-brand" />
                    <span>
                      Due today: <strong className="text-foreground">{formatInr(selectedAmount)}</strong>{' '}
                      ({billingCycle === 'annual' ? 'billed yearly' : 'auto-debited monthly'})
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Cancel anytime
                  </span>
                </div>
              </>
            )}

            {statusMsg && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {statusMsg}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {/* Pending mandate verification helper */}
            {pendingSubId && !isAlreadyActive && (
              <div className="rounded-xl border border-brand-border bg-brand-soft/30 p-3 text-xs">
                <p className="font-bold text-foreground">
                  Already approved the Cashfree Auto-Pay mandate?
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifyStatus(pendingSubId)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`size-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    {verifying ? 'Verifying with Cashfree…' : 'Verify & Activate Business Plan'}
                  </button>
                  {pendingAuthLink && /^https:\/\//i.test(pendingAuthLink) && (
                    <a
                      href={pendingAuthLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand"
                    >
                      Open Cashfree Link
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Primary Action Footer */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                Close
              </button>
              {!isAlreadyActive && (
                <button
                  type="button"
                  disabled={submitting || !config?.configured}
                  onClick={() => void handleStartCheckout()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Creating Subscription…
                    </>
                  ) : (
                    <>
                      <CreditCard className="size-3.5" />
                      Pay {formatInr(selectedAmount)} &amp; Enable Cashfree Auto-Pay
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
