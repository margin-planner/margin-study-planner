# Migration guide

## State of the live project (read-only check, 21 December 2026)
Postgres 17.12, identical to `0001_initial_schema.sql` (every checksum of `supabase/checks/inspect.sql`). 3 accounts with data, 0 rows over the new limits.
**`0002`, `0003` and `0004` are not applied.** There is no `0000` in this project. (`rls_auto_enable` is Supabase's own function.)

| File | Does | Existing data |
|---|---|---|
| `0002` | Optional columns, size limits, a cap on rows | Unchanged |
| `0003` | `delete_my_account()` | Unchanged |
| `0004` | Server-kept versions, fixed ownership, explicit rights, `sync_state()`, six indexes | Unchanged |

## Rehearsed
On real **Postgres 17.12** and on an in-memory 17.5, with three accounts and about 6,000 rows (`tests/db/rehearsal.test.ts`):
every value identical afterwards; a failure or a lost connection in the middle leaves everything as it was, and a second try works; running a file twice
is refused without damage; people saving non-stop during all three lose nothing; the website that is live today keeps working.
Only the live run itself can prove the live project.

## Apply (about 10 minutes)
In this order, **before** Margin 2.0 is deployed.
1. Backup and practice restore: [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).
   Best also: rehearse `0001` to `0004` in a second, empty Supabase project first.
2. SQL Editor: run `supabase/checks/before_migrations.sql`: all 11 lines must say `ok`. If one doesn't, stop. Then `inspect.sql`, and keep the result.
3. Run the whole of `0002`, then `0003`, then `0004`. Each is one transaction. "deadlock detected" or "lock timeout" means nothing was changed: run the file again.
4. Run `supabase/checks/after_migrations.sql`: all 15 lines must say `ok`. Then `inspect.sql` again: `rows` and `policies` as before (rows may have grown).
5. On the live site: sign in, add a task, reload, delete it, undo.

If `0004` was run before `0002` by mistake: run `0002`, `0003`, and then only part 2 (`limit_rows`) of `0004` again.

**Exactly:** Supabase → SQL Editor → New query → open the file on GitHub, "Copy raw file", paste **all** of it, Run. Expected: "Success. No rows returned" for each of the three. One file per query, nothing selected with the mouse
(Supabase runs only the selection). "already exists" means it was applied before: don't go on, run `after_migrations.sql` and look.

| Reviewed again, 23 December 2026 | |
|---|---|
| Destroys anything? | No `drop table`, `drop column`, `truncate` or `delete` that runs by itself. `0004` replaces nine triggers. The only `delete` is inside `delete_my_account()`, for the caller's own account |
| Changes existing rows? | None |
| Stops the site? | Saving waits for well under a second per file; after 10 seconds without a lock the file gives up and changes nothing |
| Fits today's site? | Yes, tested: the old app works with all three applied, and 2.0 works before `0004` too |
| Way back | `0004_safe.sql`, `0002_0003_safe.sql`; both tested, lose nothing |

## Go back
`supabase/rollback/0004_safe.sql`, and if needed then `0002_0003_safe.sql`. They remove what could cause trouble and keep the new columns, the tightened rights
and fixed ownership. Dropping the columns would delete repeat rules, estimates and goal history for good, and helps nobody: the old app ignores them.
No script brings back a deleted account; only a backup does.

## New migrations
A new numbered file; never edit an applied one. Start with the lock block of `0004`. New tables: security on, own-row policies, explicit rights, `guard_row`,
the cap, an index on `(user_id, updated_at)`, and a line in `sync_state()`, `src/services/mappers.ts` and `scripts/backup.mjs`. Then `npm test`.
