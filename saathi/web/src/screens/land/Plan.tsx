import { Columns3, Droplets, Fence, Factory, Home as House, Leaf, MapPin, PiggyBank, Plus, Sun, Trash2, TreeDeciduous, Warehouse, Waves, Flower2, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CropSelect, Slide, Stepper, useKept, Verdict } from '../../components/Kit'
import { Section } from '../../components/Ui'
import { rupee } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt } from '../../state'
import { sizeOf, type Panel, type Placed } from './useLand'

const ITEMS: [string, LucideIcon][] = [['pond', Waves], ['drip', Droplets], ['solarpump', Sun], ['tree', TreeDeciduous], ['shed', House], ['polyhouse', Factory], ['compost', Leaf], ['beehive', Flower2], ['tank', Warehouse], ['fence', Fence]]

export function Plan({ land }: Panel) {
  const { t, things, placing, setPlacing, field, scene } = land
  const label = (key: string) => (t as Record<string, string>)[key]
  const total = things.reduce((sum, item) => sum + (item.cost ?? 0), 0)
  const start = (kind: string) => {
    haptic.tap()
    if (kind !== 'fence' && kind !== 'drip') return setPlacing(placing === kind ? null : kind)
    land.act(() => land.savePlaced({ field: field.id, kind, lat: kind === 'fence' ? field.points[0].lat : field.lat, lon: kind === 'fence' ? field.points[0].lon : field.lon }))
  }
  return <>
    <p className="small muted">{t.ld_planNote}</p>
    <div className="land-jobs" role="group" aria-label={t.ld_addThing}>{ITEMS.map(([kind, Icon]) => <button key={kind} className={placing === kind ? 'on' : ''} aria-pressed={placing === kind} onClick={() => start(kind)}><span><Icon size={21} /></span>{label(`ld_item_${kind}`)}</button>)}</div>
    {placing && <Verdict icon={MapPin} title={t.ld_tapToPlace}><button className="btn soft sm" onClick={() => { const at = scene.current?.extreme(placing !== 'pond' ? true : false); if (at) land.act(async () => { await land.savePlaced({ field: field.id, kind: placing, lat: at.lat, lon: at.lon }); setPlacing(null) }) }}>{placing === 'pond' ? t.ld_atLowest : t.ld_atHighest}</button></Verdict>}
    {things.length > 0 && <Section title={t.ld_myPlan}>{things.map((item) => <Item key={item.key} item={item} land={land} />)}
      <Verdict tone="plain" icon={PiggyBank} title={total ? fmt(t.ld_planTotal, { n: rupee(total) }) : t.ld_enterCosts} /></Section>}
    <Split land={land} />
  </>
}

