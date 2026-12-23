-- =====================================================================
-- Margin 2.0, migration 0004: server-kept versions, explicit rights, small syncs
-- STATUS: PREPARED, NOT APPLIED to the live project. Tested on Postgres 17.12.
--
-- Changes no existing row and removes no data. The app that is live today
-- keeps working. Apply after 0002 and 0003, before deploying Margin 2.0.
-- =====================================================================
begin;
-- Wait for saves that are under way, then hold new ones back until this is done (well under a second).
-- All tables at once, in this order, so that this and people's saves can't block each other.
-- "lock timeout" or "deadlock detected" means: nothing was changed, simply run the file again.
set local lock_timeout = '10s';
lock table public.active_timers, public.goals, public.study_sessions, public.calendar_events, public.timetable_slots,
  public.tasks, public.subjects, public.user_settings, public.profiles in access exclusive mode;

-- 1. The server decides who owns a row and which version it is ----------
-- updated_at is the version number of a record: an edit is only accepted for
-- the version it was made from. So it must come from the server's clock (a
-- device's clock can be wrong) and must rise with every change.
create or replace function public.guard_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := clock_timestamp();
    if tg_nargs > 0 then                                  -- planner records: kept from guest days, but never from the future
      new.created_at := least(coalesce(new.created_at, now()), now());
    end if;
    return new;
  end if;
  if tg_nargs > 0 then
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id then
      raise exception 'a record cannot change its id or owner' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;
revoke execute on function public.guard_row() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals'] loop
    execute format('drop trigger %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.guard_row(''record'')', t || '_guard', t);
  end loop;
  foreach t in array array['profiles', 'user_settings', 'active_timers'] loop
    execute format('drop trigger %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.guard_row()', t || '_guard', t);
  end loop;
end;
$$;

-- 2. The cap on rows also holds when two devices save at the same moment --
-- (0002 counted without waiting for the other one.)
create or replace function public.limit_rows()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  most constant integer := tg_argv[0]::integer;
  me constant uuid := auth.uid();
  have bigint;
begin
  if me is null then
    return null;                                          -- maintenance (e.g. restoring a backup), not a person
  end if;
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || me::text, 0));
  execute format('select count(*) from (select 1 from public.%I where user_id = $1 limit %s) x', tg_table_name, most + 1) into have using me;
  if have > most then
    raise exception 'row limit reached' using errcode = '54000';
  end if;
  return null;
end;
$$;
revoke execute on function public.limit_rows() from public, anon, authenticated;

-- 3. Rights: nothing for anyone, then exactly what the app uses ----------
-- Until now they came from the project's defaults. Row Level Security (0001)
-- stays the rule for WHICH rows; this is WHAT may be done at all.
revoke all on
  public.profiles, public.user_settings, public.subjects, public.tasks, public.timetable_slots,
  public.calendar_events, public.study_sessions, public.goals, public.active_timers
  from public, anon, authenticated, service_role;

grant select, insert, update, delete on
  public.subjects, public.tasks, public.timetable_slots, public.calendar_events,
  public.study_sessions, public.goals, public.active_timers to authenticated;
grant select on public.profiles, public.user_settings to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (theme, motion, density, week_starts_on, time_format, day_start_hour, day_end_hour, daily_study_goal_minutes,
              default_session_minutes, notify_deadlines, notify_sessions, notify_daily_summary, reminder_lead_minutes, sample_data_loaded)
  on public.user_settings to authenticated;
-- service_role gets nothing: Margin has no server and never uses that key.
revoke execute on function public.set_updated_at() from public, anon, authenticated;   -- (no longer used)

-- 4. "Has anything changed?" in one small answer ------------------------
-- Runs as the person who asks, so Row Level Security applies. With it a
-- device downloads only what changed since its last visit.
create index subjects_sync_idx        on public.subjects        (user_id, updated_at);
create index tasks_sync_idx           on public.tasks           (user_id, updated_at);
create index timetable_slots_sync_idx on public.timetable_slots (user_id, updated_at);
create index calendar_events_sync_idx on public.calendar_events (user_id, updated_at);
create index study_sessions_sync_idx  on public.study_sessions  (user_id, updated_at);
create index goals_sync_idx           on public.goals           (user_id, updated_at);

create or replace function public.sync_state()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'now', clock_timestamp(),
    'subjects',        (select jsonb_build_array(count(*), max(updated_at)) from public.subjects        where user_id = (select auth.uid())),
    'timetable_slots', (select jsonb_build_array(count(*), max(updated_at)) from public.timetable_slots where user_id = (select auth.uid())),
    'tasks',           (select jsonb_build_array(count(*), max(updated_at)) from public.tasks           where user_id = (select auth.uid())),
    'calendar_events', (select jsonb_build_array(count(*), max(updated_at)) from public.calendar_events where user_id = (select auth.uid())),
    'study_sessions',  (select jsonb_build_array(count(*), max(updated_at)) from public.study_sessions  where user_id = (select auth.uid())),
    'goals',           (select jsonb_build_array(count(*), max(updated_at)) from public.goals           where user_id = (select auth.uid())),
    'settings', (select p.updated_at::text || '/' || s.updated_at::text from public.profiles p join public.user_settings s on s.user_id = p.id where p.id = (select auth.uid())),
    'timer',    (select updated_at::text from public.active_timers where user_id = (select auth.uid()))
  );
$$;
revoke execute on function public.sync_state() from public, anon;
grant execute on function public.sync_state() to authenticated;

commit;
notify pgrst, 'reload schema';

-- ROLLBACK: supabase/rollback/0004_safe.sql
