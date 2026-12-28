import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from 'react'
import { Link } from 'react-router-dom'
import type { Founder } from '../../types'
import type { ImportedContent, ImportedContentStatus } from '../../types/importedContent'
import { updateFounder, getFounder, deleteFounder, uniqueFounderSlug } from '../../services/founders'
import { slugify } from '../../utils/slugify'
import { getBusiness, deleteBusiness } from '../../services/businesses'
import { relationshipService } from '../../services/relationships'
import { importedContentService, buildDraftImport } from '../../services/importedContent'
import { generateTranscriptArticle, extractArticleFaqs } from '../../services/blogWriter'
import { getStory, updateStory } from '../../services/stories'
import { buildStoryFromImport, publishStoryCore, publishFounderArticles } from '../../services/publishStory'
import { normalizeBlogSpacing } from '../../utils/blogFormatting'
import { locations } from '../../data/locations'
import { industries } from '../../data/industries'
import { Tabs } from './Tabs'
import { ConfirmButton } from '../ui/ConfirmButton'
import { runFounderResearch } from '../../services/editorialResearch'
import { passesRiskGate, riskGateReasons, isThinResearch } from '../../services/editorialEngine'
import { writeProfileBio, writeSourceArticle, getEditorialItems, runAudit, writeArticlesFromLedger, type EditorialItemRow } from '../../services/editorialItems'
import { formatLocationLabel } from '../../utils/location'
import { useAuth } from '../../contexts/AuthContext'
import { canDeleteCapoData, canDeleteArticles } from '../../utils/permissions'

// Shared renderer for any Culo-written draft (bio or article) — splits on
// blank lines and gives each paragraph real spacing, rather than one
// whitespace-pre-wrap blob that runs paragraphs together with no visual
// break. Used everywhere a draft body is shown: BioDraftBlock, ArticleRow,
// DraftItemCard, and the Editorial Queue.
export function DraftBody({ body, className = 'text-xs text-[#6B7280]' }: { body?: string; className?: string }) {
  if (!body) return null
  const paragraphs = body.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  return (
    <div className="space-y-2.5">
      {paragraphs.map((p, i) => <p key={i} className={`${className} leading-relaxed`}>{p}</p>)}
    </div>
  )
}

