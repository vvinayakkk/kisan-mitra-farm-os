import { CalendarCheck, Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { Icon } from '../../components/Glyph'
import { api } from '../../lib/api'
import { hintArt } from '../../lib/art'
import { addDays, dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Stage } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { press } from './lib'

type Offer = (text: string, back: () => Promise<unknown>) => void
const W = 340
const wave = (x: number) => 46 + Math.sin((x / W) * Math.PI * 3.1 + 0.5) * 20

/** The crop's life as a winding field road. Tap a stop to see its work; tap a work to put it in the calendar. */
export function Road({ stages, day, crop, offer }: { stages: Stage[]; day: number | null; crop: string; offer: Offer }) {
  const { t, tr, language, toast, refresh, home } = useApp()
  const total = stages.reduce((sum, stage) => sum + stage.days, 0)
  const ends = stages.map((_, i) => stages.slice(0, i + 1).reduce((sum, stage) => sum + stage.days, 0))
  const now = day === null ? 0 : Math.min(stages.length - 1, Math.max(0, ends.findIndex((end) => day < end) === -1 ? stages.length - 1 : ends.findIndex((end) => day < end)))
  const [open, setOpen] = useState(now)
  const [added, setAdded] = useState<string[]>([])
  const path = (from: number, to: number) => Array.from({ length: 61 }, (_, i) => { const x = from + ((to - from) * i) / 60; return `${i ? 'L' : 'M'}${x.toFixed(1)} ${wave(x).toFixed(1)}` }).join('')
  const at = (share: number) => 16 + Math.min(1, Math.max(0, share)) * (W - 32)
  const here = at((day ?? 0) / total)
  const stops = stages.map((_, i) => at(((i ? ends[i - 1] : 0) + ends[i]) / 2 / total))
  for (let i = 1; i < stops.length; i += 1) stops[i] = Math.max(stops[i], stops[i - 1] + 34)
  const over = Math.max(0, stops.at(-1)! - (W - 18))
  const spots = stops.map((x, i) => x - (over * i) / Math.max(1, stops.length - 1))
  const stage = stages[open]
  const add = async (work: string, index: number) => {
    const key = `${open}${work}`
    const planned = addDays(stage.from, index * Math.max(1, Math.floor(stage.days / 3)))
    const when = planned > todayIso() ? planned : addDays(todayIso(), 1)
    haptic.success()
    setAdded((old) => [...old, key])
    try {
      const reply = await api.tool('add_task', { title: work, day: when, time: '07:00', crop })
      await refresh()
      offer(fmt(t.cr_workAdded, { work: tr(work), day: dayText(when, language) }), async () => { setAdded((old) => old.filter((item) => item !== key)); if (reply.card) await api.card(reply.card.id, 'undo') })
    } catch { setAdded((old) => old.filter((item) => item !== key)); toast(t.tryAgain) }
  }
  const planned = (work: string) => home?.tasks.find((task) => task.crop === crop && task.title === work && task.day >= addDays(stage.from, -3) && task.day <= addDays(stage.to, 3))
  return <div className="cr-road">
    <svg viewBox={`0 -12 ${W} 100`} role="group" aria-label={t.allStages}>
      <path d={path(0, W)} stroke="#e3dcc8" strokeWidth="22" fill="none" /><path d={path(0, W)} stroke="#fff" strokeWidth="1.6" strokeDasharray="7 7" fill="none" />
      {day !== null && <path d={path(0, here)} stroke="var(--leaf)" strokeWidth="22" fill="none" strokeLinecap="butt" />}
      {spots.map((x, i) => <g key={i} {...press(() => setOpen(i))} aria-pressed={open === i} aria-label={tr(stages[i].name)}>
        <circle cx={x} cy={wave(x)} r="22" fill="transparent" />
        <circle cx={x} cy={wave(x)} r={open === i ? 16 : 12.5} fill={open === i ? 'var(--forest)' : '#fff'} stroke={day !== null && i < now ? 'var(--sage)' : open === i ? 'var(--forest)' : 'var(--leaf)'} strokeWidth="2" />
        {day !== null && i < now && open !== i ? <g transform={`translate(${x - 6} ${wave(x) - 6})`} color="var(--sage)"><Check size={12} strokeWidth={3} /></g> : <text x={x} y={wave(x) + 4.2} textAnchor="middle" fontSize="12" fontWeight="700" fill={open === i ? '#fff' : 'var(--forest)'}>{i + 1}</text>}
      </g>)}
      {day !== null && <g transform={`translate(${here} ${wave(here) - 13})`} pointerEvents="none"><path d="M0 0v-19" stroke="var(--clay)" strokeWidth="2" /><path d="M0-20l13 4.500-13 4.500z" fill="var(--clay)" /></g>}
    </svg>
    <div className="cr-stage"><div className="row between"><b>{tr(stage.name)}</b><small>{dayText(stage.from, language)} – {dayText(stage.to, language)}</small></div>
      {stage.work.map((work, i) => { const saved = planned(work); const on = Boolean(saved) || added.includes(`${open}${work}`); return <button key={work} type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={on} aria-label={fmt(on ? t.cr_inWork : t.cr_addWork, { work: tr(work) })} onClick={() => void add(work, i)}>
        <span className="glyph" style={{ width: 34, height: 34 }}><Icon name={hintArt(work)} size={17} /></span><span className="grow">{tr(work)}{saved && <small>{dayText(saved.day, language)}</small>}</span><i>{on ? <CalendarCheck size={16} /> : <Plus size={16} />}</i></button> })}
    </div>
  </div>
}
