import { Sprout, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import { fmt } from '../lib/i18n'
import { useApp } from '../state'

export interface TourStep {
  target: string
  title: string
  body: string
}
type Box = { top: number; left: number; width: number; height: number }

const PAD = 8
const GAP = 14
const EDGE = 16

function visible(target: string): HTMLElement | null {
  const node = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
  if (!node) return null
  const rect = node.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0 ? node : null
}

function measure(node: HTMLElement): Box {
  const rect = node.getBoundingClientRect()
  return { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
}

function place(box: Box, card: { width: number; height: number }) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const below = box.top + box.height + GAP
  const above = box.top - GAP - card.height
  const top = below + card.height <= vh - EDGE ? below : above >= EDGE ? above : Math.max(EDGE, vh - card.height - EDGE)
  const left = Math.min(Math.max(box.left + box.width / 2 - card.width / 2, EDGE), vw - card.width - EDGE)
  const under = top >= below || (top < below && top > above && top + card.height / 2 > box.top + box.height / 2)
  return { top, left, arrowLeft: Math.min(Math.max(box.left + box.width / 2 - left, 24), card.width - 24), under }
}

export function Tour({ steps, onDone, activeIndex, onIndexChange }: {
  steps: TourStep[]
  onDone: () => void
  activeIndex?: number
  onIndexChange?: (index: number) => void
}) {
  const { t } = useApp()
  const [available, setAvailable] = useState<TourStep[] | null>(null)
  const [ownIndex, setOwnIndex] = useState(0)
  const all = activeIndex === undefined ? available : steps
  const index = activeIndex ?? ownIndex
  const setIndex = onIndexChange ?? setOwnIndex
  const maskId = useId()
  const [box, setBox] = useState<Box | null>(null)
  const [size, setSize] = useState({ width: 340, height: 200 })
  const card = useRef<HTMLDivElement>(null)
  const step = all?.[index]

  const update = useCallback(() => {
    const node = step && visible(step.target)
    if (node) setBox(measure(node))
  }, [step])

  useLayoutEffect(() => {
    const node = step && visible(step.target)
    if (!node) return
    const tall = node.getBoundingClientRect().height > window.innerHeight * 0.38
    node.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'smooth' })
    setBox(measure(node))
    let frames = 0
    let raf = 0
    const settle = () => {
      setBox(measure(node))
      if ((frames += 1) < 40) raf = requestAnimationFrame(settle)
    }
    raf = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(raf)
  }, [step])

  useLayoutEffect(() => {
    if (card.current) setSize({ width: card.current.offsetWidth, height: card.current.offsetHeight })
  }, [index, box?.width])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onDone()
    window.addEventListener('scroll', update, { passive: true, capture: true })
    window.addEventListener('resize', update)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
      window.removeEventListener('keydown', onKey)
    }
  }, [update, onDone])

  useLayoutEffect(() => {
    if (activeIndex !== undefined) return
    const timer = window.setTimeout(() => setAvailable(steps.filter((item) => visible(item.target))), 60)
    return () => window.clearTimeout(timer)
  }, [activeIndex, steps])

  useEffect(() => {
    if (all && all.length === 0) onDone()
  }, [all, onDone])

  if (!all || !step || !box) return null
  const last = index === all.length - 1
  const spot = place(box, size)

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={step.title}>
      <svg className="tour-mask" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="#fff" />
            <rect x={box.left} y={box.top} width={box.width} height={box.height} rx="20" fill="#000" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(24, 30, 24, 0.62)" mask={`url(#${maskId})`} />
      </svg>
      <div className="tour-ring" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
      <div ref={card} className="tour-card" style={{ top: spot.top, left: spot.left }}>
        <span className={`tour-arrow ${spot.under ? 'up' : 'down'}`} style={{ left: spot.arrowLeft }} />
        <div className="row" style={{ gap: 8 }}>
          <Sprout size={17} color="var(--forest)" />
          <span className="small strong grow">{all.length > 1 ? fmt(t.tourLabel, { n: index + 1, total: all.length }) : t.guideLabel}</span>
          <button className="icon-btn" style={{ width: 32, height: 32, marginRight: -8 }} onClick={onDone} aria-label={t.skipTour}>
            <X size={18} />
          </button>
        </div>
        <div className="subtitle" style={{ marginTop: 10, fontSize: 18 }}>{step.title}</div>
        <p className="body" style={{ marginTop: 6, fontSize: 14.5 }}>{step.body}</p>
        {all.length > 1 && (
        <div className="tour-dots" aria-hidden="true">
          {all.map((item, i) => (
            <i key={item.target} className={i === index ? 'on' : ''} />
          ))}
        </div>
        )}
        <div className="row" style={{ marginTop: 14, gap: 8 }}>
          {!last && (
            <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={onDone}>
              {t.skipTour}
            </button>
          )}
          <span className="grow" />
          {index > 0 && (
            <button className="btn soft sm" onClick={() => setIndex(index - 1)}>
              {t.back}
            </button>
          )}
          <button className="btn sm" onClick={() => (last ? onDone() : setIndex(index + 1))}>
            {last ? t.finishTour : t.next}
          </button>
        </div>
      </div>
    </div>
  )
}
