import { seedSequentialQueueOnce } from './lib/queue'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity as ActivityIcon, Armchair, BarChart3, Bell, Building2, CheckCircle2, ChevronsLeft, ChevronsRight,
  Gauge, LayoutDashboard, ListChecks, Menu, Orbit, PlugZap, Search, Settings as SettingsIcon,
  LogOut, Users, Video, Workflow, X,
} from 'lucide-react'
import {
  initialEmployees, initialTasks,
  type ActivityItem, type Employee, type PageId, type Task, type TaskStatus,
} from './data/mock'
import { Avatar, PriorityTag, Progress, StatusPill } from './components/ui'
import Overview from './pages/Overview'
import Office from './pages/Office'
import Employees from './pages/Employees'
import Departments from './pages/Departments'
import Tasks from './pages/Tasks'
import Meeting from './pages/Meeting'
import ActivityPage from './pages/Activity'
import Reports from './pages/Reports'
import ApiUsage from './pages/ApiUsage'
import Settings from './pages/Settings'
import Automations from './pages/Automations'
import Login from './pages/Login'
import {
  ensureFreshSession, fetchActivity, fetchEmployees, fetchTasks, getSession, insertAgentRun, insertEmployee,
  insertTask, isSupabaseConfigured, logActivity, seedRealActivityOnce, signOut, updateEmployeeStatus, updateTaskStatus,
  type Session,
} from './lib/supabase'

const NAV: { section: string; items: { id: PageId; label: string; icon: typeof Gauge }[] }[] = [
  { section: 'Company', items: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'office', label: 'Virtual Office', icon: Armchair },
    { id: 'employees', label: 'AI Employees', icon: Users },
    { id: 'departments', label: 'Departments', icon: Building2 },
  ] },
  { section: 'Work', items: [
    { id: 'tasks', label: 'Task Management', icon: ListChecks },
    { id: 'meeting', label: 'AI Meeting Room', icon: Video },
    { id: 'activity', label: 'Agent Activity', icon: ActivityIcon },
    { id: 'automations', label: 'Automations', icon: Workflow },
  ] },
  { section: 'Control', items: [
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
    { id: 'api', label: 'API Usage', icon: PlugZap },
    { id: 'settings', label: 'Office Settings', icon: SettingsIcon },
  ] },
]
const TITLES: Record<PageId, string> = {
  overview: 'Overview Dashboard', office: 'Virtual Office', employees: 'AI Employees', departments: 'Departments',
  tasks: 'Task Management', meeting: 'AI Meeting Room', activity: 'Agent Activity',
  reports: 'Reports & Analytics', api: 'API Usage', settings: 'Office Settings', automations: 'Automations',
}

