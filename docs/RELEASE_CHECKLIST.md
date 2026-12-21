# Release checklist, Margin 2.0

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
| Real Safari, iPhone, iPad, Android | – | **not tested** | – | – | not yet |
| Previews can't reach the live database | yes | yes, both ways of building | – | – | not yet |
| GitHub checks | yes | running on every push to `margin-*` | – | – | – |

## Found and fixed in the last round
- Page loads that sometimes never finished in WebKit: caused by a security header Margin doesn't need, now removed ([SAFARI.md](SAFARI.md)).
- **Two tabs of one account that saved at the same moment could wipe out each other's unsent work.** Every unsent change now has its own entry in the browser's storage.
- Text typed quickly after opening a dialog could land in its first field (Notes into the title): the dialog took the focus back.
- A large account couldn't read its own backup file (over 5 MB), and large imports froze the page. 18,000 records (7.8 MB) now take about 9 seconds until they are in the account (test server on the same PC).
- Previews could have used the live database, and a push of the branch would not have started the checks.

## Order
- [ ] 1. Push `margin-2.0` (this starts the checks), all green, then open a pull request
- [ ] 2. Set up the backup, make one, practise restoring it
- [ ] 3. Migrations, emails, preview test, deploy, smoke test: [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md)
- [ ] 4. Go through [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and decide that each is acceptable
- [ ] 5. Invite a few people first. Watch for 10 days before anything new is built

## Protect main
GitHub → Settings → Rules → Rulesets → new branch ruleset for `main`, Active: restrict deletions, block force pushes, require a pull request, require the checks
`Types, lint, unit and database tests, build`, `Browser tests (chrome)`, `Browser tests (firefox)` and `Browser tests (webkit, phone)`.
Code security: secret scanning with push protection, Dependabot alerts. The repository is public: no personal data in issues or commits.
