import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { getFounder, updateFounder } from './founders'
import { importedContentService } from './importedContent'
import { getBusinesses } from './businesses'
import type { EvidenceLedger } from '../types/editorialEngine'

// supabase-js's own FunctionsHttpError.message is a useless, generic "Edge
// Function returned a non-2xx status code" — it never reads the actual
// response body, which is where the real reason (a thrown Error's message)
// actually lives. Same fix already applied in services/canva.ts and
// services/blogWriter.ts; this file had the same problem, surfacing only
// the generic message every time editorial-research's own catch block
// returned a real, specific {error} body.
async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.text === 'function') {
      try {
        const raw = (await ctx.text()).slice(0, 400)
        try {
          const parsed = JSON.parse(raw) as { message?: string; error?: string }
          return parsed.message || parsed.error || raw
        } catch {
          return raw
        }
      } catch { /* ignore, fall through */ }
    }
  }
  return error instanceof Error ? error.message : fallback
}

// Stage 1 (Researcher). A founder's own imported content items are the
// natural place to start — real links (article/YouTube/podcast/product)
// already curated — but they're never a requirement: a founder curated
// from a spreadsheet with no links yet still gets researched from their
// name and whatever identifying info exists (bio, business, location,
// industry). That spreadsheet data is there to help find the right
// person, not to gate whether research runs at all — see identityHints
// below, and the same "unverified lead, not a fact" discipline that
// already applies to existingBio.
export interface ResearchResult {
  success: boolean
  ledger?: EvidenceLedger
  error?: string
}

export async function runFounderResearch(founderId: string): Promise<ResearchResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Research requires a configured Supabase project.' }
  }
  const founder = getFounder(founderId)
  if (!founder) return { success: false, error: 'Founder not found.' }

  const items = importedContentService.getAll({ founderId })
  const importedSources = items
    .filter(i => i.originalUrl)
    .map(i => ({
      importedContentId: i.id,
      url: i.originalUrl,
      sourceType: i.sourcePlatform === 'youtube' ? 'youtube' as const
        : i.sourcePlatform === 'podcast' ? 'podcast' as const
        : i.sourcePlatform === 'website' ? 'website' as const
        : 'other' as const,
    }))

  // A founder's own stored social/profile links (set by a curator reading
  // them off a comment/DM, or by import) are a real, checkable address —
  // not just a name-matching hint. Without handing these over as sources,
  // a lead with no imported articles/videos gives the Researcher nothing
  // to verify against, so it falls back to a blind name search and can
  // land on a same-named stranger (confirmed real: Eleanor Lackey's TikTok
  // handle, set directly on her record, was ignored and research found
  // unrelated ZoomInfo/Virginia Tech people instead).
  const profileSources = ([
    ['website', founder.website],
    ['youtube', founder.youtube],
    ['podcast', founder.podcast],
    ['other', founder.instagram],
    ['other', founder.tiktok],
    ['other', founder.linkedin],
  ] as const)
    .filter(([, url]) => url?.trim())
    .map(([sourceType, url]) => ({ url: url!.trim(), sourceType }))

  const sources = [...importedSources, ...profileSources]

  const business = getBusinesses({ founderId })[0]
  const identityHints = [
    business ? `Runs ${business.name}${business.description ? ` (${business.description})` : ''}` : undefined,
    founder.industry?.name ? `Industry: ${founder.industry.name}` : undefined,
    founder.location?.name ? `Based in ${founder.location.name}, ${founder.location.state}` : undefined,
    // Whatever's already sitting in the Bio field — real, if a founder
    // wrote it themselves before clicking Run research (self-serve
    // onboarding, or hand-filled in Edit), not the generic CULO template a
    // curated import starts with. Either way it can only help narrow down
    // which same-named person this actually is; never used as a source to
    // verify against, just a hint same as the others here.
    founder.bio?.trim() ? `Existing bio on file: ${founder.bio.trim()}` : undefined,
    // A village-curated founder's real original bio, key facts and other
    // pre-compiled detail lives here (see buildSupplementaryNotes in
    // villageImport.ts) — founder.bio itself is only ever the short
    // CULO-voiced template, not what the curator actually gathered. Without
    // this, the Researcher started from almost nothing for a curated
    // founder and had to rediscover from web search alone everything
    // already handed to it at import time, often finding less.
    founder.claimNotes?.trim() ? `Curator-provided background: ${founder.claimNotes.trim()}` : undefined,
  ].filter(Boolean).join('. ')

  await updateFounder({ ...founder, researchStatus: 'researching', researchRequestedAt: new Date().toISOString() })

  // Everything from here on is wrapped — researchStatus was just set to
  // 'researching' above, and that's a DB write, not local state. If the
  // invoke call below throws instead of returning a clean {error} (which
  // happens when the request gets aborted — closing the tab or navigating
  // away mid-research, a real thing staff do while a run takes a while),
  // nothing without this catch would ever reset it. The founder was left
  // permanently stuck showing "Researching…" with the button disabled on
  // every future page load, for anyone who'd ever navigated away mid-run —
  // this is "the research button isn't working," confirmed.
  try {
    const { data, error } = await supabase.functions.invoke<{ ledger?: EvidenceLedger; error?: string }>(
      'editorial-research',
      {
        body: {
          founderId,
          founderName: founder.name,
          existingBio: founder.bio,
          identityHints: identityHints || undefined,
          sources,
        },
      },
    )

    if (error || data?.error || !data?.ledger) {
      const message = data?.error || (error ? await functionErrorMessage(error, 'Research failed.') : 'Research failed.')
      await updateFounder({ ...founder, researchStatus: 'failed' })
      return { success: false, error: message }
    }

    // Only ever fills in a platform the founder doesn't already have a
    // value for — never overwrites something already there, whether
    // that's a real claimed founder's own entry or an earlier research
    // run's own find.
    const verified = data.ledger.verified_profiles
    const profileFields = {
      linkedin: founder.linkedin || verified?.linkedin,
      instagram: founder.instagram || verified?.instagram,
      youtube: founder.youtube || verified?.youtube,
      tiktok: founder.tiktok || verified?.tiktok,
      podcast: founder.podcast || verified?.podcast,
      website: founder.website || verified?.website,
    }

    await updateFounder({
      ...founder,
      ...profileFields,
      researchStatus: 'done',
      researchCompletedAt: new Date().toISOString(),
      evidenceLedger: data.ledger,
    })

    return { success: true, ledger: data.ledger }
  } catch (err) {
    await updateFounder({ ...founder, researchStatus: 'failed' })
    return { success: false, error: err instanceof Error ? err.message : 'Research failed.' }
  }
}
