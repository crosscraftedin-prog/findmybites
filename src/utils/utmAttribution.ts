/**
 * Campaign UTM attribution capture & persistence helper.
 *
 * Captures utm_source, utm_medium, utm_campaign, and utm_content from URL query
 * parameters on landing, persists them to localStorage & sessionStorage, and
 * supplies them to analytics events and vendor onboarding submissions.
 */

export interface UtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  landingPath?: string;
  capturedAt?: string;
}

const UTM_STORAGE_KEY = 'fmb_campaign_utm_v1';

function sanitizeUtmValue(raw: string | null | undefined, maxLen = 80): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .trim()
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .slice(0, maxLen);
  return cleaned || undefined;
}

export function extractUtmFromSearch(search: string): UtmAttribution | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const utm_source = sanitizeUtmValue(params.get('utm_source'));
    const utm_medium = sanitizeUtmValue(params.get('utm_medium'));
    const utm_campaign = sanitizeUtmValue(params.get('utm_campaign'));
    const utm_content = sanitizeUtmValue(params.get('utm_content'));
    if (!utm_source && !utm_medium && !utm_campaign && !utm_content) {
      return null;
    }
    return {
      ...(utm_source ? { utm_source } : {}),
      ...(utm_medium ? { utm_medium } : {}),
      ...(utm_campaign ? { utm_campaign } : {}),
      ...(utm_content ? { utm_content } : {}),
    };
  } catch {
    return null;
  }
}

export function captureUtmParamsFromUrl(): UtmAttribution | null {
  if (typeof window === 'undefined') return null;
  const parsed = extractUtmFromSearch(window.location.search);
  if (!parsed) return getStoredUtmAttribution();

  const record: UtmAttribution = {
    ...parsed,
    landingPath: window.location.pathname.slice(0, 120),
    capturedAt: new Date().toISOString(),
  };

  const serialized = JSON.stringify(record);
  try {
    window.localStorage.setItem(UTM_STORAGE_KEY, serialized);
  } catch {
    // ignore private mode storage limits
  }
  try {
    window.sessionStorage.setItem(UTM_STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors
  }
  return record;
}

export function getStoredUtmAttribution(): UtmAttribution | null {
  if (typeof window === 'undefined') return null;
  // Always check current URL first in case SPA navigated with fresh UTMs
  const fromUrl = extractUtmFromSearch(window.location.search);
  if (fromUrl) {
    return {
      ...fromUrl,
      landingPath: window.location.pathname.slice(0, 120),
    };
  }

  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (!raw) {
    try {
      raw = window.localStorage.getItem(UTM_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const utm_source = sanitizeUtmValue(
      typeof parsed.utm_source === 'string' ? parsed.utm_source : undefined
    );
    const utm_medium = sanitizeUtmValue(
      typeof parsed.utm_medium === 'string' ? parsed.utm_medium : undefined
    );
    const utm_campaign = sanitizeUtmValue(
      typeof parsed.utm_campaign === 'string' ? parsed.utm_campaign : undefined
    );
    const utm_content = sanitizeUtmValue(
      typeof parsed.utm_content === 'string' ? parsed.utm_content : undefined
    );
    if (!utm_source && !utm_medium && !utm_campaign && !utm_content) return null;
    return {
      ...(utm_source ? { utm_source } : {}),
      ...(utm_medium ? { utm_medium } : {}),
      ...(utm_campaign ? { utm_campaign } : {}),
      ...(utm_content ? { utm_content } : {}),
      ...(typeof parsed.landingPath === 'string'
        ? { landingPath: parsed.landingPath.slice(0, 120) }
        : {}),
      ...(typeof parsed.capturedAt === 'string'
        ? { capturedAt: parsed.capturedAt.slice(0, 40) }
        : {}),
    };
  } catch {
    return null;
  }
}

export function formatUtmBadgeLabel(utm?: UtmAttribution | null): string | null {
  if (!utm) return null;
  const parts = [utm.utm_source, utm.utm_medium, utm.utm_campaign].filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join(' / ');
}
