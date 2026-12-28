import '../styles/life.css'
import { Phone } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Scene, type SceneName } from '../life3d/Scene'
import { dayText, mandi, monthShort, rupee } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { Card, Json } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp, type Route } from '../state'

const SCENES: Record<string, [SceneName, Route]> = {
  loss: ['loss', 'claim'], bill: ['bill', 'bill'], label: ['packet', 'label'], haggle: ['trader', 'haggle'], radio: ['radio', 'radio'], croptalk: ['talking', 'talk'], health: ['health', 'health'], warn: ['radar', 'near'],
  walk: ['path', 'walk'], trucks: ['truck', 'truck'], family: ['home', 'family'], lesson: ['school', 'school'], replay: ['river', 'story'], story: ['season', 'story'],
}
export const LIFE_KINDS = Object.keys(SCENES)

/** The page's own 3D picture on the voice screen, moving with what is being said. */
export function LifeShow({ card }: { card: Card }) {
  const { t, cropName } = useApp()
  const { phase, send } = useVoice()
  const d = card.data
  const talking = phase === 'speaking'
  const [picked, setPicked] = useState(-1)
  const scene = useMemo((): object => {
    switch (card.kind) {
      case 'radio': return { ...(d.parts[Math.max(0, picked)] ?? {}), playing: talking, share: Math.max(0, picked) / d.parts.length }
      case 'croptalk': return { crop: d.crop, share: d.age / d.days, mood: d.mood, speaking: talking, poke: picked }
      case 'health': { const look = d.looks.at(-1); return { cells: look?.cells ?? [], size: look?.size, sides: { north: t.lf_north, south: t.lf_south, east: t.lf_east, west: t.lf_west }, weak: d.reading?.fell || d.reading?.weak, level: d.reading?.level } }
      case 'warn': return { rows: d.rows, at: picked < 0 ? 0 : picked }
      case 'trucks': return { members: d.rows[0]?.members ?? [], room: d.rows[0]?.room ?? 40 }
      case 'family': return { people: d.members.filter((row: Json) => row.status === 'joined').length, sees: (d.members.find((row: Json) => row.code && row.code === d.fresh) ?? d.members[0])?.sees ?? [] }
      case 'lesson': return { art: d.art, crop: d.crop, title: d.title, total: 6, badges: d.badge ? 1 : 0, right: d.right, score: d.badge ? '★★★' : '' }
      case 'replay': { const points = d.row?.points ?? []; return { points, at: picked < 0 ? points.findIndex((p: Json) => p.week === (d.row?.best?.week ?? 0)) : picked } }
      case 'story': return { at: 0.72, crop: d.crop, rain: true }
      case 'loss': return { ...d, left: Math.max(0, d.left) }
      case 'label': return { kind: d.kind, name: d.name, danger: d.danger, level: d.level }
      default: return d
    }
  }, [card, picked, talking, t, cropName])
  const topics = ['hello', 'need', 'water', 'cut', 'fear'] as const
  const touch = (id: string) => {
    haptic.tap()
    if (card.kind === 'croptalk') { const next = (Math.max(0, picked) + 1) % topics.length; setPicked(next); return send(t[`tk_${topics[next]}`]) }
    if (card.kind === 'radio') return setPicked((Math.max(0, picked) + 1) % d.parts.length)
    if (/^\d+$/.test(id)) setPicked(Number(id))
  }
  return <div className="show"><div className="show-stage"><Scene name={SCENES[card.kind][0]} state={scene} label={t[`card_${card.kind}` as 'card_loss']} onPick={touch} height={Math.min(370, Math.round(window.innerHeight * 0.42))} /></div></div>
}

