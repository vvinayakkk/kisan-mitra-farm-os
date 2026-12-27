import { ChevronRight, Download, Languages, LogOut, Package, Sprout, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { FarmCard } from '../components/Cards'
import { LanguageOptions } from '../components/LanguageOptions'
import { FriendOptions } from '../components/FriendOptions'
import { Orb, OrbBadge } from '../components/Orb'
import { Sheet } from '../components/Sheet'
import { Empty, Field, Page, Section } from '../components/Ui'
import { api, useData } from '../lib/api'
import { cropArt } from '../lib/art'
import { mandi, rupee } from '../lib/format'
import { saveRecords } from '../lib/files'
import type { Card, Json, Profile as Person } from '../lib/types'
import { APP_VERSION } from '../lib/version'
import { fmt, useApp } from '../state'
import { CropSelect } from './Farm'

export function Alerts() {
  const { t, home, cropName, refresh, toast, crops } = useApp()
  const [crop, setCrop] = useState(home?.profile.crops?.[0] ?? 'onion')
  const [price, setPrice] = useState('')
  const [direction, setDirection] = useState('above')
  return <Page title={t.alertsTitle}>
    {(home?.hits ?? []).map((hit, i) => <div className="warn good" key={i}><Glyph of={cropArt(hit.alert?.crop ?? hit.crop)} /><span><b>{cropName(hit.alert?.crop ?? hit.crop)} {rupee(hit.quote.modal)}</b><small>{mandi(hit.quote.name)} · {t.alertHit}</small></span></div>)}
    <div className="card stack"><b>{t.setAlert}</b><CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />
      <div className="two"><Field label={t.when}><select value={direction} onChange={(event) => setDirection(event.target.value)}><option value="above">{t.goesAbove}</option><option value="below">{t.goesBelow}</option></select></Field><Field label={t.pricePerQuintal}><input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/\D/g, ''))} /></Field></div>
      <button className="btn block" disabled={!crop || !Number(price)} onClick={() => void api.tool('price_alert', { crop, price: Number(price), direction }).then(async () => { await refresh(); setPrice(''); toast(t.alertSaved) }).catch(() => toast(t.tryAgain))}>{t.setAlert}</button></div>
    <Section title={t.yourAlerts}>{home?.alerts.length ? home.alerts.map((row) => <div className="mandi" key={row.id}><Glyph of={cropArt(row.crop)} size={34} /><span className="grow"><b>{cropName(row.crop)}</b><small>{row.direction === 'above' ? t.goesAbove : t.goesBelow} {rupee(row.price)}</small></span><button className="icon-btn" aria-label={t.remove} onClick={() => void api.del(`/alerts/${row.id}`).then(refresh).catch(() => toast(t.tryAgain))}><Trash2 size={17} /></button></div>) : <Empty art={'bell'} text={t.noAlerts} />}</Section>
  </Page>
}

const TOOLS = [['fertiliser_dose', 'flask'], ['loan_cost', 'bank'], ['units', 'compass'], ['water_need', 'water'], ['profit', 'scale']] as const
const AREA: Record<string, number> = { acre: 1, hectare: 2.47105, guntha: 0.025, bigha_up: 0.625, bigha_wb: 0.33, cent: 0.01, 'square metre': 0.000247105 }

