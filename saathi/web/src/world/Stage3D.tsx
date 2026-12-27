import { useEffect, useRef, useState } from 'react'
import type { Stage, StageSpec } from './stage'

/** A drawing of an idea in 3D. `focus` brings one numbered part close; tapping a part reports it. */
export function Stage3D({ spec, focus = -1, onPick, height = 320 }: { spec: StageSpec; focus?: number; onPick?: (index: number) => void; height?: number }) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const pick = useRef(onPick)
  const now = useRef(focus)
  pick.current = onPick
  now.current = focus
  const [ready, setReady] = useState(false)
  const key = JSON.stringify(spec)
  useEffect(() => {
    let live = true
    void import('./stage').then(({ Stage }) => {
      if (!live || !host.current) return
      stage.current = new Stage(host.current, JSON.parse(key) as StageSpec, (index) => pick.current?.(index))
      stage.current.focus(now.current)
      setReady(true)
    }).catch(() => undefined)
    return () => {
      live = false
      stage.current?.dispose()
      stage.current = null
    }
  }, [key])
  useEffect(() => { stage.current?.focus(focus) }, [focus])
  return <div className={`w3 ${ready ? 'ready' : ''}`} style={{ height }} ref={host} role="group" aria-label={spec.title} />
}
