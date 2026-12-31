// Automation endpoint (manual trigger + status).
// GET  -> { workflows, status }         (no secrets returned)
// POST { action: 'run', workflowId }    -> { ok, run }
// Same-origin only. Scheduled runs go through /api/cron instead.

import { isCrossSite, parseBody, type ApiRequest, type ApiResponse } from './_shared.js'
import { WORKFLOWS, automationStatus, runWorkflow, workflowById } from './_automation.js'

export const config = { maxDuration: 60 }

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ ok: false, error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }
  if (req.method === 'GET') {
    res.status(200).json({ ok: true, workflows: WORKFLOWS, status: automationStatus() })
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
  const { action, workflowId } = parsed.body
  if (action !== 'run' || typeof workflowId !== 'string' || !workflowById(workflowId)) {
    res.status(400).json({ ok: false, error: "Use { action: 'run', workflowId } with a known workflow id.", code: 'bad_request' })
    return
  }
  const run = await runWorkflow(workflowId, 'manual')
  res.status(200).json({ ok: run?.ok ?? false, run })
}
