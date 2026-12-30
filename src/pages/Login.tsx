import { useState, type FormEvent } from 'react'
import { AlertCircle, Database, Loader2, Lock, Mail, Orbit, ShieldCheck } from 'lucide-react'
import { signIn, type Session } from '../lib/supabase'

export default function Login({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) { setError('Enter your founder email and password.'); return }
    setBusy(true); setError(null)
    const { session, error: err } = await signIn(email, password)
    setBusy(false)
    if (session) onSignedIn(session)
    else setError(err ?? 'Sign-in failed. Check email and password.')
  }

  return <div className="login-shell">
    <div className="login-card">
      <div className="login-brand">
        <span className="brand-mark"><Orbit size={22} /></span>
        <span><b>ORBIT</b><small>AI OFFICE</small></span>
      </div>
      <h2>Founder sign-in</h2>
      <p className="muted">Your company database is connected. Sign in with the founder account you created in Supabase to load your real employees and tasks.</p>
      <form onSubmit={submit} className="login-form">
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <label className="searchbox"><Mail size={16} />
            <input id="login-email" type="email" autoComplete="email" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
        </div>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <label className="searchbox"><Lock size={16} />
            <input id="login-password" type="password" autoComplete="current-password" value={password}
              onChange={e => setPassword(e.target.value)} placeholder="Your Supabase founder password" />
          </label>
        </div>
        {error && <p className="login-error" role="alert"><AlertCircle size={15} />{error}</p>}
        <button className="btn primary login-btn" type="submit" disabled={busy}>
          {busy ? <><Loader2 size={16} className="spin" /> Signing in…</> : 'Sign in to ORBIT'}
        </button>
      </form>
      <div className="login-notes">
        <p><ShieldCheck size={15} /><span>Single-founder access. Public sign-ups stay disabled in Supabase; only this account can read or change company data (Row Level Security).</span></p>
        <p><Database size={15} /><span>Forgot the password? Reset it in Supabase → Authentication → Users. There is no public sign-up or password reset on this page by design.</span></p>
      </div>
    </div>
  </div>
}
