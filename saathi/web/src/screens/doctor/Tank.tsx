import { CalendarPlus, Check, Wind } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Stepper, Tabs, Verdict } from '../../components/Kit'
import { Field } from '../../components/Ui'
import { addDays, dayText, hourOf, todayIso, weekday } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt, useApp } from '../../state'
import { Added, useWork } from '../weather/work'
import { measure, mixFor, type Mix } from './mix'

const GEAR = ['mask', 'goggles', 'gloves', 'sleeves', 'boots'] as const
type Gear = typeof GEAR[number]
const num = (text: string) => Number(text.replace(',', '.')) || 0

const DRESS: Record<Gear, ReactNode> = {
  sleeves: <><path d="M44 78C30 84 22 108 18 134L30 138 46 108V158H94V108L110 138 122 134C118 108 110 84 96 78Z" fill="#7f9d76" stroke="#52734d" strokeWidth="2" /><path d="M70 80V156" stroke="#52734d" strokeWidth="1.600" strokeDasharray="4 4" /></>,
  boots: <path d="M48 212H67V236H40C38 228 42 224 48 222ZM73 212H92V222C98 224 102 228 100 236H73Z" fill="#3f5a3a" />,
  gloves: <><path d="M16 132 31 137 28 154C24 160 14 157 14 150Z" fill="#e2b84f" stroke="#b58a26" strokeWidth="1.500" /><path d="M124 132 109 137 112 154C116 160 126 157 126 150Z" fill="#e2b84f" stroke="#b58a26" strokeWidth="1.500" /></>,
  goggles: <><path d="M48 44H92" stroke="#3b4a43" strokeWidth="3" /><rect x="51" y="38" width="17" height="13" rx="6" fill="#cfe4ec" stroke="#3b4a43" strokeWidth="2.500" /><rect x="72" y="38" width="17" height="13" rx="6" fill="#cfe4ec" stroke="#3b4a43" strokeWidth="2.500" /></>,
  mask: <><path d="M55 54C62 50 78 50 85 54 86 66 78 72 70 72S54 66 55 54Z" fill="#fff" stroke="#8aa39a" strokeWidth="2" /><path d="M55 56 47 50M85 56 93 50M60 60H80" stroke="#8aa39a" strokeWidth="1.800" /></>,
}

function Farmer({ on }: { on: Gear[] }) {
  return <svg viewBox="0 0 140 244" aria-hidden className="dr-farmer"><path d="M50 150H90L92 226H73L70 172 67 226H48Z" fill="#c9b491" /><path d="M46 80C34 86 26 108 22 142L30 144 48 110V156H92V110L110 144 118 142C114 108 106 86 94 80Z" fill="#efe6d2" /><path d="M22 140C18 148 20 156 26 156S32 150 31 143ZM118 140C122 148 120 156 114 156S108 150 109 143ZM48 226H67V234H42ZM73 226H92L98 234H73ZM62 66H78V84H62Z" fill="#a8714c" /><circle cx="70" cy="48" r="23" fill="#b97f57" /><path d="M46 40C44 18 96 18 94 40 84 32 56 32 46 40Z" fill="#c4614e" /><path d="M44 41C54 30 86 30 96 41 88 40 52 40 44 41Z" fill="#a94c3b" /><circle cx="61" cy="46" r="2" fill="#2f2a22" /><circle cx="79" cy="46" r="2" fill="#2f2a22" /><path d="M63 60Q70 65 77 60" stroke="#6b3f28" strokeWidth="2" fill="none" strokeLinecap="round" />
    {GEAR.slice().reverse().map((name) => on.includes(name) && <g key={name} className="dr-wear">{DRESS[name]}</g>)}</svg>
}

