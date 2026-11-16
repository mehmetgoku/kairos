/** Fields every synced record carries. */
export interface SyncMeta {
  id: string; // uuid v7
  createdAt: number; // unix ms
  updatedAt: number; // unix ms (display only; ordering uses HLC in the change log)
  deletedAt: number | null; // tombstone
}

/** One field-level change. The unit of synchronization. */
export interface Change {
  id: string; // uuid v7
  table: SyncedTable;
  recordId: string;
  field: string; // column name, or "*" for insert/tombstone of whole record
  value: unknown; // JSON-serializable
  hlc: string; // formatted HLC
  deviceId: string;
  synced: boolean;
}

export const SYNCED_TABLES = [
  "projects",
  "tasks",
  "sessions",
  "notes",
  "tags",
  "habits",
  "habit_logs",
  "settings",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

/**
 * Field-level last-writer-wins merge. Given the changes for one record,
 * returns the winning value per field.
 */
export function mergeChanges(changes: Pick<Change, "field" | "value" | "hlc">[]): Record<string, unknown> {
  const best = new Map<string, { hlc: string; value: unknown }>();
  for (const c of changes) {
    const cur = best.get(c.field);
    if (!cur || c.hlc > cur.hlc) best.set(c.field, { hlc: c.hlc, value: c.value });
  }
  return Object.fromEntries([...best].map(([k, v]) => [k, v.value]));
}
