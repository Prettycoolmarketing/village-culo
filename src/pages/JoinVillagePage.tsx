import type { ReactNode } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { usePageMeta } from '../utils/usePageMeta'
import { CULO_ORGANIZATION } from '../utils/seo'
import { useInstantJoin } from '../hooks/useInstantJoin'
import { WebmailButtons } from '../components/ui/WebmailButtons'
import { Navbar } from '../components/layout/Navbar'
import { Footer } from '../components/layout/Footer'
import { InnerContainer } from '../components/layout/PageContainer'
import { StoryGrid } from '../widgets/StoryGrid'
import { LiveFounderPagePreview } from '../components/ui/LiveFounderPagePreview'
import { getFounders } from '../services/founders'
import { getStories } from '../services/stories'

// A simple, static mock of a dashboard screen — same browser-chrome framing
// as LiveFounderPagePreview, but illustrative content instead of a live
// iframe, since there's no real screenshot asset for these pages yet.
function DashboardMockup({ path, children, className = '' }: { path: string; children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden bg-white ${className}`}>
      <div className="flex items-center gap-1.5 px-4 py-2.5 bg-[#F3EDE6] border-b border-border">
        <span className="w-2.5 h-2.5 rounded-full bg-red-300" />
        <span className="w-2.5 h-2.5 rounded-full bg-amber-300" />
        <span className="w-2.5 h-2.5 rounded-full bg-green-300" />
        <span className="ml-3 text-[10px] text-muted truncate font-body">culovillage.com{path}</span>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

// The Canva-variant hero (isCanva=true, ?source=canva) keeps its real
// Canva product screenshot — that pitch IS about Canva. The default
// (Village) hero used to show this same Canva screenshot despite pitching
// the Village, not Canva — a visitor reading "turn what you've made into
// something people can discover" landed on a photo of a Canva editing
// screen. Swapped for a live founder-page preview (LiveFounderPagePreview)
// instead, same device already used lower on this page and on the
// homepage — shows the actual thing being pitched, not a mismatched one.
const HERO_IMAGE_CANVA = '/join/join-hero-canva.jpg'

const GRID_ROW_1 = ['/join/grid-1.jpg', '/join/grid-2.jpg', '/join/grid-3.jpg']
const GRID_ROW_2 = ['/join/grid-4.jpg', '/join/grid-5.jpg', '/join/grid-6.jpg']

const OUTPUT_FORMATS = [
  { emoji: '📖', label: 'Blogs', desc: 'Turns what you actually said into a structured written story with a clear beginning, middle and point.' },
  { emoji: '✍️', label: 'Carousels', desc: 'Pulls the strongest ideas from your footage and turns them into swipeable content ready to design and publish.' },
  { emoji: '🗣️', label: 'Talking Head Reels', desc: 'Turns your talking-head footage into social-ready content with subtitles, hooks and captions.' },
  { emoji: '🎙️', label: 'Voice Over Reels', desc: 'Shapes your words into short-form stories layered over your own footage.' },
  { emoji: '🎥', label: 'Vlog Behind The Scenes Reels', desc: 'Turns your process, behind-the-scenes moments and everyday footage into content with a clear story.' },
  { emoji: '⚡', label: 'Quick Rhythm Reels', desc: 'Creates short, fast-paced edits with strong opening hooks and tighter cuts built to hold attention.' },
]

// Same "How it works" steps as CreativesPage's "Tell your story" section —
// reused verbatim (same images/copy) rather than re-described, so a founder
// gets the identical walkthrough whichever page they land on first.
const STEPS = [
  {
    title: 'Answer a few personalised questions',
    image: '/creatives/step-1-about-you.jpg',
    bullets: [
      <>Complete the <strong className="text-charcoal font-semibold">About You</strong> section with a few quick details about your business, expertise and brand.</>,
      <>CULO uses that information to generate personalised questions inside <strong className="text-charcoal font-semibold">Shape Your Idea</strong>.</>,
      <>Your answers help shape the hooks, captions, blogs, carousels and Quick Rhythm reels CULO creates.</>,
    ],
  },
  {
    title: 'Upload your raw footage',
    image: '/creatives/step-2-uploading-media.jpg',
    bullets: [
      <>Upload your existing footage into the relevant Media Library section: B-roll, Talking Head, Voice Over, Vlog or Photos.</>,
      <><strong className="text-charcoal font-semibold">B-roll</strong> can become background footage for Voice Over content or rotate through Quick Rhythm reels.</>,
      <><strong className="text-charcoal font-semibold">Talking Head, Voice Over</strong> and <strong className="text-charcoal font-semibold">Vlog</strong> clips can be structured into reels with subtitles, hooks and captions.</>,
      <><strong className="text-charcoal font-semibold">Photos</strong> can be turned into carousel content.</>,
    ],
  },
  {
    title: 'Get social media ready content back',
    image: '/creatives/step-3-ready-to-post.jpg',
    bullets: [
      <>Create ready-to-post content across Quick Rhythm, Voice Over, Talking Head and Vlog Style formats.</>,
      <>Your reels can come back with subtitles, hooks and captions, ready to finish and publish directly from Canva.</>,
    ],
  },
]

// How a Village article actually gets made — same pipeline copy as the old
// standalone /how-culo-works page, moved here since that page no longer has
// a nav entry. Shown on every /join visit (not Canva-gated): this is about
// the Village's editorial process, not the Creatives/Canva product.
const PIPELINE_STEPS = [
  {
    title: 'Research',
    desc: "CULO finds what's genuinely public and verifiable about a founder — their own sites, real press coverage, official company pages, social profiles — and separates confirmed fact from anything that can't be verified.",
  },
  {
    title: 'Writing',
    desc: 'A profile bio and individual articles are written only from what research actually confirmed. A claim a founder makes about themselves stays attributed to them, never stated as flat fact. Nothing is invented — not a stat, a quote, or a date.',
  },
  {
    title: 'Audit',
    desc: 'Every piece is checked a second time, independently, against the same source material it was written from — catching anything overstated, dropped attribution, or drifted from the evidence.',
  },
  {
    title: 'Human review',
    desc: 'A real person reviews what the audit flags before anything goes live. A clean pass can publish automatically; anything with a question mark waits for a person.',
  },
  {
    title: 'Publish',
    desc: 'The piece goes live under a clear "Written by Culo" byline, so it\'s never mistaken for the founder\'s own words.',
  },
]

const DASHBOARD_ITEMS = [
  { label: 'Import', desc: 'your existing posts — YouTube videos, podcast episodes, Instagram posts, articles you\'ve already published elsewhere — and CULO restructures each one into its own web article.' },
  { label: 'Content', desc: 'is where you review everything CULO has written or imported for you before it goes live — edit it, approve it, or send it back.' },
  { label: 'Publish', desc: 'is the one place you control what\'s actually live on your public profile.' },
  { label: 'Profile', desc: 'is where your bio, links, socials and business details live — the same information that appears on your public page.' },
]

const JOIN_FAQS = [
  {
    q: 'How are founder profiles researched?',
    a: 'CULO finds what\'s genuinely public and verifiable about a founder, then writes only from what that research confirmed — every piece is audited a second time. A clean audit can publish automatically; anything the audit flags waits for a real person to review first.',
  },
  {
    q: 'Can I edit or remove my profile?',
    a: 'Yes — full control, any time, free.',
  },
  {
    q: "Does CULO ever publish anything I didn't say or do?",
    a: 'No — every piece is sourced and attributed to you, never stated as flat fact; nothing is invented.',
  },
  {
    q: 'How much does it cost?',
    a: 'Joining and your first 10 published stories are free, forever. Beyond that, a one-time Archive Unlock fee applies based on how much you import — no subscription.',
  },
  {
    q: 'What can I import?',
    a: 'YouTube videos, podcast episodes, your own blog or website, Instagram and Snapchat archives, and anything you\'ve been featured in elsewhere — each becomes its own article.',
  },
  {
    q: 'Is Culo Creatives available yet?',
    a: 'Not yet — it\'s currently in review with Canva. Joining the Village now puts you first in line for access once it launches.',
  },
]

// The real, account-creating join flow, staged at /join. Every "coming
// soon" spot that used to be a bare email-capture waitlist (homepage hero,
// Archive page, the Canva CTA banner) now points here directly instead —
// joining the Village itself is real and live, only Culo Creatives in
// Canva is still pending approval. Creates a real account, not a waitlist
// row: email only, no password up front (better conversion — the founder
// sets a real password once inside the dashboard, via the "set your
// password" prompt in DashboardLayout).
//
// ?source=canva vs the default 'village' tags which funnel actually created
// the account, so CAPO can tell a Canva Marketplace deep-link apart from a
// direct culovillage.com signup. This is the exact URL the Canva app's
// "Join the Village" button should deep-link to: /join?source=canva

export function JoinVillagePage() {
  const [searchParams] = useSearchParams()
  const source = searchParams.get('source') === 'canva' ? 'canva' : 'village'
  const isCanva = source === 'canva'
  // Present when this visitor arrived via the "Continue in The Culo Village"
  // link inside the Canva app itself (not just /joincanva generally) — lets
  // village-culo's Stripe webhook notify the Canva app's own backend once
  // this founder actually starts paying, so CULO Creatives can gate premium
  // actions behind subscription status. See ensureJoinedFounder.
  const canvaUserId = searchParams.get('canvaUserId')?.trim() || undefined
  // The link pasted into the actual Canva Marketplace app listing (what a
  // user clicking "Culo Creatives" inside Canva's own app directory lands
  // on) — a real account, same as /joincanva. Kept as its own URL (rather
  // than reusing /joincanva) purely so CAPO can tell "came from the
  // Marketplace listing" apart from "clicked the button on
  // culovillage.com" later, via the ?via= tag — no behavior difference yet.

  // isCanva now only changes framing/emphasis (this visitor came in wanting
  // to create vs. wanting to market) — every self-serve signup, /join or
  // /joincanva alike, gets the same $25/mo, 14-day-trial Standard tier (see
  // ensureJoinedFounder), so pricing copy below is unified, not branched.
  usePageMeta(isCanva ? {
    title: 'Culo Creatives in Canva',
    description: 'Culo Creatives in Canva, coming soon — turn your raw footage into finished blogs, carousels and reels. Join the waitlist for first access.',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: JOIN_FAQS.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
      publisher: CULO_ORGANIZATION,
    },
  } : {
    title: 'Culo In Canva',
    description: 'Join the CULO Village — republish your content, and be first in line for Culo Creatives in Canva, coming soon.',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: JOIN_FAQS.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
      publisher: CULO_ORGANIZATION,
    },
  })

  const { email, setEmail, submitting, error, checkEmail, alreadyMember, handleSubmit, handleResend, resending, resent } = useInstantJoin(source, canvaUserId)

  if (alreadyMember) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-background flex items-center justify-center px-6">
          <div className="max-w-md w-full text-center">
            <h1 className="font-heading text-2xl font-bold text-charcoal mb-3">You're already a member</h1>
            <p className="font-body text-sm text-muted leading-relaxed mb-6">
              <span className="font-medium text-charcoal">{email}</span> already has a Culo Village account.
              Sign in to pick up where you left off.
            </p>
            <div className="flex flex-col gap-3">
              <Link to="/dashboard/login" className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-[#9C4624] transition-colors">
                Sign in
              </Link>
              <Link to="/dashboard/forgot-password" className="text-sm font-semibold text-primary hover:underline">
                Forgot or never set a password? Reset it →
              </Link>
            </div>
          </div>
        </main>
      </>
    )
  }

  if (checkEmail) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-background flex items-center justify-center px-6">
          <div className="max-w-md w-full text-center">
            <h1 className="font-heading text-2xl font-bold text-charcoal mb-3">Check your email</h1>
            <p className="font-body text-sm text-muted leading-relaxed mb-6">
              We sent a confirmation link to <span className="font-medium text-charcoal">{email}</span>. Click it,
              then come back here to get into your dashboard.
            </p>
            <WebmailButtons />
            <p className="font-body text-xs text-muted mt-6">
              {resent
                ? "Sent again — check your inbox (and spam folder)."
                : <>Didn't get it?{' '}
                    <button
                      onClick={() => void handleResend()}
                      disabled={resending}
                      className="font-semibold text-primary hover:underline disabled:opacity-60"
                    >
                      {resending ? 'Resending…' : 'Resend the email'}
                    </button>
                  </>}
            </p>
          </div>
        </main>
      </>
    )
  }

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-background">

      {/* ── Hero / join form — dark, same charcoal treatment as Creatives'
          own hero. Copy + form on the left, hero photo on the right, so the
          image isn't just decoration stacked below — it sits right where
          the eye lands next. */}
      <section className="bg-charcoal pt-28 pb-16 md:py-28" aria-labelledby="join-heading">
        <InnerContainer>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            <div className="text-center lg:text-left">
              <p className="font-body text-xs font-semibold text-primaryOnDark uppercase tracking-widest mb-4">
                {isCanva ? 'Join The Culo Village' : 'Free to join'}
              </p>
              <h1 id="join-heading" className="font-heading text-4xl sm:text-5xl font-bold text-white mb-6 leading-tight">
                {isCanva ? <>Structure Your Posts Into Web Articles For Discovery</> : <>Republish your posts as web articles,</>}
              </h1>
              <p className="font-body text-base md:text-lg text-white/70 leading-relaxed mb-4 max-w-xl mx-auto lg:mx-0">
                {isCanva ? (
                  <>Everything you've already posted is disappearing the moment the feed moves on — buried,
                  unsearchable, impossible for someone to find later even though it's still real, true and
                  valuable. The Culo Village pulls your existing posts, videos and podcasts together into a
                  permanent, searchable body of work connected back to your name.</>
                ) : (
                  <>The Culo Village connects your podcasts, videos, social posts, articles, businesses and expertise
                  into one public founder profile built for discovery across people, search engines and AI.</>
                )}
              </p>
              {isCanva && (
                <p className="font-body text-sm text-white/50 mb-6 max-w-xl mx-auto lg:mx-0">
                  Culo Creatives in Canva is coming soon, to make editing raw footage into social media posts easy.
                </p>
              )}
              <form onSubmit={e => void handleSubmit(e)} className="flex flex-col sm:flex-row gap-3 max-w-xl mx-auto lg:mx-0">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  aria-label="Email address"
                  className="flex-1 min-w-0 rounded-xl px-5 py-4 text-base bg-white/10 text-white placeholder:text-white/50 border border-white/20 focus:outline-none focus:ring-2 focus:ring-white/30 transition-colors"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="shrink-0 rounded-xl px-8 py-4 text-base font-semibold bg-primary text-white hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Joining…' : 'Join the Village'}
                </button>
              </form>
              {error && <p className="font-body text-sm text-red-400 text-center lg:text-left mt-3">{error}</p>}
              <p className="font-body text-xs text-white/60 mt-4">
                The Culo Village is free, forever · No spam emails
              </p>
              {!isCanva && (
                <div className="mt-5 inline-block text-left bg-white/5 border border-white/10 rounded-xl px-4 py-3 max-w-xl">
                  <p className="font-body text-xs font-semibold text-primaryOnDark uppercase tracking-widest mb-1">Bonus</p>
                  <p className="font-body text-sm text-white/80 leading-relaxed">
                    Join now and you'll be first in line to try Culo Creatives in Canva once it launches —{' '}
                    <Link to="/join?source=canva" className="font-semibold text-white hover:text-primary transition-colors underline underline-offset-4 decoration-white/30 hover:decoration-primary">
                      learn more →
                    </Link>
                  </p>
                </div>
              )}
            </div>
            {isCanva ? (
              <img
                src={HERO_IMAGE_CANVA}
                alt="A Canva project full of finished CULO Creatives content — vlog style reels, talking head reels, quick rhythm reels, voice over reels and captions, all generated from one founder's raw footage"
                className="w-full h-auto rounded-3xl"
              />
            ) : (
              <LiveFounderPagePreview className="block rounded-3xl border border-white/10 shadow-xl hover:shadow-2xl" />
            )}
          </div>
        </InnerContainer>
      </section>

      {/* ── Moving "The Culo Village" banner — dark, marquee-style, same
          repeated-wordmark treatment as a scrolling brand strip, sitting
          right above the Village pitch below it. Placed right after the
          hero, ahead of the Creatives walkthrough, so a founder knows what
          the Village actually is before reading three sections about the
          Creatives tool inside it. */}
      <section className="bg-charcoal py-6 overflow-hidden" aria-hidden="true">
        <style>{`
          @keyframes culo-village-marquee {
            from { transform: translateX(0); }
            to   { transform: translateX(-50%); }
          }
        `}</style>
        <div className="flex w-max" style={{ animation: 'culo-village-marquee 24s linear infinite' }}>
          {[0, 1].map(group => (
            <div key={group} className="flex items-center shrink-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i} className="flex items-center shrink-0">
                  <span className="font-heading text-2xl sm:text-3xl font-bold text-white/90 mx-6 whitespace-nowrap">
                    The Culo Village
                  </span>
                  <span className="text-primary text-2xl" aria-hidden="true">•</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* ── 2 products, 1 marketing system — the ecosystem statement,
          bridging the hero straight into "what is the Village" below.
          Culo Creatives makes it, The Culo Village publishes/discovers it —
          one combined system, not two separate pitches competing for
          attention.
          Canva-mode only: a visitor who arrived wanting Creatives genuinely
          needs this "oh, and there's also a Village" context before the
          Village pitch below makes sense. A visitor who arrived wanting the
          Village (the default — no ?source=canva, the far more common
          entry point) doesn't need a 2-product pitch before getting to the
          thing they actually came for; this used to run unconditionally and
          led every /join visit with Culo Creatives regardless of why they
          were actually here. */}
      {isCanva && (
      <section className="py-16 md:py-20 bg-background border-b border-border" aria-labelledby="ecosystem-heading">
        <InnerContainer>
          <h2 id="ecosystem-heading" className="font-heading text-3xl sm:text-4xl md:text-5xl font-bold text-charcoal text-center leading-tight mb-14">
            2 Products.<br className="sm:hidden" /> 1 Marketing System.
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-8 sm:gap-6 items-center max-w-4xl mx-auto">
            <div className="text-center">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">Create</p>
              <p className="font-heading text-xl sm:text-2xl font-bold text-charcoal mb-2">Culo Creatives</p>
              <p className="font-body text-sm text-muted leading-relaxed">Turns your raw footage and messy thoughts into finished content, inside Canva.</p>
            </div>
            <p className="font-heading text-3xl font-bold text-primary/30 text-center" aria-hidden="true">+</p>
            <div className="text-center">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">Publish &amp; Discover</p>
              <p className="font-heading text-xl sm:text-2xl font-bold text-charcoal mb-2">The Culo Village</p>
              <p className="font-body text-sm text-muted leading-relaxed">Gives everything you make a permanent, searchable home, connected back to you.</p>
            </div>
          </div>
          <p className="font-body text-base text-muted text-center max-w-xl mx-auto mt-12">
            Two separate problems, one repeatable workflow — not two tools competing for your attention.
          </p>
        </InnerContainer>
      </section>
      )}

      {/* ── What is The Culo Village — text left, a live scaled-down preview
          of a real founder page on the right, so it's an actual example
          rather than a description of one. */}
      <section className="py-16 md:py-20 bg-background" aria-labelledby="village-heading">
        <InnerContainer>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-center">
            <div>
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
                What is The Culo Village?
              </p>
              <h2 id="village-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal leading-tight mb-5">
                Your work is already out there. Make it findable.
              </h2>
              <p className="font-body text-base text-muted leading-relaxed mb-4">
                Republish your social posts, podcast appearances, videos, articles and other existing content as
                individual web stories connected to your founder profile, creating one growing body of work
                designed for discovery across people, search engines and AI.
              </p>
              <p className="font-body text-base text-muted leading-relaxed mb-8">
                Membership is free, forever, and your first 10 published stories are included. Culo Creatives,
                the editing tool inside Canva covered next, is a separate optional add-on with a 14-day free
                trial, then $25 AUD/month, (currently in review with Canva).
              </p>
              <a href="#join-heading" className="inline-flex items-center gap-2 text-primary font-body text-sm font-semibold hover:text-[#9C4624] transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" />
                </svg>
                Create your founder profile
              </a>
            </div>
            <DashboardMockup path="/dashboard/import" className="block rounded-2xl border border-border shadow-lg">
              <p className="font-heading text-sm font-bold text-charcoal mb-4">Republish your content as web articles</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { icon: '📹', label: 'YouTube', status: 'Connected' },
                  { icon: '🎙️', label: 'Podcast', status: 'Connected' },
                  { icon: '🌐', label: 'Blog', status: 'Connect' },
                  { icon: '📸', label: 'Instagram', status: 'Connect' },
                ].map(c => (
                  <div key={c.label} className="border border-border rounded-xl p-3">
                    <p className="text-lg mb-1" aria-hidden="true">{c.icon}</p>
                    <p className="font-heading text-xs font-bold text-charcoal">{c.label}</p>
                    <p className={`font-body text-[10px] font-semibold ${c.status === 'Connected' ? 'text-[#5E6B4A]' : 'text-primary'}`}>{c.status}</p>
                  </div>
                ))}
              </div>
            </DashboardMockup>
          </div>
        </InnerContainer>
      </section>

      {/* ── How it works — the editorial pipeline behind every Village
          article (research, writing, audit, human review, publish). Moved
          in from the old standalone /how-culo-works page, which no longer
          has a nav link. Shown on every /join visit, Canva or not. */}
      {/* ── Importing, your dashboard, and managing your profile — also
          moved in from /how-culo-works. Shown before How It Works now, per
          direct product direction (2026-11-13). */}
      <section className="py-16 md:py-20 bg-surface" aria-labelledby="dashboard-heading">
        <InnerContainer className="max-w-3xl">
          <h2 id="dashboard-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal mb-5">
            Importing, your dashboard, and managing your profile
          </h2>
          <p className="font-body text-base text-muted leading-loose mb-6">
            Once you're in, your dashboard is where you run the whole thing:
          </p>
          <ul className="space-y-4 mb-6">
            {DASHBOARD_ITEMS.map(item => (
              <li key={item.label} className="font-body text-base text-muted leading-relaxed">
                <span className="font-heading font-semibold text-charcoal">{item.label}</span> {item.desc}
              </li>
            ))}
          </ul>
          <p className="font-body text-base text-muted leading-loose">
            Everything stays editable, always. Nothing publishes without passing through this dashboard first, and
            nothing stays published if you decide to remove it.
          </p>
        </InnerContainer>
      </section>

      {/* ── Publish, with real numbers — Shakas is the real, live example:
          this isn't hypothetical, it's what an active founder's Publish
          tab actually looks like after using the Village for a while. */}
      {(() => {
        const shakas = getFounders().find(f => f.slug === 'shakas-designer')
        if (!shakas) return null
        const published = getStories({ founderId: shakas.id, publicOnly: true }).length
        return (
          <section className="py-16 md:py-20 bg-surface" aria-labelledby="publish-heading">
            <InnerContainer>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-center">
                <div>
                  <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
                    Publish
                  </p>
                  <h2 id="publish-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal leading-tight mb-5">
                    Ready to publish, at your own pace
                  </h2>
                  <p className="font-body text-base text-muted leading-relaxed mb-4">
                    Every piece Culo writes or imports for you lands here first, as a draft only you can see. Review
                    it, edit anything, then publish whenever you're ready — nothing goes live on its own.
                  </p>
                  <p className="font-body text-base text-muted leading-relaxed">
                    {shakas.name.trim()} has published {published} stories through the Village this way — real
                    content, published on their own schedule, still fully editable any time.
                  </p>
                </div>
                <DashboardMockup path="/dashboard/publish" className="block rounded-2xl border border-border shadow-lg">
                  <div className="flex items-center justify-between mb-4">
                    <p className="font-heading text-sm font-bold text-charcoal">Publish</p>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#5E6B4A]/10 text-[#5E6B4A]">{published} published</span>
                  </div>
                  <div className="space-y-2">
                    {[1, 2, 3].map(i => (
                      <div key={i} className="flex items-center gap-3 border border-border rounded-xl p-3">
                        <div className="w-10 h-10 rounded-lg bg-[#F3EDE6] shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="h-2 bg-[#F3EDE6] rounded w-3/4 mb-1.5" />
                          <div className="h-2 bg-[#F3EDE6] rounded w-1/2" />
                        </div>
                        <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-[#5E6B4A]/10 text-[#5E6B4A] shrink-0">Live</span>
                      </div>
                    ))}
                  </div>
                </DashboardMockup>
              </div>
            </InnerContainer>
          </section>
        )
      })()}

      <section className="py-16 md:py-20 bg-background border-y border-border" aria-labelledby="how-it-works-heading">
        <InnerContainer>
          <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3 text-center">
            How It Works
          </p>
          <h2 id="how-it-works-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal leading-tight mb-10 text-center">
            How an article gets made
          </h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {PIPELINE_STEPS.map((step, i) => (
              <li key={step.title} className="bg-background rounded-2xl border border-border p-6">
                <span className="font-heading text-sm font-bold text-primary">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="font-heading text-lg font-bold text-charcoal mt-2 mb-2">{step.title}</h3>
                <p className="font-body text-sm text-muted leading-relaxed">{step.desc}</p>
              </li>
            ))}
          </ol>
          <p className="font-body text-sm text-muted leading-relaxed text-center mt-8 max-w-2xl mx-auto">
            Every article carries a byline — "Written by CULO" — so it's always clear the founder didn't write it
            themselves, and every founder can edit, correct or remove anything on their profile at any time.
          </p>
        </InnerContainer>
      </section>

      {/* ── Frequently asked — also moved in from /how-culo-works, same
          FAQPage schema wired into usePageMeta above. */}
      <section className="py-16 md:py-20 bg-background" aria-labelledby="faq-heading">
        <InnerContainer className="max-w-4xl text-center">
          <a
            href="#join-heading"
            className="inline-flex items-center justify-center px-8 py-4 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors mb-14"
          >
            Join The Culo Village
          </a>
          <h2 id="faq-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal mb-10 text-left">
            Frequently asked
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-8 text-left">
            {JOIN_FAQS.map(f => (
              <div key={f.q}>
                <p className="font-heading font-semibold text-charcoal mb-1">{f.q}</p>
                <p className="font-body text-sm text-muted leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── Everything from here through the "how it works" steps is the
          Culo Creatives walkthrough — genuinely about Canva, not the
          Village. Canva-mode only, same reasoning as the "2 Products"
          section above: a default /join visitor came here for the
          Village, not a 4-section Creatives product tour. */}
      {isCanva && (
      <>
      {/* ── Moving "Culo Creatives in Canva" banner — blue, mirrors the
          dark "The Culo Village" strip above, sitting right before the
          Creatives walkthrough video. */}
      <section className="bg-charcoal py-6 overflow-hidden" aria-hidden="true">
        <style>{`
          @keyframes culo-creatives-marquee {
            from { transform: translateX(0); }
            to   { transform: translateX(-50%); }
          }
        `}</style>
        <div className="flex w-max" style={{ animation: 'culo-creatives-marquee 24s linear infinite' }}>
          {[0, 1].map(group => (
            <div key={group} className="flex items-center shrink-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i} className="flex items-center shrink-0">
                  <span className="font-heading text-2xl sm:text-3xl font-bold text-primary mx-6 whitespace-nowrap">
                    Culo Creatives in Canva
                  </span>
                  <span className="text-white/70 text-2xl" aria-hidden="true">•</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* ── What is CULO Creatives — on the Village's signature pale-blue
          gradient background (same soft radial circles as the homepage's
          HeroWidget). Copy sits next to the video, same side-by-side
          pattern as CreativesPage's "Watch the demo" section. */}
      <section className="relative overflow-hidden py-16 md:py-20" aria-labelledby="what-heading">
        <div className="absolute inset-0 bg-background" aria-hidden="true">
          <div
            className="absolute -top-32 -right-32 w-[500px] h-[500px] rounded-full opacity-20"
            style={{ background: 'radial-gradient(circle, #7CA9CC 0%, transparent 70%)' }}
          />
          <div
            className="absolute -bottom-24 -left-24 w-[400px] h-[400px] rounded-full opacity-10"
            style={{ background: 'radial-gradient(circle, #5E6B4A 0%, transparent 70%)' }}
          />
        </div>
        <InnerContainer className="relative">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-center">
            <div>
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-charcoal">
                <iframe
                  src="https://www.youtube.com/embed/qe0pMAlpVFc?start=22"
                  title="How to publish with CULO"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 w-full h-full"
                />
              </div>
            </div>
            <div>
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
                What is CULO Creatives in Canva?
              </p>
              <h2 id="what-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal leading-tight mb-5">
                Turn your raw footage into social media content in one workspace.
              </h2>
              <p className="font-body text-base text-muted leading-relaxed mb-4">
                Culo Creatives is a content creation tool available exclusively inside Canva that helps founders
                turn messy thoughts and raw footage into reels, carousels, captions and blogs built around what
                they actually know, say and experience.
              </p>
              <p className="font-body text-base text-muted leading-relaxed mb-4">
                A founder can have an incredible business and years of knowledge, but consistently turning that
                expertise into useful content takes time.
              </p>
              <p className="font-body text-base text-muted leading-relaxed">
                Culo Creatives helps structure your ideas, footage and stories into different content formats
                with hooks, subtitles and captions, all inside the Canva workspace you already use.
              </p>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── Product screenshot grid — 3 over 3, with the "raw footage" line
          as a single-line title spanning the top, now above How It Works. */}
      <section className="py-16 md:py-20 border-y border-border" aria-labelledby="product-heading">
        <InnerContainer>
          <h2 id="product-heading" className="font-heading text-xl sm:text-2xl lg:text-3xl font-bold text-charcoal text-center leading-tight mb-10 lg:whitespace-nowrap">
            Turn your raw footage into social media posts in one workspace
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-6">
            {GRID_ROW_1.map(src => (
              <img key={src} src={src} alt="CULO Creatives in Canva" className="w-full h-auto rounded-2xl border border-border" />
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {GRID_ROW_2.map(src => (
              <img key={src} src={src} alt="CULO Creatives in Canva" className="w-full h-auto rounded-2xl border border-border" />
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── How it works — same "Tell your story" section as CreativesPage,
          now sitting below the screenshot grid instead of above it. */}
      <section className="py-16 md:py-20 bg-background border-y border-border" aria-labelledby="how-heading">
        <InnerContainer>
          <div className="max-w-2xl mb-14 md:mb-12">
            <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
              How it works
            </p>
            <h2 id="how-heading" className="font-heading text-3xl sm:text-4xl font-bold text-charcoal leading-tight">
              Tell your story.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-8">
            {STEPS.map((s, i) => (
              <div key={s.title}>
                <div className="rounded-xl overflow-hidden border border-border mb-6 md:mb-4 bg-surface">
                  <img src={s.image} alt={`${s.title} — screenshot of CULO Creatives in Canva`} className="w-full h-auto" loading="lazy" />
                </div>
                <div className="w-11 h-11 rounded-full bg-primary/10 text-primary font-heading font-bold flex items-center justify-center mb-6 md:mb-4">
                  {i + 1}
                </div>
                <p className="font-heading text-xl font-semibold text-charcoal mb-3">{s.title}</p>
                <ul className="space-y-2.5">
                  {s.bullets.map((b, j) => (
                    <li key={j} className="flex gap-2.5 font-body text-base text-muted leading-relaxed">
                      <span className="text-primary shrink-0" aria-hidden="true">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>
      </>
      )}

      {/* ── Final CTA — Village-focused, shown regardless of entry mode so
          a default /join visitor still gets a closing CTA instead of the
          page just ending after "What is The Culo Village" above. ──────── */}
      <section className="py-16 md:py-20 text-center" aria-label="Join The Culo Village">
        <InnerContainer>
          <h2 className="font-heading text-2xl sm:text-3xl font-bold text-charcoal mb-4 leading-tight">
            Every founder has a story worth finding.
          </h2>
          <p className="font-body text-base text-muted leading-relaxed mb-2 max-w-xl mx-auto">
            Create with Culo Creatives, publish your existing and future work in The Culo Village, then share
            your stories wherever your audience already finds you.
          </p>
          <a
            href="#join-heading"
            className="inline-flex items-center justify-center px-8 py-4 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          >
            Join The Culo Village
          </a>
        </InnerContainer>
      </section>

      {/* ── Everything below is Creatives-specific again (output examples,
          the founder-note video, the "we'll run it for you" pitch) —
          Canva-mode only, same reasoning as above. */}
      {isCanva && (
      <>
      {/* ── What Culo Creatives turns your footage into — moved here from
          the standalone Creatives page, which will point straight at this
          /join funnel soon (keeping its "Creatives" label in the nav). */}
      <section className="py-16 md:py-20" aria-labelledby="output-heading">
        <InnerContainer>
          <h2 id="output-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal text-center leading-tight mb-10">
            What Culo Creatives turns your footage into
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {OUTPUT_FORMATS.map(f => (
              <div key={f.label} className="bg-surface border border-border rounded-2xl p-6">
                <span className="text-3xl mb-3 block">{f.emoji}</span>
                <p className="font-heading text-lg font-semibold text-charcoal mb-1.5">{f.label}</p>
                <p className="font-body text-sm text-muted leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── Explore the village — real evidence, not just the pitch above.
          On the same blue treatment as "What is CULO Creatives" above, with
          a short paragraph about the Village's actual services (not just
          the story grid alone), since this is the section that should sell
          what membership includes, not only show finished output. */}
      <section className="relative overflow-hidden py-16 md:py-20" aria-labelledby="explore-heading">
        <div className="absolute inset-0 bg-background" aria-hidden="true">
          <div
            className="absolute -top-32 -left-32 w-[500px] h-[500px] rounded-full opacity-20"
            style={{ background: 'radial-gradient(circle, #7CA9CC 0%, transparent 70%)' }}
          />
          <div
            className="absolute -bottom-24 -right-24 w-[400px] h-[400px] rounded-full opacity-10"
            style={{ background: 'radial-gradient(circle, #5E6B4A 0%, transparent 70%)' }}
          />
        </div>
        <InnerContainer className="relative">
          <div className="max-w-2xl mx-auto text-center mb-12">
            <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
              Explore the Village
            </p>
            <h2 id="explore-heading" className="font-heading text-2xl sm:text-3xl font-bold text-charcoal leading-tight mb-4">
              Incredible founders building a body of work from the knowledge they already share online.
            </h2>
            <p className="font-body text-base text-muted leading-relaxed mb-4">
              Every founder in The Culo Village gets a public profile connecting who they are, what they've
              built and the stories, ideas and expertise they've already shared.
            </p>
            <p className="font-body text-base text-muted leading-relaxed">
              Each piece of content can become its own published story, creating a growing body of work
              designed to be discovered by people, search engines and AI.
            </p>
          </div>
          <StoryGrid
            filter={{ publicOnly: true }}
            columns={3}
            cardVariant="vertical"
            limit={3}
            hideEmpty
            action={{ label: 'See all stories', href: '/stories' }}
          />
        </InnerContainer>
      </section>

      {/* ── Founder note ──────────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-y border-border" aria-labelledby="founder-note-heading">
        <InnerContainer>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-center">
            <div>
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-charcoal">
                <iframe
                  src="https://www.youtube.com/embed/Mv40KqkNwM8?start=250"
                  title="Shakas presenting CULO Creatives in Canva for World Digital Accessibility Day with A11yBytes"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 w-full h-full"
                />
              </div>
              <p className="font-body text-xs text-muted mt-3">
                Shakas presenting CULO Creatives in Canva for World Digital Accessibility Day with{' '}
                <a
                  href="https://a11ybytes.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  A11yBytes
                </a>
              </p>
            </div>
            <div className="text-center">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4">
                From the founder
              </p>
              <p id="founder-note-heading" className="font-body text-base sm:text-lg text-charcoal leading-relaxed mb-6">
                "Business owners don't have time to learn another course or wrestle with AI prompts to get
                strong storytelling content. I took Pretty Cool Marketing's proven workflow and made it
                accessible inside Canva — for the billions of users who struggle to tell their story and show
                up in all formats online."
              </p>
              <p className="font-body text-sm text-muted">Shakas — CEO / Founder of Pretty Cool Marketing x CULO</p>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── Want it done for you — bridges into Pretty Cool Marketing's
          done-for-you services for anyone who'd rather not run the
          publishing themselves. */}
      <section className="py-16 md:py-20 bg-charcoal text-center" aria-labelledby="services-heading">
        <InnerContainer className="max-w-2xl">
          <p className="font-body text-xs font-semibold text-primaryOnDark uppercase tracking-widest mb-4">
            Would rather not do this yourself?
          </p>
          <h2 id="services-heading" className="font-heading text-2xl sm:text-3xl font-bold text-white mb-4 leading-tight">
            Pretty Cool Marketing can run it for you
          </h2>
          <p className="font-body text-base text-white/70 leading-relaxed mb-8">
            Send us your footage and archive, and we run Culo Creatives for you — turning it into finished
            blogs, carousels and reels, publishing it into the Village and scheduling it across every platform,
            no Canva editing required on your end.
          </p>
          <Link
            to="/marketing"
            className="inline-flex items-center justify-center px-8 py-4 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          >
            See our services →
          </Link>
        </InnerContainer>
      </section>
      </>
      )}

      <Footer />
    </main>
    </>
  )
}