export function Tank({ crop }: { crop: string }) {
  const { t, home, profile, language } = useApp()
  const work = useWork()
  const [way, setWay] = useState<Mix['way']>('litre')
  const [unit, setUnit] = useState('ml')
  const [amount, setAmount] = useState('')
  const [water, setWater] = useState('')
  const [tank, setTank] = useState(16)
  const [acres, setAcres] = useState(() => Math.round((home?.crops.find((row) => row.crop === crop)?.acres ?? profile?.land_acres ?? 1) * 4) / 4 || 1)
  const [gear, setGear] = useState<Gear[]>([])
  const [wait, setWait] = useState('')
  const mix = mixFor({ way, amount: num(amount), water: num(water), tank, acres })
  const spray = home?.weather?.spray[0]
  const [day, setDay] = useState(spray?.from.slice(0, 10) ?? todayIso())
  const free = addDays(day, Math.round(num(wait)))
  const each = mix ? measure(mix.each, unit) : way === 'litre' && num(amount) > 0 ? measure(num(amount) * tank, unit) : '?'
  const save = () => { if (mix) void work.add([{ title: fmt(t.dr_tank_task, { n: mix.tanks, amount: each }), day, time: spray?.from.startsWith(day) ? spray.from.slice(11, 16) : '07:00', crop }, ...(num(wait) >= 1 ? [{ title: t.dr_wait_task, day: free, crop }] : [])]) }
  return <div className="dr-tank">
    <p className="dr-lead-text">{t.dr_tank_lead}</p>
    <div className="dr-mixer">
      <svg viewBox="0 0 200 210" aria-hidden><path d="M60 40H140Q156 40 156 56V176Q156 192 140 192H60Q44 192 44 176V56Q44 40 60 40Z" fill="#fff" stroke="#8aa39a" strokeWidth="3" /><clipPath id="dr-tank"><path d="M60 42H140Q154 42 154 56V176Q154 190 140 190H60Q46 190 46 176V56Q46 42 60 42Z" /></clipPath>
        <g clipPath="url(#dr-tank)"><g className="dr-fill" style={{ transform: `translateY(${mix ? 0 : 96}px)` }}><path d="M0 72Q25 62 50 72T100 72 150 72 200 72V210H0Z" fill="#a9cfa0" /><path d="M0 78Q25 68 50 78T100 78 150 78 200 78V210H0Z" fill="#8dbb84" /></g></g>
        <path d="M82 40V26H118V40" fill="#52734d" /><path d="M156 150H176Q186 150 186 138V70" stroke="#52734d" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M186 70 176 40M170 30l-8-9M180 28l1-12M188 32l8-9" stroke="#52734d" strokeWidth="3.500" strokeLinecap="round" /><path d="M44 74C28 84 28 150 44 160" stroke="#a98a67" strokeWidth="6" fill="none" /></svg>
      <div className="dr-each"><small>{t.dr_tank_each}</small><b>{each}</b><span>{fmt(t.dr_litre, { n: mix ? Math.round(Math.min(tank, mix.water) * 10) / 10 : tank })}</span></div>
    </div>
    <div className="dr-form"><Tabs<Mix['way']> label={t.dr_tank_way} value={way} onChange={setWay} options={[['litre', t.dr_per_litre], ['acre', t.dr_per_acre]]} />
      <div className="two"><Field label={t.dr_tank_amount}><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="?" /></Field><Field label={t.dr_tank_unit}><select value={unit} onChange={(event) => setUnit(event.target.value)}><option value="ml">ml</option><option value="g">g</option></select></Field></div>
      <Field label={t.dr_tank_water}><input inputMode="decimal" value={water} onChange={(event) => setWater(event.target.value)} placeholder="?" /></Field>
      <div className="dr-sizes" role="group" aria-label={t.dr_tank_size}><small>{t.dr_tank_size}</small>{[10, 12, 15, 16, 20].map((size) => <button key={size} type="button" className={tank === size ? 'on' : ''} aria-pressed={tank === size} aria-label={`${t.dr_tank_size} ${fmt(t.dr_litre, { n: size })}`} onClick={() => { haptic.tap(); setTank(size) }}>{size}</button>)}</div>
      <Stepper label={t.dr_tank_acres} value={acres} step={0.25} min={0.25} max={100} show={(value) => fmt(t.acres, { n: value })} onChange={setAcres} /></div>
    {!mix ? <p className="soft-line dr-wide">{num(amount) > 0 && !num(water) ? t.dr_tank_need_water : t.dr_tank_fill}</p> : <div className="dr-answer dr-wide" aria-live="polite">
      <h3>{mix.tanks === 1 ? t.dr_tank_one : fmt(t.dr_tank_result, { n: mix.tanks })}</h3>
      <div className="dr-tanks" aria-hidden>{Array.from({ length: Math.min(30, mix.tanks) }, (_, i) => <i key={i}><b style={{ height: `${i < mix.full ? 100 : (mix.last / tank) * 100}%` }} /></i>)}{mix.tanks > 30 && <span>+{mix.tanks - 30}</span>}</div>
      {mix.full > 0 && mix.last > 0 && <p>{fmt(t.dr_tank_last, { water: Math.round(mix.last * 10) / 10, amount: measure(mix.lastAmount, unit) })}</p>}
      <div className="figures"><div className="figure"><b>{measure(mix.total, unit)}</b><small>{t.dr_tank_total}</small></div><div className="figure"><b>{fmt(t.dr_litre, { n: Math.round(mix.water) })}</b><small>{t.dr_tank_all_water}</small></div></div></div>}
    <div className="dr-gear dr-wide"><Farmer on={gear} /><div><h3>{t.dr_gear}</h3>{GEAR.map((name) => { const on = gear.includes(name); return <button key={name} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => { haptic.tap(); setGear(on ? gear.filter((one) => one !== name) : [...gear, name]) }}><span>{on && <Check size={15} strokeWidth={3} />}</span>{t[`dr_gear_${name}`]}</button> })}<p className={gear.length === GEAR.length ? 'ready' : ''}>{gear.length === GEAR.length ? t.dr_gear_ready : fmt(t.dr_gear_left, { n: GEAR.length - gear.length })}</p></div></div>
    <div className="dr-form dr-wide"><div className="two"><Field label={t.dr_spray_day}><input type="date" min={todayIso()} value={day} onChange={(event) => event.target.value && setDay(event.target.value)} /></Field><Field label={t.dr_wait}><input inputMode="numeric" value={wait} onChange={(event) => setWait(event.target.value)} placeholder="?" /></Field></div>
      {spray && <p className="dr-line"><Wind size={18} /><span>{fmt(t.dr_tank_when, { day: weekday(spray.from.slice(0, 10), language), from: hourOf(spray.from, language), to: hourOf(spray.to, language) })}</span></p>}
      {num(wait) >= 1 && <Verdict tone="warn" title={fmt(t.dr_wait_until, { day: dayText(free, language) })} />}
      <button type="button" className="btn block" disabled={!mix || work.busy} onClick={save}><CalendarPlus size={18} />{t.dr_tank_save}</button><Added work={work} /></div>
  </div>
}
