import type { Place } from '../state'

export interface Mark { at: number; kind: 'page' | 'tap' | 'voice' | 'set' | 'opened' | 'said'; text: string; page: string }

const KEEP = 24
const SEND = 16
const AIM = 'button, a[href], summary, [role="button"], input[type="checkbox"], input[type="radio"]'
const SKIP = '.voice-orb, .voice-fab, .mini-voice, .toast'
const PRIVATE = /password|tel|file|email/
let marks: Mark[] = []
let visited: Place[] = []

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
const same = (a?: Place, b?: Place) => a?.route === b?.route && a?.crop === b?.crop && a?.view === b?.view
const here = () => visited.at(-1)?.route ?? 'home'

function add(kind: Mark['kind'], text: string) {
  const last = marks.at(-1)
  if (!text || (last?.kind === kind && last.text === text && Date.now() - last.at < 1500)) return
  marks = [...marks, { at: Date.now(), kind, text, page: here() }].slice(-KEEP)
}

/** Remembers the page now open. Going back to the page before drops the one that was left. */
export function visit(place: Place) {
  if (same(visited.at(-1), place)) return
  visited = same(visited.at(-2), place) ? visited.slice(0, -1) : [...visited, place].slice(-30)
  add('page', [place.route, place.crop].filter(Boolean).join(' '))
}

/** The page the farmer was on before this one, whatever is open on top. */
export const pageBefore = (): Place => visited.at(-2) ?? { route: 'home' }
export const note = (text: string) => add('said', tidy(text))
export function clearTrail() { marks = []; visited = [] }

/** The latest visits, presses and results, as the helper reads them. */
export const readTrail = (now = Date.now()) => JSON.stringify(marks.slice(-SEND).map(({ at, ...mark }) => ({ ...mark, ago: Math.round((now - at) / 1000) })))

const topSheet = () => [...document.querySelectorAll<HTMLElement>('.sheet')].at(-1)

/** Watches presses and filled fields on every page, by finger or by voice, and what box they opened. */
export function installTrail(labelOf: (node: HTMLElement) => string) {
  document.addEventListener('click', (event) => {
    const node = (event.target as Element | null)?.closest?.<HTMLElement>(AIM)
    if (!node || !visited.length || node.closest(SKIP)) return
    add(node.classList.contains('voice-press') ? 'voice' : 'tap', tidy(labelOf(node)))
    const before = topSheet()
    window.setTimeout(() => {
      const sheet = topSheet()
      if (sheet && sheet !== before) add('opened', tidy(sheet.querySelector('h1, h2, h3')?.textContent))
    }, 400)
  }, { capture: true })
  document.addEventListener('change', (event) => {
    const field = event.target as HTMLInputElement
    if (!visited.length || !field.matches?.('input, select, textarea') || /checkbox|radio/.test(field.type) || PRIVATE.test(field.type) || field.autocomplete === 'one-time-code') return
    const value = field instanceof HTMLSelectElement ? field.selectedOptions[0]?.text : field.value
    add('set', `${tidy(labelOf(field))}: ${tidy(value).slice(0, 40)}`)
  }, { capture: true })
}
