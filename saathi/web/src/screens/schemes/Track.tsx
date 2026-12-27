import { AlarmClock, BadgeCheck, CalendarClock, ChevronRight, Phone, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Field } from '../../components/Ui'
import { addDays, dayText, gap, todayIso } from '../../lib/format'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { useRemind, WhenPick } from '../books/keep'
import type { Plan } from './fit'
import { dial, schemeIcon } from './kinds'

export interface Claim { on?: string; number?: string; status?: string; next?: string; steps?: Record<string, string> }
export const STATUS = ['ready', 'applied', 'checking', 'approved', 'paid', 'refused'] as const
export const statusText = (name: string) => `sc_st_${name}` as 'sc_st_applied'

/** A small road of the application: where it stands now, what is done, what waits. */
export function StatusRoad({ claim, set }: { claim: Claim; set?: (status: string) => void }) {
  const { t } = useApp()
  const line = claim.status === 'refused' ? ['ready', 'applied', 'checking', 'refused'] : ['ready', 'applied', 'checking', 'approved', 'paid']
  const at = line.indexOf(claim.status ?? 'ready')
  return <ol className="sc-status">{line.map((name, i) => <li key={name} className={`${i <= at ? 'on' : ''} ${name === 'refused' ? 'bad' : ''}`}>
    {set ? <button type="button" aria-pressed={i === at} onClick={() => set(name)}><i />{t[statusText(name)]}</button> : <span><i />{t[statusText(name)]}</span>}</li>)}</ol>
}

export function Track({ plan, claim, put }: { plan: Plan; claim: Claim | undefined; put: (claim: Claim | null) => void }) {
  const { t, tr } = useApp()
  const remind = useRemind()
  const [next, setNext] = useState(claim?.next ?? addDays(todayIso(), 15))
  if (!claim?.status) return <button type="button" className="btn block" onClick={() => put({ ...claim, status: 'applied', on: todayIso() })}><BadgeCheck size={18} />{t.sc_iApplied}</button>
  const set = (changes: Claim) => put({ ...claim, ...changes })
  return <div className="sc-track">
    <StatusRoad claim={claim} set={(status) => set({ status })} />
    {claim.status !== 'refused' && <button type="button" className="link sc-refuse" onClick={() => set({ status: 'refused' })}>{t.sc_wasRefused}</button>}
    <div className="two"><Field label={t.sc_appliedOn}><input type="date" max={todayIso()} value={claim.on ?? ''} onChange={(event) => set({ on: event.target.value })} /></Field>
      <Field label={t.sc_number}><input key={claim.number} defaultValue={claim.number ?? ''} maxLength={40} onBlur={(event) => event.target.value !== (claim.number ?? '') && set({ number: event.target.value.trim() })} /></Field></div>
    <WhenPick label={t.sc_nextCheck} value={next} onChange={setNext} steps={[7, 15, 30]} />
    <button type="button" className="btn soft block" onClick={() => void remind(fmt(t.sc_checkTask, { name: tr(plan.name) }) + (claim.number ? ` (${claim.number})` : ''), next).then((ok) => ok && set({ next }))}><AlarmClock size={17} />{t.sc_remindMe}</button>
    <button type="button" className="link danger" onClick={() => put(null)}><Trash2 size={15} />{t.sc_stopTrack}</button>
  </div>
}

export function Claims({ rows, onOpen, children }: { rows: { plan: Plan; claim: Claim }[]; onOpen: (plan: Plan) => void; children?: React.ReactNode }) {
  const { t, tr, language } = useApp()
  if (!rows.length) return <div className="sc-none"><svg viewBox="0 0 220 90" aria-hidden><path d="M10 74C60 74 50 30 100 30S150 60 210 22" /><circle cx="12" cy="74" r="7" /><circle cx="100" cy="30" r="7" /><path className="flag" d="M206 24V4l-22 7 22 7" /></svg><p>{t.sc_noClaims}</p>{children}</div>
  return <div className="sc-claims">{rows.map(({ plan, claim }) => {
    const Icon = schemeIcon(plan)
    const left = claim.next ? gap(todayIso(), claim.next) : null
    return <article key={plan.id} className="sc-claim"><button type="button" className="sc-claim-head" onClick={() => onOpen(plan)}><span className="glyph-sm"><Icon size={18} /></span><span className="grow"><b>{tr(plan.name)}</b><small>{[claim.on && fmt(t.sc_appliedDay, { day: dayText(claim.on, language) }), claim.number].filter(Boolean).join(' · ')}</small></span><ChevronRight size={18} /></button>
      <StatusRoad claim={claim} />
      <div className="sc-claim-foot">{left !== null && <span className={left < 0 ? 'late' : ''}><CalendarClock size={15} />{left < 0 ? t.sc_checkNow : left === 0 ? t.sc_checkToday : fmt(t.sc_checkIn, { n: left })}</span>}{plan.helpline && <button type="button" onClick={() => void openLink(dial(plan.helpline!))}><Phone size={15} />{plan.helpline}</button>}</div></article>
  })}</div>
}
