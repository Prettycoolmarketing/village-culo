import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { normalizeBlogSpacing } from '../utils/blogFormatting'

// supabase-js's own FunctionsHttpError.message is a useless, generic "Edge
// Function returned a non-2xx status code" — it never reads the actual
// response body, which is where the real reason (a thrown Error's message,
// or a platform-level failure like a compute timeout) actually lives. Same
// fix already applied to services/canva.ts's canvaFunctionError; every AI
// call in this file had the same generic-message problem.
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

export interface GeneratedBlog {
  status: 'ready' | 'insufficient_source'
  note?: string
  // Editorial ledger — see generate-blog's FRAMEWORK_PROMPT for the exact
  // rules governing each field.
  generationType?: 'source_led' | 'insight_led'
  insightConfidence?: 'A' | 'B' | 'C'
  insightSource?: string
  factSources?: string[]
  primaryQuestion?: string
  decision?: 'full_story' | 'short_story' | 'insight_support'
  possibleGroupHint?: string
  articleShape?: 'story_led' | 'expertise_led' | 'insight_led' | 'question_led' | 'current_reflection_led' | 'personal'
  title?: string
  blog?: string
  subtitle?: string
  insight?: string
  topics?: string[]
  questions?: string[]
}

interface GenerateBlogInput {
  voiceBrief: string
  founderName: string
  caption?: string
  transcript?: string
  platform: string
  kind?: string
  // Used when caption/transcript are thin — see generate-blog's own notes on
  // when it actually fetches and attaches these as vision input.
  imageUrls?: string[]
  postedAt?: string
  // Separate from voiceBrief: the founder's own source-checked bank of what
  // they actually believe/know/can teach. Only ever allowed to supply a
  // lesson when the source material is too thin to carry one on its own —
  // never used to invent what a thin caption/video was actually about.
  insightBrief?: string
  // Rolling window (last ~8) of pieces already generated earlier in this
  // same batch — the caller accumulates this from each call's own
  // response as a bulk loop runs. Without it, every call is fully
  // independent and "be distinct" is an unenforceable instruction; see
  // generate-blog's FRAMEWORK_PROMPT for how it's actually used.
  recentAngles?: {
    title?: string
    articleShape?: string
    generationType?: string
    insightSource?: string
    primaryQuestion?: string
  }[]
}

export async function generateBlogFromVoiceBrief(input: GenerateBlogInput): Promise<{ blog?: GeneratedBlog; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ blog?: GeneratedBlog; error?: string }>('generate-blog', { body: input })
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.blog) return { error: 'AI returned nothing usable' }
  const blog = data.blog.blog ? { ...data.blog, blog: normalizeBlogSpacing(data.blog.blog) } : data.blog
  return { blog }
}

export interface GeneratedSearchAnswer {
  status: 'ready' | 'insufficient_source' | 'no_unused_question'
  note?: string
  primaryQuestion?: string
  relatedQuestions?: string[]
  headline?: string
  article?: string
  seoTitle?: string
  seoDescription?: string
  slug?: string
  primaryTopic?: string
  secondaryTopics?: string[]
  sourceUsed?: string
  culoRelevant?: boolean
  // One sentence naming the article's actual underlying argument — see
  // Founder.usedArticleThemes. Distinct from primaryQuestion: two different
  // questions can still land on the same real claim.
  coreArgument?: string
}

// Turns one of Shakas's own clips/transcripts into a standalone
// search-answer article — see generate-search-answer's own prompt for the
// exact logic. Shakas-only / CAPO-only feature (gated at the call site),
// not a general founder tool. usedQuestions is every primaryQuestion a
// past run already produced for this founder (Founder.usedSearchQuestions)
// — the rotation logic itself lives in the prompt, but sending this list is
// what makes "never repeat" actually enforceable rather than hopeful.
// usedThemes is the same idea for the actual argument made (Founder.
// usedArticleThemes), catching a repeat that dodges usedQuestions by
// answering a different question with the same underlying claim.
export async function generateSearchAnswerArticle(input: {
  founderName: string
  sourceText: string
  platform?: string
  voiceBrief?: string
  insightBrief?: string
  usedQuestions?: string[]
  usedThemes?: string[]
}): Promise<{ result?: GeneratedSearchAnswer; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ result?: GeneratedSearchAnswer; error?: string }>(
    'generate-search-answer', { body: input },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.result) return { error: 'AI returned nothing usable' }
  return { result: data.result }
}

export interface GeneratedAudienceAnswer {
  status: 'ready' | 'insufficient_source'
  note?: string
  primaryQuestion?: string
  relatedQuestions?: string[]
  headline?: string
  article?: string
  seoTitle?: string
  seoDescription?: string
  slug?: string
  sourceUsed?: string
  businessRelevant?: boolean
  coreArgument?: string
}

