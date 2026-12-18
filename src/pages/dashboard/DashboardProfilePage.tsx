import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { canUseRewrite, hasAnyCapoAccess } from '../../utils/permissions'
import { getCurrentFounder } from '../../services/currentFounder'
import { runOnboardingResearch, writeOnboardingDraftsFromResearch } from '../../services/onboardingResearch'
import { setConnectPrefill } from '../../utils/connectPrefill'
import { ONBOARDING_LINK_FIELDS, normalizeOnboardingLink, nameFromLinkedinUrl, type OnboardingLinkKey } from '../../utils/onboardingLinks'
import { runFounderResearch } from '../../services/editorialResearch'
import { writeProfileBio, runAudit } from '../../services/editorialItems'
import { updateFounder, deleteFounder, getFounder, uniqueFounderSlug } from '../../services/founders'
import { buildStoryFromImport, publishStoryCore, syncImportEditsToStory } from '../../services/publishStory'
import { SavedRow, isReadyToPublish, hasRealCaption, isSubstantialArticle, EditForm } from './DashboardImportContentPage'
import { getUnlockedImportedIds } from '../../utils/archiveUnlock'
import { getArchiveTier, SELF_SERVE_REWRITE_CAP } from '../../config/archiveUnlock'
import { buildFallbackBrief } from '../../utils/voiceBriefFallback'
import { PublishLimitModal } from '../../components/dashboard/PublishLimitModal'
import { PublicationMeter } from '../../components/dashboard/PublicationMeter'
import { SeriesDetail } from './DashboardSeriesPage'
import { getSeriesList, getSeriesEpisodes, createSeries, saveSeries } from '../../services/series'
import { villageContentIntelligenceService, importedContentToInput } from '../../services/villageIntelligence'
import type { ImportedContent } from '../../types/importedContent'
import { getBusinesses, updateBusiness, deleteBusiness } from '../../services/businesses'
import { detectBrandMentions } from '../../services/brandMentions'
import { ConfirmButton } from '../../components/ui/ConfirmButton'
import { MediaUpload } from '../../components/ui/MediaUpload'
import { DictationMicButton } from '../../components/ui/DictationMicButton'
import { SourceIcon } from '../../components/ui/SourceIcon'
import { FAQEditor } from '../../components/dashboard/FAQEditor'
import { publisherPartnerProfileService, affiliateLinkService } from '../../services/partnership'
import { getStories, getStory, updateStory, deleteStory, removeTopicFromStories } from '../../services/stories'
import { importedContentService, PLATFORM_LABELS as IMPORT_PLATFORM_LABELS } from '../../services/importedContent'
import type { ImportedContentStatus } from '../../types/importedContent'
import { generateBlogFromVoiceBrief, generateBioFromVoiceBrief, extractProfileFromVoiceBrief, extractFaqsAI, generateSearchAnswerArticle } from '../../services/blogWriter'
import { normalizeBlogSpacing } from '../../utils/blogFormatting'
import { getIdeas } from '../../services/ideas'
import { getLibraryItems } from '../../services/library'
import { getMedia } from '../../services/media'
import { locations } from '../../data/locations'
import { industries } from '../../data/industries'
import { topics as allTopics } from '../../data/topics'
import { slugify } from '../../utils/slugify'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'
import { accountFeedbackService } from '../../services/accountFeedback'
import { cancelCreativesSubscription } from '../../services/creativeSubscription'
import { Tabs } from '../../components/dashboard/Tabs'
import { AppearsOnPanel } from '../../components/dashboard/AppearsOnPanel'
import { RelationshipsPanel } from '../../components/dashboard/RelationshipsPanel'
import { BusinessDiscoveryProfile, BusinessProgramsTab } from '../../components/dashboard/BusinessWorkspace'
import { StoryEditor } from '../../components/dashboard/StoryEditor'
import { LibraryItemEditModal } from '../../components/dashboard/LibraryItemEditModal'
import { getFounderAppearsOn, getBusinessAppearsOn } from '../../utils/appearsOn'
import { loadDraft, saveDraft, clearDraft } from '../../utils/draftAutosave'
import { suggestFaqsFromFounder } from '../../services/founderEnrichment'
import type { BlogQaPair } from '../../services/importedContentEnrichment'
import type { Founder, Topic, SocialLink, SocialPlatform, Business, Location, Industry, FAQ, Story, LibraryItem } from '../../types'
import type { PublisherPartnerProfile } from '../../types/partnership'

// AI rewriting (via the founder's own Voice & Brand Brief) costs real
// Anthropic API spend per call — not something to open up to every founder
// on the free Village tier yet. Gated the same way HIGH_VOLUME_IMPORT_EMAILS
// is in DashboardImportContentPage.tsx: a plain allowlist, not a real
// billing/plan system. This is a temporary switch, not the real thing —
// the actual plan is to make AI rewriting part of a paid CULO Publish tier
// once that exists; everyone else keeps the free heuristic title/topic
// suggestions they already get on import, unchanged.
const VOICE_REWRITE_EMAILS = (import.meta.env.VITE_VOICE_REWRITE_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean)

// ─── Shared form helpers ───────────────────────────────────────────────────────

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors'

// Collapses stray double-spaces/line breaks a suggestion can carry from raw
// bio/story text — used both to clean text before it's saved as a real FAQ,
// and (lowercased) to compare an existing FAQ against a fresh suggestion so
// re-running "Suggest FAQs" never re-offers something already added.
function normalizeFaqText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-[#2D2A26] mb-1.5">{label}</label>
      {hint && <p className="text-xs text-[#9CA3AF] mb-1.5">{hint}</p>}
      {children}
    </div>
  )
}

