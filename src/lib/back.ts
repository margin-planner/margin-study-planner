/**
 * The Back button closes an open dialog first, as people expect on a phone, instead of leaving the page with
 * whatever was typed. Every open dialog has an entry in the browser's history, marked with its number.
 */
interface Held { id: number; leave: () => boolean }
const open: Held[] = [], at = (): number | undefined => (history.state as { dialog?: number } | null)?.dialog
let last = 0

/** `leave`: Back was pressed. Returns false if the dialog stays (it asks first). The result undoes this when the dialog closes. */
export function holdBack(leave: () => boolean): () => void {
  const id = ++last, now = at(); open.push({ id, leave })
  if (now !== undefined && !open.some(x => x.id === now)) history.replaceState({ dialog: id }, '')   // the entry of one that closed just now
  else history.pushState({ dialog: id }, '')
  return () => { open.splice(open.findIndex(x => x.id === id), 1); setTimeout(() => { if (at() === id) history.back() }) }
}
addEventListener('popstate', () => {
  const top = open.at(-1), now = at()
  if (top && now !== top.id) { if (!top.leave()) history.pushState({ dialog: top.id }, '') }
  else if (!top && now !== undefined) history.back()                                                // left over from a dialog that is gone
})
if (at() !== undefined) history.replaceState(null, '')                                              // the page was reloaded with a dialog open
