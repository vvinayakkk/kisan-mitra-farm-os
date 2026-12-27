import { AlarmClock, Check, HandCoins, MessageCircle, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { Field } from '../../components/Ui'
import { addDays, dayText, gap, rupee, short, todayIso } from '../../lib/format'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { CoinPad } from './AddMoney'
import { useQuick, useRemind, WhenPick } from './keep'
import { owed, weigh, type Due } from './sums'

/** A village balance: the side with more money sinks. */
function Balance({ get, give }: { get: number; give: number }) {
  const { t } = useApp()
  const lean = get + give ? ((get - give) / (get + give)) * 13 : 0
  const pan = (side: -1 | 1, amount: number, text: string) => <g style={{ transform: `rotate(${-lean}deg)`, transformOrigin: `${170 + side * 104}px 46px` }} className="swing"><path className="rope" d={`M${170 + side * 104} 46l-36 62M${170 + side * 104} 46l36 62`} /><path className="pan" d={`M${170 + side * 104 - 46} 108h92c-4 24 -88 24 -92 0Z`} />
    {Array.from({ length: Math.min(5, amount ? 1 + Math.floor((amount / Math.max(get, give)) * 4) : 0) }, (_, i) => <ellipse key={i} className="coin" cx={170 + side * 104} cy={104 - i * 8} rx="20" ry="6" />)}<text x={170 + side * 104} y="150" textAnchor="middle">{text}</text><text className="sum" x={170 + side * 104} y="171" textAnchor="middle">{short(amount)}</text></g>
  return <svg className="mn-balance" viewBox="0 0 340 200" role="img" aria-label={`${t.mn_willGet} ${rupee(get)}. ${t.mn_mustGive} ${rupee(give)}`}><path className="post" d="M170 30V186M138 190h64" /><g className="swing" style={{ transform: `rotate(${lean}deg)`, transformOrigin: '170px 46px' }}><path className="beam" d="M66 46H274" />{pan(-1, give, t.mn_mustGive)}{pan(1, get, t.mn_willGet)}</g><circle className="pivot" cx="170" cy="46" r="8" /></svg>
}

const blank = (way: Due['way']): Due => ({ who: '', amount: 0, way, due: addDays(todayIso(), 15), note: '' })

export function Dues({ undoable }: { undoable: (text: string, back: () => unknown) => void }) {
  const { t, language } = useApp()
  const { list, put, loaded } = useQuick<Due>('dues')
  const remind = useRemind()
  const [form, setForm] = useState<(Due & { key: string }) | null>(null)
  const [amount, setAmount] = useState('')
  const [part, setPart] = useState<{ key: string; amount: string } | null>(null)
  const today = todayIso()
  const sums = weigh(list, today)
  const open = list.filter((due) => owed(due) > 0).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))
  const closed = list.filter((due) => owed(due) === 0)
  const start = (way: Due['way']) => { setAmount(''); setForm({ ...blank(way), key: crypto.randomUUID().slice(0, 8) }) }
  const change = (due: Due & { key: string }, next: Partial<Due>, text: string) => { put(due.key, { ...due, ...next }); undoable(text, () => put(due.key, due)) }
  const share = (due: Due) => fmt(due.way === 'get' ? t.mn_askText : t.mn_giveText, { who: due.who, a: rupee(owed(due)), day: due.due ? dayText(due.due, language) : t.mn_soon })
  const paying = part && list.find((due) => due.key === part.key)
  return <div className="mn-dues">
    <div className="mn-scale"><Balance get={sums.get} give={sums.give} /><div className="two"><button type="button" className="btn soft" onClick={() => start('give')}><Plus size={17} />{t.mn_iOwe}</button><button type="button" className="btn" onClick={() => start('get')}><Plus size={17} />{t.mn_owesMe}</button></div>{sums.late > 0 && <p className="mn-late">{fmt(sums.late === 1 ? t.mn_lateOne : t.mn_lateMany, { n: sums.late })}</p>}</div>
    <div>{loaded && !open.length && <p className="body mn-none">{t.mn_noDues}</p>}
      {open.map((due) => { const left = due.due ? gap(today, due.due) : null; const paid = due.amount - owed(due); return <article key={due.key} className={`mn-due ${due.way}`} aria-label={due.who}>
        <header><span className="mn-face">{[...due.who][0]?.toUpperCase()}</span><div className="grow"><b>{due.who}</b><small>{due.way === 'get' ? t.mn_willGet : t.mn_mustGive}{due.note ? ` · ${due.note}` : ''}</small></div><div className="mn-owed"><b>{rupee(owed(due))}</b>{left !== null && <small className={left < 0 ? 'late' : ''}>{left < 0 ? fmt(t.mn_overdue, { n: -left }) : left === 0 ? t.mn_dueToday : dayText(due.due!, language)}</small>}</div></header>
        {paid > 0 && <div className="mn-paid"><i style={{ width: `${(100 * paid) / due.amount}%` }} /><small>{fmt(t.mn_paidOf, { a: rupee(paid), b: rupee(due.amount) })}</small></div>}
        <div className="mn-do"><button type="button" onClick={() => setPart({ key: due.key, amount: '' })}><HandCoins size={17} />{due.way === 'get' ? t.mn_partGot : t.mn_part}</button><button type="button" onClick={() => change(due, { done: true }, `${due.who} · ${t.mn_settled}`)}><Check size={17} />{t.mn_settle}</button><button type="button" onClick={() => void remind(fmt(due.way === 'get' ? t.mn_taskGet : t.mn_taskGive, { who: due.who, a: rupee(owed(due)) }), due.due && due.due >= today ? due.due : addDays(today, 1))}><AlarmClock size={17} />{t.reminder}</button><button type="button" onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(share(due))}`)}><MessageCircle size={17} />{t.share}</button></div>
      </article> })}
      {closed.length > 0 && <details className="mn-closed"><summary>{fmt(t.mn_closed, { n: closed.length })}</summary>{closed.map((due) => <div key={due.key} className="dy-line"><div className="dy-open"><span className="grow"><b>{due.who}</b><small>{due.way === 'get' ? t.mn_willGet : t.mn_mustGive} · {rupee(due.amount)}</small></span></div><button type="button" className="link" onClick={() => change(due, { done: false, paid: [] }, due.who)}>{t.mn_reopen}</button><button type="button" className="icon-btn" aria-label={`${t.remove}: ${due.who}`} onClick={() => { put(due.key, null); undoable(t.removed, () => put(due.key, due)) }}><Trash2 size={16} /></button></div>)}</details>}</div>

    <Sheet open={Boolean(form)} onClose={() => setForm(null)} label={form?.way === 'give' ? t.mn_iOwe : t.mn_owesMe}>{form && <div className="stack">
      <h2 className="subtitle">{form.way === 'give' ? t.mn_iOwe : t.mn_owesMe}</h2>
      <Field label={t.mn_who}><input value={form.who} maxLength={40} onChange={(event) => setForm({ ...form, who: event.target.value })} /></Field>
      <CoinPad value={amount} onChange={setAmount} label={t.amount} />
      <WhenPick label={t.mn_dueDay} value={form.due ?? ''} onChange={(due) => setForm({ ...form, due })} />
      <Field label={t.mn_forWhat}><input value={form.note} maxLength={60} onChange={(event) => setForm({ ...form, note: event.target.value })} /></Field>
      <button type="button" className="btn block" disabled={!form.who.trim() || !Number(amount)} onClick={() => { const { key, ...due } = form; put(key, { ...due, who: due.who.trim(), amount: Number(amount) }); setForm(null); undoable(`${due.who} · ${rupee(Number(amount))}`, () => put(key, null)) }}>{t.save}</button></div>}</Sheet>
    <Sheet open={Boolean(paying)} onClose={() => setPart(null)} label={t.mn_part}>{paying && part && <div className="stack">
      <h2 className="subtitle">{paying.who} · {paying.way === 'get' ? t.mn_partGot : t.mn_part}</h2><p className="body">{fmt(t.mn_stillDue, { a: rupee(owed(paying)) })}</p>
      <CoinPad value={part.amount} onChange={(next) => setPart({ ...part, amount: next })} label={t.amount} />
      {(paying.paid ?? []).map((one, i) => <p key={i} className="row between small"><span>{dayText(one.day, language)}</span><b>{rupee(one.amount)}</b></p>)}
      <button type="button" className="btn block" disabled={!Number(part.amount)} onClick={() => { const paid = Math.min(owed(paying), Number(part.amount)); change(paying, { paid: [...(paying.paid ?? []), { amount: paid, day: today }] }, `${paying.who} · ${rupee(paid)}`); setPart(null) }}>{t.save}</button></div>}</Sheet>
  </div>
}
