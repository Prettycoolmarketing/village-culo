// Sibling to convert-spreadsheet-to-vif, for raw messy text instead of a
// CSV — the common real case: staff pasting a Facebook comment thread (or
// similar) where dozens of people replied with their name, business and a
// website/Instagram/Facebook link, mixed in with "Reply", "Edited", OG-tag
// title duplication and comments from people with no business at all. This
// does the extraction server-side into Village Import Format JSON — same
// resulting shape as a hand-written VIF package (see
// src/types/villageImport.ts), so the frontend's existing
// parseVIF/validateVIF/importVIF pipeline runs on the output completely
// unchanged, this only replaces how the JSON gets made.
//
// Deploy: supabase functions deploy convert-text-to-vif --no-verify-jwt

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { requireAuth, unauthorizedResponse } from '../_shared/requireAuth.ts'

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
  rawText: string
  batchName?: string
}

const VIF_SCHEMA = `{
  "batchName": "string",
  "source": "other",
  "founders": [
    {
      "fullName": "string (required)",
      "headline": "string — a short one-line description of what they do, only if the text actually states it (e.g. 'Family photographer in South West Sydney')",
      "website": "url",
      "linkedinUrl": "url",
      "claimEmail": "a real contact email for this person, only if the pasted text actually states one — never invent or guess one from a name/domain",
      "youtubeUrl": "url",
      "instagramUrl": "url",
      "tiktokUrl": "url",
      "topics": ["string"],
      "industries": ["string"],
      "businesses": [{ "name": "string", "website": "url", "description": "string — only real stated detail, e.g. 'Low tox chopping boards and utensils, handmade, no dropshipping'" }],
      "notes": "string — fold in anything useful that doesn't map cleanly (e.g. 'said they lost their old Facebook account', a Facebook profile/page link with no other site)",
      "sourceLinks": ["url — any Facebook profile/page link or other link that doesn't fit a field above"]
    }
  ]
}`

