import { Bell } from 'lucide-react'
import { useState } from 'react'
import { Gauge } from '../../components/Cards'
import { Slide, Stepper, useKept } from '../../components/Kit'
import { Section } from '../../components/Ui'
import { dayText, rupee, todayIso } from '../../lib/format'
import type { Json, PricePoint } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { holding, pastMove } from './sums'

const Sacks = ({ x, count, faded = 0 }: { x: number; count: number; faded?: number }) => <g>{Array.from({ length: 6 }, (_, i) => i < count + faded && <path key={i} d={`M${x + (i % 3) * 21 - 31} ${i < 3 ? -22 : -43}c-4 5-5 11-4 18 0 3 2 4 4 4h9c2 0 4-1 4-4 1-7 0-13-4-18z`} fill={i < count ? '#efe6cf' : 'none'} stroke={i < count ? '#94690b' : '#c4614e'} strokeDasharray={i < count ? undefined : '3 3'} strokeWidth="1.4" />)}</g>

/** A pan balance: selling today on one side, waiting on the other. It leans to the side that leaves more money. */
function Balance({ today, later, lost }: { today: number; later: number | null; lost: number }) {
  const { t } = useApp()
  const lean = later === null ? 0 : Math.max(-9, Math.min(9, (60 * (later - today)) / (today || 1)))
  const drop = Math.sin((lean * Math.PI) / 180) * 104
  const pan = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px)` })
  const gone = Math.min(5, Math.round(lost * 6))
  return <div className="mk-balance"><svg viewBox="0 0 340 218" aria-hidden>
    <ellipse cx="170" cy="207" rx="62" ry="7" fill="#e3ead6" /><path d="M170 44V200M138 204h64" stroke="#365333" strokeWidth="5" strokeLinecap="round" /><circle cx="170" cy="42" r="8" fill="#fff" stroke="#365333" strokeWidth="3" />
    <g className="mk-beam" style={{ transform: `rotate(${lean}deg)`, transformOrigin: '170px 42px' }}><path d="M66 42H274" stroke="#365333" strokeWidth="5" strokeLinecap="round" /></g>
    {[[66, -drop, 6, 0], [274, drop, 6 - gone, gone]].map(([x, y, count, faded]) => <g key={x} className="mk-beam" style={pan(x, 42 + y)}><path d="M0 0-46 106M0 0 46 106" stroke="#59665a" strokeWidth="1.4" fill="none" /><path d="M-54 106H54C48 126 28 130 0 130S-48 126-54 106Z" fill="#e9efdf" stroke="#365333" strokeWidth="1.8" /><g transform="translate(4 106)"><Sacks x={0} count={count} faded={faded} /></g></g>)}
  </svg><div className="mk-pans"><span><small>{t.mk_sell_now}</small><b>{rupee(Math.round(today))}</b></span><span className={later === null ? '' : later >= today ? 'up' : 'down'}><small>{t.mk_if_wait}</small><b>{later === null ? '—' : rupee(Math.round(later))}</b></span></div></div>
}

export function HoldTab({ data, price, history, onAlert }: { data: Json; price: number; history: PricePoint[]; onAlert: (target: number) => void }) {
  const { t, tr, language } = useApp()
  const { rows: stock } = useKept<{ qty: number }>('mk_stock')
  const held = stock.find((row) => row.key === data.crop)?.qty
  const [amount, setAmount] = useState<number | null>(null)
  const [weeks, setWeeks] = useState(4)
  const [store, setStore] = useState(0)
  const [spoil, setSpoil] = useState(0)
  const qty = amount ?? (held || 10)
  const plan = holding(qty, price, weeks, store, spoil)
  const past = pastMove(history, todayIso(), weeks)
  const later = past ? plan.left * price * (1 + past.percent / 100) - plan.cost : null
  const today = qty * price
  const gain = later === null ? 0 : Math.round(later - today)
  return <div className="mk-cols even"><div>
    <Balance today={today} later={later} lost={1 - plan.left / qty} />
    <p className="mk-past">{past ? fmt(past.percent >= 0 ? t.mk_past_up : t.mk_past_down, { from: dayText(past.fromDay, language), to: dayText(past.toDay, language), n: Math.abs(past.percent), a: rupee(past.from), b: rupee(past.to) }) : t.mk_past_none}</p>
    {past && <div className={`verdict ${gain >= 0 ? 'good' : 'bad'}`} role="status"><div className="grow"><b>{fmt(gain >= 0 ? t.mk_wait_more : t.mk_wait_less, { price: rupee(Math.abs(gain)) })}</b><div>{t.mk_past_only}</div></div></div>}
    <div className="mk-even"><span className="grow"><small>{fmt(t.mk_even, { n: weeks })}</small><b>{rupee(plan.even)}</b><small>{plan.even > price ? fmt(t.mk_even_more, { price: rupee(plan.even - price) }) : t.mk_even_zero}</small></span><button className="btn soft sm" onClick={() => onAlert(plan.even)}><Bell size={16} />{t.mk_tell}</button></div>
  </div><div>
    <div className="card mk-load"><b>{t.mk_your_numbers}</b>
      <Slide label={t.mk_weeks} value={weeks} min={1} max={26} show={(n) => fmt(t.mk_n_weeks, { n })} onChange={setWeeks} />
      <Slide label={fmt(t.mk_store, { unit: tr('quintal') })} value={store} min={0} max={200} step={5} show={(n) => rupee(n)} onChange={setStore} />
      <Slide label={t.mk_spoil} value={spoil} min={0} max={40} show={(n) => `${n}%`} onChange={setSpoil} />
      <Stepper label={`${t.quantity} (${tr('quintal')})`} value={qty} min={1} max={5000} onChange={setAmount} />
      <p className="tiny">{fmt(t.mk_left_after, { n: Math.round(plan.left * 10) / 10, unit: tr('quintal'), cost: rupee(Math.round(plan.cost)) })}</p></div>
    <Section title={t.sellOrWait}><div className={`card verdict-old ${data.advice}`}><span className={`advice ${data.advice}`}>{t[`advice_${data.advice}` as 'advice_sell']}</span>
      <Gauge low={data.year_low} high={data.year_high} now={data.now} />
      <ul className="ticks plain">
        {data.month_change !== null && <li>{fmt(data.month_change >= 0 ? t.monthUp : t.monthDown, { n: Math.abs(data.month_change) })}</li>}
        {data.last_year_next_month !== null && <li>{fmt(data.last_year_next_month >= 0 ? t.lastYearUp : t.lastYearDown, { n: Math.abs(data.last_year_next_month) })}</li>}
        {data.msp && <li>{fmt(data.now >= data.msp.price ? t.aboveMsp : t.belowMsp, { price: rupee(data.msp.price) })}</li>}
      </ul><p className="tiny">{t.adviceNote}</p></div></Section>
  </div></div>
}
