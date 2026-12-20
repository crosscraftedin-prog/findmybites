import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import webhookHandler from '../api/whatsapp/webhook.ts';
import {
  getAdminWhatsAppSettings,
  getWhatsAppConfigStatus,
  normalizeIndianE164,
  notifyWhatsAppTrigger,
  resetWhatsAppMemoryStateForTests,
  sendWhatsAppTemplate,
  updateAdminWhatsAppSettings,
} from '../api/_lib/whatsappCloudApi.ts';

const SENTINEL_TOKEN = 'EAAG_SENTINEL_TOKEN_9f8a7b6c5d4e3f2a1b';
const SENTINEL_APP_SECRET = 'SENTINEL_APP_SECRET_1a2b3c4d5e6f7a8b';
const SENTINEL_VERIFY_TOKEN = 'SENTINEL_VERIFY_TOKEN_6f7e8d9c0b1a';
const SENTINEL_PHONE_ID = '109876543210987';
const SENTINEL_WABA_ID = '209876543210987';
const SECRET_PARAM_BODY = 'TOP_SECRET_CUSTOMER_PAYLOAD_DO_NOT_LOG';
const SECRET_INBOUND_BODY = 'SECRET_INBOUND_MESSAGE_TEXT_DO_NOT_STORE';

interface MockResponseResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

async function invokeWebhook(opts: {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  rawBody?: string;
}): Promise<MockResponseResult> {
  const req = Readable.from(opts.rawBody ? [Buffer.from(opts.rawBody, 'utf8')] : []) as IncomingMessage & {
    rawBody?: string;
  };
  req.method = opts.method;
  req.url = opts.url;
  req.headers = Object.fromEntries(
    Object.entries(opts.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
  );
  if (opts.rawBody !== undefined) {
    req.rawBody = opts.rawBody;
  }

  const headers: Record<string, string> = {};
  let body = '';
  let statusCode = 200;

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = String(val);
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      }
    },
  } as unknown as ServerResponse;

  await webhookHandler(req, res);
  return { statusCode, headers, body };
}

function signPayload(rawBody: string, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

function setAllEnv(): void {
  process.env.WHATSAPP_ACCESS_TOKEN = SENTINEL_TOKEN;
  process.env.WHATSAPP_PHONE_NUMBER_ID = SENTINEL_PHONE_ID;
  process.env.WHATSAPP_WABA_ID = SENTINEL_WABA_ID;
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = SENTINEL_VERIFY_TOKEN;
  process.env.WHATSAPP_APP_SECRET = SENTINEL_APP_SECRET;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.LOYALTY_MODULE_ENABLED;
}

function clearAllEnv(): void {
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_WABA_ID;
  delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  delete process.env.WHATSAPP_APP_SECRET;
}

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  resetWhatsAppMemoryStateForTests();
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    throw err;
  }
}

