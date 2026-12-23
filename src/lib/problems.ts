import { driver } from '../services/storage'

/**
 * A short list of what went wrong, kept on this device only. Margin sends it nowhere: people can copy it
 * (Settings → Data → Problem report) and give it to whoever helps them.
 *
 * It must never hold anything from the planner. Error messages can quote what somebody typed, so only
 * the kind of error, a code and the place in Margin's own files are noted.
 */
export type Problem = { at: string; what: 'crash' | 'page' | 'sync' | 'sign-in' | 'storage'; code: string; times: number }
const KEY = 'problems', MOST = 30

/** "TypeError assets/Tasks-abc.js:1:2345": which error and where, without its message. */
export function describe(e: unknown): string {
  if (!(e instanceof Error)) return typeof e
  const name = /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : 'Error', at = /assets\/[\w.-]+\.js:\d+:\d+/.exec(e.stack ?? '')?.[0]
  return at ? `${name} ${at}` : name
}
export function noteProblem(what: Problem['what'], code: string) {
  try {
    const list = driver.get<Problem[]>(KEY) ?? [], at = new Date().toISOString(), text = code.replace(/[^\w .:/-]/g, '').slice(0, 90), last = list.at(-1)
    driver.set(KEY, last && last.what === what && last.code === text ? [...list.slice(0, -1), { ...last, at, times: last.times + 1 }] : [...list, { at, what, code: text, times: 1 }].slice(-MOST))
  } catch { /* noting a problem must never cause one */ }
}
export const problems = () => driver.get<Problem[]>(KEY) ?? []
export function problemReport() {
  const list = problems()
  return [`Margin ${__VERSION__}, ${new Date().toISOString()}`, navigator.userAgent, `online ${navigator.onLine}, installed ${matchMedia('(display-mode: standalone)').matches}, ${innerWidth}x${innerHeight}`,
    ...(list.length ? list.map(p => `${p.at} ${p.what} ${p.code}${p.times > 1 ? ` (${p.times} times)` : ''}`) : ['No problems noted.'])].join('\n')
}
