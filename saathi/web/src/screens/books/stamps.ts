import { Bug, CloudRain, Droplets, FlaskConical, PenLine, ShoppingBasket, Shovel, Sprout, SprayCan, Tractor, type LucideIcon } from 'lucide-react'
import { gap } from '../../lib/format'
import type { Entry } from '../../lib/types'

export interface Stamp { id: string; icon: LucideIcon; did: string; plan: string; find?: RegExp }

/** `did` and `plan` are the saved words. They stay in English so that the assistant can count and read them. */
export const STAMPS: Stamp[] = [
  { id: 'water', icon: Droplets, did: 'Watered the field', plan: 'Water the field', find: /water|irrigat|पानी|सिंच/i },
  { id: 'spray', icon: SprayCan, did: 'Sprayed the crop', plan: 'Spray the crop', find: /spray|फवार|छिड़क/i },
  { id: 'feed', icon: FlaskConical, did: 'Gave fertiliser', plan: 'Give fertiliser', find: /fertili|urea|manure|compost|top dress|खाद|खत/i },
  { id: 'weed', icon: Shovel, did: 'Removed weeds', plan: 'Remove weeds', find: /weed|hoe|निराई|खुरप/i },
  { id: 'sow', icon: Sprout, did: 'Sowed or planted', plan: 'Sow or plant', find: /\bsow|plant(ed|ing)|transplant|बुआई|पेरणी/i },
  { id: 'plough', icon: Tractor, did: 'Ploughed the land', plan: 'Plough the land', find: /plough|tractor|जुताई|नांगर/i },
  { id: 'check', icon: Bug, did: 'Checked the crop', plan: 'Check the crop', find: /check|scout|watch|जांच/i },
  { id: 'rain', icon: CloudRain, did: 'It rained', plan: '', find: /\brain|बारिश|पाऊस/i },
  { id: 'pick', icon: ShoppingBasket, did: '', plan: 'Pick the crop' },
  { id: 'note', icon: PenLine, did: '', plan: '' },
]
export const stampOf = (entry: Pick<Entry, 'kind' | 'text' | 'amount'>): Stamp | null =>
  entry.amount ? null : entry.kind === 'harvest' ? STAMPS[8] : STAMPS.find((stamp) => stamp.did && stamp.did === entry.text) ?? STAMPS.find((stamp) => stamp.find?.test(entry.text ?? '')) ?? (entry.kind === 'note' ? STAMPS[9] : null)

export const workDays = (entries: Entry[]) => {
  const days = new Map<string, Entry[]>()
  entries.filter((entry) => !entry.amount).forEach((entry) => days.set(entry.day, [...(days.get(entry.day) ?? []), entry]))
  return days
}

/** Plain counting, nothing guessed: days since a work was last written and the month with the most days of work. */
export function counted(entries: Entry[], today: string) {
  const last = (id: string) => { const found = entries.filter((entry) => stampOf(entry)?.id === id && entry.day <= today).map((entry) => entry.day).sort().at(-1); return found === undefined ? null : gap(found, today) }
  const months = new Map<string, number>()
  ;[...workDays(entries).keys()].forEach((day) => months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + 1))
  const top = [...months].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]
  return { water: last('water'), spray: last('spray'), feed: last('feed'), top: top ? { month: top[0], days: top[1] } : null }
}
export const heat = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n < 4 ? 2 : 3)
