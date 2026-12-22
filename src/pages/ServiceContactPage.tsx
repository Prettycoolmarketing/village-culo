import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePageMeta } from '../utils/usePageMeta'
import { InnerContainer } from '../components/layout/PageContainer'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { getArchiveTier } from '../config/archiveUnlock'
import { PCM_SERVICES, PCM_SERVICE_IDS } from '../config/pcmServices'
import { PCM_OFFERS, PCM_SUPPORT_EMAIL, isLive } from '../config/pcmPaymentLinks'
import { readQuoteContext, clearQuoteContext } from './marketing/serviceContactContext'

const CALENDLY_URL = 'https://calendly.com/connect-culovillage/30min'

const BIO_PARAGRAPHS = [
  'I’ve built multiple businesses from scratch: an adventure tour company, patented beach bag, digital marketing agency and marketing softwares.',
  'I love helping founders market their businesses and have the systems in place to do so without adding extra steps to your plate.',
  'Pretty Cool Marketing has a team ready to run that system for you, so book a call to see if our services align with your desires.',
]

/** The archive-based quote's own checkout — same create-pcm-checkout call
    PublishingQuoteModal used to make directly, moved here so the actual
    payment step lives on the one page built for securing a package. */
function QuoteCheckout({ service, serviceName, monthlyPrice, archiveTotal, email: initialEmail }: {
  service: 'publishing' | 'creatives' | 'full'
  serviceName: string
  monthlyPrice: number
  archiveTotal: number
  email: string
}) {
  const [email, setEmail] = useState(initialEmail)
  const [checkingOut, setCheckingOut] = useState<'upfront' | 'installment' | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  const tier = getArchiveTier(archiveTotal)
  const upfrontTotal = tier.price + monthlyPrice * 3
  const firstInstalment = Math.ceil(tier.price / 3)

  async function checkout(plan: 'upfront' | 'installment') {
    if (!email.includes('@')) { setErrorMsg('Enter the email you want your dashboard under.'); return }
    setCheckingOut(plan)
    setErrorMsg('')
    try {
      if (!isSupabaseConfigured || !supabase) throw new Error('Not available right now — email us instead.')
      const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>('create-pcm-checkout', {
        body: { email, service, archiveTotal, plan },
      })
      if (error || data?.error || !data?.url) throw new Error(data?.error || error?.message || 'Could not start checkout.')
      window.location.href = data.url
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.')
      setCheckingOut(null)
    }
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-primary p-8 shadow-lg">
      <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-2">Your quote</p>
      <h3 className="font-heading text-xl font-bold text-charcoal mb-4">{serviceName}</h3>
      <div className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-xl p-5 mb-5">
        <p className="font-body text-sm text-charcoal">
          One-off Archive Transfer <span className="font-semibold">{tier.priceLabel}</span>
          <span className="text-muted"> · covers the initial import only</span>
        </p>
        <p className="font-body text-sm text-charcoal mt-1">
          {serviceName} <span className="font-semibold">${monthlyPrice.toLocaleString()} AUD / month</span>
          <span className="text-muted"> · 3-month minimum</span>
        </p>
      </div>

      {!email.includes('@') && (
        <div className="mb-4">
          <label className="block text-xs font-medium text-charcoal mb-1">Your email — needed to set up your dashboard</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com"
            className="w-full border border-border rounded-xl px-3 py-2.5 text-sm text-charcoal placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white" />
        </div>
      )}
      {errorMsg && <p className="text-sm text-red-600 mb-3">{errorMsg}</p>}

      <div className="flex flex-col gap-3">
        <button
          onClick={() => void checkout('upfront')}
          disabled={!!checkingOut}
          className="w-full px-6 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
        >
          {checkingOut === 'upfront' ? 'Starting…' : `Pay upfront — $${upfrontTotal.toLocaleString()} AUD →`}
        </button>
        <p className="font-body text-xs text-muted -mt-1">
          Archive Transfer plus your first 3 months. ${monthlyPrice.toLocaleString()} a month then bills automatically from month 4.
        </p>

        <button
          onClick={() => void checkout('installment')}
          disabled={!!checkingOut}
          className="w-full px-6 py-3 border border-primary text-primary text-sm font-semibold rounded-xl hover:bg-primary/5 disabled:opacity-50 transition-colors"
        >
          {checkingOut === 'installment' ? 'Starting…' : 'Pay monthly instead →'}
        </button>
        <p className="font-body text-xs text-muted -mt-1">
          ${monthlyPrice.toLocaleString()} a month from today, with the Archive Transfer split across your first 3 invoices
          (first payment ${(monthlyPrice + firstInstalment).toLocaleString()} AUD).
        </p>
      </div>

      <p className="font-body text-xs text-muted mt-4 text-center">
        You set your dashboard password straight after payment.
      </p>
    </div>
  )
}

