import { BOOKS, bookById, findBook, type Book } from "./books";

export type Ref = {
  book: string; // OSIS id
  chapter: number;
  verse?: number; // first verse, if any
  endChapter?: number;
  endVerse?: number;
};

const REF_RE =
  /^\s*((?:[123]|i{1,3}|first|second|third|1st|2nd|3rd)?\s*[a-z][a-z .]*?)\s*(\d+)(?:\s*[:.]\s*(\d+))?(?:\s*[-–—]\s*(\d+)(?:\s*[:.]\s*(\d+))?)?\s*$/i;

/** Parse a human reference: "John 3:16", "1 Cor 13:4-7", "Ps 23", "Rom 8:38-9:2". */
export function parseRef(text: string): Ref | undefined {
  const m = REF_RE.exec(text.replace(/\u00a0/g, " "));
  if (!m) return undefined;
  const book = findBook(m[1]);
  if (!book) return undefined;
  const chapter = parseInt(m[2], 10);
  if (chapter < 1 || chapter > book.chapters) return undefined;
  const ref: Ref = { book: book.id, chapter };
  if (m[3]) ref.verse = parseInt(m[3], 10);
  if (m[4]) {
    if (m[5]) {
      ref.endChapter = parseInt(m[4], 10);
      ref.endVerse = parseInt(m[5], 10);
    } else if (ref.verse) {
      ref.endVerse = parseInt(m[4], 10);
    } else {
      ref.endChapter = parseInt(m[4], 10);
    }
  }
  if (ref.endChapter !== undefined && (ref.endChapter < chapter || ref.endChapter > book.chapters)) return undefined;
  if (ref.endChapter === undefined && ref.endVerse !== undefined && ref.verse !== undefined && ref.endVerse < ref.verse)
    return undefined;
  return ref;
}

/** Parse an OSIS reference as used by the cross-reference data: "Gen.1.1" or "Prov.8.22-Prov.8.30". */
export function parseOsis(text: string): Ref | undefined {
  const [a, b] = text.split("-");
  const pa = a.split(".");
  if (pa.length < 2 || !bookById(pa[0])) return undefined;
  const ref: Ref = { book: pa[0], chapter: +pa[1] };
  if (pa[2]) ref.verse = +pa[2];
  if (b) {
    const pb = b.split(".");
    if (pb[0] === pa[0]) {
      if (+pb[1] !== ref.chapter) ref.endChapter = +pb[1];
      if (pb[2]) ref.endVerse = +pb[2];
    }
  }
  return ref;
}

export function formatRef(r: Ref, style: "long" | "short" = "long"): string {
  const book = bookById(r.book) as Book;
  const name = style === "short" ? book.short : book.name;
  let s = `${name} ${r.chapter}`;
  if (r.verse) s += `:${r.verse}`;
  if (r.endChapter && r.endChapter !== r.chapter) s += `–${r.endChapter}${r.endVerse ? `:${r.endVerse}` : ""}`;
  else if (r.endVerse && r.endVerse !== r.verse) s += `–${r.endVerse}`;
  return s;
}

/** Every book name and alias, longest first, for finding references inside running text. */
const NAMES = Array.from(
  new Set(BOOKS.flatMap((b) => [b.name, b.short, b.id, ...b.aliases.filter((a) => a.length > 2)])),
).sort((a, b) => b.length - a.length);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*");
const INLINE_RE = new RegExp(
  `\\b(${NAMES.map(escape).join("|")})\\.?\\s+(\\d{1,3})(?::(\\d{1,3})(?:\\s*[-–]\\s*(\\d{1,3})(?::(\\d{1,3}))?)?)`,
  "gi",
);

/** Find references with a verse ("Romans 8:28", "Jn 3:16-18") inside free text, such as a sermon transcript. */
export function findRefsInText(text: string): { ref: Ref; index: number; match: string }[] {
  const out: { ref: Ref; index: number; match: string }[] = [];
  for (const m of text.matchAll(INLINE_RE)) {
    const r = parseRef(m[0]);
    if (r && r.verse) out.push({ ref: r, index: m.index ?? 0, match: m[0] });
  }
  return out;
}
