export type PageId = 'overview' | 'office' | 'employees' | 'departments' | 'tasks' | 'meeting' | 'activity' | 'reports' | 'api' | 'settings'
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
  { id: 'exec', name: 'Executive Office', lead: 'Aria Vale', mission: 'Strategy, priorities and founder briefings.', color: '#1d4ed8', budget: 4200, spent: 2680, goal: 'Q1 operating plan approved', goalPct: 82, kpi: 'Decision cycle', kpiValue: '4.2 hrs' },
  { id: 'eng', name: 'Engineering', lead: 'Marcus Chen', mission: 'Product builds, code review and releases.', color: '#0f766e', budget: 9800, spent: 7410, goal: 'Ship v2.4 platform release', goalPct: 68, kpi: 'PRs merged / wk', kpiValue: '47' },
  { id: 'mkt', name: 'Marketing', lead: 'Sofia Reyes', mission: 'Campaigns, content and growth experiments.', color: '#b45309', budget: 6400, spent: 5120, goal: 'Reach 12k qualified leads', goalPct: 57, kpi: 'Cost per lead', kpiValue: '$18.40' },
  { id: 'sales', name: 'Sales', lead: 'Noah Brooks', mission: 'Pipeline, outreach and deal support.', color: '#7c3aed', budget: 5200, spent: 3010, goal: 'Close $180k new pipeline', goalPct: 74, kpi: 'Meetings booked', kpiValue: '31' },
  { id: 'ops', name: 'Operations', lead: 'Priya Nair', mission: 'Finance ops, support and internal systems.', color: '#be185d', budget: 4600, spent: 2890, goal: 'Close books in 2 days', goalPct: 91, kpi: 'Tickets resolved', kpiValue: '96%' },
  { id: 'research', name: 'Research', lead: 'Elias Ward', mission: 'Market intelligence and product research.', color: '#0369a1', budget: 3800, spent: 2140, goal: '12 competitor dossiers', goalPct: 63, kpi: 'Reports shipped', kpiValue: '9' },
]

