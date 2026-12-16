import { readCache, writeEntity, deleteEntity, type WriteResult } from '../lib/entityStore'
import { withTimeout } from '../utils/withTimeout'
import type { ConnectedSource, ConnectedSourceFilter, ConnectedSourceType } from '../types/connectedSource'
import type { ImportedContent } from '../types/importedContent'
import { importedContentService, PLATFORM_LABELS } from './importedContent'
import { fetchYouTubeItems } from './connectors/youtube'
import { fetchRssItems } from './connectors/rss'
import { fetchPodcastItems } from './connectors/podcastRss'
import type { NormalizedImportItem } from './connectors/types'
import { villageContentIntelligenceService, importedContentToInput } from './villageIntelligence'
import { getFounder } from './founders'
import { runOnboardingResearch } from './onboardingResearch'
import { generateBlogFromVoiceBrief } from './blogWriter'
import { buildFallbackBrief } from '../utils/voiceBriefFallback'

const KEY = 'connected_sources'
const TABLE = 'connected_sources'

// Every connector's entire surface area, from the pipeline's point of view:
// one function, source in, normalized items out. Adding a new connector
// (Website, LinkedIn, Canva, Drive, Dropbox, OneDrive...) means writing one
// module that implements this and adding one line here — nothing about
// scanSource below changes.
const CONNECTORS: Record<ConnectedSourceType, (source: ConnectedSource) => Promise<NormalizedImportItem[]>> = {
  'youtube':     fetchYouTubeItems,
  // Podcast gets its own richer connector (GUID/enclosure/duration/season-
  // episode/transcript/chapters) — website-rss stays on the older generic
  // one, unaffected.
  'podcast-rss': fetchPodcastItems,
  'website-rss': fetchRssItems,
}

const PLATFORM_BY_SOURCE_TYPE: Record<ConnectedSourceType, ImportedContent['sourcePlatform']> = {
  'youtube':     'youtube',
  'podcast-rss': 'podcast',
  'website-rss': 'website',
}

function now() { return new Date().toISOString() }
function today() { return new Date().toISOString().slice(0, 10) }

// Regular founders bring in 20 previous posts a day — a deliberate pace, not
// an API/storage constraint, so a founder writes a real story per post
// instead of dumping years of content in one unreviewed batch. CAPO staff
// (and curated-profile imports done on someone's behalf) get the much
// higher HIGH_VOLUME_DAILY_LIMIT override below via isHighVolume.
const DAILY_IMPORT_LIMIT = 20

export interface ScanResult {
  imported: number
  /** True when there's more unseen content than this scan brought in — either the
   *  channel has further pages we didn't reach, or today's allowance ran out first. */
  moreAvailable: boolean
  /** True when the scan was skipped entirely because today's allowance is already spent. */
  dailyLimitReached: boolean
}

export const connectedSourcesService = {
  getAll(filter?: ConnectedSourceFilter): ConnectedSource[] {
    let items = readCache<ConnectedSource>(KEY)
    if (filter?.founderId)  items = items.filter(s => s.founderId === filter.founderId)
    if (filter?.businessId) items = items.filter(s => s.businessId === filter.businessId)
    return items
  },

  get(id: string): ConnectedSource | undefined {
    return readCache<ConnectedSource>(KEY).find(s => s.id === id)
  },

  async upsert(item: ConnectedSource): Promise<WriteResult> {
    // Before the write — connecting a brand-new source means a real
    // identifying link/handle now exists, which is exactly what research
    // needs. A founder could previously only get a bio by separately
    // typing their name+link into the research box on Profile — easy to
    // skip straight past on the way to Import, confirmed real for more
    // than one signup (Brad Marsh, Joshua Lara) who connected a real
    // account, imported real content, but never got a bio and so could
    // never actually go public. Firing this off the connection itself
    // means the same link only has to be given once.
    const isNewSource = !readCache<ConnectedSource>(KEY).some(s => s.id === item.id)
    const result = await writeEntity<ConnectedSource>({
      cacheKey: KEY,
      item,
      table: TABLE,
      toRow: (s, userId) => ({
        id: s.id,
        user_id: userId,
        founder_id: s.founderId,
        business_id: s.businessId ?? null,
        source_type: s.sourceType,
        status: s.status,
        data: s,
      }),
    })
    if (result.success && isNewSource) {
      const founder = getFounder(item.founderId)
      if (founder && !founder.bio?.trim() && !founder.researchRequestedAt
        && founder.onboardingStatus !== 'researching' && !founder.researchPromptSkipped) {
        // runOnboardingResearch only treats this as a real link (building a
        // proper editorial-research `sources` entry the model can directly
        // investigate, rather than falling back to a vague handle-only
        // guess) when it starts with an explicit http(s):// — a connected
        // source's own label is often typed/stored without one (e.g.
        // "www.youtube.com/@Handle", confirmed real on Brad Marsh's
        // account), which would otherwise silently degrade this to the
        // weaker path every time.
        const identifier = /^https?:\/\//i.test(item.label) || item.label.startsWith('@')
          ? item.label
          : `https://${item.label}`
        void runOnboardingResearch(item.founderId, identifier)
      }
    }
    return result
  },

  delete(id: string): Promise<WriteResult> {
    return deleteEntity({ cacheKey: KEY, id, table: TABLE })
  },
}

