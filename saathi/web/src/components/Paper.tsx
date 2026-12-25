import { useState } from 'react'
import { dayText } from '../lib/format'
import { openLink } from '../lib/native'
import type { FormView } from '../lib/types'
import { useApp } from '../state'

export function Paper({ form, name }: { form: FormView; name: string }) {
  const { t, tr, language, toast } = useApp()
  const paper = useState(() => ({ node: null as HTMLDivElement | null }))[0]
  const [busy, setBusy] = useState(false)
  const pdf = async () => {
    setBusy(true)
    try {
      const { paperPdf } = await import('../lib/paper')
      await paperPdf(paper.node!, `${form.form}.pdf`)
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  return <>
    <div className="paper" ref={(node) => { paper.node = node }}>
      <h2>{tr(form.title)}</h2>
      <p>{tr('To')}: {tr(form.to)}<span>{dayText(form.date, language)}</span></p>
      <table><tbody>{form.fields.map((field) => <tr key={field.key}><th>{tr(field.label)}</th><td>{field.value || (field.kind === 'hand' ? '____________________' : '—')}</td></tr>)}</tbody></table>
      <p>{tr(form.declare)}</p>
      <p>{t.attach}: {form.attach.map(tr).join(', ')}</p>
      <div className="paper-sign"><span>{t.place}: __________</span><span>{t.signature}: ______________<br />{name}</span></div>
    </div>
    <div className="stack" style={{ marginTop: 14 }}><button className="btn block" disabled={busy} onClick={() => void pdf()}>{busy ? <span className="spinner" /> : t.savePdf}</button><button className="btn soft block" onClick={() => void openLink(form.url)}>{t.openOfficial}</button><p className="tiny">{t.paperNote}</p></div>
  </>
}
