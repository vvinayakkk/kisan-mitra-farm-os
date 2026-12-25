import { Bell, MapPin, Share2, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Gauge, MandiRow } from '../components/Cards'
import { PriceChart, Spark } from '../components/Charts'
import { Sheet } from '../components/Sheet'
import { Change, Chips, Empty, Field, Loading, Page, SearchBox, Section, Source } from '../components/Ui'
import { api, useData } from '../lib/api'
import { cropArt } from '../lib/art'
import { addDays, dayText, mandi, rupee, todayIso } from '../lib/format'
import { openLink } from '../lib/native'
import type { Json, PricePoint, Quote, Ticker } from '../lib/types'
import { fmt, useApp } from '../state'

type Board = { rows: Ticker[]; state: string; states: string[]; source: { name: string; url: string }; as_of: string }

export function Market() {
  const { t, tr, cropName, crops, go, profile } = useApp()
  const [state, setState] = useState('')
  const [group, setGroup] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'mine' | 'up' | 'down' | 'high'>('mine')
  const { data, error } = useData<Board>(`/market/board${state ? `?state=${encodeURIComponent(state)}` : ''}`)
  const groups = useMemo(() => [...new Set(crops.map((crop) => crop.category))], [crops])
  const rows = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const kept = (data?.rows ?? []).filter((row) => {
      const info = crops.find((crop) => crop.id === row.crop)
      const names = `${row.crop} ${info?.name} ${Object.values(info?.names ?? {}).flat().join(' ')}`.toLowerCase()
      return (group === 'all' || row.category === group) && (!wanted || names.includes(wanted))
    })
    if (sort === 'mine') return kept
    return [...kept].sort((a, b) => (sort === 'up' ? b.week - a.week : sort === 'down' ? a.week - b.week : b.price - a.price))
  }, [data, group, query, sort, crops])
  const movers = [...(data?.rows ?? [])].sort((a, b) => Math.abs(b.week) - Math.abs(a.week)).slice(0, 5)
  return (
    <Page title={t.marketTitle} action={<button className="btn soft sm" onClick={() => go('exchange')}>{t.exchangeTitle}</button>}>
      {data && <Source name={data.source.name} url={data.source.url} asOf={data.as_of} proof="proofs/agmarknet.webp" />}
      <SearchBox value={query} onChange={setQuery} label={t.searchCrop} />
      <div className="filters"><label className="select"><MapPin size={15} /><select aria-label={t.state} value={state} onChange={(event) => setState(event.target.value)}><option value="">{profile?.district ? fmt(t.nearPlace, { place: profile.district }) : t.nearMe}</option>{data?.states.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="select"><SlidersHorizontal size={15} /><select aria-label={t.sort} value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="mine">{t.sortMine}</option><option value="up">{t.sortUp}</option><option value="down">{t.sortDown}</option><option value="high">{t.sortHigh}</option></select></label></div>
      <Chips scroll options={[['all', t.all], ...groups.map((name) => [name, tr(name).replace(/^./, (first) => first.toUpperCase())] as [string, string])]} value={group} onChange={setGroup} label={t.category} />
      {!query && group === 'all' && sort === 'mine' && <div className="movers">{movers.map((row) => <button key={row.crop} onClick={() => go('price', { crop: row.crop })}><Glyph of={cropArt(row.crop)} /><b>{cropName(row.crop)}</b><Change value={row.week} /></button>)}</div>}
      {!data ? error ? <Empty art={'cloud'} text={t.noNetwork} /> : <Loading rows={8} /> : rows.length === 0 ? <Empty art={'search'} text={t.nothingFound} /> :
        <div className="board">{rows.map((row) => <button key={row.crop} onClick={() => go('price', { crop: row.crop })}>
          <Glyph of={cropArt(row.crop)} />
          <span className="grow"><b>{cropName(row.crop)}</b><small>{row.near ? `${mandi(row.near.name)}${row.near.km !== undefined ? ` · ${fmt(t.kmAway, { km: Math.round(row.near.km) })}` : ''}` : t.stateMiddle}</small></span>
          <Spark values={row.near && row.near.spark.length > 3 ? row.near.spark : row.spark} />
          <span className="mandi-price"><b>{rupee(row.near?.modal ?? row.price)}</b><Change value={row.near?.week ?? row.week} /></span>
        </button>)}</div>}
      <p className="tiny" style={{ marginTop: 14 }}>{t.perQuintal}</p>
    </Page>
  )
}

const RANGES = { m1: 31, m3: 92, m6: 183, y1: 366 }

