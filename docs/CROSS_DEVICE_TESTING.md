# Cross-device testing

## Automatic (`npm run test:browser`)
Each "device" is a separate browser profile; they share only the account. The server is a stand-in with the real migrations on Postgres 17.

| Checked | Where |
|---|---|
| Subjects, tasks with all fields, timetable, exam, goal, timer, name and settings made on A are in the database and on B after signing in | `devices.spec.ts` |
| A and B see each other's new, changed, finished and deleted records without a reload | `devices.spec.ts` |
| Browser data wiped, signed in again: everything is back, once | `devices.spec.ts` |
| Both offline, both restarted, both reconnected: nothing lost or doubled, clashes are asked about | `devices.spec.ts` |
| Settings changed while the other was offline | `devices.spec.ts` |
| An idle device downloads under 1.5 kB per look, one changed task under 3 kB, with 1,500 tasks in the account | `devices.spec.ts` |
| A new device says it is loading, never "No tasks yet" | `devices.spec.ts` |
| 18,000 records, more than a browser can store; offline work survives a restart | `devices.spec.ts` |
| "Offline" at once when the connection drops; never "Synced" without the server's answer | `devices.spec.ts` |
| Two people on one browser, switching, tabs, expired and replaced sign-ins, guest work | `sync.spec.ts`, `account.spec.ts` |
| Three devices on a bad connection, 1,400 random runs | `tests/unit/engine.test.ts` |

Run in Chrome and WebKit (Safari's engine) here, and also set up for Firefox on GitHub.

One Playwright project after the other: at the same time they slow each other down until tests time out. On GitHub each has its own computer, unit tests run in two time zones, and the database
tests run once, on a real Postgres (locally they also run in memory with `npm test`). No test was removed for this.

## By hand, with real accounts and devices
For what a stand-in can't prove. After the migrations and email are set up; first on the Vercel preview with a test project (see the [runbook](PRODUCTION_DEPLOYMENT_RUNBOOK.md)), then live. Test accounts only. "Not tested" is a valid result, a guess isn't.

| # | Check | Expected | Date, device, result |
|---|---|---|---|
| 1 | New Gmail, Outlook and school address ask for a code | Within a minute, not in spam | |
| 2 | Wrong code; code older than 10 minutes | Clear message, no sign-in | |
| 3 | Account from before 2.0 signs in | Everything there: compare numbers | |
| 4 | Make one of everything on a laptop, sign in on a phone | All there | |
| 5 | Change something on the phone, wait a minute at the laptop | It appears | |
| 6 | Flight mode on both, change the same task's notes, reconnect | A question with both versions | |
| 7 | Flight mode: add, finish a timer, restart the phone, reconnect | Saved, nothing lost | |
| 8 | Two people, two browsers; then the same browser one after the other | Nothing of the other visible | |
| 9 | Guest makes 3 things, signs in | Asked once, all 3 arrive | |
| 10 | Clear the browser's data, sign in | Everything back | |
| 11 | Delete a test account | Gone in Supabase, also its rows | |
| 12 | Install on Android and iPhone, open in flight mode | Opens with the planner | |
| 13 | Browser console on every page | No security-policy errors | |
| 14 | Sign out, look at Tasks | The account's planner is gone from the device, after a question if something wasn't saved | |
| 15 | Timetable: add, change, delete and undo a slot; let two overlap | Shown at once, overlap marked | |
| 16 | Edit a task offline, close the browser completely, open it again, go online | The edit is there and arrives | |
| 17 | Settings → Data → Download, reset, Import the file | Everything back, a second import adds nothing | |
| 18 | Settings → Data → Problem report → Copy, paste it somewhere | Codes and the browser only, nothing you typed | |
| 19 | Press or swipe Back with a dialog open, once empty, once with text typed | It closes; with text it asks first | |
| 20 | A long link as the title of a task | No page moves sideways | |

**How long:** about 40 minutes per phone, 20 per computer. Use two test accounts, never your own. For each device: rows 1, 2, 4 to 10, 12, 14 to 18; row 3 with an account from before 2.0, row 11 last; 19 and 20 on every phone.

Devices: Chrome, Firefox, Edge and Safari on computers; Chrome on Android; Safari on iPhone and iPad.
