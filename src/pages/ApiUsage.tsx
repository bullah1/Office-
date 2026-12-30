import { useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { money, usageSeries } from '../data/mock'
import { AreaChart, Card, PageHead, Progress } from '../components/ui'

const models = [
  { name: 'Orbit Pro', use: 'Strategy, writing, analysis', requests: 18420, tokens: '21.4M', cost: 842, share: 58 },
  { name: 'Orbit Code', use: 'Engineering and data work', requests: 9260, tokens: '8.9M', cost: 391, share: 27 },
  { name: 'Orbit Core', use: 'Support, ops, routine tasks', requests: 24110, tokens: '6.2M', cost: 148, share: 10 },
  { name: 'Orbit Vision', use: 'Design and image review', requests: 1180, tokens: '0.7M', cost: 71, share: 5 },
]
export default function ApiUsage({ toast }: { toast: (m: string) => void }) {
  const [alertAt, setAlertAt] = useState(80)
  const [providers, setProviders] = useState([
    { id: 'primary', name: 'Primary model provider', detail: 'All Orbit tiers · mock connection', on: true },
    { id: 'fallback', name: 'Fallback provider', detail: 'Activates if primary is unavailable', on: true },
    { id: 'image', name: 'Image generation', detail: 'Marketing and design assets', on: false },
  ])
  const monthCost = models.reduce((s, m) => s + m.cost, 0)
  const cap = 2000
  const pct = Math.round(monthCost / cap * 100)

  return <>
    <PageHead eyebrow="Infrastructure" title="API Usage" sub="What your AI workforce costs to run. Phase 1 shows structured mock usage — no live provider is connected and no real keys exist here." />
    <div className="grid kpis">
      {[['Spend this month', money(monthCost), `of ${money(cap)} cap · ${pct}%`],
        ['Requests', models.reduce((s, m) => s + m.requests, 0).toLocaleString(), 'across all model tiers'],
        ['Tokens processed', '37.2M', 'input + output combined'],
        ['Cost per task', '$4.10', 'down 9% vs last month']]
        .map(([l, v, s]) => <div className="card kpi" key={l}>
          <div className="kpi-top">{l}</div><div className="kpi-num">{v}</div><p className="kpi-delta">{s}</p></div>)}
    </div>

    <div className="grid cols-2">
      <Card title="Daily cost" sub="Last 7 days, all providers">
        <AreaChart data={usageSeries} field="cost" format={n => '$' + n} />
      </Card>
      <Card title="Budget guardrail" sub="You are alerted before spend reaches the cap">
        <div className="row-between"><span className="muted">Monthly cap</span><b>{money(cap)}</b></div>
        <div style={{ margin: '9px 0 6px' }}><Progress value={pct} color={pct >= alertAt ? '#dc6803' : undefined} /></div>
        <p className="small muted">{money(monthCost)} used · {money(cap - monthCost)} remaining · resets on the 1st</p>
        <div style={{ marginTop: 22 }}>
          <div className="row-between"><label htmlFor="alert" style={{ fontWeight: 650 }}>Alert me at</label><b>{alertAt}%</b></div>
          <input id="alert" type="range" min={50} max={100} step={5} value={alertAt}
            onChange={e => setAlertAt(Number(e.target.value))} style={{ marginTop: 10 }} />
          <p className="small muted">At {alertAt}% ({money(cap * alertAt / 100)}) you get an alert. At 100%, non-critical agents pause automatically.</p>
          <button className="btn primary small" style={{ marginTop: 14 }} onClick={() => toast(`Budget alert set at ${alertAt}% of cap`)}>Save guardrail</button>
        </div>
      </Card>
    </div>

    <div className="grid cols-2 mt">
      <Card title="Usage by model tier" sub="Where the money goes">
        <div className="table-wrap"><table>
          <thead><tr><th>Model</th><th>Requests</th><th>Tokens</th><th>Share</th><th>Cost</th></tr></thead>
          <tbody>{models.map(m => <tr key={m.name}>
            <td><b>{m.name}</b><small className="muted" style={{ display: 'block' }}>{m.use}</small></td>
            <td>{m.requests.toLocaleString()}</td><td>{m.tokens}</td>
            <td style={{ minWidth: 100 }}><Progress value={m.share} /><small className="muted">{m.share}%</small></td>
            <td><b>{money(m.cost)}</b></td>
          </tr>)}</tbody></table></div>
      </Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card title="Providers" sub="Mock connections for Phase 1">
          {providers.map(p => <div className="switch-row" key={p.id}>
            <div><b>{p.name}</b><p>{p.detail}</p></div>
            <button className={`switch ${p.on ? 'on' : ''}`} role="switch" aria-checked={p.on} aria-label={p.name}
              onClick={() => { setProviders(ps => ps.map(x => x.id === p.id ? { ...x, on: !x.on } : x)); toast(`${p.name} ${p.on ? 'disabled' : 'enabled'}`) }} />
          </div>)}
        </Card>
        <Card>
          <div style={{ display: 'flex', gap: 13 }}>
            <span className="dept-icon" style={{ background: '#067647' }}><ShieldCheck size={20} /></span>
            <div><b>No real credentials in Phase 1</b>
              <p className="muted" style={{ marginTop: 4 }}>When live providers are connected in Phase 2, keys will live in a secure vault — never in the frontend, never in this UI.</p>
              <p className="small muted" style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                <KeyRound size={14} /> Example masked key: <code>sk-orbit-••••••••4f2a</code></p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  </>
}
