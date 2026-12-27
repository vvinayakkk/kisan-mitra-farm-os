import { Bug, Camera, CloudRainWind, Droplets, Eye, Footprints, Layers, Leaf, Map as MapIcon, Maximize2, Mountain, Move3d, Plus, Shovel, Sprout, SquareDashedMousePointer, Tractor, Waves, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Farm3D } from '../../components/Farm3D'
import { Tabs } from '../../components/Kit'
import { Chips, Empty, Page } from '../../components/Ui'
import type { Layer, View } from '../../farm3d/scene'
import { haptic } from '../../lib/haptics'
import type { Field } from '../../lib/types'
import { useApp } from '../../state'
import '../../styles/land.css'
import { Explore } from './Explore'
import { Grow } from './Grow'
import { Place } from './Place'
import { Plan } from './Plan'
import { Soil } from './Soil'
import { WaterPanel } from './Water'
import { WhatIf } from './WhatIf'
import { WorkPanel } from './Work'
import { useLand, type Mode } from './useLand'

export function Land() {
  const { t, tr, home, go } = useApp()
  const fields = home?.fields ?? []
  const [chosen, setChosen] = useState('')
  const field = fields.find((item) => item.id === chosen) ?? fields[0]
  if (home && !field) return <Page title={t.landTitle}><Empty art="map" text={t.addLandNote}><button className="btn" onClick={() => go('mark')}>{t.addLand}</button></Empty></Page>
  if (!field) return <Page title={t.landTitle}><div className="farm-stage wait" /></Page>
  return <LandOf key={field.id} field={field} head={fields.length > 1 && <Chips options={fields.map((item) => [item.id, `${tr(item.name)} · ${item.acres}`])} value={field.id} onChange={setChosen} />} />
}

