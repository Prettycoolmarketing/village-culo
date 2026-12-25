// Turns a staff-pasted episode transcript into one third-person article
// about the person speaking — the same "CULO reporting on them" voice as
// the existing profile_bio/source_article writers, but for a curated,
// often-unclaimed founder (e.g. a podcast host/guest with no personal Voice
// Brief and no completed Stage 1 web-research ledger) whose only real
// source material is the transcript itself.
//
// Deliberately NOT generate-search-answer (hardcoded to Shakas's own
// marketing/Culo Village topic bank) and NOT generate-blog (requires a
// personal voiceBrief, writes strictly first person). This is the missing
// third path: third person, grounded ONLY in the transcript text actually
// supplied, no web research, no forced commercial angle.
//
// Editorial logic follows the brief given for this feature: identify the
// most compelling, independently valuable, genuinely searchable angle in
// the transcript; open from something concrete the speaker actually said
// (a quote, moment, or anecdote), not a generic recap ("In this episode,
// X discusses..."); never manufacture relevance to The Culo Village,
// Pretty Cool Marketing or marketing/content-creation topics where none
// exists in the source; name other people only when the transcript itself
// names them, never invent who they are.
//
// Deploy: supabase functions deploy generate-transcript-article --no-verify-jwt

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'

// Same fix as generate-search-answer/generate-blog: Claude's JSON mode
// reliably emits real newlines inside string values, which JSON.parse
// rejects outright as "Bad control character in string literal."
function sanitizeJsonControlChars(input: string): string {
  let result = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!
    if (!inString) {
      if (ch === '"') inString = true
      result += ch
      continue
    }
    if (escaped) { result += ch; escaped = false; continue }
    if (ch === '\\') { result += ch; escaped = true; continue }
    if (ch === '"') { inString = false; result += ch; continue }
    if (ch === '\n') { result += '\\n'; continue }
    if (ch === '\r') { result += '\\r'; continue }
    if (ch === '\t') { result += '\\t'; continue }
    result += ch
  }
  return result
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface RequestBody {
  founderName: string
  transcriptText: string
  sourceUrl?: string
  platform?: string
  businessName?: string
}

interface GeneratedTranscriptArticle {
  status: 'ready' | 'insufficient_source'
  note?: string
  headline?: string
  subtitle?: string
  article?: string
  primaryTopic?: string
  secondaryTopics?: string[]
  sourceUsed?: string
}

