import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { FarmPlan, FarmScene, Pick, Plot } from '../farm3d/scene'
import type { CropInfo } from '../lib/types'

export const plotOf = (info: CropInfo | undefined, share: number, part = 1): Plot[] => (info ? [{ crop: { id: info.id, model: info.model, color: info.color, spacing: info.spacing_cm }, share, part }] : [])

/** The farmer's own land in 3D. The ref gives the scene itself, for tools that work on it. */
export const Farm3D = forwardRef<FarmScene | null, { plan: FarmPlan; still?: boolean; className?: string; label: string; onPick?: (pick: Pick) => void; onReady?: () => void }>(function Farm3D({ plan, still, className = '', label, onPick, onReady }, handle) {
  const host = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState<FarmScene | null>(null)
  const latest = useRef({ plan, onPick, onReady })
  latest.current = { plan, onPick, onReady }
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const shape = plan.points.map((p) => `${p.lat},${p.lon}`).join(';')
  useImperativeHandle(handle, () => scene as FarmScene, [scene])

  useEffect(() => {
    let live = true
    let made: FarmScene | null = null
    setReady(false)
    void import('../farm3d/scene').then(({ FarmScene }) => {
      if (!live || !host.current) return
      made = new FarmScene(host.current, latest.current.plan, still)
      made.onReady = () => { if (live) { setReady(true); latest.current.onReady?.() } }
      made.onPick = (pick) => latest.current.onPick?.(pick)
      setScene(made)
    }).catch(() => live && setFailed(true))
    return () => {
      live = false
      made?.dispose()
      setScene(null)
    }
  }, [shape, still])

  useEffect(() => { scene?.update({ plots: plan.plots, layer: plan.layer, hour: plan.hour, marks: plan.marks, flood: plan.flood, thirst: plan.thirst }) }, [scene, plan.plots, plan.layer, plan.hour, plan.marks, plan.flood, plan.thirst])
  useEffect(() => { if (scene && plan.sky && scene.plan.sky !== plan.sky) scene.hit(plan.sky as 'clear') }, [scene, plan.sky])

  return <div className={`farm3d ${ready ? 'ready' : ''} ${className}`} ref={host} role="img" aria-label={label} data-sky="day">
    {!ready && !failed && <span className="farm3d-wait" aria-hidden />}
  </div>
})
