import { ArrowLeft, ArrowRight, CloudRain, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Icon } from '../../components/Glyph'
import { api } from '../../lib/api'
import { hintArt } from '../../lib/art'
import { addDays, clock, dayText, gap, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Json, SkyDay, Task } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useUndo } from './lib'

export const isSpray = (title: string) => /spray|pesticid|fungicid|छिड़|फवार|फवा/i.test(title)
export const isWet = (day?: SkyDay) => Boolean(day && (day.rain >= 2 || day.chance >= 50))
export const taskArt = (task: { title: string }) => hintArt(task.title)
/** The next day a repeated work comes from its saved day, matching how the server moves it on. */
export const fallsOn = (task: Task, day: string) => {
  const by = gap(task.day, day)
  return by === 0 || (by > 0 && (task.repeat === 'daily' || (task.repeat === 'weekly' && by % 7 === 0) || (task.repeat === 'monthly' && by % 30 === 0)))
}

/** Work with every change shown at once, saved behind it, and one tap to take it back. */
export function useWork() {
  const { t, tr, home, refresh, toast, language } = useApp()
  const [local, setLocal] = useState<Record<string, Partial<Task> | null>>({})
  const [bar, offer] = useUndo()
  const tasks = (home?.tasks ?? []).filter((task) => local[task.id] !== null).map((task) => ({ ...task, ...local[task.id] }))
  const settle = (ids: string[]) => setLocal((old) => Object.fromEntries(Object.entries(old).filter(([id]) => !ids.includes(id))))
  const change = async (rows: Task[], next: Partial<Task> | null, act: (task: Task) => Promise<Json | undefined>, back: (task: Task, reply: Json | undefined) => Promise<unknown>, text: string) => {
    const ids = rows.map((task) => task.id)
    setLocal((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, next])) }))
    haptic.success()
    try {
      const replies = await Promise.all(rows.map(act))
      await refresh()
      offer(text, () => Promise.all(rows.map((task, i) => back(task, replies[i]))))
    } catch { toast(t.tryAgain) }
    settle(ids)
  }
  const put = (task: Task, value: Json) => api.put<Json>(`/tasks/${task.id}`, value)
  const name = (rows: Task[]) => (rows.length === 1 ? tr(rows[0].title) : fmt(t.cl_works, { n: rows.length }))
  return {
    tasks, bar, offer,
    move: (rows: Task[], day: string) => change(rows, { day }, (task) => put(task, { day }), (task) => put(task, { day: task.day }), fmt(t.cl_moved, { work: name(rows), day: dayText(day, language) })),
    done: (task: Task) => change([task], null, () => api.post<Json>(`/tasks/${task.id}/done`), async (_, reply) => { await put(task, { status: 'open', day: task.day }); if (reply?.entry) await api.del(`/entries/${reply.entry}`) }, fmt(t.cl_doneText, { work: tr(task.title) })),
    drop: (task: Task) => change([task], null, () => put(task, { status: 'dropped' }), () => put(task, { status: 'open' }), fmt(t.cl_dropped, { work: tr(task.title) })),
  }
}
export type Work = ReturnType<typeof useWork>

export function WorkLine({ task, work, days, open, onOpen }: { task: Task; work: Work; days: SkyDay[]; open: boolean; onOpen: () => void }) {
  const { t, tr, language, cropName } = useApp()
  const today = todayIso()
  const sky = days.find((day) => day.day === task.day)
  const wet = isSpray(task.title) && isWet(sky)
  const dry = wet ? days.find((day) => day.day > task.day && !isWet(day)) : undefined
  return <div className={`cl-line ${open ? 'on' : ''} ${task.day < today ? 'late' : ''}`} role="group" aria-label={tr(task.title)}>
    <div className="cl-line-top">
      <button type="button" className="tick" aria-label={fmt(t.markDone, { title: tr(task.title) })} onClick={() => void work.done(task)} />
      <button type="button" className="cl-line-main" aria-expanded={open} onClick={onOpen}><span className="glyph" style={{ width: 36, height: 36 }}><Icon name={taskArt(task)} size={18} /></span><span className="grow"><b>{tr(task.title)}</b><small>{[task.day === today ? t.today : dayText(task.day, language), task.time && clock(task.time, language), task.crop && cropName(task.crop), task.repeat && t[`repeat_${task.repeat}` as 'repeat_daily']].filter(Boolean).join(' · ')}</small></span></button>
    </div>
    {wet && <p className="cl-wet"><CloudRain size={17} /><span>{fmt(t.cl_sprayRain, { mm: Math.round(sky!.rain), n: sky!.chance })}</span>{dry && <button type="button" onClick={() => void work.move([task], dry.day)}>{fmt(t.cl_toDry, { day: dayText(dry.day, language) })}</button>}</p>}
    {open && <div className="cl-acts">
      <button type="button" onClick={() => void work.move([task], addDays(task.day, -1))}><ArrowLeft size={17} />{t.cl_earlier}</button>
      <button type="button" onClick={() => void work.move([task], addDays(task.day, 1))}>{t.cl_later}<ArrowRight size={17} /></button>
      <label><input type="date" value={task.day} aria-label={t.cl_moveTo} onChange={(event) => event.target.value && void work.move([task], event.target.value)} /></label>
      <button type="button" className="danger" onClick={() => void work.drop(task)}><Trash2 size={17} />{t.remove}</button>
    </div>}
  </div>
}
