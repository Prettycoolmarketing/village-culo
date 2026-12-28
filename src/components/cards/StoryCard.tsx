import { Link } from 'react-router-dom'
import type { Story, Founder, Business } from '../../types'
import { Badge } from '../ui/Badge'
import { Avatar } from '../ui/Avatar'
import { CoverImage } from '../ui/CoverImage'
import { contentTypeLabel } from '../../utils/slugify'
import { formatLocationLabel } from '../../utils/location'

interface StoryCardProps {
  story: Story
  founder?: Founder
  business?: Business
  variant?: 'vertical' | 'compact' | 'horizontal'
  className?: string
  // Show/hide sections for different widget contexts
  showSummary?: boolean
  showFounder?: boolean
  showTopics?: boolean
  showCTA?: boolean
}

export function StoryCard({
  story,
  founder,
  business,
  variant = 'vertical',
  className = '',
  showSummary = true,
  showFounder = true,
  showTopics = true,
  showCTA = true,
}: StoryCardProps) {
  const storyUrl = `/stories/${story.slug}`
  const founderUrl = founder ? `/founders/${founder.slug}` : undefined
  const businessUrl = business ? `/businesses/${business.slug}` : undefined

  // A YouTube thumbnail is natively landscape (16:9) — forcing it into the
  // 9:16 "reel" frame everywhere meant it got cropped/stretched hard and
  // read as blurry. An actual Reel/vertical upload keeps the tall frame.
  // Both shapes are fine; the point is each matches its real source instead
  // of one crop being forced on everything. videoOrientation (set explicitly
  // in Advanced Edit — a YouTube Short is still vertical despite being
  // "youtube-video") wins when set; same fallback heuristic as
  // StoryDetailPage's hero otherwise.
  const isLandscapeCover = story.videoOrientation
    ? story.videoOrientation === 'landscape'
    : story.contentTypes.includes('youtube-video') && !story.contentTypes.includes('reel')

  if (variant === 'vertical') {
    // No real thumbnail — same guard as the compact variant below, so a
    // story with only the generic Culo brand cover doesn't show a
    // misleading "badge" image on the mobile row layout.
    const hasRealCover = !!story.coverImage && !story.coverImage.includes('/placeholders/') && story.coverImage !== '/assets/culo-brand-cover.png'
    return (
      <article
        className={`group relative bg-surface rounded-2xl overflow-hidden shadow-card hover:shadow-md transition-all duration-300 flex flex-row sm:flex-col gap-3 sm:gap-0 p-3 sm:p-0 ${className}`}
        aria-label={`Story: ${story.title}`}
      >
        {/* On mobile: a small square thumbnail in a row, same shape as the
            'compact' variant used elsewhere (sidebars, related content) —
            the full badge-pill grid card read as too heavy/cramped at
            phone width. From sm up, back to the original full-width 16:9
            cover with the location badge overlaid, same consistent shape
            across a grid row (see note below on why 'vertical' always
            forces 16:9 regardless of the story's real source orientation). */}
        <Link
          to={storyUrl}
          className="block relative flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden sm:w-full sm:h-auto sm:flex-shrink sm:rounded-none sm:rounded-t-2xl"
          aria-label={`Read ${story.title}`}
          tabIndex={0}
        >
            <div className="sm:hidden w-full h-full">
              {hasRealCover ? (
                <CoverImage
                  src={story.coverImage}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full bg-background" aria-hidden="true" />
              )}
            </div>
            <div className="hidden sm:block relative" style={{ aspectRatio: '16/9' }}>
              <CoverImage
                fallbackSrc="/placeholders/village-story.svg"
                src={story.coverImage}
                alt={`Cover image for "${story.title}" by ${founder?.name ?? 'Unknown founder'}`}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                loading="lazy"
              />
              {/* Gradient overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal/60 via-transparent to-transparent" aria-hidden="true" />
              {/* Location badge — bottom-left, over the gradient. */}
              <div className="absolute bottom-3 left-3 flex flex-col items-start gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs text-white/90 font-medium">
                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                    <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                  </svg>
                  <span>{formatLocationLabel(story.location)}</span>
                </span>
              </div>
            </div>
        </Link>

        {/* Card content */}
        <div className="flex flex-col flex-1 min-w-0 justify-center sm:justify-start sm:p-4 gap-1 sm:gap-3">
          {/* Content type — mobile-only compact-row label, same spot the
              image's topic badges occupy on sm+ (shown further below). */}
          {story.contentTypes.length > 0 && (
            <span className="sm:hidden text-xs text-muted font-medium">
              {story.contentTypes.map(contentTypeLabel).join(' · ')}
            </span>
          )}

          {/* Title */}
          <h3 className="font-heading text-sm sm:text-lg font-semibold text-charcoal leading-snug line-clamp-2 sm:line-clamp-none">
            <Link
              to={storyUrl}
              className="hover:text-primary transition-colors focus:outline-none focus-visible:underline"
            >
              {story.title}
            </Link>
          </h3>

          {/* Summary — sm+ only, same reasoning as the mobile row dropping
              it above (no room at phone width, same as the compact variant). */}
          {showSummary && story.summary && (
            <p className="hidden sm:block font-body text-sm text-muted leading-relaxed line-clamp-2">
              {story.summary}
            </p>
          )}

          {/* Topic tags — sm+ only; mobile shows the plain content-type
              label above instead of a wrapping row of pill badges. */}
          {showTopics && story.topics.length > 0 && (
            <div className="hidden sm:flex flex-wrap gap-1.5" role="list" aria-label="Topics">
              {story.topics.slice(0, 3).map(topic => (
                <Badge key={topic.id} label={topic.name} variant="secondary" role="listitem" />
              ))}
            </div>
          )}

          {/* Founder / Business meta — plain text line on mobile (matching
              the compact variant), full avatar row from sm up. */}
          {showFounder && founder && (
            <>
              <p className="sm:hidden font-body text-xs text-muted truncate">
                {founder.name}{business ? ` · ${business.name}` : ` · ${story.location.name}`}
              </p>
              <div className="hidden sm:flex items-center gap-2.5 pt-1 border-t border-border">
                <Avatar src={founder.avatar} alt={founder.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link
                    to={founderUrl ?? '#'}
                    className="block font-body text-sm font-medium text-charcoal truncate hover:text-primary transition-colors"
                  >
                    {founder.name}
                  </Link>
                  {business && businessUrl && (
                    <Link
                      to={businessUrl}
                      className="block font-body text-xs text-muted truncate hover:text-primary transition-colors"
                    >
                      {business.name}
                    </Link>
                  )}
                </div>
              </div>
            </>
          )}

          {/* CTA — links into the Village article itself, not out to the
              original external source. A prominent button on a card is
              exactly where you don't want to hand the visitor off the site
              before they've even read the story. Used to also require
              story.ctaLabel/ctaUrl to be set, which has nothing to do with
              this link's actual destination (always storyUrl) — it's the
              founder's "View original" source link, which Canva-sourced
              stories deliberately leave blank (see buildStoryFromImport:
              ctaLabel/ctaUrl default to '' when sourcePlatform is
              'canva', since there's no real external source to send
              anyone to). That silently hid this button on every
              Canva-originated story, confirmed on a real published one.
              Hidden on mobile — the compact row layout there has no room
              for it; the whole card is already a tap target. */}
          {showCTA && (
            <Link
              to={storyUrl}
              className="hidden sm:inline-flex mt-auto items-center justify-center gap-1.5 px-4 py-2 bg-primary text-white text-sm font-medium rounded-xl hover:bg-[#9C4624] transition-colors"
              aria-label={`Read ${story.title}`}
            >
              Read the story
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          )}
        </div>
      </article>
    )
  }

  // ─── Compact variant — for sidebars, related content ───────────────────────
  if (variant === 'compact') {
    // No real thumbnail of its own (just the generic Culo brand cover, or no
    // cover at all) — shows as plain text with no image rather than the same
    // generic badge-like logo repeated on every card with nothing to show.
    const hasRealCover = !!story.coverImage && !story.coverImage.includes('/placeholders/') && story.coverImage !== '/assets/culo-brand-cover.png'
    return (
      <article
        className={`group flex gap-3 bg-surface rounded-xl p-3 shadow-card hover:shadow-md transition-all duration-200 ${className}`}
        aria-label={`Story: ${story.title}`}
      >
        {hasRealCover && (
          <Link
            to={storyUrl}
            className={`flex-shrink-0 rounded-lg overflow-hidden ${isLandscapeCover ? 'w-28 h-16' : 'w-20 h-20'}`}
            tabIndex={-1}
            aria-hidden="true"
          >
            <CoverImage
              src={story.coverImage}
              alt=""
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          </Link>
        )}
        <div className="flex flex-col justify-between min-w-0 flex-1">
          <div>
            {story.contentTypes.length > 0 && (
              <span className="text-xs text-muted font-medium">
                {story.contentTypes.map(contentTypeLabel).join(' · ')}
              </span>
            )}
            <h3 className="font-heading text-sm font-semibold text-charcoal leading-snug mt-0.5 line-clamp-2">
              <Link to={storyUrl} className="hover:text-primary transition-colors focus:outline-none focus-visible:underline">
                {story.title}
              </Link>
            </h3>
          </div>
          {founder && (
            <p className="font-body text-xs text-muted truncate">{founder.name} · {story.location.name}</p>
          )}
        </div>
      </article>
    )
  }

  // ─── Horizontal variant — for featured rows ─────────────────────────────────
  return (
    <article
      className={`group flex gap-5 bg-surface rounded-2xl overflow-hidden shadow-card hover:shadow-md transition-all duration-300 ${className}`}
      aria-label={`Story: ${story.title}`}
    >
      <Link
        to={storyUrl}
        className={`flex-shrink-0 relative overflow-hidden ${isLandscapeCover ? 'w-56 sm:w-72' : 'w-40 sm:w-56'}`}
        style={{ aspectRatio: isLandscapeCover ? '16/9' : '3/4' }}
        tabIndex={-1}
        aria-hidden="true"
      >
        <CoverImage
          fallbackSrc="/placeholders/village-story.svg"
          src={story.coverImage}
          alt=""
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-charcoal/10" aria-hidden="true" />
      </Link>

      <div className="flex flex-col justify-between py-5 pr-5 flex-1 min-w-0">
        <div>
          {story.contentTypes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Content formats">
              {story.contentTypes.map(type => (
                <Badge key={type} label={contentTypeLabel(type)} variant="neutral" />
              ))}
            </div>
          )}
          <h3 className="font-heading text-xl font-semibold text-charcoal leading-snug mb-2">
            <Link to={storyUrl} className="hover:text-primary transition-colors focus:outline-none focus-visible:underline">
              {story.title}
            </Link>
          </h3>
          {showSummary && (
            <p className="font-body text-sm text-muted line-clamp-3 leading-relaxed">{story.summary}</p>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {showTopics && (
            <div className="flex flex-wrap gap-1.5" role="list" aria-label="Topics">
              {story.topics.slice(0, 3).map(topic => (
                <Badge key={topic.id} label={topic.name} variant="secondary" role="listitem" />
              ))}
            </div>
          )}
          {founder && (
            <div className="flex items-center gap-2">
              <Avatar src={founder.avatar} alt={founder.name} size="xs" />
              <span className="font-body text-xs text-muted">
                <Link to={founderUrl ?? '#'} className="font-medium text-charcoal hover:text-primary transition-colors">
                  {founder.name}
                </Link>
                {business && <> · {business.name}</>}
                {' · '}{story.location.name}
              </span>
            </div>
          )}
          {/* Same fix as the vertical variant above — not gated on
              story.ctaLabel/ctaUrl, which is unrelated to this link's
              destination (always storyUrl). */}
          {showCTA && (
            <Link
              to={storyUrl}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-[#9C4624] transition-colors"
            >
              Read the story →
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
