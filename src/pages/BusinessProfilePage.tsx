import type { ReactNode }             from 'react'
import { useParams, Link }           from 'react-router-dom'
import { usePageMeta }               from '../utils/usePageMeta'
import { normalizeUrl }              from '../utils/url'
import { getBusinessBySlug } from '../services/businesses'
import { getFounder }                      from '../services/founders'
import { getCurrentFounder }               from '../services/currentFounder'
import { useAuth }                         from '../contexts/AuthContext'
import { programService, recommendationService } from '../services/partnership'
import { villageContentIntelligenceService } from '../services/villageIntelligence'
import { getFeaturedIn, relationshipService, getConnectedTo } from '../services/relationships'
import { getStories } from '../services/stories'
import { VillageIntelligenceBlock } from '../components/ui/VillageIntelligenceBlock'
import { CreateWithCuloCTA } from '../components/ui/CreateWithCuloCTA'
import { FeaturedInSection } from '../components/ui/FeaturedInSection'
import { ConnectedToWidget } from '../components/ui/ConnectedToWidget'
import { getServices }                     from '../services/serviceOfferings'
import { StoryGrid }                  from '../widgets/StoryGrid'
import { LibraryGrid }               from '../widgets/LibraryGrid'
import { VillageStatsCard }           from '../widgets/VillageStatsCard'
import { FounderCard }                from '../components/cards/FounderCard'
import { StoryCard }                  from '../components/cards/StoryCard'
import { BizLogo }                    from '../components/ui/BizLogo'
import { Badge }                      from '../components/ui/Badge'
import { InnerContainer }             from '../components/layout/PageContainer'
import { TrackedRecommendationLink } from '../components/ui/TrackedRecommendationLink'
import { importedContentService } from '../services/importedContent'
import { ImportedContentCard } from '../components/cards/ImportedContentCard'
import { formatDate }                 from '../utils/slugify'
import type { Business }              from '../types'
import { formatLocationLabel }        from '../utils/location'

// ─── Not found ──────────────────────────────────────────────────────────────────

function BusinessNotFound({ slug }: { slug: string }) {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6" aria-hidden="true">
          <svg className="w-8 h-8 text-primary/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
        </div>
        <h1 className="font-heading text-2xl font-semibold text-charcoal mb-3">Business not found</h1>
        <p className="font-body text-muted mb-2">
          We couldn't find a business with the slug{' '}
          <code className="text-sm bg-border px-1.5 py-0.5 rounded">{slug}</code>.
        </p>
        <p className="font-body text-sm text-muted mb-8">It may not have been published yet, or the URL may have changed.</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/businesses" className="px-5 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
            Browse Businesses
          </Link>
          <Link to="/" className="px-5 py-2.5 border border-border text-charcoal text-sm font-medium rounded-xl hover:border-primary hover:text-primary transition-colors">
            Back to Village
          </Link>
        </div>
      </div>
    </main>
  )
}

// ─── Offer card ──────────────────────────────────────────────────────────────────

