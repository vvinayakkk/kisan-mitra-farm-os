import { BarChart3, Bell, BookOpen, Calculator, CalendarCheck2, CloudSun, FileText, Film, Footprints, GraduationCap, Grid2X2, Handshake, Landmark, Map, MessagesSquare, Radar, Radio, ReceiptIndianRupee, Satellite, ScanBarcode, ScanSearch, ShieldAlert, Smile, Sprout, Truck, UserRound, Users, Wallet } from 'lucide-react'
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
  ['health', Satellite, 'lf_health', 'lf_healthNote'],
  ['near', Radar, 'lf_near', 'lf_nearNote'],
  ['walk', Footprints, 'lf_walk', 'lf_walkNote'],
  ['label', ScanBarcode, 'lf_label', 'lf_labelNote'],
  ['claim', ShieldAlert, 'lf_claim', 'lf_claimNote'],
  ['bill', ReceiptIndianRupee, 'lf_bill', 'lf_billNote'],
  ['haggle', MessagesSquare, 'lf_haggle', 'lf_haggleNote'],
  ['truck', Truck, 'lf_truck', 'lf_truckNote'],
  ['story', Film, 'lf_story', 'lf_storyNote'],
  ['radio', Radio, 'lf_radio', 'lf_radioNote'],
  ['talk', Smile, 'lf_talk', 'lf_talkNote'],
  ['school', GraduationCap, 'lf_school', 'lf_schoolNote'],
  ['family', Users, 'lf_family', 'lf_familyNote'],
  ['profile', UserRound, 'profile', 'completeProfile'],
] as const satisfies readonly (readonly [Route, unknown, keyof Strings, keyof Strings])[]

export const PRIMARY = 5
/** Every other page, in the three places a farmer would look for it. */
export const GROUPS = [
  ['lf_groupField', ['weather', 'crops', 'calendar', 'health', 'near', 'walk', 'label', 'claim', 'talk']],
  ['lf_groupSell', ['money', 'bill', 'haggle', 'truck', 'alerts', 'story', 'tools']],
  ['lf_groupPeople', ['radio', 'school', 'family', 'diary', 'forms', 'profile']],
] as const satisfies readonly (readonly [keyof Strings, readonly Route[]])[]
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
    <Sheet open={more} onClose={() => onMore(false)} label={t.tabMore}>{GROUPS.map(([title, ids]) => <section key={title} className="feature-group"><h3>{t[title]}</h3><div className="feature-chips feature-sheet-chips">{FEATURES.filter(([id]) => (ids as readonly Route[]).includes(id)).map(chip)}</div></section>)}</Sheet>
  </section>
}
