type Listener = (available: boolean) => void;

let updateAvailable = false;
let updateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) {
    listener(updateAvailable);
  }
}

export function setSwUpdateHandler(fn: (reloadPage?: boolean) => Promise<void>) {
  updateFn = fn;
}

export function notifySwUpdateAvailable() {
  updateAvailable = true;
  emit();
}

export function dismissSwUpdate() {
  updateAvailable = false;
  emit();
}

export function isSwUpdateAvailable(): boolean {
  return updateAvailable;
}

export function subscribeSwUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(updateAvailable);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerSwUpdate(): Promise<void> {
  if (updateFn) {
    await updateFn(true);
  } else if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
