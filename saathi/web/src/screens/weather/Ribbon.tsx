import { useMemo } from 'react'
import { hourOf, todayIso, weekday } from '../../lib/format'
import type { SkyHour } from '../../lib/types'
import { useApp } from '../../state'
import { hourAt } from './sky'

const [WIDE, HIGH] = [720, 92]

/** Three days of heat and rain in one strip; the slider on top moves the time in the picture above. */
export function Ribbon({ hours, at, onChange }: { hours: SkyHour[]; at: number | null; onChange: (at: number) => void }) {
  const { t, language } = useApp()
  const last = hours.length - 1
  const { line, low, high } = useMemo(() => {
    const temps = hours.map((hour) => hour.temp)
    const [low, high] = [Math.min(...temps), Math.max(...temps)]
    return { low, high, line: hours.map((hour, i) => `${i ? 'L' : 'M'}${((i / last) * WIDE).toFixed(1)} ${(14 + (1 - (hour.temp - low) / (high - low || 1)) * 40).toFixed(1)}`).join('') }
  }, [hours, last])
  const spot = Math.round(at ?? 0)
  const starts = hours.map((hour, i) => ({ i, day: hour.time.slice(0, 10), first: i === 0 || hourAt(hour.time) === 0 })).filter((row) => row.first && last - row.i > 8)
  return <div className="wx-ribbon" dir="ltr">
    <div className="wx-strip"><svg viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none" aria-hidden>
      {hours.map((hour, i) => (hourAt(hour.time) >= 19 || hourAt(hour.time) < 6) && <rect key={hour.time} x={(i / last) * WIDE - WIDE / last / 2} width={WIDE / last + 0.6} height={HIGH} fill="#dfe5e2" />)}
      {hours.map((hour, i) => hour.chance >= 5 && <rect key={hour.time} x={(i / last) * WIDE - 3.5} width="7" y={HIGH - 4 - hour.chance * 0.3} height={4 + hour.chance * 0.3} rx="2" fill={hour.rain >= 0.2 ? '#2e759f' : '#9cc3d9'} />)}
      <path d={`${line}L${WIDE} ${HIGH}L0 ${HIGH}Z`} fill="#e2b84f" opacity=".16" /><path d={line} fill="none" stroke="#c98a2b" strokeWidth="2.600" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>
      <span className="wx-high">{Math.round(high)}°</span><span className="wx-low">{Math.round(low)}°</span>
      {at !== null && <i style={{ left: `${(at / last) * 100}%` }} />}
      <input type="range" min={0} max={last} step={1} value={spot} aria-label={t.wx_time} aria-valuetext={`${weekday(hours[spot].time.slice(0, 10), language)} ${hourOf(hours[spot].time, language)}`} onChange={(event) => onChange(Number(event.target.value))} /></div>
    <div className="wx-days-line" aria-hidden>{starts.map((row) => <span key={row.i} style={{ left: `${(row.i / last) * 100}%` }}>{row.day === todayIso() ? t.today : weekday(row.day, language)}</span>)}</div>
  </div>
}
