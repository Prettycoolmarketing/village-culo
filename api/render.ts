// Vercel Function — serves real, readable HTML to search/AI crawlers for
// story and founder pages, which are otherwise pure client-rendered React
// (an empty <div id="root"></div> with no body content until JavaScript
// runs — confirmed directly by curling the live site). Most AI crawlers
// (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot) and some search bots
// don't reliably execute JavaScript, so they got nothing to read on almost
// every page. vercel.json only rewrites a request here when the
// User-Agent matches a known bot pattern (see its `has` condition) — a
// real human visitor never hits this file and keeps getting the normal,
// fast, fully-interactive SPA untouched.
//
// Deliberately minimal: real title/description/body text, working links,
// and JSON-LD — enough for a crawler to read and cite the content — not a
// pixel-perfect reproduction of the live page's UI.

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL      = process.env.VITE_SUPABASE_URL as string
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY as string
const SITE_URL          = 'https://www.culovillage.com'

const CULO_ORGANIZATION = {
  '@type': 'Organization',
  name: 'CULO Village',
  url: SITE_URL,
  logo: `${SITE_URL}/culo_logo.png`,
  sameAs: [
    'https://instagram.com/shakasdesigner',
    'https://linkedin.com/in/shakasdesigner',
    'https://youtube.com/@shakasdesigner',
  ],
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function truncateAtWord(text: string, max: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= max) return trimmed
  const cut = trimmed.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

const SITE_SUFFIX = ' | CULO Village'
function deriveSeoTitle(title: string): string {
  const clean = title.trim() || 'Untitled'
  const budget = 60 - SITE_SUFFIX.length
  return clean.length <= budget ? `${clean}${SITE_SUFFIX}` : `${truncateAtWord(clean, budget)}${SITE_SUFFIX}`
}

function deriveSeoDescription(summary: string | undefined, blog: string | undefined): string {
  const cleanSummary = (summary ?? '').trim()
  const cleanBlog = (blog ?? '').trim()
  if (!cleanSummary) return truncateAtWord(cleanBlog, 155)
  if (cleanSummary.length >= 100) return truncateAtWord(cleanSummary, 155)
  const padding = cleanBlog && !cleanBlog.startsWith(cleanSummary) ? ` ${cleanBlog}` : ''
  return truncateAtWord(`${cleanSummary}${padding}`, 155)
}

function paragraphsHtml(text: string | undefined): string {
  if (!text?.trim()) return ''
  return text
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${escapeHtml(p)}</p>`)
    .join('\n')
}

function page(opts: {
  title: string
  description: string
  canonical: string
  ogImage?: string
  jsonLd: unknown
  bodyHtml: string
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(opts.title)}</title>
<meta name="description" content="${escapeHtml(opts.description)}" />
<link rel="canonical" href="${escapeHtml(opts.canonical)}" />
<meta property="og:title" content="${escapeHtml(opts.title)}" />
<meta property="og:description" content="${escapeHtml(opts.description)}" />
<meta property="og:url" content="${escapeHtml(opts.canonical)}" />
${opts.ogImage ? `<meta property="og:image" content="${escapeHtml(opts.ogImage)}" />` : ''}
<script type="application/ld+json">${JSON.stringify(opts.jsonLd)}</script>
</head>
<body>
${opts.bodyHtml}
</body>
</html>`
}

function absolutize(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (/^https?:\/\//i.test(url)) return url
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`
}

export default async function handler(req: { query: Record<string, string | string[] | undefined> }, res: {
  setHeader: (k: string, v: string) => void
  status: (n: number) => { send: (body: string) => void }
}) {
  const type = Array.isArray(req.query.type) ? req.query.type[0] : req.query.type
  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=300')

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !type || !slug) {
    res.status(404).send('<!doctype html><title>Not found</title>')
    return
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

  try {
    if (type === 'story') {
      const { data: row } = await supabase
        .from('stories')
        .select('data')
        .eq('slug', slug)
        .in('status', ['published', 'featured'])
        .maybeSingle()
      if (!row) { res.status(404).send(page({
        title: 'Story not found | CULO Village', description: 'This story could not be found.',
        canonical: `${SITE_URL}/stories/${slug}`, jsonLd: CULO_ORGANIZATION, bodyHtml: '<h1>Story not found</h1>',
      })); return }
      const story = row.data as Record<string, unknown>
      const founderId = story.founderId as string | undefined
      let founderName = ''
      let founderSlug = ''
      if (founderId) {
        const { data: fRow } = await supabase.from('founders').select('slug, data').eq('id', founderId).maybeSingle()
        if (fRow) {
          founderSlug = fRow.slug as string
          founderName = ((fRow.data as Record<string, unknown>)?.name as string) ?? ''
        }
      }
      const title = (story.title as string) ?? 'Untitled'
      const summary = story.summary as string | undefined
      const blog = story.blog as string | undefined
      const coverImage = absolutize(story.coverImage as string | undefined)
      const canonical = `${SITE_URL}/stories/${slug}`
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: title,
        description: deriveSeoDescription(summary, blog),
        url: canonical,
        ...(coverImage ? { image: coverImage } : {}),
        datePublished: story.publishedAt ?? story.createdAt,
        dateModified: story.updatedAt ?? story.publishedAt ?? story.createdAt,
        ...(founderName ? { author: { '@type': 'Person', name: founderName, url: `${SITE_URL}/founders/${founderSlug}` } } : {}),
        publisher: CULO_ORGANIZATION,
      }
      const bodyHtml = `
<article>
  <h1>${escapeHtml(title)}</h1>
  ${story.subtitle ? `<p><em>${escapeHtml(story.subtitle as string)}</em></p>` : ''}
  ${founderName ? `<p>By <a href="${SITE_URL}/founders/${founderSlug}">${escapeHtml(founderName)}</a></p>` : ''}
  ${coverImage ? `<img src="${coverImage}" alt="${escapeHtml(title)}" />` : ''}
  ${paragraphsHtml(blog) || (summary ? `<p>${escapeHtml(summary)}</p>` : '')}
  ${founderName ? `<p><a href="${SITE_URL}/founders/${founderSlug}">More about ${escapeHtml(founderName)}</a></p>` : ''}
  <p><a href="${SITE_URL}/stories">Browse all stories on The Culo Village</a></p>
</article>`
      res.status(200).send(page({ title: deriveSeoTitle(title), description: deriveSeoDescription(summary, blog), canonical, ogImage: coverImage, jsonLd, bodyHtml }))
      return
    }

    if (type === 'founder') {
      const { data: row } = await supabase
        .from('founders')
        .select('data')
        .eq('slug', slug)
        .in('status', ['published', 'featured'])
        .maybeSingle()
      if (!row) { res.status(404).send(page({
        title: 'Founder not found | CULO Village', description: 'This founder could not be found.',
        canonical: `${SITE_URL}/founders/${slug}`, jsonLd: CULO_ORGANIZATION, bodyHtml: '<h1>Founder not found</h1>',
      })); return }
      const founder = row.data as Record<string, unknown>
      const name = (founder.name as string) ?? 'Unknown founder'
      const bio = (founder.bio as string) ?? ''
      const avatar = absolutize(founder.avatar as string | undefined)
      const canonical = `${SITE_URL}/founders/${slug}`

      const { data: storyRows } = await supabase
        .from('stories')
        .select('slug, data')
        .eq('founder_id', founder.id as string)
        .in('status', ['published', 'featured'])
        .limit(50)

      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name,
        ...(founder.alternateName ? { alternateName: founder.alternateName } : {}),
        description: deriveSeoDescription(bio, undefined),
        url: canonical,
        ...(avatar ? { image: avatar } : {}),
        worksFor: CULO_ORGANIZATION,
      }
      const storiesListHtml = (storyRows ?? []).map(s => {
        const sData = s.data as Record<string, unknown>
        return `<li><a href="${SITE_URL}/stories/${s.slug}">${escapeHtml((sData.title as string) ?? s.slug)}</a></li>`
      }).join('\n')
      const bodyHtml = `
<article>
  <h1>${escapeHtml(name)}</h1>
  ${avatar ? `<img src="${avatar}" alt="${escapeHtml(name)}" />` : ''}
  ${paragraphsHtml(bio)}
  ${storiesListHtml ? `<h2>Stories from ${escapeHtml(name)}</h2><ul>${storiesListHtml}</ul>` : ''}
  <p><a href="${SITE_URL}/founders">Browse all founders on The Culo Village</a></p>
</article>`
      res.status(200).send(page({ title: deriveSeoTitle(name), description: deriveSeoDescription(bio, undefined), canonical, ogImage: avatar, jsonLd, bodyHtml }))
      return
    }

    res.status(404).send('<!doctype html><title>Not found</title>')
  } catch {
    res.status(500).send('<!doctype html><title>Error</title>')
  }
}
