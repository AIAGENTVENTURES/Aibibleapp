// The 66 books of the Protestant canon, in order. `id` follows OSIS book codes.
export type Book = {
  id: string;
  name: string;
  short: string;
  chapters: number;
  testament: "OT" | "NT";
  aliases: string[];
};

const raw: [string, string, string, number, string[]][] = [
  ["Gen", "Genesis", "Gen", 50, ["ge", "gn"]],
  ["Exod", "Exodus", "Exod", 40, ["ex", "exo"]],
  ["Lev", "Leviticus", "Lev", 27, ["le", "lv"]],
  ["Num", "Numbers", "Num", 36, ["nu", "nm", "nb"]],
  ["Deut", "Deuteronomy", "Deut", 34, ["dt", "deu"]],
  ["Josh", "Joshua", "Josh", 24, ["jos", "jsh"]],
  ["Judg", "Judges", "Judg", 21, ["jdg", "jg", "jdgs"]],
  ["Ruth", "Ruth", "Ruth", 4, ["rth", "ru"]],
  ["1Sam", "1 Samuel", "1 Sam", 31, ["1sa", "1s", "i samuel", "1st samuel", "first samuel"]],
  ["2Sam", "2 Samuel", "2 Sam", 24, ["2sa", "2s", "ii samuel", "2nd samuel", "second samuel"]],
  ["1Kgs", "1 Kings", "1 Kgs", 22, ["1ki", "1k", "i kings", "1st kings", "first kings"]],
  ["2Kgs", "2 Kings", "2 Kgs", 25, ["2ki", "2k", "ii kings", "2nd kings", "second kings"]],
  ["1Chr", "1 Chronicles", "1 Chr", 29, ["1ch", "i chronicles", "1st chronicles", "first chronicles"]],
  ["2Chr", "2 Chronicles", "2 Chr", 36, ["2ch", "ii chronicles", "2nd chronicles", "second chronicles"]],
  ["Ezra", "Ezra", "Ezra", 10, ["ezr"]],
  ["Neh", "Nehemiah", "Neh", 13, ["ne"]],
  ["Esth", "Esther", "Esth", 10, ["es", "est"]],
  ["Job", "Job", "Job", 42, ["jb"]],
  ["Ps", "Psalms", "Ps", 150, ["psalm", "psa", "pss", "psm", "pslm"]],
  ["Prov", "Proverbs", "Prov", 31, ["pr", "prv", "pro"]],
  ["Eccl", "Ecclesiastes", "Eccl", 12, ["ec", "ecc", "qoh"]],
  ["Song", "Song of Solomon", "Song", 8, ["so", "sos", "song of songs", "canticles", "sng"]],
  ["Isa", "Isaiah", "Isa", 66, ["is"]],
  ["Jer", "Jeremiah", "Jer", 52, ["je", "jr"]],
  ["Lam", "Lamentations", "Lam", 5, ["la"]],
  ["Ezek", "Ezekiel", "Ezek", 48, ["eze", "ezk"]],
  ["Dan", "Daniel", "Dan", 12, ["da", "dn"]],
  ["Hos", "Hosea", "Hos", 14, ["ho"]],
  ["Joel", "Joel", "Joel", 3, ["jl"]],
  ["Amos", "Amos", "Amos", 9, ["am"]],
  ["Obad", "Obadiah", "Obad", 1, ["ob"]],
  ["Jonah", "Jonah", "Jonah", 4, ["jnh", "jon"]],
  ["Mic", "Micah", "Mic", 7, ["mc"]],
  ["Nah", "Nahum", "Nah", 3, ["na"]],
  ["Hab", "Habakkuk", "Hab", 3, ["hb"]],
  ["Zeph", "Zephaniah", "Zeph", 3, ["zep", "zp"]],
  ["Hag", "Haggai", "Hag", 2, ["hg"]],
  ["Zech", "Zechariah", "Zech", 14, ["zec", "zc"]],
  ["Mal", "Malachi", "Mal", 4, ["ml"]],
  ["Matt", "Matthew", "Matt", 28, ["mt", "mat"]],
  ["Mark", "Mark", "Mark", 16, ["mk", "mrk", "mar"]],
  ["Luke", "Luke", "Luke", 24, ["lk", "luk"]],
  ["John", "John", "John", 21, ["jn", "jhn", "joh"]],
  ["Acts", "Acts", "Acts", 28, ["ac", "act"]],
  ["Rom", "Romans", "Rom", 16, ["ro", "rm"]],
  ["1Cor", "1 Corinthians", "1 Cor", 16, ["1co", "i corinthians", "1st corinthians", "first corinthians"]],
  ["2Cor", "2 Corinthians", "2 Cor", 13, ["2co", "ii corinthians", "2nd corinthians", "second corinthians"]],
  ["Gal", "Galatians", "Gal", 6, ["ga"]],
  ["Eph", "Ephesians", "Eph", 6, ["ep"]],
  ["Phil", "Philippians", "Phil", 4, ["php", "pp"]],
  ["Col", "Colossians", "Col", 4, ["co"]],
  ["1Thess", "1 Thessalonians", "1 Thess", 5, ["1th", "1thes", "i thessalonians", "1st thessalonians", "first thessalonians"]],
  ["2Thess", "2 Thessalonians", "2 Thess", 3, ["2th", "2thes", "ii thessalonians", "2nd thessalonians", "second thessalonians"]],
  ["1Tim", "1 Timothy", "1 Tim", 6, ["1ti", "i timothy", "1st timothy", "first timothy"]],
  ["2Tim", "2 Timothy", "2 Tim", 4, ["2ti", "ii timothy", "2nd timothy", "second timothy"]],
  ["Titus", "Titus", "Titus", 3, ["tit", "ti"]],
  ["Phlm", "Philemon", "Phlm", 1, ["philem", "phm", "pm"]],
  ["Heb", "Hebrews", "Heb", 13, ["he"]],
  ["Jas", "James", "Jas", 5, ["jm", "jam"]],
  ["1Pet", "1 Peter", "1 Pet", 5, ["1pe", "1pt", "1p", "i peter", "1st peter", "first peter"]],
  ["2Pet", "2 Peter", "2 Pet", 3, ["2pe", "2pt", "2p", "ii peter", "2nd peter", "second peter"]],
  ["1John", "1 John", "1 John", 5, ["1jn", "1jo", "1j", "i john", "1st john", "first john"]],
  ["2John", "2 John", "2 John", 1, ["2jn", "2jo", "ii john", "2nd john", "second john"]],
  ["3John", "3 John", "3 John", 1, ["3jn", "3jo", "iii john", "3rd john", "third john"]],
  ["Jude", "Jude", "Jude", 1, ["jud", "jd"]],
  ["Rev", "Revelation", "Rev", 22, ["re", "rv", "revelations", "the revelation", "apocalypse"]],
];

