export type PageId = 'overview' | 'office' | 'employees' | 'departments' | 'tasks' | 'meeting' | 'activity' | 'reports' | 'api' | 'settings' | 'automations'
export type EmpStatus = 'working' | 'meeting' | 'idle' | 'paused'
export type TaskStatus = 'backlog' | 'in-progress' | 'review' | 'done'
export type Priority = 'critical' | 'high' | 'medium' | 'low'

export interface Employee {
  id: string; name: string; role: string; dept: string; status: EmpStatus
  model: string; initials: string; color: string; load: number; quality: number
  doneWeek: number; costWeek: number; focus: string; skills: string[]; autonomy: string
  joined: string; manager: string
}
export interface Department {
  id: string; name: string; lead: string; mission: string; color: string
  budget: number; spent: number; goal: string; goalPct: number; kpi: string; kpiValue: string
}
export interface Task {
  id: string; title: string; dept: string; assignee: string; status: TaskStatus
  priority: Priority; due: string; progress: number; estimate: string; tag: string; brief: string
}
export interface ActivityItem {
  id: string; time: string; actor: string; action: string; target: string; kind: 'task' | 'meeting' | 'approval' | 'system' | 'report'; dept: string
}

export const departments: Department[] = [
  { id: 'exec', name: 'Executive Office', lead: 'Aria Vale', mission: 'Strategy, priorities and founder briefings.', color: '#1d4ed8', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'Decision cycle', kpiValue: '—' },
  { id: 'eng', name: 'Engineering', lead: 'Marcus Chen', mission: 'Product builds, code review and releases.', color: '#0f766e', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'PRs merged / wk', kpiValue: '—' },
  { id: 'mkt', name: 'Marketing', lead: 'Sofia Reyes', mission: 'Campaigns, content and growth experiments.', color: '#b45309', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'Cost per lead', kpiValue: '—' },
  { id: 'sales', name: 'Sales', lead: 'Noah Brooks', mission: 'Pipeline, outreach and deal support.', color: '#7c3aed', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'Meetings booked', kpiValue: '—' },
  { id: 'ops', name: 'Operations', lead: 'Priya Nair', mission: 'Finance ops, support and internal systems.', color: '#be185d', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'Tickets resolved', kpiValue: '—' },
  { id: 'research', name: 'Research', lead: 'Elias Ward', mission: 'Market intelligence and product research.', color: '#0369a1', budget: 0, spent: 0, goal: 'No goal set yet', goalPct: 0, kpi: 'Reports shipped', kpiValue: '—' },
]

