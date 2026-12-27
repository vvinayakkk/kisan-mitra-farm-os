import { CloudRain, Droplet, Wind } from 'lucide-react'
import { memo, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useApp } from '../../state'
import { CLOUD, heaven, shades, type Moment } from './sky'

const HIGH = 420
const LAND = 296
const random = (n: number) => { const x = Math.sin(n * 91.7) * 4375.5; return x - Math.floor(x) }

const Cloud = ({ x, y, size, tone, shade, slow }: { x: number; y: number; size: number; tone: string; shade: string; slow: number }) =>
  <g transform={`translate(${x} ${y}) scale(${size})`}><g className="wx-drift" style={{ animationDuration: `${slow}s` }}><path d="M12 44C-6 44-8 22 9 19 10 1 34-6 44 9 58 0 76 10 73 26 90 27 90 44 74 44Z" fill={tone} /><path d="M12 44C2 44-3 37-1 30 12 40 58 38 85 34 84 40 80 44 74 44Z" fill={shade} opacity=".5" /></g></g>

const Stalk = ({ tall, green, deep }: { tall: number; green: string; deep: string }) => <g transform={`scale(${tall})`}>
  <path d="M0 0C1-22 0-46 0-74" stroke={deep} strokeWidth="3" fill="none" strokeLinecap="round" />
  <path d="M0-16C-10-30-22-34-31-28-22-27-10-20 0-10Z" fill={green} /><path d="M0-26C9-42 21-46 31-40 21-38 9-30 0-20Z" fill={deep} />
  <path d="M0-40C-8-54-19-58-27-53-18-51-8-44 0-34Z" fill={green} /><path d="M0-50C7-64 17-67 24-62 16-60 7-54 0-44Z" fill={green} />
  <path d="M0-70C-5-78-4-90 0-98 4-90 5-78 0-70Z" fill="#e0bd5c" /><path d="M0-72V-94M-2.500-78 0-81 2.500-78M-2.500-85 0-88 2.500-85" stroke="#b98f33" strokeWidth="1" fill="none" /></g>

/** The still parts, drawn once per width. */
const Ground = memo(function Ground({ wide }: { wide: number }) {
  const far = Array.from({ length: Math.ceil(wide / 21) + 1 }, (_, i) => i * 21 + random(i) * 6)
  return <>
    <path d={`M0 ${LAND - 26}C${wide * 0.14} ${LAND - 74} ${wide * 0.3} ${LAND - 62} ${wide * 0.46} ${LAND - 30}S${wide * 0.8} ${LAND - 78} ${wide} ${LAND - 38}V${HIGH}H0Z`} fill="#a9bf9a" />
    <path d={`M0 ${LAND - 4}C${wide * 0.2} ${LAND - 34} ${wide * 0.42} ${LAND - 6} ${wide * 0.62} ${LAND - 16}S${wide * 0.9} ${LAND - 26} ${wide} ${LAND - 8}V${HIGH}H0Z`} fill="#8fad79" />
    <g transform={`translate(${wide - 92} ${LAND - 12})`}><path d="M0 0V-24H40V0Z" fill="#efe3cb" /><path d="M-7-22 20-44 47-22Z" fill="#b5694c" /><path d="M15 0V-14H26V0Z" fill="#7a5a44" /></g>
    <g transform={`translate(${wide - 132} ${LAND - 6})`}><path d="M0 4C2-12 1-24 0-34" stroke="#7a5a44" strokeWidth="5" strokeLinecap="round" /><g className="wx-tree"><circle cy="-46" r="19" fill="#5f8455" /><circle cx="-13" cy="-36" r="13" fill="#6d9360" /><circle cx="13" cy="-35" r="14" fill="#557a4c" /></g></g>
    <path d={`M0 ${LAND + 8}C${wide * 0.3} ${LAND - 8} ${wide * 0.7} ${LAND + 18} ${wide} ${LAND + 2}V${HIGH}H0Z`} fill="#6f9160" />
    {far.map((x, i) => <path key={i} d={`M${x} ${LAND + 24}q-5-10-8-11M${x} ${LAND + 24}q0-10 1-16M${x} ${LAND + 24}q5-9 9-10`} stroke={i % 2 ? '#86a873' : '#94b57f'} strokeWidth="2.400" fill="none" strokeLinecap="round" />)}
    <path d={`M0 ${LAND + 36}C${wide * 0.35} ${LAND + 24} ${wide * 0.7} ${LAND + 44} ${wide} ${LAND + 30}V${HIGH}H0Z`} fill="#54764a" />
  </>
})

