// Shared by JoinSetupPage (first-time signup) and ResumeResearchBanner
// (retry, whether a founder hit "Unable to locate you" or staff are
// running research by hand from Founder Management) — both ask for the
// same real links, the same way, for the same reason: a founder with
// several real, verifiable public profiles used to be able to submit only
// ONE of them, and if that one didn't resolve, research came back with
// nothing even when another link she had would have worked.
//
// `prefill` marks the two platforms that actually have a bulk-capture
// connector on Import (YouTubeConnectForm / website's connect form in
// DashboardImportContentPage) — what's typed here gets handed to that
// connector via setConnectPrefill, ready in one click instead of making a
// founder go find and retype the same link there. Instagram and LinkedIn
// have no bulk-capture connector in this app; they're real research
// signal (verifying who this founder is) but nothing imports from them
// automatically — the hint text says so plainly rather than leaving that
// difference to guesswork.
export const ONBOARDING_LINK_FIELDS = [
  { key: 'website' as const, label: 'Website', placeholder: 'yourbusiness.com', prefill: 'website' as const,
    hint: 'Helps us verify you — and if it\'s a blog, your posts will be ready to import as articles.' },
  { key: 'instagram' as const, label: 'Instagram', placeholder: '@yourusername', prefill: undefined,
    hint: 'Helps us verify who you are. We don\'t pull your posts in automatically yet.' },
  { key: 'linkedin' as const, label: 'LinkedIn', placeholder: 'linkedin.com/in/yourname', prefill: undefined,
    hint: 'Helps us verify who you are and write a stronger first bio.' },
  { key: 'youtube' as const, label: 'YouTube', placeholder: '@yourchannel', prefill: 'youtube' as const,
    hint: 'Helps us verify you — and your channel will be ready to import as articles.' },
]

export type OnboardingLinkKey = typeof ONBOARDING_LINK_FIELDS[number]['key']

// Auto-prepend https:// rather than making a founder notice and fix a
// scheme-less link themselves (confirmed real friction). A bare "@handle"
// is left as-is — founder.instagram etc. don't require a full URL, and
// runOnboardingResearch/runFounderResearch both already treat a plain
// handle as a real research lead, not just a link.
export function normalizeOnboardingLink(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('@')) return trimmed
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).toString()
  } catch {
    return trimmed
  }
}

// A real name typed into the Name field and a real LinkedIn link pasted
// into the LinkedIn field used to be allowed to disagree completely — a
// founder could submit "ssa" as her name next to a genuine
// linkedin.com/in/dr-shalini-sharma link, and research then failed to
// verify "ssa" against that profile and came back with nothing, even
// though the exact right source was sitting right there (confirmed real:
// ssa@krystahl.com). LinkedIn's own profile slug is almost always the
// person's real name (e.g. "dr-shalini-sharma" -> "Dr Shalini Sharma"),
// so it's used to auto-fill Name whenever that field is still blank/a
// bare handle — a suggestion the founder can still edit, not a silent
// override of anything they already typed themselves.
export function nameFromLinkedinUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const match = trimmed.match(/linkedin\.com\/in\/([^/?#]+)/i)
  if (!match) return null
  let slug = decodeURIComponent(match[1])
  // LinkedIn appends a random id suffix to non-unique slugs (e.g.
  // "jane-doe-7a3b2c19") — strip a trailing dash + 6-plus alphanumeric
  // chars only when it actually contains a digit, so a real all-letter
  // last segment (like "sharma") is never mistaken for one.
  slug = slug.replace(/-[a-z0-9]{6,}$/i, m => (/\d/.test(m) ? '' : m))
  const words = slug.split('-').filter(Boolean)
  if (words.length === 0) return null
  return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}
