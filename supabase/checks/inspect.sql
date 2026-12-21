-- READ ONLY. One SELECT: changes nothing and shows no personal data, only structure and counts.
-- Run in Supabase → SQL Editor before and after applying migrations (see docs/MIGRATION_GUIDE.md).
with t(name) as (values ('profiles'), ('user_settings'), ('subjects'), ('tasks'), ('timetable_slots'), ('calendar_events'), ('study_sessions'), ('goals'), ('active_timers'))
select jsonb_pretty(jsonb_build_object(
  'postgres', current_setting('server_version'),
  'tables', (select jsonb_object_agg(c.relname, c.relrowsecurity) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
  'columns', (select jsonb_object_agg(x.table_name, x.h) from (select table_name, md5(string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(regexp_replace(column_default, '\s', '', 'g'), ''), ',' order by column_name)) h from information_schema.columns where table_schema = 'public' group by 1) x),
  'constraints', (select jsonb_build_object('n', count(*), 'hash', md5(string_agg(conrelid::regclass || conname || regexp_replace(pg_get_constraintdef(oid), '\s', '', 'g'), ',' order by conrelid::regclass::text, conname))) from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'),
  'indexes', (select jsonb_build_object('n', count(*), 'hash', md5(string_agg(indexdef, ',' order by indexname))) from pg_indexes where schemaname = 'public'),
  'policies', (select jsonb_build_object('n', count(*), 'hash', md5(string_agg(tablename || policyname || cmd || roles::text || coalesce(qual, '') || coalesce(with_check, ''), ',' order by tablename, policyname))) from pg_policies where schemaname = 'public'),
  'functions', (select jsonb_object_agg(p.proname, jsonb_build_object('definer', p.prosecdef, 'config', p.proconfig, 'body', md5(regexp_replace(p.prosrc, '\s', '', 'g')), 'authenticated_can_run', has_function_privilege('authenticated', p.oid, 'execute'), 'anon_can_run', has_function_privilege('anon', p.oid, 'execute'))) from pg_proc p where p.pronamespace = 'public'::regnamespace),
  'triggers', (select jsonb_agg(tgrelid::regclass || '.' || tgname order by tgrelid::regclass::text, tgname) from pg_trigger where not tgisinternal and (tgrelid::regclass::text like 'auth.users' or tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace))),
  'grants', (select jsonb_object_agg(name, jsonb_build_object('authenticated', (select string_agg(p, ',') from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('authenticated', 'public.' || name, p)), 'anon', (select string_agg(p, ',') from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('anon', 'public.' || name, p)))) from t),
  'rows', jsonb_build_object('users', (select count(*) from auth.users), 'profiles', (select count(*) from public.profiles), 'user_settings', (select count(*) from public.user_settings), 'subjects', (select count(*) from public.subjects), 'tasks', (select count(*) from public.tasks), 'timetable_slots', (select count(*) from public.timetable_slots), 'calendar_events', (select count(*) from public.calendar_events), 'study_sessions', (select count(*) from public.study_sessions), 'goals', (select count(*) from public.goals), 'active_timers', (select count(*) from public.active_timers)),
  'over_new_limits', jsonb_build_object(
    'subjects', (select count(*) from public.subjects where char_length(coalesce(code, '')) > 40 or char_length(coalesce(description, '')) > 2000 or weekly_target_minutes > 10080),
    'tasks', (select count(*) from public.tasks where char_length(title) > 200 or char_length(coalesce(notes, '')) > 10000),
    'timetable_slots', (select count(*) from public.timetable_slots where char_length(title) > 200 or char_length(coalesce(location, '')) > 200),
    'calendar_events', (select count(*) from public.calendar_events where char_length(title) > 200 or char_length(coalesce(location, '')) > 200 or char_length(coalesce(notes, '')) > 10000 or not (all_day or (start_time is not null and end_time is not null))),
    'study_sessions', (select count(*) from public.study_sessions where char_length(title) > 200 or char_length(coalesce(notes, '')) > 10000 or planned_minutes > 1440 or actual_seconds > 604800),
    'goals', (select count(*) from public.goals where char_length(title) > 200 or char_length(unit) > 40 or target > 1000000000 or progress > 1000000000))
)) as report
from (select 1) one;
