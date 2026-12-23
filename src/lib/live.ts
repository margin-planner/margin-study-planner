/**
 * Margin's live project. Test copies of the site (Vercel builds one for every branch) must never
 * read or change real people's data, so they get no accounts unless they have a project of their own.
 * Checked twice: when building (vite.config.ts) and again in the browser (supabase.ts).
 * If the site's vercel.app address or the Supabase project ever changes, change it here too.
 */
export const LIVE_PROJECT = 'mwipanothchzegtvxvnj'
export const LIVE_HOST = 'margin-study-planner-pied.vercel.app'
const isLive = (url: string | undefined) => !!url?.toLowerCase().includes(LIVE_PROJECT)

/** In the browser: any vercel.app address other than the live one is a test copy. */
export const isTestCopy = (url: string | undefined, host: string) => isLive(url) && host.endsWith('.vercel.app') && host !== LIVE_HOST

/** While building on Vercel for anything but the live site. */
export const isTestBuild = (url: string | undefined, vercelEnv: string | undefined) => isLive(url) && !!vercelEnv && vercelEnv !== 'production'

/** A key that ignores all security rules must never end up in a website. */
export function isSecretKey(key: string | undefined) {
  if (!key) return false
  if (/^\s*sb_secret_/.test(key)) return true
  try { return JSON.parse(atob(key.trim().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role' } catch { return false }
}
