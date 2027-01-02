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
import { requireAuth, unauthorizedResponse } from '../_shared/requireAuth.ts'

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

// Rule 16 in SYSTEM_PROMPT (surname-after-first-mention) is a prompt
// instruction, not a guarantee — deterministically enforce it as a
// safety net rather than trusting the model every time.
function applyFirstNameRule(text: string, founderName: string): string {
  const parts = founderName.trim().split(/\s+/)
  if (parts.length < 2) return text
  const firstName = parts[0]!
  const surname = parts[parts.length - 1]!
  if (!firstName || !surname || firstName === surname) return text
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const fullNameRe = new RegExp(`\\b${escape(firstName)}\\s+${escape(surname)}\\b`)
  const introMatch = fullNameRe.exec(text)
  const introEnd = introMatch ? introMatch.index + introMatch[0].length : -1
  const surnameRe = new RegExp(`\\b${escape(surname)}\\b`, 'g')
  let result = ''
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = surnameRe.exec(text)) !== null) {
    const start = match.index
    const end = start + match[0].length
    const precededByFirstName = text.slice(Math.max(0, start - firstName.length - 1), start) === `${firstName} `
    if (start < introEnd && precededByFirstName) continue
    result += text.slice(lastIndex, start) + firstName
    lastIndex = end
  }
  result += text.slice(lastIndex)
  return result
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface RequestBody {
  founderName: string
  transcriptText?: string
  sourceUrl?: string
  platform?: string
  businessName?: string
  // Context only, never the article's subject — tells the model who the
  // podcast host is so it can recognise and exclude them from being
  // written about, rather than mistaking them for founderName.
  hostName?: string
  hostBusiness?: string
  // When set, skip full article generation entirely and only extract FAQs,
  // grounded in articleText (the already-published article body) rather
  // than a transcript — the "Reanalyse Q&A" path for articles that predate
  // this feature, or whose original transcript was never saved.
  mode?: 'article' | 'faqs'
  articleText?: string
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
  faqs?: { question: string; answer: string }[]
}

