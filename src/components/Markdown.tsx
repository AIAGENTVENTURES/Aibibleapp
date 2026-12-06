import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { getPassage, type Passage } from "../lib/bible";
import { splitRefs } from "../lib/checker";
import { showPassage } from "../lib/nav";
import { formatRef, type Ref } from "../lib/ref";
import { settings, useStore } from "../lib/store";

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  splitRefs(text).forEach((seg, i) => {
    if (seg.type === "ref") {
      out.push(
        seg.ref ? (
          <button key={`${key}r${i}`} className="ref-chip" onClick={() => showPassage(seg.ref)}>
            {formatRef(seg.ref, "short")}
          </button>
        ) : (
          <span key={`${key}r${i}`} className="ref-chip ref-bad" title="Couldn't find this reference">
            {seg.raw}
          </span>
        ),
      );
      return;
    }
    // **bold** and *italic* / _italic_
    const parts = seg.text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g);
    parts.forEach((p, j) => {
      if (/^\*\*.+\*\*$/.test(p)) out.push(<strong key={`${key}b${i}.${j}`}>{p.slice(2, -2)}</strong>);
      else if (/^(\*|_).+(\*|_)$/.test(p) && p.length > 2) out.push(<em key={`${key}i${i}.${j}`}>{p.slice(1, -1)}</em>);
      else if (p) out.push(<Fragment key={`${key}t${i}.${j}`}>{p}</Fragment>);
    });
  });
  return out;
}

type Block =
  | { type: "h"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "quote"; text: string };

function blocks(md: string): Block[] {
  const out: Block[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      flush();
    } else if ((m = line.match(/^#{1,4}\s+(.*)/))) {
      flush();
      out.push({ type: "h", text: m[1] });
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
      flush();
      const last = out[out.length - 1];
      if (last?.type === "ul") last.items.push(m[1]);
      else out.push({ type: "ul", items: [m[1]] });
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) {
      flush();
      const last = out[out.length - 1];
      if (last?.type === "ol") last.items.push(m[1]);
      else out.push({ type: "ol", items: [m[1]] });
    } else if ((m = line.match(/^>\s?(.*)/))) {
      flush();
      out.push({ type: "quote", text: m[1] });
    } else {
      para.push(line.trim());
    }
  }
  flush();
  return out;
}

export function Markdown({ text }: { text: string }) {
  const bs = useMemo(() => blocks(text), [text]);
  return (
    <div className="md">
      {bs.map((b, i) => {
        const k = String(i);
        if (b.type === "h") return <h3 key={k}>{inline(b.text, k)}</h3>;
        if (b.type === "ul") return <ul key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}.${j}`)}</li>)}</ul>;
        if (b.type === "ol") return <ol key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}.${j}`)}</li>)}</ol>;
        if (b.type === "quote") return <blockquote key={k}>{inline(b.text, k)}</blockquote>;
        return <p key={k}>{inline(b.text, k)}</p>;
      })}
    </div>
  );
}

/** The Scripture an answer cites, with the exact text from our own Bible data. */
export function ScriptureList({ text, limit = 8 }: { text: string; limit?: number }) {
  const refs = useMemo(() => {
    const seen = new Map<string, Ref>();
    for (const s of splitRefs(text)) if (s.type === "ref" && s.ref) seen.set(formatRef(s.ref), s.ref);
    return [...seen.values()];
  }, [text]);
  const [all, setAll] = useState(false);
  if (!refs.length) return null;
  const shown = all ? refs : refs.slice(0, limit);
  return (
    <div className="scripture-list">
      <div className="eyebrow">Scripture in this answer</div>
      {shown.map((r) => (
        <VerseCard key={formatRef(r)} r={r} />
      ))}
      {refs.length > shown.length && (
        <button className="link-btn" onClick={() => setAll(true)}>
          Show {refs.length - shown.length} more
        </button>
      )}
    </div>
  );
}

export function VerseCard({ r, maxVerses = 3 }: { r: Ref; maxVerses?: number }) {
  const { translation } = useStore(settings);
  const [p, setP] = useState<Passage | null>(null);
  useEffect(() => {
    let live = true;
    getPassage(translation, r).then((x) => live && setP(x ?? null), () => live && setP(null));
    return () => {
      live = false;
    };
  }, [translation, r]);
  return (
    <button className="verse-card" onClick={() => showPassage(r)}>
      <span className="verse-card-ref">
        {formatRef(r)} <span className="muted">{translation}</span>
      </span>
      <span className="verse-card-text">
        {p
          ? p.verses.slice(0, maxVerses).map((v) => (
              <Fragment key={v.n}>
                {p.verses.length > 1 && <sup>{v.n}</sup>}
                {v.text}{" "}
              </Fragment>
            ))
          : "…"}
        {p && p.verses.length > maxVerses && <span className="muted"> Read all {p.verses.length} verses</span>}
      </span>
    </button>
  );
}
