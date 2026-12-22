import assert from 'node:assert/strict';
import {
  applyDeliveryStatusUpdateToDispatches,
  buildBakerActionToken,
  buildBakerRespondUrl,
  buildCustomerToBakerWhatsAppChatUrl,
  computeActiveIstMinutes,
  dispatchLeadWhatsAppIdempotent,
  generateBakerActionNonce,
  isAfterEventDateIst,
  isIstQuietHours,
  parseBakerActionToken,
  verifyBakerActionSecret,
  type LeadDispatchPersistenceAdapter,
  type LeadEnvelopeWithRouting,
  type LeadWhatsAppDeliveryEntry,
} from '../api/_lib/leadRoutingEngine.ts';
import type { SendWhatsAppTemplateResult } from '../api/_lib/whatsappCloudApi.ts';

function istDate(ymd: string, hhmm: string): Date {
  return new Date(`${ymd}T${hhmm}:00+05:30`);
}

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

function createInMemoryAdapter(
  leadId: string,
  initialEnv: LeadEnvelopeWithRouting,
  opts?: { failNextClaim?: boolean }
): {
  adapter: LeadDispatchPersistenceAdapter<LeadEnvelopeWithRouting>;
  getEnv: () => LeadEnvelopeWithRouting;
} {
  let currentEnv: LeadEnvelopeWithRouting = structuredClone(initialEnv);
  let updatedAt = '2026-12-21T04:00:00.000Z';
  let failClaim = Boolean(opts?.failNextClaim);

  const adapter: LeadDispatchPersistenceAdapter<LeadEnvelopeWithRouting> = {
    async loadRow(id) {
      if (id !== leadId) return null;
      return {
        row: { id, updated_at: updatedAt },
        env: structuredClone(currentEnv),
      };
    },
    async atomicClaimDispatch(id, prevUpdatedAt, nextEnv, nowIso) {
      if (id !== leadId) return false;
      if (failClaim) {
        failClaim = false;
        return false;
      }
      if (prevUpdatedAt !== updatedAt) return false;
      currentEnv = structuredClone(nextEnv);
      updatedAt = nowIso;
      return true;
    },
    async saveEnv(id, nextEnv, nowIso) {
      if (id !== leadId) return;
      currentEnv = structuredClone(nextEnv);
      updatedAt = nowIso;
    },
  };

  return {
    adapter,
    getEnv: () => structuredClone(currentEnv),
  };
}

