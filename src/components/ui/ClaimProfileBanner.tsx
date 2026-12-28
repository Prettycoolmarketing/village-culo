import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Founder } from '../../types'
import { InnerContainer } from '../layout/PageContainer'
import { FREE_ARCHIVE_PUBLISH } from '../../config/publishing'

// This page (and especially a curated founder's auto-published articles)
// is seen by plenty of people who aren't the founder — the claim button
// used to assume they were and send everyone straight to the claim form.
// Clicking now asks first: yes routes to claim the existing profile, no
// routes to start a brand-new one instead of landing on someone else's
// claim form. Shared by both the hero CTA (FounderProfilePage) and
// ClaimProfileBanner's own button below, so the ask-first behaviour can't
// drift between the two.
export function AreYouThisFounderCTA({ founder, initialLabel, initialClassName }: {
  founder: Founder
  initialLabel: string
  initialClassName: string
}) {
  const [asked, setAsked] = useState(false)

  if (!asked) {
    return (
      <button onClick={() => setAsked(true)} className={initialClassName}>
        {initialLabel}
      </button>
    )
  }

  return (
    <div className="bg-surface border border-border rounded-2xl p-5 max-w-md">
      <p className="font-body text-sm font-semibold text-charcoal mb-3">
        Are you {founder.name}?
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          to={`/claim/${founder.slug}`}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
        >
          Yes, claim my free profile
        </Link>
        <Link
          to="/onboarding"
          className="inline-flex items-center gap-2 px-5 py-2.5 border border-border text-charcoal text-sm font-semibold rounded-xl hover:border-primary hover:text-primary transition-colors"
        >
          No, join The Culo Village to publish free
        </Link>
      </div>
    </div>
  )
}

// Same ask-first pattern as AreYouThisFounderCTA, for a CLAIMED founder's
// public archive pitch box (PublishPitchBox) shown to a visitor who isn't
// logged in as that founder — "Go to your dashboard" only means anything
// if you actually are them, so a stranger gets asked first instead of
// just being shown a dashboard link that isn't theirs.
function AreYouThisOwnerCTA({ founder, initialLabel, initialClassName }: {
  founder: Founder
  initialLabel: string
  initialClassName: string
}) {
  const [asked, setAsked] = useState(false)

  if (!asked) {
    return (
      <button onClick={() => setAsked(true)} className={initialClassName}>
        {initialLabel}
      </button>
    )
  }

  return (
    <div className="bg-surface border border-border rounded-2xl p-5 max-w-md mx-auto">
      <p className="font-body text-sm font-semibold text-charcoal mb-3">
        Are you {founder.name}?
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          to="/dashboard/import-content"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
        >
          Yes, go to your dashboard
        </Link>
        <Link
          to="/join"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#3E6E92] text-white text-sm font-semibold rounded-xl hover:bg-[#345c7a] transition-colors"
        >
          No, join free
        </Link>
      </div>
    </div>
  )
}

// Shown on both a curated founder's own profile page (just above the
// evidence strip) and on their auto-published articles (same spot, right
// above the site footer) — a visitor reading the story is exactly the
// person likely to recognise themselves and want to claim it, so the CTA
// shouldn't only live on the profile page.
export function ClaimProfileBanner({ founder }: { founder: Founder }) {
  if (founder.profileStatus !== 'village-curated' || founder.userId) return null
  return (
    <div className="bg-[#3E6E92]/10 border-y border-[#3E6E92]/20" role="note" aria-label="Curated profile notice">
      <InnerContainer>
        <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <svg className="w-4 h-4 text-[#3E6E92] mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
            </svg>
            <p className="font-body text-sm text-[#2D4E66] leading-relaxed">
              This profile has been curated by CULO Village using publicly available content and original source links.{' '}
              <span className="text-[#3E6E92]">
                If this is your profile and you would like changes, you can claim it or request removal.
              </span>
            </p>
          </div>
          <div className="flex flex-col items-start sm:items-end gap-2.5 flex-shrink-0">
            <AreYouThisFounderCTA
              founder={founder}
              initialLabel="Is this you? Claim this profile →"
              initialClassName="inline-flex items-center gap-2 px-6 py-3 bg-[#3E6E92] text-white text-sm font-semibold rounded-xl hover:bg-[#345c7a] transition-colors"
            />
            {/* The banner text above already promises "claim it or request
                removal" — this is that actual link, not just a claim to
                have one. Pre-fills the message so CAPO gets the founder's
                name and slug without the person having to explain it. */}
            <Link
              to={`/culocontact?source=profile-removal-request&message=${encodeURIComponent(
                `Please remove my curated profile from The Culo Village.\n\nName: ${founder.name}\nProfile: ${typeof window !== 'undefined' ? window.location.origin : ''}/founders/${founder.slug}`,
              )}`}
              className="text-[11px] text-[#3E6E92] hover:underline"
            >
              Not you, or don't want to be listed? Request removal
            </Link>
          </div>
        </div>
      </InnerContainer>
    </div>
  )
}

