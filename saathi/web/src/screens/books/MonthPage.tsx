import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { addDays, dayLong, iso, monthShort, monthText, todayIso, weekday } from '../../lib/format'
import type { Entry, Task } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { heat, stampOf, STAMPS, type Stamp } from './stamps'

export const moveMonth = (month: string, by: number) => { const [year, at] = month.split('-').map(Number); return iso(new Date(year, at - 1 + by, 1)).slice(0, 7) }
const planned = (task: Task) => STAMPS.find((stamp) => stamp.plan && (stamp.plan === task.title || stamp.find?.test(task.title)))

/** One month of the diary as a page of the book. Days hold the inked stamps; days ahead show dotted plans. */
export function MonthPage({ month, setMonth, day, setDay, days, tasks, over }: { month: string; setMonth: (month: string) => void; day: string; setDay: (day: string) => void; days: Map<string, Entry[]>; tasks: Task[]; over: string | null }) {
  const { t, language } = useApp()
  const today = todayIso()
  const cells = useMemo(() => {
    const first = `${month}-01`
    const lead = (new Date(`${first}T00:00:00`).getDay() + 6) % 7
    const count = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
    return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  }, [month])
  const monday = addDays(today, -((new Date(`${today}T00:00:00`).getDay() + 6) % 7))
  return <div className="dy-month">
    <span className="dy-rings" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
    <header><button type="button" aria-label={t.before} onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={20} /></button><h2 aria-live="polite">{monthText(month, language)}</h2><button type="button" aria-label={t.after} onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={20} /></button></header>
    <div className="dy-week" aria-hidden>{Array.from({ length: 7 }, (_, i) => <span key={i}>{weekday(addDays(monday, i), language)}</span>)}</div>
    <div className="dy-grid">{cells.map((date, i) => {
      if (!date) return <span key={`x${i}`} />
      const entries = days.get(date) ?? []
      const stamps = [...new Map(entries.map((entry) => [stampOf(entry)?.id ?? 'other', stampOf(entry) ?? STAMPS[9]])).values()]
      const plans = date > today ? [...new Set(tasks.filter((task) => task.day === date).map((task) => planned(task) ?? STAMPS[6]))] : []
      const show: Stamp[] = stamps.length ? stamps : plans
      return <button type="button" key={date} data-day={date} aria-pressed={date === day} aria-label={`${dayLong(date, language)}${entries.length ? `, ${fmt(entries.length === 1 ? t.dy_oneWork : t.dy_works, { n: entries.length })}` : ''}${plans.length ? `, ${t.dy_planned}` : ''}`}
        className={`heat${heat(entries.length)} ${date === day ? 'on' : ''} ${date === today ? 'today' : ''} ${date > today ? 'ahead' : ''} ${over === date ? 'over' : ''}`} onClick={() => setDay(date)}>
        <b>{Number(date.slice(8))}</b><span>{show.slice(0, 2).map(({ id, icon: Icon }) => <Icon key={id} size={show.length > 1 ? 13 : 17} strokeWidth={2} />)}</span>{show.length > 2 && <i>+{show.length - 2}</i>}</button>
    })}</div>
  </div>
}

/** Twelve small fields, darker where more days were worked. A tap opens that month. */
export function YearFields({ year, setYear, days, month, setMonth }: { year: number; setYear: (year: number) => void; days: Map<string, Entry[]>; month: string; setMonth: (month: string) => void }) {
  const { t, language } = useApp()
  const inYear = [...days.keys()].filter((date) => date.startsWith(String(year)))
  return <div className="dy-year"><header><button type="button" aria-label={String(year - 1)} onClick={() => setYear(year - 1)}><ChevronLeft size={20} /></button><div><b>{year}</b><small>{fmt(t.dy_yearDays, { n: inYear.length })}</small></div><button type="button" aria-label={String(year + 1)} disabled={year >= Number(todayIso().slice(0, 4))} onClick={() => setYear(year + 1)}><ChevronRight size={20} /></button></header>
    <div className="dy-fields">{Array.from({ length: 12 }, (_, m) => {
      const key = `${year}-${String(m + 1).padStart(2, '0')}`
      const count = new Date(year, m + 1, 0).getDate()
      const lead = (new Date(year, m, 1).getDay() + 6) % 7
      const worked = inYear.filter((date) => date.startsWith(key)).length
      return <button type="button" key={key} aria-pressed={month === key} className={month === key ? 'on' : ''} aria-label={`${monthText(key, language)}, ${fmt(t.dy_daysN, { n: worked })}`} onClick={() => setMonth(key)}>
        <span className="row between"><b>{monthShort(m + 1, language)}</b><small>{worked || ''}</small></span>
        <svg viewBox="0 0 70 60" aria-hidden>{Array.from({ length: count }, (_, i) => { const at = lead + i; return <rect key={i} x={(at % 7) * 10 + 0.6} y={Math.floor(at / 7) * 10 + 0.6} width="8.4" height="8.4" rx="2.4" className={`heat${heat(days.get(`${key}-${String(i + 1).padStart(2, '0')}`)?.length ?? 0)}`} /> })}</svg></button>
    })}</div>
    <div className="dy-scale" aria-hidden><small>{t.dy_less}</small>{[0, 1, 2, 3].map((n) => <i key={n} className={`heat${n}`} />)}<small>{t.dy_more}</small></div></div>
}
