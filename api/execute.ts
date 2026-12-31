// Office self-execution endpoint — the office does the work itself.
// GET  -> { configured: { openrouter, shopify, facebook } }
// POST { action:'run_task', title, brief, assignee }
//      -> Shopify live snapshot + OpenRouter AI -> concrete Bangla work output
// POST { action:'publish_fb', message }
//      -> posts to Pet Care Vet Page via Graph API (founder-approved in UI)
// Same-origin only. Secrets stay in server env, never returned.

import { cleanString, env, isCrossSite, openRouterComplete, openRouterKey, openRouterModel, parseBody, type ApiRequest, type ApiResponse } from './_shared.js'
import { fetchStoreSnapshot, shopifyConfigured } from './_automation.js'

export const config = { maxDuration: 60 }

const FB_PAGE_ID = '1151269734743501'

async function runTask(title: string, brief: string, assignee: string) {
  const snap = await fetchStoreSnapshot().catch(() => null)
  const storeFacts = snap
    ? `Live Shopify data (Pet Care Vet, petcarevet.com.bd): ${snap.productsCount ?? '?'} products, ${snap.ordersCount ?? '?'} orders, audited ${snap.audited}. Missing SEO title ${snap.counts.missingSeoTitle}, missing meta ${snap.counts.missingMeta}, missing image ${snap.counts.missingImage}, zero-stock active ${snap.counts.zeroStockActive}, low-stock active ${snap.counts.lowStockActive}, products with issues ${snap.counts.withIssues}. Zero-stock: ${snap.zeroStockTitles.slice(0, 10).join(', ') || 'none'}.`
    : 'Live Shopify data unavailable right now — do not invent store numbers.'
  const system = [
    `You are ${assignee}, an AI employee at ORBIT AI OFFICE working for Pet Care Vet (Faridpur pet shop + vet clinic, Dr. Barun Kumar Datta, phone 01334-926949, petcarevet.com.bd, cash on delivery nationwide).`,
    'Do the actual work now — deliver the finished output, not a plan to do it later.',
    'If the task is a Facebook post, output ONLY the ready-to-publish Bangla post text (with emojis and hashtags), nothing before or after it.',
    'If the task is analysis/report/plan, output it in Bangla, concrete and specific, using only the real store data given. Never invent prices, stock, sales or delivery charges.',
    'Medical content: no diagnosis, advise seeing the doctor for treatment.',
  ].join(' ')
  const user = `Task: ${title}\nBrief: ${brief}\n\n${storeFacts}`
  let ai = await openRouterComplete(
    [{ role: 'system', content: system }, { role: 'user', content: user }], 1200, 45_000)
  for (let attempt = 0; attempt < 2 && (!ai.ok || !ai.reply?.trim()); attempt++) {
    ai = await openRouterComplete(
      [{ role: 'system', content: system }, { role: 'user', content: user }], 1200, 45_000)
  }
  if (!ai.ok || !ai.reply?.trim()) {
    return { ok: false as const, error: ai.error || 'AI model returned no output. Try again in a moment.', code: ai.code || 'ai_failed' }
  }
  return {
    ok: true as const,
    output: ai.reply.trim(),
    model: ai.model || openRouterModel(),
    usage: ai.usage,
    store: snap ? { products: snap.productsCount, orders: snap.ordersCount, audited: snap.audited, counts: snap.counts } : null,
  }
}

async function publishFb(message: string) {
  const token = env('FB_PAGE_ACCESS_TOKEN')
  if (!token) return { ok: false as const, error: 'FB_PAGE_ACCESS_TOKEN is not set in Vercel env.', code: 'not_configured' }
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${FB_PAGE_ID}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, access_token: token }),
    })
    const data = (await res.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null
    if (!res.ok || !data?.id) {
      return { ok: false as const, error: data?.error?.message || `Facebook Graph API error (HTTP ${res.status}).`, code: 'fb_error' }
    }
    return { ok: true as const, postId: data.id, link: `https://facebook.com/${data.id}` }
  } catch {
    return { ok: false as const, error: 'Could not reach Facebook Graph API.', code: 'fb_unreachable' }
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ ok: false, error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      configured: {
        openrouter: openRouterKey().length > 0,
        shopify: shopifyConfigured(),
        facebook: env('FB_PAGE_ACCESS_TOKEN').length > 0,
      },
      model: openRouterModel(),
    })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.', code: 'method_not_allowed' })
    return
  }
  const parsed = parseBody(req)
  if ('error' in parsed) {
    res.status(400).json({ ok: false, error: parsed.error, code: 'bad_request' })
    return
  }
  const { action } = parsed.body
  if (action === 'run_task') {
    const title = cleanString(parsed.body.title, 300)
    const brief = cleanString(parsed.body.brief, 4000) ?? title
    const assignee = cleanString(parsed.body.assignee, 80) ?? 'AI Employee'
    if (!title || !brief) {
      res.status(400).json({ ok: false, error: "Use { action:'run_task', title, brief, assignee }.", code: 'bad_request' })
      return
    }
    const result = await runTask(title, brief, assignee)
    res.status(result.ok ? 200 : 502).json(result)
    return
  }
  if (action === 'publish_fb') {
    const message = cleanString(parsed.body.message, 8000)
    if (!message) {
      res.status(400).json({ ok: false, error: "Use { action:'publish_fb', message }.", code: 'bad_request' })
      return
    }
    const result = await publishFb(message)
    res.status(result.ok ? 200 : 502).json(result)
    return
  }
  res.status(400).json({ ok: false, error: "Unknown action. Use 'run_task' or 'publish_fb'.", code: 'bad_request' })
}
