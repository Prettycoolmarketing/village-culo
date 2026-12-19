import { usePageMeta } from '../utils/usePageMeta'
import { InnerContainer } from '../components/layout/PageContainer'

// Investor/partner-facing one-pager at culovillage.com/partners.
// Honest numbers only — no invented revenue, valuation, user or financial
// figures (those stay in a private deck, not here). Creatives is always
// described as "in Canva review", never as live. Acquisition channels not
// yet running (paid ads, Canva marketplace, partnerships) are framed as
// roadmap, not current state — most aren't live yet.

const STATS = [
  ['408', 'Published founder stories'],
  ['261', 'Founders in the Village'],
  ['76', 'Business profiles'],
] as const

const CHALLENGES = [
  'The time and expense of consistently producing content.',
  'The difficulty of organising and repurposing existing content.',
  'The need to become discoverable across traditional search and emerging AI-powered search experiences.',
] as const

const LIFECYCLE = [
  ['Existing content', 'Raw footage, social posts, photographs, videos and founder knowledge', null],
  ['Culo Creatives', 'Create and edit content inside Canva.', 'In Canva review'],
  ['The Culo Village', 'Publish, archive and make content discoverable.', 'Live publishing platform'],
  ['Pretty Cool Marketing', 'Manage the entire process for businesses.', 'Established marketing service arm'],
] as const

const DIFFERENTIATION_ROWS = [
  ['Founder and business profiles', '✓', '—', '—', '✓'],
  ['Searchable article publishing', '✓', '—', 'Varies', '✓'],
  ['Existing social content archiving', 'Varies', '—', 'Varies', '✓'],
  ['Automated content editing', '—', '✓', 'Varies', 'Planned'],
  ['Canva-based editing workflows', '—', 'Varies', 'Varies', 'In review'],
  ['Managed content services', 'Varies', '—', '✓', '✓'],
  ['Connected self-service and managed services', 'Varies', 'Varies', 'Varies', '✓'],
] as const

const BUSINESS_MODEL = [
  ['The Culo Village', 'Acquisition & transactional revenue', 'Free entry', 'Free founder profiles and initial article publishing, with paid archive expansion and optional services.'],
  ['Culo Creatives', 'Recurring software revenue', 'Subscription model', "Affordable content editing workflows designed to operate inside Canva, subject to app approval and launch."],
  ['Pretty Cool Marketing', 'Managed service revenue', 'Monthly retainers', 'Managed publishing, content creation, social media and comprehensive digital marketing services.'],
] as const

const ACQUISITION_CHANNELS = [
  ['Search engine discovery', 'Structured founder profiles, articles and educational content', 'Live'],
  ['AI discovery', 'Publishing accessible, well-structured content that AI search systems can reference', 'Live'],
  ['Founder-led marketing', "Shakas Designer's entrepreneurial stories, education and demonstrations", 'Live'],
  ['Community-led growth', 'Founder features, collaborations and shared articles', 'Live'],
  ['Paid advertising', 'Problem-led advertisements, product demonstrations and retargeting', 'Roadmap'],
  ['Direct outreach', 'Founder networks, business communities, creators and entrepreneurs', 'Roadmap'],
  ['Marketplace distribution', 'Potential customer acquisition through Canva, following app approval', 'Roadmap — depends on Canva approval'],
  ['Strategic partnerships', 'Agencies, business communities, educators and creator networks', 'Roadmap'],
] as const

const WHY_NOW = [
  ['The volume of content', 'Businesses are producing content continuously, but much of it remains underutilised after its initial publication.'],
  ['The evolution of search', 'AI-powered discovery is creating new opportunities for businesses to be found through well-structured, accessible information.'],
  ['The democratisation of content creation', 'Accessible software and AI-assisted workflows are reducing the technical barriers to producing professional content.'],
  ['The economics of marketing', 'Businesses need scalable alternatives to continuously increasing their internal marketing resources.'],
] as const

const READINESS = [
  ['Established digital marketing agency', 'Operational'],
  ['Founder publishing platform', 'Live'],
  ['Founder and business profiles', 'Live'],
  ['Content archive import functionality', 'Built'],
  ['Structured publishing infrastructure', 'Built'],
  ['Culo Creatives Canva app', 'In review'],
  ['Expanded organic and paid acquisition', 'Next stage'],
  ['Strategic distribution partnerships', 'Opportunity'],
] as const

