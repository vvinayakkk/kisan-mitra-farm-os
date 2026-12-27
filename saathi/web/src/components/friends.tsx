import type { ReactNode } from 'react'

export const FRIENDS = ['mitra', 'kapas', 'chip', 'nandi', 'mithu', 'udan', 'tara', 'gajju'] as const
type Drawn = (typeof FRIENDS)[number]
/** 'own' is a picture the farmer picked; it stays on this phone. */
export type Friend = Drawn | 'own'
export const isFriend = (value: unknown): value is Friend => value === 'own' || FRIENDS.includes(value as Drawn)

const INK = '#354536'

/** Three stops, lit from the top left. */
function Skin({ id, stops }: { id: string; stops: [string, string, string] }) {
  return <radialGradient id={id} cx="0.3" cy="0.2" r="0.95">{stops.map((color, i) => <stop key={color} offset={[0, 0.55, 1][i]} stopColor={color} />)}</radialGradient>
}

function Eyes({ x = 23, y = 97, r = 9.5 }: { x?: number; y?: number; r?: number }) {
  return (
    <g className="orb-eyes">
      {[100 - x, 100 + x].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={y} rx={r * 0.88} ry={r} fill="#2C382E" />
          <circle cx={cx - r * 0.28} cy={y - r * 0.36} r={r * 0.34} fill="#fff" />
          <circle cx={cx + r * 0.3} cy={y + r * 0.36} r={r * 0.16} fill="#fff" opacity="0.75" />
        </g>
      ))}
    </g>
  )
}

const Smile = ({ y = 113, w = 8, color = INK, thick = 3 }: { y?: number; w?: number; color?: string; thick?: number }) => (
  <path className="orb-mouth" d={`M${100 - w} ${y} Q100 ${y + w} ${100 + w} ${y}`} fill="none" stroke={color} strokeWidth={thick} strokeLinecap="round" />
)

const Cheeks = ({ x = 42, y = 113, color = '#E79A86', o = 0.45 }: { x?: number; y?: number; color?: string; o?: number }) => (
  <>{[100 - x, 100 + x].map((cx) => <ellipse key={cx} cx={cx} cy={y} rx="9" ry="5.5" fill={color} opacity={o} />)}</>
)

const Shine = ({ d }: { d: string }) => <path d={d} fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.5" />

/** A ring of small tufts, so the outline looks like cotton. */
function fluff(radius: number, tufts: number, height: number, turn = 0): string {
  const at = (angle: number, r: number) => `${(100 + Math.cos(angle) * r).toFixed(1)} ${(102 + Math.sin(angle) * r * 0.95).toFixed(1)}`
  const step = (Math.PI * 2) / tufts
  let path = `M${at(turn, radius)}`
  for (let i = 0; i < tufts; i += 1) {
    const tall = height * (1 + 0.35 * Math.sin(i * 2.4))
    path += ` C${at(turn + step * (i + 0.05), radius + tall)} ${at(turn + step * (i + 0.95), radius + tall)} ${at(turn + step * (i + 1), radius)}`
  }
  return `${path}Z`
}
const COAT = fluff(76, 19, 17)
const CURLS = fluff(60, 15, 12, 0.2)

type Draw = (id: string) => ReactNode

