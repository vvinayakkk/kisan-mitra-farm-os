import { ArrowLeft, ArrowUp, AudioLines, Camera, Copy, History, LayoutGrid, Mic, RefreshCw, Square, SquarePen, Volume2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Mark } from '../components/Brand'
import { FarmCard } from '../components/Cards'
import { FeatureHub, featureSteps, PRIMARY } from '../components/FeatureHub'
import { MiniVoice } from '../components/Nav'
import { OrbBadge } from '../components/Orb'
import { Tour } from '../components/Tour'
import { speakOnce } from '../components/Ui'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'

export function Chat() {
  const { t, show, back, go, language, config, toast } = useApp()
  const { items, past, send, phase, begin, active, tap, clear } = useVoice()
  const [draft, setDraft] = useState('')
  const [hub, setHub] = useState(items.length === 0)
  const [old, setOld] = useState(false)
  const [more, setMore] = useState(false)
  const [step, setStep] = useState<number | null>(null)
  const steps = useMemo(() => featureSteps(t), [t])
  const log = useRef<HTMLDivElement>(null)
  const seen = useRef(items.length)
  useEffect(() => { if (items.length > seen.current) { setHub(false); setStep(null) } seen.current = items.length }, [items.length])
  useEffect(() => { log.current?.scrollTo({ top: hub ? 0 : log.current.scrollHeight, behavior: 'smooth' }) }, [items, phase, hub, old])
  const submit = (text = draft) => {
    if (!text.trim()) return
    send(text)
    setDraft('')
    setHub(false)
  }
  const listening = phase === 'listening'
  const who = <div className="who"><Mark size={16} /> Mitra</div>
  return (
    <div className="chat" role="dialog" aria-modal="true" aria-label="Mitra">
      <div className="chat-panel">
        <div className="chat-head">
          <button className="icon-btn" onClick={back} aria-label={t.back}><ArrowLeft size={22} /></button>
          <OrbBadge size={34} />
          <div className="subtitle grow">Mitra</div>
          <button className="icon-btn" onClick={() => { show('voice'); begin() }} aria-label={t.talkToMitra}><AudioLines size={21} /></button>
          <button className="icon-btn" onClick={() => { setStep(null); setHub(!hub) }} aria-label={t.featureTitle} aria-expanded={hub}><LayoutGrid size={20} /></button>
          <button className="icon-btn" onClick={() => { setStep(null); setHub(false); setOld(true) }} aria-label={t.oldTalks}><History size={20} /></button>
          <button className="icon-btn" onClick={() => { clear(); setStep(null); setOld(false); setHub(true) }} aria-label={t.newChat}><SquarePen size={20} /></button>
        </div>
        <div className={`chat-log ${hub ? 'chat-discover' : ''}`} ref={log} aria-live="polite" aria-relevant="additions">
          {hub ? <FeatureHub t={t} more={step === null ? more : step >= PRIMARY} onMore={setMore} onOpen={(route) => { setMore(false); go(route) }} onTour={() => { setMore(false); setStep(0) }} /> : <>
            {(old || items.length === 0) && past.map((item, i) => item.role === 'user' ? <div key={i} className="msg-user past">{item.text}</div> : <div key={i} className="msg-ai past">{who}<div>{item.text}</div></div>)}
            {items.map((item) => {
              if (item.kind === 'card') return <FarmCard key={item.id} card={item.card} stage={item === items.findLast((row) => row.kind === 'card')} />
              if (item.kind === 'user') return <div key={item.id} className="msg-user">{item.text}</div>
              if (item.kind === 'notice') return <div key={item.id} className="notice">{item.text}</div>
              return <div key={item.id} className="msg-ai">{who}<div>{item.text}</div>
                <div className="msg-tools">
                  <button aria-label={t.copy} onClick={() => void navigator.clipboard?.writeText(item.text).then(() => toast(t.copied))}><Copy size={16} /></button>
                  {config?.voice.tts && <button aria-label={t.readAloud} onClick={() => void speakOnce(item.text, language)}><Volume2 size={17} /></button>}
                  <button style={{ color: 'var(--forest)' }} onClick={() => submit(t.explainAgain)}><RefreshCw size={15} /> {t.explainOther}</button>
                </div></div>
            })}
            {phase === 'thinking' && <div className="msg-ai">{who}<span className="typing"><i /><i /><i /></span></div>}
            {items.length === 0 && phase === 'idle' && <div className="stack" style={{ marginTop: 'auto', gap: 8 }}><div className="eyebrow">{t.trySaying}</div>{[t.ask1, t.ask2, t.ask3, t.ask4].map((text) => <button key={text} className="chip" style={{ whiteSpace: 'normal', textAlign: 'start' }} onClick={() => submit(text)}>{text}</button>)}</div>}
          </>}
        </div>
        <MiniVoice docked />
        <form className="composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
          <button type="button" className="attach" onClick={() => go('doctor', { view: 'camera' })} aria-label={t.takePhoto} title={t.takePhoto}><Camera size={20} /></button>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={listening ? t.status_listening : t.askAnything} aria-label={t.askAnything} enterKeyHint="send" />
          {draft.trim() ? <button className="send" aria-label={t.send}><ArrowUp size={21} /></button>
            : <button type="button" className={`send ${listening ? 'listening' : ''}`} onClick={tap} aria-label={t.speak} aria-pressed={listening}>{listening && active ? <Square size={16} fill="#fff" /> : <Mic size={20} />}</button>}
        </form>
      </div>
      {hub && step !== null && <Tour steps={steps} activeIndex={step} onIndexChange={setStep} onDone={() => setStep(null)} />}
    </div>
  )
}
