// Frontend client for the automation engine (/api/automation).
// The server runs the workflow (source -> OpenRouter AI -> action); when it
// cannot persist server-side, this client returns the result so the signed-in
// frontend can save run + task + activity to Supabase.

export interface WorkflowDef {
  id: string
  name: string
  description: string
  trigger: 'schedule' | 'manual' | 'webhook'
  triggerLabel: string
  owner: string
  dept: string
  steps: [string, string, string]
  enabledByDefault: boolean
}

export interface AutomationStatus {
  openrouter: boolean
  shopify: boolean
  serverPersist: boolean
  cronSecret: boolean
  facebookWebhook: boolean
  schedule: string
}

export interface WorkflowRun {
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

export async function fetchAutomation(): Promise<{ workflows: WorkflowDef[]; status: AutomationStatus } | null> {
  try {
    const res = await fetch('/api/automation', { method: 'GET' })
    const d = (await res.json().catch(() => null)) as {
      workflows?: WorkflowDef[]; status?: AutomationStatus
    } | null
    if (!res.ok || !Array.isArray(d?.workflows) || !d.status) return null
    return { workflows: d.workflows, status: d.status }
  } catch {
    return null
  }
}

export async function runWorkflowNow(workflowId: string): Promise<{ run?: WorkflowRun; error?: string }> {
  try {
    const res = await fetch('/api/automation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'run', workflowId }),
    })
    const d = (await res.json().catch(() => null)) as { run?: WorkflowRun; error?: string } | null
    if (!d?.run) return { error: d?.error ?? 'Automation run failed.' }
    return { run: d.run }
  } catch {
    return { error: 'Could not reach the automation engine.' }
  }
}

export async function fetchFbWebhookStatus(): Promise<boolean | null> {
  try {
    const res = await fetch('/api/fb-webhook', { method: 'GET' })
    const d = (await res.json().catch(() => null)) as { configured?: unknown } | null
    return res.ok && typeof d?.configured === 'boolean' ? d.configured : null
  } catch {
    return null
  }
}
