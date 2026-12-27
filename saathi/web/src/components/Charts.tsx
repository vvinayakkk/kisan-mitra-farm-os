import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { dayText, monthShort, rupee, short } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { PricePoint } from '../lib/types'

const UP = '#3F7D3A'
const DOWN = '#C4614E'

export function Spark({ values, up, width = 76, height = 30 }: { values: number[]; up?: boolean; width?: number; height?: number }) {
  if (values.length < 2) return <span style={{ width, height }} />
  const low = Math.min(...values)
  const range = Math.max(...values) - low || 1
  const points = values.map((value, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 3 - ((value - low) / range) * (height - 6)).toFixed(1)}`)
  const color = up ?? values.at(-1)! >= values[0] ? UP : DOWN
  return (
    <svg width={width} height={height} aria-hidden="true" className="spark">
      <polygon points={`0,${height} ${points.join(' ')} ${width},${height}`} fill={color} opacity="0.1" />
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

/** Price line with the day's low-high band. Drag to read any day. */
export function PriceChart({ data, msp, language, height = 210, labels, compact }: {
  data: PricePoint[]; msp?: number | null; language: string; height?: number; compact?: boolean; labels: { msp: string; range: string }
}) {
  const [pick, setPick] = useState<number | null>(null)
  const box = useRef<SVGSVGElement>(null)
  const holder = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(340)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))))
    watch.observe(holder.current!)
    return () => watch.disconnect()
  }, [])
  const gradient = useId()
  const right = compact ? 4 : 46
  const bottom = compact ? 4 : 22
  const shape = useMemo(() => {
    const line = data.map((p) => p.modal)
    const showMsp = Boolean(msp && msp > Math.min(...line) * 0.72 && msp < Math.max(...line) * 1.35)
    const all = [...line, ...(showMsp ? [msp!] : [])]
    const pad = (Math.max(...all) - Math.min(...all)) * 0.12 || Math.max(...all) * 0.05
    const [low, high] = [Math.min(...all) - pad, Math.max(...all) + pad]
    const first = new Date(data[0].day).getTime()
    const span = new Date(data.at(-1)!.day).getTime() - first || 1
    const x = (day: string) => ((new Date(day).getTime() - first) / span) * (width - right)
    const y = (value: number) => 8 + (1 - (Math.min(high, Math.max(low, value)) - low) / (high - low)) * (height - bottom - 12)
    const path = data.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.modal).toFixed(1)}`).join('')
    const band = `${data.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.max).toFixed(1)}`).join('')}${[...data].reverse().map((p) => `L${x(p.day).toFixed(1)} ${y(p.min).toFixed(1)}`).join('')}Z`
    return { x, y, path, band, low, high, showMsp, ticks: [0.12, 0.5, 0.88].map((k) => low + (high - low) * k) }
  }, [data, msp, height, bottom, right, width])
  const last = data.length - 1
  const at = pick ?? last
  const color = data[last].modal >= data[0].modal ? UP : DOWN
  const read = (event: PointerEvent) => {
    if (compact) return
    const rect = box.current!.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * width
    let best = 0
    data.forEach((p, i) => { if (Math.abs(shape.x(p.day) - x) < Math.abs(shape.x(data[best].day) - x)) best = i })
    if (best !== pick) haptic.tap()
    setPick(best)
  }
  const dates = [0, 0.5, 1].map((k) => data[Math.round(k * last)])
  return (
    <div className="chart" dir="ltr" ref={holder}>
      {!compact && <div className="chart-read" aria-live="polite">
        <b>{rupee(data[at].modal)}</b><span>{dayText(data[at].day, language)}</span>
        <span className="faint">{labels.range} {rupee(data[at].min)} – {rupee(data[at].max)}</span>
      </div>}
      <svg ref={box} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={`${rupee(data[0].modal)} – ${rupee(data[last].modal)}`}
        onPointerDown={(event) => { if (!compact) event.currentTarget.setPointerCapture(event.pointerId); read(event) }} onPointerMove={(event) => event.buttons && read(event)}
        onPointerUp={() => setPick(null)} onPointerCancel={() => setPick(null)} style={{ touchAction: 'pan-y' }}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".26" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {!compact && shape.ticks.map((tick) => <g key={tick}>
          <line x1="0" x2={width - right} y1={shape.y(tick)} y2={shape.y(tick)} stroke="#E4E2DA" strokeDasharray="2 5" />
          <text x={width} y={shape.y(tick) + 3.5} textAnchor="end" className="axis">{short(Math.round(tick / 10) * 10)}</text>
        </g>)}
        {!compact && <path d={shape.band} fill={color} opacity="0.09" />}
        <path d={`${shape.path}L${width - right} ${height - bottom}L0 ${height - bottom}Z`} fill={`url(#${gradient})`} />
        {shape.showMsp && <g>
          <line x1="0" x2={width - right} y1={shape.y(msp!)} y2={shape.y(msp!)} stroke="#B98A1F" strokeWidth="1.3" strokeDasharray="6 4" />
          {!compact && <text x="4" y={shape.y(msp!) - 5} className="axis" style={{ fill: '#94690B', fontWeight: 600 }}>{labels.msp} {rupee(msp)}</text>}
        </g>}
        <path d={shape.path} className="chart-line" fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" pathLength="1" />
        {!compact && pick !== null && <line x1={shape.x(data[at].day)} x2={shape.x(data[at].day)} y1="4" y2={height - bottom} stroke="#222822" strokeOpacity=".35" />}
        <circle cx={shape.x(data[at].day)} cy={shape.y(data[at].modal)} r="4.6" fill={color} stroke="#fff" strokeWidth="2.2" />
        {!compact && dates.map((p, i) => <text key={i} x={i === 0 ? 0 : i === 1 ? (width - right) / 2 : width - right} y={height - 4} textAnchor={['start', 'middle', 'end'][i] as 'start'} className="axis">{dayText(p.day, language)}</text>)}
      </svg>
    </div>
  )
}

