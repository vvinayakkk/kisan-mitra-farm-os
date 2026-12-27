import { ArrowLeftRight, Check, CircleHelp, ExternalLink, FileText, Phone, Share2, X } from 'lucide-react'
import { Sheet } from '../../components/Sheet'
import { ReadAloud, Source } from '../../components/Ui'
import { dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { Benefit } from './Benefit'
import { paperKey, type Answers, type Fit } from './fit'
import { dial, FORM_OF } from './kinds'
import type { Held } from './Papers'
import { Answer } from './Quiz'
import { Track, type Claim } from './Track'
import { Fruit } from './Tree'

export function SchemeSheet({ row, onClose, answers, answer, held, setPaper, claim, put, acres, hasForm, onCompare }: {
  row: Fit | null; onClose: () => void; answers: Answers; answer: (name: string, value: boolean | null) => void; held: Held; setPaper: (key: string, state: 'have' | 'need') => void
  claim: Claim | undefined; put: (claim: Claim | null) => void; acres: number; hasForm: boolean; onCompare: () => void
}) {
  const { t, tr, go, language } = useApp()
  if (!row) return null
  const { plan, marks, state, left } = row
  const steps = claim?.steps ?? {}
  const doneSteps = plan.steps.filter((_, i) => steps[i]).length
  const step = (i: number) => {
    haptic.tap()
    const { [i]: had, ...rest } = steps
    put({ ...claim, steps: had ? rest : { ...steps, [i]: todayIso() } })
  }
  return <Sheet open onClose={onClose} label={plan.name}><div className="sc-detail">
    <div className="sc-title"><Fruit state={state} size={38} /><div className="grow"><h2 className="subtitle">{tr(plan.name)}</h2><small className={`sc-word ${state}`}>{state === 'ripe' ? marks.includes('office') ? t.sc_ripeCheck : t.sc_ripe : state === 'green' ? t.sc_green : t.sc_grey}</small></div>
      <ReadAloud text={[plan.name, plan.benefit, ...plan.eligibility, ...plan.documents].map(tr).join('. ')} /><button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}><X size={20} /></button></div>
    <Benefit plan={plan} acres={acres} />

    <h3>{t.whoCan}</h3>
    <ul className="sc-lines">{plan.eligibility.map((line, i) => <li key={line} className={marks[i]}><i>{marks[i] === 'no' ? <X size={14} /> : marks[i] === 'ask' || marks[i] === 'office' ? <CircleHelp size={15} /> : <Check size={14} />}</i><span>{tr(line)}<small>{t[`sc_m_${marks[i]}` as 'sc_m_yes']}</small></span></li>)}</ul>
    {[...new Set([...left, ...(state === 'grey' ? plan.asks.flatMap((ask) => ask.split(/[|&]/).map((name) => name.replace('!', ''))).filter((name) => name in answers) : [])])].map((name) => <Answer key={name} name={name} value={answers[name]} set={answer} />)}

    <h3>{t.papers}<em>{plan.documents.filter((name) => held[paperKey(name)] === 'have').length}/{plan.documents.length}</em></h3>
    <div className="sc-ticks">{plan.documents.map((name) => { const key = paperKey(name); const have = held[key] === 'have'; return <button type="button" key={name} aria-pressed={have} className={have ? 'on' : ''} onClick={() => setPaper(key, have ? 'need' : 'have')}><i>{have && <Check size={14} />}</i>{tr(name)}</button> })}</div>

    <h3>{t.howApply}<em>{doneSteps}/{plan.steps.length}</em></h3>
    <ol className="sc-road">{plan.steps.map((line, i) => <li key={line} className={steps[i] ? 'done' : ''}><button type="button" aria-pressed={Boolean(steps[i])} onClick={() => step(i)}><i>{steps[i] ? <Check size={15} /> : i + 1}</i><span>{tr(line)}{steps[i] && <small>{fmt(t.sc_doneOn, { day: dayText(steps[i], language) })}</small>}</span></button></li>)}</ol>

    <h3>{t.sc_mine}</h3>
    <Track key={claim?.next ?? 'new'} plan={plan} claim={claim} put={put} />

    <div className="sc-acts">
      {hasForm && <button type="button" onClick={() => go('forms', { view: FORM_OF[plan.id] })}><FileText size={20} />{t.sc_fillForm}</button>}
      <button type="button" onClick={() => void openLink(plan.apply_url)}><ExternalLink size={20} />{t.sc_official}</button>
      {plan.helpline && <button type="button" aria-label={fmt(t.sc_callOn, { n: plan.helpline })} onClick={() => void openLink(dial(plan.helpline!))}><Phone size={20} />{plan.helpline}</button>}
      <button type="button" onClick={onCompare}><ArrowLeftRight size={20} />{t.sc_compare}</button>
      <button type="button" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(`${tr(plan.name)}\n${tr(plan.benefit)}\n${t.papers}: ${plan.documents.map(tr).join(', ')}\n${plan.apply_url}`)}`)}><Share2 size={20} />{t.share}</button>
    </div>
    <Source name={new URL(plan.source_url).hostname} url={plan.source_url} asOf={plan.verified_on} proof={plan.screenshot} />
    <p className="tiny">{t.schemeNote}</p>
  </div></Sheet>
}
