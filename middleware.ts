// Vercel Edge Middleware — serves a real, server-rendered snapshot of
// public content pages to search/AI crawlers, while every human browser
// still gets the normal React SPA untouched.
//
// Why this exists: this app is a pure client-rendered SPA (Vite + React,
// no SSR/prerendering). Every page's actual title, meta description and
// JSON-LD structured data are injected by usePageMeta() *after* React
// mounts and runs. A crawler that doesn't execute JavaScript — which
// includes most AI/LLM crawlers (GPTBot, ClaudeBot, PerplexityBot, etc.)
// and, at scale, a meaningful share of traditional search crawlers too —
// sees nothing but the one generic title/description in index.html for
// every single URL on the site. No amount of per-page SEO work in the
// React code reaches them. This middleware is the fix: for known bot
// user agents requesting a public content route, it fetches the same
// row the client would (using the public anon key, respecting the exact
// same RLS "published only" policies already in place) and returns a
// minimal real HTML document with the actual title, description,
// Open Graph tags, JSON-LD, and visible text content already in the
// response body — no JavaScript execution required to see any of it.
//
// Anon key + URL below are intentionally not secret — they're the same
// values already shipped in the public client JS bundle, protected by
// Supabase RLS rather than by being hidden.

export const config = {
  runtime: 'nodejs',
  matcher: [
    '/', '/speaker', '/stories', '/library', '/how-culo-works', '/stories/:slug', '/founders/:slug', '/businesses/:slug',
    '/ideas/:slug', '/series/:slug', '/editorial/:slug', '/library/:slug',
    '/topics/:slug', '/articles/:id', '/founders/:slug/rss.xml',
  ],
}

const SUPABASE_URL = 'https://vptbswxntuycbgqnduab.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_TMC5OCu3gczdMXgjoqmGnA_3W2BbJpe'
const SITE_NAME = 'CULO Village'
const SITE_ORIGIN = 'https://www.culovillage.com'
// Used whenever a page has no real photo/cover of its own — a link preview
// with no image at all reads as broken on LinkedIn/Slack/etc; the brand
// mark is at least recognisable and consistent, same fallback the app's
// own React pages already use for a founder with no cover photo.
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/culo-brand-cover.png`
// Mirrors MIN_INDEXABLE_ITEMS in src/pages/LibraryPage.tsx and
// MIN_LIBRARY_ITEMS in supabase/functions/sitemap — the Library hub asks
// crawlers not to index it below this count, so it can't keep outranking
// the real content hub (Stories) while it only has a couple of items.
const MIN_LIBRARY_ITEMS = 3

// og:image (and most crawlers' image handling generally) requires an
// absolute URL — a founder/story cover saved as a relative app path
// (e.g. '/assets/culo-brand-cover.png') would otherwise resolve against
// the crawler's own notion of "current page," not this site.
function absUrl(src) {
  if (!src) return undefined
  if (/^https?:\/\//i.test(src)) return src
  return `${SITE_ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`
}

// LinkedIn (and most other platforms) flags a meta description under 100
// characters as too thin for a real preview — a short, punchy Summary (the
// kind a founder is actively encouraged to write) was failing that on its
// own despite there being plenty more real content in the Blog to draw
// from. Pads a short summary out with the blog body rather than replacing
// it, so the founder's own wording still leads. Mirrors
// src/utils/seo.ts's deriveSeoDescription — duplicated, not imported,
// since this file can't reach into the React src tree.
function padDescription(summary, blog) {
  const cleanSummary = (summary || '').trim()
  const cleanBlog = (blog || '').trim()
  if (!cleanSummary) return cleanBlog
  if (cleanSummary.length >= 100) return cleanSummary
  const padding = cleanBlog && !cleanBlog.startsWith(cleanSummary) ? ` ${cleanBlog}` : ''
  return `${cleanSummary}${padding}`
}

// Mirrors src/data/topics.ts (name + description only — `count` isn't
// needed for a crawler snapshot). Topics aren't a Supabase table: they're
// this curated list plus whatever slug/name a founder types onto their own
// Story, so a topic page can be "rich" even with no curated entry here as
// long as at least one published Story carries that topic — same rule
// TopicPage.tsx itself uses (`isRich`).
// Mirrors src/pages/TopicPage.tsx's exported MIN_TOPIC_STORIES — keep both
// in sync by hand (middleware.ts can't import from src/pages, same reason
// TOPICS above is a duplicated copy, not an import). This constant was
// missing here entirely before: the gate below only ever checked
// matching.length === 0, with no floor at all, so a topic thin enough that
// TopicPage.tsx itself showed real visitors "Nothing here yet" was still
// served to Googlebot as a genuine, fully-indexed CollectionPage with a
// real title, description and JSON-LD — bots and real visitors seeing
// different content for the same URL. Confirmed real once the threshold
// was raised from 3 to 15: most "live" topic pages would have stayed
// crawlable here even after going offline for real visitors.
const MIN_TOPIC_STORIES = 15

const TOPICS: Record<string, { name: string; description: string }> = {
  'ai-marketing': { name: 'AI Marketing', description: 'Using artificial intelligence to create, distribute and optimise content.' },
  'founder-storytelling': { name: 'Founder Storytelling', description: 'How founders use their personal stories to build trust and authority.' },
  'content-systems': { name: 'Content Systems', description: 'Repeatable systems that make content creation consistent and scalable.' },
  'camera-roll-marketing': { name: 'Camera Roll Marketing', description: 'Using everyday footage from your phone as marketing content.' },
  'canva-workflows': { name: 'Canva Workflows', description: 'Efficient design and publishing workflows built inside Canva.' },
  'short-form-video': { name: 'Short Form Video', description: 'Reels, TikTok and YouTube Shorts strategy for founders.' },
  'personal-brand': { name: 'Personal Brand', description: 'Building a recognised and trusted name in your industry.' },
  'local-marketing': { name: 'Local Marketing', description: 'Marketing strategies that work for location-based businesses.' },
  authenticity: { name: 'Authenticity', description: 'Why showing up as yourself builds deeper connections with your audience.' },
  'content-strategy': { name: 'Content Strategy', description: 'Planning and executing content that serves a clear business goal.' },
  'social-media': { name: 'Social Media', description: 'Platform-specific strategy and distribution.' },
  'email-marketing': { name: 'Email Marketing', description: 'Building and nurturing an audience through email.' },
  'lead-generation': { name: 'Lead Generation', description: 'Turning content into clients and customers.' },
  entrepreneurship: { name: 'Entrepreneurship', description: 'The realities and lessons of building a business.' },
  photography: { name: 'Photography', description: 'Using photography as a storytelling and marketing tool.' },
  'health-and-wellness': { name: 'Health & Wellness', description: 'Physical and mental wellbeing services, from allied health to holistic care.' },
  fitness: { name: 'Fitness', description: 'Training, coaching and movement-based businesses.' },
  'beauty-and-skincare': { name: 'Beauty & Skincare', description: 'Salons, skincare brands and beauty services.' },
  'fashion-and-retail': { name: 'Fashion & Retail', description: 'Clothing, accessories and physical or online retail.' },
  'food-and-hospitality': { name: 'Food & Hospitality', description: 'Cafes, restaurants, catering and food producers.' },
  'trades-and-construction': { name: 'Trades & Construction', description: 'Builders, tradespeople and construction businesses.' },
  'real-estate': { name: 'Real Estate', description: 'Property sales, management and investment.' },
  'finance-and-accounting': { name: 'Finance & Accounting', description: 'Bookkeeping, accounting, lending and financial advice.' },
  legal: { name: 'Legal', description: 'Legal services and advice for individuals and businesses.' },
  'education-and-training': { name: 'Education & Training', description: 'Tutoring, courses, coaching and skills training.' },
  technology: { name: 'Technology', description: 'Software, apps and tech-driven products or services.' },
  'creative-arts': { name: 'Creative Arts', description: 'Design, art, music and other creative practices.' },
  events: { name: 'Events', description: 'Event planning, styling and production.' },
  'parenting-and-family': { name: 'Parenting & Family', description: 'Products and services for parents, kids and families.' },
  'disability-support': { name: 'Disability Support', description: 'NDIS and other disability support services.' },
  sustainability: { name: 'Sustainability', description: 'Eco-conscious products, services and practices.' },
  'travel-and-tourism': { name: 'Travel & Tourism', description: 'Travel planning, tours and hospitality experiences.' },
  automotive: { name: 'Automotive', description: 'Vehicle sales, servicing and related businesses.' },
  'pets-and-animals': { name: 'Pets & Animals', description: 'Pet care, training and animal-related services.' },
  'nonprofit-and-community': { name: 'Nonprofit & Community', description: 'Charities, community groups and social enterprises.' },
  'home-and-interiors': { name: 'Home & Interiors', description: 'Interior design, homewares and home services.' },
}

// Matches the crawlers that actually can't (or don't reliably) execute
// JavaScript — this is the whole reason this middleware exists. Extend
// this list as new AI/search crawlers show up.
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|linkedinbot|twitterbot|slackbot|discordbot|whatsapp|telegrambot|embedly|quora link preview|pinterest|gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|perplexitybot|ccbot|google-extended|applebot|bytespider|diffbot|yandex|baiduspider/i

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

async function fetchPublicRow(table, slug, extraFilter) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=data&slug=eq.${encodeURIComponent(slug)}${extraFilter}&limit=1`
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  })
  if (!res.ok) return null
  const rows = await res.json()
  return rows[0]?.data ?? null
}

