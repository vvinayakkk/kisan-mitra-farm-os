import { CalendarPlus, Pause, Play, Shovel } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { SearchBox, Section, Source } from '../../components/Ui'
import { momentOf } from '../../farm3d/plants'
import { cropArt } from '../../lib/art'
import { addDays, dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt } from '../../state'
import type { Panel } from './useLand'

export function Grow({ land }: Panel) {
  const { t, tr, info, age, setDay, day, cropId, setCropId, crops, cropName, mine, scene, field, language } = land
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [search, setSearch] = useState('')
  useEffect(() => {
    if (!playing || !info) return
    let at = age >= info.days ? 0 : age
    const timer = window.setInterval(() => {
      at += (info.days / 40) * speed
      setDay(Math.min(info.days, Math.round(at)))
      if (at >= info.days) { setPlaying(false); haptic.success() }
    }, 420)
    return () => window.clearInterval(timer)
  }, [playing, info, speed])
  const words = search.trim().toLowerCase()
  const own = new Set([...land.growing.map((crop) => crop.crop), ...(land.profile?.crops ?? [])])
  const listed = [...crops].sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id))).filter((crop) => !words || crop.id.includes(words) || cropName(crop.id).toLowerCase().includes(words) || Object.values(crop.names).flat().some((name) => name.toLowerCase().includes(words)))
  const starts = info?.stages.map((_, i) => info.stages.slice(0, i).reduce((sum, stage) => sum + stage.days, 0)) ?? []
  const now = starts.findLastIndex((from) => age >= from)
  const stage = info?.stages[Math.max(0, now)]
  const sown = mine && mine.crop === cropId ? mine.sown : todayIso()
  const label = (key: string) => (t as Record<string, string>)[key]
  const [rowGap, plantGap] = info?.spacing_cm ?? [0, 0]
  const count = info ? Math.round((field.acres * 4046.86) / ((rowGap / 100) * (plantGap / 100))) : 0
  return <>
    <SearchBox value={search} onChange={setSearch} label={t.ld_findCrop} />
    <div className="chips scroll land-crops">{listed.map((crop) => <button key={crop.id} className={`chip sm ${cropId === crop.id ? 'on' : ''}`} aria-pressed={cropId === crop.id} onClick={() => { setPlaying(false); setDay(null); setCropId(crop.id); haptic.tap() }}><Glyph of={cropArt(crop.id)} size={32} />{cropName(crop.id)}</button>)}</div>
    {info && stage && <>
      <div className="card land-time">
        <div className="row between"><span><b className="subtitle">{cropName(info.id)}</b><br /><small className="muted">{fmt(t.dayOf, { day: age, days: info.days })} · {dayText(addDays(sown, age), language)}</small></span>
          <span className="row"><button className="btn soft sm" aria-label={t.ld_speed} onClick={() => setSpeed(speed === 1 ? 2 : speed === 2 ? 0.5 : 1)}>{speed}×</button><button className="btn sm" onClick={() => setPlaying(!playing)}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? t.ld_pause : t.watchGrow}</button></span></div>
        <input type="range" min={0} max={info.days} value={age} aria-label={t.watchGrow} style={{ '--at': `${(age / info.days) * 100}%` } as React.CSSProperties} onChange={(event) => { setPlaying(false); setDay(Number(event.target.value)) }} />
        <div className="land-stages">{info.stages.map((item, i) => <button key={item.name} className={i === now ? 'on' : i < now ? 'past' : ''} style={{ flexGrow: item.days }} onClick={() => { setPlaying(false); setDay(Math.round(starts[i] + item.days * 0.6)) }} aria-pressed={i === now}><i />{tr(item.name)}</button>)}</div>
        {day !== null && mine?.crop === cropId && <button className="link" onClick={() => setDay(null)}>{t.backToToday}</button>}
      </div>
      <div className="card land-now">
        <div className="eyebrow">{label(`ld_moment_${momentOf(info.id, age / info.days)}`)}</div>
        <b className="subtitle">{tr(stage.name)}</b>
        <small className="muted">{fmt(t.dayRange2, { from: starts[now], to: starts[now] + stage.days })} · {dayText(addDays(sown, starts[now]), language)} – {dayText(addDays(sown, starts[now] + stage.days), language)}</small>
        {stage.work.map((work) => <div key={work} className="land-todo"><span className="grow">{tr(work)}</span><button className="icon-btn soft" aria-label={`${t.ld_addWork}: ${tr(work)}`} onClick={() => { const on = addDays(sown, age); land.act(() => land.plan(`${tr(work)} (${cropName(info.id)})`, on < todayIso() ? todayIso() : on)) }}><CalendarPlus size={18} /></button></div>)}
        <button className="btn soft sm" onClick={() => { const at = scene.current?.centre; if (at) scene.current?.dig({ x: at.x + 1.2, z: at.y + 1.6 }) }}><Shovel size={16} />{t.ld_seeRoots}</button>
      </div>
      <Section title={fmt(t.ld_forMyLand, { n: field.acres })}><div className="facts still">
        <div><Glyph of="sprout" /><b>{count.toLocaleString('en-IN')}</b><small>{fmt(t.ld_plantsAt, { row: rowGap, plant: plantGap })}</small></div>
        <div><Glyph of="basket" /><b>{Math.round(info.yield_q_acre[0] * field.acres)}–{Math.round(info.yield_q_acre[1] * field.acres)} q</b><small>{t.ld_usualYield}</small></div>
        <div><Glyph of="water" /><b>{info.water_mm.toLocaleString('en-IN')} mm</b><small>{t.ld_seasonWater}</small></div>
        <div><Glyph of="package" /><b>{+(info.seed_kg_acre * field.acres).toFixed(1)} kg</b><small>{t.ld_seed}</small></div>
      </div><Source {...info.source} /></Section>
    </>}
  </>
}