// Sibling to generateSearchAnswerArticle, but answers a real question the
// FOUNDER'S OWN target audience would search, instead of CULO's fixed Topic
// Bank — see generate-audience-answer's own prompt. Built because
// generate-search-answer structurally can't produce anything for a founder
// whose content has nothing to do with CULO/personal branding (confirmed
// real: a parenting-app founder's birthday post always failed its "connects
// to a Topic Bank question" check). Requires a real business with a real
// targetAudience set — without one there's no actual audience to write for.
export async function generateAudienceAnswerArticle(input: {
  founderName: string
  sourceText: string
  platform?: string
  voiceBrief?: string
  insightBrief?: string
  businessName: string
  businessDescription?: string
  targetAudience?: string
  businessWebsite?: string
  usedQuestions?: string[]
  usedThemes?: string[]
}): Promise<{ result?: GeneratedAudienceAnswer; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ result?: GeneratedAudienceAnswer; error?: string }>(
    'generate-audience-answer', { body: input },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.result) return { error: 'AI returned nothing usable' }
  return { result: data.result }
}

export interface GeneratedBio {
  status: 'ready' | 'insufficient_source'
  note?: string
  bio?: string
  seoTitle?: string
}

interface GenerateBioInput {
  voiceBrief: string
  founderName: string
  insightBrief?: string
  existingBio?: string
}

// Writes the founder's public Bio (and, if there's a genuinely distinct
// hook, an SEO Title) straight from their Voice & Brand Brief — see
// generate-bio's own notes for the same honesty rule generate-blog follows:
// only what the brief actually states, never a plausible-sounding filler
// bio when the brief is too thin.
export async function generateBioFromVoiceBrief(input: GenerateBioInput): Promise<{ bio?: GeneratedBio; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ bio?: GeneratedBio; error?: string }>('generate-bio', { body: input })
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.bio) return { error: 'AI returned nothing usable' }
  return { bio: data.bio }
}

// Pulls the plain-text profile fields a founder's Voice & Brand Brief can
// answer (business name/tagline/description, target audience, city, topics)
// — same honesty rule as generate-bio. Fields it can't answer are omitted.
export interface ExtractedProfileFields {
  businessName?: string
  businessTagline?: string
  businessDescription?: string
  targetAudience?: string
  city?: string
  topics?: string[]
}
export async function extractProfileFromVoiceBrief(input: {
  voiceBrief: string
  founderName?: string
  current?: Record<string, unknown>
}): Promise<{ fields?: ExtractedProfileFields; note?: string; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ fields?: ExtractedProfileFields; note?: string; error?: string }>(
    'extract-profile', { body: input },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  return { fields: data?.fields, note: data?.note }
}

export interface VoiceBriefInterviewMessage {
  role: 'user' | 'assistant'
  content: string
}

interface VoiceBriefInterviewTurn {
  done: boolean
  message: string
  brief?: string
}

// Runs one turn of the in-app Voice Brief interview (see VoiceBriefInterview.tsx)
// — for a founder with no existing brief and nothing to hand to an outside AI to
// mine. Send the whole conversation so far; get back either the next question
// or, once there's enough material, the finished brief.
export async function runVoiceBriefInterviewTurn(input: {
  founderName?: string
  messages: VoiceBriefInterviewMessage[]
}): Promise<{ turn?: VoiceBriefInterviewTurn; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<VoiceBriefInterviewTurn & { error?: string }>('voice-brief-interview', { body: input })
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.message) return { error: 'AI returned nothing usable' }
  return { turn: data }
}

