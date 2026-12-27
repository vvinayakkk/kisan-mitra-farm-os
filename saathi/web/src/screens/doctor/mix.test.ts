import { describe, expect, it } from 'vitest'
import { rank, type Problem } from './looks'
import { mixFor } from './mix'

describe('spray tank', () => {
  it('does the sums for an amount per litre', () => {
    expect(mixFor({ way: 'litre', amount: 2, water: 200, tank: 16, acres: 1 })).toEqual({ water: 200, tanks: 13, full: 12, each: 32, last: 8, lastAmount: 16, total: 400 })
  })
  it('does the sums for an amount per acre', () => {
    const mix = mixFor({ way: 'acre', amount: 300, water: 150, tank: 15, acres: 2 })!
    expect([mix.tanks, mix.each, mix.total, mix.last]).toEqual([20, 30, 600, 0])
  })
  it('puts only the needed water in a small job', () => expect(mixFor({ way: 'litre', amount: 2, water: 100, tank: 16, acres: 0.1 })).toMatchObject({ tanks: 1, each: 20, last: 10 }))
  it('stays silent until the label numbers are there', () => expect(mixFor({ way: 'litre', amount: 0, water: 200, tank: 16, acres: 1 })).toBeNull())
})

describe('sign finder', () => {
  const make = (id: string, marks: Problem['marks']) => ({ id, marks, symptoms: ['a', 'b'] }) as unknown as Problem
  it('puts the same part before the same look elsewhere', () => {
    const list = rank([make('far', [{ part: 'root', look: 'spots', sign: 0 }]), make('near', [{ part: 'under', look: 'spots', sign: 0 }]), make('same', [{ part: 'leaf', look: 'spots', sign: 1 }]), make('none', [{ part: 'leaf', look: 'holes', sign: 0 }])], [{ part: 'leaf', look: 'spots' }])
    expect(list.map((hit) => hit.problem.id)).toEqual(['same', 'near', 'far'])
    expect(list[0].signs).toEqual([1])
  })
})
