import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  retryAfterSeconds: number;
}

// Local dev fallback only when Supabase RPC is unavailable (e.g., local sandbox without DB)
const fallbackBuckets = new Map<string, { windowStartMs: number; count: number }>();

export function extractClientIp(
  headers: Record<string, string | string[] | undefined> | undefined,
  fallbackIp?: string
): string {
  const xff = headers?.['x-forwarded-for'];
  const raw =
    (typeof xff === 'string'
      ? xff.split(',')[0].trim()
      : Array.isArray(xff) && xff[0]
        ? String(xff[0]).split(',')[0].trim()
        : '') ||
    (typeof headers?.['x-real-ip'] === 'string' ? headers['x-real-ip'].trim() : '') ||
    fallbackIp ||
    'unknown';
  return raw.slice(0, 80);
}

export function hashRateLimitKey(namespace: string, identifier: string): string {
  const digest = crypto.createHash('sha256').update(`${namespace}:${identifier}`).digest('hex').slice(0, 32);
  return `${namespace}:${digest}`;
}

export async function checkServerlessRateLimit(
  supabase: SupabaseClient | null,
  bucketKey: string,
  windowSeconds: number,
  maxRequests: number
): Promise<RateLimitResult> {
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('increment_rate_limit', {
        p_bucket_key: bucketKey,
        p_window_seconds: windowSeconds,
        p_max_requests: maxRequests,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as {
          allowed?: boolean;
          current_count?: number;
          retry_after_seconds?: number;
        };
        return {
          allowed: row.allowed !== false,
          currentCount: Number(row.current_count) || 1,
          retryAfterSeconds: Number(row.retry_after_seconds) || windowSeconds,
        };
      }
      if (error) {
        console.warn('[RateLimit RPC fallback]:', error.message);
      }
    } catch (err) {
      console.warn('[RateLimit RPC exception]:', err instanceof Error ? err.message : err);
    }
  }

  // Fallback in-memory bucket (only if Supabase isn't configured or table isn't migrated yet)
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const entry = fallbackBuckets.get(bucketKey);
  if (!entry || now - entry.windowStartMs >= windowMs) {
    fallbackBuckets.set(bucketKey, { windowStartMs: now, count: 1 });
    if (fallbackBuckets.size > 5000) {
      fallbackBuckets.clear();
    }
    return { allowed: true, currentCount: 1, retryAfterSeconds: windowSeconds };
  }
  entry.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((entry.windowStartMs + windowMs - now) / 1000));
  return {
    allowed: entry.count <= maxRequests,
    currentCount: entry.count,
    retryAfterSeconds,
  };
}
