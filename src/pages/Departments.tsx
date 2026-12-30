import { useState } from 'react'
import { ArrowUpRight, Building2, ChevronDown, Code2, Crown, Megaphone, Microscope, Settings2, TrendingUp } from 'lucide-react'
import { departments, money, type Employee, type PageId, type Task } from '../data/mock'
import { Avatar, Card, PageHead, Progress, StatusPill } from '../components/ui'

const icons: Record<string, typeof Crown> = { exec: Crown, eng: Code2, mkt: Megaphone, sales: TrendingUp, ops: Settings2, research: Microscope }

interface Props { employees: Employee[]; tasks: Task[]; go: (p: PageId) => void; openEmployee: (e: Employee) => void }

export default function Departments({ employees, tasks, go, openEmployee }: Props) {
  const [open, setOpen] = useState<string | null>('eng')
  return <>
    <PageHead eyebrow="Organisation" title="Departments" sub="Six departments, each with a lead, a monthly budget and one goal that matters this quarter." />
    <div className="grid cols-3">
      {departments.map(d => {
        const team = employees.filter(e => e.dept === d.name)
        const openTasks = tasks.filter(t => t.dept === d.name && t.status !== 'done').length
        const Icon = icons[d.id] ?? Building2
        const expanded = open === d.id
        return <article className="card dept-card" key={d.id}>
          <div className="dept-head">
            <span className="dept-icon" style={{ background: d.color }}><Icon size={20} /></span>
            <span><b>{d.name}</b><small>Led by {d.lead} · {team.length} employees</small></span>
          </div>
          <p className="muted" style={{ minHeight: 44 }}>{d.mission}</p>
          <div className="dept-stats">
            <div><small>Open tasks</small><b>{openTasks}</b></div>
            <div><small>{d.kpi}</small><b>{d.kpiValue}</b></div>
            <div><small>Budget left</small><b>{money(d.budget - d.spent)}</b></div>
          </div>
          <div className="row-between small"><span className="muted">Monthly budget</span><b>{money(d.spent)} / {money(d.budget)}</b></div>
          <div style={{ margin: '7px 0 14px' }}><Progress value={d.spent / d.budget * 100} color={d.color} /></div>
          <div className="row-between small"><span className="muted">{d.goal}</span><b>{d.goalPct}%</b></div>
          <div style={{ margin: '7px 0 16px' }}><Progress value={d.goalPct} color="#12b76a" /></div>
          <div className="row-between">
            <span className="avatar-stack">{team.slice(0, 5).map(e => <Avatar key={e.id} initials={e.initials} color={e.color} size={30} />)}</span>
            <button className="link-btn" onClick={() => setOpen(expanded ? null : d.id)} aria-expanded={expanded}>
              {expanded ? 'Hide team' : 'View team'} <ChevronDown size={15} style={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
            </button>
          </div>
          {expanded && <div style={{ marginTop: 14, borderTop: '1px solid var(--line-2)', paddingTop: 6 }}>
            {team.length === 0 && <p className="muted small" style={{ padding: '10px 0' }}>No employees yet — hire from the Employees page.</p>}
            {team.map(e => <button className="list-row" key={e.id} style={{ width: '100%', textAlign: 'left' }} onClick={() => openEmployee(e)}>
              <Avatar initials={e.initials} color={e.color} size={34} status={e.status} />
              <span className="grow"><b>{e.name}</b><small className="muted" style={{ display: 'block' }}>{e.role}</small></span>
              <StatusPill status={e.status} />
            </button>)}
            <button className="link-btn" style={{ marginTop: 10 }} onClick={() => go('tasks')}>See {d.name} tasks <ArrowUpRight size={14} /></button>
          </div>}
        </article>
      })}
    </div>
    <Card title="How departments work" sub="Every department runs on the same operating rules" className="mt">
      <div className="grid cols-3">
        {[['One lead, clear ownership', 'The department lead assigns work, reviews output and escalates only decisions above their approval limit.'],
          ['Budget with a hard ceiling', 'Spend is tracked against the monthly budget in real time. At 90%, the founder is alerted before anything pauses.'],
          ['One quarterly goal', 'Each department carries a single measurable goal. Progress shows on this page and in the Monday founder digest.']]
          .map(([t, s]) => <div key={t}><b>{t}</b><p className="muted" style={{ marginTop: 5 }}>{s}</p></div>)}
      </div>
    </Card>
  </>
}
