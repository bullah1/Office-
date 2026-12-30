import { useMemo, useState } from 'react'
import { LayoutGrid, List, Pause, Play, Plus, X } from 'lucide-react'
import { departments, money, statusLabel, type Employee, type EmpStatus, type Task } from '../data/mock'
import { Avatar, Card, Empty, PageHead, Progress, SearchBox, StatusPill } from '../components/ui'

interface Props {
  employees: Employee[]; tasks: Task[]; togglePause: (id: string) => void
  addEmployee: (e: Employee) => void; toast: (m: string) => void; openEmployee: (e: Employee) => void
}
const statuses: ('all' | EmpStatus)[] = ['all', 'working', 'meeting', 'idle', 'paused']

export default function Employees({ employees, togglePause, addEmployee, toast, openEmployee }: Props) {
  const [q, setQ] = useState(''); const [dept, setDept] = useState('all'); const [status, setStatus] = useState<'all' | EmpStatus>('all')
  const [view, setView] = useState<'grid' | 'list'>('grid'); const [hire, setHire] = useState(false)
  const [form, setForm] = useState({ name: '', role: '', dept: 'Engineering', model: 'Orbit Pro' })

  const filtered = useMemo(() => employees.filter(e =>
    (dept === 'all' || e.dept === dept) && (status === 'all' || e.status === status) &&
    (e.name + e.role + e.dept + e.skills.join(' ')).toLowerCase().includes(q.toLowerCase())), [employees, q, dept, status])

  const submitHire = () => {
    if (!form.name.trim() || !form.role.trim()) { toast('Give your new employee a name and a role'); return }
    const initials = form.name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
    addEmployee({
      id: 'emp-' + Date.now(), name: form.name.trim(), role: form.role.trim(), dept: form.dept, status: 'idle',
      model: form.model, initials, color: '#1d4ed8', load: 0, quality: 100, doneWeek: 0, costWeek: 0,
      focus: 'Just hired — awaiting first assignment', skills: ['Onboarding'], autonomy: 'Founder approval for all actions',
      joined: 'Today', manager: 'Aria Vale',
    })
    setHire(false); setForm({ name: '', role: '', dept: 'Engineering', model: 'Orbit Pro' })
    toast(`${form.name.trim()} joined ${form.dept}`)
  }

  return <>
    <PageHead eyebrow="People" title="AI Employees" sub={`${employees.length} AI employees across ${departments.length} departments. Click anyone to open their profile, current work and permissions.`}>
      <button className="btn primary" onClick={() => setHire(true)}><Plus size={16} /> Hire AI employee</button>
    </PageHead>

    <div className="toolbar">
      <SearchBox value={q} onChange={setQ} placeholder="Search name, role or skill…" />
      <select className="input" value={dept} onChange={e => setDept(e.target.value)} aria-label="Filter by department">
        <option value="all">All departments</option>{departments.map(d => <option key={d.id}>{d.name}</option>)}
      </select>
      <div className="chips">
        {statuses.map(s => <button key={s} className={`chip ${status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>
          {s === 'all' ? 'All' : statusLabel[s]}{s !== 'all' && ` · ${employees.filter(e => e.status === s).length}`}
        </button>)}
      </div>
      <div className="seg" style={{ marginLeft: 'auto' }} role="group" aria-label="View mode">
        <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} aria-label="Grid view"><LayoutGrid size={15} /></button>
        <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-label="List view"><List size={15} /></button>
      </div>
    </div>

    {filtered.length === 0
      ? <Card><Empty title="No employees match" sub="Try a different search, department or status."
          action={<button className="btn ghost" onClick={() => { setQ(''); setDept('all'); setStatus('all') }}>Clear filters</button>} /></Card>
      : view === 'grid'
        ? <div className="grid emp-grid">{filtered.map(e => (
            <article className="card emp-card" key={e.id}>
              <button onClick={() => openEmployee(e)} style={{ textAlign: 'left', width: '100%' }} aria-label={`Open profile of ${e.name}`}>
                <div className="emp-top">
                  <Avatar initials={e.initials} color={e.color} size={48} status={e.status} />
                  <span><b>{e.name}</b><small>{e.role} · {e.dept}</small></span>
                  <StatusPill status={e.status} />
                </div>
                <p className="emp-focus">{e.focus}</p>
                <div className="emp-meta">
                  <div><small>Done / wk</small><b>{e.doneWeek}</b></div>
                  <div><small>Quality</small><b>{e.quality}%</b></div>
                  <div><small>Cost / wk</small><b>{money(e.costWeek)}</b></div>
                </div>
              </button>
              <div className="load-row">
                <span>Load {e.load}%</span><Progress value={e.load} color={e.load > 85 ? '#dc6803' : undefined} />
                <button className="btn ghost small" onClick={() => { togglePause(e.id); toast(e.status === 'paused' ? `${e.name} resumed` : `${e.name} paused`) }}>
                  {e.status === 'paused' ? <><Play size={13} /> Resume</> : <><Pause size={13} /> Pause</>}
                </button>
              </div>
            </article>))}
          </div>
        : <Card><div className="table-wrap"><table>
            <thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>Load</th><th>Done / wk</th><th>Quality</th><th>Cost / wk</th><th /></tr></thead>
            <tbody>{filtered.map(e => <tr key={e.id}>
              <td><button onClick={() => openEmployee(e)} style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left' }}>
                <Avatar initials={e.initials} color={e.color} size={34} status={e.status} /><span><b>{e.name}</b><small className="muted" style={{ display: 'block' }}>{e.role}</small></span></button></td>
              <td>{e.dept}</td><td><StatusPill status={e.status} /></td>
              <td style={{ minWidth: 110 }}><Progress value={e.load} /></td>
              <td>{e.doneWeek}</td><td>{e.quality}%</td><td>{money(e.costWeek)}</td>
              <td><button className="btn ghost small" onClick={() => { togglePause(e.id); toast(e.status === 'paused' ? `${e.name} resumed` : `${e.name} paused`) }}>
                {e.status === 'paused' ? 'Resume' : 'Pause'}</button></td>
            </tr>)}</tbody></table></div></Card>}

    {hire && <div className="overlay center" onClick={() => setHire(false)}>
      <div className="modal" onClick={ev => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="Hire AI employee">
        <div className="drawer-head"><div><h3 style={{ fontSize: 19 }}>Hire an AI employee</h3>
          <p className="muted small">They join immediately with founder-approval permissions. Phase 1 mock — no model is provisioned.</p></div>
          <button className="icon-btn" onClick={() => setHire(false)} aria-label="Close"><X size={17} /></button></div>
        <div className="form-grid">
          <div className="field"><label htmlFor="hn">Name</label><input id="hn" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Jordan Lee" /></div>
          <div className="field"><label htmlFor="hr">Role</label><input id="hr" className="input" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} placeholder="e.g. QA Engineer" /></div>
          <div className="field"><label htmlFor="hd">Department</label>
            <select id="hd" className="input" value={form.dept} onChange={e => setForm({ ...form, dept: e.target.value })}>{departments.map(d => <option key={d.id}>{d.name}</option>)}</select></div>
          <div className="field"><label htmlFor="hm">Model tier</label>
            <select id="hm" className="input" value={form.model} onChange={e => setForm({ ...form, model: e.target.value })}>
              <option>Orbit Core</option><option>Orbit Pro</option><option>Orbit Code</option><option>Orbit Vision</option></select></div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 22 }}>
          <button className="btn ghost" onClick={() => setHire(false)}>Cancel</button>
          <button className="btn primary" onClick={submitHire}>Hire employee</button>
        </div>
      </div>
    </div>}
  </>
}
