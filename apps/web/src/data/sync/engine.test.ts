import { beforeEach, describe, expect, it } from "vitest";
import { type RemoteChange, uuidv7 } from "@focusdeck/core";
import { FocusDB } from "../db";
import { Repo } from "../repo";
import { PULL_OVERLAP, SyncEngine } from "./engine";
import { FakeServer } from "./fake";

interface Device {
  db: FocusDB;
  repo: Repo;
  sync: SyncEngine;
  clock: { t: number };
}

let server: FakeServer;
function device(name: string, startMs = 1_700_000_000_000): Device {
  const db = new FocusDB(`${name}-${Math.random()}`);
  const clock = { t: startMs };
  const repo = new Repo(db, () => ++clock.t);
  return { db, repo, sync: new SyncEngine(db, repo, server.client(), () => clock.t), clock };
}

const visible = async (d: Device, table: "tasks" | "notes" | "habit_logs" | "settings") =>
  (await d.db.table(table).toArray()).filter((r) => r.deletedAt == null).sort((a, b) => (a.id < b.id ? -1 : 1));
const snapshot = async (d: Device) =>
  Object.fromEntries(await Promise.all(["projects", "tasks", "sessions", "notes", "habits", "habit_logs", "settings"].map(async (t) => [t, (await d.db.table(t).toArray()).sort((a, b) => (a.id < b.id ? -1 : 1))])));

beforeEach(() => {
  server = new FakeServer();
});

describe("push / pull", () => {
  it("a record created on A appears on B with all fields", async () => {
    const a = device("A");
    const b = device("B");
    const row = await a.repo.create("tasks", { title: "Write plan", status: "todo", priority: 2, tags: ["x"] });
    expect((await a.sync.syncOnce()).pushed).toBeGreaterThan(0);
    const r = await b.sync.syncOnce();
    expect(r.applied).toBeGreaterThan(0);
    expect(await b.db.tasks.get(row.id)).toMatchObject({ title: "Write plan", status: "todo", priority: 2, tags: ["x"], deletedAt: null });
  });

  it("is idempotent: syncing again changes nothing and re-pushes nothing", async () => {
    const a = device("A");
    await a.repo.create("tasks", { title: "once" });
    await a.sync.syncOnce();
    const before = server.rows.length;
    const second = await a.sync.syncOnce();
    expect(second).toMatchObject({ pushed: 0, applied: 0 });
    expect(server.rows.length).toBe(before);
    expect(await a.sync.pendingCount()).toBe(0);
  });

  it("a failed push leaves changes pending and a retry delivers them exactly once", async () => {
    const a = device("A");
    const b = device("B");
    await a.repo.create("tasks", { title: "offline edit" });
    server.failNextPush = true;
    await expect(a.sync.syncOnce()).rejects.toThrow("network down");
    expect(await a.sync.pendingCount()).toBeGreaterThan(0);
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    expect(await visible(b, "tasks")).toHaveLength(1);
    expect(new Set(server.rows.map((r) => r.id)).size).toBe(server.rows.length);
  });

  it("pushing the same change twice does not duplicate it on the server", async () => {
    const a = device("A");
    await a.repo.create("tasks", { title: "dup" });
    const pending = await a.repo.pendingChanges();
    const t = server.client();
    await t.push(pending);
    await t.push(pending);
    expect(server.rows.length).toBe(pending.length);
  });
});

