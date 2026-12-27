import { Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { Icon } from '../../components/Glyph'
import { CATEGORY_ART } from '../../lib/art'
import { dayLong, rupee } from '../../lib/format'
import type { Entry } from '../../lib/types'
import { useApp } from '../../state'
import { stampOf } from './stamps'

export function useLines() {
  const { t, tr, cropName } = useApp()
  const unit = (name?: string) => t[`dy_u_${name}` as 'dy_u_kg'] ?? tr(name)
  const title = (entry: Entry) => {
    if (entry.amount) return t[`cat_${entry.category}` as 'cat_seed'] ?? tr(entry.category)
    if (entry.kind === 'harvest') return `${cropName(entry.crop)} · ${entry.qty} ${unit(entry.unit)}`
    const stamp = stampOf(entry)
    return stamp && stamp.did === entry.text ? t[`dy_d_${stamp.id}` as 'dy_d_water'] : tr(entry.text)
  }
  const note = (entry: Entry) => [entry.crop && entry.kind !== 'harvest' && cropName(entry.crop), entry.amount && entry.text].filter(Boolean).join(' · ')
  return { title, note, unit }
}

export function EntryPic({ entry }: { entry: Entry }) {
  const stamp = stampOf(entry)
  return <span className={`dy-pic ${entry.kind}`}>{entry.amount ? <Icon name={CATEGORY_ART[entry.category ?? ''] ?? 'wallet'} size={19} /> : stamp ? <stamp.icon size={19} strokeWidth={1.8} /> : <Icon name={entry.kind === 'work' ? 'person' : 'file'} size={19} />}</span>
}

export function EntryLine({ entry, onRemove, onOpen }: { entry: Entry; onRemove: (entry: Entry) => void; onOpen?: (entry: Entry) => void }) {
  const { t } = useApp()
  const { title, note } = useLines()
  const text = <><EntryPic entry={entry} /><span className="grow"><b>{title(entry)}</b>{note(entry) && <small>{note(entry)}</small>}</span>{entry.amount ? <b className={`fc-amount ${entry.kind}`}>{entry.kind === 'income' ? '+' : '−'}{rupee(entry.amount)}</b> : null}</>
  return <div className="dy-line">{onOpen ? <button type="button" className="dy-open" aria-label={`${title(entry)}. ${t.edit}`} onClick={() => onOpen(entry)}>{text}</button> : <div className="dy-open">{text}</div>}<button type="button" className="icon-btn" aria-label={`${t.remove}: ${title(entry)}`} onClick={() => onRemove(entry)}><Trash2 size={16} /></button></div>
}

/** The field's story from newest to oldest along one growing vine. */
export function Story({ rows, onRemove, onDay }: { rows: Entry[]; onRemove: (entry: Entry) => void; onDay: (day: string) => void }) {
  const { language } = useApp()
  const days = useMemo(() => [...new Set(rows.map((entry) => entry.day))], [rows])
  return <div className="dy-story">{days.slice(0, 60).map((day) => <section key={day}><button type="button" className="dy-date" onClick={() => onDay(day)}>{dayLong(day, language)}</button>{rows.filter((entry) => entry.day === day).map((entry) => <EntryLine key={entry.id} entry={entry} onRemove={onRemove} />)}</section>)}</div>
}
