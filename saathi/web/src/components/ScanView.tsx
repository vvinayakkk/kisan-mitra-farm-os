import { Check } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { fitBoxes, onDamage, readLeaf } from '../lib/leaf'
import type { Disease, Scan } from '../lib/types'
import { useApp } from '../state'
import { ReadAloud, Source } from './Ui'

export async function shrink(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) })
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('image'))), 'image/jpeg', 0.84))
}

export function ScanBoxes({ picture, scan, busy, children }: { picture: string; scan: Scan | null; busy: boolean; children?: ReactNode }) {
  const { t } = useApp()
  const [leaf, setLeaf] = useState<ReturnType<typeof readLeaf> | null>(null)
  const boxes = useMemo(() => (scan && leaf ? onDamage(fitBoxes(scan.boxes ?? [], leaf.cells, leaf.size), leaf.hurt, leaf.size) : []), [scan, leaf])
  return <><div className="shot"><img src={picture} alt={t.yourPhoto} onLoad={(event) => setLeaf(readLeaf(event.currentTarget))} />{busy && <span className="scan-line" />}{boxes.map((box, i) => <span key={i} className={`box ${scan!.healthy ? 'fine' : ''}`} style={{ left: `${box.x / 10}%`, top: `${box.y / 10}%`, width: `${box.w / 10}%`, height: `${box.h / 10}%`, animationDelay: `${i * 140}ms` }}><b>{i + 1}</b></span>)}{children}</div>
    {boxes.length > 0 && <ol className="shot-key">{boxes.map((box, i) => <li key={i}><b>{i + 1}</b>{box.label}</li>)}</ol>}</>
}

export function ScanView({ scan, children }: { scan: Scan; children?: ReactNode }) {
  const { t, tr, cropName } = useApp()
  if (!scan.plant) return <div className="card"><b>{t.notPlant}</b><p className="small">{scan.retake || t.photoHint}</p></div>
  return <div className="card scan-card">
    <div className="row between"><span><small>{scan.crop ? cropName(scan.crop) : ''}</small><h2 className="subtitle">{scan.healthy ? t.plantHealthy : scan.care ? tr(scan.care.name) : scan.problem}</h2></span><ReadAloud text={[scan.problem, scan.seen, ...(scan.care?.now ?? []).map(tr)].filter(Boolean).join('. ')} /></div>
    {!scan.healthy && <div className="figures"><div className="figure"><b>{Math.round(scan.confidence)}%</b><small>{t.sureness}</small></div><div className="figure"><b>{Math.round(scan.affected)}%</b><small>{t.leafAffected}</small></div><div className="figure"><b>{t[`severity_${scan.severity}` as 'severity_mild'] ?? scan.severity}</b><small>{t.severity}</small></div></div>}
    {scan.seen && <p className="small">{scan.seen}</p>}
    {children}
    {scan.care && <Care care={scan.care} />}
    {scan.others.length > 0 && <p className="tiny">{t.couldAlso} {scan.others.join(', ')}</p>}
    {scan.retake && <p className="tiny">{scan.retake}</p>}
    <p className="tiny">{t.doctorNote}</p>
    <a className="btn soft sm block" href="tel:18001801551">{t.callExpert} · 1800-180-1551</a>
  </div>
}

export function Care({ care, signs }: { care: Disease; signs?: boolean }) {
  const { t, tr } = useApp()
  const list = (title: string, lines: string[], tone = '') => <div className={`care ${tone}`}><b>{title}</b><ul className="ticks">{lines.map((line) => <li key={line}><Check size={14} /><span>{tr(line)}</span></li>)}</ul></div>
  return <>{signs && list(t.signs, care.symptoms)}{list(t.doNow, care.now, 'now')}{list(t.treatment, care.treatment)}{list(t.prevent, care.prevent)}<Source {...care.source} /></>
}
