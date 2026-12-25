import { Camera, ImageIcon, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Empty, Page, ReadAloud, SearchBox, Section } from '../components/Ui'
import { Care, ScanBoxes, ScanView, shrink } from '../components/ScanView'
import { Sheet } from '../components/Sheet'
import { api, useData } from '../lib/api'
import { cropArt } from '../lib/art'
import { dayText } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { Disease, Json, Scan } from '../lib/types'
import { fmt, useApp } from '../state'

export function Doctor() {
  const { t, tr, place, cropName, profile, crops, language, toast, refresh } = useApp()
  const { data, reload } = useData<{ scans: Scan[]; nearby: Json[]; library: Disease[] }>('/doctor')
  const [crop, setCrop] = useState(place.crop ?? '')
  const [picture, setPicture] = useState('')
  const [scan, setScan] = useState<Scan | null>(null)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Disease | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  useEffect(() => { if (place.view === 'camera') camera.current?.click() }, [place.view])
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
  const choose = (id: string) => setCrop(id)
  const library = (data?.library ?? []).filter((item) => (!crop || item.crops.includes(crop)) && `${item.name} ${tr(item.name)} ${item.symptoms.join(' ')} ${item.symptoms.map(tr).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Page title={t.doctorTitle}>
      <div className="chips scroll">{[...new Set([...(profile?.crops ?? []), ...crops.map((item) => item.id)])].map((id) => <button key={id} className={`chip sm ${crop === id ? 'on' : ''}`} onClick={() => choose(crop === id ? '' : id)}><Glyph of={cropArt(id)} size={34} />{cropName(id)}</button>)}</div>
      {!picture ? <div className="lens"><span className="lens-frame"><Glyph of={'leaf'} size={96} /><i /></span><b>{t.photoTitle}</b><small>{t.photoHint}</small><div className="two"><button className="btn" onClick={() => camera.current?.click()}><Camera size={18} />{t.takePhoto}</button><button className="btn soft" onClick={() => gallery.current?.click()}><ImageIcon size={18} />{t.fromGallery}</button></div></div>
        : <ScanBoxes picture={picture} scan={scan} busy={busy}><button className="shot-again" onClick={() => { setPicture(''); setScan(null) }} aria-label={t.newPhoto}><RotateCcw size={18} /></button></ScanBoxes>}
      {busy && <p className="soft-line" role="status">{t.lookingAtPhoto}</p>}
      {scan && <ScanView scan={scan} />}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void read(event.target.files?.[0]); event.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(event) => { void read(event.target.files?.[0]); event.target.value = '' }} />
      {data && data.nearby.length > 0 && <Section title={t.nearbyTrouble}>{data.nearby.map((row, i) => <div className="mandi" key={i}><Glyph of={row.crop ? cropArt(row.crop) : 'bug'} /><span className="grow"><b>{row.problem}</b><small>{cropName(row.crop)}</small></span><span className="pill-tag clay">{fmt(t.farmersCount, { n: row.count })}</span></div>)}</Section>}
      {data && data.scans.length > 0 && <Section title={t.oldChecks}>{data.scans.slice(0, 6).map((row) => <button className="mandi" key={row.id} onClick={() => { setPicture(''); setScan(row); window.scrollTo({ top: 0 }) }}><Glyph of={row.crop ? cropArt(row.crop) : 'leaf'} size={34} /><span className="grow"><b>{row.healthy ? t.plantHealthy : row.problem}</b><small>{[row.crop && cropName(row.crop), dayText(String((row as Json).created_at ?? '').slice(0, 10) || '2026-01-01', language)].filter(Boolean).join(' · ')}</small></span></button>)}</Section>}
      <Section title={t.troubleBook}><SearchBox value={query} onChange={setQuery} label={t.searchTrouble} />
        {library.slice(0, 40).map((item) => <button className="mandi" key={item.id} onClick={() => setOpen({ ...item, source: item.sources?.[crop] ?? item.source })}><Glyph of={item.kind === 'insect' || item.kind === 'mite' ? 'bug' : item.kind === 'deficiency' ? 'leaf' : 'leaf'} size={34} /><span className="grow"><b>{tr(item.name)}</b><small>{tr(item.symptoms[0])}</small></span></button>)}
        {data && library.length === 0 && <Empty art={'search'} text={t.nothingFound} />}
      </Section>
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} label={open ? tr(open.name) : ''}>{open && <><div className="row between"><h2 className="subtitle">{tr(open.name)}</h2><ReadAloud text={[tr(open.name), ...open.now.map(tr)].join('. ')} /></div><Care care={open} signs /></>}</Sheet>
    </Page>
  )
}
