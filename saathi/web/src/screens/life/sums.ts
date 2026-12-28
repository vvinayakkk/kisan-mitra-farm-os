export const [PUMP, WATER] = [15, 200]
/** What the printed dose comes to on the farmer's own land. */
export function mixOf(dose: number, per: string, acres: number) {
  const water = WATER * acres
  const total = per === 'litre' ? dose * water : dose * acres / (per === 'hectare' ? 2.47 : 1)
  const pumps = Math.max(1, Math.ceil(water / PUMP))
  return { total: Math.round(total), pumps, each: Math.round((total / pumps) * 10) / 10 }
}

/** What the last of these loads pays when the truck is shared; the same sum as the server. */
export function fairPart(loads: number[], cost: (load: number) => number): number {
  const total = cost(loads.reduce((sum, one) => sum + one, 0))
  const most = loads.map(cost)
  const parts = loads.map(() => 0)
  let open = loads.map((_, i) => i)
  for (let left = total; open.length && left > 0.5; left = total - parts.reduce((sum, one) => sum + one, 0)) {
    const weight = open.reduce((sum, i) => sum + loads[i], 0)
    open.forEach((i) => { parts[i] = Math.min(most[i], parts[i] + (left * loads[i]) / weight) })
    open = open.filter((i) => parts[i] < most[i] - 0.5)
  }
  return Math.round(parts.at(-1)!)
}

export const clockOf = (seconds: number) => `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}` : Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
