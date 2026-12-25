import { MessageCircle, Phone, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Listing, SwapChain } from '../components/Cards'
import { Sheet } from '../components/Sheet'
import { Chips, Empty, Field, Loading, Page, SearchBox, Section } from '../components/Ui'
import { api, ApiError, useData } from '../lib/api'
import { haptic } from '../lib/haptics'
import { rupee } from '../lib/format'
import { openLink } from '../lib/native'
import type { Json, Listing as Row } from '../lib/types'
import { fmt, useApp } from '../state'

const KINDS = ['sell', 'buy', 'barter', 'rent', 'labour', 'transport'] as const
const PER: Record<string, string[]> = { sell: ['quintal', 'kg', 'bag', 'crate', 'piece'], buy: ['quintal', 'kg', 'bag', 'trolley', 'piece'], rent: ['hour', 'day', 'acre'], labour: ['day', 'acre'], transport: ['km', 'trip'], barter: ['quintal', 'kg', 'bag', 'trolley', 'hour'] }

export function Exchange() {
  const { t, tr, toast, refresh } = useApp()
  const [tab, setTab] = useState<'all' | (typeof KINDS)[number] | 'offers'>('all')
  const [query, setQuery] = useState('')
  const [radius, setRadius] = useState('0')
  const kind = tab === 'all' || tab === 'offers' ? '' : tab
  const { data, error, reload } = useData<{ rows: Row[]; swaps: Json[]; offers: Json[] }>(`/exchange?kind=${kind}&radius=${radius}${query.trim().length > 2 ? `&q=${encodeURIComponent(query.trim())}` : ''}`)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ kind: 'sell', item: '', quantity: '', unit: 'quintal', price: '', want: '', note: '' })
  const [target, setTarget] = useState<Row | null>(null)
  const [text, setText] = useState('')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  const put = (change: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...change }))
  const attempt = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await work(); haptic.success(); toast(done); await reload(); void refresh(); return true } catch (problem) { toast(problem instanceof ApiError && problem.status === 409 ? t.sampleOnly : t.tryAgain); return false } finally { setBusy(false) }
  }
  const post = async () => {
    const trade = draft.kind === 'sell' || draft.kind === 'buy' || draft.kind === 'barter'
    const ok = await attempt(async () => {
      const { card } = await api.tool('post_listing', { kind: draft.kind, item: draft.item.trim(), quantity: trade && Number(draft.quantity) ? Number(draft.quantity) : null, unit: trade ? draft.unit : '', per: draft.unit, price: draft.kind !== 'barter' && Number(draft.price) ? Number(draft.price) : null, want: draft.kind === 'barter' ? draft.want.trim() : '', note: draft.note.trim() })
      await api.card(card!.id, 'confirm')
    }, t.posted)
    if (ok) setAdding(false)
  }
  const offers = data?.offers ?? []
  return (
    <Page title={t.exchangeTitle} action={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} />{t.post}</button>}>
      <SearchBox value={query} onChange={setQuery} label={t.searchExchange} />
      <Chips options={[['all', t.all], ...KINDS.map((name) => [name, t[`kind_${name}`]] as [typeof name, string]), ['offers', `${t.offers}${offers.length ? ` ${offers.length}` : ''}`]]} value={tab} onChange={setTab} />
      <Chips options={[['0', t.anyDistance], ['10', '10 km'], ['25', '25 km'], ['50', '50 km'], ['150', '150 km']]} value={radius} onChange={setRadius} label={t.distance} />
      {tab === 'offers' ? offers.length === 0 ? <Empty art={'handshake'} text={t.noOffers} /> : offers.map((row) => <div className="card offer" key={row.id}>
        <span className="row between"><b>{tr(row.item)}</b><span className="pill-tag">{t[`offer_${row.status}` as 'offer_sent']}</span></span><small>{row.received ? `${row.farmer} · ${row.village}` : t.yourOffer}</small><p>{row.text}{row.price ? ` · ${rupee(row.price)}` : ''}</p>
        {row.received && row.status === 'sent' && <div className="two"><button className="btn soft sm" onClick={() => void attempt(() => api.post(`/offers/${row.id}/decline`), t.saved)}>{t.no}</button><button className="btn sm" onClick={() => void attempt(() => api.post(`/offers/${row.id}/accept`), t.offerAccepted)}>{t.accept}</button></div>}
        {row.contact?.phone && <div className="two"><button className="btn soft sm" onClick={() => void openLink(`tel:${row.contact.phone}`)}><Phone size={15} />{row.contact.phone}</button><button className="btn sm whatsapp" onClick={() => void openLink(`https://wa.me/${row.contact.phone.replace(/\D/g, '')}`)}><MessageCircle size={15} />WhatsApp</button></div>}
      </div>) : <>
        {(tab === 'all' || tab === 'barter') && data && data.swaps.length > 0 && <Section title={t.swapsTitle}><div className="swap-row">{data.swaps.map((row, i) => <SwapChain key={i} row={row} />)}</div><p className="tiny">{t.swapNote}</p></Section>}
        {!data ? error ? <Empty art={'cloud'} text={t.noNetwork} /> : <Loading rows={5} /> : data.rows.length === 0 ? <Empty art={'package'} text={t.nothingListed}><button className="btn" onClick={() => setAdding(true)}>{t.post}</button></Empty> : data.rows.map((row) => <Listing key={row.id} row={row}>{row.mine ? <button className="link danger" onClick={() => void attempt(() => api.del(`/listings/${row.id}`), t.removed)}><Trash2 size={14} />{t.remove}</button> : !row.sample && <button className="link" onClick={() => setTarget(row)}>{t.makeOffer}</button>}</Listing>)}
        {data?.rows.some((row) => row.sample) && <p className="tiny">{t.sampleNote}</p>}
      </>}
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.post}>
        <h2 className="subtitle">{t.postTitle}</h2>
        <Chips scroll={false} options={KINDS.map((name) => [name, t[`kind_${name}`]])} value={draft.kind as 'sell'} onChange={(name) => put({ kind: name, unit: PER[name][0] })} />
        <Field label={draft.kind === 'barter' ? t.iGive : t.what}><input value={draft.item} onChange={(event) => put({ item: event.target.value })} maxLength={80} /></Field>
        {draft.kind === 'barter' && <Field label={t.iWant}><input value={draft.want} onChange={(event) => put({ want: event.target.value })} maxLength={80} /></Field>}
        <div className="two">{['sell', 'buy', 'barter'].includes(draft.kind) && <Field label={t.quantity}><input inputMode="decimal" value={draft.quantity} onChange={(event) => put({ quantity: event.target.value.replace(/[^\d.]/g, '') })} /></Field>}<Field label={t.unit}><select value={draft.unit} onChange={(event) => put({ unit: event.target.value })}>{PER[draft.kind].map((unit) => <option key={unit} value={unit}>{tr(unit)}</option>)}</select></Field>
          {draft.kind !== 'barter' && <Field label={fmt(t.pricePer, { unit: tr(draft.unit) })}><input inputMode="numeric" value={draft.price} onChange={(event) => put({ price: event.target.value.replace(/\D/g, '') })} /></Field>}</div>
        <Field label={t.note}><input value={draft.note} onChange={(event) => put({ note: event.target.value })} maxLength={200} /></Field>
        <p className="tiny">{t.postPrivacy}</p>
        <button className="btn block" disabled={busy || draft.item.trim().length < 2 || (draft.kind === 'barter' && draft.want.trim().length < 2)} onClick={() => void post()}>{busy ? <span className="spinner" /> : t.postIt}</button>
      </Sheet>
      <Sheet open={Boolean(target)} onClose={() => setTarget(null)} label={t.makeOffer}>{target && <>
        <h2 className="subtitle">{t.makeOffer}</h2><Listing row={target} />
        <Field label={t.message}><input value={text} onChange={(event) => setText(event.target.value)} maxLength={300} /></Field>
        <Field label={t.yourPrice}><input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/\D/g, ''))} /></Field>
        <button className="btn block" disabled={busy} onClick={() => void attempt(() => api.post(`/exchange/${target.id}/offer`, { text, price: Number(price) || null }), t.offerSent).then((ok) => { if (ok) { setTarget(null); setText(''); setPrice('') } })}>{t.sendOffer}</button>
      </>}</Sheet>
    </Page>
  )
}