/** The two fixed-price offers — shown when there's no archive quote on hand
    (arriving here straight from /marketing/social, not through the quote
    tool). No lead-gate: by the time someone's ready to pay, asking for
    another form first is just friction. */
function FixedPriceOffers() {
  return (
    <div className="grid sm:grid-cols-2 gap-6">
      {(['tier2', 'tier3'] as const).map(id => {
        const offer = PCM_OFFERS[id]
        const live = isLive(offer.paymentLink)
        const href = live
          ? offer.paymentLink
          : `mailto:${PCM_SUPPORT_EMAIL}?subject=${encodeURIComponent(`I'd like to start: ${offer.name}`)}`
        return (
          <div key={id} className="bg-white rounded-2xl border border-border p-7 text-center flex flex-col">
            <p className="font-heading text-xl font-bold text-charcoal">{offer.name}</p>
            <p className="font-heading text-lg font-bold text-charcoal mt-1 mb-4">{offer.priceLabel} / month</p>
            <a
              href={href}
              className="mt-auto inline-flex items-center justify-center px-6 py-3 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
            >
              {live ? 'Secure your spot →' : 'Email us to start'}
            </a>
          </div>
        )
      })}
    </div>
  )
}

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
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-6 leading-tight">
            Already know what you need? Skip ahead.
          </h2>

          {quote ? (
            <QuoteCheckout
              service={quote.service}
              serviceName={quote.serviceName}
              monthlyPrice={quote.monthlyPrice}
              archiveTotal={quote.archiveTotal}
              email={quote.email}
            />
          ) : (
            <FixedPriceOffers />
          )}

          <div className="mt-10 pt-8 border-t border-[#CFE0EE]">
            <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-5">
              All our services
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-5">
              {PCM_SERVICE_IDS.filter(id => id !== 'full').map(id => {
                const s = PCM_SERVICES[id]
                const offer = id === 'social' ? PCM_OFFERS.tier2 : id === 'content' ? PCM_OFFERS.tier3 : null
                const href = offer
                  ? (isLive(offer.paymentLink) ? offer.paymentLink : `mailto:${PCM_SUPPORT_EMAIL}?subject=${encodeURIComponent(`I'd like to start: ${offer.name}`)}`)
                  : '/marketing'
                const label = offer ? (isLive(offer.paymentLink) ? 'Secure your spot →' : 'Email us to start') : 'Get a quote →'
                return (
                  <div key={id} className="bg-white rounded-2xl border border-border p-6 text-center flex flex-col">
                    <p className="font-heading text-base font-bold text-charcoal mb-1">{s.name}</p>
                    <p className="font-body text-sm text-muted leading-relaxed flex-1 mb-3">{s.blurb}</p>
                    <p className="font-heading text-lg font-bold text-charcoal mb-4">
                      {s.monthlyLabel}{s.hasTransfer ? ' + Archive Transfer' : ''}
                    </p>
                    <a
                      href={href}
                      className="mt-auto inline-flex items-center justify-center px-6 py-3 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                    >
                      {label}
                    </a>
                  </div>
                )
              })}
            </div>

            {/* Full Service — the biggest package, shown as one standout
                full-width card rather than squeezed into the 3-up grid. */}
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
          </div>
        </InnerContainer>
      </section>

      <section className="py-10 bg-surface text-center">
        <Link to="/marketing" className="text-sm font-medium text-primary hover:underline">← Back to Pretty Cool Marketing</Link>
      </section>
    </main>
  )
}