async function run() {
  process.env.LEAD_ACTION_TOKEN_SECRET = 'test-secret-for-lead-auto-routing-unit-tests-1234';
  process.env.APP_URL = 'https://www.findmybites.com';

  await test('1. IST quiet hours boundaries (9:00 PM – 9:00 AM IST)', () => {
    assert.equal(isIstQuietHours(istDate('2026-12-21', '20:59')), false);
    assert.equal(isIstQuietHours(istDate('2026-12-21', '21:00')), true);
    assert.equal(isIstQuietHours(istDate('2026-12-21', '23:45')), true);
    assert.equal(isIstQuietHours(istDate('2026-12-22', '02:30')), true);
    assert.equal(isIstQuietHours(istDate('2026-12-22', '08:59')), true);
    assert.equal(isIstQuietHours(istDate('2026-12-22', '09:00')), false);
    assert.equal(isIstQuietHours(istDate('2026-12-22', '14:15')), false);
  });

  await test('2. computeActiveIstMinutes excludes 9pm–9am IST overnight pause', () => {
    // Same daytime window: 30 minutes
    assert.equal(
      computeActiveIstMinutes(
        istDate('2026-12-21', '10:00').getTime(),
        istDate('2026-12-21', '10:30').getTime()
      ),
      30
    );

    // 20:45 IST -> next day 09:15 IST = 15m + 15m = 30 active minutes
    assert.equal(
      computeActiveIstMinutes(
        istDate('2026-12-21', '20:45').getTime(),
        istDate('2026-12-22', '09:15').getTime()
      ),
      30
    );

    // 20:45 IST -> next day 10:45 IST = 15m + 105m = 120 active minutes (2 hours)
    assert.equal(
      computeActiveIstMinutes(
        istDate('2026-12-21', '20:45').getTime(),
        istDate('2026-12-22', '10:45').getTime()
      ),
      120
    );

    // Entirely overnight: 0 active minutes
    assert.equal(
      computeActiveIstMinutes(
        istDate('2026-12-21', '22:00').getTime(),
        istDate('2026-12-22', '08:45').getTime()
      ),
      0
    );

    // Submitted overnight at 23:00 IST -> checked next morning at 09:30 IST = 30 active minutes
    assert.equal(
      computeActiveIstMinutes(
        istDate('2026-12-21', '23:00').getTime(),
        istDate('2026-12-22', '09:30').getTime()
      ),
      30
    );
  });

  await test('3. isAfterEventDateIst triggers 1–30 days after event date in IST', () => {
    assert.equal(isAfterEventDateIst('2026-12-25', istDate('2026-12-24', '20:00')), false);
    assert.equal(isAfterEventDateIst('2026-12-25', istDate('2026-12-25', '23:59')), false);
    assert.equal(isAfterEventDateIst('2026-12-25', istDate('2026-12-26', '09:05')), true);
    assert.equal(isAfterEventDateIst('2026-12-25', istDate('2027-01-24', '12:00')), true);
    assert.equal(isAfterEventDateIst('2026-12-25', istDate('2027-01-25', '12:00')), false);
    assert.equal(isAfterEventDateIst('not-a-date', istDate('2026-12-26', '10:00')), false);
  });

  await test('4. Private baker Accept/Decline token generation and constant-time verification', () => {
    const leadId = 'lead-abc1234567';
    const nonce = generateBakerActionNonce();
    const token = buildBakerActionToken(leadId, nonce);
    const url = buildBakerRespondUrl(leadId, nonce);

    assert.ok(url.startsWith('https://www.findmybites.com/lead-respond/lead-abc1234567.'));
    const parsed = parseBakerActionToken(token);
    assert.ok(parsed);
    assert.equal(parsed.leadId, leadId);
    assert.equal(verifyBakerActionSecret(parsed.leadId, nonce, parsed.secret), true);

    // Tampered secret fails
    const tampered = `${parsed.secret.slice(0, -1)}${parsed.secret.endsWith('a') ? 'b' : 'a'}`;
    assert.equal(verifyBakerActionSecret(parsed.leadId, nonce, tampered), false);

    // Wrong nonce fails
    assert.equal(verifyBakerActionSecret(parsed.leadId, generateBakerActionNonce(), parsed.secret), false);

    // Malformed / traversal token rejected
    assert.equal(parseBakerActionToken('../etc/passwd.12345678901234567890123456'), null);
    assert.equal(parseBakerActionToken('invalid-prefix.12345678901234567890123456'), null);
  });

  await test('5. Customer-to-baker direct WhatsApp chat URL formats Indian numbers cleanly', () => {
    const url = buildCustomerToBakerWhatsAppChatUrl({
      bakerWhatsapp: '98765 43210',
      bakerName: 'Sweet Crumbs',
      reference: 'FMB-L-1234',
      itemNeeded: '1kg Chocolate Cake',
      dateNeeded: '2026-12-25',
    });
    assert.ok(url);
    assert.ok(url.startsWith('https://wa.me/919876543210?text='));
    assert.ok(decodeURIComponent(url).includes('FMB-L-1234'));
  });

  await test('6. Idempotent WhatsApp dispatch sends once and prevents duplicates (no admin email on success)', async () => {
    const leadId = 'lead-idemp-001';
    const store = createInMemoryAdapter(leadId, {});
    let sendCalls = 0;
    let emailCalls = 0;

    const fakeNotify = async (): Promise<SendWhatsAppTemplateResult> => {
      sendCalls += 1;
      return { ok: true, messageId: 'wamid.test.001' };
    };
    const fakeEmail = async () => {
      emailCalls += 1;
    };

    const first = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1001',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Hyderabad Bakes', 'FMB-L-1001'],
      respectQuietHours: true,
      now: istDate('2026-12-21', '11:00'),
      notifyImpl: fakeNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(first.status, 'sent');
    assert.equal(first.messageId, 'wamid.test.001');
    assert.equal(sendCalls, 1);
    assert.equal(emailCalls, 0);

    // Repeated dispatch with same key MUST NOT send again
    const second = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1001',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Hyderabad Bakes', 'FMB-L-1001'],
      respectQuietHours: true,
      now: istDate('2026-12-21', '11:05'),
      notifyImpl: fakeNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(second.status, 'sent');
    assert.equal(second.alreadyHandled, true);
    assert.equal(sendCalls, 1);
    assert.equal(emailCalls, 0);
  });

  await test('7. Concurrent atomic claim race prevents duplicate send', async () => {
    const leadId = 'lead-race-001';
    const store = createInMemoryAdapter(leadId, {}, { failNextClaim: true });
    let sendCalls = 0;

    const res = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1002',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Hyderabad Bakes'],
      now: istDate('2026-12-21', '12:00'),
      notifyImpl: (async () => {
        sendCalls += 1;
        return { ok: true, messageId: 'wamid.should.not.fire' };
      }) as never,
      emailFailImpl: async () => {},
    });

    assert.equal(res.alreadyHandled, true);
    assert.equal(res.reason, 'concurrent_claim');
    assert.equal(sendCalls, 0);
  });

  await test('8. Overnight quiet hours queues baker alert and releases after 9:00 AM IST', async () => {
    const leadId = 'lead-quiet-001';
    const store = createInMemoryAdapter(leadId, {});
    let sendCalls = 0;
    let emailCalls = 0;

    const fakeNotify = async (): Promise<SendWhatsAppTemplateResult> => {
      sendCalls += 1;
      return { ok: true, messageId: 'wamid.morning.001' };
    };
    const fakeEmail = async () => {
      emailCalls += 1;
    };

    // 10:30 PM IST -> queued, not sent, no failure email
    const overnight = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1003',
      vendorName: 'Night Owl Bakery',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Night Owl Bakery'],
      respectQuietHours: true,
      now: istDate('2026-12-21', '22:30'),
      notifyImpl: fakeNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(overnight.status, 'queued_quiet_hours');
    assert.equal(sendCalls, 0);
    assert.equal(emailCalls, 0);
    assert.equal(store.getEnv().dispatches?.baker_initial?.status, 'queued_quiet_hours');

    // 09:05 AM IST next morning -> releases and sends once
    const morning = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1003',
      vendorName: 'Night Owl Bakery',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Night Owl Bakery'],
      respectQuietHours: true,
      now: istDate('2026-12-22', '09:05'),
      notifyImpl: fakeNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(morning.status, 'sent');
    assert.equal(morning.messageId, 'wamid.morning.001');
    assert.equal(sendCalls, 1);
    assert.equal(emailCalls, 0);
  });

  await test('9. Send failure logs failed status and emails admin ONCE (deduplicated); opted_out skips without failure email', async () => {
    const leadId = 'lead-fail-001';
    const store = createInMemoryAdapter(leadId, {});
    let emailCalls = 0;

    const failingNotify = async (): Promise<SendWhatsAppTemplateResult> => ({
      ok: false,
      reason: 'graph_error',
      error: 'Template not approved (#132001)',
    });
    const fakeEmail = async () => {
      emailCalls += 1;
    };

    const fail1 = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1004',
      vendorName: 'Cake Studio',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Cake Studio'],
      now: istDate('2026-12-21', '14:00'),
      notifyImpl: failingNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(fail1.status, 'failed');
    assert.equal(emailCalls, 1);

    // Retry failing again -> failure email must remain deduplicated (still 1)
    const fail2 = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1004',
      vendorName: 'Cake Studio',
      dispatchKey: 'baker_initial',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['Cake Studio'],
      now: istDate('2026-12-21', '14:05'),
      notifyImpl: failingNotify as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(fail2.status, 'failed');
    assert.equal(emailCalls, 1);

    // Opted-out customer skips cleanly without emailing admin
    const optOut = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-1004',
      vendorName: 'Cake Studio',
      dispatchKey: 'customer_confirm',
      recipientRole: 'customer',
      to: '+919811112222',
      trigger: 'customer_confirmation',
      params: ['Priya'],
      now: istDate('2026-12-21', '14:06'),
      notifyImpl: (async () => ({ ok: false, reason: 'opted_out' })) as never,
      emailFailImpl: fakeEmail,
    });

    assert.equal(optOut.status, 'skipped');
    assert.equal(emailCalls, 1);
  });

  await test('10. Webhook delivery status updates advance sent -> delivered -> read without downgrading and flag failed', () => {
    const initial: Record<string, LeadWhatsAppDeliveryEntry> = {
      baker_initial: {
        dispatchKey: 'baker_initial',
        recipientRole: 'baker',
        toLast4: '3210',
        trigger: 'vendor_lead_request',
        status: 'sent',
        messageId: 'wamid.abc',
        createdAtIso: '2026-12-21T06:00:00.000Z',
        updatedAtIso: '2026-12-21T06:00:00.000Z',
      },
    };

    const step1 = applyDeliveryStatusUpdateToDispatches(initial, {
      messageId: 'wamid.abc',
      status: 'delivered',
      receivedAtIso: '2026-12-21T06:00:10.000Z',
    });
    assert.equal(step1.changed, true);
    assert.equal(step1.nextDispatches.baker_initial.status, 'delivered');
    assert.equal(step1.failedEntry, undefined);

    const step2 = applyDeliveryStatusUpdateToDispatches(step1.nextDispatches, {
      messageId: 'wamid.abc',
      status: 'read',
      receivedAtIso: '2026-12-21T06:01:00.000Z',
    });
    assert.equal(step2.changed, true);
    assert.equal(step2.nextDispatches.baker_initial.status, 'read');

    // Out-of-order delivered after read must NOT downgrade
    const step3 = applyDeliveryStatusUpdateToDispatches(step2.nextDispatches, {
      messageId: 'wamid.abc',
      status: 'delivered',
      receivedAtIso: '2026-12-21T06:01:05.000Z',
    });
    assert.equal(step3.changed, false);
    assert.equal(step3.nextDispatches.baker_initial.status, 'read');

    // Failed delivery webhook updates status and returns failedEntry
    const step4 = applyDeliveryStatusUpdateToDispatches(initial, {
      messageId: 'wamid.abc',
      status: 'failed',
      errorCode: '131026',
      errorMessage: 'Message undeliverable',
      receivedAtIso: '2026-12-21T06:02:00.000Z',
    });
    assert.equal(step4.changed, true);
    assert.equal(step4.nextDispatches.baker_initial.status, 'failed');
    assert.ok(step4.failedEntry);
    assert.equal(step4.failedEntry?.reason, '131026');
  });

  await test('11. Simultaneous baker, customer, and admin copy dispatches succeed on same lead', async () => {
    const leadId = 'lead-simultaneous-001';
    const store = createInMemoryAdapter(leadId, {});
    const sentTriggers: Array<{ trigger: string; to: string }> = [];

    const fakeNotify = async (
      _sb: unknown,
      trigger: string,
      input: { to?: string }
    ): Promise<SendWhatsAppTemplateResult> => {
      sentTriggers.push({ trigger, to: String(input.to || '') });
      return { ok: true, messageId: `wamid.${trigger}.001` };
    };

    const nightTime = istDate('2026-12-21', '22:15'); // IST quiet hours

    const bakerRes = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-2001',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'baker_new_lead',
      recipientRole: 'baker',
      to: '+919876543210',
      trigger: 'vendor_lead_request',
      params: ['FMB-L-2001', '2kg Cake (Jubilee Hills)', '2026-12-25', 'https://www.findmybites.com/lead-respond/x'],
      respectQuietHours: true,
      now: nightTime,
      notifyImpl: fakeNotify as never,
      emailFailImpl: async () => {},
    });

    const custRes = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-2001',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'customer_confirmation',
      recipientRole: 'customer',
      to: '+919111222333',
      trigger: 'customer_confirmation',
      params: ['Asha', 'Hyderabad Bakes', 'FMB-L-2001'],
      respectQuietHours: false,
      now: nightTime,
      notifyImpl: fakeNotify as never,
      emailFailImpl: async () => {},
    });

    const adminRes = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-2001',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'admin_lead_copy',
      recipientRole: 'admin',
      to: '+919000111222',
      trigger: 'admin_new_lead',
      params: ['FMB-L-2001', 'Hyderabad Bakes', '2kg Cake (Jubilee Hills)', '2026-12-25'],
      respectQuietHours: false,
      now: nightTime,
      notifyImpl: fakeNotify as never,
      emailFailImpl: async () => {},
    });

    assert.equal(bakerRes.status, 'queued_quiet_hours');
    assert.equal(custRes.status, 'sent');
    assert.equal(adminRes.status, 'sent');
    assert.equal(sentTriggers.length, 2);
    assert.equal(sentTriggers[0].trigger, 'customer_confirmation');
    assert.equal(sentTriggers[1].trigger, 'admin_new_lead');
    assert.equal(store.getEnv().dispatches?.admin_lead_copy?.recipientRole, 'admin');
    assert.equal(store.getEnv().dispatches?.admin_lead_copy?.toLast4, '1222');
  });

  await test('12. Unconfigured optional admin copy marks skipped and sends no failure email', async () => {
    const leadId = 'lead-admin-skip-001';
    const store = createInMemoryAdapter(leadId, {});
    let emailCalls = 0;

    const res = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-2002',
      vendorName: 'Hyderabad Bakes',
      dispatchKey: 'admin_lead_copy',
      recipientRole: 'admin',
      to: '+919000111222',
      trigger: 'admin_new_lead',
      params: ['FMB-L-2002', 'Hyderabad Bakes', 'Brownie Box', '2026-12-25'],
      respectQuietHours: false,
      now: istDate('2026-12-21', '14:00'),
      notifyImpl: (async () => ({
        ok: false,
        skipped: true,
        reason: 'template_not_approved',
      })) as never,
      emailFailImpl: async () => {
        emailCalls += 1;
      },
    });

    assert.equal(res.status, 'skipped');
    assert.equal(emailCalls, 0);
    assert.equal(store.getEnv().dispatches?.admin_lead_copy?.status, 'skipped');
  });

  await test('13. Failed vendor template falls back cleanly to Admin delivery log badge without duplicate failure alerts', async () => {
    const leadId = 'lead-fallback-badge-001';
    const store = createInMemoryAdapter(leadId, {});
    const emailedRoles: string[] = [];

    const res = await dispatchLeadWhatsAppIdempotent(null, store.adapter, {
      leadId,
      reference: 'FMB-L-2003',
      vendorName: 'Secunderabad Treats',
      dispatchKey: 'baker_new_lead',
      recipientRole: 'baker',
      to: '+919848044444',
      trigger: 'vendor_lead_request',
      params: ['FMB-L-2003', '1kg Plum Cake (Secunderabad)', '2026-12-26', 'https://www.findmybites.com/lead-respond/tok'],
      respectQuietHours: false,
      now: istDate('2026-12-21', '15:00'),
      notifyImpl: (async () => ({
        ok: false,
        skipped: true,
        reason: 'template_not_approved',
        error: 'Template not approved in Meta yet',
      })) as never,
      emailFailImpl: async (p) => {
        emailedRoles.push(`${p.recipientRole}:${p.reason}`);
      },
    });

    assert.equal(res.status, 'failed');
    assert.equal(res.reason, 'template_not_approved');
    assert.equal(emailedRoles.length, 1);
    assert.equal(emailedRoles[0], 'baker:template_not_approved');

    const badgeEntry = store.getEnv().dispatches?.baker_new_lead;
    assert.ok(badgeEntry, 'Failed template must be recorded for Admin Leads delivery badge');
    assert.equal(badgeEntry?.status, 'failed');
    assert.equal(badgeEntry?.reason, 'template_not_approved');
    assert.equal(badgeEntry?.toLast4, '4444');
  });

  console.log(`\nAll ${passed} automatic lead routing tests passed.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
