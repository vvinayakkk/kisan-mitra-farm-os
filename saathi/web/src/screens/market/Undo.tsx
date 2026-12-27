import { useEffect, useState } from 'react'
import { useApp } from '../../state'

/** Says what was just saved and lets the farmer take it back for a few seconds. */
export function useUndo() {
  const { t } = useApp()
  const [now, setNow] = useState<{ text: string; back: () => Promise<unknown> } | null>(null)
  useEffect(() => {
    if (!now) return
    const timer = window.setTimeout(() => setNow(null), 7000)
    return () => window.clearTimeout(timer)
  }, [now])
  const bar = now && <div className="mk-undo" role="status"><span>{now.text}</span><button type="button" onClick={() => { void now.back(); setNow(null) }}>{t.undo}</button></div>
  return { bar, done: (text: string, back: () => Promise<unknown>) => setNow({ text, back }) }
}
