import { describe, expect, it } from "vitest";
import { merge } from "../src/lib/sync";
import { ask, SignInRequiredError } from "../src/lib/ai";
import { accountsEnabled, isSignedIn } from "../src/lib/auth";

describe("accounts", () => {
  it("keeps AI locked until someone signs in", async () => {
    expect(accountsEnabled).toBe(false);
    expect(isSignedIn()).toBe(false);
    await expect(ask({ roleId: "teacher", history: [{ role: "user", text: "Hi" }], onText: () => {} })).rejects.toBeInstanceOf(
      SignInRequiredError,
    );
  });
});

describe("sync merge", () => {
  it("keeps items from both devices, newest note wins, plan days add up", () => {
    const local = {
      highlights: { "John.3.16": "yellow" },
      notes: { "John.1.1": { text: "new", updated: 20 }, "Rom.8.28": { text: "local only", updated: 5 } },
      plans: { john: { started: 10, done: [1, 2] } },
      settings: { fontSize: 21 },
    };
    const remote = {
      highlights: { "Ps.23.1": "green" },
      notes: { "John.1.1": { text: "old", updated: 10 }, "Gen.1.1": { text: "remote only", updated: 1 } },
      plans: { john: { started: 5, done: [2, 3] } },
      settings: { fontSize: 18, theme: "dark" },
    };
    const m = merge(local, remote) as Record<string, Record<string, unknown>>;
    expect(Object.keys(m.highlights).sort()).toEqual(["John.3.16", "Ps.23.1"]);
    expect((m.notes["John.1.1"] as { text: string }).text).toBe("new");
    expect(Object.keys(m.notes)).toHaveLength(3);
    expect(m.plans.john).toEqual({ started: 5, done: [1, 2, 3] });
    expect(m.settings).toEqual({ fontSize: 21, theme: "dark" });
  });
});
