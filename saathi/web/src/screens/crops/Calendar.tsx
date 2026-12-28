import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Flame, Hand, Plus, Rows3, Waves } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Tabs } from '../../components/Kit'
import { Page, Section, Source } from '../../components/Ui'
import { skyArt } from '../../lib/art'
import { addDays, clock, dayLong, dayText, gap, iso, monthText, todayIso, weekday, weekdayLetter } from '../../lib/format'
import type { Task } from '../../lib/types'
import { fmt, useApp } from '../../state'
import '../../styles/crops.css'
import { AddWork } from './AddWork'
import { useHint } from './lib'
import { River } from './River'
import { fallsOn, isWet, taskArt, useWork, WorkLine } from './work'

const VIEWS = ['season', 'month', 'week', 'day'] as const
type View = (typeof VIEWS)[number]

export function Calendar() {
  const { place } = useApp()
  return <Planner key={place.view} />
}

function Planner() {
  const { t, tr, home, language, place, crops } = useApp()
  const work = useWork()
  const today = todayIso()
  const [view, setView] = useState<View>(VIEWS.find((item) => item === place.view) ?? 'season')
  const [day, setDay] = useState(today)
  const [open, setOpen] = useState('')
  const [adding, setAdding] = useState(place.view === 'add' ? '07:00' : '')
  const [hint, used] = useHint('river')
  useEffect(() => { if (VIEWS.includes(place.view as View)) setView(place.view as View); if (place.view === 'add') setAdding('07:00') }, [place])
  const days = home?.weather?.days ?? []
  const on = (date: string) => work.tasks.filter((task) => fallsOn(task, date))
  const late = work.tasks.filter((task) => task.day < today)
  const list = on(day).filter((task) => task.day >= today)
  const soon = work.tasks.filter((task) => task.day > day).slice(0, 5)
  const tone = (task: Task) => crops.find((crop) => crop.id === task.crop)?.color ?? 'var(--sage)'
  const line = (task: Task) => <WorkLine key={task.id} task={task} work={work} days={days} open={open === task.id} onOpen={() => setOpen(open === task.id ? '' : task.id)} />
  const pick = (date: string) => { setDay(date); setOpen('') }
  return <Page title={t.calendar} className="cl-page">
    <Streak />
    {late.length > 0 && <section className="cl-tray"><div className="row between"><b>{fmt(t.cl_late, { n: late.length })}</b><button type="button" className="btn sm" onClick={() => void work.move(late, today)}>{t.cl_allToday}</button></div>{late.map(line)}</section>}
    <Tabs label={t.calendar} value={view} onChange={setView} options={[['season', t.cl_season, Waves], ['month', t.cl_month, CalendarDays], ['week', t.cl_week, Rows3], ['day', t.day, Clock3]]} />
    <div className="cl-view" onPointerUp={() => view === 'season' && used()}>
      {view === 'season' && <><River work={work} day={day} setDay={pick} open={open} setOpen={setOpen} />{hint && <p className="cr-hint"><Hand size={16} />{t.cl_riverHint}</p>}</>}
      {view === 'month' && <Month day={day} setDay={pick} on={on} tone={tone} />}
      {view === 'week' && <Week day={day} setDay={pick} on={on} onAdd={(date) => { pick(date); setAdding('07:00') }} onTask={(task) => { setDay(task.day); setOpen(task.id) }} tone={tone} />}
      {view === 'day' && <Hours day={day} setDay={pick} tasks={on(day)} onAdd={setAdding} onTask={(task) => setOpen(task.id)} />}
    </div>
    <Section title={day === today ? `${t.today}, ${dayText(day, language)}` : dayLong(day, language)} action={<button type="button" className="btn sm" onClick={() => setAdding('07:00')}><Plus size={17} />{t.cl_add}</button>}>
      {list.length ? list.map(line) : <button type="button" className="cl-empty" onClick={() => setAdding('07:00')}><Plus size={18} />{t.cl_nothing}</button>}
    </Section>
    {soon.length > 0 && <Section title={t.comingUp}>{soon.map((task) => <button key={task.id} type="button" className="cl-soon" onClick={() => { setDay(task.day); setOpen(task.id) }}><span className="date-box"><b>{Number(task.day.slice(8))}</b><small>{dayText(task.day, language).replace(/[\d\s]+/g, '')}</small></span><i style={{ background: tone(task) }} /><span className="grow">{tr(task.title)}</span><small>{gap(today, task.day) === 0 ? t.today : gap(today, task.day) === 1 ? t.tomorrow : fmt(t.cl_inDays, { n: gap(today, task.day) })}</small><ChevronRight size={17} /></button>)}</Section>}
    {home?.weather && <Source name={home.weather.source.name} url={home.weather.source.url} asOf={home.weather.as_of} />}
    <AddWork open={Boolean(adding)} onClose={() => setAdding('')} day={day} time={adding || '07:00'} work={work} days={days} />
    {work.bar}
  </Page>
}

