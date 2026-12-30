import { useEffect, useState } from 'react'
import { AlertCircle, Building2, CheckCircle2, KeyRound, Loader2, PlugZap, RotateCcw, Save } from 'lucide-react'
import { getOpenRouterStatus, sendOpenRouterChat, type OpenRouterStatus } from '../lib/openrouter'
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
  const [orStatus, setOrStatus] = useState<OpenRouterStatus | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)
  useEffect(() => { let live = true; getOpenRouterStatus().then(st => { if (live) setOrStatus(st) }); return () => { live = false } }, [])
  const testConnection = async () => {
    if (!orStatus || orStatus.state !== 'connected') {
      setTestResult(orStatus?.state === 'unavailable'
        ? 'Server function unavailable here — this preview cannot reach /api/chat. Deploy (or run a local server) and add the key, then test again.'
        : 'Not configured yet — add OPENROUTER_API_KEY to the server environment first, then test again.')
      return
    }
    setTesting(true); setTestResult(null)
    const r = await sendOpenRouterChat([{ role: 'user', content: 'Reply with exactly: ORBIT connected.' }], 'Aria Vale')
    setTesting(false)
    setTestResult(r.ok ? `Connected — ${r.model ?? 'free model'} replied: “${r.reply}”` : `Test failed: ${r.error}`)
    if (r.ok) toast('OpenRouter connection works')
  }
  const orLabel = orStatus === null ? 'Checking…' : orStatus.state === 'connected' ? 'Connected' : orStatus.state === 'not-configured' ? 'Not configured yet' : 'Local preview — server unavailable'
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
            <div><small>Live APIs</small><b>{orStatus?.state === 'connected' ? 'OpenRouter connected' : 'OpenRouter ready — key pending'}</b></div>
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>OpenRouter is wired through a server-side proxy with a free model by default. Persistent storage and authentication come in Phase 2.</p>
        </Card>
      </div>
    </div>

    <Card title="OpenRouter connection" sub="Real AI replies for the Meeting Room — key stays on the server, never in the browser or repo" className="mt">
      <div className="or-status">
        <span className={`pill ${orStatus?.state === 'connected' ? 'pill-working' : orStatus?.state === 'not-configured' ? 'pill-meeting' : 'pill-idle'}`}>
          {orStatus === null ? <Loader2 size={13} className="spin" /> : orStatus.state === 'connected' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
          {orLabel}
        </span>
        <span className="small muted">Model: <span className="code-chip">{orStatus?.model ?? 'openrouter/free'}</span> — free models only, safe with a $0 balance. The server chooses the model; the browser cannot switch to a paid one.</span>
        <button className="btn ghost small" onClick={testConnection} disabled={testing}>
          {testing ? <Loader2 size={14} className="spin" /> : <PlugZap size={14} />} Test connection
        </button>
      </div>
      {testResult && <p className="or-test-result" role="status">{testResult}</p>}
      <ol className="or-steps">
        <li><KeyRound size={15} /><span>At <b>openrouter.ai/keys</b>, create a <b>separate</b> key named <span className="code-chip">orbit-office</span> and set a credit limit on it.</span></li>
        <li><PlugZap size={15} /><span>Add it as <span className="code-chip">OPENROUTER_API_KEY</span> in <b>Vercel → Project → Settings → Environment Variables</b> (for local dev, put it in <span className="code-chip">.env.local</span> and run a local server — the static preview has no server function).</span></li>
        <li><AlertCircle size={15} /><span>Never paste the key in chat, code or this public repo. Optional: <span className="code-chip">OPENROUTER_MODEL</span> overrides the model server-side; leave it as <span className="code-chip">openrouter/free</span> to stay free.</span></li>
      </ol>
    </Card>
  </>
}