export const BODIES: Record<Drawn, Draw> = {
  mitra: (id) => <>
    <defs><Skin id={`${id}a`} stops={['#F5FFE9', '#CBDDB6', '#8CA882']} /></defs>
    <path d="M100 18 C100 6 101 -2 104 -10" stroke="#5F8352" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M103 -6 C84 -30 62 -22 58 -16 C70 0 92 4 103 -6Z" fill="#7FA36B" />
    <path d="M103 -8 C112 -34 138 -34 146 -28 C138 -8 118 0 103 -8Z" fill="#A5C68C" />
    <circle cx="100" cy="100" r="86" fill={`url(#${id}a)`} />
    <g className="orb-eyes">
      <ellipse cx="79" cy="97" rx="3.7" ry="5.6" fill={INK} />
      <ellipse cx="121" cy="97" rx="3.7" ry="5.6" fill={INK} />
      <circle cx="78" cy="95" r="1.5" fill="#fff" />
      <circle cx="120" cy="95" r="1.5" fill="#fff" />
    </g>
    <path className="orb-mouth" d="M94.8 107.7 Q100 113.8 105.2 107.7" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    <ellipse cx="68" cy="108.6" rx="5.6" ry="2.4" fill="#9B8068" opacity="0.2" />
    <ellipse cx="132" cy="108.6" rx="5.6" ry="2.4" fill="#9B8068" opacity="0.2" />
  </>,

  kapas: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#FFFFFF', '#F8F1E6', '#DCCDB8']} />
      <Skin id={`${id}c`} stops={['#A5C68C', '#7FA36B', '#52734D']} />
    </defs>
    <path d="M58 156 C40 168 30 182 34 192 C56 192 76 186 88 172Z" fill={`url(#${id}c)`} />
    <path d="M142 156 C160 168 170 182 166 192 C144 192 124 186 112 172Z" fill={`url(#${id}c)`} />
    <path d={COAT} fill={`url(#${id}a)`} />
    <path d={CURLS} fill="#fff" opacity="0.6" />
    <path d="M72 168 C80 184 90 194 100 198 C110 194 120 184 128 168 C110 178 90 178 72 168Z" fill={`url(#${id}c)`} />
    <path d="M92 22 C88 10 96 2 106 6 C114 10 110 20 102 18" fill="none" stroke="#E6D9C6" strokeWidth="5" strokeLinecap="round" />
    <Cheeks x={45} y={116} color="#EE9A8C" o={0.6} />
    <Eyes x={25} y={98} r={13} />
    <Smile y={116} w={7} />
  </>,

  chip: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#FFFFFF', '#E9EDE4', '#B4BFAE']} />
      <Skin id={`${id}s`} stops={['#3F5A48', '#2B4033', '#1C2B22']} />
    </defs>
    <path d="M100 30 V8" stroke="#8FA08A" strokeWidth="5" strokeLinecap="round" />
    <circle cx="100" cy="2" r="9" fill="#E2B84F" /><circle cx="97" cy="-1" r="3" fill="#fff" opacity="0.7" />
    <rect x="6" y="78" width="22" height="46" rx="11" fill="#7FA36B" /><rect x="172" y="78" width="22" height="46" rx="11" fill="#6B8F5B" />
    <rect x="18" y="26" width="164" height="150" rx="58" fill={`url(#${id}a)`} />
    <rect x="36" y="54" width="128" height="92" rx="40" fill={`url(#${id}s)`} />
    <path d="M52 74 C58 66 66 63 78 62" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.18" />
    <g className="orb-eyes"><rect x="67" y="82" width="15" height="25" rx="7.5" fill="#D8F5C6" /><rect x="118" y="82" width="15" height="25" rx="7.5" fill="#D8F5C6" /></g>
    <Smile y={116} w={9} color="#D8F5C6" thick={4} />
    <Cheeks x={47} y={118} o={0.4} />
    <circle cx="88" cy="161" r="3.5" fill="#E2B84F" /><circle cx="100" cy="161" r="3.5" fill="#C4614E" /><circle cx="112" cy="161" r="3.5" fill="#7FA36B" />
    <Shine d="M42 46 C50 39 60 36 72 35" />
  </>,

  nandi: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#FFFDF7', '#F1E6D3', '#CDB798']} />
      <Skin id={`${id}m`} stops={['#F7D3C4', '#E9B5A3', '#CB8E7B']} />
      <Skin id={`${id}g`} stops={['#F8DE93', '#E2B84F', '#A97F26']} />
    </defs>
    <path d="M60 34 C44 28 38 10 46 -4 C52 10 62 18 76 22Z" fill="#B49A78" />
    <path d="M140 34 C156 28 162 10 154 -4 C148 10 138 18 124 22Z" fill="#A58B69" />
    <path d="M42 62 C18 44 -4 52 -6 66 C4 86 28 90 44 82Z" fill="#D9C3A2" /><path d="M36 66 C22 58 8 60 4 67 C12 77 26 80 38 76Z" fill="#E9B5A3" />
    <path d="M158 62 C182 44 204 52 206 66 C196 86 172 90 156 82Z" fill="#CDB491" /><path d="M164 66 C178 58 192 60 196 67 C188 77 174 80 162 76Z" fill="#E0A896" />
    <path d="M100 18 C146 18 170 48 168 92 C167 136 142 172 100 172 C58 172 33 136 32 92 C30 48 54 18 100 18Z" fill={`url(#${id}a)`} />
    <path d="M124 24 C152 34 166 58 166 88 C150 102 126 98 118 78 C112 60 112 38 124 24Z" fill="#B98A62" opacity="0.75" />
    <path d="M100 34 L107 46 L100 58 L93 46Z" fill="#C4614E" /><circle cx="100" cy="66" r="3" fill="#C4614E" />
    <ellipse cx="100" cy="137" rx="44" ry="29" fill={`url(#${id}m)`} />
    <ellipse cx="82" cy="130" rx="4.5" ry="6" fill="#A96D5C" /><ellipse cx="118" cy="130" rx="4.5" ry="6" fill="#A96D5C" />
    <Eyes x={33} y={90} r={12} />
    <Smile y={146} w={9} color="#8A5648" />
    <path d="M58 166 C80 182 120 182 142 166" fill="none" stroke="#C4614E" strokeWidth="9" strokeLinecap="round" />
    <path d="M84 178 C84 168 116 168 116 178 L120 194 H80Z" fill={`url(#${id}g)`} /><circle cx="100" cy="197" r="5" fill="#8F6A1E" />
  </>,

  mithu: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#D9EFB0', '#9CC46C', '#5C8A45']} />
      <Skin id={`${id}k`} stops={['#F6A58B', '#DD6B52', '#A9422F']} />
    </defs>
    <path d="M96 22 C78 10 74 -6 80 -16 C90 -8 98 4 102 20Z" fill="#7FA94F" />
    <path d="M100 22 C96 4 104 -16 116 -22 C122 -6 116 10 108 22Z" fill="#A9CE78" />
    <path d="M106 24 C114 8 130 0 142 2 C138 16 124 24 112 28Z" fill="#6E9A48" />
    <path d="M22 112 C2 122 0 148 12 166 C28 162 40 146 42 128Z" fill="#6E9A48" /><path d="M178 112 C198 122 200 148 188 166 C172 162 160 146 158 128Z" fill="#5C8A45" />
    <circle cx="100" cy="100" r="82" fill={`url(#${id}a)`} />
    <path d="M36 142 C66 164 134 164 164 142 C160 151 154 159 147 166 C118 180 82 180 53 166 C46 159 40 151 36 142Z" fill="#E08C93" />
    <circle cx="68" cy="90" r="24" fill="#FBFFF2" /><circle cx="132" cy="90" r="24" fill="#FBFFF2" />
    <Eyes x={30} y={91} r={13} />
    <path className="orb-mouth" d="M89 118 C92 132 108 132 111 118Z" fill="#8F3626" />
    <path d="M80 104 C84 90 116 90 120 104 C120 116 110 122 101 132 C92 122 80 116 80 104Z" fill={`url(#${id}k)`} />
    <circle cx="93" cy="103" r="2" fill="#8F3626" /><circle cx="107" cy="103" r="2" fill="#8F3626" />
    <Cheeks x={54} y={120} color="#F2B25E" o={0.5} />
    <Shine d="M42 58 C49 47 58 39 69 34" />
  </>,

  udan: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#FFFFFF', '#CFE0E6', '#87A5B1']} />
      <Skin id={`${id}s`} stops={['#4A6470', '#304650', '#1E2E36']} />
    </defs>
    <path d="M58 60 L26 28 M142 60 L174 28" stroke="#7E98A3" strokeWidth="11" strokeLinecap="round" />
    <path d="M70 160 L58 186 H44 M130 160 L142 186 H156" fill="none" stroke="#7E98A3" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    {[24, 176].map((x) => <g key={x}><rect x={x - 5} y="8" width="10" height="22" rx="5" fill="#5F7A86" /><ellipse className="orb-spin" cx={x} cy="8" rx="37" ry="6" fill="#A5C68C" opacity="0.9" /><circle cx={x} cy="7" r="6" fill="#E2B84F" /></g>)}
    <path d="M100 34 C152 34 176 64 176 102 C176 142 146 168 100 168 C54 168 24 142 24 102 C24 64 48 34 100 34Z" fill={`url(#${id}a)`} />
    <path d="M44 98 C44 74 66 64 100 64 C134 64 156 74 156 98 C156 122 136 134 100 134 C64 134 44 122 44 98Z" fill={`url(#${id}s)`} />
    <g className="orb-eyes">
      {[74, 126].map((x) => <g key={x}><circle cx={x} cy="95" r="13" fill="#BFEBF5" /><circle cx={x} cy="95" r="7" fill="#22343C" /><circle cx={x - 3} cy="91" r="3" fill="#fff" /></g>)}
    </g>
    <Smile y={112} w={9} color="#BFEBF5" thick={4} />
    <path d="M100 141 C93 148 89 153 89 157 A11 8 0 0 0 111 157 C111 153 107 148 100 141Z" fill="#6FA7BC" />
    <Shine d="M46 66 C54 55 64 49 78 46" />
  </>,

  tara: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#FFFFFF', '#E9E3EE', '#B3A6C2']} />
      <Skin id={`${id}s`} stops={['#5B5583', '#3A3660', '#242142']} />
    </defs>
    <path d="M100 20 C100 10 104 4 112 0" fill="none" stroke="#A497B6" strokeWidth="5" strokeLinecap="round" />
    <path d="M118 -20 L123 -8 L136 -7 L126 1 L129 14 L118 7 L107 14 L110 1 L100 -7 L113 -8Z" fill="#E2B84F" strokeLinejoin="round" stroke="#E2B84F" strokeWidth="4" />
    <circle cx="100" cy="100" r="84" fill={`url(#${id}a)`} />
    <circle cx="16" cy="102" r="17" fill="#E79A86" /><circle cx="16" cy="102" r="8" fill="#F6CDBF" /><circle cx="184" cy="102" r="17" fill="#D98A76" /><circle cx="184" cy="102" r="8" fill="#F0BFB0" />
    <circle cx="100" cy="102" r="65" fill={`url(#${id}s)`} />
    {[[68, 64, 2], [134, 60, 2.6], [150, 92, 1.8], [52, 118, 1.8], [118, 50, 1.5], [84, 152, 2], [130, 146, 1.6]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#F6E6B8" opacity="0.85" />)}
    <g className="orb-eyes" fill="none" stroke="#FBE7A9" strokeWidth="6.5" strokeLinecap="round"><path d="M64 101 Q75 86 86 101" /><path d="M114 101 Q125 86 136 101" /></g>
    <path className="orb-mouth" d="M90 112 H110 C110 126 90 126 90 112Z" fill="#FBE7A9" />
    <Cheeks x={40} y={116} o={0.6} />
    <Shine d="M34 62 C42 48 52 39 64 33" />
  </>,

  gajju: (id) => <>
    <defs>
      <Skin id={`${id}a`} stops={['#EFF4F4', '#BFCDD0', '#839AA1']} />
      <Skin id={`${id}e`} stops={['#F6D9CE', '#E3B1A2', '#BE8676']} />
    </defs>
    <path d="M44 42 C6 24 -16 56 -12 96 C-8 130 20 144 48 128Z" fill="#A3B6BB" /><path d="M38 60 C14 48 0 70 3 96 C6 116 22 124 42 114Z" fill={`url(#${id}e)`} />
    <path d="M156 42 C194 24 216 56 212 96 C208 130 180 144 152 128Z" fill="#8FA5AB" /><path d="M162 60 C186 48 200 70 197 96 C194 116 178 124 158 114Z" fill={`url(#${id}e)`} />
    <path d="M100 16 C146 16 170 50 168 96 C166 136 140 164 100 164 C60 164 34 136 32 96 C30 50 54 16 100 16Z" fill={`url(#${id}a)`} />
    <path d="M62 30 C74 62 126 62 138 30 C116 12 84 12 62 30Z" fill="#C4614E" /><path d="M70 35 C82 56 118 56 130 35" fill="none" stroke="#F3D48A" strokeWidth="3.5" strokeDasharray="0.1 8" strokeLinecap="round" />
    <path d="M100 58 L107 68 L100 80 L93 68Z" fill="#E2B84F" />
    <path className="orb-mouth" d="M112 134 Q122 143 132 131" fill="none" stroke="#5F757C" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M84 104 C84 128 82 150 90 170 C98 188 122 192 132 176 C134 170 124 166 120 170 C114 176 108 168 108 158 C107 140 114 124 116 104 C112 92 88 92 84 104Z" fill={`url(#${id}a)`} stroke="#8CA1A8" strokeWidth="2" />
    <path d="M89 124 Q99 129 110 124 M88 139 Q98 144 107 139 M90 154 Q99 158 107 153" fill="none" stroke="#8CA1A8" strokeWidth="2.5" strokeLinecap="round" />
    <Eyes x={36} y={96} r={12} />
    <Cheeks x={48} y={118} o={0.5} />
  </>,
}
