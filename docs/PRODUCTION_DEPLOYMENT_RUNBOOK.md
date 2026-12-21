# Production deployment runbook

For releasing Margin 2.0. **Nothing here has been done.** Do the steps in this order; stop at the first one that doesn't give the expected result.
Never put a key or password in this repository, an issue or a chat.

## 0. Facts
| | |
|---|---|
| Site | Vercel project `margin-study-planner`, https://margin-study-planner-pied.vercel.app. Deploys by itself when `main` changes |
| Database and sign-in | Supabase project `mwipanothchzegtvxvnj` (free plan, Postgres 17.12, no backups, pauses after about a week without use) |
| Settings of the site | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Built into the public files, so only ever the publishable key. A change needs a new deployment |
| Preview | Every branch on GitHub gets its own address. **It uses the same database as the live site** unless Preview gets its own two values |
| Routes, API, server settings | None. Pages are `#` addresses; there is no server code |

## 1. Before anything
- [ ] The commit to release passes all three GitHub checks.
- [ ] You can sign in to GitHub, Vercel (the login that owns this project) and Supabase.
- [ ] Vercel → Settings: Root Directory `./`, both variables set for Production **and** Preview. `vercel.json` sets the build, the output folder and all headers.
- [ ] A quiet hour, and nobody else changing the project.

## 2. Backup
- [ ] `create`, then `drill` with that file ([BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)). Expected: "Every table is identical to the backup."

No drill, no migration.

## 3. Migrations
- [ ] `supabase/checks/inspect.sql`: everything under `over_new_limits` is 0. Keep the result.
- [ ] Run `0002`, then `0003`, then `0004`, each as a whole ([MIGRATION_GUIDE.md](MIGRATION_GUIDE.md)).
- [ ] `inspect.sql` again: `policies` the same, `rows` the same or grown, `anon` and `service_role` without rights, `sync_state` and `delete_my_account` present.
- [ ] The **current** live site still works: sign in, add, finish and undo a task.

It is safe to pause here for days: the current site works with the new database.

## 4. Sign-in emails
- [ ] Sender, email text and code settings as in [EMAIL.md](EMAIL.md).
- [ ] Authentication → URL Configuration: Site URL is the live address; Redirect URLs has the live address. Remove localhost when nobody develops against this project any more.
- [ ] A code arrives at an address that is not in the Supabase team.

## 5. Try the release
- [ ] On the Vercel preview of the pull request, with test accounts: rows 1 to 10 of the list in [CROSS_DEVICE_TESTING.md](CROSS_DEVICE_TESTING.md).
- [ ] An account from before 2.0 has everything it had.

## 6. Deploy
- [ ] Protect `main` ([RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)).
- [ ] Write down the current production deployment in Vercel: that is the way back.
- [ ] Merge the pull request. Vercel builds and switches over by itself, without downtime.

## 7. Smoke test on the live site (10 minutes)
- [ ] The landing page and all nine pages open; the browser console shows no errors.
- [ ] As a guest: add a task, reload, it is there.
- [ ] Sign in on two devices, change something on one: it is on the other within a minute. Both say "Synced to your account".
- [ ] Flight mode, add a task, back online: it arrives.
- [ ] Response headers of the page contain `content-security-policy`. Settings → Data → Download works.
- [ ] Delete a test account: it is gone in Supabase.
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
There is no error reporting service: Margin sends nothing about its users anywhere. Look weekly at Supabase → Reports and Auth logs, Vercel → Deployments, and the backup status.
