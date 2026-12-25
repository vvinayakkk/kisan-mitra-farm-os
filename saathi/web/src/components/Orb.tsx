import { useId } from 'react'

interface Props {
  size?: number
  level?: number
  speaking?: boolean
  still?: boolean
  label?: string
}

export function Orb({ size = 200, level = 0, speaking = false, still = false, label = 'Mitra' }: Props) {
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
        <radialGradient id={`${id}g`} cx="0.28" cy="0.2" r="0.95">
          <stop offset="0" stopColor="#F5FFE9" />
          <stop offset="0.55" stopColor="#CBDDB6" />
          <stop offset="1" stopColor="#8CA882" />
        </radialGradient>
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
      <g className="orb-body">
        <path d="M100 18 C100 6 101 -2 104 -10" stroke="#5F8352" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M103 -6 C84 -30 62 -22 58 -16 C70 0 92 4 103 -6Z" fill="#7FA36B" />
        <path d="M103 -8 C112 -34 138 -34 146 -28 C138 -8 118 0 103 -8Z" fill="#A5C68C" />
        <circle cx="100" cy="100" r="86" fill={`url(#${id}g)`} />
        <g className="orb-eyes">
          <ellipse cx="79" cy="97" rx="3.7" ry="5.6" fill="#354536" />
          <ellipse cx="121" cy="97" rx="3.7" ry="5.6" fill="#354536" />
          <circle cx="78" cy="95" r="1.5" fill="#fff" />
          <circle cx="120" cy="95" r="1.5" fill="#fff" />
        </g>
        <path className="orb-mouth" d="M94.8 107.7 Q100 113.8 105.2 107.7" fill="none" stroke="#354536" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="68" cy="108.6" rx="5.6" ry="2.4" fill="#9B8068" opacity="0.2" />
        <ellipse cx="132" cy="108.6" rx="5.6" ry="2.4" fill="#9B8068" opacity="0.2" />
      </g>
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
