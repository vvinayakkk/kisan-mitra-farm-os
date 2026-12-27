import { MessageCircle, Mic, MicOff, Minimize2, PhoneOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { FarmCard } from '../components/Cards'
import { DayAhead } from '../components/DayAhead'
import { moveFor } from '../components/friends'
import { Orb } from '../components/Orb'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'

function useClock() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((now) => now + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function Voice() {
  const { t, show, place } = useApp()
  const { phase, level, items, end, tap } = useVoice()
  const clock = useClock()
  const said = items.findLast((item) => item.kind === 'user')
  const from = said ? items.indexOf(said) : 0
  const cards = items.slice(from).filter((item) => item.kind === 'card')
  const quote = items.slice(from).findLast((item) => item.kind === 'mitra')
  const notice = items.slice(from).findLast((item) => item.kind === 'notice')
  const example = { market: t.ask1, price: t.ask2, weather: t.ask7, money: t.ask6, calendar: t.ask3, crops: t.ask4, schemes: t.ask5 }[place.route as string] ?? t.ask3
  const status = t[`status_${phase}`]
  const list = useRef<HTMLDivElement>(null)
  const latest = cards.at(-1)?.id
  const topic = cards.at(-1)
  const move = phase === 'listening' ? 'listen' : phase === 'thinking' ? 'think' : phase === 'speaking' ? moveFor(topic?.kind === 'card' ? topic.card.kind : undefined) : 'wave'
  useEffect(() => { if (latest) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [latest])
  return (
    <div className="voice" role="dialog" aria-modal="true" aria-label={t.voiceEyebrow}>
      <div className="voice-panel">
        <div className="voice-head">
          <span className={`live-dot ${phase === 'listening' ? 'on' : ''}`} />
          <span className="eyebrow grow" style={{ marginInlineStart: 10 }}>{t.voiceEyebrow}</span>
          <DayAhead />
          <button className="icon-btn" onClick={() => show(null)} aria-label={t.minimise}><Minimize2 size={21} /></button>
        </div>
        <div className="voice-scroll">
          {cards.length === 0 && <div className="voice-headline" style={{ whiteSpace: 'pre-line' }}>{t.voiceHeadline}</div>}
          <button className="orb-stage voice-orb" onClick={tap} aria-label={status}><Orb size={cards.length ? 120 : 220} level={level} move={move} /></button>
          <div className="voice-timer" style={cards.length ? { marginTop: 10 } : undefined}>{clock}</div>
          <div className="voice-status" aria-live="polite">{status}</div>
          {said && 'text' in said && <div className="voice-said"><span className="who">{t.youSaid}</span>{said.text}</div>}
          <div className={`voice-quote ${quote ? '' : 'dim'}`} style={said ? { marginTop: 10 } : undefined} aria-live="polite">{quote && 'text' in quote ? `“${quote.text}”` : `“${example}”`}</div>
          {notice && 'text' in notice && <div className="notice" style={{ marginTop: 10 }}>{notice.text}</div>}
          {cards.length > 0 && <div className="voice-cards" ref={list}>{cards.map((item) => item.kind === 'card' && <FarmCard key={item.id} card={item.card} />)}</div>}
        </div>
        <div className="voice-controls">
          <button className={`round ${phase === 'listening' ? 'sage' : ''}`} onClick={tap} aria-label={status} aria-pressed={phase === 'listening'}>{phase === 'idle' ? <MicOff size={22} /> : <Mic size={22} />}</button>
          <button className="round big clay" onClick={end} aria-label={t.endTalk}><PhoneOff size={26} /></button>
          <button className="round" onClick={() => show('chat')} aria-label={t.chat}><MessageCircle size={22} /></button>
        </div>
        <button className="btn ghost sm" onClick={() => show('chat')}>{t.typeInstead}</button>
        <p className="tiny center" style={{ marginTop: 8 }}>{t.voiceFoot}</p>
      </div>
    </div>
  )
}
