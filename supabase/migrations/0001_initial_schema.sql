-- =====================================================================
-- Margin: initial database schema (Supabase / PostgreSQL 15+)
-- ---------------------------------------------------------------------
-- STATUS: APPLIED to the live project in December 2026. Do not edit; add a new file instead.
--
-- What it creates (9 tables, all in the "public" schema):
--   profiles, user_settings, subjects, tasks, timetable_slots,
--   calendar_events, study_sessions, goals, active_timers
--
-- Security: Row Level Security (RLS) is switched on for every table, and
-- every policy only lets a signed-in user touch rows they own.
--
-- Requires PostgreSQL 15+ (Supabase uses 15 or 17) for
-- "ON DELETE SET NULL (column)" on the composite subject links.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Helper: keep updated_at current on every UPDATE
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- =====================================================================
-- 1. profiles: one row per user (display name)
-- =====================================================================
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.profiles is 'One row per user. Email/password live in auth.users, not here.';


-- =====================================================================
-- 2. user_settings: one row per user (preferences)
-- =====================================================================
create table public.user_settings (
  user_id                  uuid primary key references auth.users (id) on delete cascade,
  theme                    text     not null default 'light'       check (theme in ('light', 'dark', 'system')),
  motion                   text     not null default 'system'      check (motion in ('system', 'full', 'reduced')),
  density                  text     not null default 'comfortable' check (density in ('comfortable', 'compact')),
  week_starts_on           smallint not null default 1             check (week_starts_on in (0, 1)),
  time_format              text     not null default '12h'         check (time_format in ('12h', '24h')),
  day_start_hour           smallint not null default 7             check (day_start_hour between 0 and 23),
  day_end_hour             smallint not null default 22            check (day_end_hour between 1 and 24),
  daily_study_goal_minutes integer  not null default 180           check (daily_study_goal_minutes > 0),
  default_session_minutes  integer  not null default 50            check (default_session_minutes > 0),
  notify_deadlines         boolean  not null default true,
  notify_sessions          boolean  not null default true,
  notify_daily_summary     boolean  not null default false,
  reminder_lead_minutes    integer  not null default 30            check (reminder_lead_minutes >= 0),
  sample_data_loaded       boolean  not null default false,
  updated_at               timestamptz not null default now(),
  constraint user_settings_day_hours check (day_end_hour > day_start_hour)
);


-- =====================================================================
-- 3. subjects
-- =====================================================================
create table public.subjects (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin                text not null default 'user' check (origin in ('sample', 'user')),
  name                  text not null check (char_length(btrim(name)) between 1 and 80),
  code                  text,
  description           text,
  color                 text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  weekly_target_minutes integer not null default 0 check (weekly_target_minutes >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- lets other tables link to a subject AND prove it belongs to the same user
  constraint subjects_id_user_key unique (id, user_id)
);
-- one subject name per user, ignoring capital letters (matches the form's duplicate check)
create unique index subjects_user_name_key on public.subjects (user_id, lower(btrim(name)));


-- =====================================================================
-- 4. tasks
-- =====================================================================
create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin       text not null default 'user' check (origin in ('sample', 'user')),
  title        text not null check (char_length(btrim(title)) > 0),
  notes        text,
  subject_id   uuid,
  priority     text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  category     text not null default 'assignment' check (category in ('assignment', 'reading', 'revision', 'project', 'exam-prep', 'admin')),
  due_date     date,
  due_time     time,
  completed    boolean not null default false,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- the subject must belong to the same user; deleting it only clears subject_id
  constraint tasks_subject_fkey foreign key (subject_id, user_id)
    references public.subjects (id, user_id) on delete set null (subject_id)
);


-- =====================================================================
-- 5. timetable_slots: recurring weekly blocks
-- =====================================================================
create table public.timetable_slots (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin     text not null default 'user' check (origin in ('sample', 'user')),
  title      text not null check (char_length(btrim(title)) > 0),
  subject_id uuid,
  kind       text not null default 'class' check (kind in ('class', 'study', 'lab', 'tutorial')),
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = Sunday … 6 = Saturday
  start_time time not null,
  end_time   time not null,
  location   text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timetable_slots_time_order check (end_time > start_time),
  constraint timetable_slots_subject_fkey foreign key (subject_id, user_id)
    references public.subjects (id, user_id) on delete set null (subject_id)
);


-- =====================================================================
-- 6. calendar_events
-- =====================================================================
create table public.calendar_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin     text not null default 'user' check (origin in ('sample', 'user')),
  title      text not null check (char_length(btrim(title)) > 0),
  type       text not null default 'event' check (type in ('exam', 'assignment', 'study', 'event')),
  event_date date not null,
  all_day    boolean not null default false,
  start_time time,
  end_time   time,
  subject_id uuid,
  location   text,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_time_order check (start_time is null or end_time is null or end_time > start_time),
  constraint calendar_events_subject_fkey foreign key (subject_id, user_id)
    references public.subjects (id, user_id) on delete set null (subject_id)
);


