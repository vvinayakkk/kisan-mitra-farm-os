import { ArrowRight, Bookmark, Heart, LayoutGrid, RotateCcw, Share2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CropSelect } from '../../components/Kit'
import { Chips, ReadAloud, Source } from '../../components/Ui'
import { api } from '../../lib/api'
import type { StringKey } from '../../lib/i18n'
import { rupee } from '../../lib/format'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { usePrices } from '../crops/lib'
import type { Input, Setting, Tool, Values } from './defs'
import { Picture, roundOf } from './pictures'

const answers = new Map<string, Json>()

/** Asks the server once the farmer stops moving a control, and remembers the answer. */
function useServer(name: string, input: Json | null) {
  const key = input ? name + JSON.stringify(input) : ''
  const [data, setData] = useState<Json | null>(answers.get(key) ?? null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!key) return
    setFailed(false)
    const known = answers.get(key)
    if (known) return setData(known)
    let live = true
    const timer = window.setTimeout(() => void api.tool(name, input!).then((reply) => { if (!reply.card) return live && setFailed(true); answers.set(key, reply.card.data); if (live) setData(reply.card.data) }).catch(() => live && setFailed(true)), 650)
    return () => { live = false; window.clearTimeout(timer) }
  }, [key])
  return { data, failed }
}

