import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  IndianRupee,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  LeadStatus,
  LeadUnlockMode,
  PlatformLead,
  buildVendorLeadReplyWhatsAppUrl,
  formatLeadAge,
  formatResponseMinutes,
} from '../data/leads';
import {
  acceptVendorLead,
  markVendorLeadSeen,
  reportVendorLeadSpam,
  updateVendorLeadStatus,
} from '../services/leadsService';

interface VendorLeadsInboxProps {
  user: User;
  leads: PlatformLead[];
  unlockMode: LeadUnlockMode;
  loading: boolean;
  leadTermsBlocked?: boolean;
  onRefresh: () => Promise<void>;
  onLeadUpdated: (lead: PlatformLead) => void;
  onNotify: (msg: string) => void;
}

const STATUS_BADGE_MAP: Record<LeadStatus, { label: string; cls: string }> = {
  pending_review: {
    label: 'Pending review',
    cls: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200',
  },
  new: {
    label: 'New',
    cls: 'border-brand/40 bg-brand text-brand-foreground',
  },
  seen: {
    label: 'Seen',
    cls: 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-200',
  },
  accepted: {
    label: 'Accepted',
    cls: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  },
  replied: {
    label: 'Replied',
    cls: 'border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-200',
  },
  ordered: {
    label: 'Ordered',
    cls: 'border-emerald-600/45 bg-emerald-600 text-white',
  },
  lost: {
    label: 'Lost',
    cls: 'border-border bg-muted text-muted-foreground',
  },
  rejected_spam: {
    label: 'Rejected',
    cls: 'border-border bg-muted text-muted-foreground',
  },
};

const FILTER_TABS: Array<{ id: 'all' | LeadStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'seen', label: 'Seen' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'replied', label: 'Replied' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'lost', label: 'Lost' },
];

