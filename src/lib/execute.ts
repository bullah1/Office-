// Office self-execution client (/api/execute).
// run_task: employee does the work with live Shopify data + AI.
// publish_fb: founder-approved output goes to the Pet Care Vet Page.

export interface ExecuteResult {
  ok: boolean
  output?: string
  model?: string
  usage?: Record<string, number>
  postId?: string
  link?: string
  error?: string
  code?: string
}

async function call(body: Record<string, unknown>, timeoutMs: number): Promise<ExecuteResult> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch('/api/execute', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const d = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (!d) return { ok: false, code: 'unavailable', error: 'Office execution server is unavailable. Try again.' }
    if (d.ok === true) {
      return {
        ok: true,
        output: typeof d.output === 'string' ? d.output : undefined,
        model: typeof d.model === 'string' ? d.model : undefined,
        usage: d.usage && typeof d.usage === 'object' ? (d.usage as Record<string, number>) : undefined,
        postId: typeof d.postId === 'string' ? d.postId : undefined,
        link: typeof d.link === 'string' ? d.link : undefined,
      }
    }
    return {
      ok: false,
      code: typeof d.code === 'string' ? d.code : 'error',
      error: typeof d.error === 'string' ? d.error : 'Execution failed. Please try again.',
    }
  } catch {
    return { ok: false, code: 'unavailable', error: 'Office execution server is unavailable. Try again.' }
  } finally {
    window.clearTimeout(timer)
  }
}

export const executeTask = (title: string, brief: string, assignee: string): Promise<ExecuteResult> =>
  call({ action: 'run_task', title, brief, assignee }, 120_000)

export const publishToFacebook = (message: string): Promise<ExecuteResult> =>
  call({ action: 'publish_fb', message }, 60_000)

/** Heuristic: output that reads like a ready Facebook post. */
export function looksLikePost(taskTitle: string, output: string): boolean {
  const t = taskTitle.toLowerCase()
  if (/post|facebook|content|tips|কনটেন্ট|পোস্ট/.test(t)) return true
  return /#\w+/.test(output) && output.length < 3000
}
