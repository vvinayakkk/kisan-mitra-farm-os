import { Layers, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Listing } from '../../components/Cards'
import { Tabs } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Empty, Loading, Page, SearchBox } from '../../components/Ui'
import { api, ApiError, useData } from '../../lib/api'
import { haptic } from '../../lib/haptics'
import { rupee } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { useUndo } from '../market/Undo'
import { Coach } from './Coach'
import { Mine } from './Mine'
import { KIND_ICON, KINDS, ofKind, START, TRADE, useNames, type Board, type Draft, type Kind, type Offer, type Row } from './parts'
import { Peek } from './Peek'
import { Wizard } from './Wizard'

type Tab = 'near' | 'mine'
const REACH = ['10', '25', '50', '150'] as const
const tabOf = (view?: string): Tab => (view === 'offers' || view === 'mine' ? 'mine' : 'near')
const kindOf = (view?: string) => KINDS.find((kind) => kind === view)

export function Exchange() {
  const { t, tr, toast, refresh, place } = useApp()
  const names = useNames()
  const [tab, setTab] = useState<Tab>(tabOf(place.view))
  const [kind, setKind] = useState<Kind | 'all'>(kindOf(place.view) ?? 'all')
  const [query, setQuery] = useState('')
  const [reach, setReach] = useState<(typeof REACH)[number]>('25')
  const [picked, setPicked] = useState('')
  const [count, setCount] = useState(6)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [target, setTarget] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const { bar, done } = useUndo()
  const { data, error, reload } = useData<Board>('/exchange?kind=&radius=0')
  const { data: search } = useData<Board>(query.trim().length > 2 ? `/exchange?kind=&radius=0&q=${encodeURIComponent(query.trim())}` : null)
  useEffect(() => { setTab(tabOf(place.view)); if (kindOf(place.view)) setKind(kindOf(place.view)!) }, [place])
  const others = useMemo(() => (data?.rows ?? []).filter((row) => !row.mine).sort((a, b) => Number(Boolean(a.sample)) - Number(Boolean(b.sample)) || (a.km ?? 1e6) - (b.km ?? 1e6)), [data])
  const wanted = useMemo(() => others.filter((row) => (kind === 'all' || row.kind === kind) && (!search || search.rows.some((item) => item.id === row.id))), [others, kind, search])
  const inside = wanted.filter((row) => row.km === undefined || row.km <= Number(reach))
  const offers = data?.offers ?? []
  const waiting = offers.filter((offer) => offer.received && offer.status === 'sent').length
  const chosen = others.find((row) => row.id === picked)
  const attempt = async (work: () => Promise<unknown>, text?: string) => {
    setBusy(true)
    try { await work(); haptic.success(); if (text) toast(text); await reload(); void refresh(); return true } catch (problem) { toast(problem instanceof ApiError && problem.status === 409 ? t.sampleOnly : t.tryAgain); return false } finally { setBusy(false) }
  }
  const publish = async (value: Omit<Draft, 'quantity' | 'price'> & { quantity?: number | null; price?: number | null; per?: string }) => {
    const trade = TRADE.includes(value.kind)
    const { card } = await api.tool('post_listing', { kind: value.kind, item: value.item.trim(), quantity: trade && value.quantity ? value.quantity : null, unit: trade ? value.unit : '', per: value.per || value.unit, price: value.kind !== 'barter' && value.price ? value.price : null, want: value.kind === 'barter' ? value.want.trim() : '', note: value.note.trim() })
    await api.card(card!.id, 'confirm')
    return card!.id
  }
  const post = async (value: Draft) => {
    let id = ''
    if (!await attempt(async () => { id = await publish(value) })) return
    setDraft(null)
    setTab('mine')
    done(t.posted, () => attempt(() => api.card(id, 'undo')))
  }
  const remove = async (row: Row) => {
    if (await attempt(() => api.del(`/listings/${row.id}`))) done(t.removed, () => attempt(() => publish({ kind: row.kind as Kind, item: row.item, quantity: row.qty, unit: row.unit ?? '', per: row.per, price: row.price, want: row.want ?? '', note: row.note ?? '' })))
  }
  const answer = (offer: Offer, yes: boolean) => void attempt(() => api.post(`/offers/${offer.id}/${yes ? 'accept' : 'decline'}`), yes ? t.offerAccepted : t.saved)
  const start = (value: Partial<Draft> = {}) => { setTarget(null); setDraft({ ...START, ...(value.kind ? ofKind(value.kind) : {}), ...value }) }
  const ask = (row: Row) => start({ kind: row.kind === 'sell' ? 'buy' : row.kind === 'buy' ? 'sell' : row.kind as Kind, item: row.item, unit: row.per || row.unit || 'quintal', want: row.want ?? '', quantity: row.qty ?? 0, note: TRADE.includes(row.kind as Kind) ? '' : t.ex_need })
  const far = wanted.filter((row) => row.km !== undefined && row.km > Number(reach))
  return <Page title={t.exchangeTitle} className="mk ex" action={<button className="btn" onClick={() => start()}><Plus size={18} />{t.post}</button>}>
    {bar}
    <div className="mk-tabs"><Tabs label={t.exchangeTitle} value={tab} onChange={setTab} options={[['near', t.ex_near], ['mine', `${t.ex_mine}${waiting ? ` (${waiting})` : ''}`]]} /></div>
    {!data ? error ? <Empty art="cloud" text={t.noNetwork} /> : <Loading rows={5} /> : <>
      {tab === 'near' && <>
        <div className="ex-filter" role="group" aria-label={t.ex_show}>{(['all', ...KINDS] as const).map((name) => { const Art = name === 'all' ? Layers : KIND_ICON[name]; const n = name === 'all' ? others.length : others.filter((row) => row.kind === name).length; return <button key={name} type="button" className={kind === name ? 'on' : ''} aria-pressed={kind === name} onClick={() => { setKind(name); setPicked('') }}><span><Art size={21} strokeWidth={1.7} /><i>{n}</i></span>{name === 'all' ? t.all : t[`kind_${name}`]}</button> })}</div>
        <section className="section"><SearchBox value={query} onChange={setQuery} label={t.searchExchange} />
          <Chips scroll={false} label={t.ex_reach} options={REACH.map((km) => [km, `${km} km`])} value={reach} onChange={setReach} />
          {!inside.length && <Empty art="package" text={t.nothingListed}><button className="btn" onClick={() => start(kind === 'all' ? {} : { kind })}>{t.post}</button></Empty>}
          <div className="ex-list">{inside.slice(0, count).map((row) => <button key={row.id} type="button" onClick={() => setPicked(row.id)}><Listing row={{ ...row, item: names.item(row.item, row.crop), want: row.want && names.item(row.want) }} /></button>)}</div>
          {inside.length > count && <button className="btn soft block mk-more" onClick={() => setCount(99)}>{fmt(t.ex_more_near, { n: inside.length - count })}</button>}
          {far.length > 0 && <button className="btn soft block mk-more" onClick={() => setReach('150')}>{fmt(t.ex_farther, { n: far.length })}</button>}
          {others.some((row) => row.sample) && <p className="tiny" style={{ marginTop: 12 }}>{t.ex_samples}</p>}</section></>}
      {tab === 'mine' && <Mine rows={data.rows} offers={offers} busy={busy} onAnswer={answer} onRemove={(row) => void remove(row)} onPost={() => start()} />}
    </>}
    <Sheet open={Boolean(chosen)} onClose={() => setPicked('')} label={chosen ? names.item(chosen.item, chosen.crop) : ''}>{chosen && <Peek row={chosen} offer={offers.find((offer) => offer.listing_id === chosen.id && !offer.received)} onTalk={() => { setPicked(''); setTarget(chosen) }} onSwap={() => { setPicked(''); start({ kind: 'barter', item: chosen.want ?? '', want: chosen.item }) }} onAsk={() => { setPicked(''); ask(chosen) }} />}</Sheet>
    <Sheet open={Boolean(draft)} onClose={() => setDraft(null)} label={t.post}>{draft && <Wizard start={draft} busy={busy} onPost={(value) => void post(value)} />}</Sheet>
    <Sheet open={Boolean(target)} onClose={() => setTarget(null)} label={t.ex_talk}>{target && <Coach row={target} busy={busy} onAsk={() => ask(target)} onSend={(text, price) => void attempt(() => api.post(`/exchange/${target.id}/offer`, { text, price }), `${t.offerSent}${price ? ` · ${rupee(price)} / ${tr(target.per)}` : ''}`).then((ok) => ok && setTarget(null))} />}</Sheet>
  </Page>
}
