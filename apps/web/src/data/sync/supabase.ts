import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import type { Change, RemoteChange, SyncTransport, SyncedTable } from "@focusdeck/core";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const syncConfigured = Boolean(URL && KEY);

/** A request that hangs on a bad connection must fail with a clear error instead of waiting forever. */
export const REQUEST_TIMEOUT_MS = 30_000;
export class RequestTimeout extends Error {
  constructor() {
    super("Request timed out");
    this.name = "RequestTimeout";
  }
}

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const ctrl = new AbortController();
  const outer = init?.signal;
  if (outer) outer.addEventListener("abort", () => ctrl.abort(), { once: true });
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted && !outer?.aborted) throw new RequestTimeout();
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

/** Times a few identical requests: a slow first one with fast followers means slow connection setup (DNS/TLS/mobile network). */
export async function measureConnection(rounds = 4): Promise<number[] | null> {
  if (!URL || !KEY) return null;
  const out: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now();
    try {
      await fetchWithTimeout(`${URL}/auth/v1/settings`, { headers: { apikey: KEY }, cache: "no-store" });
      out.push(Math.round(performance.now() - t0));
    } catch {
      out.push(-1); // failed or timed out
    }
  }
  return out;
}

/** Only the public anon key is ever used here; row-level security protects the data. */
export function createSupabase(): SupabaseClient | null {
  if (!URL || !KEY) return null;
  return createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }, global: { fetch: fetchWithTimeout } });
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
