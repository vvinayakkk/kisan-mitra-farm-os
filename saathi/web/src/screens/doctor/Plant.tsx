import { memo, type ReactNode } from 'react'
import { Marks, type LookName, type Part } from './looks'

export type Kind = 'cereal' | 'tall' | 'bush' | 'bulb' | 'tuber' | 'rhizome' | 'head' | 'tree' | 'vine' | 'palm' | 'banana'
const KINDS: Record<string, Kind> = {
  rice: 'cereal', wheat: 'cereal', barley: 'cereal', ragi: 'cereal', maize: 'tall', bajra: 'tall', jowar: 'tall', sugarcane: 'tall', jute: 'bush', onion: 'bulb', garlic: 'bulb', potato: 'tuber', groundnut: 'tuber',
  ginger: 'rhizome', turmeric: 'rhizome', cabbage: 'head', cauliflower: 'head', mango: 'tree', pomegranate: 'tree', lemon: 'tree', grapes: 'vine', coconut: 'palm', papaya: 'palm', banana: 'banana',
}
export const kindOf = (crop: string): Kind => KINDS[crop] ?? 'bush'
const LONG = new Set(['chilli', 'okra', 'brinjal', 'moong', 'urad', 'tur', 'mustard', 'soybean', 'gram', 'masoor', 'sesame', 'cumin', 'coriander'])
const FLOWERS: Record<string, string> = { brinjal: '#a78bc0', potato: '#f4f1fa', chilli: '#fbfaf2', cotton: '#f7ecb0', mango: '#efe0a4', pomegranate: '#df5a3c', coriander: '#fbf7f7', cumin: '#f6e6ea', garlic: '#e9e2ef', onion: '#f3f1f5', sesame: '#f3e8f2' }

type Spot = [number, number]
type Organ = Exclude<Part, 'whole'>
type Drawing = Partial<Record<Organ, ReactNode>> & { shape: Partial<Record<Organ, { at: Spot; spots: Spot[] }>> }
const G = ['#4f7f45', '#5f9152', '#74a563', '#8bb876']
const deg = (value: number) => (value * Math.PI) / 180

const Leaf = ({ x, y, long, wide = 0.36, turn, tone = 1, pale }: { x: number; y: number; long: number; wide?: number; turn: number; tone?: number; pale?: boolean }) => {
  const w = long * wide
  return <g transform={`translate(${x} ${y}) rotate(${turn})`}><g className="dr-sway" style={{ animationDelay: `${-(x + y) % 5}s` }}>
    <path d={`M0 0C${long * 0.2} ${-w} ${long * 0.68} ${-w * 0.92} ${long} 0 ${long * 0.68} ${w * 0.8} ${long * 0.2} ${w * 0.9} 0 0Z`} fill={pale ? '#c3d8ae' : G[tone]} />
    <path d={`M0 0C${long * 0.2} ${-w} ${long * 0.68} ${-w * 0.92} ${long} 0Z`} fill="#fff" opacity={pale ? 0.16 : 0.1} />
    <path d={`M2 0H${long * 0.94}M${long * 0.25} 0L${long * 0.42} ${-w * 0.56}M${long * 0.45} 0L${long * 0.62} ${-w * 0.5}M${long * 0.25} 0L${long * 0.42} ${w * 0.5}M${long * 0.45} 0L${long * 0.62} ${w * 0.45}`} stroke={pale ? '#8fae7a' : '#3f6a38'} strokeWidth={pale ? 1.7 : 1.1} strokeOpacity=".75" fill="none" strokeLinecap="round" /></g></g>
}

