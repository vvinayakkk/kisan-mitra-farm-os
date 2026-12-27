import type { Entry } from '../../lib/types'
import { gap } from '../../lib/format'

export interface Stream { key: string; amount: number; entries: Entry[] }

const group = (rows: Entry[], key: (entry: Entry) => string): Stream[] => {
  const map = new Map<string, Stream>()
  rows.forEach((entry) => { const name = key(entry); const one = map.get(name) ?? { key: name, amount: 0, entries: [] }; one.amount += entry.amount ?? 0; one.entries.push(entry); map.set(name, one) })
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

/** Money in by crop (or its own name) and money out by category, biggest first. */
export function streams(entries: Entry[], since: string, crop = ''): { ins: Stream[]; outs: Stream[]; income: number; expense: number; rows: Entry[] } {
  const rows = entries.filter((entry) => entry.amount && entry.day >= since && (!crop || entry.crop === crop))
  const ins = group(rows.filter((entry) => entry.kind === 'income'), (entry) => entry.crop || entry.category || 'other')
  const outs = group(rows.filter((entry) => entry.kind !== 'income'), (entry) => entry.category || 'other')
  const sum = (list: Stream[]) => list.reduce((total, one) => total + one.amount, 0)
  return { ins, outs, income: sum(ins), expense: sum(outs), rows }
}

/** The river's width after each stream joins or leaves. `dry` is the part of a cost that no income covers. */
export function flow(ins: Stream[], outs: Stream[], full: number) {
  const income = ins.reduce((total, one) => total + one.amount, 0)
  const expense = outs.reduce((total, one) => total + one.amount, 0)
  const scale = full / Math.max(income, expense, 1)
  let level = 0
  const joining = ins.map((one) => { level += one.amount; return { ...one, wide: one.amount * scale, after: level * scale } })
  const leaving = outs.map((one) => { const dry = Math.max(0, one.amount - level); level = Math.max(0, level - one.amount); return { ...one, wide: one.amount * scale, dry: dry > 0, after: level * scale } })
  return { joining, leaving, left: income - expense }
}

export const quintals = (qty = 0, unit = 'quintal') => (unit === 'quintal' ? qty : unit === 'kg' ? qty / 100 : null)

export function harvested(entries: Entry[], crop: string, since = ''): number {
  return entries.filter((entry) => entry.kind === 'harvest' && entry.crop === crop && entry.day >= since).reduce((sum, entry) => sum + (quintals(entry.qty, entry.unit) ?? 0), 0)
}

export interface Plan { price: number; yield: number; cost: number }
export function outcome({ price, yield: crop, cost }: Plan) {
  const even = crop > 0 ? cost / crop : 0
  return { income: price * crop, profit: price * crop - cost, even, share: price > 0 ? even / price : 0 }
}

export interface Due { who: string; amount: number; way: 'get' | 'give'; due?: string; note?: string; paid?: { amount: number; day: string }[]; done?: boolean }
export const owed = (due: Due) => (due.done ? 0 : Math.max(0, due.amount - (due.paid ?? []).reduce((sum, part) => sum + part.amount, 0)))
export function weigh(dues: Due[], today: string) {
  const sum = (way: Due['way']) => dues.filter((due) => due.way === way).reduce((total, due) => total + owed(due), 0)
  return { get: sum('get'), give: sum('give'), late: dues.filter((due) => owed(due) > 0 && due.due && gap(today, due.due) < 0).length }
}
