import '../../styles/walk.css'
import { ArrowLeft, Bug, Camera, Check, Droplets, Flag, Footprints, Leaf, LocateFixed, LocateOff, Mic, Pause, Play, Sparkles, Sprout, SunMedium, Trash2, Undo2, Video, Wrench, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { shrink } from '../../components/ScanView'
import { Sheet } from '../../components/Sheet'
import { Section, speakOnce } from '../../components/Ui'
import { useKept, Verdict } from '../../components/Kit'
import { Scene } from '../../life3d/Scene'
import { api } from '../../lib/api'
import { dayText } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Json, Point } from '../../lib/types'
import { useVoice } from '../../lib/voice'
import { fmt, useApp } from '../../state'
import { KeptPhoto, sendPhoto } from './common'
import { clockOf } from './sums'

export const SIGHTS: [string, LucideIcon][] = [['sick', Leaf], ['pest', Bug], ['dry', SunMedium], ['wet', Droplets], ['weed', Sprout], ['broken', Wrench], ['good', Sparkles], ['note', Flag]]
type Step = [number, number]

const metres = (a: Step, b: Step) => Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180))
export const lengthOf = (track: Step[]) => track.reduce((sum, at, i) => (i ? sum + metres(track[i - 1], at) : 0), 0)

/** The land from above with the way walked and every pin on it. */
export function WalkMap({ points, track, pins, here, on, onPin }: { points: Point[]; track: Step[]; pins: Json[]; here?: Step | null; on?: string; onPin?: (id: string) => void }) {
  const placed = pins.filter((pin) => pin.lat)
  const close = points.length ? { lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length, lon: points.reduce((sum, p) => sum + p.lon, 0) / points.length } : null
  const near = !close || !here || metres([close.lat, close.lon], here) < 1500
  const spots: Step[] = [...points.map((p): Step => [p.lat, p.lon]), ...track, ...placed.map((pin): Step => [pin.lat, pin.lon]), ...(here && near ? [here] : [])]
  if (!spots.length) return null
  const [south, north] = [Math.min(...spots.map((s) => s[0])), Math.max(...spots.map((s) => s[0]))]
  const [west, east] = [Math.min(...spots.map((s) => s[1])), Math.max(...spots.map((s) => s[1]))]
  const flat = Math.cos((south * Math.PI) / 180)
  const size = Math.max((north - south), (east - west) * flat, 0.00008)
  const xy = ([lat, lon]: Step): [number, number] => [50 + (((lon - (west + east) / 2) * flat) / size) * 78, 50 - ((lat - (south + north) / 2) / size) * 78]
  const line = (steps: Step[]) => steps.map((step) => xy(step).map((n) => n.toFixed(1)).join(',')).join(' ')
  return <svg className="walk-map" viewBox="0 0 100 100" aria-hidden>
    {points.length > 2 && <polygon points={line(points.map((p): Step => [p.lat, p.lon]))} />}
    {track.length > 1 && <polyline points={line(track)} />}
    {placed.map((pin) => { const [x, y] = xy([pin.lat, pin.lon]); return <g key={pin.id} data-kind={pin.kind} className={pin.id === on ? 'on' : ''} onClick={() => onPin?.(pin.id)}><circle cx={x} cy={y} r="5.6" /><text x={x} y={y + 2.4}>{pins.indexOf(pin) + 1}</text></g> })}
    {here && near && <g className="me" transform={`translate(${xy(here).join(' ')})`}><circle r="8" /><circle r="3.6" /></g>}
  </svg>
}

/** Long walks keep every second step of the older half. */
const thin = (steps: Step[]) => (steps.length > 400 ? steps.filter((_, i) => i > 200 || i % 2 === 0) : steps)
/** One look at the photo tells which kind of pin it is. */
const lookAt = async (photo: Blob, language: string) => {
  const form = new FormData()
  form.append('image', await shrink(photo), 'look.jpg')
  form.append('language', language)
  return api.form<Json>('/call/look', form)
}

