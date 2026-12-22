import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Users,
  Workflow,
  XCircle,
} from 'lucide-react';
import {
  checkWabaAppSubscriptionInCloud,
  downloadAdminWhatsAppMarketingCsv,
  fetchAdminWhatsAppMarketingSegments,
  fetchAdminWhatsAppSettings,
  saveAdminWhatsAppSettings,
  sendAdminWhatsAppMarketingCampaign,
  signWhatsAppFlowPublicKeyInCloud,
  subscribeWabaToAppInCloud,
  type AdminWhatsAppMarketingSegments,
  type AdminWhatsAppMarketingTemplateConfig,
  type AdminWhatsAppSettingsData,
  type AdminWhatsAppTriggerConfig,
  type ManualTemplateApprovalStatus,
  type SignWhatsAppFlowKeyResult,
  type WabaSubscriptionResult,
  type WhatsAppMarketingTemplateKey,
  type WhatsAppTriggerKey,
} from '../services/firestoreService';

interface AdminWhatsAppSettingsCardProps {
  adminUser: User;
  onToast: (msg: string) => void;
}

const FINDMYBITES_SENDER_DIGITS = '917799874374';

function isFindMyBitesSenderInput(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return digits === FINDMYBITES_SENDER_DIGITS || digits === '7799874374' || digits === '07799874374';
}

const TRIGGER_META: Array<{
  key: WhatsAppTriggerKey;
  title: string;
  metaCategory: 'Utility' | 'Marketing';
  description: string;
  paramsHint: string;
  placeholder: string;
  pendingNote?: string;
}> = [
  {
    key: 'admin_new_listing',
    title: 'Admin alert on new listing',
    metaCategory: 'Utility',
    description: 'Notifies your personal Admin Alert WhatsApp number when a vendor submits a new storefront.',
    paramsHint: '{{1}} Store name · {{2}} Area & City · {{3}} Category · {{4}} Status',
    placeholder: 'admin_new_listing_alert',
  },
  {
    key: 'admin_new_lead',
    title: 'Admin copy on new lead & order (simultaneous)',
    metaCategory: 'Utility',
    description:
      'Sends an instant WhatsApp alert to your personal Admin Alert WhatsApp number (even during quiet hours) at the same time the vendor is notified.',
    paramsHint: '{{1}} Reference · {{2}} Vendor name · {{3}} Item & Locality · {{4}} Date needed',
    placeholder: 'admin_new_lead_copy',
    pendingNote:
      'Not yet submitted in Meta — create Utility template "admin_new_lead_copy" with body: "New FindMyBites enquiry {{1}} for {{2}}: {{3}} needed on {{4}}. Open Admin Leads to forward to a backup vendor." Leave disabled until Meta approves.',
  },
  {
    key: 'vendor_welcome',
    title: 'Vendor welcome on publish',
    metaCategory: 'Marketing',
    description: 'Sent when a storefront goes live (only if the vendor opted in). Approved in Meta as Marketing.',
    paramsHint: '{{1}} Store name · {{2}} Storefront URL',
    placeholder: 'vendor_welcome_published',
  },
  {
    key: 'vendor_new_order_or_lead',
    title: 'Vendor alert on direct order',
    metaCategory: 'Utility',
    description: 'Sent to opted-in vendors when a direct checkout order arrives.',
    paramsHint: '{{1}} Reference · {{2}} Item / Package · {{3}} Date needed',
    placeholder: 'vendor_new_order_alert',
  },
  {
    key: 'vendor_lead_request',
    title: 'Baker alert on new quote lead (auto-routed)',
    metaCategory: 'Utility',
    description: 'Sent automatically when a lead is saved or reassigned (paused 9pm–9am IST). Includes lead details + private Accept/Decline link.',
    paramsHint: '{{1}} Reference · {{2}} Item & Locality · {{3}} Date needed · {{4}} Private Accept/Decline link',
    placeholder: 'vendor_new_lead_request',
  },
  {
    key: 'vendor_lead_reminder',
    title: 'Baker 30-min lead reminder (auto-scheduled)',
    metaCategory: 'Utility',
    description: 'Sent automatically 30 active minutes after routing (paused 9pm–9am IST) if the baker has not responded.',
    paramsHint: '{{1}} Reference · {{2}} Item & Date · {{3}} Private Accept/Decline link',
    placeholder: 'vendor_lead_reminder_30m',
  },
  {
    key: 'customer_confirmation',
    title: 'Customer confirmation',
    metaCategory: 'Utility',
    description: 'Sent automatically to customers when a quote lead or direct order is saved.',
    paramsHint: '{{1}} Customer name · {{2}} Store / FindMyBites · {{3}} Reference',
    placeholder: 'customer_order_confirmation',
  },
  {
    key: 'customer_lead_accepted',
    title: 'Customer baker accepted + chat link',
    metaCategory: 'Utility',
    description: 'Sent automatically to the customer when a baker accepts their quote lead, with direct WhatsApp chat link.',
    paramsHint: '{{1}} Customer name · {{2}} Baker name · {{3}} Direct WhatsApp chat link',
    placeholder: 'customer_baker_accepted_chat',
  },
  {
    key: 'review_invite',
    title: 'Review invite after order / event date',
    metaCategory: 'Utility',
    description: 'Sent automatically after the event date for accepted quote leads or completed orders.',
    paramsHint: '{{1}} Customer name · {{2}} Store name · {{3}} Review link',
    placeholder: 'customer_review_invite',
  },
];

