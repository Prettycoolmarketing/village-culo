import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '../../lib/supabase'
import { getArchiveTier } from '../../config/archiveUnlock'
import { pcmLeadsService } from '../../services/pcmLeads'
import { PCM_SERVICES, PCM_SERVICE_IDS } from '../../config/pcmServices'
import { saveQuoteContext } from './serviceContactContext'
import { QuoteCheckout } from './QuoteCheckout'

interface ArchiveResult {
  total: number
  sources: { type: string; label: string; count: number }[]
  sample: { title: string; thumbnailUrl?: string; source: string }[]
}

type Step = 'form' | 'loading' | 'result' | 'error'

// The self-serve quote for the Village publishing service. A prospect
// coming from /marketing already gave their email to get here, so this
// never asks for it again beyond a confirm — it takes their content links,
// gets a cheap archive-size count (detect-archive-size, no full import),
// prices the one-off transfer from that count, and hands them straight to
// Stripe. Account + password happen after payment (stripe-archive-unlock
// webhook), not before.
export function PublishingQuoteModal({ email: initialEmail, onClose, service = 'publishing', serviceName = 'Blog Management', monthlyPrice = 900, directCheckout = false }: {
  email?: string
  onClose: () => void
  service?: 'publishing' | 'creatives' | 'full'
  serviceName?: string
  monthlyPrice?: number
  // Full Service's dedicated /fullservice page skips /contactshakas
  // entirely — the quote result shows the real payment buttons right here
  // instead of handing off to another page. /marketing/social's modal
  // still redirects (unchanged) since that page shows several services
  // side by side and /contactshakas is where those converge.
  directCheckout?: boolean
}) {
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('form')
  const [email, setEmail] = useState(initialEmail ?? '')
  const [youtube, setYoutube] = useState('')
  const [rss, setRss] = useState('')
  const [website, setWebsite] = useState('')
  const [instagramCount, setInstagramCount] = useState('')
  const [instagram, setInstagram] = useState('')
  const [facebook, setFacebook] = useState('')
  const [tiktok, setTiktok] = useState('')
  const [linkedin, setLinkedin] = useState('')
  const [result, setResult] = useState<ArchiveResult | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  async function runQuote() {
    setStep('loading')
    setErrorMsg('')

    // Best-effort — captured so Shakas can research, follow and contact
    // the person before the call, even if they never come back to pay.
    // Never blocks the quote itself.
    if (email.includes('@')) {
      void pcmLeadsService.submit({
        email, website: website.trim() || undefined, source: `marketing-quote-${service}`,
        youtube: youtube.trim() || undefined,
        rss: rss.trim() || undefined,
        instagramCount: instagramCount.trim() || undefined,
        instagram: instagram.trim() || undefined,
        facebook: facebook.trim() || undefined,
        tiktok: tiktok.trim() || undefined,
        linkedin: linkedin.trim() || undefined,
      })
    }

    try {
      if (!isSupabaseConfigured || !supabase) throw new Error('Not available right now — email us instead.')
      const { data, error } = await supabase.functions.invoke<ArchiveResult>('detect-archive-size', {
        body: {
          youtube: youtube.trim() || undefined,
          feeds: rss.trim() ? [rss.trim()] : undefined,
          sitemap: website.trim() || undefined,
          instagramCount: instagramCount.trim() ? Number(instagramCount.trim()) : undefined,
        },
      })
      if (error || !data) throw new Error(error?.message || 'Could not read your channels.')
      setResult(data)
      setStep('result')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.')
      setStep('error')
    }
  }

  const tier = result ? getArchiveTier(result.total) : null

  function bookACall() {
    if (!result) return
    saveQuoteContext({ service, serviceName, monthlyPrice, archiveTotal: result.total, email })
    navigate('/contactshakas')
  }

  const upfrontTotal = tier ? tier.price + monthlyPrice * 3 : 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      // No close-on-backdrop-click — a drag-select of text inside the card
      // that ends past its edge fires a native click whose target is this
      // backdrop, not the card, so stopPropagation on the card can't catch
      // it. Closing this is deliberate now: the X button, nothing else.
    >
      <div
        className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-xl"
      >
        <div className="flex items-start justify-between mb-4">
          <h2 className="font-heading text-2xl font-bold text-charcoal">Get your quote</h2>
          <button onClick={onClose} className="text-muted hover:text-charcoal text-xl leading-none" aria-label="Close">×</button>
        </div>

        {step === 'form' && (
          <>
            <p className="font-body text-sm text-muted mb-5">
              Paste in what you have. We do a quick count of your back catalogue and price the one-off
              transfer from that, then {serviceName} is ${monthlyPrice.toLocaleString()} AUD a month (3-month minimum).
            </p>
            <div className="flex flex-col gap-3">
              <Field label="Your email (optional — only needed if you decide to go ahead)">
                <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@business.com" className={inputClass} />
              </Field>
              <Field label="YouTube channel">
                <input type="url" value={youtube} onChange={e => setYoutube(e.target.value)}
                  placeholder="https://youtube.com/@yourchannel" className={inputClass} />
              </Field>
              <Field label="Podcast or blog RSS feed">
                <input type="url" value={rss} onChange={e => setRss(e.target.value)}
                  placeholder="https://.../feed.xml" className={inputClass} />
              </Field>
              <Field label="Website">
                <input type="url" value={website} onChange={e => setWebsite(e.target.value)}
                  placeholder="https://yourbusiness.com" className={inputClass} />
              </Field>
              <Field label="Roughly how many Instagram posts">
                <input type="number" value={instagramCount} onChange={e => setInstagramCount(e.target.value)}
                  placeholder="e.g. 400" className={inputClass} />
              </Field>
            </div>
            <p className="font-body text-xs text-muted mt-2">
              No need to be exact — we build in headroom for Stories saved to your archive, which don't show
              up in a normal post count.
            </p>

            <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mt-5 mb-3">
              Your social links (optional)
            </p>
            <div className="flex flex-col gap-3">
              <Field label="Instagram">
                <input type="url" value={instagram} onChange={e => setInstagram(e.target.value)}
                  placeholder="https://instagram.com/yourbusiness" className={inputClass} />
              </Field>
              <Field label="Facebook">
                <input type="url" value={facebook} onChange={e => setFacebook(e.target.value)}
                  placeholder="https://facebook.com/yourbusiness" className={inputClass} />
              </Field>
              <Field label="TikTok">
                <input type="url" value={tiktok} onChange={e => setTiktok(e.target.value)}
                  placeholder="https://tiktok.com/@yourbusiness" className={inputClass} />
              </Field>
              <Field label="LinkedIn">
                <input type="url" value={linkedin} onChange={e => setLinkedin(e.target.value)}
                  placeholder="https://linkedin.com/company/yourbusiness" className={inputClass} />
              </Field>
            </div>
            <p className="font-body text-xs text-muted mt-2">
              So we can see your existing presence before your call and keep in touch in the meantime.
            </p>
            {errorMsg && <p className="text-sm text-red-600 mt-3">{errorMsg}</p>}
            <button onClick={() => void runQuote()}
              className="mt-5 w-full px-6 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
              See my quote →
            </button>
          </>
        )}

        {step === 'loading' && (
          <div className="py-16 text-center">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="font-body text-sm text-muted">Counting your archive…</p>
          </div>
        )}

        {step === 'result' && result && tier && (
          <>
            {result.sample.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5 mb-5">
                {result.sample.slice(0, 8).map((s, i) => (
                  s.thumbnailUrl
                    ? <img key={i} src={s.thumbnailUrl} alt="" className="w-full aspect-square object-cover rounded-md" />
                    : <div key={i} className="w-full aspect-square rounded-md bg-[#F3EDE6]" />
                ))}
              </div>
            )}

            <div className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-xl p-5 mb-5">
              <p className="font-body text-sm text-muted mb-1">Your quote</p>
              <p className="font-body text-sm text-charcoal">
                One-off Archive Transfer <span className="font-semibold">{tier.priceLabel.replace(' once', '')}</span>
                <span className="text-muted"> · covers the initial import only</span>
              </p>
              <p className="font-body text-sm text-charcoal mt-1">
                {serviceName} <span className="font-semibold">${monthlyPrice.toLocaleString()} AUD / month</span>
                <span className="text-muted"> · 3-month minimum</span>
              </p>
            </div>

            {!email.includes('@') && (
              <div className="mb-5">
                <Field label="Your email — so we can send your quote and get you booked in">
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                    placeholder="you@business.com" className={inputClass} />
                </Field>
              </div>
            )}
            {errorMsg && <p className="text-sm text-red-600 mb-3">{errorMsg}</p>}

            {directCheckout ? (
              <QuoteCheckout
                service={service}
                serviceName={serviceName}
                monthlyPrice={monthlyPrice}
                archiveTotal={result.total}
                email={email}
              />
            ) : (
              <>
                <button
                  onClick={bookACall}
                  className="w-full px-6 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                >
                  Book a call →
                </button>
                <p className="font-body text-xs text-muted mt-1 text-center">
                  Archive Transfer plus your first 3 months — ${upfrontTotal.toLocaleString()} AUD upfront, or
                  ${monthlyPrice.toLocaleString()} a month then bills automatically from month 4. We'll go through
                  both options and secure your package on the call.
                </p>

                <div className="mt-6 pt-5 border-t border-border">
                  <p className="font-body text-xs font-semibold text-charcoal uppercase tracking-widest mb-3">
                    Our other services
                  </p>
                  <ul className="flex flex-col gap-2">
                    {PCM_SERVICE_IDS.filter(id => id !== service).map(id => (
                      <li key={id} className="flex items-baseline justify-between gap-3 font-body text-sm">
                        <span className="text-charcoal">{PCM_SERVICES[id].name}</span>
                        <span className="text-muted shrink-0">{PCM_SERVICES[id].monthlyLabel}{PCM_SERVICES[id].hasTransfer ? ' + Archive Transfer' : ''}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </>
        )}

        {step === 'error' && (
          <div className="py-10 text-center">
            <p className="font-body text-sm text-red-600 mb-4">{errorMsg}</p>
            <button onClick={() => setStep('form')} className="text-sm font-semibold text-primary hover:underline">
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const inputClass =
  'w-full border border-border rounded-xl px-3 py-2.5 text-sm text-charcoal placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-charcoal mb-1">{label}</label>
      {children}
    </div>
  )
}
