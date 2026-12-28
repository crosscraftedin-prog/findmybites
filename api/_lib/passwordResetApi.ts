import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiRequest, ApiResponse, MicroRouter, RouteHandler } from './supabaseApi.ts';
import { checkServerlessRateLimit, extractClientIp, hashRateLimitKey } from './rateLimit.ts';
import { WHATSAPP_GRAPH_API_VERSION } from './whatsappCloudApi.ts';

const PASSWORD_RESET_STATE_ROW_ID = 'vendor_password_reset_state';
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes for self-service WhatsApp OTP
const ADMIN_OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes for admin-assisted WhatsApp OTP
const VERIFIED_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes to finish setting new password
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_STORED_CHALLENGES = 500;

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

interface StoredOtpChallenge {
  phone12: string;
  otpHash: string;
  nonce: string;
  expiresAtMs: number;
  attempts: number;
  lastSentAtMs: number;
  source: 'whatsapp_otp' | 'whatsapp_support_code' | 'admin_manual';
  verifiedNonce?: string;
  verifiedExpiresAtMs?: number;
  nextVersion?: number;
  targetAuthEmail?: string;
  consumedAtIso?: string;
}

interface StoredPhoneAuthAlias {
  version: number;
  authEmail: string;
  activeUid: string;
  previousUids: string[];
  updatedAtIso: string;
}

interface PasswordResetStoredState {
  version: number;
  challenges: Record<string, StoredOtpChallenge>;
  phoneAliases: Record<string, StoredPhoneAuthAlias>;
  updatedAtIso: string;
}

type DecodedUser = NonNullable<ApiRequest['user']>;

export interface PasswordResetRouteDeps {
  getSupabase: () => SupabaseClient;
  requireAuth: RouteHandler;
  requireAdmin: RouteHandler;
  isRootAdmin: (user: DecodedUser | undefined) => boolean;
  handleApiError: (res: ApiResponse, err: unknown, fallback: string) => void;
  recordAdminAuditLog: (
    supabase: SupabaseClient,
    actor: DecodedUser | undefined,
    entry: {
      action: string;
      targetType: string;
      targetId: string;
      targetLabel?: string;
      details?: string;
    }
  ) => Promise<void>;
}

let memoryState: PasswordResetStoredState = {
  version: 1,
  challenges: {},
  phoneAliases: {},
  updatedAtIso: new Date().toISOString(),
};

function getSigningSecret(): string {
  const envSecret = (
    process.env.WALLET_SESSION_SECRET ||
    process.env.LEAD_HASH_SECRET ||
    process.env.REVIEW_TOKEN_SECRET ||
    ''
  ).trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_SECRET;
}

export function normalizeIndianPhone10(raw: unknown): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  let ten = digits;
  if (ten.startsWith('91') && ten.length >= 12) {
    ten = ten.slice(2);
  }
  ten = ten.replace(/^0+/, '');
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return ten;
}

function phone10To12(phone10: string): string {
  return `91${phone10}`;
}

function phoneHashKey(phone12: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`pr-phone:${phone12}`)
    .digest('hex')
    .slice(0, 32);
}

function hashOtp(phone12: string, otp: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`pr-otp:${phone12}:${otp}`)
    .digest('hex');
}

function buildVersionedPhoneAuthEmail(phone12: string, version: number): string {
  if (version <= 1) return `v${phone12}@phone.findmybites.com`;
  return `v${phone12}.r${version}@phone.findmybites.com`;
}

function maskPhone10(phone10: string): string {
  return `+91 ••••••${phone10.slice(-4)}`;
}

interface ResetTokenPayload {
  p: string; // phone12
  v: number; // nextVersion
  e: string; // targetAuthEmail
  n: string; // verifiedNonce
  exp: number; // epoch ms
}

