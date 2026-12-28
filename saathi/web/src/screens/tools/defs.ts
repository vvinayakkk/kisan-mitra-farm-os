import { Beaker, Droplets, Landmark, Ruler, Scale, SprayCan, Wheat, type LucideIcon } from 'lucide-react'
import { rupee } from '../../lib/format'
import type { StringKey, Strings } from '../../lib/i18n'
import type { CropInfo, Json } from '../../lib/types'
import type { Route } from '../../state'
import { fmt } from '../../lib/i18n'

export const ACRE = 4046.8564
export const FEET = 1 / 43560
/** Size of each unit in acres. Names in the language file carry the region, since bigha and katha differ by place. */
export const UNITS: [StringKey, number][] = [
  ['unit_acre', 1], ['unit_hectare', 2.47105], ['unit_guntha', 0.025], ['unit_cent', 0.01], ['unit_square_metre', 0.000247105], ['tl_u_sqft', FEET], ['tl_u_gaj', FEET * 9], ['tl_u_are', 0.0247105],
  ['unit_bigha_up', 0.625], ['tl_u_biswa', 0.03125], ['unit_bigha_wb', 0.33], ['tl_u_katha_wb', FEET * 720], ['tl_u_katha_as', FEET * 2880], ['tl_u_lecha', FEET * 144], ['tl_u_bigha_gj', 0.4],
  ['tl_u_kanal', 0.125], ['tl_u_marla', 0.00625], ['tl_u_ground', FEET * 2400], ['tl_u_ankanam', FEET * 72],
]
export type Values = Record<string, number>
export interface Setting { t: Strings; info?: CropInfo; price: number | null; mandi: number | null; acres: number; server: Json | null }
export interface Input { key: string; label: StringKey; min: number; max: number; step: number; unit?: StringKey; start: (s: Setting) => number; options?: [number, StringKey][]; when?: (v: Values) => boolean }
export interface Answer { main: string; label: string; lines: [string, string][]; means: string; tone?: 'good' | 'bad'; pic: Values; empty?: boolean }
export type Group = 'field' | 'water' | 'grow' | 'sell' | 'money'
export interface Tool { id: string; group: Group; icon: LucideIcon; crop?: boolean; ask?: (v: Values, crop: string) => Json; inputs: Input[]; note?: StringKey; next: [Route, StringKey][]; work: (v: Values, s: Setting) => Answer }

const num = (value: number, digits = 1) => value.toLocaleString('en-IN', { maximumFractionDigits: digits })
const put = (key: string, label: StringKey, start: number | ((s: Setting) => number), min: number, max: number, step: number, unit?: StringKey, more: Partial<Input> = {}): Input => ({ key, label, min, max, step, unit, start: typeof start === 'number' ? () => start : start, ...more })
const acres = put('acres', 'landAcres', (s) => s.acres, 0.1, 20, 0.1, 'tl_acre')
const rowGap = put('row', 'tl_rowGap', (s) => s.info?.spacing_cm[0] ?? 60, 5, 1000, 5, 'tl_cm')
const plantGap = put('plant', 'tl_plantGap', (s) => s.info?.spacing_cm[1] ?? 30, 2, 1000, 1, 'tl_cm')
const mid = (s: Setting) => (s.info ? (s.info.yield_q_acre[0] + s.info.yield_q_acre[1]) / 2 : 10)
const costly = put('cost', 'costAcre', (s) => s.info?.cost_acre ?? 20000, 0, 200000, 500, 'tl_rs')
const yielding = put('yield', 'yieldAcre', mid, 0.5, 500, 0.5, 'tl_q')
export const emiOf = (amount: number, rate: number, months: number) => { const part = rate / 1200; return part ? (amount * part) / (1 - (1 + part) ** -months) : amount / months }