async function run() {
  const capturedLogs: string[] = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;

  const startCapture = () => {
    capturedLogs.length = 0;
    console.warn = (...args: unknown[]) => {
      capturedLogs.push(args.map((a) => String(a)).join(' '));
    };
    console.error = (...args: unknown[]) => {
      capturedLogs.push(args.map((a) => String(a)).join(' '));
    };
  };
  const stopCapture = () => {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;
  };

  // 1. Fail closed when env vars are missing
  await test('GET /api/whatsapp/webhook fails closed (503) when verify token env var is missing', async () => {
    clearAllEnv();
    const res = await invokeWebhook({
      method: 'GET',
      url: '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=any&hub.challenge=12345',
    });
    assert.equal(res.statusCode, 503);
    assert.equal(getWhatsAppConfigStatus().configured, false);
  });

  // 2. GET webhook verification rejects bad token / bad mode
  await test('GET /api/whatsapp/webhook rejects invalid verify token (403)', async () => {
    setAllEnv();
    const badToken = await invokeWebhook({
      method: 'GET',
      url: '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=abc999',
    });
    assert.equal(badToken.statusCode, 403);

    const badMode = await invokeWebhook({
      method: 'GET',
      url: `/api/whatsapp/webhook?hub.mode=unsubscribe&hub.verify_token=${SENTINEL_VERIFY_TOKEN}&hub.challenge=abc999`,
    });
    assert.equal(badMode.statusCode, 403);
  });

  // 3. GET webhook verification returns exact hub.challenge on success
  await test('GET /api/whatsapp/webhook echoes hub.challenge (200) when verify token matches', async () => {
    setAllEnv();
    const res = await invokeWebhook({
      method: 'GET',
      url: `/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(SENTINEL_VERIFY_TOKEN)}&hub.challenge=challenge_xyz_789`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body, 'challenge_xyz_789');
  });

  // 4. POST webhook fails closed when WHATSAPP_APP_SECRET is missing
  await test('POST /api/whatsapp/webhook fails closed (503) when app secret env var is missing', async () => {
    clearAllEnv();
    const res = await invokeWebhook({
      method: 'POST',
      url: '/api/whatsapp/webhook',
      rawBody: JSON.stringify({ object: 'whatsapp_business_account', entry: [] }),
    });
    assert.equal(res.statusCode, 503);
  });

  // 5. POST webhook rejects missing or invalid X-Hub-Signature-256
  await test('POST /api/whatsapp/webhook rejects missing and bad X-Hub-Signature-256 (401)', async () => {
    setAllEnv();
    const payload = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

    const missingSig = await invokeWebhook({
      method: 'POST',
      url: '/api/whatsapp/webhook',
      rawBody: payload,
    });
    assert.equal(missingSig.statusCode, 401);

    const badSig = await invokeWebhook({
      method: 'POST',
      url: '/api/whatsapp/webhook',
      headers: { 'x-hub-signature-256': signPayload(payload, 'WRONG_SECRET') },
      rawBody: payload,
    });
    assert.equal(badSig.statusCode, 401);
  });

  // 6. POST webhook accepts valid signature, handles STOP opt-out, stores minimal event WITHOUT body
  await test('POST /api/whatsapp/webhook handles STOP opt-out and never stores inbound message body', async () => {
    setAllEnv();
    const payloadObj = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: SENTINEL_WABA_ID,
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  {
                    from: '919848012345',
                    id: 'wamid.HBgMSTOP1',
                    type: 'text',
                    text: { body: 'STOP' },
                  },
                  {
                    from: '919848054321',
                    id: 'wamid.HBgMPRIV1',
                    type: 'text',
                    text: { body: SECRET_INBOUND_BODY },
                  },
                ],
                statuses: [
                  {
                    id: 'wamid.HBgMSTAT1',
                    status: 'delivered',
                    recipient_id: '919848012345',
                  },
                ],
              },
            },
            {
              field: 'message_template_status_update',
              value: {
                event: 'APPROVED',
                message_template_name: 'fmb_vendor_welcome',
              },
            },
          ],
        },
      ],
    };

    const rawBody = JSON.stringify(payloadObj);
    const res = await invokeWebhook({
      method: 'POST',
      url: '/api/whatsapp/webhook',
      headers: { 'x-hub-signature-256': signPayload(rawBody, SENTINEL_APP_SECRET) },
      rawBody,
    });
    assert.equal(res.statusCode, 200);

    const adminSettings = await getAdminWhatsAppSettings(null);
    assert.ok(adminSettings.lastWebhookAtIso, 'lastWebhookAtIso must be recorded');
    assert.equal(adminSettings.optOutCount, 1);
    assert.equal(
      adminSettings.triggers.vendor_welcome.manualApprovalStatus,
      'not_submitted',
      'Must never invent or auto-flip manual approval status'
    );

    const serialized = JSON.stringify(adminSettings);
    assert.equal(
      serialized.includes(SECRET_INBOUND_BODY),
      false,
      'Inbound message text must never be stored in webhook logs'
    );

    // Subsequent send to opted-out recipient must be blocked without calling Graph API
    let fetchCalled = false;
    const blocked = await sendWhatsAppTemplate('+919848012345', 'fmb_vendor_welcome', ['My Bakery'], {
      optedIn: true,
      fetchImpl: (async () => {
        fetchCalled = true;
        return new Response('{}', { status: 200 });
      }) as typeof fetch,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'opted_out');
    assert.equal(fetchCalled, false);
  });

  // 7. Indian E.164 validation
  await test('normalizeIndianE164 validates Indian mobile numbers strictly', () => {
    const ok1 = normalizeIndianE164('9848012345');
    assert.equal(ok1.ok, true);
    if (ok1.ok) {
      assert.equal(ok1.e164, '+919848012345');
      assert.equal(ok1.graphDigits, '919848012345');
    }

    const ok2 = normalizeIndianE164('+91 98480-12345');
    assert.equal(ok2.ok, true);

    const nonIndian = normalizeIndianE164('+14155550100');
    assert.equal(nonIndian.ok, false);

    const badPrefix = normalizeIndianE164('+911234567890');
    assert.equal(badPrefix.ok, false);
  });

  // 8. Mocked template send + fail closed + opt-in + audit log without secrets + rate limit
  await test('sendWhatsAppTemplate fails closed when missing env, respects opt-in, mocks Graph API, rate limits, and omits body secrets from audit log', async () => {
    clearAllEnv();
    let fetchCalls = 0;
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls += 1;
      const url = String(input);
      assert.equal(
        url,
        `https://graph.facebook.com/v21.0/${SENTINEL_PHONE_ID}/messages`
      );
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      assert.equal(authHeader, `Bearer ${SENTINEL_TOKEN}`);
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body.messaging_product, 'whatsapp');
      assert.equal(body.to, '919848099999');
      assert.equal(body.type, 'template');
      assert.equal(body.template.name, 'fmb_customer_confirm');
      return new Response(JSON.stringify({ messages: [{ id: `wamid.MOCK_${fetchCalls}` }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    // Missing env -> fail closed
    const missingEnvRes = await sendWhatsAppTemplate(
      '+919848099999',
      'fmb_customer_confirm',
      ['Priya', 'Sweet Tooth', 'FMB-101'],
      { optedIn: true, fetchImpl: mockFetch }
    );
    assert.equal(missingEnvRes.ok, false);
    assert.equal(missingEnvRes.reason, 'not_configured');
    assert.equal(fetchCalls, 0);

    // Enable env
    setAllEnv();

    // Missing opt-in -> skipped
    const noOptIn = await sendWhatsAppTemplate(
      '+919848099999',
      'fmb_customer_confirm',
      ['Priya'],
      { optedIn: false, fetchImpl: mockFetch }
    );
    assert.equal(noOptIn.ok, false);
    assert.equal(noOptIn.reason, 'not_opted_in');
    assert.equal(fetchCalls, 0);

    // Non-Indian number -> rejected
    const badPhone = await sendWhatsAppTemplate(
      '+447911123456',
      'fmb_customer_confirm',
      ['Priya'],
      { optedIn: true, fetchImpl: mockFetch }
    );
    assert.equal(badPhone.ok, false);
    assert.equal(badPhone.reason, 'invalid_phone');
    assert.equal(fetchCalls, 0);

    // Valid send with sensitive param body (must NOT appear in audit log!)
    const okRes = await sendWhatsAppTemplate(
      '9848099999',
      'fmb_customer_confirm',
      [SECRET_PARAM_BODY, 'Sweet Tooth', 'FMB-101'],
      { optedIn: true, fetchImpl: mockFetch }
    );
    assert.equal(okRes.ok, true);
    assert.equal(okRes.messageId, 'wamid.MOCK_1');
    assert.equal(fetchCalls, 1);

    const settingsAfterSend = await getAdminWhatsAppSettings(null);
    const auditSerialized = JSON.stringify(settingsAfterSend.recentSendAudit);
    assert.equal(
      auditSerialized.includes(SECRET_PARAM_BODY),
      false,
      'Template parameter values must NEVER be stored in audit log'
    );
    assert.equal(
      auditSerialized.includes(SENTINEL_TOKEN),
      false,
      'Access token must NEVER appear in audit log'
    );

    // Rate limit: 4 more sends succeed (total 5), 6th is rate limited
    for (let i = 0; i < 4; i += 1) {
      const r = await sendWhatsAppTemplate('9848099999', 'fmb_customer_confirm', ['A'], {
        optedIn: true,
        fetchImpl: mockFetch,
      });
      assert.equal(r.ok, true);
    }
    const sixth = await sendWhatsAppTemplate('9848099999', 'fmb_customer_confirm', ['A'], {
      optedIn: true,
      fetchImpl: mockFetch,
    });
    assert.equal(sixth.ok, false);
    assert.equal(sixth.reason, 'rate_limited');
    assert.equal(fetchCalls, 5);
  });

  // 9. notifyWhatsAppTrigger respects manual approval status & never invents approval
  await test('notifyWhatsAppTrigger blocks unapproved templates and sends only when manually marked approved', async () => {
    setAllEnv();
    await updateAdminWhatsAppSettings(null, {
      triggers: {
        vendor_welcome: {
          enabled: true,
          templateName: 'fmb_vendor_welcome',
          languageCode: 'en',
          manualApprovalStatus: 'pending',
        },
      },
    });

    let calls = 0;
    const mockFetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.APPROVED_1' }] }), {
        status: 200,
      });
    }) as typeof fetch;

    const blockedPending = await notifyWhatsAppTrigger(null, 'vendor_welcome', {
      to: '+919848077777',
      params: ['Cake Studio', 'https://www.findmybites.com/v/cake-studio'],
      optedIn: true,
      fetchImpl: mockFetch,
    });
    assert.equal(blockedPending.ok, false);
    assert.equal(blockedPending.reason, 'template_not_approved');
    assert.equal(calls, 0);

    await updateAdminWhatsAppSettings(null, {
      triggers: {
        vendor_welcome: {
          enabled: true,
          templateName: 'fmb_vendor_welcome',
          languageCode: 'en',
          manualApprovalStatus: 'approved',
        },
      },
    });

    const allowedApproved = await notifyWhatsAppTrigger(null, 'vendor_welcome', {
      to: '+919848077777',
      params: ['Cake Studio', 'https://www.findmybites.com/v/cake-studio'],
      optedIn: true,
      fetchImpl: mockFetch,
    });
    assert.equal(allowedApproved.ok, true);
    assert.equal(calls, 1);
  });

  // 10. No token/secret in console logs or Admin API response even on error
  await test('No token or secret appears in console logs or admin settings response on Graph/network errors', async () => {
    setAllEnv();
    startCapture();
    try {
      const errorFetch = (async () => {
        throw new Error(`Upstream failed with Bearer ${SENTINEL_TOKEN} and ${SENTINEL_APP_SECRET}`);
      }) as typeof fetch;

      const errRes = await sendWhatsAppTemplate('+919848088888', 'fmb_vendor_welcome', ['Test'], {
        optedIn: true,
        fetchImpl: errorFetch,
      });
      assert.equal(errRes.ok, false);
      assert.equal(errRes.reason, 'network_error');
      assert.equal(
        String(errRes.error || '').includes(SENTINEL_TOKEN),
        false,
        'Returned error message must scrub access token'
      );
      assert.equal(
        String(errRes.error || '').includes(SENTINEL_APP_SECRET),
        false,
        'Returned error message must scrub app secret'
      );
    } finally {
      stopCapture();
    }

    const joinedLogs = capturedLogs.join('\n');
    for (const secret of [SENTINEL_TOKEN, SENTINEL_APP_SECRET, SENTINEL_VERIFY_TOKEN]) {
      assert.equal(joinedLogs.includes(secret), false, `Console logs leaked secret: ${secret}`);
    }

    const adminSettings = await getAdminWhatsAppSettings(null);
    const adminJson = JSON.stringify(adminSettings);
    for (const secret of [SENTINEL_TOKEN, SENTINEL_APP_SECRET, SENTINEL_VERIFY_TOKEN]) {
      assert.equal(adminJson.includes(secret), false, `Admin settings leaked secret: ${secret}`);
    }
  });

  // 11. Client bundle (dist/) scan — ensure no WhatsApp secret env vars or tokens leak into frontend build
  await test('Built client bundle (dist/) contains zero WhatsApp secret env var names or tokens', () => {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(distDir)) {
      throw new Error('dist/ directory not found — run npm run build before running bundle check.');
    }

    const filesToScan: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|mjs|cjs|html|css|json)$/i.test(entry.name)) filesToScan.push(full);
      }
    };
    walk(distDir);
    assert.ok(filesToScan.length > 0, 'Expected built files inside dist/');

    const forbidden = [
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_WABA_ID',
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
      SENTINEL_TOKEN,
      SENTINEL_APP_SECRET,
      SENTINEL_VERIFY_TOKEN,
    ];

    for (const file of filesToScan) {
      const content = fs.readFileSync(file, 'utf8');
      for (const needle of forbidden) {
        assert.equal(
          content.includes(needle),
          false,
          `Client bundle file ${path.relative(distDir, file)} must NOT contain "${needle}"`
        );
      }
    }
  });

  console.log(`\nAll ${passed} WhatsApp Cloud API tests passed!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
