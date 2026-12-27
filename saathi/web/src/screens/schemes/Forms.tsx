import { AlarmClock, ArrowLeft, ArrowRight, Check, ChevronRight, ExternalLink, Hand, Landmark, Mic, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Paper } from '../../components/Paper'
import { Sheet } from '../../components/Sheet'
import { Loading, Page, ReadAloud } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { addDays, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink } from '../../lib/native'
import type { FormView, Json } from '../../lib/types'
import { useVoice } from '../../lib/voice'
import { fmt, useApp } from '../../state'
import '../../styles/schemes.css'
import { useQuick, useRemind } from '../books/keep'
import { isDone } from './ask'
import { Answer } from './Boxes'
import { paperKey } from './fit'
import { LivePaper, Seal } from './LivePaper'

export function Forms() {
  const { t, tr, place, go, refresh, toast, show, home } = useApp()
  const voice = useVoice()
  const { data, reload } = useData<Json[]>('/forms')
  const [form, setForm] = useState<FormView | null>(null)
  const latest = voice.items.findLast((item) => item.kind === 'card' && item.card.kind === 'form')
  useEffect(() => {
    if (!place.view) return setForm(null)
    voice.setForm(place.view)
    const found = data?.find((row) => row.form === place.view)
    if (found) setForm((now) => (now?.form === place.view ? now : (found as FormView)))
    return () => voice.setForm('')
  }, [place.view, data])
  useEffect(() => { if (latest?.kind === 'card' && latest.card.data.form === place.view) setForm(latest.card.data as FormView) }, [latest])

  const line = useRef<Promise<unknown>>(Promise.resolve())
  const save = (next: FormView) => {
    setForm(next)
    line.current = line.current.then(() => api.put<FormView>(`/forms/${next.form}`, { values: Object.fromEntries(next.fields.map((field) => [field.key, field.value])) }).then(() => { void reload(); void refresh() }).catch(() => toast(t.tryAgain)))
  }

  if (!place.view) return <Page title={t.formsTitle} className="fm-page"><p className="body">{t.fm_intro}</p>
    <div className="fm-desk">{data?.map((row, i) => { const done = row.fields.filter(isDone).length; return <button type="button" key={row.form} className="fm-card" style={{ '--tilt': `${[-0.7, 0.6, -0.4][i % 3]}deg` } as React.CSSProperties} onClick={() => go('forms', { view: row.form })}>
      <Seal done={done} total={row.fields.length} size={58} /><b>{tr(row.title)}</b><small>{row.missing.length ? fmt(t.formMissing, { n: row.missing.length }) : t.formReady}</small><span>{row.saved ? t.fm_goOn : t.fm_start}<ChevronRight size={16} /></span></button> })}</div>{!data && <Loading />}
    <button type="button" className="btn soft block" style={{ marginTop: 18 }} onClick={() => go('schemes')}><Landmark size={18} />{t.fm_seeSchemes}</button></Page>
  if (!form) return <Page title={t.formsTitle}><Loading rows={8} /></Page>
  return <Page title={tr(form.title)} className="fm-page"><Wizard key={form.form} form={form} save={save} name={home?.profile.name ?? ''} spoken={latest?.kind === 'card' ? latest.card.id : ''} talk={() => { show('voice'); voice.begin() }} /></Page>
}