function signResetToken(payload: ResetTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`pr-token:${body}`)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyResetToken(rawToken: unknown): ResetTokenPayload | null {
  const token = String(rawToken || '').trim();
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`pr-token:${body}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<ResetTokenPayload>;
    if (
      typeof parsed.p !== 'string' ||
      !/^91[6-9]\d{9}$/.test(parsed.p) ||
      typeof parsed.v !== 'number' ||
      !Number.isInteger(parsed.v) ||
      parsed.v < 2 ||
      typeof parsed.e !== 'string' ||
      typeof parsed.n !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed as ResetTokenPayload;
  } catch {
    return null;
  }
}

function pruneChallenges(
  challenges: Record<string, StoredOtpChallenge>
): Record<string, StoredOtpChallenge> {
  const now = Date.now();
  const kept: Array<[string, StoredOtpChallenge]> = [];
  for (const [k, ch] of Object.entries(challenges || {})) {
    if (!ch || typeof ch !== 'object') continue;
    const maxExpiry = Math.max(ch.expiresAtMs || 0, ch.verifiedExpiresAtMs || 0);
    // Keep recently consumed records for 1 hour to guard against replays, prune older expired ones
    const graceMs = ch.consumedAtIso ? 60 * 60 * 1000 : 0;
    if (maxExpiry + graceMs > now) {
      kept.push([k, ch]);
    }
  }
  kept.sort((a, b) => (b[1].lastSentAtMs || 0) - (a[1].lastSentAtMs || 0));
  return Object.fromEntries(kept.slice(0, MAX_STORED_CHALLENGES));
}

async function loadResetState(supabase: SupabaseClient | null): Promise<PasswordResetStoredState> {
  if (!supabase) return memoryState;
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('site_keywords')
      .eq('id', PASSWORD_RESET_STATE_ROW_ID)
      .maybeSingle();
    if (!error && data && typeof data.site_keywords === 'string' && data.site_keywords.trim()) {
      const parsed = JSON.parse(data.site_keywords) as Partial<PasswordResetStoredState>;
      const hydrated: PasswordResetStoredState = {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        challenges: pruneChallenges(
          parsed.challenges && typeof parsed.challenges === 'object' ? parsed.challenges : {}
        ),
        phoneAliases:
          parsed.phoneAliases && typeof parsed.phoneAliases === 'object'
            ? parsed.phoneAliases
            : {},
        updatedAtIso:
          typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
      };
      memoryState = hydrated;
      return hydrated;
    }
  } catch (err) {
    console.warn('[PasswordReset] State load warning:', err instanceof Error ? err.message : err);
  }
  return memoryState;
}

async function saveResetState(
  supabase: SupabaseClient | null,
  state: PasswordResetStoredState
): Promise<void> {
  const next: PasswordResetStoredState = {
    version: 1,
    challenges: pruneChallenges(state.challenges),
    phoneAliases: state.phoneAliases,
    updatedAtIso: new Date().toISOString(),
  };
  memoryState = next;
  if (!supabase) return;
  const { error } = await supabase.from('site_settings').upsert(
    {
      id: PASSWORD_RESET_STATE_ROW_ID,
      site_title: 'Vendor Password Reset State',
      site_description: 'Server-side hashed WhatsApp OTP challenges and rotated phone auth aliases',
      require_vendor_approval: false,
      snowfall_enabled: false,
      promo_enabled: false,
      promo_text: '',
      promo_cta_label: '',
      site_keywords: JSON.stringify(next),
      updated_by: 'system',
      updated_at: next.updatedAtIso,
    },
    { onConflict: 'id' }
  );
  if (error) {
    throw new Error(`Could not persist password reset state: ${error.message}`);
  }
}

async function sendWhatsAppAuthOtp(
  phone10: string,
  otp: string
): Promise<{ ok: boolean; reason: string; error?: string }> {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (
    process.env.WHATSAPP_OTP_PHONE_NUMBER_ID ||
    process.env.WHATSAPP_PHONE_NUMBER_ID ||
    ''
  ).trim();
  const templateName = (process.env.WHATSAPP_OTP_TEMPLATE || 'findmybites_otp_auth').trim();

  if (!accessToken || !phoneNumberId || !templateName) {
    return {
      ok: false,
      reason: 'not_configured',
      error: 'WhatsApp Cloud API OTP template is not configured yet.',
    };
  }

  const graphUrl = `https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${encodeURIComponent(
    phoneNumberId
  )}/messages`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(graphUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: `91${phone10}`,
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: [{ type: 'text', text: otp }],
            },
            {
              type: 'button',
              sub_type: 'url',
              index: '0',
              parameters: [{ type: 'text', text: otp }],
            },
          ],
        },
      }),
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };
    if (!resp.ok) {
      return {
        ok: false,
        reason: 'meta_api_error',
        error: json.error?.message || `Meta WhatsApp HTTP ${resp.status}`,
      };
    }
    return { ok: true, reason: 'sent' };
  } catch (err) {
    return {
      ok: false,
      reason: 'network_error',
      error: err instanceof Error ? err.message : 'WhatsApp OTP request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

interface MatchedVendorAccount {
  vendorIds: string[];
  vendorNames: string[];
  oldOwnerUids: string[];
  hasPhoneProfile: boolean;
}

async function findMatchingVendorAccountsForPhone(
  supabase: SupabaseClient,
  phone10: string,
  phone12: string,
  existingAlias: StoredPhoneAuthAlias | undefined,
  isRootAdmin: (user: DecodedUser | undefined) => boolean
): Promise<MatchedVendorAccount> {
  const oldOwnerUidSet = new Set<string>();
  if (existingAlias?.activeUid) oldOwnerUidSet.add(existingAlias.activeUid);
  for (const prev of existingAlias?.previousUids || []) {
    if (prev) oldOwnerUidSet.add(prev);
  }

  // 1. Check user_profiles for any prior phone-auth account matching this 10-digit number
  let hasPhoneProfile = Boolean(existingAlias);
  try {
    const { data: profileRows } = await supabase
      .from('user_profiles')
      .select('uid, email')
      .ilike('email', `%${phone10}%@phone.findmybites.com`)
      .limit(20);
    const emailRe = new RegExp(`^v(?:91)?${phone10}(?:\\.r\\d+)?@phone\\.findmybites\\.com$`, 'i');
    for (const row of (profileRows || []) as Array<{ uid?: string; email?: string }>) {
      if (row.email && emailRe.test(row.email.trim()) && row.uid) {
        hasPhoneProfile = true;
        oldOwnerUidSet.add(row.uid);
      }
    }
  } catch {
    // Non-fatal if user_profiles query fails
  }

  // 2. Check vendors matching this phone number OR owned by one of the prior phone-auth UIDs
  const { data: vendorRows } = await supabase
    .from('vendors')
    .select('id, name, owner_id, whatsapp_number, claim_status')
    .limit(500);

  // Also load admin emails/uids indirectly via user_profiles to avoid hijacking admin-only draft stores
  const adminUidSet = new Set<string>();
  try {
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('uid, email')
      .limit(200);
    for (const p of (profiles || []) as Array<{ uid?: string; email?: string }>) {
      if (p.uid && p.email && isRootAdmin({ uid: p.uid, email: p.email })) {
        adminUidSet.add(p.uid);
      }
    }
  } catch {
    // Non-fatal
  }

  const vendorIds: string[] = [];
  const vendorNames: string[] = [];
  for (const row of (vendorRows || []) as Array<{
    id?: string;
    name?: string;
    owner_id?: string;
    whatsapp_number?: string;
    claim_status?: string;
  }>) {
    if (!row.id) continue;
    const ownerId = String(row.owner_id || '').trim();
    const waDigits = String(row.whatsapp_number || '').replace(/\D/g, '');
    const waLast10 = waDigits.slice(-10);

    const ownedByPreviousPhoneUid = Boolean(ownerId && oldOwnerUidSet.has(ownerId));
    const matchesVendorPhoneAndAlreadyOwnedByVendor =
      waLast10 === phone10 &&
      Boolean(ownerId) &&
      ownerId !== 'unclaimed-signup' &&
      ownerId !== 'platform' &&
      row.claim_status !== 'pending' &&
      !adminUidSet.has(ownerId);

    if (ownedByPreviousPhoneUid || matchesVendorPhoneAndAlreadyOwnedByVendor) {
      vendorIds.push(row.id);
      if (row.name) vendorNames.push(row.name);
      if (ownerId && !adminUidSet.has(ownerId)) {
        oldOwnerUidSet.add(ownerId);
      }
    }
  }

  return {
    vendorIds,
    vendorNames,
    oldOwnerUids: Array.from(oldOwnerUidSet),
    hasPhoneProfile,
  };
}

export function registerPasswordResetRoutes(
  router: MicroRouter,
  deps: PasswordResetRouteDeps
): void {
  const { getSupabase, requireAuth, requireAdmin, isRootAdmin, handleApiError, recordAdminAuditLog } =
    deps;

  // 1. Resolve active phone-login Firebase alias (supports rotated passwords after WhatsApp OTP reset)
  router.post('/auth/phone-login-alias', async (req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('phone-login-alias', clientIp),
        15 * 60,
        40
      );
      if (!ipRl.allowed) {
        res.setHeader?.('Retry-After', String(ipRl.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      }

      const phone10 = normalizeIndianPhone10(req.body?.phone);
      if (!phone10) {
        return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      }
      const phone12 = phone10To12(phone10);
      const state = await loadResetState(supabase);
      const alias = state.phoneAliases[phone12];
      return res.json({
        ok: true,
        version: alias ? alias.version : 1,
        authEmail: alias ? alias.authEmail : buildVersionedPhoneAuthEmail(phone12, 1),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not resolve phone login.');
    }
  });

  // 2. Request a 6-digit WhatsApp OTP for vendor password reset
  router.post('/auth/password-reset/request-otp', async (req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('pw-reset-req-ip', clientIp),
        15 * 60,
        10
      );
      if (!ipRl.allowed) {
        res.setHeader?.('Retry-After', String(ipRl.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many password reset requests. Please wait 15 minutes and try again.',
        });
      }

      const phone10 = normalizeIndianPhone10(req.body?.phone);
      if (!phone10) {
        return res
          .status(400)
          .json({ error: 'Please enter a valid 10-digit Indian WhatsApp mobile number.' });
      }
      const phone12 = phone10To12(phone10);
      const pKey = phoneHashKey(phone12);

      const phoneRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('pw-reset-req-phone', pKey),
        15 * 60,
        3
      );
      if (!phoneRl.allowed) {
        res.setHeader?.('Retry-After', String(phoneRl.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many OTP requests for this number. Please wait 15 minutes or message FindMyBites on WhatsApp.',
        });
      }

      const state = await loadResetState(supabase);
      const existing = state.challenges[pKey];
      if (existing && Date.now() - existing.lastSentAtMs < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.max(
          1,
          Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - existing.lastSentAtMs)) / 1000)
        );
        return res.status(429).json({
          error: `Please wait ${waitSec} seconds before requesting another OTP.`,
        });
      }

      // Verify this phone belongs to an existing vendor store or phone account (blocks WhatsApp OTP bombing)
      const matched = await findMatchingVendorAccountsForPhone(
        supabase,
        phone10,
        phone12,
        state.phoneAliases[phone12],
        isRootAdmin
      );

      if (matched.vendorIds.length === 0 && !matched.hasPhoneProfile) {
        return res.status(404).json({
          error:
            'No active Phone + Password store account matched this WhatsApp number. Double-check your 10-digit number, or try signing in with Email or Google.',
        });
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const nowMs = Date.now();
      const sendResult = await sendWhatsAppAuthOtp(phone10, otp);
      const deliveryMode: 'whatsapp_otp' | 'whatsapp_support_code' = sendResult.ok
        ? 'whatsapp_otp'
        : 'whatsapp_support_code';

      state.challenges[pKey] = {
        phone12,
        otpHash: hashOtp(phone12, otp),
        nonce: crypto.randomBytes(16).toString('hex'),
        expiresAtMs: nowMs + OTP_TTL_MS,
        attempts: 0,
        lastSentAtMs: nowMs,
        source: deliveryMode,
      };
      await saveResetState(supabase, state);

      await recordAdminAuditLog(supabase, undefined, {
        action: 'vendor_password_reset_otp_requested',
        targetType: 'vendor',
        targetId: matched.vendorIds[0] || `phone_${phone10.slice(-4)}`,
        details: `phone=••••${phone10.slice(-4)} · delivery=${deliveryMode} · stores=${matched.vendorIds.length}`,
      });

      return res.json({
        ok: true,
        deliveryMode,
        maskedPhone: maskPhone10(phone10),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        storeCount: matched.vendorIds.length,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not start password reset.');
    }
  });

  // 3. Verify 6-digit WhatsApp OTP and issue a short-lived single-use reset token
  router.post('/auth/password-reset/verify-otp', async (req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey('pw-reset-verify-ip', clientIp),
        15 * 60,
        15
      );
      if (!ipRl.allowed) {
        res.setHeader?.('Retry-After', String(ipRl.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many OTP verification attempts. Please wait 15 minutes and try again.',
        });
      }

      const phone10 = normalizeIndianPhone10(req.body?.phone);
      const otp = String(req.body?.otp || '').replace(/\D/g, '');
      if (!phone10 || otp.length !== 6) {
        return res
          .status(400)
          .json({ error: 'Enter your 10-digit WhatsApp number and the 6-digit OTP.' });
      }

      const phone12 = phone10To12(phone10);
      const pKey = phoneHashKey(phone12);

      const state = await loadResetState(supabase);
      const challenge = state.challenges[pKey];
      if (!challenge || !challenge.otpHash || challenge.consumedAtIso) {
        return res.status(400).json({
          error: 'No active reset OTP found for this number. Please request a fresh OTP.',
        });
      }
      if (challenge.expiresAtMs < Date.now()) {
        delete state.challenges[pKey];
        await saveResetState(supabase, state);
        return res
          .status(400)
          .json({ error: 'This OTP has expired. Please request a fresh 6-digit WhatsApp OTP.' });
      }
      if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
        delete state.challenges[pKey];
        await saveResetState(supabase, state);
        return res.status(429).json({
          error: 'Too many incorrect OTP attempts. Please request a fresh 6-digit OTP.',
        });
      }

      const submittedHash = hashOtp(phone12, otp);
      const a = Buffer.from(submittedHash);
      const b = Buffer.from(challenge.otpHash);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        challenge.attempts += 1;
        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - challenge.attempts);
        if (remaining === 0) {
          delete state.challenges[pKey];
        }
        await saveResetState(supabase, state);
        return res.status(401).json({
          error:
            remaining > 0
              ? `Incorrect 6-digit OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
              : 'Too many incorrect OTP attempts. Please request a fresh 6-digit OTP.',
        });
      }

      const currentVersion = state.phoneAliases[phone12]?.version || 1;
      const nextVersion = currentVersion + 1;
      const targetAuthEmail = buildVersionedPhoneAuthEmail(phone12, nextVersion);
      const verifiedNonce = crypto.randomBytes(16).toString('hex');
      const verifiedExpiresAtMs = Date.now() + VERIFIED_TOKEN_TTL_MS;

      // Consume the OTP immediately so it can never be verified twice
      challenge.otpHash = '';
      challenge.verifiedNonce = verifiedNonce;
      challenge.verifiedExpiresAtMs = verifiedExpiresAtMs;
      challenge.nextVersion = nextVersion;
      challenge.targetAuthEmail = targetAuthEmail;
      await saveResetState(supabase, state);

      const resetToken = signResetToken({
        p: phone12,
        v: nextVersion,
        e: targetAuthEmail,
        n: verifiedNonce,
        exp: verifiedExpiresAtMs,
      });

      return res.json({
        ok: true,
        resetToken,
        nextAuthEmail: targetAuthEmail,
        maskedPhone: maskPhone10(phone10),
      });
    } catch (err) {
      handleApiError(res, err, 'Could not verify OTP.');
    }
  });

  // 4. Complete password reset after client creates new Firebase password credential
  router.post('/auth/password-reset/complete', requireAuth, async (req: ApiRequest, res: ApiResponse) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const user = req.user!;
      const tokenPayload = verifyResetToken(req.body?.resetToken);
      if (!tokenPayload) {
        return res.status(400).json({
          error: 'Reset session expired or invalid. Please verify a fresh WhatsApp OTP.',
        });
      }

      const callerEmail = String(user.email || '').trim().toLowerCase();
      if (!callerEmail || callerEmail !== tokenPayload.e.toLowerCase()) {
        return res.status(403).json({
          error: 'Authenticated account does not match this password reset session.',
        });
      }

      const phone12 = tokenPayload.p;
      const phone10 = phone12.slice(2);
      const pKey = phoneHashKey(phone12);

      const state = await loadResetState(supabase);
      const challenge = state.challenges[pKey];
      if (
        !challenge ||
        challenge.consumedAtIso ||
        !challenge.verifiedNonce ||
        challenge.verifiedNonce !== tokenPayload.n ||
        (challenge.verifiedExpiresAtMs || 0) < Date.now()
      ) {
        return res.status(400).json({
          error: 'This password reset session has already been used or expired.',
        });
      }

      const matched = await findMatchingVendorAccountsForPhone(
        supabase,
        phone10,
        phone12,
        state.phoneAliases[phone12],
        isRootAdmin
      );

      const nowIso = new Date().toISOString();
      const prevAlias = state.phoneAliases[phone12];
      const previousUids = Array.from(
        new Set([
          ...(prevAlias?.previousUids || []),
          ...(prevAlias?.activeUid ? [prevAlias.activeUid] : []),
          ...matched.oldOwnerUids,
        ])
      ).filter((uid) => uid && uid !== user.uid);

      // Mark challenge consumed + activate new rotated login alias BEFORE transferring stores
      challenge.consumedAtIso = nowIso;
      challenge.verifiedNonce = undefined;
      state.phoneAliases[phone12] = {
        version: tokenPayload.v,
        authEmail: tokenPayload.e,
        activeUid: user.uid,
        previousUids,
        updatedAtIso: nowIso,
      };
      await saveResetState(supabase, state);

      // Transfer matched vendor stores & bookings to the new Firebase UID (old password immediately loses store access)
      if (matched.vendorIds.length > 0) {
        const { error: vErr } = await supabase
          .from('vendors')
          .update({ owner_id: user.uid, updated_at: nowIso })
          .in('id', matched.vendorIds);
        if (vErr) throw new Error(vErr.message);

        await supabase
          .from('bookings')
          .update({ vendor_owner_id: user.uid })
          .in('vendor_id', matched.vendorIds);
      }

      // Ensure user_profiles row exists for the new UID
      try {
        await supabase.from('user_profiles').upsert(
          {
            uid: user.uid,
            email: callerEmail,
            display_name: (user.name || matched.vendorNames[0] || `Vendor ${phone10.slice(-4)}`).slice(0, 80),
            updated_at: nowIso,
          },
          { onConflict: 'uid' }
        );
      } catch {
        // Non-fatal profile sync
      }

      await recordAdminAuditLog(supabase, user, {
        action: 'vendor_password_reset_completed',
        targetType: 'vendor',
        targetId: matched.vendorIds[0] || user.uid,
        details: `phone=••••${phone10.slice(-4)} · version=r${tokenPayload.v} · storesTransferred=${matched.vendorIds.length}`,
      });

      return res.json({
        ok: true,
        transferredCount: matched.vendorIds.length,
        vendorNames: matched.vendorNames,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not complete password reset.');
    }
  });

  // 5. Admin-only: generate a 6-digit password reset OTP for a vendor (auto-sends via Cloud API if configured, and returns WhatsApp share text for 1-click send)
  router.post('/admin/password-reset/generate-otp', requireAdmin, async (req: ApiRequest, res: ApiResponse) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      const supabase = getSupabase();
      const adminUser = req.user!;
      const phone10 = normalizeIndianPhone10(req.body?.phone);
      const vendorName = String(req.body?.vendorName || '').trim().slice(0, 80);
      if (!phone10) {
        return res
          .status(400)
          .json({ error: 'Vendor does not have a valid 10-digit Indian WhatsApp number.' });
      }

      const phone12 = phone10To12(phone10);
      const pKey = phoneHashKey(phone12);
      const otp = String(crypto.randomInt(100000, 1000000));
      const nowMs = Date.now();

      const state = await loadResetState(supabase);
      state.challenges[pKey] = {
        phone12,
        otpHash: hashOtp(phone12, otp),
        nonce: crypto.randomBytes(16).toString('hex'),
        expiresAtMs: nowMs + ADMIN_OTP_TTL_MS,
        attempts: 0,
        lastSentAtMs: nowMs,
        source: 'admin_manual',
      };
      await saveResetState(supabase, state);

      const cloudSend = await sendWhatsAppAuthOtp(phone10, otp);

      await recordAdminAuditLog(supabase, adminUser, {
        action: 'admin_issued_password_reset_otp',
        targetType: 'vendor',
        targetId: `phone_${phone10.slice(-4)}`,
        details: `phone=••••${phone10.slice(-4)} · vendor=${vendorName || 'unknown'} · autoSent=${cloudSend.ok}`,
      });

      const storeLabel = vendorName ? ` for *${vendorName}*` : '';
      const whatsappMessage = [
        `Hi${vendorName ? ` ${vendorName}` : ''},`,
        `Your FindMyBites password reset OTP${storeLabel} is: *${otp}*`,
        '',
        '1. Open FindMyBites → Sign In → Mobile Number → Forgot password?',
        `2. Enter your mobile number (+91 ${phone10}) and OTP *${otp}*`,
        '3. Set your new password to sign straight back into your store.',
        '',
        'Valid for 15 minutes. Do not share this code with anyone.',
      ].join('\n');

      return res.json({
        ok: true,
        otp,
        phone12,
        maskedPhone: maskPhone10(phone10),
        expiresInMinutes: 15,
        autoSentViaCloudApi: cloudSend.ok,
        whatsappMessage,
      });
    } catch (err) {
      handleApiError(res, err, 'Could not generate vendor reset OTP.');
    }
  });
}
