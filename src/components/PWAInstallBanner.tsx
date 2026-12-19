import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import {
  dismissSwUpdate,
  subscribeSwUpdate,
  triggerSwUpdate,
} from '../utils/pwaUpdate';

type GuideMode = 'ios' | 'android' | null;

function isAdOrSharedLanding(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const adOrClaimParams = [
    'claim',
    'claimStore',
    'gclid',
    'fbclid',
    'wbraid',
    'gbraid',
    'msclkid',
    'utm_source',
    'utm_medium',
    'utm_campaign',
  ];
  if (adOrClaimParams.some((key) => Boolean(params.get(key)))) {
    return true;
  }
  const path = window.location.pathname.toLowerCase();
  return (
    path.startsWith('/v/') ||
    path.startsWith('/fmb/') ||
    path.startsWith('/@') ||
    path.startsWith('/shop/p/') ||
    path.startsWith('/claim')
  );
}

interface InstallGuideModalProps {
  mode: GuideMode;
  isIOSSafari: boolean;
  isInAppBrowser: boolean;
  isInstallable: boolean;
  installing: boolean;
  onNativeInstall?: () => void;
  onClose: () => void;
}

function InstallGuideModal({
  mode,
  isIOSSafari,
  isInAppBrowser,
  isInstallable,
  installing,
  onNativeInstall,
  onClose,
}: InstallGuideModalProps) {
  if (!mode) return null;

  const isIosGuide = mode === 'ios';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brand Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-[#ef6c22]/12 via-[#e11d74]/10 to-[#a21caf]/12 px-5 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png?v=3"
              alt="FindMyBites App Icon"
              width={48}
              height={48}
              decoding="async"
              className="size-12 rounded-2xl bg-white p-0.5 shadow-sm ring-1 ring-black/10"
            />
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-brand">
                <Sparkles className="size-2.5" aria-hidden="true" />
                {isIosGuide ? 'iPhone & iPad App' : 'Android App · Free'}
              </span>
              <h3
                id="pwa-install-guide-title"
                className="mt-0.5 text-base font-extrabold tracking-tight text-foreground"
              >
                {isIosGuide ? 'Install FindMyBites on iPhone' : 'Install FindMyBites App'}
              </h3>
              <p className="text-xs text-muted-foreground">
                Instant access from your Home Screen — no App Store needed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:size-9"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
          {isIosGuide && !isIOSSafari && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              <strong>Tip:</strong> On iPhone, Home Screen installation works in{' '}
              <strong>Safari</strong>. If you opened this link from WhatsApp, Instagram, or Chrome,
              tap the menu icon and choose <strong>Open in Safari</strong> first.
            </div>
          )}

          {!isIosGuide && isInAppBrowser && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              <strong>Tip:</strong> You are viewing inside WhatsApp / Instagram. Tap the top-right{' '}
              <strong>⋮</strong> menu and choose <strong>Open in Chrome</strong> for 1-tap app
              installation.
            </div>
          )}

          {isIosGuide ? (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground">
                  1
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>Tap the Share button</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                      <Share className="size-3.5" aria-hidden="true" />
                      Share
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Located at the bottom center of your Safari toolbar (or top-right on iPad).
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground">
                  2
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>Scroll &amp; tap</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-semibold text-foreground">
                      <PlusSquare className="size-3.5 text-brand" aria-hidden="true" />
                      Add to Home Screen
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Scroll down the Share sheet options until you see Add to Home Screen.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-600 text-xs font-extrabold text-white">
                  3
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>Tap</span>
                    <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                      Add
                    </span>
                    <span>at the top right</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    FindMyBites will appear right on your iPhone Home Screen like a native app.
                  </p>
                </div>
              </li>
            </ol>
          ) : isInstallable && onNativeInstall ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                <ul className="space-y-2 text-xs font-medium text-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>1-tap FindMyBites icon right on your Home Screen</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>Faster browsing of local bakers, live counters &amp; party decor</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>Fast local quotes &amp; menu browsing · Lightweight (&lt;1 MB)</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                disabled={installing}
                onClick={onNativeInstall}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ef6c22] to-[#e11d74] py-3 text-sm font-extrabold text-white shadow-md transition-transform active:scale-[0.98] hover:brightness-110 disabled:opacity-65"
              >
                <Download className="size-4 shrink-0" aria-hidden="true" />
                <span>{installing ? 'Opening Installer…' : 'Install FindMyBites App'}</span>
              </button>
            </div>
          ) : (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground">
                  1
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>Tap the browser menu</span>
                    <span className="inline-flex items-center rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-semibold text-foreground">
                      <MoreVertical className="size-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    In Chrome on Android, tap the three dots in the top-right corner. If you opened
                    this inside WhatsApp or Instagram, tap <strong>Open in Chrome</strong> first.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground">
                  2
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>Tap</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-semibold text-foreground">
                      <Download className="size-3.5 text-brand" aria-hidden="true" />
                      Install app
                    </span>
                    <span>or</span>
                    <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-semibold text-foreground">
                      Add to Home screen
                    </span>
                  </div>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-600 text-xs font-extrabold text-white">
                  3
                </span>
                <div className="flex-1 text-sm leading-snug text-foreground">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                    <span>Confirm Install</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    The FindMyBites app icon will be added directly to your Android home screen and
                    app drawer.
                  </p>
                </div>
              </li>
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-border bg-muted/30 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {!isIosGuide && isInstallable && onNativeInstall ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full cursor-pointer rounded-xl py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Not now
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full cursor-pointer rounded-xl bg-brand py-2.5 text-sm font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
            >
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface PWAInstallBannerProps {
  onInstalledToast?: (msg: string) => void;
}

/**
 * Compact, dismissible top app install banner.
 * Never opens a blocking popup automatically and stays hidden on ad/shared landings
 * or when already running as an installed PWA.
 */
export function PWAInstallBanner({ onInstalledToast }: PWAInstallBannerProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isIOSSafari,
    isAndroid,
    isInAppBrowser,
    isMobile,
    install,
  } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (isAdOrSharedLanding()) return true;
    try {
      return sessionStorage.getItem('fmb_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [guideMode, setGuideMode] = useState<GuideMode>(null);
  const [installing, setInstalling] = useState(false);

  // Close guide automatically if app finishes installing
  useEffect(() => {
    if (isInstalled && guideMode) {
      setGuideMode(null);
    }
  }, [isInstalled, guideMode]);

  if (isInstalled) {
    return null;
  }

  const shouldShowBanner = !dismissed && (isIOS || isAndroid || isMobile || isInstallable);

  const handleAndroidOrNativeInstall = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        const outcome = await install();
        if (outcome === 'accepted') {
          setGuideMode(null);
          onInstalledToast?.('FindMyBites app installed! Find it on your home screen.');
        } else if (outcome === 'unavailable') {
          setGuideMode('android');
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setGuideMode('android');
  };

  const handleDismissBanner = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('fmb_pwa_banner_dismissed', '1');
    } catch {
      // ignore storage restrictions
    }
  };

  const handleCloseGuide = () => {
    setGuideMode(null);
  };

  if (!shouldShowBanner && !guideMode) {
    return null;
  }

  return (
    <>
      {shouldShowBanner && (
        <div className="relative z-30 border-b border-orange-500/25 bg-gradient-to-r from-[#1a1210] via-[#2b1815] to-[#1f1224] text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src="/pwa-192x192.png?v=3"
                alt="FindMyBites App"
                width={36}
                height={36}
                decoding="async"
                className="size-9 shrink-0 rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-white/20"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold leading-tight text-white sm:text-sm">
                  {isIOS ? 'Install FindMyBites on iPhone' : 'Get the FindMyBites App'}
                </p>
                <p className="truncate text-[11px] leading-tight text-white/75">
                  {isIOS
                    ? 'Tap Share → Add to Home Screen for instant access'
                    : '1-tap download for Android · Faster local discovery'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {isIOS ? (
                <button
                  type="button"
                  onClick={() => setGuideMode('ios')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ef6c22] to-[#e11d74] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition-transform active:scale-95 hover:brightness-110 sm:min-h-[36px] sm:py-1.5"
                >
                  <Share className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>How to Install</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void handleAndroidOrNativeInstall()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ef6c22] to-[#e11d74] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition-transform active:scale-95 hover:brightness-110 disabled:opacity-65 sm:min-h-[36px] sm:py-1.5"
                >
                  <Download className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{installing ? 'Opening…' : 'Install App'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label="Dismiss app download banner"
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white sm:size-9"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      <InstallGuideModal
        mode={guideMode}
        isIOSSafari={isIOSSafari}
        isInAppBrowser={isInAppBrowser}
        isInstallable={isInstallable}
        installing={installing}
        onNativeInstall={() => void handleAndroidOrNativeInstall()}
        onClose={handleCloseGuide}
      />
    </>
  );
}

/**
 * Compact header button so users on Android, iPhone, or Desktop Chrome can still install
 * the app even after closing the top banner.
 */
export function PWAHeaderInstallButton({
  onInstalledToast,
  variant = 'header',
}: PWAInstallBannerProps & { variant?: 'header' | 'mobile-pill' }) {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, isAndroid, isInAppBrowser, install } =
    usePWAInstall();
  const [guideMode, setGuideMode] = useState<GuideMode>(null);
  const [installing, setInstalling] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS && !isAndroid) return null;

  const handleNativeInstall = async () => {
    if (!isInstallable) {
      setGuideMode('android');
      return;
    }
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome === 'accepted') {
        setGuideMode(null);
        onInstalledToast?.('FindMyBites app installed!');
      } else if (outcome === 'unavailable') {
        setGuideMode('android');
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleClick = async () => {
    if (isIOS) {
      setGuideMode('ios');
      return;
    }
    await handleNativeInstall();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={isIOS ? 'Install iOS App' : 'Get FindMyBites App'}
        title={isIOS ? 'How to install FindMyBites on iPhone' : 'Install FindMyBites App'}
        className={
          variant === 'mobile-pill'
            ? 'inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft/75 px-3.5 font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground whitespace-nowrap'
            : 'inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft/70 px-2.5 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground sm:min-h-[36px] sm:min-w-0 sm:px-2.5 whitespace-nowrap shrink-0'
        }
      >
        {isIOS ? (
          <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className={variant === 'mobile-pill' ? 'inline' : 'hidden 2xl:inline'}>
          {isIOS ? 'iPhone App' : 'Install App'}
        </span>
      </button>

      <InstallGuideModal
        mode={guideMode}
        isIOSSafari={isIOSSafari}
        isInAppBrowser={isInAppBrowser}
        isInstallable={isInstallable}
        installing={installing}
        onNativeInstall={() => void handleNativeInstall()}
        onClose={() => setGuideMode(null)}
      />
    </>
  );
}

/**
 * Slim offline bar rendered directly under the header when the device loses network connectivity.
 * Kept in document flow so it never overlaps bottom toasts or mobile navigation on 360px screens.
 */
export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="w-full border-b border-amber-600/35 bg-amber-500 px-3 py-1.5 text-xs font-bold text-neutral-950"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 text-center">
        <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
        <span>Offline mode — showing cached pages</span>
      </div>
    </div>
  );
}

/**
 * Compact prompt shown when the service worker detects a newer build.
 */
export function PWAUpdatePrompt({
  onVisibilityChange,
}: {
  onVisibilityChange?: (visible: boolean) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    return subscribeSwUpdate((available) => {
      setVisible(available);
      onVisibilityChange?.(available);
    });
  }, [onVisibilityChange]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-3 right-3 z-50 mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-brand/40 bg-foreground px-3.5 py-2 text-xs font-semibold text-background shadow-2xl sm:left-auto sm:right-6 lg:bottom-6"
    >
      <div className="flex min-w-0 items-center gap-2">
        <RefreshCw className="size-4 shrink-0 text-brand" aria-hidden="true" />
        <span className="truncate">A new version is available.</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={refreshing}
          onClick={() => {
            setRefreshing(true);
            void triggerSwUpdate();
          }}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg bg-brand px-3.5 text-xs font-extrabold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-65 sm:min-h-[36px]"
        >
          {refreshing ? 'Updating…' : 'Refresh'}
        </button>
        <button
          type="button"
          onClick={() => dismissSwUpdate()}
          aria-label="Dismiss update notice"
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-background/75 transition-colors hover:bg-background/15 hover:text-background sm:size-9"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
