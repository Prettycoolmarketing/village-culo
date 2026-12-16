import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useDictation } from '../../hooks/useDictation'
import { updateStory, deleteStory, uniqueStorySlug } from '../../services/stories'
import { villageContentIntelligenceService, storyToInput } from '../../services/villageIntelligence'
import { syncIdeasFromStory, refreshAuthorityScores } from '../../services/ideaSync'
import { getBusinesses } from '../../services/businesses'
import { getFounder, updateFounder } from '../../services/founders'
import { generateBlogFromVoiceBrief, extractFaqsAI, generateSearchAnswerArticle, generateAudienceAnswerArticle, type GeneratedSearchAnswer } from '../../services/blogWriter'
import { importedContentService } from '../../services/importedContent'
import { fallbackSummary } from '../../services/publishStory'
import { MediaUpload, inferKindFromUrl } from '../ui/MediaUpload'
import { ReelContent } from '../ui/ReelContent'
import { ConfirmButton } from '../ui/ConfirmButton'
import { AppearsOnPanel } from './AppearsOnPanel'
import { FAQEditor } from './FAQEditor'
import { getStoryAppearsOn } from '../../utils/appearsOn'
import { topics as allTopics } from '../../data/topics'
import { normalizeBlogSpacing } from '../../utils/blogFormatting'
import { buildFallbackBrief } from '../../utils/voiceBriefFallback'
import { SELF_SERVE_REWRITE_CAP } from '../../config/archiveUnlock'
import type { Story, ContentType, Topic, FAQ } from '../../types'

// A deliberately simple story editor — title, summary, the content itself,
// topics, ideas, CTA, and whether it's visible. Everything else the old
// standalone Stories page had (Intelligence stats, readability score, a
// separate SEO preview, a read-only Relationships panel) was either
// automatic already or rarely touched, so it's not here — one place to
// actually edit a story, not a dashboard about the story.

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors'

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-[#6B7280] mb-1">{label}</label>
      {hint && <p className="text-xs text-[#9CA3AF] mb-1">{hint}</p>}
      {children}
    </div>
  )
}

// Content types this editor can actually detect on its own from what's
// filled in — anything else already on a story (youtube-video, podcast,
// talking-head, social-post…) came from how it was imported and is left
// untouched; this editor never offered a way to set those manually anyway.
const AUTO_CONTENT_TYPES: ContentType[] = ['blog', 'reel', 'carousel']
const REEL_ALIAS_TYPES: ContentType[] = ['reel', 'youtube-video', 'talking-head', 'social-post']

function deriveContentTypes(d: Story): ContentType[] {
  const preserved = d.contentTypes.filter(ct => !AUTO_CONTENT_TYPES.includes(ct))
  const hasReelAlias = preserved.some(ct => REEL_ALIAS_TYPES.includes(ct))
  const auto: ContentType[] = []
  if (d.blog?.trim()) auto.push('blog')
  if (!hasReelAlias && d.reelUrl?.trim()) auto.push('reel')
  if ((d.carouselImages?.filter(Boolean).length ?? 0) > 0) auto.push('carousel')
  return [...new Set([...preserved, ...auto])]
}

