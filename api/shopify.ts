// Shopify store endpoint (read-first).
// GET  -> { configured, provider, access }  (token/domain never returned)
// POST { action: 'summary' }
//      -> { ok, shop: { name, domain, currency }, productsCount, ordersCount }
// POST { action: 'seo_audit', limit? }
//      -> { ok, audited, truncated, counts, rows }  (read-only audit)
//
// Security: same-origin only; SHOPIFY_STORE_DOMAIN plus either Dev Dashboard
// client credentials (SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET, preferred)
// or a legacy SHOPIFY_ADMIN_TOKEN live ONLY in the server environment, added
// by the founder in Vercel. Client credentials are exchanged server-side for
// a short-lived access token; secrets/tokens are never returned or logged.
// This phase performs NO mutations: SEO fixes will be proposed in batches
// and applied only after explicit founder approval (write_products scope).

import { env, isCrossSite, parseBody, type ApiRequest, type ApiResponse } from './_shared.js'

export const config = { maxDuration: 60 }

const API_VERSION = '2025-01'
const MAX_AUDIT = 1000
const AUDIT_TIME_BUDGET_MS = 50_000
const PAGE_SIZE = 50
const SHORT_DESCRIPTION = 120

const legacyToken = (): string => env('SHOPIFY_ADMIN_TOKEN')
const clientId = (): string => env('SHOPIFY_CLIENT_ID')
const clientSecret = (): string => env('SHOPIFY_CLIENT_SECRET')
const hasClientCredentials = (): boolean => clientId().length > 0 && clientSecret().length > 0
const domain = (): string =>
  env('SHOPIFY_STORE_DOMAIN')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase()
const configured = (): boolean =>
  (legacyToken().length > 0 || hasClientCredentials()) &&
  /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain())

// --- Access-token resolution -------------------------------------------------
// Dev Dashboard apps have no static shpat_ token: exchange client credentials
// for a short-lived token and cache it in module memory until near expiry.
interface TokenResult { ok: boolean; status: number; token?: string; code?: string; error?: string }
let cachedToken: { value: string; expiresAt: number; domain: string; clientId: string } | null = null
let tokenExchange: Promise<TokenResult> | null = null

async function exchangeClientCredentials(): Promise<TokenResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const upstream = await fetch(`https://${domain()}/admin/oauth/access_token`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: clientId(),
        client_secret: clientSecret(),
        grant_type: 'client_credentials',
      }),
    })
    const data = (await upstream.json().catch(() => null)) as {
      access_token?: unknown
      expires_in?: unknown
      error?: unknown
    } | null
    const accessToken = typeof data?.access_token === 'string' ? data.access_token : ''
    if (!upstream.ok || !accessToken) {
      // Surface only Shopify's machine error code (e.g. invalid_client),
      // never the secret, token, or raw response body.
      const rawCode = typeof data?.error === 'string' ? data.error : ''
      const code = /^[a-z0-9_]+$/i.test(rawCode) ? rawCode : 'shopify_auth_failed'
      return {
        ok: false, status: upstream.status === 401 || upstream.status === 400 ? 401 : 502, code,
        error: `Shopify rejected the Dev Dashboard client credentials (${code}). Check SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in Vercel, and that the app is installed on this store with scopes read_products, write_products, read_orders, read_inventory, read_locations.`,
      }
    }
    const expiresIn = typeof data?.expires_in === 'number' && Number.isFinite(data.expires_in)
      ? data.expires_in
      : null
    if (expiresIn !== null && expiresIn > 90) {
      cachedToken = {
        value: accessToken,
        expiresAt: Date.now() + (expiresIn - 60) * 1000,
        domain: domain(),
        clientId: clientId(),
      }
    } else {
      cachedToken = null
    }
    return { ok: true, status: 200, token: accessToken }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return {
      ok: false, status: aborted ? 504 : 502,
      code: aborted ? 'timeout' : 'network_error',
      error: aborted
        ? 'Shopify token exchange took too long. Please try again.'
        : 'Could not reach Shopify to exchange client credentials.',
    }
  } finally {
    clearTimeout(timer)
  }
}

async function resolveToken(forceRefresh = false): Promise<TokenResult> {
  if (!hasClientCredentials()) {
    return { ok: true, status: 200, token: legacyToken() }
  }
  if (!forceRefresh && cachedToken && cachedToken.domain === domain() && cachedToken.clientId === clientId() && cachedToken.expiresAt > Date.now()) {
    return { ok: true, status: 200, token: cachedToken.value }
  }
  if (forceRefresh) cachedToken = null
  if (!tokenExchange) {
    tokenExchange = exchangeClientCredentials().finally(() => { tokenExchange = null })
  }
  return tokenExchange
}

