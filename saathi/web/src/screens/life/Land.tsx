import '../../styles/life.css'
import { BadgeCheck, Bug, Droplets, Flag, Leaf, Phone, Play, ScanLine, Sparkles, Sprout, SunMedium, Trash2, Undo2, Wrench, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Farm3D, plotOf } from '../../components/Farm3D'
import { Slide, Stepper, Tabs, useKept, Verdict } from '../../components/Kit'
import { Paper } from '../../components/Paper'
import { Care } from '../../components/ScanView'
import { Chips, Empty, Field, Loading, Page, ReadAloud, Section, Source, speakOnce } from '../../components/Ui'
import { Scene } from '../../life3d/Scene'
import { api, useData } from '../../lib/api'
import { dayText, hourOf, monthShort, rupee } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink, whereAmI } from '../../lib/native'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Demo, KeptPhoto, sendPhoto, TakePhoto, useTool } from './common'

const TONE = { stop: 'bad', care: 'warn', fine: 'good' } as const
const CAUSES = ['hail', 'flood', 'cloudburst', 'animals', 'lightning_fire', 'landslide', 'cut_rain', 'cut_storm'] as const
const AGO: [string, number][] = [['0', 1], ['6', 6], ['24', 24], ['48', 48]]

export function Claim() {
  const { t, cropName, home, profile, crops, language, toast } = useApp()
  const run = useTool()
  const { data, reload } = useData<{ rows: Json[]; shots: string[]; source: Json }>('/life/claims')
  const kept = useKept<Json>('claims')
  const [making, setMaking] = useState(false)
  const own = [...new Set([...(home?.crops ?? []).map((row) => row.crop), ...(profile?.crops ?? [])])]
  const [form, setForm] = useState<{ crop: string; cause: string; share: number; acres: number; ago: string }>({ crop: own[0] ?? 'wheat', cause: 'hail', share: 60, acres: home?.crops[0]?.acres ?? 1, ago: '0' })
  const [busy, setBusy] = useState('')
  const [paper, setPaper] = useState(false)
  const row = data?.rows[0]
  const show = making || !row
  const scene = useMemo(() => show ? { ...form, left: 72 - AGO.find(([key]) => key === form.ago)![1] } : { crop: row!.crop, cause: row!.cause, share: row!.share, left: Math.max(0, row!.left), status: row!.status }, [show, form, row])
  const both = async () => { await Promise.all([reload(), api.get('/kept/claims')]) }
  const change = async (value: Json) => { const { key, kept_at: _, ends: __, left: ___, value: ____, ...rest } = row!; await kept.save({ ...rest, ...value } as Json, key); await reload() }
  const start = async () => {
    setBusy('start')
    const done = await run('report_loss', { crop: form.crop, cause: form.cause, share: form.share, acres: form.acres, hours_ago: AGO.find(([key]) => key === form.ago)![1] })
    if (done?.card) { await both(); setMaking(false); void speakOnce(done.card.data.say.join(' '), language) }
    setBusy('')
  }
  const photo = async (shot: string, file: File) => {
    setBusy(shot)
    try {
      const here = await whereAmI()
      const saved = await sendPhoto<Json>('photos', file, { about: 'claim', ...(here ? { lat: String(here.lat), lon: String(here.lon) } : {}) }, true)
      await change({ photos: { ...row!.photos, [shot]: saved } })
      haptic.success()
    } catch { toast(t.tryAgain) } finally { setBusy('') }
  }
  const report = useMemo(() => row && { form: 'loss_report', title: 'Crop loss report', to: 'Crop insurance company / Bank / Agriculture office', date: row.at.slice(0, 10), attach: ['Photos of the damage', 'Land record', 'Bank passbook', 'Insurance receipt'], url: 'https://pmfby.gov.in/', missing: [], declare: 'The details given here are true. Please inspect my field and settle my claim.',
    fields: [['Farmer name', profile?.name], ['Phone', profile?.phone], ['Village', [profile?.village, profile?.district, profile?.state].filter(Boolean).join(', ')], ['Crop', cropName(row.crop)], ['Cause of loss', t[`ls_${row.cause}` as 'ls_hail']], ['Date and time of loss', `${dayText(row.at.slice(0, 10), language)}, ${hourOf(row.at, language)}`], ['Area affected in acres', String(row.acres)], ['Crop lost', `${row.share}%`], ['Photos taken', Object.values(row.photos as Record<string, Json>).map((p) => p.lat ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : p.at.slice(0, 16)).join(' · ')]].map(([label, value], i) => ({ key: String(i), label: label!, kind: 'text', value: value ?? '' })) }, [row, profile, language, t, cropName])
  return <Page title={t.lf_claim} eyebrow={t.ls_eyebrow}>
    <Scene name="loss" state={scene} label={t.lf_claim} height={310} />
    {!data && <Loading rows={3} />}
    {data && show && <div className="card">
      <Chips label={t.ls_what} value={form.cause} onChange={(cause) => setForm({ ...form, cause })} options={CAUSES.map((cause) => [cause, t[`ls_${cause}`]])} />
      <Field label={t.crop}><select value={form.crop} onChange={(event) => setForm({ ...form, crop: event.target.value })}>{[...new Set([...own, ...crops.map((c) => c.id)])].map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
      <Slide label={t.ls_share} value={form.share} min={5} max={100} step={5} show={(value) => `${value}%`} onChange={(share) => setForm({ ...form, share })} />
      <Stepper label={t.ls_acres} value={form.acres} step={0.5} min={0.1} max={200} onChange={(acres) => setForm({ ...form, acres })} />
      <p className="small">{t.ls_when}</p>
      <Chips label={t.ls_when} value={form.ago} onChange={(ago) => setForm({ ...form, ago })} options={AGO.map(([key, n]) => [key, key === '0' ? t.ls_now : fmt(t.ls_ago, { n })])} />
      <div className="row"><button className="btn grow" disabled={Boolean(busy)} onClick={() => void start()}>{busy ? <span className="spinner" /> : t.ls_start}</button>{row && <button className="btn soft" onClick={() => setMaking(false)}>{t.close}</button>}</div>
    </div>}
    {row && !show && <>
      <Verdict tone={row.status === 'sent' ? 'good' : row.left > 24 ? 'warn' : 'bad'} title={row.status === 'sent' ? t.ls_sent : row.left > 0 ? fmt(t.ls_left, { h: Math.floor(row.left) }) : t.ls_over}>{fmt(t.ls_line, { crop: cropName(row.crop), cause: t[`ls_${row.cause}` as 'ls_hail'], share: row.share })}{row.value ? ` · ${fmt(t.ls_value, { amount: rupee(row.value) })}` : ''}</Verdict>
      <Section title={fmt(t.ls_photos, { n: Object.keys(row.photos).length })}><div className="life-shots">{data!.shots.map((shot) => <Shot key={shot} name={t[`ls_s_${shot}` as 'ls_s_wide']} photo={row.photos[shot]} busy={busy === shot} onPhoto={(file) => void photo(shot, file)} />)}</div></Section>
      <div className="stack">
        <a className="btn block" href="tel:14447"><Phone size={18} />{t.ls_call}</a>
        <button className="btn soft block" onClick={() => void openLink('https://pmfby.gov.in/')}>{t.ls_app}</button>
        <button className="btn soft block" onClick={() => setPaper(!paper)}>{t.ls_paper}</button>
        <button className={`btn block ${row.status === 'sent' ? 'soft' : 'ghost'}`} onClick={() => void change({ status: row.status === 'sent' ? 'open' : 'sent' })}>{row.status === 'sent' ? <Undo2 size={18} /> : <BadgeCheck size={18} />}{row.status === 'sent' ? t.ls_notSent : t.ls_mark}</button>
      </div>
      {paper && report && <Paper form={report} name={profile?.name ?? ''} />}
      <div className="row"><button className="link" onClick={() => setMaking(true)}>{t.ls_another}</button><span className="grow" /><button className="link" onClick={() => void kept.drop(row.key).then(reload)}><Trash2 size={14} /> {t.ls_remove}</button></div>
    </>}
    <p className="tiny">{t.ls_note}</p>{data && <Source name={data.source.name} url={data.source.url} />}
  </Page>
}

function Shot({ name, photo, busy, onPhoto }: { name: string; photo?: Json; busy: boolean; onPhoto: (file: File) => void }) {
  const { language } = useApp()
  const input = useRef<HTMLInputElement>(null)
  return <button type="button" className={`life-shot ${photo ? 'on' : ''}`} onClick={() => input.current?.click()}>
    <input ref={input} type="file" accept="image/*" capture="environment" hidden onClick={(event) => event.stopPropagation()} onChange={(event) => { const file = event.target.files?.[0]; if (file) onPhoto(file); event.target.value = '' }} />
    {photo ? <KeptPhoto id={photo.id} alt={name} /> : busy ? <span className="spinner" /> : <ScanLine size={24} />}
    <span>{name}</span>{photo && <small>{hourOf(photo.at, language)}{photo.lat ? ` · ${photo.lat.toFixed(3)}, ${photo.lon.toFixed(3)}` : ''}</small>}
  </button>
}

export function Label() {
  const { t, tr, language, toast, cropName, refresh } = useApp()
  const run = useTool()
  const { data, reload } = useData<Json[]>('/kept/labels')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Json | null>(null)
  const [name, setName] = useState('')
  const label = found ?? (data ?? []).at(-1) ?? null
  const read = async (file: File) => {
    setBusy(true)
    try {
      const next = await sendPhoto<Json>('label/photo', file)
      if (!next.label) toast(t.lb_notLabel)
      else { setFound(next); await reload(); void refresh(); void speakOnce(next.say.join(' '), language) }
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const byName = async () => { if (name.trim().length < 3) return; setBusy(true); const done = await run('check_label', { name: name.trim() }); if (done?.card) { setFound(done.card.data); void speakOnce(done.card.data.say.join(' '), language) } setBusy(false) }
  const scene = useMemo(() => ({ kind: label?.kind ?? 'pesticide', name: label?.name ?? '', danger: label?.danger ?? 0, level: busy ? '' : label?.level ?? '', busy }), [label, busy])
  return <Page title={t.lf_label} eyebrow={t.lb_eyebrow}>
    <Scene name="packet" state={scene} label={t.lf_label} height={310} />
    <TakePhoto busy={busy} label={t.lb_photo} onPhoto={(file) => void read(file)} />
    <form className="row life-ask" onSubmit={(event) => { event.preventDefault(); void byName() }}><input value={name} onChange={(event) => setName(event.target.value)} placeholder={t.lb_name} aria-label={t.lb_name} /><button className="btn soft" disabled={busy}>{t.lb_check}</button></form>
    {label && !busy && <>
      <Verdict tone={TONE[label.level as 'fine'] ?? 'plain'} title={t[`lb_v_${label.level}` as 'lb_v_fine']}>{[label.name, label.maker].filter(Boolean).join(' · ')}</Verdict>
      <ul className="life-flags">{label.flags.map((flag: Json, i: number) => <li key={i} className={flag.level}><i /><span><b>{fmt(t[`lb_f_${flag.kind}` as 'lb_f_banned'], { name: flag.name ?? '', days: flag.days ?? 0, crops: (flag.crops ?? []).map(cropName).join(', ') })}</b>{flag.text && <small>{tr(flag.text)}</small>}</span></li>)}</ul>
      {(label.dose || label.wait_days) && <div className="figures">{label.dose && <div className="figure"><b>{label.dose} {label.dose_unit}</b><small>{label.dose_per ?? t.lb_dose}</small></div>}{label.wait_days && <div className="figure"><b>{fmt(t.lb_days, { n: label.wait_days })}</b><small>{t.lb_wait}</small></div>}</div>}
      <div className="life-triangles" aria-label={t.lb_triangles}>{([['green', 1], ['blue', 2], ['yellow', 3], ['red', 4]] as const).map(([tone, n]) => <span key={tone} className={label.danger === n ? 'on' : ''}><i data-tone={tone} /><small>{t[`lb_t_${tone}`]}</small></span>)}</div>
      <ReadAloud text={[t[`lb_v_${label.level}` as 'lb_v_fine'], ...label.flags.map((flag: Json) => tr(flag.text ?? ''))].filter(Boolean).join('. ')} />
      <p className="tiny">{fmt(t.lb_note, { day: dayText(label.as_of ?? '2024-03-31', language) })}</p>{label.source && <Source name={label.source.name} url={label.source.url} />}
    </>}
    {(data ?? []).length > 1 && <Section title={t.lb_old}>{[...data!].reverse().map((row) => <button type="button" className="mandi" key={row.key} onClick={() => setFound(row)}><span className="grow"><b>{row.name || t.lf_label}</b><small>{row.day ? dayText(row.day, language) : ''}</small></span><span className={`pill-tag ${row.level === 'fine' ? '' : 'clay'}`}>{t[`lb_v_${row.level}` as 'lb_v_fine']}</span></button>)}</Section>}
  </Page>
}

export function Health() {
  const { t, language, home, place, go } = useApp()
  const fields = home?.fields ?? []
  const [field, setField] = useState('')
  const chosen = fields.find((row) => row.id === field) ?? fields[0]
  const [tab, setTab] = useState<'now' | 'years'>(place.view === 'years' ? 'years' : 'now')
  useEffect(() => { if (place.view) setTab(place.view === 'years' ? 'years' : 'now') }, [place])
  const [year, setYear] = useState(new Date().getFullYear() - 1)
  const { data, error } = useData<Json>(chosen ? `/life/satellite?field=${chosen.id}` : null)
  const past = useData<Json>(chosen && tab === 'years' ? `/life/satellite/${year}?field=${chosen.id}` : null)
  const looks: Json[] = (tab === 'now' ? data?.looks : past.data?.looks) ?? []
  const [at, setAt] = useState(99)
  useEffect(() => { setAt(99) }, [tab, year, field])
  const index = Math.min(at, looks.length - 1)
  const look = looks[index]
  const newest = tab === 'now' && index === looks.length - 1
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt((now) => { const next = Math.min(now, looks.length - 1) + 1; if (next >= looks.length) { setPlaying(false); return looks.length - 1 } return next }), 1500)
    return () => window.clearInterval(timer)
  }, [playing, looks.length])
  const sides = useMemo(() => ({ north: t.lf_north, south: t.lf_south, east: t.lf_east, west: t.lf_west }), [t])
  const scene = useMemo(() => ({ cells: look?.cells ?? [], size: look?.size, sides, weak: newest ? data?.reading?.fell || data?.reading?.weak : '', level: newest ? data?.reading?.level : '' }), [look, newest, data, sides])
  if (home && !chosen) return <Page title={t.lf_health} eyebrow={t.he_eyebrow}><Empty art="map" text={t.he_noField}><button className="btn" onClick={() => go('mark')}>{t.markTitle}</button></Empty></Page>
  const waiting = tab === 'now' ? !data && !error : !past.data && !past.error
  return <Page title={t.lf_health} eyebrow={t.he_eyebrow}>
    <Tabs label={t.lf_health} value={tab} onChange={setTab} options={[['now', t.lf_h_now], ['years', t.lf_h_years]]} />
    {fields.length > 1 && <Chips label={t.landTitle} value={chosen!.id} onChange={setField} options={fields.map((row) => [row.id, row.name])} />}
    <div className="life-over"><Scene name="health" state={scene} label={t.lf_health} height={330} />{waiting && <span className="life-wait"><span className="spinner" />{t.he_loading}</span>}{look && <span className="life-date">{dayText(look.day, language)}{tab === 'years' ? ` ${year}` : ''}</span>}</div>
    {looks.length > 1 && <div className="life-strip" role="group" aria-label={t.he_dates}><button className="icon-btn soft" aria-label={t.he_play} onClick={() => { setAt(0); setPlaying(true) }}><Play size={17} /></button>{looks.map((row, i) => <button key={row.day} className={i === index ? 'on' : ''} aria-pressed={i === index} onClick={() => { setPlaying(false); setAt(i) }}><i style={{ height: `${12 + row.mean * 46}px` }} /><small>{tab === 'now' ? dayText(row.day, language) : monthShort(Number(row.day.slice(5, 7)), language)}</small></button>)}</div>}
    {tab === 'years' && <Slide label={t.he_year} value={year} min={2018} max={new Date().getFullYear()} show={String} onChange={setYear} marks={['2018', String(new Date().getFullYear())]} />}
    {tab === 'now' && data && <Verdict tone={data.reading ? ({ fell: 'bad', wide: 'warn', patch: 'warn', rose: 'good', even: 'good' } as const)[data.reading.level as 'fell'] : 'plain'} title={data.say.join(' ')}>{data.reading?.sides && <div className="life-sides">{(['north', 'east', 'south', 'west'] as const).map((side) => <span key={side} className={(data.reading.fell || data.reading.weak) === side ? 'weak' : ''}><small>{sides[side]}</small><b>{Math.round((data.reading.sides[side] ?? 0) * 100)}</b></span>)}</div>}</Verdict>}
    {tab === 'years' && past.data && !looks.length && <Empty art="cloud" text={t.he_noYear} />}
    {(tab === 'now' ? error : past.error) && !looks.length && <Empty art="cloud" text={t.he_down} />}
    <div className="life-scale" aria-hidden><span>{t.he_bare}</span><i /><span>{t.he_thick}</span></div>
    <p className="tiny">{t.he_note}</p>{data?.source && <Source name={data.source.name} url={data.source.url} asOf={looks.at(-1)?.day} />}
  </Page>
}

