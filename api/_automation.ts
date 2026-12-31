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

async function shopifyGql<T>(query: string, variables?: Record<string, unknown>, timeoutMs = 25_000): Promise<T | null> {
  const token = await shopifyToken()
  if (!token) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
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


async function sbGet<T>(path: string): Promise<T | null> {
  if (!serverPersistConfigured()) return null
  try {
    const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
      headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}` },
    })
    return res.ok ? ((await res.json().catch(() => null)) as T | null) : null
  } catch { return null }
}
async function sbPatch(path: string, row: Record<string, unknown>): Promise<boolean> {
  if (!serverPersistConfigured()) return false
  try {
    const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
      method: 'PATCH',
      headers: {
        apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`,
        'Content-Type': 'application/json', Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    })
    return res.ok
  } catch { return false }
}

// --- Sequential Shopify work queue (mirror of src/lib/queue.ts) -------------
export const QUEUE_STEPS = [
  { id: 'SEQ-1', step: 1, owner: 'Diego Fuentes', dept: 'Marketing', title: 'Cat food price guide — publish-ready check' },
  { id: 'SEQ-2', step: 2, owner: 'Diego Fuentes', dept: 'Marketing', title: 'Secondary product images (394) — clean plan + batch' },
  { id: 'SEQ-3', step: 3, owner: 'Diego Fuentes', dept: 'Marketing', title: 'Manual-review images (109) — clean packshot list' },
  { id: 'SEQ-4', step: 4, owner: 'Priya Nair', dept: 'Operations', title: 'No-image products (9) — photo list' },
  { id: 'SEQ-5', step: 5, owner: 'Priya Nair', dept: 'Operations', title: 'Duplicate listing review' },
  { id: 'SEQ-6', step: 6, owner: 'Sofia Reyes', dept: 'Marketing', title: 'Delivery charge clarity — draft (blocked: founder charge input)' },
  { id: 'SEQ-7', step: 7, owner: 'Sofia Reyes', dept: 'Marketing', title: 'Facebook daily content system' },
  { id: 'SEQ-8', step: 8, owner: 'Diego Fuentes', dept: 'Marketing', title: 'Pet medicine price guide page' },
] as const

export interface QueueState {
  seeded: boolean; done: number; total: number
  current: { id: string; step: number; title: string; owner: string; status: string } | null
  next: { id: string; step: number; title: string; owner: string } | null
  advanced: boolean
}

export async function queueState(): Promise<QueueState> {
  const rows = await sbGet<{ id: string; status: string }[]>(
    'tasks?select=id,status&id=like.SEQ-*&order=id.asc')
  const byId = new Map((rows ?? []).map(r => [r.id, r.status]))
  const done = QUEUE_STEPS.filter(q => byId.get(q.id) === 'done').length
  const cur = QUEUE_STEPS.find(q => byId.get(q.id) !== 'done')
  const nxt = cur ? QUEUE_STEPS.find(q => q.step > cur.step && byId.get(q.id) !== 'done') : undefined
  return {
    seeded: byId.size > 0, done, total: QUEUE_STEPS.length,
    current: cur ? { ...cur, status: byId.get(cur.id) ?? 'backlog' } : null,
    next: nxt ? { id: nxt.id, step: nxt.step, title: nxt.title, owner: nxt.owner } : null,
    advanced: false,
  }
}

/** Daily advance: if the current step sits in backlog (previous done),
 *  move it to in-progress and log activity. Never skips order. */
