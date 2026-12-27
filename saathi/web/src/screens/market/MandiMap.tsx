import { House } from 'lucide-react'
import { useMemo } from 'react'
import { mandi, rupee } from '../../lib/format'
import { fmt, useApp } from '../../state'
import type { Ranked } from './sums'

const W = 340
const H = 330
const ROAD = 1.25

export interface Spot { x: number; y: number; r: number }

/** Pushes circles apart so that places sharing one town stay touchable. */
export function spread<T extends Spot>(spots: T[], gapSize = 3, box = { w: W, h: H }): T[] {
  const rows = spots.map((spot) => ({ ...spot }))
  const centre = { x: box.w / 2, y: box.h / 2, r: 21 }
  for (let round = 0; round < 90; round += 1) {
    rows.forEach((a, i) => {
      for (const b of [centre, ...rows.slice(0, i)]) {
        const [dx, dy] = [a.x - b.x || 0.4 + i * 0.13, a.y - b.y || 0.3]
        const far = Math.hypot(dx, dy)
        const need = a.r + b.r + gapSize - far
        if (need <= 0) continue
        const push = b === centre ? need : need / 2
        a.x += (dx / far) * push
        a.y += (dy / far) * push
        if (b !== centre) { b.x -= (dx / far) * push; b.y -= (dy / far) * push }
      }
      a.x = Math.min(box.w - a.r - 2, Math.max(a.r + 2, a.x))
      a.y = Math.min(box.h - a.r - 14, Math.max(a.r + 2, a.y))
    })
  }
  return rows
}

export function MandiMap({ rows, here, reach, picked, onPick }: { rows: Ranked[]; here: { lat: number; lon: number }; reach: number; picked?: number; onPick: (id: number) => void }) {
  const { t } = useApp()
  const scale = (W / 2 - 12) / (reach / ROAD)
  const towns = useMemo(() => {
    const found = new Map<string, Ranked[]>()
    rows.forEach((row) => { const key = `${row.lat!.toFixed(2)}:${row.lon!.toFixed(2)}`; found.set(key, [...(found.get(key) ?? []), row]) })
    return [...found.values()].map((group) => ({ row: group.find((row) => row.market_id === picked) ?? group[0], more: group.length - 1 }))
  }, [rows, picked])
  const spots = useMemo(() => {
    const prices = rows.map((row) => row.modal)
    const [low, high] = [Math.min(...prices), Math.max(...prices)]
    return spread(towns.map(({ row, more }) => ({
      row, more, r: 20 + (6 * (row.modal - low)) / (high - low || 1),
      x: W / 2 + (row.lon! - here.lon) * 111 * Math.cos((here.lat * Math.PI) / 180) * scale, y: H / 2 - (row.lat! - here.lat) * 111 * scale,
    })))
  }, [rows, towns, here.lat, here.lon, scale])
  const ringSizes = [0.33, 0.66, 1].map((part) => Math.round((reach * part) / 5) * 5)
  const good = Math.max(1, Math.ceil(rows.length / 3))
  const chosen = spots.find((spot) => spot.row.market_id === picked)
  return <div className="mk-map" dir="ltr">
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <rect width={W} height={H} fill="#eef2e6" />
      <g fill="none" stroke="#d9e2cb" strokeWidth="9" strokeLinecap="round"><path d={`M-10 ${H * 0.72}C90 ${H * 0.6} 120 ${H * 0.9} 200 ${H * 0.78}S310 ${H * 0.62} 360 ${H * 0.7}`} /></g>
      {[...ringSizes].reverse().map((km) => <g key={km}><circle cx={W / 2} cy={H / 2} r={(km / ROAD) * scale} fill="#fff" fillOpacity=".3" stroke="#a9c49a" strokeDasharray="3 5" /></g>)}
      {chosen && <><path d={`M${W / 2} ${H / 2}L${chosen.x} ${chosen.y}`} stroke="#fff" strokeWidth="8" strokeLinecap="round" /><path className="mk-road" d={`M${W / 2} ${H / 2}L${chosen.x} ${chosen.y}`} stroke="#365333" strokeWidth="2.4" strokeDasharray="7 6" strokeLinecap="round" /></>}
      {ringSizes.map((km) => <text key={km} x={W / 2} y={H / 2 + (km / ROAD) * scale - 5} textAnchor="middle" className="mk-axis ring">{km} km</text>)}
    </svg>
    <span className="mk-home" aria-label={t.mk_you}><House size={19} /></span>
    {spots.map(({ row, more, x, y, r }) => {
      const place = rows.indexOf(row)
      const on = row.market_id === picked
      return <button key={row.market_id} type="button" className={`mk-bubble ${row.odd ? 'odd' : place < good ? 'good' : place >= rows.length - good ? 'poor' : ''} ${on ? 'on' : ''}`} style={{ left: `${(100 * x) / W}%`, top: `${(100 * y) / H}%`, width: `${(200 * r) / W}%` }}
        aria-pressed={on} aria-label={`${mandi(row.name)}, ${rupee(row.modal)}, ${fmt(t.kmAway, { km: row.km ?? 0 })}`} onClick={() => onPick(row.market_id)}><b>{row.modal >= 10000 ? `${(row.modal / 1000).toFixed(1)}k` : row.modal}</b>{more > 0 && <i>+{more}</i>}</button>
    })}
  </div>
}
