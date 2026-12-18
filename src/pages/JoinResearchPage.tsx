import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getCurrentFounder } from '../services/currentFounder'
import { getFounder, updateFounder } from '../services/founders'
import { runFounderResearch } from '../services/editorialResearch'
import { writeOnboardingDraftsFromResearch } from '../services/onboardingResearch'
import { isThinResearch } from '../services/editorialEngine'
import { Navbar } from '../components/layout/Navbar'
import { JoinProgress } from '../components/ui/JoinProgress'

// Step 3 of signup — was previously invisible: /join/setup used to fire
// research AND the bio/article write in one fused background call, then
// redirect straight to Import with nothing on screen to show either stage
// actually happened or finished (see DashboardImportContentPage's running
// counter, added for the "nothing visible at all" half of that gap). Per
// direct product direction: this shouldn't be complicated — password, then
// profile + links, then Run research (see it complete), then Write article
// and bio (see it complete), then Next into Import. Two distinct, visible
// button presses instead of one fused call nobody could see progress on.
//
// runFounderResearch and writeOnboardingDraftsFromResearch already existed
// as separate functions (the second is what staff's own "Write bio and
// article from research" button already calls) — this just gives a
// self-serve founder the same two explicit steps staff always had.
type Phase = 'ready' | 'researching' | 'researched' | 'thin' | 'writing' | 'done' | 'error'

