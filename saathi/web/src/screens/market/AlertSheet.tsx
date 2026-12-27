import { useState } from 'react'
import { Slide } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Field } from '../../components/Ui'
import { api } from '../../lib/api'
import { haptic } from '../../lib/haptics'
import { rupee } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { useUndo } from './Undo'

type Aim = { crop: string; now: number; target?: number }

export function useAlert() {
  const { t, cropName, toast, refresh } = useApp()
  const { bar, done } = useUndo()
  const [aim, setAim] = useState<Aim | null>(null)
  const [price, setPrice] = useState(0)
  const up = aim ? price >= aim.now : true
  const save = async (crop: string, value: number, now: number) => {
    try {
      const { card } = await api.tool('price_alert', { crop, price: value, direction: value >= now ? 'above' : 'below' })
      haptic.success()
      setAim(null)
      void refresh()
      done(fmt(t.mk_alert_set, { crop: cropName(crop), price: rupee(value) }), () => api.card(card!.id, 'undo').then(refresh).catch(() => toast(t.tryAgain)))
    } catch { toast(t.tryAgain) }
  }
  const open = (next: Aim) => { setAim(next); setPrice(next.target ?? Math.round((next.now * 1.1) / 10) * 10) }
  const view = <>{bar}<Sheet open={Boolean(aim)} onClose={() => setAim(null)} label={t.setAlert}>{aim && <>
    <h2 className="subtitle">{fmt(t.alertFor, { crop: cropName(aim.crop) })}</h2>
    <p className="small">{fmt(t.mk_now_price, { price: rupee(aim.now) })}</p>
    <div className={`mk-aim ${up ? 'up' : 'down'}`}><b>{rupee(price)}</b><span>{up ? t.goesAbove : t.goesBelow} · {fmt(up ? t.mk_more : t.mk_less, { price: rupee(Math.abs(price - aim.now)) })}</span></div>
    <Slide label={t.mk_aim} value={price} min={Math.round(aim.now * 0.05) * 10} max={Math.round(aim.now * 0.2) * 10} step={10} show={(value) => rupee(value)} onChange={setPrice} />
    <Chips scroll={false} options={[-10, 5, 10, 20].map((n) => [String(n), `${n > 0 ? '+' : '−'}${Math.abs(n)}%`])} value={String(Math.round(100 * (price / aim.now - 1)))} onChange={(n) => setPrice(Math.round((aim.now * (1 + Number(n) / 100)) / 10) * 10)} label={t.mk_quick} />
    <Field label={t.pricePerQuintal}><input inputMode="numeric" value={price || ''} onChange={(event) => setPrice(Math.min(999999, Number(event.target.value.replace(/\D/g, ''))))} /></Field>
    <button className="btn block" disabled={!price} onClick={() => void save(aim.crop, price, aim.now)}>{t.setAlert}</button>
  </>}</Sheet></>
  return { view, open, save }
}