export function VendorLeadsInbox({
  user,
  leads,
  unlockMode,
  loading,
  leadTermsBlocked = false,
  onRefresh,
  onLeadUpdated,
  onNotify,
}: VendorLeadsInboxProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ leadId: string; message: string } | null>(null);

  // Inline action prompts (no browser dialog calls)
  const [orderingLeadId, setOrderingLeadId] = useState<string | null>(null);
  const [orderValueInput, setOrderValueInput] = useState('');

  const [losingLeadId, setLosingLeadId] = useState<string | null>(null);
  const [lostReasonInput, setLostReasonInput] = useState('');

  const [reportingSpamId, setReportingSpamId] = useState<string | null>(null);
  const [spamReasonInput, setSpamReasonInput] = useState('');

  const counts = useMemo(() => {
    const map: Record<'all' | LeadStatus, number> = {
      all: leads.length,
      pending_review: 0,
      new: 0,
      seen: 0,
      accepted: 0,
      replied: 0,
      ordered: 0,
      lost: 0,
      rejected_spam: 0,
    };
    for (const l of leads) {
      map[l.status] = (map[l.status] || 0) + 1;
    }
    return map;
  }, [leads]);

  const responsivenessStats = useMemo(() => {
    const nonSpam = leads.filter((l) => !l.spamReported);
    const accepted = nonSpam.filter((l) => Boolean(l.acceptedAtIso));
    const responseTimes = accepted
      .map((l) => l.responseTimeMinutes)
      .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0);

    const avgMinutes =
      responseTimes.length > 0
        ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
        : null;
    const acceptRate =
      nonSpam.length > 0 ? Math.round((accepted.length / nonSpam.length) * 100) : null;

    return {
      total: nonSpam.length,
      acceptedCount: accepted.length,
      avgMinutes,
      acceptRate,
    };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const list = statusFilter === 'all' ? leads : leads.filter((l) => l.status === statusFilter);
    return [...list].sort((a, b) => {
      if (a.status === 'new' && b.status !== 'new') return -1;
      if (b.status === 'new' && a.status !== 'new') return 1;
      return b.createdAtIso.localeCompare(a.createdAtIso);
    });
  }, [leads, statusFilter]);

  const handleMarkSeen = async (lead: PlatformLead) => {
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const updated = await markVendorLeadSeen(lead.id, user);
      onLeadUpdated(updated);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not update lead.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (lead: PlatformLead) => {
    if (leadTermsBlocked) {
      setErrorBanner({
        leadId: lead.id,
        message: 'Please accept our updated Terms about quote requests (leads) above before accepting a lead.',
      });
      return;
    }
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const updated = await acceptVendorLead(lead.id, user);
      onLeadUpdated(updated);
      onNotify(`Lead ${lead.reference} accepted — customer contact unlocked.`);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not accept lead.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkReplied = async (lead: PlatformLead) => {
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const updated = await updateVendorLeadStatus(lead.id, { status: 'replied' }, user);
      onLeadUpdated(updated);
      onNotify(`Marked ${lead.reference} as Replied.`);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not update lead status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmOrdered = async (lead: PlatformLead) => {
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const parsedVal = orderValueInput.trim() ? Number(orderValueInput.trim()) : undefined;
      if (parsedVal !== undefined && (!Number.isFinite(parsedVal) || parsedVal < 0)) {
        setErrorBanner({
          leadId: lead.id,
          message: 'Please enter a valid positive order value in ₹ or leave it blank.',
        });
        setBusyId(null);
        return;
      }
      const updated = await updateVendorLeadStatus(
        lead.id,
        {
          status: 'ordered',
          ...(parsedVal !== undefined ? { orderValueInr: parsedVal } : {}),
        },
        user
      );
      onLeadUpdated(updated);
      setOrderingLeadId(null);
      setOrderValueInput('');
      onNotify(`Marked ${lead.reference} as Ordered!`);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not mark lead as Ordered.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmLost = async (lead: PlatformLead) => {
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const updated = await updateVendorLeadStatus(
        lead.id,
        {
          status: 'lost',
          lostReason: lostReasonInput.trim() || 'Not available / customer did not proceed',
        },
        user
      );
      onLeadUpdated(updated);
      setLosingLeadId(null);
      setLostReasonInput('');
      onNotify(`Marked ${lead.reference} as Lost.`);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not mark lead as Lost.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSpam = async (lead: PlatformLead) => {
    setBusyId(lead.id);
    setErrorBanner(null);
    try {
      const updated = await reportVendorLeadSpam(
        lead.id,
        spamReasonInput.trim() || 'Reported as spam by vendor',
        user
      );
      onLeadUpdated(updated);
      setReportingSpamId(null);
      setSpamReasonInput('');
      onNotify(`Reported ${lead.reference} as spam. Admin has been notified.`);
    } catch (err) {
      setErrorBanner({
        leadId: lead.id,
        message: err instanceof Error ? err.message : 'Could not report lead as spam.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-200">
        New requests are reviewed by FindMyBites before they reach you.
      </div>

      {/* Header & Real Responsiveness Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-extrabold text-foreground">Customer Quote Leads</h3>
            {counts.new > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-extrabold text-brand-foreground">
                {counts.new} new
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Customer contact details stay masked until you tap <strong>Accept lead</strong>.
            {unlockMode === 'business_only'
              ? ' Current platform mode: Business Plan required to unlock contacts.'
              : unlockMode === 'paid'
                ? ' Current platform mode: Pay-per-lead unlock (coming soon).'
                : ' Current platform mode: Free for all vendors.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {responsivenessStats.total > 0 && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Avg accept time
                </span>
                <p className="font-mono font-bold text-foreground">
                  {formatResponseMinutes(responsivenessStats.avgMinutes)}
                </p>
              </div>
              <div className="h-6 w-px bg-border" />
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Accept rate
                </span>
                <p className="font-mono font-bold text-foreground">
                  {responsivenessStats.acceptRate !== null
                    ? `${responsivenessStats.acceptRate}%`
                    : '—'}
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Status Filter Bar */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Filter leads by status"
      >
        {FILTER_TABS.map((tabItem) => {
          const active = statusFilter === tabItem.id;
          const cnt = counts[tabItem.id] || 0;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(tabItem.id)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                active
                  ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                  : 'border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-foreground'
              }`}
            >
              {tabItem.label} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Lead List */}
      {loading && leads.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          Loading your quote leads…
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <Sparkles className="mx-auto size-8 text-brand" aria-hidden="true" />
          <p className="mt-3 text-sm font-extrabold text-foreground">
            {leads.length === 0
              ? 'No customer quote requests yet'
              : `No leads in "${FILTER_TABS.find((t) => t.id === statusFilter)?.label}"`}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            {leads.length === 0
              ? 'When customers tap "Get quote" on your storefront or product cards, their requests appear here immediately.'
              : 'Try switching to "All" to see your other leads.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLeads.map((lead) => {
            const badge = STATUS_BADGE_MAP[lead.status];
            const isBusy = busyId === lead.id;
            const createdFormatted = new Date(lead.createdAtIso).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });
            const cardError = errorBanner?.leadId === lead.id ? errorBanner.message : null;
            const replyWaUrl = buildVendorLeadReplyWhatsAppUrl(lead);

            return (
              <div
                key={lead.id}
                className={`rounded-2xl border bg-card p-4 transition-colors ${
                  lead.status === 'new'
                    ? 'border-brand/50 bg-brand-soft/15 shadow-xs'
                    : 'border-border'
                }`}
              >
                {/* Top Meta Row */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-mono text-xs font-bold text-foreground">
                        {lead.reference}
                      </span>
                      <span className="text-xs text-muted-foreground">· {lead.vendorName}</span>
                      {lead.spamReported && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                          <Flag className="size-3" aria-hidden="true" />
                          Reported Spam
                        </span>
                      )}
                      {lead.reassignedVendorCount > 1 && (
                        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                          Shared ({lead.reassignedVendorCount}/3 vendors)
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-extrabold text-foreground">{lead.itemNeeded}</h4>
                  </div>

                  <div className="text-right text-[11px] text-muted-foreground">
                    <p className="inline-flex items-center gap-1 font-semibold text-foreground">
                      <Clock className="size-3 text-brand" aria-hidden="true" />
                      {formatLeadAge(lead.createdAtIso)}
                    </p>
                    <p>{createdFormatted}</p>
                  </div>
                </div>

                {/* Details Grid */}
                <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-background/60 p-3 text-xs sm:grid-cols-3">
                  <div className="flex items-center gap-1.5 text-foreground">
                    <Calendar className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      Needed: <strong>{lead.dateNeeded}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-foreground">
                    <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span className="truncate">{lead.locality}</span>
                  </div>
                  {typeof lead.budgetInr === 'number' && lead.budgetInr > 0 ? (
                    <div className="flex items-center gap-1.5 text-foreground">
                      <IndianRupee className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                      <span className="truncate">
                        Budget: ₹{lead.budgetInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ) : (
                    <div className="text-muted-foreground">Budget: Not specified</div>
                  )}
                </div>

                {lead.notes && (
                  <p className="mt-2.5 rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed text-foreground">
                    <strong className="text-muted-foreground">Notes:</strong> {lead.notes}
                  </p>
                )}

                {lead.customerReassignNote && (
                  <p className="mt-2 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-800 dark:text-indigo-200">
                    <strong>Reassignment note:</strong> {lead.customerReassignNote}
                  </p>
                )}

                {/* Contact Block (Masked vs Unlocked) */}
                <div className="mt-3 rounded-xl border border-border bg-muted/25 p-3">
                  {lead.isContactUnlocked && lead.customerPhone ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                          <Unlock className="size-3.5" aria-hidden="true" />
                          {lead.customerName || lead.customerNameMasked}
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-foreground">
                          {lead.customerPhone}
                        </p>
                        {lead.acceptedAtIso && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Accepted{' '}
                            {new Date(lead.acceptedAtIso).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {typeof lead.responseTimeMinutes === 'number'
                              ? ` · Response time: ${formatResponseMinutes(lead.responseTimeMinutes)}`
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {replyWaUrl && (
                          <a
                            href={replyWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Reply on WhatsApp
                          </a>
                        )}
                        <a
                          href={`tel:${lead.customerPhone}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
                        >
                          <Phone className="size-3.5" aria-hidden="true" />
                          Call
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <Lock className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          {lead.customerNameMasked}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                          {lead.customerPhoneMasked} ·{' '}
                          {leadTermsBlocked
                            ? 'Accept updated Terms above to unlock customer contact'
                            : 'Accept lead to reveal full phone & name'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {lead.status === 'new' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkSeen(lead)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            Mark seen
                          </button>
                        )}
                        {!lead.spamReported && !lead.piiDeletedAtIso && (
                          <button
                            type="button"
                            disabled={isBusy || leadTermsBlocked}
                            title={
                              leadTermsBlocked
                                ? 'Accept the updated Terms above to accept leads'
                                : undefined
                            }
                            onClick={() => void handleAccept(lead)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {leadTermsBlocked ? (
                              <Lock className="size-3.5" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                            )}
                            {isBusy ? 'Accepting…' : 'Accept lead'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Order value / Lost reason summary if already set */}
                {lead.status === 'ordered' && typeof lead.orderValueInr === 'number' && (
                  <p className="mt-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    Recorded order value: ₹{lead.orderValueInr.toLocaleString('en-IN')}
                  </p>
                )}
                {lead.status === 'lost' && lead.lostReason && (
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    <strong>Lost reason:</strong> {lead.lostReason}
                  </p>
                )}

                {cardError && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>{cardError}</span>
                  </div>
                )}

                {/* Lifecycle Actions Row */}
                {!lead.spamReported && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {lead.isContactUnlocked &&
                        lead.status !== 'replied' &&
                        lead.status !== 'ordered' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkReplied(lead)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-500/20 dark:text-sky-300 disabled:opacity-50"
                          >
                            <MessageCircle className="size-3" aria-hidden="true" />
                            Mark Replied
                          </button>
                        )}

                      {lead.isContactUnlocked && lead.status !== 'ordered' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setOrderingLeadId(orderingLeadId === lead.id ? null : lead.id);
                            setLosingLeadId(null);
                            setReportingSpamId(null);
                            setOrderValueInput(
                              typeof lead.orderValueInr === 'number'
                                ? String(lead.orderValueInr)
                                : ''
                            );
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          Mark Ordered
                        </button>
                      )}

                      {lead.status !== 'lost' && lead.status !== 'ordered' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setLosingLeadId(losingLeadId === lead.id ? null : lead.id);
                            setOrderingLeadId(null);
                            setReportingSpamId(null);
                            setLostReasonInput('');
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
                        >
                          <XCircle className="size-3" aria-hidden="true" />
                          Mark Lost
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setReportingSpamId(reportingSpamId === lead.id ? null : lead.id);
                        setOrderingLeadId(null);
                        setLosingLeadId(null);
                        setSpamReasonInput('');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <ShieldAlert className="size-3" aria-hidden="true" />
                      Report this lead as spam
                    </button>
                  </div>
                )}

                {/* Inline Mark Ordered prompt */}
                {orderingLeadId === lead.id && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                    <label
                      className="font-semibold text-foreground"
                      htmlFor={`order-val-${lead.id}`}
                    >
                      Order value ₹ (optional):
                    </label>
                    <input
                      id={`order-val-${lead.id}`}
                      type="number"
                      min={0}
                      step={1}
                      value={orderValueInput}
                      onChange={(e) => setOrderValueInput(e.target.value)}
                      placeholder="e.g. 1800"
                      className="w-32 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConfirmOrdered(lead)}
                      className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Save Ordered
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderingLeadId(null)}
                      className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Inline Mark Lost prompt */}
                {losingLeadId === lead.id && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs">
                    <input
                      type="text"
                      maxLength={240}
                      value={lostReasonInput}
                      onChange={(e) => setLostReasonInput(e.target.value)}
                      placeholder="Reason (e.g. Date fully booked, budget mismatch, no reply)"
                      className="min-w-[220px] flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConfirmLost(lead)}
                      className="cursor-pointer rounded-lg bg-foreground px-3 py-1.5 text-xs font-bold text-background disabled:opacity-50"
                    >
                      Confirm Lost
                    </button>
                    <button
                      type="button"
                      onClick={() => setLosingLeadId(null)}
                      className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Inline Spam Report prompt */}
                {reportingSpamId === lead.id && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs">
                    <input
                      type="text"
                      maxLength={240}
                      value={spamReasonInput}
                      onChange={(e) => setSpamReasonInput(e.target.value)}
                      placeholder="Why is this spam? (e.g. Fake number, promotional message)"
                      className="min-w-[220px] flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConfirmSpam(lead)}
                      className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Confirm Spam Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportingSpamId(null)}
                      className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
