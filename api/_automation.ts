// ORBIT automation engine — n8n-style workflows inside the office.
// Trigger (schedule / manual / webhook) -> data source -> OpenRouter AI ->
// action (task / activity / report). Runs server-side; secrets stay in env.
//
// Persistence: when SUPABASE_SERVICE_ROLE_KEY is set, runs/tasks/activity are
// written directly (cron works with nobody signed in). Without it, the run
// result is returned to the signed-in frontend, which persists it. The
// service-role key must ONLY ever be a Vercel server env var — never VITE_,
// never in the repo or chat.

import { env, openRouterComplete, openRouterKey, openRouterModel } from './_shared.js'

export interface WorkflowDef {
  id: string
  name: string
  description: string
  trigger: 'schedule' | 'manual' | 'webhook'
  triggerLabel: string
  owner: string
  ownerId: string
  dept: string
  deptId: string
  steps: [string, string, string] // Source -> AI -> Action
  enabledByDefault: boolean
}

export const WORKFLOWS: WorkflowDef[] = [
  {
    id: 'daily-store-report',
    name: 'Daily store report',
    description: 'Every morning: Shopify summary + full product audit, AI writes the Bangla founder report.',
    trigger: 'schedule', triggerLabel: 'Daily 09:00 Dhaka',
    owner: 'Aria Vale', ownerId: 'aria', dept: 'Executive Office', deptId: 'exec',
    steps: ['Shopify store data', 'OpenRouter AI report', 'Report + activity log'],
    enabledByDefault: true,
  },
  {
    id: 'stock-watch',
    name: 'Stock watch',
    description: 'Finds active products at zero or low stock and opens a restock task before customers hit empty shelves.',
    trigger: 'schedule', triggerLabel: 'Daily 09:00 Dhaka',
    owner: 'Priya Nair', ownerId: 'priya', dept: 'Operations', deptId: 'ops',
    steps: ['Shopify inventory', 'AI priority summary', 'Restock task for Priya'],
    enabledByDefault: true,
  },
  {
    id: 'seo-watch',
    name: 'SEO watch',
    description: 'Counts missing SEO titles, meta descriptions and images; opens a fix task only when something is wrong.',
    trigger: 'schedule', triggerLabel: 'Daily 09:00 Dhaka',
    owner: 'Diego Fuentes', ownerId: 'diego', dept: 'Marketing', deptId: 'mkt',
    steps: ['Shopify SEO audit', 'AI issue summary', 'SEO task for Diego'],
    enabledByDefault: true,
  },
  {
    id: 'content-draft',
    name: 'Facebook content draft',
    description: "AI drafts tomorrow's pet-care tips post in Bangla. It lands as a task for founder approval — never auto-published.",
    trigger: 'schedule', triggerLabel: 'Daily 09:00 Dhaka',
    owner: 'Sofia Reyes', ownerId: 'sofia', dept: 'Marketing', deptId: 'mkt',
    steps: ['Store + season context', 'OpenRouter AI draft', 'Approval task for Sofia'],
    enabledByDefault: true,
  },
  {
    id: 'fb-auto-reply',
    name: 'Facebook auto-reply',
    description: 'Customer messages the Page -> AI writes a Bangla reply -> sent back automatically. Needs the Meta webhook setup (docs/FACEBOOK-AUTOMATION.md).',
    trigger: 'webhook', triggerLabel: 'On Page message',
    owner: 'Tom Becker', ownerId: 'tom', dept: 'Operations', deptId: 'ops',
    steps: ['Facebook Page inbox', 'OpenRouter AI reply', 'Reply sent to customer'],
    enabledByDefault: false,
  },
]

export const workflowById = (id: string): WorkflowDef | undefined =>
  WORKFLOWS.find(w => w.id === id)

export interface WorkflowRunResult {
  workflowId: string
  ok: boolean
  trigger: 'schedule' | 'manual' | 'webhook'
  startedAt: string
  finishedAt: string
  headline: string
  output: string
  model: string
  needsApproval: boolean
  task: { title: string; brief: string; priority: 'high' | 'medium' | 'low'; status: 'backlog' | 'review' } | null
  persisted: 'server' | 'frontend' | 'none'
  error?: string
}

// --- Shopify (light read client; write paths stay in api/shopify.ts) --------
const shopDomain = (): string =>
  env('SHOPIFY_STORE_DOMAIN').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