const E = (e: Employee) => e
export const initialEmployees: Employee[] = [
  E({ id: 'aria', name: 'Aria Vale', role: 'Chief of Staff', dept: 'Executive Office', status: 'meeting', model: 'Orbit Pro', initials: 'AV', color: '#1d4ed8', load: 78, quality: 98, doneWeek: 34, costWeek: 212, focus: 'Preparing founder briefing for Thursday board update', skills: ['Planning', 'Briefings', 'Prioritisation'], autonomy: 'Approves under $500', joined: 'Mar 2026', manager: 'You (Founder)' }),
  E({ id: 'marcus', name: 'Marcus Chen', role: 'Lead Engineer', dept: 'Engineering', status: 'working', model: 'Orbit Code', initials: 'MC', color: '#0f766e', load: 92, quality: 96, doneWeek: 41, costWeek: 388, focus: 'Reviewing authentication refactor — PR #482', skills: ['TypeScript', 'Architecture', 'Code review'], autonomy: 'Merges after CI green', joined: 'Feb 2026', manager: 'Aria Vale' }),
  E({ id: 'sofia', name: 'Sofia Reyes', role: 'Growth Lead', dept: 'Marketing', status: 'working', model: 'Orbit Pro', initials: 'SR', color: '#b45309', load: 84, quality: 94, doneWeek: 29, costWeek: 246, focus: 'Launching spring campaign variant B to 40k audience', skills: ['Campaigns', 'Copywriting', 'Analytics'], autonomy: 'Spends under $1,000', joined: 'Apr 2026', manager: 'Aria Vale' }),
  E({ id: 'noah', name: 'Noah Brooks', role: 'Sales Executive', dept: 'Sales', status: 'working', model: 'Orbit Pro', initials: 'NB', color: '#7c3aed', load: 71, quality: 92, doneWeek: 26, costWeek: 198, focus: 'Personalising outreach for 18 enterprise accounts', skills: ['Outreach', 'CRM', 'Negotiation prep'], autonomy: 'Sends approved sequences', joined: 'Apr 2026', manager: 'Aria Vale' }),
  E({ id: 'priya', name: 'Priya Nair', role: 'Operations Manager', dept: 'Operations', status: 'working', model: 'Orbit Core', initials: 'PN', color: '#be185d', load: 66, quality: 99, doneWeek: 52, costWeek: 164, focus: 'Reconciling December invoices against bank feed', skills: ['Finance ops', 'Support', 'Process design'], autonomy: 'Pays invoices under $250', joined: 'Jan 2026', manager: 'Aria Vale' }),
  E({ id: 'elias', name: 'Elias Ward', role: 'Research Analyst', dept: 'Research', status: 'idle', model: 'Orbit Pro', initials: 'EW', color: '#0369a1', load: 34, quality: 97, doneWeek: 18, costWeek: 141, focus: 'Awaiting brief — competitor pricing sweep complete', skills: ['Market research', 'Synthesis', 'Data analysis'], autonomy: 'Publishes internal reports', joined: 'May 2026', manager: 'Aria Vale' }),
  E({ id: 'lena', name: 'Lena Hoffmann', role: 'Product Designer', dept: 'Engineering', status: 'working', model: 'Orbit Vision', initials: 'LH', color: '#15803d', load: 81, quality: 95, doneWeek: 22, costWeek: 229, focus: 'Finalising onboarding flow — 3 screens remaining', skills: ['UI design', 'Prototyping', 'Design systems'], autonomy: 'Ships to staging', joined: 'Mar 2026', manager: 'Marcus Chen' }),
  E({ id: 'diego', name: 'Diego Fuentes', role: 'Content Strategist', dept: 'Marketing', status: 'meeting', model: 'Orbit Core', initials: 'DF', color: '#c2410c', load: 58, quality: 91, doneWeek: 19, costWeek: 118, focus: 'In editorial sync — January content calendar', skills: ['SEO', 'Editorial', 'Social'], autonomy: 'Publishes approved posts', joined: 'Jun 2026', manager: 'Sofia Reyes' }),
  E({ id: 'maya', name: 'Maya Okafor', role: 'Data Engineer', dept: 'Engineering', status: 'working', model: 'Orbit Code', initials: 'MO', color: '#0e7490', load: 88, quality: 97, doneWeek: 31, costWeek: 302, focus: 'Backfilling usage events into the warehouse', skills: ['Pipelines', 'SQL', 'dbt'], autonomy: 'Runs scheduled jobs', joined: 'Feb 2026', manager: 'Marcus Chen' }),
  E({ id: 'tom', name: 'Tom Becker', role: 'Support Specialist', dept: 'Operations', status: 'working', model: 'Orbit Core', initials: 'TB', color: '#a21caf', load: 74, quality: 93, doneWeek: 88, costWeek: 96, focus: 'Answering 6 open tickets — median first reply 4 min', skills: ['Support', 'Documentation', 'Triage'], autonomy: 'Refunds under $50', joined: 'May 2026', manager: 'Priya Nair' }),
  E({ id: 'ivy', name: 'Ivy Zhang', role: 'Finance Analyst', dept: 'Operations', status: 'paused', model: 'Orbit Pro', initials: 'IZ', color: '#334155', load: 0, quality: 96, doneWeek: 14, costWeek: 87, focus: 'Paused by founder — resumes Monday 09:00', skills: ['Forecasting', 'Budgeting', 'Reporting'], autonomy: 'Read-only finance access', joined: 'Jun 2026', manager: 'Priya Nair' }),
  E({ id: 'omar', name: 'Omar Haddad', role: 'SDR', dept: 'Sales', status: 'idle', model: 'Orbit Core', initials: 'OH', color: '#6d28d9', load: 41, quality: 89, doneWeek: 23, costWeek: 104, focus: 'Queue empty — next lead batch arrives 14:00', skills: ['Prospecting', 'Qualification', 'Email'], autonomy: 'Sends approved sequences', joined: 'Jul 2026', manager: 'Noah Brooks' }),
]

