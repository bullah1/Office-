// Shopify store endpoint (read-first).
// GET  -> { configured, provider, access }  (token/domain never returned)
// POST { action: 'summary' }
//      -> { ok, shop: { name, domain, currency }, productsCount, ordersCount }
// POST { action: 'seo_audit', limit? }
//      -> { ok, audited, truncated, counts, rows }  (read-only audit)
// POST { action: 'seo_fix_preview' }
//      -> { ok, scanned, truncated, counts, proposals }  (read-only)
// POST { action: 'seo_fix_apply', items: [{ id, seoTitle?, metaDescription? }] }
//      -> { ok, counts, results }  (write; founder-approved batches only)
// POST { action: 'stock_set', productIds: [...], quantity: 10 }
//      -> { ok, counts, results }  (write; founder-approved batches only,
//         needs write_inventory scope; sets available qty per variant)
// POST { action: 'image_apply', items: [{ productId, filename, altText, imageBase64 }] }
//      -> { ok, counts, results }  (write; founder-approved Batch 2 only.
//         Adds cleaned image as new first media; original media is KEPT.)
//
// Security: same-origin only; SHOPIFY_STORE_DOMAIN plus either Dev Dashboard
// client credentials (SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET, preferred)
// or a legacy SHOPIFY_ADMIN_TOKEN live ONLY in the server environment, added
// by the founder in Vercel. Client credentials are exchanged server-side for
// a short-lived access token; secrets/tokens are never returned or logged.
// SEO fixes are proposed via seo_fix_preview and applied via seo_fix_apply
// ONLY after explicit founder approval of the preview (write_products scope).
// Existing SEO values are never overwritten by the preview generator.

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
  gqlErrors?: string[]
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
      return { ok: true, status: 200, data: data?.data, gqlErrors: errors.map(e => typeof e?.message === 'string' ? e.message : 'GraphQL error') }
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
  featuredImage?: { id?: unknown; url?: unknown; altText?: unknown; width?: unknown; height?: unknown } | null
  images?: { nodes?: { id?: unknown; url?: unknown; altText?: unknown; width?: unknown; height?: unknown }[] } | null
  mediaCount?: { count?: unknown } | null
  vendor?: unknown
  productType?: unknown
  priceRangeV2?: { minVariantPrice?: { amount?: unknown; currencyCode?: unknown } | null } | null
}

const stripHtml = (html: string): string =>
  html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()

interface FetchResult { products: ProductNode[]; truncated: boolean }