const E = (e: Employee) => e
export const initialEmployees: Employee[] = [
  E({ id: 'aria', name: 'Aria Vale', role: 'Chief of Staff', dept: 'Executive Office', status: 'idle', model: 'Orbit Pro', initials: 'AV', color: '#1d4ed8', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Planning', 'Briefings', 'Prioritisation'], autonomy: 'Approves under $500', joined: 'Mar 2026', manager: 'You (Founder)' }),
  E({ id: 'marcus', name: 'Marcus Chen', role: 'Lead Engineer', dept: 'Engineering', status: 'idle', model: 'Orbit Code', initials: 'MC', color: '#0f766e', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['TypeScript', 'Architecture', 'Code review'], autonomy: 'Merges after CI green', joined: 'Feb 2026', manager: 'Aria Vale' }),
  E({ id: 'sofia', name: 'Sofia Reyes', role: 'Growth Lead', dept: 'Marketing', status: 'idle', model: 'Orbit Pro', initials: 'SR', color: '#b45309', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Campaigns', 'Copywriting', 'Analytics'], autonomy: 'Spends under $1,000', joined: 'Apr 2026', manager: 'Aria Vale' }),
  E({ id: 'noah', name: 'Noah Brooks', role: 'Sales Executive', dept: 'Sales', status: 'idle', model: 'Orbit Pro', initials: 'NB', color: '#7c3aed', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Outreach', 'CRM', 'Negotiation prep'], autonomy: 'Sends approved sequences', joined: 'Apr 2026', manager: 'Aria Vale' }),
  E({ id: 'priya', name: 'Priya Nair', role: 'Operations Manager', dept: 'Operations', status: 'idle', model: 'Orbit Core', initials: 'PN', color: '#be185d', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Finance ops', 'Support', 'Process design'], autonomy: 'Pays invoices under $250', joined: 'Jan 2026', manager: 'Aria Vale' }),
  E({ id: 'elias', name: 'Elias Ward', role: 'Research Analyst', dept: 'Research', status: 'idle', model: 'Orbit Pro', initials: 'EW', color: '#0369a1', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Market research', 'Synthesis', 'Data analysis'], autonomy: 'Publishes internal reports', joined: 'May 2026', manager: 'Aria Vale' }),
  E({ id: 'lena', name: 'Lena Hoffmann', role: 'Product Designer', dept: 'Engineering', status: 'idle', model: 'Orbit Vision', initials: 'LH', color: '#15803d', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['UI design', 'Prototyping', 'Design systems'], autonomy: 'Ships to staging', joined: 'Mar 2026', manager: 'Marcus Chen' }),
  E({ id: 'diego', name: 'Diego Fuentes', role: 'Content Strategist', dept: 'Marketing', status: 'idle', model: 'Orbit Core', initials: 'DF', color: '#c2410c', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['SEO', 'Editorial', 'Social'], autonomy: 'Publishes approved posts', joined: 'Jun 2026', manager: 'Sofia Reyes' }),
  E({ id: 'maya', name: 'Maya Okafor', role: 'Data Engineer', dept: 'Engineering', status: 'idle', model: 'Orbit Code', initials: 'MO', color: '#0e7490', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Pipelines', 'SQL', 'dbt'], autonomy: 'Runs scheduled jobs', joined: 'Feb 2026', manager: 'Marcus Chen' }),
  E({ id: 'tom', name: 'Tom Becker', role: 'Support Specialist', dept: 'Operations', status: 'idle', model: 'Orbit Core', initials: 'TB', color: '#a21caf', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Support', 'Documentation', 'Triage'], autonomy: 'Refunds under $50', joined: 'May 2026', manager: 'Priya Nair' }),
  E({ id: 'ivy', name: 'Ivy Zhang', role: 'Finance Analyst', dept: 'Operations', status: 'idle', model: 'Orbit Pro', initials: 'IZ', color: '#334155', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Forecasting', 'Budgeting', 'Reporting'], autonomy: 'Read-only finance access', joined: 'Jun 2026', manager: 'Priya Nair' }),
  E({ id: 'omar', name: 'Omar Haddad', role: 'SDR', dept: 'Sales', status: 'idle', model: 'Orbit Core', initials: 'OH', color: '#6d28d9', load: 0, quality: 0, doneWeek: 0, costWeek: 0, focus: 'Awaiting assignment', skills: ['Prospecting', 'Qualification', 'Email'], autonomy: 'Sends approved sequences', joined: 'Jul 2026', manager: 'Noah Brooks' }),
]

export const initialTasks: Task[] = []

export const activity: ActivityItem[] = []

export const throughput = [
  { day: 'Mon', done: 0, started: 0 }, { day: 'Tue', done: 0, started: 0 },
  { day: 'Wed', done: 0, started: 0 }, { day: 'Thu', done: 0, started: 0 },
  { day: 'Fri', done: 0, started: 0 }, { day: 'Sat', done: 0, started: 0 },
  { day: 'Sun', done: 0, started: 0 },
]
export const usageSeries = [
  { day: 'Mon', tokens: 0, cost: 0 }, { day: 'Tue', tokens: 0, cost: 0 },
  { day: 'Wed', tokens: 0, cost: 0 }, { day: 'Thu', tokens: 0, cost: 0 },
  { day: 'Fri', tokens: 0, cost: 0 }, { day: 'Sat', tokens: 0, cost: 0 },
  { day: 'Sun', tokens: 0, cost: 0 },
]
export const meetings: { id: string; title: string; time: string; host: string; attendees: string[]; agenda: string[]; status: 'done' | 'live' | 'upcoming' }[] = []

export const money = (n: number) => '$' + n.toLocaleString('en-US')
export const statusLabel: Record<EmpStatus, string> = { working: 'Working', meeting: 'In meeting', idle: 'Idle', paused: 'Paused' }
export const taskStatusLabel: Record<TaskStatus, string> = { backlog: 'Backlog', 'in-progress': 'In progress', review: 'In review', done: 'Done' }
