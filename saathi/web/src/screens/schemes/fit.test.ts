import { expect, test } from 'vitest'
import { fit, judge, nextQuestions, paperKey, share, yearly, type Plan } from './fit'

const plan = (id: string, asks: string[], cash: Plan['cash'] = null) => ({ id, asks, cash, eligibility: asks.map(String) }) as unknown as Plan

test('an answer settles only the lines it belongs to', () => {
  expect(judge('owner|tenant', { owner: false })).toBe('ask')
  expect(judge('owner|tenant', { owner: false, tenant: true })).toBe('yes')
  expect(judge('owner&!tax', { owner: true, tax: true })).toBe('no')
  expect(judge('owner&!tax', { owner: true })).toBe('ask')
  expect([judge('', {}), judge('?', {}), judge('!tax', { tax: false })]).toEqual(['open', 'office', 'yes'])
})

test('schemes ripen and the most useful question comes first', () => {
  const rows = [plan('a', ['owner', '!tax']), plan('b', ['owner']), plan('c', ['?'])]
  expect(rows.map((row) => fit(row, {}).state)).toEqual(['green', 'green', 'ripe'])
  expect(nextQuestions(rows.map((row) => fit(row, {})))[0]).toBe('owner')
  expect(fit(rows[0], { owner: false }).state).toBe('grey')
})

test('yearly cash never counts one payment twice', () => {
  const rows = [plan('pm-kisan', [''], { amount: 6000, per: 'farm' }), plan('ap', [''], { amount: 20000, per: 'farm', includes: 'pm-kisan' }), plan('n', [''], { amount: 4000, per: 'acre', most_acres: 1 })]
  expect(yearly(rows.map((row) => fit(row, {})), 3).total).toBe(24000)
})

test('subsidy shares and papers are read from the words', () => {
  expect(share('45-55% subsidy')).toEqual({ low: 45, high: 55, most: undefined })
  expect(share('80% up to ₹8 lakh')?.most).toBe(800000)
  expect([share('4% with timely repayment'), share('Premium from 1.5%'), share('3% off on loans to ₹2 crore'), share('')]).toEqual([null, null, null, null])
  expect(['Aadhaar card', 'Land or lease papers', 'Bank passbook first page', 'Bank statements'].map(paperKey)).toEqual(['aadhaar', 'land', 'bank', 'statements'])
})
