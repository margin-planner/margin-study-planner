-- =====================================================================
-- The safe way back from 0004 (run this BEFORE 0002_0003_safe.sql if you undo both).
-- Loses no data. Margin 2.0 keeps working without sync_state(): it then
-- downloads everything on each visit instead of only the changes.
-- KEPT on purpose: the explicit rights, and "a record can't change its owner".
-- =====================================================================
begin;
-- Wait for saves that are under way, then hold new ones back until this is done (well under a second).
-- All tables at once, in this order, so that this and people's saves can't block each other.
-- "lock timeout" or "deadlock detected" means: nothing was changed, simply run the file again.
set local lock_timeout = '10s';
lock table public.active_timers, public.goals, public.study_sessions, public.calendar_events, public.timetable_slots,
  public.tasks, public.subjects, public.user_settings, public.profiles in access exclusive mode;
drop function if exists public.sync_state();
drop index if exists public.subjects_sync_idx, public.tasks_sync_idx, public.timetable_slots_sync_idx,
  public.calendar_events_sync_idx, public.study_sessions_sync_idx, public.goals_sync_idx;
commit;
notify pgrst, 'reload schema';
