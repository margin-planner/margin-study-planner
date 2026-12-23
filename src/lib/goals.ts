import type { DateStr, Goal, GoalPeriod } from '../types'
import { fromDateStr, startOfWeek, toDateStr } from './date'
import { joinHistory } from '../sync/merge'

/** First day of the day or week a goal's progress counts for. Long-term goals never reset. */
export const periodStartFor = (period: GoalPeriod, today: DateStr, weekStartsOn: 0 | 1): DateStr | undefined =>
  period === 'daily' ? today : period === 'weekly' ? toDateStr(startOfWeek(fromDateStr(today), weekStartsOn)) : undefined

/**
 * What to change when a daily or weekly goal's period is over: progress starts at 0 again and
 * the old result goes into its history. Null when nothing changes. Dates are this device's
 * local dates; a device that is behind (another time zone) never turns a goal back.
 */
export function rollGoal(g: Goal, today: DateStr, weekStartsOn: 0 | 1): Partial<Goal> | null {
  const now = periodStartFor(g.period, today, weekStartsOn)
  if (!now) return null
  // Goals from before periods were recorded: use the day they were last touched.
  const was = g.periodStart ?? periodStartFor(g.period, toDateStr(new Date(g.updatedAt)), weekStartsOn)!
  if (was >= now) return g.periodStart ? null : { periodStart: was }
  return { progress: 0, completed: false, completedAt: undefined, periodStart: now, history: joinHistory(g.history, [{ start: was, progress: g.progress, target: g.target }]) }
}

/** How many of the last periods reached their target. */
export function goalRecord(g: Goal, last = 7) {
  const h = (g.history ?? []).slice(-last)
  return { met: h.filter(x => x.progress >= x.target).length, of: h.length }
}
