// CULO Village — submit-pcm-lead Edge Function
//
// Anonymous visitors on culovillage.com/marketing submit a short form
// (name, email, phone, website) before pricing is revealed. Routed through
// here with the service role key for the same reason submit-waitlist is —
// direct anon REST inserts get rejected at Supabase's API gateway in
// production even when RLS would allow them.
//
// Deploy: supabase functions deploy submit-pcm-lead --no-verify-jwt

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2'

const SUPABASE_URL          = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface LeadBody {
  name?: string
  email: string
  phone?: string
  website?: string
  source: string   // e.g. 'marketing-publishing' | 'marketing-social'
  // Captured on the quote form so Shakas can research/follow/contact the
  // person before the call, and have their details ready on the day.
  youtube?: string
  rss?: string
  instagramCount?: string
  instagram?: string
  facebook?: string
  tiktok?: string
  linkedin?: string
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  try {
    const body = await req.json() as LeadBody
    const email = body.email?.trim().toLowerCase()
    if (!email || !email.includes('@')) throw new Error('A real email address is required')

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE)

    const entry = {
      id: crypto.randomUUID(),
      name: body.name?.trim() || undefined,
      email,
      phone: body.phone?.trim() || undefined,
      website: body.website?.trim() || undefined,
      source: body.source || 'marketing',
      createdAt: new Date().toISOString(),
      youtube: body.youtube?.trim() || undefined,
      rss: body.rss?.trim() || undefined,
      instagramCount: body.instagramCount?.trim() || undefined,
      instagram: body.instagram?.trim() || undefined,
      facebook: body.facebook?.trim() || undefined,
      tiktok: body.tiktok?.trim() || undefined,
      linkedin: body.linkedin?.trim() || undefined,
    }

    const { error: insertError } = await admin.from('pcm_leads').insert({
      id: entry.id,
      email: entry.email,
      data: entry,
    })
    if (insertError) throw new Error(insertError.message)

    // Enrol into the "C" nurture sequence (Pretty Cool Marketing leads) —
    // best-effort, never blocks the lead capture itself.
    try {
      await admin.from('email_sequence_enrollments').insert({
        id: crypto.randomUUID(),
        sequence_id: 'C',
        email,
        data: {
          sequenceId: 'C', email, name: entry.name, source: entry.source,
          startedAt: entry.createdAt, sentDays: [], status: 'active',
        },
      })
      // A day:0 step otherwise only goes out on the next daily cron run (up
      // to ~24h away) — same fix as enroll-email-sequence. Awaited, not
      // fire-and-forget, so the Deno isolate doesn't get torn down before
      // the fetch completes. Failure here is swallowed; the daily cron
      // remains the real safety net.
      try {
        await fetch(`${SUPABASE_URL}/functions/v1/send-sequence-emails`, { method: 'POST' })
      } catch { /* best-effort — the daily cron will still catch this */ }
    } catch { /* best-effort */ }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }
})
