import { describe, expect, it } from "vitest";
import { findRefsInText, formatRef, parseOsis, parseRef } from "../src/lib/ref";
import { needsCrisisHelp, splitRefs } from "../src/lib/checker";
import { captionsToText } from "../src/lib/captions";
import { BOOKS, TOTAL_CHAPTERS, chapterAt, chapterOrdinal, findBook } from "../src/lib/books";
import { PLANS, planRefs } from "../src/lib/plans";

describe("books", () => {
  it("has 66 books and 1,189 chapters", () => {
    expect(BOOKS).toHaveLength(66);
    expect(TOTAL_CHAPTERS).toBe(1189);
  });
  it("finds books by common names", () => {
    expect(findBook("1 John")?.id).toBe("1John");
    expect(findBook("Psalm")?.id).toBe("Ps");
    expect(findBook("song of songs")?.id).toBe("Song");
    expect(findBook("Rev")?.id).toBe("Rev");
  });
  it("round-trips chapter ordinals", () => {
    const n = chapterOrdinal("John", 3);
    const at = chapterAt(n);
    expect([at.book.id, at.chapter]).toEqual(["John", 3]);
  });
});

describe("references", () => {
  it("parses everyday references", () => {
    expect(parseRef("John 3:16")).toMatchObject({ book: "John", chapter: 3, verse: 16 });
    expect(parseRef("Rom 8:28-30")).toMatchObject({ book: "Rom", chapter: 8, verse: 28, endVerse: 30 });
    expect(parseRef("Psalm 23")).toMatchObject({ book: "Ps", chapter: 23 });
    expect(parseRef("1 Cor 13:4–7")).toMatchObject({ book: "1Cor", chapter: 13, verse: 4, endVerse: 7 });
  });
  it("rejects chapters that don't exist", () => {
    expect(parseRef("John 40:1")).toBeUndefined();
  });
  it("parses OSIS ids from the cross-reference data", () => {
    expect(parseOsis("Gen.1.1")).toMatchObject({ book: "Gen", chapter: 1, verse: 1 });
  });
  it("formats references", () => {
    expect(formatRef({ book: "John", chapter: 3, verse: 16 })).toBe("John 3:16");
  });
  it("finds references in sermon text", () => {
    const found = findRefsInText("Turn with me to Romans 8:28 and then to Psalm 23:1.");
    expect(found.map((f) => formatRef(f.ref))).toEqual(["Romans 8:28", "Psalm 23:1"].map((r) => formatRef(parseRef(r)!)));
  });
});

describe("answer checking", () => {
  it("splits [[citations]] out of answers", () => {
    const seg = splitRefs("Love is patient [[1 Cor 13:4]] and kind.");
    expect(seg.map((s) => s.type)).toEqual(["text", "ref", "text"]);
  });
  it("spots messages that need crisis help", () => {
    expect(needsCrisisHelp("I want to end my life")).toBe(true);
    expect(needsCrisisHelp("What does Romans 12 say about living sacrifices?")).toBe(false);
  });
});

describe("sermon captions", () => {
  it("keeps only the spoken words", () => {
    const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nTurn to John 3.\n\n2\n00:00:03.000 --> 00:00:05.000\n<v Pastor>God so loved the world.";
    expect(captionsToText(vtt)).toBe("Turn to John 3. God so loved the world.");
  });
});

describe("reading plans", () => {
  it("only uses references the app can open", () => {
    for (const p of PLANS) for (const d of p.days) expect(planRefs(d)).toHaveLength(d.refs.length);
  });
});