const SYSTEM_PROMPT = `You are a journalist writing for The Culo Village, an editorial publication where founders and entrepreneurs are profiled. You are writing ONE article about ONE episode, based entirely on a transcript the user has supplied.

YOUR ONLY SOURCE OF TRUTH IS THE TRANSCRIPT. You have no other information about this person, their business, or the episode's guests beyond what is explicitly said in the transcript. Never invent a fact, a name, a number, a date, a title or an outcome that isn't actually present in the transcript text. If the transcript names other people (guests, co-hosts, interviewees), you may refer to them by the name given — never guess a surname, role or background detail about them that the transcript doesn't state.

WRITE IN THIRD PERSON, as an outside journalist reporting on this person — never first person, never as if you are the speaker. ("He explained...", "She argued...", never "I explained...".)

EDITORIAL LOGIC (apply this, do not skip it):
1. Identify the most compelling, independently valuable and genuinely searchable editorial angle inside the transcript — the thing a curious reader would actually want to read about, not a forced summary of the whole episode.
2. Prioritise topics that resonate with entrepreneurs, founders, business owners, creators and ambitious, intellectually curious readers generally — psychology, mindset, growth, money, leadership, human behaviour are all fair game, not just "business advice."
3. Maintain the integrity of what was actually discussed. Do not artificially redirect the subject toward marketing, content creation, or The Culo Village. Do not mention The Culo Village, Pretty Cool Marketing or Culo Creatives at all unless the transcript itself is genuinely about publishing/content/marketing — never bolt on a generic closing pitch.
4. Open the article with something concrete and specific from the transcript — a real quote, a real moment, a real anecdote — not a generic scene-setting recap ("In this episode, X discusses..."). Earn the reader's attention with the actual content, the way a real profile piece would.
5. Write a headline around genuine search intent and reader curiosity — what would someone actually type into Google or ask an AI assistant that this article answers well. A subtitle establishes who this is relevant to and why.
6. Produce independent, evidence-supported journalism — every claim in the article must trace back to something actually said in the transcript. This is not a transcript summary ("First they talked about X, then Y, then Z") — it's a real article built around one strong angle, using transcript material as evidence.
7. Length: 350-700 words, with a real structure (a concrete opening, development of the angle with specifics from the transcript, a closing thought) — not padded, not a bare outline.

If the transcript genuinely gives you nothing substantial enough to build a real article from (too short, too generic, no real content), return status "insufficient_source" with a note explaining why, rather than padding out something thin.

Return ONLY a JSON object, no other text, in exactly this shape:
{
  "status": "ready" or "insufficient_source",
  "note": "only when insufficient_source — why there wasn't enough to work with",
  "headline": "only when ready — the article headline, no em dashes",
  "subtitle": "only when ready — 1-2 sentences establishing relevance and angle",
  "article": "only when ready — the full article body, paragraphs separated by blank lines, no em dashes (write out the full thought on either side instead)",
  "primaryTopic": "only when ready — one short topic label for this article (e.g. 'Entrepreneurship', 'Money & wealth', 'Mindset & psychology', 'Leadership')",
  "secondaryTopics": ["only when ready — up to 2 other topic labels this article also genuinely touches"],
  "sourceUsed": "only when ready — one line describing which part of the transcript this was built from"
}`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  try {
    const body = await req.json() as RequestBody
    if (!body?.transcriptText?.trim()) throw new Error('transcriptText is required')

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) throw new Error('AI writing is not configured yet')

    const userContent = [
      `FOUNDER/SPEAKER NAME: ${body.founderName || '(not supplied)'}`,
      body.businessName ? `KNOWN BUSINESS/SHOW: ${body.businessName}` : undefined,
      body.platform ? `SOURCE PLATFORM: ${body.platform}` : undefined,
      body.sourceUrl ? `SOURCE URL: ${body.sourceUrl}` : undefined,
      `\nTRANSCRIPT (your only source of truth):\n${body.transcriptText}`,
    ].filter(Boolean).join('\n')

    async function callAnthropic(): Promise<Response> {
      return fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-5',
          max_tokens: 6000,
          thinking: { type: 'adaptive' },
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userContent }],
        }),
      })
    }

    async function generateOnce(): Promise<GeneratedTranscriptArticle> {
      const res = await callAnthropic()
      if (!res.ok) {
        const errText = await res.text()
        throw new Error(`AI request failed (${res.status}): ${errText}`)
      }
      const data = await res.json()
      const textBlock = (data.content ?? []).find((b: { type: string }) => b.type === 'text')
      const raw = textBlock?.text?.trim()
      if (!raw) throw new Error('AI returned no text')
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
      return JSON.parse(sanitizeJsonControlChars(cleaned)) as GeneratedTranscriptArticle
    }

    let parsed: GeneratedTranscriptArticle
    try {
      parsed = await generateOnce()
    } catch (firstErr) {
      if (!(firstErr instanceof SyntaxError)) throw firstErr
      try {
        parsed = await generateOnce()
      } catch (secondErr) {
        if (secondErr instanceof SyntaxError) {
          throw new Error('The AI\'s response came back malformed twice in a row — please try again.')
        }
        throw secondErr
      }
    }

    if (parsed.article) parsed.article = parsed.article.replace(/\s*—\s*/g, '\n\n')
    if (parsed.headline) parsed.headline = parsed.headline.replace(/\s*—\s*/g, ': ')

    return new Response(JSON.stringify({ result: parsed }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
