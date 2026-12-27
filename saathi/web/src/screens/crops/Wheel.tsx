import { ChevronLeft, ChevronRight, Hand } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Chips } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { gap, monthShort, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { CropInfo } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { monthOf, press, sowMonths, useDrag, useHint } from './lib'

const GROUPS = { all: ['vegetable', 'cereal', 'pulse', 'oilseed', 'spice', 'fibre', 'cash', 'fruit'], veg: ['vegetable'], grain: ['cereal'], pulse: ['pulse', 'oilseed'], cash: ['spice', 'fibre', 'cash'], fruit: ['fruit'] } as const
type Group = keyof typeof GROUPS
const C = 180
const spot = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [C + Math.cos(a) * r, C + Math.sin(a) * r] as const }
const arc = (from: number, to: number, r: number) => { const [x, y] = spot(from, r); const [ex, ey] = spot(to, r); return `M${x.toFixed(2)} ${y.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}` }
const yearTurn = (day: string) => (gap(`${day.slice(0, 4)}-01-01`, day) / 365) * 360
const wrap = (deg: number) => ((deg % 360) + 360) % 360
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The farming year as a wheel. The month at the top is the sowing month; every strip runs from sowing to harvest. */
export function Wheel({ picked, onPick, onMine }: { picked: string; onPick: (crop: string) => void; onMine: (id: string) => void }) {
  const { t, crops, home, cropName, language } = useApp()
  const [group, setGroup] = useState<Group>('all')
  const [turn, setTurn] = useState(() => (monthOf(todayIso()) - 0.5) * 30)
  const [hint, used] = useHint('wheel')
  const grab = useRef<{ angle: number; turn: number; tap: number | null } | null>(null)
  const frame = useRef(0)
  const now = useRef(turn)
  now.current = turn
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const month = Math.floor(wrap(turn) / 30) + 1
  const last = useRef(month)
  useEffect(() => { if (last.current !== month) { last.current = month; haptic.tap() } }, [month])

  const glide = (to: number) => {
    cancelAnimationFrame(frame.current)
    if (calm()) return setTurn(to)
    const from = now.current
    const start = performance.now()
    const tick = (at: number) => {
      const share = Math.min(1, (at - start) / 380)
      setTurn(from + (to - from) * (1 - (1 - share) ** 3))
      if (share < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }
  const step = (by: number) => { used(); glide((Math.floor(now.current / 30) + 0.5 + by) * 30) }
  const drag = useDrag((x, y) => {
    const angle = (Math.atan2(y - C, x - C) * 180) / Math.PI
    if (!grab.current) { cancelAnimationFrame(frame.current); grab.current = { angle, turn: now.current, tap: Math.hypot(x - C, y - C) > 144 ? angle + 90 : null }; return }
    let by = angle - grab.current.angle
    if (by > 180) by -= 360
    if (by < -180) by += 360
    const far = Math.abs(by) > 0.8
    grab.current = { angle, turn: grab.current.turn - by, tap: far ? null : grab.current.tap }
    if (far) used()
    setTurn(grab.current.turn)
  }, () => {
    const tap = grab.current?.tap ?? null
    grab.current = null
    const jump = tap === null ? 0 : wrap(tap + 180) - 180
    glide((Math.floor((now.current + jump) / 30) + 0.5) * 30)
  })

  const shown = useMemo(() => crops.filter((crop) => (GROUPS[group] as readonly string[]).includes(crop.category) && sowMonths(crop).has(month)).sort((a, b) => a.days - b.days), [crops, group, month])
  const total = (key: Group) => crops.filter((crop) => (GROUPS[key] as readonly string[]).includes(crop.category) && sowMonths(crop).has(month)).length
  const mine = (home?.crops ?? []).slice(0, 4)
  const drawn = shown.length > 12 ? [...shown.filter((crop) => crop.id === picked), ...shown.filter((crop) => crop.id !== picked)].slice(0, 12).sort((a, b) => a.days - b.days) : shown
  const thick = Math.min(20, 66 / Math.max(1, drawn.length))
  const strip = (crop: CropInfo, i: number) => {
    const r = 80 + thick * (i + 0.5)
    const end = Math.min(348, (crop.days / 365) * 360)
    const label = 14 + (i % 4) * (1900 / r)
    const [x, y] = spot(label, r)
    const on = picked === crop.id
    return <g key={crop.id} className={`cr-strip ${on ? 'on' : picked && shown.some((item) => item.id === picked) ? 'dim' : ''}`} {...press(() => onPick(crop.id))} aria-label={fmt(t.cr_stripLabel, { crop: cropName(crop.id), n: crop.days })}>
      <path d={arc(0, end, r)} stroke={crop.color} strokeWidth={Math.max(3.5, thick - 2.5)} strokeLinecap="round" fill="none" />
      <circle cx={spot(end, r)[0]} cy={spot(end, r)[1]} r={Math.max(2.4, thick / 5)} fill="#fff" />
      <circle cx={x} cy={y} r="10" fill="#fff" stroke={crop.color} strokeWidth="1.6" />
      <g transform={`translate(${x - 6.5} ${y - 6.5})`} color="var(--ink)"><Icon name={cropArt(crop.id)} size={13} /></g>
    </g>
  }
  const today = yearTurn(todayIso())

  return <section className="cr-wheel card" aria-label={t.cr_wheel}>
    <svg viewBox="0 0 360 366" role="group" aria-label={t.cr_wheel}>
      <g {...drag} aria-hidden="true">
        <circle cx={C} cy={C} r="176" fill="#fff" />
        {Array.from({ length: 12 }, (_, i) => {
          const from = i * 30 - turn
          const [x, y] = spot(from + 15, 160)
          const on = i + 1 === month
          return <g key={i}><path d={arc(from + 0.7, from + 29.3, 160)} stroke={on ? 'var(--forest)' : 'var(--mist)'} strokeWidth="26" fill="none" /><text x={x} y={y + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill={on ? '#fff' : 'var(--forest)'}>{monthShort(i + 1, language).slice(0, 4)}</text>
            <path d={`M${spot(from, 145).join(' ')}L${spot(from, 78).join(' ')}`} stroke="var(--line)" strokeDasharray="2 4" /></g>
        })}
      </g>
      {drawn.map(strip)}
      <circle cx={C} cy={C} r="76" fill="var(--bg)" pointerEvents="none" />
      {mine.map((crop, i) => {
        const from = yearTurn(crop.sown) - turn
        const span = Math.min(345, (crop.days / 365) * 360)
        const r = 71 - i * 7.5
        const color = crops.find((item) => item.id === crop.crop)?.color ?? 'var(--sage)'
        return <g key={crop.id} {...press(() => onMine(crop.id))} aria-label={fmt(t.cr_mineLabel, { crop: cropName(crop.crop), n: crop.percent })}><path d={arc(from, from + span, r)} stroke="#dcdacf" strokeWidth="5" strokeLinecap="round" fill="none" /><path d={arc(from, from + Math.max(2, (span * crop.percent) / 100), r)} stroke={color} strokeWidth="5" strokeLinecap="round" fill="none" /></g>
      })}
      <g pointerEvents="none"><path d={`M${spot(today - turn, 146).join(' ')}L${spot(today - turn, 44).join(' ')}`} stroke="var(--clay)" strokeWidth="1.6" /><circle cx={spot(today - turn, 146)[0]} cy={spot(today - turn, 146)[1]} r="4.5" fill="var(--clay)" stroke="#fff" strokeWidth="1.5" />
        <path d="M172 0h16l-8 12z" fill="var(--forest)" />
        <text x={C} y={C - 2} textAnchor="middle" fontSize="21" fontWeight="700" fill="var(--ink)">{shown.length}</text><text x={C} y={C + 14} textAnchor="middle" fontSize="11" fill="var(--muted)">{t.cr_toSow}</text></g>
    </svg>
    <div className="cr-wheel-steps"><button type="button" className="icon-btn soft" aria-label={t.before} onClick={() => step(-1)}><ChevronLeft size={20} /></button><b aria-live="polite">{fmt(t.cr_sowIn, { month: monthShort(month, language) })}</b><button type="button" className="icon-btn soft" aria-label={t.after} onClick={() => step(1)}><ChevronRight size={20} /></button></div>
    {hint && <p className="cr-hint"><Hand size={16} />{t.cr_wheelHint}</p>}
    <Chips label={t.category} options={(Object.keys(GROUPS) as Group[]).map((key) => [key, `${t[`cr_g_${key}`]} ${total(key)}`])} value={group} onChange={setGroup} />
    <div className="cr-names">{shown.length ? shown.map((crop) => <button key={crop.id} type="button" className={picked === crop.id ? 'on' : ''} aria-pressed={picked === crop.id} onClick={() => onPick(crop.id)}><i style={{ background: crop.color }} />{cropName(crop.id)}</button>) : <p className="soft-line">{t.cr_noneMonth}</p>}</div>
    {mine.length > 0 && <p className="tiny cr-key"><span><i className="line" />{t.today}</span><span><i className="ring" />{t.myCrops}</span></p>}
  </section>
}
