import { beforeEach, expect, test } from 'vitest'
import { clearTrail, note, pageBefore, readTrail, visit } from './trail'

beforeEach(clearTrail)
const rows = () => JSON.parse(readTrail()) as { kind: string; text: string; page: string; ago: number }[]

test('pages are kept in order and going back finds the page before', () => {
  visit({ route: 'home' }); visit({ route: 'market' }); visit({ route: 'price', crop: 'onion' })
  expect(rows().map((row) => row.text)).toEqual(['home', 'market', 'price onion'])
  expect(pageBefore()).toEqual({ route: 'market' })
  visit(pageBefore())
  expect(pageBefore()).toEqual({ route: 'home' })
  visit(pageBefore())
  expect(pageBefore()).toEqual({ route: 'home' })
})

test('only the latest marks are sent, with the page they happened on', () => {
  visit({ route: 'money' })
  for (let i = 0; i < 40; i += 1) note(`saved ${i}`)
  expect(rows()).toHaveLength(16)
  expect(rows().at(-1)).toMatchObject({ kind: 'said', text: 'saved 39', page: 'money', ago: 0 })
})