// Podcast feeds can change an episode's title, show notes or enclosure URL
// between syncs while keeping the same GUID (or vice versa — some feeds
// don't set a GUID at all and only the enclosure/link stays stable), so a
// single identifier isn't reliable. Every non-empty identifier an item has
// goes in the set; a match on any one of them counts as "already imported."
function alreadyImportedKeys(sourceId: string): Set<string> {
  const keys = new Set<string>()
  for (const item of importedContentService.getAll()) {
    if (item.connectedSourceId !== sourceId) continue
    if (item.originalUrl) keys.add(item.originalUrl)
    if (item.episodeGuid) keys.add(`guid:${item.episodeGuid}`)
    if (item.enclosureUrl) keys.add(`enclosure:${item.enclosureUrl}`)
  }
  return keys
}

function itemKeys(item: NormalizedImportItem): string[] {
  const keys = [item.originalUrl]
  if (item.episodeGuid) keys.push(`guid:${item.episodeGuid}`)
  if (item.enclosureUrl) keys.push(`enclosure:${item.enclosureUrl}`)
  return keys
}

function draftFrom(founderId: string, sourceId: string, platform: ImportedContent['sourcePlatform'], item: NormalizedImportItem, ownContent?: boolean): ImportedContent {
  return {
    id: crypto.randomUUID(),
    founderId,
    // website-rss is one connector type that doesn't imply the founder's
    // own voice — WebsiteConnectForm's whole framing is "Been featured on
    // someone else's blog?" — so it defaults to third-party authorship
    // unless the founder explicitly connected it as their own blog.
    //
    // Confirmed real, live, serious: podcast used to be grouped with
    // "a founder's own YouTube/podcast/Instagram" here — true for YouTube
    // and Instagram, where the poster usually writes their own description/
    // caption, but false for a podcast episode description, which is
    // almost always written by the show/producer/network, not the guest —
    // and often describes a DIFFERENT person entirely when the founder was
    // a co-host interviewing someone else. Julie Trell's published "Why
    // leadership means you don't have the answers" Story carried her
    // co-hosted show's full, unedited episode description about guest
    // Bobbi Mahlab, verbatim, as her own blog — because this flag was never
    // set, so safeStoryBody (publishStory.ts) never truncated it. Podcast
    // has no "this is genuinely my own solo show" override today (unlike
    // website's ownContent) — defaulting to third-party-authored is the
    // safe default regardless; a founder can still correct it by rewriting.
    thirdPartyAuthored: (platform === 'website' && !ownContent) || platform === 'podcast' ? true : undefined,
    sourcePlatform: platform,
    originalUrl: item.originalUrl,
    embedUrl: item.embedUrl,
    thumbnailUrl: item.thumbnailUrl,
    title: item.title || `Imported from ${PLATFORM_LABELS[platform]}`,
    description: item.description,
    publishedAt: item.publishedAt,
    topics: [],
    locations: [],
    importedAt: now(),
    status: 'draft',
    visibility: 'private',
    connectedSourceId: sourceId,
    // Podcast-only fields — undefined for every other platform.
    episodeGuid: item.episodeGuid,
    enclosureUrl: item.enclosureUrl,
    enclosureType: item.enclosureType,
    durationSeconds: item.durationSeconds,
    episodeNumber: item.episodeNumber,
    seasonNumber: item.seasonNumber,
    episodeKind: item.episodeKind,
    explicit: item.explicit,
    showNotes: item.showNotes,
    chapters: item.chapters,
    podcastTitle: item.podcastTitle,
    transcriptText: item.transcriptText,
    transcriptSource: item.transcriptText ? 'platform' : undefined,
    transcriptStatus: item.transcriptText ? 'available' : undefined,
  }
}

