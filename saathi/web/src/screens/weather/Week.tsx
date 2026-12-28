import { Eye, Sprout } from 'lucide-react'
import { useState } from 'react'
import { Tabs } from '../../components/Kit'
import { Glyph } from '../../components/Glyph'
import { skyArt } from '../../lib/art'
import { dayLong, todayIso, weekday } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Sky, SkyDay } from '../../lib/types'
import { fmt, useApp } from '../../state'

type Day = SkyDay & { et0?: number }
type Look = 'heat' | 'rain' | 'wind' | 'drink'
const round = (value: number) => Math.round(value * 10) / 10

export function Week({ sky, onShow }: { sky: Sky & { past?: Day[]; soil_temp?: number }; onShow: (index: number) => void }) {
  const { t, language } = useApp()
  const [look, setLook] = useState<Look>('heat')
  const [at, setAt] = useState(0)
  const days = sky.days.slice(0, 7) as Day[]
  const [low, high] = [Math.min(...days.map((day) => day.min)), Math.max(...days.map((day) => day.max))]
  const value = { rain: (day: Day) => day.rain, wind: (day: Day) => day.wind, drink: (day: Day) => day.et0 ?? 0, heat: (day: Day) => day.max }[look]
  const top = Math.max(look === 'rain' ? 10 : 1, ...days.map(value))
  const most = days.reduce((best, day) => (value(day) > value(best) ? day : best))
  const sum = days.reduce((all, day) => all + value(day), 0)
  const day = days[at]
  const past = (sky.past ?? []).reduce((all, row) => all + row.rain, 0)
  const say = look === 'heat' ? fmt(t.wx_week_heat, { day: weekday(most.day, language), n: Math.round(high), low: Math.round(low) }) : look === 'rain' ? (sum < 1 ? t.wx_week_dry : fmt(t.wx_week_rain, { mm: round(sum), day: weekday(most.day, language) })) : look === 'wind' ? fmt(t.wx_week_wind, { day: weekday(most.day, language), n: Math.round(most.wind) }) : fmt(t.wx_week_drink, { mm: Math.round(sum) })
  return <div className="wx-week">
    <Tabs<Look> label={t.wx_tab_week} value={look} onChange={setLook} options={[['heat', t.wx_heat], ['rain', t.wx_rain], ['wind', t.wx_wind], ['drink', t.wx_drink]]} />
    <p className="wx-lead strong">{say}</p>
    <div className={`wx-cols ${look}`} role="group" aria-label={t.sevenDays}>{days.map((row, i) => <button key={row.day} type="button" data-day={row.day} className={i === at ? 'on' : ''} aria-pressed={i === at} aria-label={`${dayLong(row.day, language)}: ${look === 'heat' ? `${Math.round(row.max)}° / ${Math.round(row.min)}°` : look === 'wind' ? `${Math.round(row.wind)} km/h` : `${round(value(row))} mm`}`} onClick={() => { haptic.tap(); setAt(i) }}>
      <small>{row.day === todayIso() ? t.today : weekday(row.day, language)}</small><Glyph of={skyArt(row.sky)} size={34} />
      <span className="wx-tube">{look === 'heat' ? <i style={{ top: `${((high - row.max) / (high - low || 1)) * 78}%`, bottom: `${((row.min - low) / (high - low || 1)) * 78}%` }} /> : <i style={{ top: `${100 - Math.max(value(row) ? 5 : 0, (value(row) / top) * 100)}%`, bottom: 0 }} />}</span>
      <b>{look === 'heat' ? `${Math.round(row.max)}°` : look === 'wind' ? Math.round(row.wind) : round(value(row))}</b><em>{look === 'heat' ? `${Math.round(row.min)}°` : look === 'wind' ? 'km/h' : 'mm'}</em></button>)}</div>
    <div className="card wx-day"><b>{dayLong(day.day, language)}</b><p>{fmt(t.wx_day_line, { low: Math.round(day.min), high: Math.round(day.max), mm: round(day.rain), wind: Math.round(day.wind) })}</p><button type="button" className="btn soft sm" onClick={() => onShow(at)}><Eye size={16} />{t.wx_see_day}</button></div>
    {sky.soil_moisture !== undefined && sky.soil_moisture !== null && <div className="wx-soil"><Sprout size={20} /><span><b>{t.wx_soil}</b><small>{fmt(t.wx_soil_line, { n: Math.round(sky.soil_moisture * 100), temp: Math.round(sky.soil_temp ?? 0) })} {fmt(t.wx_past_line, { mm: round(past) })}</small></span></div>}
    {days[2] && <p className="tiny">{fmt(t.wx_later, { day: weekday(days[2].day, language) })}</p>}
  </div>
}
