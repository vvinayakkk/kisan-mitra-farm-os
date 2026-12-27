import { House } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { Icon } from '../../components/Glyph'
import { haptic } from '../../lib/haptics'
import { fmt, useApp } from '../../state'
import { spread } from '../market/MandiMap'
import { useNames, type Row } from './parts'

const SIZE = 340
const RING = 134
export const REACH = [5, 10, 15, 25, 40, 60, 100, 150]
const FIELDS = ['M-5 -5H92L74 78-5 96Z', 'M104 -5H214L206 66 88 80Z', 'M228 -5H345V84L220 68Z', 'M-5 110 70 92 84 176-5 196Z', 'M262 90 345 98V206L274 190Z', 'M-5 210 80 190 98 262-5 286Z', 'M112 268 218 262 226 345H96Z', 'M240 256 345 220V345H244Z', 'M-5 300 88 276 84 345H-5Z']

/** The village seen from above with the farmer in the middle. Pull the ring to look nearer or farther. */
export function Radar({ rows, here, reach, onReach, picked, onPick, mine, onMine }: { rows: Row[]; here?: { lat: number; lon: number }; reach: number; onReach: (km: number) => void; picked?: string; onPick: (id: string) => void; mine: number; onMine: () => void }) {
  const { t } = useApp()
  const names = useNames()
  const box = useRef<HTMLDivElement>(null)
  const [pull, setPull] = useState<number | null>(null)
  const scale = RING / reach
  const live = pull ?? reach
  const inside = rows.filter((row) => row.km !== undefined && row.km <= live)
  const spots = useMemo(() => spread(rows.filter((row) => row.km !== undefined && row.km <= reach * 1.25 && row.lat && here).slice(0, 26).map((row) => ({
    row, r: 21, x: SIZE / 2 + (row.lon! - here!.lon) * 111 * Math.cos((here!.lat * Math.PI) / 180) * scale, y: SIZE / 2 - (row.lat! - here!.lat) * 111 * scale,
  })), 2, { w: SIZE, h: SIZE }), [rows, here?.lat, here?.lon, scale, reach])
  const measure = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect()
    const far = Math.hypot(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2) * (SIZE / rect.width)
    return Math.min(150, Math.max(3, Math.round(Math.min(far, 168) / scale)))
  }
  const drop = () => { if (pull !== null) { haptic.press(); onReach(pull); setPull(null) } }
  const ring = live * scale
  return <div className="ex-radar" ref={box} dir="ltr">
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
      <rect width={SIZE} height={SIZE} fill="#f1f0e6" />{FIELDS.map((path, i) => <g key={i}><path d={path} fill={['#e3ead6', '#ebe8d6', '#dce6cf'][i % 3]} /></g>)}
      <path d="M-5 236C60 196 92 214 170 170S290 120 345 146" fill="none" stroke="#fff" strokeWidth="8" /><path d="M150 -5C166 70 158 120 170 170s26 110 60 175" fill="none" stroke="#fff" strokeWidth="6" />
      <path d={`M0 0H${SIZE}V${SIZE}H0ZM${SIZE / 2 + ring} ${SIZE / 2}A${ring} ${ring} 0 1 0 ${SIZE / 2 - ring} ${SIZE / 2}A${ring} ${ring} 0 1 0 ${SIZE / 2 + ring} ${SIZE / 2}Z`} fill="#f7f6f2" fillOpacity=".66" fillRule="evenodd" />
      <circle className="ex-pulse" cx={SIZE / 2} cy={SIZE / 2} r={ring} fill="none" stroke="#52734d" strokeWidth="1.5" />
      <circle cx={SIZE / 2} cy={SIZE / 2} r={ring / 2} fill="none" stroke="#7f927b" strokeDasharray="3 6" /><circle cx={SIZE / 2} cy={SIZE / 2} r={ring} fill="none" stroke="#365333" strokeWidth="2.4" />
    </svg>
    {spots.map(({ row, x, y }) => <button key={row.id} type="button" className={`ex-pin ${row.sample ? 'sample' : ''} ${row.kind} ${row.id === picked ? 'on' : ''}`} hidden={row.km! > live} style={{ left: `${(100 * x) / SIZE}%`, top: `${(100 * y) / SIZE}%` }} aria-pressed={row.id === picked}
      aria-label={`${t[`kind_${row.kind}` as 'kind_sell']}: ${names.item(row.item, row.crop)}, ${row.farmer}, ${fmt(t.kmAway, { km: Math.round(row.km!) })}`} onClick={() => onPick(row.id)}><Icon name={names.art(row)} size={21} /></button>)}
    <button type="button" className="ex-me" aria-label={fmt(t.ex_me, { n: mine })} onClick={onMine}><House size={20} />{mine > 0 && <i>{mine}</i>}</button>
    <span className="ex-grip" style={{ left: '50%', top: `${50 + (100 * ring) / SIZE}%` }} aria-hidden onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setPull(measure(event)) }} onPointerMove={(event) => event.buttons && setPull(measure(event))} onPointerUp={drop} onPointerCancel={() => setPull(null)}>{live} km</span>
    <span className="ex-seen">{fmt(t.ex_seen, { n: inside.length })}</span>
  </div>
}