-- =====================================================================
-- 7. study_sessions
-- =====================================================================
create table public.study_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin          text not null default 'user' check (origin in ('sample', 'user')),
  title           text not null check (char_length(btrim(title)) > 0),
  subject_id      uuid,
  session_date    date not null,
  start_time      time,
  planned_minutes integer not null check (planned_minutes > 0),
  actual_seconds  integer not null default 0 check (actual_seconds >= 0),
  status          text not null default 'planned' check (status in ('planned', 'completed')),
  completed_at    timestamptz,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint study_sessions_id_user_key unique (id, user_id),   -- lets active_timers prove ownership
  constraint study_sessions_subject_fkey foreign key (subject_id, user_id)
    references public.subjects (id, user_id) on delete set null (subject_id)
);


-- =====================================================================
-- 8. goals
-- =====================================================================
create table public.goals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origin       text not null default 'user' check (origin in ('sample', 'user')),
  title        text not null check (char_length(btrim(title)) > 0),
  period       text not null default 'weekly' check (period in ('daily', 'weekly', 'long-term')),
  target       numeric(12, 2) not null check (target > 0),
  progress     numeric(12, 2) not null default 0 check (progress >= 0),
  unit         text not null default '',
  due_date     date,
  subject_id   uuid,
  completed    boolean not null default false,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint goals_subject_fkey foreign key (subject_id, user_id)
    references public.subjects (id, user_id) on delete set null (subject_id)
);


-- =====================================================================
-- 9. active_timers: at most one per user
-- =====================================================================
create table public.active_timers (
  user_id             uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  session_id          uuid not null,
  running             boolean not null default true,
  started_at          timestamptz,           -- null while paused
  accumulated_seconds integer not null default 0 check (accumulated_seconds >= 0),
  updated_at          timestamptz not null default now(),
  -- the session must belong to the same user; deleting the session clears the timer
  constraint active_timers_session_fkey foreign key (session_id, user_id)
    references public.study_sessions (id, user_id) on delete cascade
);


