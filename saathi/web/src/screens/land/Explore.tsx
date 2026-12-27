import { ArrowDownToLine, ArrowUpToLine, Trash2 } from 'lucide-react'
import { Glyph } from '../../components/Glyph'
import { Section, Source } from '../../components/Ui'
import { api } from '../../lib/api'
import { dayText } from '../../lib/format'
import { fmt } from '../../state'
import { MARKS } from './Place'
import { sizeOf, type Panel } from './useLand'

const THINGS = [['tractor', 'tractor'], ['well', 'water'], ['house', 'house'], ['cow', 'milk'], ['tree', 'tree'], ['hay', 'package'], ['scarecrow', 'person']] as const

export function Explore({ land }: Panel) {
  const { t, tr, field, scene, setPick, language, go, refresh, toast } = land
  const heights = field.height?.values
  const marks = land.marks.filter((mark) => mark.kind !== 'soil')
  const drop = heights?.length ? Math.max(...heights) - Math.min(...heights) : 0
  const { round, sides } = sizeOf(field)
  const open = (name: string) => { const spot = scene.current?.find(name); if (spot) { scene.current?.choose(spot); setPick({ kind: 'thing', name, spot }) } }
  const goTo = (high: boolean) => { const spot = scene.current?.extreme(high); if (spot) { scene.current?.choose(spot); setPick({ kind: 'spot', spot }) } }
  const middle = () => { const spot = scene.current?.spot(scene.current.centre.x + 1.5, scene.current.centre.y + 1); if (spot) { scene.current?.choose(spot); setPick({ kind: 'spot', spot }) } }
  const label = (key: string) => (t as Record<string, string>)[key]
  return <>
    <Section title={t.ld_onLand}>
      <div className="land-things">{THINGS.map(([name, art]) => <button key={name} onClick={() => open(name)}><Glyph of={art} size={46} />{label(`ld_thing_${name}`)}</button>)}<button onClick={middle}><Glyph of="sprout" size={46} />{t.ld_middle}</button></div>
      {heights && drop > 0.3 && <div className="row land-ends"><button className="btn soft sm" onClick={() => goTo(true)}><ArrowUpToLine size={15} />{t.ld_highest}</button><button className="btn soft sm" onClick={() => goTo(false)}><ArrowDownToLine size={15} />{t.ld_lowest}</button></div>}
    </Section>
    <Section title={marks.length ? fmt(t.ld_marksN, { n: marks.length }) : t.ld_marks}>
      {marks.length === 0 && <p className="small muted">{t.ld_noMarks}</p>}
      <div className="land-marks">{marks.map((mark) => {
        const Icon = MARKS.find(([kind]) => kind === mark.kind)?.[1] ?? MARKS[6][1]
        return <button key={mark.id} className={`k-${mark.kind}`} onClick={() => { const at = scene.current?.toGround(mark); if (!at) return; const spot = scene.current!.spot(...at); scene.current!.choose(spot); setPick({ kind: 'thing', name: 'mark', id: mark.id, spot }) }}><span><Icon size={18} /></span><b>{label(`ld_mark_${mark.kind}`)}</b><small>{mark.text || dayText(mark.day, language)}</small></button>
      })}</div>
    </Section>
    <Section title={t.aboutLand}><div className="facts still">
      <div><Glyph of="map" /><b>{fmt(t.acres, { n: field.acres })}</b><small>{fmt(t.hectare, { n: (field.acres * 0.404686).toFixed(2) })}</small></div>
      <div><Glyph of="compass" /><b>{Math.round(round)} m</b><small>{fmt(t.ld_roundTheField, { n: sides.length })}</small></div>
      {field.soil && <div><Glyph of="soil" /><b>{tr(field.soil.texture.replaceAll('_', ' '))}</b><small>{fmt(t.soilPh, { n: field.soil.ph })}</small></div>}
      {heights && <div><Glyph of="chart" /><b>{fmt(t.metres, { n: drop.toFixed(1) })}</b><small>{t.slopeNote}</small></div>}
    </div>
    {field.soil && <Source {...field.soil.source} />}<Source name="Copernicus elevation (Open-Meteo), Esri World Imagery" url="https://open-meteo.com/en/docs/elevation-api" /></Section>
    <button className="btn ghost sm danger" onClick={async () => { if (window.confirm(t.removeLandAsk)) await api.del(`/fields/${field.id}`).then(refresh).catch(() => toast(t.tryAgain)) }}><Trash2 size={15} />{t.removeLand}</button>
    <button className="btn soft sm" onClick={() => go('crops')}>{t.myCrops}</button>
  </>
}
