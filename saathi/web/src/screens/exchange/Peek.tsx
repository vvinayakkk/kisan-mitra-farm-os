import { Bookmark, HandCoins, Megaphone, MessageCircle, Phone, Repeat2, Share2 } from 'lucide-react'
import { Glyph } from '../../components/Glyph'
import { dayText, mandi, rupee } from '../../lib/format'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { Safe, useNames, type Offer, type Row } from './parts'

/** Where the asked price stands next to the nearest mandi. */
export function FairLine({ price, modal, name, day }: { price: number; modal: number; name: string; day: string }) {
  const { t, language } = useApp()
  const [low, high] = [modal * 0.7, modal * 1.3]
  const share = Math.min(97, Math.max(3, (100 * (price - low)) / (high - low)))
  return <div className="ex-fair" dir="ltr"><div><i /><b style={{ left: `${share}%` }} /></div><small>{fmt(t.ex_fair_line, { mandi: mandi(name), price: rupee(modal), day: dayText(day, language) })}</small></div>
}

export function Peek({ row, offer, saved, onSave, onTalk, onSwap, onAsk }: { row: Row; offer?: Offer; saved: boolean; onSave: () => void; onTalk: () => void; onSwap: () => void; onAsk: () => void }) {
  const { t, tr } = useApp()
  const names = useNames()
  const title = names.item(row.item, row.crop)
  const phone = offer?.contact?.phone
  const weight = row.per === 'kg' ? 100 : 1
  const share = `${t[`kind_${row.kind}` as 'kind_sell']}: ${title}${row.qty ? `, ${row.qty} ${tr(row.unit)}` : ''}${row.price ? `, ${rupee(row.price)} / ${tr(row.per)}` : ''} (${row.farmer}, Kisan Mitra)`
  return <div className="ex-peek" key={row.id} role="group" aria-label={title}>
    <div className="ex-peek-top"><Glyph of={names.art(row)} size={50} /><span className="grow"><b>{title}{row.qty ? <em> · {row.qty} {tr(row.unit)}</em> : null}</b><small>{[row.farmer, row.village, row.km !== undefined && fmt(t.kmAway, { km: Math.round(row.km) })].filter(Boolean).join(' · ')}</small></span>
      <button type="button" className={`icon-btn ${saved ? 'soft' : ''}`} aria-label={saved ? t.ex_unsave : t.ex_save} aria-pressed={saved} onClick={onSave}><Bookmark size={20} fill={saved ? 'currentColor' : 'none'} /></button></div>
    <div className="row wrap" style={{ gap: 6 }}><span className="pill-tag">{t[`kind_${row.kind}` as 'kind_sell']}</span>{row.fair && <span className={`pill-tag ${row.fair.level === 'high' ? 'clay' : ''}`}>{fmt(t[`fair_${row.fair.level}` as 'fair_fair'], { gap: Math.abs(row.fair.gap) })}</span>}{row.sample && <span className="pill-tag sand">{t.sample}</span>}{offer && <span className="pill-tag sand">{t.yourOffer}: {t[`offer_${offer.status}`]}</span>}</div>
    {row.price ? <p className="ex-price"><strong>{rupee(row.price)}</strong> / {tr(row.per)}</p> : row.kind === 'barter' ? <p className="ex-give"><b>{title}</b><Repeat2 size={19} /><b>{names.item(row.want)}</b></p> : <p className="ex-price">{t.ex_no_price}</p>}
    {row.fair && row.price && <FairLine price={row.price * weight} modal={row.fair.modal} name={row.fair.mandi} day={row.fair.day} />}
    {row.note && <p className="small">{row.note}</p>}
    {phone ? <div className="two"><button type="button" className="btn soft" onClick={() => void openLink(`tel:${phone}`)}><Phone size={17} />{t.ex_call}</button><button type="button" className="btn whatsapp" onClick={() => void openLink(`https://wa.me/${phone.replace(/\D/g, '')}`)}><MessageCircle size={17} />WhatsApp</button></div>
      : <div className="two">{row.kind === 'barter' ? <button type="button" className="btn" onClick={onSwap}><Repeat2 size={17} />{t.ex_swap_with}</button> : <button type="button" className="btn" onClick={onTalk}><HandCoins size={18} />{t.ex_talk}</button>}
        {row.sample ? <button type="button" className="btn soft" onClick={onAsk}><Megaphone size={17} />{t.ex_ask_all}</button> : row.kind === 'barter' ? <button type="button" className="btn soft" onClick={onTalk}><MessageCircle size={17} />{t.ex_ask_swap}</button> : <button type="button" className="btn soft" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(share)}`)}><Share2 size={17} />{t.share}</button>}</div>}
    {!phone && !row.sample && <p className="tiny">{t.ex_phone_note}</p>}
    <Safe />
  </div>
}
