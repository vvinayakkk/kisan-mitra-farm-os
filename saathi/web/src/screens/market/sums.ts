import { addDays, gap } from '../../lib/format'
import type { PricePoint, Quote, Ticker } from '../../lib/types'

export interface Load { qty: number; perKm: number; trips: number; back: boolean; cut: number; extra: number }

export const middle = (values: number[]) => {
  const row = [...values].sort((a, b) => a - b)
  const at = row.length >> 1
  return row.length === 0 ? 0 : row.length % 2 ? row[at] : (row[at - 1] + row[at]) / 2
}

/** What stays with the farmer after the vehicle, the agent's commission and other costs. */
export function inHand(modal: number, km: number, load: Load) {
  const sale = modal * load.qty
  const truck = km * load.perKm * load.trips * (load.back ? 2 : 1)
  const cut = (sale * load.cut) / 100
  return { sale, truck, cut, extra: load.extra, hand: sale - truck - cut - load.extra }
}

export type Ranked = Quote & { sum: ReturnType<typeof inHand> }
/** Most money first. Odd prices, and prices over two days older than the middle mandi's, never win. */
export const rank = (quotes: Quote[], load: Load): Ranked[] => {
  const days = quotes.flatMap((row) => row.day ?? []).sort()
  const usual = days[Math.floor(days.length / 2)]
  const weak = (row: Quote) => Boolean(row.odd) || Boolean(usual && row.day && gap(row.day, usual) > 2)
  return quotes.map((row) => ({ ...row, odd: weak(row), sum: inHand(row.modal, row.km ?? 0, load) })).sort((a, b) => Number(a.odd) - Number(b.odd) || b.sum.hand - a.sum.hand)
}

/** The usual price around a day, or null when the records do not reach it. */
export function around(history: PricePoint[], day: string, width = 5): number | null {
  const found = history.filter((point) => Math.abs(gap(day, point.day)) <= width).map((point) => point.modal)
  return found.length ? Math.round(middle(found)) : null
}

export function pastMove(history: PricePoint[], today: string, weeks: number) {
  const fromDay = addDays(today, -365)
  const toDay = addDays(fromDay, weeks * 7)
  const from = around(history, fromDay)
  const to = around(history, toDay)
  return from && to ? { fromDay, toDay, from, to, percent: Math.round(1000 * (to / from - 1)) / 10 } : null
}

/** Price needed after waiting so that the farmer ends with the same money as selling today. */
export function holding(qty: number, now: number, weeks: number, store: number, spoil: number) {
  const months = (weeks * 7) / 30
  const left = qty * Math.max(0.05, 1 - (spoil * months) / 100)
  const cost = qty * store * months
  return { left, cost, even: Math.ceil((qty * now + cost) / left) }
}

export function byMonth(history: PricePoint[]) {
  const last = history.at(-1)?.day
  if (!last) return []
  const since = addDays(last, -364)
  const groups = new Map<number, number[]>()
  history.filter((point) => point.day >= since).forEach((point) => { const month = Number(point.day.slice(5, 7)); groups.set(month, [...(groups.get(month) ?? []), point.modal]) })
  return [...groups].filter(([, prices]) => prices.length >= 5).map(([month, prices]) => ({ month, price: Math.round(middle(prices)), days: prices.length })).sort((a, b) => a.month - b.month)
}

/** How each line moved in percent from its own price on the first shared day. */
export function moves(lines: PricePoint[][], days: number) {
  if (!lines.length || lines.some((line) => line.length < 2)) return null
  const end = lines.map((line) => line.at(-1)!.day).sort()[0]
  const start = [addDays(end, -days), ...lines.map((line) => line[0].day)].sort().at(-1)!
  const total = gap(start, end)
  if (total < 7) return null
  return { start, end, total, rows: lines.map((line) => {
    let at = 0
    const prices = Array.from({ length: total + 1 }, (_, i) => { const day = addDays(start, i); while (line[at + 1] && line[at + 1].day <= day) at += 1; return line[at].modal })
    return prices.map((price) => ({ price, move: 100 * (price / prices[0] - 1) }))
  }) }
}

export const weekOf = (row: Ticker) => row.near?.week ?? row.week
export const priceOf = (row: Ticker) => row.near?.modal ?? row.price
