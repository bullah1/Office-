import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CalendarClock, CheckCircle2, KanbanSquare, List, Loader2, Plus, Sparkles, X } from 'lucide-react'
import { departments, taskStatusLabel, type Employee, type Priority, type Task, type TaskStatus } from '../data/mock'
import { Avatar, Card, Empty, PageHead, PriorityTag, Progress, SearchBox } from '../components/ui'
import type { AgentRunResult } from '../lib/agent'
import { executeTask, looksLikePost, publishToFacebook } from '../lib/execute'
import { logActivity } from '../lib/supabase'
import { fetchLatestAgentRun, getSession, isSupabaseConfigured, type LatestAgentRun } from '../lib/supabase'

interface Props {
  tasks: Task[]; employees: Employee[]; setTaskStatus: (id: string, s: TaskStatus) => void
  addTask: (t: Task) => void; toast: (m: string) => void
  recordAgentRun?: (task: Task, result: AgentRunResult) => void
}
const cols: { id: TaskStatus; color: string }[] = [
  { id: 'backlog', color: '#98a2b3' }, { id: 'in-progress', color: '#1d4ed8' },
  { id: 'review', color: '#dc6803' }, { id: 'done', color: '#12b76a' },
]
export default function Tasks({ tasks, employees, setTaskStatus, addTask, toast, recordAgentRun }: Props) {
  const [q, setQ] = useState(''); const [dept, setDept] = useState('all'); const [prio, setPrio] = useState('all')
  const [view, setView] = useState<'board' | 'list'>('board')
  const [selected, setSelected] = useState<Task | null>(null)
  const [creating, setCreating] = useState(false)
  const [running, setRunning] = useState(false)
  const [runResult, setRunResult] = useState<AgentRunResult | null>(null)
  const [savedRun, setSavedRun] = useState<LatestAgentRun | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [publishedLink, setPublishedLink] = useState('')
  const [form, setForm] = useState({ title: '', assignee: employees[0]?.name ?? '', priority: 'medium' as Priority, due: 'Tomorrow', brief: '' })

  const filtered = useMemo(() => tasks.filter(t =>
    (dept === 'all' || t.dept === dept) && (prio === 'all' || t.priority === prio) &&
    (t.title + t.id + t.assignee + t.tag).toLowerCase().includes(q.toLowerCase())), [tasks, q, dept, prio])

  const empOf = (name: string) => employees.find(e => e.name === name)
  const openTask = (t: Task) => { setSelected(t); setRunResult(null); setSavedRun(null); setRunning(false); setPublishedLink('') }
  useEffect(() => {
    if (!selected || !isSupabaseConfigured() || !getSession()) return
    let live = true
    fetchLatestAgentRun(selected.id).then(r => { if (live) setSavedRun(r) }).catch(() => { /* no saved run yet */ })
    return () => { live = false }
  }, [selected?.id])
  const runWithAgent = async (t: Task) => {
    setRunning(true); setRunResult(null); setPublishedLink('')
    const ex = await executeTask(t.title, t.brief, t.assignee)
    const result: AgentRunResult = ex.ok
      ? { ok: true, output: ex.output, model: ex.model, usage: ex.usage, needsApproval: true, approvalReason: 'Founder approval before publishing or applying.' }
      : { ok: false, error: ex.error, code: ex.code }
    setRunning(false); setRunResult(result)
    recordAgentRun?.(t, result)
    if (result.ok) {
      setSelected(prev => prev && prev.id === t.id ? { ...prev, status: 'review', progress: Math.max(prev.progress, 90) } : prev)
      toast(result.needsApproval
        ? `${t.assignee} finished — approval needed before use`
        : `${t.assignee} finished — moved to review`)
    } else {
      toast('Agent run could not complete')
    }
  }
  const publishOutput = async (t: Task, message: string) => {
    setPublishing(true)
    const r = await publishToFacebook(message)
    setPublishing(false)
    if (r.ok && r.link) {
      setPublishedLink(r.link)
      toast('Facebook-এ post হয়ে গেছে')
      if (isSupabaseConfigured() && getSession()) {
        logActivity({ actor: t.assignee, action: 'published Facebook post from', target: `${t.title} — ${r.link}`, kind: 'task', dept: t.dept, taskId: t.id }).catch(() => {})
      }
    } else {
      toast(r.error || 'Facebook post failed')
    }
  }
  const change = (t: Task, s: TaskStatus) => {
    setTaskStatus(t.id, s)
    setSelected(prev => prev && prev.id === t.id ? { ...prev, status: s, progress: s === 'done' ? 100 : prev.progress } : prev)
    toast(`${t.id} moved to ${taskStatusLabel[s]}`)
  }
  const create = () => {
    if (!form.title.trim()) { toast('Give the task a title first'); return }
    const assignee = empOf(form.assignee)
    const t: Task = {
      id: 'ORB-' + Date.now().toString().slice(-6), title: form.title.trim(), dept: assignee?.dept ?? 'Executive Office',
      assignee: form.assignee, status: 'backlog', priority: form.priority, due: form.due, progress: 0,
      estimate: '—', tag: 'New', brief: form.brief.trim() || 'No brief provided yet.',
    }
    addTask(t); setCreating(false); setForm({ ...form, title: '', brief: '' })
    toast(`${t.id} assigned to ${t.assignee}`)
  }

  const card = (t: Task) => {
    const e = empOf(t.assignee)
    return <article className="task-card" key={t.id}>
      <button onClick={() => openTask(t)} style={{ textAlign: 'left', width: '100%' }} aria-label={`Open ${t.id}`}>
        <div className="task-top"><span className="task-id">{t.id} · {t.tag}</span><PriorityTag p={t.priority} /></div>
        <h4>{t.title}</h4>
        <p className="small muted">{t.dept}</p>
      </button>
      <div className="task-foot">
        {e && <Avatar initials={e.initials} color={e.color} size={26} />}
        <span style={{ whiteSpace: 'nowrap' }}>{t.assignee.split(' ')[0]}</span>
        <Progress value={t.progress} />
        <span>{t.progress}%</span>
      </div>
      <div className="row-between" style={{ marginTop: 11 }}>
        <span className="small muted" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><CalendarClock size={13} />{t.due}</span>
        <select className="status-select" value={t.status} onChange={ev => change(t, ev.target.value as TaskStatus)} aria-label={`Status of ${t.id}`}>
          {cols.map(c => <option key={c.id} value={c.id}>{taskStatusLabel[c.id]}</option>)}
        </select>
      </div>
    </article>
  }

  return <>
    <PageHead eyebrow="Work" title="Task Management" sub={`${tasks.filter(t => t.status !== 'done').length} open tasks. Change any status from its card — the board, counts and overview update instantly.`}>
      <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> New task</button>
    </PageHead>
    <div className="toolbar">
      <SearchBox value={q} onChange={setQ} placeholder="Search title, ID, assignee…" />
      <select className="input" value={dept} onChange={e => setDept(e.target.value)} aria-label="Filter by department">
        <option value="all">All departments</option>{departments.map(d => <option key={d.id}>{d.name}</option>)}
      </select>
      <select className="input" value={prio} onChange={e => setPrio(e.target.value)} aria-label="Filter by priority">
        <option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
      </select>
      <div className="seg" style={{ marginLeft: 'auto' }} role="group" aria-label="View mode">
        <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}><KanbanSquare size={14} /> Board</button>
        <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><List size={14} /> List</button>
      </div>
    </div>

    {filtered.length === 0
      ? <Card><Empty title="No tasks match" sub="Adjust the search or filters to see more work."
          action={<button className="btn ghost" onClick={() => { setQ(''); setDept('all'); setPrio('all') }}>Clear filters</button>} /></Card>
      : view === 'board'
        ? <div className="board">{cols.map(c => {
            const items = filtered.filter(t => t.status === c.id)
            return <section className="column" key={c.id} aria-label={taskStatusLabel[c.id]}>
              <div className="column-head"><i style={{ background: c.color }} />{taskStatusLabel[c.id]}<span className="count">{items.length}</span></div>
              {items.length === 0 ? <p className="muted small" style={{ padding: '6px 4px' }}>Nothing here.</p> : items.map(card)}
            </section>
          })}</div>
        : <Card><div className="table-wrap"><table>
            <thead><tr><th>Task</th><th>Assignee</th><th>Department</th><th>Priority</th><th>Due</th><th>Progress</th><th>Status</th></tr></thead>
            <tbody>{filtered.map(t => { const e = empOf(t.assignee); return <tr key={t.id}>
              <td><button onClick={() => openTask(t)} style={{ textAlign: 'left' }}><span className="task-id">{t.id}</span><b style={{ display: 'block' }}>{t.title}</b></button></td>
              <td>{e && <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Avatar initials={e.initials} color={e.color} size={28} />{t.assignee}</span>}</td>
              <td>{t.dept}</td><td><PriorityTag p={t.priority} /></td><td>{t.due}</td>
              <td style={{ minWidth: 110 }}><Progress value={t.progress} /></td>
              <td><select className="status-select" value={t.status} onChange={ev => change(t, ev.target.value as TaskStatus)} aria-label={`Status of ${t.id}`}>
                {cols.map(c => <option key={c.id} value={c.id}>{taskStatusLabel[c.id]}</option>)}</select></td>
            </tr> })}</tbody></table></div></Card>}

    {selected && <div className="overlay" onClick={() => setSelected(null)}>
      <aside className="drawer" onClick={ev => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label={selected.title}>
        <div className="drawer-head">
          <div><span className="task-id">{selected.id} · {selected.tag}</span>
            <h3 style={{ fontSize: 20, marginTop: 5, lineHeight: 1.3 }}>{selected.title}</h3></div>
          <button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close"><X size={17} /></button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><PriorityTag p={selected.priority} />
          <span className="pill pill-idle">{taskStatusLabel[selected.status]}</span></div>
        <p style={{ margin: '18px 0', color: 'var(--ink-2)' }}>{selected.brief}</p>
        <div className="kv">
          <div><small>Assignee</small><b>{selected.assignee}</b></div>
          <div><small>Department</small><b>{selected.dept}</b></div>
          <div><small>Due</small><b>{selected.due}</b></div>
          <div><small>Estimate</small><b>{selected.estimate}</b></div>
        </div>
        <div className="row-between small"><span className="muted">Progress</span><b>{selected.progress}%</b></div>
        <div style={{ margin: '7px 0 22px' }}><Progress value={selected.progress} /></div>
        <label className="small" style={{ fontWeight: 650, display: 'block', marginBottom: 7 }} htmlFor="ts">Move to</label>
        <div className="chips">
          {cols.map(c => <button key={c.id} className={`chip ${selected.status === c.id ? 'on' : ''}`} onClick={() => change(selected, c.id)}>{taskStatusLabel[c.id]}</button>)}
        </div>
        <div className="agent-run">
          <p className="small" style={{ fontWeight: 700, marginBottom: 4 }}>Agent harness</p>
          <p className="small muted" style={{ marginBottom: 12 }}>
            {selected.assignee} নিজে কাজটা করে দেবে — live Shopify data টেনে output বানাবে।
            Publish/apply হবে শুধু তোমার approval-এ।
          </p>
          <button className="btn primary" onClick={() => runWithAgent(selected)} disabled={running}>
            {running ? <><Loader2 size={15} className="spin" /> {selected.assignee.split(' ')[0]} is working…</>
              : <><Sparkles size={15} /> AI দিয়ে কাজ করাও</>}
          </button>
          {runResult && !runResult.ok && <p className="agent-error" role="alert">
            <AlertCircle size={15} style={{ flex: '0 0 auto', marginTop: 1 }} /><span>{runResult.error}</span></p>}
          {!runResult && savedRun && <div className="agent-result">
            <div className="row-between" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
              <span className={`pill ${savedRun.needsApproval ? 'pill-meeting' : 'pill-working'}`}>
                {savedRun.status === 'failed' ? 'Last run failed' : savedRun.needsApproval ? 'Approval needed' : 'Last run — ready for review'}
              </span>
              {savedRun.model && <span className="code-chip">{savedRun.model}</span>}
            </div>
            <pre className="agent-output">{savedRun.output || savedRun.error || 'No output saved.'}</pre>
            {savedRun.finishedAt && <p className="small muted" style={{ marginTop: 8 }}>Saved {new Date(savedRun.finishedAt).toLocaleString('en-GB')}</p>}
          </div>}
          {runResult?.ok && <div className="agent-result">
            <div className="row-between" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
              <span className={`pill ${runResult.needsApproval ? 'pill-meeting' : 'pill-working'}`}>
                {runResult.needsApproval ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
                {runResult.needsApproval ? 'Approval needed' : 'Ready for review'}
              </span>
              {runResult.model && <span className="code-chip">{runResult.model}</span>}
            </div>
            <pre className="agent-output">{runResult.output}</pre>
            {looksLikePost(selected.title, runResult.output ?? '') && !publishedLink && (
              <button className="btn primary" style={{ marginTop: 12 }} disabled={publishing}
                onClick={() => publishOutput(selected, runResult.output!)}>
                {publishing ? <><Loader2 size={15} className="spin" /> Post হচ্ছে…</> : 'Approve & Facebook-এ post করো'}
              </button>)}
            {publishedLink && <p className="small" style={{ marginTop: 12 }}>
              <CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> Published: <a href={publishedLink} target="_blank" rel="noreferrer">{publishedLink}</a></p>}
          </div>}
        </div>
      </aside>
    </div>}

    {creating && <div className="overlay center" onClick={() => setCreating(false)}>
      <div className="modal" onClick={ev => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="New task">
        <div className="drawer-head"><div><h3 style={{ fontSize: 19 }}>New task</h3><p className="muted small">It lands in Backlog, assigned and ready to start.</p></div>
          <button className="icon-btn" onClick={() => setCreating(false)} aria-label="Close"><X size={17} /></button></div>
        <div className="form-grid">
          <div className="field full"><label htmlFor="tt">Title</label>
            <input id="tt" className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="What needs to be done?" /></div>
          <div className="field"><label htmlFor="ta">Assignee</label>
            <select id="ta" className="input" value={form.assignee} onChange={e => setForm({ ...form, assignee: e.target.value })}>
              {employees.map(e => <option key={e.id} value={e.name}>{e.name} — {e.dept}</option>)}</select></div>
          <div className="field"><label htmlFor="tp">Priority</label>
            <select id="tp" className="input" value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value as Priority })}>
              <option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></div>
          <div className="field"><label htmlFor="td">Due</label>
            <select id="td" className="input" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })}>
              <option>Today</option><option>Tomorrow</option><option>Fri</option><option>Next wk</option></select></div>
          <div className="field full"><label htmlFor="tb">Brief</label>
            <textarea id="tb" className="input" rows={3} value={form.brief} onChange={e => setForm({ ...form, brief: e.target.value })} placeholder="Context, definition of done, links…" /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 22 }}>
          <button className="btn ghost" onClick={() => setCreating(false)}>Cancel</button>
          <button className="btn primary" onClick={create}>Create task</button>
        </div>
      </div>
    </div>}
  </>
}
