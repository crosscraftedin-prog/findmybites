// Non-blocking, zero-dependency server-side alerts for FindMyBites admins.
// Supports any combination of:
//  - Telegram Bot (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID)
//  - Generic Webhook: Discord / Slack / Make / Zapier (ALERT_WEBHOOK_URL)
//  - Email via Resend (RESEND_API_KEY + ALERT_TO_EMAIL + optional ALERT_FROM_EMAIL)
// Never throws or blocks user requests; all endpoints come strictly from server env vars.

export type AdminAlertKind =
  | 'new_quote_lead'
  | 'lead_whatsapp_send_failed'
  | 'lead_no_baker_accepted'
  | 'new_booking'
  | 'new_direct_order'
  | 'new_event_request'
  | 'new_vendor_listing'
  | 'store_claimed'
  | 'client_error';

export interface AdminAlertPayload {
  kind: AdminAlertKind;
  title: string;
  lines: string[];
  url?: string;
  emailOnly?: boolean;
}

const ALERT_TIMEOUT_MS = 4000;

function safeTrim(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ALERT_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      console.warn(`[AdminAlert] Delivery returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(
      '[AdminAlert] Delivery skipped:',
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    clearTimeout(timer);
  }
}

let loggedMissingEmailOnce = false;
let loggedMissingChannelsOnce = false;

export async function sendAdminAlert(payload: AdminAlertPayload): Promise<void> {
  const telegramToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const telegramChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const webhookUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const alertToEmail =
    (process.env.ALERT_TO_EMAIL || '').trim() || (resendKey ? 'hello@findmybites.com' : '');
  const alertFromEmail =
    (process.env.ALERT_FROM_EMAIL || '').trim() || 'FindMyBites Alerts <onboarding@resend.dev>';

  if (payload.emailOnly) {
    if (!(resendKey && alertToEmail)) {
      if (!loggedMissingEmailOnce) {
        loggedMissingEmailOnce = true;
        console.info(
          '[AdminAlert] Optional Resend email alerts inactive (RESEND_API_KEY not set). Lead alerts remain recorded in Admin -> Leads.'
        );
      }
      return;
    }
  } else if (!webhookUrl && !(telegramToken && telegramChatId) && !(resendKey && alertToEmail)) {
    if (!loggedMissingChannelsOnce) {
      loggedMissingChannelsOnce = true;
      console.info(
        '[AdminAlert] Optional external alert channels inactive (set RESEND_API_KEY, TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID, or ALERT_WEBHOOK_URL to enable). Alerts remain visible in the Admin dashboard.'
      );
    }
    return;
  }

  const ADMIN_LEADS_URL = 'https://www.findmybites.com/?admin=leads';
  const title = safeTrim(payload.title, 160);
  const cleanLines = payload.lines.map((l) => safeTrim(l, 240)).filter(Boolean);
  const safeUrl =
    payload.url && /^https?:\/\//i.test(payload.url)
      ? safeTrim(payload.url, 300)
      : ADMIN_LEADS_URL;
  const sensitiveLine = `Open the admin dashboard for details: ${safeUrl}`;

  const plainText = [
    title,
    ...cleanLines.map((l) => `• ${l}`),
    sensitiveLine,
  ].join('\n');

  const tasks: Promise<void>[] = [];

  if (!payload.emailOnly && telegramToken && telegramChatId) {
    const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(telegramToken)}/sendMessage`;
    tasks.push(
      fetchWithTimeout(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text: plainText.slice(0, 3800),
          disable_web_page_preview: true,
        }),
      })
    );
  }

  if (!payload.emailOnly && webhookUrl && /^https:\/\//i.test(webhookUrl)) {
    tasks.push(
      fetchWithTimeout(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: payload.kind,
          title,
          details: [...cleanLines, sensitiveLine],
          url: safeUrl,
          timestamp: new Date().toISOString(),
          // Compatible with Discord ("content") and Slack/Make/Zapier ("text")
          content: plainText.slice(0, 1900),
          text: plainText.slice(0, 3500),
        }),
      })
    );
  }

  if (resendKey && alertToEmail) {
    const htmlList = cleanLines.map((l) => `<li>${escapeHtml(l)}</li>`).join('');
    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#111;">
        <h2 style="margin:0 0 12px;font-size:18px;">${escapeHtml(title)}</h2>
        <ul style="padding-left:18px;line-height:1.6;">${htmlList}</ul>
        <p style="margin-top:16px;font-size:13px;color:#444;"><a href="${escapeHtml(safeUrl)}" style="color:#ef6c22;font-weight:700;">Open the admin dashboard for details</a></p>
      </div>
    `;
    tasks.push(
      fetchWithTimeout('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: alertFromEmail,
          to: alertToEmail.split(',').map((e) => e.trim()).filter(Boolean),
          subject: `[FindMyBites] ${title}`,
          text: plainText,
          html: htmlBody,
        }),
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}
