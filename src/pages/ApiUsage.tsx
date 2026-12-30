import { useEffect, useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { money } from '../data/mock'
import { AreaChart, Card, PageHead, Progress } from '../components/ui'
import { getOpenRouterStatus } from '../lib/openrouter'

const models = [
  { name: 'Orbit Pro', use: 'Strategy, writing, analysis' },
  { name: 'Orbit Code', use: 'Engineering and data work' },
  { name: 'Orbit Core', use: 'Support, ops, routine tasks' },
  { name: 'Orbit Vision', use: 'Design and image review' },
]
export default function ApiUsage({ toast }: { toast: (m: string) => void }) {
  const [alertAt, setAlertAt] = useState(80)
  const [aiLive, setAiLive] = useState<boolean | null>(null)
  const [aiModel, setAiModel] = useState<string | undefined>(undefined)
  useEffect(() => {
    let live = true
    getOpenRouterStatus().then(st => { if (live) { setAiLive(st.state === 'connected'); setAiModel(st.model) } })
    return () => { live = false }
  }, [])
  const [providers, setProviders] = useState([
    { id: 'openrouter', name: 'OpenRouter', detail: 'Checking connection…', on: true },
    { id: 'fallback', name: 'Fallback provider', detail: 'Not connected yet', on: false },
    { id: 'image', name: 'Image generation', detail: 'Not connected yet', on: false },
  ])
  // No usage is recorded yet: every figure below is an honest zero.
  const monthCost = 0
  const cap = 2000
  const pct = 0
  const zeroWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => ({ day, cost: 0 }))

  return <>
    <PageHead eyebrow="Infrastructure" title="API Usage"
      sub={aiLive
        ? `OpenRouter is connected${aiModel ? ` (${aiModel})` : ''} on the free model. Usage recording is not switched on yet, so spend below reads $0 until agent runs start logging usage.`
        : 'OpenRouter connection not confirmed yet. No usage is recorded, so every figure below reads zero.'} />
    <div className="grid kpis">
      {[['Spend this month', money(monthCost), `of ${money(cap)} cap · ${pct}%`],
        ['Requests recorded', '0', 'usage recording not on yet'],
        ['Tokens processed', '0', 'input + output combined'],
        ['Cost per task', '$0', 'free model · nothing recorded']]
        .map(([l, v, s]) => <div className="card kpi" key={l}>
          <div className="kpi-top">{l}</div><div className="kpi-num">{v}</div><p className="kpi-delta">{s}</p></div>)}
    </div>

    <div className="grid cols-2">
      <Card title="Daily cost" sub="Last 7 days, all providers">
        <AreaChart data={zeroWeek} field="cost" format={n => '$' + n} />
        <p className="small muted" style={{ marginTop: 10 }}>No usage recorded yet.</p>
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
      <Card title="Usage by model tier" sub="Where the money goes — nothing recorded yet">
        <div className="table-wrap"><table>
          <thead><tr><th>Model</th><th>Requests</th><th>Tokens</th><th>Share</th><th>Cost</th></tr></thead>
          <tbody>{models.map(m => <tr key={m.name}>
            <td><b>{m.name}</b><small className="muted" style={{ display: 'block' }}>{m.use}</small></td>
            <td>0</td><td>0</td>
            <td style={{ minWidth: 100 }}><Progress value={0} /><small className="muted">0%</small></td>
            <td><b>$0</b></td>
          </tr>)}</tbody></table></div>
      </Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card title="Providers" sub="Connection status">
          {providers.map(p => <div className="switch-row" key={p.id}>
            <div><b>{p.name}</b><p>{p.id === 'openrouter'
              ? (aiLive === null ? 'Checking connection…' : aiLive ? `Connected · ${aiModel ?? 'free model'}` : 'Not configured on the server yet')
              : p.detail}</p></div>
            <button className={`switch ${p.on ? 'on' : ''}`} role="switch" aria-checked={p.on} aria-label={p.name}
              onClick={() => { setProviders(ps => ps.map(x => x.id === p.id ? { ...x, on: !x.on } : x)); toast(`${p.name} ${p.on ? 'disabled' : 'enabled'}`) }} />
          </div>)}
        </Card>
        <Card>
          <div style={{ display: 'flex', gap: 13 }}>
            <span className="dept-icon" style={{ background: '#067647' }}><ShieldCheck size={20} /></span>
            <div><b>Keys live on the server only</b>
              <p className="muted" style={{ marginTop: 4 }}>The OpenRouter key sits in server environment variables — never in the frontend, never in this UI, never in the repo.</p>
              <p className="small muted" style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                <KeyRound size={14} /> Key status is checked live; its value is never shown.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  </>
}
