import '../../styles/life.css'
import { BookPlus, CalendarPlus, Check, FileText, Keyboard, LogOut, MessageCircle, Phone, Plus, Scale, ScanLine, Truck as TruckIcon, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Slide, Stepper, useKept, Verdict } from '../../components/Kit'
import { Paper } from '../../components/Paper'
import { Sheet } from '../../components/Sheet'
import { Chips, Field, Loading, Section, speakOnce } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { addDays, dayText, longDay, mandi, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink } from '../../lib/native'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Demo, sendPhoto, useTool } from './common'
import { LifePage, Scanner } from './Stage'
import { fairPart } from './sums'

const useOwnCrops = () => { const { profile, home } = useApp(); return [...new Set([...(home?.crops ?? []).map((row) => row.crop), ...(profile?.crops ?? [])])] }

function CropPick({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t, crops, cropName } = useApp()
  const own = useOwnCrops()
  return <Field label={t.crop}><select value={value} onChange={(event) => onChange(event.target.value)}>{[...new Set([value, ...own, ...crops.map((row) => row.id)])].filter(Boolean).map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
}

const cutsOf = (bill: Json) => Object.fromEntries(bill.flags.map((row: Json) => [row.kind, row])) as Record<string, Json>

/** A sale bill is read by the camera, added up again and laid beside the day's real price. */
export function Bill() {
  const { t, cropName, language, toast, refresh, profile } = useApp()
  const own = useOwnCrops()
  const run = useTool()
  const { rows, save, reload } = useKept<Json>('bills')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [typing, setTyping] = useState(false)
  const [picked, setPicked] = useState('')
  const [paper, setPaper] = useState(false)
  const [form, setForm] = useState({ crop: own[0] ?? 'onion', quantity: 10, rate: 1800, commission: 0, loading: 0, paid: '' })
  useEffect(() => { setPicked('') }, [rows.length])
  const bill = rows.find((row) => row.key === picked) ?? rows.at(-1)
  const old = [...new Map(rows.map((row) => [`${row.crop}${row.quantity}${row.day}${row.paid}`, row])).values()].reverse()
  const pick = (key: string) => { setPicked(key); setPaper(false) }
  const read = async (file: Blob) => {
    setOpen(false); setBusy(true)
    try {
      const found = await sendPhoto<Json>('bill/photo', file)
      if (!found.bill) toast(t.bl_notBill)
      else { await reload(); pick(found.key); void speakOnce(found.say.join(' '), language) }
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const check = async () => {
    setBusy(true)
    const cuts = [['commission', form.commission], ['loading', form.loading]].filter(([, amount]) => amount).map(([name, amount]) => ({ name, amount }))
    try {
      const found = await api.post<Json>('/life/bill', { crop: form.crop, quantity: form.quantity, rate: form.rate, paid: form.paid === '' ? null : Number(form.paid), cuts })
      await reload(); void refresh(); pick(found.key); setTyping(false); haptic.success()
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const book = async () => {
    const done = await run('add_money', { kind: 'income', amount: got, category: 'sale', crop: bill!.crop, note: `${bill!.quantity} quintal × ₹${bill!.rate}${bill!.mandi ? `, ${mandi(bill!.mandi)}` : ''}`, day: bill!.day })
    if (!done?.card) return
    const { key, kept_at: _, ...rest } = bill!
    haptic.success(); await save({ ...rest, booked: true } as Json, key)
  }
  // Until the farmer says what came in hand, the page shows what should have come.
  const got: number = bill ? bill.paid ?? bill.due ?? bill.gross - bill.taken : 0
  const flags = bill ? cutsOf(bill) : {}
  const title = !bill ? t.bl_eyebrow : flags.sum ? fmt(t.bl_short, { amount: rupee(flags.sum.amount) }) : flags.unpaid ? fmt(t.bl_should, { amount: rupee(got) }) : flags.rate?.level === 'care' ? fmt(t.bl_low, { amount: rupee(-flags.rate.amount) }) : flags.cuts?.level === 'care' ? fmt(t.bl_manyCuts, { share: flags.cuts.share }) : t.bl_fine
  const said: string[] = bill?.say ?? [title, bill ? `${cropName(bill.crop)}, ${bill.quantity} q × ${rupee(bill.rate)} = ${rupee(bill.gross)}` : '']
  const letter = bill && { form: 'bill_letter', title: 'Request to check a sale bill', to: 'The Secretary, APMC mandi office', date: todayIso(), attach: ['Copy of the sale bill'], missing: [], declare: 'The details given here are from my sale bill. Please check it and tell me the result.',
    fields: ([['Farmer name', profile?.name], ['Phone', profile?.phone], ['Village', [profile?.village, profile?.district].filter(Boolean).join(', ')], ['Mandi', bill.mandi && mandi(bill.mandi)], ['Trader', bill.trader], ['Date of sale', longDay(bill.day, language)], ['Crop', cropName(bill.crop)], ['Weight and rate', `${bill.quantity} quintal × ₹${bill.rate}`], ['Full value', rupee(bill.gross)], ['Cuts shown', rupee(bill.taken)], ['Money received', bill.paid === null ? '' : rupee(bill.paid)], ['Not explained', flags.sum ? rupee(flags.sum.amount) : ''], ['Average price that day', bill.fair ? `${rupee(bill.fair.price)}, ${mandi(bill.fair.name)}` : '']] as [string, string | undefined][]).filter(([, value]) => value).map(([label, value], i) => ({ key: String(i), label, kind: 'text', value: value! })) }
  const most = bill?.fair ? Math.max(bill.rate, bill.fair.price) : 1
  return <LifePage page={t.lf_bill} title={busy ? t.lv_b_reading : title} eyebrow={bill ? fmt(t.bl_line, { crop: cropName(bill.crop), qty: bill.quantity, rate: rupee(bill.rate) }) : t.lv_b_intro}
    main={<><button className="btn" disabled={busy} onClick={() => setOpen(true)}>{busy ? <span className="spinner" /> : <ScanLine size={21} />}{t.lv_b_scan}</button><button className="btn soft" aria-label={t.bl_type} onClick={() => setTyping(true)}><Keyboard size={22} /></button></>}>
    {bill && <>
      <div className="slip" key={bill.key}>
        <header><b>{bill.mandi ? mandi(bill.mandi) : cropName(bill.crop)}</b><small>{longDay(bill.day, language)}</small></header>
        <p><span>{bill.quantity} q × {rupee(bill.rate)}</span><b>{rupee(bill.gross)}</b></p>
        {bill.cuts.map((cut: Json, i: number) => <p key={i} className="cut" style={{ '--i': i + 1 } as React.CSSProperties}><span>{t[`cut_${cut.name}` as 'cut_other']}</span><b>− {rupee(cut.amount)}</b></p>)}
        {flags.sum && <p className="miss" style={{ '--i': bill.cuts.length + 2 } as React.CSSProperties}><span>{t.bl_missing}</span><b>− {rupee(flags.sum.amount)}</b></p>}
        <p className="sum" style={{ '--i': bill.cuts.length + 3 } as React.CSSProperties}><span>{bill.paid === null ? t.bl_expect : t.bl_got}</span><b>{rupee(got)}</b></p>
      </div>
      {bill.fair && <div className="versus"><div><span>{t.bl_yourRate}</span><b>{rupee(bill.rate)}</b><i style={{ '--at': `${(bill.rate / most) * 100}%`, '--tone': bill.rate < bill.fair.price * 0.95 ? 'var(--clay)' : 'var(--sage)' } as React.CSSProperties} /></div><div><span>{t.bl_fair}</span><b>{rupee(bill.fair.price)}</b><i style={{ '--at': `${(bill.fair.price / most) * 100}%` } as React.CSSProperties} /></div><small>{mandi(bill.fair.name)} · {dayText(bill.fair.day, language)}</small></div>}
      <div className="act-row">
        <button disabled={bill.booked || !got} onClick={() => void book()}>{bill.booked ? <Check size={23} /> : <BookPlus size={23} />}{bill.booked ? t.lv_added : t.lv_b_book}</button>
        <button aria-expanded={paper} onClick={() => setPaper(!paper)}><FileText size={23} />{t.lv_b_letter}</button>
        <button onClick={() => void openLink(`https://wa.me/?text=${encodeURIComponent(said.join(' '))}`)}><MessageCircle size={23} />{t.share}</button>
      </div>
      {paper && letter && <><Paper form={letter as never} name={profile?.name ?? ''} />{language !== 'en-IN' && <div className="verdict plain"><div className="grow"><b>{t.bl_letterSays}</b><div>{said.join(' ')}</div></div></div>}</>}
      <p className="tiny">{t.bl_note}</p>
    </>}
    {old.length > 1 && <Section title={t.bl_old}>{old.slice(0, 5).map((row) => <button type="button" className="mandi" key={row.key} onClick={() => pick(row.key)}><span className="grow"><b>{cropName(row.crop)} · {row.quantity} q</b><small>{[row.mandi && mandi(row.mandi), longDay(row.day, language)].filter(Boolean).join(' · ')}</small></span><span className={`pill-tag ${row.level === 'fine' ? '' : 'clay'}`}>{row.lost > 0 ? `− ${rupee(row.lost)}` : t.bl_ok}</span></button>)}</Section>}
    <Sheet open={typing} onClose={() => setTyping(false)} label={t.bl_type}><div className="stack">
      <CropPick value={form.crop} onChange={(crop) => setForm({ ...form, crop })} />
      <Stepper label={t.bl_weight} value={form.quantity} min={0.1} max={5000} onChange={(quantity) => setForm({ ...form, quantity })} />
      <Stepper label={t.bl_rate} value={form.rate} step={10} min={1} max={99999} onChange={(rate) => setForm({ ...form, rate })} />
      <Stepper label={t.bl_commission} value={form.commission} step={50} max={99999} onChange={(commission) => setForm({ ...form, commission })} />
      <Stepper label={t.bl_loading} value={form.loading} step={50} max={99999} onChange={(loading) => setForm({ ...form, loading })} />
      <Field label={t.bl_paid}><input inputMode="numeric" value={form.paid} placeholder={t.bl_notYet} onChange={(event) => setForm({ ...form, paid: event.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>
      <button className="btn block" disabled={busy} onClick={() => void check()}><Scale size={18} />{t.bl_check}</button>
    </div></Sheet>
    {open && <Scanner title={t.lv_b_scan} hint={t.lv_b_hint} want="bill" onClose={() => setOpen(false)} onPhoto={(file) => void read(file)} />}
  </LifePage>
}

/** One truck shared by neighbours: where it goes, how full it is and what each farmer saves. */
export function Truck() {
  const { t, cropName, language, toast, profile } = useApp()
  const own = useOwnCrops()
  const run = useTool()
  const { data, reload } = useData<{ rows: Json[]; vehicles: { name: string; room: number; rate: number }[] }>('/life/trucks')
  const [at, setAt] = useState('')
  const [qty, setQty] = useState(10)
  const [making, setMaking] = useState(false)
  const [plan, setPlan] = useState({ crop: own[0] ?? 'onion', day: addDays(todayIso(), 2) })
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState(-1)
  const [noted, setNoted] = useState('')
  const rows = data?.rows ?? []
  const pool = rows.find((row) => row.id === at) ?? rows[0]
  const mine = pool?.members.find((row: Json) => row.me)
  useEffect(() => { setQty(mine?.qty ?? 10) }, [pool?.id, mine?.qty])
  const act = async (work: () => Promise<unknown>) => { setBusy(true); try { await work(); haptic.success(); await reload() } catch { toast(t.tryAgain) } finally { setBusy(false) } }
  const others: Json[] = pool?.members.filter((row: Json) => !row.me) ?? []
  // The same sums as the server, so the load can be tried before joining.
  const hire = (load: number) => { const car = data!.vehicles.find((row) => row.room >= load) ?? data!.vehicles.at(-1)!; return { ...car, cost: Math.round(Math.max(700, (pool?.km ?? 40) * car.rate) / 10) * 10 } }
  const rest = others.reduce((sum, row) => sum + row.qty, 0)
  const total = rest + qty
  const car = pool && data ? hire(total) : null
  // Each pays by weight and never more than going alone.
  const [alone, part] = car ? [hire(qty).cost, fairPart([...others.map((row) => row.qty), qty], (load) => hire(load).cost)] : [0, 0]
  const before = car && others.length ? hire(rest) : null
  const bigger = before && car && car.name !== before.name && car.cost / total > before.cost / rest
  const load = pool ? [...others, { me: true, name: t.tr_you, qty }] : []
  const changed = !mine || mine.qty !== qty
  const join = (load: number) => api.post(`/life/trucks/${pool!.id}/join`, { qty: load })
  const leave = () => act(async () => { const old = mine!.qty; const again = join; await api.post(`/life/trucks/${pool!.id}/leave`); toast(t.tr_left, () => act(() => again(old))) })
  const invite = () => openLink(`https://wa.me/?text=${encodeURIComponent(fmt(t.lv_t_message, { crop: cropName(pool!.crop), market: mandi(pool!.mandi), day: dayText(pool!.day, language), n: Math.max(0, Math.round((car?.room ?? 40) - total)) }))}`)
  const remind = async () => { const done = await run('add_task', { title: fmt(t.lv_t_task, { crop: cropName(pool!.crop), market: mandi(pool!.mandi) }), day: pool!.day, time: '05:00', crop: pool!.crop }); if (done?.card) { setNoted(pool!.id); haptic.success() } }
  const start = () => act(async () => { const done = await run('share_truck', { crop: plan.crop, quantity: qty, day: plan.day }); if (!done?.card) throw new Error('truck'); setAt(done.card.data.rows[0].id); setMaking(false) })
  return <LifePage page={t.lf_truck} title={pool ? fmt(t.lv_t_going, { crop: cropName(pool.crop), market: mandi(pool.mandi) }) : ''} eyebrow={pool ? dayText(pool.day, language) : data ? t.tr_none : t.tr_eyebrow}
    hud={car && <span className={`hud-pill ${total > car.room ? 'bad' : ''}`}><b>{Math.round(total)} / {car.room}</b><small>{t.tl_q} · {t[`tr_${car.name}` as 'tr_truck']}</small></span>}
    main={!pool ? <button className="btn" onClick={() => setMaking(true)}><Plus size={20} />{t.tr_new}</button> : mine && !changed ? <button className="btn" onClick={() => void invite()}><MessageCircle size={20} />{t.lv_t_invite}</button> : <button className="btn" disabled={busy || total > 100} onClick={() => void act(async () => { const old = mine?.qty; await join(qty); toast(old ? t.tr_changed : t.tr_joined, () => act(() => old ? join(old) : api.post(`/life/trucks/${pool.id}/leave`))) })}>{busy ? <span className="spinner" /> : <Users size={20} />}{mine ? t.tr_change : t.tr_join}</button>}>
    {!data && <Loading rows={3} />}
    {rows.length > 1 && <div className="rail" role="group" aria-label={t.tr_more}>{rows.map((row) => <button type="button" key={row.id} className={`truck-card ${row.id === pool?.id ? 'on' : ''}`} aria-pressed={row.id === pool?.id} onClick={() => { haptic.tap(); setAt(row.id); setWho(-1) }}><b>{cropName(row.crop)}</b><small>{mandi(row.mandi)}</small><span className="load-bar" aria-hidden>{row.members.map((one: Json, i: number) => <i key={i} className={one.me ? 'me' : ''} style={{ width: `${(one.qty / row.room) * 100}%` }} />)}</span><small>{[dayText(row.day, language), row.mine ? t.tr_you : row.away !== null ? fmt(t.kmAway, { km: row.away }) : ''].filter(Boolean).join(' · ')}</small></button>)}</div>}
    {pool && car && <>
      <div className="road"><p>{profile?.village || t.lv_t_home}</p><hr /><em>{pool.km} km</em><p>{mandi(pool.mandi)}</p></div>
      <Slide label={t.tr_load} value={qty} min={1} max={100} show={(value) => `${value} q`} onChange={setQty} />
      <div className="load-bar" role="img" aria-label={`${total} / ${car.room} q`}>{load.map((row, i) => <i key={i} className={row.me ? 'me' : ''} style={{ width: `${(row.qty / Math.max(car.room, total)) * 100}%` }}>{Math.round(row.qty)}</i>)}</div>
      <div className="versus"><div><span>{t.lv_t_alone}</span><b>{rupee(alone)}</b><i style={{ '--at': '100%', '--tone': 'var(--clay)' } as React.CSSProperties} /></div><div><span>{t.lv_t_shared}</span><b>{rupee(part)}</b><i style={{ '--at': `${(part / alone) * 100}%` } as React.CSSProperties} /></div>{alone > part ? <b>{fmt(t.lv_t_save, { amount: rupee(alone - part) })}</b> : <small>{t.lv_t_first}</small>}</div>
      {total > 100 ? <Verdict tone="bad" title={fmt(t.tr_noRoom, { n: Math.max(0, Math.floor(100 - rest)) })} /> : bigger && <Verdict tone="warn" title={fmt(t.tr_bigger, { name: t[`tr_${car.name}` as 'tr_truck'] })} />}
      {others.length > 0 && <Section title={fmt(t.tr_people, { n: others.length })}><ul className="life-crew">{others.map((row, i) => <li key={i} className={who === i ? 'on' : ''}><i data-shade={i % 8} /><span className="grow"><b>{row.name}</b> <Demo on={row.demo} /><small>{[row.village, `${row.qty} q`].filter(Boolean).join(' · ')}</small></span>{row.phone && <a className="icon-btn" href={`tel:${row.phone}`} aria-label={fmt(t.tr_callOne, { name: row.name })}><Phone size={19} /></a>}</li>)}</ul></Section>}
      <div className="act-row">
        <button disabled={noted === pool.id} onClick={() => void remind()}>{noted === pool.id ? <Check size={23} /> : <CalendarPlus size={23} />}{noted === pool.id ? t.lv_added : t.lv_t_remind}</button>
        <button onClick={() => setMaking(true)}><Plus size={23} />{t.tr_new}</button>
        {mine && <button disabled={busy} onClick={() => void leave()}><LogOut size={23} />{t.tr_leave}</button>}
      </div>
    </>}
    <p className="tiny">{t.tr_note} {t.tr_phoneNote}</p>
    <Sheet open={making} onClose={() => setMaking(false)} label={t.tr_new}><div className="stack"><CropPick value={plan.crop} onChange={(crop) => setPlan({ ...plan, crop })} />
      <Slide label={t.tr_load} value={qty} min={1} max={100} show={(value) => `${value} q`} onChange={setQty} />
      <Chips label={t.tr_day} value={plan.day} onChange={(day) => setPlan({ ...plan, day })} options={[1, 2, 3, 5, 7].map((n) => { const day = addDays(todayIso(), n); return [day, dayText(day, language)] as [string, string] })} />
      <button className="btn block" disabled={busy} onClick={() => void start()}><TruckIcon size={18} />{t.tr_open}</button></div></Sheet>
  </LifePage>
}
