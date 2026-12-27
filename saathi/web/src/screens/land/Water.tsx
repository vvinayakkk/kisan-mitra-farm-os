import { ArrowDownToLine, BookCheck, CalendarPlus, Droplets, Waves } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Slide, Verdict } from '../../components/Kit'
import { Section, Source } from '../../components/Ui'
import { addDays, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt } from '../../state'
import type { Panel } from './useLand'

export function WaterPanel({ land }: Panel) {
  const { t, home, field, scene, flood, setFlood, layer, setLayer, setPick } = land
  const water = home?.water
  const [flow, setFlow] = useState(400)
  const [depth, setDepth] = useState(Math.min(80, Math.max(5, Math.round(water?.need_mm ?? 25))))
  const [drowned, setDrowned] = useState(0)
  useEffect(() => { const timer = window.setTimeout(() => setDrowned(scene.current?.drowned() ?? 0), 120); return () => window.clearTimeout(timer) }, [flood])
  const litres = depth * field.acres * 4046.86
  const hours = litres / flow / 60
  const tone = water?.level === 'now' ? 'bad' : water?.level === 'soon' ? 'warn' : 'good'
  const flat = !field.height || Math.max(...field.height.values) - Math.min(...field.height.values) < 0.3
  return <>
    {water && <Verdict tone={tone} icon={Droplets} title={t[`water_${water.level}` as 'water_now']}>{fmt(t.ld_needRain, { need: water.need_mm, rain: water.next_rain_mm })}</Verdict>}
    <div className="land-next">
      <button className="btn" onClick={() => { haptic.tap(); setLayer('farm'); scene.current?.look('corner'); scene.current?.pour() }}><Droplets size={17} />{t.ld_startWater}</button>
      <button className={`btn soft ${layer === 'flow' ? 'on' : ''}`} aria-pressed={layer === 'flow'} onClick={() => setLayer(layer === 'flow' ? 'farm' : 'flow')}><Waves size={17} />{t.ld_whereRuns}</button>
      <button className="btn soft" onClick={() => { const spot = scene.current?.extreme(false); if (spot) { scene.current?.choose(spot); setPick({ kind: 'spot', spot }) } }}><ArrowDownToLine size={17} />{t.ld_lowest}</button>
    </div>
    {flat && <p className="small muted">{t.ld_flatLand}</p>}
    <Section title={t.ld_pumpTitle}><div className="card">
      <div className="land-tank" aria-hidden><i style={{ height: `${Math.min(100, depth * 1.25)}%` }} /><span>{depth} mm</span></div>
      <Slide label={t.ld_waterDepth} value={depth} min={5} max={80} show={(value) => `${value} mm`} onChange={setDepth} note={fmt(t.ld_asLitres, { n: Math.round(litres).toLocaleString('en-IN') })} />
      <Slide label={t.ld_pumpGives} value={flow} min={50} max={2000} step={10} show={(value) => fmt(t.ld_perMinute, { n: value })} onChange={setFlow} note={t.ld_pumpHow} />
      <Verdict tone="plain" title={fmt(t.ld_runPump, { h: Math.floor(hours), m: Math.round((hours % 1) * 60) })} />
      <div className="land-next"><button className="btn soft" onClick={() => land.act(() => land.note(fmt(t.ld_wateredMm, { n: depth })))}><BookCheck size={17} />{t.ld_didIt}</button><button className="btn soft" onClick={() => land.act(() => land.plan(fmt(t.ld_giveWaterFor, { h: hours.toFixed(1) }), addDays(todayIso(), 1), '06:00'))}><CalendarPlus size={17} />{t.ld_tomorrow}</button></div>
    </div></Section>
    <Section title={t.ld_floodTitle}><div className="card"><Slide label={t.ld_floodLevel} value={Math.round(flood * 100)} min={0} max={100} show={(value) => `${value}%`} onChange={(value) => { setLayer('farm'); setFlood(value / 100) }} note={flood ? fmt(t.ld_drowned, { n: Math.round(drowned * 100) }) : t.ld_floodNote} /></div></Section>
    {home?.weather && <Source {...home.weather.source} />}
  </>
}
