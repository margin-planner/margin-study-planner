# Production readiness, Margin 2.0

**Verdict, 21 December 2026: ready for a pull request, not ready for users.** The code is; around it a backup, the migrations, the emails and tries on real devices are missing.

| Area | Of 10 | Why |
|---|---|---|
| Architecture | 8 | Small, clear layers, no server to run. The sync engine is one large, demanding file |
| Security | 8 | Every rule tested, nothing found that lets anyone at other people's data. Open: S1 and S2 in [SECURITY_AUDIT.md](SECURITY_AUDIT.md), no outside review |
| Database integrity | 9 | Real Postgres 17.12, cut-off and simultaneous work included. Not yet run on the live project |
| Sync | 7 | Strong tests, but this week's audits still found four ways to lose work, all fixed. It needs weeks of real use |
| Offline | 8 | Tested in three engines with restarts. Not on real phones |
| Browsers | 7 | Chrome, Firefox and WebKit in full. Real Safari never |
| Phones | 5 | Sizes and touch simulated only |
| Speed | 7 | Fast with much data; the first opening on a slow phone takes seconds |
| Use | 7 | Every control works, texts are plain. No outside student has tried 2.0 |
| Backup | 4 | The tool is well tested. **No backup exists**, no restore into real Supabase |
| Tests | 9 | About 290 different ones, most in several browsers |
| Documents | 8 | Match the code; the live steps are unproven |
| **Ready for production** | **5** | The blockers below |

## Blockers
| | What | Who |
|---|---|---|
| **Critical** for users, not for the pull request | No backup of the live data exists | Owner: the database password |
| **Critical** for users | `0002` to `0004` aren't applied; they must be before 2.0 is deployed | Owner's approval |
| **High** | Sign-in emails reach only the team: the public can't sign in | Owner: a domain and an email service |
| **High** | Nothing tried on a real iPhone, Safari or Android | Owner's devices |
| **High** | Restore into a real Supabase project never tried | Owner: a second project |
| **Medium** | Preview has the live variables (S1); `main` is unprotected (S2) | Owner: two settings |
| **Medium** | No error reports: faults are only known when somebody tells us | After the release |
| **Low** | First opening on slow phones; `legacy/` still in the repository; no licence in a public repository | Later |

## Where every part stands (21 December 2026)
**Built** · **Local**: automatic tests on this PC · **Database**: tested on an isolated real Postgres 17.12 · **Live**: looked at in the live project, read-only · **Production**: proven on the live site.

| Part | Built | Local | Database | Live | Production |
|---|---|---|---|---|---|
| Tasks, timetable, calendar, goals, timer, analytics, repeats, suggestions, onboarding | yes | yes | – | – | not yet |
| Import and export, calendar files | yes | yes | – | – | not yet |
| Database as in `0001` | yes | yes | yes | **yes, identical** | in use by the current site |
| Migrations `0002` to `0004`, and going back | yes | yes | yes | not applied | not yet |
| Access rules, rights, fixed owners | yes | yes | yes | `0001`'s rules seen | not yet |
| Sync, offline work, conflicts, several devices and tabs | yes | yes, stand-in server | parallel writes yes | – | not yet |
| Sign-in by code or link, sign-out, switching, deletion | yes | yes, stand-in server | deletion yes | settings seen | not yet |
| Real sign-in emails | instructions, text | – | – | **not set up** | not yet |
| Backup tool, practice restore | yes | yes | yes, 300,000 records | – | **no backup exists yet** |
| Restore into a real Supabase project | yes | – | imitation only | – | not yet |
| Installable app, offline opening | yes | Chrome | – | – | not yet |
| Speed | yes | yes | yes | – | not yet |
| Chrome; WebKit (Safari's engine) | – | yes | – | – | not yet |
| Firefox | – | yes, on GitHub | – | – | not yet |
| Preview on Vercel | – | – | – | seen as a guest: all pages, storage, headers, no contact with the live database | – |
| Real Safari, iPhone, iPad, Android | – | **not tested** | – | – | not yet |
| Previews can't reach the live database | yes | yes, both ways of building | – | yes, on a real preview | – |
| GitHub checks | yes | running on every push to `margin-*` | – | – | – |

## Found and fixed in the last round
- Seven more faults from the audit: [TESTING_REPORT.md](TESTING_REPORT.md).
- Page loads that sometimes never finished in WebKit: caused by a security header Margin doesn't need, now removed ([SAFARI.md](SAFARI.md)).
- **Two tabs of one account that saved at the same moment could wipe out each other's unsent work.** Every unsent change now has its own entry in the browser's storage.
- Text typed quickly after opening a dialog could land in its first field (Notes into the title): the dialog took the focus back.
- A large account couldn't read its own backup file (over 5 MB), and large imports froze the page. 18,000 records (7.8 MB) now take about 9 seconds until they are in the account (test server on the same PC).
- Previews could have used the live database, and a push of the branch would not have started the checks.

## Order
- [x] 1. Push `margin-2.0`, checks green
- [ ] 1b. Pull request. **Merging it deploys**, so not before step 3
- [ ] 2. Set up the backup, make one, practise restoring it
- [ ] 3. Migrations, emails, preview test, deploy, smoke test: [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md)
- [ ] 4. Go through [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and decide that each is acceptable
- [ ] 5. Invite a few people first. Watch for 10 days before anything new is built

## Protect main
GitHub → Settings → Rules → Rulesets → new branch ruleset for `main`, Active: restrict deletions, block force pushes, require a pull request, require the checks
`Types, lint, unit and database tests, build`, `Browser tests (chrome)`, `Browser tests (firefox)` and `Browser tests (webkit, phone)`.
Code security: secret scanning with push protection, Dependabot alerts. The repository is public: no personal data in issues or commits.