export default function App() {
  const [page, setPage] = useState<PageId>(() => { const h = window.location.hash.replace('#','') as PageId; return h in TITLES ? h : 'overview' })
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [employees, setEmployees] = useState<Employee[]>(initialEmployees)
  const [tasks, setTasks] = useState<Task[]>(initialTasks)
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([])
  const [profile, setProfile] = useState<Employee | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const [query, setQuery] = useState('')
  const [showResults, setShowResults] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const toastTimer = useRef<number>(0)
  const dbConfigured = isSupabaseConfigured()
  const [session, setSession] = useState<Session | null>(() => (dbConfigured ? getSession() : null))
  const [dbLive, setDbLive] = useState(false)
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const dbReady = dbConfigured && session !== null

  const toast = (m: string) => {
    setToastMsg(m); window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }
  const go = (p: PageId) => { setPage(p); window.location.hash = p; setMobileOpen(false); setShowResults(false); window.scrollTo({ top: 0 }) }

  const persist = (work: Promise<void>, failMsg: string) => {
    if (!dbReady) return
    work.catch(() => toast(failMsg))
  }
  // Show the event immediately and persist it to activity_log when live.
  const recordActivity = (entry: Parameters<typeof logActivity>[0]) => {
    setActivityItems(items => [{
      id: 'local-' + Date.now(), actor: entry.actor, action: entry.action, target: entry.target,
      kind: entry.kind, dept: entry.dept,
      time: new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
    }, ...items])
    persist(logActivity(entry), 'Could not log activity')
  }
  const togglePause = (id: string) => {
    const emp = employees.find(e => e.id === id)
    setEmployees(es => es.map(e => e.id === id
      ? { ...e, status: e.status === 'paused' ? 'idle' : 'paused', load: 0,
          focus: e.status === 'paused' ? 'Resumed — awaiting assignment' : 'Paused by founder' } : e))
    if (emp) {
      const paused = emp.status !== 'paused'
      persist(updateEmployeeStatus(id, paused ? 'paused' : 'idle', 0,
        paused ? 'Paused by founder' : 'Resumed — awaiting assignment'),
        'Could not save employee status to database')
      recordActivity({ actor: 'You', action: paused ? 'paused' : 'resumed', target: emp.name,
        kind: 'system', dept: emp.dept })
    }
  }
  const setTaskStatus = (id: string, s: TaskStatus) => {
    const task = tasks.find(t => t.id === id)
    const progress = s === 'done' ? 100 : s === 'backlog' ? Math.min(task?.progress ?? 0, 10) : task?.progress
    setTasks(ts => ts.map(t => t.id === id ? { ...t, status: s, progress: progress ?? t.progress } : t))
    persist(updateTaskStatus(id, s, progress), 'Could not save task status to database')
    if (task) recordActivity({ actor: 'You', action: `moved ${id} to`, target: s,
      kind: 'task', dept: task.dept, taskId: id })
  }
  const addTask = (t: Task) => {
    setTasks(ts => [t, ...ts])
    recordActivity({ actor: 'You', action: 'created task', target: t.title, kind: 'task', dept: t.dept, taskId: t.id })
    persist(insertTask(t), 'Could not save new task to database')
  }
  const addEmployee = (e: Employee) => {
    setEmployees(es => [e, ...es])
    recordActivity({ actor: 'You', action: 'hired', target: e.name, kind: 'system', dept: e.dept })
    persist(insertEmployee(e), 'Could not save new employee to database')
  }
  const recordAgentRun = (task: Task, result: { ok: boolean; output?: string; needsApproval?: boolean;
    approvalReason?: string; model?: string; usage?: Record<string, number>; error?: string }) => {
    persist(insertAgentRun({
      taskId: task.id, employeeName: task.assignee,
      status: result.ok ? 'succeeded' : 'failed', model: result.model ?? '',
      output: result.output ?? '', needsApproval: result.needsApproval ?? false,
      approvalReason: result.approvalReason ?? '', usage: result.usage, error: result.error,
    }), 'Could not save agent run to database')
    recordActivity({ actor: task.assignee, action: result.ok ? 'completed agent run on' : 'agent run failed on',
      target: task.title, kind: 'task', dept: task.dept, taskId: task.id })
    if (result.ok) {
      setTasks(ts => ts.map(t => t.id === task.id ? { ...t, status: 'review' as TaskStatus, progress: Math.max(t.progress, 90) } : t))
      persist(updateTaskStatus(task.id, 'review', Math.max(task.progress, 90)), 'Could not move task to review')
    }
  }

  // Load real data when Supabase is configured and the founder is signed in.
  // An empty database means an empty office — never fall back to demo rows.
  useEffect(() => {
    if (!dbConfigured) return
    let live = true
    ensureFreshSession().then(s => { if (live) setSession(s) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!dbReady) { setDbLive(false); return }
    let live = true
    let seeded = false
    const refresh = async (first = false) => {
      try {
        const [emps, tsks, acts] = await Promise.all([
          fetchEmployees(), fetchTasks(), fetchActivity().catch(() => [] as ActivityItem[])])
        if (!live) return
        if (emps.length) setEmployees(emps)
        setTasks(tsks)
        setActivityItems(prev => {
          const local = prev.filter(a => a.id.startsWith('local-') &&
            !acts.some(x => x.actor === a.actor && x.action === a.action && x.target === a.target))
          return [...local, ...acts].slice(0, 100)
        })
        setDbLive(true)
        setLastSync(new Date())
        if (first) toast('Connected — office is live, updating every 10 seconds')
        if (!seeded) {
          seeded = true
          seedRealActivityOnce().then(n => { if (n > 0 && live) void refresh() }).catch(() => { /* retried next sign-in */ })
          seedSequentialQueueOnce().then(n => { if (n > 0 && live) void refresh() }).catch(() => { /* retried next sign-in */ })
        }
      } catch {
        if (live && first) toast('Database load failed — check Supabase and sign-in')
      }
    }
    void refresh(true)
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 10000)
    return () => { live = false; window.clearInterval(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbReady])

  // Honest display stats: derived from real tasks only. Seeded load/quality/
  // cost/focus numbers are never shown; cost/quality have no source yet.
  const displayEmployees = useMemo<Employee[]>(() => employees.map(e => {
    const mine = tasks.filter(t => t.assignee === e.name)
    const open = mine.filter(t => t.status !== 'done')
    const current = open.find(t => t.status === 'in-progress') ?? open[0]
    return {
      ...e,
      status: e.status === 'paused' ? 'paused' : open.some(t => t.status === 'in-progress') ? 'working' : 'idle',
      load: Math.min(100, open.length * 25),
      quality: 0, costWeek: 0,
      doneWeek: mine.filter(t => t.status === 'done').length,
      focus: e.status === 'paused' ? 'Paused by founder' : current ? current.title : 'Awaiting assignment',
    }
  }), [employees, tasks])
  const reviewCount = tasks.filter(t => t.status === 'review').length
  const badges: Partial<Record<PageId, { n: number; warn?: boolean }>> = {
    employees: { n: employees.length }, tasks: { n: reviewCount, warn: reviewCount > 0 },
  }

  const results = useMemo(() => {
    const q = query.trim().toLowerCase(); if (!q) return []
    const emps = displayEmployees.filter(e => (e.name + e.role + e.dept).toLowerCase().includes(q))
      .map(e => ({ kind: 'Employee' as const, emp: e }))
    const tsks = tasks.filter(t => (t.title + t.id).toLowerCase().includes(q))
      .map(t => ({ kind: 'Task' as const, task: t }))
    return [...emps, ...tsks].slice(0, 7)
  }, [query, displayEmployees, tasks])

  useEffect(() => { document.title = `${TITLES[page]} · ORBIT AI OFFICE` }, [page])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); document.getElementById('global-search')?.focus() } if (e.key === 'Escape') { setProfile(null); setShowResults(false); setShowNotifs(false); setMobileOpen(false) } }
    const onHash = () => { const h = window.location.hash.replace('#','') as PageId; if (h in TITLES) setPage(h) }
    window.addEventListener('keydown', onKey); window.addEventListener('hashchange', onHash)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onHash) }
  }, [])

  const profileTasks = profile ? tasks.filter(t => t.assignee === profile.name) : []
  const liveProfile = profile ? displayEmployees.find(e => e.id === profile.id) ?? profile : null

  if (dbConfigured && !session) {
    return <>
      <Login onSignedIn={s => { setSession(s); toast('Welcome back, founder') }} />
      {toastMsg && <div className="toast" role="status"><CheckCircle2 size={17} color="#32d583" />{toastMsg}</div>}
    </>
  }

  return <div className="shell">
    {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`} aria-label="Primary">
      <div className="brand">
        <span className="brand-mark"><Orbit size={21} /></span>
        <span className="brand-text"><b>ORBIT</b><small>AI OFFICE</small></span>
      </div>
      <nav className="nav">
        {NAV.map(group => <div key={group.section}>
          <p className="nav-section">{group.section}</p>
          {group.items.map(item => <button key={item.id}
            className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => go(item.id)}
            aria-current={page === item.id ? 'page' : undefined} title={item.label}>
            <item.icon size={18} /><span className="nav-label">{item.label}</span>
            {badges[item.id] && <span className={`nav-badge ${badges[item.id]!.warn ? 'warn' : ''}`}>{badges[item.id]!.n}</span>}
          </button>)}
        </div>)}
      </nav>
      <div className="side-foot">
        <div className="founder">
          <Avatar initials="RR" color="#2e6bf0" size={36} />
          <span className="side-foot-text"><b>Rabibullah Rakib</b><small>{dbLive ? `Founder · ${session?.email || 'database live'}` : 'Founder · Admin'}</small></span>
        </div>
        {dbReady && <button className="signout-btn" onClick={() => { void signOut(); setSession(null); setDbLive(false); toast('Signed out') }}>
          <LogOut size={15} /><span>Sign out</span>
        </button>}
        <button className="collapse-btn" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> Collapse</>}
        </button>
      </div>
    </aside>

    <div className="main">
      <header className="topbar">
        <button className="icon-btn menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
        <p className="crumb">ORBIT AI OFFICE <span aria-hidden> / </span><b>{TITLES[page]}</b></p>
        <div className="global-search">
          <label className="searchbox"><Search size={16} />
            <input id="global-search" value={query} placeholder="Search employees and tasks…  ( / )" aria-label="Global search"
              onChange={e => { setQuery(e.target.value); setShowResults(true) }}
              onFocus={() => setShowResults(true)}
              onBlur={() => window.setTimeout(() => setShowResults(false), 180)} />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>}
          </label>
          {showResults && query.trim() && <div className="search-results" role="listbox">
            {results.length === 0 && <p className="muted small" style={{ padding: '10px 12px' }}>No matches for “{query}”.</p>}
            {results.map((r, i) => r.kind === 'Employee'
              ? <button key={i} onClick={() => { setProfile(r.emp); setQuery('') }}>
                  <Avatar initials={r.emp.initials} color={r.emp.color} size={32} status={r.emp.status} />
                  <span><b>{r.emp.name}</b><small>{r.emp.role} · {r.emp.dept}</small></span><span className="kind">Employee</span>
                </button>
              : <button key={i} onClick={() => { go('tasks'); setQuery('') }}>
                  <span className="dept-icon" style={{ width: 32, height: 32, borderRadius: 9, background: '#344054' }}><ListChecks size={15} /></span>
                  <span><b>{r.task.title}</b><small>{r.task.id} · {r.task.assignee}</small></span><span className="kind">Task</span>
                </button>)}
          </div>}
        </div>
        {dbLive && lastSync && <span className="live-indicator" role="status" title="Office data refreshes every 10 seconds">
          <i />Live · updated {lastSync.toLocaleTimeString('en-GB')}
        </span>}
        <div className="rel">
          <button className="icon-btn" onClick={() => setShowNotifs(!showNotifs)} aria-label="Notifications" aria-expanded={showNotifs}>
            <Bell size={18} />{reviewCount > 0 && <span className="ping" />}
          </button>
          {showNotifs && <div className="notif-pop">
            <h4>Notifications</h4>
            <div className="list-row"><div className="grow">
              <b>{reviewCount} task{reviewCount === 1 ? '' : 's'} awaiting your review</b>
              <small className="muted" style={{ display: 'block' }}>Approve or request changes from Overview.</small></div>
              <button className="btn ghost small" onClick={() => { go('overview'); setShowNotifs(false) }}>Review</button></div>
            {activityItems.slice(0, 3).map(a => <div className="list-row" key={a.id}>
              <div className="grow"><p><b>{a.actor}</b> <span className="muted">{a.action}</span> {a.target}</p>
              <small className="muted">{a.time} · {a.dept}</small></div></div>)}
          </div>}
        </div>
        <span className="topbar-avatar"><Avatar initials="RR" color="#2e6bf0" size={38} /></span>
      </header>

      <main className="content">
        {dbConfigured && !dbLive && <div className="db-banner" role="status">Database configured — loading live data… if this stays, check Supabase schema and sign-in.</div>}
        {page === 'overview' && <Overview employees={displayEmployees} tasks={tasks} activityItems={activityItems} go={go} openEmployee={setProfile} setTaskStatus={setTaskStatus} toast={toast} />}
        {page === 'office' && <Office employees={displayEmployees} go={go} openEmployee={setProfile} />}
        {page === 'employees' && <Employees employees={displayEmployees} tasks={tasks} togglePause={togglePause}
          addEmployee={addEmployee} toast={toast} openEmployee={setProfile} />}
        {page === 'departments' && <Departments employees={displayEmployees} tasks={tasks} go={go} openEmployee={setProfile} />}
        {page === 'tasks' && <Tasks tasks={tasks} employees={displayEmployees} setTaskStatus={setTaskStatus}
          addTask={addTask} toast={toast} recordAgentRun={recordAgentRun} />}
        {page === 'meeting' && <Meeting employees={displayEmployees} toast={toast} />}
        {page === 'activity' && <ActivityPage employees={displayEmployees} activityItems={activityItems} toast={toast} />}
        {page === 'reports' && <Reports employees={displayEmployees} tasks={tasks} toast={toast} />}
        {page === 'api' && <ApiUsage toast={toast} />}
        {page === 'automations' && <Automations toast={toast} />}
        {page === 'settings' && <Settings toast={toast} />}
      </main>
    </div>

    {liveProfile && <div className="overlay" onClick={() => setProfile(null)}>
      <aside className="drawer" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Profile of ${liveProfile.name}`}>
        <div className="drawer-head">
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <Avatar initials={liveProfile.initials} color={liveProfile.color} size={56} status={liveProfile.status} />
            <div><h3 style={{ fontSize: 20 }}>{liveProfile.name}</h3>
              <p className="muted">{liveProfile.role} · {liveProfile.dept}</p></div>
          </div>
          <button className="icon-btn" onClick={() => setProfile(null)} aria-label="Close profile"><X size={17} /></button>
        </div>
        <StatusPill status={liveProfile.status} />
        <p className="emp-focus" style={{ marginTop: 16 }}>{liveProfile.focus}</p>
        <div className="kv">
          <div><small>Model tier</small><b>{liveProfile.model}</b></div>
          <div><small>Reports to</small><b>{liveProfile.manager}</b></div>
          <div><small>Joined</small><b>{liveProfile.joined}</b></div>
          <div><small>Autonomy</small><b>{liveProfile.autonomy}</b></div>
          <div><small>Tasks done</small><b>{liveProfile.doneWeek} tasks</b></div>
          <div><small>Cost recorded</small><b>$0 — not tracked yet</b></div>
        </div>
        <div className="row-between small"><span className="muted">Current load</span><b>{liveProfile.load}%</b></div>
        <div style={{ margin: '7px 0 14px' }}><Progress value={liveProfile.load} color={liveProfile.load > 85 ? '#dc6803' : undefined} /></div>
        <div className="row-between small"><span className="muted">Quality score</span><b>— no reviews yet</b></div>
        <div style={{ margin: '7px 0 20px' }}><Progress value={0} color="#12b76a" /></div>
        <p className="small" style={{ fontWeight: 700, marginBottom: 9 }}>Skills</p>
        <div className="skill-tags">{liveProfile.skills.map(s => <span key={s}>{s}</span>)}</div>
        <p className="small" style={{ fontWeight: 700, margin: '22px 0 6px' }}>Assigned tasks ({profileTasks.length})</p>
        {profileTasks.length === 0 && <p className="muted small">No tasks assigned yet.</p>}
        {profileTasks.map(t => <div className="list-row" key={t.id}>
          <div className="grow"><span className="task-id">{t.id}</span><b style={{ display: 'block' }}>{t.title}</b>
            <small className="muted">Due {t.due} · {t.progress}% complete</small></div>
          <PriorityTag p={t.priority} />
        </div>)}
        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          <button className="btn primary" style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setProfile(null); go('tasks'); toast(`Create a task and assign it to ${liveProfile.name}`) }}>Assign task</button>
          <button className="btn ghost" style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { togglePause(liveProfile.id); toast(liveProfile.status === 'paused' ? `${liveProfile.name} resumed` : `${liveProfile.name} paused`) }}>
            {liveProfile.status === 'paused' ? 'Resume employee' : 'Pause employee'}</button>
        </div>
      </aside>
    </div>}

    {toastMsg && <div className="toast" role="status"><CheckCircle2 size={17} color="#32d583" />{toastMsg}</div>}
  </div>
}
