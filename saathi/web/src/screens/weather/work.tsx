import { CalendarCheck, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'
import { haptic } from '../../lib/haptics'
import { useApp } from '../../state'

export interface Job { title: string; day: string; time?: string; crop?: string }

/** Saves work into the farmer's calendar at once and keeps the way back. */
export function useWork() {
  const { t, toast, refresh } = useApp()
  const [cards, setCards] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const add = async (jobs: Job[]) => {
    setBusy(true)
    const saved: string[] = []
    try {
      for (const job of jobs) {
        const { card } = await api.tool('add_task', { title: job.title.slice(0, 118), day: job.day, time: job.time ?? '07:00', ...(job.crop ? { crop: job.crop } : {}) })
        if (card) saved.push(card.id)
      }
      haptic.success()
      toast(t.wx_added)
    } catch { toast(t.tryAgain) }
    setCards(saved)
    setBusy(false)
    void refresh()
    return saved.length === jobs.length
  }
  const undo = async () => {
    try { await Promise.all(cards.map((id) => api.card(id, 'undo'))); setCards([]); toast(t.wx_undone); void refresh() } catch { toast(t.tryAgain) }
  }
  return { add, undo, busy, count: cards.length }
}

export function Added({ work }: { work: ReturnType<typeof useWork> }) {
  const { t, go } = useApp()
  if (!work.count) return null
  return <div className="wx-added" role="status"><button type="button" onClick={() => go('calendar')}><CalendarCheck size={18} />{t.wx_added}</button><button type="button" onClick={() => void work.undo()}><Undo2 size={16} />{t.wx_undo}</button></div>
}
