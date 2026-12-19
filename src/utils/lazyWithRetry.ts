import { ComponentType, LazyExoticComponent, lazy } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'fmb_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \d+ failed|Unable to preload CSS/i.test(
    message
  );
}

/**
 * Reloads the page at most once per cooldown window when a stale/dropped
 * dynamic module chunk cannot be fetched (e.g. after a fresh deploy or server restart).
 */
export function triggerChunkReloadOnce(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastAt = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastAt) && now - lastAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Drop-in replacement for React.lazy that automatically retries transient
 * dynamic import failures and recovers cleanly from stale chunk hashes after deployments.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    const retryDelays = [350, 900];
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err)) {
          throw err;
        }
        if (attempt < retryDelays.length) {
          await wait(retryDelays[attempt]);
        }
      }
    }

    if (isDynamicImportError(lastError) && triggerChunkReloadOnce()) {
      // Hold suspense open while browser navigates to the fresh bundle
      return new Promise<{ default: T }>(() => {});
    }

    throw lastError;
  });
}
