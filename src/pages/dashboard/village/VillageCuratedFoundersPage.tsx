import { useState, useMemo, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getFounders, getFounder, updateFounder, updateFoundersBatch, deleteFounderAccount } from '../../../services/founders'
import { getCurrentFounder } from '../../../services/currentFounder'
import { getBusinesses } from '../../../services/businesses'
import { importedContentService } from '../../../services/importedContent'
import { founderClaimService } from '../../../services/founderClaim'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import type { Founder } from '../../../types'
import { CapoBackLink } from '../../../components/dashboard/CapoBackLink'
import { Tabs } from '../../../components/dashboard/Tabs'
import { FounderEditModal } from '../../../components/dashboard/FounderEditModal'
import { VillageBulkImportPage } from './VillageBulkImportPage'
import { LeadSourcesPage } from './LeadSourcesPage'
import { useAuth } from '../../../contexts/AuthContext'
import { canAccessCapoSection, canDeleteCapoData } from '../../../utils/permissions'
import { getAllEditorialItems, writeProfileBio, type EditorialItemRow } from '../../../services/editorialItems'
import { getStories } from '../../../services/stories'
import { runFullEditorialPipeline } from '../../../services/editorialPipeline'
import { runFounderResearch } from '../../../services/editorialResearch'
import { publishFounderArticles } from '../../../services/publishStory'
import { pullVisibleRows } from '../../../lib/entityStore'
import { getSourcedLeads } from '../../../services/sourcedLeads'
import { syncUserDataFromSupabase } from '../../../lib/sync'
import { supabase } from '../../../lib/supabase'

// ─── Status pill ──────────────────────────────────────────────────────────────

