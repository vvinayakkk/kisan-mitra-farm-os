import { Bell, ChartLine, ChevronRight, Scale, Share2, ShieldCheck, Trophy, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { Tabs } from '../../components/Kit'
import { Change, Chips, Empty, Loading, Page, Section, Source } from '../../components/Ui'
import { useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { addDays, dayText, gap, mandi, rupee, todayIso } from '../../lib/format'
import { openLink } from '../../lib/native'
import type { Json, PricePoint, Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useAlert } from './AlertSheet'
import { HoldTab } from './HoldTab'
import { RaceTab } from './RaceTab'
import { ScrubChart } from './ScrubChart'
import { SellTab } from './SellTab'
import { YearWheel } from './YearWheel'

const RANGES = { m1: 31, m3: 92, m6: 183, y1: 366 }
const VIEWS = ['price', 'sell', 'wait', 'compare'] as const
type View = (typeof VIEWS)[number]
const known = (view?: string) => VIEWS.find((name) => name === view) ?? 'price'

function Trust({ data, main, quotes }: { data: Json; main: Quote; quotes: Quote[] }) {
  const { t, language } = useApp()
  const old = gap(main.day, todayIso())
  const odd = quotes.filter((row) => row.odd).length
  return <div className="card mk-trust">
    <div className="row"><ShieldCheck size={22} /><b>{t.mk_trust}</b></div>
    <ul className="ticks plain"><li>{fmt(old <= 0 ? t.mk_fresh_today : t.mk_fresh, { n: old, mandi: mandi(main.name), day: dayText(main.day, language) })}</li><li>{fmt(t.mk_reporting, { n: quotes.length })}</li><li>{odd ? fmt(t.mk_odd_n, { n: odd }) : t.mk_odd_none}</li><li>{t.limit_prices}</li></ul>
    <Source name={data.source.name} url={data.source.url} asOf={data.as_of} proof="proofs/agmarknet.webp" />
  </div>
}

export function Price() {
  const { t, tr, place, cropName, language, crops, home, go } = useApp()
  const crop = place.crop ?? 'onion'
  const [view, setView] = useState<View>(known(place.view))
  const [range, setRange] = useState<keyof typeof RANGES>('m3')
  const [market, setMarket] = useState<Quote | null>(null)
  const alert = useAlert()
  useEffect(() => setView(known(place.view)), [place])
  const { data: base, error } = useData<Json>(`/market/crop/${crop}?days=1200`)
  const { data: own } = useData<Json>(market ? `/market/crop/${crop}?days=1200&market=${market.market_id}` : null)
  const { data: quotes } = useData<Quote[]>(`/market/quotes/${crop}?sort=near`)
  const info = crops.find((item) => item.id === crop)
  const data = own ?? base
  const all: PricePoint[] = data?.history ?? []
  const history = useMemo(() => {
    const from = addDays(all.at(-1)?.day ?? todayIso(), -RANGES[range])
    return all.filter((point) => point.day >= from)
  }, [all, range])
  const main: Quote | undefined = market ?? base?.nearest
  const alerts = (home?.alerts ?? []).filter((row) => row.crop === crop)
  return <Page title={cropName(crop)} className="mk" action={<>
    <button className="icon-btn" aria-label={t.share} onClick={() => main && void openLink(`https://wa.me/?text=${encodeURIComponent(`${cropName(crop)}: ${rupee(main.modal)} / ${tr('quintal')}, ${mandi(main.name)}, ${dayText(main.day, language)} (AGMARKNET)`)}`)}><Share2 size={20} /></button>
    <button className="icon-btn" aria-label={t.setAlert} onClick={() => main && alert.open({ crop, now: main.modal })}><Bell size={20} /></button></>}>
    {alert.view}
    {!data || !main ? error ? <Empty art={cropArt(crop)} text={t.noPrice}><button className="btn soft" onClick={() => go('market')}>{t.marketTitle}</button></Empty> : <Loading rows={6} /> : <>
      <div className="price-top"><Glyph of={cropArt(crop)} size={60} /><div className="grow"><small>{mandi(main.name)}{main.district ? `, ${main.district}` : ''}</small><b className="big">{rupee(main.modal)}</b><span className="row wrap" style={{ gap: 8 }}><Change value={main.week} /><small>{t.thisWeek} · {dayText(main.day, language)}{main.odd ? ` · ${t.oddPrice}` : ''}</small></span></div></div>
      <div className="mk-tabs"><Tabs label={cropName(crop)} value={view} onChange={setView} options={[['price', t.mk_prices, ChartLine], ['sell', t.mk_where, Truck], ['wait', t.mk_wait, Scale], ['compare', t.mk_compare, Trophy]]} /></div>
      {view === 'sell' && <SellTab crop={crop} fallback={base?.options ?? []} market={market} onMarket={setMarket} />}
      {view === 'wait' && <HoldTab data={{ ...base }} price={main.modal} history={base?.history ?? []} onAlert={(target) => alert.open({ crop, now: main.modal, target })} />}
      {view === 'compare' && <RaceTab crop={crop} />}
      {view === 'price' && <>
        <div className="mk-cols"><div className="card chart-card">
          {history.length > 2 ? <ScrubChart key={`${range}${data.line}`} data={history} all={all} msp={data.msp?.price} /> : <p className="soft-line">{t.shortHistory}</p>}
          <Chips scroll={false} options={[['m1', t.month1], ['m3', t.month3], ['m6', t.month6], ['y1', t.year1]]} value={range} onChange={setRange} label={t.mk_time} />
          <small className="muted">{fmt(t.chartOf, { name: mandi(data.line) })}{market && <> · <button className="link" onClick={() => setMarket(null)}>{fmt(t.mk_back_to, { name: base?.line ?? '' })}</button></>}</small>
        </div><div className="mk-next">
          <button type="button" onClick={() => setView('sell')}><span className="glyph-sm"><Truck size={18} /></span><span className="grow"><b>{fmt(t.mk_best_line, { mandi: mandi(base?.best.name ?? '') })}</b><small>{base?.best.net !== undefined ? fmt(t.netPrice, { price: rupee(base.best.net) }) : rupee(base?.best.modal)}</small></span><ChevronRight size={18} /></button>
          <button type="button" onClick={() => setView('wait')}><span className="glyph-sm"><Scale size={18} /></span><span className="grow"><b>{t[`advice_${data.advice}` as 'advice_sell']}</b><small>{t.adviceNote}</small></span><ChevronRight size={18} /></button>
          {alerts.map((row) => <button key={row.id} type="button" onClick={() => go('alerts')}><span className="glyph-sm"><Bell size={18} /></span><span className="grow"><b>{row.direction === 'above' ? t.goesAbove : t.goesBelow} {rupee(row.price)}</b><small>{t.yourAlerts}</small></span><ChevronRight size={18} /></button>)}
        </div></div>
        <div className="mk-cols even"><Section title={t.mk_year}><YearWheel history={base?.history ?? []} info={info} /></Section>
          <div className="section"><Trust data={data} main={main} quotes={quotes ?? []} />
            {data.varieties?.length > 0 && <Section title={t.varieties}>{data.varieties.slice(0, 8).map((row: Json, i: number) => <div key={i} className="mandi"><span className="grow"><b>{tr(row.variety)}</b><small>{row.grade}</small></span><span className="mandi-price"><b>{rupee(row.modal)}</b></span></div>)}</Section>}
            {info?.msp && <Source name={`${t.msp} ${info.msp.season}`} url={info.msp.url ?? 'https://www.pib.gov.in/'} />}</div></div>
      </>}
    </>}
  </Page>
}
