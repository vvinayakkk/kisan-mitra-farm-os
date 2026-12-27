import { expect, test } from 'vitest'
import en from '../../locales/en.json'
import { dried, emiOf, pit, TOOLS, UNITS, type Setting } from './defs'

const setting = { t: en, price: 1000, mandi: 900, acres: 2, round: 300, server: null } as unknown as Setting

test('drying keeps the dry part', () => expect(dried(1000, 20, 12) * 0.88).toBeCloseTo(800))
test('a pit without slope is a box', () => expect(pit(10, 5, 2, 0)).toBeCloseTo(100))
test('a sloped pit follows the exact volume', () => expect(pit(10, 10, 2, 1)).toBeCloseTo((2 / 3) * (100 + 36 + 60)))
test('instalments at no interest are equal parts', () => expect(emiOf(1200, 0, 12)).toBe(100))
test('instalments pay the loan back exactly', () => {
  let owed = 100000
  for (let i = 0; i < 12; i += 1) owed = owed * (1 + 7 / 1200) - emiOf(100000, 7, 12)
  expect(owed).toBeCloseTo(0, 4)
})
test('one acre is 40 guntha, 8 kanal and 100 cent', () => {
  const size = Object.fromEntries(UNITS)
  expect([1 / size.unit_guntha, 1 / size.tl_u_kanal, 1 / size.unit_cent].map(Math.round)).toEqual([40, 8, 100])
})
test('every tool answers with its starting numbers and has its words', () => {
  for (const tool of TOOLS) {
    const values = Object.fromEntries(tool.inputs.map((input) => [input.key, input.start(setting)]))
    const answer = tool.work(values, setting)
    expect(`${tool.id} ${answer.main} ${answer.lines.flat().join(' ')}`).not.toMatch(/NaN|undefined|Infinity/)
    expect(en).toHaveProperty(`tl_${tool.id}`)
    expect(en).toHaveProperty(`tl_d_${tool.id}`)
  }
})
