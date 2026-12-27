import { expect, test } from 'vitest'
import type { Entry } from '../../lib/types'
import { counted, stampOf } from './stamps'
import { flow, harvested, outcome, owed, streams, weigh, type Due } from './sums'

const entry = (day: string, more: Partial<Entry>): Entry => ({ id: day + JSON.stringify(more), day, kind: 'work', ...more })
const book = [
  entry('2026-12-01', { kind: 'income', amount: 1000, category: 'sale', crop: 'onion' }), entry('2026-12-02', { kind: 'expense', amount: 300, category: 'seed', crop: 'onion' }),
  entry('2026-12-03', { kind: 'expense', amount: 900, category: 'labour' }), entry('2025-01-01', { kind: 'expense', amount: 5, category: 'seed' }),
  entry('2026-12-05', { text: 'Watered the field' }), entry('2026-12-08', { text: 'Irrigate the field' }), entry('2026-12-08', { kind: 'harvest', crop: 'onion', qty: 250, unit: 'kg' }), entry('2026-11-08', { kind: 'harvest', crop: 'onion', qty: 3, unit: 'quintal' }),
]

test('the river adds up and a cost without income runs dry', () => {
  const { ins, outs, income, expense } = streams(book, '2026-01-01')
  expect([income, expense, outs[0].key]).toEqual([1000, 1200, 'labour'])
  const river = flow(ins, outs, 60)
  expect(river.left).toBe(-200)
  expect(river.leaving.map((one) => one.dry)).toEqual([false, true])
  expect(Math.round(river.leaving[0].after)).toBe(5)
  expect(streams(book, '2026-01-01', 'onion').expense).toBe(300)
})

test('cost of one quintal and what is left', () => {
  expect(outcome({ price: 1000, yield: 10, cost: 6000 })).toEqual({ income: 10000, profit: 4000, even: 600, share: 0.6 })
  expect(outcome({ price: 0, yield: 0, cost: 50 }).even).toBe(0)
  expect(harvested(book, 'onion')).toBe(5.5)
})

test('part payments lower a due and settled dues weigh nothing', () => {
  const dues: Due[] = [{ who: 'A', amount: 500, way: 'get', due: '2026-12-01', paid: [{ amount: 200, day: '2026-11-01' }] }, { who: 'B', amount: 90, way: 'give' }, { who: 'C', amount: 70, way: 'give', done: true }]
  expect(dues.map(owed)).toEqual([300, 90, 0])
  expect(weigh(dues, '2026-12-10')).toEqual({ get: 300, give: 90, late: 1 })
})

test('the diary counts only what was written', () => {
  expect(counted(book, '2026-12-10')).toEqual({ water: 2, spray: null, feed: null, top: { month: '2026-12', days: 2 } })
  expect(stampOf(entry('x', { text: 'Weed the field' }))?.id).toBe('weed')
  expect(stampOf(entry('x', { kind: 'expense', amount: 3, category: 'water' }))).toBeNull()
})
