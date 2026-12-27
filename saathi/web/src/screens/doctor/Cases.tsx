import { BookOpen, Camera, Check, Equal, Phone, Trash2, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useKept, Verdict } from '../../components/Kit'
import { shrinkTo } from './photo'
import { api } from '../../lib/api'
import { addDays, dayText, gap, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt, useApp } from '../../state'
import { Swatch, type LookName, type Part, type Problem } from './looks'

export type Feel = 'better' | 'same' | 'worse'
export interface Case { crop: string; problem: string; name: string; start: string; part: Part; look: LookName | null; checks: { day: number; feel: Feel; on: string }[]; well?: string; cards?: string[] }
interface Shot { of: string; day: number; image: string }
const FEELS: [Feel, LucideIcon][] = [['better', TrendingUp], ['same', Equal], ['worse', TrendingDown]]
/** Checks fall on day 0, 3 and 7, then every fourth day until the plant is well. */
export const checkDay = (index: number) => [0, 3, 7][index] ?? 7 + (index - 2) * 4

export function useCases() {
  const { t, tr, toast, refresh, cropName } = useApp()
  const kept = useKept<Case>('cases')
  const start = async (crop: string, problem: Pick<Problem, 'id' | 'name'> & Partial<Problem>) => {
    const mark = problem.marks?.[0]
    const row: Case = { crop, problem: problem.id, name: problem.name, start: todayIso(), part: mark?.part ?? 'leaf', look: mark?.look ?? null, checks: [] }
    const key = await kept.save(row)
    if (!key) return
    const title = fmt(t.dr_check_task, { name: tr(problem.name), crop: cropName(crop) })
    const made = await Promise.all([3, 7].map((day) => api.tool('add_task', { title: title.slice(0, 118), day: addDays(todayIso(), day), time: '08:00', ...(crop ? { crop } : {}) }))).catch(() => [])
    if (made.length) await kept.save({ ...row, cards: made.flatMap(({ card }) => card?.id ?? []) }, key)
    haptic.success()
    toast(t.dr_case_saved)
    void refresh()
  }
  const stop = async (row: Case & { key: string }) => {
    await kept.drop(row.key)
    await Promise.all((row.cards ?? []).map((id) => api.card(id, 'undo').catch(() => undefined)))
    void refresh()
  }
  return { ...kept, start, stop }
}

export function Cases({ kept, library, onOpen }: { kept: ReturnType<typeof useCases>; library: Problem[]; onOpen: (problem: Problem, crop: string) => void }) {
  const { t } = useApp()
  const shots = useKept<Shot & Record<string, unknown>>('case_pics')
  const rows = [...kept.rows].sort((a, b) => Number(Boolean(a.well)) - Number(Boolean(b.well)) || b.start.localeCompare(a.start))
  if (kept.loaded && !rows.length) return <div className="dr-empty"><div aria-hidden><Swatch part="whole" look="wilt" size={84} /><i /><Swatch part="whole" look="yellow" size={84} /><i /><Swatch part="whole" size={84} /></div><p>{t.dr_case_empty}</p></div>
  return <div className="dr-cases">{rows.map((row) => <CaseCard key={row.key} row={row} kept={kept} shots={shots.rows.filter((shot) => shot.of === row.key).sort((a, b) => a.day - b.day)} addShot={(shot) => shots.save(shot as Shot & Record<string, unknown>, `${row.key}-${shot.day}`)} dropShots={() => Promise.all(shots.rows.filter((shot) => shot.of === row.key).map((shot) => shots.drop(shot.key)))} problem={library.find((item) => item.id === row.problem)} onOpen={onOpen} />)}</div>
}