export function Tools() {
  const { t, home, crops, toast, cropName } = useApp()
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>('fertiliser_dose')
  const [crop, setCrop] = useState(home?.crops[0]?.crop ?? home?.profile.crops?.[0] ?? 'wheat')
  const [acres, setAcres] = useState(String(home?.profile.land_acres ?? 1))
  const [loan, setLoan] = useState({ amount: '100000', rate: '7', months: '12' })
  const [area, setArea] = useState({ value: '1', unit: 'acre' })
  const [card, setCard] = useState<Card | null>(null)
  const info = crops.find((item) => item.id === crop)
  const [sale, setSale] = useState('')
  const run = async (name: string, input: Json) => { setCard(null); await api.tool(name, input).then((reply) => setCard(reply.card)).catch(() => toast(t.tryAgain)) }
  const middle = info ? (info.yield_q_acre[0] + info.yield_q_acre[1]) / 2 : 0
  const gain = info ? (Number(sale) * middle - info.cost_acre) * Number(acres) : 0
  return <Page title={t.toolsTitle}>
    <div className="tool-tabs">{TOOLS.map(([name, image]) => <button key={name} className={tool === name ? 'on' : ''} aria-pressed={tool === name} onClick={() => { setTool(name); setCard(null) }}><Glyph of={image} /><small>{t[`tool_${name}`]}</small></button>)}</div>
    <div className="card stack">
      {['fertiliser_dose', 'water_need', 'profit'].includes(tool) && <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />}
      {['fertiliser_dose', 'profit'].includes(tool) && <Field label={t.landAcres}><input inputMode="decimal" value={acres} onChange={(event) => setAcres(event.target.value.replace(/[^\d.]/g, ''))} /></Field>}
      {tool === 'loan_cost' && <><Field label={t.loanAmount}><input inputMode="numeric" value={loan.amount} onChange={(event) => setLoan({ ...loan, amount: event.target.value.replace(/\D/g, '') })} /></Field><div className="two"><Field label={t.yearlyRate}><input inputMode="decimal" value={loan.rate} onChange={(event) => setLoan({ ...loan, rate: event.target.value.replace(/[^\d.]/g, '') })} /></Field><Field label={t.monthsLabel}><input inputMode="numeric" value={loan.months} onChange={(event) => setLoan({ ...loan, months: event.target.value.replace(/\D/g, '') })} /></Field></div></>}
      {tool === 'units' && <><div className="two"><Field label={t.landSize}><input inputMode="decimal" value={area.value} onChange={(event) => setArea({ ...area, value: event.target.value.replace(/[^\d.]/g, '') })} /></Field><Field label={t.unit}><select value={area.unit} onChange={(event) => setArea({ ...area, unit: event.target.value })}>{Object.keys(AREA).map((unit) => <option key={unit} value={unit}>{t[`unit_${unit.replace(' ', '_')}` as 'unit_acre']}</option>)}</select></Field></div>
        <div className="units">{Object.entries(AREA).filter(([unit]) => unit !== area.unit).map(([unit, size]) => <div key={unit}><b>{((Number(area.value) * AREA[area.unit]) / size).toLocaleString('en-IN', { maximumFractionDigits: 3 })}</b><small>{t[`unit_${unit.replace(' ', '_')}` as 'unit_acre']}</small></div>)}</div><p className="tiny">{t.bighaNote}</p></>}
      {tool === 'profit' && info && <><Field label={t.pricePerQuintal}><input inputMode="numeric" value={sale} onChange={(event) => setSale(event.target.value.replace(/\D/g, ''))} /></Field>
        <div className="figures"><div className="figure"><b>{(middle * Number(acres)).toFixed(0)} q</b><small>{t.yieldLikely}</small></div><div className="figure"><b>{rupee(info.cost_acre * Number(acres))}</b><small>{t.expense}</small></div><div className={`figure ${gain < 0 ? 'down' : 'up'}`}><b>{Number(sale) ? rupee(gain) : '—'}</b><small>{t.profit}</small></div></div><p className="small">{fmt(t.breakEven, { crop: cropName(crop), price: rupee(info.cost_acre / middle) })}</p><p className="tiny">{t.growCaution}</p></>}
      {!['units', 'profit'].includes(tool) && <button className="btn block" onClick={() => void run(tool, tool === 'loan_cost' ? { amount: Number(loan.amount), rate: Number(loan.rate), months: Number(loan.months) } : tool === 'fertiliser_dose' ? { crop, acres: Number(acres) || 1 } : { crop })}>{t.workOut}</button>}
    </div>
    {card && <FarmCard card={card} />}
  </Page>
}

