import '../styles/call.css'
import { CameraOff, ChevronDown, Flashlight, FlashlightOff, Mic, MicOff, PhoneOff, SwitchCamera } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FarmCard } from '../components/Cards'
import { moveFor } from '../components/friends'
import { Orb } from '../components/Orb'
import { ScanBoxes, ScanView } from '../components/ScanView'
import { api } from '../lib/api'
import { Eye, placeBox } from '../lib/eye'
import { haptic } from '../lib/haptics'
import type { Json, Scan } from '../lib/types'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'

const LOOKS = 24

/** A video call with Mitra: the camera stays open, every question goes out with what it shows at that moment. */
export function Call() {
  const { t, language } = useApp()
  const { phase, level, items, call, leave, direct, end, tap, send, eye, scan, clearScan, lead, cut } = useVoice()
  const video = useRef<HTMLVideoElement>(null)
  const camera = useRef<Eye | null>(null)
  const [ready, setReady] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [mirror, setMirror] = useState(false)
  const [light, setLight] = useState(false)
  const [canLight, setCanLight] = useState(false)
  const [glance, setGlance] = useState<Json | null>(null)
  const [shot, setShot] = useState('')
  const [shut, setShut] = useState('')
  const [seconds, setSeconds] = useState(0)
  const first = useRef(items.at(-1)?.id ?? '')
  const latest = useRef({ phase, language, open: false })

  const start = items.findIndex((item) => item.id === first.current) + 1
  const mine = items.slice(start)
  const asked = mine.findLastIndex((item) => item.kind === 'user')
  const talk = mine.slice(Math.max(0, asked))
  const card = talk.findLast((item) => item.kind === 'card')
  const said = asked >= 0 ? mine[asked] : undefined
  const reply = talk.findLast((item) => item.kind === 'mitra' || item.kind === 'notice')
  const sheet = scan ? `scan${shot}` : card?.id ?? ''
  const open = Boolean(sheet) && shut !== sheet
  latest.current = { phase, language, open }

  const opening = useCallback(async (flip = false) => {
    const now = camera.current
    if (!now) return
    try {
      await (flip ? now.flip() : now.open())
      setBlocked(false); setReady(true); setMirror(!now.facing); setCanLight(now.canLight); setLight(false); setGlance(null)
    } catch { setBlocked(true) }
  }, [])

  useEffect(() => {
    const now = new Eye(video.current!)
    camera.current = now
    eye.current = async () => {
      const picture = await now.picture()
      setGlance(null)
      if (picture) setShot((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(picture) })
      return picture
    }
    clearScan()
    void opening()
    call(t.cl_hello, () => now.thumbnail())
    const clock = window.setInterval(() => setSeconds((n) => n + 1), 1000)
    const wake = () => { if (!document.hidden && camera.current) void opening() }
    document.addEventListener('visibilitychange', wake)
    return () => { document.removeEventListener('visibilitychange', wake); window.clearInterval(clock); eye.current = null; leave(); now.close(); camera.current = null; clearScan(); cut(first.current) }
  }, [])

  // While nobody talks, Mitra looks by itself each time the camera rests on something new.
  useEffect(() => {
    let [busy, live, looks] = [false, true, 0]
    const timer = window.setInterval(async () => {
      const now = camera.current
      const { phase, language, open } = latest.current
      if (now && now.moved > 34) setGlance(null)
      if (busy || open || document.hidden || !now?.fresh || looks >= LOOKS || (phase !== 'listening' && phase !== 'idle')) return
      busy = true
      looks += 1
      try {
        const picture = await now.picture()
        if (!picture) return
        const form = new FormData()
        form.append('image', picture, 'look.jpg')
        form.append('language', language)
        const seen = await api.form<Json>('/call/look', form)
        if (live && now.moved < 34) { setGlance(seen); if (seen.box) haptic.tap() }
      } catch { looks += 10 } finally { busy = false }
    }, 1100)
    return () => { live = false; window.clearInterval(timer) }
  }, [])

  const size = video.current && ready ? { wide: video.current.videoWidth || 1, high: video.current.videoHeight || 1 } : null
  const frame = video.current ? { wide: video.current.clientWidth, high: video.current.clientHeight } : null
  const box = glance?.box && size && frame ? placeBox(glance.box, size, frame) : null
  const status = t[`status_${phase}`]
  const move = phase === 'listening' ? 'listen' : phase === 'thinking' ? 'think' : phase === 'speaking' ? moveFor(card?.kind === 'card' ? card.card.kind : undefined) : 'wave'
  const asks = glance?.thing === 'label' ? [t.cl_askLabel, t.cl_askWhat] : glance?.thing === 'bill' ? [t.cl_askBill, t.cl_askWhat] : glance?.thing === 'plant' || glance?.thing === 'insect' ? [t.cl_askSick, t.cl_askTask] : [t.cl_askWhat, t.cl_askSick]
  const quiet = phase === 'listening' || phase === 'idle'

  return <div className="call" role="dialog" aria-modal="true" aria-label={t.cl_title}>
    <header className="call-top">
      <button className={`call-mitra ${phase}`} style={{ '--level': level } as React.CSSProperties} onClick={tap} aria-label={status}><Orb size={74} level={level} move={move} /></button>
      <span className="call-name grow"><b>Mitra</b><small>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · ${status}`}</small></span>
      {canLight && <button className="call-round" onClick={() => { void camera.current?.light(!light); setLight(!light) }} aria-label={t.cl_light} aria-pressed={light}>{light ? <FlashlightOff size={20} /> : <Flashlight size={20} />}</button>}
      <button className="call-round" onClick={() => void opening(true)} aria-label={t.cl_flip}><SwitchCamera size={20} /></button>
    </header>

    <div className="call-view">
      <video ref={video} className={`${ready ? 'ready' : ''} ${mirror ? 'mirror' : ''}`} autoPlay playsInline muted />
      {!ready && !blocked && <div className="call-wait"><span className="spinner" /></div>}
      {blocked && <div className="call-wait"><CameraOff size={34} /><p>{t.cl_blocked}</p><button className="btn soft" onClick={() => void opening()}>{t.cl_again}</button></div>}
      {box && !open && <div className="call-box" style={mirror ? { ...box, left: frame!.wide - box.left - box.width } : box}><span>{glance!.name}</span></div>}
      {phase === 'thinking' && !open && <span className="call-scan" aria-hidden />}
    </div>

    <div className="call-low">
      {open && <section className="call-sheet"><button className="call-shut" onClick={() => { setShut(sheet); clearScan() }} aria-label={t.close}><ChevronDown size={22} /></button>
        <div className="call-sheet-in">{scan ? <><ScanBoxes picture={shot} scan={scan as Scan} busy={false} /><ScanView scan={scan as Scan} /></> : card?.kind === 'card' && <FarmCard card={card.card} />}</div></section>}
      <div className="call-words" aria-live="polite">
        {said && 'text' in said && <p className="mine">{said.text}</p>}
        <p>{phase === 'thinking' ? lead || t.cl_looking : reply && 'text' in reply ? reply.text : said ? t.cl_looking : t.cl_hello}</p>
        {direct && !said && <p className="mine">{t.cl_google}</p>}
        {!open && quiet && glance?.tip && <p className="tip">{glance.tip}</p>}
      </div>
      {!open && quiet && <div className="call-asks">{asks.map((ask) => <button key={ask} onClick={() => send(ask)}>{ask}</button>)}</div>}
      <div className="call-controls">
        <button className={`call-round big ${phase === 'listening' ? 'on' : ''}`} onClick={tap} aria-label={status} aria-pressed={phase === 'listening'}>{phase === 'idle' ? <MicOff size={24} /> : <Mic size={24} />}</button>
        <button className="call-round big stop" onClick={end} aria-label={t.endTalk}><PhoneOff size={26} /></button>
      </div>
    </div>
  </div>
}