export function JoinResearchPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const founder = getCurrentFounder(user)

  const [phase, setPhase] = useState<Phase>('ready')
  const [error, setError] = useState<string | null>(null)
  const [bioWritten, setBioWritten] = useState(false)
  const [articleWritten, setArticleWritten] = useState(false)
  const [manualBio, setManualBio] = useState('')
  const [savingBio, setSavingBio] = useState(false)
  const [bioSaved, setBioSaved] = useState(false)

  // Same cache-sync race as JoinSetupPage/DashboardCreativesPage.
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
    // Same real dead-end as JoinSetupPage — this used to fall through to
    // the exact same "Loading…" text forever once the 10s sync-retry gave
    // up, with no link anywhere to actually get unstuck.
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

  // onboardingStatus is a separate field from researchStatus (which
  // runFounderResearch already sets) — it's what DashboardLayout polls to
  // auto-progress 'ready' -> 'confirmed' the moment a founder opens their
  // dashboard, what send-nudges' "needs setup"/"ready to confirm" nudges
  // key off, and what Culo Members' status tag reads. Bypassing
  // runOnboardingResearch (which used to set this) means this page has to
  // set it itself, at the same two points that function always did:
  // 'researching' the moment a run starts, 'ready' once it's done — thin,
  // written, or skipped, same as that function's own finally block.
  async function markOnboardingStatus(status: 'researching' | 'ready') {
    if (!founder) return
    const latest = getFounder(founder.id) ?? founder
    await updateFounder({ ...latest, onboardingStatus: status })
  }

  async function handleRunResearch() {
    if (!founder) return
    setPhase('researching')
    setError(null)
    await markOnboardingStatus('researching')
    const result = await runFounderResearch(founder.id)
    if (!result.success || !result.ledger) {
      setPhase('error')
      setError(result.error ?? 'Research failed — please try again.')
      await markOnboardingStatus('ready')
      return
    }
    if (isThinResearch(result.ledger)) {
      setPhase('thin')
      await markOnboardingStatus('ready')
    } else {
      setPhase('researched')
    }
  }

  async function handleWrite() {
    if (!founder) return
    setPhase('writing')
    setError(null)
    const result = await writeOnboardingDraftsFromResearch(founder.id)
    setBioWritten(result.bioWritten)
    setArticleWritten(result.articleWritten)
    await markOnboardingStatus('ready')
    setPhase('done')
  }

  // Soft floor, not a hard validator — just enough to stop a one-word
  // "bio" being saved, without the founder needing a polished paragraph to
  // get past this screen.
  const MIN_BIO_LENGTH = 40
  async function handleSaveManualBio() {
    if (!founder) return
    const trimmed = manualBio.trim()
    if (trimmed.length < MIN_BIO_LENGTH) return
    setSavingBio(true)
    const latest = getFounder(founder.id) ?? founder
    await updateFounder({ ...latest, bio: trimmed, bioManuallySet: true })
    setSavingBio(false)
    setBioSaved(true)
    setBioWritten(true)
  }

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-background flex items-center justify-center px-6 py-24">
        <div className="max-w-sm md:max-w-lg w-full text-center">
          <JoinProgress step={3} />
          <h1 className="font-heading text-2xl md:text-4xl font-bold text-charcoal mb-2 md:mb-3">Building your profile</h1>

          {(phase === 'ready' || phase === 'researching') && (
            <>
              <p className="font-body text-sm md:text-base text-muted mb-8 md:mb-10">
                First, Culo looks up the links you gave us to verify who you are.
              </p>
              <button
                onClick={() => void handleRunResearch()}
                disabled={phase === 'researching'}
                className="rounded-xl px-8 py-3.5 md:py-4 text-sm md:text-base font-semibold bg-primary text-white hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
              >
                {phase === 'researching' ? 'Researching…' : 'Run research'}
              </button>
            </>
          )}

          {phase === 'thin' && (
            <>
              <p className="font-body text-sm md:text-base text-muted mb-6">
                Culo couldn't confidently verify you from those links. You can try again with a different link,
                or go ahead and fill in your profile by hand.
              </p>
              <div className="flex items-center justify-center gap-4 flex-wrap">
                <button
                  onClick={() => navigate('/join/setup')}
                  className="rounded-xl px-6 py-3 text-sm font-semibold border border-border text-charcoal hover:border-primary transition-colors"
                >
                  Try different links
                </button>
                <button
                  onClick={() => navigate('/dashboard/import-content', { replace: true })}
                  className="rounded-xl px-6 py-3 text-sm font-semibold bg-primary text-white hover:bg-[#9C4624] transition-colors"
                >
                  Skip for now
                </button>
              </div>
            </>
          )}

          {(phase === 'researched' || phase === 'writing') && (
            <>
              <p className="font-body text-sm text-[#5E6B4A] font-semibold mb-1">✓ Research complete</p>
              <p className="font-body text-sm md:text-base text-muted mb-8 md:mb-10">
                Now Culo writes your bio and first article from what it found.
              </p>
              <button
                onClick={() => void handleWrite()}
                disabled={phase === 'writing'}
                className="rounded-xl px-8 py-3.5 md:py-4 text-sm md:text-base font-semibold bg-primary text-white hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
              >
                {phase === 'writing' ? 'Writing…' : 'Write article and bio'}
              </button>
            </>
          )}

          {phase === 'done' && (
            <>
              <p className="font-body text-sm text-[#5E6B4A] font-semibold mb-1">✓ Research complete</p>
              <p className="font-body text-sm text-[#5E6B4A] font-semibold mb-4">✓ Complete</p>
              {articleWritten && !bioWritten && !bioSaved && (
                <p className="font-body text-xs md:text-sm text-muted mb-6">
                  Your first article is ready to review.
                </p>
              )}
              {bioWritten && !articleWritten && (
                <p className="font-body text-xs md:text-sm text-muted mb-6">
                  Your bio is ready. The article needs a bit more — you can review and finish it from your Content tab afterward.
                </p>
              )}
              {!bioWritten && !bioSaved ? (
                <div className="text-left mb-8 md:mb-10">
                  <p className="font-body text-sm md:text-base text-charcoal font-semibold mb-1">
                    Tell us a little about yourself
                  </p>
                  <p className="font-body text-xs md:text-sm text-muted mb-3">
                    What was found wasn't quite enough to write your bio from confidently — write a couple of sentences yourself, or skip this and come back to it later from your Profile page.
                  </p>
                  <textarea
                    value={manualBio}
                    onChange={e => setManualBio(e.target.value)}
                    rows={4}
                    placeholder="Who you are, what you do, who you help…"
                    className="w-full rounded-xl border border-border px-4 py-3 text-sm font-body text-charcoal focus:outline-none focus:border-primary"
                  />
                  <div className="flex items-center justify-between gap-3 mt-3 flex-wrap">
                    <button
                      onClick={() => void handleSaveManualBio()}
                      disabled={savingBio || manualBio.trim().length < MIN_BIO_LENGTH}
                      className="rounded-xl px-6 py-2.5 text-sm font-semibold bg-primary text-white hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
                    >
                      {savingBio ? 'Saving…' : 'Save bio'}
                    </button>
                    <button
                      onClick={() => navigate('/dashboard/import-content', { replace: true })}
                      className="text-sm font-semibold text-muted hover:text-charcoal transition-colors"
                    >
                      Skip for now — you can update this anytime
                    </button>
                  </div>
                </div>
              ) : (
                <p className="font-body text-sm md:text-base text-muted mb-8 md:mb-10">
                  Next, import your previous posts — Culo restructures each one as its own web article.
                </p>
              )}
              {(bioWritten || bioSaved) && (
                <button
                  onClick={() => navigate('/dashboard/import-content', { replace: true })}
                  className="rounded-xl px-8 py-3.5 md:py-4 text-sm md:text-base font-semibold bg-primary text-white hover:bg-[#9C4624] transition-colors"
                >
                  Next: Import your posts →
                </button>
              )}
            </>
          )}

          {phase === 'error' && (
            <>
              {error && <p className="font-body text-sm text-red-600 mb-4">{error}</p>}
              <button
                onClick={() => void handleRunResearch()}
                className="rounded-xl px-8 py-3.5 md:py-4 text-sm md:text-base font-semibold bg-primary text-white hover:bg-[#9C4624] transition-colors"
              >
                Try again
              </button>
            </>
          )}
        </div>
      </main>
    </>
  )
}
