import type { Strings } from './i18n'

const HEAD = '[data-tour="page"]'
const INSIDE = '[data-tour="inside"]'

/** What each page is for and where its main parts are: the place on the page, and the words for it. */
const TOURS: Record<string, [string, string][]> = {
  home: [['[data-tour="talk"]', 'tourTalkBody'], ['[data-tour="type"]', 'tourTypeBody'], ['[data-tour="tools"]', 'tr_home_tools'], ['[data-tour="ahead"]', 'tourAheadBody'], ['[data-tour="farm"]', 'tourFarmBody']],
  chat: [['.chat-head', 'tr_chat_1'], ['.composer', 'tr_chat_2']],
  market: [[HEAD, 'tr_market_1'], ['.mk-find', 'tr_market_2'], ['.board', 'tr_market_3'], [INSIDE, 'tr_market_4']],
  price: [['.price-top', 'tr_price_1'], ['.chart-card', 'tr_price_2'], ['.mk-tabs', 'tr_price_3']],
  land: [['.farm-stage', 'tr_land_1'], ['.land-layers', 'tr_land_2'], ['.land-page .tabs', 'tr_land_3'], [INSIDE, 'tr_land_4']],
  crops: [[HEAD, 'tr_crops_1'], ['.cr-mine', 'tr_crops_2'], [INSIDE, 'tr_crops_3']],
  calendar: [[HEAD, 'tr_calendar_1'], ['.cl-view', 'tr_calendar_2']],
  diary: [[HEAD, 'tr_diary_1'], ['.dy-pad', 'tr_diary_2'], ['.dy-day', 'tr_diary_3']],
  money: [[HEAD, 'tr_money_1'], ['.mn-add', 'tr_money_2'], ['.mn-page .tabs', 'tr_money_3'], [INSIDE, 'tr_money_4']],
  weather: [[HEAD, 'tr_weather_1'], ['.wx-tabs', 'tr_weather_2']],
  doctor: [[HEAD, 'tr_doctor_1'], ['.dr-shoot', 'tr_doctor_2'], ['.dr-byhand', 'tr_doctor_3'], ['.dr-tabs', 'tr_doctor_4'], [INSIDE, 'tr_doctor_5']],
  schemes: [[HEAD, 'tr_schemes_1'], ['.sc-top', 'tr_schemes_2'], ['.sc-lists', 'tr_schemes_3'], [INSIDE, 'tr_schemes_4']],
  forms: [[HEAD, 'tr_forms_1'], ['.fm-desk', 'tr_forms_2']],
  exchange: [[HEAD, 'tr_exchange_1'], ['.ex-filter', 'tr_exchange_2'], ['.ex-list', 'tr_exchange_3'], [INSIDE, 'tr_exchange_4']],
  alerts: [[HEAD, 'tr_alerts_1'], ['.al-set', 'tr_alerts_2']],
  tools: [[HEAD, 'tr_tools_1'], ['.tl-list', 'tr_tools_2']],
  profile: [[HEAD, 'tr_profile_1'], ['.pf-page .menu', 'tr_profile_2']],
  claim: [[HEAD, 'tr_claim_1'], ['[data-tour="act"]', 'tr_claim_2']],
  bill: [[HEAD, 'tr_bill_1'], ['[data-tour="act"]', 'tr_bill_2']],
  label: [[HEAD, 'tr_label_1'], ['[data-tour="act"]', 'tr_label_2']],
  health: [[HEAD, 'tr_health_1'], ['.life-title', 'tr_health_2']],
  near: [[HEAD, 'tr_near_1'], ['[data-tour="act"]', 'tr_near_2']],
  truck: [[HEAD, 'tr_truck_1'], ['[data-tour="act"]', 'tr_truck_2']],
}

export const TOURED = Object.keys(TOURS)

/** The parts of a page that can be seen now, for Mitra to talk about and point at. */
export const partsOf = (page: string, t: Strings) => tourOf(page, t, '').filter(({ target }) => [...document.querySelectorAll<HTMLElement>(target)].some((node) => node.getClientRects().length))

export function tourOf(page: string, t: Strings, title: string) {
  const words = t as unknown as Record<string, string>
  return (TOURS[page] ?? []).map(([target, key]) => ({ target, title, body: words[key] }))
}
