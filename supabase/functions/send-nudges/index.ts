// CULO Village — send-nudges Edge Function
//
// Replaces notify-stuck-onboarding with the same pattern extended to every
// real drop-off point found while auditing the signup funnel, not just
// "ready to confirm". Runs once a day; each condition below is checked
// independently, and each founder can only ever receive a given nudge
// once (a dedicated *NudgeSentAt field per condition, same idempotency
// pattern throughout this codebase's email functions).
//
// Subject/body for each nudge live in email_nudge_templates (046), not
// hardcoded here — editable from the Nudges tab the same way a Sequence
// step is, no code deploy needed to change a sentence. Supported
// placeholders: {{name}} and, ready-to-confirm only, {{bioBlock}} (the
// founder's bio rendered as its own styled block, or empty string if they
// don't have one yet).
//
// The four conditions, and exactly when each fires relative to the
// founder's own timeline:
//
// 1. NEEDS SETUP — onboardingStatus 'needs_setup' for 24h+. Signed up,
//    never submitted their one-link /join/setup capture.
// 2. READY TO CONFIRM — onboardingStatus 'ready' for 24h+. Research
//    finished (bio + first article already written), never reopened the
//    dashboard for it to auto-progress (see DashboardLayout).
// 3. IMPORTED NOTHING — onboardingStatus 'confirmed' for 48h+, with zero
//    imported_content rows. Onboarding fully done, but they never touched
//    Import Content at all.
// 4. READY TO PUBLISH, UNTOUCHED — has at least one imported_content row
//    with status 'draft' and a real (non-placeholder) title, the oldest
//    such row imported 72h+ ago, and zero published/featured stories.
//    Real content sitting there, never pushed live.
// 5. WENT QUIET AFTER PUBLISHING — has at least one published/featured
//    story (so the whole import→publish loop has genuinely worked for
//    them at least once), but no import activity in the last 7 days
//    (their most recent imported_content row, if any, is 7 days+ old —
//    or they have none at all, meaning whatever got published didn't
//    come through Import). Confirmed real: of 8 claimed founders audited
//    2026-11-17, every one except the single power user did at most one
//    import and then stopped for good — the gap conditions 1-4 don't
//    cover, since onboarding/drafting isn't the problem for these
//    people, they just never got a reason to come back for a second one.
// 6. RESEARCH SUCCEEDED, NO BIO — researchStatus 'done', researchFoundNothing
//    not true, still no real bio, for 24h+. The Risk Gate used to withhold
//    an onboarding bio from auto-publishing even after a real source was
//    found, leaving a founder with content imported and genuinely zero
//    bio, invisible unless a staff member went looking (confirmed real:
//    Grace Seah-Tan, Darryl Gianina, Angela Dickie, all fixed by hand
//    2026-11-25). The Risk Gate itself is gone from this path now
//    (f0deff6) so this should be rare going forward, but a founder whose
//    own earlier research run is still sitting unwritten needs the same
//    "go press the button" nudge as every other stuck state here —
//    DashboardProfilePage already shows a "Write bio and article from
//    research" button under exactly this condition.
//
// 7. IMPORTED CONTENT, RESEARCH FOUND NOTHING — researchFoundNothing true,
//    still no bio, but imported_content now has at least one row, for 24h+
//    since the founder record last changed. Research ran once (often right
//    at signup, with nothing but a handle to go on — e.g. a signup name
//    like "ssa" has no real name or link to search), correctly found no
//    verified match, and set researchFoundNothing — but importing real
//    content afterwards never re-triggers research on its own, so a
//    founder can sit with 20 real imported videos and a permanently empty
//    bio, invisible, unless they happen to notice the small retry prompt
//    buried on their own dashboard. Confirmed real: ssa@krystahl.com, 20
//    YouTube videos imported, researchFoundNothing still true, bio still
//    empty, days later. runOnboardingResearch's retry calls
//    runFounderResearch underneath, which always pulls every one of a
//    founder's own imported_content rows in as sources regardless of what
//    link gets typed into the retry form — so the content they already
//    imported counts automatically the moment they retry with any real
//    name + link, they just need to know to go do it.
//
// A staff digest to support@prettycoolmarketing.com lists everyone nudged
// this run, grouped by which condition, for manual follow-up.
//
// Deploy: supabase functions deploy send-nudges --no-verify-jwt

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2'
import { sendEmail, emailLayout } from '../_shared/resend.ts'

