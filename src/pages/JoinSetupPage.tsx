import { useState, useEffect, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getCurrentFounder } from '../services/currentFounder'
import { updateFounder, uniqueFounderSlug } from '../services/founders'
import { setConnectPrefill } from '../utils/connectPrefill'
import { ONBOARDING_LINK_FIELDS as LINK_FIELDS, normalizeOnboardingLink as normalizeLink, nameFromLinkedinUrl } from '../utils/onboardingLinks'
import { Navbar } from '../components/layout/Navbar'
import { JoinProgress } from '../components/ui/JoinProgress'

// The step /join used to skip entirely — name defaulted to the email's own
// local part and bio started blank, so a brand-new founder's profile had
// nothing on it until they went and filled it in themselves (most never
// did). This is the first thing a new signup sees instead of the empty
// dashboard: their real name, and a few real links — simple separate
// questions, same idea as the claim page, rather than one combined field.
// See ../utils/onboardingLinks.ts for why (used here and by
// ResumeResearchBanner — the retry/staff-run version of this same form).
// Just saves name + links here, then hands off to /join/research — the
// explicit "Run research" / "Write article and bio" two-step page, not a
// fused background call with nothing on screen to show it happening.

export function JoinSetupPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const founder = getCurrentFounder(user)

  const [name, setName] = useState('')
  const [links, setLinks] = useState<Record<typeof LINK_FIELDS[number]['key'], string>>({
    website: '', instagram: '', linkedin: '', youtube: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Same cache-sync race as DashboardCreativesPage: a brand-new signup
  // landing here right after confirming their email can hit this page
  // before syncUserDataFromSupabase has populated the local founder cache.
  // `loading` is only AuthContext's own session restore, not that sync, so
  // without a retry this used to show "Loading…" forever with no recovery —
  // nothing here re-renders once the sync actually lands. Poll for up to
  // ~10s before genuinely giving up.
  const [syncTick, setSyncTick] = useState(0)
  useEffect(() => {
    if (loading || founder || syncTick >= 20) return
    const timer = setTimeout(() => setSyncTick(t => t + 1), 500)
    return () => clearTimeout(timer)
  }, [loading, founder, syncTick])

  if (loading || (!founder && syncTick < 20)) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <p className="font-body text-sm text-muted">Loading…</p>
      </main>
    )
  }
  if (!founder) {
    // Confirmed real: anyone hitting this URL signed out, or signed in but
    // without a confirmed founder record yet, got stuck on "Loading…"
    // forever — the 10s sync-retry above gives up, but this fallback kept
    // showing the same loading text with no way out at all.
    return (
      <main className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <p className="font-body text-sm text-muted mb-6">
            We couldn't find your account. If you've already started signing up, log in to continue — otherwise join free to get started.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <a href="/dashboard/login" className="rounded-xl px-6 py-3 text-sm font-semibold border border-border text-charcoal hover:border-primary transition-colors">
              Log in
            </a>
            <a href="/join" className="rounded-xl px-6 py-3 text-sm font-semibold bg-primary text-white hover:bg-[#9C4624] transition-colors">
              Join free
            </a>
          </div>
        </div>
      </main>
    )
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!founder) return
    if (!name.trim()) { setError('Your name is required.'); return }
    const normalized = Object.fromEntries(
      LINK_FIELDS.map(f => [f.key, normalizeLink(links[f.key])]),
    ) as Record<typeof LINK_FIELDS[number]['key'], string>
    const filled = LINK_FIELDS.filter(f => normalized[f.key])
    if (filled.length === 0) { setError('Add at least one real link — website, Instagram, LinkedIn or YouTube.'); return }

    setSubmitting(true)
    setError(null)

    const result = await updateFounder({
      ...founder,
      name: name.trim(),
      slug: uniqueFounderSlug(name.trim(), founder.id),
      website:   normalized.website || founder.website,
      instagram: normalized.instagram || founder.instagram,
      linkedin:  normalized.linkedin || founder.linkedin,
      youtube:   normalized.youtube || founder.youtube,
    })
    if (!result.success) {
      setSubmitting(false)
      setError(result.error ?? 'Could not save. Please try again.')
      return
    }

    // Hand off whatever they typed for the two platforms that actually
    // have a bulk-capture connector on Import — one click, ready to go,
    // instead of making them go find and retype the same link there.
    for (const f of LINK_FIELDS) {
      if (f.prefill && normalized[f.key]) setConnectPrefill(founder.id, f.prefill, normalized[f.key])
    }

    // Research and writing used to fire together in the background right
    // here, with nothing on screen to show either stage actually
    // happening — per direct product direction, this should be two
    // explicit, visible steps instead: /join/research.
    navigate('/join/research', { replace: true })
  }

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-background flex items-center justify-center px-6 py-24">
        <div className="max-w-sm md:max-w-lg w-full">
          <JoinProgress step={2} />
          <h1 className="font-heading text-2xl md:text-4xl font-bold text-charcoal mb-2 md:mb-3 text-center">Let's build your profile</h1>
          <p className="font-body text-sm md:text-base text-muted text-center mb-8 md:mb-10">
            We'll write your bio and first article — add any real links you have, then you can go ahead and
            import your content.
          </p>
          <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-3 md:gap-4">
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Your full name"
              className="rounded-xl px-4 py-3 md:px-5 md:py-4 text-sm md:text-base text-charcoal border border-border focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
            />
            <p className="font-body text-xs md:text-sm text-muted mt-2 -mb-1">
              Add at least one — the more you give us, the better we can find and verify you.
            </p>
            {LINK_FIELDS.map(f => (
              <div key={f.key}>
                <label htmlFor={`setup-link-${f.key}`} className="font-body text-xs md:text-sm font-semibold text-charcoal block mb-0.5">
                  {f.label}
                </label>
                <p className="font-body text-xs text-muted mb-1.5">{f.hint}</p>
                <input
                  id={`setup-link-${f.key}`}
                  type="text"
                  value={links[f.key]}
                  onChange={e => {
                    const value = e.target.value
                    setLinks(prev => ({ ...prev, [f.key]: value }))
                    // Only ever fills in an empty Name field — never
                    // overwrites something the founder already typed.
                    if (f.key === 'linkedin' && !name.trim()) {
                      const derived = nameFromLinkedinUrl(value)
                      if (derived) setName(derived)
                    }
                  }}
                  placeholder={f.placeholder}
                  className="w-full rounded-xl px-4 py-3 md:px-5 md:py-4 text-sm md:text-base text-charcoal border border-border focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
            ))}
            {error && <p className="font-body text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="mt-2 rounded-xl px-6 py-3 md:py-4 text-sm md:text-base font-semibold bg-primary text-white hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Saving…' : 'Build my profile'}
            </button>
          </form>
        </div>
      </main>
    </>
  )
}
