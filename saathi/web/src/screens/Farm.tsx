import { Camera, Check, ChevronLeft, ChevronRight, Layers, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { StageLine } from '../components/Cards'
import { Bars, Donut, Ring } from '../components/Charts'
import { Farm3D, type FarmHandle } from '../components/Farm3D'
import { LandMarker } from '../components/LandMarker'
import { Sheet } from '../components/Sheet'
import { Chips, Empty, Field, Page, SearchBox, Section, Source } from '../components/Ui'
import { api, ApiError } from '../lib/api'
import { CATEGORY_ART, cropArt } from '../lib/art'
import { addDays, clock, dayLong, dayText, iso, monthShort, monthText, rupee, short, todayIso, weekday } from '../lib/format'
import { saveAccounts } from '../lib/files'
import { haptic } from '../lib/haptics'
import type { Entry, GrowingCrop, Json, Point, Profile } from '../lib/types'
import { fmt, useApp } from '../state'
import { TaskRow } from './Home'

export function Land() {
  const { t, tr, home, crops, cropName, go, refresh, toast } = useApp()
  const fields = home?.fields ?? []
  const [chosen, setChosen] = useState('')
  const field = fields.find((item) => item.id === chosen) ?? fields[0]
  const growing = home?.crops.find((crop) => crop.field_id === field?.id) ?? home?.crops[0]
  const [layer, setLayer] = useState<'farm' | 'photo' | 'height'>('farm')
  const [day, setDay] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [preview, setPreview] = useState('')
  const scene = useRef<FarmHandle>(null)
  const cropId = preview || growing?.crop || ''
  const info = crops.find((crop) => crop.id === cropId)
  const age = day ?? (preview ? Math.round((info?.days ?? 100) * 0.7) : Math.max(1, growing?.age ?? 1))
  const share = info ? Math.min(1, Math.round((age / info.days) * 25) / 25) : 0.5

  useEffect(() => {
    if (!playing || !info) return
    let at = 0
    setDay(0)
    const timer = window.setInterval(() => {
      at += info.days / 25
      setDay(Math.min(info.days, Math.round(at)))
      if (at >= info.days) { setPlaying(false); haptic.success() }
    }, 330)
    return () => window.clearInterval(timer)
  }, [playing, info])

  if (home && !field) return <Page title={t.landTitle}><Empty art={'map'} text={t.addLandNote}><button className="btn" onClick={() => go('mark')}>{t.addLand}</button></Empty><FarmLinks /></Page>
  if (!field) return <Page title={t.landTitle}><div className="farm-stage wait" /></Page>
  const heights = field.height?.values
  const drop = heights?.length ? Math.max(...heights) - Math.min(...heights) : 0
  const stage = info?.stages.reduce<{ name: string; left: number }>((found, item) => (found.left <= 0 ? found : { name: item.name, left: found.left - item.days }), { name: '', left: Math.max(1, age) }).name
  return (
    <Page title={field.name} action={<button className="icon-btn soft" aria-label={t.addLand} onClick={() => go('mark')}><Plus size={20} /></button>}>
      {fields.length > 1 && <Chips options={fields.map((item) => [item.id, `${item.name} · ${item.acres}`])} value={field.id} onChange={setChosen} />}
      <div className="farm-stage">
        <Farm3D ref={scene} label={t.farm3d} plan={{ points: field.points, heights: field.height, soil: field.soil?.texture, crop: info ? { id: info.id, model: info.model, color: info.color } : null, share, layer, sky: home?.weather?.now.sky, hour: new Date().getHours() }} />
        <div className="stage-layers"><Layers size={16} />{(['farm', 'photo', 'height'] as const).map((name) => <button key={name} className={layer === name ? 'on' : ''} onClick={() => setLayer(name)}>{t[`layer_${name}`]}</button>)}</div>
        <button className="stage-shot" aria-label={t.savePicture} onClick={async () => {
          const picture = scene.current?.picture()
          if (!picture) return
          const file = new File([await (await fetch(picture)).blob()], 'my-farm.jpg', { type: 'image/jpeg' })
          if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => undefined)
          else Object.assign(document.createElement('a'), { href: picture, download: 'my-farm.jpg' }).click()
        }}><Camera size={18} /></button>
      </div>
      {info && <div className="card grow-card">
        <div className="row between"><span><b>{cropName(info.id)}</b><small> · {fmt(t.dayOf, { day: age, days: info.days })}</small></span><button className="btn soft sm" disabled={playing} onClick={() => setPlaying(true)}><Play size={15} />{t.watchGrow}</button></div>
        <input type="range" min={0} max={info.days} value={age} aria-label={t.watchGrow} onChange={(event) => { setPlaying(false); setDay(Number(event.target.value)) }} />
        <small className="muted">{tr(stage)}{!preview && growing && day !== null && day !== growing.age && <button className="link" onClick={() => setDay(null)}> {t.backToToday}</button>}</small>
      </div>}
      <Section title={t.tryCrop}><div className="chips scroll">{crops.map((crop) => <button key={crop.id} className={`chip sm ${cropId === crop.id ? 'on' : ''}`} onClick={() => { setDay(null); setPreview(crop.id === growing?.crop ? '' : crop.id) }}><Glyph of={cropArt(crop.id)} size={34} />{cropName(crop.id)}</button>)}</div></Section>
      <Section title={t.aboutLand}><div className="facts still">
        <div><Glyph of={'map'} /><b>{fmt(t.acres, { n: field.acres })}</b><small>{fmt(t.hectare, { n: (field.acres * 0.404686).toFixed(2) })}</small></div>
        {field.soil && <div><Glyph of={'soil'} /><b>{tr(field.soil.texture.replaceAll('_', ' '))}</b><small>{fmt(t.soilPh, { n: field.soil.ph })}</small></div>}
        {heights && <div><Glyph of={'compass'} /><b>{fmt(t.metres, { n: drop.toFixed(1) })}</b><small>{t.slopeNote}</small></div>}
        {field.soil && <div><Glyph of={'sprout'} /><b>{field.soil.carbon}%</b><small>{t.carbon}</small></div>}
      </div>
      {field.soil && <Source {...field.soil.source} />}<Source name="Copernicus elevation (Open-Meteo), Esri World Imagery" url="https://open-meteo.com/en/docs/elevation-api" />
      <p className="tiny">{t.soilNote}</p></Section>
      <FarmLinks />
      <button className="btn ghost sm danger" onClick={async () => { if (window.confirm(t.removeLandAsk)) await api.del(`/fields/${field.id}`).then(refresh).catch(() => toast(t.tryAgain)) }}><Trash2 size={15} />{t.removeLand}</button>
    </Page>
  )
}