// A founder's own blog, copied verbatim into their Village profile, is the
// same text live at two URLs — a duplicate-content problem for both sites'
// search rankings, on top of it just not being written for this audience.
// Every other import path (Instagram captions, podcast show notes) stays
// untouched here — a blog post is the one case where the source is itself
// a competing public webpage. Mutates the draft in place before it's ever
// upserted, so a rewritten post is what gets stored, not the raw scrape —
// same output shape (title/description/descriptionRewrittenAt) as the
// founder's own "Rewrite with CULO — Voice Brief" button in
// DashboardImportContentPage, reusing the exact same writer call rather
// than inventing a second rewrite path. Only ever upgrades text that's
// actually there; never invents one that is, so a thin/empty caption is
// just left as whatever it already was.
async function rewriteOwnWebsiteDraft(founderId: string, draft: ImportedContent): Promise<void> {
  if (draft.sourcePlatform !== 'website' || draft.thirdPartyAuthored) return
  if (!draft.description?.trim()) return

  const founder = getFounder(founderId)
  const fallback = buildFallbackBrief(founder)
  const voiceBrief = founder?.voiceBrief?.trim() || fallback.voiceBrief
  // No bio yet to write a voice from (e.g. a founder who connected their
  // blog before writing anything else) — leave the raw import as today's
  // behaviour. They (or staff) can still use the per-item Rewrite button
  // once a bio exists; this just can't happen automatically yet.
  if (!founder || !voiceBrief) return

  try {
    const result = await generateBlogFromVoiceBrief({
      voiceBrief,
      insightBrief: founder.insightBrief?.trim() || fallback.insightBrief,
      founderName: founder.name,
      caption: draft.description,
      postedAt: draft.publishedAt,
      platform: draft.sourcePlatform,
    })
    if (result.error || !result.blog?.blog || result.blog.status === 'insufficient_source') return

    const hasNoRealTitle = !draft.title?.trim() || /^Imported from /i.test(draft.title.trim())
    if (hasNoRealTitle && result.blog.title) draft.title = result.blog.title
    draft.description = result.blog.blog
    draft.descriptionRewrittenAt = now()
    if (result.blog.subtitle && !draft.subtitle?.trim()) draft.subtitle = result.blog.subtitle
  } catch {
    // Best-effort — a rewrite failure here must never block the import
    // itself (same reasoning as scanSource's own per-source try/catch);
    // the raw text just stays as the fallback, same as "no bio yet" above.
  }
}

// Same hang risk found and fixed across the archive importers and the VIF
// bulk importer (see src/utils/withTimeout.ts) — the connector fetch and
// every upsert below ran as a bare await/Promise.all with no timeout, so a
// stalled feed fetch or DB write would hang this scan forever. Unlike the
// archive importers, this doesn't need a "skip this item, keep going" path —
// scanSource already has a catch block that records status: 'error' and
// lastError for the whole source, so turning a hang into a rejection here is
// enough: it now actually reaches that catch instead of hanging silently.
const CONNECTOR_FETCH_TIMEOUT_MS = 30_000
const UPSERT_BATCH_TIMEOUT_MS = 30_000