export const TOOLS: Tool[] = [
  { id: 'fertiliser_dose', group: 'grow', icon: Beaker, crop: true, ask: (v, crop) => ({ crop, acres: v.acres }), inputs: [acres], note: 'doseNote', next: [['calendar', 'calendar'], ['money', 'addExpense']], work: (v, { t, server }) => {
    const items: Json[] = server?.items ?? []
    const scale = server ? v.acres / server.acres : 0
    const bags = items.map((item) => item.bags * scale)
    return { main: items.length ? `${num(bags.reduce((sum, bag) => sum + bag, 0))}` : '…', label: t.tl_bagsAll, empty: !items.length, lines: items.map((item, i): [string, string] => [item.name, `${num(bags[i])} ${fmt(t.bagsOf, { kg: item.bag_kg })}`]).filter((_, i) => bags[i] > 0), means: t.tl_m_dose, pic: { a: bags[0] ?? 0, b: bags[1] ?? 0, c: bags[2] ?? 0 } }
  } },
  { id: 'seed', group: 'grow', icon: Wheat, crop: true, inputs: [acres, rowGap, plantGap], note: 'tl_n_seed', next: [['exchange', 'tl_buySeed'], ['calendar', 'calendar']], work: (v, { t, info }) => {
    const plants = (v.acres * ACRE * 1e4) / (v.row * v.plant)
    const usual = info ? info.spacing_cm[0] * info.spacing_cm[1] : 1
    const kg = info ? info.seed_kg_acre * v.acres * (usual / (v.row * v.plant)) : 0
    return { main: kg ? `${num(kg, kg < 5 ? 2 : 1)} kg` : `${num(plants, 0)}`, label: kg ? t.tl_seedNeed : t.tl_plantsNeed, lines: [[t.tl_plantsNeed, num(plants, 0)], ...(info?.seed_kg_acre ? [[t.tl_guideRate, `${info.seed_kg_acre} kg`] as [string, string]] : [])], means: t.tl_m_seed, pic: { row: v.row, plant: v.plant } }
  } },
  { id: 'spray', group: 'grow', icon: SprayCan, inputs: [put('dose', 'tl_dose', 0, 0, 20, 0.1, 'tl_ml'), put('spread', 'tl_sprayWater', 0, 0, 500, 5, 'tl_l'), put('tank', 'tl_tankSize', 15, 5, 200, 1, 'tl_l'), acres], note: 'tl_n_spray', next: [['weather', 'sprayTitle'], ['doctor', 'doctorTitle']], work: (v, { t }) => {
    const water = v.spread * v.acres
    const tanks = water / v.tank
    return { main: v.dose ? `${num(v.dose * v.tank)} ml` : '—', label: t.tl_perTank, empty: !v.dose || !v.spread, lines: [[t.tl_tanks, water ? num(Math.ceil(tanks), 0) : '—'], [t.tl_medicine, water && v.dose ? `${num(water * v.dose, 0)} ml` : '—'], [t.water, water ? fmt(t.litres, { n: num(water, 0) }) : '—']], means: v.dose && v.spread ? t.tl_m_spray : t.tl_m_sprayEmpty, pic: { dose: v.dose, tanks: Math.ceil(tanks) } }
  } },
  { id: 'water_need', group: 'water', icon: Droplets, crop: true, ask: (_, crop) => ({ crop }), inputs: [put('flow', 'tl_flow', 300, 20, 2000, 10, 'tl_lmin')], note: 'tl_n_flow', next: [['weather', 'weather'], ['calendar', 'calendar']], work: (v, { t, server }) => {
    const level = server?.level as 'now' | 'soon' | 'skip' | undefined
    return { main: level ? t[`water_${level}`] : '…', label: t.waterTitle, empty: !level, tone: level === 'now' ? 'bad' : 'good', lines: server ? [[t.waterNeed, `${num(server.need_mm)} mm`], [t.waterTotal, fmt(t.litres, { n: num(server.litres, 0) })], [t.tl_pumpRun, fmt(t.tl_hours, { n: num(server.litres / v.flow / 60) })]] : [], means: server ? fmt(t.waterLine, { mm: num(server.need_mm), rain: num(server.next_rain_mm) }) : t.reading, pic: { need: server?.need_mm ?? 0, rain: server?.next_rain_mm ?? 0 } }
  } },
  { id: 'units', group: 'field', icon: Ruler, inputs: [put('size', 'landSize', (s) => s.acres, 0.1, 100, 0.1), put('unit', 'unit', 0, 0, UNITS.length - 1, 1, undefined, { options: UNITS.map(([name], i) => [i, name]) })], note: 'tl_n_units', next: [['land', 'landTitle'], ['forms', 'formsTitle']], work: (v, { t }) => {
    const total = v.size * UNITS[v.unit][1]
    return { main: `${num(total, 3)} ${t.tl_acre}`, label: `${num(v.size, 3)} ${t[UNITS[v.unit][0]]}`, lines: UNITS.map(([name, size], i): [string, string, number] => [t[name], num(total / size, total / size > 100 ? 0 : 3), i]).filter(([, , i]) => i !== v.unit && i !== 0).map(([name, value]): [string, string] => [name, value]), means: t.bighaNote, pic: { acres: total } }
  } },
  { id: 'profit', group: 'money', icon: Scale, crop: true, inputs: [acres, yielding, put('price', 'pricePerQuintal', (s) => s.price ?? 0, 0, 20000, 10, 'tl_rs'), costly], note: 'growCaution', next: [['money', 'moneyTitle'], ['crops', 'myCrops']], work: (v, { t }) => {
    const income = v.yield * v.price * v.acres
    const spent = v.cost * v.acres
    return { main: rupee(income - spent), label: income >= spent ? t.profit : t.loss, tone: income >= spent ? 'good' : 'bad', lines: [[t.income, rupee(income)], [t.expense, rupee(spent)], [t.yieldLikely, `${num(v.yield * v.acres)} q`]], means: fmt(t.tl_m_profit, { price: rupee(v.cost / v.yield) }), pic: { income, spent } }
  } },
  { id: 'loan_cost', group: 'money', icon: Landmark, ask: (v) => ({ amount: v.amount, rate: v.rate, months: v.months }), inputs: [put('amount', 'loanAmount', 100000, 1000, 2000000, 1000, 'tl_rs'), put('rate', 'yearlyRate', 7, 0, 36, 0.25, 'tl_pct'), put('months', 'monthsLabel', 12, 1, 120, 1)], next: [['schemes', 'schemesTitle'], ['forms', 'formsTitle']], work: (v, { t }) => {
    const emi = emiOf(v.amount, v.rate, v.months)
    return { main: rupee(emi), label: t.emi, lines: [[t.interest, rupee(emi * v.months - v.amount)], [t.total, rupee(emi * v.months)]], means: fmt(t.tl_m_loan, { n: rupee((emi * v.months * 100) / v.amount) }), pic: { amount: v.amount, rate: v.rate, months: v.months } }
  } },
]
