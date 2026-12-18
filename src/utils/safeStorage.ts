export type StorageAvailability = 'available' | 'unavailable';

export interface StorageReadResult {
  ok: boolean;
  value: string | null;
  errorKind?: 'unavailable' | 'security' | 'unknown';
}

export interface StorageWriteResult {
  ok: boolean;
  errorKind?: 'unavailable' | 'quota' | 'security' | 'unknown';
}

function getStorageSafe(): { storage: Storage | null; errorKind?: 'unavailable' | 'security' | 'unknown' } {
  if (typeof window === 'undefined') {
    return { storage: null, errorKind: 'unavailable' };
  }
  try {
    const storage = window.localStorage;
    if (!storage) {
      return { storage: null, errorKind: 'unavailable' };
    }
    return { storage };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { storage: null, errorKind: 'security' };
    }
    return { storage: null, errorKind: 'unknown' };
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!(err instanceof DOMException)) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

export function getStorageAvailability(): StorageAvailability {
  const { storage } = getStorageSafe();
  if (!storage) return 'unavailable';
  try {
    const probeKey = '__earthquest_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return 'available';
  } catch {
    return 'unavailable';
  }
}

export function safeGetItem(key: string): StorageReadResult {
  const { storage, errorKind } = getStorageSafe();
  if (!storage) {
    return { ok: false, value: null, errorKind: errorKind ?? 'unavailable' };
  }
  try {
    return { ok: true, value: storage.getItem(key) };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { ok: false, value: null, errorKind: 'security' };
    }
    return { ok: false, value: null, errorKind: 'unknown' };
  }
}

export function safeSetItem(key: string, value: string): StorageWriteResult {
  const { storage, errorKind } = getStorageSafe();
  if (!storage) {
    return { ok: false, errorKind: errorKind ?? 'unavailable' };
  }
  try {
    storage.setItem(key, value);
    return { ok: true };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return { ok: false, errorKind: 'quota' };
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { ok: false, errorKind: 'security' };
    }
    return { ok: false, errorKind: 'unknown' };
  }
}

export function safeRemoveItem(key: string): StorageWriteResult {
  const { storage, errorKind } = getStorageSafe();
  if (!storage) {
    return { ok: false, errorKind: errorKind ?? 'unavailable' };
  }
  try {
    storage.removeItem(key);
    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { ok: false, errorKind: 'security' };
    }
    return { ok: false, errorKind: 'unknown' };
  }
}
