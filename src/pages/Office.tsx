import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, Coffee, Crown, DoorOpen, Maximize2, Pause, Play, Video, ZoomIn, ZoomOut } from 'lucide-react'
import { departments, statusLabel, type Employee, type PageId } from '../data/mock'
import { Avatar, PageHead, StatusPill } from '../components/ui'

/* ------------------------------------------------------------------ */
/* Isometric projection: floor-plan grid (x right, y front) -> screen  */
/* ------------------------------------------------------------------ */
const W = 1120, H = 760
const DX = 23.38, DY = 15, OX = 468, OY = 92
const P = (x: number, y: number, z = 0): [number, number] =>
  [OX + (x - y) * DX, OY + (x + y) * DY - z]
const pts = (list: [number, number][]) => list.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')
const pct = (x: number, y: number) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` })

type RoomKind = 'founder' | 'dept' | 'meeting' | 'lounge' | 'kitchen'
interface Room {
  id: string; label: string; kind: RoomKind; dept?: string
  x: number; y: number; w: number; d: number; tint: string
}

/* Floor plan: 24 x 16 grid, rooms tile the whole plate (reference style). */
const ROOMS: Room[] = [
  { id: 'founder', label: 'Founder Desk', kind: 'founder', x: 0, y: 0, w: 5, d: 5, tint: '#e3ecfd' },
  { id: 'exec', label: 'Executive Office', kind: 'dept', dept: 'Executive Office', x: 5, y: 0, w: 5, d: 5, tint: '#e8eefb' },
  { id: 'meeting', label: 'Meeting Room', kind: 'meeting', x: 10, y: 0, w: 7, d: 5, tint: '#f7e8cf' },
  { id: 'research', label: 'Research', kind: 'dept', dept: 'Research', x: 17, y: 0, w: 7, d: 5, tint: '#e2eff7' },
  { id: 'eng', label: 'Engineering', kind: 'dept', dept: 'Engineering', x: 0, y: 5, w: 8, d: 6, tint: '#e2f1ee' },
  { id: 'marketing', label: 'Marketing', kind: 'dept', dept: 'Marketing', x: 8, y: 5, w: 8, d: 6, tint: '#f8ecdd' },
  { id: 'sales', label: 'Sales', kind: 'dept', dept: 'Sales', x: 16, y: 5, w: 8, d: 6, tint: '#eee9fa' },
  { id: 'ops', label: 'Operations', kind: 'dept', dept: 'Operations', x: 0, y: 11, w: 8, d: 5, tint: '#f9e7ef' },
  { id: 'lounge', label: 'Lounge', kind: 'lounge', x: 8, y: 11, w: 8, d: 5, tint: '#f3ead9' },
  { id: 'kitchen', label: 'Kitchen', kind: 'kitchen', x: 16, y: 11, w: 8, d: 5, tint: '#e9f2e4' },
]
/* Label tag anchors (grid x, grid y on the room's back wall, px lift above it),
   tuned so tags clear the people standing in front of each wall. */
const LABEL_POS: Record<string, [number, number, number]> = {
  founder: [4, 0, -30], exec: [7.5, 0, -30], meeting: [13.7, 0, -42], research: [20.5, 0, -30],
  eng: [4, 5, -38], marketing: [12, 5, -38], sales: [20, 5, -44],
  ops: [4, 11, -44], lounge: [12.4, 11, -38], kitchen: [20, 11, -38],
}
const deptColor = (name?: string) => departments.find(d => d.name === name)?.color ?? '#667085'

/* Desk slots (desk centres, grid coords) per room. Extra employees beyond the
   drawn desks reuse the pattern on a third row, so nobody is ever dropped. */
function deskSlots(room: Room, count: number): { x: number; y: number }[] {
  if (room.kind === 'founder') return [{ x: room.x + 2.5, y: room.y + 2.1 }]
  if (room.id === 'exec') return [1.55, 3.55].map(dx => ({ x: room.x + dx, y: room.y + 1.9 }))
  const cols = room.w >= 8 ? [1.7, 4, 6.3] : [1.6, 3.5, 5.4]
  const rows = room.d >= 6 ? [1.8, 4] : [1.7, 3.6]
  const slots = rows.flatMap(dy => cols.map(dx => ({ x: room.x + dx, y: room.y + dy })))
  while (slots.length < count) {
    const i = slots.length
    slots.push({ x: room.x + cols[i % cols.length], y: room.y + room.d - 0.9 })
  }
  return slots
}
const MEETING_SEATS = [11.9, 13.5, 15.1].flatMap(x => [{ x, y: 1.5 }, { x, y: 3.8 }])
  .sort((a, b) => a.y - b.y)
const LOUNGE_SEATS = [10.7, 12, 13.3, 14.6].map(x => ({ x, y: 12.45 }))

/* Living-office walks: a few people stroll from their desk, along their room's
   front partition line, to the kitchen / lounge / meeting door and back.
   Negative delays mean the floor is already alive on load; durations differ so
   walkers never move in sync. Only working/idle people walk. */
interface WalkPlan { dest: [number, number]; dur: number; delay: number }
const WALK_PLANS: Record<string, WalkPlan> = {
  sofia: { dest: [19.8, 15.05], dur: 34, delay: -7 },
  lena: { dest: [9.2, 15.05], dur: 30, delay: -15 },
  elias: { dest: [13.5, 5.65], dur: 26, delay: -4 },
  omar: { dest: [21.3, 15.05], dur: 38, delay: -22 },
}
const FALLBACK_DESTS: [number, number][] = [[19.8, 15.05], [9.2, 15.05], [13.5, 5.65], [12, 15.05]]

/* ------------------------- SVG furniture ------------------------- */
interface SceneEl { depth: number; node: ReactNode }

function box(key: string, cx: number, cy: number, w: number, d: number, h: number,
  top: string, left: string, right: string): SceneEl {
  const [x0, y0, x1, y1] = [cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2]
  return {
    depth: x1 + y1,
    node: <g key={key}>
      <polygon points={pts([P(x0, y1, h), P(x1, y1, h), P(x1, y1), P(x0, y1)])} fill={left} />
      <polygon points={pts([P(x1, y0, h), P(x1, y1, h), P(x1, y1), P(x1, y0)])} fill={right} />
      <polygon points={pts([P(x0, y0, h), P(x1, y0, h), P(x1, y1, h), P(x0, y1, h)])} fill={top} stroke="rgba(16,24,40,.08)" />
    </g>,
  }
}
function wall(key: string, x1: number, y1: number, x2: number, y2: number, h: number, fill: string): SceneEl {
  return {
    depth: Math.max(x1 + y1, x2 + y2) - 0.01,
    node: <g key={key}>
      <polygon points={pts([P(x1, y1), P(x2, y2), P(x2, y2, h), P(x1, y1, h)])} fill={fill} />
      <line x1={P(x1, y1, h)[0]} y1={P(x1, y1, h)[1]} x2={P(x2, y2, h)[0]} y2={P(x2, y2, h)[1]}
        stroke="rgba(16,24,40,.14)" strokeWidth="1.6" />
    </g>,
  }
}
function plant(key: string, x: number, y: number, s = 1): SceneEl {
  const [sx, sy] = P(x, y)
  return {
    depth: x + y,
    node: <g key={key}>
      <ellipse cx={sx} cy={sy + 2} rx={9 * s} ry={3.4 * s} fill="rgba(16,24,40,.10)" />
      <polygon points={`${sx - 6 * s},${sy - 8 * s} ${sx + 6 * s},${sy - 8 * s} ${sx + 4 * s},${sy + 2} ${sx - 4 * s},${sy + 2}`} fill="#c2703d" />
      <circle cx={sx} cy={sy - 17 * s} r={10 * s} fill="#5a9367" />
      <circle cx={sx - 7 * s} cy={sy - 11 * s} r={7 * s} fill="#7fb069" />
      <circle cx={sx + 7 * s} cy={sy - 12 * s} r={7.5 * s} fill="#4c8560" />
    </g>,
  }
}
function desk(key: string, x: number, y: number, occupied: boolean, big = false): SceneEl[] {
  const w = big ? 2.7 : 1.75, d = big ? 1.25 : 0.95
  const [mx, my] = P(x, y - 0.18, big ? 13 : 11)
  return [
    box(`${key}-chair`, x, y + 0.92, 0.66, 0.66, 7, '#aebdd0', '#8fa3ba', '#7d93ad'),
    box(key, x, y, w, d, big ? 13 : 11, '#f0e2c8', '#dcc49c', '#c9ad7e'),
    {
      depth: x + y + 0.4,
      node: <g key={`${key}-mon`}>
        <polygon points={`${mx - 13},${my - 4} ${mx + 9},${my - 15} ${mx + 9},${my - 1} ${mx - 13},${my + 10}`}
          fill={occupied ? '#1d4ed8' : '#64748b'} stroke="#101828" strokeWidth="1.4" strokeLinejoin="round" />
        {occupied && <polygon className="monitor-glow" style={{ animationDelay: `${((x * 7 + y * 3) % 3).toFixed(1)}s` }}
          points={`${mx - 10},${my - 3} ${mx + 6},${my - 12} ${mx + 6},${my - 2} ${mx - 10},${my + 7}`} fill="#93c5fd" opacity=".7" />}
        {!occupied && <>
          {/* tidy hot-desk props so empty desks still look intentional */}
          <rect x={mx + 12} y={my + 2} width="9" height="6" rx="1.5" fill="#b7c9de" transform={`rotate(-18 ${mx + 16} ${my + 5})`} />
          <circle cx={mx - 16} cy={my + 7} r="3.2" fill="#d97706" />
        </>}
      </g>,
    },
  ]
}

const TREES: [number, number, number][] = [
  [60, 60, 1.1], [150, 34, .9], [255, 58, 1.15], [370, 30, .85], [490, 44, 1], [620, 26, .9],
  [745, 48, 1.1], [865, 30, .85], [980, 54, 1.05], [1075, 110, .95], [1048, 225, 1.1],
  [1085, 350, .9], [1035, 475, 1.05], [955, 585, .95], [845, 700, 1.1], [720, 718, .9],
  [575, 714, 1.05], [435, 706, .9], [300, 688, 1.1], [180, 625, .95], [80, 500, 1.05],
  [42, 385, .9], [38, 265, 1.05], [70, 160, .9], [1060, 645, .85], [140, 712, .9],
]
function Tree({ x, y, s, delay = 0 }: { x: number; y: number; s: number; delay?: number }) {
  return <g className="tree" style={{ animationDelay: `${delay}s` }}>
    <ellipse cx={x} cy={y + 16 * s} rx={17 * s} ry={5 * s} fill="rgba(46,94,52,.16)" />
    <rect x={x - 2.4 * s} y={y} width={4.8 * s} height={17 * s} rx={2 * s} fill="#8a5a3b" />
    <circle cx={x} cy={y - 12 * s} r={16 * s} fill="#5a9367" />
    <circle cx={x - 11 * s} cy={y - 3 * s} r={11 * s} fill="#7fb069" />
    <circle cx={x + 11 * s} cy={y - 4 * s} r={11.5 * s} fill="#4c8560" />
    <circle cx={x - 4 * s} cy={y - 17 * s} r={6 * s} fill="#95c48a" opacity=".8" />
  </g>
}

/* ------------------------------ page ------------------------------ */
export default function Office({ employees, go, openEmployee }:
  { employees: Employee[]; go: (p: PageId) => void; openEmployee: (e: Employee) => void }) {
  const [hover, setHover] = useState<Employee | 'founder' | null>(null)
  const [zoom, setZoom] = useState(1)
  const [anim, setAnim] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('orbit-office-animation')
      if (saved !== null) return saved === 'on'
    } catch { /* storage unavailable */ }
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  const scrollRef = useRef<HTMLDivElement>(null)
  const toggleAnim = () => setAnim(a => {
    try { window.localStorage.setItem('orbit-office-animation', a ? 'off' : 'on') } catch { /* ignore */ }
    return !a
  })
  const fitFloor = () => {
    setZoom(1)
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    })
  }
  /* On narrow screens the floor pans sideways — start centred on the office. */
  useEffect(() => {
    const el = scrollRef.current
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [])

  const counts = useMemo(() => ({
    total: employees.length,
    working: employees.filter(e => e.status === 'working').length,
    meeting: employees.filter(e => e.status === 'meeting').length,
    idle: employees.filter(e => e.status === 'idle').length,
    paused: employees.filter(e => e.status === 'paused').length,
  }), [employees])

  /* Where everyone physically is right now. */
  const placement = useMemo(() => {
    const map = new Map<string, { room: Room; x: number; y: number }>()
    const inMeeting = employees.filter(e => e.status === 'meeting')
    const inLounge = employees.filter(e => e.status === 'paused')
    const meetingRoom = ROOMS.find(r => r.id === 'meeting')!
    const lounge = ROOMS.find(r => r.id === 'lounge')!
    inMeeting.forEach((e, i) => {
      const seat = MEETING_SEATS[i] ?? { x: 11.4 + (i % 4) * 1.4, y: 4.35 }
      map.set(e.id, { room: meetingRoom, ...seat })
    })
    inLounge.forEach((e, i) => {
      const seat = LOUNGE_SEATS[i] ?? { x: 9.6 + i * 1.3, y: 14.6 }
      map.set(e.id, { room: lounge, ...seat })
    })
    for (const room of ROOMS.filter(r => r.kind === 'dept')) {
      const present = employees.filter(e => e.dept === room.dept && e.status !== 'meeting' && e.status !== 'paused')
      const slots = deskSlots(room, present.length)
      present.forEach((e, i) => map.set(e.id, { room, x: slots[i].x, y: slots[i].y - 0.55 }))
    }
    return map
  }, [employees])

  /* Who is out for a stroll right now (working/idle only, max four). */
  const walkers = useMemo(() => {
    const eligible = employees.filter(e => e.status === 'working' || e.status === 'idle')
    const map = new Map<string, WalkPlan>()
    for (const e of eligible) if (WALK_PLANS[e.id] && map.size < 4) map.set(e.id, WALK_PLANS[e.id])
    let i = 0
    for (const e of eligible) {
      if (map.size >= Math.min(4, eligible.length)) break
      if (!map.has(e.id)) map.set(e.id, { dest: FALLBACK_DESTS[i % FALLBACK_DESTS.length], dur: 28 + i * 4, delay: -5 - i * 6 })
      i++
    }
    return map
  }, [employees])

  const presentIn = (room: Room) => employees.filter(e => placement.get(e.id)?.room.id === room.id)
  const roomTarget = (room: Room): PageId =>
    room.kind === 'meeting' ? 'meeting' : room.kind === 'founder' ? 'overview' : 'departments'

  /* ---- scene furniture (painter-sorted by depth) ---- */
  const scene = useMemo(() => {
    const els: SceneEl[] = []
    /* perimeter back walls with windows */
    els.push(wall('wall-back', 0, 0, 24, 0, 40, '#e9edf3'))
    els.push(wall('wall-left', 0, 0, 0, 16, 40, '#dde5ee'))
    for (let i = 0; i < 8; i++) {
      const x = 0.7 + i * 3
      els.push({
        depth: x - 0.02,
        node: <polygon key={`win-${i}`} points={pts([P(x, 0, 13), P(x + 1.9, 0, 13), P(x + 1.9, 0, 33), P(x, 0, 33)])}
          fill="#bcd7f5" opacity=".75" stroke="rgba(16,24,40,.10)" />,
      })
    }
    /* interior partitions */
    const parts: [number, number, number, number][] = [
      [5, 0, 5, 5], [10, 0, 10, 5], [17, 0, 17, 5],
      [0, 5, 24, 5], [8, 5, 8, 16], [16, 5, 16, 16], [0, 11, 24, 11],
    ]
    parts.forEach(([x1, y1, x2, y2], i) =>
      els.push(wall(`part-${i}`, x1, y1, x2, y2, 17, y1 === y2 ? 'rgba(183,214,242,.42)' : 'rgba(163,197,232,.42)')))

    for (const room of ROOMS) {
      const present = presentIn(room)
      if (room.kind === 'dept') {
        const slots = deskSlots(room, present.length)
        const accent = deptColor(room.dept)
        /* soft department rug under the desk cluster */
        els.push({
          depth: room.x + room.y - 0.5,
          node: <polygon key={`${room.id}-rug`} fill={accent} opacity=".10"
            points={pts([P(room.x + .45, room.y + .55), P(room.x + room.w - .45, room.y + .55),
              P(room.x + room.w - .45, room.y + room.d - .45), P(room.x + .45, room.y + room.d - .45)])} />,
        })
        /* whiteboard on the back wall with a dept-colour header */
        els.push({
          depth: room.x + room.y - 0.4,
          node: <g key={`${room.id}-board`}>
            <polygon points={pts([P(room.x + .55, room.y + .04, 12), P(room.x + 2.35, room.y + .04, 12),
              P(room.x + 2.35, room.y + .04, 30), P(room.x + .55, room.y + .04, 30)])}
              fill="#ffffff" stroke="rgba(16,24,40,.16)" strokeLinejoin="round" />
            <polygon points={pts([P(room.x + .7, room.y + .04, 25.5), P(room.x + 2.2, room.y + .04, 25.5),
              P(room.x + 2.2, room.y + .04, 28.5), P(room.x + .7, room.y + .04, 28.5)])} fill={accent} opacity=".8" />
            {[21.5, 18, 14.5].map((z, i) => <line key={i}
              x1={P(room.x + .75, room.y + .04, z)[0]} y1={P(room.x + .75, room.y + .04, z)[1]}
              x2={P(room.x + 1.7 + (i % 2) * .45, room.y + .04, z)[0]} y2={P(room.x + 1.7 + (i % 2) * .45, room.y + .04, z)[1]}
              stroke="#b9c7de" strokeWidth="2" strokeLinecap="round" />)}
          </g>,
        })
        slots.forEach((s, i) => els.push(...desk(`${room.id}-desk-${i}`, s.x, s.y, i < present.length)))
        els.push(box(`${room.id}-cabinet`, room.x + room.w - .55, room.y + room.d - 1.5, .75, 2.2, 20, '#cbb894', '#b09a72', '#9a8460'))
        els.push(plant(`${room.id}-plant`, room.x + room.w - 0.65, room.y + 0.7, .9))
        els.push(plant(`${room.id}-plant-2`, room.x + 0.65, room.y + room.d - 0.65, .8))
      }
      if (room.kind === 'founder') {
        els.push(...desk('founder-desk', room.x + 2.3, room.y + 2.15, true, true))
        els.push(box('founder-chair-a', 1.5, 3.9, .7, .7, 8, '#aebdd0', '#8fa3ba', '#7d93ad'))
        els.push(box('founder-chair-b', 3.5, 3.9, .7, .7, 8, '#aebdd0', '#8fa3ba', '#7d93ad'))
        els.push(plant('founder-plant', 4.35, 0.7, 1.05))
        els.push(box('founder-shelf', 0.55, 2.2, .7, 2.6, 26, '#b08968', '#97714f', '#85603f'))
        els.push({
          depth: -0.5,
          node: <polygon key="founder-rug" fill="#2e6bf0" opacity=".10"
            points={pts([P(.5, .6), P(4.5, .6), P(4.5, 4.5), P(.5, 4.5)])} />,
        })
        const [lx, ly] = P(4.45, 4.35)
        els.push({
          depth: 8.8,
          node: <g key="founder-lamp">
            <line x1={lx} y1={ly} x2={lx} y2={ly - 34} stroke="#667085" strokeWidth="2.4" />
            <circle className="lamp-glow" cx={lx} cy={ly - 38} r="7" fill="#fcd34d" stroke="#d99a06" strokeWidth="1.4" />
          </g>,
        })
      }
      if (room.kind === 'meeting') {
        els.push(box('meeting-table', 13.5, 2.5, 4.6, 1.9, 11, '#c99a68', '#a87c4e', '#96693d'))
        MEETING_SEATS.forEach((s, i) =>
          els.push(box(`meeting-chair-${i}`, s.x, s.y, .66, .66, 7, '#aebdd0', '#8fa3ba', '#7d93ad')))
        els.push({
          depth: 16.85,
          node: <g key="meeting-screen">
            <polygon points={pts([P(15.05, 0.06, 11), P(16.85, 0.06, 11), P(16.85, 0.06, 33), P(15.05, 0.06, 33)])}
              fill="#12203a" stroke="#0b1526" strokeWidth="2" strokeLinejoin="round" />
            <polygon points={pts([P(15.25, 0.06, 15), P(16.65, 0.06, 15), P(16.65, 0.06, 29), P(15.25, 0.06, 29)])}
              fill="#2e6bf0" opacity=".55" />
            {[6, 9.5, 7.5, 11, 8.5].map((h, i) => {
              const bx = 15.38 + i * .26
              return <polygon key={i} className="chart-bar" style={{ animationDelay: `${i * .35}s` }}
                points={pts([P(bx, 0.06, 16), P(bx + .16, 0.06, 16), P(bx + .16, 0.06, 16 + h), P(bx, 0.06, 16 + h)])}
                fill={i % 2 ? '#a5f3fc' : '#7dd3fc'} opacity=".9" />
            })}
          </g>,
        })
        els.push({
          depth: 10.5,
          node: <polygon key="meeting-rug" fill="#b54708" opacity=".10"
            points={pts([P(10.5, .6), P(16.5, .6), P(16.5, 4.5), P(10.5, 4.5)])} />,
        })
        els.push(plant('meeting-plant', 10.6, 4.35, .9))
      }
      if (room.kind === 'lounge') {
        const [rx, ry] = P(12, 13.9)
        els.push({
          depth: 25.5,
          node: <ellipse key="lounge-rug" cx={rx} cy={ry} rx="118" ry="40" fill="#e5d3ae" opacity=".65" />,
        })
        els.push(box('lounge-sofa-back', 12, 11.95, 4.6, .55, 20, '#5b7ba5', '#49678c', '#3e5a7d'))
        els.push(box('lounge-sofa', 12, 12.5, 4.6, 1.15, 11, '#7d9cc4', '#6483ab', '#55749c'))
        els.push(box('lounge-table', 12, 13.85, 1.9, .95, 8, '#c99a68', '#a87c4e', '#96693d'))
        els.push(box('lounge-armchair', 9.1, 14.3, 1.15, 1.15, 12, '#a8c3a0', '#8cab84', '#7a9a73'))
        els.push(box('lounge-armchair-2', 14.9, 14.3, 1.15, 1.15, 12, '#d9b48a', '#c29a6b', '#ae8757'))
        els.push(plant('lounge-plant', 15.35, 11.7, 1.1))
        const [bkx, bky] = P(12, 13.85, 9)
        els.push({
          depth: 26,
          node: <g key="lounge-books">
            <rect x={bkx - 12} y={bky - 4} width="13" height="8" rx="1.5" fill="#b54708" transform={`rotate(-14 ${bkx - 6} ${bky})`} />
            <rect x={bkx + 2} y={bky - 3} width="11" height="7" rx="1.5" fill="#2e6bf0" transform={`rotate(10 ${bkx + 7} ${bky})`} />
          </g>,
        })
      }
      if (room.kind === 'kitchen') {
        els.push(box('kitchen-counter', 19.6, 11.55, 5.6, .95, 13, '#ffffff', '#d9dee7', '#c3ccdb'))
        els.push(box('kitchen-fridge', 23.25, 12.15, 1.15, 1.15, 34, '#cbd5e1', '#aebdd0', '#9db0c4'))
        els.push(box('kitchen-island', 19.8, 13.4, 3.2, 1.1, 12, '#e8ddc9', '#cbb894', '#bfae8f'))
        ;[18.7, 19.8, 20.9].forEach((x, i) =>
          els.push(box(`kitchen-stool-${i}`, x, 14.35, .55, .55, 9, '#d9b48a', '#c29a6b', '#ae8757')))
        els.push(plant('kitchen-plant', 16.65, 15.3, .95))
        const [frx, fry] = P(19.8, 13.4, 13)
        els.push({
          depth: 33.4,
          node: <g key="kitchen-fruit">
            <ellipse cx={frx} cy={fry + 3} rx="13" ry="4.5" fill="#98a2b3" />
            <circle cx={frx - 6} cy={fry - 1} r="4.6" fill="#f79009" />
            <circle cx={frx + 1} cy={fry - 3.4} r="4.8" fill="#f04438" />
            <circle cx={frx + 7.5} cy={fry - 1} r="4.4" fill="#84cc16" />
          </g>,
        })
        ;[18.7, 19.8, 20.9].forEach((x, i) => {
          const [px, py] = P(x, 13.4, 44)
          els.push({
            depth: x + 13.4,
            node: <g key={`kitchen-pendant-${i}`}>
              <line x1={px} y1={py - 22} x2={px} y2={py} stroke="#98a2b3" strokeWidth="1.6" />
              <circle className="lamp-glow" style={{ animationDelay: `${i * .8}s` }} cx={px} cy={py + 3} r="5.5" fill="#fde68a" stroke="#d99a06" />
            </g>,
          })
        })
      }
    }
    return els.sort((a, b) => a.depth - b.depth).map(e => e.node)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees, placement])

  const founderPos = P(2.1, 1.8)
  const hoverEmp = hover && hover !== 'founder' ? hover : null

  return <>
    <PageHead eyebrow="Company" title="Virtual Office"
      sub="The whole AI company on one floor — who is at their desk, in the meeting room, or paused in the lounge. Click anyone to open their profile.">
      <button className="btn ghost" onClick={() => go('meeting')}><Video size={15} /> AI Meeting Room</button>
      <button className="btn ghost" onClick={() => go('departments')}><DoorOpen size={15} /> Departments</button>
    </PageHead>

    <section className={`card office-card ${anim ? '' : 'anim-off'}`} aria-label="Virtual office floor">
      <div className="office-legend" role="status" aria-label="Team status summary">
        <span className="office-total"><b>{counts.total}</b> AI employees on the floor</span>
        <span className="legend-chip"><i className="dot-working" /> Working <b>{counts.working}</b></span>
        <span className="legend-chip"><i className="dot-meeting" /> In meeting <b>{counts.meeting}</b></span>
        <span className="legend-chip"><i className="dot-idle" /> Idle <b>{counts.idle}</b></span>
        <span className="legend-chip"><i className="dot-paused" /> Paused <b>{counts.paused}</b></span>
        <span className="office-controls">
          <button className="office-ctl" onClick={() => setZoom(z => Math.max(.75, +(z - .25).toFixed(2)))}
            disabled={zoom <= .75} aria-label="Zoom out"><ZoomOut size={15} /></button>
          <span className="office-zoom-label" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button className="office-ctl" onClick={() => setZoom(z => Math.min(2, +(z + .25).toFixed(2)))}
            disabled={zoom >= 2} aria-label="Zoom in"><ZoomIn size={15} /></button>
          <button className="office-ctl office-ctl-text" onClick={fitFloor} aria-label="Fit floor to view">
            <Maximize2 size={14} /> Fit</button>
          <button className="office-ctl office-ctl-text" onClick={toggleAnim} aria-pressed={anim}
            aria-label={anim ? 'Turn office animation off' : 'Turn office animation on'}>
            {anim ? <Pause size={14} /> : <Play size={14} />} Animation {anim ? 'on' : 'off'}</button>
        </span>
        <span className="office-pan-hint">Swipe sideways to pan the floor</span>
      </div>

      <div className="office-scroll" ref={scrollRef}>
        <div className="office-stage" style={{ width: `${zoom * 100}%`, minWidth: 840 * zoom }}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img"
            aria-label={`Isometric office floor with ${counts.total} employees: ${counts.working} working, ${counts.meeting} in the meeting room, ${counts.idle} idle, ${counts.paused} paused in the lounge.`}>
            <defs>
              <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#e2f2da" /><stop offset="1" stopColor="#c9e7bf" />
              </linearGradient>
              <radialGradient id="daylight" cx=".5" cy=".5" r=".5">
                <stop offset="0" stopColor="#fff7d6" stopOpacity=".5" />
                <stop offset=".6" stopColor="#fff7d6" stopOpacity=".18" />
                <stop offset="1" stopColor="#fff7d6" stopOpacity="0" />
              </radialGradient>
              <pattern id="floorGrid" width="30" height="19" patternUnits="userSpaceOnUse">
                <path d="M30 0H0V19" fill="none" stroke="rgba(16,24,40,.05)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={W} height={H} fill="url(#grass)" />
            {TREES.map(([x, y, s], i) => <Tree key={i} x={x} y={y} s={s} delay={-(i % 7) * 0.9} />)}
            {/* raised floor plate */}
            <polygon points={pts([P(0, 16), P(24, 16), P(24, 16, -16), P(0, 16, -16)])} fill="#b6bfcc" />
            <polygon points={pts([P(24, 0), P(24, 16), P(24, 16, -16), P(24, 0, -16)])} fill="#9fb0c2" />
            <polygon points={pts([P(0, 0), P(24, 0), P(24, 16), P(0, 16)])} fill="#fbfaf6" />
            {/* room floors (clickable) */}
            {ROOMS.map(room => (
              <polygon key={room.id} className="room-floor"
                points={pts([P(room.x, room.y), P(room.x + room.w, room.y),
                  P(room.x + room.w, room.y + room.d), P(room.x, room.y + room.d)])}
                fill={room.tint} stroke="rgba(16,24,40,.10)" strokeWidth="1"
                onClick={() => go(roomTarget(room))}>
                <title>{room.label} — open {room.kind === 'meeting' ? 'AI Meeting Room' : room.kind === 'founder' ? 'Overview' : 'Departments'}</title>
              </polygon>
            ))}
            <polygon points={pts([P(0, 0), P(24, 0), P(24, 16), P(0, 16)])} fill="url(#floorGrid)" pointerEvents="none" />
            {scene}
            <ellipse className="daylight" cx="430" cy="300" rx="430" ry="240" fill="url(#daylight)" pointerEvents="none" />
            {/* ORBIT sign by the entrance corner */}
            <g>
              <rect x="58" y="318" width="5" height="46" rx="2" fill="#667085" />
              <rect x="18" y="282" width="86" height="40" rx="9" fill="#0b1526" />
              <text x="61" y="300" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800" letterSpacing="2">ORBIT</text>
              <text x="61" y="315" textAnchor="middle" fill="#8fa5c4" fontSize="8.5" fontWeight="700" letterSpacing="2.4">AI OFFICE</text>
            </g>
          </svg>

          {/* room labels */}
          {ROOMS.map(room => {
            const [gx, gy, dy] = LABEL_POS[room.id]
            const [lx, ly] = P(gx, gy)
            const n = room.kind === 'founder' ? null : presentIn(room).length
            return <button key={room.id} className="room-label" style={{ ...pct(lx, ly + dy), zIndex: 900 }}
              onClick={() => go(roomTarget(room))}
              aria-label={`${room.label}${n !== null ? `, ${n} present` : ''} — open ${room.kind === 'meeting' ? 'AI Meeting Room' : room.kind === 'founder' ? 'Overview' : 'Departments'}`}>
              {room.label}{n !== null && <span className="room-label-count">{n}</span>}
            </button>
          })}

          {/* founder */}
          <button className="person-btn founder-btn"
            style={{ ...pct(founderPos[0], founderPos[1]), zIndex: Math.round(founderPos[1]) }}
            onClick={() => go('overview')}
            onMouseEnter={() => setHover('founder')} onMouseLeave={() => setHover(null)}
            onFocus={() => setHover('founder')} onBlur={() => setHover(null)}
            aria-label="Rabibullah Rakib, Founder — open Overview">
            <span className="person-shadow" aria-hidden />
            <span className="person-inner person-idle">
              <span className="person-avatar founder-avatar">RR<Crown size={13} className="founder-crown" /></span>
              <span className="person-name">Rabibullah · Founder</span>
            </span>
          </button>

          {/* employees */}
          {employees.map((e, idx) => {
            const spot = placement.get(e.id)
            if (!spot) return null
            const [sx, sy] = P(spot.x, spot.y)
            const walk = anim ? walkers.get(e.id) : undefined
            let style: CSSProperties = { ...pct(sx, sy), zIndex: Math.round(sy) }
            if (walk) {
              const home = pct(sx, sy)
              const way = P(spot.x, Math.min(15.2, spot.room.y + spot.room.d + .15))
              const dest = P(walk.dest[0], walk.dest[1])
              const wp = pct(way[0], way[1]), dp = pct(dest[0], dest[1])
              style = {
                ...home, zIndex: 750,
                '--x0': home.left, '--y0': home.top, '--x1': wp.left, '--y1': wp.top,
                '--x2': dp.left, '--y2': dp.top,
                animationDuration: `${walk.dur}s`, animationDelay: `${walk.delay}s`,
              } as CSSProperties
            }
            return <button key={e.id} className={`person-btn ${walk ? 'walker' : ''}`}
              style={style}
              onClick={() => openEmployee(e)}
              onMouseEnter={() => setHover(e)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(e)} onBlur={() => setHover(null)}
              aria-label={`${e.name}, ${e.role}, ${e.dept}, ${statusLabel[e.status]}, in ${spot.room.label} — open profile`}>
              <span className="person-shadow" aria-hidden />
              <span className={`person-inner person-${e.status} ${walk ? 'person-walking' : ''}`}
                style={{ animationDelay: `${-(idx % 5) * .37}s` }}>
                <span className="person-avatar" style={{ background: e.color }}>
                  {e.initials}<i className={`person-dot dot-${e.status}`} />
                </span>
                <span className="person-name">{e.name.split(' ')[0]}</span>
              </span>
            </button>
          })}
        </div>
      </div>

      <div className="office-detail" aria-live="polite">
        {hover === 'founder' ? <>
          <Avatar initials="RR" color="#2e6bf0" size={38} />
          <div className="grow"><b>Rabibullah Rakib</b> <span className="muted">· Founder · Admin</span>
            <p className="muted small">Your desk. Click to go to the Overview dashboard.</p></div>
        </> : hoverEmp ? <>
          <Avatar initials={hoverEmp.initials} color={hoverEmp.color} size={38} status={hoverEmp.status} />
          <div className="grow"><b>{hoverEmp.name}</b> <span className="muted">· {hoverEmp.role} · {hoverEmp.dept}</span>
            <p className="muted small">{hoverEmp.focus}</p></div>
          <StatusPill status={hoverEmp.status} />
          <span className="muted small office-detail-hint">Click to open profile</span>
        </> : <p className="muted small">
          Hover or tap anyone on the floor to see what they are working on. Meeting status sits in the
          Meeting Room, paused employees rest in the Lounge, everyone else is at their department desk.
        </p>}
      </div>
    </section>

    <div className="room-grid">
      {ROOMS.map(room => {
        const present = presentIn(room)
        const dept = departments.find(d => d.name === room.dept)
        const away = room.kind === 'dept'
          ? employees.filter(e => e.dept === room.dept && !present.includes(e)) : []
        const sub = room.kind === 'founder' ? 'Rabibullah Rakib · Founder'
          : room.kind === 'meeting' ? (present.length ? present.map(e => e.name).join(', ') : 'No one in a meeting right now')
          : room.kind === 'lounge' ? (present.length ? `Paused: ${present.map(e => e.name).join(', ')}` : 'Nobody paused — lounge is empty')
          : room.kind === 'kitchen' ? 'Coffee, snacks and a breather between tasks'
          : `Lead ${dept?.lead}${away.length ? ` · away: ${away.map(e => `${e.name.split(' ')[0]} (${statusLabel[e.status].toLowerCase()})`).join(', ')}` : ''}`
        return <button key={room.id} className="card room-card" onClick={() => go(roomTarget(room))}
          aria-label={`${room.label} — open ${room.kind === 'meeting' ? 'AI Meeting Room' : room.kind === 'founder' ? 'Overview' : 'Departments'}`}>
          <span className="room-card-top">
            <span className="room-card-dot" style={{ background: room.kind === 'dept' ? deptColor(room.dept) : room.kind === 'meeting' ? '#b54708' : room.kind === 'founder' ? '#2e6bf0' : '#5a9367' }} />
            <b>{room.label}</b>
            {room.kind === 'kitchen' && <Coffee size={15} className="muted" />}
            <ArrowRight size={15} className="room-card-arrow" />
          </span>
          <span className="room-card-count">
            {room.kind === 'founder' ? 'You' : room.kind === 'kitchen' ? '—' : present.length}
            <small>{room.kind === 'founder' ? ' at your desk' : room.kind === 'kitchen' ? ' ambience zone' : ` present${room.kind === 'dept' ? ` of ${employees.filter(e => e.dept === room.dept).length}` : ''}`}</small>
          </span>
          <span className="room-card-sub">{sub}</span>
          {present.length > 0 && <span className="avatar-stack">
            {present.map(e => <Avatar key={e.id} initials={e.initials} color={e.color} size={26} status={e.status} />)}
          </span>}
        </button>
      })}
    </div>
  </>
}
