import { useId } from 'react'
import { useApp } from '../state'
import { BODIES, type Friend } from './friends'

interface Props {
  size?: number
  level?: number
  speaking?: boolean
  still?: boolean
  label?: string
  /** Which look to draw; the farmer's own choice when left out. */
  friend?: Friend
}

export function Orb({ size = 200, level = 0, speaking = false, still = false, label = 'Mitra', friend }: Props) {
  const { friend: chosen, face } = useApp()
  const look = friend ?? chosen
  const id = useId().replace(/:/g, '')
  const halo = 1 + Math.min(level, 1) * 0.08
  return (
    <svg
      className={`orb ${still ? '' : 'floating'} ${speaking ? 'speaking' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-label={label}
    >
      <defs>
        <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <ellipse cx="100" cy="190" rx="60" ry="6" fill="#52734D" opacity="0.14" filter={`url(#${id}b)`} />
      <circle
        className="orb-halo"
        cx="100"
        cy="100"
        r="95"
        fill="#52734D"
        opacity="0.07"
        style={{ transform: `scale(${halo})`, transformOrigin: '100px 100px' }}
      />
      <g className="orb-body">{look !== 'own' ? BODIES[look](id) : <>
        <clipPath id={`${id}c`}><circle cx="100" cy="100" r="88" /></clipPath>
        <image className="orb-own" href={face ?? undefined} x="12" y="12" width="176" height="176" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}c)`} />
      </>}</g>
    </svg>
  )
}

export function OrbBadge({ size = 30 }: { size?: number }) {
  return (
    <span className="orb-badge" style={{ width: size, height: size }}>
      <Orb size={size + 10} still />
    </span>
  )
}
