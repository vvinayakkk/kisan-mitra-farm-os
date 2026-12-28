import { api } from './api'
import { read } from './storage'

/** What the call does with what it hears. */
export interface LiveHooks {
  heard: (text: string) => void
  said: (text: string) => void
  /** Mitra finished, or the farmer cut in. */
  turned: () => void
  state: (phase: 'listening' | 'speaking' | 'idle') => void
  level: (level: number) => void
  work: (ask: { kind: string; words: string; shows: string }) => Promise<string>
  look: () => Promise<Blob | null>
  /** The line broke and could not be opened again. */
  lost: () => void
}
interface Pass { url: string; model: string }
interface Message {
  setupComplete?: object
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string; mimeType: string } }[] }
    inputTranscription?: { text?: string }; outputTranscription?: { text?: string }
    interrupted?: boolean; turnComplete?: boolean
  }
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, string> }[] }
  toolCallCancellation?: { ids?: string[] }
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean }
}

const [IN, OUT, WAIT, REST, LOOK, SILENT] = [16000, 24000, 6000, 300000, 1000, 150000]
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
/** After a refusal the ordinary call is used for a while, so nobody waits for nothing. */
let restUntil = 0

const pack = (bytes: Uint8Array) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}
export const unpack = (data: string): Float32Array<ArrayBuffer> => {
  const text = atob(data)
  const out = new Float32Array(text.length >> 1)
  for (let i = 0; i < out.length; i += 1) out[i] = ((text.charCodeAt(i * 2) | (text.charCodeAt(i * 2 + 1) << 8)) << 16 >> 16) / 32768
  return out
}
const limit = <T,>(job: Promise<T>, ms: number) => Promise.race([job, new Promise<never>((_, no) => window.setTimeout(() => no(new Error('late')), ms))])

/** One open line to Google: the voice and the camera go out all the time, speech comes back as it is made. */
export class Live {
  private socket: WebSocket | null = null
  private mic: MediaStream | null = null
  private ear: AudioContext | null = null
  private mouth: AudioContext | null = null
  private meter: AnalyserNode | null = null
  private playing = new Set<AudioBufferSourceNode>()
  private until = 0
  private timers: number[] = []
  private handle = ''
  private shut = false
  private loud = 0
  private speaking = false
  private complete = true
  private dropped = new Set<string>()
  private fails = 0
  /** Google took the settings; anything sent earlier would be lost. */
  private up = false
  private unsent: string[] = []
  /** An answer is still coming in, and its rest is not wanted any more. */
  private making = false
  private unwanted = false
  private stirred = performance.now()
  muted = false

  private constructor(private language: string, private hooks: LiveHooks) {}

  static async open(language: string, hooks: LiveHooks, cancelled: () => boolean): Promise<Live> {
    if (Date.now() < restUntil) throw new Error('resting')
    const line = new Live(language, hooks)
    try {
      await Promise.all([line.connect(), line.listen()])
      if (cancelled()) throw new Error('cancelled')
      line.run()
      return line
    } catch (error) {
      line.close()
      if (!cancelled() && !(error instanceof DOMException)) restUntil = Date.now() + REST
      throw error
    }
  }

