import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { parseVIF, validateVIF, importVIF } from '../../services/villageImport'
import { importBatchService } from '../../services/importBatch'
import { DEFAULT_IMPORT_OPTIONS } from '../../types/villageImport'
import type { VillageImportPackage, VIFValidationResult, VIFImportOptions, VIFImportResult } from '../../types/villageImport'
import { useAuth } from '../../contexts/AuthContext'
import { getFounder, deleteFounderAccount, updateFounder } from '../../services/founders'
import { supabase } from '../../lib/supabase'
import { ConfirmButton } from '../../components/ui/ConfirmButton'
import { FounderEditModal, EditorialResearchPanel } from '../../components/dashboard/FounderEditModal'
import { getAllEditorialItems, pipelineStage, type EditorialItemRow } from '../../services/editorialItems'
import { convertSpreadsheetToVIF, convertTextToVIF } from '../../services/spreadsheetImport'
import { ensureClaimTokens } from '../../services/founderClaimTokens'
import type { Founder } from '../../types'

// Nobody's got a "name" field in the system today — email is all a staff
// account carries (see AuthUser) — so this is derived, not stored: the part
// of the email before the @, first letter capitalised. Good enough to tell
// "Shakas" from "Gia" in an import history list, which is the whole point.
function staffDisplayName(email?: string): string | undefined {
  if (!email) return undefined
  const local = email.split('@')[0]?.split(/[.+_-]/)[0]
  if (!local) return undefined
  return local[0]!.toUpperCase() + local.slice(1).toLowerCase()
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 0 | 1 | 2 | 3

// ─── Example JSON ────────────────────────────────────────────────────────────

const EXAMPLE_JSON = `{
  "batchName": "Australian Marketing Founders — June 2026",
  "source": "claude",
  "founders": [
    {
      "fullName": "Sarah Mitchell",
      "preferredName": "Sarah Mitchell",
      "headline": "Brand strategist helping Australian businesses find their voice",
      "bio": "Sarah Mitchell has spent 15 years building brand identities for Australian small businesses. She is the founder of Mitchell & Co Brand Studio, a Brisbane-based strategy practice known for helping founders tell their story with clarity and confidence. Sarah speaks regularly at marketing conferences across Australia and hosts the Brand Honest podcast.",
      "country": "Australia",
      "state": "Queensland",
      "city": "Brisbane",
      "website": "https://sarahmitchell.com.au",
      "linkedinUrl": "https://linkedin.com/in/sarah-mitchell-branding",
      "youtubeUrl": "https://youtube.com/@sarahmitchellbrand",
      "instagramUrl": "https://instagram.com/sarahmitchellbrand",
      "podcastUrl": "https://brandhonest.com.au",
      "topics": ["Personal Brand", "Content Strategy", "Founder Storytelling"],
      "industries": ["Marketing"],
      "businesses": [
        {
          "name": "Mitchell & Co Brand Studio",
          "website": "https://mitchellandco.com.au",
          "description": "Brand strategy and identity design for Australian small businesses and founder-led companies.",
          "industry": "Marketing",
          "role": "Founder & Creative Director"
        }
      ],
      "content": [
        {
          "title": "How I Built a 7-Figure Brand Without Ads",
          "url": "https://youtube.com/watch?v=example1",
          "platform": "youtube",
          "description": "The exact organic strategy I used to build brand awareness across Australia.",
          "status": "published"
        },
        {
          "title": "The 3 Brand Mistakes Most Founders Make",
          "url": "https://sarahmitchell.com.au/brand-mistakes",
          "platform": "website",
          "description": "A deep dive into the branding errors that cost founders thousands.",
          "status": "published"
        }
      ],
      "books": [
        {
          "title": "Brand Honest",
          "url": "https://brandhonest.com.au/book",
          "description": "A practical guide to building an authentic brand for Australian founders."
        }
      ],
      "speakingTopics": ["Brand Building", "Content Marketing", "Founder Storytelling"],
      "sourceLinks": ["https://linkedin.com/in/sarah-mitchell-branding", "https://sarahmitchell.com.au"]
    }
  ]
}`

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STEP_LABELS = ['Paste', 'Preview', 'Options', 'Done']

function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-4">
      <p className="text-sm font-bold text-[#2D2A26]">{title}</p>
      {sub && <p className="text-xs text-[#6B7280] mt-0.5">{sub}</p>}
    </div>
  )
}

