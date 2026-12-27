import { Camera, Download, ImageIcon, MessageCircle, Phone } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { cropArt, hintArt } from '../lib/art'
import { clock, dayText, rupee } from '../lib/format'
import { saveAccounts, saveRecords } from '../lib/files'
import { haptic } from '../lib/haptics'
import type { StringKey } from '../lib/i18n'
import { openLink } from '../lib/native'
import type { Card, Json, Scan } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp } from '../state'
import { Farm3D, plotOf } from './Farm3D'
import type { FarmScene } from '../farm3d/scene'
import { Glyph } from './Glyph'
import { ScanBoxes, ScanView, shrink } from './ScanView'

const LISTS: Record<string, StringKey> = { tasks: 'colTasks', diary: 'card_diary', money: 'moneyTitle', alerts: 'colAlerts', crops: 'colCrops', listings: 'colListings', checks: 'oldChecks', disease_nearby: 'nearbyTrouble' }

export function Rows({ rows }: { rows: Json[] }) {
  const { t, tr, language, cropName } = useApp()
  return <>{rows.map((row, i) => {
    const alert = Boolean(row.direction)
    const name = row.title ?? row.problem ?? row.text ?? row.item ?? row.name ?? (row.category && t[`cat_${row.category}` as 'cat_seed']) ?? (row.crop ? cropName(row.crop) : '')
    const title = alert ? fmt(row.direction === 'above' ? t.alertAbove : t.alertBelow, { crop: cropName(row.crop), price: rupee(row.price) }) : tr(String(name))
    const note = [row.day && dayText(row.day, language), row.time && clock(row.time, language), row.crop && !alert && cropName(row.crop), row.sown && dayText(row.sown, language)].filter(Boolean).join(' · ')
    const money = row.amount ?? (alert ? null : row.price)
    return <div className="mandi" key={row.id ?? i}><Glyph of={row.crop ? cropArt(row.crop) : hintArt(`${row.category ?? ''} ${title}`)} size={34} /><span className="grow"><b>{title}</b>{note && <small>{note}</small>}</span>{money ? <b>{row.kind === 'expense' ? '-' : ''}{rupee(money)}</b> : row.count ? <span className="pill-tag clay">{fmt(t.farmersCount, { n: row.count })}</span> : null}</div>
  })}</>
}

export const listTitle = (what: string) => LISTS[what] ?? 'colEntries'

export function Offers({ rows }: { rows: Json[] }) {
  const { t, tr, toast } = useApp()
  const [changed, setChanged] = useState<Record<string, string>>({})
  const answer = (id: string, step: 'accept' | 'decline') => api.post(`/offers/${id}/${step}`).then(() => setChanged((now) => ({ ...now, [id]: step === 'accept' ? 'accepted' : 'declined' }))).catch(() => toast(t.tryAgain))
  return <>{rows.map((row) => {
    const status = changed[row.id] ?? row.status
    return <div className="fc-offer" key={row.id}>
      <span className="row between"><b>{tr(row.item)}</b><span className="pill-tag">{t[`offer_${status}` as 'offer_sent']}</span></span>
      <small>{[row.received ? '' : t.yourOffer, row.farmer, row.village].filter(Boolean).join(' · ')}</small>
      {(row.text || row.price) && <p>{[row.text, row.price && rupee(row.price)].filter(Boolean).join(' · ')}</p>}
      {row.received && status === 'sent' && <div className="two"><button className="btn soft sm" onClick={() => void answer(row.id, 'decline')}>{t.no}</button><button className="btn sm" onClick={() => void answer(row.id, 'accept')}>{t.accept}</button></div>}
      {row.contact?.phone && <div className="two"><button className="btn soft sm" onClick={() => void openLink(`tel:${row.contact.phone}`)}><Phone size={15} />{row.contact.phone}</button><button className="btn sm whatsapp" onClick={() => void openLink(`https://wa.me/${row.contact.phone.replace(/\D/g, '')}`)}><MessageCircle size={15} />WhatsApp</button></div>}
    </div>
  })}</>
}

