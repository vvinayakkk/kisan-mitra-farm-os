import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { addDays, dayText, gap, rupee, short } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { PricePoint } from '../../lib/types'
import { fmt, useApp } from '../../state'

const HEIGHT = 236
const FOOT = 24
const SIDE = 46

/** Price line that follows the finger, with the same days of last year and the support price behind it. */
export function ScrubChart({ data, all, msp }: { data: PricePoint[]; all: PricePoint[]; msp?: number | null }) {
  const { t, language } = useApp()
  const holder = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(340)
  const [at, setAt] = useState<number | null>(null)
  const fill = useId()
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))))
    watch.observe(holder.current!)
    return () => watch.disconnect()
  }, [])
  const last = data.length - 1
  const now = Math.min(at ?? last, last)
  const shape = useMemo(() => {
    const old = new Map(all.map((point) => [point.day, point.modal]))
    const past = data.map((point) => { for (const step of [0, 1, -1, 2, -2, 3, -3]) { const found = old.get(addDays(point.day, step - 365)); if (found) return found } return null })
    const line = [...data.map((point) => point.modal), ...past.filter((value): value is number => value !== null)]
    const support = Boolean(msp && msp > Math.min(...line) * 0.7 && msp < Math.max(...line) * 1.4)
    const values = support ? [...line, msp!] : line
    const pad = (Math.max(...values) - Math.min(...values)) * 0.12 || 50
    const [low, high] = [Math.max(0, Math.min(...values) - pad), Math.max(...values) + pad]
    const span = gap(data[0].day, data[last].day) || 1
    const x = data.map((point) => 6 + (gap(data[0].day, point.day) / span) * (width - SIDE - 12))
    const y = (value: number) => 10 + (1 - (Math.min(high, Math.max(low, value)) - low) / (high - low)) * (HEIGHT - FOOT - 18)
    const draw = (row: (number | null)[]) => row.map((value, i) => (value === null ? '' : `${i && row[i - 1] !== null ? 'L' : 'M'}${x[i].toFixed(1)} ${y(value).toFixed(1)}`)).join('')
    const band = `${data.map((point, i) => `${i ? 'L' : 'M'}${x[i].toFixed(1)} ${y(point.max).toFixed(1)}`).join('')}${data.map((_, i) => `L${x[last - i].toFixed(1)} ${y(data[last - i].min).toFixed(1)}`).join('')}Z`
    return { x, y, past, support, path: draw(data.map((point) => point.modal)), ghost: draw(past), band, ticks: [0.1, 0.5, 0.9].map((part) => low + (high - low) * part) }
  }, [data, all, msp, width, last])
  const best = data.reduce((top, point, i) => (point.modal > data[top].modal ? i : top), 0)
  const worst = data.reduce((top, point, i) => (point.modal < data[top].modal ? i : top), 0)
  const jump = (next: number) => { if (next !== now) haptic.tap(); setAt(next) }
  const read = (event: PointerEvent<SVGSVGElement>) => {
    const spot = event.clientX - event.currentTarget.getBoundingClientRect().left
    jump(shape.x.reduce((near, x, i) => (Math.abs(x - spot) < Math.abs(shape.x[near] - spot) ? i : near), 0))
  }
  const point = data[now]
  const past = shape.past[now]
  const flip = shape.x[now] > (width - SIDE) / 2
  return <div className="mk-scrub" ref={holder}>
    <div className="mk-read" aria-live="polite"><span><small>{dayText(point.day, language)}</small><strong>{rupee(point.modal)}</strong></span>
      <span><small>{t.dayRange}</small><b>{rupee(point.min)} – {rupee(point.max)}</b></span>
      <span className="old"><small>{t.mk_last_year}</small><b>{past ? rupee(past) : '—'}</b></span></div>
    <svg style={{ direction: 'ltr' }} width="100%" height={HEIGHT} role="img" aria-label={fmt(t.mk_chart_label, { low: rupee(data[worst].modal), high: rupee(data[best].modal) })} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); read(event) }} onPointerMove={(event) => event.buttons && read(event)}>
      <defs><linearGradient id={fill} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#52734d" stopOpacity=".2" /><stop offset="1" stopColor="#52734d" stopOpacity="0" /></linearGradient></defs>
      {shape.ticks.map((tick) => <g key={tick}><line x1="0" x2={width - SIDE} y1={shape.y(tick)} y2={shape.y(tick)} stroke="#e4e2da" /><text x={width} y={shape.y(tick) + 4} textAnchor="end" className="mk-axis">{short(Math.round(tick / 10) * 10)}</text></g>)}
      <path d={shape.band} fill="#52734d" opacity=".08" />
      <path d={`${shape.path}L${shape.x[last]} ${HEIGHT - FOOT}L${shape.x[0]} ${HEIGHT - FOOT}Z`} fill={`url(#${fill})`} />
      {shape.support && <><line x1="0" x2={width - SIDE} y1={shape.y(msp!)} y2={shape.y(msp!)} stroke="#b98a1f" strokeWidth="1.4" strokeDasharray="7 4" /><text x="4" y={shape.y(msp!) - 5} className="mk-axis msp">{t.msp} {rupee(msp)}</text></>}
      <path d={shape.ghost} fill="none" stroke="#c4614e" strokeWidth="1.8" strokeDasharray="1 5" strokeLinecap="round" />
      <path d={shape.path} fill="none" stroke="#365333" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
      <line x1={shape.x[now]} x2={shape.x[now]} y1="6" y2={HEIGHT - FOOT} stroke="#222822" strokeOpacity=".3" />
      <circle cx={shape.x[now]} cy={shape.y(point.modal)} r="7.5" fill="#365333" stroke="#fff" strokeWidth="3" />
      {at === null && <text x={shape.x[now] + (flip ? -12 : 12)} y={HEIGHT - FOOT - 8} textAnchor={flip ? 'end' : 'start'} className="mk-axis">{t.mk_drag}</text>}
      {[0, last].map((i) => <text key={i} x={i ? width - SIDE : 0} y={HEIGHT - 5} textAnchor={i ? 'end' : 'start'} className="mk-axis">{dayText(data[i].day, language)}</text>)}
    </svg>
    <input className="mk-day" type="range" min={0} max={last} value={now} aria-label={t.mk_day} aria-valuetext={`${dayText(point.day, language)}, ${rupee(point.modal)}`} style={{ '--at': `${(100 * now) / (last || 1)}%` } as React.CSSProperties} onChange={(event) => jump(Number(event.target.value))} />
    <div className="mk-legend"><span><i className="line" />{t.mk_this_year}</span>{shape.ghost && <span><i className="ghost" />{t.mk_last_year}</span>}{shape.support && <span><i className="msp" />{t.msp}</span>}</div>
    <div className="two mk-ends"><button type="button" onClick={() => jump(best)}><small>{t.highest}</small><b>{rupee(data[best].modal)}</b><small>{dayText(data[best].day, language)}</small></button><button type="button" onClick={() => jump(worst)}><small>{t.mk_lowest}</small><b>{rupee(data[worst].modal)}</b><small>{dayText(data[worst].day, language)}</small></button></div>
  </div>
}