function FarmLinks() {
  const { t, go } = useApp()
  return <div className="quick three">{([['crops', 'sprout', t.myCrops], ['calendar', 'alarm', t.calendar], ['diary', 'file', t.diary], ['money', 'wallet', t.moneyTitle], ['doctor', 'camera', t.doctorTitle], ['weather', 'sun-behind-cloud', t.weather]] as const).map(([route, image, text]) => <button key={route} onClick={() => go(route)}><Glyph of={image} /><b>{text}</b></button>)}</div>
}

export function Mark() {
  const { t, home, profile, go, refresh, toast, setProfile } = useApp()
  const [busy, setBusy] = useState(false)
  const start = { lat: home?.fields[0]?.lat ?? profile?.lat ?? 20.59, lon: home?.fields[0]?.lon ?? profile?.lon ?? 78.96 }
  const save = async (points: Point[]) => {
    setBusy(true)
    try {
      const result = await api.post<{ profile: Profile }>('/fields', { points, name: `${t.myField}${home?.fields.length ? ` ${home.fields.length + 1}` : ''}` })
      setProfile(result.profile)
      await refresh()
      haptic.success()
      go('land')
    } catch (error) {
      toast(error instanceof ApiError && error.status < 500 ? t.markAgain : t.noNetwork)
    } finally {
      setBusy(false)
    }
  }
  return <LandMarker start={start} busy={busy} onDone={(points) => void save(points)} extra={<button className="btn soft" onClick={() => go('land')}>{t.cancel}</button>} />
}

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

