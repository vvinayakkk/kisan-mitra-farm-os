import '../../styles/life.css'
import { BadgeCheck, CalendarPlus, Camera, Check, CloudHail, CloudLightning, CloudRainWind, FileText, Flame, Footprints, Globe, Mountain, Navigation, PawPrint, Phone, Play, ScanLine, ShieldCheck, Trash2, Undo2, Video, Waves, Wind, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Slide, Stepper, Tabs, useKept, Verdict } from '../../components/Kit'
import { Paper } from '../../components/Paper'
import { Care } from '../../components/ScanView'
import { Chips, Empty, Field, Loading, Page, Section, Source, speakOnce } from '../../components/Ui'
import { Scene } from '../../life3d/Scene'
import { api, useData } from '../../lib/api'
import { addDays, dayText, longDay, hourOf, monthShort, rupee, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink, whereAmI } from '../../lib/native'
import type { Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { Demo, KeptPhoto, sendPhoto, useTool } from './common'
import { LifePage, Scanner, Steps } from './Stage'
import { mixOf, PUMP, WATER } from './sums'

const CAUSES: [string, LucideIcon][] = [['hail', CloudHail], ['flood', Waves], ['cloudburst', CloudRainWind], ['animals', PawPrint], ['lightning_fire', Flame], ['landslide', Mountain], ['cut_rain', CloudLightning], ['cut_storm', Wind]]
const AGO: [string, number][] = [['0', 1], ['6', 6], ['24', 24], ['48', 48], ['80', 80]]

/** Four steps from the damage to a reported claim; the picture shows the chosen damage at once. */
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
  const [step, setStep] = useState(0)
  const [shot, setShot] = useState('')
  const [chosen, setChosen] = useState('')
  const claims = data?.rows ?? []
  const row = claims.find((one) => one.key === chosen) ?? claims[0]
  const show = making || !row
  const scene = useMemo(() => show ? { ...form, left: Math.max(0, 72 - AGO.find(([key]) => key === form.ago)![1]) } : { crop: row!.crop, cause: row!.cause, share: row!.share, left: Math.max(0, row!.left), status: row!.status }, [show, form, row])
  const both = async () => { await Promise.all([reload(), api.get('/kept/claims')]) }
  const change = async (value: Json) => { const { key, kept_at: _, ends: __, left: ___, value: ____, ...rest } = row!; await kept.save({ ...rest, ...value } as Json, key); await reload() }
  const start = async () => {
    setBusy('start')
    const done = await run('report_loss', { crop: form.crop, cause: form.cause, share: form.share, acres: form.acres, hours_ago: AGO.find(([key]) => key === form.ago)![1] })
    if (done?.card) { await both(); setMaking(false); setChosen(''); setStep(2); void speakOnce(done.card.data.say.join(' '), language) }
    setBusy('')
  }
  const remove = async () => {
    const { key, kept_at: _, ends: __, left: ___, value: ____, ...rest } = row!
    setStep(0); setChosen('')
    await kept.drop(key); await reload()
    toast(t.ls_removed, async () => { await kept.save(rest as Json, key); await reload(); setChosen(key); setStep(3) })
  }
  const photo = async (shot: string, file: Blob) => {
    setBusy(shot)
    try {
      const here = await whereAmI()
      const saved = await sendPhoto<Json>('photos', file, { about: 'claim', ...(here ? { lat: String(here.lat), lon: String(here.lon) } : {}) }, true)
      await change({ photos: { ...row!.photos, [shot]: saved } })
      haptic.success()
    } catch { toast(t.tryAgain) } finally { setBusy('') }
  }
  const report = useMemo(() => row && { form: 'loss_report', title: 'Crop loss report', to: 'Crop insurance company / Bank / Agriculture office', date: todayIso(), attach: ['Photos of the damage', 'Land record', 'Bank passbook', 'Insurance receipt'], url: 'https://pmfby.gov.in/', missing: [], declare: 'The details given here are true. Please inspect my field and settle my claim.',
    fields: [['Farmer name', profile?.name], ['Phone', profile?.phone], ['Village', [profile?.village, profile?.district, profile?.state].filter(Boolean).join(', ')], ['Crop', cropName(row.crop)], ['Cause of loss', t[`ls_${row.cause}` as 'ls_hail']], ['Date and time of loss', `${longDay(row.at.slice(0, 10), language)}, about ${hourOf(row.at, language)}`], ['Area affected in acres', String(row.acres)], ['Crop lost', `${row.share}%`], ['Photos taken', Object.values(row.photos as Record<string, Json>).map((p) => [longDay(p.at.slice(0, 10), language), hourOf(p.at, language), p.lat && `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`].filter(Boolean).join(', ')).join(' · ')], ['Complaint number', row.docket], ['Insurance policy number', ''], ['Survey or khasra number', ''], ['Bank and account number', '']].map(([label, value], i) => ({ key: String(i), label: label!, kind: 'text', value: value ?? '' })) }, [row, profile, language, t, cropName])
  const taken = Object.keys(row?.photos ?? {}).length
  const at = show ? Math.min(step, 1) : step >= 2 ? step : taken < 4 ? 2 : 3
  const sent = row?.status === 'sent'
  const left = show ? 0 : Math.max(0, Math.floor(row!.left))
  return <LifePage title={[t.ls_what, t.lv_c_much, t.lv_c_photos, sent ? t.ls_sent : t.lv_c_tell][at]} eyebrow={at === 2 ? t.lv_c_photosNote : undefined} hello={t.lv_h_claim} className="claim"
    scene={<Scene name="loss" state={scene} label={t.lf_claim} />}
    hud={row && !show && <span className={`hud-pill ${sent ? 'good' : left < 24 ? 'bad' : ''}`}>{sent ? <><BadgeCheck size={19} />{t.lv_c_done}</> : row.left > 0 ? <><b>{left}</b><small>{t.lv_c_hours}</small></> : <small>{t.ls_over}</small>}</span>}
    main={at === 0 ? <button className="btn" onClick={() => setStep(1)}>{t.lv_next}</button>
      : at === 1 ? <button className="btn" disabled={Boolean(busy)} onClick={() => void start()}>{busy ? <span className="spinner" /> : t.ls_start}</button>
        : at === 2 && taken < 4 ? <button className="btn" disabled={Boolean(busy)} onClick={() => setShot(data!.shots.find((one) => !row!.photos[one])!)}>{busy ? <span className="spinner" /> : <Camera size={20} />}{fmt(t.lv_c_shoot, { n: taken + 1 })}</button>
          : at === 2 ? <button className="btn" onClick={() => setStep(3)}>{t.lv_next}</button>
            : <button className={`btn ${sent ? 'soft' : ''}`} onClick={() => void change({ status: sent ? 'open' : 'sent' })}>{sent ? <Undo2 size={18} /> : <BadgeCheck size={20} />}{sent ? t.ls_notSent : t.ls_mark}</button>}>
    <Steps names={[t.lv_c_s1, t.lv_c_s2, t.lv_c_s3, t.lv_c_s4]} at={at} most={show ? 1 : 3} onPick={(to) => { if (to < 2 && row && !making) return setMaking(true), setStep(to); setStep(to) }} />
    {!data && <Loading rows={3} />}
    {data && at === 0 && <div className="cause-grid" role="group" aria-label={t.ls_what}>{CAUSES.map(([cause, Icon]) => <button key={cause} aria-pressed={form.cause === cause} className={form.cause === cause ? 'on' : ''} onClick={() => { haptic.tap(); setForm({ ...form, cause }) }}><Icon size={30} strokeWidth={1.7} />{t[`ls_${cause}` as 'ls_hail']}</button>)}</div>}
    {data && at === 1 && <>
      <Slide label={t.ls_share} value={form.share} min={5} max={100} step={5} show={(value) => `${value}%`} onChange={(share) => setForm({ ...form, share })} />
      <Field label={t.crop}><select value={form.crop} onChange={(event) => setForm({ ...form, crop: event.target.value })}>{[...new Set([...own, ...crops.map((c) => c.id)])].map((id) => <option key={id} value={id}>{cropName(id)}</option>)}</select></Field>
      <Stepper label={t.ls_acres} value={form.acres} step={0.5} min={0.1} max={200} onChange={(acres) => setForm({ ...form, acres })} />
      <p className="small">{t.ls_when}</p>
      <Chips label={t.ls_when} value={form.ago} onChange={(ago) => setForm({ ...form, ago })} options={AGO.map(([key, n]) => [key, key === '0' ? t.ls_now : key === '80' ? t.ls_days3 : fmt(t.ls_ago, { n })])} />
      {form.ago === '80' && <Verdict tone="bad" title={t.ls_over} />}
    </>}
    {making && row && <button className="link" onClick={() => { setMaking(false); setStep(2) }}>{t.lv_c_back}</button>}
    {row && at === 2 && <div className="shot-list">{data!.shots.map((one) => <Shot key={one} name={t[`ls_s_${one}` as 'ls_s_wide']} photo={row.photos[one]} busy={busy === one} onOpen={() => setShot(one)} />)}</div>}
    {row && at === 3 && <>
      <Verdict tone={sent ? 'good' : row.left > 24 ? 'warn' : 'bad'} title={fmt(t.ls_line, { crop: cropName(row.crop), cause: t[`ls_${row.cause}` as 'ls_hail'], share: row.share })}>{row.value ? fmt(t.ls_value, { amount: rupee(row.value) }) : ''}</Verdict>
      {sent && <Docket key={row.key} value={row.docket ?? ''} onSave={(docket) => void change({ docket })} />}
      <a className="claim-tick main" href="tel:14447"><i><Phone size={21} /></i><span className="grow"><b>{t.ls_call}</b><small>{t.lv_c_callNote}</small></span></a>
      <button className="claim-tick" onClick={() => setPaper(!paper)} aria-expanded={paper}><i><FileText size={21} /></i><span className="grow"><b>{t.ls_paper}</b><small>{t.lv_c_paperNote}</small></span></button>
      {paper && report && <Paper form={report} name={profile?.name ?? ''} />}
      <button className="claim-tick" onClick={() => void openLink('https://pmfby.gov.in/')}><i><Globe size={21} /></i><span className="grow"><b>{t.ls_app}</b><small>pmfby.gov.in</small></span></button>
      <div className="row"><button className="link" onClick={() => { setMaking(true); setStep(0) }}>{t.ls_another}</button><span className="grow" /><button className="link" onClick={() => void remove()}><Trash2 size={14} /> {t.ls_remove}</button></div>
      {claims.length > 1 && <Section title={t.ls_all}>{claims.map((one) => <button type="button" className="mandi" aria-pressed={one === row} key={one.key} onClick={() => { setChosen(one.key); setPaper(false) }}><span className="grow"><b>{cropName(one.crop)}, {t[`ls_${one.cause}` as 'ls_hail']}</b><small>{longDay(one.at.slice(0, 10), language)}</small></span><span className={`pill-tag ${one.status === 'sent' ? '' : 'clay'}`}>{one.status === 'sent' ? t.lv_c_done : one.left > 0 ? `${Math.floor(one.left)} ${t.lv_c_hours}` : t.ls_late}</span></button>)}</Section>}
    </>}
    <p className="tiny">{t.ls_note}</p>{data && <Source name={data.source.name} url={data.source.url} />}
    {shot && <Scanner title={t[`ls_s_${shot}` as 'ls_s_wide']} hint={t[`lv_c_${shot}` as 'lv_c_wide']} frame="field" onClose={() => setShot('')} onPhoto={(file) => { const one = shot; setShot(''); void photo(one, file) }} />}
  </LifePage>
}

