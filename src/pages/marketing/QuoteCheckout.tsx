import { useState } from 'react'
import { supabase, isSupabaseConfigured } from '../../lib/supabase'
import { getArchiveTier } from '../../config/archiveUnlock'

// The archive-based quote's own checkout — same create-pcm-checkout call
// used from both /contactshakas (after the quote modal redirects there) and
// directly inline on /fullservice (no redirect at all, straight from the
// quote result to payment). Payment plan is shown first, then pay in full,
// since most clients coming off a quote want the lower number first.
export function QuoteCheckout({ service, serviceName, monthlyPrice, archiveTotal, email: initialEmail }: {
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
          onClick={() => void checkout('installment')}
          disabled={!!checkingOut}
          className="w-full px-6 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
        >
          {checkingOut === 'installment' ? 'Starting…' : 'Payment plan →'}
        </button>
        <p className="font-body text-xs text-muted -mt-1">
          ${monthlyPrice.toLocaleString()} a month from today, with the Archive Transfer split across your first 3 invoices
          (first payment ${(monthlyPrice + firstInstalment).toLocaleString()} AUD).
        </p>

        <button
          onClick={() => void checkout('upfront')}
          disabled={!!checkingOut}
          className="w-full px-6 py-3 border border-primary text-primary text-sm font-semibold rounded-xl hover:bg-primary/5 disabled:opacity-50 transition-colors"
        >
          {checkingOut === 'upfront' ? 'Starting…' : `Pay in full — $${upfrontTotal.toLocaleString()} AUD →`}
        </button>
        <p className="font-body text-xs text-muted -mt-1">
          Archive Transfer plus your first 3 months. ${monthlyPrice.toLocaleString()} a month then bills automatically from month 4.
        </p>
      </div>

      <p className="font-body text-xs text-muted mt-4 text-center">
        You set your dashboard password straight after payment.
      </p>
    </div>
  )
}
