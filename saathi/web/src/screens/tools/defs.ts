import { Beaker, CircleGauge, Coins, Droplets, Fence, Fuel, HandCoins, Landmark, Milk, Package, Percent, Ruler, Scale, Sprout, SprayCan, Sun, Truck, Users, Warehouse, Waves, Wheat, Droplet, type LucideIcon } from 'lucide-react'
import { rupee, short } from '../../lib/format'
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
export interface Setting { t: Strings; info?: CropInfo; price: number | null; mandi: number | null; acres: number; round: number; server: Json | null }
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
/** Weight after drying: the dry part stays, only water leaves. */
export const dried = (kg: number, now: number, target: number) => (kg * (100 - now)) / (100 - target)
/** A pit whose four sides slope in: average of top, middle (four times) and bottom areas. */
export const pit = (long: number, wide: number, deep: number, slope: number) => { const area = (share: number) => Math.max(0, long - 2 * slope * deep * share) * Math.max(0, wide - 2 * slope * deep * share); return (deep * (area(0) + 4 * area(0.5) + area(1))) / 6 }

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
  { id: 'plants', group: 'grow', icon: Sprout, crop: true, inputs: [acres, rowGap, plantGap, put('gap', 'tl_gaps', 5, 0, 40, 1, 'tl_pct')], next: [['calendar', 'calendar'], ['exchange', 'tl_buySeed']], work: (v, { t }) => {
    const spots = (v.acres * ACRE * 1e4) / (v.row * v.plant)
    return { main: num(spots, 0), label: t.tl_plantsNeed, lines: [[t.tl_perAcre, num(spots / v.acres, 0)], [t.tl_alive, num(spots * (1 - v.gap / 100), 0)], [t.tl_extra, num((spots * v.gap) / 100, 0)]], means: t.tl_m_plants, pic: { row: v.row, plant: v.plant, gap: v.gap } }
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
  { id: 'pump', group: 'water', icon: Fuel, inputs: [acres, put('depth', 'tl_depth', 50, 5, 150, 5, 'tl_mm'), put('flow', 'tl_flow', 300, 20, 2000, 10, 'tl_lmin'), put('burn', 'tl_burn', 1, 0, 6, 0.1, 'tl_lhour'), put('diesel', 'tl_diesel', 100, 0, 150, 1, 'tl_rs')], note: 'tl_n_flow', next: [['money', 'addExpense'], ['calendar', 'calendar']], work: (v, { t }) => {
    const litres = v.depth * ACRE * v.acres
    const hours = litres / (v.flow * 60)
    return { main: fmt(t.tl_hours, { n: num(hours) }), label: t.tl_pumpRun, lines: [[t.water, fmt(t.litres, { n: num(litres, 0) })], [t.cat_diesel, fmt(t.litres, { n: num(hours * v.burn) })], [t.tl_dieselCost, rupee(hours * v.burn * v.diesel)]], means: fmt(t.tl_m_pump, { cost: rupee((hours * v.burn * v.diesel) / v.acres) }), pic: { hours, fuel: hours * v.burn } }
  } },
  { id: 'tank', group: 'water', icon: Waves, inputs: [put('shape', 'tl_shape', 0, 0, 2, 1, undefined, { options: [[0, 'tl_box'], [1, 'tl_round'], [2, 'tl_pit']] }), put('long', 'tl_long', 6, 0.5, 60, 0.5, 'tl_m', { when: (v) => v.shape !== 1 }), put('wide', 'tl_wide', 4, 0.5, 60, 0.5, 'tl_m'), put('deep', 'tl_deep', 2, 0.3, 8, 0.1, 'tl_m'), put('slope', 'tl_slope', 1, 0, 2, 0.1, 'tl_m', { when: (v) => v.shape === 2 }), put('use', 'tl_dayUse', 2000, 0, 50000, 100, 'tl_l')], next: [['schemes', 'schemesTitle'], ['weather', 'rainComing']], work: (v, { t }) => {
    const cubic = v.shape === 1 ? Math.PI * (v.wide / 2) ** 2 * v.deep : v.shape === 2 ? pit(v.long, v.wide, v.deep, v.slope) : v.long * v.wide * v.deep
    return { main: fmt(t.litres, { n: num(cubic * 1000, 0) }), label: t.tl_holds, lines: [[t.tl_lasts, v.use ? fmt(t.tl_days, { n: num((cubic * 1000) / v.use, 0) }) : '—'], [t.tl_covers, `${num((cubic * 1000) / 50 / ACRE, 2)} ${t.tl_acre}`]], means: t.tl_m_tank, pic: { shape: v.shape, long: v.long, wide: v.wide, deep: v.deep, slope: v.slope } }
  } },
  { id: 'drip', group: 'water', icon: Droplet, crop: true, inputs: [acres, put('row', 'tl_lineGap', (s) => Math.max(60, s.info?.spacing_cm[0] ?? 90), 20, 1000, 5, 'tl_cm'), put('gap', 'tl_dripGap', 40, 10, 200, 5, 'tl_cm'), put('flow', 'tl_dripFlow', 2, 0.5, 16, 0.5, 'tl_lhour'), put('price', 'tl_pipePrice', 0, 0, 40, 0.5, 'tl_rs')], next: [['schemes', 'schemesTitle'], ['exchange', 'exchangeTitle']], work: (v, { t }) => {
    const pipe = (v.acres * ACRE) / (v.row / 100)
    const drops = pipe / (v.gap / 100)
    return { main: `${num(pipe, 0)} m`, label: t.tl_pipe, lines: [[t.tl_drippers, num(drops, 0)], [t.tl_flowHour, fmt(t.litres, { n: num(drops * v.flow, 0) })], ...(v.price ? [[t.tl_pipeCost, rupee(pipe * v.price)] as [string, string]] : [])], means: fmt(t.tl_m_drip, { mm: num((drops * v.flow) / (v.acres * ACRE), 2) }), pic: { row: v.row, gap: v.gap } }
  } },
  { id: 'units', group: 'field', icon: Ruler, inputs: [put('size', 'landSize', (s) => s.acres, 0.1, 100, 0.1), put('unit', 'unit', 0, 0, UNITS.length - 1, 1, undefined, { options: UNITS.map(([name], i) => [i, name]) })], note: 'tl_n_units', next: [['land', 'landTitle'], ['forms', 'formsTitle']], work: (v, { t }) => {
    const total = v.size * UNITS[v.unit][1]
    return { main: `${num(total, 3)} ${t.tl_acre}`, label: `${num(v.size, 3)} ${t[UNITS[v.unit][0]]}`, lines: UNITS.map(([name, size], i): [string, string, number] => [t[name], num(total / size, total / size > 100 ? 0 : 3), i]).filter(([, , i]) => i !== v.unit && i !== 0).map(([name, value]): [string, string] => [name, value]), means: t.bighaNote, pic: { acres: total } }
  } },
  { id: 'fence', group: 'field', icon: Fence, inputs: [put('round', 'tl_round_m', (s) => Math.round(s.round) || 400, 20, 5000, 5, 'tl_m'), put('gap', 'tl_postGap', 3, 1, 10, 0.5, 'tl_m'), put('wires', 'tl_wires', 4, 1, 10, 1), put('post', 'tl_postPrice', 0, 0, 1000, 10, 'tl_rs'), put('wire', 'tl_wirePrice', 0, 0, 50, 0.5, 'tl_rs')], next: [['land', 'landTitle'], ['exchange', 'exchangeTitle']], work: (v, { t, round }) => {
    const posts = Math.ceil(v.round / v.gap)
    const cost = posts * v.post + v.round * v.wires * v.wire
    return { main: num(posts, 0), label: t.tl_posts, lines: [[t.tl_wireLong, `${num(v.round * v.wires, 0)} m`], [t.tl_round_m, `${num(v.round, 0)} m`], ...(cost ? [[t.tl_total, rupee(cost)] as [string, string]] : [])], means: round && Math.abs(v.round - Math.round(round)) < 5 ? t.tl_m_fenceMine : t.tl_m_fence, pic: { posts, wires: v.wires } }
  } },
  { id: 'labour', group: 'field', icon: Users, inputs: [put('people', 'tl_people', 5, 1, 50, 1), put('days', 'tl_workDays', 2, 1, 30, 1), put('wage', 'tl_wage', 400, 0, 1500, 10, 'tl_rs'), acres], next: [['money', 'addExpense'], ['exchange', 'kind_labour']], work: (v, { t }) => {
    const all = v.people * v.days * v.wage
    return { main: rupee(all), label: t.tl_wageAll, lines: [[t.tl_perAcre, rupee(all / v.acres)], [t.tl_perPerson, rupee(v.days * v.wage)], [t.tl_manDays, num(v.people * v.days, 0)]], means: fmt(t.tl_m_labour, { n: num((v.people * v.days) / v.acres) }), pic: { people: v.people, days: v.days } }
  } },
  { id: 'moisture', group: 'sell', icon: CircleGauge, inputs: [put('kg', 'tl_wetKg', 1000, 10, 20000, 10, 'tl_kg'), put('now', 'tl_moistNow', 18, 5, 40, 0.5, 'tl_pct'), put('target', 'tl_moistTo', 12, 5, 30, 0.5, 'tl_pct'), put('price', 'pricePerQuintal', 0, 0, 20000, 10, 'tl_rs')], note: 'tl_n_moist', next: [['market', 'marketTitle'], ['calendar', 'calendar']], work: (v, { t }) => {
    const after = dried(v.kg, v.now, Math.min(v.now, v.target))
    return { main: `${num(after, 0)} kg`, label: t.tl_dryKg, lines: [[t.tl_waterGone, `${num(v.kg - after, 0)} kg`], ...(v.price ? [[t.tl_priceDry, rupee((v.price * v.kg) / after)] as [string, string]] : [])], means: v.target >= v.now ? t.tl_m_moistDry : fmt(t.tl_m_moist, { n: num(((v.kg - after) / v.kg) * 100) }), pic: { water: v.now, left: Math.min(v.now, v.target), share: after / v.kg } }
  } },
  { id: 'bags', group: 'sell', icon: Package, crop: true, inputs: [put('q', 'tl_harvestQ', (s) => Math.round(mid(s) * s.acres), 1, 1000, 1, 'tl_q'), put('bag', 'tl_bagSize', 50, 5, 100, 5, 'tl_kg'), put('price', 'tl_bagPrice', 0, 0, 100, 1, 'tl_rs')], next: [['market', 'marketTitle'], ['exchange', 'exchangeTitle']], work: (v, { t }) => {
    const bags = Math.ceil((v.q * 100) / v.bag)
    return { main: num(bags, 0), label: t.tl_bagsNeed, lines: [[t.tl_lastBag, `${num(v.q * 100 - (bags - 1) * v.bag)} kg`], ...(v.price ? [[t.tl_total, rupee(bags * v.price)] as [string, string]] : [])], means: t.tl_m_bags, pic: { bags } }
  } },
  { id: 'transport', group: 'sell', icon: Truck, crop: true, inputs: [put('hire', 'tl_hire', 2000, 0, 30000, 100, 'tl_rs'), put('q', 'tl_loadQ', 20, 1, 300, 1, 'tl_q'), put('hand', 'tl_handling', 0, 0, 200, 1, 'tl_rs'), put('price', 'pricePerQuintal', (s) => s.mandi ?? s.price ?? 0, 0, 20000, 10, 'tl_rs')], next: [['market', 'marketTitle'], ['exchange', 'kind_transport']], work: (v, { t }) => {
    const each = v.hire / v.q + v.hand
    return { main: rupee(each), label: t.tl_eachQ, tone: v.price && each > v.price ? 'bad' : undefined, lines: [[t.inHand, v.price ? rupee(v.price - each) : '—'], [t.tl_allLoad, rupee(each * v.q)], [t.tl_shareOf, v.price ? `${num((each / v.price) * 100, 0)}%` : '—']], means: fmt(t.tl_m_transport, { cost: rupee(v.hire / (v.q * 2) + v.hand) }), pic: { q: v.q, share: v.price ? each / v.price : 0 } }
  } },
  { id: 'storage', group: 'sell', icon: Warehouse, crop: true, inputs: [put('q', 'tl_harvestQ', 20, 1, 500, 1, 'tl_q'), put('price', 'pricePerQuintal', (s) => s.mandi ?? s.price ?? 1000, 0, 20000, 10, 'tl_rs'), put('loss', 'tl_loss', 3, 0, 30, 0.5, 'tl_pct'), put('months', 'monthsLabel', 3, 1, 12, 1), put('rent', 'tl_rent', 10, 0, 200, 1, 'tl_rs')], next: [['market', 'marketTitle'], ['alerts', 'setAlert']], work: (v, { t }) => {
    const left = v.q * (1 - v.loss / 100) ** v.months
    const need = (v.price * v.q + v.rent * v.months * v.q) / left
    return { main: rupee(need), label: t.tl_needLater, lines: [[t.tl_leftQ, `${num(left)} q`], [t.tl_lostQ, `${num(v.q - left)} q`], [t.tl_rentAll, rupee(v.rent * v.months * v.q)]], means: fmt(t.tl_m_storage, { price: rupee(need), n: v.price ? num((need / v.price - 1) * 100, 0) : '—' }), pic: { months: v.months, loss: v.loss } }
  } },
  { id: 'profit', group: 'money', icon: Scale, crop: true, inputs: [acres, yielding, put('price', 'pricePerQuintal', (s) => s.price ?? 0, 0, 20000, 10, 'tl_rs'), costly], note: 'growCaution', next: [['money', 'moneyTitle'], ['crops', 'myCrops']], work: (v, { t }) => {
    const income = v.yield * v.price * v.acres
    const spent = v.cost * v.acres
    return { main: rupee(income - spent), label: income >= spent ? t.profit : t.loss, tone: income >= spent ? 'good' : 'bad', lines: [[t.income, rupee(income)], [t.expense, rupee(spent)], [t.yieldLikely, `${num(v.yield * v.acres)} q`]], means: fmt(t.tl_m_profit, { price: rupee(v.cost / v.yield) }), pic: { income, spent } }
  } },
  { id: 'breakeven', group: 'money', icon: Coins, crop: true, inputs: [costly, yielding, put('want', 'tl_want', 0, 0, 100000, 500, 'tl_rs')], next: [['alerts', 'setAlert'], ['market', 'marketTitle']], work: (v, { t, price }) => {
    const need = (v.cost + v.want) / v.yield
    return { main: rupee(need), label: t.tl_mustSell, tone: price === null ? undefined : price >= need ? 'good' : 'bad', lines: [[t.tl_todayPrice, price === null ? '—' : rupee(price)], [t.tl_gap, price === null ? '—' : rupee(price - need)]], means: price === null ? t.noPrice : price >= need ? t.tl_m_evenGood : t.tl_m_evenBad, pic: { need, price: price ?? 0 } }
  } },
  { id: 'loan_cost', group: 'money', icon: Landmark, ask: (v) => ({ amount: v.amount, rate: v.rate, months: v.months }), inputs: [put('amount', 'loanAmount', 100000, 1000, 2000000, 1000, 'tl_rs'), put('rate', 'yearlyRate', 7, 0, 36, 0.25, 'tl_pct'), put('months', 'monthsLabel', 12, 1, 120, 1)], next: [['schemes', 'schemesTitle'], ['forms', 'formsTitle']], work: (v, { t }) => {
    const emi = emiOf(v.amount, v.rate, v.months)
    return { main: rupee(emi), label: t.emi, lines: [[t.interest, rupee(emi * v.months - v.amount)], [t.total, rupee(emi * v.months)]], means: fmt(t.tl_m_loan, { n: rupee((emi * v.months * 100) / v.amount) }), pic: { amount: v.amount, rate: v.rate, months: v.months } }
  } },
  { id: 'udhaar', group: 'money', icon: HandCoins, inputs: [put('amount', 'tl_borrowed', 10000, 500, 500000, 500, 'tl_rs'), put('rate', 'tl_monthRate', 2, 0, 15, 0.25, 'tl_pct'), put('months', 'monthsLabel', 6, 1, 36, 1), put('grow', 'tl_kind', 0, 0, 1, 1, undefined, { options: [[0, 'tl_simple'], [1, 'tl_compound']] })], next: [['schemes', 'schemesTitle'], ['money', 'moneyTitle']], work: (v, { t }) => {
    const back = v.grow ? v.amount * (1 + v.rate / 100) ** v.months : v.amount * (1 + (v.rate / 100) * v.months)
    return { main: rupee(back), label: t.tl_payBack, lines: [[t.interest, rupee(back - v.amount)], [t.tl_yearRate, `${num(v.rate * 12)}%`], [t.tl_eachMonth, rupee((v.amount * v.rate) / 100)]], means: fmt(t.tl_m_udhaar, { n: num(v.rate * 12), cost: rupee(v.rate) }), pic: { amount: v.amount, rate: v.rate, months: v.months, grow: v.grow } }
  } },
  { id: 'batai', group: 'money', icon: Percent, inputs: [put('income', 'tl_saleAll', 100000, 0, 1000000, 1000, 'tl_rs'), put('spent', 'tl_costAll', 40000, 0, 500000, 500, 'tl_rs'), put('share', 'tl_ownerShare', 50, 0, 100, 5, 'tl_pct'), put('pays', 'tl_ownerPays', 50, 0, 100, 5, 'tl_pct')], note: 'tl_n_batai', next: [['forms', 'formsTitle'], ['money', 'moneyTitle']], work: (v, { t }) => {
    const owner = (v.income * v.share - v.spent * v.pays) / 100
    const farmer = v.income - v.spent - owner
    return { main: rupee(farmer), label: t.tl_farmerGets, tone: farmer < 0 ? 'bad' : 'good', lines: [[t.tl_ownerGets, rupee(owner)], [t.tl_farmerSpends, rupee((v.spent * (100 - v.pays)) / 100)], [t.tl_bothLeft, rupee(v.income - v.spent)]], means: t.tl_m_batai, pic: { share: v.share, owner, farmer } }
  } },
  { id: 'milk', group: 'money', icon: Milk, inputs: [put('milk', 'tl_milkDay', 10, 1, 200, 0.5, 'tl_l'), put('price', 'tl_milkPrice', 40, 0, 150, 0.5, 'tl_rs'), put('home', 'tl_milkHome', 1, 0, 20, 0.5, 'tl_l'), put('feed', 'tl_feedDay', 200, 0, 5000, 10, 'tl_rs'), put('other', 'tl_otherMonth', 500, 0, 20000, 100, 'tl_rs')], next: [['money', 'addIncome'], ['schemes', 'schemesTitle']], work: (v, { t }) => {
    const sold = Math.max(0, v.milk - v.home)
    const month = sold * v.price * 30 - v.feed * 30 - v.other
    return { main: rupee(month), label: t.tl_monthLeft, tone: month < 0 ? 'bad' : 'good', lines: [[t.income, rupee(sold * v.price * 30)], [t.tl_feedMonth, rupee(v.feed * 30)], [t.tl_litreCost, rupee((v.feed * 30 + v.other) / (v.milk * 30), 1)]], means: t.tl_m_milk, pic: { milk: v.milk, home: v.home } }
  } },
  { id: 'solar', group: 'money', icon: Sun, inputs: [put('fuel', 'tl_fuelMonth', 3000, 0, 50000, 100, 'tl_rs'), put('months', 'tl_pumpMonths', 8, 1, 12, 1), put('price', 'tl_solarPrice', 150000, 5000, 1000000, 1000, 'tl_rs'), put('care', 'tl_solarCare', 1000, 0, 20000, 100, 'tl_rs')], note: 'tl_n_solar', next: [['schemes', 'schemesTitle'], ['forms', 'formsTitle']], work: (v, { t }) => {
    const year = v.fuel * v.months - v.care
    const years = year > 0 ? v.price / year : Infinity
    return { main: Number.isFinite(years) ? fmt(t.tl_years, { n: num(years) }) : '—', label: t.tl_backIn, tone: years > 10 ? 'bad' : 'good', lines: [[t.tl_yearSave, rupee(year)], [t.tl_tenYears, short(year * 10 - v.price)]], means: years > 10 ? t.tl_m_solarLong : t.tl_m_solar, pic: { price: v.price, year } }
  } },
]