/** The number given on the phone call, needed every time the farmer asks about the claim again. */
function Docket({ value, onSave }: { value: string; onSave: (value: string) => void }) {
  const { t } = useApp()
  const [text, setText] = useState(value)
  return <form className="row life-ask" onSubmit={(event) => { event.preventDefault(); onSave(text.trim()) }}><input value={text} maxLength={30} onChange={(event) => setText(event.target.value)} placeholder={t.ls_docket} aria-label={t.ls_docket} /><button className="btn soft" disabled={text.trim() === value}>{t.save}</button></form>
}

function Shot({ name, photo, busy, onOpen }: { name: string; photo?: Json; busy: boolean; onOpen: () => void }) {
  const { language } = useApp()
  return <button type="button" className={`life-shot ${photo ? 'on' : ''}`} onClick={onOpen}>
    {photo ? <KeptPhoto id={photo.id} alt={name} /> : busy ? <span className="spinner" /> : <Camera size={24} />}
    <span>{name}</span>{photo && <small>{hourOf(photo.at, language)}{photo.lat ? ` · ${photo.lat.toFixed(3)}, ${photo.lon.toFixed(3)}` : ''}</small>}
  </button>
}

/** A packet held to the camera is checked, then turned into the farmer's own mix and spray day. */
export function Label() {
  const { t, tr, language, toast, cropName, refresh, home } = useApp()
  const run = useTool()
  const { data, reload } = useData<Json[]>('/kept/labels')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<Json | null>(null)
  const [name, setName] = useState('')
  const [acres, setAcres] = useState(home?.crops[0]?.acres || 1)
  const [day, setDay] = useState(addDays(todayIso(), new Date().getHours() < 7 ? 0 : 1))
  const [planned, setPlanned] = useState('')
  const old = useMemo(() => [...new Map((data ?? []).map((row) => [row.name || row.key, row])).values()].reverse(), [data])
  useEffect(() => { setFound(null) }, [data?.length])
  const label = found ?? (data ?? []).at(-1) ?? null
  const show = (next: Json) => { setFound(next); setPlanned(''); setPer(''); void speakOnce(next.say.join(' '), language) }
  const read = async (file: Blob) => {
    setOpen(false); setBusy(true)
    try {
      const next = await sendPhoto<Json>('label/photo', file)
      if (!next.label) toast(t.lb_notLabel)
      else { await reload(); show(next); void refresh() }
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const byName = async () => { if (name.trim().length < 3) return; setBusy(true); const done = await run('check_label', { name: name.trim() }); if (done?.card) { setName(''); show(done.card.data) } setBusy(false) }
  const scene = useMemo(() => ({ kind: label?.kind ?? 'pesticide', name: label?.name ?? '', danger: label?.danger ?? 0, level: busy ? '' : label?.level ?? '', busy }), [label, busy])
  const [per, setPer] = useState('')
  const base = label?.dose_per || per
  const mix = label?.dose && label.level !== 'stop' && base ? mixOf(label.dose, base, acres) : null
  // Work is planned for seven in the morning, so today is offered only before that.
  const firstDay = new Date().getHours() < 7 ? 0 : 1
  const plan = async () => {
    setBusy(true)
    const done = await run('add_task', { title: fmt(t.lv_l_task, { name: label!.name, dose: `${mix!.total} ${label!.dose_unit}` }), day, time: '07:00' })
    const set: string = done?.card?.data.day ?? day
    if (done?.card && label!.wait_days) await run('add_task', { title: fmt(t.lv_l_cutTask, { name: label!.name }), day: addDays(set, label!.wait_days), time: '07:00' })
    if (done?.card) { setPlanned(set); haptic.success() }
    setBusy(false)
  }
  return <LifePage title={busy ? t.lv_l_reading : label ? t[`lb_v_${label.level}` as 'lb_v_fine'] : t.lf_label} eyebrow={label && !busy ? [label.name, label.maker].filter(Boolean).join(' · ') : t.lb_eyebrow} hello={t.lv_h_label}
    scene={<Scene name="packet" state={scene} label={t.lf_label} />}
    over={label && !busy && <div className={`stamp ${label.level}`}>{t[`lv_l_${label.level}` as 'lv_l_fine']}</div>}
    main={<button className="btn" disabled={busy} onClick={() => setOpen(true)}>{busy ? <span className="spinner" /> : <ScanLine size={21} />}{t.lv_l_scan}</button>}>
    {label && !busy && <>
      <ul className="life-flags">{label.flags.map((flag: Json, i: number) => <li key={i} className={flag.level}><i /><span><b>{fmt(t[`lb_f_${flag.kind}` as 'lb_f_banned'], { name: flag.name ?? '', days: flag.days ?? 0, crops: (flag.crops ?? []).map(cropName).join(', ') })}</b>{flag.text && <small>{tr(flag.text)}</small>}</span></li>)}</ul>
      {label.dose && label.level !== 'stop' && !label.dose_per && <Chips label={fmt(t.lb_per, { dose: `${label.dose} ${label.dose_unit ?? ''}` })} value={per} onChange={(next) => { setPer(next); setPlanned('') }} options={[['acre', t.lb_perAcre], ['hectare', t.lb_perHectare], ['litre', t.lb_perLitre]]} />}
      {label.dose && label.level !== 'stop' && !label.dose_per && !per && <p className="small">{fmt(t.lb_per, { dose: `${label.dose} ${label.dose_unit ?? ''}` })}</p>}
      {mix && <div className="mix"><h2 className="subtitle">{t.lv_l_mix}</h2>
        <Stepper label={t.lv_l_acres} value={acres} step={0.5} min={0.1} max={200} onChange={(next) => { setAcres(next); setPlanned('') }} />
        <div className="mix-line"><p><b>{mix.total} {label.dose_unit}</b><small>{t.lv_l_total}</small></p><p><b>{mix.each} {label.dose_unit}</b><small>{fmt(t.lv_l_each, { n: PUMP })}</small></p></div>
        <div className="mix-pumps" role="img" aria-label={fmt(t.lv_l_pumps, { n: mix.pumps })}>{Array.from({ length: Math.min(mix.pumps, 28) }, (_, i) => <i key={i} />)}</div>
        <p className="small">{fmt(t.lv_l_pumps, { n: mix.pumps })} · {fmt(t.lv_l_water, { n: WATER })}</p>
        <Chips label={t.lv_l_day} value={day} onChange={(next) => { setDay(next); setPlanned('') }} options={[0, 1, 2, 3].map((n) => { const one = addDays(todayIso(), n + firstDay); return [one, dayText(one, language)] as [string, string] })} />
        {planned ? <Verdict icon={Check} title={fmt(t.lv_l_planned, { day: dayText(planned, language) })}>{label.wait_days ? fmt(t.lv_l_cut, { day: dayText(addDays(planned, label.wait_days), language) }) : ''}</Verdict> : <button className="btn soft block" disabled={busy} onClick={() => void plan()}><CalendarPlus size={18} />{t.lv_l_plan}</button>}
      </div>}
      {label.wait_days && <Verdict tone="plain" title={`${t.lb_wait}: ${fmt(t.lb_days, { n: label.wait_days })}`} />}
      {label.kind === 'pesticide' && label.danger > 0 && <div className="life-triangles" aria-label={t.lb_triangles}>{([['green', 1], ['blue', 2], ['yellow', 3], ['red', 4]] as const).map(([tone, n]) => <span key={tone} className={label.danger === n ? 'on' : ''}><i data-tone={tone} /><small>{t[`lb_t_${tone}`]}</small></span>)}</div>}
    </>}
    <form className="row life-ask" onSubmit={(event) => { event.preventDefault(); void byName() }}><input value={name} onChange={(event) => setName(event.target.value)} placeholder={t.lb_name} aria-label={t.lb_name} /><button className="btn soft" disabled={busy}>{t.lb_check}</button></form>
    {old.length > 1 && <Section title={t.lb_old}>{old.slice(0, 5).map((row) => <button type="button" className="mandi" key={row.key} onClick={() => { setFound(row); setPlanned(''); window.scrollTo({ top: 0, behavior: 'smooth' }) }}><span className="grow"><b>{row.name || t.lf_label}</b><small>{row.day ? longDay(row.day, language) : ''}</small></span><span className={`pill-tag ${row.level === 'fine' ? '' : row.level === 'unknown' ? 'sand' : 'clay'}`}>{t[`lv_l_${row.level}` as 'lv_l_fine']}</span></button>)}</Section>}
    {label && <div><p className="tiny">{fmt(t.lb_note, { day: longDay(label.as_of ?? '2024-03-31', language) })}</p>{label.source && <Source name={label.source.name} url={label.source.url} />}</div>}
    {open && <Scanner title={t.lv_l_scan} hint={t.lv_l_hint} want="label" onClose={() => setOpen(false)} onPhoto={(file) => void read(file)} />}
  </LifePage>
}

const greenOf = (value: number) => ['#a9784a', '#d9b45a', '#c3cf62', '#8fbd56', '#4f8f45', '#2e6b35'][Math.min(5, Math.max(0, Math.floor(value * 7.5)))]

/** Four sides of the field, each as green as the satellite saw it. */
function Compass({ sides, weak }: { sides: Record<string, number>; weak?: string }) {
  const { t } = useApp()
  const parts = [['north', 50, 25, 'M50 50 L18 18 A45 45 0 0 1 82 18 Z'], ['east', 79, 50, 'M50 50 L82 18 A45 45 0 0 1 82 82 Z'], ['south', 50, 80, 'M50 50 L82 82 A45 45 0 0 1 18 82 Z'], ['west', 21, 50, 'M50 50 L18 82 A45 45 0 0 1 18 18 Z']] as const
  return <div className="compass"><svg viewBox="0 0 100 100" role="img" aria-label={parts.map(([side]) => `${t[`lf_${side}`]} ${Math.round((sides[side] ?? 0) * 100)}%`).join(', ')}>
    {parts.map(([side, , , d]) => <path key={side} d={d} fill={greenOf(sides[side] ?? 0)} className={weak === side ? 'weak' : ''} />)}
    {parts.map(([side, x, y]) => <g key={side}><circle cx={x} cy={y} r="13" fill="#fffd" /><text x={x} y={y - 1}>{t[`lf_${side}`].slice(0, 6)}</text><text className="n" x={x} y={y + 10}>{Math.round((sides[side] ?? 0) * 100)}</text></g>)}
  </svg></div>
}

/** A side is named only when it truly stands out; small differences are normal. */
const sideOf = (reading?: Json | null): string => ({ fell: reading?.fell, patch: reading?.weak })[reading?.level as 'fell'] ?? ''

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
  const [added, setAdded] = useState('')
  const run = useTool()
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt((now) => { const next = Math.min(now, looks.length - 1) + 1; if (next >= looks.length) { setPlaying(false); return looks.length - 1 } return next }), 1500)
    return () => window.clearInterval(timer)
  }, [playing, looks.length])
  const sides = useMemo(() => ({ north: t.lf_north, south: t.lf_south, east: t.lf_east, west: t.lf_west }), [t])
  const scene = useMemo(() => ({ cells: look?.cells ?? [], size: look?.size, sides, weak: newest ? sideOf(data?.reading) : '', level: newest ? data?.reading?.level : '' }), [look, newest, data, sides])
  if (home && !chosen) return <Page title={t.lf_health} eyebrow={t.he_eyebrow}><Empty art="map" text={t.he_noField}><button className="btn" onClick={() => go('mark')}>{t.markTitle}</button></Empty></Page>
  const waiting = tab === 'now' ? !data && !error : !past.data && !past.error
  const reading = tab === 'now' ? data?.reading : null
  const side = sideOf(reading)
  const check = async () => { const done = await run('add_task', { title: fmt(t.lv_s_task, { side: sides[side as 'north'], name: chosen!.name }) }); if (done?.card) { setAdded(side); haptic.success() } }
  const top = Math.max(0.2, ...looks.map((row) => row.mean))
  return <LifePage className="tall" title={tab === 'years' ? fmt(t.lv_s_year, { n: year }) : data?.say.join(' ') ?? t.lf_health} eyebrow={t.he_eyebrow} hello={t.lv_h_health}
    scene={<Scene name="health" state={scene} label={t.lf_health} />}
    hud={<span className="hud-pill">{waiting ? <><span className="spinner" /><small>{t.he_loading}</small></> : look ? <><small>{dayText(look.day, language)}{tab === 'years' ? ` ${year}` : ''}</small><b>{Math.round(look.mean * 100)}%</b><small>{t.lv_s_green}</small></> : <small>{t.lf_health}</small>}</span>}
    over={looks.length > 1 && <div className="sky-scale" role="group" aria-label={t.he_dates}><button className="play" aria-label={t.he_play} onClick={() => { setAt(0); setPlaying(true) }}><Play size={20} /></button>{looks.map((row, i) => <button key={row.day} className={i === index ? 'on' : ''} aria-pressed={i === index} onClick={() => { setPlaying(false); setAt(i) }}><i style={{ height: `${8 + (row.mean / top) * 30}px`, background: greenOf(row.mean) }} />{tab === 'now' ? dayText(row.day, language) : monthShort(Number(row.day.slice(5, 7)), language)}</button>)}</div>}
    main={side ? <button className="btn" onClick={() => go('walk')}><Footprints size={20} />{fmt(t.lv_s_walk, { side: sides[side as 'north'] })}</button> : <button className="btn" onClick={() => go('walk')}><Footprints size={20} />{t.lf_walk}</button>}>
    <Tabs label={t.lf_health} value={tab} onChange={setTab} options={[['now', t.lf_h_now], ['years', t.lf_h_years]]} />
    {fields.length > 1 && <Chips label={t.landTitle} value={chosen!.id} onChange={setField} options={fields.map((row) => [row.id, row.name])} />}
    {tab === 'years' && <Slide label={t.he_year} value={year} min={2018} max={new Date().getFullYear()} show={String} onChange={setYear} marks={['2018', String(new Date().getFullYear())]} />}
    {reading?.sides && <div className="sky-now"><Compass sides={reading.sides} weak={side} /><div className="stack"><h2>{side ? fmt(reading.level === 'fell' ? t.lv_s_fell : t.lv_s_weak, { side: sides[side as 'north'] }) : t.lv_s_even}</h2><p className="small">{side ? t.lv_s_look : t.lv_s_good}</p>{side && (added === side ? <span className="pill-tag"><Check size={14} /> {t.lv_added}</span> : <button className="btn soft" onClick={() => void check()}><CalendarPlus size={17} />{t.lv_s_add}</button>)}</div></div>}
    {tab === 'years' && past.data && !looks.length && <Empty art="cloud" text={t.he_noYear} />}
    {(tab === 'now' ? error : past.error) && !looks.length && <Empty art="cloud" text={t.he_down} />}
    <div><div className="life-scale" aria-hidden><span>{t.he_bare}</span><i /><span>{t.he_thick}</span></div>
      <p className="tiny">{t.he_note}</p>{data?.source && <Source name={data.source.name} url={data.source.url} asOf={looks.at(-1)?.day} />}</div>
  </LifePage>
}

