import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';
import {
  runAutoSendPendingLeads,
  runLeadRetentionPurge,
  verifyCronSecretHeader,
} from '../_lib/leadsApi.js';
import { runStampRetentionPurge } from '../_lib/stampCardsApi.js';
import { releaseExpiredFoundingVendorSlots } from '../_lib/razorpayApi.js';
import {
  checkServerlessRateLimit,
  extractClientIp,
  hashRateLimitKey,
} from '../_lib/rateLimit.js';

type CronReq = IncomingMessage & {
  headers: Record<string, string | string[] | undefined>;
};

type CronRes = ServerResponse;

function sendJson(res: CronRes, status: number, payload: unknown): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: CronReq, res: CronRes) {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const supabase =
    supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  const clientIp = extractClientIp(req.headers, req.socket?.remoteAddress || undefined);
  const rateCheck = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey('lead-retention-cron-vercel', clientIp),
    3600,
    12
  );
  if (!rateCheck.allowed) {
    return sendJson(res, 429, { error: 'Too many purge attempts. Try again later.' });
  }

  const authCheck = verifyCronSecretHeader(req.headers || {});
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { error: authCheck.error });
  }

  if (!supabase) {
    return sendJson(res, 503, { error: 'Database credentials are not configured on the server.' });
  }

  try {
    const [autoSendResult, result, stampPurgeResult, releasedFoundingSlotsCount] = await Promise.all([
      runAutoSendPendingLeads(supabase),
      runLeadRetentionPurge(supabase, {
        uid: 'cron',
        email: 'cron@system',
        source: 'cron',
      }),
      runStampRetentionPurge(supabase, {
        uid: 'cron',
        email: 'cron@system',
        source: 'cron',
      }),
      releaseExpiredFoundingVendorSlots(supabase),
    ]);
    return sendJson(res, 200, {
      ...result,
      autoSentCount: autoSendResult.autoSentCount,
      stampMembersPurgedCount: stampPurgeResult.purgedMembersCount,
      stampRetentionMonths: stampPurgeResult.retentionMonths,
      releasedFoundingSlotsCount,
    });
  } catch (err) {
    console.error('[Cron /api/cron/purge-leads error]:', err);
    return sendJson(res, 500, {
      error: 'Scheduled retention purge failed.',
    });
  }
}