const PARTNERSHIP_TYPES = [
  ['Strategic investors', 'Individuals with experience in SaaS, marketplaces, digital media and scalable technology businesses.'],
  ['Technology partners', 'Platforms and developers interested in connected content workflows, publishing and distribution.'],
  ['Commercial partners', 'Marketing agencies, creator networks and organisations that can introduce the ecosystem to their customers.'],
  ['Community partners', 'Founder communities, business networks, educators and entrepreneurial organisations.'],
] as const

const CALENDLY = 'https://calendly.com/prettycoolmarketing_/30min'

const btnPrimary =
  'inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors'
const btnDark =
  'inline-flex items-center justify-center px-7 py-3.5 bg-charcoal text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] transition-colors'
const btnOutline =
  'inline-flex items-center justify-center px-7 py-3.5 border border-charcoal/20 text-charcoal text-sm font-semibold rounded-xl hover:border-charcoal transition-colors'

function SectionLabel({ n, label }: { n: string; label: string }) {
  return <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-4">{n}. {label}</p>
}

export function PartnersPage() {
  usePageMeta({
    title: 'Partners & Investors — The Culo Village',
    description:
      'One founder, three interconnected businesses: an ecosystem turning existing and future content into lasting, discoverable digital assets. For partners and investors.',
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
          <p className="text-xs font-semibold text-charcoal/70 uppercase tracking-widest mb-4">For Partners &amp; Investors</p>
          <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl font-bold text-charcoal leading-tight mb-6">
            The content already exists. We're building the infrastructure to make it more valuable.
          </h1>
          <p className="text-base sm:text-lg text-charcoal/80 leading-relaxed max-w-2xl mx-auto mb-8">
            One founder. Three interconnected businesses. An ecosystem designed to transform existing and future
            content into lasting, discoverable digital assets — from raw footage to branded social media content,
            searchable web articles and ongoing digital marketing services.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a href={CALENDLY} className={btnPrimary}>Book a founder conversation</a>
            <a href={CALENDLY} className={btnOutline}>Request investor information</a>
          </div>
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

      {/* ── 01. The market opportunity ───────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer className="max-w-3xl mx-auto">
          <SectionLabel n="01" label="The market opportunity" />
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight mb-6">
            Years of content. Very little lasting infrastructure.
          </h2>
          <p className="text-charcoal/80 leading-relaxed mb-6">
            Founders and businesses have spent years investing in photography, videography, social media and
            personal branding. Yet much of that investment remains scattered across social platforms, buried in
            camera rolls or dependent on algorithms for discovery.
          </p>
          <p className="text-charcoal/80 leading-relaxed mb-4">
            At the same time, businesses face three increasingly important challenges:
          </p>
          <ul className="space-y-3 mb-6">
            {CHALLENGES.map(c => (
              <li key={c} className="flex gap-3 text-charcoal/80 leading-relaxed">
                <span className="text-primary font-bold shrink-0">→</span>
                <span>{c}</span>
              </li>
            ))}
          </ul>
          <p className="text-charcoal/80 leading-relaxed">
            Rather than asking businesses to continually create more, we're building an ecosystem that helps them
            extract more value from what they already have.
          </p>
        </InnerContainer>
      </section>

      {/* ── 02. The solution ─────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="02" label="The solution" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              Three businesses. One content lifecycle.
            </h2>
          </div>
          <div className="grid md:grid-cols-4 gap-4 max-w-5xl mx-auto">
            {LIFECYCLE.map(([title, body, tag]) => (
              <div key={title} className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-6 shadow-card flex flex-col">
                <h3 className="font-heading text-lg font-bold text-charcoal mb-2 leading-snug">{title}</h3>
                <p className="text-muted leading-relaxed flex-1">{body}</p>
                {tag && <span className="mt-4 inline-block text-xs font-semibold text-primary uppercase tracking-wide">{tag}</span>}
              </div>
            ))}
          </div>
          <p className="text-center text-charcoal/80 leading-relaxed max-w-2xl mx-auto mt-10">
            Customers can enter the ecosystem at any stage. Each business solves a different part of the content
            lifecycle, while creating opportunities for customers to move between products as their needs evolve.
          </p>
        </InnerContainer>
      </section>

      {/* ── Product demo imagery ─────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer>
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal mb-10 leading-tight text-center">
            Republish what you've already made
          </h2>
          <div className="grid md:grid-cols-2 gap-8 items-center max-w-5xl mx-auto">
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-surface">
              <img src="/partners/culo-canva-promo-1.png" alt="Culo Creatives in Canva — republishing raw footage into structured articles" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-surface">
              <img src="/partners/content-calendar-grid.png" alt="Culo content calendar — raw clips turned into structured posts" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-surface">
              <img src="/partners/culo-canva-promo-2.png" alt="Culo Creatives in Canva — turning raw footage into web articles" className="w-full object-cover" />
            </div>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-surface flex items-center justify-center p-10">
              <img src="/partners/culo-canva-icon.png" alt="Culo Creatives icon" className="w-32 h-32 object-contain" />
            </div>
          </div>
        </InnerContainer>
      </section>

      {/* ── 03. Competitive differentiation ──────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="03" label="Competitive differentiation" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              Most platforms solve one part of the problem. We're connecting the parts.
            </h2>
          </div>
          <div className="overflow-x-auto max-w-5xl mx-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="py-3 pr-4 font-heading font-bold text-charcoal">Capability</th>
                  <th className="py-3 px-4 font-heading font-bold text-charcoal">Publishing platforms</th>
                  <th className="py-3 px-4 font-heading font-bold text-charcoal">Editing software</th>
                  <th className="py-3 px-4 font-heading font-bold text-charcoal">Marketing agencies</th>
                  <th className="py-3 pl-4 font-heading font-bold text-primary">CULO ecosystem</th>
                </tr>
              </thead>
              <tbody>
                {DIFFERENTIATION_ROWS.map(([label, a, b, c, d]) => (
                  <tr key={label} className="border-b border-border/60">
                    <td className="py-3 pr-4 text-charcoal/80">{label}</td>
                    <td className="py-3 px-4 text-muted text-center">{a}</td>
                    <td className="py-3 px-4 text-muted text-center">{b}</td>
                    <td className="py-3 px-4 text-muted text-center">{c}</td>
                    <td className="py-3 pl-4 text-primary font-semibold text-center">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-center text-charcoal/80 leading-relaxed max-w-2xl mx-auto mt-10">
            Our approach is not to replace every existing platform. It's to connect the creation, publishing and
            management of content into one commercial ecosystem.
          </p>
        </InnerContainer>
      </section>

      {/* ── 04. The business model ───────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="04" label="The business model" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              Free publishing creates acquisition. Software creates recurring revenue. Services create higher-value relationships.
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {BUSINESS_MODEL.map(([name, kind, model, body]) => (
              <div key={name} className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card">
                <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-2">{kind}</p>
                <h3 className="font-heading text-xl font-bold text-charcoal mb-1">{name}</h3>
                <p className="text-sm font-semibold text-charcoal/70 mb-3">{model}</p>
                <p className="text-muted leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
          <p className="text-center text-charcoal/80 leading-relaxed max-w-2xl mx-auto mt-10">
            The model is designed to support founders throughout different stages of business growth, from those
            starting with limited resources to established businesses requiring a fully managed content system.
          </p>
        </InnerContainer>
      </section>

      {/* ── 05. Customer acquisition and retention ───────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="05" label="Customer acquisition and retention" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              One customer. Multiple opportunities to create value.
            </h2>
            <p className="text-charcoal/80 leading-relaxed mt-4">
              Rather than relying exclusively on paid advertising, CULO is designed around multiple acquisition
              channels that support one another. The channels already running today are marked Live; the rest are
              roadmap items for once Creatives launches and the team has capacity to run them.
            </p>
          </div>
          <div className="max-w-5xl mx-auto space-y-3">
            {ACQUISITION_CHANNELS.map(([channel, strategy, status]) => (
              <div key={channel} className="bg-background border border-border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
                <div className="sm:w-56 shrink-0">
                  <p className="font-heading font-bold text-charcoal">{channel}</p>
                  <span className={`text-xs font-semibold uppercase tracking-wide ${status === 'Live' ? 'text-primary' : 'text-charcoal/50'}`}>{status}</span>
                </div>
                <p className="text-muted leading-relaxed">{strategy}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── 06. The growth flywheel ──────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer className="max-w-3xl mx-auto">
          <SectionLabel n="06" label="The growth flywheel" />
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight mb-6">
            Every published story creates another opportunity for discovery.
          </h2>
          <p className="text-charcoal/80 leading-relaxed mb-4">
            As the publishing library grows, so does the potential number of entry points into the ecosystem.
            Founders have a reason to share their articles. Readers have a reason to discover other founders.
            Businesses have a reason to return and publish more.
          </p>
          <p className="text-charcoal/80 leading-relaxed">
            The aim is to build compounding organic acquisition alongside paid marketing, rather than remaining
            entirely dependent on advertising spend.
          </p>
        </InnerContainer>
      </section>

      {/* ── 07. Why now ──────────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10 text-center">
            <SectionLabel n="07" label="Why now?" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              CULO sits at the intersection of four opportunities.
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {WHY_NOW.map(([title, body]) => (
              <div key={title} className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card">
                <h3 className="font-heading text-lg font-bold text-charcoal mb-2 leading-snug">{title}</h3>
                <p className="text-muted leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </InnerContainer>
      </section>

      {/* ── 08. Founder story ────────────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer className="max-w-3xl mx-auto">
          <SectionLabel n="08" label="Built by someone who experienced the problem" />
          <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight mb-6">
            I didn't build this ecosystem because I was looking for a business idea. I built it because I needed it.
          </h2>
          <p className="text-charcoal/80 leading-relaxed mb-4">
            I'm Shakas, an Australian serial entrepreneur with 15 years of experience in photography and
            videography. I've built a tourism business, designed a physical consumer product and operated a
            digital marketing agency.
          </p>
          <p className="text-charcoal/80 leading-relaxed mb-4">
            Across every business, I experienced the same problem: creating content, editing it, distributing it
            and continually starting the process again. I also accumulated years of stories, footage and
            experiences that were no longer easily discoverable.
          </p>
          <p className="text-charcoal/80 leading-relaxed">
            The Culo Village, Pretty Cool Marketing and Culo Creatives are the result of bringing those experiences
            together and building the infrastructure I wanted as a business owner.
          </p>
        </InnerContainer>
      </section>

      {/* ── 09. Execution readiness ───────────────────────────────────────── */}
      <section className="py-16 md:py-20 bg-surface border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="09" label="Execution readiness" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              Built from the ground up. Ready for the next stage of growth.
            </h2>
          </div>
          <div className="max-w-3xl mx-auto divide-y divide-border">
            {READINESS.map(([milestone, status]) => (
              <div key={milestone} className="flex items-center justify-between py-3">
                <p className="text-charcoal/80">{milestone}</p>
                <span className="text-sm font-semibold text-primary whitespace-nowrap pl-4">{status}</span>
              </div>
            ))}
          </div>
          <p className="text-center text-charcoal/80 leading-relaxed max-w-2xl mx-auto mt-10">
            The foundations are already in place. The next stage is focused on market adoption, product
            distribution, customer acquisition and scaling.
          </p>
        </InnerContainer>
      </section>

      {/* ── 10. The partnership opportunity ──────────────────────────────── */}
      <section className="py-16 md:py-20 bg-background border-b border-border">
        <InnerContainer>
          <div className="max-w-3xl mx-auto mb-10">
            <SectionLabel n="10" label="The partnership opportunity" />
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-charcoal leading-tight">
              We're not simply looking for capital. We're looking for strategic alignment.
            </h2>
            <p className="text-charcoal/80 leading-relaxed mt-4">
              We're interested in conversations with individuals and organisations that can contribute to the next
              stage of the ecosystem.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {PARTNERSHIP_TYPES.map(([title, body]) => (
              <div key={title} className="bg-[#EBF2F8] border border-[#CFE0EE] rounded-2xl p-8 shadow-card">
                <h3 className="font-heading text-lg font-bold text-charcoal mb-2 leading-snug">{title}</h3>
                <p className="text-muted leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
          <p className="text-center text-charcoal/80 leading-relaxed max-w-2xl mx-auto mt-10">
            We welcome conversations around strategic investment, distribution, integrations, commercial
            partnerships and collaborative growth.
          </p>
        </InnerContainer>
      </section>

      {/* ── 11. The long-term vision ─────────────────────────────────────── */}
      <section className="py-16 md:py-24 bg-background">
        <InnerContainer>
          <div className="bg-charcoal rounded-3xl px-8 py-14 md:px-16 md:py-20 text-center">
            <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-4">11. The long-term vision</p>
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-6 leading-tight max-w-2xl mx-auto">
              Build the infrastructure behind how founders create, publish and become discovered online.
            </h2>
            <ul className="text-white/70 leading-relaxed max-w-xl mx-auto text-left mb-6 space-y-2">
              <li>— The Culo Village becomes the publishing and discovery layer.</li>
              <li>— Culo Creatives becomes the content creation and editing layer.</li>
              <li>— Pretty Cool Marketing becomes the managed execution layer.</li>
            </ul>
            <p className="text-white/70 leading-relaxed mb-8 max-w-2xl mx-auto">
              Individually, each addresses a distinct market need. Together, they form a connected content
              ecosystem. Create. Edit. Publish. Be discovered. Grow.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a href={CALENDLY} className={btnPrimary}>Book a founder conversation</a>
              <a href={CALENDLY} className="inline-flex items-center justify-center px-7 py-3.5 border border-white/30 text-white text-sm font-semibold rounded-xl hover:border-white transition-colors">Request investor information</a>
            </div>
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
