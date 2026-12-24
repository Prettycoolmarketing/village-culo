import { useState } from 'react'
import { usePageMeta } from '../../utils/usePageMeta'
import { InnerContainer } from '../../components/layout/PageContainer'
import { MarketingHero } from './MarketingHero'
import { PublishingQuoteModal } from './PublishingQuoteModal'
import { PCM_SERVICES } from '../../config/pcmServices'

// Not linked anywhere in the app's nav or marketing pages — this is a
// private, direct-send page. A known lead who has already had the
// conversation gets this URL and nothing else; there's no path to it that
// doesn't come from Mitchell sending it. It carries only Full Service (no
// other tier/pricing shown) and spells out the actual terms on the page
// itself, not just a link, so payment is a clearly-informed decision.
export function FullServicePage() {
  const [quoteOpen, setQuoteOpen] = useState(false)
  const service = PCM_SERVICES.full

  usePageMeta({
    title: 'Full Service | Pretty Cool Marketing',
    description: 'Your archive published, your socials run, and a content shoot every 4 weeks — everything, managed end to end.',
    noindex: true,
  })

  return (
    <main className="min-h-screen bg-surface">
      {quoteOpen && (
        <PublishingQuoteModal
          onClose={() => setQuoteOpen(false)}
          service="full"
          serviceName={service.name}
          monthlyPrice={service.monthlyPrice}
          directCheckout
        />
      )}

      <MarketingHero
        kicker="Pretty Cool Marketing — Full Service"
        title="Your digital marketing flow managed for you"
        description={
          <>
            <p className="mb-4">
              Full Service combines all three of what we do into one partnership: up to 90 old Instagram,
              YouTube or podcast episodes restructured and republished in The Culo Village, your socials
              edited, approved, scheduled and distributed across every platform; and a content shoot with
              our Pretty Cool Creator every 4 weeks so you never run out of raw footage.
            </p>
            <p>
              This page is just for you. Enter your details below, we'll quote your Archive Transfer from
              the size of your existing back catalogue, and you can pay securely through Stripe.
            </p>
          </>
        }
        right={
          <div className="bg-white rounded-2xl p-8 shadow-lg flex flex-col gap-4">
            <p className="font-body text-sm font-semibold text-charcoal">Full Service</p>
            <p className="font-heading text-3xl font-bold text-charcoal">{service.monthlyLabel}</p>
            <p className="font-body text-sm text-muted">
              + a one-off Archive Transfer, quoted from the size of your existing content.
            </p>
            <button
              onClick={() => setQuoteOpen(true)}
              className="mt-2 inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
            >
              Lock in service →
            </button>
          </div>
        }
      />

      {/* ── What's included ──────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-8 leading-tight">
            What's included
          </h2>
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-border p-7">
              <p className="font-heading text-lg font-bold text-charcoal mb-2">Blog Management — your archive, published</p>
              <p className="font-body text-muted leading-relaxed">
                We bring your existing content — YouTube videos, podcast episodes, Instagram posts, old
                blogs and features you've already made — into The Culo Village and turn it into up to 30
                structured founder articles a month, with SEO and human review. Not generic blogs written
                from scratch — your own existing ideas, stories and expertise, pulled out of what you've
                already made and published as a growing, searchable body of work connected back to your
                founder profile.
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-border p-7">
              <p className="font-heading text-lg font-bold text-charcoal mb-2">Social Media Management — your socials, run end to end</p>
              <p className="font-body text-muted leading-relaxed">
                Around 30 new pieces of content a month, edited in Culo Creatives, approved by you through
                a Canva link, then scheduled and distributed across your social platforms and into The
                Culo Village.
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-border p-7">
              <p className="font-heading text-lg font-bold text-charcoal mb-2">Content Creator — a shoot every 4 weeks</p>
              <p className="font-body text-muted leading-relaxed">
                A Pretty Cool Creator comes to you every 4 weeks for a half-day shoot (plus a
                backup/organisation day), briefed with a shot list, interview questions and your content
                strategy ahead of time. Priced for local shoots — travel is quoted separately. If you'd
                rather not shoot in a given cycle, you can instead provide 30 days' worth of raw footage
                for us to edit.
              </p>
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── What we need from you ───────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-t border-border">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-3 leading-tight">
            What we need from you
          </h2>
          <p className="font-body text-muted mb-8">
            Full Service moves fast on our end — these three things keep it moving on yours.
          </p>
          <ul className="space-y-4">
            <li className="flex gap-3 font-body text-lg text-charcoal/90 leading-relaxed">
              <span className="text-primary font-bold shrink-0">—</span>
              Send your material (brand files, footage, platform links) within a few days of starting —
              delays here push every following step back.
            </li>
            <li className="flex gap-3 font-body text-lg text-charcoal/90 leading-relaxed">
              <span className="text-primary font-bold shrink-0">—</span>
              Approve content within 48 hours of each round — late approvals can mean missed posting days
              that aren't rescheduled or made up.
            </li>
            <li className="flex gap-3 font-body text-lg text-charcoal/90 leading-relaxed">
              <span className="text-primary font-bold shrink-0">—</span>
              Confirm your shoot day each 4-week cycle on time.
            </li>
          </ul>
        </InnerContainer>
      </section>

      {/* ── What you're agreeing to ──────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-[#EBF2F8] border-t border-[#CFE0EE]">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-3 leading-tight">
            What you're agreeing to
          </h2>
          <p className="font-body text-muted mb-8">
            A plain-language summary of our full Terms of Service, specific to Full Service. The complete
            terms linked below are what actually govern the partnership — read this as a summary of them,
            not a separate agreement.
          </p>
          <div className="bg-white rounded-2xl p-8 shadow-lg font-body text-charcoal/90 leading-relaxed space-y-4 text-[15px]">
            <p>
              <strong className="text-charcoal">Payment and refunds.</strong> Full Service is non-refundable,
              including deposits and instalment payments. Once work has commenced — strategy, onboarding,
              planning or production — no refund is available.
            </p>
            <p>
              <strong className="text-charcoal">Minimum term.</strong> Full Service has a minimum term of 3
              months. After the minimum term, it continues month to month until cancelled with notice.
            </p>
            <p>
              <strong className="text-charcoal">The Archive Transfer.</strong> This is a separate, one-off
              setup fee that brings your existing body of work into the Village. It's quoted from the size
              of your archive at the time you start and covers the initial import only — anything you
              create or accumulate afterwards is handled by the monthly service, not a further transfer
              fee. If your archive size moves you into a higher pricing band before work begins, the quote
              is adjusted to the correct band before payment. If you choose to pay the Archive Transfer by
              instalment and later cancel the monthly service before all instalments are paid, the
              remaining transfer balance becomes due immediately — cancelling the service doesn't cancel
              or reduce the transfer fee.
            </p>
            <p>
              <strong className="text-charcoal">Your responsibilities.</strong> You need to complete
              onboarding, provide branding materials, supply footage and content on time, and give timely
              approvals. We're not liable for delays caused by late responses or missing materials.
            </p>
            <p>
              <strong className="text-charcoal">Approvals.</strong> Content is approved through a Canva
              edit link. Once a post is approved and scheduled, we make no further changes unless it fails
              to publish. Delayed or withheld approvals can cause missed posting days — missed content due
              to approval delays isn't recreated, carried over or rescheduled.
            </p>
            <p>
              <strong className="text-charcoal">Ceasing the partnership.</strong> You can cease at any time
              after the minimum term. If you do, content from shoots or editing you haven't yet approved
              may not be used.
            </p>
            <p>
              <strong className="text-charcoal">Content rights.</strong> You receive full commercial usage
              rights to the edited, delivered content. Raw footage remains Pretty Cool Marketing property
              unless otherwise agreed in writing.
            </p>
            <p>
              <strong className="text-charcoal">Liability.</strong> We're not liable for platform outages,
              algorithm changes, lost revenue, your delays, or events outside our control. Our total
              liability for this service won't exceed the amount you've paid for it.
            </p>
          </div>
          <p className="mt-6 font-body text-sm text-charcoal/80">
            By completing payment, you agree to our full{' '}
            <a href="/terms" className="text-primary font-semibold underline">Terms of Service</a>, which
            govern this partnership in full and take precedence over this summary.
          </p>
        </InnerContainer>
      </section>

      {/* ── Next steps ───────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-t border-border">
        <InnerContainer className="max-w-3xl">
          <h2 className="font-heading text-2xl md:text-3xl font-bold text-charcoal mb-4 leading-tight">
            Once you pay
          </h2>
          <p className="font-body text-muted leading-relaxed mb-8">
            You'll get an email confirming everything, with a link to the exact steps we need from you
            next — your brand story, your footage, your platform links and your Instagram archive export.
            Once we have your material, we'll build your strategy, shot list and interview questions, and
            confirm your first shoot day.
          </p>
          <button
            onClick={() => setQuoteOpen(true)}
            className="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          >
            Lock in service →
          </button>
        </InnerContainer>
      </section>
    </main>
  )
}
