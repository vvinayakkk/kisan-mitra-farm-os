import { Copy, Megaphone, Send } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Slide } from '../../components/Kit'
import { Chips, Field } from '../../components/Ui'
import { useData } from '../../lib/api'
import { dayText, mandi, rupee, todayIso } from '../../lib/format'
import type { Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { factor, Safe, TRADE, useNames, type Kind, type Row } from './parts'

/** Asks a farmer for a deal: the price, what it means against the nearest mandi, and the words to send. */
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
  const tone = (value: number) => (value >= 0 ? 'up' : 'down')
  const gain = (value: number) => (Math.abs(value) < step / 2 ? t.ex_same_mandi : fmt(value > 0 ? t.ex_better : t.ex_worse, { price: rupee(Math.round(Math.abs(value))) }))
  return <div className="ex-coach">
    <h2 className="subtitle">{row.kind === 'barter' ? t.ex_ask_swap : t.ex_talk}</h2>
    <p className="small">{what} · {row.farmer}{row.price ? ` · ${fmt(t.ex_asks, { price: rupee(row.price), unit: tr(unit) })}` : ''}</p>
    {row.kind !== 'barter' && base > 0 && <>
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
