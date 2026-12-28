/** Loudness of one piece of sound, 0 to 1. */
export function loudness(sound: Int16Array | Float32Array): number {
  let sum = 0
  for (const v of sound) sum += v * v
  return Math.sqrt(sum / (sound.length || 1)) / (sound instanceof Int16Array ? 32768 : 1)
}

export type Cue = 'duck' | 'release' | 'cut' | ''
const [FLOOR, NEAR, CLEAR, START, TAIL, TEST, NEED] = [0.013, 1.35, 1.6, 2, 3, 8, 2]

/**
 * Hears the farmer cut in while Mitra talks. Mitra's own sound also reaches the mic, so on a loud sound Mitra first
 * goes soft: an echo goes soft with it, a person does not. One step is about 60 ms.
 */
export class CutIn {
  private echo = 0.15
  private out = 0
  private run = 0
  private test = 0
  private hits = 0
  private back = 0
  private sent = 0
  private before = 0

  step(mic: number, out: number): Cue {
    this.out = Math.max(out, this.out * 0.6)
    const loud = mic > Math.max(FLOOR, this.out * (this.test ? this.echo * CLEAR : this.echo * NEAR))
    if (this.test) {
      this.test += 1
      if (this.test <= TAIL + 1) return ''
      this.back += mic
      this.sent += this.out
      // A person stays about as loud when Mitra goes soft; an echo drops with it.
      this.hits += loud && mic > this.before * 0.3 ? 1 : 0
      if (this.hits >= NEED) { this.reset(); return 'cut' }
      if (this.test <= TAIL + TEST + 1) return ''
      // What came back while Mitra was soft is the true echo; the loud sound itself may have been a person.
      this.echo = Math.min(1.5, Math.max(this.echo, this.back / Math.max(this.sent, 0.01)))
      this.reset()
      return 'release'
    }
    if (!loud) {
      this.run = 0
      if (this.out > 0.03) {
        // Up fast and down slowly, so the loudest echo of a sentence is remembered.
        const now = Math.max(0.03, mic / this.out)
        this.echo += (now - this.echo) * (now > this.echo ? 0.4 : 0.015)
      }
      return ''
    }
    this.run += 1
    if (this.run < START) return ''
    this.test = 1
    this.before = mic
    return 'duck'
  }

  /** Ready for the next answer, still knowing the echo of this phone. */
  fresh(): this { this.reset(); this.out = this.since = 0; this.kept = []; return this }

  private kept: Int16Array<ArrayBuffer>[] = []
  /** Pieces since the farmer may have begun; Mitra's own words before that are left out. */
  private since = 0

  /** One piece of sound while Mitra talks. With the cut come the farmer's first words, from just before it. */
  hear(sound: Int16Array<ArrayBuffer>, out: number): { cue: Cue; words: Int16Array<ArrayBuffer>[] } {
    this.kept = [...this.kept.slice(-33), sound]
    this.since = this.since > 26 ? 0 : this.since && this.since + 1
    const cue = this.step(loudness(sound), out)
    if (cue === 'duck') this.since ||= 1
    if (cue !== 'cut') return { cue, words: [] }
    const words = this.kept.slice(-(this.since + 7))
    this.fresh()
    return { cue, words }
  }

  private reset() { this.run = this.test = this.hits = this.back = this.sent = 0 }
}

const RATE = 16000
const RELAY = `registerProcessor('relay', class extends AudioWorkletProcessor {
  constructor() { super(); this.kept = new Int16Array(960); this.at = 0 }
  process([input]) {
    for (const v of input[0] ?? []) {
      this.kept[this.at++] = Math.max(-1, Math.min(1, v)) * 32767
      if (this.at === this.kept.length) { this.port.postMessage(this.kept.slice().buffer); this.at = 0 }
    }
    return true
  }
})`

/** Gives the mic's sound in pieces of 60 ms at 16 kHz until the context is closed. */
export async function relay(mic: MediaStream, onSound: (sound: Int16Array<ArrayBuffer>) => void): Promise<AudioContext> {
  const ear = new AudioContext({ sampleRate: RATE })
  const code = URL.createObjectURL(new Blob([RELAY], { type: 'text/javascript' }))
  await ear.audioWorklet.addModule(code).finally(() => URL.revokeObjectURL(code))
  if (ear.state === 'closed') return ear
  const node = new AudioWorkletNode(ear, 'relay')
  node.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => onSound(new Int16Array(data))
  ear.createMediaStreamSource(mic).connect(node)
  node.connect(ear.destination)
  void ear.resume()
  return ear
}

export function wav(pieces: Int16Array<ArrayBuffer>[]): Blob {
  const size = pieces.reduce((sum, piece) => sum + piece.byteLength, 0)
  const head = new DataView(new ArrayBuffer(44))
  const word = (at: number, text: string) => [...text].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF'); word(8, 'WAVEfmt '); word(36, 'data')
  head.setUint32(4, 36 + size, true); head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true)
  head.setUint32(24, RATE, true); head.setUint32(28, RATE * 2, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); head.setUint32(40, size, true)
  return new Blob([head, ...pieces], { type: 'audio/wav' })
}
