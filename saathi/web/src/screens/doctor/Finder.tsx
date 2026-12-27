import { ChevronRight, HelpCircle, Phone, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ReadAloud } from '../../components/Ui'
import { cropArt } from '../../lib/art'
import { haptic } from '../../lib/haptics'
import { fmt, useApp } from '../../state'
import { Glyph } from '../../components/Glyph'
import { LOOKS, PARTS, rank, Swatch, type Part, type Problem, type Seen } from './looks'
import { Plant, shapeOf } from './Plant'

const SIDE: Record<Part, 'left' | 'right'> = { leaf: 'left', under: 'left', whole: 'left', flower: 'right', fruit: 'right', stem: 'right', root: 'right' }

/** Tap a part of the plant, then the look: the likely problems follow each tap. */
export function Finder({ crop, problems, onOpen, onPhoto, children }: { crop: string; problems: Problem[]; onOpen: (problem: Problem) => void; onPhoto: () => void; children: ReactNode }) {
  const { t, tr, crops, cropName } = useApp()
  const [part, setPart] = useState<Part | null>(null)
  const [seen, setSeen] = useState<Seen[]>([])
  const tone = crops.find((item) => item.id === crop)?.color ?? '#d7372f'
  const shape = useMemo(() => shapeOf(crop), [crop])
  const parts = PARTS.filter((name) => name === 'whole' || shape[name])
  const mine = useMemo(() => problems.filter((item) => !crop || item.crops.includes(crop)), [problems, crop])
  const looks = useMemo(() => {
    const has = new Set(mine.flatMap((item) => (item.marks ?? []).filter((mark) => mark.part === part || (part === 'fruit' && !shape.fruit)).map((mark) => mark.look)))
    return LOOKS.filter((look) => has.has(look))
  }, [mine, part, shape.fruit])
  const known = useMemo(() => new Set(mine.flatMap((item) => (item.marks ?? []).map((mark) => mark.part))), [mine])
  const hits = useMemo(() => rank(mine, seen), [mine, seen])
  const [looksBox, hitsBox] = [useRef<HTMLElement>(null), useRef<HTMLDivElement>(null)]
  useEffect(() => { if (part) looksBox.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [part])
  useEffect(() => { if (seen.length) hitsBox.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [seen])
  const now = seen.find((one) => one.part === part)
  const partName = (name: Part) => t[`dr_part_${name}`]
  const signName = (one: Seen) => `${partName(one.part)} · ${t[`dr_look_${one.look}`]}`
  const choose = (name: Part) => { haptic.tap(); setPart(name) }
  const pick = (look: Seen['look']) => { haptic.press(); setSeen((old) => (old.some((one) => one.part === part && one.look === look) ? old.filter((one) => one.part !== part) : [...old.filter((one) => one.part !== part), { part: part!, look }].slice(-4))) }
  const clear = () => { setSeen([]); setPart(null) }
  const level = (name: Part) => (name === 'whole' ? 0 : name === 'under' ? 900 : shape[name]!.at[1])
  const columns = (['left', 'right'] as const).map((side) => parts.filter((name) => SIDE[name] === side).sort((a, b) => level(a) - level(b)))
  const spot = (name: Part, side: 0 | 1) => { const list = columns[side]; const i = list.indexOf(name); return 50 + ((i + 0.5) * 300) / list.length }
  return <div className="dr-find">
    <div className="dr-stage"><p className="dr-hint">{t.dr_hint}</p><div className="dr-view">
      <svg viewBox="0 0 340 392" preserveAspectRatio="xMidYMax slice" aria-hidden>
        <circle cx="170" cy="176" r="150" fill="#fff" opacity=".45" /><path d="M-300 304C-60 296 90 300 170 303S420 298 640 304V392H-300Z" fill="#8a6547" /><path d="M-300 304C-60 296 90 300 170 303S420 298 640 304V314C420 308 250 312 170 312S-60 306-300 314Z" fill="#6f9358" />
        {[-120, -40, 30, 74, 270, 316, 390, 460].map((x, i) => <ellipse key={x} cx={x} cy={334 + (i * 17) % 44} rx={5 + (i % 3) * 2} ry={3.5 + (i % 2)} fill="#a37c5a" />)}
        <g transform="translate(170 0) scale(.86 1) translate(-170 0)"><Plant crop={crop} tone={tone} part={part ?? undefined} look={now?.look} onPick={choose} /></g>
        {parts.map((name) => { if (name === 'whole') return null; const side = SIDE[name] === 'left' ? 0 : 1; const at = shape[name]!.at; const [x, y] = [170 + (at[0] - 170) * 0.86, at[1]]; const on = part === name
          return <g key={name} className={`dr-lead ${on ? 'on' : ''}`} onClick={() => choose(name)}><path d={`M${side ? 268 : 72} ${spot(name, side)}L${x} ${y}`} /><circle cx={x} cy={y} r={on ? 8 : 5.5} /></g> })}
      </svg>
      {columns.map((list, side) => <div key={side} className={`dr-tags ${side ? 'right' : 'left'}`}>{list.map((name) => <button key={name} type="button" style={{ top: `${(spot(name, side as 0 | 1) / 392) * 100}%` }} className={`${part === name ? 'on' : ''} ${known.has(name) ? '' : 'quiet'} ${seen.some((one) => one.part === name) ? 'marked' : ''}`} aria-pressed={part === name} onClick={() => choose(name)}>{partName(name)}</button>)}</div>)}
    </div></div>
    <div className="dr-side">
      {!part && children}
      {part && <section className="dr-looks" ref={looksBox} aria-live="polite"><div className="row between"><h2><small>{partName(part)}</small>{t.dr_what_look}</h2><button type="button" className="icon-btn soft" aria-label={t.dr_start_over} onClick={clear}><RotateCcw size={18} /></button></div>
        {looks.length === 0 && <p className="soft-line">{fmt(t.dr_no_sign_here, { crop: cropName(crop) })}</p>}
        <div className="dr-grid">{looks.map((look) => <button key={look} type="button" className={now?.look === look ? 'on' : ''} aria-pressed={now?.look === look} aria-label={`${partName(part)}: ${t[`dr_look_${look}`]}`} onClick={() => pick(look)}><Swatch part={part} look={look} tone={tone} /><span>{t[`dr_look_${look}`]}</span></button>)}
          <button type="button" className="else" onClick={onPhoto}><span className="dr-ask"><HelpCircle size={30} strokeWidth={1.6} /></span><span>{t.dr_something_else}</span></button></div></section>}
      {seen.length > 0 && <section className="dr-hits" aria-live="polite">
        <div className="dr-seen"><small>{t.dr_you_saw}</small>{seen.map((one) => <button key={one.part} type="button" aria-label={fmt(t.dr_remove_sign, { sign: signName(one) })} onClick={() => setSeen(seen.filter((item) => item !== one))}>{signName(one)}<X size={14} /></button>)}</div>
        <p className="tiny">{t.dr_add_sign}</p>
        <div className="row between"><h2>{t.dr_likely}</h2>{hits[0] && <ReadAloud text={hits.slice(0, 3).map((hit) => fmt(t.dr_say_saw, { name: tr(hit.problem.name), sign: tr(hit.problem.symptoms[hit.signs[0]]) })).join('. ')} />}</div>
        <div ref={hitsBox} className="dr-list">{hits.slice(0, 5).map((hit, i) => { const mark = hit.problem.marks!.find((row) => hit.signs.includes(row.sign) && seen.some((one) => one.look === row.look)) ?? hit.problem.marks![0]
          return <button key={hit.problem.id} type="button" className={`dr-hit ${i === 0 ? 'first' : ''}`} onClick={() => onOpen(hit.problem)}><Swatch part={mark.part} look={mark.look} tone={tone} size={58} /><span className="grow"><b>{tr(hit.problem.name)}</b><small>{hit.signs.map((sign) => tr(hit.problem.symptoms[sign])).join(' · ')}</small>
            <em className={hit.full === seen.length ? 'all' : ''}><i style={{ '--fit': `${(hit.points / (seen.length * 5)) * 100}%` } as React.CSSProperties} />{hit.full === seen.length ? t.dr_fits_all : hit.full ? fmt(t.dr_fits_some, { n: hit.full, m: seen.length }) : t.dr_fits_look}</em></span><ChevronRight size={18} /></button> })}</div>
        <div className="dr-surer"><p>{t.dr_surer}</p><div className="two"><button type="button" className="btn sm" onClick={onPhoto}>{t.takePhoto}</button><a className="btn soft sm" href="tel:18001801551"><Phone size={16} />{t.dr_ask_officer}</a></div></div>
      </section>}
      {!seen.length && part && <button type="button" className="mandi dr-photo" onClick={onPhoto}><Glyph of="camera" /><span className="grow"><b>{t.dr_photo_or}</b><small>{t.photoHint}</small></span><ChevronRight size={18} /></button>}
    </div>
  </div>
}

export function CropRow({ crop, onChange, own }: { crop: string; onChange: (crop: string) => void; own: string[] }) {
  const { t, crops, cropName } = useApp()
  const short = [...new Set([...(crop ? [crop] : []), ...own])].sort((a, b) => Number(own.includes(b)) - Number(own.includes(a)))
  return <div className="dr-crops" role="group" aria-label={t.dr_change_crop}>{short.map((id) => <button key={id} type="button" className={`chip sm ${crop === id ? 'on' : ''}`} aria-pressed={crop === id} onClick={() => onChange(id)}><Glyph of={cropArt(id)} size={32} />{cropName(id)}</button>)}
    <select value="" aria-label={t.dr_other_crop} onChange={(event) => event.target.value && onChange(event.target.value)}><option value="">{t.dr_other_crop}</option>{crops.filter((item) => !short.includes(item.id)).map((item) => <option key={item.id} value={item.id}>{cropName(item.id)}</option>)}</select></div>
}
