import { rupee } from '../../lib/format'
import type { StringKey } from '../../lib/i18n'
import type { PricePoint } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useDrag } from '../crops/lib'

const [TOP, FOOT, BINS] = [22, 350, 26]

/** Prices from low to high. Each bar is how many past days had that price; the hand is the farmer's target. */
export function Ladder({ line, now, target, msp, direction, onTarget, range }: { line: PricePoint[]; now: number; target: number; msp?: number; direction: string; onTarget: (price: number) => void; range: [number, number, number] }) {
  const { t } = useApp()
  const [low, high, step] = range
  const y = (price: number) => FOOT - ((Math.min(high, Math.max(low, price)) - low) / (high - low)) * (FOOT - TOP)
  const drag = useDrag((_, at) => onTarget(Math.min(high, Math.max(low, Math.round((low + ((FOOT - at) / (FOOT - TOP)) * (high - low)) / step) * step))))
  const size = (high - low) / BINS
  const counts = Array<number>(BINS).fill(0)
  line.forEach((point) => { counts[Math.min(BINS - 1, Math.max(0, Math.floor((point.modal - low) / size)))] += 1 })
  const most = Math.max(1, ...counts)
  const tall = (FOOT - TOP) / BINS
  const meets = (price: number) => (direction === 'above' ? price >= target : price <= target)
  const [at, today] = [y(target), y(now)]
  const mark = msp && msp > low && msp < high ? y(msp) : null
  return <svg className="al-ladder" viewBox="0 0 340 372" role="group" aria-label={t.alertsTitle}>
    <rect x="78" y={TOP - 12} width="26" height={FOOT - TOP + 24} rx="13" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.5" />
    <rect x="83" y={today} width="16" height={FOOT + 7 - today} rx="8" fill="var(--sage)" />
    {counts.map((count, i) => count > 0 && <rect key={i} x="112" y={FOOT - (i + 1) * tall + 1.2} width={Math.max(3, (count / most) * 122)} height={tall - 2.4} rx="3.5" fill={meets(low + (i + 0.5) * size) ? 'var(--sage)' : '#dfe0d3'} />)}
    {[0, 0.25, 0.5, 0.75, 1].map((share) => { const price = low + share * (high - low); return Math.abs(y(price) - today) > 24 && <text key={share} x="68" y={y(price) + 4} textAnchor="end" className="al-tick">{rupee(price)}</text> })}
    {mark && <g><path d={`M74 ${mark}H234`} stroke="var(--sun)" strokeWidth="2" strokeDasharray="4 4" />{Math.abs(mark - at) > 22 && <text x="240" y={mark + 4} className="al-msp">{t.msp} {rupee(msp)}</text>}</g>}
    <g><path d={`M72 ${today}H106`} stroke="var(--forest)" strokeWidth="3" strokeLinecap="round" /><text x="66" y={today - 1} textAnchor="end" className="al-now">{rupee(now)}</text><text x="66" y={today + 12} textAnchor="end" className="al-tick">{t.today}</text></g>
    <g className="al-hand" style={{ transform: `translateY(${at}px)` }}>
      <path d="M74 0H246" stroke="var(--clay)" strokeWidth="2.5" />
      <path d="M240 0L254 -19Q256 -22 260 -22H326Q334 -22 334 -14V14Q334 22 326 22H260Q256 22 254 19Z" fill="var(--clay)" />
      <text x="293" y="5.5" textAnchor="middle">{rupee(target)}</text>
    </g>
    <rect {...drag} x="74" y={at - 30} width="266" height="60" fill="transparent" role="slider" tabIndex={0} aria-label={t.al_target} aria-valuemin={low} aria-valuemax={high} aria-valuenow={target} aria-valuetext={fmt(t.al_forQuintal, { price: rupee(target) })}
      onKeyDown={(event) => { const move = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step }[event.key]; if (move) { event.preventDefault(); onTarget(Math.min(high, Math.max(low, target + move))) } }} />
  </svg>
}

/** How many past market days met the target, in all and for each year. */
export function countDays(line: PricePoint[], target: number, direction: string) {
  const met = (point: PricePoint) => (direction === 'above' ? point.modal >= target : point.modal <= target)
  const years = [...new Set(line.map((point) => point.day.slice(0, 4)))].map((year) => { const rows = line.filter((point) => point.day.startsWith(year)); return { year, all: rows.length, met: rows.filter(met).length } })
  return { all: line.length, met: line.filter(met).length, last: [...line].reverse().find(met)?.day, years }
}
export const WAYS: ['above' | 'below', StringKey][] = [['above', 'goesAbove'], ['below', 'goesBelow']]
