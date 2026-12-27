import { Pause, Play, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Chips, Field, Loading } from '../../components/Ui'
import { useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { addDays, dayText, mandi, rupee } from '../../lib/format'
import type { Json, Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { moves } from './sums'

type Runner = { crop: string; market?: number; name?: string }
const path = (runner?: Runner) => (runner ? `/market/crop/${runner.crop}?days=400${runner.market ? `&market=${runner.market}` : ''}` : null)

/** Two or three crops or mandis start from the same line; the one whose price grew more runs ahead. */
export function RaceTab({ crop }: { crop: string }) {
  const { t, crops, cropName, profile, language, go } = useApp()
  const [runners, setRunners] = useState<Runner[]>(() => [{ crop }, ...[...(profile?.crops ?? []), 'wheat', 'onion'].filter((id) => id !== crop).slice(0, 1).map((id) => ({ crop: id }))])
  const [span, setSpan] = useState('90')
  const [at, setAt] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const loads = [useData<Json>(path(runners[0])), useData<Json>(path(runners[1])), useData<Json>(path(runners[2]))]
  const { data: mandis } = useData<Quote[]>(`/market/quotes/${crop}?sort=near`)
  const ready = runners.every((_, i) => loads[i].data || loads[i].error)
  const race = useMemo(() => (ready ? moves(runners.map((_, i) => loads[i].data?.history ?? []), Number(span)) : null), [ready, runners, span, loads[0].data, loads[1].data, loads[2].data])
  const end = race?.total ?? 0
  const now = Math.min(at ?? end, end)
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt((value) => { const next = (value ?? 0) + Math.max(1, Math.round(end / 70)); if (next >= end) { setPlaying(false); return end } return next }), 60)
    return () => window.clearInterval(timer)
  }, [playing, end])
  const add = (runner: Runner) => { setRunners((list) => [...list.slice(0, 2), runner]); setAt(null) }
  const all = race?.rows.flat().map((step) => step.move) ?? [0]
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)]
  const left = (move: number) => 7 + (86 * (move - low)) / (high - low || 1)
  const name = (runner: Runner) => (runner.name ? mandi(runner.name) : cropName(runner.crop))
  const lead = race && race.rows.map((row, i) => [row[now].move, i]).sort((a, b) => b[0] - a[0])[0][1]
  return <>
    <div className="mk-race">
      <div className="mk-race-top"><button type="button" className="btn sm" disabled={!race} onClick={() => { if (!playing && now >= end) setAt(0); setPlaying(!playing) }}>{playing ? <Pause size={17} /> : <Play size={17} />}{playing ? t.mk_pause : t.mk_play}</button>
        <Chips scroll={false} options={[['30', t.month1], ['90', t.month3], ['180', t.month6]]} value={span} onChange={(next) => { setSpan(next); setAt(null) }} label={t.mk_time} /></div>
      {!ready ? <Loading rows={3} /> : !race ? <p className="soft-line">{t.mk_race_none}</p> : <>
        <div className="mk-track" dir="ltr"><i className="start" style={{ left: `${left(0)}%` }}><small>{t.mk_start}</small></i>
          {runners.map((runner, i) => { const step = race.rows[i][now]; return <div key={`${runner.crop}${runner.market ?? ''}`} className={`mk-lane ${i === lead ? 'lead' : ''}`}>
            <div className="mk-lane-head"><b>{name(runner)}{!runner.market && <small>{t.stateMiddle}</small>}</b><span>{rupee(step.price)}<em className={step.move >= 0 ? 'up' : 'down'}>{step.move >= 0 ? '+' : '−'}{Math.abs(step.move).toFixed(0)}%</em></span></div>
            <div className="mk-rail"><u style={{ left: `${Math.min(left(0), left(step.move))}%`, width: `${Math.abs(left(step.move) - left(0))}%` }} className={step.move >= 0 ? '' : 'down'} /><span style={{ left: `${left(step.move)}%` }}><Icon name={cropArt(runner.crop)} size={20} /></span></div></div> })}</div>
        <input className="mk-day" type="range" min={0} max={end} value={now} aria-label={t.mk_race_day} aria-valuetext={dayText(addDays(race.start, now), language)} style={{ '--at': `${(100 * now) / end}%` } as React.CSSProperties} onChange={(event) => { setPlaying(false); setAt(Number(event.target.value)) }} />
        <div className="row between mk-dates"><small>{dayText(race.start, language)}</small><b>{dayText(addDays(race.start, now), language)}</b><small>{dayText(race.end, language)}</small></div>
        <p className="mk-past">{fmt(race.rows[lead!][now].move < 0 ? t.mk_race_fell : t.mk_race_line, { name: name(runners[lead!]), price: rupee(Math.round(100 + race.rows[lead!][now].move)) })}</p></>}
    </div>
    <div className="mk-runners">{runners.map((runner, i) => <span key={i}><button type="button" onClick={() => go('price', { crop: runner.crop })}>{name(runner)}</button>{runners.length > 1 && <button type="button" aria-label={fmt(t.mk_drop, { name: name(runner) })} onClick={() => { setRunners(runners.filter((_, n) => n !== i)); setAt(null) }}><X size={16} /></button>}</span>)}</div>
    <div className="two"><Field label={t.mk_add_crop}><select value="" onChange={(event) => event.target.value && add({ crop: event.target.value })}><option value="">{t.mk_choose}</option>{crops.filter((item) => !runners.some((runner) => runner.crop === item.id && !runner.market)).map((item) => <option key={item.id} value={item.id}>{cropName(item.id)}</option>)}</select></Field>
      <Field label={t.mk_add_mandi}><select value="" onChange={(event) => { const row = mandis?.find((item) => String(item.market_id) === event.target.value); if (row) add({ crop, market: row.market_id, name: row.name }) }}><option value="">{t.mk_choose}</option>{(mandis ?? []).filter((row) => !runners.some((runner) => runner.market === row.market_id)).slice(0, 30).map((row) => <option key={row.market_id} value={row.market_id}>{mandi(row.name)}{row.km !== undefined ? ` (${row.km} km)` : ''}</option>)}</select></Field></div>
    <p className="tiny" style={{ marginTop: 10 }}>{t.mk_race_note}</p>
  </>
}
