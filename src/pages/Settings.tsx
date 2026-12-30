import { useEffect, useState } from 'react'
import { Building2, RotateCcw, Save } from 'lucide-react'
import { Card, PageHead } from '../components/ui'

interface SettingsState {
  office: string; founder: string; timezone: string; currency: string; workStart: string; workEnd: string
  digest: boolean; approvals: boolean; budgetAlerts: boolean; weekend: boolean; autoAssign: boolean
  approvalLimit: string
}
const defaults: SettingsState = {
  office: 'ORBIT AI OFFICE', founder: 'Rabibullah Rakib', timezone: 'Asia/Dhaka', currency: 'USD',
  workStart: '09:00', workEnd: '18:00', digest: true, approvals: true, budgetAlerts: true,
  weekend: false, autoAssign: true, approvalLimit: '500',
}
const KEY = 'orbit-office-settings'

export default function Settings({ toast }: { toast: (m: string) => void }) {
  const [s, setS] = useState<SettingsState>(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return defaults }
  })
  const [dirty, setDirty] = useState(false)
  const set = <K extends keyof SettingsState>(k: K, v: SettingsState[K]) => { setS(prev => ({ ...prev, [k]: v })); setDirty(true) }
  useEffect(() => { /* settings load once from localStorage */ }, [])

  const save = () => { localStorage.setItem(KEY, JSON.stringify(s)); setDirty(false); toast('Office settings saved') }
  const reset = () => { setS(defaults); localStorage.removeItem(KEY); setDirty(false); toast('Settings reset to defaults') }

  const toggles: { key: 'digest' | 'approvals' | 'budgetAlerts' | 'weekend' | 'autoAssign'; title: string; sub: string }[] = [
    { key: 'digest', title: 'Monday founder digest', sub: 'KPIs, blockers and decisions needed — every Monday at 08:00 your time.' },
    { key: 'approvals', title: 'Require approval above limit', sub: 'Any spend or external send above the approval limit waits for you.' },
    { key: 'budgetAlerts', title: 'Budget alerts', sub: 'Warn before a department or the API cap runs out.' },
    { key: 'weekend', title: 'Weekend shifts', sub: 'Keep a reduced crew working Saturday and Sunday.' },
    { key: 'autoAssign', title: 'Auto-assign new tasks', sub: 'Route incoming tasks to the least-loaded qualified employee.' },
  ]

  return <>
    <PageHead eyebrow="Configuration" title="Office Settings" sub="How your AI company runs. Changes save to this browser in Phase 1 and apply across the workspace.">
      <button className="btn ghost" onClick={reset}><RotateCcw size={15} /> Reset defaults</button>
      <button className="btn primary" onClick={save} disabled={!dirty}><Save size={15} /> {dirty ? 'Save changes' : 'Saved'}</button>
    </PageHead>

    <div className="grid cols-2">
      <Card title="Office profile" sub="Shown in briefings, reports and the meeting room">
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 20 }}>
          <span className="dept-icon" style={{ width: 52, height: 52, borderRadius: 14, background: 'linear-gradient(145deg,#2e6bf0,#123a8f)' }}><Building2 size={24} /></span>
          <div><b style={{ fontSize: 16 }}>{s.office || 'Your office'}</b>
            <p className="muted small">Founded by {s.founder || 'you'} · {s.timezone}</p></div>
        </div>
        <div className="form-grid">
          <div className="field"><label htmlFor="office">Office name</label>
            <input id="office" className="input" value={s.office} onChange={e => set('office', e.target.value)} /></div>
          <div className="field"><label htmlFor="founder">Founder name</label>
            <input id="founder" className="input" value={s.founder} onChange={e => set('founder', e.target.value)} /></div>
          <div className="field"><label htmlFor="tz">Timezone</label>
            <select id="tz" className="input" value={s.timezone} onChange={e => set('timezone', e.target.value)}>
              <option>Asia/Dhaka</option><option>Asia/Kolkata</option><option>Europe/London</option><option>America/New_York</option><option>UTC</option></select></div>
          <div className="field"><label htmlFor="cur">Currency</label>
            <select id="cur" className="input" value={s.currency} onChange={e => set('currency', e.target.value)}>
              <option>USD</option><option>BDT</option><option>EUR</option><option>GBP</option></select></div>
          <div className="field"><label htmlFor="ws">Workday starts</label>
            <input id="ws" type="time" className="input" value={s.workStart} onChange={e => set('workStart', e.target.value)} /></div>
          <div className="field"><label htmlFor="we">Workday ends</label>
            <input id="we" type="time" className="input" value={s.workEnd} onChange={e => set('workEnd', e.target.value)} /></div>
          <div className="field full"><label htmlFor="limit">Founder approval limit (USD)</label>
            <input id="limit" type="number" min={0} step={50} className="input" value={s.approvalLimit} onChange={e => set('approvalLimit', e.target.value)} />
            <small>Agents act autonomously below this amount. Above it, work pauses for your approval.</small></div>
        </div>
      </Card>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card title="Operating rules" sub="Guardrails for autonomous work">
          {toggles.map(t => <div className="switch-row" key={t.key}>
            <div><b>{t.title}</b><p>{t.sub}</p></div>
            <button className={`switch ${s[t.key] ? 'on' : ''}`} role="switch" aria-checked={s[t.key]} aria-label={t.title}
              onClick={() => set(t.key, !s[t.key])} />
          </div>)}
        </Card>
        <Card title="Your plan" sub="Phase 1 frontend foundation">
          <div className="kv" style={{ margin: 0 }}>
            <div><small>Plan</small><b>Founder — Phase 1</b></div>
            <div><small>AI employees</small><b>Up to 25</b></div>
            <div><small>Data</small><b>Structured mock data</b></div>
            <div><small>Live APIs</small><b>Not connected yet</b></div>
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>Phase 2 connects real model providers, persistent storage and authentication. Nothing here sends data anywhere.</p>
        </Card>
      </div>
    </div>
  </>
}
