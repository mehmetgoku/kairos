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
  /** 0 = not yet pushed, 1 = known to the server. Numeric so it can be indexed. */
  synced: 0 | 1;
}

/** A change as stored on the server; `seq` orders the server's log. */
export interface RemoteChange extends Omit<Change, "synced"> {
  seq: number;
}

export interface SyncTransport {
  /** Idempotent: pushing a change id the server already has must not fail or duplicate it. */
  push(changes: Change[]): Promise<void>;
  /** Changes with seq > after, ascending, at most `limit`. */
  pull(after: number, limit: number): Promise<RemoteChange[]>;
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
  "mindmaps",
  "mind_nodes",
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

const SAFE_FIELD = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const FORBIDDEN_FIELDS = new Set(["__proto__", "constructor", "prototype"]);
export const MAX_VALUE_BYTES = 1_000_000;

/** Rejects anything a (buggy or hostile) server could send that we must not write into local rows. */
export function isAcceptableRemote(c: Pick<RemoteChange, "table" | "recordId" | "field" | "value" | "hlc" | "id">): boolean {
  if (!(SYNCED_TABLES as readonly string[]).includes(c.table)) return false;
  if (typeof c.recordId !== "string" || c.recordId.length === 0 || c.recordId.length > 128) return false;
  if (typeof c.field !== "string" || !SAFE_FIELD.test(c.field) || FORBIDDEN_FIELDS.has(c.field)) return false;
  if (typeof c.id !== "string" || typeof c.hlc !== "string" || !/^\d{13}-\d{5}-.+$/.test(c.hlc)) return false;
  if (c.field === "id" && c.value !== c.recordId) return false;
  try {
    return JSON.stringify(c.value ?? null).length <= MAX_VALUE_BYTES;
  } catch {
    return false;
  }
}
