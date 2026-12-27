import { BadgeIndianRupee, CalendarDays, Check, Droplets, PiggyBank, TestTube, Wallet, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { CropSelect, Stepper } from '../../components/Kit'
import { Source } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { short } from '../../lib/format'
import type { CropInfo } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { litresOf, soilFit, usePrices, worth } from './lib'

/** Up to three crops side by side on the same land, each measure as a race of bars. */
export function Compare({ picks, setPicks, onMix }: { picks: string[]; setPicks: (picks: string[]) => void; onMix: () => void }) {
  const { t, crops, home, cropName, go } = useApp()
  const { board, priceOf } = usePrices()
  const [acres, setAcres] = useState(home?.profile.land_acres || 1)
  const [open, setOpen] = useState('left')
  const rows = picks.map((id) => crops.find((crop) => crop.id === id)).filter((crop): crop is CropInfo => Boolean(crop))
  const soil = home?.fields[0]?.soil
  const lines: { key: string; icon: LucideIcon; name: string; why: string; low: boolean; value: (crop: CropInfo) => number | null; text: (value: number) => string }[] = [
    { key: 'left', icon: PiggyBank, name: t.cr_left, why: t.cr_whyLeft, low: false, value: (crop) => worth(crop, priceOf(crop.id), acres).left, text: short },
    { key: 'cost', icon: Wallet, name: t.cr_moneyIn, why: t.cr_whyCost, low: true, value: (crop) => crop.cost_acre * acres, text: short },
    { key: 'days', icon: CalendarDays, name: t.cr_daysField, why: t.cr_whyDays, low: true, value: (crop) => crop.days, text: String },
    { key: 'water', icon: Droplets, name: t.water, why: t.cr_whyWater, low: true, value: (crop) => litresOf(crop.water_mm, acres) / 1e5, text: (value) => fmt(t.cr_lakhL, { n: Math.round(value) }) },
    { key: 'income', icon: BadgeIndianRupee, name: t.cr_mayBring, why: t.cr_whyIncome, low: false, value: (crop) => worth(crop, priceOf(crop.id), acres).income, text: short },
  ]
  return <div className="cr-compare">
    <div className="cr-picks">{rows.map((crop) => <div key={crop.id} style={{ '--tone': crop.color } as React.CSSProperties}>
      <button type="button" className="cr-pick" aria-label={fmt(t.cr_openCrop, { crop: cropName(crop.id) })} onClick={() => go('crops', { crop: crop.id })}><Glyph of={cropArt(crop.id)} size={50} /><b>{cropName(crop.id)}</b></button>
      <button type="button" className="cr-x" aria-label={`${t.remove} ${cropName(crop.id)}`} onClick={() => setPicks(picks.filter((id) => id !== crop.id))}><X size={15} /></button></div>)}
    </div>
    {rows.length < 3 && <CropSelect value="" onChange={(id) => id && setPicks([...new Set([...picks, id])])} own={home?.profile.crops ?? []} all={crops.map((crop) => crop.id)} />}
    {rows.length > 0 && <>
      <Stepper label={t.landAcres} value={acres} step={0.25} min={0.25} onChange={setAcres} />
      <div className="card cr-race">{lines.map(({ key, icon: Icon, name, why, low, value, text }) => {
        const values = rows.map(value)
        const known = values.filter((item): item is number => item !== null)
        const top = Math.max(1, ...known.map(Math.abs))
        const best = known.length > 1 ? (low ? Math.min(...known) : Math.max(...known)) : null
        return <button type="button" key={key} aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)}>
          <span className="cr-race-name"><Icon size={18} />{name}</span>
          {rows.map((crop, i) => <span className="cr-bar" key={crop.id} aria-label={`${cropName(crop.id)} ${values[i] === null ? t.noPrice : text(values[i]!)}`}><i style={{ width: `${Math.max(3, (Math.abs(values[i] ?? 0) / top) * 100)}%`, background: (values[i] ?? 0) < 0 ? 'var(--clay)' : crop.color }} /><b>{values[i] === null ? '—' : text(values[i]!)}{values[i] === best && <Check size={14} strokeWidth={3} />}</b></span>)}
          {open === key && <small>{why}</small>}
        </button> })}
        <button type="button" onClick={() => go('land')}><span className="cr-race-name"><TestTube size={18} />{t.cr_soil}</span>{rows.map((crop) => { const fit = soilFit(crop, soil); return <span className="cr-soilrow" key={crop.id}><i style={{ background: crop.color }} />{cropName(crop.id)}<b className={fit === false ? 'bad' : ''}>pH {crop.ph.join('–')}{fit !== null && ` · ${fit ? t.cr_fits : t.cr_fitsNot}`}</b></span> })}{!soil?.ph && <small>{t.cr_soilUnknown}</small>}</button>
      </div>
      <p className="tiny">{t.growCaution}</p>
      <button className="btn soft block" onClick={onMix}>{t.cr_toMix}</button>
      {board && <Source name={board.source.name} url={board.source.url} asOf={board.as_of} />}
    </>}
  </div>
}
