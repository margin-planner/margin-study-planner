# Production deployment runbook

For releasing Margin 2.0. **Nothing here has been done.** First part A, then part B.
Never put a key or password in this repository, an issue or a chat.

## 0. Facts
| | |
|---|---|
| Site | Vercel project `margin-study-planner`, https://margin-study-planner-pied.vercel.app. Deploys by itself when `main` changes |
| Database and sign-in | Supabase project `mwipanothchzegtvxvnj` (free plan, Postgres 17.12, no backups, pauses after about a week without use) |
| Settings of the site | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Built into the public files, so only ever the publishable key; the build stops if it is given a secret one. A change needs a new deployment |
| Preview | Every branch on GitHub gets its own address. **It never uses the live database:** built with the live project's values it has no accounts, only guest mode (`src/lib/live.ts`, checked when building and again in the browser). To try accounts there, give Preview a test project (P5, P9). Branches from before 2.0 don't have this protection |
| Live address | `margin-study-planner-pied.vercel.app` is written in `src/lib/live.ts`. If Vercel ever gives the site another `vercel.app` address, change it there first, or accounts are off on the new one. A domain of your own needs no change |
| Routes, API, server settings | None. Pages are `#` addresses; there is no server code |

## Where things stand (checked on 23 December 2026)
| | Seen | How |
|---|---|---|
| Live site and database | Up, version before 2.0, visitors refused | `scripts/health.mjs`, asks only what any visitor can ask |
| Vercel variables | Both still for "Production and Preview", names right, nothing missing or left over | Seen in Vercel. **P3 open** |
| Vercel project | Vite, no overrides, root empty, Node 26, no functions, deploys from `main`; previews behind a login. No domain of its own | Seen in Vercel |
| Way back | The live deployment is `margin-study-planner-w7zq0oa3f-margin25.vercel.app` (13 December, `1627d20`) | Seen in Vercel; note it again on the day |
| Protection of `main` | None, no ruleset | GitHub's public API. **P4 open** |
| Live schema | Identical to `0001` on 21 December, read-only | P10 repeats it |
| Real backup, practice restore | None | **P6, P7 open** |
| Email provider, domain, DNS, delivery | Nothing chosen, nothing sent | **P8 open** |
| Monitoring | Ready, starts with the merge | Section 9 |
| Going back | Tested on isolated databases; Vercel's "Promote" never tried | Section 8 |
| Real phones | Never | **P9 open** |

**Approval gates:** (1) commit and push, (2) settings of Vercel, GitHub and Supabase, (3) live migrations, (4) merge, which deploys. Each needs the owner's own yes; none follows from another.

# A. Preparation
Any day, in this order. Nothing here changes the live site or its database, except P8, which changes sign-in emails.

| | Step | Done when |
|---|---|---|
| P1 | Push the release commit to the pull request | The pull request shows it |
| P2 | GitHub checks | All four green on that commit |
| P3 | Vercel: both variables for Production only | The list says "Production" twice. How: [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) |
| P4 | Protect `main`: import `.github/rulesets/main.json` | A direct push to `main` is refused. How: same page |
| P5 | Test project ([TEST_PROJECT.md](TEST_PROJECT.md)). Run `0001` to `0004`, then `after_migrations.sql` | 15 times `ok`. This is also the rehearsal of the migrations on real Supabase |
| P6 | Practise a restore: make the live backup (P7), restore it into the still empty test project | "Every table is identical to the backup." **Then delete that project**, it holds real people's data, and make a fresh one for P9 |
| P7 | First real backup of the live database, and `drill` | "Saved and checked", "Every table is identical". How: [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) |
| P8 | Email sender, text, code settings, addresses | A code arrives at three addresses outside the team. How: [EMAIL.md](EMAIL.md) |
| P9 | iPhone and Android, with test accounts on the preview | The table in [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) is filled in |
| P10 | The live schema still is what the migrations expect | `before_migrations.sql` on the live project (it only reads): 11 times `ok` |

P6 needs the file from P7, so do P7 first and P6 right after it.

**For P9** the preview needs accounts: Vercel → Environment Variables → add the test project's address and publishable key for **Preview** only. On the branch, add its address to `connect-src` in `vercel.json`.
In the test project: Authentication → URL Configuration → the preview's address. Without a sender of its own it only writes to members of its team. Take the address out of `vercel.json` again before the launch.

# B. Launch day
A quiet hour, nobody else changing anything, logins for GitHub, Vercel and Supabase at hand. **If a step doesn't give the expected result: stop.** Section 8 says what then.

| | Step | Expected |
|---|---|---|
| 1 | Fresh backup and `drill` | "Every table is identical to the backup." |
| 2 | `supabase/checks/before_migrations.sql`, then `inspect.sql`, keep the result | |
| 3 | Look at the answer | 11 times `ok` |
| | **The owner's approval to change the live database** | Written down |
| 4 | `0002`, `0003`, `0004`, each as a whole ([MIGRATION_GUIDE.md](MIGRATION_GUIDE.md)) | "Success. No rows returned", three times |
| 5 | `supabase/checks/after_migrations.sql` | |
| 6 | Look at the answer; `inspect.sql` again | 15 times `ok`; `policies` the same, `rows` the same or grown |
| 7 | The **current** live site: sign in, add, finish and undo a task | Works. It is safe to pause here for days |
| 8 | Vercel → Deployments: write down the current production deployment | The way back |
| 9 | **The owner's final approval** | Written down |
| 10 | Merge the pull request | Vercel builds by itself, without downtime |
| 11 | Vercel → Deployments; `node scripts/health.mjs` | "Ready", "Current"; six times `ok` |
| 12 | Smoke test, below | Everything ticked |
| 13 | Start the 10 days | Day 1 in [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) |

## Smoke test (10 minutes, test accounts)
- [ ] The landing page and all nine pages open; the browser console shows no errors.
- [ ] As a guest: add a task, reload, it is there.
- [ ] An account from before 2.0 has everything it had.
- [ ] Sign in on two devices, change something on one: it is on the other within a minute. Both say "Synced to your account".
- [ ] Flight mode, add a task, back online: it arrives.
- [ ] A second test account sees nothing of the first.
- [ ] Settings → Data → Download works.
- [ ] Delete a test account: it is gone in Supabase.
- [ ] GitHub → Actions → "Watch the live site" → Run workflow: green.
- [ ] Next day: `backup.mjs status` says the newest backup is intact; the email service shows no bounces.

## 8. If something is wrong
| What | Do |
|---|---|
| The new site is broken | Vercel → Deployments → the one written down in step 8 → **Promote to Production**. Seconds. The old site ignores 2.0's data in browsers; unsent 2.0 work waits there until 2.0 is back |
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
