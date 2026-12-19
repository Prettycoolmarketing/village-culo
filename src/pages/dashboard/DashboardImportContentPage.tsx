import { useState, useEffect, useRef } from 'react'
import { useDictation } from '../../hooks/useDictation'
import { Link, Navigate, useSearchParams, useNavigate } from 'react-router-dom'
import { consumeConnectPrefill } from '../../utils/connectPrefill'
import { InstagramArchiveImportCard } from '../../components/dashboard/InstagramArchiveImportCard'
import { SnapchatArchiveImportCard } from '../../components/dashboard/SnapchatArchiveImportCard'
import { BrandBriefEditor } from '../../components/dashboard/BrandBriefEditor'
import { SourceIcon } from '../../components/ui/SourceIcon'
import { DictationMicButton } from '../../components/ui/DictationMicButton'
import { useAuth } from '../../contexts/AuthContext'
import { getCurrentFounderId } from '../../services/currentFounder'
import { getFounder, updateFounder } from '../../services/founders'
import { getBusinesses } from '../../services/businesses'
import { getStory, updateStory } from '../../services/stories'
import {
  importedContentService,
  PLATFORM_LABELS,
  PLATFORM_COLORS,
  youtubeThumbnailUrl,
} from '../../services/importedContent'
import { buildStoryFromImport, publishStoryCore, syncImportEditsToStory } from '../../services/publishStory'
import { ARCHIVE_UNLOCK_FREE_COUNT, SELF_SERVE_REWRITE_CAP } from '../../config/archiveUnlock'
import { buildFallbackBrief } from '../../utils/voiceBriefFallback'
import { needsArchiveUpgrade } from '../../utils/archiveUnlock'
import { enrichImportedContent, type BlogQaPair } from '../../services/importedContentEnrichment'
import { normalizeUrl } from '../../utils/url'
import { normalizeBlogSpacing } from '../../utils/blogFormatting'
import { canUseRewrite, hasAnyCapoAccess } from '../../utils/permissions'
import { generateBlogFromVoiceBrief, extractFaqsAI, generateSearchAnswerArticle, generateAudienceAnswerArticle, type GeneratedSearchAnswer } from '../../services/blogWriter'
import { CreateWithCuloCTA } from '../../components/ui/CreateWithCuloCTA'
import { MediaUpload, inferKindFromUrl } from '../../components/ui/MediaUpload'
import {
  villageContentIntelligenceService,
  importedContentToInput,
} from '../../services/villageIntelligence'
import { connectedSourcesService, newConnectedSource, scanSource } from '../../services/connectedSources'
import { resolveChannelId } from '../../services/connectors/youtube'
import { resolveEpisode, type ResolvedEpisode } from '../../services/episodeResolve'
import { resolveWebsiteFeed, type WebsiteFeedCandidate } from '../../services/websiteResolve'
import { importMentionArticle } from '../../services/mentionImport'
import { logImportError } from '../../services/importErrorLog'
import type {
  ImportedContent,
  ImportedContentStatus,
} from '../../types/importedContent'
import type { ConnectedSource, ConnectedSourceType } from '../../types/connectedSource'
import type { FAQ } from '../../types'
import type { VillageContentIntelligence } from '../../types/villageIntelligence'

// Comma-separated allowlist of emails allowed to pull far more than the
// normal daily import drip (see connectedSources.ts's DAILY_IMPORT_LIMIT) —
// a deliberate one-off for founders bringing in a whole channel's back
// catalogue, not a general setting. Mirrors VITE_DEV_ADMIN_EMAILS's pattern.
const HIGH_VOLUME_IMPORT_EMAILS = (import.meta.env.VITE_HIGH_VOLUME_IMPORT_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean)
const HIGH_VOLUME_DAILY_LIMIT = 2000
const SHAKAS_FOUNDER_ID = 'c6f44fac-0056-49fc-ab66-5066dac9d8ce'

// AI rewriting via the founder's Voice & Brand Brief costs real API spend
// per call — allowlisted for now rather than open to every founder on the
// free tier, same pattern as HIGH_VOLUME_IMPORT_EMAILS above. Temporary
// switch, not a real plan/billing system — the intent is for this to
// become a paid CULO Publish tier feature. Everyone else's Instagram
// import still works exactly as before: original captions kept as-is.
const VOICE_REWRITE_EMAILS = (import.meta.env.VITE_VOICE_REWRITE_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean)

// ─── Constants ────────────────────────────────────────────────────────────────

// 'podcast' embeds only when embedUrl is actually set — true for a
// single-episode import (Spotify/Apple embed player) but not for an
// RSS-connector-discovered episode, which never has one.
const EMBEDDABLE = new Set(['youtube', 'vimeo', 'tiktok', 'podcast'])

export const STATUS_OPTIONS: { value: ImportedContentStatus; label: string }[] = [
  { value: 'draft',     label: 'Draft'     },
  { value: 'published', label: 'Published' },
  { value: 'archived',  label: 'Archived'  },
]

const SOURCE_TYPE_LABELS: Record<ConnectedSourceType, string> = {
  'youtube':      'YouTube',
  'podcast-rss':  'Podcast',
  'website-rss':  'Website',
}

const SOURCE_TYPE_HINTS: Record<ConnectedSourceType, string> = {
  'youtube':      'Paste your channel URL, @handle, or channel ID.',
  'podcast-rss':  'Paste your podcast’s RSS feed URL.',
  'website-rss':  'Paste your blog’s RSS feed URL.',
}

// ─── Connect a podcast ────────────────────────────────────────────────────────
// Single-episode only (see EpisodeEmbedPanel below) — the whole-feed
// resolve-by-URL-or-name flow never reliably found a real feed, so it's
// gone rather than left as a broken "Find my podcast" button.

