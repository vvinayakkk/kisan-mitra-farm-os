import type { ReactNode } from 'react'
import type { Disease } from '../../lib/types'

export type Part = 'leaf' | 'under' | 'stem' | 'root' | 'flower' | 'fruit' | 'whole'
export type LookName = 'spots' | 'rings' | 'yellow' | 'powder' | 'mould' | 'holes' | 'curl' | 'wilt' | 'rot' | 'insects' | 'rust' | 'streaks' | 'small' | 'broken'
export interface Seen { part: Part; look: LookName }
export type Problem = Disease & { marks?: (Seen & { sign: number })[]; wet?: boolean }
export const PARTS: Part[] = ['leaf', 'under', 'stem', 'flower', 'fruit', 'root', 'whole']
export const LOOKS: LookName[] = ['spots', 'rings', 'yellow', 'powder', 'mould', 'rust', 'streaks', 'holes', 'insects', 'curl', 'wilt', 'rot', 'small', 'broken']

export interface Hit { problem: Problem; points: number; full: number; signs: number[] }
const close = (a: Part, b: Part) => a === b || [a, b].every((part) => part === 'leaf' || part === 'under') || [a, b].includes('whole')

/** Ranks the problems by how many of the farmer's signs the book also names; the same part counts more than the same look elsewhere. */
export function rank(problems: Problem[], seen: Seen[]): Hit[] {
  return problems.map((problem) => {
    const signs = new Set<number>()
    let [points, full] = [0, 0]
    for (const one of seen) {
      const same = (problem.marks ?? []).filter((mark) => mark.look === one.look)
      const exact = same.filter((mark) => mark.part === one.part)
      const near = same.filter((mark) => close(mark.part, one.part))
      const best = exact.length ? exact : near.length ? near : same
      points += exact.length ? 5 : near.length ? 3 : same.length ? 1 : 0
      if (exact.length) full += 1
      best.forEach((mark) => signs.add(mark.sign))
    }
    return { problem, points, full, signs: [...signs] }
  }).filter((hit) => hit.points > 0).sort((a, b) => b.points - a.points)
}

const Bug = ({ turn }: { turn: number }) => <g transform={`rotate(${turn})`}><path d="M-5-3-9-6M-5 0H-10M-5 3-9 6M5-3 9-6M5 0H10M5 3 9 6" stroke="#2f2a22" strokeWidth="1.300" /><ellipse rx="5" ry="7.500" fill="#3b332a" /><path d="M0-6V7" stroke="#8b7a5c" strokeWidth="1.200" /><circle cy="-8" r="3" fill="#2f2a22" /></g>

