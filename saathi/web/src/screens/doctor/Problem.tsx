import { Bug, CalendarPlus, Check, CloudRain, FlaskConical, HeartPulse, Minus, Plus, Scale, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Verdict } from '../../components/Kit'
import { ReadAloud, Source } from '../../components/Ui'
import { addDays, dayText, todayIso } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { Added, useWork } from '../weather/work'
import { Swatch, type Problem } from './looks'

const words = (line: string, tr: (text: string) => string) => { const text = tr(line).trim(); return text.charAt(0).toUpperCase() + text.slice(1) }

/** Hours in the next three days that are rainy or very humid. */
export const wetHours = (hours: { rain: number; chance: number; humidity: number }[] = []) => hours.slice(0, 72).filter((hour) => hour.rain >= 0.2 || hour.chance >= 60 || hour.humidity >= 85).length

const main = (problem: Problem) => (problem.marks ?? []).filter((mark, i, all) => all.findIndex((other) => other.sign === mark.sign) === i)

export function ProblemView({ problem, crop, tone, others, following, onFollow }: { problem: Problem; crop: string; tone: string; others: Problem[]; following: boolean; onFollow: () => Promise<unknown> }) {
  const { t, tr, home, language, cropName } = useApp()
  const work = useWork()
  const own = crop || problem.crops[0]
  const steps = useMemo(() => [...problem.now.map((text) => ({ text, day: 0 })), ...problem.treatment.map((text) => ({ text, day: 1 }))], [problem])
  const [days, setDays] = useState(() => steps.map((step) => step.day))
  const [off, setOff] = useState<number[]>([])
  const [rival, setRival] = useState('')
  const signs = main(problem)
  const wet = wetHours(home?.weather?.hours)
  const jobs = steps.map((step, i) => ({ title: `${tr(problem.name)}: ${words(step.text, tr)}`, day: addDays(todayIso(), days[i]), crop: own, i })).filter((job) => !off.includes(job.i))
  const say = [tr(problem.name), ...problem.symptoms.map(tr), t.doNow, ...problem.now.map(tr), t.treatment, ...problem.treatment.map(tr)].join('. ')
  const other = others.find((item) => item.id === rival)
  return <div className="dr-problem">
    <header className="dr-top"><Swatch part={signs[0]?.part ?? 'leaf'} look={signs[0]?.look} tone={tone} size={104} /><div className="grow"><span className="dr-kind">{t[`dr_kind_${problem.kind}` as 'dr_kind_fungal']}</span><h2>{tr(problem.name)}</h2><small>{problem.crops.map((id) => cropName(id)).join(', ')}</small></div><ReadAloud text={say} /></header>
    <h3>{t.dr_seen_title}</h3>
    <div className="dr-signs">{problem.symptoms.map((sign, i) => { const mark = signs.find((row) => row.sign === i); return <figure key={sign}><Swatch part={mark?.part ?? 'leaf'} look={mark?.look} tone={tone} size={84} /><figcaption>{tr(sign)}</figcaption></figure> })}</div>
    <h3>{t.dr_spread_title}</h3>
    <p className="dr-line">{problem.kind === 'insect' || problem.kind === 'mite' ? <Bug size={19} /> : problem.wet ? <CloudRain size={19} /> : <FlaskConical size={19} />}<span>{tr(problem.spread)}</span></p>
    {problem.wet && home?.weather && <Verdict tone={wet >= 6 ? 'warn' : 'good'} title={wet >= 6 ? fmt(t.dr_risk_wet, { n: wet }) : t.dr_risk_dry}><small>{t.dr_risk_note}</small></Verdict>}
    <h3>{t.dr_plan_title}</h3><p className="tiny">{t.dr_plan_hint}</p>
    <ol className="dr-plan">{steps.map((step, i) => { const text = words(step.text, tr); const out = off.includes(i); return <li key={step.text} className={out ? 'out' : ''}>
      <button type="button" className="dr-step" aria-pressed={!out} aria-label={text} onClick={() => setOff(out ? off.filter((n) => n !== i) : [...off, i])}><span>{!out && <Check size={15} strokeWidth={3} />}</span>{text}</button>
      <div className="dr-when" role="group" aria-label={text}><button type="button" aria-label={`- ${text}`} disabled={days[i] === 0} onClick={() => setDays(days.map((day, n) => (n === i ? Math.max(0, day - 1) : day)))}><Minus size={15} /></button><b>{days[i] === 0 ? t.today : days[i] === 1 ? t.tomorrow : dayText(addDays(todayIso(), days[i]), language)}</b><button type="button" aria-label={fmt(t.dr_later, { work: text })} onClick={() => setDays(days.map((day, n) => (n === i ? Math.min(30, day + 1) : day)))}><Plus size={15} /></button></div></li> })}</ol>
    <button type="button" className="btn block" disabled={work.busy || !jobs.length || work.count > 0} onClick={() => void work.add(jobs)}><CalendarPlus size={18} />{fmt(t.dr_plan_add, { n: jobs.length })}</button>
    <Added work={work} />
    <button type="button" className="btn soft block dr-follow" disabled={following} onClick={() => void onFollow()}><HeartPulse size={18} />{following ? t.dr_following : t.dr_follow}</button>
    <h3>{t.dr_next_time}</h3><ul className="ticks">{problem.prevent.map((line) => <li key={line}><Check size={14} /><span>{words(line, tr)}</span></li>)}</ul>
    {others.length > 0 && <><h3>{t.dr_compare}</h3><div className="dr-rivals">{others.slice(0, 6).map((item) => <button key={item.id} type="button" className={rival === item.id ? 'on' : ''} aria-pressed={rival === item.id} aria-label={`${t.dr_compare_with}: ${tr(item.name)}`} onClick={() => setRival(rival === item.id ? '' : item.id)}><Swatch part={main(item)[0]?.part ?? 'leaf'} look={main(item)[0]?.look} tone={tone} size={48} /><span>{tr(item.name)}</span>{rival === item.id ? <X size={16} /> : <Scale size={16} />}</button>)}</div></>}
    {other && <Compare a={problem} b={other} tone={tone} />}
    <p className="tiny">{t.doctorNote}</p>
    <Source {...problem.source} />
  </div>
}

function Compare({ a, b, tone }: { a: Problem; b: Problem; tone: string }) {
  const { t, tr } = useApp()
  const looks = [a, b].map((item) => new Set((item.marks ?? []).map((mark) => `${mark.part}.${mark.look}`)))
  const both = [...looks[0]].filter((key) => looks[1].has(key)).map((key) => key.split('.'))
  return <div className="dr-compare" role="region" aria-label={t.dr_compare_title}>
    {both.length > 0 && <p className="dr-both"><b>{t.dr_both}:</b> {both.map(([part, look]) => `${t[`dr_part_${part}` as 'dr_part_leaf']} · ${t[`dr_look_${look}` as 'dr_look_spots']}`).join(', ')}</p>}
    <div className="dr-pair">{[a, b].map((item) => <div key={item.id}><h4>{tr(item.name)}</h4><small className="dr-kind">{t[`dr_kind_${item.kind}` as 'dr_kind_fungal']}</small>
      {main(item).map((mark) => <figure key={mark.sign}><Swatch part={mark.part} look={mark.look} tone={tone} size={70} /><figcaption>{tr(item.symptoms[mark.sign])}</figcaption></figure>)}
      <b>{t.dr_spread_title}</b><p>{tr(item.spread)}</p><b>{t.dr_first_do}</b><p>{words(item.now[0], tr)}</p></div>)}</div></div>
}
