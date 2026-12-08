import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { getChapter, getCrossRefs, listTranslations, prefetchAround, searchBible, type SearchHit, type TranslationInfo } from "../lib/bible";
import { BOOKS, bookById, chapterAt, chapterOrdinal, TOTAL_CHAPTERS } from "../lib/books";
import { askAbout, showPassage } from "../lib/nav";
import { formatRef, parseOsis, parseRef, type Ref } from "../lib/ref";
import {
  bookmarks,
  highlights,
  notes,
  position,
  settings,
  useStore,
  verseKey,
  type HighlightColor,
} from "../lib/store";

const COLORS: HighlightColor[] = ["yellow", "green", "blue", "pink", "purple"];

export function Read() {
  const pos = useStore(position);
  const s = useStore(settings);
  const hl = useStore(highlights);
  const nt = useStore(notes);
  const bm = useStore(bookmarks);
  const book = bookById(pos.book) ?? BOOKS[42];
  // The loaded text remembers which chapter it is, so a new chapter never shows the old one's verses.
  const chapterKey = `${s.translation}/${book.id}/${pos.chapter}`;
  const [loaded, setLoaded] = useState<{ key: string; verses: string[] } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const verses = loaded?.key === chapterKey ? loaded.verses : null;
  const error = failed?.key === chapterKey ? failed.message : "";
  const [selected, setSelected] = useState<number[]>([]);
  const [sheet, setSheet] = useState<"" | "books" | "translation" | "display" | "search" | "note" | "xref" | "compare">("");
  const [speaking, setSpeaking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const [slide, setSlide] = useState<"" | "left" | "right">("");

  // Load the chapter: from memory or the device cache if we have it, otherwise one small file.
  useEffect(() => {
    let live = true;
    const key = `${s.translation}/${book.id}/${pos.chapter}`;
    setSelected([]);
    getChapter(s.translation, book.id, pos.chapter).then(
      (v) => {
        if (!live) return;
        setLoaded({ key, verses: v });
        prefetchAround(s.translation, book.id, pos.chapter);
      },
      () =>
        live &&
        setFailed({ key, message: "This chapter couldn't load. Check your connection, or download the Bible for offline use in Me." }),
    );
    return () => {
      live = false;
    };
  }, [s.translation, book.id, pos.chapter]);

  // Scroll to the verse we were sent to, or to the top on a new chapter.
  useEffect(() => {
    if (!verses || !scroller.current) return;
    if (pos.verse) {
      const el = scroller.current.querySelector(`[data-v="${pos.verse}"]`);
      if (el) {
        el.scrollIntoView({ block: "center" });
        el.classList.add("flash");
        setTimeout(() => el.classList.remove("flash"), 1600);
      }
    } else scroller.current.scrollTo({ top: 0 });
  }, [verses, pos.verse, pos.chapter, pos.book]);

  const go = useCallback(
    (delta: number) => {
      const at = chapterAt(chapterOrdinal(book.id, pos.chapter) + delta);
      if (!at) return;
      window.speechSynthesis?.cancel();
      setSpeaking(false);
      setSlide(delta > 0 ? "left" : "right");
      setTimeout(() => setSlide(""), 260);
      position.set({ book: at.book.id, chapter: at.chapter });
    },
    [book.id, pos.chapter],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet || (e.target as HTMLElement).closest("input,textarea")) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, sheet]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const toggle = (v: number) => setSelected((sel) => (sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v].sort((a, b) => a - b)));

  const selRef: Ref | undefined = selected.length
    ? { book: book.id, chapter: pos.chapter, verse: selected[0], endVerse: selected[selected.length - 1] }
    : undefined;
  const selText = verses && selected.length ? selected.map((v) => verses[v - 1]).join(" ") : "";

  const setHighlight = (c: HighlightColor | null) => {
    highlights.set((h) => {
      const next = { ...h };
      for (const v of selected) {
        const k = verseKey(book.id, pos.chapter, v);
        if (c) next[k] = c;
        else delete next[k];
      }
      return next;
    });
    setSelected([]);
  };

  const share = async () => {
    if (!selRef) return;
    const body = `“${selText}” ${formatRef(selRef)} (${s.translation})`;
    try {
      if (navigator.share) await navigator.share({ text: body });
      else await navigator.clipboard.writeText(body);
    } catch {
      /* cancelled */
    }
    setSelected([]);
  };

  const copy = async () => {
    if (!selRef) return;
    try {
      await navigator.clipboard.writeText(`“${selText}” ${formatRef(selRef)} (${s.translation})`);
    } catch {
      /* not allowed */
    }
    setSelected([]);
  };

  const toggleBookmark = () => {
    if (!selRef) return;
    const k = verseKey(book.id, pos.chapter, selected[0]);
    bookmarks.set((b) => {
      const next = { ...b };
      if (next[k]) delete next[k];
      else next[k] = Date.now();
      return next;
    });
    setSelected([]);
  };

  const speak = () => {
    const synth = window.speechSynthesis;
    if (!synth || !verses) return;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const from = selected[0] ?? 1;
    const u = new SpeechSynthesisUtterance(`${book.name}, chapter ${pos.chapter}. ` + verses.slice(from - 1).join(" "));
    u.rate = s.speechRate;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    synth.speak(u);
    setSpeaking(true);
  };

  const ordinal = chapterOrdinal(book.id, pos.chapter);
  const bookmarked = selected.length > 0 && !!bm[verseKey(book.id, pos.chapter, selected[0])];

  return (
    <div className="screen read">
      <header className="topbar">
        <button className="title-btn" onClick={() => setSheet("books")} aria-label="Choose book and chapter">
          <span>
            {book.name} {pos.chapter}
          </span>
          <Icon name="chevronDown" size={18} />
        </button>
        <div className="topbar-actions">
          <button className="pill" onClick={() => setSheet("translation")} aria-label="Choose translation">
            {s.translation}
          </button>
          <button className="icon-btn" onClick={() => setSheet("search")} aria-label="Search">
            <Icon name="search" />
          </button>
          <button className="icon-btn" onClick={() => setSheet("display")} aria-label="Text settings">
            <Icon name="type" />
          </button>
        </div>
      </header>
      <div className="progress-line" style={{ width: `${((ordinal + 1) / TOTAL_CHAPTERS) * 100}%` }} />

      <div
        className={"reader-scroll" + (slide ? ` slide-${slide}` : "")}
        ref={scroller}
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() })}
        onTouchEnd={(e) => {
          const t0 = touch.current;
          touch.current = null;
          if (!t0) return;
          const dx = e.changedTouches[0].clientX - t0.x;
          const dy = e.changedTouches[0].clientY - t0.y;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - t0.t < 600) go(dx < 0 ? 1 : -1);
        }}
      >
        <article
          className={"reading chapter" + (s.font === "sans" ? " sans" : "")}
          style={{ fontSize: s.fontSize }}
          lang="en"
        >
          <div className="chapter-head">
            <div className="chapter-book">{book.name}</div>
            <div className="chapter-num">{pos.chapter}</div>
          </div>
          {error && <p className="muted center">{error}</p>}
          {!verses && !error && <div className="skeleton" />}
          {verses && (
            <p className="verses">
              {verses.map((text, i) => {
                const v = i + 1;
                const k = verseKey(book.id, pos.chapter, v);
                const cls = ["verse", hl[k] ? `hl-${hl[k]}` : "", selected.includes(v) ? "sel" : ""].join(" ");
                return (
                  <Fragment key={v}>
                    <span
                      className={cls}
                      data-v={v}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected.includes(v)}
                      aria-label={`Verse ${v}`}
                      onClick={() => toggle(v)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggle(v);
                        }
                      }}
                    >
                      {s.verseNumbers && <sup className="vnum">{v}</sup>}
                      {text || <span className="muted small">(Not in the earliest manuscripts.)</span>}
                      {nt[k] && <span className="note-dot" aria-label="Has a note" />}
                      {bm[k] && <span className="bm-dot" aria-label="Bookmarked" />}
                    </span>{" "}
                  </Fragment>
                );
              })}
            </p>
          )}
          {verses && (
            <div className="chapter-foot">
              <button className="btn btn-ghost" onClick={() => go(-1)} disabled={ordinal === 0}>
                <Icon name="chevronLeft" size={18} /> Previous
              </button>
              <button className="btn btn-ghost" onClick={() => go(1)} disabled={ordinal === TOTAL_CHAPTERS - 1}>
                Next <Icon name="chevronRight" size={18} />
              </button>
            </div>
          )}
        </article>
      </div>

      {!selected.length && (
        <div className="float-controls">
          <button className="fab-sm" onClick={() => go(-1)} aria-label="Previous chapter" disabled={ordinal === 0}>
            <Icon name="chevronLeft" />
          </button>
          {"speechSynthesis" in window && (
            <button className={"fab-sm" + (speaking ? " on" : "")} onClick={speak} aria-label={speaking ? "Stop reading aloud" : "Read aloud"}>
              <Icon name={speaking ? "stop" : "speaker"} />
            </button>
          )}
          <button className="fab-sm" onClick={() => go(1)} aria-label="Next chapter" disabled={ordinal === TOTAL_CHAPTERS - 1}>
            <Icon name="chevronRight" />
          </button>
        </div>
      )}

      {selRef && (
        <div className="verse-actions" role="toolbar" aria-label="Verse actions">
          <div className="va-top">
            <span className="va-ref">{formatRef(selRef)}</span>
            <div className="swatches">
              {COLORS.map((c) => (
                <button key={c} className={`swatch hl-${c}`} onClick={() => setHighlight(c)} aria-label={`Highlight ${c}`} />
              ))}
              <button className="swatch swatch-clear" onClick={() => setHighlight(null)} aria-label="Remove highlight">
                <Icon name="close" size={14} />
              </button>
            </div>
            <button className="icon-btn" onClick={() => setSelected([])} aria-label="Clear selection">
              <Icon name="close" />
            </button>
          </div>
          <div className="va-row">
            <Action icon="sparkle" label="Explain" onClick={() => askAbout("teacher", `Explain ${formatRef(selRef)}: its setting, meaning and how it applies today.`)} primary />
            <Action icon="link" label="Related" onClick={() => setSheet("xref")} />
            <Action icon="layers" label="Compare" onClick={() => setSheet("compare")} />
            <Action icon="note" label="Note" onClick={() => setSheet("note")} />
            <Action icon="bookmark" label={bookmarked ? "Saved" : "Save"} onClick={toggleBookmark} />
            <Action icon="copy" label="Copy" onClick={copy} />
            <Action icon="share" label="Share" onClick={share} />
          </div>
        </div>
      )}

      <BookPicker open={sheet === "books"} onClose={() => setSheet("")} current={book.id} />
      <TranslationPicker open={sheet === "translation"} onClose={() => setSheet("")} />
      <DisplaySheet open={sheet === "display"} onClose={() => setSheet("")} />
      <SearchSheet open={sheet === "search"} onClose={() => setSheet("")} />
      {selRef && sheet === "note" && <NoteSheet r={selRef} onClose={() => { setSheet(""); setSelected([]); }} />}
      {selRef && sheet === "xref" && <XrefSheet r={selRef} onClose={() => setSheet("")} />}
      {selRef && sheet === "compare" && <CompareSheet r={selRef} onClose={() => setSheet("")} />}
    </div>
  );
}