const Row = memo(function Row({ wide }: { wide: number }) {
  const count = Math.max(8, Math.round(wide / 40))
  return <>{Array.from({ length: count }, (_, i) => <g key={i} transform={`translate(${((i + 0.5) * wide) / count + random(i + 7) * 10 - 5} ${LAND + 66 + random(i + 3) * 7})`}><g className="wx-stalk" style={{ animationDelay: `${-random(i) * 2.4}s` }}><Stalk tall={0.74 + random(i + 20) * 0.2} green={i % 2 ? '#7da165' : '#8bb06f'} deep="#4f7544" /></g></g>)}</>
})

export function Scene({ now, rise, set, title, note, onTurn, used, children }: { now: Moment; rise: number; set: number; title: string; note?: string; onTurn: (hours: number) => void; used: boolean; children?: ReactNode }) {
  const { t } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<number | null>(null)
  const [wide, setWide] = useState(342)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWide(Math.max(260, Math.round(entry.contentRect.width))))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const at = heaven(now.clock, rise, set)
  const [top, low] = shades(at.height, now.sky)
  const dark = at.height < 0.06
  const cover = CLOUD[now.sky] ?? 0.3
  const x = 40 + (wide - 80) * at.part
  const y = LAND - 34 - Math.abs(at.height) * 128
  const drops = now.rain > 0.05 || ['drizzle', 'rain', 'heavy_rain', 'storm'].includes(now.sky) ? Math.round(Math.min(1, 0.22 + now.rain / 5) * (wide / 5)) : 0
  const stars = useMemo(() => Array.from({ length: Math.round(wide / 9) }, (_, i) => [random(i) * wide, 12 + random(i + 50) * (LAND - 100), 0.6 + random(i + 90) * 1.1]), [wide])
  const cloudTone = dark ? '#5a6a7d' : now.sky === 'storm' || now.sky === 'heavy_rain' ? '#9aa6ac' : '#ffffff'
  const cloudShade = dark ? '#3f4e61' : cover > 0.8 ? '#7f8d95' : '#d5dfe1'
  const start = (event: PointerEvent<SVGSVGElement>) => { event.currentTarget.setPointerCapture(event.pointerId); from.current = event.clientX }
  const turn = (event: PointerEvent) => {
    if (from.current === null) return
    onTurn(((event.clientX - from.current) / (wide - 80)) * (at.day ? set - rise : 24 - set + rise))
    from.current = event.clientX
  }
  const stop = () => { from.current = null }
  return <div className={`wx-scene ${dark ? 'dark' : ''}`} ref={box} style={{ '--bend': `${Math.min(34, now.wind * 0.95)}deg`, '--pace': `${Math.max(0.7, 3.2 - now.wind * 0.07)}s` } as React.CSSProperties}>
    <svg viewBox={`0 0 ${wide} ${HIGH}`} width="100%" height={HIGH} aria-hidden onPointerDown={start} onPointerMove={turn} onPointerUp={stop} onPointerCancel={stop}>
      <defs><linearGradient id="wx-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={low} /></linearGradient><radialGradient id="wx-glow"><stop offset="0" stopColor={at.day ? '#fff3c4' : '#dfe8f2'} stopOpacity=".85" /><stop offset="1" stopColor={at.day ? '#fff3c4' : '#dfe8f2'} stopOpacity="0" /></radialGradient></defs>
      <rect width={wide} height={LAND + 20} fill="url(#wx-sky)" />
      {dark && <g opacity={Math.min(1, -at.height * 2 + 0.15) * (1 - cover * 0.8)} fill="#fff">{stars.map(([sx, sy, r], i) => <circle key={i} cx={sx} cy={sy} r={r} opacity={0.4 + random(i) * 0.6} />)}</g>}
      <path d={`M40 ${LAND - 34}${Array.from({ length: 24 }, (_, i) => `L${40 + ((wide - 80) * (i + 1)) / 24} ${LAND - 34 - Math.sin((Math.PI * (i + 1)) / 24) * 128}`).join('')}`} fill="none" stroke={dark ? '#fff' : '#3a5a52'} strokeOpacity=".28" strokeWidth="1.600" strokeDasharray="1 8" strokeLinecap="round" />
      <g opacity={cover > 0.8 ? 0.4 : 1} transform={`translate(${x} ${y})`}><circle r="62" fill="url(#wx-glow)" opacity={1 - cover * 0.6} />
        {!used && <g className="wx-pull" stroke={dark ? '#fff' : '#365333'} strokeWidth="2.600" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M34-7l7 7-7 7M-34-7l-7 7 7 7" /></g>}
        {at.day ? <circle r="23" fill={cover > 0.6 ? '#f2dfa6' : '#f6c544'} stroke="#fff" strokeOpacity=".8" strokeWidth="3" /> : <><circle r="21" fill="#f3efdf" /><circle cx="-6" cy="-5" r="4" fill="#dcd6c2" /><circle cx="7" cy="5" r="5.500" fill="#dcd6c2" /><circle cx="5" cy="-10" r="2.500" fill="#dcd6c2" /></>}</g>
      <g className="wx-clouds" style={{ opacity: cover ? 0.35 + cover * 0.65 : 0 }}><Cloud x={wide * 0.52} y={64} size={1.25} tone={cloudTone} shade={cloudShade} slow={19} /><Cloud x={wide * 0.12} y={132} size={1.05} tone={cloudTone} shade={cloudShade} slow={25} />{cover > 0.6 && <><Cloud x={wide * 0.66} y={148} size={1.35} tone={cloudTone} shade={cloudShade} slow={22} /><Cloud x={wide * 0.3} y={86} size={1.5} tone={cloudTone} shade={cloudShade} slow={28} />{wide > 600 && <><Cloud x={wide * 0.84} y={84} size={1.6} tone={cloudTone} shade={cloudShade} slow={24} /><Cloud x={wide * 0.45} y={150} size={1.3} tone={cloudTone} shade={cloudShade} slow={30} /></>}</>}</g>
      <g style={dark ? { filter: `brightness(${(1 - Math.min(0.55, 0.16 - at.height * 0.5)).toFixed(2)}) saturate(.8)` } : undefined}><Ground wide={wide} />
      <g className="wx-sock" transform={`translate(${Math.min(58, wide * 0.15)} ${LAND + 14})`}><path d="M0 0V-74" stroke="#f4f1e6" strokeWidth="3.500" strokeLinecap="round" /><g transform="translate(0 -72)"><g style={{ transform: `rotate(${Math.max(4, 78 - now.wind * 3.4)}deg)`, transition: 'transform .3s' }}><g className="wx-flap"><path d="M0-7 36-4V5L0 8Z" fill="#c4614e" /><path d="M9-6.300 18-5.500V6.500L9 7.300ZM27-4.800 36-4V5L27 5.800Z" fill="#fff" /></g></g></g></g></g>
      {drops > 0 && <g className="wx-rain" stroke={dark ? '#bcd3e6' : '#5f8fae'} strokeWidth="1.800" strokeLinecap="round" opacity=".75">{Array.from({ length: drops }, (_, i) => <path key={i} d={`M${random(i) * (wide + 60)} ${-20 + random(i + 31) * LAND}l${-2 - now.wind * 0.18} 13`} style={{ animationDelay: `${-random(i + 11)}s` }} />)}</g>}
      {now.sky === 'storm' && <path className="wx-bolt" d={`M${wide * 0.62} 120l-16 40h13l-9 36 28-48h-14l10-28Z`} fill="#ffe48a" />}
      <g style={dark ? { filter: `brightness(${(1 - Math.min(0.5, 0.14 - at.height * 0.45)).toFixed(2)}) saturate(.8)` } : undefined}><Row wide={wide} />
      <path d={`M0 ${LAND + 74}C${wide * 0.3} ${LAND + 62} ${wide * 0.7} ${LAND + 80} ${wide} ${LAND + 68}V${HIGH}H0Z`} fill="#3e5c38" /></g>
      {now.sky === 'fog' && <rect y={LAND - 110} width={wide} height={150} fill="#e6ebe8" opacity=".55" />}
    </svg>
    <div className="wx-read" aria-live="off"><span>{title}</span><b>{Math.round(now.temp)}°</b><em>{t[`sky_${now.sky}` as 'sky_clear'] ?? ''}{note ? ` · ${note}` : ''}</em></div>
    <div className="wx-facts"><span><b><CloudRain size={16} />{Math.round(now.chance)}%</b>{t.wx_chance}</span><span><b><Wind size={16} />{Math.round(now.wind)} km/h</b>{t.wind}</span>{now.humidity !== undefined && <span><b><Droplet size={16} />{Math.round(now.humidity)}%</b>{t.humidity}</span>}</div>
    {!used && <p className="wx-hint">{t.wx_hint}</p>}
    {children}
  </div>
}
