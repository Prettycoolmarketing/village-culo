// ─── Primitives ────────────────────────────────────────────────────────────────

export type Status = 'draft' | 'submitted' | 'published' | 'featured' | 'archived'
export type ContentType =
  | 'blog' | 'reel' | 'carousel'
  | 'podcast' | 'talking-head' | 'voice-over'
  | 'photo-story' | 'document' | 'external-article'
  | 'youtube-video' | 'social-post'
export type NoticeType = 'event' | 'collaboration' | 'opportunity' | 'request'
export type PermissionRole = 'visitor' | 'founder' | 'business' | 'moderator' | 'admin'
export type PublishingSource =
  | 'manual-dashboard'
  | 'piazza-form'
  | 'canva-api'
  | 'website-import'
  | 'youtube-import'
  | 'one-drive-import'
  | 'system-generated'
export type ResourceType = 'guide' | 'template' | 'tool' | 'framework' | 'video' | 'article'
export type PriceType = 'flat' | 'monthly' | 'hourly' | 'custom'

export type ProductType =
  | 'book' | 'novel' | 'ebook' | 'pdf' | 'guide' | 'checklist' | 'workbook'
  | 'course' | 'prompt-pack' | 'template' | 'canva-template' | 'framework'
  | 'worksheet' | 'printable' | 'research' | 'presentation' | 'audio'
  | 'video' | 'toolkit' | 'bundle'

export type LibraryStatus =
  | 'coming-soon' | 'available' | 'pre-order' | 'sold-out'
  | 'free-download' | 'external' | 'members-only' | 'early-access' | 'archived'

export type PurchaseProvider =
  | 'internal' | 'amazon' | 'audible' | 'shopify' | 'gumroad'
  | 'etsy' | 'website' | 'url'

// ─── Library Purchase Link ──────────────────────────────────────────────────────
// One product may exist in many places (Amazon, Kindle, Audible, Direct, etc.)

export interface LibraryPurchaseLink {
  label: string
  url: string
  provider: PurchaseProvider
  note?: string   // e.g. "Signed copy", "Paperback"
}

// ─── Library Created-From Entry ────────────────────────────────────────────────
// Documents the journey that led to this product being created.

export interface LibraryCreatedFromEntry {
  id: string
  date: string
  title: string
  description: string
  type: 'idea' | 'story' | 'milestone' | 'talk' | 'experience' | 'decision' | 'writing'
  linkSlug?: string   // slug of related story or idea
  linkType?: 'story' | 'idea'
}

// ─── Library Item ──────────────────────────────────────────────────────────────
// The permanent home for everything a founder has intentionally published —
// whether free, paid, internal, external, physical or digital.
// Purchasing is only one possible action. Discovery, learning and authority
// are the primary goals.

export interface LibraryItem {
  id: string
  slug: string
  title: string
  subtitle?: string
  description: string
  why?: string           // "Why did this exist?" in the creator's voice
  authorFounderId: string
  businessId?: string
  coverImage: string
  previewImages?: string[]
  productType: ProductType
  topics: Topic[]
  expertiseIds?: string[]
  location?: Location
  price?: string
  currency?: string
  status: LibraryStatus
  purchaseLinks: LibraryPurchaseLink[]
  deliveryMethod?: 'digital' | 'physical' | 'digital-and-physical'
  downloadable?: boolean
  featured: boolean
  createdAt: string
  relatedStoryIds?: string[]
  relatedIdeaIds?: string[]
  createdFrom?: LibraryCreatedFromEntry[]
  seoTitle?: string
  seoDescription?: string
  // Lets a founder's Library item page (novel, book, product, etc.) read
  // as their own branded landing page — a hex colour used for the hero
  // background and primary CTA button instead of the site default, so a
  // page they're linking out to (Amazon, their own site) feels like theirs.
  brandColor?: string
  // Freeform additional content sections (character profiles, world-
  // building, extra chapters of the pitch, etc.) rendered below the main
  // description — kept generic rather than novel-specific so any Library
  // item can use it for a genuinely long-form landing page.
  extraSections?: { heading: string; body: string }[]
  // Freeform additional Details sidebar rows (Genre, Setting, Key
  // Characters, etc.) alongside the fixed Type/Status/Delivery fields.
  extraDetails?: { label: string; value: string }[]
}

// ─── Location ──────────────────────────────────────────────────────────────────

export interface Location {
  id: string
  slug: string
  name: string
  state: string
  country: string
  description: string
  image: string
}

// ─── Topic ─────────────────────────────────────────────────────────────────────

export interface Topic {
  id: string
  slug: string
  name: string
  description: string
  count: number
}

// ─── Industry ──────────────────────────────────────────────────────────────────

export interface Industry {
  id: string
  slug: string
  name: string
}

// ─── Offer / CTA ───────────────────────────────────────────────────────────────

export interface Offer {
  id: string
  title: string
  description: string
  ctaLabel: string
  ctaUrl: string
}

// ─── FAQ ───────────────────────────────────────────────────────────────────────
// Questions answered by a founder or business. Indexed, linkable, schema-ready.

export interface FAQ {
  id: string
  question: string
  answer: string
  topicIds: string[]
  expertiseIds: string[]
  relatedStoryIds: string[]
  relatedIdeaIds: string[]
  // Unset for FAQs shaped from a specific piece of content (the normal
  // path). 'brand-brief' marks the set generated from the founder's whole
  // Brand Brief rather than one piece — lets a Brief update cleanly replace
  // just that set instead of piling up a new copy every time it changes.
  source?: 'brand-brief'
}

// ─── Resource ──────────────────────────────────────────────────────────────────
// Curated links, tools, templates, guides. Each surfaces on expertise pages + profiles.

export interface Resource {
  id: string
  slug: string
  title: string
  description: string
  url: string
  type: ResourceType
  founderId?: string
  businessId?: string
  topicIds: string[]
  expertiseIds: string[]
  free: boolean
  ctaLabel: string
}