export const shopifyConfigured = (): boolean =>
  (env('SHOPIFY_ADMIN_TOKEN').length > 0 ||
    (env('SHOPIFY_CLIENT_ID').length > 0 && env('SHOPIFY_CLIENT_SECRET').length > 0)) &&
  /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shopDomain())

let cachedToken: { value: string; expiresAt: number } | null = null
async function shopifyToken(): Promise<string | null> {
  if (env('SHOPIFY_ADMIN_TOKEN')) return env('SHOPIFY_ADMIN_TOKEN')
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value
  try {
    const res = await fetch(`https://${shopDomain()}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: env('SHOPIFY_CLIENT_ID'),
        client_secret: env('SHOPIFY_CLIENT_SECRET'),
        grant_type: 'client_credentials',
      }),
    })
    const data = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null
    const token = typeof data?.access_token === 'string' ? data.access_token : null
    if (!res.ok || !token) return null
    const expiresIn = typeof data?.expires_in === 'number' ? data.expires_in : 3600
    cachedToken = { value: token, expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000 }
    return token
  } catch { return null }
}

async function shopifyGql<T>(query: string, variables?: Record<string, unknown>): Promise<T | null> {
  const token = await shopifyToken()
  if (!token) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  try {
    const res = await fetch(`https://${shopDomain()}/admin/api/2025-01/graphql.json`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, ...(variables ? { variables } : {}) }),
    })
    const data = (await res.json().catch(() => null)) as { data?: T } | null
    return res.ok ? (data?.data ?? null) : null
  } catch { return null } finally { clearTimeout(timer) }
}

export interface StoreSnapshot {
  shopName: string | null
  productsCount: number | null
  ordersCount: number | null
  audited: number
  counts: {
    missingSeoTitle: number; missingMeta: number; missingImage: number
    zeroStockActive: number; lowStockActive: number; withIssues: number
  }
  zeroStockTitles: string[]
  lowStockTitles: string[]
}

