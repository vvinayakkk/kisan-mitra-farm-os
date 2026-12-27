import { Plus, Repeat2, Send } from 'lucide-react'
import { useState } from 'react'
import { Glyph, Icon } from '../../components/Glyph'
import { Chips, Section } from '../../components/Ui'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useNames, type Draft, type Row } from './parts'

type Step = { id?: string; farmer: string; item: string; want?: string; sample?: boolean }
const ROOM = (n: number) => (n === 2 ? { y: 126, h: 286 } : { y: 146, h: 300 })
const at = (i: number, n: number, r: number) => { const turn = (n === 2 ? Math.PI : -Math.PI / 2) + (i * 2 * Math.PI) / n; return [170 + Math.cos(turn) * r, ROOM(n).y + Math.sin(turn) * r] }

/** Goods travel round the ring; everyone gives to the next farmer and gets from the one before. */
function Loop({ chain, onNode }: { chain: Step[]; onNode: (step: Step, i: number) => void }) {
  const { t } = useApp()
  const names = useNames()
  const n = chain.length
  return <div className="ex-loop" dir="ltr">
    <svg viewBox={`0 0 340 ${ROOM(n).h}`} aria-hidden><defs><marker id="ex-tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10Z" fill="#52734d" /></marker></defs>
      <circle cx="170" cy={ROOM(n).y} r="108" fill="#f1f5ea" />{chain.map((_, i) => { const pad = ((n === 2 && i === 1 ? 0.8 : 0.36) * n) / 6.28; const [x, y] = at(i + pad, n, 108); const [a, b] = at(i + 1 - pad, n, 108); return <path key={i} className="ex-flow" d={`M${x} ${y}A108 108 0 0 1 ${a} ${b}`} fill="none" stroke="#52734d" strokeWidth="3" strokeDasharray="8 6" markerEnd="url(#ex-tip)" /> })}</svg>
    {chain.map((step, i) => { const [x, y] = at(i, n, 108); return <button key={i} type="button" className={`ex-node ${i === 0 ? 'me' : ''} ${step.item ? '' : 'empty'}`} style={{ left: `${x / 3.4}%`, top: `${(100 * y) / ROOM(n).h}%` }} onClick={() => onNode(step, i)}><span>{step.item ? <Icon name={names.art(step)} size={26} /> : <Plus size={26} />}</span><b>{i === 0 ? t.ex_you : step.farmer}</b><small>{step.item ? fmt(t.gives, { item: names.item(step.item) }) : t.ex_fill}</small></button> })}
    <div className="ex-core" style={{ top: `${(100 * ROOM(n).y) / ROOM(n).h}%` }}><Repeat2 size={26} /><b>{fmt(t.swapWays, { n })}</b><small>{t.ex_no_money}</small></div>
  </div>
}

export function Swaps({ swaps, rows, busy, onDraft, onAsk, onOpen }: { swaps: Json[]; rows: Row[]; busy: boolean; onDraft: (draft: Partial<Draft>) => void; onAsk: (chain: Step[]) => void; onOpen: (id: string) => void }) {
  const { t, profile, crops } = useApp()
  const names = useNames()
  const [at, setAt] = useState('0')
  const swap = swaps[Number(at)] ?? swaps[0]
  const open = rows.filter((row) => row.kind === 'barter' && !row.mine)
  const own = (profile?.crops ?? []).map((id) => crops.find((crop) => crop.id === id)?.name.toLowerCase())
  const near = [...open].sort((a, b) => Number(own.includes(b.want?.toLowerCase())) - Number(own.includes(a.want?.toLowerCase())))
  const first = near[0]
  const chain: Step[] = swap?.chain ?? [{ farmer: '', item: '' }, first ? { id: first.id, farmer: first.farmer, item: first.item, sample: first.sample } : { farmer: '?', item: '' }]
  const real = swap?.chain.slice(1).filter((step: Step) => !step.sample) ?? []
  return <div className="mk-cols even"><div>
    {swaps.length > 1 && <Chips options={swaps.map((_, i) => [String(i), fmt(t.ex_match_n, { n: i + 1 })])} value={at} onChange={setAt} label={t.swapsTitle} />}
    <Loop chain={chain} onNode={(step, i) => (i === 0 || !step.id ? onDraft({ kind: 'barter', ...(first ? { want: swap ? '' : first.item, item: swap ? '' : first.want ?? '' } : {}) }) : onOpen(step.id))} />
    {swap ? real.length ? <button type="button" className="btn block" disabled={busy} onClick={() => onAsk(swap.chain)}><Send size={17} />{t.ex_ask_chain}</button> : <p className="ex-tip">{t.ex_swap_sample}</p> : <p className="ex-tip">{first ? fmt(t.ex_swap_empty, { farmer: first.farmer, want: names.item(first.want), item: names.item(first.item) }) : t.noSwaps}</p>}
    <button type="button" className="btn soft block" style={{ marginTop: 10 }} onClick={() => onDraft({ kind: 'barter' })}><Plus size={17} />{t.ex_new_swap}</button>
    <p className="tiny" style={{ marginTop: 10 }}>{t.swapNote}</p>
  </div><Section title={t.ex_wanted}>
    {near.length === 0 ? <p className="soft-line">{t.nothingListed}</p> : <div className="ex-wants">{near.map((row) => <div key={row.id} role="group" aria-label={row.farmer}><button type="button" className="grow" onClick={() => onOpen(row.id)}><Glyph of={names.art({ item: row.want ?? '' })} size={40} /><span><b>{fmt(t.ex_wants, { farmer: row.farmer, want: names.item(row.want) })}</b><small>{fmt(t.gives, { item: names.item(row.item) })}{row.sample ? ` · ${t.sample}` : ''}</small></span></button><button type="button" className="btn soft sm" onClick={() => onDraft({ kind: 'barter', item: row.want ?? '', want: row.item })}>{fmt(t.ex_have, { want: names.item(row.want) })}</button></div>)}</div>}
  </Section></div>
}