const SYSTEM_PROMPT = `You extract real founder/business leads from raw, messy pasted text — most often a Facebook comment thread where people replied to a post with their name, business, and a website or social link, mixed in with UI noise (the word "Reply", "Edited", repeated page-title text pulled from link previews like "RUSTICDESIGNS.COM.AU" appearing two or three times in a row, timestamps, reaction counts).

RULES
One founder object per distinct real person who actually mentions a business, website, or social account of their own. A name alone with no business/link/description of what they do (e.g. someone just saying "yay so many! keep commenting everyone") is NOT a lead — skip it entirely, do not invent a business for them.
Clean up link-preview noise: when a URL/business name is repeated two or three times in a row in slightly different capitalisation (a link-preview artifact, e.g. "RusticDesigns\\nAustralian Made Chopping Boards...\\nRUSTICDESIGNS.COM.AU\\nAustralian Made Chopping Boards...\\nAustralian Made Chopping Boards..."), treat it as ONE real signal, not several — extract the business name and description once, not duplicated.
A bare Instagram/TikTok handle like "@example" or "www.instagram.com/example" becomes a full URL: "https://www.instagram.com/example/". Strip tracking query params like "?igshid=..." or "?dlrf=..." when the base handle is clear.
If the text states a real email address for someone (not a generic page/business inbox mentioned in passing about something else), put it in claimEmail — this is what lets that exact person auto-link to their profile the moment they sign up with that email, so it's worth capturing whenever it's actually there, not just the social links.
Also catch a handle mentioned WITHOUT an @ or URL when the platform is named right next to it — e.g. "my TikTok page, Msellie.brand" or "Instagram: janedoe_studio" both name a real handle, just without the usual punctuation. Build the actual platform URL from it the same way ("https://www.tiktok.com/@msellie.brand"). This matters: research can only directly verify a source it's given an exact link for — leaving a stated handle as plain text instead of a real URL means research has to guess-search for it instead, and can land on a completely different, wrong account with a similar-sounding name. Only do this when the text actually names both the platform and the handle together — never invent a handle that isn't explicitly stated.
Only include a field when the text actually states it. Never invent, guess or embellish a name, business name, location, or any detail not actually written. headline/businesses[].description must be built only from real stated text (a founder's own words in the comment), never a generic guess at what their business probably does.
If a name has only a Facebook profile/page link and nothing else, put that link in sourceLinks (not linkedinUrl/instagramUrl), and still extract them as a lead if they stated any real description of what they do.
If the same person appears to comment more than once in the thread, merge into one founder object rather than creating a duplicate.
fullName is the only required field — skip (do not fabricate) anyone with no usable name attached to real business/link content.
batchName: a short descriptive name from any context given (e.g. what the thread/post was about), or a sensible default like "Pasted leads — <N> found" if none given.
Never use a literal double-quote character (") anywhere inside a JSON string value, including when quoting a phrase from the pasted text (e.g. a business tagline in quotes). Use single quotes (') for that instead — this output is parsed as strict JSON and an unescaped double quote inside a string breaks the parser, silently failing the whole extraction.
Keep businesses[].description and notes BRIEF — a 1-2 sentence summary of the real substance, never a verbatim copy of a long elevator pitch or bio paragraph. On a large batch (many founders in one paste), reproducing every multi-paragraph pitch in full risks the whole response running out of room to finish before the JSON closes, which fails the entire extraction — condensing each one to its essential point keeps the output a predictable size regardless of how long the source text is, and a short summary is more useful for a leads list than a pasted essay anyway.

VIF SCHEMA
${VIF_SCHEMA}

Respond with ONLY the JSON object, no markdown fences, no commentary.`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  // Deployed with --no-verify-jwt; this is the function's own gate against
  // anonymous abuse of a paid AI call. Same fix as generate-blog.
  if (!(await requireAuth(req))) return unauthorizedResponse(CORS_HEADERS)

  try {
    const body = await req.json() as RequestBody
    if (!body?.rawText?.trim()) throw new Error('rawText is required')

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) throw new Error('AI conversion is not configured yet')

    const userContent = [
      body.batchName?.trim() ? `BATCH NAME: ${body.batchName.trim()}` : undefined,
      `PASTED TEXT (raw, messy — clean it up per the rules above):\n${body.rawText}`,
    ].filter(Boolean).join('\n\n')

    async function callAnthropic(): Promise<Response> {
      return fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey!,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-5',
          // Was 8000 — confirmed real, live failure on a 12-founder batch
          // with several long elevator pitches: the response ran out of
          // room before the JSON closed, which JSON.parse can't tell
          // apart from genuinely malformed output, and retrying hit the
          // exact same cutoff both times ("malformed twice in a row" on
          // every attempt for that input, not a random flake). Raised
          // well above what a normal batch needs; see stop_reason check
          // below for when even this isn't enough.
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userContent }],
        }),
      })
    }

    class TruncatedResponseError extends Error {}

    async function generateOnce(): Promise<unknown> {
      const res = await callAnthropic()
      if (!res.ok) {
        const errText = await res.text()
        throw new Error(`AI request failed (${res.status}): ${errText}`)
      }
      const data = await res.json()
      const textBlock = (data.content ?? []).find((b: { type: string }) => b.type === 'text')
      const raw = textBlock?.text?.trim()
      if (!raw) throw new Error('AI returned no text')
      // A real, distinguishable cause — the response was cut off because
      // it hit max_tokens, not because the model formatted badly.
      // Retrying this exact input would truncate at the same point again,
      // so this skips straight to a real, actionable error instead of
      // burning a second identical attempt.
      if (data.stop_reason === 'max_tokens') {
        throw new TruncatedResponseError('The AI ran out of room writing the response — this batch has too much text for one go. Try pasting a smaller group of people at a time.')
      }
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
      return JSON.parse(sanitizeJsonControlChars(cleaned))
    }

    // An unescaped double-quote inside a string value (the model quoting a
    // phrase from the pasted text despite the prompt rule against it)
    // breaks JSON.parse outright — confirmed real, live. One extra call is
    // cheap next to silently failing the whole extraction.
    let parsed: unknown
    try {
      parsed = await generateOnce()
    } catch (firstErr) {
      if (firstErr instanceof TruncatedResponseError) throw firstErr
      if (!(firstErr instanceof SyntaxError)) throw firstErr
      try {
        parsed = await generateOnce()
      } catch (secondErr) {
        if (secondErr instanceof TruncatedResponseError) throw secondErr
        if (secondErr instanceof SyntaxError) {
          throw new Error('The AI\'s response came back malformed twice in a row — please try again.')
        }
        throw secondErr
      }
    }

    return new Response(JSON.stringify({ vif: parsed }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
