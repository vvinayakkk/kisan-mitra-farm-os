import { ChevronRight, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Sheet } from '../components/Sheet'
import { Page, SearchBox, Section, Source } from '../components/Ui'
import { api } from '../lib/api'
import { cropArt } from '../lib/art'
import { short } from '../lib/format'
import type { Json } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/crops.css'
import { CropPage } from './crops/CropPage'
import { MyCrops } from './crops/MyCrop'

export { Calendar } from './crops/Calendar'

export function Crops() {
  const { place, crops } = useApp()
  const info = crops.find((item) => item.id === place.crop)
  return info ? <CropPage info={info} /> : <CropHome key={place.view} />
}

function CropHome() {
  const { t, crops, cropName, place, home, go } = useApp()
  const [first, id = ''] = (place.view ?? '').split(':')
  const [mine, setMine] = useState(id)
  const [adding, setAdding] = useState(first === 'add')
  const [query, setQuery] = useState('')
  useEffect(() => { if (id) setMine(id); if (first === 'add') setAdding(true) }, [place])
  const shown = crops.filter((item) => `${item.name} ${Object.values(item.names).flat().join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Page title={t.myCrops} className="cr-home">
      <MyCrops open={mine} setOpen={setMine} onAdd={() => setAdding(true)} />
      {Boolean(home?.crops.length) && <button className="btn soft block" onClick={() => setAdding(true)}><Plus size={18} />{t.addCrop}</button>}
      <GrowIdeas onPick={(crop) => go('crops', { crop })} />
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.addCrop}><h2 className="subtitle">{t.whichCrop}</h2><SearchBox value={query} onChange={setQuery} label={t.searchCrop} /><div className="crop-pick">{shown.map((item) => <button key={item.id} onClick={() => go('crops', { crop: item.id })}><Glyph of={cropArt(item.id)} /><span>{cropName(item.id)}</span></button>)}</div>{!shown.length && <p className="soft-line">{t.nothingFound}</p>}</Sheet>
    </Page>
  )
}

function GrowIdeas({ onPick }: { onPick: (crop: string) => void }) {
  const { t, cropName, toast } = useApp()
  const [data, setData] = useState<Json | null>(null)
  const [busy, setBusy] = useState(false)
  const load = async () => { setBusy(true); await api.tool('what_to_grow').then((reply) => (reply.card ? setData(reply.card.data) : toast(t.nothingFound))).catch(() => toast(t.tryAgain)); setBusy(false) }
  const top = data ? Math.max(1, ...data.rows.map((row: Json) => row.profit)) : 1
  return <Section title={t.growTitle}>{!data ? <button className="idea" disabled={busy} onClick={() => void load()}><Glyph of="idea" /><span className="grow"><b>{t.growAsk}</b><small>{t.growAskNote}</small></span>{busy ? <span className="spinner dark" /> : <ChevronRight size={18} />}</button>
    : <>{data.rows.map((row: Json, i: number) => <button className="mandi" key={row.crop} onClick={() => onPick(row.crop)}><span className="rank">{i + 1}</span><Glyph of={cropArt(row.crop)} size={34} /><span className="grow"><b>{cropName(row.crop)}</b><span className="cr-mini"><i style={{ width: `${Math.max(2, (100 * Math.max(0, row.profit)) / top)}%`, background: 'var(--sage)' }} /></span><small>{fmt(t.cropDays, { n: row.days })} · {t.expense} {short(row.cost)}{row.soil_ok ? '' : ` · ${t.soilNotFit}`}</small></span><span className="mandi-price"><b>{short(row.profit)}</b><small>{fmt(t.badYear, { n: short(row.low) })}</small></span></button>)}<p className="tiny">{t.growCaution}</p><Source name={data.source.name} url={data.source.url} asOf={data.source.as_of} /></>}</Section>
}
