import { CalendarPlus, Check, CloudRain, Droplets, FlaskConical, Moon, ShoppingBasket, Sprout, SprayCan, Sun, Thermometer, Wind, type LucideIcon } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { clock, dayLong, hourOf, todayIso, weekday, weekdayLetter } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Sky } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Verdict } from '../../components/Kit'
import { hourAt, JOBS, type JobName, type Letter, type Plan } from './sky'
import { Added, useWork } from './work'

const ART: Record<JobName, LucideIcon> = { spray: SprayCan, water: Droplets, harvest: ShoppingBasket, sow: Sprout, dry: Sun, feed: FlaskConical }
const WHY: Record<Letter, LucideIcon> = { g: Check, n: Moon, r: CloudRain, w: Wind, c: Wind, h: Thermometer, d: Droplets }

export function Planner({ sky, plan, crop }: { sky: Sky; plan: Plan; crop?: string }) {
  const { t, language } = useApp()
  const work = useWork()
  const days = sky.days.slice(0, 7)
  const [job, setJob] = useState<JobName>('spray')
  const [at, setAt] = useState(() => Math.max(0, plan.spray.days.indexOf('g')))
  const [hour, setHour] = useState<string | null>(null)
  const letter = (name: JobName, i: number) => (plan[name].days[i] ?? 'n') as Letter
  const why = (code: Letter) => t[`wx_why_${code}` as 'wx_why_g']
  const dayName = (i: number) => (days[i].day === todayIso() ? t.today : weekday(days[i].day, language))
  const pick = (name: JobName, i: number) => { haptic.tap(); setJob(name); setAt(i); setHour(null) }
  const day = days[at]
  const slots = sky.hours.map((row, i) => ({ ...row, code: (plan[job].hours[i] ?? 'n') as Letter })).filter((row) => row.time.startsWith(day.day))
  const daylight = slots.filter((row) => hourAt(row.time) >= 5 && hourAt(row.time) <= 20)
  const good = daylight.filter((row) => row.code === 'g')
  const known = daylight.length >= 12 || at === 0
  const chosen = daylight.find((row) => row.time === hour) ?? good[0]
  const code = letter(job, at)
  const next = [...plan[job].days].findIndex((value, i) => i > at && value === 'g')
  const time = known ? chosen?.time.slice(11, 16) ?? '07:00' : '07:00'
  const window = good.length ? fmt(t.wx_best, { from: hourOf(good[0].time, language), to: clock(`${hourAt((good.find((row, i) => hourAt(good[i + 1]?.time ?? '') !== hourAt(row.time) + 1) ?? good.at(-1)!).time) + 1}:00`, language) }) : ''
  return <div className="wx-plan">
    <p className="wx-lead">{t.wx_plan_hint}</p>
    <div className="wx-grid" style={{ '--days': days.length } as CSSProperties} role="group" aria-label={t.wx_tab_work}>
      <span /> {days.map((row, i) => <small key={row.day} className={i === at ? 'on' : ''} aria-label={dayName(i)}>{weekdayLetter(row.day, language)}<b>{Number(row.day.slice(8))}</b></small>)}
      {JOBS.map((name) => { const Art = ART[name]; return [
        <button key={name} type="button" className={`wx-job ${name === job ? 'on' : ''}`} aria-pressed={name === job} onClick={() => pick(name, Math.max(0, plan[name].days.indexOf('g')))}><Art size={18} /><span>{t[`wx_job_${name}`]}</span></button>,
        ...days.map((row, i) => { const mark = letter(name, i); const Icon = WHY[mark]; return <button key={name + row.day} type="button" className={`wx-cell ${mark === 'g' ? 'good' : mark === 'r' ? 'wet' : mark === 'n' ? 'off' : 'poor'} ${name === job && i === at ? 'on' : ''}`} aria-label={fmt(t.wx_cell, { job: t[`wx_job_${name}`], day: dayName(i), why: mark === 'n' ? t.wx_pass : why(mark) })} onClick={() => pick(name, i)}><Icon size={15} strokeWidth={2.4} /></button> }),
      ] })}
    </div>
    <div className="card wx-slot">
      <Verdict tone={code === 'g' ? 'good' : code === 'r' ? 'bad' : 'warn'} icon={ART[job]} title={`${t[`wx_job_${job}`]} · ${dayLong(day.day, language)}`}>{code === 'g' ? (known ? window : t.wx_why_g) : code === 'n' ? t.wx_pass : why(code)}{code !== 'g' && next >= 0 && <button type="button" className="wx-next" onClick={() => pick(job, next)}>{fmt(t.wx_next_good, { day: weekday(days[next].day, language) })}</button>}</Verdict>
      {known ? daylight.length > 0 && <><div className="row between wx-line"><b>{t.wx_pick_hour}</b><small>{chosen ? `${hourOf(chosen.time, language)}: ${why(chosen.code)}` : t.wx_no_good}</small></div>
        <div className="wx-hours" dir="ltr">{daylight.map((row) => <button key={row.time} type="button" className={`${row.code === 'g' ? 'good' : row.code === 'r' ? 'wet' : row.code === 'n' ? 'off' : 'poor'} ${chosen?.time === row.time ? 'on' : ''}`} aria-label={fmt(t.wx_hour, { time: hourOf(row.time, language), why: why(row.code) })} aria-pressed={chosen?.time === row.time} onClick={() => setHour(row.time)}><i />{hourAt(row.time) % 3 === 0 && <small>{hourOf(row.time, language)}</small>}</button>)}</div></> : <p className="tiny">{t.wx_no_hours}</p>}
      <button type="button" className="btn block" disabled={work.busy} onClick={() => void work.add([{ title: t[`wx_task_${job}`], day: day.day, time, crop }])}><CalendarPlus size={18} />{fmt(t.wx_add_at, { day: dayName(at), time: clock(time, language) })}</button>
      <Added work={work} />
      <p className="tiny">{t[`wx_rule_${job}`]} {t.wx_thumb}</p>
    </div>
    <div className="wx-key" aria-hidden><span className="good"><i />{t.wx_why_g}</span><span className="wet"><i />{t.wx_why_r}</span><span className="poor"><i />{t.wx_why_w}</span><span className="off"><i />{t.wx_why_n}</span></div>
  </div>
}