const KINDS = ['all', 'work', 'note', 'harvest', 'expense', 'income'] as const
export function Diary() {
  const { t, tr, home, language, cropName, refresh, toast, crops } = useApp()
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [crop, setCrop] = useState('')
  const rows = (home?.entries ?? []).filter((entry) => (kind === 'all' || entry.kind === kind) && `${entry.text ?? ''} ${entry.category ?? ''} ${entry.crop ?? ''} ${cropName(entry.crop)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const days = useMemo(() => [...new Set(rows.map((entry) => entry.day))], [rows])
  const line = (entry: Entry) => entry.kind === 'expense' || entry.kind === 'income' ? t[`cat_${entry.category}` as 'cat_seed'] ?? entry.category : entry.kind === 'harvest' ? `${cropName(entry.crop)} · ${entry.qty} ${tr(entry.unit)}` : tr(entry.text)
  const image = (entry: Entry) => entry.kind === 'harvest' ? 'basket' : entry.amount ? CATEGORY_ART[entry.category ?? ''] ?? 'wallet' : entry.kind === 'work' ? 'person' : 'file'
  return (
    <Page title={t.diary} action={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} />{t.write}</button>}>
      <SearchBox value={query} onChange={setQuery} label={t.searchDiary} />
      <Chips options={KINDS.map((name) => [name, t[`entry_${name}`]])} value={kind} onChange={setKind} />
      {home && rows.length === 0 && <Empty art={'file'} text={t.diaryEmpty} />}
      {days.map((day) => <div key={day} className="diary-day"><h2>{dayLong(day, language)}</h2>{rows.filter((entry) => entry.day === day).map((entry) => <div key={entry.id} className="entry"><Glyph of={image(entry)} /><span className="grow"><b>{line(entry)}</b>{entry.crop && entry.kind !== 'harvest' && <small>{cropName(entry.crop)}</small>}{entry.amount && entry.text ? <small>{entry.text}</small> : null}</span>{entry.amount ? <b className={`fc-amount ${entry.kind}`}>{entry.kind === 'income' ? '+' : '−'}{rupee(entry.amount)}</b> : null}<button className="icon-btn" aria-label={t.remove} onClick={() => void api.del(`/entries/${entry.id}`).then(refresh).catch(() => toast(t.tryAgain))}><Trash2 size={15} /></button></div>)}</div>)}
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.write}>
        <h2 className="subtitle">{t.writeTitle}</h2>
        <textarea className="area" rows={4} autoFocus value={text} placeholder={t.writeHint} onChange={(event) => setText(event.target.value)} />
        <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
        <button className="btn block" disabled={text.trim().length < 2} onClick={() => void api.tool('add_diary', { text: text.trim(), crop: crop || null, kind: 'note' }).then(async () => { await refresh(); setAdding(false); setText('') }).catch(() => toast(t.tryAgain))}>{t.save}</button>
      </Sheet>
    </Page>
  )
}

export function CropSelect({ value, onChange, own, all }: { value: string; onChange: (value: string) => void; own: string[]; all: string[] }) {
  const { t, cropName } = useApp()
  return <Field label={t.crop}><select value={value} onChange={(event) => onChange(event.target.value)}><option value="">{t.noCropChosen}</option>{[...new Set([...own, ...all])].map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
}

const SPEND = ['seed', 'fertiliser', 'pesticide', 'labour', 'diesel', 'machine', 'water', 'transport', 'other']
export function Money() {
  const { t, home, language, cropName, refresh, toast, go, crops } = useApp()
  const [adding, setAdding] = useState<'expense' | 'income' | null>(null)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('seed')
  const [crop, setCrop] = useState('')
  const [day, setDay] = useState(todayIso())
  const ledger = home?.ledger
  const rows = (home?.entries ?? []).filter((entry) => entry.amount)
  const save = async () => {
    await api.tool('add_money', { kind: adding, amount: Number(amount), category: adding === 'income' ? 'sale' : category, crop: crop || null, day }).then(async () => { await refresh(); haptic.success(); setAdding(null); setAmount('') }).catch(() => toast(t.tryAgain))
  }
  const sheet = () => void saveAccounts(rows).catch(() => toast(t.tryAgain))
  return (
    <Page title={t.moneyTitle} action={rows.length > 0 && <button className="link" onClick={sheet}>{t.download}</button>}>
      {ledger && <div className={`balance ${ledger.profit < 0 ? 'loss' : ''}`}><small>{ledger.profit < 0 ? t.loss : t.profit} · {t.thisYear}</small><b>{rupee(Math.abs(ledger.profit))}</b><span><i>↑ {t.income} {short(ledger.income)}</i><i>↓ {t.expense} {short(ledger.expense)}</i></span></div>}
      <div className="two"><button className="btn soft" onClick={() => setAdding('expense')}><Plus size={17} />{t.expense}</button><button className="btn" onClick={() => setAdding('income')}><Plus size={17} />{t.income}</button></div>
      {rows.length === 0 && home && <Empty art={'coins'} text={t.moneyEmpty} />}
      {ledger && ledger.categories.length > 0 && <Section title={t.whereSpent}><div className="card"><Donut label={t.whereSpent} centre={short(ledger.expense)} rows={ledger.categories.map((item) => ({ ...item, text: t[`cat_${item.name}` as 'cat_seed'] ?? item.name }))} /></div></Section>}
      {ledger && ledger.months.length > 1 && <Section title={t.monthWise}><div className="card"><Bars rows={ledger.months} language={language} /></div></Section>}
      {ledger && ledger.crops.length > 0 && <Section title={t.cropWise}>{ledger.crops.map((item) => <div className="mandi" key={item.crop}><Glyph of={cropArt(item.crop)} size={34} /><span className="grow"><b>{cropName(item.crop) || t.noCropChosen}</b><small>{t.income} {short(item.income)} · {t.expense} {short(item.expense)}</small></span><b className={item.income - item.expense < 0 ? 'fc-amount expense' : 'fc-amount income'}>{short(item.income - item.expense)}</b></div>)}</Section>}
      {rows.length > 0 && <Section title={t.recent} action={<button className="link" onClick={() => go('diary')}>{t.seeAll}</button>}>{rows.slice(0, 8).map((entry) => <div key={entry.id} className="entry"><Glyph of={CATEGORY_ART[entry.category ?? ''] ?? 'wallet'} /><span className="grow"><b>{t[`cat_${entry.category}` as 'cat_seed'] ?? entry.category}</b><small>{[entry.crop && cropName(entry.crop), dayText(entry.day, language)].filter(Boolean).join(' · ')}</small></span><b className={`fc-amount ${entry.kind}`}>{entry.kind === 'income' ? '+' : '−'}{rupee(entry.amount)}</b></div>)}</Section>}
      <Sheet open={Boolean(adding)} onClose={() => setAdding(null)} label={adding === 'income' ? t.income : t.expense}>
        <h2 className="subtitle">{adding === 'income' ? t.addIncome : t.addExpense}</h2>
        <label className="amount">₹<input autoFocus inputMode="numeric" aria-label={t.amount} value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="0" /></label>
        {adding === 'expense' && <div className="cats">{SPEND.map((name) => <button key={name} className={category === name ? 'on' : ''} aria-pressed={category === name} onClick={() => setCategory(name)}><Glyph of={CATEGORY_ART[name]} /><small>{t[`cat_${name}` as 'cat_seed']}</small></button>)}</div>}
        <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
        <Field label={t.day}><input type="date" value={day} max={todayIso()} onChange={(event) => setDay(event.target.value)} /></Field>
        <button className="btn block" disabled={!Number(amount)} onClick={() => void save()}>{t.save}</button>
      </Sheet>
    </Page>
  )
}
