/** Phone Back closes the open sheet first, then goes one page back. Each open page and sheet holds one step of the history. */
const open: (() => void)[] = []
let own = 0
let pages = 0
let timer = 0
const depth = () => Number(history.state?.sheet ?? 0)

function settle() {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    const step = Number(history.state?.step ?? 0)
    const extra = step === pages ? depth() - open.length : depth() + Math.max(0, step - pages)
    if (extra > 0) { own += 1; history.go(-extra); return }
    for (let n = step + 1; n <= pages; n += 1) history.pushState({ step: n }, '')
    for (let n = depth() + 1; n <= open.length; n += 1) history.pushState({ ...history.state, sheet: n }, '')
  })
}

/** How many steps back there are from the open page. */
export function holdPages(count: number) { pages = count; settle() }

export function holdBack(close: () => void) {
  open.push(close)
  settle()
  return () => {
    const at = open.indexOf(close)
    if (at >= 0) open.splice(at, 1)
    settle()
  }
}

/** True when this step back only closed a sheet, so the page must stay. */
export function closedSheet() {
  if (own > 0) { own -= 1; settle(); return true }
  if (open.length <= depth()) return false
  open.pop()?.()
  return true
}
