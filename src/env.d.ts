/// <reference types="vite/client" />

/** The version from package.json and the commit it was built from (vite.config.ts). */
declare const __VERSION__: string

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd.supabase.co (from .env.local) */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase publishable / anon key (from .env.local). Never the service_role key. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