// One word, one pill — draft vs. published, claim-pending, and every
// pipeline sub-stage all used to show as separate/stacked pills on the same
// row, which was more status detail than staff scanning this list at a
// glance actually needed. This page is curated founders only (see the
// `founders` filter below) regardless of draft/published, so there's really
// just one normal state ("Curated") plus two that need attention.
// Nothing to flag is nothing shown — no "Curated" pill for the normal
// case. Publish is what clears a row out of "Review": once it's published
// there's nothing left needing a look, so this renders nothing at all.
function SimpleStatus({ founder, items }: { founder: Founder; items: EditorialItemRow[] }) {
  // A pending claim is the single most actionable thing staff can see on
  // this row — it needs an Approve/Reject click, unlike every other status
  // below which is just informational. Checked first so it always wins,
  // same reasoning as Published winning below for its own cases.
  if (founder.profileStatus === 'claim-pending') {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-amber-50 text-amber-700">Claim Pending</span>
  }
  // Published is the final word — a leftover 'review'/'pending' editorial
  // item (e.g. the audit never got a chance to auto-approve before staff
  // published anyway) shouldn't keep showing "Review" on something that's
  // actually live. Checked first, before Failed/Review, so it always wins.
  // Once the founder claims the profile, "Published" stops being accurate —
  // it's their profile now, not a curated one staff is still tending.
  if (founder.status === 'published') {
    // 'verified' is a distinct, further step past 'claimed' (see the
    // "Verify" action below) - clicking it used to make the founder vanish
    // from this whole page entirely, because nothing here ever checked for
    // it (confirmed real: happened to Tibo, and before him Olivia). Treated
    // everywhere else in the app as claimed-or-better (ClaimProfilePage,
    // VillageHQOverviewPage, EmailExportPanel) - given its own pill here
    // too, not just folded into "Claimed", so staff can actually see it.
    if (founder.profileStatus === 'verified') {
      return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-purple-100 text-purple-700">Verified</span>
    }
    if (founder.profileStatus === 'claimed') {
      return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-[#3E6E92]/10 text-[#3E6E92]">Claimed</span>
    }
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-[#5E6B4A]/10 text-[#5E6B4A]">Published</span>
  }
  if (founder.researchStatus === 'failed') {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-red-50 text-red-600">Failed</span>
  }
  if (founder.researchStatus === 'researching') {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-blue-50 text-blue-700">Researching…</span>
  }
  // Was one "Review" label for four genuinely different situations —
  // still researching, written but not yet audited, audit flagged
  // something, and a real reject — with no way to tell "nothing written
  // yet" apart from "fully written, basically ready to publish" at a
  // glance. Confirmed real: that's exactly what made it hard to see
  // which founders could actually be checked and published right now
  // versus which still needed the AI to write something first.
  if (founder.evidenceLedger && items.length === 0) {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-blue-50 text-blue-700">Researched</span>
  }
  if (items.some(i => i.editorial_status === 'review' || i.editorial_status === 'reject')) {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-amber-50 text-amber-700">Needs review</span>
  }
  if (items.some(i => i.editorial_status === 'approved')) {
    // Was the real gap: an audit that passes clean goes straight to
    // 'approved' (see runAudit), which is exactly "written and basically
    // ready to publish" — but this fell through to no badge at all
    // (blank cell) before, so the founders actually ready to just check
    // and publish were the hardest ones to spot, not the easiest.
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-[#5E6B4A]/10 text-[#5E6B4A]">Ready to publish</span>
  }
  if (items.length > 0 && items.every(i => i.editorial_status === 'pending')) {
    return <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-blue-50 text-blue-700">Written</span>
  }
  return null
}

// ─── Bulk action bar ──────────────────────────────────────────────────────────

function BulkBar({
  selected,
  total,
  researching,
  researchProgress,
  onSelectAll,
  onClearAll,
  onPublish,
  onArchive,
  onResearch,
  onFindEmails,
  findingEmails,
  findEmailsProgress,
  onWrite,
  writingBio,
  writeProgress,
  canDelete,
}: {
  selected: Set<string>
  total: number
  researching: boolean
  researchProgress: { done: number; total: number } | null
  onSelectAll: () => void
  onClearAll: () => void
  onPublish: () => void
  onArchive: () => void
  onResearch: () => void
  onFindEmails: () => void
  findingEmails: boolean
  findEmailsProgress: { done: number; total: number } | null
  onWrite: () => void
  writingBio: boolean
  writeProgress: { done: number; total: number } | null
  canDelete: boolean
}) {
  if (selected.size === 0) return null
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#2D2A26] rounded-2xl px-5 py-3 flex items-center gap-4 shadow-2xl">
      <p className="text-xs font-semibold text-white whitespace-nowrap">
        {researching && researchProgress ? `Researching & writing… (${researchProgress.done}/${researchProgress.total})`
          : findingEmails && findEmailsProgress ? `Finding emails… (${findEmailsProgress.done}/${findEmailsProgress.total})`
          : writingBio && writeProgress ? `Writing… (${writeProgress.done}/${writeProgress.total})`
          : `${selected.size} of ${total} selected`}
      </p>
      <div className="flex items-center gap-2">
        {/* Runs (or re-runs, for anything failed/unresearched in the
            selection) the full pipeline — research, bio write + audit, one
            article write + audit per valid source — not just Stage 1
            research. Works on any selection, not just failed ones, so
            this is also how staff kick off the whole thing on a batch
            that was just imported (the only place that does now — see
            runResearchSelected). Skips anything already mid-run, and
            resumes straight into writing for anything already researched
            but not yet written — one button covers both steps, whatever
            state each selected founder happens to be in. Labelled
            "Research" alone used to read as "only does Stage 1," leaving
            staff unsure whether they still had to separately trigger
            writing for anything it touched. */}
        <button
          onClick={onResearch}
          disabled={researching || findingEmails || writingBio}
          className="text-xs px-3 py-1.5 bg-[#3E6E92] text-white rounded-lg font-semibold hover:bg-[#345c7a] disabled:opacity-50 transition-colors"
        >
          {researching ? 'Researching & writing…' : 'Research & write'}
        </button>
        {/* Bio-only rewrite from whatever research already exists — the
            bulk version of Edit's "Rewrite from research" button. Needed
            separately from "Research & write" above because that one
            skips anyone who already has ANY editorial_items (e.g. a
            published article), so it has no way to retry just a failed or
            stale bio on a founder who's otherwise already partway
            written. Never re-researches; founders with no ledger yet
            just fail and get named in the error banner below. */}
        <button
          onClick={onWrite}
          disabled={researching || findingEmails || writingBio}
          className="text-xs px-3 py-1.5 bg-[#3E6E92] text-white rounded-lg font-semibold hover:bg-[#345c7a] disabled:opacity-50 transition-colors"
        >
          {writingBio ? 'Writing…' : 'Write'}
        </button>
        {/* Re-runs Stage 1 research only (not the full bio/article pipeline)
            on the selection — including founders that already have an
            evidenceLedger, which "Research & write" above deliberately
            skips re-researching (it only resumes the writing step for
            those). That's the one way to actually surface a newly-findable
            contact email for an already-curated founder without a costly
            full re-write of their bio/articles too. */}
        <button
          onClick={onFindEmails}
          disabled={researching || findingEmails || writingBio}
          className="text-xs px-3 py-1.5 bg-[#B5552E] text-white rounded-lg font-semibold hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
        >
          {findingEmails ? 'Finding emails…' : 'Find emails'}
        </button>
        <button onClick={onPublish}     className="text-xs px-3 py-1.5 bg-[#5E6B4A] text-white rounded-lg font-semibold hover:bg-[#4a5538] transition-colors">Publish</button>
        {/* Admin/owner only, per direct product decision — Capo staff can
            research, write and publish, but must never be able to
            permanently delete a founder/member's data. */}
        {canDelete && (
          <ConfirmButton
            label="Delete"
            confirmLabel="Yes, delete"
            message={`Delete ${selected.size} founder${selected.size === 1 ? '' : 's'}?`}
            onConfirm={onArchive}
            className="text-xs px-3 py-1.5 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700 transition-colors"
          />
        )}
      </div>
      <div className="flex gap-1">
        <button onClick={onSelectAll} className="text-[10px] text-[#9CA3AF] hover:text-white transition-colors">All</button>
        <span className="text-[#9CA3AF]">·</span>
        <button onClick={onClearAll}  className="text-[10px] text-[#9CA3AF] hover:text-white transition-colors">Clear</button>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function VillageCuratedFoundersPage() {
  const { user } = useAuth()
  const canSeeFounders = canAccessCapoSection(user?.role, 'founders')
  const canSeeImports  = canAccessCapoSection(user?.role, 'imports')
  const canSeeLeadSources = canAccessCapoSection(user?.role, 'leadSources')
  // Deleting an account (not just a curated profile) gets a tighter bar
  // than the founders section itself — matches the edge function's own
  // admin/owner check, this is just so the button isn't shown to editors
  // who'd get a permission error clicking it.
  const canDeleteAccounts = user?.role === 'admin' || user?.role === 'owner'
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // The global auth-level sync runs fire-and-forget on page load (see
  // AuthContext) — a fix to block on it there got reverted same session,
  // since it delayed the public site's own Navbar for every visitor, not
  // just this admin page. The actual bug it was trying to fix is real
  // though, confirmed live: this page could render from a stale/partial
  // cache, with a founder's correctly published+public articles showing
  // "No articles yet" here even though the database had them all along,
  // and nothing auto-corrected it since nothing here subscribes to the
  // cache. Scoped fix instead — just this page explicitly re-pulls the
  // two tables its own content depends on before it lets itself render
  // real data, instead of trusting whatever the global sync happened to
  // have landed already.
  const [dataReady, setDataReady] = useState(() => getFounders().length > 0)
  // pullVisibleRows now reports success/failure instead of silently
  // leaving a stale cache in place on error (see entityStore.ts) — surface
  // that here rather than rendering the list as if it's current when it
  // might not be.
  const [syncFailed, setSyncFailed] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [syncAttempt, setSyncAttempt] = useState(0)
  useEffect(() => {
    // Only blank the whole page for a genuine cold load (nothing cached
    // yet). Confirmed real: every mount — including a remount from
    // something as ordinary as React re-evaluating this lazy route after
    // a publish/curate action elsewhere — re-ran this unconditionally,
    // replacing the entire founders list with "Loading founders…" even
    // though the cache already had a perfectly good copy to keep showing
    // while the resync happened quietly underneath it.
    if (getFounders().length === 0) setDataReady(false)
    setSessionExpired(false)
    void (async () => {
      // Confirmed real: a long-idle tab's access token can go stale without
      // ever throwing an error — PostgREST just quietly treats the request
      // as unauthenticated and applies anon-level RLS instead of staff-
      // level, so this page renders normally but a staff account only ever
      // sees published rows (draft founders silently vanish, no error, no
      // banner). A proactive refresh here either heals it transparently
      // (the common case) or, if the refresh token itself is dead too,
      // fails explicitly — which is the one case actually worth telling
      // the person to sign in again for, rather than guessing from a
      // row count that looked a bit low.
      if (supabase) {
        const { error } = await supabase.auth.refreshSession()
        if (error) { setSessionExpired(true); setDataReady(true); return }
      }
      const [foundersOk, importsOk] = await Promise.all([
        pullVisibleRows('founders', 'founders'),
        pullVisibleRows('imported_content', 'imported_content'),
      ])
      setSyncFailed(!foundersOk || !importsOk)
      setDataReady(true)
    })()
  }, [syncAttempt])
  const [searchParams] = useSearchParams()
  // Export moved to Village Overview — no longer a tab here. The separate
  // Editorial Queue tab/page is gone too — it was a cross-founder review
  // board for the human "approve" step, which auto-approves on a clean
  // audit now (see runAudit); everything it did is already visible right
  // here per-row (the pipeline stage pill) and per-founder (Edit modal's
  // research/audit dropdown). This tab takes its name instead, since this
  // list — filtered to curated founders only, see `founders` below — is
  // effectively what "the editorial queue" now means.
  const [pageTab, setPageTab]     = useState<'founders' | 'published' | 'claimed' | 'imports' | 'leadSources'>(
    searchParams.get('tab') === 'imports' ? 'imports'
    : searchParams.get('tab') === 'leadSources' ? 'leadSources'
    : searchParams.get('tab') === 'published' ? 'published'
    : searchParams.get('tab') === 'claimed' ? 'claimed'
    : !canSeeFounders ? 'imports' : 'founders',
  )
  const [tick, setTick]           = useState(0)
  // So the Lead Sources tab shows a count the moment any lead comes
  // through, without having to click into it first — same idea as the
  // Claimed tab's own badge just above it.
  const [leadsCount, setLeadsCount] = useState(0)
  useEffect(() => {
    if (!canSeeLeadSources) return
    void getSourcedLeads().then(leads => setLeadsCount(leads.length))
  }, [canSeeLeadSources, tick])
  // getFounders() reads purely from the local cache — fine for edits made
  // in this same tab/session, but a founder created a different way (a
  // different tab, a page that was already open before an import
  // finished elsewhere) can be missing from it here even though it's
  // real in the database. Confirmed real: a freshly JSON-imported founder
  // (Justine Youl) had researchStatus completely untouched after clicking
  // Research - the click never even reached the server, because
  // getFounder() couldn't find her locally. One fresh pull on mount, same
  // fix already applied to Culo Members.
  useEffect(() => { void syncUserDataFromSupabase(true).then(refresh) }, [])
  // Research/write/audit status per founder — shown right here, not only
  // in Bulk Import's own session view, since this list is where staff
  // actually come back to review and publish. Re-fetched whenever tick
  // bumps (an edit/publish/delete already does).
  const [editorialItemsAll, setEditorialItemsAll] = useState<EditorialItemRow[]>([])
  const [editorialItemsTick, setEditorialItemsTick] = useState(-1)
  if (editorialItemsTick !== tick) {
    setEditorialItemsTick(tick)
    void getAllEditorialItems().then(setEditorialItemsAll)
  }
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [copiedId, setCopiedId]   = useState<string | null>(null)

  function copyProfileLink(f: { id: string; slug: string }) {
    void navigator.clipboard.writeText(`${window.location.origin}/founders/${f.slug}`)
    setCopiedId(f.id)
    setTimeout(() => setCopiedId(prev => prev === f.id ? null : prev), 2000)
  }
  const [search, setSearch]       = useState('')
  const [sortBy, setSortBy]       = useState<'newest' | 'oldest' | 'name-az' | 'name-za'>('newest')
  const [filterIndustry, setFilterIndustry] = useState('all')
  const [filterStatus, setFilterStatus]     = useState('all')
  const [filterHasYT, setFilterHasYT]       = useState(false)
  const [filterHasWeb, setFilterHasWeb]     = useState(false)
  const [filterHasBiz, setFilterHasBiz]     = useState(false)
  const [filterHasContent, setFilterHasContent] = useState(false)
  const [filterHasClaim, setFilterHasClaim] = useState(false)
  const [filterHasEmail, setFilterHasEmail] = useState(false)
  const [selected, setSelected]   = useState<Set<string>>(new Set())
  const [researching, setResearching] = useState(false)
  const [researchProgress, setResearchProgress] = useState<{ done: number; total: number } | null>(null)
  const [findingEmails, setFindingEmails] = useState(false)
  const [findEmailsProgress, setFindEmailsProgress] = useState<{ done: number; total: number } | null>(null)
  const [writingBio, setWritingBio] = useState(false)
  const [writeProgress, setWriteProgress] = useState<{ done: number; total: number } | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [editingFounder, setEditingFounder] = useState<Founder | null>(null)
  void tick

  const refresh = () => { setTick(t => t + 1); setSelected(new Set()) }

  async function handleDeleteAccount(f: Founder) {
    setBulkError(null)
    setDeletingId(f.id)
    const result = await deleteFounderAccount(f.id)
    setDeletingId(null)
    if (!result.success) { setBulkError(result.error ?? 'Could not delete this account. Try again.'); return }
    refresh()
  }

  // This whole page manages CULO's own curated batch. 'claimed' stays in —
  // otherwise a founder who claims a published profile just vanishes from
  // the Published tab instead of showing as Claimed. 'verified' stays in
  // for the same reason: it used to be left out on the theory that a
  // verified founder fully self-manages from here on and doesn't need
  // staff's tools anymore — but every other page that checks profileStatus
  // (ClaimProfilePage, VillageHQOverviewPage, EmailExportPanel) already
  // treats 'verified' as claimed-or-better, not as "hide this founder
  // entirely". Leaving it out here just meant clicking the "Verify" action
  // made the founder silently vanish from this whole page with zero
  // warning — confirmed real, happened to both Tibo and (earlier) Olivia.
  const founders  = getFounders().filter(f => f.profileStatus === 'village-curated' || f.profileStatus === 'claim-pending' || f.profileStatus === 'claimed' || f.profileStatus === 'verified')
  const businesses = getBusinesses()
  const claims    = founderClaimService.getAll()

  const claimEmailByFounder = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of claims) {
      if (c.requesterEmail && !map.has(c.founderId)) map.set(c.founderId, c.requesterEmail)
    }
    return map
  }, [claims])

  const claimByFounder = useMemo(() => {
    const map = new Map<string, boolean>()
    for (const c of claims) map.set(c.founderId, true)
    return map
  }, [claims])

  // The actual pending claim per founder — requester name/id, for the
  // Approve/Reject action in the Claimed tab below (claimByFounder above is
  // just a boolean presence flag for the filter checkbox, not enough here).
  const pendingClaimByFounder = useMemo(() => {
    const map = new Map<string, typeof claims[number]>()
    for (const c of claims) if (c.status === 'pending') map.set(c.founderId, c)
    return map
  }, [claims])

  const contentCountByFounder = useMemo(() => {
    const all = importedContentService.getAll()
    const counts = new Map<string, number>()
    for (const c of all) counts.set(c.founderId, (counts.get(c.founderId) ?? 0) + 1)
    return counts
  }, [tick])

  // Catches the exact failure mode that happened for real with Tibo: a
  // curated founder signs up through plain /join instead of using their
  // claim link, and (before that gap was closed — see ensureJoinedFounder)
  // ends up with a second, blank founder record under their real account
  // while their actual curated profile sits untouched and unclaimed. That
  // second record's profileStatus is never 'village-curated'/'claim-pending'
  // (it's a normal self-serve signup), so it never shows up in `founders`
  // above — this checks the FULL list for a same-name match with a real
  // linked account, so staff can catch and merge it before it's noticed by
  // the founder complaining their content "isn't there".
  const duplicateWarningByFounder = useMemo(() => {
    void tick
    const all = getFounders()
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
    const warnings = new Map<string, string>()
    for (const f of all) {
      if (f.profileStatus !== 'village-curated' && f.profileStatus !== 'claim-pending') continue
      const fNorm = normalize(f.name)
      if (!fNorm) continue
      const match = all.find(o => o.id !== f.id && (o.userId || o.claimedByUserId) && normalize(o.name) === fNorm)
      if (match) {
        warnings.set(f.id, `Possible duplicate — "${match.name}" (/${match.slug}) already has a real account signed up separately. This profile (${f.slug}) is still unclaimed.`)
      }
    }
    return warnings
  }, [tick])

  // Separate from contentCountByFounder above (which the existing "Has
  // Content"/search-subtitle uses deliberately count everything, staff-
  // curated included, for a full audit view) — this one backs the
  // "Imported" badge specifically, which is supposed to mean "this founder
  // has used their own Import Content page". Every curated founder gets at
  // least a few staff-created rows automatically (sourceLinks alone
  // guarantees it), which is exactly why that badge was showing on every
  // single one of them regardless of whether they'd done anything at all.
  const founderAddedCountByFounder = useMemo(() => {
    const all = importedContentService.getAll().filter(c => !c.staffCreated)
    const counts = new Map<string, number>()
    for (const c of all) counts.set(c.founderId, (counts.get(c.founderId) ?? 0) + 1)
    return counts
  }, [tick])

  // "Imported" + a published count, at a glance per row, without opening
  // anything — the lightweight version of being able to peek at a member's
  // content (see VillageCreativeMembersPage for the subscription-focused
  // list; this is "do they have real content, and how much of it is live").
  const publishedCountByFounder = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of getStories({ publicOnly: true })) counts.set(s.founderId, (counts.get(s.founderId) ?? 0) + 1)
    return counts
  }, [tick])

  const industries = useMemo(() => [...new Set(founders.map(f => f.industry.name))].sort(), [founders])

  // The queue used to also catch a published founder that still genuinely
  // needs staff attention (research failed or still running, an article
  // stuck at review/pending/reject) — narrowing this to draft-only status
  // silently dropped every one of those from view the moment they
  // published, even though the exact same "needs review" concept is still
  // used a few lines down just to *sort* this tab. Confirmed real: Lucy
  // Blakiston's flagged research sat invisible here despite already being
  // published. Widened back to draft OR a genuine pending signal.
  const curatedDraftFounders = useMemo(() => founders.filter(f => {
    if (f.status === 'draft') return true
    if (f.status !== 'published' && f.status !== 'featured') return false
    if (f.researchStatus === 'failed' || f.researchStatus === 'researching') return true
    return editorialItemsAll.some(i => i.founder_id === f.id && (i.editorial_status === 'review' || i.editorial_status === 'pending' || i.editorial_status === 'reject'))
  }), [founders, editorialItemsAll])
  // Was `f.status !== 'draft'`, which let archived (soft-deleted) founders leak back in here —
  // an archived founder with unaudited editorial items showed a "Written" badge inside what
  // looked like the Published list. Published now means actually published/featured content.
  const publishedFounders    = useMemo(() => founders.filter(f => f.status === 'published' || f.status === 'featured'), [founders])
  const claimedFounders      = useMemo(() => founders.filter(f => f.profileStatus === 'claimed' || f.profileStatus === 'verified' || f.profileStatus === 'claim-pending'), [founders])

  // Filter + sort
  const filtered = useMemo(() => {
    // Published founders have their own tab now — the queue itself is only
    // ever the ones still needing work.
    let list = [...(pageTab === 'published' ? publishedFounders : pageTab === 'claimed' ? claimedFounders : curatedDraftFounders)]

    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(f =>
        f.name.toLowerCase().includes(q) ||
        f.industry.name.toLowerCase().includes(q) ||
        f.location.name.toLowerCase().includes(q) ||
        f.slug.toLowerCase().includes(q) ||
        f.signupEmail?.toLowerCase().includes(q)
      )
    }

    if (filterIndustry !== 'all') list = list.filter(f => f.industry.name === filterIndustry)
    if (filterStatus   !== 'all') list = list.filter(f => (f.profileStatus ?? f.status) === filterStatus)
    if (filterHasYT)              list = list.filter(f => !!f.youtube)
    if (filterHasWeb)             list = list.filter(f => !!f.website)
    if (filterHasBiz)             list = list.filter(f => businesses.some(b => b.founderId === f.id))
    if (filterHasContent)         list = list.filter(f => (contentCountByFounder.get(f.id) ?? 0) > 0)
    if (filterHasClaim)           list = list.filter(f => claimByFounder.has(f.id))
    if (filterHasEmail)           list = list.filter(f => claimEmailByFounder.has(f.id))

    // On the Published tab, "newest" means most recently published, not
    // most recently created — a founder curated weeks ago and only
    // published today should show at the top, not buried under founders
    // imported earlier but published sooner. Falls back to createdAt for
    // anything published before publishedAt started getting set.
    const sortDate = (f: Founder) => (pageTab === 'published' ? f.publishedAt ?? f.createdAt : f.createdAt)
    // Claimed tab: newest claim first, regardless of the sortBy picker —
    // per direct product direction (2026-11-17). Sorts by claimedAt (when
    // this specific claim actually happened), not createdAt (when the
    // curated profile was first made, which could be months earlier and
    // says nothing about claim recency) — falls back to createdAt only
    // for the rare founder claimed before claimedAt existed as a field.
    if (pageTab === 'claimed') {
      list.sort((a, b) => (b.claimedAt ?? b.createdAt).localeCompare(a.claimedAt ?? a.createdAt))
    } else {
      list.sort((a, b) => {
        if (sortBy === 'newest')  return sortDate(b).localeCompare(sortDate(a))
        if (sortBy === 'oldest')  return sortDate(a).localeCompare(sortDate(b))
        if (sortBy === 'name-az') return a.name.localeCompare(b.name)
        if (sortBy === 'name-za') return b.name.localeCompare(a.name)
        return 0
      })
    }

    // Queue order regardless of the chosen sort: needs-review on top (the
    // actual work waiting on staff), failed research at the very bottom
    // (needs attention, but nothing to review yet), everything else in the
    // middle. Array.sort is stable, so this second pass only reorders by
    // that priority without disturbing the order above within each group.
    //
    // Founders tab (the review queue) only — confirmed real bug: this ran
    // unconditionally on every tab, including Published, so a founder with
    // any leftover pending/review editorial_item (Renate Crollini: an old
    // unapproved bio draft and an article still at "review" from weeks
    // back) got pinned to the very top of the Published list forever,
    // completely overriding "newest first" no matter how many founders
    // were published more recently. That queue-urgency concept only makes
    // sense for the review queue; Published should sort purely by when it
    // was actually published.
    if (pageTab === 'founders') {
      const priority = (f: Founder): number => {
        if (f.researchStatus === 'failed') return 2
        const items = editorialItemsAll.filter(i => i.founder_id === f.id)
        const needsReview = f.researchStatus === 'researching'
          || items.some(i => i.editorial_status === 'review' || i.editorial_status === 'pending' || i.editorial_status === 'reject')
        return needsReview ? 0 : 1
      }
      list.sort((a, b) => priority(a) - priority(b))
    }

    return list
  }, [tick, search, sortBy, filterIndustry, filterStatus, filterHasYT, filterHasWeb, filterHasBiz, filterHasContent, filterHasClaim, filterHasEmail, curatedDraftFounders, publishedFounders, claimedFounders, pageTab, businesses, contentCountByFounder, claimByFounder, claimEmailByFounder, editorialItemsAll])

  // Bulk operations — one Supabase upsert/delete + one cache rewrite per batch,
  // not one round-trip per founder (see Sprint 19B-Fix audit for the O(n²) bug
  // this replaces).
  async function bulkUpdate(ids: Set<string>, patch: Partial<Founder>): Promise<boolean> {
    setBulkError(null)
    const allFounders = getFounders()
    const targets = Array.from(ids)
      .map(id => allFounders.find(fo => fo.id === id))
      .filter((f): f is Founder => !!f)
      .map(f => ({ ...f, ...patch }))
    const result = await updateFoundersBatch(targets)
    if (!result.success) setBulkError(result.error ?? `Failed to update ${ids.size} founder${ids.size === 1 ? '' : 's'}. Try again.`)
    refresh()
    return result.success
  }

  // Same fix as the Edit modal's own Publish button (see publishFounderArticles) —
  // publishing a founder from this list is the same human approval moment,
  // so their still-draft articles need to go live with them here too, not
  // just when publishing happens to go through the modal instead.
  async function publishSelected(ids: Set<string>) {
    const allFounders = getFounders()
    const targets = Array.from(ids).map(id => allFounders.find(fo => fo.id === id)).filter((f): f is Founder => !!f)
    // Confirmed real: this used to publish every target's articles live
    // unconditionally, even when the founder status update above failed —
    // content going public while the founder record itself never actually
    // flipped to "published" (bulkUpdate already sets bulkError and
    // refreshes the list on failure, see above; just wasn't being checked
    // here before proceeding).
    const ok = await bulkUpdate(ids, { status: 'published', publishedAt: new Date().toISOString() })
    if (!ok) return
    for (const f of targets) await publishFounderArticles(f)
  }

  // A real soft-delete, not deleteFoundersBatch's hard DELETE — see the
  // incident writeup in 055_deletion_safety_gates.sql. The button has
  // always said "Archive," so it should behave like one: reversible,
  // auditable via status history, never a silent permanent wipe (which
  // also cascaded to every byte of the founder's imported_content and
  // connected_sources before that migration closed the cascade hole).
  async function archiveSelected(ids: Set<string>) {
    await bulkUpdate(ids, { status: 'archived' })
  }

  // Runs (or re-runs) the FULL pipeline — research, bio write + audit, one
  // article write + audit per valid source — for whatever's selected.
  // Used to only run Stage 1 research here, leaving staff to separately
  // open each founder's Edit and press "Write from research" by hand; this
  // is now the one place that triggers the whole thing, replacing the
  // old Bulk Import results-screen panel entirely (see
  // DashboardBulkImportPage, which no longer triggers research/writing at
  // all, auto or manual). Covers a freshly imported batch with no research
  // yet, a mix of failed ones to retry, or both at once. Skips anything
  // already mid-run so re-clicking a selection that includes in-progress
  // founders doesn't fire a second overlapping request for them.
  async function runResearchSelected(ids: Set<string>) {
    const targets = Array.from(ids).filter(id => getFounder(id)?.researchStatus !== 'researching')
    if (targets.length === 0) return
    setBulkError(null)
    setResearching(true)
    setResearchProgress({ done: 0, total: targets.length })
    // Confirmed real: this loop had no try/catch at all — one founder
    // hitting an unexpected error killed the whole batch outright,
    // leaving everyone after it in the selection completely unprocessed
    // and the progress bar frozen forever with nothing ever shown (read
    // as "it just stopped" at whatever count it reached). The pipeline
    // itself now also can't throw (see runFullEditorialPipeline's own
    // catch), but this stays as a second line of defence — plus it's the
    // only place that can actually report which founders failed by name
    // so staff know exactly who to retry instead of guessing.
    const failedNames: string[] = []
    try {
      for (let i = 0; i < targets.length; i++) {
        const id = targets[i]!
        try {
          const result = await runFullEditorialPipeline(id)
          if (result.error) failedNames.push(getFounder(id)?.name ?? id)
        } catch {
          failedNames.push(getFounder(id)?.name ?? id)
        }
        setResearchProgress({ done: i + 1, total: targets.length })
      }
    } finally {
      setResearching(false)
      setResearchProgress(null)
      refresh()
    }
    if (failedNames.length > 0) {
      setBulkError(`${targets.length - failedNames.length} of ${targets.length} finished. These need another try: ${failedNames.join(', ')}.`)
    }
  }

  // Stage 1 research only, re-run unconditionally even for a founder that
  // already has an evidenceLedger — runFullEditorialPipeline above
  // deliberately skips re-researching anyone already researched, so this
  // is the only path that re-checks an already-curated founder for a
  // newly-findable contact email without also re-writing their bio and
  // articles (slower and costs real AI spend for no reason when all
  // that's wanted is the email). Same per-item try/catch pattern as
  // runResearchSelected so one failure doesn't kill the whole batch.
  async function findEmailsSelected(ids: Set<string>) {
    const targets = Array.from(ids).filter(id => getFounder(id)?.researchStatus !== 'researching')
    if (targets.length === 0) return
    setBulkError(null)
    setFindingEmails(true)
    setFindEmailsProgress({ done: 0, total: targets.length })
    const failedNames: string[] = []
    try {
      for (let i = 0; i < targets.length; i++) {
        const id = targets[i]!
        try {
          const result = await runFounderResearch(id)
          if (!result.success) failedNames.push(getFounder(id)?.name ?? id)
        } catch {
          failedNames.push(getFounder(id)?.name ?? id)
        }
        setFindEmailsProgress({ done: i + 1, total: targets.length })
      }
    } finally {
      setFindingEmails(false)
      setFindEmailsProgress(null)
      refresh()
    }
    if (failedNames.length > 0) {
      setBulkError(`${targets.length - failedNames.length} of ${targets.length} finished. These need another try: ${failedNames.join(', ')}.`)
    }
  }

  // Bio-only rewrite from whatever research already exists — same single
  // call the "Rewrite from research" button in Edit makes, just run across
  // a whole selection. Exists separately from "Research & write" because
  // that one skips anyone who already has ANY editorial_items at all (see
  // runFullEditorialPipeline), so a founder with a published article but a
  // genuinely failed/stale bio had no bulk way to retry just the bio —
  // only re-opening Edit and clicking the single-founder button one at a
  // time. Never re-runs research itself; founders with no ledger yet just
  // fail with "Run research before writing," surfaced below same as any
  // other failure.
  async function writeBioSelected(ids: Set<string>) {
    const targets = Array.from(ids).filter(id => getFounder(id)?.researchStatus !== 'researching')
    if (targets.length === 0) return
    setBulkError(null)
    setWritingBio(true)
    setWriteProgress({ done: 0, total: targets.length })
    const failedNames: string[] = []
    try {
      for (let i = 0; i < targets.length; i++) {
        const id = targets[i]!
        try {
          const result = await writeProfileBio(id)
          if (!result.success) {
            failedNames.push(getFounder(id)?.name ?? id)
          } else if (result.item?.auto_publish_allowed && result.item.draft_content?.body) {
            const latest = getFounder(id)
            if (latest) await updateFounder({ ...latest, bio: result.item.draft_content.body })
          }
        } catch {
          failedNames.push(getFounder(id)?.name ?? id)
        }
        setWriteProgress({ done: i + 1, total: targets.length })
      }
    } finally {
      setWritingBio(false)
      setWriteProgress(null)
      refresh()
    }
    if (failedNames.length > 0) {
      setBulkError(`${targets.length - failedNames.length} of ${targets.length} finished. These need another try: ${failedNames.join(', ')}.`)
    }
  }

  // The Pretty Cool Marketing staff account itself sometimes shows up in
  // this list (it's a real founder record) — it must never be selectable
  // for bulk archive/delete, so it's excluded from selection entirely and
  // never shows a checkbox. Same for the real owner's own personal founder
  // profile ("Shakas Designer", slug shakas-designer) — nobody but the
  // owner logged in as themselves manages that row, ever.
  const PROTECTED_EMAIL = 'support@prettycoolmarketing.com'
  const PROTECTED_FOUNDER_SLUG = 'shakas-designer'
  const isProtectedFounder = (f: Founder) => f.signupEmail?.toLowerCase() === PROTECTED_EMAIL || f.slug === PROTECTED_FOUNDER_SLUG

  function toggleSelect(id: string) {
    if (founders.find(f => f.id === id && isProtectedFounder(f))) return
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const activeFiltersCount = [filterHasYT, filterHasWeb, filterHasBiz, filterHasContent, filterHasClaim, filterHasEmail].filter(Boolean).length +
    (filterIndustry !== 'all' ? 1 : 0) + (filterStatus !== 'all' ? 1 : 0)

  const selectableFiltered = filtered.filter(f => !isProtectedFounder(f))

  // Resolves to the real personal founder account of whoever is logged in
  // right now (null for a staff account with no founder profile of its
  // own) — used so the owner's protected row (shakas-designer) only ever
  // shows manage actions when the person viewing it really is the owner.
  const ownFounderId = useMemo(() => getCurrentFounder(user)?.id ?? null, [user, tick])
  const isLockedFromViewer = (f: Founder) => f.slug === PROTECTED_FOUNDER_SLUG && f.id !== ownFounderId

  if (!dataReady) {
    return (
      <div className="p-8 max-w-5xl pb-24 text-sm text-[#9CA3AF]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
        Loading founders…
      </div>
    )
  }

  return (
    <div className="p-8 max-w-5xl pb-24" style={{ fontFamily: "'DM Sans', sans-serif" }}>
      <CapoBackLink />

      {sessionExpired && (
        <div className="mb-5 flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <p className="text-sm text-amber-800">
            Your session has expired — sign in again to see everything, including drafts awaiting review.
          </p>
          <Link
            to="/dashboard/login"
            className="text-xs font-semibold px-3 py-1.5 bg-white border border-amber-300 text-amber-800 rounded-lg hover:bg-amber-100 transition-colors shrink-0"
          >
            Sign in
          </Link>
        </div>
      )}

      {syncFailed && !sessionExpired && (
        <div className="mb-5 flex items-center justify-between gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <p className="text-sm text-red-700">
            Couldn't load the latest data — what's showing below may be out of date or missing rows.
          </p>
          <button
            onClick={() => setSyncAttempt(n => n + 1)}
            className="text-xs font-semibold px-3 py-1.5 bg-white border border-red-300 text-red-700 rounded-lg hover:bg-red-100 transition-colors shrink-0"
          >
            Try again
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-widest mb-1">CAPO · Village Staff</p>
          <h1 className="text-2xl font-bold text-[#2D2A26]">Curated Founders</h1>
          <p className="text-sm text-[#6B7280] mt-0.5">Search, filter and bulk-manage all founders in the Village.</p>
        </div>
        {pageTab === 'founders' && (
          <Link
            to="/dashboard/curated-profiles/new"
            className="flex-shrink-0 px-4 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
          >
            + Add Founder
          </Link>
        )}
      </div>

      <Tabs
        tabs={[
          ...(canSeeImports ? [{ key: 'imports', label: 'Bulk Import' }] : []),
          ...(canSeeFounders ? [{ key: 'founders', label: 'Editorial Queue' }] : []),
          ...(canSeeFounders ? [{ key: 'published', label: 'Published', badge: publishedFounders.length }] : []),
          ...(canSeeFounders ? [{ key: 'claimed', label: 'Claimed', badge: claimedFounders.length }] : []),
          ...(canSeeLeadSources ? [{ key: 'leadSources', label: 'Lead Sources', badge: leadsCount }] : []),
        ]}
        active={pageTab}
        onChange={key => setPageTab(key as 'founders' | 'published' | 'claimed' | 'imports' | 'leadSources')}
        className="mb-6"
      />

      {pageTab === 'imports' && canSeeImports && <VillageBulkImportPage embedded />}
      {pageTab === 'leadSources' && canSeeLeadSources && <LeadSourcesPage embedded />}

      {(pageTab === 'founders' || pageTab === 'published' || pageTab === 'claimed') && canSeeFounders && (
      <>
      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Total',         value: founders.length,                color: 'text-[#B5552E]' },
          { label: 'Awaiting review', value: curatedDraftFounders.length,  color: 'text-amber-600' },
          { label: 'Published',     value: publishedFounders.length,       color: 'text-[#5E6B4A]' },
          { label: 'Filtered',      value: filtered.length,                color: 'text-[#2D2A26]' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-[#E8E4DD] px-3 py-2.5">
            <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
            <p className="text-[10px] text-[#9CA3AF]">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Search + sort */}
      <div className="flex gap-3 mb-3">
        <input
          className="flex-1 px-3 py-2.5 rounded-xl border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white placeholder:text-[#9CA3AF]"
          placeholder="Search founders by name, industry, location or slug..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select
          className="px-3 py-2.5 rounded-xl border border-[#E8E4DD] text-sm text-[#2D2A26] bg-white focus:outline-none focus:border-[#B5552E]"
          value={sortBy}
          onChange={e => setSortBy(e.target.value as typeof sortBy)}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name-az">Name A–Z</option>
          <option value="name-za">Name Z–A</option>
        </select>
        <button
          onClick={() => setFiltersOpen(o => !o)}
          className={`px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
            activeFiltersCount > 0
              ? 'border-[#B5552E] bg-[#B5552E]/10 text-[#B5552E]'
              : 'border-[#E8E4DD] bg-white text-[#6B7280] hover:border-[#B5552E] hover:text-[#B5552E]'
          }`}
        >
          Filters{activeFiltersCount > 0 && ` (${activeFiltersCount})`}
        </button>
      </div>

      {/* Filter panel */}
      {filtersOpen && (
        <div className="bg-white rounded-xl border border-[#E8E4DD] p-4 mb-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide mb-1">Industry</label>
              <select
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-xs bg-white focus:outline-none focus:border-[#B5552E]"
                value={filterIndustry}
                onChange={e => setFilterIndustry(e.target.value)}
              >
                <option value="all">All industries</option>
                {industries.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide mb-1">Status</label>
              <select
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-xs bg-white focus:outline-none focus:border-[#B5552E]"
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="village-curated">Village Curated</option>
                <option value="claim-pending">Claim Pending</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {([
              ['Has YouTube', filterHasYT, setFilterHasYT],
              ['Has Website', filterHasWeb, setFilterHasWeb],
              ['Has Business', filterHasBiz, setFilterHasBiz],
              ['Has Content', filterHasContent, setFilterHasContent],
              ['Has Claim',   filterHasClaim, setFilterHasClaim],
              ['Has Email',   filterHasEmail, setFilterHasEmail],
            ] as [string, boolean, (v: boolean) => void][]).map(([label, val, set]) => (
              <button
                key={label}
                onClick={() => set(!val)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  val ? 'bg-[#5E6B4A] border-[#5E6B4A] text-white' : 'bg-white border-[#E8E4DD] text-[#6B7280] hover:border-[#B5552E]'
                }`}
              >
                {label}
              </button>
            ))}
            {activeFiltersCount > 0 && (
              <button
                onClick={() => {
                  setFilterIndustry('all'); setFilterStatus('all')
                  setFilterHasYT(false); setFilterHasWeb(false); setFilterHasBiz(false)
                  setFilterHasContent(false); setFilterHasClaim(false); setFilterHasEmail(false)
                }}
                className="text-xs px-3 py-1.5 rounded-full border border-red-200 text-red-500 hover:bg-red-50 transition-colors"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* Table — a fixed 12-column grid like this doesn't survive a phone
          screen (every cell squeezes past readable), so it scrolls
          sideways on mobile at a fixed minimum width instead of squishing.
          Desktop never notices since it's already wider than the min. */}
      <div className="bg-white rounded-xl border border-[#E8E4DD] overflow-hidden overflow-x-auto">
      <div className="min-w-[880px]">
        {/* Header */}
        <div className="grid grid-cols-12 gap-3 px-5 py-2.5 bg-[#F8F5F0] border-b border-[#E8E4DD]">
          <div className="col-span-1 flex items-center">
            <input
              type="checkbox"
              checked={selectableFiltered.length > 0 && selected.size === selectableFiltered.length}
              onChange={() => {
                if (selected.size === selectableFiltered.length) setSelected(new Set())
                else setSelected(new Set(selectableFiltered.map(f => f.id)))
              }}
              className="accent-[#B5552E]"
            />
          </div>
          <p className="col-span-3 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Founder</p>
          <p className="col-span-2 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Industry</p>
          <p className="col-span-1 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide text-center">Links</p>
          <p className="col-span-2 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Status</p>
          <p className="col-span-3 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Actions</p>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-semibold text-[#2D2A26] mb-1">No founders match your filters</p>
            <p className="text-xs text-[#9CA3AF]">Try adjusting your search or filters.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#F3EDE6]">
            {filtered.map(f => {
              const biz          = businesses.find(b => b.founderId === f.id)
              const contentCount = contentCountByFounder.get(f.id) ?? 0
              const founderAddedCount = founderAddedCountByFounder.get(f.id) ?? 0
              const publishedCount = publishedCountByFounder.get(f.id) ?? 0
              const hasEmail     = claimEmailByFounder.has(f.id)
              const isSelected   = selected.has(f.id)
              const duplicateWarning = duplicateWarningByFounder.get(f.id)
              const pendingClaim = pendingClaimByFounder.get(f.id)

              return (
                <div key={f.id} className={`grid grid-cols-12 gap-3 px-5 py-3.5 items-center transition-colors ${isSelected ? 'bg-[#B5552E]/5' : duplicateWarning ? 'bg-red-50' : 'hover:bg-[#F8F5F0]'}`}>
                  <div className="col-span-1">
                    {!isProtectedFounder(f) && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(f.id)}
                        className="accent-[#B5552E]"
                      />
                    )}
                  </div>
                  <div className="col-span-3 flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#F3EDE6] flex-shrink-0 flex items-center justify-center text-[#B5552E] text-xs font-bold">
                      {f.avatar
                        ? <img src={f.avatar} alt="" className="w-full h-full rounded-full object-cover" />
                        : f.name[0]
                      }
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#2D2A26] truncate">{f.name}</p>
                      <p className="text-[10px] text-[#9CA3AF] truncate">
                        {f.signupEmail ?? biz?.name ?? '—'}
                        {contentCount > 0 && ` · ${contentCount} import${contentCount !== 1 ? 's' : ''}`}
                        {hasEmail && ' · ✉'}
                        {f.signupProduct && ` · via ${f.signupProduct === 'canva' ? 'Canva' : 'Village'}`}
                      </p>
                      {duplicateWarning && (
                        <p className="text-[10px] font-semibold text-red-600 mt-0.5" title={duplicateWarning}>
                          ⚠ Possible duplicate account
                        </p>
                      )}
                      {pendingClaim && (
                        <p className="text-[10px] font-semibold text-amber-700 mt-0.5 truncate">
                          Claimed by {pendingClaim.requesterName} ({pendingClaim.requesterEmail})
                        </p>
                      )}
                    </div>
                  </div>
                  {/* Editorial Queue is a name-then-decide list — "just the
                      name with view page or publish", not every column the
                      Published/Claimed tabs find useful — industry and
                      platform dots stay empty (but keep their grid spans,
                      so the row doesn't have to be laid out differently
                      per tab) rather than showing staff detail that's not
                      what this particular tab is for. */}
                  <p className="col-span-2 text-xs text-[#6B7280] truncate">{pageTab === 'founders' ? '' : f.industry.name}</p>
                  <div className="col-span-1 flex gap-1 justify-center">
                    {pageTab !== 'founders' && f.youtube   && <span title="YouTube"   className="w-1.5 h-1.5 rounded-full bg-red-400"      />}
                    {pageTab !== 'founders' && f.instagram && <span title="Instagram" className="w-1.5 h-1.5 rounded-full bg-pink-400"     />}
                    {pageTab !== 'founders' && f.linkedin  && <span title="LinkedIn"  className="w-1.5 h-1.5 rounded-full bg-blue-400"     />}
                    {pageTab !== 'founders' && f.website   && <span title="Website"   className="w-1.5 h-1.5 rounded-full bg-[#B5552E]"   />}
                    {pageTab !== 'founders' && f.podcast   && <span title="Podcast"   className="w-1.5 h-1.5 rounded-full bg-purple-400"  />}
                    {pageTab !== 'founders' && f.tiktok    && <span title="TikTok"    className="w-1.5 h-1.5 rounded-full bg-neutral-500" />}
                  </div>
                  {/* This column is only 2/12 of an already-tight 880px
                      table (see the min-w comment above) — two more full
                      pill badges wrapped onto 2-3 lines here, making rows
                      tall and messy on top of the sideways scroll mobile
                      already needs. A single compact text line under the
                      status pill instead, no wrapping pills. */}
                  <div className="col-span-2 flex flex-col gap-0.5">
                    <SimpleStatus founder={f} items={editorialItemsAll.filter(i => i.founder_id === f.id)} />
                    {(founderAddedCount > 0 || publishedCount > 0) && (
                      <p
                        title={`${founderAddedCount} item${founderAddedCount !== 1 ? 's' : ''} the founder imported themselves, ${publishedCount} published article${publishedCount !== 1 ? 's' : ''}`}
                        className="text-[10px] text-[#9CA3AF] whitespace-nowrap"
                      >
                        {founderAddedCount > 0 && 'Imported'}
                        {founderAddedCount > 0 && publishedCount > 0 && ' · '}
                        {publishedCount > 0 && `${publishedCount} published`}
                      </p>
                    )}
                  </div>
                  <div className="col-span-3 flex items-center justify-between gap-2">
                    {isLockedFromViewer(f) ? (
                      <p className="text-[10px] text-[#9CA3AF] italic">Owner-managed — no CAPO actions</p>
                    ) : (
                    <>
                    {/* View sits alone on the far left, well clear of the
                        destructive actions on the right — deliberately not
                        next to Delete, so the two are never in easy reach
                        of the same misclick. */}
                    <div className="flex items-center gap-3 shrink-0">
                      <Link
                        to={`/founders/${f.slug}`}
                        target="_blank"
                        className="text-[10px] text-[#9CA3AF] hover:text-[#B5552E] transition-colors"
                      >
                        View ↗
                      </Link>
                      <button
                        onClick={() => setEditingFounder(f)}
                        className="text-xs font-semibold px-3 py-1.5 bg-white border border-[#E8E4DD] text-[#B5552E] rounded-lg hover:border-[#B5552E]/40 transition-colors"
                      >
                        Edit
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                      {/* Copy this curated profile's public link to send to
                          the real founder so they can claim it — only makes
                          sense before they actually have (claimed). */}
                      {!f.userId && f.profileStatus === 'village-curated' && (
                        <button
                          onClick={() => copyProfileLink(f)}
                          className="text-[10px] text-[#9CA3AF] hover:text-[#B5552E] transition-colors"
                        >
                          {copiedId === f.id ? 'Copied ✓' : 'Copy link to claim'}
                        </button>
                      )}
                      {pendingClaim && (
                        <>
                          <ConfirmButton
                            label="Approve"
                            confirmLabel="Yes, approve"
                            message={`Transfer ownership of this profile to ${pendingClaim.requesterName}?`}
                            onConfirm={() => void founderClaimService.approve(pendingClaim.id, user?.email).then(result => {
                              if (!result.success) { alert(result.error ?? 'Could not approve. Please try again.'); return }
                              refresh()
                            })}
                            className="text-[10px] font-semibold text-[#5E6B4A] hover:underline"
                          />
                          <ConfirmButton
                            label="Reject"
                            confirmLabel="Yes, reject"
                            message={`Reject ${pendingClaim.requesterName}'s claim? This profile goes back to unclaimed.`}
                            onConfirm={() => void founderClaimService.reject(pendingClaim.id, user?.email).then(result => {
                              if (!result.success) { alert(result.error ?? 'Could not reject. Please try again.'); return }
                              refresh()
                            })}
                            className="text-[10px] text-red-500 hover:text-red-600 transition-colors"
                          />
                        </>
                      )}
                      {f.profileStatus === 'claimed' && (
                        <ConfirmButton
                          label="Verify"
                          confirmLabel="Yes, verify"
                          message="Marks this founder as verified."
                          onConfirm={() => void founderClaimService.markVerified(f.id).then(result => {
                            if (!result.success) { alert(result.error ?? 'Could not update. Please try again.'); return }
                            refresh()
                          })}
                          className="text-[10px] text-[#B5552E] hover:underline"
                        />
                      )}
                      {f.profileStatus === 'verified' && (
                        <span className="text-[10px] font-semibold text-purple-700">Verified ✓</span>
                      )}
                      {canDeleteAccounts && (
                        <ConfirmButton
                          label="Delete"
                          confirmLabel="Yes, delete"
                          message="Delete permanently?"
                          onConfirm={() => void handleDeleteAccount(f)}
                          disabled={deletingId === f.id}
                          className="text-[10px] text-red-500 hover:text-red-600 transition-colors"
                        />
                      )}
                    </div>
                    </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      </div>

      {bulkError && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 px-4 py-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg shadow-sm z-20">
          {bulkError}
        </div>
      )}

      {/* Bulk action bar */}
      <BulkBar
        selected={selected}
        total={selectableFiltered.length}
        researching={researching}
        researchProgress={researchProgress}
        onSelectAll={() => setSelected(new Set(selectableFiltered.map(f => f.id)))}
        onClearAll={() => setSelected(new Set())}
        onPublish={() => void publishSelected(selected)}
        onArchive={() => void archiveSelected(selected)}
        onResearch={() => void runResearchSelected(selected)}
        onFindEmails={() => void findEmailsSelected(selected)}
        findingEmails={findingEmails}
        findEmailsProgress={findEmailsProgress}
        onWrite={() => void writeBioSelected(selected)}
        writingBio={writingBio}
        writeProgress={writeProgress}
        canDelete={canDeleteCapoData(user?.role)}
      />
      </>
      )}

      {editingFounder && (
        <FounderEditModal
          founder={editingFounder}
          onClose={() => setEditingFounder(null)}
          onChanged={refresh}
        />
      )}
    </div>
  )
}
