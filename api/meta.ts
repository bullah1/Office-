// Meta Ads read-only insights endpoint.
// GET  -> { configured }  (booleans only; token/account id never returned)
// POST { range: 'today'|'yesterday'|'last_7d'|'last_30d' }
//      -> { ok, range, insights: { spend, impressions, clicks, ctr, cpc, currency } }
//
// Security: same-origin only; META_ACCESS_TOKEN and META_AD_ACCOUNT_ID live
// ONLY in the server environment, added by the founder in Vercel. This
// endpoint is read-only (ads_read): it cannot create, edit or spend on ads.
// Any future write action must sit behind explicit founder approval.

import { env, isCrossSite, parseBody, type ApiRequest, type ApiResponse } from './_shared.js'

export const config = { maxDuration: 30 }

const RANGES = ['today', 'yesterday', 'last_7d', 'last_30d'] as const
type Range = (typeof RANGES)[number]

const token = (): string => env('META_ACCESS_TOKEN')
const accountId = (): string => env('META_AD_ACCOUNT_ID').replace(/^act_/, '')
const configured = (): boolean => token().length > 0 && /^\d+$/.test(accountId())

const numOrNull = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ ok: false, error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }
  if (req.method === 'GET') {
    res.status(200).json({ configured: configured(), provider: 'meta_ads', access: 'read-only' })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.', code: 'method_not_allowed' })
    return
  }
  if (!configured()) {
    res.status(503).json({
      ok: false, code: 'not_configured',
      error: 'Meta Ads is not connected yet. Link the Facebook account in Meta Business, then add META_ACCESS_TOKEN and META_AD_ACCOUNT_ID to the Vercel server environment and redeploy.',
    })
    return
  }
  const parsed = parseBody(req)
  if ('error' in parsed) {
    res.status(400).json({ ok: false, error: parsed.error, code: 'bad_request' })
    return
  }
  const range: Range = RANGES.includes(parsed.body.range as Range) ? (parsed.body.range as Range) : 'last_7d'

  const url = new URL(`https://graph.facebook.com/v21.0/act_${accountId()}/insights`)
  url.searchParams.set('fields', 'spend,impressions,clicks,ctr,cpc,account_currency')
  url.searchParams.set('date_preset', range)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token()}` },
    })
    const data = (await upstream.json().catch(() => null)) as {
      data?: Record<string, unknown>[]
      error?: { message?: unknown; code?: unknown }
    } | null
    if (!upstream.ok) {
      const code = typeof data?.error?.code === 'number' ? data.error.code : 0
      res.status(code === 190 || code === 102 ? 401 : 502).json({
        ok: false,
        code: code === 190 || code === 102 ? 'invalid_token' : 'upstream_error',
        error: code === 190 || code === 102
          ? 'Meta rejected the access token (expired or revoked). Generate a new system-user token and update META_ACCESS_TOKEN in Vercel.'
          : 'Meta Graph API returned an error. Check the ad account id and token permissions (ads_read).',
      })
      return
    }
    const row = data?.data?.[0] ?? {}
    res.status(200).json({
      ok: true,
      range,
      insights: {
        spend: numOrNull(row.spend),
        impressions: numOrNull(row.impressions),
        clicks: numOrNull(row.clicks),
        ctr: numOrNull(row.ctr),
        cpc: numOrNull(row.cpc),
        currency: typeof row.account_currency === 'string' ? row.account_currency : null,
      },
    })
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    res.status(aborted ? 504 : 502).json({
      ok: false, code: aborted ? 'timeout' : 'network_error',
      error: aborted ? 'Meta Graph API took too long. Please try again.' : 'Could not reach Meta Graph API.',
    })
  } finally {
    clearTimeout(timer)
  }
}
