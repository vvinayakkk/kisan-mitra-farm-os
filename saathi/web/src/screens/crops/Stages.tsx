import { Check } from 'lucide-react'
import { addDays, dayText } from '../../lib/format'
import type { Json } from '../../lib/types'
import { useApp } from '../../state'

/** The stages of a crop as a plain list: what is over, what is on now and its work, what comes next. */
export function Stages({ stages, day, sown }: { stages: Json[]; day?: number; sown: string }) {
  const { tr, language } = useApp()
  let start = 0
  const rows = stages.map((stage) => { const from = start; start += stage.days; return { ...stage, from, to: start } as Json })
  const now = day === undefined ? 0 : Math.max(0, rows.findLastIndex((row) => day >= row.from))
  return <ol className="cr-stages">{rows.map((row, i) => <li key={i} className={day !== undefined && i < now ? 'past' : i === now ? 'now' : ''}>
    <details open={i === now}><summary><b>{tr(row.name)}</b><small>{dayText(addDays(sown, row.from), language)} – {dayText(addDays(sown, row.to), language)}</small></summary>
      <ul className="ticks">{row.work.map((work: string) => <li key={work}><Check size={14} /><span>{tr(work)}</span></li>)}</ul></details></li>)}</ol>
}
