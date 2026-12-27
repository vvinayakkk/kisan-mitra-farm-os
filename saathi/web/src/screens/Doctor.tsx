import { BookOpen, Camera, HeartPulse, ImageIcon, MapPin, RotateCcw, SprayCan } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Tabs } from '../components/Kit'
import { ScanBoxes, ScanView, shrink } from '../components/ScanView'
import { Sheet } from '../components/Sheet'
import { Empty, Loading, Page, SearchBox, Section } from '../components/Ui'
import { api, useData } from '../lib/api'
import { cropArt } from '../lib/art'
import { dayText } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { Json, Scan } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/doctor.css'
import '../styles/sky.css'
import { Cases, useCases } from './doctor/Cases'
import { CropRow, Finder } from './doctor/Finder'
import { Swatch, type Problem } from './doctor/looks'
import { ProblemView } from './doctor/Problem'
import { Tank } from './doctor/Tank'

type Tab = 'cases' | 'tank' | 'book' | 'near'

export function Doctor() {
  const { t, tr, place, cropName, profile, crops, language, toast, refresh } = useApp()
  const { data, reload } = useData<{ scans: Scan[]; nearby: Json[]; library: Problem[] }>('/doctor')
  const cases = useCases()
  const own = profile?.crops ?? []
  const [crop, setCrop] = useState(place.crop ?? own[0] ?? 'tomato')
  const [picture, setPicture] = useState('')
  const [scan, setScan] = useState<Scan | null>(null)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [wide, setWide] = useState(false)
  const [open, setOpen] = useState<{ problem: Problem; crop: string } | null>(null)
  const [tab, setTab] = useState<Tab>('cases')
  useEffect(() => { const asked = (['cases', 'tank', 'book', 'near'] as Tab[]).find((name) => name === place.view); if (asked) setTab(asked) }, [place.view])
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  useEffect(() => { if (place.view === 'camera') camera.current?.click() }, [place.view])
  useEffect(() => { if (place.crop) setCrop(place.crop) }, [place.crop])
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture) }, [picture])

  const read = async (file?: File) => {
    if (!file) return
    setScan(null)
    setBusy(true)
    try {
      const small = await shrink(file)
      setPicture(URL.createObjectURL(small))
      const result: Json = await api.photo(small, crop, language)
      setScan((result.scan ?? result) as Scan)
      haptic.success()
      void reload()
      void refresh()
    } catch {
      toast(t.photoFailed)
    } finally {
      setBusy(false)
    }
  }
  const library = useMemo(() => data?.library ?? [], [data])
  const book = library.filter((item) => (wide || item.crops.includes(crop)) && `${item.name} ${tr(item.name)} ${item.symptoms.join(' ')} ${item.symptoms.map(tr).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  const show = (problem: Problem, on = crop) => { const full = library.find((item) => item.id === problem.id) ?? problem; setOpen({ problem: { ...full, source: full.sources?.[on] ?? problem.source ?? full.source }, crop: on }) }
  const toneOf = (id: string) => crops.find((item) => item.id === id)?.color ?? '#d7372f'
  const followed = (id: string, on: string) => cases.rows.some((row) => row.problem === id && row.crop === on && !row.well)
  const scanName = scan?.care?.name ?? scan?.problem ?? ''
  const again = () => { setPicture(''); setScan(null) }
  const files = <><input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void read(event.target.files?.[0]); event.target.value = '' }} />
    <input ref={gallery} type="file" accept="image/*" hidden onChange={(event) => { void read(event.target.files?.[0]); event.target.value = '' }} /></>
  return (
    <Page title={t.doctorTitle} className="dr">
      <CropRow crop={crop} own={own} onChange={setCrop} />
      {picture || scan ? <div className="dr-scan">{picture ? <ScanBoxes picture={picture} scan={scan} busy={busy}><button className="shot-again" onClick={again} aria-label={t.newPhoto}><RotateCcw size={18} /></button></ScanBoxes> : <button type="button" className="btn soft sm" onClick={again}><RotateCcw size={16} />{t.dr_start_over}</button>}
        {busy && <p className="soft-line" role="status">{t.lookingAtPhoto}</p>}
        {scan && <ScanView scan={scan}>{scan.plant && !scan.healthy && scanName && <div className="dr-scan-acts">{scan.care && <button type="button" className="btn sm" onClick={() => show(scan.care as Problem, scan.crop ?? crop)}><BookOpen size={16} />{t.dr_case_plan}</button>}<button type="button" className="btn soft sm" disabled={followed(scan.care?.id ?? scanName, scan.crop ?? crop)} onClick={() => void cases.start(scan.crop ?? crop, library.find((item) => item.id === scan.care?.id) ?? { id: scanName, name: scanName })}><HeartPulse size={16} />{followed(scan.care?.id ?? scanName, scan.crop ?? crop) ? t.dr_following : t.dr_follow}</button></div>}</ScanView>}</div>
        : !data ? <Loading rows={6} /> : <Finder key={crop} crop={crop} problems={library} onOpen={show} onPhoto={() => camera.current?.click()}>
          <div className="dr-shoot"><b>{t.dr_photo_or}</b><small>{t.photoHint}</small><div className="two"><button type="button" className="btn" onClick={() => camera.current?.click()}><Camera size={18} />{t.takePhoto}</button><button type="button" className="btn soft" onClick={() => gallery.current?.click()}><ImageIcon size={18} />{t.fromGallery}</button></div></div>
        </Finder>}
      {files}
      <div className="dr-tabs" role="group" aria-label={t.doctorTitle}>{([['cases', t.dr_tab_cases, HeartPulse], ['tank', t.dr_tab_tank, SprayCan], ['book', t.dr_tab_book, BookOpen], ['near', t.dr_tab_near, MapPin]] as const).map(([name, text, Icon]) => <button key={name} type="button" className={tab === name ? 'on' : ''} aria-pressed={tab === name} onClick={() => setTab(name)}><Icon size={22} strokeWidth={1.8} /><span>{text}</span></button>)}</div>
      {tab === 'cases' && <><Cases kept={cases} library={library} onOpen={show} />
        {data && data.scans.length > 0 && <Section title={t.oldChecks}>{data.scans.slice(0, 6).map((row) => <button className="mandi" key={row.id} onClick={() => { setPicture(''); setScan(row); window.scrollTo({ top: 0 }) }}><Glyph of={row.crop ? cropArt(row.crop) : 'leaf'} size={34} /><span className="grow"><b>{row.healthy ? t.plantHealthy : row.care ? tr(row.care.name) : row.problem}</b><small>{[row.crop && cropName(row.crop), dayText(String((row as Json).created_at ?? '').slice(0, 10) || '2026-01-01', language)].filter(Boolean).join(' · ')}</small></span></button>)}</Section>}</>}
      {tab === 'tank' && <Tank crop={crop} />}
      {tab === 'book' && <div className="dr-book"><SearchBox value={query} onChange={setQuery} label={t.searchTrouble} /><Tabs label={t.dr_tab_book} value={wide ? 'all' : 'one'} onChange={(value) => setWide(value === 'all')} options={[['one', cropName(crop)], ['all', t.dr_all_crops]]} />
        <p className="tiny">{fmt(t.dr_book_count, { n: book.length })}</p>
        <div className="dr-shelf">{book.map((item) => { const mark = item.marks?.[0]; return <button type="button" key={item.id} aria-label={fmt(t.dr_open, { name: tr(item.name) })} onClick={() => show(item, item.crops.includes(crop) ? crop : item.crops[0])}><Swatch part={mark?.part ?? 'leaf'} look={mark?.look} tone={toneOf(item.crops.includes(crop) ? crop : item.crops[0])} size={92} /><b>{tr(item.name)}</b><small>{t[`dr_kind_${item.kind}` as 'dr_kind_fungal']}</small></button> })}</div>
        {data && book.length === 0 && <Empty art={'search'} text={t.nothingFound} />}</div>}
      {tab === 'near' && data && (data.nearby.length ? <div className="dr-near">{data.nearby.map((row, i) => { const known = library.find((item) => item.name === row.problem); return <button type="button" className="mandi" key={i} onClick={() => (known ? show(known, row.crop) : (setCrop(row.crop || crop), window.scrollTo({ top: 0, behavior: 'smooth' })))}><Glyph of={row.crop ? cropArt(row.crop) : 'bug'} /><span className="grow"><b>{tr(row.problem)}</b><small>{cropName(row.crop)}</small></span><span className="pill-tag clay">{fmt(t.farmersCount, { n: row.count })}</span></button> })}<p className="tiny">{t.dr_near_note}</p></div>
        : <div className="dr-empty"><Glyph of="pin" size={64} /><p>{t.dr_near_none}</p><small>{t.dr_near_help}</small><button type="button" className="btn soft sm" onClick={() => camera.current?.click()}><Camera size={16} />{t.takePhoto}</button></div>)}
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} label={open ? tr(open.problem.name) : ''}>{open && <ProblemView key={open.problem.id} problem={open.problem} crop={open.crop} tone={toneOf(open.crop)} others={library.filter((item) => item.id !== open.problem.id && item.crops.includes(open.crop))} following={followed(open.problem.id, open.crop)} onFollow={() => cases.start(open.crop, open.problem)} />}</Sheet>
    </Page>
  )
}
