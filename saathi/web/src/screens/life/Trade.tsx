import '../../styles/life.css'
import { Check, Handshake, LogOut, Plus, RefreshCw, Scale, Truck as TruckIcon, Users, Volume2, WandSparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Slide, Stepper, Verdict } from '../../components/Kit'
import { Chips, Empty, Field, Loading, Page, ReadAloud, Section, speakOnce } from '../../components/Ui'
import { Scene } from '../../life3d/Scene'
import { api, useData } from '../../lib/api'
import { addDays, dayText, mandi, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Bubble, Demo, sendPhoto, TakePhoto, useTool } from './common'

const TONE = { stop: 'bad', care: 'warn', fine: 'good' } as const
const useOwnCrops = () => { const { profile, home, crops } = useApp(); return [...new Set([...(home?.crops ?? []).map((row) => row.crop), ...(profile?.crops ?? [])])].concat(crops.length ? [] : []) }

function CropPick({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t, crops, cropName } = useApp()
  const own = useOwnCrops()
  return <Field label={t.crop}><select value={value} onChange={(event) => onChange(event.target.value)}>{[...new Set([value, ...own, ...crops.map((row) => row.id)])].filter(Boolean).map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
}

export function Bill() {
  const { t, cropName, language, toast, refresh } = useApp()
  const own = useOwnCrops()
  const { data, reload } = useData<Json[]>('/kept/bills')
  const [busy, setBusy] = useState(false)
  const [typing, setTyping] = useState(false)
  const [picked, setPicked] = useState('')
  const [form, setForm] = useState({ crop: own[0] ?? 'onion', quantity: 10, rate: 1800, commission: 0, loading: 0, paid: 0 })
  const rows = data ?? []
  const bill = rows.find((row) => row.key === picked) ?? rows.at(-1)
  const read = async (file: File) => {
    setBusy(true)
    try {
      const found = await sendPhoto<Json>('bill/photo', file)
      if (!found.bill) toast(t.bl_notBill)
      else { await reload(); setPicked(found.key); void speakOnce(found.say.join(' '), language) }
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const check = async () => {
    setBusy(true)
    const cuts = [['commission', form.commission], ['loading', form.loading]].filter(([, amount]) => amount).map(([name, amount]) => ({ name, amount }))
    try {
      const found = await api.post<Json>('/life/bill', { crop: form.crop, quantity: form.quantity, rate: form.rate, paid: form.paid || null, cuts })
      await reload(); void refresh(); setPicked(found.key); setTyping(false); haptic.success()
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const live = typing ? { gross: form.quantity * form.rate, taken: form.commission + form.loading, paid: form.paid || form.quantity * form.rate - form.commission - form.loading } : bill ?? { gross: 0 }
  const scene = useMemo(() => ({ gross: live.gross, taken: live.taken, paid: live.paid }), [live.gross, live.taken, live.paid])
  return <Page title={t.lf_bill} eyebrow={t.bl_eyebrow}>
    <Scene name="bill" state={scene} label={t.lf_bill} height={290} />
    <TakePhoto busy={busy} label={t.bl_photo} onPhoto={(file) => void read(file)} />
    <button className="link" onClick={() => setTyping(!typing)}>{typing ? t.close : t.bl_type}</button>
    {typing && <div className="card">
      <CropPick value={form.crop} onChange={(crop) => setForm({ ...form, crop })} />
      <Stepper label={t.bl_weight} value={form.quantity} min={0.1} max={5000} onChange={(quantity) => setForm({ ...form, quantity })} />
      <Stepper label={t.bl_rate} value={form.rate} step={10} min={1} max={99999} onChange={(rate) => setForm({ ...form, rate })} />
      <Stepper label={t.bl_commission} value={form.commission} step={50} max={99999} onChange={(commission) => setForm({ ...form, commission })} />
      <Stepper label={t.bl_loading} value={form.loading} step={50} max={99999} onChange={(loading) => setForm({ ...form, loading })} />
      <Stepper label={t.bl_paid} value={form.paid} step={100} max={9999999} onChange={(paid) => setForm({ ...form, paid })} />
      <button className="btn block" disabled={busy} onClick={() => void check()}><Scale size={18} />{t.bl_check}</button>
    </div>}
    {!typing && bill && <BillResult bill={bill} />}
    {rows.length > 1 && <Section title={t.bl_old}>{[...rows].reverse().map((row) => <button type="button" className="mandi" key={row.key} onClick={() => { setPicked(row.key); setTyping(false) }}>
      <span className="grow"><b>{cropName(row.crop)} · {row.quantity} q</b><small>{[row.mandi && mandi(row.mandi), dayText(row.day, language)].filter(Boolean).join(' · ')}</small></span><span className={`pill-tag ${row.level === 'fine' ? '' : 'clay'}`}>{row.lost > 0 ? `− ${rupee(row.lost)}` : t.bl_ok}</span></button>)}</Section>}
  </Page>
}

export function BillResult({ bill }: { bill: Json }) {
  const { t, cropName, language } = useApp()
  const flags = Object.fromEntries(bill.flags.map((row: Json) => [row.kind, row])) as Record<string, Json>
  const title = flags.sum ? fmt(t.bl_short, { amount: rupee(flags.sum.amount) }) : flags.rate?.level === 'care' ? fmt(t.bl_low, { amount: rupee(-flags.rate.amount) }) : flags.cuts?.level === 'care' ? fmt(t.bl_manyCuts, { share: flags.cuts.share }) : t.bl_fine
  return <>
    <Verdict tone={TONE[bill.level as 'fine']} title={title}>{fmt(t.bl_line, { crop: cropName(bill.crop), qty: bill.quantity, rate: rupee(bill.rate) })}</Verdict>
    <div className="life-slip">
      <p><span>{bill.quantity} q × {rupee(bill.rate)}</span><b>{rupee(bill.gross)}</b></p>
      {bill.cuts.map((cut: Json, i: number) => <p key={i} className="cut"><span>{t[`cut_${cut.name}` as 'cut_other']}{cut.label ? ` · ${cut.label}` : ''}</span><b>− {rupee(cut.amount)}</b></p>)}
      {flags.sum && <p className="miss"><span>{t.bl_missing}</span><b>− {rupee(flags.sum.amount)}</b></p>}
      <p className="sum"><span>{t.bl_got}</span><b>{rupee(bill.paid)}</b></p>
    </div>
    {bill.fair && <div className="figures"><div className="figure"><b>{rupee(bill.rate)}</b><small>{t.bl_yourRate}</small></div><div className="figure"><b>{rupee(bill.fair.price)}</b><small>{mandi(bill.fair.name)} · {dayText(bill.fair.day, language)}</small></div></div>}
    <p className="tiny">{t.bl_note}</p>
  </>
}

export function Haggle() {
  const { t, place, cropName, language, toast } = useApp()
  const own = useOwnCrops()
  const { data, reload } = useData<{ game: Json | null }>('/life/haggle')
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(0)
  const [crop, setCrop] = useState(place.crop ?? own[0] ?? 'onion')
  const game = data?.game
  const play = async (body: Json) => {
    if (busy) return
    setBusy(true); haptic.tap()
    try { const { game: next } = await api.post<{ game: Json }>('/life/haggle', body); await reload(); setAsked(0); void speakOnce(next.line ?? next.log.at(-1).text, language) } catch { toast(t.hg_noPrice) } finally { setBusy(false) }
  }
  const ask = asked || Math.round((game?.offer ?? 1000) * 1.12 / 10) * 10
  const scene = useMemo(() => game ?? {}, [game])
  const line = game?.log?.filter((row: Json) => row.who === 'trader').at(-1)?.text
  return <Page title={t.lf_haggle} eyebrow={t.hg_eyebrow} className="haggle">
    <Scene name="trader" state={scene} label={t.lf_haggle} height={330} />
    {line && <div className="row life-said"><Bubble>{line}</Bubble><button className="icon-btn soft" aria-label={t.readAloud} onClick={() => void speakOnce(line, language)}><Volume2 size={18} /></button></div>}
    {game && !game.done && <>
      <div className="life-mood" role="meter" aria-label={t.hg_mood} aria-valuenow={game.mood}><span>{t.hg_mood}</span><i><b style={{ width: `${game.mood}%` }} /></i></div>
      <Slide label={t.hg_ask} value={ask} min={Math.round(game.offer / 10) * 10} max={Math.round(game.fair * 1.35 / 10) * 10} step={10} show={(value) => `${rupee(value)} / q`} onChange={setAsked} />
      <div className="row"><button className="btn grow" disabled={busy} onClick={() => void play({ price: ask })}>{fmt(t.hg_say, { price: rupee(ask) })}</button><button className="btn soft" disabled={busy} onClick={() => void play({ accept: true })}><Handshake size={18} />{t.hg_accept}</button></div>
      <p className="small">{t.hg_why}</p>
      <div className="chips">{(['quality', 'other_mandi', 'wait', 'bulk'] as const).map((why) => <button key={why} className={`chip sm ${game.used.includes(why) ? 'on' : ''}`} disabled={busy || game.used.includes(why)} onClick={() => void play({ price: ask, reason: why })}>{game.used.includes(why) && <Check size={13} />}{t[`hg_r_${why}`]}</button>)}</div>
    </>}
    {game?.done && <Verdict tone={game.done === 'deal' && game.score > 55 ? 'good' : 'warn'} title={game.done === 'deal' ? fmt(t.hg_dealAt, { price: rupee(game.deal), score: game.score }) : t.hg_gone}>{fmt(t.hg_truth, { fair: rupee(game.fair), top: rupee(game.top), market: mandi(game.market) })}{game.best > 0 && <><br />{fmt(t.hg_best, { n: game.best })}</>}</Verdict>}
    {(!game || game.done) && <div className="card"><CropPick value={crop} onChange={setCrop} /><button className="btn block" disabled={busy} onClick={() => void play({ crop, fresh: true })}><WandSparkles size={18} />{game ? t.hg_again : t.hg_start}</button></div>}
    {game && !game.done && <button className="link" onClick={() => void play({ crop: game.crop, fresh: true })}><RefreshCw size={14} /> {t.hg_restart}</button>}
    <p className="tiny">{game ? fmt(t.hg_note, { crop: cropName(game.crop), market: mandi(game.market), day: dayText(game.day, language) }) : t.hg_intro}</p>
  </Page>
}

export function Truck() {
  const { t, cropName, language } = useApp()
  const own = useOwnCrops()
  const run = useTool()
  const { data, reload } = useData<{ rows: Json[] }>('/life/trucks')
  const [at, setAt] = useState('')
  const [qty, setQty] = useState(10)
  const [making, setMaking] = useState(false)
  const [plan, setPlan] = useState({ crop: own[0] ?? 'onion', day: addDays(todayIso(), 2) })
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState(-1)
  const { toast } = useApp()
  const rows = data?.rows ?? []
  const pool = rows.find((row) => row.id === at) ?? rows[0]
  const mine = pool?.members.find((row: Json) => row.me)
  useEffect(() => { if (mine) setQty(mine.qty) }, [pool?.id, mine?.qty])
  const act = async (work: () => Promise<unknown>) => { setBusy(true); try { await work(); haptic.success(); await reload() } catch { toast(t.tryAgain) } finally { setBusy(false) } }
  const scene = useMemo(() => pool ? { members: making ? [{ qty }] : pool.members, room: making ? 40 : pool.room } : { members: making ? [{ qty }] : [], room: 40 }, [pool, making, qty])
  return <Page title={t.lf_truck} eyebrow={t.tr_eyebrow}>
    <Scene name="truck" state={scene} label={t.lf_truck} onPick={(id) => setWho(Number(id))} height={300} />
    {!data && <Loading rows={3} />}
    {pool && !making && <>
      <div className="life-route"><b>{cropName(pool.crop)}</b><span>{mandi(pool.mandi)} · {pool.km} km</span><span>{dayText(pool.day, language)}</span></div>
      <div className="figures"><div className="figure"><b>{pool.total} / {pool.room} q</b><small>{t[`tr_${pool.vehicle}` as 'tr_truck']}</small></div><div className="figure"><b>{rupee(pool.cost)}</b><small>{t.tr_cost}</small></div><div className="figure up"><b>{rupee(pool.saved)}</b><small>{t.tr_saved}</small></div></div>
      <ul className="life-crew">{pool.members.map((row: Json, i: number) => <li key={i} className={`${row.me ? 'me' : ''} ${who === i ? 'on' : ''}`}><i data-shade={i % 8} /><span className="grow"><b>{row.me ? t.tr_you : row.name}</b> <Demo on={row.demo} /><small>{[row.village, `${row.qty} q`].filter(Boolean).join(' · ')}</small></span><span className="mandi-price"><b>{rupee(row.part)}</b>{row.saved > 0 && <small>{fmt(t.tr_less, { amount: rupee(row.saved) })}</small>}</span></li>)}</ul>
      <Slide label={t.tr_load} value={qty} min={1} max={100} show={(value) => `${value} q`} onChange={setQty} />
      <div className="row"><button className="btn grow" disabled={busy} onClick={() => void act(() => api.post(`/life/trucks/${pool.id}/join`, { qty }))}><Users size={18} />{mine ? t.tr_change : t.tr_join}</button>{mine && <button className="btn soft" disabled={busy} onClick={() => void act(() => api.post(`/life/trucks/${pool.id}/leave`))}><LogOut size={18} />{t.tr_leave}</button>}</div>
      <p className="tiny">{t.tr_note}</p>
    </>}
    {data && !rows.length && !making && <Empty art="truck" text={t.tr_none} />}
    {making ? <div className="card"><CropPick value={plan.crop} onChange={(crop) => setPlan({ ...plan, crop })} />
      <Slide label={t.tr_load} value={qty} min={1} max={100} show={(value) => `${value} q`} onChange={setQty} />
      <Chips label={t.tr_day} value={plan.day} onChange={(day) => setPlan({ ...plan, day })} options={[1, 2, 3, 5, 7].map((n) => { const day = addDays(todayIso(), n); return [day, dayText(day, language)] as [string, string] })} />
      <div className="row"><button className="btn grow" disabled={busy} onClick={() => void act(async () => { const done = await run('share_truck', { crop: plan.crop, quantity: qty, day: plan.day }); if (!done?.card) throw new Error('truck'); setAt(done.card.data.rows[0].id); setMaking(false) })}><TruckIcon size={18} />{t.tr_open}</button><button className="btn soft" onClick={() => setMaking(false)}>{t.close}</button></div></div>
      : <button className="btn soft block" onClick={() => setMaking(true)}><Plus size={18} />{t.tr_new}</button>}
    {rows.length > 1 && <Section title={t.tr_more}>{rows.map((row) => <button type="button" key={row.id} className={`mandi ${row.id === pool?.id ? 'best' : ''}`} aria-pressed={row.id === pool?.id} onClick={() => { setAt(row.id); setMaking(false); setWho(-1) }}><span className="grow"><b>{cropName(row.crop)} · {mandi(row.mandi)}</b><small>{[dayText(row.day, language), fmt(t.tr_people, { n: row.members.length }), row.away !== null ? fmt(t.kmAway, { km: row.away }) : ''].filter(Boolean).join(' · ')}</small></span><span className="life-fill"><i style={{ height: `${row.fill * 100}%` }} /></span></button>)}</Section>}
    {pool && <ReadAloud text={fmt(t.tr_read, { crop: cropName(pool.crop), market: mandi(pool.mandi), n: pool.members.length })} />}
  </Page>
}
