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
import { isPhysicalShopCategory, type Vendor } from '../data/vendors';
import {
  cancelRazorpaySubscription,
  createRazorpaySubscription,
  getRazorpayConfig,
  getVendorRazorpaySubscription,
  launchRazorpaySubscriptionCheckout,
  verifyRazorpaySubscription,
  type RazorpayBillingCycle,
  type RazorpayConfigResponse,
  type RazorpayPaidPlanTier,
  type RazorpaySubscriptionRecord,
} from '../services/razorpayService';

interface RazorpaySubscriptionModalProps {
  isOpen: boolean;
  vendor: Vendor | null;
  user: User | null;
  initialPlanTier?: RazorpayPaidPlanTier;
  initialBillingCycle?: RazorpayBillingCycle;
  onClose: () => void;
  onSubscriptionUpdated: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const ACTIVE_STATUSES = new Set(['active', 'authenticated']);

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function RazorpaySubscriptionModal({
  isOpen,
  vendor,
  user,
  initialPlanTier,
  initialBillingCycle = 'monthly',
  onClose,
  onSubscriptionUpdated,
  onNotify,
}: RazorpaySubscriptionModalProps) {
  const [selectedPlanTier, setSelectedPlanTier] = useState<RazorpayPaidPlanTier>(
    initialPlanTier ?? 'business'
  );
  const [billingCycle, setBillingCycle] = useState<RazorpayBillingCycle>(initialBillingCycle);
  const [foundingOffer, setFoundingOffer] = useState(true);
  const [freeTrial, setFreeTrial] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [config, setConfig] = useState<RazorpayConfigResponse | null>(null);
  const [existingSub, setExistingSub] = useState<RazorpaySubscriptionRecord | null>(null);
  const [pendingSubId, setPendingSubId] = useState<string | null>(null);
  const [pendingShortUrl, setPendingShortUrl] = useState<string | null>(null);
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
    const defaultTier: RazorpayPaidPlanTier =
      initialPlanTier ??
      (vendor.planTier === 'pro' || isPhysicalShopCategory(vendor.category) ? 'pro' : 'business');
    setSelectedPlanTier(defaultTier);
    setBillingCycle(initialBillingCycle);
    setCustomerName(user?.displayName || vendor.name || '');
    setCustomerEmail(user?.email || '');
    const digits = (vendor.whatsappNumber || '').replace(/\D/g, '');
    setCustomerPhone(digits.length >= 10 ? digits.slice(-10) : digits);
    setErrorMsg(null);
    setStatusMsg(null);
    setConfirmCancel(false);
    setPendingSubId(null);
    setPendingShortUrl(null);

    let cancelled = false;
    setLoading(true);
    Promise.all([
      getRazorpayConfig(),
      user ? getVendorRazorpaySubscription(vendor.id, user).catch(() => null) : Promise.resolve(null),
    ])
      .then(([cfg, subInfo]) => {
        if (cancelled) return;
        setConfig(cfg);
        setExistingSub(subInfo?.subscription ?? null);
        if (
          subInfo?.subscription &&
          !ACTIVE_STATUSES.has(subInfo.subscription.status.toLowerCase()) &&
          subInfo.subscription.status.toLowerCase() !== 'cancelled'
        ) {
          setPendingSubId(subInfo.subscription.subscriptionId);
          setPendingShortUrl(subInfo.subscription.shortUrl || null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load Razorpay configuration.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, vendor, user, initialPlanTier, initialBillingCycle]);

  if (!isOpen || !vendor) return null;

  const isProTier = selectedPlanTier === 'pro';
  const selectedPlanName = isProTier ? 'Cafe & Shop Plan' : 'Business Plan';
  const monthlyInr = isProTier
    ? (config?.plans.proMonthlyInr ?? 399)
    : (config?.plans.monthlyInr ?? 299);
  const foundingMonthlyInr = isProTier
    ? (config?.plans.proFoundingMonthlyInr ?? 249)
    : (config?.plans.foundingMonthlyInr ?? 199);
  const foundingVendorLimit = config?.plans.foundingVendorLimit ?? 50;
  const foundingSpotsRemaining = config?.plans.foundingSpotsRemaining ?? foundingVendorLimit;
  const annualInr = isProTier
    ? (config?.plans.proAnnualInr ?? 3990)
    : (config?.plans.annualInr ?? 2990);
  const freeTrialDays = config?.plans.freeTrialDays ?? 30;
  const foundingAvailable = foundingSpotsRemaining > 0;
  const useFoundingRate = billingCycle === 'monthly' && foundingOffer && foundingAvailable;
  const effectiveMonthlyInr = useFoundingRate ? foundingMonthlyInr : monthlyInr;
  const selectedAmount = billingCycle === 'annual' ? annualInr : effectiveMonthlyInr;
  const annualSavingsInr = Math.max(0, monthlyInr * 12 - annualInr);
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/db/subscriptions/razorpay/webhook`
      : 'https://www.findmybites.com/api/db/subscriptions/razorpay/webhook';

  const isAlreadyActive = Boolean(
    existingSub && ACTIVE_STATUSES.has(existingSub.status.toLowerCase())
  );

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setStatusMsg(`Webhook URL: ${webhookUrl}`);
    }
  };

  const handleVerifyStatus = async (
    subIdToVerify?: string,
    paymentId?: string,
    signature?: string
  ) => {
    const targetSubId = subIdToVerify || pendingSubId || existingSub?.subscriptionId;
    if (!targetSubId) return;
    setErrorMsg(null);
    setVerifying(true);
    try {
      const result = await verifyRazorpaySubscription(
        {
          subscriptionId: targetSubId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
        },
        user
      );
      setExistingSub(result.subscription);
      setStatusMsg(result.message);
      if (result.activated) {
        await onSubscriptionUpdated();
        onNotify(result.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not verify Razorpay subscription.');
    } finally {
      setVerifying(false);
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
      setErrorMsg('Please enter a valid 10-digit Indian mobile number for UPI AutoPay / Cards.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createRazorpaySubscription(
        {
          vendorId: vendor.id,
          planTier: selectedPlanTier,
          billingCycle,
          foundingOffer: useFoundingRate,
          freeTrial,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: cleanPhone.slice(-10),
        },
        user
      );

      setPendingSubId(created.subscriptionId);
      setPendingShortUrl(created.shortUrl || null);
      setStatusMsg('Opening Razorpay Subscriptions checkout…');

      const trialLabel = created.freeTrialDays ? ` · ${created.freeTrialDays}-Day Free Trial` : '';
      const checkoutRes = await launchRazorpaySubscriptionCheckout({
        keyId: created.keyId,
        subscriptionId: created.subscriptionId,
        name: `FindMyBites ${selectedPlanName}`,
        description:
          billingCycle === 'annual'
            ? `${vendor.name} · ${selectedPlanName} Annual (₹${annualInr}/yr)${trialLabel}`
            : useFoundingRate
              ? `${vendor.name} · ${selectedPlanName} Founding Monthly (₹${foundingMonthlyInr}/mo)${trialLabel}`
              : `${vendor.name} · ${selectedPlanName} Monthly Auto-Pay (₹${monthlyInr}/mo)${trialLabel}`,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: cleanPhone.slice(-10),
      });

      if (checkoutRes.error) {
        setErrorMsg(checkoutRes.error);
        return;
      }
      if (checkoutRes.cancelled) {
        setStatusMsg('Razorpay checkout closed. You can resume or verify anytime below.');
        return;
      }

      if (checkoutRes.completed) {
        await handleVerifyStatus(
          checkoutRes.razorpay_subscription_id || created.subscriptionId,
          checkoutRes.razorpay_payment_id,
          checkoutRes.razorpay_signature
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start Razorpay subscription checkout.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!existingSub?.subscriptionId) return;
    setErrorMsg(null);
    setCancelling(true);
    try {
      const res = await cancelRazorpaySubscription(existingSub.subscriptionId, user);
      setExistingSub(res.subscription);
      setConfirmCancel(false);
      setStatusMsg(res.message);
      await onSubscriptionUpdated();
      onNotify('Razorpay recurring auto-pay cancelled.');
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
      aria-labelledby="rzp-sub-modal-title"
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
          aria-label="Close Razorpay subscription checkout"
          className="absolute right-4 top-4 grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        <div className="pr-8">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Razorpay · Recurring Auto-Pay
            {config?.mode === 'test' && (
              <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] uppercase text-amber-700 dark:text-amber-300">
                Test Mode
              </span>
            )}
          </div>
          <h2 id="rzp-sub-modal-title" className="mt-2 text-lg font-extrabold text-foreground">
            {selectedPlanName} Subscription
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Storefront: <strong className="text-foreground">{vendor.name}</strong> ·{' '}
            {isProTier
              ? 'Full storefront + Digital Stamp Cards & Counter QR Standee.'
              : 'Priority ranking, custom menu builder & quote/order board.'}
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-brand" />
            Loading Razorpay billing details…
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
                        Active Razorpay Subscription ({existingSub.status.toUpperCase()})
                      </p>
                      <p className="mt-0.5 text-emerald-900/80 dark:text-emerald-200/80">
                        {existingSub.billingCycle === 'annual'
                          ? `Annual Plan · ${formatInr(existingSub.amountInr)}/year`
                          : `Monthly Auto-Pay · ${formatInr(existingSub.amountInr)}/month`}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                        ID: {existingSub.subscriptionId}
                      </p>
                      {existingSub.nextChargeAt && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Next billing: {new Date(existingSub.nextChargeAt).toLocaleDateString('en-IN')}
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

            {/* Setup Notice when Razorpay env vars are not yet added */}
            {config && !config.configured && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-2">
                    <p className="font-extrabold text-foreground">
                      Razorpay API Keys Not Configured Yet
                    </p>
                    <p className="text-muted-foreground">
                      Add <code className="rounded bg-background px-1 py-0.5 font-mono">RAZORPAY_KEY_ID</code>,{' '}
                      <code className="rounded bg-background px-1 py-0.5 font-mono">RAZORPAY_KEY_SECRET</code>, and{' '}
                      <code className="rounded bg-background px-1 py-0.5 font-mono">RAZORPAY_WEBHOOK_SECRET</code> in{' '}
                      <strong>Hostinger / Server Environment Variables</strong> to activate live Razorpay Subscriptions.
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

            {/* Checkout Form */}
            {!isAlreadyActive && (
              <>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedPlanTier('business')}
                    className={`cursor-pointer rounded-lg px-2.5 py-2 text-left transition-colors ${
                      !isProTier
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <p className="text-xs font-extrabold">Business Plan</p>
                    <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                      Home bakers, caterers &amp; events
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPlanTier('pro')}
                    className={`cursor-pointer rounded-lg px-2.5 py-2 text-left transition-colors ${
                      isProTier
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <p className="text-xs font-extrabold">Cafe &amp; Shop Plan</p>
                    <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                      Includes Digital Stamp Cards
                    </p>
                  </button>
                </div>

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
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-extrabold text-foreground">Monthly Auto-Pay</p>
                      {foundingAvailable && (
                        <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-neutral-950">
                          Founding Offer
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-baseline gap-1.5 text-lg font-black text-brand">
                      <span>{formatInr(effectiveMonthlyInr)}</span>
                      {useFoundingRate && (
                        <span className="text-xs font-semibold text-muted-foreground line-through">
                          {formatInr(monthlyInr)}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-muted-foreground">/mo</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {foundingAvailable
                        ? `Founding Vendor · First ${foundingVendorLimit} vendors (${foundingSpotsRemaining} left)`
                        : 'UPI AutoPay · Cards · eMandate'}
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
                      Auto-renews annually · Save {formatInr(annualSavingsInr)}
                    </p>
                  </button>
                </div>

                {billingCycle === 'monthly' && foundingAvailable && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={foundingOffer}
                      onChange={(e) => setFoundingOffer(e.target.checked)}
                      className="mt-0.5 size-4 accent-brand"
                    />
                    <div>
                      <p className="font-extrabold text-foreground">
                        Apply Founding Vendor Rate — {formatInr(foundingMonthlyInr)}/mo (Regular{' '}
                        {formatInr(monthlyInr)}/mo)
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Limited offer for the first {foundingVendorLimit} vendors on FindMyBites.
                      </p>
                    </div>
                  </label>
                )}

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={freeTrial}
                    onChange={(e) => setFreeTrial(e.target.checked)}
                    className="mt-0.5 size-4 accent-emerald-600"
                  />
                  <div>
                    <p className="font-extrabold text-emerald-800 dark:text-emerald-200">
                      Start with {freeTrialDays}-Day Free Trial (₹0 charged today)
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Authorize UPI AutoPay / card mandate today — first charge of{' '}
                      {formatInr(selectedAmount)} happens after {freeTrialDays} days. Cancel anytime before then.
                    </p>
                  </div>
                </label>

                <div className="space-y-2.5 rounded-xl border border-border bg-background p-3.5">
                  <p className="text-xs font-extrabold text-foreground">
                    Billing Contact (for Razorpay Mandate &amp; Receipts)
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
                      {freeTrial ? (
                        <>
                          Due today: <strong className="text-foreground">₹0</strong> ({freeTrialDays}-day free trial, then{' '}
                          <strong className="text-foreground">{formatInr(selectedAmount)}</strong>/
                          {billingCycle === 'annual' ? 'yr' : 'mo'})
                        </>
                      ) : (
                        <>
                          Due today: <strong className="text-foreground">{formatInr(selectedAmount)}</strong>{' '}
                          ({billingCycle === 'annual' ? 'billed yearly' : 'auto-debited monthly'})
                        </>
                      )}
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
                  Already approved the Razorpay Auto-Pay mandate?
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifyStatus(pendingSubId)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`size-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    {verifying ? 'Verifying with Razorpay…' : `Verify & Activate ${selectedPlanName}`}
                  </button>
                  {pendingShortUrl && /^https:\/\//i.test(pendingShortUrl) && (
                    <a
                      href={pendingShortUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand"
                    >
                      Open Razorpay Link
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
                      Opening Razorpay…
                    </>
                  ) : (
                    <>
                      <CreditCard className="size-3.5" />
                      {freeTrial
                        ? `Start ${freeTrialDays}-Day Free Trial`
                        : `Pay ${formatInr(selectedAmount)} via Razorpay`}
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
