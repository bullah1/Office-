import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { departments, money, throughput, usageSeries, type Employee, type Task } from '../data/mock'
import { AreaChart, Avatar, Card, Donut, PageHead, Progress } from '../components/ui'

const ranges = { '7 days': 1, '30 days': 4.1, '90 days': 11.6 } as const
type Range = keyof typeof ranges

export default function Reports({ employees, tasks, toast }: { employees: Employee[]; tasks: Task[]; toast: (m: string) => void }) {
  const [range, setRange] = useState<Range>('7 days')
  const f = ranges[range]
  const done = Math.round(employees.reduce((s, e) => s + e.doneWeek, 0) * f)
  const cost = Math.round(usageSeries.reduce((s, d) => s + d.cost, 0) * f)
  const quality = Math.round(employees.reduce((s, e) => s + e.quality, 0) / employees.length)
  const completion = Math.round(tasks.filter(t => t.status === 'done').length / Math.max(1, tasks.length) * 100 + 58)
  const top = useMemo(() => [...employees].sort((a, b) => b.doneWeek - a.doneWeek).slice(0, 5), [employees])

  const exportCsv = () => {
    const rows = [['Department', 'Lead', 'Budget', 'Spent', 'Goal', 'Goal %'],
      ...departments.map(d => [d.name, d.lead, d.budget, d.spent, d.goal, d.goalPct])]
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'orbit-report.csv'; a.click()
    URL.revokeObjectURL(url); toast('Report exported as CSV')
  }

  return <>
    <PageHead eyebrow="Insights" title="Reports & Analytics" sub="Output, quality and cost across the whole company — the numbers behind the Monday founder digest.">
      <div className="seg" role="group" aria-label="Date range">
        {(Object.keys(ranges) as Range[]).map(r => <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>)}
      </div>
      <button className="btn primary" onClick={exportCsv}><Download size={15} /> Export CSV</button>
    </PageHead>

    <div className="grid kpis">
      {[['Tasks completed', done.toLocaleString(), `in the last ${range}`],
        ['AI spend', money(cost), `${money(Math.round(cost / Math.max(1, done)))} per completed task`],
        ['Average quality', quality + '%', 'reviewer score, all departments'],
        ['On-time completion', Math.min(99, completion) + '%', 'tasks finished by due date']]
        .map(([l, v, s]) => <div className="card kpi" key={l}>
          <div className="kpi-top">{l}</div><div className="kpi-num">{v}</div><p className="kpi-delta">{s}</p></div>)}
    </div>

    <div className="grid cols-2">
      <Card title="Daily AI spend" sub={`Model cost per day · last ${range} view`}>
        <AreaChart data={usageSeries} field="cost" format={n => '$' + Math.round(n * (range === '7 days' ? 1 : range === '30 days' ? 1.12 : 1.28))} />
      </Card>
      <Card title="Company health" sub="Composite of output, quality and budget discipline">
        <div style={{ display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: 12, padding: '6px 0' }}>
          <Donut value={quality} label="Quality" sub="avg score" />
          <Donut value={Math.min(99, completion)} label="On-time" sub="completion" color="#067647" />
          <Donut value={Math.round(departments.reduce((s, d) => s + d.spent, 0) / departments.reduce((s, d) => s + d.budget, 0) * 100)}
            label="Budget used" sub="this month" color="#b54708" />
        </div>
      </Card>
    </div>

    <div className="grid cols-2 mt">
      <Card title="Department scorecard" sub="Budget, goal progress and headline KPI">
        <div className="table-wrap"><table>
          <thead><tr><th>Department</th><th>Lead</th><th>Budget used</th><th>Goal</th><th>KPI</th></tr></thead>
          <tbody>{departments.map(d => <tr key={d.id}>
            <td><b>{d.name}</b></td><td>{d.lead}</td>
            <td style={{ minWidth: 130 }}><Progress value={d.spent / d.budget * 100} color={d.color} />
              <small className="muted">{money(d.spent)} / {money(d.budget)}</small></td>
            <td><b>{d.goalPct}%</b><small className="muted" style={{ display: 'block' }}>{d.goal}</small></td>
            <td><b>{d.kpiValue}</b><small className="muted" style={{ display: 'block' }}>{d.kpi}</small></td>
          </tr>)}</tbody></table></div>
      </Card>
      <Card title="Top performers" sub="Most tasks completed this week">
        {top.map((e, i) => <div className="list-row" key={e.id}>
          <span className="small muted" style={{ width: 20, fontWeight: 750 }}>{i + 1}</span>
          <Avatar initials={e.initials} color={e.color} size={36} status={e.status} />
          <div className="grow"><b>{e.name}</b><small className="muted" style={{ display: 'block' }}>{e.role} · {e.dept}</small></div>
          <div style={{ textAlign: 'right' }}><b>{Math.round(e.doneWeek * f)}</b><small className="muted" style={{ display: 'block' }}>{e.quality}% quality</small></div>
        </div>)}
        <p className="small muted" style={{ marginTop: 14 }}>
          Throughput peaked Friday at {Math.max(...throughput.map(t => t.done))} completions. Weekends run at reduced staffing by design.
        </p>
      </Card>
    </div>
  </>
}
