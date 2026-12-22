import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Ban,
  Bell,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Flag,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_LEAD_RETENTION_DAYS,
  LeadFunnelStats,
  LeadStatus,
  PlatformLead,
  VendorResponsiveness,
  buildForwardToVendorWhatsAppUrl,
  formatLeadAge,
  formatResponseMinutes,
} from '../data/leads';
import { formatMoney, type SiteSettings, type Vendor } from '../data/vendors';
import {
  type AdminLeadsPagination,
  type AdminVendorLeadTermsRow,
  type LeadRetentionSummary,
  adminRejectLeadAsSpam,
  adminUpdateLeadNote,
  deleteAdminLeadCustomerData,
  fetchAdminPlatformLeads,
  purgeExpiredLeadCustomerData,
  reassignAdminLead,
  remindVendorForLead,
  revealAdminLeadContact,
  triggerAdminLeadScheduler,
} from '../services/leadsService';

interface AdminLeadsTabProps {
  adminUser: User;
  allVendors: Vendor[];
  siteSettings: SiteSettings;
  onToast: (message: string) => void;
  leadSoundEnabled?: boolean;
  onToggleLeadSound?: (enabled: boolean) => void;
  onPendingCountChange?: (count: number) => void;
}

type UnseenFilter = 'all' | '1h' | '3h' | '24h';
type DateRangeFilter = 'all' | 'today' | '7d';
type StatusFilter = 'all' | LeadStatus | 'spam';

const STATUS_BADGE: Record<LeadStatus, string> = {
  pending_review: 'border-amber-500/50 bg-amber-500 text-neutral-950',
  new: 'border-brand/40 bg-brand text-brand-foreground',
  seen: 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-200',
  accepted: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  replied: 'border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-200',
  ordered: 'border-emerald-600/45 bg-emerald-600 text-white',
  lost: 'border-border bg-muted text-muted-foreground',
  rejected_spam: 'border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-200',
};

const STATUS_LABEL: Record<LeadStatus, string> = {
  pending_review: 'Pending review',
  new: 'New',
  seen: 'Seen',
  accepted: 'Accepted',
  replied: 'Replied',
  ordered: 'Ordered',
  lost: 'Lost',
  rejected_spam: 'Rejected (Spam)',
};

const WHATSAPP_DELIVERY_LABELS: Record<string, string> = {
  baker_initial: 'Baker Alert',
  baker_new_lead: 'Baker Alert',
  customer_confirm: 'Customer Confirm',
  customer_confirmation: 'Customer Confirm',
  admin_lead_copy: 'Admin Copy',
  baker_reminder_30m: '30m Reminder',
  customer_accepted: 'Customer Chat Link',
  customer_review: 'Review Invite',
};

const WHATSAPP_STATUS_STYLE: Record<string, string> = {
  read: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  delivered: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  sent: 'border-sky-500/35 bg-sky-500/10 text-sky-800 dark:text-sky-200',
  queued_quiet_hours: 'border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200',
  sending: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  failed: 'border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-200',
  skipped: 'border-border bg-muted text-muted-foreground',
};

function formatDeliveryStatusText(status: string): string {
  if (status === 'queued_quiet_hours') return 'Queued (9am IST)';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function getLeadAgeHours(iso: string): number {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, (Date.now() - ts) / 3600000);
}

