import { AlarmClock, BarChart3, Bell, BookOpen, Calculator, Camera, Check, CheckCheck, CloudSun, Download, Droplets, FileText, Film, FlaskConical, Footprints, GraduationCap, Handshake, History, Landmark, Layers, Lightbulb, ListChecks, Map as MapIcon, MapPin, MessageCircle, Mic, Phone, PieChart, Radar, Radio, ReceiptIndianRupee, Repeat2, RotateCcw, Ruler, Satellite, Scale, ScanBarcode, ScanSearch, ShieldAlert, ShieldCheck, ShoppingBasket, SprayCan, Sprout, Trash2, Truck, UserRound, Users, Wallet, X, type LucideIcon } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { FEATURES } from './FeatureHub'
import { Glyph } from './Glyph'
import { CATEGORY_ART, cropArt, hintArt, skyArt } from '../lib/art'
import { clock, dayText, hourOf, mandi, rupee, short, weekday } from '../lib/format'
import type { StringKey } from '../lib/i18n'
import { openLink } from '../lib/native'
import type { Card, FormView, Json, Quote } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp, type Route } from '../state'
import { Donut, PriceChart, Ring } from './Charts'
import { Paper } from './Paper'
import { Change, Source } from './Ui'
import { Show } from '../world/Show'
import { LIFE_KINDS, LifeBody, LifeShow } from './LifeCards'
import { Details, FileCard, LandScene, listTitle, Offers, PlantCamera, Rows } from './VoiceCards'

const ICONS: Record<string, LucideIcon> = {
  price: BarChart3, sell: Scale, alert: Bell, task: AlarmClock, done: CheckCheck, money: Wallet, diary: BookOpen, harvest: ShoppingBasket, ledger: PieChart, crop: Sprout, guide: BookOpen, grow: Lightbulb,
  dose: FlaskConical, weather: CloudSun, spray: SprayCan, water: Droplets, symptoms: ScanSearch, scan: ScanSearch, schemes: Landmark, form: FileText, contact: Phone, listing: Handshake, listings: Handshake,
  list: ListChecks, profile: UserRound, removed: Trash2, offers: Handshake, land: MapIcon, units: Ruler, profit: Scale, camera: Camera, file: Download,
  loss: ShieldAlert, bill: ReceiptIndianRupee, label: ScanBarcode, haggle: Handshake, radio: Radio, croptalk: Sprout, health: Satellite, warn: Radar, walk: Footprints, trucks: Truck, family: Users, lesson: GraduationCap, replay: History, story: Film,
  swaps: Repeat2, loan: Calculator, whatsapp: MessageCircle, here: MapPin, trust: ShieldCheck, samples: Layers, visual: Lightbulb, kept: CheckCheck,
}
const Kind = createContext('')

function Head({ image, title, note, side }: { image: string; title: string; note?: ReactNode; side?: ReactNode }) {
  const { t } = useApp()
  const kind = useContext(Kind)
  const Icon = ICONS[kind] ?? Lightbulb
  const label = t[`card_${kind}` as 'card_price']
  const crop = ['price', 'money', 'crop', 'guide', 'harvest'].includes(kind)
  return <div className="fc-head">{crop ? <Glyph of={image} /> : <span className="glyph-sm"><Icon size={18} /></span>}<div className="grow">{label && <div className="eyebrow">{label}</div>}<b>{title}</b>{note && <small>{note}</small>}</div>{side}</div>
}
const Figure = ({ value, label, tone }: { value: string; label: string; tone?: string }) => <div className={`figure ${tone ?? ''}`}><b>{value}</b><small>{label}</small></div>

export function MandiRow({ row, best, onClick }: { row: Quote; best?: boolean; onClick?: () => void }) {
  const { t, language } = useApp()
  return <button type="button" className={`mandi ${best ? 'best' : ''}`} onClick={onClick} disabled={!onClick}>
    <span className="grow"><b>{mandi(row.name)}</b><small>{[row.km !== undefined ? fmt(row.exact ? t.kmAway : t.kmAbout, { km: Math.round(row.km) }) : row.district, dayText(row.day, language)].filter(Boolean).join(' · ')}{row.odd ? ` · ${t.oddPrice}` : ''}</small></span>
    <span className="mandi-price"><b>{rupee(row.modal)}</b>{row.net !== undefined && row.transport ? <small>{fmt(t.netPrice, { price: rupee(row.net) })}</small> : <Change value={row.week} />}</span>
  </button>
}

