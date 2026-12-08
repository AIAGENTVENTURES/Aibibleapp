import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Markdown, ScriptureList } from "../components/Markdown";
import { Sheet } from "../components/Sheet";
import { ask, friendlyError, NoKeyError, SignInRequiredError, ROLES } from "../lib/ai";
import { checkQuotes, needsCrisisHelp, type QuoteCheck } from "../lib/checker";
import { nav, openAiSetup } from "../lib/nav";
import { chats, settings, uid, useStore, type Chat } from "../lib/store";
import { listTranslations } from "../lib/bible";
import { useAiReady } from "./Me";

export function Ask() {
  const { pendingAsk } = useStore(nav);
  const all = useStore(chats);
  const ai = useAiReady();
  const hasKey = ai.ready;
  const [chatId, setChatId] = useState<string | null>(() => sessionStorage.getItem("ab.chat"));
  const [roleId, setRoleId] = useState("teacher");
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState<{ text: string; status: string } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const handled = useRef<number>(0);

  const chat: Chat | undefined = chatId ? all[chatId] : undefined;
  const role = ROLES.find((r) => r.id === (chat?.role ?? roleId)) ?? ROLES[0];

  useEffect(() => {
    if (chatId) sessionStorage.setItem("ab.chat", chatId);
    else sessionStorage.removeItem("ab.chat");
  }, [chatId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [chat?.messages.length, streaming?.text]);

  const send = async (text: string, forRole = role.id, startNew = false) => {
    const q = text.trim();
    if (!q || streaming) return;
    let id = startNew ? null : chatId;
    const now = Date.now();
    if (!id || !chats.get()[id]) {
      id = uid();
      chats.set((c) => ({ ...c, [id!]: { id: id!, role: forRole, title: q.slice(0, 80), updated: now, messages: [] } }));
      setChatId(id);
    }
    const cid = id;
    chats.set((c) => ({
      ...c,
      [cid]: { ...c[cid], updated: now, messages: [...c[cid].messages, { role: "user", text: q, time: now }] },
    }));
    setDraft("");
    const history = chats.get()[cid].messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }));
    const ctrl = new AbortController();
    abort.current = ctrl;
    setStreaming({ text: "", status: "Thinking" });
    let partial = "";
    try {
      const answer = await ask({
        roleId: forRole,
        history,
        signal: ctrl.signal,
        onText: (t) => {
          partial = t;
          setStreaming((s) => ({ text: t, status: s?.status ?? "" }));
        },
        onStatus: (status) => setStreaming((s) => ({ text: s?.text ?? "", status })),
      });
      const msgTime = Date.now();
      chats.set((c) => ({
        ...c,
        [cid]: { ...c[cid], updated: msgTime, messages: [...c[cid].messages, { role: "assistant", text: answer || "_No answer came back. Try again._", time: msgTime }] },
      }));
    } catch (e) {
      if (ctrl.signal.aborted) {
        chats.set((c) => ({
          ...c,
          [cid]: { ...c[cid], messages: [...c[cid].messages, { role: "assistant", text: (partial || "") + "\n\n_Stopped._", time: Date.now() }] },
        }));
      } else {
        chats.set((c) => ({
          ...c,
          [cid]: { ...c[cid], messages: [...c[cid].messages, { role: "assistant", text: friendlyError(e), time: Date.now(), error: true }] },
        }));
        if (e instanceof NoKeyError || e instanceof SignInRequiredError) openAiSetup();
      }
    } finally {
      setStreaming(null);
      abort.current = null;
    }
  };

  // A request sent from elsewhere in the app, like "Explain" on a verse.
  useEffect(() => {
    if (!pendingAsk || pendingAsk.id === handled.current) return;
    // Wait until sign-in and the key have been read, or a ready reader gets a draft instead of an answer.
    if (!ai.known) return;
    handled.current = pendingAsk.id;
    nav.set({ pendingAsk: undefined });
    setRoleId(pendingAsk.roleId);
    if (!hasKey) {
      setChatId(null);
      setDraft(pendingAsk.text);
      return;
    }
    send(pendingAsk.text, pendingAsk.roleId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAsk, hasKey, ai.known]);

  const newChat = (r?: string) => {
    setChatId(null);
    if (r) setRoleId(r);
    setDraft("");
  };

  const lastUser = chat?.messages.filter((m) => m.role === "user").at(-1)?.text ?? "";
  const showCrisis = needsCrisisHelp(lastUser) || needsCrisisHelp(draft);

  return (
    <div className="screen ask">
      <header className="topbar">
        <div className="topbar-title">
          <span className="screen-title">Ask</span>
          {chat && <span className="role-badge">{role.name}</span>}
        </div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={() => setHistoryOpen(true)} aria-label="Past conversations">
            <Icon name="history" />
          </button>
          {chat && (
            <button className="icon-btn" onClick={() => newChat()} aria-label="New conversation">
              <Icon name="plus" />
            </button>
          )}
        </div>
      </header>

      <div className="chat-scroll">
        {!chat && (
          <div className="ask-home">
            <div className="role-scroller" role="tablist" aria-label="Ministry team">
              {ROLES.map((r) => (
                <button key={r.id} role="tab" aria-selected={r.id === roleId} className={"role-chip" + (r.id === roleId ? " on" : "")} onClick={() => setRoleId(r.id)}>
                  {r.name}
                </button>
              ))}
            </div>
            <div className="role-card">
              <div className="role-mark">
                <Icon name="sparkle" size={26} />
              </div>
              <h2>{role.name}</h2>
              <p className="muted">{role.tagline}</p>
              <div className="starters">
                {role.starter.map((st) => (
                  <button key={st} className="starter" onClick={() => (hasKey ? send(st, role.id, true) : setDraft(st))}>
                    {st}
                  </button>
                ))}
              </div>
            </div>
            {!hasKey && (
              <div className="callout">
                <Icon name={ai.signedIn ? "key" : "me"} />
                <div>
                  <strong>{ai.signedIn ? "Add your own AI key to ask questions." : "Sign in to ask questions."}</strong>
                  <p className="muted small">
                    {ai.signedIn
                      ? "Your key stays on this device, and you pay Anthropic directly for what you use."
                      : ai.accounts
                        ? "A free account unlocks AI study and keeps your notes on every device. Reading, search and plans stay open to everyone."
                        : "AI study opens once accounts are switched on. Reading, search, notes and plans work now."}
                  </p>
                  {(ai.signedIn || ai.accounts) && (
                    <button className="btn btn-primary btn-sm" onClick={openAiSetup}>
                      {ai.signedIn ? "Set up AI" : "Sign in"}
                    </button>
                  )}
                </div>
              </div>
            )}
            <p className="fine center">Answers cite verses by reference; the verse text always comes from the Bible in the app, not from the AI.</p>
          </div>
        )}

        {chat?.messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="msg msg-user">
              {m.text}
            </div>
          ) : (
            <div key={i} className={"msg msg-ai" + (m.error ? " msg-error" : "")}>
              <Markdown text={m.text} />
              {!m.error && <QuoteWarnings text={m.text} />}
              {!m.error && <ScriptureList text={m.text} />}
              {m.error && /key|sign in/i.test(m.text) && (
                <button className="btn btn-secondary btn-sm" onClick={openAiSetup}>
                  {ai.signedIn ? "Open AI settings" : "Sign in"}
                </button>
              )}
            </div>
          ),
        )}

        {showCrisis && <CrisisCard />}

        {streaming && (
          <div className="msg msg-ai">
            {streaming.text ? <Markdown text={streaming.text} /> : null}
            <div className="typing">
              <span className="dots">
                <i />
                <i />
                <i />
              </span>
              {streaming.status}…
            </div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) {
              e.preventDefault();
              send(draft);
            }
          }}
          rows={1}
          placeholder={chat ? "Ask a follow-up" : `Ask the ${role.name.toLowerCase()} anything`}
          aria-label="Your question"
        />
        {streaming ? (
          <button type="button" className="send-btn stop" onClick={() => abort.current?.abort()} aria-label="Stop">
            <Icon name="stop" size={18} />
          </button>
        ) : (
          <button type="submit" className="send-btn" disabled={!draft.trim()} aria-label="Send">
            <Icon name="send" size={20} />
          </button>
        )}
      </form>

      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title="Conversations" tall>
        <button className="btn btn-secondary btn-block" onClick={() => { newChat(); setHistoryOpen(false); }}>
          <Icon name="plus" size={18} /> New conversation
        </button>
        <div className="list">
          {Object.values(all)
            .sort((a, b) => b.updated - a.updated)
            .map((c) => (
              <div key={c.id} className="list-row">
                <button className="list-main left" onClick={() => { setChatId(c.id); setHistoryOpen(false); }}>
                  <span className="clamp1">{c.title}</span>
                  <span className="muted small block">
                    {ROLES.find((r) => r.id === c.role)?.name} · {new Date(c.updated).toLocaleDateString()}
                  </span>
                </button>
                <button
                  className="icon-btn"
                  aria-label="Delete conversation"
                  onClick={() => {
                    chats.set((x) => {
                      const n = { ...x };
                      delete n[c.id];
                      return n;
                    });
                    if (chatId === c.id) setChatId(null);
                  }}
                >
                  <Icon name="trash" size={18} />
                </button>
              </div>
            ))}
          {!Object.keys(all).length && <p className="muted">No conversations yet.</p>}
        </div>
        <p className="muted small">Conversations are kept on this device only.</p>
      </Sheet>
    </div>
  );
}

