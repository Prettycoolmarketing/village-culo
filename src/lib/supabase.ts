import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl     = import.meta.env.VITE_SUPABASE_URL     as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// Confirmed real: some incognito/private-browsing configurations (strict
// cookie-blocking settings, certain Safari Private Browsing setups) make
// `localStorage` throw on ANY access, not just fail silently. supabase-js's
// GoTrueClient reads it synchronously inside createClient() to set up auth
// session storage — an uncaught throw there blows up this whole module at
// import time, which (since main.tsx loads it via a single `.then()` with
// no `.catch()`) silently killed the entire app's first render. "Incognito
// shows nothing" is exactly that failure, not a data/sync problem. A
// storage wrapper that never throws (falling back to an in-memory Map when
// the real thing is unusable) keeps createClient() itself safe regardless —
// the session just won't persist across reloads in that one browser
// config, same "best effort" degradation already accepted for IndexedDB.
function createSafeAuthStorage(): Storage {
  try {
    const testKey = '__culo_storage_test__'
    window.localStorage.setItem(testKey, '1')
    window.localStorage.removeItem(testKey)
    return window.localStorage
  } catch {
    const mem = new Map<string, string>()
    return {
      getItem:    (k: string) => mem.get(k) ?? null,
      setItem:    (k: string, v: string) => { mem.set(k, v) },
      removeItem: (k: string) => { mem.delete(k) },
      clear:      () => mem.clear(),
      key:        (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() { return mem.size },
    } as Storage
  }
}

let safeSupabase: SupabaseClient | null = null
try {
  safeSupabase = supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, { auth: { storage: createSafeAuthStorage() } })
    : null
} catch (err) {
  console.error('[supabase] Failed to initialize client — continuing without it.', err)
  safeSupabase = null
}

export const supabase: SupabaseClient | null = safeSupabase
export const isSupabaseConfigured = supabase !== null
