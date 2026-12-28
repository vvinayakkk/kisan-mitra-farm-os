import { Camera, ImagePlus } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { shrink } from '../../components/ScanView'
import { api, BASE } from '../../lib/api'
import { read } from '../../lib/storage'
import { useApp } from '../../state'

/** What a page asks the assistant to do goes through the same tools as the voice, so both always agree. */
export function useTool() {
  const { t, toast, refresh } = useApp()
  return async (type: string, input: object = {}) => {
    try { const done = await api.tool(type, input as Record<string, unknown>); void refresh(); return done } catch { toast(t.tryAgain); return null }
  }
}

export async function sendPhoto<T>(path: string, file: Blob, more: Record<string, string> = {}, small = false): Promise<T> {
  const form = new FormData()
  form.append('image', small ? await tiny(file) : await shrink(file), 'photo.jpg')
  Object.entries(more).forEach(([key, value]) => form.append(key, value))
  const reply = await fetch(`${BASE}/v1/life/${path}`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${read<string>('km.token', '')}` } })
  if (!reply.ok) throw new Error(String(reply.status))
  return reply.json()
}

async function tiny(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  for (const [most, quality] of [[760, 0.72], [560, 0.6]]) {
    const scale = Math.min(1, most / Math.max(image.width, image.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) })
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size < 155_000) return blob
  }
  throw new Error('photo too large')
}

const pictures = new Map<string, string>()
export async function pictureOf(id: string): Promise<string> {
  const old = pictures.get(id)
  if (old) return old
  const reply = await fetch(`${BASE}/v1/life/photos/${id}`, { headers: { Authorization: `Bearer ${read<string>('km.token', '')}` } })
  if (!reply.ok) throw new Error('photo')
  const url = URL.createObjectURL(await reply.blob())
  pictures.set(id, url)
  return url
}

export function KeptPhoto({ id, alt }: { id: string; alt: string }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => { void pictureOf(id).then((url) => { if (image.current) image.current.src = url }).catch(() => undefined) }, [id])
  return <img ref={image} alt={alt} />
}

/** Camera and gallery buttons that hand over one photo. */
export function TakePhoto({ onPhoto, busy, label }: { onPhoto: (file: File) => void; busy?: boolean; label?: string }) {
  const { t } = useApp()
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const take = (input: HTMLInputElement) => { const file = input.files?.[0]; if (file) onPhoto(file); input.value = '' }
  return <div className="row life-take">
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(event) => take(event.target)} />
    <input ref={gallery} type="file" accept="image/*" hidden onChange={(event) => take(event.target)} />
    <button className="btn grow" disabled={busy} onClick={() => camera.current?.click()}>{busy ? <span className="spinner" /> : <Camera size={18} />}{label ?? t.takePhoto}</button>
    <button className="btn soft" disabled={busy} aria-label={t.lf_gallery} onClick={() => gallery.current?.click()}><ImagePlus size={18} /></button>
  </div>
}

/** What the thing in the picture says, as a speech bubble. */
export function Bubble({ children, mine }: { children: ReactNode; mine?: boolean }) {
  return <div className={`life-bubble ${mine ? 'mine' : ''}`} aria-live="polite">{children}</div>
}

export const Demo = ({ on }: { on?: boolean }) => { const { t } = useApp(); return on ? <span className="pill-tag sand">{t.lf_demo}</span> : null }
