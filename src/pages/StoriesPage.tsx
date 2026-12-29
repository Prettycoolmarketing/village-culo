import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { usePageMeta } from '../utils/usePageMeta'
import { StoryGrid }         from '../widgets/StoryGrid'
import { FilterBar }         from '../components/ui/FilterBar'
import { InnerContainer }    from '../components/layout/PageContainer'
import { VillageStatsCard }  from '../widgets/VillageStatsCard'
import { JoinCuloPitchBox }  from '../components/ui/ClaimProfileBanner'
import { locations }         from '../data/locations'
import { industries }        from '../data/industries'
import { topics }            from '../data/topics'
import { getStories }        from '../services/stories'
import type { StoryFilter, ContentType } from '../types'

// ─── Filter option arrays ──────────────────────────────────────────────────────

const contentTypeOptions = [
  { value: 'all',       label: 'All Formats' },
  { value: 'reel',      label: 'Reels'       },
  { value: 'blog',      label: 'Blogs'       },
  { value: 'carousel',  label: 'Carousels'   },
]

const locationOptions = [
  { value: 'all', label: 'All Locations' },
  ...locations
    .filter(l => getStories({ locationId: l.id, publicOnly: true }).length > 0)
    .map(l => ({ value: l.id, label: l.name })),
]

const industryOptions = [
  { value: 'all', label: 'All Industries' },
  ...industries
    .filter(i => getStories({ industryId: i.id, publicOnly: true }).length > 0)
    .map(i => ({ value: i.id, label: i.name })),
]

const topicOptions = [
  { value: 'all', label: 'All Topics' },
  ...topics
    .filter(t => getStories({ topicId: t.id, publicOnly: true }).length > 0)
    .map(t => ({ value: t.id, label: t.name })),
]

// ─── Stories Page ──────────────────────────────────────────────────────────────

export function StoriesPage() {
  // Previously just usePageTitle — no meta description of its own, so
  // search/AI results fell back to the generic homepage description and
  // Stories couldn't be told apart from thinner pages like Library. This
  // is the main content hub, so it gets the strongest, most specific one.
  usePageMeta({
    title: 'Stories',
    description: 'Real founder stories from across Australia — behind-the-scenes lessons, wins and setbacks, told by the people who built the business, not written about them.',
  })
  const [searchParams, setSearchParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(() => searchParams.toString().length > 0)

  const activeFormat   = searchParams.get('format')   ?? 'all'
  const activeLocation = searchParams.get('location') ?? 'all'
  const activeIndustry = searchParams.get('industry') ?? 'all'
  const activeTopic    = searchParams.get('topic')    ?? 'all'

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value === 'all') next.delete(key); else next.set(key, value)
    setSearchParams(next, { replace: true })
  }

  const filter: StoryFilter = {
    publicOnly: true,
    ...(activeFormat   !== 'all' && { contentType: activeFormat as ContentType }),
    ...(activeLocation !== 'all' && { locationId:  activeLocation }),
    ...(activeIndustry !== 'all' && { industryId:  activeIndustry }),
    ...(activeTopic    !== 'all' && { topicId:     activeTopic    }),
  }

  const matchCount     = getStories(filter).length
  const hasActiveFilter = activeFormat !== 'all' || activeLocation !== 'all' || activeIndustry !== 'all' || activeTopic !== 'all'

  function clearFilters() {
    setSearchParams({}, { replace: true })
  }

  return (
    <main className="min-h-screen bg-background">

      {/* ── Page hero ───────────────────────────────────────────────────────── */}
      <section
        className="bg-surface border-b border-border pt-24 pb-12"
        aria-labelledby="stories-heading"
      >
        <InnerContainer>
          <div className="lg:flex lg:gap-10 lg:justify-between lg:items-center">
          <div className="max-w-2xl">
            <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
              CULO Village
            </p>
            <h1
              id="stories-heading"
              className="font-heading text-4xl sm:text-5xl font-bold text-charcoal mb-4 leading-tight"
            >
              Stories
            </h1>
            <p className="font-body text-lg text-muted leading-relaxed mb-6">
              Real founder experiences transformed into blogs, reels and carousels. Every story in
              the Village is a permanent digital asset — connected to a founder, a business, a
              location and a set of ideas that continue creating value long after they're published.
            </p>
            <JoinCuloPitchBox />
          </div>
          <VillageStatsCard className="hidden lg:flex flex-shrink-0" />
          </div>
        </InnerContainer>
      </section>

      {/* ── Sticky filters ──────────────────────────────────────────────────── */}
      <section
        className="bg-surface border-b border-border py-4 sticky top-16 z-30 shadow-sm"
        aria-label="Filter stories"
      >
        <InnerContainer>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setFiltersOpen(o => !o)}
                aria-expanded={filtersOpen}
                aria-controls="stories-filter-panel"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  filtersOpen || hasActiveFilter
                    ? 'border-primary text-primary bg-primary/5'
                    : 'border-border text-muted hover:border-primary hover:text-primary'
                }`}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h18M7 8h10M11 12h2" />
                </svg>
                Filters
                {hasActiveFilter && <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" aria-label="active filters" />}
              </button>
              {hasActiveFilter && (
                <button onClick={clearFilters} className="text-sm font-medium text-muted hover:text-primary transition-colors">
                  Clear ×
                </button>
              )}
            </div>

            {filtersOpen && (
              <div id="stories-filter-panel" className="flex flex-col gap-3">
                <FilterBar options={contentTypeOptions} active={activeFormat} onChange={v => setParam('format', v)} label="Filter by content format" />
                <FilterBar options={topicOptions} active={activeTopic} onChange={v => setParam('topic', v)} label="Filter by topic" />
                <div className="flex flex-wrap gap-3">
                  <FilterBar options={locationOptions} active={activeLocation} onChange={v => setParam('location', v)} label="Filter by location" />
                  <FilterBar options={industryOptions} active={activeIndustry} onChange={v => setParam('industry', v)} label="Filter by industry" />
                </div>
              </div>
            )}

            <p className="font-body text-sm text-muted" aria-live="polite" aria-atomic="true">
              {hasActiveFilter
                ? `${matchCount} ${matchCount === 1 ? 'story' : 'stories'} match your filters`
                : `${matchCount} ${matchCount === 1 ? 'story' : 'stories'} in the Village`}
            </p>
          </div>
        </InnerContainer>
      </section>

      {/* ── Story grid ──────────────────────────────────────────────────────── */}
      <section
        className="py-12 md:py-16"
        aria-label={hasActiveFilter ? 'Filtered stories' : 'All stories'}
      >
        <InnerContainer>
          <StoryGrid
            filter={filter}
            hideKey="directory"
            columns={3}
            cardVariant="vertical"
            showSummary
            showFounder
            showTopics
            showCTA
            limit={30}
            incremental
            emptyTitle={hasActiveFilter ? 'No stories match these filters' : 'The first story is brewing.'}
            emptyMessage={hasActiveFilter
              ? 'Try clearing one or more filters to see more stories.'
              : 'Stories will appear here as Village founders begin publishing their real experiences. Every story is a permanent digital asset — it lives here forever.'
            }
          />
        </InnerContainer>
      </section>

    </main>
  )
}