interface GqlError { message?: unknown; extensions?: { code?: unknown } }
interface GqlResult<T> {
  ok: boolean
  status: number
  data?: T
  code?: string
  error?: string
}

async function shopifyGraphql<T>(query: string, variables?: Record<string, unknown>): Promise<GqlResult<T>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await resolveToken(attempt > 0)
    if (!auth.ok || !auth.token) {
      return { ok: false, status: auth.status, code: auth.code, error: auth.error }
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25_000)
    try {
      const upstream = await fetch(`https://${domain()}/admin/api/${API_VERSION}/graphql.json`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': auth.token,
        },
        body: JSON.stringify({ query, ...(variables ? { variables } : {}) }),
      })
      const data = (await upstream.json().catch(() => null)) as {
        data?: T
        errors?: GqlError[]
      } | null
      // Cached client-credentials token may have been revoked/expired early:
      // drop it and retry once with a fresh exchange.
      if (upstream.status === 401 && hasClientCredentials() && attempt === 0) continue
      if (upstream.status === 401 || upstream.status === 403) {
        return {
          ok: false, status: 401, code: 'invalid_token',
          error: hasClientCredentials()
            ? 'Shopify rejected the exchanged access token. Check the Dev Dashboard app is installed on this store with scopes read_products, write_products, read_orders, read_inventory, read_locations, and that SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET in Vercel match that app.'
            : 'Shopify rejected the Admin API token (invalid, revoked, or missing scopes). Check SHOPIFY_ADMIN_TOKEN and the app scopes (read_products, write_products, read_orders, read_inventory, read_locations).',
        }
      }
      if (!upstream.ok) {
        return { ok: false, status: 502, code: 'upstream_error', error: 'Shopify Admin API returned an error. Check SHOPIFY_STORE_DOMAIN (your-store.myshopify.com) and try again.' }
      }
      const errors = Array.isArray(data?.errors) ? data.errors : []
      if (errors.length > 0 && !data?.data) {
        const accessDenied = errors.some(e =>
          e?.extensions?.code === 'ACCESS_DENIED' ||
          (typeof e?.message === 'string' && /access denied|permission/i.test(e.message)))
        return accessDenied
          ? {
              ok: false, status: 403, code: 'missing_scope',
              error: 'Shopify denied access: the app is missing a required scope. Grant read_products, write_products, read_orders, read_inventory and read_locations in the Dev Dashboard, reinstall/update the app on the store if Shopify asks, then try again.',
            }
          : { ok: false, status: 502, code: 'upstream_error', error: 'Shopify Admin API returned a GraphQL error. Please try again.' }
      }
      return { ok: true, status: 200, data: data?.data }
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      return {
        ok: false, status: aborted ? 504 : 502,
        code: aborted ? 'timeout' : 'network_error',
        error: aborted ? 'Shopify Admin API took too long. Please try again.' : 'Could not reach Shopify Admin API.',
      }
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, status: 502, code: 'upstream_error', error: 'Shopify Admin API returned an error. Please try again.' }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

async function summary(res: ApiResponse): Promise<void> {
  const main = await shopifyGraphql<{
    shop?: { name?: unknown; myshopifyDomain?: unknown; currencyCode?: unknown }
    productsCount?: { count?: unknown }
  }>(`query { shop { name myshopifyDomain currencyCode } productsCount { count } }`)
  if (!main.ok) {
    res.status(main.status).json({ ok: false, code: main.code, error: main.error })
    return
  }
  // Orders count needs read_orders; treat scope failure as null, not fatal.
  const orders = await shopifyGraphql<{ ordersCount?: { count?: unknown } }>(
    `query { ordersCount { count } }`,
  )
  res.status(200).json({
    ok: true,
    shop: {
      name: str(main.data?.shop?.name),
      domain: str(main.data?.shop?.myshopifyDomain),
      currency: str(main.data?.shop?.currencyCode),
    },
    productsCount: num(main.data?.productsCount?.count),
    ordersCount: orders.ok ? num(orders.data?.ordersCount?.count) : null,
  })
}

interface ProductNode {
  id?: unknown
  title?: unknown
  handle?: unknown
  status?: unknown
  descriptionHtml?: unknown
  totalInventory?: unknown
  seo?: { title?: unknown; description?: unknown } | null
  featuredImage?: { id?: unknown } | null
}

