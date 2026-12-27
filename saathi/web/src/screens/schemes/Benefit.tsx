import { useState } from 'react'
import { rupee } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { plainAmount, share, type Plan } from './fit'
import { schemeIcon } from './kinds'

const CoinPile = ({ n }: { n: number }) => <svg viewBox="0 0 120 84" aria-hidden className="sc-coins">{Array.from({ length: n }, (_, i) => { const column = i % 3; const level = Math.floor(i / 3); return <g key={i} style={{ animationDelay: `${i * 60}ms` }}><path d={`M${12 + column * 34} ${66 - level * 12}v7c0 9 30 9 30 0v-7`} /><ellipse cx={27 + column * 34} cy={66 - level * 12} rx="15" ry="6" /></g> })}</svg>

/** The benefit as a picture: a coin pile for cash, a shared bill for a subsidy, else the scheme's own sign. */
export function Benefit({ plan, acres }: { plan: Plan; acres: number }) {
  const { t, tr } = useApp()
  const [cost, setCost] = useState('100000')
  const part = share(plan.amount)
  const Icon = schemeIcon(plan)
  const price = plainAmount(cost)
  const give = (percent: number) => Math.min((price * percent) / 100, part?.most ?? Infinity)
  if (part) return <div className="sc-benefit bill">
    <p>{tr(plan.benefit)}</p>
    <div className="sc-bill" aria-hidden><i style={{ width: `${part.high}%` }}><span>{t.sc_govPays}</span><b>{tr(plan.amount).match(/[\d-]+%/)?.[0] ?? `${part.high}%`}</b></i><em><span>{t.sc_youPay}</span></em></div>
    <label className="sc-cost"><span>{t.sc_costOf}</span><span>₹<input inputMode="numeric" value={cost} aria-label={t.sc_costOf} onChange={(event) => setCost(event.target.value.replace(/\D/g, '').slice(0, 9))} /></span></label>
    {price > 0 && <p className="sc-sum" role="status">{part.low === part.high ? fmt(t.sc_govGives, { a: rupee(give(part.high)), b: rupee(price - give(part.high)) }) : fmt(t.sc_govRange, { a: rupee(give(part.low)), b: rupee(give(part.high)) })}</p>}
    <small>{t.sc_costNote}</small>
  </div>
  const cash = plan.cash
  return <div className="sc-benefit">
    <div>{plan.amount && <b className="sc-big">{tr(plan.amount)}</b>}<p>{tr(plan.benefit)}</p>{cash?.per === 'acre' && <small>{fmt(t.sc_onLand, { n: Math.min(acres, cash.most_acres ?? acres), a: rupee(cash.amount * Math.min(acres, cash.most_acres ?? acres)) })}</small>}</div>
    {cash ? <CoinPile n={Math.max(4, Math.min(12, Math.round(cash.amount / 1500)))} /> : <span className="sc-sign"><Icon size={42} strokeWidth={1.3} /></span>}
  </div>
}
