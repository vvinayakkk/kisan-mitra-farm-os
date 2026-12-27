import { Bookmark, Inbox, Layers, Plus, Radar as RadarIcon, Repeat2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Listing } from '../../components/Cards'
import { Slide, Tabs, useKept } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Empty, Loading, Page, SearchBox } from '../../components/Ui'
import { api, ApiError, useData } from '../../lib/api'
import { haptic } from '../../lib/haptics'
import { rupee } from '../../lib/format'
import { read, write } from '../../lib/storage'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useUndo } from '../market/Undo'
import { Coach } from './Coach'
import { Mine } from './Mine'
import { KIND_ICON, KINDS, ofKind, START, TRADE, useNames, type Board, type Draft, type Kind, type Offer, type Row } from './parts'
import { Peek } from './Peek'
import { Radar, REACH } from './Radar'
import { Swaps } from './Swaps'
import { Wizard } from './Wizard'

type Tab = 'near' | 'swaps' | 'mine' | 'saved'
const tabOf = (view?: string): Tab => ({ swaps: 'swaps', offers: 'mine', mine: 'mine', saved: 'saved' }[view ?? ''] as Tab) ?? 'near'
const kindOf = (view?: string) => KINDS.find((kind) => kind === view)

export function Exchange() {
  const { t, tr, toast, refresh, place, profile } = useApp()
  const names = useNames()
  const [tab, setTab] = useState<Tab>(tabOf(place.view))
  const [kind, setKind] = useState<Kind | 'all'>(kindOf(place.view) ?? 'all')
  const [query, setQuery] = useState('')
  const [reach, setReach] = useState(25)
  const [picked, setPicked] = useState('')
  const [count, setCount] = useState(6)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [target, setTarget] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState(() => !read('km.ex_hint', false))
  const peek = useRef<HTMLDivElement>(null)
  const { bar, done } = useUndo()
  const { rows: saved, save, drop } = useKept<Json>('ex_saved')
  const { data, error, reload } = useData<Board>('/exchange?kind=&radius=0')
  const { data: search } = useData<Board>(query.trim().length > 2 ? `/exchange?kind=&radius=0&q=${encodeURIComponent(query.trim())}` : null)
  useEffect(() => { setTab(tabOf(place.view)); if (kindOf(place.view)) setKind(kindOf(place.view)!) }, [place])
  const others = useMemo(() => (data?.rows ?? []).filter((row) => !row.mine).sort((a, b) => Number(Boolean(a.sample)) - Number(Boolean(b.sample)) || (a.km ?? 1e6) - (b.km ?? 1e6)), [data])
  const wanted = useMemo(() => others.filter((row) => (kind === 'all' || row.kind === kind) && (!search || search.rows.some((item) => item.id === row.id))), [others, kind, search])
  const inside = wanted.filter((row) => row.km === undefined || row.km <= reach)
  const mine = (data?.rows ?? []).filter((row) => row.mine)
  const offers = data?.offers ?? []
  const waiting = offers.filter((offer) => offer.received && offer.status === 'sent').length
  const chosen = wanted.find((row) => row.id === picked) ?? inside[0]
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
    setTab(value.kind === 'barter' ? 'swaps' : 'mine')
    done(t.posted, () => attempt(() => api.card(id, 'undo')))
  }
  const remove = async (row: Row) => {
    if (await attempt(() => api.del(`/listings/${row.id}`))) done(t.removed, () => attempt(() => publish({ kind: row.kind as Kind, item: row.item, quantity: row.qty, unit: row.unit ?? '', per: row.per, price: row.price, want: row.want ?? '', note: row.note ?? '' })))
  }
  const answer = (offer: Offer, yes: boolean) => void attempt(() => api.post(`/offers/${offer.id}/${yes ? 'accept' : 'decline'}`), yes ? t.offerAccepted : t.saved)
  const start = (value: Partial<Draft> = {}) => { setTarget(null); setDraft({ ...START, ...(value.kind ? ofKind(value.kind) : {}), ...value }) }
  const pick = (id: string) => { setPicked(id); setHint(false); write('km.ex_hint', true); window.setTimeout(() => peek.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60) }
  const open = (id: string) => { const row = others.find((item) => item.id === id); if (!row) return; setTab('near'); if (kind !== 'all' && row.kind !== kind) setKind('all'); if (!wanted.includes(row)) setQuery(''); if (row.km && row.km > reach) setReach(Math.min(150, Math.ceil(row.km))); pick(id); window.setTimeout(() => peek.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80) }
  const ask = (row: Row) => start({ kind: row.kind === 'sell' ? 'buy' : row.kind === 'buy' ? 'sell' : row.kind as Kind, item: row.item, unit: row.per || row.unit || 'quintal', want: row.want ?? '', quantity: row.qty ?? 0, note: TRADE.includes(row.kind as Kind) ? '' : t.ex_need })
  const isSaved = (id: string) => saved.some((row) => row.key === id)
  const keep = (row: Row) => (isSaved(row.id) ? void drop(row.id) : void save({ kind: row.kind, item: row.item, crop: row.crop, farmer: row.farmer, price: row.price, per: row.per, qty: row.qty, unit: row.unit, want: row.want, sample: row.sample }, row.id).then((ok) => ok && toast(t.saved)))
  const askChain = (chain: Json[]) => void attempt(() => Promise.all(chain.slice(1).filter((step) => !step.sample).map((step) => api.post(`/exchange/${step.id}/offer`, { text: fmt(t.ex_say_chain, { item: names.item(chain[0].item), want: names.item(chain[0].want), n: chain.length }), price: null }))), t.offerSent)
  const far = wanted.filter((row) => row.km !== undefined && row.km > reach)
  const index = REACH.reduce((best, km, i) => (Math.abs(km - reach) < Math.abs(REACH[best] - reach) ? i : best), 0)
  return <Page title={t.exchangeTitle} className="mk ex" action={<button className="btn" onClick={() => start()}><Plus size={18} />{t.post}</button>}>
    {bar}
    <div className="mk-tabs"><Tabs label={t.exchangeTitle} value={tab} onChange={setTab} options={[['near', t.ex_near, RadarIcon], ['swaps', t.kind_barter, Repeat2], ['mine', `${t.ex_mine}${waiting ? ` (${waiting})` : ''}`, Inbox], ['saved', t.ex_saved, Bookmark]]} /></div>
    {!data ? error ? <Empty art="cloud" text={t.noNetwork} /> : <Loading rows={5} /> : <>
      {tab === 'near' && <>
        <div className="ex-filter" role="group" aria-label={t.ex_show}>{(['all', ...KINDS] as const).map((name) => { const Art = name === 'all' ? Layers : KIND_ICON[name]; const n = name === 'all' ? others.length : others.filter((row) => row.kind === name).length; return <button key={name} type="button" className={kind === name ? 'on' : ''} aria-pressed={kind === name} onClick={() => { setKind(name); setPicked('') }}><span><Art size={21} strokeWidth={1.7} /><i>{n}</i></span>{name === 'all' ? t.all : t[`kind_${name}`]}</button> })}</div>
        <div className="mk-cols even ex-top"><div>
          <Radar rows={wanted} here={profile?.lat && profile.lon ? { lat: profile.lat, lon: profile.lon } : undefined} reach={reach} onReach={setReach} picked={chosen?.id} onPick={pick} mine={mine.length} onMine={() => setTab('mine')} />
          {hint && <p className="mk-hint">{t.ex_hint}</p>}
          <Slide label={t.ex_reach} value={index} min={0} max={REACH.length - 1} show={() => `${reach} km`} onChange={(i) => setReach(REACH[i])} />
        </div><div ref={peek}>{chosen ? <Peek row={chosen} offer={offers.find((offer) => offer.listing_id === chosen.id && !offer.received)} saved={isSaved(chosen.id)} onSave={() => keep(chosen)} onTalk={() => setTarget(chosen)} onSwap={() => start({ kind: 'barter', item: chosen.want ?? '', want: chosen.item })} onAsk={() => ask(chosen)} />
          : <Empty art="package" text={t.nothingListed}><button className="btn" onClick={() => start(kind === 'all' ? {} : { kind })}>{t.post}</button></Empty>}</div></div>
        <section className="section"><SearchBox value={query} onChange={setQuery} label={t.searchExchange} />
          <div className="ex-list">{inside.slice(0, count).map((row) => <button key={row.id} type="button" className={row.id === chosen?.id ? 'on' : ''} onClick={() => open(row.id)}><Listing row={{ ...row, item: names.item(row.item, row.crop), want: row.want && names.item(row.want) }} /></button>)}</div>
          {inside.length > count && <button className="btn soft block mk-more" onClick={() => setCount(99)}>{fmt(t.ex_more_near, { n: inside.length - count })}</button>}
          {far.length > 0 && <button className="btn soft block mk-more" onClick={() => setReach(Math.min(150, Math.ceil(far.at(-1)!.km!)))}>{fmt(t.ex_farther, { n: far.length })}</button>}
          {others.some((row) => row.sample) && <p className="tiny" style={{ marginTop: 12 }}>{t.ex_samples}</p>}</section></>}
      {tab === 'swaps' && <Swaps swaps={data.swaps} rows={data.rows} busy={busy} onDraft={start} onAsk={askChain} onOpen={open} />}
      {tab === 'mine' && <Mine rows={data.rows} offers={offers} busy={busy} onAnswer={answer} onRemove={(row) => void remove(row)} onPost={() => start()} />}
      {tab === 'saved' && (saved.length ? <div className="ex-list">{saved.map((row) => { const live = others.some((item) => item.id === row.key); return <div key={row.key} className="ex-kept" role="group" aria-label={names.item(row.item, row.crop)}><button type="button" className="grow" onClick={() => (live ? open(row.key) : start({ kind: row.kind, item: row.item, want: row.want ?? '' }))}><Listing row={{ ...row, item: names.item(row.item, row.crop), id: row.key }} />{!live && <small>{t.ex_gone}</small>}</button><button type="button" className="icon-btn soft" aria-label={`${t.ex_unsave} ${names.item(row.item, row.crop)}`} onClick={() => void drop(row.key)}><Bookmark size={19} fill="currentColor" /></button></div> })}</div> : <Empty art="package" text={t.ex_none_saved}><button className="btn soft" onClick={() => setTab('near')}>{t.ex_near}</button></Empty>)}
    </>}
    <Sheet open={Boolean(draft)} onClose={() => setDraft(null)} label={t.post}>{draft && <Wizard start={draft} busy={busy} onPost={(value) => void post(value)} />}</Sheet>
    <Sheet open={Boolean(target)} onClose={() => setTarget(null)} label={t.ex_talk}>{target && <Coach row={target} busy={busy} onAsk={() => ask(target)} onSend={(text, price) => void attempt(() => api.post(`/exchange/${target.id}/offer`, { text, price }), `${t.offerSent}${price ? ` · ${rupee(price)} / ${tr(target.per)}` : ''}`).then((ok) => ok && setTarget(null))} />}</Sheet>
  </Page>
}
