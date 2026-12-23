# Database architecture

Margin has no server of its own. The app in the browser talks to Supabase: Auth for signing in, and a Data API in front of
Postgres 17. For signed-in people **Postgres is the source of truth**; the browser keeps a working copy.

```
 browser ──(person's own token)──> Supabase Data API ──> Postgres 17
   │  working copy + unsent changes                        ├─ auth.users (Supabase's own)
   └─ guest data (never sent without asking)               └─ public: 9 tables, Row Level Security
```

## Tables
```
 auth.users ─1:1─ profiles            display name
            ─1:1─ user_settings       preferences
            ─1:1─ active_timers ──> study_sessions   (deleted with its session)
            ─1:n─ subjects <──── tasks, timetable_slots, calendar_events, study_sessions, goals
```
- Deleting an account removes all its rows (`on delete cascade`). Deleting a subject keeps its records and clears the link.
- Links are checked together with the owner: `(subject_id, user_id)` must exist in `subjects`. Nobody can link to another person's subject.
- Priorities, categories and kinds are fixed lists, checked by the database. **Notes** are a field of tasks, events and sessions.
  Margin has **no subtasks**, so there is no table for them.

## Where every piece of a person's data is
| Data | Table | Only on the device |
|---|---|---|
| Subjects, tasks (notes, category, priority, repeat, estimate), timetable, calendar, goals with history, study sessions | one table each | working copy |
| Running timer | `active_timers` | working copy |
| Name, theme, week start, hours, goals per day, reminder settings | `profiles`, `user_settings` | working copy |
| "Welcome was shown", "reminder was shown", which session the quick timer made | – | yes: means nothing on another device |
| The other version of a record while a conflict is unanswered | – | **yes**, until the person chooses. Signing out warns about it |

## Versions and times
`updated_at` is the version of a record. Since `0004` the server sets it, on every insert and update, from its own clock and
always higher than before. An edit names the version it was made from; if the record has moved on, nothing is written. `created_at` can't be changed or lie in the future.

## Several tables at once
What must happen together happens in one statement in the database: an account with its profile and settings (trigger), deleting
an account, deleting a subject and clearing its links. Everything else is one record at a time, which is why no other transactions are needed.

## Limits
Text sizes, times and numbers are checked by constraints (`0002`), and each person has a maximum number of rows per table
(200 subjects, 1,000 slots, 2,000 goals, 20,000 of each other kind), also when two devices save at the same moment (`0004`).

## Speed, measured
Real Postgres 17.12 on a normal PC, `tests/speed/database.mjs`, 21 December 2026. Without internet delay, which in practice is much larger.

| | first page (1,000 rows) | what changed | `sync_state()` | save an edit |
|---|---|---|---|---|
| 1,000 people, 400,000 records, before 0004 | 3.9 ms | 1.5 ms | – | 1.9 ms |
| the same with 0004 | 2.9 ms | 0.9 ms | 2.6 ms | 1.6 ms |
| one person with 24,000 records | 9.6 ms | 0.9 ms | 4.8 ms | 1.9 ms |
| 4,000 people, 1.6 million records | 3.1 ms | 1.0 ms | 2.7 ms | 1.8 ms |

The same with a typical person (100 records) while the total grows:

| Records in total | what changed | `sync_state()` | add | edit | delete |
|---|---|---|---|---|---|
| 1,000 | 1.2 ms | 3.0 ms | 1.7 ms | 1.7 ms | 1.5 ms |
| 10,000 | 0.9 ms | 2.7 ms | 1.3 ms | 1.4 ms | 1.4 ms |
| 100,000 | 1.0 ms | 2.6 ms | 1.3 ms | 1.6 ms | 1.2 ms |
| 400,000 | 0.6 ms | 1.9 ms | 1.4 ms | 1.6 ms | 1.2 ms |

About 900 to 1,800 requests a second with 10 or 30 connections. With one question a minute per open planner that is far more than Margin needs;
Supabase's free machine is smaller than this PC, so expect less there. The six `*_sync_idx` indexes are what "what changed" uses. The older indexes on dates and
subjects are hardly used now that the app filters on the device; they are small and were kept, because dropping them gains nothing.

Connections: the browser uses the Data API over HTTPS, which shares a small pool. Margin opens no database connections itself.
