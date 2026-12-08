import { useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Markdown, ScriptureList } from "../components/Markdown";
import { ask, friendlyError, NoKeyError, SignInRequiredError, SERMON_PROMPT } from "../lib/ai";
import { openAiSetup, showPassage } from "../lib/nav";
import { findRefsInText, formatRef } from "../lib/ref";
import { sermons, uid, useStore, type Sermon } from "../lib/store";
import { useAiReady } from "./Me";
import { captionsToText } from "../lib/captions";

export function Sermons() {
  const all = useStore(sermons);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = Object.values(all).sort((a, b) => b.created - a.created);
  const open = openId ? all[openId] : undefined;

  if (open) return <SermonView s={open} onBack={() => setOpenId(null)} />;
  if (creating)
    return (
      <NewSermon
        onCancel={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          setOpenId(id);
        }}
      />
    );

  return (
    <div className="screen">
      <header className="topbar">
        <span className="screen-title">Sermons</span>
      </header>
      <div className="page">
        <div className="hero-card">
          <div className="hero-icon">
            <Icon name="sermon" size={28} />
          </div>
          <h2>Turn any sermon into a study</h2>
          <p className="muted">
            Paste a transcript or your notes, or add a caption file. You'll get an outline, every verse cited, discussion questions and a follow-up reading plan.
          </p>
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} /> New sermon study
          </button>
        </div>
        {list.length > 0 && <div className="section-label">Your studies</div>}
        <div className="cards">
          {list.map((s) => (
            <button key={s.id} className="card-row" onClick={() => setOpenId(s.id)}>
              <span className="card-row-main">
                <strong className="clamp1">{s.title}</strong>
                <span className="muted small">
                  {[s.preacher, s.date].filter(Boolean).join(" · ") || new Date(s.created).toLocaleDateString()}
                  {!s.study && " · not analyzed yet"}
                </span>
              </span>
              <Icon name="chevronRight" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function NewSermon({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [preacher, setPreacher] = useState("");
  const [date, setDate] = useState("");
  const [source, setSource] = useState("");
  const [fileNote, setFileNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const refs = useMemo(() => {
    const seen = new Map<string, ReturnType<typeof findRefsInText>[number]["ref"]>();
    for (const f of findRefsInText(source)) seen.set(formatRef(f.ref), f.ref);
    return [...seen.values()];
  }, [source]);
  const words = source.trim() ? source.trim().split(/\s+/).length : 0;

  const onFile = async (f: File) => {
    if (/^(audio|video)\//.test(f.type)) {
      setFileNote("Audio and video transcription is coming. For now, paste the transcript or use the video's caption file (.vtt or .srt).");
      return;
    }
    const raw = await f.text();
    const text = /\.(vtt|srt)$/i.test(f.name) || raw.includes("-->") ? captionsToText(raw) : raw;
    setSource((s) => (s ? s + "\n\n" : "") + text);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
    setFileNote(`Added ${f.name}.`);
  };

  const save = () => {
    const id = uid();
    sermons.set((all) => ({
      ...all,
      [id]: { id, title: title.trim() || "Untitled sermon", preacher: preacher.trim() || undefined, date: date || undefined, source: source.trim(), created: Date.now() },
    }));
    onCreated(id);
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="back-title" onClick={onCancel}>
          <Icon name="back" size={20} /> New study
        </button>
      </header>
      <div className="page form">
        <label className="field">
          <span className="field-label">Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The Prodigal's Father" />
        </label>
        <div className="two">
          <label className="field">
            <span className="field-label">Speaker</span>
            <input className="input" value={preacher} onChange={(e) => setPreacher(e.target.value)} placeholder="Optional" />
          </label>
          <label className="field">
            <span className="field-label">Date</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Transcript or notes</span>
          <textarea className="textarea" rows={10} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Paste the sermon here, or your notes from it." />
        </label>
        <div className="row-between">
          <button className="btn btn-ghost" onClick={() => file.current?.click()}>
            <Icon name="upload" size={18} /> Add a text or caption file
          </button>
          <span className="muted small">{words ? `${words.toLocaleString()} words` : ""}</span>
        </div>
        <input ref={file} type="file" hidden accept=".txt,.md,.vtt,.srt,text/plain,audio/*,video/*" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        {fileNote && <p className="muted small">{fileNote}</p>}
        {refs.length > 0 && (
          <div>
            <div className="section-label">Verses found so far</div>
            <div className="chips wrap">
              {refs.slice(0, 30).map((r) => (
                <button key={formatRef(r)} className="ref-chip" onClick={() => showPassage(r)}>
                  {formatRef(r, "short")}
                </button>
              ))}
            </div>
          </div>
        )}
        <button className="btn btn-primary btn-block" disabled={words < 30} onClick={save}>
          Save and build the study
        </button>
        {words > 0 && words < 30 && <p className="muted small center">Add a little more text first.</p>}
      </div>
    </div>
  );
}

/** About two hours of speech; longer transcripts are cut here so one study stays a sensible size. */
const MAX_SOURCE = 120000;

function SermonView({ s, onBack }: { s: Sermon; onBack: () => void }) {
  const ai = useAiReady();
  const hasKey = ai.ready;
  const [busy, setBusy] = useState<{ text: string; status: string } | null>(null);
  const [error, setError] = useState("");
  const [showSource, setShowSource] = useState(false);

  const build = async () => {
    setError("");
    setBusy({ text: "", status: "Reading the sermon" });
    try {
      const header = `Sermon: ${s.title}${s.preacher ? ` by ${s.preacher}` : ""}${s.date ? ` (${s.date})` : ""}`;
      const study = await ask({
        roleId: "group",
        history: [{ role: "user", text: `${SERMON_PROMPT}\n\n${header}\n\n<sermon>\n${s.source.slice(0, MAX_SOURCE)}\n</sermon>` }],
        extraSystem: "You are acting as the Sermon analyst for this request.",
        onText: (t) => setBusy((b) => ({ text: t, status: b?.status ?? "" })),
        onStatus: (status) => setBusy((b) => ({ text: b?.text ?? "", status })),
        maxTokens: 24000,
      });
      // Skip saving if the study was deleted while it was being built.
      sermons.set((all) => (all[s.id] ? { ...all, [s.id]: { ...all[s.id], study } } : all));
    } catch (e) {
      setError(friendlyError(e));
      if (e instanceof NoKeyError || e instanceof SignInRequiredError) openAiSetup();
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${s.title}\n\n${(s.study ?? "").replace(/\[\[([^\]]+)\]\]/g, "$1")}`);
    } catch {
      /* not allowed */
    }
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="back-title" onClick={onBack}>
          <Icon name="back" size={20} /> Sermons
        </button>
        <div className="topbar-actions">
          {s.study && (
            <button className="icon-btn" onClick={copy} aria-label="Copy study">
              <Icon name="copy" />
            </button>
          )}
          <button
            className="icon-btn"
            aria-label="Delete study"
            onClick={() => {
              if (!window.confirm(`Delete "${s.title}" and its study? This can't be undone.`)) return;
              sermons.set((all) => {
                const n = { ...all };
                delete n[s.id];
                return n;
              });
              onBack();
            }}
          >
            <Icon name="trash" />
          </button>
        </div>
      </header>
      <div className="page">
        <h1 className="doc-title">{s.title}</h1>
        <p className="muted">{[s.preacher, s.date].filter(Boolean).join(" · ")}</p>
        {!s.study && !busy && (
          <div className="callout">
            <Icon name="sparkle" />
            <div>
              <strong>Ready to build the study.</strong>
              <p className="muted small">
                {ai.signedIn ? "This uses your AI key; a full sermon usually costs a few cents." : "Building a study uses AI, so it needs you signed in with your own AI key."}
              </p>
              {s.source.length > MAX_SOURCE && (
                <p className="muted small">This transcript is very long, so the study covers about the first {Math.round(MAX_SOURCE / 6 / 1000)},000 words.</p>
              )}
              {hasKey ? (
                <button className="btn btn-primary btn-sm" onClick={build}>
                  Build study
                </button>
              ) : (
                <button className="btn btn-primary btn-sm" onClick={openAiSetup} disabled={!ai.accounts}>
                  {ai.signedIn ? "Set up AI first" : ai.accounts ? "Sign in first" : "AI opens soon"}
                </button>
              )}
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {busy && (
          <>
            {busy.text && <Markdown text={busy.text} />}
            <div className="typing">
              <span className="dots">
                <i />
                <i />
                <i />
              </span>
              {busy.status}…
            </div>
          </>
        )}
        {s.study && !busy && (
          <>
            <Markdown text={s.study} />
            <ScriptureList text={s.study} limit={4} />
            <button className="btn btn-ghost btn-block" onClick={build}>
              Rebuild study
            </button>
          </>
        )}
        <button className="link-btn" onClick={() => setShowSource((x) => !x)}>
          {showSource ? "Hide" : "Show"} the transcript
        </button>
        {showSource && <div className="source-text">{s.source}</div>}
      </div>
    </div>
  );
}
