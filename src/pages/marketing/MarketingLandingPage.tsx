import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePageMeta } from '../../utils/usePageMeta'
import { InnerContainer } from '../../components/layout/PageContainer'
import { MarketingHero } from './MarketingHero'
import { MarketingLeadModal, hasCapturedLead } from './MarketingLeadModal'
import { PublishingQuoteModal } from './PublishingQuoteModal'
import { PCM_SUPPORT_EMAIL } from '../../config/pcmPaymentLinks'
import { PCM_SERVICES, PCM_SERVICE_IDS, type PcmServiceId } from '../../config/pcmServices'

type Dest = { label: string; source: string; to: string }

const PUBLISHING: Dest = { label: 'Publishing Service', source: 'marketing-publishing', to: '/marketing/publishing' }
const SOCIAL: Dest = { label: 'Social Media Partnership', source: 'marketing-social', to: '/marketing/social' }

const PUBLISHING_BODY = [
  'We go through the content you have already published across YouTube, podcasts, Instagram and your website and turn each piece into a structured Village article.',
  'Each article is built around the real idea, story or lesson inside the original content and connected back to your founder profile.',
  'You walk away with a growing body of searchable work that positions you around the things you actually know.',
  'We also give you the links to your founder profile and published articles so you can connect them back to your website, socials and existing content.',
]

const SOCIAL_BODY = [
  'This is for founders who want to keep showing up without having to manage the whole content machine themselves.',
  'We create up to 30 pieces of content each month using CULO Creatives across formats like Quick Rhythm, voiceover, talking head, carousel and founder story content.',
  'We handle hooks, captions, editing, scheduling and publishing across your social platforms and into CULO Village.',
  'An optional filming tier includes a half day content shoot every four weeks using Pretty Cool Marketing filming frameworks, with the footage turned around into content for the month ahead.',
]

