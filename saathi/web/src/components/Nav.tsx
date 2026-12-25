import { House, MessageCircle, Mic, PencilLine, PhoneOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { haptic } from '../lib/haptics'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'
import { Wordmark } from './Brand'
import { FEATURES } from './FeatureHub'
import { Orb } from './Orb'

export function Sidebar() {
  const { t, place, go, show } = useApp()
  const { begin } = useVoice()
  return <aside className="sidebar">
    <Wordmark />
    <button className="side-talk" onClick={() => { show('voice'); begin() }}><Orb size={44} still /><span><span className="strong" style={{ display: 'block' }}>{t.talkToMitra}</span><span className="tiny">{t.heroBody}</span></span></button>
    <button className="side-link" onClick={() => show('chat')}><PencilLine size={18} /> {t.preferType}</button>
    <nav className="side-nav">
      <button className={`side-link ${place.route === 'home' ? 'on' : ''}`} onClick={() => go('home')}><House size={18} /> {t.tabHome}</button>
      {FEATURES.map(([route, Icon, title]) => <button key={route} className={`side-link ${place.route === route ? 'on' : ''}`} aria-current={place.route === route ? 'page' : undefined} onClick={() => go(route)}><Icon size={18} /> {t[title]}</button>)}
    </nav>
  </aside>
}

/** True while the reader is moving down a page, so floating things can step aside. */
function useScrolled() {
  const [down, setDown] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const read = () => {
      const now = window.scrollY
      if (now < 40) setDown(false)
      else if (Math.abs(now - last) > 6) setDown(now > last)
      else return
      last = now
    }
    window.addEventListener('scroll', read, { passive: true })
    return () => window.removeEventListener('scroll', read)
  }, [])
  return down
}

export function MiniVoice({ docked = false, arriving = false }: { docked?: boolean; arriving?: boolean }) {
  const { t, show, overlay, place } = useApp()
  const { phase, level, items, end, tap, active } = useVoice()
  const small = useScrolled()
  if (docked ? !active : overlay) return null
  if (!active && place.route === 'forms' && place.view) return null
  if (!active) return (
    <button className={`voice-fab ${arriving ? 'arriving' : small ? 'small' : ''}`} data-tour="voice-fab" aria-label={t.askMitra} onClick={() => { haptic.press(); tap() }}>
      <span className="fab-orb"><Orb size={44} still /></span>
      <span className="fab-text"><span className="fab-title">{t.askMitra}</span><span className="fab-hint">{t.fabHint}</span></span>
      <span className="fab-mic"><Mic size={19} /></span>
    </button>
  )
  const last = items.findLast((item) => item.kind !== 'card')
  const caption = phase !== 'listening' && last && 'text' in last ? last.text : ''
  const status = t[`status_${phase}`]
  return <div className={`mini-voice ${docked ? 'docked' : ''} ${arriving || place.route === 'mark' ? 'on-top' : ''}`} role="region" aria-label={t.voiceEyebrow} aria-live="polite">
    <button className="mini-text" aria-label={`${t.talkToMitra}. ${caption}`} onClick={() => !arriving && show('voice')}>
      <span className="mini-status"><span className={`live-dot ${phase === 'listening' ? 'on' : ''}`} /><span className="mini-status-label">{status}</span></span>
      <span className="mini-caption">{caption}</span>
    </button>
    {last?.kind === 'notice'
      ? <button className="round mini-btn" aria-label={t.typeInstead} onClick={() => show('chat')}><MessageCircle size={16} /></button>
      : <span className="mini-wave" aria-hidden>{[0.48, 0.88, 0.6, 1].map((height, i) => <i key={i} style={{ height: `${3 + level * height * 13}px` }} />)}</span>}
    <button className={`round mini-btn ${phase === 'listening' ? 'sage' : ''}`} onClick={tap} aria-label={status} aria-pressed={phase === 'listening'}><Mic size={18} /></button>
    <button className="mini-end" onClick={end} aria-label={t.endTalk}><PhoneOff size={16} /><span>{t.endShort}</span></button>
  </div>
}
