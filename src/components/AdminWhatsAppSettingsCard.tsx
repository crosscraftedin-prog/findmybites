import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  fetchAdminWhatsAppSettings,
  saveAdminWhatsAppSettings,
  type AdminWhatsAppSettingsData,
  type AdminWhatsAppTriggerConfig,
  type ManualTemplateApprovalStatus,
  type WhatsAppTriggerKey,
} from '../services/firestoreService';

interface AdminWhatsAppSettingsCardProps {
  adminUser: User;
  onToast: (msg: string) => void;
}

const TRIGGER_META: Array<{
  key: WhatsAppTriggerKey;
  title: string;
  description: string;
  paramsHint: string;
  placeholder: string;
}> = [
  {
    key: 'admin_new_listing',
    title: 'Admin alert on new listing',
    description: 'Notifies your admin alert WhatsApp number when a vendor submits a new storefront.',
    paramsHint: '{{1}} Store name · {{2}} Area & City · {{3}} Category · {{4}} Status',
    placeholder: 'fmb_admin_new_listing',
  },
  {
    key: 'vendor_welcome',
    title: 'Vendor welcome on publish',
    description: 'Sent when a storefront goes live (only if the vendor opted in).',
    paramsHint: '{{1}} Store name · {{2}} Storefront URL',
    placeholder: 'fmb_vendor_welcome',
  },
  {
    key: 'vendor_new_order_or_lead',
    title: 'Vendor alert on new order or lead',
    description: 'Sent to opted-in vendors when a direct order or routed quote lead arrives.',
    paramsHint: '{{1}} Reference · {{2}} Item / Package · {{3}} Date needed',
    placeholder: 'fmb_vendor_new_order',
  },
  {
    key: 'customer_confirmation',
    title: 'Customer confirmation',
    description: 'Sent to customers who explicitly opt in during checkout or quote submission.',
    paramsHint: '{{1}} Customer name · {{2}} Store / FindMyBites · {{3}} Reference',
    placeholder: 'fmb_customer_confirm',
  },
  {
    key: 'review_invite',
    title: 'Review invite after order',
    description: 'Sent to opted-in customers after order completion or review invite request.',
    paramsHint: '{{1}} Customer name · {{2}} Store name · {{3}} Review link',
    placeholder: 'fmb_review_invite',
  },
];

