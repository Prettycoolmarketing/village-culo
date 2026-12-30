import { getFounders, updateFounder } from './founders'
import { getStories, getStory, updateStory } from './stories'
import { getIdeas } from './ideas'
import { canPublish, consumePublish, type PublishKind } from '../utils/publishing'
import { FREE_ARCHIVE_PUBLISH } from '../config/publishing'
import { getArchiveTier } from '../config/archiveUnlock'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { importedContentService, PLATFORM_LABELS } from './importedContent'
import { villageContentIntelligenceService, storyToInput } from './villageIntelligence'
import { syncIdeasFromStory, refreshAuthorityScores } from './ideaSync'
import { syncRelationshipsFromStory } from './relationshipSync'
import { scanStoryForPartnerFlags } from './partnerFlagDetection'
import { runMatching } from './opportunityMatching'
import {
  formatCheCuloFirstStory, formatCheCuloFirstIdea,
  formatCheCuloFirstAuthority, formatCheCuloKnowledgeGraphMilestone,
} from '../utils/checulo'
import { locations } from '../data/locations'
import { industries } from '../data/industries'
import { topics as allTopics } from '../data/topics'
import { slugify } from '../utils/slugify'
import { normalizeBlogSpacing } from '../utils/blogFormatting'
import { approveAllForFounder } from './editorialItems'
import type { Story, ContentType, Founder } from '../types'
import type { ImportedContent, ImportedContentPlatform } from '../types/importedContent'

export interface PublishSummary {
  ideasCreated: number
  ideasStrengthened: number
  relationships: number
  founderLinks: number
  businessLinks: number
  internalLinks: number
  seoComplete: boolean
  geoComplete: boolean
  authorityDelta: number
  milestone: string | null
}

export interface PublishResult {
  success: boolean
  error?: string
  story?: Story
  summary?: PublishSummary | null
  // Set when the publish was refused because the founder is out of
  // publishing allowance — the UI shows the matching upsell (Archive
  // Unlock for 'imported', a Publishing Pack for 'self').
  limitKind?: PublishKind
}

/** Founder-curated edits from the wizard's Village Intelligence step — omitted entirely for a quick-publish. */
export interface PublishOverrides {
  lessonsOverride?: string[]
  questionsOverride?: string[]
  excludedFounderIds?: string[]
  excludedBusinessIds?: string[]
  excludedContentIds?: string[]
  extraFounderIds?: string[]
  extraBusinessIds?: string[]
}

/**
 * The write + side-effect pipeline every publish path goes through, once a
 * complete Story object already exists — this is the part DashboardPublishPage's
 * wizard and the Import Content bulk-publish path both call, so behavior can
 * never drift between "compose from scratch" and "quick-publish an import."
 * Nothing about Village Intelligence, ideas, relationships or authority is
 * reimplemented here — same calls, same order, as the original wizard.
 */
