import { Icon } from '../../components/Glyph'
import { CATEGORY_ART, cropArt } from '../../lib/art'
import { rupee } from '../../lib/format'
import { useApp } from '../../state'
import type { Stream } from './sums'

/** What came in, what went out and what is left, then where it went. */
export function Bars({ ins, outs, onPick, isCrop }: { ins: Stream[]; outs: Stream[]; onPick: (kind: 'income' | 'expense', stream: Stream) => void; isCrop: (id: string) => boolean }) {
  const { t, cropName } = useApp()
  const sum = (rows: Stream[]) => rows.reduce((all, row) => all + row.amount, 0)
  const [came, went] = [sum(ins), sum(outs)]
  const list = (kind: 'income' | 'expense', rows: Stream[], all: number) => rows.length > 0 && <div className={`mn-list ${kind}`}><b>{t[kind]}</b>{rows.map((row) => {
    const name = isCrop(row.key) ? cropName(row.key) : t[`cat_${row.key}` as 'cat_seed'] ?? row.key
    return <button type="button" key={row.key} onClick={() => onPick(kind, row)}><Icon name={isCrop(row.key) ? cropArt(row.key) : CATEGORY_ART[row.key] ?? 'wallet'} size={19} /><span className="grow"><span className="row between"><span>{name}</span><b>{rupee(row.amount)}</b></span><i><i style={{ width: `${Math.max(2, (100 * row.amount) / all)}%` }} /></i></span></button>
  })}</div>
  return <div className="card mn-bars-card">
    <div className="figures"><div className="figure"><b>{rupee(came)}</b><small>{t.income}</small></div><div className="figure"><b>{rupee(went)}</b><small>{t.expense}</small></div><div className={`figure ${came < went ? 'down' : 'up'}`}><b>{rupee(came - went)}</b><small>{came < went ? t.mn_short : t.mn_left}</small></div></div>
    {list('income', ins, came)}{list('expense', outs, went)}
  </div>
}