export function Listing({ row, children }: { row: Json; children?: ReactNode }) {
  const { t, tr, cropName } = useApp()
  const image = row.crop ? cropArt(row.crop) : { rent: 'tractor', labour: 'person', transport: 'truck', barter: 'swap', buy: 'cart', sell: 'package' }[row.kind as string] ?? 'package'
  const amount = row.qty ? `${row.qty} ${tr(row.unit ?? '')}` : ''
  return <div className="listing">
    <Glyph of={image} />
    <div className="grow">
      <b>{row.crop ? cropName(row.crop) : tr(row.item)}{amount && <span className="muted"> · {amount}</span>}</b>
      <small>{[row.farmer, row.village, row.km !== undefined ? fmt(t.kmAway, { km: Math.round(row.km) }) : ''].filter(Boolean).join(' · ')}</small>
      {row.kind === 'barter' && row.want && <small className="want">⇄ {tr(row.want)}</small>}
      <span className="row wrap" style={{ gap: 6 }}>
        <span className="pill-tag">{t[`kind_${row.kind}` as 'kind_sell']}</span>
        {row.fair && <span className={`pill-tag ${row.fair.level === 'high' ? 'clay' : ''}`}>{fmt(t[`fair_${row.fair.level}` as 'fair_fair'], { gap: Math.abs(row.fair.gap) })}</span>}
        {row.sample && <span className="pill-tag sand">{t.sample}</span>}
      </span>
      {children}
    </div>
    {row.price && <span className="mandi-price"><b>{rupee(row.price)}</b>{row.per && <small>/ {tr(row.per)}</small>}</span>}
  </div>
}

export function SwapChain({ row }: { row: Json }) {
  const { t, tr } = useApp()
  return <div className="swap"><span className="pill-tag">{fmt(t.swapWays, { n: row.size })}</span>
    <div className="swap-chain">{row.chain.map((step: Json, i: number) => <div key={step.id ?? i} className={i === 0 ? 'me' : ''}><Glyph of={hintArt(step.item)} /><b>{step.farmer}{step.sample ? ` (${t.sample})` : ''}</b><small>{fmt(t.gives, { item: tr(step.item) })}</small></div>)}</div>
  </div>
}

const COLLECTION: Record<string, StringKey> = { crops: 'colCrops', tasks: 'colTasks', entries: 'colEntries', alerts: 'colAlerts', listings: 'colListings' }
const PAGE: Record<string, StringKey> = { ...Object.fromEntries(FEATURES.map(([route, , title]) => [route, title])), price: 'marketTitle', mark: 'landTitle', play: 'playTitle', chat: 'preferType', voice: 'voicePage' }
const SURE: Record<string, number> = { official: 5, measured: 5, forecast: 4, estimate: 3, general: 3, people: 2 }

