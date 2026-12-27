import { useMemo, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { Section } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { monthShort, monthText, rupee, short, todayIso } from '../../lib/format'
import type { Entry } from '../../lib/types'
import { useApp } from '../../state'
import { moveMonth } from './MonthPage'
import { EntryLine } from './Story'
import { streams } from './sums'

export function Months({ entries, onEdit, onRemove, onCrop }: { entries: Entry[]; onEdit: (entry: Entry) => void; onRemove: (entry: Entry) => void; onCrop: (crop: string) => void }) {
  const { t, language, cropName } = useApp()
  const now = todayIso().slice(0, 7)
  const [at, setAt] = useState(now)
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => moveMonth(now, i - 11)).map((month) => ({ month, ...streams(entries.filter((entry) => entry.day.startsWith(month)), '') })), [entries])
  const shown = months.slice(Math.min(6, Math.max(0, months.findIndex((row) => row.rows.length))))
  const top = Math.max(1, ...months.flatMap((row) => [row.income, row.expense]))
  const picked = months.find((row) => row.month === at)!
  const crops = useMemo(() => [...new Set(entries.filter((entry) => entry.amount).map((entry) => entry.crop ?? ''))].map((crop) => ({ crop, ...streams(entries.filter((entry) => (entry.crop ?? '') === crop), `${moveMonth(now, -11)}-01`) })).filter((row) => row.rows.length).sort((a, b) => b.income - b.expense - (a.income - a.expense)), [entries])
  const most = Math.max(1, ...crops.flatMap((row) => [row.income, row.expense]))
  return <div className="mn-months"><div className="card"><div className="mn-bars" role="group" aria-label={t.monthWise}>{shown.map((row) => <button type="button" key={row.month} aria-pressed={row.month === at} className={row.month === at ? 'on' : ''} aria-label={`${monthText(row.month, language)}: ${t.income} ${rupee(row.income)}, ${t.expense} ${rupee(row.expense)}`} onClick={() => setAt(row.month)}><span><i className="in" style={{ height: `${(100 * row.income) / top}%` }} /><i className="out" style={{ height: `${(100 * row.expense) / top}%` }} /></span><small>{monthShort(Number(row.month.slice(5)), language)}</small></button>)}</div>
    <div className="mn-month"><b>{monthText(at, language)}</b><span><i className="in" />{t.income} {short(picked.income)}</span><span><i className="out" />{t.expense} {short(picked.expense)}</span></div>
    {picked.rows.map((entry) => <EntryLine key={entry.id} entry={entry} onOpen={onEdit} onRemove={onRemove} />)}{!picked.rows.length && <p className="small">{t.mn_noneMonth}</p>}</div>
    {crops.length > 0 && <Section title={t.cropWise}>{crops.map((row) => <button type="button" className="mn-crop" key={row.crop} onClick={() => onCrop(row.crop)} aria-label={`${cropName(row.crop) || t.noCropChosen}: ${rupee(row.income - row.expense)}`}><Glyph of={cropArt(row.crop)} size={38} /><span className="grow"><span className="row between"><b>{cropName(row.crop) || t.noCropChosen}</b><b className={`fc-amount ${row.income < row.expense ? 'expense' : 'income'}`}>{short(row.income - row.expense)}</b></span><i className="in" style={{ width: `${(100 * row.income) / most}%` }} /><i className="out" style={{ width: `${(100 * row.expense) / most}%` }} /></span></button>)}</Section>}
  </div>
}
