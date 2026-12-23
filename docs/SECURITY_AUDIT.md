# Security audit, 21 to 23 December 2026

Scope: the code on `margin-2.0`, migrations `0001` to `0004` on an isolated Postgres 17.12, the live project's public side (read-only), and the settings pages of Vercel (read-only).
Not in scope: the inside of Supabase and Vercel; no outside tester was involved.

## Result
No way was found to read, change or delete another person's data. Two findings need a decision or action by the owner (S1, S2).

| # | Finding | Weight | State |
|---|---|---|---|
| S1 | On Vercel both Supabase variables are set for "Production **and Preview**". Previews are kept away from the live database only by Margin's own code (`src/lib/live.ts`) | Medium | Works today, seen on a real preview. **Owner: set both to Production only** |
| S2 | `main` has no protection on GitHub: anybody with write access can push to it, and that deploys | Medium | **Owner: ruleset in [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)** |
| S3 | The header `Cross-Origin-Opener-Policy` was removed because of a fault in WebKit | Low | Documented in [SAFARI.md](SAFARI.md) |
| S4 | The sign-in and the working copy lie unencrypted in the browser's storage | Low, known | Usual for apps without a server. Sign out on shared computers |
| S5 | Anybody can have sign-in emails sent to any address, up to Supabase's hourly limit | Low, known | CAPTCHA would need support in Margin first ([EMAIL.md](EMAIL.md)) |
| S6 | No second factor, no limit on requests per person beyond Supabase's | Low, known | Accepted for 2.0 |

Added on 23 December 2026: both launch checks compare every access rule as a whole. A test damages each of the 32 rules in every way that matters (too wide, turned round, condition missing) on the old and the new structure, about 380 times; all are noticed.

## What was checked
| Area | How | Result |
|---|---|---|
| Reading, changing, deleting another person's rows, all 9 tables | `tests/db/security.test.ts`: as a second person and as a visitor, also with known ids | Refused or empty |
| New owner or id for a record, records made for or linked to someone else | Database tests | Refused by trigger, policy and foreign key |
| Rights beyond the rows | `sync-and-rights.test.ts`, `after_migrations.sql` | Only what the app uses; visitors and the secret server key: nothing |
| Bulk requests (new in this round) with another person's ids | By hand on Postgres 17.12 | 0 rows |
| **Live** project as a visitor with the public key | One read request per table | 401 for all 9 |
| **Live** sign-in settings (public endpoint) | Read | Email only, confirmation of the address on, no other provider |
| Two people in one browser, switching, tabs, expired sign-in, deleted account | `tests/browser/sync.spec.ts`, `account.spec.ts`, `devices.spec.ts` | Nothing mixed |
| Secrets in Git (all commits), in the built files, in previews | Search for known key patterns; the build refuses secret keys | None |
| Scripts from outside | Security policy allows only the site's own scripts and one inline script by its checksum; no `innerHTML`, no `eval`; text with markup is shown as text | – |
| Other headers | Frames forbidden, `nosniff`, referrer only the origin, camera, microphone and location off | Tested on the build and seen on the preview |
| Redirects | The only one goes to the page's own address after signing in; Supabase accepts only listed addresses | – |
| Messages and logs | Database texts are never shown; the backup tool hides the address with the password; failed tests show no query, body or token | – |
| Packages | `npm audit`: 0 known problems in 235 packages, all from the npm registry with checksums; actions on GitHub pinned to exact commits | – |

Password reset, passwords and Google sign-in don't exist in Margin. Signing in with a code covers confirming the address and getting back in.