/** A stalk with leaflets on both sides, like tomato or potato. */
const Spray = ({ x, y, long, turn, tone = 1, pale }: { x: number; y: number; long: number; turn: number; tone?: number; pale?: boolean }) => {
  const at = (k: number): Spot => [x + Math.cos(deg(turn)) * long * k, y + Math.sin(deg(turn)) * long * k + k * k * long * 0.1]
  const [end, a, b] = [at(0.62), at(0.34), at(0.56)]
  return <g><path d={`M${x} ${y}L${end[0]} ${end[1]}`} stroke={pale ? '#9dbb86' : '#4f7f45'} strokeWidth="3" strokeLinecap="round" />
    {[-58, 56].map((side, i) => <Leaf key={i} x={a[0]} y={a[1]} long={long * 0.36} wide={0.4} turn={turn + side} tone={i ? tone : Math.min(3, tone + 1)} pale={pale} />)}
    {[-52, 50].map((side, i) => <Leaf key={i} x={b[0]} y={b[1]} long={long * 0.42} wide={0.42} turn={turn + side} tone={i ? Math.max(0, tone - 1) : tone} pale={pale} />)}
    <Leaf x={end[0]} y={end[1]} long={long * 0.56} wide={0.42} turn={turn + 6} tone={tone} pale={pale} /></g>
}

