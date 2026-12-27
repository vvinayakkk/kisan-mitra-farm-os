import { dayText, mandi, short, weekday } from '../lib/format'
import type { Strings } from '../lib/i18n'
import type { Card, Json } from '../lib/types'
import type { Look, StageItem, StageSpec } from './stage'

export interface Words { t: Strings; tr: (text: string) => string; cropName: (id: string) => string; language: string }

/** The same text always gives the same picture; another text gives another one. */
export const seedOf = (text: string) => [...text].reduce((sum, ch) => (Math.imul(sum, 31) + ch.charCodeAt(0)) >>> 0, 7)

const COSTS: Record<string, string> = { seed: 'seedbag', fertiliser: 'bag', pesticide: 'bottle', labour: 'worker', diesel: 'fuel', machine: 'tractor', water: 'pump', transport: 'truck', sale: 'basket', other: 'purse' }
const SKIES: Record<string, string> = { clear: 'sun', partly: 'cloud', cloudy: 'cloud', fog: 'cloud', drizzle: 'rain', rain: 'rain', heavy_rain: 'rain', storm: 'storm', snow: 'frost' }
const KINDS: Record<string, string> = { sell: 'crate', buy: 'buyer', rent: 'tractor', labour: 'worker', transport: 'truck', barter: 'handshake' }
const trees = ['mango', 'pomegranate', 'lemon', 'banana', 'papaya', 'coconut', 'grapes']

