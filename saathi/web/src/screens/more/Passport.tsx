import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { OrbBadge } from '../../components/Orb'
import { Glyph } from '../../components/Glyph'
import { cropArt } from '../../lib/art'
import { haptic } from '../../lib/haptics'
import type { StringKey } from '../../lib/i18n'
import type { Point, Profile } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { press } from '../crops/lib'
import { GENDERS, WATERS } from '../schemes/ask'

export type Key = 'name' | 'village' | 'district' | 'state' | 'land_acres' | 'crops' | 'irrigation' | 'livestock' | 'equipment' | 'age' | 'gender'
/** Each answer, its label, and what the app can do once it is known. */
export const ASKS: [Key, StringKey, StringKey][] = [
  ['name', 'yourName', 'pf_u_name'], ['village', 'village', 'pf_u_place'], ['district', 'district', 'pf_u_place'], ['state', 'state', 'pf_u_state'], ['land_acres', 'landAcres', 'pf_u_land'], ['crops', 'cropsIGrow', 'pf_u_crops'],
  ['irrigation', 'irrigation', 'pf_u_water'], ['livestock', 'livestock', 'pf_u_help'], ['equipment', 'equipment', 'pf_u_help'], ['age', 'age', 'pf_u_scheme'], ['gender', 'gender', 'pf_u_scheme'],
]
export const has = (profile: Profile | null, key: Key) => { const value = profile?.[key]; return Array.isArray(value) ? value.length > 0 : Boolean(value) }

