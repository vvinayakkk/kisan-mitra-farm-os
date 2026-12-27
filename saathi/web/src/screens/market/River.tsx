import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useRef, type PointerEvent } from 'react'
import { Icon } from '../../components/Glyph'
import { cropArt } from '../../lib/art'
import type { Ticker } from '../../lib/types'
import { fmt, useApp } from '../../state'

const STEP = 82
const WATER = 214
export const weekOf = (row: Ticker) => row.near?.week ?? row.week
export const priceOf = (row: Ticker) => row.near?.modal ?? row.price
const calm = (row: Ticker) => Math.abs(weekOf(row)) < 0.5

/** Every crop floats by what its price did this week: risers fly, fallers sink, steady ones sit on the water. */
export function River({ rows, own, picked, onPick }: { rows: Ticker[]; own: string[]; picked?: string; onPick: (crop: string) => void }) {
  const { t, cropName } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const columns = useMemo(() => {
    const order = (list: Ticker[]) => [...list].sort((a, b) => Number(own.includes(b.crop)) - Number(own.includes(a.crop)) || Math.abs(weekOf(b)) - Math.abs(weekOf(a)))
    const up = order(rows.filter((row) => !calm(row) && weekOf(row) > 0))
    const down = order(rows.filter((row) => !calm(row) && weekOf(row) < 0))
    const pairs = Array.from({ length: Math.max(up.length, down.length) }, (_, i) => [up[i], down[i]].filter(Boolean))
    const flat = order(rows.filter(calm)).map((row) => [row])
    return flat.reduce((all, one, i) => { all.splice(Math.min(all.length, 3 + i * 3), 0, one); return all }, pairs)
  }, [rows, own])
  const start = (event: PointerEvent) => { if (event.pointerType === 'mouse') drag.current = { x: event.clientX, left: box.current!.scrollLeft, moved: false } }
  const move = (event: PointerEvent) => {
    if (!drag.current) return
    const by = event.clientX - drag.current.x
    if (Math.abs(by) > 5) drag.current.moved = true
    box.current!.scrollLeft = drag.current.left - by
  }
  const slide = (way: number) => box.current?.scrollBy({ left: way * box.current.clientWidth * 0.8, behavior: 'smooth' })
  const width = Math.max(340, columns.length * STEP + 24)
  const wave = (y: number, tall: number, shift: number) => `M${-60 - shift} ${y}${Array.from({ length: Math.ceil(width / 60) + 24 }, () => `q15 ${-tall} 30 0t30 0`).join('')}V420H-200Z`
  return <div className="mk-river">
    <div className="mk-side up" aria-hidden>{t.mk_rising}</div><div className="mk-side down" aria-hidden>{t.mk_falling}</div>
    <div className="mk-flow" ref={box} dir="ltr" onPointerDown={start} onPointerMove={move} onPointerUp={() => window.setTimeout(() => { drag.current = null })} onPointerLeave={() => { drag.current = null }}>
      <div className="mk-strip" style={{ width }}>
        <svg className="mk-scene" width="100%" height="426" aria-hidden>
          <g fill="#dfe8cf">{Array.from({ length: Math.ceil(width / 260) + 5 }, (_, i) => <ellipse key={i} cx={i * 260 + 40} cy="222" rx="190" ry={46 + (i % 3) * 16} />)}</g>
          <path className="mk-wave" d={wave(WATER, 5, 0)} fill="#cfdfd6" /><path className="mk-wave slow" d={wave(WATER + 9, 4, 30)} fill="#bdd3ca" opacity=".75" />
        </svg>
        {columns.map((column, i) => column.map((row) => {
          const week = weekOf(row)
          const far = Math.sqrt(Math.min(40, Math.abs(week)) / 40)
          const flat = calm(row)
          const y = flat ? WATER - 4 : week > 0 ? 148 - far * 84 : WATER + 50 + far * 66
          const rope = flat ? null : week > 0 ? { top: y + 62, height: Math.max(0, WATER - y - 62) } : { top: WATER, height: y - 28 - WATER }
          const text = `${cropName(row.crop)}, ${flat ? t.mk_steady : fmt(week > 0 ? t.mk_up_by : t.mk_down_by, { n: Math.abs(week).toFixed(1) })}`
          return <div key={row.crop} style={{ left: 12 + i * STEP + STEP / 2 }} className={`mk-float ${flat ? 'flat' : week > 0 ? 'up' : 'down'}`}>
            {rope && <i className="mk-rope" style={rope} />}
            <button type="button" className={`${own.includes(row.crop) ? 'own' : ''} ${picked === row.crop ? 'on' : ''}`} style={{ top: y - 28, animationDelay: `${-(i % 7) * 0.7}s` }} aria-label={text} aria-pressed={picked === row.crop} onClick={() => { if (!drag.current?.moved) onPick(row.crop) }}>
              <span><Icon name={cropArt(row.crop)} size={27} /></span><b>{cropName(row.crop)}</b><em>{flat ? '=' : `${week > 0 ? '▲' : '▼'} ${Math.abs(week).toFixed(0)}%`}</em>
            </button></div>
        }))}
      </div>
    </div>
    <button type="button" className="mk-go left" aria-label={t.mk_left} onClick={() => slide(-1)}><ChevronLeft size={20} /></button>
    <button type="button" className="mk-go right" aria-label={t.mk_right} onClick={() => slide(1)}><ChevronRight size={20} /></button>
  </div>
}
