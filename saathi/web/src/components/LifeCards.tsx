import '../styles/life.css'
import { Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { dayText, mandi, rupee } from '../lib/format'
import type { Card, Json } from '../lib/types'
import { fmt, useApp, type Route } from '../state'

const PAGES: Record<string, Route> = { loss: 'claim', bill: 'bill', label: 'label', health: 'health', warn: 'near', trucks: 'truck' }

export function LifeBody({ card, head }: { card: Card; head: (title: string, note?: ReactNode, side?: ReactNode) => ReactNode }) {
  const { t, tr, cropName, language, go } = useApp()
  const d = card.data
  const open = <button className="link fc-more" onClick={() => go(PAGES[card.kind])}>{t.lf_openPage}</button>
  const figures = (rows: [string, string][]) => <div className="figures">{rows.map(([value, label]) => <div className="figure" key={label}><b>{value}</b><small>{label}</small></div>)}</div>
  const said = <p className="body">{(d.say as string[] | undefined)?.join(' ')}</p>
  switch (card.kind) {
    case 'loss': return <>{head(`${cropName(d.crop)} · ${t[`ls_${d.cause}` as 'ls_hail']}`, d.status === 'sent' ? t.ls_sent : d.left > 0 ? fmt(t.ls_left, { h: Math.floor(d.left) }) : t.ls_over)}{figures([[`${d.share}%`, t.ls_share], [`${d.acres}`, t.ls_acres], ...(d.value ? [[rupee(d.value), t.worth] as [string, string]] : [])])}<a className="btn block" href="tel:14447"><Phone size={17} />{t.ls_call}</a>{open}</>
    case 'bill': return <>{head(`${cropName(d.crop)} · ${d.quantity} q`, [d.mandi && mandi(d.mandi), dayText(d.day, language)].filter(Boolean).join(' · '), <b className="fc-amount">{rupee(d.paid)}</b>)}{figures([[rupee(d.gross), t.bl_total], [`− ${rupee(d.taken)}`, t.cut_other], ...(d.fair ? [[rupee(d.fair.price), t.bl_fair] as [string, string]] : [])])}{said}{open}</>
    case 'label': return <>{head(d.name || t.lf_label, t[`lb_v_${d.level}` as 'lb_v_fine'])}<ul className="life-flags">{d.flags.slice(0, 4).map((flag: Json, i: number) => <li key={i} className={flag.level}><i /><span><b>{fmt(t[`lb_f_${flag.kind}` as 'lb_f_banned'], { name: flag.name ?? '', days: flag.days ?? 0, crops: (flag.crops ?? []).map(cropName).join(', ') })}</b>{flag.text && <small>{tr(flag.text)}</small>}</span></li>)}</ul>{open}</>
    case 'health': return <>{head(d.name ?? t.lf_health, d.looks.at(-1) ? dayText(d.looks.at(-1).day, language) : '')}{d.reading?.sides && <div className="life-sides">{(['north', 'east', 'south', 'west'] as const).map((side) => <span key={side} className={(d.reading.fell || d.reading.weak) === side ? 'weak' : ''}><small>{t[`lf_${side}`]}</small><b>{Math.round((d.reading.sides[side] ?? 0) * 100)}</b></span>)}</div>}{said}{open}</>
    case 'warn': return <>{head(d.rows.length ? tr(d.rows[0].problem) : t.nb_clear, d.rows.length ? cropName(d.rows[0].crop) : '')}{d.rows.slice(0, 4).map((row: Json, i: number) => <div className="mandi" key={i}><span className="grow"><b>{tr(row.problem)}</b><small>{fmt(t.nb_line, { crop: cropName(row.crop), n: row.farmers, km: row.km, side: t[`nb_${row.side}` as 'nb_north'] })}{row.demo ? ` · ${t.lf_demo}` : ''}</small></span></div>)}{open}</>
    case 'trucks': { const pool = d.rows[0]; return pool ? <>{head(`${cropName(pool.crop)} · ${mandi(pool.mandi)}`, dayText(pool.day, language))}{figures([[`${pool.total} / ${pool.room} q`, t[`tr_${pool.vehicle}` as 'tr_truck']], [rupee(pool.cost), t.tr_cost], [rupee(pool.saved), t.tr_saved]])}{d.rows.slice(1, 4).map((row: Json) => <div className="mandi" key={row.id}><span className="grow"><b>{cropName(row.crop)} · {mandi(row.mandi)}</b><small>{fmt(t.tr_people, { n: row.members.length })}</small></span></div>)}{open}</> : <>{head(t.lf_truck, t.tr_none)}{open}</> }
    default: return null
  }
}
