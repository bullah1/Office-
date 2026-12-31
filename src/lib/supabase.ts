// Dependency-free Supabase client (PostgREST + GoTrue REST) for ORBIT Phase 2.
//
// Configuration comes from VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// The anon key is public-safe only because RLS (supabase/schema.sql) gives
// anon no access; every data call below carries the founder's access token.
// When the env vars are absent, isSupabaseConfigured() is false and the app
// runs in Phase 1 demo mode with mock data — nothing here is called.

import type { ActivityItem, Employee, EmpStatus, Priority, Task, TaskStatus } from '../data/mock'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const SESSION_KEY = 'orbit-supabase-session'

export function isSupabaseConfigured(): boolean {
  return SUPABASE_URL.startsWith('https://') && ANON_KEY.length > 20
}

export interface Session {
  accessToken: string
  refreshToken: string
  expiresAt: number // epoch seconds
  email: string
}

interface AuthResponse {
  access_token?: unknown
  refresh_token?: unknown
  expires_in?: unknown
  user?: { email?: unknown }
  error_description?: unknown
  msg?: unknown
  message?: unknown
}

function toSession(d: AuthResponse): Session | null {
  if (typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string') return null
  const expiresIn = typeof d.expires_in === 'number' ? d.expires_in : 3600
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + expiresIn,
    email: typeof d.user?.email === 'string' ? d.user.email : '',
  }
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<Session>
    if (typeof s.accessToken !== 'string' || typeof s.refreshToken !== 'string') return null
    return {
      accessToken: s.accessToken,
      refreshToken: s.refreshToken,
      expiresAt: typeof s.expiresAt === 'number' ? s.expiresAt : 0,
      email: typeof s.email === 'string' ? s.email : '',
    }
  } catch {
    return null
  }
}

function saveSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(SESSION_KEY)
  } catch { /* storage unavailable — session simply won't persist */ }
}

async function authRequest(path: string, body: Record<string, string>): Promise<{ session: Session | null; error?: string }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as AuthResponse
    if (!res.ok) {
      const msg = [data.error_description, data.msg, data.message].find(v => typeof v === 'string')
      return { session: null, error: typeof msg === 'string' ? msg : 'Sign-in failed. Check email and password.' }
    }
    const session = toSession(data)
    if (!session) return { session: null, error: 'Supabase returned an unexpected auth response.' }
    saveSession(session)
    return { session }
  } catch {
    return { session: null, error: 'Could not reach Supabase. Check the project URL and your connection.' }
  }
}

export function signIn(email: string, password: string): Promise<{ session: Session | null; error?: string }> {
  return authRequest('token?grant_type=password', { email: email.trim(), password })
}

/** Returns a valid session, refreshing the access token when it is expiring. */
export async function ensureFreshSession(): Promise<Session | null> {
  const s = getSession()
  if (!s) return null
  if (s.expiresAt - Math.floor(Date.now() / 1000) > 60) return s
  const { session } = await authRequest('token?grant_type=refresh_token', { refresh_token: s.refreshToken })
  if (!session) saveSession(null)
  return session
}