export function Price() {
  const { t, tr, place, cropName, language, crops, toast, refresh } = useApp()
  const crop = place.crop ?? 'onion'
  const [range, setRange] = useState<keyof typeof RANGES>('m3')
  const [market, setMarket] = useState<Quote | null>(null)
  const [sort, setSort] = useState<'near' | 'net' | 'high' | 'rise'>('near')
  const [search, setSearch] = useState('')
  const [alerting, setAlerting] = useState(false)
  const [target, setTarget] = useState('')
  const [direction, setDirection] = useState<'above' | 'below'>('above')
  const [load, setLoad] = useState(10)
  const { data, error } = useData<Json>(`/market/crop/${crop}${market ? `?market=${market.market_id}` : ''}`)
  const { data: quotes } = useData<Quote[]>(`/market/quotes/${crop}?sort=${sort}${search.trim().length > 2 ? `&q=${encodeURIComponent(search.trim())}` : ''}`)
  const info = crops.find((item) => item.id === crop)
  const history = useMemo(() => {
    const all: PricePoint[] = data?.history ?? []
    const from = addDays(all.at(-1)?.day ?? todayIso(), -RANGES[range])
    return all.filter((p) => p.day >= from)
  }, [data, range])
  const main: Quote | undefined = market ?? data?.nearest
  const save = async () => {
    const price = Number(target)
    if (!price) return
    await api.tool('price_alert', { crop, price, direction }).then(() => { toast(t.alertSaved); setAlerting(false); void refresh() }).catch(() => toast(t.tryAgain))
  }
  return (
    <Page title={cropName(crop)} action={<>
      <button className="icon-btn" aria-label={t.share} onClick={() => main && void openLink(`https://wa.me/?text=${encodeURIComponent(`${cropName(crop)}: ${rupee(main.modal)} / ${tr('quintal')}, ${mandi(main.name)}, ${dayText(main.day, language)} (AGMARKNET)`)}`)}><Share2 size={20} /></button>
      <button className="icon-btn" aria-label={t.setAlert} onClick={() => { setTarget(String(Math.round((main?.modal ?? 0) * 1.1))); setAlerting(true) }}><Bell size={20} /></button></>}>
      {!data || !main ? error ? <Empty art={cropArt(crop)} text={t.noPrice} /> : <Loading rows={6} /> : <>
        <div className="price-top"><Glyph of={cropArt(crop)} size={64} /><div className="grow"><small>{mandi(main.name)}{main.district ? `, ${main.district}` : ''}</small><b className="big">{rupee(main.modal)}</b><span className="row" style={{ gap: 8 }}><Change value={main.week} /><small>{t.thisWeek} · {dayText(main.day, language)}</small></span></div></div>
        <div className="card chart-card">
          {history.length > 2 ? <PriceChart data={history} msp={data.msp?.price} language={language} labels={{ msp: t.msp, range: t.dayRange }} /> : <p className="soft-line">{t.shortHistory}</p>}
          <Chips scroll={false} options={[['m1', t.month1], ['m3', t.month3], ['m6', t.month6], ['y1', t.year1]]} value={range} onChange={setRange} />
          <small className="muted">{fmt(t.chartOf, { name: data.line })}</small>
        </div>
        <Source name={data.source.name} url={data.source.url} asOf={data.as_of} />
        <div className={`card verdict ${data.advice}`}>
          <span className="row between"><b>{t.sellOrWait}</b><span className={`advice ${data.advice}`}>{t[`advice_${data.advice}` as 'advice_sell']}</span></span>
          <Gauge low={data.year_low} high={data.year_high} now={data.now} />
          <ul className="ticks plain">
            {data.month_change !== null && <li>{fmt(data.month_change >= 0 ? t.monthUp : t.monthDown, { n: Math.abs(data.month_change) })}</li>}
            {data.last_year_next_month !== null && <li>{fmt(data.last_year_next_month >= 0 ? t.lastYearUp : t.lastYearDown, { n: Math.abs(data.last_year_next_month) })}</li>}
            {data.msp && <li>{fmt(data.now >= data.msp.price ? t.aboveMsp : t.belowMsp, { price: rupee(data.msp.price) })}</li>}
          </ul>
          <p className="tiny">{t.adviceNote}</p>
        </div>
        <div className="card">
          <span className="row between"><b>{t.bestMandi}</b><label className="mini-input"><input inputMode="numeric" aria-label={t.quantity} value={load || ''} onChange={(event) => setLoad(Math.min(5000, Number(event.target.value.replace(/\D/g, ''))))} />{tr('quintal')}</label></span>
          <MandiRow row={data.best} best onClick={() => { setMarket(data.best); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
          {data.best.net !== undefined && <div className="figures"><div className="figure"><b>{rupee(data.best.modal * load)}</b><small>{t.saleValue}</small></div><div className="figure"><b>−{rupee(data.best.transport * load)}</b><small>{t.transport}</small></div><div className="figure up"><b>{rupee(data.best.net * load)}</b><small>{t.inHand}</small></div></div>}
          <p className="tiny">{t.transportNote}</p>
        </div>
        <Section title={t.allMandis}>
          <SearchBox value={search} onChange={setSearch} label={t.searchMandi} />
          <Chips options={[['near', t.nearest], ['net', t.mostMoney], ['high', t.highest], ['rise', t.rising]]} value={sort} onChange={setSort} />
          {!quotes ? <Loading /> : quotes.length ? quotes.slice(0, 30).map((row) => <MandiRow key={row.market_id} row={row} best={row.market_id === main.market_id} onClick={() => { setMarket(row); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />) : <p className="soft-line">{t.nothingFound}</p>}
        </Section>
        {data.varieties?.length > 0 && <Section title={t.varieties}>{data.varieties.slice(0, 8).map((row: Json, i: number) => <div key={i} className="mandi"><span className="grow"><b>{tr(row.variety)}</b><small>{[row.grade, row.day && dayText(row.day, language)].filter(Boolean).join(' · ')}</small></span><span className="mandi-price"><b>{rupee(row.modal)}</b></span></div>)}</Section>}
        {info?.msp && <Source name={`${t.msp} ${info.msp.season}`} url={info.msp.url ?? 'https://www.pib.gov.in/'} />}
      </>}
      <Sheet open={alerting} onClose={() => setAlerting(false)} label={t.setAlert}>
        <h2 className="subtitle">{fmt(t.alertFor, { crop: cropName(crop) })}</h2>
        <Chips scroll={false} options={[['above', t.goesAbove], ['below', t.goesBelow]]} value={direction} onChange={setDirection} />
        <Field label={t.pricePerQuintal}><input inputMode="numeric" value={target} onChange={(event) => setTarget(event.target.value.replace(/\D/g, ''))} /></Field>
        <button className="btn block" onClick={() => void save()}>{t.setAlert}</button>
      </Sheet>
    </Page>
  )
}
