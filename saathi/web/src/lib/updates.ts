import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { isNative } from './native'
import { newer } from './version'

export interface ApkRelease {
  version: string
  url: string
  notes?: string
}

const POLL_MS = 3 * 60 * 1000

async function nativeVersion(): Promise<string | null> {
  if (!isNative()) return null
  try {
    const { App } = await import('@capacitor/app')
    return (await App.getInfo()).version
  } catch {
    return '1.0.0'
  }
}

export async function openDownload(url: string): Promise<void> {
  if (!isNative()) {
    window.open(url, '_blank', 'noopener')
    return
  }
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url })
  } catch {
    window.location.href = url
  }
}

export function useUpdates(busy: boolean) {
  const [webReady, setWebReady] = useState(false)
  const [apk, setApk] = useState<ApkRelease | null>(null)
  const loaded = useRef<string | null>(null)
  const busyRef = useRef(busy)
  busyRef.current = busy

  const check = useCallback(async () => {
    const info = await api.appVersion().catch(() => null)
    if (!info) return
    loaded.current ??= info.build
    if (info.build !== loaded.current && info.build !== 'dev') {
      if (document.hidden && !busyRef.current) window.location.reload()
      else setWebReady(true)
    }
    const installed = await nativeVersion().catch(() => null)
    const release = info.apk as Partial<ApkRelease>
    if (installed && release.url && release.version && newer(release.version, installed)) setApk(release as ApkRelease)
  }, [])

  useEffect(() => {
    void check()
    const timer = window.setInterval(check, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [check])

  useEffect(() => {
    if (webReady && !busy && document.hidden) window.location.reload()
  }, [webReady, busy])

  return { webReady, apk, dismissApk: () => setApk(null), reload: () => window.location.reload() }
}