// ─── Service ───────────────────────────────────────────────────────────────────
// Structured service offering. Surfaces on business profile + expertise pages.

export interface Service {
  id: string
  slug: string
  name: string
  description: string
  deliverable?: string
  price?: string
  priceType?: PriceType
  businessId: string
  founderId: string
  topicIds: string[]
  expertiseIds: string[]
  ctaLabel: string
  ctaUrl: string
  // Optional: services with no status are treated as 'published' (the only state
  // they could ever be in before Sprint 19B added a real status column/policy).
  status?: Status
  // Business UX consolidation: Services and Offers are now presented as one
  // founder-facing surface. FAQs live per-service (not a separate tab) so they
  // read as help for that specific service, in public rendering and JSON-LD.
  faqs?: FAQ[]
  // Marks a service as a downloadable/digital resource, enabling "Add to
  // Library" — does not create a second product system, just flags intent.
  isDigitalProduct?: boolean
}

// ─── Product ───────────────────────────────────────────────────────────────────

export interface Product {
  id: string
  slug: string
  name: string
  description: string
  price?: string
  image?: string
  businessId: string
  founderId: string
  topicIds: string[]
  ctaLabel: string
  ctaUrl: string
}

// ─── Case Study ────────────────────────────────────────────────────────────────
// Documented result. Shows authority and surfaces on business profile + expertise pages.

export interface CaseStudy {
  id: string
  slug: string
  title: string
  summary: string
  challenge: string
  outcome: string
  result?: string
  founderId: string
  businessId: string
  topicIds: string[]
  expertiseIds: string[]
  relatedStoryIds: string[]
  createdAt: string
}

// ─── Talk ──────────────────────────────────────────────────────────────────────
// Speaking appearances. Builds authority on expertise pages + founder profiles.

export interface Talk {
  id: string
  title: string
  event: string
  date?: string
  location?: string
  description: string
  videoUrl?: string
  founderId: string
  topicIds: string[]
  expertiseIds: string[]
}

// ─── Testimonial ───────────────────────────────────────────────────────────────

export interface Testimonial {
  id: string
  quote: string
  authorName: string
  authorRole?: string
  authorCompany?: string
  authorAvatar?: string
  founderId?: string
  businessId?: string
  serviceId?: string
  featured: boolean
  createdAt: string
}

// ─── Media Mention ─────────────────────────────────────────────────────────────

export interface MediaMention {
  id: string
  title: string
  publication: string
  url?: string
  date?: string
  founderId?: string
  businessId?: string
  description?: string
}

// ─── Award ─────────────────────────────────────────────────────────────────────

export interface Award {
  id: string
  title: string
  issuer: string
  year: string
  description?: string
  founderId?: string
  businessId?: string
}

// ─── Timeline Entry ────────────────────────────────────────────────────────────

export interface TimelineEntry {
  id: string
  date: string
  title: string
  description: string
  type: 'business' | 'story' | 'milestone' | 'talk' | 'award' | 'product'
  linkUrl?: string
  linkLabel?: string
}

// ─── Expertise ─────────────────────────────────────────────────────────────────
// Aggregation pages. Each expertise slug becomes a canonical URL like /expertise/storytelling.
// Founders, businesses, stories, ideas, resources, FAQs all surface here.

export interface Expertise {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  icon?: string
  topicIds: string[]
  // Aggregated at runtime from cross-entity relationships
  founderIds: string[]
  businessIds: string[]
  storyIds: string[]
  ideaIds: string[]
  resourceIds: string[]
  serviceIds: string[]
  caseStudyIds: string[]
  talkIds: string[]
  seoTitle?: string
  seoDescription?: string
}

// ─── Evidence Metrics ──────────────────────────────────────────────────────────
// Computed credibility metrics. Not stored — derived at runtime from all entities.

export interface EvidenceMetrics {
  storiesCount: number
  ideasCount: number
  faqsCount: number
  resourcesCount: number
  eventsCount: number
  businessesCount: number
  servicesCount: number
  testimonialsCount: number
  talksCount: number
  caseStudiesCount: number
  topicsCount: number
  yearsPublishing: number
  contentTypes: {
    blogs: number
    reels: number
    carousels: number
  }
}

// ─── Founder ───────────────────────────────────────────────────────────────────

export type FounderProfileStatus = 'claimed' | 'village-curated' | 'claim-pending' | 'verified'

export type SocialPlatform =
  | 'linkedin' | 'instagram' | 'facebook' | 'facebook-page' | 'youtube'
  | 'tiktok' | 'x' | 'threads' | 'podcast' | 'newsletter' | 'custom'

export interface SocialLink {
  id: string
  platform: SocialPlatform
  url: string
  /** Only shown/used for the 'custom' platform — e.g. "My Substack". */
  label?: string
}

