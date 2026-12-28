import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let steps: { sheet?: number; place?: string }[]
let at: number
let sheet: typeof import('./sheetBack')
let left: number
const go = (n: number) => { at += n; if (!sheet.closedSheet()) left += 1 }

beforeEach(async () => {
  vi.useFakeTimers()
  steps = [{ place: 'home' }, { place: 'schemes' }]
  at = 1
  left = 0
  vi.stubGlobal('window', { setTimeout, clearTimeout })
  vi.stubGlobal('history', { get state() { return steps[at] }, pushState: (state: object) => { steps = [...steps.slice(0, at + 1), state]; at += 1 }, go })
  vi.resetModules()
  sheet = await import('./sheetBack')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

test('back closes the sheet and keeps the page', () => {
  const close = vi.fn()
  sheet.holdBack(close)
  vi.runAllTimers()
  go(-1)
  expect(close).toHaveBeenCalledOnce()
  expect([at, left]).toEqual([1, 0])
  go(-1)
  expect(left).toBe(1)
})

test('closing by hand leaves no extra step', () => {
  const release = sheet.holdBack(vi.fn())
  vi.runAllTimers()
  release()
  vi.runAllTimers()
  expect([at, left]).toEqual([1, 0])
})

test('one sheet replacing another keeps one step', () => {
  const release = sheet.holdBack(vi.fn())
  vi.runAllTimers()
  release()
  const second = vi.fn()
  sheet.holdBack(second)
  vi.runAllTimers()
  expect(at).toBe(2)
  go(-1)
  expect(second).toHaveBeenCalledOnce()
})

test('each page back is one step, and going home drops them all', () => {
  sheet.holdPages(2)
  vi.runAllTimers()
  expect(at).toBe(3)
  sheet.holdPages(0)
  vi.runAllTimers()
  expect([at, left]).toEqual([1, 0])
})

test('a page opened from a sheet leaves only its own step', () => {
  const release = sheet.holdBack(vi.fn())
  vi.runAllTimers()
  release()
  sheet.holdPages(1)
  vi.runAllTimers()
  expect([at, left, steps[at]]).toEqual([2, 0, { step: 1 }])
})