function Wizard({ form, save, name, spoken, talk }: { form: FormView; save: (form: FormView) => void; name: string; spoken: string; talk: () => void }) {
  const { t, tr } = useApp()
  const total = form.fields.length
  const firstOpen = () => { const found = form.fields.findIndex((field) => !isDone(field)); return found < 0 ? total : found }
  const [at, setAt] = useState(() => (form.saved ? firstOpen() : 0))
  const [draft, setDraft] = useState(form.fields[at]?.value ?? '')
  const [preview, setPreview] = useState(false)
  const field = form.fields[at]
  const filled = form.fields.filter(isDone).length
  useEffect(() => { setDraft(form.fields[at]?.value ?? '') }, [at, form.fields[at]?.value])
  useEffect(() => { if (spoken) setAt(firstOpen()) }, [spoken])
  const ask = useRef<HTMLElement>(null)
  const moved = useRef(false)
  useEffect(() => { if (moved.current) ask.current?.querySelector<HTMLElement>('.fm-big input')?.focus({ preventScroll: true }); moved.current = true }, [at])
  const put = (value: string) => {
    const clean = value.trim()
    if (field && clean !== field.value) save({ ...form, fields: form.fields.map((one, i) => (i === at ? { ...one, value: clean } : one)), missing: form.missing.filter((key) => key !== field.key || !clean).concat(!clean && field.kind !== 'hand' && !form.missing.includes(field.key) ? [field.key] : []) })
  }
  const move = (to: number) => { if (field && field.kind !== 'hand') put(draft); haptic.tap(); setAt(Math.max(0, Math.min(total, to))) }
  const done = (value: string) => { setDraft(value); put(value); haptic.success(); window.setTimeout(() => setAt((now) => Math.min(total, now + 1)), 260) }
  const live = field ? { ...form, fields: form.fields.map((one, i) => (i === at && one.kind !== 'hand' ? { ...one, value: draft } : one)) } : form
  return <div className="fm-work">
    <LivePaper form={live} name={name} at={at} onPick={move} />
    <div className="fm-side">
      {field ? <section ref={ask} className="fm-ask" aria-label={tr(field.label)}>
        <div className="fm-head"><Seal done={filled} total={total} /><div className="grow"><small>{fmt(t.fm_step, { n: at + 1, total })}</small><h2 key={field.key}>{tr(field.label)}</h2></div><ReadAloud text={tr(field.label)} /></div>
        {field.kind === 'hand' ? <div className="fm-hand"><Hand size={24} /><p>{t.writeByHand}</p></div> : <>
          {field.value && draft === field.value && <p className="fm-known"><Check size={16} />{t.fm_known}</p>}
          <Answer key={field.key} field={field} value={draft} set={setDraft} done={done} /></>}
        <div className="fm-move"><button type="button" className="btn ghost" aria-label={t.back} disabled={at === 0} onClick={() => move(at - 1)}><ArrowLeft size={20} /></button>
          <button type="button" className="btn" onClick={() => move(at + 1)}>{field.kind === 'hand' ? t.fm_okHand : draft ? field.value && draft === field.value ? t.fm_right : t.next : t.skipNow}<ArrowRight size={18} /></button>
          <button type="button" className="btn soft" aria-label={t.fillByVoice} onClick={talk}><Mic size={20} /></button></div>
      </section> : <Review form={form} filled={filled} onPick={setAt} onPaper={() => setPreview(true)} />}
      {field && form.missing.length > 0 && <Missing form={form} at={at} onPick={move} />}
      {field && <button type="button" className="link fm-all" onClick={() => move(total)}>{t.fm_review}<ChevronRight size={16} /></button>}
    </div>
    <Sheet open={preview} onClose={() => setPreview(false)} label={t.seePaper}><Paper form={form} name={name} /></Sheet>
  </div>
}

function Missing({ form, at, onPick }: { form: FormView; at: number; onPick: (index: number) => void }) {
  const { t, tr } = useApp()
  const rows = form.fields.map((field, i) => ({ field, i })).filter(({ field, i }) => !isDone(field) && i !== at)
  return rows.length ? <div className="fm-missing"><small>{fmt(t.formMissing, { n: rows.length })}</small><div>{rows.map(({ field, i }) => <button type="button" key={field.key} onClick={() => onPick(i)}>{tr(field.label)}</button>)}</div></div> : null
}

function Review({ form, filled, onPick, onPaper }: { form: FormView; filled: number; onPick: (index: number) => void; onPaper: () => void }) {
  const { t, tr } = useApp()
  const remind = useRemind()
  const papers = useQuick<{ state: 'have' | 'need' }>('papers')
  const ready = form.missing.length === 0
  return <section className="fm-review"><div className="fm-stamp"><Seal done={filled} total={form.fields.length} size={112} /><div><h2>{ready ? t.formReady : fmt(t.formMissing, { n: form.missing.length })}</h2><small>{ready ? t.fm_checkBoxes : t.fm_tapBox}</small></div></div>
    <Missing form={form} at={-1} onPick={onPick} />
    <button type="button" className="btn block" onClick={onPaper}><Printer size={18} />{t.seePaper}</button>
    {form.attach.length > 0 && <><h3>{t.attach}</h3><div className="sc-ticks">{form.attach.map((line) => { const key = paperKey(line); const have = papers.map.get(key)?.state === 'have'; return <button type="button" key={line} aria-pressed={have} className={have ? 'on' : ''} onClick={() => papers.put(key, { state: have ? 'need' : 'have' })}><i>{have && <Check size={14} />}</i>{tr(line)}</button> })}</div></>}
    <div className="two"><button type="button" className="btn soft" onClick={() => void remind(fmt(t.fm_giveTask, { name: tr(form.title) }), addDays(todayIso(), 1))}><AlarmClock size={17} />{t.fm_remind}</button>{form.url && <button type="button" className="btn soft" onClick={() => void openLink(form.url)}><ExternalLink size={17} />{t.sc_official}</button>}</div>
    <p className="tiny">{t.paperNote}</p>
  </section>
}