export function LandScene({ data }: { data: Json }) {
  const { t, tr, home, crops, cropName } = useApp()
  const field = home?.fields.find((item) => item.id === data.field_id)
  const info = crops.find((crop) => crop.id === data.crop)
  const [grown, setGrown] = useState(data.grow ? 0 : 1)
  useEffect(() => {
    if (!data.grow) return
    const timer = window.setInterval(() => setGrown((now) => (now >= 1 ? now : Math.min(1, now + 0.04))), 330)
    return () => window.clearInterval(timer)
  }, [data.grow])
  const days = info?.days ?? 100
  const share = data.grow ? grown : Math.min(1, (data.age ?? days * 0.7) / days)
  const age = Math.round(share * days)
  const farm = useRef<FarmScene>(null)
  const play = () => {
    if (data.look && data.look !== 'corner') farm.current?.look(data.look)
    if (data.work) farm.current?.run({ kind: data.work, wide: Math.max(1.6, Math.sqrt(data.acres * 4047) / 12) }, () => undefined)
    if (data.roots && farm.current) farm.current.dig({ x: farm.current.centre.x + 1.2, z: farm.current.centre.y + 1.6 })
  }
  return <>
    {field && <div className="fc-land"><Farm3D ref={farm} onReady={play} label={t.farm3d} plan={{ points: field.points, heights: field.height, soil: field.soil?.texture, plots: plotOf(info, Math.round(share * 25) / 25), layer: data.layer, sky: data.sky || home?.weather?.now.sky, hour: data.sky || data.work || data.roots ? 11 : new Date().getHours(), thirst: data.sky === 'heat' ? 0.7 : 0, flood: data.sky === 'storm' ? 0.45 : 0 }} /></div>}
    <div className="figures">
      <div className="figure"><b>{fmt(t.acres, { n: data.acres })}</b><small>{t.landSize}</small></div>
      {info && <div className="figure"><b>{cropName(info.id)}</b><small>{fmt(t.dayOf, { day: age, days })}</small></div>}
      {data.soil && <div className="figure"><b>{tr(data.soil.replaceAll('_', ' '))}</b><small>{fmt(t.soilPh, { n: data.ph })}</small></div>}
      {data.layer === 'height' && data.drop !== null && <div className="figure"><b>{data.drop} m</b><small>{t.slopeNote}</small></div>}
    </div>
  </>
}

export function FileCard({ data }: { data: Json }) {
  const { t, home, toast } = useApp()
  const save = () => (data.what === 'all' ? saveRecords() : saveAccounts(home?.entries ?? [])).catch(() => toast(t.tryAgain))
  return <button className="btn soft sm block" onClick={() => void save()}><Download size={16} />{t.download}</button>
}

const FRESH = 90000
const taken = new Set<string>()
const results = new Map<string, { picture: string; scan: Scan }>()

