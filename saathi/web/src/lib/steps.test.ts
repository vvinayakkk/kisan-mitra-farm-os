import { expect, test } from 'vitest'
import type { Place } from '../state'
import { climb } from './steps'

const run = (...places: Place[]) => places.reduce(climb, [{ route: 'home' }] as Place[]).map((place) => [place.route, place.crop, place.view].filter(Boolean).join(':'))

test('pages stack in the order they were opened', () => expect(run({ route: 'market' }, { route: 'price', crop: 'onion' })).toEqual(['home', 'market', 'price:onion']))
test('going round never makes a circle', () => expect(run({ route: 'market' }, { route: 'doctor' }, { route: 'market' }, { route: 'doctor' }, { route: 'market' })).toEqual(['home', 'market']))
test('a tab changes the page in place', () => expect(run({ route: 'money' }, { route: 'money', view: 'dues' })).toEqual(['home', 'money:dues']))
test('an open form sits above the list of forms', () => expect(run({ route: 'forms' }, { route: 'forms', view: 'pm_kisan' })).toEqual(['home', 'forms', 'forms:pm_kisan']))
test('home clears everything', () => expect(run({ route: 'market' }, { route: 'home' })).toEqual(['home']))