-- =====================================================================
-- 10. Indexes (lookup shortcuts for the screens' common queries)
-- =====================================================================
create index subjects_user_idx         on public.subjects (user_id);
create index tasks_user_due_idx        on public.tasks (user_id, due_date);
create index tasks_subject_idx         on public.tasks (subject_id);
create index timetable_user_day_idx    on public.timetable_slots (user_id, weekday, start_time);
create index timetable_subject_idx     on public.timetable_slots (subject_id);
create index events_user_date_idx      on public.calendar_events (user_id, event_date);
create index events_subject_idx        on public.calendar_events (subject_id);
create index sessions_user_date_idx    on public.study_sessions (user_id, session_date);
create index sessions_subject_idx      on public.study_sessions (subject_id);
create index goals_user_idx            on public.goals (user_id, period);
create index goals_subject_idx         on public.goals (subject_id);
create index active_timers_session_idx on public.active_timers (session_id);


-- =====================================================================
-- 11. updated_at triggers
-- =====================================================================
create trigger profiles_updated_at        before update on public.profiles        for each row execute function public.set_updated_at();
create trigger user_settings_updated_at   before update on public.user_settings   for each row execute function public.set_updated_at();
create trigger subjects_updated_at        before update on public.subjects        for each row execute function public.set_updated_at();
create trigger tasks_updated_at           before update on public.tasks           for each row execute function public.set_updated_at();
create trigger timetable_slots_updated_at before update on public.timetable_slots for each row execute function public.set_updated_at();
create trigger calendar_events_updated_at before update on public.calendar_events for each row execute function public.set_updated_at();
create trigger study_sessions_updated_at  before update on public.study_sessions  for each row execute function public.set_updated_at();
create trigger goals_updated_at           before update on public.goals           for each row execute function public.set_updated_at();
create trigger active_timers_updated_at   before update on public.active_timers   for each row execute function public.set_updated_at();


-- =====================================================================
-- 12. Row Level Security
--     "(select auth.uid())" is the signed-in user's ID. Wrapping it in a
--     sub-select lets Postgres compute it once per query (faster).
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.user_settings   enable row level security;
alter table public.subjects        enable row level security;
alter table public.tasks           enable row level security;
alter table public.timetable_slots enable row level security;
alter table public.calendar_events enable row level security;
alter table public.study_sessions  enable row level security;
alter table public.goals           enable row level security;
alter table public.active_timers   enable row level security;

-- Visitors who are not signed in ("anon") get no access at all.
revoke all on public.profiles, public.user_settings, public.subjects, public.tasks, public.timetable_slots,
              public.calendar_events, public.study_sessions, public.goals, public.active_timers from anon;

-- profiles: read and edit your own; rows are created by the sign-up trigger and
-- removed when the account is deleted, so there is no insert/delete policy.
create policy "profiles: read own"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- user_settings: same pattern as profiles.
create policy "user_settings: read own"   on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "user_settings: update own" on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The seven per-user data tables: full read/create/update/delete, own rows only.
-- (Written out per table so each policy is easy to read in the Supabase dashboard.)
create policy "subjects: read own"   on public.subjects for select to authenticated using (user_id = (select auth.uid()));
create policy "subjects: create own" on public.subjects for insert to authenticated with check (user_id = (select auth.uid()));
create policy "subjects: update own" on public.subjects for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "subjects: delete own" on public.subjects for delete to authenticated using (user_id = (select auth.uid()));

create policy "tasks: read own"   on public.tasks for select to authenticated using (user_id = (select auth.uid()));
create policy "tasks: create own" on public.tasks for insert to authenticated with check (user_id = (select auth.uid()));
create policy "tasks: update own" on public.tasks for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tasks: delete own" on public.tasks for delete to authenticated using (user_id = (select auth.uid()));

create policy "timetable_slots: read own"   on public.timetable_slots for select to authenticated using (user_id = (select auth.uid()));
create policy "timetable_slots: create own" on public.timetable_slots for insert to authenticated with check (user_id = (select auth.uid()));
create policy "timetable_slots: update own" on public.timetable_slots for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "timetable_slots: delete own" on public.timetable_slots for delete to authenticated using (user_id = (select auth.uid()));

create policy "calendar_events: read own"   on public.calendar_events for select to authenticated using (user_id = (select auth.uid()));
create policy "calendar_events: create own" on public.calendar_events for insert to authenticated with check (user_id = (select auth.uid()));
create policy "calendar_events: update own" on public.calendar_events for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "calendar_events: delete own" on public.calendar_events for delete to authenticated using (user_id = (select auth.uid()));

create policy "study_sessions: read own"   on public.study_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy "study_sessions: create own" on public.study_sessions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "study_sessions: update own" on public.study_sessions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "study_sessions: delete own" on public.study_sessions for delete to authenticated using (user_id = (select auth.uid()));

create policy "goals: read own"   on public.goals for select to authenticated using (user_id = (select auth.uid()));
create policy "goals: create own" on public.goals for insert to authenticated with check (user_id = (select auth.uid()));
create policy "goals: update own" on public.goals for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "goals: delete own" on public.goals for delete to authenticated using (user_id = (select auth.uid()));

create policy "active_timers: read own"   on public.active_timers for select to authenticated using (user_id = (select auth.uid()));
create policy "active_timers: create own" on public.active_timers for insert to authenticated with check (user_id = (select auth.uid()));
create policy "active_timers: update own" on public.active_timers for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "active_timers: delete own" on public.active_timers for delete to authenticated using (user_id = (select auth.uid()));


-- =====================================================================
-- 13. Sign-up hook: create the profile and settings rows automatically
--     Runs inside the database when Supabase Auth creates a user.
--     "security definer" lets it write the rows even though RLS has no
--     insert policy for profiles/user_settings; search_path is pinned
--     to '' so it cannot be tricked into using look-alike objects.
-- =====================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 40));

  insert into public.user_settings (user_id)
  values (new.id);

  return new;
end;
$$;

-- Only the trigger should ever call this function.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: accounts that already existed before this migration never ran the
-- trigger above, so give them their rows too. Existing rows are left untouched.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;
insert into public.user_settings (user_id) select id from auth.users on conflict (user_id) do nothing;

commit;

-- =====================================================================
-- ROLLBACK (for reference only; NOT part of the migration)
-- To undo everything above, run these lines in the SQL editor:
--
--   drop trigger if exists on_auth_user_created on auth.users;
--   drop function if exists public.handle_new_user();
--   drop table if exists public.active_timers, public.goals, public.study_sessions,
--     public.calendar_events, public.timetable_slots, public.tasks, public.subjects,
--     public.user_settings, public.profiles;
--   drop function if exists public.set_updated_at();
-- =====================================================================
