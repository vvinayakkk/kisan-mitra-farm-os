import { Minus, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { useKept } from '../../components/Kit'
import { Section } from '../../components/Ui'
import { api } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { rupee } from '../../lib/format'
import type { Ticker } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { priceOf, weekOf } from './River'

const Sacks = ({ count }: { count: number }) => <svg viewBox="0 0 132 26" className="mk-sacks" aria-hidden>{Array.from({ length: Math.min(10, count) }, (_, i) => <path key={i} d={`M${i * 13 + 4} 6c-3 4-4 9-3 15 0 2 1 3 3 3h5c2 0 3-1 3-3 1-6 0-11-3-15m-5 0 1-3h3l1 3z`} fill="#efe6cf" stroke="#94690b" strokeWidth="1.1" />)}</svg>

/** Quintals lying at home and what they would fetch today. Kept on the server. */
export function Stock({ rows }: { rows: Ticker[] }) {
  const { t, tr, cropName, go, profile } = useApp()
  const { rows: kept, save } = useKept<{ qty: number }>('mk_stock')
  const [draft, setDraft] = useState<Record<string, number>>({})
  const timers = useRef<Record<string, number>>({})
  const saved = Object.fromEntries(kept.map((row) => [row.key, row.qty]))
  const shown = [...new Set([...(profile?.crops ?? []), ...kept.filter((row) => row.qty > 0).map((row) => row.key)])].map((id) => rows.find((row) => row.crop === id)).filter((row): row is Ticker => Boolean(row))
  const amount = (id: string) => draft[id] ?? saved[id] ?? 0
  const put = (id: string, qty: number) => {
    const next = Math.min(5000, Math.max(0, qty))
    setDraft((now) => ({ ...now, [id]: next }))
    window.clearTimeout(timers.current[id])
    timers.current[id] = window.setTimeout(() => void save({ qty: next }, id), 500)
  }
  const now = shown.reduce((sum, row) => sum + amount(row.crop) * priceOf(row), 0)
  const before = shown.reduce((sum, row) => sum + (amount(row.crop) * priceOf(row)) / (1 + weekOf(row) / 100), 0)
  if (!shown.length) return null
  return <Section title={t.mk_stock}>
    <div className="mk-stock">
      <div className="mk-worth"><small>{t.mk_worth}</small><strong>{rupee(Math.round(now))}</strong><span>{now ? fmt(now >= before ? t.mk_worth_up : t.mk_worth_down, { price: rupee(Math.round(Math.abs(now - before))) }) : t.mk_stock_hint}</span></div>
      {shown.map((row) => <div key={row.crop} className="mk-stock-row" role="group" aria-label={cropName(row.crop)}>
        <button type="button" className="mk-stock-name" onClick={() => go('price', { crop: row.crop, view: 'sell' })}><Glyph of={cropArt(row.crop)} size={36} /><span><b>{cropName(row.crop)}</b><small>{amount(row.crop) ? rupee(amount(row.crop) * priceOf(row)) : `${rupee(priceOf(row))} / ${tr('quintal')}`}</small></span></button>
        <span className="mk-count"><button type="button" aria-label={fmt(t.mk_less_of, { crop: cropName(row.crop) })} onClick={() => put(row.crop, amount(row.crop) - 1)}><Minus size={16} /></button><input inputMode="numeric" aria-label={fmt(t.mk_stock_of, { crop: cropName(row.crop) })} value={amount(row.crop)} onChange={(event) => put(row.crop, Number(event.target.value.replace(/\D/g, '')))} /><button type="button" aria-label={fmt(t.mk_more_of, { crop: cropName(row.crop) })} onClick={() => put(row.crop, amount(row.crop) + 1)}><Plus size={16} /></button></span>
        {amount(row.crop) > 0 && <div className="mk-pile"><Sacks count={Math.ceil(amount(row.crop) / 2)} /><small>{amount(row.crop)} {tr('quintal')}</small></div>}
      </div>)}
      <p className="tiny">{t.mk_stock_note}</p>
    </div>
  </Section>
}

/** Saved price alerts, each shown as the way still left to go. */
export function Waiting({ rows }: { rows: Ticker[] }) {
  const { t, home, cropName, go, refresh, toast } = useApp()
  if (!home?.alerts.length) return null
  return <Section title={t.mk_waiting} action={<button className="link" onClick={() => go('alerts')}>{t.yourAlerts}</button>}>
    <div className="mk-waits">{home.alerts.slice(0, 5).map((alert) => {
      const row = rows.find((item) => item.crop === alert.crop)
      const now = row ? priceOf(row) : 0
      const left = alert.direction === 'above' ? alert.price - now : now - alert.price
      const share = now ? Math.max(4, Math.min(100, 100 * (alert.direction === 'above' ? now / alert.price : alert.price / now))) : 0
      return <div key={alert.id} className={`mk-wait ${left <= 0 ? 'hit' : ''}`} role="group" aria-label={cropName(alert.crop)}>
        <button type="button" className="grow" onClick={() => go('price', { crop: alert.crop })}><span className="row between"><b>{cropName(alert.crop)}</b><b>{rupee(alert.price)}</b></span><i><u style={{ width: `${share}%` }} /></i><small>{left <= 0 ? t.alertHit : fmt(alert.direction === 'above' ? t.mk_to_rise : t.mk_to_fall, { price: rupee(Math.round(left)) })}</small></button>
        <button type="button" className="icon-btn" aria-label={`${t.remove} ${cropName(alert.crop)}`} onClick={() => void api.del(`/alerts/${alert.id}`).then(refresh).catch(() => toast(t.tryAgain))}><Trash2 size={17} /></button></div>
    })}</div>
  </Section>
}
