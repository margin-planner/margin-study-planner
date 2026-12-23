# The second Supabase project

**Planned, not created.** Creating it needs the owner's approval. It can't touch the live project: it has its own address, keys and database.

## What it is for, one after the other
1. **Rehearsal of the migrations** on real Supabase: `0001` to `0004`, then `after_migrations.sql`.
2. **Practice restore** of the first real backup, while it is empty. From then on it holds real people's data: finish the check the same day, then **delete the project**.
3. A fresh one for **phones and emails**, test accounts only. It can stay for later releases.

## Settings
| | Value | Why |
|---|---|---|
| Organisation | The one of the live project | Same owners |
| Name | `margin-restore-check`, later `margin-test` | Nobody can take it for the live one |
| Plan | Free, 0 $ | 2 active projects are allowed, paused ones don't count, 500 MB (supabase.com/pricing, 23 December 2026). **If the owner already has two active ones, one must be paused, or it costs from 25 $ a month: then stop and ask** |
| Region | The same as the live project (Settings → General) | Comparable speed, the same data protection rules |
| Postgres | 17 | As live (17.12) |
| Database password | New, in the password manager | Never the live one |
| Data API | On, schema `public` | As live |
| "Automatically expose new tables", automatic RLS | As offered; the migrations set every right themselves | `after_migrations.sql` proves the result |
| Extensions | None to add | The migrations use only what Postgres 17 has |
| Sign-in | Email only, "Confirm email" on, code 6 digits, 600 seconds | As live is meant to be |
| Address list | The preview's address | Not the live one |
| Email | Built in: team members only, 2 an hour. Own sender when P8 is tried | Enough for 1 and 2 |

## Steps
1. Create it with these settings. Wait until it says it is ready.
2. SQL Editor: `0001`, `0002`, `0003`, `0004`, each as a whole. Then `after_migrations.sql`: 15 times `ok`.
3. **Restore:** a private file `margin-restore.env` with `RESTORE_DATABASE_URL` (this project, session pooler), `BACKUP_CA_FILE` (this project's certificate), `BACKUP_PASSPHRASE` (the one of the backup). **Not** `BACKUP_DATABASE_URL`.
   `node --env-file=... scripts/backup.mjs restore "FILE"`
4. Check the result, below. Then delete the project and the env file.

## Has the restore worked?
| | How | Expected |
|---|---|---|
| Every value | The tool compares by itself | "Every table is identical to the backup." |
| Number of rows | `inspect.sql` here and on the live project | The same as at the time of the backup |
| Links, indexes, rules, rights | `after_migrations.sql` | 15 times `ok` |
| Sign-in | A local copy of Margin with this project's address and publishable key in `.env.local`, sign in as yourself (you are in the team) | A code arrives, your planner is there |
| Separation | Sign in with a second address of the team | Nothing of the first is visible |
| Working on | Add, change, delete a task, reload | Kept |

**Never:** put this project's keys into Vercel's Production, or run a restore against the live project.