export async function signOut(): Promise<void> {
  const s = getSession()
  saveSession(null)
  if (!s || !isSupabaseConfigured()) return
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${s.accessToken}` },
    })
  } catch { /* local session is already cleared */ }
}

// --- PostgREST ---------------------------------------------------------------

class DbError extends Error {}

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await ensureFreshSession()
  if (!session) throw new DbError('Not signed in.')
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(init.headers ?? {}),
      },
    })
  } catch {
    throw new DbError('Could not reach the database.')
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = data && typeof data === 'object' && 'message' in data && typeof (data as { message: unknown }).message === 'string'
      ? (data as { message: string }).message
      : `Database request failed (${res.status}).`
    throw new DbError(msg)
  }
  return data as T
}

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)

interface EmployeeRow {
  id: string; name: string; role: string; status: string; model: string; initials: string
  color: string; load_pct: unknown; quality: unknown; done_week: unknown; cost_week: unknown
  focus: string; skills: unknown; autonomy: string; joined_label: string; manager_name: string
  departments?: { name?: unknown } | null
}
interface TaskRow {
  id: string; title: string; status: string; priority: string; due_label: string
  progress: unknown; estimate: string; tag: string; brief: string
  departments?: { name?: unknown } | null
  employees?: { name?: unknown } | null
}

const EMP_STATUSES: EmpStatus[] = ['working', 'meeting', 'idle', 'paused']
const TASK_STATUSES: TaskStatus[] = ['backlog', 'in-progress', 'review', 'done']
const PRIORITIES: Priority[] = ['critical', 'high', 'medium', 'low']

function mapEmployee(r: EmployeeRow): Employee {
  return {
    id: r.id, name: r.name, role: r.role,
    dept: str(r.departments?.name, 'Executive Office'),
    status: EMP_STATUSES.includes(r.status as EmpStatus) ? (r.status as EmpStatus) : 'idle',
    model: r.model, initials: r.initials, color: r.color,
    load: num(r.load_pct), quality: num(r.quality, 100),
    doneWeek: num(r.done_week), costWeek: num(r.cost_week),
    focus: r.focus,
    skills: Array.isArray(r.skills) ? r.skills.filter((s): s is string => typeof s === 'string') : [],
    autonomy: r.autonomy, joined: r.joined_label, manager: r.manager_name,
  }
}
function mapTask(r: TaskRow): Task {
  return {
    id: r.id, title: r.title,
    dept: str(r.departments?.name, 'Executive Office'),
    assignee: str(r.employees?.name, 'Unassigned'),
    status: TASK_STATUSES.includes(r.status as TaskStatus) ? (r.status as TaskStatus) : 'backlog',
    priority: PRIORITIES.includes(r.priority as Priority) ? (r.priority as Priority) : 'medium',
    due: r.due_label, progress: num(r.progress), estimate: r.estimate, tag: r.tag, brief: r.brief,
  }
}

export async function fetchEmployees(): Promise<Employee[]> {
  const rows = await rest<EmployeeRow[]>('employees?select=*,departments(name)&order=created_at.asc')
  return rows.map(mapEmployee)
}
export async function fetchTasks(): Promise<Task[]> {
  const rows = await rest<TaskRow[]>('tasks?select=*,departments(name),employees(name)&order=created_at.asc')
  return rows.map(mapTask)
}

async function lookupId(table: 'departments' | 'employees', name: string): Promise<string | null> {
  const rows = await rest<{ id: string }[]>(`${table}?select=id&name=eq.${encodeURIComponent(name)}&limit=1`)
  return rows[0]?.id ?? null
}

export async function updateTaskStatus(id: string, status: TaskStatus, progress?: number): Promise<void> {
  await rest(`tasks?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, ...(progress !== undefined ? { progress } : {}) }),
  })
}

/** Marks a task done once and logs it. Returns true only when this call did the transition. */
export async function markTaskDoneOnce(id: string, activity: ActivityEntry): Promise<boolean> {
  const rows = await rest<{ id: string; status: string }[]>(
    `tasks?select=id,status&id=eq.${encodeURIComponent(id)}&limit=1`)
  if (!rows[0] || rows[0].status === 'done') return false
  await updateTaskStatus(id, 'done', 100)
  await logActivity(activity)
  return true
}

export async function insertTask(t: Task): Promise<void> {
  const [departmentId, assigneeId] = await Promise.all([
    lookupId('departments', t.dept),
    lookupId('employees', t.assignee),
  ])
  await rest('tasks', {
    method: 'POST',
    body: JSON.stringify({
      id: t.id, title: t.title, department_id: departmentId, assignee_id: assigneeId,
      status: t.status, priority: t.priority, due_label: t.due, progress: t.progress,
      estimate: t.estimate, tag: t.tag, brief: t.brief,
    }),
  })
}

export async function insertEmployee(e: Employee): Promise<void> {
  const departmentId = await lookupId('departments', e.dept)
  if (!departmentId) throw new DbError(`Department "${e.dept}" not found in database.`)
  await rest('employees', {
    method: 'POST',
    body: JSON.stringify({
      id: e.id, name: e.name, role: e.role, department_id: departmentId, status: e.status,
      model: e.model, initials: e.initials, color: e.color, load_pct: e.load, quality: e.quality,
      done_week: e.doneWeek, cost_week: e.costWeek, focus: e.focus, skills: e.skills,
      autonomy: e.autonomy, joined_label: e.joined, manager_name: e.manager,
    }),
  })
}

