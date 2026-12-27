import { Check, MessageCircle, Phone, Share2, Trash2, X } from 'lucide-react'
import { Glyph } from '../../components/Glyph'
import { Empty, Section } from '../../components/Ui'
import { rupee } from '../../lib/format'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { factor, Safe, useNames, type Offer, type Row } from './parts'

function OfferCard({ offer, ask, busy, onAnswer }: { offer: Offer; ask?: Row; busy: boolean; onAnswer: (offer: Offer, yes: boolean) => void }) {
  const { t, tr } = useApp()
  const names = useNames()
  const phone = offer.contact?.phone
  const rate = ask ? (ask.per === ask.unit ? 1 : factor(ask.unit) && factor(ask.per) ? factor(ask.unit) / factor(ask.per) : 0) : 0
  const top = Math.max(offer.price ?? 0, ask?.price ?? 0) || 1
  return <div className="ex-offer" role="group" aria-label={`${offer.farmer} ${names.item(offer.item)}`}>
    <div className="row between"><b>{offer.received ? offer.farmer : names.item(offer.item)}{offer.received && offer.village ? <small> · {offer.village}</small> : null}</b><span className={`pill-tag ${offer.status === 'declined' ? 'clay' : offer.status === 'sent' ? 'sand' : ''}`}>{t[`offer_${offer.status}`]}</span></div>
    <p>{offer.text}</p>
    {offer.price ? <div className="ex-bars"><span><small>{offer.received ? t.ex_they_pay : t.yourOffer}</small><i><u style={{ width: `${(100 * offer.price) / top}%` }} /></i><b>{rupee(offer.price)}</b></span>{ask?.price ? <span><small>{offer.received ? t.ex_you_ask : t.ex_ask}</small><i><u className="ask" style={{ width: `${(100 * ask.price) / top}%` }} /></i><b>{rupee(ask.price)}</b></span> : null}</div> : null}
    {offer.received && ask?.price && offer.price && ask.qty && rate ? <small>{fmt(t.ex_total, { price: rupee(Math.round(offer.price * ask.qty * rate)), qty: ask.qty, unit: tr(ask.unit) })}</small> : null}
    {offer.received && offer.status === 'sent' && <div className="two"><button type="button" className="btn soft sm" disabled={busy} onClick={() => onAnswer(offer, false)}><X size={16} />{t.no}</button><button type="button" className="btn sm" disabled={busy} onClick={() => onAnswer(offer, true)}><Check size={16} />{t.accept}</button></div>}
    {phone && <><div className="two"><button type="button" className="btn soft sm" onClick={() => void openLink(`tel:${phone}`)}><Phone size={15} />{phone}</button><button type="button" className="btn sm whatsapp" onClick={() => void openLink(`https://wa.me/${phone.replace(/\D/g, '')}`)}><MessageCircle size={15} />WhatsApp</button></div><Safe /></>}
  </div>
}

export function Mine({ rows, offers, busy, onAnswer, onRemove, onPost }: { rows: Row[]; offers: Offer[]; busy: boolean; onAnswer: (offer: Offer, yes: boolean) => void; onRemove: (row: Row) => void; onPost: () => void }) {
  const { t, tr } = useApp()
  const names = useNames()
  const mine = rows.filter((row) => row.mine)
  const got = offers.filter((offer) => offer.received)
  const sent = offers.filter((offer) => !offer.received)
  const loose = got.filter((offer) => !mine.some((row) => row.id === offer.listing_id))
  const list = (some: Offer[]) => some.map((offer) => <OfferCard key={offer.id} offer={offer} ask={rows.find((row) => row.id === offer.listing_id)} busy={busy} onAnswer={onAnswer} />)
  return <div className="mk-cols even"><Section title={t.ex_my_posts}>
    {mine.length === 0 ? <Empty art="package" text={t.ex_none_mine}><button type="button" className="btn" onClick={onPost}>{t.post}</button></Empty> : <div className="ex-posts">{mine.map((row) => {
      const some = got.filter((offer) => offer.listing_id === row.id)
      const title = names.item(row.item, row.crop)
      const share = `${t[`kind_${row.kind}` as 'kind_sell']}: ${title}${row.qty ? `, ${row.qty} ${tr(row.unit)}` : ''}${row.price ? `, ${rupee(row.price)} / ${tr(row.per)}` : ''}. ${[row.farmer, row.village].filter(Boolean).join(', ')}`
      return <article key={row.id} role="group" aria-label={title}><div className="ex-peek-top"><Glyph of={names.art(row)} size={42} /><span className="grow"><b>{title}{row.qty ? <em> · {row.qty} {tr(row.unit)}</em> : null}</b><small>{t[`kind_${row.kind}` as 'kind_sell']}{row.price ? ` · ${rupee(row.price)} / ${tr(row.per)}` : ''}{row.want ? ` · ${t.iWant}: ${names.item(row.want)}` : ''}{row.sample ? ` · ${t.sample}` : ''}</small></span><span className="ex-count"><b>{some.length}</b><small>{t.offers}</small></span></div>
        {list(some)}
        <div className="two"><button type="button" className="btn soft sm" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(share)}`)}><Share2 size={16} />{t.share}</button><button type="button" className="btn ghost sm danger" disabled={busy} aria-label={`${t.remove} ${title}`} onClick={() => onRemove(row)}><Trash2 size={16} />{t.ex_close}</button></div></article>
    })}</div>}
  </Section><div>{loose.length > 0 && <Section title={t.offers}>{list(loose)}</Section>}
    <Section title={t.ex_sent}>{sent.length ? list(sent) : <p className="soft-line">{t.ex_none_sent}</p>}</Section></div></div>
}