export function Bars({ rows, language }: { rows: { month: string; income: number; expense: number }[]; language: string }) {
  const top = Math.max(1, ...rows.flatMap((row) => [row.income, row.expense]))
  return (
    <div className="bars" dir="ltr">
      {rows.slice(-6).map((row) => (
        <div key={row.month}>
          <span className="bars-pair">
            <i style={{ height: `${(100 * row.income) / top}%`, background: 'var(--sage)' }} />
            <i style={{ height: `${(100 * row.expense) / top}%`, background: '#D98B6A' }} />
          </span>
          <small>{monthShort(Number(row.month.slice(5)), language)}</small>
        </div>
      ))}
    </div>
  )
}

const TONES = ['#52734D', '#E2B84F', '#C4614E', '#6E9FB3', '#A9C49A', '#8D6BA8', '#D98B6A', '#59665A', '#3E8E85', '#B7B09A']
export function Donut({ rows, centre, label }: { rows: { name: string; amount: number; text: string }[]; centre: string; label: string }) {
  const total = rows.reduce((sum, row) => sum + row.amount, 0) || 1
  let turn = 0
  return (
    <div className="donut">
      <svg viewBox="0 0 42 42" width="132" height="132" role="img" aria-label={label}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--mist)" strokeWidth="5" />
        {rows.map((row, i) => {
          const share = (100 * row.amount) / total
          const node = <circle key={row.name} cx="21" cy="21" r="15.9" fill="none" stroke={TONES[i % TONES.length]} strokeWidth="5" pathLength="100" strokeDasharray={`${Math.max(0, share - 0.8)} ${100 - Math.max(0, share - 0.8)}`} strokeDashoffset={25 - turn} />
          turn += share
          return node
        })}
        <text x="21" y="22.6" textAnchor="middle" fontSize="5" fontWeight="700" fill="var(--ink)">{centre}</text>
      </svg>
      <ul>{rows.slice(0, 5).map((row, i) => <li key={row.name}><i style={{ background: TONES[i % TONES.length] }} />{row.text}<b>{short(row.amount)}</b></li>)}</ul>
    </div>
  )
}

export function Ring({ percent, size = 58, children, color = 'var(--sage)' }: { percent: number; size?: number; children?: React.ReactNode; color?: string }) {
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
        <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--mist)" strokeWidth="3.2" />
        <circle cx="18" cy="18" r="15.9" fill="none" stroke={color} strokeWidth="3.2" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.max(1, percent)} 100`} transform="rotate(-90 18 18)" />
      </svg>
      <span>{children}</span>
    </span>
  )
}

export function TempLine({ days, language }: { days: { day: string; min: number; max: number }[]; language: string }) {
  const low = Math.min(...days.map((d) => d.min))
  const range = Math.max(...days.map((d) => d.max)) - low || 1
  return <div className="temps" aria-hidden="true" lang={language}>{days.map((d) => <i key={d.day} style={{ marginTop: `${(1 - (d.max - low) / range) * 34}px`, height: `${Math.max(10, ((d.max - d.min) / range) * 34)}px` }} />)}</div>
}
