import {
  checkServerlessRateLimit,
  extractClientIp,
  hashRateLimitKey,
} from './rateLimit.ts';
import {
  getSupabaseOrNull,
  isRootAdmin,
  userOwnsActiveBusinessVendor,
  userOwnsAnyVendor,
  verifyFirebaseIdToken,
} from './supabaseApi.ts';
import type { JoshPlannerRequest } from './joshPlanner.ts';
import type { ProductCopyRequest } from './productAiWriter.ts';

export interface GuardFailure {
  ok: false;
  status: number;
  error: string;
  retryAfterSeconds?: number;
}

export interface GuardSuccess<T> {
  ok: true;
  data: T;
}

export type GuardResult<T> = GuardFailure | GuardSuccess<T>;

const MAX_EVENT_PLANNER_BYTES = 262_144; // 256 KB
const MAX_PRODUCT_COPY_BYTES = 3_600_000; // ~3.5 MB (allows one <= 2 MB base64 image + JSON)

function estimateBodyBytes(body: unknown, contentLengthHeader?: string | string[]): number {
  const cl = Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader;
  if (cl && /^\d+$/.test(cl.trim())) {
    return Number(cl.trim());
  }
  try {
    return Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8');
  } catch {
    return MAX_PRODUCT_COPY_BYTES + 1;
  }
}