function Action({ icon, label, onClick, primary }: { icon: string; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <button className={"va-btn" + (primary ? " primary" : "")} onClick={onClick}>
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </button>
  );
}

function BookPicker({ open, onClose, current }: { open: boolean; onClose: () => void; current: string }) {
  const [t, setT] = useState<"OT" | "NT">(() => bookById(current)?.testament ?? "NT");
  const [book, setBook] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setBook(null);
      setT(bookById(current)?.testament ?? "NT");
    }
  }, [open, current]);
  const b = book ? bookById(book) : undefined;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={
        b ? (
          <button className="back-title" onClick={() => setBook(null)}>
            <Icon name="back" size={20} /> {b.name}
          </button>
        ) : (
          "Books"
        )
      }
    >
      {!b && (
        <>
          <div className="segmented">
            <button className={t === "OT" ? "on" : ""} onClick={() => setT("OT")}>
              Old Testament
            </button>
            <button className={t === "NT" ? "on" : ""} onClick={() => setT("NT")}>
              New Testament
            </button>
          </div>
          <div className="book-grid">
            {BOOKS.filter((x) => x.testament === t).map((x) => (
              <button key={x.id} className={"book-cell" + (x.id === current ? " on" : "")} onClick={() => (x.chapters === 1 ? (position.set({ book: x.id, chapter: 1 }), onClose()) : setBook(x.id))}>
                {x.name}
              </button>
            ))}
          </div>
        </>
      )}
      {b && (
        <div className="chapter-grid">
          {Array.from({ length: b.chapters }, (_, i) => (
            <button
              key={i}
              className="chapter-cell"
              onClick={() => {
                position.set({ book: b.id, chapter: i + 1 });
                onClose();
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function useTranslations() {
  const [list, setList] = useState<TranslationInfo[]>([]);
  useEffect(() => {
    listTranslations().then(setList, () => {});
  }, []);
  return list;
}

function TranslationPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore(settings);
  const list = useTranslations();
  return (
    <Sheet open={open} onClose={onClose} title="Translation">
      <div className="list">
        {list.map((t) => (
          <button
            key={t.id}
            className={"list-row" + (t.id === s.translation ? " on" : "")}
            onClick={() => {
              settings.set((p) => ({ ...p, translation: t.id, compare: p.compare === t.id ? p.translation : p.compare }));
              onClose();
            }}
          >
            <span className="list-main">
              <strong>{t.id}</strong> {t.name}
              <span className="muted small block">
                {t.year} · {t.license === "public-domain" ? "Public domain" : t.license}
              </span>
            </span>
            {t.id === s.translation && <Icon name="check" />}
          </button>
        ))}
      </div>
      <p className="muted small">
        Modern versions like the NIV, ESV and NLT need publisher licenses and are planned for later.
      </p>
    </Sheet>
  );
}

export function DisplaySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore(settings);
  const set = (patch: Partial<typeof s>) => settings.set((p) => ({ ...p, ...patch }));
  return (
    <Sheet open={open} onClose={onClose} title="Text and display">
      <div className="field">
        <label className="field-label">Text size</label>
        <div className="size-row">
          <button className="icon-btn" onClick={() => set({ fontSize: Math.max(14, s.fontSize - 1) })} aria-label="Smaller text">
            <span style={{ fontSize: 14 }}>A</span>
          </button>
          <input type="range" min={14} max={30} value={s.fontSize} onChange={(e) => set({ fontSize: +e.target.value })} aria-label="Text size" />
          <button className="icon-btn" onClick={() => set({ fontSize: Math.min(30, s.fontSize + 1) })} aria-label="Larger text">
            <span style={{ fontSize: 22 }}>A</span>
          </button>
        </div>
      </div>
      <div className="field">
        <label className="field-label">Font</label>
        <div className="segmented">
          <button className={s.font === "serif" ? "on" : ""} onClick={() => set({ font: "serif" })}>
            <span className="reading">Classic</span>
          </button>
          <button className={s.font === "sans" ? "on" : ""} onClick={() => set({ font: "sans" })}>
            Modern
          </button>
        </div>
      </div>
      <div className="field">
        <label className="field-label">Appearance</label>
        <div className="segmented">
          {(["system", "light", "dark"] as const).map((t) => (
            <button key={t} className={s.theme === t ? "on" : ""} onClick={() => set({ theme: t })}>
              {t === "system" ? "Automatic" : t === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </div>
      <label className="toggle-row">
        <span>Verse numbers</span>
        <input type="checkbox" checked={s.verseNumbers} onChange={(e) => set({ verseNumbers: e.target.checked })} />
      </label>
    </Sheet>
  );
}

function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore(settings);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ hits: SearchHit[]; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testament, setTestament] = useState<"" | "OT" | "NT">("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 150);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    if (query.length < 2) {
      setRes(null);
      setBusy(false);
      return;
    }
    let live = true;
    setBusy(true);
    const id = setTimeout(() => {
      searchBible(s.translation, query, { limit: 100, testament: testament || undefined }).then(
        (r) => {
          if (!live) return; // a newer search is on its way
          setRes(r);
          setBusy(false);
        },
        () => live && setBusy(false),
      );
    }, 220);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [q, open, s.translation, testament]);
  const jump = parseRef(q);
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const mark = (text: string) => {
    if (!words.length) return text;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
    return text.split(re).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
  };
  return (
    <Sheet open={open} onClose={onClose} tall title="Search">
      <div className="search-box">
        <Icon name="search" size={20} />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Words or a reference, like John 3:16"
          enterKeyHint="search"
          aria-label="Search the Bible"
        />
        {q && (
          <button className="icon-btn" onClick={() => setQ("")} aria-label="Clear">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      <div className="chips">
        {(["", "OT", "NT"] as const).map((t) => (
          <button key={t} className={"chip" + (testament === t ? " on" : "")} onClick={() => setTestament(t)}>
            {t === "" ? "Whole Bible" : t === "OT" ? "Old Testament" : "New Testament"}
          </button>
        ))}
      </div>
      {jump && (
        <button
          className="list-row jump"
          onClick={() => {
            position.set({ book: jump.book, chapter: jump.chapter, verse: jump.verse });
            onClose();
          }}
        >
          <Icon name="book" /> <span className="list-main">Go to {formatRef(jump)}</span> <Icon name="chevronRight" />
        </button>
      )}
      {busy && !res && <p className="muted">Searching…</p>}
      {res && (
        <>
          <p className="muted small">
            {res.total === 0 ? "No verses contain all of those words." : `${res.total.toLocaleString()} verse${res.total === 1 ? "" : "s"}${res.total > res.hits.length ? `, showing the first ${res.hits.length}` : ""}`}
          </p>
          <div className="results">
            {res.hits.map((h) => (
              <button
                key={`${h.book}.${h.chapter}.${h.verse}`}
                className="result"
                onClick={() => {
                  position.set({ book: h.book, chapter: h.chapter, verse: h.verse });
                  onClose();
                }}
              >
                <span className="result-ref">{formatRef({ book: h.book, chapter: h.chapter, verse: h.verse }, "short")}</span>
                <span className="result-text reading">{mark(h.text)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {!q && (
        <div className="empty-hint">
          <p className="muted">Try “peace”, “love one another”, or “Romans 8:28”.</p>
          <p className="muted small">Search works offline once the Bible has downloaded.</p>
        </div>
      )}
    </Sheet>
  );
}

function NoteSheet({ r, onClose }: { r: Ref; onClose: () => void }) {
  const k = verseKey(r.book, r.chapter, r.verse!);
  const existing = notes.get()[k]?.text ?? "";
  const [text, setText] = useState(existing);
  const save = () => {
    notes.set((n) => {
      const next = { ...n };
      if (text.trim()) next[k] = { text: text.trim(), updated: Date.now() };
      else delete next[k];
      return next;
    });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`Note on ${formatRef({ ...r, endVerse: undefined })}`}>
      <textarea className="textarea" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="What stood out to you?" autoFocus />
      <p className="muted small">Notes are private: kept on this device, and in your account when you're signed in.</p>
      <div className="row-end">
        {existing && (
          <button className="btn btn-ghost danger" onClick={() => { setText(""); notes.set((n) => { const x = { ...n }; delete x[k]; return x; }); onClose(); }}>
            Delete
          </button>
        )}
        <button className="btn btn-primary" onClick={save}>
          Save note
        </button>
      </div>
    </Sheet>
  );
}

function XrefSheet({ r, onClose }: { r: Ref; onClose: () => void }) {
  const [list, setList] = useState<Ref[] | null>(null);
  useEffect(() => {
    getCrossRefs(r.book, r.chapter, r.verse!).then(
      (l) => setList(l.map((o) => parseOsis(o)).filter((x): x is Ref => !!x)),
      () => setList([]),
    );
  }, [r]);
  const one = { ...r, endVerse: undefined };
  return (
    <Sheet open onClose={onClose} tall title={`Related to ${formatRef(one)}`}>
      {!list && <p className="muted">Loading…</p>}
      {list && !list.length && <p className="muted">No cross-references for this verse.</p>}
      <div className="xref-list">
        {list?.map((x) => (
          <XrefRow key={formatRef(x)} r={x} />
        ))}
      </div>
      <p className="muted small">Cross-references from OpenBible.info (CC BY), ranked by votes.</p>
    </Sheet>
  );
}

function XrefRow({ r }: { r: Ref }) {
  const s = useStore(settings);
  const [text, setText] = useState("");
  useEffect(() => {
    let live = true;
    getChapter(s.translation, r.book, r.chapter).then(
      (v) => {
        if (!live) return;
        const from = r.verse ?? 1;
        const to = r.endChapter ? v.length : (r.endVerse ?? from);
        setText(v.slice(from - 1, Math.min(to, from + 2)).join(" ") + (to > from + 2 ? " …" : ""));
      },
      () => live && setText("Couldn't load this verse."),
    );
    return () => {
      live = false;
    };
  }, [r, s.translation]);
  return (
    <button className="result" onClick={() => showPassage(r)}>
      <span className="result-ref">{formatRef(r, "short")}</span>
      <span className="result-text reading">{text}</span>
    </button>
  );
}

function CompareSheet({ r, onClose }: { r: Ref; onClose: () => void }) {
  const list = useTranslations();
  const [rows, setRows] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    setRows({});
    for (const t of list) {
      getChapter(t.id, r.book, r.chapter).then(
        (v) => live && setRows((p) => ({ ...p, [t.id]: v.slice((r.verse ?? 1) - 1, r.endVerse ?? r.verse).join(" ") })),
        () => live && setRows((p) => ({ ...p, [t.id]: "Couldn't load this translation." })),
      );
    }
    return () => {
      live = false;
    };
  }, [list, r]);
  const ordered = useMemo(() => [...list].sort((a, b) => (a.id === settings.get().translation ? -1 : b.id === settings.get().translation ? 1 : 0)), [list]);
  return (
    <Sheet open onClose={onClose} tall title={`Compare ${formatRef(r)}`}>
      <div className="compare">
        {ordered.map((t) => (
          <div key={t.id} className="compare-row">
            <div className="compare-t">
              <strong>{t.id}</strong> <span className="muted small">{t.name}</span>
            </div>
            <div className="reading compare-text">{rows[t.id] ?? "…"}</div>
          </div>
        ))}
      </div>
      <button className="btn btn-secondary btn-block" onClick={() => { onClose(); askAbout("scholar", `Why do translations of ${formatRef(r)} differ? Compare the wording and explain the choices behind it.`); }}>
        <Icon name="sparkle" size={18} /> Why do they differ?
      </button>
    </Sheet>
  );
}
