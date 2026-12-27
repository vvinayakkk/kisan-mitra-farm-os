import { useMemo } from 'react'
import { Icon } from '../../components/Glyph'
import { CATEGORY_ART, cropArt } from '../../lib/art'
import { rupee, short } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { flow, type Stream } from './sums'

const W = 360
const ROW = 62
const MID = 176
const FULL = 78
const at = (y: number) => MID + Math.sin(y / 58) * 9
const thread = (from: number, to: number, off: number) => Array.from({ length: Math.max(2, Math.ceil((to - from) / 12)) }, (_, i) => { const y = Math.min(to, from + i * 12); return `${i ? 'L' : 'M'}${(at(y) + off + Math.sin(y / 21 + off) * 2.5).toFixed(1)} ${y.toFixed(1)}` }).join('')

/** Income joins from the left, costs branch off to the right, what is left collects in the pond. Every width is in proportion to the money. */
export function River({ ins, outs, onPick, isCrop }: { ins: Stream[]; outs: Stream[]; onPick: (kind: 'income' | 'expense', stream: Stream) => void; isCrop: (id: string) => boolean }) {
  const { t, cropName } = useApp()
  const { joining, leaving, left } = useMemo(() => flow(ins, outs, FULL), [ins, outs])
  const top = 12
  const bend = top + Math.max(1, joining.length) * ROW + 14
  const low = bend + Math.max(1, leaving.length) * ROW + 12
  const H = low + 128
  const levels = [{ y: top + 56, w: joining[0]?.wide ?? 0 }, ...joining.slice(1).map((one, i) => ({ y: top + (i + 1) * ROW + 56, w: one.after })), ...leaving.map((one, i) => ({ y: bend + (i + 1) * ROW, w: one.after }))]
  const width = (y: number) => { const next = levels.findIndex((level) => level.y >= y); if (next < 0) return levels.at(-1)!.w; if (!next) return levels[0].w; const [from, to] = [levels[next - 1], levels[next]]; const share = (y - from.y) / (to.y - from.y || 1); return from.w + (to.w - from.w) * share * share * (3 - 2 * share) }
  const steps = Array.from({ length: Math.ceil((low + 26 - levels[0].y) / 6) + 1 }, (_, i) => Math.min(low + 26, levels[0].y + i * 6))
  const bank = (side: 1 | -1, list: number[]) => list.map((y) => `${(at(y) + (side * width(y)) / 2).toFixed(1)} ${y}`).join('L')
  const trunk = joining.length ? `M${bank(-1, steps)}L${bank(1, [...steps].reverse())}Z` : ''
  const shore = (side: 1 | -1, list: number[]) => list.map((y) => `${(at(y) + side * (56 + Math.sin(y / 33 + side) * 5)).toFixed(1)} ${y}`).join('L')
  const land = Array.from({ length: Math.ceil((low + 20) / 10) + 1 }, (_, i) => i * 10)
  const box = (x: number, y: number, w: number) => ({ left: `${(x / W) * 100}%`, top: `${((y - ROW / 2) / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(ROW / H) * 100}%` })
  const name = (key: string, income: boolean) => (income && isCrop(key) ? cropName(key) : t[`cat_${key}` as 'cat_seed'] ?? key)
  return <div className="mn-river" role="group" aria-label={t.mn_riverLabel}><div style={{ aspectRatio: `${W} / ${H}` }}>
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <path className="valley" d={`M${shore(-1, land)}L${shore(1, [...land].reverse())}Z`} />
      <g className="reeds">{land.filter((y) => y % 90 === 40).flatMap((y, i) => { const x = at(y) + (i % 2 ? 47 : -47); return <path key={y} d={`M${x} ${y}q-2 -8 -6 -11M${x} ${y}q0 -9 1 -14M${x} ${y}q3 -7 7 -9`} /> })}</g>
      {leaving.map((one, i) => { const y = bend + i * ROW + 26; const d = `M${at(y - 34)} ${y - 34}C${at(y - 34)} ${y} ${MID + 24} ${y} ${MID + 74} ${y}`; return <g key={one.key}><path className={`branch ${one.dry ? 'dry' : ''}`} d={d} strokeWidth={Math.max(3, one.wide)} />{!one.dry && <path className="ripple" d={d} />}</g> })}
      {trunk && <path className="water" d={trunk} />}
      {joining.map((one, i) => { const y = top + i * ROW + 24; const d = `M${MID - 70} ${y}C${MID - 26} ${y} ${at(y + 34)} ${y} ${at(y + 34)} ${y + 34}`; return <g key={one.key}><path className="stream" d={d} strokeWidth={Math.max(3, one.wide)} /><path className="ripple" d={d} /></g> })}
      {trunk && [-0.26, 0.04, 0.3].map((off) => <path key={off} className="ripple long" d={thread(levels[0].y + 6, left > 0 ? low + 36 : low - 30, off * Math.max(...levels.map((level) => level.w)) * 0.8)} />)}
      {left >= 0 ? <g><ellipse className="shore" cx={MID} cy={low + 66} rx="132" ry="50" /><ellipse className="pond" cx={MID} cy={low + 66} rx="121" ry="42" />{[0, 1].map((n) => <path key={n} className="wave" d={`M${MID - 76 + n * 88} ${low + 94 - n * 58}q9 -6 18 0t18 0`} />)}</g>
        : <g><ellipse className="shore" cx={MID} cy={low + 66} rx="132" ry="50" /><ellipse className="cracked" cx={MID} cy={low + 66} rx="121" ry="42" /><path className="crack" d={`M${MID - 92} ${low + 52}l20 12 -8 14M${MID + 88} ${low + 48}l-18 14 12 16M${MID - 30} ${low + 98}l10 -9 14 8`} /></g>}
    </svg>
    {!joining.length && <p className="mn-side in" style={box(0, top + 26, 130)}>{t.mn_noIncome}</p>}
    {joining.map((one, i) => <button type="button" key={one.key} className="mn-side in" style={box(0, top + i * ROW + 24, 108)} aria-label={`${t.income}: ${name(one.key, true)}, ${rupee(one.amount)}`} onClick={() => onPick('income', one)}><i><Icon name={isCrop(one.key) ? cropArt(one.key) : CATEGORY_ART[one.key] ?? 'coins'} size={18} /></i><span>{name(one.key, true)}<b>{short(one.amount)}</b></span></button>)}
    {!leaving.length && <p className="mn-side out" style={box(236, bend + 26, 124)}>{t.mn_noCost}</p>}
    {leaving.map((one, i) => <button type="button" key={one.key} className="mn-side out" style={box(238, bend + i * ROW + 26, 122)} aria-label={`${t.expense}: ${name(one.key, false)}, ${rupee(one.amount)}`} onClick={() => onPick('expense', one)}><i><Icon name={CATEGORY_ART[one.key] ?? 'wallet'} size={18} /></i><span>{name(one.key, false)}<b>{short(one.amount)}</b></span></button>)}
    <div className={`mn-pond ${left < 0 ? 'short' : ''}`} style={{ left: `${((MID - 100) / W) * 100}%`, width: `${(200 / W) * 100}%`, top: `${((low + 30) / H) * 100}%`, height: `${(72 / H) * 100}%` }} role="status"><small>{left < 0 ? t.mn_short : t.mn_left}</small><b>{rupee(Math.abs(left))}</b></div>
  </div>{left < 0 && <p className="small center">{fmt(t.mn_dryNote, { a: rupee(-left) })}</p>}</div>
}