export function Near() {
  const { t, tr, cropName, language, go } = useApp()
  const { data } = useData<Json>('/life/near')
  const [at, setAt] = useState(0)
  const rows: Json[] = data?.rows ?? []
  const row = rows[Math.min(at, rows.length - 1)]
  const scene = useMemo(() => ({ rows, at }), [data, at])
  return <Page title={t.lf_near} eyebrow={fmt(t.nb_eyebrow, { km: data?.reach ?? 60, days: data?.days ?? 21 })}>
    <Scene name="radar" state={scene} label={t.lf_near} height={340} onPick={(id) => { haptic.tap(); setAt(Number(id)) }} />
    {!data && <Loading rows={3} />}
    {data && !data.placed && <Empty art="pin" text={t.nb_noPlace}><button className="btn" onClick={() => go('profile')}>{t.profile}</button></Empty>}
    {data?.placed && !rows.length && <Verdict title={t.nb_clear} icon={Sparkles}>{t.nb_clearNote}</Verdict>}
    {row && <>
      <Verdict tone={TONE[row.level as 'fine'] ?? 'plain'} title={tr(row.problem)}>{fmt(t.nb_line, { crop: cropName(row.crop), n: row.farmers, km: row.km, side: t[`nb_${row.side}` as 'nb_north'] })}{row.growing && <><br />{t.nb_growing}</>} <Demo on={row.demo} /></Verdict>
      {row.care && <div className="card"><p className="small">{row.mine ? t.nb_mine : t.nb_other}</p><Care care={row.care} signs /></div>}
      <button className="btn block" onClick={() => go('doctor', { view: 'camera', crop: row.crop })}><Leaf size={18} />{t.nb_checkMine}</button>
    </>}
    {rows.length > 1 && <Section title={t.nb_all}>{rows.map((item, i) => <button type="button" key={i} className={`mandi ${i === at ? 'best' : ''}`} aria-pressed={i === at} onClick={() => setAt(i)}><span className="grow"><b>{tr(item.problem)}</b><small>{cropName(item.crop)} · {fmt(t.kmAbout, { km: item.km })} · {dayText(item.last, language)}</small></span><span className={`pill-tag ${item.level === 'stop' ? 'clay' : ''}`}>{item.farmers}</span></button>)}</Section>}
    <p className="tiny">{t.nb_private}</p>
  </Page>
}

