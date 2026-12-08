import { auth, onAccountDeleted, onBeforeSignOut, onSignedIn, supabase } from "./auth";
import { bookmarks, highlights, notes, planProgress, sermons, settings } from "./store";

// Keeps a signed-in reader's highlights, notes, saved verses, plans, sermon studies and settings
// in step across devices. Everything is one JSON row per account (table user_data), protected by
// row-level security so each account can only read and write its own row.
// AI chats and the AI key never leave the device.

type AnyStore = { get: () => unknown; set: (v: never) => void; subscribe: (l: () => void) => () => void };
const SYNCED: Record<string, AnyStore> = {
  settings: settings as unknown as AnyStore,
  highlights: highlights as unknown as AnyStore,
  notes: notes as unknown as AnyStore,
  bookmarks: bookmarks as unknown as AnyStore,
  plans: planProgress as unknown as AnyStore,
  sermons: sermons as unknown as AnyStore,
};

export type Meta = { userId?: string; syncedAt?: string; dirty: boolean };
const META_KEY = "ab.sync";
function readMeta(): Meta {
  try {
    return { dirty: false, ...JSON.parse(localStorage.getItem(META_KEY) || "{}") };
  } catch {
    return { dirty: false };
  }
}
function writeMeta(m: Meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

export type SyncStatus = { state: "idle" | "syncing" | "synced" | "error"; at?: number };
let status: SyncStatus = { state: "idle" };
const listeners = new Set<() => void>();
export const syncStatus = {
  get: () => status,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
function setStatus(s: SyncStatus) {
  status = s;
  listeners.forEach((l) => l());
}

function snapshot(): Record<string, unknown> {
  return Object.fromEntries(Object.entries(SYNCED).map(([k, s]) => [k, s.get()]));
}

let applying = false;
function apply(data: Record<string, unknown>) {
  applying = true;
  try {
    for (const [k, s] of Object.entries(SYNCED)) if (data[k] !== undefined) s.set(data[k] as never);
  } finally {
    applying = false;
  }
}

/** Combine two copies when both changed: keep everything, newest note wins, plan days add up. */
export function merge(local: Record<string, unknown>, remote: Record<string, unknown>): Record<string, unknown> {
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const out: Record<string, unknown> = { ...remote, ...local };
  out.settings = { ...obj(remote.settings), ...obj(local.settings) };
  out.highlights = { ...obj(remote.highlights), ...obj(local.highlights) };
  out.bookmarks = { ...obj(remote.bookmarks), ...obj(local.bookmarks) };
  out.sermons = { ...obj(remote.sermons), ...obj(local.sermons) };
  const n: Record<string, { updated: number }> = { ...(obj(remote.notes) as Record<string, { updated: number }>) };
  for (const [k, v] of Object.entries(obj(local.notes) as Record<string, { updated: number }>))
    if (!n[k] || (v.updated ?? 0) >= (n[k].updated ?? 0)) n[k] = v;
  out.notes = n;
  const p: Record<string, { started: number; done: number[] }> = {
    ...(obj(remote.plans) as Record<string, { started: number; done: number[] }>),
  };
  for (const [k, v] of Object.entries(obj(local.plans) as Record<string, { started: number; done: number[] }>)) {
    const r = p[k];
    p[k] = r ? { started: Math.min(r.started, v.started), done: [...new Set([...r.done, ...v.done])].sort((a, b) => a - b) } : v;
  }
  out.plans = p;
  return out;
}

const STUDY = ["highlights", "notes", "bookmarks", "plans", "sermons"] as const;
const STASH_PREFIX = "ab.sync.stash.";

export type RemoteRow = { data: Record<string, unknown>; updated_at: string } | null;
export type Plan = {
  /** What to put in the stores, if anything changes on this device. */
  next?: Record<string, unknown>;
  /** Whether this device's copy should then be sent to the account. */
  push: boolean;
  /** The time of the account copy this device now matches, when no push follows. */
  syncedAt?: string;
  /** Save this device's study items for that (previous) account before replacing them. */
  stashFor?: string;
};

/**
 * Work out what one sync does. Pure, so it can be tested without Supabase.
 * - A different account signing in on this device never inherits the last account's items: they are
 *   set aside (if not yet synced) and the new account's own items replace them. Settings stay.
 * - The same account (or items made before anyone signed in) are combined with the account copy.
 */
export function plan(
  meta: Meta,
  userId: string,
  local: Record<string, unknown>,
  remote: RemoteRow,
  stash?: Record<string, unknown>,
): Plan {
  if (meta.userId && meta.userId !== userId) {
    const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
    const cleared: Record<string, unknown> = { settings: local.settings };
    for (const k of STUDY) cleared[k] = {};
    let next = remote
      ? { ...cleared, ...remote.data, settings: { ...obj(local.settings), ...obj(remote.data.settings) } }
      : cleared;
    if (stash) next = merge(stash, next);
    const stashFor = meta.dirty ? meta.userId : undefined;
    if (!remote || stash) return { next, push: true, stashFor };
    return { next, push: false, syncedAt: remote.updated_at, stashFor };
  }
  const unsynced = meta.dirty || !meta.syncedAt;
  let base = local;
  if (stash) base = merge(stash, local);
  if (!remote) return { next: stash ? base : undefined, push: true };
  const remoteNewer = !meta.syncedAt || new Date(remote.updated_at) > new Date(meta.syncedAt);
  if (remoteNewer) {
    if (unsynced || stash) return { next: merge(base, remote.data), push: true };
    return { next: remote.data, push: false, syncedAt: remote.updated_at };
  }
  if (unsynced || stash) return { next: stash ? base : undefined, push: true };
  return { push: false, syncedAt: meta.syncedAt };
}

function readStash(userId: string): Record<string, unknown> | undefined {
  try {
    const raw = localStorage.getItem(STASH_PREFIX + userId);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
function writeStash(userId: string, data: Record<string, unknown> | undefined) {
  try {
    if (data) localStorage.setItem(STASH_PREFIX + userId, JSON.stringify(data));
    else localStorage.removeItem(STASH_PREFIX + userId);
  } catch {
    /* ignore */
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let currentUser: string | undefined;
/** Counts changes made on this device, so a change made while a sync is on its way isn't lost. */
let edits = 0;

async function push(userId: string) {
  const sb = await supabase();
  const sentAt = edits;
  const { data, error } = await sb.from("user_data").upsert({ user_id: userId, data: snapshot() }).select("updated_at").single();
  if (error) throw error;
  writeMeta({ userId, syncedAt: data.updated_at as string, dirty: edits !== sentAt });
}

async function runSync(userId: string) {
  setStatus({ state: "syncing" });
  try {
    const sb = await supabase();
    const startedAt = edits;
    const { data, error } = await sb.from("user_data").select("data, updated_at").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (currentUser !== userId) return; // signed out or switched while waiting
    const stash = readStash(userId);
    // Something changed here while the copy was on its way: count it as unsynced so it is combined, not overwritten.
    const meta = edits !== startedAt ? { ...readMeta(), dirty: true } : readMeta();
    const p = plan(meta, userId, snapshot(), data as RemoteRow, stash);
    if (p.stashFor) writeStash(p.stashFor, Object.fromEntries(STUDY.map((k) => [k, SYNCED[k].get()])));
    if (p.next) apply(p.next);
    if (p.push) await push(userId);
    else writeMeta({ userId, syncedAt: p.syncedAt, dirty: false });
    if (stash) writeStash(userId, undefined);
    setStatus({ state: "synced", at: Date.now() });
  } catch {
    setStatus({ state: "error" });
  }
}

// One sync at a time; a request that comes in meanwhile runs once more right after, for whoever is signed in then.
let running: Promise<void> | undefined;
let again = false;
function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        if (currentUser) await runSync(currentUser);
      } while (again && currentUser);
    } finally {
      running = undefined;
    }
  })();
  return running;
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  for (const s of Object.values(SYNCED))
    s.subscribe(() => {
      if (applying) return;
      edits++;
      writeMeta({ ...readMeta(), dirty: true });
      if (!currentUser) return;
      clearTimeout(timer);
      // Fetch the account copy first, so another device's newer changes are combined, not overwritten.
      timer = setTimeout(() => void sync(), 2000);
    });
  onSignedIn((a) => {
    currentUser = a.id;
    void sync();
  });
  onBeforeSignOut(async () => {
    clearTimeout(timer);
    if (!currentUser) return;
    if (running) await running;
    if (readMeta().dirty) await sync();
  });
  onAccountDeleted(() => {
    clearTimeout(timer);
    // The account's copy is gone; what's on this device is now plain local data again.
    writeMeta({ dirty: true });
  });
  auth.subscribe(() => {
    if (auth.get().status !== "signedIn") {
      currentUser = undefined;
      clearTimeout(timer);
    }
  });
  // Catch up when the app comes back to the foreground.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && currentUser) void sync();
  });
}

export function syncNow() {
  if (currentUser) void sync();
}