export function Trust({ row, open }: { row: Json; open?: boolean }) {
  const { t, language } = useApp()
  const kind = row.sources.at(-1).type as string
  return <details className="trust-row" open={open}>
    <summary><span className="grow"><b>{t[`trust_${row.topic}` as 'trust_prices']}</b><small>{t[`kind_${kind}` as 'kind_official']}</small></span><span className={`sure s${SURE[kind]}`} role="img" aria-label={`${SURE[kind]}/5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= SURE[kind] ? 'on' : ''} />)}</span></summary>
    {(row.as_of || row.count) && <div className="chips">{row.as_of && <span className="pill-tag">{fmt(t.updatedOn, { day: dayText(row.as_of, language) })}</span>}{row.count && <span className="pill-tag">{fmt(t.recordsN, { n: new Intl.NumberFormat('en-IN').format(row.count) })}</span>}{row.crops && <span className="pill-tag">{fmt(t.cropsN, { n: row.crops })}</span>}</div>}
    <p className="small">{t[`limit_${row.topic}` as 'limit_prices']}</p>
    {row.sources.filter((source: Json) => source.url).map((source: Json) => <Source key={source.name} name={source.name} url={source.url} proof={source.proof} />)}
  </details>
}

function Body({ card, stage }: { card: Card; stage?: boolean }): ReactNode {
  const { t, tr, language, cropName, go, home } = useApp()
  const d = card.data
  switch (card.kind) {
    case 'price': return <>
      <Head image={cropArt(d.crop)} title={cropName(d.crop)} note={`${mandi(d.rows[0].name)} · ${dayText(d.rows[0].day, language)}`} side={<div className="fc-price"><b>{rupee(d.rows[0].modal)}</b><Change value={d.rows[0].week} /></div>} />
      {d.history.length > 3 && <PriceChart data={d.history} msp={d.msp?.price} language={language} height={104} compact labels={{ msp: t.msp, range: t.dayRange }} />}
      {d.rows.slice(0, 3).map((row: Quote) => <MandiRow key={row.market_id} row={row} />)}
      <button className="link fc-more" onClick={() => go('price', { crop: d.crop })}>{t.seeChart}</button>
      <Source name={d.source.name} url={d.source.url} asOf={d.source.as_of} />
    </>
    case 'sell': return <>
      <Head image={cropArt(d.crop)} title={fmt(t.sellTitle, { crop: cropName(d.crop) })} side={<span className={`advice ${d.advice}`}>{t[`advice_${d.advice}` as 'advice_sell']}</span>} />
      <MandiRow row={d.best} best />
      {d.asked && d.best.net > 0 && <p className="row between fc-total"><span>{d.quantity} {tr('quintal')} · {t.inHand}</span><b>{rupee(d.best.net * d.quantity)}</b></p>}
      {d.nearest.market_id !== d.best.market_id && <MandiRow row={d.nearest} />}
      <Gauge low={d.year_low} high={d.year_high} now={d.now} />
      <p className="tiny">{t.adviceNote}</p>
      <button className="link fc-more" onClick={() => go('price', { crop: d.crop })}>{t.seeChart}</button>
      <Source name={d.source.name} url={d.source.url} asOf={d.source.as_of ?? d.as_of} />
    </>
    case 'alert': return <Head image={'bell'} title={fmt(d.direction === 'above' ? t.alertAbove : t.alertBelow, { crop: cropName(d.crop), price: rupee(d.price) })} note={d.now ? fmt(t.nowAt, { price: rupee(d.now.modal), name: mandi(d.now.name) }) : ''} />
    case 'task': return <Head image={hintArt(d.title)} title={tr(d.title)} note={`${dayText(d.day, language)}${d.time ? ` · ${clock(d.time, language)}` : ''}${d.repeat ? ` · ${t[`repeat_${d.repeat}` as 'repeat_daily']}` : ''}`} />
    case 'done': return <Head image={'done'} title={tr(d.title)} note={t.taskDone} />
    case 'money': return <>
      <Head image={CATEGORY_ART[d.category] ?? 'wallet'} title={t[`cat_${d.category}` as 'cat_seed'] ?? tr(d.category)} note={[d.crop && cropName(d.crop), dayText(d.day, language)].filter(Boolean).join(' · ')} side={<b className={`fc-amount ${d.kind}`}>{d.kind === 'income' ? '+' : '−'}{rupee(d.amount)}</b>} />
      {d.totals && <div className="figures"><Figure value={short(d.totals.income)} label={t.income} /><Figure value={short(d.totals.expense)} label={t.expense} /><Figure value={short(d.totals.profit)} label={t.profit} tone={d.totals.profit < 0 ? 'down' : 'up'} /></div>}
    </>
    case 'diary': return <Head image={'file'} title={d.text} note={[d.crop && cropName(d.crop), dayText(d.day, language)].filter(Boolean).join(' · ')} />
    case 'harvest': return <Head image={'basket'} title={`${cropName(d.crop)} · ${d.qty} ${tr(d.unit)}`} note={d.worth ? fmt(t.worthAt, { price: rupee(d.worth), name: mandi(d.quote.name) }) : dayText(d.day, language)} />
    case 'ledger': case 'wallet': return <>
      <Head image={'wallet'} title={d.crop ? cropName(d.crop) : t.moneyTitle} note={fmt(t.lastDays, { n: d.days })} />
      <div className="figures"><Figure value={short(d.income)} label={t.income} /><Figure value={short(d.expense)} label={t.expense} /><Figure value={short(d.profit)} label={t.profit} tone={d.profit < 0 ? 'down' : 'up'} /></div>
      {d.categories.length > 0 && <Donut label={t.expense} centre={short(d.expense)} rows={d.categories.map((c: Json) => ({ ...c, text: t[`cat_${c.name}` as 'cat_seed'] ?? c.name }))} />}
    </>
    case 'crop': return <>
      <Head image={cropArt(d.crop)} title={cropName(d.crop)} note={fmt(t.dayOf, { day: Math.max(0, d.age), days: d.days })} side={<Ring percent={d.percent} size={50}>{d.percent}%</Ring>} />
      <StageLine stages={d.stages} now={d.stage} />
      <ul className="ticks">{d.stages[d.stage].work.slice(0, 3).map((work: string) => <li key={work}><Check size={14} /><span>{tr(work)}</span></li>)}</ul>
      <small>{fmt(t.harvestNear, { day: dayText(d.harvest, language) })}{d.tasks ? ` · ${fmt(t.tasksAdded, { n: d.tasks })}` : ''}</small>
    </>
    case 'guide': return <>
      <Head image={cropArt(d.crop)} title={cropName(d.crop)} note={fmt(t.cropDays, { n: d.info.days })} />
      <div className="figures"><Figure value={`${d.info.seed_kg_acre} kg`} label={t.seedAcre} /><Figure value={`${d.info.yield_q_acre.join('–')} q`} label={t.yieldAcre} /><Figure value={`${d.info.water_mm} mm`} label={t.water} /></div>
      <p className="small">{tr(d.info.soil)}</p><Source {...d.info.source} />
    </>
    case 'grow': return <>
      <Head image={'sprout'} title={t.growTitle} note={fmt(t.growNote, { acres: d.acres })} />
      {d.rows.slice(0, 5).map((row: Json, i: number) => <button key={row.crop} className="mandi" onClick={() => go('crops', { crop: row.crop })}><span className="rank">{i + 1}</span><Glyph of={cropArt(row.crop)} size={34} /><span className="grow"><b>{cropName(row.crop)}</b><small>{fmt(t.cropDays, { n: row.days })}</small></span><span className="mandi-price"><b>{short(row.profit)}</b><small>{t.profit}</small></span></button>)}
      <p className="tiny">{t.growCaution}</p><Source name={d.source.name} url={d.source.url} asOf={d.source.as_of} />
    </>
    case 'dose': return <>
      <Head image={'flask'} title={fmt(t.doseTitle, { crop: cropName(d.crop) })} note={fmt(t.acres, { n: d.acres })} />
      <div className="bags">{d.items.filter((item: Json) => item.kg).map((item: Json) => <div key={item.name}><span className="bag"><b>{item.bags}</b></span><b>{item.name}</b><small>{fmt(t.bagsOf, { kg: item.bag_kg })}</small></div>)}</div>
      <p className="tiny">{t.doseNote}</p>{d.source && <Source {...d.source} />}
    </>
    case 'weather': return <>
      <Head image={skyArt(d.now.sky)} title={`${Math.round(d.now.temp)}° · ${t[`sky_${d.now.sky}` as 'sky_clear']}`} note={`${t.wind} ${Math.round(d.now.wind)} km/h · ${t.humidity} ${d.now.humidity}%`} />
      <div className="days">{d.days.slice(0, 6).map((day: Json) => <div key={day.day}><small>{weekday(day.day, language)}</small><Glyph of={skyArt(day.sky)} /><b>{Math.round(day.max)}°</b><small>{day.rain >= 1 ? `${Math.round(day.rain)} mm` : `${day.chance}%`}</small></div>)}</div>
      <Source {...d.source} asOf={d.as_of} />
    </>
    case 'spray': return <>
      <Head image={'spray'} title={d.windows.length ? t.sprayGood : t.sprayNone} note={d.windows[0] ? `${dayText(d.windows[0].from.slice(0, 10), language)} · ${hourOf(d.windows[0].from, language)} – ${hourOf(d.windows[0].to, language)}` : t.sprayWait} />
      <SprayStrip hours={d.hours} windows={d.windows} /><Source {...d.source} asOf={d.as_of} />
    </>
    case 'water': return <>
      <Head image={'water'} title={t[`water_${d.level}` as 'water_now']} note={[d.crop && cropName(d.crop), fmt(t.acres, { n: d.acres })].filter(Boolean).join(' · ')} />
      <div className="figures"><Figure value={`${d.need_mm} mm`} label={t.waterNeed} /><Figure value={fmt(t.litres, { n: new Intl.NumberFormat('en-IN').format(d.litres) })} label={t.waterTotal} /><Figure value={`${d.next_rain_mm} mm`} label={t.rainComing} /></div>
      <Source {...d.source} />
    </>
    case 'symptoms': return <>
      <Head image={'bug'} title={fmt(t.symptomTitle, { crop: d.crop ? cropName(d.crop) : '' })} note={t.symptomNote} />
      {d.rows.map((row: Json) => <details key={row.id} className="more"><summary><b>{tr(row.name)}</b><small>{tr(row.symptoms[0])}</small></summary><ul className="ticks">{[...row.now, ...(row.treatment ?? [])].map((line: string) => <li key={line}><Check size={14} /><span>{tr(line)}</span></li>)}</ul><Source {...row.source} /></details>)}
      <button className="btn soft sm block" onClick={() => go('doctor', { view: 'camera', crop: d.crop })}>{t.takePhoto}</button>
    </>
    case 'scan': return <Head image={d.healthy ? 'done' : 'bug'} title={d.healthy ? t.plantHealthy : d.problem} note={d.crop ? cropName(d.crop) : ''} />
    case 'schemes': return <>
      <Head image={'bank'} title={t.schemesTitle} note={fmt(t.found, { n: Math.min(4, d.rows.length) })} />
      {d.rows.slice(0, 4).map((row: Json) => <button className="mandi" key={row.id} onClick={() => go('schemes', { view: row.id })}><span className="grow"><b>{tr(row.name)}</b><small>{tr(row.benefit)}</small></span>{row.amount && <span className="pill-tag wrap">{tr(row.amount)}</span>}</button>)}
    </>
    case 'form': return <>
      <Head image={'file'} title={tr(d.title)} note={d.missing.length ? fmt(t.formMissing, { n: d.missing.length }) : t.formReady} side={<Ring percent={Math.round((100 * d.fields.filter((f: Json) => f.value).length) / d.fields.length)} size={46}>{d.fields.filter((f: Json) => f.value).length}/{d.fields.length}</Ring>} />
      <dl className="form-lines">{d.fields.filter((f: Json) => f.value).slice(0, 6).map((f: Json) => <div key={f.key}><dt>{tr(f.label)}</dt><dd>{f.value}</dd></div>)}</dl>
      {d.paper ? <Paper form={d as FormView} name={home?.profile.name ?? ''} /> : <button className="btn soft sm block" onClick={() => go('forms', { view: d.form })}>{t.openForm}</button>}
    </>
    case 'profile': return <><Head image={'person'} title={d.known.name ?? t.profile} note={[d.known.village, d.known.district, d.known.state].filter(Boolean).join(', ')} /><Details data={d} /></>
    case 'list': return <><Head image={'file'} title={[t[listTitle(d.what)], d.day && dayText(d.day, language)].filter(Boolean).join(' · ')} note={d.total ? fmt(t.found, { n: d.total }) : t.nothingSaved} /><Rows rows={d.rows} /></>
    case 'kept': {
      const name = { applications: tr(d.name), papers: tr(d.name), dues: d.who, budget: t[`cat_${d.category}` as 'cat_seed'], mk_stock: cropName(d.crop), alerts: cropName(d.crop) }[d.what as string] ?? ''
      const note = { applications: t[`sc_st_${d.status}` as 'sc_st_applied'], papers: d.have ? t.sc_have : t.sc_need, dues: d.amount ? (d.way === 'get' ? t.mn_willGet : t.mn_mustGive) : t.mn_settled, budget: t.mn_limit, mk_stock: t.mk_stock, alerts: d.status === 'paused' ? t.al_paused : t.al_on }[d.what as string]
      const side = { dues: d.amount ? rupee(d.amount) : '', budget: rupee(d.limit ?? 0), mk_stock: `${d.qty} ${tr('quintal')}`, alerts: rupee(d.price ?? 0) }[d.what as string]
      return <Head image="done" title={name} note={note} side={side && <b className="fc-amount">{side}</b>} />
    }
    case 'removed': return <><Head image={'done'} title={fmt(t.removedN, { n: d.total })} /><Rows rows={d.rows} /></>
    case 'offers': return <><Head image={'handshake'} title={d.rows.length ? t.offers : t.noOffers} /><Offers rows={d.rows} /></>
    case 'land': return <><Head image={'map'} title={d.name} note={d.place} /><LandScene data={d} /></>
    case 'units': return <><Head image={'land'} title={`${d.value} ${t[`unit_${d.unit.replace(' ', '_')}` as 'unit_acre']}`} /><div className="units">{d.rows.map((row: Json) => <div key={row.unit}><b>{row.value.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</b><small>{t[`unit_${row.unit.replace(' ', '_')}` as 'unit_acre']}</small></div>)}</div><p className="tiny">{t.bighaNote}</p></>
    case 'profit': return <><Head image={cropArt(d.crop)} title={`${cropName(d.crop)} · ${fmt(t.acres, { n: d.acres })}`} note={d.price ? `${rupee(d.price)} / ${tr('quintal')}` : ''} /><div className="figures"><Figure value={`${d.yield} q`} label={t.yieldLikely} /><Figure value={rupee(d.cost)} label={t.expense} />{d.gain !== null && <Figure value={rupee(d.gain)} label={t.profit} tone={d.gain < 0 ? 'down' : 'up'} />}</div><p className="small">{fmt(t.breakEven, { crop: cropName(d.crop), price: rupee(d.even) })}</p></>
    case 'camera': return <><Head image={'leaf'} title={t.photoTitle} note={d.crop ? cropName(d.crop) : ''} /><PlantCamera card={card} /></>
    case 'file': return <><Head image={'file'} title={d.what === 'all' ? t.downloadAll : t.moneyTitle} /><FileCard data={d} /></>
    case 'contact': return <>{d.rows.map((row: Json) => <div className="fc-head" key={row.number}><span className="glyph-sm"><Phone size={18} /></span><div className="grow"><b>{tr(row.name)}</b><small>{tr(row.for)}</small></div><button className="btn sm" onClick={() => void openLink(`tel:${row.number.replace(/[^\d+]/g, '')}`)}><Phone size={15} />{row.number}</button></div>)}</>
    case 'listing': return <><Listing row={{ ...d, farmer: t.yourListing }} />{d.quote && <small>{fmt(t.nowAt, { price: rupee(d.quote.modal), name: mandi(d.quote.name) })}</small>}</>
    case 'listings': return d.rows.length ? <>{d.rows.map((row: Json) => <Listing key={row.id} row={row} />)}<button className="link fc-more" onClick={() => go('exchange')}>{t.openExchange}</button></> : <Head image={'package'} title={t.nothingListed} />
    case 'swaps': return d.rows.length ? <><Head image={'handshake'} title={t.swapsTitle} />{d.rows.slice(0, 3).map((row: Json, i: number) => <SwapChain key={i} row={row} />)}</> : <Head image={'handshake'} title={t.noSwaps} />
    case 'loan': return <><Head image={'bank'} title={t.loanTitle} note={`${rupee(d.amount)} · ${d.rate}% · ${fmt(t.months, { n: d.months })}`} /><div className="figures"><Figure value={rupee(d.emi)} label={t.emi} /><Figure value={rupee(d.interest)} label={t.interest} /><Figure value={rupee(d.total)} label={t.total} /></div></>
    case 'whatsapp': return <><Head image={'phone'} title={t.whatsappReady} note={t.whatsappNote} /><p className="bubble">{d.text}</p><button className="btn block whatsapp" onClick={() => void openLink(`https://wa.me/${d.phone}?text=${encodeURIComponent(d.text)}`)}><MessageCircle size={18} />{t.openWhatsapp}</button></>
    case 'here': return <>
      <Head image={'land'} title={[t[PAGE[d.screen] ?? 'tabHome'], d.crop && cropName(d.crop)].filter(Boolean).join(' · ')} />
      {d.been?.length > 0 && <><small>{t.hereFrom}</small><div className="here-path">{d.been.map((place: string) => { const [route, crop] = place.split(' '); return <button type="button" className="chip sm" key={place} onClick={() => go(route as Route, { crop })}>{[t[PAGE[route] ?? 'tabHome'], crop && cropName(crop)].filter(Boolean).join(' · ')}</button> })}</div></>}
      {d.can?.length > 0 ? <><small>{t.hereCan}</small><ul className="ticks">{d.can.map((item: string) => <li key={item}><Mic size={14} /><span>{item}</span></li>)}</ul></>
        : d.items.length > 0 && <ul className="ticks">{d.items.slice(0, 5).map((item: string) => <li key={item}><Check size={14} /><span>{item}</span></li>)}</ul>}
    </>
    case 'trust': return <>
      <Head image={'done'} title={t.trustTitle} />
      <div className="trust">{d.rows.map((row: Json, i: number) => <Trust key={row.topic} row={row} open={i === 0} />)}</div>
    </>
    case 'samples': return <>
      <Head image={'package'} title={d.removed ? t.samplesGone : fmt(t.samplesAdded, { n: Object.values(d.totals as Record<string, number>).reduce((a, b) => a + b, 0) })} />
      <div className="figures">{Object.entries(d.totals as Record<string, number>).map(([name, n]) => <Figure key={name} value={String(n)} label={t[COLLECTION[name] ?? 'colEntries']} />)}</div>
      {!d.removed && <p className="tiny">{t.sampleNote}</p>}
    </>
    case 'visual': return <><Head image={hintArt(d.title)} title={d.title} />{!stage && <div className="visual">{d.items.map((item: Json, i: number) => <div key={i}><span className="rank">{i + 1}</span><div><b>{item.label}</b>{item.note && <small>{item.note}</small>}</div></div>)}</div>}</>
    case 'loss': case 'bill': case 'label': case 'haggle': case 'radio': case 'croptalk': case 'health': case 'warn': case 'walk': case 'trucks': case 'family': case 'lesson': case 'replay': case 'story':
      return <LifeBody card={card} head={(title, note, side) => <Head image={cropArt(d.crop)} title={title} note={note} side={side} />} />
    default: return <Head image={'idea'} title={d.title ?? card.kind} />
  }
}

