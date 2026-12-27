import { BellRing, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Slide, Stepper } from '../../components/Kit'
import { Chips, Empty, Loading, Source } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { addDays, dayText, mandi, rupee, todayIso } from '../../lib/format'
import type { Entry, Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { harvested, outcome, streams, type Plan } from './sums'

/** One quintal as a sack: the lower part pays the cost, the upper part stays with the farmer. */
function Sack({ share, price, even }: { share: number; price: number; even: number }) {
  const { t } = useApp()
  const cost = Math.min(1, Math.max(0, share))
  const y = 40 + (1 - cost) * 150
  const shape = 'M62 40C40 74 34 150 48 186 54 196 146 196 152 186 166 150 160 74 138 40Z'
  return <svg className="mn-sack" viewBox="0 0 340 214" role="img" aria-label={`${fmt(t.mn_sackCost, { a: rupee(even) })}. ${fmt(t.mn_sackPrice, { a: rupee(price) })}`}>
    <clipPath id="mn-sack"><path d={shape} /></clipPath><path className="cloth" d={shape} />
    <g clipPath="url(#mn-sack)"><rect className="mine" x="0" y="40" width="200" height="160" /><rect className={`cost ${share > 1 ? 'over' : ''}`} x="0" y={y} width="200" height="170" /><path className="weave" d="M60 40V200M80 40V200M100 40V200M120 40V200M140 40V200M30 70H170M30 100H170M30 130H170M30 160H170" /></g>
    <path className="outline" d={shape} /><path className="outline neck" d="M62 40C54 26 58 16 70 14 90 22 110 22 130 14 142 16 146 26 138 40M60 40H140" />
    {share < 0.97 && share > 0 && <g><path className="lead" d={`M158 ${(40 + y) / 2}H190`} /><text className="big" x="198" y={(40 + y) / 2 + 1}>{rupee(price - even)}</text><text x="198" y={(40 + y) / 2 + 18}>{t.mn_yours}</text></g>}
    <path className="lead" d={`M158 ${Math.max(y, 40) + (190 - y) / 2}H190`} /><text className="big cost" x="198" y={Math.min(178, y + (190 - y) / 2 + 1)}>{rupee(even)}</text><text x="198" y={Math.min(195, y + (190 - y) / 2 + 18)}>{t.mn_costOne}</text>
  </svg>
}

export function CostPlan({ entries, first }: { entries: Entry[]; first?: string }) {
  const { t, home, crops, cropName, language, toast } = useApp()
  const year = addDays(todayIso(), -365)
  const own = [...new Set([...entries.filter((entry) => entry.amount || entry.kind === 'harvest').map((entry) => entry.crop), ...(home?.crops.map((row) => row.crop) ?? []), ...(home?.profile.crops ?? [])].filter((id): id is string => Boolean(id)))]
  const [crop, setCrop] = useState(first && own.includes(first) ? first : own[0] ?? '')
  const info = crops.find((item) => item.id === crop)
  const { data: quotes } = useData<Quote[]>(crop ? `/market/quotes/${crop}` : null)
  const { data: board } = useData<{ source: { name: string; url: string }; as_of: string }>('/market/board')
  const quote = quotes?.[0]
  const grown = home?.crops.filter((row) => row.crop === crop).reduce((sum, row) => sum + row.acres, 0) || home?.profile.land_acres || 1
  const spent = useMemo(() => streams(entries, year, crop).expense, [entries, crop])
  const loose = useMemo(() => entries.filter((entry) => entry.amount && entry.kind === 'expense' && !entry.crop && entry.day >= year).reduce((sum, entry) => sum + entry.amount!, 0), [entries])
  const got = useMemo(() => harvested(entries, crop, year), [entries, crop])
  const [acres, setAcres] = useState(grown)
  useEffect(() => setAcres(grown), [crop, grown])
  const usual = info ? ((info.yield_q_acre[0] + info.yield_q_acre[1]) / 2) * acres : 0
  const mine = spent > 0 && got > 0
  const real: Plan = { price: quote?.modal ?? 0, yield: Math.round((got || usual) * 10) / 10, cost: Math.round(mine ? spent : info ? info.cost_acre * acres : 0) }
  const [move, setMove] = useState<Partial<Plan>>({})
  useEffect(() => setMove({}), [crop, acres])
  const plan = { ...real, ...move }
  const now = outcome(plan)
  const before = outcome(real)
  if (!crop) return <Empty art="scale" text={t.mn_noCropYet} />
  const range = (value: number, step: number) => ({ min: 0, max: Math.max(step * 10, Math.ceil((value * 2.5) / step) * step), step })
  const alert = () => void api.tool('price_alert', { crop, price: Math.ceil(now.even), direction: 'above' }).then(({ card }) => toast(card ? t.alertSaved : t.tryAgain)).catch(() => toast(t.tryAgain))
  return <div className="mn-plan">
    <Chips label={t.crop} value={crop} onChange={setCrop} options={own.map((id) => [id, cropName(id)])} />
    {!info || !quotes ? <Loading rows={4} /> : <div className="mn-cols">
      <div><Sack share={now.share} price={plan.price} even={now.even} />
        <p className="mn-verdict" role="status">{!plan.price ? t.noPrice : now.profit >= 0 ? fmt(t.mn_wins, { a: rupee(now.profit) }) : fmt(t.mn_loses, { a: rupee(-now.profit) })}</p>
        <div className="figures"><div className="figure"><b>{rupee(plan.cost / (acres || 1))}</b><small>{t.costAcre}</small></div><div className="figure"><b>{rupee(now.even)}</b><small>{t.mn_perQuintal}</small></div><div className={`figure ${now.profit < 0 ? 'down' : 'up'}`}><b>{now.profit < 0 ? '−' : ''}{rupee(Math.abs(now.profit / (acres || 1)))}</b><small>{t.mn_leftAcre}</small></div></div>
        {quote && <p className="small">{fmt(t.mn_priceFrom, { name: mandi(quote.name), day: dayText(quote.day, language) })}</p>}
        {board?.source && <Source name={board.source.name} url={board.source.url} asOf={quote?.day} />}</div>
      <div className="card mn-what"><div className="row between"><h3>{t.mn_whatIf}</h3>{Object.keys(move).length > 0 && <button type="button" className="link" onClick={() => setMove({})}><RotateCcw size={15} />{t.mn_reset}</button>}</div>
        <Slide label={t.pricePerQuintal} value={plan.price} {...range(real.price, 25)} show={(n) => rupee(n)} onChange={(price) => setMove({ ...move, price })} />
        <Slide label={t.mn_yieldAll} value={plan.yield} {...range(real.yield, 1)} show={(n) => `${n} ${t.dy_u_quintal}`} note={got ? t.mn_yieldMine : t.mn_yieldUsual} onChange={(next) => setMove({ ...move, yield: next })} />
        <Slide label={t.mn_costAll} value={plan.cost} {...range(real.cost, 500)} show={(n) => rupee(n)} note={mine ? t.mn_costMine : spent ? fmt(t.mn_costSoFar, { a: rupee(spent) }) : t.mn_costUsual} onChange={(cost) => setMove({ ...move, cost })} />
        <Stepper label={t.landAcres} value={acres} step={0.5} min={0.5} onChange={setAcres} />
        {Object.keys(move).length > 0 && <p className="mn-change">{fmt(now.profit >= before.profit ? t.mn_better : t.mn_worse, { a: rupee(Math.abs(now.profit - before.profit)) })}</p>}
        {now.even > 0 && <button type="button" className="btn soft block" onClick={alert}><BellRing size={17} />{fmt(t.mn_alertEven, { a: rupee(Math.ceil(now.even)) })}</button>}
        {loose > 0 && <p className="tiny">{fmt(t.mn_loose, { a: rupee(loose) })}</p>}<p className="tiny">{t.growCaution}</p>{!mine && <Source {...info.source} />}</div>
    </div>}
  </div>
}
