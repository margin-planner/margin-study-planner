# Margin

A calm study planner: timetable, deadlines, focus timer, goals and simple analytics.
It works without an account. Signing in (optional) keeps the planner in step across devices.

Live: https://margin-study-planner-pied.vercel.app

## Run it

You need Node 24 or newer.

```
npm install
npm run dev
```

Without keys Margin runs in guest mode. For accounts, copy `.env.example` to `.env.local` and fill in:

| Variable | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → Data API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys (the **publishable** key) |

Both end up in the website's code, which is fine for these two. The secret / `service_role` key must
never be used in this project. On Vercel, set the same two and redeploy: they are read when building.

## Check it

| Command | What it does |
|---|---|
| `npm run check` | Types, lint, unit and database tests, production build |
| `npm test` | Unit and database tests only (about 10 seconds) |
| `npm run test:browser` | Builds a test copy and drives it in Chrome, Firefox and WebKit (several minutes). Add `-- --project=chrome` for one |
| `node tests/speed/measure.mjs https://…` | Loading time on a simulated slow phone |

No test touches the real Supabase project. Database tests run the files in `supabase/migrations/` in a
temporary Postgres in memory. Browser tests use `tests/support/fake-supabase.ts`, a stand-in that answers
like Supabase from that same database. It can't prove that the live project is set up correctly: check a
real sign-in after every change to authentication ([docs/TEST-PLAN.md](docs/TEST-PLAN.md)). GitHub runs all of this on every pull request.
The first time, run `npx playwright install firefox webkit`. WebKit is Safari's engine, not Safari itself.

## How it fits together

```
pages → services → repository ─┬─ guest:     this browser (margin:v1:tasks …)
                               └─ signed in: sync engine → this browser (margin:v1:acct:<id>:…) → Supabase
```

- **`src/services/`** is what pages call. **`src/state/store.ts`** is the in-memory copy they read.
- **`src/sync/engine.ts`** keeps an account's copy on this device and in the cloud the same.
- **`src/lib/`** holds plain rules without screens: dates, repeats, priorities, goals, reminders, calendar files.

### Decisions worth knowing

- **Saved on the device first.** Every change is stored locally with a note that it still has to be sent.
  Pages never wait for the network, and unsent work survives reloads and days offline.
- **No silent overwriting.** An edit is sent as "change these fields, if the record is still the version I
  started from" (`updated_at`). Otherwise both versions are merged field by field. A field changed in both
  places becomes a question for the person, and both answers are kept until they choose.
- **Guest and account data are stored apart.** Guest work is only added to an account after asking.
  Signing out removes the account's data from the device, and warns if something isn't saved yet.
- **Security lives in the database.** Row Level Security limits every request to the person's own rows. The
  checks in the app are for clear messages, not for safety.
- **Goals and repeating tasks need no server job.** The device rolls them over, and gives a repeated task the
  same id everywhere, so two devices can't create it twice.
- **The service worker caches only the site's own files,** never anything from Supabase.

## Change the database

Add a new numbered file in `supabase/migrations/` (never edit one that has been applied), enable RLS with
own-row policies for new tables, extend `tests/db/`, run `npm test`, then run the file in the Supabase SQL Editor.
**Apply migrations before deploying code that needs them.** How, and how to go back: [docs/DATABASE.md](docs/DATABASE.md).

| File | Status on the live project |
|---|---|
| `0001_initial_schema.sql` | Applied December 2026 |
| `0002_limits_and_features.sql` | **Not applied.** Needed before deploying Margin 2.0 |
| `0003_delete_account.sql` | **Not applied.** Needed for "Delete account" |

## Known limits

- Opening offline shows what is already on this device. Work done offline is sent once the connection is back; two devices only meet through the account.
- Other devices update when you come back to the tab, not instantly.
- If the same setting is changed on two devices, the last one wins. Planner records never work like that.
- Reminders only appear while Margin is open.
- A browser keeps about 5 MB per site. Margin warns when it is full.
- The planner is not encrypted in the browser: anyone who can use that browser profile can read it. Sign out on shared computers.
- Imported calendars: daily and weekly repeats for the next 200 days; of other repeats only the first date.

## Release

[docs/LAUNCH.md](docs/LAUNCH.md) has the steps, [docs/EMAIL.md](docs/EMAIL.md) the sign-in emails.