export interface Founder {
  id: string
  slug: string
  name: string
  // A former or other public name this founder is also known by (a maiden
  // name, an earlier professional identity, a stage name) — feeds
  // schema.org's alternateName on their Person JSON-LD. Structurally
  // tells search/AI systems "this is the same person," rather than that
  // connection existing only as a sentence buried in a blog post, which
  // carries none of the same entity-resolution weight.
  alternateName?: string
  bio: string
  // True once a human (the founder or staff) has deliberately typed or
  // changed this bio — including clearing it to blank on purpose. Every
  // automatic AI writer must check this before overwriting bio; it's set
  // only when the bio itself actually changed, never just because some
  // other profile field was saved, and a blank initial bio (skipped during
  // signup) leaves this unset so AI can still write one later.
  bioManuallySet?: boolean
  avatar: string
  coverImage?: string
  location: Location
  industry: Industry
  businessId: string
  topics: Topic[]
  // Website intentionally excluded — websites belong to the Business, not the
  // founder personally (see Onboarding). The singular fields below predate
  // socialLinks and are kept for founders created before it existed; new
  // profiles write to socialLinks, which supports multiple accounts per
  // platform (e.g. two YouTube channels) and unlimited custom links.
  website?: string
  instagram?: string
  linkedin?: string
  youtube?: string
  tiktok?: string
  podcast?: string
  newsletter?: string
  socialLinks?: SocialLink[]
  status: Status
  featured: boolean
  createdAt: string
  // When this founder first actually went live (status became published/
  // featured) — separate from createdAt, which for a founder curated
  // weeks earlier and only published later still reflects the old draft
  // date. Same pattern as Story's own publishedAt. "Newest first" on the
  // Curated Founders Published tab sorts by this so a founder published
  // today shows first even if their record is old; falls back to
  // createdAt for anyone published before this field existed. Only ever
  // stamped on the actual first publish — re-running Publish later (e.g.
  // to ship new draft articles) must never bump it.
  publishedAt?: string
  // Knowledge graph extensions
  expertiseIds?: string[]
  faqs?: FAQ[]
  resourceIds?: string[]
  talkIds?: string[]
  testimonialIds?: string[]
  awardIds?: string[]
  mediaMentionIds?: string[]
  timeline?: TimelineEntry[]
  // Profile ownership (Sprint 15)
  // userId: set only when the founder created/published this profile themselves
  // (Onboarding self-publish). Never set by admin-driven writes (curated builder,
  // bulk import, Village HQ edits) — see getCurrentFounder() resolution order.
  userId?: string
  profileStatus?: FounderProfileStatus
  curatedBy?: string
  curatedAt?: string
  // How a self-joined founder heard about Village (see JOIN_SOURCE_LABELS in
  // OnboardingPage.tsx). Never set for curated founders — their acquisition
  // is "curated", tracked via profileStatus instead.
  joinSource?: string
  claimedAt?: string
  // Set at claim approval (if the requester was already signed in) or by
  // finalizeClaimOwnership() the first time they sign up/in afterward —
  // see currentFounder.ts and migration 032.
  claimedByUserId?: string
  claimEmail?: string
  claimNotes?: string
  // The business name exactly as the founder themselves stated it in
  // their original lead (a Facebook comment, their own reply) — distinct
  // from an actual verified Business record (getBusinesses), which most
  // curated founders never get (see villageImport.ts's createBusinesses
  // comment). Lets research trust a self-report on its own for identity
  // purposes (per direct product decision: faster publishing over
  // requiring independent third-party corroboration), while still
  // requiring the written bio to actually be about this business — the
  // guard that catches the Writer drifting to an unrelated same-named
  // person (see editorialItems.ts's writeProfileBio).
  selfStatedBusinessName?: string
  isClaimable?: boolean
  // Culo Editorial Engine, Sprint 1 (Stage 1: Researcher only) — see
  // src/types/editorialEngine.ts and supabase/functions/editorial-research.
  // Manual, one-founder-at-a-time trigger; not wired into Bulk Import yet.
  researchStatus?: import('./editorialEngine').ResearchStatus
  researchRequestedAt?: string
  researchCompletedAt?: string
  evidenceLedger?: import('./editorialEngine').EvidenceLedger
  // Voice & Brand Brief — free text describing who this founder is, their
  // real businesses/chapters, how they write, and what not to say. Feeds
  // AI-generated blogs for imported content (see services/blogWriter.ts) —
  // required before Instagram Archive import will write blogs, since a
  // generic prompt with no real voice behind it produces generic, near-
  // duplicate text across every imported piece (bad for SEO/GEO).
  voiceBrief?: string
  voiceBriefUpdatedAt?: string
  // The exact voiceBrief text FAQs were last generated from — lets a save
  // trigger extraction exactly once per real change instead of on every
  // save (including saves where nothing meaningful changed), and without a
  // separate DB round-trip just to check.
  voiceBriefFaqsSourceText?: string
  // Separate from voiceBrief on purpose: the Voice Brief establishes HOW the
  // founder sounds; this establishes WHAT they already believe/know/can
  // teach (their own documented, source-checked insight bank, organised
  // however the founder wants — by season, by belief, whatever). Kept apart
  // so generate-blog can hold both to genuinely different standards: the
  // Village import data is the source of fact, this is the source of
  // meaning, and neither is allowed to invent facts on the other's behalf.
  insightBrief?: string
  insightBriefUpdatedAt?: string
  // Featured Video — published stories (with a real video attached) the
  // founder has chosen to spotlight at the bottom of their profile. Always
  // a pointer into real Stories, never a separate upload.
  featuredVideoStoryIds?: string[]
  // Sprint 3.5 — Village Intelligence pipeline: a real, persisted, recomputed-
  // on-publish score (see computeAuthorityScore in services/ideaSync.ts).
  // Heuristic, not ML — deterministic from ideas created/strengthened, stories
  // published and business connections. Never fabricated for display only.
  authorityScore?: number
  // Metadata
  seoTitle?: string
  seoDescription?: string
  // ── CULO Creatives subscription (Sprint: paid tier launch) ────────────
  // Deliberately its own object rather than flat fields, so the whole
  // subscription state travels together and stays easy to reset/replace as
  // one write. Lives inside founders.data (JSONB) like everything else on
  // this type — no migration needed for these fields specifically.
  creativeSubscription?: CreativeSubscription
  // Which product funnel actually created this account — 'village' (email
  // capture on culovillage.com) vs 'canva' (deep-linked from inside the
  // Canva Marketplace app once a user is already using CULO Creatives
  // there). Distinct from joinSource above, which is a free-text "how did
  // you hear about us" answer collected later in Onboarding, not a signup
  // funnel tag captured at account-creation time.
  signupProduct?: 'village' | 'canva'
  // True only once staff have wired up the real Canva Marketplace listing
  // link and confirmed this signup actually came through it — signupProduct
  // 'canva' alone (e.g. the existing /joincanva funnel) isn't that yet, so
  // the Members list treats everyone as a plain Village member until this
  // is explicitly set. Never set anywhere yet; flip it on per-founder (or
  // wire up the real webhook) once the Marketplace funnel is live.
  canvaMarketplaceVerified?: boolean
  // Self-serve /join signups used to land with name = the email's own local
  // part and an empty bio — nothing for a brand-new visitor to actually see
  // on their profile. This drives the /join/setup capture step (name + one
  // content link) and the loading state on /dashboard/welcome while that
  // link is researched into a real bio + first article, same pipeline
  // curated founders go through — just run automatically instead of
  // waiting on a staff member to trigger it. Undefined for every curated
  // founder and every founder who joined before this existed.
  onboardingStatus?: 'needs_setup' | 'researching' | 'ready' | 'confirmed'
  // Set when a founder dismisses the "let's optimise your profile" prompt
  // on Profile Overview (see ResumeResearchBanner) — permanent, not just a
  // this-session hide, so skipping it once doesn't mean seeing it forever
  // on every future visit either.
  researchPromptSkipped?: boolean
  // Set when runOnboardingResearch's web search finds zero trustworthy
  // sources for the name/handle given — never fabricate a bio from
  // nothing (see the session that decided this), show an honest "couldn't
  // find you" message and let them retry with a real link/handle instead.
  // Cleared at the start of every research run so a retry doesn't still
  // show the old failure after a new run succeeds.
  researchFoundNothing?: boolean
  // Staff's own reference marker for an account used to test onboarding/
  // research flows — purely informational, doesn't hide this founder or
  // change any public count/listing anywhere.
  isTestAccount?: boolean
  // The yes/no prompt on Import ("join the Culo Creatives waitlist?") —
  // answered once, never shown again either way. Only 'yes' shows as a tag
  // on the Culo Members list (see VillageEmailExportPage); 'no' is just
  // recorded so the prompt doesn't keep asking.
  creativesWaitlistAnswer?: 'yes' | 'no'
  creativesWaitlistAnsweredAt?: string
  // Set by notify-first-import the one time it alerts staff that this
  // founder's first real (non-research-written) imported item landed.
  firstImportAlertSentAt?: string
  // Set by notify-stuck-onboarding the one time it emails a founder who's
  // been sitting at onboardingStatus 'ready' for 24h+ without returning to
  // the dashboard — stops the same person getting this nudge every single
  // day forever. Cleared implicitly once onboardingStatus moves past
  // 'ready' (DashboardLayout's auto-confirm effect), since there's nothing
  // left to nudge about by then.
  readyNudgeSentAt?: string
  // Same one-time-only pattern as readyNudgeSentAt, for the other nudge
  // conditions send-nudges checks — see that function's header comment for
  // each trigger's exact timing.
  needsSetupNudgeSentAt?: string
  importNudgeSentAt?: string
  publishNudgeSentAt?: string
  // Set the one time notify-new-signup emails staff about this specific
  // signup — guards against the function being called twice for the same
  // founder (retries, double-clicks) rather than a recurring check.
  signupAlertSentAt?: string
  // "Rewrite as a Culo Article" (see generate-search-answer) sends this
  // list back to the model on every run so it picks an unused primary
  // question instead of drifting toward the same few angles — grows by
  // one each time the button succeeds. Never pruned/deduped by hand;
  // the model is told to treat it as the full history.
  usedSearchQuestions?: string[]
  // Same idea, but tracking the actual argument each past article made
  // rather than the question it answered — two different questions can
  // still land on the identical underlying claim (confirmed live), which
  // usedSearchQuestions alone can't catch since it only dedupes on the
  // question text. Grows by one each time the button succeeds.
  usedArticleThemes?: string[]
  // Same rotation mechanism as usedSearchQuestions, but for "Rewrite for My
  // Audience" (see generate-audience-answer) — a separate list since it's
  // answering real questions this founder's OWN target audience would ask,
  // a completely different question space from CULO's fixed Topic Bank.
  usedAudienceQuestions?: string[]
  // Same idea as usedArticleThemes, but for "Rewrite for My Audience" —
  // catches two audience articles landing on the same real underlying
  // argument under two different questions (confirmed real: a
  // coping-skills piece and a Christmas piece both resolved to "stop
  // performing parenting for others, do what's genuinely connecting,"
  // via her AuDHD story, with near-identical closing CTA phrasing —
  // usedAudienceQuestions alone didn't catch it since the questions
  // themselves were genuinely different).
  usedAudienceThemes?: string[]
  // Name -> URL pairs set in Profile Settings. Whenever a blog body
  // contains an exact match of `name` (case-sensitive, matched whole-word
  // so it doesn't fire inside an unrelated longer word), that occurrence
  // is rendered as a link to `url` — see applyAffiliateLinks in
  // utils/affiliateLinks.ts. Applied at render time, not baked into the
  // stored text, so adding/editing/removing an affiliate link here takes
  // effect on every story immediately, including ones already published.
  affiliateLinks?: { id: string; name: string; url: string }[]
  // The Canva user's own stable id (decoded client-side from their Canva
  // JWT in culo-starter's app.tsx) — present only when this founder arrived
  // via the "Continue in The Culo Village" link inside the Canva app
  // itself. Lets stripe-creatives-webhook notify CULO Creatives' own
  // backend (POST /api/culo/sync-subscription) once this founder starts or
  // stops paying, so the Canva app can gate premium actions on its own
  // without needing to query village-culo's Supabase directly.
  canvaUserId?: string
  // True once this founder has actually set a real password via the
  // post-signup "set your password" modal — accounts created through the
  // email-only join flow start with a throwaway random password and a
  // session, not a real one the founder knows, until this happens.
  passwordSet?: boolean
  // The email they actually signed up with (see ensureJoinedFounder) — only
  // set for /join-flow founders. Founder has no other email field: claimEmail
  // is a different concept (a claim requester's email, which may differ from
  // this). Lets CAPO surface and manage /join signups in Founders and Email
  // Lists without joining out to auth.users, which isn't queryable client-side.
  signupEmail?: string
  // True once this founder has paid the one-time Archive Unlock fee —
  // before that, only their top 10 most-ready imported pieces are usable;
  // the rest of whatever they've imported sits locked behind the fee (see
  // utils/archiveUnlock.ts). Entirely separate from creativeSubscription —
  // a founder can unlock their archive without ever subscribing to
  // Creatives, and vice versa.
  archiveUnlocked?: boolean
  archiveUnlockedAt?: string
  // Set instead of a full unlock when a founder with a very large archive
  // (>10,000 pieces) takes the "publish my most-ready 5,000 for $699"
  // option — only that many pieces become usable, ranked most-ready first
  // (see getUnlockedImportedIds). Undefined with archiveUnlocked=true means
  // an uncapped unlock.
  archiveUnlockCap?: number
  // The real amount actually charged (in `archiveUnlockCurrency`, e.g.
  // "aud"), set by stripe-archive-unlock-webhook from the Checkout
  // Session's own amount_total — the source of truth for Village revenue
  // reporting, rather than guessing a tier from the founder's current
  // archive size (which can drift after later imports). Undefined for
  // anyone unlocked before this was tracked.
  archiveUnlockAmount?: number
  archiveUnlockCurrency?: string
  // How many times this founder has used self-serve Rewrite with AI (see
  // SELF_SERVE_REWRITE_CAP in config/archiveUnlock.ts) — tier prices were
  // only ever costed against import/storage, not AI rewrite spend, so this
  // caps that exposure regardless of archive size. Staff's own uncapped
  // rewrite access (canUseRewrite) never touches this counter.
  selfServeRewriteCount?: number

