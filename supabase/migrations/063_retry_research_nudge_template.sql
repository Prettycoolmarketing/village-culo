-- Template for send-nudges' new condition 7 (IMPORTED CONTENT, RESEARCH
-- FOUND NOTHING) — see supabase/functions/send-nudges/index.ts. Same
-- data-jsonb pattern as every other row in 046_email_nudge_templates.sql.

INSERT INTO email_nudge_templates (id, data) VALUES
  ('retryResearchNudgeSentAt', jsonb_build_object(
    'id', 'retryResearchNudgeSentAt',
    'title', 'Imported content, research found nothing',
    'subject', 'We couldn''t find you online — one real link fixes it',
    'bodyHtml', '<p>Hey {{name}},</p><p>You''ve already imported real content into your Village profile, but we couldn''t find a verified match for you online to write your bio from — usually this just means we need a real name and a real link to check, not just a username.</p><p>The content you''ve already imported (your YouTube videos, for example) counts automatically once you retry — you just need to add your real name and at least one link (YouTube, website, Instagram or LinkedIn all work).</p><p><a href="https://www.culovillage.com/dashboard/profile">Add your details and retry →</a></p><p>Having trouble? Just reply to this email.</p><p>With love,<br/>Shakas</p>'
  ))
ON CONFLICT (id) DO NOTHING;
