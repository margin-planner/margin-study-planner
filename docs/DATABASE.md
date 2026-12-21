# Database: state, migrations and backups

## State (read-only check of the live project, 21 December 2026)
Postgres 17.12. Tables, columns, constraints, indexes, policies, functions and triggers are **identical** to
`0001_initial_schema.sql`: every checksum from `supabase/checks/inspect.sql` matches. `0002` and `0003` are **not applied**.
There are 3 accounts with real data, and no row is over the new limits. (One extra function, `rls_auto_enable`, comes from Supabase.)

There is no `0000` migration in this project.

## What 0002 and 0003 do
| | Changes | Risk to existing data |
|---|---|---|
| `0002` | Adds optional columns, size limits, a cap on rows per person; takes away the unused TRUNCATE right | None is changed or removed. A row over a limit would stay readable but could not be edited: there are 0 |
| `0003` | Adds `delete_my_account()` | None by itself. It deletes only the caller, only after a sign-in in the last 15 minutes |

Rehearsed in `tests/db/rehearsal.test.ts` on three accounts with about 6,000 rows: every existing value is identical
afterwards, a run that fails half-way leaves nothing behind, and a second run stops with "already exists" and changes nothing.
The rehearsal uses an in-memory Postgres 19, not Supabase's 17.12. The features used exist in both, but only the live run proves it there.

## Apply them (about 5 minutes)
Do this **before** deploying Margin 2.0. The version that is live today keeps working with them.
1. Make a backup (below).
2. SQL Editor: run `supabase/checks/inspect.sql` and keep the result. All numbers under `over_new_limits` must be 0. If not, stop.
3. Run the whole of `0002_limits_and_features.sql`. Then the whole of `0003_delete_account.sql`.
4. Run `inspect.sql` again. `rows` and `policies` must be the same as before; `functions` must now list `limit_rows` and
   `delete_my_account` with `anon_can_run: false`; `grants` must no longer contain TRUNCATE.
5. On the live site, sign in, add a task, reload.

Each file is one transaction: if anything fails, nothing of it is applied. `0002` briefly locks the tables (well under a second at this size).

## Going back
Run `supabase/rollback/0002_0003_safe.sql`. It removes the limits and the delete function, and **keeps the new columns**.
A "full" rollback that drops them would permanently delete repeat rules, estimates and goal history made since. There
is no reason to: the old app ignores them.
**No script brings back an account that somebody deleted.** Only a backup does.

## Backups
The free plan has **no backups**: if data is lost, Supabase can't restore it. It also pauses a project after about a week without use.

- **Before every migration, and weekly once there are real users.** Install the Supabase CLI, then with the connection
  string from **Connect → Session pooler** (it holds the database password: never save it in this folder):
  ```
  supabase db dump --db-url "CONNECTION_STRING" --data-only --schema public,auth -f margin-data.sql
  ```
  The file has everybody's email addresses and planners. Keep it encrypted, outside this repository, and delete old ones.
- **To restore:** create a new Supabase project, run the migrations in order, load the file there and check it. Only then
  point the site at it. Practise this once before launch: a backup that was never restored is a hope, not a backup.
- **People's own backups:** Settings → Data → Download. The Pro plan adds daily backups kept for 7 days.