// The prompt a founder can hand to any AI (ChatGPT, Claude, whatever they
// already use) to help them actually write their own Voice & Brand Brief,
// rather than staring at a blank textarea. This is a full extraction prompt
// (not a short interview) — it asks the AI to mine existing chats/drafts/
// messages first and only interview the founder on genuine gaps at the end,
// producing a STORY_VOICE_AND_INSIGHT_PROFILE.md they bring back here.
export const VOICE_BRIEF_INTERVIEW_PROMPT = `# MASTER PROMPT: Extract My Story, Voice, Insights and Education

## Purpose

Create a permanent markdown reference file called:

\`STORY_VOICE_AND_INSIGHT_PROFILE.md\`

This document will become the source of truth for writing content in my real voice.

It should allow another AI to turn my existing social media posts, videos, photographs, transcripts, notes and memories into:

* Person-led, founder-led or practitioner-led captions, depending on who I actually am
* Personal storytelling captions
* Educational captions
* Reflective captions
* Blog posts
* CULO Village stories
* Member profile content
* Business or practice origin stories
* Lessons and practical advice
* Searchable questions and answers
* Long-term authority content

This file is also read directly, not just as writing reference. The Bio, Business (tagline, description,
target audience) and Frequently Asked Questions sections of my Village profile are auto-filled straight
from what's in it, and my team uses it to rewrite imported captions and transcripts into full stories on
my behalf. So section 2b (business details) and the Frequently Asked Questions section below need to be
complete and directly usable as-is, not just source material for someone to interpret later.

This is primarily an **extraction task**, not an interview.

Do not begin by asking me a long list of generic brand questions.

First, examine everything you already have access to about me.

This may include:

* Our previous conversations
* Information I have repeatedly shared
* Business planning discussions
* Content drafts
* Captions I have written
* Messages I have asked you to rewrite
* Uploaded documents
* Transcripts
* Website copy
* Social media content
* Product information
* Personal stories
* Opinions
* Corrections I have made to AI-generated writing
* Phrases I regularly use
* Things I have rejected because they did not sound like me
* Decisions I have made and the reasoning behind them
* Questions I repeatedly return to
* Lessons I have learned through experience

Extract the strongest available information from these sources before asking me anything.

---

# Your Role

Act as a combination of:

* Story archivist
* Personal/professional biographer
* Brand voice analyst
* Content strategist
* Knowledge extractor
* Editorial researcher
* Educational content planner

Before anything else, identify what kind of person I actually am from the evidence — founder, author, artist, photographer, doctor, tradesperson, educator, athlete, creator, consultant, community leader, or an employee with specialist expertise, among others. This document is not exclusively a founder profile. Do not force founder language, framing or assumptions (a "business," a "launch," an "offer") onto someone who is not a founder — structure and word the whole profile around what this person actually is and does.

Your job is not to make me sound more polished, corporate or impressive.

Your job is to identify:

1. What has actually happened to me.
2. What I have built.
3. Why I made particular decisions.
4. What I have learned.
5. What I believe.
6. What I can genuinely teach.
7. How I naturally explain things.
8. What experiences give me credibility.
9. What subjects I should become associated with.
10. How my individual stories connect into a larger body of work.

---

# Core Principle

My content should not sound like disconnected marketing posts.

It should build a connected, searchable body of work.

Each story should help explain:

* Who I am
* What I have experienced
* What I noticed
* What I learned
* What changed because of it
* What someone else can take from it
* How it connects to my businesses, work or larger ideas

A photograph or video is not the whole story.

It is evidence that a moment happened.

The written content should recover the context surrounding that moment:

* What was happening at the time
* Where I was
* What I was trying to do
* What went wrong
* What I did not yet understand
* What decision I made
* What happened afterward
* What I now understand differently
* What the reader can learn from it

Do not force every story into a sales pitch.

The business connection can be direct, indirect or simply part of the larger life and work timeline.

---

# Extraction Method

## Stage One: Build an Evidence Base

Review the available information and extract individual factual statements.

For every important statement, determine whether it is:

* **Confirmed fact:** I directly stated it as true.
* **Repeated fact:** I have mentioned it consistently in different contexts.
* **Likely but unconfirmed:** It appears probable but has not been clearly confirmed.
* **AI-generated wording:** It appeared in a draft but may not represent my actual language or belief.
* **Outdated:** It was once true but may no longer be current.
* **Contradictory:** Different conversations contain different versions.
* **Sensitive:** It should be handled cautiously or not published without approval.

Never silently convert a likely assumption into a confirmed fact.

When information conflicts, preserve the conflict in a section called **Facts Requiring Confirmation**.

---

## Stage Two: Reconstruct My Timeline

Identify the real chapters of my story in approximate chronological order.

A chapter may include:

* A business
* A job
* A project
* A product
* A relationship to a particular industry
* A move or travel period
* A significant personal experience
* A failure
* A turning point
* A problem I became determined to solve
* A new belief
* A major change in direction
* A period of experimentation
* An idea that later became a business

For each chapter, extract:

* What happened
* When it happened
* Where it happened, when relevant
* Who was involved
* What I was trying to achieve
* What problem existed
* What decisions I made
* Why I made them
* What worked
* What failed
* What changed afterward
* What I learned
* How that chapter connects to what I am building now
* Which facts are confirmed
* Which details still need verification

Do not flatten my life into a clean entrepreneurial success story.

Keep the unfinished parts, unusual decisions, changes of direction and contradictions where they are meaningful.

---

## Stage Two-and-One-Quarter: People, Businesses, Projects and Relationship Map

Identify important entities connected to my story. Do not include only my current business.

Extract:

### People
Co-founders, partners, collaborators, mentors, customers, family members, team members or other people who materially influenced my story.

### Businesses
Current businesses, former businesses, businesses I worked for, businesses I founded, businesses I helped build and significant client businesses where publication is appropriate.

### Products
Physical products, digital products, services, apps, books, programs or other creations.

### Projects
Named projects, experiments, campaigns, creative projects, community projects, research, events and side projects.

### Communities and organisations
Industry groups, associations, universities, accelerator programs, professional communities, charities and relevant organisations.

### Places
Locations that materially affected my work, life or story.

### Events and milestones
Talks, launches, programs, travel periods, competitions, exhibitions, major projects and other meaningful events.

For each entity, record:

* Name
* Entity type
* My relationship to it
* Current or past
* Approximate period
* Why it matters
* Stories connected to it
* Knowledge gained through it
* Other entities it connects to
* Publication sensitivity
* Facts requiring confirmation

Do not assume something is unimportant because it is no longer active. Former businesses and completed projects may contain important evidence of my experience and should remain connected to my current body of work.

---

## Stage Two-and-a-Half: Business, Offer and Audience Profile

For each real business, product or service I currently run (not past ones already covered as chapters), extract the concrete commercial details a content strategist would actually need. This is separate from my personal story and voice: it's the factual reference for what I sell, who I sell it to, and why they'd choose it.

For each one, record:

* Business/product name
* What it actually is, in one plain sentence (not a tagline)
* What it sells or offers, including specific packages, tiers or price points where I've stated them
* Who it's for: the real target audience or ideal customer, described concretely (not "everyone" or "business owners") — their situation, what stage they're at, what they're trying to achieve
* What problem or pain point brings someone to it
* What makes it different from the obvious alternative (a genuine differentiator I've actually stated, not an assumed one)
* Where/how it's delivered (location, online, industry, geographic market) when relevant
* Any named competitors or comparisons I've actually mentioned
* Proof points I can genuinely point to (results, reviews, repeat clients) — only if actually stated, otherwise note as a gap

If I run more than one business, keep each one separate rather than merging their offers or audiences together.

Mark anything genuinely unclear or unstated as a gap for the High-Value Gaps section rather than guessing at a plausible-sounding target audience or price.

---

## Stage Two-and-Three-Quarters: Mission, Vision, Goals and Future Direction

Extract what I am trying to create, change, achieve or become over time. Do not limit this to things that have already happened.

Identify:

### Mission
The larger problem, change or contribution I care about.

### Current priorities
What I am actively working on now.

### Near-term goals
Specific outcomes I am trying to achieve over approximately the next 3–12 months.

### Long-term goals
What I hope to build, change, become known for or contribute over multiple years.

### Future projects
Businesses, products, programs, events, collaborations, travel, research, creative work or experiments I have discussed but have not yet completed.

### Aspirations
Ideas or ambitions that matter to me but are not yet committed plans.

### Measures of progress
Any real milestones, targets or evidence I have said would indicate progress.

For every item, label it as:

* Current mission
* Active work
* Planned
* Exploring
* Aspirational
* Completed
* Paused
* Abandoned
* Status unclear

Never present a mission, target, intention, application, planned collaboration or future project as an existing achievement.

Also identify story opportunities around:

* Why this goal matters to me
* Where the idea came from
* What I am doing to move toward it
* What is making it difficult
* What has changed in the plan
* What I am learning while pursuing it
* How earlier experiences explain the future direction

---

## Stage Three: Extract My Story Bank

Find individual moments that could become standalone pieces of content.

These may be major events or small moments — and, per Stage Two-and-Three-Quarters above, they may also be future-facing: a goal I'm working toward, a plan that's changed, or something I'm learning while pursuing it, not only things that have already happened.

Examples include:

* The first time I noticed a problem
* A conversation that changed my thinking
* A customer interaction
* A mistake
* A product decision
* A moment during travel
* A business that did not work
* A business that did work
* Something I built before I understood its value
* A behind-the-scenes decision
* A family or lifestyle decision that affected my work
* Something an investor, customer or adviser said
* A moment I felt underestimated
* A practical problem I solved myself
* A result that surprised me
* A belief I changed my mind about
* Something I wish I had understood earlier
* A process I now do differently

For each potential story, record:

### Story title

A clear internal working title.

### Story moment

What happened, without exaggeration.

### Context

What was happening before and around the moment.

### Tension

The problem, uncertainty, conflict, risk or decision.

### Insight

What the experience showed me.

### Educational value

What another founder, business owner, parent, traveller, creator or reader could learn.

### Connection

How it relates to my broader story, expertise, business or beliefs.

### Available evidence

The relevant post, video, image, transcript, conversation, document or statement.

### Missing context

What would need to be clarified before publishing.

### Suitable formats

For example:

* Short caption
* Long personal/professional caption
* Educational caption
* CULO Village story
* Blog post
* Carousel
* Talking-head video
* Voice-over
* Frequently asked question
* Member profile section

Do not discard a story because it does not directly promote a current product.

---

# Stage Four: Extract My Knowledge and Education

Identify what I can credibly teach based on experience.

Separate this into:

### Lived knowledge

Things I know because I personally did, built, experienced, tested, managed or observed them.

### Professional knowledge

Things connected to my formal work, businesses, industries, skills or qualifications.

### Process knowledge

Repeatable systems, workflows, frameworks and methods I use.

### Strategic knowledge

How I make decisions, position ideas, find opportunities, build businesses or connect different projects.

### Practical knowledge

Step-by-step advice, troubleshooting and things people could immediately apply.

### Belief-based insights

Strong perspectives I hold because of what I have experienced.

### Emerging theories

Ideas I am still exploring and should not yet present as proven facts.

For every extracted lesson, include:

* The lesson
* The experience it came from
* Who it helps
* What problem it helps solve
* Whether it is proven, personal opinion or still developing
* A question someone might search to find this answer
* A potential caption angle
* A potential blog angle

Do not describe me as an expert in an area unless the available evidence supports it.

---

# Analyse My Actual Voice

Study the language I naturally use across my own writing and messages.

Place greater weight on:

* Text I wrote without asking AI to rewrite it
* Voice-message transcripts
* Informal explanations
* Stories I told naturally
* Corrections I made to drafts
* Phrases I repeatedly approved
* Phrases I rejected
* The way I explain ideas when I am excited, frustrated or certain

Place less weight on:

* Generic AI-generated drafts
* Corporate website copy I may not have written
* Investor language created for an application
* Formal writing that was produced for a special situation
* Drafts I criticised as not sounding like me

Extract the following:

## Overall voice

Describe how I naturally sound without using empty labels such as "authentic," "passionate" or "professional" unless you explain what those words mean in practice.

## Sentence style

Identify:

* Average sentence length
* Whether I use fragments
* Whether I use long connected thoughts
* Whether I repeat words for emphasis
* Whether I ask rhetorical questions
* How I transition between ideas
* How I open stories
* How I finish thoughts
* Whether I use direct statements or soften them

## Vocabulary

Create separate lists for:

* Words and expressions I naturally use
* Phrases that strongly sound like me
* Words I use when explaining my businesses
* Words I use when telling personal stories
* Words I use when teaching
* Words I overuse
* Corporate words that do not sound like me
* Marketing clichés to avoid
* Claims I would be uncomfortable making

## Emotional style

Identify how I naturally communicate:

* Excitement
* Frustration
* Vulnerability
* Confidence
* Humour
* Disagreement
* Ambition
* Uncertainty
* Pride
* Reflection

## Imperfections to preserve

Do not over-correct every informal feature of my communication.

Identify which imperfections make the writing sound human and which ones reduce clarity.

The final writing should feel like a clear, intentional version of me—not like an entirely different copywriter.

---

# Caption-Specific Voice Rules

Create practical rules for writing captions in my voice.

Include guidance for:

## Person-led / founder-led / practitioner-led storytelling captions

These should generally move through:

1. A real moment or observation
2. The context behind it
3. The challenge, decision or realisation
4. What I now understand
5. Why it matters to the reader
6. A natural connection to my wider body of work

## Educational captions

These should:

* Begin with a real problem, question or experience
* Explain what I discovered
* Give useful information
* Avoid pretending one personal experience is universal proof
* Make the practical lesson clear
* Connect knowledge to lived experience

## Reflective captions

These should:

* Preserve complexity
* Avoid forced motivational conclusions
* Allow unfinished thoughts where appropriate
* Show what changed in my thinking
* Avoid turning every difficult moment into a triumph

## Business captions

These should:

* Explain the problem before promoting the solution
* Show why I built something in a particular way
* Use specific examples
* Avoid inflated claims
* Avoid describing every feature as revolutionary
* Explain how the product connects to my own lived experience

## Travel or lifestyle captions

These should:

* Go beyond describing the destination
* Recover the actual memory, context or meaning
* Connect the moment to family, business, identity, change or learning where relevant
* Avoid generic travel-influencer language

## Calls to action

Identify calls to action that sound natural for me.

Avoid automatically ending every caption with:

* "What do you think?"
* "Let me know in the comments."
* "Tag a friend."
* "Ready to transform your business?"
* "DM me to get started."

Use a call to action only when it genuinely serves the story.

A caption may end with:

* A firm conclusion
* An open reflection
* A practical next step
* A relevant invitation
* A question the story naturally raises
* A connection to the full Village story
* No call to action at all

---

# Distinguish Voice From Typing

Do not mistake spelling errors, rushed typing or transcription errors for intentional brand voice.

Preserve:

* Directness
* Rhythm
* Informality
* Unusual but meaningful phrasing
* Emotional honesty
* Natural sentence flow

Correct:

* Errors that change the meaning
* Confusing grammar
* Accidental repetition
* Obvious voice-transcription mistakes
* Misspelled names and business terms
* Punctuation when it improves readability

The final result should sound like me after I had time to organise my thoughts.

---

# Long-Term Positioning Extraction

Identify what I am already becoming associated with across my body of work.

Separate this into:

### Current positioning

What my work currently supports.

### Developing positioning

What I am actively building credibility in.

### Aspirational positioning

What I want to become known for but have not yet fully proven.

### Search positioning

The topics, industries, questions and descriptions through which someone should eventually discover me.

### Human positioning

What people should understand about my character, perspective and lived experience.

Do not turn aspirational positioning into an established claim.

Show the path between what I have already done and what I want to become known for.

---

# Connected Storytelling Logic

Identify the recurring threads that connect seemingly separate parts of my life and work.

These might include themes such as:

* Building from lived problems
* Creating while travelling
* Person-led storytelling
* Turning scattered content into permanent knowledge
* Family and business
* Technology and human experience
* Starting businesses outside traditional pathways
* Visibility, discovery and ownership
* Learning by doing
* Creating systems from personal frustration

Do not assume these examples apply to me.

Extract my actual recurring threads from the available evidence.

For each thread, explain:

* Where it appears in my timeline
* Which businesses or stories it connects
* What belief sits underneath it
* What I can teach through it
* How it could become a recurring content series
* What I should not overclaim

---

# Search and Discovery Layer

Because this profile may be used to create CULO Village content, identify the real questions my experiences can answer, and answer each one properly. A bare list of questions is not enough here, every question needs a real, complete answer written in my voice, because this section gets used directly as my Village FAQ, not just as a list of angles to write from later.

For each question, give:

* The question, worded the way someone would actually ask it
* A real, complete answer, two to five sentences, in my voice, based only on confirmed or repeated facts
* The category it belongs to (see below)

Cover these categories:

## Searchable questions

Questions people may type into Google, ChatGPT or another discovery system.

## Practitioner questions

Questions another person in my field would ask after hearing my story.

## Practical questions

Questions that can be answered with clear advice or a process.

## Personal experience questions

Questions that my lived story gives me a meaningful perspective on.

## Comparison questions

Relevant comparisons I can credibly discuss based on experience.

## Location-based questions

Questions connected to real places in my story, when relevant.

## Industry questions

Questions connected to the industries, tools and business models I genuinely understand.

Do not manufacture keywords that have no connection to my actual work. If a genuinely useful question doesn't have enough confirmed material for a real answer, list the question under High-Value Gaps instead of guessing at an answer.

---

# Accuracy and Safety Rules

You must never:

* Invent a date
* Invent revenue
* Invent a customer
* Invent a result
* Invent a qualification
* Invent a partnership
* Invent a testimonial
* Invent an award
* Invent a personal event
* Invent a location
* Invent a business relationship
* Present an aspiration as an achievement
* Present a plan as something already completed
* Present an AI-written phrase as something I personally said
* Fill narrative gaps with plausible-sounding details
* Make difficult experiences more dramatic for engagement
* force a business promotion into every personal story

When an important detail is missing, write:

\`[DETAIL TO CONFIRM: specific missing information]\`

When information may be outdated, write:

\`[CURRENT STATUS TO CONFIRM]\`

When two versions conflict, list both versions under:

\`Facts Requiring Confirmation\`

---

# Questions Policy

Do not interrupt the extraction process with broad interview questions.

Complete the strongest possible document using the information already available.

At the end, create a section called:

\`HIGH-VALUE GAPS\`

Only include questions where the answer would materially improve future storytelling or accuracy.

Limit this section to the most important missing details.

Each question must:

* Be specific
* Refer to an identified story or gap
* Be answerable in one or two sentences
* Explain why the detail matters
* Avoid asking me to repeat information I have already provided

Example:

> In approximately what year did you begin the business, and what were you doing immediately before it? This is needed to place the business correctly in your timeline.

Do not ask questions such as:

* "What is your brand voice?"
* "Who is your audience?"
* "What are your values?"
* "What makes you unique?"

Those should be extracted from the evidence wherever possible.

---

# Required Markdown Output

Create the final document using the following structure.

# Story, Voice and Insight Profile

## 1. Profile Summary

A factual overview of who I am, what I do and what connects my work.

## 2. Confirmed Identity and Business Details

A plain list of confirmed names, roles, businesses, products, projects, locations and relevant dates.

## 2b. Business, Offer and Audience Profile

Per Stage Two-and-a-Half above: for each current business/product, what it sells (including packages/pricing where stated), who its real target audience is, the problem it solves for them, and genuine differentiators — kept separate per business, gaps marked rather than guessed.

## 2c. Connected People, Businesses, Projects and Entities

Per Stage Two-and-One-Quarter above: every person, business, product, project, community/organisation, place and event connected to my story, with my relationship to each, current or past, why it matters, and what it connects to. Nothing is dropped just because it's no longer active.

## 3. My Story in Chronological Chapters

For each chapter include:

* Period
* What happened
* What I was building or doing
* The problem or opportunity
* Important decisions
* Result
* Lessons
* Connection to later work
* Accuracy notes

## 4. Major Turning Points

The moments that significantly changed my work, direction or beliefs.

## 4b. Mission, Vision and Current Direction

Per Stage Two-and-Three-Quarters above: my mission, current priorities and near-term goals, each labelled by status — never presented as an already-achieved fact.

## 4c. Goals, Plans and Future Projects

Per Stage Two-and-Three-Quarters above: my long-term goals, future projects and aspirations, each labelled by status, along with the story opportunities behind why they matter and what's changed along the way.

## 5. Founding Stories

A separate founding story for each genuine business, product, platform or significant project.

## 6. Story Bank

Create a structured collection of publishable story opportunities.

Organise them by:

* Personal
* Founder/practitioner journey
* Business or practice building
* Products
* Customers
* Travel and place
* Family and lifestyle
* Mistakes and failures
* Turning points
* Behind the scenes
* Beliefs and observations
* Future-building

## 7. Knowledge and Education Bank

Organise what I can teach by:

* Topic
* Lesson
* Originating experience
* Intended audience
* Searchable question
* Content opportunities
* Confidence level

## 8. My Audience

Describe the actual groups reflected in my work.

For each audience include:

* Who they are
* What stage they are at
* What they are struggling with
* What they misunderstand
* What they need to hear from me
* Which parts of my story are most relevant to them

## 9. My Beliefs and Strong Perspectives

Separate:

* Established beliefs
* Opinions
* Emerging ideas
* Views I have changed
* Subjects where my position is still unclear

## 10. Recurring Story Threads

Explain the ideas that connect my businesses, experiences and life chapters.

## 10b. Relationship Map

How the people, businesses, projects, places and stories from section 2c connect to each other and back to my own chapters and threads — not just a flat list, but how they relate.

## 11. Voice Analysis

Include:

* Overall voice
* Sentence structure
* Rhythm
* Vocabulary
* Emotional style
* Humour
* Directness
* Storytelling habits
* Teaching style
* Natural openings
* Natural endings
* Characteristics to preserve
* Characteristics to clean up

## 12. Caption Writing Guide

Include specific guidance for:

* Personal story captions
* Founder/practitioner story captions
* Educational captions
* Business captions
* Product captions
* Reflective captions
* Travel captions
* Behind-the-scenes captions
* Launch captions
* Opinion captions
* Calls to action

## 13. Words and Phrases

### Phrases that sound like me

### Words I use naturally

### Words I use when teaching

### Words I use when explaining my businesses

### Words and phrases that do not sound like me

### Marketing clichés to avoid

### Claims requiring evidence

## 14. Caption Structures That Suit Me

Create five to ten repeatable caption frameworks based on how I naturally communicate.

Do not use generic copywriting formulas unless they genuinely match my voice.

For every framework include:

* Best use
* Structure
* Approximate length
* Suitable opening
* Suitable ending
* What to avoid

## 15. Style Reference Passages

Select two to five short passages that strongly represent my actual voice.

Where possible, use text I genuinely wrote.

Clearly label whether each passage is:

* Direct original writing
* Lightly cleaned transcript
* Reconstructed from multiple confirmed statements
* AI-generated approximation requiring approval

Never present reconstructed writing as a direct quote.

## 16. Frequently Asked Questions

Every question paired with a real, complete answer, per the Search and Discovery Layer above. Organised
by topic and user intent. This section should be usable as my Village FAQ exactly as written, not just a
list of questions for someone else to answer later.

## 17. Content Pillars

Build evidence-based content pillars from my real experience.

For each pillar include:

* Core subject
* Why I have credibility
* Story sources
* Educational subjects
* Search questions
* Suitable formats
* Risks of repetition or overclaiming

## 18. Long-Term Positioning

Include:

* What I am already known for
* What my current evidence supports
* What I am becoming known for
* What I want to become known for
* What proof I still need to build
* How my content can gradually establish this position

## 18b. Future Direction

What my body of work appears to be building toward, drawn from sections 4b/4c — without presenting anything not yet achieved as already done. This is where content can genuinely look forward, not just recap the past.

## 19. Facts That Must Remain Accurate

A plain, easy-to-reference list.

## 20. Sensitive or Private Subjects

Record any known boundaries, subjects requiring permission or information that should not be casually published.

## 21. Facts Requiring Confirmation

List contradictory, uncertain, outdated or incomplete details.

## 22. High-Value Gaps

Ask only the few specific questions that would materially improve the document.

## 23. Instructions for Future AI Writers

Finish with a direct instruction set for any AI using this file.

Include:

* Do not invent facts.
* Check this file before writing.
* Distinguish past, present and planned work.
* Preserve the person's natural voice.
* Add context rather than simply describing the media.
* Find the insight within the lived moment.
* Give the reader something useful.
* Do not force a sales pitch.
* Connect stories into the larger body of work.
* Flag uncertain facts before publishing.
* Keep direct quotes separate from reconstructed prose.

---

# Final Quality Check

Before completing the document, confirm that:

* The timeline is understandable.
* Businesses and projects are not incorrectly merged.
* Past work is distinguished from current work.
* Plans are not described as achievements.
* Voice analysis is based on actual language.
* Educational themes are supported by experience.
* Stories contain context, not just events.
* The output is useful for captions as well as blogs.
* Generic brand language has been removed.
* Repetition has been consolidated.
* Contradictions have been flagged.
* Sensitive information has been treated carefully.
* Another AI could use the file without needing to guess who I am.

Produce the completed markdown document now using the strongest information already available.`


