import { Check, Flag } from 'lucide-react'
import { useMemo } from 'react'
import { fmt, useApp } from '../../state'
import type { Fit, State } from './fit'
import { BRANCHES, schemeIcon } from './kinds'

const W = 360
const SIZE = 47
const PITCH = 52
const TOP = 42

interface Bough { key: string; side: number; x: number; y: number; h: number; rows: number; fruits: { row: Fit; x: number; y: number }[] }

function grow(fits: Fit[]): { boughs: Bough[]; crown: number } {
  const groups = BRANCHES.map(([key, kinds]) => ({ key, rows: fits.filter((row) => kinds.includes(row.plan.category)) }))
  const boughs: Bough[] = []
  let y = 26
  for (let i = 0; i < groups.length; i += 2) {
    const pair = groups.slice(i, i + 2)
    const h = TOP + Math.max(1, ...pair.map((group) => Math.ceil(group.rows.length / 3))) * PITCH + 8
    pair.forEach((group, side) => {
      const x = side ? 183 : 5
      const fruits = group.rows.map((row, n) => {
        const inLine = Math.min(3, group.rows.length - Math.floor(n / 3) * 3)
        return { row, x: x + 86 + ((n % 3) - (inLine - 1) / 2) * 53, y: y + TOP + Math.floor(n / 3) * PITCH + SIZE / 2 + (n % 3 === 1 ? 4 : 0) }
      })
      boughs.push({ key: group.key, side, x, y, h, rows: Math.ceil(group.rows.length / 3), fruits })
    })
    y += h - 2
  }
  return { boughs, crown: y }
}

/** A soft leafy cloud around a box. */
function cloud(x: number, y: number, w: number, h: number): number[][] {
  const r = 17
  const along = (from: number, to: number): number[] => Array.from({ length: Math.max(1, Math.round((to - from) / 27)) + 1 }, (_, i) => from + ((to - from) * i) / Math.max(1, Math.round((to - from) / 27)))
  return [...along(x + r, x + w - r).flatMap((at) => [[at, y + r - 4], [at, y + h - r + 4]]), ...along(y + r, y + h - r).flatMap((at) => [[x + r - 3, at], [x + w - r + 3, at]])]
}

export function Fruit({ state, size = 26 }: { state: State; size?: number }) {
  return <svg className={`sc-fruit-art ${state}`} viewBox="0 0 48 48" width={size} height={size} aria-hidden>
    <path className="skin" d="M25 6C36 5 44 14 43 26 42 38 34 45 23 44 11 43 4 36 5 26 6 15 14 7 25 6Z" />
    {state !== 'grey' && <path className="shine" d="M12 24C12 17 16 13 21 12" />}
    <path className="stalk" d="M25 7C25 4 26 2 28 1" /><path className="blade" d="M26 6C29 1 36 1 39 4 35 8 30 9 26 6Z" />
  </svg>
}

export function Tree({ fits, applied, onPick, onBranch }: { fits: Fit[]; applied: Set<string>; onPick: (row: Fit) => void; onBranch: (key: string) => void }) {
  const { t, tr } = useApp()
  const { boughs, crown } = useMemo(() => grow(fits), [fits])
  const H = crown + 78
  const ripe = fits.filter((row) => row.state === 'ripe').length
  const at = (x: number, y: number, w: number, h = w) => ({ left: `${((x - w / 2) / W) * 100}%`, top: `${((y - h / 2) / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` })
  const word: Record<State, string> = { ripe: t.sc_ripe, green: t.sc_green, grey: t.sc_grey }
  return <div className="sc-tree" style={{ aspectRatio: `${W} / ${H}` }} role="group" aria-label={t.sc_treeLabel}>
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <ellipse className="ground" cx="180" cy={H - 12} rx="172" ry="11" />
      <g className="leaves"><ellipse cx="180" cy="42" rx="134" ry="38" /><rect x="60" y="40" width="240" height={crown - 60} />{boughs.map((bough) => <g key={bough.key}>{cloud(bough.x, bough.y, 172, bough.h).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={17 + (i % 3) * 1.5} />)}<rect x={bough.x + 8} y={bough.y + 8} width="156" height={bough.h - 16} rx="16" /></g>)}</g>
      <g className="shade">{boughs.map((bough) => <path key={bough.key} d={`M${bough.x + 14} ${bough.y + bough.h - 6}q12 11 24 0t24 0 24 0 24 0 24 0 24 0`} />)}</g>
      <path className="trunk" d={`M158 ${H - 11}C171 ${H - 40} 170 ${crown - 40} 177 62L183 62C190 ${crown - 40} 189 ${H - 40} 204 ${H - 11}C193 ${H - 16} 187 ${H - 12} 181 ${H - 9} 175 ${H - 14} 168 ${H - 13} 158 ${H - 11}Z`} />
      {boughs.map((bough) => <g key={bough.key} className="limb">{Array.from({ length: bough.rows }, (_, i) => { const y = bough.y + TOP + i * PITCH; const out = bough.side ? 1 : -1; return <path key={i} d={`M180 ${y + 24}C${180 + out * 8} ${y + 4} ${180 + out * 30} ${y - 1} ${180 + out * 80} ${y + 1}S${180 + out * 140} ${y + 3} ${180 + out * 156} ${y - 3}`} /> })}</g>)}
      <g className="grass">{[24, 58, 92, 250, 292, 334].map((x) => <path key={x} d={`M${x} ${H - 14}q-2 -8 -6 -11M${x} ${H - 14}q0 -9 1 -14M${x} ${H - 14}q3 -7 7 -9`} />)}</g>
    </svg>
    {boughs.map((bough) => <button type="button" key={bough.key} className="sc-bough" style={at(bough.x + 86, bough.y + 20, 164, 36)} onClick={() => onBranch(bough.key)}><span>{t[bough.key as 'stage_money']}</span></button>)}
    {boughs.flatMap((bough) => bough.fruits.map(({ row, x, y }) => {
      const Icon = schemeIcon(row.plan)
      return <button type="button" key={row.plan.id} className={`sc-fruit ${row.state}`} style={at(x, y, SIZE)} aria-label={`${tr(row.plan.name)}, ${word[row.state]}`} title={tr(row.plan.name)} onClick={() => onPick(row)}>
        <Fruit state={row.state} /><Icon size={18} strokeWidth={1.9} />{applied.has(row.plan.id) && <i aria-hidden><Flag size={10} /></i>}</button>
    }))}
    <div className="sc-basket" style={at(278, H - 36, 74, 42)} role="img" aria-label={fmt(t.sc_basket, { n: ripe })}><Check size={16} /><span>{ripe}</span></div>
  </div>
}
