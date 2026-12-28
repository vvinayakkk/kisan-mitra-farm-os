import { BellPlus, Droplets, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Slide, Stepper, Verdict } from '../../components/Kit'
import { addDays, dayText, todayIso } from '../../lib/format'
import type { Sky, SkyDay } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { cropNeed, LITRES } from './sky'
import { Added, useWork } from './work'

const TANKER = 5000
const BUCKET = 15

export function RainLand({ sky }: { sky: Sky }) {
  const { t, home, profile, language, cropName } = useApp()
  const work = useWork()
  const days = sky.days.slice(0, 7) as (SkyDay & { et0?: number })[]
  const coming = Math.round(days.reduce((sum, day) => sum + day.rain, 0) * 10) / 10
  const land = home?.fields.reduce((sum, field) => sum + field.acres, 0) || profile?.land_acres || home?.crops[0]?.acres || 1
  const [acres, setAcres] = useState(Math.round(land * 4) / 4 || 0.25)
  useEffect(() => setAcres(Math.round(land * 4) / 4 || 0.25), [land])
  const [mm, setMm] = useState(coming)
  const water = home?.water as (NonNullable<typeof home>['water'] & { daily_mm?: number }) | null | undefined
  const need = cropNeed(days, water?.daily_mm)
  const litres = mm * acres * LITRES
  const n = (value: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)
  const tankers = litres / TANKER
  const top = Math.max(60, mm, need ?? 0)
  const fill = (value: number) => 214 - (value / top) * 150
  const wet = days.find((day) => day.chance >= 60 || day.rain >= 5)
  const crop = home?.crops[0]?.crop
  return <div className="wx-land">
    <div className="wx-field"><svg viewBox="0 0 340 250" aria-hidden>
      <path d="M0 214H340V250H0Z" fill="#a17a56" /><path d="M0 214H340V222H0Z" fill="#83613f" />
      {[24, 60, 96, 132, 254, 288, 320].map((x, i) => <g key={x} transform={`translate(${x} 214)`}><path d="M0 0V-34M0-8C-9-19-17-21-24-17-16-15-8-9 0-3M0-16C8-28 16-30 23-26 15-24 8-19 0-11M0-26C-6-36-12-38-18-35-12-33-6-28 0-21" stroke={i % 2 ? '#52734d' : '#64885a'} strokeWidth="3" fill="none" strokeLinecap="round" /></g>)}
      <g transform="translate(166 0)"><path d="M0 50V208Q0 214 6 214H58Q64 214 64 208V50" fill="#fff" fillOpacity=".75" stroke="#7f978a" strokeWidth="2.500" /><rect className="wx-water" x="2" width="60" y={fill(mm)} height={Math.max(0, 212 - fill(mm))} fill="#6fa9c9" /><path d={`M2 ${fill(mm)}q15-5 30 0t30 0`} fill="#9cc8de" />
        {[0.25, 0.5, 0.75].map((k) => <path key={k} d={`M64 ${214 - 150 * k}h-12`} stroke="#7f978a" strokeWidth="1.600" />)}
        {need !== null && <><path d={`M-10 ${fill(need)}H74`} stroke="#c4614e" strokeWidth="2.600" strokeDasharray="5 4" /><path d={`M74 ${fill(need)}l9-6v12Z`} fill="#c4614e" /></>}</g>
      {mm >= 1 && <g className="wx-rain" stroke="#6fa9c9" strokeWidth="2.200" strokeLinecap="round">{Array.from({ length: Math.min(40, 6 + Math.round(mm)) }, (_, i) => <path key={i} d={`M${(i * 53) % 340} ${(i * 37) % 170}l-3 12`} style={{ animationDelay: `${-((i * 0.37) % 1)}s` }} />)}</g>}
    </svg>
      <div className="wx-fall"><b>{fmt(t.litres, { n: n(litres) })}</b><small>{fmt(t.wx_falls, { acres })}</small></div>
      {need !== null && <div className="wx-need" style={{ top: `${(fill(need) / 250) * 100}%` }}>{fmt(t.wx_need, { crop: crop ? cropName(crop) : t.wx_no_crop })} <b>{Math.round(need)} mm</b></div>}</div>
    <Slide label={mm === coming ? t.wx_week_fall : t.wx_ifrain} value={mm} min={0} max={150} step={1} show={(value) => `${value} mm`} onChange={setMm} marks={['0', '50', '100', '150']} />
    {mm !== coming && <button type="button" className="wx-next" onClick={() => setMm(coming)}>{t.wx_use_forecast}: {coming} mm</button>}
    <Stepper label={t.wx_my_land} value={acres} step={0.25} min={0.25} max={200} show={(value) => fmt(t.acres, { n: value })} onChange={setAcres} />
    <div className="wx-tankers"><div aria-hidden>{Array.from({ length: Math.min(12, Math.ceil(tankers)) }, (_, i) => <Truck key={i} size={24} strokeWidth={1.7} />)}{tankers > 12 && <b>+{n(tankers - 12)}</b>}</div><p><b>{fmt(t.wx_tankers, { n: tankers < 10 ? Math.round(tankers * 10) / 10 : n(tankers) })}</b> · {fmt(t.wx_buckets, { n: n(litres / BUCKET) })}</p></div>
    {need !== null && <Verdict tone={mm >= need ? 'good' : 'warn'} icon={Droplets} title={mm >= need ? t.wx_enough : fmt(t.wx_short, { mm: Math.round(need - mm) })}>{t.wx_need_note}</Verdict>}
    {water && <div className="card wx-advice"><h3>{t.waterTitle}</h3><Verdict tone={water.level === 'now' ? 'bad' : water.level === 'soon' ? 'warn' : 'good'} title={t[`water_${water.level}`]}>{water.level === 'skip' ? t.wx_skip_body : fmt(t.wx_soon_body, { mm: water.need_mm, n: n(water.litres) })}</Verdict>
      {water.level !== 'skip' && <button type="button" className="btn block" disabled={work.busy} onClick={() => void work.add([{ title: t.wx_task_water, day: addDays(todayIso(), water.level === 'now' ? 0 : 1), time: '07:00', crop }])}><Droplets size={18} />{t.wx_plan_water}</button>}
      <div className="wx-wet"><span>{wet ? fmt(t.wx_rain_when, { day: dayText(wet.day, language) }) : t.wx_rain_none}</span>{wet && wet.day > todayIso() && <button type="button" className="btn soft sm" disabled={work.busy} onClick={() => void work.add([{ title: t.wx_rain_task, day: addDays(wet.day, -1), time: '18:00' }])}><BellPlus size={16} />{t.wx_rain_remind}</button>}</div>
      <Added work={work} /></div>}
    <p className="tiny">{t.wx_tank_note}</p>
  </div>
}
