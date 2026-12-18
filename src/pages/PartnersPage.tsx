import { usePageMeta } from '../utils/usePageMeta'
import { InnerContainer } from '../components/layout/PageContainer'

// Investor/partner-facing one-pager at culovillage.com/partners.
// Honest numbers only — no invented revenue/user figures. Three real
// businesses in the ecosystem (The Culo Village, Pretty Cool Marketing,
// Culo Creatives) each get their own section; Creatives is clearly
// labelled "in Canva review", not live, per its actual current status.

const STATS = [
  ['408', 'Published founder stories'],
  ['261', 'Founders in the Village'],
  ['76', 'Business profiles'],
] as const

const WHY_NOW = [
  ['Content already exists', 'Founders have years of raw footage, posts and captions sitting unused — Culo Village turns it into structured, searchable articles.'],
  ['AI search is changing discovery', 'Structured Q&A and real written content is what AI answer engines and search surface — not another disappearing reel.'],
  ['Three products, one pipeline', 'The Village (publishing), Pretty Cool Marketing (the service arm) and Culo Creatives (the in-Canva editing tool) all feed the same content engine.'],
] as const

const btnPrimary =
  'inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors'
const btnDark =
  'inline-flex items-center justify-center px-7 py-3.5 bg-charcoal text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] transition-colors'

export function PartnersPage() {
  usePageMeta({
    title: 'Partners — The Culo Village',
    description:
      'The Culo Village ecosystem: structured founder content publishing, a content agency, and an in-Canva editing app. An overview for partners and collaborators.',
    keywords: ['Culo Village', 'Culo Creatives', 'Pretty Cool Marketing', 'partners', 'investor'],
  })

  return (
    <div className="min-h-screen bg-background font-body text-charcoal">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-background py-16 md:py-24 border-b border-border">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div
            className="absolute -top-32 -right-32 w-[500px] h-[500px] rounded-full opacity-20"
            style={{ background: 'radial-gradient(circle, #7CA9CC 0%, transparent 70%)' }}
          />
        </div>
        <InnerContainer className="relative text-center max-w-3xl mx-auto">
          <p className="text-xs font-semibold text-charcoal/70 uppercase tracking-widest mb-4">For Partners</p>
          <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl font-bold text-charcoal leading-tight mb-6">
            A content ecosystem built from the ground up.
          </h1>
          <p className="text-base sm:text-lg text-charcoal/80 leading-relaxed max-w-2xl mx-auto mb-8">
            The Culo Village, Pretty Cool Marketing and Culo Creatives — three products, one founder, one pipeline
            for turning raw footage into lasting, discoverable content.
          </p>
          <a href="https://calendly.com/prettycoolmarketing_/30min" className={btnPrimary}>Book a conversation</a>
        </InnerContainer>
      </section>

      {/* ── Stats ────────────────────────────────────────────────────────── */}
      <section className="py-14 md:py-16 bg-surface border-b border-border">
        <InnerContainer>
          <div className="grid grid-cols-3 gap-6 max-w-3xl mx-auto text-center">
            {STATS.map(([n, label]) => (
              <div key={label}>
                <p className="font-heading text-3xl md:text-5xl font-bold text-primary">{n}</p>
                <p className="text-sm md:text-base text-muted mt-2">{label}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── Three products ───────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight text-center">
            Three products, one pipeline
          </h2>
          <div className="grid md:grid-cols-3 gap-6">
            <a href="/" className="group bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card hover:shadow-md transition-all">
              <h3 className="font-heading text-xl font-bold text-charcoal mb-2">The Culo Village</h3>
              <p className="text-muted leading-relaxed">
                The publishing platform. Founders turn raw content into structured stories, Q&amp;A and profiles — 408
                published so far.
              </p>
            </a>
            <a href="/marketing" className="group bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card hover:shadow-md transition-all">
              <h3 className="font-heading text-xl font-bold text-charcoal mb-2">Pretty Cool Marketing</h3>
              <p className="text-muted leading-relaxed">
                The service arm — filming, editing and content systems for founders who want it done for them.
              </p>
            </a>
            <a href="/creatives" className="group bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card hover:shadow-md transition-all">
              <h3 className="font-heading text-xl font-bold text-charcoal mb-2">Culo Creatives</h3>
              <p className="text-muted leading-relaxed">
                An editing app launching inside Canva — currently completing Canva's app review, not yet live.
              </p>
            </a>
          </div>
        </InnerContainer>
      </section>

      {/* ── Product demo imagery ─────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight text-center">
            Republish what you've already made
          </h2>
          <div className="grid md:grid-cols-2 gap-8 items-center max-w-5xl mx-auto">
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-background">
              <img src="/partners/culo-canva-promo-1.png" alt="Culo Creatives in Canva — republishing raw footage into structured articles" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-background">
              <img src="/partners/content-calendar-grid.png" alt="Culo content calendar — raw clips turned into structured posts" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-background">
              <img src="/partners/culo-canva-promo-2.png" alt="Culo Creatives in Canva — turning raw footage into web articles" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-background flex items-center justify-center p-10">
              <img src="/partners/culo-canva-icon.png" alt="Culo Creatives icon" className="w-32 h-32 object-contain" />
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── Why now ──────────────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight text-center">
            Why this, why now
          </h2>
          <div className="grid sm:grid-cols-3 gap-6">
            {WHY_NOW.map(([title, body]) => (
              <div key={title} className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card">
                <h3 className="font-heading text-lg font-bold text-charcoal mb-2 leading-snug">{title}</h3>
                <p className="text-muted leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="py-16 md:py-24 bg-background">
        <InnerContainer>
          <div className="bg-charcoal rounded-3xl px-8 py-14 md:px-16 md:py-20 text-center">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-5 leading-tight max-w-2xl mx-auto">
              Let's talk
            </h2>
            <p className="text-lg text-white/70 leading-relaxed mb-8 max-w-2xl mx-auto">
              Reach out if you're exploring a partnership, investment or collaboration across any part of the ecosystem.
            </p>
            <a href="https://calendly.com/prettycoolmarketing_/30min" className={btnPrimary}>Book a conversation</a>
          </div>
        </InnerContainer>
      </section>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="bg-charcoal text-white/80" role="contentinfo">
        <InnerContainer className="py-12">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-8">
            <p className="font-heading text-2xl font-bold text-white">
              The Culo <span className="text-primary">Village</span>
            </p>
            <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <a href="/marketing" className="text-white/60 hover:text-white transition-colors">Pretty Cool Marketing</a>
              <a href="/creatives" className="text-white/60 hover:text-white transition-colors">Culo Creatives</a>
              <a href="/" className="text-white/60 hover:text-white transition-colors">The Culo Village</a>
            </nav>
          </div>
        </InnerContainer>
      </footer>
    </div>
  )
}