export async function advanceSequentialQueue(): Promise<QueueState> {
  const state = await queueState()
  if (!state.seeded || !state.current || state.current.status !== 'backlog') return state
  const ok = await sbPatch(`tasks?id=eq.${encodeURIComponent(state.current.id)}`,
    { status: 'in-progress', progress: 10 })
  if (ok) {
    state.advanced = true
    state.current.status = 'in-progress'
    await sbInsert('activity_log', {
      actor: state.current.owner,
      action: `started sequential queue step ${state.current.step}/${state.total} —`,
      target: state.current.title, kind: 'task',
      dept_name: QUEUE_STEPS[state.current.step - 1].dept, task_id: state.current.id,
    })
  }
  return state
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
  const q = await queueState().catch(() => null)
  const queueLine = q?.seeded
    ? `\nSequential queue: ${q.done}/${q.total} done${q.current ? `, current step ${q.current.step} (${q.current.title}, ${q.current.owner}, ${q.current.status})` : ', all done'}${q.next ? `, next step ${q.next.step}` : ''}`
    : ''
  const ai = await aiText(
    `Write today's short founder report in Bangla from these real store numbers. Structure: 1) আজকের অবস্থা (2 lines) 2) সমস্যা (bullets, only real problems) 3) আজকের করণীয় (max 3 actions). Numbers:\n${facts}${queueLine}`)
  run.ok = true
  run.headline = `${snap.productsCount ?? snap.audited} products · ${snap.ordersCount ?? '—'} orders · ${c.withIssues} with issues`
  run.output = (ai?.text ?? `AI report unavailable (OpenRouter). Raw numbers:\n${facts}`) + queueLine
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

// --- Facebook auto-reply: data-grounded (Shopify -> AI -> reply) -----------
// Founder test found replies had no store data. Now every customer message
// is matched against live Shopify products first; the AI may only quote the
// real price/stock/link injected here, and a deterministic template with the
// same real data is the fallback if Shopify or the AI fails.
export interface MatchedProduct {
  title: string
  price: number | null
  inventory: number | null
  status: string
  url: string
}

const SYNONYMS: [RegExp, string[]][] = [
  [/বিড়াল|biral|cat/i, ['cat']],
  [/কুকুর|kukur|dog/i, ['dog']],
  [/খাবার|khabar|food/i, ['food']],
  [/কৃমি|krimi|deworm/i, ['kiwof', 'deworm']],
  [/লিটার|litter/i, ['litter']],
  [/শ্যাম্পু|shampoo/i, ['shampoo']],
  [/ভ্যাকসিন|vaccine/i, ['vaccine']],
  [/ওষুধ|medicine|osudh/i, ['medicine']],
  [/খেলনা|toy/i, ['toy']],
  [/কলার|collar/i, ['collar']],
  [/বালি|বালু/i, ['litter']],
  [/দুধ|milk/i, ['milk']],
  [/ট্রিট|treat/i, ['treat']],
  [/ক্যারিয়ার|carrier|ব্যাগ/i, ['carrier']],
  [/পাখি|bird/i, ['bird']],
  [/মাছ|fish/i, ['fish']],
  [/খরগোশ|rabbit/i, ['rabbit']],
  [/পারফিউম|perfume/i, ['perfume']],
  [/ক্যাটনিপ|catnip/i, ['catnip']],
  [/বাটি|bowl/i, ['bowl']],
]

const STOPWORDS = new Set([
  'the', 'and', 'for', 'price', 'dam', 'koto', 'ache', 'ase', 'chai', 'lagbe',
  'kinbo', 'order', 'delivery', 'charge', 'free', 'please', 'plz', 'vai',
  'bhai', 'apu', 'amar', 'apnar', 'eta', 'aita', 'ki', 'na', 'hobe', 'pabo',
  'দাম', 'কত', 'আছে', 'চাই', 'লাগবে', 'কিনবো', 'অর্ডার', 'ডেলিভারি',
  'আমার', 'আপনার', 'এটা', 'কি', 'না', 'হবে', 'পাবো', 'জন্য', 'করে',
  'দিন', 'দেন', 'বলুন', 'জানান', 'ভাই', 'আপু', 'একটা', 'কোন', 'সব',
])

export function extractKeywords(text: string): string[] {
  const out: string[] = []
  const push = (k: string) => { if (k && !out.includes(k)) out.push(k) }
  for (const [re, words] of SYNONYMS) if (re.test(text)) words.forEach(push)
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length >= 3 && !STOPWORDS.has(raw) && !/^\d+$/.test(raw)) push(raw)
    else if (/^\d+(g|gm|kg|ml|l)$/.test(raw)) push(raw)
  }
  return out.slice(0, 6)
}

