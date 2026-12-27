/** Every sound is made on the phone, so there is nothing to download. */
let context: AudioContext | null = null
let out: GainNode | null = null
let hiss: AudioBuffer | null = null

/** Phones only allow sound after a tap, so this runs on the first one. */
export function wakeSounds() {
  if (!context) {
    context = new AudioContext()
    out = context.createGain()
    out.gain.value = 0.5
    const soft = context.createDynamicsCompressor()
    out.connect(soft).connect(context.destination)
    hiss = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  }
  if (context.state === 'suspended') void context.resume()
}

export function quiet() {
  void context?.suspend()
}

function shape(at: number, long: number, loud: number, attack = 0.008): GainNode {
  const gain = context!.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(loud, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(long, attack + 0.01))
  gain.connect(out!)
  return gain
}

/** One note that may slide from one pitch to another. */
function tone(from: number, to: number, long: number, { type = 'sine' as OscillatorType, loud = 0.3, wait = 0, attack = 0.008, shake = 0 } = {}) {
  const at = context!.currentTime + wait
  const voice = context!.createOscillator()
  voice.type = type
  voice.frequency.setValueAtTime(from, at)
  voice.frequency.exponentialRampToValueAtTime(to, at + long)
  if (shake) {
    const wobble = context!.createOscillator()
    const depth = context!.createGain()
    wobble.frequency.value = shake
    depth.gain.value = from * 0.03
    wobble.connect(depth).connect(voice.frequency)
    wobble.start(at)
    wobble.stop(at + long)
  }
  voice.connect(shape(at, long, loud, attack))
  voice.start(at)
  voice.stop(at + long + 0.02)
}

/** Wind, water, crumbs and drums: noise with only some pitches left in. */
function air(from: number, to: number, long: number, { loud = 0.3, wait = 0, attack = 0.008, narrow = 1, type = 'bandpass' as BiquadFilterType } = {}) {
  const at = context!.currentTime + wait
  const source = context!.createBufferSource()
  source.buffer = hiss
  source.loop = true
  const filter = context!.createBiquadFilter()
  filter.type = type
  filter.Q.value = narrow
  filter.frequency.setValueAtTime(from, at)
  filter.frequency.exponentialRampToValueAtTime(to, at + long)
  source.connect(filter).connect(shape(at, long, loud, attack))
  source.start(at, Math.random())
  source.stop(at + long + 0.02)
}

const NOTES = [523, 587, 659, 784, 880, 1047]
const tune = (steps: number[], gap: number, play: (pitch: number, wait: number) => void) => steps.forEach((step, i) => play(NOTES[step], i * gap))

