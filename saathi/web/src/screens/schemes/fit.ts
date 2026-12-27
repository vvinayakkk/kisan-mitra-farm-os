import type { Json, Scheme } from '../../lib/types'

export type Answers = Record<string, boolean>
export type Mark = 'yes' | 'no' | 'ask' | 'office' | 'open'
export type State = 'ripe' | 'green' | 'grey'
export interface Plan extends Scheme { asks: string[]; cash: { amount: number; per: 'farm' | 'acre'; most_acres?: number; includes?: string } | null }
export interface Fit { plan: Plan; marks: Mark[]; state: State; left: string[] }

const names = (ask: string) => ask.split(/[|&]/).map((name) => name.replace('!', '')).filter((name) => name && name !== '?')

export function judge(ask: string | undefined, answers: Answers): Mark {
  if (!ask) return ask === undefined ? 'office' : 'open'
  if (ask === '?') return 'office'
  const either = ask.includes('|')
  const parts = ask.split(/[|&]/).map((part) => {
    const value = answers[part.replace('!', '')]
    return value === undefined ? undefined : part.startsWith('!') ? !value : value
  })
  if (parts.includes(either)) return either ? 'yes' : 'no'
  return parts.includes(undefined) ? 'ask' : either ? 'no' : 'yes'
}

/** Ripe when every line that asks the farmer something is met, grey as soon as one is not. */
export function fit(plan: Plan, answers: Answers): Fit {
  const marks = plan.eligibility.map((_, i) => judge(plan.asks[i], answers))
  const left = [...new Set(plan.asks.filter((_, i) => marks[i] === 'ask').flatMap(names))].filter((name) => answers[name] === undefined)
  return { plan, marks, left, state: marks.includes('no') ? 'grey' : marks.includes('ask') ? 'green' : 'ripe' }
}

/** The open question that would settle the most schemes comes first. */
export function nextQuestions(fits: Fit[]): string[] {
  const count = new Map<string, number>()
  fits.filter((row) => row.state === 'green').forEach((row) => row.left.forEach((name) => count.set(name, (count.get(name) ?? 0) + 1)))
  return [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}

/** What the profile already tells. The farmer's own answers always win over these. */
export function known(profile: Json | null, kinds: string[]): Answers {
  const found: Answers = {}
  if (typeof profile?.owner === 'boolean') found.owner = profile.owner
  if (profile?.land_acres) found.small = profile.land_acres <= 4.94
  if (profile?.age) found.young = profile.age >= 18 && profile.age <= 40
  if (profile?.irrigation && !/rain|none|no /i.test(profile.irrigation)) found.water = true
  if (/cow|buffalo|cattle|bull/i.test(profile?.livestock ?? '')) found.cattle = true
  if (kinds.some((kind) => kind === 'vegetable' || kind === 'fruit')) found.fruit = true
  return found
}

export interface Cash { total: number; from: { plan: Plan; amount: number }[] }

export function yearly(fits: Fit[], acres: number): Cash {
  const paid = fits.filter((row) => row.state === 'ripe' && row.plan.cash)
  const covered = new Set(paid.map((row) => row.plan.cash!.includes))
  const from = paid.filter((row) => !covered.has(row.plan.id)).map(({ plan }) => {
    const { amount, per, most_acres } = plan.cash!
    return { plan, amount: Math.round(per === 'acre' ? amount * Math.min(acres, most_acres ?? acres) : amount) }
  }).filter((row) => row.amount > 0)
  return { total: from.reduce((sum, row) => sum + row.amount, 0), from }
}

export interface Share { low: number; high: number; most?: number }

/** "40-50% subsidy" or "80% up to ₹8 lakh" as the part the government pays. */
export function share(amount: string): Share | null {
  const found = amount.match(/^(\d+)(?:-(\d+))?% (?:.*subsidy|assistance|up to ₹(\d+) lakh)$/)
  return found && { low: +found[1], high: +(found[2] ?? found[1]), most: found[3] ? +found[3] * 1e5 : undefined }
}

const PAPERS: [RegExp, string][] = [[/aadhaar/i, 'aadhaar'], [/land|7\/12/i, 'land'], [/statement/i, 'statements'], [/bank/i, 'bank'], [/mobile/i, 'mobile'], [/\bpan\b/i, 'pan'], [/project/i, 'project'], [/sowing/i, 'sowing'], [/caste/i, 'caste'], [/animal/i, 'animal'], [/member/i, 'members'], [/shg/i, 'shg'], [/crop details/i, 'cropdetails'], [/photo/i, 'photos'], [/quotation/i, 'quote'], [/receipt/i, 'receipt'], [/water source/i, 'watersource']]
export const paperKey = (name: string) => PAPERS.find(([pattern]) => pattern.test(name))?.[1] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
export const plainAmount = (text: string) => Number(text.replace(/\D/g, '').slice(0, 9)) || 0
