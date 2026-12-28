import { House, Map as MapIcon, MessageCircle, Mic, PencilLine, PhoneOff, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { haptic } from '../lib/haptics'
import { useVoice } from '../lib/voice'
import { read, write } from '../lib/storage'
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
      <button className={`side-link ${place.route === 'land' ? 'on' : ''}`} onClick={() => go('land')}><MapIcon size={18} /> {t.landTitle}</button>
      <button className={`side-link ${place.route === 'profile' ? 'on' : ''}`} onClick={() => go('profile')}><UserRound size={18} /> {t.profile}</button>
    </nav>
  </aside>
}

/** Opens wide for a moment on each page, then steps aside so it never covers a control. */
/** The full button shows on the first few pages only; after that the face alone, so it never covers the page. */
function useAside(page: string) {
  const [aside, setAside] = useState(() => read('km.fabSeen', 0) > 2)
  useEffect(() => {
    const seen = read('km.fabSeen', 0)
    if (seen > 2) { setAside(true); return }
    write('km.fabSeen', seen + 1)
    setAside(false)
    const tuck = () => setAside(true)
    const timer = window.setTimeout(tuck, page === 'home' ? 6000 : 2200)
    window.addEventListener('scroll', tuck, { passive: true, once: true })
    return () => { window.clearTimeout(timer); window.removeEventListener('scroll', tuck) }
  }, [page])
  return aside
}

/** Slides away while the page is read downwards, back on the way up and at the very end. */
function useAway(page: string) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    setAway(false)
    let last = window.scrollY
    const look = () => {
      const now = window.scrollY
      if (Math.abs(now - last) < 8) return
      setAway(now > last && now > 40 && now + window.innerHeight < document.documentElement.scrollHeight - 40)
      last = now
    }
    window.addEventListener('scroll', look, { passive: true })
    return () => window.removeEventListener('scroll', look)
  }, [page])
  return away
}

export function MiniVoice({ docked = false, arriving = false }: { docked?: boolean; arriving?: boolean }) {
  const { t, show, overlay, place, touring } = useApp()
  const { phase, level, items, end, tap, active } = useVoice()
  const small = useAside(place.route)
  const away = useAway(place.route)
  if (touring || (docked ? !active : overlay)) return null
  if (!active && place.route === 'forms' && place.view) return null
  if (!active) return (
    <button className={`voice-fab ${arriving ? 'arriving' : small ? 'small' : ''} ${away && !arriving ? 'away' : ''}`} data-tour="voice-fab" aria-label={t.askMitra} onClick={() => { haptic.press(); tap() }}>
      <span className="fab-orb"><Orb size={44} /></span>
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
