import { isSignedIn } from "./auth";
import { createElement, useEffect, useState } from "react";
import { position } from "./store";
import type { Ref } from "./ref";

export type Tab = "read" | "ask" | "sermons" | "plans" | "me";

type NavState = { tab: Tab; pendingAsk?: { roleId: string; text: string; id: number }; passage?: Ref; meSection?: string };

const TABS: Tab[] = ["read", "ask", "sermons", "plans", "me"];
const fromUrl = new URLSearchParams(location.search).get("tab") as Tab | null;
let state: NavState = {
  tab: fromUrl && TABS.includes(fromUrl) ? fromUrl : (sessionStorage.getItem("ab.tab") as Tab) || "read",
};
const listeners = new Set<() => void>();

export const nav = {
  get: () => state,
  set(patch: Partial<NavState>) {
    state = { ...state, ...patch };
    if (patch.tab) sessionStorage.setItem("ab.tab", patch.tab);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function goTab(tab: Tab) {
  nav.set({ tab });
}

/** Open the reader at a reference. */
export function goToRef(ref: Ref) {
  position.set({ book: ref.book, chapter: ref.chapter, verse: ref.verse });
  nav.set({ tab: "read", passage: undefined });
}

/** Show a passage in a sheet over the current screen. */
export function showPassage(ref: Ref | undefined) {
  nav.set({ passage: ref });
}

export function askAbout(roleId: string, text: string) {
  nav.set({ tab: "ask", pendingAsk: { roleId, text, id: Date.now() } });
}

export function openMe(section?: string) {
  nav.set({ tab: "me", meSection: section });
}

/** Send the reader to whatever AI study still needs: an account first, then their key. */
export function openAiSetup() {
  openMe(isSignedIn() ? "key" : "account");
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}

export const h = createElement;
