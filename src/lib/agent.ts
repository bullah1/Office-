// Frontend client for the agent harness endpoint (/api/agent).
// The browser never sees the OpenRouter key — only the server function does.

export interface AgentRunResult {
  ok: boolean
  output?: string
  needsApproval?: boolean
  approvalReason?: string
  model?: string
  usage?: Record<string, number>
  error?: string
  code?: string
}

export interface AgentTaskInput {
  taskTitle: string
  brief: string
  employeeName: string
  role: string
  dept: string
}

export async function runAgentTask(input: AgentTaskInput): Promise<AgentRunResult> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 65_000)
  try {
    const res = await fetch('/api/agent', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const d = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (!d) return { ok: false, code: 'unavailable', error: 'The agent server function is unavailable (local preview or network error).' }
    if (res.status === 200 && d.ok === true && typeof d.output === 'string') {
      return {
        ok: true,
        output: d.output,
        needsApproval: d.needsApproval === true,
        approvalReason: typeof d.approvalReason === 'string' ? d.approvalReason : '',
        model: typeof d.model === 'string' ? d.model : undefined,
        usage: d.usage && typeof d.usage === 'object' ? (d.usage as Record<string, number>) : undefined,
      }
    }
    return {
      ok: false,
      code: typeof d.code === 'string' ? d.code : 'error',
      error: typeof d.error === 'string' ? d.error : 'The agent run failed. Please try again.',
    }
  } catch {
    return { ok: false, code: 'unavailable', error: 'The agent server function is unavailable (local preview or network error).' }
  } finally {
    window.clearTimeout(timer)
  }
}
