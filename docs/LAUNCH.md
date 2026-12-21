# Launch checklist for Margin 2.0

Nothing is done unless it is ticked. Never put a key or password in this file. The order matters.

- [ ] **1. Code on GitHub:** push `margin-2.0`, open a pull request, all checks green (three jobs, listed below).
- [ ] **2. Database:** backup, then `0002` and `0003`. Steps and the way back: [DATABASE.md](DATABASE.md).
- [ ] **3. Email:** domain, sender, email text, code settings: [EMAIL.md](EMAIL.md).
- [ ] **4. Try it on the Vercel preview** of the pull request with real accounts: [TEST-PLAN.md](TEST-PLAN.md). Add the preview
      address to Supabase's Redirect URLs only if you test old email links. Preview and live share one database: use test accounts.
- [ ] **5. Protect `main`** (below), then merge the pull request. Vercel deploys it by itself.
- [ ] **6. Repeat the test plan on the live site.** Only then tell people about it.

## Protect main
GitHub → Settings → Rules → Rulesets → New branch ruleset, target `main`, enforcement Active:
- Restrict deletions; block force pushes
- Require a pull request, with 1 approval if both of you are active (0 if one person must be able to release alone)
- Require status checks: `Types, lint, unit and database tests, build`, `Browser tests (chrome)`, `Browser tests (firefox, webkit, phone)`; branches must be up to date

Also: Settings → Code security → turn on secret scanning with push protection, and Dependabot alerts. The repository is
public: that is fine for this code, but no issue, commit or pull request may contain personal data.

## Vercel
`vercel.json` sets the build, output folder, security headers and caching. Check once that the project's Root Directory is `./`
and that both variables exist for Production **and** Preview: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
Pages are `#` addresses, so no redirect rules are needed.

## If something goes wrong
- **The site:** Vercel → Deployments → the last good one → Promote to Production. Takes seconds. The old version ignores
  2.0's data areas in the browser, so unsent 2.0 work waits there until 2.0 is back.
- **The database:** `supabase/rollback/0002_0003_safe.sql`, see [DATABASE.md](DATABASE.md).
- **Emails:** see Resend → Logs. Switching the custom sender off stops all public sign-ins, but people already signed in keep working.
