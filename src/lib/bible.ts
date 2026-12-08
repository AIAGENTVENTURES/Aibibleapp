import { BOOKS, bookById, chapterAt, chapterOrdinal } from "./books";
import { formatRef, type Ref } from "./ref";

export type TranslationInfo = {
  id: string;
  name: string;
  year: number;
  language: string;
  license: string;
  licenseNote: string;
  verses: number;
};

const BASE = import.meta.env.BASE_URL;
/** Preview builds ship one file per translation instead of 1,189 chapter files. */
const BUNDLE_ONLY = import.meta.env.VITE_BUNDLE_ONLY === "1";
const chapterCache = new Map<string, Promise<string[]>>();
const bundleCache = new Map<string, Promise<string[][][]>>();
const xrefCache = new Map<string, Promise<Record<string, string[]>>>();
let translationsPromise: Promise<TranslationInfo[]> | undefined;

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`Couldn't load ${path} (${res.status})`);
  return res.json() as Promise<T>;
}

export function listTranslations(): Promise<TranslationInfo[]> {
  translationsPromise ??= getJSON<TranslationInfo[]>("bible/translations.json").catch((e) => {
    translationsPromise = undefined;
    throw e;
  });
  return translationsPromise;
}

/** Whether the reader downloaded this translation for offline reading (Me > Offline Bible). */
export function isSavedOffline(translation: string): boolean {
  try {
    return Boolean(localStorage.getItem(`ab.offline.${translation}`));
  } catch {
    return false;
  }
}

/** Download a whole translation so every chapter reads offline. */
export async function saveOffline(translation: string) {
  await getBundle(translation);
  try {
    localStorage.setItem(`ab.offline.${translation}`, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function fromBundle(translation: string, book: string, chapter: number): Promise<string[]> {
  const bi = BOOKS.findIndex((b) => b.id === book);
  return getBundle(translation).then((all) => {
    const verses = all[bi]?.[chapter - 1];
    if (!verses) throw new Error(`No ${book} ${chapter} in ${translation}.`);
    return verses;
  });
}

/**
 * One chapter as an array of verse texts (index 0 is verse 1). Uses the whole-Bible bundle if it is
 * already loaded, and falls back to the saved bundle when the chapter can't be fetched (offline).
 */
export function getChapter(translation: string, book: string, chapter: number): Promise<string[]> {
  const key = `${translation}/${book}/${chapter}`;
  let p = chapterCache.get(key);
  if (!p) {
    p =
      BUNDLE_ONLY || bundleCache.has(translation)
        ? fromBundle(translation, book, chapter)
        : getJSON<string[]>(`bible/${translation}/${book}/${chapter}.json`).catch((e) => {
            if (isSavedOffline(translation)) return fromBundle(translation, book, chapter);
            throw e;
          });
    p.catch(() => chapterCache.delete(key));
    chapterCache.set(key, p);
  }
  return p;
}

/** Warm the next and previous chapters so turning a page never waits on the network. */
export function prefetchAround(translation: string, book: string, chapter: number) {
  const n = chapterOrdinal(book, chapter);
  for (const o of [n + 1, n - 1]) {
    const at = chapterAt(o);
    if (at) getChapter(translation, at.book.id, at.chapter).catch(() => {});
  }
}

/** The whole translation (about 1 to 1.5 MB compressed), for search and offline reading. */
export function getBundle(translation: string): Promise<string[][][]> {
  let p = bundleCache.get(translation);
  if (!p) {
    p = getJSON<string[][][]>(`bible/${translation}/all.json`);
    p.catch(() => bundleCache.delete(translation));
    bundleCache.set(translation, p);
  }
  return p;
}

export function isBundleLoaded(translation: string) {
  return bundleCache.has(translation);
}

export type Passage = { ref: Ref; label: string; verses: { n: number; text: string }[] };

/** The verses a reference covers, from our own text (never from the AI). */
export async function getPassage(translation: string, ref: Ref): Promise<Passage | undefined> {
  const book = bookById(ref.book);
  if (!book) return undefined;
  const endChapter = ref.endChapter ?? ref.chapter;
  const out: { n: number; text: string }[] = [];
  for (let c = ref.chapter; c <= Math.min(endChapter, book.chapters); c++) {
    const verses = await getChapter(translation, ref.book, c);
    const from = c === ref.chapter ? (ref.verse ?? 1) : 1;
    const to = c === endChapter ? (ref.endVerse ?? (ref.endChapter ? verses.length : (ref.verse ?? verses.length))) : verses.length;
    for (let v = from; v <= Math.min(to, verses.length); v++) out.push({ n: v, text: verses[v - 1] });
    if (out.length > 200) break;
  }
  if (!out.length) return undefined;
  return { ref, label: formatRef(ref), verses: out };
}

export async function getCrossRefs(book: string, chapter: number, verse: number): Promise<string[]> {
  let p = xrefCache.get(book);
  if (!p) {
    p = getJSON<Record<string, string[]>>(`xref/${book}.json`);
    p.catch(() => xrefCache.delete(book));
    xrefCache.set(book, p);
  }
  return (await p)[`${chapter}:${verse}`] ?? [];
}

export type SearchHit = { book: string; chapter: number; verse: number; text: string };

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Keyword search over a whole translation: every word must appear; an exact phrase ranks first. */
export async function searchBible(
  translation: string,
  query: string,
  opts: { limit?: number; testament?: "OT" | "NT" } = {},
): Promise<{ hits: SearchHit[]; total: number }> {
  const q = normalize(query);
  if (!q) return { hits: [], total: 0 };
  const words = q.split(" ").filter(Boolean);
  const all = await getBundle(translation);
  const phrase: SearchHit[] = [];
  const rest: SearchHit[] = [];
  for (let bi = 0; bi < BOOKS.length; bi++) {
    const book = BOOKS[bi];
    if (opts.testament && book.testament !== opts.testament) continue;
    const chapters = all[bi];
    for (let ci = 0; ci < chapters.length; ci++) {
      const verses = chapters[ci];
      for (let vi = 0; vi < verses.length; vi++) {
        const text = verses[vi];
        const n = " " + normalize(text) + " ";
        if (!words.every((w) => n.includes(" " + w) || (w.length > 3 && n.includes(w)))) continue;
        const hit = { book: book.id, chapter: ci + 1, verse: vi + 1, text };
        (n.includes(" " + q + " ") ? phrase : rest).push(hit);
      }
    }
  }
  const hits = [...phrase, ...rest];
  return { hits: hits.slice(0, opts.limit ?? 200), total: hits.length };
}
