// Frontend client for the Meta Ads read-only endpoint (/api/meta).
// Token and ad account id stay in the server environment; the browser only
// ever receives a configured boolean and aggregate insights numbers.

export type MetaRange = 'today' | 'yesterday' | 'last_7d' | 'last_30d'

export interface MetaInsights {
  spend: number | null
  impressions: number | null
  clicks: number | null
  ctr: number | null
  cpc: number | null
  currency: string | null
}

export type MetaState = 'connected' | 'not-configured' | 'unavailable'

export async function getMetaStatus(): Promise<MetaState> {
  try {
    const res = await fetch('/api/meta', { method: 'GET' })
    const d = (await res.json().catch(() => null)) as { configured?: unknown } | null
    if (!res.ok || !d || typeof d.configured !== 'boolean') return 'unavailable'
    return d.configured ? 'connected' : 'not-configured'
  } catch {
    return 'unavailable'
  }
}

export async function fetchMetaInsights(
  range: MetaRange,
): Promise<{ ok: boolean; insights?: MetaInsights; error?: string }> {
  try {
    const res = await fetch('/api/meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ range }),
    })
    const d = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (res.ok && d?.ok === true && d.insights && typeof d.insights === 'object') {
      return { ok: true, insights: d.insights as MetaInsights }
    }
    return {
      ok: false,
      error: typeof d?.error === 'string' ? d.error : 'Meta insights request failed.',
    }
  } catch {
    return { ok: false, error: 'The Meta server function is unavailable (local preview or network error).' }
  }
}