/** Explains why a section matters for discovery, not just what it does. */
function TabIntro({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 py-3 bg-[#F8F5F0] rounded-xl mb-1">
      <p className="text-xs text-[#6B7280] leading-relaxed">{children}</p>
    </div>
  )
}

// ─── Publisher Discovery Profile (opportunity matching) ───────────────────────

function DiscoverySection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-[#E8E4DD] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#F3EDE6]">
        <p className="text-sm font-semibold text-[#2D2A26]">{title}</p>
        {description && <p className="text-xs text-[#9CA3AF] mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <div className="px-5 py-5 flex flex-col gap-4">
        {children}
      </div>
    </div>
  )
}


function PublisherDiscoveryProfile({ founderId }: {
  founderId: string
}) {
  const [profile, setProfile] = useState<PublisherPartnerProfile>(
    () => publisherPartnerProfileService.getOrCreate(founderId)
  )
  const [saved, setSaved] = useState(false)
  const [affiliateLinks, setAffiliateLinks] = useState(() => affiliateLinkService.getAll({ founderId }))
  const [newAffiliateBusinessName, setNewAffiliateBusinessName] = useState('')
  const [newAffiliateUrl, setNewAffiliateUrl] = useState('')

  const allBusinesses = getBusinesses({ founderId })

  async function handleAddAffiliateLink() {
    if (!newAffiliateBusinessName.trim() || !newAffiliateUrl.trim()) return
    // If the typed name matches one of the founder's own Village businesses,
    // link it properly (so CULO's auto-detection in stories still works) —
    // otherwise it's just a name, no businessId, and that's fine.
    const matched = allBusinesses.find(b => b.name.trim().toLowerCase() === newAffiliateBusinessName.trim().toLowerCase())
    const link = {
      id: crypto.randomUUID(),
      founderId,
      businessId: matched?.id,
      businessName: newAffiliateBusinessName.trim(),
      businessWebsite: matched?.website,
      affiliateUrl: newAffiliateUrl.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const result = await affiliateLinkService.upsert(link)
    if (result.success) {
      setAffiliateLinks(affiliateLinkService.getAll({ founderId }))
      setNewAffiliateBusinessName('')
      setNewAffiliateUrl('')
    }
  }

  async function handleUpdateAffiliateUrl(id: string, url: string) {
    const link = affiliateLinks.find(l => l.id === id)
    if (!link) return
    setAffiliateLinks(prev => prev.map(l => l.id === id ? { ...l, affiliateUrl: url } : l))
    await affiliateLinkService.upsert({ ...link, affiliateUrl: url })
  }

  async function handleDeleteAffiliateLink(id: string) {
    const result = await affiliateLinkService.delete(id)
    if (result.success) setAffiliateLinks(affiliateLinkService.getAll({ founderId }))
  }

  function setP<K extends keyof PublisherPartnerProfile>(key: K, value: PublisherPartnerProfile[K]) {
    setProfile(prev => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  function handleSave() {
    publisherPartnerProfileService.upsert(profile)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  const discoveryInputClass = inputClass

  return (
    <div className="flex flex-col gap-5">

      {/* Status */}
      <DiscoverySection
        title="Village Partner"
        description="Join to get the Partner badge on your public profile and become eligible for collaborations across the Village."
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#2D2A26]">Join the Village Partner program</p>
            <p className="text-xs text-[#9CA3AF] mt-0.5">Free to join — you can leave any time</p>
          </div>
          <button
            onClick={() => setP('enabled', !profile.enabled)}
            className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${profile.enabled ? 'bg-[#B5552E]' : 'bg-[#E8E4DD]'}`}
            aria-label="Toggle discovery"
          >
            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${profile.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {profile.enabled && (
          <div className="flex items-center gap-4 px-4 py-3 bg-[#F8F5F0] rounded-xl">
            <img src="/village-partnership-logo.png" alt="Village Partnership Program badge" className="w-14 h-14 rounded-full shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[#2D2A26]">You're a Village Partner</p>
              <p className="text-xs text-[#9CA3AF] mt-0.5">This badge shows on your public profile automatically — download it to add to your own website too.</p>
            </div>
            <a href="/village-partnership-logo.png" download="village-partnership-badge.png"
              className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors shrink-0">
              Download badge
            </a>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-[#2D2A26] mb-1.5">Availability</label>
          <p className="text-xs text-[#9CA3AF] mb-2">Let businesses know how open you are right now</p>
          <div className="flex gap-2 flex-wrap">
            {([
              { value: 'available',    label: 'Available',     desc: 'Open to new opportunities' },
              { value: 'limited',      label: 'Limited',       desc: 'Selective — right opportunities only' },
              { value: 'unavailable',  label: 'Not Available', desc: 'Not looking right now' },
            ] as const).map(opt => (
              <button
                key={opt.value}
                onClick={() => setP('availability', opt.value)}
                title={opt.desc}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  (profile.availability ?? 'available') === opt.value
                    ? 'bg-[#B5552E] text-white border-[#B5552E]'
                    : 'bg-white text-[#6B7280] border-[#E8E4DD] hover:border-[#B5552E]/50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </DiscoverySection>

      {/* Book a Call */}
      <DiscoverySection
        title="Book a Call"
        description="Optional — add a Calendly, Cal.com or other booking link. It'll show as a 'Book a call' link on your public profile and on stories you publish, so anyone who discovers you can grab time with you directly."
      >
        <div>
          <label className="block text-sm font-medium text-[#2D2A26] mb-1.5">Booking link</label>
          <input
            type="url"
            value={profile.bookingUrl ?? ''}
            onChange={e => setP('bookingUrl', e.target.value || undefined)}
            className={discoveryInputClass}
            placeholder="https://calendly.com/your-name"
          />
          <p className="text-xs text-[#9CA3AF] mt-1.5">
            One link, everywhere — update it here and it changes instantly on your profile and on every story you've published, no need to update anything else.
          </p>
        </div>
      </DiscoverySection>

      {/* What I Genuinely Use & Recommend — now primarily an affiliate link
          manager: a real affiliate link IS a genuine recommendation, and
          CULO already auto-detects the business in your stories once one
          exists. The free-text box below is only for outside tools that
          will never have a Village business/affiliate link at all. */}
      <DiscoverySection
        title="What I Genuinely Use & Recommend"
        description="Your affiliate links — CULO detects these businesses in your stories automatically once a link exists here."
      >
        {affiliateLinks.length > 0 && (
          <div className="flex flex-col gap-2">
            {affiliateLinks.map(link => {
              const biz = allBusinesses.find(b => b.id === link.businessId)
              return (
                <div key={link.id} className="flex items-center gap-2 border border-[#E8E4DD] rounded-lg px-3 py-2">
                  <p className="text-xs font-medium text-[#2D2A26] w-32 shrink-0 truncate">{link.businessName || biz?.name || 'Unknown business'}</p>
                  <input type="url" value={link.affiliateUrl}
                    onChange={e => void handleUpdateAffiliateUrl(link.id, e.target.value)}
                    className="flex-1 px-2 py-1 text-xs border border-[#E8E4DD] rounded-md focus:outline-none focus:border-[#B5552E]"
                    placeholder="https://…" />
                  <button onClick={() => void handleDeleteAffiliateLink(link.id)}
                    className="text-xs text-[#9CA3AF] hover:text-red-500 shrink-0 px-1">✕</button>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input type="text" value={newAffiliateBusinessName} onChange={e => setNewAffiliateBusinessName(e.target.value)}
            placeholder="Business name"
            className="w-36 shrink-0 px-2 py-2 text-xs border border-[#E8E4DD] rounded-lg focus:outline-none focus:border-[#B5552E]" />
          <input type="url" value={newAffiliateUrl} onChange={e => setNewAffiliateUrl(e.target.value)}
            placeholder="Their affiliate link"
            className="flex-1 px-2 py-2 text-xs border border-[#E8E4DD] rounded-lg focus:outline-none focus:border-[#B5552E]" />
          <button onClick={() => void handleAddAffiliateLink()} disabled={!newAffiliateBusinessName.trim() || !newAffiliateUrl.trim()}
            className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#B5552E] text-white hover:bg-[#9C4624] disabled:opacity-40 transition-colors shrink-0">
            Add
          </button>
        </div>

      </DiscoverySection>

      <div className="flex items-center gap-3">
        <button onClick={handleSave} className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
          Save
        </button>
        {saved && <p className="text-sm text-[#5E6B4A] font-medium">Saved ✓</p>}
      </div>
    </div>
  )
}

// ─── Businesses tab ─────────────────────────────────────────────────────────
// Deliberately simple — the same shape of fields as the Profile tab's Identity
// card (name, tagline/bio-equivalent, photos, location, industry, topics,
// links). Anything deeper (Discovery Profile, Partner Programs, Services,
// Offers) stays on the full Businesses workspace — linked out, not duplicated
// here. Multiple businesses switch via pills, same pattern as the platform
// filters on Import Content.

function BusinessesTab({ founderId, founderLocation, founderIndustry }: {
  founderId: string
  founderLocation: Location
  founderIndustry: Industry
}) {
  const [businesses, setBusinesses] = useState<Business[]>(() => getBusinesses({ founderId }))
  const [searchParams] = useSearchParams()
  const [activeId, setActiveId] = useState<string | null>(() => {
    const requested = searchParams.get('businessId')
    if (requested && businesses.some(b => b.id === requested)) return requested
    return businesses[0]?.id ?? null
  })
  const [draft, setDraft] = useState<Business | null>(() => {
    const requested = searchParams.get('businessId')
    const first = (requested && businesses.find(b => b.id === requested)) || businesses[0]
    if (!first) return null
    return loadDraft<Business>(`culo_v1_business_draft_${first.id}`) ?? first
  })
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [appearsOnTick, setAppearsOnTick] = useState(0)

  async function handleRemoveTopicFeature(key: string) {
    if (!draft || !key.startsWith('topic:')) return
    const slug = key.slice('topic:'.length)
    const storyIds = getStories({ businessId: draft.id }).map(s => s.id)
    await removeTopicFromStories(storyIds, slug)
    setAppearsOnTick(t => t + 1)
  }

  // Autosave to localStorage as the founder types — if they navigate away or
  // the tab closes before hitting Save, their edits are still there next time.
  useEffect(() => {
    if (!draft) return
    const key = `culo_v1_business_draft_${draft.id}`
    const t = setTimeout(() => saveDraft(key, draft), 600)
    return () => clearTimeout(t)
  }, [draft])

  function selectBusiness(id: string) {
    setActiveId(id)
    const match = businesses.find(b => b.id === id) ?? null
    setDraft(match ? (loadDraft<Business>(`culo_v1_business_draft_${id}`) ?? match) : null)
    setSaved(false)
  }

  async function handleAddBusiness() {
    // Persisted immediately (not just held in local state) — this tab
    // unmounts whenever the founder switches to a different top-level tab
    // (Content, Partners, etc.), which was silently discarding any business
    // added but not yet saved. A blank business is harmless: it has no name
    // or slug yet, so getBusinesses({ publicOnly: true }) won't surface it
    // even though it's technically "published" by default.
    const now = new Date().toISOString()
    const newBiz: Business = {
      id: crypto.randomUUID(),
      slug: '',
      name: '',
      tagline: '',
      description: '',
      logo: '',
      coverImage: '',
      founderId,
      location: founderLocation,
      industry: founderIndustry,
      topics: [],
      offers: [],
      status: 'published',
      featured: false,
      createdAt: now,
    }
    const result = await updateBusiness(newBiz)
    if (result.success) {
      setBusinesses(getBusinesses({ founderId }))
      setActiveId(newBiz.id)
      setDraft(newBiz)
    }
  }

  async function handleDelete() {
    if (!draft) return
    // Never actually saved (still just a local "+ Add business" draft) —
    // nothing in the database to delete, just drop it locally.
    const persisted = getBusinesses({ founderId }).some(b => b.id === draft.id)
    if (!persisted) {
      clearDraft(`culo_v1_business_draft_${draft.id}`)
      const remaining = businesses.filter(b => b.id !== draft.id)
      setBusinesses(remaining)
      setActiveId(remaining[0]?.id ?? null)
      setDraft(remaining[0] ?? null)
      return
    }
    const result = await deleteBusiness(draft.id)
    if (result.success) {
      clearDraft(`culo_v1_business_draft_${draft.id}`)
      const refreshed = getBusinesses({ founderId })
      setBusinesses(refreshed)
      setActiveId(refreshed[0]?.id ?? null)
      setDraft(refreshed[0] ?? null)
    }
  }

  function set<K extends keyof Business>(key: K, value: Business[K]) {
    setDraft(prev => prev ? { ...prev, [key]: value } : prev)
    setSaved(false)
  }

  async function handleSave() {
    if (!draft) return
    setSaving(true)
    const withSlug = { ...draft, slug: draft.slug || slugify(draft.name) }
    const result = await updateBusiness(withSlug)
    setSaving(false)
    if (result.success) {
      setDraft(withSlug)
      setBusinesses(getBusinesses({ founderId }))
      setSaved(true)
      clearDraft(`culo_v1_business_draft_${withSlug.id}`)
      setTimeout(() => setSaved(false), 2500)
    }
  }

  function toggleTopic(topic: Topic) {
    if (!draft) return
    const has = draft.topics.some(t => t.id === topic.id)
    set('topics', has ? draft.topics.filter(t => t.id !== topic.id) : [...draft.topics, topic])
  }

  return (
    <div className="flex flex-col gap-5">
      <TabIntro>
        Every business you run — logo, description, where you work and what you offer, so your target
        audience can find you.
      </TabIntro>

      <div className="flex flex-wrap gap-2">
        {businesses.map(b => {
          // Read the live draft's name — for the active tab, straight from
          // state; for any other tab, from its autosaved draft (same one
          // selectBusiness reloads) — the businesses array itself only
          // refreshes after Save, so switching tabs without saving used to
          // make an in-progress name flash back to "Untitled business".
          const liveName = activeId === b.id
            ? draft?.name
            : (loadDraft<Business>(`culo_v1_business_draft_${b.id}`) ?? b).name
          return (
            <button key={b.id} onClick={() => selectBusiness(b.id)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                activeId === b.id ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#6B7280] border-[#E8E4DD] hover:border-[#B5552E]/50'
              }`}>
              {liveName || 'Untitled business'}
            </button>
          )
        })}
        <button onClick={() => void handleAddBusiness()}
          className="px-3 py-1.5 rounded-lg text-sm font-semibold text-[#B5552E] border border-dashed border-[#B5552E]/50 hover:bg-[#FDF6F3] transition-colors">
          + Add business
        </button>
      </div>

      {!draft ? (
        <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-8 text-center">
          <p className="text-sm font-semibold text-[#2D2A26]">No businesses yet.</p>
          <p className="text-xs text-[#9CA3AF] mt-1">Add one above to get started.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-5 flex flex-col gap-5">
          <div className="flex justify-end -mb-2">
            <ConfirmButton
              label="Delete"
              confirmLabel="Yes, delete"
              message={`Delete ${draft.name || 'this business'}? This can't be undone.`}
              onConfirm={() => void handleDelete()}
              className="text-xs text-[#9CA3AF] hover:text-red-500 transition-colors"
            />
          </div>
          <Field label="Business Name">
            <input type="text" value={draft.name} onChange={e => set('name', e.target.value)} className={inputClass} />
          </Field>
          <Field label="Tagline">
            <input type="text" value={draft.tagline} onChange={e => set('tagline', e.target.value)} className={inputClass} placeholder="One line — what you do, in plain words" />
          </Field>
          <Field label="Description">
            <div className="flex items-start gap-2">
              <textarea value={draft.description} onChange={e => set('description', e.target.value)} rows={4} className={inputClass + ' resize-y flex-1'} />
              <DictationMicButton value={draft.description} onChange={v => set('description', v)} />
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Logo">
              <MediaUpload value={draft.logo} onChange={v => set('logo', v)} label="Upload logo" aspect="logo"
                uploadOptions={{ founderId, businessId: draft.id, usageType: 'business-logo' }} />
            </Field>
            <Field label="Cover Image">
              <MediaUpload value={draft.coverImage} onChange={v => set('coverImage', v)} label="Upload cover" aspect="wide"
                uploadOptions={{ founderId, businessId: draft.id, usageType: 'business-cover' }} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Location">
              <select value={draft.location.id} onChange={e => { const l = locations.find(x => x.id === e.target.value); if (l) set('location', l) }} className={inputClass}>
                {draft.location.id === 'unset' && <option value="unset" disabled>Select a location…</option>}
                {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <Field label="Industry">
              <select value={draft.industry.id} onChange={e => { const i = industries.find(x => x.id === e.target.value); if (i) set('industry', i) }} className={inputClass}>
                {draft.industry.id === 'unset' && <option value="unset" disabled>Select an industry…</option>}
                {industries.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Topics">
            <div className="flex flex-wrap gap-2 mt-1">
              {allTopics.map(topic => {
                const active = draft.topics.some(t => t.id === topic.id)
                return (
                  <button key={topic.id} onClick={() => toggleTopic(topic)}
                    className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${
                      active ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#4B4845] border-[#E8E4DD] hover:border-[#B5552E]/50'
                    }`}>
                    {topic.name}
                  </button>
                )
              })}
            </div>
          </Field>

          <Field label="Target Audience" hint="Who this business is actually for, in your own words — e.g. 'busy mums in their 30s-40s' or 'trades businesses under 10 staff'.">
            <input type="text" value={draft.targetAudience ?? ''} onChange={e => set('targetAudience', e.target.value || undefined)} className={inputClass} placeholder="Who you serve…" />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Website">
              <input type="url" value={draft.website ?? ''} onChange={e => set('website', e.target.value || undefined)} className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="Instagram">
              <input type="url" value={draft.instagram ?? ''} onChange={e => set('instagram', e.target.value || undefined)} className={inputClass} placeholder="https://…" />
            </Field>
          </div>

          <Field label="Additional links" hint="Add more accounts, including more than one of the same kind.">
            <SocialLinksEditor links={draft.socialLinks ?? []} onChange={v => set('socialLinks', v)} />
          </Field>

          <div className="flex items-center justify-between pt-2 border-t border-[#E8E4DD]">
            <div>
              <p className="text-sm font-medium text-[#2D2A26]">Visible on the public site</p>
              <p className="text-xs text-[#9CA3AF] mt-0.5">Takes effect when you hit Save.</p>
            </div>
            <button
              onClick={() => set('status', draft.status === 'published' || draft.status === 'featured' ? 'draft' : 'published')}
              className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                draft.status === 'published' || draft.status === 'featured' ? 'bg-[#B5552E]' : 'bg-[#E8E4DD]'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                draft.status === 'published' || draft.status === 'featured' ? 'translate-x-6' : 'translate-x-1'
              }`} />
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E8E4DD]">
            <div className="flex items-center gap-3">
              <button onClick={() => void handleSave()} disabled={saving}
                className="px-4 py-2 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-60 transition-colors">
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              {saved && <p className="text-sm text-[#5E6B4A] font-medium">Saved ✓</p>}
            </div>
            <ConfirmButton
              label="Delete"
              confirmLabel="Yes, delete"
              message={`Delete ${draft.name || 'this business'}? This can't be undone.`}
              onConfirm={() => void handleDelete()}
              className="text-xs text-[#9CA3AF] hover:text-red-500 transition-colors"
            />
          </div>
        </div>
      )}

      {/* Appears On — read-only, where this business is already surfaced. */}
      {draft && (() => {
        void appearsOnTick
        const appearsOn = getBusinessAppearsOn(draft.id)
        return appearsOn.length > 0 ? (
          <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-5 flex flex-col gap-3">
            <div>
              <p className="text-sm font-semibold text-[#2D2A26]">Appears On</p>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Every public page this business currently shows up on — its own page, the Businesses
                directory (the full list of every Village business), the owning founder's profile,
                any topic pages its stories are actually tagged with (only shown once that topic page
                is live), and the homepage if featured. These are different pages, not duplicates.
              </p>
            </div>
            <AppearsOnPanel locations={appearsOn} onToggle={key => void handleRemoveTopicFeature(key)} />
          </div>
        ) : null
      })()}

      {/* Discovery lives under the Discovery tab, alongside the founder's
          own discovery settings, instead of being buried here. */}
      {draft && (
        <Link
          to="/dashboard/profile?tab=discovery"
          className="text-sm font-semibold text-[#B5552E] hover:underline"
        >
          Manage Discovery for this business →
        </Link>
      )}

      {/* Content — same idea as Profile's Content tab, scoped to this
          business. No connector forms here: bring content in from Import,
          this is just where it shows up once it's tagged to this business. */}
      {draft && (() => {
        const businessStories = getStories({ businessId: draft.id })
        const businessImports = importedContentService.getAll({ businessId: draft.id })
        if (businessImports.length === 0 && businessStories.length === 0) return null
        return (
          <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-5 flex flex-col gap-4">
            <div>
              <p className="text-sm font-semibold text-[#2D2A26]">Content</p>
              <p className="text-xs text-[#9CA3AF] mt-0.5">Imported and published content tagged to this business.</p>
            </div>
            <div className="flex flex-col gap-3">
                {businessImports.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide mb-1.5">Imported</p>
                    <div className="border border-[#E8E4DD] rounded-lg divide-y divide-[#F3EDE6]">
                      {businessImports.map(item => (
                        <Link key={item.id} to={`/dashboard/import-content?edit=${item.id}`}
                          className="flex items-center gap-3 px-3 py-2.5 hover:bg-[#FBF8F4] transition-colors">
                          {item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className="w-8 h-8 rounded object-cover shrink-0 bg-[#F3EDE6]" />}
                          <p className="text-xs font-medium text-[#2D2A26] truncate flex-1">{item.title}</p>
                          <span className="text-[10px] text-[#9CA3AF] shrink-0">{IMPORT_PLATFORM_LABELS[item.sourcePlatform]}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                {businessStories.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide mb-1.5">Published</p>
                    <div className="border border-[#E8E4DD] rounded-lg divide-y divide-[#F3EDE6]">
                      {businessStories.map(story => (
                        <Link key={story.id} to={`/dashboard/profile?tab=content&contentSubTab=published&storyId=${story.id}`}
                          className="flex items-center gap-3 px-3 py-2.5 hover:bg-[#FBF8F4] transition-colors">
                          <img src={story.coverImage} alt="" className="w-8 h-8 rounded object-cover shrink-0 bg-[#F3EDE6]" />
                          <p className="text-xs font-medium text-[#2D2A26] truncate flex-1">{story.title}</p>
                          <span className="text-[10px] text-[#9CA3AF] shrink-0">{story.status}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          </div>
        )
      })()}

      {/* Bottom Save — the page got long enough (Services, Appears On,
          Discovery & Partnerships) that Save being only at the top meant
          scrolling all the way back up after editing anything further down. */}
      {draft && (
        <div className="flex items-center gap-3 pt-2">
          <button onClick={() => void handleSave()} disabled={saving}
            className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-60 transition-colors">
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saved && <p className="text-sm text-[#5E6B4A] font-medium">Saved ✓</p>}
        </div>
      )}
    </div>
  )
}

// ─── Social links (multi-entry) ────────────────────────────────────────────────

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  linkedin: 'LinkedIn', instagram: 'Instagram', facebook: 'Facebook',
  'facebook-page': 'Facebook Page', youtube: 'YouTube', tiktok: 'TikTok',
  x: 'X', threads: 'Threads', podcast: 'Podcast', newsletter: 'Newsletter', custom: 'Custom Link',
}
const PLATFORM_ORDER: SocialPlatform[] = ['linkedin', 'instagram', 'facebook', 'facebook-page', 'youtube', 'tiktok', 'x', 'threads', 'podcast', 'newsletter', 'custom']

function SocialLinksEditor({ links, onChange }: { links: SocialLink[]; onChange: (links: SocialLink[]) => void }) {
  function add() {
    onChange([...links, { id: `link-${Date.now()}`, platform: 'instagram', url: '' }])
  }
  function update(i: number, patch: Partial<SocialLink>) {
    onChange(links.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  }
  function remove(i: number) {
    onChange(links.filter((_, idx) => idx !== i))
  }
  return (
    <div className="flex flex-col gap-2">
      {links.map((link, i) => (
        <div key={link.id} className="flex items-center gap-2">
          <select
            value={link.platform}
            onChange={e => update(i, { platform: e.target.value as SocialPlatform })}
            className="border border-[#E8E4DD] rounded-lg px-2 py-2 text-xs bg-white shrink-0"
          >
            {PLATFORM_ORDER.map(p => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
          </select>
          {link.platform === 'custom' && (
            <input type="text" value={link.label ?? ''} onChange={e => update(i, { label: e.target.value })}
              placeholder="Label" className={inputClass + ' max-w-[120px]'} />
          )}
          <input type="url" value={link.url} onChange={e => update(i, { url: e.target.value })}
            placeholder="https://…" className={inputClass} />
          <button onClick={() => remove(i)} className="text-xs text-[#9CA3AF] hover:text-red-500 shrink-0 px-1">✕</button>
        </div>
      ))}
      <button onClick={add} className="text-xs font-semibold text-[#B5552E] hover:underline text-left mt-1">
        + Add a link
      </button>
    </div>
  )
}

// FAQEditor is now the shared components/dashboard/FAQEditor.tsx — used here
// and under each Service in the Business workspace.

// A founder's URL is meant to be captured on /join/setup, which kicks off
// runOnboardingResearch automatically — by the time someone reaches
// Profile, bio and a first article should already be written. This is the
// fallback for whenever that didn't happen (skipped setup some other way,
// research failed silently, a curated/imported founder with no research
// ever run) — same pipeline, triggered by hand instead of hidden behind a
// loading screen.
// Lives on Overview/Identity, not Content — this is where a founder fills
// in who they are, same place as the rest of their Identity fields, not
// buried in the content-review tab. Also lists every link already brought
// in through Import (every distinct ImportedContent source, any platform)
// so it's obvious at a glance what Culo already has to work with.
// A rough estimate, not a guarantee — research genuinely varies run to run
// (how much a web search actually turns up). Counting down from a real
// timestamp (researchRequestedAt, set the moment runFounderResearch
// actually starts) means a reload mid-run still shows accurate time left
// instead of restarting the countdown from scratch.
const RESEARCH_ESTIMATE_SECONDS = 90

function ResearchingIndicator({ requestedAt }: { requestedAt?: string }) {
  const [, forceTick] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => forceTick(t => t + 1), 1000)
    return () => clearInterval(interval)
  }, [])

  const elapsed = requestedAt ? Math.floor((Date.now() - new Date(requestedAt).getTime()) / 1000) : 0
  const remaining = Math.max(0, RESEARCH_ESTIMATE_SECONDS - elapsed)

  return (
    <div className="bg-[#F8F5F0] border border-[#E8E4DD] rounded-xl px-5 py-4 flex items-center gap-3">
      <span className="w-2.5 h-2.5 rounded-full bg-[#B5552E] animate-pulse shrink-0" aria-hidden="true" />
      <div>
        <p className="text-sm font-semibold text-[#2D2A26]">Culo is researching and writing your bio and first article</p>
        <p className="text-xs text-[#9CA3AF] mt-0.5">
          {remaining > 0 ? `About ${remaining}s left` : 'Almost done'} — you can keep using the rest of the
          dashboard in the meantime, this will fill in on its own.
        </p>
      </div>
    </div>
  )
}

// Every Profile tab ends with this — the funnel is Profile (fill in who
// you are) → Import (bring content in) → Content (review/publish), so no
// matter which tab a founder's looking at, there's always a next step
// pointing at the middle of that chain.
function ImportContentCTA() {
  return (
    <Link
      to="/dashboard/import-content"
      className="block bg-[#2D2A26] rounded-2xl px-8 py-6 hover:bg-[#1a1815] transition-colors"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <p className="font-heading text-xl font-semibold text-white leading-snug">
          Ready to bring your content in? Import from YouTube, podcasts, Instagram and more.
        </p>
        <span className="flex-shrink-0 px-6 py-3 bg-[#B5552E] text-white text-base font-semibold rounded-xl">
          Import content
        </span>
      </div>
    </Link>
  )
}

// A standard RSS 2.0 feed of this founder's own published/featured
// stories, served by the founder-rss Edge Function via vercel.json's
// rewrite — handy for a founder who wants to pipe their articles into a
// newsletter tool, another site, or any RSS reader.
function RssFeedCard({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false)
  const url = `https://www.culovillage.com/founders/${slug}/rss.xml`
  function handleCopy() {
    void navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#2D2A26] mb-1">RSS Feed</p>
        <p className="text-xs font-mono text-[#6B7280] truncate">{url}</p>
        <p className="text-xs text-[#6B7280] mt-2">
          Connect your LinkedIn to{' '}
          <a
            href="https://get.content360.io/lifetime-page-3411?am_id=Batchaiworkflow"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#B5552E] hover:underline"
          >
            Content 360
          </a>
          , then add your RSS feed link in for automatic post shares.
        </p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors"
      >
        {copied ? 'Copied ✓' : 'Copy link'}
      </button>
    </div>
  )
}

// Shown only until a founder's actually published something — the old
// /join/setup had a "Step 2 of 3" tracker, lost when that page stopped
// being a forced gate. This replaces it on Profile instead, so a
// brand-new founder with zero context still knows where they are in the
// whole thing (not just this one page) and that there's more after
// research — permanently gone once they've actually published, so it's
// never clutter for an established founder.
function OnboardingSteps({ researched, imported, published }: { researched: boolean; imported: boolean; published: boolean }) {
  const steps = [
    { label: 'Sign up', done: true },
    { label: 'Research', done: researched },
    { label: 'Import', done: imported },
    { label: 'Publish', done: published },
  ]
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {steps.map((step, i) => (
        <div key={step.label} className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
            step.done ? 'bg-[#5E6B4A]/10 text-[#5E6B4A]' : 'bg-[#F3EDE6] text-[#9CA3AF]'
          }`}>
            {step.done ? '✓' : i + 1} {step.label}
          </div>
          {i < steps.length - 1 && <span className="w-4 h-px bg-[#E8E4DD] shrink-0" aria-hidden="true" />}
        </div>
      ))}
    </div>
  )
}

function ResumeResearchBanner({ founder, onDone }: { founder: Founder; onDone: () => void }) {
  // founder.name starts as the email's local part at signup (see joinFlow
  // -> "name: email.split('@')[0]"), e.g. "shakasdesigner" — a handle, not
  // a real name, and research run on that alone finds nothing (confirmed
  // real: "shakasdesigner" + "@shakasdesigner" as both fields came back
  // empty). A real full name is almost always two-plus words; a handle
  // essentially never is — leaving the field pre-filled with it reads as
  // "this is already filled in, nothing to do here" and buries the one
  // thing that actually helps research the most. Starting it blank
  // instead makes it obvious something real still needs typing in.
  const looksLikeHandle = !founder.name.trim().includes(' ')
  const [name, setName] = useState(looksLikeHandle ? '' : founder.name)
  const [links, setLinks] = useState<Record<OnboardingLinkKey, string>>({
    website: founder.website ?? '', instagram: founder.instagram ?? '',
    linkedin: founder.linkedin ?? '', youtube: founder.youtube ?? '',
  })
  const [photo, setPhoto] = useState<string | undefined>(undefined)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRun() {
    if (!name.trim()) { setError('Add your full name first.'); return }
    const normalized = Object.fromEntries(
      ONBOARDING_LINK_FIELDS.map(f => [f.key, normalizeOnboardingLink(links[f.key])]),
    ) as Record<OnboardingLinkKey, string>
    const filled = ONBOARDING_LINK_FIELDS.filter(f => normalized[f.key])
    if (filled.length === 0) { setError('Add at least one real link — website, Instagram, LinkedIn or YouTube.'); return }

    // Name, photo and every link field save immediately here, same as Run
    // research itself — one single action, not a separate trip to the
    // page's own Save button. Research can write a bio and an article, but
    // never a real photo, so collecting it right alongside the links keeps
    // this to one step instead of two.
    const updates: Partial<Founder> = {
      website:   normalized.website || founder.website,
      instagram: normalized.instagram || founder.instagram,
      linkedin:  normalized.linkedin || founder.linkedin,
      youtube:   normalized.youtube || founder.youtube,
    }
    if (name.trim() !== founder.name) {
      updates.name = name.trim()
      updates.slug = uniqueFounderSlug(name.trim(), founder.id)
    }
    if (photo) updates.avatar = photo
    await updateFounder({ ...founder, ...updates })

    for (const f of ONBOARDING_LINK_FIELDS) {
      if (f.prefill && normalized[f.key]) setConnectPrefill(founder.id, f.prefill, normalized[f.key])
    }

    setRunning(true)
    setError(null)
    await runOnboardingResearch(founder.id, normalized[filled[0].key])
    setRunning(false)
    onDone()
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-lg font-bold text-[#2D2A26]">Let's write your bio and a CULO article to build your online presence</p>
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="shrink-0">
          <MediaUpload
            value={photo}
            onChange={v => setPhoto(v || undefined)}
            label="Add a photo"
            aspect="square"
            uploadOptions={{ founderId: founder.id, usageType: 'profile-photo' }}
          />
        </div>
        <div className="flex-1 flex flex-col gap-3">
          <div>
            <label className="block text-xs font-bold text-[#6B7280] mb-1">Full name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Your full name"
              className="w-full px-4 py-3 rounded-xl border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
            />
          </div>
          <p className="text-xs text-[#9CA3AF]">Add at least one real link — the more you give us, the better we can find and verify you.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ONBOARDING_LINK_FIELDS.map(f => (
              <div key={f.key}>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">{f.label}</label>
                <p className="text-[11px] text-[#9CA3AF] mb-1">{f.hint}</p>
                <input
                  type="text"
                  value={links[f.key]}
                  onChange={e => {
                    const value = e.target.value
                    setLinks(prev => ({ ...prev, [f.key]: value }))
                    // Only ever fills in an empty Name field — never
                    // overwrites something the founder already typed.
                    if (f.key === 'linkedin' && !name.trim()) {
                      const derived = nameFromLinkedinUrl(value)
                      if (derived) setName(derived)
                    }
                  }}
                  placeholder={f.placeholder}
                  className="w-full px-4 py-3 rounded-xl border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E] transition-colors"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            <button
              onClick={() => void handleRun()}
              disabled={running}
              className="px-6 py-3 rounded-xl bg-[#B5552E] text-white text-sm font-bold hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
            >
              {running ? 'Researching…' : 'Confirm & run research'}
            </button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </div>
    </div>
  )
}

// ─── DashboardProfilePage ──────────────────────────────────────────────────────

export function DashboardProfilePage() {
  const { user, loading: authLoading } = useAuth()
  // "Rewrite with AI" for a whole blog is real per-call spend, so it's a
  // CAPO-staff tool now — founders dictate (free) or use the auto-drafted
  // Bio instead. (The old email allowlist still opens it for named testers.)
  const canUseVoiceRewrite = canUseRewrite(user?.role)
    || VOICE_REWRITE_EMAILS.includes(user?.email?.trim().toLowerCase() ?? '')
  const [bioGenerating, setBioGenerating] = useState(false)
  // Moved here from Import Content — every signup lands on Profile first
  // now (see JoinConfirmPage), so this is where a founder actually
  // answers the Creatives waitlist question, before ever reaching Import.
  const [waitlistAnswer, setWaitlistAnswer] = useState<'yes' | 'no' | null>(null)
  async function handleWaitlistAnswer(answer: 'yes' | 'no') {
    setWaitlistAnswer(answer)
    const live = currentFounder ? getFounder(currentFounder.id) : undefined
    if (!live) return
    await updateFounder({ ...live, creativesWaitlistAnswer: answer, creativesWaitlistAnsweredAt: new Date().toISOString() })
  }
  const navigate = useNavigate()
  const location = useLocation()
  const welcomeBack = Boolean((location.state as { welcomeBack?: boolean } | null)?.welcomeBack)
  const [searchParams, setSearchParams] = useSearchParams()
  // Culo Members → "Manage content" — lets CAPO staff open and directly
  // edit/rewrite/publish a specific founder's own content, instead of only
  // ever seeing their own dashboard here. Confirmed real need: Lydia said
  // yes to having her thin published posts rewritten, and there was
  // previously no way into her content without logging in as her (RLS only
  // allowed a founder to write their own row — see migration 048, which
  // adds is_village_admin()-gated write policies alongside the existing
  // admin-read ones, so these writes actually persist instead of being
  // silently rejected). Only ever honoured for CAPO roles — a plain founder
  // passing this param for someone else just falls through to their own.
  const canManageOthers = hasAnyCapoAccess(user?.role)
  const managedFounderId = searchParams.get('manageFounderId')
  const ownFounder = getCurrentFounder(user)
  const managedFounder = managedFounderId && canManageOthers ? getFounder(managedFounderId) : null
  const currentFounder = managedFounder ?? ownFounder
  const isManagingOther = !!managedFounder && managedFounder.id !== ownFounder?.id
  // Same gate as DashboardImportContentPage's own EditForm usage — Shakas's
  // own account or CAPO staff only, not a general founder feature yet.
  const canSearchAnswer = currentFounder?.slug === 'shakas-designer'
    || user?.email?.trim().toLowerCase() === 'support@prettycoolmarketing.com'
    || hasAnyCapoAccess(user?.role)
  const [draft, setDraft]   = useState<Founder | null>(() => {
    if (!currentFounder) return null
    const saved = loadDraft<Founder>(`culo_v1_profile_draft_${currentFounder.id}`)
    return saved ?? { ...currentFounder }
  })
  // Same sync-timing fix as DashboardCreativesPage: getCurrentFounder reads
  // the local cache, which syncUserDataFromSupabase populates in the
  // background and isn't awaited by AuthContext's own `loading` flag. A
  // founder who genuinely has a profile could still hit the "no profile"
  // state below on a fresh tab/reload before that sync lands. Poll for up
  // to ~10s before trusting "no founder" as real.
  const [syncTick, setSyncTick] = useState(0)
  useEffect(() => {
    if (authLoading || currentFounder || syncTick >= 20) return
    const timer = setTimeout(() => setSyncTick(t => t + 1), 500)
    return () => clearTimeout(timer)
  }, [authLoading, currentFounder, syncTick])
  // While research is running in the background (see runOnboardingResearch),
  // nothing re-renders this page on its own once it finishes — the
  // "Culo is researching…" indicator below would otherwise sit there
  // forever until a manual reload, even after the bio/article are already
  // done. Polls the live founder record every few seconds, only while
  // actually researching, and refreshes draft the moment it's done.
  useEffect(() => {
    if (draft?.onboardingStatus !== 'researching') return
    const interval = setInterval(() => {
      const fresh = getFounder(draft.id)
      if (fresh && fresh.onboardingStatus !== 'researching') setDraft(fresh)
    }, 3000)
    return () => clearInterval(interval)
  }, [draft?.id, draft?.onboardingStatus])
  const [editingLibraryItem, setEditingLibraryItem] = useState<LibraryItem | null>(null)
  // draft's useState initializer above only ever runs once, on this
  // component's first mount — switching accounts without a full page
  // reload (log out, log back in as someone else, in the same tab) left
  // `draft` frozen on whichever founder was current when the page first
  // mounted, silently showing one logged-in user another founder's private
  // dashboard: their content list, edit/delete controls, everything. This
  // resyncs draft the moment currentFounder actually changes to a
  // different id, instead of only ever reading it once.
  useEffect(() => {
    setDraft(prev => {
      if (!currentFounder) return null
      if (prev?.id === currentFounder.id) return prev
      const saved = loadDraft<Founder>(`culo_v1_profile_draft_${currentFounder.id}`)
      return saved ?? { ...currentFounder }
    })
  }, [currentFounder?.id])
  const [saved, setSaved]   = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  // Runs research straight from whatever's already on the founder record
  // (bio, business, LinkedIn/Instagram/etc. fields, any imported content) —
  // for a founder past the initial research/manual-entry choice who just
  // wants to try again, without going back to the name/link prompt they've
  // already moved on from.
  // The explicit "Write bio and article from research" next step — Research
  // and Write are two separate, visible actions (matching the Sign up ->
  // Research -> Import -> Publish stepper above) instead of Write
  // happening invisibly bundled inside Research. Research already writes
  // automatically when it clears the Risk Gate (no reason to make a
  // founder click twice when it just works) — this is for everything
  // else: a blocked run, or coming back later to try writing again.
  const [writingFromResearch, setWritingFromResearch] = useState(false)
  async function handleWriteFromResearch() {
    if (!draft) return
    setWritingFromResearch(true)
    await writeOnboardingDraftsFromResearch(draft.id)
    setWritingFromResearch(false)
    const fresh = getFounder(draft.id)
    if (fresh) setDraft(fresh)
  }

  const [runningDirect, setRunningDirect] = useState(false)
  const [directResearchNote, setDirectResearchNote] = useState<string | null>(null)
  async function handleRunResearchDirect() {
    if (!draft) return
    setRunningDirect(true)
    setDirectResearchNote(null)
    const research = await runFounderResearch(draft.id)
    if (!research.success) {
      setDirectResearchNote(research.error ?? 'Research failed — please try again.')
    } else {
      const bioResult = await writeProfileBio(draft.id)
      if (bioResult.success && bioResult.item) {
        await runAudit(bioResult.item)
        // auto_publish_allowed is the Risk Gate's own verdict — same check
        // as every other research path (FounderEditModal's BioDraftBlock,
        // runFullEditorialPipeline, onboarding). Missed here originally:
        // this wrote nothing to founder.bio at all, gate or no gate — a
        // low-confidence run shouldn't publish straight to the live
        // profile any more here than it does anywhere else.
        if (bioResult.item.auto_publish_allowed && bioResult.item.draft_content?.body) {
          const latest = getFounder(draft.id) ?? draft
          if (!latest.bioManuallySet) {
            await updateFounder({ ...latest, bio: bioResult.item.draft_content.body })
            setDirectResearchNote('Bio updated from research.')
          } else {
            setDirectResearchNote('You\'ve already written your own bio, so research left it as-is. Edit it above if you want to change it.')
          }
        } else {
          setDirectResearchNote('Couldn\'t confidently verify who you are from what\'s available — try adding a real link (LinkedIn, website, YouTube) and run again.')
        }
      }
    }
    setRunningDirect(false)
    const fresh = getFounder(draft.id)
    if (fresh) setDraft(fresh)
  }
  const [tab, setTabState]  = useState(() => searchParams.get('tab') ?? 'overview')
  // Keeps the URL's ?tab= in sync with whichever tab is actually showing —
  // the sidebar's "Content" vs "Profile" links tell which one is active by
  // reading this param, so without this they'd both go stale (or both read
  // as active) the moment a founder clicks a tab inside the page itself
  // rather than arriving via a link that already set it.
  function setTab(next: string) {
    setTabState(next)
    setSearchParams(prev => {
      const p = new URLSearchParams(prev)
      if (next === 'overview') p.delete('tab')
      else p.set('tab', next)
      return p
    }, { replace: true })
  }
  const [faqSuggestions, setFaqSuggestions] = useState<BlogQaPair[] | null>(null)
  // "Imported content" (the raw, platform-filtered list) is reachable from
  // its own sidebar link right under Import now, not one of the main
  // Content tabs — it's still this same subtab under the hood (still
  // "manageable from Content", just not first in line), so URLs/links to it
  // keep working exactly as before. Ready/Needs more take its place as the
  // two tabs a founder actually needs day-to-day: what's good to publish
  // right now, and what still needs work before it can be.
  const [contentSubTab, setContentSubTab] = useState<'ready' | 'review' | 'published' | 'series'>(() =>
    searchParams.get('contentSubTab') === 'published' || searchParams.get('storyId')
      ? 'published'
      : searchParams.get('contentSubTab') === 'series'
        ? 'series'
        : searchParams.get('contentSubTab') === 'review'
          ? 'review'
          : 'ready'
  )
  const [readyChecked, setReadyChecked] = useState<Set<string>>(new Set())
  const [publishedChecked, setPublishedChecked] = useState<Set<string>>(new Set())
  // Cancel Creatives / Delete Profile — both a two-step "tell us why, then
  // confirm" flow rather than one click, so neither happens by accident.
  const [cancelFlowOpen, setCancelFlowOpen] = useState(false)
  const [newAffiliateName, setNewAffiliateName] = useState('')
  const [newAffiliateUrl, setNewAffiliateUrl] = useState('')
  const [detectedBrands, setDetectedBrands] = useState<string[] | null>(null)
  const [detectingBrands, setDetectingBrands] = useState(false)
  const [detectBrandsError, setDetectBrandsError] = useState<string | null>(null)
  const [cancelAnswer, setCancelAnswer] = useState('')
  const [cancelSubmitting, setCancelSubmitting] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [deleteFlowOpen, setDeleteFlowOpen] = useState(false)
  const [deleteAnswer, setDeleteAnswer] = useState('')
  const [deleteSubmitting, setDeleteSubmitting] = useState(false)
  const [publishedBulkBusy, setPublishedBulkBusy] = useState(false)
  const [publishedRegenProgress, setPublishedRegenProgress] = useState<{ done: number; total: number } | null>(null)
  const [readyBulkPublishing, setReadyBulkPublishing] = useState(false)
  // Guards against the exact race that caused a published item to show up
  // twice: the per-row status <select> had no disabled/busy state, so a
  // second trigger on the same item (another click on the dropdown, or the
  // bulk "Publish in the Village" button firing while a row's own publish
  // was still in flight) could both read the item's still-stale
  // relatedStoryId === undefined and each independently build and publish
  // a separate Story for it. Tracks which item IDs currently have a
  // publish in progress so a second trigger on the same item is ignored
  // instead of racing.
  const [publishingIds, setPublishingIds] = useState<Set<string>>(new Set())
  const [limitModal, setLimitModal] = useState<null | 'imported' | 'self'>(null)
  const [editingStoryId, setEditingStoryId] = useState<string | null>(() => searchParams.get('storyId'))
  const [editingImportedId, setEditingImportedId] = useState<string | null>(null)
  // Opening "Edit this story" swaps the whole Published list out for the
  // editor (it's shorter than the list), which used to leave the page
  // scrolled somewhere that no longer lined up with anything once the list
  // came back — founder had to hunt for whichever story they were up to.
  // Remember exactly where they were, restore it the instant the editor
  // closes (save, delete or the X), so they land back on the same row.
  const preEditScrollY = useRef<number | null>(null)
  function openStoryEditor(id: string) {
    preEditScrollY.current = window.scrollY
    setEditingStoryId(id)
    // Defensive: a stale editImportedId already sitting in the URL (from a
    // previous imported-content edit whose own close never cleared it)
    // would otherwise sit there unnoticed until some other action's
    // setSearchParams merge brought it back into play.
    setSearchParams(prev => {
      const p = new URLSearchParams(prev)
      p.delete('editImportedId')
      return p
    }, { replace: true })
  }
  function closeStoryEditor() {
    setEditingStoryId(null)
    const y = preEditScrollY.current
    preEditScrollY.current = null
    if (y != null) requestAnimationFrame(() => window.scrollTo({ top: y }))
    // Without this, storyId stayed in the URL bar after closing — invisible
    // until the founder later opened a *different* imported-content item via
    // openInImported, whose setSearchParams merges onto whatever's already
    // there. That left both storyId and editImportedId in the URL at once,
    // and the sync effect that reads them back out picks storyId first —
    // so the editor reopened showing this old story instead of the new
    // item they'd actually just clicked on.
    setSearchParams(prev => {
      const p = new URLSearchParams(prev)
      p.delete('storyId')
      return p
    }, { replace: true })
  }
  const [importedEditDraft, setImportedEditDraft] = useState<ImportedContent | null>(null)
  const [importedSaveError, setImportedSaveError] = useState<string | null>(null)
  const [importedSavedFlash, setImportedSavedFlash] = useState(false)
  const [importedAdvancedSaving, setImportedAdvancedSaving] = useState(false)
  const [importedRegenProgress, setImportedRegenProgress] = useState<{ done: number; total: number } | null>(null)
  const [culoArticleProgress, setCuloArticleProgress] = useState<{ done: number; total: number } | null>(null)
  const [importedTick, setImportedTick] = useState(0)
  // Content reads imported_content/stories purely from the local cache
  // (importedContentService.getAll/getStories) by default, which can be
  // stale or missing rows outright for an account with a lot of data (the
  // same staleness issue behind a real duplicate-import bug fixed
  // earlier). Merging a fresh pull back into that SAME shared cache
  // turned out not to be enough on its own — confirmed real: for this
  // founder specifically, the shared cache (holding this founder's 1000+
  // imports plus everything else a CAPO session caches platform-wide) is
  // large enough that the write-back can silently exceed localStorage's
  // quota and never actually persist, even though the fetch itself
  // succeeded. Held in plain component state instead, bypassing
  // localStorage entirely for Content's own display — nothing here can
  // silently fail to show up because of a quota problem elsewhere.
  const [freshFounderImported, setFreshFounderImported] = useState<ImportedContent[] | null>(null)
  const [freshFounderStories, setFreshFounderStories] = useState<Story[] | null>(null)
  useEffect(() => {
    if (tab !== 'content' || !draft?.id || !isSupabaseConfigured || !supabase) return
    const founderId = draft.id
    // Also re-runs whenever importedTick bumps (every edit/publish/delete
    // in this tab already does that) — keeps this founder-scoped snapshot
    // current after a write, not just once when the tab first opens.
    // Safe from a refetch loop: this effect only ever READS importedTick
    // as a dependency, it never sets it itself.
    void Promise.all([
      supabase.from('imported_content').select('data').eq('founder_id', founderId),
      supabase.from('stories').select('data').eq('founder_id', founderId),
    ]).then(([importedRes, storiesRes]) => {
      if (!importedRes.error && importedRes.data) setFreshFounderImported(importedRes.data.map(r => r.data as ImportedContent))
      if (!storiesRes.error && storiesRes.data) setFreshFounderStories(storiesRes.data.map(r => r.data as Story))
    })
  }, [tab, draft?.id, importedTick])
  const [discoveryBizId, setDiscoveryBizId] = useState<string | null>(null)
  const [publishedSort, setPublishedSort] = useState<'newest' | 'oldest'>('newest')
  // Rendering every published story at once was fine for a founder with a
  // handful of them, but an account with hundreds (confirmed: the admin's
  // own founder record has 260+) means hundreds of rows — each with an
  // image, checkbox and action buttons — all mounting at once. A phone's
  // weaker CPU/memory can make that read as "my content isn't showing" at
  // all rather than just slow, where desktop just about gets away with it.
  const [publishedVisibleCount, setPublishedVisibleCount] = useState(50)
  const [activeSeriesId, setActiveSeriesId] = useState<string | null>(null)
  const [addingSeries, setAddingSeries] = useState(false)
  const [newSeriesTitle, setNewSeriesTitle] = useState('')
  const [, forceBusinessRefresh] = useState(0)

  // A recommendation link can point back at this same page with new query
  // params (e.g. "?tab=content&storyId=X") — since it's the same route,
  // React Router doesn't remount us, so the `useState(() => searchParams...)`
  // initializers above only ever fire once. Without this, clicking such a
  // link while already on Profile silently does nothing.
  useEffect(() => {
    // Always sync exactly to the URL, including the "no ?tab= at all" case
    // (the bare Profile link) — only reacting when a value is present meant
    // clicking Profile from Content (or any other tab) left the page still
    // showing whatever tab was active before, since the param was simply
    // absent rather than set to 'overview'.
    setTabState(searchParams.get('tab') ?? 'overview')
    const storyId = searchParams.get('storyId')
    const editImportedId = searchParams.get('editImportedId')
    if (storyId) {
      setContentSubTab('published')
      setEditingStoryId(storyId)
    } else if (editImportedId) {
      // Advanced Edit opens over whichever subtab the founder was already
      // on (Ready, Needs More Value, whatever) — it used to force a
      // dedicated "imported" tab just to host this popup, which is the
      // tab this comment used to describe before it was removed.
      // Same stale-cache issue fixed elsewhere on this page — the cache
      // lookup alone can miss a genuinely-saved item, which made "Edit
      // your story" silently do nothing (confirmed real). Falls back to
      // the fresh, founder-scoped pull Content's own effect keeps current.
      const item = importedContentService.get(editImportedId)
        ?? freshFounderImported?.find(i => i.id === editImportedId)
      if (item) {
        setImportedEditDraft(item)
        setEditingImportedId(editImportedId)
      }
    } else if (searchParams.get('contentSubTab') === 'published') {
      setContentSubTab('published')
    } else if (searchParams.get('contentSubTab') === 'series') {
      setContentSubTab('series')
    } else if (searchParams.get('contentSubTab') === 'review') {
      setContentSubTab('review')
    } else if (searchParams.get('contentSubTab') === 'ready') {
      setContentSubTab('ready')
    }
  }, [searchParams])

  // Autosave to localStorage as the founder types — if they navigate away or
  // the tab closes before hitting Save, their edits are still there next time.
  useEffect(() => {
    if (!draft) return
    const key = `culo_v1_profile_draft_${draft.id}`
    const t = setTimeout(() => saveDraft(key, draft), 600)
    return () => clearTimeout(t)
  }, [draft])

  // Once the founder has added their MD file / Voice & Brand Brief, fill the
  // Bio from it automatically the first time — so by the time they import,
  // publish and land on their profile it's already written. They review and
  // edit from there (see the "CULO drafted from your MD file" note under the
  // Bio field). Runs once per founder.
  const [bioAutoDrafted, setBioAutoDrafted] = useState(false)
  const [businessAutoDrafted, setBusinessAutoDrafted] = useState(false)
  useEffect(() => {
    if (!draft) return
    const live = getFounder(draft.id)
    const brief = live?.voiceBrief?.trim()
    // live.bio.trim().length check alone isn't enough — a founder who
    // deliberately cleared their bio also reads as empty here, and without
    // the manual flag this effect would auto-fill it right back in on next
    // load, silently undoing an intentional edit.
    if (!brief || draft.bio.trim().length > 0 || live?.bioManuallySet) return
    const flagKey = `culo_v1_bio_autodraft_${draft.id}`
    try { if (localStorage.getItem(flagKey) === '1') return } catch { /* ignore */ }

    let cancelled = false
    setBioGenerating(true)
    void generateBioFromVoiceBrief({ voiceBrief: brief, founderName: draft.name, insightBrief: live?.insightBrief, existingBio: '' })
      .then(({ bio }) => {
        try { localStorage.setItem(flagKey, '1') } catch { /* ignore */ }
        if (cancelled || !bio || bio.status === 'insufficient_source' || !bio.bio) return
        setDraft(prev => prev ? {
          ...prev,
          bio: bio.bio!,
          seoTitle: prev.seoTitle || bio.seoTitle || prev.seoTitle,
        } : prev)
        setBioAutoDrafted(true)
      })
      .finally(() => { if (!cancelled) setBioGenerating(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id])

  // Same trigger — pull the founder's business fields (name / tagline /
  // description / target audience) out of research and fill any that are
  // still blank, creating a first Business record if none exists at all.
  // Falls back to the bio when there's no manual brief — most founders
  // never type one in, but research already wrote a real bio for them, and
  // that's enough signal to name their business and audience. Without
  // this, "Rewrite for My Audience" and the Content strategy panel stayed
  // dead ends for every founder until staff manually created a business on
  // their behalf (confirmed real: Lydia had a real bio naming Nomii and
  // her audience, but no Business record at all). Once per founder; never
  // overwrites a field the founder's already set themselves.
  useEffect(() => {
    if (!draft) return
    const live = getFounder(draft.id)
    const brief = live?.voiceBrief?.trim() || live?.bio?.trim()
    if (!brief) return
    const flagKey = `culo_v1_profile_extract_${draft.id}`
    try { if (localStorage.getItem(flagKey) === '1') return } catch { /* ignore */ }

    const biz = getBusinesses({ founderId: draft.id })[0]
    const needsAnything = !biz || !biz.tagline?.trim() || !biz.description?.trim() || !biz.targetAudience?.trim()
    if (!needsAnything) return

    let cancelled = false
    void extractProfileFromVoiceBrief({
      voiceBrief: brief,
      founderName: draft.name,
      current: biz ? { businessName: biz.name, businessTagline: biz.tagline, businessDescription: biz.description, targetAudience: biz.targetAudience } : undefined,
    }).then(({ fields }) => {
      try { localStorage.setItem(flagKey, '1') } catch { /* ignore */ }
      if (cancelled || !fields) return
      if (biz) {
        const patched = { ...biz }
        let changed = false
        if (!patched.tagline?.trim() && fields.businessTagline) { patched.tagline = fields.businessTagline; changed = true }
        if (!patched.description?.trim() && fields.businessDescription) { patched.description = fields.businessDescription; changed = true }
        if (!patched.targetAudience?.trim() && fields.targetAudience) { patched.targetAudience = fields.targetAudience; changed = true }
        if (changed) { void updateBusiness(patched); setBusinessAutoDrafted(true) }
        return
      }
      // No business at all yet — only create one when research actually
      // surfaced a real name for it; a vague/empty extraction isn't worth
      // creating a junk record over.
      if (!fields.businessName?.trim()) return
      const now = new Date().toISOString()
      void updateBusiness({
        id: crypto.randomUUID(),
        slug: slugify(fields.businessName),
        name: fields.businessName,
        tagline: fields.businessTagline ?? '',
        description: fields.businessDescription ?? '',
        logo: '',
        coverImage: '',
        founderId: draft.id,
        location: draft.location,
        industry: draft.industry,
        topics: [],
        targetAudience: fields.targetAudience,
        offers: [],
        status: 'published',
        featured: false,
        createdAt: now,
      })
      setBusinessAutoDrafted(true)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id])

  // Same trigger again — shape the Brand Brief itself into FAQs. It's
  // denser and more comprehensive than any single imported piece, so these
  // tend to be a founder's strongest, most authoritative Q&As, and they
  // read fine standing alone on the founder profile (unlike a piece-scoped
  // FAQ) since the source is about the founder generally, not one post.
  // Keyed off voiceBriefFaqsSourceText rather than a one-time flag — a real
  // edit to the Brief re-runs this and replaces just the brand-brief set,
  // not every save (including saves where nothing changed).
  useEffect(() => {
    if (!draft) return
    const live = getFounder(draft.id)
    const brief = live?.voiceBrief?.trim()
    if (!brief || brief === live?.voiceBriefFaqsSourceText) return

    let cancelled = false
    void extractFaqsAI({ title: 'Brand Brief', text: brief, founderName: draft.name }).then(({ pairs }) => {
      if (cancelled) return
      const current = getFounder(draft.id)
      if (!current) return
      const newFaqs: FAQ[] = (pairs ?? []).map(p => ({
        id: crypto.randomUUID(), question: p.question, answer: p.answer,
        topicIds: [], expertiseIds: [], relatedStoryIds: [], relatedIdeaIds: [],
        source: 'brand-brief',
      }))
      void updateFounder({
        ...current,
        faqs: [...(current.faqs ?? []).filter(f => f.source !== 'brand-brief'), ...newFaqs],
        voiceBriefFaqsSourceText: brief,
      })
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, getFounder(draft?.id ?? '')?.voiceBrief])

  if (!draft && (authLoading || syncTick < 20)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#B5552E] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!draft) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-8">
        <a
          href="/onboarding"
          className="inline-flex items-center px-10 py-5 bg-primary text-white text-xl font-semibold rounded-2xl hover:bg-[#9C4624] transition-colors"
        >
          Build your profile
        </a>
      </div>
    )
  }

  const appearsOn  = getFounderAppearsOn(draft.id)

  // Relationships — everything this founder is connected to across the Village.
  const founderBusinesses = getBusinesses().filter(b => b.founderId === draft.id)
  // Prefers the fresh, founder-scoped pull from Content's own effect above
  // once it's landed — see freshFounderStories' own comment for why the
  // cache alone isn't reliable enough here.
  const founderStories    = freshFounderStories ?? getStories({ founderId: draft.id })

  async function handleRemoveFounderTopicFeature(key: string) {
    if (!key.startsWith('topic:')) return
    const slug = key.slice('topic:'.length)
    await removeTopicFromStories(founderStories.map(s => s.id), slug)
    setImportedTick(t => t + 1)
  }
  // Only ideas still backed by a live, published story — an idea whose
  // source story was deleted or unpublished shouldn't keep showing here.
  const publishedStoryIds = new Set(founderStories.filter(s => s.status === 'published' || s.status === 'featured').map(s => s.id))
  const founderIdeas      = getIdeas({ founderId: draft.id })
    .filter(i => i.relatedStoryIds.some(sid => publishedStoryIds.has(sid)))
  const founderLibrary    = getLibraryItems({ founderId: draft.id })
  const founderMedia      = getMedia({ founderId: draft.id })

  // Businesses/Digital Products/FAQ/Discovery/Settings stay hidden until
  // there's an actual bio — nothing to manage yet for a founder who hasn't
  // finished the one thing this tab is for (Overview/Identity), and five
  // extra tabs just add noise to a profile that's still empty.
  // The one article runOnboardingResearch writes (staffCreated, still a
  // real draft — not the generic "Imported from X" placeholder, not yet
  // decided either way). Its own tab, not buried in Content, so a fresh
  // founder sees the yes/no decision as the obvious next thing rather
  // than having to go find it.
  const culoPendingArticle = importedContentService.getAll({ founderId: draft.id })
    .find(i => i.staffCreated && i.status === 'draft' && isReadyToPublish(i))

  const TABS = [
    { key: 'overview',      label: 'Profile'       },
    ...(culoPendingArticle ? [{ key: 'culoArticle', label: "Culo's Article" }] : []),
    { key: 'businesses',    label: 'Businesses'    },
    { key: 'library',       label: 'Digital Products' },
    { key: 'expertise',     label: 'FAQ'           },
    { key: 'discovery',     label: 'Discovery' },
    { key: 'affiliate',     label: 'Affiliate Links' },
    { key: 'settings',      label: 'Settings'      },
  ]

  function set<K extends keyof Founder>(key: K, value: Founder[K]) {
    setDraft(prev => prev ? { ...prev, [key]: value } : prev)
    setSaved(false)
  }

  // Yes publishes it exactly like any other ready-to-publish import (same
  // buildStoryFromImport/publishStoryCore the Content tab's own quick-
  // publish uses) — live on their account. No just archives the import so
  // it's never published and this tab stops being a pending decision,
  // without actually deleting what Culo wrote (still sits in Content under
  // Needs More Value's archived filter if they ever want to revisit it).
  const [culoArticleBusy, setCuloArticleBusy] = useState(false)
  const [culoArticleError, setCuloArticleError] = useState<string | null>(null)
  async function handleCuloArticleDecision(publish: boolean) {
    if (!culoPendingArticle || !draft) return
    setCuloArticleBusy(true)
    setCuloArticleError(null)
    try {
      if (publish) {
        const story = buildStoryFromImport(culoPendingArticle, draft)
        const result = await publishStoryCore(story)
        if (!result.success) {
          setCuloArticleError(result.error ?? 'Could not publish. Please try again.')
          return
        }
        // Confirmed real: unchecked before — a failure here meant the
        // Story went live but the ImportedContent record never got
        // status:'published'/relatedStoryId set, leaving it stuck
        // showing as "pending decision" while already live elsewhere.
        const syncResult = await importedContentService.upsert({ ...culoPendingArticle, status: 'published', relatedStoryId: story.id })
        if (!syncResult.success) {
          setCuloArticleError(syncResult.error ?? 'Published, but this item is still showing as pending — refresh and check.')
          return
        }
      } else {
        const archiveResult = await importedContentService.upsert({ ...culoPendingArticle, status: 'archived' })
        if (!archiveResult.success) {
          setCuloArticleError(archiveResult.error ?? 'Could not archive this. Please try again.')
          return
        }
      }
      setImportedTick(t => t + 1)
      setTab('overview')
    } finally {
      setCuloArticleBusy(false)
    }
  }

  // A founder adding their own real photo for the first time is exactly the
  // signal that their profile is no longer bare — auto-promotes them into
  // Featured Founders (FoundersPage.tsx's featured:true row) instead of
  // requiring a separate staff step to notice and flip it manually. Only
  // fires on the empty/placeholder → real transition, never the reverse —
  // removing a photo later shouldn't silently un-feature someone.
  function handleAvatarChange(value: string) {
    setDraft(prev => {
      if (!prev) return prev
      const hadRealAvatar = !!prev.avatar && !prev.avatar.includes('/placeholders/')
      const hasRealAvatar = !!value && !value.includes('/placeholders/')
      return {
        ...prev,
        avatar: value,
        featured: !hadRealAvatar && hasRealAvatar ? true : prev.featured,
      }
    })
    setSaved(false)
  }

  // Single place that toggles a story's featured status — used by both the
  // "Featured stories" picker below and the per-story "Feature" button in
  // Content. Those used to write to two different, unrelated fields
  // (featuredVideoStoryIds only controlled the public profile; story.featured
  // only controlled Village-wide placement like the homepage's Story of the
  // Day), so a story featured through one control silently didn't count for
  // the other — a founder's Featured picks and what showed on culovillage.com
  // could disagree. Both fields now change together, and both write
  // immediately (not gated on the profile's own Save button) so this stays
  // in sync with story.featured, which already saved instantly.
  function toggleFeaturedStory(story: Story) {
    if (!draft) return
    const current = draft.featuredVideoStoryIds ?? []
    const nowFeatured = !current.includes(story.id)
    const nextIds = nowFeatured ? [story.id, ...current] : current.filter(id => id !== story.id)
    set('featuredVideoStoryIds', nextIds)
    void updateFounder({ ...draft, featuredVideoStoryIds: nextIds })
    void updateStory({ ...story, featured: nowFeatured }).then(() => setImportedTick(t => t + 1))
  }

  // Shared with the Profile tab (rendered right under Explore Your Life's Work) so editing
  // your name/photo/links doesn't require a separate tab — same draft/set, one
  // source of truth, just shown in two places.
  function renderIdentityFields(draft: Founder) {
    const liveVoiceBriefForBio = getFounder(draft.id)?.voiceBrief

    // Extracts as much real, accurate information as the founder has
    // already written into their Voice & Brand Brief instead of asking
    // them to retype the same story into Bio — see generate-bio's own
    // honesty rule: only what the brief actually states, never invented
    // filler when the brief is thin.
    async function handleGenerateBio() {
      const liveFounder = getFounder(draft.id)
      if (!liveFounder?.voiceBrief?.trim()) return
      setBioGenerating(true)
      setSaveError(null)
      const { bio, error } = await generateBioFromVoiceBrief({
        voiceBrief: liveFounder.voiceBrief,
        founderName: draft.name,
        insightBrief: liveFounder.insightBrief,
        existingBio: draft.bio,
      })
      setBioGenerating(false)
      if (error) { setSaveError(error); return }
      if (bio?.status === 'insufficient_source') {
        setSaveError(bio.note ?? 'Not enough in your Voice Brief yet to write an accurate bio from it — add more detail and try again.')
        return
      }
      if (bio?.bio) set('bio', bio.bio)
      if (bio?.seoTitle && !draft.seoTitle) set('seoTitle', bio.seoTitle)
    }

    return (
      <>
        <Field label="Display Name" hint="Your name as it appears everywhere on the Village — headings, cards, breadcrumbs. Keep it short and real (e.g. your actual name), not a full descriptor.">
          <input type="text" value={draft.name} onChange={e => set('name', e.target.value)} className={inputClass} />
        </Field>
        <Field label="SEO Title" hint="Optional — extra keywords added alongside your Display Name in Google search results and browser tabs (shown as 'SEO Title — Display Name'). Leave blank to just show your Display Name. Keeps your Display Name short everywhere else on the Village, without repeating a long phrase on every page.">
          <input type="text" value={draft.seoTitle ?? ''} onChange={e => set('seoTitle', e.target.value || undefined)} className={inputClass} placeholder="e.g. Australian Tech Founder & Content Creator" />
        </Field>
        <Field label="Bio" hint="Write in your own voice — aim for 200+ characters. This is what search engines and the Village show publicly — no separate SEO text to fill in.">
          {canUseVoiceRewrite && (
            <button type="button" onClick={() => void handleGenerateBio()}
              disabled={bioGenerating || !liveVoiceBriefForBio?.trim()}
              title={!liveVoiceBriefForBio?.trim() ? 'Add your Voice & Brand Brief from Import Content first' : 'Fill in your Bio using what you’ve already written in your Voice & Brand Brief'}
              className="mb-1.5 text-xs font-semibold text-[#B5552E] hover:underline disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline">
              {bioGenerating ? 'Writing from your Voice Brief…' : 'Fill in from Voice Brief'}
            </button>
          )}
          {bioAutoDrafted && (
            <p className="text-xs text-[#B5552E] font-medium mb-1.5">CULO drafted this from your MD file — review please.</p>
          )}
          <div className="flex items-start gap-2">
            <textarea id="bio" value={draft.bio} onChange={e => { set('bio', e.target.value); setBioAutoDrafted(false) }} rows={6} className={inputClass + ' resize-y flex-1'} />
            <DictationMicButton value={draft.bio} onChange={v => { set('bio', v); setBioAutoDrafted(false) }} />
          </div>
          <p className="text-xs text-right text-[#9CA3AF] mt-1">{draft.bio.length} chars</p>
        </Field>

        <div>
          <p className="text-sm font-medium text-[#2D2A26] mb-1.5">Search Preview</p>
          <div className="border border-[#E8E4DD] rounded-xl px-4 py-3 bg-white">
            <p className="text-xs text-[#5E6B4A] truncate">culovillage.com/founders/{draft.slug}</p>
            <p className="text-[#1a0dab] text-base leading-snug mt-0.5 truncate">
              {draft.seoTitle && draft.seoTitle !== draft.name ? `${draft.seoTitle} — ${draft.name}` : draft.name}
            </p>
            <p className="text-xs text-[#4d5156] mt-0.5 line-clamp-2">{draft.seoDescription || draft.bio}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[#E8E4DD] pt-5">
          <div>
            <p className="text-sm font-semibold text-[#2D2A26]">Public</p>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {isPublic ? 'Your profile is public — indexed by search and visible across the Village.' : 'Your profile is hidden from search and the Village directories.'}
            </p>
          </div>
          <button
            onClick={() => set('status', isPublic ? 'draft' : 'published')}
            className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${isPublic ? 'bg-[#B5552E]' : 'bg-[#E8E4DD]'}`}
            aria-label="Toggle public visibility"
          >
            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${isPublic ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Profile Photo" hint="Square, min 400×400px.">
            <MediaUpload
              value={draft.avatar.includes('/placeholders/') ? undefined : draft.avatar}
              onChange={handleAvatarChange}
              label="Upload photo"
              aspect="square"
              uploadOptions={{ founderId: draft.id, usageType: 'profile-photo' }}
            />
          </Field>
          <Field label="Cover Image" hint="16:9 recommended.">
            <MediaUpload
              value={draft.coverImage}
              onChange={v => set('coverImage', v || undefined)}
              label="Upload cover"
              aspect="wide-contain"
              uploadOptions={{ founderId: draft.id, usageType: 'founder-cover' }}
            />
          </Field>
        </div>

        <div className="border-t border-[#E8E4DD] pt-5">
          <p className="text-sm font-semibold text-[#2D2A26] mb-1">Links</p>
          <p className="text-xs text-[#9CA3AF] mb-3">Where people can follow you. A business website belongs on the Business profile, not here.</p>
          <div className="flex flex-col gap-3 mb-4">
            <Field label="Website">
              <input id="website" type="url" value={draft.website ?? ''} onChange={e => set('website', e.target.value || undefined)} className={inputClass} placeholder="https://yourwebsite.com" />
            </Field>
            <Field label="Instagram">
              <input id="socials" type="url" value={draft.instagram ?? ''} onChange={e => set('instagram', e.target.value || undefined)} className={inputClass} placeholder="https://instagram.com/handle" />
            </Field>
            <Field label="LinkedIn">
              <input type="url" value={draft.linkedin ?? ''} onChange={e => set('linkedin', e.target.value || undefined)} className={inputClass} placeholder="https://linkedin.com/in/handle" />
            </Field>
          </div>
          <Field label="Additional links" hint="Add more accounts, including more than one of the same kind.">
            <SocialLinksEditor links={draft.socialLinks ?? []} onChange={v => set('socialLinks', v)} />
          </Field>
        </div>
      </>
    )
  }


  async function handleDelete() {
    if (!draft) return
    setDeleteSubmitting(true)
    // Best-effort — a founder skipping the feedback box, or the submit
    // itself failing, must never block the actual deletion they confirmed.
    if (deleteAnswer.trim()) {
      await accountFeedbackService.submit({
        founderId: draft.id, section: 'culo-village', reason: 'delete', answer: deleteAnswer.trim(),
      }).catch(() => { /* best-effort */ })
    }
    const result = await deleteFounder(draft.id)
    setDeleteSubmitting(false)
    if (result.success) navigate('/dashboard/home')
    else setSaveError(result.error ?? 'Could not delete this profile.')
  }

  async function handleCancelCreatives() {
    if (!draft) return
    setCancelSubmitting(true)
    setCancelError(null)
    if (cancelAnswer.trim()) {
      await accountFeedbackService.submit({
        founderId: draft.id, section: 'culo-creatives', reason: 'cancel', answer: cancelAnswer.trim(),
      }).catch(() => { /* best-effort */ })
    }
    const result = await cancelCreativesSubscription(draft.id)
    setCancelSubmitting(false)
    if (!result.success) { setCancelError(result.error ?? 'Could not cancel your subscription. Please try again.'); return }
    setCancelFlowOpen(false)
    setCancelAnswer('')
    // The real write happened server-side (service role, via the Edge
    // Function) — reflect it here immediately rather than waiting on a
    // refetch, since draft is this page's own local copy.
    setDraft(prev => prev && prev.creativeSubscription ? {
      ...prev,
      creativeSubscription: { ...prev.creativeSubscription, cancelAtPeriodEnd: true },
    } : prev)
  }

  async function handleSave() {
    if (!draft) return
    setSaving(true)
    setSaveError(null)
    // `draft` is a full clone of Founder, seeded once at mount (or from a
    // stale localStorage autosave) — it never re-syncs if the record
    // changes elsewhere in the meantime. Voice & Brand Brief / Insight
    // Brain are edited exclusively on the Import page, so a save here on a
    // stale draft used to silently wipe whatever was saved there since —
    // pulling the live values for the fields this page never edits itself
    // closes that gap regardless of how old the rest of draft is.
    const live = getFounder(draft.id)
    // Confirmed real: a founder's bio saved as a single stray newline
    // character (clearing the textarea without actually emptying it, or
    // similar) — "\n".trim() is "", so the public page's own "does this
    // founder have a real bio" check correctly treated it as empty, but
    // the raw "\n" wasn't, so the founder's live public profile page went
    // dead with "Founder not found" the moment that saved. Trimming here
    // means whitespace-only content always normalizes to a real empty
    // string instead of silently persisting as invisible-but-truthy junk.
    const trimmedBio = draft.bio.trim()
    // Only flips to true when the bio itself actually changed from what's
    // live right now — saving this form for an unrelated field (a social
    // link, a topic) must never mark the bio as manually set, or research
    // would be locked out of ever writing one for a founder who never
    // touched this field. Once true, it also protects a bio deliberately
    // cleared to blank, not just a non-empty one.
    const bioChanged = trimmedBio !== (live?.bio ?? draft.bio)
    const bioManuallySet = draft.bioManuallySet || bioChanged
    const toSave: Founder = live
      ? {
          ...draft,
          bio: trimmedBio,
          bioManuallySet,
          voiceBrief: live.voiceBrief,
          voiceBriefUpdatedAt: live.voiceBriefUpdatedAt,
          insightBrief: live.insightBrief,
          insightBriefUpdatedAt: live.insightBriefUpdatedAt,
        }
      : { ...draft, bio: trimmedBio, bioManuallySet }
    const result = await updateFounder(toSave)
    setSaving(false)
    if (result.success) {
      setSaved(true)
      clearDraft(`culo_v1_profile_draft_${draft.id}`)
    } else {
      setSaveError(result.error ?? 'Save failed. Please try again.')
    }
  }

  const isPublic = draft.status === 'published' || draft.status === 'featured'

  return (
    <div className="flex flex-col h-full" style={{ fontFamily: "'DM Sans', sans-serif" }}>

      {limitModal && currentFounder && (
        <PublishLimitModal
          open
          onClose={() => setLimitModal(null)}
          kind={limitModal}
          founder={currentFounder}
          founderEmail={user?.email}
          archiveDetectedCount={importedContentService.getAll({ founderId: currentFounder.id }).length}
        />
      )}

      {welcomeBack && (
        <div className="mx-8 mt-6 px-4 py-3 bg-[#5E6B4A]/10 border border-[#5E6B4A]/20 text-[#5E6B4A] text-sm rounded-lg">
          Welcome back — this is your existing Village profile. Everything below is already yours to edit.
        </div>
      )}

      {/* CAPO staff viewing/editing someone else's dashboard via Culo
          Members → "Manage content" — makes that unmistakable (easy to
          forget which founder's live content a Save or Publish is about
          to touch) and gives a one-click way back. */}
      {isManagingOther && (
        <div className="mx-8 mt-6 px-4 py-3 bg-[#FBF1EB] border border-[#B5552E]/30 text-sm rounded-lg flex items-center justify-between gap-3">
          <p className="text-[#2D2A26] font-medium">
            Managing <span className="font-semibold">{managedFounder?.name}</span>'s content as staff.
          </p>
          <div className="shrink-0 flex items-center gap-4">
            {/* Content hides the normal Profile tab switcher (see
                "tab !== 'content'" below), so there was no visible way to
                reach Businesses — where Target Audience actually lives —
                while managing someone else, short of hand-editing the URL.
                Both links always shown (not just whichever tab you're not
                on) so staff can bounce between the two freely. */}
            <Link to={`/dashboard/profile?tab=content&manageFounderId=${managedFounder?.id}`} className="text-xs font-semibold text-[#B5552E] hover:underline">
              Content
            </Link>
            <Link to={`/dashboard/profile?tab=businesses&manageFounderId=${managedFounder?.id}`} className="text-xs font-semibold text-[#B5552E] hover:underline">
              Business & audience
            </Link>
            <Link to="/dashboard/village/emails" className="text-xs font-semibold text-[#B5552E] hover:underline">
              ← Back to Culo Members
            </Link>
          </div>
        </div>
      )}

      {/* Welcome + the Creatives waitlist question — every signup lands
          here first (see JoinConfirmPage), so this renders above the
          founder's own name/header, not after it: this is what a brand
          new founder should see and answer before anything else. Only
          shown for as long as there's nothing real on this profile yet
          (no bio) — an established founder doesn't need "Welcome" every
          time they open Profile, and only on Overview, not every tab.
          Never shown while staff are managing someone else's content —
          this is an onboarding prompt aimed at the founder themselves. */}
      {tab === 'overview' && !draft.bio?.trim() && !isManagingOther && (
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 px-8 pt-8">
          <div>
            <h1 className="font-heading text-3xl sm:text-4xl font-bold text-[#2D2A26]">Welcome to The Culo Village</h1>
            <p className="text-base text-[#6B7280] mt-3 max-w-2xl">
              Import your content from multiple channels to republish as web articles, and join the waitlist to
              be the first to edit your raw footage with Culo in Canva <span className="text-[#9CA3AF]">(Coming soon)</span>.
            </p>
          </div>

          {/* Answered once, never shown again either way — 'no' just
              disappears with no message, 'yes' swaps in a short
              confirmation. Neither button is styled as a filled/
              "selected" default — both read as neutral, equally-weighted
              choices until one is actually clicked. */}
          {!draft.creativesWaitlistAnswer && !waitlistAnswer && (
            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4 flex flex-col gap-3 w-full md:w-auto md:max-w-xs shrink-0">
              <p className="text-sm font-semibold text-[#2D2A26]">Join Culo Creatives waitlist?</p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => void handleWaitlistAnswer('yes')}
                  className="px-4 py-2 rounded-lg border border-[#E8E4DD] text-sm font-semibold text-[#2D2A26] hover:border-[#B5552E]/50 hover:text-[#B5552E] transition-colors"
                >
                  Yes, join the waitlist
                </button>
                <button
                  onClick={() => void handleWaitlistAnswer('no')}
                  className="px-4 py-2 rounded-lg border border-[#E8E4DD] text-sm font-semibold text-[#6B7280] hover:border-red-200 hover:text-red-600 transition-colors"
                >
                  No thanks
                </button>
              </div>
            </div>
          )}
          {(draft.creativesWaitlistAnswer === 'yes' || waitlistAnswer === 'yes') && (
            <p className="text-sm font-semibold text-[#5E6B4A] shrink-0">
              Turn your content into web articles first! You're on the list.
            </p>
          )}
        </div>
      )}

      {/* Page header — hidden on Content, which is a focused view of just
          your imported/published items, not the rest of the profile.
          Hidden on mobile entirely now too: pinned above the scroll area,
          it stayed in view the whole time you scrolled the page below it —
          moved to a mobile-only equivalent at the top of the scrollable
          content instead (see right after the scroll container opens
          below), so it scrolls away with everything else. */}
      {tab !== 'content' && (
        <div className="hidden md:flex md:flex-row md:items-center md:justify-between gap-3 px-8 pt-8 pb-5 shrink-0">
          <div className="flex items-center gap-4">
            {draft.avatar && draft.avatar !== '/placeholders/village-founder.svg' && (
              <img src={draft.avatar} alt="" className="w-10 h-10 rounded-full object-cover object-top bg-[#F3EDE6]" />
            )}
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-[#2D2A26]">{draft.name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`/founders/${draft.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 text-sm text-[#6B7280] border border-[#E8E4DD] rounded-lg hover:border-[#B5552E]/50 hover:text-[#B5552E] transition-colors"
            >
              View on site ↗
            </a>
            {/* Content, Businesses and Partners each save themselves inline —
                this button only ever touches founder-profile fields (Profile,
                FAQ, Settings), so it only shows there. Showing it everywhere
                made it look like it should save whatever tab you were on.
                hidden lg:flex — the bottom bar further down is this same
                button's mobile equivalent; the comment down there already
                said as much ("this second one is just noise" on desktop)
                but nothing was actually hiding this top one on mobile, so
                both rendered at once — confirmed, the real cause of "two
                Save Changes sections" on mobile. */}
            {(tab === 'overview' || tab === 'expertise' || tab === 'settings') && (
              <div className="hidden lg:flex items-center gap-3">
                {saved && <p className="text-sm text-green-600 font-medium">Saved ✓</p>}
                {saveError && <p className="text-sm text-red-600 font-medium">{saveError}</p>}
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 py-2 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
                >
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dev notice */}
      {!isSupabaseConfigured && (
        <div className="mx-8 mb-4 px-4 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700 shrink-0">
          Dev mode — changes are saved to browser localStorage and survive page refresh. Connect Supabase to sync to the cloud.
        </div>
      )}

      {/* Tabs — Content is reached from its own sidebar link now and shows
          only the content section, not the rest of the profile's tabs.
          Hidden on mobile entirely: Profile is the only tab mobile shows
          anything real for (see the overview tab body above), so a
          switcher to five other tabs that all say "use desktop" is just
          noise there. */}
      {tab !== 'content' && (
        <div className="hidden md:block">
          <Tabs tabs={TABS} active={tab} onChange={setTab} className="px-8" stackOnMobile />
        </div>
      )}

      {/* Tab content */}
      <div className={`flex-1 overflow-y-auto px-8 py-6 ${tab === 'content' ? 'pt-8' : ''}`}>

        {/* Mobile-only equivalent of the header above (hidden md:flex there) —
            part of the scrollable content now, not pinned above it. */}
        {tab !== 'content' && (
          <div className="flex md:hidden items-center gap-4 mb-6">
            {draft.avatar && draft.avatar !== '/placeholders/village-founder.svg' && (
              <img src={draft.avatar} alt="" className="w-10 h-10 rounded-full object-cover object-top bg-[#F3EDE6]" />
            )}
            <h1 className="text-xl font-bold text-[#2D2A26] flex-1">{draft.name}</h1>
            <a
              href={`/founders/${draft.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 px-3 py-2 text-sm text-[#6B7280] border border-[#E8E4DD] rounded-lg hover:border-[#B5552E]/50 hover:text-[#B5552E] transition-colors"
            >
              View on site ↗
            </a>
          </div>
        )}

        {/* ── Overview (Profile) ───────────────────────────────────────── */}
        {tab === 'overview' && (
          <div className="flex flex-col gap-6">

            {!founderStories.some(s => s.status === 'published' || s.status === 'featured') && (
              <OnboardingSteps
                researched={!!draft.bio?.trim()}
                imported={importedContentService.getAll({ founderId: draft.id }).length > 0}
                published={false}
              />
            )}

            {/* Research found something real (a ledger exists) but writing
                didn't happen automatically — almost always the Risk Gate
                blocking a low-confidence result rather than publishing it
                straight to a live profile. The explicit next step, same
                big-button pattern as Research itself. */}
            {!!draft.evidenceLedger && !draft.researchFoundNothing && !draft.bio?.trim() && draft.onboardingStatus !== 'researching' && (
              <div className="bg-[#F8F5F0] rounded-xl px-4 py-4 space-y-2">
                <button
                  onClick={() => void handleWriteFromResearch()}
                  disabled={writingFromResearch}
                  className="w-full px-6 py-3 rounded-xl bg-[#3E6E92] text-white text-base font-bold hover:bg-[#335c7a] disabled:opacity-50 transition-colors"
                >
                  {writingFromResearch ? 'Writing…' : '✍️ Write bio and article from research'}
                </button>
                <p className="text-xs text-[#6B7280] text-center">
                  Fills in your bio, SEO title and links from what research found — same as a curated profile.
                </p>
              </div>
            )}

            {/* Research genuinely found no trustworthy match for the name/
                handle given — never fabricate a bio from nothing, say so
                honestly instead. Clears itself the moment a new run starts
                (see runOnboardingResearch), so retrying with a real link
                doesn't still show the old failure underneath it. */}
            {draft.researchFoundNothing && !draft.bio?.trim() && draft.onboardingStatus !== 'researching' && (
              <div className="bg-[#FBF1EB] border border-[#B5552E]/30 rounded-xl px-5 py-4">
                <p className="text-sm font-semibold text-[#2D2A26]">Unable to locate you</p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Culo couldn't find a real match for that name/handle — please complete your profile and
                  import your content, or try again below with a real link to your YouTube, Instagram,
                  LinkedIn or podcast.
                </p>
              </div>
            )}

            {!draft.bio?.trim() && !draft.researchPromptSkipped && draft.onboardingStatus !== 'researching'
              && !(draft.evidenceLedger && !draft.researchFoundNothing) && (
              <ResumeResearchBanner
                founder={draft}
                onDone={() => {
                  const fresh = getFounder(draft.id)
                  if (fresh) setDraft(fresh)
                }}
              />
            )}

            {/* The banner above hides itself entirely once onboardingStatus
                flips to 'researching' — which used to mean a founder who
                reloaded mid-run saw nothing at all, no sign anything was
                happening. This replaces it for as long as research is
                actually running, so the page never goes quiet on them. */}
            {!draft.bio?.trim() && draft.onboardingStatus === 'researching' && (
              <ResearchingIndicator requestedAt={draft.researchRequestedAt} />
            )}

            {/* Research writes name, bio and a first article — it can't
                write a real photo. This is the natural next step right
                after that finishes: one real photo does double duty as
                both the profile picture and the cover image on whatever
                gets published, so it's worth prompting for on its own
                instead of leaving it buried in the Identity fields below. */}
            {draft.bio?.trim() && draft.avatar.includes('/placeholders/') && (
              <div className="bg-[#FBF1EB] border border-[#B5552E]/30 rounded-xl px-5 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#2D2A26]">Add a photo</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">Used as your profile picture, and as the cover image on your articles.</p>
                </div>
                <MediaUpload
                  value={undefined}
                  onChange={handleAvatarChange}
                  label="Upload photo"
                  aspect="square"
                  uploadOptions={{ founderId: draft.id, usageType: 'profile-photo' }}
                />
              </div>
            )}

            {/* Points at Import, not "go read your article" — the goal
                right after research isn't to admire one draft, it's to
                keep the funnel moving: bio done, now bring the rest of
                their content in. Hides itself once they've actually
                imported more than just research's own one article. */}
            {draft.bio?.trim() && draft.onboardingStatus !== 'researching' && importedContentService.getAll({ founderId: draft.id }).length <= 1 && (
              <Link
                to="/dashboard/import-content"
                className="block bg-[#5E6B4A]/10 border border-[#5E6B4A]/20 rounded-xl px-5 py-4 hover:border-[#5E6B4A]/40 transition-colors"
              >
                <p className="text-sm font-semibold text-[#5E6B4A]">Your bio and first article are ready ✓</p>
                <p className="text-xs text-[#6B7280] mt-0.5">Now import the rest of your content from YouTube, podcasts, Instagram and more →</p>
              </Link>
            )}

            {/* Everything below — Identity fields, stats, Import CTA, all
                of it — stays hidden until the first-step decision is
                actually made: a real bio exists, or they've explicitly
                chosen to skip research and fill in manually. Showing the
                whole profile underneath an unanswered research prompt made
                that prompt read as optional busywork instead of the
                obvious first thing to do. */}
            {(!!draft.bio?.trim() || !!draft.researchPromptSkipped) && (
              <>
            <a
              href={`/founders/${draft.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start text-sm font-semibold text-[#B5552E] hover:underline"
            >
              View public profile ↗
            </a>
            {/* For a founder past the initial research/manual-entry
                choice who just wants to try research again — runs straight
                off whatever's already on the record (bio, business,
                LinkedIn/Instagram/etc., any imported content) instead of
                sending them back to the name/link prompt they've already
                moved on from. Same size as View public profile above it. */}
            <button
              onClick={() => void handleRunResearchDirect()}
              disabled={runningDirect}
              className="self-start text-sm font-semibold text-[#3E6E92] hover:underline disabled:opacity-50"
            >
              {runningDirect ? 'Researching…' : 'Run research'}
            </button>
            {directResearchNote && (
              <p className="text-xs text-[#6B7280] -mt-1">{directResearchNote}</p>
            )}

            {businessAutoDrafted && (
              <p className="hidden md:block text-xs text-[#B5552E] font-medium -mt-2">
                CULO drafted some of your business details from your MD file — check the Businesses tab and edit anything that's off.
              </p>
            )}

            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-5 flex flex-col gap-5">
              <p className="text-sm font-semibold text-[#2D2A26]">Identity</p>
              {renderIdentityFields(draft)}
            </div>

            <div className="hidden md:grid grid-cols-2 sm:grid-cols-5 gap-3">
              <Link to="/dashboard/profile?tab=businesses" className="hidden sm:block bg-white rounded-xl border border-[#E8E4DD] px-4 py-5 sm:py-4 text-center hover:border-[#B5552E]/40 transition-colors">
                <p className="text-2xl font-bold text-[#2D2A26]">{founderBusinesses.length}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Businesses</p>
              </Link>
              <Link to="/dashboard/profile?tab=content&contentSubTab=published" className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-5 sm:py-4 text-center hover:border-[#B5552E]/40 transition-colors">
                <p className="text-2xl font-bold text-[#2D2A26]">{founderStories.filter(s => s.status !== 'archived').length}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Stories</p>
              </Link>
              <Link to="/dashboard/ideas" className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-5 sm:py-4 text-center hover:border-[#B5552E]/40 transition-colors">
                <p className="text-2xl font-bold text-[#2D2A26]">{founderIdeas.length}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Ideas</p>
              </Link>
              <Link to="/dashboard/library" className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-5 sm:py-4 text-center hover:border-[#B5552E]/40 transition-colors">
                <p className="text-2xl font-bold text-[#2D2A26]">{founderLibrary.length}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Library</p>
              </Link>
              <Link to="/dashboard/media" className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-5 sm:py-4 text-center hover:border-[#B5552E]/40 transition-colors">
                <p className="text-2xl font-bold text-[#2D2A26]">{founderMedia.length}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Media</p>
              </Link>
            </div>

            {/* Culo Creatives already has its own sidebar link now — this
                spot does more for a founder as a push toward the one real
                action (importing), same reasoning as the swap on Content. */}
            <Link
              to="/dashboard/import-content"
              className="hidden md:block bg-[#2D2A26] rounded-2xl px-8 pt-8 pb-12 sm:pb-8 hover:bg-[#1a1815] transition-colors"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                <p className="font-heading text-2xl font-semibold text-white leading-snug">
                  Turn your previously posted content into structured web articles, built to be found by
                  search and AI.
                </p>
                <span className="flex-shrink-0 px-6 py-3 bg-[#B5552E] text-white text-base font-semibold rounded-xl">
                  Import content
                </span>
              </div>
            </Link>

            {/* Mobile-only stand-in for everything hidden above (Featured
                stories, the stat grid, Creatives) — Profile is meant to be
                the whole page on a phone; this is the one thing at the
                bottom of it, pointing people to desktop for anything else.
                Leads with the actual reason to switch (how many articles
                their own archive could become), not a generic "more
                features on desktop" line. */}
            <div className="md:hidden bg-white rounded-xl border border-[#E8E4DD] px-5 py-6 text-center">
              <p className="text-base font-bold text-[#2D2A26]">Your bio and first article are the start</p>
              <p className="text-sm text-[#6B7280] mt-2 leading-relaxed">
                Switch to a desktop to import your archive as individual web articles — you could end up with
                200+ articles written about you, one for every post you've ever shared.
              </p>
            </div>
              </>
            )}

          </div>
        )}

        {/* ── My Life's Work ───────────────────────────────────────────── */}
        {tab === 'content' && (() => {
          void importedTick
          const allImportedForStats = freshFounderImported ?? importedContentService.getAll({ founderId: draft.id })
          const statsPlatforms = Array.from(new Set(allImportedForStats.map(i => i.sourcePlatform)))
          const isPublishedStat = (i: ImportedContent) => !!i.relatedStoryId || i.status === 'published' || i.status === 'featured'
          const publishedStatCount = allImportedForStats.filter(isPublishedStat).length
          const unpublishedStatCount = allImportedForStats.length - publishedStatCount
          // Reads the live, persisted founder record rather than `draft` —
          // `draft` seeds from a local, unsaved profile-edit autosave
          // (culo_v1_profile_draft_*) that can predate or simply never
          // include a brief saved from Import Content, which silently
          // disabled Rewrite with no visible reason beyond a hover tooltip.
          // No manual brief set — same fallback as everywhere else (see
          // buildFallbackBrief): research (bio + confirmed claims) plus a
          // genuine CTA naming the founder's real business/audience. A real
          // manual brief, if one exists, always wins.
          const liveFounderForVoice = getFounder(draft.id)
          const liveFallbackBrief = buildFallbackBrief(liveFounderForVoice)
          const liveVoiceBrief = liveFounderForVoice?.voiceBrief?.trim() || liveFallbackBrief.voiceBrief
          const liveInsightBrief = liveFounderForVoice?.insightBrief?.trim() || liveFallbackBrief.insightBrief
          return (
          <>
            {/* Every entry point into this tab (sidebar nav, the old
                Featured-stories/stat-grid links on Overview, Import
                Content's "view everything") led here on mobile too — a
                dense multi-select table with inline image/checkbox/action
                rows per story, never designed for a phone screen ("all the
                videos were messy" — confirmed real complaint). Rather than
                chase every entry point, gate the tab body itself: mobile
                gets one clear message instead of the real UI below it. */}
            <div className="flex md:hidden flex-col items-center text-center gap-3 bg-white rounded-2xl border border-[#E8E4DD] px-6 py-10">
              <p className="text-base font-semibold text-[#2D2A26]">See your content on your computer</p>
              <p className="text-sm text-[#6B7280] max-w-xs">
                Managing and publishing your content works best on a bigger screen — switch to desktop to view,
                edit and publish what you've imported.
              </p>
            </div>
          <div className="hidden md:flex md:flex-col gap-5">
            {/* Content used to be a dead end for a founder who hasn't
                imported or researched anything yet — nothing but empty
                tables. Mirrors Profile → Overview's own prompt (same
                condition: no bio yet, nothing imported) rather than
                duplicating the full interactive research form here — the
                actual flow still only runs on Profile, this just sends them
                there instead of leaving them stuck on an empty Content tab.
                Disappears the moment research actually writes a bio (and
                with it, their first article) — at that point there's
                already a real item in the lists below instead of nothing. */}
            {allImportedForStats.length === 0 && !liveFounderForVoice?.bio?.trim() && (
              <div className="bg-[#FBF1EB] border border-[#B5552E]/30 rounded-xl px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#2D2A26]">
                    {liveFounderForVoice?.onboardingStatus === 'researching'
                      ? 'Culo is writing your first bio and article now'
                      : "Let's write your bio and a CULO article to build your online presence"}
                  </p>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {liveFounderForVoice?.onboardingStatus === 'researching'
                      ? 'Running in the background — check progress on your profile.'
                      : 'Finish this on your profile first — then your first article appears here automatically.'}
                  </p>
                </div>
                <Link
                  to="/dashboard/profile?tab=overview"
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors"
                >
                  Go to Profile →
                </Link>
              </div>
            )}
            {draft.pcmManaged && !draft.pcmGateOpen && (() => {
              const svc = draft.pcmService
              const line = svc === 'social' ? 'Your account manager is setting up your social media.'
                : svc === 'content' ? 'Your account manager is setting up your socials and booking your first shoot.'
                : svc === 'creatives' ? 'Your account manager is building your article library and setting up your socials.'
                : svc === 'full' ? 'Your account manager is building your library, setting up your socials and booking your first shoot.'
                : 'Your account manager is building your first batch of articles.'
              return (
                <div className="relative rounded-2xl overflow-hidden border border-[#E8E4DD]">
                  <div className="absolute inset-0 bg-[#F8F5F0]" style={{ filter: 'blur(6px)' }} aria-hidden="true" />
                  <div className="relative px-8 py-10 text-center">
                    <p className="text-xs font-semibold text-[#B5552E] uppercase tracking-widest mb-2">Pretty Cool Marketing</p>
                    <p className="font-heading text-xl font-semibold text-[#2D2A26] mb-1">{line}</p>
                    <p className="text-sm text-[#6B7280]">We'll email you the moment it's live — no need to do anything here in the meantime.</p>
                  </div>
                </div>
              )
            })()}
            <Link
              to="/culocreatives"
              className="block bg-[#2D2A26] rounded-2xl px-8 pt-8 pb-12 sm:pb-8 hover:bg-[#1a1815] transition-colors"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                <div>
                  <p className="font-heading text-2xl font-semibold text-white leading-snug">
                    CULO Creatives helps founders turn their messy thoughts and raw footage into different formats of content, exclusively in Canva.
                  </p>
                </div>
                <span className="flex-shrink-0 flex flex-col items-center gap-0.5 px-6 py-3 bg-[#B5552E] text-white text-base font-semibold rounded-xl">
                  Create with CULO in Canva
                  <span className="text-[10px] font-bold uppercase tracking-widest text-white/80">Launching soon</span>
                </span>
              </div>
            </Link>
            {/* Real counts only — no invented "storage used" or "last scan"
                stats, just what's actually in this founder's own content.
                One line always — wrapping onto a second row on a narrower
                screen made "All content" and the platform stats read as two
                unrelated groups instead of one row of filters; this scrolls
                horizontally instead of stacking. */}
            <div className="flex gap-4 overflow-x-auto pb-1">
              {/* Plain counts, not filters — browsing by platform used to
                  live behind these as a separate "Canva/YouTube/etc" tab
                  that quietly kept showing already-published items forever
                  (nothing here ever left it once published), which is
                  exactly what made a stuck import look "not really fixed."
                  Everything actionable now lives in Ready / Needs More
                  Value / Published below — these are read-only totals. */}
              <div className="shrink-0 min-w-[9rem] flex items-center justify-between gap-3 px-6 py-5 rounded-2xl border border-[#E8E4DD] bg-white">
                <div className="text-left">
                  <p className="text-sm text-[#9CA3AF]">All content</p>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-0.5">{allImportedForStats.length}</p>
                </div>
                <SourceIcon platform="all" size="lg" />
              </div>
              <button
                onClick={() => setContentSubTab('published')}
                className={`shrink-0 min-w-[9rem] flex items-center justify-between gap-3 px-6 py-5 rounded-2xl border bg-white transition-colors ${
                  contentSubTab === 'published' ? 'border-[#B5552E] ring-1 ring-[#B5552E]/30' : 'border-[#E8E4DD] hover:border-[#B5552E]/40'
                }`}
              >
                <div className="text-left">
                  <p className="text-sm text-[#9CA3AF]">Published</p>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-0.5">{publishedStatCount}</p>
                </div>
                <span className="w-9 h-9 rounded-full bg-[#5E6B4A]/10 text-[#5E6B4A] flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </span>
              </button>
              <button
                onClick={() => setContentSubTab('ready')}
                className={`shrink-0 min-w-[9rem] flex items-center justify-between gap-3 px-6 py-5 rounded-2xl border bg-white transition-colors ${
                  contentSubTab === 'ready' || contentSubTab === 'review' ? 'border-[#B5552E] ring-1 ring-[#B5552E]/30' : 'border-[#E8E4DD] hover:border-[#B5552E]/40'
                }`}
              >
                <div className="text-left">
                  <p className="text-sm text-[#9CA3AF]">Unpublished</p>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-0.5">{unpublishedStatCount}</p>
                </div>
                <span className="w-9 h-9 rounded-full bg-[#D6A94D]/20 text-amber-700 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </span>
              </button>
              {statsPlatforms.map(p => (
                <div
                  key={p}
                  className="shrink-0 min-w-[9rem] flex items-center justify-between gap-3 px-6 py-5 rounded-2xl border border-[#E8E4DD] bg-white"
                >
                  <div className="text-left">
                    <p className="text-sm text-[#9CA3AF]">{IMPORT_PLATFORM_LABELS[p]}</p>
                    <p className="text-3xl font-bold text-[#2D2A26] mt-0.5">{allImportedForStats.filter(i => i.sourcePlatform === p).length}</p>
                  </div>
                  <SourceIcon platform={p} size="lg" />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {(['ready', 'review', 'published', 'series'] as const).map(t => (
                <button key={t} onClick={() => setContentSubTab(t)}
                  className={`px-4 py-2 rounded-lg text-sm sm:text-base font-semibold border text-center transition-colors ${
                    contentSubTab === t ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#6B7280] border-[#E8E4DD] hover:border-[#B5552E]/50'
                  }`}>
                  {t === 'ready' ? 'Ready to Publish' : t === 'review' ? 'Needs More Value' : t === 'published' ? 'Published Content' : 'Series'}
                </button>
              ))}
            </div>

            {/* Ready / Needs more value — every unpublished import split by
                whether it already has a real caption and passes the
                readiness check, across every platform at once. This is
                where a founder lands right after importing (see the "Go to
                Content" banner on Import Content) — what's actually
                actionable right now, not a filter buried per-platform
                inside the raw Imported content list. */}
            {(contentSubTab === 'ready' || contentSubTab === 'review') && (() => {
              void importedTick
              const allImported = freshFounderImported ?? importedContentService.getAll({ founderId: draft.id })
              // Two independent signals for "already published" — relatedStoryId
              // (set once a real Story exists behind it) and status itself —
              // checked together rather than trusting just one, so an item
              // published through any path still drops out of both lists here.
              const notPublished = allImported.filter(i => !i.relatedStoryId && i.status !== 'published' && i.status !== 'featured')
              const isItemReady = (i: ImportedContent) => !i.flaggedForReview && isReadyToPublish(i) && hasRealCaption(i)
              const readyItems = notPublished.filter(isItemReady)
              const reviewItems = notPublished.filter(i => !isItemReady(i))
              const shownReady = contentSubTab === 'ready' ? readyItems : reviewItems
              // Archive Unlock — until a founder pays the one-time fee, only
              // their strongest ARCHIVE_UNLOCK_FREE_COUNT unpublished pieces
              // (plus anything already published) are actually usable; the
              // rest render as locked rows below instead of a normal SavedRow.
              const liveFounderForUnlock = getFounder(draft.id)
              const unlockedIds = getUnlockedImportedIds(allImported, liveFounderForUnlock)

              function toggleReadyChecked(id: string) {
                setReadyChecked(prev => {
                  const next = new Set(prev)
                  if (next.has(id)) next.delete(id); else next.add(id)
                  return next
                })
              }

              function openInImported(id: string) {
                setSearchParams(prev => {
                  const p = new URLSearchParams(prev)
                  p.set('tab', 'content')
                  p.set('editImportedId', id)
                  // A stale storyId from an earlier "Edit your story" whose
                  // close never cleared it otherwise wins over this one in
                  // the sync effect that reads them back out — see
                  // closeStoryEditor's note.
                  p.delete('storyId')
                  return p
                })
              }

              function handleReadyDelete(id: string) {
                importedContentService.delete(id)
                setImportedTick(t => t + 1)
              }

              async function publishItems(items: ImportedContent[]) {
                // Defence in depth — locked rows have no checkbox in the UI,
                // but never trust that alone to keep a locked piece from
                // being published without paying for it. Also skips
                // anything already mid-publish via the per-row dropdown —
                // same race this whole guard exists to close, the other
                // direction (see handleRowStatusChange's publishingIds note).
                // Same thin-content gate as the per-row dropdown — bulk
                // publish was a trivial way around it otherwise. Skipped
                // silently isn't good enough here (a founder selecting 10
                // and getting 3 back with no explanation reads as broken),
                // so it reports how many got skipped and why.
                const liveFounderForGate = getFounder(draft?.id ?? '')
                const isUnlockedForGate = !!liveFounderForGate?.archiveUnlocked
                const eligible = items.filter(i => unlockedIds.has(i.id) && !publishingIds.has(i.id))
                const publishable = isUnlockedForGate ? eligible : eligible.filter(isSubstantialArticle)
                const skippedThin = eligible.length - publishable.length
                if (skippedThin > 0) setSaveError(`${skippedThin} selected ${skippedThin === 1 ? 'is' : 'are'} too thin to publish as a real article yet — write more, or unlock Rewrite with CULO.`)
                if (publishable.length === 0) return
                // `draft` is a local editable copy of the profile that only
                // exists once its own useState/useEffect has resolved — on
                // a freshly loaded page there's a brief window where it's
                // still null. That used to silently fall through and never
                // build a real Story at all while still flipping the
                // status label to "Published" (see handleRowStatusChange's
                // own note below) — currentFounder is always fresh, so
                // falling back to it here closes that window instead of
                // just erroring out of a click that should have worked.
                const founderForPublish = draft ?? currentFounder
                if (!founderForPublish) { setSaveError('Your profile hasn\'t finished loading yet — try again in a moment.'); return }
                setReadyBulkPublishing(true)
                setSaveError(null)
                setPublishingIds(prev => new Set([...prev, ...publishable.map(i => i.id)]))
                for (const item of publishable) {
                  // A thrown exception here (a network hiccup, anything
                  // unexpected inside publishStoryCore) used to escape this
                  // whole function uncaught — the loop just stopped dead,
                  // "Publishing…" never cleared, and nothing published from
                  // that point on ever moved to Published. One item failing
                  // now just reports an error and moves on to the rest.
                  try {
                    const story = buildStoryFromImport(item, founderForPublish)
                    const result = await publishStoryCore(story)
                    if (result.success) { await importedContentService.updateStatus(item.id, 'published'); continue }
                    if (result.limitKind) { setLimitModal(result.limitKind); break }
                    setSaveError(result.error ?? `Could not publish "${item.title}". Please try again.`)
                  } catch (err) {
                    setSaveError(err instanceof Error ? err.message : `Could not publish "${item.title}". Please try again.`)
                  }
                }
                setReadyChecked(new Set())
                setReadyBulkPublishing(false)
                setPublishingIds(prev => {
                  const next = new Set(prev)
                  publishable.forEach(i => next.delete(i.id))
                  return next
                })
                setImportedTick(t => t + 1)
              }

              // Same real-publish path as publishItems above, for the row's
              // own status dropdown — this used to call
              // importedContentService.updateStatus directly, which only
              // ever flipped the label to "Published" without creating the
              // Story behind it, leaving nothing actually live anywhere on
              // the site despite the badge.
              async function handleRowStatusChange(item: ImportedContent, status: ImportedContentStatus) {
                // A second trigger on this same item while the first is
                // still in flight (double-click, or the bulk publish button
                // firing on an overlapping selection) used to race past
                // this point before relatedStoryId was set, each building
                // and publishing its own separate Story — the duplicate
                // "published twice" bug. Ignored outright rather than
                // queued, since the in-flight call already covers it.
                if (publishingIds.has(item.id)) return
                if ((status === 'published' || status === 'featured') && !unlockedIds.has(item.id)) {
                  setSaveError('This piece is part of your locked archive — unlock it before publishing.')
                  return
                }
                // Moving to draft/archived never needs a Story built — only
                // the publishing branch below does, and that's the one
                // that actually needs a real founder record (see
                // publishItems' identical founderForPublish note).
                if (status !== 'published' && status !== 'featured') {
                  const statusResult = await importedContentService.updateStatus(item.id, status)
                  if (!statusResult.success) {
                    setSaveError(statusResult.error ?? 'Could not save the new status. Please try again.')
                    return
                  }
                  setImportedTick(t => t + 1)
                  return
                }
                const founderForPublish = draft ?? currentFounder
                if (!founderForPublish) {
                  setSaveError('Your profile hasn\'t finished loading yet — try again in a moment.')
                  return
                }
                setPublishingIds(prev => new Set(prev).add(item.id))
                try {
                if (item.relatedStoryId) {
                  const existing = getStory(item.relatedStoryId)
                  let storyOk = true
                  if (existing) {
                    const storyResult = await updateStory({ ...existing, status })
                    if (!storyResult.success) {
                      storyOk = false
                      setSaveError(storyResult.error ?? 'Could not update the published story. Please try again.')
                    }
                  }
                  if (storyOk) {
                    const statusResult = await importedContentService.updateStatus(item.id, status)
                    if (!statusResult.success) setSaveError(statusResult.error ?? 'Could not save the new status. Please try again.')
                  }
                } else if (isReadyToPublish(item)) {
                  const story = buildStoryFromImport(item, founderForPublish)
                  story.status = status
                  const result = await publishStoryCore(story)
                  if (!result.success) {
                    if (result.limitKind) setLimitModal(result.limitKind)
                    else setSaveError(result.error ?? 'Could not publish. Please try again.')
                  } else {
                    const statusResult = await importedContentService.updateStatus(item.id, status)
                    if (!statusResult.success) setSaveError(statusResult.error ?? 'Published, but the item\'s own status failed to update — it may still show as pending.')
                  }
                } else {
                  setSaveError('Give this a real title before publishing it.')
                }
                } finally {
                  setPublishingIds(prev => { const next = new Set(prev); next.delete(item.id); return next })
                }
                setImportedTick(t => t + 1)
              }

              const unlockedReadyItems = readyItems.filter(i => unlockedIds.has(i.id))

              function toggleSelectAllReady() {
                setReadyChecked(prev =>
                  prev.size === unlockedReadyItems.length ? new Set() : new Set(unlockedReadyItems.map(i => i.id))
                )
              }

              function toggleSelectAllShown() {
                const unlockedShown = shownReady.filter(i => unlockedIds.has(i.id))
                setReadyChecked(prev => prev.size === unlockedShown.length ? new Set() : new Set(unlockedShown.map(i => i.id)))
              }

              // Merge/series/delete/rewrite used to only exist in a separate
              // per-platform "browse everything" tab — folded in here since
              // that tab is gone and this is now the one place unpublished
              // content actually lives, across both Ready and Needs More
              // Value.
              const founderSeries = getSeriesList({ founderId: draft.id })

              async function handleMergeSelected() {
                // Draft-only — merging a published item would leave its live
                // Story pointing at nothing, or wrongly combine two published
                // pieces. Checked published rows can't reach here anyway
                // (shownReady never contains published items).
                const ids = shownReady.filter(i => readyChecked.has(i.id)).map(i => i.id)
                if (ids.length < 2) return
                if (!window.confirm(`Merge these ${ids.length} items into one? The others will be deleted — this can't be undone.`)) return
                const result = await importedContentService.merge(ids)
                if (!result.success) setSaveError(result.error ?? 'Could not merge those items.')
                setReadyChecked(new Set())
                setImportedTick(t => t + 1)
              }

              // Tags the selected drafts with a series — no publishing
              // involved. Series is an unpublished sorting/grouping layer;
              // episode order only comes into play once something publishes.
              async function handleAddToSeries(seriesId: string) {
                if (!seriesId) return
                const targets = shownReady.filter(i => readyChecked.has(i.id))
                if (targets.length === 0) return
                const failed: string[] = []
                for (const item of targets) {
                  const result = await importedContentService.upsert({ ...item, seriesId })
                  if (!result.success) failed.push(item.id)
                }
                setReadyChecked(new Set())
                setImportedTick(t => t + 1)
                if (failed.length > 0) {
                  setSaveError(`${failed.length} of ${targets.length} item(s) couldn't be added to the series. Please try again.`)
                }
              }

              async function handleDeleteSelected() {
                const ids = Array.from(readyChecked)
                if (ids.length === 0) return
                if (!window.confirm(`Delete ${ids.length} selected item${ids.length === 1 ? '' : 's'}? This can't be undone.`)) return
                // Confirmed real: unchecked before — a delete that failed
                // (RLS, a dropped connection, anything) still removed the
                // checkbox selection and reported as done; the item then
                // reappeared on the next refetch with nothing having ever
                // told the founder it didn't actually delete.
                const failed: string[] = []
                for (const id of ids) {
                  const result = await importedContentService.delete(id)
                  if (!result.success) failed.push(id)
                }
                setReadyChecked(new Set())
                setImportedTick(t => t + 1)
                if (failed.length > 0) {
                  setSaveError(`${failed.length} of ${ids.length} item(s) couldn't be deleted — they may still be here.`)
                }
              }

              // Rewrites the selected drafts with the founder's Voice & Brand
              // Brief, the same real per-item AI call the Instagram archive
              // importer uses. Sequential with visible progress; one failure
              // doesn't stop the rest, it just leaves that item as it was.
              async function handleRegenerateSelected() {
                if (!canUseVoiceRewrite || !draft || !liveVoiceBrief?.trim()) return
                // Real AI spend per item — never run it on a piece that's
                // still locked behind Archive Unlock.
                const ids = Array.from(readyChecked).filter(id => unlockedIds.has(id))
                if (ids.length === 0) return
                setImportedRegenProgress({ done: 0, total: ids.length })
                let held = 0
                // Confirmed real: these upserts used to be unchecked — a
                // real, costly AI generation call could succeed and the
                // save could still silently fail, burning spend and
                // losing the result with nothing telling the founder.
                let failedSaves = 0
                // Rolling memory of recent rewrites so a batch doesn't read
                // as repetitive — each call is otherwise unaware of what any
                // other item in the same batch just became.
                const recentAngles: { title?: string; articleShape?: string; generationType?: string; insightSource?: string; primaryQuestion?: string }[] = []
                for (let i = 0; i < ids.length; i++) {
                  // A gap between calls — firing them back-to-back trips
                  // Anthropic's token-throughput rate limits reproducibly for
                  // founders with a large Voice Brief.
                  if (i > 0) await new Promise(r => setTimeout(r, 1500))
                  const item = importedContentService.get(ids[i]!)
                  if (item) {
                    const { blog } = await generateBlogFromVoiceBrief({
                      voiceBrief: liveVoiceBrief,
                      founderName: draft.name ?? '',
                      caption: item.description,
                      transcript: item.transcriptText,
                      platform: IMPORT_PLATFORM_LABELS[item.sourcePlatform] ?? item.sourcePlatform,
                      kind: item.contentTypeHint?.[0],
                      imageUrls: item.imageUrls?.length ? item.imageUrls : item.thumbnailUrl ? [item.thumbnailUrl] : undefined,
                      postedAt: item.publishedAt ?? item.importedAt,
                      insightBrief: liveInsightBrief,
                      recentAngles: recentAngles.slice(-8),
                    })
                    if (blog?.status === 'ready') {
                      const saveResult = await importedContentService.upsert({
                        ...item,
                        title: blog.title ?? item.title,
                        description: blog.blog ?? item.description,
                        subtitle: blog.subtitle ?? item.subtitle,
                        topics: Array.from(new Set([...item.topics, ...(blog.topics ?? [])])),
                        generationType: blog.generationType,
                        insightConfidence: blog.insightConfidence,
                        insightSource: blog.insightSource,
                        factSources: blog.factSources,
                        primaryQuestion: blog.primaryQuestion,
                        decision: blog.decision,
                        possibleGroupHint: blog.possibleGroupHint,
                        articleShape: blog.articleShape,
                      })
                      if (!saveResult.success) failedSaves++
                      recentAngles.push({
                        title: blog.title, articleShape: blog.articleShape, generationType: blog.generationType,
                        insightSource: blog.insightSource, primaryQuestion: blog.primaryQuestion,
                      })
                    } else if (blog?.status === 'insufficient_source') {
                      // Held, not failed — the model correctly declined to
                      // invent a story the source material doesn't support.
                      held++
                      await importedContentService.upsert({
                        ...item,
                        flaggedForReview: true,
                        flagReason: blog.note ?? 'Not enough source material to rewrite without inventing detail.',
                      })
                    }
                  }
                  setImportedRegenProgress({ done: i + 1, total: ids.length })
                }
                setReadyChecked(new Set())
                setImportedRegenProgress(null)
                const regenMessages = [
                  held > 0 ? `${held} item${held === 1 ? '' : 's'} had too little to go on and ${held === 1 ? 'was' : 'were'} held for review instead of guessed at.` : null,
                  failedSaves > 0 ? `${failedSaves} rewritten item${failedSaves === 1 ? '' : 's'} couldn't be saved — the AI spend happened but the result was lost. Please retry ${failedSaves === 1 ? 'it' : 'them'}.` : null,
                ].filter(Boolean)
                setSaveError(regenMessages.length > 0 ? regenMessages.join(' ') : null)
                setImportedTick(t => t + 1)
              }

              // Bulk version of the single-item "Rewrite as a Culo Article"
              // button — CAPO's own path for working through a founder's
              // whole archive (select all 88, run once, then go back and
              // personalise each one by hand). Deliberately sequential, not
              // Promise.all: the rotation logic only works if each call
              // sees the question the previous call in this SAME batch just
              // used, not just what was already used before the batch
              // started — so usedQuestions has to grow between calls, not
              // just get re-read from a stale founder snapshot per item.
              async function handleCuloArticleSelected() {
                if (!draft) return
                const ids = Array.from(readyChecked).filter(id => unlockedIds.has(id))
                if (ids.length === 0) return
                setCuloArticleProgress({ done: 0, total: ids.length })
                let usedQuestions = [...(getFounder(draft.id)?.usedSearchQuestions ?? [])]
                let held = 0
                // Same AI-spend-then-lost-on-save risk as handleRegenerateSelected above.
                let failedSaves = 0
                for (let i = 0; i < ids.length; i++) {
                  if (i > 0) await new Promise(r => setTimeout(r, 1500))
                  const item = importedContentService.get(ids[i]!)
                  const sourceText = item?.transcriptText?.trim() || item?.description?.trim() || item?.diaryNote?.trim()
                  if (item && sourceText) {
                    const liveFounder = getFounder(draft.id)
                    const { result } = await generateSearchAnswerArticle({
                      founderName: liveFounder?.name ?? draft.name,
                      sourceText,
                      platform: item.sourcePlatform,
                      voiceBrief: liveFounder?.voiceBrief,
                      insightBrief: liveFounder?.insightBrief,
                      usedQuestions,
                    })
                    if (result?.status === 'ready' && result.article && result.headline) {
                      const resultTopics = [result.primaryTopic, ...(result.secondaryTopics ?? [])].filter((t): t is string => !!t)
                      const isPlaceholderTitle = /^Imported from /i.test(item.title.trim())
                      const preservedOriginalTitle = !isPlaceholderTitle && item.title.trim() ? item.title.trim() : undefined
                      const saveResult = await importedContentService.upsert({
                        ...item,
                        title: result.headline,
                        // The original post's own title (when it's a real
                        // one, not the generic "Imported from X" placeholder)
                        // moves to Subtitle instead of being discarded.
                        subtitle: preservedOriginalTitle ?? item.subtitle,
                        description: normalizeBlogSpacing(result.article),
                        topics: resultTopics.length > 0 ? Array.from(new Set([...item.topics, ...resultTopics])) : item.topics,
                      })
                      if (!saveResult.success) failedSaves++
                      if (result.primaryQuestion) {
                        usedQuestions = [...usedQuestions, result.primaryQuestion]
                        if (liveFounder) await updateFounder({ ...liveFounder, usedSearchQuestions: usedQuestions })
                      }
                    } else {
                      held++
                    }
                  }
                  setCuloArticleProgress({ done: i + 1, total: ids.length })
                }
                setReadyChecked(new Set())
                setCuloArticleProgress(null)
                const articleMessages = [
                  held > 0 ? `${held} item${held === 1 ? '' : 's'} had no real question left to answer and ${held === 1 ? 'was' : 'were'} left as-is — write those by hand.` : null,
                  failedSaves > 0 ? `${failedSaves} written item${failedSaves === 1 ? '' : 's'} couldn't be saved — the AI spend happened but the result was lost. Please retry ${failedSaves === 1 ? 'it' : 'them'}.` : null,
                ].filter(Boolean)
                setSaveError(articleMessages.length > 0 ? articleMessages.join(' ') : null)
                setImportedTick(t => t + 1)
              }

              return (
                <div>
                  {/* Bulk publish (both this tab and the raw imported list
                      below) writes into this same saveError — it was being
                      set but never actually rendered anywhere in this tab,
                      so a real failure looked exactly like nothing happening
                      at all. */}
                  {contentSubTab === 'ready' && saveError && (
                    <p className="text-sm text-red-600 font-medium mb-3">{saveError}</p>
                  )}
                  {contentSubTab === 'ready' && readyItems.length > 0 && (
                    <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                      <PublicationMeter founder={currentFounder} kind="imported" className="w-full sm:w-auto order-last sm:order-none" />
                      <label className="flex items-center gap-2.5 text-base font-semibold text-[#2D2A26] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={readyChecked.size > 0 && readyChecked.size === unlockedReadyItems.length}
                          onChange={toggleSelectAllReady}
                          className="w-5 h-5 accent-[#B5552E]"
                        />
                        Select all ({unlockedReadyItems.length})
                      </label>
                      <button
                        onClick={() => void publishItems(readyItems.filter(i => readyChecked.has(i.id)))}
                        disabled={readyChecked.size === 0 || readyBulkPublishing}
                        className="shrink-0 px-7 py-3.5 bg-[#FBF1EB] text-[#B5552E] text-base font-semibold rounded-xl border border-[#B5552E]/20 hover:bg-[#B5552E]/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {readyBulkPublishing ? 'Publishing…' : `Publish ${readyChecked.size || ''} selected`}
                      </button>
                    </div>
                  )}

                  {/* /dashboard/archive-found always reads the signed-in
                      staff member's own founder, not whichever one is being
                      managed — broken/irrelevant while managing someone
                      else, and redundant anyway with the "Unlock N more
                      pieces" banner right below, which already points
                      there. */}
                  {contentSubTab === 'review' && reviewItems.length > 0 && !isManagingOther && (
                    <div className="text-center mb-6">
                      <p className="text-sm text-[#6B7280] max-w-xl mx-auto mb-4">
                        Too thin to publish — use Rewrite with CULO below, or unlock your full archive.
                      </p>
                      <Link
                        to="/dashboard/archive-found"
                        className="inline-flex items-center gap-2 px-6 py-3 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                      >
                        Publish your full archive
                      </Link>
                    </div>
                  )}

                  {contentSubTab === 'review' && shownReady.length > 0 && (
                    <label className="flex items-center gap-2 text-xs font-medium text-[#2D2A26] cursor-pointer mb-3">
                      <input
                        type="checkbox"
                        checked={readyChecked.size > 0 && readyChecked.size === shownReady.filter(i => unlockedIds.has(i.id)).length}
                        onChange={toggleSelectAllShown}
                        className="w-4 h-4 accent-[#B5552E]"
                      />
                      Select all shown ({shownReady.filter(i => unlockedIds.has(i.id)).length})
                    </label>
                  )}

                  {readyChecked.size > 0 && (
                    <div className="flex items-center gap-2 flex-wrap mb-3 px-4 py-2.5 bg-[#FBF1EB] border border-[#F0DDD2] rounded-lg">
                      {readyChecked.size >= 2 && (
                        <button
                          onClick={() => void handleMergeSelected()}
                          title="Combine the selected items into one — for clips posted the same day that didn't group automatically"
                          className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#2D2A26] text-xs font-semibold rounded-lg hover:border-[#B5552E]/40 hover:text-[#B5552E] transition-colors shrink-0"
                        >
                          Merge {readyChecked.size} selected
                        </button>
                      )}
                      {founderSeries.length > 0 && (
                        <select
                          value=""
                          onChange={e => { if (e.target.value) void handleAddToSeries(e.target.value) }}
                          title="Moves the selected drafts into a series — nothing gets published"
                          className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#2D2A26] text-xs font-semibold rounded-lg hover:border-[#B5552E]/40 hover:text-[#B5552E] transition-colors shrink-0 cursor-pointer"
                        >
                          <option value="" disabled>Move {readyChecked.size} to series…</option>
                          {founderSeries.map(s => (
                            <option key={s.id} value={s.id}>{s.title || 'Untitled series'}</option>
                          ))}
                        </select>
                      )}
                      <button
                        onClick={() => void handleDeleteSelected()}
                        className="px-3 py-2 bg-white border border-[#E8E4DD] text-red-600 text-xs font-semibold rounded-lg hover:border-red-300 hover:bg-red-50 transition-colors shrink-0"
                      >
                        Delete {readyChecked.size} selected
                      </button>
                      {canUseVoiceRewrite && (
                        <button
                          onClick={() => void handleRegenerateSelected()}
                          disabled={!liveVoiceBrief?.trim() || !!importedRegenProgress}
                          title={!liveVoiceBrief?.trim() ? 'Run research or add a bio first' : 'Rewrite the selected drafts in this founder\'s voice'}
                          className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#2D2A26] text-xs font-semibold rounded-lg hover:border-[#B5552E]/40 hover:text-[#B5552E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                        >
                          {importedRegenProgress
                            ? `Rewriting ${importedRegenProgress.done}/${importedRegenProgress.total}…`
                            : `Rewrite ${readyChecked.size} with CULO — Voice Brief`}
                        </button>
                      )}
                      {canSearchAnswer && (
                        <button
                          onClick={() => void handleCuloArticleSelected()}
                          disabled={!!culoArticleProgress}
                          title="Turns every selected clip into its own search-answer article — go back and personalise each one afterward"
                          className="px-3 py-2 bg-[#2D2A26] text-white text-xs font-bold rounded-lg hover:bg-[#1a1815] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                        >
                          {culoArticleProgress
                            ? `Writing ${culoArticleProgress.done}/${culoArticleProgress.total}…`
                            : `🔍 Rewrite ${readyChecked.size} with CULO — Search Answer`}
                        </button>
                      )}
                    </div>
                  )}

                  {shownReady.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-8 text-center">
                      <p className="text-sm font-semibold text-[#2D2A26] mb-4">
                        {contentSubTab === 'ready' ? 'Nothing ready to publish yet.' : 'Nothing needs more value — everything imported is ready to go.'}
                      </p>
                      {contentSubTab === 'ready' && (
                        <Link
                          to="/dashboard/import-content"
                          className="inline-flex items-center gap-2 px-6 py-3 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                        >
                          Import your content
                        </Link>
                      )}
                    </div>
                  ) : (() => {
                    const visibleReady = shownReady.filter(item => unlockedIds.has(item.id))
                    const hiddenReady = shownReady.filter(item => !unlockedIds.has(item.id))
                    const archiveTier = getArchiveTier(allImported.length)
                    // The real total locked across the WHOLE archive, not
                    // just this subtab — hiddenReady on its own undercounts
                    // (e.g. only counting locked pieces that are also
                    // "ready," when most of what unlocking actually buys
                    // might be sitting in Needs More Value instead), which
                    // read as "pay the full tier price for just 2 pieces."
                    // One real number for what the price actually unlocks.
                    const totalLocked = allImported.filter(item => !unlockedIds.has(item.id)).length
                    return (
                      <>
                        {visibleReady.length > 0 && contentSubTab === 'ready' && (
                          <button
                            onClick={() => void publishItems(visibleReady)}
                            disabled={readyBulkPublishing}
                            className="w-full mb-3 px-6 py-3.5 bg-[#B5552E] text-white text-base font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-40 transition-colors"
                          >
                            {readyBulkPublishing ? 'Publishing…' : `Publish ${visibleReady.length} in the Village`}
                          </button>
                        )}
                        {visibleReady.length > 0 && (
                          <div className="bg-white rounded-xl border border-[#E8E4DD] divide-y divide-[#F3EDE6]">
                            {visibleReady.map(item => (
                              <SavedRow
                                key={item.id}
                                item={item}
                                checked={readyChecked.has(item.id)}
                                onToggleCheck={() => toggleReadyChecked(item.id)}
                                onAdvancedEdit={() => openInImported(item.id)}
                                onDelete={() => handleReadyDelete(item.id)}
                                onStatusChange={status => void handleRowStatusChange(item, status)}
                                publishing={publishingIds.has(item.id)}
                                archiveUnlocked={!!draft.archiveUnlocked}
                              />
                            ))}
                          </div>
                        )}

                        {hiddenReady.length > 0 && (
                          <Link
                            to="/dashboard/archive-found"
                            className="flex items-center justify-center gap-2 my-4 px-6 py-4 rounded-xl bg-[#FBF1EB] text-[#B5552E] text-sm font-semibold border border-[#B5552E]/20 hover:bg-[#B5552E] hover:text-white transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                            </svg>
                            Unlock {totalLocked} more piece{totalLocked === 1 ? '' : 's'} — {archiveTier.priceLabel}
                          </Link>
                        )}

                        {hiddenReady.length > 0 && (
                          <div className="bg-white rounded-xl border border-[#E8E4DD] divide-y divide-[#F3EDE6]">
                            {hiddenReady.map(item => (
                              <div key={item.id} className="flex items-center gap-4 px-5 py-5">
                                <img src={item.thumbnailUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[#F3EDE6] opacity-40 grayscale" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-[#9CA3AF] truncate blur-[3px] select-none">{item.title}</p>
                                </div>
                                <Link to="/dashboard/archive-found"
                                  className="shrink-0 flex items-center gap-2 text-sm font-semibold text-[#B5552E] bg-[#FBF1EB] px-4 py-2.5 rounded-lg border border-[#B5552E]/20 hover:bg-[#B5552E] hover:text-white transition-colors">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                  </svg>
                                  Unlock
                                </Link>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )
                  })()}
                </div>
              )
            })()}

            {/* Advanced Edit — rendered regardless of which subtab is
                active (Ready, Needs More Value, Published…) since it's
                opened from a row on any of them via the editImportedId URL
                param, not from a dedicated tab any more. */}
            {editingImportedId && importedEditDraft && (() => {
              function handleCancelAdvancedEdit() {
                setEditingImportedId(null)
                setImportedEditDraft(null)
                setImportedSavedFlash(false)
                setSearchParams(prev => {
                  const p = new URLSearchParams(prev)
                  p.delete('editImportedId')
                  return p
                }, { replace: true })
              }

              // Saving used to close the panel outright — founder working
              // through "Ready to Publish" one Q&A/edit at a time had to
              // reopen it and re-find their place after every single save.
              // Now Save just saves; the panel only closes on an explicit
              // Cancel, the X, or clicking outside it.
              async function handleSaveAdvancedEdit() {
                if (!importedEditDraft || importedAdvancedSaving) return
                setImportedAdvancedSaving(true)
                setImportedSaveError(null)
                try {
                // The Status field right here in Advanced Edit used to just
                // get saved onto ImportedContent directly, same bug as the
                // compact row dropdown before it was fixed: flipping this
                // to Published never built a Story, so it showed as live
                // here while nothing actually existed on the public site.
                let itemToSave = importedEditDraft
                const goingLive = importedEditDraft.status === 'published' || importedEditDraft.status === 'featured'
                if (goingLive) {
                  const founderForPublish = draft ?? currentFounder
                  if (!founderForPublish) {
                    setImportedSaveError('Your profile hasn\'t finished loading yet — try again in a moment.')
                    return
                  }
                  if (importedEditDraft.relatedStoryId) {
                    const existing = getStory(importedEditDraft.relatedStoryId)
                    if (existing) await updateStory({ ...existing, status: importedEditDraft.status })
                  } else if (isReadyToPublish(importedEditDraft)) {
                    const story = buildStoryFromImport(importedEditDraft, founderForPublish)
                    story.status = importedEditDraft.status
                    const result = await publishStoryCore(story)
                    if (!result.success) {
                      setImportedSaveError(result.error ?? 'Could not publish. Please try again.')
                      return
                    }
                    itemToSave = { ...importedEditDraft, relatedStoryId: story.id }
                  } else {
                    setImportedSaveError('Give this a real title before publishing it.')
                    return
                  }
                } else if (importedEditDraft.relatedStoryId) {
                  // Moving an already-published piece back to draft/archived —
                  // the Story's own status has to follow, not just this record's.
                  const existing = getStory(importedEditDraft.relatedStoryId)
                  if (existing && existing.status !== importedEditDraft.status) {
                    await updateStory({ ...existing, status: importedEditDraft.status })
                  }
                }
                const result = await importedContentService.upsert(itemToSave)
                if (!result.success) {
                  setImportedSaveError(result.error ?? 'Save failed. Please try again.')
                  return
                }
                // Write the newly-created relatedStoryId back into the draft
                // that drives this modal. Without this, a second Save click
                // (while the modal is still open) saw no relatedStoryId and
                // published a brand-new Story all over again — confirmed in
                // production as the same item going live 3 times over.
                if (itemToSave.relatedStoryId !== importedEditDraft.relatedStoryId) {
                  setImportedEditDraft(itemToSave)
                }
                const input = importedContentToInput(itemToSave)
                const intel = villageContentIntelligenceService.analyse(input)
                void villageContentIntelligenceService.upsert(intel)
                if (itemToSave.relatedStoryId) await syncImportEditsToStory(itemToSave)
                setImportedSavedFlash(true)
                setTimeout(() => setImportedSavedFlash(false), 2000)
                setImportedTick(t => t + 1)
                } finally {
                  setImportedAdvancedSaving(false)
                }
              }

              const selfServeRewriteAllowed = !!draft.archiveUnlocked
                && !importedEditDraft?.descriptionRewrittenAt
                && (draft.selfServeRewriteCount ?? 0) < SELF_SERVE_REWRITE_CAP

              return (
                // Floating on top of the page, not swapped in in place — a
                // big popup with a visible sliver of the list still showing
                // behind it (the backdrop dims but doesn't fully hide it),
                // rather than either squeezing into a narrow sidebar or
                // taking over the whole page.
                <div
                  className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
                  // No close-on-backdrop-click — a drag-select of text
                  // inside the form that ends slightly outside the card
                  // reads as a plain click on the backdrop, which used to
                  // silently discard the edit. Closing this is deliberate
                  // now: the X button or Cancel, nothing else (same fix as
                  // StoryEditor's identical popup shell).
                  onKeyDown={e => {
                    // Backspace with focus outside a real text field is the
                    // browser's native "go back" shortcut — since this
                    // popup is driven by an editImportedId URL param, that
                    // silently closed it and discarded the edit.
                    if (e.key !== 'Backspace') return
                    const el = e.target as HTMLElement
                    const isEditable = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
                    if (!isEditable) e.preventDefault()
                  }}
                >
                  <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#E8E4DD] shadow-2xl p-6 my-4">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#2D2A26]">Advanced edit</p>
                        {importedSavedFlash && (
                          <span className="text-xs font-semibold text-[#5E6B4A]">Saved ✓</span>
                        )}
                      </div>
                      <button
                        onClick={handleCancelAdvancedEdit}
                        aria-label="Close"
                        className="text-[#9CA3AF] hover:text-[#2D2A26] transition-colors"
                      >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                    {importedSaveError && <p className="text-sm text-red-600 font-medium mb-2">{importedSaveError}</p>}
                    <EditForm
                      draft={importedEditDraft}
                      onChange={setImportedEditDraft}
                      onSave={() => void handleSaveAdvancedEdit()}
                      onCancel={handleCancelAdvancedEdit}
                      canRewrite={canUseVoiceRewrite || selfServeRewriteAllowed}
                      isSelfServeRewrite={!canUseVoiceRewrite && selfServeRewriteAllowed}
                      selfServeRewriteCapReached={!canUseVoiceRewrite && !!draft.archiveUnlocked && !importedEditDraft?.descriptionRewrittenAt && (draft.selfServeRewriteCount ?? 0) >= SELF_SERVE_REWRITE_CAP}
                      canSearchAnswer={canSearchAnswer}
                      savedFlash={importedSavedFlash}
                      saving={importedAdvancedSaving}
                    />
                  </div>
                </div>
              )
            })()}

            {contentSubTab === 'published' && (() => {
              const editingStory = editingStoryId ? founderStories.find(s => s.id === editingStoryId) : undefined
              if (editingStory) {
                return (
                  <StoryEditor
                    key={editingStory.id}
                    story={editingStory}
                    canRewrite={canUseVoiceRewrite}
                    canSearchAnswer={canSearchAnswer}
                    onSave={() => setImportedTick(t => t + 1)}
                    onDelete={() => { closeStoryEditor(); setImportedTick(t => t + 1) }}
                    onClose={closeStoryEditor}
                  />
                )
              }
              const activeStories = founderStories.filter(s => s.status !== 'archived')
              // publishedAt (when it actually went live) beats createdAt (when
              // the draft record was first made) — a story drafted long ago
              // and only published today should show as newest, not get
              // buried under its original draft date. Falls back to createdAt
              // for stories saved before publishedAt existed.
              const sortKey = (s: typeof activeStories[number]) => s.publishedAt ?? s.createdAt
              const sortedStories = [...activeStories].sort((a, b) =>
                publishedSort === 'newest' ? sortKey(b).localeCompare(sortKey(a)) : sortKey(a).localeCompare(sortKey(b))
              )

              function togglePublishedChecked(id: string) {
                setPublishedChecked(prev => {
                  const next = new Set(prev)
                  if (next.has(id)) next.delete(id); else next.add(id)
                  return next
                })
              }

              function toggleSelectAllPublished() {
                setPublishedChecked(prev => prev.size === sortedStories.length ? new Set() : new Set(sortedStories.map(s => s.id)))
              }

              // Sets status directly to draft/published — this is the same
              // field StoryDetailPage's own gate checks (status !==
              // 'published' && status !== 'featured' returns the 404 page),
              // so switching to draft here really does take the story off
              // the public site, not just relabel it in this list.
              async function handleBulkStatusChange(status: 'draft' | 'published') {
                const targets = sortedStories.filter(s => publishedChecked.has(s.id))
                if (targets.length === 0) return
                setPublishedBulkBusy(true)
                for (const story of targets) {
                  await updateStory({ ...story, status })
                }
                setPublishedChecked(new Set())
                setPublishedBulkBusy(false)
                setImportedTick(t => t + 1)
              }

              // Same real per-item AI rewrite handleRegenerateSelected runs
              // for not-yet-published drafts, but for stories that are
              // already live — the actual gap behind "all 10 of a
              // founder's published articles are thin, nothing in the
              // product could fix that without touching each one by hand."
              // Updates the live Story (what the public page actually
              // reads) and, when it came from an import, the underlying
              // ImportedContent record too, so the two don't drift apart.
              async function handleRewriteSelectedPublished() {
                if (!canUseVoiceRewrite || !draft || !liveVoiceBrief?.trim()) return
                const targets = sortedStories.filter(s => publishedChecked.has(s.id))
                if (targets.length === 0) return
                setPublishedRegenProgress({ done: 0, total: targets.length })
                const recentAngles: { title?: string; articleShape?: string; generationType?: string; insightSource?: string; primaryQuestion?: string }[] = []
                // Same AI-spend-then-lost-on-save risk as the Ready-to-
                // Publish rewrite above, plus a sync risk: the live Story
                // and its source ImportedContent record could end up
                // showing different text if one write lands and the
                // other doesn't.
                let failedSaves = 0
                for (let i = 0; i < targets.length; i++) {
                  if (i > 0) await new Promise(r => setTimeout(r, 1500))
                  const story = targets[i]!
                  const source = story.importedContentId ? importedContentService.get(story.importedContentId) : undefined
                  const { blog } = await generateBlogFromVoiceBrief({
                    voiceBrief: liveVoiceBrief,
                    founderName: draft.name ?? '',
                    caption: source?.description ?? story.blog,
                    transcript: source?.transcriptText,
                    platform: source ? (IMPORT_PLATFORM_LABELS[source.sourcePlatform] ?? source.sourcePlatform) : 'website',
                    imageUrls: source?.imageUrls?.length ? source.imageUrls : source?.thumbnailUrl ? [source.thumbnailUrl] : undefined,
                    postedAt: source?.publishedAt ?? source?.importedAt,
                    insightBrief: liveInsightBrief,
                    recentAngles: recentAngles.slice(-8),
                  })
                  if (blog?.status === 'ready' && blog.blog) {
                    const storyResult = await updateStory({ ...story, title: blog.title ?? story.title, blog: blog.blog, subtitle: blog.subtitle ?? story.subtitle })
                    if (!storyResult.success) failedSaves++
                    if (source) {
                      const sourceResult = await importedContentService.upsert({ ...source, title: blog.title ?? source.title, description: blog.blog })
                      if (!sourceResult.success) failedSaves++
                    }
                    recentAngles.push({
                      title: blog.title, articleShape: blog.articleShape, generationType: blog.generationType,
                      insightSource: blog.insightSource, primaryQuestion: blog.primaryQuestion,
                    })
                  }
                  setPublishedRegenProgress({ done: i + 1, total: targets.length })
                }
                setPublishedChecked(new Set())
                setPublishedRegenProgress(null)
                if (failedSaves > 0) {
                  setSaveError(`${failedSaves} rewrite(s) couldn't be fully saved — the AI spend happened but some results were lost, or the story and its source may now show different text. Please check and retry.`)
                }
                setImportedTick(t => t + 1)
              }

              return activeStories.length === 0 ? (
                <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-8 text-center">
                  <p className="text-sm font-semibold text-[#2D2A26]">Everyone starts with one story. Let's publish yours.</p>
                  <Link to="/dashboard/publish" className="inline-flex mt-3 px-4 py-2 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] transition-colors">
                    Publish Story
                  </Link>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#2D2A26] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={publishedChecked.size > 0 && publishedChecked.size === sortedStories.length}
                        onChange={toggleSelectAllPublished}
                        className="w-4 h-4 accent-[#B5552E]"
                      />
                      Select all ({sortedStories.length})
                    </label>
                    <div className="flex items-center gap-2">
                      {publishedChecked.size > 0 && (
                        <>
                          <button
                            onClick={() => void handleBulkStatusChange('draft')}
                            disabled={publishedBulkBusy}
                            className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#9CA3AF] text-xs font-semibold rounded-lg hover:border-red-300 hover:text-red-500 disabled:opacity-40 transition-colors"
                          >
                            {publishedBulkBusy ? 'Working…' : `Unpublish ${publishedChecked.size} selected`}
                          </button>
                          <button
                            onClick={() => void handleBulkStatusChange('published')}
                            disabled={publishedBulkBusy}
                            className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#2D2A26] text-xs font-semibold rounded-lg hover:border-[#B5552E]/40 hover:text-[#B5552E] disabled:opacity-40 transition-colors"
                          >
                            {publishedBulkBusy ? 'Working…' : `Publish ${publishedChecked.size} selected`}
                          </button>
                          {canUseVoiceRewrite && (
                            <button
                              onClick={() => void handleRewriteSelectedPublished()}
                              disabled={!liveVoiceBrief?.trim() || !!publishedRegenProgress}
                              title={!liveVoiceBrief?.trim() ? 'Run research or add a bio first' : 'Rewrite the selected published articles in this founder\'s voice — already live, updates in place'}
                              className="px-3 py-2 bg-white border border-[#E8E4DD] text-[#2D2A26] text-xs font-semibold rounded-lg hover:border-[#B5552E]/40 hover:text-[#B5552E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            >
                              {publishedRegenProgress
                                ? `Rewriting ${publishedRegenProgress.done}/${publishedRegenProgress.total}…`
                                : `Rewrite ${publishedChecked.size} selected`}
                            </button>
                          )}
                        </>
                      )}
                      <select
                        value={publishedSort}
                        onChange={e => setPublishedSort(e.target.value as 'newest' | 'oldest')}
                        className="text-xs px-2 py-1.5 rounded-lg border border-[#E8E4DD] bg-white text-[#6B7280] focus:outline-none focus:border-[#B5552E]"
                      >
                        <option value="newest">Newest first</option>
                        <option value="oldest">Oldest first</option>
                      </select>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-[#E8E4DD] divide-y divide-[#F3EDE6]">
                  {sortedStories.slice(0, publishedVisibleCount).map(story => {
                    const isLive = story.status === 'published' || story.status === 'featured'
                    return (
                      <div key={story.id} className="w-full flex items-center gap-4 px-5 py-4 hover:bg-[#FBF8F4] transition-colors">
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={publishedChecked.has(story.id)}
                            onChange={() => togglePublishedChecked(story.id)}
                            className="w-4 h-4 accent-[#B5552E] shrink-0"
                          />
                          <img src={story.coverImage} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[#F3EDE6]" />
                          <div className="flex-1 min-w-0">
                            <p className="text-base font-medium text-[#2D2A26] truncate">{story.title}</p>
                            <p className="text-xs text-[#9CA3AF] mt-0.5">{story.contentTypes.join(' · ')} · {story.createdAt}</p>
                          </div>
                        </div>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          isLive
                            ? 'bg-green-100 text-green-700'
                            : story.status === 'draft'
                            ? 'bg-[#F3EDE6] text-[#9CA3AF]'
                            : 'bg-amber-100 text-amber-700'
                        }`}>
                          {story.status}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {isLive && (
                            <button
                              onClick={() => toggleFeaturedStory(story)}
                              title={story.featured ? 'Featured on your profile — click to unfeature' : 'Feature this at the top of your profile'}
                              aria-pressed={story.featured}
                              className={`flex items-center gap-1.5 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors ${
                                story.featured
                                  ? 'text-white bg-[#3E6E92] hover:bg-[#325a78]'
                                  : 'text-[#9CA3AF] bg-[#F3EDE6] hover:text-[#3E6E92] hover:bg-[#3E6E92]/10'
                              }`}
                            >
                              <svg className="w-4 h-4" fill={story.featured ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                              </svg>
                              {story.featured ? 'Featured' : 'Feature'}
                            </button>
                          )}
                          {isLive && (
                            <Link
                              to={`/stories/${story.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-medium text-[#5E6B4A] bg-[#5E6B4A]/10 px-4 py-2.5 rounded-lg hover:bg-[#5E6B4A]/20 transition-colors"
                            >
                              View story →
                            </Link>
                          )}
                          <button
                            onClick={() => openStoryEditor(story.id)}
                            className="text-sm font-medium text-[#6B7280] bg-[#F3EDE6] px-4 py-2.5 rounded-lg hover:text-[#B5552E] hover:bg-[#FBF1EB] transition-colors"
                          >
                            Edit this story
                          </button>
                          <ConfirmButton
                            label="Delete"
                            confirmLabel="Confirm"
                            onConfirm={() => { void deleteStory(story.id).then(result => {
                              if (!result.success) { alert(result.error ?? 'Could not delete this story. Please try again.'); return }
                              setImportedTick(t => t + 1)
                            }) }}
                            className="text-sm font-medium text-[#9CA3AF] bg-[#F3EDE6] px-4 py-2.5 rounded-lg hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                          />
                        </div>
                      </div>
                    )
                  })}
                  </div>
                  {sortedStories.length > publishedVisibleCount && (
                    <button
                      onClick={() => setPublishedVisibleCount(n => n + 50)}
                      className="w-full mt-3 py-2.5 text-sm font-semibold text-[#B5552E] bg-white border border-[#E8E4DD] rounded-lg hover:border-[#B5552E]/40 transition-colors"
                    >
                      Load more ({sortedStories.length - publishedVisibleCount} remaining)
                    </button>
                  )}
                </>
              )
            })()}

            {/* Series used to be a small pill buried inside Published
                Content — now its own top-level tab next to Imported/
                Published, styled identically to both, since it's just as
                real a way of browsing a founder's content as either. */}
            {contentSubTab === 'series' && (() => {
              const founderSeries = getSeriesList({ founderId: draft.id })
              const activeSeries = activeSeriesId ? founderSeries.find(s => s.id === activeSeriesId) : undefined

              async function handleAddSeries() {
                if (!newSeriesTitle.trim()) return
                const series = createSeries(draft!.id, newSeriesTitle.trim())
                const result = await saveSeries(series)
                if (result.success) {
                  setActiveSeriesId(series.id)
                  setImportedTick(t => t + 1)
                  setAddingSeries(false)
                  setNewSeriesTitle('')
                } else {
                  setSaveError(result.error ?? 'Could not create that series. Please try again.')
                }
              }

              return (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {founderSeries.map(s => {
                      const episodeCount = getSeriesEpisodes(s.id).length
                      const isActive = activeSeriesId === s.id
                      return (
                        <button key={s.id} onClick={() => setActiveSeriesId(s.id)}
                          className={`flex flex-col items-start gap-1 px-4 py-3.5 rounded-xl border text-left transition-colors ${
                            isActive ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#2D2A26] border-[#E8E4DD] hover:border-[#B5552E]/50'
                          }`}>
                          <span className="text-sm font-semibold truncate w-full">{s.title || 'Untitled series'}</span>
                          <span className={`text-xs ${isActive ? 'text-white/70' : 'text-[#9CA3AF]'}`}>
                            {episodeCount} episode{episodeCount === 1 ? '' : 's'}
                          </span>
                        </button>
                      )
                    })}
                    {addingSeries ? (
                      <div className="flex flex-col gap-2 px-4 py-3.5 rounded-xl border border-[#B5552E]/50 bg-white">
                        <input
                          type="text"
                          autoFocus
                          value={newSeriesTitle}
                          onChange={e => setNewSeriesTitle(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') void handleAddSeries()
                            if (e.key === 'Escape') { setAddingSeries(false); setNewSeriesTitle('') }
                          }}
                          placeholder="e.g. Van Life"
                          className="px-2.5 py-1.5 rounded-lg text-sm border border-[#E8E4DD] text-[#2D2A26] bg-white focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 w-full"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => void handleAddSeries()}
                            disabled={!newSeriesTitle.trim()}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#B5552E] text-white hover:bg-[#9C4624] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            Create
                          </button>
                          <button
                            onClick={() => { setAddingSeries(false); setNewSeriesTitle('') }}
                            className="px-2 py-1.5 text-xs text-[#9CA3AF] hover:text-[#2D2A26] transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setAddingSeries(true)}
                        className="flex items-center justify-center px-4 py-3.5 rounded-xl border border-dashed border-[#E8E4DD] text-[#B5552E] text-sm font-semibold hover:border-[#B5552E]/50 transition-colors">
                        + New Series
                      </button>
                    )}
                  </div>

                  {activeSeries ? (
                    <SeriesDetail
                      key={activeSeries.id}
                      series={activeSeries}
                      founderId={draft.id}
                      onBack={() => setActiveSeriesId(null)}
                      onChanged={() => setImportedTick(t => t + 1)}
                      onDeleted={() => setActiveSeriesId(null)}
                    />
                  ) : founderSeries.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-8 text-center">
                      <p className="text-sm font-semibold text-[#2D2A26]">No series yet.</p>
                      <p className="text-xs text-[#9CA3AF] mt-1">Start one above — name it, then add your published stories as episodes.</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#9CA3AF]">Pick a series above to manage it.</p>
                  )}
                </div>
              )
            })()}
          </div>
          </>
          )
        })()}

        {/* ── Culo's Article — the one research writes, yes/no to publish ── */}
        {tab === 'culoArticle' && culoPendingArticle && (
          <div className="flex flex-col gap-5 max-w-3xl">
            <TabIntro>
              Culo researched you and wrote this article from what it found. Read it over — if it's good,
              publish it live on your profile. If not, say no and it won't go anywhere.
            </TabIntro>

            <div className="bg-white rounded-xl border border-[#E8E4DD] px-6 py-6">
              <h2 className="font-heading text-2xl font-bold text-[#2D2A26] mb-4">{culoPendingArticle.title}</h2>
              <div className="text-sm text-[#2D2A26] leading-relaxed whitespace-pre-line max-h-[480px] overflow-y-auto pr-2">
                {culoPendingArticle.description}
              </div>
            </div>

            {culoArticleError && <p className="text-sm text-red-600">{culoArticleError}</p>}

            <div className="flex items-center gap-3">
              <button
                onClick={() => void handleCuloArticleDecision(true)}
                disabled={culoArticleBusy}
                className="px-6 py-3 rounded-xl bg-[#5E6B4A] text-white text-sm font-bold hover:bg-[#4d5a3a] disabled:opacity-50 transition-colors"
              >
                {culoArticleBusy ? 'Publishing…' : 'Yes, publish this'}
              </button>
              <button
                onClick={() => void handleCuloArticleDecision(false)}
                disabled={culoArticleBusy}
                className="px-6 py-3 rounded-xl border border-[#E8E4DD] text-[#6B7280] text-sm font-semibold hover:border-red-200 hover:text-red-600 disabled:opacity-50 transition-colors"
              >
                No, don't publish this
              </button>
            </div>
          </div>
        )}

        {/* ── Businesses ────────────────────────────────────────────────── */}
        {/* key=founderId forces a full remount when the signed-in founder
            changes (e.g. switching accounts without a full page reload) —
            every state hook inside BusinessesTab is a lazy initializer
            keyed off its first-mount props, same bug as the outer `draft`
            fix above; a fresh mount is simpler and safer here than
            resyncing three separate pieces of state by hand. */}
        {tab === 'businesses' && (
          <div className="flex flex-col gap-5">
            <BusinessesTab key={draft.id} founderId={draft.id} founderLocation={draft.location} founderIndustry={draft.industry} />
            <ImportContentCTA />
          </div>
        )}

        {/* ── Digital Products — its own tab, same standing as Businesses,
            instead of a small pill row buried inside it. Editing itself
            still happens on the Library page (its detail pane already
            covers cover image, description, availability, timeline and
            more) — this tab is the properly aligned entry point into it
            from Profile, not a duplicate editor. */}
        {tab === 'library' && (
          <div className="flex flex-col gap-4">
            <TabIntro>
              Books, courses, templates and anything else you sell or give away — each one gets its own
              public page. Manage the details (cover, description, availability, pricing) in the Library.
            </TabIntro>
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#2D2A26]">
                {founderLibrary.length} {founderLibrary.length === 1 ? 'product' : 'products'}
              </p>
              <Link
                to="/dashboard/library"
                className="px-3 py-1.5 rounded-lg text-sm font-semibold text-[#B5552E] border border-dashed border-[#B5552E]/50 hover:bg-[#FDF6F3] transition-colors"
              >
                + Add product
              </Link>
            </div>
            {founderLibrary.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-8 text-center">
                <p className="text-sm font-semibold text-[#2D2A26]">No digital products yet.</p>
                <p className="text-xs text-[#9CA3AF] mt-1">Add one to give it its own public page.</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-[#E8E4DD] divide-y divide-[#F3EDE6]">
                {founderLibrary.map(item => (
                  <button
                    key={item.id}
                    onClick={() => setEditingLibraryItem(item)}
                    className="w-full text-left flex items-center gap-4 px-5 py-3.5 hover:bg-[#FDFCFB] transition-colors"
                  >
                    <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#F3EDE6] flex-shrink-0">
                      {item.coverImage && <img src={item.coverImage} alt="" className="w-full h-full object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#2D2A26] truncate">{item.title}</p>
                      <p className="text-xs text-[#9CA3AF] truncate">{item.productType} · {item.price ?? 'Free'}</p>
                    </div>
                    <span className="text-[10px] font-semibold text-[#B5552E] shrink-0">
                      Edit
                    </span>
                  </button>
                ))}
              </div>
            )}
            <ImportContentCTA />
          </div>
        )}

        {/* ── FAQ ──────────────────────────────────────────────────────────── */}
        {tab === 'expertise' && (
          <div className="flex flex-col gap-5">
            {/* Voice & Brand Brief moved to Import Content (next to
                Snapchat Memories) — same component, same Archive Unlock
                gate, no reason to duplicate it here too. */}

            <TabIntro>
              Real questions people ask you, with real answers, written in plain text so people, search
              engines and AI can read what you know.
            </TabIntro>

            <div>
              <Field label="Frequently Asked Questions" hint="Real questions people ask you, written in plain text so people, search engines and AI can read what you know.">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <p className="text-[11px] text-[#9CA3AF]">Pull real questions and answers straight from your bio and published stories.</p>
                  <button type="button"
                    onClick={() => setFaqSuggestions(suggestFaqsFromFounder(draft, founderStories, founderBusinesses))}
                    className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#B5552E] text-white hover:bg-[#9C4624] transition-colors">
                    Suggest FAQs
                  </button>
                </div>
                {faqSuggestions && (
                  <div className="mb-4 flex flex-col gap-2">
                    {faqSuggestions.length === 0 ? (
                      <p className="text-xs text-[#9CA3AF] italic">Nothing found yet — write a bit more in your Bio, or publish a story with a Blog, then try again.</p>
                    ) : faqSuggestions
                      .filter(p => !(draft.faqs ?? []).some(f => normalizeFaqText(f.question).toLowerCase() === normalizeFaqText(p.question).toLowerCase()))
                      .map(pair => (
                        <div key={pair.question} className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#F8F5F0] border border-[#E8E4DD]">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#2D2A26]">{pair.question}</p>
                            <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">{pair.answer}</p>
                          </div>
                          <button type="button"
                            onClick={() => set('faqs', [...(draft.faqs ?? []), {
                              id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                              question: normalizeFaqText(pair.question), answer: normalizeFaqText(pair.answer),
                              topicIds: [], expertiseIds: [], relatedStoryIds: [], relatedIdeaIds: [],
                            }])}
                            className="shrink-0 text-[10px] font-semibold px-2.5 py-1 rounded-md bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors">
                            Add
                          </button>
                        </div>
                      ))}
                  </div>
                )}
                <FAQEditor faqs={draft.faqs ?? []} onChange={v => set('faqs', v)} />
              </Field>
            </div>

            {/* Hidden on mobile — mostly just the empty "No relationships
                mapped yet" state, which reads as clutter on a small screen
                with nothing actionable in it. Still visible on larger
                screens. */}
            <div className="hidden sm:block border-t border-[#E8E4DD] pt-5">
              <RelationshipsPanel
                groups={[
                  {
                    title: 'Featured pages due to expertise',
                    items: founderIdeas.map(i => ({
                      id: i.id, label: i.title, sublabel: i.topics.map(t => t.name).join(', '),
                      path: `/ideas/${i.slug}`,
                    })),
                  },
                ]}
              />
            </div>

            <div className="border-t border-[#E8E4DD] pt-5">
              <p className="text-sm font-semibold text-[#2D2A26] mb-2">Appears On</p>
              <AppearsOnPanel locations={appearsOn} onToggle={key => void handleRemoveFounderTopicFeature(key)} />
            </div>

            <ImportContentCTA />
          </div>
        )}

        {/* ── Discovery: SEO, GEO, search preview, visibility ─────────────── */}
        {tab === 'discovery' && (
          <div className="flex flex-col gap-5">
            {/* Partner program section removed for now — picking this back
                up later. PublisherDiscoveryProfile and the business-scoped
                discovery section below are unrelated to it (SEO/GEO/search
                preview), left in place. */}

            <PublisherDiscoveryProfile founderId={draft.id} />

            {founderBusinesses.length > 0 && (() => {
              const activeBizId = discoveryBizId && founderBusinesses.some(b => b.id === discoveryBizId)
                ? discoveryBizId
                : founderBusinesses[0]!.id
              const activeBiz = founderBusinesses.find(b => b.id === activeBizId)!
              return (
                <div className="border-t border-[#E8E4DD] pt-5 flex flex-col gap-4">
                  <TabIntro>
                    Everything above is about you as a publisher. Below is the same idea, but for
                    a business you run — how CULO matches publishers to it, separately from you.
                  </TabIntro>

                  {founderBusinesses.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {founderBusinesses.map(b => (
                        <button key={b.id} onClick={() => setDiscoveryBizId(b.id)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                            activeBizId === b.id ? 'bg-[#B5552E] text-white border-[#B5552E]' : 'bg-white text-[#6B7280] border-[#E8E4DD] hover:border-[#B5552E]/50'
                          }`}>
                          {b.name || 'Untitled business'}
                        </button>
                      ))}
                    </div>
                  )}

                  <BusinessDiscoveryProfile
                    key={activeBiz.id}
                    businessId={activeBiz.id}
                    business={activeBiz}
                    onBusinessUpdate={() => forceBusinessRefresh(n => n + 1)}
                  />
                  <BusinessProgramsTab
                    key={activeBiz.id}
                    businessId={activeBiz.id}
                    partnerEnabled={!!activeBiz.partnerEnabled}
                  />
                </div>
              )
            })()}

            <ImportContentCTA />
          </div>
        )}

        {/* ── Affiliate Links ──────────────────────────────────────────────── */}
        {tab === 'affiliate' && (
          <div className="flex flex-col gap-5">
            <TabIntro>
              Add a name and a URL. Whenever that exact name appears in a published Blog, it's automatically
              turned into a link — no need to touch the story itself, and it applies to stories you've already
              published too.
            </TabIntro>

            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <div className="flex flex-col gap-2 mb-3">
                {(draft.affiliateLinks ?? []).map(link => {
                  // Same whole-word, case-sensitive match applyAffiliateLinks
                  // actually uses at render time — this just counts how many
                  // live published stories would get the link right now.
                  const name = link.name.trim()
                  let liveCount = 0
                  if (name) {
                    try {
                      const pattern = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
                      liveCount = founderStories.filter(s =>
                        (s.status === 'published' || s.status === 'featured') && s.blog && pattern.test(s.blog),
                      ).length
                    } catch {
                      liveCount = 0
                    }
                  }
                  return (
                    <div key={link.id} className="flex items-center gap-2 bg-[#F8F5F0] rounded-lg px-3 py-2">
                      <span className="text-xs font-semibold text-[#2D2A26] shrink-0">{link.name}</span>
                      <span className="text-xs text-[#6B7280] truncate flex-1">{link.url}</span>
                      <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        liveCount > 0 ? 'bg-[#5E6B4A]/10 text-[#5E6B4A]' : 'bg-[#E8E4DD] text-[#9CA3AF]'
                      }`}>
                        {liveCount > 0 ? `Live in ${liveCount} article${liveCount === 1 ? '' : 's'}` : 'Not live yet'}
                      </span>
                      <button
                        type="button"
                        onClick={() => set('affiliateLinks', (draft.affiliateLinks ?? []).filter(l => l.id !== link.id))}
                        className="shrink-0 text-xs font-semibold text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  )
                })}
                {(draft.affiliateLinks ?? []).length === 0 && (
                  <p className="text-xs text-[#9CA3AF] italic">No affiliate links yet.</p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newAffiliateName}
                  onChange={e => setNewAffiliateName(e.target.value)}
                  placeholder="Exact name, e.g. Billow Beach"
                  className="flex-1 px-3 py-2 rounded-lg border border-[#E8E4DD] text-xs text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E]"
                />
                <input
                  type="url"
                  value={newAffiliateUrl}
                  onChange={e => setNewAffiliateUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-lg border border-[#E8E4DD] text-xs text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 focus:border-[#B5552E]"
                />
                <button
                  type="button"
                  disabled={!newAffiliateName.trim() || !newAffiliateUrl.trim()}
                  onClick={() => {
                    set('affiliateLinks', [
                      ...(draft.affiliateLinks ?? []),
                      { id: `aff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: newAffiliateName.trim(), url: newAffiliateUrl.trim() },
                    ])
                    setNewAffiliateName('')
                    setNewAffiliateUrl('')
                  }}
                  className="shrink-0 text-xs font-semibold px-3 py-2 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] disabled:opacity-40 transition-colors"
                >
                  Add
                </button>
              </div>
            </div>

            {/* On-demand only — a real AI call over every published
                article, never run automatically. Surfaces real brand/
                product names already mentioned in a founder's own writing
                that aren't affiliate links yet, so they don't have to go
                hunting through their own articles to remember what's
                already name-dropped in there. */}
            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <div className="flex items-center justify-between gap-3 mb-1">
                <p className="text-sm font-semibold text-[#2D2A26]">Brands mentioned in your articles</p>
                <button
                  type="button"
                  disabled={detectingBrands}
                  onClick={() => {
                    setDetectingBrands(true)
                    setDetectBrandsError(null)
                    void (async () => {
                      const publishedText = founderStories
                        .filter(s => (s.status === 'published' || s.status === 'featured') && s.blog)
                        .map(s => s.blog)
                        .join('\n\n')
                      if (!publishedText.trim()) {
                        setDetectedBrands([])
                        setDetectingBrands(false)
                        return
                      }
                      try {
                        const brands = await detectBrandMentions(publishedText, draft.name, founderBusinesses.map(b => b.name))
                        setDetectedBrands(brands)
                      } catch (err) {
                        setDetectBrandsError(err instanceof Error ? err.message : 'Could not scan your articles.')
                      } finally {
                        setDetectingBrands(false)
                      }
                    })()
                  }}
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] disabled:opacity-50 transition-colors"
                >
                  {detectingBrands ? 'Scanning…' : 'Scan my articles'}
                </button>
              </div>
              <p className="text-xs text-[#9CA3AF] mb-3">
                Finds real brand/product names already mentioned in your published articles that aren't
                affiliate links yet.
              </p>
              {detectBrandsError && <p className="text-xs text-red-600 mb-2">{detectBrandsError}</p>}
              {detectedBrands && (() => {
                const existingNames = new Set((draft.affiliateLinks ?? []).map(l => l.name.trim().toLowerCase()))
                const suggestions = detectedBrands.filter(b => !existingNames.has(b.trim().toLowerCase()))
                if (suggestions.length === 0) {
                  return <p className="text-xs text-[#9CA3AF] italic">Nothing new found — every brand mentioned is already a link, or nothing real turned up.</p>
                }
                return (
                  <div className="flex flex-col gap-1.5">
                    {suggestions.map(brand => (
                      <div key={brand} className="flex items-center gap-2 bg-[#F8F5F0] rounded-lg px-3 py-2">
                        <span className="text-xs font-semibold text-[#2D2A26] flex-1">{brand}</span>
                        <button
                          type="button"
                          onClick={() => setNewAffiliateName(brand)}
                          className="shrink-0 text-xs font-semibold text-[#B5552E] hover:underline"
                        >
                          Add this affiliate link
                        </button>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>

            <ImportContentCTA />
          </div>
        )}

        {/* ── Settings: publishing preferences, account-level settings ────── */}
        {tab === 'settings' && (
          <div className="flex flex-col gap-4">
            <TabIntro>
              Account-level details and publishing preferences that don't affect how you're discovered,
              just how your profile behaves.
            </TabIntro>

            {/* Hidden for now per request — re-enable by uncommenting.
            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#2D2A26]">Voice &amp; Brand Brief</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Managed from Import Content, next to the imports it writes for.</p>
              </div>
              <Link
                to="/dashboard/import-content"
                className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] transition-colors"
              >
                Open Import Content →
              </Link>
            </div>
            */}

            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <p className="text-sm font-semibold text-[#2D2A26] mb-1">Founder ID</p>
              <p className="text-xs font-mono text-[#6B7280]">{draft.id}</p>
            </div>
            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
              <p className="text-sm font-semibold text-[#2D2A26] mb-1">Public Slug</p>
              <p className="text-xs font-mono text-[#6B7280]">/founders/{draft.slug}</p>
            </div>
            <RssFeedCard slug={draft.slug} />
            <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4 text-sm">
              <p className="font-semibold text-[#2D2A26] mb-1">Created</p>
              <p className="text-[#6B7280]">{draft.createdAt}</p>
            </div>

            {/* Culo Creatives membership — human-readable status and price
                only, never a raw Stripe id/reference number. Only shown for
                a genuinely active or cancelling paid member — a free
                Village-only account, or one whose trial/membership has
                already lapsed, has nothing real to manage here, so this
                stayed as clutter rather than a real action. Sits directly
                above Danger Zone since cancelling Creatives and deleting
                the whole profile are the two "leaving" actions on this page. */}
            {draft.creativeSubscription && (() => {
              const sub = draft.creativeSubscription
              const price = sub.tier === 'collaborator' ? '$19/month' : '$25/month'
              const isRealMember = sub.status === 'active' || sub.cancelAtPeriodEnd
              if (!isRealMember) return null
              const canCancel = sub.status === 'active' && !sub.cancelAtPeriodEnd
              return (
                <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-4">
                  <p className="text-sm font-semibold text-[#2D2A26] mb-1">Culo Creatives Membership</p>
                  <p className="text-xs text-[#6B7280] mb-3">
                    {sub.cancelAtPeriodEnd
                      ? `Cancelling — you're a Culo Creatives member at ${price} until your current billing period ends.`
                      : `You're a Culo Creatives member at ${price}.`}
                  </p>
                  {canCancel && !cancelFlowOpen && (
                    <button
                      onClick={() => setCancelFlowOpen(true)}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Cancel my Culo Creatives subscription
                    </button>
                  )}
                  {canCancel && cancelFlowOpen && (
                    <div className="mt-2 pt-3 border-t border-[#F3EDE6]">
                      <p className="text-xs font-semibold text-[#2D2A26] mb-1.5">Before you go, what didn't work for you?</p>
                      <textarea
                        value={cancelAnswer}
                        onChange={e => setCancelAnswer(e.target.value)}
                        rows={3}
                        placeholder="Optional, but it genuinely helps us improve Culo Creatives…"
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 resize-y transition-colors"
                      />
                      {cancelError && <p className="text-xs text-red-600 mt-2">{cancelError}</p>}
                      <div className="flex items-center gap-3 mt-2.5">
                        <button
                          onClick={() => { setCancelFlowOpen(false); setCancelAnswer(''); setCancelError(null) }}
                          disabled={cancelSubmitting}
                          className="text-xs font-semibold text-[#6B7280] hover:text-[#2D2A26] transition-colors"
                        >
                          Never mind, keep my subscription
                        </button>
                        <button
                          onClick={() => void handleCancelCreatives()}
                          disabled={cancelSubmitting}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                        >
                          {cancelSubmitting ? 'Cancelling…' : 'Yes, I’m sure — cancel it'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })()}

            <ImportContentCTA />

            <div className="bg-white rounded-xl border border-2 border-red-200 px-5 py-4">
              <p className="text-sm font-semibold text-red-700 mb-2">Danger Zone — delete your Culo Village account</p>
              <p className="text-xs text-[#6B7280] mb-3">
                To hide your profile from public directories while keeping your data, set visibility to
                Archived in the Discovery tab instead — that can be undone later.{' '}
                <span className="font-semibold text-red-700">
                  Deleting is permanent: your founder profile, every imported piece, every published article
                  and every connected business will be gone for good, and none of it can be recovered
                  afterwards.
                </span>
              </p>
              {saveError && <p className="text-xs text-red-600 mb-2">{saveError}</p>}
              {!deleteFlowOpen ? (
                <button
                  onClick={() => setDeleteFlowOpen(true)}
                  className="px-4 py-2 text-sm border border-red-200 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                >
                  Delete Profile
                </button>
              ) : (
                <div>
                  <p className="text-xs font-semibold text-[#2D2A26] mb-1.5">Before you go, what made you leave?</p>
                  <textarea
                    value={deleteAnswer}
                    onChange={e => setDeleteAnswer(e.target.value)}
                    rows={3}
                    placeholder="Optional, but it genuinely helps us improve The Culo Village…"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#B5552E]/30 resize-y transition-colors"
                  />
                  <div className="flex items-center gap-3 mt-2.5">
                    <button
                      onClick={() => { setDeleteFlowOpen(false); setDeleteAnswer('') }}
                      disabled={deleteSubmitting}
                      className="text-xs font-semibold text-[#6B7280] hover:text-[#2D2A26] transition-colors"
                    >
                      Never mind, keep my profile
                    </button>
                    <ConfirmButton
                      label="Delete Profile"
                      confirmLabel="Yes, delete permanently"
                      message="This can't be undone."
                      onConfirm={() => void handleDelete()}
                      disabled={deleteSubmitting}
                      className="px-4 py-2 text-sm border border-red-200 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mobile save bar — was pinned below the scroll area (a fixed
            sibling after this container closed), staying in view no
            matter how far you'd scrolled. Moved inside the scroll flow
            instead, as the last thing in the content, so it scrolls away
            like everything else above it. lg:hidden unchanged — desktop's
            top Save button (in the header above) already covers this. */}
        {(tab === 'overview' || tab === 'expertise' || tab === 'settings') && (
          <div className="lg:hidden flex items-center gap-3 mt-8 pt-5 border-t border-[#E8E4DD]">
            <button onClick={handleSave} disabled={saving} className="px-5 py-2 bg-[#B5552E] text-white text-sm font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-60 transition-colors">
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
            {saved && <p className="text-sm text-green-600 font-medium">Saved ✓</p>}
            {saveError && <p className="text-sm text-red-600 font-medium">{saveError}</p>}
          </div>
        )}

      </div>

      {editingLibraryItem && (
        <LibraryItemEditModal
          item={editingLibraryItem}
          onClose={() => setEditingLibraryItem(null)}
          onSaved={setEditingLibraryItem}
        />
      )}
    </div>
  )
}
