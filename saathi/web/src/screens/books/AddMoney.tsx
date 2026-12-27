import { Delete } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CropSelect } from '../../components/Kit'
import { Glyph } from '../../components/Glyph'
import { Sheet } from '../../components/Sheet'
import { Field } from '../../components/Ui'
import { CATEGORY_ART } from '../../lib/art'
import { rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Entry } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { WhenPick } from './keep'

export const SPEND = ['seed', 'fertiliser', 'pesticide', 'labour', 'diesel', 'machine', 'water', 'transport', 'other']
const NOTES = [500, 200, 100, 50, 20, 10]
export type Money = Pick<Entry, 'kind' | 'amount' | 'category' | 'crop' | 'text' | 'day'>

/** An amount built by laying notes, or typed. */
export function CoinPad({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const { t } = useApp()
  const [laid, setLaid] = useState<number[]>([])
  const lay = (note: number) => { haptic.tap(); setLaid([...laid, note]); onChange(String(Math.min(999999999, (Number(value) || 0) + note))) }
  const back = () => { haptic.tap(); const note = laid.at(-1); setLaid(laid.slice(0, -1)); onChange(note ? String(Math.max(0, Number(value) - note) || '') : value.slice(0, -1)) }
  return <div className="mn-pad"><label className="bk-big"><i>₹</i><input inputMode="numeric" aria-label={label} placeholder="0" value={value} onChange={(event) => { setLaid([]); onChange(event.target.value.replace(/\D/g, '').slice(0, 9)) }} /><button type="button" className="icon-btn" aria-label={t.mn_back} disabled={!value} onClick={back}><Delete size={21} /></button></label>
    <div className="mn-notes">{NOTES.map((note) => { const n = laid.filter((one) => one === note).length; return <button type="button" key={note} className={note < 50 ? 'coin' : ''} aria-label={fmt(t.mn_addNote, { a: rupee(note) })} onClick={() => lay(note)}><span>₹{note}</span>{n > 0 && <i key={n}>×{n}</i>}</button> })}</div></div>
}

export function AddMoney({ start, onClose, onSave }: { start: (Partial<Entry> & { kind: 'expense' | 'income' }) | null; onClose: () => void; onSave: (money: Money, old?: string) => void }) {
  const { t, home, crops } = useApp()
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('seed')
  const [crop, setCrop] = useState('')
  const [day, setDay] = useState(todayIso())
  const [text, setText] = useState('')
  useEffect(() => { if (start) { setAmount(start.amount ? String(start.amount) : ''); setCategory(start.category || (start.kind === 'income' ? 'sale' : 'seed')); setCrop(start.crop ?? ''); setDay(start.day ?? todayIso()); setText(start.text ?? '') } }, [start])
  if (!start) return null
  const list = start.kind === 'income' ? ['sale', 'other'] : SPEND
  return <Sheet open onClose={onClose} label={start.kind === 'income' ? t.addIncome : t.addExpense}><div className="stack">
    <h2 className="subtitle">{start.id ? t.mn_editTitle : start.kind === 'income' ? t.addIncome : t.addExpense}</h2>
    <CoinPad key={start.id ?? start.kind} value={amount} onChange={setAmount} label={t.amount} />
    <div className={`cats ${list.length < 3 ? 'mn-few' : ''}`}>{[...new Set([...list, ...(start.category ? [start.category] : [])])].map((name) => <button type="button" key={name} className={category === name ? 'on' : ''} aria-pressed={category === name} onClick={() => setCategory(name)}><Glyph of={CATEGORY_ART[name] ?? 'coins'} /><small>{t[`cat_${name}` as 'cat_seed'] ?? name}</small></button>)}</div>
    <CropSelect value={crop} onChange={setCrop} own={[...new Set([...(home?.crops.map((row) => row.crop) ?? []), ...(home?.profile.crops ?? [])])]} all={crops.map((item) => item.id)} />
    <WhenPick label={t.day} value={day} onChange={setDay} steps={[0, 1, 2]} past />
    <Field label={t.note}><input value={text} maxLength={120} placeholder={start.kind === 'income' ? t.mn_noteIn : t.mn_noteOut} onChange={(event) => setText(event.target.value)} /></Field>
    <button type="button" className="btn block" disabled={!Number(amount) || !day} onClick={() => { onSave({ kind: start.kind, amount: Number(amount), category, crop: crop || undefined, text: text.trim(), day }, start.id); onClose() }}>{t.save}</button>
  </div></Sheet>
}
