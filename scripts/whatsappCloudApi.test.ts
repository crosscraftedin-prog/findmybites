import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import express from 'express';
import webhookHandler from '../api/whatsapp/webhook.ts';
import flowHandler from '../api/whatsapp/flow.ts';
import {
  createDefaultWhatsAppCloudState,
  detectInboundKeywordIntent,
  exportCustomerMarketingOptInsCsv,
  FINDMYBITES_SENDER_WHATSAPP_E164,
  getAdminWhatsAppSettings,
  getCustomerMarketingSegments,
  getWhatsAppConfigStatus,
  isFindMyBitesSenderPhone,
  manageWabaAppSubscription,
  META_VERIFIED_APPROVED_TEMPLATES,
  normalizeIndianE164,
  notifyWhatsAppTrigger,
  processWhatsAppWebhookPayload,
  recordCustomerMarketingOptIn,
  resetWhatsAppMemoryStateForTests,
  saveWhatsAppCloudState,
  sendManualMarketingCampaign,
  sendWhatsAppTemplate,
  TRIGGER_EXPECTED_PARAM_COUNT,
  updateAdminWhatsAppSettings,
  VENDOR_AD_WELCOME_REPLY_TEXT,
  WHATSAPP_GRAPH_API_VERSION,
} from '../api/_lib/whatsappCloudApi.ts';
import { buildForwardToVendorWhatsAppUrl } from '../src/data/leads.ts';
import {
  createSignedFlowToken,
  getWhatsAppFlowMemoryForTests,
  handleWhatsAppFlowAction,
  resetWhatsAppFlowMemoryForTests,
  signWhatsAppFlowPublicKey,
  WHATSAPP_FLOW_OFFER_TEXT,
  WHATSAPP_VENDOR_SIGNUP_FLOW_JSON,
} from '../api/_lib/whatsappFlowApi.ts';
import {
  createSupabaseApiRouter,
  PUBLIC_VENDOR_ALLOWLIST_KEYS,
  rowToVendor,
  toPublicVendorResponse,
} from '../api/_lib/supabaseApi.ts';

const SENTINEL_TOKEN = 'EAAG_SENTINEL_TOKEN_9f8a7b6c5d4e3f2a1b';
const SENTINEL_APP_SECRET = 'SENTINEL_APP_SECRET_1a2b3c4d5e6f7a8b';
const SENTINEL_VERIFY_TOKEN = 'SENTINEL_VERIFY_TOKEN_6f7e8d9c0b1a';
const SENTINEL_PHONE_ID = '109876543210987';
const SENTINEL_WABA_ID = '209876543210987';
const SENTINEL_FLOW_ID = '998877665544332';
const SECRET_PARAM_BODY = 'TOP_SECRET_CUSTOMER_PAYLOAD_DO_NOT_LOG';
const SECRET_INBOUND_BODY = 'SECRET_INBOUND_MESSAGE_TEXT_DO_NOT_STORE';

// Ephemeral RSA-2048 keypair generated purely in memory for Flow crypto tests
const FLOW_KEYPAIR = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const WRONG_KEYPAIR = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

interface MockResponseResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

async function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  opts: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    rawBody?: string;
  }
): Promise<MockResponseResult> {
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

  await handler(req, res);
  return { statusCode, headers, body };
}

function invokeWebhook(opts: {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  rawBody?: string;
}) {
  return invokeHandler(webhookHandler, opts);
}

function invokeFlow(opts: {
  method: 'GET' | 'POST';
  url?: string;
  headers?: Record<string, string>;
  rawBody?: string;
}) {
  return invokeHandler(flowHandler, {
    method: opts.method,
    url: opts.url || '/api/whatsapp/flow',
    headers: opts.headers,
    rawBody: opts.rawBody,
  });
}

