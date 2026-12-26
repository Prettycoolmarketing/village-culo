// CULO Village — Founder page SSR for non-JS crawlers.
//
// The live site is a client-rendered React SPA: every route serves the same
// empty <div id="root"></div> shell with identical generic meta tags until
// JavaScript runs. Google eventually renders JS (slowly, as a second pass),
// but most AI crawlers (GPTBot, PerplexityBot, ClaudeBot, etc.) do not
// execute JavaScript at all — they see nothing founder-specific on any of
// 600+ pages. This returns a complete, self-contained static HTML page for
// exactly one founder, with a real <title>/<meta description>/OG tags/
// JSON-LD and the actual bio text in the body — mirroring what
// src/utils/usePageMeta.ts + src/pages/FounderProfilePage.tsx already
// render client-side, so bots and humans see the same substantive content
// (never diverge on facts — that's what makes this safe dynamic rendering,
// not cloaking).
//
// Queried fresh from Supabase on every request (service role, same as
// sitemap/index.ts) — never stale, and covers every founder published from
// now on with zero extra work, the same way sitemap.xml already does.
//
// Security: only ever serves founders with status in ('published','featured')
// — the same gate sitemap.ts applies — and only ever reads/echoes public-
// facing fields (name, bio, topics, socials, SEO fields). Internal-only
// fields (claimNotes, evidenceLedger, researchStatus, userId, etc.) are
// never selected, let alone rendered, so there is nothing sensitive to leak
// even though this bypasses RLS.
//
// Deploy: supabase functions deploy founder-ssr --no-verify-jwt
// (--no-verify-jwt because crawlers can't send a Supabase auth header — this
// endpoint only ever reads already-public, published data.)

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2'

const SUPABASE_URL          = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SITE_URL              = Deno.env.get('SITE_URL') ?? 'https://www.culovillage.com'
const SITE_NAME             = 'The Culo Village'

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE)

interface FounderData {
  name?: string
  alternateName?: string
  bio?: string
  avatar?: string
  coverImage?: string
  topics?: { name?: string }[]
  website?: string
  instagram?: string
  linkedin?: string
  youtube?: string
  tiktok?: string
  podcast?: string
  newsletter?: string
  seoTitle?: string
  seoDescription?: string
}

function esc(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function absoluteUrl(path?: string): string | undefined {
  if (!path) return undefined
  return /^https?:\/\//i.test(path) ? path : `${SITE_URL}${path}`
}

function notFoundResponse(): Response {
  return new Response(
    `<!doctype html><html><head><meta charset="UTF-8"><title>Founder not found | ${SITE_NAME}</title><meta name="robots" content="noindex"></head><body><h1>Founder not found</h1></body></html>`,
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

serve(async (req) => {
  try {
    const url = new URL(req.url)
    // Vercel rewrite passes the slug either as a query param (?slug=...)
    // or as the last path segment (/founders/:slug) depending on rewrite
    // shape — accept either.
    const slug = url.searchParams.get('slug') ?? url.pathname.split('/').filter(Boolean).pop()
    if (!slug) return notFoundResponse()

    const { data: row, error } = await supabase
      .from('founders')
      .select('slug, status, data')
      .eq('slug', slug)
      .in('status', ['published', 'featured'])
      .maybeSingle()

    if (error || !row) return notFoundResponse()

    const f = row.data as FounderData
    const name = f.name?.trim()
    if (!name) return notFoundResponse()

    const title = f.seoTitle && f.seoTitle !== name ? `${f.seoTitle} — ${name}` : name
    const fullTitle = `${title} | ${SITE_NAME}`
    const description = (f.seoDescription || f.bio || '').slice(0, 160)
    const canonical = `${SITE_URL}/founders/${row.slug}`
    const image = absoluteUrl(f.coverImage ?? f.avatar)
    const bioParagraphs = (f.bio ?? '')
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(Boolean)
      .map(p => `<p>${esc(p)}</p>`)
      .join('\n')

    const sameAs = [f.website, f.instagram, f.linkedin, f.youtube, f.tiktok, f.podcast, f.newsletter]
      .filter((v): v is string => !!v)

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name,
      ...(f.alternateName ? { alternateName: f.alternateName } : {}),
      description: f.bio ?? '',
      url: canonical,
      ...(image ? { image } : {}),
      ...(sameAs.length ? { sameAs } : {}),
      ...(f.topics?.length ? { knowsAbout: f.topics.map(t => t.name).filter(Boolean) } : {}),
    }

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(fullTitle)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:site_name" content="${esc(SITE_NAME)}">
<meta property="og:type" content="profile">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:title" content="${esc(fullTitle)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ''}
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(fullTitle)}">
${description ? `<meta name="twitter:description" content="${esc(description)}">` : ''}
${image ? `<meta name="twitter:image" content="${esc(image)}">` : ''}
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body>
<article>
<h1>${esc(name)}</h1>
${bioParagraphs}
</article>
</body>
</html>`

    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        // Short edge cache — stays fresh soon after a publish/edit without
        // re-querying Supabase on every single crawl.
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      },
    })
  } catch (err) {
    return new Response(`SSR failed: ${err instanceof Error ? err.message : 'unknown error'}`, { status: 500 })
  }
})