export function StoryEditor({ story, onSave, onDelete, onClose, canRewrite = false, canSearchAnswer = false }: {
  canRewrite?: boolean
  canSearchAnswer?: boolean
  story: Story
  onSave: (s: Story) => void
  onDelete: (s: Story) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Story>({ ...story })
  // "Rewrite for My Audience" is open to every founder here (not gated by
  // Archive Unlock like Rewrite with AI) — still bounded by the same
  // shared SELF_SERVE_REWRITE_CAP so it isn't unlimited spend.
  const selfServeAudienceRewriteAllowed = (getFounder(draft.founderId)?.selfServeRewriteCount ?? 0) < SELF_SERVE_REWRITE_CAP
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [rewriting, setRewriting] = useState(false)
  const [rewriteError, setRewriteError] = useState<string | null>(null)
  const [blogBeforeRewrite, setBlogBeforeRewrite] = useState<string | null>(null)
  const { listening, toggle: toggleDictationBase } = useDictation()
  const [showTags, setShowTags] = useState(false)

  // FAQs live on the Founder record (shared across everything they publish),
  // scoped to this story via relatedStoryIds — Detect Q&A pulls real
  // question/answer pairs straight out of the Blog text instead of a founder
  // having to write them from scratch, since a founder rewriting a story
  // couldn't previously see (or generate) its Q&A at all from this popup.
  const [storyFaqs, setStoryFaqs] = useState<FAQ[]>(
    () => (getFounder(story.founderId)?.faqs ?? []).filter(f => f.relatedStoryIds.includes(story.id)),
  )
  const [detectingQa, setDetectingQa] = useState(false)
  // Running the detection used to leave a founder with no idea whether it
  // actually did anything — no error if the AI call failed, no confirmation
  // if it found nothing new, nothing at all if it succeeded but everything
  // it found already existed. This is what's shown right next to the
  // button and above Questions & Answers, every time detection runs.
  const [detectMessage, setDetectMessage] = useState<string | null>(null)
  const autoDetectedRef = useRef(false)

  async function persistFaqs(next: FAQ[]) {
    setStoryFaqs(next)
    const founder = getFounder(draft.founderId)
    if (!founder) return
    const others = (founder.faqs ?? []).filter(f => !f.relatedStoryIds.includes(draft.id))
    const stamped = next.map(f => f.relatedStoryIds.includes(draft.id) ? f : { ...f, relatedStoryIds: [...f.relatedStoryIds, draft.id] })
    // Confirmed real: unchecked before — a founder editing Q&A saw it
    // "saved" (local state already updated above) with no way to know a
    // failed write would silently not persist.
    const result = await updateFounder({ ...founder, faqs: [...others, ...stamped] })
    if (!result.success) setSaveError(result.error ?? "Couldn't save your Q&A changes. Please try again.")
  }

  // Auto-adds newly detected topics rather than just suggesting them — a
  // founder who already wrote a real, specific Blog shouldn't also have to
  // hunt through and click every relevant tag by hand. Returns how many
  // were actually new, so the caller can report a real result.
  function detectTopics(text: string): number {
    if (!text.trim()) return 0
    const intel = villageContentIntelligenceService.analyse(storyToInput({ ...draft, blog: text }))
    const names = new Set([...intel.primaryTopics, ...intel.secondaryTopics].map(n => n.toLowerCase()))
    const toAdd = allTopics.filter(t => names.has(t.name.toLowerCase()) && !draft.topics.some(dt => dt.id === t.id))
    if (toAdd.length > 0) setDraft(prev => ({ ...prev, topics: [...prev.topics, ...toAdd] }))
    return toAdd.length
  }

  async function detectQa(text: string): Promise<{ added: number; error?: string }> {
    if (!text.trim()) return { added: 0 }
    setDetectingQa(true)
    const founderName = getFounder(draft.founderId)?.name
    const { pairs, error } = await extractFaqsAI({ title: draft.title, text, founderName })
    setDetectingQa(false)
    if (error) return { added: 0, error }
    if (!pairs || pairs.length === 0) return { added: 0 }
    const existingQuestions = new Set(storyFaqs.map(f => f.question.toLowerCase().trim()))
    const fresh: FAQ[] = pairs
      .filter(p => !existingQuestions.has(p.question.toLowerCase().trim()))
      .map(p => ({
        id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        question: p.question,
        answer: p.answer,
        topicIds: draft.topics.map(t => t.id),
        expertiseIds: [],
        relatedStoryIds: [draft.id],
        relatedIdeaIds: [],
      }))
    if (fresh.length > 0) void persistFaqs([...storyFaqs, ...fresh])
    return { added: fresh.length }
  }

  // The one place both the manual button and every automatic trigger
  // (after Rewrite, and once on opening a story that has a Blog but
  // nothing detected yet) funnel through, so the result message is always
  // accurate no matter what triggered it.
  async function runDetection(text: string) {
    const topicsAdded = detectTopics(text)
    const { added: qaAdded, error } = await detectQa(text)
    if (error) {
      setDetectMessage(`Couldn't detect Q&A: ${error}`)
    } else if (topicsAdded === 0 && qaAdded === 0) {
      setDetectMessage('No new topics or questions found in the Blog text.')
    } else {
      const parts = []
      if (topicsAdded > 0) parts.push(`${topicsAdded} topic${topicsAdded === 1 ? '' : 's'}`)
      if (qaAdded > 0) parts.push(`${qaAdded} question${qaAdded === 1 ? '' : 's'}`)
      setDetectMessage(`Found ${parts.join(' and ')}.`)
    }
  }

  // Automatic — a story that already has real Blog text but was never run
  // through detection (most existing published stories, from before this
  // existed) gets it for free the moment it's opened, instead of a founder
  // needing to know to click a button at all. Runs once per time the
  // editor is open, and only when there's actually nothing detected yet.
  useEffect(() => {
    if (autoDetectedRef.current) return
    if (!draft.blog?.trim()) return
    if (draft.topics.length > 0 || storyFaqs.length > 0) return
    autoDetectedRef.current = true
    void runDetection(draft.blog)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Rewrite with AI — same real, per-call AI spend as "Rewrite with Voice
  // Brief" on Imported Content, just aimed at a Story's own Blog field
  // instead: the current Blog text goes in as the source material
  // (transcript), the founder's Voice & Brand Brief shapes how it comes
  // back out. Snapshots the pre-rewrite text so one "Undo rewrite" always
  // gets back exactly what was there before — never silently lost.
  async function handleRewriteBlog() {
    const founder = getFounder(draft.founderId)
    // No manual brief set — fall back to research (bio + confirmed claims),
    // plus a genuine CTA naming the founder's real business/audience, same
    // as everywhere else Rewrite is offered (see buildFallbackBrief). This
    // is also what makes Rewrite usable from Culo Members' "Manage
    // content," where staff have no way to set a brief on the founder's
    // behalf. A real manual brief, if one exists, always wins.
    const fallback = buildFallbackBrief(founder)
    const voiceBrief = founder?.voiceBrief?.trim() || fallback.voiceBrief
    const insightBrief = founder?.insightBrief?.trim() || fallback.insightBrief
    if (!founder || !voiceBrief) {
      setRewriteError('Nothing to write your voice from yet — run research or add a bio first.')
      return
    }
    if (!draft.blog?.trim()) {
      setRewriteError('Nothing to rewrite yet — write or dictate something first.')
      return
    }
    setRewriting(true)
    setRewriteError(null)
    // Pull in the real source this story came from (caption/description,
    // thumbnail, when it was posted) so a rewrite draws on what was
    // actually said in the post/video, not just rephrases the current
    // draft text back at itself.
    const sourceImport = draft.importedContentId ? importedContentService.get(draft.importedContentId) : undefined
    const result = await generateBlogFromVoiceBrief({
      voiceBrief,
      insightBrief,
      founderName: founder.name,
      caption: sourceImport?.description,
      transcript: draft.blog,
      imageUrls: [
        ...(draft.carouselImages ?? []),
        ...(sourceImport?.imageUrls ?? []),
        ...(sourceImport?.thumbnailUrl ? [sourceImport.thumbnailUrl] : []),
      ],
      postedAt: sourceImport?.publishedAt,
      platform: sourceImport?.sourcePlatform ?? draft.contentTypes[0] ?? 'blog',
    })
    setRewriting(false)
    if (result.error) {
      setRewriteError(result.error)
      return
    }
    // insufficient_source means the AI correctly declined to invent detail
    // that isn't actually there — an honest outcome, not a glitch. It used
    // to collapse into the same generic "Could not rewrite this" message as
    // a real failure, which reads as "broken" when the real fix is giving
    // it more to work with.
    if (result.blog?.status === 'insufficient_source' || !result.blog?.blog) {
      setRewriteError(
        result.blog?.note
          ? `Not enough to go on yet — ${result.blog.note} Add more detail to the caption, or fill in more of your Brand Brief.`
          : 'Not enough here yet to write something true and specific — add more detail to the caption, or fill in more of your Brand Brief.'
      )
      return
    }
    setBlogBeforeRewrite(draft.blog)
    set('blog', result.blog.blog)
    // Detecting topics/Q&A off the freshly rewritten text (not the old
    // draft.blog, which hasn't updated yet) — this is what makes "Rewrite,
    // then Save" also pick up the story's tags and questions automatically,
    // instead of a founder having to separately hunt for and click each one.
    void runDetection(result.blog.blog)
  }

  function handleUndoRewrite() {
    if (blogBeforeRewrite === null) return
    set('blog', blogBeforeRewrite)
    setBlogBeforeRewrite(null)
  }

  // Rewrite as a Culo Article — same feature as Advanced Edit's (Imported
  // Content's) EditForm, just missing here before because this editor is
  // the only edit surface for anything already published. Source text
  // prefers the original import's own transcript/caption (truer to what was
  // actually said) and falls back to the story's current Blog text for
  // stories with no linked import (self-published, or the import since
  // deleted).
  const [searchAnswering, setSearchAnswering] = useState(false)
  const [searchAnswerError, setSearchAnswerError] = useState<string | null>(null)
  const [searchAnswerResult, setSearchAnswerResult] = useState<GeneratedSearchAnswer | null>(null)
  async function handleSearchAnswer() {
    const sourceImport = draft.importedContentId ? importedContentService.get(draft.importedContentId) : undefined
    const sourceText = sourceImport?.transcriptText?.trim() || sourceImport?.description?.trim() || draft.blog?.trim()
    if (!sourceText) {
      setSearchAnswerError('Nothing to work from yet — this needs a Blog, transcript or caption first.')
      return
    }
    const founder = getFounder(draft.founderId)
    // Same fallback as handleRewriteBlog above — see buildFallbackBrief.
    const fallback = buildFallbackBrief(founder)
    setSearchAnswering(true)
    setSearchAnswerError(null)
    setSearchAnswerResult(null)
    const { result, error } = await generateSearchAnswerArticle({
      founderName: founder?.name ?? 'Shakas Designer',
      sourceText,
      platform: sourceImport?.sourcePlatform,
      voiceBrief: founder?.voiceBrief?.trim() || fallback.voiceBrief,
      insightBrief: founder?.insightBrief?.trim() || fallback.insightBrief,
      usedQuestions: founder?.usedSearchQuestions ?? [],
    })
    setSearchAnswering(false)
    if (error) { setSearchAnswerError(error); return }
    if (!result || result.status !== 'ready' || !result.article) {
      setSearchAnswerError(
        result?.status === 'no_unused_question'
          ? `Every angle this supports has already been used — ${result.note ?? 'try a different story.'}`
          : result?.note
            ? `Not enough to answer a real question yet — ${result.note}`
            : 'Not enough here yet to answer a real search question.'
      )
      return
    }
    setSearchAnswerResult(result)
    const isPlaceholderTitle = /^Imported from /i.test(draft.title.trim())
    const preservedOriginalTitle = !isPlaceholderTitle && draft.title.trim() ? draft.title.trim() : undefined
    setBlogBeforeRewrite(draft.blog ?? null)
    setDraft(prev => ({
      ...prev,
      title: result.headline || prev.title,
      subtitle: preservedOriginalTitle ?? prev.subtitle,
      blog: normalizeBlogSpacing(result.article!),
    }))
    setSaved(false)
    void runDetection(result.article)
    if (founder && result.primaryQuestion) {
      void updateFounder({ ...founder, usedSearchQuestions: [...(founder.usedSearchQuestions ?? []), result.primaryQuestion] })
    }
  }

  // Rewrite for My Audience — sibling to Rewrite as a Culo Article above,
  // but answers a real question THIS founder's own target audience would
  // search, instead of CULO's fixed Topic Bank (which a founder whose
  // content has nothing to do with CULO/personal branding can never
  // genuinely connect to — confirmed real: a parenting-app founder's
  // birthday post always failed that check). Needs a real Business record
  // with a real targetAudience set — without one there's no actual
  // audience to write for, so this errors clearly rather than guessing.
  const [audienceAnswering, setAudienceAnswering] = useState(false)
  const [audienceAnswerError, setAudienceAnswerError] = useState<string | null>(null)
  async function handleAudienceAnswer() {
    const sourceImport = draft.importedContentId ? importedContentService.get(draft.importedContentId) : undefined
    const sourceText = sourceImport?.transcriptText?.trim() || sourceImport?.description?.trim() || draft.blog?.trim()
    if (!sourceText) {
      setAudienceAnswerError('Nothing to work from yet — this needs a Blog, transcript or caption first.')
      return
    }
    const founder = getFounder(draft.founderId)
    const business = getBusinesses({ founderId: draft.founderId })[0]
    // A real business is still required (this exists to market one to its
    // audience), but Target Audience itself is a nice-to-have, not a hard
    // requirement — most founders never typed one in by hand, and
    // generate-audience-answer can work it out itself from the business
    // description + Voice/Insight Brief when it's missing.
    if (!business) {
      setAudienceAnswerError('No business set up for this founder yet — add one first (Profile → Businesses).')
      return
    }
    const fallback = buildFallbackBrief(founder)
    setAudienceAnswering(true)
    setAudienceAnswerError(null)
    const { result, error } = await generateAudienceAnswerArticle({
      founderName: founder?.name ?? business.name,
      sourceText,
      platform: sourceImport?.sourcePlatform,
      voiceBrief: founder?.voiceBrief?.trim() || fallback.voiceBrief,
      insightBrief: founder?.insightBrief?.trim() || fallback.insightBrief,
      businessName: business.name,
      businessDescription: business.tagline || business.description,
      targetAudience: business.targetAudience,
      businessWebsite: business.website,
      usedQuestions: founder?.usedAudienceQuestions ?? [],
      usedThemes: founder?.usedAudienceThemes ?? [],
    })
    setAudienceAnswering(false)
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
    setBlogBeforeRewrite(draft.blog ?? null)
    setDraft(prev => ({
      ...prev,
      title: result.headline || prev.title,
      subtitle: preservedOriginalTitle ?? prev.subtitle,
      blog: normalizeBlogSpacing(result.article!),
    }))
    setSaved(false)
    void runDetection(result.article)
    if (founder && (result.primaryQuestion || result.coreArgument || !canRewrite)) {
      void updateFounder({
        ...founder,
        usedAudienceQuestions: result.primaryQuestion
          ? [...(founder.usedAudienceQuestions ?? []), result.primaryQuestion]
          : founder.usedAudienceQuestions,
        usedAudienceThemes: result.coreArgument
          ? [...(founder.usedAudienceThemes ?? []), result.coreArgument]
          : founder.usedAudienceThemes,
        // Counts this call against SELF_SERVE_REWRITE_CAP — only when
        // access came from the self-serve allowance, not CAPO's own
        // uncapped canRewrite access.
        selfServeRewriteCount: !canRewrite ? (founder.selfServeRewriteCount ?? 0) + 1 : founder.selfServeRewriteCount,
      })
    }
  }

  // Dictation — the browser's own free, local speech-to-text (Web Speech
  // API), no server call and no AI spend. Appends each finalised chunk as
  // it's recognised; a founder can then hit Rewrite with AI on top of
  // whatever it transcribed to turn it into a real blog.
  function toggleDictation() {
    toggleDictationBase(
      () => draft.blog ?? '',
      text => { setDraft(prev => ({ ...prev, blog: text })); setSaved(false) },
      () => setRewriteError("Dictation isn't supported in this browser — try Chrome, Edge or Safari.")
    )
  }

  const founderBusinesses = getBusinesses({ founderId: draft.founderId }).filter(b => b.name.trim().length > 0)
  const appearsOn = getStoryAppearsOn(draft)

  function set<K extends keyof Story>(key: K, value: Story[K]) {
    setDraft(prev => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  function toggleTopic(topic: Topic) {
    setDraft(prev => {
      const has = prev.topics.some(t => t.id === topic.id)
      setSaved(false)
      return { ...prev, topics: has ? prev.topics.filter(t => t.id !== topic.id) : [...prev.topics, topic] }
    })
  }

  // One click toggles a business on/off — no separate "primary" vs
  // "related" picker to fill in twice. Whichever one gets clicked first
  // becomes businessId (drives uploads/"Founded by"); anything clicked
  // after that is just along for the ride in relatedBusinessIds. Clicking
  // the primary off promotes the next selected business, if there is one.
  function toggleBusiness(businessId: string) {
    setDraft(prev => {
      const related = prev.relatedBusinessIds ?? []
      if (prev.businessId === businessId) {
        const [next, ...rest] = related
        return { ...prev, businessId: next ?? '', relatedBusinessIds: rest }
      }
      if (related.includes(businessId)) {
        return { ...prev, relatedBusinessIds: related.filter(id => id !== businessId) }
      }
      if (!prev.businessId) {
        return { ...prev, businessId }
      }
      return { ...prev, relatedBusinessIds: [...related, businessId] }
    })
    setSaved(false)
  }

  function toggleAppearsOn(key: string, hide: boolean) {
    const current = draft.hiddenLocations ?? []
    set('hiddenLocations', hide ? [...current, key] : current.filter(k => k !== key))
  }

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    // The slug used to only ever get set once, at creation — editing the
    // title here never touched it, so the public URL silently went stale
    // (or stuck on a thin one-off slug from whatever the title was at
    // first-publish). Recomputes from the current title on every save;
    // a no-op when the title hasn't changed since the slug already matches.
    const desiredSlug = uniqueStorySlug(draft.title, draft.id)
    let toSave = desiredSlug === draft.slug ? draft : { ...draft, slug: desiredSlug }
    // Content Types has no manual picker anymore either — it just registers
    // itself from what's actually filled in (Blog text, a Reel URL, extra
    // photos), the same "stop asking, just detect it" treatment as Topics.
    toSave = { ...toSave, contentTypes: deriveContentTypes(toSave) }
    // Summary has no editable field of its own anymore — the Blog text is
    // the one place a founder writes, so the card/SEO summary always tracks
    // it exactly, both ways: derived when there's Blog text, and cleared
    // when Blog is cleared. Only re-deriving on non-empty Blog left a
    // deleted Blog's old summary stuck behind as the story's only visible
    // text — this way Summary never outlives the text it came from.
    toSave = { ...toSave, summary: toSave.blog?.trim() ? fallbackSummary(toSave.blog) : '' }
    // First time this one actually goes live (was draft/archived, now
    // published/featured) — stamp publishedAt so "Newest first" reflects
    // when it was published, not the original draft's createdAt. Never
    // overwritten on later re-saves once set.
    const isNowLive = toSave.status === 'published' || toSave.status === 'featured'
    if (isNowLive && !toSave.publishedAt) {
      toSave = { ...toSave, publishedAt: new Date().toISOString() }
    }
    // Only the founder's own dashboard uses this editor (confirmed — no
    // other component renders it) — any save here is a real founder edit.
    // Once set, "Written by Culo" stops being accurate for this specific
    // piece, regardless of how many other Culo-written pieces this founder
    // hasn't touched yet.
    if (toSave.writtenByCulo && !toSave.founderEditedAt) {
      toSave = { ...toSave, founderEditedAt: new Date().toISOString() }
    }
    const result = await updateStory(toSave)
    setSaving(false)
    if (result.success) {
      if (toSave.status === 'published' || toSave.status === 'featured') {
        const intel = villageContentIntelligenceService.analyse(storyToInput(toSave))
        void villageContentIntelligenceService.upsert(intel)
        void syncIdeasFromStory(toSave, intel)
        void refreshAuthorityScores(toSave)
      }
      if (toSave.slug !== draft.slug || toSave.publishedAt !== draft.publishedAt) setDraft(toSave)
      setSaved(true)
      onSave(toSave)
    } else {
      setSaveError(result.error ?? 'Save failed. Please try again.')
    }
  }

  async function handleDelete() {
    const result = await deleteStory(draft.id)
    if (result.success) {
      onDelete(draft)
      return
    }
    // Confirmed real: a rejected delete used to do nothing visible at
    // all — the confirm dialog closes, nothing happens, and there's no
    // way to tell a real failure apart from the button just not working.
    setSaveError(result.error ?? "Couldn't delete this story. Please try again.")
  }

  // A story published with real blog text but a contentTypes list that
  // doesn't include 'blog' (common on older/imported stories) was hiding
  // the whole Blog field, mic and rewrite button on edit — even though the
  // text is live on the published page. Existing blog text always earns
  // the field back, regardless of what contentTypes says.
  const hasBlog = draft.contentTypes.includes('blog') || !!draft.blog?.trim()
  const isVisible = draft.status === 'published' || draft.status === 'featured'

  // A stray click on the dimmed backdrop used to close this and silently
  // discard everything typed — no autosave, no warning, just gone. Now it
  // only closes immediately when there's nothing to lose; otherwise it
  // asks first, same window.confirm pattern already used for other
  // discard/delete actions elsewhere in the dashboard.
  const isDirty = JSON.stringify(draft) !== JSON.stringify(story)
  function requestClose() {
    // Closing mid-rewrite would abandon the in-flight AI call entirely —
    // block it outright rather than just warning, since there's nothing
    // useful "close anyway" could mean here.
    if (rewriting) return
    if (isDirty && !window.confirm("You have unsaved changes — close without saving?")) return
    onClose()
  }

  return (
    // Floating popup over a dimmed backdrop, same shell as Advanced edit
    // (Imported Content's editor) — a founder gets one consistent editing
    // feel whether the piece is still a draft or already published,
    // instead of a popup for one and an inline page-swap for the other.
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
      // No close-on-backdrop-click at all — this used to fire from
      // selecting text inside the form (a drag that ends slightly outside
      // the card reads as a plain click on the backdrop) and kept losing
      // founders' place mid-edit even after narrowing when it fired.
      // Closing this long-form editor is deliberate now: the X button or
      // Save, nothing else.
      onKeyDown={e => {
        // Backspace pressed while focus is anywhere that isn't an actual
        // text field (a button just clicked, a checkbox, the popup's own
        // background) is the browser's native "go back" shortcut — since
        // this editor is opened via a storyId URL param, that back
        // navigation silently closed the whole popup, discarding the edit,
        // with no way to tell why it just happened.
        if (e.key !== 'Backspace') return
        const el = e.target as HTMLElement
        const isEditable = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
        if (!isEditable) e.preventDefault()
      }}
    >
    <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#E8E4DD] shadow-2xl p-6 my-4 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm font-semibold text-[#2D2A26]">Edit this story</p>
        <div className="flex items-center gap-2">
          {saved && <span className="text-xs text-green-600 font-medium">Saved ✓</span>}
          {saveError && <span className="text-xs text-red-600 font-medium">{saveError}</span>}
          <a href={`/stories/${draft.slug}`} target="_blank" rel="noopener noreferrer"
            className="px-2.5 py-1.5 text-xs text-[#6B7280] border border-[#E8E4DD] rounded-lg hover:text-[#B5552E] hover:border-[#B5552E]/40 transition-colors">
            View ↗
          </a>
          <button onClick={() => void handleSave()} disabled={saving}
            className="px-3 py-1.5 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#b05a35] disabled:opacity-60 transition-colors">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <ConfirmButton
            label="Delete"
            confirmLabel="Yes, delete"
            message={`Delete "${draft.title}"? This can't be undone.`}
            onConfirm={() => void handleDelete()}
            className="text-xs text-[#9CA3AF] hover:text-red-500 transition-colors"
          />
          <button
            onClick={requestClose}
            aria-label="Close"
            className="text-[#9CA3AF] hover:text-[#2D2A26] transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        <Field label="Title">
          <input type="text" value={draft.title} onChange={e => set('title', e.target.value)} className={inputClass} />
        </Field>

        {hasBlog && (
          <Field label="Blog">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <button
                type="button"
                onClick={toggleDictation}
                title={listening ? 'Stop dictating' : 'Dictate your story — speaks straight into the Blog field'}
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  listening ? 'bg-red-500 text-white animate-pulse' : 'bg-[#2D2A26] text-white hover:bg-[#1a1815]'
                }`}
              >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" />
                  <path d="M19 11a1 1 0 10-2 0 5 5 0 01-10 0 1 1 0 10-2 0 7 7 0 006 6.93V20H9a1 1 0 100 2h6a1 1 0 100-2h-2v-2.07A7 7 0 0019 11z" />
                </svg>
              </button>
              {listening && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                  Recording…
                </span>
              )}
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
              {rewriting && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B5552E]">
                  <span className="w-3 h-3 rounded-full border-2 border-[#B5552E]/30 border-t-[#B5552E] animate-spin shrink-0" aria-hidden="true" />
                  Keep this page open — don't close it or click away while it's rewriting
                </span>
              )}
              {canSearchAnswer && (
                <button
                  type="button"
                  onClick={() => void handleSearchAnswer()}
                  disabled={searchAnswering}
                  className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#FBF1EB] text-[#B5552E] hover:bg-[#B5552E]/10 disabled:opacity-50 transition-colors"
                >
                  {searchAnswering ? 'Writing…' : '🔍 Rewrite as a Culo Article'}
                </button>
              )}
              {/* Available to every founder here, not just CAPO/Archive
                  Unlock (unlike Rewrite with AI above) — still bounded by
                  the same SELF_SERVE_REWRITE_CAP shared across every
                  self-serve rewrite surface, so "for everyone" doesn't mean
                  unbounded spend. */}
              {(canRewrite || selfServeAudienceRewriteAllowed) && (
                <button
                  type="button"
                  onClick={() => void handleAudienceAnswer()}
                  disabled={audienceAnswering}
                  className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#FBF1EB] text-[#B5552E] hover:bg-[#B5552E]/10 disabled:opacity-50 transition-colors"
                >
                  {audienceAnswering ? 'Writing…' : '🎯 Rewrite for My Audience'}
                </button>
              )}
              {!canRewrite && !selfServeAudienceRewriteAllowed && (
                <span className="text-xs text-[#9CA3AF]">
                  You've used all {SELF_SERVE_REWRITE_CAP} of your free AI rewrites — contact us for more.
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
              {listening && <span className="text-xs text-red-500 font-medium">Listening…</span>}
            </div>
            {rewriteError && <p className="text-xs text-red-600 mb-2">{rewriteError}</p>}
            {searchAnswerError && <p className="text-xs text-red-600 mb-2">{searchAnswerError}</p>}
            {audienceAnswerError && <p className="text-xs text-red-600 mb-2">{audienceAnswerError}</p>}
            {searchAnswerResult && (
              <div className="text-xs text-[#6B7280] bg-[#F8F5F0] border border-[#E8E4DD] rounded-lg p-3 mb-2 space-y-1">
                <p><span className="font-semibold text-[#2D2A26]">Primary question:</span> {searchAnswerResult.primaryQuestion}</p>
                {!!searchAnswerResult.relatedQuestions?.length && (
                  <p><span className="font-semibold text-[#2D2A26]">Related:</span> {searchAnswerResult.relatedQuestions.join(' · ')}</p>
                )}
                <p className={searchAnswerResult.culoRelevant ? 'text-[#5E6B4A] font-semibold' : 'text-[#9CA3AF]'}>
                  {searchAnswerResult.culoRelevant ? '✓ Ties back to CULO' : 'No forced CULO tie-in — left out on purpose'}
                </p>
              </div>
            )}
            <textarea
              value={draft.blog ?? ''}
              onChange={e => set('blog', e.target.value || undefined)}
              onBlur={() => draft.blog && set('blog', normalizeBlogSpacing(draft.blog))}
              rows={8}
              placeholder="Paste or write full blog content here…"
              className={inputClass + ' resize-y'}
            />
          </Field>
        )}

        {hasBlog && (
          <Field label="Questions & Answers" hint="Detected from this story's Blog text, shown on the page in plain text so search engines and AI can read them. Runs automatically, add or edit any below, or re-run it after changing the Blog.">
            {storyFaqs.length === 0 && !detectingQa && (
              <p className="text-xs text-[#9CA3AF] mb-2">None detected yet.</p>
            )}
            <FAQEditor faqs={storyFaqs} onChange={next => void persistFaqs(next)} />
            <div className="flex items-center gap-2.5 mt-3">
              <button
                type="button"
                onClick={() => void runDetection(draft.blog ?? '')}
                disabled={detectingQa || !draft.blog?.trim()}
                className="text-xs font-semibold px-3 py-2 rounded-lg text-[#6B7280] bg-[#F3EDE6] hover:bg-[#E8E4DD] disabled:opacity-50 transition-colors"
              >
                {detectingQa ? 'Detecting…' : '🔎 Detect topics & Q&A'}
              </button>
              {detectMessage && !detectingQa && (
                <p className="text-xs text-[#6B7280]">{detectMessage}</p>
              )}
            </div>
          </Field>
        )}

        {/* Always visible, whether or not the story has a video yet — this
            used to only appear once hasReel was already true, which was
            only ever set by the Content Types toggle. Removing that manual
            toggle (Content Types now just registers itself) left no way
            left to add a first video to a story that didn't already have
            one: the one input for it was hidden until a video existed. */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Field label="Reel URL">
            <input type="url" value={draft.reelUrl ?? ''} onChange={e => set('reelUrl', e.target.value || undefined)} className={inputClass} placeholder="https://…" />
            <div className="mt-2">
              <MediaUpload
                onChange={v => set('reelUrl', v || undefined)}
                accept="video"
                label="Upload a video for the reel"
                aspect="auto"
                uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId, usageType: 'reel-preview' }}
              />
            </div>
          </Field>
          <Field label="Cover Image">
            <MediaUpload
              value={draft.coverImage}
              onChange={v => set('coverImage', v)}
              label="Upload cover"
              aspect="wide-contain"
              uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId, usageType: 'story-cover' }}
            />
          </Field>
          {/* Spans the full width below both fields, not squeezed into one
              half of the grid — ReelContent's landscape video box is a
              fixed 28rem-wide flex sibling, wider than either grid column
              here, which was squeezing the summary text down to one word
              per line. */}
          {draft.reelUrl && (
            <div className="md:col-span-2">
              <ReelContent reelUrl={draft.reelUrl} title={draft.title} summary={draft.summary} landscape />
            </div>
          )}
        </div>

        <Field label="Extra photos / video" hint="Add extra photos, a carousel, or another reel/video clip — works alongside the primary content above.">
          {(draft.carouselImages ?? []).length > 0 && (
            <div className="flex flex-col gap-2 mb-2">
              {(draft.carouselImages ?? []).map((img, i) => (
                <div key={i} className="flex items-center gap-2 bg-[#F8F5F0] rounded-lg border border-[#E8E4DD] p-2">
                  <img src={img} alt="" className="w-10 h-10 rounded object-cover shrink-0 bg-[#F3EDE6]" />
                  <div className="flex-1" />
                  <button
                    onClick={() => set('carouselImages', (draft.carouselImages ?? []).filter((_, j) => j !== i))}
                    className="shrink-0 text-xs text-[#9CA3AF] hover:text-red-500 px-2">✕</button>
                </div>
              ))}
            </div>
          )}
          {(draft.additionalReelUrls ?? []).length > 0 && (
            <div className="flex flex-col gap-2 mb-2">
              {(draft.additionalReelUrls ?? []).map((url, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="url"
                    value={url}
                    onChange={e => {
                      const next = [...(draft.additionalReelUrls ?? [])]
                      next[i] = e.target.value
                      set('additionalReelUrls', next)
                    }}
                    className={inputClass}
                    placeholder={`Video ${i + 1} URL`}
                  />
                  <button
                    onClick={() => set('additionalReelUrls', (draft.additionalReelUrls ?? []).filter((_, j) => j !== i))}
                    className="shrink-0 text-xs text-[#9CA3AF] hover:text-red-500 px-2">✕</button>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <button
              onClick={() => set('additionalReelUrls', [...(draft.additionalReelUrls ?? []), ''])}
              className="text-xs text-[#B5552E] hover:underline text-left w-fit">
              + Add another reel/video (by URL)
            </button>
            {/* One dropzone for both — each file routes itself to the right
                field by its own type instead of needing two uploaders. */}
            <MediaUpload
              onChange={v => set(
                inferKindFromUrl(v) === 'video' ? 'additionalReelUrls' : 'carouselImages',
                inferKindFromUrl(v) === 'video'
                  ? [...(draft.additionalReelUrls ?? []).filter(Boolean), v]
                  : [...(draft.carouselImages ?? []), v],
              )}
              onChangeMultiple={urls => {
                const videos = urls.filter(u => inferKindFromUrl(u) === 'video')
                const images = urls.filter(u => inferKindFromUrl(u) !== 'video')
                if (videos.length > 0) set('additionalReelUrls', [...(draft.additionalReelUrls ?? []).filter(Boolean), ...videos])
                if (images.length > 0) set('carouselImages', [...(draft.carouselImages ?? []), ...images])
              }}
              multiple
              accept="media"
              label="Add photos or a video"
              aspect="auto"
              uploadOptions={{ founderId: draft.founderId, businessId: draft.businessId, usageType: 'carousel-slide' }}
            />
          </div>
        </Field>

        {founderBusinesses.length > 0 && (
          <Field label="Business" hint="Which businesses this story is about — click to select. The first one you pick drives uploads and the main 'Founded by' credit.">
            <div className="flex flex-wrap gap-1.5 mt-1">
              {founderBusinesses.map(b => {
                const active = draft.businessId === b.id || (draft.relatedBusinessIds ?? []).includes(b.id)
                return (
                  <button key={b.id} type="button" onClick={() => toggleBusiness(b.id)}
                    className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#4B4845] border-[#E8E4DD] hover:border-[#B5552E]/50'}`}>
                    {b.name}
                  </button>
                )
              })}
            </div>
          </Field>
        )}

        <div className="border-t border-[#E8E4DD] pt-3">
          <button
            type="button"
            onClick={() => setShowTags(s => !s)}
            className="flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] hover:text-[#6B7280] transition-colors"
          >
            <span>{showTags ? '▾' : '▸'}</span>
            Search tags {draft.topics.length > 0 && `(${draft.topics.length})`}
          </button>
          {showTags && (
            <div className="mt-3 space-y-4">
              <p className="text-xs text-[#9CA3AF]">
                Backend only — helps search and AI connect this story to the right topics. Not shown on the page.
                Ideas this story builds on connect automatically when you save.
              </p>
              <Field label="Topics">
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {allTopics.map(topic => {
                    const active = draft.topics.some(t => t.id === topic.id)
                    return (
                      <button key={topic.id} onClick={() => toggleTopic(topic)}
                        className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#4B4845] border-[#E8E4DD] hover:border-[#B5552E]/50'}`}>
                        {topic.name}
                      </button>
                    )
                  })}
                </div>
              </Field>
            </div>
          )}
        </div>


        <div className="flex items-center justify-between pt-2 border-t border-[#E8E4DD]">
          <div>
            <p className="text-sm font-medium text-[#2D2A26]">Visible on the public site</p>
            <p className="text-xs text-[#9CA3AF] mt-0.5">Off keeps this as a private draft. Featuring it is done by CULO staff.</p>
          </div>
          <button
            onClick={() => set('status', isVisible ? 'draft' : 'published')}
            className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${isVisible ? 'bg-[#B5552E]' : 'bg-[#E8E4DD]'}`}
          >
            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${isVisible ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {appearsOn.length > 0 && (
          <div className="border-t border-[#E8E4DD] pt-4">
            <p className="text-sm font-semibold text-[#2D2A26] mb-2">Appears On</p>
            <AppearsOnPanel locations={appearsOn} onToggle={toggleAppearsOn} />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[#E8E4DD] pt-4">
          {saved && <span className="text-xs text-green-600 font-medium">Saved ✓</span>}
          {saveError && <span className="text-xs text-red-600 font-medium">{saveError}</span>}
          <a href={`/stories/${draft.slug}`} target="_blank" rel="noopener noreferrer"
            className="px-3 py-2 text-sm font-semibold text-[#6B7280] hover:text-[#B5552E] transition-colors">
            View story ↗
          </a>
          <button onClick={() => void handleSave()} disabled={saving}
            className="px-4 py-2 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#b05a35] disabled:opacity-60 transition-colors">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
    </div>
  )
}