export function LifeBody({ card, head }: { card: Card; head: (title: string, note?: ReactNode, side?: ReactNode) => ReactNode }) {
  const { t, tr, cropName, language, go } = useApp()
  const { send } = useVoice()
  const d = card.data
  const open = <button className="link fc-more" onClick={() => go(SCENES[card.kind][1], card.kind === 'replay' ? { view: 'back' } : {})}>{t.lf_openPage}</button>
  const figures = (rows: [string, string][]) => <div className="figures">{rows.map(([value, label]) => <div className="figure" key={label}><b>{value}</b><small>{label}</small></div>)}</div>
  const said = <p className="body">{(d.say as string[] | undefined)?.join(' ')}</p>
  switch (card.kind) {
    case 'loss': return <>{head(`${cropName(d.crop)} · ${t[`ls_${d.cause}` as 'ls_hail']}`, d.status === 'sent' ? t.ls_sent : d.left > 0 ? fmt(t.ls_left, { h: Math.floor(d.left) }) : t.ls_over)}{figures([[`${d.share}%`, t.ls_share], [`${d.acres}`, t.ls_acres], ...(d.value ? [[rupee(d.value), t.worth] as [string, string]] : [])])}<a className="btn block" href="tel:14447"><Phone size={17} />{t.ls_call}</a>{open}</>
    case 'bill': return <>{head(`${cropName(d.crop)} · ${d.quantity} q`, [d.mandi && mandi(d.mandi), dayText(d.day, language)].filter(Boolean).join(' · '), <b className="fc-amount">{rupee(d.paid)}</b>)}{figures([[rupee(d.gross), t.bl_total], [`− ${rupee(d.taken)}`, t.cut_other], ...(d.fair ? [[rupee(d.fair.price), t.bl_fair] as [string, string]] : [])])}{said}{open}</>
    case 'label': return <>{head(d.name || t.lf_label, t[`lb_v_${d.level}` as 'lb_v_fine'])}<ul className="life-flags">{d.flags.slice(0, 4).map((flag: Json, i: number) => <li key={i} className={flag.level}><i /><span><b>{fmt(t[`lb_f_${flag.kind}` as 'lb_f_banned'], { name: flag.name ?? '', days: flag.days ?? 0, crops: (flag.crops ?? []).map(cropName).join(', ') })}</b>{flag.text && <small>{tr(flag.text)}</small>}</span></li>)}</ul>{open}</>
    case 'haggle': return <>{head(cropName(d.crop), d.done ? (d.done === 'deal' ? fmt(t.hg_dealAt, { price: rupee(d.deal), score: d.score }) : t.hg_gone) : t.hg_mood, <b className="fc-amount">{rupee(d.offer)}</b>)}<div className="life-mood"><i><b style={{ width: `${d.mood}%` }} /></i></div><p className="body">{d.say[0]}</p>
      <div className="chips">{d.done ? <button className="chip sm" onClick={() => send(t.hg_again)}>{t.hg_again}</button> : <>{(['quality', 'other_mandi', 'wait', 'bulk'] as const).filter((why) => !d.used.includes(why)).map((why) => <button key={why} className="chip sm" onClick={() => send(t[`hg_r_${why}`])}>{t[`hg_r_${why}`]}</button>)}<button className="chip sm" onClick={() => send(t.hg_accept)}>{t.hg_accept}</button></>}</div>{open}</>
    case 'radio': return <>{head(t.lf_radio, t.rd_eyebrow)}<ol className="life-pins">{d.parts.map((part: Json, i: number) => <li key={i}><b>{i + 1}</b><span className="grow"><small>{t[`rd_p_${part.kind}` as 'rd_p_sky']}</small>{part.text}</span></li>)}</ol>{open}</>
    case 'croptalk': return <>{head(cropName(d.crop), t[`tk_m_${d.mood}` as 'tk_m_happy'])}<p className="body">{d.lines[d.about]}</p><div className="chips">{(['need', 'water', 'cut', 'fear'] as const).map((name) => <button key={name} className="chip sm" onClick={() => send(t[`tk_${name}`])}>{t[`tk_${name}`]}</button>)}</div>{open}</>
    case 'health': return <>{head(d.name ?? t.lf_health, d.looks.at(-1) ? dayText(d.looks.at(-1).day, language) : '')}{d.reading?.sides && <div className="life-sides">{(['north', 'east', 'south', 'west'] as const).map((side) => <span key={side} className={(d.reading.fell || d.reading.weak) === side ? 'weak' : ''}><small>{t[`lf_${side}`]}</small><b>{Math.round((d.reading.sides[side] ?? 0) * 100)}</b></span>)}</div>}{said}{open}</>
    case 'warn': return <>{head(d.rows.length ? tr(d.rows[0].problem) : t.nb_clear, d.rows.length ? cropName(d.rows[0].crop) : '')}{d.rows.slice(0, 4).map((row: Json, i: number) => <div className="mandi" key={i}><span className="grow"><b>{tr(row.problem)}</b><small>{fmt(t.nb_line, { crop: cropName(row.crop), n: row.farmers, km: row.km, side: t[`nb_${row.side}` as 'nb_north'] })}{row.demo ? ` · ${t.lf_demo}` : ''}</small></span></div>)}{open}</>
    case 'walk': return <>{head(t.lf_walk, fmt(t.wk_pinsN, { n: d.pins.length }))}<ol className="life-pins">{d.pins.slice(-5).map((pin: Json, i: number) => <li key={pin.id ?? i}><b>{Math.max(0, d.pins.length - 5) + i + 1}</b><span className="grow"><b>{t[`wk_${pin.kind}` as 'wk_sick']}</b>{pin.text && <small>{pin.text}</small>}</span></li>)}</ol>{said}{open}</>
    case 'trucks': { const pool = d.rows[0]; return pool ? <>{head(`${cropName(pool.crop)} · ${mandi(pool.mandi)}`, dayText(pool.day, language))}{figures([[`${pool.total} / ${pool.room} q`, t[`tr_${pool.vehicle}` as 'tr_truck']], [rupee(pool.cost), t.tr_cost], [rupee(pool.saved), t.tr_saved]])}{d.rows.slice(1, 4).map((row: Json) => <div className="mandi" key={row.id}><span className="grow"><b>{cropName(row.crop)} · {mandi(row.mandi)}</b><small>{fmt(t.tr_people, { n: row.members.length })}</small></span></div>)}{open}</> : <>{head(t.lf_truck, t.tr_none)}{open}</> }
    case 'family': return <>{head(t.lf_family, d.fresh ? fmt(t.fm_waiting, { day: dayText((d.members.find((row: Json) => row.code === d.fresh) ?? d.members[0]).until.slice(0, 10), language) }) : '', d.fresh && <b className="fc-amount">{d.fresh}</b>)}{d.members.map((row: Json) => <div className="mandi" key={row.id}><span className="grow"><b>{row.name}</b><small>{row.sees.map((one: string) => t[`fm_${one}` as 'fm_work']).join(' · ')}</small></span></div>)}{open}</>
    case 'lesson': { const quiz = d.quiz[d.at]; return <>{head(d.title, d.right === undefined ? '' : d.right ? t.sc_right : '')}{d.right === undefined && <ul className="ticks">{d.cards.slice(0, 3).map((one: string) => <li key={one}><span>{one}</span></li>)}</ul>}{quiz ? <><b>{quiz.ask}</b><div className="life-options">{quiz.options.map((text: string, i: number) => <button key={i} onClick={() => send(String(i + 1))}><b>{i + 1}</b>{text}</button>)}</div></> : <p className="body">{d.badge ? t.sc_won : t.sc_retry}</p>}{open}</> }
    case 'replay': return d.row ? <>{head(`${cropName(d.row.crop)} · ${d.row.quantity} q`, dayText(d.row.day, language), <b className="fc-amount">{rupee(d.row.rate)}</b>)}{said}{d.top && figures([[monthShort(d.top.month, language), t.rp_dear], ...(d.row.best ? [[`+ ${rupee(d.row.best.gain)}`, dayText(d.row.best.day, language)] as [string, string]] : [])])}{open}</> : <>{head(t.lf_s_back, t.rp_none)}{open}</>
    default: return <>{head(`${cropName(d.crop)}`, `${dayText(d.sown, language)} – ${dayText(d.ended, language)}`)}{figures([[fmt(t.st_day, { n: d.days }), t.tk_days], [rupee(d.income), t.income], [rupee(d.profit), t.profit]])}<button className="btn block" onClick={() => go('story')}>{t.st_play}</button></>
  }
}
