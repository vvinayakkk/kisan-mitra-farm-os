import { Camera, Layers, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Farm3D, type FarmHandle } from '../components/Farm3D'
import { LandMarker } from '../components/LandMarker'
import { Chips, Empty, Page, Section, Source } from '../components/Ui'
import { api, ApiError } from '../lib/api'
import { cropArt } from '../lib/art'
import { haptic } from '../lib/haptics'
import type { Point, Profile } from '../lib/types'
import { fmt, useApp } from '../state'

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