function Pill({ label, color }: { label: string; color: 'blue' | 'green' | 'amber' | 'red' | 'neutral' }) {
  const cls = {
    blue:    'bg-blue-50 text-blue-700',
    green:   'bg-[#5E6B4A]/10 text-[#5E6B4A]',
    amber:   'bg-amber-50 text-amber-700',
    red:     'bg-red-50 text-red-600',
    neutral: 'bg-[#F3EDE6] text-[#6B7280]',
  }[color]
  return (
    <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${cls}`}>
      {label}
    </span>
  )
}

function OptionToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className={`flex items-start gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-colors ${
      checked ? 'border-[#B5552E] bg-[#B5552E]/5' : 'border-[#E8E4DD] bg-white hover:border-[#B5552E]/40'
    }`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="mt-0.5 accent-[#B5552E]"
      />
      <div>
        <p className="text-sm font-semibold text-[#2D2A26]">{label}</p>
        <p className="text-xs text-[#6B7280] mt-0.5">{description}</p>
      </div>
    </label>
  )
}

// ─── Bulk Import Page ─────────────────────────────────────────────────────────

export function DashboardBulkImportPage() {
  const { user } = useAuth()
  const curatorName = staffDisplayName(user?.email)
  const [step, setStep]         = useState<Step>(0)
  const [raw, setRaw]           = useState('')
  const [parseError, setParseError] = useState<string | null>(null)
  const [pkg, setPkg]           = useState<VillageImportPackage | null>(null)
  const [validation, setValidation] = useState<VIFValidationResult | null>(null)
  const [options, setOptions]   = useState<VIFImportOptions>(DEFAULT_IMPORT_OPTIONS)
  const [result, setResult]     = useState<VIFImportResult | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [exampleOpen, setExampleOpen] = useState(false)
  const [copied, setCopied]     = useState<string | null>(null)
  const [editingFounder, setEditingFounder] = useState<Founder | null>(null)
  const [deletedIds, setDeletedIds]         = useState<Set<string>>(new Set())
  const [resultTick, setResultTick]         = useState(0)
  // Status pill per row ("Researching…", "Written — awaiting audit", etc.)
  // so staff can see where each founder sits without expanding anything.
  // Re-fetched whenever resultTick bumps (every write/audit/publish action
  // already bumps it), so it stays live while a background pipeline run
  // works through the list.
  const [editorialItemsAll, setEditorialItemsAll] = useState<EditorialItemRow[]>([])
  const [editorialItemsLoaded, setEditorialItemsLoaded] = useState(-1)
  if (editorialItemsLoaded !== resultTick) {
    setEditorialItemsLoaded(resultTick)
    void getAllEditorialItems().then(setEditorialItemsAll)
  }
  // Research/write/audit used to live entirely on this page (a checkbox
  // here plus a results-screen panel/button) — moved to Curated Profiles'
  // own "Research" bulk action instead (now runs the full pipeline, not
  // just Stage 1), so staff have one place to trigger and watch it rather
  // than two.

  async function handleDeleteImported(id: string) {
    const result = await deleteFounderAccount(id)
    if (result.success) setDeletedIds(prev => new Set(prev).add(id))
  }
  const [fileName, setFileName] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Raw messy text (e.g. a pasted Facebook comment thread full of real
  // leads mixed in with UI noise) — same idea as the CSV-upload path
  // above, just text instead of a file. See convertTextToVIF.
  const [rawTextInput, setRawTextInput] = useState('')
  const [extractingText, setExtractingText] = useState(false)
  const [textError, setTextError] = useState<string | null>(null)
  function handleExtractText() {
    if (!rawTextInput.trim()) return
    setTextError(null)
    setExtractingText(true)
    void convertTextToVIF(rawTextInput).then(result => {
      setExtractingText(false)
      if (result.error) { setTextError(`Could not extract leads from that text: ${result.error}`); return }
      const json = JSON.stringify(result.vif, null, 2)
      setRaw(json)
      setParseError(null)
      setFileName(null)
      // Straight to Preview — validating the JSON costs nothing (it's just
      // a structure check), only the actual research/import spends real
      // money, which still only happens after staff reviews this Preview
      // screen and explicitly continues. No reason to make "paste into the
      // JSON box, then click Validate" a separate manual step when
      // extraction already produced valid JSON.
      const { pkg: parsed, error } = parseVIF(json, curatorName)
      if (error || !parsed) { setParseError(error ?? 'Unknown parse error'); return }
      setPkg(parsed)
      setValidation(validateVIF(parsed))
      setStep(1)
    })
  }

  // ── File upload — the normal path. Reads the .json Claude/ChatGPT/Sellable
  // produced straight off disk instead of asking staff to open it and paste
  // the contents in by hand. A .csv skips the "ask Claude elsewhere, paste
  // the JSON back in" step entirely — the raw spreadsheet goes straight to
  // the convert-spreadsheet-to-vif edge function, which does the column
  // mapping itself; everything from here on (Validate, Import) runs on the
  // result exactly like a hand-built VIF JSON file would.
  function handleFile(file: File) {
    setFileError(null)
    const isJson = file.name.toLowerCase().endsWith('.json')
    const isCsv = file.name.toLowerCase().endsWith('.csv')
    if (!isJson && !isCsv) {
      setFileError('That doesn\'t look like a .json or .csv file.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : ''
      if (isJson) {
        setFileName(file.name)
        setRaw(text)
        setParseError(null)
        return
      }
      setFileName(file.name)
      setConverting(true)
      void convertSpreadsheetToVIF(text, file.name.replace(/\.csv$/i, '')).then(result => {
        setConverting(false)
        if (result.error) {
          setFileError(`Could not convert that spreadsheet: ${result.error}`)
          setFileName(null)
          return
        }
        setRaw(JSON.stringify(result.vif, null, 2))
        setParseError(null)
      })
    }
    reader.onerror = () => setFileError('Could not read that file — try again.')
    reader.readAsText(file)
  }

  // ── Copy helper ───────────────────────────────────────────────────────────

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied(null), 2000)
    } catch { /* ignore */ }
  }

  // ── Step 0 → Validate ────────────────────────────────────────────────────

  function handleValidate() {
    setParseError(null)
    const { pkg: parsed, error } = parseVIF(raw.trim(), curatorName)
    if (error || !parsed) {
      setParseError(error ?? 'Unknown parse error')
      return
    }
    const val = validateVIF(parsed)
    setPkg(parsed)
    setValidation(val)
    setStep(1)
  }

  // ── Step 2 → Import ──────────────────────────────────────────────────────

  // Never reports a result until every write has actually been attempted and
  // confirmed (importVIF awaits + retries each one) — the result shown here
  // reflects real Supabase state, not an in-memory guess made before the writes
  // landed. The import-batch log is saved regardless, including partial-failure
  // runs, so admins always have a record of what happened.
  async function handleImport() {
    if (!pkg) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await importVIF(pkg, options)
      const batchResult = await importBatchService.save({
        batchName:        pkg.batchName,
        source:           pkg.source,
        founderCount:     pkg.founders.length,
        created:          res.created.length,
        skipped:          res.skipped.length,
        errored:          res.errors.length,
        businessesCreated: res.businessesCreated,
        contentCreated:   res.contentCreated,
        intelGenerated:   res.intelGenerated,
      })
      if (!batchResult.write.success) {
        // The founders/businesses/content themselves are already saved at this
        // point — only the admin-facing log entry failed. Surface it, but don't
        // block the admin from seeing their (real) results.
        setImportError(`Import completed, but the history log failed to save: ${batchResult.write.error ?? 'unknown error'}`)
      }
      // Staff asked to be emailed when something in an import goes wrong,
      // not just shown the result on screen — fire-and-forget, same as
      // every other notify-* call, so a flaky alert send never blocks the
      // admin from seeing their own already-saved results.
      if (res.errors.length > 0 && supabase) {
        void supabase.functions.invoke('notify-import-errors', {
          body: { batchName: pkg.batchName, errors: res.errors },
        }).catch(() => { /* best-effort */ })
      }
      setResult(res)
      setStep(3)
      // Research/write/audit no longer runs from this page at all, auto or
      // manual — see Curated Profiles' "Research" bulk action instead.
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed. Please try again.')
    } finally {
      setImporting(false)
    }
  }

  // ── Reset ────────────────────────────────────────────────────────────────

  function reset() {
    setStep(0); setRaw(''); setParseError(null); setPkg(null)
    setValidation(null); setOptions(DEFAULT_IMPORT_OPTIONS); setResult(null)
    setFileName(null); setFileError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Outreach message ─────────────────────────────────────────────────────

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  // The line at the end isn't just polite — it's the required opt-out for
  // this to be a compliant unsolicited commercial message (Spam Act 2003,
  // and the equivalent in NZ/UK for anyone curated from there). Whoever
  // sends this — Shakas, Gia, anyone else — gets it by default rather than
  // needing to remember to add their own.
  function outreachMsg(name: string, slug: string, claimKey?: string) {
    const firstName  = name.trim().split(/\s+/)[0] ?? name
    const profileUrl = `${origin}/founders/${slug}`
    // ?key=... carries this founder's real claim secret (see
    // founderClaimTokens.ts) — it's what lets /claim/:slug skip the
    // request-and-review queue entirely. Without it, every claim coming
    // through this exact message still has to go through manual review,
    // even though the claimant is, by definition, the person this message
    // was sent to directly — there's no real stranger-impersonation risk
    // left to gate against once a staff member has invited them by name.
    const claimUrl   = claimKey ? `${origin}/claim/${slug}?key=${claimKey}` : `${origin}/claim/${slug}`
    return `Hey ${firstName}!\n\nI came across your work and added you to The Culo Village a curated directory of Australian founder stories and businesses!\n\nYour public profile is live here: ${profileUrl}\n\nIf you'd like to claim it, import your content from across platforms to publish as web articles or start creating content with CULO in Canva, you can do that here: ${claimUrl}\n\nIt's completely free to claim. Happy to help you get set up! let me know!\n\nIf you'd rather not be listed, just reply No Thanks and I'll remove your profile! no hard feelings.`
  }

  async function copyOutreachMsg(f: { id: string; name: string; slug: string }, msgKey: string) {
    const tokens = await ensureClaimTokens([f])
    copyText(outreachMsg(f.name, f.slug, tokens.get(f.id)), msgKey)
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="p-8 max-w-4xl" style={{ fontFamily: "'DM Sans', sans-serif" }}>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link to="/dashboard/curated-profiles" className="text-[#9CA3AF] hover:text-[#B5552E] transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </Link>
            <h1 className="text-2xl font-bold text-[#2D2A26]">Bulk Import</h1>
          </div>
          <p className="text-sm text-[#6B7280]">
            Add a Village Import Format .json file to import multiple founders at once.
          </p>
        </div>
      </div>

      {/* Step indicator */}
      {step < 3 && (
        <div className="flex items-center gap-0 mb-8">
          {STEP_LABELS.slice(0, 3).map((label, i) => (
            <div key={label} className="flex items-center">
              <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                i === step
                  ? 'bg-[#B5552E] text-white'
                  : i < step
                    ? 'bg-[#5E6B4A]/15 text-[#5E6B4A]'
                    : 'bg-[#F3EDE6] text-[#9CA3AF]'
              }`}>
                <span className="flex items-center justify-center w-4 h-4 rounded-full bg-white/20 text-[10px] font-bold">
                  {i < step ? '✓' : i + 1}
                </span>
                {label}
              </div>
              {i < 2 && <div className={`w-6 h-px mx-1 ${i < step ? 'bg-[#5E6B4A]/30' : 'bg-[#E8E4DD]'}`} />}
            </div>
          ))}
        </div>
      )}

      {/* ── Step 0: Add a batch ──────────────────────────────────────────────
          Facebook Comments (below) is the primary path now — messy pasted
          text is the common real case. File upload is the alternative for
          anyone with an already-built VIF .json or a spreadsheet; pasting
          JSON directly stays tucked away as the fallback under that. */}
      {step === 0 && (
        <div className="space-y-4">

          {/* Facebook Comments — now the primary, default-open path (not a
              buried fallback): the common real case is a staff member with
              a pasted comment thread, not a pre-built VIF file. Jumps
              straight to Preview on a successful extract (see
              handleExtractText) — validating costs nothing, only the
              actual research/import spends money, which still only
              happens after Preview is reviewed and continued past. */}
          <div className="rounded-xl border-2 border-[#B5552E]/30 bg-[#FBF1EB] p-6">
            <h2 className="font-heading text-xl font-bold text-[#2D2A26] mb-1">Facebook Comments</h2>
            <p className="text-sm text-[#6B7280] mb-4">
              Paste a comment thread, a list of replies, anything with real names + businesses + links buried in it —
              Culo pulls out the real leads, skips the noise, and takes you straight to Preview.
            </p>
            <textarea
              className="w-full px-4 py-3.5 rounded-xl border border-[#E8E4DD] text-xs text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white placeholder:text-[#9CA3AF] resize-y"
              rows={10}
              placeholder="Paste the raw text here — comment threads, reply lists, anything with names/businesses/links in it..."
              value={rawTextInput}
              onChange={e => { setRawTextInput(e.target.value); setTextError(null) }}
            />
            <button
              type="button"
              onClick={handleExtractText}
              disabled={!rawTextInput.trim() || extractingText}
              className="mt-3 px-6 py-3 bg-[#2D2A26] text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] disabled:opacity-50 transition-colors"
            >
              {extractingText ? 'Extracting leads…' : '✨ Extract leads with AI'}
            </button>
            {textError && <p className="text-xs text-red-600 mt-2">{textError}</p>}
          </div>

          <p className="text-xs text-[#9CA3AF] text-center">— or —</p>

          {/* File upload */}
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault()
              const file = e.dataTransfer.files[0]
              if (file) handleFile(file)
            }}
            className={`rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              fileName ? 'border-[#5E6B4A] bg-[#5E6B4A]/5' : 'border-[#E8E4DD] bg-white hover:border-[#B5552E]/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,.csv,text/csv"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
            />
            {converting ? (
              <>
                <p className="text-sm font-semibold text-[#B5552E]">Converting {fileName}…</p>
                <p className="text-xs text-[#6B7280] mt-1">Mapping your spreadsheet's columns into Village Import Format — a moment.</p>
              </>
            ) : fileName ? (
              <>
                <p className="text-sm font-semibold text-[#5E6B4A]">✓ {fileName}</p>
                <p className="text-xs text-[#6B7280] mt-1">Loaded — hit Validate JSON below to continue.</p>
                <button
                  type="button"
                  onClick={() => { setFileName(null); setRaw(''); if (fileInputRef.current) fileInputRef.current.value = '' }}
                  className="mt-3 text-xs font-semibold text-[#9CA3AF] hover:text-[#B5552E] transition-colors"
                >
                  Remove and choose a different file
                </button>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-[#2D2A26] mb-1">Add your founder batch file</p>
                <p className="text-xs text-[#6B7280] mb-4">A Village Import Format .json file, or a .csv spreadsheet — either converts and validates the same way.</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
                >
                  Choose a file
                </button>
                <p className="text-[11px] text-[#9CA3AF] mt-3">or drag it in here</p>
              </>
            )}
          </div>

          {fileError && (
            <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <svg className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd"/>
              </svg>
              <p className="text-xs text-red-700">{fileError}</p>
            </div>
          )}

          {/* Paste JSON — fallback for anyone without a file */}
          <details className="bg-white rounded-xl border border-[#E8E4DD] overflow-hidden" open={pasteOpen} onToggle={e => setPasteOpen((e.target as HTMLDetailsElement).open)}>
            <summary className="cursor-pointer list-none px-5 py-3.5 text-sm font-semibold text-[#2D2A26] hover:bg-[#F8F5F0] transition-colors flex items-center justify-between">
              <span>No file? Paste the JSON directly</span>
              <span className="text-[#9CA3AF] text-xs font-normal">{pasteOpen ? '▲ Collapse' : '▼ Expand'}</span>
            </summary>
            <div className="border-t border-[#E8E4DD] p-5 space-y-3">
              <textarea
                className="w-full px-4 py-3.5 rounded-xl border border-[#E8E4DD] text-xs font-mono text-[#2D2A26] focus:outline-none focus:border-[#B5552E] bg-white placeholder:text-[#9CA3AF] resize-y"
                rows={10}
                placeholder={`{\n  "batchName": "My Founder Batch",\n  "source": "claude",\n  "founders": [...]\n}`}
                value={raw}
                onChange={e => { setRaw(e.target.value); setParseError(null); setFileName(null) }}
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setExampleOpen(o => !o)}
                className="text-xs font-semibold text-[#B5552E] hover:underline"
              >
                {exampleOpen ? '▲ Hide example format' : '▼ See an example of the format'}
              </button>
              {exampleOpen && (
                <div className="rounded-xl border border-[#E8E4DD] overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-[#F8F5F0]">
                    <p className="text-[10px] text-[#9CA3AF] font-semibold uppercase tracking-wide">VIF JSON Schema Example</p>
                    <button
                      onClick={() => copyText(EXAMPLE_JSON, 'example')}
                      className={`text-xs font-semibold px-3 py-1 rounded-lg transition-colors ${
                        copied === 'example'
                          ? 'bg-[#5E6B4A] text-white'
                          : 'bg-white border border-[#E8E4DD] text-[#B5552E] hover:bg-[#B5552E] hover:text-white'
                      }`}
                    >
                      {copied === 'example' ? '✓ Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="text-[11px] text-[#4B4845] leading-relaxed px-4 py-4 overflow-x-auto font-mono bg-white max-h-80 overflow-y-auto">
                    {EXAMPLE_JSON}
                  </pre>
                </div>
              )}
            </div>
          </details>


          {parseError && (
            <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <svg className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd"/>
              </svg>
              <p className="text-xs text-red-700 font-mono">{parseError}</p>
            </div>
          )}

          {/* Ethics notice */}
          <div className="bg-[#F8F5F0] rounded-xl px-4 py-3">
            <p className="text-xs text-[#6B7280] leading-relaxed">
              All imported profiles default to <strong>Village Curated</strong> and show a claim banner. Original source links are preserved. Village never claims ownership of the founder's content.
            </p>
          </div>
        </div>
      )}

      {/* ── Step 1: Preview ──────────────────────────────────────────────────── */}
      {step === 1 && validation && pkg && (
        <div className="space-y-5">

          {/* Summary stats */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Founders',      value: validation.founderCount,   color: 'text-[#B5552E]' },
              { label: 'Businesses',    value: validation.totalBusinesses, color: 'text-[#5E6B4A]' },
              { label: 'Content Links', value: validation.totalContent,    color: 'text-blue-700'  },
            ].map(s => (
              <div key={s.label} className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-3">
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Batch name */}
          <div className="bg-white rounded-xl border border-[#E8E4DD] px-5 py-3 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Batch</p>
              <p className="text-sm font-semibold text-[#2D2A26] mt-0.5">{pkg.batchName}</p>
            </div>
            {pkg.source && <Pill label={pkg.source} color="neutral" />}
          </div>

          {/* Global errors */}
          {validation.globalErrors.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-4">
              <p className="text-xs font-bold text-red-700 mb-2">Errors — fix before importing</p>
              {validation.globalErrors.map((e, i) => (
                <p key={i} className="text-xs text-red-600">• {e}</p>
              ))}
            </div>
          )}

          {/* Global warnings */}
          {validation.globalWarnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4">
              <p className="text-xs font-bold text-amber-700 mb-2">Warnings</p>
              {validation.globalWarnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-700">• {w}</p>
              ))}
            </div>
          )}

          {/* Founder preview table */}
          <div>
            <SectionHead title="Founder Preview" sub="Review each founder before importing." />
            <div className="bg-white rounded-xl border border-[#E8E4DD] divide-y divide-[#F3EDE6] overflow-hidden">
              <div className="grid grid-cols-12 gap-3 px-5 py-2.5 bg-[#F8F5F0]">
                <p className="col-span-3 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Founder</p>
                <p className="col-span-3 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Slug</p>
                <p className="col-span-2 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide text-center">Bizs</p>
                <p className="col-span-2 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide text-center">Links</p>
                <p className="col-span-2 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wide">Status</p>
              </div>
              {validation.founders.map(f => (
                <div key={f.index} className="px-5 py-3.5">
                  <div className="grid grid-cols-12 gap-3 items-center mb-1.5">
                    <p className="col-span-3 text-sm font-semibold text-[#2D2A26] truncate">{f.displayName}</p>
                    <p className="col-span-3 text-xs font-mono text-[#6B7280] truncate">/{f.resolvedSlug}</p>
                    <p className="col-span-2 text-sm text-center text-[#2D2A26] font-semibold">{f.businessCount}</p>
                    <p className="col-span-2 text-sm text-center text-[#2D2A26] font-semibold">{f.contentCount}</p>
                    <div className="col-span-2 flex flex-wrap gap-1">
                      {f.isDuplicate
                        ? <Pill label="Duplicate" color="amber" />
                        : <Pill label="New" color="green" />
                      }
                      {f.errors.length > 0 && <Pill label="Error" color="red" />}
                    </div>
                  </div>
                  {(f.errors.length > 0 || f.warnings.length > 0) && (
                    <div className="space-y-0.5 ml-1">
                      {f.errors.map((e, i) => (
                        <p key={i} className="text-[11px] text-red-600">✗ {e}</p>
                      ))}
                      {f.warnings.map((w, i) => (
                        <p key={i} className="text-[11px] text-amber-600">⚠ {w}</p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {!validation.isValid && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-3">
              <p className="text-xs text-red-700">Fix the errors above before importing. Warnings won't block the import.</p>
            </div>
          )}
        </div>
      )}

      {/* ── Step 2: Import Options ───────────────────────────────────────────── */}
      {step === 2 && (
        <div className="space-y-4">
          <SectionHead
            title="Import Options"
            sub="Configure how the import runs. These apply to all founders in this batch."
          />

          <OptionToggle
            label="Publish content immediately"
            description="Imported content links will be marked as published and visible on public profiles. Uncheck to save as draft."
            checked={options.publishContent}
            onChange={v => setOptions(o => ({ ...o, publishContent: v }))}
          />
          <OptionToggle
            label="Run Village Intelligence"
            description="Automatically generate Village Intelligence records for published content. Recommended."
            checked={options.runIntelligence}
            onChange={v => setOptions(o => ({ ...o, runIntelligence: v }))}
          />
          <OptionToggle
            label="Create linked business pages"
            description="Off by default — a curated business rarely has enough real content for its own page. The business name is always kept on the founder's record either way; turn this on only for a batch where the business genuinely has enough to show a real page."
            checked={options.createBusinesses}
            onChange={v => setOptions(o => ({ ...o, createBusinesses: v }))}
          />
          <OptionToggle
            label="Auto-publish content as Stories"
            description="Turn each published content item into a real article — its own page, blog, SEO — instead of just an embedded card. Only applies to items with a real description (~40+ characters); a bare title and link stays an embed."
            checked={options.autoPublishAsStories}
            onChange={v => setOptions(o => ({ ...o, autoPublishAsStories: v }))}
          />
          <OptionToggle
            label="Fetch YouTube transcripts and write real articles"
            description="For each YouTube link in this batch, best-effort fetch the video's own captions and write a genuine article from it — same writer behind the dashboard's manual 'Paste a transcript' box, just automatic. A video with no captions just falls back to the normal generated description. Slower (one AI call per video) and off by default so the results get reviewed before anything goes live."
            checked={options.fetchYoutubeTranscripts}
            onChange={v => setOptions(o => ({ ...o, fetchYoutubeTranscripts: v }))}
          />
          <div className="bg-white rounded-xl border border-[#E8E4DD] p-4 space-y-3">
            <p className="text-xs font-bold text-[#2D2A26]">Duplicate handling</p>
            <OptionToggle
              label="Skip duplicates (recommended)"
              description="If a founder with the same slug already exists in Village, skip them and leave the existing record unchanged."
              checked={options.skipDuplicates}
              onChange={v => setOptions(o => ({ ...o, skipDuplicates: v, overwriteDuplicates: v ? false : o.overwriteDuplicates }))}
            />
            <OptionToggle
              label="Overwrite duplicates"
              description="Replace existing founder records with data from this import. Use carefully — this will overwrite any manual edits."
              checked={options.overwriteDuplicates}
              onChange={v => setOptions(o => ({ ...o, overwriteDuplicates: v, skipDuplicates: v ? false : o.skipDuplicates }))}
            />
          </div>

          <div className="bg-[#F8F5F0] rounded-xl px-4 py-3">
            <p className="text-xs text-[#6B7280] leading-relaxed">
              All imported founders will be marked <strong>Village Curated</strong> and show a visible claim banner on their public profile. Original source links are preserved. Village does not claim ownership.
            </p>
            <p className="text-xs text-[#6B7280] leading-relaxed mt-2">
              Every founder imports as a <strong>draft</strong> regardless of the options above — invisible in Founders, the homepage and search until you open them on the next screen and press Publish.
            </p>
          </div>
        </div>
      )}

      {/* ── Step 3: Results ─────────────────────────────────────────────────── */}
      {step === 3 && result && (
        <div className="space-y-5">

          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Founders Created', value: result.created.length, color: 'text-[#B5552E]' },
              { label: 'Skipped', value: result.skipped.length, color: 'text-[#9CA3AF]' },
              { label: 'Businesses Created', value: result.businessesCreated, color: 'text-[#5E6B4A]' },
              { label: 'Content Saved', value: result.contentCreated, color: 'text-blue-700' },
              { label: 'Stories Published', value: result.storiesCreated, color: 'text-[#B5552E]' },
            ].map(s => (
              <div key={s.label} className="bg-white rounded-xl border border-[#E8E4DD] px-4 py-3">
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {result.intelGenerated > 0 && (
            <div className="flex items-center gap-2.5 bg-[#5E6B4A]/10 border border-[#5E6B4A]/20 rounded-xl px-4 py-2.5">
              <svg className="w-4 h-4 text-[#5E6B4A] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-xs font-semibold text-[#5E6B4A]">
                Village Intelligence generated for {result.intelGenerated} published {result.intelGenerated === 1 ? 'item' : 'items'}
              </p>
            </div>
          )}

          {/* Import errors */}
          {result.errors.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-4">
              <p className="text-xs font-bold text-red-700 mb-2">Import errors</p>
              {result.errors.map((e, i) => (
                <p key={i} className="text-xs text-red-600">✗ {e.name}: {e.error}</p>
              ))}
            </div>
          )}

          {/* Skipped */}
          {result.skipped.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3">
              <p className="text-xs font-bold text-amber-700 mb-1.5">Skipped (duplicate slugs)</p>
              <p className="text-xs text-amber-700">{result.skipped.join(', ')}</p>
            </div>
          )}


          {/* Created founders list — failed research always sorts to the
              end, so a founder actually ready for review isn't buried
              under ones that need attention/a re-run first. */}
          {result.created.length > 0 && (() => {
            const visibleFounders = result.created
              .filter(f => !deletedIds.has(f.id))
              .slice()
              .sort((a, b) => {
                const aFailed = getFounder(a.id)?.researchStatus === 'failed' ? 1 : 0
                const bFailed = getFounder(b.id)?.researchStatus === 'failed' ? 1 : 0
                return aFailed - bFailed
              })
            return (
            <div>
              <SectionHead
                title="Imported Founders"
                sub="Review each one, then Publish when you're happy with it — nothing here is visible anywhere on the public site until you do."
              />
              <div className="space-y-3">
                {visibleFounders.map(f => {
                  const profileUrl = `${origin}/founders/${f.slug}`
                  const msgKey     = `outreach-${f.id}`
                  const profKey    = `profile-${f.id}`
                  const live       = getFounder(f.id)
                  void resultTick // recompute `live` after publish/delete

                  return (
                    <div
                      key={f.id}
                      onClick={() => { if (live) setEditingFounder(live) }}
                      className="bg-white rounded-xl border border-[#E8E4DD] hover:border-[#B5552E]/50 hover:shadow-sm transition-all cursor-pointer overflow-hidden"
                    >
                      <div className="flex items-center gap-4 px-5 py-4">
                        <div className="w-9 h-9 rounded-full bg-[#F3EDE6] flex items-center justify-center text-[#B5552E] text-sm font-bold flex-shrink-0">
                          {f.name[0]}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-[#2D2A26]">{f.name}</p>
                            <Pill label={live?.status === 'published' ? 'Published' : 'Draft — not public yet'} color={live?.status === 'published' ? 'green' : 'amber'} />
                            {live && (live.researchStatus || live.evidenceLedger) && (() => {
                              const stage = pipelineStage(live, editorialItemsAll.filter(i => i.founder_id === f.id))
                              return (
                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${stage.color}`}>
                                  {stage.label}
                                </span>
                              )
                            })()}
                          </div>
                          <p className="text-[10px] text-[#9CA3AF] font-mono">/founders/{f.slug}</p>
                          <div className="flex flex-wrap items-center gap-3 mt-2" onClick={e => e.stopPropagation()}>
                            <a
                              href={profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-[#9CA3AF] hover:text-[#B5552E] transition-colors"
                            >
                              {live?.status === 'published' ? 'View ↗' : 'Preview ↗'}
                            </a>
                            <button
                              onClick={() => copyText(profileUrl, profKey)}
                              className={`text-[11px] font-semibold transition-colors ${
                                copied === profKey ? 'text-[#5E6B4A]' : 'text-[#9CA3AF] hover:text-[#B5552E]'
                              }`}
                            >
                              {copied === profKey ? '✓ Copied' : 'Copy Link'}
                            </button>
                            <button
                              onClick={() => void copyOutreachMsg(f, msgKey)}
                              className={`text-[11px] font-semibold transition-colors ${
                                copied === msgKey ? 'text-[#5E6B4A]' : 'text-[#9CA3AF] hover:text-[#B5552E]'
                              }`}
                            >
                              {copied === msgKey ? '✓ Copied' : 'Copy LinkedIn Outreach'}
                            </button>
                            <ConfirmButton
                              label="Delete"
                              confirmLabel="Yes, delete"
                              message={`Delete ${f.name}? This can't be undone.`}
                              onConfirm={() => void handleDeleteImported(f.id)}
                              className="text-[11px] font-semibold text-red-500 hover:text-red-600 transition-colors"
                            />
                          </div>
                        </div>
                        {/* Bigger, on the right — the one thing every one of
                            these rows needs: open it, look at it properly,
                            and Publish from inside there (see
                            FounderEditModal) rather than a Publish button
                            sitting out here that skips the review step
                            entirely. Research/write/audit no longer fires
                            from here — see Curated Profiles' "Research"
                            bulk action. */}
                        <button
                          onClick={e => {
                            e.stopPropagation()
                            if (!live) return
                            setEditingFounder(live)
                          }}
                          className="shrink-0 px-5 py-3 bg-[#2D2A26] text-white text-sm font-semibold rounded-xl hover:bg-[#1a1815] transition-colors"
                        >
                          Edit →
                        </button>
                      </div>

                      {/* Culo Editorial Engine — Stage 1 (Researcher) and
                          Stage 3 (Auditor) live right here, next to the
                          import that started the chain, not buried inside
                          the general edit modal every founder passes
                          through. Stage 2 (Writer) is triggered from the
                          Profile/Articles tabs in that modal instead, since
                          writing a bio or article belongs with the bio or
                          article it's writing. */}
                      {live && (
                        <details className="border-t border-[#F3EDE6]" onClick={e => e.stopPropagation()}>
                          <summary className="cursor-pointer list-none px-5 py-2.5 text-xs font-semibold text-[#9CA3AF] hover:text-[#3E6E92] transition-colors">
                            Editorial research &amp; audit
                          </summary>
                          <div className="px-5 pb-4">
                            <EditorialResearchPanel
                              founder={live}
                              onSaved={next => { void updateFounder(next); setResultTick(t => t + 1) }}
                            />
                          </div>
                        </details>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            )
          })()}

          {/* Ethics */}
          <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
            <svg className="w-4 h-4 text-blue-400 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
            </svg>
            <p className="text-xs text-blue-700 leading-relaxed">
              All profiles are marked <strong>Village Curated</strong> with a visible claim banner. Original source links are preserved. Village does not claim ownership of any content.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={reset}
              className="px-5 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors"
            >
              Import another batch
            </button>
            <Link
              to="/dashboard/curated-profiles"
              className="px-5 py-2.5 bg-[#F3EDE6] text-[#B5552E] text-sm font-semibold rounded-xl hover:bg-[#B5552E] hover:text-white transition-colors"
            >
              View Curated Profiles
            </Link>
          </div>
        </div>
      )}

      {/* ── Navigation ──────────────────────────────────────────────────────── */}
      {step < 3 && (
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-[#E8E4DD]">
          <button
            type="button"
            onClick={() => { setStep(s => Math.max(0, s - 1) as Step) }}
            disabled={step === 0}
            className="px-5 py-2.5 text-sm font-medium text-[#6B7280] hover:text-[#2D2A26] transition-colors disabled:opacity-30"
          >
            ← Back
          </button>

          {step === 0 && (
            <button
              type="button"
              onClick={handleValidate}
              disabled={!raw.trim()}
              className="px-6 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors disabled:opacity-40"
            >
              Validate JSON →
            </button>
          )}

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={!validation?.isValid}
              className="px-6 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Configure Import →
            </button>
          )}

          {step === 2 && (
            <div className="flex flex-col items-end gap-2">
              {importError && <p className="text-sm text-red-600 max-w-sm text-right">{importError}</p>}
              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={importing}
                className="px-6 py-2.5 bg-[#B5552E] text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] disabled:opacity-60 transition-colors"
              >
                {importing ? `Importing ${validation?.founderCount ?? ''} founders…` : `Import ${validation?.founderCount ?? ''} Founders ✓`}
              </button>
              {importing && (
                <p className="text-xs text-[#9CA3AF]">This can take a while for large batches — each founder is saved and confirmed before the next.</p>
              )}
            </div>
          )}
        </div>
      )}

      {editingFounder && (
        <FounderEditModal
          founder={editingFounder}
          onClose={() => setEditingFounder(null)}
          onChanged={() => setResultTick(t => t + 1)}
        />
      )}
    </div>
  )
}
