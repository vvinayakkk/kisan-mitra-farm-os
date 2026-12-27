import { Check, MapPin } from 'lucide-react'
import { useMemo, useState } from 'react'
import { openLink } from '../../lib/native'
import { fmt, useApp } from '../../state'
import { paperKey, type Fit } from './fit'

export type Held = Record<string, 'have' | 'need' | undefined>
const PLACES = ['aadhaar', 'land', 'bank', 'statements', 'mobile', 'pan', 'sowing', 'caste', 'animal', 'project', 'members', 'shg', 'cropdetails']

/** One folder of papers for every scheme: tap a sheet to stamp it as found. */
export function Papers({ fits, held, set, onOpen }: { fits: Fit[]; held: Held; set: (key: string, state: 'have' | 'need') => void; onOpen: (row: Fit) => void }) {
  const { t, tr, profile } = useApp()
  const [near, setNear] = useState<string | null>(null)
  const useful = fits.filter((row) => row.state !== 'grey')
  const papers = useMemo(() => {
    const map = new Map<string, { key: string; name: string; rows: Fit[] }>()
    useful.forEach((row) => row.plan.documents.forEach((name) => { const key = paperKey(name); const one = map.get(key) ?? { key, name, rows: [] }; if (!one.rows.includes(row)) one.rows.push(row); map.set(key, one) }))
    return [...map.values()].sort((a, b) => b.rows.length - a.rows.length)
  }, [fits])
  const short = (row: Fit) => row.plan.documents.map(paperKey).filter((key) => held[key] !== 'have')
  const ready = useful.filter((row) => !short(row).length)
  const oneAway = papers.map((paper) => ({ ...paper, opens: useful.filter((row) => { const need = short(row); return need.length === 1 && need[0] === paper.key }) })).filter((paper) => paper.opens.length).sort((a, b) => b.opens.length - a.opens.length)[0]
  const found = papers.find((paper) => paper.key === near)
  return <>
    <div className="sc-ready" role="status"><b>{ready.length}<i>/{useful.length}</i></b><span>{t.sc_papersReady}{oneAway && <small>{fmt(oneAway.opens.length === 1 ? t.sc_unlockOne : t.sc_unlock, { paper: tr(oneAway.name), n: oneAway.opens.length })}</small>}</span></div>
    <div className="sc-papers">{papers.map((paper, i) => {
      const have = held[paper.key] === 'have'
      return <div key={paper.key} className={`sc-sheet ${have ? 'have' : ''}`} style={{ '--tilt': `${[-1.2, 0.8, -0.5, 1.1][i % 4]}deg` } as React.CSSProperties}>
        <button type="button" className="sc-sheet-main" aria-pressed={have} onClick={() => { set(paper.key, have ? 'need' : 'have'); setNear(have ? paper.key : null) }}><i aria-hidden /><i aria-hidden /><b>{tr(paper.name)}</b><small>{fmt(paper.rows.length === 1 ? t.sc_forOne : t.sc_forMany, { n: paper.rows.length })}</small>{have && <span className="sc-stamp"><Check size={15} />{t.sc_have}</span>}</button>
        <button type="button" className="sc-where" aria-expanded={near === paper.key} onClick={() => setNear(near === paper.key ? null : paper.key)}><MapPin size={14} />{t.sc_where}</button></div>
    })}</div>
    {found && <div className="sc-near card" role="status"><b>{tr(found.name)}</b><p>{PLACES.includes(found.key) ? t[`sc_w_${found.key}` as 'sc_w_land'] : t.sc_w_any}</p>
      <button type="button" className="btn soft sm" onClick={() => void openLink(`https://www.google.com/maps/search/${encodeURIComponent(`Common Service Centre ${profile?.village ?? ''} ${profile?.district ?? ''}`)}`)}><MapPin size={15} />{t.sc_csc}</button>
      <div className="sc-tags">{found.rows.slice(0, 8).map((row) => <button type="button" key={row.plan.id} onClick={() => onOpen(row)}>{tr(row.plan.name)}</button>)}</div></div>}
    <p className="tiny">{t.sc_papersNote}</p>
  </>
}
