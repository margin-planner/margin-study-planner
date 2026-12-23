# Known limitations

## Sync
- Changes from another device appear within a minute, not instantly.
- The same setting changed on two devices: the newer choice wins and the person is told. The older value is not kept.
- While a conflict is unanswered, "this device's" version is only on that device. Signing out warns about it.
- If a new record's first request is stuck on the way for longer than 15 seconds and the person deletes the record in that moment, it can reappear once. Ruling this out needs a list of
  deleted ids in the database, which would also block Undo; not worth it for so rare and harmless a case.
- Undoing a deletion while the connection fails, when another device changed that record in the same moment, can lead to a question that wasn't necessary. Nothing is lost.
- If the account is deleted on another device, this one shows "Offline" until its sign-in runs out, at most an hour. Nothing it sends is stored.

## Storage in the browser
- A browser holds about 14,000 records per site. Larger accounts work, but the largest lists are then downloaded on each visit (18,000 sessions: 2.5 s in a test without internet delay), and are
  not there when Margin is opened offline. Unsent work is always stored. Only if even that doesn't fit does Margin warn.
- A backup file can be 50 MB and hold 85,000 records, a calendar file 5 MB. A guest who imports more than the browser can store is warned.
- Safari may delete a guest's planner after 7 days without a visit, unless Margin is on the home screen ([SAFARI.md](SAFARI.md)).
- Guests have only this storage. Clearing the browser deletes their planner.
- It isn't encrypted: whoever can use the browser profile can read it. Sign out on shared computers.

## Accounts
- Sign-in by email only, no password, so there is nothing to reset. No Google sign-in and no second factor.
- An old sign-in link works only in the browser that asked for it. Codes work anywhere.
- Changing the email address of an account isn't possible in the app.

## Features
- After jumping to another page from inside a dialog, one press of Back can do nothing.
- Reminders only while Margin is open.
- Imported calendars: daily and weekly repeats for 200 days; of other repeats only the first date. Exported files don't update by themselves.
- Repeating tasks show one open occurrence at a time.
- English only.

## Operation
- Free Supabase plan: no backups by Supabase, pause after about a week without use, limited capacity. Our own backup works only while a PC runs it.
- No error reports are collected, so problems are only known when somebody tells us.
- Local speed measurements don't show Supabase's speed.
- Previews of branches have no accounts until a test project is set up for them. `npm run dev` uses whatever `.env.local` names, also the live project: use test accounts.
- `legacy/`, the first version, is still in the repository and not used.