export function MarketingLandingPage() {
  const navigate = useNavigate()
  const [dest, setDest] = useState<Dest | null>(null)
  const [quoteService, setQuoteService] = useState<'publishing' | 'creatives' | 'full' | null>(null)
  const [pendingService, setPendingService] = useState<'publishing' | 'creatives' | 'full' | null>(null)

  // Same lead-capture gate as go() below — the 5-card grid's "Get started"
  // used to open the quote/rates straight away, skipping the lead form
  // entirely for anyone who reached this page without clicking through the
  // hero or offer cards first.
  function goToService(id: PcmServiceId) {
    if (id === 'social' || id === 'content') { navigate('/marketing/social'); return }
    const serviceId = id as 'publishing' | 'creatives' | 'full'
    if (hasCapturedLead()) setQuoteService(serviceId)
    else setPendingService(serviceId)
  }

  usePageMeta({
    title: 'Done for you digital marketing — Pretty Cool Marketing',
    description:
      'You have been posting for years but it is not bringing leads. Pretty Cool Marketing turns your existing content into structured founder articles in CULO Village, and runs your social content end to end. A full content agency, Australia wide.',
    keywords: [
      'Pretty Cool Marketing', 'done for you services', 'founder content', 'content republishing',
      'CULO Village', 'AI search', 'social media partnership', 'founder library',
    ],
  })

  /** Open the lead form, or skip straight through if this browser already gave details. */
  function go(d: Dest) {
    if (hasCapturedLead()) navigate(d.to)
    else setDest(d)
  }

  return (
    <main className="min-h-screen bg-surface">
      <MarketingHero
        kicker="Pretty Cool Marketing"
        title="Done for you digital marketing"
        description={
          <>
            <p className="mb-4">
              You have been posting content on social media for years, but it hasn't been working to
              bring you leads?
            </p>
            <p className="mb-4">
              We take the videos, podcasts, blogs, website pages and Instagram posts you already have,
              turn them into structured founder content, and publish them into CULO Village so your
              work is easier to find through search and AI.
            </p>
            <p>
              We are a full content agency operating Australia wide, with content creators who can
              shoot, edit and distribute your content on all platforms.
            </p>
          </>
        }
        right={
          <div className="bg-surface border border-border rounded-2xl p-8 shadow-lg flex flex-col gap-3">
            <p className="font-heading text-2xl md:text-3xl font-bold text-charcoal text-center mb-2">See our rates</p>
            <button
              onClick={() => go(PUBLISHING)}
              className="px-5 py-3 bg-primary text-white text-sm font-semibold rounded-xl text-center hover:bg-[#9C4624] transition-colors"
            >
              Publishing Service pricing
            </button>
            <button
              onClick={() => navigate(SOCIAL.to)}
              className="px-5 py-3 bg-charcoal text-white text-sm font-semibold rounded-xl text-center hover:bg-[#1a1815] transition-colors"
            >
              Social Media Partnership pricing
            </button>
          </div>
        }
      />

      {/* ── Who this is for ───────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer className="max-w-3xl">
          <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-3">
            Who this is for
          </p>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
            Founders with real expertise, ready to be seen by the people who need it
          </h2>
        </InnerContainer>
      </section>

      {/* ── The two services ─────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface">
        <InnerContainer>
          <div className="grid md:grid-cols-2 gap-8">
            <OfferCard
              kicker="Publishing Service"
              title="Turn your back catalogue into a founder library"
              paragraphs={PUBLISHING_BODY}
              cta="See Publishing Service rates"
              onClick={() => go(PUBLISHING)}
            />
            <OfferCard
              kicker="Social Media Partnership"
              title="We run the content with you"
              paragraphs={SOCIAL_BODY}
              cta="See Social Media Partnership rates"
              onClick={() => navigate(SOCIAL.to)}
              dark
            />
          </div>
        </InnerContainer>
      </section>

      {quoteService && (
        <PublishingQuoteModal
          onClose={() => setQuoteService(null)}
          service={quoteService}
          serviceName={PCM_SERVICES[quoteService].name}
          monthlyPrice={PCM_SERVICES[quoteService].monthlyPrice}
        />
      )}

      {/* ── All five services — arch cards, same doorway shape as a Village
          Story card, so this still reads as the Village rather than a
          generic pricing table. No prices shown directly on the card on
          purpose (the actual number depends on what's involved) — but every
          CTA says "See pricing" rather than something vague like "Get
          started", so it's clear giving your details gets you the rate. */}
      <section className="py-16 md:py-20 bg-surface border-t border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-3 leading-tight text-center">
            Five ways we can run your content
          </h2>
          <p className="font-body text-lg text-muted mb-10 text-center max-w-2xl mx-auto">
            Pick the one that fits. Anything with a founder library also has a one-off Archive Transfer,
            quoted from the size of your back catalogue.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 lg:gap-4">
            {PCM_SERVICE_IDS.map((id, i) => {
              const s = PCM_SERVICES[id]
              return (
                <button
                  key={id}
                  onClick={() => goToService(id)}
                  className="group text-left flex flex-col bg-white shadow-card hover:shadow-md transition-all duration-300 overflow-hidden"
                  style={{ borderTopLeftRadius: '50% 40px', borderTopRightRadius: '50% 40px', borderBottomLeftRadius: '1rem', borderBottomRightRadius: '1rem' }}
                >
                  <div className={`flex items-center justify-center pt-8 pb-6 ${i % 2 === 0 ? 'bg-[#EBF2F8]' : 'bg-[#FBF1EB]'}`}>
                    <span className={`font-heading text-3xl font-bold ${i % 2 === 0 ? 'text-[#3E6E92]' : 'text-primary'}`}>{i + 1}</span>
                  </div>
                  <div className="flex-1 flex flex-col px-5 py-5">
                    <p className="font-heading text-base font-bold text-charcoal mb-1.5">{s.name}</p>
                    <p className="font-body text-sm text-muted leading-relaxed flex-1">{s.blurb}</p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {s.includes.publishing && <span className="text-[10px] px-2 py-0.5 rounded bg-[#EBF2F8] text-charcoal">Archive published</span>}
                      {s.includes.social && <span className="text-[10px] px-2 py-0.5 rounded bg-[#EBF2F8] text-charcoal">Socials run</span>}
                      {s.includes.shoots && <span className="text-[10px] px-2 py-0.5 rounded bg-[#EBF2F8] text-charcoal">Shoot every 4 weeks</span>}
                    </div>
                    <span className="font-body text-sm font-semibold text-primary mt-4 group-hover:underline">See pricing →</span>
                  </div>
                </button>
              )
            })}
          </div>
        </InnerContainer>
      </section>

      {/* ── Ready to start — blue section, orange buttons ────────────────── */}
      <section className="py-16 md:py-20 bg-[#EBF2F8] border-t border-[#CFE0EE]">
        <InnerContainer>
          <div className="grid md:grid-cols-2 gap-8 items-center">
            <div>
              <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
                Ready to start?
              </h2>
              <p className="mt-4 font-body text-lg text-charcoal/80 leading-relaxed">
                Choose the service that fits what you need and we will show you the pricing.
              </p>
              <p className="mt-2 font-body text-lg text-charcoal/80 leading-relaxed">
                Or email us at{' '}
                <a href={`mailto:${PCM_SUPPORT_EMAIL}`} className="text-charcoal font-semibold underline">
                  {PCM_SUPPORT_EMAIL}
                </a>
              </p>
            </div>
            <div className="md:justify-self-end w-full md:max-w-xs flex flex-col gap-3">
              <button
                onClick={() => go(PUBLISHING)}
                className="px-6 py-3 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
              >
                See Publishing Service rates
              </button>
              <button
                onClick={() => navigate(SOCIAL.to)}
                className="px-6 py-3 bg-charcoal text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] transition-colors"
              >
                See Social Media Partnership rates
              </button>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── Want to do it yourself — join CTA, mirrors Culo Creatives' bottom ── */}
      <section className="pb-16 md:pb-24 bg-[#EBF2F8]">
        <InnerContainer>
          <div className="bg-charcoal rounded-3xl px-8 py-14 md:px-16 md:py-20 text-center">
            <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4">
              Want to do it yourself?
            </p>
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-5 leading-tight max-w-2xl mx-auto">
              Join The Culo Village for free and publish your first 10 articles on us.
            </h2>
            <p className="font-body text-lg text-white/70 leading-relaxed mb-8 max-w-2xl mx-auto">
              Culo Creatives, the must-have editing tool inside Canva, is a separate optional add-on with an
              exclusive early-founder rate for as long as they stay subscribed.
            </p>
            <a
              href="https://www.culovillage.com/join"
              className="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
            >
              Join The Culo Village →
            </a>
          </div>
        </InnerContainer>
      </section>

      <MarketingLeadModal
        open={dest !== null}
        onClose={() => setDest(null)}
        onSuccess={() => { const d = dest; setDest(null); if (d) navigate(d.to) }}
        offerLabel={dest?.label ?? ''}
        source={dest?.source ?? 'marketing'}
      />

      <MarketingLeadModal
        open={pendingService !== null}
        onClose={() => setPendingService(null)}
        onSuccess={() => { const s = pendingService; setPendingService(null); if (s) setQuoteService(s) }}
        offerLabel={pendingService ? PCM_SERVICES[pendingService].name : ''}
        source={pendingService ? `marketing-grid-${pendingService}` : 'marketing-grid'}
      />
    </main>
  )
}

function OfferCard({
  kicker, title, paragraphs, cta, onClick, dark = false,
}: {
  kicker: string; title: string; paragraphs: string[]; cta: string; onClick: () => void; dark?: boolean
}) {
  return (
    <div className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-10 flex flex-col shadow-card">
      <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-3">{kicker}</p>
      <h3 className="font-heading text-2xl font-bold text-charcoal mb-4 leading-tight">{title}</h3>
      <div className="font-body text-muted leading-relaxed flex-1 mb-6 space-y-3">
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <button
        onClick={onClick}
        className={`inline-flex justify-center px-5 py-2.5 text-white text-sm font-semibold rounded-xl transition-colors ${
          dark ? 'bg-charcoal hover:bg-[#1a1815]' : 'bg-primary hover:bg-[#9C4624]'
        }`}
      >
        {cta}
      </button>
    </div>
  )
}