function signPayload(rawBody: string, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

/**
 * Encrypts a JSON request exactly per Meta WhatsApp Flows Data Exchange spec
 * (RSA-OAEP-SHA256 for AES-128 key + AES-128-GCM for flow payload) and returns
 * a helper to decrypt the server's flipped-IV base64 response.
 */
function buildEncryptedMetaFlowRequest(
  payload: Record<string, unknown>,
  publicKeyPem: string = FLOW_KEYPAIR.publicKey
): {
  rawBody: string;
  decryptResponse: (base64Body: string) => Record<string, unknown>;
} {
  const aesKey = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);

  const encryptedAesKey = crypto.publicEncrypt(
    {
      key: publicKeyPem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    aesKey
  );

  const cipher = crypto.createCipheriv('aes-128-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const rawBody = JSON.stringify({
    encrypted_flow_data: ciphertext.toString('base64'),
    encrypted_aes_key: encryptedAesKey.toString('base64'),
    initial_vector: iv.toString('base64'),
  });

  const decryptResponse = (base64Body: string): Record<string, unknown> => {
    const flippedIv = Buffer.alloc(iv.length);
    for (let i = 0; i < iv.length; i += 1) {
      flippedIv[i] = iv[i] ^ 0xff;
    }
    const rawResp = Buffer.from(base64Body, 'base64');
    const tag = rawResp.subarray(rawResp.length - 16);
    const enc = rawResp.subarray(0, rawResp.length - 16);
    const decipher = crypto.createDecipheriv('aes-128-gcm', aesKey, flippedIv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as Record<string, unknown>;
  };

  return { rawBody, decryptResponse };
}

function setAllEnv(): void {
  process.env.WHATSAPP_ACCESS_TOKEN = SENTINEL_TOKEN;
  process.env.WHATSAPP_PHONE_NUMBER_ID = SENTINEL_PHONE_ID;
  process.env.WHATSAPP_WABA_ID = SENTINEL_WABA_ID;
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = SENTINEL_VERIFY_TOKEN;
  process.env.WHATSAPP_APP_SECRET = SENTINEL_APP_SECRET;
  process.env.WHATSAPP_FLOW_PRIVATE_KEY = FLOW_KEYPAIR.privateKey;
  process.env.WHATSAPP_FLOW_PUBLIC_KEY = FLOW_KEYPAIR.publicKey;
  process.env.WHATSAPP_FLOW_ID = SENTINEL_FLOW_ID;
  delete process.env.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE;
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
  delete process.env.WHATSAPP_FLOW_PRIVATE_KEY;
  delete process.env.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE;
  delete process.env.WHATSAPP_FLOW_PUBLIC_KEY;
  delete process.env.WHATSAPP_FLOW_ID;
}

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  resetWhatsAppMemoryStateForTests();
  resetWhatsAppFlowMemoryForTests();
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
      adminSettings.triggers.admin_new_lead.manualApprovalStatus,
      'not_submitted',
      'Must never invent or auto-flip manual approval status for unapproved templates'
    );
    assert.equal(
      adminSettings.triggers.vendor_lead_request.manualApprovalStatus,
      'not_submitted',
      'Webhook template_status_update must never auto-flip unapproved triggers'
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
        `https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${SENTINEL_PHONE_ID}/messages`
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

    const missingEnvRes = await sendWhatsAppTemplate(
      '+919848099999',
      'fmb_customer_confirm',
      ['Priya', 'Sweet Tooth', 'FMB-101'],
      { optedIn: true, fetchImpl: mockFetch }
    );
    assert.equal(missingEnvRes.ok, false);
    assert.equal(missingEnvRes.reason, 'not_configured');
    assert.equal(fetchCalls, 0);

    setAllEnv();

    const noOptIn = await sendWhatsAppTemplate(
      '+919848099999',
      'fmb_customer_confirm',
      ['Priya'],
      { optedIn: false, fetchImpl: mockFetch }
    );
    assert.equal(noOptIn.ok, false);
    assert.equal(noOptIn.reason, 'not_opted_in');
    assert.equal(fetchCalls, 0);

    const badPhone = await sendWhatsAppTemplate(
      '+447911123456',
      'fmb_customer_confirm',
      ['Priya'],
      { optedIn: true, fetchImpl: mockFetch }
    );
    assert.equal(badPhone.ok, false);
    assert.equal(badPhone.reason, 'invalid_phone');
    assert.equal(fetchCalls, 0);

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
    assert.equal(auditSerialized.includes(SECRET_PARAM_BODY), false);
    assert.equal(auditSerialized.includes(SENTINEL_TOKEN), false);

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
          templateName: 'vendor_welcome_published',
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
          templateName: 'vendor_welcome_published',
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

  // 10. No token/secret/flow private key in console logs or Admin API response even on error
  await test('No token, secret, or Flow private key appears in console logs or admin settings response', async () => {
    setAllEnv();
    startCapture();
    try {
      const errorFetch = (async () => {
        throw new Error(
          `Upstream failed with Bearer ${SENTINEL_TOKEN}, ${SENTINEL_APP_SECRET}, and ${FLOW_KEYPAIR.privateKey.slice(0, 80)}`
        );
      }) as typeof fetch;

      const errRes = await sendWhatsAppTemplate('+919848088888', 'fmb_vendor_welcome', ['Test'], {
        optedIn: true,
        fetchImpl: errorFetch,
      });
      assert.equal(errRes.ok, false);
      assert.equal(errRes.reason, 'network_error');
      assert.equal(String(errRes.error || '').includes(SENTINEL_TOKEN), false);
      assert.equal(String(errRes.error || '').includes(SENTINEL_APP_SECRET), false);
      assert.equal(String(errRes.error || '').includes('BEGIN PRIVATE KEY'), false);
    } finally {
      stopCapture();
    }

    const joinedLogs = capturedLogs.join('\n');
    for (const secret of [SENTINEL_TOKEN, SENTINEL_APP_SECRET, SENTINEL_VERIFY_TOKEN, 'BEGIN PRIVATE KEY']) {
      assert.equal(joinedLogs.includes(secret), false, `Console logs leaked secret: ${secret}`);
    }

    const adminSettings = await getAdminWhatsAppSettings(null);
    const adminJson = JSON.stringify(adminSettings);
    for (const secret of [SENTINEL_TOKEN, SENTINEL_APP_SECRET, SENTINEL_VERIFY_TOKEN, 'BEGIN PRIVATE KEY']) {
      assert.equal(adminJson.includes(secret), false, `Admin settings leaked secret: ${secret}`);
    }
    assert.equal(adminSettings.flowConfig.privateKeyConfigured, true);
    assert.equal(adminSettings.flowConfig.flowIdConfigured, true);
    assert.equal(adminSettings.flowConfig.ready, true);
  });

  // 11. WhatsApp Flow endpoint fails closed when missing key/secret, rejects bad signature (401) and wrong key (421)
  await test('POST /api/whatsapp/flow fails closed (503) without key, rejects bad signature (401), and returns 421 on decryption failure', async () => {
    clearAllEnv();
    const missingRes = await invokeFlow({
      method: 'POST',
      rawBody: JSON.stringify({ encrypted_flow_data: 'x', encrypted_aes_key: 'y', initial_vector: 'z' }),
    });
    assert.equal(missingRes.statusCode, 503);

    setAllEnv();
    const { rawBody } = buildEncryptedMetaFlowRequest({ version: '3.0', action: 'ping' });

    const noSig = await invokeFlow({ method: 'POST', rawBody });
    assert.equal(noSig.statusCode, 401);

    const badSig = await invokeFlow({
      method: 'POST',
      headers: { 'x-hub-signature-256': signPayload(rawBody, 'WRONG_SECRET') },
      rawBody,
    });
    assert.equal(badSig.statusCode, 401);

    const wrongKeyReq = buildEncryptedMetaFlowRequest(
      { version: '3.0', action: 'ping' },
      WRONG_KEYPAIR.publicKey
    );
    const decryptFail = await invokeFlow({
      method: 'POST',
      headers: { 'x-hub-signature-256': signPayload(wrongKeyReq.rawBody, SENTINEL_APP_SECRET) },
      rawBody: wrongKeyReq.rawBody,
    });
    assert.equal(decryptFail.statusCode, 421);
  });

  // 12. Full encrypted Meta WhatsApp Flow round-trip: ping -> INIT -> WELCOME -> BUSINESS -> FIRST_ITEM -> CONSENT -> SUCCESS + duplicate dedupe
  await test('POST /api/whatsapp/flow handles encrypted ping, INIT, full vendor signup as pending_review, separate opt-ins, UTM capture, and duplicate WhatsApp dedupe', async () => {
    setAllEnv();

    const sendEncryptedFlow = async (payload: Record<string, unknown>) => {
      const { rawBody, decryptResponse } = buildEncryptedMetaFlowRequest(payload);
      const res = await invokeFlow({
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signPayload(rawBody, SENTINEL_APP_SECRET),
        },
        rawBody,
      });
      assert.equal(res.statusCode, 200);
      assert.match(res.headers['content-type'] || '', /^text\/plain/i);
      return decryptResponse(res.body);
    };

    // Health check ping
    const pingResp = await sendEncryptedFlow({ version: '3.0', action: 'ping' });
    assert.deepEqual(pingResp, { data: { status: 'active' } });

    const flowToken = createSignedFlowToken({
      phone: '+919848011223',
      utm_source: 'instagram_ads',
      utm_medium: 'ctwa',
      utm_campaign: 'hyd_bakers_launch',
    });

    // INIT -> WELCOME screen with exact offer copy & prefilled sender WhatsApp number
    const initResp = await sendEncryptedFlow({
      version: '3.0',
      action: 'INIT',
      flow_token: flowToken,
    });
    assert.equal(initResp.screen, 'WELCOME');
    const initData = initResp.data as Record<string, unknown>;
    assert.equal(initData.offer_text, WHATSAPP_FLOW_OFFER_TEXT);
    assert.equal(initData.prefill_whatsapp, '+919848011223');
    assert.strictEqual(initData.error_visible, false);

    // WELCOME -> BUSINESS
    const welcomeNext = await sendEncryptedFlow({
      version: '3.0',
      action: 'data_exchange',
      screen: 'WELCOME',
      flow_token: flowToken,
      data: { prefill_whatsapp: '+919848011223' },
    });
    assert.equal(welcomeNext.screen, 'BUSINESS');
    assert.strictEqual((welcomeNext.data as Record<string, unknown>).error_visible, false);

    // BUSINESS -> FIRST_ITEM
    const bizPayload = {
      business_name: 'Nizami Crumb Bakery',
      owner_name: 'Ananya Rao',
      category: 'Bakers & Cakes',
      city: 'Hyderabad',
      area: 'Jubilee Hills',
      delivery_areas: 'Jubilee Hills, Banjara Hills, Madhapur',
      whatsapp_number: '9848011223',
    };
    const bizNext = await sendEncryptedFlow({
      version: '3.0',
      action: 'data_exchange',
      screen: 'BUSINESS',
      flow_token: flowToken,
      data: bizPayload,
    });
    assert.equal(bizNext.screen, 'FIRST_ITEM');
    assert.strictEqual((bizNext.data as Record<string, unknown>).error_visible, false);

    // FIRST_ITEM -> CONSENT
    const itemPayload = {
      ...bizPayload,
      whatsapp_number: '+919848011223',
      item_name: 'Belgian Chocolate Truffle Cake (1 kg)',
      price_inr: '1250',
      eggless: 'yes',
      lead_time: '24 hours advance',
    };
    const itemNext = await sendEncryptedFlow({
      version: '3.0',
      action: 'data_exchange',
      screen: 'FIRST_ITEM',
      flow_token: flowToken,
      data: itemPayload,
    });
    assert.equal(itemNext.screen, 'CONSENT');
    assert.strictEqual((itemNext.data as Record<string, unknown>).error_visible, false);

    // CONSENT -> SUCCESS (creates pending_review draft, never active!)
    const consentResp = await sendEncryptedFlow({
      version: '3.0',
      action: 'data_exchange',
      screen: 'CONSENT',
      flow_token: flowToken,
      data: {
        ...itemPayload,
        whatsapp_e164: '+919848011223',
        notifications_opt_in: ['opt_in'],
        marketing_opt_in: ['opt_in'],
      },
    });
    assert.equal(consentResp.screen, 'SUCCESS');
    const successData = consentResp.data as Record<string, unknown>;
    assert.equal(successData.is_duplicate, false);
    assert.strictEqual(successData.error_visible, false);
    assert.match(String(successData.confirmation_text), /You're in! Your draft storefront:/);
    assert.match(String(successData.confirmation_text), /Add photos and full menu here:/);

    const mem = getWhatsAppFlowMemoryForTests();
    assert.equal(mem.vendors.length, 1);
    const createdRow = mem.vendors[0];
    const created = rowToVendor(createdRow as unknown as Record<string, unknown>, {
      includeAdminMeta: true,
    });
    assert.equal(created.status, 'pending_review', 'Flow draft must NEVER auto-publish as active');
    assert.equal(created.whatsappFlowMeta?.source, 'whatsapp_flow');
    assert.equal(created.orderingConfig?.whatsappNotificationsOptIn, true);
    assert.equal(created.orderingConfig?.marketingOptIn, true);
    assert.equal(created.utmAttribution?.utm_source, 'instagram_ads');
    assert.equal(created.utmAttribution?.utm_campaign, 'hyd_bakers_launch');
    const createdProd0 = created.products[0] as Record<string, unknown> | undefined;
    assert.equal(createdProd0?.isEggless, true);
    assert.equal(createdProd0?.priceUsd, Math.round((1250 / 84) * 100) / 100);
    assert.equal(Boolean(created.whatsappFlowMeta?.duplicatePhoneFlaggedAtIso), false);

    // Duplicate WhatsApp number -> returns existing storefront link WITHOUT creating duplicate & flags Admin!
    const dupResp = await sendEncryptedFlow({
      version: '3.0',
      action: 'data_exchange',
      screen: 'CONSENT',
      flow_token: flowToken,
      data: {
        ...itemPayload,
        whatsapp_e164: '+919848011223',
        business_name: 'Duplicate Attempt Bakery',
        notifications_opt_in: ['opt_in'],
        marketing_opt_in: [],
      },
    });
    assert.equal(dupResp.screen, 'SUCCESS');
    const dupData = dupResp.data as Record<string, unknown>;
    assert.equal(dupData.is_duplicate, true);
    assert.strictEqual(dupData.error_visible, false);
    assert.equal(dupData.storefront_url, successData.storefront_url);
    assert.equal(mem.vendors.length, 1, 'Duplicate submission must NOT create a second vendor');
    const updatedVendor = rowToVendor(mem.vendors[0] as unknown as Record<string, unknown>, {
      includeAdminMeta: true,
    });
    assert.equal(
      Boolean(updatedVendor.whatsappFlowMeta?.duplicatePhoneFlaggedAtIso),
      true,
      'Duplicate submission must flag existing vendor in Admin'
    );
    assert.equal(updatedVendor.whatsappFlowMeta?.duplicatePhoneAttempts, 1);
  });

  // 13. Flow eggless honesty + spam rejection + error_visible booleans + valid Flow JSON v7.3 schema
  await test('WhatsApp Flow only sets isEggless when confirmed yes, sets error_visible booleans on all screens, and exports valid Meta Flow JSON v7.3', async () => {
    setAllEnv();

    // Unsupported action -> WELCOME with error_visible: true
    const unsupportedResp = await handleWhatsAppFlowAction(
      { action: 'unknown_action' },
      { supabase: null }
    );
    assert.equal(unsupportedResp.screen, 'WELCOME');
    assert.ok((unsupportedResp.data as Record<string, unknown>)?.error_message);
    assert.strictEqual((unsupportedResp.data as Record<string, unknown>)?.error_visible, true);

    // Spam link in business name -> stays on BUSINESS with error_message + error_visible: true
    const spamResp = await handleWhatsAppFlowAction(
      {
        action: 'data_exchange',
        screen: 'BUSINESS',
        data: {
          business_name: 'Visit http://spam-casino.example now',
          owner_name: 'Bot',
          category: 'Bakers & Cakes',
          city: 'Hyderabad',
          area: 'Madhapur',
          delivery_areas: 'Madhapur',
          whatsapp_number: '+919848022334',
        },
      },
      { supabase: null }
    );
    assert.equal(spamResp.screen, 'BUSINESS');
    assert.ok((spamResp.data as Record<string, unknown>)?.error_message);
    assert.strictEqual((spamResp.data as Record<string, unknown>)?.error_visible, true);

    // Invalid price on FIRST_ITEM -> stays on FIRST_ITEM with error_visible: true
    const badPriceResp = await handleWhatsAppFlowAction(
      {
        action: 'data_exchange',
        screen: 'FIRST_ITEM',
        data: {
          business_name: 'Deccan Spice Kitchen',
          owner_name: 'Ravi Kumar',
          category: 'Home Food',
          city: 'Hyderabad',
          area: 'Kondapur',
          delivery_areas_csv: 'Kondapur',
          whatsapp_e164: '+919848022334',
          item_name: 'Veg Dum Biryani',
          price_inr: '0',
          eggless: 'not_applicable',
          lead_time: '24 hours',
        },
      },
      { supabase: null }
    );
    assert.equal(badPriceResp.screen, 'FIRST_ITEM');
    assert.ok((badPriceResp.data as Record<string, unknown>)?.error_message);
    assert.strictEqual((badPriceResp.data as Record<string, unknown>)?.error_visible, true);

    // Missing details on CONSENT -> stays on CONSENT with error_visible: true
    const badConsentResp = await handleWhatsAppFlowAction(
      {
        action: 'data_exchange',
        screen: 'CONSENT',
        data: {
          business_name: '',
          owner_name: 'Ravi Kumar',
          category: 'Home Food',
          city: 'Hyderabad',
          area: '',
          whatsapp_e164: 'invalid',
          item_name: '',
          price_inr: '0',
        },
      },
      { supabase: null }
    );
    assert.equal(badConsentResp.screen, 'CONSENT');
    assert.ok((badConsentResp.data as Record<string, unknown>)?.error_message);
    assert.strictEqual((badConsentResp.data as Record<string, unknown>)?.error_visible, true);

    // Eggless = not_applicable -> must NOT set isEggless=true
    const createdResp = await handleWhatsAppFlowAction(
      {
        action: 'data_exchange',
        screen: 'CONSENT',
        data: {
          business_name: 'Deccan Spice Kitchen',
          owner_name: 'Ravi Kumar',
          category: 'Home Food',
          city: 'Hyderabad',
          area: 'Kondapur',
          delivery_areas: 'Kondapur, Gachibowli',
          whatsapp_e164: '+919848022334',
          item_name: 'Hyderabadi Veg Dum Biryani Family Pack',
          price_inr: '850',
          eggless: 'not_applicable',
          lead_time: '6 hours advance',
          notifications_opt_in: [],
          marketing_opt_in: [],
        },
      },
      { supabase: null }
    );
    assert.equal(createdResp.screen, 'SUCCESS');
    assert.strictEqual((createdResp.data as Record<string, unknown>)?.error_visible, false);
    const mem = getWhatsAppFlowMemoryForTests();
    assert.equal(mem.vendors.length, 1);
    const hydrated = rowToVendor(mem.vendors[0] as unknown as Record<string, unknown>, {
      includeAdminMeta: true,
    });
    const hydratedProd0 = hydrated.products[0] as Record<string, unknown> | undefined;
    assert.equal(
      hydratedProd0?.isEggless,
      undefined,
      'Never invent eggless=true when not confirmed'
    );
    assert.equal(hydrated.orderingConfig?.whatsappNotificationsOptIn, false);
    assert.equal(hydrated.orderingConfig?.marketingOptIn, false);

    // Verify exported Meta Flow JSON version, data_api_version, screens, offer text, and valid visible bindings
    assert.equal(WHATSAPP_VENDOR_SIGNUP_FLOW_JSON.version, '7.3');
    assert.equal(WHATSAPP_VENDOR_SIGNUP_FLOW_JSON.data_api_version, '3.0');
    const screenIds = WHATSAPP_VENDOR_SIGNUP_FLOW_JSON.screens.map((s) => s.id);
    assert.deepEqual(screenIds, ['WELCOME', 'BUSINESS', 'FIRST_ITEM', 'CONSENT', 'SUCCESS']);
    assert.equal(
      JSON.stringify(WHATSAPP_VENDOR_SIGNUP_FLOW_JSON).includes(WHATSAPP_FLOW_OFFER_TEXT),
      true
    );

    // Every affected screen (BUSINESS, FIRST_ITEM, CONSENT) must declare boolean error_visible and use ${data.error_visible}
    for (const affectedId of ['BUSINESS', 'FIRST_ITEM', 'CONSENT'] as const) {
      const scr = WHATSAPP_VENDOR_SIGNUP_FLOW_JSON.screens.find((s) => s.id === affectedId) as
        | {
            id: string;
            data: Record<string, { type: string; __example__: unknown }>;
            layout: { children: Array<Record<string, unknown>> };
          }
        | undefined;
      assert.ok(scr, `Missing screen ${affectedId}`);
      assert.deepEqual(scr.data.error_visible, { type: 'boolean', __example__: false });
      const errCaption = scr.layout.children.find(
        (c) => c.type === 'TextCaption' && c.text === '${data.error_message}'
      );
      assert.ok(errCaption, `Missing error TextCaption on ${affectedId}`);
      assert.equal(errCaption.visible, '${data.error_visible}');
    }

    // Recursively verify NO `visible` property anywhere in the Flow JSON uses comparison expressions
    const checkVisibleBindings = (node: unknown, nodePath = 'flow') => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((item, i) => checkVisibleBindings(item, `${nodePath}[${i}]`));
        return;
      }
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (k === 'visible') {
          const isValidBooleanOrBinding =
            typeof v === 'boolean' ||
            (typeof v === 'string' && /^\$\{data\.[A-Za-z0-9_]+\}$/.test(v));
          assert.equal(
            isValidBooleanOrBinding,
            true,
            `Invalid visible expression at ${nodePath}.visible: ${String(v)}`
          );
          assert.equal(
            /[!=<>]/.test(String(v)),
            false,
            `Comparison expression not allowed in Meta Flow visible at ${nodePath}.visible: ${String(v)}`
          );
        } else {
          checkVisibleBindings(v, `${nodePath}.${k}`);
        }
      }
    };
    checkVisibleBindings(WHATSAPP_VENDOR_SIGNUP_FLOW_JSON);
  });

  // 14. Click-to-WhatsApp keyword replies (LIST/JOIN/BAKERY & CAKE/ORDER/EVENT + Yes/No buttons) + STOP blocks marketing too
  await test('Webhook keyword replies trigger Flow for LIST/JOIN/BAKERY, browse + opt-in buttons for CAKE/ORDER/EVENT, and STOP blocks marketing', async () => {
    setAllEnv();

    assert.equal(detectInboundKeywordIntent('list'), 'vendor_signup');
    assert.equal(detectInboundKeywordIntent('  JOIN '), 'vendor_signup');
    assert.equal(detectInboundKeywordIntent('Hi bakery'), 'vendor_signup');
    assert.equal(detectInboundKeywordIntent('cake'), 'customer_help');
    assert.equal(detectInboundKeywordIntent('ORDER'), 'customer_help');
    assert.equal(detectInboundKeywordIntent('birthday event'), 'customer_help');
    assert.equal(detectInboundKeywordIntent('hello friend'), 'vendor_ad_welcome');
    assert.equal(detectInboundKeywordIntent('Hello! Can I get more info?'), 'vendor_ad_welcome');
    assert.equal(detectInboundKeywordIntent('random xyzzy'), null);

    const outboundPayloads: Array<Record<string, unknown>> = [];
    const mockFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      outboundPayloads.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      return new Response(JSON.stringify({ messages: [{ id: `wamid.KW_${outboundPayloads.length}` }] }), {
        status: 200,
      });
    }) as typeof fetch;

    // 1) Vendor types BAKERY/LIST/VENDOR -> exact general plain-text welcome reply (once only)
    const res1 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848033445',
                      id: 'wamid.IN_BAKERY',
                      type: 'text',
                      text: { body: 'bakery' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(res1.keywordRepliesTriggered, 1);
    assert.equal(outboundPayloads.length, 1);
    assert.equal(outboundPayloads[0].type, 'text');
    assert.equal(
      (outboundPayloads[0].text as Record<string, unknown>).body,
      'Hi thanks for messaging FindMyBites! Add yourself free: www.findmybites.com/for-bakers — add your business name, area, menu/services with pricing. Need help? Reply here.'
    );

    // 2) Customer types CAKE -> customer help + browse link + Yes/No marketing opt-in buttons
    const res2 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848044556',
                      id: 'wamid.IN_CAKE',
                      type: 'text',
                      text: { body: 'CAKE' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(res2.keywordRepliesTriggered, 1);
    assert.equal(outboundPayloads.length, 2);
    const btnInteractive = outboundPayloads[1].interactive as Record<string, unknown>;
    assert.equal(btnInteractive.type, 'button');

    // 3) Customer taps Yes button (FMB_MKT_OPTIN_YES) -> stored in marketing opt-in store
    const res3 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  contacts: [{ wa_id: '919848044556', profile: { name: 'Meera' } }],
                  messages: [
                    {
                      from: '919848044556',
                      id: 'wamid.IN_BTN_YES',
                      type: 'interactive',
                      interactive: {
                        type: 'button_reply',
                        button_reply: { id: 'FMB_MKT_OPTIN_YES', title: 'Yes, send offers' },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(res3.marketingOptInsUpdated, 1);
    const segBeforeStop = await getCustomerMarketingSegments(null);
    assert.equal(segBeforeStop.totalOptedInActive, 1);

    // 4) Customer sends STOP -> suppressed from marketing segments & cannot be sent marketing campaigns
    await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848044556',
                      id: 'wamid.IN_STOP',
                      type: 'text',
                      text: { body: 'STOP' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    const segAfterStop = await getCustomerMarketingSegments(null);
    assert.equal(segAfterStop.totalOptedInActive, 0);
    assert.equal(segAfterStop.totalSuppressedByStop, 1);
  });

  // 15. Customer marketing opt-ins, 2 prepared templates default not_submitted, manual campaign send & CSV safety
  await test('Marketing templates default not_submitted, manual campaign enforces approval & confirmed count, and CSV neutralizes formulas', async () => {
    setAllEnv();

    const initialSettings = await getAdminWhatsAppSettings(null);
    assert.equal(
      initialSettings.marketingTemplates.customer_cakes_offer.manualApprovalStatus,
      'not_submitted'
    );
    assert.equal(
      initialSettings.marketingTemplates.customer_event_services.manualApprovalStatus,
      'not_submitted'
    );

    await recordCustomerMarketingOptIn(null, {
      phone: '+919848055661',
      optedIn: true,
      source: 'lead_quote_form',
      name: '=HYPERLINK("http://evil")',
      city: 'Hyderabad',
      area: 'Gachibowli',
      category: 'Bakers & Cakes',
    });
    await recordCustomerMarketingOptIn(null, {
      phone: '+919848055662',
      optedIn: true,
      source: 'direct_order_checkout',
      name: 'Kiran',
      city: 'Hyderabad',
      area: 'Jubilee Hills',
      category: 'Catering',
    });

    const segs = await getCustomerMarketingSegments(null, {
      area: 'Gachibowli',
      category: 'Bakers & Cakes',
    });
    assert.equal(segs.totalOptedInActive, 2);
    assert.equal(segs.filteredCount, 1);

    // CSV export must neutralize spreadsheet formula injection while preserving +91 E.164 phone
    const csv = await exportCustomerMarketingOptInsCsv(null);
    assert.equal(csv.includes('+919848055661'), true);
    assert.equal(csv.includes("'=HYPERLINK"), true, 'CSV formula prefix must be neutralized');

    // Sending unapproved template MUST fail closed
    let sendCalls = 0;
    const mockFetch = (async () => {
      sendCalls += 1;
      return new Response(JSON.stringify({ messages: [{ id: `wamid.MKT_${sendCalls}` }] }), {
        status: 200,
      });
    }) as typeof fetch;

    const blockedNotApproved = await sendManualMarketingCampaign(null, {
      templateKey: 'customer_cakes_offer',
      area: 'Gachibowli',
      confirmedRecipientCount: 1,
      fetchImpl: mockFetch,
    });
    assert.equal(blockedNotApproved.ok, false);
    assert.equal(sendCalls, 0);

    // Mark approved manually in Admin settings
    await updateAdminWhatsAppSettings(null, {
      marketingTemplates: {
        customer_cakes_offer: {
          languageCode: 'en',
          manualApprovalStatus: 'approved',
        },
      },
    });

    // Wrong confirmed count -> blocked
    const blockedCountMismatch = await sendManualMarketingCampaign(null, {
      templateKey: 'customer_cakes_offer',
      area: 'Gachibowli',
      confirmedRecipientCount: 2,
      fetchImpl: mockFetch,
    });
    assert.equal(blockedCountMismatch.ok, false);
    assert.equal(sendCalls, 0);

    // Exact confirmed count -> sends ONLY to the 1 matched opted-in recipient
    const okCampaign = await sendManualMarketingCampaign(null, {
      templateKey: 'customer_cakes_offer',
      area: 'Gachibowli',
      confirmedRecipientCount: 1,
      fetchImpl: mockFetch,
    });
    assert.equal(okCampaign.ok, true);
    assert.equal(okCampaign.matchedCount, 1);
    assert.equal(okCampaign.sentCount, 1);
    assert.equal(sendCalls, 1);
  });

  // 16. Public Vendors API Allowlist Regression Test
  await test('Public Vendors API allowlist strips claimedByToken, ownerId, utmAttribution, createdAt, and all internal/secret keys', () => {
    const rawDbRow: Record<string, unknown> = {
      id: 'vendor-sec-test-1',
      slug: 'sweet-crumb-hyd',
      owner_id: 'firebase_uid_secret_owner_12345',
      claimed_by_token: 'claim_secret_token_should_never_leak',
      claim_status: 'claimed',
      name: 'Sweet Crumb Bakery',
      category: 'Bakers & Cakes',
      city: 'Hyderabad',
      area: 'Banjara Hills',
      country: 'India',
      rating: 4.9,
      review_count: 12,
      starting_price_usd: 15,
      tagline: 'Fresh eggless celebration cakes',
      description: 'Home bakery in Banjara Hills.',
      whatsapp_number: '919848011111',
      image: 'https://cdn.findmybites.com/cake.jpg',
      verified: true,
      featured: false,
      status: 'active',
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-12T10:00:00.000Z',
      utm_source: 'instagram',
      utm_medium: 'paid',
      utm_campaign: 'internal_secret_campaign',
      products: [
        {
          id: 'prod-1',
          name: 'Chocolate Truffle',
          priceUsd: 15,
          description: 'Rich chocolate',
          image: 'https://cdn.findmybites.com/p1.jpg',
        },
      ],
      custom_links: [
        { id: 'link-1', label: 'Instagram', url: 'https://instagram.com/sweetcrumb' },
        {
          id: '__fmb_ordering_config__',
          label: '__internal_ordering_config__',
          url: 'https://www.findmybites.com',
          config: {
            directOrderingEnabled: true,
            acceptsDelivery: true,
            acceptsPickup: true,
            whatsappNotificationsOptIn: true,
            whatsappNotificationsOptInAtIso: '2026-12-10T10:00:00.000Z',
            whatsappNotificationsOptInSource: 'whatsapp_flow',
            marketingOptIn: true,
            marketingOptInAtIso: '2026-12-10T10:00:00.000Z',
            marketingOptInSource: 'whatsapp_flow',
          },
        },
        {
          id: '__fmb_wa_flow_meta__',
          label: '__internal_wa_flow_meta__',
          url: 'https://www.findmybites.com',
          meta: {
            source: 'whatsapp_flow',
            ownerName: 'Private Owner Name',
            submittedAtIso: '2026-12-10T10:00:00.000Z',
            duplicatePhoneFlaggedAtIso: '2026-12-11T10:00:00.000Z',
          },
        },
        {
          id: '__fmb_legal_consent__',
          label: '__internal_legal_consent__',
          url: 'https://www.findmybites.com',
          consent: {
            leadTermsAcceptedAt: '2026-12-10T10:00:00.000Z',
            leadTermsVersion: '2026-12-05',
          },
        },
      ],
    };

    const vendor = rowToVendor(rawDbRow);
    const publicVendor = toPublicVendorResponse(vendor);

    // Every returned top-level key MUST be in PUBLIC_VENDOR_ALLOWLIST_KEYS
    const allowSet = new Set<string>(PUBLIC_VENDOR_ALLOWLIST_KEYS);
    for (const key of Object.keys(publicVendor)) {
      assert.equal(allowSet.has(key), true, `Unexpected non-allowlisted key in public vendor: ${key}`);
    }

    // Explicitly forbidden fields must NEVER appear
    const forbiddenKeys = [
      'claimedByToken',
      'claimed_by_token',
      'ownerId',
      'owner_id',
      'utmAttribution',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'createdAt',
      'created_at',
      'whatsappFlowMeta',
      'leadTermsAcceptedAt',
      'leadTermsVersion',
    ];
    for (const bad of forbiddenKeys) {
      assert.equal(
        bad in publicVendor,
        false,
        `Public vendor response must NEVER contain "${bad}"`
      );
    }

    // Deep scan: no key matching token/secret/hash/passphrase/private AND no leaked values
    const serialized = JSON.stringify(publicVendor);
    assert.equal(serialized.includes('claim_secret_token_should_never_leak'), false);
    assert.equal(serialized.includes('firebase_uid_secret_owner_12345'), false);
    assert.equal(serialized.includes('internal_secret_campaign'), false);
    assert.equal(serialized.includes('Private Owner Name'), false);
    assert.equal(serialized.includes('whatsappNotificationsOptInAtIso'), false);
    assert.equal(serialized.includes('marketingOptIn'), false);

    const checkKeysRecursive = (obj: unknown, pathPrefix = '') => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) {
        obj.forEach((item, idx) => checkKeysRecursive(item, `${pathPrefix}[${idx}]`));
        return;
      }
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        assert.equal(
          /(token|secret|hash|passphrase|private)/i.test(k),
          false,
          `Sensitive key pattern leaked in public vendor response at ${pathPrefix}.${k}`
        );
        checkKeysRecursive(v, `${pathPrefix}.${k}`);
      }
    };
    checkKeysRecursive(publicVendor, 'vendor');
  });

  // 17. Admin-only signWhatsAppFlowPublicKey: PEM normalization, RSA-2048 check, single-field POST, full scrubbed Meta error, safe logs
  await test('signWhatsAppFlowPublicKey normalizes quoted/flattened PEM, validates RSA-2048 before POST, returns full scrubbed Meta error, and never leaks keys/tokens', async () => {
    clearAllEnv();
    let calls = 0;
    const neverFetch = (async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const missingAll = await signWhatsAppFlowPublicKey({ fetchImpl: neverFetch });
    assert.equal(missingAll.ok, false);
    assert.equal(missingAll.httpStatus, 503);
    assert.equal(calls, 0);

    // Missing WHATSAPP_FLOW_PUBLIC_KEY only -> fail closed
    setAllEnv();
    delete process.env.WHATSAPP_FLOW_PUBLIC_KEY;
    const missingPub = await signWhatsAppFlowPublicKey({ fetchImpl: neverFetch });
    assert.equal(missingPub.ok, false);
    assert.equal(missingPub.httpStatus, 503);
    assert.equal(calls, 0);

    // Non-2048 RSA key (e.g. RSA-1024) -> rejected BEFORE calling Meta
    const rsa1024 = crypto.generateKeyPairSync('rsa', {
      modulusLength: 1024,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    setAllEnv();
    process.env.WHATSAPP_FLOW_PUBLIC_KEY = rsa1024.publicKey;
    const badBits = await signWhatsAppFlowPublicKey({ fetchImpl: neverFetch });
    assert.equal(badBits.ok, false);
    assert.equal(badBits.httpStatus, 400);
    assert.equal(badBits.diagnostics?.pemValid, false);
    assert.equal(badBits.diagnostics?.modulusBits, 1024);
    assert.equal(calls, 0);

    // Quoted + space-flattened single-line PEM (as Hostinger UI often stores multiline secrets)
    setAllEnv();
    const flattenedQuotedPem = `"${FLOW_KEYPAIR.publicKey.replace(/\n+/g, ' ').trim()}"`;
    process.env.WHATSAPP_FLOW_PUBLIC_KEY = flattenedQuotedPem;

    const infoLogs: string[] = [];
    const origInfo = console.info;
    console.info = (...args: unknown[]) => {
      infoLogs.push(args.map((a) => String(a)).join(' '));
    };

    const seenRequests: Array<{ method: string; url: string; contentType?: string; body?: string }> = [];
    const okFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method || 'GET');
      const headers = (init?.headers || {}) as Record<string, string>;
      assert.equal(headers.Authorization, `Bearer ${SENTINEL_TOKEN}`);
      assert.equal(
        url,
        `https://graph.facebook.com/v27.0/${SENTINEL_PHONE_ID}/whatsapp_business_encryption`
      );
      seenRequests.push({
        method,
        url,
        contentType: headers['Content-Type'],
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      if (method === 'POST') {
        assert.equal(headers['Content-Type'], 'application/x-www-form-urlencoded');
        const params = new URLSearchParams(String(init?.body || ''));
        assert.deepEqual(
          Array.from(params.keys()),
          ['business_public_key'],
          'POST body must contain ONLY single field business_public_key'
        );
        assert.equal(params.get('business_public_key')?.trim(), FLOW_KEYPAIR.publicKey.trim());
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              business_public_key: FLOW_KEYPAIR.publicKey,
              business_public_key_signature_status: 'VALID',
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    let signed;
    try {
      signed = await signWhatsAppFlowPublicKey({ fetchImpl: okFetch });
    } finally {
      console.info = origInfo;
    }

    assert.equal(signed.ok, true);
    assert.equal(signed.signatureStatus, 'VALID');
    assert.equal(signed.diagnostics?.pemValid, true);
    assert.equal(signed.diagnostics?.phoneIdLast4, SENTINEL_PHONE_ID.slice(-4));
    assert.equal(signed.diagnostics?.modulusBits, 2048);
    assert.match(String(signed.diagnostics?.keyFingerprint || ''), /^sha256:[a-f0-9]{16}$/);
    assert.equal(seenRequests.length, 2);
    assert.equal(seenRequests[0].method, 'POST');
    assert.equal(seenRequests[1].method, 'GET');

    // Verify logs have scrubbed metadata and ZERO key/token values
    const joinedInfo = infoLogs.join('\n');
    assert.equal(joinedInfo.includes(`phoneIdLast4=${SENTINEL_PHONE_ID.slice(-4)}`), true);
    assert.equal(joinedInfo.includes('pemValid=yes'), true);
    assert.equal(joinedInfo.includes(SENTINEL_TOKEN), false);
    assert.equal(joinedInfo.includes('BEGIN PUBLIC KEY'), false);

    const signedSerialized = JSON.stringify(signed);
    assert.equal(signedSerialized.includes(SENTINEL_TOKEN), false);
    assert.equal(signedSerialized.includes('BEGIN PUBLIC KEY'), false);
    assert.equal(signedSerialized.includes('BEGIN PRIVATE KEY'), false);

    // Meta error path: returns full scrubbed message, type, code, error_subcode, error_data.details, fbtrace_id
    const errFetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            message: `(#100) Invalid parameter with token ${SENTINEL_TOKEN}`,
            type: 'OAuthException',
            code: 100,
            error_subcode: 2388001,
            error_data: {
              details: `Public key invalid ${FLOW_KEYPAIR.publicKey.slice(0, 60)}`,
            },
            fbtrace_id: 'AbCdEf123456Trace',
          },
        }),
        { status: 400 }
      )) as typeof fetch;

    const failed = await signWhatsAppFlowPublicKey({ fetchImpl: errFetch });
    assert.equal(failed.ok, false);
    assert.equal(failed.httpStatus, 400);
    assert.equal(failed.metaError?.type, 'OAuthException');
    assert.equal(failed.metaError?.code, 100);
    assert.equal(failed.metaError?.error_subcode, 2388001);
    assert.equal(failed.metaError?.fbtrace_id, 'AbCdEf123456Trace');
    assert.ok(failed.metaError?.details);
    const failedSerialized = JSON.stringify(failed);
    assert.equal(failedSerialized.includes(SENTINEL_TOKEN), false);
    assert.equal(failedSerialized.includes('BEGIN PUBLIC KEY'), false);
  });

  // 18. Client bundle (dist/) scan — ensure no WhatsApp secret env vars, Flow keys, or tokens leak into frontend build
  await test('Built client bundle (dist/) contains zero WhatsApp or Flow secret env var names or tokens', () => {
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
      'WHATSAPP_FLOW_PRIVATE_KEY',
      'WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE',
      'WHATSAPP_FLOW_PUBLIC_KEY',
      'WHATSAPP_FLOW_ID',
      'BEGIN PRIVATE KEY',
      'BEGIN PUBLIC KEY',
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

  // 19. Simulated signed webhook LIST payload (no WHATSAPP_FLOW_ID) -> fallback reply + plain-text 400 fallback + scrubbed activity log
  await test('Signed POST /api/whatsapp/webhook LIST without WHATSAPP_FLOW_ID sends cta_url fallback, auto-falls back to text on 400, and logs scrubbed diagnostics', async () => {
    setAllEnv();
    const origAppUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    delete process.env.WHATSAPP_FLOW_ID;
    // Also verify accidental surrounding quotes on env vars are stripped cleanly
    process.env.WHATSAPP_APP_SECRET = `"${SENTINEL_APP_SECRET}"`;
    process.env.WHATSAPP_ACCESS_TOKEN = `"${SENTINEL_TOKEN}"`;

    const origFetch = globalThis.fetch;
    const outboundRequests: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      outboundRequests.push({
        url: String(input),
        auth: String((init?.headers as Record<string, string>)?.Authorization || ''),
        body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
      });
      return new Response(
        JSON.stringify({ messages: [{ id: `wamid.FALLBACK_${outboundRequests.length}` }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const listPayload = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: SENTINEL_WABA_ID,
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    display_phone_number: '917799874374',
                    phone_number_id: SENTINEL_PHONE_ID,
                  },
                  messages: [
                    {
                      from: '919848077889',
                      id: 'wamid.IN_LIST_1',
                      type: 'text',
                      text: { body: 'List' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      const res = await invokeWebhook({
        method: 'POST',
        url: '/api/whatsapp/webhook',
        headers: { 'x-hub-signature-256': signPayload(listPayload, SENTINEL_APP_SECRET) },
        rawBody: listPayload,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(outboundRequests.length, 1, 'Expected exactly 1 general vendor reply');
      assert.equal(
        outboundRequests[0].url,
        `https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${SENTINEL_PHONE_ID}/messages`
      );
      assert.equal(outboundRequests[0].auth, `Bearer ${SENTINEL_TOKEN}`);
      assert.equal(outboundRequests[0].body.to, '919848077889');
      assert.equal(outboundRequests[0].body.type, 'text');
      assert.equal(
        (outboundRequests[0].body.text as Record<string, unknown>).body,
        'Hi thanks for messaging FindMyBites! Add yourself free: www.findmybites.com/for-bakers — add your business name, area, menu/services with pricing. Need help? Reply here.'
      );

      const adminAfterList = await getAdminWhatsAppSettings(null);
      assert.equal(adminAfterList.lastWebhookKind, 'message');
      assert.equal(adminAfterList.lastWebhookField, 'messages');
      assert.equal(adminAfterList.recentWebhookEvents[0]?.keywordMatched, 'vendor_signup');
      assert.equal(adminAfterList.recentWebhookEvents[0]?.replyResult, 'sent:text');
      assert.equal(adminAfterList.recentSendAudit[0]?.ok, true);
      assert.equal(adminAfterList.recentSendAudit[0]?.trigger, 'keyword_reply');
      assert.equal(adminAfterList.recentSendAudit[0]?.toLast4, '7889');
      assert.equal(JSON.stringify(adminAfterList).includes(SENTINEL_TOKEN), false);

      // Re-sending LIST or Hello from the same vendor must NOT send a duplicate reply
      const listPayload2 = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: SENTINEL_WABA_ID,
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: {
                    display_phone_number: '917799874374',
                    phone_number_id: SENTINEL_PHONE_ID,
                  },
                  messages: [
                    {
                      from: '919848077889',
                      id: 'wamid.IN_LIST_2',
                      type: 'text',
                      text: { body: 'Hello LIST' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      const res2 = await invokeWebhook({
        method: 'POST',
        url: '/api/whatsapp/webhook',
        headers: { 'x-hub-signature-256': signPayload(listPayload2, SENTINEL_APP_SECRET) },
        rawBody: listPayload2,
      });
      assert.equal(res2.statusCode, 200);
      assert.equal(outboundRequests.length, 1, 'Second LIST/Hello from same vendor must NOT duplicate reply');

      const adminAfterDup = await getAdminWhatsAppSettings(null);
      assert.equal(adminAfterDup.recentWebhookEvents[0]?.replyResult, 'skipped:already_greeted');

      // Now simulate Meta returning HTTP 400 on interactive customer CAKE reply -> auto-falls back to plain text!
      outboundRequests.length = 0;
      let callIdx = 0;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        callIdx += 1;
        outboundRequests.push({
          url: String(input),
          auth: String((init?.headers as Record<string, string>)?.Authorization || ''),
          body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
        });
        if (callIdx === 1) {
          return new Response(
            JSON.stringify({
              error: {
                message: `(#100) button unsupported token=${SENTINEL_TOKEN}`,
                code: 100,
                error_subcode: 2494055,
                fbtrace_id: 'FbTraceFallback123',
              },
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.TEXT_FALLBACK_1' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      const cakePayload = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: SENTINEL_WABA_ID,
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: {
                    display_phone_number: '917799874374',
                    phone_number_id: SENTINEL_PHONE_ID,
                  },
                  messages: [
                    {
                      from: '919848077890',
                      id: 'wamid.IN_CAKE_FB',
                      type: 'text',
                      text: { body: 'CAKE' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      const resCake = await invokeWebhook({
        method: 'POST',
        url: '/api/whatsapp/webhook',
        headers: { 'x-hub-signature-256': signPayload(cakePayload, SENTINEL_APP_SECRET) },
        rawBody: cakePayload,
      });
      assert.equal(resCake.statusCode, 200);
      assert.equal(outboundRequests.length, 2, 'Expected primary customer button + plain-text fallback');
      assert.equal(outboundRequests[1].body.type, 'text');
      assert.match(
        String((outboundRequests[1].body.text as Record<string, unknown>).body),
        /Looking for custom cakes, home food, catering, or party services\?/
      );

      const adminAfterFb = await getAdminWhatsAppSettings(null);
      assert.equal(adminAfterFb.recentWebhookEvents[0]?.replyResult, 'sent:text_fallback');
      assert.equal(adminAfterFb.recentSendAudit[0]?.templateName, 'keyword:customer_help(text_fallback)');
      assert.equal(JSON.stringify(adminAfterFb).includes(SENTINEL_TOKEN), false);
    } finally {
      globalThis.fetch = origFetch;
      if (origAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = origAppUrl;
    }
  });

  // 20. Coexistence echo loop guard + STOP blocks LIST + signature rejection logged + Supabase NOT NULL columns
  await test('Own echoes and Coexistence smb_message_echoes/history trigger zero replies, STOP blocks LIST, signature rejections log safely, and Supabase upsert sets NOT NULL columns', async () => {
    setAllEnv();
    delete process.env.WHATSAPP_FLOW_ID;

    let outboundCalls = 0;
    const mockFetch = (async () => {
      outboundCalls += 1;
      return new Response(JSON.stringify({ messages: [{ id: `wamid.OUT_${outboundCalls}` }] }), {
        status: 200,
      });
    }) as typeof fetch;

    // 1) Coexistence smb_message_echoes containing "LIST" -> ZERO reply (no loop!)
    const echoRes = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'smb_message_echoes',
                value: {
                  metadata: {
                    display_phone_number: '917799874374',
                    phone_number_id: SENTINEL_PHONE_ID,
                  },
                  message_echoes: [
                    {
                      from: '917799874374',
                      to: '919848077889',
                      id: 'wamid.ECHO_1',
                      type: 'text',
                      text: { body: 'LIST' },
                    },
                  ],
                },
              },
              {
                field: 'history',
                value: {
                  metadata: { phone_number_id: SENTINEL_PHONE_ID },
                  history: [],
                },
              },
              {
                field: 'messages',
                value: {
                  metadata: {
                    display_phone_number: '+91 77998 74374',
                    phone_number_id: SENTINEL_PHONE_ID,
                  },
                  messages: [
                    {
                      from: '917799874374',
                      id: 'wamid.SELF_ECHO_1',
                      type: 'text',
                      text: { body: 'LIST' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(echoRes.keywordRepliesTriggered, 0);
    assert.equal(outboundCalls, 0, 'Own echoes and history sync must NEVER trigger outbound replies');

    const settingsAfterEcho = await getAdminWhatsAppSettings(null);
    const kinds = settingsAfterEcho.recentWebhookEvents.map((e) => e.kind);
    assert.equal(kinds.includes('smb_echo'), true);
    assert.equal(kinds.includes('history'), true);

    // 2) STOP then LIST -> STOP blocks LIST with skipped:opted_out and zero outbound calls
    await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { display_phone_number: '917799874374', phone_number_id: SENTINEL_PHONE_ID },
                  messages: [
                    { from: '919848066778', id: 'wamid.STOP_20', type: 'text', text: { body: 'STOP' } },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );

    const listAfterStop = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { display_phone_number: '917799874374', phone_number_id: SENTINEL_PHONE_ID },
                  messages: [
                    { from: '919848066778', id: 'wamid.LIST_AFTER_STOP', type: 'text', text: { body: 'LIST' } },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(listAfterStop.keywordRepliesTriggered, 0);
    assert.equal(outboundCalls, 0, 'STOPped number must NEVER receive keyword replies');
    const settingsAfterStop = await getAdminWhatsAppSettings(null);
    assert.equal(settingsAfterStop.recentWebhookEvents[0]?.keywordMatched, 'vendor_signup');
    assert.equal(settingsAfterStop.recentWebhookEvents[0]?.replyResult, 'skipped:opted_out');
    assert.equal(settingsAfterStop.recentSendAudit[0]?.reason, 'opted_out');

    // 3) Bad webhook signature -> returns 401 and records scrubbed signature_rejected event
    const badSigRes = await invokeWebhook({
      method: 'POST',
      url: '/api/whatsapp/webhook',
      headers: { 'x-hub-signature-256': signPayload('{"entry":[]}', 'WRONG_SECRET') },
      rawBody: '{"entry":[]}',
    });
    assert.equal(badSigRes.statusCode, 401);
    const settingsAfterBadSig = await getAdminWhatsAppSettings(null);
    assert.equal(settingsAfterBadSig.lastWebhookKind, 'signature_rejected');
    assert.equal(settingsAfterBadSig.recentWebhookEvents[0]?.kind, 'signature_rejected');
    assert.equal(JSON.stringify(settingsAfterBadSig).includes(SENTINEL_APP_SECRET), false);

    // 4) Regression: saveWhatsAppCloudState Supabase upsert includes NOT NULL columns (site_title, site_description, updated_by)
    let upsertedRow: Record<string, unknown> | null = null;
    const mockSupabase = {
      from(table: string) {
        assert.equal(table, 'site_settings');
        return {
          upsert(row: Record<string, unknown>) {
            upsertedRow = row;
            return Promise.resolve({ error: null });
          },
        };
      },
    } as unknown as Parameters<typeof saveWhatsAppCloudState>[0];

    await saveWhatsAppCloudState(mockSupabase, createDefaultWhatsAppCloudState());
    assert.ok(upsertedRow, 'Expected site_settings upsert call');
    assert.ok(typeof (upsertedRow as Record<string, unknown>).site_title === 'string' && ((upsertedRow as Record<string, unknown>).site_title as string).length > 0);
    assert.ok(typeof (upsertedRow as Record<string, unknown>).site_description === 'string' && ((upsertedRow as Record<string, unknown>).site_description as string).length > 0);
    assert.ok(typeof (upsertedRow as Record<string, unknown>).updated_by === 'string' && ((upsertedRow as Record<string, unknown>).updated_by as string).length > 0);
  });

  // =========================================================================
  // 21. WABA subscribed_apps management: GET empty -> POST (no override) -> re-GET,
  //     already subscribed -> no duplicate POST, webhook_configuration check,
  //     Meta error scrubbing, fail-closed env check, zero secret leaks
  // =========================================================================
  await test('21. manageWabaAppSubscription subscribes WABA cleanly, skips duplicate POST, checks phone webhook_configuration, scrubs errors & logs', async () => {
    // 1) Fail closed when env missing
    clearAllEnv();
    let unexpectedCalls = 0;
    const missingEnvRes = await manageWabaAppSubscription({
      subscribeIfMissing: true,
      fetchImpl: (async () => {
        unexpectedCalls += 1;
        return new Response('{}', { status: 200 });
      }) as typeof fetch,
    });
    assert.equal(missingEnvRes.ok, false);
    assert.equal(missingEnvRes.httpStatus, 503);
    assert.equal(unexpectedCalls, 0);

    // 2) Mocked GET empty -> POST (no callback override) -> re-GET subscribed + webhook_configuration override check
    setAllEnv();
    const capturedLogs: string[] = [];
    const origInfo = console.info;
    const origWarn = console.warn;
    console.info = (...args: unknown[]) => {
      capturedLogs.push(args.map((a) => String(a)).join(' '));
    };
    console.warn = (...args: unknown[]) => {
      capturedLogs.push(args.map((a) => String(a)).join(' '));
    };

    try {
      const calls: Array<{ url: string; method: string; body: unknown; auth: string }> = [];
      let subscribedAppsGetCount = 0;

      const subscribeMockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        const method = String(init?.method || 'GET').toUpperCase();
        const headers = (init?.headers || {}) as Record<string, string>;
        calls.push({
          url,
          method,
          body: init?.body,
          auth: headers.Authorization || headers.authorization || '',
        });

        if (url.endsWith(`/${SENTINEL_WABA_ID}/subscribed_apps`) && method === 'GET') {
          subscribedAppsGetCount += 1;
          if (subscribedAppsGetCount === 1) {
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
          }
          return new Response(
            JSON.stringify({
              data: [
                {
                  whatsapp_business_api_data: {
                    id: '1652194425660805',
                    name: 'Findmybites',
                    link: 'https://www.facebook.com/games/?app_id=1652194425660805',
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (url.endsWith(`/${SENTINEL_WABA_ID}/subscribed_apps`) && method === 'POST') {
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }

        if (url.includes(`/${SENTINEL_PHONE_ID}?fields=webhook_configuration`) && method === 'GET') {
          return new Response(
            JSON.stringify({
              id: SENTINEL_PHONE_ID,
              webhook_configuration: {
                application: 'https://www.findmybites.com/api/whatsapp/webhook?verify=secret',
                phone_number: 'https://alternate.example.com/override?token=' + SENTINEL_TOKEN,
              },
            }),
            { status: 200 }
          );
        }

        throw new Error(`Unexpected Graph API request: ${method} ${url}`);
      };

      const subRes = await manageWabaAppSubscription({
        subscribeIfMissing: true,
        fetchImpl: subscribeMockFetch,
      });

      assert.equal(subRes.ok, true);
      assert.equal(subRes.mode, 'subscribe');
      assert.equal(subRes.alreadySubscribed, false);
      assert.equal(subRes.postPerformed, true);
      assert.equal(subRes.targetAppSubscribed, true);
      assert.equal(subRes.diagnostics.graphVersion, WHATSAPP_GRAPH_API_VERSION);
      assert.equal(subRes.diagnostics.wabaIdLast4, SENTINEL_WABA_ID.slice(-4));
      assert.equal(subRes.diagnostics.phoneIdLast4, SENTINEL_PHONE_ID.slice(-4));

      // Verify exact sequence: GET -> POST (no body/callback override) -> GET -> GET webhook_configuration
      assert.equal(calls.length, 4);
      assert.equal(calls[0].method, 'GET');
      assert.equal(
        calls[0].url,
        `https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${SENTINEL_WABA_ID}/subscribed_apps`
      );
      assert.equal(calls[1].method, 'POST');
      assert.equal(calls[1].url, calls[0].url);
      assert.equal(calls[1].body, undefined, 'POST subscribed_apps must NOT send any callback override body');
      assert.equal(calls[1].auth, `Bearer ${SENTINEL_TOKEN}`);
      assert.equal(calls[2].method, 'GET');
      assert.equal(calls[2].url, calls[0].url);
      assert.equal(calls[3].method, 'GET');
      assert.equal(
        calls[3].url,
        `https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${SENTINEL_PHONE_ID}?fields=webhook_configuration`
      );

      // Subscribed apps must ONLY contain { id, name } (no link or extraneous fields)
      assert.equal(subRes.subscribedApps.length, 1);
      assert.deepEqual(Object.keys(subRes.subscribedApps[0]).sort(), ['id', 'name']);
      assert.equal(subRes.subscribedApps[0].id, '1652194425660805');
      assert.equal(subRes.subscribedApps[0].name, 'Findmybites');

      // Phone webhook_configuration detects alternate override and strips query strings/secrets
      assert.equal(subRes.webhookConfiguration?.checked, true);
      assert.equal(subRes.webhookConfiguration?.hasAlternateCallbackOverride, true);
      assert.equal(subRes.webhookConfiguration?.phoneNumberOverridePresent, true);
      assert.equal(
        subRes.webhookConfiguration?.phoneNumberOverrideUrl,
        'https://alternate.example.com/override'
      );
      assert.equal(
        subRes.webhookConfiguration?.applicationCallbackUrl,
        'https://www.findmybites.com/api/whatsapp/webhook'
      );

      // Zero token leaks in returned JSON or logs
      assert.equal(JSON.stringify(subRes).includes(SENTINEL_TOKEN), false);
      assert.equal(capturedLogs.join('\n').includes(SENTINEL_TOKEN), false);

      // 3) Already subscribed -> NO duplicate POST
      const alreadyCalls: Array<{ url: string; method: string }> = [];
      const alreadyMockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        const method = String(init?.method || 'GET').toUpperCase();
        alreadyCalls.push({ url, method });

        if (url.endsWith(`/${SENTINEL_WABA_ID}/subscribed_apps`) && method === 'GET') {
          return new Response(
            JSON.stringify({
              data: [
                {
                  whatsapp_business_api_data: {
                    id: '1652194425660805',
                    name: 'Findmybites',
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (url.includes(`/${SENTINEL_PHONE_ID}?fields=webhook_configuration`) && method === 'GET') {
          return new Response(
            JSON.stringify({
              id: SENTINEL_PHONE_ID,
              webhook_configuration: {
                application: 'https://www.findmybites.com/api/whatsapp/webhook',
              },
            }),
            { status: 200 }
          );
        }

        throw new Error(`Unexpected call when already subscribed: ${method} ${url}`);
      };

      const alreadyRes = await manageWabaAppSubscription({
        subscribeIfMissing: true,
        fetchImpl: alreadyMockFetch,
      });
      assert.equal(alreadyRes.ok, true);
      assert.equal(alreadyRes.alreadySubscribed, true);
      assert.equal(alreadyRes.postPerformed, false);
      assert.equal(alreadyRes.targetAppSubscribed, true);
      assert.equal(
        alreadyCalls.filter((c) => c.method === 'POST').length,
        0,
        'Already-subscribed WABA must NOT send duplicate POST'
      );
      assert.equal(alreadyRes.webhookConfiguration?.checked, true);
      assert.equal(alreadyRes.webhookConfiguration?.hasAlternateCallbackOverride, false);

      // 4) Meta error on POST -> returns full scrubbed error (code, error_subcode, message, fbtrace_id) with zero token leak
      const metaErrMockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        const method = String(init?.method || 'GET').toUpperCase();

        if (url.endsWith(`/${SENTINEL_WABA_ID}/subscribed_apps`) && method === 'GET') {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }

        if (url.endsWith(`/${SENTINEL_WABA_ID}/subscribed_apps`) && method === 'POST') {
          return new Response(
            JSON.stringify({
              error: {
                message: `(#200) Permissions error for token ${SENTINEL_TOKEN}`,
                type: 'OAuthException',
                code: 200,
                error_subcode: 33,
                error_data: { details: 'Missing whatsapp_business_management permission' },
                fbtrace_id: 'A1B2C3_TRACE_TEST',
              },
            }),
            { status: 403 }
          );
        }

        if (url.includes(`/${SENTINEL_PHONE_ID}?fields=webhook_configuration`) && method === 'GET') {
          return new Response(
            JSON.stringify({
              id: SENTINEL_PHONE_ID,
              webhook_configuration: {
                application: 'https://www.findmybites.com/api/whatsapp/webhook',
              },
            }),
            { status: 200 }
          );
        }

        throw new Error(`Unexpected Meta error test call: ${method} ${url}`);
      };

      const errRes = await manageWabaAppSubscription({
        subscribeIfMissing: true,
        fetchImpl: metaErrMockFetch,
      });
      assert.equal(errRes.ok, false);
      assert.equal(errRes.httpStatus, 403);
      assert.equal(errRes.postPerformed, true);
      assert.equal(errRes.metaError?.code, 200);
      assert.equal(errRes.metaError?.error_subcode, 33);
      assert.equal(errRes.metaError?.fbtrace_id, 'A1B2C3_TRACE_TEST');
      assert.equal(errRes.metaError?.details, 'Missing whatsapp_business_management permission');
      assert.ok(errRes.metaError?.message?.includes('[REDACTED]'));
      assert.equal(JSON.stringify(errRes).includes(SENTINEL_TOKEN), false);
      assert.equal(capturedLogs.join('\n').includes(SENTINEL_TOKEN), false);
    } finally {
      console.info = origInfo;
      console.warn = origWarn;
    }
  });

  // =========================================================================
  // 22. Admin route guard: /api/db/admin/whatsapp/waba-subscription requires
  //     authenticated Admin (unauthenticated GET & POST -> HTTP 401, no leaks)
  // =========================================================================
  await test('22. Unauthenticated GET & POST /api/db/admin/whatsapp/waba-subscription return 401 with zero secret leakage', async () => {
    setAllEnv();
    const app = express();
    app.use(express.json());
    app.use('/api/db', createSupabaseApiRouter());

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const getResp = await fetch(`${baseUrl}/api/db/admin/whatsapp/waba-subscription`, {
        method: 'GET',
      });
      const getBody = await getResp.text();
      assert.equal(getResp.status, 401, `Expected 401 for unauthenticated GET, got ${getResp.status}`);
      assert.equal(getBody.includes(SENTINEL_TOKEN), false);
      assert.equal(getBody.includes(SENTINEL_WABA_ID), false);

      const postResp = await fetch(`${baseUrl}/api/db/admin/whatsapp/waba-subscription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const postBody = await postResp.text();
      assert.equal(postResp.status, 401, `Expected 401 for unauthenticated POST, got ${postResp.status}`);
      assert.equal(postBody.includes(SENTINEL_TOKEN), false);
      assert.equal(postBody.includes(SENTINEL_WABA_ID), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // =========================================================================
  // 23. Exact 5 Meta-approved templates prefilled + admin_new_lead_copy blocked
  //     until Meta approves + adminAlertPhone never hardcoded & blocks sender
  // =========================================================================
  await test('23. Prefills exact 5 Meta-approved templates, keeps admin_new_lead_copy not_submitted, and blocks FindMyBites sender +91 77998 74374', async () => {
    setAllEnv();
    delete process.env.WHATSAPP_ADMIN_ALERT_PHONE;
    resetWhatsAppMemoryStateForTests();

    const settings = await getAdminWhatsAppSettings(null);
    assert.equal(settings.adminAlertPhone, '', 'Admin Alert WhatsApp number must never be hardcoded');

    // Verify exact 5 Active/Approved Meta templates (checked 22 Dec 2026)
    assert.deepEqual(
      {
        admin_new_listing: [
          settings.triggers.admin_new_listing.templateName,
          settings.triggers.admin_new_listing.manualApprovalStatus,
          settings.triggers.admin_new_listing.enabled,
        ],
        vendor_welcome: [
          settings.triggers.vendor_welcome.templateName,
          settings.triggers.vendor_welcome.manualApprovalStatus,
          settings.triggers.vendor_welcome.enabled,
        ],
        vendor_new_order_or_lead: [
          settings.triggers.vendor_new_order_or_lead.templateName,
          settings.triggers.vendor_new_order_or_lead.manualApprovalStatus,
          settings.triggers.vendor_new_order_or_lead.enabled,
        ],
        customer_confirmation: [
          settings.triggers.customer_confirmation.templateName,
          settings.triggers.customer_confirmation.manualApprovalStatus,
          settings.triggers.customer_confirmation.enabled,
        ],
        review_invite: [
          settings.triggers.review_invite.templateName,
          settings.triggers.review_invite.manualApprovalStatus,
          settings.triggers.review_invite.enabled,
        ],
      },
      {
        admin_new_listing: ['admin_new_listing_alert', 'approved', true],
        vendor_welcome: ['vendor_welcome_published', 'approved', true],
        vendor_new_order_or_lead: ['vendor_new_order_alert', 'approved', true],
        customer_confirmation: ['customer_order_confirmation', 'approved', true],
        review_invite: ['customer_review_invite', 'approved', true],
      }
    );

    // admin_new_lead_copy does NOT exist yet in Meta — must stay not_submitted & disabled
    assert.equal(settings.triggers.admin_new_lead.templateName, 'admin_new_lead_copy');
    assert.equal(settings.triggers.admin_new_lead.manualApprovalStatus, 'not_submitted');
    assert.equal(settings.triggers.admin_new_lead.enabled, false);

    // Sender phone (+91 77998 74374) MUST be rejected as admin recipient in all formats
    assert.equal(isFindMyBitesSenderPhone(FINDMYBITES_SENDER_WHATSAPP_E164), true);
    assert.equal(isFindMyBitesSenderPhone('+91 77998 74374'), true);
    assert.equal(isFindMyBitesSenderPhone('7799874374'), true);
    assert.equal(isFindMyBitesSenderPhone('+919848012345'), false);

    await assert.rejects(
      () => updateAdminWhatsAppSettings(null, { adminAlertPhone: '+91 77998 74374' }),
      /cannot be the FindMyBites sender/i
    );
    await assert.rejects(
      () => updateAdminWhatsAppSettings(null, { adminAlertPhone: '7799874374' }),
      /cannot be the FindMyBites sender/i
    );

    // Even if passed directly to notifyWhatsAppTrigger for an admin trigger, sender phone is blocked
    let graphCalls = 0;
    const mockFetch = (async () => {
      graphCalls += 1;
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.SHOULD_NOT_SEND' }] }), {
        status: 200,
      });
    }) as typeof fetch;

    const blockedSender = await notifyWhatsAppTrigger(null, 'admin_new_listing', {
      to: '+917799874374',
      params: ['Test Bakery', 'Jubilee Hills, Hyderabad', 'Bakers & Cakes', 'pending_review'],
      optedIn: true,
      fetchImpl: mockFetch,
    });
    assert.equal(blockedSender.ok, false);
    assert.equal(blockedSender.reason, 'invalid_phone');
    assert.equal(graphCalls, 0);

    // admin_new_lead_copy MUST NOT send until Meta approves & Josh marks Approved + enables
    const blockedUnapprovedAdminCopy = await notifyWhatsAppTrigger(null, 'admin_new_lead', {
      to: '+919848055555',
      params: ['FMB-9001', 'Test Bakery', '2kg Cake (Jubilee Hills)', '2026-12-28'],
      optedIn: true,
      fetchImpl: mockFetch,
    });
    assert.equal(blockedUnapprovedAdminCopy.ok, false);
    assert.equal(blockedUnapprovedAdminCopy.reason, 'trigger_disabled');
    assert.equal(graphCalls, 0);
  });

  // =========================================================================
  // 24. End-to-end dummy lead/order dispatch across all 5 Meta-approved
  //     templates: verifies exact Meta variable counts + STOP opt-out
  // =========================================================================
  await test('24. End-to-end dummy lead/order sends match exact Meta template names & variable counts', async () => {
    setAllEnv();
    resetWhatsAppMemoryStateForTests();
    await updateAdminWhatsAppSettings(null, { adminAlertPhone: '+919848071234' });

    const sentPayloads: Array<{ template: string; to: string; params: string[] }> = [];
    const mockFetch = (async (_url: unknown, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        to: string;
        template: {
          name: string;
          components: Array<{ type: string; parameters: Array<{ text: string }> }>;
        };
      };
      const bodyParams = (parsed.template.components[0]?.parameters || []).map((p) => p.text);
      sentPayloads.push({
        template: parsed.template.name,
        to: parsed.to,
        params: bodyParams,
      });
      return new Response(
        JSON.stringify({ messages: [{ id: `wamid.${parsed.template.name}.${sentPayloads.length}` }] }),
        { status: 200 }
      );
    }) as typeof fetch;

    const testCases: Array<{
      trigger: keyof typeof META_VERIFIED_APPROVED_TEMPLATES;
      to?: string;
      params: string[];
    }> = [
      {
        trigger: 'admin_new_listing',
        params: ['Deccan Oven', 'Gachibowli, Hyderabad', 'Bakers & Cakes', 'pending_review'],
      },
      {
        trigger: 'vendor_welcome',
        to: '+919848071235',
        params: ['Deccan Oven', 'https://www.findmybites.com/v/deccan-oven'],
      },
      {
        trigger: 'vendor_new_order_or_lead',
        to: '+919848071235',
        params: ['FMB-ORD-501', '2kg Chocolate Truffle Cake', '2026-12-28'],
      },
      {
        trigger: 'customer_confirmation',
        to: '+919848071236',
        params: ['Priya', 'Deccan Oven', 'FMB-ORD-501'],
      },
      {
        trigger: 'review_invite',
        to: '+919848071236',
        params: ['Priya', 'Deccan Oven', 'https://www.findmybites.com/v/deccan-oven#reviews'],
      },
    ];

    for (const tc of testCases) {
      const expected = META_VERIFIED_APPROVED_TEMPLATES[tc.trigger]!;
      assert.equal(
        tc.params.length,
        TRIGGER_EXPECTED_PARAM_COUNT[tc.trigger],
        `Param count for ${tc.trigger} must match TRIGGER_EXPECTED_PARAM_COUNT`
      );
      assert.equal(tc.params.length, expected.paramCount);

      const res = await notifyWhatsAppTrigger(null, tc.trigger, {
        ...(tc.to ? { to: tc.to } : {}),
        params: tc.params,
        optedIn: true,
        fetchImpl: mockFetch,
      });
      assert.equal(res.ok, true, `Expected ${tc.trigger} to send cleanly, got ${JSON.stringify(res)}`);
    }

    assert.equal(sentPayloads.length, 5);
    assert.equal(sentPayloads[0].template, 'admin_new_listing_alert');
    assert.equal(sentPayloads[0].to, '919848071234');
    assert.equal(sentPayloads[0].params.length, 4);

    assert.equal(sentPayloads[1].template, 'vendor_welcome_published');
    assert.equal(sentPayloads[1].params.length, 2);

    assert.equal(sentPayloads[2].template, 'vendor_new_order_alert');
    assert.equal(sentPayloads[2].params.length, 3);

    assert.equal(sentPayloads[3].template, 'customer_order_confirmation');
    assert.equal(sentPayloads[3].params.length, 3);

    assert.equal(sentPayloads[4].template, 'customer_review_invite');
    assert.equal(sentPayloads[4].params.length, 3);
  });

  // =========================================================================
  // 25. Admin Leads 1-tap Forward on WhatsApp produces privacy-safe summary
  //     with zero customer phone, name, notes, or admin links
  // =========================================================================
  await test('25. buildForwardToVendorWhatsAppUrl omits customer phone, customer name, notes, and admin URLs', () => {
    const url = buildForwardToVendorWhatsAppUrl({
      reference: 'FMB-L-9921',
      itemNeeded: '2kg Eggless Rasmalai Cake',
      locality: 'Banjara Hills',
      dateNeeded: '2026-12-30',
      budgetInr: 2800,
      // Even if extra fields exist on the object at runtime, they must never leak:
      ...({
        customerPhone: '+919999988888',
        customerName: 'Secret Customer Name',
        notes: 'Call me on 9999988888',
      } as Record<string, unknown>),
    });

    assert.ok(url.startsWith('https://wa.me/?text='));
    const decoded = decodeURIComponent(url.slice('https://wa.me/?text='.length));
    assert.ok(decoded.includes('FMB-L-9921'));
    assert.ok(decoded.includes('2kg Eggless Rasmalai Cake'));
    assert.ok(decoded.includes('Banjara Hills'));
    assert.ok(decoded.includes('2026-12-30'));
    assert.ok(decoded.includes('2,800'));
    assert.equal(decoded.includes('9999988888'), false, 'Customer phone must never appear in forward summary');
    assert.equal(decoded.includes('Secret Customer Name'), false, 'Customer name must never appear in forward summary');
    assert.equal(decoded.includes('admin'), false, 'Admin URLs must never appear in forward summary');
  });

  // =========================================================================
  // 26. Vendor ad lead auto-reply on "Hello can I get more info" + any first
  //     inbound message (once only, no follow-up spam, STOP still respected)
  // =========================================================================
  await test('26. Auto-replies to Hello/info and any first message with baker onboarding prompt without spamming follow-ups or opted-out numbers', async () => {
    setAllEnv();
    resetWhatsAppMemoryStateForTests();

    const outboundPayloads: Array<Record<string, unknown>> = [];
    const mockFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      outboundPayloads.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ messages: [{ id: `wamid.AD_WELCOME_${outboundPayloads.length}` }] }),
        { status: 200 }
      );
    }) as typeof fetch;

    const expectedVendorReply =
      'Hi thanks for messaging FindMyBites! Add yourself free: www.findmybites.com/for-bakers — add your business name, area, menu/services with pricing. Need help? Reply here.';

    // 1) Ad lead messages "Hello! Can I get more info?" -> exact reply ONCE
    const r1 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076111',
                      id: 'wamid.AD_LEAD_1',
                      type: 'text',
                      text: { body: 'Hello! Can I get more info?' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(r1.keywordRepliesTriggered, 1);
    assert.equal(outboundPayloads.length, 1);
    assert.equal(outboundPayloads[0].type, 'text');
    assert.equal((outboundPayloads[0].text as Record<string, unknown>).body, expectedVendorReply);
    assert.equal(VENDOR_AD_WELCOME_REPLY_TEXT, expectedVendorReply);
    assert.equal(/bakery name|home baker|5 photos|gps/i.test(VENDOR_AD_WELCOME_REPLY_TEXT), false);

    // 1b) Same lead sends "LIST" or "Hi" again, OR duplicate wamid -> ZERO duplicate replies
    const r1Dup = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076111',
                      id: 'wamid.AD_LEAD_1',
                      type: 'text',
                      text: { body: 'Hello! Can I get more info?' },
                    },
                    {
                      from: '919848076111',
                      id: 'wamid.AD_LEAD_2',
                      type: 'text',
                      text: { body: 'LIST' },
                    },
                    {
                      from: '919848076111',
                      id: 'wamid.AD_LEAD_3',
                      type: 'text',
                      text: { body: 'Hi here are my pricing details' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(r1Dup.keywordRepliesTriggered, 0);
    assert.equal(outboundPayloads.length, 1, 'Must never send duplicate reply to same vendor');

    // 2) Brand-new vendor sends arbitrary first message (no keyword match) -> greeted ONCE
    const r2 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076222',
                      id: 'wamid.FIRST_MSG_1',
                      type: 'text',
                      text: { body: 'We do catering and balloon decor in Kondapur' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(r2.keywordRepliesTriggered, 1);
    assert.equal(outboundPayloads.length, 2);
    assert.equal((outboundPayloads[1].text as Record<string, unknown>).body, expectedVendorReply);

    // 3) Same sender replies with their business details -> must NOT spam welcome again
    const r3 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076222',
                      id: 'wamid.FIRST_MSG_2',
                      type: 'text',
                      text: { body: 'Royal Caterers, Kondapur — sending menu next' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(r3.keywordRepliesTriggered, 0);
    assert.equal(outboundPayloads.length, 2);

    // 3b) Concurrent duplicate webhook delivery for a new vendor -> exactly 1 reply only
    const concurrentPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  {
                    from: '919848076444',
                    id: 'wamid.CONCURRENT_LIST_1',
                    type: 'text',
                    text: { body: 'LIST' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const [c1, c2] = await Promise.all([
      processWhatsAppWebhookPayload(null, concurrentPayload, { fetchImpl: mockFetch }),
      processWhatsAppWebhookPayload(null, concurrentPayload, { fetchImpl: mockFetch }),
    ]);
    assert.equal(c1.keywordRepliesTriggered + c2.keywordRepliesTriggered, 1);
    assert.equal(outboundPayloads.length, 3);
    assert.equal((outboundPayloads[2].text as Record<string, unknown>).body, expectedVendorReply);

    // 4) Opted-out sender (STOP) receives ZERO auto-reply even on "Hello can I get more info"
    await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076333',
                      id: 'wamid.STOP_FIRST',
                      type: 'text',
                      text: { body: 'STOP' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    const beforeBlockedCount = outboundPayloads.length;
    const r4 = await processWhatsAppWebhookPayload(
      null,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919848076333',
                      id: 'wamid.AFTER_STOP_HELLO',
                      type: 'text',
                      text: { body: 'Hello can I get more info?' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(r4.keywordRepliesTriggered, 0);
    assert.equal(outboundPayloads.length, beforeBlockedCount);
  });

  console.log(`\nAll ${passed} WhatsApp Cloud API, Flow & Public Allowlist tests passed!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