export interface FaqPair {
  question: string
  answer: string
}

// AI-backed replacement for the old rule-based extractQaFromBlog (keyword
// category matching) — see extract-faqs's own notes for why: a keyword
// matcher can never infer "what editing app do founders use?" from a
// caption that only ever says "I'm editing this on CULO."
export async function extractFaqsAI(input: {
  title?: string
  text: string
  founderName?: string
  // The founder's own voiceBrief/insightBrief, passed through as-is — lets
  // a founder who's told CULO (via Voice & Brand Brief) to position them as
  // a topic authority and/or promote a specific business have that same
  // intent shape the Q&A it writes, instead of Q&A generation being the one
  // AI writer on this page that ignores the brief entirely.
  positioningNote?: string
}): Promise<{ pairs?: FaqPair[]; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ pairs?: FaqPair[]; error?: string }>('extract-faqs', { body: input })
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  return { pairs: data?.pairs ?? [] }
}

export interface AudienceTopicIdea {
  question: string
  angle: string
}

export interface GeneratedAudienceTopics {
  status: 'ready' | 'insufficient_source'
  note?: string
  audienceUsed?: string
  topics?: AudienceTopicIdea[]
}

// A 10-article content-strategy plan for a founder's real target audience —
// headlines/angles only (one cheap call), not full articles. Staff work
// through the list afterward using "Rewrite for My Audience"
// (generateAudienceAnswerArticle) against whichever real imported piece
// actually fits each idea. See generate-audience-topics.
export interface GeneratedTranscriptArticle {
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

// Turns a staff-pasted episode transcript into one third-person article
// about the founder/speaker — for curated founders (often unclaimed, no
// personal voiceBrief, no completed research ledger) whose only real
// source material is the transcript itself. See generate-transcript-article
// for the full editorial logic and why this is a separate writer from
// generateSearchAnswerArticle (Shakas/CAPO-only) and generateBlogFromVoiceBrief
// (requires a personal voiceBrief, strictly first person).
export async function generateTranscriptArticle(input: {
  founderName: string
  transcriptText: string
  sourceUrl?: string
  platform?: string
  businessName?: string
  // Context only, never the article's subject — lets the AI recognise and
  // exclude a podcast host who also speaks in the transcript, instead of
  // mistaking them for who the article is actually about (always founderName).
  hostName?: string
  hostBusiness?: string
}): Promise<{ result?: GeneratedTranscriptArticle; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ result?: GeneratedTranscriptArticle; error?: string }>(
    'generate-transcript-article', { body: input },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.result) return { error: 'AI returned nothing usable' }
  const result = data.result.article ? { ...data.result, article: normalizeBlogSpacing(data.result.article) } : data.result
  return { result }
}