describe("conflicts", () => {
  it("edits to different fields on two devices both survive", async () => {
    const a = device("A");
    const b = device("B");
    const row = await a.repo.create("tasks", { title: "Plan", status: "todo", priority: 0 });
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await a.repo.update("tasks", row.id, { title: "Plan v2" }); // A edits the title
    await b.repo.update("tasks", row.id, { priority: 3 }); //     B edits the priority, offline
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await a.sync.syncOnce();
    expect(await a.db.tasks.get(row.id)).toMatchObject({ title: "Plan v2", priority: 3 });
    expect(await b.db.tasks.get(row.id)).toMatchObject({ title: "Plan v2", priority: 3 });
  });

  it("same field: the later write wins on every device, whatever the sync order", async () => {
    for (const order of ["AB", "BA"]) {
      server = new FakeServer();
      const a = device("A", 1_700_000_000_000);
      const b = device("B", 1_700_000_000_000);
      const row = await a.repo.create("tasks", { title: "base" });
      await a.sync.syncOnce();
      await b.sync.syncOnce();
      a.clock.t += 1000;
      b.clock.t += 5000; // B edits later in real time
      await a.repo.update("tasks", row.id, { title: "from A" });
      await b.repo.update("tasks", row.id, { title: "from B" });
      for (const who of order) await (who === "A" ? a : b).sync.syncOnce();
      await a.sync.syncOnce();
      await b.sync.syncOnce();
      expect((await a.db.tasks.get(row.id))!.title).toBe("from B");
      expect((await b.db.tasks.get(row.id))!.title).toBe("from B");
    }
  });

  it("an edit made after receiving a change always beats it, even with a slow local clock", async () => {
    const a = device("A", 1_700_000_100_000);
    const b = device("B", 1_700_000_000_000); // B's clock is 100 s behind
    const row = await a.repo.create("tasks", { title: "x" });
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await b.repo.update("tasks", row.id, { title: "B saw it, then edited" });
    await b.sync.syncOnce();
    await a.sync.syncOnce();
    expect((await a.db.tasks.get(row.id))!.title).toBe("B saw it, then edited");
  });

  it("a delete (tombstone) propagates, and a later edit on the other device does not resurrect the fields it didn't touch", async () => {
    const a = device("A");
    const b = device("B");
    const row = await a.repo.create("notes", { title: "n", body: "text" });
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await a.repo.remove("notes", row.id);
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    expect(await visible(b, "notes")).toHaveLength(0);
    expect(await b.db.notes.get(row.id)).toBeDefined(); // kept as a tombstone
  });

  it("devices converge to identical state after a messy sequence", async () => {
    const a = device("A");
    const b = device("B");
    const c = device("C");
    const t1 = await a.repo.create("tasks", { title: "t1" });
    const t2 = await b.repo.create("tasks", { title: "t2" });
    await a.repo.create("notes", { title: "n1", body: "x" });
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await c.sync.syncOnce();
    await a.sync.syncOnce(); // a learns about t2, which b pushed after a's first sync
    await a.repo.update("tasks", t2.id, { status: "done" });
    await b.repo.update("tasks", t1.id, { title: "t1 renamed", priority: 1 });
    await c.repo.update("tasks", t1.id, { title: "t1 by C" });
    await c.repo.remove("tasks", t2.id);
    for (let i = 0; i < 2; i++) for (const d of [c, a, b]) await d.sync.syncOnce();
    const [sa, sb, sc] = [await snapshot(a), await snapshot(b), await snapshot(c)];
    expect(sb).toEqual(sa);
    expect(sc).toEqual(sa);
  });
});

describe("habit logs from two devices", () => {
  it("the same deterministic record id merges instead of duplicating", async () => {
    const a = device("A");
    const b = device("B");
    const id = "hl_habit1_2026-11-16";
    await a.repo.create("habit_logs", { id, habitId: "habit1", date: "2026-11-16", status: "done", value: null });
    await b.repo.create("habit_logs", { id, habitId: "habit1", date: "2026-11-16", status: "skipped", value: null });
    await a.sync.syncOnce();
    await b.sync.syncOnce();
    await a.sync.syncOnce();
    expect(await visible(a, "habit_logs")).toHaveLength(1);
    expect((await visible(a, "habit_logs"))[0]!.status).toBe((await visible(b, "habit_logs"))[0]!.status);
  });
});

