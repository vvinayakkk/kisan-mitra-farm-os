import { ArrowLeft, CircleHelp, ExternalLink, House, Search, ShieldCheck, Volume2 } from 'lucide-react'
import { Glyph } from './Glyph'
import { useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { dayText } from '../lib/format'
import { openLink } from '../lib/native'
import { SpeechPlayer } from '../lib/player'
import { fmt, useApp } from '../state'
import { Inside } from './FeatureHub'
import { Sheet } from './Sheet'

export function Page({ title, eyebrow, children, action, className = '' }: { title: string; eyebrow?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  const { back, go, t, place, setTouring } = useApp()
  return (
    <main className={`page farm-page ${className}`}>
      <header className="topbar">
        <button className="icon-btn" onClick={back} aria-label={t.back}><ArrowLeft size={22} /></button>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setTouring(true)} aria-label={t.explainPage}><CircleHelp size={20} /></button>
        <button className="icon-btn" onClick={() => go('home')} aria-label={t.tabHome}><House size={19} /></button>
      </header>
      <div className="page-head" data-tour="page">{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1 className="display">{title}</h1></div>
      {action && <div className="page-action">{action}</div>}
      {children}
      {!(place.route === 'crops' && place.crop) && <Inside page={place.route} />}
    </main>
  )
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="section"><div className="section-head"><h2 className="subtitle">{title}</h2>{action}</div>{children}</section>
}

export function Chips<T extends string>({ options, value, onChange, scroll = true, label }: { options: [T, string][]; value: T; onChange: (value: T) => void; scroll?: boolean; label?: string }) {
  return <div className={`chips ${scroll ? 'scroll' : ''}`} role="group" aria-label={label}>{options.map(([key, text]) =>
    <button key={key} type="button" className={`chip sm ${key === value ? 'on' : ''}`} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}</div>
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="search"><Search size={18} /><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} enterKeyHint="search" /></label>
}

export function Change({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return null
  const tone = value > 0.4 ? 'up' : value < -0.4 ? 'down' : 'flat'
  return <span className={`change ${tone}`}>{tone === 'up' ? '▲' : tone === 'down' ? '▼' : '•'} {Math.abs(value).toFixed(1)}%</span>
}

export function Empty({ art, text, children }: { art: string; text: string; children?: ReactNode }) {
  return <div className="empty-state"><Glyph of={art} size={64} /><p>{text}</p>{children}</div>
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return <div className="skeleton" role="status">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>
}

/** Where a figure came from, with a tap to open the official page. */
export function Source({ name, url, asOf, proof }: { name: string; url: string; asOf?: string; proof?: string }) {
  const { t, language } = useApp()
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="source" onClick={() => (proof ? setOpen(true) : void openLink(url))}>
      <ShieldCheck size={14} /><span>{fmt(t.sourceLine, { name })}{asOf ? ` · ${dayText(asOf.slice(0, 10), language)}` : ''}</span><ExternalLink size={13} />
    </button>
    {proof && <Sheet open={open} onClose={() => setOpen(false)} label={name}>
      <h2 className="subtitle">{t.proofTitle}</h2>
      <p className="small" style={{ margin: '6px 0 12px' }}>{fmt(t.proofBody, { name })}</p>
      <img className="proof" src={`${import.meta.env.BASE_URL}${proof}`} alt={name} />
      <button className="btn block" style={{ marginTop: 14 }} onClick={() => void openLink(url)}>{t.openOfficial}</button>
    </Sheet>}
  </>
}

const reader = new SpeechPlayer()
export const hush = () => reader.reset()
/** Says the words, or a clip of them that is already on its way. False when nothing could be heard. */
export async function speakOnce(text: string, language: string, clip?: Promise<string>): Promise<boolean> {
  reader.reset()
  reader.unlock()
  return (clip ?? api.speak(text.slice(0, 480), language)).then((url) => reader.playUrl(url)).then(() => true, () => false)
}

export function ReadAloud({ text }: { text: string }) {
  const { language, t, config } = useApp()
  const [busy, setBusy] = useState(false)
  if (!config?.voice.tts) return null
  return <button type="button" className={`icon-btn soft read ${busy ? 'active' : ''}`} aria-label={t.readAloud} onClick={async () => {
    if (busy) { reader.reset(); return setBusy(false) }
    setBusy(true)
    await speakOnce(text, language)
    setBusy(false)
  }}><Volume2 size={18} /></button>
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="input"><span>{label}</span>{children}</label>
}