const stripHtml = (html: string): string =>
  html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()

async function seoAudit(res: ApiResponse, rawLimit: unknown): Promise<void> {
  const limit = Math.min(
    MAX_AUDIT,
    Math.max(1, typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? Math.floor(rawLimit) : MAX_AUDIT),
  )
  const products: ProductNode[] = []
  let cursor: string | null = null
  let hasNext = true
  const auditStartedAt = Date.now()
  while (hasNext && products.length < limit) {
    if (products.length > 0 && Date.now() - auditStartedAt > AUDIT_TIME_BUDGET_MS) break
    const page = await shopifyGraphql<{
      products?: {
        nodes?: ProductNode[]
        pageInfo?: { hasNextPage?: unknown; endCursor?: unknown }
      }
    }>(
      `query($first: Int!, $after: String) {
        products(first: $first, after: $after, sortKey: TITLE) {
          nodes {
            id title handle status descriptionHtml totalInventory
            seo { title description }
            featuredImage { id }
          }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { first: Math.min(PAGE_SIZE, limit - products.length), after: cursor },
    )
    if (!page.ok) {
      res.status(page.status).json({ ok: false, code: page.code, error: page.error })
      return
    }
    const nodes = Array.isArray(page.data?.products?.nodes) ? page.data.products.nodes : []
    products.push(...nodes)
    hasNext = page.data?.products?.pageInfo?.hasNextPage === true
    cursor = str(page.data?.products?.pageInfo?.endCursor)
    if (!cursor) hasNext = false
  }

  const titleCounts = new Map<string, number>()
  for (const p of products) {
    const key = (str(p.title) ?? '').toLowerCase()
    if (key) titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1)
  }

  const rows = products.map(p => {
    const title = str(p.title) ?? '(untitled)'
    const descriptionLength = stripHtml(typeof p.descriptionHtml === 'string' ? p.descriptionHtml : '').length
    const inventory = num(p.totalInventory)
    const status = str(p.status) ?? 'UNKNOWN'
    const issues: string[] = []
    if (!str(p.seo?.title)) issues.push('missing_seo_title')
    if (!str(p.seo?.description)) issues.push('missing_meta_description')
    if (descriptionLength === 0) issues.push('missing_description')
    else if (descriptionLength < SHORT_DESCRIPTION) issues.push('short_description')
    if (status === 'ACTIVE' && inventory !== null && inventory <= 0) issues.push('zero_inventory_active')
    if (!p.featuredImage?.id) issues.push('missing_image')
    if ((titleCounts.get(title.toLowerCase()) ?? 0) > 1) issues.push('duplicate_title')
    return {
      id: str(p.id), title, handle: str(p.handle), status,
      seoTitle: str(p.seo?.title), metaDescription: str(p.seo?.description),
      descriptionLength, totalInventory: inventory,
      hasImage: Boolean(p.featuredImage?.id), issues,
    }
  })

  const count = (issue: string): number => rows.filter(r => r.issues.includes(issue)).length
  res.status(200).json({
    ok: true,
    audited: rows.length,
    truncated: hasNext,
    counts: {
      missingSeoTitle: count('missing_seo_title'),
      missingMetaDescription: count('missing_meta_description'),
      missingDescription: count('missing_description'),
      shortDescription: count('short_description'),
      zeroInventoryActive: count('zero_inventory_active'),
      missingImage: count('missing_image'),
      duplicateTitles: count('duplicate_title'),
      withIssues: rows.filter(r => r.issues.length > 0).length,
    },
    rows,
  })
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ ok: false, error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }
  if (req.method === 'GET') {
    res.status(200).json({ configured: configured(), provider: 'shopify', access: 'read-first' })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.', code: 'method_not_allowed' })
    return
  }
  if (!configured()) {
    res.status(503).json({
      ok: false, code: 'not_configured',
      error: 'Shopify is not connected yet. Install the Dev Dashboard app on the store (scopes: read_products, write_products, read_orders, read_inventory, read_locations), then add SHOPIFY_STORE_DOMAIN, SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET to the Vercel server environment and redeploy.',
    })
    return
  }
  const parsed = parseBody(req)
  if ('error' in parsed) {
    res.status(400).json({ ok: false, error: parsed.error, code: 'bad_request' })
    return
  }
  const action = parsed.body.action
  if (action === 'summary') return summary(res)
  if (action === 'seo_audit') return seoAudit(res, parsed.body.limit)
  res.status(400).json({ ok: false, error: "Unknown action. Use 'summary' or 'seo_audit'.", code: 'bad_request' })
}
