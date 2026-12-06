import { parseRef, type Ref } from "./ref";

export type Plan = { id: string; title: string; blurb: string; days: { title: string; refs: string[] }[] };

const day = (title: string, ...refs: string[]) => ({ title, refs });

export const PLANS: Plan[] = [
  {
    id: "start-here",
    title: "Start here",
    blurb: "A first week for anyone new to the Bible: who Jesus is, and why it matters.",
    days: [
      day("In the beginning was the Word", "John 1"),
      day("A conversation at night", "John 3"),
      day("The Sermon on the Mount", "Matthew 5"),
      day("Worry, prayer and treasure", "Matthew 6"),
      day("Lost and found", "Luke 15"),
      day("The cross", "Luke 23"),
      day("He is risen", "Luke 24"),
    ],
  },
  {
    id: "john-21",
    title: "The Gospel of John",
    blurb: "One chapter a day for three weeks.",
    days: Array.from({ length: 21 }, (_, i) => day(`John ${i + 1}`, `John ${i + 1}`)),
  },
  {
    id: "psalms-hard-days",
    title: "Psalms for hard days",
    blurb: "Fourteen psalms for grief, fear and waiting.",
    days: [13, 23, 27, 34, 42, 46, 51, 62, 73, 77, 91, 121, 130, 139].map((n) => day(`Psalm ${n}`, `Psalm ${n}`)),
  },
  {
    id: "proverbs-month",
    title: "Proverbs in a month",
    blurb: "Everyday wisdom, one chapter a day.",
    days: Array.from({ length: 31 }, (_, i) => day(`Proverbs ${i + 1}`, `Proverbs ${i + 1}`)),
  },
  {
    id: "romans",
    title: "Romans",
    blurb: "Paul's fullest letter on grace, in 16 days.",
    days: Array.from({ length: 16 }, (_, i) => day(`Romans ${i + 1}`, `Romans ${i + 1}`)),
  },
];

export function planRefs(d: { refs: string[] }): Ref[] {
  return d.refs.map((r) => parseRef(r)).filter((r): r is Ref => !!r);
}
