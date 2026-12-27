import { Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useKept } from '../../components/Kit'
import { api, useData } from '../../lib/api'
import { addDays, dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { Entry, Json } from '../../lib/types'
import { fmt, useApp } from '../../state'
import '../../styles/books.css'

type Row<T> = T & { key: string; at?: string }

/** Kept rows that change on screen at once and are saved one after another behind it. */
export function useQuick<T extends Json>(kind: string) {
  const { rows, loaded, save, drop } = useKept<T>(kind)
  const [over, setOver] = useState<Record<string, T | null>>({})
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const calls = useRef({ save, drop })
  calls.current = { save, drop }
  const now = useMemo(() => {
    const map = new Map<string, Row<T>>(rows.map((row) => [row.key, row as Row<T>]))
    Object.entries(over).forEach(([key, value]) => (value ? map.set(key, { ...value, key }) : map.delete(key)))
    return map
  }, [rows, over])
  const put = useCallback((key: string, value: T | null) => {
    const { key: _key, at: _at, ...clean } = (value ?? {}) as Json
    setOver((old) => ({ ...old, [key]: value ? (clean as T) : null }))
    line.current = line.current.then(async () => {
      const kept = value ? await calls.current.save(clean as T, key) : (await calls.current.drop(key), key)
      if (!kept) setOver(({ [key]: _lost, ...rest }) => rest as Record<string, T | null>)
    })
  }, [])
  return { map: now, list: [...now.values()], loaded, put }
}

const gone = new Set<string>()

/** Every entry of the farmer. Home carries the newest 100, older ones come from the full record. */
export function useEntries() {
  const { home, refresh, toast, t } = useApp()
  const recent = home?.entries ?? []
  const { data: all } = useData<{ entries: Entry[] }>(recent.length >= 100 ? '/me/export' : null)
  const [fresh, setFresh] = useState<Entry[]>([])
  const [, redraw] = useState(0)
  const entries = useMemo(() => {
    const known = new Set(recent.map((entry) => entry.id))
    const oldest = recent.at(-1)?.day ?? ''
    const older = recent.length >= 100 ? (all?.entries ?? []).filter((entry) => entry.day <= oldest && !known.has(entry.id)) : []
    return [...fresh.filter((entry) => !known.has(entry.id)), ...recent, ...older].filter((entry) => !gone.has(entry.id)).sort((a, b) => b.day.localeCompare(a.day))
  }, [recent, all, fresh, gone.size])
  const add = async (tool: 'add_diary' | 'add_money' | 'add_harvest', input: Json, look: Partial<Entry>): Promise<string | null> => {
    const draft = { day: todayIso(), kind: 'work', ...look, id: `new-${crypto.randomUUID()}` } as Entry
    setFresh((old) => [draft, ...old])
    try {
      const { card, fact } = await api.tool(tool, input)
      if (!card) throw new Error(fact)
      const saved = card.data as Entry
      setFresh((old) => old.map((entry) => (entry.id === draft.id ? saved : entry)))
      void refresh()
      return saved.id
    } catch {
      setFresh((old) => old.filter((entry) => entry.id !== draft.id))
      toast(t.tryAgain)
      return null
    }
  }
  const remove = async (id: string) => {
    if (id.startsWith('new-')) return false
    gone.add(id)
    redraw((n) => n + 1)
    try { await api.del(`/entries/${id}`); void refresh(); return true } catch { gone.delete(id); redraw((n) => n + 1); toast(t.tryAgain); return false }
  }
  const again = (entry: Entry) => entry.amount
    ? add('add_money', { kind: entry.kind, amount: entry.amount, category: entry.category || 'other', crop: entry.crop || null, note: entry.text ?? '', day: entry.day }, entry)
    : entry.kind === 'harvest' ? add('add_harvest', { crop: entry.crop, quantity: entry.qty, unit: entry.unit, day: entry.day }, entry)
      : add('add_diary', { text: entry.text, crop: entry.crop || null, kind: entry.kind, day: entry.day }, entry)
  return { entries, add, remove, again, loaded: Boolean(home) }
}

/** One line at the bottom that says what was saved and can take it back. */
export function useUndo(): [ReactNode, (text: string, back: () => unknown) => void] {
  const { t } = useApp()
  const [last, setLast] = useState<{ text: string; back: () => unknown } | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const show = useCallback((text: string, back: () => unknown) => {
    haptic.success()
    setLast({ text, back })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setLast(null), 7000)
  }, [])
  return [last && <div className="bk-undo" role="status"><span>{last.text}</span><button type="button" onClick={() => { void last.back(); setLast(null) }}><Undo2 size={16} />{t.undo}</button></div>, show]
}

export function useRemind() {
  const { t, toast, refresh, language } = useApp()
  return async (title: string, day: string) => {
    try {
      const { card } = await api.tool('add_task', { title: title.slice(0, 118), day, time: '09:00' })
      if (!card) throw new Error()
      toast(`${t.reminderSaved} · ${dayText(day, language)}`)
      void refresh()
      return true
    } catch { toast(t.tryAgain); return false }
  }
}

/** A date with quick steps from today. */
export function WhenPick({ label, value, onChange, steps = [3, 7, 15, 30], past = false }: { label: string; value: string; onChange: (day: string) => void; steps?: number[]; past?: boolean }) {
  const { t } = useApp()
  return <div className="bk-when" role="group" aria-label={label}><label className="input"><span>{label}</span><input type="date" value={value} max={past ? todayIso() : undefined} min={past ? undefined : todayIso()} onChange={(event) => onChange(event.target.value)} /></label>
    <div>{steps.map((n) => { const day = addDays(todayIso(), past ? -n : n); return <button type="button" key={n} aria-pressed={value === day} className={value === day ? 'on' : ''} onClick={() => onChange(day)}>{n === 0 ? t.today : past && n === 1 ? t.bk_yesterday : fmt(past ? t.bk_ago : t.bk_inDays, { n })}</button> })}</div></div>
}