const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export async function fetchStoreSnapshot(): Promise<StoreSnapshot | null> {
  if (!shopifyConfigured()) return null
  const main = await shopifyGql<{
    shop?: { name?: unknown }; productsCount?: { count?: unknown }; ordersCount?: { count?: unknown }
  }>(`query { shop { name } productsCount { count } ordersCount { count } }`)
  if (!main) return null

  interface Node {
    title?: unknown; status?: unknown; totalInventory?: unknown
    seo?: { title?: unknown; description?: unknown } | null
    featuredImage?: { id?: unknown } | null
  }
  const products: Node[] = []
  let cursor: string | null = null
  let hasNext = true
  const started = Date.now()
  while (hasNext && products.length < 1000) {
    if (products.length > 0 && Date.now() - started > 40_000) break
    const page: { products?: { nodes?: Node[]; pageInfo?: { hasNextPage?: unknown; endCursor?: unknown } } } | null =
      await shopifyGql(
        `query($first: Int!, $after: String) {
          products(first: $first, after: $after, sortKey: TITLE) {
            nodes { title status totalInventory seo { title description } featuredImage { id } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        { first: Math.min(100, 1000 - products.length), after: cursor },
      )
    if (!page) break
    products.push(...(Array.isArray(page.products?.nodes) ? page.products.nodes : []))
    hasNext = page.products?.pageInfo?.hasNextPage === true
    cursor = s(page.products?.pageInfo?.endCursor)
    if (!cursor) hasNext = false
  }

  const counts = { missingSeoTitle: 0, missingMeta: 0, missingImage: 0, zeroStockActive: 0, lowStockActive: 0, withIssues: 0 }
  const zeroStockTitles: string[] = []
  const lowStockTitles: string[] = []
  for (const p of products) {
    const title = s(p.title) ?? '(untitled)'
    const inv = n(p.totalInventory)
    let issue = false
    if (!s(p.seo?.title)) { counts.missingSeoTitle++; issue = true }
    if (!s(p.seo?.description)) { counts.missingMeta++; issue = true }
    if (!p.featuredImage?.id) { counts.missingImage++; issue = true }
    if (p.status === 'ACTIVE' && inv !== null && inv <= 0) {
      counts.zeroStockActive++; issue = true
      if (zeroStockTitles.length < 25) zeroStockTitles.push(title)
    } else if (p.status === 'ACTIVE' && inv !== null && inv <= 3) {
      counts.lowStockActive++
      if (lowStockTitles.length < 25) lowStockTitles.push(`${title} (${inv})`)
    }
    if (issue) counts.withIssues++
  }
  return {
    shopName: s(main.shop?.name),
    productsCount: n(main.productsCount?.count),
    ordersCount: n(main.ordersCount?.count),
    audited: products.length,
    counts, zeroStockTitles, lowStockTitles,
  }
}

// --- Supabase server persistence (service role, server env only) ------------
const supabaseUrl = (): string => (env('SUPABASE_URL') || env('VITE_SUPABASE_URL')).replace(/\/+$/, '')
const serviceKey = (): string => env('SUPABASE_SERVICE_ROLE_KEY')
export const serverPersistConfigured = (): boolean =>
  supabaseUrl().startsWith('https://') && serviceKey().length > 20

async function sbInsert(table: string, row: Record<string, unknown>): Promise<boolean> {
  if (!serverPersistConfigured()) return false
  try {
    const res = await fetch(`${supabaseUrl()}/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`,
        'Content-Type': 'application/json', Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    })
    return res.ok
  } catch { return false }
}

const dhakaDate = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }) // YYYY-MM-DD

/** Writes run + task + activity server-side. Returns true if DB accepted. */
export async function persistRunServer(
  wf: WorkflowDef, run: WorkflowRunResult,
): Promise<boolean> {
  if (!serverPersistConfigured()) return false
  let taskId: string | null = null
  if (run.task) {
    taskId = `AUTO-${wf.id}-${dhakaDate()}`
    // Same-day re-runs conflict on the primary key and are skipped (dedupe).
    await sbInsert('tasks', {
      id: taskId, title: run.task.title, department_id: wf.deptId, assignee_id: wf.ownerId,
      status: run.task.status, priority: run.task.priority, due_label: 'Tomorrow',
      progress: run.task.status === 'review' ? 90 : 10, estimate: '—', tag: 'Automation',
      brief: run.task.brief,
    })
  }
  const runOk = await sbInsert('automation_runs', {
    workflow_id: wf.id, workflow_name: wf.name, trigger: run.trigger,
    status: run.ok ? 'succeeded' : 'failed', owner: wf.owner, headline: run.headline,
    output: run.output, model: run.model, needs_approval: run.needsApproval,
    error: run.error ?? '', started_at: run.startedAt, finished_at: run.finishedAt,
  })
  if (!runOk) {
    // automation_runs table not migrated yet — fall back to agent_runs.
    await sbInsert('agent_runs', {
      task_id: taskId, employee_id: wf.ownerId, status: run.ok ? 'succeeded' : 'failed',
      model: run.model, output: `[automation:${wf.id}] ${run.headline}\n\n${run.output}`,
      needs_approval: run.needsApproval,
      approval_reason: run.needsApproval ? 'Automation output needs founder approval.' : '',
      error: run.error ?? '', finished_at: run.finishedAt,
    })
  }
  const actOk = await sbInsert('activity_log', {
    actor: wf.owner,
    action: run.ok ? `ran automation “${wf.name}” —` : `automation “${wf.name}” failed —`,
    target: run.headline, kind: 'report', dept_name: wf.dept, task_id: taskId,
  })
  return runOk || actOk
}

// --- Workflow implementations -------------------------------------------------
const AI_SYSTEM =
  'You are an AI employee of ORBIT AI OFFICE running Pet Care Vet, a pet shop and vet clinic in Faridpur, Bangladesh (petcarevet.com.bd). ' +
  'Use ONLY the real data given. Never invent numbers, prices or products. Write in simple Bangla (Bengali script), short and clear for the founder.'

async function aiText(prompt: string, maxTokens = 700): Promise<{ text: string; model: string } | null> {
  // Free router occasionally returns empty/rate-limited; one retry.
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await openRouterComplete(
      [{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: prompt }], maxTokens)
    if (r.ok && r.reply) return { text: r.reply, model: r.model ?? openRouterModel() }
    if (r.code === 'invalid_key' || r.code === 'insufficient_credits' || r.code === 'not_configured') return null
  }
  return null
}

function baseRun(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): WorkflowRunResult {
  const now = new Date().toISOString()
  return {
    workflowId: wf.id, ok: false, trigger, startedAt: now, finishedAt: now,
    headline: '', output: '', model: openRouterModel(), needsApproval: false,
    task: null, persisted: 'none',
  }
}

async function runDailyReport(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): Promise<WorkflowRunResult> {
  const run = baseRun(wf, trigger)
  const snap = await fetchStoreSnapshot()
  if (!snap) {
    run.headline = 'Shopify data could not be read'
    run.error = 'Shopify is not configured or did not respond.'
    run.output = run.error
    return run
  }
  const c = snap.counts
  const facts =
    `Store: ${snap.shopName ?? 'Pet Care Vet'} | Products: ${snap.productsCount ?? snap.audited} | Orders total: ${snap.ordersCount ?? 'unknown'} | ` +
    `Audited: ${snap.audited} | Products with issues: ${c.withIssues} | Missing SEO title: ${c.missingSeoTitle} | Missing meta: ${c.missingMeta} | ` +
    `Missing image: ${c.missingImage} | Zero-stock active: ${c.zeroStockActive} | Low stock (<=3) active: ${c.lowStockActive}`
  const ai = await aiText(
    `Write today's short founder report in Bangla from these real store numbers. Structure: 1) আজকের অবস্থা (2 lines) 2) সমস্যা (bullets, only real problems) 3) আজকের করণীয় (max 3 actions). Numbers:\n${facts}`)
  run.ok = true
  run.headline = `${snap.productsCount ?? snap.audited} products · ${snap.ordersCount ?? '—'} orders · ${c.withIssues} with issues`
  run.output = ai?.text ?? `AI report unavailable (OpenRouter). Raw numbers:\n${facts}`
  if (ai) run.model = ai.model
  return run
}

async function runStockWatch(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): Promise<WorkflowRunResult> {
  const run = baseRun(wf, trigger)
  const snap = await fetchStoreSnapshot()
  if (!snap) {
    run.headline = 'Shopify inventory could not be read'
    run.error = 'Shopify is not configured or did not respond.'
    run.output = run.error
    return run
  }
  const { zeroStockActive: zero, lowStockActive: low } = snap.counts
  run.ok = true
  run.headline = zero + low === 0
    ? 'All active products in stock'
    : `${zero} zero-stock, ${low} low-stock active products`
  const list = [
    ...(snap.zeroStockTitles.length ? [`Zero stock:\n- ${snap.zeroStockTitles.join('\n- ')}`] : []),
    ...(snap.lowStockTitles.length ? [`Low stock (<=3):\n- ${snap.lowStockTitles.join('\n- ')}`] : []),
  ].join('\n\n')
  if (zero + low > 0) {
    const ai = await aiText(
      `In Bangla, 3-4 lines: which of these to restock first and why (common pet essentials first). List:\n${list}`, 400)
    run.output = `${list}${ai ? `\n\nAI priority:\n${ai.text}` : ''}`
    if (ai) run.model = ai.model
    run.task = {
      title: `Restock check: ${zero} zero-stock + ${low} low-stock products`,
      brief: `Automation stock-watch found these active products needing attention. Confirm real stock, then restock or set quantity with founder approval.\n\n${run.output}`,
      priority: zero > 0 ? 'high' : 'medium', status: 'backlog',
    }
  } else {
    run.output = `Checked ${snap.audited} products. No active product is at zero or low stock.`
  }
  return run
}

async function runSeoWatch(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): Promise<WorkflowRunResult> {
  const run = baseRun(wf, trigger)
  const snap = await fetchStoreSnapshot()
  if (!snap) {
    run.headline = 'Shopify SEO audit could not run'
    run.error = 'Shopify is not configured or did not respond.'
    run.output = run.error
    return run
  }
  const c = snap.counts
  const problems = c.missingSeoTitle + c.missingMeta + c.missingImage
  run.ok = true
  run.headline = problems === 0
    ? `SEO clean — ${snap.audited} products, no missing title/meta/image`
    : `Missing title ${c.missingSeoTitle}, meta ${c.missingMeta}, image ${c.missingImage}`
  run.output =
    `Audited ${snap.audited} products. Missing SEO title: ${c.missingSeoTitle}. Missing meta description: ${c.missingMeta}. ` +
    `Missing image: ${c.missingImage}. Products with any issue: ${c.withIssues}.`
  if (problems > 0) {
    run.task = {
      title: `SEO fix needed: ${problems} missing title/meta/image items`,
      brief: `Automation SEO-watch audit result:\n${run.output}\n\nPrepare a founder-approved fix batch (preview first, apply only after approval).`,
      priority: 'medium', status: 'backlog',
    }
  }
  return run
}

async function runContentDraft(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): Promise<WorkflowRunResult> {
  const run = baseRun(wf, trigger)
  const snap = await fetchStoreSnapshot()
  const context = snap
    ? `Store has ${snap.productsCount ?? snap.audited} products (cat/dog food, litter, medicine, toys).`
    : 'Pet shop + vet clinic in Faridpur.'
  const ai = await aiText(
    `Draft tomorrow's Facebook post for Pet Care Vet page. Rules: Bangla, pet-care TIPS (not sales), 5 short numbered tips on one topic ` +
    `(rotate: cat care, dog care, deworming, vaccine, litter, summer heat, kitten food), end with a question to get comments, ` +
    `sign off "— Pet Care Vet, Faridpur | Dr. Barun Kumar Datta" and phone 01334-926949, 3-4 hashtags. No invented prices. Context: ${context}`, 600)
  if (!ai) {
    run.headline = 'AI draft could not be generated'
    run.error = 'OpenRouter did not respond (free model limit?). Try Run now again later.'
    run.output = run.error
    return run
  }
  run.ok = true
  run.model = ai.model
  run.headline = "Tomorrow's Facebook tips post drafted — awaiting founder approval"
  run.output = ai.text
  run.needsApproval = true
  run.task = {
    title: 'Approve Facebook tips post draft (automation)',
    brief: `Automation drafted this post. Founder approves exact text before publishing — never auto-publish.\n\n${ai.text}`,
    priority: 'medium', status: 'review',
  }
  return run
}

function runFbStatus(wf: WorkflowDef, trigger: WorkflowRunResult['trigger']): WorkflowRunResult {
  const run = baseRun(wf, trigger)
  const connected = env('FB_PAGE_ACCESS_TOKEN').length > 0 && env('FB_VERIFY_TOKEN').length > 0
  run.ok = connected
  run.headline = connected
    ? 'Facebook auto-reply connected — webhook live'
    : 'Not connected yet — Meta webhook setup pending'
  run.output = connected
    ? 'Webhook endpoint /api/fb-webhook is configured. Page messages get an AI Bangla reply automatically.'
    : 'Endpoint /api/fb-webhook is built but FB_PAGE_ACCESS_TOKEN / FB_VERIFY_TOKEN are not set in Vercel. ' +
      'Follow docs/FACEBOOK-AUTOMATION.md: create Meta app, add Messenger product, subscribe the Page, paste the two env vars, redeploy.'
  if (!connected) run.error = 'Facebook webhook env vars missing.'
  return run
}

export async function runWorkflow(
  id: string, trigger: WorkflowRunResult['trigger'],
): Promise<WorkflowRunResult | null> {
  const wf = workflowById(id)
  if (!wf) return null
  let run: WorkflowRunResult
  try {
    switch (id) {
      case 'daily-store-report': run = await runDailyReport(wf, trigger); break
      case 'stock-watch': run = await runStockWatch(wf, trigger); break
      case 'seo-watch': run = await runSeoWatch(wf, trigger); break
      case 'content-draft': run = await runContentDraft(wf, trigger); break
      case 'fb-auto-reply': run = runFbStatus(wf, trigger); break
      default: return null
    }
  } catch {
    run = baseRun(wf, trigger)
    run.headline = 'Workflow crashed unexpectedly'
    run.error = 'Unexpected server error.'
    run.output = run.error
  }
  run.finishedAt = new Date().toISOString()
  // Cron/webhook runs must persist server-side; manual runs may also be
  // persisted by the signed-in frontend when no service key is configured.
  if (await persistRunServer(wf, run)) run.persisted = 'server'
  else run.persisted = trigger === 'manual' ? 'frontend' : 'none'
  return run
}

export function automationStatus(): Record<string, unknown> {
  return {
    openrouter: openRouterKey().length > 0,
    shopify: shopifyConfigured(),
    serverPersist: serverPersistConfigured(),
    cronSecret: env('CRON_SECRET').length > 0,
    facebookWebhook: env('FB_PAGE_ACCESS_TOKEN').length > 0 && env('FB_VERIFY_TOKEN').length > 0,
    schedule: 'Daily 03:00 UTC (09:00 Asia/Dhaka) via Vercel Cron -> /api/cron',
  }
}
