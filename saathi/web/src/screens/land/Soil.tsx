import { MapPinned, Shovel } from 'lucide-react'
import { Glyph } from '../../components/Glyph'
import { Dial } from '../../components/Kit'
import { Empty, Section, Source } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { todayIso } from '../../lib/format'
import { fmt } from '../../state'
import type { Panel } from './useLand'

export function Soil({ land }: Panel) {
  const { t, tr, field, scene, crops, cropName, setCropId, setMode, marks } = land
  const soil = field.soil
  const sample = () => land.act(async () => {
    const farm = scene.current
    if (!farm) return
    await Promise.all(marks.filter((mark) => mark.kind === 'soil').map((old) => land.dropMark(old.key)))
    const jobs: Promise<unknown>[] = []
    const far = farm.ring.reduce((best, p) => Math.max(best, p.distanceTo(farm.centre)), 0)
    let made = 0
    for (let i = 0; i < 24 && made < 6; i += 1) {
      const k = i / 23
      const spot = farm.spot(farm.centre.x + (k * 2 - 1) * far * 0.8, farm.centre.y + (i % 2 ? 1 : -1) * far * 0.34)
      if (!spot.inside || spot.edge < 3 || i % 3 === 2) continue
      jobs.push(land.saveMark({ field: field.id, kind: 'soil', lat: spot.lat, lon: spot.lon, day: todayIso(), text: String(made + 1) }))
      made += 1
    }
    farm.look('corner')
    await Promise.all(jobs)
  })
  const dig = () => { const at = scene.current?.centre; if (at) { land.setLayer('farm'); scene.current?.dig({ x: at.x + 1.2, z: at.y + 1.6 }) } }
  const fits = soil ? crops.map((crop) => ({ crop, gap: Math.max(crop.ph[0] - soil.ph, soil.ph - crop.ph[1], 0) })).sort((a, b) => a.gap - b.gap) : []
  const good = fits.filter((row) => row.gap === 0)
  const poor = fits.filter((row) => row.gap > 0)
  return <>
    <div className="land-next"><button className="btn" onClick={dig}><Shovel size={17} />{t.ld_digSee}</button><button className="btn soft" onClick={sample}><MapPinned size={17} />{t.ld_sampleWhere}</button></div>
    {marks.some((mark) => mark.kind === 'soil') && <ol className="land-steps">{[t.ld_sample1, t.ld_sample2, t.ld_sample3, t.ld_sample4].map((step, i) => <li key={i}><i>{i + 1}</i>{step}</li>)}<button className="link" onClick={() => land.act(() => Promise.all(marks.filter((mark) => mark.kind === 'soil').map((old) => land.dropMark(old.key))))}>{t.ld_clearMarks}</button></ol>}
    {!soil ? <Empty art="soil" text={t.ld_noSoil} /> : <>
      <div className="card land-soil">
        <Dial share={(soil.ph - 4) / 6} text={`pH ${soil.ph}`} note={soil.ph < 6 ? t.ld_acid : soil.ph > 7.8 ? t.ld_alkaline : t.ld_balanced} zones={[[0.33, 'var(--sun)'], [0.63, 'var(--sage)'], [1, 'var(--clay)']]} />
        <div className="land-mix" role="img" aria-label={`${t.ld_sand} ${Math.round(soil.sand)}%, ${t.ld_clay} ${Math.round(soil.clay)}%`}><i style={{ flexGrow: soil.sand, background: '#d9bf8f' }}>{t.ld_sand} {Math.round(soil.sand)}%</i><i style={{ flexGrow: Math.max(1, 100 - soil.sand - soil.clay), background: '#b79a72' }}>{t.ld_silt} {Math.round(100 - soil.sand - soil.clay)}%</i><i style={{ flexGrow: soil.clay, background: '#7b5a3f', color: '#fff' }}>{t.ld_clay} {Math.round(soil.clay)}%</i></div>
        <div className="row land-soil-facts"><span><b>{tr(soil.texture.replaceAll('_', ' '))}</b><small>{t.ld_type}</small></span><span><b>{soil.carbon}%</b><small>{t.carbon}</small></span><span><b>{soil.nitrogen}</b><small>{t.ld_nitrogen}</small></span></div>
      </div>
      <p className="tiny">{t.soilNote}</p><Source {...soil.source} />
      <Section title={fmt(t.ld_likesPh, { n: good.length })}><div className="land-things">{good.map(({ crop }) => <button key={crop.id} onClick={() => { setCropId(crop.id); land.setDay(null); setMode('grow') }}><Glyph of={cropArt(crop.id)} size={46} />{cropName(crop.id)}</button>)}</div>
        {poor.length > 0 && <p className="small muted">{fmt(t.ld_outOfPh, { crops: poor.slice(0, 6).map((row) => cropName(row.crop.id)).join(', ') })}</p>}</Section>
    </>}
  </>
}