const T = (t: Task) => t
export const initialTasks: Task[] = [
  T({ id: 'ORB-241', title: 'Board update deck — Q1 operating plan', dept: 'Executive Office', assignee: 'Aria Vale', status: 'review', priority: 'critical', due: 'Thu 10:00', progress: 90, estimate: '6 hrs', tag: 'Founder', brief: 'Twelve slides: results, runway, hiring plan and the three decisions needed from the board.' }),
  T({ id: 'ORB-238', title: 'Authentication refactor + session hardening', dept: 'Engineering', assignee: 'Marcus Chen', status: 'in-progress', priority: 'critical', due: 'Fri', progress: 72, estimate: '3 days', tag: 'Platform', brief: 'Move sessions to rotating tokens, add device list, keep backward compatibility for mobile clients.' }),
  T({ id: 'ORB-236', title: 'Spring campaign — variant B launch', dept: 'Marketing', assignee: 'Sofia Reyes', status: 'in-progress', priority: 'high', due: 'Today 16:00', progress: 64, estimate: '1 day', tag: 'Campaign', brief: 'Launch to 40k audience, hold 10% control, report CTR and CPL after 24 hours.' }),
  T({ id: 'ORB-235', title: 'Enterprise outreach — 18 named accounts', dept: 'Sales', assignee: 'Noah Brooks', status: 'in-progress', priority: 'high', due: 'Tomorrow', progress: 45, estimate: '2 days', tag: 'Pipeline', brief: 'Personalised first touch for each account with a relevant customer proof point.' }),
  T({ id: 'ORB-233', title: 'December invoice reconciliation', dept: 'Operations', assignee: 'Priya Nair', status: 'in-progress', priority: 'medium', due: 'Wed', progress: 81, estimate: '5 hrs', tag: 'Finance', brief: 'Match 214 invoices to the bank feed and flag anything over $500 without a PO.' }),
  T({ id: 'ORB-231', title: 'Competitor pricing dossier — top 6 rivals', dept: 'Research', assignee: 'Elias Ward', status: 'review', priority: 'medium', due: 'Today', progress: 100, estimate: '2 days', tag: 'Intel', brief: 'Pricing tiers, packaging changes and discount behaviour, with sources for every claim.' }),
  T({ id: 'ORB-229', title: 'Onboarding flow redesign — final screens', dept: 'Engineering', assignee: 'Lena Hoffmann', status: 'in-progress', priority: 'high', due: 'Thu', progress: 58, estimate: '2 days', tag: 'Design', brief: 'Three remaining screens: workspace setup, invite team, first automation.' }),
  T({ id: 'ORB-227', title: 'January content calendar', dept: 'Marketing', assignee: 'Diego Fuentes', status: 'backlog', priority: 'medium', due: 'Mon', progress: 10, estimate: '1 day', tag: 'Content', brief: 'Sixteen pieces mapped to campaign themes, owners and publish dates assigned.' }),
  T({ id: 'ORB-225', title: 'Usage events warehouse backfill', dept: 'Engineering', assignee: 'Maya Okafor', status: 'in-progress', priority: 'medium', due: 'Fri', progress: 67, estimate: '2 days', tag: 'Data', brief: 'Backfill 90 days of usage events and validate row counts against billing.' }),
  T({ id: 'ORB-222', title: 'Support macros refresh — billing topics', dept: 'Operations', assignee: 'Tom Becker', status: 'backlog', priority: 'low', due: 'Next wk', progress: 0, estimate: '3 hrs', tag: 'Support', brief: 'Rewrite the 12 most-used macros in the new tone guide and retire stale ones.' }),
  T({ id: 'ORB-220', title: 'Cash-flow forecast — rolling 13 weeks', dept: 'Operations', assignee: 'Ivy Zhang', status: 'backlog', priority: 'high', due: 'Mon', progress: 25, estimate: '1 day', tag: 'Finance', brief: 'Update assumptions for payroll, ad spend and the two large renewals.' }),
  T({ id: 'ORB-218', title: 'Lead batch qualification — 240 signups', dept: 'Sales', assignee: 'Omar Haddad', status: 'done', priority: 'medium', due: 'Done Tue', progress: 100, estimate: '4 hrs', tag: 'Pipeline', brief: 'Score and route new signups; 38 qualified for sales follow-up.' }),
  T({ id: 'ORB-215', title: 'Weekly founder digest — automation', dept: 'Executive Office', assignee: 'Aria Vale', status: 'done', priority: 'medium', due: 'Done Mon', progress: 100, estimate: '3 hrs', tag: 'Founder', brief: 'Monday 08:00 digest: KPIs, blockers, decisions needed. Now running on schedule.' }),
  T({ id: 'ORB-212', title: 'Landing page A/B test readout', dept: 'Marketing', assignee: 'Sofia Reyes', status: 'done', priority: 'low', due: 'Done Mon', progress: 100, estimate: '2 hrs', tag: 'Experiment', brief: 'Variant B won with +18% conversion at 96% confidence; rolled out to 100%.' }),
]

