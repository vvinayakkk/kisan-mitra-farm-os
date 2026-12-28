/** The camera of a call. It keeps the last two seconds and hands over the sharpest picture of them. */
interface Shot { canvas: HTMLCanvasElement; sharp: number; at: number }
const [TINY, WIDE, KEEP] = [48, 960, 4]

export class Eye {
  private stream: MediaStream | null = null
  private timer = 0
  private shots: Shot[] = []
  private small = Object.assign(document.createElement('canvas'), { width: TINY, height: TINY })
  private before: Uint8ClampedArray | null = null
  private told: Uint8ClampedArray | null = null
  private back = true
  private shut = false
  private opens = 0
  private lately = 0
  private thumb = document.createElement('canvas')
  /** How much the picture moved since the last sample, 0 when still. */
  moved = 99

  constructor(private video: HTMLVideoElement) {}

  async open(back = this.back): Promise<void> {
    this.back = back
    const mine = ++this.opens
    this.stopTracks()
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: back ? 'environment' : 'user' }, width: { ideal: 1280 }, height: { ideal: 960 } } })
    // Closed or turned again while the camera was still starting: let it go and leave the video to its next owner.
    if (this.shut || mine !== this.opens) return stream.getTracks().forEach((track) => track.stop())
    this.stream = stream
    this.video.srcObject = stream
    await this.video.play().catch(() => undefined)
    window.clearInterval(this.timer)
    this.timer = window.setInterval(() => this.sample(), 450)
  }

  flip() { return this.open(!this.back) }
  get facing() { return this.back }
  get canLight() { return Boolean((this.stream?.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) }
  light(on: boolean) { return this.stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => undefined) }

  private sample() {
    const { videoWidth: wide, videoHeight: high } = this.video
    if (!wide) return
    const brush = this.small.getContext('2d', { willReadFrequently: true })!
    brush.drawImage(this.video, 0, 0, TINY, TINY)
    const now = brush.getImageData(0, 0, TINY, TINY).data
    this.moved = this.before ? gap(now, this.before) : 99
    this.before = now
    let sharp = 0
    for (let i = 4; i < now.length; i += 4) sharp += Math.abs(now[i + 1] - now[i - 3])
    const scale = Math.min(1, WIDE / Math.max(wide, high))
    const old = this.shots.length >= KEEP ? this.shots.shift()!.canvas : document.createElement('canvas')
    Object.assign(old, { width: Math.round(wide * scale), height: Math.round(high * scale) })
    old.getContext('2d')!.drawImage(this.video, 0, 0, old.width, old.height)
    this.shots.push({ canvas: old, sharp, at: performance.now() })
  }

  /** True once the camera rests on something other than what was last looked at. */
  get fresh() { return Boolean(this.before) && this.moved < 14 && (!this.told || gap(this.before!, this.told) > 16) }

  async picture(): Promise<Blob | null> {
    if (!this.shots.length) this.sample()
    const best = [...this.shots].sort((a, b) => b.sharp - a.sharp)[0]
    this.told = this.before
    return best ? new Promise((resolve) => best.canvas.toBlob(resolve, 'image/jpeg', 0.82)) : null
  }

  /** A small picture for the live line, or nothing when it hardly changed. */
  async thumbnail(): Promise<Blob | null> {
    const now = performance.now()
    const last = this.shots.at(-1)
    if (!last || (this.moved < 5 && now - this.lately < 3000)) return null
    this.lately = now
    const scale = Math.min(1, 640 / Math.max(last.canvas.width, last.canvas.height))
    Object.assign(this.thumb, { width: Math.round(last.canvas.width * scale), height: Math.round(last.canvas.height * scale) })
    this.thumb.getContext('2d')!.drawImage(last.canvas, 0, 0, this.thumb.width, this.thumb.height)
    return new Promise((resolve) => this.thumb.toBlob(resolve, 'image/jpeg', 0.62))
  }

  private stopTracks() { this.stream?.getTracks().forEach((track) => track.stop()); this.stream = null; this.shots = [] }
  close() {
    this.shut = true
    window.clearInterval(this.timer)
    if (this.stream && this.video.srcObject === this.stream) this.video.srcObject = null
    this.stopTracks()
  }
}

const gap = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let sum = 0
  for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i + 1] - b[i + 1])
  return sum / (a.length / 4)
}

/** Where a box of the picture lands on a screen that shows the video cropped to fill. */
export function placeBox(box: { x: number; y: number; w: number; h: number }, video: { wide: number; high: number }, screen: { wide: number; high: number }) {
  const scale = Math.max(screen.wide / video.wide, screen.high / video.high)
  const [left, top] = [(screen.wide - video.wide * scale) / 2, (screen.high - video.high * scale) / 2]
  const x1 = Math.max(8, left + (box.x / 1000) * video.wide * scale)
  const y1 = Math.max(8, top + (box.y / 1000) * video.high * scale)
  const x2 = Math.min(screen.wide - 8, left + ((box.x + box.w) / 1000) * video.wide * scale)
  const y2 = Math.min(screen.high - 8, top + ((box.y + box.h) / 1000) * video.high * scale)
  return { left: x1, top: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) }
}
