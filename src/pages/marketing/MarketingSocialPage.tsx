import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { usePageMeta } from '../../utils/usePageMeta'
import { InnerContainer } from '../../components/layout/PageContainer'
import { MarketingHero } from './MarketingHero'
import { PublishingQuoteModal } from './PublishingQuoteModal'
import { PCM_SERVICES } from '../../config/pcmServices'

/** Every CTA on this page books a call instead of going straight to
    checkout — /contactshakas has the Calendly widget, Shakas's bio, and
    the direct "secure your package" payment links for anyone who already
    knows what they want. */
function BookCallButton({ label = 'Book a 30 minute call →', className = '' }: { label?: string; className?: string }) {
  return (
    <Link
      to="/contactshakas"
      className={`inline-flex w-full items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors ${className}`}
    >
      {label}
    </Link>
  )
}

const WAYS_TO_WORK = [
  {
    name: 'Social Media Management',
    blurb: 'You send the footage. We edit, get it approved, schedule and publish it across every platform.',
  },
  {
    name: 'Social Media Management + Content Creator',
    blurb: 'Everything in Social Media Management, plus a content shoot with you every 4 weeks.',
  },
  {
    name: 'Full Digital Marketing Service Manager',
    blurb: 'Your archive published, your socials run, and a content shoot every 4 weeks — everything handled.',
  },
]

const SMM_INCLUDES: [string, string][] = [
  ['30 pieces every month', 'Your footage is edited in Culo Creatives into a mix of content formats.'],
  ['Hooks and captions', 'Every piece comes with a curated hook and caption. Got an offer, price, launch or something specific you need mentioned? Tell us and we will work it in.'],
  ['Easy approvals in Canva', 'We send you a Canva edit link so you can see what is being created and request changes before anything is scheduled.'],
  ['Scheduling and distribution', 'Once approved, we schedule your content across your connected platforms using our publishing tools.'],
  ['Publishing into The Culo Village', 'Your content does not disappear after a few days in a feed. We also publish it into your Village so your growing body of work stays connected to you.'],
]

const THATS_ALL_FRAMEWORK_URL = '/stories/the-thats-all-framework-how-i-actually-get-my-content-out-of-my-camera-roll-and'

const CREATOR_INCLUDES: [ReactNode, ReactNode][] = [
  ['4 hours filming', 'A focused shoot with you or your team.'],
  [
    <>Built around the{' '}
      <Link to={THATS_ALL_FRAMEWORK_URL} className="text-primary hover:underline">"that's all" framework</Link>
    </>,
    'We deliberately capture different kinds of footage so you are not left with 30 versions of the same reel.',
  ],
  ['Footage backed up and organised', 'Everything is sorted after the shoot and prepared for editing.'],
  ['Edited in Culo Creatives', 'Your creator turns the footage into the month of content using the same system behind our Social Media Management service.'],
  ['Then we run the rest', 'Approvals, captions, hooks, scheduling, distribution and Village publishing are handled by our Pretty Cool team.'],
]

const TIMELINE: [string, string, string][] = [
  ['Day 1', 'Create', 'We film your content, or you send us the raw footage you already have.'],
  ['Days 2 to 3', 'Sort', 'Footage is backed up, organised and prepared for editing.'],
  ['Days 4 to 6', 'Create the content', 'We turn the footage into your monthly content inside Culo Creatives.'],
  ['Days 7 to 10', 'You approve it', 'You review everything through Canva and can manually update hooks and captions to personalise your posts even more! Editing formats set in place.'],
  ['Days 11 to 14', 'We schedule it', 'Approved content is scheduled across your connected platforms and prepared for publishing into The Culo Village.'],
]

function IncludeList({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <div className="space-y-5">
      {items.map(([title, body], i) => (
        <div key={i}>
          <p className="font-body text-charcoal font-semibold">{title}</p>
          <p className="font-body text-muted leading-relaxed mt-1">{body}</p>
        </div>
      ))}
    </div>
  )
}

