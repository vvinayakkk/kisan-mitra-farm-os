import { expect, test } from 'vitest'
import { addDays } from '../../lib/format'
import type { Quote } from '../../lib/types'
import { byMonth, holding, inHand, moves, pastMove, rank } from './sums'

const load = { qty: 10, perKm: 20, trips: 1, back: false, cut: 5, extra: 100 }
const line = Array.from({ length: 400 }, (_, i) => ({ day: addDays('2025-11-23', i), min: 1, max: 1, modal: 1000 + i }))

test('money in hand takes off vehicle, commission and other costs', () => {
  expect(inHand(2000, 50, load)).toMatchObject({ sale: 20000, truck: 1000, cut: 1000, hand: 17900 })
  expect(inHand(2000, 50, { ...load, back: true, trips: 2 }).truck).toBe(4000)
})

test('odd prices never win', () => {
  const rows = [{ market_id: 1, modal: 9000, km: 5, odd: true }, { market_id: 2, modal: 2000, km: 90 }, { market_id: 3, modal: 1900, km: 5 }] as Quote[]
  expect(rank(rows, load).map((row) => row.market_id)).toEqual([3, 2, 1])
})

test('an old price never wins', () => {
  const rows = [{ market_id: 1, modal: 2500, km: 5, day: '2026-12-18' }, { market_id: 2, modal: 1700, km: 5, day: '2026-12-23' }] as Quote[]
  expect(rank(rows, load)[0].market_id).toBe(2)
  const early = [...[3, 4, 5].map((market_id) => ({ market_id, modal: 1600, km: 5, day: '2026-12-23' })), { market_id: 6, modal: 1300, km: 5, day: '2026-12-27' }] as Quote[]
  expect(rank([...rows, ...early], load)[0].market_id).toBe(2)
})

test('break even price covers storage and loss', () => {
  const plan = holding(10, 1000, 30 / 7, 20, 10)
  expect(plan.left).toBeCloseTo(9)
  expect(plan.even).toBe(Math.ceil(10200 / 9))
})

test('past move reads the same weeks last year', () => {
  expect(pastMove(line, '2026-12-28', 4)).toMatchObject({ from: 1035, to: 1063 })
  expect(pastMove(line.slice(-100), '2026-12-28', 4)).toBeNull()
})

test('months and race lines', () => {
  expect(byMonth(line)).toHaveLength(12)
  const race = moves([line, line.slice(-60)], 90)!
  expect(race.total).toBe(59)
  expect(race.rows[0][0].move).toBe(0)
})
