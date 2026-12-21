# Data ownership and security

## Who may do what
| Role | Rights (after `0004`) |
|---|---|
| `anon`: visitors | None on any table or function |
| `authenticated`: signed in | Read, add, change and delete **their own** planner records. Read their profile and settings, change single fields of them. Call `sync_state()` and `delete_my_account()` |
| `service_role`: the secret server key | None. Margin has no server and never uses this key |

## The layers, each tested on its own
1. **Rights** say what may be done at all. Before `0004` they came from Supabase's defaults, which allowed more than needed.
2. **Row Level Security** says for which rows: all 32 policies are for signed-in people only and are exactly `owner = auth.uid()`. The number
   doesn't matter, the content does; `tests/db/sync-and-rights.test.ts` compares each policy with that rule, and a new table without security fails a test.
3. **Ownership can't change:** a trigger refuses a new owner or id, links are checked together with the owner.
4. **The app** checks before and after each request who is signed in (see [SYNC_ENGINE.md](SYNC_ENGINE.md)).

## Sessions
| Case | Result |
|---|---|
| Sign-in runs out or is ended elsewhere | Noticed; back to guest mode. Unsent work stays in that account's area until the same person returns |
| Sign out | The account's data and sign-in are removed from the browser. Warns if something isn't saved. Other tabs follow |
| Another person signs in in another tab | Tabs of the first person stop at once |
| Delete account | Needs a fresh code from the last 15 minutes, checked in the database |

Margin signs people in **by email only**, with a code or a link. There is no Google sign-in in Margin.

## What is where
- The publishable key is in the website. That is its purpose; the layers above protect the data, not the key.
- The sign-in token and the working copy are in the browser's storage, **not encrypted**. Someone who can use the same browser profile can read them,
  also after a sign-in has run out. On shared computers: sign out. The content security policy lowers the risk of foreign scripts reading them.
- The problem report holds error codes and places in Margin's own files, never a message (it could quote what somebody typed). It stays on the device until the person copies it.
- Nothing personal is in web addresses, in the offline cache, or sent to any log service. The browser's own console may show error texts from the database, without contents.

- The page may only talk to Margin's own Supabase project (`connect-src` in `vercel.json`), so even a foreign script could not send data elsewhere that way. A preview with another project needs its address there.
- Test copies of the site can't reach the live database: a preview built with the live keys drops them, and the browser checks the address again (`src/lib/live.ts`). The build stops if a `VITE_` setting holds a secret key.
- Queries are built by Supabase's client with parameters; the database functions take no input. There is no place to inject SQL.
- Margin uses no Supabase Storage, Realtime or Edge Functions.

## Not covered
No limit on requests per person beyond Supabase's own; no second factor; the people who run the Supabase project can read the database.
