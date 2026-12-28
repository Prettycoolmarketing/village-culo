// Best-effort fetch of a YouTube video's own caption track, turned into
// plain transcript text — the same raw material staff currently copy by
// hand into the dashboard's "Paste a transcript" box, fetched automatically
// instead. YouTube's official Data API only exposes caption *download* to
// the video's own channel owner (OAuth), so this uses the same technique
// most public "get me this video's transcript" tools use: read the
// video's own watch page, pull the caption track list out of its embedded
// player config, then fetch that track's own timedtext URL.
//
// This is inherently best-effort, not a documented/guaranteed API — if
// YouTube changes the watch page's structure, or a given video simply has
// captions turned off, this returns no transcript rather than erroring the
// whole import. Callers must treat an empty result as "nothing to work
// with here," not as a failure.
//
// Deploy: supabase functions deploy fetch-youtube-transcript --no-verify-jwt

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

interface CaptionTrack {
  baseUrl: string
  languageCode: string
  kind?: string // 'asr' = auto-generated
  name?: { simpleText?: string }
}

function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/shorts\/|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/,
  ]
  for (const re of patterns) {
    const m = url.match(re)
    if (m) return m[1]!
  }
  return null
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

function pickTrack(tracks: CaptionTrack[]): CaptionTrack | undefined {
  // Prefer a real (non auto-generated) English track, then auto-generated
  // English, then whatever's first — a transcript in the wrong language is
  // still more useful to a human editor deciding whether to use this video
  // than nothing, but English is what the writer prompt expects.
  return (
    tracks.find(t => t.languageCode?.startsWith('en') && t.kind !== 'asr') ??
    tracks.find(t => t.languageCode?.startsWith('en')) ??
    tracks[0]
  )
}

async function fetchTranscriptText(videoId: string): Promise<{ transcript?: string; reason?: string }> {
  const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
  })
  if (!pageRes.ok) return { reason: `Could not load the video page (${pageRes.status})` }
  const html = await pageRes.text()

  const match = html.match(/"captionTracks":(\[.*?\])(?=,")/)
  if (!match) return { reason: 'This video has no captions available' }

  let tracks: CaptionTrack[]
  try {
    tracks = JSON.parse(match[1]!.replace(/\\u0026/g, '&'))
  } catch {
    return { reason: 'Could not read this video\'s caption list' }
  }
  if (!tracks.length) return { reason: 'This video has no captions available' }

  const track = pickTrack(tracks)
  if (!track?.baseUrl) return { reason: 'This video has no usable caption track' }

  const captionRes = await fetch(track.baseUrl, { headers: { 'User-Agent': UA } })
  if (!captionRes.ok) return { reason: `Could not fetch the caption track (${captionRes.status})` }
  const xml = await captionRes.text()

  const lines = [...xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)]
    .map(m => decodeEntities(m[1]!.replace(/\n/g, ' ')).trim())
    .filter(Boolean)
  if (!lines.length) return { reason: 'This video\'s caption track came back empty' }

  return { transcript: lines.join(' ').replace(/\s+/g, ' ').trim() }
}

serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  try {
    const body = await req.json() as { url?: string }
    if (!body?.url?.trim()) throw new Error('url is required')

    const videoId = extractVideoId(body.url.trim())
    if (!videoId) {
      return new Response(JSON.stringify({ transcript: null, reason: 'Not a recognisable YouTube video URL' }), {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      })
    }

    const { transcript, reason } = await fetchTranscriptText(videoId)
    return new Response(JSON.stringify({ transcript: transcript ?? null, reason: transcript ? undefined : reason }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
