# Production deployment runbook

For releasing Margin 2.0. **Nothing here has been done.** Do the steps in this order; stop at the first one that doesn't give the expected result.
Never put a key or password in this repository, an issue or a chat.

## 0. Facts
| | |
|---|---|
| Site | Vercel project `margin-study-planner`, https://margin-study-planner-pied.vercel.app. Deploys by itself when `main` changes |
| Database and sign-in | Supabase project `mwipanothchzegtvxvnj` (free plan, Postgres 17.12, no backups, pauses after about a week without use) |
| Settings of the site | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Built into the public files, so only ever the publishable key; the build stops if it is given a secret one. A change needs a new deployment |
| Preview | Every branch on GitHub gets its own address. **It never uses the live database:** built with the live project's values it has no accounts, only guest mode (`src/lib/live.ts`, checked when building and again in the browser). To try accounts there, give Preview a test project (step 5). Branches from before 2.0 don't have this protection |
| Live address | `margin-study-planner-pied.vercel.app` is written in `src/lib/live.ts`. If Vercel ever gives the site another `vercel.app` address, change it there first, or accounts are off on the new one. A domain of your own needs no change |
| Routes, API, server settings | None. Pages are `#` addresses; there is no server code |

## 1. Before anything
- [ ] The commit to release passes all three GitHub checks.
- [ ] You can sign in to GitHub, Vercel (the login that owns this project) and Supabase.
- [ ] Vercel → Settings: Root Directory `./`, both variables set for Production **only** (Preview gets a test project's values, or none). On 21 December 2026 they were set for Production *and* Preview. No build overrides, root directory empty, Node 26: as it should be. Previews need a Vercel login. `vercel.json` sets the build, the output folder and all headers.
- [ ] A quiet hour, and nobody else changing the project.

## 2. Backup
- [ ] `create`, then `drill` with that file ([BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)). Expected: "Every table is identical to the backup."

No drill, no migration.

## 3. Migrations
- [ ] `supabase/checks/before_migrations.sql`: all 11 lines say `ok`. Then `inspect.sql`, keep the result.
- [ ] Run `0002`, then `0003`, then `0004`, each as a whole ([MIGRATION_GUIDE.md](MIGRATION_GUIDE.md)).
- [ ] `supabase/checks/after_migrations.sql`: all 15 lines say `ok`. `inspect.sql` again: `policies` the same, `rows` the same or grown.
- [ ] The **current** live site still works: sign in, add, finish and undo a task.

It is safe to pause here for days: the current site works with the new database.

## 4. Sign-in emails
- [ ] Sender, email text and code settings as in [EMAIL.md](EMAIL.md).
- [ ] Authentication → URL Configuration: Site URL is the live address; Redirect URLs has the live address. Remove localhost when nobody develops against this project any more.
- [ ] A code arrives at an address that is not in the Supabase team.

## 5. Try the release
- [ ] A **test project**: a second free Supabase project, for example `margin-test`. Run `0001` to `0004` in it, then `after_migrations.sql`. Best done before step 3: it is also the rehearsal of the
      migrations and, while still empty, of a restore on real Supabase ([BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)). A restore puts real people's data there: delete that project afterwards and make a fresh one for testing.
- [ ] Vercel → Environment Variables: its address and publishable key, for **Preview** only. On the branch, add its address to `connect-src` in `vercel.json` (take it out again before merging). In the test project: URL Configuration → the preview's address.
- [ ] On the Vercel preview of the pull request, with test accounts: rows 1, 2 and 4 to 13 of the list in [CROSS_DEVICE_TESTING.md](CROSS_DEVICE_TESTING.md).
      Real emails from the test project need the sender set up there too; without it only members of the Supabase team get codes.

## 6. Deploy
- [ ] Protect `main` ([PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)).
- [ ] Write down the current production deployment in Vercel: that is the way back.
- [ ] Merge the pull request. Vercel builds and switches over by itself, without downtime.

## 7. Smoke test on the live site (10 minutes)
- [ ] The landing page and all nine pages open; the browser console shows no errors.
- [ ] As a guest: add a task, reload, it is there.
- [ ] An account from before 2.0 has everything it had.
- [ ] Sign in on two devices, change something on one: it is on the other within a minute. Both say "Synced to your account".
- [ ] Flight mode, add a task, back online: it arrives.
- [ ] Response headers of the page contain `content-security-policy`. Settings → Data → Download works.
- [ ] Delete a test account: it is gone in Supabase.
- [ ] `node scripts/health.mjs`: six times `ok`. GitHub → Actions → "Watch the live site" → Run workflow: green.
- [ ] Next day: `backup.mjs status` says the newest backup is intact; Resend's log shows no bounces.

## 8. If something is wrong
| What | Do |
|---|---|
| The new site is broken | Vercel → Deployments → the one from step 6 → **Promote to Production**. Seconds. The old site ignores 2.0's data in browsers; unsent 2.0 work waits there until 2.0 is back |
| A migration failed | Nothing of that file was applied. Read the message; "deadlock" or "lock timeout": run it again. Anything else: stop, the current site keeps working |
| Trouble after the migrations | `supabase/rollback/0004_safe.sql`, then if needed `0002_0003_safe.sql`. Loses nothing |
| Emails don't arrive | Resend → Logs, then DNS. People who are signed in keep working |
| Data is wrong or missing | Don't try to repair it by hand. [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md), "When something goes wrong" |

## 9. Watching it
Margin sends nothing about its users anywhere, so no outside error service is used. Instead:

| What | How | Starts |
|---|---|---|
| Site, program files, headers, sign-in service, database refuses strangers | `.github/workflows/watch.yml`, every 6 hours, runs `scripts/health.mjs`. GitHub sends an email when it fails | By itself with the merge into `main` |
| Crashes, failed sync, sign-in errors, full storage | Noted on the device, codes only. The person copies them: Settings → Data → Problem report | With 2.0 |
| Errors in Auth and the database, load, size | Supabase → Logs and Reports: daily in the first 10 days, then weekly | By hand |
| Backups | `backup.mjs status` | By hand, or in the daily task |

If this isn't enough later: a small table in Margin's own database for these codes, never an outside service with contents. Serious cases: [INCIDENT_RECOVERY.md](INCIDENT_RECOVERY.md).