function Streak() {
  const { t, home, language, go } = useApp()
  const today = todayIso()
  const worked = new Set((home?.entries ?? []).filter((entry) => entry.kind === 'work').map((entry) => entry.day))
  let run = 0
  for (let day = worked.has(today) ? today : addDays(today, -1); worked.has(day); day = addDays(day, -1)) run += 1
  return <button type="button" className="cl-streak" onClick={() => go('diary')} aria-label={fmt(t.cl_streak, { n: run })}><Flame size={19} /><span className="grow">{run > 0 ? fmt(t.cl_streak, { n: run }) : t.cl_noStreak}</span><span className="cl-dots" aria-hidden>{Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((day) => <i key={day} className={`${worked.has(day) ? 'on' : ''} ${day === today ? 'now' : ''}`}>{weekdayLetter(day, language)}</i>)}</span></button>
}

function Head({ text, back, next }: { text: string; back: () => void; next: () => void }) {
  const { t } = useApp()
  return <div className="row between cl-head"><button type="button" className="icon-btn" onClick={back} aria-label={t.cl_back}><ChevronLeft /></button><b aria-live="polite">{text}</b><button type="button" className="icon-btn" onClick={next} aria-label={t.cl_next}><ChevronRight /></button></div>
}

function Month({ day, setDay, on, tone }: { day: string; setDay: (day: string) => void; on: (day: string) => Task[]; tone: (task: Task) => string }) {
  const { language, home } = useApp()
  const first = new Date(`${day.slice(0, 7)}-01T00:00:00`)
  const cells = Array.from({ length: 42 }, (_, i) => { const date = new Date(first); date.setDate(1 - ((first.getDay() + 6) % 7) + i); return iso(date) })
  const shift = (by: number) => { const next = new Date(first); next.setMonth(next.getMonth() + by); setDay(iso(next)) }
  const wet = new Set(home?.weather?.days.filter(isWet).map((sky) => sky.day))
  return <div className="card month"><Head text={monthText(day, language)} back={() => shift(-1)} next={() => shift(1)} />
    <div className="month-grid head-row">{cells.slice(0, 7).map((date) => <small key={date}>{weekday(date, language)}</small>)}</div>
    <div className="month-grid">{cells.slice(0, cells[35].slice(0, 7) === day.slice(0, 7) ? 42 : 35).map((date) => { const tasks = on(date); return <button key={date} className={`${date.slice(0, 7) === day.slice(0, 7) ? '' : 'out'} ${date === day ? 'on' : ''} ${date === todayIso() ? 'today' : ''}`} aria-pressed={date === day} aria-label={`${dayLong(date, language)}${tasks.length ? `, ${tasks.length}` : ''}`} onClick={() => setDay(date)}>{Number(date.slice(8))}<span>{wet.has(date) && <i className="rain" />}{tasks.slice(0, 3).map((task) => <i key={task.id} style={{ background: date === day ? '#fff' : tone(task) }} />)}</span></button> })}</div></div>
}

