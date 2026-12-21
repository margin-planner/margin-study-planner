import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Account, device } from '../support/world'

beforeEach(() => {
  const disk = new Map<string, string>(); vi.stubGlobal('localStorage', { get length() { return disk.size }, key: (i: number) => [...disk.keys()][i], getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => disk.set(k, v), removeItem: (k: string) => disk.delete(k) })
  vi.stubGlobal('__VERSION__', 'test'); vi.stubGlobal('matchMedia', () => ({ matches: false })); vi.stubGlobal('innerWidth', 1); vi.stubGlobal('innerHeight', 1)
})
afterEach(() => vi.unstubAllGlobals())

it('the problem report never holds what somebody typed', async () => {
  const { describe, noteProblem, problemReport, problems } = await import('../../src/lib/problems')
  let e: unknown; try { JSON.parse('my secret diary') } catch (x) { e = x }
  noteProblem('crash', describe(e)); noteProblem('crash', describe('my secret diary')); noteProblem('crash', describe(Object.assign(new Error('my secret diary'), { name: 'my secret name' })))
  const at = new Error('my secret diary'); at.stack = 'Error: my secret diary\n at f (https://x/assets/Tasks-a1.js:1:22)'; expect(describe(at)).toBe('Error assets/Tasks-a1.js:1:22'); noteProblem('page', describe(at))
  expect(problemReport()).not.toContain('secret'); expect(problems().map(p => p.code)).toEqual(['SyntaxError', 'string', 'Error', 'Error assets/Tasks-a1.js:1:22'])
  for (let i = 0; i < 100; i++) noteProblem('sync', `50${i % 2}`); expect(problems()).toHaveLength(30); for (let i = 0; i < 5; i++) noteProblem('sync', '503'); expect(problems().at(-1)).toMatchObject({ code: '503', times: 5 })
})
it('the sync engine reports codes, not records, and says nothing about a lost connection', async () => {
  const codes: string[] = [], acc = new Account(), a = device(acc, { onProblem: c => codes.push(c) }); await a.engine.start(); a.net.fault = () => 'before'; a.add('tasks', { title: 'my secret' }); await a.engine.flush(); expect(codes).toEqual([])
  a.net.fault = op => op === 'insert' ? { status: 400, code: '23514' } : null; await a.engine.flush(); a.net.fault = () => ({ status: 503 }); await a.engine.refresh(); expect(codes).toEqual(['refused tasks 400 23514', '503'])
})
it('the sign-in email has the code and nothing a mail scanner could open or load', async () => {
  const { readFileSync } = await import('node:fs'), mail = readFileSync('supabase/emails/sign-in-code.html', 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  expect(mail).toContain('{{ .Token }}'); expect(mail).not.toMatch(/href|src=|https?:|ConfirmationURL|TokenHash|<script/i); expect(mail).toContain('10 minutes')
})