export async function publishStoryCore(story: Story, overrides: PublishOverrides = {}): Promise<PublishResult> {
  const founder = getFounders().find(f => f.id === story.founderId)

  // ── Publishing entitlement gate ─────────────────────────────────────
  // Meters a genuine first-time publish only — never a re-publish/edit
  // (the stored story is already public), and never a PCM-managed founder
  // (their volume is a service deliverable tracked in Capo). Imported
  // pieces draw on the archive limit (raised by Archive Unlock); new
  // pieces draw on the free 10; either falls back to paid pack credits.
  //
  // Confirmed real: an unclaimed, Village-curated founder (no real userId —
  // staff built and publish their entire profile, e.g. School of Hard
  // Knocks guests) hit this exact limit mid-bulk-publish. This meter exists
  // to price a paying self-serve founder's own archive, not CAPO's own
  // curation work on a profile nobody has claimed yet — it has no "account"
  // to be out of allowance on.
  const isStaffCuratedUnclaimed = founder?.profileStatus === 'village-curated' && !founder.userId
  const kind: PublishKind = story.importedContentId ? 'imported' : 'self'
  const wasAlreadyPublic = ['published', 'featured'].includes(getStory(story.id)?.status ?? '')
  const isFirstPublish = story.status === 'published' && !wasAlreadyPublic
  if (isFirstPublish && founder && !founder.pcmManaged && !isStaffCuratedUnclaimed && !canPublish(founder, kind)) {
    return {
      success: false,
      limitKind: kind,
      error: kind === 'imported'
        ? "You've reached your archive publishing limit — unlock more to keep publishing your archive."
        : "You've used your free publications — add a publishing pack to keep going.",
    }
  }

  // ── Bio gate ─────────────────────────────────────────────────────────
  // FounderProfilePage deliberately refuses to render a public page for a
  // published founder with no bio (never a working profile with nothing
  // behind it) — but nothing stopped a founder who skipped research
  // entirely from publishing anyway, straight into that exact dead end.
  // Confirmed real: a founder who went straight to Import (skipping
  // research, a legitimate path — "I need to create new content" on
  // Profile) published real content with status='published' and a bio
  // that was still empty, leaving their public page invisible with no
  // staff alert until someone happened to check it manually (the same
  // class of bug Lydia's account had). Blocking it here, at the one place
  // every publish path funnels through, means it can't happen silently
  // again regardless of which route a founder takes to get here.
  if (!founder?.bio?.trim()) {
    return {
      success: false,
      error: 'Add a short bio first so your profile can actually go live — run research or write one on your Profile page.',
    }
  }

  const priorStoryCount = story.founderId ? getStories({ founderId: story.founderId, publicOnly: true }).length : 0
  const priorIdeas = story.founderId ? getIdeas({ founderId: story.founderId }) : []
  const priorIdeaCount = priorIdeas.length
  const priorAuthority = founder?.authorityScore ?? 0
  const priorRelationshipTotal = priorIdeas.reduce(
    (sum, i) => sum + i.relatedBusinessIds.length + i.relatedFounderIds.filter(fid => fid !== story.founderId).length, 0,
  )

  // uniqueSlug (called when this story was built) checks the local cache
  // for a free slug — fine normally, but that cache can be stale/missing
  // rows for a high-volume account (the same issue behind several other
  // fixes this session), so it can hand back a slug that's actually
  // already taken in the real database. Confirmed real: "Write with Culo"
  // hit this exact unique-constraint violation. Rather than trying to
  // make every slug check perfectly fresh ahead of time, this just
  // retries against the one source of truth that can't be stale — a real
  // insert attempt — incrementing the slug each time a collision comes
  // back, same suffix pattern uniqueSlug itself uses.
  let result = await updateStory(story)
  let retries = 0
  while (!result.success && /stories_slug_unique_idx|duplicate key.*slug/i.test(result.error ?? '') && retries < 5) {
    retries++
    story = { ...story, slug: `${story.slug}-${Date.now().toString(36).slice(-4)}` }
    result = await updateStory(story)
  }
  if (!result.success) {
    return { success: false, error: result.error ?? 'Could not publish. Please try again.' }
  }

  // Consume one publication now the story is live (awaited so a bulk-publish
  // loop reads the decremented count on its next iteration).
  if (isFirstPublish && founder && !founder.pcmManaged) {
    const patch = consumePublish(founder, kind)
    if (patch && Object.keys(patch).length > 0) {
      await updateFounder({ ...founder, ...patch })

      // The moment a founder's free imported-archive quota (10, see
      // FREE_ARCHIVE_PUBLISH) is exactly used up with no Archive Unlock
      // purchase — the real upsell moment, when the wall is actually in
      // front of them. Enrolling here (not Archive Unlock's landing page,
      // not a scheduled check) catches it exactly once, the instant it
      // happens, same "fire right at the trigger" reasoning as the status
      // promotion below. Best-effort: a failed enrollment should never
      // block or fail the publish that triggered it. Stopped mid-sequence
      // if they purchase — see stripe-archive-unlock-webhook.
      if (
        kind === 'imported'
        && patch.archivePublishedCount === FREE_ARCHIVE_PUBLISH
        && !founder.archiveUnlocked
        && isSupabaseConfigured && supabase
      ) {
        const email = founder.signupEmail?.trim() || founder.claimEmail?.trim()
        const totalImported = importedContentService.getAll({ founderId: founder.id }).length
        const remainingCount = Math.max(0, totalImported - FREE_ARCHIVE_PUBLISH)
        // Nothing to upsell if their whole imported archive was exactly the
        // free 10 — "unlock your remaining 0 pieces" isn't a real offer.
        if (email && remainingCount > 0) {
          const tierPrice = getArchiveTier(totalImported).priceLabel
          void supabase.functions.invoke('enroll-email-sequence', {
            body: { sequenceId: 'D', email, name: founder.name, source: 'archive-free-quota-reached', remainingCount, tierPrice },
          }).catch(() => { /* best-effort — the daily sequence cron still catches this founder via the dashboard if staff enroll manually */ })
        }
      }
    }
  }

  // Nothing ever promoted the founder's own profile status once they
  // actually started publishing real content — confirmed real: a founder
  // with 10 live published stories still showed founder.status === 'draft'
  // (and so "Draft" on Culo Members, and excluded from getFounders'
  // publicOnly filter, which requires status published/featured). A
  // founder who's genuinely publishing is the clearest possible signal
  // their profile is no longer a draft.
  if (isFirstPublish) {
    const founderNow = founder ? getFounders().find(f => f.id === founder.id) : undefined
    if (founderNow && founderNow.status === 'draft') {
      // A third place a founder's status flips to published, missed when
      // publishedAt was added for the Curated Founders "newest first" sort
      // — confirmed real: Trudy Henley went live through exactly this path
      // (her first article actually publishing auto-promoted her from
      // draft) and still showed publishedAt: null, so she never actually
      // moved to the top of the list.
      await updateFounder({ ...founderNow, status: 'published', publishedAt: founderNow.publishedAt ?? new Date().toISOString() })
    }

    // A founder never actually heard the moment their own story went
    // live — nothing emailed them when it happened, self-serve or
    // curated. Two different messages, since the two audiences need
    // different next steps: a self-serve founder just gets told it's
    // live, a curated/unclaimed one (no userId — see FounderProfilePage's
    // isUnclaimedCurated) gets invited to claim it, and only when a real
    // email is actually on file to send it to — claimEmail if staff set
    // one directly, falling back to whatever real contact email research
    // itself found (evidenceLedger.verified_profiles.email, same fallback
    // VillageEmailExportPage already uses) — never the other way around,
    // and never written back onto claimEmail itself: that field is
    // public once published (see founders_safe), the ledger isn't.
    if (founderNow && story.status === 'published' && isSupabaseConfigured && supabase) {
      const storyUrl = `https://www.culovillage.com/stories/${story.slug}`
      const isUnclaimedCurated = founderNow.profileStatus === 'village-curated' && !founderNow.userId
      // Switched off for curated founders while a manual LinkedIn-DM
      // outreach campaign is running off CULO_Outreach_Categorised — Mitch
      // is reaching out himself per person, so an automatic email landing
      // first would be a duplicate/confusing second touch. Self-serve
      // founders are unrelated to that campaign and keep getting theirs.
      const AUTO_EMAIL_CURATED_FOUNDERS_ON_PUBLISH = false
      const to = isUnclaimedCurated
        ? (AUTO_EMAIL_CURATED_FOUNDERS_ON_PUBLISH && (founderNow.claimEmail?.trim() || founderNow.evidenceLedger?.verified_profiles?.email?.trim()))
        : founderNow.signupEmail?.trim()
      if (to) {
        void supabase.functions.invoke('send-transactional-email', {
          body: isUnclaimedCurated
            ? { type: 'curated-article-published', to, founderName: founderNow.name, storyTitle: story.title, storyUrl, founderSlug: founderNow.slug }
            : { type: 'article-published', to, founderName: founderNow.name, storyTitle: story.title, storyUrl },
        }).catch(() => { /* best-effort — never block a publish on this */ })
      }
    }
  }

  if (story.importedContentId) {
    const source = importedContentService.get(story.importedContentId)
    // Awaited, not fire-and-forget: callers (e.g. bulk publish) write their
    // own status update to this same import record immediately after this
    // function returns — if this write were still in flight, that follow-up
    // write would read a stale copy without relatedStoryId and clobber it
    // straight back to empty.
    if (source) await importedContentService.upsert({ ...source, relatedStoryId: story.id })
  }

  if (story.status !== 'published') {
    return { success: true, story, summary: null }
  }

  // Same engine the Story Builder's live preview used — merge in whatever the
  // founder explicitly edited in the Lessons/Questions/Related-entity cards
  // (empty/no-op for a quick-publish, since there's no curation step there).
  const intel = villageContentIntelligenceService.analyse(storyToInput(story))
  const merged = {
    ...intel,
    lessons: overrides.lessonsOverride ?? intel.lessons,
    geoQuestions: overrides.questionsOverride ?? intel.geoQuestions,
    relatedFounderIds: [
      ...intel.relatedFounderIds.filter(fid => !(overrides.excludedFounderIds ?? []).includes(fid)),
      ...(overrides.extraFounderIds ?? []),
    ],
    relatedBusinessIds: [
      ...intel.relatedBusinessIds.filter(bid => !(overrides.excludedBusinessIds ?? []).includes(bid)),
      ...(overrides.extraBusinessIds ?? []),
    ],
    relatedContentIds: intel.relatedContentIds.filter(cid => !(overrides.excludedContentIds ?? []).includes(cid)),
  }
  void villageContentIntelligenceService.upsert(merged)

  const { created, strengthened } = await syncIdeasFromStory(story, merged)
  const { founderDelta } = await refreshAuthorityScores(story)
  await syncRelationshipsFromStory(story, merged)
  void scanStoryForPartnerFlags(story)
  // Feeds the just-published content into partner/opportunity matching
  // automatically — a founder shouldn't have to remember to go click "Find
  // opportunities" separately every time they publish. Fire-and-forget: a
  // slow/failed match pass should never hold up or fail the publish itself.
  if (story.founderId) void runMatching(story.founderId)
  const totalRelationships = merged.relatedFounderIds.length + merged.relatedBusinessIds.length + merged.relatedContentIds.length

  const milestone =
    priorStoryCount === 0 ? formatCheCuloFirstStory(founder?.name ?? 'Founder') :
    (priorIdeaCount === 0 && created.length > 0) ? formatCheCuloFirstIdea() :
    (priorAuthority === 0 && founderDelta > 0) ? formatCheCuloFirstAuthority() :
    (priorRelationshipTotal === 0 && totalRelationships > 0) ? formatCheCuloKnowledgeGraphMilestone() :
    null

  return {
    success: true,
    story,
    summary: {
      ideasCreated: created.length,
      ideasStrengthened: strengthened.length,
      relationships: totalRelationships,
      founderLinks: merged.relatedFounderIds.length,
      businessLinks: merged.relatedBusinessIds.length,
      internalLinks: merged.relatedContentIds.length,
      seoComplete: merged.seoKeywords.length > 0,
      geoComplete: merged.geoQuestions.length > 0,
      authorityDelta: founderDelta,
      milestone,
    },
  }
}

