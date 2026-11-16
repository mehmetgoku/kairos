import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import type { Change, RemoteChange, SyncTransport, SyncedTable } from "@focusdeck/core";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const syncConfigured = Boolean(URL && KEY);

/** Only the public anon key is ever used here; row-level security protects the data. */
export function createSupabase(): SupabaseClient | null {
  if (!URL || !KEY) return null;
  return createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
}

interface Row {
  seq: number;
  id: string;
  table_name: string;
  record_id: string;
  field: string;
  value: unknown;
  hlc: string;
  device_id: string;
}

export class SupabaseTransport implements SyncTransport {
  constructor(private client: SupabaseClient) {}

  async push(changes: Change[]): Promise<void> {
    for (let i = 0; i < changes.length; i += 500) {
      const rows = changes.slice(i, i + 500).map((c) => ({
        id: c.id,
        table_name: c.table,
        record_id: c.recordId,
        field: c.field,
        value: c.value ?? null,
        hlc: c.hlc,
        device_id: c.deviceId,
      }));
      // INSERT ... ON CONFLICT DO NOTHING: re-sending a change after a dropped connection is harmless.
      const { error } = await this.client.from("changes").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
  }

  async pull(after: number, limit: number): Promise<RemoteChange[]> {
    const { data, error } = await this.client
      .from("changes")
      .select("seq,id,table_name,record_id,field,value,hlc,device_id")
      .gt("seq", after)
      .order("seq", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Row[]).map((r) => ({
      seq: Number(r.seq),
      id: r.id,
      table: r.table_name as SyncedTable,
      recordId: r.record_id,
      field: r.field,
      value: r.value,
      hlc: r.hlc,
      deviceId: r.device_id,
    }));
  }
}
