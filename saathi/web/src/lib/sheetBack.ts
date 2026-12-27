/** Phone Back closes the open sheet first. Each open sheet holds one step of the history. */
const open: (() => void)[] = []
let own = 0
let timer = 0
const depth = () => Number(history.state?.sheet ?? 0)

function settle() {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    const extra = depth() - open.length
    if (extra > 0) { own += 1; history.go(-extra) } else for (let n = depth() + 1; n <= open.length; n += 1) history.pushState({ ...history.state, sheet: n }, '')
  })
}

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
  if (own > 0) { own -= 1; return true }
  if (open.length <= depth()) return false
  open.pop()?.()
  return true
}
