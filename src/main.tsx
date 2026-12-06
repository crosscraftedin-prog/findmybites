import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import type { BeforeInstallPromptEvent } from './hooks/usePWAInstall.ts';
import './index.css';
import { initAnalyticsAndErrorMonitoring } from './utils/analytics';
import { notifySwUpdateAvailable, setSwUpdateHandler } from './utils/pwaUpdate';

initAnalyticsAndErrorMonitoring();

// Capture beforeinstallprompt early so it is never missed before React mounts
window.addEventListener('beforeinstallprompt', (e: Event) => {
  e.preventDefault();
  window.__fmbDeferredInstallPrompt = e as BeforeInstallPromptEvent;
});

// Register PWA Service Worker in prompt mode so open tabs show a Refresh banner
// instead of reloading silently mid-checkout or mid-edit.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    notifySwUpdateAvailable();
  },
  onRegisterError(err) {
    console.warn('[PWA] Service worker registration skipped:', err);
  },
});
setSwUpdateHandler(updateSW);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
