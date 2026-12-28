import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BadgeCheck,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe2,
  History,
  KeyRound,
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  Store,
  Trash2,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { compressImageFile } from '../utils/imageUpload';
import { AdminWhatsAppSettingsCard } from './AdminWhatsAppSettingsCard';
import {
  AdminTransferRecord,
  BookingEnquiry,
  CloudVendorMetric,
  CurrencyCode,
  DEFAULT_COMMISSION_POLICY_TEXT,
  EventRequest,
  SiteSettings,
  Vendor,
  formatMoney,
  generateTransferPasscode,
  getCustomBuilderModeConfig,
  getVendorAllCategories,
  getVendorCoverageLabel,
  isPaidPlanTier,
  normalizePhoneDigits,
  suggestBuilderModeForCategory,
} from '../data/vendors';
import {
  DEFAULT_LEAD_AUTO_SEND_MINUTES,
  DEFAULT_LEAD_DASHBOARD_URL,
  DEFAULT_LEAD_REMINDER_TEMPLATE,
  DEFAULT_LEAD_RETENTION_DAYS,
  DEFAULT_LEAD_ROUTING_MODE,
  LeadRoutingMode,
  LeadUnlockMode,
} from '../data/leads';
import {
  AdminAuditLogEntry,
  AdminGeneratedResetOtpResult,
  AdminReviewRecord,
  CampaignAnalyticsSummary,
  adminDeleteBookingInCloud,
  adminDeleteEventRequestInCloud,
  adminGenerateVendorResetOtp,
  adminUpdateEventRequestStatus,
  deleteReviewInCloud,
  deleteVendorInCloud,
  fetchAdminAuditLog,
  fetchCampaignAnalyticsInCloud,
  moderateReviewInCloud,
  saveSiteSettingsInCloud,
  updateBookingStatusInCloud,
  updateVendorInCloud,
} from '../services/firestoreService';
import { formatUtmBadgeLabel } from '../utils/utmAttribution';
import {
  PRIORITY_SEO_CITY_SLUGS,
  SEO_CATEGORIES,
  SEO_CITIES,
  generateAutoStoreSeo,
  generateLiveSitemapXml,
} from '../utils/seoDirectory';
import {
  formatAuditActionLabel,
  formatAuditTimestamp,
  maskEmail,
  maskPhone,
} from '../utils/adminSafety';
import {
  buildRemoveContactInfoWhatsAppMessage,
  scanVendorForContactInfo,
} from '../utils/contactFilter';
import {
  DEFAULT_BUSINESS_NAME,
  buildOrganizationSameAs,
  normalizeSupportPhoneDigits,
  sanitizeVerificationMetaContent,
  validateGoogleBusinessProfileUrl,
  validateGoogleReviewUrl,
  validateHttpsUrl,
  validateSupportWhatsAppBusinessUrl,
} from '../utils/discoverySettings';
import { StateCoveragePicker } from './StateCoveragePicker';

function getSiteOrigin(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (
      host.includes('findmybites.com') ||
      host.endsWith('.run.app') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return 'https://www.findmybites.com';
    }
    return window.location.origin;
  }
  return 'https://www.findmybites.com';
}

/* ============================================================================
 * TAB 1: OVERVIEW & LIVE KPIs + LEADERBOARD
 * ========================================================================== */

interface AdminOverviewTabProps {
  adminUser?: User;
  allCloudVendors: Vendor[];
  allCatalogVendors: Vendor[];
  pendingTransfersCount: number;
  claimedTransfersCount: number;
  bookings: BookingEnquiry[];
  reviews: AdminReviewRecord[];
  eventRequests: EventRequest[];
  vendorMetrics: CloudVendorMetric[];
  onSwitchTab: (tab: 'approvals' | 'create' | 'transfers' | 'seo' | 'moderation' | 'campaigns') => void;
  onPreviewVendor: (vendor: Vendor) => void;
}