export function AdminLeadsTab({
  adminUser,
  allVendors,
  siteSettings,
  onToast,
  leadSoundEnabled = false,
  onToggleLeadSound,
  onPendingCountChange,
}: AdminLeadsTabProps) {
  const [leads, setLeads] = useState<PlatformLead[]>([]);
  const [funnel, setFunnel] = useState<LeadFunnelStats>({
    formOpened: 0,
    submitted: 0,
    accepted: 0,
    replied: 0,
    ordered: 0,
  });
  const [responsiveness, setResponsiveness] = useState<Record<string, VendorResponsiveness>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [unseenFilter, setUnseenFilter] = useState<UnseenFilter>('all');
  const [vendorFilter, setVendorFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [localityFilter, setLocalityFilter] = useState<string>('');
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>('all');

  // Revealed contact cache (in-memory only, masked by default)
  const [revealedMap, setRevealedMap] = useState<
    Record<string, { customerName: string; customerPhone: string }>
  >({});
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);

  // Single Remind ready link (iFrame-safe anchor handoff)
  const [readyReminder, setReadyReminder] = useState<{
    leadId: string;
    vendorName: string;
    waUrl: string;
    message: string;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // Bulk Remind (3+ hours unseen, one vendor at a time)
  const [bulkQueue, setBulkQueue] = useState<PlatformLead[]>([]);
  const [bulkIndex, setBulkIndex] = useState<number>(0);
  const [bulkPrepared, setBulkPrepared] = useState<{
    leadId: string;
    waUrl: string;
    message: string;
  } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Reassign Modal state
  const [reassignLead, setReassignLead] = useState<PlatformLead | null>(null);
  const [selectedReassignIds, setSelectedReassignIds] = useState<string[]>([]);
  const [reassignNote, setReassignNote] = useState(
    'We have shared your enquiry with another trusted local vendor on FindMyBites so you receive a faster quote.'
  );
  const [reassignSearch, setReassignSearch] = useState('');
  const [reassignSaving, setReassignSaving] = useState(false);

  // Inline Delete Customer PII confirmation
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteAllSamePhone, setDeleteAllSamePhone] = useState(true);
  const [purgingExpired, setPurgingExpired] = useState(false);
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  const [retentionInfo, setRetentionInfo] = useState<LeadRetentionSummary | null>(null);
  const [vendorTermsRows, setVendorTermsRows] = useState<AdminVendorLeadTermsRow[]>([]);
  const [showVendorTermsTable, setShowVendorTermsTable] = useState(true);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<AdminLeadsPagination | null>(null);
  const [runningScheduler, setRunningScheduler] = useState(false);

  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [noteTargetId, setNoteTargetId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const PAGE_SIZE = 50;

  const retentionDays =
    retentionInfo?.retentionDays ?? siteSettings.leadRetentionDays ?? DEFAULT_LEAD_RETENTION_DAYS;

  const vendorTermsById = useMemo(() => {
    const map = new Map<string, AdminVendorLeadTermsRow>();
    for (const row of vendorTermsRows) {
      map.set(row.vendorId, row);
    }
    return map;
  }, [vendorTermsRows]);

  const acceptedVendorTermsCount = useMemo(
    () => vendorTermsRows.filter((row) => Boolean(row.leadTermsAcceptedAt)).length,
    [vendorTermsRows]
  );

  const expiredPendingPurgeCount = useMemo(() => {
    if (typeof retentionInfo?.expiredPendingPurgeCount === 'number') {
      return retentionInfo.expiredPendingPurgeCount;
    }
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    return leads.filter((l) => {
      if (l.piiDeletedAtIso) return false;
      const ts = Date.parse(l.createdAtIso);
      return Number.isFinite(ts) && ts < cutoffMs;
    }).length;
  }, [retentionInfo, leads, retentionDays]);

  const lastPurgeLabel = useMemo(() => {
    const iso = retentionInfo?.lastPurgeAtIso;
    if (!iso) return 'Not run yet';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Not run yet';
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [retentionInfo]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminPlatformLeads(adminUser, { page, pageSize: PAGE_SIZE });
      setLeads(data.leads);
      setPagination(data.pagination ?? null);
      setFunnel(data.funnel);
      setResponsiveness(data.responsiveness);
      setRetentionInfo(data.retention ?? null);
      setVendorTermsRows(Array.isArray(data.vendorTerms) ? data.vendorTerms : []);
      const pending =
        typeof data.pendingCount === 'number'
          ? data.pendingCount
          : data.leads.filter((l) => l.status === 'pending_review').length;
      onPendingCountChange?.(pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load leads.');
    } finally {
      setLoading(false);
    }
  }, [adminUser, page, onPendingCountChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunSchedulerNow = async () => {
    setRunningScheduler(true);
    try {
      const res = await triggerAdminLeadScheduler(adminUser);
      if (res.quietHoursPaused) {
        onToast('Quiet hours active (9:00 PM – 9:00 AM IST). Outbound baker alerts are paused until 9:00 AM IST.');
      } else {
        onToast(
          `Scheduler ran: ${res.releasedQueuedCount} quiet alerts released, ${res.reminded30mCount} reminders, ${res.reassigned2hCount} reassigned, ${res.reviewInvitesSentCount} review invites.`
        );
      }
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not run automatic lead routing scheduler.');
    } finally {
      setRunningScheduler(false);
    }
  };

  const vendorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of leads) {
      map.set(l.vendorId, l.vendorName);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [leads]);

  const unseenCounts = useMemo(() => {
    let h1 = 0;
    let h3 = 0;
    let h24 = 0;
    for (const l of leads) {
      if (l.status !== 'new' || l.spamReported) continue;
      const hrs = getLeadAgeHours(l.sentToVendorAtIso || l.createdAtIso);
      if (hrs >= 1) h1 += 1;
      if (hrs >= 3) h3 += 1;
      if (hrs >= 24) h24 += 1;
    }
    return { h1, h3, h24 };
  }, [leads]);

  const unseen3hLeads = useMemo(
    () =>
      leads.filter(
        (l) =>
          l.status === 'new' &&
          !l.spamReported &&
          getLeadAgeHours(l.sentToVendorAtIso || l.createdAtIso) >= 3
      ),
    [leads]
  );

  const filteredLeads = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = Date.now() - 7 * 24 * 3600000;
    const locQuery = localityFilter.trim().toLowerCase();

    return leads.filter((l) => {
      if (unseenFilter !== 'all') {
        if (l.status !== 'new' || l.spamReported) return false;
        const hrs = getLeadAgeHours(l.sentToVendorAtIso || l.createdAtIso);
        if (unseenFilter === '1h' && hrs < 1) return false;
        if (unseenFilter === '3h' && hrs < 3) return false;
        if (unseenFilter === '24h' && hrs < 24) return false;
      }
      if (vendorFilter !== 'all' && l.vendorId !== vendorFilter) return false;
      if (statusFilter === 'spam') {
        if (!l.spamReported && l.status !== 'rejected_spam') return false;
      } else if (statusFilter !== 'all' && l.status !== statusFilter) {
        return false;
      }
      if (locQuery && !l.locality.toLowerCase().includes(locQuery)) return false;

      if (dateRangeFilter !== 'all') {
        const ts = Date.parse(l.createdAtIso);
        if (!Number.isFinite(ts)) return false;
        if (dateRangeFilter === 'today' && ts < todayStart) return false;
        if (dateRangeFilter === '7d' && ts < sevenDaysAgo) return false;
      }
      return true;
    });
  }, [leads, unseenFilter, vendorFilter, statusFilter, localityFilter, dateRangeFilter]);

  const handleToggleReveal = async (lead: PlatformLead) => {
    if (revealedMap[lead.id]) {
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[lead.id];
        return next;
      });
      return;
    }
    setBusyLeadId(lead.id);
    try {
      const contact = await revealAdminLeadContact(lead.id, adminUser);
      setRevealedMap((prev) => ({ ...prev, [lead.id]: contact }));
      onToast(`Customer contact revealed for ${lead.reference} (logged in Audit Log).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reveal contact.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleRemindSingle = async (lead: PlatformLead) => {
    setBusyLeadId(lead.id);
    try {
      const result = await remindVendorForLead(lead.id, adminUser);
      setLeads((prev) =>
        prev.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                reminderCount: result.reminderCount,
                lastReminderAtIso: result.lastReminderAtIso,
                lastReminderBy: result.lastReminderBy,
              }
            : item
        )
      );
      setReadyReminder({
        leadId: lead.id,
        vendorName: lead.vendorName,
        waUrl: result.waUrl,
        message: result.message,
      });
      onToast(`Reminder logged for ${lead.vendorName}. Tap Open WhatsApp below to send.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not prepare reminder.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleStartBulkRemind = () => {
    if (unseen3hLeads.length === 0) {
      onToast('No leads unseen for 3+ hours right now.');
      return;
    }
    setBulkQueue(unseen3hLeads);
    setBulkIndex(0);
    setBulkPrepared(null);
  };

  const handleBulkPrepareCurrent = async () => {
    const current = bulkQueue[bulkIndex];
    if (!current) return;
    setBulkBusy(true);
    try {
      const result = await remindVendorForLead(current.id, adminUser);
      setLeads((prev) =>
        prev.map((item) =>
          item.id === current.id
            ? {
                ...item,
                reminderCount: result.reminderCount,
                lastReminderAtIso: result.lastReminderAtIso,
                lastReminderBy: result.lastReminderBy,
              }
            : item
        )
      );
      setBulkPrepared({
        leadId: current.id,
        waUrl: result.waUrl,
        message: result.message,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not prepare reminder.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkNext = () => {
    setBulkPrepared(null);
    if (bulkIndex + 1 >= bulkQueue.length) {
      setBulkQueue([]);
      setBulkIndex(0);
      onToast('Finished bulk reminder queue.');
    } else {
      setBulkIndex((i) => i + 1);
    }
  };

  const openReassignModal = (lead: PlatformLead) => {
    setReassignLead(lead);
    setSelectedReassignIds([]);
    setReassignSearch('');
    setReassignNote(
      'We have shared your enquiry with another trusted local vendor on FindMyBites so you receive a faster quote.'
    );
  };

  const candidateVendors = useMemo(() => {
    if (!reassignLead) return [];
    const assigned = new Set(reassignLead.assignedVendorIds || [reassignLead.vendorId]);
    const originVendor = allVendors.find((v) => v.id === reassignLead.vendorId);
    const targetCat = (originVendor?.category || '').toLowerCase();
    const targetLocality = reassignLead.locality.toLowerCase();
    const q = reassignSearch.trim().toLowerCase();

    return allVendors
      .filter((v) => !assigned.has(v.id) && !v.isDemo && v.whatsappNumber)
      .filter((v) => {
        if (!q) return true;
        return (
          v.name.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q) ||
          v.area.toLowerCase().includes(q) ||
          v.city.toLowerCase().includes(q)
        );
      })
      .map((v) => {
        let score = 0;
        if (targetCat && v.category.toLowerCase() === targetCat) score += 3;
        if (
          targetLocality &&
          (targetLocality.includes(v.area.toLowerCase()) ||
            targetLocality.includes(v.city.toLowerCase()) ||
            v.area.toLowerCase().includes(targetLocality))
        ) {
          score += 2;
        }
        return { vendor: v, score };
      })
      .sort((a, b) => b.score - a.score || a.vendor.name.localeCompare(b.vendor.name))
      .slice(0, 40);
  }, [reassignLead, allVendors, reassignSearch]);

  const handleConfirmReassign = async () => {
    if (!reassignLead || selectedReassignIds.length === 0) return;
    setReassignSaving(true);
    try {
      const res = await reassignAdminLead(
        reassignLead.id,
        selectedReassignIds,
        reassignNote.trim(),
        adminUser
      );
      onToast(
        `Reassigned ${reassignLead.reference} to ${res.createdLeads.length} additional vendor(s) (${res.assignedVendorCount}/3 max).`
      );
      setReassignLead(null);
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reassign lead.');
    } finally {
      setReassignSaving(false);
    }
  };

  const handleConfirmDeletePii = async (leadId: string) => {
    setBusyLeadId(leadId);
    try {
      const res = await deleteAdminLeadCustomerData(leadId, deleteAllSamePhone, adminUser);
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
      setDeleteTargetId(null);
      onToast(
        `Deleted personal data on ${res.redactedCount} lead record(s) (logged in Audit Log).`
      );
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete customer data.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleRunRetentionPurge = async () => {
    setPurgingExpired(true);
    try {
      const res = await purgeExpiredLeadCustomerData(adminUser);
      setConfirmPurgeOpen(false);
      onToast(
        res.purgedCount > 0
          ? `Purged personal data from ${res.purgedCount} lead(s) older than ${res.retentionDays} days.`
          : `No leads older than ${res.retentionDays} days needed personal data removal.`
      );
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not run retention purge.');
    } finally {
      setPurgingExpired(false);
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsgId(id);
    window.setTimeout(() => setCopiedMsgId(null), 2000);
  };

  const handleConfirmRejectSpam = async (leadId: string) => {
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      onToast('Please enter a short reason before rejecting as spam.');
      return;
    }
    setBusyLeadId(leadId);
    try {
      await adminRejectLeadAsSpam(leadId, trimmed, adminUser);
      setRejectTargetId(null);
      setRejectReason('');
      onToast('Lead rejected as spam (hidden from vendor inbox & logged).');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reject lead.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleSaveAdminNote = async (leadId: string) => {
    setBusyLeadId(leadId);
    try {
      await adminUpdateLeadNote(leadId, noteDraft.trim(), adminUser);
      setLeads((prev) =>
        prev.map((item) =>
          item.id === leadId ? { ...item, adminNote: noteDraft.trim() || undefined } : item
        )
      );
      setNoteTargetId(null);
      onToast('Admin note saved.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setBusyLeadId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Automatic Lead Routing Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4">
        <div className="space-y-1">
          <p className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200">
            Automatic WhatsApp Lead Routing is ON
          </p>
          <p className="text-xs text-emerald-900/85 dark:text-emerald-200/85 leading-relaxed">
            New leads send WhatsApp templates immediately to the baker (with private Accept/Decline
            link) and customer · <strong>30m</strong> reminder · <strong>2h</strong> or{' '}
            <strong>Decline</strong> auto-reassign · paused <strong>9:00 PM – 9:00 AM IST</strong> ·
            post-event review invites · you are emailed <strong>only</strong> on send failure or if
            no baker accepts.
          </p>
        </div>
        <button
          type="button"
          disabled={runningScheduler}
          onClick={() => void handleRunSchedulerNow()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
        >
          <RefreshCw className={`size-3.5 ${runningScheduler ? 'animate-spin' : ''}`} aria-hidden="true" />
          {runningScheduler ? 'Running…' : 'Run Scheduler Now'}
        </button>
      </div>
      {/* Real-Data Funnel Overview */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Form Opened', value: funnel.formOpened, sub: 'Quote modal opened' },
          {
            label: 'Submitted',
            value: funnel.submitted,
            sub:
              funnel.formOpened > 0
                ? `${Math.round((funnel.submitted / funnel.formOpened) * 100)}% of opens`
                : 'Real leads',
          },
          {
            label: 'Accepted',
            value: funnel.accepted,
            sub:
              funnel.submitted > 0
                ? `${Math.round((funnel.accepted / funnel.submitted) * 100)}% accept rate`
                : 'Unlocked by vendor',
          },
          {
            label: 'Replied',
            value: funnel.replied,
            sub:
              funnel.accepted > 0
                ? `${Math.round((funnel.replied / funnel.accepted) * 100)}% of accepted`
                : 'Marked replied',
          },
          {
            label: 'Ordered',
            value: funnel.ordered,
            sub:
              funnel.submitted > 0
                ? `${Math.round((funnel.ordered / funnel.submitted) * 100)}% conversion`
                : 'Marked ordered',
          },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-border bg-card p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-foreground">{card.value}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Retention Purge Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
          expiredPendingPurgeCount > 0
            ? 'border-amber-500/45 bg-amber-500/10'
            : 'border-border bg-card'
        }`}
      >
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-extrabold text-foreground">
            Leads older than {retentionDays} days waiting to be purged:{' '}
            <span
              className={`font-mono ${
                expiredPendingPurgeCount > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {expiredPendingPurgeCount}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            Last purge: <strong className="text-foreground">{lastPurgeLabel}</strong>
            {retentionInfo?.lastPurgeAtIso && retentionInfo.lastPurgeBy === 'cron'
              ? ' (automatic daily run)'
              : retentionInfo?.lastPurgeAtIso
                ? ' (manual run)'
                : ''}
            {typeof retentionInfo?.lastPurgeCount === 'number' && retentionInfo.lastPurgeAtIso
              ? ` · ${retentionInfo.lastPurgeCount} lead${retentionInfo.lastPurgeCount === 1 ? '' : 's'} cleared`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmPurgeOpen((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
            expiredPendingPurgeCount > 0
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'border border-border bg-background text-foreground hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400'
          }`}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Retention Purge ({retentionDays}d)
        </button>
      </div>

      {/* Vendor Lead Terms Acceptance Table */}
      {vendorTermsRows.length > 0 && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <p className="text-xs font-extrabold text-foreground">
                Vendor Updated Lead Terms Acceptance (2026-12-05)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Accepted by{' '}
                <strong className="text-foreground">
                  {acceptedVendorTermsCount} of {vendorTermsRows.length}
                </strong>{' '}
                storefront{vendorTermsRows.length === 1 ? '' : 's'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowVendorTermsTable((prev) => !prev)}
              className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
            >
              {showVendorTermsTable ? 'Hide table' : 'Show table'}
            </button>
          </div>
          {showVendorTermsTable && (
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-muted/60 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2">Vendor</th>
                    <th className="px-3 py-2">City</th>
                    <th className="px-3 py-2">Plan / Status</th>
                    <th className="px-4 py-2">Lead Terms Accepted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {vendorTermsRows.map((vt) => {
                    const acceptedFormatted = vt.leadTermsAcceptedAt
                      ? new Date(vt.leadTermsAcceptedAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : null;
                    return (
                      <tr key={vt.vendorId} className="hover:bg-muted/20">
                        <td className="px-4 py-2 font-bold text-foreground">{vt.vendorName}</td>
                        <td className="px-3 py-2 text-muted-foreground">{vt.city || '—'}</td>
                        <td className="px-3 py-2 capitalize text-muted-foreground">
                          {vt.planTier} · {vt.status.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-2">
                          {vt.leadTermsAcceptedAt ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Check className="size-3" aria-hidden="true" />
                              Accepted ({vt.leadTermsVersion || '2026-12-05'}) · {acceptedFormatted}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleStartBulkRemind}
            disabled={unseen3hLeads.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Bell className="size-3.5" aria-hidden="true" />
            Bulk Remind (3+ hrs unseen: {unseen3hLeads.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onToggleLeadSound && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground">
              {leadSoundEnabled ? (
                <Volume2 className="size-3.5 text-brand" aria-hidden="true" />
              ) : (
                <VolumeX className="size-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              <span>Play a sound when a new lead arrives</span>
              <input
                type="checkbox"
                checked={leadSoundEnabled}
                onChange={(e) => onToggleLeadSound(e.target.checked)}
                className="size-4 accent-[#ef6c22]"
              />
            </label>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Leads
          </button>
        </div>
      </div>

      {confirmPurgeOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs">
          <p className="font-semibold text-red-800 dark:text-red-200">
            Delete customer name, phone &amp; notes on all leads older than{' '}
            <strong>{retentionDays} days</strong>? Lead counts and analytics will remain intact.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={purgingExpired}
              onClick={() => void handleRunRetentionPurge()}
              className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {purgingExpired ? 'Purging…' : 'Confirm Purge'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmPurgeOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Ready Single Reminder Banner (iFrame-safe link handoff) */}
      {readyReminder && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-extrabold text-emerald-800 dark:text-emerald-200">
              Reminder logged for {readyReminder.vendorName} — ready to send on WhatsApp
            </p>
            <button
              type="button"
              onClick={() => setReadyReminder(null)}
              aria-label="Close reminder banner"
              className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="rounded-lg border border-border bg-background/80 p-2.5 text-[11px] leading-relaxed text-foreground">
            {readyReminder.message}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={readyReminder.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1ebe5d]"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              Open WhatsApp
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => handleCopyText(readyReminder.leadId, readyReminder.message)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:border-brand"
            >
              {copiedMsgId === readyReminder.leadId ? (
                <Check className="size-3.5 text-emerald-600" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copiedMsgId === readyReminder.leadId ? 'Copied' : 'Copy Message'}
            </button>
          </div>
        </div>
      )}

      {/* Filter Controls */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Queue &amp; SLA:
          </span>
          {(
            [
              { id: 'all', label: `All Leads (${leads.length})` },
              { id: '1h', label: `Unseen 1+ hr (${unseenCounts.h1})` },
              { id: '3h', label: `Unseen 3+ hrs (${unseenCounts.h3})` },
              { id: '24h', label: `Unseen 24+ hrs (${unseenCounts.h24})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setUnseenFilter(f.id)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                unseenFilter === f.id
                  ? 'border-brand bg-brand text-brand-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <select
            aria-label="Filter by vendor"
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground outline-none focus:border-brand"
          >
            <option value="all">All Vendors</option>
            {vendorOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground outline-none focus:border-brand"
          >
            <option value="all">All Statuses</option>
            <option value="pending_review">Pending review</option>
            <option value="new">New</option>
            <option value="seen">Seen</option>
            <option value="accepted">Accepted</option>
            <option value="replied">Replied</option>
            <option value="ordered">Ordered</option>
            <option value="lost">Lost</option>
            <option value="rejected_spam">Rejected (Spam)</option>
            <option value="spam">Reported / Rejected Spam</option>
          </select>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              value={localityFilter}
              onChange={(e) => setLocalityFilter(e.target.value)}
              placeholder="Filter locality or city..."
              className="w-full rounded-xl border border-border bg-background py-2 pl-8 pr-3 text-xs text-foreground outline-none focus:border-brand"
            />
          </div>

          <div className="inline-flex rounded-xl border border-border bg-background p-0.5">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7 Days' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDateRangeFilter(d.id)}
                className={`flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                  dateRangeFilter === d.id
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs font-semibold text-red-700 dark:text-red-300">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}

      {/* Leads List */}
      {loading && leads.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-xs text-muted-foreground">
          Loading platform leads…
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <ShieldCheck className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-extrabold text-foreground">No leads match these filters</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Real quote submissions from storefronts with Lead Mode ON appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLeads.map((lead) => {
            const revealed = revealedMap[lead.id];
            const isBusy = busyLeadId === lead.id;
            const resp = responsiveness[lead.vendorId];
            const remainingReassignSlots = Math.max(0, 3 - lead.reassignedVendorCount);
            const isRejectedSpam = lead.status === 'rejected_spam';
            const deliveryEntries = lead.whatsappDeliveries
              ? Object.entries(lead.whatsappDeliveries)
              : [];
            const createdLabel = new Date(lead.createdAtIso).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={lead.id}
                className="rounded-2xl border border-border bg-card p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_BADGE[lead.status]}`}
                      >
                        {STATUS_LABEL[lead.status]}
                      </span>
                      <span className="font-mono text-xs font-bold text-foreground">
                        {lead.reference}
                      </span>
                      <span className="text-xs font-bold text-foreground">
                        → {lead.vendorName}
                      </span>
                      {lead.sentBy === 'auto' && (
                        <span className="inline-flex items-center rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          Auto-sent
                        </span>
                      )}
                      {lead.sentBy === 'admin' && (
                        <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          Sent by admin
                        </span>
                      )}
                      {(() => {
                        const vt = vendorTermsById.get(lead.vendorId);
                        if (!vt) return null;
                        return vt.leadTermsAcceptedAt ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            <Check className="size-2.5" aria-hidden="true" />
                            Lead Terms Accepted
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                            Lead Terms Pending
                          </span>
                        );
                      })()}
                      {lead.spamReported && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                          <Flag className="size-3" />
                          Spam ({lead.spamReportReason || 'Vendor reported'})
                        </span>
                      )}
                      {lead.piiDeletedAtIso && (
                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          Personal data deleted
                        </span>
                      )}
                      {lead.reassignedVendorCount > 1 && (
                        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                          Assigned {lead.reassignedVendorCount}/3 vendors
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-extrabold text-foreground">{lead.itemNeeded}</p>
                  </div>

                  <div className="text-right text-[11px] text-muted-foreground">
                    <p className="inline-flex items-center gap-1 font-bold text-foreground">
                      <Clock className="size-3 text-brand" aria-hidden="true" />
                      {formatLeadAge(lead.createdAtIso)}
                    </p>
                    <p>{createdLabel}</p>
                  </div>
                </div>

                {/* Info Grid including Masked Customer & Vendor Responsiveness */}
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border/70 bg-background/60 p-3 text-xs md:grid-cols-4">
                  {/* Customer (Masked by default with Show button) */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Customer
                    </p>
                    {revealed ? (
                      <>
                        <p className="font-bold text-foreground">{revealed.customerName}</p>
                        <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {revealed.customerPhone}
                        </p>
                        {revealed.customerPhone.replace(/\D/g, '').length >= 10 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            <a
                              href={`https://wa.me/${revealed.customerPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                                `Hi ${revealed.customerName || 'there'}, this is FindMyBites following up on your request (${lead.reference}) for "${lead.itemNeeded}" needed on ${lead.dateNeeded}. Could you share the quantity or any details you need?`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-[#25D366] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#1ebe5d]"
                            >
                              <MessageCircle className="size-2.5" aria-hidden="true" />
                              WhatsApp
                            </a>
                            <a
                              href={`tel:${revealed.customerPhone}`}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-bold text-foreground hover:border-brand hover:text-brand"
                            >
                              <Phone className="size-2.5" aria-hidden="true" />
                              Call
                            </a>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="font-bold text-foreground">{lead.customerNameMasked}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {lead.customerPhoneMasked}
                        </p>
                      </>
                    )}
                    {!lead.piiDeletedAtIso && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleReveal(lead)}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand disabled:opacity-50"
                      >
                        {revealed ? (
                          <>
                            <EyeOff className="size-3" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye className="size-3" /> Show
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Date & Locality */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Date &amp; Locality
                    </p>
                    <p className="flex items-center gap-1 font-semibold text-foreground">
                      <Calendar className="size-3 text-brand" aria-hidden="true" />
                      {lead.dateNeeded}
                    </p>
                    <p className="flex items-center gap-1 text-muted-foreground">
                      <MapPin className="size-3 text-brand" aria-hidden="true" />
                      <span className="truncate">{lead.locality}</span>
                    </p>
                    {typeof lead.budgetInr === 'number' && lead.budgetInr > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        Budget: ₹{lead.budgetInr.toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>

                  {/* Vendor Responsiveness (Real Data Only) */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Vendor Responsiveness
                    </p>
                    {resp && resp.totalLeads > 0 ? (
                      <>
                        <p className="font-semibold text-foreground">
                          Avg accept:{' '}
                          <span className="font-mono">
                            {formatResponseMinutes(resp.avgAcceptMinutes)}
                          </span>
                        </p>
                        <p className="text-muted-foreground">
                          Accepted:{' '}
                          <strong className="font-mono text-foreground">
                            {resp.acceptRatePercent !== null ? `${resp.acceptRatePercent}%` : '—'}
                          </strong>{' '}
                          ({resp.acceptedCount}/{resp.totalLeads})
                        </p>
                      </>
                    ) : (
                      <p className="text-muted-foreground">No history yet</p>
                    )}
                  </div>

                  {/* Reminders */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Reminders
                    </p>
                    <p className="font-semibold text-foreground">
                      Sent: <span className="font-mono">{lead.reminderCount}</span>
                    </p>
                    {lead.lastReminderAtIso ? (
                      <p className="text-[11px] text-muted-foreground">
                        Last:{' '}
                        {new Date(lead.lastReminderAtIso).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">Not reminded yet</p>
                    )}
                    {typeof lead.orderValueInr === 'number' && (
                      <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        Order: ₹{lead.orderValueInr.toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Clear Customer Request & Message Details */}
                {(() => {
                  const matchedVendor = allVendors.find((v) => v.id === lead.vendorId);
                  const matchedProduct = matchedVendor
                    ? matchedVendor.products.find(
                        (p) =>
                          (lead.productId && p.id === lead.productId) ||
                          p.name.trim().toLowerCase() === lead.itemNeeded.trim().toLowerCase()
                      )
                    : undefined;
                  return (
                    <div className="rounded-xl border border-border/80 bg-muted/35 p-3 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                        What the customer asked for
                      </p>
                      <div className="mt-1.5 flex items-start gap-2.5">
                        {matchedProduct?.image && (
                          <img
                            src={matchedProduct.image}
                            alt={matchedProduct.name}
                            width={40}
                            height={40}
                            loading="lazy"
                            decoding="async"
                            className="size-10 shrink-0 rounded-lg border border-border object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-bold text-foreground">
                            Item: <span className="text-brand">{lead.itemNeeded}</span>
                            {matchedProduct && (
                              <span className="ml-1.5 font-mono text-[11px] font-semibold text-muted-foreground">
                                ({matchedProduct.priceUsd > 0 ? formatMoney(matchedProduct.priceUsd, 'INR') : 'Price on request'}
                                {matchedProduct.serves ? ` · ${matchedProduct.serves}` : ''})
                              </span>
                            )}
                          </p>
                          {lead.notes ? (
                            <p className="leading-relaxed text-foreground">
                              <strong className="text-muted-foreground">Customer message:</strong>{' '}
                              {lead.notes}
                            </p>
                          ) : (
                            <p className="italic text-muted-foreground">
                              No extra notes or quantity entered by customer — they only submitted the item, date, and locality.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {lead.adminNote && (
                  <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-950 dark:text-amber-100">
                    <strong>Admin note:</strong> {lead.adminNote}
                  </p>
                )}

                {isRejectedSpam && lead.rejectedReason && (
                  <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-800 dark:text-rose-200">
                    <strong>Rejected as spam:</strong> {lead.rejectedReason}
                  </p>
                )}

                {lead.customerReassignNote && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-800 dark:text-indigo-200">
                    <span>
                      <strong>Customer reassignment note:</strong> {lead.customerReassignNote}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(`note-${lead.id}`, lead.customerReassignNote || '')
                      }
                      className="cursor-pointer font-bold underline"
                    >
                      {copiedMsgId === `note-${lead.id}` ? 'Copied' : 'Copy note'}
                    </button>
                  </div>
                )}

                {/* WhatsApp Business API Delivery Status Log */}
                {deliveryEntries.length > 0 && (
                  <div className="rounded-xl border border-border/70 bg-background/60 p-3 text-xs space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      WhatsApp Delivery Log
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {deliveryEntries.map(([key, rec]) => {
                        const label = WHATSAPP_DELIVERY_LABELS[key] || key;
                        const style =
                          WHATSAPP_STATUS_STYLE[rec.status] || WHATSAPP_STATUS_STYLE.skipped;
                        return (
                          <span
                            key={key}
                            title={rec.error ? `${label}: ${rec.error}` : `${label}: ${rec.status}`}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${style}`}
                          >
                            <span>{label}:</span>
                            <span>{formatDeliveryStatusText(rec.status)}</span>
                            {rec.status === 'failed' && rec.error && (
                              <span className="max-w-[180px] truncate font-normal opacity-90">
                                ({rec.error})
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Per-Lead Admin Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isRejectedSpam && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy || Boolean(lead.spamReported)}
                          onClick={() => void handleRemindSingle(lead)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#1ebe5d] disabled:opacity-50"
                        >
                          <Send className="size-3.5" aria-hidden="true" />
                          Remind vendor
                        </button>

                        {!lead.spamReported && (
                          <a
                            href={buildForwardToVendorWhatsAppUrl(lead)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Opens your WhatsApp contact picker with a clean, privacy-safe summary to forward to any vendor"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Forward on WhatsApp
                          </a>
                        )}

                        <button
                          type="button"
                          disabled={isBusy || remainingReassignSlots <= 0 || Boolean(lead.piiDeletedAtIso)}
                          onClick={() => openReassignModal(lead)}
                          title={
                            remainingReassignSlots <= 0
                              ? 'Maximum 3 vendors reached for this lead'
                              : `Can assign up to ${remainingReassignSlots} more vendor(s)`
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Users className="size-3.5" aria-hidden="true" />
                          Reassign ({lead.reassignedVendorCount}/3)
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTargetId(rejectTargetId === lead.id ? null : lead.id);
                            setRejectReason('');
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300 disabled:opacity-50"
                        >
                          <Ban className="size-3.5" aria-hidden="true" />
                          Mark Spam
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (noteTargetId === lead.id) {
                          setNoteTargetId(null);
                        } else {
                          setNoteTargetId(lead.id);
                          setNoteDraft(lead.adminNote || '');
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground hover:border-brand hover:text-foreground disabled:opacity-50"
                    >
                      <FileText className="size-3.5" aria-hidden="true" />
                      {lead.adminNote ? 'Edit note' : 'Add note'}
                    </button>
                  </div>

                  {!lead.piiDeletedAtIso && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setDeleteTargetId(deleteTargetId === lead.id ? null : lead.id)
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete this customer&apos;s data
                    </button>
                  )}
                </div>

                {/* Inline Add/Edit Admin Note */}
                {noteTargetId === lead.id && (
                  <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={320}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add an internal admin note (never shown to customers)..."
                      className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-brand"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveAdminNote(lead.id)}
                        className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                      >
                        Save Note
                      </button>
                      <button
                        type="button"
                        onClick={() => setNoteTargetId(null)}
                        className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Reject as Spam Confirmation */}
                {rejectTargetId === lead.id && (
                  <div className="flex flex-col gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={240}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Reason for rejecting as spam (required, e.g. fake phone / test submission)..."
                      className="flex-1 rounded-lg border border-rose-500/40 bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-rose-500"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || !rejectReason.trim()}
                        onClick={() => void handleConfirmRejectSpam(lead.id)}
                        className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        Confirm Spam Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectTargetId(null)}
                        className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Delete Customer Data Confirmation */}
                {deleteTargetId === lead.id && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-bold text-red-800 dark:text-red-200">
                        Permanently delete personal details (name, phone, notes) for this customer?
                      </p>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-foreground">
                        <input
                          type="checkbox"
                          checked={deleteAllSamePhone}
                          onChange={(e) => setDeleteAllSamePhone(e.target.checked)}
                          className="size-3.5 accent-red-600"
                        />
                        Also delete personal data across all leads submitted with this phone number
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmDeletePii(lead.id)}
                        className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Delete Data
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(null)}
                        className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground"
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

      {pagination && pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-xs">
          <span className="text-muted-foreground">
            Page <strong className="text-foreground">{pagination.page}</strong> of{' '}
            <strong className="text-foreground">{pagination.totalPages}</strong> (
            {pagination.total} total leads)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-3 py-1 font-bold text-foreground hover:border-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || !pagination.hasMore}
              onClick={() => setPage((p) => p + 1)}
              className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-3 py-1 font-bold text-foreground hover:border-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Bulk Remind Guided Stepper Modal (1 vendor at a time with Next button) */}
      {bulkQueue.length > 0 && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setBulkQueue([])}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                  Bulk Remind · One vendor at a time ({bulkIndex + 1} of {bulkQueue.length})
                </p>
                <h4 className="text-base font-extrabold text-foreground">
                  {bulkQueue[bulkIndex]?.vendorName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setBulkQueue([])}
                aria-label="Close bulk remind"
                className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            {bulkQueue[bulkIndex] && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-1">
                  <p className="font-bold text-foreground">
                    {bulkQueue[bulkIndex].reference} · {bulkQueue[bulkIndex].itemNeeded}
                  </p>
                  <p className="text-muted-foreground">
                    Needed on <strong>{bulkQueue[bulkIndex].dateNeeded}</strong> ·{' '}
                    {bulkQueue[bulkIndex].locality} · Age:{' '}
                    <strong>{formatLeadAge(bulkQueue[bulkIndex].createdAtIso)}</strong>
                  </p>
                </div>

                {bulkPrepared && bulkPrepared.leadId === bulkQueue[bulkIndex].id ? (
                  <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3">
                    <p className="font-bold text-emerald-800 dark:text-emerald-200">
                      Reminder logged! Send on WhatsApp, then click Next:
                    </p>
                    <p className="rounded-lg bg-background/80 p-2 text-[11px] text-foreground">
                      {bulkPrepared.message}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={bulkPrepared.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-3.5" />
                        Open WhatsApp
                        <ExternalLink className="size-3" />
                      </a>
                      <button
                        type="button"
                        onClick={handleBulkNext}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover"
                      >
                        {bulkIndex + 1 >= bulkQueue.length ? 'Finish' : 'Next vendor'}
                        <ChevronRight className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkPrepareCurrent()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                    >
                      <Send className="size-3.5" />
                      {bulkBusy ? 'Preparing…' : 'Log Reminder & Get WhatsApp Link'}
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkNext}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Skip / Next
                      <ChevronRight className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reassign Lead Modal (max 3 vendors per lead total) */}
      {reassignLead && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setReassignLead(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                  Reassign Lead · {reassignLead.reference}
                </p>
                <h4 className="text-base font-extrabold text-foreground">
                  Offer to 1–2 other suitable vendors (max 3 total)
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setReassignLead(null)}
                aria-label="Close reassign modal"
                className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="font-bold text-foreground">{reassignLead.itemNeeded}</p>
                <p className="mt-0.5 text-muted-foreground">
                  Currently assigned: <strong>{reassignLead.reassignedVendorCount}/3</strong> · You
                  can add up to{' '}
                  <strong>{Math.max(0, 3 - reassignLead.reassignedVendorCount)}</strong> more
                  vendor(s).
                </p>
              </div>

              <div>
                <label className="mb-1 block font-bold text-foreground">
                  Search suitable vendors (same category &amp; locality prioritized)
                </label>
                <input
                  type="text"
                  value={reassignSearch}
                  onChange={(e) => setReassignSearch(e.target.value)}
                  placeholder="Search vendor name, category, area or city..."
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-brand"
                />
              </div>

              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-border p-2">
                {candidateVendors.length === 0 ? (
                  <p className="p-4 text-center text-muted-foreground">
                    No matching vendors available.
                  </p>
                ) : (
                  candidateVendors.map(({ vendor }) => {
                    const checked = selectedReassignIds.includes(vendor.id);
                    const maxAddable = Math.min(
                      2,
                      Math.max(0, 3 - reassignLead.reassignedVendorCount)
                    );
                    const disabled = !checked && selectedReassignIds.length >= maxAddable;
                    return (
                      <label
                        key={vendor.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                          checked
                            ? 'border-brand bg-brand-soft/30'
                            : 'border-border/70 bg-background hover:border-brand/40'
                        } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedReassignIds((prev) => [...prev, vendor.id]);
                              } else {
                                setSelectedReassignIds((prev) =>
                                  prev.filter((id) => id !== vendor.id)
                                );
                              }
                            }}
                            className="size-4 accent-[#ef6c22]"
                          />
                          <div>
                            <p className="font-bold text-foreground">{vendor.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {vendor.category} · {vendor.area}, {vendor.city}
                            </p>
                          </div>
                        </div>
                        <UserCheck
                          className={`size-4 ${checked ? 'text-brand' : 'text-muted-foreground/40'}`}
                        />
                      </label>
                    );
                  })
                )}
              </div>

              <div>
                <label className="mb-1 block font-bold text-foreground">
                  Note for customer (saved on the reassigned lead)
                </label>
                <textarea
                  rows={2}
                  maxLength={280}
                  value={reassignNote}
                  onChange={(e) => setReassignNote(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
              <button
                type="button"
                onClick={() => setReassignLead(null)}
                className="cursor-pointer rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-muted-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reassignSaving || selectedReassignIds.length === 0}
                onClick={() => void handleConfirmReassign()}
                className="cursor-pointer rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
              >
                {reassignSaving
                  ? 'Reassigning…'
                  : `Assign to ${selectedReassignIds.length} Vendor(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
