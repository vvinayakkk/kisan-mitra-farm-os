import { afterEach, beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => {
  const kept: Record<string, string> = {}
  Object.defineProperties(kept, {
    getItem: { value: (key: string) => kept[key] ?? null },
    setItem: { value: (key: string, value: string) => { kept[key] = value } },
    removeItem: { value: (key: string) => { delete kept[key] } },
  })
  vi.stubGlobal('localStorage', kept)
})
afterEach(() => vi.unstubAllGlobals())

test('a new build drops saved pages once and keeps the sign-in', async () => {
  const { freshFor } = await import('./api')
  freshFor('one')
  localStorage.setItem('km.token', '"t"')
  localStorage.setItem('km.d./schemes', '{"rows":[]}')
  freshFor('one')
  expect(localStorage.getItem('km.d./schemes')).not.toBeNull()
  freshFor('two')
  expect(localStorage.getItem('km.d./schemes')).toBeNull()
  expect(localStorage.getItem('km.token')).toBe('"t"')
})
