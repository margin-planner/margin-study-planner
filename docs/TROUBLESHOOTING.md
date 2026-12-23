# Troubleshooting

## What people see
| Message or problem | Cause | Do |
|---|---|---|
| No code arrives | Until an own sender is set up, Supabase only writes to members of its team, 2 emails an hour. Later: spam folder, a limit, a wrong address | [EMAIL.md](EMAIL.md); Supabase → Logs → Auth; the email service's own log |
| "Too many emails or tries just now" | One email per address and minute, and the limit per hour | Wait. If it happens to many: raise the limit, see "Before opening it to everybody" in EMAIL.md |
| "That code is wrong or has expired" | An older email was used, or time ran out | "Send again", use the newest one |
| "Offline: N changes waiting" with working internet | The account service doesn't answer: project paused or down | Supabase dashboard → Restore; status.supabase.com. Nothing is lost, it is sent later |
| "Sync failed" next to a record | The account refused it: too long, a limit, a double subject name | The reason is shown next to it in Settings. Change the record |
| "N changes made in an account are waiting on this device" | The sign-in ended before they were sent | Sign in with the same address |
| "Changed on two devices" | Changed on two devices | Choose in Settings. Both are kept until then |
| No "Account" part in Settings | The site was built without keys, or it is a preview or another `vercel.app` address (on purpose) | Live site: check both Production variables, redeploy. Address changed: `src/lib/live.ts` |
| Old version after a deployment | The installed copy updates in the background | Reload when "new version" is offered, or close all its tabs once |
| Storage warning | The browser is full | Sign in, wait for "Synced", or download a backup |

## When building or testing
| Problem | Cause |
|---|---|
| Build stops: "holds a SECRET Supabase key" | Wrong key in a `VITE_` setting. Use the publishable one, and **replace** the secret one in Supabase: it has been copied somewhere it doesn't belong |
| "Test copy: built without accounts" | A Vercel preview with the live keys. Intended |
| "Found another Vite build process" | Two builds at once. Run them one after the other |
| "Could not connect" or timeouts in browser tests | Several test runs at once: they share one stand-in server and the computer. Run one project at a time |
| Firefox: "Permission denied" on Windows | Windows' app control blocks Playwright's Firefox. Don't switch it off; GitHub runs these tests |

## Database
| Problem | Do |
|---|---|
| "deadlock detected" or "lock timeout" in a migration | Nothing was changed. Run the file again |
| "already exists" | That file was applied before. Nothing was changed. `supabase/checks/after_migrations.sql` tells what is there |
| A line says `NOT OK` | Don't deploy. Lines 9 to 14 name the missing part; line 11: run part 2 of `0004` again. Lines 1 to 8 are about security: compare with `0001` and `0004` first |
| Backup tool messages | They say what to do. More in [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) |