  // ── Village publishing entitlements (see config/publishing.ts + utils/publishing.ts) ──
  // Two separate free allowances plus a flexible paid credit pool. Free is
  // always consumed before paid. Undefined = defaults (10 / 10 / 0).
  archivePublishLimit?: number       // publications allowed from the imported archive; raised by Archive Unlock (−1 = unlimited). Default 10.
  archivePublishedCount?: number     // imported pieces published so far
  selfPublishedFreeCount?: number    // new/self-composed pieces published against the free 10
  paidPublishCreditsGranted?: number // total credits bought via Publishing Packs (never expires)
  paidPublishCreditsUsed?: number    // credits spent

  // ── Archive import file fingerprints (Instagram/Snapchat archive imports) ──
  // A fingerprint of the exact uploaded zip, recorded once an import of it
  // finishes — lets the import card recognise "you've already fully
  // imported this exact file" instantly (one hash comparison) instead of
  // re-checking every single item against the duplicate set again, which
  // is what a re-upload of the same large export did before this existed.
  importedArchiveHashes?: { platform: 'instagram' | 'snapchat' | 'icloud'; hash: string; importedAt: string }[]
  // True while Pretty Cool Marketing is fulfilling this founder's content
  // as a paid service — all self-serve publish limits, meters and upsells
  // are bypassed; publishing volume is tracked as a service deliverable in
  // Capo instead.
  pcmManaged?: boolean
  pcmManagedAt?: string
  // Which PCM package this founder bought — drives which dashboard sections
  // show as "being built for you" below. Set by stripe-pcm-webhook.
  pcmService?: 'publishing' | 'social' | 'content' | 'creatives' | 'full'
  // False from checkout until CAPO staff flip it on (PcmClientDetailPage's
  // "Notify client" toggle) once their first batch of work is actually
  // live — the dashboard shows a blurred "being built" banner over the
  // relevant sections while this is false, instead of an empty Content tab.
  pcmGateOpen?: boolean
}

