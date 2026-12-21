# Sync engine

`src/sync/engine.ts`, tested by `tests/unit/engine.test.ts`, `tests/browser/sync.spec.ts` and `devices.spec.ts`.

## One change, step by step
1. It is written to the device, with a note of what must still be sent. The page updates at once.
2. The note is sent: a new record with an id made on the device; an edit as "these fields, if the version is still X"; a deletion the same way.
3. Only the server's answer removes the note. Until then the status is "Saving…" or "Offline: 2 changes waiting", never "Synced".

The note holds the whole record. If the browser's space runs out, lists that can be downloaded again are given up first, never the notes (`accountStorage` in `storage.ts`). Every note has its own
entry, so two tabs that write at the same moment can't wipe out each other's; if both touch the same note, sending gives way to the person.

Notes survive a reload, a crash and days offline. After a failure the next try comes after 3 seconds, then 6, 12 … at most 5 minutes, or at once when the connection returns.

## Finding out what changed elsewhere
```
 every minute while visible, on return to the tab, when back online:
   sync_state()  → per list: how many records, when was the newest change     (one request, under 1 kB)
     same as last time?            → done
     something newer?              → fetch only records changed since the last visit (minus one minute, for saves that were under way)
     the number is still different → fetch the ids, find what was deleted elsewhere
```
A new device downloads everything once, in pages of 1,000 that are shown as they arrive. If that breaks off, it starts again; what arrived stays visible.
Without migration `0004` the engine downloads everything on each visit and doesn't ask every minute.

Many records with the same change (a cleared list, a deleted subject) go in packets of 100: first a look at which are still the expected version, then one request that leaves out whatever changed after that look.

`tests/unit/engine.test.ts` tries all this 2,000 times with random actions, two tabs, another device and a connection that keeps failing (5,200 further runs by hand, 21 December 2026): nobody's last word may be missing.

## When two devices disagree
| Situation | What happens |
|---|---|
| Different records | Both kept |
| Different fields of one record | Merged. Fields that belong together (start and end, done and when) move as one |
| The same field | The account's version stays, the other one is kept on its device, and the person chooses |
| Deleted here, changed there | Not deleted, with a message |
| Changed here, deleted there | Kept, with a message |
| The same new subject twice | Becomes one, links follow |
| The same repeating task finished twice | One next task: its id is worked out from the series and the date |
| Two running timers | The newer one runs; the time of the other is saved to its session |
| A daily goal that already restarted on one device | The newer day counts, the older result goes into the history |
| Settings | Merged per setting and per reminder switch. The same one on both: the newer **choice** wins, whichever device came online first, and the person is told |
| A form was open while another device changed the record | Only what the person changed in the form is saved (`amend`). The same field: a question |
| "Undo" while the deletion is on its way | The record is put back in the account |
| The answer to an edit gets lost and the person goes on typing | First a look whether the edit arrived, so nobody is asked about their own words |
| Deleted, undone, and meanwhile brought back by another device with an old copy | A question |
| Settings the database refuses | Set back to the account's, with a message; never tried for ever |
| A late edit or deletion that arrives after a newer one | Refused by the version check |

A CRDT was not used: people edit whole fields, not single letters in a shared text, so versions and a question are enough and much simpler.

## Changing accounts
Each account has its own area in the browser. An engine belongs to one account for its whole life and is stopped before another starts.
Before and after every request it checks that this person is still the one signed in in this browser; if not, the answer is thrown away and nothing more is sent.
Requests carry the token of the person who made them, new records also name the owner, and the database refuses anything else.

## Guest work
After signing in, Margin asks whether earlier work on this browser should be added. If yes, it is added with ids that are always the same for this person,
so doing it twice adds nothing. The guest copy is removed only after a **separate** question to the account confirms that each record is really there.

## Known limits
See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
