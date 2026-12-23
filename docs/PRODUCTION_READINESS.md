# Production readiness, Margin 2.0

**Verdict, 23 December 2026 (`40b8650` and later): the code is ready for the release decision. Margin is not ready for users** until a backup, the emails and tries on real devices exist; the migrations come right before the release.

| State | What |
|---|---|
| **Done** | Pull request, tests ([TESTING_REPORT.md](TESTING_REPORT.md)), guides, protection file for `main`, watch job, backup setup script, provider chosen on paper, plan for the test project |
| **Tested, not proven in production** | Sync, offline work, accounts, deletion, migrations and going back, backup and restore |
| **Waiting for the owner** | Vercel variables, protection of `main`, database password and passphrase, test project, email service and domain, phones |
| **Blocked by that** | First real backup, restore into real Supabase, real emails, sign-in on real devices |
| **Not started** | Migrations on the live project, merge, deployment, the 10 days, Margin 3.0 |

| Area | Of 10 | Why |
|---|---|---|
| Architecture | 8 | Small, clear layers, no server to run. The sync engine is one large, demanding file |
| Security | 8 | Every rule tested, nothing found that lets anyone at other people's data. Open: S1 and S2 in [SECURITY_AUDIT.md](SECURITY_AUDIT.md), no outside review |
| Database integrity | 9 | Real Postgres 17.12, cut-off and simultaneous work included. Not yet run on the live project |
| Sync | 7 | Strong tests, but this week's audits still found several ways to lose work, all fixed; the last ones by random tests, of which 5,200 now pass. It needs weeks of real use |
| Offline | 8 | Tested in three engines with restarts. Not on real phones |
| Browsers | 7 | Chrome, Firefox and WebKit in full. Real Safari never |
| Phones | 5 | Sizes and touch simulated only |
| Speed | 7 | Fast with much data; the first opening on a slow phone takes seconds |
| Use | 7 | Every control works, texts are plain. No outside student has tried 2.0 |
| Backup | 4 | The tool is well tested. **No backup exists**, no restore into real Supabase |
| Tests | 9 | About 300 different ones, most in several browsers |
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
| **Medium** | No automatic error reports, on purpose. Instead: a problem report people can copy, and a watch job on the live site that starts with the merge | – |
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

## Vercel: variables for Production only
Vercel (login that owns team `margin25`) → margin-study-planner → Settings → Environment Variables. For `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` each: ⋯ → Edit → under Environments untick **Preview** (and Development, if ticked), leave
**Production** ticked and the value as it is → Save. When asked to redeploy: **no**, the live site doesn't change. Check: the list says "Production" for both. Previews stay in guest mode, as now.

## Protect main
GitHub → Settings → Rules → Rulesets → **New ruleset → Import a ruleset** → choose `.github/rulesets/main.json` → Create. Needs an owner of the repository. It forbids deleting `main`, force pushes and direct pushes, asks for a pull request that is up to date, and requires the checks
`Types, lint, unit and database tests, build`, `Browser tests (chrome)`, `Browser tests (firefox)` and `Browser tests (webkit, phone)`.
Code security: secret scanning with push protection, Dependabot alerts. The repository is public: no personal data in issues or commits.
