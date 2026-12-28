import { Minus, Plus, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { api, useData } from '../lib/api'
import { haptic } from '../lib/haptics'
import type { Json } from '../lib/types'
import { useApp } from '../state'
import { Field } from './Ui'

/** A named slider with its value on show. The label makes it usable by voice. */
export function Slide({ label, value, min, max, step = 1, show, onChange, note, marks }: {
  label: string; value: number; min: number; max: number; step?: number; show?: (value: number) => string; onChange: (value: number) => void; note?: string; marks?: string[]
}) {
  const id = useId()
  const share = ((Math.min(max, Math.max(min, value)) - min) / (max - min || 1)) * 100
  return <div className="slide">
    <div className="row between"><label htmlFor={id}>{label}</label><b>{show ? show(value) : value}</b></div>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={show?.(value)} style={{ '--at': `${share}%` } as React.CSSProperties} onChange={(event) => onChange(Number(event.target.value))} />
    {marks && <div className="slide-marks" aria-hidden>{marks.map((mark, i) => <span key={i}>{mark}</span>)}</div>}
    {note && <small className="muted">{note}</small>}
  </div>
}

export function Stepper({ label, value, onChange, step = 1, min = 0, max = 9999, show }: { label: string; value: number; onChange: (value: number) => void; step?: number; min?: number; max?: number; show?: (value: number) => string }) {
  const [typed, setTyped] = useState<string | null>(null)
  const put = (next: number) => onChange(Math.min(max, Math.max(min, Math.round(next * 100) / 100)))
  const set = (next: number) => { haptic.tap(); setTyped(null); put(next) }
  const done = () => { if (typed && Number.isFinite(Number(typed))) put(Number(typed)); setTyped(null) }
  return <div className="stepper" role="group" aria-label={label}><span className="grow">{label}</span>
    <button type="button" aria-label={`${label} -`} onClick={() => set(value - step)}><Minus size={17} /></button><input inputMode="decimal" aria-label={label} value={typed ?? (show ? show(value) : String(value))} onFocus={() => setTyped(String(value))} onChange={(event) => setTyped(event.target.value.replace(/[^\d.]/g, ''))} onBlur={done} /><button type="button" aria-label={`${label} +`} onClick={() => set(value + step)}><Plus size={17} /></button></div>
}

export function Tabs<T extends string>({ options, value, onChange, label }: { options: [T, string, LucideIcon?][]; value: T; onChange: (value: T) => void; label?: string }) {
  return <div className="tabs" role="group" aria-label={label}>{options.map(([key, text, Icon]) =>
    <button key={key} type="button" className={key === value ? 'on' : ''} aria-pressed={key === value} onClick={() => { haptic.tap(); onChange(key) }}>{Icon && <Icon size={17} />}<span>{text}</span></button>)}</div>
}

/** A half-round gauge from low to high; `zones` are shares (0-1) where the colour changes. */
export function Dial({ share, text, note, zones = [[0.34, 'var(--clay)'], [0.67, 'var(--sun)'], [1, 'var(--sage)']], size = 190 }: { share: number; text: ReactNode; note?: ReactNode; zones?: [number, string][]; size?: number }) {
  const spot = (at: number, r: number) => { const turn = Math.PI * (1 - at); return `${100 + Math.cos(turn) * r} ${100 - Math.sin(turn) * r}` }
  const at = Math.min(1, Math.max(0, share))
  return <div className="dial" style={{ width: size }}>
    <svg viewBox="0 0 200 112" aria-hidden>{zones.map(([end, color], i) => <path key={i} d={`M${spot(i ? zones[i - 1][0] + 0.008 : 0, 82)} A82 82 0 0 1 ${spot(end, 82)}`} fill="none" stroke={color} strokeWidth="15" strokeLinecap={i === 0 || i === zones.length - 1 ? 'round' : 'butt'} />)}
      <g className="dial-hand" style={{ transform: `rotate(${at * 180 - 90}deg)`, transformOrigin: '100px 100px' }}><path d="M97 100 L100 34 L103 100Z" fill="var(--ink)" /><circle cx="100" cy="100" r="7" fill="var(--ink)" /></g></svg>
    <b>{text}</b>{note && <small>{note}</small>}</div>
}

/** One big answer line with small figures under it. */
export function Verdict({ tone = 'good', title, children, icon: Icon }: { tone?: 'good' | 'warn' | 'bad' | 'plain'; title: ReactNode; children?: ReactNode; icon?: LucideIcon }) {
  return <div className={`verdict ${tone}`} role="status">{Icon && <span className="verdict-icon"><Icon size={20} /></span>}<div className="grow"><b>{title}</b>{children && <div>{children}</div>}</div></div>
}

/** Things the farmer keeps in the app (papers, dues, marks, plans): saved on the server, usable offline from the last copy. */
export function useKept<T extends Json = Json>(kind: string) {
  const { toast, t } = useApp()
  const { data, reload } = useData<(T & { key: string })[]>(`/kept/${kind}`)
  const save = async (value: T, key: string = crypto.randomUUID().slice(0, 8)) => {
    try { await api.put(`/kept/${kind}/${key}`, { value }); await reload(); return key } catch { toast(t.tryAgain); return null }
  }
  const drop = async (key: string) => { try { await api.del(`/kept/${kind}/${key}`); await reload() } catch { toast(t.tryAgain) } }
  return { rows: data ?? [], loaded: data !== null, save, drop, reload }
}

export function CropSelect({ value, onChange, own, all }: { value: string; onChange: (value: string) => void; own: string[]; all: string[] }) {
  const { t, cropName } = useApp()
  return <Field label={t.crop}><select value={value} onChange={(event) => onChange(event.target.value)}><option value="">{t.noCropChosen}</option>{[...new Set([...own, ...all])].map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
}

