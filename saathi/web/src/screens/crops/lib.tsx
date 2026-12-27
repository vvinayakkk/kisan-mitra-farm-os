import { Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useData } from '../../lib/api'
import { addDays, gap, todayIso } from '../../lib/format'
import type { CropInfo, Soil, Ticker } from '../../lib/types'
import { useApp } from '../../state'

export interface Board { rows: Ticker[]; as_of: string; source: { name: string; url: string } }
export const usePrices = () => {
  const { data } = useData<Board>('/market/board')
  return { board: data, priceOf: (crop: string) => data?.rows.find((row) => row.crop === crop)?.price ?? null }
}

export const monthOf = (day: string) => Number(day.slice(5, 7))
export const middle = (info: CropInfo) => (info.yield_q_acre[0] + info.yield_q_acre[1]) / 2
export const litresOf = (mm: number, acres: number) => mm * 4046.86 * acres
export const sowMonths = (info: CropInfo) => new Set(info.seasons.flatMap((season) => season.sow))
export const cutMonths = (info: CropInfo) => new Set(info.seasons.flatMap((season) => season.harvest))
export const soilFit = (info: CropInfo, soil?: Soil | null) => (soil?.ph ? soil.ph >= info.ph[0] - 0.3 && soil.ph <= info.ph[1] + 0.3 : null)
export const worth = (info: CropInfo, price: number | null, acres: number) => ({
  cost: info.cost_acre * acres, income: price === null ? null : price * middle(info) * acres, left: price === null ? null : (price * middle(info) - info.cost_acre) * acres,
})

export function stagesFrom(info: CropInfo, sown: string) {
  let at = sown
  return info.stages.map((stage) => { const from = at; at = addDays(at, stage.days); return { ...stage, from, to: at } })
}

/** The first day from today that falls in one of the crop's usual sowing months. */
export function nextSowing(info: CropInfo) {
  const months = sowMonths(info)
  const today = todayIso()
  if (months.has(monthOf(today))) return today
  let day = today
  for (let i = 0; i < 12; i += 1) {
    const next = new Date(`${day.slice(0, 7)}-01T12:00:00`)
    next.setMonth(next.getMonth() + 1)
    day = next.toISOString().slice(0, 10)
    if (months.has(monthOf(day))) return day
  }
  return today
}

export const shareOf = (from: string, to: string, day: string) => gap(from, day) / (gap(from, to) || 1)

/** Follows a finger over an SVG and gives the place in the drawing's own units. */
export function useDrag(onMove: (x: number, y: number) => void, onEnd?: () => void) {
  const held = useRef(false)
  const at = (event: PointerEvent<Element>) => {
    const svg = (event.currentTarget as SVGElement).ownerSVGElement ?? (event.currentTarget as SVGSVGElement)
    const matrix = svg.getScreenCTM()
    if (!matrix) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    onMove(point.x, point.y)
  }
  const stop = () => { if (held.current) { held.current = false; onEnd?.() } }
  return {
    onPointerDown: (event: PointerEvent<Element>) => { held.current = true; event.currentTarget.setPointerCapture(event.pointerId); at(event) },
    onPointerMove: (event: PointerEvent<Element>) => { if (held.current) at(event) },
    onPointerUp: stop, onPointerCancel: stop, style: { touchAction: 'none', cursor: 'grab' } as const,
  }
}

export const press = (act: () => void) => ({
  role: 'button', tabIndex: 0, onClick: act,
  onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); act() } },
})

/** A line that says what was done, with one tap to take it back. */
export function useUndo(): [ReactNode, (text: string, back: () => Promise<unknown>) => void] {
  const { t, toast, refresh } = useApp()
  const [last, setLast] = useState<{ text: string; back: () => Promise<unknown> } | null>(null)
  useEffect(() => {
    if (!last) return
    const timer = window.setTimeout(() => setLast(null), 7000)
    return () => window.clearTimeout(timer)
  }, [last])
  const bar = last && <div className="cr-undo" role="status"><span>{last.text}</span><button type="button" onClick={() => { const { back } = last; setLast(null); void back().then(refresh).then(() => toast(t.takenBack)).catch(() => toast(t.tryAgain)) }}><Undo2 size={16} />{t.undo}</button></div>
  return [bar, (text, back) => setLast({ text, back })]
}

/** A one-line hint that goes away for good after the first use. */
export function useHint(name: string): [boolean, () => void] {
  const key = `km.hint.${name}`
  const [on, setOn] = useState(() => localStorage.getItem(key) === null)
  return [on, () => { if (on) { localStorage.setItem(key, '1'); setOn(false) } }]
}
