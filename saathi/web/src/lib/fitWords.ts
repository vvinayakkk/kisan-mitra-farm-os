/** Labels that sit in narrow places. A long word gets smaller there, it is never broken in the middle or pushed out of its box. */
const LABELS = [
  '.tabs', '.dr-tabs span', '.dr-tags button', '.dr-gear h3', '.dr-gear button', '.mk-acts span', '.mk-float b', '.board .grow b', '.dy-stamp span', '.dy-count b', '.dy-count small', '.mn-side span',
  '.tl-hang b', '.pf-stamp small', '.sc-bough span', '.sc-legend span', '.sc-acts button', '.sc-sheet-main b', '.wx-job span', '.wx-need', '.cr-pick b', '.cr-part .stepper .grow', '.cr-cash small',
  '.ex-node b', '.ex-node small', '.ex-core b', '.ex-core small', '.ex-wants b', '.ex-wants small', '.btn', '.cl-pills span', '.cl-soon .grow', '.page-head .display', '.figure b', '.figure small', '.facts b', '.land-layers button', '.mn-bars small', '.fm-card b', '.fm-head h2', '.fm-sheet li span', '.wx-cols small', '.home-tools button', '.sc-answer span', '.mk-even small', '.mk-stock-name > span',
].join()
const SMALLEST = 9.5
const done = new WeakMap<Element, string>()
const mark = (el: Element) => `${el.clientWidth}|${el.textContent}`

export const fitSize = (size: number, need: number, room: number) => (need <= room + 1 || !room ? size : Math.max(Math.min(size, SMALLEST), Math.floor((size * room * 10) / need) / 10))

function fit(again = false) {
  const labels = [...document.querySelectorAll<HTMLElement>(LABELS)].filter((el) => el.clientWidth && (again || done.get(el) !== mark(el)))
  labels.forEach((el) => { el.style.fontSize = ''; el.style.overflowWrap = 'normal'; if (getComputedStyle(el).maxWidth === 'none') el.style.maxWidth = '100%'; if (el.tagName !== 'BUTTON') el.style.minWidth = '0' })
  const plans = labels.map((el) => { const size = parseFloat(getComputedStyle(el).fontSize); const inner = el.classList.contains('tabs') ? 0.94 : 1; return { el, size, next: fitSize(size, el.scrollWidth, el.clientWidth * (el.scrollWidth > el.clientWidth + 1 ? inner : 1)) } })
  plans.forEach(({ el, size, next }) => { if (next < size) el.style.fontSize = `${next}px` })
  const still = plans.filter(({ el, size, next }) => next < size && el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('tabs'))
  still.forEach(({ el, size }) => { el.style.overflowWrap = 'anywhere'; if (el.clientWidth > 110) el.style.fontSize = `${Math.max(10.5, size * 0.88)}px` })
  labels.forEach((el) => done.set(el, mark(el)))
}

export function installFitWords() {
  let last = 0
  let timer = 0
  const soon = () => {
    window.clearTimeout(timer)
    const wait = 120 - (performance.now() - last)
    if (wait > 0) { timer = window.setTimeout(soon, wait); return }
    fit()
    last = performance.now()
  }
  new MutationObserver(soon).observe(document.getElementById('root')!, { childList: true, characterData: true, subtree: true })
  window.addEventListener('resize', () => fit(true))
  void document.fonts?.ready.then(() => fit(true))
}
