import { beforeEach, describe, expect, it } from "vitest";
import { FocusDB } from "./db";
import { Repo } from "./repo";

let db: FocusDB;
let repo: Repo;
let clock = 1_700_000_000_000;

beforeEach(async () => {
  db = new FocusDB("test-" + Math.random());
  clock = 1_700_000_000_000;
  repo = new Repo(db, () => ++clock);
});

describe("Repo", () => {
  it("create writes the row and one change per field", async () => {
    const row = await repo.create("tasks", { title: "Write plan", status: "todo" });
    expect(await db.tasks.get(row.id)).toMatchObject({ title: "Write plan", deletedAt: null });
    const ch = await db.changes.where("recordId").equals(row.id).toArray();
    expect(ch.map((c) => c.field).sort()).toEqual(
      ["createdAt", "deletedAt", "id", "status", "title", "updatedAt"].sort(),
    );
    expect(new Set(ch.map((c) => c.hlc)).size).toBe(1);
  });

  it("update only logs fields that changed", async () => {
    const row = await repo.create("tasks", { title: "A", status: "todo" });
    await db.changes.clear();
    await repo.update("tasks", row.id, { title: "A", status: "done" });
    const ch = await db.changes.toArray();
    expect(ch.map((c) => c.field).sort()).toEqual(["status", "updatedAt"]);
  });

  it("HLC strictly increases across writes", async () => {
    const a = await repo.create("tasks", { title: "A" });
    const b = await repo.create("tasks", { title: "B" });
    const ca = (await db.changes.where("recordId").equals(a.id).first())!;
    const cb = (await db.changes.where("recordId").equals(b.id).first())!;
    expect(cb.hlc > ca.hlc).toBe(true);
  });

  it("remove sets a tombstone and logs it", async () => {
    const row = await repo.create("notes", { title: "x" });
    const r = await repo.remove("notes", row.id);
    expect(r.deletedAt).not.toBeNull();
    const ch = await db.changes.where("field").equals("deletedAt").toArray();
    expect(ch.length).toBeGreaterThanOrEqual(2);
  });

  it("deviceId is stable", async () => {
    expect(await repo.deviceId()).toBe(await repo.deviceId());
  });
});
