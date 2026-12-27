import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CropSelect } from '../../components/Kit'
import { Icon } from '../../components/Glyph'
import { Sheet } from '../../components/Sheet'
import { Chips } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { dayText, todayIso } from '../../lib/format'
import type { Entry } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { WhenPick } from './keep'
import { useLines } from './Story'
import { quintals } from './sums'

const UNITS = ['quintal', 'kg', 'crate', 'bag'] as const
export interface Picked { crop: string; quantity: number; unit: string; day: string }

export function PickSheet({ open, day, crop: first, onClose, onSave }: { open: boolean; day: string; crop: string; onClose: () => void; onSave: (picked: Picked) => void }) {
  const { t, home, crops } = useApp()
  const own = [...new Set([...(home?.crops.map((row) => row.crop) ?? []), ...(home?.profile.crops ?? [])])]
  const [crop, setCrop] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState<(typeof UNITS)[number]>('quintal')
  const [when, setWhen] = useState(day)
  useEffect(() => { if (open) { setCrop(first || own[0] || ''); setWhen(day > todayIso() ? todayIso() : day); setQuantity('') } }, [open])
  return <Sheet open={open} onClose={onClose} label={t.dy_pickTitle}><div className="stack">
    <h2 className="subtitle">{t.dy_pickTitle}</h2>
    <label className="bk-big"><input autoFocus inputMode="decimal" aria-label={t.quantity} placeholder="0" value={quantity} onChange={(event) => setQuantity(event.target.value.replace(/[^\d.]/g, '').slice(0, 7))} /><span>{t[`dy_u_${unit}`]}</span></label>
    <Chips scroll={false} label={t.unit} value={unit} onChange={setUnit} options={UNITS.map((name) => [name, t[`dy_u_${name}`]])} />
    <CropSelect value={crop} onChange={setCrop} own={own} all={crops.map((item) => item.id)} />
    <WhenPick label={t.day} value={when} onChange={setWhen} steps={[0, 1, 2]} past />
    <button type="button" className="btn block" disabled={!Number(quantity) || !crop} onClick={() => { onSave({ crop, quantity: Number(quantity), unit, day: when }); onClose() }}>{t.save}</button>
  </div></Sheet>
}

export function Harvest({ entries, onAdd, onRemove }: { entries: Entry[]; onAdd: () => void; onRemove: (entry: Entry) => void }) {
  const { t, cropName, language } = useApp()
  const { unit } = useLines()
  const rows = entries.filter((entry) => entry.kind === 'harvest')
  const byCrop = [...new Set(rows.map((entry) => entry.crop ?? ''))].map((crop) => ({ crop, list: rows.filter((entry) => entry.crop === crop) }))
  const total = (list: Entry[]) => {
    const q = list.reduce((sum, entry) => sum + (quintals(entry.qty, entry.unit) ?? 0), 0)
    const rest = ['crate', 'bag'].map((name) => [name, list.filter((entry) => entry.unit === name).reduce((sum, entry) => sum + (entry.qty ?? 0), 0)] as const).filter(([, n]) => n > 0)
    return [q > 0 && `${Math.round(q * 100) / 100} ${t.dy_u_quintal}`, ...rest.map(([name, n]) => `${n} ${unit(name)}`)].filter(Boolean).join(' + ')
  }
  return <div className="dy-harvest">
    {rows.length === 0 && <div className="dy-empty"><Icon name="basket" size={46} /><p>{t.dy_noHarvest}</p></div>}
    {byCrop.map(({ crop, list }) => { const most = Math.max(...list.map((entry) => entry.qty ?? 0)); return <article key={crop} className="card"><header><Icon name={cropArt(crop)} size={26} /><div className="grow"><small>{cropName(crop)} · {fmt(list.length === 1 ? t.dy_onePick : t.dy_picks, { n: list.length })}</small><b>{total(list)}</b></div></header>
      {list.map((entry) => <div key={entry.id} className="dy-pick"><small>{dayText(entry.day, language)}</small><span aria-hidden><i style={{ width: `${Math.max(6, (100 * (entry.qty ?? 0)) / most)}%` }} /></span><b>{entry.qty} {unit(entry.unit)}</b><button type="button" className="icon-btn" aria-label={`${t.remove}: ${entry.qty} ${unit(entry.unit)}, ${dayText(entry.day, language)}`} onClick={() => onRemove(entry)}><Trash2 size={15} /></button></div>)}</article> })}
    <button type="button" className="btn soft block" onClick={onAdd}><Plus size={18} />{t.dy_addPick}</button>
  </div>
}
