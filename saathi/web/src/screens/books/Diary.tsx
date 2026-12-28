import { AlarmClock, BookOpen, Download, Mic, Plus, ShoppingBasket } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CropSelect, Tabs } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Page, SearchBox } from '../../components/Ui'
import { api } from '../../lib/api'
import { saveFile } from '../../lib/files'
import { dayLong, dayText, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Entry } from '../../lib/types'
import { useVoice } from '../../lib/voice'
import { fmt, useApp } from '../../state'
import { Harvest, PickSheet, type Picked } from './Harvest'
import { useEntries, useUndo } from './keep'
import { StampPad } from './StampPad'
import { STAMPS, type Stamp } from './stamps'
import { EntryLine, Story, useLines } from './Story'

const KINDS = ['all', 'work', 'note', 'harvest', 'expense', 'income'] as const
const TABS = ['story', 'harvest'] as const

export function Diary() {
  const { t, tr, home, language, cropName, crops, place, refresh, toast, show } = useApp()
  const { begin } = useVoice()
  const { entries, add, remove, again, loaded } = useEntries()
  const [undo, undoable] = useUndo()
  const { title, note } = useLines()
  const today = todayIso()
  const [day, setDay] = useState(today)
  const [crop, setCrop] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS.includes(place.view as 'story') ? (place.view as 'story') : 'story')
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all')
  const [query, setQuery] = useState('')
  const [writing, setWriting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [text, setText] = useState('')
  const [paper, setPaper] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  const own = [...new Set([...(home?.crops.map((row) => row.crop) ?? []), ...(home?.profile.crops ?? [])])]
  const mine = useMemo(() => (crop ? entries.filter((entry) => entry.crop === crop) : entries), [entries, crop])
  const onDay = mine.filter((entry) => entry.day === day)
  const plans = (home?.tasks ?? []).filter((task) => task.day === day && day >= today && (!crop || task.crop === crop))
  const rows = mine.filter((entry) => (kind === 'all' || entry.kind === kind) && `${title(entry)} ${entry.text ?? ''} ${entry.category ?? ''} ${entry.crop ?? ''} ${cropName(entry.crop)}`.toLowerCase().includes(query.trim().toLowerCase()))

  const goDay = (next: string) => { setDay(next); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const taken = (entry: Entry) => { void remove(entry.id).then((ok) => ok && undoable(t.removed, () => again(entry))) }

  useEffect(() => { if (place.view === 'write') setWriting(true); if (TABS.includes(place.view as 'story')) setTab(place.view as 'story') }, [place])

  const press = async (stamp: Stamp) => {
    const on = day
    haptic.press()
    const name = t[`dy_s_${stamp.id}` as 'dy_s_water']
    if (on > today) {
      if (!stamp.plan) return toast(t.dy_notAhead)
      const reply = await api.tool('add_task', { title: stamp.plan, day: on, time: '07:00', crop: crop || null }).catch(() => null)
      if (!reply?.card) return toast(t.tryAgain)
      void refresh()
      return undoable(`${name} · ${fmt(t.dy_plannedOn, { day: dayText(on, language) })}`, () => api.del(`/tasks/${reply.card!.data.id}`).then(refresh).catch(() => toast(t.tryAgain)))
    }
    if (stamp.id === 'note') return setWriting(true)
    if (stamp.id === 'pick') return setPicking(true)
    const as = stamp.id === 'rain' ? 'note' : 'work'
    const id = await add('add_diary', { text: stamp.did, crop: crop || null, kind: as, day: on }, { text: stamp.did, kind: as, day: on, crop: crop || undefined })
    if (id) undoable(`${t[`dy_d_${stamp.id}` as 'dy_d_water']} · ${dayText(on, language)}`, () => remove(id))
  }
  const picked = async ({ crop: grown, quantity, unit, day: on }: Picked) => {
    const id = await add('add_harvest', { crop: grown, quantity, unit, day: on }, { kind: 'harvest', crop: grown, qty: quantity, unit, day: on })
    if (id) undoable(`${cropName(grown)} · ${quantity} ${t[`dy_u_${unit}` as 'dy_u_kg']}`, () => remove(id))
  }
  const write = async () => {
    const line = text.trim()
    const on = day > today ? today : day
    setWriting(false)
    setText('')
    const id = await add('add_diary', { text: line, crop: crop || null, kind: 'note', day: on }, { text: line, kind: 'note', day: on, crop: crop || undefined })
    if (id) undoable(t.saved, () => remove(id))
    else setText(line)
  }
  const save = () => {
    const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', "'").replace(/^[=+@-]/, "'$&")}"`
    const lines = [[t.day, t.category, t.crop, t.note, t.amount], ...rows.map((entry) => [entry.day, t[`entry_${entry.kind}`], cropName(entry.crop), title(entry) + (entry.amount && entry.text ? ` (${entry.text})` : ''), entry.amount ?? ''])]
    void saveFile(new File([`\ufeff${lines.map((line) => line.map(cell).join(',')).join('\n')}`], 'farm-diary.csv', { type: 'text/csv' })).catch(() => toast(t.tryAgain))
  }

  return (
    <Page title={t.diary} className="dy-page">
      <div className="dy-top" ref={top}>
        <div className="dy-side">
          {own.length > 0 && <Chips label={t.crop} value={crop} onChange={setCrop} options={[['', t.dy_wholeFarm], ...own.map((id): [string, string] => [id, cropName(id)])]} />}
          <p className="dy-hint">{day > today ? fmt(t.dy_hintPlan, { day: dayText(day, language) }) : day === today ? t.dy_hintToday : fmt(t.dy_hint, { day: dayText(day, language) })}</p>
          <label className="input"><span>{t.day}</span><input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} /></label>
          <StampPad ahead={day > today} onStamp={(stamp) => void press(stamp)} />
          <section className="dy-day" aria-live="polite"><h2>{dayLong(day, language)}</h2>
            {onDay.map((entry) => <EntryLine key={entry.id} entry={entry} onRemove={taken} />)}
            {plans.map((task) => <div className="dy-line planned" key={task.id}><div className="dy-open"><span className="dy-pic"><AlarmClock size={18} /></span><span className="grow"><b>{task.title === STAMPS.find((stamp) => stamp.plan === task.title)?.plan ? t[`dy_s_${STAMPS.find((stamp) => stamp.plan === task.title)!.id}` as 'dy_s_water'] : tr(task.title)}</b><small>{[t.dy_planned, cropName(task.crop)].filter(Boolean).join(' · ')}</small></span></div></div>)}
            {loaded && !onDay.length && !plans.length && <p className="small">{t.dy_blank}</p>}
          </section>
        </div>
      </div>


      <div className="dy-tabs"><Tabs label={t.dy_parts} value={tab} onChange={setTab} options={[['story', t.dy_story, BookOpen], ['harvest', t.entry_harvest, ShoppingBasket]]} /></div>
      {tab === 'harvest' && <Harvest entries={mine} onAdd={() => setPicking(true)} onRemove={taken} />}
      {tab === 'story' && <>
        <SearchBox value={query} onChange={setQuery} label={t.searchDiary} />
        <Chips options={KINDS.map((name) => [name, t[`entry_${name}`]])} value={kind} onChange={setKind} />
        {rows.length ? <Story rows={rows} onRemove={taken} onDay={goDay} /> : loaded && <div className="dy-empty"><BookOpen size={44} strokeWidth={1.4} /><p>{entries.length ? t.nothingFound : t.diaryEmpty}</p><button type="button" className="btn soft sm" onClick={() => { show('voice'); begin() }}><Mic size={16} />{t.speak}</button></div>}
        {rows.length > 0 && <button type="button" className="btn soft block dy-save" onClick={() => setPaper(true)}><Download size={18} />{t.dy_saveBook}</button>}
      </>}

      <Sheet open={writing} onClose={() => setWriting(false)} label={t.write}><div className="stack">
        <h2 className="subtitle">{t.writeTitle}</h2><small>{dayLong(day > today ? today : day, language)}</small>
        <textarea className="area" rows={4} autoFocus value={text} aria-label={t.writeTitle} placeholder={t.writeHint} onChange={(event) => setText(event.target.value)} />
        <CropSelect value={crop} onChange={setCrop} own={own} all={crops.map((item) => item.id)} />
        <button type="button" className="btn block" disabled={text.trim().length < 2} onClick={() => void write()}><Plus size={17} />{t.save}</button></div></Sheet>
      <PickSheet open={picking} day={day} crop={crop} onClose={() => setPicking(false)} onSave={(value) => void picked(value)} />
      <Sheet open={paper} onClose={() => setPaper(false)} label={t.dy_saveBook}><BookPaper title={`${t.diary} · ${home?.profile.name ?? ''}`} rows={rows.slice(0, 150).map((entry) => [dayText(entry.day, language), title(entry), note(entry), entry.amount ? `${entry.kind === 'income' ? '+' : '−'}${rupee(entry.amount)}` : ''])} onCsv={save} /></Sheet>
      {undo}
    </Page>
  )
}

function BookPaper({ title, rows, onCsv }: { title: string; rows: string[][]; onCsv: () => void }) {
  const { t, toast } = useApp()
  const sheet = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const pdf = async () => {
    setBusy(true)
    try { const { paperPdf } = await import('../../lib/paper'); await paperPdf(sheet.current!, 'farm-diary.pdf') } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  return <><div className="paper bk-paper" ref={sheet}><h2>{title}</h2><table><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, n) => <td key={n}>{cell}</td>)}</tr>)}</tbody></table></div>
    <div className="stack" style={{ marginTop: 14 }}><button type="button" className="btn block" disabled={busy} onClick={() => void pdf()}>{busy ? <span className="spinner" /> : t.savePdf}</button><button type="button" className="btn soft block" onClick={onCsv}>{t.dy_sheetFile}</button></div></>
}