const SIGHTS: [string, LucideIcon][] = [['sick', Leaf], ['pest', Bug], ['dry', SunMedium], ['wet', Droplets], ['weed', Sprout], ['broken', Wrench], ['good', Sparkles], ['note', Flag]]

export function Walk() {
  const { t, home, crops, toast, refresh, language } = useApp()
  const field = home?.fields[0]
  const growing = home?.crops[0]
  const now = useKept<Json>('walk')
  const old = useKept<Json>('walks')
  const walk = now.rows.find((row) => row.key === 'now')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState('')
  const pins: Json[] = walk?.pins ?? []
  const save = (value: Json) => { const { key: _, kept_at: __, ...rest } = { ...walk, ...value } as Json; return now.save(rest, 'now') }
  // A pin spoken by voice has no place yet; the phone adds it here.
  const bare = pins.find((pin) => pin.lat === undefined && Date.now() - Date.parse(pin.at) < 90000)
  useEffect(() => { if (bare) void whereAmI().then((here) => { if (here) void save({ pins: pins.map((pin) => (pin.id === bare.id ? { ...pin, ...here } : pin)) }) }) }, [bare?.id])
  const begin = () => save({ began: new Date().toISOString(), crop: growing?.crop, pins: [], track: [] })
  const add = async (kind: string, photo?: File) => {
    setBusy(true); haptic.tap()
    const here = await whereAmI()
    let shot: string | undefined
    try { if (photo) shot = (await sendPhoto<Json>('photos', photo, { about: 'walk', ...(here ? { lat: String(here.lat), lon: String(here.lon) } : {}) }, true)).id } catch { toast(t.tryAgain) }
    await save({ began: walk?.began ?? new Date().toISOString(), crop: walk?.crop ?? growing?.crop, track: [], pins: [...pins, { id: crypto.randomUUID().slice(0, 6), kind, text: text.trim(), at: new Date().toISOString(), lat: here?.lat ?? null, lon: here?.lon ?? null, photo: shot }] })
    setText(''); setBusy(false)
  }
  const finish = async () => {
    setBusy(true)
    try { const { card } = await api.post<{ card: Json }>('/life/walk/finish'); await Promise.all([now.drop('now').catch(() => undefined), refresh()]); haptic.success(); void speakOnce(card.data.say.join(' '), language) } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const info = crops.find((row) => row.id === growing?.crop)
  const placed = pins.filter((pin) => pin.lat)
  const plan = useMemo(() => field && { points: field.points, heights: field.height, soil: field.soil?.texture, plots: plotOf(info, growing ? growing.age / growing.days : 0.6), marks: placed.map((pin) => ({ id: pin.id, kind: pin.kind, lat: pin.lat, lon: pin.lon })) }, [field, info, growing?.id, JSON.stringify(placed)])
  const scene = useMemo(() => ({ pins, crop: growing?.crop }), [JSON.stringify(pins), growing?.crop])
  return <Page title={t.lf_walk} eyebrow={t.wk_eyebrow}>
    {plan && placed.length === pins.length && pins.length > 0 ? <Farm3D className="life-farm" label={t.farm3d} plan={plan} onPick={(pick) => pick.kind === 'thing' && setPicked(pick.id ?? '')} /> : <Scene name="path" state={scene} label={t.lf_walk} height={320} />}
    {!walk && <><p className="body">{t.wk_intro}</p><button className="btn block" onClick={() => void begin()}><Play size={18} />{t.wk_begin}</button></>}
    {walk && <>
      <label className="input"><span>{t.wk_say}</span><input value={text} maxLength={140} onChange={(event) => setText(event.target.value)} placeholder={t.wk_hint} /></label>
      <div className="life-sights">{SIGHTS.map(([kind, Icon]) => <button key={kind} disabled={busy} data-kind={kind} onClick={() => void add(kind)}><span className="feature-icon"><Icon size={18} /></span>{t[`wk_${kind}` as 'wk_sick']}</button>)}</div>
      <TakePhoto busy={busy} label={t.wk_photo} onPhoto={(file) => void add('note', file)} />
      {pins.length > 0 && <ol className="life-pins">{pins.map((pin, i) => <li key={pin.id} className={pin.id === picked ? 'on' : ''}><b>{i + 1}</b>{pin.photo && <KeptPhoto id={pin.photo} alt={t.yourPhoto} />}<span className="grow"><b>{t[`wk_${pin.kind}` as 'wk_sick']}</b>{pin.text && <small>{pin.text}</small>}</span><button className="icon-btn" aria-label={fmt(t.wk_drop, { n: i + 1 })} onClick={() => void save({ pins: pins.filter((row) => row.id !== pin.id) })}><Trash2 size={16} /></button></li>)}</ol>}
      <button className="btn block" disabled={busy || !pins.length} onClick={() => void finish()}><Flag size={18} />{t.wk_finish}</button>
      <button className="link" onClick={() => void now.drop('now')}>{t.wk_cancel}</button>
    </>}
    {old.rows.length > 0 && <Section title={t.wk_old}>{[...old.rows].reverse().slice(0, 6).map((row) => <details className="more" key={row.key}><summary><b>{dayText(row.began.slice(0, 10), language)}</b><small>{fmt(t.wk_count, { n: row.pins.length, tasks: row.tasks?.length ?? 0 })}</small></summary><ul className="ticks">{row.pins.map((pin: Json) => <li key={pin.id}><Flag size={13} /><span>{t[`wk_${pin.kind}` as 'wk_sick']}{pin.text ? `: ${pin.text}` : ''}</span></li>)}</ul></details>)}</Section>}
  </Page>
}