// Culo Editorial Engine — Stage 1 (Researcher) and Stage 3 (Auditor)
// status, claims and Confirm actions. Shown both here in the Founder edit
// modal (so staff can see research running and confirm claims without
// leaving it — Edit is what triggers research, see DashboardBulkImportPage)
// and in Bulk Import's own per-row panel, next to the JSON that started the
// chain. Stage 2 (Writer) stays elsewhere: see BioDraftBlock in ProfileTab
// and the per-item block in ArticleRow, since writing a bio or an article
// belongs with the bio/article it's writing, not with this control panel.
export function EditorialResearchPanel({ founder, onSaved }: { founder: Founder; onSaved: (f: Founder) => void }) {
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<EditorialItemRow[]>([])
  const [itemsLoaded, setItemsLoaded] = useState(false)
  const [auditingId, setAuditingId] = useState<string | null>(null)
  const status = founder.researchStatus
  const ledger = founder.evidenceLedger

  if (!itemsLoaded) {
    void getEditorialItems(founder.id).then(r => { setItems(r); setItemsLoaded(true) })
  }

  async function handleAudit(item: EditorialItemRow) {
    setAuditingId(item.id); setError(null)
    const result = await runAudit(item)
    setAuditingId(null)
    if (!result.success) { setError(result.error ?? 'Audit failed.'); return }
    setItems(prev => prev.map(i => i.id === item.id ? result.item! : i))
  }

  async function handleRun() {
    setRunning(true); setError(null)
    const result = await runFounderResearch(founder.id)
    setRunning(false)
    if (!result.success) { setError(result.error ?? 'Research failed.'); return }
    // Re-read from cache — runFounderResearch already wrote status/ledger.
    onSaved({ ...founder, researchStatus: 'done', evidenceLedger: result.ledger })
  }

  async function handleClaimReview(index: number, review: 'confirmed' | 'rejected') {
    if (!ledger) return
    const claims = ledger.claims.map((c, i) => i === index ? { ...c, human_review: review } : c)
    const nextLedger = { ...ledger, claims }
    const next = { ...founder, evidenceLedger: nextLedger }
    await updateFounder(next)
    onSaved(next)
  }

  const gatePassed = ledger ? passesRiskGate(ledger) : undefined
  const gateReasons = ledger && !gatePassed ? riskGateReasons(ledger) : []

  // "I'm treating this workflow as the sources being accurate and
  // trustworthy based on research and audit" — a founder's own stated
  // working assumption. Confirming every still-blocking claim in one
  // click, rather than one at a time, matches that: the research and
  // audit stages are already doing the checking, so a single sign-off
  // over the batch is the right amount of friction, not a click per claim.
  async function handleConfirmAllBlocking() {
    if (!ledger) return
    const claims = ledger.claims.map(c => {
      const blocking = gateReasons.some(r => r.includes(`"${c.claim}"`))
      return blocking && !c.human_review ? { ...c, human_review: 'confirmed' as const } : c
    })
    const nextLedger = { ...ledger, claims }
    const next = { ...founder, evidenceLedger: nextLedger }
    await updateFounder(next)
    onSaved(next)
  }
  const unreviewedBlockingCount = ledger
    ? ledger.claims.filter(c => !c.human_review && gateReasons.some(r => r.includes(`"${c.claim}"`))).length
    : 0

  // Not a step staff need to act on before publishing — the real
  // confirmation is staff reading the finished bio/article boxes and
  // choosing to publish. This is reference notes: proof the research and
  // audit ran, and what they found, there to check back on if something
  // ever looks off, not a gate in front of the actual work. Collapsed by
  // default so it doesn't compete with the writing itself for attention.
  const summaryText = !ledger
    ? (status === 'researching' ? 'Researching…' : 'Not yet researched')
    : gatePassed ? 'Researched · nothing flagged' : `Researched · ${unreviewedBlockingCount > 0 ? `${unreviewedBlockingCount} item${unreviewedBlockingCount === 1 ? '' : 's'} flagged` : 'reviewed'}`

  // Before any research exists, this is the actual first thing staff
  // should do with this founder — not a collapsed footnote under Name/Bio.
  // A big, obvious call-to-action instead of the small button tucked
  // inside a closed <details>, which was easy to miss entirely.
  if (!ledger) {
    return (
      <div className="bg-[#FBF1EB] border-2 border-[#B5552E]/30 rounded-xl px-5 py-6 text-center">
        <p className="text-sm font-bold text-[#2D2A26] mb-1">
          {status === 'researching' || running ? 'Researching…' : 'Not yet researched'}
        </p>
        <p className="text-xs text-[#6B7280] mb-4 max-w-sm mx-auto">
          Searches the web to verify this founder's real sources and build a structured evidence ledger.
          Produces no article or bio yet — that's Stage 2, not built.
        </p>
        <button
          onClick={() => void handleRun()}
          disabled={running || status === 'researching'}
          className="px-6 py-3 rounded-xl bg-[#B5552E] text-white text-base font-bold hover:bg-[#9C4624] disabled:opacity-50 transition-colors"
        >
          {running || status === 'researching' ? 'Researching…' : '🔍 Research this founder'}
        </button>
        {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
      </div>
    )
  }

  return (
    <details className="bg-white border border-[#E8E4DD] rounded-lg px-3 py-3">
      <summary className="cursor-pointer flex items-center justify-between gap-2 list-none">
        <span className={LABEL_CLS}>Editorial research &amp; audit notes — {summaryText}</span>
        <span className="text-[10px] text-[#9CA3AF] shrink-0">▾</span>
      </summary>
      <div className="flex items-center justify-end mt-2 mb-2">
        <button
          onClick={() => void handleRun()}
          disabled={running || status === 'researching'}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#2D2A26] text-white hover:bg-[#1a1815] disabled:opacity-50 transition-colors shrink-0"
        >
          {running || status === 'researching' ? 'Researching…' : 'Re-run research'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
      {ledger && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-semibold ${gatePassed ? 'text-[#5E6B4A]' : 'text-red-600'}`}>
              Risk Gate: {gatePassed ? 'Passed — no blocking issues found' : 'Needs human review before anything is written'}
            </p>
            {unreviewedBlockingCount > 0 && (
              <button
                onClick={() => void handleConfirmAllBlocking()}
                className="text-[11px] font-semibold text-[#5E6B4A] hover:underline shrink-0"
              >
                Confirm all ({unreviewedBlockingCount}) ✓
              </button>
            )}
          </div>
          {gateReasons.length > 0 && (
            <ul className="text-xs text-red-600 list-disc pl-4 space-y-0.5">
              {gateReasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          )}
          {/* A real public contact email the Researcher found (business
              site, verified bio) — never auto-filled into the Email field
              below on its own; staff reviews it here and copies it in
              deliberately, same human-in-the-loop as every other claim. */}
          {ledger.verified_profiles?.email && (
            <p className="text-xs text-[#2D2A26] bg-[#FBF1EB] rounded-lg px-3 py-2">
              Found a contact email: <span className="font-semibold">{ledger.verified_profiles.email}</span> — add it to the Email field below if it checks out.
            </p>
          )}
          <details className="text-xs text-[#6B7280]">
            <summary className="cursor-pointer font-semibold text-[#2D2A26]">
              {ledger.claims.length} claim{ledger.claims.length === 1 ? '' : 's'} found · {ledger.source_assessments.length} source{ledger.source_assessments.length === 1 ? '' : 's'} assessed
            </summary>
            <div className="mt-2 space-y-1.5">
              {ledger.claims.map((c, i) => {
                const blocking = !gatePassed && gateReasons.some(r => r.includes(`"${c.claim}"`))
                return (
                  <div key={i} className={`border-l-2 pl-2 ${c.human_review === 'rejected' ? 'border-red-200 opacity-50' : blocking ? 'border-red-400' : 'border-[#E8E4DD]'}`}>
                    <p>
                      <span className="font-semibold uppercase text-[10px] text-[#9CA3AF]">{c.claim_type}</span>{' '}
                      {c.claim}
                    </p>
                    {c.human_review === 'confirmed' && <p className="text-[10px] text-[#5E6B4A] font-semibold mt-0.5">Confirmed by review — no longer blocking</p>}
                    {c.human_review === 'rejected' && <p className="text-[10px] text-red-600 font-semibold mt-0.5">Rejected — excluded from writing</p>}
                    {blocking && !c.human_review && (
                      <div className="flex gap-3 mt-1">
                        <button onClick={() => void handleClaimReview(i, 'confirmed')} className="text-[10px] font-semibold text-[#5E6B4A] hover:underline">
                          Confirm, clear this
                        </button>
                        <button onClick={() => void handleClaimReview(i, 'rejected')} className="text-[10px] font-semibold text-red-600 hover:underline">
                          Reject, exclude
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </details>
        </div>
      )}

      {itemsLoaded && items.length > 0 && (() => {
        // A clean audit already auto-approves (see runAudit) — showing an
        // approved item's full text here again is exactly the "overload of
        // writing on the popup" this collapses. Only what still needs a
        // human look gets shown, and even that stays behind a closed
        // dropdown by default rather than always fully expanded.
        const needsAttention = items.filter(i => i.editorial_status !== 'approved')
        const approvedCount = items.length - needsAttention.length
        return (
          <details className="mt-3 pt-3 border-t border-[#E8E4DD]">
            <summary className="cursor-pointer text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">
              Stage 3 — Auditor: {approvedCount} approved{needsAttention.length > 0 ? `, ${needsAttention.length} need${needsAttention.length === 1 ? 's' : ''} review` : ''}
            </summary>
            {needsAttention.length === 0 ? (
              <p className="text-xs text-[#9CA3AF] mt-2">Everything here passed clean and is already approved.</p>
            ) : (
              <div className="space-y-2 mt-2">
                {needsAttention.map(item => (
                  <div key={item.id} className="bg-[#F8F5F0] rounded-lg px-3 py-2">
                    <p className="text-xs font-semibold text-[#2D2A26] mb-1">
                      {item.type === 'profile_bio' ? 'Profile bio' : item.draft_content?.title ?? 'Article'}
                    </p>
                    <DraftItemCard item={item} auditing={auditingId === item.id} onAudit={() => void handleAudit(item)} />
                  </div>
                ))}
              </div>
            )}
          </details>
        )
      })()}
    </details>
  )
}

const AUDIT_STATUS_COLORS: Record<EditorialItemRow['editorial_status'], string> = {
  pending: 'text-[#9CA3AF]',
  pass: 'text-[#5E6B4A]',
  review: 'text-amber-600',
  reject: 'text-red-600',
  approved: 'text-[#3E6E92]',
}

// Shared display for one Writer draft — bio or article. Shows the draft
// itself, its fixed Culo byline, an "Audit this draft" trigger (Stage 3),
// and any issues the Auditor found, each tied to the specific sentence it
// flagged so a reviewer doesn't have to re-read the whole piece to find it.
function DraftItemCard({ item, auditing, onAudit }: { item: EditorialItemRow; auditing: boolean; onAudit: () => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <p className={`text-[10px] font-semibold uppercase ${AUDIT_STATUS_COLORS[item.editorial_status]}`}>
          {item.editorial_status === 'pending' ? 'Not yet audited' : `Audit: ${item.editorial_status}`}
        </p>
        <button
          onClick={onAudit}
          disabled={auditing}
          className="text-[10px] font-semibold text-[#3E6E92] hover:underline disabled:opacity-50 shrink-0"
        >
          {auditing ? 'Auditing…' : item.editorial_status === 'pending' ? 'Audit this draft' : 'Re-audit'}
        </button>
      </div>
      <DraftBody body={item.draft_content?.body} />
      <p className="text-[10px] text-[#9CA3AF] italic mt-2">{item.draft_content?.byline}</p>
      {item.auditor_notes && item.auditor_notes.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {item.auditor_notes.map((issue, i) => (
            <li key={i} className="border-l-2 border-red-300 pl-2">
              <p className="text-[10px] font-semibold uppercase text-red-600">{issue.issue_type}</p>
              <p className="text-xs text-[#2D2A26] italic">"{issue.sentence}"</p>
              <p className="text-[10px] text-[#6B7280]">{issue.explanation}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function isReadyToPublish(item: ImportedContent): boolean {
  return item.title.trim().length > 0
}

const INPUT_CLS = 'w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white'
const LABEL_CLS = 'block text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide mb-1'

const STATUS_COLORS: Record<ImportedContentStatus, string> = {
  draft:     'bg-[#F3EDE6] text-[#9CA3AF]',
  published: 'bg-[#5E6B4A]/10 text-[#5E6B4A]',
  featured:  'bg-[#3E6E92]/15 text-[#3E6E92]',
  archived:  'bg-[#F3EDE6] text-[#6B7280]',
}

// ─── Articles tab ───────────────────────────────────────────────────────────
// Same list shape as a founder's own Content tab (thumbnail, title, snippet,
// status control, view/delete) — CAPO staff reviewing an imported founder's
// batch see the exact same picture the founder themselves would.

function ArticleRow({ item, founder, onChanged, editorialItem, onEditorialChanged }: {
  item: ImportedContent
  founder: Founder
  onChanged: () => void
  editorialItem?: EditorialItemRow
  onEditorialChanged: (item: EditorialItemRow) => void
}) {
  const [writingArticle, setWritingArticle] = useState(false)
  const [articleError, setArticleError] = useState<string | null>(null)
  const { user: currentUser } = useAuth()
  // Deliberately narrower than canDeleteCapoData (used everywhere else in
  // this file, e.g. deleting a founder's whole curated profile below) —
  // Capo staff can delete a research/source article row here (the
  // couldn't-verify-identity junk-cleanup case), but still can't delete a
  // founder, a business, or anything canDeleteCapoData still gates.
  const canDelete = canDeleteArticles(currentUser?.role)

  // Stage 2 (Writer) for this specific article — matched to the founder's
  // evidence ledger by imported_content_id first (set when Stage 1 was
  // given this exact item), falling back to a URL match for older ledgers
  // researched before that field was threaded through. Also syncs the
  // written draft straight into this item's real title/description — the
  // same fields the existing Publish control (setStatus below) already
  // reads via buildStoryFromImport — so publishing actually uses what
  // Culo wrote instead of needing a separate manual copy-paste step.
  async function handleWriteArticle() {
    const ledger = founder.evidenceLedger
    const source = ledger?.source_assessments.find(s => s.imported_content_id === item.id)
      ?? ledger?.source_assessments.find(s => s.url === item.originalUrl)
    if (!source) { setArticleError('No matching research source found — run Stage 1 research on this founder in Bulk Import first.'); return }
    setWritingArticle(true); setArticleError(null)
    const result = await writeSourceArticle(founder.id, item.id, source)
    setWritingArticle(false)
    if (!result.success) { setArticleError(result.error ?? 'Failed to write article.'); return }
    onEditorialChanged(result.item!)
    const draft = result.item!.draft_content
    if (draft?.body) {
      const nextTitle = draft.title || item.title
      const nextDescription = normalizeBlogSpacing(draft.body)
      // Confirmed real: unchecked before — a failed save left the UI
      // showing the newly-written text while the real record still had
      // the old one, reverting the moment anything re-reads it (same
      // "looks saved, isn't" shape as the sibling bug already fixed on
      // handleSaveEdit/handleDelete in this same file).
      const upsertResult = await importedContentService.upsert({ ...item, title: nextTitle, description: nextDescription })
      if (!upsertResult.success) {
        setArticleError(upsertResult.error ?? 'Article written, but could not be saved. Please try again.')
        return
      }
      setTitle(nextTitle)
      setDescription(nextDescription)
      onChanged()
    }
  }

  // "Reanalyse Q&A" — extracts real, grounded FAQ pairs from this article's
  // current text (works for pieces that predate this feature, or whose
  // original transcript was never saved) and drops them straight into the
  // edit panel below as an editable list, same pattern as Title/Blog body —
  // reviewed and adjusted before Save actually persists anything, never
  // auto-saved on analyse.
  const [faqs, setFaqs] = useState(item.faqs ?? [])
  const [faqBusy, setFaqBusy] = useState(false)
  const [faqError, setFaqError] = useState<string | null>(null)
  async function handleReanalyseFaqs() {
    const sourceText = editing ? description : (item.description ?? '')
    if (!sourceText.trim()) { setFaqError('No article text to analyse yet.'); return }
    setFaqBusy(true); setFaqError(null)
    const { result, error: faqErr } = await extractArticleFaqs({ founderName: founder.name, articleText: sourceText })
    setFaqBusy(false)
    if (faqErr) { setFaqError(faqErr); return }
    if (result?.status !== 'ready' || !result.faqs?.length) {
      setFaqError(result?.note || 'Could not find genuine Q&A in this article.')
      return
    }
    setFaqs(result.faqs)
  }

  // Deliberately no auto-trigger here — same lesson as BioDraftBlock above:
  // opening this row/modal must never write into the real title/description
  // on its own. "Write Culo article from research" below is the only way
  // in.
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(item.title)
  const [description, setDescription] = useState(item.description ?? '')
  const [saved, setSaved] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)

  // Keeps this row's editable text in sync with the real record whenever it
  // changes from outside this component (the auto-write above, or a bulk
  // pipeline run elsewhere) — useState's initial value only applies on the
  // very first render, so without this, a write that lands in the
  // background after mount never reaches the open Edit panel's textarea,
  // and a Save pressed from that stale panel would silently overwrite the
  // just-written Culo content with the old text still sitting in the form.
  // Skipped while actively editing so it never clobbers someone's own
  // in-progress typing.
  useEffect(() => {
    if (editing) return
    setTitle(item.title)
    setDescription(item.description ?? '')
    setFaqs(item.faqs ?? [])
  }, [item.title, item.description, item.faqs, editing])
  // A piece that's already been turned into a real Story links to its own
  // permanent page; otherwise the only place to see it is where it came
  // from.
  const publishedStory = item.relatedStoryId ? getStory(item.relatedStoryId) : undefined

  // The founder's own dashboard (DashboardProfilePage's handleRowStatusChange)
  // already does this — build a real Story the first time a piece goes
  // live, then just flip status on it after — but that path only ever ran
  // for a founder's own logged-in session. CAPO staff picking "Published"
  // here for a curated founder was only ever flipping ImportedContent's own
  // status field, never actually creating anything a visitor could see —
  // the "Publish" control existed with nothing behind it.
  async function setStatus(status: ImportedContentStatus) {
    setBusy(true)
    setPublishError(null)
    // Confirmed real: every updateStatus()/updateStory() call below used
    // to go unchecked, with onChanged() firing regardless — a failed
    // status change looked like it worked until the real record was
    // re-read and the badge reverted, with nothing ever telling staff why.
    if (item.relatedStoryId) {
      const existing = getStory(item.relatedStoryId)
      if (existing) {
        const storyResult = await updateStory({ ...existing, status })
        if (!storyResult.success) {
          setBusy(false)
          setPublishError(storyResult.error ?? 'Could not update the published Story. Please try again.')
          return
        }
      }
      const statusResult = await importedContentService.updateStatus(item.id, status)
      if (!statusResult.success) {
        setBusy(false)
        setPublishError(statusResult.error ?? 'Could not save the new status. Please try again.')
        return
      }
    } else if (status === 'published' || status === 'featured') {
      // Used to fall through to the bare updateStatus below when
      // isReadyToPublish was false (no title yet) — that flipped the badge
      // to "Published" with no Story ever built and no error shown,
      // identical to the bug already fixed on the founder-side dropdowns.
      if (isReadyToPublish(item)) {
        const story = buildStoryFromImport(item, founder)
        story.status = status
        const result = await publishStoryCore(story)
        if (!result.success) {
          setPublishError(result.error ?? 'Could not publish. Please try again.')
        } else {
          const statusResult = await importedContentService.updateStatus(item.id, status)
          if (!statusResult.success) {
            setBusy(false)
            setPublishError(statusResult.error ?? 'Published, but the item\'s own status failed to update — it may still show as pending.')
            return
          }
        }
      } else {
        setPublishError('Give this a real title before publishing it.')
      }
    } else {
      const statusResult = await importedContentService.updateStatus(item.id, status)
      if (!statusResult.success) {
        setBusy(false)
        setPublishError(statusResult.error ?? 'Could not save the new status. Please try again.')
        return
      }
    }
    setBusy(false)
    onChanged()
  }

  async function handleDelete() {
    setBusy(true)
    setArticleError(null)
    // Same bug as handleSaveEdit above, same fix: never checked whether
    // the delete actually succeeded — the row vanished from this list
    // either way, since the underlying service also didn't catch a
    // silently-denied RLS delete (zero rows affected, not an error; see
    // entityStore.ts's deleteEntity). Confirmed real: deleting a source
    // article here looked like it worked, then the row quietly came back
    // on the next reload.
    const result = await importedContentService.delete(item.id)
    setBusy(false)
    if (!result.success) {
      setArticleError(result.error ?? 'Could not delete this. Please try again.')
      return
    }
    onChanged()
  }

  // Editing this only changes the imported record by itself — if this piece
  // already became a real Story (auto-published on import), that Story's
  // own title/blog were built from the old values at that moment and never
  // update again on their own. Keeping both in sync here means what staff
  // see and edit in this popup is actually what's on the page.
  async function handleSaveEdit() {
    setBusy(true)
    setArticleError(null)
    const nextDescription = normalizeBlogSpacing(description.trim())
    // Confirmed real bug: this never checked whether the write actually
    // succeeded — "Saved ✓" showed unconditionally, so a save that failed
    // silently (an expired session, an RLS rejection, any other write
    // error) looked exactly like a successful one. The edit was then lost
    // the moment anything re-read from the real record (a reload, a
    // background sync), reading as "I saved it and it reverted back."
    const cleanFaqs = faqs.filter(f => f.question.trim() && f.answer.trim())
    const result = await importedContentService.upsert({
      ...item,
      title: title.trim() || item.title,
      description: nextDescription,
      faqs: cleanFaqs.length ? cleanFaqs : undefined,
    })
    if (!result.success) {
      setBusy(false)
      setArticleError(result.error ?? 'Could not save. Please try again.')
      return
    }
    if (publishedStory) {
      await updateStory({
        ...publishedStory,
        title: title.trim() || publishedStory.title,
        blog: nextDescription,
        faqs: cleanFaqs.length ? cleanFaqs : undefined,
      })
    }
    setBusy(false)
    setSaved(true)
    setEditing(false)
    onChanged()
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="border-b border-[#F3EDE6] last:border-b-0">
      <div className="flex items-center gap-4 px-4 py-3.5">
        <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#F3EDE6] flex-shrink-0">
          {item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">{item.sourcePlatform}</p>
          <p className="text-sm font-semibold text-[#2D2A26] truncate">{item.title}</p>
          {/* Every item's real substance shares the same opening lede
              sentence ("X is [role], based in [location]") by design — a
              single-line truncated preview showed nothing past that shared
              part, so every item in this list looked identical at a glance
              even when their actual bodies genuinely differ further in.
              Multi-line so the distinguishing part is actually visible. */}
          {item.description && <p className="text-xs text-[#6B7280] line-clamp-2">{item.description}</p>}
        </div>
        <select
          value={item.status}
          disabled={busy}
          onChange={e => void setStatus(e.target.value as ImportedContentStatus)}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg border-0 focus:outline-none cursor-pointer shrink-0 ${STATUS_COLORS[item.status]}`}
        >
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="featured">Featured</option>
          <option value="archived">Archived</option>
        </select>
        <button
          onClick={() => setEditing(o => !o)}
          className="text-xs font-semibold text-[#9CA3AF] hover:text-[#B5552E] transition-colors shrink-0"
        >
          {editing ? 'Close' : 'Edit'}
        </button>
        {publishedStory ? (
          <Link
            to={`/stories/${publishedStory.slug}`}
            target="_blank"
            className="text-xs font-semibold text-[#B5552E] hover:underline shrink-0"
          >
            View article ↗
          </Link>
        ) : (
          <a
            href={item.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-[#9CA3AF] hover:text-[#B5552E] transition-colors shrink-0"
          >
            Source ↗
          </a>
        )}
        {/* Admin/owner only, per direct product decision. */}
        {canDelete && (
          <ConfirmButton
            label="Delete"
            confirmLabel="Yes"
            message="Delete this piece of content?"
            onConfirm={() => void handleDelete()}
            disabled={busy}
            className="text-xs font-semibold text-red-500 hover:text-red-600 transition-colors shrink-0"
          />
        )}
      </div>

      {publishError && <p className="px-4 pb-2 text-xs text-red-600">{publishError}</p>}

      {/* What's actually on the page — the exact title and blog body this
          piece publishes with (or already did, if it's live), editable
          right here instead of only being visible after publishing. */}
      {editing && (
        <div className="px-4 pb-4 flex flex-col gap-3 bg-[#FAF8F5]">
          <div>
            <label className={LABEL_CLS}>Title</label>
            <input className={INPUT_CLS} value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLS}>Blog body</label>
            <textarea
              className={`${INPUT_CLS} resize-y leading-relaxed`}
              rows={8}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          {/* Real, transcript/article-grounded Q&A — reads from whatever's
              currently in Blog body above, not the original transcript,
              so it works on articles written before this feature existed
              too. Shown and editable right here, same as Title/Blog body,
              so staff see exactly what it found before Save persists it. */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className={LABEL_CLS}>Frequently asked (Q&A)</label>
              <button
                onClick={() => void handleReanalyseFaqs()}
                disabled={faqBusy}
                className="text-xs font-semibold text-white bg-[#5E6B4A] hover:bg-[#4c5a3a] disabled:opacity-60 px-3 py-1.5 rounded-lg transition-colors"
              >
                {faqBusy ? 'Analysing…' : 'Reanalyse Q&A'}
              </button>
            </div>
            {faqError && <p className="text-xs text-red-600 mb-2">{faqError}</p>}
            {faqs.length > 0 ? (
              <div className="flex flex-col gap-3">
                {faqs.map((f, i) => (
                  <div key={i} className="border border-[#E8E4DD] rounded-lg p-3 bg-white flex flex-col gap-2">
                    <div className="flex items-start gap-2">
                      <input
                        className={`${INPUT_CLS} flex-1`}
                        value={f.question}
                        onChange={e => setFaqs(prev => prev.map((p, pi) => pi === i ? { ...p, question: e.target.value } : p))}
                        placeholder="Question"
                      />
                      <button
                        onClick={() => setFaqs(prev => prev.filter((_, pi) => pi !== i))}
                        className="text-xs font-semibold text-[#9CA3AF] hover:text-red-600 transition-colors px-1 shrink-0"
                        aria-label="Remove this Q&A pair"
                      >
                        ✕
                      </button>
                    </div>
                    <textarea
                      className={`${INPUT_CLS} resize-y leading-relaxed`}
                      rows={2}
                      value={f.answer}
                      onChange={e => setFaqs(prev => prev.map((p, pi) => pi === i ? { ...p, answer: e.target.value } : p))}
                      placeholder="Answer"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#9CA3AF]">No Q&A yet — click Reanalyse Q&A to extract real pairs from the article above.</p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => void handleSaveEdit()}
              disabled={busy}
              className="px-4 py-2 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            {saved && <span className="text-xs font-semibold text-[#5E6B4A]">Saved ✓</span>}
            {articleError && <span className="text-xs font-semibold text-red-600">{articleError}</span>}
          </div>
        </div>
      )}

      {/* No separate draft preview here — a written article is synced
          straight into title/description above (see handleWriteArticle),
          so the row's own preview and the Edit panel already show it.
          This is just the status line + manual retry trigger. */}
      {founder.evidenceLedger && (
        <div className="px-4 pb-3">
          {articleError && <p className="text-xs text-red-600 mb-1">{articleError}</p>}
          {writingArticle && !editorialItem && <p className="text-xs text-[#9CA3AF]">Writing from research…</p>}
          {editorialItem ? (
            <p className="text-[10px] text-[#9CA3AF]">
              {editorialItem.draft_content?.byline} · audit: {editorialItem.editorial_status} — written into Title/Blog body above
            </p>
          ) : !writingArticle && (
            <button
              onClick={() => void handleWriteArticle()}
              className="text-sm font-semibold text-white bg-[#3E6E92] hover:bg-[#335a78] px-4 py-2 rounded-lg transition-colors"
            >
              Rewrite this article
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// Paste-a-transcript box — the fast path for a curated founder who has no
// web presence to research (e.g. a guest/host only ever appearing inside
// someone else's episode): staff paste the episode URL + its transcript
// straight from the source instead of waiting on Stage 1 research to find
// something to work from. Builds one real ImportedContent item so it shows
// up in every place that already reads transcriptText (e.g. publishStory.ts)
// and in this same Articles tab's row list, ready for an editor to turn into
// a draft.
//
// Writes a real third-person article directly from the pasted transcript
// via generate-transcript-article — the dedicated writer, separate from
// generateSearchAnswerArticle (Shakas/CAPO-only, hardcoded Culo Village
// marketing topic bank) and generateBlogFromVoiceBrief (requires a personal
// voiceBrief, strictly first person). Neither fits a curated, often-
// unclaimed founder whose only real source material is this transcript.
function TranscriptImportBox({ founder, onImported }: { founder: Founder; onImported: () => void }) {
  const [url, setUrl] = useState('')
  const [transcript, setTranscript] = useState('')
  // Confirmed real bug: this used to always send founder.name as the
  // article's subject — the profile this box happens to be pasted under.
  // That's only correct when the founder IS the person speaking. For
  // interview-show content (e.g. School of Hard Knocks, where James/Jack/
  // Josh are the HOSTS, not the guest), it silently told the writer the
  // host was the subject, producing an article that attributed the guest's
  // own facts and story to the host instead (confirmed real: a veteran-fund
  // founder's whole story got attributed to James Dumoulin). Defaults to
  // "not this founder's own interview" — staff must say explicitly, and an
  // unnamed guest stays unnamed (passed as undefined, not silently swapped
  // for the host) rather than defaulting to someone it demonstrably isn't.
  const [isOwnInterview, setIsOwnInterview] = useState(false)
  const [subjectName, setSubjectName] = useState('')
  const [subjectBusiness, setSubjectBusiness] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  async function handleSubmit() {
    const sourceText = transcript.trim()
    if (!sourceText) { setError('Paste the transcript text first.'); return }
    if (!url.trim()) { setError('Add the episode URL first.'); return }
    setBusy(true)
    setError(null)
    try {
      const item: ImportedContent = {
        ...buildDraftImport(founder.id, url.trim()),
        transcriptText: sourceText,
        transcriptSource: 'manual',
        transcriptStatus: 'manual',
        staffCreated: true,
        // Activates the existing Business link/card on ArticlePage, and the
        // "More from this business" co-founder list added alongside this box —
        // both already read item.businessId, not founder.businessId. Kept as
        // founder.businessId regardless of who the article's subject is —
        // this still lives on the host/profile's own page either way.
        businessId: founder.businessId,
      }
      const { result, error: genError } = await generateTranscriptArticle({
        founderName: isOwnInterview ? founder.name : subjectName.trim(),
        transcriptText: sourceText,
        sourceUrl: url.trim(),
        platform: item.sourcePlatform,
        businessName: isOwnInterview ? founder.selfStatedBusinessName : (subjectBusiness.trim() || undefined),
      })
      if (genError) {
        await importedContentService.upsert(item)
        setError(`Imported, but the article couldn't be written: ${genError}`)
        onImported()
        return
      }
      if (result?.status === 'ready' && result.article) {
        await importedContentService.upsert({
          ...item,
          title: result.headline || item.title,
          subtitle: result.subtitle,
          description: result.article,
          descriptionRewrittenAt: new Date().toISOString(),
          topics: [result.primaryTopic, ...(result.secondaryTopics ?? [])].filter((t): t is string => !!t),
          faqs: result.faqs?.length ? result.faqs : undefined,
        })
      } else {
        await importedContentService.upsert(item)
        setError(`Imported, but there wasn't enough here yet to write from — ${result?.note ?? 'try a longer transcript.'}`)
        onImported()
        return
      }
      setUrl('')
      setTranscript('')
      setIsOwnInterview(false)
      setSubjectName('')
      setSubjectBusiness('')
      setOpen(false)
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed unexpectedly — please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full px-4 py-2 rounded-lg border border-dashed border-[#E8E4DD] text-xs font-semibold text-[#6B7280] hover:border-[#B5552E] hover:text-[#B5552E] transition-colors"
      >
        + Paste a transcript
      </button>
    )
  }

  return (
    <div className="p-3 rounded-xl border border-[#E8E4DD] bg-white space-y-2">
      <input
        type="text"
        value={url}
        onChange={e => setUrl(e.target.value)}
        placeholder="Episode URL (YouTube, podcast, etc.)"
        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white"
      />
      <textarea
        value={transcript}
        onChange={e => setTranscript(e.target.value)}
        placeholder="Paste the full transcript here…"
        rows={4}
        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white resize-y"
      />
      <label className="flex items-center gap-2 text-xs text-[#6B7280] select-none">
        <input
          type="checkbox"
          checked={isOwnInterview}
          onChange={e => setIsOwnInterview(e.target.checked)}
        />
        This transcript is {founder.name}'s own interview/story (not {founder.name} hosting someone else)
      </label>
      {!isOwnInterview && (
        <>
          <input
            type="text"
            value={subjectName}
            onChange={e => setSubjectName(e.target.value)}
            placeholder="Who is this article about? (leave blank if not named in the transcript)"
            className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white"
          />
          <input
            type="text"
            value={subjectBusiness}
            onChange={e => setSubjectBusiness(e.target.value)}
            placeholder="Their business/company, if named in the transcript (optional)"
            className="w-full px-3 py-2 rounded-lg border border-[#E8E4DD] text-sm text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white"
          />
        </>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          onClick={() => void handleSubmit()}
          disabled={busy}
          className="px-4 py-2 bg-[#B5552E] text-white text-xs font-semibold rounded-lg hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
        >
          {busy ? 'Writing…' : 'Write article from transcript'}
        </button>
        <button
          onClick={() => { setOpen(false); setError(null) }}
          disabled={busy}
          className="px-4 py-2 text-xs font-semibold text-[#9CA3AF] hover:text-[#6B7280] transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

// Surfaces the public feed middleware.ts serves at /founders/:slug/rss.xml
// (see that file) so staff can grab it straight from the Articles tab
// instead of having to know the URL pattern — e.g. to paste into a LinkedIn
// post or hand to a founder who wants to share their own feed.
function RssFeedLink({ founder }: { founder: Founder }) {
  const [copied, setCopied] = useState(false)
  const feedUrl = `https://www.culovillage.com/founders/${founder.slug}/rss.xml`

  async function handleCopy() {
    await navigator.clipboard.writeText(feedUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="flex items-center gap-2 bg-white rounded-xl border border-[#E8E4DD] px-4 py-2.5">
      <span className="text-xs font-semibold text-[#9CA3AF] shrink-0">RSS feed</span>
      <input
        readOnly
        value={feedUrl}
        onFocus={e => e.target.select()}
        className="flex-1 min-w-0 text-xs text-[#6B7280] bg-transparent focus:outline-none"
      />
      <button
        onClick={() => void handleCopy()}
        className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E8E4DD] text-[#B5552E] hover:border-[#B5552E]/50 transition-colors"
      >
        {copied ? 'Copied ✓' : 'Copy'}
      </button>
    </div>
  )
}

function ArticlesTab({ founder, tick, bump }: { founder: Founder; tick: number; bump: () => void }) {
  void tick
  const items = importedContentService.getAll({ founderId: founder.id })
  const [editorialItems, setEditorialItems] = useState<EditorialItemRow[]>([])
  const [editorialLoaded, setEditorialLoaded] = useState(false)
  const [writingArticles, setWritingArticles] = useState(false)
  if (!editorialLoaded) {
    void getEditorialItems(founder.id).then(r => { setEditorialItems(r); setEditorialLoaded(true) })
  }

  // Research (Stage 1) and the bio half of Stage 2 both have their own
  // explicit buttons elsewhere in this modal — but nothing in here ever
  // called writeArticlesFromLedger, the actual article half of Stage 2.
  // Confirmed real, live: a founder researched and written through this
  // modal's own buttons could have several valid, high-confidence sources
  // sitting in their evidence ledger and zero articles to show for it —
  // the only place that ever wrote them was the separate bulk/curated-
  // founder-builder pipeline. This is that same step, explicit here too.
  const ledger = founder.evidenceLedger
  const validSourceUrls = (ledger?.source_assessments ?? []).filter(s => s.source_valid).map(s => s.url)
  const writtenUrls = new Set(items.map(i => i.originalUrl))
  const hasUnwrittenValidSources = validSourceUrls.some(url => !writtenUrls.has(url))

  async function handleWriteArticles() {
    if (!ledger) return
    setWritingArticles(true)
    await writeArticlesFromLedger(founder.id, ledger)
    setWritingArticles(false)
    bump()
  }

  const writeButton = ledger && hasUnwrittenValidSources && (
    <button
      onClick={() => void handleWriteArticles()}
      disabled={writingArticles}
      className="px-6 py-3 rounded-xl bg-[#3E6E92] text-white text-sm font-bold hover:bg-[#335c7a] disabled:opacity-50 transition-colors"
    >
      {writingArticles ? 'Writing…' : items.length === 0 ? '✍️ Write articles from research' : '✍️ Write more articles from research'}
    </button>
  )

  if (items.length === 0) {
    return (
      <div className="px-4 py-10 text-center space-y-4">
        <div>
          <p className="text-sm font-semibold text-[#2D2A26] mb-1">No articles yet</p>
          <p className="text-xs text-[#9CA3AF] mb-4">Nothing has been imported for {founder.name} yet.</p>
          {writeButton}
        </div>
        <div className="text-left space-y-3">
          <RssFeedLink founder={founder} />
          <TranscriptImportBox founder={founder} onImported={bump} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <RssFeedLink founder={founder} />
      {writeButton && <div className="w-full [&>button]:w-full">{writeButton}</div>}
      <TranscriptImportBox founder={founder} onImported={bump} />
      <div className="bg-white rounded-xl border border-[#E8E4DD] overflow-hidden max-h-[50vh] overflow-y-auto">
        {items.map(item => (
          <ArticleRow
            key={item.id}
            item={item}
            founder={founder}
            onChanged={bump}
            editorialItem={editorialItems.find(e => e.type === 'source_article' && e.imported_content_id === item.id)}
            onEditorialChanged={ei => setEditorialItems(prev => [...prev.filter(x => x.id !== ei.id), ei])}
          />
        ))}
      </div>
    </div>
  )
}

// ─── Profile tab ────────────────────────────────────────────────────────────

// Stage 2 (Writer) for the bio specifically — lives with the Bio field it
// writes into, not with the research/audit control panel in Bulk Import.
// Needs a completed evidence ledger to run (Stage 1, run from Bulk Import).
// Deliberately does NOT auto-write or auto-persist anything just from the
// modal being opened (see git history for two rounds of that — both wrote
// into the real bio field with zero clicks, the second time overwriting a
// founder's own just-pasted bio the moment Edit was reopened on them).
// Opening Edit must only ever show what's already there; writing from
// research is exclusively the explicit button below.
// Staff's own exact wording for this — sent as-is, not reworded or
// personalised, since a generic "Hey!" reads as real outreach, not a
// template. Lives here, next to the one place staff actually discover a
// thin result, so it's one click to copy instead of hunting it down or
// retyping it from memory each time.
const THIN_RESEARCH_OUTREACH_MESSAGE = `Hey!

You recently commented for us to publish about you in the culo village! thanks for that! our research came back very thin

the culo village helps founders republish the content they have already posted and turns them into individual web articles so that if your audience is looking for you with ai, you can show up!

feel free to join, culo will run research and help you with how to start publishing free for 10 articles, feel free to reach out if you get stuck!!

www.culovillage.com/join`

function BioDraftBlock({ founder, onUseBio, onSaved, onDeleted, items, itemsLoaded, onItemsChanged }: {
  founder: Founder
  onUseBio: (body: string) => void
  onSaved: (f: Founder) => void
  onDeleted: () => void
  items: EditorialItemRow[]
  itemsLoaded: boolean
  onItemsChanged: (items: EditorialItemRow[]) => void
}) {
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { user } = useAuth()
  const canDelete = canDeleteCapoData(user?.role)

  async function handleCopyOutreach() {
    await navigator.clipboard.writeText(THIN_RESEARCH_OUTREACH_MESSAGE)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function handleDeleteThin() {
    setDeleting(true)
    const result = await deleteFounder(founder.id)
    setDeleting(false)
    if (result.success) onDeleted()
    else setError(result.error ?? 'Could not delete. Try again.')
  }

  if (!itemsLoaded) return null

  const ledger = founder.evidenceLedger
  const bioItem = items.find(i => i.type === 'profile_bio')

  // Writes straight into the real founder record, not just this open
  // modal's Bio textarea — only ever called from the explicit button
  // below, never automatically. Founders/staff can still hand-edit the
  // Bio field afterwards as normal, and that edit is now safe: nothing
  // here will silently overwrite it again.
  async function persistBio(body: string) {
    onUseBio(body)
    const next = { ...founder, bio: body }
    await updateFounder(next)
    onSaved(next)
  }

  async function handleWrite() {
    setWriting(true); setError(null)
    const result = await writeProfileBio(founder.id)
    setWriting(false)
    if (!result.success) { setError(result.error ?? 'Failed to write bio.'); return }
    onItemsChanged([...items.filter(i => i.type !== 'profile_bio'), result.item!])
    if (!result.item?.draft_content?.body) return
    // auto_publish_allowed IS the Risk Gate's verdict (passesRiskGate),
    // computed by writeProfileBio at write time. A pass persists straight
    // to the real founder record, same as before. A block used to show the
    // draft in a separate read-only box below the real Bio field — reads
    // as two bio sections, confusing — so it now lands in the one real Bio
    // textarea itself instead, same as a pass, just not saved to the
    // database yet: it only actually goes live once Save Changes is
    // clicked, same as any other hand-edit to that field.
    // A manually-set bio (founder or staff deliberately wrote or cleared
    // it) only gets replaced on explicit confirmation — and even then, the
    // result lands in the textarea as a draft the way a blocked run always
    // has, not straight into the real record, so a confirm-then-regret
    // can't happen silently. An unset bio keeps the original auto-persist
    // behavior.
    if (result.item.auto_publish_allowed && !founder.bioManuallySet) {
      void persistBio(result.item.draft_content.body)
    } else if (result.item.auto_publish_allowed && founder.bioManuallySet) {
      if (window.confirm('This founder already has a manually-written bio. Replace it with this AI-written version? It will stay as a draft until you save.')) {
        onUseBio(result.item.draft_content.body)
      }
    } else {
      onUseBio(result.item.draft_content.body)
    }
  }

  if (!ledger && !bioItem) return null

  return (
    <div className="bg-[#F8F5F0] rounded-xl px-4 py-4 space-y-3">
      {ledger && (
        <button
          onClick={() => void handleWrite()}
          disabled={writing}
          className="w-full px-6 py-3 rounded-xl bg-[#3E6E92] text-white text-base font-bold hover:bg-[#335c7a] disabled:opacity-50 transition-colors"
        >
          {writing ? 'Writing…' : bioItem ? '✍️ Rewrite from research' : '✍️ Write from research'}
        </button>
      )}
      {writing && !bioItem ? (
        <p className="text-xs text-[#9CA3AF] text-center">Writing bio from research…</p>
      ) : bioItem && !bioItem.auto_publish_allowed ? (
        <div className="space-y-2">
          <p className="text-xs text-amber-700 text-center">
            {bioItem.draft_content?.byline} — blocked by the Risk Gate. Dropped into the Bio field above for you to read and edit, but NOT saved yet — review it, then hit Save Changes if you want to keep it.
          </p>
          {/* Only for genuinely thin research (no source could actually be
              confirmed as this person) — NOT every Risk Gate block.
              Confirmed real: Jon Evans had 3 high-confidence sources and 8
              well-sourced articles, blocked only by one unrelated sensitive
              claim, and this panel showed for him too, which read as "this
              lead failed" when the opposite was true — his research was
              genuinely good, just needed a human glance at one claim. */}
          {ledger && isThinResearch(ledger) && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 space-y-2">
              <p className="text-xs text-amber-900">
                Thin research — usually means there's nothing real public yet to build a profile from. Worth inviting them to join and self-publish instead.
              </p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => void handleCopyOutreach()}
                  className="text-xs font-semibold text-amber-800 hover:underline"
                >
                  {copied ? 'Copied ✓' : 'Copy outreach message'}
                </button>
                {/* Admin/owner only, per direct product decision — Capo
                    staff can research, write and recommend a delete, but
                    must never be able to permanently delete a member's
                    data themselves. */}
                {canDelete && (
                  <ConfirmButton
                    label={deleting ? 'Deleting…' : 'Delete this profile'}
                    confirmLabel="Yes, delete"
                    message={`Delete ${founder.name}'s curated profile? This can't be undone.`}
                    disabled={deleting}
                    onConfirm={() => void handleDeleteThin()}
                    className="text-xs font-semibold text-red-600 hover:text-red-700 transition-colors"
                  />
                )}
              </div>
            </div>
          )}
        </div>
      ) : bioItem ? (
        <p className="text-xs text-[#9CA3AF] text-center">
          {bioItem.draft_content?.byline} — written into the Bio field above · audit: {bioItem.editorial_status}
        </p>
      ) : null}
      {error && <p className="text-xs text-red-600 text-center">{error}</p>}
    </div>
  )
}

export interface ProfileTabHandle {
  save: () => Promise<void>
}

const ProfileTab = forwardRef<ProfileTabHandle, { founder: Founder; onSaved: (f: Founder) => void; onDeleted: () => void }>(function ProfileTab({ founder, onSaved, onDeleted }, ref) {
  const [name, setName]           = useState(founder.name)
  const [bio, setBio]             = useState(founder.bio)
  const [locationId, setLocationId] = useState(founder.location.id)
  const [industryId, setIndustryId] = useState(founder.industry.id)
  const [website, setWebsite]     = useState(founder.website ?? '')
  const [linkedin, setLinkedin]   = useState(founder.linkedin ?? '')
  const [instagram, setInstagram] = useState(founder.instagram ?? '')
  const [youtube, setYoutube]     = useState(founder.youtube ?? '')
  const [tiktok, setTiktok]       = useState(founder.tiktok ?? '')
  const [podcast, setPodcast]     = useState(founder.podcast ?? '')
  const [claimEmail, setClaimEmail] = useState(founder.claimEmail ?? '')
  const [saving, setSaving]       = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved]         = useState(false)
  const { user: currentUser } = useAuth()
  const canDelete = canDeleteCapoData(currentUser?.role)
  // Lifted out of BioDraftBlock so the "Failed profile" label above the
  // Bio box (just below) can use the exact same bioItem — confirmed real:
  // it used to show the moment research alone finished (founder.evidenceLedger
  // + isThinResearch), before a bio was ever even attempted — reading as
  // "this already failed" when nothing had actually been tried yet. Now
  // only shows once a write was actually attempted and the result itself
  // came back blocked as thin.
  const [editorialItems, setEditorialItems] = useState<EditorialItemRow[]>([])
  const [editorialItemsLoaded, setEditorialItemsLoaded] = useState(false)
  useEffect(() => {
    void getEditorialItems(founder.id).then(r => { setEditorialItems(r); setEditorialItemsLoaded(true) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [founder.id])
  const bioItem = editorialItems.find(i => i.type === 'profile_bio')
  const [removingBusiness, setRemovingBusiness] = useState(false)

  // Curated batches often bring in a business alongside the founder even
  // when there's not enough real content behind it to justify its own
  // page (see DEFAULT_IMPORT_OPTIONS' createBusinesses comment) — this is
  // the undo for when staff spot one of those too-thin ones after the
  // fact. Deletes the business outright rather than just clearing the
  // founder's link to it, since a curated business with nothing else
  // pointing at it has no reason to keep existing as an orphaned row.
  const attachedBusiness = founder.businessId ? getBusiness(founder.businessId) : undefined
  async function handleRemoveBusiness() {
    if (!attachedBusiness) return
    setRemovingBusiness(true)
    // deleteBusiness only ever removes the businesses row itself — any
    // "mentions" edges a published story built pointing at this business
    // (see relationshipSync.ts) would otherwise sit in the relationships
    // table forever pointing at nothing.
    await Promise.all(
      relationshipService.getRelated('business', attachedBusiness.id).map(r => relationshipService.remove(r.id))
    )
    await deleteBusiness(attachedBusiness.id)
    const next = { ...founder, businessId: '' }
    const result = await updateFounder(next)
    setRemovingBusiness(false)
    if (result.success) onSaved(next)
  }

  // Research runs in the background (see the Edit button in Bulk Import)
  // and, when it verifies a founder's own real profile, fills it in on the
  // founder record — but this tab's fields were only ever seeded once at
  // mount, so a verification that lands after the modal is already open
  // would silently never show up here. Re-syncs once when a ledger first
  // appears, and only into fields still empty locally, so it never
  // overwrites something staff already typed.
  const socialAutoSynced = useRef(false)
  useEffect(() => {
    if (!founder.evidenceLedger || socialAutoSynced.current) return
    socialAutoSynced.current = true
    if (!instagram && founder.instagram) setInstagram(founder.instagram)
    if (!youtube && founder.youtube) setYoutube(founder.youtube)
    if (!tiktok && founder.tiktok) setTiktok(founder.tiktok)
    if (!podcast && founder.podcast) setPodcast(founder.podcast)
    if (!linkedin && founder.linkedin) setLinkedin(founder.linkedin)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [founder.evidenceLedger])

  async function handleSave() {
    setSaving(true); setSaveError(null); setSaved(false)
    const location = locations.find(l => l.id === locationId) ?? founder.location
    const industry = industries.find(i => i.id === industryId) ?? founder.industry
    const trimmedBio = bio.trim()
    // Only flips when staff actually changed the bio in this form — saving
    // an unrelated field (location, a social link) must not lock research
    // out of ever writing a bio for this founder.
    const bioManuallySet = founder.bioManuallySet || trimmedBio !== founder.bio
    const trimmedName = name.trim() || founder.name
    // A curated founder's slug is seeded once from whatever placeholder
    // name they came in with (e.g. "livii") — if staff later correct the
    // real name before publishing, the slug must follow it, or the
    // founder ends up published at a URL that no longer matches their name.
    // Compares against the slugified name, not just "did the name field
    // change this save" — a founder renamed in an earlier session (before
    // this re-slug existed, or in any save where the slug still didn't get
    // refreshed) keeps a stale slug forever otherwise, since every later
    // save re-submits the same already-corrected name with nothing left to
    // "change". This way, any save catches a slug that doesn't match the
    // current name and fixes it, not only the one save where the name
    // itself was edited.
    const nextSlug = founder.slug.startsWith(slugify(trimmedName)) ? founder.slug : uniqueFounderSlug(trimmedName, founder.id)
    const next: Founder = {
      ...founder,
      name: trimmedName,
      slug: nextSlug,
      bio: trimmedBio,
      bioManuallySet,
      location, industry,
      website: website.trim() || undefined,
      linkedin: linkedin.trim() || undefined,
      instagram: instagram.trim() || undefined,
      youtube: youtube.trim() || undefined,
      tiktok: tiktok.trim() || undefined,
      podcast: podcast.trim() || undefined,
      claimEmail: claimEmail.trim() || undefined,
    }
    const result = await updateFounder(next)
    setSaving(false)
    if (!result.success) { setSaveError(result.error ?? 'Could not save. Try again.'); return }
    setSaved(true)
    onSaved(next)
    setTimeout(() => setSaved(false), 2000)
  }

  // Lets the modal's own header button (next to Preview) trigger the exact
  // same save this tab's own button does, without duplicating the field
  // state up in the parent — the header button is a second, always-visible
  // entry point to the one real save, not a separate save path.
  useImperativeHandle(ref, () => ({ save: handleSave }))

  return (
    <div className="space-y-4">
      {/* Research (Stage 1) and Audit (Stage 3) status, claims and Confirm
          actions live here too now — not just in Bulk Import — since Edit
          is what actually triggers research (see DashboardBulkImportPage's
          Edit button), staff need to see it's running and confirm claims
          without leaving this modal. Moved above Name/Bio — before any
          research exists, running it is the actual first thing to do here,
          not something to discover after scrolling past two other fields. */}
      <EditorialResearchPanel founder={founder} onSaved={onSaved} />

      <div>
        <label className={LABEL_CLS}>Name</label>
        <input className={INPUT_CLS} value={name} onChange={e => setName(e.target.value)} />
      </div>
      <div>
        {/* Confirmed real: this used to show the moment research alone
            finished (founder.evidenceLedger + isThinResearch), before a
            bio had ever actually been attempted — read as "this already
            failed" when nothing had been tried yet. Now requires a real
            write attempt (bioItem) that actually came back blocked, same
            isThinResearch signal BioDraftBlock's own panel below uses —
            genuinely no verifiable identity, not just any Risk Gate block
            (a block can also mean plenty of good research sitting next to
            one unrelated flagged claim, see Jon Evans). */}
        {bioItem && !bioItem.auto_publish_allowed && founder.evidenceLedger && isThinResearch(founder.evidenceLedger) && (
          <p className="text-xs font-bold text-red-600 mb-1">Failed profile — DM and delete</p>
        )}
        <label className={LABEL_CLS}>Bio</label>
        <textarea
          className={`${INPUT_CLS} resize-y leading-relaxed`}
          rows={10}
          value={bio}
          onChange={e => setBio(e.target.value)}
        />
      </div>

      <BioDraftBlock
        founder={founder}
        onUseBio={setBio}
        onSaved={onSaved}
        onDeleted={onDeleted}
        items={editorialItems}
        itemsLoaded={editorialItemsLoaded}
        onItemsChanged={setEditorialItems}
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={LABEL_CLS}>Location</label>
          <select className={INPUT_CLS} value={locationId} onChange={e => setLocationId(e.target.value)}>
            {locations.map(l => <option key={l.id} value={l.id}>{formatLocationLabel(l)}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Industry</label>
          <select className={INPUT_CLS} value={industryId} onChange={e => setIndustryId(e.target.value)}>
            {industries.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
      </div>
      {/* Instagram/YouTube/TikTok/Podcast only ever auto-fill from a
          verified_profiles find — the Researcher's own confirmation that
          an account is genuinely the founder's, not just a source (one
          article, one video) they happened to appear in. Staff can still
          add one by hand if they've verified it themselves. */}
      <div className="grid grid-cols-2 gap-3">
        <div><label className={LABEL_CLS}>Website</label><input className={INPUT_CLS} value={website} onChange={e => setWebsite(e.target.value)} /></div>
        <div><label className={LABEL_CLS}>LinkedIn</label><input className={INPUT_CLS} value={linkedin} onChange={e => setLinkedin(e.target.value)} /></div>
        <div><label className={LABEL_CLS}>Instagram</label><input className={INPUT_CLS} value={instagram} onChange={e => setInstagram(e.target.value)} /></div>
        <div><label className={LABEL_CLS}>YouTube</label><input className={INPUT_CLS} value={youtube} onChange={e => setYoutube(e.target.value)} /></div>
        <div><label className={LABEL_CLS}>TikTok</label><input className={INPUT_CLS} value={tiktok} onChange={e => setTiktok(e.target.value)} /></div>
        <div><label className={LABEL_CLS}>Podcast</label><input className={INPUT_CLS} value={podcast} onChange={e => setPodcast(e.target.value)} /></div>
      </div>
      <div>
        <label className={LABEL_CLS}>Email (for staff outreach — not shown publicly)</label>
        <input className={INPUT_CLS} type="email" value={claimEmail} onChange={e => setClaimEmail(e.target.value)} />
      </div>

      {saveError && <p className="text-xs text-red-600">{saveError}</p>}
      <div className="flex items-center gap-3 pt-2">
        <button
          onClick={() => void handleSave()}
          disabled={saving}
          className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        {saved && <span className="text-xs font-semibold text-[#5E6B4A]">Saved ✓</span>}
        {attachedBusiness && canDelete && (
          <ConfirmButton
            label={removingBusiness ? 'Removing…' : `Remove business (${attachedBusiness.name})`}
            confirmLabel="Remove it"
            message="Delete this business?"
            disabled={removingBusiness}
            onConfirm={() => void handleRemoveBusiness()}
            className="ml-auto text-xs font-semibold text-red-600 hover:text-red-700 transition-colors"
          />
        )}
      </div>
    </div>
  )
})

// ─── Modal shell ────────────────────────────────────────────────────────────

export function FounderEditModal({ founder, onClose, onChanged }: {
  founder: Founder
  onClose: () => void
  onChanged: () => void
}) {
  const [tab, setTab] = useState<'profile' | 'articles'>('profile')
  const [current, setCurrent] = useState(founder)
  const [tick, setTick] = useState(0)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const articleCount = importedContentService.getAll({ founderId: founder.id }).length
  // Confirmed real: a founder published before their articles were written
  // (or written afterward, e.g. via "Write articles from research") never
  // got those articles swept into published along with them — Publish only
  // ever ran once, the moment status first flipped, and the button then
  // disappeared behind a static "Published" badge with no way back to it.
  // Jon Evans, Christie Whitehill, Giles Bourne and Callum Cryans all had
  // this exact gap: profile live, articles still sitting in draft. Shown
  // whenever a still-draft real article exists, even once already
  // published — re-running Publish is harmless (publishFounderArticles
  // only touches drafts) and is the one action meant to ship everything.
  const draftArticleCount = importedContentService.getAll({ founderId: current.id }).filter(i => i.status === 'draft').length
  // A handful of research-written drafts (writeArticlesFromLedger caps at 3
  // per run) is the only case this is meant to re-open Publish for. A
  // founder with a large personal content archive imported separately —
  // confirmed real: Shakas Designer has 2,694 draft items, Lydia Fox has
  // 39 — must never get a one-click "publish everything" surfaced here. A
  // staff member reviewing one curated profile has no reason to expect
  // this button could mass-publish an entire personal archive at once.
  // Capped well above any plausible research-written batch, well below any
  // real archive import.
  const MAX_SAFE_REPUBLISH_DRAFTS = 10
  const hasDraftArticles = draftArticleCount > 0 && draftArticleCount <= MAX_SAFE_REPUBLISH_DRAFTS
  // Save used to live only down inside the Profile tab's own fields,
  // scrolled well below Research/Bio — easy to miss, and invisible at all
  // while on the Articles tab. This ref lets the header's own button
  // (next to Preview, always visible) trigger that exact same save.
  const profileTabRef = useRef<ProfileTabHandle>(null)
  const [headerSaving, setHeaderSaving] = useState(false)
  async function handleHeaderSave() {
    setHeaderSaving(true)
    await profileTabRef.current?.save()
    setHeaderSaving(false)
  }

  // Edit is what actually triggers a background research run (see
  // DashboardBulkImportPage's Edit button) — but that run updates the
  // founder in the shared cache, not this modal's own `current` state,
  // which was only ever seeded once from the prop at open time. Without
  // this, a research/write cycle that finishes after the modal is already
  // open would never be reflected in it at all — the exact "old writing
  // still in the box" risk this polls to close. Stops once research is no
  // longer in progress and there's nothing pending to catch up on.
  useEffect(() => {
    // Keep polling until research has actually settled — a founder can
    // open here with no ledger and no researchStatus yet at all (the Edit
    // click's own background trigger hasn't landed its first update in
    // the cache the instant the modal mounts), so "not currently
    // researching" isn't enough of a stop condition on its own.
    if (current.evidenceLedger && current.researchStatus !== 'researching') return
    const interval = setInterval(() => {
      const fresh = getFounder(current.id)
      if (fresh && (fresh.evidenceLedger !== current.evidenceLedger || fresh.researchStatus !== current.researchStatus)) {
        setCurrent(fresh)
        setTick(t => t + 1)
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [current.id, current.researchStatus, current.evidenceLedger])

  async function handlePublish() {
    setPublishing(true)
    setPublishError(null)
    // Only stamped on the actual first publish — this button stays
    // available afterward too (see hasDraftArticles) to re-run Publish for
    // new draft articles, which must never bump a founder that's been live
    // for weeks back to the top of "newest published."
    const result = await updateFounder({
      ...current,
      status: 'published',
      publishedAt: current.publishedAt ?? new Date().toISOString(),
    })
    if (!result.success) {
      setPublishing(false)
      setPublishError(result.error ?? 'Could not publish. Try again.')
      return
    }
    // Cascading the articles is a real API/DB call too — a failure here
    // shouldn't look like the whole Publish silently did nothing, even
    // though the founder's own status did save successfully.
    try {
      await publishFounderArticles(current)
    } catch (err) {
      setPublishing(false)
      setPublishError(err instanceof Error ? `Founder published, but articles failed: ${err.message}` : 'Founder published, but articles failed to publish.')
      setCurrent(prev => ({ ...prev, status: 'published' }))
      onChanged()
      return
    }
    setPublishing(false)
    setCurrent(prev => ({ ...prev, status: 'published' }))
    onChanged()
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        className="relative bg-[#FAF8F5] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6"
        style={{ fontFamily: "'DM Sans', sans-serif" }}
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${current.name}`}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[#F3EDE6] flex-shrink-0 flex items-center justify-center text-[#B5552E] text-sm font-bold overflow-hidden">
              {current.avatar && !current.avatar.includes('/placeholders/') ? <img src={current.avatar} alt="" className="w-full h-full object-cover object-top" /> : current.name[0]}
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-[#2D2A26] truncate">{current.name}</p>
              <p className="text-xs text-[#9CA3AF] truncate">/founders/{current.slug}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {/* Publish lives here, inside the review popup, not as a
                one-click button out on the results list — the whole point
                of a draft-first import is that someone's actually looked at
                this before it goes live. Disabled while research is still
                running for this founder — publishing before a background
                write has landed would ship whatever old content was there
                before it, not what's actually about to be written. */}
            {current.status === 'published' && !hasDraftArticles ? (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#5E6B4A]/10 text-[#5E6B4A]">Published</span>
            ) : (
              <button
                onClick={() => void handlePublish()}
                disabled={publishing || current.researchStatus === 'researching'}
                title={current.researchStatus === 'researching' ? 'Research is still running for this founder — wait for it to finish first' : current.status === 'published' ? 'Publishes the new draft article(s) sitting in Articles too' : undefined}
                className="text-sm font-semibold px-4 py-2 rounded-xl bg-[#5E6B4A] text-white hover:bg-[#4a5538] disabled:opacity-60 transition-colors"
              >
                {publishing ? 'Publishing…' : current.researchStatus === 'researching' ? 'Researching…'
                  : current.status === 'published' ? 'Publish new articles' : 'Publish'}
              </button>
            )}
            <Link
              to={`/founders/${current.slug}`}
              target="_blank"
              className="text-sm font-semibold px-4 py-2 rounded-xl bg-[#B5552E] text-white hover:bg-[#9C4624] transition-colors"
            >
              Preview ↗
            </Link>
            {tab === 'profile' && (
              <button
                onClick={() => void handleHeaderSave()}
                disabled={headerSaving}
                className="text-sm font-semibold px-4 py-2 rounded-xl border-2 border-[#B5552E] text-[#B5552E] hover:bg-[#B5552E]/5 disabled:opacity-60 transition-colors"
              >
                {headerSaving ? 'Saving…' : 'Save changes'}
              </button>
            )}
            {publishError && (
              <p className="text-xs text-red-600 font-medium max-w-[220px]" role="alert">{publishError}</p>
            )}
            <button
              onClick={onClose}
              className="text-[#9CA3AF] hover:text-[#2D2A26] transition-colors text-xl leading-none px-1"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        </div>

        <Tabs
          tabs={[
            { key: 'profile', label: 'Profile' },
            { key: 'articles', label: 'Articles', badge: articleCount },
          ]}
          active={tab}
          onChange={key => setTab(key as 'profile' | 'articles')}
          className="mb-5"
        />

        {tab === 'profile' && (
          <ProfileTab
            ref={profileTabRef}
            founder={current}
            onSaved={f => { setCurrent(f); onChanged() }}
            onDeleted={() => { onChanged(); onClose() }}
          />
        )}
        {tab === 'articles' && (
          <ArticlesTab founder={current} tick={tick} bump={() => setTick(t => t + 1)} />
        )}
      </div>
    </div>
  )
}