// A founder's status with the paid CULO Creatives product — entirely
// separate from Founder.status (their public Village profile's
// draft/published state). See docs/pricing plan: two cohorts get two
// different Stripe Prices, each immutable once created, so tier
// (collaborator vs standard) plus its locked-in rate travel together here
// rather than being derived from a Stripe price ID lookup every time.
export interface CreativeSubscription {
  status: 'trial' | 'active' | 'cancelled' | 'expired'
  // 'collaborator' = original waitlist cohort who gave feedback, locked at
  // $19/mo forever. 'standard' = anyone who joins from Jan 1 2027 onward,
  // $25/mo with a 2-week trial. The rate itself isn't stored here — it's
  // whatever Stripe Price the subscription is actually on — this field is
  // only for showing/filtering the right UI copy and CAPO reporting.
  tier?: 'collaborator' | 'standard'
  // ISO date. For the collaborator cohort this is a fixed calendar date
  // (2027-01-01T00:00:00.000Z for everyone, not per-signup), for the
  // standard tier it's 14 days from Stripe's own trial start.
  trialEnd?: string
  stripeCustomerId?: string
  stripeSubscriptionId?: string
  // Set only once — submitting the feedback form is what actually locks a
  // collaborator into the $19/mo rate (see CreativeFeedback below). Kept
  // here too (not just on the feedback record) so the dashboard gate can
  // check subscription status without a second lookup.
  feedbackSubmittedAt?: string
  // Set by stripe-cancel-subscription the moment a founder requests
  // cancellation — Stripe still honours the rest of the period they've
  // already paid for, this is just what the dashboard shows in the
  // meantime. Cleared, and status flipped to 'cancelled', once
  // stripe-creatives-webhook's customer.subscription.deleted actually
  // fires at period end.
  cancelAtPeriodEnd?: boolean
}

// One founder can only ever submit this once (see feedbackSubmittedAt
// above) — a single open question, not a multi-field survey, per the
// founder's own decision on what to ask.
export interface CreativeFeedback {
  id: string
  founderId: string
  answer: string
  createdAt: string
}

// ─── Business ──────────────────────────────────────────────────────────────────

export type BusinessCategory = 'business' | 'platform' | 'community' | 'event'

