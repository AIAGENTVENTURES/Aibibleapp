import { onSignedIn, supabase, auth } from "./auth";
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

type Meta = { userId?: string; syncedAt?: string; dirty: boolean };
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

let timer: ReturnType<typeof setTimeout> | undefined;
let currentUser: string | undefined;

async function push() {
  if (!currentUser) return;
  setStatus({ state: "syncing" });
  try {
    const sb = await supabase();
    const { data, error } = await sb
      .from("user_data")
      .upsert({ user_id: currentUser, data: snapshot() })
      .select("updated_at")
      .single();
    if (error) throw error;
    writeMeta({ userId: currentUser, syncedAt: data.updated_at as string, dirty: false });
    setStatus({ state: "synced", at: Date.now() });
  } catch {
    setStatus({ state: "error" });
  }
}

async function pull(userId: string) {
  setStatus({ state: "syncing" });
  try {
    const sb = await supabase();
    const { data, error } = await sb.from("user_data").select("data, updated_at").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    let meta = readMeta();
    // A different account on this device: treat what's here as new local changes to add to theirs.
    if (meta.userId && meta.userId !== userId) meta = { dirty: true };
    if (!data) return push();
    const remoteNewer = !meta.syncedAt || new Date(data.updated_at as string) > new Date(meta.syncedAt);
    if (remoteNewer) {
      apply(meta.dirty || !meta.syncedAt ? merge(snapshot(), data.data as Record<string, unknown>) : (data.data as Record<string, unknown>));
      if (meta.dirty || !meta.syncedAt) return push();
      writeMeta({ userId, syncedAt: data.updated_at as string, dirty: false });
      setStatus({ state: "synced", at: Date.now() });
    } else if (meta.dirty) return push();
    else setStatus({ state: "synced", at: Date.now() });
  } catch {
    setStatus({ state: "error" });
  }
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  for (const s of Object.values(SYNCED))
    s.subscribe(() => {
      if (applying) return;
      writeMeta({ ...readMeta(), dirty: true });
      if (!currentUser) return;
      clearTimeout(timer);
      timer = setTimeout(push, 2000);
    });
  onSignedIn((a) => {
    currentUser = a.id;
    void pull(a.id);
  });
  auth.subscribe(() => {
    if (auth.get().status !== "signedIn") currentUser = undefined;
  });
  // Catch up when the app comes back to the foreground.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && currentUser) void pull(currentUser);
  });
}

export function syncNow() {
  if (currentUser) void pull(currentUser);
}
