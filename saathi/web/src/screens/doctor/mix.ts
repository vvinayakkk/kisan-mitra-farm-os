export interface Mix { way: 'litre' | 'acre'; amount: number; water: number; tank: number; acres: number }
/** Plain sums from the numbers on the label. Returns null until every number is there. */
export function mixFor({ way, amount, water, tank, acres }: Mix) {
  if (!(amount > 0 && water > 0 && tank > 0 && acres > 0)) return null
  const all = water * acres
  const perLitre = way === 'litre' ? amount : amount / water
  const full = Math.floor(all / tank + 1e-9)
  const rest = Math.max(0, all - full * tank)
  const part = rest > 0.05 ? rest : 0
  return { water: all, tanks: full + (part ? 1 : 0), full, each: perLitre * Math.min(tank, all), last: part, lastAmount: perLitre * part, total: perLitre * all }
}
export const measure = (value: number, unit: string) => (value >= 1000 ? `${Math.round(value / 10) / 100} ${unit === 'ml' ? 'litre' : 'kg'}` : `${Math.round(value * 10) / 10} ${unit}`)
