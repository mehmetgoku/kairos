import type { Change, RemoteChange, SyncTransport } from "@focusdeck/core";

/** In-memory stand-in for the Supabase `changes` table, for tests. */
export class FakeServer {
  rows: RemoteChange[] = [];
  private seq = 0;
  private held: RemoteChange[] = [];
  failNextPush = false;
  pushCalls = 0;
  /** Simulates a server whose migration does not know these tables yet (the whole insert fails). */
  unknownTables = new Set<string>();

  /** Returns a transport for one client. */
  client(): SyncTransport {
    return {
      push: async (changes: Change[]) => {
        this.pushCalls++;
        if (this.failNextPush) {
          this.failNextPush = false;
          throw new Error("network down");
        }
        if (changes.some((c) => this.unknownTables.has(c.table)))
          throw new Error('new row for relation "changes" violates check constraint "changes_table_known"');
        for (const c of changes) {
          if (this.rows.some((r) => r.id === c.id) || this.held.some((r) => r.id === c.id)) continue; // on conflict do nothing
          const { synced: _s, ...rest } = c;
          void _s;
          const row: RemoteChange = { ...rest, seq: ++this.seq };
          (this.holding ? this.held : this.rows).push(row);
        }
      },
      pull: async (after: number, limit: number) => this.rows.filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, limit).map((r) => ({ ...r })),
    };
  }

  /** Simulates a transaction that has a seq but is not committed (visible) yet. */
  holding = false;
  release() {
    this.holding = false;
    this.rows.push(...this.held);
    this.held = [];
  }
}