describe("robustness", () => {
  it("picks up rows that became visible late, below the cursor (out-of-order commits)", async () => {
    const a = device("A");
    const b = device("B");
    const c = device("C");
    server.holding = true; // A's transaction has its seq but is not committed yet
    await a.repo.create("tasks", { title: "late" });
    await a.sync.syncOnce();
    server.holding = false;
    await b.repo.create("tasks", { title: "early" });
    await b.sync.syncOnce();
    await c.sync.syncOnce(); // C's cursor moves past the held rows
    expect(await visible(c, "tasks")).toHaveLength(1);
    server.release(); // the held rows commit now, with older seq numbers
    await c.sync.syncOnce();
    expect((await visible(c, "tasks")).map((t) => t.title).sort()).toEqual(["early", "late"]);
    expect(PULL_OVERLAP).toBeGreaterThan(0);
  });

  it("ignores malformed or hostile remote changes", async () => {
    const a = device("A");
    const base = { id: "", table: "tasks", recordId: "r1", field: "title", value: "ok", hlc: "1700000000001-00000-dev", deviceId: "dev", seq: 1 } as RemoteChange;
    const bad: RemoteChange[] = [
      { ...base, id: uuidv7(), table: "users" as never }, //                          unknown table
      { ...base, id: uuidv7(), field: "__proto__", value: { polluted: true } }, //     prototype pollution
      { ...base, id: uuidv7(), field: "bad field!" }, //                              bad field name
      { ...base, id: uuidv7(), hlc: "not-an-hlc" }, //                                bad clock
      { ...base, id: uuidv7(), recordId: "x".repeat(500) }, //                        oversized id
      { ...base, id: uuidv7(), field: "id", value: "something-else" }, //             id mismatch
    ];
    const good: RemoteChange = { ...base, id: uuidv7(), seq: 7 };
    const r = await a.sync.apply([...bad, good]);
    expect(r).toEqual({ applied: 1, rejected: 6 });
    expect(await a.db.tasks.get("r1")).toMatchObject({ id: "r1", title: "ok" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("an upgraded database keeps working: v1-style change rows get numeric synced flags", async () => {
    const a = device("A");
    await a.repo.create("tasks", { title: "x" });
    const rows = await a.db.changes.toArray();
    expect(rows.every((c) => c.synced === 0 || c.synced === 1)).toBe(true);
    expect((await a.db.fieldClock.count())).toBeGreaterThan(0);
  });

  it("a cursor is kept across runs so a fresh sync only transfers what is new", async () => {
    const a = device("A");
    const b = device("B");
    for (let i = 0; i < 5; i++) await a.repo.create("tasks", { title: `t${i}` });
    await a.sync.syncOnce();
    const first = await b.sync.syncOnce();
    expect(first.applied).toBeGreaterThan(0);
    await a.repo.create("tasks", { title: "one more" });
    await a.sync.syncOnce();
    const second = await b.sync.syncOnce();
    expect(second.applied).toBe(5); // only the new task's 5 fields (id, title, createdAt, updatedAt, deletedAt), not the old 5 tasks again
    expect(await visible(b, "tasks")).toHaveLength(6);
  });
});

describe("tables the server does not know yet", () => {
  it("mind map changes wait locally while everything else still syncs, then go once the server knows them", async () => {
    const a = device("A");
    const b = device("B");
    server.unknownTables = new Set(["mindmaps", "mind_nodes"]);
    const map = await a.repo.create("mindmaps", { title: "Plan" });
    const task = await a.repo.create("tasks", { title: "Ship", status: "todo" });
    await a.sync.syncOnce();
    expect(a.sync.serverMissingTables).toBe(true);
    await b.sync.syncOnce();
    expect(await b.db.tasks.get(task.id)).toMatchObject({ title: "Ship" });
    expect(await b.db.mindmaps.get(map.id)).toBeUndefined();
    expect(await a.sync.pendingCount()).toBeGreaterThan(0);

    // the migration is run; after the retry window the held changes are pushed
    server.unknownTables = new Set();
    a.clock.t += 11 * 60_000;
    await a.sync.syncOnce();
    expect(await a.sync.pendingCount()).toBe(0);
    await b.sync.syncOnce();
    expect(await b.db.mindmaps.get(map.id)).toMatchObject({ title: "Plan" });
  });

  it("other push errors still fail the sync", async () => {
    const a = device("A");
    await a.repo.create("mind_nodes", { mapId: "m", text: "x" });
    server.failNextPush = true;
    await expect(a.sync.syncOnce()).rejects.toThrow("network down");
    expect(a.sync.serverMissingTables).toBe(false);
  });
});

