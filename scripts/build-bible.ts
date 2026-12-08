// Builds the Bible text the app ships with, from open data, into static files:
//   public/bible/translations.json        list of translations and their licenses
//   public/bible/<T>/<Book>/<chapter>.json one small file per chapter (array of verse texts)
//   public/bible/<T>/all.json              whole translation, for offline use and search
//   public/xref/<Book>.json                top cross-references per verse (OpenBible.info, CC BY)
// Run with: npm run data   (Node 22.18+ runs this TypeScript file directly)
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { BOOKS } from "../src/lib/books.ts";

// scrollmapper/bible_databases (MIT code; per-translation licenses recorded in scripts/translations.json).
// Pinned to one commit so every build ships the same text; change it on purpose to take updates.
const SOURCE_COMMIT = "59b18c5af5845728c275d5b7178ad0d024172b1f";
const SOURCE = `https://raw.githubusercontent.com/scrollmapper/bible_databases/${SOURCE_COMMIT}/`;
const ALLOWED_LICENSES = new Set(["public-domain", "cc0", "cc-by", "cc-by-sa"]);
const root = new URL("..", import.meta.url).pathname;
const cacheDir = join(root, "data", "cache");
const outDir = join(root, "public");

type Translation = { id: string; name: string; year: number; language: string; license: string; licenseNote: string; source: string };

async function exists(p: string) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function fetchCached(path: string): Promise<string> {
  const file = join(cacheDir, path.replace(/\//g, "_"));
  if (await exists(file)) return readFile(file, "utf8");
  console.log(`  downloading ${path}`);
  const res = await fetch(SOURCE + path);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${path}`);
  const text = await res.text();
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, text);
  return text;
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

async function buildTranslation(t: Translation) {
  if (!ALLOWED_LICENSES.has(t.license)) {
    throw new Error(`Refusing to package ${t.id}: license "${t.license}" is not an open license.`);
  }
  console.log(`Building ${t.id}`);
  const data = JSON.parse(await fetchCached(t.source)) as {
    books: { name: string; chapters: { chapter: number; verses: { verse: number; text: string }[] }[] }[];
  };
  if (data.books.length !== BOOKS.length) throw new Error(`${t.id}: expected 66 books, got ${data.books.length}`);
  const all: string[][][] = [];
  let verses = 0;
  for (let bi = 0; bi < BOOKS.length; bi++) {
    const book = BOOKS[bi];
    const src = data.books[bi];
    if (src.chapters.length !== book.chapters)
      throw new Error(`${t.id} ${book.name}: expected ${book.chapters} chapters, got ${src.chapters.length}`);
    const chapters: string[][] = [];
    await mkdir(join(outDir, "bible", t.id, book.id), { recursive: true });
    for (const ch of src.chapters) {
      const max = Math.max(...ch.verses.map((v) => v.verse));
      const arr: string[] = Array.from({ length: max }, () => "");
      for (const v of ch.verses) arr[v.verse - 1] = clean(v.text);
      verses += arr.length;
      chapters.push(arr);
      await writeFile(join(outDir, "bible", t.id, book.id, `${ch.chapter}.json`), JSON.stringify(arr));
    }
    all.push(chapters);
  }
  await writeFile(join(outDir, "bible", t.id, "all.json"), JSON.stringify(all));
  console.log(`  ${verses} verses`);
  return { id: t.id, name: t.name, year: t.year, language: t.language, license: t.license, licenseNote: t.licenseNote, verses };
}

async function buildCrossRefs() {
  console.log("Building cross-references");
  const text = await fetchCached("sources/extras/cross_references.txt");
  const byBook = new Map<string, Map<string, { to: string; votes: number }[]>>();
  for (const line of text.split("\n").slice(1)) {
    const [from, to, votesText] = line.trim().split("\t");
    const votes = Number(votesText);
    if (!from || !to || !(votes >= 5)) continue;
    const [b, c, v] = from.split(".");
    if (!byBook.has(b)) byBook.set(b, new Map());
    const m = byBook.get(b)!;
    const key = `${c}:${v}`;
    if (!m.has(key)) m.set(key, []);
    m.get(key)!.push({ to, votes });
  }
  await mkdir(join(outDir, "xref"), { recursive: true });
  let n = 0;
  for (const book of BOOKS) {
    const m = byBook.get(book.id) ?? new Map();
    const out: Record<string, string[]> = {};
    for (const [key, list] of m) {
      out[key] = list.sort((a, b) => b.votes - a.votes).slice(0, 8).map((x) => x.to);
      n += out[key].length;
    }
    await writeFile(join(outDir, "xref", `${book.id}.json`), JSON.stringify(out));
  }
  console.log(`  ${n} cross-references`);
}

const translations: Translation[] = JSON.parse(await readFile(join(root, "scripts", "translations.json"), "utf8"));
const manifest = [];
for (const t of translations) manifest.push(await buildTranslation(t));
await writeFile(join(outDir, "bible", "translations.json"), JSON.stringify(manifest, null, 2));
await buildCrossRefs();
console.log("Done.");