const SUPABASE_URL          = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const STAFF_DIGEST_EMAIL = 'support@prettycoolmarketing.com'
const HOUR = 60 * 60 * 1000

type NudgeField = 'needsSetupNudgeSentAt' | 'readyNudgeSentAt' | 'importNudgeSentAt' | 'publishNudgeSentAt' | 'reengageNudgeSentAt' | 'bioMissingNudgeSentAt' | 'retryResearchNudgeSentAt'

interface FounderData {
  name?: string
  signupEmail?: string
  bio?: string
  onboardingStatus?: string
  passwordSet?: boolean
  researchStatus?: string
  researchFoundNothing?: boolean
  needsSetupNudgeSentAt?: string
  readyNudgeSentAt?: string
  importNudgeSentAt?: string
  publishNudgeSentAt?: string
  reengageNudgeSentAt?: string
  bioMissingNudgeSentAt?: string
  retryResearchNudgeSentAt?: string
}
interface FounderRow { id: string; updated_at: string; data: FounderData }
interface NudgeTemplate { title: string; subject: string; bodyHtml: string }

function render(template: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{{${key}}}`, value), template)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok')

  try {
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE)
    const now = Date.now()
    const stuckFor = (updatedAt: string) => now - new Date(updatedAt).getTime()

    const [{ data: allFounders, error: fErr }, { data: templateRows, error: tErr }] = await Promise.all([
      admin.from('founders').select('id, updated_at, data'),
      admin.from('email_nudge_templates').select('id, data'),
    ])
    if (fErr) throw new Error(fErr.message)
    if (tErr) throw new Error(tErr.message)
    const founders = (allFounders ?? []).map(r => r as unknown as FounderRow)
    const templates = new Map<string, NudgeTemplate>((templateRows ?? []).map(r => [r.id as string, r.data as NudgeTemplate]))

    // Confirmed real: if the record-write below fails after a real nudge
    // just went out, nothing marks that founder as nudged for this
    // condition — the next daily run sees them as still due and sends the
    // exact same nudge again, repeating every day indefinitely until the
    // write happens to succeed.
    const unrecordedNudges: string[] = []
    async function sendNudge(founder: FounderRow, field: NudgeField, vars: Record<string, string>): Promise<boolean> {
      const template = templates.get(field)
      const email = founder.data.signupEmail
      if (!template || !email) return false
      const subject = render(template.subject, vars)
      const bodyHtml = render(template.bodyHtml, vars)
      const result = await sendEmail(email, subject, emailLayout('The Culo Village: Brisbane, Australia', bodyHtml), 'connect@culovillage.com')
      if (!result.ok) return false
      const { error } = await admin.from('founders').update({ data: { ...founder.data, [field]: new Date().toISOString() } }).eq('id', founder.id)
      if (error) unrecordedNudges.push(`${email} — ${field} (will likely re-send tomorrow)`)
      return true
    }

    const notified: Record<string, string[]> = { needsSetup: [], ready: [], importedNothing: [], publishUntouched: [], wentQuiet: [], bioMissing: [], retryResearch: [] }

    // 1. Needs setup, 24h+
    for (const f of founders) {
      if (f.data.onboardingStatus !== 'needs_setup' || f.data.needsSetupNudgeSentAt) continue
      if (stuckFor(f.updated_at) < 24 * HOUR) continue
      const name = f.data.name || 'there'
      // "Finish setting up" links to /join/setup, which needs an active
      // login — dead end for anyone who never actually finished the
      // "Set your password" step on /join/confirm (they're signed up with
      // an account but no password they know), with nothing here telling
      // them "Forgot password" is how to get back in. Confirmed real: at
      // least three real signups stuck exactly this way, never recovered
      // on their own. passwordSet is only ever false in that exact case.
      const passwordHelp = f.data.passwordSet === false
        ? `<p>Looks like you haven't set a password yet — <a href="https://www.culovillage.com/dashboard/forgot-password">use "Forgot password" here</a> to get back in and finish up.</p>`
        : ''
      if (await sendNudge(f, 'needsSetupNudgeSentAt', { name, passwordHelp })) notified.needsSetup.push(`${name} <${f.data.signupEmail}>`)
    }

    // 2. Ready to confirm, 24h+ (the original notify-stuck-onboarding condition)
    for (const f of founders) {
      if (f.data.onboardingStatus !== 'ready' || f.data.readyNudgeSentAt) continue
      if (stuckFor(f.updated_at) < 24 * HOUR) continue
      const name = f.data.name || 'there'
      const bio = f.data.bio?.trim()
      const bioBlock = bio ? `<div style="background:#F8F5F0;border-radius:12px;padding:16px 20px;margin:20px 0;"><p style="font-size:13px;color:#9CA3AF;text-transform:uppercase;letter-spacing:1px;margin:0 0 8px;">Your bio</p><p style="margin:0;white-space:pre-line;">${bio}</p></div>` : ''
      if (await sendNudge(f, 'readyNudgeSentAt', { name, bioBlock })) notified.ready.push(`${name} <${f.data.signupEmail}>`)
    }

    // 3. Confirmed, 48h+, zero imports
    const confirmedCandidates = founders.filter(f => f.data.onboardingStatus === 'confirmed' && !f.data.importNudgeSentAt && stuckFor(f.updated_at) >= 48 * HOUR)
    if (confirmedCandidates.length > 0) {
      const { data: importRows } = await admin.from('imported_content').select('founder_id').in('founder_id', confirmedCandidates.map(f => f.id))
      const hasImports = new Set((importRows ?? []).map(r => r.founder_id as string))
      for (const f of confirmedCandidates) {
        if (hasImports.has(f.id)) continue
        const name = f.data.name || 'there'
        if (await sendNudge(f, 'importNudgeSentAt', { name })) notified.importedNothing.push(`${name} <${f.data.signupEmail}>`)
      }
    }

    // 4. Has real ready-to-publish drafts, oldest one 72h+ old, zero published, not yet nudged
    const candidateIds = founders.filter(f => !f.data.publishNudgeSentAt).map(f => f.id)
    if (candidateIds.length > 0) {
      const [{ data: draftRows }, { data: storyRows }] = await Promise.all([
        admin.from('imported_content').select('founder_id, data').eq('data->>status', 'draft').in('founder_id', candidateIds),
        admin.from('stories').select('founder_id').in('founder_id', candidateIds).in('data->>status', ['published', 'featured']),
      ])
      const publishedFounders = new Set((storyRows ?? []).map(r => r.founder_id as string))
      const oldestDraftByFounder = new Map<string, number>()
      for (const row of draftRows ?? []) {
        const data = row.data as { title?: string; importedAt?: string }
        const title = data.title?.trim() ?? ''
        if (!title || /^Imported from /i.test(title)) continue // placeholder title, not a real candidate
        const importedAt = data.importedAt ? new Date(data.importedAt).getTime() : now
        const founderId = row.founder_id as string
        const existing = oldestDraftByFounder.get(founderId)
        if (existing === undefined || importedAt < existing) oldestDraftByFounder.set(founderId, importedAt)
      }
      for (const f of founders) {
        if (f.data.publishNudgeSentAt || publishedFounders.has(f.id)) continue
        const oldest = oldestDraftByFounder.get(f.id)
        if (oldest === undefined || now - oldest < 72 * HOUR) continue
        const name = f.data.name || 'there'
        if (await sendNudge(f, 'publishNudgeSentAt', { name })) notified.publishUntouched.push(`${name} <${f.data.signupEmail}>`)
      }
    }

    // 5. Published at least once, no import activity in 7 days+
    const reengageCandidateIds = founders.filter(f => !f.data.reengageNudgeSentAt).map(f => f.id)
    if (reengageCandidateIds.length > 0) {
      const [{ data: allImportRows }, { data: publishedRows }] = await Promise.all([
        admin.from('imported_content').select('founder_id, data').in('founder_id', reengageCandidateIds),
        admin.from('stories').select('founder_id').in('founder_id', reengageCandidateIds).in('data->>status', ['published', 'featured']),
      ])
      const publishedSet = new Set((publishedRows ?? []).map(r => r.founder_id as string))
      const latestImportByFounder = new Map<string, number>()
      for (const row of allImportRows ?? []) {
        const data = row.data as { importedAt?: string }
        if (!data.importedAt) continue
        const t = new Date(data.importedAt).getTime()
        const founderId = row.founder_id as string
        const existing = latestImportByFounder.get(founderId)
        if (existing === undefined || t > existing) latestImportByFounder.set(founderId, t)
      }
      for (const f of founders) {
        if (f.data.reengageNudgeSentAt || !publishedSet.has(f.id)) continue
        const latest = latestImportByFounder.get(f.id)
        if (latest !== undefined && now - latest < 7 * 24 * HOUR) continue
        const name = f.data.name || 'there'
        if (await sendNudge(f, 'reengageNudgeSentAt', { name })) notified.wentQuiet.push(`${name} <${f.data.signupEmail}>`)
      }
    }

    // 6. Research succeeded, no bio, 24h+
    for (const f of founders) {
      if (f.data.researchStatus !== 'done' || f.data.researchFoundNothing || f.data.bioMissingNudgeSentAt) continue
      if (f.data.bio?.trim()) continue
      if (stuckFor(f.updated_at) < 24 * HOUR) continue
      const name = f.data.name || 'there'
      if (await sendNudge(f, 'bioMissingNudgeSentAt', { name })) notified.bioMissing.push(`${name} <${f.data.signupEmail}>`)
    }

    // 7. Research found nothing, but imported_content exists now, no bio, 24h+
    const retryCandidates = founders.filter(f =>
      f.data.researchFoundNothing && !f.data.bio?.trim() && !f.data.retryResearchNudgeSentAt && stuckFor(f.updated_at) >= 24 * HOUR,
    )
    if (retryCandidates.length > 0) {
      const { data: importRows } = await admin.from('imported_content').select('founder_id').in('founder_id', retryCandidates.map(f => f.id))
      const hasImports = new Set((importRows ?? []).map(r => r.founder_id as string))
      for (const f of retryCandidates) {
        if (!hasImports.has(f.id)) continue
        const name = f.data.name || 'there'
        if (await sendNudge(f, 'retryResearchNudgeSentAt', { name })) notified.retryResearch.push(`${name} <${f.data.signupEmail}>`)
      }
    }

    const total = Object.values(notified).reduce((n, arr) => n + arr.length, 0)
    if (total > 0 || unrecordedNudges.length > 0) {
      const section = (title: string, list: string[]) => list.length > 0 ? `<p><strong>${title}</strong></p><ul>${list.map(n => `<li>${n}</li>`).join('')}</ul>` : ''
      const digestHtml = [
        section('Needs setup (24h+)', notified.needsSetup),
        section('Ready to confirm (24h+)', notified.ready),
        section('Imported nothing (48h+)', notified.importedNothing),
        section('Ready to publish, untouched (72h+)', notified.publishUntouched),
        section('Went quiet after publishing (7 days+)', notified.wentQuiet),
        section('Research succeeded, no bio (24h+)', notified.bioMissing),
        section('Imported content, research found nothing (24h+)', notified.retryResearch),
        section('Sent but not recorded — will likely re-send tomorrow', unrecordedNudges),
      ].join('')
      await sendEmail(STAFF_DIGEST_EMAIL, `${total} founder${total === 1 ? '' : 's'} nudged today`, emailLayout('Staff digest', digestHtml))
    }

    return new Response(JSON.stringify({ ok: true, notified: total, breakdown: Object.fromEntries(Object.entries(notified).map(([k, v]) => [k, v.length])) }), { headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    })
  }
})
