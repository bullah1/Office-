import { useEffect, useState } from 'react'
import {
  AlertCircle, ArrowRight, CalendarClock, CheckCircle2, Loader2, MessageCircle,
  Play, Sparkles, Workflow as WorkflowIcon, Zap,
} from 'lucide-react'
import { Card, PageHead } from '../components/ui'
import {
  fetchAutomation, runWorkflowNow,
  type AutomationStatus, type WorkflowDef, type WorkflowRun,
} from '../lib/automation'
import {
  fetchAutomationRuns, fetchTasks, getSession, insertAutomationRun, insertTask,
  isSupabaseConfigured, logActivity, type AutomationRunRow,
} from '../lib/supabase'
import type { Task } from '../data/mock'
import { QUEUE_STEPS } from '../lib/queue'

const ENABLED_KEY = 'orbit-automation-enabled'
const LAST_RUN_KEY = 'orbit-automation-last-run'

interface LastRun { ok: boolean; headline: string; output: string; finishedAt: string; trigger: string }

function loadJson<T>(key: string, fallback: T): T {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') } } catch { return fallback }
}

export default function Automations({ toast }: { toast: (m: string) => void }) {
  const [workflows, setWorkflows] = useState<WorkflowDef[]>([])
  const [status, setStatus] = useState<AutomationStatus | null>(null)
  const [loadError, setLoadError] = useState('')
  const [running, setRunning] = useState<string | null>(null)
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() => loadJson(ENABLED_KEY, {}))
  const [lastRuns, setLastRuns] = useState<Record<string, LastRun>>(() => loadJson(LAST_RUN_KEY, {}))
  const [openOutput, setOpenOutput] = useState<string | null>(null)
  const [queueTasks, setQueueTasks] = useState<Task[]>([])

  useEffect(() => {
    let live = true
    fetchAutomation().then(r => {
      if (!live) return
      if (!r) { setLoadError('Automation engine unreachable here — it runs on the deployed site (server functions).'); return }
      setWorkflows(r.workflows)
      setStatus(r.status)
      setEnabled(prev => {
        const next = { ...prev }
        for (const w of r.workflows) if (next[w.id] === undefined) next[w.id] = w.enabledByDefault
        return next
      })
    })
    if (isSupabaseConfigured() && getSession()) {
      fetchAutomationRuns().then((rows: AutomationRunRow[]) => {
        if (!live || rows.length === 0) return
        setLastRuns(prev => {
          const next = { ...prev }
          for (const row of rows) {
            const existing = next[row.workflowId]
            if (!existing || row.finishedAt > existing.finishedAt) {
              next[row.workflowId] = {
                ok: row.ok, headline: row.headline, output: row.output,
                finishedAt: row.finishedAt, trigger: row.trigger,
              }
            }
          }
          return next
        })
      }).catch(() => { /* local last-run still shows */ })
    }
    const loadQueue = () => {
      if (isSupabaseConfigured() && getSession()) {
        fetchTasks().then(ts => { if (live) setQueueTasks(ts.filter(t => t.id.startsWith('SEQ-'))) }).catch(() => {})
      }
    }
    loadQueue()
    const timer = window.setInterval(() => { if (!document.hidden) loadQueue() }, 10000)
    return () => { live = false; window.clearInterval(timer) }
  }, [])

  const toggle = (w: WorkflowDef) => {
    setEnabled(prev => {
      const next = { ...prev, [w.id]: !prev[w.id] }
      localStorage.setItem(ENABLED_KEY, JSON.stringify(next))
      return next
    })
    toast(enabled[w.id] ? `${w.name} paused in this browser` : `${w.name} enabled`)
  }

  const persistFrontend = async (w: WorkflowDef, run: WorkflowRun) => {
    if (!isSupabaseConfigured() || !getSession()) return
    let taskId: string | undefined
    if (run.task) {
      const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
      taskId = `AUTO-${w.id}-${date}`
      const task: Task = {
        id: taskId, title: run.task.title, dept: w.dept, assignee: w.owner,
        status: run.task.status, priority: run.task.priority, due: 'Tomorrow',
        progress: run.task.status === 'review' ? 90 : 10, estimate: '—',
        tag: 'Automation', brief: run.task.brief,
      }
      // Same-day re-run: task already exists, keep the first one.
      await insertTask(task).catch(() => { /* dedupe by id */ })
    }
    await insertAutomationRun({
      workflowId: w.id, workflowName: w.name, trigger: run.trigger, ok: run.ok,
      owner: w.owner, headline: run.headline, output: run.output, model: run.model,
      needsApproval: run.needsApproval, error: run.error,
      startedAt: run.startedAt, finishedAt: run.finishedAt,
    }, taskId).catch(() => { /* activity below is the minimum record */ })
    await logActivity({
      actor: w.owner,
      action: run.ok ? `ran automation “${w.name}” —` : `automation “${w.name}” failed —`,
      target: run.headline, kind: 'report', dept: w.dept, taskId,
    }).catch(() => { /* best effort */ })
  }

  const runNow = async (w: WorkflowDef) => {
    setRunning(w.id)
    const { run, error } = await runWorkflowNow(w.id)
    setRunning(null)
    if (!run) { toast(error ?? 'Automation run failed'); return }
    const last: LastRun = {
      ok: run.ok, headline: run.headline, output: run.output,
      finishedAt: run.finishedAt, trigger: run.trigger,
    }
    setLastRuns(prev => {
      const next = { ...prev, [w.id]: last }
      localStorage.setItem(LAST_RUN_KEY, JSON.stringify(next))
      return next
    })
    setOpenOutput(w.id)
    if (run.persisted === 'frontend') await persistFrontend(w, run)
    toast(run.ok ? `${w.name} done — ${run.headline}` : `${w.name}: ${run.headline}`)
  }

  const statusChips = status ? [
    { label: 'Shopify data', ok: status.shopify },
    { label: 'OpenRouter AI', ok: status.openrouter },
    { label: 'Daily schedule (cron secret)', ok: status.cronSecret },
    { label: 'Auto-save to database', ok: status.serverPersist },
    { label: 'Facebook webhook', ok: status.facebookWebhook },
  ] : []

  return <>
    <PageHead eyebrow="Autonomous engine" title="Automations"
      sub="Trigger → data source → AI employee → action. The office runs these itself; you approve what needs approval." />

    {status && <Card title="Engine status" sub={status.schedule} className="auto-status">
      <div className="auto-chips">
        {statusChips.map(c => <span key={c.label} className={`pill ${c.ok ? 'pill-working' : 'pill-meeting'}`}>
          {c.ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}{c.label}: {c.ok ? 'ready' : 'setup pending'}
        </span>)}
      </div>
      {(!status.cronSecret || !status.serverPersist) && <p className="small muted" style={{ marginTop: 12 }}>
        For fully hands-off daily runs, add <span className="code-chip">CRON_SECRET</span> and
        <span className="code-chip">SUPABASE_SERVICE_ROLE_KEY</span> in Vercel env yourself and redeploy.
        Until then, Run now works and saves results when you are signed in.
      </p>}
    </Card>}


    {(() => {
      const byId = new Map(queueTasks.map(t => [t.id, t]))
      const done = QUEUE_STEPS.filter(s => byId.get(s.id)?.status === 'done').length
      const current = QUEUE_STEPS.find(s => byId.get(s.id)?.status !== 'done')
      const next = current ? QUEUE_STEPS.find(s => s.step > current.step && byId.get(s.id)?.status !== 'done') : undefined
      return <Card title="Sequential Shopify work queue"
        sub={queueTasks.length === 0 ? 'Seeds as tasks SEQ-1..SEQ-8 when you open the office signed in.' :
          `${done}/${QUEUE_STEPS.length} done${current ? ` · Current: step ${current.step} — ${current.title.replace(/^Queue \d+\/8: /, '')} (${current.owner})` : ' · All steps done'}${next ? ` · Next: step ${next.step}` : ''}`}
        className="auto-status">
        <div className="auto-chips" style={{ marginBottom: 12 }}>
          <span className="pill pill-working"><CheckCircle2 size={13} />{done}/{QUEUE_STEPS.length} done</span>
          {current && <span className="pill pill-meeting"><Play size={13} />Current step {current.step}: {current.owner}</span>}
          {next && <span className="pill"><ArrowRight size={13} />Next step {next.step}: {next.owner}</span>}
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {QUEUE_STEPS.map(s => {
            const t = byId.get(s.id)
            const st = t?.status ?? 'backlog'
            return <div key={s.id} className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <span className="small" style={{ color: 'var(--ink-2)' }}>
                <b>{s.step}.</b> {s.title.replace(/^Queue \d+\/8: /, '')} <span className="muted">· {s.owner}{s.blockedOnFounder ? ' · blocked on founder input' : ''}</span>
              </span>
              <span className={`pill ${st === 'done' ? 'pill-working' : st === 'in-progress' ? 'pill-meeting' : ''}`}>
                {st === 'done' ? 'Done' : st === 'in-progress' ? 'In progress' : st === 'review' ? 'In review' : 'Backlog'}
              </span>
            </div>
          })}
        </div>
      </Card>
    })()}

    {loadError && <div className="db-banner" role="alert" style={{ marginTop: 16 }}>{loadError}</div>}
    {!status && !loadError && <p className="muted small" style={{ marginTop: 16 }}>
      <Loader2 size={14} className="spin" style={{ verticalAlign: -2, marginRight: 6 }} />Loading workflows…</p>}

    <div className="grid cols-2" style={{ marginTop: 16 }}>
      {workflows.map(w => {
        const last = lastRuns[w.id]
        const isRunning = running === w.id
        return <Card key={w.id} className="auto-card">
          <div className="row-between" style={{ alignItems: 'flex-start', gap: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span className="dept-icon" style={{ background: w.trigger === 'webhook' ? '#175cd3' : '#6941c6', width: 42, height: 42, borderRadius: 12 }}>
                {w.trigger === 'webhook' ? <MessageCircle size={20} /> : w.trigger === 'schedule' ? <CalendarClock size={20} /> : <Zap size={20} />}
              </span>
              <div>
                <b style={{ fontSize: 15.5 }}>{w.name}</b>
                <p className="muted small">{w.triggerLabel} · Owner: {w.owner}</p>
              </div>
            </div>
            <button className={`switch ${enabled[w.id] ? 'on' : ''}`} role="switch"
              aria-checked={Boolean(enabled[w.id])} aria-label={`Enable ${w.name}`}
              onClick={() => toggle(w)} />
          </div>

          <p className="small" style={{ color: 'var(--ink-2)', marginTop: 12, lineHeight: 1.6 }}>{w.description}</p>

          <div className="auto-flow" aria-label="Workflow steps">
            <span><WorkflowIcon size={13} />{w.steps[0]}</span>
            <ArrowRight size={14} className="auto-arrow" />
            <span><Sparkles size={13} />{w.steps[1]}</span>
            <ArrowRight size={14} className="auto-arrow" />
            <span><CheckCircle2 size={13} />{w.steps[2]}</span>
          </div>

          <div className="row-between" style={{ marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
            <span className="small muted">
              {last
                ? <>Last run ({last.trigger}) {new Date(last.finishedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} — <b style={{ color: last.ok ? 'var(--green)' : 'var(--red)' }}>{last.ok ? 'succeeded' : 'failed'}</b></>
                : 'Never run yet'}
            </span>
            <button className="btn primary small" onClick={() => void runNow(w)} disabled={isRunning || !enabled[w.id]}>
              {isRunning ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              {isRunning ? 'Running…' : 'Run now'}
            </button>
          </div>

          {last && <div className="auto-result">
            <button className="auto-result-head" onClick={() => setOpenOutput(openOutput === w.id ? null : w.id)}
              aria-expanded={openOutput === w.id}>
              {last.ok ? <CheckCircle2 size={15} color="#12b76a" /> : <AlertCircle size={15} color="#dc6803" />}
              <span>{last.headline}</span>
            </button>
            {openOutput === w.id && <pre className="agent-output" style={{ marginTop: 10 }}>{last.output}</pre>}
          </div>}
        </Card>
      })}
    </div>
  </>
}
