import { Handshake, MapPin } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Glyph } from '../../components/Glyph'
import { Spark } from '../../components/Charts'
import { Tabs } from '../../components/Kit'
import { Change, Chips, Empty, Loading, Page, SearchBox, Source } from '../../components/Ui'
import { useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { mandi, rupee } from '../../lib/format'
import { read, write } from '../../lib/storage'
import type { Ticker } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { useAlert } from './AlertSheet'
import { Peek } from './Peek'
import { priceOf, River, weekOf } from './River'
import { Stock, Waiting } from './Stock'

type Data = { rows: Ticker[]; state: string; states: string[]; source: { name: string; url: string }; as_of: string }
type Sort = 'mine' | 'up' | 'down' | 'high'

export function Market() {
  const { t, tr, cropName, crops, go, profile, place } = useApp()
  const [state, setState] = useState('')
  const [group, setGroup] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>((['up', 'down', 'high'] as const).find((name) => name === place.view) ?? 'mine')
  useEffect(() => { if (place.view === 'up' || place.view === 'down' || place.view === 'high') setSort(place.view) }, [place])
  const [picked, setPicked] = useState('')
  const [count, setCount] = useState(8)
  const [hint, setHint] = useState(() => !read('km.mk_hint', false))
  const alert = useAlert()
  const { data, error } = useData<Data>(`/market/board${state ? `?state=${encodeURIComponent(state)}` : ''}`)
  const own = useMemo(() => profile?.crops ?? [], [profile?.crops])
  const groups = useMemo(() => [...new Set(crops.map((crop) => crop.category))], [crops])
  const rows = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    return (data?.rows ?? []).filter((row) => {
      const info = crops.find((crop) => crop.id === row.crop)
      const names = `${row.crop} ${info?.name} ${Object.values(info?.names ?? {}).flat().join(' ')}`.toLowerCase()
      return (group === 'all' || row.category === group) && (!wanted || names.includes(wanted))
    })
  }, [data, group, query, crops])
  const sorted = useMemo(() => {
    if (sort === 'mine') return [...rows].sort((a, b) => Number(own.includes(b.crop)) - Number(own.includes(a.crop)))
    if (sort === 'high') return [...rows].sort((a, b) => priceOf(b) - priceOf(a))
    return rows.filter((row) => (sort === 'up' ? weekOf(row) > 0 : weekOf(row) < 0)).sort((a, b) => (sort === 'up' ? weekOf(b) - weekOf(a) : weekOf(a) - weekOf(b)))
  }, [rows, sort, own])
  const chosen = rows.find((row) => row.crop === picked) ?? rows.find((row) => own.includes(row.crop)) ?? rows[0]
  const pick = (crop: string) => { setPicked(crop); setHint(false); write('km.mk_hint', true) }
  return <Page title={t.marketTitle} className="mk">
    {alert.view}
    <div className="mk-find"><SearchBox value={query} onChange={setQuery} label={t.searchCrop} />
      <label className="select"><MapPin size={15} /><select aria-label={t.state} value={state} onChange={(event) => setState(event.target.value)}><option value="">{profile?.district ? fmt(t.nearPlace, { place: profile.district }) : t.nearMe}</option>{data?.states.map((name) => <option key={name}>{name}</option>)}</select></label></div>
    <Chips options={[['all', t.all], ...groups.map((name) => [name, tr(name).replace(/^./, (first) => first.toUpperCase())] as [string, string])]} value={group} onChange={setGroup} label={t.category} />
    {!data ? error ? <Empty art="cloud" text={t.noNetwork} /> : <Loading rows={8} /> : !chosen ? <Empty art="search" text={t.nothingFound}><button className="btn soft" onClick={() => { setQuery(''); setGroup('all') }}>{t.mk_show_all}</button></Empty> : <>
      <div className="mk-stage"><River rows={rows} own={own} picked={chosen.crop} onPick={pick} />
        <Peek row={chosen} onAlert={() => alert.open({ crop: chosen.crop, now: priceOf(chosen) })} /></div>
      {hint && <p className="mk-hint">{t.mk_river_hint}</p>}
      <div className="mk-cols">
        <section className="section"><Tabs label={t.sort} value={sort} onChange={(next) => { setSort(next); setCount(8) }} options={[['mine', t.mk_tab_all], ['up', t.mk_tab_up], ['down', t.mk_tab_down], ['high', t.mk_tab_high]]} />
          <div className="board">{sorted.slice(0, count).map((row) => <button key={row.crop} onClick={() => go('price', { crop: row.crop })}>
            <Glyph of={cropArt(row.crop)} />
            <span className="grow"><b>{cropName(row.crop)}</b><small>{row.near ? `${mandi(row.near.name)}${row.near.km !== undefined ? ` · ${fmt(t.kmAway, { km: Math.round(row.near.km) })}` : ''}` : t.stateMiddle}</small></span>
            <Spark values={row.near && row.near.spark.length > 3 ? row.near.spark : row.spark} up={weekOf(row) >= 0} />
            <span className="mandi-price"><b>{rupee(priceOf(row))}</b><Change value={weekOf(row)} /></span>
          </button>)}</div>
          {!sorted.length && <p className="soft-line">{t.nothingFound}</p>}
          {sorted.length > count && <button className="btn soft block mk-more" onClick={() => setCount(99)}>{fmt(t.mk_more_crops, { n: sorted.length - count })}</button>}
          <p className="tiny" style={{ marginTop: 14 }}>{t.perQuintal}</p>
          <Source name={data.source.name} url={data.source.url} asOf={data.as_of} proof="proofs/agmarknet.webp" />
        </section>
        <div><Stock rows={data.rows} /><Waiting rows={data.rows} />
          <button type="button" className="mk-link" onClick={() => go('exchange')}><span className="glyph-sm"><Handshake size={18} /></span><span className="grow"><b>{t.exchangeTitle}</b><small>{t.exchangeNote}</small></span></button></div>
      </div>
    </>}
  </Page>
}
