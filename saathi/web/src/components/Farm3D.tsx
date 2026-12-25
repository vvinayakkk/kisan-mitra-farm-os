import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { FarmPlan, FarmScene } from '../farm3d/scene'

export interface FarmHandle { picture: () => string | undefined }

export const Farm3D = forwardRef<FarmHandle, { plan: FarmPlan; still?: boolean; className?: string; label: string }>(function Farm3D({ plan, still, className = '', label }, handle) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<FarmScene | null>(null)
  const latest = useRef(plan)
  latest.current = plan
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const shape = plan.points.map((p) => `${p.lat},${p.lon}`).join(';')
  useImperativeHandle(handle, () => ({ picture: () => scene.current?.picture() }))

  useEffect(() => {
    let live = true
    setReady(false)
    void import('../farm3d/scene').then(({ FarmScene }) => {
      if (!live || !host.current) return
      scene.current = new FarmScene(host.current, latest.current, still)
      scene.current.onReady = () => live && setReady(true)
    }).catch(() => live && setFailed(true))
    return () => {
      live = false
      scene.current?.dispose()
      scene.current = null
    }
  }, [shape, plan.sky, still])

  useEffect(() => {
    scene.current?.update({ crop: plan.crop, share: plan.share, layer: plan.layer })
  }, [plan.crop?.id, plan.share, plan.layer])

  return <div className={`farm3d ${ready ? 'ready' : ''} ${className}`} ref={host} role="img" aria-label={label} data-sky="day">
    {!ready && !failed && <span className="farm3d-wait" aria-hidden />}
  </div>
})
