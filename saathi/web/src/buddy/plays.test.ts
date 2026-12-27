import { expect, it } from 'vitest'
import en from '../locales/en.json'
import { GROUPS, PLAYS } from './plays'

it('shows and names every move once', () => {
  const shown = Object.values(GROUPS).flat()
  expect([...shown].sort()).toEqual(Object.keys(PLAYS).sort())
  expect(shown.filter((id) => !(`play_${id}` in en))).toEqual([])
})
