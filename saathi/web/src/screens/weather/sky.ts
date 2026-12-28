import type { SkyDay, SkyHour } from '../../lib/types'

export interface Moment { clock: number; temp: number; wind: number; chance: number; rain: number; humidity?: number; sky: string }
export type Letter = 'g' | 'n' | 'r' | 'w' | 'c' | 'h' | 'd'
export const JOBS = ['spray', 'water', 'harvest', 'sow', 'dry', 'feed'] as const
export type JobName = typeof JOBS[number]
export type Plan = Record<JobName, { hours: string; days: string }>

const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const hourAt = (time: string) => Number(time.slice(11, 13))

/** The weather between two hours, so the sun can move smoothly. */
export function momentAt(hours: SkyHour[], at: number): Moment {
  const low = Math.min(hours.length - 1, Math.max(0, Math.floor(at)))
  const [a, b, k] = [hours[low], hours[Math.min(hours.length - 1, low + 1)], at - low]
  return { clock: (hourAt(a.time) + k) % 24, temp: mix(a.temp, b.temp, k), wind: mix(a.wind, b.wind, k), chance: mix(a.chance, b.chance, k), rain: mix(a.rain, b.rain, k), humidity: mix(a.humidity, b.humidity, k), sky: (k < 0.5 ? a : b).sky }
}
export const noonOf = (day: SkyDay): Moment => ({ clock: 12.5, temp: day.max, wind: day.wind, chance: day.chance, rain: day.rain / 8, sky: day.sky })

/** Where the sun or moon stands: `part` is 0 at rising and 1 at setting, `height` is below 0 at night. */
export function heaven(clock: number, rise: number, set: number) {
  const day = clock >= rise && clock < set
  const part = day ? (clock - rise) / (set - rise) : ((clock - set + 24) % 24) / (24 - set + rise)
  return { day, part, height: Math.sin(Math.PI * part) * (day ? 1 : -1) }
}

const hex = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
export const blend = (a: string, b: string, k: number) => `#${hex(a).map((value, i) => Math.round(mix(value, hex(b)[i], Math.min(1, Math.max(0, k)))).toString(16).padStart(2, '0')).join('')}`
const SHADES: [number, string, string][] = [[-1, '#a3b8c9', '#dde4dd'], [-0.18, '#a9bcc8', '#e8dfd0'], [0.02, '#86a9bf', '#f3c79d'], [0.3, '#9fcbe0', '#f6ead2'], [1, '#86bfde', '#e2efec']]
export const CLOUD: Record<string, number> = { clear: 0, partly: 0.35, cloudy: 0.65, fog: 0.8, drizzle: 0.72, rain: 0.86, heavy_rain: 1, storm: 1, snow: 0.7 }

export function shades(height: number, sky: string): [string, string] {
  const next = Math.max(1, SHADES.findIndex(([at]) => at >= height))
  const [a, b] = [SHADES[next - 1], SHADES[next]]
  const k = (height - a[0]) / (b[0] - a[0])
  const dull = (CLOUD[sky] ?? 0.3) * 0.75
  const light = Math.min(1, Math.max(0, height * 2 + 0.6))
  return [blend(blend(a[1], b[1], k), blend('#98a8b1', '#8c9fa9', light), dull), blend(blend(a[2], b[2], k), blend('#cdd5d2', '#d3dad7', light), dull)]
}

export const LITRES = 4046.86
/** Water the crop drinks over the days shown: the day's sun and wind loss times how thirsty this stage is. */
export const cropNeed = (days: (SkyDay & { et0?: number })[], daily?: number) => {
  const first = days[0]?.et0
  if (!daily || !first) return null
  return days.reduce((sum, day) => sum + (day.et0 ?? first), 0) * (daily / first)
}
