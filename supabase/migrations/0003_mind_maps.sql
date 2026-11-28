-- 0003: mind maps. Two new synced tables; the server only needs to accept their names.

alter table public.changes drop constraint if exists changes_table_known;
alter table public.changes
  add constraint changes_table_known check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings','mindmaps','mind_nodes'));

alter table public.records drop constraint if exists records_table_name_check;
alter table public.records
  add constraint records_table_name_check check (table_name in ('projects','tasks','sessions','notes','tags','habits','habit_logs','settings','mindmaps','mind_nodes'));
