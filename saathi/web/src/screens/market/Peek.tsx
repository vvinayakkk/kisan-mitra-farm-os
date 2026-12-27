import { Bell, ChartLine, Heart, Scale, Truck } from 'lucide-react'
import { Glyph } from '../../components/Glyph'
import { Spark } from '../../components/Charts'
import { Change } from '../../components/Ui'
import { api } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { dayText, mandi, rupee } from '../../lib/format'
import type { Ticker } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { priceOf, weekOf } from './River'

export function Peek({ row, onAlert }: { row: Ticker; onAlert: () => void }) {
  const { t, cropName, go, profile, setProfile, toast, refresh, language } = useApp()
  const own = profile?.crops ?? []
  const mine = own.includes(row.crop)
  const keep = () => void api.patchMe({ crops: mine ? own.filter((id) => id !== row.crop) : [...own, row.crop] }).then((next) => { setProfile(next); void refresh(); toast(mine ? t.removed : t.mk_added) }).catch(() => toast(t.tryAgain))
  const name = cropName(row.crop)
  return <div className="mk-peek" key={row.crop} role="group" aria-label={name}>
    <div className="mk-peek-top"><Glyph of={cropArt(row.crop)} size={48} />
      <span className="grow"><b>{name}</b><small>{row.near ? [mandi(row.near.name), row.near.km !== undefined && fmt(t.kmAway, { km: row.near.km }), dayText(row.near.day, language)].filter(Boolean).join(' · ') : t.stateMiddle}</small></span>
      <button type="button" className={`icon-btn ${mine ? 'soft' : ''}`} aria-label={mine ? t.mk_not_mine : t.mk_make_mine} aria-pressed={mine} onClick={keep}><Heart size={20} fill={mine ? 'currentColor' : 'none'} /></button></div>
    <div className="mk-peek-price"><strong>{rupee(priceOf(row))}</strong><span><Change value={weekOf(row)} /><small>{t.thisWeek}</small></span><Spark values={row.near && row.near.spark.length > 3 ? row.near.spark : row.spark} up={weekOf(row) >= 0} width={96} height={38} /></div>
    <div className="mk-acts">
      <button type="button" onClick={() => go('price', { crop: row.crop })}><ChartLine size={19} /><span>{t.mk_prices}</span></button>
      <button type="button" onClick={() => go('price', { crop: row.crop, view: 'sell' })}><Truck size={19} /><span>{t.mk_where}</span></button>
      <button type="button" onClick={() => go('price', { crop: row.crop, view: 'wait' })}><Scale size={19} /><span>{t.mk_wait}</span></button>
      <button type="button" onClick={onAlert}><Bell size={19} /><span>{t.mk_tell}</span></button>
    </div>
  </div>
}
