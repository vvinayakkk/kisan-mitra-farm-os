import { Check, Droplets, FileText, IndianRupee, Leaf, Mic, Phone, Printer, Share2, ShieldCheck, Store, Tractor, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Ring } from '../components/Charts'
import { Paper } from '../components/Paper'
import { Sheet } from '../components/Sheet'
import { Empty, Field, Loading, Page, ReadAloud, SearchBox, Section, Source } from '../components/Ui'
import { api, useData } from '../lib/api'
import { openLink } from '../lib/native'
import type { FormView, Json, Scheme } from '../lib/types'
import '../styles/benefits.css'
import { useVoice } from '../lib/voice'
import { fmt, useApp } from '../state'

const STAGES: [string, LucideIcon, string[]][] = [
  ['stage_money', IndianRupee, ['income', 'pension']],
  ['stage_risk', ShieldCheck, ['insurance', 'credit']],
  ['stage_field', Droplets, ['irrigation', 'soil', 'seeds', 'organic']],
  ['stage_machine', Tractor, ['machinery', 'infrastructure']],
  ['stage_animals', Leaf, ['livestock', 'horticulture']],
  ['stage_sell', Store, ['market']],
]
const FORM_OF: Record<string, string> = { 'pm-kisan': 'pm_kisan', pmfby: 'crop_loss', kcc: 'kcc', 'soil-health-card': 'soil_test', smam: 'machinery', 'pm-kusum': 'solar_pump' }

