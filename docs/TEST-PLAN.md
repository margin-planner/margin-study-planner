# Checks with real accounts and devices

The automated tests use a stand-in for Supabase. These checks are for what they can't prove. Do them after the
migrations and email are set up: first on a Vercel preview, then on the live site. Use accounts made for testing.
Write the date, device and result; "not tested" is a valid result, a guess isn't.

| # | Check | Expected | Result |
|---|---|---|---|
| 1 | New address (Gmail, Outlook, school): ask for a code | Arrives within a minute, not in spam | |
| 2 | Wrong code; code older than 10 minutes | Clear message, no sign-in | |
| 3 | Right code | Signed in, "Saved to your account" | |
| 4 | An account from before 2.0 signs in | Everything still there: compare the numbers of tasks and sessions | |
| 5 | Two people, two browsers | Neither sees anything of the other | |
| 6 | Person A signs out, B signs in, same browser | Nothing of A visible, not even the name | |
| 7 | Guest makes 3 things, then signs in | Asked first; all 3 arrive; asked only once | |
| 8 | Laptop and phone, same account: change different fields of one task | Both changes kept | |
| 9 | Same field on both | A question with both versions, nothing lost | |
| 10 | Flight mode: add, finish a timer, reload, back online | "Offline: N waiting", then saved, nothing lost | |
| 11 | Delete a test account | Gone in Supabase → Authentication, and its rows from the tables | |
| 12 | Install on Android and on iPhone (Share → Add to Home Screen), open in flight mode | Opens with the planner | |
| 13 | Release a new version while a tab is open | "A new version of Margin is ready", reload works | |
| 14 | Browser console on every page | No security-policy errors | |

Devices: Chrome, Firefox and Safari on a computer; Chrome on Android; Safari on iPhone.
