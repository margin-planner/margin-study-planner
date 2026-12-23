import type { BaseEntity, CollectionName } from '../types'
import { store } from '../state/store'
import { today } from '../lib/date'
import { readIcs, toIcs } from '../lib/ics'
import { checkRecord } from './validate'
import { currentArea, getAccount } from './account'
import { repositories } from './repository'
import { driver } from './storage'
import { newId, stableUuid } from './ids'
import { exportData } from '.'

/** Getting data in and out: Margin's own backup file (JSON) and calendar files (ICS). */
// (An account may hold 20,000 records of one kind, so its own backup must fit.)
const BIGGEST = { backup: 50_000_000, calendar: 5_000_000 }, MOST = 85_000
export const checkSize = (kind: keyof typeof BIGGEST, size: number) => { if (size > BIGGEST[kind]) throw new Error(`That file is too large (${BIGGEST[kind] / 1e6} MB at most).`) }
const ORDER: CollectionName[] = ['subjects', 'timetable', 'tasks', 'events', 'sessions', 'goals']

function save(name: string, type: string, text: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }))
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
export const downloadBackup = () => save(`margin-backup-${today()}.json`, 'application/json', exportData())
export const downloadCalendar = () => save(`margin-${today()}.ics`, 'text/calendar', toIcs({ events: store.get('events'), tasks: store.get('tasks'), timetable: store.get('timetable') }, today()))

export interface Plan { items: [CollectionName, BaseEntity[]][]; total: number; there: number; bad: string[] }

/** Read a backup without changing anything yet, so the person can see what would happen. */
export async function readBackup(text: string): Promise<Plan> {
  checkSize('backup', text.length)
  let file: { app?: string; version?: number; data?: Record<string, unknown> }
  try { file = JSON.parse(text) } catch { throw new Error("That file isn't a Margin backup.") }
  if (file?.app !== 'margin' || file.version !== 1 || !file.data || typeof file.data !== 'object') throw new Error("That file isn't a Margin backup.")
  const plan: Plan = { items: [], total: 0, there: 0, bad: [] }, account = getAccount(), me = account.status === 'signed-in' ? account.userId : ''   // (imported ids are renamed per account)
  for (const name of ORDER) {
    const list = file.data[name], have = new Set((store.get(name) as BaseEntity[]).map(x => x.id)), seen = new Set<string>(), ok: BaseEntity[] = []
    if (list === undefined) continue
    if (!Array.isArray(list)) throw new Error("That file isn't a Margin backup.")
    for (const x of list) {
      const c = checkRecord(name, x)
      if (!c.ok) plan.bad.push(`${String((x as { title?: string; name?: string })?.title ?? (x as { name?: string })?.name ?? name).slice(0, 60)}: ${c.why}`)
      else if (have.has(c.record.id) || seen.has(c.record.id) || (me && have.has(await stableUuid(me, c.record.id)))) plan.there++
      else { seen.add(c.record.id); ok.push(c.record) }
    }
    plan.items.push([name, ok]); plan.total += ok.length
  }
  if (plan.total > MOST) throw new Error('That file has too many records.')
  return plan
}
/** Adds what isn't there yet. Nothing is replaced or removed. Returns how many were added. */
export async function applyBackup(plan: Plan) {
  let n = 0
  for (const [name, items] of plan.items) { n += await repositories[name].seed(items as never); await store.refresh(name) }
  return n
}

/** The same calendar entry always gets the same id for this person, so importing a file twice adds nothing. */
async function owner() {
  const area = currentArea()
  if (area) return area
  let me = driver.get<string>('guest-id')
  if (!me) { me = newId(); driver.set('guest-id', me) }
  return me
}
export async function readCalendar(text: string): Promise<Plan & { skipped: number }> {
  checkSize('calendar', text.length)
  const { events, skipped } = readIcs(text, today()), me = await owner(), now = new Date().toISOString(), plan: Plan & { skipped: number } = { items: [], total: 0, there: 0, bad: [], skipped }
  if (events.length > MOST) throw new Error('That file has too many events.')
  const have = store.get('events'), ids = new Set<string>(have.map(e => e.id)), mine = new Set([...have, ...store.get('tasks'), ...store.get('timetable')].map(x => `${x.id}@margin`))
  const looks = new Set(have.map(e => `${e.title}|${e.date}|${e.start ?? ''}`)), ok: BaseEntity[] = []
  for (const { uid, ...e } of events) {
    const id = await stableUuid(me, `ics:${uid}`), look = `${e.title}|${e.date}|${e.start ?? ''}`
    if (ids.has(id) || mine.has(uid.split('|')[0]) || looks.has(look)) { plan.there++; continue }
    const c = checkRecord('events', { ...e, id, origin: 'user', createdAt: now, updatedAt: now })
    if (c.ok) { ids.add(id); looks.add(look); ok.push(c.record) } else plan.bad.push(`${e.title.slice(0, 60)}: ${c.why}`)
  }
  plan.items = [['events', ok]]; plan.total = ok.length
  return plan
}
export async function applyCalendar(plan: Plan) {
  const n = await repositories.events.seed(plan.items[0][1] as never, true)
  await store.refresh('events')
  return n
}
