import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Building2, CheckCircle2, Database, KeyRound, Loader2, Megaphone, MessageCircle, PlugZap, RotateCcw, Save, ShoppingBag } from 'lucide-react'
import { getOpenRouterStatus, sendOpenRouterChat, type OpenRouterStatus } from '../lib/openrouter'
import { Card, PageHead } from '../components/ui'
import { getSession, isSupabaseConfigured, logActivity, markTaskDoneOnce } from '../lib/supabase'
import { fetchMetaInsights, getMetaStatus, type MetaInsights, type MetaState } from '../lib/meta'
import { fetchFbWebhookStatus } from '../lib/automation'
import { fetchShopifySummary, getShopifyStatus, previewShopifySeoFix, runShopifySeoAudit, type ShopifyAudit, type ShopifySeoFixPreview, type ShopifyState, type ShopifySummary } from '../lib/shopify'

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
  const [metaState, setMetaState] = useState<MetaState | null>(null)
  const [metaInsights, setMetaInsights] = useState<MetaInsights | null>(null)
  const [metaBusy, setMetaBusy] = useState(false)
  const [metaError, setMetaError] = useState<string | null>(null)
  useEffect(() => { let live = true; getMetaStatus().then(st => { if (live) setMetaState(st) }); return () => { live = false } }, [])
  const loadMeta = async () => {
    setMetaBusy(true); setMetaError(null)
    const r = await fetchMetaInsights('last_7d')
    setMetaBusy(false)
    if (r.ok && r.insights) setMetaInsights(r.insights)
    else setMetaError(r.error ?? 'Meta insights request failed.')
  }
  const [shopState, setShopState] = useState<ShopifyState | null>(null)
  const [shopSummary, setShopSummary] = useState<ShopifySummary | null>(null)
  const [shopAudit, setShopAudit] = useState<ShopifyAudit | null>(null)
  const [shopPreview, setShopPreview] = useState<ShopifySeoFixPreview | null>(null)
  const [shopPreviewBusy, setShopPreviewBusy] = useState(false)
  const [shopBusy, setShopBusy] = useState(false)
  const [shopError, setShopError] = useState<string | null>(null)
  const shopAutoRan = useRef(false)
  const runAudit = async (silent = false) => {
    setShopBusy(true); setShopError(null)
    const [sum, audit] = await Promise.all([fetchShopifySummary(), runShopifySeoAudit(1000)])
    setShopBusy(false)
    if (sum.ok && sum.summary) setShopSummary(sum.summary)
    if (audit.ok && audit.audit) {
      setShopAudit(audit.audit)
      if (!silent) {
        toast(`SEO audit done — ${audit.audit.audited} products checked`)
        if (isSupabaseConfigured() && getSession()) {
          const c0 = audit.audit.counts
          logActivity({ actor: 'Diego Fuentes', action: 'ran Shopify SEO audit —',
            target: `${audit.audit.audited} products, ${c0.withIssues} with issues, missing title ${c0.missingSeoTitle}, missing meta ${c0.missingMetaDescription}`,
            kind: 'report', dept: 'Marketing' }).catch(() => { /* activity log is best-effort */ })
        }
      }
      // Batch 1 verified complete by live audit: close its office task once.
      const c = audit.audit.counts
      if (c.missingSeoTitle === 0 && c.missingMetaDescription === 0 && isSupabaseConfigured() && getSession()) {
        markTaskDoneOnce('seo-batch-1', {
          actor: 'Diego Fuentes', action: 'completed Batch 1 SEO title/meta fix',
          target: `Missing SEO title 80 → 0, missing meta 62 → 0 (${audit.audit.audited} products audited)`,
          kind: 'task', dept: 'Marketing', taskId: 'seo-batch-1',
        }).then(done => { if (done) toast('Batch 1 task marked done in your office') }).catch(() => { /* task sync retried next visit */ })
      }
    }
    else if (!silent) setShopError(audit.error ?? sum.error ?? 'Shopify SEO audit failed.')
  }
  useEffect(() => {
    let live = true
    getShopifyStatus().then(st => {
      if (!live) return
      setShopState(st)
      if (st === 'connected' && !shopAutoRan.current) { shopAutoRan.current = true; void runAudit(true) }
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const runPreview = async () => {
    setShopPreviewBusy(true); setShopError(null)
    const r = await previewShopifySeoFix()
    setShopPreviewBusy(false)
    if (r.ok && r.preview) {
      setShopPreview(r.preview); toast(`SEO fix preview ready — ${r.preview.counts.products} products`)
      if (isSupabaseConfigured() && getSession()) {
        logActivity({ actor: 'Diego Fuentes', action: 'prepared SEO fix preview —',
          target: `${r.preview.counts.products} products (${r.preview.counts.proposedTitles} titles, ${r.preview.counts.proposedMetas} metas) awaiting founder approval`,
          kind: 'report', dept: 'Marketing' }).catch(() => { /* activity log is best-effort */ })
      }
    }
    else setShopError(r.error ?? 'Shopify SEO fix preview failed.')
  }
  const [fbWebhook, setFbWebhook] = useState<boolean | null>(null)
  useEffect(() => { let live = true; fetchFbWebhookStatus().then(v => { if (live) setFbWebhook(v) }); return () => { live = false } }, [])
  const sbConfigured = isSupabaseConfigured()
  const sbSession = sbConfigured ? getSession() : null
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
    <PageHead eyebrow="Configuration" title="Office Settings" sub="How your AI company runs, and which services are connected.">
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
        <Card title="Your plan" sub="Phase 2 — database, agent harness, integrations">
          <div className="kv" style={{ margin: 0 }}>
            <div><small>Plan</small><b>Founder — Phase 2</b></div>
            <div><small>AI employees</small><b>Up to 25</b></div>
            <div><small>Data</small><b>{sbConfigured ? 'Supabase database' : 'Demo data (no database yet)'}</b></div>
            <div><small>Live APIs</small><b>{orStatus?.state === 'connected' ? 'OpenRouter connected' : 'OpenRouter ready — key pending'}</b></div>
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>OpenRouter runs the agent harness through a server-side proxy (free model by default). Supabase adds persistent data + founder login; Meta Ads is read-only until you approve more.</p>
        </Card>
      </div>
    </div>

    <Card title="Integrations" sub="Connected services — secrets stay in server environment variables, never in the browser or repo" className="mt">
      <div className="integration-row">
        <span className="dept-icon" style={{ background: '#1d4ed8' }}><PlugZap size={19} /></span>
        <div className="grow">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <b>OpenRouter — AI models &amp; agent harness</b>
            <span className={`pill ${orStatus?.state === 'connected' ? 'pill-working' : orStatus?.state === 'not-configured' ? 'pill-meeting' : 'pill-idle'}`}>
              {orStatus === null ? <Loader2 size={13} className="spin" /> : orStatus.state === 'connected' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {orLabel}
            </span>
          </div>
          <p>Model <span className="code-chip">{orStatus?.model ?? 'openrouter/free'}</span> — free models only, safe with a $0 balance; the server chooses the model.
            Setup: create a separate <span className="code-chip">orbit-office</span> key with a credit limit at openrouter.ai/keys, add it as
            <span className="code-chip">OPENROUTER_API_KEY</span> in Vercel → Settings → Environment Variables, then <b>redeploy</b> (env changes only apply to new deployments).
            Never paste the key in chat, code or this public repo.</p>
          <div style={{ marginTop: 10 }}>
            <button className="btn ghost small" onClick={testConnection} disabled={testing}>
              {testing ? <Loader2 size={14} className="spin" /> : <PlugZap size={14} />} Test connection
            </button>
          </div>
          {testResult && <p className="or-test-result" role="status">{testResult}</p>}
        </div>
      </div>

      <div className="integration-row">
        <span className="dept-icon" style={{ background: '#067647' }}><Database size={19} /></span>
        <div className="grow">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <b>Supabase — database &amp; founder login</b>
            <span className={`pill ${sbConfigured ? 'pill-working' : 'pill-meeting'}`}>
              {sbConfigured ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {sbConfigured ? (sbSession ? `Connected · signed in${sbSession.email ? ' as ' + sbSession.email : ''}` : 'Configured · not signed in') : 'Not configured — demo mode'}
            </span>
          </div>
          <p>{sbConfigured
            ? 'Employees, tasks, agent runs and approvals persist in your Supabase project, protected by Row Level Security (founder account only).'
            : <>Right now the site runs on demo data that resets on refresh. To connect: create a Supabase project, run <span className="code-chip">supabase/schema.sql</span> in the SQL Editor,
              disable public sign-ups, create your founder user, then add <span className="code-chip">VITE_SUPABASE_URL</span> and <span className="code-chip">VITE_SUPABASE_ANON_KEY</span> in Vercel and redeploy.
              The anon key is public-safe only because RLS blocks anonymous access — never use the service_role key here.</>}</p>
        </div>
      </div>

      <div className="integration-row">
        <span className="dept-icon" style={{ background: '#b54708' }}><Megaphone size={19} /></span>
        <div className="grow">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <b>Meta Ads — read-only insights</b>
            <span className={`pill ${metaState === 'connected' ? 'pill-working' : metaState === 'not-configured' ? 'pill-meeting' : 'pill-idle'}`}>
              {metaState === null ? <Loader2 size={13} className="spin" /> : metaState === 'connected' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {metaState === null ? 'Checking…' : metaState === 'connected' ? 'Connected (read-only)' : metaState === 'not-configured' ? 'Not connected yet' : 'Local preview — server unavailable'}
            </span>
          </div>
          <p>Connect order: (1) link your Facebook account in <b>Meta Business</b> so the Page and Ad Account sit in one business with you as Admin;
            (2) create a <b>system-user token</b> with <span className="code-chip">ads_read</span> only (Business Settings → System Users);
            (3) add <span className="code-chip">META_ACCESS_TOKEN</span> and <span className="code-chip">META_AD_ACCOUNT_ID</span> as Vercel server environment variables yourself and redeploy.
            Read-only first: ORBIT can report spend/results but cannot create ads or spend. Any future ad change needs your explicit approval first. Never paste the token in chat or the repo.</p>
          {metaState === 'connected' && <div style={{ marginTop: 10 }}>
            <button className="btn ghost small" onClick={loadMeta} disabled={metaBusy}>
              {metaBusy ? <Loader2 size={14} className="spin" /> : <Megaphone size={14} />} Load last 7 days
            </button>
          </div>}
          {metaError && <p className="agent-error" role="alert"><AlertCircle size={15} style={{ flex: '0 0 auto', marginTop: 1 }} /><span>{metaError}</span></p>}
          {metaInsights && <div className="meta-metrics">
            <div><small>Spend (7d)</small><b>{metaInsights.spend ?? '—'}{metaInsights.currency ? ' ' + metaInsights.currency : ''}</b></div>
            <div><small>Impressions</small><b>{metaInsights.impressions?.toLocaleString() ?? '—'}</b></div>
            <div><small>Clicks</small><b>{metaInsights.clicks?.toLocaleString() ?? '—'}</b></div>
            <div><small>CTR</small><b>{metaInsights.ctr !== null ? metaInsights.ctr.toFixed(2) + '%' : '—'}</b></div>
            <div><small>CPC</small><b>{metaInsights.cpc ?? '—'}</b></div>
          </div>}
        </div>
      </div>
      <div className="integration-row">
        <span className="dept-icon" style={{ background: '#027a48' }}><ShoppingBag size={19} /></span>
        <div className="grow">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <b>Shopify — store &amp; product SEO</b>
            <span className={`pill ${shopState === 'connected' ? 'pill-working' : shopState === 'not-configured' ? 'pill-meeting' : 'pill-idle'}`}>
              {shopState === null ? <Loader2 size={13} className="spin" /> : shopState === 'connected' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {shopState === null ? 'Checking…' : shopState === 'connected' ? 'Connected (read-first)' : shopState === 'not-configured' ? 'Not connected yet' : 'Local preview — server unavailable'}
            </span>
          </div>
          <p>Read-first: ORBIT audits products (SEO title/meta, description, stock, duplicates) and proposes fixes in batches — nothing is written to the live store without your approval.
            Setup: install the Dev Dashboard app on the store with scopes <span className="code-chip">read_products</span> <span className="code-chip">write_products</span> <span className="code-chip">read_orders</span> <span className="code-chip">read_inventory</span> <span className="code-chip">read_locations</span>, then add
            <span className="code-chip">SHOPIFY_STORE_DOMAIN</span>, <span className="code-chip">SHOPIFY_CLIENT_ID</span> and <span className="code-chip">SHOPIFY_CLIENT_SECRET</span> as Vercel server environment variables yourself and redeploy. The server exchanges them for a short-lived token — never paste the secret in chat or the repo.</p>
          {shopState === 'connected' && <div style={{ marginTop: 10 }}>
            <button className="btn ghost small" onClick={() => void runAudit()} disabled={shopBusy}>
              {shopBusy ? <Loader2 size={14} className="spin" /> : <ShoppingBag size={14} />} Run SEO audit
            </button>
            <button className="btn ghost small" onClick={runPreview} disabled={shopPreviewBusy} style={{ marginLeft: 8 }}>
              {shopPreviewBusy ? <Loader2 size={14} className="spin" /> : <ShoppingBag size={14} />} Preview SEO fix batch
            </button>
          </div>}
          {shopState === 'connected' && shopBusy && !shopAudit && <p className="small muted" style={{ marginTop: 10 }}><Loader2 size={14} className="spin" style={{ verticalAlign: -2, marginRight: 6 }} />Loading live store audit…</p>}
          {shopError && <p className="agent-error" role="alert"><AlertCircle size={15} style={{ flex: '0 0 auto', marginTop: 1 }} /><span>{shopError}</span></p>}
          {shopSummary && <p className="small muted" style={{ marginTop: 10 }}>
            {shopSummary.shop.name ?? 'Store'}{shopSummary.shop.domain ? ` · ${shopSummary.shop.domain}` : ''}
            {shopSummary.productsCount !== null ? ` · ${shopSummary.productsCount.toLocaleString()} products` : ''}
            {shopSummary.ordersCount !== null ? ` · ${shopSummary.ordersCount.toLocaleString()} orders` : ''}
          </p>}
          {shopAudit && <>
            <div className="meta-metrics">
              <div><small>Audited</small><b>{shopAudit.audited}{shopAudit.truncated ? '+' : ''}</b></div>
              <div><small>With issues</small><b>{shopAudit.counts.withIssues}</b></div>
              <div><small>Missing SEO title</small><b>{shopAudit.counts.missingSeoTitle}</b></div>
              <div><small>Missing meta desc.</small><b>{shopAudit.counts.missingMetaDescription}</b></div>
              <div><small>Missing/short desc.</small><b>{shopAudit.counts.missingDescription + shopAudit.counts.shortDescription}</b></div>
              <div><small>Zero stock, active</small><b>{shopAudit.counts.zeroInventoryActive}</b></div>
              <div><small>Missing image</small><b>{shopAudit.counts.missingImage}</b></div>
              <div><small>Duplicate titles</small><b>{shopAudit.counts.duplicateTitles}</b></div>
            </div>
            {shopAudit.counts.missingSeoTitle === 0 && shopAudit.counts.missingMetaDescription === 0
              ? <p className="or-test-result" role="status" style={{ marginTop: 10 }}>
                  <CheckCircle2 size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                  <b>Batch 1 complete</b> — missing SEO title 80 → 0 · missing meta description 62 → 0, verified by this live audit of {shopAudit.audited} products.
                </p>
              : <p className="small muted" style={{ marginTop: 8 }}>Live audit counts above — fixes are applied only as a founder-approved batch.</p>}
          </>}
          {shopPreview && <>
            <div className="meta-metrics">
              <div><small>Scanned</small><b>{shopPreview.scanned}{shopPreview.truncated ? '+' : ''}</b></div>
              <div><small>Products to fix</small><b>{shopPreview.counts.products}</b></div>
              <div><small>New SEO titles</small><b>{shopPreview.counts.proposedTitles}</b></div>
              <div><small>New meta desc.</small><b>{shopPreview.counts.proposedMetas}</b></div>
            </div>
            <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
              {shopPreview.proposals.slice(0, 10).map(pr => (
                <p key={pr.id ?? pr.title} className="small" style={{ margin: 0 }}>
                  <b>{pr.title}</b> <span className="muted">({pr.status.toLowerCase()})</span>
                  {pr.proposedSeoTitle && <><br /><span className="muted">Title →</span> {pr.proposedSeoTitle}</>}
                  {pr.proposedMeta && <><br /><span className="muted">Meta →</span> {pr.proposedMeta}</>}
                </p>
              ))}
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              Preview only — nothing was written to the store. Applying this batch needs your explicit founder approval first; existing SEO values are never overwritten.
            </p>
          </>}
        </div>
      </div>

      <div className="integration-row">
        <span className="dept-icon" style={{ background: '#175cd3' }}><MessageCircle size={19} /></span>
        <div className="grow">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <b>Facebook Page auto-reply — office webhook</b>
            <span className={`pill ${fbWebhook ? 'pill-working' : 'pill-meeting'}`}>
              {fbWebhook === null ? <Loader2 size={13} className="spin" /> : fbWebhook ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {fbWebhook === null ? 'Checking…' : fbWebhook ? 'Connected — office replies automatically' : 'Not connected yet'}
            </span>
          </div>
          <p>Customer messages the Page → office AI replies in Bangla itself (no human, no copy-paste).
            Endpoint <span className="code-chip">/api/fb-webhook</span> is built; connect it once via a Meta app:
            Messenger product → Page access token → webhook callback
            <span className="code-chip">https://office-ecru-ten.vercel.app/api/fb-webhook</span>, subscribe the Page to
            <span className="code-chip">messages</span>, then add <span className="code-chip">FB_PAGE_ACCESS_TOKEN</span> and
            <span className="code-chip">FB_VERIFY_TOKEN</span> in Vercel env yourself and redeploy.
            Full steps: <span className="code-chip">docs/FACEBOOK-AUTOMATION.md</span>. Never paste the token in chat or the repo.</p>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 14, display: 'flex', gap: 7, alignItems: 'flex-start' }}>
        <KeyRound size={14} style={{ flex: '0 0 auto', marginTop: 2 }} />
        <span>Golden rule for every integration: you paste secrets only into Vercel/Supabase dashboards yourself — never into chat, code, or this public GitHub repo.</span>
      </p>
    </Card>
  </>
}
