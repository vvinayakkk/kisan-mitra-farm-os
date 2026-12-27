import { Copy, Megaphone, Send } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Slide } from '../../components/Kit'
import { Chips, Field } from '../../components/Ui'
import { useData } from '../../lib/api'
import { dayText, mandi, rupee, todayIso } from '../../lib/format'
import type { Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { factor, Safe, TRADE, useNames, type Kind, type Row } from './parts'

const Person = ({ x }: { x: number }) => <g transform={`translate(${x} 0)`} fill="#fff" stroke="#365333" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><circle cx="0" cy="24" r="10" /><path d="M-9 20Q0 8 9 20M-13 74V50Q-13 37 0 37T13 50V74Z" /></g>

/** Two farmers hold a rope; the knot is the price. The shaded part leaves both better off than the mandi. */
export function Coach({ row, busy, onSend, onAsk }: { row: Row; busy: boolean; onSend: (text: string, price: number | null) => void; onAsk: () => void }) {
  const { t, tr, language, toast } = useApp()
  const names = useNames()
  const unit = row.per || row.unit || ''
  const weigh = row.crop && ['sell', 'buy'].includes(row.kind) ? factor(unit) : 0
  const { data: quotes } = useData<Quote[]>(weigh ? `/market/quotes/${row.crop}?sort=near` : null)
  const quote = quotes?.find((item) => item.km !== undefined && !item.odd)
  const home = quote ? (quote.net ?? quote.modal) * weigh : 0
  const bring = quote ? (quote.modal + (quote.transport ?? 0)) * weigh : 0
  const base = row.price || (quote ? quote.modal * weigh : 0)
  const step = base >= 1000 ? 10 : base >= 100 ? 5 : 1
  const snap = (value: number) => Math.max(step, Math.round(value / step) * step)
  const [low, high] = [snap(Math.min(base * 0.7, home || base) * 0.95), snap(Math.max(base * 1.15, bring) * 1.03)]
  const [offer, setOffer] = useState<number | null>(null)
  const [words, setWords] = useState<string | null>(null)
  const [day, setDay] = useState('')
  const buying = row.kind !== 'buy'
  const price = offer ?? snap(quote && row.price ? (buying ? Math.min : Math.max)(row.price, (row.price + quote.modal * weigh) / 2) : base)
  const share = high > low ? Math.min(1, Math.max(0, (price - low) / (high - low))) : 0.5
  const mine = quote ? (buying ? bring - price : price - home) : 0
  const theirs = quote ? (buying ? price - home : bring - price) : 0
  const what = `${names.item(row.item, row.crop)}${row.qty ? `, ${row.qty} ${tr(row.unit)}` : ''}`
  const ready = useMemo(() => {
    if (row.kind === 'barter') return fmt(t.ex_say_swap, { item: names.item(row.item), want: names.item(row.want) })
    const line = fmt(TRADE.includes(row.kind as Kind) ? (buying ? t.ex_say_buy : t.ex_say_sell) : t.ex_say_hire, { item: what, price: rupee(price), unit: tr(unit) })
    return day ? `${line} ${fmt(t.ex_say_day, { day: dayText(day, language) })}` : line
  }, [t, price, what, unit, day, language, row.id])
  const quick: [string, string][] = [...(row.price ? [[String(row.price), t.ex_their] as [string, string]] : []), ...(quote ? [[String(snap(quote.modal * weigh)), t.ex_mandi] as [string, string], ...(bring > home ? [[String(snap((home + bring) / 2)), t.ex_middle] as [string, string]] : [])] : row.price ? [[String(snap(row.price * 0.9)), '−10%'] as [string, string]] : [])]
  const text = words ?? ready
  const at = 58 + share * 224
  const tone = (value: number) => (value >= 0 ? 'up' : 'down')
  const gain = (value: number) => (Math.abs(value) < step / 2 ? t.ex_same_mandi : fmt(value > 0 ? t.ex_better : t.ex_worse, { price: rupee(Math.round(Math.abs(value))) }))
  const zone = (value: number) => 58 + 224 * Math.min(1, Math.max(0, (value - low) / (high - low || 1)))
  return <div className="ex-coach">
    <h2 className="subtitle">{row.kind === 'barter' ? t.ex_ask_swap : t.ex_talk}</h2>
    <p className="small">{what} · {row.farmer}{row.price ? ` · ${fmt(t.ex_asks, { price: rupee(row.price), unit: tr(unit) })}` : ''}</p>
    {row.kind !== 'barter' && base > 0 && <>
      <div className="ex-rope"><svg viewBox="0 0 340 112" aria-hidden><Person x={24} /><Person x={316} />
        {quote && bring > home && <rect x={zone(home)} y="38" width={Math.max(4, zone(bring) - zone(home))} height="32" rx="10" fill="#d3e2c6" />}
        <path d={`M36 54Q${(36 + at) / 2} 62 ${at} 54T304 54`} fill="none" stroke="#94690b" strokeWidth="4" strokeLinecap="round" />
        {row.price && <path d={`M${zone(row.price)} 32V76`} stroke="#c4614e" strokeWidth="2" strokeDasharray="3 4" />}
        <circle className="ex-knot" cx={at} cy="54" r="11" fill="#365333" stroke="#fff" strokeWidth="3.5" />
        <text x="24" y="98" textAnchor="middle">{low === base ? '' : t.ex_less}</text><text x="316" y="98" textAnchor="middle">{t.ex_more}</text>
        {row.price && <text x={Math.min(270, Math.max(76, zone(row.price)))} y="92" textAnchor="middle" className="ask">{t.ex_ask}</text>}</svg></div>
      <Slide label={fmt(t.ex_my_offer, { unit: tr(unit) })} value={price} min={low} max={high} step={step} show={(value) => rupee(value)} onChange={setOffer} />
      <Chips options={quick.filter(([value], i) => quick.findIndex(([other]) => other === value) === i)} scroll={false} value={String(price)} onChange={(value) => setOffer(Number(value))} label={t.mk_quick} />
      {quote && <><div className="ex-gains"><div className={tone(mine)}><small>{t.ex_you}</small><b>{gain(mine)}</b></div><div className={tone(theirs)}><small>{row.farmer}</small><b>{gain(theirs)}</b></div></div>
        <p className="tiny">{fmt(t.ex_compare, { mandi: mandi(quote.name), price: rupee(Math.round(quote.modal * weigh)), cost: rupee(Math.round((quote.transport ?? 0) * weigh)), unit: tr(unit), day: dayText(quote.day, language) })}</p></>}
    </>}
    {!['sell', 'buy', 'barter'].includes(row.kind) && <Field label={t.ex_when}><input type="date" min={todayIso()} value={day} onChange={(event) => setDay(event.target.value)} /></Field>}
    <Field label={t.ex_words}><textarea rows={3} maxLength={300} className="area" value={text} onChange={(event) => setWords(event.target.value)} /></Field>
    <div className="ex-send"><button type="button" className="btn soft" onClick={() => void navigator.clipboard?.writeText(text).then(() => toast(t.ex_copied)).catch(() => toast(t.tryAgain))}><Copy size={17} />{t.ex_copy}</button>
      {row.sample ? <button type="button" className="btn" onClick={onAsk}><Megaphone size={17} />{t.ex_ask_all}</button> : <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => onSend(text, row.kind === 'barter' ? null : price || null)}><Send size={17} />{t.sendOffer}</button>}</div>
    {row.sample ? <p className="tiny">{t.ex_sample_note}</p> : <Safe />}
  </div>
}
