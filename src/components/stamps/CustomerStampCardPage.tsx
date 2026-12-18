import { useEffect, useState } from 'react';
import { Check, Gift, Loader2 } from 'lucide-react';
import {
  CustomerStampCardView,
  StampApiError,
  fetchCustomerStampCard,
} from '../../services/stampCardsService';

interface CustomerStampCardPageProps {
  token: string;
  onBackHome: () => void;
}

function formatLastVisit(iso: string | null): string {
  if (!iso) return 'No stamps yet';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'No stamps yet';
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function CustomerStampCardPage({ token, onBackHome }: CustomerStampCardPageProps) {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<CustomerStampCardView | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setError(null);

    fetchCustomerStampCard(token)
      .then((data) => {
        if (!active) return;
        setCard(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof StampApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : 'Could not load your stamp card.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center px-4 py-12">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading your stamp card…
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="text-xl font-extrabold text-foreground">Card link not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This stamp card link is no longer active. Ask the cashier to resend your card link.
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

  if (error || !card) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
          {error || 'Could not load your stamp card.'}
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

  const totalDots = Math.max(3, Math.min(20, card.stampsRequired));
  const remaining = Math.max(0, card.stampsRequired - card.stamps);

  return (
    <div className="mx-auto min-h-[80vh] max-w-md px-4 py-8 sm:py-12">
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="bg-brand px-5 py-6 text-brand-foreground">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-foreground/85">
            {card.cardName}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight">{card.storeName}</h1>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-extrabold tabular-nums text-foreground">
              {card.stamps} / {card.stampsRequired}{' '}
              <span className="text-sm font-semibold text-muted-foreground">stamps</span>
            </p>
            <p className="text-xs font-medium text-muted-foreground">
              Last visit: {formatLastVisit(card.lastStampAt)}
            </p>
          </div>

          <div
            className="grid grid-cols-5 gap-2.5"
            aria-label={`${card.stamps} of ${card.stampsRequired} stamps collected`}
          >
            {Array.from({ length: totalDots }).map((_, idx) => {
              const filled = idx < card.stamps;
              return (
                <div
                  key={idx}
                  className={`mx-auto grid size-11 place-items-center rounded-full border-2 text-sm font-bold transition-colors ${
                    filled
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-border bg-background text-muted-foreground'
                  }`}
                >
                  {filled ? <Check className="size-5" aria-hidden="true" /> : idx + 1}
                </div>
              );
            })}
          </div>

          {card.rewardReady ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/45 bg-emerald-500/10 p-4 text-emerald-900 dark:text-emerald-200">
              <Gift className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-extrabold">Reward ready</p>
                <p className="mt-0.5 text-sm font-medium">{card.rewardText}</p>
                <p className="mt-1 text-xs opacity-90">
                  Show your phone number at the counter to redeem.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-muted/30 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Reward
              </p>
              <p className="mt-1 text-base font-extrabold text-foreground">{card.rewardText}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {remaining} more {remaining === 1 ? 'stamp' : 'stamps'} to unlock. Show your phone
                number at the counter on your next visit.
              </p>
            </div>
          )}

          {card.pausedForBilling && (
            <p className="rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
              New stamps are temporarily paused by the store, but your saved stamps are safe.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