export function Profile() {
  const { place, t, profile, setProfile, friend, setFriend, foundFriends, language, setLanguage, signOut, toast, refresh, crops, cropName } = useApp()
  const [edit, setEdit] = useState<'about' | 'language' | 'friend' | 'crops' | null>(null)
  useEffect(() => { if (place.view === 'friend' && foundFriends) setEdit('friend') }, [place, foundFriends])
  const taps = useRef<number[]>([])
  const knock = () => {
    taps.current = [...taps.current.filter((at) => Date.now() - at < 3000), Date.now()]
    if (taps.current.length < 5) return
    taps.current = []
    setFriend(friend)
    setEdit('friend')
  }
  const [form, setForm] = useState<Partial<Person>>({})
  const { data: history } = useData<Card[]>('/cards')
  const names = useApp().config?.languages.find((item) => item.code === language)?.native
  const save = async (body: Partial<Person>) => { await api.patchMe(body).then((next) => { setProfile(next); void refresh(); setEdit(null) }).catch(() => toast(t.tryAgain)) }
  const text = (key: 'name' | 'village' | 'district' | 'state' | 'irrigation' | 'livestock' | 'equipment', label: string) => <Field label={label}><input value={String(form[key] ?? '')} onChange={(event) => setForm({ ...form, [key]: event.target.value })} maxLength={80} /></Field>
  const own = profile?.crops ?? []
  return <Page eyebrow={t.profile} title={profile?.name || t.farmerFriend}>
    <div className="person"><span onClick={knock}><OrbBadge size={56} /></span><span className="grow"><b>{profile?.phone ?? profile?.username}</b><small>{[profile?.village, profile?.district].filter(Boolean).join(', ')}</small></span><button className="btn soft sm" onClick={() => { setForm(profile ?? {}); setEdit('about') }}>{t.edit}</button></div>
    <div className="menu" style={{ marginTop: 16 }}>
      <button onClick={() => setEdit('language')}><span className="glyph-sm"><Languages size={18} /></span><span className="grow"><b>{t.language}</b><small>{names}</small></span><ChevronRight size={17} /></button>
      {foundFriends && <button onClick={() => setEdit('friend')}><span className="glyph-sm"><Orb size={24} still label="" /></span><span className="grow"><b>{t.friendTitle}</b><small>{t[`friend_${friend}`]}</small></span><ChevronRight size={17} /></button>}
      <button onClick={() => setEdit('crops')}><span className="glyph-sm"><Sprout size={18} /></span><span className="grow"><b>{t.cropsIGrow}</b><small>{own.map(cropName).join(', ') || t.cropsTitle}</small></span><ChevronRight size={17} /></button>
      <button onClick={() => void saveRecords().catch(() => toast(t.tryAgain))}><span className="glyph-sm"><Package size={18} /></span><span className="grow"><b>{t.myData}</b><small>{t.myDataNote}</small></span><Download size={17} /></button>
    </div>
    {(profile?.memory?.length ?? 0) > 0 && <Section title={t.remembers}><ul className="ticks plain">{profile!.memory!.map((line) => <li key={line}>{line}</li>)}</ul></Section>}
    {history && history.length > 0 && <Section title={t.oldCards}><div className="stack">{history.slice(0, 12).map((card) => <FarmCard key={card.id} card={card} />)}</div></Section>}
    <div className="stack" style={{ marginTop: 26 }}><button className="btn soft block" onClick={signOut}><LogOut size={17} />{t.signOut}</button><button className="btn ghost block danger" onClick={() => { if (window.confirm(t.eraseAsk)) void api.del('/me').then(signOut).catch(() => toast(t.tryAgain)) }}>{t.erase}</button><p className="tiny" style={{ textAlign: 'center' }}>{t.privacyLine}<br />Kisan Mitra {APP_VERSION}</p></div>
    <Sheet open={edit === 'about'} onClose={() => setEdit(null)} label={t.profile}><h2 className="subtitle">{t.profile}</h2><div className="stack" style={{ marginTop: 12 }}>{text('name', t.yourName)}{text('village', t.village)}<div className="two">{text('district', t.district)}{text('state', t.state)}</div><Field label={t.landAcres}><input inputMode="decimal" value={form.land_acres ?? ''} onChange={(event) => setForm({ ...form, land_acres: Number(event.target.value.replace(/[^\d.]/g, '')) || undefined })} /></Field>{text('irrigation', t.irrigation)}{text('livestock', t.livestock)}{text('equipment', t.equipment)}
      <button className="btn block" onClick={() => void save(Object.fromEntries((['name', 'village', 'district', 'state', 'land_acres', 'irrigation', 'livestock', 'equipment'] as const).filter((key) => form[key] !== undefined && form[key] !== null).map((key) => [key, form[key]])))}>{t.save}</button></div></Sheet>
    <Sheet open={edit === 'language'} onClose={() => setEdit(null)} label={t.language}><h2 className="subtitle" style={{ marginBottom: 12 }}>{t.langTitle}</h2><LanguageOptions selected={language} onSelect={setLanguage} /></Sheet>
    <Sheet open={edit === 'friend'} onClose={() => setEdit(null)} label={t.friendTitle}><h2 className="subtitle">{t.friendTitle}</h2><p className="body" style={{ margin: '4px 0 14px' }}>{t.friendNote}</p><FriendOptions /></Sheet>
    <Sheet open={edit === 'crops'} onClose={() => setEdit(null)} label={t.cropsIGrow}><h2 className="subtitle">{t.cropsIGrow}</h2><div className="crop-pick">{crops.map((crop) => { const on = own.includes(crop.id); return <button key={crop.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => void api.patchMe({ crops: on ? own.filter((id) => id !== crop.id) : [...own, crop.id] }).then(setProfile).catch(() => toast(t.tryAgain))}><Glyph of={cropArt(crop.id)} /><span>{cropName(crop.id)}</span></button> })}</div></Sheet>
  </Page>
}
