import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { syncUserDataFromSupabase, resetKnownCapoStaff } from '../lib/sync'
import { syncPublishedContent } from '../lib/publicSync'
import type { User } from '@supabase/supabase-js'

/**
 * 'founder' is the only role a real signup ever gets by default. 'moderator' / 'editor' /
 * 'admin' / 'owner' grant access to CAPO (see RoleProtectedRoute + utils/permissions.ts)
 * and must be assigned explicitly — via the CAPO Team page (Owner-only, migration 007),
 * via Supabase user_metadata in production, or VITE_DEV_ADMIN_EMAILS in dev mode.
 * Never widen this default; see Sprint 19A audit for why that was previously a launch blocker.
 * 'owner' is reserved for the platform owner — see permissions.ts for what each tier can do.
 */
export type UserRole = 'founder' | 'moderator' | 'editor' | 'admin' | 'owner'

export interface AuthUser {
  id: string
  email: string
  role: UserRole
  /** Links this account directly to a Founder record once set (claim approval, profile creation). */
  founderId?: string
  /** Soft suspension — enforced by our own app (ProtectedRoute), not a Supabase Auth-level
   * ban (that needs a service-role backend, which doesn't exist yet — see migration 007). */
  suspended?: boolean
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  roleResolving: boolean
  isConfigured: boolean
  signIn:  (email: string, password: string) => Promise<{ error: string | null }>
  signUp:  (email: string, password: string, redirectPath?: string) => Promise<{ error: string | null; needsConfirmation: boolean; alreadyRegistered: boolean; userId: string | null }>
  signOut: () => Promise<void>
  resetPasswordForEmail: (email: string) => Promise<{ error: string | null }>
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const STAFF_ROLES: UserRole[] = ['moderator', 'editor', 'admin', 'owner']

/** Comma-separated allowlist of dev-mode emails that should land as admin. Documented in .env.example. */
const DEV_ADMIN_EMAILS = (import.meta.env.VITE_DEV_ADMIN_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean)

/**
 * The `profiles` table (Sprint 19B migration 002) is the real source of truth for
 * role/founderId — it has no client UPDATE policy, so unlike auth.user_metadata it
 * cannot be self-edited by the signed-in user. user_metadata is read only as a
 * fallback (e.g. the row hasn't synced yet) and is never trusted for role alone.
 */
type Profile = { role: string; founder_id: string | null; suspended: boolean | null }

async function toAuthUser(
  supaUser: User,
  onLateProfile?: (user: AuthUser) => void,
  onResolving?: (resolving: boolean) => void,
): Promise<AuthUser> {
  const meta = supaUser.user_metadata ?? {}
  // Nothing in this codebase ever writes `role` into Supabase user_metadata
  // (confirmed: no edge function, no client code, anywhere) — so this
  // fallback is in practice always 'founder' for every staff member, every
  // single time the profiles fetch below times out. That turned the
  // timeout fix (see its own comment) into a different real bug: any CAPO
  // staff member's session silently downgrades to 'founder' — "Staff
  // access required" on a real admin/owner account — whenever that one
  // query is merely slow, not broken, and stayed downgraded for the rest
  // of the session since nothing ever retried it. onLateProfile below is
  // the actual fix for that; this fallback only covers the (rare) case
  // where the profiles row genuinely can't be reached at all.
  const fallbackRole: UserRole = STAFF_ROLES.includes(meta.role) ? meta.role : 'founder'

  const base: AuthUser = {
    id: supaUser.id,
    email: supaUser.email ?? '',
    role: fallbackRole,
    founderId: typeof meta.founder_id === 'string' ? meta.founder_id : undefined,
  }

  if (!supabase) return base

  function toFinal(profile: Profile): AuthUser {
    return {
      ...base,
      role: (['founder', ...STAFF_ROLES].includes(profile.role) ? profile.role : base.role) as UserRole,
      founderId: profile.founder_id ?? base.founderId,
      suspended: profile.suspended ?? false,
    }
  }

  // Confirmed real, live, serious: this had no timeout and nothing
  // downstream caught a hang here — the one `.then()` callback that
  // awaits this (AuthProvider's session restore, below) has setLoading(false)
  // sitting right after it with no finally/catch, so a stalled query (a
  // network blip, RLS slowness, anything short of a clean fast failure)
  // left `loading` stuck true forever. Navbar's entire CTA area, "Log in"
  // included, is gated on `!loading` — stuck loading means no login
  // button ever appears again, not even on a fresh reload, since this
  // runs on every single page load for every user. A few real signups
  // hit exactly this. Falls back to `base` (role/founderId from the
  // session's own metadata) rather than hang indefinitely — kept
  // separate from the actual query promise (profileFetch) so a slow-but-
  // real response can still be used once it lands, see below.
  // Confirmed real, live: a transient failure here (a 5xx/network blip from
  // Supabase's own infra, not a hang) used to be treated exactly like "no
  // profile row exists" after a single attempt — maybeSingle() returns
  // `{ data: null, error }` rather than throwing for most of these, so the
  // error was silently discarded and CAPO staff got permanently downgraded
  // to 'founder' (Access Denied / bounced out of staff pages) until a lucky
  // manual refresh happened to land a working request. Since the single
  // attempt resolves almost immediately rather than hanging, the "late
  // correction" race below never gets anything new to correct with either
  // — it's racing the same already-settled promise. Retry a few times with
  // a short backoff before genuinely giving up, so a passing blip
  // self-heals instead of downgrading a real staff account.
  const profileFetch: Promise<Profile | null> = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { data, error } = await supabase.from('profiles').select('role, founder_id, suspended').eq('id', supaUser.id).maybeSingle()
        if (!error) return data as Profile | null
      } catch {
        // fall through to retry
      }
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)))
    }
    return null
  })()

  const profile = await Promise.race([
    profileFetch,
    new Promise<null>(resolve => setTimeout(() => resolve(null), 8000)),
  ])

  if (profile) return toFinal(profile)

  // Timed out, not necessarily failed — the real query may still land a
  // few seconds later (a slow connection, e.g. a staff member working from
  // overseas, routinely blows past 8s without the query actually having
  // failed). When it does, correct the session's role in place instead of
  // leaving it stuck on the 'founder' guess for the rest of this session.
  // onResolving marks this role as provisional for as long as that
  // correction might still be coming, so a caller like RoleProtectedRoute
  // can hold a loading state instead of enforcing/denying against a role
  // that's still just a guess — confirmed real: a CAPO staff member's
  // nav tab and route access both silently fell back to 'founder'-level
  // this way. Capped at a further 20s so a genuinely dead connection
  // still resolves to *something* rather than spinning forever.
  onResolving?.(true)
  void Promise.race([
    profileFetch,
    new Promise<null>(resolve => setTimeout(() => resolve(null), 20000)),
  ])
    .then(late => { if (late) onLateProfile?.(toFinal(late)) })
    .finally(() => onResolving?.(false))

  return base
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,    setUser]    = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  // True only while the current user's role is a provisional guess still
  // waiting on a late profiles correction (see toAuthUser's onResolving) —
  // RoleProtectedRoute holds a spinner instead of denying access while
  // this is true, rather than acting on a role that might still be wrong.
  const [roleResolving, setRoleResolving] = useState(false)
  const userRef = useRef<AuthUser | null>(null)
  useEffect(() => { userRef.current = user }, [user])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      const stored = localStorage.getItem('culo_dev_user')
      if (stored) {
        try { setUser(JSON.parse(stored) as AuthUser) } catch { /* malformed */ }
      }
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      try {
      if (session?.user) {
        const sessionUserId = session.user.id
        const restoredUser = await toAuthUser(session.user, lateUser => {
          // Only apply if this is still the signed-in session — a late
          // profile response landing after sign-out/switching accounts
          // must never silently reinstate the old user.
          setUser(current => (current?.id === sessionUserId ? lateUser : current))
          // Confirmed real, live: syncUserDataFromSupabase below only
          // ever runs once, keyed to whatever role was known at that
          // exact instant — including the provisional 'founder' fallback
          // when the profiles query raced past its timeout. This late
          // correction updated the role for display/route-checks, but
          // never re-pulled the data layer with it — a CAPO staff
          // member's founders cache could stay permanently stuck on
          // founders_safe (the stripped, published-only view) even after
          // their role was showing correctly everywhere else, making the
          // Editorial Queue (which needs the draft/unpublished rows
          // founders_safe excludes) look completely empty. Re-sync here
          // too so the data layer always catches up with whatever role
          // actually turns out to be correct.
          void syncUserDataFromSupabase(STAFF_ROLES.includes(lateUser.role))
        }, setRoleResolving)
        setUser(restoredUser)
        // onAuthStateChange's SIGNED_IN branch doesn't fire for a session
        // restored from storage on a plain reload — without this, a CAPO
        // staff member's 'founders' cache would only ever get the full
        // table at the moment they originally signed in, then silently
        // fall back to founders_safe (the same stripped view a visitor
        // gets) on every reload after, since syncPublishedContent() always
        // runs unconditionally on mount too. Re-sync here so a reload
        // gives staff the same real data a fresh sign-in would.
        //
        // Both this call and App.tsx's unconditional syncPublishedContent()
        // write the same 'founders' cache key (full table vs. founders_safe)
        // and pullVisibleRows does a full replace — whichever settles last
        // wins. Awaiting the same memoized public-sync promise first makes
        // the order explicit: the public pull always lands, then (for CAPO
        // staff) this admin pull always overwrites it last, deterministically.
        //
        // Tried making `loading` wait on this sync (so the dashboard never
        // renders before its data has actually landed) and reverted it
        // same session — it blocks `loading` for every page, including the
        // public marketing pages' own Navbar (see Navbar's `loading` ->
        // its "Dashboard" button), not just the admin dashboard that
        // actually needed it. A visitor just waiting for the homepage nav
        // to show a button is a worse, more universal regression than the
        // narrower admin-dashboard staleness this was trying to fix. Real
        // fix still needed is scoped to the dashboard routes specifically
        // (a loading state the Founders/Content pages themselves await,
        // not a global one), not attempted here yet.
        void syncPublishedContent().finally(() => {
          void syncUserDataFromSupabase(STAFF_ROLES.includes(restoredUser.role))
        })
      }
      } catch {
        // toAuthUser already has its own timeout/fallback now, but this
        // belt-and-suspenders catch means literally nothing in here can
        // skip setLoading(false) below — the one thing that must always
        // run no matter what, since the Navbar's login button (and
        // everything else gated on `loading`) depends on it.
      } finally {
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      void (async () => {
        const sessionUserId = session?.user?.id
        // Covers every path a session can end, not just the explicit
        // signOut() button (a session can also just expire) — see
        // resetKnownCapoStaff's own comment for why this matters.
        if (!sessionUserId) resetKnownCapoStaff()

        // Was TOKEN_REFRESHED-only — too narrow. Confirmed real, live: a
        // CAPO owner got bounced to "Staff access required" mid-session
        // while a heavy, long-running client-side operation (a bulk
        // research run — dozens of sequential edge-function calls from
        // the same tab) was active, which is exactly the kind of
        // self-inflicted network congestion that can stall any OTHER
        // background auth event's profiles re-fetch past even its
        // extended timeout, not just a token refresh. SIGNED_IN is the
        // only event that's a genuine identity change needing full
        // re-derivation (and the initial getSession() cold-start above
        // already covers a plain page load separately) — every other
        // event (TOKEN_REFRESHED, USER_UPDATED, PASSWORD_RECOVERY, etc.)
        // for the SAME already-known account should never re-run the
        // race-prone profiles query at all, regardless of what triggered
        // it or how busy the tab happens to be at that moment.
        if (event !== 'SIGNED_IN' && sessionUserId && userRef.current?.id === sessionUserId) {
          return
        }

        const nextUser = session?.user
          ? await toAuthUser(session.user, lateUser => {
              setUser(current => (current?.id === sessionUserId ? lateUser : current))
              // Same fix as the getSession() branch above — a late role
              // correction must also re-sync the data layer, not just
              // update what's displayed.
              void syncUserDataFromSupabase(STAFF_ROLES.includes(lateUser.role))
            }, setRoleResolving)
          : null
        setUser(nextUser)
        if (event === 'SIGNED_IN' && session?.user) {
          // See the getSession() branch above for why this awaits the
          // shared public-sync promise first instead of racing it.
          void syncPublishedContent().finally(() => {
            void syncUserDataFromSupabase(!!nextUser && STAFF_ROLES.includes(nextUser.role))
          })
        }
      })()
    })

    return () => subscription.unsubscribe()
  }, [])

  async function signIn(email: string, password: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured || !supabase) {
      const isDevAdmin = DEV_ADMIN_EMAILS.includes(email.trim().toLowerCase())
      const devUser: AuthUser = {
        id: isDevAdmin ? 'dev-admin' : 'dev-user',
        email,
        role: isDevAdmin ? 'admin' : 'founder',
      }
      setUser(devUser)
      localStorage.setItem('culo_dev_user', JSON.stringify(devUser))
      return { error: null }
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error: error?.message ?? null }
  }

  async function signUp(email: string, password: string, redirectPath = '/dashboard/home'): Promise<{ error: string | null; needsConfirmation: boolean; alreadyRegistered: boolean; userId: string | null }> {
    if (!isSupabaseConfigured || !supabase) {
      return { error: 'Supabase not configured. Sign up is unavailable in dev mode.', needsConfirmation: false, alreadyRegistered: false, userId: null }
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}${redirectPath}` },
    })
    // With "Confirm email" on, Supabase deliberately fakes a success when the
    // email already exists (anti-enumeration) — the tell is an empty
    // identities array on the returned user. Surface that so the join flow
    // can send them to sign in / reset instead of "check your email".
    const alreadyRegistered = !error && !data.session && Array.isArray(data.user?.identities) && data.user!.identities!.length === 0
    const rawMsg = error?.message?.trim()
    // This used to say "If you already have one, sign in instead" — wrong
    // and misleading for this branch specifically. alreadyRegistered above
    // is the ONLY reliable signal Supabase gives for "this email already
    // has an account" (confirmed directly: a real new signup attempt for a
    // brand-new email hit this exact branch and showed that text, which
    // sent someone looking for an account that never existed). An opaque/
    // malformed error here just means the signup call failed for some
    // other real reason we can't see — never assume which.
    const friendly = rawMsg && (rawMsg === '{}' || rawMsg.startsWith('{') || /non-2xx/i.test(rawMsg))
      ? 'Something went wrong creating your account. Please try again in a moment — if it keeps happening, contact support.'
      : rawMsg ?? null
    return {
      error:              friendly,
      needsConfirmation:  !error && !data.session && !alreadyRegistered,
      alreadyRegistered,
      userId:             !error && !alreadyRegistered ? (data.user?.id ?? null) : null,
    }
  }

  async function resetPasswordForEmail(email: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured || !supabase) {
      return { error: 'Supabase not configured. Password reset is unavailable in dev mode.' }
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/dashboard/reset-password`,
    })
    // Auth server errors from a misconfigured/failing email provider can come
    // back with no real message (supabase-js then falls back to the raw,
    // unhelpful response body, e.g. literally "{}") — never show that raw text.
    const message = error?.message?.trim()
    const isUninformative = !message || message === '{}' || message.startsWith('{')
    return { error: error ? (isUninformative ? 'Could not send the reset email. Please try again shortly.' : message!) : null }
  }

  async function updatePassword(newPassword: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured || !supabase) {
      return { error: 'Supabase not configured. Password reset is unavailable in dev mode.' }
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    const message = error?.message?.trim()
    const isUninformative = !message || message === '{}' || message.startsWith('{')
    return { error: error ? (isUninformative ? 'Could not update your password. Please try again.' : message!) : null }
  }

  async function signOut(): Promise<void> {
    resetKnownCapoStaff()
    if (!isSupabaseConfigured || !supabase) {
      setUser(null)
      localStorage.removeItem('culo_dev_user')
      return
    }
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider value={{ user, loading, roleResolving, isConfigured: isSupabaseConfigured, signIn, signUp, signOut, resetPasswordForEmail, updatePassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