/** Checks the answer's quotations against the Bible text, each time the answer is shown. */
function QuoteWarnings({ text }: { text: string }) {
  const [checks, setChecks] = useState<QuoteCheck[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const translations = (await listTranslations().catch(() => [])).map((t) => t.id);
      const result = await checkQuotes(text, translations.length ? translations : [settings.get().translation]).catch(() => []);
      if (live) setChecks(result);
    })();
    return () => {
      live = false;
    };
  }, [text]);
  const bad = checks.filter((c) => !c.ok);
  if (!bad.length) return null;
  return (
    <div className="warn">
      <Icon name="shield" size={18} />
      <span>
        {bad.length === 1 ? "One quotation" : `${bad.length} quotations`} in this answer didn't match the Bible text. Trust the verse cards below, which come from the Bible itself.
      </span>
    </div>
  );
}

export function CrisisCard() {
  return (
    <div className="crisis" role="alert">
      <strong>If you're in danger or thinking about ending your life, please reach out now.</strong>
      <p>
        In the U.S., call or text <a href="tel:988">988</a> (Suicide & Crisis Lifeline), any time. If you're in immediate danger, call <a href="tel:911">911</a> or your local emergency number.
      </p>
      <p className="small">Please also tell someone you trust today: a friend, family member or pastor. You don't have to carry this alone.</p>
    </div>
  );
}
