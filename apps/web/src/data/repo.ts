import {
  type Change,
  type Hlc,
  MAX_RECEIVE_DRIFT_MS,
  type SyncedTable,
  formatHlc,
  parseHlc,
  receiveHlc,
  tickHlc,
  uuidv7,
} from "@focusdeck/core";
import { type FocusDB, type Row } from "./db";

/**
 * All writes go through Repo so that every field change is recorded in the
 * change log (the unit of sync) in the same transaction as the row update.
 */
export class Repo {
  constructor(
    private db: FocusDB,
    private now: () => number = Date.now,
  ) {}

  async deviceId(): Promise<string> {
    const cur = await this.db.meta.get("deviceId");
    if (cur) return cur.value as string;
    const id = uuidv7().slice(-12); // short, stable per install
    await this.db.meta.put({ key: "deviceId", value: id });
    return id;
  }

  private async nextHlc(): Promise<string> {
    const device = await this.deviceId();
    const stored = await this.db.meta.get("hlc");
    const prev: Hlc = stored ? parseHlc(stored.value as string) : { ms: 0, counter: 0, device };
    const next = tickHlc({ ...prev, device }, this.now());
    await this.db.meta.put({ key: "hlc", value: formatHlc(next) });
    return formatHlc(next);
  }

  async create(table: SyncedTable, data: Record<string, unknown>): Promise<Row> {
    return this.db.transaction("rw", [this.db.table(table), this.db.changes, this.db.meta, this.db.fieldClock], async () => {
      const t = this.now();
      const row: Row = { ...data, id: (data.id as string) ?? uuidv7(t), createdAt: t, updatedAt: t, deletedAt: null };
      await this.db.table(table).add(row);
      const hlc = await this.nextHlc();
      const deviceId = await this.deviceId();
      const changes: Change[] = Object.entries(row).map(([field, value]) => ({
        id: uuidv7(t),
        table,
        recordId: row.id,
        field,
        value,
        hlc,
        deviceId,
        synced: 0 as const,
      }));
      await this.db.changes.bulkAdd(changes);
      await this.db.fieldClock.bulkPut(changes.map((c) => ({ key: `${table}/${c.recordId}/${c.field}`, hlc })));
      return row;
    });
  }

  /** Records only the fields that actually changed. */
  async update(table: SyncedTable, id: string, patch: Record<string, unknown>): Promise<Row> {
    return this.db.transaction("rw", [this.db.table(table), this.db.changes, this.db.meta, this.db.fieldClock], async () => {
      const existing = (await this.db.table(table).get(id)) as Row | undefined;
      if (!existing) throw new Error(`${table}/${id} not found`);
      const diff = Object.entries(patch).filter(([k, v]) => JSON.stringify(existing[k]) !== JSON.stringify(v));
      if (diff.length === 0) return existing;
      const t = this.now();
      const next: Row = { ...existing, ...Object.fromEntries(diff), updatedAt: t };
      await this.db.table(table).put(next);
      const hlc = await this.nextHlc();
      const deviceId = await this.deviceId();
      const changes: Change[] = [...diff, ["updatedAt", t] as [string, unknown]].map(([field, value]) => ({
        id: uuidv7(t),
        table,
        recordId: id,
        field,
        value,
        hlc,
        deviceId,
        synced: 0 as const,
      }));
      await this.db.changes.bulkAdd(changes);
      await this.db.fieldClock.bulkPut(changes.map((c) => ({ key: `${table}/${id}/${c.field}`, hlc })));
      return next;
    });
  }

  /** Soft delete (tombstone) so deletions sync. */
  remove(table: SyncedTable, id: string): Promise<Row> {
    return this.update(table, id, { deletedAt: this.now() });
  }

  pendingChanges(): Promise<Change[]> {
    return this.db.changes.where("synced").equals(0).toArray();
  }

  /** After applying remote changes, move the local clock past them so later local edits win. */
  async observeRemote(maxRemoteHlc: string): Promise<void> {
    const device = await this.deviceId();
    const stored = await this.db.meta.get("hlc");
    const local: Hlc = stored ? parseHlc(stored.value as string) : { ms: 0, counter: 0, device };
    let next: Hlc;
    try {
      next = receiveHlc({ ...local, device }, parseHlc(maxRemoteHlc), this.now(), MAX_RECEIVE_DRIFT_MS);
    } catch {
      return; // more than a year ahead: corrupt, ignore
    }
    await this.db.meta.put({ key: "hlc", value: formatHlc(next) });
  }
}
