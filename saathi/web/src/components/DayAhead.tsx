import { AlarmClock, BarChart3, CalendarCheck2, ChevronRight, CloudSun, Sprout, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../lib/api'
import { clock, dayText, mandi, rupee } from '../lib/format'
import type { Ticker } from '../lib/types'
import { fmt, useApp, type Place } from '../state'
import { Sheet } from './Sheet'

export function DayAhead() {
  const { t, tr, home, language, go, cropName } = useApp()
  const [open, setOpen] = useState(false)
  const { data: board } = useData<{ rows: Ticker[] }>(open ? '/market/board' : null)
  const task = home?.tasks[0]
  const price = board?.rows[0]
  const sky = home?.weather
  const crop = home?.crops[0]
  const row = (Icon: LucideIcon, to: Place, title: string, note?: string) => <button key={to.route} className="list-row" onClick={() => { setOpen(false); go(to.route, { crop: to.crop }) }}><Icon size={19} color="var(--forest)" /><div className="grow">{note ? <><div className="strong">{title}</div><div className="small ellipsis">{note}</div></> : <div className="small">{title}</div>}</div><ChevronRight size={18} color="var(--faint)" /></button>
  return <>
    <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label={t.aheadTitle} title={t.aheadTitle} data-tour="ahead"><CalendarCheck2 size={21} /></button>
    <Sheet open={open} onClose={() => setOpen(false)} label={t.aheadTitle}>
      <h2 className="subtitle">{t.aheadTitle}</h2>
      {task ? row(AlarmClock, { route: 'calendar' }, tr(task.title), [dayText(task.day, language), task.time && clock(task.time, language), task.crop && cropName(task.crop)].filter(Boolean).join(' · ')) : row(AlarmClock, { route: 'calendar' }, t.noWork)}
      {price && row(BarChart3, { route: 'price', crop: price.crop }, `${cropName(price.crop)} ${rupee(price.near?.modal ?? price.price)} / ${tr('quintal')}`, price.near ? mandi(price.near.name) : t.stateMiddle)}
      {sky && row(CloudSun, { route: 'weather' }, `${Math.round(sky.now.temp)}° · ${t[`sky_${sky.now.sky}` as 'sky_clear']}`, sky.warnings[0] ? t[`warn_${sky.warnings[0].kind}` as 'warn_heat'] : `${t.rainToday} ${sky.days[0].rain} mm`)}
      {crop && row(Sprout, { route: 'crops' }, cropName(crop.crop), fmt(t.dayOf, { day: Math.max(0, crop.age), days: crop.days }))}
    </Sheet>
  </>
}