export function ToolBench({ tool, start, liked, onLike, onSave, onAll }: { tool: Tool; start?: { values: Values; crop?: string }; liked: boolean; onLike: () => void; onSave: (row: Json) => void; onAll: () => void }) {
  const { t, home, crops, go, toast, place, cropName } = useApp()
  const { board, priceOf } = usePrices()
  const [crop, setCrop] = useState(start?.crop ?? place.crop ?? home?.crops[0]?.crop ?? home?.profile.crops?.[0] ?? 'wheat')
  const [mine, setMine] = useState<Values>(start?.values ?? {})
  const points = home?.fields[0]?.points ?? []
  const info = tool.crop ? crops.find((item) => item.id === crop) : undefined
  const setting: Setting = { t, info, price: tool.crop ? priceOf(crop) : null, mandi: tool.crop ? board?.rows.find((row) => row.crop === crop)?.near?.modal ?? null : null, acres: home?.profile.land_acres || 1, round: useMemo(() => roundOf(points), [points]), server: null }
  const values = Object.fromEntries(tool.inputs.map((input) => [input.key, mine[input.key] ?? input.start(setting)]))
  const { data, failed } = useServer(tool.id, tool.ask?.(values, crop) ?? null)
  const answer = tool.work(values, { ...setting, server: tool.id === 'loan_cost' ? null : data })
  const official = tool.id === 'loan_cost' && data?.amount === values.amount && data?.rate === values.rate && data?.months === values.months ? data : null
  const main = official ? rupee(official.emi) : answer.main
  const pick = (next: string) => { setCrop(next || 'wheat'); setMine(values.acres === undefined ? {} : { acres: values.acres }) }
  const name = t[`tl_${tool.id}` as StringKey]
  const spoken = `${name}${tool.crop ? `, ${cropName(crop)}` : ''}. ${answer.label}: ${main}. ${answer.lines.slice(0, 4).map(([label, value]) => `${label}: ${value}`).join('. ')}`
  const share = async () => {
    try { if (navigator.share) await navigator.share({ text: `${spoken}\nKisan Mitra` }); else { await navigator.clipboard.writeText(spoken); toast(t.copied) } } catch { return }
  }
  const priced = tool.crop && (tool.id === 'breakeven' || tool.inputs.some((input) => input.label === 'pricePerQuintal'))
  const source = data?.source ?? (['transport', 'storage'].includes(tool.id) ? undefined : info?.source)
  return <div className="tl-tool">
    <div className="tl-bar"><button type="button" className="btn soft sm" onClick={onAll}><LayoutGrid size={17} />{t.tl_all}</button><span className="grow" /><ReadAloud text={`${spoken}. ${answer.means}`} /><button type="button" className={`icon-btn soft ${liked ? 'tl-liked' : ''}`} aria-pressed={liked} aria-label={t.tl_like} onClick={onLike}><Heart size={18} fill={liked ? 'currentColor' : 'none'} /></button></div>
    <div className={`tl-sides ${tool.id === 'units' ? 'flip' : ''}`}>
      <section className={`card tl-board ${answer.tone ?? ''} ${answer.empty ? 'empty' : ''}`}>
        <Picture id={tool.id} values={answer.pic} points={points} />
        <div className="tl-answer" role="status"><small>{answer.label}</small><b>{failed && tool.id !== 'loan_cost' ? '—' : main}</b></div>
        <p>{failed && tool.id !== 'loan_cost' ? t.tl_needsNet : answer.means}</p>
        {answer.lines.length > 0 && <dl className={answer.lines.length > 6 ? 'many' : ''}>{answer.lines.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        <div className="tl-keep"><button type="button" className="btn sm" disabled={answer.empty} onClick={() => onSave({ tool: tool.id, values, crop: tool.crop ? crop : '', main, label: answer.label })}><Bookmark size={17} />{t.save}</button><button type="button" className="btn soft sm" disabled={answer.empty} onClick={() => void share()}><Share2 size={17} />{t.share}</button></div>
      </section>
      <section className="tl-knobs">
        {tool.crop && <CropSelect value={crop} onChange={pick} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />}
        {tool.inputs.filter((input) => !input.when || input.when(values)).map((input) => <Knob key={input.key} input={input} value={values[input.key]} onChange={(value) => setMine({ ...mine, [input.key]: value })} />)}
        <p className="tiny">{tool.note ? `${t[tool.note]} ` : ''}{t.tl_example}</p>
        {Object.keys(mine).length > 0 && <button type="button" className="link tl-reset" onClick={() => setMine({})}><RotateCcw size={16} />{t.tl_reset}</button>}
        {source && <Source name={source.name} url={source.url} />}
        {priced && board && <Source name={board.source.name} url={board.source.url} asOf={board.as_of} />}
      </section>
    </div>
    <div className="tl-next"><b>{t.tl_next}</b>{tool.next.map(([route, label]) => <button key={route + label} type="button" onClick={() => go(route, tool.crop && ['alerts', 'doctor'].includes(route) ? { crop } : {})}>{t[label]}<ArrowRight size={17} /></button>)}</div>
  </div>
}

/** A slider and a box for the same number: drag for a quick look, type for the exact figure. */
function Knob({ input, value, onChange }: { input: Input; value: number; onChange: (value: number) => void }) {
  const { t } = useApp()
  const [typed, setTyped] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const label = t[input.label]
  if (input.options) return input.options.length > 4
    ? <label className="input tl-choice"><span>{label}</span><select value={value} onChange={(event) => onChange(Number(event.target.value))}>{input.options.map(([key, name]) => <option key={key} value={key}>{t[name]}</option>)}</select></label>
    : <div className="tl-choice"><span>{label}</span><Chips scroll={false} label={label} options={input.options.map(([key, name]) => [String(key), t[name]])} value={String(value)} onChange={(next) => onChange(Number(next))} /></div>
  const share = Math.min(100, Math.max(0, ((value - input.min) / (input.max - input.min)) * 100))
  const done = () => { const next = Number(typed); if (typed && Number.isFinite(next)) onChange(Math.max(input.min, Math.min(next, input.max * 20))); setTyped(null) }
  return <div className="slide tl-knob" role="group" aria-label={label}>
    <div className="row between"><span>{label}</span><span className="tl-box"><input ref={box} inputMode="decimal" aria-label={label} value={typed ?? String(Math.round(value * 1000) / 1000)} onFocus={(event) => event.target.select()} onChange={(event) => { const text = event.target.value.replace(/[^\d.]/g, ''); setTyped(text); if (Number(text) >= input.min && text) onChange(Math.min(Number(text), input.max * 20)) }} onBlur={done} />{input.unit && <small>{t[input.unit]}</small>}</span></div>
    <input type="range" min={input.min} max={input.max} step={input.step} value={Math.min(input.max, value)} aria-label={fmt(t.tl_slide, { name: label })} style={{ '--at': `${share}%` } as React.CSSProperties} onChange={(event) => { setTyped(null); onChange(Number(event.target.value)) }} />
  </div>
}
