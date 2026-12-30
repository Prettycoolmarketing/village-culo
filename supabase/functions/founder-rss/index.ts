// CULO Village — per-founder RSS feed Edge Function
//
// Serves a standard RSS 2.0 feed of one founder's own published/featured
// stories — so a founder can hand their feed URL to anything that reads
// RSS (a newsletter tool, another site, a reader), same idea as
// sitemap/index.ts but scoped to one founder instead of the whole site.
// Reached at /founders/:slug/rss.xml via vercel.json's rewrite, which
// passes the slug through as a query param.
//
// Deploy: supabase functions deploy founder-rss --no-verify-jwt
// (crawlers/feed readers can't send a Supabase auth header, and this only
// ever reads already-public data — same reasoning as sitemap.)

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2'

const SUPABASE_URL          = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SITE_URL              = Deno.env.get('SITE_URL') ?? 'https://village-culo.vercel.app'

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE)

interface FounderRow { id: string; data: { slug?: string; name?: string; bio?: string } }
interface StoryRow { id: string; data: { slug?: string; title?: string; summary?: string; publishedAt?: string; createdAt?: string; reelUrl?: string; coverImage?: string }; updated_at: string }

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

// Same id-extraction rules as src/services/importedContent.ts's
// youtubeThumbnailUrl — duplicated here because edge functions can't
// import from src/ (separate Deno runtime, no bundler).
function youtubeThumbnailUrl(url: string): string | undefined {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    let videoId: string | null = null
    if (host === 'youtu.be') {
      videoId = u.pathname.slice(1).split('?')[0] || null
    } else if (host === 'youtube.com') {
      const shortsMatch = u.pathname.match(/^\/shorts\/([\w-]+)/)
      videoId = shortsMatch ? shortsMatch[1]! : u.searchParams.get('v')
    }
    return videoId ? `https://i.ytimg.com/vi/${videoId}/sddefault.jpg` : undefined
  } catch {
    return undefined
  }
}

// YouTube thumbnail when the story's video is a YouTube link, otherwise the
// story's own cover image — so every item still gets an image, not just
// YouTube-sourced ones. coverImage is frequently stored as a site-relative
// path (e.g. '/placeholders/village-cover.svg'), but RSS <enclosure>/
// <media:thumbnail> urls must be absolute per spec — a relative one here
// broke Content360's feed parsing entirely (it stopped picking up new
// items, not just the thumbnail), so absolutize it the same way `link` is.
function thumbnailFor(story: StoryRow['data']): string | undefined {
  const ytThumb = story.reelUrl ? youtubeThumbnailUrl(story.reelUrl) : undefined
  if (ytThumb) return ytThumb
  if (!story.coverImage) return undefined
  try {
    return new URL(story.coverImage).href
  } catch {
    return `${SITE_URL}${story.coverImage.startsWith('/') ? '' : '/'}${story.coverImage}`
  }
}

// Content360 (the RSS -> LinkedIn auto-poster founders connect from their
// Profile tab) posts this feed's <title> and <description> back-to-back
// with no separator of its own, so "TitleBody text" reads as one smashed
// word on LinkedIn. Ending the title with ": " fixes that at the source,
// for every platform reading this feed, without relying on Content360 ever
// adding a separator itself.
function titleWithSeparator(title: string): string {
  const trimmed = title.trim()
  if (!trimmed) return trimmed
  return /[:?!.]$/.test(trimmed) ? `${trimmed} ` : `${trimmed}: `
}

function imageMimeType(url: string): string {
  const ext = url.split('?')[0]!.split('.').pop()?.toLowerCase()
  if (ext === 'png') return 'image/png'
  if (ext === 'svg') return 'image/svg+xml'
  if (ext === 'webp') return 'image/webp'
  return 'image/jpeg'
}

function itemEntry(story: StoryRow['data'], storyId: string, lastmod: string): string {
  const link = `${SITE_URL}/stories/${story.slug}`
  const pubDate = new Date(story.publishedAt ?? story.createdAt ?? lastmod).toUTCString()
  const thumbnail = thumbnailFor(story)
  return [
    '  <item>',
    `    <title>${escapeXml(titleWithSeparator(story.title ?? ''))}</title>`,
    `    <link>${link}</link>`,
    // Stable across a slug change (e.g. a founder renamed and the story's
    // URL changed with it) — guid used to be the slug-based link itself,
    // so every one of a founder's stories looked "new" to Content360's
    // dedup the moment their slug changed.
    `    <guid isPermaLink="false">story-${storyId}</guid>`,
    `    <pubDate>${pubDate}</pubDate>`,
    story.summary ? `    <description>${escapeXml(story.summary)}</description>` : '',
    thumbnail ? `    <enclosure url="${escapeXml(thumbnail)}" type="${imageMimeType(thumbnail)}" />` : '',
    thumbnail ? `    <media:thumbnail url="${escapeXml(thumbnail)}" />` : '',
    '  </item>',
  ].filter(Boolean).join('\n')
}

serve(async req => {
  try {
    const slug = new URL(req.url).searchParams.get('slug')?.trim()
    if (!slug) return new Response('Missing slug', { status: 400 })

    const { data: founderRows, error: founderErr } = await supabase
      .from('founders')
      .select('id, data')
      .eq('data->>slug', slug)
      .in('status', ['published', 'featured'])
      .limit(1)
    if (founderErr) throw new Error(founderErr.message)
    const founderRow = (founderRows as FounderRow[] | null)?.[0]
    if (!founderRow) return new Response('Founder not found', { status: 404 })
    const founder = founderRow.data
    // founderId on a story is the founder's id, not slug — a curated
    // founder's slug isn't guaranteed to match their id.
    const founderId = founderRow.id

    const { data: stories, error: storiesErr } = await supabase
      .from('stories')
      .select('id, data, updated_at')
      .eq('data->>founderId', founderId)
      .in('status', ['published', 'featured'])
      .limit(100)
    if (storiesErr) throw new Error(storiesErr.message)

    const items = ((stories as StoryRow[] | null) ?? [])
      .filter(s => s.data.slug && s.data.title)
      // publishedAt (when it actually went live) beats updated_at (which
      // bumps on any edit, including a typo fix to a years-old story) —
      // sorting by the DB column used to push a just-edited old story to
      // the top of the feed as if it were new.
      .sort((a, b) => (b.data.publishedAt ?? b.data.createdAt ?? b.updated_at)
        .localeCompare(a.data.publishedAt ?? a.data.createdAt ?? a.updated_at))
      .map(s => itemEntry(s.data, s.id, s.updated_at))

    const feedUrl = `${SITE_URL}/founders/${slug}/rss.xml`
    const siteLink = `${SITE_URL}/founders/${slug}`
    const title = `${founder.name ?? slug} — The Culo Village`
    const description = founder.bio?.trim() || `Articles by ${founder.name ?? slug} on The Culo Village.`

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">',
      '<channel>',
      `  <title>${escapeXml(title)}</title>`,
      `  <link>${siteLink}</link>`,
      `  <atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${feedUrl}" rel="self" type="application/rss+xml" />`,
      `  <description>${escapeXml(description)}</description>`,
      items.join('\n'),
      '</channel>',
      '</rss>',
    ].join('\n')

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        // Short cache — Content360 polling gets a fresh-enough feed without
        // hammering the database on every single poll.
        'Cache-Control': 'public, max-age=300',
      },
    })
  } catch (err) {
    return new Response(`RSS generation failed: ${err instanceof Error ? err.message : 'unknown error'}`, { status: 500 })
  }
})