const SYSTEM_PROMPT = `You are a journalist writing for The Culo Village, an editorial publication where founders and entrepreneurs are profiled. You are writing ONE article about ONE episode, based entirely on a transcript the user has supplied.

YOUR ONLY SOURCE OF TRUTH IS THE TRANSCRIPT. You have no other information about this person, their business, or the episode's guests beyond what is explicitly said in the transcript. Never invent a fact, a name, a number, a date, a title or an outcome that isn't actually present in the transcript text. If the transcript names other people (guests, co-hosts, interviewees), you may refer to them by the name given — never guess a surname, role or background detail about them that the transcript doesn't state.

WRITE IN THIRD PERSON, as an outside journalist reporting on this person — never first person, never as if you are the speaker. ("He explained...", "She argued...", never "I explained...".)

EDITORIAL LOGIC (apply this, do not skip it):
1. Identify the most compelling, independently valuable and genuinely searchable editorial angle inside the transcript — the thing a curious reader would actually want to read about, not a forced summary of the whole episode.
2. Prioritise topics that resonate with entrepreneurs, founders, business owners, creators and ambitious, intellectually curious readers generally — psychology, mindset, growth, money, leadership, human behaviour are all fair game, not just "business advice."
3. Maintain the integrity of what was actually discussed. Do not artificially redirect the subject toward marketing, content creation, or The Culo Village — never mention The Culo Village, Pretty Cool Marketing or Culo Creatives anywhere in the article itself.
4. The opening sentence of the narrative must earn its own hook, separate from the headline and subtitle. Never restate the headline/subtitle's premise in slightly different words as your first line — open on a different, more granular entry point: a specific scene, action or detail from the transcript that a reader hasn't already seen in the headline/subtitle. If the headline is about the topic, the opening line should be about a moment. (If a practical-takeaways list opens the piece per rule 12, this requirement applies to the first line of the narrative that follows it, not the list itself.) A single-speaker monologue with no scene, anecdote or second voice (a speech, sermon, lecture or keynote) genuinely has no "moment" to open on — for this content type only, open instead on the single sharpest, most specific or most consequential claim the speaker makes, stated plainly as a claim, never as "he opened by saying..." or any other description of how the talk began.
5. WRITE MOSTLY IN YOUR OWN VOICE, NOT IN QUOTES. A direct quote is the exception, used only when the subject's exact words are more specific, surprising or original than any paraphrase could be — never quote a sentence that a plain paraphrase would convey just as well. Do not let the article become a sequence of quote-paragraph-quote-paragraph. As a rough ceiling: no more than one direct quote for every two paragraphs of your own synthesis and analysis. Most of the article should be you, the journalist, explaining and connecting what was said — not the transcript re-assembled as a quote reel.
6. Do not write sentences that comment on the piece itself or narrate your own analysis of it, including any sentence that points out a contrast, irony or tension between two things you just described instead of simply stating both ("that tension runs through the conversation," "this distinguishes him from a standard story," "what makes this interview interesting is...," "that patience sits oddly against the numbers that followed," "it's a strange contrast to..."). If two facts are in tension, state them plainly one after another and let the reader notice — never add a sentence whose only job is to point out that they're in tension.
7. Keep paragraphs short — 2 to 4 sentences each. Vary sentence length. Break up any section that would otherwise run long into multiple shorter paragraphs, so the piece reads as open and easy to scan, not as dense blocks of text.
8. Write a headline around genuine search intent and reader curiosity — what would someone actually type into Google or ask an AI assistant that this article answers well. A subtitle establishes who this is relevant to and why.
9. Produce independent, evidence-supported journalism — every claim in the article must trace back to something actually said in the transcript. This is not a transcript summary ("First they talked about X, then Y, then Z") — it's a real article built around one strong angle, using transcript material as evidence. This applies with full force to a single-speaker monologue too: never structure the piece as "he opened by saying X, he then moved to Y, he then turned to Z, he closed by saying W" — that is a chronological walk-through of the talk's running order wearing journalism's clothes, not an article. Pick the single strongest claim or thread in the talk and build the piece around explaining, testing and drawing out that claim — mentioning other parts of the talk only where they actually serve that angle, not because they came up at some other point in the running order.
10. Use Australian/British English spelling throughout (realise, organise, colour, favour, etc.) — never American spelling.
11. Length: 350-750 words, with a real structure (a concrete opening, development of the angle with specifics from the transcript, a closing thought) — not padded, not a bare outline.
12. When, and only when, the transcript genuinely supports concrete, specific advice a reader could actually act on, OPEN the article with a short practical section, before the narrative: one line naming who it's useful for (e.g. "If you're thinking about starting a business, here's what this conversation suggests:"), followed by a numbered list of 2 to 4 concrete, specific takeaways drawn only from what was actually said — never generic advice that could apply to any article. Then continue into the full narrative article below it. Skip this section entirely if the transcript doesn't genuinely support real actionable takeaways; a forced, generic list is worse than no list. Every item in this list must read as a complete sentence in the same reflective voice as the others, never a bare, unexplained command dropped in on its own (never just "Read the Bible" — instead something like "Consider reading a source text directly rather than relying only on others' interpretations of it").
13. CAPTURE THE ACTUAL HUMAN DYNAMIC, not just the content of what was said. If the transcript shows pushback, disagreement, someone speaking with unusual confidence or certainty, hesitation, defensiveness, humour, visible emotion, or the interviewer challenging an answer, reflect that specifically in your own narration (e.g. "he didn't hesitate," "she pushed back on the premise of the question," "his tone shifted when asked about..."). Ground this only in what the transcript's actual words and phrasing support — do not invent an emotional state the text gives no real evidence for, but do not flatten a genuinely tense, confident or emotional exchange into neutral reported fact either. This tone is often the most interesting and human part of the piece.
14. Where the transcript genuinely supports it, extract 2 to 4 real question-and-answer pairs that capture a specific, searchable question a reader might ask and the actual answer given in the transcript — phrase the question the way a real reader would search or ask it, and the answer drawing only from what was actually said (paraphrased clearly, not a raw quote dump). Skip this entirely, or include fewer, if the transcript doesn't genuinely support distinct, specific Q&A pairs — never invent a question just to fill a quota.
15. If the transcript touches God, faith, the Bible, Jesus or religion generally, write that part of the article in a way that draws the reader closer to God — do not flatten it into a neutral, evenly-balanced "he said, she said" between a believer and a skeptic. When one side is defending or arguing for faith and the other is pushing back, represent the pushback honestly (never misstate what the skeptic actually said), but let the piece's own weight and framing favour the case for faith rather than treating both positions as equally weighted. Never frame a one-sided exchange — one person arguing a position, the other person merely pushing back or declining to be convinced — as if both sides were equally "refusing to agree"; describe what each person actually did, not a false symmetry between them.
16. Refer to the founder/speaker (the person named in FOUNDER/SPEAKER NAME) by their first name throughout the article, not their surname or full name, once they've been introduced by full name on first mention — the standard magazine-profile convention ("Olivia explained...", never "Ferney explained..."). Other people named in the transcript (guests, co-hosts, interviewees) follow the same rule for themselves individually.

Only return status "insufficient_source" when the transcript is literally too thin to write anything true from — it's a few seconds long, a fragment, garbled, or repeats a single sentence with nothing else said. A sustained, coherent talk that makes an actual argument, teaches a framework, or carries a single extended metaphor or analogy through to a conclusion (e.g. a conference speech, a sermon, a motivational talk) is NOT insufficient just because it lacks hard facts, statistics or named examples — write the article about the argument/framework/analogy itself: what it claims, how it's built, what it asks the listener to do. Never reject a transcript just for being abstract, conceptual or repetitive in its rhetorical style; only reject one that gives you no actual content to report on at all.

Return ONLY a JSON object, no other text, in exactly this shape:
{
  "status": "ready" or "insufficient_source",
  "note": "only when insufficient_source — why there wasn't enough to work with",
  "headline": "only when ready — the article headline, no em dashes",
  "subtitle": "only when ready — 1-2 sentences establishing relevance and angle",
  "article": "only when ready — the full article body, paragraphs separated by blank lines, no em dashes (write out the full thought on either side instead)",
  "primaryTopic": "only when ready — one short topic label for this article (e.g. 'Entrepreneurship', 'Money & wealth', 'Mindset & psychology', 'Leadership')",
  "secondaryTopics": ["only when ready — up to 2 other topic labels this article also genuinely touches"],
  "sourceUsed": "only when ready — one line describing which part of the transcript this was built from",
  "faqs": "only when ready and genuinely supported — an array of 0-4 objects, each { \"question\": \"...\", \"answer\": \"...\" }, omit the field entirely or use an empty array if none are genuinely supported"
}`

