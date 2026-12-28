export type Json = Record<string, any>

export interface Profile {
  id: string
  name?: string
  phone?: string
  username?: string
  language?: string
  friend?: string
  scarf?: boolean
  village?: string
  district?: string
  state?: string
  lat?: number
  lon?: number
  land_acres?: number
  crops?: string[]
  onboarded?: boolean
  transport_rate?: number
  irrigation?: string
  livestock?: string
  equipment?: string
  age?: number
  gender?: string
  memory?: string[]
}
export interface AppConfig {
  firebase: { apiKey: string; authDomain: string; projectId: string; appId: string } | null
  demo_login: boolean
  demo_phones: string[]
  voice: { stt: boolean; tts: boolean; assistant: boolean }
  languages: { code: string; name: string; native: string }[]
  prices: { as_of?: string; live?: boolean }
}
export interface Quote {
  market_id: number
  name: string
  district: string
  state: string
  day: string
  min: number
  max: number
  modal: number
  week: number | null
  spark: number[]
  km?: number
  transport?: number
  net?: number
  lat: number | null
  lon: number | null
  exact: boolean
  odd?: boolean
}
export interface PricePoint { day: string; min: number; max: number; modal: number }
export interface Ticker {
  crop: string; price: number; day: string; week: number; spark: number[]; near: Quote | null; category: string; msp?: number
}
export interface Stage { name: string; days: number; work: string[]; from: string; to: string }
export interface GrowingCrop {
  id: string; crop: string; sown: string; acres: number; field_id?: string; age: number; days: number; percent: number
  stage: number; stages: Stage[]; harvest: string; kc: number; tasks?: number
}
export interface CropInfo {
  id: string; name: string; names: Record<string, string[]>; category: string; model: string; color: string
  seasons: { name: string; sow: number[]; harvest: number[] }[]; days: number; stages: { name: string; days: number; work: string[] }[]
  spacing_cm: number[]; seed_kg_acre: number; npk_kg_acre: number[]; yield_q_acre: number[]; water_mm: number; soil: string
  ph: number[]; cost_acre: number; source: { name: string; url: string }; msp?: { price: number; season: string; previous?: number; url?: string } | null
}
export interface Task { id: string; title: string; day: string; time?: string; repeat?: string; crop?: string; plan?: boolean; status: string }
export interface Entry {
  id: string; kind: 'expense' | 'income' | 'work' | 'harvest' | 'note'; amount?: number; category?: string; crop?: string; text?: string
  day: string; qty?: number; unit?: string
}
export interface Ledger {
  income: number; expense: number; profit: number; categories: { name: string; amount: number }[]
  months: { month: string; income: number; expense: number }[]; crops: { crop: string; income: number; expense: number }[]; count: number
}
export interface Point { lat: number; lon: number }
export interface HeightGrid { grid: number; values: number[]; south: number; north: number; west: number; east: number }
export interface Soil { ph: number; clay: number; sand: number; carbon: number; nitrogen: number; texture: string; source: { name: string; url: string } }
export interface Field { id: string; name: string; points: Point[]; lat: number; lon: number; acres: number; place?: Json; soil?: Soil; height?: HeightGrid }
export interface SkyDay { day: string; min: number; max: number; rain: number; chance: number; wind: number; sky: string }
export interface SkyHour { time: string; temp: number; rain: number; chance: number; wind: number; humidity: number; sky: string }
export interface Sky {
  now: { temp: number; humidity: number; wind: number; sky: string }; days: SkyDay[]; hours: SkyHour[]; spray: { from: string; to: string }[]
  warnings: { kind: string; day: string; value: number }[]; soil_moisture?: number; source: { name: string; url: string }; as_of: string
}
export interface Water { level: 'skip' | 'soon' | 'now'; need_mm: number; litres: number; next_rain_mm: number }
export interface Card { id: string; kind: string; status: 'done' | 'waiting' | 'undone' | 'dismissed'; data: Json; undo: Json[]; ts: string }
export interface Home {
  profile: Profile; fields: Field[]; crops: GrowingCrop[]; tasks: Task[]; entries: Entry[]; alerts: Json[]; ledger: Ledger
  weather: Sky | null; water: Water | null; waiting: Card[]; offers: Json[]; hits: Json[]
}
export interface Disease {
  id: string; name: string; crops: string[]; kind: string; symptoms: string[]; spread: string; now: string[]; treatment: string[]
  prevent: string[]; source: { name: string; url: string }; sources?: Record<string, { name: string; url: string }>
}
export interface Scan {
  id?: string; plant: boolean; crop?: string; healthy: boolean; problem: string; others: string[]; confidence: number; severity: string
  affected: number; boxes: { label: string; x: number; y: number; w: number; h: number }[]; seen: string; retake: string; care?: Disease | null; day?: string
}
export interface Scheme {
  id: string; name: string; level: string; state?: string; category: string; benefit: string; amount: string; eligibility: string[]
  documents: string[]; steps: string[]; apply_url: string; source_url: string; helpline?: string; verified_on?: string; screenshot?: string; fit?: string
}
export interface FormView {
  form: string; title: string; to: string; fields: { key: string; label: string; kind: string; value: string }[]; attach: string[]
  declare: string; url: string; date: string; missing: string[]; saved?: boolean
}
export interface Listing {
  id: string; kind: string; item: string; crop?: string; qty?: number; unit?: string; price?: number; per?: string; want?: string; note?: string
  farmer: string; village?: string; district?: string; km?: number; mine?: boolean; sample?: boolean; fair?: Json | null; created_at?: string; phone?: string
}
export type UiAction = { type: string; screen?: string; crop?: string; view?: string; language?: string; friend?: string; scarf?: boolean; profile?: Profile; number?: string; what?: string; to?: string; pace?: string; steps?: { id: number; value?: string }[]; more?: boolean }
export type TurnEvent =
  | { type: 'transcript'; text: string }
  | { type: 'card'; card: Card }
  | { type: 'ui'; action: UiAction }
  | { type: 'text'; index: number; text: string; part?: number }
  | { type: 'lead'; text: string; audio: string | null }
  | { type: 'audio'; index: number; audio: string | null }
  | { type: 'sight'; kind: string }
  | { type: 'scan'; scan: Scan }
  | { type: 'error'; code: string }
  | { type: 'done'; timings: Record<string, number> }
