import { readFileSync } from 'node:fs'
import { resolveConfig } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIVE_HOST, LIVE_PROJECT, isSecretKey, isTestBuild, isTestCopy } from '../../src/lib/live'

const LIVE = `https://${LIVE_PROJECT}.supabase.co`, OTHER = 'https://abcdefghijklmnopqrst.supabase.co'
const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.x`

describe('test copies of the site never use the live database', () => {
  it('in the browser', () => {
    expect(isTestCopy(LIVE, LIVE_HOST)).toBe(false); expect(isTestCopy(LIVE, 'localhost')).toBe(false); expect(isTestCopy(LIVE, 'margin.example.com')).toBe(false)
    for (const h of ['margin-study-planner-git-margin-20-team.vercel.app', 'margin-study-planner-abc123.vercel.app', `x-${LIVE_HOST}`]) { expect(isTestCopy(LIVE, h), h).toBe(true); expect(isTestCopy(OTHER, h), h).toBe(false) }
    expect(isTestCopy(undefined, 'x.vercel.app')).toBe(false)
  })
  it('while building', () => {
    expect(isTestBuild(LIVE, 'preview')).toBe(true); expect(isTestBuild(LIVE.toUpperCase(), 'development')).toBe(true); expect(isTestBuild(LIVE, 'production')).toBe(false); expect(isTestBuild(LIVE, undefined)).toBe(false); expect(isTestBuild(OTHER, 'preview')).toBe(false)
  })
  it('the security policy names the same project', () => expect(readFileSync('vercel.json', 'utf8')).toContain(`connect-src 'self' ${LIVE};`))
})

describe('the build', () => {
  afterEach(() => vi.unstubAllEnvs())
  const build = async (vercel: string, url: string, key: string) => { vi.stubEnv('VERCEL_ENV', vercel); vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', key); return (await resolveConfig({ logLevel: 'silent' }, 'build')).env }
  it('drops the live keys from a preview and keeps them for the live site', async () => {
    expect(await build('preview', LIVE, 'k')).toMatchObject({ VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' })
    expect(await build('preview', OTHER, 'k')).toMatchObject({ VITE_SUPABASE_URL: OTHER, VITE_SUPABASE_PUBLISHABLE_KEY: 'k' })
    expect(await build('production', LIVE, 'k')).toMatchObject({ VITE_SUPABASE_URL: LIVE, VITE_SUPABASE_PUBLISHABLE_KEY: 'k' })
  })
  it('stops when it is given a secret key', async () => {
    for (const k of ['sb_secret_x', jwt('service_role')]) { expect(isSecretKey(k)).toBe(true); await expect(build('production', LIVE, k)).rejects.toThrow(/SECRET/) }
    for (const k of ['sb_publishable_x', jwt('anon'), 'stand-in-key', '', undefined]) expect(isSecretKey(k)).toBe(false)
  })
})

it('no Cross-Origin-Opener-Policy: it makes WebKit change processes, and about 1 in 140 page loads then hung for ever (docs/SAFARI.md)', () => {
  expect(readFileSync('vercel.json', 'utf8')).not.toMatch(/cross-origin-(opener|embedder)-policy/i)
})
