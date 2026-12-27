import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Bars, Donut } from '../components/Charts'
import { Sheet } from '../components/Sheet'
import { Chips, Empty, Field, Page, SearchBox, Section } from '../components/Ui'
import { api } from '../lib/api'
import { CATEGORY_ART, cropArt } from '../lib/art'
import { dayLong, dayText, rupee, short, todayIso } from '../lib/format'
import { saveAccounts } from '../lib/files'
import { haptic } from '../lib/haptics'
import type { Entry } from '../lib/types'
import { useApp } from '../state'

import { CropSelect } from '../components/Kit'

const KINDS = ['all', 'work', 'note', 'harvest', 'expense', 'income'] as const
export function Diary() {
  const { t, tr, home, language, cropName, refresh, toast, crops } = useApp()
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [crop, setCrop] = useState('')
  const rows = (home?.entries ?? []).filter((entry) => (kind === 'all' || entry.kind === kind) && `${entry.text ?? ''} ${entry.category ?? ''} ${entry.crop ?? ''} ${cropName(entry.crop)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const days = useMemo(() => [...new Set(rows.map((entry) => entry.day))], [rows])
  const line = (entry: Entry) => entry.kind === 'expense' || entry.kind === 'income' ? t[`cat_${entry.category}` as 'cat_seed'] ?? entry.category : entry.kind === 'harvest' ? `${cropName(entry.crop)} · ${entry.qty} ${tr(entry.unit)}` : tr(entry.text)
  const image = (entry: Entry) => entry.kind === 'harvest' ? 'basket' : entry.amount ? CATEGORY_ART[entry.category ?? ''] ?? 'wallet' : entry.kind === 'work' ? 'person' : 'file'
  return (
    <Page title={t.diary} action={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} />{t.write}</button>}>
      <SearchBox value={query} onChange={setQuery} label={t.searchDiary} />
      <Chips options={KINDS.map((name) => [name, t[`entry_${name}`]])} value={kind} onChange={setKind} />
      {home && rows.length === 0 && <Empty art={'file'} text={t.diaryEmpty} />}
      {days.map((day) => <div key={day} className="diary-day"><h2>{dayLong(day, language)}</h2>{rows.filter((entry) => entry.day === day).map((entry) => <div key={entry.id} className="entry"><Glyph of={image(entry)} /><span className="grow"><b>{line(entry)}</b>{entry.crop && entry.kind !== 'harvest' && <small>{cropName(entry.crop)}</small>}{entry.amount && entry.text ? <small>{entry.text}</small> : null}</span>{entry.amount ? <b className={`fc-amount ${entry.kind}`}>{entry.kind === 'income' ? '+' : '−'}{rupee(entry.amount)}</b> : null}<button className="icon-btn" aria-label={t.remove} onClick={() => void api.del(`/entries/${entry.id}`).then(refresh).catch(() => toast(t.tryAgain))}><Trash2 size={15} /></button></div>)}</div>)}
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.write}>
        <h2 className="subtitle">{t.writeTitle}</h2>
        <textarea className="area" rows={4} autoFocus value={text} placeholder={t.writeHint} onChange={(event) => setText(event.target.value)} />
        <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
        <button className="btn block" disabled={text.trim().length < 2} onClick={() => void api.tool('add_diary', { text: text.trim(), crop: crop || null, kind: 'note' }).then(async () => { await refresh(); setAdding(false); setText('') }).catch(() => toast(t.tryAgain))}>{t.save}</button>
      </Sheet>
    </Page>
  )
}

const SPEND = ['seed', 'fertiliser', 'pesticide', 'labour', 'diesel', 'machine', 'water', 'transport', 'other']
export function Money() {
  const { t, home, language, cropName, refresh, toast, go, crops } = useApp()
  const [adding, setAdding] = useState<'expense' | 'income' | null>(null)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('seed')
  const [crop, setCrop] = useState('')
  const [day, setDay] = useState(todayIso())
  const ledger = home?.ledger
  const rows = (home?.entries ?? []).filter((entry) => entry.amount)
  const save = async () => {
    await api.tool('add_money', { kind: adding, amount: Number(amount), category: adding === 'income' ? 'sale' : category, crop: crop || null, day }).then(async () => { await refresh(); haptic.success(); setAdding(null); setAmount('') }).catch(() => toast(t.tryAgain))
  }
  const sheet = () => void saveAccounts(rows).catch(() => toast(t.tryAgain))
  return (
    <Page title={t.moneyTitle} action={rows.length > 0 && <button className="link" onClick={sheet}>{t.download}</button>}>
      {ledger && <div className={`balance ${ledger.profit < 0 ? 'loss' : ''}`}><small>{ledger.profit < 0 ? t.loss : t.profit} · {t.thisYear}</small><b>{rupee(Math.abs(ledger.profit))}</b><span><i>↑ {t.income} {short(ledger.income)}</i><i>↓ {t.expense} {short(ledger.expense)}</i></span></div>}
      <div className="two"><button className="btn soft" onClick={() => setAdding('expense')}><Plus size={17} />{t.expense}</button><button className="btn" onClick={() => setAdding('income')}><Plus size={17} />{t.income}</button></div>
      {rows.length === 0 && home && <Empty art={'coins'} text={t.moneyEmpty} />}
      {ledger && ledger.categories.length > 0 && <Section title={t.whereSpent}><div className="card"><Donut label={t.whereSpent} centre={short(ledger.expense)} rows={ledger.categories.map((item) => ({ ...item, text: t[`cat_${item.name}` as 'cat_seed'] ?? item.name }))} /></div></Section>}
      {ledger && ledger.months.length > 1 && <Section title={t.monthWise}><div className="card"><Bars rows={ledger.months} language={language} /></div></Section>}
      {ledger && ledger.crops.length > 0 && <Section title={t.cropWise}>{ledger.crops.map((item) => <div className="mandi" key={item.crop}><Glyph of={cropArt(item.crop)} size={34} /><span className="grow"><b>{cropName(item.crop) || t.noCropChosen}</b><small>{t.income} {short(item.income)} · {t.expense} {short(item.expense)}</small></span><b className={item.income - item.expense < 0 ? 'fc-amount expense' : 'fc-amount income'}>{short(item.income - item.expense)}</b></div>)}</Section>}
      {rows.length > 0 && <Section title={t.recent} action={<button className="link" onClick={() => go('diary')}>{t.seeAll}</button>}>{rows.slice(0, 8).map((entry) => <div key={entry.id} className="entry"><Glyph of={CATEGORY_ART[entry.category ?? ''] ?? 'wallet'} /><span className="grow"><b>{t[`cat_${entry.category}` as 'cat_seed'] ?? entry.category}</b><small>{[entry.crop && cropName(entry.crop), dayText(entry.day, language)].filter(Boolean).join(' · ')}</small></span><b className={`fc-amount ${entry.kind}`}>{entry.kind === 'income' ? '+' : '−'}{rupee(entry.amount)}</b></div>)}</Section>}
      <Sheet open={Boolean(adding)} onClose={() => setAdding(null)} label={adding === 'income' ? t.income : t.expense}>
        <h2 className="subtitle">{adding === 'income' ? t.addIncome : t.addExpense}</h2>
        <label className="amount">₹<input autoFocus inputMode="numeric" aria-label={t.amount} value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="0" /></label>
        {adding === 'expense' && <div className="cats">{SPEND.map((name) => <button key={name} className={category === name ? 'on' : ''} aria-pressed={category === name} onClick={() => setCategory(name)}><Glyph of={CATEGORY_ART[name]} /><small>{t[`cat_${name}` as 'cat_seed']}</small></button>)}</div>}
        <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
        <Field label={t.day}><input type="date" value={day} max={todayIso()} onChange={(event) => setDay(event.target.value)} /></Field>
        <button className="btn block" disabled={!Number(amount)} onClick={() => void save()}>{t.save}</button>
      </Sheet>
    </Page>
  )
}
