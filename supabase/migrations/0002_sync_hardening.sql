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
