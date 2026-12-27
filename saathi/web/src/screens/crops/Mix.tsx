import { MoveHorizontal, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Slide, Stepper, useKept } from '../../components/Kit'
import { Section, Source } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { addDays, monthShort, rupee, short, todayIso } from '../../lib/format'
import type { CropInfo, Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { litresOf, monthOf, nextSowing, press, useDrag, useHint, usePrices, useUndo, worth } from './lib'

export interface Part { crop: string; acres: number }
interface Plan extends Json { parts: Part[] }
const round = (value: number) => Math.round(value * 100) / 100
const snap = (value: number) => Math.round(value * 20) / 20

/** One field cut into strips. Pull a fence between two crops and all the sums follow. */
export function Mix({ start }: { start: string[] }) {
  const { t, crops, home, cropName, language, toast, go } = useApp()
  const { board, priceOf } = usePrices()
  const { rows: plans, save, drop } = useKept<Plan>('plans')
  const [bar, offer] = useUndo()
  const [hint, used] = useHint('mix')
  const land = home?.profile.land_acres || 1
  const [parts, setParts] = useState<Part[]>(() => { const names = [...new Set(start.length ? start : ['wheat', 'onion'])].slice(0, 5); const each = round(land / names.length); return names.map((crop, i) => ({ crop, acres: i ? each : round(land - each * (names.length - 1)) })) })
  const [fall, setFall] = useState(20)
  const [on, setOn] = useState(0)
  const total = parts.reduce((sum, part) => sum + part.acres, 0) || 1
  const info = (id: string) => crops.find((crop) => crop.id === id)
  const known = parts.map((part) => ({ part, crop: info(part.crop) })).filter((row): row is { part: Part; crop: CropInfo } => Boolean(row.crop))
  const sums = known.map(({ part, crop }) => ({ ...worth(crop, priceOf(crop.id), part.acres), water: litresOf(crop.water_mm, part.acres), cut: addDays(nextSowing(crop), crop.days), crop }))
  const add = (key: 'cost' | 'income' | 'left' | 'water') => sums.reduce((sum, row) => sum + (row[key] ?? 0), 0)
  const biggest = [...sums].sort((a, b) => (b.income ?? 0) - (a.income ?? 0))[0]
  const months = useMemo(() => Array.from({ length: 13 }, (_, i) => { const date = new Date(`${todayIso().slice(0, 7)}-15T12:00:00`); date.setMonth(date.getMonth() + i); return date.toISOString().slice(0, 7) }), [])
  const purse = months.map((month) => sums.filter((row) => row.cut.slice(0, 7) === month))
  const topMonth = Math.max(1, ...purse.map((rows) => rows.reduce((sum, row) => sum + (row.income ?? 0), 0)))

  const set = (index: number, acres: number) => setParts(parts.map((part, i) => (i === index ? { ...part, acres: round(acres) } : part)))
  const put = (crop: string) => {
    if (!crop || parts.some((part) => part.crop === crop) || parts.length >= 6) return
    const big = parts.reduce((best, part, i) => (part.acres > (parts[best]?.acres ?? 0) ? i : best), 0)
    const half = parts.length ? round(parts[big].acres / 2) : land
    setParts([...parts.map((part, i) => (i === big ? { ...part, acres: round(part.acres - half) } : part)), { crop, acres: half }])
    setOn(parts.length)
  }
  const edges = parts.map((_, i) => 10 + (parts.slice(0, i).reduce((sum, part) => sum + part.acres, 0) / total) * 340)
  const move = (i: number, x: number) => {
    used()
    const pair = parts[i].acres + parts[i + 1].acres
    const first = Math.min(round(pair - 0.05), Math.max(0.05, snap(((x - edges[i]) / 340) * total)))
    setParts(parts.map((part, j) => (j === i ? { ...part, acres: first } : j === i + 1 ? { ...part, acres: round(pair - first) } : part)))
  }
  const keep = async () => { const key = await save({ parts }); if (key) offer(t.cr_planSaved, () => drop(key)) }

  return <div className="cr-mix">
    <div className="card cr-field">
      <svg viewBox="0 0 360 196" role="group" aria-label={t.cr_mixTitle}>
        <clipPath id="cr-land"><path d="M10 34Q120 18 200 26T350 30V180Q240 192 150 184T10 180Z" /></clipPath>
        <g clipPath="url(#cr-land)">{known.map(({ part, crop }, i) => { const from = edges[i]; const wide = (part.acres / total) * 340; return <g key={part.crop} {...press(() => setOn(i))} aria-pressed={on === i} aria-label={`${cropName(part.crop)} ${fmt(t.acres, { n: part.acres })}`}>
          <rect x={from} y="0" width={wide} height="196" fill={crop.color} opacity={on === i ? 0.5 : 0.3} />
          {Array.from({ length: Math.floor(wide / 15) }, (_, j) => <path key={j} d={`M${from + 8 + j * 15} 14V190`} stroke={crop.color} strokeWidth="5" strokeDasharray="2 9" strokeLinecap="round" />)}
        </g> })}</g>
        <path d="M10 34Q120 18 200 26T350 30V180Q240 192 150 184T10 180Z" fill="none" stroke="#cbbf9f" strokeWidth="3" pointerEvents="none" />
        {known.map(({ part }, i) => { const wide = (part.acres / total) * 340; const x = edges[i] + wide / 2; return wide > 30 && <g key={part.crop} pointerEvents="none"><circle cx={x} cy="86" r="19" fill="#fff" stroke={on === i ? 'var(--forest)' : '#fff'} strokeWidth="2" /><g transform={`translate(${x - 11} 75)`} color="var(--forest)"><Icon name={cropArt(part.crop)} size={22} /></g><rect x={x - 21} y="110" width="42" height="20" rx="10" fill="#fff" /><text x={x} y="124" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--ink)">{part.acres}</text></g> })}
        {parts.slice(1).map((part, i) => <Fence key={part.crop} x={edges[i + 1]} move={(x) => move(i, x)} />)}
      </svg>
      {hint && <p className="cr-hint"><MoveHorizontal size={16} />{t.cr_mixHint}</p>}
      {known.map(({ part }, i) => <div className={`cr-part ${on === i ? 'on' : ''}`} key={part.crop}><i style={{ background: info(part.crop)?.color }} /><Stepper label={cropName(part.crop)} value={part.acres} step={0.25} min={0.1} onChange={(value) => set(i, value)} /><button type="button" className="icon-btn" aria-label={`${t.remove} ${cropName(part.crop)}`} onClick={() => { setParts(parts.filter((_, j) => j !== i)); setOn(0) }}><Trash2 size={16} /></button></div>)}
      <label className="cr-addcrop"><Plus size={18} /><select aria-label={t.addCrop} value="" onChange={(event) => put(event.target.value)}><option value="">{t.addCrop}</option>{[...new Set([...(home?.profile.crops ?? []), ...crops.map((crop) => crop.id)])].filter((id) => !parts.some((part) => part.crop === id)).map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></label>
      <p className={`tiny ${Math.abs(total - land) > 0.04 ? 'cr-over' : ''}`}>{fmt(total > land + 0.04 ? t.cr_landOver : t.cr_landUsed, { n: Math.round(total * 100) / 100, land })}</p>
    </div>
    <div className="cr-cash"><button type="button" onClick={() => go('tools', { view: 'profit' })}><small>{t.expense}</small><b>{short(add('cost'))}</b></button><i>→</i><button type="button" onClick={() => go('market')}><small>{t.cr_mayBring}</small><b>{short(add('income'))}</b></button><i>=</i><button type="button" onClick={() => go('tools', { view: 'breakeven' })} className={add('left') < 0 ? 'bad' : 'good'}><small>{t.cr_left}</small><b>{short(add('left'))}</b></button></div>
    <p className="tiny">{fmt(t.cr_mixWater, { n: Math.round(add('water') / 1e5) })} {sums.some((row) => row.income === null) && t.cr_mixNoPrice} {t.growCaution}</p>
    <Section title={t.cr_whenMoney}><div className="card cr-purse" role="img" aria-label={sums.map((row) => `${cropName(row.crop.id)} ${monthShort(monthOf(row.cut), language)} ${short(row.income ?? 0)}`).join(', ')}>
      <div>{purse.map((rows, i) => <span key={months[i]}>{rows.map((row) => <i key={row.crop.id} style={{ height: `${Math.max(6, ((row.income ?? 0) / topMonth) * 84)}px`, background: row.crop.color }} />)}<small>{i % 2 ? '' : monthShort(Number(months[i].slice(5)), language).slice(0, 4)}</small></span>)}</div>
      <p className="small">{new Set(sums.map((row) => row.cut.slice(0, 7))).size > 1 ? fmt(t.cr_spread, { n: new Set(sums.map((row) => row.cut.slice(0, 7))).size }) : t.cr_oneTime}</p></div></Section>
    {biggest?.income ? <Section title={fmt(t.cr_whatIf, { crop: cropName(biggest.crop.id) })}><div className="card"><Slide label={t.cr_priceFalls} value={fall} min={0} max={70} step={5} show={(value) => `${value}%`} onChange={setFall} /><div className="cr-if"><b className={add('left') - (biggest.income * fall) / 100 < 0 ? 'bad' : ''}>{rupee(add('left') - (biggest.income * fall) / 100)}</b><small>{t.cr_stillLeft}</small></div></div></Section> : null}
    <button className="btn block" style={{ marginTop: 16 }} disabled={!parts.length} onClick={() => void keep()}>{t.cr_savePlan}</button>
    {plans.length > 0 && <Section title={t.cr_plans}>{plans.map((plan) => <div className="mandi" key={plan.key}><button type="button" className="grow cr-plain" onClick={() => { setParts(plan.parts); setOn(0); toast(t.cr_planOpen); window.scrollTo({ top: 0 }) }}><span className="cr-mini">{plan.parts.map((part) => <i key={part.crop} style={{ flex: part.acres, background: info(part.crop)?.color }} />)}</span><b>{plan.parts.map((part) => `${cropName(part.crop)} ${part.acres}`).join(' + ')}</b></button><button className="icon-btn" aria-label={`${t.remove} ${plan.parts.map((part) => cropName(part.crop)).join(' ')}`} onClick={() => void drop(plan.key).then(() => offer(t.removed, () => save({ parts: plan.parts }, plan.key)))}><Trash2 size={17} /></button></div>)}</Section>}
    {board && <Source name={board.source.name} url={board.source.url} asOf={board.as_of} />}
    {bar}
  </div>
}

function Fence({ x, move }: { x: number; move: (x: number) => void }) {
  const drag = useDrag((at) => move(at))
  return <g {...drag} aria-hidden="true"><rect x={x - 20} y="16" width="40" height="176" fill="transparent" /><path d={`M${x} 22V188`} stroke="#8a7a55" strokeWidth="3" />{[34, 62, 146, 174].map((y) => <path key={y} d={`M${x - 5} ${y}h10`} stroke="#8a7a55" strokeWidth="3" />)}<circle cx={x} cy="152" r="14" fill="var(--forest)" stroke="#fff" strokeWidth="2.5" /><g transform={`translate(${x - 8} 144)`} color="#fff"><MoveHorizontal size={16} /></g></g>
}