/** What to draw for a card, or null when the card is already a picture or has too little in it. */
export function sceneOf(card: Card, words: Words, turn = 0): StageSpec | null {
  const { t, tr, cropName, language } = words
  const d = card.data
  const seed = seedOf(`${card.id}${JSON.stringify(d).slice(0, 300)}`) + turn * 13
  const one = (looks: Look[]) => looks[(seed + turn) % looks.length]
  const make = (looks: Look[], items: StageItem[], more: Partial<StageSpec> = {}): StageSpec | null =>
    items.length > 1 ? { look: one(looks), items: items.slice(0, 7), seed, ...more } : null
  const money = (value: number) => `₹${short(value).replace('₹', '')}`

  switch (card.kind) {
    case 'visual': {
      const items: StageItem[] = d.items.map((item: Json) => ({ label: item.label, note: item.note, icon: item.icon, value: item.value, unit: item.unit, to: item.to, when: item.when }))
      const valued = items.filter((item) => item.value !== undefined).length === items.length
      const looks: Look[] = valued ? ['bars', 'pie', 'line', 'compare', 'web'] : ['web', 'flow', 'place', 'steps', 'parts', 'layers', 'road', 'cycle']
      const look = (turn === 0 && d.look) || looks[(seed + turn) % looks.length]
      const safe = look === 'compare' && !valued && items.length > 3 ? 'web' : look
      return { title: d.title, look: safe, items, thing: d.thing || d.title, place: d.place || undefined, sky: d.sky || undefined, seed }
    }
    case 'price': return make(['bars', 'compare', 'line'], d.rows.slice(0, 5).map((row: Json, i: number) => ({ label: mandi(row.name), note: row.km !== undefined ? `${Math.round(row.km)} km` : row.district, icon: [d.crop, 'crate', 'truck', 'mandi', 'bag'][i], value: row.modal, shown: money(row.modal) })), { title: cropName(d.crop), place: 'mandi' })
    case 'sell': return make(['compare', 'bars', 'web'], [
      { label: mandi(d.best.name), note: tr('Best place to sell'), icon: 'mandi', value: d.best.modal, shown: money(d.best.modal) },
      { label: t.yearLow, icon: 'arrow', value: d.year_low, shown: money(d.year_low) },
      { label: t.yearHigh, icon: 'trophy', value: d.year_high, shown: money(d.year_high) },
      ...(d.nearest.market_id !== d.best.market_id ? [{ label: mandi(d.nearest.name), icon: 'cart', value: d.nearest.modal, shown: money(d.nearest.modal) }] : []),
    ], { thing: d.crop, title: cropName(d.crop), place: 'mandi' })
    case 'ledger': case 'wallet': return make(d.categories?.length > 2 ? ['pie', 'bars', 'web'] : ['compare', 'bars'], d.categories?.length > 2
      ? d.categories.map((row: Json) => ({ label: t[`cat_${row.name}` as 'cat_seed'] ?? row.name, icon: COSTS[row.name], value: row.amount, shown: money(row.amount) }))
      : [{ label: t.income, icon: 'coins', value: d.income, shown: money(d.income) }, { label: t.expense, icon: 'purse', value: d.expense, shown: money(d.expense) }, { label: t.profit, icon: d.profit < 0 ? 'warning' : 'growth', value: d.profit, shown: money(d.profit) }], { thing: 'purse', place: 'bank' })
    case 'crop': case 'guide': {
      const stages: Json[] = d.stages ?? d.info.stages
      let day = 0
      const total = d.days ?? d.info.days
      return make(['road', 'steps', 'flow'], stages.map((stage, i) => { day += stage.days; return { label: tr(stage.name), note: stage.work.map(tr).join(', '), icon: d.crop, share: Math.max(0.08, (day - stage.days / 2) / total), when: d.stage === i ? t.now : fmtDays(t, day - stage.days, day) } }), { title: cropName(d.crop), place: d.crop === 'rice' ? 'paddy' : trees.includes(d.crop) ? 'orchard' : 'field' })
    }
    case 'grow': return make(['pyramid', 'bars', 'web'], d.rows.slice(0, 5).map((row: Json) => ({ label: cropName(row.crop), icon: row.crop, value: row.profit, shown: money(row.profit) })), { thing: 'soil', title: t.growTitle })
    case 'dose': return make(['compare', 'bars', 'layers'], d.items.filter((item: Json) => item.kg).map((item: Json) => ({ label: item.name, icon: /urea/i.test(item.name) ? 'urea' : /dap/i.test(item.name) ? 'dap' : /mop|potash/i.test(item.name) ? 'potash' : 'bag', value: item.bags, shown: `${item.bags} × ${item.bag_kg} kg` })), { thing: d.crop, place: 'field' })
    case 'weather': return make(['line', 'bars', 'road'], d.days.slice(0, 6).map((day: Json) => ({ label: weekday(day.day, language), note: t[`sky_${day.sky}` as 'sky_clear'], icon: SKIES[day.sky] ?? 'cloud', value: Math.round(day.max), shown: `${Math.round(day.max)}°${day.rain >= 1 ? ` · ${Math.round(day.rain)} mm` : ''}` })), { sky: ['rain', 'heavy_rain', 'drizzle'].includes(d.now.sky) ? 'rain' : d.now.sky === 'storm' ? 'storm' : d.now.temp > 36 ? 'hot' : d.now.temp < 10 ? 'cold' : 'day', place: 'field' })
    case 'water': return make(['compare', 'bars'], [
      { label: t.waterNeed, icon: 'water', value: d.need_mm, unit: 'mm' }, { label: t.rainComing, icon: 'rain', value: d.next_rain_mm, unit: 'mm' }, ...(d.used_mm ? [{ label: tr('Plants drank'), icon: d.crop ?? 'leaf', value: d.used_mm, unit: 'mm' }] : []), ...(d.pump_hours ? [{ label: tr('Pump hours'), icon: 'tubewell', value: d.pump_hours, unit: 'h' }] : []),
    ], { place: 'field', thing: 'tubewell' })
    case 'profit': return make(['compare', 'bars'], [{ label: t.expense, icon: 'purse', value: d.cost, shown: money(d.cost) }, ...(d.gain !== null ? [{ label: t.income, icon: 'coins', value: d.cost + d.gain, shown: money(d.cost + d.gain) }, { label: t.profit, icon: d.gain < 0 ? 'warning' : 'growth', value: d.gain, shown: money(d.gain) }] : [])], { thing: d.crop, place: 'field' })
    case 'loan': return make(['pie', 'compare', 'bars'], [{ label: t.loanTitle, icon: 'money', value: d.amount, shown: money(d.amount) }, { label: t.interest, icon: 'coins', value: d.interest, shown: money(d.interest) }], { place: 'bank' })
    case 'schemes': return make(['web', 'steps', 'place', 'pyramid'], d.rows.slice(0, 5).map((row: Json) => ({ label: tr(row.name), note: tr(row.benefit), icon: `${row.benefit} ${row.name}` })), { thing: 'flag', place: 'office' })
    case 'symptoms': return make(['parts', 'web'], d.rows.slice(0, 5).map((row: Json) => ({ label: tr(row.name), note: tr(row.symptoms[0]), icon: row.kind === 'insect' ? 'caterpillar' : row.kind === 'viral' ? 'virus' : row.kind === 'bacterial' ? 'microbe' : 'fungus' })), { thing: 'sickleaf', place: 'lab' })
    case 'list': case 'removed': if (!['tasks', 'money', 'alerts', 'crops'].includes(d.what)) return null
      return make(d.what === 'money' ? ['bars', 'web'] : ['road', 'flow', 'steps'], (d.rows as Json[]).slice(0, 6).map((row) => ({ label: tr(String(row.title ?? row.text ?? (row.category && t[`cat_${row.category}` as 'cat_seed']) ?? (row.crop ? cropName(row.crop) : ''))), icon: row.title ?? COSTS[row.category] ?? row.crop, value: d.what === 'money' ? row.amount : undefined, shown: row.amount ? money(row.amount) : undefined, when: row.day ? dayText(row.day, language) : undefined })), { place: 'field' })
    case 'listings': return make(['place', 'web'], d.rows.slice(0, 6).map((row: Json) => ({ label: row.crop ? cropName(row.crop) : tr(row.item), note: [row.farmer, row.village].filter(Boolean).join(', '), icon: row.kind === 'sell' && row.crop ? row.crop : KINDS[row.kind], when: row.price ? money(row.price) : undefined })), { place: 'mandi', thing: 'handshake' })
    case 'samples': return make(['web', 'bars'], Object.entries(d.totals as Record<string, number>).map(([name, count]) => ({ label: tr(name), icon: { tasks: 'calendar', entries: 'coins', alerts: 'bell', crops: 'sprout', listings: 'mandi' }[name] ?? 'book', value: count })), { thing: 'gift' })
    default: return null
  }
}

const fmtDays = (t: Strings, from: number, to: number) => t.dayRange2.replace('{from}', String(from)).replace('{to}', String(to))
