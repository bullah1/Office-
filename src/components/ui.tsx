import type { ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import type { EmpStatus, Priority } from '../data/mock'
import { statusLabel } from '../data/mock'

export function Avatar({ initials, color, size = 38, status }: { initials: string; color: string; size?: number; status?: EmpStatus }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: color, fontSize: size * 0.34 }} aria-hidden>
      {initials}
      {status && <i className={`dot dot-${status}`} />}
    </span>
  )
}
export function StatusPill({ status }: { status: EmpStatus }) {
  return <span className={`pill pill-${status}`}><i />{statusLabel[status]}</span>
}
export function PriorityTag({ p }: { p: Priority }) {
  return <span className={`prio prio-${p}`}>{p}</span>
}
export function Progress({ value, color }: { value: number; color?: string }) {
  return <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} />
  </div>
}
export function Card({ title, sub, action, children, className = '' }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>
    {(title || action) && <header className="card-head"><div>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>{action}</header>}
    {children}
  </section>
}
export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children?: ReactNode }) {
  return <div className="page-head">
    <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p className="page-sub">{sub}</p></div>
    {children && <div className="page-actions">{children}</div>}
  </div>
}
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="searchbox"><Search size={16} />
    <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    {value && <button type="button" onClick={() => onChange('')} aria-label="Clear search"><X size={14} /></button>}
  </label>
}
export function Empty({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong><p>{sub}</p>{action}</div>
}

/* ---- charts (hand-rolled SVG, no chart dependency) ---- */
export function BarChart({ data, a, b, aLabel, bLabel }: { data: { day: string;[k: string]: string | number }[]; a: string; b: string; aLabel: string; bLabel: string }) {
  const max = Math.max(1, ...data.flatMap(d => [Number(d[a]), Number(d[b])])) * 1.15
  const W = 560, H = 210, base = 178, bw = 22
  const step = W / data.length
  return <div>
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${aLabel} versus ${bLabel} by day`}>
      {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1="0" x2={W} y1={base - f * 150} y2={base - f * 150} className="grid-line" />)}
      {data.map((d, i) => {
        const x = i * step + step / 2
        const ha = (Number(d[a]) / max) * 150, hb = (Number(d[b]) / max) * 150
        return <g key={d.day}>
          <rect x={x - bw - 3} y={base - ha} width={bw} height={ha} rx="5" className="bar-a"><title>{`${d.day} ${aLabel}: ${d[a]}`}</title></rect>
          <rect x={x + 3} y={base - hb} width={bw} height={hb} rx="5" className="bar-b"><title>{`${d.day} ${bLabel}: ${d[b]}`}</title></rect>
          <text x={x} y={base + 22} textAnchor="middle" className="chart-label">{d.day}</text>
        </g>
      })}
    </svg>
    <div className="legend"><span><i className="sw sw-a" />{aLabel}</span><span><i className="sw sw-b" />{bLabel}</span></div>
  </div>
}

export function AreaChart({ data, field, format }: { data: { day: string;[k: string]: string | number }[]; field: string; format: (n: number) => string }) {
  const vals = data.map(d => Number(d[field]))
  const max = Math.max(1, ...vals) * 1.2, min = Math.min(0, ...vals) * 0.6
  const W = 560, H = 210, base = 178, top = 18
  const x = (i: number) => 34 + (i * (W - 68)) / (data.length - 1)
  const y = (v: number) => base - ((v - min) / (max - min)) * (base - top)
  const pts = vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  return <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Trend chart">
    {[0.33, 0.66, 1].map(f => <line key={f} x1="0" x2={W} y1={base - f * 150} y2={base - f * 150} className="grid-line" />)}
    <polygon points={`34,${base} ${pts} ${x(vals.length - 1)},${base}`} className="area-fill" />
    <polyline points={pts} className="area-line" />
    {data.map((d, i) => <g key={d.day}>
      <circle cx={x(i)} cy={y(vals[i])} r="4.5" className="area-dot"><title>{`${d.day}: ${format(vals[i])}`}</title></circle>
      <text x={x(i)} y={y(vals[i]) - 12} textAnchor="middle" className="chart-value">{format(vals[i])}</text>
      <text x={x(i)} y={base + 22} textAnchor="middle" className="chart-label">{d.day}</text>
    </g>)}
  </svg>
}

export function Donut({ value, label, sub, color = '#1d4ed8' }: { value: number; label: string; sub: string; color?: string }) {
  const r = 52, c = 2 * Math.PI * r
  return <div className="donut-wrap">
    <svg viewBox="0 0 140 140" className="donut" role="img" aria-label={`${label} ${value}%`}>
      <circle cx="70" cy="70" r={r} className="donut-track" />
      <circle cx="70" cy="70" r={r} stroke={color} strokeDasharray={`${(value / 100) * c} ${c}`} className="donut-val" />
      <text x="70" y="68" textAnchor="middle" className="donut-num">{value}%</text>
      <text x="70" y="88" textAnchor="middle" className="donut-sub">{sub}</text>
    </svg>
    <p className="donut-label">{label}</p>
  </div>
}