export async function updateEmployeeStatus(id: string, status: EmpStatus, load: number, focus: string): Promise<void> {
  await rest(`employees?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, load_pct: load, focus }),
  })
}

export interface ActivityEntry {
  actor: string; action: string; target: string
  kind: 'task' | 'meeting' | 'approval' | 'system' | 'report'
  dept: string; taskId?: string
}
export async function logActivity(entry: ActivityEntry): Promise<void> {
  await rest('activity_log', {
    method: 'POST',
    body: JSON.stringify({
      actor: entry.actor, action: entry.action, target: entry.target,
      kind: entry.kind, dept_name: entry.dept, task_id: entry.taskId ?? null,
    }),
  })
}

const ACTIVITY_KINDS: ActivityItem['kind'][] = ['task', 'meeting', 'approval', 'system', 'report']
interface ActivityRow {
  id: unknown; actor: unknown; action: unknown; target: unknown
  kind: unknown; dept_name: unknown; created_at: unknown
}
/** Real audit trail from activity_log, newest first. Empty until work happens. */
export async function fetchActivity(limit = 100): Promise<ActivityItem[]> {
  const rows = await rest<ActivityRow[]>(
    `activity_log?select=id,actor,action,target,kind,dept_name,created_at&order=created_at.desc&limit=${limit}`)
  return rows.map(r => {
    const when = typeof r.created_at === 'string' ? new Date(r.created_at) : null
    const time = when && !Number.isNaN(when.getTime())
      ? when.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : ''
    return {
      id: String(r.id ?? ''), time,
      actor: str(r.actor, 'System'), action: str(r.action), target: str(r.target),
      kind: ACTIVITY_KINDS.includes(r.kind as ActivityItem['kind']) ? (r.kind as ActivityItem['kind']) : 'system',
      dept: str(r.dept_name),
    }
  })
}

export interface AgentRunRecord {
  taskId: string; employeeName: string; status: 'succeeded' | 'failed'
  model: string; output: string; needsApproval: boolean; approvalReason: string
  usage?: Record<string, number>; error?: string
}
/** Persists a harness run and, when needed, a pending founder approval. */
export async function insertAgentRun(run: AgentRunRecord): Promise<void> {
  const employeeId = await lookupId('employees', run.employeeName)
  const rows = await rest<{ id: string }[]>('agent_runs', {
    method: 'POST',
    body: JSON.stringify({
      task_id: run.taskId, employee_id: employeeId, status: run.status, model: run.model,
      output: run.output, needs_approval: run.needsApproval, approval_reason: run.approvalReason,
      usage: run.usage ?? {}, error: run.error ?? '', finished_at: new Date().toISOString(),
    }),
  })
  if (run.needsApproval && rows[0]?.id) {
    await rest('approvals', {
      method: 'POST',
      body: JSON.stringify({
        task_id: run.taskId, agent_run_id: rows[0].id,
        title: `Approval needed — ${run.taskId}`,
        reason: run.approvalReason || 'Agent flagged this output for founder approval.',
      }),
    })
  }
}

/** Logs an activity entry only if no entry with the same target exists yet. */
export async function logActivityOnce(entry: ActivityEntry): Promise<boolean> {
  const rows = await rest<{ id: string }[]>(
    `activity_log?select=id&target=eq.${encodeURIComponent(entry.target)}&limit=1`)
  if (rows[0]) return false
  await logActivity(entry)
  return true
}

/** Real work already completed today, seeded once so the office shows it. */
export const REAL_ACTIVITY_SEED: ActivityEntry[] = [
  { actor: 'Diego Fuentes', action: 'completed Batch 2 clean premium images —', target: '385 product images applied (originals kept in gallery)', kind: 'task', dept: 'Marketing' },
  { actor: 'Priya Nair', action: 'restocked zero-stock products —', target: '47 products set to stock 10 (zero-stock active 48 → 1)', kind: 'task', dept: 'Operations' },
  { actor: 'Sofia Reyes', action: 'connected Facebook Page —', target: 'Pet Care Vet page connected for content + video', kind: 'system', dept: 'Marketing' },
  { actor: 'Noah Brooks', action: 'delivered report —', target: 'Organic sales plan: how the store gets sales without ads', kind: 'report', dept: 'Sales' },
  { actor: 'Sofia Reyes', action: 'delivered report —', target: 'Ranking plan: Google + Facebook first position roadmap', kind: 'report', dept: 'Marketing' },
  { actor: 'Sofia Reyes', action: 'audited Facebook page —', target: 'Page optimization + daily posting system started', kind: 'report', dept: 'Marketing' },
]
export async function seedRealActivityOnce(): Promise<number> {
  let added = 0
  for (const entry of REAL_ACTIVITY_SEED) {
    if (await logActivityOnce(entry)) added++
  }
  return added
}

export interface LatestAgentRun {
  status: string; model: string; output: string
  needsApproval: boolean; approvalReason: string; error: string; finishedAt: string
}
/** Latest persisted harness run for a task, so results survive reload. */
export async function fetchLatestAgentRun(taskId: string): Promise<LatestAgentRun | null> {
  const rows = await rest<Record<string, unknown>[]>(
    `agent_runs?select=status,model,output,needs_approval,approval_reason,error,finished_at,created_at&task_id=eq.${encodeURIComponent(taskId)}&order=created_at.desc&limit=1`)
  const r = rows[0]
  if (!r) return null
  return {
    status: str(r.status), model: str(r.model), output: str(r.output),
    needsApproval: r.needs_approval === true, approvalReason: str(r.approval_reason),
    error: str(r.error), finishedAt: str(r.finished_at) || str(r.created_at),
  }
}

// --- Automation runs ---------------------------------------------------------
export interface AutomationRunRecord {
  workflowId: string; workflowName: string; trigger: 'schedule' | 'manual' | 'webhook'
  ok: boolean; owner: string; headline: string; output: string; model: string
  needsApproval: boolean; error?: string; startedAt: string; finishedAt: string
}
/** Persists a manual automation run. Falls back to agent_runs (task-linked
 *  only) + activity when supabase/automation.sql has not been run yet. */
export async function insertAutomationRun(run: AutomationRunRecord, taskId?: string): Promise<'automation_runs' | 'fallback'> {
  try {
    await rest('automation_runs', {
      method: 'POST',
      body: JSON.stringify({
        workflow_id: run.workflowId, workflow_name: run.workflowName, trigger: run.trigger,
        status: run.ok ? 'succeeded' : 'failed', owner: run.owner, headline: run.headline,
        output: run.output, model: run.model, needs_approval: run.needsApproval,
        error: run.error ?? '', started_at: run.startedAt, finished_at: run.finishedAt,
      }),
    })
    return 'automation_runs'
  } catch {
    if (taskId) {
      await insertAgentRun({
        taskId, employeeName: run.owner, status: run.ok ? 'succeeded' : 'failed',
        model: run.model, output: `[automation:${run.workflowId}] ${run.headline}\n\n${run.output}`,
        needsApproval: run.needsApproval,
        approvalReason: run.needsApproval ? 'Automation output needs founder approval.' : '',
        error: run.error,
      }).catch(() => { /* activity log below is the minimum record */ })
    }
    return 'fallback'
  }
}

export interface AutomationRunRow {
  workflowId: string; ok: boolean; headline: string; output: string
  trigger: string; finishedAt: string
}
/** Latest run per workflow from automation_runs; empty until migration runs. */
export async function fetchAutomationRuns(): Promise<AutomationRunRow[]> {
  try {
    const rows = await rest<Record<string, unknown>[]>(
      'automation_runs?select=workflow_id,status,headline,output,trigger,finished_at,created_at&order=created_at.desc&limit=50')
    const seen = new Set<string>()
    const latest: AutomationRunRow[] = []
    for (const r of rows) {
      const id = str(r.workflow_id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      latest.push({
        workflowId: id, ok: r.status === 'succeeded', headline: str(r.headline),
        output: str(r.output), trigger: str(r.trigger),
        finishedAt: str(r.finished_at) || str(r.created_at),
      })
    }
    return latest
  } catch {
    return []
  }
}