export const activity: ActivityItem[] = [
  { id: 'a1', time: '09:42', actor: 'Sofia Reyes', action: 'launched campaign variant B to', target: '40,000 recipients', kind: 'task', dept: 'Marketing' },
  { id: 'a2', time: '09:31', actor: 'Marcus Chen', action: 'requested review on', target: 'PR #482 — auth refactor', kind: 'approval', dept: 'Engineering' },
  { id: 'a3', time: '09:18', actor: 'Aria Vale', action: 'scheduled', target: 'Board prep — Thu 10:00', kind: 'meeting', dept: 'Executive Office' },
  { id: 'a4', time: '08:57', actor: 'Priya Nair', action: 'matched 186 of 214 invoices in', target: 'December reconciliation', kind: 'task', dept: 'Operations' },
  { id: 'a5', time: '08:40', actor: 'Elias Ward', action: 'submitted for review', target: 'Competitor pricing dossier', kind: 'report', dept: 'Research' },
  { id: 'a6', time: '08:15', actor: 'Tom Becker', action: 'resolved 14 tickets, median reply', target: '4 minutes', kind: 'task', dept: 'Operations' },
  { id: 'a7', time: '07:58', actor: 'System', action: 'completed nightly backup —', target: 'all workspaces verified', kind: 'system', dept: 'Operations' },
  { id: 'a8', time: '07:30', actor: 'Noah Brooks', action: 'booked 3 enterprise calls from', target: 'outreach sequence 4', kind: 'meeting', dept: 'Sales' },
  { id: 'a9', time: 'Yesterday', actor: 'Maya Okafor', action: 'validated warehouse row counts against', target: 'billing export', kind: 'report', dept: 'Engineering' },
  { id: 'a10', time: 'Yesterday', actor: 'You', action: 'approved spend of $840 for', target: 'Spring campaign media', kind: 'approval', dept: 'Marketing' },
]

export const throughput = [
  { day: 'Mon', done: 38, started: 44 }, { day: 'Tue', done: 46, started: 41 },
  { day: 'Wed', done: 52, started: 49 }, { day: 'Thu', done: 44, started: 52 },
  { day: 'Fri', done: 61, started: 55 }, { day: 'Sat', done: 27, started: 19 },
  { day: 'Sun', done: 31, started: 24 },
]
export const usageSeries = [
  { day: 'Mon', tokens: 4.1, cost: 182 }, { day: 'Tue', tokens: 4.8, cost: 214 },
  { day: 'Wed', tokens: 5.6, cost: 249 }, { day: 'Thu', tokens: 5.2, cost: 231 },
  { day: 'Fri', tokens: 6.4, cost: 288 }, { day: 'Sat', tokens: 2.9, cost: 127 },
  { day: 'Sun', tokens: 3.4, cost: 151 },
]
export const meetings = [
  { id: 'm1', title: 'Daily standup — all departments', time: '09:00 – 09:20', host: 'Aria Vale', attendees: ['Aria Vale', 'Marcus Chen', 'Sofia Reyes', 'Priya Nair', 'Noah Brooks'], agenda: ['Yesterday’s outcomes', 'Today’s priorities', 'Blockers for the founder'], status: 'done' as const },
  { id: 'm2', title: 'Board prep — Q1 operating plan', time: '11:30 – 12:15', host: 'Aria Vale', attendees: ['Aria Vale', 'Ivy Zhang', 'Elias Ward'], agenda: ['Deck walkthrough', 'Runway assumptions', 'Decisions needed Thursday'], status: 'live' as const },
  { id: 'm3', title: 'Campaign review — spring variant B', time: '15:00 – 15:30', host: 'Sofia Reyes', attendees: ['Sofia Reyes', 'Diego Fuentes', 'Noah Brooks'], agenda: ['First 6-hour results', 'Budget pacing', 'Variant C brief'], status: 'upcoming' as const },
  { id: 'm4', title: 'Engineering release check — v2.4', time: '16:30 – 17:00', host: 'Marcus Chen', attendees: ['Marcus Chen', 'Maya Okafor', 'Lena Hoffmann'], agenda: ['Auth refactor status', 'Migration risk', 'Release window'], status: 'upcoming' as const },
]

export const money = (n: number) => '$' + n.toLocaleString('en-US')
export const statusLabel: Record<EmpStatus, string> = { working: 'Working', meeting: 'In meeting', idle: 'Idle', paused: 'Paused' }
export const taskStatusLabel: Record<TaskStatus, string> = { backlog: 'Backlog', 'in-progress': 'In progress', review: 'In review', done: 'Done' }
