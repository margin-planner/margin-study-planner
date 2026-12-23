# Backup and recovery

Supabase's free plan has **no backups**. `scripts/backup.mjs` makes our own. **It is ready and tested, but not running yet:** it needs the database password, which only you may enter.

**Margin has no backup until step 4 below has been done and a practice restore has succeeded.** A tool is not a backup.

| Goal | Value |
|---|---|
| At most this much lost (RPO) | 24 hours, with one backup a day |
| Working again within (RTO) | 2 hours: new project, migrations, restore, new keys on Vercel. The restore itself took seconds in tests |

## Who, where, when
| Question | Answer |
|---|---|
| Where are the files? | In a folder that is copied off the PC (OneDrive or similar), encrypted. Better also a second place, once a month. Never GitHub |
| Who can open them? | Whoever has the file **and** the passphrase. Two people should have the passphrase, each in a password manager |
| How is the passphrase kept? | Never next to the files, never in a chat. Lost means all files are worthless |
| How often? | Daily, 30 are kept. Always one more right before a migration |
| How do we know it works? | `create` checks itself; `status` weekly; `drill` monthly; one restore into real Supabase before the release |
| Where is it written down? | The table in [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md); after an incident as in [INCIDENT_RECOVERY.md](INCIDENT_RECOVERY.md) |

## What it does
Reads all tables in one read-only snapshot, so records always fit together, compresses and encrypts them (AES-256-GCM, key from your passphrase), and opens the
finished file again to check every table's checksum before giving it its name. Password hashes and tokens are left out: people simply ask for a new code.

## The short way
`powershell -ExecutionPolicy Bypass -File scripts\setup-backup.ps1` asks for everything, makes the first backup, tries it out and offers the daily task. What you type isn't shown and stays in one file only your Windows account can open.
Have ready: steps 1 and 2 below. Tested on 23 December 2026 with an isolated database, also with a password full of special characters; the daily task itself hasn't been tried.

## Is everything in it?
| | In the backup file | Where it comes from after a loss |
|---|---|---|
| All nine tables, every row, original times | Yes | – |
| Accounts: address, id, when confirmed, sign-in method | Yes | – |
| Codes, tokens, password hashes | No, on purpose | People ask for a new code |
| Tables, rules, rights, functions, triggers, indexes | No | `supabase/migrations/` in Git, run first; `after_migrations.sql` proves them |
| Sign-in and email settings, address list | No | By hand from [EMAIL.md](EMAIL.md) |
| Variables, headers | No | Vercel; `vercel.json` in Git |

## Set up once
1. Supabase → **Connect → Session pooler**: copy the address. Database → Settings → SSL: download the certificate.
2. Choose a passphrase of at least 16 characters and keep it in a password manager. **Without it the files are worthless.** Don't keep it next to them.
3. A private file outside this folder, for example `C:\Users\YOU\margin-backup.env`, readable only by you:
   ```
   BACKUP_DATABASE_URL='postgresql://postgres.PROJECT:PASSWORD@HOST:5432/postgres'
   BACKUP_CA_FILE='C:\Users\YOU\prod-ca.crt'
   BACKUP_PASSPHRASE='...'
   ```
   Keep the quotes (without them everything after a `#` is lost), and don't use `'` in the passphrase. In the address, special characters of the password must be written as codes: `@` is `%40`, `#` is `%23`, `/` is `%2F`, `%` is `%25`.
   Easier: a database password of only letters and digits. Use port 5432 (session), not 6543.
4. Try it, into a folder that is copied off this PC (OneDrive is fine, the files are encrypted):
   ```
   node --env-file=C:\Users\YOU\margin-backup.env scripts/backup.mjs create "C:\Users\YOU\OneDrive\MarginBackups" --keep 30
   ```
5. Every day: Windows Task Scheduler → Create Task → daily, "Run task as soon as possible after a scheduled start is missed", action `node` with the arguments above, "Start in" this folder.
   It only runs while the PC is on.
6. Once a week: `... scripts/backup.mjs status "FOLDER"`. It opens the newest file and says so if it is more than a day old.

Never store backups in this repository or as files of GitHub Actions: the repository is public.

## Check, every month and before every migration
```
node --env-file=... scripts/backup.mjs drill "PATH\margin-....backup"
```
This restores the file into a temporary database in memory and compares every table. It changes nothing.

## When something goes wrong
| What | First | Then |
|---|---|---|
| **One person deleted something by mistake** | "Undo" right after; or their own file (Settings → Data → Import adds what is missing) | `drill` shows whether a backup has it. There is no tool for bringing back one person's records: that is manual work in a copy, never in the live database |
| **Data is damaged or wrong for many** | Stop the cause: Vercel → promote the previous deployment | Make a backup of the damaged state too. Restore the last good one into a **new** project, compare, then switch (below) |
| **Supabase is down or paused** | Paused: dashboard → Restore. Down: status.supabase.com. Margin keeps working offline and sends everything later | Only after days without an end: new project (below) |
| **Database password lost or leaked** | Supabase → Database → Settings → reset it. The site doesn't use it, so nothing breaks | Update the backup's env file |
| **Backup passphrase lost** | Existing files can't be opened by anyone, ever | New passphrase, new backup at once |
| **Publishable key or project changed** | Supabase → API Keys | New value in Vercel, redeploy |
| **A migration failed** | Nothing of it was applied | [MIGRATION_GUIDE.md](MIGRATION_GUIDE.md) |
| **A deployment failed** | Vercel keeps the old one running | [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md), section 8 |

## When the database is lost
1. Stop and think: is it really lost, or is the project only paused (dashboard → Restore)?
2. New Supabase project. Run `0001` to `0004` in order.
3. `RESTORE_DATABASE_URL=...` (the new project) and `scripts/backup.mjs restore FILE`. It refuses a database that already has data, and keeps nothing unless every table is identical.
4. Sign-in and email settings again: [EMAIL.md](EMAIL.md). On Vercel the two new values; in `vercel.json` the new project's address (`connect-src`); then deploy.
5. Everybody has to sign in again. Devices that still have unsent work send it then.

## Proven, and not proven
**Proven** on Postgres 17.12 (`tests/db/backup.test.ts`): 6,300 tasks and all other tables came back identical, including times, special characters and links; people could go on working; a wrong passphrase, a damaged
file and a database in use are refused; a failed restore leaves nothing behind, also when the connection dies in the middle, and the next try works; an interrupted backup never gets a name that looks finished; a backup made while people were saving was consistent; each person had exactly their own records again; files cut off at any point are refused; 300,000 records took 6 seconds to back up (16 MB) and 17 to restore and compare.
The commands of this page were also run word for word on 23 December 2026, against an isolated database in the state of today's live one (`0001` only): create, status, verify, drill, restore into an empty database with all migrations, a second restore (refused), a wrong passphrase and a cut-off file (refused).
**Not proven:** a restore into a real Supabase project. Its sign-in tables have more columns than our imitation. Do it once before launch:
1. New free project (the plan limits how many can be active). Run `0001` to `0004`, then `supabase/checks/after_migrations.sql`: all `ok`.
2. In a second private env file: `RESTORE_DATABASE_URL` (the **new** project's address), its `BACKUP_CA_FILE` and the same `BACKUP_PASSPHRASE`. Not `BACKUP_DATABASE_URL`, so the two can't be mixed up.
3. `node --env-file=... scripts/backup.mjs restore "FILE"`. Expected: "Every table is identical to the backup." A project with data in it is refused.
4. Sign in there as yourself (you are in the team, so the code arrives) with a local copy of Margin, and compare.
5. **Delete that project:** it holds real people's data.
