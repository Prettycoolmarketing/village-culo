import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePageMeta } from '../utils/usePageMeta'
import { InnerContainer } from '../components/layout/PageContainer'
import { PCM_SERVICES, PCM_SERVICE_IDS } from '../config/pcmServices'
import { PCM_OFFERS, PCM_SUPPORT_EMAIL, isLive } from '../config/pcmPaymentLinks'
import { readQuoteContext, clearQuoteContext } from './marketing/serviceContactContext'
import { QuoteCheckout } from './marketing/QuoteCheckout'

const CALENDLY_URL = 'https://calendly.com/connect-culovillage/30min'

const BIO_PARAGRAPHS = [
  'I’ve built multiple businesses from scratch: an adventure tour company, patented beach bag, digital marketing agency and marketing softwares.',
  'I love helping founders market their businesses and have the systems in place to do so without adding extra steps to your plate.',
  'Pretty Cool Marketing has a team ready to run that system for you, so book a call to see if our services align with your desires.',
]

export function ServiceContactPage() {
  usePageMeta({
    title: 'Book a call | Pretty Cool Marketing',
    description: 'Talk to Shakas about running your content end to end — Blog Management, Social Media Management, or Full Service. Book a 30-minute call or secure your package now.',
  })

  const [quote] = useState(() => readQuoteContext())

  // One-time context — once they've landed here with it, it's served its
  // purpose. A refresh or coming back later shouldn't keep showing a stale
  // quote that may no longer match what they actually want.
  useEffect(() => { if (quote) clearQuoteContext() }, [quote])

  useEffect(() => {
    if (document.querySelector('script[src*="calendly.com/assets/external/widget.js"]')) return
    const s = document.createElement('script')
    s.src = 'https://assets.calendly.com/assets/external/widget.js'
    s.async = true
    document.body.appendChild(s)
  }, [])

  return (
    <main className="min-h-screen bg-surface">
      {/* ── Who you're talking to ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-background py-16 md:py-24 border-b border-border">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute -top-32 -right-32 w-[500px] h-[500px] rounded-full opacity-20" style={{ background: 'radial-gradient(circle, #7CA9CC 0%, transparent 70%)' }} />
          <div className="absolute -bottom-24 -left-24 w-[400px] h-[400px] rounded-full opacity-10" style={{ background: 'radial-gradient(circle, #5E6B4A 0%, transparent 70%)' }} />
        </div>
        <InnerContainer className="relative">
          <div className="grid gap-10 lg:gap-16 items-center lg:grid-cols-2">
            <div>
              <p className="font-body text-xs font-semibold text-charcoal/70 uppercase tracking-widest mb-4">
                Pretty Cool Marketing
              </p>
              <h1 className="font-heading text-4xl sm:text-5xl font-bold text-charcoal leading-tight mb-6">
                Let's talk about your business!
              </h1>
              <div className="font-body text-base sm:text-lg text-charcoal/80 leading-relaxed space-y-4 max-w-xl">
                <p className="font-semibold">Hey! I'm Shakas.</p>
                {BIO_PARAGRAPHS.map((p, i) => <p key={i}>{p}</p>)}
              </div>
            </div>
            <div className="flex justify-center">
              <div className="w-full max-w-sm rounded-3xl overflow-hidden shadow-lg border border-border bg-surface">
                <img src="/assets/pcm/shakas.png" alt="Shakas, founder of Pretty Cool Marketing" className="w-full aspect-square object-cover" />
              </div>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── Book a call ──────────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer className="max-w-3xl">
          <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-3">Book a call</p>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-6 leading-tight">
            Pick a time that works for you
          </h2>
          <div className="bg-white rounded-2xl shadow-lg p-2 sm:p-4">
            <div
              className="calendly-inline-widget"
              data-url={CALENDLY_URL}
              style={{ minWidth: '320px', height: '650px' }}
            />
          </div>
        </InnerContainer>
      </section>

      {/* ── Secure your package now ─────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-[#EBF2F8] border-b border-[#CFE0EE]">
        <InnerContainer className="max-w-5xl">
          <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-3">
            Secure your package now
          </p>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight">
            {quote ? 'Already know what you need? Skip ahead.' : 'Pick your package.'}
          </h2>

          {/* A personalised quote gets its own prominent checkout card up
              top — arriving cold (e.g. from /marketing/social) skips
              straight to the grid below instead, so the fixed-price tiers
              aren't shown twice on the same page. */}
          {quote && (
            <div className="mb-10 max-w-md">
              <QuoteCheckout
                service={quote.service}
                serviceName={quote.serviceName}
                monthlyPrice={quote.monthlyPrice}
                archiveTotal={quote.archiveTotal}
                email={quote.email}
              />
            </div>
          )}

          <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-5">
            {quote ? 'Or choose another service' : 'All our services'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
            {PCM_SERVICE_IDS.filter(id => id !== 'full').map(id => {
              const s = PCM_SERVICES[id]
              const offer = id === 'social' ? PCM_OFFERS.tier2 : id === 'content' ? PCM_OFFERS.tier3 : null
              const href = offer
                ? (isLive(offer.paymentLink) ? offer.paymentLink : `mailto:${PCM_SUPPORT_EMAIL}?subject=${encodeURIComponent(`I'd like to start: ${offer.name}`)}`)
                : '/marketing'
              const label = offer ? (isLive(offer.paymentLink) ? 'Secure your spot →' : 'Email us to start') : 'Get a quote →'
              return (
                <div key={id} className="bg-white rounded-2xl border border-border p-6 flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="flex-1">
                    <p className="font-heading text-base font-bold text-charcoal mb-1">{s.name}</p>
                    <p className="font-body text-sm text-muted leading-relaxed mb-3">{s.blurb}</p>
                    <p className="font-heading text-lg font-bold text-charcoal">
                      {s.monthlyLabel}{s.hasTransfer ? ' + Archive Transfer' : ''}
                    </p>
                  </div>
                  <a
                    href={href}
                    className="inline-flex items-center justify-center px-6 py-3 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors text-center shrink-0"
                  >
                    {label}
                  </a>
                </div>
              )
            })}
          </div>

          {/* Full Service — the biggest package, shown as one standout
              full-width card rather than squeezed into the grid above. */}
          <div className="bg-charcoal rounded-2xl p-8 md:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-2">Everything, handled</p>
              <p className="font-heading text-2xl font-bold text-white mb-2">{PCM_SERVICES.full.name}</p>
              <p className="font-body text-white/70 leading-relaxed max-w-xl">{PCM_SERVICES.full.blurb}</p>
            </div>
            <div className="flex flex-col items-start md:items-end gap-4 shrink-0">
              <p className="font-heading text-2xl font-bold text-white">
                {PCM_SERVICES.full.monthlyLabel} + Archive Transfer
              </p>
              <Link
                to="/marketing"
                className="inline-flex items-center justify-center px-6 py-3 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
              >
                Get a quote →
              </Link>
            </div>
          </div>

          <p className="font-body text-sm text-muted mt-6">
            Not sure which fits? Book the call above, or email{' '}
            <a href={`mailto:${PCM_SUPPORT_EMAIL}`} className="text-charcoal font-semibold underline">{PCM_SUPPORT_EMAIL}</a>.
          </p>
        </InnerContainer>
      </section>

      <section className="py-10 bg-surface text-center">
        <Link to="/marketing" className="text-sm font-medium text-primary hover:underline">← Back to Pretty Cool Marketing</Link>
      </section>
    </main>
  )
}
