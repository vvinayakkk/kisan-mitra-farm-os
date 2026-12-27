import { Check } from 'lucide-react'
import { useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Sheet } from '../../components/Sheet'
import { CATEGORY_ART } from '../../lib/art'
import { rupee, short } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { CoinPad, SPEND } from './AddMoney'
import { useQuick } from './keep'
import type { Stream } from './sums'

/** One clay pot for each kind of cost. It fills as money is spent and spills when the limit is crossed. */
export function Budget({ outs, onSpend }: { outs: Stream[]; onSpend: (category: string) => void }) {
  const { t } = useApp()
  const { map, put } = useQuick<{ limit: number }>('budget')
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState('')
  const spent = (name: string) => outs.find((one) => one.key === name)?.amount ?? 0
  const text = (name: string) => t[`cat_${name}` as 'cat_seed'] ?? name
  const set = SPEND.filter((name) => map.get(name)?.limit)
  const total = set.reduce((sum, name) => sum + map.get(name)!.limit, 0)
  const used = set.reduce((sum, name) => sum + spent(name), 0)
  return <div className="mn-budget"><p className="body">{total ? fmt(t.mn_budgetSum, { a: rupee(used), b: rupee(total) }) : t.mn_budgetIntro}</p>
    <div className="mn-pots">{SPEND.map((name) => { const top = map.get(name)?.limit ?? 0; const part = top ? spent(name) / top : 0; const y = 92 - Math.min(1, part) * 66
      return <button type="button" key={name} className={part > 1 ? 'over' : ''} aria-label={`${text(name)}: ${rupee(spent(name))}${top ? ` / ${rupee(top)}` : `, ${t.mn_setLimit}`}`} onClick={() => { setOpen(name); setLimit(top ? String(top) : '') }}>
        <svg viewBox="0 0 100 104" aria-hidden><clipPath id={`pot-${name}`}><path d="M34 22C16 34 8 52 14 72 20 90 34 96 50 96S80 90 86 72C92 52 84 34 66 22Z" /></clipPath><path className="pot" d="M34 22C16 34 8 52 14 72 20 90 34 96 50 96S80 90 86 72C92 52 84 34 66 22Z" />{top > 0 && <g clipPath={`url(#pot-${name})`}><path className="fill" d={`M0 ${y}q12.500 -6 25 0t25 0 25 0 25 0V104H0Z`} /></g>}<path className={`rim ${top ? '' : 'unset'}`} d="M34 22C16 34 8 52 14 72 20 90 34 96 50 96S80 90 86 72C92 52 84 34 66 22ZM30 14h40v8H30Z" />{part > 1 && <path className="spill" d="M72 18c12 2 14 10 13 18M28 18c-10 2 -13 8 -12 15" />}</svg>
        <span className="mn-pot-icon"><Icon name={CATEGORY_ART[name]} size={20} /></span><small>{text(name)}</small><b>{short(spent(name))}{top > 0 && <em> / {short(top)}</em>}</b>{!top && <u>{t.mn_setLimit}</u>}</button> })}</div>
    <Sheet open={Boolean(open)} onClose={() => setOpen(null)} label={open ? text(open) : ''}>{open && <div className="stack"><h2 className="subtitle">{text(open)}</h2><p className="body">{fmt(t.mn_limitBody, { a: rupee(spent(open)) })}</p><CoinPad value={limit} onChange={setLimit} label={t.mn_limit} />
      <div className="mn-steps">{[1000, 5000, 10000].map((n) => <button type="button" key={n} onClick={() => setLimit(String((Number(limit) || 0) + n))}>+{rupee(n)}</button>)}</div>
      <button type="button" className="btn block" onClick={() => { put(open, Number(limit) ? { limit: Number(limit) } : null); setOpen(null) }}><Check size={17} />{t.save}</button>
      <button type="button" className="btn ghost block" onClick={() => { const name = open; setOpen(null); onSpend(name) }}>{t.addExpense}</button></div>}</Sheet>
  </div>
}