function CaseCard({ row, kept, shots, addShot, dropShots, problem, onOpen }: { row: Case & { key: string }; kept: ReturnType<typeof useCases>; shots: Shot[]; addShot: (shot: Shot) => Promise<unknown>; dropShots: () => Promise<unknown>; problem?: Problem; onOpen: (problem: Problem, crop: string) => void }) {
  const { t, tr, toast, language, cropName } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { key, checks } = row
  const last = checks.at(-1)
  const age = gap(row.start, todayIso())
  const next = checkDay(checks.length)
  const due = !row.well && age >= next
  const spots = Math.max(4, checks.length + 1)
  const body = (extra: Partial<Case>): Case => { const { key: _key, at: _at, ...rest } = row as Case & { key: string; at?: string }; return { ...rest, ...extra } }
  const mark = async (feel: Feel) => { haptic.press(); const today = checks.filter((one) => one.on !== todayIso()); await kept.save(body({ checks: [...today, { day: age, feel, on: todayIso() }] }), key); toast(t.saved) }
  const photo = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try { await addShot({ of: key, day: age, image: await shrinkTo(file, 7000) }) } catch { toast(t.photoFailed) }
    setBusy(false)
  }
  return <article className={`card dr-case ${row.well ? 'well' : ''}`}>
    <div className="dr-case-top"><Swatch part="whole" look={row.well || last?.feel === 'better' ? undefined : last?.feel === 'worse' ? 'wilt' : 'yellow'} size={74} /><div className="grow"><b>{tr(row.name)}</b><small>{[row.crop && cropName(row.crop), fmt(t.dr_case_start, { day: dayText(row.start, language) })].filter(Boolean).join(' · ')}</small>{!row.well && <em className={due ? 'due' : ''}>{due ? t.dr_case_due : fmt(t.dr_case_next, { day: dayText(addDays(row.start, next), language) })}</em>}</div><button type="button" className="icon-btn danger" aria-label={`${t.dr_case_remove}: ${tr(row.name)}`} onClick={() => { void dropShots(); void kept.stop(row) }}><Trash2 size={17} /></button></div>
    <ol className="dr-track">{Array.from({ length: spots }, (_, i) => { const done = checks[i]; const day = done?.day ?? checkDay(i); const Icon = FEELS.find(([feel]) => feel === done?.feel)?.[1]; const shot = shots.find((one) => one.day === day); return <li key={i} className={done ? done.feel : i === checks.length && !row.well ? 'next' : ''}><span>{shot ? <img src={shot.image} alt={fmt(t.dr_case_day, { n: day })} /> : Icon ? <Icon size={18} /> : null}</span><small>{fmt(t.dr_case_day, { n: day })}</small></li> })}</ol>
    {row.well ? <Verdict tone="good" icon={Check} title={fmt(t.dr_case_closed, { day: dayText(row.well, language) })} /> : <>
      {last && <Verdict tone={last.feel === 'better' ? 'good' : last.feel === 'same' ? 'warn' : 'bad'} title={t[`dr_case_${last.feel}`]}>{last.feel === 'worse' && <a className="btn soft sm" href="tel:18001801551"><Phone size={16} />{t.callExpert}</a>}</Verdict>}
      <p className="dr-ask-how">{t.dr_case_how}</p>
      <div className="dr-feel">{FEELS.map(([feel, Icon]) => <button key={feel} type="button" className={`${feel} ${last?.on === todayIso() && last.feel === feel ? 'on' : ''}`} aria-label={`${tr(row.name)}: ${t[`dr_${feel}`]}`} onClick={() => void mark(feel)}><Icon size={22} />{t[`dr_${feel}`]}</button>)}</div>
    </>}
    {shots.length > 1 && <div className="dr-shots"><p className="tiny">{t.dr_case_photos}</p><div>{[shots[0], shots.at(-1)!].map((shot) => <figure key={shot.day}><img src={shot.image} alt="" /><figcaption>{fmt(t.dr_case_day, { n: shot.day })}</figcaption></figure>)}</div></div>}
    <div className="dr-case-acts">{!row.well && <button type="button" className="btn soft sm" disabled={busy} onClick={() => input.current?.click()}><Camera size={16} />{fmt(t.dr_case_photo, { n: age })}</button>}{problem && <button type="button" className="btn soft sm" onClick={() => onOpen(problem, row.crop)}><BookOpen size={16} />{t.dr_case_plan}</button>}{!row.well && checks.length > 0 && <button type="button" className="btn sm" onClick={() => void kept.save(body({ well: todayIso() }), key)}><Check size={16} />{t.dr_case_well}</button>}</div>
    <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void photo(event.target.files?.[0]); event.target.value = '' }} />
  </article>
}