/** Scans a connected source, writing up to today's remaining allowance of newly-discovered items as ImportedContent drafts. */
export async function scanSource(source: ConnectedSource): Promise<ScanResult> {
  const dailyLimit = source.dailyLimitOverride ?? DAILY_IMPORT_LIMIT
  const isNewDay = source.lastScanDate !== today()
  const usedToday = isNewDay ? 0 : (source.importedToday ?? 0)
  const remainingToday = Math.max(0, dailyLimit - usedToday)

  // Allowance already spent for today — skip the fetch entirely rather than
  // scan and immediately discard what it finds.
  if (remainingToday === 0) {
    return { imported: 0, moreAvailable: true, dailyLimitReached: true }
  }

  const seen = alreadyImportedKeys(source.id)

  try {
    const items = await withTimeout(CONNECTORS[source.sourceType](source), CONNECTOR_FETCH_TIMEOUT_MS, `${source.sourceType} feed fetch`)
    const platform = PLATFORM_BY_SOURCE_TYPE[source.sourceType]
    const unseen = items.filter(item => !itemKeys(item).some(k => seen.has(k)))
    const toImport = unseen.slice(0, remainingToday)
    const drafts = toImport.map(item => draftFrom(source.founderId, source.id, platform, item, source.ownContent))
    if (source.sourceType === 'website-rss') {
      await withTimeout(Promise.all(drafts.map(d => rewriteOwnWebsiteDraft(source.founderId, d))), UPSERT_BATCH_TIMEOUT_MS, 'website rewrite batch')
    }

    await withTimeout(Promise.all(drafts.map(d => importedContentService.upsert(d))), UPSERT_BATCH_TIMEOUT_MS, 'content upsert batch')
    // Village does the work first — analyse every connector-discovered draft
    // immediately, so it lands in the founder's review queue with suggestions
    // already attached rather than a blank item to fill in by hand.
    await withTimeout(Promise.all(drafts.map(d => {
      const intel = villageContentIntelligenceService.analyse(importedContentToInput(d))
      return villageContentIntelligenceService.upsert(intel)
    })), UPSERT_BATCH_TIMEOUT_MS, 'content intelligence batch')

    await withTimeout(connectedSourcesService.upsert({
      ...source,
      status: 'idle',
      lastScannedAt: now(),
      lastError: undefined,
      discoveredCount: source.discoveredCount + drafts.length,
      lastScanDate: today(),
      importedToday: usedToday + drafts.length,
    }), UPSERT_BATCH_TIMEOUT_MS, 'source status write')

    return { imported: drafts.length, moreAvailable: unseen.length > toImport.length, dailyLimitReached: false }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Scan failed.'
    await withTimeout(
      connectedSourcesService.upsert({ ...source, status: 'error', lastError: message, lastScannedAt: now() }),
      UPSERT_BATCH_TIMEOUT_MS,
      'source error status write',
    ).catch(() => { /* best-effort — the scan itself already failed, don't let a second timeout mask the real error */ })
    throw err
  }
}

export function newConnectedSource(founderId: string, sourceType: ConnectedSource['sourceType'], label: string, config: ConnectedSource['config']): ConnectedSource {
  return {
    id: crypto.randomUUID(),
    founderId,
    sourceType,
    label,
    config,
    status: 'idle',
    discoveredCount: 0,
  }
}

/**
 * Podcast connect is deliberately not the same "auto-drip up to today's
 * limit" model YouTube uses — after confirming a show, the founder sees the
 * full episode catalogue and explicitly picks which ones to bring in (see
 * the "Connect your podcast" flow in DashboardImportContentPage.tsx), the
 * same one-off "pick from a catalogue" shape as Canva import. This writes
 * exactly the given items regardless of the daily drip allowance — it's a
 * single deliberate founder action, not an automatic scan — while still
 * running through the same dedup/analysis pipeline as every other import.
 */
export async function importSelectedPodcastEpisodes(source: ConnectedSource, items: NormalizedImportItem[]): Promise<{ imported: number }> {
  const seen = alreadyImportedKeys(source.id)
  const unseen = items.filter(item => !itemKeys(item).some(k => seen.has(k)))
  const drafts = unseen.map(item => draftFrom(source.founderId, source.id, 'podcast', item))

  await withTimeout(Promise.all(drafts.map(d => importedContentService.upsert(d))), UPSERT_BATCH_TIMEOUT_MS, 'content upsert batch')
  await withTimeout(Promise.all(drafts.map(d => {
    const intel = villageContentIntelligenceService.analyse(importedContentToInput(d))
    return villageContentIntelligenceService.upsert(intel)
  })), UPSERT_BATCH_TIMEOUT_MS, 'content intelligence batch')

  await withTimeout(connectedSourcesService.upsert({
    ...source,
    status: 'idle',
    lastScannedAt: now(),
    lastError: undefined,
    discoveredCount: source.discoveredCount + drafts.length,
  }), UPSERT_BATCH_TIMEOUT_MS, 'source status write')

  return { imported: drafts.length }
}