export const BOOKS: Book[] = raw.map(([id, name, short, chapters, aliases], i) => ({
  id,
  name,
  short,
  chapters,
  testament: i < 39 ? "OT" : "NT",
  aliases,
}));

export const BOOK_INDEX = new Map(BOOKS.map((b, i) => [b.id, i]));

export function bookById(id: string): Book | undefined {
  const i = BOOK_INDEX.get(id);
  return i === undefined ? undefined : BOOKS[i];
}

const norm = (s: string) => s.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();

const lookup = new Map<string, string>();
for (const b of BOOKS) {
  for (const key of [b.id, b.name, b.short, ...b.aliases]) {
    lookup.set(norm(key), b.id);
    lookup.set(norm(key).replace(/ /g, ""), b.id);
  }
}

/** Find a book from free text such as "1 Cor", "First John", "Psalm" or "Gen". */
export function findBook(text: string): Book | undefined {
  const n = norm(text);
  const id = lookup.get(n) ?? lookup.get(n.replace(/ /g, ""));
  if (id) return bookById(id);
  // Fall back to a unique prefix of a full name ("Phili" -> Philippians is ambiguous, "Revel" is not).
  const hits = BOOKS.filter((b) => norm(b.name).replace(/ /g, "").startsWith(n.replace(/ /g, "")));
  return n.length >= 3 && hits.length === 1 ? hits[0] : undefined;
}

/** Position of a chapter in the whole Bible (0..1188), for next/previous chapter. */
export function chapterOrdinal(bookId: string, chapter: number): number {
  let n = 0;
  for (const b of BOOKS) {
    if (b.id === bookId) return n + chapter - 1;
    n += b.chapters;
  }
  return -1;
}

export function chapterAt(ordinal: number): { book: Book; chapter: number } | undefined {
  if (ordinal < 0) return undefined;
  let n = ordinal;
  for (const b of BOOKS) {
    if (n < b.chapters) return { book: b, chapter: n + 1 };
    n -= b.chapters;
  }
  return undefined;
}

export const TOTAL_CHAPTERS = BOOKS.reduce((s, b) => s + b.chapters, 0);
