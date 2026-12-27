import { expect, it } from 'vitest'
import { fitSize } from './fitWords'

it('shrinks a label only as far as it stays readable', () => {
  expect(fitSize(12, 80, 80)).toBe(12)
  expect(fitSize(12, 100, 90)).toBe(10.8)
  expect(fitSize(12, 300, 80)).toBe(9.5)
  expect(fitSize(12, 50, 0)).toBe(12)
})
