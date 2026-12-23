-- =====================================================================
-- The safe way back from 0002 and 0003, if they cause trouble.
-- Removes the limits, the row caps and "delete my account".
--
-- KEEPS the new columns: they hold repeat rules, estimates and goal history
-- that people may have made since. Dropping them would delete that work for
-- good, and the old app simply ignores them, so there is no need to.
-- KEEPS the tightened rights (no TRUNCATE): the app never needed them.
-- =====================================================================
begin;
-- Wait for saves that are under way, then hold new ones back until this is done (well under a second).
-- All tables at once, in this order, so that this and people's saves can't block each other.
-- "lock timeout" or "deadlock detected" means: nothing was changed, simply run the file again.
set local lock_timeout = '10s';
lock table public.active_timers, public.goals, public.study_sessions, public.calendar_events, public.timetable_slots,
  public.tasks, public.subjects, public.user_settings, public.profiles in access exclusive mode;
drop trigger if exists subjects_limit on public.subjects;
drop trigger if exists tasks_limit on public.tasks;
drop trigger if exists timetable_slots_limit on public.timetable_slots;
drop trigger if exists calendar_events_limit on public.calendar_events;
drop trigger if exists study_sessions_limit on public.study_sessions;
drop trigger if exists goals_limit on public.goals;
drop function if exists public.limit_rows();
alter table public.subjects drop constraint if exists subjects_sizes;
alter table public.tasks drop constraint if exists tasks_sizes;
alter table public.timetable_slots drop constraint if exists timetable_slots_sizes;
alter table public.calendar_events drop constraint if exists calendar_events_sizes, drop constraint if exists calendar_events_times;
alter table public.study_sessions drop constraint if exists study_sessions_sizes;
alter table public.goals drop constraint if exists goals_sizes;
drop function if exists public.delete_my_account();
commit;
notify pgrst, 'reload schema';