const Blade = ({ x, y, to, up, wide, tone = 1, pale }: { x: number; y: number; to: Spot; up: number; wide: number; tone?: number; pale?: boolean }) => {
  const mid: Spot = [(x + to[0]) / 2 + (to[0] - x) * 0.08, Math.min(y, to[1]) - up]
  return <g className="dr-sway" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${-(x + to[0]) % 5}s` }}><path d={`M${x - wide * 0.35} ${y}Q${mid[0] - wide * 0.5} ${mid[1] - wide * 0.5} ${to[0]} ${to[1]}Q${mid[0] + wide * 0.4} ${mid[1] + wide * 0.75} ${x + wide * 0.35} ${y + 3}Z`} fill={pale ? '#c3d8ae' : G[tone]} />
    <path d={`M${x} ${y}Q${mid[0]} ${mid[1]} ${to[0]} ${to[1]}`} stroke={pale ? '#8fae7a' : '#dcebcb'} strokeOpacity=".7" strokeWidth="1.300" fill="none" /></g>
}

const Flower = ({ x, y, size = 1, tone = '#f3cf55' }: { x: number; y: number; size?: number; tone?: string }) => <g transform={`translate(${x} ${y}) scale(${size})`}>{[0, 72, 144, 216, 288].map((turn) => <path key={turn} d="M0 0C-8-6-8-17 0-20 8-17 8-6 0 0Z" transform={`rotate(${turn})`} fill={tone} stroke="#00000018" />)}<circle r="4.500" fill="#c98f2e" /></g>

const Fruit = ({ x, y, crop, tone, size = 1 }: { x: number; y: number; crop: string; tone: string; size?: number }) => <g transform={`translate(${x} ${y}) scale(${size})`}>
  {crop === 'cotton' ? <><path d="M-14 6C-10 16 10 16 14 6L0-2Z" fill="#8a6a45" /><circle cx="-9" r="10" fill="#fff" /><circle cx="9" r="10" fill="#fdfcf7" /><circle cy="-8" r="11" fill="#fff" /><circle cy="3" r="9" fill="#f4f1e8" /></>
    : LONG.has(crop) ? <><path d={crop === 'brinjal' ? 'M-6-4C-20 14-16 44 0 46S18 14 6-4Z' : 'M-6-4C-9 14-6 36 6 48 10 34 10 12 6-4Z'} fill={tone} /><path d={crop === 'brinjal' ? 'M-9 14C-10 22-9 30-6 35' : 'M-2 8C-3 18-1 28 3 36'} stroke="#fff" strokeOpacity=".5" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M-9-3C-4-9 4-9 9-3 4 1-4 1-9-3ZM0-6V-15" fill="#4f7f45" stroke="#4f7f45" strokeWidth="2.500" /></>
      : <><circle r="17" cy="8" fill={tone} /><path d="M-10 5C-9-1-5-4 0-4" stroke="#fff" strokeOpacity=".6" strokeWidth="3.500" fill="none" strokeLinecap="round" /><path d="M0-8C-6-13-11-11-14-8-8-5-4-3 0-7 4-3 8-5 14-8 11-11 6-13 0-8ZM0-8V-16" fill="#4f7f45" stroke="#4f7f45" strokeWidth="1.800" /></>}</g>

const Roots = ({ x = 170, y = 304, size = 1 }: { x?: number; y?: number; size?: number }) => <g transform={`translate(${x} ${y}) scale(${size})`} stroke="#e8d3ad" fill="none" strokeLinecap="round"><path d="M0-4C1 20-2 42 1 66" strokeWidth="6" /><path d="M0 8C-18 16-30 26-40 46M1 14C20 20 32 32 42 50M0 28C-12 38-18 50-22 64M0 34C12 42 18 54 20 68" strokeWidth="3.400" /><path d="M-24 25C-36 27-44 32-54 32M-34 38C-42 46-46 54-46 62M24 26C38 27 46 34 56 34M36 42C44 48 46 58 48 64" strokeWidth="2" /></g>

function draw(kind: Kind, crop: string, tone: string): Drawing {
  const petal = FLOWERS[crop] ?? '#f3cf55'
  if (kind === 'cereal' || kind === 'tall') {
    const tall = kind === 'tall'
    const stems = tall ? [138, 206] : [120, 150, 182, 214]
    const tops = tall ? [84, 100] : [96, 72, 82, 104]
    const cane = crop === 'sugarcane'
    return {
      stem: <>{stems.map((x, i) => <path key={x} d={`M${170 + (x - 170) * 0.5} 304C${x - 4} 240 ${x} 170 ${x} ${tops[i]}`} stroke={cane ? '#a9a24f' : '#7fa565'} strokeWidth={tall ? 11 : 5.5} fill="none" strokeLinecap="round" />)}{tall && stems.map((x) => [140, 178, 216, 254].map((y) => <path key={x + y} d={`M${x - 8 + (y - 140) * (170 - x) * 0.0012} ${y}h14`} stroke="#5c7f48" strokeWidth="2.400" />))}</>,
      leaf: <>{stems.map((x, i) => <g key={x}><Blade x={x} y={250 - i * 6} to={[x + (i % 2 ? 78 : -76), 226]} up={48} wide={tall ? 19 : 11} tone={i % 3} /><Blade x={x} y={198 - i * 5} to={[x + (i % 2 ? -58 : 62), 168]} up={46} wide={tall ? 18 : 10} tone={(i + 1) % 3} /><Blade x={x} y={150} to={[x + (i % 2 ? 58 : -56), 116]} up={34} wide={tall ? 15 : 9} tone={2} /></g>)}</>,
      under: <Blade x={stems[0]} y={222} to={[72, 262]} up={26} wide={tall ? 20 : 14} pale />,
      ...(cane ? {} : { fruit: tall ? <>{crop === 'maize' ? <g transform="translate(212 186) rotate(24)"><path d="M-12 26C-15-6-6-28 0-34 8-28 15-6 12 26Z" fill={tone} /><path d="M-7 18V-14M0 22V-24M7 18V-14" stroke="#c9931f" strokeWidth="2" strokeDasharray="3 3" /><path d="M-14 28C-22 4-16-10-10-14-10 6-6 18 2 30ZM14 28C22 6 18-6 12-12 11 6 8 18-2 30Z" fill="#8bb876" /></g> : stems.map((x, i) => <path key={x} d={`M${x} ${tops[i] + 12}C${x - 15} ${tops[i] - 14} ${x - 10} ${tops[i] - 44} ${x} ${tops[i] - 52} ${x + 10} ${tops[i] - 44} ${x + 15} ${tops[i] - 14} ${x} ${tops[i] + 12}Z`} fill={tone} stroke="#00000022" strokeDasharray="2 3" strokeWidth="2" />)}</>
        : <>{stems.map((x, i) => <g key={x} transform={`translate(${x} ${tops[i] + 4}) rotate(${(x - 166) * 0.22})`}>{[0, 1, 2, 3, 4].map((n) => <g key={n}><ellipse cx="-6" cy={-n * 10} rx="4.600" ry="8" transform={`rotate(-24 -6 ${-n * 10})`} fill={tone} /><ellipse cx="6" cy={-n * 10 - 4} rx="4.600" ry="8" transform={`rotate(24 6 ${-n * 10 - 4})`} fill={tone} stroke="#00000014" /></g>)}<path d="M-6-44-14-66M0-48V-72M6-46 14-66" stroke={tone} strokeWidth="1.600" /></g>)}</> }),
      ...(crop === 'maize' ? { flower: <>{stems.map((x, i) => <path key={x} d={`M${x} ${tops[i]}V${tops[i] - 40}M${x} ${tops[i] - 8}l-15-26M${x} ${tops[i] - 8}l15-26M${x} ${tops[i] - 16}l-8-24M${x} ${tops[i] - 16}l8-24`} stroke="#d9b45a" strokeWidth="4.500" strokeLinecap="round" />)}</> } : {}),
      root: <><Roots size={0.95} /><Roots x={154} size={0.7} /><Roots x={188} size={0.7} /></>,
      shape: { leaf: { at: [stems[1] + (tall ? 50 : -30), 210], spots: [[stems[0] + 34, 162], [stems[0] - 40, 214], [stems[1] + 40, 200], [stems[1] - 30, 152]] }, under: { at: [92, 246], spots: [[98, 232], [84, 246]] }, stem: { at: [stems.at(-1)!, 232], spots: [[stems[0] + 5, 230], [stems[1] - 4, 262]] }, ...(cane ? {} : { fruit: { at: tall ? [crop === 'maize' ? 212 : 206, crop === 'maize' ? 184 : 74] : [184, 66], spots: tall ? [[crop === 'maize' ? 212 : 206, crop === 'maize' ? 190 : 76], [crop === 'maize' ? 207 : 138, crop === 'maize' ? 170 : 58]] : [[150, 56], [182, 64], [216, 88]] } }), ...(crop === 'maize' ? { flower: { at: [138, 60], spots: [[138, 64], [206, 80]] } } : {}), root: { at: [186, 346], spots: [[150, 338], [192, 342], [172, 362]] } },
    }
  }
  if (kind === 'bulb' || kind === 'rhizome') {
    const rhizome = kind === 'rhizome'
    const tips: [Spot, number][] = [[[92, 150], 40], [[126, 84], 20], [[166, 58], 8], [[210, 82], 20], [[250, 146], 42]]
    return {
      stem: <path d={rhizome ? 'M160 300C162 250 164 210 166 170H176C178 210 180 250 182 300Z' : 'M156 292C160 270 160 256 162 240H180C182 256 182 270 186 292Z'} fill="#a9c98f" />,
      leaf: <>{tips.map(([to, up], i) => <Blade key={i} x={170 + (i - 2) * 4} y={rhizome ? 266 - Math.abs(i - 2) * 6 : 262} to={to} up={up} wide={rhizome ? 40 : 15} tone={[1, 0, 2, 1, 0][i]} />)}{rhizome && <><Blade x={166} y={240} to={[104, 208]} up={30} wide={32} tone={2} /><Blade x={176} y={236} to={[246, 210]} up={32} wide={32} tone={1} /></>}</>,
      under: <Blade x={164} y={266} to={[76, 232]} up={14} wide={rhizome ? 36 : 18} pale />,
      ...(rhizome ? {} : { flower: <g><path d="M174 250C180 190 190 130 196 74" stroke="#8bb876" strokeWidth="5" fill="none" />{Array.from({ length: 16 }, (_, i) => <circle key={i} cx={196 + Math.cos(i * 2.4) * (4 + i * 0.8)} cy={62 + Math.sin(i * 2.4) * (4 + i * 0.8)} r="5" fill={petal} stroke="#c5bccb" strokeWidth=".8" />)}</g> }),
      root: rhizome ? <><Roots size={0.8} y={326} /><g fill={tone} stroke="#00000022" strokeWidth="1.500"><path d="M118 330C112 314 132 304 146 310 156 300 184 298 196 308 214 300 236 312 228 328 238 342 216 352 204 344 196 358 168 358 160 346 144 356 122 348 118 330Z" /></g><path d="M140 318C146 326 146 336 142 342M170 310C176 322 176 338 170 350M202 314C208 322 208 334 204 340" stroke="#8a5f22" strokeOpacity=".5" strokeWidth="2" fill="none" /></>
        : <><Roots size={0.62} y={352} /><path d="M171 284C166 300 118 304 118 336 118 364 146 372 171 372S224 364 224 336C224 304 176 300 171 284Z" fill={tone} /><path d="M171 290C146 312 140 344 160 371M171 290C196 312 202 344 182 371M171 290V372" stroke="#fff" strokeOpacity=".34" strokeWidth="2.200" fill="none" /><path d="M134 326C130 336 132 346 138 352" stroke="#fff" strokeOpacity=".5" strokeWidth="5" fill="none" strokeLinecap="round" /></>,
      shape: { leaf: { at: [130, 112], spots: rhizome ? [[130, 140], [214, 150], [168, 120], [120, 206]] : [[128, 112], [168, 120], [214, 110], [112, 150], [236, 148]] }, under: { at: [100, 238], spots: [[112, 238], [94, 236]] }, stem: { at: [178, 268], spots: [[170, 272], [172, 252]] }, ...(rhizome ? {} : { flower: { at: [196, 62] as Spot, spots: [[190, 58], [202, 70]] as Spot[] } }), root: { at: [206, 338], spots: [[148, 334], [184, 324], [174, 354]] } },
    }
  }
  if (kind === 'head') return {
    stem: <path d="M158 304V268H184V304Z" fill="#a9c98f" />,
    leaf: <>{[[-172, 104], [-8, 104], [-150, 112], [-30, 112], [-126, 112], [-54, 112]].map(([turn, long], i) => <Leaf key={i} x={171} y={268} long={long} wide={0.48} turn={turn} tone={i % 4 === 0 ? 0 : i % 3} />)}</>,
    under: <Leaf x={160} y={276} long={96} wide={0.44} turn={-188} pale />,
    ...{ [crop === 'cauliflower' ? 'flower' : 'fruit']: crop === 'cauliflower' ? <g>{Array.from({ length: 22 }, (_, i) => <circle key={i} cx={171 + Math.cos(i * 2.4) * (4 + i * 2)} cy={212 + Math.sin(i * 2.4) * (3 + i * 1.5)} r="13" fill={i % 2 ? '#f6f1de' : '#fdfaf0'} stroke="#e3dabb" strokeWidth="1.200" />)}</g> : <><circle cx="171" cy="212" r="50" fill="#b5d694" /><path d="M171 262C150 236 150 190 171 162M171 262C192 236 196 196 182 164M126 226C142 236 160 250 171 262M216 226C200 236 182 250 171 262" stroke="#eef6e0" strokeWidth="3" fill="none" strokeLinecap="round" /></> },
    root: <Roots size={0.9} />,
    shape: { leaf: { at: [108, 200], spots: [[108, 204], [236, 206], [92, 244], [252, 246]] }, under: { at: [92, 286], spots: [[104, 284], [84, 288]] }, stem: { at: [180, 288], spots: [[171, 288]] }, ...{ [crop === 'cauliflower' ? 'flower' : 'fruit']: { at: [190, 196] as Spot, spots: [[156, 206], [188, 218], [172, 190]] as Spot[] } }, root: { at: [186, 346], spots: [[150, 338], [192, 342]] } },
  }
  if (kind === 'tree') {
    const crown: [number, number, number][] = [[112, 158, 40], [230, 156, 42], [140, 112, 44], [204, 108, 46], [171, 80, 40], [171, 148, 52]]
    return {
      stem: <><path d="M154 306C162 260 160 226 156 190L132 158 142 152 166 178 172 140H182L180 180 206 150 215 158 186 196C182 230 184 262 192 306Z" fill="#96714f" /><path d="M170 296C172 260 170 230 171 200" stroke="#7b5a3c" strokeWidth="2.500" fill="none" /></>,
      leaf: <>{crown.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={G[i % 3]} opacity=".92" />)}{Array.from({ length: 26 }, (_, i) => { const [x, y, r] = crown[i % 6]; return <Leaf key={i} x={x + Math.cos(i * 2.4) * r * 0.66} y={y + Math.sin(i * 2.4) * r * 0.66} long={26} wide={0.32} turn={(i * 137) % 360} tone={1 + (i % 3)} /> })}</>,
      under: <Leaf x={92} y={184} long={48} wide={0.36} turn={140} pale />,
      flower: <>{[[126, 92], [204, 70], [244, 128]].map(([x, y]) => <Flower key={x} x={x} y={y} size={0.62} tone={petal} />)}</>,
      fruit: <>{[[132, 170, 1], [212, 178, 1.1], [174, 132, 0.95], [238, 150, 0.85]].map(([x, y, s]) => <Fruit key={x} x={x} y={y} size={s} crop={crop} tone={tone} />)}</>,
      root: <Roots size={1.05} />,
      shape: { leaf: { at: [150, 98], spots: [[118, 130], [196, 100], [160, 82], [150, 146], [232, 118]] }, under: { at: [70, 204], spots: [[72, 202]] }, stem: { at: [172, 252], spots: [[168, 236], [174, 272]] }, flower: { at: [244, 128], spots: [[204, 70], [126, 92]] }, fruit: { at: [212, 188], spots: [[132, 178], [212, 188], [174, 140]] }, root: { at: [188, 350], spots: [[150, 340], [194, 344]] } },
    }
  }
  if (kind === 'vine') return {
    stem: <><path d="M52 304V84M290 304V84" stroke="#a98a67" strokeWidth="7" strokeLinecap="round" /><path d="M46 104H296M46 172H296" stroke="#b9b6a8" strokeWidth="2.500" /><path d="M168 304C150 262 190 236 170 196 156 166 180 140 170 106M170 106C130 92 96 104 64 100M170 106C214 92 246 108 280 100" stroke="#8a6444" strokeWidth="7" fill="none" strokeLinecap="round" /></>,
    leaf: <>{[[88, 102, 78], [122, 98, 100], [148, 102, 120], [196, 100, 60], [226, 102, 84], [256, 102, 100], [110, 96, -60], [214, 96, -110], [170, 190, 20], [172, 160, 170]].map(([x, y, turn], i) => <Leaf key={i} x={x} y={y} long={54} wide={0.58} turn={turn} tone={i % 3} />)}</>,
    under: <Leaf x={78} y={104} long={62} wide={0.56} turn={128} pale />,
    fruit: <>{[[122, 160], [218, 166]].map(([x, y]) => <g key={x}><path d={`M${x} ${y - 52}V${y}`} stroke="#6f8f57" strokeWidth="3" />{[[-14, 0], [0, -2], [14, 0], [-20, 13], [-7, 13], [7, 13], [20, 13], [-13, 27], [0, 27], [13, 27], [-7, 40], [7, 40], [0, 53]].map(([dx, dy], i) => <circle key={i} cx={x + dx} cy={y + dy} r="9" fill={tone} stroke="#fff" strokeOpacity=".25" />)}</g>)}</>,
    flower: <>{[[262, 128], [270, 138], [256, 140], [264, 150]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4.500" fill="#dfe5a6" stroke="#a9b55f" />)}</>, root: <Roots />,
    shape: { leaf: { at: [150, 84], spots: [[122, 122], [212, 122], [112, 78], [240, 126]] }, under: { at: [54, 140], spots: [[60, 132]] }, stem: { at: [168, 250], spots: [[166, 262], [172, 218]] }, fruit: { at: [218, 188], spots: [[118, 178], [222, 184], [216, 206]] }, flower: { at: [263, 138], spots: [[263, 138]] }, root: { at: [186, 346], spots: [[150, 338], [192, 342]] } },
  }
  if (kind === 'palm' || kind === 'banana') {
    const wide = kind === 'banana' ? 0.24 : crop === 'papaya' ? 0.5 : 0.17
    return {
      stem: <><path d={kind === 'banana' ? 'M144 306C154 250 154 190 158 124H186C190 190 190 250 200 306Z' : 'M156 306C164 250 160 190 162 118H180C182 190 180 250 190 306Z'} fill={kind === 'banana' ? '#a9c07f' : '#a88560'} />{[150, 176, 202, 228, 254, 280].map((y) => <path key={y} d={`M${kind === 'banana' ? 156 : 161} ${y}q11 5 ${kind === 'banana' ? 32 : 22} 0`} stroke="#00000026" strokeWidth="2.500" fill="none" />)}</>,
      leaf: <>{[-176, -154, -128, -98, -72, -48, -24, -4].map((turn, i) => <Leaf key={turn} x={171} y={122} long={kind === 'banana' ? 122 : 112} wide={wide} turn={turn + (i < 4 ? -8 : 8)} tone={i % 3} />)}</>,
      under: <Leaf x={164} y={124} long={100} wide={wide * 1.15} turn={152} pale />,
      fruit: <>{kind === 'banana' ? <g><path d="M184 130C214 140 222 164 220 214" stroke="#7f9d5d" strokeWidth="6" fill="none" />{[0, 1, 2].map((row) => [-1, 0, 1].map((n) => <path key={`${row}${n}`} d={`M${218 + n * 12} ${156 + row * 19}q${6 + n * 5} 9 ${n * 7} 20`} stroke={tone} strokeWidth="9.500" fill="none" strokeLinecap="round" />))}</g> : [[150, 138], [192, 138], [171, 150]].map(([x, y]) => <Fruit key={x} x={x} y={y} crop="round" tone={tone} size={1.05} />)}</>,
      flower: kind === 'banana' ? <path d="M220 214C206 226 208 246 220 256 232 246 234 226 220 214Z" fill="#8d3f55" /> : <>{[[206, 116], [138, 114]].map(([x, y]) => <Flower key={x} x={x} y={y} size={0.6} tone="#f4ecc8" />)}</>,
      root: <Roots size={1.05} />,
      shape: { leaf: { at: [120, 86], spots: [[112, 84], [226, 86], [88, 122], [252, 122]] }, under: { at: [96, 158], spots: [[108, 152], [92, 160]] }, stem: { at: [172, 256], spots: [[172, 220], [174, 264]] }, fruit: { at: kind === 'banana' ? [220, 184] : [192, 146], spots: kind === 'banana' ? [[208, 172], [228, 192]] : [[150, 146], [192, 146]] }, flower: { at: kind === 'banana' ? [220, 236] : [206, 116], spots: [kind === 'banana' ? [220, 236] : [206, 116]] }, root: { at: [188, 350], spots: [[150, 340], [194, 344]] } },
    }
  }
  const under = kind === 'tuber'
  const sun = crop === 'sunflower'
  const pods: [number, number, number][] = [[134, 206, 1], [214, 178, 0.95], [146, 146, 0.8], [206, 240, 0.9]]
  return {
    stem: <><path d="M171 306C166 262 178 220 171 178 166 140 174 110 172 76" stroke="#6f9a58" strokeWidth="10" fill="none" strokeLinecap="round" /><path d="M171 238C150 228 136 220 126 206M174 214C194 204 206 196 216 178" stroke="#6f9a58" strokeWidth="5" fill="none" strokeLinecap="round" /></>,
    leaf: <>{[[172, 252, 100, -158, 0], [174, 246, 100, -20, 1], [171, 200, 100, -162, 1], [174, 188, 100, -24, 0], [171, 146, 88, -154, 2], [173, 136, 88, -30, 1], [171, 96, 70, -132, 2], [173, 90, 72, -48, 2]].map(([x, y, long, turn, tone], i) => <Spray key={i} x={x} y={y} long={long} turn={turn} tone={tone} />)}</>,
    under: <Spray x={166} y={276} long={94} turn={172} pale />,
    flower: sun ? <g transform="translate(172 72)">{Array.from({ length: 16 }, (_, i) => <path key={i} d="M0-20C-10-34-6-50 0-56 6-50 10-34 0-20Z" transform={`rotate(${i * 22.5})`} fill={i % 2 ? '#f4b400' : '#f8c93a'} />)}<circle r="24" fill="#7a4f27" /><circle r="16" fill="#935f30" /></g> : <><Flower x={172} y={64} tone={petal} /><Flower x={236} y={138} size={0.82} tone={petal} /><Flower x={112} y={120} size={0.78} tone={petal} /></>,
    ...(under || sun ? {} : { fruit: <>{pods.map(([x, y, size]) => <Fruit key={x} x={x} y={y} size={size} crop={crop} tone={tone} />)}</> }),
    root: <><Roots />{under && [[132, 344, 17], [204, 336, 20], [172, 362, 18], [230, 358, 13], [110, 366, 12]].map(([x, y, r]) => <g key={x}><ellipse cx={x} cy={y} rx={r * 1.25} ry={r} transform={`rotate(${x} ${x} ${y})`} fill={tone} stroke="#00000022" strokeWidth="1.500" /><circle cx={x - 4} cy={y - 3} r="1.800" fill="#00000033" /><circle cx={x + 6} cy={y + 3} r="1.800" fill="#00000033" /></g>)}</>,
    shape: { leaf: { at: [118, 172], spots: [[100, 226], [112, 170], [232, 160], [242, 214], [130, 110], [212, 100]] }, under: { at: [92, 290], spots: [[112, 288], [92, 296]] }, stem: { at: [172, 268], spots: [[170, 262], [174, 216]] }, flower: { at: sun ? [190, 64] : [180, 60], spots: sun ? [[160, 66], [184, 80]] : [[172, 64], [236, 138]] }, ...(under || sun ? {} : { fruit: { at: [214, 190] as Spot, spots: [[134, 216], [214, 188], [206, 250]] as Spot[] } }), root: { at: under ? [204, 338] : [188, 346], spots: under ? [[132, 344], [204, 336], [172, 362]] : [[150, 338], [192, 342]] } },
  }
}

const ORDER = ['root', 'stem', 'under', 'leaf', 'flower', 'fruit'] as const
export const shapeOf = (crop: string) => draw(kindOf(crop), crop, '#000').shape

export const Plant = memo(function Plant({ crop, tone, part, look, onPick }: { crop: string; tone: string; part?: Part; look?: LookName; onPick: (part: Part) => void }) {
  const drawing = draw(kindOf(crop), crop, tone)
  const sick = part && look ? (part === 'whole' ? 'leaf' : part) : undefined
  return <g className={`dr-plant ${part ? 'chosen' : ''} ${look === 'wilt' ? 'droop' : ''} ${look === 'small' && part === 'whole' ? 'tiny' : ''}`}>
    {ORDER.map((name) => drawing[name] && <g key={name} className={`dr-part ${part === name || part === 'whole' ? 'on' : ''} ${part === name && look ? `is-${look}` : ''}`} onClick={() => onPick(name)}>{drawing[name]}
      {sick === name && look && <Marks look={look} at={drawing.shape[name]?.spots ?? []} size={name === 'stem' ? 0.7 : 0.95} />}</g>)}
  </g>
})