/** Disease seen by others comes with a side, a distance and what to do before it arrives. */
export function Near() {
  const { t, tr, cropName, language, go, show } = useApp()
  const { data } = useData<Json>('/life/near')
  const run = useTool()
  const [at, setAt] = useState(0)
  const [kept, setKept] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const rows: Json[] = data?.rows ?? []
  const row = rows[Math.min(at, rows.length - 1)]
  const scene = useMemo(() => ({ rows, at }), [data, at])
  const pick = (i: number) => { haptic.tap(); setAt(i); document.querySelectorAll('.near-card')[i]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }
  const protect = async () => {
    setBusy(true)
    let done = true
    for (const [i, line] of (row.care.now as string[]).slice(0, 3).entries()) done = Boolean((await run('add_task', { title: tr(line), crop: row.crop, day: addDays(todayIso(), i + 1), time: '07:00' }))?.card) && done
    if (done) { setKept([...kept, `${row.crop}${row.problem}`]); haptic.success() }
    setBusy(false)
  }
  const safe = row && kept.includes(`${row.crop}${row.problem}`)
  return <LifePage title={row ? tr(row.problem) : data?.placed ? t.nb_clear : t.lf_near} eyebrow={fmt(t.nb_eyebrow, { km: data?.reach ?? 60, days: data?.days ?? 21 })} hello={t.lv_h_near}
    scene={<Scene name="radar" state={scene} label={t.lf_near} onPick={(id) => pick(Number(id))} />}
    hud={data?.placed && <span className={`hud-pill ${rows.some((one) => one.mine) ? 'bad' : ''}`}><b>{rows.length}</b><small>{t.lv_n_count}</small></span>}
    main={row?.care && row.mine ? safe ? <button className="btn" onClick={() => go('calendar')}><Check size={20} />{t.lv_n_done}</button> : <button className="btn" disabled={busy} onClick={() => void protect()}>{busy ? <span className="spinner" /> : <ShieldCheck size={20} />}{t.lv_n_protect}</button> : <button className="btn" onClick={() => show('call')}><Video size={20} />{t.nb_checkMine}</button>}>
    {!data && <Loading rows={3} />}
    {data && !data.placed && <Empty art="pin" text={t.nb_noPlace}><button className="btn" onClick={() => go('profile')}>{t.profile}</button></Empty>}
    {data?.placed && !rows.length && <p className="body">{t.nb_clearNote}</p>}
    {rows.length > 0 && <div className="rail" role="group" aria-label={t.nb_all}>{rows.map((item, i) => <button type="button" key={i} data-level={item.level} className={`near-card ${i === at ? 'on' : ''}`} aria-pressed={i === at} onClick={() => pick(i)}>
      <span className="far"><i className="near-needle"><Navigation size={19} style={{ transform: `rotate(${item.turn - 45}deg)` }} /></i>{item.km}<small>km</small></span>
      <b>{tr(item.problem)}</b><small>{fmt(t.lv_n_who, { crop: cropName(item.crop), n: item.farmers })} · {dayText(item.last, language)}</small> <Demo on={item.demo} /></button>)}</div>}
    {row?.care && <><h2 className="subtitle">{row.mine ? t.nb_mine : t.nb_other}</h2>
      <ul className="do-list">{(row.care.now as string[]).map((line, i) => <li key={line}><i>{safe ? <Check size={17} /> : i + 1}</i>{tr(line)}</li>)}</ul>
      <details className="more-care"><summary>{t.lv_n_more}</summary><Care care={row.care} signs /></details></>}
    {row?.mine && <button className="btn soft block" onClick={() => show('call')}><Video size={18} />{t.nb_checkMine}</button>}
    <p className="tiny">{t.nb_private}</p>
  </LifePage>
}
