import { CalendarPlus, Navigation, Share2, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { MandiRow } from '../../components/Cards'
import { Slide, Stepper, useKept } from '../../components/Kit'
import { Chips, Loading, SearchBox, Section } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { addDays, dayText, mandi, rupee, todayIso } from '../../lib/format'
import { openLink } from '../../lib/native'
import type { Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { MandiMap } from './MandiMap'
import { rank, type Load, type Ranked } from './sums'
import { useUndo } from './Undo'

const money = (value: number) => (value < 0 ? `−${rupee(Math.round(-value))}` : rupee(Math.round(value)))
const START: Load = { qty: 10, perKm: 20, trips: 1, back: false, cut: 0, extra: 0 }

function Journey({ row, reach, qty }: { row: Ranked; reach: number; qty: number }) {
  const { t, tr } = useApp()
  const share = Math.min(1, (row.km ?? 0) / reach)
  const bags = Math.min(8, Math.max(1, Math.ceil(qty / 5)))
  const { hand, sale, truck, cut, extra } = row.sum
  const part = (value: number) => `${Math.max(0, (100 * value) / (sale || 1))}%`
  return <div className="mk-journey" dir="ltr">
    <svg viewBox="0 0 340 92" aria-hidden>
      <path d="M0 78H340" stroke="#c9cfc0" strokeWidth="9" /><path d="M8 78H332" stroke="#fff" strokeWidth="1.6" strokeDasharray="9 8" />
      <g fill="none" stroke="#365333" strokeWidth="1.8" strokeLinejoin="round"><path d="M8 72V52L22 41 36 52V72M17 72V60H27V72" /><path d="M292 72V52M332 72V52M286 52 292 40H332L338 52ZM299 40V52M312 40V52M325 40V52M300 72V63H324V72" /></g>
      <g className="mk-truck" style={{ transform: `translateX(${50 + share * 160}px)` }} fill="#fff" stroke="#365333" strokeWidth="1.8" strokeLinejoin="round">
        {Array.from({ length: bags }, (_, i) => <rect key={i} x={3 + (i % 4) * 11.5} y={i < 4 ? 47 : 38} width="11" height="9" rx="3" fill="#efe6cf" stroke="#94690b" strokeWidth="1.2" />)}
        <path d="M0 56H50V70H0ZM50 48H63L71 58V70H50ZM55 52H62L66 58H55Z" /><circle cx="13" cy="72" r="6" /><circle cx="58" cy="72" r="6" /></g>
    </svg>
    <div className="mk-split" role="img" aria-label={`${t.saleValue} ${rupee(Math.round(sale))}, ${t.inHand} ${money(hand)}`}><i className="keep" style={{ width: part(hand) }} /><i className="haul" style={{ width: part(truck) }} /><i className="fees" style={{ width: part(cut + extra) }} /></div>
    <ul><li><i className="keep" />{t.inHand}<b>{money(hand)}</b></li><li><i className="haul" />{t.transport}<b>{rupee(Math.round(truck))}</b></li><li><i className="fees" />{t.mk_costs}<b>{rupee(Math.round(cut + extra))}</b></li></ul>
    <p className="tiny">{fmt(t.mk_sale_line, { qty, unit: tr('quintal'), price: rupee(row.modal), total: rupee(Math.round(sale)) })}</p>
  </div>
}

export function SellTab({ crop, fallback, market, onMarket }: { crop: string; fallback: Quote[]; market?: Quote | null; onMarket: (row: Quote) => void }) {
  const { t, tr, cropName, profile, language, toast, refresh, go } = useApp()
  const { data: near } = useData<Quote[]>(`/market/quotes/${crop}?sort=near`)
  const { rows: stock } = useKept<{ qty: number }>('mk_stock')
  const { rows: trucks, save: keep } = useKept<Load>('mk_truck')
  const [edit, setEdit] = useState<Partial<Load>>({})
  const [reach, setReach] = useState(100)
  const [picked, setPicked] = useState<number | undefined>(market?.market_id)
  const [all, setAll] = useState(false)
  const [day, setDay] = useState(addDays(todayIso(), 1))
  const [sort, setSort] = useState<'near' | 'net' | 'high' | 'rise'>('near')
  const [search, setSearch] = useState('')
  const { data: quotes } = useData<Quote[]>(`/market/quotes/${crop}?sort=${sort}${search.trim().length > 2 ? `&q=${encodeURIComponent(search.trim())}` : ''}`)
  const { bar, done } = useUndo()
  const held = stock.find((row) => row.key === crop)?.qty
  const load: Load = { ...START, ...trucks.find((row) => row.key === 'mine'), ...(held ? { qty: held } : {}), ...edit }
  const put = (change: Partial<Load>) => setEdit((now) => ({ ...now, ...change }))
  const settings = JSON.stringify({ perKm: load.perKm, trips: load.trips, back: load.back, cut: load.cut, extra: load.extra, qty: load.qty })
  const touched = Object.keys(edit).length > 0
  useEffect(() => {
    if (!touched) return
    const timer = window.setTimeout(() => void keep(JSON.parse(settings), 'mine'), 900)
    return () => window.clearTimeout(timer)
  }, [settings, touched])
  const placed = useMemo(() => (near ?? []).filter((row) => row.km !== undefined && row.km <= 250 && row.lat !== null), [near])
  const nearest = placed[0]?.km ?? 0
  const span = Math.max(reach, Math.ceil((nearest + 5) / 10) * 10)
  const ranked = useMemo(() => rank(placed.length ? placed.filter((row) => row.km! <= span) : fallback.map((row) => ({ ...row, km: row.km ?? near?.find((item) => item.market_id === row.market_id)?.km })), load), [placed, span, fallback, settings, near])
  const shown = ranked.slice(0, 30)
  const chosen = ranked.find((row) => row.market_id === picked) ?? ranked[0]
  if (!near) return <Loading rows={6} />
  if (!chosen) return <p className="soft-line">{t.noPrice}</p>
  const pick = (id: number) => { setPicked(id); const row = ranked.find((item) => item.market_id === id); if (row) onMarket(row) }
  const title = fmt(t.mk_task, { qty: load.qty, unit: tr('quintal'), crop: cropName(crop), mandi: mandi(chosen.name) })
  const plan = () => api.tool('add_task', { title, day, crop }).then(({ card }) => { void refresh(); done(fmt(t.mk_planned, { day: dayText(day, language) }), () => api.card(card!.id, 'undo').then(refresh).catch(() => toast(t.tryAgain))) }).catch(() => toast(t.tryAgain))
  const target = chosen.exact ? `${chosen.lat},${chosen.lon}` : encodeURIComponent(`${mandi(chosen.name)} mandi, ${chosen.district}, ${chosen.state}`)
  const share = `${title}: ${rupee(chosen.modal)} / ${tr('quintal')} (${dayText(chosen.day, language)}, AGMARKNET). ${t.inHand}: ${money(chosen.sum.hand)}`
  return <>{bar}
    <div className="mk-cols even"><div>
      {profile?.lat && profile.lon && placed.length > 0 ? <>
        <MandiMap rows={shown.includes(chosen) ? shown : [...shown.slice(0, 29), chosen]} here={{ lat: profile.lat, lon: profile.lon }} reach={span} picked={chosen.market_id} onPick={pick} />
        <div className="mk-keys"><span><i className="good" />{t.mk_key_good}</span><span><i className="poor" />{t.mk_key_poor}</span><span>{t.mk_key_more}</span>{shown.some((row) => row.odd) && <span><i className="odd" />{t.mk_key_odd}</span>}</div>
        <Slide label={t.mk_reach} value={span} min={20} max={250} step={10} show={(km) => `${km} km`} onChange={setReach} /></> : <p className="soft-line">{profile?.lat ? t.mk_too_far : t.mk_no_place}</p>}
    </div><div>
      <div className="mk-choice"><span className="grow"><small>{chosen.km === undefined ? t.mk_before_haul : chosen.sum.hand < 0 ? t.mk_loss : chosen === ranked[0] ? t.mk_most : t.mk_you_chose}</small><b>{mandi(chosen.name)}</b><small>{[chosen.km !== undefined && fmt(chosen.exact ? t.kmAway : t.kmAbout, { km: chosen.km }), dayText(chosen.day, language), chosen.odd && t.oddPrice].filter(Boolean).join(' · ')}</small></span><strong className={chosen.sum.hand < 0 ? 'danger' : ''}>{money(chosen.sum.hand)}<small>{t.inHand}</small></strong></div>
      <Journey row={chosen} reach={span} qty={load.qty} />
      <div className="mk-acts three">
        <button type="button" onClick={() => void openLink(`https://www.google.com/maps/dir/?api=1&destination=${target}`)}><Navigation size={19} /><span>{t.mk_way}</span></button>
        <button type="button" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(share)}`)}><Share2 size={19} /><span>{t.share}</span></button>
        <button type="button" onClick={() => go('exchange', { view: 'transport' })}><Truck size={19} /><span>{t.mk_find_truck}</span></button></div>
    </div></div>
    <div className="mk-cols even"><Section title={t.mk_load}><div className="card mk-load">
      <Slide label={t.mk_how_much} value={load.qty} min={1} max={Math.max(100, load.qty)} show={(n) => `${n} ${tr('quintal')}`} onChange={(qty) => put({ qty })} />
      <Slide label={t.mk_per_km} value={load.perKm} min={0} max={100} show={(n) => `${rupee(n)} / km`} onChange={(perKm) => put({ perKm })} />
      <Slide label={t.mk_cut} value={load.cut} min={0} max={12} step={0.5} show={(n) => `${n}%`} onChange={(cut) => put({ cut })} />
      <Stepper label={t.mk_trips} value={load.trips} min={1} max={20} onChange={(trips) => put({ trips })} />
      <Stepper label={t.mk_extra} value={load.extra} step={50} max={50000} show={(n) => rupee(n)} onChange={(extra) => put({ extra })} />
      <label className="mk-check"><input type="checkbox" checked={load.back} onChange={(event) => put({ back: event.target.checked })} />{t.mk_back}</label>
      <p className="tiny">{t.mk_load_note}</p>
    </div></Section>
    <Section title={t.mk_ranked}><ol className="mk-ranks">{ranked.slice(0, all ? 30 : 5).map((row, i) => <li key={row.market_id}><button type="button" className={row === chosen ? 'on' : ''} aria-pressed={row === chosen} onClick={() => pick(row.market_id)}><em>{i + 1}</em><span className="grow"><b>{mandi(row.name)}</b><i><u style={{ width: `${Math.max(3, (100 * row.sum.hand) / (ranked[0].sum.hand || 1))}%` }} /></i><small>{rupee(row.modal)}{row.km !== undefined ? ` · ${row.km} km` : ''}{row.odd ? ` · ${t.mk_key_odd}` : ''}</small></span><strong>{money(row.sum.hand)}</strong></button></li>)}</ol>
      {ranked.length > 5 && <button className="btn soft block" onClick={() => setAll(!all)}>{all ? t.mk_fewer : fmt(t.mk_more_mandis, { n: Math.min(30, ranked.length) - 5 })}</button>}</Section></div>
    <div className="card mk-plan"><CalendarPlus size={22} /><span className="grow"><b>{title}</b><label>{t.day} <input type="date" value={day} min={todayIso()} onChange={(event) => setDay(event.target.value || todayIso())} /></label></span><button className="btn sm" onClick={() => void plan()}>{t.mk_plan}</button></div>
    <Section title={t.allMandis}>
      <SearchBox value={search} onChange={setSearch} label={t.searchMandi} />
      <Chips options={[['near', t.nearest], ['net', t.mostMoney], ['high', t.highest], ['rise', t.rising]]} value={sort} onChange={setSort} />
      <p className="tiny" style={{ marginTop: 8 }}>{t.transportNote}</p>
      {!quotes ? <Loading /> : quotes.length ? quotes.slice(0, all || search ? 30 : 6).map((row) => <MandiRow key={row.market_id} row={row} best={row.market_id === chosen.market_id} onClick={() => { if (row.km !== undefined && row.km > span) setReach(Math.min(250, Math.ceil(row.km / 10) * 10)); setPicked(row.market_id); onMarket(row); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />) : <p className="soft-line">{t.nothingFound}</p>}
      {quotes && !all && !search && quotes.length > 6 && <button className="btn soft block mk-more" onClick={() => setAll(true)}>{t.mk_show_all}</button>}
    </Section>
  </>
}
