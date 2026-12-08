// @vitest-environment happy-dom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getChapter, isSavedOffline, saveOffline } from "../src/lib/bible";

// Chapter files fail (as if offline and never read); the whole-Bible download works once saved.
let online = true;
beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^https?:\/\/[^/]+/, "").replace(/^\/+/, "");
    if (!online && !path.endsWith("all.json")) throw new TypeError("Failed to fetch");
    try {
      return new Response(await readFile(join("public", path), "utf8"), { status: 200 });
    } catch {
      return new Response("not found", { status: 404 });
    }
  }) as typeof fetch;
});

describe("offline Bible", () => {
  it("reads any chapter from the saved download when the chapter file can't be fetched", async () => {
    localStorage.clear();
    online = false;
    await expect(getChapter("KJV", "Gen", 50)).rejects.toThrow();
    expect(isSavedOffline("KJV")).toBe(false);
    await saveOffline("KJV");
    expect(isSavedOffline("KJV")).toBe(true);
    const v = await getChapter("KJV", "Ps", 23);
    expect(v[0]).toMatch(/Lord is my shepherd/i);
  });
});