async function fetchRowById(table, id, extraFilter = '') {
  if (!id) return null
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=data&id=eq.${encodeURIComponent(id)}${extraFilter}&limit=1`
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  })
  if (!res.ok) return null
  const rows = await res.json()
  return rows[0]?.data ?? null
}

// A human visitor already sees "Published founder stories connected to
// this business" on BusinessProfilePage.tsx — the bot snapshot had no
// equivalent at all (confirmed live: empty), so a crawler landing on a
// business page had no path to the articles that actually belong to it.
// Uses the real business_id column (not data->>businessId) since that's
// the column every other write path keeps in sync for exactly this kind
// of query.
async function fetchStoriesForBusiness(businessId, limit = 20) {
  if (!businessId) return []
  const url = `${SUPABASE_URL}/rest/v1/stories?select=data&business_id=eq.${encodeURIComponent(businessId)}&status=in.(published,featured)&order=published_at.desc.nullslast&limit=${limit}`
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  })
  if (!res.ok) return []
  const rows = await res.json()
  return rows.map(r => r.data).filter(Boolean)
}

// Backs the /founders/:slug/rss.xml feed below — same real founder_id
// column and published/featured-only filter as fetchStoriesForBusiness.
async function fetchStoriesForFounder(founderId, limit = 50) {
  if (!founderId) return []
  const url = `${SUPABASE_URL}/rest/v1/stories?select=data&founder_id=eq.${encodeURIComponent(founderId)}&status=in.(published,featured)&order=published_at.desc.nullslast&limit=${limit}`
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  })
  if (!res.ok) return []
  const rows = await res.json()
  return rows.map(r => r.data).filter(Boolean)
}

function escapeXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

// A founder's own feed of their already-published Village articles, so
// anyone (a reader, another site, an RSS aggregator) can subscribe and get
// notified as new ones go up — distinct from every /:slug/rss import
// elsewhere in this app, which reads a feed *in*. This one is read *out*.
function buildFounderRssXml(founder, stories) {
  const feedUrl = `${SITE_ORIGIN}/founders/${founder.slug}/rss.xml`
  const pageUrl = `${SITE_ORIGIN}/founders/${founder.slug}`
  const items = stories.map(story => {
    const link = `${SITE_ORIGIN}/stories/${story.slug}`
    // RSS pubDate needs RFC 822 — publishedAt/createdAt are plain
    // YYYY-MM-DD strings, which Date() parses as UTC midnight.
    const dateSource = story.publishedAt || story.createdAt
    const pubDate = dateSource ? new Date(dateSource).toUTCString() : undefined
    return `  <item>
    <title>${escapeXml(story.title)}</title>
    <link>${escapeXml(link)}</link>
    <guid isPermaLink="true">${escapeXml(link)}</guid>
    ${pubDate ? `<pubDate>${pubDate}</pubDate>` : ''}
    <description>${escapeXml(story.summary || '')}</description>
  </item>`
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeXml(founder.name)} — The Culo Village</title>
  <link>${escapeXml(pageUrl)}</link>
  <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
  <description>${escapeXml(`Published stories from ${founder.name} on The Culo Village.`)}</description>
  <language>en-au</language>
${items}
</channel>
</rss>`
}

