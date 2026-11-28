import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

let db: PGlite;

/** Runs a statement as a signed-in Supabase user (role `authenticated`, auth.uid() = uid). */
async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) {
  await db.exec("reset role");
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid ?? ""}', false)`);
  await db.exec(uid ? "set role authenticated" : "set role anon");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const hlc = (ms: number, c = 0, dev = "devA") => `${String(ms).padStart(13, "0")}-${String(c).padStart(5, "0")}-${dev}`;
const put = (uid: string, o: { table?: string; rec: string; field: string; value: unknown; hlc: string; id?: string }) =>
  as(uid, `insert into public.changes (id, table_name, record_id, field, value, hlc, device_id) values ($1,$2,$3,$4,$5::jsonb,$6,'devA')`, [
    o.id ?? uuid(), o.table ?? "tasks", o.rec, o.field, JSON.stringify(o.value), o.hlc,
  ]);
const record = async (uid: string, rec: string, table = "tasks") =>
  (await as<{ data: Record<string, unknown>; field_hlc: Record<string, string> }>(uid, `select data, field_hlc from public.records where table_name=$1 and record_id=$2`, [table, rec]))[0];

beforeAll(async () => {
  db = new PGlite();
  // Minimal stand-ins for what Supabase provides.
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
    insert into auth.users values ('${A}'), ('${B}');
  `);
  const dir = join(here, "..", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
});

describe("setup.sql", () => {
  it("is exactly migrations 0001 + 0002 + 0003 (the paste-in file cannot drift)", () => {
    const dir = join(here, "..", "migrations");
    const setup = readFileSync(join(here, "..", "setup.sql"), "utf8");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) expect(setup).toContain(readFileSync(join(dir, f), "utf8").trim());
  });
});

describe("schema", () => {
  it("both migrations apply on a fresh database, and realtime is enabled for changes", async () => {
    const r = await db.query<{ tablename: string }>(`select tablename from pg_publication_tables where pubname='supabase_realtime'`);
    expect(r.rows.map((x) => x.tablename)).toContain("changes");
  });

  it("record ids are free-form text (settings use names)", async () => {
    await put(A, { table: "settings", rec: "prefs", field: "value", value: { dayEndMin: 180 }, hlc: hlc(1000) });
    expect((await record(A, "prefs", "settings"))!.data).toEqual({ value: { dayEndMin: 180 } });
  });
});

describe("materialized records (field-level last-writer-wins)", () => {
  it("a later hlc overwrites, an earlier one does not", async () => {
    await put(A, { rec: "t1", field: "title", value: "first", hlc: hlc(1000) });
    await put(A, { rec: "t1", field: "title", value: "newer", hlc: hlc(3000) });
    await put(A, { rec: "t1", field: "title", value: "stale", hlc: hlc(2000) }); // arrives late
    const r = (await record(A, "t1"))!;
    expect(r.data.title).toBe("newer");
    expect(r.field_hlc.title).toBe(hlc(3000));
  });

  it("different fields merge into one record", async () => {
    await put(A, { rec: "t2", field: "title", value: "T", hlc: hlc(1000) });
    await put(A, { rec: "t2", field: "priority", value: 3, hlc: hlc(900) });
    expect((await record(A, "t2"))!.data).toEqual({ title: "T", priority: 3 });
  });

  it("ties on the clock are broken by device id, deterministically", async () => {
    await put(A, { rec: "t3", field: "title", value: "from a", hlc: hlc(5000, 0, "devA") });
    await put(A, { rec: "t3", field: "title", value: "from b", hlc: hlc(5000, 0, "devB") });
    expect((await record(A, "t3"))!.data.title).toBe("from b");
  });
});

describe("row level security", () => {
  it("users only ever see their own changes and records", async () => {
    await put(A, { rec: "secret", field: "title", value: "A's data", hlc: hlc(1000) });
    expect(await as(B, `select * from public.changes where record_id='secret'`)).toHaveLength(0);
    expect(await as(B, `select * from public.records where record_id='secret'`)).toHaveLength(0);
    expect(await as(A, `select * from public.changes where record_id='secret'`)).toHaveLength(1);
  });

  it("a user cannot write rows on behalf of someone else", async () => {
    await expect(as(B, `insert into public.changes (id, user_id, table_name, record_id, field, value, hlc, device_id) values ($1,$2,'tasks','x','title','"hack"',$3,'d')`, [uuid(), A, hlc(1)])).rejects.toThrow(/row-level security policy for table "changes"/);
  });

  it("defense in depth: even if the changes policy were bypassed, records has its own check", async () => {
    await expect(as(B, `insert into public.records (user_id, table_name, record_id, data) values ($1,'tasks','forged','{}')`, [A])).rejects.toThrow(/row-level security policy for table "records"/);
    await expect(as(B, `update public.records set data='{"title":"x"}' where user_id=$1`, [A])).resolves.toEqual([]);
  });

  it("anonymous (signed-out) clients get nothing", async () => {
    await expect(as(null, `select * from public.changes`)).rejects.toThrow(/permission denied/);
  });

  it("the change log is append-only: no updates, no deletes", async () => {
    await expect(as(A, `update public.changes set value='"tampered"'`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `delete from public.changes`)).rejects.toThrow(/permission denied/);
  });

  it("the apply trigger function cannot be called directly", async () => {
    await expect(as(A, `select public.apply_change()`)).rejects.toThrow(/permission denied|trigger/);
  });

  it("another user's writes never touch my records even with the same record id", async () => {
    await put(A, { rec: "shared-id", field: "title", value: "mine", hlc: hlc(1000) });
    await put(B, { rec: "shared-id", field: "title", value: "theirs", hlc: hlc(9000) });
    expect((await record(A, "shared-id"))!.data.title).toBe("mine");
    expect((await record(B, "shared-id"))!.data.title).toBe("theirs");
  });
});

describe("input constraints", () => {
  it("accepts the mind map tables (0003) and snapshots them", async () => {
    await put(A, { table: "mind_nodes", rec: "n1", field: "text", value: "Idea", hlc: hlc(1) });
    await put(A, { table: "mindmaps", rec: "m1", field: "title", value: "Plan", hlc: hlc(1) });
    expect((await record(A, "n1", "mind_nodes"))!.data).toEqual({ text: "Idea" });
    expect((await record(A, "m1", "mindmaps"))!.data).toEqual({ title: "Plan" });
  });

  it("rejects unknown tables, unsafe field names and malformed clocks", async () => {
    await expect(put(A, { table: "users", rec: "x", field: "title", value: 1, hlc: hlc(1) })).rejects.toThrow(/changes_table_known/);
    await expect(put(A, { rec: "x", field: "__proto__", value: 1, hlc: hlc(1) })).rejects.toThrow(/changes_field_safe/);
    await expect(put(A, { rec: "x", field: "bad field", value: 1, hlc: hlc(1) })).rejects.toThrow(/changes_field_safe/);
    await expect(put(A, { rec: "x", field: "title", value: 1, hlc: "yesterday" })).rejects.toThrow(/changes_hlc_shape/);
    await expect(put(A, { rec: "", field: "title", value: 1, hlc: hlc(1) })).rejects.toThrow(/changes_record_len/);
  });

  it("rejects oversized values", async () => {
    await expect(put(A, { rec: "big", field: "body", value: "x".repeat(1_100_000), hlc: hlc(1) })).rejects.toThrow(/changes_value_size/);
  });
});

describe("idempotent push and cursor", () => {
  it("re-sending the same change id (ON CONFLICT DO NOTHING) neither fails nor duplicates", async () => {
    const id = uuid();
    const sql = `insert into public.changes (id, table_name, record_id, field, value, hlc, device_id) values ($1,'tasks','dup','title','"x"',$2,'devA') on conflict (id) do nothing`;
    await as(A, sql, [id, hlc(1000)]);
    await as(A, sql, [id, hlc(1000)]);
    expect(await as(A, `select 1 from public.changes where record_id='dup'`)).toHaveLength(1);
  });

  it("seq grows with every insert, so clients can pull with a cursor", async () => {
    await put(A, { rec: "c1", field: "title", value: 1, hlc: hlc(1) });
    await put(A, { rec: "c2", field: "title", value: 1, hlc: hlc(2) });
    const rows = await as<{ seq: string }>(A, `select seq from public.changes where record_id in ('c1','c2') order by seq`);
    expect(Number(rows[1]!.seq)).toBeGreaterThan(Number(rows[0]!.seq));
    const after = await as(A, `select record_id from public.changes where seq > $1 order by seq`, [Number(rows[0]!.seq)]);
    expect(after.map((r) => (r as { record_id: string }).record_id)).toContain("c2");
  });
});