const APPROVAL_STATUS_OPTIONS: Array<{ value: ManualTemplateApprovalStatus; label: string }> = [
  { value: 'not_submitted', label: 'Not submitted' },
  { value: 'pending', label: 'Pending Meta review' },
  { value: 'approved', label: 'Approved in Meta' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'paused', label: 'Paused' },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Never received yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminWhatsAppSettingsCard({
  adminUser,
  onToast,
}: AdminWhatsAppSettingsCardProps) {
  const [data, setData] = useState<AdminWhatsAppSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const [adminAlertPhone, setAdminAlertPhone] = useState('');
  const [triggers, setTriggers] = useState<Record<WhatsAppTriggerKey, AdminWhatsAppTriggerConfig>>(
    () => ({
      admin_new_listing: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      vendor_welcome: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      vendor_new_order_or_lead: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      customer_confirmation: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      review_invite: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
    })
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminWhatsAppSettings(adminUser);
      setData(res);
      setAdminAlertPhone(res.adminAlertPhone || '');
      setTriggers(res.triggers);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load WhatsApp Cloud API settings.');
    } finally {
      setLoading(false);
    }
  }, [adminUser]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const updateTriggerField = <K extends keyof AdminWhatsAppTriggerConfig>(
    key: WhatsAppTriggerKey,
    field: K,
    value: AdminWhatsAppTriggerConfig[K]
  ) => {
    setTriggers((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      const saved = await saveAdminWhatsAppSettings(
        {
          adminAlertPhone: adminAlertPhone.trim(),
          triggers: Object.fromEntries(
            TRIGGER_META.map(({ key }) => [
              key,
              {
                enabled: triggers[key].enabled,
                templateName: triggers[key].templateName.trim(),
                languageCode: triggers[key].languageCode.trim() || 'en',
                manualApprovalStatus: triggers[key].manualApprovalStatus,
              },
            ])
          ) as Record<
            WhatsAppTriggerKey,
            {
              enabled: boolean;
              templateName: string;
              languageCode: string;
              manualApprovalStatus: ManualTemplateApprovalStatus;
            }
          >,
        },
        adminUser
      );
      setData(saved);
      setAdminAlertPhone(saved.adminAlertPhone || '');
      setTriggers(saved.triggers);
      onToast('WhatsApp Cloud API template settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save WhatsApp settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWebhookUrl = async () => {
    if (!data?.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(data.webhookUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onToast('Copy failed — select and copy the URL manually.');
    }
  };

  const configChecks = [
    { label: 'Access Token', ok: Boolean(data?.config.checks.accessToken) },
    { label: 'Phone Number ID', ok: Boolean(data?.config.checks.phoneNumberId) },
    { label: 'Business Account (WABA) ID', ok: Boolean(data?.config.checks.wabaId) },
    { label: 'Webhook Verify Token', ok: Boolean(data?.config.checks.webhookVerifyToken) },
    { label: 'App Secret (Signature)', ok: Boolean(data?.config.checks.appSecret) },
  ];

  return (
    <div className="rounded-2xl border border-emerald-500/35 bg-card p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
            <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-400" />
            WhatsApp Cloud API Notifications (Meta)
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Server-side template alerts only. Existing customer{' '}
            <code className="font-mono">wa.me</code> order links remain untouched and continue to
            work normally.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${
                data.config.configured
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {data.config.configured ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <XCircle className="size-3.5" />
              )}
              API Configured: {data.config.configured ? 'Yes' : 'No'}
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadSettings()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Checking server configuration...
        </div>
      ) : (
        <>
          {/* Server Environment Readiness (Yes/No ONLY — never displays tokens/secrets) */}
          <div className="rounded-xl border border-border bg-background/60 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                Server Environment Status (Secrets stay server-side only)
              </p>
              <span className="text-[11px] text-muted-foreground">
                Fails closed if any credential is missing
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {configChecks.map((item) => (
                <div
                  key={item.label}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-bold ${
                    item.ok
                      ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
                      : 'border-border bg-muted/30 text-muted-foreground'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="shrink-0">{item.ok ? 'Yes' : 'No'}</span>
                </div>
              ))}
            </div>

            <div className="grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <p className="text-[11px] font-bold text-muted-foreground">Meta Webhook Callback URL</p>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                    {data?.webhookUrl || '/api/whatsapp/webhook'}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyWebhookUrl()}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted"
                  >
                    {copiedUrl ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                    {copiedUrl ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold text-muted-foreground">Last Webhook Received</p>
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Clock className="size-3.5 text-muted-foreground shrink-0" />
                  {formatDateTime(data?.lastWebhookAtIso)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  STOP opt-outs recorded: <strong>{data?.optOutCount ?? 0}</strong>
                </p>
              </div>
            </div>
          </div>

          {/* Admin Alert Recipient Phone */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wa-admin-alert-phone"
                className="mb-1 block text-xs font-bold text-foreground"
              >
                Admin Alert WhatsApp Number (India E.164)
              </label>
              <input
                id="wa-admin-alert-phone"
                type="tel"
                value={adminAlertPhone}
                onChange={(e) => setAdminAlertPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Receives &ldquo;Admin alert on new listing&rdquo; notifications when that template is
                enabled &amp; approved.
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/25 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">Strict Guardrails Active</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Only Indian mobile numbers (+91) are accepted.</li>
                <li>Templates send only when enabled AND manually marked &ldquo;Approved in Meta&rdquo;.</li>
                <li>Any recipient who replies <strong>STOP</strong> is automatically blocked.</li>
              </ul>
            </div>
          </div>

          {/* Manual Template Names & Approval Statuses (Never Invented) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-extrabold text-foreground">
                Approved Template Registry (5 Allowed Triggers Only)
              </h5>
              <span className="text-[11px] text-muted-foreground">
                Enter exact Meta template names and update approval status manually after Meta reviews
                them.
              </span>
            </div>

            <div className="space-y-2.5">
              {TRIGGER_META.map((item) => {
                const cfg = triggers[item.key];
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-foreground">
                          <input
                            type="checkbox"
                            checked={cfg.enabled}
                            onChange={(e) => updateTriggerField(item.key, 'enabled', e.target.checked)}
                            className="size-4 accent-[#16a34a]"
                          />
                          {item.title}
                        </label>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{item.description}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          Variables: {item.paramsHint}
                        </p>
                      </div>

                      {cfg.lastMetaStatusEvent && (
                        <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                          Meta webhook: {cfg.lastMetaStatusEvent}
                        </span>
                      )}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                          Meta Template Name
                        </label>
                        <input
                          type="text"
                          value={cfg.templateName}
                          onChange={(e) =>
                            updateTriggerField(item.key, 'templateName', e.target.value)
                          }
                          placeholder={item.placeholder}
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                          Language Code
                        </label>
                        <input
                          type="text"
                          value={cfg.languageCode}
                          onChange={(e) =>
                            updateTriggerField(item.key, 'languageCode', e.target.value)
                          }
                          placeholder="en"
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                          Manual Approval Status
                        </label>
                        <select
                          value={cfg.manualApprovalStatus}
                          onChange={(e) =>
                            updateTriggerField(
                              item.key,
                              'manualApprovalStatus',
                              e.target.value as ManualTemplateApprovalStatus
                            )
                          }
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                        >
                          {APPROVAL_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Minimal Non-Secret Activity Log Toggle */}
          <div className="rounded-xl border border-border bg-muted/20 p-3">
            <button
              type="button"
              onClick={() => setShowLogs((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-bold text-foreground"
            >
              <span>
                Recent Minimal Activity ({data?.recentWebhookEvents.length ?? 0} webhook events ·{' '}
                {data?.recentSendAudit.length ?? 0} send logs)
              </span>
              <span className="text-[11px] text-brand">{showLogs ? 'Hide' : 'Show'}</span>
            </button>

            {showLogs && (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-muted-foreground">
                    Webhook Events (No message text stored)
                  </p>
                  {data && data.recentWebhookEvents.length > 0 ? (
                    <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                      {data.recentWebhookEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-mono text-foreground">
                            {ev.kind}
                            {ev.status ? `:${ev.status}` : ''}
                            {ev.templateEvent ? `:${ev.templateEvent}` : ''}
                            {ev.optOutAction ? ` (${ev.optOutAction})` : ''}
                            {ev.fromLast4 ? ` · ••••${ev.fromLast4}` : ''}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {formatDateTime(ev.receivedAtIso)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">No webhook events yet.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-muted-foreground">
                    Send Audit Log (No parameter bodies or tokens stored)
                  </p>
                  {data && data.recentSendAudit.length > 0 ? (
                    <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                      {data.recentSendAudit.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-mono text-foreground">
                            {entry.ok ? 'OK' : `SKIP/ERR(${entry.reason || 'err'})`} ·{' '}
                            {entry.templateName || 'unset'} · ••••{entry.toLast4}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {formatDateTime(entry.sentAtIso)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">No template sends recorded yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save WhatsApp Settings
            </button>
          </div>
        </>
      )}
    </div>
  );
}
