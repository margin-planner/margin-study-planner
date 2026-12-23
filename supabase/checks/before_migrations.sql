-- READ ONLY. Changes nothing and shows no personal data.
-- Run in Supabase → SQL Editor right before 0002. Every line must say "ok". If one doesn't, stop.
with checks(n, what, good) as (
  select 1, 'Postgres 17', current_setting('server_version_num')::int / 10000 = 17
  union all select 2, 'The nine tables of 0001 are there, with Row Level Security', (select count(*) = 9 and bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname in ('profiles', 'user_settings', 'subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals', 'active_timers'))
  union all select 3, 'All 32 policies are there', (select count(*) = 32 from pg_policies where schemaname = 'public')
  union all select 4, '0002 has not been run yet', to_regproc('public.limit_rows') is null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'series_id')
  union all select 5, '0003 has not been run yet', to_regproc('public.delete_my_account') is null
  union all select 6, '0004 has not been run yet', to_regproc('public.sync_state') is null and to_regproc('public.guard_row') is null
  union all select 7, 'The nine triggers that 0004 replaces are there', (select count(*) = 9 from pg_trigger t join pg_proc p on p.oid = t.tgfoid where p.proname = 'set_updated_at' and not t.tgisinternal)
  union all select 8, 'Everyone has a profile and settings', not exists (select 1 from auth.users u where not exists (select 1 from public.profiles where id = u.id) or not exists (select 1 from public.user_settings where user_id = u.id))
  union all select 9, 'Nobody has more records than the new caps', not exists (select 1 from public.subjects group by user_id having count(*) > 200) and not exists (select 1 from public.tasks group by user_id having count(*) > 20000) and not exists (select 1 from public.timetable_slots group by user_id having count(*) > 1000)
    and not exists (select 1 from public.calendar_events group by user_id having count(*) > 20000) and not exists (select 1 from public.study_sessions group by user_id having count(*) > 20000) and not exists (select 1 from public.goals group by user_id having count(*) > 2000)
  union all select 10, 'No record is over the new size limits', not exists (select 1 from public.subjects where char_length(coalesce(code, '')) > 40 or char_length(coalesce(description, '')) > 2000 or weekly_target_minutes > 10080)
    and not exists (select 1 from public.tasks where char_length(title) > 200 or char_length(coalesce(notes, '')) > 10000) and not exists (select 1 from public.timetable_slots where char_length(title) > 200 or char_length(coalesce(location, '')) > 200)
    and not exists (select 1 from public.calendar_events where char_length(title) > 200 or char_length(coalesce(location, '')) > 200 or char_length(coalesce(notes, '')) > 10000 or not (all_day or (start_time is not null and end_time is not null)))
    and not exists (select 1 from public.study_sessions where char_length(title) > 200 or char_length(coalesce(notes, '')) > 10000 or planned_minutes > 1440 or actual_seconds > 604800) and not exists (select 1 from public.goals where char_length(title) > 200 or char_length(unit) > 40 or target > 1000000000 or progress > 1000000000)
  union all select 11, 'Nothing has been running for more than 30 seconds that could block', not exists (select 1 from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and backend_type = 'client backend' and xact_start < now() - interval '30 seconds')
)
select n, what, case when good then 'ok' else 'NOT OK' end as result from checks order by n;
