import { Bell, BellRing, CloudRain, ListTodo, MapPin, Minus, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { CropSelect, Slide } from '../../components/Kit'
import { Chips, Empty, Loading, Page, Section, Source } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { dayText, mandi, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Json, PricePoint, Quote } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useHint, useUndo } from '../crops/lib'
import { countDays, Ladder, WAYS } from './Ladder'

interface Row extends Json { id: string; crop: string; price: number; direction: 'above' | 'below'; status: string; now: Quote | null; reached: boolean }
interface View { nearest: Quote; history: PricePoint[]; line: string; freshness: { as_of?: string } }
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]

export function Alerts() {
  const { t, home, place, cropName, crops, refresh, toast, go, language } = useApp()
  const [crop, setCrop] = useState(place.crop ?? home?.crops[0]?.crop ?? home?.profile.crops?.[0] ?? 'onion')
  const [direction, setDirection] = useState<'above' | 'below'>('above')
  const [picked, setPicked] = useState<number | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const { data: rows, reload } = useData<Row[]>('/alerts')
  const { data: board } = useData<{ source: { name: string; url: string } }>('/market/board')
  const first = useData<View>(crop && `/market/crop/${crop}?days=1200`)
  const market = first.data?.nearest.market_id
  const { data: close } = useData<View>(market ? `/market/crop/${crop}?market=${market}&days=1200` : null)
  const [side, setSide] = useState<'near' | 'state' | null>(null)
  const longer = (first.data?.history.length ?? 0) > (close?.history.length ?? 0) * 1.5
  const view = first.data && (side ? side === 'state' : longer) ? first.data : close ?? first.data
  const [bar, offer] = useUndo()
  const [hint, used] = useHint('ladder')
  const now = view?.nearest.modal ?? 0
  const line = view?.history ?? []
  const msp = crops.find((item) => item.id === crop)?.msp?.price
  const range = useMemo((): [number, number, number] => {
    const prices = [now, ...line.map((point) => point.modal)].sort((a, b) => a - b)
    const span = prices[prices.length - 1] - prices[0] || now * 0.4 || 100
    const step = STEPS.find((size) => span / size <= 90) ?? 1000
    return [Math.max(0, Math.floor((prices[0] - span * 0.05) / step) * step), Math.ceil((prices[prices.length - 1] + span * 0.12) / step) * step, step]
  }, [now, line])
  const [low, high, step] = range
  const near = (price: number) => Math.min(high, Math.max(low, Math.round(price / step) * step))
  const target = picked ?? near(now * (direction === 'above' ? 1.1 : 0.9))
  const past = useMemo(() => countDays(line, target, direction), [line, target, direction])
  const choose = (price: number) => { used(); if (price !== picked) haptic.tap(); setPicked(price) }
  const change = (next: string) => { setCrop(next || crop); setPicked(null); setEditing(null); setSide(null) }
  const settle = async () => { await Promise.all([reload(), refresh()]) }
  const attempt = (work: () => Promise<unknown>) => void work().catch(() => toast(t.tryAgain))
  const put = (row: Row, body: Json) => api.put(`/alerts/${row.id}`, body)
  const save = () => attempt(async () => {
    const old = rows?.find((row) => row.id === editing)
    if (old) {
      await put(old, { price: target, direction, status: 'active' })
      offer(t.al_changed, () => put(old, { price: old.price, direction: old.direction, status: old.status }).then(reload))
    } else {
      const { card } = await api.tool('price_alert', { crop, price: target, direction })
      if (card) offer(t.alertSaved, () => api.card(card.id, 'undo').then(reload)); else throw new Error('no card')
    }
    setEditing(null)
    await settle()
  })
  const remove = (row: Row) => attempt(async () => {
    await api.del(`/alerts/${row.id}`)
    if (editing === row.id) setEditing(null)
    offer(t.removed, () => api.tool('price_alert', { crop: row.crop, price: row.price, direction: row.direction }).then(reload))
    await settle()
  })
  const flip = (row: Row) => attempt(async () => { await put(row, { status: row.status === 'paused' ? 'active' : 'paused' }); await settle() })
  const openRow = (row: Row) => { setCrop(row.crop); setDirection(row.direction); setPicked(row.price); setEditing(row.id); document.querySelector('.al-set')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const quick: [string, number][] = ([[fmt(t.al_more, { n: 10 }), now * 1.1], [fmt(t.al_more, { n: 25 }), now * 1.25], [t.al_best, Math.max(0, ...line.filter((point) => point.day > `${Number(todayIso().slice(0, 4)) - 1}${todayIso().slice(4)}`).map((point) => point.modal))], ...(msp ? [[t.msp, msp] as [string, number]] : [])] as [string, number][]).filter(([, price]) => price >= low && price <= high)
  const reached = direction === 'above' ? now >= target : now <= target
  const due = (home?.tasks ?? []).filter((task) => task.day <= todayIso())
  const others = [...(home?.weather?.warnings ?? []).map((item) => ({ icon: CloudRain, title: t[`warn_${item.kind}` as 'warn_heat'], note: dayText(item.day, language), to: 'weather' as const })), ...(due.length ? [{ icon: ListTodo, title: fmt(t.al_due, { n: due.length }), note: due[0].title, to: 'calendar' as const }] : [])]

  return <Page title={t.alertsTitle} className="al-page">
    {(rows ?? []).filter((row) => row.reached && row.status !== 'paused').map((row) => <button type="button" className="al-hit" key={row.id} onClick={() => go('market', { crop: row.crop })}><BellRing size={21} /><span className="grow"><b>{cropName(row.crop)} {rupee(row.now?.modal)}</b><small>{t.alertHit} · {mandi(row.now?.name ?? '')}</small></span></button>)}
    <div className="al-set">
      <section className="card al-board">
        {!view ? first.error ? <Empty art="bell" text={t.noPrice} /> : <Loading rows={5} /> : <>
          <button type="button" className="al-where" onClick={() => go('market', { crop })}><MapPin size={16} /><span>{mandi(view.nearest.name)}{view.nearest.km ? ` · ${Math.round(view.nearest.km)} km` : ''}</span><small>{dayText(view.nearest.day, language)}</small></button>
          <Ladder {...{ line, now, target, msp, direction, range }} onTarget={choose} />
          {hint && <p className="tiny al-hint">{t.al_hint}</p>}</>}
      </section>
      <section className="al-side">
        <CropSelect value={crop} onChange={change} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
        <Chips label={t.when} scroll={false} options={WAYS.map(([key, name]) => [key, t[name]])} value={direction} onChange={(next) => { setDirection(next); setPicked(null) }} />
        {view && <>
          <div className="al-step"><button type="button" className="icon-btn" aria-label={t.al_less} onClick={() => choose(near(target - step))}><Minus size={18} /></button><div className="grow"><Slide label={t.al_target} value={target} min={low} max={high} step={step} show={(value) => rupee(value)} onChange={choose} /></div><button type="button" className="icon-btn" aria-label={t.al_plus} onClick={() => choose(near(target + step))}><Plus size={18} /></button></div>
          {direction === 'above' && <div className="al-quick">{quick.map(([label, price]) => <button key={label} type="button" className={near(price) === target ? 'on' : ''} onClick={() => choose(near(price))}>{label}<b>{rupee(near(price))}</b></button>)}</div>}
          {past.all > 0 && <div className="al-past">{close && first.data && close.line !== first.data.line && <Chips label={t.al_whose} scroll={false} options={[['near', mandi(close.line)], ['state', first.data.line]]} value={view === close ? 'near' : 'state'} onChange={setSide} />}<p><b>{past.met}</b> {fmt(direction === 'above' ? t.al_daysAbove : t.al_daysBelow, { all: past.all, price: rupee(target) })}</p>
            <div className="al-years">{past.years.map((year) => <div key={year.year}><small>{year.year}</small><i><i style={{ width: `${(year.met / year.all) * 100}%` }} /></i><b>{year.met}/{year.all}</b></div>)}</div>
            <small className="muted">{past.last ? fmt(t.al_last, { day: `${dayText(past.last, language)} ${past.last.slice(0, 4)}` }) : t.al_never}</small></div>}
          <button type="button" className="btn block" onClick={save}><Bell size={18} />{fmt(editing ? t.al_update : t.al_tell, { price: rupee(target) })}</button>
          <p className="tiny">{reached ? t.al_already : t.al_past}</p>
          {board && <Source name={board.source.name} url={board.source.url} asOf={view.freshness.as_of} />}</>}
      </section>
    </div>
    <Section title={t.yourAlerts}>{rows?.length ? rows.map((row) => { const price = row.now?.modal; const paused = row.status === 'paused'; const share = !price ? 0 : row.reached ? 1 : row.direction === 'above' ? price / row.price : row.price / price
      return <div className={`al-row ${paused ? 'paused' : ''} ${row.reached ? 'hit' : ''}`} key={row.id}>
        <button type="button" className="al-open" onClick={() => openRow(row)} aria-label={`${t.change}: ${cropName(row.crop)} ${rupee(row.price)}`}><Glyph of={cropArt(row.crop)} size={40} /><span className="grow"><b>{cropName(row.crop)}</b><small>{row.direction === 'above' ? t.goesAbove : t.goesBelow} {rupee(row.price)}</small><i className="al-way"><i style={{ width: `${share * 100}%` }} /></i><small>{paused ? t.al_paused : !price ? t.noPrice : row.reached ? t.alertHit : fmt(row.direction === 'above' ? t.al_togo : t.al_todrop, { now: rupee(price), gap: rupee(Math.abs(row.price - price)) })}</small></span></button>
        <button type="button" className="icon-btn" aria-label={fmt(paused ? t.al_resume : t.al_pause, { name: cropName(row.crop) })} onClick={() => flip(row)}>{paused ? <Play size={18} /> : <Pause size={18} />}</button>
        <button type="button" className="icon-btn" aria-label={`${t.remove} ${cropName(row.crop)} ${rupee(row.price)}`} onClick={() => remove(row)}><Trash2 size={18} /></button>
      </div> }) : rows && <Empty art="bell" text={t.noAlerts} />}</Section>
    {others.length > 0 && <Section title={t.al_other}>{others.map((item) => <button type="button" className="mandi" key={item.title + item.note} onClick={() => go(item.to)}><span className="glyph" style={{ width: 40, height: 40 }}><item.icon size={20} strokeWidth={1.8} /></span><span className="grow"><b>{item.title}</b><small>{item.note}</small></span></button>)}</Section>}
    {bar}
  </Page>
}