export interface Business {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  logo: string
  coverImage: string
  founderId: string
  category?: BusinessCategory
  location: Location
  /** How this business actually operates — shown on the profile so visitors know what to expect. */
  locationType?: 'online' | 'service-area' | 'physical' | 'storefront'
  industry: Industry
  industriesServed?: Industry[]
  topics: Topic[]
  // Free-text description of who this business serves — separate from Topics
  // (what it's about) and Industry (its category). Written by the founder in
  // their own words, e.g. "busy mums in their 30s-40s" or "trades businesses
  // under 10 staff".
  targetAudience?: string
  website?: string
  instagram?: string
  linkedin?: string
  // Additional accounts beyond website/Instagram/LinkedIn above — same
  // multi-entry pattern as Founder.socialLinks.
  socialLinks?: SocialLink[]
  offers: Offer[]
  status: Status
  featured: boolean
  // Manually curated display order for the Businesses grid — lower shows
  // first. Businesses without one keep the existing (createdAt) order,
  // sorted in after every explicitly-ordered business.
  featuredOrder?: number
  createdAt: string
  // Knowledge graph extensions
  expertiseIds?: string[]
  serviceIds?: string[]
  productIds?: string[]
  caseStudyIds?: string[]
  testimonialIds?: string[]
  faqs?: FAQ[]
  resourceIds?: string[]
  // Sprint 3.5 — Village Intelligence pipeline: same real, recomputed-on-publish
  // score as Founder.authorityScore (see services/ideaSync.ts).
  authorityScore?: number
  // Partnership Operating System fields (managed by Partnership Engine)
  partnerEnabled?: boolean       // Business is discoverable in the Partnership Engine
  villageProActive?: boolean     // Business has an active Village Pro account
  // Metadata
  seoTitle?: string
  seoDescription?: string
}

// ─── Story ─────────────────────────────────────────────────────────────────────
// A Story is the source of truth. Blog, Reel and Carousel are outputs of the same Story.

export interface Story {
  id: string
  slug: string
  title: string
  // A short line shown under the title on the story page — separate from
  // `summary` (the longer blurb used for cards/SEO description).
  subtitle?: string
  summary: string
  coverImage: string
  founderId: string
  businessId: string
  // Other businesses this story also relates to, beyond the primary
  // businessId — e.g. a story about a joint venture between two of a
  // founder's businesses. The primary businessId still drives uploads and
  // the main "Founded by" credit; this just adds extra "Stories from
  // {business}" / "The Founder" connections without replacing it.
  relatedBusinessIds?: string[]
  // Connects a personal/non-business story to a Library item (e.g. a
  // novel) so its page can list related posts the same way a Business
  // page lists its stories — without the story actually being a business.
  libraryItemId?: string
  location: Location
  industry: Industry
  topics: Topic[]
  expertiseIds?: string[]
  // A Story can have multiple content outputs
  contentTypes: ContentType[]
  blog?: string
  reelUrl?: string
  // How the video is framed on the page — vertical (phone-frame 9:16) or
  // landscape (16:9). Not reliably inferable from contentTypes alone: a
  // YouTube Short is still vertical despite being contentType
  // 'youtube-video', which otherwise defaults to landscape.
  videoOrientation?: 'vertical' | 'landscape'
  // Extra reel videos beyond the primary reelUrl (which stays the one used
  // for embeds/thumbnails on cards and other listings) — same "just add more"
  // pattern as carouselImages, for a story built from several reels.
  additionalReelUrls?: string[]
  audioUrl?: string
  carouselImages?: string[]
  // Relationships
  ideaIds: string[]
  relatedStoryIds: string[]
  // Set when this Story was built from an ImportedContent item via the Story
  // Builder's "Turn into Story" entry point — the source ImportedContent record
  // mirrors this back via its own relatedStoryId.
  importedContentId?: string
  // Set when this Story was written from the Partnerships Program's "Write
  // about this partner" entry point — drives the tracked partner CTA on the
  // story page (src/types/partner.ts).
  partnerId?: string
  // CTA
  ctaLabel: string
  ctaUrl: string
  // Beyond the one primary CTA above — a piece can genuinely mention more
  // than one partner/product worth linking (e.g. a roundup-style post).
  additionalLinks?: { partnerId?: string; label: string; url: string }[]
  // Metadata
  status: Status
  featured: boolean
  publishingSource?: PublishingSource
  // Set true when this Story's blog/title came from the Culo editorial
  // pipeline (writeSourceArticle, see editorialPipeline.ts), not the
  // founder's own writing. Drives "Written by Culo" vs the founder's own
  // byline on StoryDetailPage, and which section a founder's page groups
  // it under (FounderProfilePage: "Articles Written by Culo" vs "Stories
  // by X"). Claiming the profile alone used to flip this for every story
  // at once — wrong, since a founder who claims but hasn't touched a
  // specific piece yet hasn't actually written anything; this tracks it
  // per-article instead.
  writtenByCulo?: boolean
  // Set the moment the FOUNDER (not staff) saves any change to a story
  // that has writtenByCulo true — once they've edited it, it could say
  // anything, so it's no longer honest to credit Culo for it. Only ever
  // set, never cleared.
  founderEditedAt?: string
  createdAt: string
  updatedAt: string
  // When this story first actually went live (status became published/
  // featured) — separate from createdAt, which for a story drafted earlier
  // and only published later still reflects the old draft date. "Newest
  // first" on the Published tab sorts by this so a story published today
  // shows first even if its draft record is old; falls back to createdAt
  // for stories from before this field existed.
  publishedAt?: string
  seoTitle?: string
  seoDescription?: string
  // Locations this story is otherwise eligible to appear in (per
  // getStoryAppearsOn) that the founder has explicitly turned off — e.g.
  // "published, but don't show me on the homepage." Keys match
  // AppearsOnLocation['key']. Never affects the story's own detail page.
  hiddenLocations?: string[]
  // Optional series membership — a story with no seriesId behaves exactly as
  // it always has (no series nav, no shelf placement). episodeNumber is the
  // position within that series, not a publish-order timestamp, since a
  // founder can add an earlier chapter after already publishing later ones.
  seriesId?: string
  episodeNumber?: number
  // Real, source-grounded Q&A — carried over from ImportedContent.faqs when
  // a piece is turned into a Story (see buildStoryFromImport), never
  // invented here. Distinct from Founder.faqs (manually curated, founder-
  // wide); these are specific to this one story's own source material.
  faqs?: { question: string; answer: string }[]
}