function OfferCard({ offer, businessName }: { offer: Business['offers'][number]; businessName: string }) {
  return (
    <article className="bg-surface rounded-2xl p-5 border border-border flex flex-col gap-3" aria-label={`Offer: ${offer.title}`}>
      <h3 className="font-heading text-base font-semibold text-charcoal leading-snug">{offer.title}</h3>
      <p className="font-body text-sm text-muted leading-relaxed flex-1">{offer.description}</p>
      <a
        href={normalizeUrl(offer.ctaUrl)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors self-start"
        aria-label={`${offer.ctaLabel} — ${businessName}`}
      >
        {offer.ctaLabel}
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
        </svg>
      </a>
    </article>
  )
}

// ─── Social link ─────────────────────────────────────────────────────────────────

function SocialLink({ href, label, icon }: { href: string; label: string; icon: ReactNode }) {
  return (
    <a
      href={normalizeUrl(href)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-sm text-muted hover:border-primary hover:text-charcoal transition-colors"
      aria-label={label}
    >
      {icon}
      <span className="font-body text-sm">{label}</span>
    </a>
  )
}

// ─── Business Profile Page ────────────────────────────────────────────────────────

export function BusinessProfilePage() {
  const { slug } = useParams<{ slug: string }>()
  const business = getBusinessBySlug(slug ?? '')
  const { user } = useAuth()
  const currentFounder = getCurrentFounder(user)
  const isOwner = !!business && currentFounder?.id === business.founderId

  // Pre-guard lookups — hooks must be called unconditionally before any early return
  const founder              = business ? getFounder(business.founderId) : undefined
  const isUnclaimedCuratedBiz = founder?.profileStatus === 'village-curated' && !founder?.userId
  // Every onboarded business gets /placeholders/village-cover.svg by default
  // (see OnboardingPage.tsx, DashboardCuratedFounderBuilderPage.tsx) — that's
  // a stock illustration, not a real photo, so it shouldn't be shown as if
  // it were one.
  const hasRealCover = !!business?.coverImage && business.coverImage !== '/placeholders/village-cover.svg'
  const businessIntelRecords = business
    ? villageContentIntelligenceService.getByFounder(business.founderId).filter(r => !r.businessId || r.businessId === business.id)
    : []
  const businessFeaturedIn   = business ? getFeaturedIn('business', business.id) : []
  const businessConnectedTo  = business ? getConnectedTo('business', business.id) : []
  // Real graph edges only — a story appears here because a `mentions` edge was
  // actually created for it (see services/relationshipSync.ts), never because
  // it merely shares a topic or founder.
  const mentionedInStories   = business
    ? relationshipService.getRelated('business', business.id)
        .filter(r => r.relationshipType === 'mentions' && r.fromType === 'story' && r.toId === business.id)
        .map(r => getStories().find(s => s.id === r.fromId))
        .filter((s): s is NonNullable<typeof s> => !!s && (s.status === 'published' || s.status === 'featured'))
    : []
  usePageMeta({
    title:       business && business.seoTitle && business.seoTitle !== business.name
                   ? `${business.seoTitle} — ${business.name}`
                   : business?.name,
    description: business?.seoDescription || business?.description?.slice(0, 160),
    keywords:    [
      ...(business?.topics.map(t => t.name) ?? []),
      ...[...new Set(businessIntelRecords.flatMap(r => r.seoKeywords))].slice(0, 8),
    ].slice(0, 15),
    ogType:  'website',
    ogImage: business?.logo ?? business?.coverImage,
    jsonLd:  business && (business.status === 'published' || business.status === 'featured') ? {
      '@context':   'https://schema.org',
      '@type':      'Organization',
      name:         business.name,
      description:  business.description ?? '',
      url:          business.website ? normalizeUrl(business.website) : `${window.location.origin}/businesses/${business.slug}`,
      ...(business.logo ? { logo: business.logo } : {}),
      ...(business.coverImage ? { image: business.coverImage } : {}),
      sameAs:       [business.website, business.instagram, business.linkedin, ...businessFeaturedIn.map(f => f.source.url)]
                      .filter(Boolean).map(u => normalizeUrl(u)),
      address: {
        '@type':          'PostalAddress',
        addressLocality:  business.location.name,
        addressRegion:    business.location.state,
        addressCountry:   'AU',
      },
      ...(founder ? {
        founder: {
          '@type': 'Person',
          name:    founder.name,
          url:     `${window.location.origin}/founders/${founder.slug}`,
        },
      } : {}),
      knowsAbout: [
        ...business.topics.map(t => t.name),
        ...[...new Set(businessIntelRecords.flatMap(r => r.primaryTopics))].slice(0, 5),
      ].slice(0, 10),
      ...(mentionedInStories.length > 0 ? {
        subjectOf: mentionedInStories.map(s => ({
          '@type': 'Article',
          headline: s.title,
          url: `${window.location.origin}/stories/${s.slug}`,
        })),
      } : {}),
      ...((business.faqs ?? []).some(f => f.answer.trim()) ? {
        mainEntity: (business.faqs ?? []).filter(f => f.answer.trim()).map(f => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: { '@type': 'Answer', text: f.answer },
        })),
      } : {}),
    } : undefined,
  })

  if (!business || (business.status !== 'published' && business.status !== 'featured')) return <BusinessNotFound slug={slug ?? ''} />
  const services       = getServices(undefined, business.id)
  // Real FAQs only — this used to also merge in a parallel fake FAQ system
  // keyed by business id, which meant a real business happening to share an
  // id with a demo seed entry (e.g. this session's own "pretty-cool-
  // marketing") showed fabricated answers alongside its real ones.
  const realFaqs = [...(business.faqs ?? []), ...services.flatMap(s => s.faqs ?? [])].filter(f => f.answer.trim().length > 0)

  const publicPrograms = programService.getAll({ businessId: business.id, status: 'active', isPublic: true })
  const receivedRecs   = recommendationService.getAll({ businessId: business.id, status: 'approved' })
    .filter(r => r.disclosureVisible)
  const publicImports  = importedContentService.getAll({ businessId: business.id, publicOnly: true })
  const businessStoryCount = getStories({ businessId: business.id, publicOnly: true }).length

  // ── Village Intelligence — aggregate across business content ──────────────
  const bestIntel = businessIntelRecords.length > 0
    ? businessIntelRecords.reduce((best, r) =>
        (r.primaryTopics.length + r.searchQuestions.length) > (best.primaryTopics.length + best.searchQuestions.length)
          ? r : best
      )
    : null
  const aggregatedBusinessIntel = businessIntelRecords.length > 0 ? {
    topics:    [...new Set(businessIntelRecords.flatMap(r => r.primaryTopics))].slice(0, 8),
    locations: [...new Set(businessIntelRecords.flatMap(r => [...r.cities, ...r.regions]))].slice(0, 6),
    questions: [...new Set(businessIntelRecords.flatMap(r => [...r.searchQuestions, ...r.geoQuestions]))].slice(0, 5),
    lessons:   [...new Set(businessIntelRecords.flatMap(r => r.lessons))].slice(0, 3),
    industries:[...new Set(businessIntelRecords.flatMap(r => r.industries))].slice(0, 4),
  } : null

  const websiteHostname = business.website
    ? (() => {
        try {
          return new URL(normalizeUrl(business.website)).hostname.replace('www.', '')
        } catch {
          return business.website!.replace(/^https?:\/\//, '').replace('www.', '')
        }
      })()
    : null

  const PROG_TYPE_LABELS: Record<string, string> = {
    affiliate: 'Affiliate', referral: 'Referral', creator: 'Creator',
    ambassador: 'Ambassador', influencer: 'Influencer', 'technology-partner': 'Technology Partner',
    'community-partner': 'Community Partner', 'media-partner': 'Media Partner',
    'podcast-partner': 'Podcast Partner', 'speaker-partner': 'Speaker Partner',
    'workshop-partner': 'Workshop Partner', 'event-partner': 'Event Partner',
    sponsor: 'Sponsor', 'education-partner': 'Education Partner',
    'agency-partner': 'Agency Partner', reseller: 'Reseller', marketplace: 'Marketplace',
    custom: 'Custom',
  }

  const APPLICATION_MODE_LABELS: Record<string, string> = {
    open:        'Open to applications',
    application: 'Application required',
    invitation:  'By invitation only',
    approval:    'Requires approval',
  }

  return (
    <main className="min-h-screen bg-background">

      {/* ── Breadcrumb ──────────────────────────────────────────────────────── */}
      <nav className="bg-surface border-b border-border pt-20 pb-4" aria-label="Breadcrumb">
        <InnerContainer className="flex items-center justify-between gap-4 flex-wrap">
          <ol className="flex items-center gap-2 text-sm font-body text-muted flex-wrap" role="list">
            <li><Link to="/" className="hover:text-primary transition-colors">Village</Link></li>
            <li aria-hidden="true" className="text-border">›</li>
            <li><Link to="/businesses" className="hover:text-primary transition-colors">Businesses</Link></li>
            <li aria-hidden="true" className="text-border">›</li>
            <li className="text-charcoal font-medium line-clamp-1" aria-current="page">{business.name}</li>
          </ol>
          {isOwner && (
            <Link
              to={`/dashboard/profile?tab=businesses&businessId=${business.id}`}
              className="shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-[#9C4624] transition-colors"
            >
              ✎ Edit this business
            </Link>
          )}
        </InnerContainer>
      </nav>

      {/* ── Business hero ───────────────────────────────────────────────────── */}
      <section aria-labelledby="business-title">
        {/* A business with no real cover of its own was only ever showing the
            generic /placeholders/village-cover.svg every onboarded business
            gets by default — a stock illustration dressed up as a real
            photo. Rather than pretend, an uncovered business gets a plain
            white hero with a dark-bordered Join The Culo Village box instead
            of a fake-looking image. */}
        {hasRealCover ? (
          <div className="relative h-56 sm:h-72 md:h-80 overflow-hidden bg-charcoal">
            <img src={business.coverImage} alt={`${business.name} cover image`}
              className="w-full h-full object-cover opacity-70" loading="eager" />
            <div className="absolute inset-0 bg-gradient-to-t from-charcoal/80 via-charcoal/20 to-transparent" aria-hidden="true" />
            {business.featured && (
              <span className="absolute top-4 right-4 px-3 py-1 rounded-full text-xs font-medium bg-primary text-white">Featured</span>
            )}
          </div>
        ) : (
          <div className="bg-background pt-8 pb-2">
            <InnerContainer>
              <div className="border-2 border-charcoal rounded-2xl px-6 py-7 sm:px-10 sm:py-8 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
                <div>
                  <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-1.5">The Culo Village</p>
                  <h2 className="font-heading text-lg sm:text-xl font-bold text-charcoal leading-snug">Join The Culo Village</h2>
                </div>
                <Link
                  to="/onboarding"
                  className="shrink-0 inline-flex items-center justify-center px-6 py-3 bg-charcoal text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] transition-colors"
                >
                  Join The Culo Village →
                </Link>
              </div>
            </InnerContainer>
          </div>
        )}

        <div className="bg-surface border-b border-border pb-10">
          <InnerContainer>
          {/* Same lg:flex row as FounderProfilePage's hero, so the Village
              stats card sits to the right, in line with the name/
              description, instead of appearing way down the page. */}
          <div className="lg:flex lg:gap-10 lg:items-start">
          <div className="flex-1 min-w-0">
            <div className="flex items-end gap-5 -mt-10 relative z-10 mb-6">
              {(business.logo || !isUnclaimedCuratedBiz) && (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden ring-4 ring-surface shadow-lg bg-background flex-shrink-0 flex items-center justify-center p-2.5">
                  <BizLogo logo={business.logo} name={business.name} className="text-2xl" />
                </div>
              )}
              <div className="pb-1">
                <span className="font-body text-xs font-semibold text-primary uppercase tracking-widest">
                  {business.industry.name}
                </span>
              </div>
            </div>

            <h1 id="business-title" className="font-heading text-3xl sm:text-4xl md:text-5xl font-bold text-charcoal leading-tight mb-2">
              {business.name}
            </h1>
            <p className="font-heading text-lg text-muted italic mb-4">{business.tagline}</p>
            <p className="font-body text-base text-muted leading-relaxed mb-6 max-w-2xl whitespace-pre-wrap">{business.description}</p>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-body text-muted mb-5">
              <span className="flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 text-primary/50 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                </svg>
                {formatLocationLabel(business.location)}
              </span>
              {founder && (
                <span className="flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5 text-primary/50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <span>Founded by{' '}
                    <Link to={`/founders/${founder.slug}`} className="font-medium text-charcoal hover:text-primary transition-colors">
                      {founder.name}
                    </Link>
                  </span>
                </span>
              )}
              <time dateTime={business.createdAt} className="text-muted">Joined {formatDate(business.createdAt)}</time>
            </div>

            <div className="flex flex-wrap gap-2 mb-6" role="list" aria-label="Topics">
              {business.topics.map(t => (
                <Badge key={t.id} label={t.name} variant="mercato" role="listitem" />
              ))}
            </div>

            <div className="mb-5">
              <CreateWithCuloCTA variant="inline" label="Turn your business experience into content" />
            </div>

            <div className="flex flex-wrap gap-2">
              {business.website && (
                <SocialLink href={business.website} label={websiteHostname ?? 'Website'} icon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                } />
              )}
              {business.instagram && (
                <SocialLink href={business.instagram} label="Instagram" icon={
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                } />
              )}
              {business.linkedin && (
                <SocialLink href={business.linkedin} label="LinkedIn" icon={
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                  </svg>
                } />
              )}
            </div>

            <FeaturedInSection items={businessFeaturedIn} headingId="business-featured-in-heading" className="mt-6" />
            <ConnectedToWidget items={businessConnectedTo} headingId="business-connected-to-heading" className="mt-6" />

            {mentionedInStories.length > 0 && (
              <section aria-labelledby="mentioned-in-stories-heading" className="mt-6">
                <h2 id="mentioned-in-stories-heading" className="font-heading text-lg font-semibold text-charcoal mb-3">Mentioned In Stories</h2>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="list">
                  {mentionedInStories.map(s => (
                    <li key={s.id}>
                      <StoryCard story={s} variant="compact" showSummary={false} showFounder={false} showTopics={false} showCTA={false} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <VillageStatsCard className="hidden lg:flex flex-shrink-0 mt-2" />
          </div>
          </InnerContainer>
        </div>
      </section>

      {/* ── Evidence strip ──────────────────────────────────────────────────── */}
      <section className="bg-charcoal py-5" aria-label="Business credibility metrics">
        <InnerContainer>
          <div className="flex flex-wrap gap-6 sm:gap-10">
            {services.length > 0 && (
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold text-white">{services.length}</span>
                <span className="font-body text-xs text-white/50 uppercase tracking-wide">Services</span>
              </div>
            )}
            {realFaqs.length > 0 && (
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold text-white">{realFaqs.length}</span>
                <span className="font-body text-xs text-white/50 uppercase tracking-wide">FAQs answered</span>
              </div>
            )}
            {business.topics.length > 0 && (
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold text-white">{business.topics.length}</span>
                <span className="font-body text-xs text-white/50 uppercase tracking-wide">Topics</span>
              </div>
            )}
            {publicPrograms.length > 0 && (
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold text-white">{publicPrograms.length}</span>
                <span className="font-body text-xs text-white/50 uppercase tracking-wide">{publicPrograms.length === 1 ? 'Program' : 'Programs'}</span>
              </div>
            )}
            {receivedRecs.length > 0 && (
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold text-white">{receivedRecs.length}</span>
                <span className="font-body text-xs text-white/50 uppercase tracking-wide">{receivedRecs.length === 1 ? 'Recommendation' : 'Recommendations'}</span>
              </div>
            )}
          </div>
        </InnerContainer>
      </section>

      {/* ── Main body ───────────────────────────────────────────────────────── */}
      <div className="py-12 md:py-16">
        <InnerContainer>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-14">

            {/* ── Left: content ─────────────────────────────────────────────── */}
            <div className="lg:col-span-2 flex flex-col gap-14">

              {/* Services */}
              {services.length > 0 && (
                <section aria-labelledby="business-services-heading">
                  <h2 id="business-services-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    Services
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    What {business.name} offers to clients and businesses.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {services.map(service => (
                      <article key={service.id} className="bg-surface rounded-2xl border border-border p-5 flex flex-col gap-3">
                        <h3 className="font-heading text-base font-semibold text-charcoal leading-snug">{service.name}</h3>
                        <p className="font-body text-sm text-muted leading-relaxed flex-1">{service.description}</p>
                        {service.deliverable && (
                          <div className="bg-background rounded-xl p-3 border border-border">
                            <p className="font-body text-xs font-semibold text-muted uppercase tracking-wide mb-1">What you get</p>
                            <p className="font-body text-xs text-charcoal/80 leading-relaxed">{service.deliverable}</p>
                          </div>
                        )}
                        <div className="flex items-center justify-between mt-auto">
                          {service.price && (
                            <span className="font-heading text-base font-semibold text-primary">{service.price}</span>
                          )}
                          <a
                            href={normalizeUrl(service.ctaUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                            aria-label={`${service.ctaLabel} — ${service.name}`}
                          >
                            {service.ctaLabel}
                          </a>
                        </div>
                        {service.faqs && service.faqs.length > 0 && (
                          <div className="border-t border-border pt-3 flex flex-col gap-2">
                            {service.faqs.map(faq => (
                              <details key={faq.id} className="group">
                                <summary className="text-sm font-medium text-charcoal cursor-pointer list-none flex items-center justify-between gap-2">
                                  {faq.question}
                                  <svg className="w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                  </svg>
                                </summary>
                                <p className="font-body text-sm text-muted leading-relaxed mt-1.5">{faq.answer}</p>
                              </details>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Offers (legacy) */}
              {business.offers.length > 0 && (
                <section aria-labelledby="business-offers-heading">
                  <h2 id="business-offers-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    What {business.name} offers
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">Services and products available directly from this business.</p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="list" aria-label={`Offers from ${business.name}`}>
                    {business.offers.map(offer => (
                      <li key={offer.id}><OfferCard offer={offer} businessName={business.name} /></li>
                    ))}
                  </ul>
                </section>
              )}

              {/* FAQ */}
              {realFaqs.length > 0 && (
                <section aria-labelledby="business-faq-heading">
                  <h2 id="business-faq-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    Frequently Asked Questions
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    Common questions about {business.name} and how they work.
                  </p>
                  <div className="flex flex-col gap-4">
                    {realFaqs.map(faq => (
                      <details key={faq.id} className="group bg-surface rounded-2xl border border-border">
                        <summary className="flex items-center justify-between gap-4 px-6 py-5 cursor-pointer list-none">
                          <h3 className="font-heading text-base font-semibold text-charcoal leading-snug">{faq.question}</h3>
                          <svg className="w-5 h-5 text-muted flex-shrink-0 transition-transform group-open:rotate-180"
                            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                          </svg>
                        </summary>
                        <div className="px-6 pb-5">
                          <p className="font-body text-sm text-charcoal/80 leading-relaxed">{faq.answer}</p>
                          {faq.topicIds.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {faq.topicIds.map(tid => (
                                <span key={tid} className="font-body text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                  {tid.replace(/-/g, ' ')}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </section>
              )}

              {/* Partner programs */}
              {publicPrograms.length > 0 && (
                <section aria-labelledby="business-programs-heading">
                  <h2 id="business-programs-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    Partner Programs
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    Ways to formally partner with {business.name} through CULO Village.
                  </p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="list">
                    {publicPrograms.map(prog => (
                      <li key={prog.id}>
                        <article className="bg-surface rounded-2xl border border-border p-5 flex flex-col gap-3 h-full">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-heading text-base font-semibold text-charcoal leading-snug">{prog.name}</h3>
                            <span className="flex-shrink-0 font-body text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                              {PROG_TYPE_LABELS[prog.programType] ?? prog.programType}
                            </span>
                          </div>
                          {(prog.shortDescription || prog.description) && (
                            <p className="font-body text-sm text-muted leading-relaxed flex-1 line-clamp-3">
                              {prog.shortDescription ?? prog.description}
                            </p>
                          )}
                          <div className="flex items-center justify-between gap-2 mt-auto">
                            <span className="font-body text-xs text-muted">
                              {APPLICATION_MODE_LABELS[prog.applicationMode] ?? prog.applicationMode}
                            </span>
                            {prog.applicationUrl && (
                              <a
                                href={prog.applicationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] transition-colors"
                              >
                                Apply ↗
                              </a>
                            )}
                          </div>
                        </article>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Recommendations received */}
              {receivedRecs.length > 0 && (
                <section aria-labelledby="business-recs-received-heading">
                  <h2 id="business-recs-received-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    Recommended by Village Founders
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    CULO Village founders have mentioned {business.name} in their published stories. Each includes a disclosure statement.
                  </p>
                  <ul className="flex flex-col gap-3" role="list">
                    {receivedRecs.map(rec => (
                      <li key={rec.id} className="bg-surface rounded-xl border border-border px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            {rec.storyId && (
                              <p className="font-body text-xs text-muted mb-0.5">Mentioned in a published story</p>
                            )}
                            {rec.disclosureText && (
                              <p className="font-body text-sm text-charcoal/80 leading-relaxed italic">
                                "{rec.disclosureText}"
                              </p>
                            )}
                            {rec.businessId && (
                              <TrackedRecommendationLink
                                founderId={rec.founderId}
                                businessId={rec.businessId}
                                recommendationId={rec.id}
                                storyId={rec.storyId}
                                businessWebsite={business.website}
                                sourcePage="business"
                                className="font-body text-xs font-semibold text-primary hover:text-[#9C4624] transition-colors mt-2 block"
                              />
                            )}
                          </div>
                          {rec.disclosureType !== 'none' && (
                            <span className="flex-shrink-0 font-body text-xs font-medium px-2 py-0.5 rounded-full bg-secondary/10 text-secondary">
                              {rec.disclosureType.replace(/-/g, ' ')}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Imported content */}
              {publicImports.length > 0 && (
                <section aria-labelledby="business-imports-heading">
                  <h2 id="business-imports-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    From Around the Web
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    Videos, articles and content connected to {business.name}.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {publicImports.map(item => (
                      <ImportedContentCard key={item.id} content={item} />
                    ))}
                  </div>
                </section>
              )}

              {/* Village Intelligence — full block */}
              {bestIntel && (
                <section aria-labelledby="business-intel-full-heading">
                  <h2 id="business-intel-full-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    What this business covers
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">
                    Topics, questions and themes from {business.name}'s published content.
                  </p>
                  <VillageIntelligenceBlock intel={bestIntel} variant="full" />
                </section>
              )}

              {/* Stories — hidden entirely when empty rather than showing a
                  placeholder card, same reasoning as Library below: a
                  "No stories published yet" box reads as "unfinished
                  profile" to a visitor, not as a genuine content section
                  that just hasn't filled up yet. */}
              {businessStoryCount > 0 && (
                <section aria-labelledby="business-stories-heading">
                  <h2 id="business-stories-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    Stories from {business.name}
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">Published founder stories connected to this business.</p>
                  <StoryGrid
                    filter={{ businessId: business.id, publicOnly: true }}
                    hideKey="business-profile"
                    columns={2}
                    cardVariant="compact"
                    showSummary
                    showFounder
                    showTopics={false}
                    showCTA={false}
                    hideEmpty
                  />
                </section>
              )}

              {/* Founder */}
              {founder && (
                <section aria-labelledby="business-founder-heading">
                  <h2 id="business-founder-heading" className="font-heading text-2xl font-semibold text-charcoal mb-2">
                    The Founder
                  </h2>
                  <p className="font-body text-sm text-muted mb-6">The person behind {business.name}.</p>
                  <div className="max-w-sm">
                    <FounderCard founder={founder} business={business} variant="default" />
                  </div>
                </section>
              )}

              {/* Join Culo pitch — every business page's only "join" CTA
                  used to live inside the Stories section's own empty
                  state ("Become a Publisher", only shown when this
                  business had zero stories) — hiding that section when
                  empty (above) removed the one CTA a business page had.
                  This is a standalone, always-shown box instead, not tied
                  to any one section being empty. */}
              <div className="bg-charcoal rounded-2xl px-6 py-10 sm:px-10 sm:py-14 text-center">
                <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-4">
                  The Culo Village
                </p>
                <h2 className="font-heading text-2xl sm:text-3xl font-bold text-white mb-5 leading-tight max-w-xl mx-auto">
                  Republish your own content as web articles
                </h2>
                <p className="font-body text-base text-white/70 leading-relaxed mb-8 max-w-xl mx-auto">
                  Join The Culo Village to structure your posts into individual, AI-discoverable articles — your first 10 are free.
                </p>
                <div className="flex justify-center">
                  <Link
                    to="/onboarding"
                    className="inline-flex items-center justify-center px-7 py-3.5 bg-primary text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                  >
                    Join The Culo Village →
                  </Link>
                </div>
              </div>

              {/* Library — hidden entirely when empty rather than showing a
                  placeholder card, since an unpublished Library reads as
                  more "unfinished profile" than "nothing to see yet". */}
              <LibraryGrid
                heading="Library"
                subheading={`Resources, templates and products published by ${business.name}.`}
                filter={{ businessId: business.id }}
                columns={2}
                hideEmpty
              />

            </div>

            {/* ── Right: sidebar ─────────────────────────────────────────────── */}
            <aside className="lg:col-span-1" aria-label="Business details">
              <div className="sticky top-24 flex flex-col gap-6">

                {/* Primary offer CTA */}
                {business.offers[0] && (
                  <div className="bg-primary/10 rounded-2xl p-5 border border-primary/30">
                    <p className="font-body text-xs font-semibold text-primary uppercase tracking-wide mb-2">Top Offer</p>
                    <p className="font-heading text-base font-semibold text-charcoal mb-1 leading-snug">
                      {business.offers[0].title}
                    </p>
                    <p className="font-body text-sm text-muted leading-relaxed mb-4">{business.offers[0].description}</p>
                    <a
                      href={normalizeUrl(business.offers[0].ctaUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center px-4 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                      aria-label={`${business.offers[0].ctaLabel} — ${business.name}`}
                    >
                      {business.offers[0].ctaLabel}
                    </a>
                  </div>
                )}

                {/* Village Intelligence panel */}
                {aggregatedBusinessIntel && (aggregatedBusinessIntel.topics.length > 0 || aggregatedBusinessIntel.questions.length > 0) && (
                  <section className="bg-surface rounded-2xl p-5 border border-border" aria-labelledby="business-intel-heading">
                    <h2 id="business-intel-heading" className="font-heading text-base font-semibold text-charcoal mb-4">
                      Village Intelligence
                    </h2>

                    {aggregatedBusinessIntel.topics.length > 0 && (
                      <div className="mb-4">
                        <p className="font-body text-[10px] font-medium text-muted uppercase tracking-wide mb-2">Topics</p>
                        <div className="flex flex-wrap gap-1.5">
                          {aggregatedBusinessIntel.topics.map(t => (
                            <span key={t} className="font-body text-xs px-2.5 py-0.5 rounded-full bg-secondary/10 text-secondary">{t}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {aggregatedBusinessIntel.locations.length > 0 && (
                      <div className="mb-4">
                        <p className="font-body text-[10px] font-medium text-muted uppercase tracking-wide mb-2">Locations</p>
                        <div className="flex flex-wrap gap-1.5">
                          {aggregatedBusinessIntel.locations.map(l => (
                            <span key={l} className="font-body text-xs px-2.5 py-0.5 rounded-full bg-border text-charcoal/70">{l}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {aggregatedBusinessIntel.lessons.length > 0 && (
                      <div className="mb-4">
                        <p className="font-body text-[10px] font-medium text-muted uppercase tracking-wide mb-2">What this business covers</p>
                        <ul className="space-y-1.5">
                          {aggregatedBusinessIntel.lessons.map((l, i) => (
                            <li key={i} className="font-body text-xs text-muted leading-relaxed pl-2 border-l border-border">{l}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {aggregatedBusinessIntel.questions.length > 0 && (
                      <div>
                        <p className="font-body text-[10px] font-medium text-muted uppercase tracking-wide mb-2">Questions answered</p>
                        <ul className="space-y-1.5">
                          {aggregatedBusinessIntel.questions.map((q, i) => (
                            <li key={i} className="font-body text-xs text-muted leading-relaxed italic">{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}

                {/* Context panel */}
                <section className="bg-surface rounded-2xl p-5 border border-border" aria-labelledby="business-context-heading">
                  <h2 id="business-context-heading" className="font-heading text-base font-semibold text-charcoal mb-4">
                    Business Details
                  </h2>
                  <dl className="space-y-4 font-body text-sm">
                    {founder && (
                      <div>
                        <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Founder</dt>
                        <dd>
                          <Link to={`/founders/${founder.slug}`} className="text-charcoal font-medium hover:text-primary transition-colors">
                            {founder.name}
                          </Link>
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Location</dt>
                      <dd className="text-charcoal">{formatLocationLabel(business.location)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Industry</dt>
                      <dd className="text-charcoal">{business.industry.name}</dd>
                    </div>
                    {business.topics.length > 0 && (
                      <div>
                        <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Topics</dt>
                        <dd className="flex flex-wrap gap-1.5">
                          {business.topics.map(t => (
                            <Badge key={t.id} label={t.name} variant="mercato" />
                          ))}
                        </dd>
                      </div>
                    )}
                    {business.offers.length > 0 && (
                      <div>
                        <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">
                          {business.offers.length === 1 ? 'Offer' : 'Offers'}
                        </dt>
                        <dd className="space-y-1">
                          {business.offers.map(o => (
                            <div key={o.id}>
                              <a href={normalizeUrl(o.ctaUrl)} target="_blank" rel="noopener noreferrer"
                                className="text-charcoal hover:text-primary transition-colors text-sm">
                                {o.title}
                              </a>
                            </div>
                          ))}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-1">In the Village since</dt>
                      <dd>
                        <time dateTime={business.createdAt} className="text-charcoal">{formatDate(business.createdAt)}</time>
                      </dd>
                    </div>
                    {(business.website || business.instagram || business.linkedin) && (
                      <div>
                        <dt className="text-muted text-xs font-medium uppercase tracking-wide mb-2">Links</dt>
                        <dd className="flex flex-col gap-1.5">
                          {business.website && (
                            <a href={normalizeUrl(business.website)} target="_blank" rel="noopener noreferrer"
                              className="text-primary hover:text-[#9C4624] transition-colors text-sm font-medium">
                              {websiteHostname} ↗
                            </a>
                          )}
                          {business.instagram && (
                            <a href={normalizeUrl(business.instagram)} target="_blank" rel="noopener noreferrer"
                              className="text-primary hover:text-[#9C4624] transition-colors text-sm">
                              Instagram ↗
                            </a>
                          )}
                          {business.linkedin && (
                            <a href={normalizeUrl(business.linkedin)} target="_blank" rel="noopener noreferrer"
                              className="text-primary hover:text-[#9C4624] transition-colors text-sm">
                              LinkedIn ↗
                            </a>
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>

              </div>
            </aside>

          </div>
        </InnerContainer>
      </div>

    </main>
  )
}