export function Gauge({ low, high, now }: { low: number; high: number; now: number }) {
  const { t } = useApp()
  const share = Math.min(98, Math.max(2, (100 * (now - low)) / (high - low || 1)))
  return <div className="gauge" dir="ltr"><div className="gauge-track"><i style={{ left: `${share}%` }}><b>{rupee(now)}</b></i></div><div className="gauge-ends"><small>{t.yearLow} {rupee(low)}</small><small>{t.yearHigh} {rupee(high)}</small></div></div>
}

export function StageLine({ stages, now }: { stages: Json[]; now: number }) {
  const { tr } = useApp()
  const total = stages.reduce((sum, stage) => sum + stage.days, 0)
  return <div className="stages">{stages.map((stage, i) => <span key={i} style={{ flex: Math.max(0.11, stage.days / total) }} className={i < now ? 'past' : i === now ? 'now' : ''}><i />{i === now && <small>{tr(stage.name)}</small>}</span>)}</div>
}

export function SprayStrip({ hours, windows }: { hours: Json[]; windows: Json[] }) {
  const { language } = useApp()
  return <div className="spray" dir="ltr">{hours.slice(0, 36).map((hour, i) => <span key={hour.time} className={windows.some((w) => hour.time >= w.from && hour.time < w.to) ? 'good' : hour.rain > 0 ? 'wet' : ''}>{i % 6 === 0 && <small>{hourOf(hour.time, language)}</small>}</span>)}</div>
}

