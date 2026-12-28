import { ChevronRight, GitCompareArrows, Lightbulb, Plus, SplitSquareHorizontal, Sprout } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Tabs } from '../components/Kit'
import { Sheet } from '../components/Sheet'
import { Page, SearchBox, Section, Source } from '../components/Ui'
import { api } from '../lib/api'
import { cropArt } from '../lib/art'
import { monthShort, short } from '../lib/format'
import type { Json } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/crops.css'
import { Compare } from './crops/Compare'
import { CropPage } from './crops/CropPage'
import { cutMonths, sowMonths, usePrices, worth } from './crops/lib'
import { Mix } from './crops/Mix'
import { MyCrops } from './crops/MyCrop'
import { Wheel } from './crops/Wheel'

export { Calendar } from './crops/Calendar'

const TABS = ['mine', 'compare', 'mix', 'ideas'] as const
type Tab = (typeof TABS)[number]

export function Crops() {
  const { place, crops } = useApp()
  const info = crops.find((item) => item.id === place.crop)
  return info ? <CropPage info={info} /> : <CropHome key={place.view} />
}

function CropHome() {
  const { t, crops, cropName, place, home, go } = useApp()
  const [first, id = ''] = (place.view ?? '').split(':')
  const [tab, setTab] = useState<Tab>(TABS.find((item) => item === first) ?? 'mine')
  const [mine, setMine] = useState(id)
  const [peek, setPeek] = useState('')
  const [picks, setPicks] = useState<string[]>(() => [...new Set(home?.crops.length ? home.crops.map((crop) => crop.crop) : home?.profile.crops ?? [])].slice(0, 3))
  const [adding, setAdding] = useState(first === 'add')
  const [query, setQuery] = useState('')
  const below = useRef<HTMLDivElement>(null)
  useEffect(() => { if (TABS.includes(first as Tab)) { setTab(first as Tab); if (id) setMine(id) } if (first === 'add') setAdding(true) }, [place])
  const show = (next: Tab) => { setTab(next); window.setTimeout(() => below.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30) }
  const shown = crops.filter((item) => `${item.name} ${Object.values(item.names).flat().join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  const pick = (crop: string) => { setPicks((old) => (old.includes(crop) ? old : [...old.slice(-2), crop])); show('compare') }
  return (
    <Page title={t.myCrops} className="cr-home">
      <div className="cr-top">
        <Wheel picked={peek} onPick={(crop) => setPeek(crop === peek ? '' : crop)} onMine={(crop) => { setMine(crop); show('mine') }} />
        {peek && <Peek crop={peek} onCompare={() => pick(peek)} />}
      </div>
      <div ref={below} className="cr-below">
        <Tabs label={t.myCrops} value={tab} onChange={setTab} options={[['mine', t.cr_growing, Sprout], ['compare', t.cr_compare, GitCompareArrows], ['mix', t.cr_mix, SplitSquareHorizontal], ['ideas', t.cr_ideas, Lightbulb]]} />
        <div className="cr-tab">
          {tab === 'mine' && <><MyCrops open={mine} setOpen={setMine} onAdd={() => setAdding(true)} />{Boolean(home?.crops.length) && <button className="btn soft block" onClick={() => setAdding(true)}><Plus size={18} />{t.addCrop}</button>}</>}
          {tab === 'compare' && <Compare picks={picks} setPicks={setPicks} onMix={() => show('mix')} />}
          {tab === 'mix' && <Mix key={picks.join()} start={picks} />}
          {tab === 'ideas' && <GrowIdeas onPick={(crop) => go('crops', { crop })} />}
        </div>
      </div>
      <Sheet open={adding} onClose={() => setAdding(false)} label={t.addCrop}><h2 className="subtitle">{t.whichCrop}</h2><SearchBox value={query} onChange={setQuery} label={t.searchCrop} /><div className="crop-pick">{shown.map((item) => <button key={item.id} onClick={() => go('crops', { crop: item.id })}><Glyph of={cropArt(item.id)} /><span>{cropName(item.id)}</span></button>)}</div>{!shown.length && <p className="soft-line">{t.nothingFound}</p>}</Sheet>
    </Page>
  )
}

function Peek({ crop, onCompare }: { crop: string; onCompare: () => void }) {
  const { t, crops, cropName, language, go } = useApp()
  const { priceOf } = usePrices()
  const info = crops.find((item) => item.id === crop)
  if (!info) return null
  const sum = worth(info, priceOf(crop), 1)
  const names = (months: Set<number>) => [...months].map((month) => monthShort(month, language)).join(', ')
  return <div className="cr-peek card" style={{ '--tone': info.color } as React.CSSProperties} role="status">
    <div className="fc-head"><Glyph of={cropArt(crop)} size={48} /><div className="grow"><b>{cropName(crop)}</b><small>{fmt(t.cropDays, { n: info.days })}</small></div></div>
    <p className="small"><b>{t.sowing}</b> {names(sowMonths(info))}<br /><b>{t.harvest}</b> {names(cutMonths(info))}</p>
    <div className="figures"><div className="figure"><b>{short(info.cost_acre)}</b><small>{t.costAcre}</small></div><div className="figure"><b>{info.yield_q_acre.join('–')} q</b><small>{t.yieldAcre}</small></div><div className="figure"><b>{sum.left === null ? '—' : short(sum.left)}</b><small>{t.cr_leftAcre}</small></div></div>
    <div className="two"><button className="btn sm" onClick={() => go('crops', { crop })}>{t.cr_plan}</button><button className="btn soft sm" onClick={onCompare}>{t.cr_compare}</button></div>
  </div>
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
