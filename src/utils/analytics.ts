// Lightweight, privacy-friendly site analytics (optional GA4 / Plausible via VITE_ env vars)
// and deduplicated production client crash reporting to /api/db/client-error.
// Adds zero UI clutter and stays completely silent when analytics env vars are unset.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (eventName: string, options?: { props?: Record<string, string | number | boolean> }) => void;
    __fmbAnalyticsInit?: boolean;
  }
}

const MAX_ERROR_REPORTS_PER_SESSION = 5;
let errorReportsSent = 0;
const seenErrorSignatures = new Set<string>();

function getGaMeasurementId(): string {
  const raw = String(import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
  return /^G-[A-Z0-9]{6,16}$/i.test(raw) ? raw : '';
}

function getPlausibleDomain(): string {
  const raw = String(import.meta.env.VITE_PLAUSIBLE_DOMAIN || '').trim();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw) ? raw : '';
}

function injectScriptOnce(id: string, src: string, attrs?: Record<string, string>) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const script = document.createElement('script');
  script.id = id;
  script.async = true;
  script.defer = true;
  script.src = src;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      script.setAttribute(k, v);
    }
  }
  document.head.appendChild(script);
}

export function initAnalyticsAndErrorMonitoring(): void {
  if (typeof window === 'undefined' || window.__fmbAnalyticsInit) return;
  window.__fmbAnalyticsInit = true;

  const gaId = getGaMeasurementId();
  if (gaId) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', gaId, { send_page_view: true, anonymize_ip: true });
    injectScriptOnce('fmb-ga4-script', `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`);
  }

  const plausibleDomain = getPlausibleDomain();
  if (plausibleDomain) {
    injectScriptOnce('fmb-plausible-script', 'https://plausible.io/js/script.js', {
      'data-domain': plausibleDomain,
    });
  }

  window.addEventListener('error', (event: ErrorEvent) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : '');
    // Ignore noisy cross-origin script errors and ResizeObserver browser quirks
    if (!msg || msg === 'Script error.' || msg.includes('ResizeObserver loop')) return;
    reportClientError(event.error || msg, {
      source: 'window.onerror',
      filename: event.filename,
      lineno: event.lineno,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : '';
    if (!msg || msg.includes('AbortError') || msg.includes('ResizeObserver')) return;
    reportClientError(reason, { source: 'unhandledrejection' });
  });
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean | undefined>
): void {
  if (typeof window === 'undefined') return;
  const cleanName = eventName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
  if (!cleanName) return;

  const cleanProps: Record<string, string | number | boolean> = {};
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null) continue;
      cleanProps[k.slice(0, 32)] =
        typeof v === 'string' ? v.slice(0, 100) : v;
    }
  }

  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', cleanName, cleanProps);
    }
    if (typeof window.plausible === 'function') {
      window.plausible(cleanName, { props: cleanProps });
    }
  } catch {
    // Non-blocking analytics
  }
}

export function reportClientError(
  error: unknown,
  context?: { source?: string; filename?: string; lineno?: number; componentStack?: string }
): void {
  if (typeof window === 'undefined') return;
  if (errorReportsSent >= MAX_ERROR_REPORTS_PER_SESSION) return;

  const message = (
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown client error'
  )
    .trim()
    .slice(0, 400);

  if (!message) return;

  const stack = (
    error instanceof Error && error.stack
      ? error.stack
      : context?.componentStack || ''
  )
    .trim()
    .slice(0, 1200);

  const signature = `${context?.source || 'err'}:${message.slice(0, 120)}`;
  if (seenErrorSignatures.has(signature)) return;
  seenErrorSignatures.add(signature);
  errorReportsSent += 1;

  const payload = JSON.stringify({
    message,
    stack,
    path: window.location.pathname.slice(0, 200),
    source: (context?.source || 'client').slice(0, 40),
    filename: context?.filename ? context.filename.slice(0, 160) : undefined,
    lineno: typeof context?.lineno === 'number' ? context.lineno : undefined,
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/db/client-error', blob);
    } else {
      void fetch('/api/db/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Never throw from error reporter
  }
}
