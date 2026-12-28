import { BarChart3, Bell, BookOpen, Calculator, CalendarCheck2, CloudSun, FileText, Handshake, Landmark, Map, Radar, ReceiptIndianRupee, Satellite, ScanBarcode, ScanSearch, ShieldAlert, Sprout, Truck, UserRound, Wallet } from 'lucide-react'
import type { Strings } from '../lib/i18n'
import { useApp, type Route } from '../state'

/** The few things a farmer comes for. Everything else is a row on the page it belongs to. */
export const FEATURES = [
  ['market', BarChart3, 'marketTitle', 'marketNote'],
  ['doctor', ScanSearch, 'doctorTitle', 'doctorShort'],
  ['crops', Sprout, 'myCrops', 'cropsNote'],
  ['weather', CloudSun, 'weather', 'weatherNote'],
  ['schemes', Landmark, 'schemesTitle', 'schemesNote'],
  ['money', Wallet, 'moneyTitle', 'moneyNote'],
  ['exchange', Handshake, 'exchangeTitle', 'exchangeNote'],
  ['calendar', CalendarCheck2, 'calendar', 'calendarNote'],
] as const satisfies readonly (readonly [Route, unknown, keyof Strings, keyof Strings])[]

export const INSIDE = {
  land: ['crops', Map, 'landTitle', 'landNote'],
  alerts: ['market', Bell, 'alertsTitle', 'alertsNote'],
  label: ['doctor', ScanBarcode, 'lf_label', 'lf_labelNote'],
  near: ['doctor', Radar, 'lf_near', 'lf_nearNote'],
  tools: ['crops', Calculator, 'toolsTitle', 'toolsNote'],
  health: ['land', Satellite, 'lf_health', 'lf_healthNote'],
  forms: ['schemes', FileText, 'formsTitle', 'formsNote'],
  claim: ['schemes', ShieldAlert, 'lf_claim', 'lf_claimNote'],
  diary: ['money', BookOpen, 'diary', 'diaryNote'],
  bill: ['money', ReceiptIndianRupee, 'lf_bill', 'lf_billNote'],
  truck: ['exchange', Truck, 'lf_truck', 'lf_truckNote'],
  profile: ['home', UserRound, 'profile', 'completeProfile'],
} as const satisfies Partial<Record<Route, readonly [Route, unknown, keyof Strings, keyof Strings]>>

export const TITLES: Partial<Record<Route, keyof Strings>> = {
  ...Object.fromEntries(FEATURES.map(([id, , title]) => [id, title])),
  ...Object.fromEntries(Object.entries(INSIDE).map(([id, [, , title]]) => [id, title])),
}

/** The eight small icons on Home. */
export function FeatureHub() {
  const { t, go } = useApp()
  return <nav className="home-tools" aria-label={t.featureTitle} data-tour="tools">{FEATURES.map(([id, Icon, title]) =>
    <button type="button" key={id} onClick={() => go(id)}><span><Icon size={21} aria-hidden /></span>{t[title]}</button>)}</nav>
}

/** The same eight as chips, for the chat. */
export function FeatureChips() {
  const { t, go } = useApp()
  return <section className="feature-hub" aria-label={t.featureTitle}><h2>{t.featureTitle}</h2>
    <div className="feature-chips">{FEATURES.map(([id, Icon, title]) => <button type="button" key={id} onClick={() => go(id)}><span className="feature-icon"><Icon size={16} aria-hidden /></span>{t[title]}</button>)}</div></section>
}

/** The smaller helpers of a page, as plain rows at its end. */
export function Inside({ page }: { page: Route }) {
  const { t, go } = useApp()
  const rows = Object.entries(INSIDE).filter(([, [parent]]) => parent === page)
  if (!rows.length || page === 'home') return null
  return <nav className="inside" data-tour="inside">{rows.map(([id, [, Icon, title, note]]) =>
    <button type="button" key={id} className="mandi" onClick={() => go(id as Route)}><span className="glyph-sm"><Icon size={18} aria-hidden /></span><span className="grow"><b>{t[title]}</b><small>{t[note]}</small></span></button>)}</nav>
}
