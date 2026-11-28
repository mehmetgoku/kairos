import { type RemoteChange, type SyncTransport, isAcceptableRemote } from "@focusdeck/core";
import type { FocusDB, Row } from "../db";
import type { Repo } from "../repo";

const PUSH_BATCH = 500;
const PULL_LIMIT = 1000;
/**
 * Server sequence numbers are assigned at insert time, but transactions can commit out of order,
 * so a row with a lower seq may become visible after we already saw a higher one. Re-reading a
 * window below the cursor catches those; applying is idempotent (changes are deduped by id).
 */
export const PULL_OVERLAP = 200;

/**
 * Tables added after the first server schema. A server whose migration has not been run yet rejects
 * them (check constraint `changes_table_known`); their changes then wait locally instead of blocking
 * every other table, and are offered again later.
 */
export const LATE_TABLES: ReadonlySet<string> = new Set(["mindmaps", "mind_nodes"]);
const LATE_RETRY_MS = 10 * 60_000;
const isTableRejection = (e: unknown) => /changes_table_known/.test(e instanceof Error ? e.message : String(e));

export interface SyncResult {
  pushed: number;
  pulled: number; // rows received (including already-known ones)
  applied: number; // rows that were new to this device
  rejected: number; // rows ignored as invalid
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;

  /** When the server last refused the late tables (0 = never). */
  private lateRejectedAt = 0;

  constructor(
    private db: FocusDB,
    private repo: Repo,
    private transport: SyncTransport,
    private now: () => number = Date.now,
  ) {}

  /** True while the server refuses the newer tables (its migration has not been run). */
  get serverMissingTables(): boolean {
    return this.lateRejectedAt > 0 && this.now() - this.lateRejectedAt < LATE_RETRY_MS;
  }

  /** Runs one push + pull cycle. Concurrent calls share the same run. */
  syncOnce(): Promise<SyncResult> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async pendingCount(): Promise<number> {
    return this.db.changes.where("synced").equals(0).count();
  }

  private async run(): Promise<SyncResult> {
    const result: SyncResult = { pushed: 0, pulled: 0, applied: 0, rejected: 0 };
    result.pushed = await this.push();
    await this.pull(result);
    return result;
  }

  private async push(): Promise<number> {
    let total = 0;
    for (;;) {
      const hold = this.serverMissingTables;
      let batch = await this.db.changes
        .where("synced")
        .equals(0)
        .filter((c) => !(hold && LATE_TABLES.has(c.table)))
        .limit(PUSH_BATCH)
        .toArray();
      if (batch.length === 0) return total;
      try {
        await this.transport.push(batch); // throws on failure: nothing is marked synced
      } catch (e) {
        if (!isTableRejection(e) || !batch.some((c) => LATE_TABLES.has(c.table))) throw e;
        this.lateRejectedAt = this.now();
        batch = batch.filter((c) => !LATE_TABLES.has(c.table));
        if (batch.length === 0) continue;
        await this.transport.push(batch);
      }
      await this.db.changes.bulkUpdate(batch.map((c) => ({ key: c.id, changes: { synced: 1 as const } })));
      total += batch.length;
    }
  }

  private async pull(result: SyncResult): Promise<void> {
    const stored = await this.db.meta.get("syncCursor");
    let cursor = (stored?.value as number | undefined) ?? 0;
    let from = Math.max(0, cursor - PULL_OVERLAP);
    for (;;) {
      const rows = await this.transport.pull(from, PULL_LIMIT);
      if (rows.length === 0) break;
      const r = await this.apply(rows);
      result.pulled += rows.length;
      result.applied += r.applied;
      result.rejected += r.rejected;
      from = rows[rows.length - 1]!.seq;
      cursor = Math.max(cursor, from);
      await this.db.meta.put({ key: "syncCursor", value: cursor });
      if (rows.length < PULL_LIMIT) break;
    }
  }

  /** Applies remote changes with field-level last-writer-wins. Safe to call with duplicates. */
  async apply(rows: RemoteChange[]): Promise<{ applied: number; rejected: number }> {
    let applied = 0;
    let rejected = 0;
    let maxHlc = "";
    const tables = [this.db.projects, this.db.tasks, this.db.sessions, this.db.notes, this.db.tags, this.db.habits, this.db.habit_logs, this.db.settings, this.db.mindmaps, this.db.mind_nodes];
    await this.db.transaction("rw", [...tables, this.db.changes, this.db.fieldClock], async () => {
      for (const c of rows) {
        if (!isAcceptableRemote(c)) {
          rejected++;
          continue;
        }
        if (await this.db.changes.get(c.id)) continue; // our own echo, or an overlap re-read
        applied++;
        await this.db.changes.add({ id: c.id, table: c.table, recordId: c.recordId, field: c.field, value: c.value, hlc: c.hlc, deviceId: c.deviceId, synced: 1 });
        if (c.hlc > maxHlc) maxHlc = c.hlc;
        const key = `${c.table}/${c.recordId}/${c.field}`;
        const clock = await this.db.fieldClock.get(key);
        if (clock && clock.hlc >= c.hlc) continue; // a newer (or equal) write already won this field
        await this.db.fieldClock.put({ key, hlc: c.hlc });
        const table = this.db.table(c.table);
        const row = ((await table.get(c.recordId)) as Row | undefined) ?? ({ id: c.recordId } as Row);
        (row as Record<string, unknown>)[c.field] = c.value;
        await table.put(row);
      }
    });
    if (maxHlc) await this.repo.observeRemote(maxHlc);
    return { applied, rejected };
  }
}
