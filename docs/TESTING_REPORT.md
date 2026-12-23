# Testing report, 23 December 2026

## Automatic tests
| Set | Number | Where it ran |
|---|---|---|
| Rules, sync engine, storage, reports, watch job | 108 | This PC, and GitHub in two time zones |
| Database: access, limits, migrations, going back, backup | 74 | Real Postgres 17.12 on this PC, Postgres 17 on GitHub |
| Chrome | 76, incl. 1 for a database without `0004` | This PC and GitHub |
| Firefox | 57 | GitHub (Windows blocks the test version on this PC) |
| WebKit, desktop and phone size | 59 | This PC and GitHub |

Numbers and results of the latest run: the checks shown on the commit. Tests are never repeated automatically. On this PC a full WebKit run in one go becomes slower and slower until some tests run out of time (also tests without any sync; short runs of the old and the new version are equally fast); in four parts (`--shard=1/4` …) all 54 pass. GitHub runs them in one go.

## Looked at in this audit
| What | How | Result |
|---|---|---|
| Every button on all nine pages | A script pressed 411, with sample data and empty, at 1280, 820 and 390 px, in Chrome | All do something (exceptions: "Allow" opens the browser's own question; "Today" when it is today). No errors, nothing wider than the screen |
| Accessibility | axe, WCAG A and AA, all pages, light and dark; keyboard; focus; size of controls | No problems found. Not tried with a real screen reader |
| Migrations | Empty database, used database with 6,000 rows, twice, cut off in the middle, while people save, wrong order, going back | As intended ([MIGRATION_GUIDE.md](MIGRATION_GUIDE.md)) |
| Backup | Wrong passphrase, damaged, cut off, wrong format, twice, into a used database, while people save, 300,000 records | As intended ([BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)) |

## Faults found by the audit, all fixed, each with a test
| Fault | Weight |
|---|---|
| A form that was open while another device changed the record put the old values back over that change | **Critical**: silent loss |
| "Undo" while the deletion was on its way: the record vanished later for good | **High**: loss |
| Deleting and undoing while the answer gets lost, or while another device has unsent edits (4 variants, found by random tests) | **High**: loss, rare |
| Needless question about one's own text after a lost answer | Medium |
| After deleting a subject the page could no longer be scrolled until reloaded | **High** |
| Timetable hours from two devices that don't fit together: "Offline" for ever | High |
| Clearing or undoing thousands of records froze the page (12 to 32 s for 3,000) and sent one request per record | Medium |
| Sessions with an odd length (37 minutes) or over 12 hours couldn't be edited | Medium |
| One Escape closed two dialogs; ticking off a task in the subject window counted as typing; a chosen priority was thrown away without asking | Low |

### Found on 23 December 2026, fixed with tests
| Fault | Weight |
|---|---|
| The Back button on a phone left the page while a form was open and threw away what was typed | High |
| A mistyped year (20261) was saved and "synced", but the task then disappeared on every other device. Now refused in forms; a record that already has an impossible optional value is shown without it instead of not at all | High |
| Text without spaces, like a pasted link as a title, stretched whole pages (3,637 px too wide on a 320 px phone) | High on phones |
| The check after the migrations let through a rule without a condition. Harmless for secrecy (nobody sees anything), but people would have been locked out | Medium |
| Typing at the very moment a page appears: the page took the focus away | Medium |
| The tick box reacted only on its own 20 px | Low |

## Speed
| Measured on this PC, 21 December 2026 | |
|---|---|
| Changing pages with 11,000 records | 0.25 to 0.65 s, including the animation |
| Adding a task / saving an edit with 3,000 tasks | 0.45 s / 0.65 s, including animation |
| 100 records in one request, 400,000 in the table | look 3 ms, change 8 ms, delete 3 ms |
| Signed in, 9,000 records on a new device (test server on the same PC) | arrive in 0.6 s, 11 requests, 4.3 MB before compression; no requests while idle |
| Adding a task, signed in | shown after 0.3 s, in the account after 0.5 s |
| 1,000 changes made offline | sent in 1.1 s; the page stays usable meanwhile (0.24 s per further task) |
| First opening on a simulated slow phone, compressed as on Vercel | landing 2.9 to 3.9 s with 314 kB, Overview 2.3 to 3.5 s with 191 kB. Most of it is work for the processor. Splitting the files differently was tried and was slower (Overview 214 kB), so it stayed as it was |
| Plans of the app's requests, 300,000 tasks, 1,000 people | all by index, none reads a whole table: 0.1 to 5 ms, `sync_state()` 13 ms on the first call |
| 300,000 records | backup 6 s, checked restore 17 s |
| First opening on a simulated slow phone, files not compressed (Vercel compresses) | landing 6.6 s, Overview 5.4 s; the version from before this round, measured side by side: the same |

More: [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md).

**Explained:** "switching accounts" failed once in WebKit on 23 December: a new task didn't appear. After loading, the page took the focus even from somebody already typing, so Enter went nowhere. Forced on purpose, the version of then fails 10 of 10 times, in Chrome too; since the fix 0 of 10. A test guards it.

## Not tested
Real Safari, iPhone, iPad and Android; real emails; the live site with 2.0; the migrations on the live project; a restore into a real Supabase project; a screen reader; many real people at once.
