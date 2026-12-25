import { BarChart3, Bell, BookOpen, Calculator, CalendarCheck2, CloudSun, FileText, Grid2X2, Handshake, Landmark, Map, ScanSearch, Sprout, UserRound, Wallet } from 'lucide-react'
import type { Strings } from '../lib/i18n'
import type { Route } from '../state'
import { Sheet } from './Sheet'
import type { TourStep } from './Tour'

export const FEATURES = [
  ['market', BarChart3, 'marketTitle', 'marketNote'],
  ['land', Map, 'landTitle', 'landNote'],
  ['doctor', ScanSearch, 'doctorTitle', 'doctorShort'],
  ['exchange', Handshake, 'exchangeTitle', 'exchangeNote'],
  ['schemes', Landmark, 'schemesTitle', 'schemesNote'],
  ['weather', CloudSun, 'weather', 'weatherNote'],
  ['crops', Sprout, 'myCrops', 'cropsNote'],
  ['calendar', CalendarCheck2, 'calendar', 'calendarNote'],
  ['forms', FileText, 'formsTitle', 'formsNote'],
  ['diary', BookOpen, 'diary', 'diaryNote'],
  ['money', Wallet, 'moneyTitle', 'moneyNote'],
  ['alerts', Bell, 'alertsTitle', 'alertsNote'],
  ['tools', Calculator, 'toolsTitle', 'toolsNote'],
  ['profile', UserRound, 'profile', 'completeProfile'],
] as const satisfies readonly (readonly [Route, unknown, keyof Strings, keyof Strings])[]

export const PRIMARY = 5
export const featureSteps = (t: Strings): TourStep[] => FEATURES.map(([id, , title, body]) => ({ target: `feature-${id}`, title: t[title], body: t[body] }))

export function FeatureHub({ t, more, onMore, onOpen, onTour }: { t: Strings; more: boolean; onMore: (open: boolean) => void; onOpen: (route: Route) => void; onTour: () => void }) {
  const chip = ([id, Icon, title]: (typeof FEATURES)[number]) => (
    <button type="button" key={id} data-tour={`feature-${id}`} onClick={() => onOpen(id)}><span className="feature-icon"><Icon size={16} aria-hidden /></span>{t[title]}</button>
  )
  return <section className="feature-hub" aria-label={t.featureTitle}>
    <h2>{t.featureTitle}</h2>
    <div className="feature-chips">
      {FEATURES.slice(0, PRIMARY).map(chip)}
      <button type="button" onClick={() => onMore(true)} aria-haspopup="dialog" aria-expanded={more}><span className="feature-icon"><Grid2X2 size={15} aria-hidden /></span>{t.tabMore}</button>
    </div>
    <button type="button" className="feature-guide-link" onClick={onTour}>{t.featureTour}</button>
    <Sheet open={more} onClose={() => onMore(false)} label={t.tabMore}><div className="feature-chips feature-sheet-chips">{FEATURES.slice(PRIMARY).map(chip)}</div></Sheet>
  </section>
}
