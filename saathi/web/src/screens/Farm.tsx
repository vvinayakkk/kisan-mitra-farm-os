export { Land } from './land/Land'

import { useState } from 'react'
import { LandMarker } from '../components/LandMarker'
import { api, ApiError } from '../lib/api'
import { haptic } from '../lib/haptics'
import type { Point, Profile } from '../lib/types'
import { useApp } from '../state'

export function Mark() {
  const { t, home, profile, go, refresh, toast, setProfile } = useApp()
  const [busy, setBusy] = useState(false)
  const start = { lat: home?.fields[0]?.lat ?? profile?.lat ?? 20.59, lon: home?.fields[0]?.lon ?? profile?.lon ?? 78.96 }
  const save = async (points: Point[]) => {
    setBusy(true)
    try {
      const result = await api.post<{ profile: Profile }>('/fields', { points, name: `${t.myField}${home?.fields.length ? ` ${home.fields.length + 1}` : ''}` })
      setProfile(result.profile)
      await refresh()
      haptic.success()
      go('land')
    } catch (error) {
      toast(error instanceof ApiError && error.status < 500 ? t.markAgain : t.noNetwork)
    } finally {
      setBusy(false)
    }
  }
  return <LandMarker start={start} busy={busy} onDone={(points) => void save(points)} extra={<button className="btn soft" onClick={() => go('land')}>{t.cancel}</button>} />
}
