import { expect, test } from 'vitest'
import { fitBoxes, hurtCells, leafCells, onDamage } from './leaf'

const size = 20
const leaf = (x: number, y: number) => x >= 5 && x < 15 && y >= 5 && y < 15
const spot = (x: number, y: number) => x >= 8 && x < 10 && y >= 8 && y < 10
const pixels = new Uint8ClampedArray(Array.from({ length: size * size }, (_, i) => {
  const [x, y] = [i % size, Math.floor(i / size)]
  return spot(x, y) ? [60, 50, 48, 255] : leaf(x, y) ? [70, 130, 50, 255] : [150, 148, 146, 255]
}).flat())
const cells = leafCells(pixels, size)
const box = (x: number, y: number, w: number, h: number) => ({ label: 'spot', x, y, w, h })

test('a brown spot inside the leaf is still leaf, the background is not', () => {
  expect(cells![9 * size + 9]).toBe(true)
  expect(cells![0]).toBe(false)
})
test('boxes stay on the leaf', () => {
  expect(fitBoxes([box(0, 0, 200, 200)], cells, size)).toEqual([])
  expect(fitBoxes([box(200, 300, 200, 200)], cells, size)).toEqual([box(250, 300, 150, 200)])
  expect(fitBoxes([box(400, 400, 100, 100)], cells, size)).toEqual([box(400, 400, 100, 100)])
})
test('a repeated box is shown once', () => {
  expect(fitBoxes([box(300, 300, 300, 300), box(400, 400, 100, 100), box(400, 400, 100, 100)], cells, size)).toEqual([box(400, 400, 100, 100)])
})
test('a box on healthy leaf goes, the one on the spot stays', () => {
  const hurt = hurtCells(pixels, size)
  const [good, wrong] = [box(400, 400, 100, 100), box(600, 600, 100, 100)]
  expect(onDamage([good, wrong], hurt, size)).toEqual([good])
  expect(onDamage([wrong], hurt, size)).toEqual([wrong])
})
