import { CutIn, loudness, relay, wav } from './cutin'
import type { SpeechPlayer } from './player'

export type RecorderEnd = 'speech' | 'silence' | 'cancel' | 'limit'

export interface RecorderOptions {
  onLevel?: (level: number) => void
  onSpeechStart?: () => void
  silenceMs?: number
  noSpeechMs?: number
  maxMs?: number
  speechFrames?: number
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  return MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? ''
}

export class VoiceRecorder {
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private finish: ((end: RecorderEnd) => void) | null = null
  private opening: Promise<void> | null = null
  private ear: Promise<AudioContext> | null = null
  private heard: ((sound: Int16Array<ArrayBuffer>) => void) | null = null
  /** Kept for the whole talk, since it learns how much of Mitra this phone hears back. */
  private detector = new CutIn()
  private generation = 0
  private microphoneGeneration = 0

  get supported(): boolean {
    return Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined'
  }

  async open(): Promise<void> {
    if (this.stream?.active) return
    if (this.opening) return this.opening
    const generation = this.microphoneGeneration
    const opening = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    }).then((stream) => {
      if (this.microphoneGeneration !== generation) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      this.stream = stream
      this.context = new AudioContext()
      this.analyser = this.context.createAnalyser()
      this.analyser.fftSize = 1024
      this.source = this.context.createMediaStreamSource(stream)
      this.source.connect(this.analyser)
    })
    this.opening = opening
    try {
      await opening
    } finally {
      if (this.opening === opening) this.opening = null
    }
  }

  async record(options: RecorderOptions = {}): Promise<{ blob: Blob; end: RecorderEnd; spoke: boolean }> {
    const generation = ++this.generation
    await this.open()
    if (this.context?.state === 'suspended') await this.context.resume()
    if (generation !== this.generation || !this.stream?.active) return { blob: new Blob(), end: 'cancel', spoke: false }
    const mime = pickMime()
    const recorder = new MediaRecorder(this.stream!, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined)
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data)
    let finish!: (end: RecorderEnd) => void
    const ended = new Promise<RecorderEnd>((resolve) => (finish = resolve))
    recorder.start(250)
    this.finish = finish
    recorder.onerror = () => finish('cancel')
    const stopped = new Promise<void>((resolve) => (recorder.onstop = () => { finish('cancel'); resolve() }))
    const { timer, spoke } = this.watch(options, finish)
    const end = await ended
    window.clearInterval(timer)
    if (this.finish === finish) this.finish = null
    if (recorder.state !== 'inactive' && this.stream?.active) recorder.stop()
    if (end === 'cancel') return { blob: new Blob(), end, spoke: false }
    await stopped
    return { blob: new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' }), end, spoke: spoke() }
  }

  /**
   * Keeps listening while Mitra talks. When the farmer cuts in, `onCut` is called at once and `onSaid` gets all the
   * words, from just before the cut to the next pause. Gives back how to stop, which does nothing after a cut.
   */
  overhear(player: SpeechPlayer, onCut: () => void, onSaid: (blob: Blob) => void, onLevel: (level: number) => void): () => void {
    const detector = this.detector.fresh()
    let kept: Int16Array<ArrayBuffer>[] = []
    let cut = false
    let still = 0
    const done = (end: RecorderEnd) => {
      if (this.heard === hear) this.heard = null
      if (this.finish === done) this.finish = null
      if (end !== 'cancel') onSaid(wav(kept))
    }
    const hear = (sound: Int16Array<ArrayBuffer>) => {
      if (cut) {
        const mic = loudness(sound)
        kept.push(sound)
        onLevel(Math.min(1, mic * 12))
        still = mic > 0.012 ? 0 : still + 1
        if (still > 14 || kept.length > 480) done('speech')
        return
      }
      const out = player.loudness()
      if (out === null) return
      const { cue, words } = detector.hear(sound, out)
      if (cue === 'duck' || cue === 'release') player.duck(cue === 'duck')
      if (cue !== 'cut') return
      cut = true
      kept = words
      onCut()
      this.finish = done
    }
    this.heard = hear
    void this.open().then(() => { if (this.stream) this.ear ??= relay(this.stream, (sound) => this.heard?.(sound)) }).catch(() => undefined)
    return () => { if (!cut) { player.duck(false); done('cancel') } }
  }

  stop(end: RecorderEnd = 'speech'): void {
    if (end === 'cancel') this.generation += 1
    this.finish?.(end)
    this.finish = null
  }

  close(): void {
    this.stop('cancel')
    this.microphoneGeneration += 1
    this.opening = null
    this.stream?.getTracks().forEach((track) => track.stop())
    void this.context?.close()
    void this.ear?.then((ear) => ear.close()).catch(() => undefined)
    this.ear = this.heard = null
    this.stream = null
    this.context = null
    this.analyser = null
    this.source = null
  }

  private watch(options: RecorderOptions, finish: (end: RecorderEnd) => void) {
    const { silenceMs = 850, noSpeechMs = 7000, maxMs = 30000, speechFrames = 1 } = options
    const samples = new Float32Array(this.analyser!.fftSize)
    const started = performance.now()
    let floor = 0.006
    let speaking = false
    let voiceFrames = 0
    let lastVoice = started
    const analyser = this.analyser!
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
      const now = performance.now()
      options.onLevel?.(Math.min(1, rms * 12))
      if (!speaking) floor = floor * 0.95 + rms * 0.05
      const threshold = Math.max(0.012, floor * 2.8)
      if (rms > threshold) {
        voiceFrames += 1
        if (voiceFrames >= speechFrames) {
          if (!speaking) options.onSpeechStart?.()
          speaking = true
        }
        if (speaking) lastVoice = now
      } else voiceFrames = 0
      if (speaking && now - lastVoice > silenceMs) finish('speech')
      else if (!speaking && now - started > noSpeechMs) finish('silence')
      else if (now - started > maxMs) finish('limit')
    }, 50)
    return { timer, spoke: () => speaking }
  }
}
