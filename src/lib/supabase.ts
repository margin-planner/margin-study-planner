import type { SupabaseClient } from '@supabase/supabase-js'
import { isTestCopy } from './live'

/**
 * The one Supabase client, loaded only when it is needed (signing in, or already signed in),
 * so visitors without an account never download it.
 *
 * Keys come from .env.local or Vercel: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
 * Without them Margin runs in guest mode only. The publishable key is safe in a browser because
 * Row Level Security limits every request to the signed-in person's own rows.
 * Never put the secret / service_role key in this app.
 */
const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const supabaseConfigured = !!(url && key) && !isTestCopy(url, location.hostname)

/** Same name supabase-js picks by itself, so people who are already signed in stay signed in. */
const SESSION_KEY = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''
const TIMEOUT = 15_000

export interface Person { id: string; email: string }

/** Who was signed in last time, read straight from this browser: instant, and works offline. */
export function storedPerson(): Person | null {
  if (!supabaseConfigured) return null
  try {
    const u = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')?.user
    return typeof u?.id === 'string' ? { id: u.id, email: u.email ?? '' } : null
  } catch { return null }
}

/** A request that gets no answer fails after a while instead of hanging for ever. */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT)
  init?.signal?.addEventListener('abort', () => stop.abort())
  return fetch(input, { ...init, signal: stop.signal }).finally(() => clearTimeout(timer))
}

let client: Promise<SupabaseClient> | null = null
export function getClient(): Promise<SupabaseClient> {
  if (!url || !key || !supabaseConfigured) return Promise.reject(new Error('Accounts are not set up.'))
  return client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(url, key, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: SESSION_KEY },
    global: { fetch: fetchWithTimeout },
  })).catch(e => { client = null; throw e })
}