// Whole-feed bulk connect (paste an RSS feed URL, every past/future episode
// drips in on the DAILY_IMPORT_LIMIT schedule, same mechanic as
// YouTube/website-rss) — previously only reachable from the separate
// Import Sources page, not this one, so a founder with a back-catalogue
// podcast landing on the main Import screen had no visible way to bulk
// import at all, only the single-episode embed above. Added here too.
function PodcastFeedConnectForm({ founderId, isHighVolume, onConnected }: { founderId: string; isHighVolume: boolean; onConnected: () => void }) {
  const [open, setOpen]   = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConnect() {
    if (!value.trim()) { setError('Paste your podcast\'s RSS feed URL first.'); return }
    setBusy(true)
    setError(null)
    try {
      const feedUrl = normalizeUrl(value)
      const source = newConnectedSource(founderId, 'podcast-rss', new URL(feedUrl).hostname, { feedUrl })
      source.ownContent = true
      if (isHighVolume) source.dailyLimitOverride = HIGH_VOLUME_DAILY_LIMIT
      await connectedSourcesService.upsert(source)
      await scanSource(source)
      setValue('')
      onConnected()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect this feed.'
      setError(msg)
      logImportError(founderId, 'podcast-rss', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-[#B5552E] hover:underline mt-3"
      >
        Have a full back-catalogue? Connect your podcast's RSS feed →
      </button>
    )
  }

  return (
    <div className="border-t border-[#E8E4DD] mt-4 pt-4">
      <p className="text-xs text-[#9CA3AF] mb-2">
        Paste your podcast's RSS feed URL to bring in every episode over time (most podcast hosts — Spotify
        for Podcasters, Buzzsprout, Transistor, etc. — show this in their settings).
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="Paste your podcast's RSS feed URL"
          className="flex-1 px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
        />
        <button
          onClick={() => void handleConnect()}
          disabled={busy}
          className="px-4 py-2.5 rounded-lg bg-[#B5552E] text-white text-sm font-semibold hover:bg-[#9C4624] disabled:opacity-50 transition-colors shrink-0"
        >
          {busy ? 'Connecting…' : 'Connect feed'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  )
}

function PodcastConnectPanel({ founderId, isHighVolume, sources, onConnected }: { founderId: string; isHighVolume: boolean; sources: ConnectedSource[]; onConnected: () => void }) {
  // Same "own content vs. a single mention" split as YouTube/Website — an
  // episode of the founder's own show is theirs to embed and write about
  // (EpisodeEmbedPanel, unchanged). A guest spot on someone ELSE's podcast
  // isn't theirs to embed as if it were — "episode" mode reuses the
  // mention_article writer instead, same as the other two.
  const [mode, setMode] = useState<'channel' | 'episode'>('channel')
  const [value, setValue] = useState('')
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [episodeDone, setEpisodeDone] = useState(false)

  async function handleImportEpisode() {
    if (!value.trim()) { setError('Paste the episode link first.'); return }
    const founder = getFounder(founderId)
    if (!founder) { setError('Could not find your founder profile.'); return }
    setBusy(true)
    setError(null)
    setEpisodeDone(false)
    try {
      await importMentionArticle(founderId, founder.name, value.trim())
      setValue('')
      setEpisodeDone(true)
      onConnected()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not import this episode.'
      setError(msg)
      logImportError(founderId, 'episode', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-[#E8E4DD] p-6">
      <div className="flex items-center gap-4 mb-2">
        <SourceIcon platform="podcast" size="lg" />
        <p className="text-base font-semibold text-[#2D2A26]">Add a podcast episode</p>
      </div>
      <p className="text-sm text-[#9CA3AF] mb-4">
        {mode === 'channel'
          ? 'Paste a Spotify or Apple Podcasts episode link to bring that episode into the Village as a shareable blog.'
          : "Been a guest on someone else's podcast? Paste the episode link and we'll write an original piece about it, with a link back to the episode."}
      </p>
      <div className="flex gap-1 mb-3 bg-[#F8F5F0] rounded-lg p-1 w-fit">
        <button
          onClick={() => { setMode('channel'); setError(null) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'channel' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          This is my channel
        </button>
        <button
          onClick={() => { setMode('episode'); setError(null); setEpisodeDone(false) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'episode' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          I was featured — this is an episode
        </button>
      </div>

      {mode === 'channel' ? (
        <div>
          <EpisodeEmbedPanel founderId={founderId} onImported={onConnected} />
          <PodcastFeedConnectForm founderId={founderId} isHighVolume={isHighVolume} onConnected={onConnected} />
        </div>
      ) : (
        <div>
          {error && <p className="text-xs text-red-600 mb-3">{error}</p>}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder="Paste the direct episode URL"
              className="flex-1 px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
            />
            <button
              onClick={() => void handleImportEpisode()}
              className="px-4 py-2.5 rounded-lg bg-[#B5552E] text-white text-sm font-semibold hover:bg-[#9C4624] transition-colors shrink-0"
            >
              {busy ? 'Writing…' : 'Write this up'}
            </button>
          </div>
          {episodeDone && (
            <p className="text-xs text-[#5E6B4A] font-medium mt-2">
              Added as a draft below — review it, then publish whenever you're ready.
            </p>
          )}
        </div>
      )}

      {mode === 'channel' && <ConnectedSourcesSection sources={sources} isHighVolume={isHighVolume} onChanged={onConnected} />}
    </div>
  )
}

// ─── Add a single podcast episode ────────────────────────────────────────────
// One Spotify or Apple Podcasts episode link, a real embedded player, and the
// founder writes their own blog — no RSS feed, no whole-catalogue connect
// (that flow never reliably resolved a feed from a bare URL/name, so it was
// removed rather than left half-working).

type EpisodePanelStep = 'input' | 'resolving' | 'review'

function EpisodeEmbedPanel({ founderId, onImported }: { founderId: string; onImported: () => void }) {
  const [step, setStep] = useState<EpisodePanelStep>('input')
  const [url, setUrl] = useState('')
  const [episode, setEpisode] = useState<ResolvedEpisode | null>(null)
  const [editableTitle, setEditableTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function handleResolve() {
    if (!url.trim()) { setError('Paste a link first.'); return }
    setStep('resolving')
    setError(null)
    try {
      const result = await resolveEpisode(url.trim())
      setEpisode(result)
      setEditableTitle(result.title)
      setStep('review')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resolve this episode.'
      setError(msg)
      logImportError(founderId, 'episode', msg, url.trim())
      setStep('input')
    }
  }

  async function handleSave() {
    if (!episode) return
    const item: ImportedContent = {
      id: crypto.randomUUID(),
      founderId,
      sourcePlatform: 'podcast',
      originalUrl: url.trim(),
      embedUrl: episode.embedUrl,
      thumbnailUrl: episode.thumbnailUrl,
      title: editableTitle || episode.title,
      importedAt: new Date().toISOString(),
      status: 'draft',
      topics: [],
      locations: [],
      visibility: 'private',
    }
    const result = await importedContentService.upsert(item)
    if (!result.success) { setError(result.error ?? 'Could not save. Please try again.'); return }
    setSaved(true)
    onImported()
  }

  function reset() {
    setStep('input'); setUrl(''); setEpisode(null); setEditableTitle(''); setError(null); setSaved(false)
  }

  return (
    <div>
      {error && <p className="text-xs text-red-600 mb-3">{error}</p>}

      {step === 'input' && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input type="url" value={url} onChange={e => setUrl(e.target.value)}
            placeholder="https://open.spotify.com/episode/... or https://podcasts.apple.com/.../id...?i=..."
            className="flex-1 px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors" />
          <button onClick={() => void handleResolve()}
            className="px-4 py-2.5 rounded-lg bg-[#B5552E] text-white text-sm font-semibold hover:bg-[#9C4624] transition-colors shrink-0">
            Add episode
          </button>
        </div>
      )}

      {step === 'resolving' && <p className="text-xs text-[#9CA3AF]">Looking up that episode…</p>}

      {step === 'review' && episode && !saved && (
        <div>
          <div className="relative w-full max-w-sm rounded-lg overflow-hidden bg-black mb-3" style={{ paddingTop: episode.platform === 'spotify' ? '40%' : '56.25%' }}>
            <iframe src={episode.embedUrl} title={editableTitle}
              allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
              className="absolute inset-0 w-full h-full" />
          </div>
          <label className="text-[10px] text-[#9CA3AF] uppercase tracking-wide block mb-1">Title</label>
          <input type="text" value={editableTitle} onChange={e => setEditableTitle(e.target.value)}
            className="w-full mb-3 px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E]" />
          <div className="flex items-center gap-3">
            <button onClick={() => void handleSave()}
              className="px-4 py-2 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] transition-colors">
              Save to Import Content
            </button>
            <button onClick={reset} className="text-xs text-[#9CA3AF] hover:text-[#6B7280] transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {saved && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-[#5E6B4A] font-medium">Added to Imported Content — private until you review and publish.</p>
          <button onClick={reset} className="text-xs font-semibold text-[#B5552E] hover:underline shrink-0">
            Add another episode
          </button>
        </div>
      )}
    </div>
  )
}

/** Connected sources for one connector, nested inside that connector's own
 * card — title, input and status all read as one unit instead of a floating
 * box underneath. */
function ConnectedSourcesSection({ sources, isHighVolume, onChanged }: { sources: ConnectedSource[]; isHighVolume: boolean; onChanged: () => void }) {
  const [expanded, setExpanded] = useState(false)
  if (sources.length === 0) return null
  return (
    <div className="border-t border-[#E8E4DD] mt-4 pt-3">
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] hover:text-[#B5552E] transition-colors"
      >
        {sources.length} connected source{sources.length === 1 ? '' : 's'}
        <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {expanded && (
        <div className="mt-2 divide-y divide-[#F3EDE6]">
          {sources.map(source => (
            <ConnectedSourceRow key={source.id} source={source} isHighVolume={isHighVolume} onChanged={onChanged} />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Connect your YouTube channel ────────────────────────────────────────────

function YouTubeConnectForm({ founderId, isHighVolume, sources, onConnected }: { founderId: string; isHighVolume: boolean; sources: ConnectedSource[]; onConnected: () => void }) {
  // Same "own content vs. a single mention" split as WebsiteConnectForm —
  // a founder's own channel is a wholesale feed, but a guest-episode
  // appearance on someone ELSE's channel isn't theirs to connect as a
  // feed. "episode" mode reuses the mention_article writer (same as
  // "I was featured somewhere" on websites): one original piece about
  // that appearance, with a link back to the episode.
  const [mode, setMode] = useState<'channel' | 'episode'>('channel')
  const [value, setValue] = useState('')
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [episodeDone, setEpisodeDone] = useState(false)

  // A YouTube link typed into Profile's research box, or one research
  // itself found while looking the founder up, shows up here pre-filled
  // once — no need to go find and retype a link Culo already has.
  useEffect(() => {
    const prefill = consumeConnectPrefill(founderId, 'youtube')
    if (prefill) setValue(prefill)
  }, [founderId])

  async function handleConnect() {
    if (!value.trim()) { setError('Paste a link first.'); return }
    setBusy(true)
    setError(null)
    try {
      const config = { channelId: await resolveChannelId(value) }
      const source = newConnectedSource(founderId, 'youtube', value.trim(), config)
      if (isHighVolume) source.dailyLimitOverride = HIGH_VOLUME_DAILY_LIMIT
      await connectedSourcesService.upsert(source)
      await scanSource(source)
      setValue('')
      onConnected()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect this channel.'
      setError(msg)
      logImportError(founderId, 'youtube', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  async function handleImportEpisode() {
    if (!value.trim()) { setError('Paste the episode link first.'); return }
    const founder = getFounder(founderId)
    if (!founder) { setError('Could not find your founder profile.'); return }
    setBusy(true)
    setError(null)
    setEpisodeDone(false)
    try {
      await importMentionArticle(founderId, founder.name, value.trim())
      setValue('')
      setEpisodeDone(true)
      onConnected()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not import this episode.'
      setError(msg)
      logImportError(founderId, 'episode', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-[#E8E4DD] p-6 h-full">
      <div className="flex items-center gap-4 mb-2">
        <SourceIcon platform="youtube" size="lg" />
        <p className="text-base font-semibold text-[#2D2A26]">Connect YouTube</p>
      </div>
      <p className="text-sm text-[#9CA3AF] mb-4">
        {mode === 'channel' ? 'Turn your YouTube videos into searchable blogs.' : "Been a guest on someone else's channel? Paste the episode link and we'll write an original piece about it, with a link back to the episode."}
      </p>
      <div className="flex gap-1 mb-3 bg-[#F8F5F0] rounded-lg p-1 w-fit">
        <button
          onClick={() => { setMode('channel'); setError(null); setEpisodeDone(false) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'channel' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          This is my channel
        </button>
        <button
          onClick={() => { setMode('episode'); setError(null) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'episode' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          I was featured — this is an episode
        </button>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={mode === 'channel' ? SOURCE_TYPE_HINTS.youtube : 'Paste the direct episode URL'}
          className="flex-1 px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
        />
        <button
          onClick={() => void (mode === 'channel' ? handleConnect() : handleImportEpisode())}
          className="px-4 py-2.5 rounded-lg bg-[#B5552E] text-white text-sm font-semibold hover:bg-[#9C4624] transition-colors shrink-0"
        >
          {busy ? (mode === 'channel' ? 'Connecting…' : 'Writing…') : (mode === 'channel' ? 'Connect channel' : 'Write this up')}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      {episodeDone && (
        <p className="text-xs text-[#5E6B4A] font-medium mt-2">
          Added as a draft below — review it, then publish whenever you're ready.
        </p>
      )}
      {mode === 'channel' && !isHighVolume && (
        <p className="text-[11px] text-[#9CA3AF] mt-2">
          Once these are in, tell the real story behind each one — what happened, what you learned — for visibility that actually means something.
        </p>
      )}
      {mode === 'channel' && <ConnectedSourcesSection sources={sources} isHighVolume={isHighVolume} onChanged={onConnected} />}
    </div>
  )
}

// ─── Connect your website ────────────────────────────────────────────────────

function WebsiteConnectForm({ founderId, isHighVolume, onConnected }: { founderId: string; isHighVolume: boolean; onConnected: () => void }) {
  // Two different things were sharing one form: a founder's OWN blog
  // (fine as a feed — it's their own writing, pulled in wholesale) and
  // "I was featured on someone else's blog" (a single article, usually on
  // a site the founder doesn't control and can't be expected to find an
  // RSS feed for). The feed-discovery flow below only really works for
  // the first case. "mention" mode is the real fix for the second: no
  // feed needed, and the result is a CULO-written piece ABOUT the
  // mention, never a copy of the source's own text — see mentionImport.ts.
  const [mode, setMode] = useState<'blog' | 'mention'>('mention')
  const [value, setValue] = useState('')
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<WebsiteFeedCandidate[]>([])
  const [mentionDone, setMentionDone] = useState(false)

  // A site link typed into Profile's research box, or one research itself
  // found while looking the founder up, is their own site — pre-fill it
  // here in "my own blog" mode, once, instead of making them retype it.
  useEffect(() => {
    const prefill = consumeConnectPrefill(founderId, 'website')
    if (prefill) { setValue(prefill); setMode('blog') }
  }, [founderId])

  async function connectWithFeedUrl(feedUrl: string, label: string) {
    const source = newConnectedSource(founderId, 'website-rss', label, { feedUrl })
    source.ownContent = true
    if (isHighVolume) source.dailyLimitOverride = HIGH_VOLUME_DAILY_LIMIT
    await connectedSourcesService.upsert(source)
    await scanSource(source)
    setValue('')
    setCandidates([])
    onConnected()
  }

  async function handleConnectBlog() {
    if (!value.trim()) { setError('Paste a link first.'); return }
    setBusy(true)
    setError(null)
    setCandidates([])
    try {
      // normalizeUrl prepends https:// to a bare domain ("www.example.com")
      // — confirmed real: a founder pasting exactly that (no protocol) hit
      // "That doesn't look like a valid URL" from the edge function's own
      // new URL() call, for the single most common way someone types a
      // website. Try auto-discovery first (paste the site itself, not
      // necessarily the exact feed URL) — falls back cleanly to treating
      // the input as a direct feed URL when it already is one.
      const result = await resolveWebsiteFeed(normalizeUrl(value))
      if (result.status === 'candidates') {
        if (result.candidates.length === 1) {
          await connectWithFeedUrl(result.candidates[0]!.feedUrl, result.candidates[0]!.title)
        } else {
          setCandidates(result.candidates)
        }
      } else {
        setError(result.message)
        logImportError(founderId, 'website-rss', result.message, value.trim())
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect this website.'
      setError(msg)
      logImportError(founderId, 'website-rss', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  async function handleImportMention() {
    if (!value.trim()) { setError('Paste the article link first.'); return }
    const founder = getFounder(founderId)
    if (!founder) { setError('Could not find your founder profile.'); return }
    setBusy(true)
    setError(null)
    setMentionDone(false)
    try {
      await importMentionArticle(founderId, founder.name, value.trim())
      setValue('')
      setMentionDone(true)
      onConnected()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not import this article.'
      setError(msg)
      logImportError(founderId, 'mention-article', msg, value.trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-[#E8E4DD] p-6">
      <div className="flex items-center gap-4 mb-2">
        <SourceIcon platform="website" size="lg" />
        <p className="text-base font-semibold text-[#2D2A26]">Connect your blogs</p>
      </div>
      <p className="text-sm text-[#9CA3AF] mb-4">
        Been featured on someone else's blog? Paste the article link and we'll write an original piece about
        it, with a link back to the original.
      </p>
      {mode === 'mention' && (
        <p className="text-xs text-[#9CA3AF] bg-[#F8F5F0] rounded-lg px-3 py-2 mb-3">
          Note: LinkedIn posts can't be imported this way — LinkedIn blocks us from reading the real page, so
          it only ever produces an empty placeholder. Copy the post text in yourself instead.
        </p>
      )}
      <div className="flex gap-1 mb-3 bg-[#F8F5F0] rounded-lg p-1 w-fit">
        <button
          onClick={() => { setMode('mention'); setError(null); setMentionDone(false) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'mention' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          I was featured somewhere
        </button>
        <button
          onClick={() => { setMode('blog'); setError(null); setCandidates([]) }}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${mode === 'blog' ? 'bg-white text-[#2D2A26] shadow-sm' : 'text-[#9CA3AF]'}`}
        >
          This is my own blog
        </button>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={mode === 'mention' ? 'Paste the direct article URL' : 'Paste your website URL'}
          className="flex-1 px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
        />
        <button
          onClick={() => void (mode === 'mention' ? handleImportMention() : handleConnectBlog())}
          className="px-4 py-2.5 rounded-lg bg-[#B5552E] text-white text-sm font-semibold hover:bg-[#9C4624] transition-colors shrink-0"
        >
          {busy ? (mode === 'mention' ? 'Writing…' : 'Connecting…') : (mode === 'mention' ? 'Write this up' : 'Connect website')}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      {mentionDone && (
        <p className="text-xs text-[#5E6B4A] font-medium mt-2">
          Added as a draft below — review it, then publish whenever you're ready.
        </p>
      )}
      {candidates.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <p className="text-xs text-[#9CA3AF]">Found {candidates.length} feeds on that site — which one?</p>
          {candidates.map(c => (
            <div key={c.feedUrl} className="flex items-center gap-2 border border-[#E8E4DD] rounded-lg px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#2D2A26] truncate">{c.title}</p>
                <p className="text-[10px] text-[#9CA3AF] truncate">{c.feedUrl} · {c.itemCount} items</p>
              </div>
              <button onClick={() => void connectWithFeedUrl(c.feedUrl, c.title)}
                className="text-[10px] font-semibold px-2.5 py-1 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors shrink-0">
                Use this
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ConnectedSourceRow({ source, isHighVolume, onChanged }: { source: ConnectedSource; isHighVolume: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  async function handleScan() {
    setBusy(true)
    setNotice(null)
    try {
      // A source connected before the allowlist was set (or before this
      // founder was added to it) won't have the override on it yet —
      // apply it here so re-scanning an already-connected channel benefits
      // too, not just brand-new connections.
      let target = source
      if (isHighVolume && source.dailyLimitOverride !== HIGH_VOLUME_DAILY_LIMIT) {
        target = { ...source, dailyLimitOverride: HIGH_VOLUME_DAILY_LIMIT }
        await connectedSourcesService.upsert(target)
      }
      const limitLabel = isHighVolume ? String(HIGH_VOLUME_DAILY_LIMIT) : '20'
      const result = await scanSource(target)
      if (result.dailyLimitReached) {
        setNotice(`You've added your videos for today — your next ${limitLabel} unlock tomorrow.`)
      } else if (result.imported === 0) {
        setNotice("You're all caught up — no new videos found.")
      } else if (result.moreAvailable) {
        setNotice(`Added ${result.imported} — your next ${limitLabel} unlock tomorrow.`)
      } else {
        setNotice(`Added ${result.imported} — you're all caught up!`)
      }
    } catch {
      // error state is persisted on the source itself and rendered below
    } finally {
      setBusy(false)
      onChanged()
    }
  }

  async function handleRemove() {
    // Confirmed real: unchecked before — same disconnect-then-reappear
    // gap as DashboardImportSourcesPage's identical handler.
    const result = await connectedSourcesService.delete(source.id)
    if (!result.success) setNotice(result.error ?? "Couldn't disconnect this source. Please try again.")
    onChanged()
  }

  async function handleTogglePause() {
    const result = await connectedSourcesService.upsert({ ...source, autoSyncPaused: !source.autoSyncPaused })
    if (!result.success) setNotice(result.error ?? "Couldn't update auto-sync. Please try again.")
    onChanged()
  }

  const awaitingReview = source.sourceType === 'podcast-rss'
    ? importedContentService.getAll().filter(i => i.connectedSourceId === source.id && i.status === 'draft').length
    : undefined

  return (
    <div className="flex items-center gap-3 py-3">
      {source.podcast?.artworkUrl && (
        <img src={source.podcast.artworkUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F3EDE6] text-[#6B7280]">
            {SOURCE_TYPE_LABELS[source.sourceType]}
          </span>
          <p className="text-sm font-medium text-[#2D2A26] truncate">{source.label}</p>
          {source.autoSyncPaused && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Paused</span>
          )}
        </div>
        <p className="text-xs text-[#9CA3AF] mt-1">
          {source.status === 'error' && source.lastError
            ? <span className="text-red-600">{source.lastError}</span>
            : notice
              ? <span className="text-[#5E6B4A] font-medium">{notice}</span>
              : source.lastScannedAt
                ? `Last scanned ${new Date(source.lastScannedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })} · ${source.discoveredCount} imported${awaitingReview ? ` · ${awaitingReview} awaiting review` : ''}`
                : 'Not scanned yet'}
        </p>
      </div>
      <Link
        to="/dashboard/profile?tab=content&contentSubTab=ready"
        className="text-xs font-semibold text-[#6B7280] hover:text-[#2D2A26] shrink-0"
      >
        View content
      </Link>
      <button
        onClick={() => void handleScan()}
        disabled={busy}
        className="text-xs font-semibold text-[#B5552E] hover:underline disabled:opacity-50 shrink-0"
      >
        {busy ? 'Scanning…' : 'Scan now'}
      </button>
      {source.sourceType === 'podcast-rss' && (
        <button
          onClick={() => void handleTogglePause()}
          className="text-xs font-semibold text-[#9CA3AF] hover:text-[#6B7280] shrink-0"
        >
          {source.autoSyncPaused ? 'Resume' : 'Pause'}
        </button>
      )}
      <button
        onClick={() => void handleRemove()}
        className="text-xs font-semibold text-[#9CA3AF] hover:text-red-600 shrink-0"
      >
        Remove
      </button>
    </div>
  )
}

// ─── Small display components ─────────────────────────────────────────────────

export function PlatformBadge({ platform }: { platform: string }) {
  return (
    <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${PLATFORM_COLORS[platform as keyof typeof PLATFORM_COLORS] ?? 'bg-[#F3EDE6] text-[#9CA3AF]'}`}>
      {PLATFORM_LABELS[platform as keyof typeof PLATFORM_LABELS] ?? platform}
    </span>
  )
}

function EmbedPreview({ content }: { content: ImportedContent }) {
  const canEmbed = EMBEDDABLE.has(content.sourcePlatform) && !!content.embedUrl
  if (canEmbed) {
    return (
      <div className="relative w-full rounded-lg overflow-hidden bg-black" style={{ paddingTop: '56.25%', touchAction: 'pan-y' }}>
        <iframe
          src={content.embedUrl}
          title={content.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 w-full h-full"
          style={{ touchAction: 'pan-y' }}
        />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[#F8F5F0] border border-[#E8E4DD]">
      <PlatformBadge platform={content.sourcePlatform} />
      <span className="text-xs text-[#6B7280] truncate flex-1">{content.originalUrl}</span>
      <a href={normalizeUrl(content.originalUrl)} target="_blank" rel="noopener noreferrer"
         className="text-xs text-[#B5552E] hover:underline shrink-0">
        View ↗
      </a>
    </div>
  )
}

// ─── Village Intelligence Preview ────────────────────────────────────────────

function VillageIntelligencePreview({ draft, onAddTopic, onRemoveTopic, onAddLocation, onAddFAQ, shapeTrigger }: {
  draft: ImportedContent
  onAddTopic: (t: string) => void
  onRemoveTopic: (t: string) => void
  onAddLocation: (l: string) => void
  onAddFAQ: (question: string, answer: string) => void
  shapeTrigger: number
}) {
  const [open, setOpen] = useState(false)
  const [intel, setIntel] = useState<VillageContentIntelligence | null>(null)
  const [analysing, setAnalysing] = useState(false)
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})
  const [savedFAQs, setSavedFAQs] = useState<Set<string>>(new Set())
  const [blogQaPairs, setBlogQaPairs] = useState<BlogQaPair[]>([])
  const [customQuestion, setCustomQuestion] = useState('')
  const [customAnswer, setCustomAnswer] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  // Runs analysis immediately rather than waiting for a manual "Analyse
  // Content" click — a founder opening the edit panel should see Village
  // Intelligence already filled in, not an empty section they have to know
  // to trigger themselves.
  useEffect(() => {
    let result = villageContentIntelligenceService.getByContent('imported', draft.id)
    if (!result) {
      result = villageContentIntelligenceService.analyse(importedContentToInput(draft))
      void villageContentIntelligenceService.upsert(result)
    }
    setIntel(result)
    setOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.id])

  const [shapingQa, setShapingQa] = useState(false)

  // "Shape these as Q&As" (under the Blog field) re-analyses the founder's
  // current Blog text, auto-adds every detected topic (founder un-ticks any
  // that don't fit rather than having to hunt for and click each one), and
  // asks the AI for real Q&A pairs inferred from the Blog/transcript text —
  // genuine reader questions the content implies, not a keyword-templated
  // question with a sentence bolted on as the "answer."
  // Shared by the "Shape these as Q&A" button (under the Blog field, via
  // shapeTrigger bumping) and the Village Intelligence panel's own "Re-
  // analyse Q&A" button below — previously only the former could ever run
  // this, so a founder re-analysing from the panel after editing the Blog
  // had no way to also refresh the Q&A without scrolling back down to a
  // different button.
  function runShapeQa() {
    const result = villageContentIntelligenceService.analyse(importedContentToInput(draft))
    void villageContentIntelligenceService.upsert(result)
    setIntel(result)
    setOpen(true)
    for (const t of [...result.primaryTopics, ...result.secondaryTopics]) onAddTopic(t)
    const combinedText = [draft.description, draft.transcriptText].filter(Boolean).join(' ')
    setShapingQa(true)
    const founder = getFounder(draft.founderId)
    // The founder's own Voice & Brand Brief — e.g. Shakas's asks to be
    // positioned as an authority on what she writes about while also
    // building Pretty Cool Marketing — passed through so Q&A generation
    // follows the same brief every other AI writer on this page already
    // respects, instead of being the one that ignores it.
    const positioningNote = [founder?.insightBrief, founder?.voiceBrief].filter(Boolean).join('\n\n') || undefined
    void extractFaqsAI({ title: draft.title, text: combinedText, founderName: founder?.name, positioningNote }).then(({ pairs }) => {
      setShapingQa(false)
      if (!pairs) return
      setBlogQaPairs(pairs)
      setAnswerDrafts(prev => {
        const next = { ...prev }
        pairs.forEach(p => { if (!savedFAQs.has(p.question)) next[p.question] = p.answer })
        return next
      })
    })
  }

  useEffect(() => {
    if (shapeTrigger === 0) return
    runShapeQa()
    requestAnimationFrame(() => containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeTrigger])

  function handleAnalyse() {
    setAnalysing(true)
    const input = importedContentToInput(draft)
    const result = villageContentIntelligenceService.analyse(input)
    void villageContentIntelligenceService.upsert(result)
    setIntel(result)
    setAnalysing(false)
    if (!open) setOpen(true)
  }

  const Chip = ({ label, color = 'bg-[#F3EDE6] text-[#6B7280]' }: { label: string; color?: string }) => (
    <span className={`text-[10px] px-2 py-0.5 rounded-full ${color}`}>{label}</span>
  )

  const Section = ({ title, items, color }: { title: string; items: string[]; color?: string }) =>
    items.length > 0 ? (
      <div className="mb-3">
        <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">{title}</p>
        <div className="flex flex-wrap gap-1.5">
          {items.map(item => <Chip key={item} label={item} color={color} />)}
        </div>
      </div>
    ) : null

  const AddableSection = ({ title, items, added, onAdd }: { title: string; items: string[]; added: string[]; onAdd: (v: string) => void }) =>
    items.length > 0 ? (
      <div className="mb-3">
        <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">{title} <span className="font-normal normal-case">— tap to add</span></p>
        <div className="flex flex-wrap gap-1.5">
          {items.map(item => {
            const isAdded = added.includes(item)
            return (
              <button key={item} type="button" onClick={() => onAdd(item)} disabled={isAdded}
                className={`text-[10px] px-2.5 py-1 rounded-full border transition-colors ${
                  isAdded
                    ? 'border-[#5E6B4A]/40 bg-[#5E6B4A]/10 text-[#5E6B4A] cursor-default'
                    : 'border-[#E8E4DD] text-[#6B7280] hover:border-[#B5552E] hover:text-[#B5552E]'
                }`}>
                {isAdded ? '✓ ' : '+ '}{item}
              </button>
            )
          })}
        </div>
      </div>
    ) : null

  // Used for topics — Shape already auto-added every detected one to
  // draft.topics, so the natural interaction here is "un-tick what doesn't
  // fit" rather than "click to add each one yourself."
  const ToggleSection = ({ title, items, added, onAdd, onRemove }: { title: string; items: string[]; added: string[]; onAdd: (v: string) => void; onRemove: (v: string) => void }) =>
    items.length > 0 ? (
      <div className="mb-3">
        <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">{title} <span className="font-normal normal-case">— tap to remove</span></p>
        <div className="flex flex-wrap gap-1.5">
          {items.map(item => {
            const isAdded = added.includes(item)
            return (
              <button key={item} type="button" onClick={() => isAdded ? onRemove(item) : onAdd(item)}
                className={`text-[10px] px-2.5 py-1 rounded-full border transition-colors ${
                  isAdded
                    ? 'border-[#5E6B4A]/40 bg-[#5E6B4A]/10 text-[#5E6B4A] hover:border-red-300 hover:text-red-500'
                    : 'border-[#E8E4DD] text-[#6B7280] hover:border-[#B5552E] hover:text-[#B5552E]'
                }`}>
                {isAdded ? '✓ ' : '+ '}{item}
              </button>
            )
          })}
        </div>
      </div>
    ) : null

  return (
    <div ref={containerRef} className="border-t border-[#E8E4DD] pt-4 mt-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="text-xs font-semibold text-[#2D2A26] flex items-center gap-1"
          >
            <span className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
            Village Intelligence
            {intel && <span className="font-normal text-[#9CA3AF] ml-1">— {intel.primaryTopics.length} topics{intel.intent ? ` · ${intel.intent}` : ''}</span>}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAnalyse}
            disabled={analysing}
            className="px-3 py-1.5 text-[10px] font-semibold border border-[#E8E4DD] text-[#6B7280] rounded-lg hover:border-[#B5552E] hover:text-[#B5552E] transition-colors disabled:opacity-50"
          >
            {analysing ? 'Analysing…' : intel ? 'Re-analyse topics' : 'Analyse Content'}
          </button>
          {/* Lets Q&A be refreshed right here too — before this, the only
              way to re-run it was the separate "Shape these as Q&A" button
              under the Blog field, which read as unrelated to this panel
              (confirmed live: a founder expected "Re-analyse" here to also
              cover the Q&A). */}
          <button
            type="button"
            onClick={runShapeQa}
            disabled={shapingQa}
            className="px-3 py-1.5 text-[10px] font-semibold border border-[#E8E4DD] text-[#6B7280] rounded-lg hover:border-[#B5552E] hover:text-[#B5552E] transition-colors disabled:opacity-50"
          >
            {shapingQa ? 'Re-analysing Q&A…' : 'Re-analyse Q&A'}
          </button>
        </div>
      </div>

      {open && intel && (
        <div className="bg-[#F8F5F0] rounded-lg p-4 mt-2 space-y-1">
          {/* Intent / Stage / Tone — omitted rather than shown blank when Village
              couldn't confidently classify the content */}
          {(intel.intent || intel.contentStage || intel.emotionalTone) && (
            <div className="flex flex-wrap gap-2 mb-3">
              {intel.intent && <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#B5552E]/15 text-[#B5552E]">{intel.intent}</span>}
              {intel.contentStage && <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#2D2A26]/10 text-[#2D2A26]">{intel.contentStage}</span>}
              {intel.emotionalTone && <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#D6A94D]/20 text-amber-700">{intel.emotionalTone}</span>}
            </div>
          )}

          <ToggleSection title="Primary Topics" items={intel.primaryTopics} added={draft.topics} onAdd={onAddTopic} onRemove={onRemoveTopic} />
          <ToggleSection title="Related Topics" items={intel.secondaryTopics} added={draft.topics} onAdd={onAddTopic} onRemove={onRemoveTopic} />
          <AddableSection title="Locations" items={intel.locations} added={draft.locations} onAdd={onAddLocation} />
          <Section title="Industries" items={intel.industries} />
          <Section title="People" items={intel.people} />
          <Section title="Businesses" items={intel.businesses} />
          {/* Noisy for most founders (keyword matches on words like "Make"
              fire for anyone, not just actual tool mentions) — kept only for
              Shakas, who always builds inside Canva regardless of what this
              particular piece of content happened to mention. */}
          {draft.founderId === SHAKAS_FOUNDER_ID && (
            <Section title="Software" items={Array.from(new Set(['Canva', ...intel.software]))} />
          )}

          {intel.lessons.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">Lessons</p>
              <ul className="space-y-1">
                {intel.lessons.slice(0, 3).map((l, i) => (
                  <li key={i} className="text-[10px] text-[#6B7280] leading-relaxed pl-2 border-l border-[#E8E4DD]">{l}</li>
                ))}
              </ul>
            </div>
          )}

          {intel.problems.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">Problems</p>
              <ul className="space-y-1">
                {intel.problems.slice(0, 2).map((p, i) => (
                  <li key={i} className="text-[10px] text-[#6B7280] leading-relaxed pl-2 border-l border-[#E8E4DD]">{p}</li>
                ))}
              </ul>
            </div>
          )}

          {intel.solutions.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">Solutions</p>
              <ul className="space-y-1">
                {intel.solutions.slice(0, 2).map((s, i) => (
                  <li key={i} className="text-[10px] text-[#6B7280] leading-relaxed pl-2 border-l border-[#E8E4DD]">{s}</li>
                ))}
              </ul>
            </div>
          )}

          {shapingQa && (
            <p className="text-[10px] text-[#9CA3AF] mb-3 flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full border-2 border-[#E8E4DD] border-t-[#B5552E] animate-spin shrink-0" aria-hidden="true" />
              Working out what your audience would actually ask…
            </p>
          )}

          {blogQaPairs.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">
                Questions this content answers
              </p>
              <p className="text-[10px] text-[#9CA3AF] mb-2 leading-relaxed">
                Pulled straight from what you wrote in the Blog — edit the answer if you like, then save. Only saved FAQs become public, and only once this story is published.
              </p>
              <ul className="space-y-2">
                {blogQaPairs.map((pair, i) => {
                  const isSaved = savedFAQs.has(pair.question)
                  return (
                    <li key={i} className="border border-[#E8E4DD] rounded-lg p-2.5 bg-white">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-medium text-[#2D2A26] flex-1">{pair.question}</span>
                        {isSaved ? (
                          <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full border shrink-0 border-[#5E6B4A]/40 bg-[#5E6B4A]/10 text-[#5E6B4A]">
                            ✓ Saved
                          </span>
                        ) : (
                          // For when Village Intelligence gets it wrong — too
                          // AI-sounding, off-base, or just not a question the
                          // founder wants to answer. Drops just this one
                          // suggestion; once they've cleared every one, the
                          // whole "Questions this content answers" box goes
                          // away with them (guarded by blogQaPairs.length above).
                          <button type="button"
                            onClick={() => setBlogQaPairs(prev => prev.filter((_, j) => j !== i))}
                            className="shrink-0 text-[9px] font-semibold text-[#9CA3AF] hover:text-red-500 px-1.5">
                            Remove
                          </button>
                        )}
                      </div>
                      {!isSaved && (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-start gap-1.5">
                            <textarea rows={2}
                              value={answerDrafts[pair.question] ?? pair.answer}
                              onChange={e => setAnswerDrafts(prev => ({ ...prev, [pair.question]: e.target.value }))}
                              placeholder="Write the answer…"
                              className="flex-1 px-2 py-1.5 text-[11px] border border-[#E8E4DD] rounded-md resize-none focus:outline-none focus:border-[#B5552E]" />
                            <DictationMicButton
                              size="sm"
                              value={answerDrafts[pair.question] ?? pair.answer}
                              onChange={v => setAnswerDrafts(prev => ({ ...prev, [pair.question]: v }))}
                            />
                          </div>
                          <button type="button"
                            disabled={!(answerDrafts[pair.question] ?? pair.answer).trim()}
                            onClick={() => { onAddFAQ(pair.question, (answerDrafts[pair.question] ?? pair.answer).trim()); setSavedFAQs(prev => new Set(prev).add(pair.question)) }}
                            className="self-end text-[9px] font-semibold px-2.5 py-1 rounded-md bg-[#2D2A26] text-white disabled:opacity-40">
                            Save FAQ
                          </button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>

              {/* Manual addition — for a question the founder wants to answer that
                  Shape didn't pick up, written entirely in their own words. */}
              <div className="border border-dashed border-[#E8E4DD] rounded-lg p-2.5 mt-2">
                <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wide mb-1.5">Add your own</p>
                <input type="text" value={customQuestion} onChange={e => setCustomQuestion(e.target.value)}
                  placeholder="A question you want to answer…"
                  className="w-full mb-1.5 px-2 py-1.5 text-[11px] border border-[#E8E4DD] rounded-md focus:outline-none focus:border-[#B5552E]" />
                <div className="flex items-start gap-1.5 mb-1.5">
                  <textarea rows={2} value={customAnswer} onChange={e => setCustomAnswer(e.target.value)}
                    placeholder="Your answer…"
                    className="flex-1 px-2 py-1.5 text-[11px] border border-[#E8E4DD] rounded-md resize-none focus:outline-none focus:border-[#B5552E]" />
                  <DictationMicButton size="sm" value={customAnswer} onChange={setCustomAnswer} />
                </div>
                <button type="button"
                  disabled={!customQuestion.trim() || !customAnswer.trim()}
                  onClick={() => {
                    onAddFAQ(customQuestion.trim(), customAnswer.trim())
                    setBlogQaPairs(prev => [...prev, { question: customQuestion.trim(), answer: customAnswer.trim() }])
                    setSavedFAQs(prev => new Set(prev).add(customQuestion.trim()))
                    setCustomQuestion(''); setCustomAnswer('')
                  }}
                  className="text-[9px] font-semibold px-2.5 py-1 rounded-md bg-[#2D2A26] text-white disabled:opacity-40">
                  Add FAQ
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {open && !intel && (
        <p className="text-xs text-[#9CA3AF] mt-2 px-1">Click "Analyse Content" to generate intelligence for this item.</p>
      )}
    </div>
  )
}

// ─── EditForm ─────────────────────────────────────────────────────────────────

interface EditFormProps {
  draft: ImportedContent
  onChange: (updated: ImportedContent) => void
  onSave: () => void
  onCancel: () => void
  canRewrite?: boolean
  // True when canRewrite is only true because of the self-serve Archive
  // Unlock allowance (not CAPO's own uncapped access) — tells
  // handleRewriteBlog to count this call against SELF_SERVE_REWRITE_CAP.
  isSelfServeRewrite?: boolean
  // True once a self-serve (non-CAPO) founder has used all
  // SELF_SERVE_REWRITE_CAP rewrites — shown instead of the button so the
  // cap doesn't just look like the feature silently vanished.
  selfServeRewriteCapReached?: boolean
  // Shakas's own account + CAPO staff only (see call site) — turns this
  // piece's own clip/transcript into a standalone search-answer article
  // (see generate-search-answer). Not a general founder feature yet.
  canSearchAnswer?: boolean
  // Shown right next to Save — on a long form the "Saved ✓" flash up near
  // the title (still there too) scrolls out of view the moment someone
  // hits Save down here, so it looked like nothing happened.
  savedFlash?: boolean
  // Disables both Save buttons while a save is in flight. Without this a
  // double-click (or clicking Save, then Save again before the first
  // request resolves) could publish the same item as two separate Story
  // rows — confirmed in production as triplicate "published" stories.
  saving?: boolean
}

export function EditForm({ draft, onChange, onSave, onCancel, canRewrite = false, isSelfServeRewrite = false, selfServeRewriteCapReached = false, canSearchAnswer = false, savedFlash = false, saving = false }: EditFormProps) {
  const { listening, toggle: toggleDictationBase } = useDictation()
  const [rewriting, setRewriting] = useState(false)
  const [rewriteError, setRewriteError] = useState<string | null>(null)
  const [blogBeforeRewrite, setBlogBeforeRewrite] = useState<string | null>(null)

  // Same idea as StoryEditor's Rewrite with AI — draws on this piece's own
  // real source (its caption/description, thumbnail, when it was posted,
  // which platform) rather than just rephrasing the current text back at
  // itself.
  async function handleRewriteBlog() {
    const founder = getFounder(draft.founderId)
    // No manual brief set — fall back to research (bio + confirmed claims),
    // plus a genuine CTA naming the founder's real business/audience. See
    // buildFallbackBrief. A real one (set in Import Content's Voice & Brand
    // Brief box) always wins.
    const fallback = buildFallbackBrief(founder)
    const voiceBrief = founder?.voiceBrief?.trim() || fallback.voiceBrief
    const insightBrief = founder?.insightBrief?.trim() || fallback.insightBrief
    if (!founder || !voiceBrief) {
      setRewriteError('Nothing to write your voice from yet — run research or add a bio first.')
      return
    }
    if (!draft.description?.trim()) {
      setRewriteError('Nothing to rewrite yet — write or dictate something first.')
      return
    }
    setRewriting(true)
    setRewriteError(null)
    // Previously had no try/catch at all — a thrown network error (dropped
    // connection, CORS hiccup, anything generateBlogFromVoiceBrief didn't
    // itself catch and turn into a {error} result) skipped straight past
    // setRewriting(false) and every error message below, so the button just
    // silently reverted to its resting state with nothing shown and the
    // Blog field untouched. Confirmed live as "says Rewriting, then just
    // stops." The finally block guarantees the button always comes back,
    // and the catch guarantees something is always shown when it fails.
    try {
      const result = await generateBlogFromVoiceBrief({
        voiceBrief,
        insightBrief,
        founderName: founder.name,
        caption: draft.description,
        imageUrls: [...(draft.imageUrls ?? []), ...(draft.thumbnailUrl ? [draft.thumbnailUrl] : [])],
        postedAt: draft.publishedAt,
        platform: draft.sourcePlatform,
      })
      if (result.error) {
        setRewriteError(result.error)
        return
      }
      // insufficient_source is the AI correctly declining to invent detail
      // that isn't actually there — a real, honest outcome, not a glitch. It
      // used to fall through to the same generic "Could not rewrite this"
      // message as an actual failure, which reads as "broken, try again" when
      // the real fix is to give it more to work with.
      if (result.blog?.status === 'insufficient_source' || !result.blog?.blog) {
        setRewriteError(
          result.blog?.note
            ? `Not enough to go on yet — ${result.blog.note} Add more detail to the caption, or fill in more of your Brand Brief.`
            : 'Not enough here yet to write something true and specific — add more detail to the caption, or fill in more of your Brand Brief.'
        )
        return
      }
      setBlogBeforeRewrite(draft.description ?? '')
      // One merged onChange rather than several sequential field() calls —
      // field() spreads {...draft, [key]: value} off the same closed-over
      // draft every time, so calling it repeatedly in a row doesn't
      // accumulate: only whichever call happens to land last actually
      // sticks, the same bug handleSearchAnswer below was already fixed for.
      // No real title yet (blank, or still the generic "Imported from X"
      // placeholder) — the AI's own generated title was being silently
      // discarded in this exact case, the same gap handleSearchAnswer below
      // already covers for its own rewrite. A real existing title is never
      // overwritten.
      const hasNoRealTitle = !draft.title?.trim() || /^Imported from /i.test(draft.title.trim())
      onChange({
        ...draft,
        title: hasNoRealTitle && result.blog.title ? result.blog.title : draft.title,
        description: normalizeBlogSpacing(result.blog.blog),
        // Marks this description as AI-written rather than raw source text —
        // see safeStoryBody in publishStory.ts, which won't let a
        // thirdPartyAuthored item's raw scraped text become a published
        // Story's body, but does allow it once it's actually been rewritten.
        descriptionRewrittenAt: new Date().toISOString(),
        // The AI's own subtitle is a genuine short summary distinct from the
        // full blog — without saving it too, Summary later falls back to
        // dumping the entire blog text in as "the summary" (see
        // buildStoryFromImport). Never overwrites one the founder already wrote.
        subtitle: result.blog.subtitle && !draft.subtitle?.trim() ? result.blog.subtitle : draft.subtitle,
        // Carry the AI's own real insight/questions onto the item itself so
        // Village Intelligence's Re-analyse can use them (see
        // runAnalysis/importedContentToInput) instead of re-deriving a
        // weaker version from scratch with keyword heuristics — otherwise
        // this real understanding the rewrite just produced gets discarded.
        aiInsight: result.blog.insight ?? draft.aiInsight,
        aiPrimaryQuestion: result.blog.primaryQuestion ?? draft.aiPrimaryQuestion,
        aiQuestions: result.blog.questions?.length ? result.blog.questions : draft.aiQuestions,
      })
      // Counts this call against SELF_SERVE_REWRITE_CAP — only when access
      // came from the self-serve Archive Unlock allowance, not CAPO's own
      // uncapped canUseRewrite access.
      if (isSelfServeRewrite) {
        await updateFounder({ ...founder, selfServeRewriteCount: (founder.selfServeRewriteCount ?? 0) + 1 })
      }
      // Re-run Village Intelligence immediately so Re-analyse's output is
      // already using the above the moment the rewrite lands, the same way
      // Rewrite as a Culo Article already does — a founder shouldn't have
      // to know to click Re-analyse themselves after this.
      setShapeTrigger(t => t + 1)
    } catch (err) {
      setRewriteError(err instanceof Error ? err.message : 'Rewrite failed unexpectedly — please try again.')
    } finally {
      setRewriting(false)
    }
  }

  function handleUndoRewrite() {
    if (blogBeforeRewrite === null) return
    field('description', blogBeforeRewrite)
    field('descriptionRewrittenAt', undefined)
    setBlogBeforeRewrite(null)
  }

  // Turns this clip/transcript into a standalone search-answer article —
  // see generate-search-answer's prompt. Title and Blog get replaced with
  // the generated headline/article; the primary + related questions and
  // SEO suggestions are shown alongside rather than silently stored
  // anywhere, since there's no dedicated field for them yet on
  // ImportedContent — staff carry the SEO fields over to the Story by hand
  // when they publish it.
  const [searchAnswering, setSearchAnswering] = useState(false)
  const [searchAnswerError, setSearchAnswerError] = useState<string | null>(null)
  const [searchAnswerResult, setSearchAnswerResult] = useState<GeneratedSearchAnswer | null>(null)
  async function handleSearchAnswer() {
    const sourceText = draft.transcriptText?.trim() || draft.description?.trim() || draft.diaryNote?.trim()
    if (!sourceText) {
      setSearchAnswerError('Nothing to work from yet — this needs a transcript, caption or diary note first.')
      return
    }
    const founder = getFounder(draft.founderId)
    setSearchAnswering(true)
    setSearchAnswerError(null)
    setSearchAnswerResult(null)
    // Same silent-failure gap as handleRewriteBlog had — no try/catch meant
    // a thrown error (network blip, anything not already normalised to
    // {error}) skipped setSearchAnswering(false) and every message below,
    // so the button just reverted with nothing shown. See handleRewriteBlog
    // for the confirmed live report this pattern caused.
    try {
      const { result, error } = await generateSearchAnswerArticle({
        founderName: founder?.name ?? 'Shakas Designer',
        sourceText,
        platform: draft.sourcePlatform,
        voiceBrief: founder?.voiceBrief,
        insightBrief: founder?.insightBrief,
        usedQuestions: founder?.usedSearchQuestions ?? [],
        usedThemes: founder?.usedArticleThemes ?? [],
      })
      if (error) { setSearchAnswerError(error); return }
      if (!result || result.status !== 'ready' || !result.article) {
        setSearchAnswerError(
          result?.status === 'no_unused_question'
            ? `Every angle this clip supports has already been used — ${result.note ?? 'try another clip.'}`
            : result?.note
              ? `Not enough to answer a real question yet — ${result.note}`
              : 'Not enough here yet to answer a real search question.'
        )
        return
      }
      setSearchAnswerResult(result)
      // Every field() call reads a full {...draft, key: value} snapshot off
      // the SAME stale `draft` closure — calling it several times in a row
      // doesn't accumulate, each call just overwrites the last with its own
      // copy of the old draft. Title and Blog were silently reverting to
      // their pre-rewrite values because of exactly this: only whichever
      // field() call happened to apply last actually stuck. Building one
      // merged object and committing it in a single onChange fixes that.
      const resultTopics = [result.primaryTopic, ...(result.secondaryTopics ?? [])].filter((t): t is string => !!t)
      const isPlaceholderTitle = /^Imported from /i.test(draft.title.trim())
      const preservedOriginalTitle = !isPlaceholderTitle && draft.title.trim() ? draft.title.trim() : undefined
      onChange({
        ...draft,
        title: result.headline || draft.title,
        // The original post's own title (when it was a real one, not the
        // generic "Imported from X" placeholder) moves to Subtitle instead
        // of being thrown away — the new headline takes its spot in Title.
        subtitle: preservedOriginalTitle ?? draft.subtitle,
        description: normalizeBlogSpacing(result.article),
        // See handleRewriteBlog's identical marker and safeStoryBody in
        // publishStory.ts.
        descriptionRewrittenAt: new Date().toISOString(),
        topics: resultTopics.length > 0 ? Array.from(new Set([...draft.topics, ...resultTopics])) : draft.topics,
      })
      if (resultTopics.length > 0) {
        setTopicsText(t => [...new Set([...parseList(t), ...resultTopics])].join(', '))
      }
      // Village Intelligence used to need a manual Re-analyse click after a
      // rewrite this size — the content just changed completely, so there's
      // no reason to wait for someone to notice and trigger it themselves.
      // Same mechanism "Shape these as Q&A" already uses.
      setShapeTrigger(t => t + 1)
      // Rotation only actually works if these lists grow — the prompt alone
      // can't enforce "never repeat" without the caller feeding back what's
      // already been used. Both updates merged into one updateFounder call,
      // not two separate ones off the same founder closure — two sequential
      // calls would each spread from the same stale founder snapshot, so
      // only whichever one lands last would actually stick (the same bug
      // fixed elsewhere in this file for field()/onChange).
      if (founder && (result.primaryQuestion || result.coreArgument)) {
        void updateFounder({
          ...founder,
          usedSearchQuestions: result.primaryQuestion
            ? [...(founder.usedSearchQuestions ?? []), result.primaryQuestion]
            : founder.usedSearchQuestions,
          usedArticleThemes: result.coreArgument
            ? [...(founder.usedArticleThemes ?? []), result.coreArgument]
            : founder.usedArticleThemes,
        })
      }
    } catch (err) {
      setSearchAnswerError(err instanceof Error ? err.message : 'Rewrite failed unexpectedly — please try again.')
    } finally {
      setSearchAnswering(false)
    }
  }

  // Rewrite for My Audience — sibling to Rewrite as a Culo Article above,
  // but answers a real question THIS founder's own target audience would
  // search, instead of CULO's fixed Topic Bank — see
  // generate-audience-answer and StoryEditor's identical handler. Needs a
  // real Business record with a real targetAudience set.
  const [audienceAnswering, setAudienceAnswering] = useState(false)
  const [audienceAnswerError, setAudienceAnswerError] = useState<string | null>(null)
  async function handleAudienceAnswer() {
    const sourceText = draft.transcriptText?.trim() || draft.description?.trim() || draft.diaryNote?.trim()
    if (!sourceText) {
      setAudienceAnswerError('Nothing to work from yet — this needs a transcript, caption or diary note first.')
      return
    }
    const founder = getFounder(draft.founderId)
    const business = getBusinesses({ founderId: draft.founderId })[0]
    // A real business is still required (this exists to market one to its
    // audience), but Target Audience itself is a nice-to-have, not a hard
    // requirement — generate-audience-answer can work it out itself from
    // the business description + Voice/Insight Brief when it's missing.
    if (!business) {
      setAudienceAnswerError('No business set up for this founder yet — add one first (Profile → Businesses).')
      return
    }
    const fallback = buildFallbackBrief(founder)
    setAudienceAnswering(true)
    setAudienceAnswerError(null)
    try {
      const { result, error } = await generateAudienceAnswerArticle({
        founderName: founder?.name ?? business.name,
        sourceText,
        platform: draft.sourcePlatform,
        voiceBrief: founder?.voiceBrief?.trim() || fallback.voiceBrief,
        insightBrief: founder?.insightBrief?.trim() || fallback.insightBrief,
        businessName: business.name,
        businessDescription: business.tagline || business.description,
        targetAudience: business.targetAudience,
        businessWebsite: business.website,
        usedQuestions: founder?.usedAudienceQuestions ?? [],
        usedThemes: founder?.usedAudienceThemes ?? [],
      })
      if (error) { setAudienceAnswerError(error); return }
      if (!result || result.status !== 'ready' || !result.article) {
        setAudienceAnswerError(
          result?.note
            ? `Not enough to answer a real audience question yet — ${result.note}`
            : 'Not enough here yet to answer a real audience question.'
        )
        return
      }
      const isPlaceholderTitle = /^Imported from /i.test(draft.title.trim())
      const preservedOriginalTitle = !isPlaceholderTitle && draft.title.trim() ? draft.title.trim() : undefined
      onChange({
        ...draft,
        title: result.headline || draft.title,
        subtitle: preservedOriginalTitle ?? draft.subtitle,
        description: normalizeBlogSpacing(result.article),
        descriptionRewrittenAt: new Date().toISOString(),
      })
      setShapeTrigger(t => t + 1)
      if (founder && (result.primaryQuestion || result.coreArgument)) {
        void updateFounder({
          ...founder,
          usedAudienceQuestions: result.primaryQuestion
            ? [...(founder.usedAudienceQuestions ?? []), result.primaryQuestion]
            : founder.usedAudienceQuestions,
          usedAudienceThemes: result.coreArgument
            ? [...(founder.usedAudienceThemes ?? []), result.coreArgument]
            : founder.usedAudienceThemes,
        })
      }
    } catch (err) {
      setAudienceAnswerError(err instanceof Error ? err.message : 'Rewrite failed unexpectedly — please try again.')
    } finally {
      setAudienceAnswering(false)
    }
  }

  // Dictation — the browser's own free, local speech-to-text (Web Speech
  // API), no server call and no AI spend. Talk through the story and it
  // transcribes straight into Blog; a founder can clean it up or run it
  // through Rewrite/Shape afterward.
  function toggleDictation() {
    toggleDictationBase(
      () => draft.description ?? '',
      text => onChange({ ...draft, description: text }),
      () => alert("Dictation isn't supported in this browser — try Chrome, Edge or Safari.")
    )
  }
  // Content imported with a real blog/caption already written (a blog import,
  // or Canva text pulled off a slide) has enough to shape into Q&A straight
  // away — no reason to make a founder find and click the button themselves
  // when there's already something worth analysing. Anything shorter than a
  // couple of sentences starts closed, same as before.
  const [shapeTrigger, setShapeTrigger] = useState(() => (draft.description ?? '').trim().split(/\s+/).filter(Boolean).length > 20 ? 1 : 0)
  // Raw text, not derived from draft.topics.join(', ') on every keystroke —
  // typing a trailing comma (about to start the next item) was getting
  // immediately stripped back out because parseList().filter(Boolean) drops
  // the empty segment after it, and the input's value snapped straight back
  // to the rejoined array. Only the array is kept in sync as the founder
  // types; the raw text stays exactly what they typed.
  const [topicsText, setTopicsText] = useState(() => draft.topics.join(', '))

  function field<K extends keyof ImportedContent>(key: K, value: ImportedContent[K]) {
    onChange({ ...draft, [key]: value })
  }

  // Lets a piece be tagged to one of the founder's own Village businesses
  // right here, instead of only being settable indirectly (CULO auto-
  // detecting it from story text) or not at all for anything not yet
  // published as a Story — see Business tab's "Appears On" section, which
  // can only show content once it's already tagged, never tag it itself.
  const founderBusinesses = getBusinesses({ founderId: draft.founderId })

  // A blank Blog box — or one that's just the platform's own raw, often
  // unfinished description (cut off mid-sentence with "...") — is a missed
  // SEO/GEO opportunity, so it's enhanced once with real supporting context
  // (rule-based, no API cost) instead of requiring a click. Runs once per
  // item (guarded by diaryGeneratedAt) so it never clobbers what a founder
  // writes afterwards.
  useEffect(() => {
    if (!draft.diaryGeneratedAt) {
      const result = enrichImportedContent(draft)
      // No real transcript or platform caption to draw from — the diary
      // note in this case is pure template filler ("X — a video from
      // YouTube.", a bare founder name, a generic CTA), not a genuine
      // enrichment. Confirmed real: that filler is long enough to clear
      // hasRealCaption's 150-char floor, so it was silently marking
      // caption-less imports "ready to publish" with confident-looking
      // junk instead of leaving them correctly in Needs More Value for a
      // human to actually write something. Leave Blog blank instead —
      // still mark diaryGeneratedAt so this doesn't retry every time the
      // item is opened.
      if (!result.hasRealLead) {
        onChange({ ...draft, diaryGeneratedAt: new Date().toISOString() })
        return
      }
      const bullets = result.keyMoments.length > 0
        ? `\n\nKey moments:\n${result.keyMoments.map(m => `- ${m}`).join('\n')}`
        : ''
      onChange({ ...draft, description: `${result.diaryNote}${bullets}`, diaryGeneratedAt: new Date().toISOString() })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.id])

  function parseList(raw: string): string[] {
    return raw.split(',').map(s => s.trim()).filter(Boolean)
  }

  function addTopic(t: string) {
    if (!draft.topics.includes(t)) onChange({ ...draft, topics: [...draft.topics, t] })
  }

  function removeTopic(t: string) {
    onChange({ ...draft, topics: draft.topics.filter(existing => existing !== t) })
  }

  function addLocation(l: string) {
    if (!draft.locations.includes(l)) onChange({ ...draft, locations: [...draft.locations, l] })
  }

  function addFAQ(question: string, answer: string) {
    const founder = getFounder(draft.founderId)
    if (!founder) return
    // Tagged to the story this piece publishes as (once it exists) so it only
    // shows on that story's page, not every story this founder has ever
    // published — FAQs shaped from one post's content aren't about the rest.
    const faq: FAQ = {
      id: crypto.randomUUID(), question, answer, topicIds: [], expertiseIds: [],
      relatedStoryIds: draft.relatedStoryId ? [draft.relatedStoryId] : [],
      relatedIdeaIds: [],
    }
    void updateFounder({ ...founder, faqs: [...(founder.faqs ?? []), faq] })
  }

  const INPUT = 'w-full px-3 py-2 text-sm border border-[#E8E4DD] rounded-lg focus:outline-none focus:border-[#B5552E]'
  const TEXTAREA = `${INPUT} resize-none`
  const SELECT = `${INPUT} bg-white`

  return (
    <div className="bg-white rounded-xl border border-[#E8E4DD] p-5">

      {/* Platform + URL + View — the real published story once one exists,
          otherwise a live preview so it's viewable before ever publishing. */}
      <div className="flex items-center gap-2 mb-5">
        <PlatformBadge platform={draft.sourcePlatform} />
        {draft.originalUrl && <span className="text-xs text-[#9CA3AF] truncate">{draft.originalUrl}</span>}
        <a
          href={draft.relatedStoryId ? `/stories/${getStory(draft.relatedStoryId)?.slug ?? ''}` : `/dashboard/preview/${draft.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto shrink-0 text-xs font-semibold text-[#B5552E] hover:underline"
        >
          {draft.relatedStoryId ? 'View published story →' : 'Preview →'}
        </a>
        <button onClick={onSave} disabled={saving}
          className="shrink-0 px-4 py-2 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-50 disabled:cursor-wait transition-colors">
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
        {savedFlash && <span className="shrink-0 text-xs font-semibold text-[#5E6B4A]">Saved ✓</span>}
      </div>

      {/* Only ever landscape in this view now — one less decision to make
          here; a genuine vertical Reel still renders correctly wherever
          it's actually published, this is just the editor's own preview. */}

      {/* Embed preview */}
      <div className="mb-5">
        <EmbedPreview content={draft} />
      </div>

      {/* Title + Subtitle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Title</label>
          <input type="text" value={draft.title}
            onChange={e => field('title', e.target.value)}
            className={INPUT} placeholder="Title for this imported piece" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Subtitle</label>
          <input type="text" value={draft.subtitle ?? ''}
            onChange={e => field('subtitle', e.target.value || undefined)}
            className={INPUT} placeholder="A short line under the title — optional" />
        </div>
      </div>

      {/* Blog */}
      <div className="mb-4">
        <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Blog</label>
        <textarea value={draft.description ?? ''}
          onChange={e => field('description', e.target.value || undefined)}
          rows={6} className={TEXTAREA} placeholder="Tell us about your experience with this — what happened, what you learned, why it's worth sharing." />
      </div>

      {/* Dictate straight into Blog (free, local Web Speech API — no
          server call, no AI spend), and Shape as Q&A right here next to
          it — only once there's actually something in Blog worth shaping,
          not before. */}
      <div className="mb-4 flex flex-col items-center gap-3 py-2">
        <p className="text-xs font-semibold text-[#6B7280]">
          {listening ? (
            <span className="inline-flex items-center gap-1.5 text-red-600">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              Recording…
            </span>
          ) : 'Say your story to be shaped as your blog'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDictation}
            title={listening ? 'Recording — click to stop' : 'Dictate your story — speaks straight into the Blog field'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
              listening ? 'bg-red-500 text-white animate-pulse' : 'bg-[#2D2A26] text-white hover:bg-[#1a1815]'
            }`}
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" />
              <path d="M19 11a1 1 0 10-2 0 5 5 0 01-10 0 1 1 0 10-2 0 7 7 0 006 6.93V20H9a1 1 0 100 2h6a1 1 0 100-2h-2v-2.07A7 7 0 0019 11z" />
            </svg>
          </button>
          {canRewrite && (
            <button
              type="button"
              onClick={() => void handleRewriteBlog()}
              disabled={rewriting}
              className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#FBF1EB] text-[#B5552E] hover:bg-[#B5552E]/10 disabled:opacity-50 transition-colors"
            >
              {rewriting ? 'Rewriting…' : '✨ Rewrite with CULO — Voice Brief'}
            </button>
          )}
          {!canRewrite && selfServeRewriteCapReached && (
            <span className="text-xs text-[#9CA3AF]">
              You've used all {SELF_SERVE_REWRITE_CAP} of your free Rewrite with CULO uses — contact us for more.
            </span>
          )}
          {blogBeforeRewrite !== null && (
            <button
              type="button"
              onClick={handleUndoRewrite}
              className="text-xs font-semibold px-3 py-2 rounded-lg text-[#6B7280] bg-[#F3EDE6] hover:bg-[#E8E4DD] transition-colors"
            >
              ↺ Undo rewrite
            </button>
          )}
          {canSearchAnswer && (
            <button
              type="button"
              onClick={() => void handleSearchAnswer()}
              disabled={searchAnswering}
              className="text-sm font-bold px-5 py-3 rounded-xl bg-[#2D2A26] text-white hover:bg-[#1a1815] disabled:opacity-50 transition-colors"
            >
              {searchAnswering ? 'Writing…' : '🔍 Rewrite with CULO — Search Answer'}
            </button>
          )}
          {canRewrite && (
            <button
              type="button"
              onClick={() => void handleAudienceAnswer()}
              disabled={audienceAnswering}
              className="text-sm font-bold px-5 py-3 rounded-xl bg-[#2D2A26] text-white hover:bg-[#1a1815] disabled:opacity-50 transition-colors"
            >
              {audienceAnswering ? 'Writing…' : '🎯 Rewrite with CULO — My Audience'}
            </button>
          )}
        </div>
        {rewriteError && <p className="text-xs text-red-600">{rewriteError}</p>}
        {searchAnswerError && <p className="text-xs text-red-600">{searchAnswerError}</p>}
        {audienceAnswerError && <p className="text-xs text-red-600">{audienceAnswerError}</p>}
        {searchAnswerResult && (
          <div className="rounded-xl border border-[#E8E4DD] bg-[#FBF8F4] px-4 py-3 text-xs text-[#4B4845] space-y-1.5">
            <p><span className="font-semibold text-[#2D2A26]">Primary question:</span> {searchAnswerResult.primaryQuestion}</p>
            {!!searchAnswerResult.relatedQuestions?.length && (
              <p><span className="font-semibold text-[#2D2A26]">Related:</span> {searchAnswerResult.relatedQuestions.join(' · ')}</p>
            )}
            <p><span className="font-semibold text-[#2D2A26]">Topics:</span> {[searchAnswerResult.primaryTopic, ...(searchAnswerResult.secondaryTopics ?? [])].filter(Boolean).join(' · ')}</p>
            <p><span className="font-semibold text-[#2D2A26]">SEO title:</span> {searchAnswerResult.seoTitle}</p>
            <p><span className="font-semibold text-[#2D2A26]">Meta description:</span> {searchAnswerResult.seoDescription}</p>
            <p><span className="font-semibold text-[#2D2A26]">Slug:</span> {searchAnswerResult.slug}</p>
            <p><span className="font-semibold text-[#2D2A26]">Source used:</span> {searchAnswerResult.sourceUsed}</p>
            <p className={searchAnswerResult.culoRelevant ? 'text-[#5E6B4A] font-semibold' : 'text-[#9CA3AF]'}>
              {searchAnswerResult.culoRelevant ? '✓ Ties back to CULO' : 'No forced CULO tie-in — left out on purpose'}
            </p>
          </div>
        )}
        {listening && <span className="text-xs text-red-500 font-medium">Listening…</span>}
        {(draft.description ?? '').trim().length > 0 && (
          <button type="button" onClick={() => setShapeTrigger(t => t + 1)}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#B5552E] rounded-lg hover:bg-[#9C4624] transition-colors">
            Shape these as Q&A to boost your online presence
          </button>
        )}
      </div>

      {/* Video — its own section, not the Thumbnail field. A video was
          previously only visible because it got stuffed into thumbnailUrl
          (with no real cover image), which just looked like a video sitting
          in the wrong place instead of a proper Video field. */}
      {draft.reelVideoUrl && (
        <div className="mb-4">
          <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Video</label>
          {/* One landscape view, not two — MediaUpload's own preview (in
              landscape via aspect="wide") is the only video shown here,
              with Replace/Remove built in, instead of a duplicate raw
              <video> tag above it. */}
          <MediaUpload
            value={draft.reelVideoUrl}
            onChange={v => field('reelVideoUrl', v || undefined)}
            accept="video"
            label="Replace video"
            aspect="wide"
            uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId, usageType: 'reel-preview' }}
          />
        </div>
      )}

      {/* Thumbnail stacked above Extra Media, not side by side — the
          thumbnail is the cover photo for the whole piece, so it gets more
          visual weight (and a bigger upload target) than a small column
          ever gave it; Extra Media follows underneath, same as it would
          read in the published story itself. */}
      <div className="mb-4 border-t border-[#E8E4DD] pt-4 flex flex-col gap-5">
        <div className="max-w-md">
          <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Thumbnail</label>
          {/* wide-contain, not wide — the whole cover photo stays visible
              instead of being cropped to fill the box, and MediaUpload's
              own preview is the only one shown (no separate duplicate). */}
          <MediaUpload
            value={draft.thumbnailUrl}
            onChange={v => field('thumbnailUrl', v || undefined)}
            label="Upload thumbnail"
            aspect="wide-contain"
            uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId }}
          />
          <p className="text-[10px] text-[#9CA3AF] mt-1.5 mb-1">Or use the thumbnail from the original source:</p>
          <input type="url" value={draft.thumbnailUrl ?? ''}
            onChange={e => field('thumbnailUrl', e.target.value || undefined)}
            className={INPUT} placeholder="https://..." />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#2D2A26] mb-1">Extra Media</p>
          <p className="text-xs text-[#9CA3AF] mb-3">Add extra photos, a carousel, or another reel/video to go with this piece.</p>

        {(draft.imageUrls ?? []).length > 0 && (
          <div className="flex flex-col gap-1.5 mb-2">
            {(draft.imageUrls ?? []).map((url, i) => (
              <div key={i} className="flex items-center gap-2 bg-[#F8F5F0] rounded-lg border border-[#E8E4DD] p-2 min-w-0">
                <img src={url} alt="" className="w-9 h-9 rounded object-cover shrink-0 bg-[#F3EDE6]" />
                <a href={url} target="_blank" rel="noopener noreferrer" title={url}
                  className="text-xs text-[#9CA3AF] hover:text-[#B5552E] hover:underline truncate min-w-0 flex-1">{url}</a>
                <button
                  onClick={() => field('imageUrls', (draft.imageUrls ?? []).filter((_, j) => j !== i))}
                  className="shrink-0 text-xs text-[#9CA3AF] hover:text-red-500 px-1">✕</button>
              </div>
            ))}
          </div>
        )}
        {(draft.additionalVideoUrls ?? []).length > 0 && (
          <div className="flex flex-col gap-1.5 mt-3 mb-2">
            {(draft.additionalVideoUrls ?? []).map((url, i) => {
              const thumb = youtubeThumbnailUrl(url)
              return (
                <div key={i} className="flex items-center gap-2 bg-[#F8F5F0] rounded-lg border border-[#E8E4DD] p-2 min-w-0">
                  {thumb ? (
                    <img src={thumb} alt="" className="w-9 h-9 rounded object-cover shrink-0 bg-[#F3EDE6]" />
                  ) : (
                    // No hosted thumbnail for an uploaded video file — the
                    // muted clip itself, showing its first frame, stands in
                    // for one instead of a bare URL box.
                    <video src={url} muted preload="metadata" className="w-9 h-9 rounded object-cover shrink-0 bg-black" />
                  )}
                  <input
                    type="url"
                    value={url}
                    title={url}
                    onChange={e => {
                      const next = [...(draft.additionalVideoUrls ?? [])]
                      next[i] = e.target.value
                      field('additionalVideoUrls', next)
                    }}
                    className={INPUT + ' flex-1 min-w-0 truncate'}
                    placeholder={`Video ${i + 1} URL`}
                  />
                  <button
                    onClick={() => field('additionalVideoUrls', (draft.additionalVideoUrls ?? []).filter((_, j) => j !== i))}
                    className="shrink-0 text-xs text-[#9CA3AF] hover:text-red-500 px-2">✕</button>
                </div>
              )
            })}
          </div>
        )}
        <div className="mt-3 flex flex-col gap-2">
          <button
            onClick={() => field('additionalVideoUrls', [...(draft.additionalVideoUrls ?? []), ''])}
            className="text-xs text-[#B5552E] hover:underline text-left w-fit">
            + Add another reel/video (by URL)
          </button>
          {/* One dropzone for both — a mixed batch (a carousel plus a video
              clip) used to need two separate uploaders; each file now routes
              itself to the right field by its own type. */}
          <MediaUpload
            onChange={v => field(
              inferKindFromUrl(v) === 'video' ? 'additionalVideoUrls' : 'imageUrls',
              inferKindFromUrl(v) === 'video'
                ? [...(draft.additionalVideoUrls ?? []).filter(Boolean), v]
                : [...(draft.imageUrls ?? []), v],
            )}
            onChangeMultiple={urls => {
              const videos = urls.filter(u => inferKindFromUrl(u) === 'video')
              const images = urls.filter(u => inferKindFromUrl(u) !== 'video')
              if (videos.length > 0) field('additionalVideoUrls', [...(draft.additionalVideoUrls ?? []).filter(Boolean), ...videos])
              if (images.length > 0) field('imageUrls', [...(draft.imageUrls ?? []), ...images])
            }}
            multiple
            accept="media"
            label="Add photos or a video"
            aspect="auto"
            uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId, usageType: 'carousel-slide' }}
          />
        </div>
        </div>
      </div>

      {/* ── Village Intelligence Preview ───────────────────────────────────── */}
      {/* Used to be gated behind shapeTrigger > 0, which only starts truthy
          when the item already has 20+ words of description at mount time —
          for anything shorter, the whole panel (including its own Re-analyse
          button and the Q&A shaping output) simply never rendered until
          something else happened to bump shapeTrigger first. Confirmed live
          as the Re-analyse button missing from the Advanced Edit popup.
          VillageIntelligencePreview already runs its own analysis on mount
          regardless of shapeTrigger, so there's no real reason to hide it —
          always render it, the same in both this page's own editor and
          Advanced Edit. */}
      <VillageIntelligencePreview key={draft.transcriptImportedAt ?? 'no-transcript'} draft={draft} onAddTopic={addTopic} onRemoveTopic={removeTopic} onAddLocation={addLocation} onAddFAQ={addFAQ} shapeTrigger={shapeTrigger} />

      {/* ── Publishing fields ──────────────────────────────────────────────── */}
      <div className="border-t border-[#E8E4DD] pt-5 mt-4">

        {/* Topics — Locations is no longer a manual field here: Village
            Intelligence detects it from the content itself (see the
            "Locations" AddableSection above), so there's nothing for a
            founder to type or get wrong. */}
        <div className="grid grid-cols-1 gap-4 mb-4">
          <div>
            <label className="block text-xs font-semibold text-[#2D2A26] mb-1">
              Topics <span className="font-normal text-[#9CA3AF]">comma-separated</span>
            </label>
            <input type="text" value={topicsText}
              onChange={e => { setTopicsText(e.target.value); field('topics', parseList(e.target.value)) }}
              className={INPUT} placeholder="e.g. marketing, content, strategy" />
          </div>
        </div>

        {/* Status — Publish is what actually controls visibility, so there's
            no separate Visibility field here to fall out of sync with it. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-xs font-semibold text-[#2D2A26] mb-1">Status</label>
            <select value={draft.status}
              onChange={e => field('status', e.target.value as ImportedContentStatus)}
              className={SELECT}>
              {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {founderBusinesses.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-[#2D2A26] mb-1">
                Business <span className="font-normal text-[#9CA3AF]">optional</span>
              </label>
              <select value={draft.businessId ?? ''}
                onChange={e => field('businessId', e.target.value || undefined)}
                className={SELECT}>
                <option value="">No business — just me</option>
                {founderBusinesses.map(b => <option key={b.id} value={b.id}>{b.name || 'Untitled business'}</option>)}
              </select>
            </div>
          ) : draft.sourcePlatform !== 'canva' ? (
            <div className="flex flex-col justify-end">
              <CreateWithCuloCTA variant="button" label="Create with CULO Creatives exclusively in Canva" />
            </div>
          ) : null}
        </div>
        {founderBusinesses.length > 0 && draft.sourcePlatform !== 'canva' && (
          <div className="flex justify-end mb-6 -mt-3">
            <CreateWithCuloCTA variant="button" label="Create with CULO Creatives exclusively in Canva" />
          </div>
        )}

        {/* Save / Cancel */}
        <div className="flex items-center gap-3">
          <button onClick={onSave} disabled={saving}
            className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-50 disabled:cursor-wait transition-colors">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
          <button onClick={onCancel}
            className="px-4 py-2.5 text-sm text-[#6B7280] hover:text-[#2D2A26] transition-colors">
            Cancel
          </button>
          {savedFlash && <span className="text-sm font-semibold text-[#5E6B4A]">Saved ✓</span>}
        </div>
      </div>
    </div>
  )
}

// ─── Saved content row ────────────────────────────────────────────────────────

// An item is ready to quick-publish once it's no longer just the auto-generated
// placeholder — i.e. a founder (or a connector's auto-analysis) has actually
// given it real content, not "we don't know anything about this yet."
export function isReadyToPublish(item: ImportedContent): boolean {
  return item.title.trim().length > 0 && item.title !== `Imported from ${PLATFORM_LABELS[item.sourcePlatform]}`
}

// Distinct from isReadyToPublish (title only) — this checks whether the
// founder's own source actually gave this item real caption/description
// text, before any enrichment or AI rewrite touches it. Instagram Stories
// come in with no caption at all (structurally, not a data gap) while
// feed Posts almost always have one; this is what separates the two in
// the Instagram sub-filter and what the one-click "auto-publish captioned"
// action uses to decide what's safe to publish untouched.
// Confirmed real, two rounds: first just a caption that's a pile of
// @mentions/#hashtags with no real substance ("@chloetheunicorn
// @irissource @vico85170"); then explicitly widened further — a genuine,
// real one- or two-line caption ("Batching so fucking fast / The
// internet won't know what hit it") is still too thin to count as an
// article body, even though every word of it is real. Strips tags first
// (so a caption that's ONLY handles doesn't get credit for their
// length), then requires real substance well beyond a line or two —
// applies across the board, not just the obvious junk case.
const MIN_REAL_CAPTION_LENGTH = 150

export function hasRealCaption(item: ImportedContent): boolean {
  const text = (item.description ?? '').trim()
  if (!text) return false
  const withoutTags = text.replace(/[@#]\S+/g, '').trim()
  return withoutTags.length >= MIN_REAL_CAPTION_LENGTH
}

// A genuinely higher bar than hasRealCaption — that one only proves a
// caption exists at all (150 chars, barely more than a tweet); this is
// "does this actually read as a real article," not just "is this not
// empty." Confirmed real: a founder's free 10 all individually passed
// hasRealCaption yet every single one was thin — the highest-ranked
// available pieces (see rankForUnlock) can still fail this bar, which is
// exactly the case this gates: publishing blocked, not just discouraged,
// for a free-tier founder specifically — once unlocked, Write My Story by
// Culo is the actual fix, not a block.
const MIN_PUBLISH_ARTICLE_LENGTH = 400

export function isSubstantialArticle(item: ImportedContent): boolean {
  const text = (item.description ?? '').trim()
  if (!text) return false
  const withoutTags = text.replace(/[@#]\S+/g, '').trim()
  return withoutTags.length >= MIN_PUBLISH_ARTICLE_LENGTH
}

export function SavedRow({
  item,
  checked,
  onToggleCheck,
  onAdvancedEdit,
  onDelete,
  onStatusChange,
  publishing = false,
  archiveUnlocked = false,
}: {
  item: ImportedContent
  checked: boolean
  onToggleCheck: () => void
  onAdvancedEdit: () => void
  onDelete: () => void
  onStatusChange: (status: ImportedContentStatus) => void
  // True while a publish triggered elsewhere (this row, or the bulk
  // publish button) is still in flight for this item — see
  // DashboardProfilePage's publishingIds guard. Disables the status
  // control so a second trigger can't race the first.
  publishing?: boolean
  // Once unlocked, thin content isn't blocked at publish time — Write My
  // Story by Culo (self-serve, once per item) is the actual fix at that
  // point, not a wall stopping them from publishing at all.
  archiveUnlocked?: boolean
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [thinBlocked, setThinBlocked] = useState(false)
  const ready = isReadyToPublish(item)
  const publishedStory = item.relatedStoryId ? getStory(item.relatedStoryId) : undefined

  const statusColors: Record<ImportedContentStatus, string> = {
    draft:     'bg-[#F3EDE6] text-[#9CA3AF]',
    published: 'bg-[#5E6B4A]/10 text-[#5E6B4A]',
    featured:  'bg-[#3E6E92]/15 text-[#3E6E92]',
    archived:  'bg-[#F3EDE6] text-[#6B7280]',
  }

  return (
    <div className="flex items-center gap-4 px-5 py-5">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggleCheck}
        className="shrink-0 w-4 h-4 accent-[#B5552E]"
        aria-label={`Select "${item.title}"`}
      />
      {/* Real external source wins when there is one. Once a real Story
          exists (relatedStoryId), that's the accurate thing to show —
          otherwise, an in-memory preview (no external link to point to at
          all, e.g. a raw Instagram archive file with no post URL). */}
      {(() => {
        const viewHref = item.originalUrl
          ? normalizeUrl(item.originalUrl)
          : publishedStory ? `/stories/${publishedStory.slug}` : `/dashboard/preview/${item.id}`
        const isExternal = !!item.originalUrl
        const linkProps = isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {}
        return (
          <>
            <a
              href={viewHref}
              {...linkProps}
              title={isExternal ? 'Open original' : 'Preview'}
              className="shrink-0 w-24 h-16 rounded-lg overflow-hidden bg-[#F3EDE6] flex items-center justify-center hover:opacity-80 transition-opacity"
            >
              {item.thumbnailUrl ? (
                <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <span className="text-[#C4BDB4]">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14M4 6h16M4 6a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2H4z" />
                  </svg>
                </span>
              )}
            </a>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <PlatformBadge platform={item.sourcePlatform} />
                <a href={viewHref} {...linkProps}
                  className="text-base font-semibold text-[#2D2A26] truncate hover:text-[#B5552E] transition-colors">
                  {item.title}{item.flaggedForReview && (
                    <span className="text-amber-600" title={item.flagReason ?? 'Flagged for review — excluded from bulk actions'}>*</span>
                  )}
                </a>
                {!item.relatedStoryId && !ready && (
                  <span className="text-[10px] text-amber-600 shrink-0">needs a title before it can publish</span>
                )}
                {item.flaggedForReview && (
                  <span
                    className="text-[10px] text-amber-600 shrink-0"
                    title={item.flagReason ?? 'Flagged for review'}
                  >
                    needs review — excluded from bulk actions
                  </span>
                )}
              </div>

              <p className="text-xs text-[#6B7280] mt-0.5 line-clamp-2 max-w-xl">
                {item.description || <span className="text-[#C4BDB4] italic">No description yet.</span>}
              </p>
            </div>
          </>
        )
      })()}
      <select
        value={item.status}
        disabled={publishing}
        onChange={e => {
          const next = e.target.value as ImportedContentStatus
          const goingLive = (next === 'published' || next === 'featured')
            && item.status !== 'published' && item.status !== 'featured'
          if (goingLive && !archiveUnlocked && !isSubstantialArticle(item)) {
            setThinBlocked(true)
            return
          }
          if (goingLive && !window.confirm('Publish this to the live Village site? It will be publicly visible immediately.')) return
          onStatusChange(next)
        }}
        className={`text-sm font-medium px-4 py-2.5 rounded-lg border-0 focus:outline-none cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-wait ${statusColors[item.status]}`}
      >
        {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {thinBlocked && (
        <div className="bg-[#FBF1EB] border border-[#B5552E]/30 rounded-lg px-3 py-2 text-xs text-[#2D2A26] flex items-center gap-2 shrink-0">
          <span>This is still too thin to publish as a real article.</span>
          <button onClick={() => { setThinBlocked(false); onAdvancedEdit() }} className="font-semibold text-[#B5552E] hover:underline">
            Write more
          </button>
          <span className="text-[#9CA3AF]">or</span>
          <Link to="/dashboard/archive-found" className="font-semibold text-[#B5552E] hover:underline">
            Unlock — Rewrite with CULO →
          </Link>
          <button onClick={() => setThinBlocked(false)} className="text-[#9CA3AF] hover:text-[#6B7280]" aria-label="Dismiss">✕</button>
        </div>
      )}
      <div className="flex items-center gap-2 shrink-0">
        {item.relatedStoryId && (
          publishedStory ? (
            <Link to={`/stories/${publishedStory.slug}`} target="_blank" rel="noopener noreferrer"
              className="text-sm font-medium text-[#5E6B4A] bg-[#5E6B4A]/10 px-4 py-2.5 rounded-lg hover:bg-[#5E6B4A]/20 transition-colors">
              ✓ View published story →
            </Link>
          ) : (
            <span className="text-sm font-medium text-[#5E6B4A] bg-[#5E6B4A]/10 px-4 py-2.5 rounded-lg">
              ✓ Story published
            </span>
          )
        )}
        <button onClick={onAdvancedEdit}
          className="text-sm font-medium text-[#6B7280] bg-[#F3EDE6] px-4 py-2.5 rounded-lg hover:text-[#B5552E] hover:bg-[#FBF1EB] transition-colors">
          Edit your story
        </button>
        {confirmDelete ? (
          <>
            <button onClick={onDelete} className="text-sm font-semibold text-white bg-red-500 px-4 py-2.5 rounded-lg hover:bg-red-600 transition-colors">Confirm</button>
            <button onClick={() => setConfirmDelete(false)} className="text-sm font-medium text-[#6B7280] bg-[#F3EDE6] px-4 py-2.5 rounded-lg hover:bg-[#E8E4DD] transition-colors">Cancel</button>
          </>
        ) : (
          <button onClick={() => setConfirmDelete(true)}
            className="text-sm font-medium text-[#9CA3AF] bg-[#F3EDE6] px-4 py-2.5 rounded-lg hover:text-red-500 hover:bg-red-50 transition-colors">
            Delete
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export function DashboardImportContentPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const founderId = getCurrentFounderId(user) ?? 'dev-user'
  const isHighVolume = HIGH_VOLUME_IMPORT_EMAILS.includes(user?.email?.trim().toLowerCase() ?? '')
  const canUseVoiceRewrite = canUseRewrite(user?.role) || VOICE_REWRITE_EMAILS.includes(user?.email?.trim().toLowerCase() ?? '')
  const founder = getFounder(founderId)
  // Shakas's own account, logged into her own dashboard, or any CAPO staff
  // member managing content on her behalf — not a general founder feature
  // yet, so it's gated by exact email/slug rather than the broader rewrite
  // permission above.
  const canSearchAnswer = founder?.slug === 'shakas-designer'
    || user?.email?.trim().toLowerCase() === 'support@prettycoolmarketing.com'
    || hasAnyCapoAccess(user?.role)

  // Ported from DashboardWelcomePage: research runs in the background after
  // /join/setup without this page having any reason to re-render on its
  // own — this just forces a fresh read of founder.onboardingStatus every
  // couple seconds while it's actually running, so "Culo is writing your
  // first bio…" below clears itself once it's done instead of staying
  // stuck until some unrelated action happens to re-render the page.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (founder?.onboardingStatus !== 'researching') return
    const interval = setInterval(() => setTick(t => t + 1), 2500)
    return () => clearInterval(interval)
  }, [founder?.onboardingStatus])

  // Same single Voice & Brand Brief box as Profile → Expertise (see
  // BrandBriefEditor) — placed next to the import cards too, since a
  // founder filling this in right before importing gets their very first
  // imports rewritten in their actual voice immediately, rather than
  // having to go find this on a separate tab afterward.
  const [voiceBriefDraft, setVoiceBriefDraft] = useState(() => founder?.voiceBrief)

  const [draft, setDraft]       = useState<ImportedContent | null>(null)
  const [sources, setSources]   = useState<ConnectedSource[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState(false)
  const [advancedSaving, setAdvancedSaving] = useState(false)
  // Set the moment any connector below reports a successful import — swaps
  // in a "go review it" prompt instead of also duplicating the full list of
  // everything ever imported here (that list lives in Profile → Content now).
  const [justImportedCount, setJustImportedCount] = useState<number | null>(null)
  const instagramCardRef = useRef<HTMLDivElement>(null)

  function reportImported(count: number) {
    setJustImportedCount(count)
  }

  function loadSources() {
    setSources(connectedSourcesService.getAll({ founderId }))
  }

  useEffect(() => { loadSources() }, [founderId])

  // Deep link from Profile → Content ("?edit=<id>") — opens straight into
  // advance edit instead of making the founder find the item themselves.
  const [searchParams] = useSearchParams()
  useEffect(() => {
    const editId = searchParams.get('edit')
    if (!editId) return
    const item = importedContentService.get(editId)
    if (!item) return
    setDraft(item)
  }, [searchParams])

  // This is now the default landing spot for /dashboard (merged with the
  // old Welcome page — Welcome and Import used to be two separate nav
  // items/boxes, now one). Ported straight from DashboardWelcomePage: a
  // staff-only account (no founder record of their own) used to land on
  // Welcome and get bounced to Training instead of seeing a founder-facing
  // pitch that has nothing to do with their job — same redirect needed
  // here now that this page is the landing spot. Below every hook, so it
  // never changes the hook order between renders.
  if (!founder && user && user.role !== 'founder') {
    return <Navigate to="/dashboard/village/training" replace />
  }
  // Save keeps the editor open — it used to close it and navigate away, so
  // a founder shaping Q&As or fixing up a caption had to reopen the deep
  // link and re-find their place after every single save. It now only
  // closes on an explicit Cancel/X, which sends them back to the list.
  async function handleSave() {
    if (!draft || advancedSaving) return
    setAdvancedSaving(true)
    setSaveError(null)
    try {
    // Status here used to just get saved onto ImportedContent directly —
    // flipping it to Published never built a Story, so it showed live in
    // this editor while nothing actually existed on the public site.
    let itemToSave = draft
    const goingLive = draft.status === 'published' || draft.status === 'featured'
    if (goingLive) {
      if (!founder) {
        setSaveError('Your profile hasn\'t finished loading yet — try again in a moment.')
        return
      }
      if (draft.relatedStoryId) {
        const existing = getStory(draft.relatedStoryId)
        if (existing) await updateStory({ ...existing, status: draft.status })
      } else if (isReadyToPublish(draft)) {
        const story = buildStoryFromImport(draft, founder)
        story.status = draft.status
        const result = await publishStoryCore(story)
        if (!result.success) {
          setSaveError(result.error ?? 'Could not publish. Please try again.')
          return
        }
        itemToSave = { ...draft, relatedStoryId: story.id }
      } else {
        setSaveError('Give this a real title before publishing it.')
        return
      }
    } else if (draft.relatedStoryId) {
      const existing = getStory(draft.relatedStoryId)
      if (existing && existing.status !== draft.status) {
        await updateStory({ ...existing, status: draft.status })
      }
    }
    const result = await importedContentService.upsert(itemToSave)
    if (!result.success) {
      setSaveError(result.error ?? 'Save failed. Please try again.')
      return
    }
    // Village should do the work first — analyse on every save, not just once
    // published, so the review screen always has fresh suggestions to show.
    const input = importedContentToInput(itemToSave)
    const intel = villageContentIntelligenceService.analyse(input)
    void villageContentIntelligenceService.upsert(intel)
    // Already published from this import? Push the edit through to the live
    // story too — otherwise "Edit your story" silently only touches the
    // import record and the founder's edit never actually shows up.
    if (itemToSave.relatedStoryId) await syncImportEditsToStory(itemToSave)
    if (itemToSave !== draft) setDraft(itemToSave)
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 2000)
    } finally {
      setAdvancedSaving(false)
    }
  }

  function handleCancel() {
    setDraft(null)
    setSavedFlash(false)
    navigate('/dashboard/profile?tab=content')
  }

  // Previously required founder.archiveUnlocked (paid) — opened up to every
  // founder, paid or not, per direct product direction (2026-11-04): the
  // SELF_SERVE_REWRITE_CAP below is still the real cost control.
  const selfServeRewriteAllowed = !draft?.descriptionRewrittenAt
    && (founder?.selfServeRewriteCount ?? 0) < SELF_SERVE_REWRITE_CAP

  return (
    <div className={`p-8 ${draft ? 'max-w-4xl' : 'max-w-[1600px]'}`} style={{ fontFamily: "'DM Sans', sans-serif" }}>

      {/* Welcome + the Creatives waitlist prompt moved to Profile →
          Overview — every signup lands there first now (see
          JoinConfirmPage), so that's where a founder understands what to
          do and answers the waitlist question, before ever reaching
          Import. */}

      {/* The one visible sign research is actually running — a founder
          landing here straight from /join/setup used to see nothing at
          all while runOnboardingResearch worked in the background (the
          tick re-render above existed, but nothing on screen ever read
          it). A running counter, same idea as the claim page's simple
          "checking…" state, so this doesn't read as "did my link even
          submit?" for up to a minute. Clears itself the moment
          onboardingStatus moves on, via the same poll. */}
      {founder?.onboardingStatus === 'researching' && (
        <div className="flex items-center gap-3 bg-[#FBF1EB] border border-[#B5552E]/30 rounded-xl px-5 py-4 mb-8">
          <svg className="w-5 h-5 text-[#B5552E] animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <div>
            <p className="text-sm font-semibold text-[#2D2A26]">
              {tick < 2 ? 'Finding your public profiles…'
                : tick < 5 ? 'Reading what you\'ve already said…'
                : tick < 10 ? 'Writing your first bio and article…'
                : 'Almost done — polishing it up…'}
            </p>
            <p className="text-xs text-[#9CA3AF] mt-0.5">Usually takes under a minute ({tick * 2.5 | 0}s so far)</p>
          </div>
        </div>
      )}

      {/* Real numbers only, straight from this founder's own sources/imports —
          no invented storage quota or "of N available" ceiling. Hidden
          entirely until there's at least one connected source — a fresh
          founder with nothing imported yet doesn't need three boxes of
          zeroes/"Never" before they've done anything. Hidden on mobile
          entirely now too — connecting sources itself moved to desktop-
          only there (see the mobile notice right below the heading), so
          stats about sources already connected are moot on a phone. */}
      {!draft && sources.length > 0 && (() => {
        const itemsImported = importedContentService.getAll({ founderId }).length
        const lastScan = sources.reduce<string | undefined>((latest, s) => {
          if (!s.lastScannedAt) return latest
          return !latest || s.lastScannedAt > latest ? s.lastScannedAt : latest
        }, undefined)
        return (
          <div className="hidden md:grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <div>
                <p className="text-xs text-[#9CA3AF]">Sources connected</p>
                <p className="text-2xl font-bold text-[#2D2A26]">{sources.length}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-[#FBF1EB] text-[#B5552E] flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.9A5.5 5.5 0 0117.9 8.5 4.5 4.5 0 0117 16H7z" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 12v6m0-6l-2.5 2.5M12 12l2.5 2.5" /></svg>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <div>
                <p className="text-xs text-[#9CA3AF]">Pieces brought in</p>
                <p className="text-2xl font-bold text-[#2D2A26]">{itemsImported}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-[#5E6B4A]/10 text-[#5E6B4A] flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <div>
                <p className="text-xs text-[#9CA3AF]">Last checked</p>
                <p className="text-2xl font-bold text-[#2D2A26]">
                  {lastScan ? new Date(lastScan).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : 'Never'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5M4.5 9a7.5 7.5 0 0113-4.5L20 7M19.5 15a7.5 7.5 0 01-13 4.5L4 17" /></svg>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Just-imported prompt — the full list of everything imported lives in
          Profile → Content now, not duplicated here. This page is purely
          "bring things in." */}
      {justImportedCount !== null && (
        <div className="mb-6 flex items-center justify-between gap-4 bg-[#5E6B4A]/10 border border-[#5E6B4A]/20 rounded-xl px-5 py-4">
          <p className="text-sm text-[#5E6B4A] font-medium">
            {justImportedCount} {justImportedCount === 1 ? 'item' : 'items'} imported. Review and publish it from Content.
          </p>
          <Link
            to={(() => {
              const totalCount = importedContentService.getAll({ founderId }).length
              // Also sends an already-unlocked founder back here once their
              // archive has grown past the tier they actually paid for —
              // previously they'd sail straight through to Content forever
              // on whatever tier they unlocked first, however much more
              // they imported afterward. See needsArchiveUpgrade.
              const needsUpgrade = needsArchiveUpgrade(founder, totalCount)
              return (!founder?.archiveUnlocked && totalCount > ARCHIVE_UNLOCK_FREE_COUNT) || needsUpgrade
                ? '/dashboard/archive-found'
                : '/dashboard/profile?tab=content&contentSubTab=ready'
            })()}
            className="shrink-0 px-4 py-2 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#9C4624] transition-colors"
          >
            Go to Content →
          </Link>
        </div>
      )}

      {/* Connect a channel or feed */}
      {!draft && (
        <div>
          {/* Voice & Insight Briefs moved to Profile → Expertise — this used
              to be the first thing a founder saw before they could import
              anything, when it's genuinely optional now (research/CAPO
              rewrites/caption imports already do most of that work). An
              optional add-on shouldn't sit in front of the actual import
              action. */}
          <p className="text-xl font-bold text-[#2D2A26] mb-3">Republish your content as web articles for structured discovery</p>

          {/* Used to hide this entire grid on mobile behind an "Open Culo
              on desktop" notice, on the theory that Instagram's connect
              button needed a desktop-style OAuth popup to return to Culo
              reliably. InstagramArchiveImportCard has never actually used
              OAuth — it's a manual ZIP-upload flow — so that reasoning
              didn't apply, and it was blocking YouTube/podcast/website
              import on mobile too for no real reason. Removed; the grid
              below now renders (single column) on mobile as well. */}

          {/* A real 2-column grid with each card explicitly placed by row,
              not two independent flex columns — flex columns have no idea
              how tall the other column's cards are, so a taller YouTube
              card (more copy) than Instagram Archive left every card below
              it out of step no matter how much margin got added by hand.
              Placing cards by grid row means row 1's height is driven by
              whichever of YouTube/Instagram is taller, row 2 by whichever
              of Podcast/Blog is taller, and so on — top edges always align. */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6 items-stretch">
            <div className="lg:col-start-1 lg:row-start-1">
              <YouTubeConnectForm
                founderId={founderId}
                isHighVolume={isHighVolume}
                sources={sources.filter(s => s.sourceType === 'youtube')}
                onConnected={() => { loadSources(); reportImported(1) }}
              />
            </div>

            <div ref={instagramCardRef} className="lg:col-start-2 lg:row-start-1">
              <InstagramArchiveImportCard
                founderId={founderId}
                onImported={count => reportImported(count)}
              />
            </div>

            <div className="lg:col-start-1 lg:row-start-2">
              <PodcastConnectPanel
                founderId={founderId}
                isHighVolume={isHighVolume}
                sources={sources.filter(s => s.sourceType === 'podcast-rss')}
                onConnected={() => { loadSources(); reportImported(1) }}
              />
            </div>

            <div className="lg:col-start-2 lg:row-start-2">
              <WebsiteConnectForm
                founderId={founderId}
                isHighVolume={isHighVolume}
                onConnected={() => { loadSources(); reportImported(1) }}
              />
            </div>

            <div className="lg:col-start-1 lg:row-start-3">
              <SnapchatArchiveImportCard
                founderId={founderId}
                onImported={count => reportImported(count)}
              />
            </div>

            {/* Writing/pasting a Brand Brief costs nothing (plain text,
                no AI call) — only actually using it to Rewrite with AI
                costs real spend, and that's already gated/capped
                separately (see EditForm's canRewrite + SELF_SERVE_REWRITE_
                CAP). No reason to lock this entry itself behind Archive
                Unlock too — every founder can set their voice here, same
                paste/upload/answer-questions flow as before. */}
            <div className="lg:col-start-2 lg:row-start-3">
              <BrandBriefEditor
                value={voiceBriefDraft}
                updatedAt={founder?.voiceBriefUpdatedAt}
                founderName={founder?.name}
                onChange={v => {
                  setVoiceBriefDraft(v)
                  const now = new Date().toISOString()
                  const live = getFounder(founderId)
                  if (live) void updateFounder({ ...live, voiceBrief: v, voiceBriefUpdatedAt: now, insightBrief: v, insightBriefUpdatedAt: now })
                }}
              />
            </div>
          </div>

          {saveError && <p className="text-xs text-red-600 font-medium mt-4">{saveError}</p>}

          {/* The one way to reach the raw, platform-filtered imported list —
              no separate sidebar entry for it (having two spots to get to
              the same list was confusing), just this link, right at the
              bottom of the page where content actually comes in. Opens
              straight to Ready to Publish — what's actually actionable —
              not the raw list itself. */}
          <div className="mt-6 pt-6 pb-6 border-t border-[#E8E4DD]">
            <Link to="/dashboard/profile?tab=content&contentSubTab=ready" className="hidden md:inline text-2xl font-bold text-[#B5552E] hover:underline">
              View everything you've imported so far
            </Link>
            {/* That Content tab (ready to publish / needs more value /
                published, under the Create with Culo Creative box) is a
                dense table built for desktop — on mobile, point to desktop
                instead of linking into it. */}
            <p className="md:hidden text-center text-xl font-bold text-[#9CA3AF]">
              See content on your computer
            </p>
          </div>

          {/* The rest of the old Welcome page, folded in here — everything
              already edited/published, and the Culo Creatives pitch (still
              the only other thing there is to do while Creatives isn't
              live yet). Both links unchanged from Welcome, just relocated. */}
          <div className="flex flex-col sm:flex-row gap-3 pb-10">
            <Link
              to="/dashboard/profile?tab=content&contentSubTab=published"
              className="flex justify-center sm:inline-flex text-base font-semibold px-6 py-5 rounded-xl bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors w-full sm:w-auto"
            >
              Manage articles
            </Link>
            <Link
              to="/dashboard/creatives"
              className="flex justify-center sm:inline-flex text-base font-semibold px-6 py-5 rounded-xl bg-[#B5552E] text-white hover:bg-[#9C4624] transition-colors w-full sm:w-auto"
            >
              Edit your raw footage with Culo Creatives
            </Link>
          </div>
        </div>
      )}

      {/* Advanced edit — inline, using the same width the page's connector
          cards would otherwise take up, instead of a narrow drawer floating
          over a dimmed, mostly-empty desktop. */}
      {draft && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-[#2D2A26]">Advanced edit</p>
              {savedFlash && <span className="text-xs font-semibold text-[#5E6B4A]">Saved ✓</span>}
            </div>
            <button
              onClick={handleCancel}
              aria-label="Close"
              className="text-[#9CA3AF] hover:text-[#2D2A26] transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {saveError && (
            <p className="text-sm text-red-600 font-medium mb-2">{saveError}</p>
          )}
          <EditForm
            draft={draft}
            onChange={setDraft}
            onSave={() => void handleSave()}
            onCancel={handleCancel}
            // Every founder gets self-serve Rewrite now, not just CAPO or
            // paid/unlocked ones — capped to once per item
            // (descriptionRewrittenAt already marks "has this ever been
            // through a rewrite," reused here rather than a new field) AND
            // to SELF_SERVE_REWRITE_CAP total per founder, which is the
            // real cost control now that it's no longer gated by payment.
            canRewrite={canUseVoiceRewrite || selfServeRewriteAllowed}
            isSelfServeRewrite={!canUseVoiceRewrite && selfServeRewriteAllowed}
            selfServeRewriteCapReached={!canUseVoiceRewrite && !draft?.descriptionRewrittenAt && (founder?.selfServeRewriteCount ?? 0) >= SELF_SERVE_REWRITE_CAP}
            canSearchAnswer={canSearchAnswer}
            savedFlash={savedFlash}
            saving={advancedSaving}
          />
        </div>
      )}

    </div>
  )
}
