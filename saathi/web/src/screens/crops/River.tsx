import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Icon } from '../../components/Glyph'
import { addDays, dayText, gap, monthText, todayIso, weekday } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Task } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { cropArt } from '../../lib/art'
import { press } from './lib'
import { isWet, taskArt, type Work } from './work'

const DAY = 23
const TOP = 134
const bank = (x: number) => TOP + Math.sin(x / 118) * 17
const LANES = [-46, 48, -84, 86]

/** The season as a river with the farmer's work moored along it. Pull a work along the water to change its day. */
export function River({ work, day, setDay, open, setOpen }: { work: Work; day: string; setDay: (day: string) => void; open: string; setOpen: (id: string) => void }) {
  const { t, tr, home, language, crops, cropName } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const today = todayIso()
  const first = addDays(today, -14)
  const last = [...work.tasks.map((task) => task.day), ...(home?.crops ?? []).map((crop) => crop.harvest), addDays(today, 42)].sort().at(-1)!
  const days = Math.min(400, gap(first, last) + 8)
  const width = days * DAY
  const x = (value: string) => (gap(first, value) + 0.5) * DAY
  const [pull, setPull] = useState<{ id: string; x: number; from: number; moved: boolean } | null>(null)
  useEffect(() => { box.current?.scrollTo({ left: x(today) - 90 }) }, [])
  useEffect(() => { const node = box.current; if (!node) return; const at = x(day); if (at < node.scrollLeft + 30 || at > node.scrollLeft + node.clientWidth - 30) node.scrollTo({ left: at - node.clientWidth / 2, behavior: 'smooth' }) }, [day])
  const water = useMemo(() => Array.from({ length: Math.ceil(width / 12) + 1 }, (_, i) => `${i ? 'L' : 'M'}${i * 12} ${bank(i * 12).toFixed(1)}`).join(''), [width])
  const placed = useMemo(() => {
    const ends = LANES.map(() => -99)
    return [...work.tasks].filter((task) => task.day >= first).sort((a, b) => a.day.localeCompare(b.day)).map((task) => {
      const at = x(task.day)
      let lane = ends.findIndex((end) => at - end >= 38)
      if (lane < 0) lane = -1
      else ends[lane] = at
      return { task, at, lane }
    })
  }, [work.tasks, first])
  const hidden = placed.filter((item) => item.lane < 0)
  const point = (event: PointerEvent<Element>) => event.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft
  const drag = (task: Task, at: number) => ({
    onPointerDown: (event: PointerEvent<Element>) => { event.currentTarget.setPointerCapture(event.pointerId); setPull({ id: task.id, x: at, from: point(event), moved: false }) },
    onPointerMove: (event: PointerEvent<Element>) => { if (pull?.id !== task.id) return; const to = at + point(event) - pull.from; if (!pull.moved && Math.abs(to - at) < 7) return; if (Math.floor(to / DAY) !== Math.floor(pull.x / DAY)) haptic.tap(); setPull({ ...pull, x: Math.max(x(today), to), moved: true }) },
    onPointerUp: () => { if (pull?.moved) { const to = addDays(first, Math.floor(pull.x / DAY)); if (to !== task.day) { void work.move([task], to); setDay(to) } } setPull(null) },
    onPointerCancel: () => setPull(null),
  })
  const pulled = pull?.moved ? addDays(first, Math.floor(pull.x / DAY)) : null
  return <div className="cl-river" ref={box} tabIndex={0} aria-label={t.cl_season}>
    <svg width={width} height="256" viewBox={`0 0 ${width} 256`} role="group" aria-label={t.cl_season}>
      {Array.from({ length: Math.ceil(days / 30) + 2 }, (_, i) => { const date = new Date(`${first.slice(0, 7)}-01T12:00:00`); date.setMonth(date.getMonth() + i); return date.toISOString().slice(0, 10) }).filter((value) => value >= first && x(value) < width).map((value) => <g key={value}><path d={`M${x(value) - DAY / 2} 0V256`} stroke="#d9d3c0" strokeDasharray="3 5" /><text x={x(value) - DAY / 2 + 8} y="18" fontSize="13" fontWeight="700" fill="var(--forest)">{monthText(value, language)}</text></g>)}
      {Array.from({ length: Math.floor(width / 170) }, (_, i) => { const at = 60 + i * 170; const side = i % 2 ? 1 : -1; const y = bank(at) + side * 25; return <path key={i} d={`M${at} ${y}q-3 -7 -7 -9M${at} ${y}v-11M${at} ${y}q3 -7 7 -9`} stroke="var(--leaf)" strokeWidth="1.8" fill="none" strokeLinecap="round" /> })}
      <path d={water} stroke="#dcd4bd" strokeWidth="38" fill="none" /><path d={water} stroke="#bcd8e2" strokeWidth="30" fill="none" /><path d={water} stroke="#fff" strokeWidth="1.4" strokeDasharray="16 22" opacity=".75" fill="none" className="cl-flow" />
      <rect x="0" y="0" width={x(today) - DAY / 2} height="256" fill="var(--bg)" opacity=".62" pointerEvents="none" />
      {(home?.weather?.days ?? []).filter(isWet).map((sky) => <g key={sky.day} aria-hidden="true"><rect x={x(sky.day) - DAY / 2} y="26" width={DAY} height="212" fill="#4d92bd" opacity=".12" /><g transform={`translate(${x(sky.day) - 9} 28)`} color="#33789f"><Icon name="rain" size={18} /></g></g>)}
      {Array.from({ length: days }, (_, i) => { const value = addDays(first, i); const at = x(value); const on = value === day; const week = new Date(`${value}T12:00:00`).getDay() === 1; return <g key={value} onClick={() => setDay(value)} aria-hidden="true"><rect x={at - DAY / 2} y={bank(at) - 18} width={DAY} height="36" fill="transparent" />{on && <circle cx={at} cy={bank(at)} r="13" fill="var(--forest)" />}<text x={at} y={bank(at) + 4} textAnchor="middle" fontSize={week || on ? 12 : 11} fontWeight={week || on || value === today ? 700 : 500} fill={on ? '#fff' : value === today ? 'var(--clay)' : '#35606f'}>{Number(value.slice(8))}</text></g> })}
      {(home?.crops ?? []).filter((crop) => crop.harvest >= first).map((crop) => { const at = x(crop.harvest); return <g key={crop.id} aria-hidden="true"><path d={`M${at} ${bank(at) - 14}V212`} stroke="var(--sun)" strokeWidth="2" transform={`translate(0 0)`} /><rect x={at - 2} y="216" width={Math.max(64, cropName(crop.crop).length * 7 + 34)} height="24" rx="12" fill="var(--sun)" /><g transform={`translate(${at + 5} 221)`} color="var(--ink)"><Icon name={cropArt(crop.crop)} size={14} /></g><text x={at + 23} y="232" fontSize="11" fontWeight="600" fill="var(--ink)">{cropName(crop.crop)}</text></g> })}
      <g pointerEvents="none"><path d={`M${x(today)} 40V${bank(x(today)) - 16}`} stroke="var(--clay)" strokeWidth="2" /><rect x={x(today) - 26} y="26" width="52" height="20" rx="10" fill="var(--clay)" /><text x={x(today)} y="40" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff">{t.today}</text></g>
      {placed.filter((item) => item.lane >= 0).map(({ task, at, lane }) => {
        const moving = pull?.id === task.id && pull.moved
        const cx = moving ? pull.x : at
        const cy = bank(at) + LANES[lane]
        const tone = crops.find((crop) => crop.id === task.crop)?.color ?? 'var(--leaf)'
        const on = open === task.id
        return <g key={task.id} className="cl-pin" {...press(() => { setOpen(task.id); setDay(task.day) })} {...drag(task, at)} aria-pressed={on} aria-label={`${tr(task.title)}, ${dayText(task.day, language)}`}>
          <path d={`M${cx} ${cy + (LANES[lane] < 0 ? 16 : -16)}L${cx} ${bank(cx) + (LANES[lane] < 0 ? -14 : 14)}`} stroke={tone} strokeWidth="2" />
          <circle cx={cx} cy={cy} r="21" fill="transparent" /><circle cx={cx} cy={cy} r={on || moving ? 19 : 16.5} fill={on || moving ? 'var(--forest)' : '#fff'} stroke={tone} strokeWidth="2.4" />
          <g transform={`translate(${cx - 9} ${cy - 9})`} color={on || moving ? '#fff' : 'var(--forest)'}><Icon name={taskArt(task)} size={18} /></g>
          {moving && pulled && <g><rect x={cx - 38} y={cy - 46} width="76" height="22" rx="11" fill="var(--ink)" /><text x={cx} y={cy - 31} textAnchor="middle" fontSize="11.500" fontWeight="600" fill="#fff">{weekday(pulled, language)} {dayText(pulled, language)}</text></g>}
        </g>
      })}
      {[...new Set(hidden.map((item) => item.task.day))].map((value) => <g key={value} {...press(() => setDay(value))} aria-label={fmt(t.cl_moreOn, { n: hidden.filter((item) => item.task.day === value).length, day: dayText(value, language) })}><circle cx={x(value) + 15} cy={bank(x(value)) + 16} r="10" fill="var(--ink)" /><text x={x(value) + 15} y={bank(x(value)) + 20} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">+{hidden.filter((item) => item.task.day === value).length}</text></g>)}
    </svg>
  </div>
}
