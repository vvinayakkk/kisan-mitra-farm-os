import { Check, X } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { useApp } from '../../state'
import { paperKey, type Fit } from './fit'
import type { Held } from './Papers'
import { Fruit } from './Tree'

export function Compare({ rows, pair, set, held, onClose, onOpen }: { rows: Fit[]; pair: string[] | null; set: (pair: string[]) => void; held: Held; onClose: () => void; onOpen: (row: Fit) => void }) {
  const { t, tr } = useApp()
  const two = pair?.map((id) => rows.find((row) => row.plan.id === id)).filter((row): row is Fit => Boolean(row)) ?? []
  const cells = (cell: (row: Fit) => React.ReactNode) => <tr>{two.map((row, i) => <td key={`${row.plan.id}${i}`}>{cell(row)}</td>)}</tr>
  const part = (title: string, cell: (row: Fit) => React.ReactNode) => <><tr><th scope="col" colSpan={2}>{title}</th></tr>{cells(cell)}</>
  return <Sheet open={Boolean(pair)} onClose={onClose} label={t.sc_compareTitle}><h2 className="subtitle">{t.sc_compareTitle}</h2>
    <div className="sc-pick">{[0, 1].map((side) => <label key={side} className="input"><span>{side ? t.sc_second : t.sc_first}</span><select value={pair?.[side] ?? ''} onChange={(event) => set(side ? [pair![0], event.target.value] : [event.target.value, pair![1]])}>{rows.map((row) => <option key={row.plan.id} value={row.plan.id}>{tr(row.plan.name)}</option>)}</select></label>)}</div>
    {two.length === 2 && <table className="sc-versus"><tbody>
      {part(t.sc_forMe, (row) => <span className="sc-fitcell"><Fruit state={row.state} size={24} />{row.state === 'ripe' ? t.sc_ripe : row.state === 'green' ? t.sc_green : t.sc_grey}</span>)}
      {part(t.sc_get, (row) => <><b>{tr(row.plan.amount)}</b><p>{tr(row.plan.benefit)}</p></>)}
      {part(t.papers, (row) => <ul>{row.plan.documents.map((name) => <li key={name}>{held[paperKey(name)] === 'have' ? <Check size={13} /> : <X size={13} />}{tr(name)}</li>)}</ul>)}
      {part(t.howApply, (row) => <ol>{row.plan.steps.map((step) => <li key={step}>{tr(step)}</li>)}</ol>)}
      {cells((row) => <button type="button" className="btn sm block" onClick={() => onOpen(row)}>{t.sc_open}</button>)}
    </tbody></table>}
  </Sheet>
}