function Week({ day, setDay, on, onAdd, onTask, tone }: { day: string; setDay: (day: string) => void; on: (day: string) => Task[]; onAdd: (day: string) => void; onTask: (task: Task) => void; tone: (task: Task) => string }) {
  const { t, tr, language, home } = useApp()
  const monday = addDays(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7))
  return <div className="card cl-week"><Head text={`${dayText(monday, language)} – ${dayText(addDays(monday, 6), language)}`} back={() => setDay(addDays(day, -7))} next={() => setDay(addDays(day, 7))} />
    {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((date) => { const sky = home?.weather?.days.find((item) => item.day === date); return <div key={date} className={`${date === day ? 'on' : ''} ${isWet(sky) ? 'wet' : ''} ${date < todayIso() ? 'past' : ''}`} role="group" aria-label={dayLong(date, language)}>
      <button type="button" className="cl-weekday" aria-label={dayLong(date, language)} onClick={() => setDay(date)}><small>{weekday(date, language)}</small><b>{Number(date.slice(8))}</b></button>
      <span className="cl-sky">{sky && <><Icon name={skyArt(sky.sky)} size={18} /><small>{isWet(sky) ? `${Math.round(sky.rain)} mm` : `${Math.round(sky.max)}°`}</small></>}</span>
      <span className="cl-pills">{on(date).map((task) => <button key={task.id} type="button" style={{ '--tone': tone(task) } as React.CSSProperties} onClick={() => onTask(task)}><Icon name={taskArt(task)} size={15} /><span>{tr(task.title)}</span></button>)}</span>
      {date >= todayIso() && <button type="button" className="icon-btn" aria-label={fmt(t.cl_addOn, { day: dayText(date, language) })} onClick={() => onAdd(date)}><Plus size={18} /></button>}
    </div> })}</div>
}

function Hours({ day, setDay, tasks, onAdd, onTask }: { day: string; setDay: (day: string) => void; tasks: Task[]; onAdd: (time: string) => void; onTask: (task: Task) => void }) {
  const { t, tr, language, home } = useApp()
  const now = new Date().getHours()
  return <div className="card cl-hours"><Head text={dayLong(day, language)} back={() => setDay(addDays(day, -1))} next={() => setDay(addDays(day, 1))} />
    {Array.from({ length: 16 }, (_, i) => i + 5).map((hour) => { const time = `${String(hour).padStart(2, '0')}:00`; const sky = home?.weather?.hours.find((item) => item.time === `${day}T${time}`); const here = tasks.filter((task) => Number((task.time ?? '07:00').slice(0, 2)) === hour || (hour === 5 && Number((task.time ?? '07:00').slice(0, 2)) < 5) || (hour === 20 && Number((task.time ?? '07:00').slice(0, 2)) > 20)); const good = home?.weather?.spray.some((slot) => `${day}T${time}` >= slot.from && `${day}T${time}` < slot.to)
      return <div key={hour} className={`${day === todayIso() && hour === now ? 'now' : ''} ${good ? 'good' : ''}`} style={{ '--sun': `${Math.max(0, Math.sin(((hour - 5.5) / 13) * Math.PI)) * 100}%` } as React.CSSProperties}>
        <button type="button" className="cl-hour" aria-label={fmt(t.cl_addAt, { time: clock(time, language) })} onClick={() => onAdd(time)}><small>{clock(time, language)}</small>{sky && <small className="cl-temp"><Icon name={skyArt(sky.sky, hour)} size={15} />{Math.round(sky.temp)}°</small>}<Plus size={15} /></button>
        <span onClick={(event) => event.target === event.currentTarget && onAdd(time)}>{here.map((task) => <button key={task.id} type="button" onClick={() => onTask(task)}><Icon name={taskArt(task)} size={16} /><span>{tr(task.title)}</span></button>)}</span>
      </div> })}
    <p className="tiny cr-key"><span><i style={{ background: 'var(--sage)' }} />{t.sprayGood}</span></p></div>
}
