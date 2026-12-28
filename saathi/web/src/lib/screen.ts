import { english, type StringKey, type Strings } from './i18n'

export interface Control { id: number; kind: string; label: string; en?: string; value?: string; options?: string[]; near?: string; on?: boolean; day?: string; over?: boolean; danger?: boolean; off?: boolean }
export interface Step { id: number; value?: string }

const AIM = 'button, a[href], input, select, textarea, summary, [role="button"]'
const SKIP = '.voice-orb, .voice-fab, .mini-voice, .sidebar, .toast, .crop-says'
const LIMIT = 100
const held = new Map<number, HTMLElement>()

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

function roots(): HTMLElement[] {
  const sheet = [...document.querySelectorAll<HTMLElement>('.sheet')].at(-1)
  if (sheet) return [sheet]
  const page = document.querySelector<HTMLElement>('.content') ?? document.getElementById('root')
  return [page, document.querySelector<HTMLElement>('.voice'), ...document.querySelectorAll<HTMLElement>('.chat .fcard')].filter((node): node is HTMLElement => Boolean(node))
}

export function labelOf(node: HTMLElement): string {
  const field = node as HTMLInputElement
  const wrap = node.closest('label')
  const around = wrap && [...wrap.querySelectorAll('span, b')].map((part) => tidy(part.textContent)).find(Boolean)
  return tidy(node.getAttribute('aria-label')) || (node.matches('input, select, textarea') ? around || tidy(field.placeholder) || field.name : tidy(node.innerText || node.title))
}

/** The row a repeated button belongs to, so "remove the onion one" finds the right one. */
function rowOf(node: HTMLElement): string {
  const label = labelOf(node)
  let row = node.parentElement
  for (let i = 0; row && i < 5; i += 1, row = row.parentElement) {
    const text = tidy(row.getAttribute('aria-label') || row.innerText).replace(label, '').trim()
    if (text.length > 1) return text.slice(0, 60)
  }
  return ''
}

let words: Strings | undefined
let meaning = new Map<string, string>()

/** What a button's words mean in English, so any language finds it. */
function inEnglish(t: Strings) {
  if (t === words) return meaning
  words = t
  const pairs = (Object.keys(english) as StringKey[]).filter((key) => t[key] !== english[key] && english[key].length < 32 && !english[key].includes('{')).map((key) => [t[key], english[key]] as const)
  meaning = new Map(pairs.reverse())
  return meaning
}

/** Every button and field the farmer could touch now. */
export function readControls(t: Strings = english): Control[] {
  const means = inEnglish(t)
  held.clear()
  const seen = new Set<HTMLElement>()
  const rows: Control[] = []
  for (const root of roots()) {
    for (const node of root.querySelectorAll<HTMLElement>(AIM)) {
      if (rows.length >= LIMIT || seen.has(node) || node.closest(SKIP) || !node.getClientRects().length || node.checkVisibility?.({ contentVisibilityAuto: false }) === false) continue
      const field = node as HTMLInputElement
      if (field.type === 'file' || field.type === 'password') continue
      const label = labelOf(node).slice(0, 70)
      if (!label) continue
      seen.add(node)
      const id = rows.length + 1
      held.set(id, node)
      const box = node.matches('input[type="checkbox"], input[type="radio"]')
      const kind = node.matches('select') ? 'choice' : box ? 'check' : node.matches('input, textarea') ? (field.type === 'date' ? 'date' : /numeric|decimal/.test(field.inputMode) || /number|range/.test(field.type) ? 'number' : 'field') : node.matches('a') ? 'link' : 'button'
      const entry: Control = { id, kind, label }
      if (means.has(label)) entry.en = means.get(label)
      if (kind === 'choice') {
        const list = node as unknown as HTMLSelectElement
        entry.value = tidy(list.selectedOptions[0]?.text)
        entry.options = [...list.options].map((option) => tidy(option.text)).slice(0, 30)
      } else if (kind !== 'button' && kind !== 'link' && !box) entry.value = field.value.slice(0, 80)
      if (field.checked || node.getAttribute('aria-pressed') === 'true' || node.getAttribute('aria-expanded') === 'true' || (node.matches('summary') && (node.parentElement as HTMLDetailsElement).open)) entry.on = true
      const day = node.closest<HTMLElement>('[data-day]')?.dataset.day
      if (day) entry.day = day
      if (node.closest('.voice, .chat')) entry.over = true
      if (node.matches('.danger')) entry.danger = true
      if (field.disabled) entry.off = true
      rows.push(entry)
    }
  }
  const count = new Map<string, number>()
  rows.forEach((row) => count.set(row.label, (count.get(row.label) ?? 0) + 1))
  return rows.map((row) => (count.get(row.label)! > 1 ? { ...row, near: rowOf(held.get(row.id)!) } : row))
}

