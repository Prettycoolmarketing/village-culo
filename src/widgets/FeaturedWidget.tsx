import { Link } from 'react-router-dom'
import { getStories } from '../services/stories'
import { getFounders, getFounder } from '../services/founders'
import { getBusiness } from '../services/businesses'
import { getEvents } from '../services/events'
import { CoverImage } from '../components/ui/CoverImage'
import { Badge } from '../components/ui/Badge'
import { Avatar } from '../components/ui/Avatar'
import { SectionHeading } from '../components/layout/PageContainer'
import { contentTypeLabel, formatDate } from '../utils/slugify'
import { normalizeUrl } from '../utils/url'
import { dailyRotatingPick } from '../utils/rotation'
import { hasRealAvatar, hasRealCoverImage } from '../utils/realMedia'
import { firstSentence } from '../components/cards/FounderCard'

interface FeaturedWidgetProps {
  heading?: string
  subheading?: string
  className?: string
}

export function FeaturedWidget({
  heading = "Today's Highlights",
  subheading = 'The best of the Village, updated as new stories are published.',
  className = '',
}: FeaturedWidgetProps) {
  // Falls back to the full public pool whenever nothing's been marked
  // Featured yet (see Village Overview > Spotlight) — otherwise this whole
  // section silently shows nothing while real content already exists and
  // is live elsewhere on the site. "Of the Day" is a real daily rotation
  // through that pool (dailyRotatingPick), not a fixed first item — this
  // used to always show the same story/founder/etc. forever regardless of
  // the label.
  // Never spotlights the generic Culo logo/avatar as "Story/Founder of the
  // Day" just because a real one got marked featured before uploading a
  // real photo — filtered before the pick, not after, so the rotation
  // still cycles properly through whoever actually qualifies.
  const featuredStory = dailyRotatingPick(getStories({ publicOnly: true, featured: true }).filter(hasRealCoverImage))
    ?? dailyRotatingPick(getStories({ publicOnly: true }).filter(hasRealCoverImage))
  const featuredFounder = dailyRotatingPick(getFounders({ publicOnly: true, featured: true }).filter(hasRealAvatar))
    ?? dailyRotatingPick(getFounders({ publicOnly: true }).filter(hasRealAvatar))
  const featuredEvent = dailyRotatingPick(getEvents({ featured: true }))
    ?? dailyRotatingPick(getEvents({}))

  const storyFounder = featuredStory ? getFounder(featuredStory.founderId) : undefined

  // A few of the Founder of the Day's own stories, right under their bio —
  // gives a reader a reason to actually click into their profile instead of
  // just reading the one-line bio and moving on.
  const featuredFounderStories = featuredFounder
    ? getStories({ publicOnly: true, founderId: featuredFounder.id })
        .sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt))
        .slice(0, 3)
    : []
  const storyBusiness = featuredStory ? getBusiness(featuredStory.businessId) : undefined

  return (
    <section aria-label={heading} className={className}>
      <SectionHeading title={heading} subtitle={subheading} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">

        {/* ── Story of the Day — spans 2 cols on large screens ─────────────── */}
        {featuredStory && (
          <article
            className="lg:col-span-2 group relative bg-surface rounded-2xl overflow-hidden shadow-card hover:shadow-lg transition-all duration-300"
            aria-label={`Story of the Day: ${featuredStory.title}`}
          >
            <Link
              to={`/stories/${featuredStory.slug}`}
              className={`block relative overflow-hidden ${
                // Same orientation priority as StoryDetailPage/StoryCard — a
                // vertical video forced into a wide landscape crop reads as a
                // weird, off-centre frame instead of the actual shot.
                (featuredStory.videoOrientation
                  ? featuredStory.videoOrientation === 'landscape'
                  : featuredStory.contentTypes.includes('youtube-video') && !featuredStory.contentTypes.includes('reel'))
                  ? 'aspect-[4/5] sm:aspect-video'
                  : 'aspect-[3/4] sm:aspect-[9/16]'
              }`}
              aria-label={`Read ${featuredStory.title}`}
            >
              <CoverImage
                src={featuredStory.coverImage}
                alt={`Cover for "${featuredStory.title}"`}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                loading="eager"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal/95 via-charcoal/60 to-transparent" aria-hidden="true" />

              <div className="absolute inset-0 flex flex-col justify-end p-7 sm:p-6">
                <div className="flex flex-wrap gap-1.5 mb-5 sm:mb-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary text-white">Story of the Day</span>
                  {featuredStory.contentTypes.map(t => (
                    <span key={t} className="px-2 py-0.5 rounded-full text-xs font-medium bg-white/20 text-white backdrop-blur-sm">
                      {contentTypeLabel(t)}
                    </span>
                  ))}
                </div>
                <h3 className="font-heading text-xl sm:text-2xl md:text-3xl font-semibold text-white leading-snug mb-5 sm:mb-3">
                  {featuredStory.title}
                </h3>
                <p className="font-body text-sm text-white/80 line-clamp-2 mb-4 hidden sm:block">
                  {featuredStory.summary}
                </p>
                {storyFounder && (
                  <div className="flex items-center gap-2.5">
                    <Avatar src={storyFounder.avatar} alt={storyFounder.name} size="sm" />
                    <div>
                      <p className="font-body text-sm font-semibold text-white">{storyFounder.name}</p>
                      <p className="font-body text-xs text-white/70">
                        {storyBusiness?.name} · {featuredStory.location.name}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </Link>
          </article>
        )}

        {/* ── Right column: Founder + Idea ─────────────────────────────────── */}
        <div className="flex flex-col gap-5">
          {/* Founder of the Day */}
          {featuredFounder && (
            <article
              className="group flex-1 bg-surface rounded-2xl p-5 shadow-card hover:shadow-md transition-all duration-200"
              aria-label={`Founder of the Day: ${featuredFounder.name}`}
            >
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">Founder of the Day</p>
              <div className="flex items-start gap-3 mb-3">
                <Link to={`/founders/${featuredFounder.slug}`} aria-label={`View ${featuredFounder.name}'s profile`}>
                  <Avatar src={featuredFounder.avatar} alt={featuredFounder.name} size="lg" className="ring-2 ring-border" />
                </Link>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading text-base font-semibold text-charcoal leading-tight">
                    <Link to={`/founders/${featuredFounder.slug}`} className="hover:text-primary transition-colors focus:outline-none focus-visible:underline">
                      {featuredFounder.name}
                    </Link>
                  </h3>
                  <p className="font-body text-xs text-primary font-medium">{featuredFounder.industry.name}</p>
                  <p className="font-body text-xs text-muted">{featuredFounder.location.name}</p>
                </div>
              </div>
              <p className="font-body text-sm text-muted leading-relaxed mb-3">
                {firstSentence(featuredFounder.bio)}
              </p>
              <Link
                to="/onboarding"
                className="inline-block text-xs font-semibold px-3 py-1.5 rounded-lg bg-primary text-white hover:bg-[#9C4624] transition-colors mb-3"
              >
                Publish in the Village
              </Link>
              <div className="flex flex-wrap gap-1.5">
                {featuredFounder.topics.slice(0, 2).map(t => (
                  <Badge key={t.id} label={t.name} variant="secondary" />
                ))}
              </div>

              {featuredFounderStories.length > 0 && (
                <ul className="flex flex-col gap-2 mt-4 pt-4 border-t border-border" role="list">
                  {featuredFounderStories.map(s => (
                    <li key={s.id}>
                      <Link
                        to={`/stories/${s.slug}`}
                        className="font-body text-sm text-charcoal hover:text-primary transition-colors leading-snug line-clamp-1"
                      >
                        {s.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          )}

          {/* Was "Idea of the Day" (an Idea's own title + a summary pulled
              from its related story) — on mobile this took a full card's
              worth of space for something that wasn't essential to see.
              Replaced with a plain CTA pill, same spot. */}
          <Link
            to="/onboarding"
            className="inline-flex items-center justify-center text-sm font-semibold px-5 py-3 rounded-xl bg-secondary/10 text-secondary hover:bg-secondary/15 transition-colors text-center"
          >
            Structure your posts free →
          </Link>
        </div>

        {/* ── Bottom row: Event ─────────────────────────────────────────────── */}
        {/* Was "Featured Business" (logo, tagline, offer link) — same
            mobile-space reasoning as the Idea pill above. Replaced with a
            plain CTA pill, same spot. */}
        <Link
          to="/join"
          className="inline-flex items-center justify-center text-sm font-semibold px-5 py-3 rounded-xl bg-primary/10 text-primary hover:bg-primary/15 transition-colors text-center"
        >
          Join the Village free →
        </Link>

        {featuredEvent && (
          <article
            className="group bg-surface rounded-2xl p-5 shadow-card hover:shadow-md transition-all duration-200"
            aria-label={`Upcoming event: ${featuredEvent.title}`}
          >
            <p className="font-body text-xs font-semibold text-[#B85C3A] uppercase tracking-widest mb-3">Upcoming Event</p>
            <h3 className="font-heading text-base font-semibold text-charcoal leading-snug mb-2">
              {featuredEvent.title}
            </h3>
            {featuredEvent.date && (
              <time dateTime={featuredEvent.date} className="font-body text-sm text-primary font-medium block mb-2">
                {formatDate(featuredEvent.date)}
              </time>
            )}
            {featuredEvent.location && (
              <p className="font-body text-xs text-muted mb-3 flex items-center gap-1">
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                </svg>
                {featuredEvent.location.name}
              </p>
            )}
            <p className="font-body text-sm text-muted line-clamp-2 mb-3">{featuredEvent.description}</p>
            <a
              href={normalizeUrl(featuredEvent.ctaUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-primary hover:text-[#9C4624] transition-colors"
            >
              {featuredEvent.ctaLabel} →
            </a>
          </article>
        )}
      </div>
    </section>
  )
}