// ─── Series ────────────────────────────────────────────────────────────────────
// A Series groups a founder's own Stories into an ordered, binge-able run
// (Van Life, Sydney Life...). Deliberately thin — the real content still
// lives on each Story; this is just the ordering/labelling layer on top.

export interface Series {
  id: string
  slug: string
  founderId: string
  title: string
  description?: string
  coverImage?: string
  status: 'draft' | 'published'
  createdAt: string
  updatedAt: string
}

// ─── Idea ──────────────────────────────────────────────────────────────────────
// An Idea is extracted knowledge that can span many Stories and Founders.

export interface Idea {
  id: string
  slug: string
  title: string
  description: string
  quote?: string
  quoteFounderId?: string
  topics: Topic[]
  expertiseIds?: string[]
  relatedStoryIds: string[]
  relatedFounderIds: string[]
  relatedBusinessIds: string[]
  featured: boolean
  status?: Status
  createdAt: string
  // Sprint 3.5 — Village Intelligence pipeline: the founder whose story caused
  // Village to create this idea (RLS ownership; see migration 006). Distinct
  // from relatedFounderIds, which can include other founders this idea also
  // connects to. relatedStoryIds.length IS this idea's "strength" — every time
  // a new story reinforces an existing idea instead of creating a duplicate,
  // that story's id is appended here rather than adding a separate counter.
  founderId?: string
  // Each founder's actual contribution to this Idea, once Ideas became
  // topic-anchored (one Idea per Topic, matched by topic id rather than
  // sentence-similarity — see ideaSync.ts's findIdeaMatch). An Idea with
  // several contributions is a real "here's what multiple founders in the
  // Village say about X" page, not an echo of one person's single article.
  // Optional/absent on an idea created before this existed — those keep
  // reading from the single description/quote fields until a new story
  // on the same topic naturally strengthens them and starts this array.
  contributions?: { founderId: string; storyId: string; quote: string }[]
}

// ─── Event / Notice ────────────────────────────────────────────────────────────

export interface Event {
  id: string
  slug: string
  title: string
  description: string
  coverImage?: string
  type: NoticeType
  founderId?: string
  businessId?: string
  location?: Location
  date?: string
  ctaLabel: string
  ctaUrl: string
  status: Status
  featured: boolean
  createdAt: string
}

// ─── Widget Filter Props ────────────────────────────────────────────────────────

export interface StoryFilter {
  ids?: string[]
  founderId?: string
  businessId?: string
  libraryItemId?: string
  locationId?: string
  topicId?: string
  industryId?: string
  expertiseId?: string
  contentType?: ContentType
  featured?: boolean
  status?: Status
  publicOnly?: boolean
  // publicOnly alone also excludes an unclaimed curated founder's own
  // stories — right for a general cross-founder listing (/stories, /join),
  // where a thin auto-published piece looks out of place next to real
  // founders' own photos, but wrong on that founder's OWN profile page,
  // where showing exactly these stories (From Around the Web) is the
  // entire point. Confirmed real: Rohit Bhargava's 4 published articles
  // vanished from his own page once this exclusion landed.
  includeUnclaimedCurated?: boolean
  seriesId?: string
  limit?: number
}

export interface FounderFilter {
  ids?: string[]
  locationId?: string
  industryId?: string
  topicId?: string
  expertiseId?: string
  featured?: boolean
  publicOnly?: boolean
  limit?: number
  // Matched against name/bio (case-insensitive substring) — see getFounders.
  searchQuery?: string
}

export interface BusinessFilter {
  ids?: string[]
  founderId?: string
  locationId?: string
  industryId?: string
  topicId?: string
  expertiseId?: string
  featured?: boolean
  publicOnly?: boolean
  limit?: number
}

export interface IdeaFilter {
  topicId?: string
  expertiseId?: string
  founderId?: string
  businessId?: string
  storyId?: string
  featured?: boolean
  publicOnly?: boolean
  limit?: number
}

export interface EventFilter {
  type?: NoticeType
  locationId?: string
  founderId?: string
  featured?: boolean
  limit?: number
}

export interface LibraryFilter {
  founderId?: string
  businessId?: string
  productType?: ProductType
  topicId?: string
  expertiseId?: string
  status?: LibraryStatus
  featured?: boolean
  limit?: number
}

// ─── Media ─────────────────────────────────────────────────────────────────────
// First-class Media object. Every approved asset in the Village knowledge graph.
// Imported content is always a suggestion until the founder approves it.

export type MediaType =
  | 'image' | 'video' | 'logo' | 'headshot' | 'cover'
  | 'product-photo' | 'speaking-photo' | 'screenshot' | 'reel'
  | 'carousel' | 'youtube-video' | 'podcast-art' | 'book-cover'
  | 'press-image' | 'document-preview'

export type AssetRole =
  | 'profile-photo' | 'founder-cover' | 'business-logo' | 'business-cover'
  | 'story-cover' | 'library-cover' | 'product-gallery' | 'service-cover'
  | 'speaking-proof' | 'testimonial-proof' | 'behind-the-scenes'
  | 'social-proof' | 'website-hero' | 'press-feature'
  | 'youtube-embed' | 'carousel-slide' | 'reel-preview' | 'series-cover'

export type SourceType =
  | 'manual-upload' | 'official-website' | 'linkedin' | 'instagram'
  | 'youtube' | 'tiktok' | 'amazon' | 'podcast' | 'speaker-page'
  | 'canva-publish' | 'system-generated'

export type ApprovalStatus = 'approved' | 'rejected' | 'needs-review' | 'pending'

// ─── Tracked Media Upload ────────────────────────────────────────────────────
// Media Upload Foundation — every file a founder (or CAPO, or a future
// connector) uploads gets one of these, backed by media_uploads
// (supabase/migrations/001 + 009). Distinct from `Media` below: that's the
// curated, admin-facing content library (many-to-many relations, still
// localStorage-only per migration 003's note); this is the raw upload
// record with one clean owner, used by the shared MediaUpload component.

