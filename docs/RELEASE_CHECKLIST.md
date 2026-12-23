# Release checklist, Margin 2.0

How to do each step: [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md). What is proven: [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

## Before the release
- [x] Checks on GitHub green, audit done, preview tried as a guest
- [x] Pull request open. **Merging it deploys**
- [x] All four checks green for `ca4139f` (23 December 2026)
- [ ] The newest commits are pushed, checks green again
- [ ] A test project on Supabase with `0001` to `0004`; all 15 lines `ok`
- [ ] The first real backup; `drill`; a restore into an empty test project, which is deleted afterwards
- [ ] Emails arrive at addresses outside the team
- [ ] Vercel variables for Production only; `main` protected
- [ ] The device list below, on the preview with the test project

## Real devices (rows of [CROSS_DEVICE_TESTING.md](CROSS_DEVICE_TESTING.md), and [SAFARI.md](SAFARI.md))
| | iPhone, Safari | iPhone, home screen | Android, Chrome | Mac, Safari | Windows, Firefox |
|---|---|---|---|---|---|
| All pages open, nothing cut off, notch and home bar free | | | | | |
| Sign in with a code from the phone's own mail app | | | | | |
| New task with the keyboard open: can it be saved? | | | | | |
| Timer runs on while the screen is locked | | | | | |
| Flight mode, add, restart, back online: it arrives | | | | | |
| Change on another device appears within a minute | | | | | |
| Switch apps for 10 minutes, come back: still signed in, up to date | | | | | |

Write date and result into the fields. Empty means not tested.

## The release
- [ ] Fresh backup → `before_migrations.sql`: 11 times `ok` → `0002` → `0003` → `0004` → 15 times `ok` → the old site still works
- [ ] Note the current Vercel deployment → merge → smoke test → `node scripts/health.mjs` all `ok`

| Released | |
|---|---|
| Date, commit | |
| Migrations applied at | |
| Previous deployment (way back) | |
| Accounts and records before / after | |

## The 10 days after
Nothing new is built, Margin 3.0 isn't started. Repairs go the normal way: test, checks, pull request. **A loss of data or a security fault starts the count again.**

Every day: the watch job on GitHub is green · `backup.mjs status` · Supabase → Logs: errors from Auth and the database · what people reported.
On days 1, 5 and 10 also: two devices with a test account, rows 5 to 7; and `drill` with the newest backup.

| Day | Date | Watch | Backup | Auth and database errors | Reports | By |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |
| 6 | | | | | | |
| 7 | | | | | | |
| 8 | | | | | | |
| 9 | | | | | | |
| 10 | | | | | | |

Only what was really looked at is entered.
