import { useEffect, useState, type CSSProperties } from 'react'
import { useApp } from '../state'
import { picture, type Friend, type Move } from './friends'

interface Props {
  size?: number
  level?: number
  /** Only the face, not moving; for small places. */
  still?: boolean
  label?: string
  move?: Move
  /** Which character to show; the farmer's own choice when left out. */
  friend?: Friend
}

const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Orb({ size = 200, level = 0, still = false, label = 'Mitra', move = 'idle', friend }: Props) {
  const app = useApp()
  const who = friend ?? app.friend
  const first = picture(who, app.scarf, still ? 'face' : 'still')
  const wanted = still || calm ? first : picture(who, app.scarf, move)
  const [ready, setReady] = useState(first)
  useEffect(() => {
    let live = true
    const next = new Image()
    next.src = wanted
    void next.decode().then(() => live && setReady(wanted)).catch(() => undefined)
    return () => { live = false }
  }, [wanted])
  const shown = ready.includes(`${who}${app.scarf ? 'scarf' : ''}_`) ? ready : first
  return <span className={`orb ${who} ${still ? 'face' : ''}`} role="img" aria-label={label} style={{ '--size': `${size}px` } as CSSProperties}>
    {!still && <i className="orb-halo" style={{ transform: `scale(${1 + Math.min(level, 1) * 0.08})` }} />}
    <img key={shown} src={shown} alt="" draggable={false} />
  </span>
}

export function OrbBadge({ size = 30 }: { size?: number }) {
  return (
    <span className="orb-badge" style={{ width: size, height: size }}>
      <Orb size={size} still />
    </span>
  )
}