function LandOf({ field, head }: { field: Field; head: React.ReactNode }) {
  const land = useLand(field)
  const { t, go, scene, layer, setLayer, pick, setPick, placing, setPlacing } = land
  const [view, setView] = useState<View>('corner')
  const [full, setFull] = useState(false)
  const [hint, setHint] = useState(true)
  const [ready, setReady] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const look = (next: View) => { haptic.tap(); setHint(false); setView(next); setPick(null); scene.current?.dig(null); scene.current?.look(next) }
  useEffect(() => { document.body.classList.toggle('no-scroll', full); return () => document.body.classList.remove('no-scroll') }, [full])
  useEffect(() => {
    if (!ready) return
    scene.current?.build(land.things.map((item) => ({ id: item.key, model: item.kind === 'pond' ? 'pond' : MODEL[item.kind] ?? item.kind, lat: item.lat, lon: item.lon, size: item.kind === 'pond' ? 1.4 : 2.1 })))
  }, [ready, land.things])
  const heat = layer === 'height' || layer === 'flow'
  const flat = !field.height || Math.max(...field.height.values) - Math.min(...field.height.values) <= 0.3
  const share = async () => {
    const picture = scene.current?.picture()
    if (!picture) return
    const file = new File([await (await fetch(picture)).blob()], 'my-farm.jpg', { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => undefined)
    else Object.assign(document.createElement('a'), { href: picture, download: 'my-farm.jpg' }).click()
  }
  const modes: [Mode, string, typeof Eye][] = [['look', t.ld_look, Eye], ['grow', t.ld_grow, Sprout], ['work', t.ld_work, Tractor], ['water', t.ld_water, Droplets], ['plan', t.ld_plan, SquareDashedMousePointer], ['weather', t.ld_whatif, CloudRainWind], ['soil', t.ld_soil, Shovel]]
  const layers: [Layer, string, typeof Eye][] = [['farm', t.layer_farm, Leaf], ['photo', t.layer_photo, MapIcon], ['height', t.layer_height, Mountain], ['flow', t.ld_flow, Waves]]
  const views: [View, string, typeof Eye][] = [['corner', t.ld_viewCorner, Move3d], ['top', t.ld_viewTop, Layers], ['walk', t.ld_viewWalk, Footprints]]
  const Panel = { look: Explore, grow: Grow, work: WorkPanel, water: WaterPanel, plan: Plan, weather: WhatIf, soil: Soil }[land.mode]
  return (
    <Page title={land.tr(field.name)} className="land-page" action={<button className="icon-btn soft" aria-label={t.addLand} onClick={() => go('mark')}><Plus size={20} /></button>}>
      {head}
      <div className={`farm-stage land-stage ${full ? 'full' : ''}`} ref={stage}>
        <Farm3D ref={scene} label={t.farm3d} onReady={() => setReady(true)} plan={{ points: field.points, heights: field.height, soil: field.soil?.texture, plots: land.plots, layer, sky: land.sky, hour: land.hour, marks: land.marks, flood: land.flood, thirst: land.thirst }}
          onPick={(found) => { haptic.tap(); setHint(false); setPick(found) }} />
        <div className="land-views">{views.map(([name, label, Icon]) => <button key={name} className={view === name ? 'on' : ''} aria-pressed={view === name} aria-label={label} title={label} onClick={() => look(name)}><Icon size={18} /></button>)}
          <button aria-label={full ? t.close : t.viewFull} title={t.viewFull} onClick={() => setFull(!full)}>{full ? <X size={18} /> : <Maximize2 size={18} />}</button>
          <button aria-label={t.savePicture} title={t.savePicture} onClick={() => void share()}><Camera size={18} /></button></div>
        {view === 'walk' && <div className="land-walk" role="group" aria-label={t.ld_viewWalk}>
          <button aria-label={t.ld_turnLeft} onClick={() => scene.current?.step(0, -0.45)}>↺</button><button aria-label={t.ld_forward} onClick={() => scene.current?.step(1.7)}>↑</button><button aria-label={t.ld_turnRight} onClick={() => scene.current?.step(0, 0.45)}>↻</button><button aria-label={t.ld_backward} onClick={() => scene.current?.step(-1.7)}>↓</button></div>}
        {(placing || (hint && !heat)) && !pick && <div className="land-hint" role="status">{placing ? t.ld_tapToPlace : t.ld_hint}{placing && <button onClick={() => setPlacing(null)}>{t.cancel}</button>}</div>}
        {heat && !pick && (flat ? <div className="land-hint still" role="status">{t.ld_flatLand}</div> : <div className="land-key"><span>{t.ld_lowGround}</span><i /><span>{t.ld_highGround}</span></div>)}
        {!pick && <div className="land-layers" role="group" aria-label={t.ld_layers}>{layers.map(([name, label, Icon]) => <button key={name} className={layer === name ? 'on' : ''} aria-pressed={layer === name} onClick={() => { haptic.tap(); setLayer(name) }}><Icon size={15} />{label}</button>)}</div>}
        {pick && <Place land={land} />}
      </div>
      {!pick && land.marks.some((mark) => ['sick', 'pest'].includes(mark.kind)) && land.mode === 'look' && <button className="land-alert" onClick={() => go('doctor')}><Bug size={17} />{t.ld_sickHere}</button>}
      <Tabs options={modes} value={land.mode} label={t.ld_modes} onChange={(mode) => { setHint(false); land.setMode(mode); setPick(null); setPlacing(null); scene.current?.dig(null); scene.current?.look(view); if (mode !== 'plan') land.setParts(null); if (mode !== 'weather') { land.setThirst(0); land.setSky(land.home?.weather?.now.sky ?? 'clear') } if (mode !== 'water' && mode !== 'weather') land.setFlood(0); if (mode !== 'water' && layer === 'flow') setLayer('farm') }} />
      <div className="land-panel"><Panel land={land} /></div>
    </Page>
  )
}
export const MODEL: Record<string, string> = { drip: 'drip', sprinkler: 'sprinkler', solarpump: 'solar', shed: 'shed', polyhouse: 'polyhouse', tree: 'mango', beehive: 'beehive', compost: 'compost', tank: 'tank', store: 'store', cow: 'cow', tubewell: 'tubewell' }
