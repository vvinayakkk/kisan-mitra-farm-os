import { useEffect, useRef, useState } from 'react'
import type { LifeStage, Maker } from './stage'

export type SceneName = 'bill' | 'trader' | 'truck' | 'river' | 'health' | 'radar' | 'path' | 'loss' | 'radio' | 'talking' | 'home' | 'school' | 'packet' | 'season' | 'stroll'

const load = async (name: SceneName): Promise<[typeof LifeStage, Maker]> => {
  const [{ LifeStage }, trade, field, village] = await Promise.all([import('./stage'), import('./trade'), import('./field'), import('./village')])
  if (name === 'stroll') return [LifeStage, (await import('./stroll')).stroll]
  return [LifeStage, ({ ...trade, ...field, ...village } as unknown as Record<SceneName, Maker>)[name]]
}

/** One 3D picture. `state` changes move it; it is never rebuilt. */
export function Scene({ name, state, label, onPick, onStage, height = 300 }: { name: SceneName; state: object; label: string; onPick?: (id: string) => void; onStage?: (stage: LifeStage | null) => void; height?: number }) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<LifeStage | null>(null)
  const latest = useRef({ state, onPick, onStage })
  latest.current = { state, onPick, onStage }
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    void load(name).then(([Made, maker]) => {
      if (!live || !host.current) return
      stage.current = new Made(host.current, maker, latest.current.state)
      stage.current.onPick = (id) => latest.current.onPick?.(id)
      latest.current.onStage?.(stage.current)
      setReady(true)
    }).catch(() => undefined)
    return () => { live = false; latest.current.onStage?.(null); stage.current?.dispose(); stage.current = null; setReady(false) }
  }, [name])
  useEffect(() => { stage.current?.set(state) }, [state])
  return <div ref={host} className={`life-scene ${ready ? 'ready' : ''}`} style={{ height }} role="img" aria-label={label} />
}
