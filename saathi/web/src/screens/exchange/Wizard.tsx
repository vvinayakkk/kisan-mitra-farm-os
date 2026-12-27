import { ArrowLeft, Check, Repeat2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Glyph, Icon } from '../../components/Glyph'
import { Slide } from '../../components/Kit'
import { Chips, Field } from '../../components/Ui'
import { useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { dayText, mandi, rupee } from '../../lib/format'
import type { Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { factor, KIND_ICON, KINDS, ofKind, PER, THINGS, TRADE, useNames, type Draft } from './parts'

const STEPS: Record<string, number> = { quintal: 1, kg: 10, bag: 1, crate: 5, trolley: 1, piece: 10, hour: 1 }

/** Pick what, pick the thing, set the numbers. The card on top is what other farmers will see. */
export function Wizard({ start, busy, onPost }: { start: Draft; busy: boolean; onPost: (draft: Draft) => void }) {
  const { t, tr, crops, cropName, profile, language } = useApp()
  const names = useNames()
  const [draft, setDraft] = useState(start)
  const [step, setStep] = useState(start.item ? (start.kind === 'barter' && !start.want ? 1 : 2) : 0)
  const [side, setSide] = useState<'item' | 'want'>(start.item && start.kind === 'barter' && !start.want ? 'want' : 'item')
  const [more, setMore] = useState(false)
  const put = (change: Partial<Draft>) => setDraft((now) => ({ ...now, ...change }))
  const trade = TRADE.includes(draft.kind)
  const crop = crops.find((row) => [row.name.toLowerCase(), row.id].includes(draft.item.trim().toLowerCase()))
  const weigh = ['sell', 'buy'].includes(draft.kind) ? factor(draft.unit) : 0
  const { data: quotes } = useData<Quote[]>(crop && weigh ? `/market/quotes/${crop.id}?sort=near` : null)
  const quote = quotes?.find((row) => !row.odd)
  const guide = quote ? quote.modal * weigh : 0
  const unit = weigh === 1 ? 10 : 1
  useEffect(() => { if (guide && !draft.price) put({ price: Math.max(1, Math.round(guide / unit) * unit) }) }, [guide])
  const own = profile?.crops ?? []
  const grown = [...own, ...crops.map((row) => row.id).filter((id) => !own.includes(id))]
  const tiles: [string, string, string][] = trade ? [...grown.slice(0, more ? 60 : 5).map((id) => [crops.find((row) => row.id === id)?.name ?? id, cropName(id), cropArt(id)] as [string, string, string]), ...[...THINGS.goods, ...(draft.kind === 'barter' ? THINGS.rent.slice(0, 1) : [])].map(([name, key, art]) => [name, t[key as 'ex_i_tractor'], art] as [string, string, string])]
    : THINGS[draft.kind].map(([name, key, art]) => [name, t[key as 'ex_i_tractor'], art])
  const choose = (name: string) => {
    put(side === 'item' ? { item: name, price: 0 } : { want: name })
    if (draft.kind === 'barter' && side === 'item' && !draft.want) return setSide('want')
    setStep(2)
  }
  const done = draft.item.trim().length > 1 && (draft.kind !== 'barter' || draft.want.trim().length > 1)
  const Kind = KIND_ICON[draft.kind]
  return <div className="ex-wizard">
    <div className="ex-pinboard"><div className="ex-note"><i aria-hidden /><span className="glyph" style={{ width: 46, height: 46 }}>{draft.item ? <Icon name={names.art({ ...draft })} size={24} /> : <Kind size={24} />}</span>
      <span className="grow"><small>{t[`kind_${draft.kind}`]}</small><b>{draft.item ? names.item(draft.item) : '. . . .'}{trade && draft.quantity > 0 ? ` · ${draft.quantity} ${tr(draft.unit)}` : ''}</b>{draft.kind === 'barter' && <b className="want"><Repeat2 size={14} /> {draft.want ? names.item(draft.want) : '. . . .'}</b>}<small>{[profile?.name, profile?.village].filter(Boolean).join(' · ')}</small></span>
      {draft.price > 0 && draft.kind !== 'barter' && <span className="ex-tag"><b>{rupee(draft.price)}</b><small>/ {tr(draft.unit)}</small></span>}</div></div>
    <div className="ex-steps">{step > 0 && <button type="button" className="icon-btn" aria-label={t.ex_step_back} onClick={() => { setStep(step - 1); setSide('item') }}><ArrowLeft size={20} /></button>}<h2 className="subtitle grow">{step === 0 ? t.postTitle : step === 1 ? (draft.kind === 'barter' ? (side === 'item' ? t.iGive : t.iWant) : t.ex_which) : t.ex_numbers}</h2><span aria-hidden>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</span></div>
    {step === 0 && <div className="ex-kinds">{KINDS.map((kind) => { const Art = KIND_ICON[kind]; return <button key={kind} type="button" className={kind === draft.kind ? 'on' : ''} onClick={() => { put({ ...ofKind(kind), item: '', want: '' }); setStep(1) }}><Art size={34} strokeWidth={1.5} /><b>{t[`kind_${kind}`]}</b><small>{t[`ex_k_${kind}`]}</small></button> })}</div>}
    {step === 1 && <><div className="ex-tiles">{tiles.map(([name, label, art]) => <button key={name} type="button" className={(side === 'item' ? draft.item : draft.want) === name ? 'on' : ''} onClick={() => choose(name)}><Glyph of={art} size={44} /><span>{label}</span></button>)}</div>
      {trade && <button type="button" className="btn soft sm block" onClick={() => setMore(!more)}>{more ? t.mk_fewer : t.ex_more_crops}</button>}
      <Field label={t.ex_type}><input value={side === 'item' ? draft.item : draft.want} maxLength={80} onChange={(event) => put({ [side]: event.target.value })} /></Field>
      <button type="button" className="btn block" disabled={(side === 'item' ? draft.item : draft.want).trim().length < 2} onClick={() => choose((side === 'item' ? draft.item : draft.want).trim())}>{t.next}</button></>}
    {step === 2 && <>
      <Chips scroll={false} options={PER[draft.kind].map((name) => [name, tr(name)])} value={draft.unit} onChange={(name) => put({ unit: name, price: 0 })} label={t.unit} />
      {trade && <Slide label={t.quantity} value={draft.quantity} min={0} max={Math.max((STEPS[draft.unit] ?? 1) * 100, draft.quantity)} step={STEPS[draft.unit] ?? 1} show={(n) => (n ? `${n} ${tr(draft.unit)}` : t.ex_not_said)} onChange={(quantity) => put({ quantity })} />}
      {draft.kind !== 'barter' && (guide > 0 ? <>
        <Slide label={fmt(t.pricePer, { unit: tr(draft.unit) })} value={draft.price || guide} min={Math.round(guide * 0.6)} max={Math.round(guide * 1.4)} step={unit} show={(value) => rupee(value)} onChange={(price) => put({ price })} />
        <div className="ex-guide"><i style={{ left: '50%' }} /><button type="button" onClick={() => put({ price: Math.max(1, Math.round(guide / unit) * unit) })}>{fmt(t.ex_guide, { mandi: mandi(quote!.name), price: rupee(Math.round(guide * 100) / 100, 2), day: dayText(quote!.day, language) })}</button>{quote!.net !== undefined && draft.kind === 'sell' && <small>{fmt(t.ex_guide_net, { price: rupee(Math.round(quote!.net * weigh * 100) / 100, 2) })}</small>}</div></> : null)}
      {draft.kind !== 'barter' && <Field label={guide > 0 ? t.ex_exact : fmt(t.pricePer, { unit: tr(draft.unit) })}><input inputMode="numeric" value={draft.price || ''} placeholder={t.ex_no_price} onChange={(event) => put({ price: Math.min(9999999, Number(event.target.value.replace(/\D/g, ''))) })} /></Field>}
      <Field label={t.note}><input value={draft.note} maxLength={200} placeholder={t.ex_note_hint} onChange={(event) => put({ note: event.target.value })} /></Field>
      <button type="button" className="btn block" disabled={busy || !done} onClick={() => onPost(draft)}>{busy ? <span className="spinner" /> : <><Check size={19} />{t.postIt}</>}</button>
      <p className="tiny" style={{ marginTop: 10 }}>{t.postPrivacy}</p></>}
  </div>
}