export type TrackedMediaType = 'image' | 'video' | 'audio' | 'document'

export interface TrackedMedia {
  id: string
  founderId?: string
  businessId?: string
  storagePath: string
  publicUrl: string
  bucket: string
  mediaType: TrackedMediaType
  fileName: string
  fileSize?: number
  mimeType?: string
  altText?: string
  caption?: string
  credit?: string
  usageType?: AssetRole
  createdAt: string
  updatedAt: string
}

export interface Media {
  id: string
  slug: string
  title: string
  description?: string
  mediaType: MediaType
  assetRole: AssetRole
  sourceType: SourceType
  sourceUrl?: string        // Original URL where asset was discovered
  fileUrl: string           // Stored/placeholder asset URL
  thumbnailUrl?: string     // Thumbnail for video/reel assets
  altText: string           // Required for SEO/accessibility
  caption?: string
  credit?: string
  copyrightOwner?: string
  approved: boolean
  approvalStatus: ApprovalStatus
  featured: boolean
  relatedFounderIds: string[]
  relatedBusinessIds: string[]
  relatedStoryIds: string[]
  relatedLibraryItemIds: string[]
  relatedServiceIds: string[]
  relatedExpertiseIds: string[]
  relatedTopicIds: string[]
  createdAt: string
  updatedAt: string
}

// ─── Import Suggestion ─────────────────────────────────────────────────────────
// Suggested text fields discovered from public sources.
// Never published directly — always requires founder review.

export type ConfidenceLevel = 'high' | 'medium' | 'low'

export interface ImportSuggestion {
  id: string
  field: string             // e.g. 'bio', 'businessDescription', 'faq', 'serviceDescription'
  suggestedValue: string
  sourceUrl: string
  sourceType: SourceType
  confidenceLevel: ConfidenceLevel
  reviewStatus: ApprovalStatus
  approvedValue?: string    // Set when founder edits + approves
  relatedFounderId?: string
  relatedBusinessId?: string
  createdAt: string
}

// ─── Import Source ─────────────────────────────────────────────────────────────
// An entry point the curator uses to discover assets and text.

export interface ImportSource {
  id: string
  label: string
  sourceType: SourceType
  url: string
  relatedFounderId?: string
  relatedBusinessId?: string
  lastScannedAt?: string
  status: 'pending' | 'scanning' | 'complete' | 'error'
  discoveredMediaCount?: number
  discoveredSuggestionCount?: number
}

// ─── Media Filter ──────────────────────────────────────────────────────────────

export interface MediaFilter {
  founderId?: string
  businessId?: string
  mediaType?: MediaType
  assetRole?: AssetRole
  sourceType?: SourceType
  approvalStatus?: ApprovalStatus
  featured?: boolean
  limit?: number
}

// ─── Piazza Submission ─────────────────────────────────────────────────────────

export interface PiazzaSubmission {
  id: string
  title: string
  summary: string
  coverImage?: string
  contentTypes: ContentType[]
  reelUrl?: string
  blogContent?: string
  carouselImages?: string[]
  founderId: string
  businessId: string
  locationId: string
  industryId: string
  topicIds: string[]
  ctaLabel: string
  ctaUrl: string
  status: Status
  submittedAt: string
  distributedTo?: string[]
  extractedIdeaIds?: string[]
}

// ─── Village Graph — Relationships & Sources ────────────────────────────────────
// The generic connection layer every entity plugs into. Structural ownership
// (Founder owns Business, Story authored by Founder) stays a foreign key on the
// owning table — it never becomes a row here. This table is only for the
// relationships a foreign key can't express: cross-entity mentions, editorial
// recognition, and derived similarity. The Village Graph stores discoverability;
// operational systems (Partnership, CAPO) remain the source of truth for their
// own domains and are referenced, not duplicated, here.

export type GraphEntityType = 'founder' | 'business' | 'story' | 'idea' | 'source'

// Direction convention: every relationship points from the dependent entity
// toward the entity it depends on (child → parent/context) — e.g.
// `Business owned_by Founder`, `Story written_by Founder`, `Story featured_in Source`.
export type RelationshipType =
  | 'owned_by'      // Business → Founder (rare — usually the FK is enough; used when a business has no direct FK, e.g. co-owned)
  | 'written_by'    // Story → Founder
  | 'mentions'      // Story → Business | Founder
  | 'featured_in'   // Story | Founder | Business → Source
  | 'imported_from' // Story | Media → Source
  | 'created_with'  // Story → Source (e.g. CULO)
  | 'works_with'    // Founder → Founder

// Who/what created this relationship — makes debugging and trust attribution possible.
export type RelationshipOrigin = 'founder' | 'capo' | 'import' | 'village_intelligence' | 'migration'

export interface Relationship {
  id: string
  fromType: GraphEntityType
  fromId: string
  toType: GraphEntityType
  toId: string
  relationshipType: RelationshipType
  why?: string          // Generated from the same computation that created the edge — never hand-authored editorial text.
  confidence: number    // 0–1. Explicit relationships are always 1. Derived relationships (not stored — see previewIdeaImpact-style computation) use their real overlap score.
  origin: RelationshipOrigin
  metadata?: Record<string, unknown>
  createdAt: string
}

export interface RelationshipInput {
  fromType: GraphEntityType
  fromId: string
  toType: GraphEntityType
  toId: string
  relationshipType: RelationshipType
  why?: string
  confidence?: number
  origin: RelationshipOrigin
  metadata?: Record<string, unknown>
}

// A canonical, un-owned reference point relationships can point to — the same
// tier as Topic/Industry/Location, not an owned/permissioned entity like a
// Publisher would be. Created by CAPO only (see Sprint: Editorial & Sources).
export type VillageSourceKind = 'publication' | 'platform' | 'community' | 'person' | 'brand'

export interface VillageSource {
  id: string
  slug: string
  name: string
  kind: VillageSourceKind
  url?: string
  createdAt: string
}
