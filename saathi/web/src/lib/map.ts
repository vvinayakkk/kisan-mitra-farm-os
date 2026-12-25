import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Point } from './types'

export const SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
export const PLACES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'

export function satellite(host: HTMLElement, centre: Point, zoom: number, live = true): L.Map {
  const map = L.map(host, {
    center: [centre.lat, centre.lon], zoom, zoomControl: false, attributionControl: true, dragging: live, scrollWheelZoom: live, doubleClickZoom: false,
    touchZoom: live, boxZoom: false, keyboard: live, maxZoom: 20, zoomSnap: 0.25,
  })
  map.attributionControl.setPrefix('')
  L.tileLayer(SATELLITE, { maxNativeZoom: 18, maxZoom: 20, keepBuffer: 4, attribution: 'Imagery © Esri, Maxar' }).addTo(map)
  L.tileLayer(PLACES, { maxNativeZoom: 18, maxZoom: 20, opacity: 0.9 }).addTo(map)
  return map
}

export const latLng = (point: Point): [number, number] => [point.lat, point.lon]

export function acresOf(points: Point[]): number {
  if (points.length < 3) return 0
  const perLon = 111320 * Math.cos((points[0].lat * Math.PI) / 180)
  const flat = points.map((p) => [(p.lon - points[0].lon) * perLon, (p.lat - points[0].lat) * 110574])
  const twice = flat.reduce((sum, [x, y], i) => {
    const [nx, ny] = flat[(i + 1) % flat.length]
    return sum + x * ny - nx * y
  }, 0)
  return Math.abs(twice) / 2 / 4046.86
}
