import { useMemo, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { departments, type ActivityItem, type Employee } from '../data/mock'
import { Avatar, Card, Empty, PageHead, SearchBox } from '../components/ui'

const kinds = ['all', 'task', 'meeting', 'approval', 'report', 'system'] as const
export default function Activity({ employees, activityItems, toast }:
  { employees: Employee[]; activityItems: ActivityItem[]; toast: (m: string) => void }) {
  const [q, setQ] = useState(''); const [kind, setKind] = useState<(typeof kinds)[number]>('all')
  const [dept, setDept] = useState('all'); const [live, setLive] = useState(true)
  const filtered = useMemo(() => activityItems.filter(a =>
    (kind === 'all' || a.kind === kind) && (dept === 'all' || a.dept === dept) &&
    (a.actor + a.action + a.target).toLowerCase().includes(q.toLowerCase())), [activityItems, q, kind, dept])
  const emp = (name: string) => employees.find(e => e.name === name)

  return <>
    <PageHead eyebrow="Audit trail" title="Agent Activity" sub="Everything you and your AI employees did, in order. Nothing happens off the record.">
      <button className="btn ghost" onClick={() => { setLive(!live); toast(live ? 'Live feed paused' : 'Live feed resumed') }}>
        {live ? <><Pause size={15} /> Pause live feed</> : <><Play size={15} /> Resume live feed</>}
      </button>
    </PageHead>
    <div className="toolbar">
      <SearchBox value={q} onChange={setQ} placeholder="Search actor, action or target…" />
      <select className="input" value={dept} onChange={e => setDept(e.target.value)} aria-label="Filter by department">
        <option value="all">All departments</option>{departments.map(d => <option key={d.id}>{d.name}</option>)}
      </select>
      <div className="chips">
        {kinds.map(k => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)} style={{ textTransform: 'capitalize' }}>{k}</button>)}
      </div>
      <span className="small muted" style={{ marginLeft: 'auto' }}>{live ? '● Live' : 'Paused'} · {filtered.length} events</span>
    </div>
    <Card>
      {activityItems.length === 0
        ? <Empty title="No activity yet" sub="Assign a task, approve work or run an AI employee — every action will be recorded here." />
        : filtered.length === 0
          ? <Empty title="No activity matches" sub="Try a different search or filter."
              action={<button className="btn ghost" onClick={() => { setQ(''); setKind('all'); setDept('all') }}>Clear filters</button>} />
          : <div className="timeline">
              {filtered.map(a => { const e = emp(a.actor); return <div className="tl-item" key={a.id}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Avatar initials={e?.initials ?? (a.actor === 'You' ? 'RR' : 'SY')} color={e?.color ?? '#344054'} size={34} />
                  <div className="grow" style={{ flex: 1 }}>
                    <p><b>{a.actor}</b> <span className="muted">{a.action}</span> {a.target}</p>
                    <p className="when">{a.time} · {a.dept} · <span style={{ textTransform: 'capitalize' }}>{a.kind}</span></p>
                  </div>
                  <span className="prio prio-low">{a.kind}</span>
                </div>
              </div> })}
            </div>}
    </Card>
  </>
}
