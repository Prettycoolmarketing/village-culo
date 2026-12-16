/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Darkened from #C86A43 — the original failed WCAG AA for white
        // button text (3.75:1) and small body text (3.75:1 on white) alike.
        // #B5552E clears both (4.88:1 on white either direction) while
        // staying in the same hue family — a contrast fix, not a rebrand.
        primary:    '#B5552E',
        secondary:  '#5E6B4A',
        accent:     '#D6A94D',
        background: '#F3F7FA',
        surface:    '#FFFFFF',
        charcoal:   '#2D2A26',
        // Darkened from #7A7570 — passed on white (4.56:1) but failed WCAG
        // AA on the app's own cream background (#F3EDE6, 3.92:1), where
        // text-muted is used constantly for subtitles/descriptions.
        // #6B6660 clears all the real backgrounds it sits on (5.68 white,
        // 4.89 cream, 5.23 #F8F5F0) in the same warm-gray hue.
        muted:      '#6B6660',
        // Lightened variant of `primary` for use as text on dark backgrounds
        // (e.g. the charcoal footer) — the base #B5552E only clears WCAG AA
        // against light backgrounds (4.88:1 on white); against #2D2A26
        // charcoal it drops to 2.92:1. #E0966C clears both normal (5.95:1)
        // and large text on charcoal.
        primaryOnDark: '#E0966C',
        border:     '#E8E2D9',
        stories:     '#C86A43',
        ideas:       '#5E6B4A',
        mercato:     '#D6A94D',
        mapcolor:    '#7A9B76',
        noticeboard: '#B85C3A',
        founders:    '#A8532E',
        piazza:      '#8C6850',

        // ── Pretty Cool Marketing — the service side of the Village ────────
        // Warm terracotta + cream, pulled from prettycoolmarketing.com, so
        // the /marketing funnels read as a sibling brand to the Village's
        // cooler blue-grey palette rather than the same page.
        'pcm-orange':      '#D37342',
        'pcm-orange-dark': '#B95C2F',
        'pcm-dark':        '#2A1C15',
        'pcm-cream':       '#FDEFE6',
        'pcm-sand':        '#FFFAF6',
        'pcm-linen':       '#F0E7DD',
        'pcm-ink':         '#2C2A2B',
        'pcm-muted':       '#6E6A66',
      },
      fontFamily: {
        heading: ['"Playfair Display"', 'Georgia', 'serif'],
        body:    ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        xl:    '1rem',
        '2xl': '1.5rem',
        '3xl': '2rem',
      },
      boxShadow: {
        card: '0 2px 8px rgba(45,42,38,0.07), 0 1px 2px rgba(45,42,38,0.05)',
        md:   '0 4px 12px rgba(45,42,38,0.08), 0 2px 4px rgba(45,42,38,0.05)',
        lg:   '0 10px 30px rgba(45,42,38,0.10), 0 4px 8px rgba(45,42,38,0.05)',
      },
      keyframes: {
        'slide-up-fade': {
          '0%':   { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-up-fade': 'slide-up-fade 0.25s ease-out both',
      },
    },
  },
  plugins: [],
}

