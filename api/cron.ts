// Scheduled automation — Vercel Cron hits this daily at 03:00 UTC
// (09:00 Asia/Dhaka), see vercel.json. Runs every schedule-trigger workflow:
// daily report, stock watch, SEO watch, content draft.
//
// Auth: Vercel sends `Authorization: Bearer <CRON_SECRET>` when the
// CRON_SECRET env var is set. Without CRON_SECRET this endpoint refuses to
// run (503) rather than being publicly triggerable. Founder sets CRON_SECRET
// (any long random string) in Vercel env himself, then redeploys.
//
// Persistence: with SUPABASE_SERVICE_ROLE_KEY set, results land in the
// database with nobody signed in. Without it, runs still execute and the
// response logs them, but nothing is saved — set the key for real autonomy.

import { env, type ApiRequest, type ApiResponse } from './_shared.js'
import { WORKFLOWS, advanceSequentialQueue, automationStatus, runWorkflow } from './_automation.js'

export const config = { maxDuration: 60 }

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  const secret = env('CRON_SECRET')
  if (!secret) {
    res.status(503).json({
      ok: false, code: 'not_configured',
      error: 'CRON_SECRET is not set in Vercel env. Add it (any long random string) and redeploy to enable scheduled automation.',
    })
    return
  }
  const auth = req.headers.authorization ?? req.headers.Authorization
  if (auth !== `Bearer ${secret}`) {
    res.status(401).json({ ok: false, code: 'unauthorized', error: 'Invalid cron secret.' })
    return
  }
  const scheduled = WORKFLOWS.filter(w => w.trigger === 'schedule')
  const runs = []
  for (const wf of scheduled) {
    // Sequential: free AI models rate-limit parallel calls.
    runs.push(await runWorkflow(wf.id, 'schedule'))
  }
  const queue = await advanceSequentialQueue().catch(() => null)
  res.status(200).json({
    ok: runs.every(r => r?.ok),
    ranAt: new Date().toISOString(),
    status: automationStatus(),
    queue,
    runs: runs.map(r => r && {
      workflowId: r.workflowId, ok: r.ok, headline: r.headline, persisted: r.persisted,
    }),
  })
}
