import Dexie, { type EntityTable } from "dexie";
import type { Change, SyncMeta } from "@focusdeck/core";

export type Row = SyncMeta & Record<string, unknown>;

export class FocusDB extends Dexie {
  projects!: EntityTable<Row, "id">;
  tasks!: EntityTable<Row, "id">;
  sessions!: EntityTable<Row, "id">;
  notes!: EntityTable<Row, "id">;
  tags!: EntityTable<Row, "id">;
  habits!: EntityTable<Row, "id">;
  habit_logs!: EntityTable<Row, "id">;
  settings!: EntityTable<Row, "id">;
  mindmaps!: EntityTable<Row, "id">;
  mind_nodes!: EntityTable<Row, "id">;
  changes!: EntityTable<Change, "id">;
  fieldClock!: EntityTable<{ key: string; hlc: string }, "key">;
  meta!: EntityTable<{ key: string; value: unknown }, "key">;

  constructor(name = "focusdeck") {
    super(name);
    // Schema versions are append-only migrations.
    this.version(1).stores({
      projects: "id, updatedAt, deletedAt",
      tasks: "id, projectId, status, dueAt, updatedAt, deletedAt",
      sessions: "id, taskId, projectId, startedAt, type, status, updatedAt, deletedAt",
      notes: "id, updatedAt, deletedAt",
      tags: "id, updatedAt, deletedAt",
      habits: "id, archived, updatedAt, deletedAt",
      habit_logs: "id, habitId, date, [habitId+date], updatedAt, deletedAt",
      settings: "id, updatedAt, deletedAt",
      changes: "id, table, recordId, field, hlc",
      meta: "key",
    });
    // v2: habits get an archived index
    this.version(2).stores({ habits: "id, archived, startDate, updatedAt, deletedAt" });
    // v3 (sync): `changes.synced` becomes a 0/1 number so it can be indexed, and every field
    // remembers the HLC of the write that produced its current value (last-writer-wins).
    this.version(3)
      .stores({ changes: "id, table, recordId, field, hlc, synced", fieldClock: "key" })
      .upgrade(async (tx) => {
        const best = new Map<string, string>();
        await tx.table("changes").toCollection().modify((c: { synced: boolean | number; table: string; recordId: string; field: string; hlc: string }) => {
          c.synced = c.synced ? 1 : 0;
          const key = `${c.table}/${c.recordId}/${c.field}`;
          if (!best.has(key) || c.hlc > best.get(key)!) best.set(key, c.hlc);
        });
        await tx.table("fieldClock").bulkPut([...best].map(([key, hlc]) => ({ key, hlc })));
      });
    // v4: mind maps (a map row plus one row per node; layout is computed, positions are not stored)
    // Older app versions skipped (rejected) remote changes for tables they did not know yet, but still
    // moved their pull cursor past them, so the first run with the new tables pulls everything again.
    // Re-applying is safe: changes are deduped by id and merged by HLC.
    this.version(4)
      .stores({ mindmaps: "id, updatedAt, deletedAt", mind_nodes: "id, mapId, parentId, updatedAt, deletedAt" })
      .upgrade((tx) => tx.table("meta").delete("syncCursor"));
  }
}

export const db = new FocusDB();