const shown = (node: HTMLElement) => node.getClientRects().length > 0 && !node.closest(SKIP)
const chosenIn = (root: HTMLElement | null) => [...new Set([...root?.querySelectorAll<HTMLElement>('[aria-pressed="true"], [aria-selected="true"], [aria-current]:not([aria-current="false"]), [aria-expanded="true"], details[open] > summary') ?? []].filter(shown).map((node) => labelOf(node).slice(0, 60)).filter(Boolean))].slice(0, 6)
export const topSheet = () => [...document.querySelectorAll<HTMLElement>('.sheet')].at(-1)

/** What is open inside the page: the box on top and what it holds, and the tab, day or row that is chosen. */
export function whatIsOpen() {
  const page = document.querySelector<HTMLElement>('.content')
  const box = topSheet()
  if (!box) return { chosen: chosenIn(page) }
  const fields = [...box.querySelectorAll<HTMLInputElement>('input, select, textarea')].filter((node) => shown(node) && node.value && !/password|file|checkbox|radio/.test(node.type))
    .map((node) => [labelOf(node).slice(0, 40), (node instanceof HTMLSelectElement ? tidy(node.selectedOptions[0]?.text) : node.value).slice(0, 60)])
  const inside = new Set(chosenIn(box))
  return { box: tidy(box.querySelector('h1, h2, h3')?.textContent || box.querySelector('[hidden]')?.textContent).slice(0, 60), fields: fields.slice(0, 8), picked: [...inside], chosen: chosenIn(page).filter((label) => !inside.has(label)) }
}

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

function put(node: HTMLElement, value: string): boolean {
  if (node instanceof HTMLSelectElement) {
    const want = value.trim().toLowerCase()
    const options = [...node.options]
    const found = options.find((option) => option.value.toLowerCase() === want || tidy(option.text).toLowerCase() === want) ?? options.find((option) => want && tidy(option.text).toLowerCase().includes(want))
    if (!found) return false
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(node, found.value)
    return node.dispatchEvent(new Event('change', { bubbles: true }))
  }
  if (node instanceof HTMLInputElement && /checkbox|radio/.test(node.type)) {
    if (node.checked !== !/^(false|no|off|0)$/i.test(value)) node.click()
    return true
  }
  const kind = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(kind.prototype, 'value')!.set!.call(node, value)
  node.dispatchEvent(new Event('input', { bubbles: true }))
  node.dispatchEvent(new Event('change', { bubbles: true }))
  return node.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
}

export const onOverlay = (steps: Step[]) => steps.every((step) => Boolean(held.get(step.id)?.closest('.voice, .chat, .sheet')))

/** Works the page the way a finger would, one step at a time, and says what it did. The spoken word is the yes to any question the page asks. */
export async function act(steps: Step[]): Promise<string> {
  const done: string[] = []
  const ask = window.confirm
  window.confirm = () => true
  try { for (const step of steps) await press(step, done) } finally { window.confirm = ask }
  return done.join(', ')
}

/** Moves the open box, or the page when no box is open. */
export function scroll(to?: string): string {
  const box = [...document.querySelectorAll<HTMLElement>('.sheet')].at(-1)
  const page = box ?? document.documentElement
  const step = (box?.clientHeight ?? window.innerHeight) * 0.8
  const top = to === 'top' ? 0 : to === 'bottom' ? page.scrollHeight : page.scrollTop + (to === 'up' ? -step : step)
  page.scrollTo({ top, behavior: 'smooth' })
  return `scrolled ${to ?? 'down'}`
}

async function press(step: Step, done: string[]) {
  const node = held.get(step.id)
  if (!node?.isConnected) {
    done.push(`control ${step.id} was gone`)
    return
  }
  const label = labelOf(node).slice(0, 60)
  if ((node as HTMLButtonElement).disabled) {
    done.push(`${label} is not ready yet, something before it is missing`)
    return
  }
  node.scrollIntoView({ block: 'center', behavior: 'instant' })
  node.classList.add('voice-press')
  await pause(220)
  if (step.value === undefined) node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const ok = step.value === undefined || put(node, step.value)
  done.push(ok ? (step.value === undefined ? `pressed ${label} (${step.id})` : `set ${label} to ${step.value}`) : `${label} has no option ${step.value}`)
  window.setTimeout(() => node.classList.remove('voice-press'), 500)
  await pause(90)
}

/** Waits for the page to stop loading before it is read again. */
export async function settle(): Promise<void> {
  await pause(450)
  for (let i = 0; i < 25 && document.querySelector('.content .skeleton, .content .spinner, .sheet .spinner'); i += 1) await pause(160)
}
