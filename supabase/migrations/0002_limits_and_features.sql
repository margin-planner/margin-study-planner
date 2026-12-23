-- =====================================================================
-- Margin 2.0, migration 0002: new fields and limits
-- STATUS: PREPARED, NOT APPLIED to the live project. Tested locally only.
--
-- Safe with the app that is live today: it only adds optional columns and
-- limits that the current app already stays within. Apply this BEFORE
-- deploying Margin 2.0. Nothing is deleted or rewritten.
--
-- Limits are added as NOT VALID: they apply to everything saved from now
-- on, without failing because of an old row. No RLS policy changes.
-- =====================================================================
begin;
-- Wait for saves that are under way, then hold new ones back until this is done (well under a second).
-- All tables at once, in this order, so that this and people's saves can't block each other.
-- "lock timeout" or "deadlock detected" means: nothing was changed, simply run the file again.
set local lock_timeout = '10s';
lock table public.active_timers, public.goals, public.study_sessions, public.calendar_events, public.timetable_slots,
  public.tasks, public.subjects, public.user_settings, public.profiles in access exclusive mode;

-- 1. New optional fields ------------------------------------------------
alter table public.subjects add column if not exists importance smallint check (importance in (1, 2, 3));

alter table public.tasks
  add column if not exists estimate_minutes integer check (estimate_minutes between 1 and 6000),
  add column if not exists repeat           text    check (repeat ~ '^(day|month):[1-9][0-9]?$|^week:[1-9][0-9]?:[0-6](,[0-6]){0,6}$'),
  add column if not exists repeat_until     date,
  add column if not exists series_id        uuid;

alter table public.goals
  add column if not exists period_start date,
  add column if not exists history      jsonb check (jsonb_typeof(history) = 'array' and jsonb_array_length(history) <= 60 and pg_column_size(history) <= 16384);

-- 2. Size limits (the same numbers as src/services/validate.ts) ----------
alter table public.subjects
  add constraint subjects_sizes check (char_length(coalesce(code, '')) <= 40 and char_length(coalesce(description, '')) <= 2000 and weekly_target_minutes <= 10080) not valid;
alter table public.tasks
  add constraint tasks_sizes check (char_length(title) <= 200 and char_length(coalesce(notes, '')) <= 10000) not valid;
alter table public.timetable_slots
  add constraint timetable_slots_sizes check (char_length(title) <= 200 and char_length(coalesce(location, '')) <= 200) not valid;
alter table public.calendar_events
  add constraint calendar_events_sizes check (char_length(title) <= 200 and char_length(coalesce(location, '')) <= 200 and char_length(coalesce(notes, '')) <= 10000) not valid,
  add constraint calendar_events_times check (all_day or (start_time is not null and end_time is not null)) not valid;
alter table public.study_sessions
  add constraint study_sessions_sizes check (char_length(title) <= 200 and char_length(coalesce(notes, '')) <= 10000 and planned_minutes <= 1440 and actual_seconds <= 604800) not valid;
alter table public.goals
  add constraint goals_sizes check (char_length(title) <= 200 and char_length(unit) <= 40 and target <= 1000000000 and progress <= 1000000000) not valid;

-- 3. At most this many rows per person and table -------------------------
-- Runs once per statement, as the person who saves, so RLS already limits
-- the count to their own rows. A full account can still edit and delete.
create or replace function public.limit_rows()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  most constant integer := tg_argv[0]::integer;
  have bigint;
begin
  execute format('select count(*) from (select 1 from public.%I where user_id = auth.uid() limit %s) x', tg_table_name, most + 1) into have;
  if have > most then
    raise exception 'row limit reached' using errcode = '54000';
  end if;
  return null;
end;
$$;
revoke execute on function public.limit_rows() from public, anon;

create trigger subjects_limit        after insert on public.subjects        for each statement execute function public.limit_rows('200');
create trigger tasks_limit           after insert on public.tasks           for each statement execute function public.limit_rows('20000');
create trigger timetable_slots_limit after insert on public.timetable_slots for each statement execute function public.limit_rows('1000');
create trigger calendar_events_limit after insert on public.calendar_events for each statement execute function public.limit_rows('20000');
create trigger study_sessions_limit  after insert on public.study_sessions  for each statement execute function public.limit_rows('20000');
create trigger goals_limit           after insert on public.goals           for each statement execute function public.limit_rows('2000');

-- 4. Rights nobody signed in needs (RLS doesn't cover TRUNCATE) -----------
revoke truncate, references, trigger on
  public.profiles, public.user_settings, public.subjects, public.tasks, public.timetable_slots,
  public.calendar_events, public.study_sessions, public.goals, public.active_timers from authenticated;

commit;

-- After applying: tell the API about the new columns.
notify pgrst, 'reload schema';

-- =====================================================================
-- ROLLBACK (reference only). Loses the data in the new columns:
--   drop trigger subjects_limit on public.subjects;  (and the other *_limit triggers)
--   drop function public.limit_rows();
--   alter table public.subjects drop constraint subjects_sizes, drop column importance;
--   alter table public.tasks drop constraint tasks_sizes, drop column estimate_minutes, drop column repeat, drop column repeat_until, drop column series_id;
--   alter table public.timetable_slots drop constraint timetable_slots_sizes;
--   alter table public.calendar_events drop constraint calendar_events_sizes, drop constraint calendar_events_times;
--   alter table public.study_sessions drop constraint study_sessions_sizes;
--   alter table public.goals drop constraint goals_sizes, drop column period_start, drop column history;
-- =====================================================================
