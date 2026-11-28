-- Kairos: full database setup. Paste this whole file into Supabase > SQL Editor and press Run.
-- (Generated from migrations/0001 + 0002; run it once on a fresh project.)

-- FocusDeck initial schema.
-- Sync model: clients push field-level changes (change log) and records are
-- materialized from them. Every row belongs to one user; RLS enforces it.

create table public.changes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  table_name text not null,
  record_id uuid not null,
  field text not null,
  value jsonb,
  hlc text not null,
  device_id text not null,
  received_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create index changes_user_seq on public.changes (user_id, seq);
create index changes_record on public.changes (user_id, table_name, record_id, field, hlc desc);

alter table public.changes enable row level security;
create policy "own changes: select" on public.changes for select to authenticated using (user_id = auth.uid());
create policy "own changes: insert" on public.changes for insert to authenticated with check (user_id = auth.uid());
-- changes are append-only: no update/delete policies.
grant select, insert on public.changes to authenticated;

-- Materialized snapshot per record (document-style; schema evolves on the client).
create table public.records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  table_name text not null check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings')),
  record_id uuid not null,
  data jsonb not null default '{}'::jsonb,
  field_hlc jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, table_name, record_id)
);
create index records_user_updated on public.records (user_id, updated_at);

alter table public.records enable row level security;
create policy "own records: select" on public.records for select to authenticated using (user_id = auth.uid());
create policy "own records: insert" on public.records for insert to authenticated with check (user_id = auth.uid());
create policy "own records: update" on public.records for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.records to authenticated;

-- Apply a change to the snapshot with field-level last-writer-wins.
create or replace function public.apply_change() returns trigger
language plpgsql security invoker as $$
begin
  insert into public.records (user_id, table_name, record_id, data, field_hlc)
  values (new.user_id, new.table_name, new.record_id,
          jsonb_build_object(new.field, new.value), jsonb_build_object(new.field, new.hlc))
  on conflict (user_id, table_name, record_id) do update
    set data = case when coalesce(public.records.field_hlc ->> new.field, '') < new.hlc
                    then public.records.data || jsonb_build_object(new.field, new.value)
                    else public.records.data end,
        field_hlc = case when coalesce(public.records.field_hlc ->> new.field, '') < new.hlc
                         then public.records.field_hlc || jsonb_build_object(new.field, new.hlc)
                         else public.records.field_hlc end,
        updated_at = now();
  return new;
end $$;

create trigger changes_apply after insert on public.changes
  for each row execute function public.apply_change();

-- 0002: sync hardening.
-- * record ids are free-form text (settings use names, habit logs use habit+date), not uuids
-- * restrict what a client may write, cap sizes
-- * enable realtime so other devices are nudged to pull

alter table public.changes alter column record_id type text using record_id::text;
alter table public.records alter column record_id type text using record_id::text;

alter table public.changes
  add constraint changes_table_known check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings')),
  add constraint changes_field_safe check (field ~ '^[A-Za-z][A-Za-z0-9_]{0,63}$' and field not in ('__proto__','constructor','prototype')),
  add constraint changes_record_len check (char_length(record_id) between 1 and 128),
  add constraint changes_hlc_shape check (hlc ~ '^[0-9]{13}-[0-9]{5}-.+$'),
  add constraint changes_device_len check (char_length(device_id) between 1 and 64),
  add constraint changes_value_size check (octet_length(coalesce(value::text, '')) <= 1000000);

-- The apply trigger must never be callable directly by clients.
revoke all on function public.apply_change() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'changes') then
    alter publication supabase_realtime add table public.changes;
  end if;
end $$;

-- 0003: mind maps. Two new synced tables; the server only needs to accept their names.

alter table public.changes drop constraint if exists changes_table_known;
alter table public.changes
  add constraint changes_table_known check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings','mindmaps','mind_nodes'));

alter table public.records drop constraint if exists records_table_name_check;
alter table public.records
  add constraint records_table_name_check check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings','mindmaps','mind_nodes'));