export function MarketingSocialPage() {
  usePageMeta({
    title: 'Social media, run for you | Pretty Cool Marketing',
    description:
      'Pretty Cool Marketing turns your footage into 30 pieces of content a month, gets it approved, schedules it across your platforms and publishes it into The Culo Village. Send us your footage, or add a Content Creator and we make it with you.',
    keywords: [
      'social media management australia', 'done for you social media', 'content creator retainer',
      'founder content agency', 'Culo Creatives', 'social media scheduling', 'content shoot',
    ],
  })

  // ?quote=full or ?quote=creatives opens the quote modal immediately on
  // load — lets a single clean URL (e.g. /marketing/social?quote=full) act
  // as a dedicated Full Service landing page to send to a known lead,
  // without needing a whole separate route.
  const [params] = useSearchParams()
  const initialQuote = params.get('quote')
  const [quote, setQuote] = useState<'creatives' | 'full' | null>(
    initialQuote === 'creatives' || initialQuote === 'full' ? initialQuote : null,
  )

  return (
    <main className="min-h-screen bg-surface">
      {quote && (
        <PublishingQuoteModal
          onClose={() => setQuote(null)}
          service={quote}
          serviceName={PCM_SERVICES[quote].name}
          monthlyPrice={PCM_SERVICES[quote].monthlyPrice}
        />
      )}
      <MarketingHero
        kicker="Pretty Cool Marketing"
        title="Your socials, captured, made and posted for you"
        description={
          <>
            <p className="mb-4">Your business depends on you.</p>
            <p className="mb-4">
              Pretty Cool Marketing turns your raw footage into a full month of content, then takes care
              of the approvals, captions, scheduling, distribution and publishing into The Culo Village.
            </p>
            <p>
              You can send us the footage you already have, or add a Content Creator and we will come and
              document with you. Think interviews, events, your team, your customers captured and ready
              to be seen.
            </p>
          </>
        }
        right={
          // No single "start" button here — which package fits depends on
          // whether you're sending your own footage or want us to film it
          // too, so the two real starting points (with their own Stripe
          // checkout buttons) live below at #smm and #creator, not here.
          <div className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-lg flex flex-col gap-4">
            <p className="font-body text-sm font-semibold text-charcoal">Choose your package below:</p>
            <a href="#smm" className="block">
              <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest">Social Media Management</p>
              <p className="font-heading text-2xl font-bold text-charcoal">$3,000 AUD <span className="text-sm font-normal text-muted">/ month</span></p>
              <p className="font-body text-xs text-muted">You bring the footage.</p>
            </a>
            <div className="border-t border-border" />
            <a href="#creator" className="block">
              <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest">+ Content Creator</p>
              <p className="font-heading text-2xl font-bold text-charcoal">$3,888 AUD <span className="text-sm font-normal text-muted">/ month</span></p>
              <p className="font-body text-xs text-muted">We make the footage with you.</p>
            </a>
            <Link to="/contactshakas" className="mt-1 text-center text-sm font-semibold text-primary hover:underline">
              Or book a 30 minute call first →
            </Link>
          </div>
        }
      />

      {/* ── Choose how you want to work with us ─────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight">
            Choose how you want to work with us
          </h2>

          <div id="smm" className="scroll-mt-24 mb-16">
            <div className="mb-8">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-2">Social Media Management</p>
              <p className="font-heading text-2xl font-bold text-charcoal mb-1">$3,000 AUD / month</p>
              <p className="font-body text-lg font-semibold text-charcoal mb-4">You bring the footage. We run the content.</p>
              <div className="font-body text-muted leading-relaxed space-y-3 max-w-2xl">
                <p>Your content is created across a mix of formats including Quick Rhythm, voiceover,
                  talking head, vlogs, floating heads and carousels, all with your own footage.</p>
                <p>Everything is scheduled across your connected social platforms and published into The
                  Culo Village, so the work you are putting into your socials is also building your longer
                  term founder presence.</p>
              </div>
              <a
                href="#creator"
                className="mt-5 inline-flex items-center justify-center px-6 py-3 bg-white border border-primary text-primary text-sm font-semibold rounded-xl hover:bg-primary/5 transition-colors"
              >
                Don't have raw footage? Add a Content Creator →
              </a>
            </div>
            <div className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 md:p-10 mb-6">
              <p className="font-body text-sm font-semibold text-charcoal uppercase tracking-widest mb-5">What we take care of</p>
              <IncludeList items={SMM_INCLUDES} />
            </div>
            <div className="max-w-sm"><BookCallButton /></div>
          </div>

          <div id="creator" className="scroll-mt-24">
            <p className="font-body text-lg font-semibold text-charcoal mb-2">Want us to film the footage too?</p>
            <div className="mb-8">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-2">Social Media Management + Content Creator</p>
              <p className="font-heading text-2xl font-bold text-charcoal mb-1">$3,888 AUD / month</p>
              <p className="font-body text-lg font-semibold text-charcoal mb-4">We film, edit and distribute the content.</p>
              <div className="font-body text-muted leading-relaxed space-y-3 max-w-2xl">
                <p>Everything in Social Media Management, plus your own Pretty Cool Content Creator each
                  month.</p>
                <p>We spend 4 hours a month filming with you or your team, following our{' '}
                  <Link to={THATS_ALL_FRAMEWORK_URL} className="text-primary font-semibold hover:underline">"that's all" content framework</Link>.
                  That means B roll, talking heads, voiceovers, behind the scenes footage and the little
                  pieces that give us enough to work with once editing starts with our purpose driven
                  software in Canva: Culo Creatives.</p>
                <p>After the shoot, your creator will back up, organise and edit the footage in social
                  media ready posts. Client's will be able to edit hooks and captions directly during
                  approvals, with the formats set in place ready for scheduling, distribution and
                  publishing.</p>
              </div>
            </div>
            <div className="bg-[#EBF2F8] border-2 border-primary rounded-2xl p-8 md:p-10 mb-6">
              <p className="font-body text-sm font-semibold text-charcoal uppercase tracking-widest mb-5">Your monthly content day</p>
              <IncludeList items={CREATOR_INCLUDES} />
            </div>
            <div className="max-w-sm"><BookCallButton /></div>
          </div>
        </InnerContainer>
      </section>

      {/* ── What happens after you join ────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-y border-border">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-4 leading-tight">
            From raw footage to a month of content
          </h2>
          <p className="font-body text-muted leading-relaxed mb-8">
            We aim to have your first month of content edited, approved and scheduled within about two
            weeks of receiving everything we need from you. If you are on the Content Creator service,
            your shoot happens during that setup window.
          </p>
          <div className="border border-border rounded-2xl overflow-hidden">
            {TIMELINE.map(([when, label, body], i) => (
              <div key={when} className={`px-6 py-5 ${i % 2 ? 'bg-surface' : 'bg-background'}`}>
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-body text-sm font-semibold text-primary w-24 shrink-0">{when}</span>
                  <span className="font-heading text-lg font-bold text-charcoal">{label}</span>
                </div>
                <p className="font-body text-muted leading-relaxed mt-1 sm:ml-[calc(6rem+0.75rem)]">{body}</p>
              </div>
            ))}
          </div>
          <p className="font-body text-xs text-muted mt-4">
            Timings are approximate and depend on footage, approvals and account access being supplied
            on time.
          </p>
        </InnerContainer>
      </section>

      {/* ── A few things worth knowing ─────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-8 leading-tight">
            A few things worth knowing
          </h2>
          <div className="space-y-6 font-body text-muted leading-relaxed">
            <p>
              <strong className="text-charcoal">We create it. You stay in control.</strong> You approve
              your content before we schedule it. Once your month of content has been approved and
              scheduled, your team remains responsible for day to day community management, including
              comments, messages and conversations with your audience, unless we have agreed otherwise.
            </p>
            <p>
              <strong className="text-charcoal">Do not need us to film?</strong> No problem. You can use
              Social Media Management without the Content Creator add on. Send us enough raw footage to
              build the month from, ranging from short B roll clips through to longer talking head and
              voiceover footage. You bring the footage. We do the rest.
            </p>
            <p>
              <strong className="text-charcoal">Three months to build the rhythm.</strong> All Pretty
              Cool Marketing monthly management services begin with a 3 month minimum partnership. That
              gives us enough time to learn your business, build the workflow, understand what works,
              and create something more useful than thirty random posts every month. After your first
              three months, your partnership continues according to the terms of your service.{' '}
              <Link to="/terms" className="text-primary underline">Read the Terms</Link>.
            </p>
          </div>
        </InnerContainer>
      </section>

      {/* ── Want your archive published too? ───────────────────────────── */}
      <section id="full-service" className="scroll-mt-24 py-16 md:py-20 bg-surface border-t border-border">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-3 leading-tight">
            We can run your archive too.
          </h2>
          <p className="font-body text-lg text-muted mb-8">
            Add Blog Management and get both handled together — your archive published as founder articles,
            your socials managed end to end. The only extra cost is a one-off Archive Transfer, quoted from
            the size of your back catalogue.
          </p>

          {/* The blog/publishing side specifically — a Full Service visitor
              arriving from this page has only read about socials so far,
              not what "archive published" actually means. */}
          <div className="font-body text-muted leading-relaxed space-y-3 mb-10 max-w-2xl">
            <p>
              Full Service includes Blog Management on top of your socials — the YouTube videos, podcast
              episodes, Instagram posts, old blogs and features you have already made get brought into
              The Culo Village and turned into structured founder articles, 30 a month, by a designated
              writer.
            </p>
            <p>
              Not generic blogs written from scratch. Your own existing ideas, stories and expertise,
              pulled out of the content you already made and published as a growing, searchable body of
              work connected back to your founder profile — the same service covered in full on{' '}
              <Link to="/marketing/publishing" className="text-primary font-semibold hover:underline">
                Blog Management
              </Link>.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-border p-7 flex flex-col">
              <p className="font-heading text-xl font-bold text-charcoal">Village Creatives</p>
              <p className="font-body text-muted text-sm mt-1 mb-2">Archive published + socials run.</p>
              <p className="font-heading text-lg font-bold text-charcoal mb-4">$3,900 AUD / month</p>
              <button onClick={() => setQuote('creatives')} className="mt-auto inline-flex w-full items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
                Get your quote →
              </button>
            </div>
            <div className="bg-white rounded-2xl border-2 border-primary p-7 flex flex-col">
              <p className="font-heading text-xl font-bold text-charcoal">Full Service</p>
              <p className="font-body text-muted text-sm mt-1 mb-2">Everything, plus a shoot every 4 weeks.</p>
              <p className="font-heading text-lg font-bold text-charcoal mb-4">$4,788 AUD / month</p>
              <button onClick={() => setQuote('full')} className="mt-auto inline-flex w-full items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
                Get your quote →
              </button>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── What about ads? ──────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-[#EBF2F8] border-t border-[#CFE0EE]">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-4 leading-tight">
            What about ads?
          </h2>
          <p className="font-body text-lg text-charcoal/80 leading-relaxed">
            Ads management is recommended only after your first 3-month partnership, once your content is
            analysed and we have a fresh strategy discussion. We need to assess your website funnels and
            organic content data first, to make sure ads is actually the right next move for your business
            given your goals — not a default upsell.
          </p>
        </InnerContainer>
      </section>

      {/* ── Ways to work with us — same doorway shape as the Village grid
          on /marketing, three cards instead of five since this page is
          already Social-specific. "Learn more" rather than "See pricing"
          since the whole point of this page is to book a call, not land
          on a number. ──────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-t border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-3 leading-tight text-center">
            Three ways we can run your content
          </h2>
          <p className="font-body text-lg text-muted mb-10 text-center max-w-2xl mx-auto">
            Pick the one that fits, or book a call and we will help you choose.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {WAYS_TO_WORK.map((w, i) => (
              <div key={w.name} className="flex flex-col bg-white shadow-card hover:shadow-md transition-all duration-300 overflow-hidden rounded-2xl">
                <div className={`flex items-center justify-center pt-8 pb-6 ${i % 2 === 0 ? 'bg-[#EBF2F8]' : 'bg-[#FBF1EB]'}`}>
                  <span className={`font-heading text-3xl font-bold ${i % 2 === 0 ? 'text-[#3E6E92]' : 'text-primary'}`}>{i + 1}</span>
                </div>
                <div className="flex-1 flex flex-col px-5 py-5">
                  <p className="font-heading text-base font-bold text-charcoal mb-1.5">{w.name}</p>
                  <p className="font-body text-sm text-muted leading-relaxed flex-1">{w.blurb}</p>
                  <Link to="/contactshakas" className="font-body text-sm font-semibold text-primary mt-4 hover:underline">
                    Learn more →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── Final CTA ──────────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-[#EBF2F8] border-t border-[#CFE0EE]">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-8 leading-tight text-center">
            Ready to stop managing your own content?
          </h2>
          <div className="max-w-sm mx-auto">
            <BookCallButton />
          </div>
          <p className="text-center mt-8 font-body text-sm text-muted">
            All monthly services have a 3-month minimum.
          </p>
          <div className="flex justify-center mt-8">
            <a
              href="https://www.culovillage.com/culocreatives"
              className="inline-flex items-center justify-center px-6 py-3 bg-white border border-border text-charcoal text-sm font-semibold rounded-xl hover:border-primary hover:text-primary transition-colors"
            >
              Do it yourself with Culo Creatives in Canva →
            </a>
          </div>
        </InnerContainer>
      </section>
    </main>
  )
}
