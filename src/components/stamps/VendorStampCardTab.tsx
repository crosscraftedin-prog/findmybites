import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Gift,
  Link2,
  Loader2,
  Lock,
  QrCode,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import { getCafeShopPlan, type Vendor } from '../../data/vendors';
import {
  ActiveMemberCounterState,
  AwardStampStatus,
  StampCardAccessInfo,
  StampCardStats,
  StampCardSummary,
  StampMemberListItem,
  awardOwnerStamp,
  deleteStampMemberData,
  fetchOwnerStampCard,
  fetchOwnerStampMembers,
  generateIdempotencyKey,
  redeemOwnerReward,
  resendMemberCardLink,
  saveOwnerStampCard,
  voidOwnerLastStamp,
} from '../../services/stampCardsService';

interface VendorStampCardTabProps {
  user: User;
  vendors: Vendor[];
  isAdmin?: boolean;
  razorpayLive?: boolean;
  foundingWaitlistHref?: string;
  onUpgradeVendor?: (vendor: Vendor) => void;
  onOpenStampQrPoster: (vendor: Vendor, card: { rewardText: string; cardName: string }) => void;
  onNotify: (msg: string) => void;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'No stamps yet';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return new Date(parsed).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function StampProgressDots({
  stamps,
  required,
}: {
  stamps: number;
  required: number;
}) {
  const total = Math.max(3, Math.min(20, required));
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      aria-label={`${stamps} of ${total} stamps`}
    >
      {Array.from({ length: total }).map((_, idx) => {
        const filled = idx < stamps;
        return (
          <span
            key={idx}
            className={`grid size-8 place-items-center rounded-full border-2 text-xs font-bold transition-colors ${
              filled
                ? 'border-brand bg-brand text-brand-foreground'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            {filled ? <Check className="size-4" aria-hidden="true" /> : idx + 1}
          </span>
        );
      })}
    </div>
  );
}

export function VendorStampCardTab({
  user,
  vendors,
  isAdmin = false,
  razorpayLive = false,
  foundingWaitlistHref,
  onUpgradeVendor,
  onOpenStampQrPoster,
  onNotify,
}: VendorStampCardTabProps) {
  const cafeShopPlan = useMemo(() => getCafeShopPlan(), []);
  const orderedVendors = useMemo(() => {
    const score = (v: Vendor): number => {
      if (v.orderingConfig?.stampCardsEnabled === true) return 3;
      if (v.planTier === 'pro') return 2;
      if (v.planTier === 'business') return 1;
      return 0;
    };
    return [...vendors].sort((a, b) => score(b) - score(a));
  }, [vendors]);

  const [selectedVendorId, setSelectedVendorId] = useState<string>(orderedVendors[0]?.id || '');
  const selectedVendor = useMemo(
    () => orderedVendors.find((v) => v.id === selectedVendorId) || orderedVendors[0] || null,
    [orderedVendors, selectedVendorId]
  );

  useEffect(() => {
    if (!selectedVendor && orderedVendors[0]) {
      setSelectedVendorId(orderedVendors[0].id);
    }
  }, [orderedVendors, selectedVendor]);

  const [subView, setSubView] = useState<'counter' | 'members' | 'setup'>('counter');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [access, setAccess] = useState<StampCardAccessInfo | null>(null);
  const [card, setCard] = useState<StampCardSummary | null>(null);
  const [stats, setStats] = useState<StampCardStats>({
    members: 0,
    stampsThisWeek: 0,
    rewardsRedeemed: 0,
  });

  // Card setup form state
  const [cardName, setCardName] = useState('');
  const [stampsRequired, setStampsRequired] = useState('5');
  const [rewardText, setRewardText] = useState('');
  const [minMinutes, setMinMinutes] = useState('60');
  const [maxPerDay, setMaxPerDay] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [savingCard, setSavingCard] = useState(false);
  const [cardFormError, setCardFormError] = useState<string | null>(null);

  // Counter screen state
  const [phoneInput, setPhoneInput] = useState('');
  const [awardBusy, setAwardBusy] = useState(false);
  const [counterStatus, setCounterStatus] = useState<{
    kind: AwardStampStatus | 'error' | 'redeemed' | 'voided';
    message: string;
  } | null>(null);
  const [activeMember, setActiveMember] = useState<ActiveMemberCounterState | null>(null);
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);

  // Stable idempotency keys per attempt to protect double-taps
  const awardKeyRef = useRef<string>(generateIdempotencyKey());
  const redeemKeyRef = useRef<string>(generateIdempotencyKey());

  // Members list state
  const [members, setMembers] = useState<StampMemberListItem[]>([]);
  const [membersPage, setMembersPage] = useState(1);
  const [membersTotal, setMembersTotal] = useState(0);
  const [membersTotalPages, setMembersTotalPages] = useState(1);
  const [membersQuery, setMembersQuery] = useState('');
  const [membersSearchInput, setMembersSearchInput] = useState('');
  const [membersLoading, setMembersLoading] = useState(false);
  const [rotatedLink, setRotatedLink] = useState<{ memberId: string; fullUrl: string } | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [memberActionId, setMemberActionId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!selectedVendor) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchOwnerStampCard(user, selectedVendor.id);
      setAccess(data.access);
      setCard(data.card);
      setStats(data.stats);
      if (data.card) {
        setCardName(data.card.name);
        setStampsRequired(String(data.card.stampsRequired));
        setRewardText(data.card.rewardText);
        setMinMinutes(String(data.card.minMinutesBetweenStamps));
        setMaxPerDay(String(data.card.maxStampsPerDay));
        setIsActive(data.card.isActive);
        if (data.access.source === 'paused_billing') {
          setSubView('members');
        }
      } else {
        setCardName(`${selectedVendor.name} Stamp Card`);
        setStampsRequired('5');
        setRewardText('');
        setMinMinutes('60');
        setMaxPerDay('1');
        setIsActive(true);
        if (data.access.canStampAndJoin) {
          setSubView('setup');
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load stamp card.');
    } finally {
      setLoading(false);
    }
  }, [selectedVendor, user]);

  useEffect(() => {
    setAccess(null);
    setCard(null);
    setActiveMember(null);
    setCounterStatus(null);
    setPhoneInput('');
    setRotatedLink(null);
    setConfirmDeleteId(null);
    awardKeyRef.current = generateIdempotencyKey();
    void loadOverview();
  }, [loadOverview]);

  const loadMembers = useCallback(
    async (page = membersPage, q = membersQuery) => {
      if (!selectedVendor || !card) return;
      setMembersLoading(true);
      try {
        const res = await fetchOwnerStampMembers(user, selectedVendor.id, { page, q });
        setMembers(res.members);
        setMembersPage(res.page);
        setMembersTotal(res.total);
        setMembersTotalPages(res.totalPages);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not load members.');
      } finally {
        setMembersLoading(false);
      }
    },
    [selectedVendor, card, membersPage, membersQuery, user, onNotify]
  );

  useEffect(() => {
    if (subView === 'members' && card) {
      void loadMembers(membersPage, membersQuery);
    }
  }, [subView, card, membersPage, membersQuery, loadMembers]);

  const handleSaveCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedVendor || !access?.canStampAndJoin) return;
    setCardFormError(null);
    setSavingCard(true);
    try {
      const res = await saveOwnerStampCard(user, selectedVendor.id, {
        name: cardName.trim(),
        stamps_required: Number(stampsRequired),
        reward_text: rewardText.trim(),
        min_minutes_between_stamps: Number(minMinutes),
        max_stamps_per_day: Number(maxPerDay),
        is_active: isActive,
      });
      setCard(res.card);
      onNotify('Stamp card saved.');
      setSubView('counter');
      void loadOverview();
    } catch (err) {
      setCardFormError(err instanceof Error ? err.message : 'Could not save stamp card.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleAwardStamp = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedVendor || !card || awardBusy || !access?.canStampAndJoin) return;
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      setCounterStatus({ kind: 'error', message: 'Enter the customer mobile number.' });
      return;
    }
    setAwardBusy(true);
    setCounterStatus(null);
    setVoidOpen(false);
    try {
      const res = await awardOwnerStamp(user, selectedVendor.id, {
        phone: trimmed,
        idempotencyKey: awardKeyRef.current,
      });
      setCounterStatus({ kind: res.status, message: res.message });
      if (res.member) {
        setActiveMember(res.member);
        redeemKeyRef.current = generateIdempotencyKey();
      } else if (res.status === 'not_found') {
        setActiveMember(null);
      }
      if (res.status === 'ok') {
        void loadOverview();
      }
    } catch (err) {
      setCounterStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not add stamp.',
      });
    } finally {
      setAwardBusy(false);
    }
  };

  const handleNextCustomer = () => {
    setPhoneInput('');
    setActiveMember(null);
    setCounterStatus(null);
    setVoidOpen(false);
    setVoidReason('');
    awardKeyRef.current = generateIdempotencyKey();
    redeemKeyRef.current = generateIdempotencyKey();
  };

  const handleRedeem = async () => {
    if (!selectedVendor || !activeMember || redeemBusy) return;
    setRedeemBusy(true);
    try {
      const res = await redeemOwnerReward(user, selectedVendor.id, {
        memberId: activeMember.id,
        idempotencyKey: redeemKeyRef.current,
      });
      setActiveMember(res.member);
      setCounterStatus({ kind: 'redeemed', message: res.message });
      awardKeyRef.current = generateIdempotencyKey();
      onNotify('Reward redeemed.');
      void loadOverview();
    } catch (err) {
      setCounterStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not redeem reward.',
      });
    } finally {
      setRedeemBusy(false);
    }
  };

  const handleConfirmVoid = async () => {
    if (!selectedVendor || !activeMember || voidBusy) return;
    setVoidBusy(true);
    try {
      const res = await voidOwnerLastStamp(user, selectedVendor.id, {
        memberId: activeMember.id,
        reason: voidReason.trim() || 'Cashier undo',
      });
      setActiveMember(res.member);
      setCounterStatus({ kind: 'voided', message: res.message });
      setVoidOpen(false);
      setVoidReason('');
      awardKeyRef.current = generateIdempotencyKey();
      onNotify('Last stamp undone.');
      void loadOverview();
    } catch (err) {
      setCounterStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not undo last stamp.',
      });
    } finally {
      setVoidBusy(false);
    }
  };

  const handleResendLink = async (memberId: string) => {
    if (!selectedVendor || memberActionId) return;
    setMemberActionId(memberId);
    setRotatedLink(null);
    try {
      const res = await resendMemberCardLink(user, selectedVendor.id, memberId);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.findmybites.com';
      setRotatedLink({ memberId, fullUrl: `${origin}${res.cardPath}` });
      setCopiedLink(false);
      onNotify('New card link created. Share it once with the customer.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create a new link.');
    } finally {
      setMemberActionId(null);
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    if (!selectedVendor || memberActionId) return;
    setMemberActionId(memberId);
    try {
      await deleteStampMemberData(user, selectedVendor.id, memberId);
      setConfirmDeleteId(null);
      if (activeMember?.id === memberId) {
        setActiveMember(null);
      }
      if (rotatedLink?.memberId === memberId) {
        setRotatedLink(null);
      }
      onNotify('Customer data deleted.');
      void loadOverview();
      void loadMembers(membersPage, membersQuery);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete customer data.');
    } finally {
      setMemberActionId(null);
    }
  };

  const handleRedeemFromMembers = async (memberId: string) => {
    if (!selectedVendor || memberActionId) return;
    setMemberActionId(memberId);
    try {
      const res = await redeemOwnerReward(user, selectedVendor.id, {
        memberId,
        idempotencyKey: generateIdempotencyKey(),
      });
      onNotify(res.message || 'Reward redeemed.');
      void loadOverview();
      void loadMembers(membersPage, membersQuery);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not redeem reward.');
    } finally {
      setMemberActionId(null);
    }
  };

  const renderPlanCta = (label: string, variant: 'primary' | 'compact' = 'primary') => {
    const cls =
      variant === 'primary'
        ? 'inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover sm:w-auto'
        : 'inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover';

    if (razorpayLive && onUpgradeVendor && selectedVendor) {
      return (
        <button type="button" onClick={() => onUpgradeVendor(selectedVendor)} className={cls}>
          <CreditCard className="size-4" aria-hidden="true" />
          {label}
        </button>
      );
    }
    if (foundingWaitlistHref) {
      return (
        <a
          href={foundingWaitlistHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cls}
        >
          <CreditCard className="size-4" aria-hidden="true" />
          {label}
        </a>
      );
    }
    return null;
  };

  if (orderedVendors.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-border bg-card p-8 text-center">
        <h3 className="text-base font-bold text-foreground">Add your shop first</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Create your FindMyBites storefront to set up Digital Stamp Cards for walk-in customers.
        </p>
      </div>
    );
  }

  const canStampAndJoin = access?.canStampAndJoin === true;
  const isPausedBilling = access?.source === 'paused_billing';
  const isGracePeriod = access?.source === 'grace_period';
  const isLockedFreePlan = access?.source === 'none';

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Store Selector (when owner has 2+ stores) */}
      {orderedVendors.length > 1 && (
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <label
            htmlFor="stamp-store-select"
            className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
          >
            Active store
          </label>
          <select
            id="stamp-store-select"
            value={selectedVendor?.id || ''}
            onChange={(e) => setSelectedVendorId(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground focus:border-brand focus:outline-none sm:w-72"
          >
            {orderedVendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading && !access && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading stamp card…
        </div>
      )}

      {loadError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* UPGRADE TO CAFE & SHOP PLAN VIEW (source === 'none')              */}
      {/* ================================================================= */}
      {!loading && isLockedFreePlan && selectedVendor && (
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Included with Cafe &amp; Shop Plan
            </p>
            <h3 className="text-xl font-extrabold text-foreground">
              Digital Stamp Cards for {selectedVendor.name}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Built for cafes, restaurants, retail bakeries &amp; walk-in shops. Home bakers,
              caterers &amp; event teams stay on the lower-cost Business Plan — upgrade only if you
              have a walk-in counter.
            </p>
          </div>

          <ul className="space-y-2.5 border-y border-border py-4 text-sm text-foreground">
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong>Printable Counter QR Poster</strong> — customers scan once at the billing
                desk and save their stamp card link.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong>10-second mobile cashier screen</strong> — enter the customer&apos;s number,
                tap Add stamp, with built-in daily &amp; cooldown limits.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong>Customer-safe billing</strong> — 7-day renewal grace period, and existing
                customer card links always stay readable.
              </span>
            </li>
          </ul>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-extrabold text-foreground">
                ₹{cafeShopPlan.foundingMonthlyInr ?? 249}/mo Founding · ₹
                {cafeShopPlan.pricesByCurrency.INR}/mo regular · ₹
                {cafeShopPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN')}/yr
              </p>
              <p className="text-xs text-muted-foreground">
                {cafeShopPlan.freeTrialDays ?? 30}-day free trial · Includes everything in Business
                Plan + Digital Stamp Cards
              </p>
            </div>
            {renderPlanCta(
              razorpayLive ? 'Start 30-Day Free Trial' : 'Upgrade to Cafe & Shop Plan',
              'primary'
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ACTIVE / GRACE / PAUSED BILLING WORKSPACE                         */}
      {/* ================================================================= */}
      {access && !isLockedFreePlan && (
        <>
          {isGracePeriod && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-200">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-extrabold">
                    Monthly plan payment overdue — {access.graceDaysRemaining ?? 1}{' '}
                    {(access.graceDaysRemaining ?? 1) === 1 ? 'day' : 'days'} left in grace period
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Stamping still works during your 7-day grace window. Renew your Cafe &amp; Shop
                    Plan to avoid pausing new stamps and customer sign-ups.
                  </p>
                </div>
              </div>
              {renderPlanCta('Renew Plan', 'compact')}
            </div>
          )}

          {isPausedBilling && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5 text-rose-950 dark:text-rose-200">
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-extrabold">
                    New stamps &amp; sign-ups paused — Cafe &amp; Shop Plan renewal needed
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Your customers&apos; saved card links remain readable, and you can still redeem
                    earned rewards, resend card links, or delete customer data below.
                  </p>
                </div>
              </div>
              {renderPlanCta('Renew Cafe & Shop Plan', 'compact')}
            </div>
          )}

          {(access.source === 'business_plan' || access.source === 'admin_pilot') && (
            <p className="text-xs font-medium text-muted-foreground">
              {access.source === 'admin_pilot'
                ? isAdmin
                  ? 'Stamp Cards free pilot active for this store (admin pilot override).'
                  : 'Digital Stamp Cards active for this store.'
                : 'Included with your active Cafe & Shop Plan.'}
            </p>
          )}

      {/* Clean unboxed metrics bar */}
      <div className="grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-card">
        <div className="px-3 py-3.5 text-center sm:px-5">
          <p className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">
            {stats.members}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
            Members
          </p>
        </div>
        <div className="px-3 py-3.5 text-center sm:px-5">
          <p className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">
            {stats.stampsThisWeek}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
            Stamps this week
          </p>
        </div>
        <div className="px-3 py-3.5 text-center sm:px-5">
          <p className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">
            {stats.rewardsRedeemed}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
            Rewards redeemed
          </p>
        </div>
      </div>

      {/* Sub-navigation + QR Poster action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:w-auto">
          <button
            type="button"
            disabled={!card}
            onClick={() => setSubView('counter')}
            className={`min-h-[44px] cursor-pointer rounded-lg px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              subView === 'counter'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Counter
          </button>
          <button
            type="button"
            disabled={!card}
            onClick={() => setSubView('members')}
            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              subView === 'members'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="size-3.5" aria-hidden="true" />
            Members
          </button>
          <button
            type="button"
            onClick={() => setSubView('setup')}
            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
              subView === 'setup'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Settings className="size-3.5" aria-hidden="true" />
            {card ? 'Card Setup' : 'Create Card'}
          </button>
        </div>

        {selectedVendor && card && canStampAndJoin && (
          <button
            type="button"
            onClick={() =>
              onOpenStampQrPoster(selectedVendor, {
                rewardText: card.rewardText,
                cardName: card.name,
              })
            }
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-bold text-foreground transition-colors hover:border-brand hover:text-brand sm:w-auto"
          >
            <QrCode className="size-4" aria-hidden="true" />
            Counter QR Poster
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* COUNTER VIEW (Mobile-first cashier screen)                        */}
      {/* ================================================================= */}
      {!loading && card && subView === 'counter' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-4">
              <div>
                <h3 className="text-base font-extrabold text-foreground">{card.name}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Collect {card.stampsRequired} stamps · Reward: {card.rewardText}
                </p>
              </div>
              {!card.isActive && (
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  Card paused
                </span>
              )}
            </div>

            <form onSubmit={(e) => void handleAwardStamp(e)} className="mt-5 space-y-3">
              <div>
                <label
                  htmlFor="counter-phone-input"
                  className="mb-1.5 block text-xs font-bold text-foreground"
                >
                  Customer mobile number
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-border bg-background focus-within:border-brand">
                  <span className="select-none border-r border-border bg-muted/40 px-3.5 py-3 text-sm font-semibold text-muted-foreground">
                    +91
                  </span>
                  <input
                    id="counter-phone-input"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="off"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      awardKeyRef.current = generateIdempotencyKey();
                    }}
                    placeholder="98765 43210"
                    className="min-h-[48px] w-full bg-transparent px-3.5 text-base font-semibold tracking-wide text-foreground focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={awardBusy || !card.isActive || !canStampAndJoin}
                  className="inline-flex min-h-[52px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {awardBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Adding stamp…
                    </>
                  ) : !canStampAndJoin ? (
                    'Paused until renewed'
                  ) : (
                    'Add stamp'
                  )}
                </button>
                {(phoneInput || activeMember || counterStatus) && (
                  <button
                    type="button"
                    onClick={handleNextCustomer}
                    className="min-h-[52px] cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-bold text-foreground hover:bg-accent"
                  >
                    Next customer
                  </button>
                )}
              </div>
            </form>

            {counterStatus && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${
                  counterStatus.kind === 'ok' || counterStatus.kind === 'redeemed'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : counterStatus.kind === 'duplicate' || counterStatus.kind === 'voided'
                      ? 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200'
                      : counterStatus.kind === 'card_full'
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                }`}
              >
                {counterStatus.kind === 'ok' || counterStatus.kind === 'redeemed' ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                <span>{counterStatus.message}</span>
              </div>
            )}

            {/* Active customer stamp dots & actions */}
            {activeMember && (
              <div className="mt-5 space-y-4 rounded-2xl border border-border bg-muted/25 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-foreground">
                      {activeMember.name || 'Customer'}{' '}
                      <span className="font-mono text-xs font-semibold text-muted-foreground">
                        •••• {activeMember.phoneLast4}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {activeMember.stamps} of {activeMember.stampsRequired} stamps · Last visit:{' '}
                      {formatShortDate(activeMember.lastStampAt)}
                    </p>
                  </div>
                </div>

                <StampProgressDots
                  stamps={activeMember.stamps}
                  required={activeMember.stampsRequired}
                />

                {activeMember.rewardReady && (
                  <button
                    type="button"
                    disabled={redeemBusy}
                    onClick={() => void handleRedeem()}
                    className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-extrabold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {redeemBusy ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        Redeeming…
                      </>
                    ) : (
                      <>
                        <Gift className="size-5" aria-hidden="true" />
                        Reward ready: Redeem
                      </>
                    )}
                  </button>
                )}

                {activeMember.stamps > 0 && !voidOpen && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setVoidOpen(true)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-bold text-muted-foreground hover:border-rose-500 hover:text-rose-600"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Undo last stamp
                    </button>
                  </div>
                )}

                {voidOpen && (
                  <div className="space-y-2.5 rounded-xl border border-rose-500/35 bg-rose-500/5 p-3.5">
                    <p className="text-xs font-bold text-foreground">
                      Undo the last stamp for •••• {activeMember.phoneLast4}?
                    </p>
                    <input
                      type="text"
                      maxLength={120}
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason (optional, e.g. wrong number)"
                      className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:border-rose-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={voidBusy}
                        onClick={() => void handleConfirmVoid()}
                        className="min-h-[44px] cursor-pointer rounded-lg bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {voidBusy ? 'Undoing…' : 'Confirm undo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoidOpen(false);
                          setVoidReason('');
                        }}
                        className="min-h-[44px] cursor-pointer rounded-lg border border-border bg-background px-4 text-xs font-bold text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MEMBERS VIEW                                                      */}
      {/* ================================================================= */}
      {!loading && card && subView === 'members' && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setMembersPage(1);
              setMembersQuery(membersSearchInput.trim());
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="text"
                value={membersSearchInput}
                onChange={(e) => setMembersSearchInput(e.target.value)}
                placeholder="Search by name or last 4 digits"
                className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground hover:bg-brand-hover sm:flex-none"
              >
                Search
              </button>
              {membersQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setMembersSearchInput('');
                    setMembersQuery('');
                    setMembersPage(1);
                  }}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
          </form>

          {rotatedLink && (
            <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                New card link ready (shown once — previous link is now invalid):
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="block flex-1 break-all rounded-lg bg-background px-3 py-2 text-xs text-foreground">
                  {rotatedLink.fullUrl}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(rotatedLink.fullUrl).catch(() => {});
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2200);
                  }}
                  className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedLink ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </div>
          )}

          {membersLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Loading members…
            </div>
          ) : members.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {membersQuery
                ? 'No members matched your search.'
                : 'No members yet. Put your Counter QR Poster at the billing desk to get started.'}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {members.map((m) => {
                const isBusy = memberActionId === m.id;
                return (
                  <div key={m.id} className="space-y-2.5 py-3.5 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {m.name || 'Member'}{' '}
                          <span className="font-mono text-xs font-medium text-muted-foreground">
                            •••• {m.phoneLast4}
                          </span>
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {m.stamps} / {card.stampsRequired} stamps · Last visit:{' '}
                          {formatShortDate(m.lastStampAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {m.stamps >= card.stampsRequired && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRedeemFromMembers(m.id)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Gift className="size-3.5" aria-hidden="true" />
                            Redeem reward
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResendLink(m.id)}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-bold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
                        >
                          <Link2 className="size-3.5" aria-hidden="true" />
                          Resend link
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setConfirmDeleteId(confirmDeleteId === m.id ? null : m.id)
                          }
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-bold text-muted-foreground hover:border-rose-500 hover:text-rose-600 disabled:opacity-50"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          Delete customer data
                        </button>
                      </div>
                    </div>

                    {confirmDeleteId === m.id && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/5 p-3">
                        <p className="text-xs font-semibold text-foreground">
                          Permanently remove this customer and all their stamp history?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteMember(m.id)}
                            className="min-h-[44px] cursor-pointer rounded-lg bg-rose-600 px-3.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            {isBusy ? 'Deleting…' : 'Confirm delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[44px] cursor-pointer rounded-lg border border-border bg-background px-3.5 text-xs font-bold text-foreground"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {membersTotalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
              <span className="tabular-nums">
                Page {membersPage} of {membersTotalPages} ({membersTotal} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={membersPage <= 1 || membersLoading}
                  onClick={() => setMembersPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-3 font-bold text-foreground disabled:opacity-40"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={membersPage >= membersTotalPages || membersLoading}
                  onClick={() => setMembersPage((p) => Math.min(membersTotalPages, p + 1))}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-3 font-bold text-foreground disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* CARD SETUP VIEW (Create / Edit single active card)                */}
      {/* ================================================================= */}
      {!loading && subView === 'setup' && (
        <form
          onSubmit={(e) => void handleSaveCard(e)}
          className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
        >
          <div>
            <h3 className="text-base font-extrabold text-foreground">
              {card ? 'Edit stamp card' : 'Create your stamp card'}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Do not put phone numbers or website links in the card name or reward text.
            </p>
          </div>

          {cardFormError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {cardFormError}
            </div>
          )}

          <div>
            <label
              htmlFor="stamp-card-name"
              className="mb-1 block text-xs font-bold text-foreground"
            >
              Card name
            </label>
            <input
              id="stamp-card-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              placeholder="Coffee & Cake Stamp Card"
              className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="stamp-reward-text"
              className="mb-1 block text-xs font-bold text-foreground"
            >
              Reward text
            </label>
            <input
              id="stamp-reward-text"
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={rewardText}
              onChange={(e) => setRewardText(e.target.value)}
              placeholder="a free cappuccino or brownie"
              className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Shown on your counter poster as: Collect stamps. Get{' '}
              {rewardText.trim() || 'your reward'}.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="stamps-required"
                className="mb-1 block text-xs font-bold text-foreground"
              >
                Stamps required (3–20)
              </label>
              <input
                id="stamps-required"
                type="number"
                required
                min={3}
                max={20}
                step={1}
                value={stampsRequired}
                onChange={(e) => setStampsRequired(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm font-semibold tabular-nums text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="stamps-cooldown"
                className="mb-1 block text-xs font-bold text-foreground"
              >
                Min minutes between stamps
              </label>
              <input
                id="stamps-cooldown"
                type="number"
                required
                min={0}
                max={1440}
                step={1}
                value={minMinutes}
                onChange={(e) => setMinMinutes(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm font-semibold tabular-nums text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="stamps-max-day"
                className="mb-1 block text-xs font-bold text-foreground"
              >
                Max stamps per day (1–10)
              </label>
              <input
                id="stamps-max-day"
                type="number"
                required
                min={1}
                max={10}
                step={1}
                value={maxPerDay}
                onChange={(e) => setMaxPerDay(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm font-semibold tabular-nums text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-2.5">
            <div>
              <p className="text-xs font-bold text-foreground">Card active</p>
              <p className="text-[11px] text-muted-foreground">
                Allow new customers to join and collect stamps
              </p>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="size-5 accent-brand"
            />
          </label>

          <button
            type="submit"
            disabled={savingCard || !canStampAndJoin}
            className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingCard ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : !canStampAndJoin ? (
              'Renew Cafe & Shop Plan to edit card'
            ) : card ? (
              'Save changes'
            ) : (
              'Create stamp card'
            )}
          </button>
        </form>
      )}
        </>
      )}
    </div>
  );
}