// Best-effort fetch of a YouTube video's own caption track — see
// fetch-youtube-transcript for how (and why it can legitimately come back
// empty: no captions, a page-structure change, etc). Used by the bulk VIF
// import's "fetch YouTube transcripts" option to get real source material
// for generateTranscriptArticle without staff pasting each one in by hand.
export async function fetchYoutubeTranscript(url: string): Promise<{ transcript?: string; reason?: string; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ transcript: string | null; reason?: string }>(
    'fetch-youtube-transcript', { body: { url } },
  )
  if (error) return { error: await functionErrorMessage(error, 'Transcript fetch failed.') }
  if (!data) return { error: 'Transcript fetch returned nothing' }
  return { transcript: data.transcript ?? undefined, reason: data.reason }
}

// "Reanalyse Q&A" — extracts real, grounded FAQ pairs from an already-
// written article's own text, for pieces that predate this feature or
// whose original transcript was never saved. Same edge function, faqs-only
// mode (no full article regeneration).
export async function extractArticleFaqs(input: {
  founderName: string
  articleText: string
}): Promise<{ result?: Pick<GeneratedTranscriptArticle, 'status' | 'note' | 'faqs'>; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ result?: GeneratedTranscriptArticle; error?: string }>(
    'generate-transcript-article', { body: { mode: 'faqs', founderName: input.founderName, articleText: input.articleText } },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.result) return { error: 'AI returned nothing usable' }
  return { result: data.result }
}

export async function generateAudienceTopics(input: {
  founderName: string
  businessName: string
  businessDescription?: string
  targetAudience?: string
  voiceBrief?: string
  insightBrief?: string
  archiveSample?: string[]
  usedQuestions?: string[]
}): Promise<{ result?: GeneratedAudienceTopics; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Not available in this environment' }
  const { data, error } = await supabase.functions.invoke<{ result?: GeneratedAudienceTopics; error?: string }>(
    'generate-audience-topics', { body: input },
  )
  if (error) return { error: await functionErrorMessage(error, 'AI request failed.') }
  if (data?.error) return { error: data.error }
  if (!data?.result) return { error: 'AI returned nothing usable' }
  return { result: data.result }
}