const SAVED = new Set(['alert', 'task', 'done', 'money', 'diary', 'harvest', 'crop', 'form', 'listing', 'removed', 'offers', 'loss', 'bill', 'walk', 'trucks', 'family'])

/** `stage` adds the 3D drawing on top; only the newest card on the voice screen has it, so one drawing runs at a time. */
export function FarmCard({ card, stage }: { card: Card; stage?: boolean }) {
  const { t } = useApp()
  const voice = useVoice()
  const [busy, setBusy] = useState(false)
  const act = async (step: 'confirm' | 'undo' | 'dismiss') => { setBusy(true); await voice.decide(card, step); setBusy(false) }
  return (
    <article className={`fcard k-${card.kind} ${card.status}`}>
      {stage && (LIFE_KINDS.includes(card.kind) ? <LifeShow card={card} /> : <Show card={card} big />)}
      <Kind.Provider value={card.kind}><Body card={card} stage={stage} /></Kind.Provider>
      {card.status === 'waiting' && <footer><button className="btn soft sm" disabled={busy} onClick={() => void act('dismiss')}><X size={16} />{t.no}</button><button className="btn sm grow" disabled={busy} onClick={() => void act('confirm')}><Check size={16} />{t.postIt}</button></footer>}
      {card.status === 'done' && SAVED.has(card.kind) && card.undo?.length > 0 && <footer className="quiet"><span><Check size={14} />{t.saved}</span><button disabled={busy} onClick={() => void act('undo')}><RotateCcw size={14} />{t.undo}</button></footer>}
      {(card.status === 'undone' || card.status === 'dismissed') && <footer className="quiet"><span>{t.takenBack}</span></footer>}
    </article>
  )
}
