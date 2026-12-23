import type { Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter'

/**
 * For GitHub: shows on the commit which steps of a failed test took longest, and the slowest tests of the run.
 * So "ran out of time" can be told apart: one step that hangs is a fault, everything slow is a busy computer.
 */
export default class SlowReporter implements Reporter {
  private tests: [string, number][] = []
  onTestEnd(test: TestCase, result: TestResult) {
    const name = `[${test.parent.project()?.name}] ${test.title.slice(0, 70)}`
    this.tests.push([name, result.duration])
    if (result.status === test.expectedStatus) return
    const said = result.attachments.find(x => x.name === 'what the browser said')?.body; if (said) this.say(`Browser in ${name}`, said.toString())
    const all: TestStep[] = [], walk = (xs: TestStep[]) => { for (const x of xs) if (x.steps.length) walk(x.steps); else all.push(x) }
    walk(result.steps); const sum = all.reduce((n, x) => n + Math.max(0, x.duration), 0)
    this.say(`Steps of ${name}`, `${result.status} after ${result.duration} ms; ${all.length} steps, on average ${Math.round(sum / Math.max(1, all.length))} ms. Longest: ${this.top(all.map(x => [x.title.slice(0, 80), x.duration]), 8)}`)
  }
  onEnd() { this.say('Slowest tests', `${this.tests.length} tests, on average ${Math.round(this.tests.reduce((n, x) => n + x[1], 0) / Math.max(1, this.tests.length))} ms. ${this.top(this.tests, 8)}`) }
  private top = (xs: [string, number][], n: number) => [...xs].sort((a, b) => b[1] - a[1]).slice(0, n).map(([t, ms]) => `${ms} ms ${t}`).join(' | ')
  private say(title: string, text: string) { const safe = (s: string) => s.replace(/%/g, '%25').replace(/\r?\n/g, ' '); console.log(`::notice title=${safe(title).replace(/[:,]/g, ' ')}::${safe(text)}`) }
}
