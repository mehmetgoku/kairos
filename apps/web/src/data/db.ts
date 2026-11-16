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
  changes!: EntityTable<Change, "id">;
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
  }
}

export const db = new FocusDB();
