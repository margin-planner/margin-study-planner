-- READ ONLY. Changes nothing and shows no personal data.
-- Run in Supabase → SQL Editor right after 0002, 0003 and 0004. Every line must say "ok".
with own(t) as (values ('subjects'), ('tasks'), ('timetable_slots'), ('calendar_events'), ('study_sessions'), ('goals')),
all_tables(t) as (select t from own union all values ('active_timers'), ('profiles'), ('user_settings')),
checks(n, what, good) as (
  select 1, 'Row Level Security is on for every table', (select bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r')
  union all select 2, 'All 32 policies are for signed-in people only', (select count(*) = 32 and bool_and(roles = '{authenticated}') from pg_policies where schemaname = 'public')
  union all select 3, 'Every policy is exactly "only the owner''s own rows"', (select bool_and((cmd = 'INSERT' or coalesce(qual, '') = owner) and (cmd not in ('INSERT', 'UPDATE') or coalesce(with_check, '') = owner)) from (select *, format('(%s = ( SELECT auth.uid() AS uid))', case tablename when 'profiles' then 'id' else 'user_id' end) as owner from pg_policies where schemaname = 'public') p)
  union all select 4, 'Visitors have no rights on any table', not exists (select 1 from all_tables, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('anon', 'public.' || t, p))
  union all select 5, 'The secret server key has no rights on any table', not exists (select 1 from all_tables, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('service_role', 'public.' || t, p))
  union all select 6, 'Signed-in people can use the planner tables', (select bool_and(has_table_privilege('authenticated', 'public.' || t, p)) from own, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p)
  union all select 7, 'Signed-in people can change their settings, not who owns them', has_column_privilege('authenticated', 'public.user_settings', 'theme', 'UPDATE') and not has_column_privilege('authenticated', 'public.user_settings', 'user_id', 'UPDATE') and not has_table_privilege('authenticated', 'public.user_settings', 'DELETE')
  union all select 8, 'Nobody signed in can empty a table', not exists (select 1 from all_tables where has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'))
  union all select 9, 'Every table has its switched-on version guard', (select count(*) = 9 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where p.proname = 'guard_row' and g.tgenabled = 'O')
  union all select 10, 'Six tables have their switched-on cap', (select count(*) = 6 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where p.proname = 'limit_rows' and g.tgenabled = 'O')
  union all select 11, 'The cap waits for other devices (0004 came after 0002)', (select prosrc like '%pg_advisory_xact_lock%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'limit_rows')
  union all select 12, 'sync_state and delete_my_account: signed-in people only', (select count(*) = 2 and bool_and(has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('sync_state', 'delete_my_account'))
  union all select 13, 'The six indexes for small syncs are ready', (select count(*) = 6 from pg_index i join pg_class c on c.oid = i.indexrelid where c.relnamespace = 'public'::regnamespace and c.relname like '%\_sync\_idx' and i.indisvalid)
  union all select 14, 'The new columns are there', (select count(*) = 7 from information_schema.columns where table_schema = 'public' and (table_name, column_name) in (('subjects', 'importance'), ('tasks', 'estimate_minutes'), ('tasks', 'repeat'), ('tasks', 'repeat_until'), ('tasks', 'series_id'), ('goals', 'period_start'), ('goals', 'history')))
  union all select 15, 'Everyone has a profile and settings', not exists (select 1 from auth.users u where not exists (select 1 from public.profiles where id = u.id) or not exists (select 1 from public.user_settings where user_id = u.id))
)
select n, what, case when good then 'ok' else 'NOT OK' end as result from checks order by n;