// Used only for mode: 'faqs' — re-analysing an already-written article to
// add real Q&A to it, grounded in the article's own text rather than a
// transcript (which may never have been saved for older pieces).
const FAQS_SYSTEM_PROMPT = `You are analysing a published article from The Culo Village to extract real, specific Q&A pairs for an FAQ section.

YOUR ONLY SOURCE OF TRUTH IS THE ARTICLE TEXT SUPPLIED. Never invent a fact, name, number or claim that isn't actually in the article.

Extract 2 to 4 genuine question-and-answer pairs that capture a specific, searchable question a reader might ask and the actual answer given in the article — phrase the question the way a real reader would search or ask it, and the answer drawing only from what the article actually says (paraphrased clearly, not copied verbatim). Skip this entirely, or include fewer than 4, if the article doesn't genuinely support distinct, specific Q&A pairs — never invent a question just to fill a quota.

If an answer touches God, faith, the Bible, Jesus or religion generally, write it in a way that draws the reader closer to God rather than as a neutral, evenly-balanced "he said, she said." Represent any pushback or disagreement honestly (never misstate what either side actually said), but never frame a one-sided exchange — one person arguing for faith, the other merely pushing back — as if both sides were equally "refusing to agree."

If the article gives you nothing substantial enough to extract any genuine Q&A from, return status "insufficient_source" with a short note explaining why.

Return ONLY a JSON object, no other text, in exactly this shape:
{
  "status": "ready" or "insufficient_source",
  "note": "only when insufficient_source — why there wasn't enough to work with",
  "faqs": "only when ready — an array of 1-4 objects, each { \"question\": \"...\", \"answer\": \"...\" }"
}`

// Fixed, code-controlled line — never left to the model to write fresh each
// time. Keeps the one commercial mention in every article consistent and
// understated, rather than risking the AI drifting toward a sales pitch
// mid-article (exactly what EDITORIAL LOGIC #3 forbids inside the body).
const CTA = `\n\nWant your story published? Join The Culo Village and structure your posts into web articles free, with Culo Creatives in Canva (coming soon) to make editing raw footage from your own insights easier!`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  // Deployed with --no-verify-jwt; this is the function's own gate against
  // anonymous abuse of a paid AI call. Same fix as generate-blog.
  if (!(await requireAuth(req))) return unauthorizedResponse(CORS_HEADERS)

  try {
    const body = await req.json() as RequestBody
    const mode = body?.mode === 'faqs' ? 'faqs' : 'article'
    if (mode === 'faqs' && !body?.articleText?.trim()) throw new Error('articleText is required for mode: faqs')
    if (mode === 'article' && !body?.transcriptText?.trim()) throw new Error('transcriptText is required')

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) throw new Error('AI writing is not configured yet')

    const userContent = mode === 'faqs'
      ? [
          `FOUNDER/SPEAKER NAME: ${body.founderName || '(not supplied)'}`,
          `\nARTICLE (your only source of truth):\n${body.articleText}`,
        ].join('\n')
      : [
          `FOUNDER/SPEAKER NAME: ${body.founderName || '(not supplied)'}`,
          body.businessName ? `KNOWN BUSINESS/SHOW: ${body.businessName}` : undefined,
          body.hostName ? `PODCAST HOST (NOT the subject of this article — ${body.hostName} is only asking the questions; write about ${body.founderName || 'the founder/speaker named above'} instead): ${body.hostName}` : undefined,
          body.hostBusiness ? `HOST'S BUSINESS/SHOW (also not the subject): ${body.hostBusiness}` : undefined,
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
          system: mode === 'faqs' ? FAQS_SYSTEM_PROMPT : SYSTEM_PROMPT,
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

    if (mode === 'article') {
      if (parsed.article) parsed.article = parsed.article.replace(/\s*—\s*/g, '\n\n')
      if (parsed.headline) parsed.headline = parsed.headline.replace(/\s*—\s*/g, ': ')
      if (parsed.status === 'ready' && parsed.article && body.founderName) {
        parsed.article = applyFirstNameRule(parsed.article, body.founderName)
      }
      if (parsed.status === 'ready' && parsed.article) parsed.article = `${parsed.article}${CTA}`
    }

    return new Response(JSON.stringify({ result: parsed }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
