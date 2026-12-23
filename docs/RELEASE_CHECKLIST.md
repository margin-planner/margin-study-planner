# Release checklist, Margin 2.0

How to do each step: [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md). What is proven: [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

## Preparation (P1 to P10 of the runbook)
- [x] P1, P2: release commit pushed, checks green (23 December 2026). Again after every further commit
- [ ] P3: Vercel variables for Production only
- [ ] P4: `main` protected
- [ ] P5: test project, 15 times `ok`
- [ ] P7: first real backup and `drill`
- [ ] P6: restored into the empty test project, "identical"; that project deleted
- [ ] P8: codes arrive at addresses outside the team
- [ ] P9: devices below
- [ ] P10: `before_migrations.sql` on the live project, 11 times `ok`

## Real devices (rows of [CROSS_DEVICE_TESTING.md](CROSS_DEVICE_TESTING.md), and [SAFARI.md](SAFARI.md))
| | iPhone, Safari | iPhone, home screen | Android, Chrome | Mac, Safari | Windows, Firefox |
|---|---|---|---|---|---|
| All pages open, nothing cut off, notch and home bar free | | | | | |
| Sign in with a code from the phone's own mail app | | | | | |
| New task with the keyboard open: can it be saved? | | | | | |
| Back button or swipe with a half-filled form: it asks | | | | | |
| Timer runs on while the screen is locked | | | | | |
| Flight mode, add, restart, back online: it arrives | | | | | |
| Change on another device appears within a minute | | | | | |
| Switch apps for 10 minutes, come back: still signed in, up to date | | | | | |

Write date and result into the fields. Empty means not tested.

## Launch day (1 to 13 of the runbook)
- [ ] 1 to 3: fresh backup, 11 times `ok`
- [ ] Owner's approval for the migrations
- [ ] 4 to 7: migrated, 15 times `ok`, the old site still works
- [ ] 8, 9: way back written down, owner's final approval
- [ ] 10 to 12: merged, deployed, smoke test done
- [ ] 13: the 10 days begin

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
