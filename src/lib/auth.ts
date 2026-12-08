import type { SupabaseClient, User } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config";

// The app's own accounts. Reading is open to everyone; signing in unlocks AI study and keeps
// highlights, notes and plans in step across devices. Sign-in is by a 6-digit code sent by email,
// so there are no passwords to store or lose. Accounts live in Supabase (auth + one table).

export const accountsEnabled = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

export type Account = { id: string; email: string; name: string; created: string };
export type AuthState =
  | { status: "off" } // accounts not configured for this build
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; account: Account };

let state: AuthState = accountsEnabled ? { status: "loading" } : { status: "off" };
const listeners = new Set<() => void>();
function setState(next: AuthState) {
  state = next;
  listeners.forEach((l) => l());
}

export const auth = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function isSignedIn() {
  return state.status === "signedIn";
}

export function currentAccount(): Account | null {
  return state.status === "signedIn" ? state.account : null;
}

let clientPromise: Promise<SupabaseClient> | undefined;

/** The Supabase client, loaded on first use so the reader opens fast. */
export function supabase(): Promise<SupabaseClient> {
  if (!accountsEnabled) return Promise.reject(new Error("Accounts aren't switched on for this app yet."));
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "ab.auth" },
    }),
  );
  return clientPromise;
}

function toAccount(u: User): Account {
  const meta = (u.user_metadata ?? {}) as { display_name?: string };
  return { id: u.id, email: u.email ?? "", name: meta.display_name ?? "", created: u.created_at };
}

const signedInHooks = new Set<(a: Account) => void>();
/** Run something each time someone signs in or the app opens signed in (used by sync). */
export function onSignedIn(fn: (a: Account) => void) {
  signedInHooks.add(fn);
  if (state.status === "signedIn") fn(state.account);
  return () => signedInHooks.delete(fn);
}

const beforeSignOutHooks = new Set<() => Promise<void>>();
/** Run something before signing out, like sending changes not yet synced (used by sync). */
export function onBeforeSignOut(fn: () => Promise<void>) {
  beforeSignOutHooks.add(fn);
  return () => beforeSignOutHooks.delete(fn);
}

const deletedHooks = new Set<() => void>();
/** Run something after the account is deleted (used by sync). */
export function onAccountDeleted(fn: () => void) {
  deletedHooks.add(fn);
  return () => deletedHooks.delete(fn);
}

async function runBeforeSignOut() {
  // Give unsynced changes a few seconds to reach the account, but never block signing out.
  const hooks = [...beforeSignOutHooks].map((h) => h().catch(() => {}));
  await Promise.race([Promise.all(hooks), new Promise((r) => setTimeout(r, 5000))]);
}

let started = false;
/** Restore the saved session, if any, and follow sign-ins and sign-outs. */
export async function startAuth() {
  if (started || !accountsEnabled) return;
  started = true;
  try {
    const sb = await supabase();
    const apply = (u: User | null | undefined) => {
      const prev = state;
      if (u) {
        const account = toAccount(u);
        setState({ status: "signedIn", account });
        if (prev.status !== "signedIn" || prev.account.id !== account.id) signedInHooks.forEach((h) => h(account));
      } else setState({ status: "signedOut" });
    };
    const { data } = await sb.auth.getSession();
    apply(data.session?.user);
    sb.auth.onAuthStateChange((_event, session) => apply(session?.user));
  } catch {
    setState({ status: "signedOut" });
  }
}

const AUTH_MESSAGES: [RegExp, string][] = [
  [/rate limit|too many|security purposes/i, "Too many codes asked for. Wait a minute, then try again."],
  [/email.*(invalid|format)|(invalid|format).*email/i, "That email address doesn't look right."],
  [/expired|invalid|token/i, "That code didn't work. Check it, or ask for a new one."],
  [/fetch|network/i, "Couldn't reach the sign-in service. Check your connection."],
];
export function authError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return AUTH_MESSAGES.find(([re]) => re.test(msg))?.[1] ?? msg;
}

/** Email a 6-digit sign-in code (the same email also carries a link). New emails get an account. */
export async function sendCode(email: string) {
  const sb = await supabase();
  const { error } = await sb.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
}

export async function verifyCode(email: string, code: string) {
  const sb = await supabase();
  const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ""), type: "email" });
  if (error) throw error;
}

export async function updateName(name: string) {
  const sb = await supabase();
  const { data, error } = await sb.auth.updateUser({ data: { display_name: name.trim().slice(0, 60) } });
  if (error) throw error;
  if (data.user) setState({ status: "signedIn", account: toAccount(data.user) });
}

export async function signOut() {
  const sb = await supabase();
  await runBeforeSignOut();
  await sb.auth.signOut();
  setState({ status: "signedOut" });
}

/** Deletes the account and everything synced to it. What's on this device stays until the reader clears it. */
export async function deleteAccount() {
  const sb = await supabase();
  const { error } = await sb.rpc("delete_my_account");
  if (error) throw error;
  deletedHooks.forEach((h) => h());
  await sb.auth.signOut({ scope: "local" });
  setState({ status: "signedOut" });
}
