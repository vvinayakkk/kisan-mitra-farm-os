import { useEffect, useMemo, useRef, useState } from 'react'
import { plotOf } from '../../components/Farm3D'
import { useKept } from '../../components/Kit'
import type { FarmScene, Layer, Mark, Pick } from '../../farm3d/scene'
import { api } from '../../lib/api'
import { todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import type { CropInfo, Field } from '../../lib/types'
import { useApp } from '../../state'

export type Mode = 'look' | 'grow' | 'work' | 'water' | 'plan' | 'weather' | 'soil'
export interface Placed { key: string; field: string; kind: string; lat: number; lon: number; cost?: number; [more: string]: any }
export interface Marked extends Mark { key: string; field: string; day: string; text?: string }

/** Everything the land screen's panels share: the 3D scene, what is drawn on it, and what the farmer keeps on it. */
export function useLand(field: Field) {
  const app = useApp()
  const { home, crops, toast, refresh, t } = app
  const scene = useRef<FarmScene>(null)
  const growing = home?.crops.filter((crop) => crop.field_id === field.id || (!crop.field_id && field.id === home.fields[0]?.id)) ?? []
  const mine = growing[0]
  const [mode, setMode] = useState<Mode>('look')
  const [cropId, setCropId] = useState(mine?.crop ?? '')
  const [day, setDay] = useState<number | null>(null)
  const [layer, setLayer] = useState<Layer>('farm')
  const [hour, setHour] = useState(() => Math.min(17, Math.max(8, new Date().getHours())))
  const [sky, setSky] = useState<string>(home?.weather?.now.sky ?? 'clear')
  const [flood, setFlood] = useState(0)
  const [thirst, setThirst] = useState(0)
  const [pick, setPick] = useState<Pick | null>(null)
  const [placing, setPlacing] = useState<string | null>(null)
  const [parts, setParts] = useState<{ crop: string; part: number }[] | null>(null)
  const marks = useKept<Omit<Marked, 'key' | 'id'>>('marks')
  const placed = useKept<Omit<Placed, 'key'>>('placed')
  const byId = useMemo(() => new Map(crops.map((crop) => [crop.id, crop])), [crops])
  const info: CropInfo | undefined = byId.get(cropId)
  const age = day ?? (cropId === mine?.crop ? Math.max(1, mine.age) : Math.round((info?.days ?? 100) * 0.7))
  const share = info ? Math.min(1, Math.round((age / info.days) * 40) / 40) : 0.5

  const plots = useMemo(() => {
    if (parts) return parts.flatMap((row) => plotOf(byId.get(row.crop), 0.72, row.part))
    if (!cropId && growing.length > 1) return growing.flatMap((crop) => plotOf(byId.get(crop.crop), Math.min(1, crop.age / crop.days), crop.acres))
    return plotOf(info, share)
  }, [parts, cropId, info, share, byId, growing.length])
  const here = useMemo(() => marks.rows.filter((mark) => mark.field === field.id).map((mark) => ({ ...mark, id: mark.key })) as Marked[], [marks.rows, field.id])
  const things = useMemo(() => placed.rows.filter((item) => item.field === field.id) as Placed[], [placed.rows, field.id])

  const note = async (text: string, crop = mine?.crop) => {
    await api.tool('add_diary', { text, crop, day: todayIso(), kind: 'work' })
    haptic.success()
    toast(t.ld_inDiary)
    await refresh()
  }
  const plan = async (title: string, day2: string, time = '07:00') => {
    await api.tool('add_task', { title, day: day2, time, crop: mine?.crop })
    haptic.success()
    toast(t.ld_inWork)
    await refresh()
  }
  const act = (run: () => Promise<unknown>) => void run().catch(() => toast(t.tryAgain))
  useEffect(() => { if (!pick) scene.current?.choose(null) }, [pick])

  return {
    ...app, field, scene, growing, mine, mode, setMode, cropId, setCropId, info, age, day, setDay, share, layer, setLayer, hour, setHour, sky, setSky, flood, setFlood, thirst, setThirst,
    pick, setPick, placing, setPlacing, parts, setParts, plots, byId, marks: here, saveMark: marks.save, dropMark: marks.drop, things, savePlaced: placed.save, dropPlaced: placed.drop, note, plan, act,
  }
}
export type LandState = ReturnType<typeof useLand>
export type Panel = { land: LandState }

/** Sides of the field in metres, and its longest run. */
export function sizeOf(field: Field) {
  const perLat = 110574
  const perLon = 111320 * Math.cos((field.lat * Math.PI) / 180)
  const xy = field.points.map((p) => [p.lon * perLon, p.lat * perLat])
  const sides = xy.map((a, i) => { const b = xy[(i + 1) % xy.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) })
  return { sides, round: sides.reduce((sum, side) => sum + side, 0), area: field.acres * 4046.86 }
}
