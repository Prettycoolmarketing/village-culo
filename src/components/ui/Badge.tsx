
type BadgeVariant = 'primary' | 'secondary' | 'accent' | 'stories' | 'ideas' | 'mercato' | 'map' | 'noticeboard' | 'founders' | 'piazza' | 'neutral'

interface BadgeProps {
  label: string
  variant?: BadgeVariant
  className?: string
  // Set to "listitem" when this Badge is a direct child of a role="list"
  // container (e.g. a "Topics" pill row) — ARIA requires list items to be
  // explicitly marked, or axe's aria-required-children flags the parent
  // list as missing them even though the pills are right there visually.
  role?: string
}

// These pill badges render small (12px) text on a light tint background, so
// the plain `text-primary`/`text-muted` tokens (tuned for solid buttons and
// body copy on white/cream) fall just short of WCAG AA here — e.g. #B5552E
// on its own 10%-tint background measures 4.27:1, and #6B6660 on `border`
// measures 4.41:1, both under the 4.5:1 floor for normal text. `#9C4624`
// (already used as the brand hover-darken shade) and `#5C5752` clear both.
const variantClasses: Record<BadgeVariant, string> = {
  primary:     'bg-primary/10 text-[#9C4624]',
  // "secondary" is used sitewide specifically for Topic badges (cards,
  // detail pages, widgets) — recoloured from green to the same light blue
  // used elsewhere for informational tags, rather than the secondary brand
  // green, which reads as more of a "success/active" colour than a plain tag.
  secondary:   'bg-[#EBF2F8] text-[#3E6E92]',
  accent:      'bg-accent/10 text-accent',
  stories:     'bg-primary/10 text-[#9C4624]',
  // Recoloured from green to the same light blue as "secondary" — an Idea
  // tag is informational like a Topic tag, not a "success/active" state.
  ideas:       'bg-[#EBF2F8] text-[#3E6E92]',
  mercato:     'bg-primary/10 text-[#9C4624]',
  map:         'bg-[#7A9B76]/10 text-[#4e6b4a]',
  // noticeboard/piazza text darkened from the raw brand hex (same tint-bg
  // pattern as primary/neutral above) — #B85C3A and #8C6850 on their own
  // 10%-tint backgrounds measured 4.00:1 and 4.40:1, both under WCAG AA.
  noticeboard: 'bg-[#B85C3A]/10 text-[#8A4122]',
  founders:    'bg-[#A8532E]/10 text-[#A8532E]',
  piazza:      'bg-[#8C6850]/10 text-[#644A33]',
  neutral:     'bg-border text-[#5C5752]',
}

export function Badge({ label, variant = 'neutral', className = '', role }: BadgeProps) {
  return (
    <span
      role={role}
      className={`
        inline-flex items-center px-2.5 py-0.5 rounded-full
        text-xs font-medium font-body tracking-wide
        ${variantClasses[variant]}
        ${className}
      `}
    >
      {label}
    </span>
  )
}
