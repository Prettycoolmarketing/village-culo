// ─── Village Import Format (VIF) ─────────────────────────────────────────────
// Structured JSON schema for bulk-importing founder profiles into CULO Village.
// Designed to be output by Claude, ChatGPT, Sellable AI, or manual curation.

export type VIFSource = 'claude' | 'chatgpt' | 'sellable-ai' | 'manual' | 'csv' | 'other'
export type VIFContentStatus = 'draft' | 'published' | 'featured'
export type VIFRecommendationType =
  | 'software' | 'book' | 'product' | 'business'
  | 'course' | 'service' | 'community' | 'other'

export interface VillageImportPackage {
  id?: string
  batchName: string
  createdAt?: string
  source?: VIFSource
  founders: VillageImportFounder[]
}

export interface VillageImportFounder {
  fullName: string
  preferredName?: string
  slug?: string
  headline?: string
  bio?: string
  country?: string
  state?: string
  city?: string
  website?: string
  linkedinUrl?: string
  youtubeUrl?: string
  instagramUrl?: string
  tiktokUrl?: string
  podcastUrl?: string
  newsletterUrl?: string
  // A real contact email found for a candidate with no LinkedIn (see the
  // curation workflow's Step 2/3) — sets Founder.claimEmail, which the
  // app's own claim resolution (getCurrentFounder, step 4) already checks:
  // the real person signing up with this exact email auto-links to this
  // curated profile, no separate claim step needed. Distinct from any
  // login credential — this founder has no account yet either way.
  claimEmail?: string
  profileImageUrl?: string
  // A curator's own synthesis of the specific, factual detail in the
  // founder's actual podcast/YouTube/article content — real numbers, dates,
  // named entities, written in the curator's own words from what they read
  // or watched — not the founder's own scraped wording. This is what a
  // published article's real substance is built from (see
  // buildContentItemBody); a generic Bio field alone reads as a stub.
  keyFacts?: string
  topics?: string[]
  industries?: string[]
  notes?: string
  businesses?: VillageImportBusiness[]
  content?: VillageImportContent[]
  books?: VillageImportBook[]
  courses?: VillageImportCourse[]
  events?: VillageImportEvent[]
  communities?: VillageImportCommunity[]
  speakingTopics?: string[]
  recommendations?: VillageImportRecommendation[]
  sourceLinks?: string[]
}

export interface VillageImportBusiness {
  name: string
  slug?: string
  website?: string
  description?: string
  industry?: string
  role?: string
  logoUrl?: string
  location?: string
}

export interface VillageImportContent {
  title: string
  url: string
  platform?: string
  description?: string
  publishedAt?: string
  businessName?: string
  topics?: string[]
  locations?: string[]
  status?: VIFContentStatus
}

export interface VillageImportBook {
  title: string
  url?: string
  description?: string
}

export interface VillageImportCourse {
  title: string
  url?: string
  description?: string
}

export interface VillageImportEvent {
  name: string
  url?: string
  description?: string
  date?: string
  location?: string
}

export interface VillageImportCommunity {
  name: string
  url?: string
  description?: string
}

export interface VillageImportRecommendation {
  name: string
  type?: VIFRecommendationType
  url?: string
  notes?: string
}

// ─── Validation ───────────────────────────────────────────────────────────────

export interface VIFFounderPreview {
  index: number
  displayName: string
  resolvedSlug: string
  businessCount: number
  contentCount: number
  isDuplicate: boolean
  errors: string[]
  warnings: string[]
}

export interface VIFValidationResult {
  isValid: boolean
  founderCount: number
  totalBusinesses: number
  totalContent: number
  founders: VIFFounderPreview[]
  globalErrors: string[]
  globalWarnings: string[]
}

// ─── Import options ───────────────────────────────────────────────────────────

export interface VIFImportOptions {
  publishContent: boolean
  runIntelligence: boolean
  createBusinesses: boolean
  overwriteDuplicates: boolean
  skipDuplicates: boolean
  // Turns each piece of published content into a real Story (its own page,
  // blog, SEO/JSON-LD) at import time, not just a raw embedded card — see
  // buildStoryFromImport in services/publishStory.ts. Only applies when a
  // content entry's description has enough real substance to make a
  // genuine blog from (see MIN_AUTO_PUBLISH_DESCRIPTION_LENGTH); a bare
  // title-and-URL with nothing else stays an ImportedContent-only embed
  // rather than becoming a thin, empty-looking article page.
  autoPublishAsStories: boolean
  // For any YouTube content entry, best-effort fetch the video's own
  // caption track and write a real third-person article from it via
  // generate-transcript-article — the same writer behind the dashboard's
  // manual "Paste a transcript" box, just automatic per-video instead of
  // staff pasting it in one at a time. Silently falls back to the normal
  // generated description when a video has no captions available; never
  // blocks the rest of the batch. On by default — a bulk-imported YouTube
  // item with no real article is functionally useless (just a bio/description
  // stub), and nothing goes live automatically anyway since publishContent
  // stays off by default (see autoPublishAsStories for that separate
  // decision) — so it's safe to default to actually attempting the write.
  fetchYoutubeTranscripts: boolean
}

export const DEFAULT_IMPORT_OPTIONS: VIFImportOptions = {
  // Off by default — nothing a curated batch brings in goes live anywhere
  // (not the founder's content, and per the founder's own status below, not
  // even their profile listing) until a real person has actually looked at
  // it and pressed Publish. Staff can still tick this on for a batch
  // they've already fully vetted, but importing shouldn't silently publish
  // by default.
  publishContent: false,
  runIntelligence: true,
  // Off by default — a curated founder's business rarely has enough real
  // content behind it (no real description, no offers, often no logo) to
  // justify its own public page; it reads as unfinished rather than
  // credible. The business name/website is still kept on the founder's own
  // record for identification (see buildSupplementaryNotes' BUSINESS line)
  // — the founder builds their real business page themselves once they
  // claim their profile. Staff can still tick this on per-batch when a
  // business genuinely has enough to show.
  createBusinesses: false,
  overwriteDuplicates: false,
  skipDuplicates: true,
  autoPublishAsStories: true,
  fetchYoutubeTranscripts: true,
}

// ─── Import result ────────────────────────────────────────────────────────────

export interface VIFImportedFounder {
  id: string
  name: string
  slug: string
}

export interface VIFImportResult {
  created: VIFImportedFounder[]
  skipped: string[]
  errors: { name: string; error: string }[]
  businessesCreated: number
  contentCreated: number
  intelGenerated: number
  storiesCreated: number
}