/** What a sign looks like, drawn at each given spot. */
export function Marks({ look, at, size = 1 }: { look: LookName; at: [number, number][]; size?: number }) {
  const one = (i: number): ReactNode => {
    switch (look) {
      case 'spots': return <><circle r={8 - (i % 3)} fill="#e3c766" /><circle r={5.4 - (i % 3) * 0.8} fill="#6b3f22" /></>
      case 'rings': return <><circle r="11" fill="#b98a55" /><circle r="11" fill="none" stroke="#5f3a20" strokeWidth="1.800" /><circle r="7" fill="none" stroke="#5f3a20" strokeWidth="1.600" /><circle r="3" fill="#5f3a20" /></>
      case 'yellow': return <ellipse rx={15 - (i % 3) * 3} ry={10 - (i % 2) * 2} transform={`rotate(${i * 38})`} fill="#f0d53c" opacity=".9" />
      case 'powder': return <g fill="#fff">{Array.from({ length: 14 }, (_, n) => <circle key={n} cx={Math.cos(n * 2.4) * (2 + n * 0.85)} cy={Math.sin(n * 2.4) * (2 + n * 0.75)} r={2.2 - (n % 3) * 0.5} opacity=".94" />)}</g>
      case 'mould': return <g><ellipse rx="13" ry="9" fill="#7c8378" opacity=".55" />{Array.from({ length: 11 }, (_, n) => <circle key={n} cx={Math.cos(n * 2.1) * (3 + n * 0.8)} cy={Math.sin(n * 2.1) * (2 + n * 0.55)} r="2.600" fill={n % 2 ? '#eef0ea' : '#c9cec4'} />)}</g>
      case 'holes': return <ellipse rx={8 - (i % 3) * 1.6} ry={6.5 - (i % 2) * 1.6} transform={`rotate(${i * 47})`} fill="#fbfaf5" stroke="#8a6236" strokeWidth="2" />
      case 'insects': return <Bug turn={i * 63} />
      case 'rust': return <g fill="#c8641f">{Array.from({ length: 9 }, (_, n) => <circle key={n} cx={Math.cos(n * 2.4) * (3 + n * 1.3)} cy={Math.sin(n * 2.4) * (2 + n * 1.1)} r={2.1 - (n % 3) * 0.4} />)}</g>
      case 'streaks': return <path d={`M-15 ${2 + (i % 2)}C-6-2 6 3 15-2`} stroke={i % 2 ? '#fbf3cf' : '#d9c07a'} strokeWidth="3.600" fill="none" strokeLinecap="round" />
      case 'rot': return <g><path d="M-14 1C-14-9-4-11 3-10 13-9 15 0 11 7 6 12-12 12-14 1Z" fill="#54321f" /><path d="M-7-3C-3-7 3-6 6-4" stroke="#a6805c" strokeWidth="2.200" fill="none" strokeLinecap="round" /><circle cx="4" cy="4" r="2" fill="#2f1b10" /></g>
      case 'broken': return <path d="M-13-5-4-1-7 4 4 3 2 9 13 6" stroke="#5e3c22" strokeWidth="2.800" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      default: return null
    }
  }
  return <g className="dr-marks">{at.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${size})`}>{one(i)}</g>)}</g>
}

const SPOTS: Record<Part, [number, number][]> = {
  leaf: [[45, 74], [62, 55], [80, 42], [72, 72], [48, 54], [91, 31]], under: [[45, 74], [62, 55], [80, 42], [72, 72], [48, 54]], stem: [[60, 36], [60, 62], [61, 88]],
  root: [[48, 70], [70, 62], [60, 88]], flower: [[42, 46], [78, 48], [60, 82]], fruit: [[48, 58], [72, 66], [56, 84]], whole: [[36, 44], [82, 40], [60, 28], [78, 70], [42, 72]],
}
const LEAF = 'M22 96C18 56 48 18 102 16 104 66 74 104 22 96Z'
const CURLED = 'M22 96C6 74 26 58 36 52 30 34 56 30 62 32 66 14 94 14 100 24 88 26 92 40 96 48 84 48 86 66 82 74 68 70 66 88 58 94 46 84 34 96 22 96Z'
const VEINS = 'M22 96C48 78 74 50 102 16M42 80C40 66 44 54 50 46M58 65C58 52 62 40 70 32M50 74C62 76 74 72 82 66M68 55C78 56 88 50 96 42'

/** A large close-up of one plant part carrying one sign. */
export function Swatch({ part, look, tone = '#d7372f', size = 76 }: { part: Part; look?: LookName; tone?: string; size?: number }) {
  const clip = `dr-${part}-${look ?? 'fine'}`
  const sick = look === 'wilt' ? '#a3a05a' : look === 'rot' ? '#7f9560' : ''
  const green = sick || (part === 'under' ? '#a9c792' : '#6b9a58')
  const outline = look === 'curl' && (part === 'leaf' || part === 'under') ? CURLED : LEAF
  const bend = look === 'wilt' ? 'translate(-14 6) rotate(34 60 60)' : look === 'small' ? 'translate(33 42) scale(.46)' : look === 'curl' && part !== 'leaf' && part !== 'under' ? 'skewX(-16) translate(18 0)' : undefined
  const shapes: Record<Part, ReactNode> = {
    leaf: <><path d={outline} fill={green} /><path d={VEINS} stroke="#47703c" strokeWidth="2" fill="none" strokeLinecap="round" /></>,
    under: <><path d={outline} fill={green} /><path d={VEINS} stroke="#f0f5e6" strokeWidth="3" fill="none" strokeLinecap="round" /></>,
    stem: <><path d="M52 114C50 80 54 50 52 8H68C70 48 66 80 69 114Z" fill={sick || '#86ab6c'} /><path d="M52 44C34 40 22 28 18 16 36 16 50 28 53 38M68 74C84 70 96 60 102 46 84 46 70 58 67 68" fill={green} /><path d="M52 46H69M52 78H69" stroke="#5f8550" strokeWidth="2.500" /></>,
    root: <><path d="M10 34H110" stroke="#8f6b48" strokeWidth="3" strokeDasharray="9 6" /><path d="M56 6H64V38H56Z" fill={green} /><path d="M60 34C34 40 28 66 38 88 48 104 72 104 82 88 92 66 86 40 60 34Z" fill={look === 'rot' ? '#a98058' : '#d7b48a'} /><path d="M60 100V116M48 97 42 112M72 97 78 112M48 46C40 62 42 80 50 96M72 46C80 62 78 80 70 96" stroke="#a87f55" strokeWidth="2.200" fill="none" strokeLinecap="round" /></>,
    flower: <>{[0, 72, 144, 216, 288].map((turn) => <path key={turn} d="M60 60C42 46 44 18 60 12 76 18 78 46 60 60Z" transform={`rotate(${turn} 60 60)`} fill={look === 'wilt' ? '#c9a95e' : '#f3cf55'} stroke="#d9a92f" strokeWidth="1.500" />)}<circle cx="60" cy="60" r="11" fill="#b8792c" /></>,
    fruit: <><path d="M60 40C42 24 18 40 20 68 22 96 44 108 60 108S98 96 100 68C102 40 78 24 60 40Z" fill={look === 'wilt' ? '#a98058' : tone} /><path d="M32 60C32 50 38 44 45 43" stroke="#fff" strokeOpacity=".55" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M60 42C48 30 40 34 34 34 44 42 50 44 60 42 70 44 76 42 86 34 80 34 72 30 60 42ZM60 42C58 28 60 18 66 10" fill="#5b8449" stroke="#4d733d" strokeWidth="3.500" strokeLinejoin="round" /></>,
    whole: <><path d="M60 112C61 84 58 50 60 24" stroke="#56803f" strokeWidth="5" fill="none" strokeLinecap="round" />{[[60, 88, -152], [60, 84, -28], [60, 62, -148], [60, 58, -32], [60, 38, -128], [60, 34, -52]].map(([x, y, turn], i) => <path key={i} d="M0 0C10-17 32-17 44 0 32 14 10 14 0 0Z" transform={`translate(${x} ${y}) rotate(${turn + (look === 'wilt' ? (turn < -90 ? -52 : 52) : 0)})`} fill={i % 2 ? green : sick || '#7fab69'} />)}<path d="M22 113H98" stroke="#9a7552" strokeWidth="4" strokeLinecap="round" /></>,
  }
  const still = part === 'whole' && look === 'wilt'
  return <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden className="dr-swatch">
    <defs><clipPath id={clip}>{part === 'leaf' || part === 'under' ? <path d={outline} /> : <rect x="6" y="6" width="108" height="108" />}</clipPath></defs>
    {look === 'small' && <g opacity=".28" fill="none">{shapes[part]}</g>}
    <g transform={still ? undefined : bend}>{shapes[part]}{look && <g clipPath={`url(#${clip})`}><Marks look={look} at={SPOTS[part]} size={part === 'stem' ? 0.85 : 1.1} /></g>}</g>
    {look === 'rot' && <path d="M88 92c0 6 8 6 8 0 0-4-4-8-4-10 0 2-4 6-4 10Z" fill="#8d6b4a" />}
  </svg>
}