function renderDocument({ title, description, path, ogType, jsonLd, bodyHtml, image, noindex = false }) {
  const canonical = `${SITE_ORIGIN}${path}`
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME
  // Falls back to the brand mark rather than omitting the tag entirely —
  // this is the actual bug being fixed: no og:image at all (for any route)
  // meant every shared link, on LinkedIn/Facebook/Slack/etc, showed no
  // preview image, not even a generic branded one.
  const ogImage = absUrl(image) || DEFAULT_OG_IMAGE
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml((description || '').slice(0, 160))}" />
<meta name="msvalidate.01" content="91AEBDFD5368927A4F1C85A914E323A1" />
${noindex ? '<meta name="robots" content="noindex, follow" />\n' : ''}<link rel="canonical" href="${escapeHtml(canonical)}" />
<meta property="og:type" content="${ogType}" />
<meta property="og:title" content="${escapeHtml(title || SITE_NAME)}" />
<meta property="og:description" content="${escapeHtml((description || '').slice(0, 200))}" />
<meta property="og:url" content="${escapeHtml(canonical)}" />
<meta property="og:image" content="${escapeHtml(ogImage)}" />
<meta property="og:image:secure_url" content="${escapeHtml(ogImage)}" />
<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title || SITE_NAME)}" />
<meta name="twitter:description" content="${escapeHtml((description || '').slice(0, 200))}" />
<meta name="twitter:image" content="${escapeHtml(ogImage)}" />
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ''}
</head>
<body>
${bodyHtml}
</body>
</html>`
}

// Every "row not found" branch below used to just `return` with nothing,
// falling through to the plain SPA rewrite — which Vercel always serves
// with a 200 status (vercel.json rewrites everything unmatched to
// index.html, no server routing to 404 from). For a crawler specifically
// (the only audience this middleware ever runs for — see the BOT_UA gate
// below), that's a real page confirmed real in Google Search Console as
// "Soft 404": a dead/renamed/mistyped slug returning 200 with no real
// content reads as broken, not as a clean 404. A genuine 404 status here
// fixes it for every crawler recrawl going forward.
function notFoundResponse(path) {
  const html = renderDocument({
    title: 'Page not found', description: 'This page doesn’t exist or is no longer available.',
    path, ogType: 'website', jsonLd: undefined, bodyHtml: '<h1>Page not found</h1><p>This page doesn’t exist or is no longer available.</p>',
    image: undefined, noindex: true,
  })
  return new Response(html, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } })
}

// Mirrors src/utils/affiliateLinks.tsx's applyInlineLinks — this file can't
// import from src/, so the [text](url) parsing is duplicated here. Without
// this, a deliberate editorial link (e.g. a story linking to a related
// article or a business profile) rendered as real text here before — now
// that blog bodies can contain [text](url) syntax, every crawler reading
// this snapshot would otherwise see the literal bracket syntax as plain
// text instead of a link.
const INLINE_LINK_PATTERN = /\[([^\]]+)\]\((\/[^\s)]+|https?:\/\/[^\s)]+)\)/g
function textToHtmlWithLinks(text) {
  const parts = String(text ?? '').split(INLINE_LINK_PATTERN)
  if (parts.length === 1) return escapeHtml(text)
  let html = ''
  for (let i = 0; i < parts.length; i += 3) {
    html += escapeHtml(parts[i] ?? '')
    const anchorText = parts[i + 1]
    const href = parts[i + 2]
    if (anchorText === undefined || href === undefined) continue
    const isInternal = href.startsWith('/')
    html += `<a href="${escapeHtml(href)}"${isInternal ? '' : ' target="_blank" rel="noopener noreferrer"'}>${escapeHtml(anchorText)}</a>`
  }
  return html
}

// Plain paragraphs only — matches how founder.bio (FounderProfilePage),
// business.description (BusinessProfilePage), imported_content.description
// (ArticlePage) and feature.intro (EditorialDetailPage) actually render in
// React: a blank-line-split, whitespace-preserved text dump with no
// markdown or link parsing at all. Keep this one plain rather than richer —
// giving a bot real headings/lists/links here that a human visitor never
// sees would be a NEW mismatch in the other direction. Only story.blog
// genuinely has rich formatting in React (see blogToHtml below); every
// other caller stays exactly as before.
function textToParagraphs(text) {
  return (text || '')
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${escapeHtml(p)}</p>`)
    .join('\n')
}

// Mirrors src/pages/StoryDetailPage.tsx's BlogContent — this file can't
// import from src/, so the markdown-lite parsing (## headings, **bold**,
// - lists, [text](url) links, plain paragraphs) is duplicated here. Used
// only for story.blog, the one content type that actually gets this rich
// treatment in React — before this, every crawler reading this snapshot
// (which is most AI/LLM crawlers, and a meaningful share of search ones)
// saw the literal "## " / "**" / "- " / "[x](y)" characters as plain text
// inside one flat paragraph instead of the real headings/lists/links a
// human visitor sees.
function blogToHtml(text) {
  const lines = (text || '').split('\n')
  const html = []
  let listBuffer = []
  const flushList = () => {
    if (listBuffer.length > 0) {
      html.push(`<ul>${listBuffer.map(item => `<li>${textToHtmlWithLinks(item)}</li>`).join('')}</ul>`)
      listBuffer = []
    }
  }
  for (const raw of lines) {
    const line = raw.trim()
    if (line.startsWith('## ')) {
      flushList()
      html.push(`<h2>${escapeHtml(line.slice(3))}</h2>`)
    } else if (line.startsWith('**') && line.endsWith('**') && line.length > 3) {
      flushList()
      html.push(`<p><strong>${escapeHtml(line.slice(2, -2))}</strong></p>`)
    } else if (line.startsWith('- ')) {
      listBuffer.push(line.slice(2))
    } else if (line === '') {
      flushList()
    } else {
      flushList()
      html.push(`<p>${textToHtmlWithLinks(line)}</p>`)
    }
  }
  flushList()
  return html.join('\n')
}

