// Keeps the reader's AI key on this device only, encrypted with a non-exportable AES key (Web Crypto).
// The encryption key lives in IndexedDB as a CryptoKey object that script cannot read out.

const DB = "ab-secure";
const STORE = "kv";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

async function deviceKey(): Promise<CryptoKey> {
  const existing = await idb<CryptoKey | undefined>("readonly", (s) => s.get("deviceKey"));
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await idb("readwrite", (s) => s.put(key, "deviceKey"));
  return key;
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
