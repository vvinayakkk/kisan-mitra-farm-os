import { loudness } from './cutin'
import { read } from './storage'

/** Slower speech when the farmer asked for it, kept on this phone. */
const rate = () => (read<string>('km.pace', 'normal') === 'slow' ? 0.85 : 1)
type Segment = { audio: string | null; text: string }

function decodeBase64(data: string): ArrayBuffer {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export class SpeechPlayer {
  private context: AudioContext | null = null
  private volume: GainNode | null = null
  private meter: AnalyserNode | null = null
  private segments = new Map<number, Segment>()
  private texts = new Map<number, string>()
  private next = 0
  private playing = false
  private sources = new Set<AudioBufferSourceNode>()
  private generation = 0
  private complete = false
  onIdle: () => void = () => undefined
  onStart: () => void = () => undefined
  onSegment: (index: number) => void = () => undefined
  language = 'en-IN'

  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext()
      this.volume = this.context.createGain()
      this.meter = this.context.createAnalyser()
      this.volume.connect(this.meter).connect(this.context.destination)
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  /** How loud Mitra is now; null when the phone's own voice speaks, which cannot be measured. */
  loudness(): number | null {
    if (globalThis.speechSynthesis?.speaking) return null
    if (!this.meter) return 0
    const wave = new Float32Array(this.meter.fftSize)
    this.meter.getFloatTimeDomainData(wave)
    return loudness(wave)
  }

  /** Softer while the farmer may be cutting in. */
  duck(on: boolean): void {
    this.volume?.gain.setTargetAtTime(on ? 0.2 : 1, this.context!.currentTime, 0.02)
  }

  get busy(): boolean {
    return this.playing || this.next < this.texts.size
  }

  /** A few words about the request while the answer is being made; the answer waits for them to end. */
  async lead(data: string | null): Promise<void> {
    if (!data || this.playing || this.next > 0) return
    this.unlock()
    const generation = this.generation
    this.playing = true
    try {
      await this.playBuffer(await this.context!.decodeAudioData(decodeBase64(data)), generation)
    } catch { /* The answer follows anyway. */ }
    if (generation !== this.generation) return
    this.playing = false
    void this.pump()
  }

  reset(): void {
    this.generation += 1
    this.duck(false)
    this.sources.forEach((source) => source.stop())
    this.sources.clear()
    globalThis.speechSynthesis?.cancel()
    this.segments.clear()
    this.texts.clear()
    this.next = 0
    this.playing = false
    this.complete = false
  }

  text(index: number, text: string): void {
    this.texts.set(index, text)
  }

  audio(index: number, data: string | null): void {
    this.segments.set(index, { audio: data, text: this.texts.get(index) ?? '' })
    void this.pump()
  }

  finish(): void {
    this.complete = true
    for (const [index, text] of this.texts) {
      if (index >= this.next && !this.segments.has(index)) this.segments.set(index, { audio: null, text })
    }
    void this.pump()
  }

  async playUrl(url: string): Promise<void> {
    this.unlock()
    const generation = this.generation
    const response = await fetch(url)
    if (!response.ok) throw new Error('no audio')
    const buffer = await this.context!.decodeAudioData(await response.arrayBuffer())
    await this.playBuffer(buffer, generation)
  }

  private async pump(): Promise<void> {
    if (this.playing) return
    const generation = this.generation
    while (this.segments.has(this.next) && generation === this.generation) {
      const segment = this.segments.get(this.next)!
      this.playing = true
      if (this.next === 0) this.onStart()
      this.onSegment(this.next)
      await this.playSegment(segment, generation)
      if (generation !== this.generation) return
      this.next += 1
    }
    if (generation !== this.generation) return
    this.playing = false
    if (this.complete && this.next >= this.texts.size) this.onIdle()
  }

  private async playSegment(segment: Segment, generation: number): Promise<void> {
    if (!segment.audio && !segment.text.trim()) return
    try {
      if (!segment.audio) throw new Error('no audio')
      this.unlock()
      const buffer = await this.context!.decodeAudioData(decodeBase64(segment.audio))
      await this.playBuffer(buffer, generation)
    } catch {
      if (generation === this.generation) await this.speakFallback(segment.text)
    }
  }

  private playBuffer(buffer: AudioBuffer, generation: number): Promise<void> {
    return new Promise((resolve) => {
      if (generation !== this.generation) return resolve()
      const source = this.context!.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate()
      source.connect(this.volume!)
      source.onended = () => {
        this.sources.delete(source)
        resolve()
      }
      this.sources.add(source)
      source.start()
    })
  }

  private speakFallback(text: string): Promise<void> {
    const synth = globalThis.speechSynthesis
    if (!synth || !text) return Promise.resolve()
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = this.language
      utterance.rate = 1.02 * rate()
      utterance.onend = () => resolve()
      utterance.onerror = () => resolve()
      synth.speak(utterance)
    })
  }
}
