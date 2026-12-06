import { useSyncExternalStore } from "react";

// Everything a reader creates is kept on this device (localStorage). When they sign in, lib/sync.ts
// copies the study items to their account; AI chats and usage stay on the device.

type Listener = () => void;

function createStore<T>(key: string, initial: T) {
  const storageKey = `ab.${key}`;
  let value: T = initial;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) value = { ...initial, ...JSON.parse(raw) } as T;
    if (raw && Array.isArray(initial)) value = JSON.parse(raw) as T;
  } catch {
    /* storage unavailable: keep defaults in memory */
  }
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      try {
        localStorage.setItem(storageKey, JSON.stringify(value));
      } catch {
        /* quota or private mode */
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

export function useStore<T>(store: { get: () => T; subscribe: (l: Listener) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export type ModelId = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
export type Level = "simple" | "standard" | "deep";
export type Tradition = "all" | "protestant" | "catholic" | "orthodox";

export type Settings = {
  translation: string;
  compare: string;
  theme: "system" | "light" | "dark";
  fontSize: number;
  font: "serif" | "sans";
  verseNumbers: boolean;
  model: ModelId;
  level: Level;
  tradition: Tradition;
  speechRate: number;
  onboarded: boolean;
};

export const settings = createStore<Settings>("settings", {
  translation: "BSB",
  compare: "KJV",
  theme: "system",
  fontSize: 19,
  font: "serif",
  verseNumbers: true,
  model: "claude-opus-5-5",
  level: "standard",
  tradition: "all",
  speechRate: 1,
  onboarded: false,
});

export const position = createStore<{ book: string; chapter: number; verse?: number }>("position", {
  book: "John",
  chapter: 1,
});

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";
export const highlights = createStore<Record<string, HighlightColor>>("highlights", {});
export const notes = createStore<Record<string, { text: string; updated: number }>>("notes", {});
export const bookmarks = createStore<Record<string, number>>("bookmarks", {});

export const planProgress = createStore<Record<string, { started: number; done: number[] }>>("plans", {});

export type ChatMessage = { role: "user" | "assistant"; text: string; time: number; error?: boolean };
export type Chat = { id: string; role: string; title: string; updated: number; messages: ChatMessage[] };
export const chats = createStore<Record<string, Chat>>("chats", {});

export type Sermon = {
  id: string;
  title: string;
  preacher?: string;
  date?: string;
  source: string; // the transcript or notes the reader gave
  study?: string; // the breakdown, in the app's markdown with [[references]]
  created: number;
};
export const sermons = createStore<Record<string, Sermon>>("sermons", {});

/** Rough running estimate of AI spend on this device, in US dollars. */
export const usage = createStore<{ inputTokens: number; outputTokens: number; dollars: number; since: number }>("usage", {
  inputTokens: 0,
  outputTokens: 0,
  dollars: 0,
  since: Date.now(),
});

export const verseKey = (book: string, chapter: number, verse: number) => `${book}.${chapter}.${verse}`;

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