async function fetchProducts(limit: number): Promise<FetchResult | { errorStatus: number; code?: string; error?: string }> {
  const products: ProductNode[] = []
  let cursor: string | null = null
  let hasNext = true
  const startedAt = Date.now()
  while (hasNext && products.length < limit) {
    if (products.length > 0 && Date.now() - startedAt > AUDIT_TIME_BUDGET_MS) break
    const page = await shopifyGraphql<{
      products?: {
        nodes?: ProductNode[]
        pageInfo?: { hasNextPage?: unknown; endCursor?: unknown }
      }
    }>(
      `query($first: Int!, $after: String) {
        products(first: $first, after: $after, sortKey: TITLE) {
          nodes {
            id title handle status descriptionHtml totalInventory vendor productType
            seo { title description }
            featuredImage { id url altText width height }
            images(first: 5) { nodes { id url altText width height } }
            mediaCount { count }
            priceRangeV2 { minVariantPrice { amount currencyCode } }
          }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { first: Math.min(PAGE_SIZE, limit - products.length), after: cursor },
    )
    if (!page.ok) return { errorStatus: page.status, code: page.code, error: page.error }
    const nodes = Array.isArray(page.data?.products?.nodes) ? page.data.products.nodes : []
    products.push(...nodes)
    hasNext = page.data?.products?.pageInfo?.hasNextPage === true
    cursor = str(page.data?.products?.pageInfo?.endCursor)
    if (!cursor) hasNext = false
  }
  return { products, truncated: hasNext }
}

const priceOf = (p: ProductNode): number | null => {
  const raw = p.priceRangeV2?.minVariantPrice?.amount
  const n = typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

async function seoAudit(res: ApiResponse, rawLimit: unknown): Promise<void> {
  const limit = Math.min(
    MAX_AUDIT,
    Math.max(1, typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? Math.floor(rawLimit) : MAX_AUDIT),
  )
  const fetched = await fetchProducts(limit)
  if ('errorStatus' in fetched) {
    res.status(fetched.errorStatus).json({ ok: false, code: fetched.code, error: fetched.error })
    return
  }
  const { products, truncated: hasNext } = fetched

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
      price: priceOf(p), vendor: str(p.vendor), productType: str(p.productType),
      hasImage: Boolean(p.featuredImage?.id),
      imageCount: num(p.mediaCount?.count) ?? (Array.isArray(p.images?.nodes) ? p.images.nodes.length : 0),
      featuredImage: p.featuredImage?.id ? {
        id: str(p.featuredImage.id), url: str(p.featuredImage.url),
        altText: str(p.featuredImage.altText),
        width: num(p.featuredImage.width), height: num(p.featuredImage.height),
      } : null,
      images: (Array.isArray(p.images?.nodes) ? p.images.nodes : []).map(img => ({
        id: str(img.id), url: str(img.url), altText: str(img.altText),
        width: num(img.width), height: num(img.height),
      })),
      issues,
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


// --- SEO fix batch: preview (read-only) + apply (founder-approved) ----------
const truncateWords = (text: string, max: number): string => {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim().replace(/[\s\-|,]+$/, '').replace(/\s+(with|for|and|&|the|a|an|of|in|on|to)$/i, '')
}

const proposeSeoTitle = (title: string): string => {
  const suffix = /price in bangladesh/i.test(title)
    ? ' | Pet Care Vet'
    : ' Price in Bangladesh | Pet Care Vet'
  return truncateWords(title, 70 - suffix.length) + suffix
}

const formatPrice = (price: number): string =>
  Number.isInteger(price) ? price.toLocaleString('en-IN') : price.toFixed(2)

const proposeMeta = (title: string, price: number | null): string => {
  const tail = price !== null
    ? ` online in Bangladesh at \u09F3${formatPrice(price)}. Genuine product from Pet Care Vet, Faridpur \u2014 cash on delivery nationwide. Order now!`
    : ' online in Bangladesh. Genuine product from Pet Care Vet, Faridpur \u2014 cash on delivery nationwide. Order now!'
  return `Buy ${truncateWords(title, 160 - 4 - tail.length)}${tail}`
}

async function seoFixPreview(res: ApiResponse): Promise<void> {
  const fetched = await fetchProducts(MAX_AUDIT)
  if ('errorStatus' in fetched) {
    res.status(fetched.errorStatus).json({ ok: false, code: fetched.code, error: fetched.error })
    return
  }
  const proposals = []
  let proposedTitles = 0
  let proposedMetas = 0
  const byStatus: Record<string, { products: number; titles: number; metas: number }> = {}
  for (const p of fetched.products) {
    const status = str(p.status) ?? 'UNKNOWN'
    if (status !== 'ACTIVE' && status !== 'DRAFT') continue
    const title = str(p.title) ?? '(untitled)'
    const currentSeoTitle = str(p.seo?.title)
    const currentMeta = str(p.seo?.description)
    const proposedSeoTitle = currentSeoTitle ? null : proposeSeoTitle(title)
    const proposedMeta = currentMeta ? null : proposeMeta(title, priceOf(p))
    if (!proposedSeoTitle && !proposedMeta) continue
    if (proposedSeoTitle) proposedTitles++
    if (proposedMeta) proposedMetas++
    const bucket = (byStatus[status] ??= { products: 0, titles: 0, metas: 0 })
    bucket.products++
    if (proposedSeoTitle) bucket.titles++
    if (proposedMeta) bucket.metas++
    proposals.push({
      id: str(p.id), title, handle: str(p.handle), status,
      price: priceOf(p), vendor: str(p.vendor), productType: str(p.productType),
      currentSeoTitle, currentMeta, proposedSeoTitle, proposedMeta,
    })
  }
  res.status(200).json({
    ok: true,
    scanned: fetched.products.length,
    truncated: fetched.truncated,
    counts: { products: proposals.length, proposedTitles, proposedMetas, byStatus },
    proposals,
  })
}

const MAX_APPLY = 150

async function seoFixApply(res: ApiResponse, rawItems: unknown): Promise<void> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    res.status(400).json({ ok: false, code: 'bad_request', error: 'items must be a non-empty array of { id, seoTitle?, metaDescription? }.' })
    return
  }
  if (rawItems.length > MAX_APPLY) {
    res.status(400).json({ ok: false, code: 'bad_request', error: `Too many items: max ${MAX_APPLY} per request. Split the approved batch.` })
    return
  }
  const results: { id: string | null; ok: boolean; error?: string }[] = []
  for (const raw of rawItems) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const id = str(item.id)
    const seoTitle = str(item.seoTitle)
    const metaDescription = str(item.metaDescription)
    if (!id || !/^gid:\/\/shopify\/Product\/\d+$/.test(id)) {
      results.push({ id, ok: false, error: 'Invalid product id.' })
      continue
    }
    if (!seoTitle && !metaDescription) {
      results.push({ id, ok: false, error: 'Nothing to update: provide seoTitle and/or metaDescription.' })
      continue
    }
    // Shopify replaces the whole seo object on productUpdate, so merge with
    // current values first or setting one field would clear the other.
    const current = await shopifyGraphql<{ product?: { seo?: { title?: unknown; description?: unknown } | null } | null }>(
      `query($id: ID!) { product(id: $id) { seo { title description } } }`,
      { id },
    )
    if (!current.ok) {
      results.push({ id, ok: false, error: current.error ?? 'Could not read current SEO.' })
      continue
    }
    const seo: Record<string, string> = {}
    const mergedTitle = seoTitle ?? str(current.data?.product?.seo?.title)
    const mergedMeta = metaDescription ?? str(current.data?.product?.seo?.description)
    if (mergedTitle) seo.title = mergedTitle.slice(0, 255)
    if (mergedMeta) seo.description = mergedMeta.slice(0, 320)
    const mutation = await shopifyGraphql<{
      productUpdate?: {
        product?: { id?: unknown } | null
        userErrors?: { field?: unknown; message?: unknown }[]
      }
    }>(
      `mutation($input: ProductInput!) {
        productUpdate(input: $input) {
          product { id }
          userErrors { field message }
        }
      }`,
      { input: { id, seo } },
    )
    if (!mutation.ok) {
      results.push({ id, ok: false, error: mutation.error ?? 'Shopify mutation failed.' })
      continue
    }
    const userErrors = Array.isArray(mutation.data?.productUpdate?.userErrors)
      ? mutation.data.productUpdate.userErrors
      : []
    if (userErrors.length > 0 || !mutation.data?.productUpdate?.product?.id) {
      const msg = userErrors.map(e => str(e.message)).filter(Boolean).join('; ')
      results.push({ id, ok: false, error: msg || 'Shopify did not update the product.' })
      continue
    }
    results.push({ id, ok: true })
  }
  const applied = results.filter(r => r.ok).length
  res.status(200).json({
    ok: true,
    counts: { requested: results.length, applied, failed: results.length - applied },
    results,
  })
}


// --- Batch 2 image apply: staged upload -> create media -> reorder first ---
// Original media is never deleted here (founder: original stays original).
const MAX_IMAGE_ITEMS = 3
const MAX_IMAGE_B64 = 1_600_000

async function imageApplyOne(item: Record<string, unknown>): Promise<Record<string, unknown>> {
  const productId = str(item.productId)
  const filenameRaw = str(item.filename) ?? 'cleaned-product.jpg'
  const filename = filenameRaw.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 120)
  const altText = (str(item.altText) ?? '').slice(0, 255)
  const b64 = typeof item.imageBase64 === 'string' ? item.imageBase64 : ''
  if (!productId || !/^gid:\/\/shopify\/Product\/\d+$/.test(productId)) return { productId, ok: false, error: 'Invalid product id.' }
  if (!b64 || b64.length > MAX_IMAGE_B64) return { productId, ok: false, error: 'Image missing or too large.' }
  let bytes: Uint8Array
  try {
    const bin = atob(b64)
    bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  } catch { return { productId, ok: false, error: 'Invalid base64 image.' } }
  if (bytes.length < 1000) return { productId, ok: false, error: 'Image too small.' }

  const staged = await shopifyGraphql<{
    stagedUploadsCreate?: {
      stagedTargets?: { url?: unknown; resourceUrl?: unknown; parameters?: { name?: unknown; value?: unknown }[] }[]
      userErrors?: { message?: unknown }[]
    }
  }>(
    `mutation($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets { url resourceUrl parameters { name value } }
        userErrors { field message }
      }
    }`,
    { input: [{ resource: 'PRODUCT_IMAGE', filename, mimeType: 'image/jpeg', httpMethod: 'POST', fileSize: String(bytes.length) }] },
  )
  const target = staged.data?.stagedUploadsCreate?.stagedTargets?.[0]
  const uploadUrl = str(target?.url)
  const resourceUrl = str(target?.resourceUrl)
  if (!staged.ok || !uploadUrl || !resourceUrl) {
    const msg = (staged.data?.stagedUploadsCreate?.userErrors ?? []).map(e => str(e.message)).filter(Boolean).join('; ')
    return { productId, ok: false, error: msg || staged.error || 'Staged upload create failed.' }
  }
  const form = new FormData()
  for (const param of target?.parameters ?? []) {
    const n = str(param?.name); const v = typeof param?.value === 'string' ? param.value : null
    if (n && v !== null) form.append(n, v)
  }
  form.append('file', new Blob([bytes as BlobPart], { type: 'image/jpeg' }), filename)
  const upload = await fetch(uploadUrl, { method: 'POST', body: form }).catch(() => null)
  if (!upload || !(upload.status >= 200 && upload.status < 300)) {
    return { productId, ok: false, error: `Staged upload failed (${upload?.status ?? 'network'}).` }
  }

  const created = await shopifyGraphql<{
    productCreateMedia?: {
      media?: { id?: unknown; status?: unknown; alt?: unknown; image?: { url?: unknown } | null }[]
      mediaUserErrors?: { message?: unknown }[]
    }
  }>(
    `mutation($productId: ID!, $media: [CreateMediaInput!]!) {
      productCreateMedia(productId: $productId, media: $media) {
        media { id status alt ... on MediaImage { image { url } } }
        mediaUserErrors { field message }
      }
    }`,
    { productId, media: [{ originalSource: resourceUrl, mediaContentType: 'IMAGE', ...(altText ? { alt: altText } : {}) }] },
  )
  const media = created.data?.productCreateMedia?.media?.[0]
  const mediaId = str(media?.id)
  if (!created.ok || !mediaId) {
    const msg = (created.data?.productCreateMedia?.mediaUserErrors ?? []).map(e => str(e.message)).filter(Boolean).join('; ')
    return { productId, ok: false, error: msg || created.error || 'productCreateMedia failed.' }
  }

  const reorder = await shopifyGraphql<{
    productReorderMedia?: { job?: { id?: unknown } | null; mediaUserErrors?: { message?: unknown }[] }
  }>(
    `mutation($id: ID!, $moves: [MoveInput!]!) {
      productReorderMedia(id: $id, moves: $moves) {
        job { id }
        mediaUserErrors { field message }
      }
    }`,
    { id: productId, moves: [{ id: mediaId, newPosition: '0' }] },
  )
  const reorderErrors = (reorder.data?.productReorderMedia?.mediaUserErrors ?? []).map(e => str(e.message)).filter(Boolean)
  return {
    productId, ok: true, mediaId,
    status: str(media?.status), imageUrl: str(media?.image?.url),
    reordered: reorder.ok && reorderErrors.length === 0,
    ...(reorderErrors.length ? { reorderError: reorderErrors.join('; ') } : {}),
  }
}

async function imageApply(res: ApiResponse, rawItems: unknown): Promise<void> {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_IMAGE_ITEMS) {
    res.status(400).json({ ok: false, code: 'bad_request', error: `items must be 1-${MAX_IMAGE_ITEMS} cleaned images per request.` })
    return
  }
  const results: Record<string, unknown>[] = []
  for (const raw of rawItems) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    try { results.push(await imageApplyOne(item)) }
    catch { results.push({ productId: str(item.productId), ok: false, error: 'Image apply failed unexpectedly.' }) }
  }
  const applied = results.filter(r => r.ok).length
  res.status(200).json({ ok: true, counts: { requested: results.length, applied, failed: results.length - applied }, results })
}


// --- Stock set: founder-approved restock batches (write_inventory) --------
const MAX_STOCK_PRODUCTS = 60

async function stockSet(res: ApiResponse, rawIds: unknown, rawQty: unknown): Promise<void> {
  const quantity = typeof rawQty === 'number' && Number.isInteger(rawQty) && rawQty >= 0 && rawQty <= 1000 ? rawQty : null
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_STOCK_PRODUCTS || quantity === null) {
    res.status(400).json({ ok: false, code: 'bad_request', error: `productIds must be 1-${MAX_STOCK_PRODUCTS} ids and quantity an integer 0-1000.` })
    return
  }
  const loc = await shopifyGraphql<{
    locations?: { nodes?: { id?: unknown; name?: unknown; isActive?: unknown; fulfillsOnlineOrders?: unknown }[] }
  }>(`query { locations(first: 10) { nodes { id name isActive fulfillsOnlineOrders } } }`)
  if (!loc.ok) { res.status(loc.status).json({ ok: false, code: loc.code, error: loc.error }); return }
  const locs = Array.isArray(loc.data?.locations?.nodes) ? loc.data.locations.nodes : []
  const chosen = locs.find(l => l.isActive === true && l.fulfillsOnlineOrders === true)
    ?? locs.find(l => l.isActive === true) ?? locs[0]
  const locationId = str(chosen?.id)
  if (!locationId) { res.status(502).json({ ok: false, code: 'no_location', error: 'No Shopify location found.' }); return }

  const results: Record<string, unknown>[] = []
  for (const rawId of rawIds) {
    const productId = str(rawId)
    if (!productId || !/^gid:\/\/shopify\/Product\/\d+$/.test(productId)) {
      results.push({ productId, ok: false, error: 'Invalid product id.' }); continue
    }
    const prod = await shopifyGraphql<{
      product?: { title?: unknown; totalInventory?: unknown; variants?: { nodes?: {
        id?: unknown; title?: unknown; inventoryQuantity?: unknown
        inventoryItem?: { id?: unknown; tracked?: unknown } | null
      }[] } } | null
    }>(
      `query($id: ID!) { product(id: $id) { title totalInventory
        variants(first: 100) { nodes { id title inventoryQuantity inventoryItem { id tracked } } } } }`,
      { id: productId },
    )
    if (!prod.ok) { results.push({ productId, ok: false, error: prod.error ?? 'Product read failed.' }); continue }
    const title = str(prod.data?.product?.title)
    const variants = Array.isArray(prod.data?.product?.variants?.nodes) ? prod.data.product.variants.nodes : []
    const untracked = variants.filter(v => v.inventoryItem?.tracked !== true)
    const quantities = variants
      .map(v => str(v.inventoryItem?.id))
      .filter((id): id is string => Boolean(id))
      .map(inventoryItemId => ({ inventoryItemId, locationId, quantity, compareQuantity: null }))
    if (quantities.length === 0) {
      results.push({ productId, title, ok: false, error: 'No inventory items found.' }); continue
    }
    if (untracked.length > 0) {
      results.push({ productId, title, ok: false, error: `${untracked.length} variant(s) do not track inventory; enable tracking first.` }); continue
    }
    const mutation = await shopifyGraphql<{
      inventorySetQuantities?: {
        inventoryAdjustmentGroup?: { id?: unknown; changes?: { name?: unknown; delta?: unknown }[] } | null
        userErrors?: { field?: unknown; message?: unknown; code?: unknown }[]
      }
    }>(
      `mutation($input: InventorySetQuantitiesInput!) {
        inventorySetQuantities(input: $input) {
          inventoryAdjustmentGroup { id changes { name delta } }
          userErrors { field message code }
        }
      }`,
      { input: { name: 'available', reason: 'correction', referenceDocumentUri: 'https://office-ecru-ten.vercel.app/', quantities } },
    )
    const userErrors = (mutation.data?.inventorySetQuantities?.userErrors ?? [])
      .map(e => [str(e.code), str(e.message)].filter(Boolean).join(': ')).filter(Boolean)
    if (!mutation.ok || userErrors.length > 0 || !mutation.data?.inventorySetQuantities?.inventoryAdjustmentGroup?.id) {
      results.push({ productId, title, ok: false, error: userErrors.join('; ') || (mutation.gqlErrors ?? []).join('; ') || mutation.error || 'inventorySetQuantities failed.' })
      continue
    }
    results.push({
      productId, title, ok: true, variants: quantities.length, quantity,
      before: num(prod.data?.product?.totalInventory),
    })
  }
  const applied = results.filter(r => r.ok).length
  res.status(200).json({
    ok: true, location: { id: locationId, name: str(chosen?.name) }, quantity,
    counts: { requested: results.length, applied, failed: results.length - applied }, results,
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
  if (action === 'seo_fix_preview') return seoFixPreview(res)
  if (action === 'seo_fix_apply') return seoFixApply(res, parsed.body.items)
  if (action === 'image_apply') return imageApply(res, parsed.body.items)
  if (action === 'stock_set') return stockSet(res, parsed.body.productIds, parsed.body.quantity)
  res.status(400).json({ ok: false, error: "Unknown action. Use 'summary', 'seo_audit', 'seo_fix_preview', 'seo_fix_apply', 'image_apply' or 'stock_set'.", code: 'bad_request' })
}