export function Schemes() {
  const { t, tr, place, go, profile, show } = useApp()
  const { begin } = useVoice()
  const { data, error } = useData<{ rows: Scheme[]; helplines: Json[] }>('/schemes')
  const { data: forms } = useData<Json[]>('/forms')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Scheme | null>(null)
  useEffect(() => { const found = data?.rows.find((row) => row.id === place.view); if (found) setOpen(found) }, [data, place.view])
  const rows = (data?.rows ?? []).filter((row) => `${row.name} ${tr(row.name)} ${row.benefit} ${tr(row.benefit)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const local = (data?.rows ?? []).filter((row) => row.level === 'state').length
  return (
    <Page eyebrow={profile?.state ? tr(profile.state) : undefined} title={t.schemesTitle}>
      {data && <section className="benefits-hero"><span className="benefits-coin"><IndianRupee size={26} /></span><div><small>{t.schemesYouMayGet}</small><strong>{fmt(t.schemesCount, { n: data.rows.length })}</strong><p>{fmt(t.schemesSummary, { n: data.rows.length - local, m: local })}</p></div></section>}
      <button type="button" className="benefits-ask" onClick={() => { show('voice'); begin(t.ask5) }}><Mic size={18} /><span>{t.schemesAsk}</span></button>
      <button type="button" className="benefits-ask" onClick={() => go('forms')}><FileText size={18} /><span>{t.formsBody}</span></button>
      <SearchBox value={query} onChange={setQuery} label={t.searchScheme} />
      {!data ? error ? <Empty art={'cloud'} text={t.noNetwork} /> : <Loading rows={6} /> : rows.length === 0 ? <Empty art={'search'} text={t.nothingFound} /> : <ol className="benefits-path">{STAGES.map(([key, Icon, kinds]) => {
        const found = rows.filter((row) => kinds.includes(row.category))
        return found.length > 0 && <li key={key}><span className="benefits-node"><Icon size={18} /></span><h2>{t[key as 'stage_money']}</h2><div className="benefits-stones">{found.map((row) => <button type="button" key={row.id} className={`benefits-stone ${row.level === 'state' ? 'maybe' : ''}`} onClick={() => setOpen(row)}><b>{tr(row.name)}</b>{row.amount && <span>{tr(row.amount)}</span>}</button>)}</div></li>
      })}</ol>}
      {data && <Section title={t.helplines}>{data.helplines.map((row) => <div className="mandi" key={row.number + row.name}><span className="glyph-sm"><Phone size={17} /></span><span className="grow"><b>{tr(row.name)}</b><small>{tr(row.for)}</small></span><button className="btn soft sm" onClick={() => void openLink(`tel:${row.number.replace(/[^\d+]/g, '')}`)}><Phone size={14} />{row.number}</button></div>)}</Section>}
      <button className="btn soft block" style={{ marginTop: 18 }} onClick={() => void openLink(`https://www.google.com/maps/search/${encodeURIComponent(`Krishi Seva Kendra agriculture office ${profile?.district ?? ''}`)}`)}>{t.officeNear}</button>
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} label={open?.name}>{open && <>
        <div className="row between"><h2 className="subtitle">{tr(open.name)}</h2><ReadAloud text={[tr(open.name), tr(open.benefit), ...open.documents.map(tr)].join('. ')} /></div>
        {open.amount && <p className="scheme-amount">{tr(open.amount)}</p>}
        <p className="body">{tr(open.benefit)}</p>
        {([[t.whoCan, open.eligibility], [t.papers, open.documents], [t.howApply, open.steps]] as [string, string[]][]).map(([title, lines]) => <div className="care" key={title}><b>{title}</b><ul className="ticks">{lines.map((line) => <li key={line}><Check size={14} /><span>{tr(line)}</span></li>)}</ul></div>)}
        <div className="stack">
          {FORM_OF[open.id] && forms?.some((form) => form.form === FORM_OF[open.id]) && <button className="btn block" onClick={() => go('forms', { view: FORM_OF[open.id] })}><FileText size={17} />{t.fillByVoice}</button>}
          <button className="btn soft block" onClick={() => void openLink(open.apply_url)}>{t.applyOfficial}</button>
          {open.helpline && <button className="btn soft block" onClick={() => void openLink(`tel:${open.helpline!.replace(/[^\d+]/g, '')}`)}><Phone size={16} />{open.helpline}</button>}
          <button className="btn ghost block" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(`${tr(open.name)}\n${tr(open.benefit)}\n${open.apply_url}`)}`)}><Share2 size={16} />{t.share}</button>
        </div>
        <Source name={new URL(open.source_url).hostname} url={open.source_url} asOf={open.verified_on} proof={open.screenshot} />
        <p className="tiny">{t.schemeNote}</p>
      </>}</Sheet>
    </Page>
  )
}

export function Forms() {
  const { t, tr, place, go, refresh, toast, show, home } = useApp()
  const voice = useVoice()
  const { data, reload } = useData<Json[]>('/forms')
  const [form, setForm] = useState<FormView | null>(null)
  const [preview, setPreview] = useState(false)
  const latest = voice.items.findLast((item) => item.kind === 'card' && item.card.kind === 'form')
  useEffect(() => {
    if (!place.view) return setForm(null)
    voice.setForm(place.view)
    const found = data?.find((row) => row.form === place.view)
    if (found) setForm((now) => (now?.form === place.view ? now : (found as FormView)))
    return () => voice.setForm('')
  }, [place.view, data])
  useEffect(() => { if (latest?.kind === 'card' && latest.card.data.form === place.view) setForm(latest.card.data as FormView) }, [latest])

  if (!place.view) return <Page title={t.formsTitle}><p className="body">{t.formsBody}</p><div className="form-list">{data?.map((row) => <button key={row.form} className="scheme" onClick={() => go('forms', { view: row.form })}><span className="glyph-sm"><FileText size={18} /></span><span className="grow"><b>{tr(row.title)}</b><small>{row.missing.length ? fmt(t.formMissing, { n: row.missing.length }) : t.formReady}</small></span><Ring percent={(100 * row.fields.filter((field: Json) => field.value || field.kind === 'hand').length) / row.fields.length} size={42}>{row.saved ? '✓' : ''}</Ring></button>)}</div>{!data && <Loading />}</Page>
  if (!form) return <Page title={t.formsTitle}><Loading rows={8} /></Page>
  const set = (key: string, value: string) => setForm({ ...form, fields: form.fields.map((field) => (field.key === key ? { ...field, value } : field)) })
  const save = async () => {
    const saved = await api.put<FormView>(`/forms/${form.form}`, { values: Object.fromEntries(form.fields.map((field) => [field.key, field.value])) }).catch(() => null)
    if (!saved) return toast(t.tryAgain)
    setForm(saved)
    void reload()
    void refresh()
  }
  const filled = form.fields.filter((field) => field.value || field.kind === 'hand').length
  return (
    <Page title={tr(form.title)}>
      <div className="form-top"><Ring percent={(100 * filled) / form.fields.length} size={58}>{filled}/{form.fields.length}</Ring><span className="grow"><b>{form.missing.length ? fmt(t.formMissing, { n: form.missing.length }) : t.formReady}</b><small>{t.formVoiceNote}</small></span></div>
      <button className="btn block" onClick={() => { show('voice'); voice.begin() }}><Mic size={18} />{t.fillByVoice}</button>
      <div className="stack form-fields">{form.fields.map((field) => field.kind === 'hand' ? <div className="hand" key={field.key}><b>{tr(field.label)}</b><small>{t.writeByHand}</small></div> : <Field key={field.key} label={tr(field.label)}><input value={field.value} onChange={(event) => set(field.key, event.target.value)} onBlur={() => void save()} /></Field>)}</div>
      <div className="care"><b>{t.attach}</b><ul className="ticks">{form.attach.map((line) => <li key={line}><Check size={14} /><span>{tr(line)}</span></li>)}</ul></div>
      <div className="sticky-cta"><button className="btn block" onClick={() => void save().then(() => setPreview(true))}><Printer size={18} />{t.seePaper}</button></div>
      <Sheet open={preview} onClose={() => setPreview(false)} label={t.seePaper}><Paper form={form} name={home?.profile.name ?? ''} /></Sheet>
    </Page>
  )
}
