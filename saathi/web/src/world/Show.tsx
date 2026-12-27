import { BarChart3, Box, Maximize2, MessageCircleQuestion, Shuffle, Workflow, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Glyph } from '../components/Glyph'
import { hintArt } from '../lib/art'
import { haptic } from '../lib/haptics'
import type { Card } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp } from '../state'
import { sceneOf } from './scenes'
import type { StageItem, StageSpec } from './stage'
import { Stage3D } from './Stage3D'

type View = '3d' | 'flow' | 'graph'
const words = (item: StageItem) => item.shown ?? (item.value !== undefined ? `${item.value.toLocaleString('en-IN')} ${item.unit ?? ''}`.trim() : item.when ?? '')

/** The drawing for a card, with other ways to look at it. It stays in place while it is being explained. */
export function Show({ card, big }: { card: Card; big?: boolean }) {
  const { t, tr, cropName, language } = useApp()
  const { focus, send, active } = useVoice()
  const [turn, setTurn] = useState(0)
  const [view, setView] = useState<View>('3d')
  const [picked, setPicked] = useState(-1)
  const [full, setFull] = useState(false)
  const spec = useMemo(() => sceneOf(card, { t, tr, cropName, language }, turn), [card, t, tr, cropName, language, turn])
  const told = focus.card === card.id ? focus.part : -1
  useEffect(() => { if (told >= 0) setPicked(told) }, [told])
  if (!spec) return null
  const at = told >= 0 ? told : picked
  const item = spec.items[at]
  const valued = spec.items.filter((row) => row.value !== undefined).length > 1
  const pick = (index: number) => { haptic.tap(); setPicked((now) => (now === index ? -1 : index)) }
  const views: [View, LucideIcon, string][] = [['3d', Box, t.view3d], ['flow', Workflow, t.viewFlow], ...(valued ? [['graph', BarChart3, t.viewGraph] as [View, LucideIcon, string]] : [])]
  const body = (
    <div className={`show ${full ? 'full' : ''}`}>
      <div className="show-stage">
        {view === '3d' ? <Stage3D spec={spec} focus={at} onPick={pick} height={full ? Math.round(window.innerHeight * 0.68) : big ? Math.min(390, Math.round(window.innerHeight * 0.44)) : 290} /> : view === 'flow' ? <Flow spec={spec} at={at} onPick={pick} /> : <Graph spec={spec} at={at} onPick={pick} />}
        <div className="show-tools">
          {views.map(([name, Icon, label]) => <button key={name} className={view === name ? 'on' : ''} aria-pressed={view === name} aria-label={label} title={label} onClick={() => setView(name)}><Icon size={16} /></button>)}
          {view === '3d' && <button aria-label={t.viewOther} title={t.viewOther} onClick={() => { haptic.tap(); setTurn((now) => now + 1) }}><Shuffle size={16} /></button>}
          <button aria-label={full ? t.close : t.viewFull} title={full ? t.close : t.viewFull} onClick={() => setFull(!full)}>{full ? <X size={16} /> : <Maximize2 size={16} />}</button>
        </div>
      </div>
      <div className={`show-note ${item ? 'on' : ''}`} aria-live="polite">
        {item ? <><span className="rank">{at + 1}</span><span className="grow"><b>{item.label}{words(item) && <em>{words(item)}</em>}</b>{item.note && <small>{item.note}</small>}</span></> : <span className="muted small">{t.tapPart}</span>}
        {(active || item) && <button className="show-ask" onClick={() => send(item ? fmt(t.askPart, { part: item.label }) : t.askExplain)}><MessageCircleQuestion size={15} />{t.explain}</button>}
      </div>
      <ol className="show-parts">{spec.items.map((row, i) => <li key={i} data-part={[row.label, words(row), row.note].filter(Boolean).join(': ')}><button className={i === at ? 'on' : ''} onClick={() => pick(i)} aria-pressed={i === at}><i>{i + 1}</i>{row.label}</button></li>)}</ol>
    </div>
  )
  return full ? <>{<div className="show-gap" />}{createPortal(<div className="show-cover" role="dialog" aria-modal="true" aria-label={spec.title ?? t.view3d}>{body}</div>, document.body)}</> : body
}

/** The same parts as a flow chart; branches follow the links between them. */
function Flow({ spec, at, onPick }: { spec: StageSpec; at: number; onPick: (index: number) => void }) {
  const { t } = useApp()
  const rows = useMemo(() => {
    const { items } = spec
    if (!items.some((item) => item.to?.length)) return items.map((_, i) => [i])
    const level = items.map(() => -1)
    level[0] = 0
    for (let round = 0; round < items.length; round += 1) items.forEach((item, i) => item.to?.forEach((to) => { if (level[i] >= 0 && level[to - 1] < 0) level[to - 1] = level[i] + 1 }))
    level.forEach((value, i) => { if (value < 0) level[i] = Math.max(...level) + 1 })
    return [...new Set(level)].sort((a, b) => a - b).map((value) => level.flatMap((mine, i) => (mine === value ? [i] : [])))
  }, [spec])
  return <div className="flow">
    {spec.title && <span className="flow-title">{spec.title}</span>}
    {rows.map((row, r) => <div key={r} className="flow-level">
      {r > 0 && <svg className="flow-link" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden>{row.map((_, k) => { const x = ((k + 0.5) / row.length) * 100; return <path key={k} d={`M50 0 C50 14 ${x} 10 ${x} 26`} /> })}</svg>}
      <div className="flow-row">{row.map((i) => { const item = spec.items[i]; return <button key={i} className={`flow-box ${i === at ? 'on' : ''} ${r === 0 ? 'first' : r === rows.length - 1 ? 'last' : ''}`} onClick={() => onPick(i)} style={{ animationDelay: `${r * 0.12}s` }}><Glyph of={hintArt(`${item.icon} ${item.label}`)} size={32} /><span><b>{item.label}</b>{(words(item) || item.note) && row.length < 3 && <small>{[words(item), item.note].filter(Boolean).join(' · ')}</small>}</span></button> })}</div>
    </div>)}
    {spec.look === 'cycle' && <span className="flow-again">↻ {t.again}</span>}
  </div>
}

function Graph({ spec, at, onPick }: { spec: StageSpec; at: number; onPick: (index: number) => void }) {
  const rows = spec.items.map((item, i) => ({ item, i })).filter(({ item }) => item.value !== undefined)
  const top = Math.max(...rows.map(({ item }) => Math.abs(item.value!)), 0.0001)
  return <div className="graph">
    {spec.title && <span className="flow-title">{spec.title}</span>}
    {rows.map(({ item, i }) => <button key={i} className={i === at ? 'on' : ''} onClick={() => onPick(i)}>
      <span className="row between"><b>{item.label}</b><b>{words(item)}</b></span>
      <span className="graph-track"><i className={item.value! < 0 ? 'down' : ''} style={{ width: `${Math.max(3, (Math.abs(item.value!) / top) * 100)}%` }} /></span>
    </button>)}
  </div>
}
