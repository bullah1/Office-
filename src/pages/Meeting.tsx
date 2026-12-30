import { useEffect, useRef, useState } from 'react'
import { Check, Mic, MicOff, NotebookPen, PhoneOff, Send, Video, VideoOff } from 'lucide-react'
import type { Employee } from '../data/mock'
import { Avatar, Card, PageHead } from '../components/ui'
import { getOpenRouterStatus, sendOpenRouterChat, type ChatMessage } from '../lib/openrouter'

interface Msg { who: string; text: string; time: string }

export default function Meeting({ employees, toast }: { employees: Employee[]; toast: (m: string) => void }) {
  const [joined, setJoined] = useState(true)
  const [mic, setMic] = useState(true); const [cam, setCam] = useState(true); const [notes, setNotes] = useState(true)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [draft, setDraft] = useState('')
  const [decisions, setDecisions] = useState<string[]>([])
  const [newDecision, setNewDecision] = useState('')
  const [typing, setTyping] = useState(false)
  const [aiLive, setAiLive] = useState<boolean | null>(null)
  const [aiModel, setAiModel] = useState<string | undefined>(undefined)
  useEffect(() => { let live = true; getOpenRouterStatus().then(st => { if (live) { setAiLive(st.state === 'connected'); setAiModel(st.model) } }); return () => { live = false } }, [])
  const logRef = useRef<HTMLDivElement>(null)
  const aria = employees.find(e => e.name === 'Aria Vale')

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }) }, [msgs, typing])

  const send = async () => {
    const text = draft.trim(); if (!text || typing) return
    const now = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    const history = [...msgs, { who: 'You (Founder)', text, time: now }]
    setMsgs(history); setDraft(''); setTyping(true)
    const system: ChatMessage = { role: 'system', content: [
      'You are Aria Vale, Chief of Staff of ORBIT AI OFFICE, replying to the founder Rabibullah Rakib in the meeting room chat.',
      `Decisions recorded so far: ${decisions.join('; ') || 'none yet'}.`,
      'Be concise (1-3 short sentences), practical, and never invent numbers or claim work was done that was not. Reply in the same language the founder used — Bangla, Banglish or English.',
    ].join(' ') }
    const convo: ChatMessage[] = history.slice(-12).map(m => m.who === 'You (Founder)'
      ? { role: 'user', content: m.text }
      : { role: 'assistant', content: m.who === 'Aria Vale' ? m.text : `${m.who}: ${m.text}` })
    const r = await sendOpenRouterChat([system, ...convo], 'Aria Vale')
    setTyping(false)
    if (r.ok && r.reply) {
      setAiLive(true); if (r.model) setAiModel(r.model)
      setMsgs(m => [...m, { who: 'Aria Vale', text: r.reply!, time: now }])
    } else {
      // Honest failure — no canned reply pretending to be Aria.
      setAiLive(false)
      setMsgs(m => [...m, { who: 'System', text: 'Aria could not reply — OpenRouter is not reachable right now. Your message is saved in this chat; try again in a moment.', time: now }])
    }
  }
  const emp = (name: string) => employees.find(e => e.name === name)

  return <>
    <PageHead eyebrow="Collaborate" title="AI Meeting Room" sub="Talk with Aria, your Chief of Staff. No meetings are scheduled yet — this room is yours whenever you need it." />

    <div className="grid cols-2">
      <div>
        <section className="meeting-live">
          <span className="live-tag"><i /> Room open</span>
          <h3>Founder + Chief of Staff</h3>
          <p>Hosted by Aria Vale · 2 attending</p>
          <div className="tiles">
            <div className={`tile ${joined ? 'speaking' : ''}`}>
              <Avatar initials={aria?.initials ?? 'AV'} color={aria?.color ?? '#1d4ed8'} size={52} status={aria?.status} />
              <b>Aria Vale</b><small>Chief of Staff</small>
            </div>
            <div className="tile">
              <Avatar initials="RR" color="#344054" size={52} />
              <b>You</b><small>{joined ? (mic ? 'Mic on' : 'Muted') : 'Not joined'}</small>
            </div>
          </div>
          <div className="meeting-controls">
            {joined ? <>
              <button className={`ctl ${mic ? '' : 'off'}`} onClick={() => setMic(!mic)}>{mic ? <Mic size={15} /> : <MicOff size={15} />}{mic ? 'Mute' : 'Unmute'}</button>
              <button className={`ctl ${cam ? '' : 'off'}`} onClick={() => setCam(!cam)}>{cam ? <Video size={15} /> : <VideoOff size={15} />}{cam ? 'Camera off' : 'Camera on'}</button>
              <button className="ctl" onClick={() => { setNotes(!notes); toast(notes ? 'AI notes paused' : 'AI notes resumed') }}><NotebookPen size={15} />Notes {notes ? 'on' : 'off'}</button>
              <button className="ctl off" onClick={() => { setJoined(false); toast('You left the meeting room') }}><PhoneOff size={15} />Leave</button>
            </> : <button className="btn primary" onClick={() => { setJoined(true); toast('Rejoined the meeting room') }}>Rejoin meeting</button>}
          </div>
        </section>

        <Card title="Today’s schedule" sub="All times Asia/Dhaka" className="mt">
          <p className="muted" style={{ padding: '12px 0' }}>No meetings scheduled yet. When department meetings are set up, they will appear here.</p>
        </Card>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card title="Agenda" sub="Founder + Chief of Staff">
          <p className="muted" style={{ padding: '8px 0' }}>No agenda items yet — bring whatever needs a decision.</p>
        </Card>

        <Card title="Meeting chat" sub={notes ? 'AI notes are capturing decisions' : 'AI notes paused'}>
          <div className="chat-log" ref={logRef}>
            {msgs.length === 0 && !typing && (
              <p className="muted" style={{ padding: '14px 4px' }}>No messages yet. Say hello to Aria, or give her the first instruction.</p>
            )}
            {msgs.map((m, i) => { const e = emp(m.who); return <div className="chat-msg" key={i}>
              <Avatar initials={e?.initials ?? (m.who === 'System' ? 'SY' : 'RR')} color={e?.color ?? '#344054'} size={32} />
              <div><b>{m.who}</b><small>{m.time}</small><p>{m.text}</p></div>
            </div> })}
            {typing && <div className="chat-msg" role="status" aria-label="Aria Vale is typing">
              <Avatar initials="AV" color="#1d4ed8" size={32} />
              <div><b>Aria Vale</b><p className="typing-dots"><i /><i /><i /></p></div>
            </div>}
          </div>
          <p className="ai-indicator">
            <span className={`pill ${aiLive ? 'pill-working' : 'pill-idle'}`}><i />
              {aiLive === null ? 'AI: checking OpenRouter…' : aiLive ? `AI: OpenRouter free model${aiModel ? ` (${aiModel})` : ''}` : 'AI: OpenRouter not reachable right now'}
            </span>
          </p>
          <div className="chat-input">
            <input className="input" value={draft} onChange={e => setDraft(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()} placeholder="Message Aria…" aria-label="Message Aria" />
            <button className="btn primary" onClick={send} disabled={typing} aria-label="Send message"><Send size={15} /></button>
          </div>
        </Card>

        <Card title="Decisions" sub="Captured from this meeting">
          {decisions.length === 0 && <p className="muted" style={{ padding: '8px 0' }}>No decisions recorded yet.</p>}
          {decisions.map(d => <div className="list-row" key={d}>
            <span className="dept-icon" style={{ width: 28, height: 28, borderRadius: 8, background: '#067647' }}><Check size={14} /></span>
            <p className="grow">{d}</p>
          </div>)}
          <div className="chat-input">
            <input className="input" value={newDecision} onChange={e => setNewDecision(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && newDecision.trim()) { setDecisions(d => [...d, newDecision.trim()]); setNewDecision(''); toast('Decision recorded') } }}
              placeholder="Record a decision…" aria-label="Record a decision" />
            <button className="btn ghost" onClick={() => { if (newDecision.trim()) { setDecisions(d => [...d, newDecision.trim()]); setNewDecision(''); toast('Decision recorded') } }}>Add</button>
          </div>
        </Card>
      </div>
    </div>
  </>
}
