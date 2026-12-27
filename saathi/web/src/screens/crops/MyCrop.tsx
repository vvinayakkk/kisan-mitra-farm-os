import { BadgeIndianRupee, BookOpen, CalendarDays, ChevronRight, Plus, ScanSearch, ShoppingBasket, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { Stepper } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Empty, Field, Section } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { addDays, dayText, short, todayIso } from '../../lib/format'
import type { GrowingCrop, Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Road } from './Road'
import { useUndo } from './lib'

export function MyCrops({ open, setOpen, onAdd }: { open: string; setOpen: (id: string) => void; onAdd: () => void }) {
  const { t, home, cropName, crops, go } = useApp()
  const [bar, offer] = useUndo()
  if (!home) return null
  const chosen = home.profile.crops ?? []
  if (!home.crops.length && chosen.length) return <>{bar}<Section title={t.cr_chosen}>{chosen.map((id) => <button key={id} type="button" className="mandi" onClick={() => go('crops', { crop: id })}><Glyph of={cropArt(id)} size={40} /><span className="grow"><b>{cropName(id)}</b><small>{t.sowingDate}</small></span><ChevronRight size={20} /></button>)}<button type="button" className="btn soft block" onClick={onAdd}><Plus size={18} />{t.addCrop}</button></Section><Past /></>
  if (!home.crops.length) return <>{bar}<Empty art="sprout" text={t.noCrops}><button className="btn" onClick={onAdd}>{t.addCrop}</button></Empty><Past /></>
  const crop = home.crops.find((item) => item.id === open) ?? home.crops[0]
  return <>
    <div className="cr-mine" role="group" aria-label={t.myCrops}>{home.crops.map((item) => {
      const color = crops.find((info) => info.id === item.crop)?.color ?? 'var(--sage)'
      return <button key={item.id} type="button" className={item.id === crop.id ? 'on' : ''} aria-pressed={item.id === crop.id} onClick={() => setOpen(item.id)}>
        <span className="cr-pot" style={{ background: `conic-gradient(${color} ${item.percent}%, #e4e2da 0)` }}><Glyph of={cropArt(item.crop)} size={46} /></span><b>{cropName(item.crop)}</b><small>{fmt(t.dayN, { n: item.age })}</small></button>
    })}</div>
    <CropCard key={crop.id} crop={crop} offer={offer} />
    <Past />
    {bar}
  </>
}