const MARKETING_META: Array<{
  key: WhatsAppMarketingTemplateKey;
  title: string;
  description: string;
  defaultBody: string;
  paramsHint: string;
}> = [
  {
    key: 'customer_cakes_offer',
    title: 'customer_cakes_offer',
    description: 'Manual-only campaign for customers who opted in to cake offers near them.',
    defaultBody:
      'Hi {{1}}, fresh cakes from home bakers near {{2}} are live on FindMyBites. See menus and order on WhatsApp: {{3}} Reply STOP to opt out.',
    paramsHint: '{{1}} Customer name · {{2}} Area · {{3}} Browse link',
  },
  {
    key: 'customer_event_services',
    title: 'customer_event_services',
    description: 'Manual-only campaign for customers who opted in to birthday & event services.',
    defaultBody:
      'Hi {{1}}, planning a birthday or event in {{2}}? Find cakes, catering and party services near you on FindMyBites: {{3}} Reply STOP to opt out.',
    paramsHint: '{{1}} Customer name · {{2}} Area · {{3}} Browse link',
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
  const [segments, setSegments] = useState<AdminWhatsAppMarketingSegments | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedFlowUrl, setCopiedFlowUrl] = useState(false);
  const [copiedFlowJson, setCopiedFlowJson] = useState(false);
  const [showLogs, setShowLogs] = useState(true);

  const [adminAlertPhone, setAdminAlertPhone] = useState('');
  const [triggers, setTriggers] = useState<Record<WhatsAppTriggerKey, AdminWhatsAppTriggerConfig>>(
    () => ({
      admin_new_listing: {
        enabled: true,
        templateName: 'admin_new_listing_alert',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      admin_new_lead: {
        enabled: false,
        templateName: 'admin_new_lead_copy',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      vendor_welcome: {
        enabled: true,
        templateName: 'vendor_welcome_published',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      vendor_new_order_or_lead: {
        enabled: true,
        templateName: 'vendor_new_order_alert',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      vendor_lead_request: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      vendor_lead_reminder: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      customer_confirmation: {
        enabled: true,
        templateName: 'customer_order_confirmation',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
      customer_lead_accepted: {
        enabled: false,
        templateName: '',
        languageCode: 'en',
        manualApprovalStatus: 'not_submitted',
      },
      review_invite: {
        enabled: true,
        templateName: 'customer_review_invite',
        languageCode: 'en',
        manualApprovalStatus: 'approved',
      },
    })
  );

  const [marketingTemplates, setMarketingTemplates] = useState<
    Record<WhatsAppMarketingTemplateKey, AdminWhatsAppMarketingTemplateConfig>
  >(() => ({
    customer_cakes_offer: {
      templateName: 'customer_cakes_offer',
      languageCode: 'en',
      manualApprovalStatus: 'not_submitted',
      bodyText: MARKETING_META[0].defaultBody,
    },
    customer_event_services: {
      templateName: 'customer_event_services',
      languageCode: 'en',
      manualApprovalStatus: 'not_submitted',
      bodyText: MARKETING_META[1].defaultBody,
    },
  }));

  // Manual marketing campaign controls (explicit confirmation required, zero automatic blasts)
  const [campaignTemplate, setCampaignTemplate] =
    useState<WhatsAppMarketingTemplateKey>('customer_cakes_offer');
  const [campaignArea, setCampaignArea] = useState('all');
  const [campaignCategory, setCampaignCategory] = useState('all');
  const [campaignBrowseUrl, setCampaignBrowseUrl] = useState('https://www.findmybites.com/');
  const [campaignConfirmStep, setCampaignConfirmStep] = useState(false);
  const [sendingCampaign, setSendingCampaign] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [campaignResultMsg, setCampaignResultMsg] = useState<string | null>(null);
  const [signingPublicKey, setSigningPublicKey] = useState(false);
  const [signKeyResult, setSignKeyResult] = useState<SignWhatsAppFlowKeyResult | null>(null);
  const [wabaSubLoading, setWabaSubLoading] = useState<'check' | 'subscribe' | null>(null);
  const [wabaSubResult, setWabaSubResult] = useState<WabaSubscriptionResult | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [res, segs] = await Promise.all([
        fetchAdminWhatsAppSettings(adminUser),
        fetchAdminWhatsAppMarketingSegments(adminUser, {
          area: campaignArea,
          category: campaignCategory,
        }).catch(() => null),
      ]);
      setData(res);
      setAdminAlertPhone(res.adminAlertPhone || '');
      setTriggers((prev) => ({ ...prev, ...res.triggers }));
      if (res.marketingTemplates) {
        setMarketingTemplates(res.marketingTemplates);
      }
      if (segs) setSegments(segs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load WhatsApp Cloud API settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminUser, campaignArea, campaignCategory]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Refresh matched recipient count whenever Area/Category filter changes
  useEffect(() => {
    setCampaignConfirmStep(false);
    setCampaignResultMsg(null);
    let cancelled = false;
    void fetchAdminWhatsAppMarketingSegments(adminUser, {
      area: campaignArea,
      category: campaignCategory,
    })
      .then((segs) => {
        if (!cancelled) setSegments(segs);
      })
      .catch(() => {
        // ignore transient refresh failure
      });
    return () => {
      cancelled = true;
    };
  }, [adminUser, campaignArea, campaignCategory]);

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

  const updateMarketingTemplateField = <K extends keyof AdminWhatsAppMarketingTemplateConfig>(
    key: WhatsAppMarketingTemplateKey,
    field: K,
    value: AdminWhatsAppMarketingTemplateConfig[K]
  ) => {
    setMarketingTemplates((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (isFindMyBitesSenderInput(adminAlertPhone)) {
      setErrorMsg(
        'Admin Alert WhatsApp number cannot be the FindMyBites sender number (+91 77998 74374). Enter your personal WhatsApp number instead.'
      );
      return;
    }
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
          marketingTemplates: {
            customer_cakes_offer: {
              languageCode: marketingTemplates.customer_cakes_offer.languageCode.trim() || 'en',
              manualApprovalStatus: marketingTemplates.customer_cakes_offer.manualApprovalStatus,
            },
            customer_event_services: {
              languageCode: marketingTemplates.customer_event_services.languageCode.trim() || 'en',
              manualApprovalStatus: marketingTemplates.customer_event_services.manualApprovalStatus,
            },
          },
        },
        adminUser
      );
      setData(saved);
      setAdminAlertPhone(saved.adminAlertPhone || '');
      setTriggers((prev) => ({ ...prev, ...saved.triggers }));
      if (saved.marketingTemplates) {
        setMarketingTemplates(saved.marketingTemplates);
      }
      onToast('WhatsApp Cloud API & Marketing template settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save WhatsApp settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyText = async (
    text: string,
    setFlag: (val: boolean) => void,
    fallbackMsg: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      onToast(fallbackMsg);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setErrorMsg(null);
    try {
      const csv = await downloadAdminWhatsAppMarketingCsv(adminUser);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `findmybites-whatsapp-marketing-optins-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast('Exported opted-in marketing list (CSV).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  const selectedMarketingTpl = marketingTemplates[campaignTemplate];
  const isSelectedTemplateApproved = selectedMarketingTpl?.manualApprovalStatus === 'approved';
  const matchedRecipients = segments?.filteredCount ?? 0;

  const handleConfirmSendCampaign = async () => {
    if (!isSelectedTemplateApproved || matchedRecipients <= 0) return;
    setSendingCampaign(true);
    setErrorMsg(null);
    setCampaignResultMsg(null);
    try {
      const res = await sendAdminWhatsAppMarketingCampaign(
        {
          templateKey: campaignTemplate,
          area: campaignArea === 'all' ? undefined : campaignArea,
          category: campaignCategory === 'all' ? undefined : campaignCategory,
          browseUrl: campaignBrowseUrl.trim() || undefined,
          confirmedRecipientCount: matchedRecipients,
        },
        adminUser
      );
      setCampaignConfirmStep(false);
      if (res.ok) {
        const msg = `Campaign sent: ${res.sentCount}/${res.matchedCount} delivered (${res.failedCount} failed).`;
        setCampaignResultMsg(msg);
        onToast(msg);
      } else {
        setErrorMsg(res.error || 'Campaign send was blocked.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send marketing campaign.');
    } finally {
      setSendingCampaign(false);
    }
  };

  const handleSignFlowPublicKey = async () => {
    setSigningPublicKey(true);
    setSignKeyResult(null);
    setErrorMsg(null);
    try {
      const res = await signWhatsAppFlowPublicKeyInCloud(adminUser);
      setSignKeyResult(res);
      if (res.ok) {
        onToast(`Flow public key signed (${res.signatureStatus || 'VALID'}).`);
      }
    } catch (err) {
      setSignKeyResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to sign Flow public key.',
      });
    } finally {
      setSigningPublicKey(false);
    }
  };

  const handleWabaSubscription = async (mode: 'check' | 'subscribe') => {
    setWabaSubLoading(mode);
    setErrorMsg(null);
    try {
      const res =
        mode === 'subscribe'
          ? await subscribeWabaToAppInCloud(adminUser)
          : await checkWabaAppSubscriptionInCloud(adminUser);
      setWabaSubResult(res);
      if (res.ok) {
        if (mode === 'subscribe') {
          onToast(
            res.alreadySubscribed
              ? `WABA already subscribed to app (••••${res.targetAppIdSuffix || '0805'}).`
              : res.targetAppSubscribed
                ? `WABA subscribed to app (••••${res.targetAppIdSuffix || '0805'}).`
                : 'WABA subscription call finished — inspect app list below.'
          );
        } else {
          onToast(
            res.targetAppSubscribed
              ? `WABA is subscribed to app (••••${res.targetAppIdSuffix || '0805'}).`
              : `App (••••${res.targetAppIdSuffix || '0805'}) is NOT in WABA subscribed_apps yet.`
          );
        }
      }
    } catch (err) {
      setWabaSubResult({
        ok: false,
        mode,
        error: err instanceof Error ? err.message : 'Failed to check/subscribe WABA.',
      });
    } finally {
      setWabaSubLoading(null);
    }
  };

  const configChecks = [
    { label: 'Access Token', ok: Boolean(data?.config.checks.accessToken) },
    { label: 'Phone Number ID', ok: Boolean(data?.config.checks.phoneNumberId) },
    { label: 'Business Account (WABA) ID', ok: Boolean(data?.config.checks.wabaId) },
    { label: 'Webhook Verify Token', ok: Boolean(data?.config.checks.webhookVerifyToken) },
    { label: 'App Secret (Signature)', ok: Boolean(data?.config.checks.appSecret) },
  ];

  const flowChecks = [
    { label: 'Flow Private Key', ok: Boolean(data?.flowConfig?.privateKeyConfigured) },
    { label: 'Flow Public Key', ok: Boolean(data?.flowConfig?.publicKeyConfigured) },
    { label: 'App Secret (Signature)', ok: Boolean(data?.flowConfig?.appSecretConfigured) },
    { label: 'Published Flow ID', ok: Boolean(data?.flowConfig?.flowIdConfigured) },
  ];

  return (
    <div className="rounded-2xl border border-emerald-500/35 bg-card p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
            <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-400" />
            WhatsApp Cloud API, Vendor Flow &amp; Marketing Opt-Ins (Meta)
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Server-side template alerts, encrypted WhatsApp Flow vendor onboarding, and manual-only
            opted-in campaigns. Existing customer <code className="font-mono">wa.me</code> order
            links remain untouched.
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
                <p className="text-[11px] font-bold text-muted-foreground">
                  Meta Webhook Callback URL
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                    {data?.webhookUrl || '/api/whatsapp/webhook'}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      data?.webhookUrl &&
                      void handleCopyText(
                        data.webhookUrl,
                        setCopiedUrl,
                        'Copy failed — select and copy the URL manually.'
                      )
                    }
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted"
                  >
                    {copiedUrl ? (
                      <Check className="size-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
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
                {data?.lastWebhookKind && (
                  <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                    Type: <strong className="text-foreground">{data.lastWebhookKind}</strong>
                    {data.lastWebhookField ? ` (${data.lastWebhookField})` : ''}
                  </p>
                )}
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  STOP opt-outs recorded: <strong>{data?.optOutCount ?? 0}</strong>
                </p>
              </div>
            </div>

            {/* WABA -> Meta App Webhook Subscription (subscribed_apps + webhook_configuration) */}
            <div className="space-y-2.5 border-t border-border/70 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    WABA Webhook Subscription (subscribed_apps)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Links your WABA to Meta App (••••0805) so Meta delivers live{' '}
                    <code className="font-mono">messages</code> webhooks, and checks phone callback
                    overrides.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={wabaSubLoading !== null}
                    onClick={() => void handleWabaSubscription('check')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {wabaSubLoading === 'check' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3.5" />
                    )}
                    {wabaSubLoading === 'check' ? 'Checking…' : 'Check WABA Status'}
                  </button>
                  <button
                    type="button"
                    disabled={wabaSubLoading !== null}
                    onClick={() => void handleWabaSubscription('subscribe')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                  >
                    {wabaSubLoading === 'subscribe' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}
                    {wabaSubLoading === 'subscribe' ? 'Subscribing…' : 'Subscribe WABA to App'}
                  </button>
                </div>
              </div>

              {wabaSubResult && (
                <div
                  className={`space-y-2 rounded-lg border px-3 py-2.5 text-xs ${
                    wabaSubResult.ok && wabaSubResult.targetAppSubscribed
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : wabaSubResult.ok
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  <div className="flex items-start gap-2 font-semibold">
                    {wabaSubResult.ok && wabaSubResult.targetAppSubscribed ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span>
                      {wabaSubResult.ok
                        ? wabaSubResult.targetAppSubscribed
                          ? wabaSubResult.postPerformed
                            ? `Subscribed — App (••••${wabaSubResult.targetAppIdSuffix || '0805'}) confirmed in WABA subscribed_apps.`
                            : `Already subscribed — App (••••${wabaSubResult.targetAppIdSuffix || '0805'}) is in WABA subscribed_apps (no duplicate POST).`
                          : `Not subscribed yet — App (••••${wabaSubResult.targetAppIdSuffix || '0805'}) not found in WABA subscribed_apps.`
                        : wabaSubResult.error || 'WABA subscription request failed.'}
                    </span>
                  </div>

                  {Array.isArray(wabaSubResult.subscribedApps) && (
                    <div className="pl-6 font-mono text-[11px]">
                      <span className="font-bold">Subscribed apps ({wabaSubResult.subscribedApps.length}):</span>{' '}
                      {wabaSubResult.subscribedApps.length > 0
                        ? wabaSubResult.subscribedApps
                            .map((a) => `${a.name} (ID: ${a.id})`)
                            .join(', ')
                        : 'None'}
                    </div>
                  )}

                  {wabaSubResult.webhookConfiguration && (
                    <div className="pl-6 font-mono text-[11px] space-y-0.5">
                      <div>
                        Phone webhook override:{' '}
                        <strong>
                          {wabaSubResult.webhookConfiguration.checked
                            ? wabaSubResult.webhookConfiguration.hasAlternateCallbackOverride
                              ? 'YES (alternate override exists)'
                              : 'No alternate override'
                            : 'Check failed'}
                        </strong>
                      </div>
                      {wabaSubResult.webhookConfiguration.phoneNumberOverrideUrl && (
                        <div>
                          phone_number override: {wabaSubResult.webhookConfiguration.phoneNumberOverrideUrl}
                        </div>
                      )}
                      {wabaSubResult.webhookConfiguration.wabaOverrideUrl && (
                        <div>
                          waba override: {wabaSubResult.webhookConfiguration.wabaOverrideUrl}
                        </div>
                      )}
                      {wabaSubResult.webhookConfiguration.applicationCallbackUrl && (
                        <div>
                          application callback: {wabaSubResult.webhookConfiguration.applicationCallbackUrl}
                        </div>
                      )}
                      {wabaSubResult.webhookConfiguration.metaError?.message && (
                        <div>
                          webhook_configuration error: {wabaSubResult.webhookConfiguration.metaError.message}
                        </div>
                      )}
                    </div>
                  )}

                  {wabaSubResult.metaError && (
                    <div className="grid gap-x-4 gap-y-0.5 pl-6 font-mono text-[11px] opacity-90 sm:grid-cols-2">
                      {wabaSubResult.metaError.message && (
                        <div className="sm:col-span-2">message: {wabaSubResult.metaError.message}</div>
                      )}
                      {wabaSubResult.metaError.type && (
                        <div>type: {wabaSubResult.metaError.type}</div>
                      )}
                      {wabaSubResult.metaError.code !== undefined && (
                        <div>code: {String(wabaSubResult.metaError.code)}</div>
                      )}
                      {wabaSubResult.metaError.error_subcode !== undefined && (
                        <div>error_subcode: {String(wabaSubResult.metaError.error_subcode)}</div>
                      )}
                      {wabaSubResult.metaError.details && (
                        <div className="sm:col-span-2">
                          error_data.details: {wabaSubResult.metaError.details}
                        </div>
                      )}
                      {wabaSubResult.metaError.fbtrace_id && (
                        <div className="sm:col-span-2">
                          fbtrace_id: {wabaSubResult.metaError.fbtrace_id}
                        </div>
                      )}
                    </div>
                  )}

                  {wabaSubResult.diagnostics && (
                    <div className="pl-6 font-mono text-[10px] opacity-80">
                      Request: {wabaSubResult.diagnostics.graphVersion} · WABA ••••
                      {wabaSubResult.diagnostics.wabaIdLast4} · Phone ••••
                      {wabaSubResult.diagnostics.phoneIdLast4}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* WhatsApp Flow Vendor Sign-Up Endpoint Status */}
          <div className="rounded-xl border border-border bg-background/60 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <Workflow className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                WhatsApp Flow Vendor Sign-Up Endpoint
              </p>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                  data?.flowConfig?.ready
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                }`}
              >
                Flow Endpoint Ready: {data?.flowConfig?.ready ? 'Yes' : 'No'}
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {flowChecks.map((item) => (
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

            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                {data?.flowConfig?.flowEndpointUrl || '/api/whatsapp/flow'}
              </code>
              <button
                type="button"
                onClick={() =>
                  data?.flowConfig?.flowEndpointUrl &&
                  void handleCopyText(
                    data.flowConfig.flowEndpointUrl,
                    setCopiedFlowUrl,
                    'Copy failed — copy the Flow endpoint URL manually.'
                  )
                }
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted"
              >
                {copiedFlowUrl ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedFlowUrl ? 'Copied URL' : 'Copy Endpoint'}
              </button>
              {data?.flowJson && (
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      JSON.stringify(data.flowJson, null, 2),
                      setCopiedFlowJson,
                      'Copy failed — try again.'
                    )
                  }
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  {copiedFlowJson ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copiedFlowJson ? 'Copied Flow JSON' : 'Copy Meta Flow JSON'}
                </button>
              )}
              <button
                type="button"
                disabled={signingPublicKey}
                onClick={() => void handleSignFlowPublicKey()}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-extrabold text-sky-800 hover:bg-sky-500/20 disabled:opacity-50 dark:text-sky-300"
              >
                {signingPublicKey ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <KeyRound className="size-3.5" />
                )}
                {signingPublicKey ? 'Signing…' : 'Sign Flow public key'}
              </button>
            </div>

            {data?.flowConfig?.publicKeyMeta && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border/70 bg-muted/25 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
                <span>
                  Phone ID: <strong className="text-foreground">••••{data.flowConfig.publicKeyMeta.phoneIdLast4}</strong>
                </span>
                <span>
                  PEM valid:{' '}
                  <strong
                    className={
                      data.flowConfig.publicKeyMeta.pemValid
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }
                  >
                    {data.flowConfig.publicKeyMeta.pemValid ? 'Yes (RSA-2048)' : 'No'}
                  </strong>
                </span>
                <span>
                  Length: <strong className="text-foreground">{data.flowConfig.publicKeyMeta.keyLength} chars</strong>
                </span>
                {data.flowConfig.publicKeyMeta.keyFingerprint && (
                  <span>
                    Fingerprint: <strong className="text-foreground">{data.flowConfig.publicKeyMeta.keyFingerprint}</strong>
                  </span>
                )}
              </div>
            )}

            {signKeyResult && (
              <div
                className={`space-y-1.5 rounded-lg border px-3 py-2 text-xs ${
                  signKeyResult.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                }`}
              >
                <div className="flex items-start gap-2 font-semibold">
                  {signKeyResult.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span>
                    {signKeyResult.ok
                      ? `Success — business_public_key_signature_status: ${signKeyResult.signatureStatus || 'VALID'}`
                      : signKeyResult.error || 'Failed to sign Flow public key.'}
                  </span>
                </div>
                {signKeyResult.metaError && (
                  <div className="grid gap-x-4 gap-y-0.5 pl-6 font-mono text-[11px] opacity-90 sm:grid-cols-2">
                    {signKeyResult.metaError.message && (
                      <div className="sm:col-span-2">message: {signKeyResult.metaError.message}</div>
                    )}
                    {signKeyResult.metaError.type && (
                      <div>type: {signKeyResult.metaError.type}</div>
                    )}
                    {signKeyResult.metaError.code !== undefined && (
                      <div>code: {String(signKeyResult.metaError.code)}</div>
                    )}
                    {signKeyResult.metaError.error_subcode !== undefined && (
                      <div>error_subcode: {String(signKeyResult.metaError.error_subcode)}</div>
                    )}
                    {signKeyResult.metaError.details && (
                      <div className="sm:col-span-2">
                        error_data.details: {signKeyResult.metaError.details}
                      </div>
                    )}
                    {signKeyResult.metaError.fbtrace_id && (
                      <div className="sm:col-span-2">
                        fbtrace_id: {signKeyResult.metaError.fbtrace_id}
                      </div>
                    )}
                  </div>
                )}
                {signKeyResult.diagnostics && (
                  <div className="pl-6 font-mono text-[10px] opacity-80">
                    Request: {signKeyResult.diagnostics.graphVersion} · Phone ••••
                    {signKeyResult.diagnostics.phoneIdLast4} · keyLen={signKeyResult.diagnostics.keyLength} ·
                    pemValid={signKeyResult.diagnostics.pemValid ? 'yes' : 'no'}
                    {signKeyResult.diagnostics.keyFingerprint
                      ? ` · ${signKeyResult.diagnostics.keyFingerprint}`
                      : ''}
                  </div>
                )}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Vendors who complete the Flow are saved as <strong>Pending Review</strong> (never
              auto-published) and appear under <strong>Approvals &amp; Stores</strong> with a
              WhatsApp Flow badge, opt-ins, and completeness checks. Keywords{' '}
              <code className="font-mono">LIST / JOIN / BAKERY</code> launch the Flow;{' '}
              <code className="font-mono">CAKE / ORDER / EVENT</code> replies with browse help +
              Yes/No marketing opt-in buttons.
            </p>
          </div>

          {/* Admin Alert Recipient Phone */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wa-admin-alert-phone"
                className="mb-1 block text-xs font-bold text-foreground"
              >
                Admin Alert WhatsApp Number (Personal India E.164 — Required for Admin Alerts)
              </label>
              <input
                id="wa-admin-alert-phone"
                type="tel"
                value={adminAlertPhone}
                onChange={(e) => setAdminAlertPhone(e.target.value)}
                placeholder="Enter your personal +91 WhatsApp number"
                className={`w-full rounded-xl border bg-background px-3 py-2 font-mono text-xs text-foreground focus:outline-none ${
                  isFindMyBitesSenderInput(adminAlertPhone)
                    ? 'border-rose-500 focus:border-rose-500'
                    : 'border-border focus:border-brand'
                }`}
              />
              {isFindMyBitesSenderInput(adminAlertPhone) ? (
                <p className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  Do not use FindMyBites sender (+91 77998 74374) as recipient. Enter Josh&apos;s
                  personal WhatsApp number instead.
                </p>
              ) : !adminAlertPhone.trim() ? (
                <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Enter your personal WhatsApp number (+91...) and click Save to start receiving
                  admin listing &amp; lead alerts. Never use +91 77998 74374.
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Receives &ldquo;Admin alert on new listing&rdquo; and simultaneous &ldquo;Admin
                  copy on new lead &amp; order&rdquo; WhatsApp alerts when enabled &amp; approved.
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/25 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">Strict Guardrails Active</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Only Indian mobile numbers (+91) are accepted; sender +91 77998 74374 is blocked as recipient.</li>
                <li>
                  Templates send only when manually marked &ldquo;Approved in Meta&rdquo;.
                </li>
                <li>
                  Any recipient who replies <strong>STOP</strong> is automatically blocked from all
                  utility &amp; marketing messages.
                </li>
              </ul>
            </div>
          </div>

          {/* Manual Template Names & Approval Statuses */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-extrabold text-foreground">
                Utility Template Registry ({TRIGGER_META.length} Triggers · 5 Meta-Approved Active)
              </h5>
              <span className="text-[11px] text-muted-foreground">
                5 Meta-verified templates are prefilled; admin_new_lead_copy stays disabled until Meta approves it.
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
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-foreground">
                            <input
                              type="checkbox"
                              checked={cfg.enabled}
                              onChange={(e) =>
                                updateTriggerField(item.key, 'enabled', e.target.checked)
                              }
                              className="size-4 accent-[#16a34a]"
                            />
                            {item.title}
                          </label>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              item.metaCategory === 'Marketing'
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                            }`}
                          >
                            {item.metaCategory}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.description}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          Variables: {item.paramsHint}
                        </p>
                        {item.pendingNote && cfg.manualApprovalStatus !== 'approved' && (
                          <p className="mt-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                            {item.pendingNote}
                          </p>
                        )}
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

          {/* Prepared Marketing Templates (2, Manual-Only, Not Submitted by Default) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <Megaphone className="size-3.5 text-brand" />
                Prepared Marketing Templates (Manual Send Only · No Automatic Blasts)
              </h5>
              <span className="text-[11px] text-muted-foreground">
                Defaults to Not submitted until you submit &amp; get approval in Meta
              </span>
            </div>

            <div className="space-y-2.5">
              {MARKETING_META.map((item) => {
                const cfg = marketingTemplates[item.key];
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-extrabold text-foreground">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.description}
                        </p>
                      </div>
                      {cfg.lastMetaStatusEvent && (
                        <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                          Meta webhook: {cfg.lastMetaStatusEvent}
                        </span>
                      )}
                    </div>

                    <p className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
                      {cfg.bodyText || item.defaultBody}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      Variables: {item.paramsHint}
                    </p>

                    <div className="grid gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                          Language Code
                        </label>
                        <input
                          type="text"
                          value={cfg.languageCode}
                          onChange={(e) =>
                            updateMarketingTemplateField(item.key, 'languageCode', e.target.value)
                          }
                          placeholder="en"
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-8">
                        <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                          Manual Approval Status
                        </label>
                        <select
                          value={cfg.manualApprovalStatus}
                          onChange={(e) =>
                            updateMarketingTemplateField(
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

          {/* Save Templates Button */}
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

          {/* Customer Marketing Opt-In Segments, CSV Export & Manual Campaign Send */}
          <div className="rounded-xl border border-border bg-background/60 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                  <Users className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  Customer Marketing Opt-Ins (Admin-Only · Never Public API)
                </h5>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Active opted-in customers: <strong>{segments?.totalOptedInActive ?? 0}</strong> ·
                  Suppressed by STOP: <strong>{segments?.totalSuppressedByStop ?? 0}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={exportingCsv || (segments?.totalOptedInActive ?? 0) === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-extrabold text-foreground hover:bg-muted disabled:opacity-50"
              >
                {exportingCsv ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                Export Opted-In CSV
              </button>
            </div>

            {segments && (segments.byArea.length > 0 || segments.byCategory.length > 0) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                  <p className="text-[11px] font-extrabold text-foreground">Opt-Ins by Area</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {segments.byArea.slice(0, 12).map((item) => (
                      <span
                        key={item.area}
                        className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground"
                      >
                        {item.area}: <strong>{item.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                  <p className="text-[11px] font-extrabold text-foreground">Opt-Ins by Category</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {segments.byCategory.slice(0, 12).map((item) => (
                      <span
                        key={item.category}
                        className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground"
                      >
                        {item.category}: <strong>{item.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Manual-Only Campaign Composer with Explicit Recipient Count Confirmation */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
              <p className="text-xs font-extrabold text-foreground">
                Manual Campaign Send (Opted-In Recipients Only · Approved Template Required)
              </p>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                    Marketing Template
                  </label>
                  <select
                    value={campaignTemplate}
                    onChange={(e) => {
                      setCampaignTemplate(e.target.value as WhatsAppMarketingTemplateKey);
                      setCampaignConfirmStep(false);
                    }}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    <option value="customer_cakes_offer">customer_cakes_offer</option>
                    <option value="customer_event_services">customer_event_services</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                    Area Filter
                  </label>
                  <select
                    value={campaignArea}
                    onChange={(e) => setCampaignArea(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    <option value="all">All areas</option>
                    {(segments?.byArea || []).map((a) => (
                      <option key={a.area} value={a.area}>
                        {a.area} ({a.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                    Category Filter
                  </label>
                  <select
                    value={campaignCategory}
                    onChange={(e) => setCampaignCategory(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    <option value="all">All categories</option>
                    {(segments?.byCategory || []).map((c) => (
                      <option key={c.category} value={c.category}>
                        {c.category} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                  Browse Link ({'{{3}}'})
                </label>
                <input
                  type="url"
                  value={campaignBrowseUrl}
                  onChange={(e) => setCampaignBrowseUrl(e.target.value)}
                  placeholder="https://www.findmybites.com/"
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs text-muted-foreground">
                  Matched opted-in recipients (excluding STOP):{' '}
                  <strong className="text-foreground">{matchedRecipients}</strong>
                  {!isSelectedTemplateApproved && (
                    <span className="ml-2 text-amber-700 dark:text-amber-300">
                      (Save &amp; mark template &ldquo;Approved in Meta&rdquo; first)
                    </span>
                  )}
                </p>

                {!campaignConfirmStep ? (
                  <button
                    type="button"
                    disabled={!isSelectedTemplateApproved || matchedRecipients <= 0 || sendingCampaign}
                    onClick={() => setCampaignConfirmStep(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="size-3.5" />
                    Review Send ({matchedRecipients})
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingCampaign}
                      onClick={() => void handleConfirmSendCampaign()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {sendingCampaign ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Send className="size-3.5" />
                      )}
                      Confirm Send to {matchedRecipients} Opted-In Recipient
                      {matchedRecipients === 1 ? '' : 's'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCampaignConfirmStep(false)}
                      className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {campaignResultMsg && (
                <p className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {campaignResultMsg}
                </p>
              )}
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
                    Webhook Events (Type, keyword &amp; reply result · no message text stored)
                  </p>
                  {data && data.recentWebhookEvents.length > 0 ? (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {data.recentWebhookEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="space-y-0.5 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono font-semibold text-foreground">
                              {ev.kind}
                              {ev.webhookField ? `(${ev.webhookField})` : ''}
                              {ev.status ? `:${ev.status}` : ''}
                              {ev.templateEvent ? `:${ev.templateEvent}` : ''}
                              {ev.fromLast4 ? ` · ••••${ev.fromLast4}` : ''}
                              {ev.phoneNumberIdLast4 ? ` · pid••${ev.phoneNumberIdLast4}` : ''}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {formatDateTime(ev.receivedAtIso)}
                            </span>
                          </div>
                          {(ev.keywordMatched && ev.keywordMatched !== 'none') ||
                          ev.replyResult ||
                          ev.optOutAction ||
                          ev.replyErrorCode ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-muted-foreground">
                              {ev.keywordMatched && ev.keywordMatched !== 'none' && (
                                <span className="text-foreground">kw={ev.keywordMatched}</span>
                              )}
                              {ev.optOutAction && <span>({ev.optOutAction})</span>}
                              {ev.replyResult && (
                                <span
                                  className={
                                    ev.replyResult.startsWith('sent:')
                                      ? 'font-bold text-emerald-700 dark:text-emerald-300'
                                      : ev.replyResult.startsWith('error:')
                                        ? 'font-bold text-rose-700 dark:text-rose-300'
                                        : 'text-amber-700 dark:text-amber-300'
                                  }
                                >
                                  {ev.replyResult}
                                  {ev.replyHttpStatus ? ` [${ev.replyHttpStatus}]` : ''}
                                </span>
                              )}
                              {ev.replyErrorCode && (
                                <span className="text-rose-700 dark:text-rose-300">
                                  {ev.replyErrorCode}
                                </span>
                              )}
                              {ev.replyErrorMessage && (
                                <span className="truncate text-rose-700/90 dark:text-rose-300/90">
                                  {ev.replyErrorMessage}
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">No webhook events yet.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-muted-foreground">
                    Send Audit Log (Keyword replies &amp; templates · no bodies or tokens stored)
                  </p>
                  {data && data.recentSendAudit.length > 0 ? (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {data.recentSendAudit.map((entry) => (
                        <div
                          key={entry.id}
                          className="space-y-0.5 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate font-mono font-semibold ${
                                entry.ok
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {entry.ok ? 'OK' : `FAIL(${entry.reason || 'err'})`}
                              {entry.httpStatus ? ` [${entry.httpStatus}]` : ''} ·{' '}
                              {entry.templateName || 'unset'} · ••••{entry.toLast4}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {formatDateTime(entry.sentAtIso)}
                            </span>
                          </div>
                          {(entry.errorCode || entry.errorMessage || entry.fbtraceId) && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-rose-700/90 dark:text-rose-300/90">
                              {entry.errorCode && <span>{entry.errorCode}</span>}
                              {entry.errorMessage && (
                                <span className="truncate">{entry.errorMessage}</span>
                              )}
                              {entry.fbtraceId && (
                                <span className="text-muted-foreground">
                                  fbtrace={entry.fbtraceId}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      No sends recorded yet.
                    </p>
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
        </>
      )}
    </div>
  );
}
