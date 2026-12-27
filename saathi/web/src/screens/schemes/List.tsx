import { ChevronRight } from 'lucide-react'
import { useApp } from '../../state'
import type { Fit } from './fit'
import { Fruit } from './Tree'

export function SchemeRows({ rows, onOpen }: { rows: Fit[]; onOpen: (row: Fit) => void }) {
  const { t, tr } = useApp()
  return <div className="sc-rows">{rows.map((row) => <button type="button" key={row.plan.id} className={`sc-row ${row.state}`} onClick={() => onOpen(row)}>
    <Fruit state={row.state} size={34} /><span className="grow"><b>{tr(row.plan.name)}</b>{row.plan.amount && <em>{tr(row.plan.amount)}</em>}<small>{row.state === 'grey' ? t.sc_grey : row.state === 'green' ? t.sc_green : tr(row.plan.benefit)}</small></span><ChevronRight size={17} /></button>)}</div>
}