const arc = (from: number, to: number, r: number) => { const at = (turn: number) => `${60 + Math.sin(turn * Math.PI * 2) * r} ${60 - Math.cos(turn * Math.PI * 2) * r}`; return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}` }

export function Passport({ profile, points, onField, onKnock, onLand }: { profile: Profile | null; points: Point[]; onField: (key: Key) => void; onKnock: () => void; onLand: () => void }) {
  const { t, cropName } = useApp()
  const known = ASKS.filter(([key]) => has(profile, key)).length
  const place = [profile?.village, profile?.district, profile?.state].filter(Boolean).join(', ')
  return <section className="pf-pass" aria-label={t.pf_passport}>
    <header><span>{t.pf_passport}</span><b>{fmt(t.pf_done, { n: known, all: ASKS.length })}</b></header>
    <div className="pf-top">
      <div className="pf-face"><svg viewBox="0 0 120 120">{ASKS.map(([key, label], i) => <g key={key} {...press(() => onField(key))} aria-label={`${t[label]}: ${has(profile, key) ? t.pf_known : t.pf_missing}`}><path d={arc(i / ASKS.length + 0.009, (i + 1) / ASKS.length - 0.009, 53)} fill="none" stroke="transparent" strokeWidth="14" /><path d={arc(i / ASKS.length + 0.012, (i + 1) / ASKS.length - 0.012, 54)} fill="none" stroke={has(profile, key) ? 'var(--sage)' : '#d9cfb4'} strokeWidth="6" strokeLinecap="round" /></g>)}</svg><span onClick={onKnock}><OrbBadge size={84} /></span></div>
      <div className="grow"><h2>{profile?.name || t.farmerFriend}</h2><p>{place}</p><small>{profile?.phone ?? profile?.username}</small></div>
    </div>
    <div className="pf-stamps">
      {points.length > 2 && <button type="button" className="pf-stamp land" aria-label={t.landTitle} onClick={onLand}><Outline points={points} /><small>{profile?.land_acres ? `${profile.land_acres} ${t.tl_acre}` : t.landTitle}</small></button>}
      {(profile?.crops ?? []).slice(0, 5).map((crop, i) => <button type="button" className="pf-stamp" key={crop} style={{ rotate: `${[-7, 5, -3, 8, -5][i]}deg` }} aria-label={`${t.cropsIGrow}: ${cropName(crop)}`} onClick={() => onField('crops')}><Glyph of={cropArt(crop)} size={34} /><small>{cropName(crop)}</small></button>)}
      <button type="button" className="pf-stamp add" aria-label={t.cropsIGrow} onClick={() => onField('crops')}><Plus size={20} /></button>
    </div>
    <p className="pf-code" aria-hidden="true">{`KM<${(profile?.name ?? 'FARMER').toUpperCase().replace(/[^A-Z]+/g, '<')}<<${(profile?.district ?? '').toUpperCase().replace(/[^A-Z]+/g, '<')}<${profile?.land_acres ?? ''}`.padEnd(38, '<')}</p>
  </section>
}

function Outline({ points }: { points: Point[] }) {
  const cos = Math.cos((points[0].lat * Math.PI) / 180)
  const flat = points.map((point) => [point.lon * cos, -point.lat])
  const [left, top] = [Math.min(...flat.map((p) => p[0])), Math.min(...flat.map((p) => p[1]))]
  const size = Math.max(Math.max(...flat.map((p) => p[0])) - left, Math.max(...flat.map((p) => p[1])) - top) || 1
  return <svg viewBox="-3 -3 46 46" width="38" height="38" aria-hidden="true"><path d={`M${flat.map((p) => `${((p[0] - left) / size) * 40} ${((p[1] - top) / size) * 40}`).join('L')}Z`} fill="var(--leaf)" stroke="var(--forest)" strokeWidth="2" strokeLinejoin="round" /></svg>
}

const ANIMALS: StringKey[] = ['pf_cow', 'pf_buffalo', 'pf_goat', 'pf_hen']
const MACHINES: StringKey[] = ['pf_tractor', 'pf_pump', 'pf_sprayer', 'pf_drip']

/** The answers as lines of the passport. A tap opens the line for editing in its own place. */
export function Lines({ profile, open, onOpen, onSave }: { profile: Profile | null; open: Key | null; onOpen: (key: Key | null) => void; onSave: (body: Partial<Profile>) => Promise<void> }) {
  const { t, cropName } = useApp()
  const show = (key: Key) => { const value = profile?.[key]; if (key === 'crops') return (profile?.crops ?? []).map(cropName).join(', '); if (key === 'gender' || key === 'irrigation') { const known = [...GENDERS, ...WATERS].find(([id]) => id.toLowerCase() === String(value).toLowerCase()); return known ? t[known[1]] : String(value ?? '') } return String(value ?? '') }
  return <div className="pf-lines">{ASKS.map(([key, label, unlock]) => open === key && key !== 'crops'
    ? <Editor key={key} name={key} label={t[label]} value={String(profile?.[key] ?? '')} onDone={async (value) => { await onSave({ [key]: ['land_acres', 'age'].includes(key) ? Number(value) || undefined : value }); onOpen(null) }} />
    : <button key={key} type="button" className={`pf-line ${has(profile, key) ? '' : 'missing'}`} onClick={() => { haptic.tap(); onOpen(key) }}><small>{t[label]}</small>{has(profile, key) ? <b>{show(key)}</b> : <span><Plus size={15} />{t[unlock]}</span>}</button>)}</div>
}

function Editor({ name, label, value, onDone }: { name: Key; label: string; value: string; onDone: (value: string) => Promise<void> }) {
  const { t } = useApp()
  const [text, setText] = useState(value)
  const number = name === 'land_acres' || name === 'age'
  const tiles = name === 'gender' ? GENDERS : name === 'irrigation' ? WATERS : null
  const words = name === 'livestock' ? ANIMALS : name === 'equipment' ? MACHINES : []
  const same = (id: string) => id.toLowerCase() === value.toLowerCase()
  const add = (word: string) => { const parts = text.split(',').map((part) => part.trim()).filter(Boolean); setText((parts.includes(word) ? parts.filter((part) => part !== word) : [...parts, word]).join(', ')) }
  return <form className="pf-edit" aria-label={label} onSubmit={(event) => { event.preventDefault(); void onDone(text.trim()) }}>
    {tiles ? <><small>{label}</small><div className="chips">{tiles.map(([id, key]) => <button key={id} type="button" className={`chip ${same(id) ? 'on' : ''}`} aria-pressed={same(id)} onClick={() => void onDone(name === 'gender' ? id.toLowerCase() : id)}>{t[key]}</button>)}</div></>
      : <><label className="input"><span>{label}</span><input autoFocus inputMode={number ? 'decimal' : 'text'} maxLength={80} value={text} onChange={(event) => setText(number ? event.target.value.replace(name === 'age' ? /\D/g : /[^\d.]/g, '') : event.target.value)} /></label>
        {words.length > 0 && <div className="chips">{words.map((key) => <button key={key} type="button" className={`chip ${text.includes(t[key]) ? 'on' : ''}`} aria-pressed={text.includes(t[key])} onClick={() => add(t[key])}>{t[key]}</button>)}</div>}
        <button className="btn sm" type="submit"><Check size={17} />{t.save}</button></>}
  </form>
}