export default async function middleware(request) {
  const url = new URL(request.url)

  // /founders/:slug/rss.xml — a real feed, meant for feed readers and
  // aggregators (Feedly, NetNewsWire, a site's own "subscribe" button),
  // not just crawlers — so this is handled before the BOT_UA gate below,
  // which exists only to snapshot HTML pages for JS-blind bots.
  const rssMatch = url.pathname.match(/^\/founders\/([^/]+)\/rss\.xml$/)
  if (rssMatch) {
    const founder = await fetchPublicRow('founders', rssMatch[1], '&status=in.(published,featured)')
    if (!founder) return notFoundResponse(url.pathname)
    const stories = await fetchStoriesForFounder(founder.id)
    const xml = buildFounderRssXml(founder, stories)
    return new Response(xml, {
      headers: {
        'content-type': 'application/rss+xml; charset=utf-8',
        'cache-control': 'public, s-maxage=1800, stale-while-revalidate=3600',
      },
    })
  }

  const ua = request.headers.get('user-agent') || ''
  if (!BOT_UA.test(ua)) return // humans (and unrecognised UAs) get the normal SPA

  const [, section, slug] = url.pathname.split('/')

  // prettycoolmarketing.com shares this project but is its own one-page site
  // (see src/main.tsx) — a crawler must never get the Village homepage
  // snapshot for it. Serve a small real-HTML version of that page instead.
  if (/(^|\.)prettycoolmarketing\.com$/i.test(url.hostname)) {
    if (url.pathname !== '/') return
    const title = 'Pretty Cool Marketing'
    const description = 'Pretty Cool Marketing builds content systems for Australian founders, turning raw footage, stories and expertise into reels, blogs and strategic social media content.'
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>` +
      `<meta name="description" content="${description}">` +
      `<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">` +
      `<meta property="og:image" content="https://www.prettycoolmarketing.com/assets/pcm/glamping.jpg">` +
      `<meta property="og:url" content="https://www.prettycoolmarketing.com/"><link rel="canonical" href="https://www.prettycoolmarketing.com/"></head>` +
      `<body><h1>Your brand deserves to be seen everywhere.</h1>` +
      `<p>We turn your photos, stories, and chaos into a content engine that builds visibility, trust, and sales. Australia-wide. Limited spots monthly. Travel options available.</p>` +
      `<h2>Social Media Management</h2><h2>Digital Marketing Operations</h2>` +
      `<h2>Meet the founder: Shakas</h2><p>Founder of Pretty Cool Marketing: 15+ years behind the camera, multiple successful businesses built from scratch, and a team ready to partner with you on branded content creation, multi-archetype reel editing and automated content systems.</p>` +
      `<p><a href="https://www.culovillage.com/marketing">Explore services</a> · <a href="https://www.culovillage.com">The Culo Village</a></p></body></html>`,
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, s-maxage=3600' } },
    )
  }

  try {
    // Homepage — the one route every crawler hits first, and until now the
    // one place this whole middleware didn't cover. A bot landing on "/"
    // saw the bare SPA shell (no H1, no text, no links) and never even
    // discovered the routes above exist to crawl. Real title/H1/body copy
    // plus real hrefs into Stories/Founders/Businesses/Ideas gives it
    // somewhere to go from the very first request.
    if (url.pathname === '/') {
      const [storiesRes, foundersRes, businessesRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/stories?select=data&status=in.(published,featured)&order=created_at.desc&limit=12`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }),
        fetch(`${SUPABASE_URL}/rest/v1/founders?select=data&status=in.(published,featured)&limit=12`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }),
        fetch(`${SUPABASE_URL}/rest/v1/businesses?select=data&status=in.(published,featured)&limit=12`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }),
      ])
      const stories: any[]    = storiesRes.ok    ? (await storiesRes.json()).map((r: any) => r.data)    : []
      const founders: any[]   = foundersRes.ok   ? (await foundersRes.json()).map((r: any) => r.data)   : []
      const businesses: any[] = businessesRes.ok ? (await businessesRes.json()).map((r: any) => r.data) : []

      const title = 'CULO Village'
      const description = "Explore stories, ideas, businesses and people publishing real knowledge through CULO. Discover founders across Australia."
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: title,
        description,
        url: 'https://www.culovillage.com/',
      }
      const linkList = (items: any[], base: string, label: (i: any) => string) => items.length > 0
        ? `<ul>\n${items.map(i => `<li><a href="${base}/${escapeHtml(i.slug)}">${escapeHtml(label(i))}</a></li>`).join('\n')}\n</ul>`
        : ''
      const bodyHtml = `
<article>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
<p>CULO Village brings the work founders have already created — YouTube videos, podcasts, blogs, Instagram posts, Canva designs and stories — into one connected place, without taking it away from where it already lives. It connects the pieces, gives them context, and helps turn years of scattered posts into a body of work that shows who a founder is, what they know and what they've built.</p>
<nav>
<h2>Explore the Village</h2>
<ul>
<li><a href="/stories">Stories</a> — founder stories, behind-the-scenes and lessons learned</li>
<li><a href="/founders">Founders</a> — every founder publishing through the Village</li>
<li><a href="/businesses">Businesses</a> — the businesses founders have built</li>
<li><a href="/ideas">Ideas</a> — extracted knowledge and insights that span many founders and stories</li>
<li><a href="/library">Library</a> — courses, guides and resources founders have published</li>
</ul>
</nav>
${stories.length > 0 ? `<section>\n<h2>Recent Stories</h2>\n${linkList(stories, '/stories', (s: any) => s.title)}\n</section>` : ''}
${founders.length > 0 ? `<section>\n<h2>Founders</h2>\n${linkList(founders, '/founders', (f: any) => f.name)}\n</section>` : ''}
${businesses.length > 0 ? `<section>\n<h2>Businesses</h2>\n${linkList(businesses, '/businesses', (b: any) => b.name)}\n</section>` : ''}
</article>`
      // renderDocument appends " | CULO Village" to a truthy title — fine
      // for every other page, but would double up to "CULO Village | CULO
      // Village" here. Passing undefined lets it fall back to the bare
      // site name, while the H1 above still reads "CULO Village".
      const html = renderDocument({
        title: undefined, description, path: '/', ogType: 'website', jsonLd, bodyHtml, image: undefined,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    // /stories and /library — previously neither was in `matcher` at all,
    // so a non-JS crawler landing on either saw the bare index.html shell
    // and fell back to its generic site-wide description. That's exactly
    // what made Google show the Library hub (thin, one item) with the same
    // description as the homepage, with no stronger Stories page to
    // differentiate against. Stories is the real content hub and gets a
    // description written to stand on its own; Library is explicitly asked
    // not to be indexed while it's this thin (mirrors MIN_INDEXABLE_ITEMS
    // in src/pages/LibraryPage.tsx and MIN_LIBRARY_ITEMS in the sitemap
    // function).
    if (url.pathname === '/stories') {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/stories?select=data&status=in.(published,featured)&order=created_at.desc&limit=30`,
        { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
      )
      const stories: any[] = res.ok ? (await res.json()).map((r: any) => r.data) : []
      const title = 'Stories'
      const description = 'Real founder stories from across Australia — behind-the-scenes lessons, wins and setbacks, told by the people who built the business, not written about them.'
      const jsonLd = {
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description,
        url: `${SITE_ORIGIN}/stories`,
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
${stories.length > 0 ? `<ul>\n${stories.map((s: any) => `<li><a href="/stories/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a>${s.summary ? ` — ${escapeHtml(s.summary)}` : ''}</li>`).join('\n')}\n</ul>` : ''}
</article>`
      const html = renderDocument({ title, description, path: '/stories', ogType: 'website', jsonLd, bodyHtml, image: undefined })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (url.pathname === '/library') {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/library_items?select=data&status=neq.archived&order=created_at.desc&limit=30`,
        { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
      )
      const items: any[] = res.ok ? (await res.json()).map((r: any) => r.data) : []
      const title = 'Library'
      const description = 'Workbooks, guides, templates and courses published by founders through CULO Village.'
      const jsonLd = {
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description,
        url: `${SITE_ORIGIN}/library`,
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
${items.length > 0 ? `<ul>\n${items.map((i: any) => `<li><a href="/library/${escapeHtml(i.slug)}">${escapeHtml(i.title)}</a></li>`).join('\n')}\n</ul>` : ''}
</article>`
      const html = renderDocument({
        title, description, path: '/library', ogType: 'website', jsonLd, bodyHtml, image: undefined,
        noindex: items.length < MIN_LIBRARY_ITEMS,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    // /how-culo-works — static (no DB fetch needed), but a real
    // FAQPage-schema snapshot is exactly the kind of content an AI answer
    // engine weights when deciding whether to cite CULO as a source at
    // all, not just an individual founder page. Mirrors src/pages/
    // HowCuloWorksPage.tsx's FAQ content — kept in sync by hand since this
    // file can't import from the React src tree.
    if (url.pathname === '/how-culo-works') {
      const title = 'How CULO Works'
      const description = 'How CULO finds, verifies and publishes founder stories — the research, the editorial standard, and how to get listed.'
      const faqs = [
        { q: 'What is CULO Village?', a: 'CULO Village is a directory of Australian founders, their stories and the work they’ve already made, brought together in one place built to be found by search engines and AI tools.' },
        { q: 'How are founder profiles researched?', a: 'CULO finds what’s genuinely public and verifiable about a founder, then writes only from what that research confirmed — every piece is audited a second time. A clean audit can publish automatically; anything the audit flags waits for a real person to review first.' },
        { q: 'Can I edit or remove my profile?', a: 'Yes — full control, any time, free.' },
        { q: 'Does CULO ever publish anything I didn’t say or do?', a: 'No — every piece is sourced and attributed to the founder, never stated as flat fact; nothing is invented.' },
      ]
      const jsonLd = {
        '@context': 'https://schema.org', '@type': 'FAQPage',
        mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
<section>
<h2>How an article gets made</h2>
<ol>
<li>Research — CULO finds what's genuinely public and verifiable about a founder and separates confirmed fact from anything that can't be verified.</li>
<li>Writing — every piece is written only from what research confirmed; nothing is invented.</li>
<li>Audit — every piece is checked a second time against the same source material it was written from.</li>
<li>Human review — a real person reviews anything the audit flags before it goes live.</li>
<li>Publish — the piece goes live under a "Written by Culo" byline.</li>
</ol>
</section>
<section>
<h2>Frequently asked</h2>
${faqs.map(f => `<h3>${escapeHtml(f.q)}</h3>\n<p>${escapeHtml(f.a)}</p>`).join('\n')}
</section>
</article>`
      const html = renderDocument({ title, description, path: '/how-culo-works', ogType: 'website', jsonLd, bodyHtml, image: undefined })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    // /speaker — the one link handed to a podcast booker, journalist or
    // conference organiser. Same reasoning as the founder-page sameAs fix
    // above, at the entity level: an AI reading this page should come away
    // with the founder's name, her real LinkedIn, and every real business
    // domain she operates, all corroborating each other as one identity.
    if (url.pathname === '/speaker') {
      const founder = await fetchPublicRow('founders', 'shakas-designer', '&status=in.(published,featured)')
      if (!founder) return notFoundResponse(url.pathname)
      const [bizRes, storiesCountRes, importsCountRes, bookingRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/businesses?select=data&founder_id=eq.${founder.id ? encodeURIComponent(founder.id) : ''}`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }),
        fetch(`${SUPABASE_URL}/rest/v1/stories?select=id&status=in.(published,featured)`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Prefer: 'count=exact' } }),
        fetch(`${SUPABASE_URL}/rest/v1/imported_content?select=id`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Prefer: 'count=exact' } }),
        fetch(`${SUPABASE_URL}/rest/v1/publisher_partner_profiles?select=data&founder_id=eq.${founder.id ? encodeURIComponent(founder.id) : ''}&limit=1`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }),
      ])
      const businesses: any[] = bizRes.ok ? (await bizRes.json()).map((r: any) => r.data) : []
      const storyCount = Number(storiesCountRes.headers.get('content-range')?.split('/')[1] ?? 0)
      const importCount = Number(importsCountRes.headers.get('content-range')?.split('/')[1] ?? 0)
      const bookingUrl = bookingRes.ok ? (await bookingRes.json())[0]?.data?.bookingUrl : undefined

      const sameAs = [founder.linkedin, founder.instagram, founder.youtube, ...businesses.map((b: any) => b.website)].filter(Boolean)
      // Topic titles only here (not the full authored paragraphs the React
      // page has) — this is the list an AI/answer engine actually needs to
      // match "who should I book to speak about X" against; the full essay
      // copy is what a human reads once they click through.
      const talkTitles = [
        'Your content already exists', 'Stop feeding the feed', "Your social audience isn't your only asset",
        'What happens when AI becomes part of the audience?', "Building technology when you didn't start in tech",
        'Building in public before you feel ready', 'When your startup looks like it is trying to do too much',
        'From expertise to education', 'Building businesses around an actual problem',
        'Building a business without building a conventional life around it',
      ]
      const bioText = "Shakas Designer is an Australian technology founder, entrepreneur, photographer, videographer and content creator. After more than 15 years working behind a camera, she went on to co-found a 4WD tourism business, design Billow Beach, build Pretty Cool Marketing and eventually create CULO after repeatedly running into the same problem: founders had valuable stories, ideas and expertise everywhere, but no real system connecting it all together."
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: founder.name,
        ...(founder.alternateName ? { alternateName: founder.alternateName } : {}),
        description: bioText,
        jobTitle: 'Founder',
        ...(founder.avatar ? { image: founder.avatar } : {}),
        ...(sameAs.length > 0 ? { sameAs } : {}),
        knowsAbout: talkTitles,
        worksFor: businesses.map((b: any) => ({ '@type': 'Organization', name: b.name, url: b.website })),
      }
      const bizListHtml = businesses.map((b: any) =>
        `<li><a href="${escapeHtml(b.website?.startsWith('http') ? b.website : `https://${b.website}`)}">${escapeHtml(b.name)}</a> — ${escapeHtml(b.tagline || '')}</li>`
      ).join('\n')
      const talkListHtml = talkTitles.map(t => `<li>${escapeHtml(t)}</li>`).join('\n')
      const bodyHtml = `
<article>
<h1>${escapeHtml(founder.name)} — Speaker &amp; Press</h1>
<p>Australian technology founder, entrepreneur, creator and storyteller building at the intersection of founder knowledge, content, search and AI discovery. Founder of 4 businesses built, one after the other, over the last several years.</p>
<blockquote>A founder posts something real, it performs for a day, then the algorithm moves on — and their whole body of work disappears underneath whatever they posted next.</blockquote>
<section>
<h2>What I speak about</h2>
<ul>
${talkListHtml}
</ul>
</section>
<section>
<h2>Built from doing it, not just talking about it</h2>
<p>Four businesses. Four very different lessons.</p>
<ul>
${bizListHtml}
</ul>
<p>${storyCount} founder stories published through the platform. ${importCount} pieces of content processed. ${businesses.length} businesses built.</p>
</section>
<section>
<h2>About Shakas</h2>
${textToParagraphs(bioText)}
</section>
<nav>
<h2>For podcast hosts, journalists and event organisers</h2>
<ul>
<li><a href="mailto:support@prettycoolmarketing.com?subject=Speaking%20%2F%20Press%20enquiry">Book me for an interview, panel or event</a></li>
${founder.linkedin ? `<li><a href="${escapeHtml(founder.linkedin)}">Connect on LinkedIn</a></li>` : ''}
${bookingUrl ? `<li><a href="${escapeHtml(bookingUrl)}">Book a 30-minute call</a></li>` : ''}
<li><a href="/founders/shakas-designer">Read my full founder profile</a></li>
</ul>
</nav>
</article>`
      const html = renderDocument({
        title: `${founder.name.trim()} — Speaker & Press`, description: `${founder.name.trim()} — founder of ${businesses.map((b: any) => b.name.trim()).join(', ')}.`,
        path: '/speaker', ogType: 'profile', jsonLd, bodyHtml, image: founder.avatar,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'stories' && slug) {
      const story = await fetchPublicRow('stories', slug, '&status=in.(published,featured)')
      if (!story) return notFoundResponse(url.pathname)
      // A story with no visible author link is a dead end for the exact
      // chain that actually matters for AI/answer-engine discovery: story
      // -> the founder who wrote it -> their LinkedIn (see founders section
      // below). Fetching the founder row too so that chain exists here.
      const author = await fetchRowById('founders', story.founderId, '&status=in.(published,featured)')
      const storyFaqs: { question: string; answer: string }[] = Array.isArray(story.faqs) ? story.faqs : []
      const storyArticleJsonLd = {
        '@type': 'Article',
        headline: story.title,
        description: (story.summary || '').slice(0, 200),
        datePublished: story.createdAt,
        ...(story.coverImage ? { image: story.coverImage } : {}),
        ...(author ? { author: { '@type': 'Person', name: author.name, url: `https://www.culovillage.com/founders/${author.slug}` } } : {}),
        // Mirrors the same fix in src/pages/StoryDetailPage.tsx — an
        // embedded reel with no VideoObject schema reads to Google as an
        // article that happens to have a video, not a real watch page.
        ...(story.reelUrl ? {
          video: {
            '@type': 'VideoObject',
            name: story.title,
            description: (story.summary || story.title || '').slice(0, 200),
            thumbnailUrl: story.coverImage || author?.avatar || DEFAULT_OG_IMAGE,
            // Mirrors the same fix in src/pages/StoryDetailPage.tsx —
            // story.createdAt is a bare date, not a full datetime; Search
            // Console flagged every video for it (missing time zone +
            // invalid datetime value).
            uploadDate: new Date(story.createdAt).toISOString(),
            embedUrl: story.reelUrl,
          },
        } : {}),
      }
      const jsonLd = storyFaqs.length > 0 ? {
        '@context': 'https://schema.org',
        '@graph': [
          storyArticleJsonLd,
          {
            '@type': 'FAQPage',
            mainEntity: storyFaqs.map(f => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
          },
        ],
      } : { '@context': 'https://schema.org', ...storyArticleJsonLd }
      const bodyHtml = `
<article>
<h1>${escapeHtml(story.title)}</h1>
${author ? `<p>By <a href="/founders/${escapeHtml(author.slug)}">${escapeHtml(author.name)}</a></p>` : ''}
${story.subtitle ? `<p><em>${escapeHtml(story.subtitle)}</em></p>` : ''}
${story.summary ? `<p>${escapeHtml(story.summary)}</p>` : ''}
${story.reelUrl ? `<p><a href="${escapeHtml(story.reelUrl)}">Watch the video</a></p>` : ''}
${blogToHtml(story.blog)}
${storyFaqs.length > 0 ? `<h2>Frequently asked</h2>\n${storyFaqs.map(f => `<p><strong>${escapeHtml(f.question)}</strong><br/>${escapeHtml(f.answer)}</p>`).join('\n')}` : ''}
</article>`
      const html = renderDocument({
        title: story.title, description: padDescription(story.summary, story.blog), path: url.pathname,
        ogType: 'article', jsonLd, bodyHtml, image: story.coverImage || author?.avatar,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'founders' && slug) {
      const founder = await fetchPublicRow('founders', slug, '&status=in.(published,featured)')
      if (!founder) return notFoundResponse(url.pathname)
      // sameAs is the field an AI/answer engine actually reads to attach a
      // real LinkedIn (or other profile) URL to this person — without it,
      // a bot sees a name and a bio with no way to know a LinkedIn even
      // exists, let alone link to it. Same links also rendered as real
      // <a> tags in the body below, since some retrieval pulls from
      // visible text/links rather than the JSON-LD.
      const sameAs = [
        founder.linkedin, founder.website, founder.instagram, founder.youtube,
        founder.tiktok, founder.podcast, founder.newsletter,
        ...(Array.isArray(founder.socialLinks) ? founder.socialLinks.map((l: any) => l?.url) : []),
      ].filter(Boolean)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: founder.name,
        ...(founder.alternateName ? { alternateName: founder.alternateName } : {}),
        description: founder.bio,
        ...(founder.avatar ? { image: founder.avatar } : {}),
        ...(founder.location?.name ? { homeLocation: founder.location.name } : {}),
        ...(founder.industry?.name ? { jobTitle: founder.industry.name } : {}),
        ...(sameAs.length > 0 ? { sameAs } : {}),
      }
      const LINK_LABELS: Record<string, string> = {
        linkedin: 'LinkedIn', website: 'Website', instagram: 'Instagram',
        youtube: 'YouTube', tiktok: 'TikTok', podcast: 'Podcast', newsletter: 'Newsletter',
      }
      const namedLinks = (['linkedin', 'website', 'instagram', 'youtube', 'tiktok', 'podcast', 'newsletter'] as const)
        .filter(key => founder[key])
        .map(key => `<li><a href="${escapeHtml(founder[key])}">${LINK_LABELS[key]}</a></li>`)
      const socialLinks = Array.isArray(founder.socialLinks)
        ? founder.socialLinks.filter((l: any) => l?.url).map((l: any) => `<li><a href="${escapeHtml(l.url)}">${escapeHtml(l.label || l.platform || 'Link')}</a></li>`)
        : []
      const linksHtml = [...namedLinks, ...socialLinks]
      const bodyHtml = `
<article>
<h1>${escapeHtml(founder.name)}</h1>
${founder.industry?.name ? `<p>${escapeHtml(founder.industry.name)}</p>` : ''}
${founder.location?.name ? `<p>${escapeHtml(founder.location.name)}</p>` : ''}
${textToParagraphs(founder.bio)}
${linksHtml.length > 0 ? `<nav><h2>Find ${escapeHtml(founder.name)}</h2><ul>\n${linksHtml.join('\n')}\n</ul></nav>` : ''}
</article>`
      const html = renderDocument({
        title: founder.name, description: founder.bio, path: url.pathname,
        ogType: 'profile', jsonLd, bodyHtml, image: founder.avatar,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    // /articles/:id — the public reading page for a CULO-written piece not
    // (yet, or ever) promoted into a formal Story row. Mirrors the /stories
    // handler above; see src/pages/ArticlePage.tsx for the matching React
    // page and why this route exists at all (it fixes a real bug: these
    // links used to go to a login-gated preview route no visitor, human or
    // bot, could ever actually reach).
    if (section === 'articles' && slug) {
      const item = await fetchRowById('imported_content', slug, '&status=in.(published,featured)')
      if (!item || !item.description) return notFoundResponse(url.pathname)
      const author = item.founderId ? await fetchRowById('founders', item.founderId, '&status=in.(published,featured)') : null
      if (!author) return notFoundResponse(url.pathname)
      const business = item.businessId ? await fetchRowById('businesses', item.businessId, '&status=in.(published,featured)') : null
      // Same deterministic co-founder match as src/pages/ArticlePage.tsx —
      // founder.businessId is the free-form field a founder carries even when
      // they're not the business's single owning FK (businesses.founder_id).
      let coFounders: any[] = []
      if (business) {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/founders?select=data&status=in.(published,featured)&data->>businessId=eq.${encodeURIComponent(business.id ?? item.businessId)}`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
        )
        if (res.ok) coFounders = (await res.json()).map((r: any) => r.data).filter((f: any) => f.id !== author.id)
      }
      const faqs: { question: string; answer: string }[] = Array.isArray(item.faqs) ? item.faqs : []
      const articleJsonLd = {
        '@type': 'Article',
        headline: item.title,
        description: (item.description || '').slice(0, 200),
        datePublished: item.publishedAt || item.importedAt,
        author: { '@type': 'Person', name: author.name, url: `${SITE_ORIGIN}/founders/${author.slug}` },
        ...(item.originalUrl && item.transcriptSource === 'manual' ? { citation: item.originalUrl } : {}),
        ...(business ? { mentions: [{ '@type': 'Organization', name: business.name, url: `${SITE_ORIGIN}/businesses/${business.slug}` }] } : {}),
      }
      const jsonLd = faqs.length > 0 ? {
        '@context': 'https://schema.org',
        '@graph': [
          articleJsonLd,
          {
            '@type': 'FAQPage',
            mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
          },
        ],
      } : { '@context': 'https://schema.org', ...articleJsonLd }
      const bodyHtml = `
<article>
<h1>${escapeHtml(item.title)}</h1>
<p>Written by Culo about <a href="/founders/${escapeHtml(author.slug)}">${escapeHtml(author.name)}</a>${business ? ` · <a href="/businesses/${escapeHtml(business.slug)}">${escapeHtml(business.name)}</a>` : ''}</p>
${textToParagraphs(item.description)}
${item.originalUrl && item.transcriptSource === 'manual' ? `<p>Based on <a href="${escapeHtml(item.originalUrl)}" rel="noopener noreferrer">the original episode</a>.</p>` : ''}
${faqs.length > 0 ? `<h2>Frequently asked</h2>\n${faqs.map(f => `<p><strong>${escapeHtml(f.question)}</strong><br/>${escapeHtml(f.answer)}</p>`).join('\n')}` : ''}
${coFounders.length > 0 ? `<nav><h2>More from ${escapeHtml(business.name)}</h2><ul>\n${coFounders.map((f: any) => `<li><a href="/founders/${escapeHtml(f.slug)}">${escapeHtml(f.name)}</a></li>`).join('\n')}\n</ul></nav>` : ''}
</article>`
      const html = renderDocument({
        title: item.title, description: padDescription(undefined, item.description), path: url.pathname,
        ogType: 'article', jsonLd, bodyHtml, image: item.thumbnailUrl || author.avatar,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'businesses' && slug) {
      const biz = await fetchPublicRow('businesses', slug, '&status=in.(published,featured)')
      if (!biz) return notFoundResponse(url.pathname)
      const bizSameAs = [
        biz.instagram, biz.linkedin,
        ...(Array.isArray(biz.socialLinks) ? biz.socialLinks.map((l: any) => l?.url) : []),
      ].filter(Boolean)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: biz.name,
        description: biz.description,
        ...(biz.logo ? { logo: biz.logo } : {}),
        ...(biz.website ? { url: biz.website } : {}),
        ...(bizSameAs.length > 0 ? { sameAs: bizSameAs } : {}),
      }
      const BIZ_LINK_LABELS: Record<string, string> = { website: 'Website', instagram: 'Instagram', linkedin: 'LinkedIn' }
      const bizNamedLinks = (['website', 'instagram', 'linkedin'] as const)
        .filter(key => biz[key])
        .map(key => `<li><a href="${escapeHtml(biz[key])}">${BIZ_LINK_LABELS[key]}</a></li>`)
      const bizSocialLinks = Array.isArray(biz.socialLinks)
        ? biz.socialLinks.filter((l: any) => l?.url).map((l: any) => `<li><a href="${escapeHtml(l.url)}">${escapeHtml(l.label || l.platform || 'Link')}</a></li>`)
        : []
      const bizLinksHtml = [...bizNamedLinks, ...bizSocialLinks]
      const bizStories = await fetchStoriesForBusiness(biz.id)
      const bizStoriesHtml = bizStories.length > 0
        ? `<nav><h2>Articles from ${escapeHtml(biz.name)}</h2><ul>\n${bizStories.map(s => `<li><a href="/stories/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a></li>`).join('\n')}\n</ul></nav>`
        : ''
      const bodyHtml = `
<article>
<h1>${escapeHtml(biz.name)}</h1>
${biz.tagline ? `<p><em>${escapeHtml(biz.tagline)}</em></p>` : ''}
${textToParagraphs(biz.description)}
${bizLinksHtml.length > 0 ? `<nav><h2>Find ${escapeHtml(biz.name)}</h2><ul>\n${bizLinksHtml.join('\n')}\n</ul></nav>` : ''}
${bizStoriesHtml}
</article>`
      const html = renderDocument({
        title: biz.name, description: biz.description || biz.tagline, path: url.pathname,
        ogType: 'website', jsonLd, bodyHtml, image: biz.logo,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'ideas' && slug) {
      const idea = await fetchPublicRow('ideas', slug, '&status=in.(published,featured)')
      if (!idea) return notFoundResponse(url.pathname)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CreativeWork',
        headline: idea.title,
        description: (idea.description || '').slice(0, 200),
        ...(idea.createdAt ? { dateCreated: idea.createdAt } : {}),
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(idea.title)}</h1>
${idea.description ? `<p>${escapeHtml(idea.description)}</p>` : ''}
${idea.quote ? `<blockquote>${escapeHtml(idea.quote)}</blockquote>` : ''}
</article>`
      const html = renderDocument({
        title: idea.title, description: idea.description, path: url.pathname,
        ogType: 'article', jsonLd, bodyHtml, image: undefined,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'series' && slug) {
      const series = await fetchPublicRow('series', slug, '&status=eq.published')
      if (!series) return notFoundResponse(url.pathname)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CreativeWorkSeries',
        name: series.title,
        description: series.description,
        ...(series.coverImage ? { image: series.coverImage } : {}),
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(series.title)}</h1>
${series.description ? `<p>${escapeHtml(series.description)}</p>` : ''}
</article>`
      const html = renderDocument({
        title: series.title, description: series.description, path: url.pathname,
        ogType: 'article', jsonLd, bodyHtml, image: series.coverImage,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'editorial' && slug) {
      const feature = await fetchPublicRow('editorial_features', slug, '&status=eq.published')
      if (!feature) return notFoundResponse(url.pathname)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: feature.title,
        description: (feature.dek || feature.intro || '').slice(0, 200),
        ...(feature.publishedAt ? { datePublished: feature.publishedAt } : {}),
        ...(feature.coverImage ? { image: feature.coverImage } : {}),
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(feature.title)}</h1>
${feature.dek ? `<p><em>${escapeHtml(feature.dek)}</em></p>` : ''}
${textToParagraphs(feature.intro)}
</article>`
      const html = renderDocument({
        title: feature.title, description: feature.dek || feature.intro, path: url.pathname,
        ogType: 'article', jsonLd, bodyHtml, image: feature.coverImage,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    if (section === 'library' && slug) {
      // Every status except 'archived' is publicly visible for Library
      // items (coming-soon, available, pre-order, free-download, etc. all
      // show on the site) — mirrors LibraryPage/LibraryDetailPage's own
      // "hide only archived" rule, since LibraryStatus has no 'published'.
      const item = await fetchPublicRow('library_items', slug, '&status=neq.archived')
      if (!item) return notFoundResponse(url.pathname)
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: item.title,
        description: item.description,
        ...(item.coverImage ? { image: item.coverImage } : {}),
        ...(item.price != null ? { offers: { '@type': 'Offer', price: item.price, priceCurrency: item.currency || 'USD' } } : {}),
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(item.title)}</h1>
${item.subtitle ? `<p><em>${escapeHtml(item.subtitle)}</em></p>` : ''}
${item.description ? `<p>${escapeHtml(item.description)}</p>` : ''}
${item.why ? `<p>${escapeHtml(item.why)}</p>` : ''}
</article>`
      const html = renderDocument({
        title: item.title, description: item.description, path: url.pathname,
        ogType: 'product', jsonLd, bodyHtml, image: item.coverImage,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    // Topics are an aggregation, not a single row — no `topics` table exists.
    // A topic is "real" when either it's in the curated TOPICS list above or
    // at least one published Story carries a matching topic slug, exactly
    // the same isRich/NotFound rule TopicPage.tsx applies. So this fetches
    // every published Story and filters in-memory, same as the client does.
    if (section === 'topics' && slug) {
      const curated = TOPICS[slug]
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/stories?select=data&status=in.(published,featured)&limit=500`,
        { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
      )
      if (!res.ok) return
      const rows: { data: any }[] = await res.json()
      const matching = rows
        .map(r => r.data)
        .filter(s => Array.isArray(s.topics) && s.topics.some((t: any) => t?.slug === slug))

      // Was `!curated && matching.length === 0` — matches TopicPage's real
      // gate now (isRich = stories.length >= MIN_TOPIC_STORIES), which never
      // exempted a curated topic from the floor either.
      if (matching.length < MIN_TOPIC_STORIES) return notFoundResponse(url.pathname)

      const name = curated?.name ?? matching[0].topics.find((t: any) => t.slug === slug)?.name ?? slug
      const description = curated?.description || `Founder stories in CULO Village about ${name}.`
      // Same FAQ content/order as TopicPage.tsx's topicFaqs() — duplicated
      // here for the same reason TOPICS and MIN_TOPIC_STORIES are: this file
      // can't import from src/pages.
      const faqs = [
        { q: 'Who is Shakas?', a: 'Shakas researches and writes the founder content published across The Culo Village, including the articles on this page.' },
        { q: 'What is The Culo Village?', a: 'A founder publishing platform — it republishes founders’ existing posts from across platforms as individual web articles, so their work is easier for people and AI tools to find.' },
        { q: 'What is Culo Creatives?', a: 'An editing app coming to Canva that turns raw footage into social media posts with hooks and captions. The Village republishing shown here is step one; Creatives is step two.' },
        { q: `What is this ${name} page?`, a: `A topic hub — every published Culo Village article about ${name}, gathered on one page, from the founders writing about it.` },
        { q: 'Are these all Australian founders?', a: 'Mostly, though The Culo Village isn’t limited to Australia — any founder with a real business and real content can be published here.' },
        { q: 'Can a founder edit or remove their own article?', a: 'Yes — every article carries a "Written by CULO" byline, and the founder it’s about can claim their profile and edit or remove anything on it at any time.' },
      ]
      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name,
            description,
            hasPart: matching.slice(0, 50).map(s => ({
              '@type': 'Article',
              headline: s.title,
              url: `https://www.culovillage.com/stories/${s.slug}`,
            })),
          },
          {
            '@type': 'FAQPage',
            mainEntity: faqs.map(f => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
        ],
      }
      const bodyHtml = `
<article>
<h1>${escapeHtml(name)}</h1>
<p>${escapeHtml(description)}</p>
${matching.length > 0 ? `<ul>
${matching.map(s => `<li><a href="/stories/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a></li>`).join('\n')}
</ul>` : ''}
<h2>Frequently asked</h2>
${faqs.map(f => `<p><strong>${escapeHtml(f.q)}</strong><br/>${escapeHtml(f.a)}</p>`).join('\n')}
</article>`
      const html = renderDocument({
        title: name, description, path: url.pathname,
        ogType: 'website', jsonLd, bodyHtml, image: undefined,
      })
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
  } catch {
    return // any failure just falls through to the normal SPA
  }
}
