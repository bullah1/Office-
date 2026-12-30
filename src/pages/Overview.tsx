import { ArrowRight, ArrowUpRight, Bot, Check, CircleDollarSign, ListChecks, RotateCcw, Sparkles, Users } from 'lucide-react'
import { departments, type ActivityItem, type Employee, type PageId, type Task } from '../data/mock'
import { Avatar, BarChart, Card, PageHead, PriorityTag, Progress, StatusPill } from '../components/ui'

interface Props {
  employees: Employee[]; tasks: Task[]; activityItems: ActivityItem[]; go: (p: PageId) => void
  openEmployee: (e: Employee) => void; setTaskStatus: (id: string, s: Task['status']) => void; toast: (m: string) => void
}
export default function Overview({ employees, tasks, activityItems, go, openEmployee, setTaskStatus, toast }: Props) {
  const active = employees.filter(e => e.status === 'working' || e.status === 'meeting').length
  const inFlight = tasks.filter(t => t.status === 'in-progress' || t.status === 'review').length
  const done = tasks.filter(t => t.status === 'done').length
  const review = tasks.filter(t => t.status === 'review')
  // No dated history is recorded yet, so the week honestly reads zero until
  // tasks are created and completed through the office.
  const throughput = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => ({ day, done: 0, started: 0 }))
  const kpis = [
    { label: 'AI employees active', value: `${active} / ${employees.length}`, delta: <>{employees.length - active} idle or paused</>, icon: <Users size={17} />, bg: '#eaf0fe', fg: '#1d4ed8' },
    { label: 'Tasks in flight', value: String(inFlight), delta: <><b className="down">{review.length} awaiting</b> your review</>, icon: <ListChecks size={17} />, bg: '#fffaeb', fg: '#b54708' },
    { label: 'Tasks completed', value: String(done), delta: <>{tasks.length} tasks total in the office</>, icon: <Sparkles size={17} />, bg: '#ecfdf3', fg: '#067647' },
    { label: 'Spend recorded', value: '$0', delta: <>No spend tracked yet — connectors pending</>, icon: <CircleDollarSign size={17} />, bg: '#f4f3ff', fg: '#6941c6' },
  ]
  return <>
    <PageHead eyebrow="Founder view" title="Good morning. Your company is running."
      sub={tasks.length === 0
        ? `${employees.length} AI employees across ${departments.length} departments, waiting for their first assignment. Assign a task to get started.`
        : `${active} AI employees are working across ${departments.length} departments. ${review.length} items need your decision.`}>
      <button className="btn ghost" onClick={() => go('meeting')}>Join meeting room</button>
      <button className="btn primary" onClick={() => go('tasks')}>Assign a task <ArrowRight size={15} /></button>
    </PageHead>

    <div className="grid kpis">
      {kpis.map(k => <div className="card kpi" key={k.label}>
        <div className="kpi-top">{k.label}<span className="kpi-icon" style={{ background: k.bg, color: k.fg }}>{k.icon}</span></div>
        <div className="kpi-num">{k.value}</div><p className="kpi-delta">{k.delta}</p>
      </div>)}
    </div>

    <div className="grid cols-2">
      <Card title="Work throughput" sub="Tasks started vs completed, last 7 days"
        action={<button className="link-btn" onClick={() => go('reports')}>Full report <ArrowUpRight size={14} /></button>}>
        <BarChart data={throughput} a="done" b="started" aLabel="Completed" bLabel="Started" />
        {tasks.length === 0 && <p className="small muted" style={{ marginTop: 10 }}>No work recorded yet — this fills in as tasks move through the office.</p>}
      </Card>

      <Card title="Needs your decision" sub="Approve to ship, or send back with changes">
        {review.length === 0
          ? <p className="muted" style={{ padding: '18px 0' }}>All clear — nothing is waiting on you right now.</p>
          : review.map(t => <div className="list-row" key={t.id} style={{ alignItems: 'flex-start' }}>
            <div className="grow">
              <div className="row-between"><span className="task-id">{t.id}</span><PriorityTag p={t.priority} /></div>
              <b style={{ display: 'block', margin: '4px 0 2px' }}>{t.title}</b>
              <small className="muted">{t.assignee} · {t.dept} · due {t.due}</small>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn primary small" onClick={() => { setTaskStatus(t.id, 'done'); toast(`Approved — ${t.id} marked done`) }}><Check size={14} /> Approve</button>
                <button className="btn ghost small" onClick={() => { setTaskStatus(t.id, 'in-progress'); toast(`Sent back to ${t.assignee} for changes`) }}><RotateCcw size={14} /> Request changes</button>
              </div>
            </div>
          </div>)}
      </Card>
    </div>

    <div className="grid cols-2 mt">
      <Card title="Department capacity" sub="Open work by team — budgets not set yet"
        action={<button className="link-btn" onClick={() => go('departments')}>All departments <ArrowUpRight size={14} /></button>}>
        {departments.map(d => {
          const open = tasks.filter(t => t.dept === d.name && t.status !== 'done').length
          const team = employees.filter(e => e.dept === d.name).length
          return <div className="list-row" key={d.id}>
            <span className="dept-icon" style={{ width: 36, height: 36, borderRadius: 10, background: d.color }}><Bot size={17} /></span>
            <div className="grow">
              <div className="row-between"><b>{d.name}</b><span className="small muted">{open} open · {team} employees</span></div>
              <div style={{ margin: '7px 0 4px' }}><Progress value={0} color={d.color} /></div>
              <small className="muted">No budget or goal set yet</small>
            </div>
          </div>
        })}
      </Card>

      <Card title="On shift now" sub="Who is doing what, right this minute"
        action={<button className="link-btn" onClick={() => go('employees')}>All employees <ArrowUpRight size={14} /></button>}>
        {employees.filter(e => e.status !== 'paused').slice(0, 6).map(e => (
          <button className="list-row" key={e.id} style={{ width: '100%', textAlign: 'left' }} onClick={() => openEmployee(e)}>
            <Avatar initials={e.initials} color={e.color} status={e.status} />
            <span className="grow"><b>{e.name}</b><small className="muted" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.focus}</small></span>
            <StatusPill status={e.status} />
          </button>))}
      </Card>
    </div>

    <Card title="Latest activity" sub="Across every department" className="mt"
      action={<button className="link-btn" onClick={() => go('activity')}>View all <ArrowUpRight size={14} /></button>}>
      {activityItems.length === 0
        ? <p className="muted" style={{ padding: '14px 0' }}>No activity yet — actions you and your AI employees take will appear here.</p>
        : <div className="grid cols-2eq" style={{ gap: '0 36px' }}>
            {activityItems.slice(0, 6).map(a => <div className="list-row" key={a.id}>
              <span className="small muted" style={{ width: 92, flex: '0 0 92px', fontWeight: 650 }}>{a.time}</span>
              <p className="grow"><b>{a.actor}</b> <span className="muted">{a.action}</span> {a.target}</p>
              <span className="prio prio-low">{a.dept}</span>
            </div>)}
          </div>}
    </Card>
  </>
}
