import { Sprout, Volume2, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import { fmt } from '../lib/i18n'
import { api } from '../lib/api'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'
import { hush, speakOnce } from './Ui'

export interface TourStep {
  /** What to point at: a selector on the page. */
  target: string
  title: string
  body: string
}
type Box = { top: number; left: number; width: number; height: number }

const PAD = 8
const GAP = 14
const EDGE = 16

function visible(target: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(target)].find((node) => { const rect = node.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 }) ?? null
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

/** Points at the parts of a page one after the other and says what each is for. Moves on by itself while it can be heard. */
export function Tour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const { t, language } = useApp()
  const { hold } = useVoice()
  const [all, setAll] = useState<TourStep[] | null>(null)
  const [index, setIndex] = useState(0)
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

  // The page may still be loading what the steps point at.
  useEffect(() => {
    let tries = 0
    const timer = window.setInterval(() => {
      const here = steps.filter((item) => visible(item.target))
      if (here.length < steps.length && (tries += 1) < 8) return
      window.clearInterval(timer)
      if (here.length) setAll(here)
      else onDone()
    }, 150)
    return () => window.clearInterval(timer)
  }, [])

  const clips = useRef(new Map<number, Promise<string>>())
  const [busy, setBusy] = useState(false)
  useEffect(() => { const goOn = hold(); return () => { hush(); goOn() } }, [hold])
  useEffect(() => {
    if (!all) return
    let live = true
    let timer = 0
    const clip = (at: number) => {
      if (!clips.current.has(at) && all[at]) { const made = api.speak(all[at].body, language); made.catch(() => undefined); clips.current.set(at, made) }
      return clips.current.get(at)
    }
    const now = clip(index)
    clip(index + 1)
    setBusy(true)
    void speakOnce(all[index].body, language, now).then((heard) => {
      if (!live) return
      setBusy(false)
      if (heard) timer = window.setTimeout(() => (index < all.length - 1 ? setIndex(index + 1) : onDone()), 700)
    })
    return () => { live = false; window.clearTimeout(timer) }
  }, [all, index, language])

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
          {busy ? <Volume2 size={17} color="var(--forest)" /> : <Sprout size={17} color="var(--forest)" />}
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
