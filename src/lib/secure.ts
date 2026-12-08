// Keeps the reader's AI key on this device only, encrypted with a non-exportable AES key (Web Crypto).
// The encryption key lives in IndexedDB as a CryptoKey object that script cannot read out.

const DB = "ab-secure";
const STORE = "kv";

let dbPromise: Promise<IDBDatabase> | undefined;
/** One shared connection for the app's lifetime. */
function openDB(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = undefined;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    dbPromise = undefined;
    throw e;
  });
  return dbPromise;
}

/** Runs one request and resolves once its transaction has finished (so writes are on disk). */
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result as T);
    tx.onerror = () => reject(tx.error ?? req.error);
    tx.onabort = () => reject(tx.error ?? new Error("Storage was interrupted."));
  });
}

let keyPromise: Promise<CryptoKey> | undefined;
/** The device's encryption key. Made once; two callers at the same moment get the same key. */
function deviceKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const existing = await idb<CryptoKey | undefined>("readonly", (s) => s.get("deviceKey"));
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    // "add" fails if another tab made a key first; then use that one.
    try {
      await idb("readwrite", (s) => s.add(key, "deviceKey"));
      return key;
    } catch {
      const other = await idb<CryptoKey | undefined>("readonly", (s) => s.get("deviceKey"));
      if (other) return other;
      throw new Error("Couldn't set up secure storage on this device.");
    }
  })().catch((e) => {
    keyPromise = undefined;
    throw e;
  });
  return keyPromise;
}

let memo: string | null | undefined;
const listeners = new Set<() => void>();

export async function saveApiKey(apiKey: string) {
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(apiKey));
  await idb("readwrite", (s) => s.put({ iv, data, last4: apiKey.slice(-4) }, "apiKey"));
  memo = apiKey;
  listeners.forEach((l) => l());
}

export async function loadApiKey(): Promise<string | null> {
  if (memo !== undefined) return memo;
  try {
    const rec = await idb<{ iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer } | undefined>("readonly", (s) => s.get("apiKey"));
    if (!rec) return (memo = null);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv }, await deviceKey(), rec.data);
    return (memo = new TextDecoder().decode(plain));
  } catch {
    return (memo = null);
  }
}

export async function apiKeyHint(): Promise<string | null> {
  try {
    const rec = await idb<{ last4: string } | undefined>("readonly", (s) => s.get("apiKey"));
    return rec ? rec.last4 : null;
  } catch {
    return null;
  }
}

export async function removeApiKey() {
  await idb("readwrite", (s) => s.delete("apiKey"));
  memo = null;
  listeners.forEach((l) => l());
}

export function onKeyChange(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
