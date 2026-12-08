import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { APP_NAME, DONATE_URL, SOURCE_URL } from "../config";
import { MODELS, testKey } from "../lib/ai";
import { isSavedOffline, listTranslations, saveOffline, type TranslationInfo } from "../lib/bible";
import { bookById } from "../lib/books";
import { accountsEnabled, auth, authError, deleteAccount, sendCode, signOut, updateName, verifyCode } from "../lib/auth";
import { goToRef, nav } from "../lib/nav";
import { syncNow, syncStatus } from "../lib/sync";
import { formatRef } from "../lib/ref";
import { apiKeyHint, loadApiKey, onKeyChange, removeApiKey, saveApiKey } from "../lib/secure";
import { bookmarks, highlights, notes, settings, usage, useStore, type Level, type Tradition } from "../lib/store";
import { DisplaySheet } from "./Read";

/** Whether this device has an AI key: undefined until the encrypted store has been checked. */
function useKeyState(): boolean | undefined {
  const [has, setHas] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const check = () => loadApiKey().then((k) => live && setHas(!!k));
    check();
    const off = onKeyChange(check);
    return () => {
      live = false;
      off();
    };
  }, []);
  return has;
}

export function useHasKey() {
  return useKeyState() === true;
}

/** What AI study still needs on this device: an account, then the reader's own key. */
export function useAiReady() {
  const a = useStore(auth);
  const key = useKeyState();
  const signedIn = a.status === "signedIn";
  const hasKey = key === true;
  // known is false for a moment at start-up, while the saved sign-in and key are read.
  const known = a.status !== "loading" && key !== undefined;
  return { accounts: accountsEnabled, signedIn, hasKey, known, ready: signedIn && hasKey };
}

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferredInstall: BIPEvent | null = null;
const installListeners = new Set<() => void>();
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e as BIPEvent;
  installListeners.forEach((l) => l());
});

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    installListeners.add(l);
    return () => {
      installListeners.delete(l);
    };
  }, []);
  return {
    canPrompt: !!deferredInstall,
    ios: isIOS(),
    installed: isStandalone(),
    prompt: async () => {
      if (!deferredInstall) return;
      await deferredInstall.prompt();
      deferredInstall = null;
      force((n) => n + 1);
    },
  };
}

