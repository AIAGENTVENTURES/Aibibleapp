import { describe, expect, it } from "vitest";
import { merge, plan } from "../src/lib/sync";
import { ask, SignInRequiredError } from "../src/lib/ai";
import { accountsEnabled, authError, isSignedIn } from "../src/lib/auth";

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

describe("sync plan", () => {
  const local = {
    settings: { fontSize: 22 },
    highlights: { "John.3.16": "yellow" },
    notes: { "John.1.1": { text: "mine", updated: 5 } },
    bookmarks: {},
    plans: {},
    sermons: {},
  };

  it("never gives one account's items to another account that signs in on the same device", () => {
    const remote = { data: { highlights: { "Ps.23.1": "green" }, settings: { theme: "dark" } }, updated_at: "2026-12-01T00:00:00Z" };
    const p = plan({ userId: "alice", syncedAt: "2026-11-01T00:00:00Z", dirty: false }, "bob", local, remote);
    expect(p.next?.highlights).toEqual({ "Ps.23.1": "green" });
    expect(p.next?.notes).toEqual({});
    expect(p.next?.settings).toEqual({ fontSize: 22, theme: "dark" });
    expect(p.push).toBe(false);
    expect(p.stashFor).toBeUndefined();
  });

  it("sets aside the last account's unsynced items and gives them back when it signs in again", () => {
    const toBob = plan({ userId: "alice", syncedAt: "2026-11-01T00:00:00Z", dirty: true }, "bob", local, null);
    expect(toBob.stashFor).toBe("alice");
    expect(toBob.next?.highlights).toEqual({});
    expect(toBob.push).toBe(true);

    const stash = { highlights: { "John.3.16": "yellow" }, notes: {}, bookmarks: {}, plans: {}, sermons: {} };
    const bobsDevice = { ...local, highlights: {}, notes: {} };
    const remote = { data: { highlights: { "Rom.8.28": "blue" } }, updated_at: "2026-12-01T00:00:00Z" };
    const back = plan({ userId: "bob", syncedAt: "2026-12-02T00:00:00Z", dirty: false }, "alice", bobsDevice, remote, stash);
    expect(Object.keys(back.next?.highlights as object).sort()).toEqual(["John.3.16", "Rom.8.28"]);
    expect(back.push).toBe(true);
  });

  it("adds items made before signing in to the account", () => {
    const remote = { data: { highlights: { "Ps.23.1": "green" } }, updated_at: "2026-12-01T00:00:00Z" };
    const p = plan({ dirty: true }, "bob", local, remote);
    expect(Object.keys(p.next?.highlights as object).sort()).toEqual(["John.3.16", "Ps.23.1"]);
    expect(p.push).toBe(true);
  });

  it("takes a newer account copy as is when nothing changed here, and pushes when only this device changed", () => {
    const remote = { data: { highlights: {} }, updated_at: "2026-12-02T00:00:00Z" };
    const clean = plan({ userId: "bob", syncedAt: "2026-12-01T00:00:00Z", dirty: false }, "bob", local, remote);
    expect(clean).toEqual({ next: remote.data, push: false, syncedAt: remote.updated_at });
    const older = { data: {}, updated_at: "2026-11-01T00:00:00Z" };
    const dirty = plan({ userId: "bob", syncedAt: "2026-12-01T00:00:00Z", dirty: true }, "bob", local, older);
    expect(dirty).toEqual({ next: undefined, push: true });
  });
});

describe("sign-in messages", () => {
  it("tells a bad email apart from a bad code", () => {
    expect(authError(new Error("Unable to validate email address: invalid format"))).toBe("That email address doesn't look right.");
    expect(authError(new Error("Token has expired or is invalid"))).toBe("That code didn't work. Check it, or ask for a new one.");
    expect(authError(new Error("For security purposes, you can only request this after 30 seconds."))).toMatch(/Too many codes/);
  });
});
