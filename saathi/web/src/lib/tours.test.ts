import { expect, test } from 'vitest'
import en from '../locales/en.json'
import { TOURED, tourOf } from './tours'

test('every page can explain itself with words that exist', () => {
  expect(TOURED).toHaveLength(23)
  for (const page of TOURED) for (const step of tourOf(page, en, '')) expect(step.body, page).toBeTruthy()
})
