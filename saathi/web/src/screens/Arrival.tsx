import { MapPin, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Farm3D } from '../components/Farm3D'
import { LandMarker } from '../components/LandMarker'
import { Orb } from '../components/Orb'
import { api, ApiError } from '../lib/api'
import { cropArt, skyArt } from '../lib/art'
import { mandi } from '../lib/format'
import { whereAmI } from '../lib/native'
import type { Field, Json, Point, Profile } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/arrival.css'

const HELLO = [['Friend', 'en'], ['दोस्त', 'hi'], ['मित्र', 'mr'], ['বন্ধু', 'bn'], ['நண்பன்', 'ta'], ['మిత్రుడు', 'te'], ['ಸ್ನೇಹಿತ', 'kn'], ['സുഹൃത്ത്', 'ml'], ['મિત્ર', 'gu'], ['ਮਿੱਤਰ', 'pa'], ['ବନ୍ଧୁ', 'or']]
type Step = 'words' | 'place' | 'mark' | 'survey' | 'crops'

export function Arrival({ onDone }: { onDone: () => void }) {
  const { t, tr, setProfile, crops, cropName, refresh, toast, profile } = useApp()
  const [step, setStep] = useState<Step>('words')
  const [word, setWord] = useState(0)
  const [slide, setSlide] = useState(false)
  const [spot, setSpot] = useState<Point | null>(profile?.lat ? { lat: profile.lat, lon: profile.lon! } : null)
  const [asking, setAsking] = useState(false)
  const [town, setTown] = useState('')
  const [found, setFound] = useState<{ field: Field; survey: Json } | null>(null)
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])

  useEffect(() => {
    if (step !== 'words') return
    if (word < HELLO.length - 1) {
      const timer = window.setTimeout(() => setWord(word + 1), word === 0 ? 620 : 240)
      return () => window.clearTimeout(timer)
    }
    const timers = [window.setTimeout(() => setSlide(true), 380), window.setTimeout(() => setStep('place'), 760)]
    return () => timers.forEach(clearTimeout)
  }, [word, step])

  const locate = async () => {
    setAsking(true)
    const here = await whereAmI()
    setAsking(false)
    if (!here) return toast(t.locationOff)
    setSpot(here)
    setStep('mark')
  }
  const search = async () => {
    if (town.trim().length < 3) return
    setAsking(true)
    try {
      const place = await api.get<{ name: string; lat: number; lon: number }>(`/land/find?q=${encodeURIComponent(town.trim())}`)
      setSpot(place)
      setStep('mark')
    } catch {
      toast(t.placeNotFound)
    } finally {
      setAsking(false)
    }
  }
  const save = async (points: Point[]) => {
    setBusy(true)
    try {
      const result = await api.post<{ field: Field; survey: Json; profile: Profile }>('/fields', { points, name: t.myField })
      setFound(result)
      setProfile(result.profile)
      setStep('survey')
    } catch (error) {
      toast(error instanceof ApiError && error.status < 500 ? t.markAgain : t.noNetwork)
    } finally {
      setBusy(false)
    }
  }
  const finish = async () => {
    setBusy(true)
    await api.patchMe({ crops: chosen, onboarded: true }).then(setProfile).catch(() => undefined)
    await refresh()
    onDone()
  }

  if (step === 'words') return (
    <div className="arrival"><div className={`arrival-words ${slide ? 'slide' : ''}`}><span key={word} className="arrival-word" lang={HELLO[word][1]}>{HELLO[word][0]}</span></div></div>
  )
  if (step === 'place') return (
    <div className="page fill arrival-ask">
      <div className="head"><Orb size={104} move="run" /><h1 className="display">{t.whereTitle}</h1><p className="body">{t.whereBody}</p></div>
      <button className="btn block" disabled={asking} onClick={() => void locate()}>{asking ? <span className="spinner" /> : <MapPin size={19} />}{t.useLocation}</button>
      <div className="or"><span>{t.or}</span></div>
      <form className="search" onSubmit={(event) => { event.preventDefault(); void search() }}><Search size={18} /><input value={town} onChange={(event) => setTown(event.target.value)} placeholder={t.villageOrTown} aria-label={t.villageOrTown} enterKeyHint="search" /><button className="btn sm" disabled={town.trim().length < 3 || asking}>{t.find}</button></form>
      <div className="spacer" />
      <button className="btn ghost block" onClick={() => setStep('crops')}>{t.skipNow}</button>
    </div>
  )
  if (step === 'mark' && spot) return <LandMarker start={spot} fly busy={busy} onDone={(points) => void save(points)} extra={<button className="btn soft" disabled={busy} onClick={() => setStep('crops')}>{t.skipNow}</button>} />
  if (step === 'survey' && found) {
    const { survey, field } = found
    const facts: [string, string, string][] = [
      ['pin', survey.place?.village || survey.place?.district || t.myField, [survey.place?.district, survey.place?.state].filter(Boolean).join(', ')],
      ['map', fmt(t.acres, { n: field.acres }), t.landSize],
      ...(survey.soil ? [['soil', tr(survey.soil.texture.replaceAll('_', ' ')), fmt(t.soilPh, { n: survey.soil.ph })] as [string, string, string]] : []),
      ...(survey.weather ? [[skyArt(survey.weather.now.sky), `${Math.round(survey.weather.now.temp)}°`, t[`sky_${survey.weather.now.sky}` as 'sky_clear']] as [string, string, string]] : []),
      ...(survey.mandis?.[0] ? [['scale', mandi(survey.mandis[0].name), fmt(t.kmAway, { km: Math.round(survey.mandis[0].km) })] as [string, string, string]] : []),
    ]
    return <div className="reveal">
      <Farm3D className="reveal-farm" label={t.farm3d} plan={{ points: field.points, heights: field.height, share: 0.5, crop: null, sky: survey.weather?.now.sky, hour: new Date().getHours(), soil: survey.soil?.texture }} />
      <div className="reveal-panel"><h1 className="title">{t.landReady}</h1><div className="facts">{facts.map(([image, big, small], i) => <div key={i} style={{ animationDelay: `${300 + i * 160}ms` }}><Glyph of={image} /><b>{big}</b><small>{small}</small></div>)}</div>
        <button className="btn block" onClick={() => setStep('crops')}>{t.continue}</button></div>
    </div>
  }
  return (
    <div className="page fill">
      <div className="head"><h1 className="display">{t.cropsTitle}</h1><p className="body">{t.cropsBody}</p></div>
      <div className="crop-pick">{crops.map((crop) => { const on = chosen.includes(crop.id); return <button key={crop.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setChosen((list) => (on ? list.filter((id) => id !== crop.id) : [...list, crop.id]))}><Glyph of={cropArt(crop.id)} /><span>{cropName(crop.id)}</span></button> })}</div>
      <div className="sticky-cta"><button className="btn block" disabled={busy} onClick={() => void finish()}>{busy ? <span className="spinner" /> : t.startFarm}</button></div>
    </div>
  )
}
