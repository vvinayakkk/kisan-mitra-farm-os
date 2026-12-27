import { CloudHail, CloudRain, Droplets, Flame, Bug, SunDim, Waves, type LucideIcon } from 'lucide-react'
import { Slide, Stepper } from '../../components/Kit'
import { Icon } from '../../components/Glyph'
import { cropArt } from '../../lib/art'
import { rupee } from '../../lib/format'
import { fmt, useApp } from '../../state'
import { WhenPick } from '../books/keep'
import { CAUSES, GENDERS, kindOf, past, STATES, WATERS, type Box } from './ask'

const SIGNS: Record<string, LucideIcon> = { fm_flood: Waves, fm_hail: CloudHail, fm_heavy: CloudRain, fm_dry: SunDim, fm_pest: Bug, fm_fire: Flame, fm_well: Droplets, fm_bore: Droplets, fm_canal: Waves, fm_pond: Waves, fm_rain: CloudRain }

/** The big input that fits the question. `done` moves on when one tap is the whole answer. */
export function Answer({ field, value, set, done }: { field: Box; value: string; set: (value: string) => void; done: (value: string) => void }) {
  const { t, tr, crops, cropName, home } = useApp()
  const kind = kindOf(field)
  const label = tr(field.label)
  const digits = (text: string, dot = false) => text.replace(dot ? /[^\d.]/g : /\D/g, '')
  const tiles = (rows: readonly (readonly [string, string])[]) => <div className="fm-tiles">{rows.map(([name, key]) => { const Sign = SIGNS[key]; return <button type="button" key={name} aria-pressed={value.toLowerCase() === name.toLowerCase()} className={value.toLowerCase() === name.toLowerCase() ? 'on' : ''} onClick={() => done(name)}>{Sign && <Sign size={22} strokeWidth={1.7} />}{t[key as 'fm_male']}</button> })}</div>
  if (kind === 'gender') return tiles(GENDERS)
  if (kind === 'water') return tiles(WATERS)
  if (kind === 'cause') return tiles(CAUSES)
  if (kind === 'crop') {
    const own = [...new Set([...(home?.crops.map((crop) => crop.crop) ?? []), ...(home?.profile.crops ?? [])])]
    const plain = (id: string) => crops.find((crop) => crop.id === id)?.name.replace(/ \(.*/, '') ?? id
    return <><div className="fm-tiles">{own.slice(0, 6).map((id) => <button type="button" key={id} aria-pressed={value === plain(id)} className={value === plain(id) ? 'on' : ''} onClick={() => done(plain(id))}><Icon name={cropArt(id)} size={22} />{cropName(id)}</button>)}</div>
      <label className="input"><span>{t.fm_otherCrop}</span><select value={crops.find((crop) => plain(crop.id) === value)?.id ?? ''} onChange={(event) => set(plain(event.target.value))}><option value="">{t.whichCrop}</option>{crops.map((crop) => <option key={crop.id} value={crop.id}>{cropName(crop.id)}</option>)}</select></label></>
  }
  if (kind === 'date') return <WhenPick key={field.key} label={label} value={/^\d{4}-\d\d-\d\d$/.test(value) ? value : ''} onChange={set} past={past(field.key)} steps={past(field.key) ? [0, 1, 2, 7] : [7, 15, 30]} />
  if (kind === 'percent') return <Slide label={label} value={Number(digits(value)) || 0} min={0} max={100} step={5} show={(n) => `${n}%`} marks={[t.fm_noLoss, t.fm_half, t.fm_allLost]} onChange={(n) => set(`${n}%`)} />
  if (kind === 'state') return <label className="input"><span>{label}</span><select value={value} onChange={(event) => set(event.target.value)}><option value="">{label}</option>{[...new Set([...(value ? [value] : []), ...STATES])].map((name) => <option key={name} value={name}>{tr(name)}</option>)}</select></label>
  if (kind === 'long') return <textarea className="area" rows={5} aria-label={label} value={value} maxLength={600} placeholder={t.fm_longHint} onChange={(event) => set(event.target.value)} />
  if (kind === 'number') return <><label className="fm-big"><input inputMode="decimal" enterKeyHint="next" onKeyDown={(event) => event.key === 'Enter' && value && done(value)} aria-label={label} value={value} onChange={(event) => set(digits(event.target.value, true).slice(0, 7))} /></label><Stepper label={label} value={Number(value) || 0} step={field.key === 'acres' ? 0.5 : 1} max={999} onChange={(n) => set(String(n))} /></>
  if (kind === 'money') return <><label className="fm-big"><i>₹</i><input inputMode="numeric" enterKeyHint="next" onKeyDown={(event) => event.key === 'Enter' && value && done(value)} aria-label={label} value={digits(value)} onChange={(event) => set(digits(event.target.value).slice(0, 9))} /></label>
    <div className="fm-quick">{(field.key === 'limit' ? [25000, 50000, 100000] : [100, 500, 1000]).map((n) => <button type="button" key={n} onClick={() => set(String((Number(digits(value)) || 0) + n))}>+{rupee(n)}</button>)}</div></>
  const place = home?.fields[0]?.place
  const ideas = field.key === 'taluka' && place?.taluka ? [String(place.taluka).replace(/ Taluka$/, '')] : field.key === 'loans' ? [['None', t.fm_none]] : []
  return <><label className="fm-big text"><input type={kind === 'phone' ? 'tel' : 'text'} inputMode={kind === 'phone' ? 'tel' : kind === 'year' ? 'numeric' : 'text'} aria-label={label} value={value} maxLength={kind === 'year' ? 4 : 120} enterKeyHint="next" onChange={(event) => set(kind === 'year' ? digits(event.target.value) : event.target.value)} onKeyDown={(event) => event.key === 'Enter' && value.trim() && done(value)} /></label>
    {ideas.length > 0 && !value && <div className="fm-quick">{ideas.map((idea) => { const [raw, text] = Array.isArray(idea) ? idea : [idea, idea]; return <button type="button" key={raw} onClick={() => done(raw)}>{fmt(t.fm_use, { text })}</button> })}</div>}</>
}
