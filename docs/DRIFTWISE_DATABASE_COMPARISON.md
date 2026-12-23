# Margin and Driftwise: databases compared

From the code of both on 21 December 2026: Margin with `0001` to `0004`, Driftwise at commit `d0d6fc4` (`vercel-migration`).
Driftwise's own tests were not all run for this (its 41 sync tests were, and passed). **Neither project's new database is live:** Margin's `0002` to `0004` aren't
applied, and Driftwise's documents say its Supabase accounts are off on the live site.

| | Verdict | Why |
|---|---|---|
| Schema quality | Different, no winner | Margin: 9 related tables with typed columns. Driftwise: a trip is one JSON document with summary columns, which suits trips |
| Row Level Security | Equivalent | Both: signed-in people only, exact owner rule |
| Ownership enforcement | Equivalent | Both make it unchangeable by trigger. Margin adds owner-checked links; Driftwise also denies writing the column |
| Role permissions | **Driftwise stronger** | Both start from nothing. Driftwise grants single columns on every table; Margin does so for profiles and settings only, because the site that is live now writes whole rows when undoing. Can be tightened after 2.0 is live |
| Data integrity | **Margin stronger** | More checks and foreign keys; inside Driftwise's JSON the database checks only the size |
| Cross-device access | Equivalent | Both bring everything back after signing in |
| Synchronisation | **Margin stronger** | Margin fetches only changes and looks every minute. Driftwise fetches all trips in one answer; its documents name that as a limit |
| Conflict handling | **Margin stronger** | Margin merges fields and asks only about real clashes. Driftwise keeps two whole copies, which is also safe |
| Offline reliability | Equivalent | Both keep a queue and test hundreds of random failures |
| Migration safety | **Margin stronger** | Margin's rehearsal covers a cut connection, people saving meanwhile, and going back. Driftwise keeps a list of applied migrations inside the database, which Margin doesn't |
| Backup and recovery | **Margin stronger** | Tested encrypted backup and restore. None found in Driftwise. Margin's isn't scheduled yet |
| Performance | Not enough evidence | Margin was measured to 1.6 million records; no measurements found for Driftwise |
| Scalability | Not enough evidence | As above |
| Automated security testing | **Margin stronger** for the database, **Driftwise stronger** for sign-in | Margin: rights, rules and real parallel writes on every push. Driftwise's 17 database checks are run by hand, but on a real Supabase project, which Margin's never were. Its sign-in has more tests |

Driftwise keeps sign-in tokens in a cookie that page scripts can't read. Margin has no server, so its tokens are in the browser's storage. That is a real advantage of Driftwise.