function CropCard({ crop, offer }: { crop: GrowingCrop; offer: ReturnType<typeof useUndo>[1] }) {
  const { t, cropName, language, home, refresh, toast, go } = useApp()
  const [sheet, setSheet] = useState<'date' | 'finish' | null>(null)
  const [sown, setSown] = useState(crop.sown)
  const [acres, setAcres] = useState(crop.acres)
  const [qty, setQty] = useState('')
  const entries = home?.entries.filter((entry) => entry.crop === crop.crop) ?? []
  const sum = (kind: string) => entries.filter((entry) => entry.kind === kind).reduce((total, entry) => total + (entry.amount ?? 0), 0)
  const change = async (body: Json, text: string, before: Json, also?: string) => {
    setSheet(null)
    try { await api.put(`/crops/${crop.id}`, body); await refresh(); offer(text, async () => { await api.put(`/crops/${crop.id}`, before); if (also) await api.card(also, 'undo') }) } catch { toast(t.tryAgain) }
  }
  const finish = async () => {
    const reply = Number(qty) > 0 ? await api.tool('add_harvest', { crop: crop.crop, quantity: Number(qty), unit: 'quintal' }).catch(() => null) : null
    if (Number(qty) > 0 && !reply?.card) return toast(t.tryAgain)
    await change({ status: 'harvested' }, fmt(t.cr_finished, { crop: cropName(crop.crop) }), { status: 'growing' }, reply?.card?.id)
  }
  const left = Math.max(0, crop.days - crop.age)
  return <article className="card cr-card">
    <div className="row between cr-card-top"><div><b>{cropName(crop.crop)}</b><small>{fmt(t.acres, { n: crop.acres })} · {fmt(t.sownOn, { day: dayText(crop.sown, language) })}</small></div><div className="cr-left"><b>{left}</b><small>{t.cr_daysLeft}</small></div></div>
    <Road stages={crop.stages} day={crop.age} crop={crop.crop} offer={offer} />
    <div className="cr-money"><button type="button" onClick={() => go('money')}><small>{t.expense}</small><b>{short(sum('expense'))}</b></button><button type="button" onClick={() => go('money')}><small>{t.income}</small><b>{short(sum('income'))}</b></button><button type="button" onClick={() => go('calendar')}><small>{t.harvest}</small><b>{dayText(crop.harvest, language)}</b></button></div>
    <div className="cr-acts">
      <button type="button" onClick={() => go('price', { crop: crop.crop })}><BadgeIndianRupee size={20} />{t.price}</button>
      <button type="button" onClick={() => go('doctor', { view: 'camera', crop: crop.crop })}><ScanSearch size={20} />{t.checkPlant}</button>
      <button type="button" onClick={() => go('crops', { crop: crop.crop })}><BookOpen size={20} />{t.cr_guide}</button>
      <button type="button" onClick={() => { setSown(crop.sown); setAcres(crop.acres); setSheet('date') }}><CalendarDays size={20} />{t.cr_correct}</button>
      <button type="button" onClick={() => setSheet('finish')}><ShoppingBasket size={20} />{t.cr_finish}</button>
      <button type="button" className="danger" aria-label={t.remove} onClick={async () => { if (window.confirm(t.removeCropAsk)) await api.del(`/crops/${crop.id}`).then(refresh).catch(() => toast(t.tryAgain)) }}><Trash2 size={20} />{t.remove}</button>
    </div>
    <Sheet open={sheet === 'date'} onClose={() => setSheet(null)} label={t.cr_correct}><h2 className="subtitle">{t.cr_correct}</h2>
      <Field label={t.sowingDate}><input type="date" value={sown} min={addDays(todayIso(), -400)} max={addDays(todayIso(), 120)} onChange={(event) => setSown(event.target.value)} /></Field>
      <Stepper label={t.landAcres} value={acres} step={0.25} min={0.25} onChange={setAcres} />
      <p className="tiny">{t.cr_correctNote}</p>
      <button className="btn block" disabled={!sown || (sown === crop.sown && acres === crop.acres)} onClick={() => void change({ sown, acres }, t.cr_dateChanged, { sown: crop.sown, acres: crop.acres })}>{t.save}</button></Sheet>
    <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} label={t.cr_finish}><h2 className="subtitle">{t.cr_finish}</h2>
      <Field label={t.cr_howMuch}><input inputMode="decimal" value={qty} placeholder="0" onChange={(event) => setQty(event.target.value.replace(/[^\d.]/g, ''))} /></Field>
      <p className="tiny">{t.cr_finishNote}</p>
      <button className="btn block" onClick={() => void finish()}>{t.cr_finish}</button></Sheet>
  </article>
}

function Past() {
  const { t, home, cropName, language, refresh, toast, go } = useApp()
  const { data, reload } = useData<Json[]>(home ? `/crops/past?${home.crops.length}` : null)
  if (!data?.length) return null
  return <Section title={t.cr_past}>{data.map((crop) => <div className="mandi" key={crop.id}><Glyph of={cropArt(crop.crop)} size={36} /><button type="button" className="grow cr-plain" onClick={() => go('crops', { crop: crop.crop })}><b>{cropName(crop.crop)}</b><small>{dayText(crop.sown, language)} – {dayText(crop.finished ?? crop.sown, language)} · {fmt(t.acres, { n: crop.acres })}</small></button><button className="link" onClick={() => void api.put(`/crops/${crop.id}`, { status: 'growing' }).then(refresh).then(reload).catch(() => toast(t.tryAgain))}>{t.cr_reopen}</button></div>)}</Section>
}
