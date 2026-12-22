// Hands a computed archive quote from PublishingQuoteModal over to
// ServiceContactPage without putting an email address in the URL — the
// quote tool and the booking page are two different routes, so this is the
// one thing that needs to survive the navigation between them.

const KEY = 'pcm_quote_context_v1'

export interface QuoteContext {
  service: 'publishing' | 'creatives' | 'full'
  serviceName: string
  monthlyPrice: number
  archiveTotal: number
  email: string
}

export function saveQuoteContext(ctx: QuoteContext): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(ctx)) } catch { /* private mode — no-op */ }
}

export function readQuoteContext(): QuoteContext | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? JSON.parse(raw) as QuoteContext : null
  } catch {
    return null
  }
}

export function clearQuoteContext(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode — no-op */ }
}
