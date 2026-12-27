import { Check, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Glyph } from '../components/Glyph'
import { StageLine } from '../components/Cards'
import { Ring } from '../components/Charts'
import { Sheet } from '../components/Sheet'
import { Chips, Empty, Field, Page, SearchBox, Section, Source } from '../components/Ui'
import { api } from '../lib/api'
import { cropArt } from '../lib/art'
import { addDays, clock, dayLong, dayText, iso, monthShort, monthText, short, todayIso, weekday } from '../lib/format'
import type { GrowingCrop, Json } from '../lib/types'
import { fmt, useApp } from '../state'
import { TaskRow } from './Home'

export function Crops() {
  const { t, tr, home, crops, cropName, place, refresh, toast } = useApp()
  const [adding, setAdding] = useState(Boolean(place.crop))
  const [crop, setCrop] = useState(place.crop ?? '')
  const [query, setQuery] = useState('')
  const [sown, setSown] = useState(todayIso())
  const [acres, setAcres] = useState('')
  const [busy, setBusy] = useState(false)
  const info = crops.find((item) => item.id === crop)
  const shown = crops.filter((item) => `${item.name} ${Object.values(item.names).flat().join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  const start = async () => {
    setBusy(true)
    await api.tool('start_crop', { crop, sown, ...(Number(acres) ? { acres: Number(acres) } : {}) }).then(async () => { await refresh(); setAdding(false); toast(t.cropStarted) }).catch(() => toast(t.tryAgain))
    setBusy(false)
  }
  return (
    <Page title={t.myCrops} action={<button className="btn sm" onClick={() => { setCrop(''); setAdding(true) }}><Plus size={16} />{t.addCrop}</button>}>
      {home && home.crops.length === 0 && <Empty art={'sprout'} text={t.noCrops}><button className="btn" onClick={() => setAdding(true)}>{t.addCrop}</button></Empty>}
      {home?.crops.map((item) => <CropCard key={item.id} crop={item} />)}
      <GrowIdeas onPick={(id) => { setCrop(id); setAdding(true) }} />
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.addCrop}>
        {!info ? <><h2 className="subtitle">{t.whichCrop}</h2><SearchBox value={query} onChange={setQuery} label={t.searchCrop} /><div className="crop-pick">{shown.map((item) => <button key={item.id} onClick={() => setCrop(item.id)}><Glyph of={cropArt(item.id)} /><span>{cropName(item.id)}</span></button>)}</div></>
          : <>
            <div className="fc-head"><Glyph of={cropArt(info.id)} /><div className="grow"><b>{cropName(info.id)}</b><small>{fmt(t.cropDays, { n: info.days })}</small></div><button className="link" onClick={() => setCrop('')}>{t.change}</button></div>
            <SeasonBar sow={info.seasons.flatMap((s) => s.sow)} harvest={info.seasons.flatMap((s) => s.harvest)} />
            <Field label={t.sowingDate}><input type="date" value={sown} min={addDays(todayIso(), -400)} max={addDays(todayIso(), 120)} onChange={(event) => setSown(event.target.value)} /></Field>
            <Field label={t.landAcres}><input inputMode="decimal" value={acres} placeholder={String(home?.profile.land_acres ?? 1)} onChange={(event) => setAcres(event.target.value.replace(/[^\d.]/g, ''))} /></Field>
            <div className="figures"><div className="figure"><b>{info.seed_kg_acre} kg</b><small>{t.seedAcre}</small></div><div className="figure"><b>{info.yield_q_acre.join('–')} q</b><small>{t.yieldAcre}</small></div><div className="figure"><b>{short(info.cost_acre)}</b><small>{t.costAcre}</small></div></div>
            <p className="small">{tr(info.soil)}</p><Source {...info.source} />
            <button className="btn block" disabled={busy || !sown} onClick={() => void start()}>{busy ? <span className="spinner" /> : t.makeCalendar}</button>
          </>}
      </Sheet>
    </Page>
  )
}

export function SeasonBar({ sow, harvest }: { sow: number[]; harvest: number[] }) {
  const { t, language } = useApp()
  const now = new Date().getMonth() + 1
  return <div className="season"><div>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <span key={m} className={`${sow.includes(m) ? 'sow' : harvest.includes(m) ? 'cut' : ''} ${m === now ? 'now' : ''}`}><small>{monthShort(m, language).slice(0, 3)}</small></span>)}</div><small><i className="sow" />{t.sowing}<i className="cut" />{t.harvest}</small></div>
}

function CropCard({ crop }: { crop: GrowingCrop }) {
  const { t, tr, cropName, language, home, refresh, toast, go } = useApp()
  const [open, setOpen] = useState(false)
  const stage = crop.stages[crop.stage]
  const entries = home?.entries.filter((entry) => entry.crop === crop.crop) ?? []
  const sum = (kind: string) => entries.filter((entry) => entry.kind === kind).reduce((total, entry) => total + (entry.amount ?? 0), 0)
  return <article className="card crop-card">
    <div className="fc-head"><Glyph of={cropArt(crop.crop)} /><div className="grow"><b>{cropName(crop.crop)}</b><small>{fmt(t.acres, { n: crop.acres })} · {fmt(t.sownOn, { day: dayText(crop.sown, language) })}</small></div><Ring percent={crop.percent} size={52}>{crop.percent}%</Ring><button className="icon-btn" aria-label={t.remove} onClick={async () => { if (window.confirm(t.removeCropAsk)) await api.del(`/crops/${crop.id}`).then(refresh).catch(() => toast(t.tryAgain)) }}><Trash2 size={17} /></button></div>
    <StageLine stages={crop.stages} now={crop.stage} />
    <b className="small-title">{t.workNow}</b>
    <ul className="ticks">{stage.work.map((work) => <li key={work}><Check size={14} /><span>{tr(work)}</span></li>)}</ul>
    <div className="figures"><div className="figure"><b>{dayText(crop.harvest, language)}</b><small>{t.harvest}</small></div><div className="figure"><b>{short(sum('expense'))}</b><small>{t.expense}</small></div><div className="figure"><b>{short(sum('income'))}</b><small>{t.income}</small></div></div>
    <div className="row wrap" style={{ gap: 8 }}><button className="btn soft sm" onClick={() => setOpen(!open)}>{t.allStages}</button><button className="btn soft sm" onClick={() => go('price', { crop: crop.crop })}>{t.price}</button><button className="btn soft sm" onClick={() => go('doctor', { view: 'camera', crop: crop.crop })}>{t.checkPlant}</button></div>
    {open && <ol className="timeline">{crop.stages.map((item, i) => <li key={item.name} className={i < crop.stage ? 'past' : i === crop.stage ? 'now' : ''}><b>{tr(item.name)}</b><small>{dayText(item.from, language)} – {dayText(item.to, language)}</small><p>{item.work.map(tr).join(' · ')}</p></li>)}</ol>}
  </article>
}

function GrowIdeas({ onPick }: { onPick: (crop: string) => void }) {
  const { t, cropName, toast } = useApp()
  const [data, setData] = useState<Json | null>(null)
  const [busy, setBusy] = useState(false)
  return <Section title={t.growTitle}>{!data ? <button className="idea" disabled={busy} onClick={async () => { setBusy(true); await api.tool('what_to_grow').then((reply) => setData(reply.card?.data ?? null)).catch(() => toast(t.tryAgain)); setBusy(false) }}><Glyph of={'idea'} /><span className="grow"><b>{t.growAsk}</b><small>{t.growAskNote}</small></span>{busy ? <span className="spinner dark" /> : <ChevronRight size={18} />}</button>
    : <>{data.rows.map((row: Json, i: number) => <button className="mandi" key={row.crop} onClick={() => onPick(row.crop)}><span className="rank">{i + 1}</span><Glyph of={cropArt(row.crop)} size={34} /><span className="grow"><b>{cropName(row.crop)}</b><small>{fmt(t.cropDays, { n: row.days })} · {t.expense} {short(row.cost)}{row.soil_ok ? '' : ` · ${t.soilNotFit}`}</small></span><span className="mandi-price"><b>{short(row.profit)}</b><small>{fmt(t.badYear, { n: short(row.low) })}</small></span></button>)}<p className="tiny">{t.growCaution}</p><Source name={data.source.name} url={data.source.url} asOf={data.source.as_of} /></>}</Section>
}

export function Calendar() {
  const { t, tr, home, language, refresh, toast, cropName } = useApp()
  const [month, setMonth] = useState(todayIso().slice(0, 7))
  const [day, setDay] = useState(todayIso())
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('07:00')
  const [repeat, setRepeat] = useState<'' | 'daily' | 'weekly' | 'monthly'>('')
  const first = new Date(`${month}-01T00:00:00`)
  const cells = Array.from({ length: 42 }, (_, i) => { const date = new Date(first); date.setDate(1 - ((first.getDay() + 6) % 7) + i); return iso(date) })
  const tasks = home?.tasks ?? []
  const works = (date: string) => tasks.filter((task) => task.day === date || (task.repeat === 'daily' && date >= task.day))
  const rain = new Map(home?.weather?.days.map((item) => [item.day, item.rain]) ?? [])
  const shift = (by: number) => { const next = new Date(first); next.setMonth(next.getMonth() + by); setMonth(iso(next).slice(0, 7)) }
  const save = async () => {
    await api.tool('add_task', { title: title.trim(), day, time, repeat }).then(async () => { await refresh(); setAdding(false); setTitle(''); toast(t.reminderSaved) }).catch(() => toast(t.tryAgain))
  }
  const ahead = tasks.filter((task) => task.day > day).slice(0, 8)
  return (
    <Page title={t.calendar} action={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} />{t.reminder}</button>}>
      <div className="card month"><div className="row between"><button className="icon-btn" onClick={() => shift(-1)} aria-label={t.before}><ChevronLeft /></button><b>{monthText(month, language)}</b><button className="icon-btn" onClick={() => shift(1)} aria-label={t.after}><ChevronRight /></button></div>
        <div className="month-grid head-row">{cells.slice(0, 7).map((date) => <small key={date}>{weekday(date, language)}</small>)}</div>
        <div className="month-grid">{cells.map((date) => { const count = works(date).length; return <button key={date} className={`${date.startsWith(month) ? '' : 'out'} ${date === day ? 'on' : ''} ${date === todayIso() ? 'today' : ''}`} aria-label={dayLong(date, language)} onClick={() => setDay(date)}>{Number(date.slice(8))}<span>{count > 0 && <i />}{(rain.get(date) ?? 0) >= 2 && <i className="rain" />}</span></button> })}</div></div>
      <Section title={dayLong(day, language)}>{works(day).length ? works(day).map((task) => <TaskRow key={task.id} task={task} />) : <p className="soft-line">{t.noWork}</p>}</Section>
      {ahead.length > 0 && <Section title={t.comingUp}>{ahead.map((task) => <button key={task.id} className="mandi" onClick={() => { setDay(task.day); setMonth(task.day.slice(0, 7)) }}><span className="date-box"><b>{Number(task.day.slice(8))}</b><small>{monthShort(Number(task.day.slice(5, 7)), language)}</small></span><span className="grow"><b>{tr(task.title)}</b><small>{[task.crop && cropName(task.crop), task.time && clock(task.time, language)].filter(Boolean).join(' · ')}</small></span></button>)}</Section>}
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.newReminder}>
        <h2 className="subtitle">{t.newReminder}</h2>
        <Field label={t.whatWork}><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></Field>
        <div className="two"><Field label={t.day}><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></Field><Field label={t.time}><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></Field></div>
        <Chips scroll={false} options={[['', t.once], ['daily', t.repeat_daily], ['weekly', t.repeat_weekly], ['monthly', t.repeat_monthly]]} value={repeat} onChange={setRepeat} />
        <button className="btn block" disabled={title.trim().length < 2} onClick={() => void save()}>{t.save}</button>
      </Sheet>
    </Page>
  )
}