/** The plain sums for one planned thing; every size can be changed. */
function Item({ item, land }: { item: Placed } & Panel) {
  const { t, field, info } = land
  const label = (key: string) => (t as Record<string, string>)[key]
  const [draft, setDraft] = useState(item)
  const { round, area } = sizeOf(field)
  const set = (change: Partial<Placed>) => setDraft((old) => ({ ...old, ...change }))
  const keep = () => { const { key, ...rest } = draft; land.act(() => land.savePlaced(rest, key)) }
  const rowGap = draft.gap ?? Math.max(0.3, (info?.spacing_cm[0] ?? 90) / 100)
  const size = { long: draft.long ?? 15, broad: draft.broad ?? 10, deep: draft.deep ?? 3 }
  const line = item.kind === 'pond' ? fmt(t.ld_pondHolds, { n: Math.round(size.long * size.broad * size.deep * 1000).toLocaleString('en-IN'), mm: Math.round((size.long * size.broad * size.deep * 1000) / area) })
    : item.kind === 'drip' ? fmt(t.ld_dripPipe, { n: Math.round(area / rowGap).toLocaleString('en-IN') })
      : item.kind === 'fence' ? fmt(t.ld_fenceNeeds, { m: Math.round(round), posts: Math.ceil(round / (draft.gap ?? 3)), wire: Math.round(round * (draft.wires ?? 4)) })
        : item.kind === 'tree' ? fmt(t.ld_treesRound, { n: Math.floor(round / (draft.gap ?? 5)), m: draft.gap ?? 5 })
          : ['shed', 'polyhouse'].includes(item.kind) ? fmt(t.ld_covers, { n: size.long * size.broad, p: ((size.long * size.broad * 100) / area).toFixed(1) }) : ''
  return <details className="card land-item"><summary><b>{label(`ld_item_${item.kind}`)}</b><small>{line || t.ld_tapDetails}</small></summary>
    <div onPointerUp={keep} onKeyUp={keep}>
      {['pond', 'shed', 'polyhouse'].includes(item.kind) && <><Slide label={t.ld_long} value={size.long} min={2} max={80} show={(n) => `${n} m`} onChange={(long) => set({ long })} /><Slide label={t.ld_broad} value={size.broad} min={2} max={60} show={(n) => `${n} m`} onChange={(broad) => set({ broad })} /></>}
      {item.kind === 'pond' && <Slide label={t.ld_deep} value={size.deep} min={1} max={6} step={0.5} show={(n) => `${n} m`} onChange={(deep) => set({ deep })} />}
      {item.kind === 'drip' && <Slide label={t.ld_rowGap} value={rowGap} min={0.3} max={5} step={0.1} show={(n) => `${n.toFixed(1)} m`} onChange={(gap) => set({ gap })} />}
      {item.kind === 'tree' && <Slide label={t.ld_treeGap} value={draft.gap ?? 5} min={2} max={12} show={(n) => `${n} m`} onChange={(gap) => set({ gap })} />}
      {item.kind === 'fence' && <><Slide label={t.ld_postGap} value={draft.gap ?? 3} min={1} max={6} step={0.5} show={(n) => `${n} m`} onChange={(gap) => set({ gap })} /><Stepper label={t.ld_wires} value={draft.wires ?? 4} min={1} max={10} onChange={(wires) => set({ wires })} /></>}
      <label className="input"><span>{t.ld_myCost}</span><input inputMode="numeric" value={draft.cost ?? ''} onChange={(event) => set({ cost: Number(event.target.value.replace(/\D/g, '')) || undefined })} onBlur={keep} /></label>
      <button className="btn ghost sm danger" onClick={() => land.act(() => land.dropPlaced(item.key))}><Trash2 size={15} />{t.remove}</button>
    </div>
  </details>
}

/** Tries more than one crop side by side on the real field. */
function Split({ land }: Panel) {
  const { t, parts, setParts, field, cropName, mine, crops, profile } = land
  const saved = useKept<{ field: string; parts: { crop: string; part: number }[] }>('splits')
  const [adding, setAdding] = useState('')
  const own = useMemo(() => [...new Set([mine?.crop, ...(profile?.crops ?? [])].filter(Boolean) as string[])], [mine?.crop, profile?.crops])
  const rows = parts ?? []
  const whole = rows.reduce((sum, row) => sum + row.part, 0) || 1
  const add = (crop: string) => { haptic.tap(); setAdding(''); land.setLayer('farm'); setParts([...(rows.length ? rows : own.slice(0, 1).filter((id) => id !== crop).map((id) => ({ crop: id, part: 50 }))), { crop, part: 50 }].slice(-4)) }
  const kept = saved.rows.filter((row) => row.field === field.id)
  return <Section title={t.ld_splitTitle}><div className="card">
    <div className="land-strip" aria-hidden>{rows.map((row, i) => <i key={i} style={{ flexGrow: row.part }}><b>{cropName(row.crop)}</b>{((row.part / whole) * field.acres).toFixed(1)}</i>)}</div>
    {rows.map((row, i) => <div key={i} className="row land-row"><div className="grow"><Slide label={cropName(row.crop)} value={row.part} min={5} max={100} step={5} show={(n) => fmt(t.acres, { n: ((n / whole) * field.acres).toFixed(2) })} onChange={(part) => setParts(rows.map((old, k) => (k === i ? { ...old, part } : old)))} /></div><button className="icon-btn" aria-label={`${t.remove} ${cropName(row.crop)}`} onClick={() => setParts(rows.length > 1 ? rows.filter((_, k) => k !== i) : null)}><Trash2 size={17} /></button></div>)}
    {rows.length < 4 && <CropSelect value={adding} onChange={add} own={own} all={crops.map((crop) => crop.id)} />}
    {rows.length > 1 && <button className="btn soft sm" onClick={() => land.act(async () => { await saved.save({ field: field.id, parts: rows }); land.toast(t.saved) })}><Plus size={15} />{t.ld_keepPlan}</button>}
    {kept.map((row) => <div key={row.key} className="row between land-kept"><button className="link" onClick={() => setParts(row.parts)}><Columns3 size={15} />{row.parts.map((part) => cropName(part.crop)).join(' + ')}</button><button className="icon-btn" aria-label={t.remove} onClick={() => void saved.drop(row.key)}><Trash2 size={16} /></button></div>)}
  </div></Section>
}
