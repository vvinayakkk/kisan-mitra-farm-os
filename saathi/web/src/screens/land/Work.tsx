import { BookCheck, CalendarPlus, Coins, FastForward, Play, Plane, Shovel, Sprout, SprayCan, Square, Tractor, Truck, Wheat, AlignJustify, Package } from 'lucide-react'
import { useState } from 'react'
import { Slide, Verdict } from '../../components/Kit'
import type { JobKind, JobTick } from '../../farm3d/work'
import { api } from '../../lib/api'
import { addDays, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt } from '../../state'
import { sizeOf, type Panel } from './useLand'

/** Usual working width in feet and speed; only a start, the farmer changes them. */
const JOBS: [JobKind, typeof Tractor, number, number, number][] = [
  ['plough', Shovel, 5, 4, 5], ['level', AlignJustify, 7, 5, 4], ['sow', Sprout, 6, 4, 3.5], ['fertilise', Package, 12, 5, 3], ['spray', SprayCan, 20, 5, 3], ['drone', Plane, 13, 18, 0], ['harvest', Wheat, 7, 3, 6], ['carry', Truck, 8, 8, 3.5],
]

export function WorkPanel({ land }: Panel) {
  const { t, scene, field, cropName, info, refresh, toast } = land
  const [kind, setKind] = useState<JobKind>('plough')
  const [wide, setWide] = useState(5)
  const [speed, setSpeed] = useState(4)
  const [burn, setBurn] = useState(5)
  const [diesel, setDiesel] = useState(90)
  const [hire, setHire] = useState(0)
  const [now, setNow] = useState<JobTick | null>(null)
  const [pace, setPace] = useState(1)
  const label = (key: string) => (t as Record<string, string>)[key]
  const { area } = sizeOf(field)
  const metres = wide * 0.3048
  const run = area / metres
  const hours = (run / (speed * 1000)) * 1.2
  const litres = hours * burn
  const cost = litres * diesel + hours * hire
  const time = hours < 1 ? fmt(t.ld_minutes, { n: Math.max(1, Math.round(hours * 60)) }) : fmt(t.ld_hours, { n: hours.toFixed(1) })
  const running = now !== null && !now.done
  const choose = ([name, , w, s, d]: (typeof JOBS)[number]) => { haptic.tap(); setKind(name); setWide(w); setSpeed(s); setBurn(d); setNow(null); scene.current?.clean() }
  const start = () => { haptic.success(); land.setLayer('farm'); setNow({ share: 0, pass: 0, passes: 0, done: false }); scene.current?.run({ kind, wide: metres }, (tick) => { setNow((old) => (old && !tick.done && old.pass === tick.pass && Math.abs(old.share - tick.share) < 0.01 ? old : { ...tick })); if (tick.done) haptic.success() }) }
  return <>
    <div className="land-jobs" role="group" aria-label={t.ld_chooseWork}>{JOBS.map((job) => { const [name, Icon] = job; return <button key={name} className={kind === name ? 'on' : ''} aria-pressed={kind === name} disabled={running} onClick={() => choose(job)}><span><Icon size={21} /></span>{label(`ld_job_${name}`)}</button> })}</div>
    <div className="land-run">
      {running ? <><div className="land-bar"><i style={{ width: `${now.share * 100}%` }} /></div><div className="row between"><b>{fmt(t.ld_pass, { n: now.pass, all: now.passes })}</b><span className="row"><button className="btn soft sm" aria-label={t.ld_speed} onClick={() => { const next = pace >= 4 ? 1 : pace * 2; setPace(next); if (scene.current) scene.current.pace = next }}><FastForward size={15} />{pace}×</button><button className="btn soft sm" onClick={() => { scene.current?.stop(); setNow(null) }}><Square size={14} />{t.ld_stop}</button></span></div></>
        : <button className="btn block" onClick={start}><Play size={18} />{fmt(t.ld_startJob, { job: label(`ld_job_${kind}`) })}</button>}
    </div>
    <Verdict tone="plain" icon={Tractor} title={fmt(t.ld_jobTakes, { time })}>
      <div className="land-sums"><span><b>{Math.ceil(Math.sqrt(area) / metres)}</b>{t.ld_rounds}</span><span><b>{(run / 1000).toFixed(1)} km</b>{t.ld_drive}</span>{burn > 0 && <span><b>{litres.toFixed(1)} L</b>{t.ld_diesel}</span>}<span><b>{rupee(cost)}</b>{t.ld_cost}</span></div>
    </Verdict>
    <div className="card">
      <Slide label={t.ld_width} value={wide} min={2} max={40} show={(value) => `${value} ft`} onChange={setWide} />
      <Slide label={t.ld_speedKm} value={speed} min={1} max={25} step={0.5} show={(value) => `${value} km/h`} onChange={setSpeed} />
      {kind !== 'drone' && <Slide label={t.ld_burn} value={burn} min={0} max={12} step={0.5} show={(value) => `${value} L`} onChange={setBurn} />}
      {kind !== 'drone' && <Slide label={t.ld_dieselPrice} value={diesel} min={60} max={130} show={(value) => `₹${value}`} onChange={setDiesel} />}
      <Slide label={t.ld_hire} value={hire} min={0} max={2500} step={50} show={(value) => `₹${value}`} onChange={setHire} note={t.ld_workNote} />
    </div>
    <div className="land-next">
      <button className="btn soft" onClick={() => land.act(() => land.note(`${label(`ld_job_${kind}`)}${info ? ` (${cropName(info.id)})` : ''}, ${time}`))}><BookCheck size={17} />{t.ld_didIt}</button>
      <button className="btn soft" onClick={() => land.act(() => land.plan(label(`ld_job_${kind}`), addDays(todayIso(), 1)))}><CalendarPlus size={17} />{t.ld_tomorrow}</button>
      {cost > 0 && <button className="btn soft" onClick={() => land.act(async () => { await api.tool('add_money', { kind: 'expense', amount: Math.round(cost), category: hire ? 'machine' : 'diesel', crop: land.mine?.crop, note: label(`ld_job_${kind}`) }); toast(t.saved); await refresh() })}><Coins size={17} />{fmt(t.ld_saveCost, { cost: rupee(cost) })}</button>}
    </div>
    {now?.done && <button className="link" onClick={() => { scene.current?.clean(); setNow(null) }}>{t.ld_asBefore}</button>}
  </>
}
