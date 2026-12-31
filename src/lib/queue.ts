// Sequential Shopify work queue — founder order: office does ALL remaining
// Shopify work ধারাবাহিকভাবে (one step after another, in order).
// Steps are seeded as real tasks (SEQ-1..SEQ-8) the first time the founder
// opens the office signed in; deduped by task id, never duplicated.
// Server mirror of ids/titles lives in api/_automation.ts (QUEUE_STEPS) for
// the daily cron advance — keep both in sync.

import type { Task } from '../data/mock'
import { fetchTasks, insertTask, logActivityOnce } from './supabase'

export interface QueueStep {
  id: string
  step: number
  title: string
  owner: string
  dept: string
  brief: string
  blockedOnFounder?: boolean
}

export const QUEUE_STEPS: QueueStep[] = [
  {
    id: 'SEQ-1', step: 1, owner: 'Diego Fuentes', dept: 'Marketing',
    title: 'Queue 1/8: Cat food price guide — publish-ready check',
    brief: 'Sequential queue step 1 of 8. Check the existing unpublished "Cat Food Price in Bangladesh 2026" draft: refresh prices from live Shopify data, per-kg table, FAQ, Bangla summary, internal product links. Approval gate: founder approves before publishing. Next step starts only after this is done.',
  },
  {
    id: 'SEQ-2', step: 2, owner: 'Diego Fuentes', dept: 'Marketing',
    title: 'Queue 2/8: Secondary product images (394) — clean plan + batch',
    brief: 'Sequential queue step 2 of 8 (after SEQ-1). 394 secondary gallery images were not cleaned in Batch 2. Plan replace-in-place cleaning (1600x1600 white, product pixels unchanged, originals kept), sample first. Approval gate: founder approves sample + batch before applying.',
  },
  {
    id: 'SEQ-3', step: 3, owner: 'Diego Fuentes', dept: 'Marketing',
    title: 'Queue 3/8: Manual-review images (109) — clean packshot list',
    brief: 'Sequential queue step 3 of 8 (after SEQ-2). 109 products (63 active, 46 draft) have promo/banner/lifestyle images, mostly Kaniva/Kandy/Kanimal. Produce the list with reasons and what clean packshot/photo is needed per product. Approval gate: founder decides supplier packshots vs own photos.',
  },
  {
    id: 'SEQ-4', step: 4, owner: 'Priya Nair', dept: 'Operations',
    title: 'Queue 4/8: No-image products (9) — photo list',
    brief: 'Sequential queue step 4 of 8 (after SEQ-3). 9 products have no image: Bellotta Can Mixed 400g, Bioline Pouch Mixed 60gm, Bonacibo Can Mixed 400gm, Cleo Adult Chicken 1.2kg, Keyf Treats, Lazy Lady Cat Litter Apple/Lemon/Rose, Paw Paw Can Mixed 400gm. List what photo each needs. Approval gate: founder supplies/approves photos before upload.',
  },
  {
    id: 'SEQ-5', step: 5, owner: 'Priya Nair', dept: 'Operations',
    title: 'Queue 5/8: Duplicate listing review',
    brief: 'Sequential queue step 5 of 8 (after SEQ-4). Review duplicate listings (known: SmartHeart Kitten 450g at ৳330 and ৳360, market ৳340-350) plus any other duplicates from audit. Propose keep/merge/price per duplicate. Approval gate: founder approves before any listing is removed or repriced.',
  },
  {
    id: 'SEQ-6', step: 6, owner: 'Sofia Reyes', dept: 'Marketing', blockedOnFounder: true,
    title: 'Queue 6/8: Delivery charge clarity — draft (blocked: founder charge input)',
    brief: 'Sequential queue step 6 of 8 (after SEQ-5). BLOCKED ON FOUNDER: delivery charge + timing decision needed (inside/outside Faridpur, free-delivery threshold, COD). Sofia drafts the delivery/COD clarity text for site + Facebook once founder gives charges. Approval gate: founder approves final text before publishing.',
  },
  {
    id: 'SEQ-7', step: 7, owner: 'Sofia Reyes', dept: 'Marketing',
    title: 'Queue 7/8: Facebook daily content system',
    brief: 'Sequential queue step 7 of 8 (after SEQ-6). Daily posting calendar running: doctor reel, price post, care tips, customer story, medicine, bundle, Faridpur local. Drafts first, founder approves each post before publish. Report weekly reach/orders.',
  },
  {
    id: 'SEQ-8', step: 8, owner: 'Diego Fuentes', dept: 'Marketing',
    title: 'Queue 8/8: Pet medicine price guide page',
    brief: 'Sequential queue step 8 of 8 (after SEQ-7). Draft "Pet Medicine Price in Bangladesh" guide with live prices, problem-based sections, dose guidance with doctor-advice caution (prescription medicine: use on Dr. Datta advice). Approval gate: founder approves before publishing.',
  },
]

/** Seeds SEQ-1..SEQ-8 tasks once (deduped by id). Step 1 in-progress,
 *  rest backlog. Returns how many were newly created. */
export async function seedSequentialQueueOnce(): Promise<number> {
  const existing = new Set((await fetchTasks()).map(t => t.id))
  let added = 0
  for (const s of QUEUE_STEPS) {
    if (existing.has(s.id)) continue
    const task: Task = {
      id: s.id, title: s.title, dept: s.dept, assignee: s.owner,
      status: s.step === 1 ? 'in-progress' : 'backlog',
      priority: 'high', due: 'Queue', progress: s.step === 1 ? 10 : 0,
      estimate: '—', tag: 'Sequential queue', brief: s.brief,
    }
    try { await insertTask(task); added++ } catch { /* dedupe race */ }
  }
  if (added > 0) {
    await logActivityOnce({
      actor: 'Aria Vale',
      action: 'started sequential Shopify work queue —',
      target: '8 steps in order: price guide → images → duplicates → delivery → Facebook → medicine guide',
      kind: 'task', dept: 'Executive Office', taskId: 'SEQ-1',
    }).catch(() => { /* tasks are the record */ })
  }
  return added
}
