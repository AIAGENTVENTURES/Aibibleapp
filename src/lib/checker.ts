import { getPassage } from "./bible";
import { parseRef, type Ref } from "./ref";

const CRISIS = [
  /\b(kill|hurt|harm|cut)\s+(myself|me)\b/i,
  /\bsuicid/i,
  /\bend (it all|my life)\b/i,
  /\b(want|wanna|going) to die\b/i,
  /\bno reason to live\b/i,
  /\bself[- ]?harm/i,
  /\b(he|she|they|someone) (hits|beats|abuses|is abusing) me\b/i,
  /\bbeing abused\b/i,
  /\bnot safe at home\b/i,
];

/** True when a message suggests the reader may be in danger, so the app shows crisis help right away. */
export function needsCrisisHelp(text: string): boolean {
  return CRISIS.some((re) => re.test(text));
}

export type Segment = { type: "text"; text: string } | { type: "ref"; raw: string; ref?: Ref };

/** Split an answer into text and [[reference]] citations. */
export function splitRefs(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[\[([^\]]{2,60})\]\]/g)) {
    if (m.index! > last) out.push({ type: "text", text: text.slice(last, m.index) });
    out.push({ type: "ref", raw: m[1], ref: parseRef(m[1]) });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’“”"'’]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export type QuoteCheck = { quote: string; ref: string; ok: boolean };

/**
 * The verse checker: any quotation directly followed by a [[reference]] must match our own text
 * of that passage in at least one bundled translation. Mismatches are flagged in the answer.
 */
export async function checkQuotes(text: string, translations: string[]): Promise<QuoteCheck[]> {
  const out: QuoteCheck[] = [];
  const re = /[“"]([^“”"]{12,400})[”"][\s,.;:—-]*\(?\[\[([^\]]+)\]\]/g;
  for (const m of text.matchAll(re)) {
    const ref = parseRef(m[2]);
    if (!ref) {
      out.push({ quote: m[1], ref: m[2], ok: false });
      continue;
    }
    const q = norm(m[1].replace(/\.\.\.|…/g, " "));
    let ok = false;
    for (const t of translations) {
      const p = await getPassage(t, ref).catch(() => undefined);
      if (!p) continue;
      const body = norm(p.verses.map((v) => v.text).join(" "));
      // Allow ellipses: every fragment must appear, in order.
      const parts = m[1].split(/\.\.\.|…/).map(norm).filter((x) => x.length > 0);
      let at = 0;
      ok = parts.every((part) => {
        const i = body.indexOf(part, at);
        if (i < 0) return false;
        at = i + part.length;
        return true;
      });
      if (!ok && body.includes(q)) ok = true;
      if (ok) break;
    }
    out.push({ quote: m[1], ref: m[2], ok });
  }
  return out;
}