  private async connect(): Promise<void> {
    const pass = await limit(api.post<Pass>('/call/live', { language: this.language, handle: this.handle, slow: read<string>('km.pace', 'normal') === 'slow' }), WAIT)
    if (this.shut) throw new Error('closed')
    const socket = new WebSocket(pass.url)
    socket.binaryType = 'arraybuffer'
    this.socket = socket
    this.up = false
    await limit(new Promise<void>((ready, no) => {
      socket.onopen = () => socket.send(JSON.stringify({ setup: { model: pass.model } }))
      socket.onclose = () => { no(new Error('refused')); if (this.socket === socket && !this.shut) void this.again() }
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer)) as Message
        if (message.setupComplete) { this.up = true; ready(); if (this.unsent.length) window.setTimeout(() => this.unsent.splice(0).forEach((text) => this.send({ text })), 700) }
        else if (this.socket === socket) this.take(message)
      }
    }), WAIT)
  }

  private opened = false
  /** Google closes a long line now and then; the talk goes on where it was. */
  private async again(): Promise<void> {
    if (!this.opened) return
    this.hush()
    this.making = this.unwanted = this.up = false
    this.hooks.turned()
    this.socket = null
    this.fails += 1
    try {
      if (this.fails > 3) throw new Error('lost')
      await this.connect()
    } catch {
      if (this.shut) return
      restUntil = Date.now() + REST
      this.close()
      this.hooks.lost()
    }
  }

  private async listen(): Promise<void> {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
    this.mic = mic
    if (this.shut) return this.close()
    this.ear = new AudioContext({ sampleRate: IN })
    const code = URL.createObjectURL(new Blob([RELAY], { type: 'text/javascript' }))
    await this.ear.audioWorklet.addModule(code).finally(() => URL.revokeObjectURL(code))
    if (this.shut) return
    const relay = new AudioWorkletNode(this.ear, 'relay')
    relay.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (this.muted || document.hidden) return
      const sound = new Int16Array(data)
      let sum = 0
      for (const v of sound) sum += v * v
      this.loud = Math.min(1, Math.sqrt(sum / sound.length) / 2700)
      this.send({ audio: { data: pack(new Uint8Array(data)), mimeType: `audio/pcm;rate=${IN}` } })
    }
    this.ear.createMediaStreamSource(mic).connect(relay)
    relay.connect(this.ear.destination)
    void this.ear.resume()
  }

  private run(): void {
    this.opened = true
    this.mouth = new AudioContext({ sampleRate: OUT })
    this.meter = this.mouth.createAnalyser()
    this.meter.connect(this.mouth.destination)
    void this.mouth.resume()
    const wave = new Float32Array(this.meter.fftSize)
    this.timers.push(window.setInterval(() => {
      if (this.speaking) {
        this.meter!.getFloatTimeDomainData(wave)
        this.hooks.level(Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 6))
        if (this.complete && !this.playing.size) this.rest()
      } else {
        this.hooks.level(this.muted ? 0 : this.loud)
        if (!this.muted && performance.now() - this.stirred > SILENT) { this.mute(true); this.hooks.state('idle') }
      }
    }, 90))
    let busy = false
    this.timers.push(window.setInterval(async () => {
      if (busy || this.muted || document.hidden) return
      busy = true
      try {
        const picture = await this.hooks.look()
        if (picture) this.send({ video: { data: pack(new Uint8Array(await picture.arrayBuffer())), mimeType: 'image/jpeg' } })
      } finally { busy = false }
    }, LOOK))
  }

  private send(input: object): void {
    // A slow network must not pile up old sound and pictures.
    if (this.up && this.socket?.readyState === WebSocket.OPEN && this.socket.bufferedAmount < 400000) this.socket.send(JSON.stringify({ realtimeInput: input }))
  }

  private take(message: Message): void {
    const { serverContent: now, toolCall, toolCallCancellation, sessionResumptionUpdate: kept } = message
    if (kept?.resumable && kept.newHandle) this.handle = kept.newHandle
    toolCallCancellation?.ids?.forEach((id) => this.dropped.add(id))
    if (now || toolCall) this.stirred = performance.now()
    if (now?.interrupted) { this.making = false; this.hush(); this.unwanted = false; this.hooks.turned() }
    if (now?.inputTranscription?.text) this.hooks.heard(now.inputTranscription.text)
    if (now?.modelTurn) this.making = true
    if (now?.outputTranscription?.text && !this.unwanted) this.hooks.said(now.outputTranscription.text)
    for (const part of now?.modelTurn?.parts ?? []) if (part.inlineData?.data && !this.unwanted) this.play(unpack(part.inlineData.data))
    if (now?.turnComplete) { this.complete = true; this.making = this.unwanted = false; this.fails = 0; this.hooks.turned(); if (!this.playing.size) this.rest() }
    for (const call of toolCall?.functionCalls ?? []) void this.job(call)
  }

  private async job(call: { id: string; name: string; args?: Record<string, string> }): Promise<void> {
    const { kind = 'do', words = '', shows = '' } = call.args ?? {}
    const result = await this.hooks.work({ kind, words, shows }).catch(() => 'It did not work. Ask the farmer to try once more.')
    if (this.dropped.has(call.id) || this.socket?.readyState !== WebSocket.OPEN) return
    this.socket.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response: { result } }] } }))
  }

  private play(sound: Float32Array<ArrayBuffer>): void {
    if (!this.mouth || !sound.length) return
    if (!this.speaking) { this.speaking = true; this.hooks.state('speaking') }
    this.complete = false
    const buffer = this.mouth.createBuffer(1, sound.length, OUT)
    buffer.copyToChannel(sound, 0)
    const source = this.mouth.createBufferSource()
    source.buffer = buffer
    source.connect(this.meter!)
    this.until = Math.max(this.until, this.mouth.currentTime + 0.04)
    source.start(this.until)
    this.until += buffer.duration
    this.playing.add(source)
    source.onended = () => this.playing.delete(source)
  }

  private rest(): void {
    if (!this.speaking) return
    this.speaking = false
    this.hooks.state('listening')
  }

  /** Stops speaking at once. */
  hush(): void {
    this.playing.forEach((source) => { source.onended = null; source.stop() })
    this.playing.clear()
    this.until = 0
    this.complete = true
    this.unwanted = this.making
    this.rest()
  }

  say(text: string): void {
    this.hush()
    this.hooks.turned()
    this.stirred = performance.now()
    if (this.muted) { this.mute(false); this.hooks.state('listening') }
    if (this.up) this.send({ text })
    else this.unsent.push(text)
  }
  mute(on: boolean): void { this.muted = on; this.stirred = performance.now(); if (on) this.send({ audioStreamEnd: true }) }

  close(): void {
    this.shut = true
    this.timers.forEach((timer) => window.clearInterval(timer))
    this.timers = []
    this.playing.forEach((source) => { source.onended = null; source.stop() })
    this.playing.clear()
    this.mic?.getTracks().forEach((track) => track.stop())
    if (this.ear?.state !== 'closed') void this.ear?.close()
    if (this.mouth?.state !== 'closed') void this.mouth?.close()
    this.socket?.close()
    this.socket = null
  }
}
