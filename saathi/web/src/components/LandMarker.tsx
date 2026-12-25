import L from 'leaflet'
import { Crosshair, Footprints, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { haptic } from '../lib/haptics'
import { acresOf, latLng, satellite } from '../lib/map'
import { whereAmI } from '../lib/native'
import type { Point } from '../lib/types'
import { fmt, useApp } from '../state'

/** Satellite map. Tap to drop corners, drag a corner to correct it, or walk the edge with the phone. */
export function LandMarker({ start, fly, onDone, busy, extra }: { start: Point; fly?: boolean; onDone: (points: Point[]) => void; busy?: boolean; extra?: React.ReactNode }) {
  const { t, toast } = useApp()
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const [points, setPoints] = useState<Point[]>([])
  const [flying, setFlying] = useState(Boolean(fly))
  const [size, setSize] = useState('')
  const locked = useRef(false)
  locked.current = flying || Boolean(busy)

  useEffect(() => { void api.get(`/land/warm?lat=${start.lat}&lon=${start.lon}`).catch(() => undefined) }, [start.lat, start.lon])

  useEffect(() => {
    const m = satellite(host.current!, fly ? { lat: 22.5, lon: 80 } : start, fly ? 4 : 17)
    map.current = m
    layer.current = L.layerGroup().addTo(m)
    m.on('click', ({ latlng }) => {
      if (locked.current) return
      haptic.tap()
      setPoints((list) => (list.length < 40 ? [...list, { lat: latlng.lat, lon: latlng.lng }] : list))
    })
    let timer = 0
    if (fly) {
      timer = window.setTimeout(() => {
        m.flyTo(latLng(start), 17, { duration: 3.2, easeLinearity: 0.12 })
        m.once('moveend', () => setFlying(false))
      }, 350)
    }
    L.marker(latLng(start), { icon: L.divIcon({ className: 'here', iconSize: [18, 18] }), interactive: false }).addTo(m)
    return () => {
      window.clearTimeout(timer)
      m.remove()
    }
  }, [start.lat, start.lon, fly])

  useEffect(() => {
    const group = layer.current
    if (!group) return
    group.clearLayers()
    if (points.length > 1) (points.length > 2 ? L.polygon(points.map(latLng), { color: '#F4FFE0', weight: 3, fillColor: '#A7D96B', fillOpacity: 0.32, interactive: false }) : L.polyline(points.map(latLng), { color: '#F4FFE0', weight: 3, interactive: false })).addTo(group)
    points.forEach((point, index) => {
      const pin = L.marker(latLng(point), { draggable: true, icon: L.divIcon({ className: 'corner', html: `<b>${index + 1}</b>`, iconSize: [30, 30] }) }).addTo(group)
      pin.on('dragend', () => {
        const { lat, lng } = pin.getLatLng()
        setPoints((list) => list.map((p, i) => (i === index ? { lat, lon: lng } : p)))
      })
    })
  }, [points])

  const here = async (drop: boolean) => {
    const spot = await whereAmI()
    if (!spot) return toast(t.locationOff)
    map.current?.setView(latLng(spot), Math.max(17, map.current.getZoom()))
    if (drop) {
      haptic.success()
      setPoints((list) => [...list, spot])
    }
  }
  const acres = acresOf(points)
  /** A square plot of the given size around the middle of the map; corners can be dragged after. */
  const square = (size: number) => {
    const at = map.current!.getCenter()
    const half = Math.sqrt(size * 4046.86) / 2 / 111320
    const side = half / Math.cos((at.lat * Math.PI) / 180)
    setPoints([[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([y, x]) => ({ lat: at.lat + y * half, lon: at.lng + x * side })))
  }
  return (
    <div className={`marker ${flying ? 'flying' : ''}`}>
      <div className="marker-map" ref={host} />
      {!flying && <>
        <div className="marker-tip" role="status"><b>{points.length < 3 ? t.markTitle : fmt(t.acres, { n: acres.toFixed(2) })}</b><span>{points.length === 0 ? t.markHint : points.length < 3 ? fmt(t.markMore, { n: 3 - points.length }) : t.markReady}</span></div>
        {points.length === 0 && <label className="marker-size"><span>{t.landAcres}</span><input inputMode="decimal" placeholder="2" onChange={(event) => setSize(event.target.value.replace(/[^\d.]/g, ''))} onBlur={(event) => { const wanted = Number(event.target.value); if (wanted > 0 && wanted <= 200) square(wanted) }} value={size} /><button className="btn soft sm" disabled={!(Number(size) > 0 && Number(size) <= 200)} onClick={() => square(Number(size))}>{t.drawSize}</button></label>}
        <div className="marker-tools">
          <button onClick={() => void here(false)} aria-label={t.myLocation}><Crosshair size={20} /></button>
          <button onClick={() => void here(true)} aria-label={t.walkCorner}><Footprints size={20} /></button>
          <button onClick={() => { const c = map.current!.getCenter(); setPoints((list) => [...list, { lat: c.lat, lon: c.lng }]) }} aria-label={t.addCorner}><Plus size={20} /></button>
          <button disabled={!points.length} onClick={() => setPoints((list) => list.slice(0, -1))} aria-label={t.undo}><RotateCcw size={20} /></button>
          <button disabled={!points.length} onClick={() => setPoints([])} aria-label={t.clear}><Trash2 size={20} /></button>
        </div>
        <div className="marker-foot">{extra}<button className="btn grow" disabled={points.length < 3 || acres < 0.005 || busy} onClick={() => onDone(points)}>{busy ? <><span className="spinner" />{t.reading}</> : t.thisIsMyLand}</button></div>
      </>}
    </div>
  )
}