export async function guardEventPlannerRequest(
  headers: Record<string, string | string[] | undefined> | undefined,
  rawBody: unknown,
  fallbackIp?: string
): Promise<GuardResult<JoshPlannerRequest>> {
  const byteSize = estimateBodyBytes(rawBody, headers?.['content-length']);
  if (byteSize > MAX_EVENT_PLANNER_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Request payload is too large for the Event Planner.',
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as JoshPlannerRequest;
  const mode = body.mode === 'full_event' ? 'full_event' : 'chat';
  const rawBrief =
    body.eventBrief && typeof body.eventBrief === 'object' ? body.eventBrief : undefined;

  const sanitizedBrief = rawBrief
    ? {
        occasion: String(rawBrief.occasion || '').trim().slice(0, 80),
        eventDate: String(rawBrief.eventDate || '').trim().slice(0, 20),
        timeSlot: String(rawBrief.timeSlot || '').trim().slice(0, 40),
        locality: String(rawBrief.locality || '').trim().slice(0, 100),
        guestCount: Math.max(1, Math.min(10_000, Math.round(Number(rawBrief.guestCount) || 30))),
        budgetInr: Math.max(500, Math.min(10_000_000, Math.round(Number(rawBrief.budgetInr) || 15_000))),
        dietary: String(rawBrief.dietary || '').trim().slice(0, 60),
        venueType: String(rawBrief.venueType || '').trim().slice(0, 60),
        services: Array.isArray(rawBrief.services)
          ? rawBrief.services
              .map((s) => String(s || '').trim().slice(0, 60))
              .filter(Boolean)
              .slice(0, 10)
          : [],
        themeNotes: String(rawBrief.themeNotes || '').trim().slice(0, 400),
      }
    : undefined;

  const trimmedMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (mode === 'full_event') {
    if (!sanitizedBrief || !sanitizedBrief.occasion || sanitizedBrief.services.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Please pick an occasion and at least one service to plan your event.',
      };
    }
  } else {
    if (!trimmedMessage) {
      return { ok: false, status: 400, error: 'Message is required.' };
    }
    if (trimmedMessage.length > 1500) {
      return {
        ok: false,
        status: 400,
        error: 'Message is too long (maximum 1,500 characters).',
      };
    }
  }

  const ip = extractClientIp(headers, fallbackIp);
  const supabase = getSupabaseOrNull();
  const rl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey('ai-event-planner', ip),
    15 * 60, // 15-minute window
    20 // max 20 planner messages per IP per 15 min
  );
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: `You have reached the Event Planner limit for now. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds: rl.retryAfterSeconds,
    };
  }

  const sanitizedHistory = Array.isArray(body.history)
    ? body.history
        .slice(-12)
        .filter(
          (h): h is { role: 'user' | 'assistant'; text: string } =>
            Boolean(h) &&
            (h.role === 'user' || h.role === 'assistant') &&
            typeof h.text === 'string'
        )
        .map((h) => ({ role: h.role, text: h.text.slice(0, 1500) }))
    : [];

  return {
    ok: true,
    data: {
      ...body,
      mode,
      eventBrief: sanitizedBrief,
      message:
        trimmedMessage ||
        (sanitizedBrief
          ? `Plan my complete ${sanitizedBrief.occasion} for ${sanitizedBrief.guestCount} guests in ${sanitizedBrief.locality || 'Hyderabad'}`
          : ''),
      history: sanitizedHistory,
      vendors: Array.isArray(body.vendors) ? body.vendors.slice(0, 120) : [],
      christmasDishes: Array.isArray(body.christmasDishes)
        ? body.christmasDishes.slice(0, 40)
        : [],
      boxBiteProducts: Array.isArray(body.boxBiteProducts)
        ? body.boxBiteProducts.slice(0, 25)
        : [],
      commissionPolicyText:
        typeof body.commissionPolicyText === 'string'
          ? body.commissionPolicyText.trim().slice(0, 400)
          : undefined,
    },
  };
}

export async function guardProductCopyRequest(
  headers: Record<string, string | string[] | undefined> | undefined,
  rawBody: unknown
): Promise<GuardResult<ProductCopyRequest>> {
  const byteSize = estimateBodyBytes(rawBody, headers?.['content-length']);
  if (byteSize > MAX_PRODUCT_COPY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Request payload is too large for the AI Writer.',
    };
  }

  const rawAuth = headers?.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : String(rawAuth || '');
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Sign in required to use the AI Writer.' };
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired sign-in session.' };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as ProductCopyRequest;
  const mode = body.mode === 'store_bio' ? 'store_bio' : 'product';

  const admin = isRootAdmin(decoded);
  let ownsBusiness = false;
  let ownsStore = false;
  if (!admin) {
    ownsBusiness = await userOwnsActiveBusinessVendor(decoded.uid);
    if (!ownsBusiness) {
      ownsStore = await userOwnsAnyVendor(decoded.uid);
      if (!ownsStore && mode !== 'store_bio') {
        return {
          ok: false,
          status: 403,
          error: 'Create or claim a storefront first to use the AI Description Writer.',
        };
      }
    } else {
      ownsStore = true;
    }
  }

  // Per-user daily quota (10/day new signups, 20/day free stores, 40/day paid stores, 200/day admins)
  const supabase = getSupabaseOrNull();
  const dailyLimit = admin ? 200 : ownsBusiness ? 40 : ownsStore ? 20 : 10;
  const rl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey('ai-product-copy-daily', decoded.uid),
    24 * 60 * 60,
    dailyLimit
  );
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Daily AI Writer quota (${dailyLimit}/day) reached. Your quota resets automatically in ${Math.ceil(rl.retryAfterSeconds / 3600)} hour(s).`,
      retryAfterSeconds: rl.retryAfterSeconds,
    };
  }

  if (mode === 'store_bio') {
    if (!body.vendorName || !String(body.vendorName).trim()) {
      return { ok: false, status: 400, error: 'Business or bakery name is required.' };
    }
  } else if (!body.productName || !String(body.productName).trim()) {
    return { ok: false, status: 400, error: 'Product name is required.' };
  }

  const sanitizedFoodType =
    body.foodType === 'veg' || body.foodType === 'non-veg' ? body.foodType : undefined;
  const sanitizedDietaryTags = Array.isArray(body.dietaryTags)
    ? body.dietaryTags
        .map((t) => String(t || '').trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10)
    : undefined;
  const sanitizedVariants = Array.isArray(body.variants)
    ? body.variants
        .map((vr) => String(vr || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 10)
    : undefined;
  const sanitizedMenuItems = Array.isArray(body.menuItems)
    ? body.menuItems
        .map((m) => String(m || '').trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 12)
    : undefined;
  const sanitizedServiceAreas = Array.isArray(body.serviceAreas)
    ? body.serviceAreas
        .map((a) => String(a || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 10)
    : undefined;
  const sanitizedExtraCategories = Array.isArray(body.extraCategories)
    ? body.extraCategories
        .map((c) => String(c || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 5)
    : undefined;
  const sanitizedNotes =
    typeof body.existingNotes === 'string' && body.existingNotes.trim()
      ? body.existingNotes.trim().slice(0, 400)
      : undefined;

  return {
    ok: true,
    data: {
      ...body,
      mode,
      area: typeof body.area === 'string' ? body.area.trim().slice(0, 80) : undefined,
      deliverySummary:
        typeof body.deliverySummary === 'string'
          ? body.deliverySummary.trim().slice(0, 120)
          : undefined,
      existingNotes: sanitizedNotes,
      foodType: sanitizedFoodType,
      dietaryTags: sanitizedDietaryTags,
      variants: sanitizedVariants,
      menuItems: sanitizedMenuItems,
      serviceAreas: sanitizedServiceAreas,
      extraCategories: sanitizedExtraCategories,
    },
  };
}