export function Me() {
  const s = useStore(settings);
  const { meSection } = useStore(nav);
  const hasKey = useHasKey();
  const [hint, setHint] = useState<string | null>(null);
  const a = useStore(auth);
  const sync = useStore(syncStatus);
  const [sheet, setSheet] = useState<"" | "account" | "key" | "display" | "saved" | "about" | "install" | "support">("");
  const u = useStore(usage);
  const inst = useInstall();
  const set = (patch: Partial<typeof s>) => settings.set((p) => ({ ...p, ...patch }));
  const counts = {
    h: Object.keys(useStore(highlights)).length,
    n: Object.keys(useStore(notes)).length,
    b: Object.keys(useStore(bookmarks)).length,
  };

  useEffect(() => {
    apiKeyHint().then(setHint);
  }, [hasKey]);

  useEffect(() => {
    if (meSection === "key" || meSection === "account") {
      setSheet(meSection === "key" && a.status === "signedIn" ? "key" : "account");
      nav.set({ meSection: undefined });
    }
  }, [meSection, a.status]);

  return (
    <div className="screen">
      <header className="topbar">
        <span className="screen-title">Me</span>
      </header>
      <div className="page">
        {!inst.installed && (inst.canPrompt || inst.ios) && (
          <button className="install-card" onClick={() => (inst.canPrompt ? inst.prompt() : setSheet("install"))}>
            <Icon name="install" size={26} />
            <span className="card-row-main">
              <strong>Add {APP_NAME} to your home screen</strong>
              <span className="muted small">Opens full screen and works offline, like any app.</span>
            </span>
            <Icon name="chevronRight" />
          </button>
        )}

        {a.status !== "off" && (
          <>
            <div className="section-label">Account</div>
            <div className="group">
              <button className="group-row" onClick={() => setSheet("account")}>
                <span className="avatar">{a.status === "signedIn" ? (a.account.name || a.account.email).slice(0, 1).toUpperCase() : <Icon name="me" size={20} />}</span>
                <span className="card-row-main">
                  {a.status === "signedIn" ? (
                    <>
                      <span>{a.account.name || a.account.email}</span>
                      <span className="muted small">
                        {sync.state === "syncing"
                          ? "Syncing…"
                          : sync.state === "error"
                            ? "Couldn't sync. Tap to try again."
                            : "Notes, highlights and plans sync to your account"}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{a.status === "loading" ? "Checking your account…" : "Sign in or create a free account"}</span>
                      <span className="muted small">Needed for AI study. Keeps your notes on every device.</span>
                    </>
                  )}
                </span>
                <Icon name="chevronRight" />
              </button>
            </div>
          </>
        )}

        <div className="section-label">AI study</div>
        <div className="group">
          <button className="group-row" onClick={() => setSheet(a.status === "signedIn" ? "key" : "account")}>
            <Icon name="key" />
            <span className="card-row-main">
              <span>Your AI key</span>
              <span className="muted small">{a.status !== "signedIn"
                  ? accountsEnabled
                    ? "Sign in first. Reading works without an account."
                    : "AI study opens once accounts are switched on."
                  : hasKey
                    ? `Connected · ends in ${hint ?? "…"}`
                    : "Not set up yet"}</span>
            </span>
            <span className={"status-dot" + (hasKey ? " ok" : "")} />
          </button>
          <div className="group-row col">
            <span className="row-label">Model</span>
            <div className="radio-list">
              {MODELS.map((m) => (
                <label key={m.id} className={"radio" + (s.model === m.id ? " on" : "")}>
                  <input type="radio" name="model" checked={s.model === m.id} onChange={() => set({ model: m.id })} />
                  <span>
                    <strong>{m.name}</strong>
                    <span className="muted small block">{m.blurb}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="group-row col">
            <span className="row-label">Answer depth</span>
            <div className="segmented">
              {(
                [
                  ["simple", "New to it"],
                  ["standard", "Standard"],
                  ["deep", "In depth"],
                ] as [Level, string][]
              ).map(([v, l]) => (
                <button key={v} className={s.level === v ? "on" : ""} onClick={() => set({ level: v })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="group-row col">
            <span className="row-label">On disputed questions</span>
            <select className="input" value={s.tradition} onChange={(e) => set({ tradition: e.target.value as Tradition })}>
              <option value="all">Show all main views</option>
              <option value="protestant">Lead with Protestant views</option>
              <option value="catholic">Lead with Catholic views</option>
              <option value="orthodox">Lead with Orthodox views</option>
            </select>
          </div>
          {u.dollars > 0 && (
            <div className="group-row">
              <span className="card-row-main">
                <span>Estimated AI spend on this device</span>
                <span className="muted small">Since {new Date(u.since).toLocaleDateString()}. Your Anthropic bill is the final word.</span>
              </span>
              <strong>${u.dollars < 0.01 ? "<0.01" : u.dollars.toFixed(2)}</strong>
            </div>
          )}
        </div>

        <div className="section-label">Reading</div>
        <div className="group">
          <button className="group-row" onClick={() => setSheet("display")}>
            <Icon name="type" />
            <span className="card-row-main">
              <span>Text and display</span>
              <span className="muted small">
                {s.fontSize}px · {s.font === "serif" ? "Classic" : "Modern"} · {s.theme === "system" ? "Automatic" : s.theme === "dark" ? "Dark" : "Light"}
              </span>
            </span>
            <Icon name="chevronRight" />
          </button>
          <OfflineRow translation={s.translation} />
          <button className="group-row" onClick={() => setSheet("saved")}>
            <Icon name="bookmark" />
            <span className="card-row-main">
              <span>Highlights, notes and saved verses</span>
              <span className="muted small">
                {counts.h} highlights · {counts.n} notes · {counts.b} saved
              </span>
            </span>
            <Icon name="chevronRight" />
          </button>
        </div>

        <div className="section-label">About</div>
        <div className="group">
          <button className="group-row" onClick={() => setSheet("about")}>
            <Icon name="info" />
            <span className="card-row-main">
              <span>About, privacy and licenses</span>
            </span>
            <Icon name="chevronRight" />
          </button>
          <button className="group-row" onClick={() => setSheet("support")}>
            <Icon name="heart" />
            <span className="card-row-main">
              <span>Support this project</span>
              <span className="muted small">Free forever. No ads, no paywalls.</span>
            </span>
            <Icon name="chevronRight" />
          </button>
        </div>
      </div>

      <AccountSheet
        open={sheet === "account"}
        onClose={() => setSheet("")}
        onSignedIn={() => setSheet(hasKey ? "" : "key")}
        onSync={syncNow}
      />
      <KeySheet open={sheet === "key"} onClose={() => setSheet("")} hasKey={hasKey} />
      <DisplaySheet open={sheet === "display"} onClose={() => setSheet("")} />
      <SavedSheet open={sheet === "saved"} onClose={() => setSheet("")} />
      <AboutSheet open={sheet === "about"} onClose={() => setSheet("")} />
      <SupportSheet open={sheet === "support"} onClose={() => setSheet("")} />
      <InstallSheet open={sheet === "install"} onClose={() => setSheet("")} />
    </div>
  );
}

function OfflineRow({ translation }: { translation: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(() =>
    isSavedOffline(translation) ? "done" : "idle",
  );
  useEffect(() => setState(isSavedOffline(translation) ? "done" : "idle"), [translation]);
  const run = async () => {
    setState("busy");
    try {
      await saveOffline(translation);
      setState("done");
    } catch {
      setState("error");
    }
  };
  return (
    <button className="group-row" onClick={run} disabled={state === "busy"}>
      <Icon name="download" />
      <span className="card-row-main">
        <span>Offline Bible ({translation})</span>
        <span className="muted small">
          {state === "done"
            ? "Downloaded. Reading and search work without a connection."
            : state === "busy"
              ? "Downloading…"
              : state === "error"
                ? "Couldn't download. Tap to try again."
                : "Download the whole Bible (about 1.5 MB)."}
        </span>
      </span>
      {state === "done" ? <Icon name="check" /> : <Icon name="chevronRight" />}
    </button>
  );
}

function KeySheet({ open, onClose, hasKey }: { open: boolean; onClose: () => void; hasKey: boolean }) {
  const s = useStore(settings);
  const [value, setValue] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string; ok?: boolean }>({});
  useEffect(() => {
    if (open) {
      setValue("");
      setState({});
    }
  }, [open]);
  const save = async () => {
    const key = value.trim();
    if (!key) return;
    setState({ busy: true });
    const r = await testKey(key, s.model);
    if (!r.ok) return setState({ error: r.message });
    await saveApiKey(key);
    setValue("");
    setState({ ok: true });
  };
  return (
    <Sheet open={open} onClose={onClose} title="Your AI key" tall>
      {hasKey && !state.ok && (
        <div className="callout ok">
          <Icon name="check" />
          <div>
            <strong>Your key is connected.</strong>
            <p className="muted small">Paste a new key below to replace it.</p>
          </div>
        </div>
      )}
      {state.ok && (
        <div className="callout ok">
          <Icon name="check" />
          <div>
            <strong>All set. Ask anything.</strong>
          </div>
        </div>
      )}
      <ol className="steps">
        <li>
          Open the <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a> and sign in or create an account.
        </li>
        <li>Create an API key just for this app. Setting a monthly spend limit on it is a good idea.</li>
        <li>Paste it here.</li>
      </ol>
      <div className="field">
        <input
          className="input mono"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Claude API key"
        />
      </div>
      {state.error && <p className="error">{state.error}</p>}
      <button className="btn btn-primary btn-block" onClick={save} disabled={!value.trim() || state.busy}>
        {state.busy ? "Checking…" : "Check and save"}
      </button>
      <div className="privacy-note">
        <Icon name="shield" size={18} />
        <p className="small">
          Your key is encrypted and kept on this device only. It goes straight to Anthropic when you ask a question and is never sent to us or anyone else. Each answer costs a fraction of a cent to a few cents on your Anthropic account.
        </p>
      </div>
      {hasKey && (
        <button
          className="btn btn-ghost danger btn-block"
          onClick={async () => {
            await removeApiKey();
            setState({});
          }}
        >
          Remove key from this device
        </button>
      )}
    </Sheet>
  );
}

function SavedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hl = useStore(highlights);
  const nt = useStore(notes);
  const bm = useStore(bookmarks);
  const [tab, setTab] = useState<"notes" | "highlights" | "saved">("notes");
  const toRef = (k: string) => {
    const [book, c, v] = k.split(".");
    return { book, chapter: +c, verse: +v };
  };
  const rows =
    tab === "notes"
      ? Object.entries(nt).sort((a, b) => b[1].updated - a[1].updated).map(([k, n]) => ({ k, sub: n.text }))
      : tab === "highlights"
        ? Object.entries(hl).map(([k, c]) => ({ k, sub: c, color: c }))
        : Object.entries(bm).sort((a, b) => b[1] - a[1]).map(([k]) => ({ k, sub: "" }));
  return (
    <Sheet open={open} onClose={onClose} title="Your verses" tall>
      <div className="segmented">
        <button className={tab === "notes" ? "on" : ""} onClick={() => setTab("notes")}>
          Notes
        </button>
        <button className={tab === "highlights" ? "on" : ""} onClick={() => setTab("highlights")}>
          Highlights
        </button>
        <button className={tab === "saved" ? "on" : ""} onClick={() => setTab("saved")}>
          Saved
        </button>
      </div>
      <div className="list">
        {rows.map((r) => {
          const ref = toRef(r.k);
          if (!bookById(ref.book)) return null;
          return (
            <button
              key={r.k}
              className="list-row"
              onClick={() => {
                onClose();
                goToRef(ref);
              }}
            >
              {"color" in r && <span className={`swatch hl-${r.color}`} />}
              <span className="list-main left">
                <strong>{formatRef(ref)}</strong>
                {tab === "notes" && <span className="muted small block clamp2">{r.sub}</span>}
              </span>
              <Icon name="chevronRight" />
            </button>
          );
        })}
        {!rows.length && <p className="muted">Nothing here yet. Tap any verse in the reader to highlight, save or add a note.</p>}
      </div>
    </Sheet>
  );
}

function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [list, setList] = useState<TranslationInfo[]>([]);
  useEffect(() => {
    if (open) listTranslations().then(setList, () => {});
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={`About ${APP_NAME}`} tall>
      <div className="prose">
        <p>
          {APP_NAME} is a free, open-source Bible app. It has no ads, no tracking and no paywalls, and it's kept going by donations.
        </p>
        <h3>Your privacy</h3>
        <p>
          Reading needs no account and sends nothing about you anywhere. If you sign in, your email, name, highlights, notes, saved verses, plans, sermon studies and settings are stored with your account so they follow you between devices, and you can delete it all from Me at any time. AI chats and your AI key never leave this device: a question goes straight from your device to Anthropic using your own key.
        </p>
        <h3>How the AI handles Scripture</h3>
        <p>
          The AI cites verses by reference, and the app shows the exact words from the Bible text below. Quotations are checked against the text, and answers on disputed questions show the main Christian views. The AI is a study aid, not a pastor or counselor.
        </p>
        <h3>Bible text</h3>
        <ul>
          {list.map((t) => (
            <li key={t.id}>
              <strong>{t.id}</strong> {t.name} ({t.year}). {t.licenseNote}
            </li>
          ))}
        </ul>
        <p className="small muted">
          Text compiled by the scrollmapper bible_databases project. Cross-references from OpenBible.info, licensed CC BY.
        </p>
        {SOURCE_URL && (
          <p>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer">
              Source code
            </a>
          </p>
        )}
      </div>
    </Sheet>
  );
}

function SupportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Support this project">
      <div className="prose">
        <p>
          {APP_NAME} is free for everyone, and every feature stays free. Gifts pay for hosting, Bible licenses and review of the AI by pastors and counselors.
        </p>
        {DONATE_URL ? (
          <a className="btn btn-primary btn-block" href={DONATE_URL} target="_blank" rel="noreferrer">
            <Icon name="heart" size={18} /> Give
          </a>
        ) : (
          <p className="muted">Giving opens soon.</p>
        )}
      </div>
    </Sheet>
  );
}

function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Add to Home Screen">
      <ol className="steps big">
        <li>
          Tap the <strong>Share</strong> button <Icon name="share" size={18} /> at the bottom of Safari.
        </li>
        <li>
          Scroll down and tap <strong>Add to Home Screen</strong>.
        </li>
        <li>
          Tap <strong>Add</strong>. {APP_NAME} now opens full screen from its own icon.
        </li>
      </ol>
    </Sheet>
  );
}

function AccountSheet({ open, onClose, onSignedIn, onSync }: { open: boolean; onClose: () => void; onSignedIn: () => void; onSync: () => void }) {
  const a = useStore(auth);
  const sync = useStore(syncStatus);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const [, tick] = useState(0);
  // Re-render once the 30-second wait for "Send a new code" is over.
  useEffect(() => {
    if (!sentAt) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, sentAt + 30000 - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [sentAt]);

  useEffect(() => {
    if (open) {
      setError("");
      setCode("");
      setConfirmDelete(false);
      if (a.status === "signedIn") setName(a.account.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("That email address doesn't look right.");
      await sendCode(email);
      setSentAt(Date.now());
      setStep("code");
    });
  const verify = () =>
    run(async () => {
      await verifyCode(email, code);
      setStep("email");
      onSignedIn();
    });

  if (a.status === "signedIn") {
    const acc = a.account;
    return (
      <Sheet open={open} onClose={onClose} title="Your account" tall>
        <div className="account-head">
          <span className="avatar lg">{(acc.name || acc.email).slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{acc.name || "Add your name"}</strong>
            <span className="muted small block">{acc.email}</span>
          </div>
        </div>
        <label className="field">
          <span className="row-label">Name</span>
          <div className="inline-field">
            <input className="input" value={name} maxLength={60} placeholder="What should we call you?" onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-secondary" disabled={busy || name.trim() === acc.name} onClick={() => run(() => updateName(name))}>
              Save
            </button>
          </div>
        </label>
        <div className="group">
          <button className="group-row" onClick={onSync}>
            <Icon name="history" />
            <span className="card-row-main">
              <span>Sync</span>
              <span className="muted small">
                {sync.state === "syncing"
                  ? "Syncing now…"
                  : sync.state === "error"
                    ? "The last sync didn't go through. Tap to try again."
                    : sync.at
                      ? `Up to date as of ${new Date(sync.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                      : "Highlights, notes, saved verses, plans, sermon studies and settings"}
              </span>
            </span>
          </button>
        </div>
        <div className="privacy-note">
          <Icon name="shield" size={18} />
          <p className="small">
            Your account holds your email, your name and the study items listed above. AI chats and your AI key stay on this device and are never synced.
          </p>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => run(signOut)}>
          Sign out
        </button>
        {!confirmDelete ? (
          <button className="btn btn-ghost danger btn-block" onClick={() => setConfirmDelete(true)}>
            Delete account
          </button>
        ) : (
          <div className="callout danger-callout">
            <Icon name="trash" />
            <div>
              <strong>Delete your account for good?</strong>
              <p className="muted small">This removes your account and everything synced to it. What's on this device stays until you clear it.</p>
              <div className="btn-row">
                <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run(deleteAccount)}>
                  Delete my account
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </button>
              </div>
            </div>
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title={step === "email" ? "Sign in" : "Check your email"} tall>
      {step === "email" ? (
        <>
          <p className="muted">
            Use your email to sign in or create a free account. We'll send a 6-digit code, so there's no password to remember.
          </p>
          <label className="field">
            <span className="row-label">Email</span>
            <input
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={busy || !email.trim()} onClick={send}>
            {busy ? "Sending…" : "Send my code"}
          </button>
          <ul className="perks">
            <li>
              <Icon name="sparkle" size={18} /> Unlocks AI study, the ministry team and sermon breakdowns
            </li>
            <li>
              <Icon name="history" size={18} /> Keeps highlights, notes and plans on every device
            </li>
            <li>
              <Icon name="heart" size={18} /> Free, with no ads and nothing to buy
            </li>
          </ul>
        </>
      ) : (
        <>
          <p className="muted">
            We sent a code to <strong>{email.trim()}</strong>. Enter it here, or tap the link in the email.
          </p>
          <label className="field">
            <span className="row-label">Code</span>
            <input
              className="input code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && code.length >= 6 && verify()}
              autoFocus
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={busy || code.length < 6} onClick={verify}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <div className="btn-row center">
            <button className="btn btn-ghost btn-sm" onClick={() => setStep("email")}>
              Use another email
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy || Date.now() - sentAt < 30000} onClick={send}>
              Send a new code
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
