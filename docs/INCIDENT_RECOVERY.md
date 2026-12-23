# When something serious happens

Three rules: **stop the cause first, change nothing by hand in the live database, write down times.** Unsent work of signed-in people is safe on their devices.

## First five minutes
1. `node scripts/health.mjs` : what is down, the site, the sign-in service or the database?
2. Did something change just before: a deployment, a migration, a setting? Undo that first ([runbook](PRODUCTION_DEPLOYMENT_RUNBOOK.md), section 8).
3. Weigh it:

| | Example | Act |
|---|---|---|
| **Critical** | Somebody sees another person's data; data disappears for several people; a secret key is public | At once, below |
| **High** | Nobody can sign in; the site is down; sync fails for all | Within the hour |
| **Medium** | One page or one browser is broken | Next release |

## Somebody can see other people's data
1. Supabase → Project Settings → **Pause project** (Margin goes on offline on every device; nothing is lost).
2. Note who saw what and when. Don't delete logs.
3. In a copy, never live: run `supabase/checks/after_migrations.sql`. Lines 1 to 8 name the missing protection.
4. Fix it with a new migration, tested, then resume the project and run the check again.
5. Tell the people affected, plainly, what was visible. In many countries the data protection authority must be told within 72 hours: ask somebody who knows the law.

## Data is missing or wrong for many
1. Vercel → promote the previous deployment, if a new one may be the cause.
2. Make a backup of the state as it is: `backup.mjs create`.
3. `backup.mjs drill` with the last good file shows what it holds.
4. Restore it into a **new** project, compare, then switch: [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md), "When the database is lost". Never into the live one; the tool refuses that anyway.

## A key or password got out
| What | Do | Effect |
|---|---|---|
| Database password | Supabase → Database → Settings → reset | Update the backup's env file |
| Secret / service_role key | Supabase → API Keys → revoke | None: Margin never uses it |
| Email service key | Revoke it there, put a new one into Supabase | Emails stop until then |
| Backup passphrase | New passphrase, new backup, delete the old files | Old files are readable for whoever has both |
| Publishable key | Nothing: it is public by design | – |
| Somebody's GitHub, Vercel or Supabase login | Change the password, end all sessions, check recent changes | – |

## Afterwards
Write a line for each: what happened, since when, who was affected, the cause, what stops it from happening again. A new test for every fault in the code.
During the 10 days after a release, anything critical starts the count again ([RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)).

**Practised so far:** cut-off migrations, cut-off backups and restores, going back, all on an isolated database. **Never practised:** any of it on the live project.
