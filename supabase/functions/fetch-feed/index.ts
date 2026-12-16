// CULO Village — fetch-feed Edge Function
//
// The ONLY reason this exists: browsers block cross-origin fetches to
// arbitrary third-party RSS/Atom feed URLs (most feeds send no CORS
// headers), so the podcast and website/blog connectors (see
// src/services/connectors/rss.ts) can't read a founder's own public feed
// directly from the dashboard. This function does a plain server-side
// fetch + parse and returns JSON — no auth, no secrets, no OAuth. It reads
// only what the feed's own owner has already published publicly.
//
// Deploy: supabase functions deploy fetch-feed

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface FeedItem {
  title: string
  link: string
  description?: string
  publishedAt?: string
  enclosureUrl?: string
  imageUrl?: string
}

function textBetween(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  if (!match) return undefined
  return match[1]
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
}

// Same idea as textBetween, but for description/summary/content fields
// specifically — those hold real HTML article bodies, and stripping tags
// with no regard for paragraph boundaries collapses a multi-paragraph blog
// post into one unreadable run-on line. Block-level closing tags become
// line breaks first, so BlogContent's per-line paragraph rendering
// downstream actually has something to split on.
function htmlBlockToText(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  if (!match) return undefined
  return match[1]
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    // WordPress's wptexturize rewrites plain quotes/dashes/ellipses into
    // numeric HTML entities before they ever hit the feed — confirmed
    // real on a live import: &#8220;/&#8221; (curly quotes), &#8216;/&#8217;
    // (curly apostrophes), &#8211;/&#8212; (en/em dash) and &#8230;
    // (ellipsis) all showed up completely undecoded, verbatim, inside a
    // published article body. The decimal numeric form covers any of
    // those (and anything else wptexturize throws in) generically rather
    // than listing each one by name.
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#0?39;/gi, '\'')
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    // Confirmed real, live, on the owner's own published articles: joining
    // with a single '\n' here looked fine in this function's own output,
    // but BlogContent (see StoryDetailPage) only puts visible space between
    // paragraphs that are separated by a BLANK line, same as
    // normalizeBlogSpacing expects everywhere else a blog body comes from.
    // A single '\n' between each extracted paragraph rendered as one dense
    // unreadable wall of text on the live site. Blank-line-join here is
    // the actual fix; normalizeBlogSpacing (applied client-side when this
    // gets stored) only tidies existing blank lines, it never inserts new
    // ones between plain paragraphs.
    .join('\n\n')
    .trim()
}

function attrOf(block: string, tag: string, attr: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}[^>]*\\b${attr}=["']([^"']+)["'][^>]*\\/?>`, 'i'))
  return match?.[1]
}

function linkOf(block: string): string | undefined {
  // RSS: <link>https://...</link>. Atom: <link href="https://..." />
  const rss = textBetween(block, 'link')
  if (rss) return rss
  return attrOf(block, 'link', 'href')
}

// YouTube's own channel RSS/Atom feed truncates <media:description> to a
// short snippet (~100-200 chars, often ending mid-sentence with "...") no
// matter how long the real video description is — a hard limitation of the
// free feed, not something this parser does. When a video is a real YouTube
// watch URL and YOUTUBE_API_KEY is configured, this replaces that truncated
// snippet with the actual full description from the YouTube Data API.
const YOUTUBE_API_KEY = Deno.env.get('YOUTUBE_API_KEY')

function extractYouTubeVideoId(link: string): string | undefined {
  const match = link.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ?? link.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)
  return match?.[1]
}

async function enrichYouTubeDescriptions(items: FeedItem[]): Promise<void> {
  if (!YOUTUBE_API_KEY) return
  const idToItems = new Map<string, FeedItem[]>()
  for (const item of items) {
    const id = extractYouTubeVideoId(item.link)
    if (!id) continue
    const list = idToItems.get(id) ?? []
    list.push(item)
    idToItems.set(id, list)
  }
  const ids = [...idToItems.keys()]
  if (ids.length === 0) return

  // videos.list accepts up to 50 ids per call.
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    try {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${chunk.join(',')}&key=${YOUTUBE_API_KEY}`,
      )
      if (!res.ok) continue
      const data = await res.json()
      for (const video of data.items ?? []) {
        const description: string | undefined = video?.snippet?.description
        if (!description) continue
        for (const item of idToItems.get(video.id) ?? []) item.description = description
      }
    } catch {
      // A failed enrichment call leaves the RSS snippet in place — still
      // better than losing the item entirely over a YouTube API hiccup.
    }
  }
}

function parseFeed(xml: string): FeedItem[] {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml)
  const blocks = isAtom
    ? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? []
    : xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? []

  return blocks.map(block => {
    const title = textBetween(block, 'title') ?? 'Untitled'
    const link = linkOf(block) ?? ''
    // content:encoded (the standard RSS Content Module extension) holds the
    // FULL article body on feeds that provide it — WordPress and several
    // other platforms do, even though <description> alone is often just a
    // short teaser/excerpt on those same feeds. Tried first, not last: a
    // bare 'content' tag match can never actually match this (the colon in
    // the tag name isn't a wildcard), so it was silently never firing for
    // any feed using the standard extension, always falling back to
    // whatever short excerpt <description> had instead. (Confirmed this
    // doesn't fix every platform — Wix's own feed doesn't populate
    // content:encoded at all, so some sites are capped at a real excerpt
    // regardless; this just stops silently missing the ones that do
    // provide the full body.)
    const description = htmlBlockToText(block, 'content:encoded') ?? htmlBlockToText(block, 'description') ?? htmlBlockToText(block, 'summary') ?? htmlBlockToText(block, 'content')
    const publishedAt = textBetween(block, 'pubDate') ?? textBetween(block, 'published') ?? textBetween(block, 'updated')
    const enclosureUrl = attrOf(block, 'enclosure', 'url')
    const imageUrl = attrOf(block, 'media:thumbnail', 'url') ?? attrOf(block, 'itunes:image', 'href')
    return { title, link, description, publishedAt, enclosureUrl, imageUrl }
  }).filter(item => item.link)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS })
  }

  try {
    const { url } = await req.json()
    if (!url || typeof url !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing "url" in request body.' }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      })
    }

    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return new Response(JSON.stringify({ error: 'Only http(s) feed URLs are supported.' }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      })
    }

    const res = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'CULOVillageFeedFetcher/1.0' },
    })
    if (!res.ok) {
      return new Response(JSON.stringify({ error: `Feed responded with ${res.status}.` }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      })
    }

    const xml = await res.text()
    const items = parseFeed(xml)
    await enrichYouTubeDescriptions(items)

    return new Response(JSON.stringify({ items }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Could not fetch or parse this feed.' }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
