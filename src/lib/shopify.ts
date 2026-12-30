// Frontend client for the Shopify endpoint (/api/shopify).
// Store domain and Admin token stay in the server environment; the browser
// only ever receives a configured boolean, shop summary and audit results.

export type ShopifyState = 'connected' | 'not-configured' | 'unavailable'

export interface ShopifySummary {
  shop: { name: string | null; domain: string | null; currency: string | null }
  productsCount: number | null
  ordersCount: number | null
}

export interface ShopifyAuditCounts {
  missingSeoTitle: number
  missingMetaDescription: number
  missingDescription: number
  shortDescription: number
  zeroInventoryActive: number
  missingImage: number
  duplicateTitles: number
  withIssues: number
}

export interface ShopifyAuditRow {
  id: string | null
  title: string
  handle: string | null
  status: string
  seoTitle: string | null
  metaDescription: string | null
  descriptionLength: number
  totalInventory: number | null
  price: number | null
  vendor: string | null
  productType: string | null
  hasImage: boolean
  issues: string[]
}

export interface ShopifyAudit {
  audited: number
  truncated: boolean
  counts: ShopifyAuditCounts
  rows: ShopifyAuditRow[]
}

export async function getShopifyStatus(): Promise<ShopifyState> {
  try {
    const res = await fetch('/api/shopify', { method: 'GET' })
    const d = (await res.json().catch(() => null)) as { configured?: unknown } | null
    if (!res.ok || !d || typeof d.configured !== 'boolean') return 'unavailable'
    return d.configured ? 'connected' : 'not-configured'
  } catch {
    return 'unavailable'
  }
}

async function postShopify(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const res = await fetch('/api/shopify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const d = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok || d?.ok !== true) {
    throw new Error(typeof d?.error === 'string' ? d.error : 'Shopify request failed.')
  }
  return d
}

export async function fetchShopifySummary(): Promise<{ ok: boolean; summary?: ShopifySummary; error?: string }> {
  try {
    const d = await postShopify({ action: 'summary' })
    return {
      ok: true,
      summary: {
        shop: d?.shop as ShopifySummary['shop'],
        productsCount: typeof d?.productsCount === 'number' ? d.productsCount : null,
        ordersCount: typeof d?.ordersCount === 'number' ? d.ordersCount : null,
      },
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Shopify summary request failed.' }
  }
}

export async function runShopifySeoAudit(limit = 250): Promise<{ ok: boolean; audit?: ShopifyAudit; error?: string }> {
  try {
    const d = await postShopify({ action: 'seo_audit', limit })
    return {
      ok: true,
      audit: {
        audited: typeof d?.audited === 'number' ? d.audited : 0,
        truncated: d?.truncated === true,
        counts: d?.counts as ShopifyAuditCounts,
        rows: Array.isArray(d?.rows) ? (d.rows as ShopifyAuditRow[]) : [],
      },
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Shopify SEO audit failed.' }
  }
}

export interface ShopifySeoProposal {
  id: string | null
  title: string
  handle: string | null
  status: string
  price: number | null
  vendor: string | null
  productType: string | null
  currentSeoTitle: string | null
  currentMeta: string | null
  proposedSeoTitle: string | null
  proposedMeta: string | null
}

export interface ShopifySeoFixPreview {
  scanned: number
  truncated: boolean
  counts: {
    products: number
    proposedTitles: number
    proposedMetas: number
    byStatus: Record<string, { products: number; titles: number; metas: number }>
  }
  proposals: ShopifySeoProposal[]
}

export async function previewShopifySeoFix(): Promise<{ ok: boolean; preview?: ShopifySeoFixPreview; error?: string }> {
  try {
    const d = await postShopify({ action: 'seo_fix_preview' })
    return {
      ok: true,
      preview: {
        scanned: typeof d?.scanned === 'number' ? d.scanned : 0,
        truncated: d?.truncated === true,
        counts: d?.counts as ShopifySeoFixPreview['counts'],
        proposals: Array.isArray(d?.proposals) ? (d.proposals as ShopifySeoProposal[]) : [],
      },
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Shopify SEO fix preview failed.' }
  }
}
