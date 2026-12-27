import { useMemo, useState } from 'react'
import { monthShort, rupee } from '../../lib/format'
import { Source } from '../../components/Ui'
import type { CropInfo, PricePoint } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { byMonth } from './sums'

const spot = (turn: number, r: number) => `${(150 + Math.sin(turn) * r).toFixed(1)} ${(150 - Math.cos(turn) * r).toFixed(1)}`

/** Twelve petals, one a month: a longer petal is a dearer month. */
export function YearWheel({ history, info }: { history: PricePoint[]; info?: CropInfo }) {
  const { t, language } = useApp()
  const rows = useMemo(() => byMonth(history), [history])
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  if (rows.length < 6) return <p className="soft-line">{t.shortHistory}</p>
  const sorted = [...rows].sort((a, b) => b.price - a.price)
  const [top, bottom] = [sorted[0], sorted.at(-1)!]
  const harvest = new Set((info?.seasons ?? []).flatMap((season) => season.harvest))
  const now = rows.find((row) => row.month === month)
  const reach = (price: number) => 66 + (54 * (price - bottom.price)) / (top.price - bottom.price || 1)
  const tone = (value: number) => { const place = sorted.findIndex((row) => row.month === value); return place < 3 ? 'high' : place >= sorted.length - 3 ? 'low' : '' }
  return <div className="mk-wheel">
    <svg viewBox="0 0 300 300">
      {Array.from({ length: 12 }, (_, i) => {
        const row = rows.find((item) => item.month === i + 1)
        const [from, to, mid] = [(i - 0.46) * (Math.PI / 6), (i + 0.46) * (Math.PI / 6), i * (Math.PI / 6)]
        const r = row ? reach(row.price) : 50
        const [tx, ty] = spot(mid, 136).split(' ').map(Number)
        const pick = () => setMonth(i + 1)
        return <g key={i} role="button" tabIndex={0} aria-label={`${monthShort(i + 1, language)} ${row ? rupee(row.price) : t.mk_no_record}`} aria-pressed={month === i + 1} className={`mk-petal ${tone(i + 1)} ${month === i + 1 ? 'on' : ''}`} onClick={pick} onKeyDown={(event) => event.key === 'Enter' && pick()}>
          <path d={`M${spot(from, 46)}L${spot(from, 148)}A148 148 0 0 1 ${spot(to, 148)}L${spot(to, 46)}Z`} fill="transparent" />
          <path className="petal" d={`M${spot(from, 46)}L${spot(from, r)}A${r} ${r} 0 0 1 ${spot(to, r)}L${spot(to, 46)}A46 46 0 0 0 ${spot(from, 46)}Z`} />
          <text x={tx} y={ty + 4} textAnchor="middle">{monthShort(i + 1, language)}</text>
          {harvest.has(i + 1) && <circle cx={spot(mid, 55).split(' ')[0]} cy={spot(mid, 55).split(' ')[1]} r="3.4" className="cut" />}
        </g>
      })}
      <text x="150" y="146" textAnchor="middle" className="mk-wheel-month">{monthShort(month, language)}</text><text x="150" y="166" textAnchor="middle" className="mk-wheel-price">{now ? rupee(now.price) : '—'}</text>
    </svg>
    <div className="mk-wheel-side">
      <button type="button" className="high" onClick={() => setMonth(top.month)}><small>{t.mk_dear}</small><b>{monthShort(top.month, language)} · {rupee(top.price)}</b></button>
      <button type="button" className="low" onClick={() => setMonth(bottom.month)}><small>{t.mk_cheap}</small><b>{monthShort(bottom.month, language)} · {rupee(bottom.price)}</b></button>
      {harvest.size > 0 && <small className="mk-dot">{t.mk_harvest_dot}</small>}
      {harvest.size > 0 && info && <span className="mk-wide"><Source name={info.source.name} url={info.source.url} /></span>}
      <small>{fmt(t.mk_one_year, { n: rows.reduce((sum, row) => sum + row.days, 0) })}</small>
    </div>
  </div>
}
