type Segment = { audio: string | null; text: string }

function decodeBase64(data: string): ArrayBuffer {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export class SpeechPlayer {
  private context: AudioContext | null = null
  private segments = new Map<number, Segment>()
  private texts = new Map<number, string>()
  private next = 0
  private playing = false
  private sources = new Set<AudioBufferSourceNode>()
  private generation = 0
  private complete = false
  private fillers: AudioBuffer[] = []
  private fillerLanguage = ''
  private filler: AudioBufferSourceNode | null = null
  onIdle: () => void = () => undefined
  onStart: () => void = () => undefined
  language = 'en-IN'

  unlock(): void {
    this.context ??= new AudioContext()
    if (this.context.state === 'suspended') void this.context.resume()
  }

  get busy(): boolean {
    return this.playing || this.next < this.texts.size
  }

  async loadFillers(language: string, urls: string[]): Promise<void> {
    if (this.fillerLanguage === language) return
    this.fillerLanguage = language
    this.context ??= new AudioContext()
    const buffers = await Promise.all(
      urls.map(async (url) => this.context!.decodeAudioData(await (await fetch(url)).arrayBuffer()).catch(() => null)),
    )
    if (this.fillerLanguage === language) this.fillers = buffers.filter((b): b is AudioBuffer => Boolean(b))
  }

  playFiller(): void {
    if (!this.context || this.playing || this.next > 0 || this.filler || this.fillers.length === 0) return
    const source = this.context.createBufferSource()
    source.buffer = this.fillers[Math.floor(Math.random() * this.fillers.length)]
    source.connect(this.context.destination)
    this.filler = source
    source.onended = () => {
      if (this.filler === source) this.filler = null
    }
    source.start()
  }

  private stopFiller(): void {
    this.filler?.stop()
    this.filler = null
  }

  reset(): void {
    this.stopFiller()
    this.generation += 1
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
      if (this.next === 0) {
        this.stopFiller()
        this.onStart()
      }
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
      source.connect(this.context!.destination)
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
      utterance.rate = 1.02
      utterance.onend = () => resolve()
      utterance.onerror = () => resolve()
      synth.speak(utterance)
    })
  }
}
