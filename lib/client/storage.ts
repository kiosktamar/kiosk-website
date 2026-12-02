export type StorageKind = 'local' | 'session';

function getStorage(kind: StorageKind): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function readJson<T>(key: string, kind: StorageKind = 'local'): T | null {
  try {
    const store = getStorage(kind);
    if (!store) return null;
    const raw = store.getItem(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown, kind: StorageKind = 'local'): void {
  try {
    const store = getStorage(kind);
    if (!store) return;
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function remove(key: string, kind: StorageKind = 'local'): void {
  try {
    const store = getStorage(kind);
    if (!store) return;
    store.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}
