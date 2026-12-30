import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Check, Mic, MicOff, NotebookPen, PhoneOff, Send, Video, VideoOff } from 'lucide-react'
import { meetings, type Employee } from '../data/mock'
import { Avatar, Card, PageHead } from '../components/ui'
import { getOpenRouterStatus, sendOpenRouterChat, type ChatMessage } from '../lib/openrouter'

interface Msg { who: string; text: string; time: string }
const seed: Msg[] = [
  { who: 'Aria Vale', text: 'Deck is at 90%. Two numbers still need Ivy’s sign-off: runway and the hiring plan.', time: '11:32' },
  { who: 'Elias Ward', text: 'Competitor appendix is done — six rivals, every claim sourced.', time: '11:34' },
  { who: 'Aria Vale', text: 'Decision needed Thursday: approve the Q1 ad budget increase, or hold at December levels.', time: '11:36' },
]
const replies = [
  'Noted — I’ll fold that into the deck before Thursday.',
  'Good call. I’ll update the numbers and flag anything that moves.',
  'Agreed. Adding it to the decision list for the board.',
  'On it. Expect a revised draft within the hour.',
]

export default function Meeting({ employees, toast }: { employees: Employee[]; toast: (m: string) => void }) {
  const [joined, setJoined] = useState(true)
  const [mic, setMic] = useState(true); const [cam, setCam] = useState(true); const [notes, setNotes] = useState(true)
  const [msgs, setMsgs] = useState<Msg[]>(seed)
  const [draft, setDraft] = useState('')
  const [decisions, setDecisions] = useState(['Board deck locked by Wednesday 18:00', 'Runway figure uses December actuals'])
  const [newDecision, setNewDecision] = useState('')
  const [scheduled, setScheduled] = useState<string[]>([])
  const replyIdx = useRef(0)
  const [typing, setTyping] = useState(false)
  const [aiLive, setAiLive] = useState<boolean | null>(null)
  const [aiModel, setAiModel] = useState<string | undefined>(undefined)
  useEffect(() => { let live = true; getOpenRouterStatus().then(st => { if (live) { setAiLive(st.state === 'connected'); setAiModel(st.model) } }); return () => { live = false } }, [])
  const logRef = useRef<HTMLDivElement>(null)
  const live = meetings.find(m => m.status === 'live')!
  const attendees = live.attendees.map(n => employees.find(e => e.name === n)).filter(Boolean) as Employee[]

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }) }, [msgs, typing])

  const send = async () => {
    const text = draft.trim(); if (!text || typing) return
    const now = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    const history = [...msgs, { who: 'You (Founder)', text, time: now }]
    setMsgs(history); setDraft(''); setTyping(true)
    const system: ChatMessage = { role: 'system', content: [
      'You are Aria Vale, Chief of Staff of ORBIT AI OFFICE, replying to the founder Rabibullah Rakib in a live meeting chat.',
      `Meeting: ${live.title} (${live.time}). Agenda: ${live.agenda.join('; ')}.`,
      `Decisions so far: ${decisions.join('; ') || 'none yet'}.`,
      'Be concise (1-3 short sentences), practical, and never invent numbers. Reply in the same language the founder used — Bangla, Banglish or English.',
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
      // Honest fallback: canned demo reply, indicator below says so.
      setAiLive(false)
      const reply = replies[replyIdx.current++ % replies.length]
      setMsgs(m => [...m, { who: 'Aria Vale', text: reply, time: now }])
    }
  }
  const emp = (name: string) => employees.find(e => e.name === name)

  return <>
    <PageHead eyebrow="Collaborate" title="AI Meeting Room" sub="Your AI team meets here. Join live, steer the discussion, and leave with decisions and notes — automatically." />

    <div className="grid cols-2">
      <div>
        <section className="meeting-live">
          <span className="live-tag"><i /> Live now</span>
          <h3>{live.title}</h3>
          <p>{live.time} · Hosted by {live.host} · {live.attendees.length} attending</p>
          <div className="tiles">
            {attendees.map((e, i) => <div className={`tile ${joined && i === 0 ? 'speaking' : ''}`} key={e.id}>
              <Avatar initials={e.initials} color={e.color} size={52} status={e.status} />
              <b>{e.name}</b><small>{joined && i === 0 ? 'Speaking…' : e.role}</small>
            </div>)}
            <div className="tile">
              <Avatar initials="RR" color="#344054" size={52} />
              <b>You</b><small>{joined ? (mic ? 'Mic on' : 'Muted') : 'Not joined'}</small>
            </div>
          </div>
          <div className="meeting-controls">
            {joined ? <>
              <button className={`ctl ${mic ? '' : 'off'}`} onClick={() => setMic(!mic)}>{mic ? <Mic size={15} /> : <MicOff size={15} />}{mic ? 'Mute' : 'Unmute'}</button>
              <button className={`ctl ${cam ? '' : 'off'}`} onClick={() => setCam(!cam)}>{cam ? <Video size={15} /> : <VideoOff size={15} />}{cam ? 'Camera off' : 'Camera on'}</button>
              <button className={`ctl`} onClick={() => { setNotes(!notes); toast(notes ? 'AI notes paused' : 'AI notes resumed') }}><NotebookPen size={15} />Notes {notes ? 'on' : 'off'}</button>
              <button className="ctl off" onClick={() => { setJoined(false); toast('You left the meeting — notes saved to Reports') }}><PhoneOff size={15} />Leave</button>
            </> : <button className="btn primary" onClick={() => { setJoined(true); toast('Rejoined the meeting') }}>Rejoin meeting</button>}
          </div>
        </section>

        <Card title="Today’s schedule" sub="All times Asia/Dhaka" className="mt">
          {meetings.map(m => <div className="list-row" key={m.id}>
            <span className="small" style={{ width: 118, flex: '0 0 118px', fontWeight: 650 }}>{m.time}</span>
            <div className="grow"><b>{m.title}</b><small className="muted" style={{ display: 'block' }}>Host {m.host} · {m.attendees.length} attending</small></div>
            {m.status === 'done' && <span className="pill pill-idle">Done</span>}
            {m.status === 'live' && <span className="pill pill-meeting"><i />Live</span>}
            {m.status === 'upcoming' && (scheduled.includes(m.id)
              ? <span className="pill pill-working"><Check size={12} /> You’re in</span>
              : <button className="btn ghost small" onClick={() => { setScheduled(s => [...s, m.id]); toast(`Added to your calendar — ${m.title}`) }}>
                  <CalendarPlus size={13} /> Join</button>)}
          </div>)}
        </Card>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card title="Agenda" sub={live.title}>
          <ul className="agenda" style={{ padding: 0 }}>
            {live.agenda.map((a, i) => <li key={a}><span className="n">{i + 1}</span><span>{a}</span></li>)}
          </ul>
        </Card>

        <Card title="Meeting chat" sub={notes ? 'AI notes are capturing decisions' : 'AI notes paused'}>
          <div className="chat-log" ref={logRef}>
            {msgs.map((m, i) => { const e = emp(m.who); return <div className="chat-msg" key={i}>
              <Avatar initials={e?.initials ?? 'RR'} color={e?.color ?? '#344054'} size={32} />
              <div><b>{m.who}</b><small>{m.time}</small><p>{m.text}</p></div>
            </div> })}
            {typing && <div className="chat-msg" role="status" aria-label="Aria Vale is typing">
              <Avatar initials="AV" color="#1d4ed8" size={32} />
              <div><b>Aria Vale</b><p className="typing-dots"><i /><i /><i /></p></div>
            </div>}
          </div>
          <p className="ai-indicator">
            <span className={`pill ${aiLive ? 'pill-working' : 'pill-idle'}`}><i />
              {aiLive === null ? 'AI: checking OpenRouter…' : aiLive ? `AI: OpenRouter free model${aiModel ? ` (${aiModel})` : ''}` : 'AI: demo reply — OpenRouter not configured'}
            </span>
          </p>
          <div className="chat-input">
            <input className="input" value={draft} onChange={e => setDraft(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()} placeholder="Message the room…" aria-label="Message the room" />
            <button className="btn primary" onClick={send} disabled={typing} aria-label="Send message"><Send size={15} /></button>
          </div>
        </Card>

        <Card title="Decisions" sub="Captured from this meeting">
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