/** Live view that takes the photo by itself, so a farmer with full hands never has to touch the phone. */
export function PlantCamera({ card }: { card: Card }) {
  const { t, tr, language, refresh, toast } = useApp()
  const voice = useVoice()
  const kept = results.get(card.id)
  const [picture, setPicture] = useState(kept?.picture ?? '')
  const [scan, setScan] = useState<Scan | null>(kept?.scan ?? null)
  const [live, setLive] = useState(false)
  const [left, setLeft] = useState(5)
  const [on, setOn] = useState(() => !taken.has(card.id) && Date.now() - Date.parse(card.ts ?? '') < FRESH)
  const video = useRef<HTMLVideoElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const tell = useRef(voice.tell)
  tell.current = voice.tell

  const read = useCallback(async (photo: Blob) => {
    taken.add(card.id)
    setOn(false)
    setScan(null)
    try {
      const small = await shrink(photo)
      const shown = URL.createObjectURL(small)
      setPicture(shown)
      const reply: Json = await api.photo(small, card.data.crop ?? '', language)
      const found = (reply.scan ?? reply) as Scan
      results.set(card.id, { picture: shown, scan: found })
      setScan(found)
      haptic.success()
      void refresh()
      const name = found.care ? tr(found.care.name) : found.problem
      tell.current(!found.plant ? found.retake || t.notPlant : found.healthy ? t.plantHealthy : [name, ...(found.care?.now ?? []).slice(0, 2).map(tr)].filter(Boolean).join('. '))
    } catch {
      setPicture('')
      toast(t.photoFailed)
    }
  }, [card, language, refresh, t, toast, tr])

  const snap = useCallback(() => {
    const view = video.current
    if (!view?.videoWidth) return
    const canvas = Object.assign(document.createElement('canvas'), { width: view.videoWidth, height: view.videoHeight })
    canvas.getContext('2d')!.drawImage(view, 0, 0)
    canvas.toBlob((blob) => blob && void read(blob), 'image/jpeg', 0.92)
  }, [read])

  useEffect(() => {
    if (!on) return
    let stream: MediaStream | null = null
    let gone = false
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } } }).then((found) => {
      if (gone) return found.getTracks().forEach((track) => track.stop())
      stream = found
      if (video.current) video.current.srcObject = found
      setLeft(5)
      setLive(true)
    }).catch(() => setOn(false))
    return () => { gone = true; setLive(false); stream?.getTracks().forEach((track) => track.stop()) }
  }, [on])

  useEffect(() => {
    if (!live) return
    if (left === 0) return snap()
    const timer = window.setTimeout(() => setLeft(left - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [live, left, snap])

  return <>
    {on && <div className="shot live"><video ref={video} autoPlay playsInline muted />{live && left > 0 && <span className="shot-count">{left}</span>}</div>}
    {picture && <ScanBoxes picture={picture} scan={scan} busy={!scan} />}
    {picture && !scan && <p className="soft-line" role="status">{t.lookingAtPhoto}</p>}
    {scan && <ScanView scan={scan} />}
    {!on && !picture && <p className="small">{t.photoHint}</p>}
    <div className="two" style={{ marginTop: 12 }}>
      <button className="btn sm" onClick={() => { if (on) return snap(); setPicture(''); setScan(null); setLeft(5); setOn(true) }}><Camera size={16} />{t.takePhoto}</button>
      <button className="btn soft sm" onClick={() => file.current?.click()}><ImageIcon size={16} />{t.fromGallery}</button>
    </div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { const found = event.target.files?.[0]; if (found) void read(found); event.target.value = '' }} />
  </>
}

const ABOUT: Record<string, [StringKey, string]> = { name: ['yourName', 'person'], village: ['village', 'pin'], district: ['district', 'pin'], state: ['state', 'map'], land_acres: ['landAcres', 'map'], crops: ['myCrops', 'leaf'], irrigation: ['irrigation', 'water'], livestock: ['livestock', 'milk'], equipment: ['equipment', 'tractor'], age: ['age', 'clock'], gender: ['gender', 'person'] }

export function Details({ data }: { data: Json }) {
  const { t, cropName } = useApp()
  const rows = Object.entries(data.known as Json).filter(([key]) => ABOUT[key])
  return <>
    <div className="fc-about">{rows.map(([key, value]) => <div key={key} className={data.fresh.includes(key) ? 'fresh' : ''}><Glyph of={ABOUT[key][1]} size={34} /><span><small>{t[ABOUT[key][0]]}</small><b>{Array.isArray(value) ? value.map((crop) => cropName(crop)).join(', ') : String(value)}</b></span></div>)}</div>
    {data.missing.length > 0 && <p className="small fc-missing">{t.stillEmpty}: {data.missing.map((key: string) => t[ABOUT[key][0]]).join(', ')}</p>}
  </>
}