// ─── Import → Story mapping ───────────────────────────────────────────────────
// A founder bringing in existing work already told Village everything it
// needs — the platform tells us the format, the Import Engine's auto-analysis
// (Phase A) already gave us a real title/description/thumbnail. No format
// picker, no manual field-filling.

const PLATFORM_CONTENT_TYPE: Record<ImportedContentPlatform, ContentType> = {
  youtube:   'youtube-video',
  vimeo:     'youtube-video',
  tiktok:    'reel',
  instagram: 'reel',
  podcast:   'podcast',
  linkedin:  'social-post',
  website:   'blog',
  canva:     'carousel',
  // Mixed photos/videos per memory — reel when a specific item has one
  // (see contentTypeHint on the built ImportedContent itself, which wins
  // over this generic fallback), carousel-style blog otherwise.
  snapchat:  'blog',
  // Same reasoning as snapchat above — mixed photos/videos per import,
  // contentTypeHint on the item itself wins over this fallback.
  icloud:    'blog',
}

// A genuinely short summary, never the whole blog dumped in as-is. Used
// only when there's no real subtitle/autoSummary to fall back on — the
// old fallback (`item.description || ''`) meant a piece with no subtitle
// showed its entire blog as the "summary" once description held a full
// rewritten article rather than a short caption.
const MAX_FALLBACK_SUMMARY_LENGTH = 200
export function fallbackSummary(text: string | undefined): string {
  if (!text) return ''
  const firstLine = text.split(/\n+/).map(l => l.trim()).find(Boolean) ?? ''
  if (firstLine.length <= MAX_FALLBACK_SUMMARY_LENGTH) return firstLine
  const cut = firstLine.slice(0, MAX_FALLBACK_SUMMARY_LENGTH)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

// A raw-scraped third-party article body (website-rss "featured on someone
// else's blog" imports — see thirdPartyAuthored on ImportedContent) must
// never become a published Story's full body text unless it's actually
// been through an AI rewrite first. Without this gate, a founder could
// connect a journalist's blog, never touch "Rewrite with AI", and publish
// that journalist's copyrighted article text verbatim to an indexable
// public page under their own byline — exactly the risk a copyright audit
// flagged in this codebase. Self-authored content (the founder's own
// blog/YouTube/podcast/Instagram) is unaffected; this only clamps the one
// risky case.
function safeStoryBody(item: ImportedContent, fullDescription: string): string {
  if (!item.thirdPartyAuthored || item.descriptionRewrittenAt) return fullDescription
  const excerpt = fullDescription.slice(0, 280).trim()
  const truncated = fullDescription.length > 280
  const linkLine = item.originalUrl ? `\n\nRead the full piece at ${item.originalUrl}` : ''
  return `${excerpt}${truncated ? '…' : ''}${linkLine}`
}

function uniqueSlug(base: string): string {
  const slug = base || `story-${Date.now()}`
  const existingSlugs = new Set(getStories().map(s => s.slug))
  if (!existingSlugs.has(slug)) return slug
  let suffix = 2
  while (existingSlugs.has(`${slug}-${suffix}`)) suffix++
  return `${slug}-${suffix}`
}

/** Builds a complete, publishable Story directly from an already-reviewed ImportedContent item — no wizard. */
export function buildStoryFromImport(item: ImportedContent, founder: Founder): Story {
  // contentTypeHint overrides the platform default when set — used by the
  // Canva slide-grouping flow, where one Canva design produces several
  // separate items (a Reel+blog, a Carousel, a standalone Blog) that each
  // need a different, possibly multi-format, contentTypes array.
  const contentTypes = item.contentTypeHint && item.contentTypeHint.length > 0
    ? item.contentTypeHint
    : [PLATFORM_CONTENT_TYPE[item.sourcePlatform]]
  const contentType = contentTypes[0]!
  const matchedTopics = allTopics.filter(t => item.topics.some(it => it.toLowerCase() === t.name.toLowerCase()))
  const matchedLocation = locations.find(l => item.locations.some(il => il.toLowerCase() === l.name.toLowerCase()))
    ?? founder.location ?? locations[0]!
  const industry = founder.industry ?? industries[0]!

  const id = `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const slug = uniqueSlug(slugify(item.title))
  // Full timestamp, not date-only — every story published the same calendar
  // day used to collapse to the exact same midnight publishedAt, which the
  // RSS feed's pubDate reads directly. A scheduling/auto-post tool (e.g.
  // Content360) that only fires on items newer than its last-seen pubDate
  // then silently never saw same-day stories as new.
  const nowIso = new Date().toISOString()

  const story: Story = {
    id,
    slug,
    title: item.title || `Imported from ${PLATFORM_LABELS[item.sourcePlatform]}`,
    subtitle: item.subtitle,
    summary: item.subtitle || item.autoSummary || fallbackSummary(item.description),
    // The generic grey placeholder read as broken/unfinished for a
    // real-looking published article — the shared Culo brand photo (same
    // fallback as ImportedContentCard/the founder hero) is an honest,
    // on-brand image when there's no real pulled thumbnail (a YouTube video,
    // podcast art) to show instead.
    coverImage: item.thumbnailUrl || '/assets/culo-brand-cover.png',
    founderId: founder.id,
    businessId: item.businessId ?? founder.businessId,
    location: matchedLocation,
    industry,
    topics: matchedTopics,
    contentTypes,
    ideaIds: [],
    relatedStoryIds: [],
    importedContentId: item.id,
    partnerId: item.partnerId,
    // A Canva design's own URL is an editor/share link, never a meaningful
    // "read more" destination for a public visitor — must never become the
    // fallback CTA just because no custom link was set.
    ctaLabel: item.ctaLabel || (item.sourcePlatform === 'canva' ? '' : 'View original'),
    ctaUrl: item.ctaUrl || (item.sourcePlatform === 'canva' ? '' : item.originalUrl),
    additionalLinks: item.additionalLinks,
    status: 'published',
    featured: false,
    publishingSource: item.sourcePlatform === 'canva' ? 'canva-api' : 'website-import',
    // descriptionRewrittenAt is defined on ImportedContent but nothing in
    // the codebase ever actually sets it — writtenByCulo computed from it
    // was silently false for every story built this way, system-wide, not
    // just one founder (confirmed real: Genevieve Dennis's research-written
    // article showed under "Stories by X" instead of "Articles Written by
    // CULO"). staffCreated is the real, already-correctly-set signal for
    // "Culo wrote this from research," not the founder — same flag
    // culoPendingArticle itself keys off to find the piece in the first
    // place (see DashboardProfilePage).
    writtenByCulo: !!item.staffCreated,
    createdAt: nowIso,
    updatedAt: nowIso,
    publishedAt: nowIso,
    faqs: item.faqs?.length ? item.faqs : undefined,
  }

  // The full written description — whatever's in the Blog field, or a
  // transcript/diary note as a fallback when Blog itself is empty — is
  // featured as its own Blog tab regardless of format, so a video/podcast
  // story doesn't lose its full written context just because `summary` only
  // ever holds a short blurb. description (the Blog field a founder actually
  // edits) must win first: it used to rank below diaryNote/transcriptText,
  // which meant editing Blog on a Canva import or anything with a saved
  // transcript silently had no effect on the published story.
  const fullDescription = item.description || item.diaryNote || item.transcriptText
    || (contentType === 'blog' ? item.autoSummary : undefined) || ''
  if (fullDescription) story.blog = normalizeBlogSpacing(safeStoryBody(item, fullDescription))

  // Independent checks (not else-if) — a multi-format item like a Canva
  // Reel+blog group needs both story.reelUrl AND story.blog set together.
  if (contentTypes.includes('podcast')) {
    // originalUrl is the episode's webpage (kept as ctaUrl/"View original"
    // above); enclosureUrl is the actual playable audio file when the feed
    // supplied one — falls back to originalUrl only if it didn't.
    story.audioUrl = item.enclosureUrl || item.originalUrl
  }
  if (contentTypes.includes('carousel')) {
    story.carouselImages = item.imageUrls?.filter(Boolean) ?? []
  }
  // Extra photos/video clips added during Advanced Edit carry over
  // regardless of the primary content type — a video story can still have a
  // few extra photos attached, not just a dedicated carousel item.
  const extraImages = item.imageUrls?.filter(Boolean) ?? []
  if (!contentTypes.includes('carousel') && extraImages.length > 0) {
    story.carouselImages = extraImages
  }
  const extraVideos = item.additionalVideoUrls?.filter(Boolean) ?? []
  if (extraVideos.length > 0) story.additionalReelUrls = extraVideos
  if (contentTypes.some(ct => ct === 'reel' || ct === 'youtube-video' || ct === 'social-post')) {
    // youtube-video / reel / social-post — the video/post URL itself is the
    // primary content. reelVideoUrl wins when set. For a Canva or Instagram
    // Archive piece, originalUrl is never a playable video (a Canva design
    // share link, or empty for an archived post) — falling back to it there
    // used to mean the published story silently linked out to Canva instead
    // of playing nothing/an honest empty state, so that fallback only
    // applies to platforms whose originalUrl really is the video itself
    // (YouTube, TikTok, Instagram's live originalUrl, etc.). social-post
    // (LinkedIn) is excluded from that fallback too — a LinkedIn
    // originalUrl is a post/profile link, never a playable video, and
    // using it as reelUrl made middleware.ts/StoryDetailPage emit
    // VideoObject schema pointing at a LinkedIn page. Confirmed live in
    // Search Console as "Video isn't on a watch page" for exactly these —
    // some weren't even post links, just the founder's own LinkedIn
    // profile URL. reelVideoUrl (a real attached video file) still wins
    // when one was actually uploaded for a LinkedIn piece.
    const originalUrlIsPlayable = item.sourcePlatform !== 'canva' && item.sourcePlatform !== 'linkedin'
    story.reelUrl = item.reelVideoUrl || (originalUrlIsPlayable ? item.originalUrl : undefined)
    story.videoOrientation = item.videoOrientation
  }

  return story
}

/**
 * Publishing a curated founder's profile used to only flip their own record's
 * status — none of their drafted articles ever went live with it, so staff
 * had to open every single ArticleRow individually afterward and publish it
 * there too, which is easy to forget (see the elle-kress case this was
 * built for: her profile went live, her only article didn't). Publishing the
 * founder now doubles as the human approval for every article still on
 * their content list — matches the collapsed review UX (a clean audit
 * already auto-approves; staff read the drafts, delete whatever's off, and
 * Publish is the one action that ships everything that's left). Anything
 * staff already deleted is gone from importedContentService entirely, so
 * it's excluded automatically — never resurrected by this. Same real
 * publish path as ArticleRow's own per-item control (buildStoryFromImport +
 * publishStoryCore for a first publish, a plain status flip on the existing
 * Story for a re-publish), just run once per still-draft item instead of
 * needing a click each.
 */
// Below this, something is a stub/summary line, not a real article —
// matches the excerpt length safeStoryBody already uses for the
// copyright case. Only applied to staff-created content (research-
// source stubs from villageImport.ts's sourceLinks, meant only to feed
// the Researcher and explicitly "never auto-published... unless staff
// deliberately publishes one later" per their own origin comment) — a
// founder's own short real caption (a Reel, a Story) is never
// staffCreated and is unaffected.
const MIN_REAL_ARTICLE_LENGTH = 300

export async function publishFounderArticles(founder: Founder): Promise<void> {
  void approveAllForFounder(founder.id).then(ok => {
    if (!ok) console.warn(`approveAllForFounder failed for ${founder.id} — editorial_items may still show these as pending review.`)
  })
  // Confirmed real bug: a curated founder's research-source stubs (one-
  // line summaries like "Tap4Change's post linking to a recorded
  // interview...") were getting published as full "articles" the moment
  // their profile got published/verified, since this only ever checked
  // for a non-empty title, never whether there was an actual article
  // behind it.
  const items = importedContentService.getAll({ founderId: founder.id })
    .filter(i => i.status === 'draft' && i.title.trim().length > 0)
    .filter(i => !i.staffCreated || (i.description ?? '').trim().length >= MIN_REAL_ARTICLE_LENGTH)
  for (const item of items) {
    if (item.relatedStoryId) {
      const existing = getStory(item.relatedStoryId)
      if (existing) await updateStory({ ...existing, status: 'published' })
      await importedContentService.updateStatus(item.id, 'published')
    } else {
      const story = buildStoryFromImport(item, founder)
      story.status = 'published'
      const result = await publishStoryCore(story)
      if (result.success) await importedContentService.updateStatus(item.id, 'published')
    }
  }
}

/**
 * "Edit your story" on an already-published import used to only save the
 * ImportedContent copy — the founder edits something, sees no error, and the
 * live Story silently keeps showing the old text. Mirrors the same field
 * derivation as buildStoryFromImport (title/summary/cover/blog) but applies
 * it to the existing Story in place instead of creating a new one, so the
 * slug, contentTypes, publishing history etc. are all left untouched — only
 * the fields this edit form actually exposes get updated.
 */
export async function syncImportEditsToStory(item: ImportedContent): Promise<void> {
  if (!item.relatedStoryId) return
  const story = getStories().find(s => s.id === item.relatedStoryId)
  if (!story) return

  const contentType = story.contentTypes[0]
  const fullDescription = item.description || item.diaryNote || item.transcriptText
    || (contentType === 'blog' ? item.autoSummary : undefined) || ''

  const extraImages = item.imageUrls?.filter(Boolean) ?? []
  const extraVideos = item.additionalVideoUrls?.filter(Boolean) ?? []

  await updateStory({
    ...story,
    title: item.title || story.title,
    subtitle: item.subtitle || story.subtitle,
    summary: item.subtitle || item.autoSummary || story.summary || fallbackSummary(item.description),
    coverImage: item.thumbnailUrl || story.coverImage,
    blog: fullDescription ? normalizeBlogSpacing(safeStoryBody(item, fullDescription)) : story.blog,
    partnerId: item.partnerId ?? story.partnerId,
    ctaLabel: item.ctaLabel || (item.sourcePlatform === 'canva' ? '' : story.ctaLabel),
    ctaUrl: item.ctaUrl || (item.sourcePlatform === 'canva' ? '' : story.ctaUrl),
    additionalLinks: item.additionalLinks ?? story.additionalLinks,
    carouselImages: extraImages.length > 0 ? extraImages : story.carouselImages,
    additionalReelUrls: extraVideos.length > 0 ? extraVideos : story.additionalReelUrls,
    videoOrientation: item.videoOrientation ?? story.videoOrientation,
    updatedAt: new Date().toISOString().split('T')[0]!,
  })
}
