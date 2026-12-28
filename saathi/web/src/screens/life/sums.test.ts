import { expect, test } from 'vitest'
import { clockOf, fairPart, mixOf } from './sums'

const cost = (load: number) => (load <= 15 ? 640 : load <= 40 ? 960 : 1440)

test('nobody pays more in a shared truck than alone', () => {
  expect(fairPart([10], cost)).toBe(640)
  expect(fairPart([10, 10], cost)).toBe(480)
  expect(fairPart([2, 14], cost)).toBe(640)
  expect(fairPart([14, 2], cost)).toBe(320)
})

test('a printed dose becomes the amount for the whole field', () => {
  expect(mixOf(400, 'acre', 2)).toEqual({ total: 800, pumps: 27, each: 29.6 })
  expect(mixOf(2, 'litre', 1).total).toBe(400)
  expect(mixOf(247, 'hectare', 1).total).toBe(100)
})

test('a walk longer than an hour shows hours', () => {
  expect(clockOf(75)).toBe('1:15')
  expect(clockOf(3725)).toBe('1:02:05')
})
