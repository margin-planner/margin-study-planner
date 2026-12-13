import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * The one Supabase client for the app, or null when the keys are not configured.
 * Keys come from .env.local (never committed): VITE_SUPABASE_URL and
 * VITE_SUPABASE_PUBLISHABLE_KEY. Without them Margin runs exactly as before,
 * saving to this browser only.
 *
 * Only the publishable (anon) key belongs here. It is safe in a browser because
 * Row Level Security limits every request to the signed-in user's own rows.
 * Never put the secret / service_role key in this app.
 */
const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, {
      auth: {
        flowType: 'pkce',          // sign-in link returns ?code=…, leaving the #route hash alone
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export const supabaseConfigured = supabase !== null