export function AdminOverviewTab({
  adminUser,
  allCloudVendors,
  allCatalogVendors,
  pendingTransfersCount,
  claimedTransfersCount,
  bookings,
  reviews,
  eventRequests,
  vendorMetrics,
  onSwitchTab,
  onPreviewVendor,
}: AdminOverviewTabProps) {
  const AUDIT_PAGE_SIZE = 20;
  const [auditEntries, setAuditEntries] = useState<AdminAuditLogEntry[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadAuditLog = async (targetPage = auditPage) => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetchAdminAuditLog(adminUser, {
        page: targetPage,
        pageSize: AUDIT_PAGE_SIZE,
      });
      setAuditEntries(res.entries);
      setAuditTotal(res.total);
      setAuditPage(res.page);
      setAuditHasMore(res.hasMore);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Could not load admin activity log.');
    } finally {
      setAuditLoading(false);
    }
  };

  const [campaignAnalytics, setCampaignAnalytics] = useState<CampaignAnalyticsSummary | null>(null);
  const [campaignLoading, setCampaignLoading] = useState(false);
  const [campaignError, setCampaignError] = useState<string | null>(null);

  const loadCampaignAnalytics = async () => {
    setCampaignLoading(true);
    setCampaignError(null);
    try {
      const data = await fetchCampaignAnalyticsInCloud(adminUser);
      setCampaignAnalytics(data);
    } catch (err) {
      setCampaignError(err instanceof Error ? err.message : 'Could not load campaign funnel analytics.');
    } finally {
      setCampaignLoading(false);
    }
  };

  useEffect(() => {
    void loadAuditLog(1);
    void loadCampaignAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser?.uid]);

  const activeCount = allCloudVendors.filter((v) => v.status !== 'paused' && v.status !== 'pending_review').length;
  const pendingReviewCount = allCloudVendors.filter((v) => v.status === 'pending_review').length;
  const verifiedCount = allCloudVendors.filter((v) => v.verified).length;
  const christmasCount = allCloudVendors.filter((v) => v.christmasSpecial).length;
  const openRequestsCount = eventRequests.filter((r) => r.status === 'open').length;

  const vendorLookup = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of allCatalogVendors) map.set(v.id, v);
    for (const v of allCloudVendors) map.set(v.id, v);
    return map;
  }, [allCatalogVendors, allCloudVendors]);

  const leaderboard = useMemo(() => {
    return [...vendorMetrics]
      .sort((a, b) => b.whatsappClicks * 5 + b.views - (a.whatsappClicks * 5 + a.views))
      .slice(0, 8)
      .map((m) => ({
        metric: m,
        vendor: vendorLookup.get(m.vendorId) ?? null,
      }));
  }, [vendorMetrics, vendorLookup]);

  const sitemapRouteCount =
    PRIORITY_SEO_CITY_SLUGS.length * SEO_CATEGORIES.length + activeCount;

  const kpis = [
    {
      label: 'Live Cloud Stores',
      value: activeCount,
      sub: `${verifiedCount} verified · ${christmasCount} Christmas`,
      icon: Store,
      tone: 'text-brand bg-brand-soft',
      action: () => onSwitchTab('approvals'),
    },
    {
      label: 'Pending Approvals',
      value: pendingReviewCount,
      sub: pendingReviewCount > 0 ? 'Needs review now' : 'Queue clear',
      icon: Clock,
      tone: pendingReviewCount > 0 ? 'text-rose-600 bg-rose-500/15' : 'text-emerald-600 bg-emerald-500/15',
      action: () => onSwitchTab('approvals'),
    },
    {
      label: 'Passcode Transfers',
      value: pendingTransfersCount,
      sub: `${claimedTransfersCount} claimed by bakers`,
      icon: KeyRound,
      tone: 'text-amber-700 bg-amber-500/15 dark:text-amber-300',
      action: () => onSwitchTab('transfers'),
    },
    {
      label: 'Bookings & Leads',
      value: bookings.length,
      sub: `${openRequestsCount} open event requests`,
      icon: Calendar,
      tone: 'text-sky-600 bg-sky-500/15',
      action: () => onSwitchTab('moderation'),
    },
    {
      label: 'Customer Reviews',
      value: reviews.length,
      sub: 'Live cloud feedback',
      icon: Star,
      tone: 'text-amber-600 bg-amber-500/15',
      action: () => onSwitchTab('moderation'),
    },
    {
      label: 'Sitemap Routes',
      value: sitemapRouteCount,
      sub: 'Generated city & store URLs (not Google index)',
      icon: Globe2,
      tone: 'text-emerald-600 bg-emerald-500/15',
      action: () => onSwitchTab('seo'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={k.action}
              className="flex cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-all hover:border-brand/50 hover:shadow-sm"
            >
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${k.tone}`}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {k.label}
                </p>
                <p className="mt-0.5 font-mono text-2xl font-black leading-none text-foreground">
                  {k.value}
                </p>
                <p className="mt-1 truncate text-[11px] text-muted-foreground">{k.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick Shortcuts */}
      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onSwitchTab('create')}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-brand-border bg-brand-soft/60 p-4 text-left hover:bg-brand-soft"
        >
          <div>
            <p className="text-xs font-extrabold text-brand">60-Second Concierge Builder</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Build a baker store + generate WhatsApp passcode
            </p>
          </div>
          <Sparkles className="size-5 shrink-0 text-brand" />
        </button>
        <button
          type="button"
          onClick={() => onSwitchTab('seo')}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-left hover:bg-emerald-500/15"
        >
          <div>
            <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
              Google SEO &amp; Live Sitemap
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Optimize titles, descriptions &amp; export sitemap.xml
            </p>
          </div>
          <Globe2 className="size-5 shrink-0 text-emerald-600" />
        </button>
        <button
          type="button"
          onClick={() => onSwitchTab('campaigns')}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-border bg-card p-4 text-left hover:border-brand/50"
        >
          <div>
            <p className="text-xs font-extrabold text-foreground">Site &amp; Campaign Controls</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Toggle approval queue, snowfall &amp; promo banner
            </p>
          </div>
          <Snowflake className="size-5 shrink-0 text-sky-500" />
        </button>
      </div>

      {/* Top Performing Stores Leaderboard */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
              <TrendingUp className="size-4 text-brand" />
              Top Performing Stores (Live Analytics)
            </h3>
            <p className="text-xs text-muted-foreground">
              Ranked by direct WhatsApp clicks &amp; storefront views from live cloud analytics.
            </p>
          </div>
          <BarChart3 className="size-4 text-muted-foreground" />
        </div>

        {leaderboard.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
            Storefront views and WhatsApp clicks will appear here in real time as shoppers browse.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {leaderboard.map(({ metric, vendor }, idx) => (
              <div
                key={metric.vendorId}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-muted font-mono text-[11px] font-extrabold text-foreground">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-foreground">
                      {vendor ? vendor.name : metric.vendorId}
                    </p>
                    {vendor && (
                      <p className="truncate text-[11px] text-muted-foreground">
                        {vendor.category} · {vendor.city}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Eye className="size-3" /> {metric.views}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                    <MessageCircle className="size-3" /> {metric.whatsappClicks} WA
                  </span>
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Share2 className="size-3" /> {metric.shares}
                  </span>
                  {vendor && (
                    <button
                      type="button"
                      onClick={() => onPreviewVendor(vendor)}
                      className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border px-2.5 py-1 font-sans text-[11px] font-bold hover:border-brand"
                    >
                      Open
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Campaign Funnel & UTM Attribution (Server Event Log) */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
              <Megaphone className="size-4 text-brand" />
              Campaign Funnel &amp; UTM Attribution
            </h3>
            <p className="text-xs text-muted-foreground">
              Tracks /for-bakers views, CTA clicks, onboarding starts, and published listings by UTM source/campaign.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadCampaignAnalytics()}
            disabled={campaignLoading}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${campaignLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {campaignError ? (
          <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {campaignError}
          </p>
        ) : !campaignAnalytics ? (
          <p className="mt-3 text-xs text-muted-foreground">Loading campaign funnel analytics…</p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {(
                [
                  ['landing_page_view', 'Page Views'],
                  ['cta_list_free_click', 'List Free Clicks'],
                  ['cta_whatsapp_help_click', 'WA Help Clicks'],
                  ['onboarding_started', 'Started Form'],
                  ['onboarding_step_completed', 'Steps Done'],
                  ['listing_submitted', 'Submitted'],
                  ['listing_published', 'Published'],
                ] as const
              ).map(([key, label]) => (
                <div
                  key={key}
                  className="rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-center"
                >
                  <p className="font-mono text-base font-extrabold text-foreground">
                    {campaignAnalytics.countsByEvent[key] ?? 0}
                  </p>
                  <p className="text-[10px] font-semibold text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Events by UTM Source
                </p>
                {Object.keys(campaignAnalytics.countsBySource).length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">No events logged yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs">
                    {Object.entries(campaignAnalytics.countsBySource)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 6)
                      .map(([src, cnt]) => (
                        <li key={src} className="flex items-center justify-between font-mono">
                          <span className="truncate text-foreground">{src}</span>
                          <span className="font-bold text-brand">{cnt}</span>
                        </li>
                      ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Events by UTM Campaign
                </p>
                {Object.keys(campaignAnalytics.countsByCampaign).length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    No tagged campaigns logged yet (share /bio or /fb links).
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs">
                    {Object.entries(campaignAnalytics.countsByCampaign)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 6)
                      .map(([camp, cnt]) => (
                        <li key={camp} className="flex items-center justify-between font-mono">
                          <span className="truncate text-foreground">{camp}</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {cnt}
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </div>

            {campaignAnalytics.recentEvents.length > 0 && (
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Recent Funnel Events ({campaignAnalytics.recentEvents.length} shown ·{' '}
                  {campaignAnalytics.totalEvents} total)
                </p>
                <div className="mt-2 max-h-48 divide-y divide-border overflow-y-auto text-xs">
                  {campaignAnalytics.recentEvents.slice(0, 15).map((evt) => {
                    const utmLabel = [evt.utm_source, evt.utm_medium, evt.utm_campaign]
                      .filter(Boolean)
                      .join(' / ');
                    return (
                      <div
                        key={evt.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
                            {evt.event_name}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {evt.path}
                          </span>
                          {utmLabel && (
                            <span className="rounded bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand">
                              {utmLabel}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {new Date(evt.created_at).toLocaleString('en-IN')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent Admin Activity Log (Server-Recorded) */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
              <History className="size-4 text-brand" />
              Recent Admin Activity Log
            </h3>
            <p className="text-xs text-muted-foreground">
              Server-recorded audit trail of approvals, plan changes, deletions, site controls &amp; manual payments
              {auditTotal > 0 ? ` (${auditTotal} total)` : ''}.
            </p>
          </div>
          <button
            type="button"
            disabled={auditLoading}
            onClick={() => void loadAuditLog(auditPage)}
            className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {auditError ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            <span>{auditError}</span>
            <button
              type="button"
              onClick={() => void loadAuditLog(auditPage)}
              className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
            >
              Retry
            </button>
          </div>
        ) : auditLoading && auditEntries.length === 0 ? (
          <div className="mt-4 flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading audit log...
          </div>
        ) : auditEntries.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
            No admin actions logged yet. Approvals, plan edits, deletions, and payment status updates will appear here automatically.
          </p>
        ) : (
          <>
            <div className="mt-3 max-h-80 divide-y divide-border overflow-y-auto pr-1">
              {auditEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-extrabold text-brand">
                        {formatAuditActionLabel(entry.action)}
                      </span>
                      <span className="font-bold text-foreground break-words">
                        {entry.targetLabel || entry.targetId}
                      </span>
                    </div>
                    {entry.details && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground break-words">
                        {entry.details}
                      </p>
                    )}
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      by {entry.actorEmail}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    {formatAuditTimestamp(entry.at)}
                  </span>
                </div>
              ))}
            </div>
            {(auditPage > 1 || auditHasMore) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                <span className="text-muted-foreground">
                  Page {auditPage} of {Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_SIZE))} ({auditTotal} entries)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={auditLoading || auditPage <= 1}
                    onClick={() => void loadAuditLog(auditPage - 1)}
                    className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-3 py-1 text-xs font-bold text-foreground hover:border-brand disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={auditLoading || !auditHasMore}
                    onClick={() => void loadAuditLog(auditPage + 1)}
                    className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-3 py-1 text-xs font-bold text-foreground hover:border-brand disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 2: APPROVALS & STORE REVIEW QUEUE
 * ========================================================================== */

interface AdminApprovalsTabProps {
  adminUser: User;
  allCloudVendors: Vendor[];
  transfers: AdminTransferRecord[];
  currency: CurrencyCode;
  onEditVendor: (vendor: Vendor) => void;
  onPreviewVendor: (vendor: Vendor) => void;
  onIssueTransfer: (vendor: Vendor, phone: string, passcode: string) => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminApprovalsTab({
  adminUser,
  allCloudVendors,
  currency,
  onEditVendor,
  onPreviewVendor,
  onIssueTransfer,
  onToast,
}: AdminApprovalsTabProps) {
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending_review' | 'active' | 'paused' | 'christmas'
  >(() => (allCloudVendors.some((v) => v.status === 'pending_review') ? 'pending_review' : 'all'));
  const [planFilter, setPlanFilter] = useState<'all' | 'free' | 'business' | 'pro'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pendingPlanChange, setPendingPlanChange] = useState<{
    vendorId: string;
    nextPlan: 'free' | 'business' | 'pro';
  } | null>(null);
  const [revealedPhoneIds, setRevealedPhoneIds] = useState<Record<string, boolean>>({});
  const [transferTarget, setTransferTarget] = useState<Vendor | null>(null);
  const [transferPhone, setTransferPhone] = useState('');
  const [transferPass, setTransferPass] = useState('');
  const [coverageVendorId, setCoverageVendorId] = useState<string | null>(null);
  const [draftAllStates, setDraftAllStates] = useState(false);
  const [draftServiceStates, setDraftServiceStates] = useState<string[]>([]);
  const [rejectVendorId, setRejectVendorId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Please add a clear menu photo & confirm your WhatsApp number so we can approve your store.');
  const [copiedContactVendorId, setCopiedContactVendorId] = useState<string | null>(null);
  const [showContactReport, setShowContactReport] = useState(true);
  const [issuedResetOtp, setIssuedResetOtp] = useState<{
    vendorId: string;
    vendorName: string;
    result?: AdminGeneratedResetOtpResult;
    error?: string;
  } | null>(null);
  const [issuingResetOtpId, setIssuingResetOtpId] = useState<string | null>(null);

  const handleIssueVendorResetOtp = async (vendor: Vendor) => {
    setIssuingResetOtpId(vendor.id);
    setIssuedResetOtp(null);
    try {
      const result = await adminGenerateVendorResetOtp(
        vendor.whatsappNumber,
        vendor.name,
        adminUser
      );
      setIssuedResetOtp({ vendorId: vendor.id, vendorName: vendor.name, result });
      onToast(
        result.autoSentViaCloudApi
          ? `6-digit Reset OTP sent automatically on WhatsApp to ${vendor.name}.`
          : `6-digit Reset OTP generated for ${vendor.name} — tap Send on WhatsApp.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate reset OTP.';
      setIssuedResetOtp({ vendorId: vendor.id, vendorName: vendor.name, error: msg });
      onToast(msg);
    } finally {
      setIssuingResetOtpId(null);
    }
  };

  const vendorsWithContactText = useMemo(
    () =>
      allCloudVendors
        .map((vendor) => ({
          vendor,
          violations: scanVendorForContactInfo(vendor),
        }))
        .filter((entry) => entry.violations.length > 0),
    [allCloudVendors]
  );

  const openCoverageEditor = (vendor: Vendor) => {
    if (coverageVendorId === vendor.id) {
      setCoverageVendorId(null);
      return;
    }
    setCoverageVendorId(vendor.id);
    setDraftAllStates(Boolean(vendor.allStatesCoverage));
    setDraftServiceStates(vendor.serviceStates ? [...vendor.serviceStates] : []);
  };

  const handleSaveCoverage = async (vendor: Vendor) => {
    const cleanStates = draftAllStates
      ? []
      : Array.from(new Set(draftServiceStates.filter((s) => s && s !== vendor.state)));
    await handleUpdate(
      vendor,
      {
        allStatesCoverage: draftAllStates,
        serviceStates: cleanStates,
      },
      draftAllStates
        ? `${vendor.name} is now live across ALL states in ${vendor.country}!`
        : cleanStates.length > 0
          ? `${vendor.name} now appears in ${cleanStates.length + 1} states!`
          : `${vendor.name} set to primary HQ state (${vendor.state}) only.`
    );
    setCoverageVendorId(null);
  };

  const pendingCount = allCloudVendors.filter((v) => v.status === 'pending_review').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCloudVendors.filter((v) => {
      if (statusFilter === 'pending_review' && v.status !== 'pending_review') return false;
      if (statusFilter === 'active' && v.status !== 'active') return false;
      if (statusFilter === 'paused' && v.status !== 'paused') return false;
      if (statusFilter === 'christmas' && !v.christmasSpecial) return false;
      const tier = v.planTier === 'pro' ? 'pro' : v.planTier === 'business' ? 'business' : 'free';
      if (planFilter === 'free' && tier !== 'free') return false;
      if (planFilter === 'business' && tier !== 'business') return false;
      if (planFilter === 'pro' && tier !== 'pro') return false;
      if (q) {
        const hay = `${v.name} ${v.city} ${v.area} ${getVendorAllCategories(v).join(' ')} ${v.whatsappNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCloudVendors, statusFilter, planFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, planFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedVendors = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const handleUpdate = async (
    vendor: Vendor,
    patch: Parameters<typeof updateVendorInCloud>[1],
    toastMsg: string
  ) => {
    setBusyId(vendor.id);
    try {
      await updateVendorInCloud(vendor.id, patch);
      onToast(toastMsg);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      let detail = 'Could not update store.';
      if (raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('admin')) {
        detail = 'Admin permission denied. Please sign in as Admin and retry.';
      } else if (raw) {
        detail = `Update failed: ${raw.slice(0, 120)}`;
      }
      onToast(detail);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vendor: Vendor) => {
    setBusyId(vendor.id);
    try {
      await deleteVendorInCloud(vendor.id);
      setConfirmDeleteId(null);
      onToast(`Deleted "${vendor.name}" permanently.`);
    } catch {
      onToast('Could not delete store.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    setBusyId(transferTarget.id);
    try {
      await onIssueTransfer(transferTarget, transferPhone, transferPass);
      setTransferTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Existing Stores with Phone Numbers / WhatsApp Links in Public Text (Read-Only Report) */}
      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h4 className="text-xs font-extrabold text-foreground">
                Phone Numbers or WhatsApp Links in Store Public Text ({vendorsWithContactText.length})
              </h4>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Read-only scan of existing store taglines, descriptions, promo banners, product descriptions,
                and custom links. Existing store data is never auto-edited — copy a WhatsApp message asking the
                vendor to remove it.
              </p>
            </div>
          </div>
          {vendorsWithContactText.length > 0 && (
            <button
              type="button"
              onClick={() => setShowContactReport((prev) => !prev)}
              className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand"
            >
              {showContactReport ? 'Hide list' : `Show ${vendorsWithContactText.length} store(s)`}
            </button>
          )}
        </div>

        {vendorsWithContactText.length === 0 ? (
          <p className="mt-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            No stores currently have phone numbers or WhatsApp links in their public text.
          </p>
        ) : showContactReport ? (
          <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {vendorsWithContactText.map(({ vendor, violations }) => {
              const isLeadOn = vendor.orderingConfig?.leadModeEnabled !== false;
              const wasCopied = copiedContactVendorId === vendor.id;
              return (
                <div
                  key={vendor.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-foreground">{vendor.name}</span>
                      <span className="text-[11px] text-muted-foreground">
                        · {vendor.city}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          isLeadOn
                            ? 'bg-brand/15 text-brand'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {isLeadOn ? 'Lead Mode ON' : 'Lead Mode OFF'}
                      </span>
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                      {violations.map((item, idx) => (
                        <li key={`${vendor.id}-${idx}`} className="truncate">
                          <strong className="text-foreground">{item.field}:</strong> {item.snippet}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const msg = buildRemoveContactInfoWhatsAppMessage(vendor.name, violations);
                        navigator.clipboard
                          ?.writeText(msg)
                          .then(() => {
                            setCopiedContactVendorId(vendor.id);
                            onToast(`Copied WhatsApp message for ${vendor.name}.`);
                            window.setTimeout(() => {
                              setCopiedContactVendorId((curr) =>
                                curr === vendor.id ? null : curr
                              );
                            }, 2500);
                          })
                          .catch(() => {
                            onToast('Could not access clipboard. Please copy manually.');
                          });
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#1ebe5d]"
                    >
                      {wasCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      {wasCopied ? 'Copied!' : 'Copy WhatsApp message to vendor'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditVendor(vendor)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-brand"
                    >
                      <Edit3 className="size-3" />
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Inline Transfer Banner */}
      {transferTarget && (
        <form
          onSubmit={(e) => void handleTransferSubmit(e)}
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-foreground">
              Transfer &quot;{transferTarget.name}&quot; to Vendor Phone
            </h4>
            <button
              type="button"
              onClick={() => setTransferTarget(null)}
              className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold">Phone (with country code)</label>
              <input
                type="tel"
                required
                value={transferPhone}
                onChange={(e) => setTransferPhone(e.target.value)}
                placeholder="919876543210"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold">Passcode</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={transferPass}
                  onChange={(e) => setTransferPass(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-black uppercase tracking-wider"
                />
                <button
                  type="button"
                  onClick={() => setTransferPass(generateTransferPasscode())}
                  className="cursor-pointer rounded-xl border border-border bg-background px-2.5 text-xs"
                >
                  <RefreshCw className="size-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busyId === transferTarget.id}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
              >
                <KeyRound className="size-3.5" />
                Generate Handover Kit
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Pills + Plan Filter + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {(
            [
              { id: 'pending_review', label: `Pending Review (${pendingCount})` },
              { id: 'all', label: `All (${allCloudVendors.length})` },
              { id: 'active', label: 'Active' },
              { id: 'paused', label: 'Paused' },
              { id: 'christmas', label: 'Christmas' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[44px] sm:min-h-[38px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                statusFilter === f.id
                  ? f.id === 'pending_review' && pendingCount > 0
                    ? 'bg-rose-600 text-white'
                    : 'bg-brand text-brand-foreground'
                  : 'border border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            aria-label="Filter by plan tier"
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value as 'all' | 'free' | 'business' | 'pro')}
            className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground focus:border-brand focus:outline-none"
          >
            <option value="all">All Plans</option>
            <option value="free">Free Plan</option>
            <option value="business">Business Plan</option>
            <option value="pro">Cafe &amp; Shop Plan</option>
          </select>

          <div className="relative sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search store, city, phone..."
              className="min-h-[44px] sm:min-h-[38px] w-full rounded-xl border border-border bg-card py-2 pl-8 pr-3 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Store Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <CheckCircle2 className="mx-auto size-8 text-emerald-500" />
          <h4 className="mt-2 text-sm font-extrabold text-foreground">
            {statusFilter === 'pending_review'
              ? 'No vendors waiting for approval!'
              : 'No stores match this filter.'}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {statusFilter === 'pending_review'
              ? 'When "Require Admin Approval" is ON in Site Controls, new self-registered stores land here for review.'
              : 'Try switching filters or clearing your search.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {paginatedVendors.map((v) => {
            const isBusy = busyId === v.id;
            const isPending = v.status === 'pending_review';
            const isPaused = v.status === 'paused';
            const isOwnedByAdmin = v.ownerId === adminUser.uid;
            const phoneVisible = Boolean(revealedPhoneIds[v.id]);
            const isPaid = isPaidPlanTier(v.planTier);
            const waUrl = `https://wa.me/${normalizePhoneDigits(v.whatsappNumber)}?text=${encodeURIComponent(
              `Hi ${v.name}! This is the FindMyBites team reviewing your storefront (${getSiteOrigin()}/v/${v.slug}).`
            )}`;

            const isWhatsAppFlow =
              v.whatsappFlowMeta?.source === 'whatsapp_flow' ||
              v.utmAttribution?.utm_source === 'whatsapp_flow';
            const photosMissing = !v.image || !v.image.trim();
            const fullMenuMissing = (v.products || []).length <= 1;
            const waUpdatesOptIn =
              v.orderingConfig?.whatsappNotificationsOptIn === true ||
              v.whatsappFlowMeta?.whatsappNotificationsOptIn === true;
            const waMarketingOptIn =
              v.orderingConfig?.marketingOptIn === true ||
              v.whatsappFlowMeta?.marketingOptIn === true;
            const hasDuplicatePhoneFlag = Boolean(v.whatsappFlowMeta?.duplicatePhoneFlaggedAtIso);

            return (
              <div
                key={v.id}
                className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
                  isPending
                    ? 'border-rose-500/40 bg-rose-500/5'
                    : isPaused
                      ? 'border-border bg-muted/40 opacity-85'
                      : 'border-border bg-card'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  {v.image && v.image.trim() ? (
                    <img
                      src={v.image}
                      alt={v.name}
                      className="h-20 w-24 shrink-0 rounded-xl object-cover ring-1 ring-border"
                      width={96}
                      height={80}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div className="flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 px-2 text-center text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      <span>No cover photo</span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="break-words text-sm font-extrabold text-foreground">{v.name}</h4>
                      {v.isDemo && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-300">
                          DEMO
                        </span>
                      )}
                      {v.verified && <BadgeCheck className="size-4 text-sky-500" />}
                      {isPending && (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                          Pending Approval
                        </span>
                      )}
                      {isPaused && (
                        <span className="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          Paused / Hidden
                        </span>
                      )}
                      {!isPending && !isPaused && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          Live
                        </span>
                      )}
                      {isWhatsAppFlow && (
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:text-emerald-300">
                          Source: WhatsApp Flow
                        </span>
                      )}
                      {hasDuplicatePhoneFlag && (
                        <span
                          title={
                            v.whatsappFlowMeta?.duplicatePhoneFlaggedAtIso
                              ? `Duplicate WhatsApp Flow submission blocked on ${new Date(v.whatsappFlowMeta.duplicatePhoneFlaggedAtIso).toLocaleString('en-IN')}`
                              : 'Duplicate WhatsApp number flagged'
                          }
                          className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-800 dark:text-rose-300"
                        >
                          Duplicate Phone Attempt ({v.whatsappFlowMeta?.duplicatePhoneAttempts || 1})
                        </span>
                      )}
                      {photosMissing && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Photos missing
                        </span>
                      )}
                      {fullMenuMissing && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Full menu missing ({v.products.length} item{v.products.length === 1 ? '' : 's'})
                        </span>
                      )}
                      {(isWhatsAppFlow || waUpdatesOptIn || waMarketingOptIn) && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          WA Updates: {waUpdatesOptIn ? 'Yes' : 'No'} · WA Marketing:{' '}
                          {waMarketingOptIn ? 'Yes' : 'No'}
                        </span>
                      )}
                      {v.claimStatus === 'pending' && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-amber-300">
                          Created by FindMyBites · Not yet claimed
                        </span>
                      )}
                      {v.christmasSpecial && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Snowflake className="size-2.5" /> Xmas
                        </span>
                      )}
                      {v.customBuilderEnabled && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                          <Package className="size-2.5" />
                          {getCustomBuilderModeConfig(
                            v.customBuilderMode ?? suggestBuilderModeForCategory(v.category)
                          ).label}
                        </span>
                      )}
                      {(() => {
                        const covLabel = getVendorCoverageLabel(v);
                        return covLabel ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            <Globe2 className="size-2.5" />
                            {covLabel}
                          </span>
                        ) : null;
                      })()}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isPaid
                            ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {v.planTier === 'pro'
                          ? 'cafe & shop'
                          : v.planTier === 'business'
                            ? 'business'
                            : 'free'}
                      </span>
                      {v.leadTermsAcceptedAt ? (
                        <span
                          title={`Accepted on ${new Date(v.leadTermsAcceptedAt).toLocaleString('en-IN')}`}
                          className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          Lead Terms: Accepted ({v.leadTermsVersion || '2026-12-05'})
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Lead Terms: Pending
                        </span>
                      )}
                      {formatUtmBadgeLabel(v.utmAttribution) && (
                        <span
                          title={
                            v.utmAttribution?.utm_content
                              ? `Campaign content: ${v.utmAttribution.utm_content}`
                              : 'Captured signup campaign UTM source'
                          }
                          className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-800 dark:text-sky-300"
                        >
                          UTM: {formatUtmBadgeLabel(v.utmAttribution)}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" /> {v.area}, {v.city}, {v.country}
                      </span>
                      <span>{getVendorAllCategories(v).join(' · ')}</span>
                      <span>
                        {v.products.length} products · From {formatMoney(v.startingPriceUsd, currency)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <span>{phoneVisible ? `+${v.whatsappNumber}` : maskPhone(v.whatsappNumber)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedPhoneIds((prev) => ({
                              ...prev,
                              [v.id]: !prev[v.id],
                            }))
                          }
                          className="cursor-pointer rounded border border-border bg-background px-1.5 py-0.5 font-sans text-[10px] font-bold text-foreground hover:border-brand"
                        >
                          {phoneVisible ? 'Hide' : 'Show'}
                        </button>
                      </span>
                    </p>
                    <p className="mt-1 line-clamp-1 text-xs text-foreground/80">{v.tagline}</p>

                    {/* Confirmed Plan Tier Switch Banner */}
                    {pendingPlanChange?.vendorId === v.id && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                        <span className="font-semibold text-amber-900 dark:text-amber-200">
                          {pendingPlanChange.nextPlan === 'pro'
                            ? `Grant Cafe & Shop Plan (includes Digital Stamp Cards) to "${v.name}" without Razorpay billing?`
                            : pendingPlanChange.nextPlan === 'business'
                              ? `Grant Business Plan to "${v.name}" without Razorpay billing?`
                              : `Downgrade "${v.name}" to Free Plan? This also turns off Custom Builder.`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              const targetPlan = pendingPlanChange.nextPlan;
                              await handleUpdate(
                                v,
                                {
                                  planTier: targetPlan,
                                  monthlyAutoPay: false,
                                  ...(targetPlan === 'free'
                                    ? { customBuilderEnabled: false }
                                    : {}),
                                },
                                targetPlan === 'pro'
                                  ? `Granted Cafe & Shop Plan to ${v.name}.`
                                  : targetPlan === 'business'
                                    ? `Granted Business Plan to ${v.name}.`
                                    : `Downgraded ${v.name} to Free Plan.`
                              );
                              setPendingPlanChange(null);
                            }}
                            className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            Confirm{' '}
                            {pendingPlanChange.nextPlan === 'pro'
                              ? 'Grant Cafe & Shop'
                              : pendingPlanChange.nextPlan === 'business'
                                ? 'Grant Business'
                                : 'Downgrade Free'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingPlanChange(null)}
                            className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {isPending && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdate(
                                v,
                                { status: 'active' },
                                `${v.name} approved & published live!`
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Check className="size-3.5" />
                            Approve &amp; Go Live
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdate(
                                v,
                                { status: 'active', verified: true },
                                `${v.name} approved with Verified Badge!`
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-700 disabled:opacity-50"
                          >
                            <BadgeCheck className="size-3.5" />
                            Approve + Verify
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setRejectVendorId((curr) => (curr === v.id ? null : v.id))
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                          >
                            <X className="size-3.5" />
                            Request Changes
                          </button>
                        </>
                      )}

                      {!isPending && normalizePhoneDigits(v.whatsappNumber) && (
                        <a
                          href={`https://wa.me/${normalizePhoneDigits(v.whatsappNumber)}?text=${encodeURIComponent(
                            `Hi ${v.name}! Great news — your store on FindMyBites is now LIVE! Share your page link with customers: ${getSiteOrigin()}/v/${v.slug}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-[#25D366]/20 dark:text-emerald-300"
                          title="Send Live Storefront link to vendor on WhatsApp"
                        >
                          <MessageCircle className="size-3" />
                          WhatsApp Live Link
                        </a>
                      )}

                      {isPending && rejectVendorId === v.id && (
                        <div className="mt-2 w-full rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs">
                          <label className="mb-1 block text-[11px] font-bold text-rose-800 dark:text-rose-200">
                            Reason to share with {v.name} (pauses store until updated):
                          </label>
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            className="min-h-[44px] sm:min-h-[36px] w-full rounded-lg border border-rose-500/30 bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-rose-500 focus:outline-none"
                          />
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                await handleUpdate(
                                  v,
                                  { status: 'paused' },
                                  `${v.name} paused — use WhatsApp button to send feedback.`
                                );
                                setRejectVendorId(null);
                              }}
                              className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              Pause Store
                            </button>
                            {normalizePhoneDigits(v.whatsappNumber) && (
                              <a
                                href={`https://wa.me/${normalizePhoneDigits(v.whatsappNumber)}?text=${encodeURIComponent(
                                  `Hi ${v.name}, thanks for signing up on FindMyBites! Before we make your store live: ${rejectReason.trim()}`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1 text-[11px] font-extrabold text-white hover:bg-[#1ebe5d]"
                              >
                                <MessageCircle className="size-3.5" />
                                Notify on WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setRejectVendorId(null)}
                              className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {!isPending && (
                        <button
                          type="button"
                          disabled={isBusy || (v.claimStatus === 'pending' && !v.verified)}
                          title={
                            v.claimStatus === 'pending' && !v.verified
                              ? 'Verified badge stays off until the owner claims this store'
                              : undefined
                          }
                          onClick={() =>
                            void handleUpdate(
                              v,
                              { verified: !v.verified },
                              v.verified ? `Removed Verified badge from ${v.name}.` : `${v.name} is now Verified!`
                            )
                          }
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-50 ${
                            v.verified
                              ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                              : 'border-border bg-background text-muted-foreground hover:border-sky-500'
                          }`}
                        >
                          <BadgeCheck className="size-3" />
                          {v.verified
                            ? 'Verified'
                            : v.claimStatus === 'pending'
                              ? 'Verify (After Claim)'
                              : 'Verify'}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleUpdate(
                            v,
                            { status: isPaused ? 'active' : 'paused' },
                            isPaused ? `${v.name} is live again!` : `${v.name} paused from directory.`
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-brand"
                      >
                        {isPaused ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                        {isPaused ? 'Restore Live' : 'Pause'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleUpdate(
                            v,
                            {
                              christmasSpecial: !v.christmasSpecial,
                              ...(v.christmasSpecial
                                ? { christmasOffer: '' }
                                : !v.christmasOffer
                                  ? { christmasOffer: 'Christmas Plum Cakes & NYE Specials · Pre-orders Open' }
                                  : {}),
                            },
                            !v.christmasSpecial
                              ? `${v.name} added to Christmas Spotlight!`
                              : `${v.name} removed from Christmas Spotlight.`
                          )
                        }
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                          v.christmasSpecial
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-border bg-background text-muted-foreground hover:border-emerald-600'
                        }`}
                      >
                        <Snowflake className="size-3" />
                        {v.christmasSpecial ? 'In Xmas' : 'Xmas'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const nextEnabled = v.orderingConfig?.stampCardsEnabled !== true;
                          void handleUpdate(
                            v,
                            {
                              orderingConfig: {
                                ...(v.orderingConfig ?? { enabled: true }),
                                stampCardsEnabled: nextEnabled,
                              },
                            },
                            nextEnabled
                              ? `Stamp Cards pilot enabled for ${v.name}.`
                              : `Stamp Cards pilot disabled for ${v.name}.`
                          );
                        }}
                        className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                          v.orderingConfig?.stampCardsEnabled
                            ? 'border-brand bg-brand text-white'
                            : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-foreground'
                        }`}
                      >
                        <Sparkles className="size-3" />
                        {v.orderingConfig?.stampCardsEnabled
                          ? 'Stamp Cards pilot: ON'
                          : 'Stamp Cards pilot'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || !isPaidPlanTier(v.planTier)}
                        title={
                          isPaidPlanTier(v.planTier)
                            ? 'Toggle Custom Menu Builder'
                            : 'Business Plan only — upgrade store to Business to enable Custom Menu Builder'
                        }
                        onClick={() => {
                          if (!isPaidPlanTier(v.planTier)) return;
                          const nextEnabled = !v.customBuilderEnabled;
                          const nextMode =
                            v.customBuilderMode ?? suggestBuilderModeForCategory(v.category);
                          const modeCfg = getCustomBuilderModeConfig(nextMode);
                          void handleUpdate(
                            v,
                            {
                              customBuilderEnabled: nextEnabled,
                              customBuilderMode: nextMode,
                              customBuilderMinQty: v.customBuilderMinQty ?? modeCfg.defaultMinQty,
                            },
                            nextEnabled
                              ? `Enabled ${modeCfg.label} on ${v.name}!`
                              : `Disabled Custom Builder on ${v.name}.`
                          );
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          isPaidPlanTier(v.planTier) && v.customBuilderEnabled
                            ? 'border-brand bg-brand text-brand-foreground shadow-xs hover:bg-brand-hover'
                            : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-brand'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <Package className="size-3" />
                        )}
                        {!isPaidPlanTier(v.planTier)
                          ? 'Builder · Paid Only'
                          : v.customBuilderEnabled
                            ? 'Builder ON'
                            : 'Custom Builder'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onPreviewVendor(v)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:border-brand"
                      >
                        <ExternalLink className="size-3" />
                        Preview
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openCoverageEditor(v)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                          coverageVendorId === v.id || v.allStatesCoverage || (v.serviceStates && v.serviceStates.length > 0)
                            ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                            : 'border-border bg-background text-foreground hover:border-indigo-500'
                        }`}
                      >
                        <Globe2 className="size-3" />
                        States / Pan-India
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditVendor(v)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:border-brand"
                      >
                        <Edit3 className="size-3" />
                        Edit
                      </button>

                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-3" />
                        WhatsApp
                      </a>

                      <button
                        type="button"
                        disabled={issuingResetOtpId === v.id}
                        onClick={() => void handleIssueVendorResetOtp(v)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-200"
                        title="Generate & send a 6-digit WhatsApp password reset OTP for this vendor"
                      >
                        {issuingResetOtpId === v.id ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <KeyRound className="size-3" />
                        )}
                        Reset OTP
                      </button>

                      {isOwnedByAdmin && v.claimStatus !== 'claimed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setTransferTarget(v);
                            setTransferPhone(v.whatsappNumber);
                            setTransferPass(generateTransferPasscode());
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-amber-600"
                        >
                          <KeyRound className="size-3" />
                          Transfer
                        </button>
                      )}

                      {v.planTier !== 'business' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingPlanChange({
                              vendorId: v.id,
                              nextPlan: 'business',
                            })
                          }
                          className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-amber-500"
                        >
                          <CreditCard className="size-3" />
                          Grant Business
                        </button>
                      )}
                      {v.planTier !== 'pro' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingPlanChange({
                              vendorId: v.id,
                              nextPlan: 'pro',
                            })
                          }
                          className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-brand/50 bg-brand-soft/40 px-2.5 py-1.5 text-[11px] font-bold text-brand hover:bg-brand-soft"
                        >
                          <CreditCard className="size-3" />
                          Grant Cafe &amp; Shop
                        </button>
                      )}
                      {isPaid && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingPlanChange({
                              vendorId: v.id,
                              nextPlan: 'free',
                            })
                          }
                          className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                        >
                          <CreditCard className="size-3" />
                          Downgrade Free
                        </button>
                      )}

                      {confirmDeleteId === v.id ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500 bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          Confirm?
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(v)}
                            className="min-h-[44px] sm:min-h-[30px] cursor-pointer rounded bg-rose-600 px-2 py-0.5 text-white hover:bg-rose-700"
                          >
                            Yes, Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[44px] sm:min-h-[30px] cursor-pointer px-1.5 text-muted-foreground hover:text-foreground"
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(v.id)}
                          aria-label={`Delete ${v.name}`}
                          className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-500/15"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Inline Password Reset OTP Box (directly inside this vendor card) */}
                    {issuedResetOtp && issuedResetOtp.vendorId === v.id && (
                      <div
                        className={`mt-3 rounded-xl border p-3 ${
                          issuedResetOtp.error
                            ? 'border-rose-500/40 bg-rose-500/10'
                            : 'border-emerald-500/40 bg-emerald-500/10'
                        }`}
                      >
                        {issuedResetOtp.error ? (
                          <div className="flex items-start justify-between gap-2 text-xs">
                            <p className="font-semibold text-rose-700 dark:text-rose-300">
                              Could not generate Reset OTP: {issuedResetOtp.error}
                            </p>
                            <button
                              type="button"
                              onClick={() => setIssuedResetOtp(null)}
                              aria-label="Dismiss error"
                              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ) : issuedResetOtp.result ? (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                                  6-Digit Reset OTP Ready ({issuedResetOtp.result.maskedPhone})
                                </p>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {issuedResetOtp.result.autoSentViaCloudApi
                                    ? 'Sent automatically via WhatsApp Cloud API. Valid for 15 minutes.'
                                    : 'Valid for 15 minutes. Tap Send OTP on WhatsApp below to send it to the vendor.'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setIssuedResetOtp(null)}
                                aria-label="Close OTP box"
                                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                              >
                                <X className="size-3.5" />
                              </button>
                            </div>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <span className="rounded-lg border border-emerald-500/40 bg-background px-3.5 py-1.5 font-mono text-base font-black tracking-[0.28em] text-foreground">
                                {issuedResetOtp.result.otp}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const otpCode = issuedResetOtp.result?.otp || '';
                                  navigator.clipboard
                                    ?.writeText(otpCode)
                                    .then(() => onToast('6-digit OTP copied!'))
                                    .catch(() => onToast('Could not copy OTP.'));
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-brand"
                              >
                                <Copy className="size-3.5" />
                                Copy OTP
                              </button>
                              <a
                                href={`https://wa.me/${issuedResetOtp.result.phone12}?text=${encodeURIComponent(
                                  issuedResetOtp.result.whatsappMessage
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs hover:bg-[#1ebe5d]"
                              >
                                <MessageCircle className="size-3.5" />
                                Send OTP on WhatsApp
                              </a>
                            </div>
                          </>
                        ) : null}
                      </div>
                    )}

                    {/* Inline Multi-State / Pan-India Coverage Editor */}
                    {coverageVendorId === v.id && (
                      <div className="mt-3 space-y-2.5">
                        <StateCoveragePicker
                          country={v.country}
                          primaryState={v.state}
                          allStatesCoverage={draftAllStates}
                          serviceStates={draftServiceStates}
                          onChangeAllStates={setDraftAllStates}
                          onChangeServiceStates={setDraftServiceStates}
                          compact
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setCoverageVendorId(null)}
                            className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveCoverage(v)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Save className="size-3.5" />
                            )}
                            Save State Visibility
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} stores
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
                >
                  <ChevronLeft className="size-3.5" />
                  Prev
                </button>
                <span className="px-2 font-mono font-bold">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * TAB 5: SEO & GOOGLE RANKING MANAGER
 * ========================================================================== */

interface AdminSeoManagerTabProps {
  adminUser: User;
  siteSettings: SiteSettings;
  allCloudVendors: Vendor[];
  allCatalogVendors: Vendor[];
  onNavigateSeoPath: (path: string) => void;
  onToast: (msg: string) => void;
}

export function AdminSeoManagerTab({
  adminUser,
  siteSettings,
  allCloudVendors,
  allCatalogVendors,
  onNavigateSeoPath,
  onToast,
}: AdminSeoManagerTabProps) {
  const [siteTitle, setSiteTitle] = useState(siteSettings.siteTitle);
  const [siteDescription, setSiteDescription] = useState(siteSettings.siteDescription);
  const [siteKeywords, setSiteKeywords] = useState(siteSettings.siteKeywords);
  const [savingGlobal, setSavingGlobal] = useState(false);

  const [selectedVendorId, setSelectedVendorId] = useState<string>(allCloudVendors[0]?.id || '');
  const [seoStoreSearch, setSeoStoreSearch] = useState('');
  const [seoStorePage, setSeoStorePage] = useState(1);
  const SEO_PAGE_SIZE = 15;
  const filteredSeoVendors = useMemo(() => {
    const q = seoStoreSearch.trim().toLowerCase();
    if (!q) return allCloudVendors;
    return allCloudVendors.filter((v) =>
      `${v.name} ${v.slug} ${v.city} ${v.category}`.toLowerCase().includes(q)
    );
  }, [allCloudVendors, seoStoreSearch]);

  const seoTotalPages = Math.max(1, Math.ceil(filteredSeoVendors.length / SEO_PAGE_SIZE));
  const safeSeoPage = Math.min(seoStorePage, seoTotalPages);
  const paginatedSeoVendors = useMemo(
    () => filteredSeoVendors.slice((safeSeoPage - 1) * SEO_PAGE_SIZE, safeSeoPage * SEO_PAGE_SIZE),
    [filteredSeoVendors, safeSeoPage]
  );

  const selectedVendor = useMemo(
    () => allCloudVendors.find((v) => v.id === selectedVendorId) ?? allCloudVendors[0] ?? null,
    [allCloudVendors, selectedVendorId]
  );

  const [vSlug, setVSlug] = useState('');
  const [vSeoTitle, setVSeoTitle] = useState('');
  const [vSeoDesc, setVSeoDesc] = useState('');
  const [vSeoKeywords, setVSeoKeywords] = useState('');
  const [savingVendorSeo, setSavingVendorSeo] = useState(false);

  useEffect(() => {
    setSeoStorePage(1);
  }, [seoStoreSearch]);

  useEffect(() => {
    setSiteTitle(siteSettings.siteTitle);
    setSiteDescription(siteSettings.siteDescription);
    setSiteKeywords(siteSettings.siteKeywords);
  }, [siteSettings]);

  useEffect(() => {
    if (!selectedVendor) return;
    setVSlug(selectedVendor.slug);
    setVSeoTitle(selectedVendor.seoTitle || '');
    setVSeoDesc(selectedVendor.seoDescription || '');
    setVSeoKeywords(selectedVendor.seoKeywords || '');
  }, [selectedVendor]);

  const origin = getSiteOrigin();
  const liveSitemapUrl = `${origin}/sitemap.xml`;
  const liveMerchantFeedUrl = `${origin}/google-products.xml`;

  const handleSaveGlobalSeo = async (e: FormEvent) => {
    e.preventDefault();
    setSavingGlobal(true);
    try {
      await saveSiteSettingsInCloud(
        {
          ...siteSettings,
          siteTitle,
          siteDescription,
          siteKeywords,
        },
        adminUser.uid
      );
      onToast('Homepage Google SEO metadata saved live to Cloud!');
    } catch {
      onToast('Could not save global SEO settings.');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleAutoGenerateVendorSeo = () => {
    if (!selectedVendor) return;
    const generated = generateAutoStoreSeo(selectedVendor);
    setVSeoTitle(generated.seoTitle);
    setVSeoDesc(generated.seoDescription);
    setVSeoKeywords(generated.seoKeywords);
    onToast(`Auto-generated local Google SEO for ${selectedVendor.name}! Click Save to apply.`);
  };

  const handleSaveVendorSeo = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) return;
    setSavingVendorSeo(true);
    try {
      await updateVendorInCloud(selectedVendor.id, {
        slug: vSlug,
        seoTitle: vSeoTitle,
        seoDescription: vSeoDesc,
        seoKeywords: vSeoKeywords,
      });
      onToast(`Saved Google SEO tags for ${selectedVendor.name}!`);
    } catch {
      onToast('Could not save store SEO metadata.');
    } finally {
      setSavingVendorSeo(false);
    }
  };

  const handleDownloadSitemap = () => {
    const xml = generateLiveSitemapXml(allCatalogVendors, 'https://www.findmybites.com');
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sitemap.xml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('Downloaded live sitemap.xml ready for Google Search Console!');
  };

  const computeSeoScore = (v: Vendor): number => {
    let score = 20;
    if (v.seoTitle && v.seoTitle.length >= 25) score += 20;
    if (v.seoDescription && v.seoDescription.length >= 70) score += 20;
    if (v.seoKeywords && v.seoKeywords.length >= 15) score += 10;
    if (v.products.length >= 3) score += 15;
    if (v.image && !v.image.startsWith('/src/assets/')) score += 15;
    return Math.min(100, score);
  };

  const previewSamplePaths = [
    { label: 'Bakers in Hyderabad', path: '/hyderabad/bakers-and-cakes' },
    { label: 'Catering in Hyderabad', path: '/hyderabad/catering-services' },
    { label: 'Christmas Cakes in Hyderabad', path: '/hyderabad/christmas-cakes' },
    { label: 'Wedding Decor in Hyderabad', path: '/hyderabad/wedding-and-party-decor' },
    { label: 'Bakers in Bengaluru', path: '/bengaluru/bakers-and-cakes' },
    { label: 'Bakers in Mumbai', path: '/mumbai/bakers-and-cakes' },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Live Sitemap & Programmatic Justdial-Style SEO Status */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <Globe2 className="size-4" />
              Live Dynamic Sitemap &amp; Bot Pre-Rendering Active
            </p>
            <h3 className="mt-1 text-base font-extrabold text-foreground">
              {PRIORITY_SEO_CITY_SLUGS.length} Cities × {SEO_CATEGORIES.length} Categories + Every Active Storefront
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Submit <code className="rounded bg-background px-1.5 py-0.5 font-mono text-foreground">{liveSitemapUrl}</code> inside Google Search Console → Sitemaps. New approved stores auto-appear in your sitemap &amp; get LocalBusiness/Bakery Schema for Googlebot.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(liveSitemapUrl).catch(() => undefined);
                onToast('Sitemap URL copied for Google Search Console!');
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-600/40 bg-background px-3 py-2 text-xs font-bold text-foreground hover:border-emerald-600"
            >
              <Copy className="size-3.5" />
              Copy Sitemap URL
            </button>
            <button
              type="button"
              onClick={handleDownloadSitemap}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
            >
              <Download className="size-3.5" />
              Download sitemap.xml
            </button>
          </div>
        </div>

        {/* Sample Programmatic City × Category Pages */}
        <div className="mt-4 border-t border-emerald-500/20 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-300/90">
            Test Live Programmatic City × Category Landing Pages ({SEO_CITIES.length} cities supported):
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {previewSamplePaths.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigateSeoPath(item.path)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-600/30 bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:border-emerald-600 hover:text-emerald-700"
              >
                <ExternalLink className="size-3" />
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 1B. Live Google Merchant Center & Business Profile Product Feed */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300">
              <Globe2 className="size-4" />
              Google Merchant Center &amp; Business Profile Product Feed (Free)
            </p>
            <h3 className="mt-1 text-base font-extrabold text-foreground">
              Auto-Sync Live Shop Products to Google Shopping &amp; GMB
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Paste{' '}
              <code className="break-all rounded bg-background px-1.5 py-0.5 font-mono text-foreground">
                {liveMerchantFeedUrl}
              </code>{' '}
              into <strong>Google Merchant Center → Products → Data sources → Add product source → Add products from a file (URL)</strong>, then link your <strong>Google Business Profile</strong> under <strong>Settings → Business info / Apps</strong>. Any new or updated Shop product with a real photo and confirmed INR price syncs automatically.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(liveMerchantFeedUrl).catch(() => undefined);
                onToast('Google Merchant feed URL copied!');
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-600/40 bg-background px-3 py-2 text-xs font-bold text-foreground hover:border-amber-600"
            >
              <Copy className="size-3.5" />
              Copy Feed URL
            </button>
            <a
              href="/google-products.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amber-700"
            >
              <ExternalLink className="size-3.5" />
              Open Feed XML
            </a>
          </div>
        </div>
      </div>

      {/* 2. Homepage Global SEO Editor + Live Google Preview */}
      <form
        onSubmit={(e) => void handleSaveGlobalSeo(e)}
        className="rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-foreground">
              Homepage Google Meta Title &amp; Description
            </h3>
            <p className="text-xs text-muted-foreground">
              Updates your live homepage title, meta description &amp; keywords in live cloud settings.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingGlobal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
          >
            {savingGlobal ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save Global SEO
          </button>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="mb-1 flex justify-between text-xs font-bold">
                <span>Meta Title</span>
                <span className="font-mono text-[10px] text-muted-foreground">{siteTitle.length}/110</span>
              </label>
              <input
                type="text"
                maxLength={110}
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 flex justify-between text-xs font-bold">
                <span>Meta Description</span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {siteDescription.length}/240
                </span>
              </label>
              <textarea
                rows={3}
                maxLength={240}
                value={siteDescription}
                onChange={(e) => setSiteDescription(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Target Keywords</label>
              <input
                type="text"
                maxLength={280}
                value={siteKeywords}
                onChange={(e) => setSiteKeywords(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          {/* Live Google SERP Preview */}
          <div className="rounded-2xl border border-border bg-background p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Google Search Snippet Preview
            </p>
            <div className="mt-3 space-y-1">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                https://www.findmybites.com
              </p>
              <p className="line-clamp-2 text-base font-semibold leading-snug text-blue-700 dark:text-blue-400">
                {siteTitle || 'FindMyBites × PimpMyParty'}
              </p>
              <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                {siteDescription}
              </p>
            </div>
          </div>
        </div>
      </form>

      {/* 3. Per-Store SEO Health Audit & Editor */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-foreground">
              Per-Store SEO Audit &amp; Custom Google Snippet Editor
            </h3>
            <p className="text-xs text-muted-foreground">
              Optimize any cloud store&apos;s URL slug, meta title &amp; local city keywords so it ranks on Google.
            </p>
          </div>
        </div>

        {allCloudVendors.length === 0 ? (
          <p className="mt-4 text-xs text-muted-foreground">
            Create or approve a cloud store first to customize its SEO tags.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            {/* Store Audit List */}
            <div className="space-y-2 lg:col-span-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={seoStoreSearch}
                  onChange={(e) => setSeoStoreSearch(e.target.value)}
                  placeholder="Search store name, slug, city..."
                  className="min-h-[44px] sm:min-h-[38px] w-full rounded-xl border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {paginatedSeoVendors.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No stores match &quot;{seoStoreSearch}&quot;.
                  </p>
                ) : (
                  paginatedSeoVendors.map((v) => {
                    const score = computeSeoScore(v);
                    const active = selectedVendor?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVendorId(v.id)}
                        className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left text-xs transition-colors ${
                          active
                            ? 'border-brand bg-brand-soft/60'
                            : 'border-border bg-background hover:border-brand/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-foreground">{v.name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            /v/{v.slug} · {v.city}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                            score >= 80
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : score >= 50
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {score}/100
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
              {seoTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <button
                    type="button"
                    disabled={safeSeoPage <= 1}
                    onClick={() => setSeoStorePage((p) => Math.max(1, p - 1))}
                    className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border px-2.5 font-bold disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="font-mono text-muted-foreground">
                    {safeSeoPage} / {seoTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeSeoPage >= seoTotalPages}
                    onClick={() => setSeoStorePage((p) => Math.min(seoTotalPages, p + 1))}
                    className="min-h-[44px] sm:min-h-[34px] cursor-pointer rounded-lg border border-border px-2.5 font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>

            {/* Selected Store SEO Form */}
            {selectedVendor && (
              <form
                onSubmit={(e) => void handleSaveVendorSeo(e)}
                className="space-y-3 rounded-2xl border border-border bg-background p-4 lg:col-span-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-foreground">
                    Editing: {selectedVendor.name}
                  </p>
                  <button
                    type="button"
                    onClick={handleAutoGenerateVendorSeo}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand hover:opacity-90"
                  >
                    <Sparkles className="size-3" />
                    Auto-Generate Local SEO
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold">Storefront URL Slug (/v/...)</label>
                  <input
                    type="text"
                    value={vSlug}
                    onChange={(e) =>
                      setVSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))
                    }
                    className="w-full rounded-xl border border-border bg-card px-3 py-1.5 font-mono text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-[11px] font-bold">
                    <span>Custom Google Title</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {vSeoTitle.length}/100
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={vSeoTitle}
                    onChange={(e) => setVSeoTitle(e.target.value)}
                    placeholder={`${selectedVendor.name} – ${selectedVendor.category} in ${selectedVendor.city}`}
                    className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-[11px] font-bold">
                    <span>Custom Meta Description</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {vSeoDesc.length}/220
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    maxLength={220}
                    value={vSeoDesc}
                    onChange={(e) => setVSeoDesc(e.target.value)}
                    placeholder="Order custom cakes, plum cakes & party packages directly on WhatsApp..."
                    className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Local Keywords</label>
                  <input
                    type="text"
                    maxLength={240}
                    value={vSeoKeywords}
                    onChange={(e) => setVSeoKeywords(e.target.value)}
                    placeholder={`bakers in ${selectedVendor.city}, custom cakes ${selectedVendor.area}`}
                    className="w-full rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground"
                  />
                </div>

                {/* Mini Store Google Preview */}
                <div className="rounded-xl border border-border bg-card p-3">
                  <p className="truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                    https://www.findmybites.com/v/{vSlug || selectedVendor.slug}
                  </p>
                  <p className="truncate text-sm font-semibold text-blue-700 dark:text-blue-400">
                    {vSeoTitle || `${selectedVendor.name} – ${selectedVendor.category} in ${selectedVendor.city}`}
                  </p>
                  <p className="line-clamp-2 text-[11px] text-muted-foreground">
                    {vSeoDesc || selectedVendor.tagline}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={savingVendorSeo}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  {savingVendorSeo ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Save className="size-3.5" />
                  )}
                  Save Store SEO
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 6: REVIEWS, BOOKINGS & EVENT LEADS MODERATION
 * ========================================================================== */

interface AdminModerationTabProps {
  reviews: AdminReviewRecord[];
  bookings: BookingEnquiry[];
  eventRequests: EventRequest[];
  allCatalogVendors: Vendor[];
  currency: CurrencyCode;
  onToast: (msg: string) => void;
}

export function AdminModerationTab({
  reviews,
  bookings,
  eventRequests,
  allCatalogVendors,
  currency,
  onToast,
}: AdminModerationTabProps) {
  const [subTab, setSubTab] = useState<'reviews' | 'bookings' | 'requests'>('reviews');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState<'all' | 'low'>('all');
  const [reviewStatusFilter, setReviewStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected'
  >('all');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<string>('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    'all' | 'open' | 'closed' | 'store_reports'
  >('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const openStoreReportsCount = useMemo(
    () => eventRequests.filter((r) => r.occasion === 'Store Report' && r.status === 'open').length,
    [eventRequests]
  );
  const pendingReviewCount = useMemo(
    () => reviews.filter((r) => (r.status || 'approved') === 'pending').length,
    [reviews]
  );

  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [rejectingReviewId, setRejectingReviewId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [confirmDeleteRequestId, setConfirmDeleteRequestId] = useState<string | null>(null);
  const [revealedBookingIds, setRevealedBookingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPage(1);
  }, [subTab, search, ratingFilter, reviewStatusFilter, bookingStatusFilter, requestStatusFilter]);

  const vendorNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of allCatalogVendors) map.set(v.id, v.name);
    return map;
  }, [allCatalogVendors]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      const st = r.status || 'approved';
      if (reviewStatusFilter !== 'all' && st !== reviewStatusFilter) return false;
      if (ratingFilter === 'low' && r.rating > 3) return false;
      if (q) {
        const hay = `${r.authorName} ${r.comment} ${r.orderReference || ''} ${vendorNameById.get(r.vendorId) || r.vendorId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reviews, reviewStatusFilter, ratingFilter, search, vendorNameById]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter !== 'all' && b.status !== bookingStatusFilter) return false;
      if (q) {
        const hay = `${b.reference} ${b.vendorName} ${b.customerName} ${b.customerEmail} ${b.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, bookingStatusFilter, search]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eventRequests.filter((req) => {
      if (requestStatusFilter === 'store_reports' && req.occasion !== 'Store Report') return false;
      if (
        (requestStatusFilter === 'open' || requestStatusFilter === 'closed') &&
        req.status !== requestStatusFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${req.occasion} ${req.city} ${req.country} ${req.details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [eventRequests, requestStatusFilter, search]);

  const activeTotal =
    subTab === 'reviews'
      ? filteredReviews.length
      : subTab === 'bookings'
        ? filteredBookings.length
        : filteredRequests.length;
  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="space-y-4">
      <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        <button
          type="button"
          onClick={() => setSubTab('reviews')}
          className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold ${
            subTab === 'reviews'
              ? 'bg-brand text-brand-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <Star className="size-3.5" />
          Customer Reviews ({reviews.length})
          {pendingReviewCount > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-neutral-950">
              {pendingReviewCount} pending
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('bookings')}
          className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold ${
            subTab === 'bookings'
              ? 'bg-brand text-brand-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <Calendar className="size-3.5" />
          Booking Enquiries ({bookings.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('requests')}
          className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold ${
            subTab === 'requests'
              ? 'bg-brand text-brand-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <Megaphone className="size-3.5" />
          Event Requests &amp; Reports ({eventRequests.length})
          {openStoreReportsCount > 0 && (
            <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-white">
              {openStoreReportsCount} report{openStoreReportsCount === 1 ? '' : 's'}
            </span>
          )}
        </button>
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subTab === 'reviews'
                ? 'Search reviewer, order ref, comment, or vendor...'
                : subTab === 'bookings'
                  ? 'Search booking ref, customer, or store...'
                  : 'Search occasion, city, or details...'
            }
            className="min-h-[44px] sm:min-h-[38px] w-full rounded-xl border border-border bg-card py-2 pl-8 pr-3 text-xs text-foreground focus:border-brand focus:outline-none"
          />
        </div>
        {subTab === 'reviews' && (
          <>
            <select
              aria-label="Filter reviews by moderation status"
              value={reviewStatusFilter}
              onChange={(e) =>
                setReviewStatusFilter(
                  e.target.value as 'all' | 'pending' | 'approved' | 'rejected'
                )
              }
              className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
            >
              <option value="all">All Statuses ({reviews.length})</option>
              <option value="pending">Pending Approval ({pendingReviewCount})</option>
              <option value="approved">Approved Only</option>
              <option value="rejected">Rejected Only</option>
            </select>
            <select
              aria-label="Filter reviews by rating"
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value as 'all' | 'low')}
              className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
            >
              <option value="all">All Ratings</option>
              <option value="low">3 Stars &amp; Below</option>
            </select>
          </>
        )}
        {subTab === 'bookings' && (
          <select
            aria-label="Filter bookings by status"
            value={bookingStatusFilter}
            onChange={(e) => setBookingStatusFilter(e.target.value)}
            className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
          >
            <option value="all">All Statuses</option>
            <option value="Confirmed Enquiry">Confirmed Enquiry</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        )}
        {subTab === 'requests' && (
          <select
            aria-label="Filter requests by status"
            value={requestStatusFilter}
            onChange={(e) =>
              setRequestStatusFilter(
                e.target.value as 'all' | 'open' | 'closed' | 'store_reports'
              )
            }
            className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
          >
            <option value="all">All Requests &amp; Reports</option>
            <option value="store_reports">Store Reports Only ({openStoreReportsCount} open)</option>
            <option value="open">Open Only</option>
            <option value="closed">Closed Only</option>
          </select>
        )}
      </div>

      {/* Reviews Moderation */}
      {subTab === 'reviews' && (
        <div className="space-y-2.5">
          {filteredReviews.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              {reviews.length === 0 ? 'No cloud reviews submitted yet.' : 'No reviews match your filter.'}
            </p>
          ) : (
            filteredReviews.slice(pageStart, pageStart + PAGE_SIZE).map((r) => {
              const revStatus = r.status || 'approved';
              return (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5 sm:p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-extrabold text-foreground">{r.authorName}</span>
                        <span className="font-mono font-bold text-amber-500">★ {r.rating}/5</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            revStatus === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : revStatus === 'rejected'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {revStatus}
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          {vendorNameById.get(r.vendorId) || r.vendorId}
                        </span>
                        {r.orderReference && (
                          <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                            Ref: {r.orderReference}
                          </span>
                        )}
                        {r.orderVerifiedInFindMyBites ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            Order verified in FindMyBites
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                            Vendor-invited, order not verified in FindMyBites
                          </span>
                        )}
                        {r.reviewerPhone && (
                          <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            Reviewer phone: {r.reviewerPhone}
                          </span>
                        )}
                        {r.verificationSource && (
                          <span className="text-[10px] text-muted-foreground">
                            via {r.verificationSource}
                          </span>
                        )}
                        <span className="text-[11px] text-muted-foreground">{r.createdAt}</span>
                      </div>
                      {r.suspectedSelfReview && (
                        <div className="mt-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-800 dark:text-rose-200">
                          SUSPECTED SELF-REVIEW — Reviewer phone matches vendor WhatsApp number. Verify independently before approving.
                        </div>
                      )}
                      <p className="mt-1.5 break-words text-xs leading-relaxed text-foreground/85">
                        {r.comment}
                      </p>
                      {r.moderationReason && (
                        <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          Moderation note: {r.moderationReason}
                        </p>
                      )}
                      {r.vendorReply && (
                        <div className="mt-2 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                          <strong className="text-foreground">Vendor reply:</strong> {r.vendorReply}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {revStatus !== 'approved' && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={async () => {
                            setBusyId(r.id);
                            try {
                              await moderateReviewInCloud(r.id, { status: 'approved' });
                              onToast('Review approved and vendor rating updated.');
                            } catch (err) {
                              onToast(
                                err instanceof Error ? err.message : 'Could not approve review.'
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Approve
                        </button>
                      )}

                      {revStatus !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => {
                            setRejectingReviewId(rejectingReviewId === r.id ? null : r.id);
                            setRejectReasonInput('');
                          }}
                          className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-500/20 dark:text-amber-200 disabled:opacity-50"
                        >
                          <XCircle className="size-3.5" />
                          Reject
                        </button>
                      )}

                      {confirmDeleteReviewId === r.id ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-bold">
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={async () => {
                              setBusyId(r.id);
                              try {
                                await deleteReviewInCloud(r.id);
                                setConfirmDeleteReviewId(null);
                                onToast('Review removed and vendor rating updated.');
                              } catch {
                                onToast('Could not delete review.');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="min-h-[44px] sm:min-h-[32px] cursor-pointer rounded bg-rose-600 px-2.5 py-1 text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReviewId(null)}
                            className="min-h-[44px] sm:min-h-[32px] cursor-pointer px-2 text-foreground"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => setConfirmDeleteReviewId(r.id)}
                          className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300 disabled:opacity-50"
                        >
                          <Trash2 className="size-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  {rejectingReviewId === r.id && (
                    <div className="flex flex-col gap-2 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={rejectReasonInput}
                        onChange={(e) => setRejectReasonInput(e.target.value)}
                        placeholder="Required rejection reason (e.g. unverified order, spam, abusive language)..."
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === r.id || rejectReasonInput.trim().length < 3}
                          onClick={async () => {
                            setBusyId(r.id);
                            try {
                              await moderateReviewInCloud(r.id, {
                                status: 'rejected',
                                reason: rejectReasonInput.trim(),
                              });
                              setRejectingReviewId(null);
                              setRejectReasonInput('');
                              onToast('Review rejected and hidden from storefront.');
                            } catch (err) {
                              onToast(
                                err instanceof Error ? err.message : 'Could not reject review.'
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="cursor-pointer rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          Confirm Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingReviewId(null);
                            setRejectReasonInput('');
                          }}
                          className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Bookings Moderation */}
      {subTab === 'bookings' && (
        <div className="space-y-2.5">
          {filteredBookings.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              {bookings.length === 0 ? 'No cloud booking enquiries yet.' : 'No bookings match your filter.'}
            </p>
          ) : (
            filteredBookings.slice(pageStart, pageStart + PAGE_SIZE).map((b) => {
              const piiVisible = Boolean(revealedBookingIds[b.id]);
              return (
                <div
                  key={b.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 sm:p-4 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-brand">{b.reference}</span>
                      <span className="font-extrabold text-foreground">{b.vendorName}</span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">
                        {b.status}
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
                      <span>
                        Customer: <strong className="text-foreground">{b.customerName}</strong> (
                        <span className="font-mono">
                          {piiVisible ? b.customerEmail : maskEmail(b.customerEmail)}
                        </span>
                        )
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedBookingIds((prev) => ({ ...prev, [b.id]: !prev[b.id] }))
                        }
                        className="cursor-pointer rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold text-foreground hover:border-brand"
                      >
                        {piiVisible ? 'Hide' : 'Show'}
                      </button>
                      <span>
                        · {b.eventDate} · {b.guests} guests · Est. {formatMoney(b.estimatedUsd, currency)}
                      </span>
                    </p>
                    {b.notes && <p className="break-words text-foreground/80">“{b.notes}”</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Update booking status"
                      value={b.status}
                      disabled={busyId === b.id}
                      onChange={async (e) => {
                        setBusyId(b.id);
                        try {
                          await updateBookingStatusInCloud(
                            b.id,
                            e.target.value as 'Confirmed Enquiry' | 'Completed' | 'Cancelled'
                          );
                          onToast(`Booking ${b.reference} updated.`);
                        } catch {
                          onToast('Could not update booking.');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-bold"
                    >
                      <option value="Confirmed Enquiry">Confirmed Enquiry</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                    {confirmDeleteBookingId === b.id ? (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-bold">
                        <button
                          type="button"
                          disabled={busyId === b.id}
                          onClick={async () => {
                            setBusyId(b.id);
                            try {
                              await adminDeleteBookingInCloud(b.id);
                              setConfirmDeleteBookingId(null);
                              onToast(`Deleted booking ${b.reference}.`);
                            } catch {
                              onToast('Could not delete booking.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="min-h-[44px] sm:min-h-[30px] cursor-pointer rounded bg-rose-600 px-2 py-0.5 text-white hover:bg-rose-700"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBookingId(null)}
                          className="min-h-[44px] sm:min-h-[30px] cursor-pointer px-1.5 text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        aria-label={`Delete booking ${b.reference}`}
                        onClick={() => setConfirmDeleteBookingId(b.id)}
                        className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Event Requests Moderation */}
      {subTab === 'requests' && (
        <div className="space-y-2.5">
          {filteredRequests.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              {eventRequests.length === 0 ? 'No broadcast event requests posted yet.' : 'No event requests match your filter.'}
            </p>
          ) : (
            filteredRequests.slice(pageStart, pageStart + PAGE_SIZE).map((req) => {
              const isStoreReport = req.occasion === 'Store Report';
              return (
              <div
                key={req.id}
                className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-3.5 sm:p-4 text-xs ${
                  isStoreReport
                    ? 'border-rose-500/40 bg-rose-500/5'
                    : 'border-border bg-card'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isStoreReport && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                        <ShieldAlert className="size-3" />
                        Store Report
                      </span>
                    )}
                    <span className="font-extrabold text-foreground">
                      {isStoreReport ? 'Customer Safety Report' : req.occasion}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        req.status === 'open'
                          ? isStoreReport
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {req.status === 'closed' && isStoreReport ? 'resolved' : req.status}
                    </span>
                    <span className="text-muted-foreground">
                      {req.city}, {req.country} · {req.eventDate}
                      {!isStoreReport ? ` · ${req.guests} guests` : ''}
                    </span>
                  </div>
                  <p className="break-words text-foreground/85">{req.details}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      try {
                        const next = req.status === 'open' ? 'closed' : 'open';
                        await adminUpdateEventRequestStatus(req.id, next);
                        onToast(
                          isStoreReport
                            ? `Store report marked ${next === 'closed' ? 'resolved' : 'open'}.`
                            : `Event request marked ${next}.`
                        );
                      } catch {
                        onToast('Could not update entry.');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[44px] sm:min-h-[36px] cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:border-brand"
                  >
                    {req.status === 'open'
                      ? isStoreReport
                        ? 'Mark Resolved'
                        : 'Close'
                      : 'Reopen'}
                  </button>
                  {confirmDeleteRequestId === req.id ? (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-bold">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={async () => {
                          setBusyId(req.id);
                          try {
                            await adminDeleteEventRequestInCloud(req.id);
                            setConfirmDeleteRequestId(null);
                            onToast('Event request deleted.');
                          } catch {
                            onToast('Could not delete event request.');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="min-h-[44px] sm:min-h-[30px] cursor-pointer rounded bg-rose-600 px-2 py-0.5 text-white hover:bg-rose-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRequestId(null)}
                        className="min-h-[44px] sm:min-h-[30px] cursor-pointer px-1.5 text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      aria-label={`Delete event request ${req.occasion}`}
                      onClick={() => setConfirmDeleteRequestId(req.id)}
                      className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
              );
            })
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
          <span className="text-muted-foreground">
            Showing {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, activeTotal)} of {activeTotal}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
            >
              <ChevronLeft className="size-3.5" />
              Prev
            </button>
            <span className="px-2 font-mono font-bold">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-bold disabled:opacity-40"
            >
              Next
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * TAB 7: CAMPAIGNS & GLOBAL SITE CONTROLS
 * ========================================================================== */

interface AdminCampaignsTabProps {
  adminUser: User;
  siteSettings: SiteSettings;
  onToast: (msg: string) => void;
}

export function AdminCampaignsTab({
  adminUser,
  siteSettings,
  onToast,
}: AdminCampaignsTabProps) {
  const [razorpayLive, setRazorpayLive] = useState(Boolean(siteSettings.razorpayLive));
  const [manualUpiId, setManualUpiId] = useState(
    siteSettings.manualUpiId || 'findmybites@upi'
  );
  const [manualUpiMerchantName, setManualUpiMerchantName] = useState(
    siteSettings.manualUpiMerchantName || 'FindMyBites'
  );
  const [manualUpiQrUrl, setManualUpiQrUrl] = useState(siteSettings.manualUpiQrUrl || '');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [requireApproval, setRequireApproval] = useState(siteSettings.requireVendorApproval);
  const [snowfall, setSnowfall] = useState(siteSettings.snowfallEnabled);
  const [promoEnabled, setPromoEnabled] = useState(siteSettings.promoEnabled);
  const [promoText, setPromoText] = useState(siteSettings.promoText);
  const [promoCtaLabel, setPromoCtaLabel] = useState(siteSettings.promoCtaLabel);
  const [businessName, setBusinessName] = useState(
    siteSettings.businessName || DEFAULT_BUSINESS_NAME
  );
  const [contactEmail, setContactEmail] = useState(
    siteSettings.contactEmail || 'hello@findmybites.com'
  );
  const [contactPhone, setContactPhone] = useState(
    siteSettings.contactPhone || '+91 77998 74374'
  );
  const [grievanceOfficerName, setGrievanceOfficerName] = useState(
    siteSettings.grievanceOfficerName || ''
  );
  const [grievanceOfficerAddress, setGrievanceOfficerAddress] = useState(
    siteSettings.grievanceOfficerAddress || ''
  );
  const [googleBusinessProfileUrl, setGoogleBusinessProfileUrl] = useState(
    siteSettings.googleBusinessProfileUrl || ''
  );
  const [googleReviewUrl, setGoogleReviewUrl] = useState(siteSettings.googleReviewUrl || '');
  const [instagramUrl, setInstagramUrl] = useState(siteSettings.instagramUrl || '');
  const [facebookUrl, setFacebookUrl] = useState(siteSettings.facebookUrl || '');
  const [youtubeUrl, setYoutubeUrl] = useState(siteSettings.youtubeUrl || '');
  const [linkedinUrl, setLinkedinUrl] = useState(siteSettings.linkedinUrl || '');
  const [whatsappBusinessUrl, setWhatsappBusinessUrl] = useState(
    siteSettings.whatsappBusinessUrl || ''
  );
  const [googleSiteVerification, setGoogleSiteVerification] = useState(
    siteSettings.googleSiteVerification || ''
  );
  const [bingSiteVerification, setBingSiteVerification] = useState(
    siteSettings.bingSiteVerification || ''
  );
  const [appleDomainVerification, setAppleDomainVerification] = useState(
    siteSettings.appleDomainVerification || ''
  );
  const [commissionPolicyText, setCommissionPolicyText] = useState(
    siteSettings.commissionPolicyText || DEFAULT_COMMISSION_POLICY_TEXT
  );
  const [freeCommissionPercent, setFreeCommissionPercent] = useState(
    String(siteSettings.freeCommissionPercent ?? 0)
  );
  const [businessCommissionPercent, setBusinessCommissionPercent] = useState(
    String(siteSettings.businessCommissionPercent ?? 0)
  );
  const [payoutDelayDays, setPayoutDelayDays] = useState(
    String(siteSettings.payoutDelayDays ?? 0)
  );
  const [onlineCheckoutCommissionMode, setOnlineCheckoutCommissionMode] = useState(
    Boolean(siteSettings.onlineCheckoutCommissionMode)
  );
  const [leadModeMasterEnabled, setLeadModeMasterEnabled] = useState(
    siteSettings.leadModeMasterEnabled !== false
  );
  const [allowDirectOrderingOnLeadMode, setAllowDirectOrderingOnLeadMode] = useState(
    Boolean(siteSettings.allowDirectOrderingOnLeadMode)
  );
  const [leadRoutingMode, setLeadRoutingMode] = useState<LeadRoutingMode>(
    siteSettings.leadRoutingMode || DEFAULT_LEAD_ROUTING_MODE
  );
  const [leadAutoSendMinutes, setLeadAutoSendMinutes] = useState(
    String(siteSettings.leadAutoSendMinutes ?? DEFAULT_LEAD_AUTO_SEND_MINUTES)
  );
  const [leadUnlockMode, setLeadUnlockMode] = useState<LeadUnlockMode>(
    siteSettings.leadUnlockMode || 'free_for_all'
  );
  const [leadReminderTemplate, setLeadReminderTemplate] = useState(
    siteSettings.leadReminderTemplate || DEFAULT_LEAD_REMINDER_TEMPLATE
  );
  const [leadDashboardUrl, setLeadDashboardUrl] = useState(
    siteSettings.leadDashboardUrl || DEFAULT_LEAD_DASHBOARD_URL
  );
  const [leadRetentionDays, setLeadRetentionDays] = useState(
    String(siteSettings.leadRetentionDays ?? DEFAULT_LEAD_RETENTION_DAYS)
  );
  const [stampRetentionMonths, setStampRetentionMonths] = useState(
    String(siteSettings.stampRetentionMonths ?? 12)
  );
  const [saving, setSaving] = useState(false);
  const [confirmRazorpayOn, setConfirmRazorpayOn] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setRazorpayLive(Boolean(siteSettings.razorpayLive));
    setConfirmRazorpayOn(false);
    setManualUpiId(siteSettings.manualUpiId || 'findmybites@upi');
    setManualUpiMerchantName(siteSettings.manualUpiMerchantName || 'FindMyBites');
    setManualUpiQrUrl(siteSettings.manualUpiQrUrl || '');
    setRequireApproval(siteSettings.requireVendorApproval);
    setSnowfall(siteSettings.snowfallEnabled);
    setPromoEnabled(siteSettings.promoEnabled);
    setPromoText(siteSettings.promoText);
    setPromoCtaLabel(siteSettings.promoCtaLabel);
    setBusinessName(siteSettings.businessName || DEFAULT_BUSINESS_NAME);
    setContactEmail(siteSettings.contactEmail || 'hello@findmybites.com');
    setContactPhone(siteSettings.contactPhone || '+91 77998 74374');
    setGrievanceOfficerName(siteSettings.grievanceOfficerName || '');
    setGrievanceOfficerAddress(siteSettings.grievanceOfficerAddress || '');
    setGoogleBusinessProfileUrl(siteSettings.googleBusinessProfileUrl || '');
    setGoogleReviewUrl(siteSettings.googleReviewUrl || '');
    setInstagramUrl(siteSettings.instagramUrl || '');
    setFacebookUrl(siteSettings.facebookUrl || '');
    setYoutubeUrl(siteSettings.youtubeUrl || '');
    setLinkedinUrl(siteSettings.linkedinUrl || '');
    setWhatsappBusinessUrl(siteSettings.whatsappBusinessUrl || '');
    setGoogleSiteVerification(siteSettings.googleSiteVerification || '');
    setBingSiteVerification(siteSettings.bingSiteVerification || '');
    setAppleDomainVerification(siteSettings.appleDomainVerification || '');
    setCommissionPolicyText(
      siteSettings.commissionPolicyText || DEFAULT_COMMISSION_POLICY_TEXT
    );
    setFreeCommissionPercent(String(siteSettings.freeCommissionPercent ?? 0));
    setBusinessCommissionPercent(String(siteSettings.businessCommissionPercent ?? 0));
    setPayoutDelayDays(String(siteSettings.payoutDelayDays ?? 0));
    setOnlineCheckoutCommissionMode(Boolean(siteSettings.onlineCheckoutCommissionMode));
    setLeadModeMasterEnabled(siteSettings.leadModeMasterEnabled !== false);
    setAllowDirectOrderingOnLeadMode(Boolean(siteSettings.allowDirectOrderingOnLeadMode));
    setLeadRoutingMode(siteSettings.leadRoutingMode || DEFAULT_LEAD_ROUTING_MODE);
    setLeadAutoSendMinutes(
      String(siteSettings.leadAutoSendMinutes ?? DEFAULT_LEAD_AUTO_SEND_MINUTES)
    );
    setLeadUnlockMode(siteSettings.leadUnlockMode || 'free_for_all');
    setLeadReminderTemplate(
      siteSettings.leadReminderTemplate || DEFAULT_LEAD_REMINDER_TEMPLATE
    );
    setLeadDashboardUrl(siteSettings.leadDashboardUrl || DEFAULT_LEAD_DASHBOARD_URL);
    setLeadRetentionDays(String(siteSettings.leadRetentionDays ?? DEFAULT_LEAD_RETENTION_DAYS));
    setStampRetentionMonths(String(siteSettings.stampRetentionMonths ?? 12));
  }, [siteSettings]);

  const validateDecimalRange = (
    raw: string,
    label: string
  ): { ok: true; value: number } | { ok: false; error: string } => {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, value: 0 };
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      return {
        ok: false,
        error: `${label} must be a number between 0 and 30 with at most 2 decimal places.`,
      };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 30) {
      return {
        ok: false,
        error: `${label} must be between 0 and 30 (at most 2 decimal places).`,
      };
    }
    return { ok: true, value: Math.round(num * 100) / 100 };
  };

  const handleQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.85,
        maxChars: 240000,
      });
      setManualUpiQrUrl(compressed);
      onToast('UPI QR image ready — click Save Site Controls to publish.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not process UPI QR image.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const trimmedEmail = contactEmail.trim() || 'hello@findmybites.com';
    const trimmedUpi = manualUpiId.trim() || 'findmybites@upi';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setValidationError('Please enter a valid Business Email address.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(trimmedUpi)) {
      setValidationError('Please enter a valid UPI ID (for example: yourname@okaxis).');
      return;
    }

    const freeCheck = validateDecimalRange(
      freeCommissionPercent,
      'Free plan commission (%)'
    );
    if (!freeCheck.ok) {
      setValidationError(freeCheck.error);
      return;
    }
    const bizCheck = validateDecimalRange(
      businessCommissionPercent,
      'Business plan commission (%)'
    );
    if (!bizCheck.ok) {
      setValidationError(bizCheck.error);
      return;
    }
    const delayCheck = validateDecimalRange(payoutDelayDays, 'Payout delay (days)');
    if (!delayCheck.ok) {
      setValidationError(delayCheck.error);
      return;
    }
    const trimmedPolicy =
      commissionPolicyText.trim() || DEFAULT_COMMISSION_POLICY_TEXT;
    if (trimmedPolicy.length > 300) {
      setValidationError('Commission policy text must be 300 characters or fewer.');
      return;
    }
    const parsedRetention = Number(leadRetentionDays.trim() || DEFAULT_LEAD_RETENTION_DAYS);
    if (!Number.isInteger(parsedRetention) || parsedRetention < 7 || parsedRetention > 3650) {
      setValidationError('Lead personal data retention must be a whole number between 7 and 3650 days.');
      return;
    }
    const parsedStampRetentionMonths = Number(stampRetentionMonths.trim() || 12);
    if (
      !Number.isInteger(parsedStampRetentionMonths) ||
      parsedStampRetentionMonths < 1 ||
      parsedStampRetentionMonths > 60
    ) {
      setValidationError('Stamp card retention must be a whole number between 1 and 60 months.');
      return;
    }
    const parsedAutoSendMinutes = Number(
      leadAutoSendMinutes.trim() || DEFAULT_LEAD_AUTO_SEND_MINUTES
    );
    if (
      !Number.isInteger(parsedAutoSendMinutes) ||
      parsedAutoSendMinutes < 1 ||
      parsedAutoSendMinutes > 1440
    ) {
      setValidationError('Auto-send timer must be a whole number between 1 and 1440 minutes.');
      return;
    }
    const trimmedReminderTpl =
      leadReminderTemplate.trim() || DEFAULT_LEAD_REMINDER_TEMPLATE;
    if (trimmedReminderTpl.length > 600) {
      setValidationError('Lead reminder message template must be 600 characters or fewer.');
      return;
    }
    const trimmedDashboardUrl = leadDashboardUrl.trim() || DEFAULT_LEAD_DASHBOARD_URL;
    if (!/^https?:\/\//i.test(trimmedDashboardUrl)) {
      setValidationError('Vendor dashboard link must start with https:// or http://.');
      return;
    }

    const trimmedBusinessName = businessName.trim() || DEFAULT_BUSINESS_NAME;
    const trimmedPhone = contactPhone.trim() || '+91 77998 74374';
    const gbpCheck = validateGoogleBusinessProfileUrl(googleBusinessProfileUrl);
    if (!gbpCheck.ok) {
      setValidationError(gbpCheck.error);
      return;
    }
    const reviewCheck = validateGoogleReviewUrl(googleReviewUrl);
    if (!reviewCheck.ok) {
      setValidationError(reviewCheck.error);
      return;
    }
    const igCheck = validateHttpsUrl(instagramUrl, 'Instagram URL');
    if (!igCheck.ok) {
      setValidationError(igCheck.error);
      return;
    }
    const fbCheck = validateHttpsUrl(facebookUrl, 'Facebook Page URL');
    if (!fbCheck.ok) {
      setValidationError(fbCheck.error);
      return;
    }
    const ytCheck = validateHttpsUrl(youtubeUrl, 'YouTube URL');
    if (!ytCheck.ok) {
      setValidationError(ytCheck.error);
      return;
    }
    const liCheck = validateHttpsUrl(linkedinUrl, 'LinkedIn URL');
    if (!liCheck.ok) {
      setValidationError(liCheck.error);
      return;
    }
    const waBizCheck = validateSupportWhatsAppBusinessUrl(whatsappBusinessUrl, trimmedPhone);
    if (!waBizCheck.ok) {
      setValidationError(waBizCheck.error);
      return;
    }
    const googleVerCheck = sanitizeVerificationMetaContent(
      googleSiteVerification,
      'Google Search Console meta tag content'
    );
    if (!googleVerCheck.ok) {
      setValidationError(googleVerCheck.error);
      return;
    }
    const bingVerCheck = sanitizeVerificationMetaContent(
      bingSiteVerification,
      'Bing Webmaster meta tag content'
    );
    if (!bingVerCheck.ok) {
      setValidationError(bingVerCheck.error);
      return;
    }
    const appleVerCheck = sanitizeVerificationMetaContent(
      appleDomainVerification,
      'Apple domain verification'
    );
    if (!appleVerCheck.ok) {
      setValidationError(appleVerCheck.error);
      return;
    }

    setSaving(true);
    try {
      await saveSiteSettingsInCloud(
        {
          ...siteSettings,
          razorpayLive,
          manualUpiId: trimmedUpi,
          manualUpiMerchantName: manualUpiMerchantName.trim() || 'FindMyBites',
          manualUpiQrUrl: manualUpiQrUrl.trim(),
          requireVendorApproval: requireApproval,
          snowfallEnabled: snowfall,
          promoEnabled,
          promoText,
          promoCtaLabel,
          businessName: trimmedBusinessName,
          contactEmail: trimmedEmail,
          contactPhone: trimmedPhone,
          grievanceOfficerName: grievanceOfficerName.trim(),
          grievanceOfficerAddress: grievanceOfficerAddress.trim(),
          googleBusinessProfileUrl: gbpCheck.value,
          googleReviewUrl: reviewCheck.value,
          instagramUrl: igCheck.value,
          facebookUrl: fbCheck.value,
          youtubeUrl: ytCheck.value,
          linkedinUrl: liCheck.value,
          whatsappBusinessUrl: waBizCheck.value,
          googleSiteVerification: googleVerCheck.value,
          bingSiteVerification: bingVerCheck.value,
          appleDomainVerification: appleVerCheck.value,
          commissionPolicyText: trimmedPolicy,
          freeCommissionPercent: freeCheck.value,
          businessCommissionPercent: bizCheck.value,
          payoutDelayDays: delayCheck.value,
          onlineCheckoutCommissionMode,
          leadModeMasterEnabled,
          allowDirectOrderingOnLeadMode,
          leadRoutingMode,
          leadAutoSendMinutes: parsedAutoSendMinutes,
          leadUnlockMode,
          leadReminderTemplate: trimmedReminderTpl,
          leadDashboardUrl: trimmedDashboardUrl,
          leadRetentionDays: parsedRetention,
          stampRetentionMonths: parsedStampRetentionMonths,
        },
        adminUser.uid
      );
      setConfirmRazorpayOn(false);
      onToast(
        razorpayLive
          ? 'Saved! Site controls & commission policy updated (changes logged in Audit Log).'
          : 'Saved! Site controls & commission policy updated (pre-activation mode active).'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save site controls.';
      setValidationError(msg);
      onToast(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
    <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
      {validationError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {validationError}
        </div>
      )}

      {/* Razorpay Live Master Switch & Manual UPI Fallback */}
      <div className="rounded-2xl border-2 border-brand/35 bg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                razorpayLive
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              <CreditCard className="size-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-foreground">Razorpay live</h3>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    razorpayLive
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {razorpayLive ? 'ON · Online Payments Live' : 'OFF · Pre-Activation Mode'}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Keep <strong>OFF</strong> until Razorpay KYC &amp; activation are complete. While
                OFF, Business Plan buttons open your Founding Vendor WhatsApp waitlist, no Razorpay
                endpoints are called, and manual UPI details below remain available for direct orders.
                Flip <strong>ON</strong> anytime to switch straight back to Razorpay without editing
                code.
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={razorpayLive}
              onChange={(e) => {
                const next = e.target.checked;
                if (next && !razorpayLive) {
                  setConfirmRazorpayOn(true);
                } else {
                  setConfirmRazorpayOn(false);
                  setRazorpayLive(false);
                }
              }}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-emerald-600 after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        {confirmRazorpayOn && !razorpayLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Turn <strong>Razorpay live ON</strong>? Make sure your Razorpay live keys &amp; webhook are configured before enabling online charges.
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRazorpayLive(true);
                  setConfirmRazorpayOn(false);
                }}
                className="min-h-[44px] sm:min-h-[36px] cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700"
              >
                Confirm: Enable Live Payments
              </button>
              <button
                type="button"
                onClick={() => setConfirmRazorpayOn(false)}
                className="min-h-[44px] sm:min-h-[36px] cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Manual UPI QR & UPI ID for Pre-Activation Checkout */}
        <div className="rounded-xl border border-border bg-background/70 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <QrCode className="size-4 text-brand" aria-hidden="true" />
            <h4 className="text-xs font-extrabold text-foreground">
              Manual UPI Checkout Details (while Razorpay is OFF)
            </h4>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">Your UPI ID</label>
              <input
                type="text"
                maxLength={120}
                value={manualUpiId}
                onChange={(e) => setManualUpiId(e.target.value)}
                placeholder="yourname@okaxis"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Payee / Business Name</label>
              <input
                type="text"
                maxLength={80}
                value={manualUpiMerchantName}
                onChange={(e) => setManualUpiMerchantName(e.target.value)}
                placeholder="FindMyBites"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {manualUpiQrUrl && (
              <img
                src={manualUpiQrUrl}
                alt="Manual UPI QR preview"
                className="size-20 shrink-0 rounded-xl border border-border bg-white object-contain p-1"
                width={80}
                height={80}
                loading="lazy"
                decoding="async"
              />
            )}
            <div className="flex-1 space-y-2">
              <label className="block text-xs font-bold">
                Custom UPI QR Image (Optional — if left blank, a scannable QR is auto-generated from
                your UPI ID)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand">
                  <Upload className="size-3.5" aria-hidden="true" />
                  {uploadingQr ? 'Processing...' : manualUpiQrUrl ? 'Replace QR Image' : 'Upload UPI QR'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleQrUpload(e)}
                    className="hidden"
                  />
                </label>
                {manualUpiQrUrl && (
                  <button
                    type="button"
                    onClick={() => setManualUpiQrUrl('')}
                    className="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-rose-600"
                  >
                    Use Auto-Generated QR
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Commission & Online Checkout Prep Controls (UI Only — Not Wired to Payments Yet) */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <TrendingUp className="size-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-foreground">
                  Online checkout (commission mode)
                </h3>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    onlineCheckoutCommissionMode
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {onlineCheckoutCommissionMode ? 'ON · Saved Flag (Inactive)' : 'OFF · Default'}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Preparation controls for future commission-based FindMyBites checkout. Numbers
                saved here are validated (0 to 30, max 2 decimals) and logged in the Admin Audit
                Log, and are <strong>not connected to any live payment or payout logic yet</strong>.
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={onlineCheckoutCommissionMode}
              onChange={(e) => setOnlineCheckoutCommissionMode(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-brand after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-xs font-bold text-foreground">
              Commission Policy Text (shown across pricing, FAQs, vendor modals &amp; SEO copy)
            </label>
            <button
              type="button"
              onClick={() => setCommissionPolicyText(DEFAULT_COMMISSION_POLICY_TEXT)}
              className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
            >
              Reset default
            </button>
          </div>
          <textarea
            rows={2}
            maxLength={300}
            value={commissionPolicyText}
            onChange={(e) => setCommissionPolicyText(e.target.value)}
            placeholder={DEFAULT_COMMISSION_POLICY_TEXT}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {commissionPolicyText.length}/300 characters · Live text used wherever FindMyBites
            explains storefront &amp; checkout fees.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Free Plan Commission (%)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step="0.01"
              value={freeCommissionPercent}
              onChange={(e) => setFreeCommissionPercent(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">0 to 30 · max 2 decimals</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Business Plan Commission (%)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step="0.01"
              value={businessCommissionPercent}
              onChange={(e) => setBusinessCommissionPercent(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">0 to 30 · max 2 decimals</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Payout Delay (Days)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step="0.01"
              value={payoutDelayDays}
              onChange={(e) => setPayoutDelayDays(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">0 to 30 · max 2 decimals</p>
          </div>
        </div>
      </div>

      {/* Platform-Held Lead System Controls */}
      <div className="rounded-2xl border border-brand/35 bg-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <MessageCircle className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-foreground">
                Platform-Held Lead System (&ldquo;Get quote&rdquo; Master Switch)
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                When ON, storefronts with Lead Mode enabled show <strong>Get quote</strong> and hold
                customer details inside FindMyBites until the vendor accepts. Turn OFF to fall back
                to direct WhatsApp buttons globally.
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={leadModeMasterEnabled}
              onChange={(e) => setLeadModeMasterEnabled(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-brand after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-background/70 p-3.5">
          <div>
            <p className="text-xs font-extrabold text-foreground">
              Allow direct ordering on lead-mode stores
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Default: <strong>OFF</strong>. While OFF, lead-mode-ON stores hide basket checkout and
              &ldquo;Checkout &amp; Order&rdquo; (showing &ldquo;Get quote&rdquo; instead), and block
              direct order API calls. Vendor WhatsApp numbers and UPI details are never returned for
              lead-mode-ON stores.
            </p>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={allowDirectOrderingOnLeadMode}
              onChange={(e) => setAllowDirectOrderingOnLeadMode(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-brand after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-1">
          <p className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
            Automatic WhatsApp Lead Routing (Always Active)
          </p>
          <p className="text-[11px] leading-relaxed text-emerald-900/85 dark:text-emerald-200/85">
            Every saved lead automatically sends approved WhatsApp templates to the baker (with a
            private Accept/Decline link) and the customer (confirmation). On Accept, the customer
            receives the baker&apos;s direct WhatsApp chat link. The server scheduler automatically
            reminds at <strong>30 minutes</strong>, reassigns to another matching baker at{' '}
            <strong>2 hours</strong> or on <strong>Decline</strong>, pauses overnight from{' '}
            <strong>9:00 PM to 9:00 AM IST</strong>, sends post-event review invites, and emails you
            only if a send fails or no baker accepts.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Vendor Lead Unlock Mode
            </label>
            <select
              value={leadUnlockMode}
              onChange={(e) => setLeadUnlockMode(e.target.value as LeadUnlockMode)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            >
              <option value="free_for_all">Free for all vendors (default)</option>
              <option value="business_only">Business Plan vendors only</option>
              <option value="paid">Paid per lead (placeholder only — no payments)</option>
            </select>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Controls who can reveal customer contact details when tapping Accept lead.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Delete Lead Personal Data After (Days)
            </label>
            <input
              type="number"
              min={7}
              max={3650}
              step={1}
              value={leadRetentionDays}
              onChange={(e) => setLeadRetentionDays(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Default: 180 days · Used by Retention Purge in Admin &gt; Leads.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">
              Delete Inactive Stamp Card Members After (Months)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              step={1}
              value={stampRetentionMonths}
              onChange={(e) => setStampRetentionMonths(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Default: 12 months · Daily retention cron removes inactive stamp members and their history.
            </p>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-foreground">
            Vendor Dashboard Link (inserted into WhatsApp reminders)
          </label>
          <input
            type="url"
            maxLength={240}
            value={leadDashboardUrl}
            onChange={(e) => setLeadDashboardUrl(e.target.value)}
            placeholder={DEFAULT_LEAD_DASHBOARD_URL}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-xs font-bold text-foreground">
              Vendor Reminder WhatsApp Message Template
            </label>
            <button
              type="button"
              onClick={() => setLeadReminderTemplate(DEFAULT_LEAD_REMINDER_TEMPLATE)}
              className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
            >
              Reset default
            </button>
          </div>
          <textarea
            rows={3}
            maxLength={600}
            value={leadReminderTemplate}
            onChange={(e) => setLeadReminderTemplate(e.target.value)}
            placeholder={DEFAULT_LEAD_REMINDER_TEMPLATE}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Placeholders: <code>{'{vendor}'}</code>, <code>{'{item}'}</code>,{' '}
            <code>{'{date}'}</code>, <code>{'{dashboard link}'}</code>.
          </p>
        </div>
      </div>

      {/* Approval Gate */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
              {requireApproval ? <ShieldCheck className="size-5" /> : <ShieldAlert className="size-5" />}
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-foreground">
                Require Admin Approval for New Self-Signup Vendors
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                When ON, stores submitted via &quot;List Your Business&quot; enter your{' '}
                <strong>Pending Review</strong> queue so you can inspect photos &amp; menu before they appear publicly. Admin-created concierge stores still go live immediately.
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-brand after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>
      </div>

      {/* Snowfall Effect */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
              <Snowflake className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-foreground">
                Global Winter Snowfall Animation
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Controls the default snowfall decoration across www.findmybites.com for Christmas &amp; New Year. Turn OFF in January without deploying code!
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={snowfall}
              onChange={(e) => setSnowfall(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-emerald-600 after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>
      </div>

      {/* Top Seasonal Promo Banner */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <Sparkles className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-foreground">
                Top Seasonal Promotion Ribbon
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Customize the top festive announcement bar (switch from Christmas to Valentine&apos;s Day, Eid, Diwali, or Wedding Season anytime!).
              </p>
            </div>
          </div>
          <label className="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              checked={promoEnabled}
              onChange={(e) => setPromoEnabled(e.target.checked)}
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-emerald-600 after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold">Announcement Text</label>
            <input
              type="text"
              maxLength={200}
              value={promoText}
              onChange={(e) => setPromoText(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">CTA Button Label</label>
            <input
              type="text"
              maxLength={60}
              value={promoCtaLabel}
              onChange={(e) => setPromoCtaLabel(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Business Identity & Contact Details */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-foreground">
            Business Identity &amp; Footer Contact Details
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Single source of truth for your business name, email, and phone across the website
            footer, About page, Organization JSON-LD, and <code className="font-mono">/llms.txt</code>.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold">Business Name</label>
            <input
              type="text"
              maxLength={80}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="FindMyBites"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Business Email</label>
            <input
              type="email"
              maxLength={120}
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="hello@findmybites.com"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Business Phone</label>
            <input
              type="text"
              maxLength={40}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+91 77998 74374"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
        </div>
        <div className="border-t border-border/70 pt-3">
          <p className="text-xs font-bold text-foreground">
            Complaints / Grievance Officer (optional)
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Shown in the Terms &amp; Privacy &ldquo;Contact for complaints&rdquo; section only when filled in.
          </p>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">Grievance Officer Name</label>
              <input
                type="text"
                maxLength={120}
                value={grievanceOfficerName}
                onChange={(e) => setGrievanceOfficerName(e.target.value)}
                placeholder="Optional — leave blank to hide"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Grievance Officer Address</label>
              <input
                type="text"
                maxLength={300}
                value={grievanceOfficerAddress}
                onChange={(e) => setGrievanceOfficerAddress(e.target.value)}
                placeholder="Optional — office / correspondence address"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Discovery: Official Social Profiles & Search Engine Verification */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
            <Globe2 className="size-5" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-foreground">
              Discovery, Official Profiles &amp; Site Verification
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Optional <code className="font-mono">https://</code> Google Business Profile and
              social URLs populate Organization <code className="font-mono">sameAs</code> (omitted
              when all are blank). Verification meta tags are emitted in the homepage &amp; crawler{' '}
              <code className="font-mono">&lt;head&gt;</code> only when filled in.
            </p>
          </div>
        </div>

        {/* Live Discovery Readiness Summary */}
        {(() => {
          const activeSameAsCount = buildOrganizationSameAs({
            googleBusinessProfileUrl,
            instagramUrl,
            facebookUrl,
            youtubeUrl,
            linkedinUrl,
            whatsappBusinessUrl,
            contactPhone,
          }).length;
          const activeVerifications = [
            googleSiteVerification.trim() ? 'Google' : '',
            bingSiteVerification.trim() ? 'Bing' : '',
            appleDomainVerification.trim() ? 'Apple' : '',
          ].filter(Boolean);
          const hasGbp = validateGoogleBusinessProfileUrl(googleBusinessProfileUrl).ok && Boolean(googleBusinessProfileUrl.trim());
          const hasReview = validateGoogleReviewUrl(googleReviewUrl).ok && Boolean(googleReviewUrl.trim());
          return (
            <div className="grid gap-2 rounded-xl border border-border/80 bg-muted/30 p-3 text-[11px] sm:grid-cols-4">
              <div>
                <p className="font-bold text-muted-foreground">Entity &amp; NAP</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {businessName.trim() || DEFAULT_BUSINESS_NAME} · synced
                </p>
              </div>
              <div>
                <p className="font-bold text-muted-foreground">Google Profile</p>
                <p className={`mt-0.5 font-semibold ${hasGbp ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                  {hasGbp ? 'Connected' : 'Not set'}{hasReview ? ' + Review link' : ''}
                </p>
              </div>
              <div>
                <p className="font-bold text-muted-foreground">Organization sameAs</p>
                <p className={`mt-0.5 font-semibold ${activeSameAsCount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                  {activeSameAsCount > 0 ? `${activeSameAsCount} valid URL${activeSameAsCount === 1 ? '' : 's'}` : 'Omitted (empty)'}
                </p>
              </div>
              <div>
                <p className="font-bold text-muted-foreground">Verification tags</p>
                <p className={`mt-0.5 font-semibold ${activeVerifications.length > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                  {activeVerifications.length > 0 ? activeVerifications.join(', ') : 'None set'}
                </p>
              </div>
            </div>
          );
        })()}

        {/* Google Business Profile & Review Links */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold">
              Google Business Profile URL (optional)
            </label>
            <input
              type="url"
              maxLength={300}
              value={googleBusinessProfileUrl}
              onChange={(e) => setGoogleBusinessProfileUrl(e.target.value)}
              placeholder="https://share.google/... or https://maps.app.goo.gl/..."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Use the public <strong>Share</strong> link from Google Business Profile (not a search
              URL with <code className="font-mono">authuser=0</code>). Added to Organization{' '}
              <code className="font-mono">sameAs</code>, footer, Contact page &amp;{' '}
              <code className="font-mono">/llms.txt</code>.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">
              Google Review Link (optional)
            </label>
            <input
              type="url"
              maxLength={300}
              value={googleReviewUrl}
              onChange={(e) => setGoogleReviewUrl(e.target.value)}
              placeholder="https://g.page/r/.../review"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Paste your GBP <strong>Ask for reviews</strong> link to display a &ldquo;Leave a
              Google Review&rdquo; link in the footer &amp; Contact page.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold">Instagram URL (optional)</label>
            <input
              type="url"
              maxLength={300}
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              placeholder="https://www.instagram.com/findmybites"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Facebook Page URL (optional)</label>
            <input
              type="url"
              maxLength={300}
              value={facebookUrl}
              onChange={(e) => setFacebookUrl(e.target.value)}
              placeholder="https://www.facebook.com/findmybites"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">YouTube URL (optional)</label>
            <input
              type="url"
              maxLength={300}
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/@findmybites"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">LinkedIn URL (optional)</label>
            <input
              type="url"
              maxLength={300}
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://www.linkedin.com/company/findmybites"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold">
              WhatsApp Business link (optional · support number only)
            </label>
            <button
              type="button"
              onClick={() =>
                setWhatsappBusinessUrl(
                  `https://wa.me/${normalizeSupportPhoneDigits(contactPhone)}`
                )
              }
              className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
            >
              Use support number (wa.me/{normalizeSupportPhoneDigits(contactPhone)})
            </button>
          </div>
          <input
            type="url"
            maxLength={300}
            value={whatsappBusinessUrl}
            onChange={(e) => setWhatsappBusinessUrl(e.target.value)}
            placeholder={`https://wa.me/${normalizeSupportPhoneDigits(contactPhone)}`}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Only <code className="font-mono">https://wa.me/{normalizeSupportPhoneDigits(contactPhone)}</code>{' '}
            matching your Business Phone above is accepted.
          </p>
        </div>

        <div className="border-t border-border/70 pt-3 space-y-3">
          <div>
            <p className="text-xs font-bold text-foreground">
              Search Engine &amp; Domain Verification Meta Tags (optional)
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Paste only the <code className="font-mono">content</code> token (if you paste the
              full <code className="font-mono">&lt;meta&gt;</code> tag, the token is extracted
              automatically).
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">
                Google Search Console (<code className="font-mono text-[11px]">google-site-verification</code>)
              </label>
              <input
                type="text"
                maxLength={256}
                value={googleSiteVerification}
                onChange={(e) => setGoogleSiteVerification(e.target.value)}
                placeholder="Paste Google content value"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                Bing Webmaster (<code className="font-mono text-[11px]">msvalidate.01</code>)
              </label>
              <input
                type="text"
                maxLength={256}
                value={bingSiteVerification}
                onChange={(e) => setBingSiteVerification(e.target.value)}
                placeholder="Paste Bing content value"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                Apple domain verification (optional)
              </label>
              <input
                type="text"
                maxLength={256}
                value={appleDomainVerification}
                onChange={(e) => setAppleDomainVerification(e.target.value)}
                placeholder="Paste Apple content value"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertCircle className="size-3.5 shrink-0" />
          Changes sync live to all visitors immediately.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-extrabold text-brand-foreground shadow-sm hover:bg-brand-hover disabled:opacity-50"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save Site Controls
        </button>
      </div>
    </form>

    <AdminWhatsAppSettingsCard adminUser={adminUser} onToast={onToast} />
    </div>
  );
}
