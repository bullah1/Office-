import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { departments, type Employee, type Task } from '../data/mock'
import { AreaChart, Avatar, Card, Donut, PageHead, Progress } from '../components/ui'

const ranges = ['7 days', '30 days', '90 days'] as const
type Range = (typeof ranges)[number]

export default function Reports({ employees, tasks, toast }: { employees: Employee[]; tasks: Task[]; toast: (m: string) => void }) {
  const [range, setRange] = useState<Range>('7 days')
  // Real task counts only. No dated history, spend or quality source exists
  // yet, so those read zero / not-recorded instead of invented series.
  const done = tasks.filter(t => t.status === 'done').length
  const open = tasks.filter(t => t.status !== 'done').length
  const inReview = tasks.filter(t => t.status === 'review').length
  const completion = tasks.length ? Math.round(done / tasks.length * 100) : 0
  const zeroWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => ({ day, cost: 0 }))
  const top = useMemo(() => [...employees]
    .map(e => ({ e, doneCount: tasks.filter(t => t.assignee === e.name && t.status === 'done').length }))
    .sort((a, b) => b.doneCount - a.doneCount).slice(0, 5), [employees, tasks])

  const exportCsv = () => {
    const rows = [['Department', 'Lead', 'Employees', 'Open tasks', 'Done tasks', 'Budget', 'Spent'],
      ...departments.map(d => [d.name, d.lead,
        employees.filter(e => e.dept === d.name).length,
        tasks.filter(t => t.dept === d.name && t.status !== 'done').length,
        tasks.filter(t => t.dept === d.name && t.status === 'done').length,
        d.budget, d.spent]),
      [],
      ['Task', 'Title', 'Department', 'Assignee', 'Status', 'Priority', 'Due'],
      ...tasks.map(t => [t.id, t.title, t.dept, t.assignee, t.status, t.priority, t.due])]
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'orbit-report.csv'; a.click()
    URL.revokeObjectURL(url); toast('Report exported as CSV')
  }

  return <>
    <PageHead eyebrow="Insights" title="Reports & Analytics" sub="Real numbers from your office. Until Meta, Shopify and CRM are connected, spend and quality are not recorded — they show as zero, not estimates.">
      <div className="seg" role="group" aria-label="Date range">
        {ranges.map(r => <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>)}
      </div>
      <button className="btn primary" onClick={exportCsv}><Download size={15} /> Export CSV</button>
    </PageHead>

    <div className="grid kpis">
      {[['Tasks completed', done.toLocaleString(), `of ${tasks.length} tasks in the office`],
        ['AI spend recorded', '$0', 'usage tracking not recording yet'],
        ['Open tasks', open.toLocaleString(), `${inReview} awaiting your review`],
        ['Completion', completion + '%', tasks.length ? 'done share of all tasks' : 'no tasks yet']]
        .map(([l, v, s]) => <div className="card kpi" key={l}>
          <div className="kpi-top">{l}</div><div className="kpi-num">{v}</div><p className="kpi-delta">{s}</p></div>)}
    </div>

    <div className="grid cols-2">
      <Card title="Daily AI spend" sub={`Model cost per day · last ${range} view`}>
        <AreaChart data={zeroWeek} field="cost" format={n => '$' + n} />
        <p className="small muted" style={{ marginTop: 10 }}>No usage recorded yet — OpenRouter is connected on the free model; per-run usage recording comes with the agent harness reports.</p>
      </Card>
      <Card title="Company health" sub="Only what can be measured today">
        <div style={{ display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: 12, padding: '6px 0' }}>
          <Donut value={0} label="Quality" sub="no reviews" />
          <Donut value={completion} label="Completion" sub="tasks done" color="#067647" />
          <Donut value={0} label="Budget used" sub="no budget set" color="#b54708" />
        </div>
      </Card>
    </div>

    <div className="grid cols-2 mt">
      <Card title="Department scorecard" sub="Team size and real task counts — budgets not set yet">
        <div className="table-wrap"><table>
          <thead><tr><th>Department</th><th>Lead</th><th>Budget used</th><th>Open</th><th>Done</th></tr></thead>
          <tbody>{departments.map(d => <tr key={d.id}>
            <td><b>{d.name}</b></td><td>{d.lead}</td>
            <td style={{ minWidth: 130 }}><Progress value={0} color={d.color} />
              <small className="muted">$0 / no budget set</small></td>
            <td><b>{tasks.filter(t => t.dept === d.name && t.status !== 'done').length}</b></td>
            <td><b>{tasks.filter(t => t.dept === d.name && t.status === 'done').length}</b></td>
          </tr>)}</tbody></table></div>
      </Card>
      <Card title="Top performers" sub="Most tasks completed in the office">
        {top.map(({ e, doneCount }, i) => <div className="list-row" key={e.id}>
          <span className="small muted" style={{ width: 20, fontWeight: 750 }}>{i + 1}</span>
          <Avatar initials={e.initials} color={e.color} size={36} status={e.status} />
          <div className="grow"><b>{e.name}</b><small className="muted" style={{ display: 'block' }}>{e.role} · {e.dept}</small></div>
          <div style={{ textAlign: 'right' }}><b>{doneCount}</b><small className="muted" style={{ display: 'block' }}>tasks done</small></div>
        </div>)}
        <p className="small muted" style={{ marginTop: 14 }}>
          {tasks.length === 0
            ? 'No tasks yet — rankings appear once real work is assigned and completed.'
            : `${done} of ${tasks.length} tasks completed so far.`}
        </p>
      </Card>
    </div>
  </>
}
