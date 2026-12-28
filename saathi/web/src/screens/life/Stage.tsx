import '../../styles/stage.css'
import { ArrowLeft, Flashlight, FlashlightOff, House, ImagePlus, Mic, PhoneOff, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { api } from '../../lib/api'
import { Eye } from '../../lib/eye'
import { haptic } from '../../lib/haptics'
import type { Json } from '../../lib/types'
import { useVoice } from '../../lib/voice'
import { useApp } from '../../state'

/** A page led by its moving picture. The bar below holds its main step and the talk about this page. */
export function LifePage({ title, eyebrow, scene, hud, over, main, hello, children, className = '' }: {
  title: string; eyebrow?: string; scene: ReactNode; hud?: ReactNode; over?: ReactNode; main?: ReactNode; hello: string; children?: ReactNode; className?: string
}) {
  const { t, back, go, show } = useApp()
  const { begin, tap, end, active, phase, level, items } = useVoice()
  const said = active ? items.findLast((item) => item.kind !== 'card') : undefined
  return <main className={`page farm-page life ${className}`}>
    <div className="life-stage">
      {scene}
      <header className="life-top"><button className="walk-round" onClick={back} aria-label={t.back}><ArrowLeft size={21} /></button><div className="life-hud">{hud}</div><button className="walk-round" onClick={() => go('home')} aria-label={t.tabHome}><House size={19} /></button></header>
      {over}
      {said && 'text' in said && <button className={`walk-line ${said.kind}`} onClick={() => show('voice')} aria-live="polite">{said.text}</button>}
    </div>
    <section className="life-sheet">
      <div className="life-title" data-tour="page"><h1 className="display">{title}</h1>{eyebrow && <p>{eyebrow}</p>}</div>
      {children}
    </section>
    <div className="life-dock">
      {main && <div className="life-main">{main}</div>}
      {active && <button className="walk-round" onClick={end} aria-label={t.endTalk}><PhoneOff size={19} /></button>}
      <button className={`life-mic ${active ? phase : ''} ${main ? '' : 'wide'}`} style={{ '--level': level } as CSSProperties} onClick={() => (active ? tap() : begin(undefined, hello))} aria-label={t.talkToMitra}><Mic size={26} />{!main && <span>{active ? t[`status_${phase}`] : t.lv_talk}</span>}</button>
    </div>
  </main>
}

/** The live camera, held over a paper or a packet. It takes the picture by itself once `want` rests in the frame. */
export function Scanner({ title, hint, want, frame = 'tall', onPhoto, onClose }: { title: string; hint: string; want?: string; frame?: 'tall' | 'wide' | 'field'; onPhoto: (photo: Blob) => void; onClose: () => void }) {
  const { t, language } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const eye = useRef<Eye | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'opening' | 'ready' | 'blocked'>('opening')
  const [canLight, setCanLight] = useState(false)
  const [light, setLight] = useState(false)
  const [words, setWords] = useState('')
  const done = useRef(false)
  const give = (photo: Blob | null) => { if (!photo || done.current) return; done.current = true; haptic.success(); onPhoto(photo) }
  const latest = useRef(give)
  latest.current = give
  useEffect(() => {
    const now = new Eye(video.current!)
    eye.current = now
    let [live, busy, looks] = [true, false, 0]
    now.open(true).then(() => { if (live) { setState('ready'); setCanLight(now.canLight) } }).catch(() => { if (live) setState('blocked') })
    const timer = window.setInterval(async () => {
      if (!want || busy || looks > 40 || document.hidden || !now.fresh) return
      busy = true; looks += 1
      try {
        const picture = await now.picture()
        if (!picture) return
        const form = new FormData()
        form.append('image', picture, 'look.jpg')
        form.append('language', language)
        const seen = await api.form<Json>('/call/look', form)
        if (!live) return
        if (seen.thing === want && !seen.tip) latest.current(picture)
        else setWords(seen.tip || (seen.thing === want ? '' : seen.name ?? ''))
      } catch { looks += 8 } finally { busy = false }
    }, 500)
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('keydown', key); now.close() }
  }, [])
  return <div className="scanner" role="dialog" aria-modal="true" aria-label={title}>
    <video ref={video} muted playsInline className={state === 'ready' ? 'ready' : ''} />
    <header><button className="call-round" onClick={onClose} aria-label={t.close}><X size={22} /></button><b className="grow">{title}</b>{canLight && <button className="call-round" aria-label={t.cl_light} aria-pressed={light} onClick={() => { void eye.current?.light(!light); setLight(!light) }}>{light ? <FlashlightOff size={20} /> : <Flashlight size={20} />}</button>}</header>
    <div className={`scanner-frame ${frame}`}><i /><i /><i /><i />{state === 'ready' && want && <u />}</div>
    <p className="scanner-hint">{state === 'blocked' ? t.cl_blocked : words || hint}</p>
    <footer><button className="call-round" onClick={() => file.current?.click()} aria-label={t.lf_gallery}><ImagePlus size={21} /></button><button className="scanner-shot" aria-label={t.takePhoto} onClick={() => (state === 'ready' ? void eye.current?.picture().then(give) : file.current?.click())} /><span className="call-round ghost" /></footer>
    <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { give(event.target.files?.[0] ?? null); event.target.value = '' }} />
  </div>
}

/** Where the farmer is in a job of a few steps; a step already reached can be opened again. */
export function Steps({ names, at, most, onPick }: { names: string[]; at: number; most: number; onPick: (at: number) => void }) {
  return <ol className="life-steps">{names.map((name, i) => <li key={name} className={i === at ? 'on' : i < most ? 'done' : ''}><button disabled={i > most} aria-current={i === at ? 'step' : undefined} onClick={() => onPick(i)}><i>{i + 1}</i><span>{name}</span></button></li>)}</ol>
}
