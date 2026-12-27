import { BookOpen, CalendarRange, Handshake, Minus, Plus, Scale, Target, Waves } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Tabs } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Page, Section } from '../../components/Ui'
import { saveAccounts } from '../../lib/files'
import { addDays, rupee, todayIso } from '../../lib/format'
import type { Entry } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { AddMoney, type Money as Paid } from './AddMoney'
import { Budget } from './Budget'
import { CostPlan } from './CostPlan'
import { Dues } from './Dues'
import { useEntries, useUndo } from './keep'
import { Months } from './Months'
import { River } from './River'
import { EntryLine } from './Story'
import { streams } from './sums'

const TABS = ['river', 'dues', 'profit', 'budget', 'months'] as const
type Tab = (typeof TABS)[number]

export function Money() {
  const { t, home, cropName, crops, toast, go, place } = useApp()
  const { entries, add, remove, again, loaded } = useEntries()
  const [undo, undoable] = useUndo()
  const [tab, setTab] = useState<Tab>('river')
  const [span, setSpan] = useState<'365' | '90' | '30'>('365')
  const [crop, setCrop] = useState('')
  const [adding, setAdding] = useState<(Partial<Entry> & { kind: 'expense' | 'income' }) | null>(null)
  const [branch, setBranch] = useState<{ kind: 'income' | 'expense'; key: string } | null>(null)
  const [many, setMany] = useState(8)
  useEffect(() => { if (TABS.includes(place.view as Tab)) setTab(place.view as Tab); if (place.view === 'expense' || place.view === 'income') setAdding({ kind: place.view }) }, [place.view])
  const since = addDays(todayIso(), -Number(span))
  const money = useMemo(() => streams(entries, since, crop), [entries, since, crop])
  const year = useMemo(() => streams(entries, addDays(todayIso(), -365)), [entries])
  const own = [...new Set(entries.filter((entry) => entry.amount && entry.crop).map((entry) => entry.crop!))]
  const isCrop = (id: string) => crops.some((item) => item.id === id)
  const picked = branch && (branch.kind === 'income' ? money.ins : money.outs).find((one) => one.key === branch.key)
  const name = (key: string) => (isCrop(key) ? cropName(key) : t[`cat_${key}` as 'cat_seed'] ?? key)

  const save = async (paid: Paid, old?: string) => {
    const before = old ? entries.find((entry) => entry.id === old) : undefined
    const id = await add('add_money', { kind: paid.kind, amount: paid.amount, category: paid.category, crop: paid.crop || null, note: paid.text ?? '', day: paid.day }, paid)
    if (!id) return
    if (before) await remove(before.id)
    undoable(`${t[`cat_${paid.category}` as 'cat_seed'] ?? paid.category} · ${rupee(paid.amount)}`, async () => { await remove(id); if (before) await again(before) })
  }
  const taken = (entry: Entry) => { void remove(entry.id).then((ok) => ok && undoable(t.removed, () => again(entry))) }
  const edit = (entry: Entry) => { setBranch(null); setAdding({ ...entry, kind: entry.kind === 'income' ? 'income' : 'expense' }) }
  const start = (kind: 'expense' | 'income', category?: string) => setAdding({ kind, category, crop: crop || undefined })

  return (
    <Page title={t.moneyTitle} className="mn-page" action={entries.some((entry) => entry.amount) && <button type="button" className="link" onClick={() => void saveAccounts(entries).catch(() => toast(t.tryAgain))}>{t.download}</button>}>
      <Tabs<Tab> label={t.mn_parts} value={tab} onChange={setTab} options={[['river', t.mn_river, Waves], ['dues', t.mn_dues, Handshake], ['profit', t.mn_profit, Scale], ['budget', t.mn_budget, Target], ['months', t.mn_months, CalendarRange]]} />
      {tab === 'river' && <div className="mn-flow">
        <div>
          <div className="two mn-add"><button type="button" className="btn soft" onClick={() => start('income')}><Plus size={18} />{t.income}</button><button type="button" className="btn soft clay" onClick={() => start('expense')}><Minus size={18} />{t.expense}</button></div>
          <div className="mn-filters"><Chips label={t.mn_time} scroll={false} value={span} onChange={setSpan} options={[['365', t.year1], ['90', t.month3], ['30', t.month1]]} />{own.length > 0 && <label><select aria-label={t.crop} value={crop} onChange={(event) => setCrop(event.target.value)}><option value="">{t.dy_wholeFarm}</option>{own.map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></label>}</div>
          <River ins={money.ins} outs={money.outs} isCrop={isCrop} onPick={(kind, stream) => setBranch({ kind, key: stream.key })} />
        </div>
        <Section title={t.recent} action={<button type="button" className="link" onClick={() => go('diary')}><BookOpen size={16} />{t.diary}</button>}>
          {money.rows.slice(0, many).map((entry) => <EntryLine key={entry.id} entry={entry} onOpen={edit} onRemove={taken} />)}
          {loaded && !money.rows.length && <p className="body">{t.moneyEmpty}</p>}
          {money.rows.length > many && <button type="button" className="btn soft block sm" onClick={() => setMany(many + 20)}>{fmt(t.mn_moreRows, { n: money.rows.length - many })}</button>}
        </Section>
      </div>}
      {tab === 'dues' && <Dues undoable={undoable} />}
      {tab === 'profit' && home && <CostPlan entries={entries} first={crop || place.crop} />}
      {tab === 'budget' && <Budget outs={year.outs} onSpend={(category) => start('expense', category)} />}
      {tab === 'months' && <Months entries={entries} onEdit={edit} onRemove={taken} onCrop={(next) => { setCrop(next); setSpan('365'); setTab('river'); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />}

      <Sheet open={Boolean(picked)} onClose={() => setBranch(null)} label={picked ? name(picked.key) : ''}>{picked && branch && <div className="mn-branch"><small>{branch.kind === 'income' ? t.income : t.expense}</small><h2 className="title">{name(picked.key)}</h2><b className={`fc-amount ${branch.kind}`}>{rupee(picked.amount)}</b><p className="small">{fmt(branch.kind === 'income' ? t.mn_ofIncome : t.mn_ofCost, { n: Math.round((100 * picked.amount) / Math.max(1, branch.kind === 'income' ? money.income : money.expense)) })}</p>
        {picked.entries.map((entry) => <EntryLine key={entry.id} entry={entry} onOpen={edit} onRemove={taken} />)}
        <button type="button" className="btn soft block" onClick={() => { setBranch(null); setAdding({ kind: branch.kind, category: branch.kind === 'income' ? 'sale' : picked.key, crop: isCrop(picked.key) ? picked.key : crop || undefined }) }}><Plus size={17} />{t.mn_addHere}</button></div>}</Sheet>
      <AddMoney start={adding} onClose={() => setAdding(null)} onSave={(paid, old) => void save(paid, old)} />
      {undo}
    </Page>
  )
}
