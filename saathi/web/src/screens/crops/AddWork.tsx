import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Tabs } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Field } from '../../components/Ui'
import { api } from '../../lib/api'
import { hintArt } from '../../lib/art'
import { addDays, clock, dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { SkyDay } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { isSpray, isWet, type Work } from './work'

const WORKS = [['water', 'water'], ['weed', 'leaf'], ['spray', 'spray'], ['feed', 'flask'], ['sow', 'sprout'], ['check', 'eye'], ['harvest', 'basket'], ['sell', 'scale'], ['machine', 'tractor'], ['people', 'person'], ['buy', 'cart'], ['animals', 'milk']] as const
const TIMES = ['06:00', '07:00', '10:00', '16:00', '18:00']

export function AddWork({ day: start, time: at, open, onClose, work, days }: { day: string; time: string; open: boolean; onClose: () => void; work: Work; days: SkyDay[] }) {
  return <Sheet open={open} onClose={onClose} label="+">{open && <Body key={start + at} start={start} at={at} onClose={onClose} work={work} days={days} />}</Sheet>
}

function Body({ start, at, onClose, work, days }: { start: string; at: string; onClose: () => void; work: Work; days: SkyDay[] }) {
  const { t, tr, home, language, refresh, toast, cropName, crops } = useApp()
  const [mode, setMode] = useState<'new' | 'plan'>('new')
  const [title, setTitle] = useState('')
  const [day, setDay] = useState(start < todayIso() ? todayIso() : start)
  const [time, setTime] = useState(at)
  const [repeat, setRepeat] = useState<'' | 'daily' | 'weekly' | 'monthly'>('')
  const [crop, setCrop] = useState(home?.crops[0]?.crop ?? '')
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const info = crops.find((item) => item.id === crop)
  const mine = home?.crops.find((item) => item.crop === crop)
  const [stage, setStage] = useState(mine?.stage ?? 0)
  const works = info?.stages[Math.min(stage, info.stages.length - 1)]?.work ?? []
  const sky = days.find((item) => item.day === day)
  const own = [...new Set([...(home?.crops.map((item) => item.crop) ?? []), ...(home?.profile.crops ?? [])])]
  const save = async (titles: string[]) => {
    setBusy(true)
    try {
      const cards: string[] = []
      for (const [i, name] of titles.entries()) { const reply = await api.tool('add_task', { title: name, day: mode === 'plan' ? addDays(day, i) : day, time, repeat: mode === 'plan' ? '' : repeat, ...(crop ? { crop } : {}) }); if (reply.card) cards.push(reply.card.id) }
      await refresh()
      haptic.success()
      onClose()
      work.offer(titles.length === 1 ? fmt(t.cl_added, { work: tr(titles[0]), day: dayText(day, language) }) : fmt(t.cl_addedN, { n: titles.length }), () => Promise.all(cards.map((id) => api.card(id, 'undo'))))
    } catch { toast(t.tryAgain) }
    setBusy(false)
  }
  return <div className="cl-sheet">
    <h2 className="subtitle" style={{ marginBottom: 12 }}>{t.cl_addTitle}</h2>
    <Tabs label={t.cl_addTitle} value={mode} onChange={setMode} options={[['new', t.cl_pickWork], ['plan', t.cl_fromPlan]]} />
    {mode === 'new' ? <>
      <div className="cl-works">{WORKS.map(([key, art]) => { const name = t[`cl_w_${key}`]; return <button key={key} type="button" className={title === name ? 'on' : ''} aria-pressed={title === name} onClick={() => setTitle(name)}><Icon name={art} size={24} /><span>{name}</span></button> })}</div>
      <Field label={t.whatWork}><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} /></Field>
    </> : <>
      <Field label={t.crop}><select value={crop} onChange={(event) => { setCrop(event.target.value); setStage(home?.crops.find((item) => item.crop === event.target.value)?.stage ?? 0); setPicked([]) }}><option value="">{t.noCropChosen}</option>{[...new Set([...own, ...crops.map((item) => item.id)])].map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
      {info && <><Chips label={t.allStages} value={String(Math.min(stage, info.stages.length - 1))} onChange={(value) => { setStage(Number(value)); setPicked([]) }} options={info.stages.map((item, i) => [String(i), tr(item.name)])} />
        <div className="cr-stage">{works.map((name) => { const on = picked.includes(name); return <button key={name} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => setPicked(on ? picked.filter((item) => item !== name) : [...picked, name])}><span className="glyph" style={{ width: 34, height: 34 }}><Icon name={hintArt(name)} size={17} /></span><span className="grow">{tr(name)}</span><i>{on ? <Check size={16} /> : <Plus size={16} />}</i></button> })}</div></>}
    </>}
    <div className="two"><Field label={t.day}><input type="date" value={day} min={todayIso()} onChange={(event) => event.target.value && setDay(event.target.value)} /></Field><Field label={t.time}><input type="time" value={time} onChange={(event) => event.target.value && setTime(event.target.value)} /></Field></div>
    <Chips label={t.time} options={TIMES.map((value) => [value, clock(value, language)])} value={time} onChange={setTime} />
    {mode === 'new' && <><Chips scroll={false} label={t.cl_repeat} options={[['', t.once], ['daily', t.repeat_daily], ['weekly', t.repeat_weekly], ['monthly', t.repeat_monthly]]} value={repeat} onChange={setRepeat} />
      {own.length > 0 && <Chips label={t.crop} options={[['', t.noCropChosen], ...own.map((id): [string, string] => [id, cropName(id)])]} value={crop} onChange={setCrop} />}</>}
    {(isSpray(title) || title === t.cl_w_spray || picked.some(isSpray)) && isWet(sky) && <p className="cl-wet">{fmt(t.cl_sprayRain, { mm: Math.round(sky!.rain), n: sky!.chance })}</p>}
    <button className="btn block" disabled={busy || (mode === 'new' ? title.trim().length < 2 : !picked.length)} onClick={() => void save(mode === 'new' ? [title.trim()] : picked)}>{busy ? <span className="spinner" /> : t.save}</button>
  </div>
}
