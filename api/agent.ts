// ORBIT agent harness endpoint: one AI employee works one task.
// POST { taskTitle, brief, employeeName, role, dept }
//   -> { ok, output, plan, deliverable, risks, needsApproval, approvalReason, model, usage }
// GET  -> { configured, model }
// Same security as api/chat.ts: same-origin, input caps, key server-only,
// server-chosen free model. The agent never spends money or sends anything
// externally — it produces a draft and flags when founder approval is needed.

import {
  cleanString, isCrossSite, openRouterComplete, openRouterKey, openRouterModel,
  parseBody, type ApiRequest, type ApiResponse,
} from './_shared.js'

export const config = { maxDuration: 60 }

interface AgentOutput {
  plan: string[]
  deliverable: string
  risks: string[]
  needsApproval: boolean
  approvalReason: string
}

function parseAgentJson(text: string): AgentOutput | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const d = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8) : []
    if (typeof d.deliverable !== 'string' || d.deliverable.trim().length === 0) return null
    return {
      plan: strArr(d.plan),
      deliverable: d.deliverable.trim(),
      risks: strArr(d.risks),
      needsApproval: d.needs_approval === true,
      approvalReason: typeof d.approval_reason === 'string' ? d.approval_reason.trim() : '',
    }
  } catch {
    return null
  }
}

function formatOutput(o: AgentOutput): string {
  const parts: string[] = []
  if (o.plan.length) parts.push('Plan:\n' + o.plan.map((p, i) => `${i + 1}. ${p}`).join('\n'))
  parts.push('Deliverable:\n' + o.deliverable)
  if (o.risks.length) parts.push('Risks / unknowns:\n' + o.risks.map(r => `- ${r}`).join('\n'))
  if (o.needsApproval) parts.push('Founder approval needed: ' + (o.approvalReason || 'Flagged by the agent.'))
  return parts.join('\n\n')
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ ok: false, error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }
  if (req.method === 'GET') {
    res.status(200).json({ configured: openRouterKey().length > 0, model: openRouterModel(), provider: 'openrouter' })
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
  const taskTitle = cleanString(parsed.body.taskTitle, 300)
  const brief = cleanString(parsed.body.brief, 4000) ?? ''
  const employeeName = cleanString(parsed.body.employeeName, 80)
  const role = cleanString(parsed.body.role, 120) ?? 'AI Employee'
  const dept = cleanString(parsed.body.dept, 80) ?? 'Executive Office'
  if (!taskTitle || !employeeName) {
    res.status(400).json({ ok: false, error: 'taskTitle and employeeName are required.', code: 'bad_request' })
    return
  }

  const system = [
    `You are ${employeeName}, ${role} in the ${dept} department of ORBIT AI OFFICE, an AI-run company managed by a human founder.`,
    'Work the assigned task now and produce a concrete first deliverable draft — not a promise to do it later.',
    'You cannot spend money, send messages externally, publish, or make legal/financial commitments.',
    'If completing or using this work would involve spending, external sending/publishing, or legal/financial risk, set needs_approval=true and explain briefly.',
    'Never invent data, metrics, sources or results you do not have; list unknowns under risks instead.',
    'Reply with ONLY a JSON object, no markdown fences, in exactly this shape:',
    '{"plan":["step", "..."],"deliverable":"the draft output","risks":["..."],"needs_approval":false,"approval_reason":""}',
  ].join('\n')
  const user = `Task: ${taskTitle}\n\nBrief: ${brief || 'No brief provided — use your best professional judgement and note assumptions under risks.'}`

  const result = await openRouterComplete(
    [{ role: 'system', content: system }, { role: 'user', content: user }],
    1400,
  )
  if (!result.ok || !result.reply) {
    res.status(result.status).json({ ok: false, error: result.error, code: result.code })
    return
  }
  const structured = parseAgentJson(result.reply)
  const output: AgentOutput = structured ?? {
    plan: [],
    deliverable: result.reply,
    risks: ['Model did not return structured output; treat this as an unreviewed draft.'],
    needsApproval: true,
    approvalReason: 'Unstructured agent output needs founder review before use.',
  }
  res.status(200).json({
    ok: true,
    output: formatOutput(output),
    plan: output.plan,
    deliverable: output.deliverable,
    risks: output.risks,
    needsApproval: output.needsApproval,
    approvalReason: output.approvalReason,
    model: result.model,
    ...(result.usage ? { usage: result.usage } : {}),
  })
}
