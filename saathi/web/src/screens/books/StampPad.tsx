import { useRef, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { useApp } from '../../state'
import { STAMPS, type Stamp } from './stamps'

/** Rubber stamps. A tap presses one on the chosen day, a drag carries it to any day of the page. */
export function StampPad({ ahead, onStamp, onOver }: { ahead: boolean; onStamp: (stamp: Stamp, day?: string) => void; onOver: (day: string | null) => void }) {
  const { t } = useApp()
  const [ghost, setGhost] = useState<{ stamp: Stamp; x: number; y: number } | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const carried = useRef(false)
  const dayAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-day]')?.dataset.day ?? null
  const end = () => { start.current = null; setGhost(null); onOver(null) }
  return <div className="dy-pad" role="group" aria-label={t.dy_padLabel}>{STAMPS.map((stamp) => {
    const Icon = stamp.icon
    const off = ahead && !stamp.plan
    return <button type="button" key={stamp.id} disabled={off} className={`dy-stamp ${ghost?.stamp === stamp ? 'lifted' : ''}`}
      onPointerDown={(event) => { start.current = { x: event.clientX, y: event.clientY }; carried.current = false; event.currentTarget.setPointerCapture(event.pointerId) }}
      onPointerMove={(event) => {
        if (!start.current) return
        if (!carried.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) < 12) return
        carried.current = true
        setGhost({ stamp, x: event.clientX, y: event.clientY })
        onOver(dayAt(event.clientX, event.clientY - 34))
      }}
      onPointerUp={(event) => { if (carried.current) { const day = dayAt(event.clientX, event.clientY - 34); if (day) onStamp(stamp, day); else haptic.warning() } end() }} onPointerCancel={end}
      onClick={() => { if (carried.current) { carried.current = false; return } onStamp(stamp) }}>
      <i><Icon size={24} strokeWidth={1.8} /></i><span>{t[`dy_s_${stamp.id}` as 'dy_s_water']}</span></button>
  })}{ghost && <span className="dy-ghost" style={{ left: ghost.x, top: ghost.y - 34 }} aria-hidden><ghost.stamp.icon size={28} /></span>}</div>
}