export function Walk() {
  const { t, tr, home, toast, refresh, language, back, show } = useApp()
  const { begin: talk, end, tap, active, phase, level, items } = useVoice()
  const field = home?.fields[0]
  const growing = home?.crops[0]
  const now = useKept<Json>('walk')
  const old = useKept<Json>('walks')
  const walk = now.rows.find((row) => row.key === 'now')
  const pins: Json[] = walk?.pins ?? []
  const [busy, setBusy] = useState(false)
  const [look, setLook] = useState('')
  const [open, setOpen] = useState<Json | null>(null)
  const [done, setDone] = useState<Json | null>(null)
  const paused = Boolean(walk?.stopped)
  const [text, setText] = useState('')
  const [writing, setWriting] = useState(false)
  const [here, setHere] = useState<Step | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [track, setTrack] = useState<Step[]>([])
  const file = useRef<HTMLInputElement>(null)
  const latest = useRef({ walk, track, here })
  latest.current = { walk, track, here }

  // Saves go one after the other, each on top of the one before, so two quick pins are both kept.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const save = (change: Json | ((walk: Json) => Json)) => {
    const next = queue.current.then(() => {
      const old = (latest.current.walk ?? {}) as Json
      const { key: _, kept_at: __, at: ___, ...rest } = { ...old, track: latest.current.track, ...(typeof change === 'function' ? change(old) : change) } as Json
      latest.current.walk = { ...rest, key: 'now' } as typeof walk
      return now.save(rest, 'now')
    })
    queue.current = next.catch(() => undefined)
    return next
  }
  const drop = async (pin: Json) => {
    const at = pins.findIndex((row) => row.id === pin.id)
    await save((walk) => ({ pins: walk.pins.filter((row: Json) => row.id !== pin.id) }))
    toast(t.wk_pinGone, () => save((walk) => ({ pins: [...walk.pins.slice(0, at), pin, ...walk.pins.slice(at)] })))
  }
  const cancel = async () => {
    const { key: _, at: __, ...old } = walk!
    if (active) end()
    await now.drop('now')
    toast(t.wk_dropped, async () => { await now.save(old as Json, 'now') })
  }
  const began = walk?.began as string | undefined
  useEffect(() => {
    if (!began) { setTrack([]); setSeconds(0); return }
    setTrack((mine) => (mine.length ? mine : ((latest.current.walk?.track ?? []) as Step[])))
    const tick = () => { const { rest = 0, stopped } = (latest.current.walk ?? {}) as Json; setSeconds(Math.max(0, ((stopped ? Date.parse(stopped) : Date.now()) - Date.parse(began)) / 1000 - rest)) }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [began])

  // The phone's own position draws the way; a step counts once it is longer than the usual error.
  useEffect(() => {
    if (!began || paused || !navigator.geolocation) return
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      setBlocked(false)
      const at: Step = [+coords.latitude.toFixed(6), +coords.longitude.toFixed(6)]
      setHere(at)
      if (coords.accuracy > 40) return
      setTrack((steps) => (!steps.length || metres(steps.at(-1)!, at) > Math.max(4, coords.accuracy / 4) ? thin([...steps, at]) : steps))
    }, () => setBlocked(true), { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 })
    return () => navigator.geolocation.clearWatch(watch)
  }, [began, paused])
  // ponytail: the way is kept every tenth step and with each pin, so a closed app loses a few metres at most.
  useEffect(() => { if (began && track.length && track.length % 10 === 0 && track.length !== (walk?.track?.length ?? 0)) queue.current = queue.current.then(() => api.put('/life/walk/track', { track })).catch(() => undefined) }, [track.length])

  // A pin spoken by voice has no place yet; the phone adds it here.
  const bare = pins.find((pin) => pin.lat === undefined && Date.now() - Date.parse(pin.at) < 90000)
  useEffect(() => { if (bare && here) void save((walk) => ({ pins: walk.pins.map((pin: Json) => (pin.id === bare.id ? { ...pin, lat: here[0], lon: here[1] } : pin)) })) }, [bare?.id, Boolean(here)])

  const begin = async () => {
    haptic.success(); setDone(null); setTrack([])
    latest.current.track = []
    await save({ began: new Date().toISOString(), crop: growing?.crop, pins: [], track: [], rest: 0, stopped: null })
    talk(undefined, t.wk_hello)
  }
  const add = async (kind: string, words = '', photo?: Blob) => {
    haptic.tap()
    const place = latest.current.here
    let shot: string | undefined
    if (photo) {
      setBusy(true)
      const spot: Record<string, string> = place ? { lat: String(place[0]), lon: String(place[1]) } : {}
      const [saved, seen] = await Promise.allSettled([sendPhoto<Json>('photos', photo, { about: 'walk', ...spot }, true), lookAt(photo, language)])
      if (saved.status === 'fulfilled') shot = saved.value.id
      if (seen.status === 'fulfilled') { kind = seen.value.sight ?? kind; words ||= seen.value.seen ?? '' }
      if (!shot && seen.status === 'rejected') { setBusy(false); return toast(t.tryAgain) }
    }
    await save((walk) => ({ began: walk.began ?? new Date().toISOString(), crop: walk.crop ?? growing?.crop, pins: [...((walk.pins ?? []) as Json[]), { id: crypto.randomUUID().slice(0, 6), kind, text: words.trim().slice(0, 140), at: new Date().toISOString(), lat: place?.[0] ?? null, lon: place?.[1] ?? null, photo: shot }] }))
    setBusy(false); setText(''); setWriting(false)
  }
  const pause = () => { const now = new Date().toISOString(); void save((walk) => (walk.stopped ? { rest: (walk.rest ?? 0) + (Date.now() - Date.parse(walk.stopped)) / 1000, stopped: null } : { stopped: now })) }
  const finish = async () => {
    setBusy(true)
    if (active) end()
    try {
      await save({ track, metres: Math.round(lengthOf(track)) })
      const { card } = await api.post<{ card: Json }>('/life/walk/finish')
      setDone(card)
      await Promise.all([now.drop('now').catch(() => undefined), old.reload(), refresh()])
      haptic.success()
      void speakOnce(card.data.say.join(' '), language)
    } catch { toast(t.tryAgain) } finally { setBusy(false) }
  }
  const undo = async () => { if (!done) return; try { await api.card(done.id, 'undo'); setDone(null); await Promise.all([now.reload(), old.reload(), refresh()]) } catch { toast(t.tryAgain) } }

  const sky = home?.weather?.now.sky ?? ''
  const crop = walk?.crop ?? growing?.crop
  const scene = useMemo(() => ({ pins: (done?.data.pins ?? pins).map(({ id, kind }: Json) => ({ id, kind })), crop, share: growing ? growing.age / growing.days : 0.75, hour: new Date().getHours(), rain: /rain|drizzle|storm/.test(sky), paused, look, fast: track.length > 6 }), [JSON.stringify(pins.map((pin) => pin.id + pin.kind)), done?.id, crop, growing?.age, sky, paused, look, track.length > 6])
  const far = Math.round(lengthOf(track))
  const said = active ? items.findLast((item) => item.kind !== 'card') : undefined
  const listening = phase === 'listening'
  const label = (pin: Json) => t[`wk_${pin.kind}` as 'wk_sick']
  const long = Boolean(began) && Date.now() - Date.parse(began!) > 6 * 3600e3
  const jobs: Json[] = done ? (home?.tasks ?? []).filter((task) => done.data.tasks?.includes(task.id)) : []
  const spots = field?.points ?? []

  return <main className={`page farm-page walk ${walk ? 'going' : ''}`}>
    <div className="walk-stage">
      <Scene name="stroll" state={scene} label={t.lf_walk} height={0} />
      <header className="walk-top">
        <button className="walk-round" onClick={back} aria-label={t.back}><ArrowLeft size={21} /></button>
        {walk ? <p className="walk-count"><b>{clockOf(seconds)}</b><span>{fmt(t.wk_metres, { n: far })}</span><span>{blocked ? <LocateOff size={15} /> : <LocateFixed size={15} />}</span></p> : <span className="grow" />}
        {walk && <button className="walk-round" onClick={pause} aria-label={paused ? t.wk_go : t.wk_pause}>{paused ? <Play size={19} /> : <Pause size={19} />}</button>}
      </header>
      {walk && spots.length > 2 && <div className="walk-corner"><WalkMap points={spots} track={track} pins={pins} here={here} on={look} onPin={setLook} /></div>}
      {!walk && !done && <div className="walk-words"><h1 className="display">{t.lf_walk}</h1><p>{t.wk_intro}</p></div>}
      {walk && said && 'text' in said && <p className={`walk-line ${said.kind}`} aria-live="polite">{said.text}</p>}
    </div>

    <section className="walk-sheet">
      {!walk && !done && <button className="btn block walk-go" onClick={() => void begin()}><Footprints size={20} />{t.wk_begin}</button>}
      {walk && <>
        <div className="walk-deck">
          <button className="walk-side" disabled={busy} onClick={() => file.current?.click()}>{busy ? <span className="spinner" /> : <Camera size={22} />}<span>{t.wk_photo}</span></button>
          <button className={`walk-mic ${active ? phase : ''}`} style={{ '--level': level } as React.CSSProperties} onClick={() => (active ? tap() : talk(undefined, t.wk_hello))} aria-label={t.wk_say}><Mic size={34} /></button>
          <button className="walk-side" onClick={() => show('call')}><Video size={22} /><span>{t.cl_show}</span></button>
        </div>
        <p className="walk-ask">{listening ? t.wk_say : active ? t[`status_${phase}`] : t.wk_sayNow}</p>
        <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { const photo = event.target.files?.[0]; if (photo) void add('note', '', photo); event.target.value = '' }} />
        <div className="walk-sights" role="group" aria-label={t.wk_say}>{SIGHTS.map(([kind, Icon]) => <button key={kind} disabled={busy} data-kind={kind} onClick={() => (kind === 'note' ? setWriting(true) : void add(kind))}><i><Icon size={20} /></i>{t[`wk_${kind}` as 'wk_sick']}</button>)}</div>
        {writing && <form className="life-ask row" onSubmit={(event) => { event.preventDefault(); if (text.trim()) void add('note', text) }}><input autoFocus aria-label={t.wk_say} value={text} maxLength={140} onChange={(event) => setText(event.target.value)} placeholder={t.wk_hint} /><button className="walk-round on" aria-label={t.save}><Check size={19} /></button></form>}
        {pins.length > 0 && <ol className="walk-pins">{pins.map((pin, i) => <li key={pin.id} data-kind={pin.kind} className={pin.id === look ? 'on' : ''}>
          <button className="walk-pin" onClick={() => setLook(look === pin.id ? '' : pin.id)}><b>{i + 1}</b>{pin.photo && <KeptPhoto id={pin.photo} alt={t.yourPhoto} />}<span className="grow"><b>{label(pin)}</b>{pin.text && <small>{pin.text}</small>}</span></button>
          <button className="icon-btn" aria-label={fmt(t.wk_drop, { n: i + 1 })} onClick={() => void drop(pin)}><Trash2 size={16} /></button>
        </li>)}</ol>}
        {long && <Verdict tone="warn" title={t.wk_long} />}
        <button className="btn block" disabled={busy} onClick={() => void finish()}><Flag size={18} />{t.wk_finish}</button>
        <button className="link walk-drop" onClick={() => void cancel()}>{t.wk_cancel}</button>
      </>}
      {done && !walk && <div className="walk-done">
        <h2 className="title">{t.wk_saved}</h2>
        <div className="walk-sum"><WalkMap points={spots} track={(done.data.track ?? []) as Step[]} pins={done.data.pins} on={look} onPin={setLook} /><p>{(done.data.track ?? []).length > 1 && <b>{fmt(t.wk_metres, { n: Math.round(lengthOf(done.data.track)) })}</b>}<b>{fmt(t.wk_pinsN, { n: done.data.pins.length })}</b></p></div>
        {jobs.length > 0 && <><h3 className="subtitle">{t.wk_planned}</h3><ul className="walk-jobs">{jobs.map((job) => <li key={job.id}><Check size={16} /><span className="grow">{tr(job.title)}</span></li>)}</ul></>}
        <div className="two"><button className="btn soft" onClick={() => void undo()}><Undo2 size={17} />{t.undo}</button><button className="btn" onClick={() => void begin()}><Footprints size={17} />{t.wk_again}</button></div>
      </div>}
      {!walk && old.rows.length > 0 && <Section title={t.wk_old}><div className="walk-old">{[...old.rows].reverse().slice(0, 8).map((row) => <button key={row.key} onClick={() => setOpen(row)}><WalkMap points={spots} track={(row.track ?? []) as Step[]} pins={row.pins} /><b>{dayText(row.began.slice(0, 10), language)}</b><small>{fmt(t.wk_pinsN, { n: row.pins.length })}</small></button>)}</div></Section>}
    </section>
    <Sheet open={Boolean(open)} onClose={() => setOpen(null)} label={open ? dayText(open.began.slice(0, 10), language) : ''}>{open && <div className="walk-done">
      <WalkMap points={spots} track={(open.track ?? []) as Step[]} pins={open.pins} />
      <ol className="walk-pins">{open.pins.map((pin: Json, i: number) => <li key={pin.id} data-kind={pin.kind}><span className="walk-pin"><b>{i + 1}</b>{pin.photo && <KeptPhoto id={pin.photo} alt={t.yourPhoto} />}<span className="grow"><b>{label(pin)}</b>{pin.text && <small>{pin.text}</small>}</span></span></li>)}</ol>
      <button className="btn soft block" onClick={() => { const { key, at: _, ...row } = open; setOpen(null); void old.drop(key).then(() => toast(t.wk_dropped, () => old.save(row as Json, key))) }}><X size={17} />{t.remove}</button>
    </div>}</Sheet>
  </main>
}