const escSearch = (k: string): string => k.replace(/["\\]/g, '')

export async function searchProductsForMessage(text: string): Promise<MatchedProduct[]> {
  if (!shopifyConfigured()) return []
  const keywords = extractKeywords(text)
  if (keywords.length === 0) return []
  interface Node {
    title?: unknown; handle?: unknown; status?: unknown; totalInventory?: unknown
    priceRangeV2?: { minVariantPrice?: { amount?: unknown } | null } | null
  }
  const runSearch = async (joiner: 'AND' | 'OR'): Promise<Node[]> => {
    const query = `status:active AND (${keywords.map(k => `title:*${escSearch(k)}*`).join(` ${joiner} `)})`
    const data = await shopifyGql<{ products?: { nodes?: Node[] } }>(
      `query($q: String!) {
        products(first: 20, query: $q) {
          nodes { title handle status totalInventory
            priceRangeV2 { minVariantPrice { amount } } }
        }
      }`,
      { q: query },
      8_000,
    )
    return Array.isArray(data?.products?.nodes) ? data.products.nodes : []
  }
  // AND first so a specific brand ("Kiwof for cats") beats generic matches;
  // OR fallback for broad asks ("cat food") with no exact combination.
  let nodes = keywords.length > 1 ? await runSearch('AND') : []
  if (nodes.length === 0) nodes = await runSearch('OR')
  const scored = nodes
    .map(p => {
      const title = s(p.title) ?? ''
      const lower = title.toLowerCase()
      const score = keywords.reduce((acc, k) => acc + (lower.includes(k) ? 1 : 0), 0)
      const rawPrice = p.priceRangeV2?.minVariantPrice?.amount
      const price = typeof rawPrice === 'string' ? Number(rawPrice) : NaN
      return {
        score,
        product: {
          title,
          price: Number.isFinite(price) && price > 0 ? price : null,
          inventory: n(p.totalInventory),
          status: s(p.status) ?? 'ACTIVE',
          url: `https://petcarevet.com.bd/products/${s(p.handle) ?? ''}`,
        } as MatchedProduct,
      }
    })
    .filter(x => x.score > 0 && x.product.title)
    .sort((a, b) => b.score - a.score)
  const seen = new Set<string>()
  const out: MatchedProduct[] = []
  for (const { product } of scored) {
    if (seen.has(product.url)) continue
    seen.add(product.url)
    out.push(product)
    if (out.length >= 5) break
  }
  return out
}

export type FbIntent = 'price' | 'delivery' | 'order' | 'chamber' | 'medical' | 'general'

export function detectIntent(text: string): FbIntent {
  const t = text.toLowerCase()
  if (/অসুস্থ|বমি|পাতলা|জ্বর|খাচ্ছে না|খায় না|sick|vomit|fever|diarrhea|চিকিৎসা|treatment/.test(t)) return 'medical'
  if (/চেম্বার|ডাক্তার|doctor|chamber|কোথায়|address|ঠিকানা|খোলা|সময়/.test(t)) return 'chamber'
  if (/delivery|ডেলিভারি|charge|চার্জ|কুরিয়ার|courier|পাঠাবেন|home delivery/.test(t)) return 'delivery'
  if (/order|অর্ডার|কিনবো|kinbo|নিতে চাই|nite chai|confirm/.test(t)) return 'order'
  if (/price|দাম|dam|koto|কত/.test(t)) return 'price'
  return 'general'
}

const productLine = (p: MatchedProduct): string => {
  const price = p.price !== null ? `৳${Number.isInteger(p.price) ? p.price : p.price.toFixed(2)}` : 'দাম জানতে call করুন'
  const stock = p.inventory === null ? '' : p.inventory > 0 ? ' (stock আছে)' : ' (এখন stock শেষ)'
  return `• ${p.title} — ${price}${stock}\n${p.url}`
}

function templateReply(intent: FbIntent, products: MatchedProduct[]): string {
  const list = products.slice(0, 3).map(productLine).join('\n')
  switch (intent) {
    case 'medical':
      return 'আসসালামু আলাইকুম। পোষা প্রাণী অসুস্থ হলে নিজে ওষুধ না দিয়ে Dr. Barun Kumar Datta-র পরামর্শ নিন। Chamber: Shop No 24, 1st Floor, Hafez Building, Mujib Sharak, Niltuli, Faridpur। Call: 01334926949'
    case 'chamber':
      return 'আসসালামু আলাইকুম। Pet Care Vet chamber: Shop No 24, 1st Floor, Hafez Building, Mujib Sharak, Niltuli, Faridpur। Doctor: Dr. Barun Kumar Datta। Call/WhatsApp: 01334926949'
    case 'delivery':
      return `আসসালামু আলাইকুম। সারাদেশে Cash on Delivery-তে পাঠানো হয়। Delivery charge আপনার এলাকা অনুযায়ী — আপনার জেলা/এলাকার নামটা জানালে charge confirm করে দিচ্ছি।${list ? `\n${list}` : ''}\nCall: 01334926949`
    case 'order':
      return `আসসালামু আলাইকুম। Order confirm করতে আপনার নাম, mobile number আর পুরো ঠিকানা পাঠান, Cash on Delivery-তে পৌঁছে যাবে।${list ? `\n${list}` : ''}`
    default:
      return list
        ? `আসসালামু আলাইকুম, Pet Care Vet থেকে বলছি। আপনার জন্য:\n${list}\nCash on Delivery সারাদেশে। Order করতে নাম, mobile আর ঠিকানা পাঠান। Call: 01334926949`
        : 'আসসালামু আলাইকুম, Pet Care Vet থেকে বলছি। Product-টা check করে জানাচ্ছি — product-এর নাম বা ছবি পাঠালে দাম আর stock confirm করে দেবো। Call: 01334926949'
  }
}

export interface FbReplyResult {
  reply: string
  intent: FbIntent
  products: MatchedProduct[]
  source: 'ai+shopify' | 'template+shopify' | 'template'
  model?: string
}

export async function buildFbReply(text: string): Promise<FbReplyResult> {
  const intent = detectIntent(text)
  const products = intent === 'medical' || intent === 'chamber'
    ? []
    : await searchProductsForMessage(text).catch(() => [] as MatchedProduct[])
  const fallback = templateReply(intent, products)
  const dataBlock = products.length
    ? products.map(productLine).join('\n')
    : '(no matching product found in store)'
  const ai = await openRouterComplete(
    [
      {
        role: 'system',
        content:
          'You reply to Facebook Page messages for Pet Care Vet, pet shop + vet clinic in Faridpur ' +
          '(Shop No 24, 1st Floor, Hafez Building, Mujib Sharak, Niltuli, Faridpur; Dr. Barun Kumar Datta; ' +
          'phone/WhatsApp 01334926949; petcarevet.com.bd; cash on delivery nationwide). ' +
          'Reply in Bangla (Bengali script), short, warm, max 6 lines. ' +
          'Use ONLY the real store products/prices/stock/links given below — never invent price, stock or delivery charge. ' +
          'If products are given, name the best match with its exact price and link. ' +
          'If none match, say check kore janacchi and ask for product name/photo. ' +
          'Delivery charge is unknown: ask their area/district, never quote a charge. ' +
          'For order intent ask name, mobile, full address. NEVER diagnose/prescribe: refer to Dr. Datta, call 01334926949.',
      },
      { role: 'user', content: `Customer message: ${text.slice(0, 1000)}\nIntent: ${intent}\nReal store products:\n${dataBlock}` },
    ],
    350,
    12_000,
  ).catch(() => null)
  if (ai?.ok && ai.reply) {
    return { reply: ai.reply.slice(0, 1900), intent, products, source: 'ai+shopify', model: ai.model }
  }
  return { reply: fallback, intent, products, source: products.length ? 'template+shopify' : 'template' }
}

/** Office activity entry for an auto-reply (best effort, server persist). */
export async function logFbReplyActivity(result: FbReplyResult, sent: boolean): Promise<void> {
  await sbInsert('activity_log', {
    actor: 'Tom Becker',
    action: sent ? 'auto-replied on Facebook —' : 'Facebook auto-reply failed to send —',
    target: `${result.intent} · ${result.products.length} product(s) matched · ${result.source}`,
    kind: 'message', dept_name: 'Operations', task_id: null,
  }).catch(() => false)
}
