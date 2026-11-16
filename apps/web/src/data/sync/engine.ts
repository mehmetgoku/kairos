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

export interface SyncResult {
  pushed: number;
  pulled: number; // rows received (including already-known ones)
  applied: number; // rows that were new to this device
  rejected: number; // rows ignored as invalid
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private db: FocusDB,
    private repo: Repo,
    private transport: SyncTransport,
  ) {}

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
      const batch = await this.db.changes.where("synced").equals(0).limit(PUSH_BATCH).toArray();
      if (batch.length === 0) return total;
      await this.transport.push(batch); // throws on failure: nothing is marked synced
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
    const tables = [this.db.projects, this.db.tasks, this.db.sessions, this.db.notes, this.db.tags, this.db.habits, this.db.habit_logs, this.db.settings];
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
