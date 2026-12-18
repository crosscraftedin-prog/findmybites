/**
 * Privacy-friendly analytics, client error monitoring & campaign funnel helper for FindMyBites.
 *
 * - Forwards events to GA4 / Plausible when optional VITE_GA_MEASUREMENT_ID or
 *   VITE_PLAUSIBLE_DOMAIN are configured.
 * - Automatically attaches captured UTM parameters (utm_source, utm_medium,
 *   utm_campaign, utm_content) to every event.
 * - Persists key campaign & onboarding funnel events to the lightweight
 *   server-side analytics event log (POST /api/db/analytics/event).
 * - Reports uncaught client crashes / React ErrorBoundary exceptions to
 *   POST /api/db/client-error (rate-limited).
 */

import { getStoredUtmAttribution } from './utmAttribution';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (
      eventName: string,
      options?: { props?: Record<string, string | number | boolean> }
    ) => void;
  }
}

const GA_MEASUREMENT_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
const PLAUSIBLE_DOMAIN = (import.meta.env.VITE_PLAUSIBLE_DOMAIN || '').trim();

let initialized = false;
let errorListenersInstalled = false;
let clientErrorsReported = 0;

export type CampaignAnalyticsEventName =
  | 'landing_page_view'
  | 'cta_list_free_click'
  | 'cta_whatsapp_help_click'
  | 'onboarding_started'
  | 'onboarding_step_completed'
  | 'listing_submitted'
  | 'listing_published';

export const SERVER_LOGGED_CAMPAIGN_EVENTS: ReadonlySet<string> = new Set<CampaignAnalyticsEventName>([
  'landing_page_view',
  'cta_list_free_click',
  'cta_whatsapp_help_click',
  'onboarding_started',
  'onboarding_step_completed',
  'listing_submitted',
  'listing_published',
]);

function injectScript(src: string, attrs: Record<string, string> = {}) {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`script[src="${src}"]`)) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  for (const [k, v] of Object.entries(attrs)) {
    s.setAttribute(k, v);
  }
  document.head.appendChild(s);
}

export function initAnalytics() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (GA_MEASUREMENT_ID && /^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', GA_MEASUREMENT_ID, {
      anonymize_ip: true,
      send_page_view: true,
    });
    injectScript(
      `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`
    );
  }

  if (PLAUSIBLE_DOMAIN) {
    window.plausible =
      window.plausible ||
      function plausible(...args: unknown[]) {
        const p = window.plausible as unknown as { q?: unknown[] };
        p.q = p.q || [];
        p.q.push(args);
      };
    injectScript('https://plausible.io/js/script.js', {
      'data-domain': PLAUSIBLE_DOMAIN,
    });
  }
}

export function reportClientError(
  error: unknown,
  context?: { source?: string; componentStack?: string }
) {
  if (typeof window === 'undefined') return;
  if (clientErrorsReported >= 5) return;
  clientErrorsReported += 1;

  try {
    const message =
      error instanceof Error
        ? error.message || error.name
        : typeof error === 'string'
          ? error
          : 'Unknown client error';
    const rawStack =
      error instanceof Error
        ? [error.stack, context?.componentStack].filter(Boolean).join('\n')
        : context?.componentStack || '';

    const payload = JSON.stringify({
      source: (context?.source || 'client').slice(0, 40),
      path: (window.location.pathname || '/').slice(0, 200),
      message: String(message).slice(0, 400),
      stack: rawStack.slice(0, 1000),
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/db/client-error', blob)) return;
    }

    void fetch('/api/db/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Never recurse on monitoring errors
    });
  } catch {
    // Never interrupt UX
  }
}

export function initAnalyticsAndErrorMonitoring() {
  initAnalytics();
  if (errorListenersInstalled || typeof window === 'undefined') return;
  errorListenersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || '';
    if (!msg || /ResizeObserver|Script error|WebSocket/i.test(msg)) return;
    reportClientError(event.error || msg, { source: 'window.error' });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || '');
    if (!msg || /WebSocket|AbortError/i.test(msg)) return;
    reportClientError(reason, { source: 'unhandledrejection' });
  });
}

export function trackPageView(path: string, title?: string) {
  if (typeof window === 'undefined') return;
  try {
    if (GA_MEASUREMENT_ID && typeof window.gtag === 'function') {
      window.gtag('event', 'page_view', {
        page_path: path,
        page_title: title || document.title,
      });
    }
    if (PLAUSIBLE_DOMAIN && typeof window.plausible === 'function') {
      window.plausible('pageview');
    }
  } catch {
    // Analytics must never interrupt UX
  }
}

function sendCampaignEventToServer(
  eventName: string,
  payload: Record<string, string | number | boolean>
) {
  if (typeof window === 'undefined') return;
  const body = JSON.stringify({
    eventName,
    path: window.location.pathname.slice(0, 160),
    utm_source: typeof payload.utm_source === 'string' ? payload.utm_source : undefined,
    utm_medium: typeof payload.utm_medium === 'string' ? payload.utm_medium : undefined,
    utm_campaign: typeof payload.utm_campaign === 'string' ? payload.utm_campaign : undefined,
    utm_content: typeof payload.utm_content === 'string' ? payload.utm_content : undefined,
    props: payload,
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/db/analytics/event', blob);
      if (sent) return;
    }
  } catch {
    // Fall back to fetch
  }

  try {
    void fetch('/api/db/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Ignore network errors — analytics must never block UX
    });
  } catch {
    // Ignore
  }
}

export function trackEvent(
  eventName: string,
  props: Record<string, string | number | boolean | undefined> = {}
) {
  if (typeof window === 'undefined') return;
  try {
    const cleanProps: Record<string, string | number | boolean> = {};
    const utm = getStoredUtmAttribution();
    if (utm) {
      if (utm.utm_source) cleanProps.utm_source = utm.utm_source;
      if (utm.utm_medium) cleanProps.utm_medium = utm.utm_medium;
      if (utm.utm_campaign) cleanProps.utm_campaign = utm.utm_campaign;
      if (utm.utm_content) cleanProps.utm_content = utm.utm_content;
    }

    for (const [k, v] of Object.entries(props)) {
      if (v !== undefined && v !== null && v !== '') {
        cleanProps[k] = v;
      }
    }

    if (GA_MEASUREMENT_ID && typeof window.gtag === 'function') {
      window.gtag('event', eventName, cleanProps);
    }
    if (PLAUSIBLE_DOMAIN && typeof window.plausible === 'function') {
      window.plausible(eventName, { props: cleanProps });
    }
    if (SERVER_LOGGED_CAMPAIGN_EVENTS.has(eventName)) {
      sendCampaignEventToServer(eventName, cleanProps);
    }
  } catch {
    // Never block UX on analytics failures
  }
}
