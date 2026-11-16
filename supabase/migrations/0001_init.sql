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
