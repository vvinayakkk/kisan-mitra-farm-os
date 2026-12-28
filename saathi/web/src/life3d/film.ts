import type { LifeStage } from './stage'

interface Script { lines: { to: number; title: string; note: string }[]; title: string; name: string; crop: string; rain: boolean; photos: string[] }
const [WIDE, HIGH, LONG] = [720, 1280, 30000]
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']

/** A gentle plucked tune, made on the phone so nothing has to be licensed. */
function tune(context: AudioContext, out: AudioNode) {
  const notes = [0, 2, 4, 7, 9, 12, 9, 7, 4, 7, 2, 4]
  const beat = 0.36
  for (let i = 0; i * beat < LONG / 1000 - 1; i += 1) {
    for (const [shift, loud] of [[0, 0.16], ...(i % 4 ? [] : [[-24, 0.2]])] as [number, number][]) {
      const at = context.currentTime + 0.1 + i * beat
      const voice = context.createOscillator()
      const gain = context.createGain()
      voice.type = 'triangle'
      voice.frequency.value = 293.66 * 2 ** ((notes[(i * 5 + (i >> 3)) % notes.length] + shift) / 12)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(loud, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0008, at + (shift ? 1.3 : 0.7))
      voice.connect(gain).connect(out)
      voice.start(at)
      voice.stop(at + 1.4)
    }
  }
}

const load = (url: string) => new Promise<HTMLImageElement | null>((resolve) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = url })

/** Records the 3D season with its words, photos and a tune into one video file. */
export async function makeFilm(stage: LifeStage, script: Script, onShare: (share: number) => void): Promise<File> {
  const type = TYPES.find((name) => window.MediaRecorder?.isTypeSupported(name))
  if (!type) throw new Error('no recorder')
  const photos = (await Promise.all(script.photos.map(load))).filter(Boolean) as HTMLImageElement[]
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH })
  const brush = canvas.getContext('2d')!
  const audio = new AudioContext()
  const out = audio.createMediaStreamDestination()
  tune(audio, out)
  const stream = canvas.captureStream(30)
  out.stream.getAudioTracks().forEach((track) => stream.addTrack(track))
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_200_000 })
  const parts: Blob[] = []
  recorder.ondataavailable = (event) => { if (event.data.size) parts.push(event.data) }
  const words = (text: string, y: number, size: number, ink: string, bold = 600) => {
    brush.font = `${bold} ${size}px Poppins, "Noto Sans", sans-serif`
    brush.fillStyle = ink
    brush.textAlign = 'center'
    const lines: string[] = ['']
    for (const word of text.split(' ')) { const next = `${lines.at(-1)} ${word}`.trim(); if (brush.measureText(next).width > WIDE - 110 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next }
    lines.slice(0, 3).forEach((line, i) => brush.fillText(line, WIDE / 2, y + i * size * 1.25))
  }
  const began = performance.now()
  const ended = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve()
    recorder.onerror = () => reject(new Error('recorder'))
    stage.onDrawn = () => {
      const share = Math.min(1, (performance.now() - began) / LONG)
      onShare(Math.max(0.01, share))
      const opening = share < 0.1
      const closing = share > 0.9
      const at = Math.min(1, Math.max(0, (share - 0.08) / 0.82))
      stage.set({ at, crop: script.crop, rain: script.rain })
      const sky = brush.createLinearGradient(0, 0, 0, HIGH)
      sky.addColorStop(0, '#bfdcea')
      sky.addColorStop(0.62, '#f4efdd')
      sky.addColorStop(1, '#dbe8c9')
      brush.fillStyle = sky
      brush.fillRect(0, 0, WIDE, HIGH)
      const view = stage.renderer.domElement
      const zoom = 1.25 + Math.sin(share * 9) * 0.06
      const high = Math.min(980, (WIDE / view.width) * view.height * 1.02) * zoom
      const wide = (high * view.width) / view.height
      brush.drawImage(view, (WIDE - wide) / 2, 690 - high / 2, wide, high)
      const photo = photos.length && at > 0.2 && at < 0.8 ? photos[Math.min(photos.length - 1, Math.floor(((at - 0.2) / 0.6) * photos.length))] : null
      if (photo) {
        const side = 230
        const cut = Math.min(photo.width, photo.height)
        brush.save()
        brush.translate(WIDE - 170, 470)
        brush.rotate(0.06)
        Object.assign(brush, { shadowColor: 'rgba(0,0,0,.25)', shadowBlur: 24, fillStyle: '#ffffff' })
        brush.fillRect(-side / 2 - 12, -side / 2 - 12, side + 24, side + 46)
        brush.shadowBlur = 0
        brush.drawImage(photo, (photo.width - cut) / 2, (photo.height - cut) / 2, cut, cut, -side / 2, -side / 2, side, side)
        brush.restore()
      }
      brush.fillStyle = 'rgba(255,253,246,.93)'
      brush.beginPath()
      brush.roundRect(36, 1070, WIDE - 72, 130, 36)
      brush.fill()
      const line = script.lines.find((row) => at < row.to) ?? script.lines.at(-1)!
      words(opening ? script.title : line.title, 190, 60, '#365333', 700)
      words((opening ? script.name : line.note) || script.title, 1122, 25, '#3d4a3e', 500)
      words('Kisan Mitra', 84, closing ? 40 : 28, '#52734d', 700)
      if (share >= 1 && recorder.state === 'recording') recorder.stop()
    }
  })
  recorder.start(1000)
  try { await ended } finally { stage.onDrawn = () => undefined; stream.getTracks().forEach((track) => track.stop()); void audio.close() }
  const kind = type.split(';')[0]
  return new File(parts, `season-${script.crop}.${kind === 'video/mp4' ? 'mp4' : 'webm'}`, { type: kind })
}