const SOUNDS = {
  pop: () => tone(300, 900, 0.09, { loud: 0.35 }),
  boing: () => tone(160, 420, 0.32, { type: 'triangle', loud: 0.4, shake: 22 }),
  land: () => tone(150, 60, 0.14, { loud: 0.5 }),
  step: () => air(320, 160, 0.09, { loud: 3 }),
  hello: () => { tone(520, 700, 0.14, { type: 'triangle' }); tone(700, 560, 0.2, { type: 'triangle', wait: 0.16 }) },
  la: () => tune([0, 2, 3, 2], 0.28, (p, wait) => tone(p, p, 0.27, { type: 'triangle', loud: 0.22, wait, attack: 0.05, shake: 6 })),
  chat: () => [0, 0.11, 0.24, 0.33].forEach((wait, i) => tone(420 + i * 40, 360 + i * 60, 0.08, { type: 'triangle', loud: 0.18, wait })),
  music: () => tune([0, 3, 2, 4], 0.3, (p, wait) => tone(p, p, 0.28, { loud: 0.14, wait })),
  cheer: () => { tune([0, 2, 3, 5], 0.09, (p, wait) => tone(p, p, 0.22, { type: 'triangle', loud: 0.2, wait })); air(900, 1800, 0.9, { loud: 0.1, attack: 0.2 }) },
  rain: () => air(3200, 2600, 2.4, { loud: 0.09, attack: 0.3, narrow: 0.4 }),
  drip: () => [0, 0.13, 0.3].forEach((wait, i) => tone(900 + i * 160, 1700 + i * 120, 0.07, { loud: 0.2, wait })),
  coin: () => { tone(988, 988, 0.08, { type: 'square', loud: 0.1 }); tone(1319, 1319, 0.35, { type: 'square', loud: 0.1, wait: 0.08 }) },
  hmm: () => tone(240, 300, 0.4, { type: 'triangle', loud: 0.25, attack: 0.06 }),
  tick: () => tone(1500, 1500, 0.05, { type: 'square', loud: 0.3 }),
  stamp: () => { tone(120, 60, 0.12, { loud: 0.6 }); air(900, 400, 0.06, { loud: 0.3 }) },
  snore: () => { air(180, 320, 0.8, { loud: 0.4, attack: 0.4, narrow: 4 }); tone(700, 1200, 0.5, { loud: 0.06, wait: 1.1, attack: 0.2 }) },
  beat: () => tone(140, 45, 0.16, { loud: 0.7 }),
  hat: () => air(8000, 7000, 0.05, { loud: 0.7 }),
  whoosh: () => air(400, 1800, 0.35, { loud: 0.3, attack: 0.15 }),
  hit: () => { air(1600, 700, 0.06, { loud: 0.8 }); tone(420, 200, 0.09, { type: 'triangle', loud: 0.5 }) },
  kick: () => { tone(200, 80, 0.12, { loud: 0.6 }); air(600, 300, 0.05, { loud: 0.3 }) },
  bowl: () => { for (const p of [392, 788, 1180]) tone(p, p, 2, { loud: 0.12 }) },
  clank: () => { for (const p of [620, 930, 1480]) tone(p, p * 0.98, 0.25, { type: 'square', loud: 0.05 }) },
  wind: () => air(500, 900, 2.2, { loud: 0.16, attack: 0.9, narrow: 2 }),
  sip: () => { air(1800, 3600, 0.4, { loud: 0.16, attack: 0.2, narrow: 5 }); tone(300, 220, 0.35, { type: 'triangle', loud: 0.18, wait: 0.55, attack: 0.05 }) },
  munch: () => [0, 0.14].forEach((wait) => air(1500, 700, 0.09, { loud: 0.5, wait, narrow: 2 })),
  low: () => { tone(110, 65, 0.25, { loud: 0.8 }); air(200, 100, 0.06, { loud: 0.4 }) },
  high: () => { tone(380, 300, 0.11, { loud: 0.45 }); air(1800, 1500, 0.04, { loud: 0.3 }) },
  flute: () => tune([2, 3, 4, 3, 2, 0], 0.32, (p, wait) => { tone(p, p, 0.31, { loud: 0.22, wait, attack: 0.05, shake: 5 }); air(p * 2, p * 2, 0.25, { loud: 0.03, wait, narrow: 6 }) }),
  pluck: () => tune([0, 2, 3, 5], 0.05, (p, wait) => tone(p / 2, p / 2, 0.6, { type: 'sawtooth', loud: 0.1, wait, attack: 0.003 })),
  dig: () => air(900, 300, 0.22, { loud: 0.5, attack: 0.03 }),
  seeds: () => [0, 0.04, 0.09, 0.13, 0.19].forEach((wait) => air(5200, 4200, 0.03, { loud: 0.2, wait })),
  slice: () => air(2600, 6500, 0.16, { loud: 0.3, attack: 0.05, narrow: 3 }),
  engine: () => { for (let i = 0; i < 16; i += 1) tone(82, 60, 0.09, { type: 'sawtooth', loud: 0.16, wait: i * 0.15 }) },
  hum: () => { tone(230, 250, 2.3, { type: 'sawtooth', loud: 0.05, attack: 0.3, shake: 30 }); tone(345, 370, 2.3, { type: 'sawtooth', loud: 0.03, attack: 0.3, shake: 26 }) },
  bee: () => tone(210, 260, 2.2, { type: 'sawtooth', loud: 0.07, attack: 0.3, shake: 18 }),
  cluck: () => [0, 0.16, 0.32].forEach((wait, i) => tone(520 + (i === 2 ? 260 : 0), 380 + (i === 2 ? 300 : 0), 0.1, { type: 'square', loud: 0.08, wait })),
  chirp: () => [0, 0.13].forEach((wait) => tone(2400, 3200, 0.08, { loud: 0.12, wait })),
  giggle: () => [0, 0.1, 0.2, 0.31].forEach((wait, i) => tone(620 + (i % 2) * 130, 520 + (i % 2) * 90, 0.09, { type: 'triangle', loud: 0.3, wait })),
  laugh: () => [0, 0.17, 0.34, 0.51, 0.68].forEach((wait, i) => tone(470 - i * 22, 330 - i * 14, 0.14, { type: 'triangle', loud: 0.34, wait })),
  sob: () => [0, 0.5].forEach((wait) => tone(520, 300, 0.42, { type: 'triangle', loud: 0.24, wait, attack: 0.06, shake: 9 })),
  growl: () => tone(120, 80, 0.7, { type: 'sawtooth', loud: 0.22, attack: 0.08, shake: 24 }),
  steam: () => air(4200, 5200, 0.5, { loud: 0.16, attack: 0.05 }),
  heart: () => [0, 0.2].forEach((wait) => tone(85, 50, 0.16, { loud: 0.7, wait })),
  gasp: () => { air(900, 2600, 0.28, { loud: 0.22, attack: 0.15 }); tone(500, 1050, 0.25, { type: 'triangle', loud: 0.28, wait: 0.05 }) },
  wobble: () => tone(620, 330, 1.2, { type: 'triangle', loud: 0.2, shake: 7 }),
  inhale: () => air(700, 1900, 0.5, { loud: 0.16, attack: 0.4 }),
  sneeze: () => { air(2800, 900, 0.32, { loud: 0.8 }); tone(620, 240, 0.25, { type: 'triangle', loud: 0.35 }) },
  bugle: () => tune([0, 0, 3, 5], 0.2, (p, wait) => tone(p, p, 0.19, { type: 'sawtooth', loud: 0.08, wait, attack: 0.02 })),
  crackle: () => [0, 0.07, 0.11, 0.2, 0.26, 0.34].forEach((wait) => air(3800, 2400, 0.02, { loud: 0.3, wait })),
  rise: () => tone(420, 1900, 0.5, { loud: 0.12, attack: 0.05 }),
  boom: () => { air(420, 70, 0.7, { loud: 0.8, type: 'lowpass' }); [0.12, 0.2, 0.26, 0.35, 0.42].forEach((wait) => air(4200, 3000, 0.03, { loud: 0.2, wait })) },
  splash: () => air(900, 3000, 0.4, { loud: 0.4, attack: 0.03 }),
  bubble: () => [0, 0.12, 0.26].forEach((wait, i) => tone(380 + i * 130, 760 + i * 200, 0.1, { loud: 0.2, wait })),
  sparkle: () => tune([3, 5, 4, 5], 0.07, (p, wait) => tone(p * 2, p * 2, 0.25, { loud: 0.1, wait })),
  blast: () => { air(200, 900, 1.6, { loud: 0.6, attack: 0.3, type: 'lowpass' }); tone(90, 260, 1.5, { type: 'sawtooth', loud: 0.1, attack: 0.3 }) },
  chime: () => tune([5, 4, 3, 2], 0.18, (p, wait) => tone(p * 2, p * 2, 0.8, { loud: 0.07, wait })),
  blow: () => air(1100, 700, 0.5, { loud: 0.3, attack: 0.1 }),
  birthday: () => [[392, 0], [392, 0.18], [440, 0.3], [392, 0.6], [523, 0.9], [494, 1.2]].forEach(([p, wait]) => tone(p, p, 0.26, { type: 'triangle', loud: 0.2, wait })),
  page: () => air(3000, 5200, 0.2, { loud: 0.2, attack: 0.06 }),
} satisfies Record<string, () => void>

export type SoundName = keyof typeof SOUNDS
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[]

export function sound(name: SoundName) {
  if (context?.state === 'running') SOUNDS[name]()
}