// The black-box pitch — embedded INLINE within the same content column as
// the founder's own content (the article body on a story page, the "From
// Around the Web" cards on the founder page), inside a light-blue card
// sized to match that content, not as its own full-page-width section.
// ClaimProfileBanner (above) is the separate, plain banner further down
// the page near the footer.
export function ClaimPitchBox({ founder }: { founder: Founder }) {
  if (founder.profileStatus !== 'village-curated' || founder.userId) return null
  return (
    <div className="bg-charcoal rounded-2xl px-6 py-10 sm:px-10 sm:py-14 text-center">
      <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4">
        Is this your profile?
      </p>
      <h2 className="font-heading text-2xl sm:text-3xl font-bold text-white mb-5 leading-tight max-w-xl mx-auto">
        Structure your content into web articles
      </h2>
      <p className="font-body text-base text-white/70 leading-relaxed mb-8 max-w-xl mx-auto">
        Your first 10 articles are on us! Optional upgrade to edit your raw footage with Culo Creatives in Canva!
      </p>
      <div className="flex justify-center">
        <AreYouThisFounderCTA
          founder={founder}
          initialLabel="Claim your profile to publish instantly"
          initialClassName="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
        />
      </div>
    </div>
  )
}

// Same slot, same dark box, for a cold visitor reading a claimed
// founder's page — PublishPitchBox's "Go to your dashboard" CTA only
// makes sense for the founder themselves, so a stranger landing here
// instead gets the one thing that's actually relevant to them: a way to
// publish their own story. Without this, a claimed founder's page had no
// conversion CTA for a new reader at all in this slot — only the
// founder-only dashboard nudge, shown to everyone.
//
// `founder` + `large` are optional, used only where this box needs to also
// cover what ClaimPitchBox used to say on its own (e.g. StoryDetailPage) —
// a page showing both boxes back to back read as two separate dark pitches
// for the same thing. When `founder` is an unclaimed curated profile, a
// second, light-blue "claim" button sits next to the publish one instead of
// a whole separate box underneath.
export function JoinCuloPitchBox({ founder, large }: { founder?: Founder; large?: boolean } = {}) {
  const showClaim = founder && founder.profileStatus === 'village-curated' && !founder.userId
  return (
    <div className={large ? 'bg-charcoal rounded-2xl px-6 py-20 sm:px-16 sm:py-28 text-center' : 'bg-charcoal rounded-2xl px-6 py-10 sm:px-10 sm:py-14 text-center'}>
      <p className={large ? 'font-body text-sm font-semibold text-primary uppercase tracking-widest mb-5' : 'font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4'}>
        Got a story worth telling?
      </p>
      <h2 className={large ? 'font-heading text-4xl sm:text-5xl font-bold text-white mb-6 leading-tight max-w-3xl mx-auto' : 'font-heading text-2xl sm:text-3xl font-bold text-white mb-5 leading-tight max-w-xl mx-auto'}>
        Publish it free in the Village
      </h2>
      <p className={large ? 'font-body text-xl text-white/70 leading-relaxed mb-10 max-w-2xl mx-auto' : 'font-body text-base text-white/70 leading-relaxed mb-8 max-w-xl mx-auto'}>
        Join The Culo Village and we'll turn what you've already made into articles that help people find you.
      </p>
      <div className={large ? 'flex flex-wrap justify-center gap-4' : 'flex flex-wrap justify-center gap-3'}>
        <Link
          to="/onboarding"
          className={large
            ? 'inline-flex items-center justify-center px-9 py-5 bg-primary text-white text-lg font-semibold rounded-xl hover:bg-[#9C4624] transition-colors'
            : 'inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors'}
        >
          Publish your story free →
        </Link>
        {showClaim && founder && (
          <AreYouThisFounderCTA
            founder={founder}
            initialLabel="Claim your profile to publish instantly"
            initialClassName={large
              ? 'inline-flex items-center justify-center px-9 py-5 bg-[#3E6E92] text-white text-lg font-semibold rounded-xl hover:bg-[#345c7a] transition-colors'
              : 'inline-flex items-center justify-center px-7 py-3.5 bg-[#3E6E92] text-white text-base font-semibold rounded-xl hover:bg-[#345c7a] transition-colors'}
          />
        )}
      </div>
    </div>
  )
}

