import { Maximize2, Minimize2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { dayText } from '../../lib/format'
import type { FormView } from '../../lib/types'
import { useApp } from '../../state'
import { isDone } from './ask'

/** The seal that fills with every answer and turns into a stamp when nothing is missing. */
export function Seal({ done, total, size = 74 }: { done: number; total: number; size?: number }) {
  const share = total ? done / total : 0
  const teeth = Array.from({ length: 48 }, (_, i) => { const turn = (i / 48) * Math.PI * 2; const r = i % 2 ? 44 : 48; return `${(50 + Math.cos(turn) * r).toFixed(1)},${(50 + Math.sin(turn) * r).toFixed(1)}` }).join(' ')
  const id = `seal-${total}-${size}`
  return <span className={`fm-seal ${share >= 1 ? 'full' : ''}`} style={{ width: size, height: size }} role="img" aria-label={`${done}/${total}`}><svg viewBox="0 0 100 100" aria-hidden>
    <clipPath id={id}><polygon points={teeth} /></clipPath><polygon className="rim" points={teeth} />
    <g clipPath={`url(#${id})`}><rect className="ink" x="0" y={100 - share * 100} width="100" height="100" /></g><circle className="ring" cx="50" cy="50" r="35" />
    {share >= 1 && <path className="tick" d="M34 51 45 62 67 38" />}</svg>{share < 1 && <b>{done}<i>/{total}</i></b>}</span>
}

export function LivePaper({ form, name, at, onPick }: { form: FormView; name: string; at: number; onPick: (index: number) => void }) {
  const { t, tr, language } = useApp()
  const frame = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    const place = () => {
      const row = sheet.current?.querySelector<HTMLElement>('[data-now]')
      if (!row || !frame.current || !sheet.current) return
      const middle = row.offsetTop + row.offsetHeight / 2
      setShift(wide ? 0 : Math.max(0, Math.min(middle - frame.current.clientHeight / 2, sheet.current.offsetHeight - frame.current.clientHeight)))
    }
    place()
    const watch = new ResizeObserver(place)
    if (sheet.current) watch.observe(sheet.current)
    return () => watch.disconnect()
  }, [at, form, wide])
  return <div className={`fm-frame ${wide ? 'wide' : ''}`} ref={frame}>
    <div className="fm-sheet" ref={sheet} style={{ transform: `translateY(${-shift}px)` }}>
      <h2>{tr(form.title)}</h2>{form.to && <p>{tr('To')}: {tr(form.to)}<span>{dayText(form.date, language)}</span></p>}
      <ol>{form.fields.map((field, i) => <li key={field.key} data-now={i === at ? '' : undefined} className={`${i === at ? 'now' : ''} ${isDone(field) ? 'in' : ''}`}>
        <button type="button" aria-label={`${tr(field.label)}: ${field.value || (field.kind === 'hand' ? t.fm_byHand : t.fm_empty)}`} onClick={() => onPick(i)}><span>{tr(field.label)}</span><b key={field.value}>{field.value ? /^\d{4}-\d\d-\d\d$/.test(field.value) ? dayText(field.value, language) : field.value : field.kind === 'hand' ? '✎ ─────' : ''}</b></button></li>)}</ol>
      <p className="fm-declare">{tr(form.declare)}</p><div className="fm-sign"><span>{t.place}: _______</span><span>{t.signature}: {name}</span></div>
    </div>
    <button type="button" className="fm-zoom" aria-label={wide ? t.fm_small : t.fm_whole} onClick={() => setWide(!wide)}>{wide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
  </div>
}
