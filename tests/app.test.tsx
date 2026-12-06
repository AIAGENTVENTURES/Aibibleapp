// @vitest-environment happy-dom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";

// Serve the built Bible files from public/ the way the browser would.
beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^https?:\/\/[^/]+/, "").replace(/^\/+/, "");
    try {
      const body = await readFile(join("public", path), "utf8");
      return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  }) as typeof fetch;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function mount() {
  const { App } = await import("../src/App");
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<App />);
    await wait(200);
  });
  return { el, root };
}

describe("app", () => {
  it("opens on John 1 with the text showing", async () => {
    const { el, root } = await mount();
    for (let i = 0; i < 30 && !el.textContent?.includes("In the beginning"); i++) {
      await act(async () => {
        await wait(100);
      });
    }
    expect(el.textContent).toContain("John");
    expect(el.textContent).toContain("In the beginning was the Word");
    act(() => root.unmount());
  });

  it("every tab renders without crashing", async () => {
    const { el, root } = await mount();
    const nav = await import("../src/lib/nav");
    for (const tab of ["ask", "sermons", "plans", "me", "read"] as const) {
      await act(async () => {
        nav.goTab(tab);
        await wait(50);
      });
      expect(el.querySelector(".tabbar")).not.toBeNull();
    }
    expect(el.textContent).toContain("In the beginning");
    act(() => root.unmount());
  });
});
