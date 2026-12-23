# Safari, iPhone and WebKit

**Real Safari, iPhone and iPad: not tested.** The automatic tests use WebKit, Safari's engine, in the build Playwright makes for Linux and Windows. It shares the page engine with Safari, not the network part,
storage rules, app switching or the keyboard of a real device.

## The hanging page loads (December 2026)
**What happened:** on GitHub some WebKit tests ran out of time, each time at a different test but at the same step: an empty page, then opening Margin. The server had answered; the page never appeared.

**Cause:** the header `Cross-Origin-Opener-Policy: same-origin`, together with a fault in WebKit. The header makes the browser change to a new process when it comes from a page without it. In WebKit such a load sometimes never
finishes, more often on a busy computer: [WebKit bug 327297](https://bugs.webkit.org/show_bug.cgi?id=327297), open in December 2026, reported for the Linux versions; Safari on Apple devices has not been tried there.

| Measured on GitHub's Linux computers, 21 December 2026 | Pages opened | Hung |
|---|---|---|
| From an empty page, **with** the header (6 runs) | 3,899 | 26 |
| of these: a plain page **without any code of Margin** | 2,192 | 13 |
| From an empty page, **without** the header (2 runs) | 1,770 | 0 |
| By a normal link on another website, **with** the header (4 runs) | 4,220 | 0 |
| By a normal link on another website, **without** the header | 1,010 | 0 |

So people who follow a link were most likely never affected; whether typing the address into a new, empty tab is, can only be seen in real Safari.
After the change the whole WebKit suite passed 5 times in a row (49 of 49 each time), and the tests that used to hang 100 times out of 100.

**What was done:** the header was removed from `vercel.json`, and a unit test keeps it out. It protects sites that open or are opened as pop-up windows and hand over secrets there. Margin opens no windows, has no sign-in window, can't be
put into a frame (`frame-ancestors 'none'`), and shares no memory between sites. What is given up: another website that opens Margin in a window can see that this window exists and send it to another address; it can't read or change anything in it.
It can come back when the WebKit bug is fixed.

## Prepared for Safari, still to be checked on a real device
| Topic | In Margin | Check by hand |
|---|---|---|
| Safari deletes a site's data after 7 days without a visit (not for sites on the home screen) | Guests in Safari are told so in Settings; accounts have everything in the cloud | The hint appears in Safari, not in the installed app |
| Safari on a phone freezes background tabs | Another tab goes on syncing after 20 seconds (`one-tab.ts`); a page brought back by "Back" looks for changes at once | Two tabs, switch apps for some minutes, come back |
| Notch and home bar | The page uses the whole screen and keeps clear of both | Upright and sideways, in Safari and from the home screen |
| Zooming into fields | Fields have 16 px text on phones | Tap into every kind of field |
| "Back" by swiping from the edge | Closes an open dialog first, and asks if something was typed (`src/lib/back.ts`) | Swipe back with a half-filled form open |
| The keyboard covers half the screen | Dialogs are limited to the visible height; on Android the page shrinks above the keyboard | New task with the keyboard open: can "Add task" be reached? |
| The installed app has its own storage, separate from Safari | A guest's planner does not come along | Sign in, or take it along with a backup file |
| Notifications | Only in the installed app, and only while it is open | Settings → Reminders |
| Flight mode, weak connection | "Offline" at once, work is sent later | Rows 6, 7 and 12 in [CROSS_DEVICE_TESTING.md](CROSS_DEVICE_TESTING.md) |

## When a browser test fails on GitHub
The commit shows for each failed test: the error, the browser's version, where the pages were, console errors, failed requests, and the longest steps. The job keeps a trace and a screenshot for 7 days ("browser-traces").
Tests are never repeated automatically: a test that fails now and then is a finding.