// The same dark pitch box, for a founder who's already claimed their
// profile — ClaimPitchBox above explicitly returns null the moment
// profileStatus leaves 'village-curated', so a founder who'd claimed but
// not yet published anything from their own archive got no box here at
// all, even with their whole imported archive still sitting unpublished.
// Terminology genuinely shifts once they've published at least one piece
// (per direct product direction) — "keep going", not "get started", and
// the free-quota line only makes sense before it's been used up.
export function PublishPitchBox({ founder, isOwnProfile, totalImported, publishedCount }: {
  founder: Founder
  isOwnProfile: boolean
  totalImported: number
  publishedCount: number
}) {
  const remaining = Math.max(0, totalImported - publishedCount)
  // The owner's own view is about what's left in THEIR queue — nothing
  // left means nothing to nudge them about. The public-facing version
  // (any other visitor) is a recruitment pitch built around what this
  // founder has already uploaded, not their remaining queue, so it still
  // has something worth showing even once they're fully published.
  if (isOwnProfile && remaining === 0) return null
  const hasPublished = publishedCount > 0

  return (
    <div className="bg-charcoal rounded-2xl px-6 py-10 sm:px-10 sm:py-14 text-center">
      <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4">
        {isOwnProfile ? (hasPublished ? 'Your archive' : 'Ready when you are') : 'Ready when you are'}
      </p>
      <h2 className="font-heading text-2xl sm:text-3xl font-bold text-white mb-5 leading-tight max-w-xl mx-auto">
        {isOwnProfile && hasPublished ? 'Keep publishing your archive' : 'Structure your content into web articles'}
      </h2>
      <p className="font-body text-base text-white/70 leading-relaxed mb-8 max-w-xl mx-auto">
        {!isOwnProfile
          ? `${founder.name} has uploaded ${totalImported} piece${totalImported === 1 ? '' : 's'}. Your first ${FREE_ARCHIVE_PUBLISH} articles are on us!`
          : hasPublished
            ? `${remaining} more imported piece${remaining === 1 ? '' : 's'} ready to go — ${
                publishedCount < FREE_ARCHIVE_PUBLISH ? 'still free' : 'optional upgrade to unlock the rest'
              }.`
            : `${remaining} imported piece${remaining === 1 ? '' : 's'} ready to go. Your first ${FREE_ARCHIVE_PUBLISH} articles are on us!`}
      </p>
      <div className="flex justify-center">
        {isOwnProfile ? (
          <Link
            to="/dashboard/import-content"
            className="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          >
            Go to your dashboard →
          </Link>
        ) : (
          <AreYouThisOwnerCTA
            founder={founder}
            initialLabel="Is this your archive?"
            initialClassName="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          />
        )}
      </div>
    </div>
  )
}
