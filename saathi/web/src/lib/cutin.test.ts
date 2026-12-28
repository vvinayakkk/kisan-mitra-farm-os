import { expect, it } from 'vitest'
import { CutIn, wav, type Cue } from './cutin'

/** Mitra talks at `voice`; the mic gets `echo` of it and the farmer's sound. */
function run(echo: number, farmer: (step: number) => number, steps = 120): { cues: Cue[]; cutAt: number } {
  const ear = new CutIn()
  const cues: Cue[] = []
  let gain = 1
  for (let i = 0; i < steps; i += 1) {
    const out = gain * (0.12 + 0.08 * Math.sin(i / 2))
    const cue = ear.step(Math.hypot(out * echo, farmer(i), 0.003), out)
    if (cue === 'duck') gain = 0.2
    if (cue === 'release') gain = 1
    if (cue) cues.push(cue)
    if (cue === 'cut') return { cues, cutAt: i }
  }
  return { cues, cutAt: -1 }
}

it.each([0, 0.05, 0.3, 0.9, 1.5])('never takes its own echo of %s for the farmer', (echo) => {
  const { cues } = run(echo, () => 0, 600)
  expect(cues).not.toContain('cut')
  expect(cues.filter((cue) => cue === 'duck').length).toBeLessThan(4)
})

it.each([0, 0.05, 0.3, 0.6, 0.9])('stops within 0.7 s when the farmer talks over an echo of %s', (echo) => {
  const { cutAt } = run(echo, (i) => (i > 40 ? 0.16 : 0))
  expect(cutAt).toBeGreaterThan(40)
  expect(cutAt).toBeLessThan(52)
})

/** Speech is uneven: loud and soft syllables, and a pause every second or so. */
const talk = (i: number, size: number) => (i % 19 > 14 ? 0.002 : size * (0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.6))))

function real(echo: number, farmer: (step: number) => number, steps: number) {
  const ear = new CutIn()
  let [gain, last, ducks] = [1, 0, 0]
  for (let i = 0; i < steps; i += 1) {
    const out = gain * talk(i, 0.32)
    const cue = ear.step(Math.hypot((out * 0.4 + last * 0.6) * echo, farmer(i), 0.003), out)
    last = out
    if (cue === 'duck') { gain = 0.2; ducks += 1 }
    if (cue === 'release') gain = 1
    if (cue === 'cut') return { cutAt: i, ducks }
  }
  return { cutAt: -1, ducks }
}

it.each([0, 0.02, 0.05, 0.1, 0.2])('talks for a minute over a phone echo of %s without stopping itself', (echo) => {
  const { cutAt, ducks } = real(echo, () => 0, 1000)
  expect(cutAt).toBe(-1)
  expect(ducks).toBeLessThan(12)
})

it.each([0, 0.05, 0.1, 0.2])('hears "stop", a pause and a question over an echo of %s', (echo) => {
  const said = [0.16, 0.34, 0.07, 0.09, 0.04, 0.007, 0, 0, 0, 0, 0.005, 0.1, 0.26, 0.34, 0.07, 0.09, 0.26, 0.18, 0.08, 0.05]
  for (let start = 30; start < 60; start += 3) {
    const { cutAt } = real(echo, (i) => said[i - start] ?? 0, 120)
    expect(cutAt, `from ${start}`).toBeGreaterThanOrEqual(start)
    expect(cutAt, `from ${start}`).toBeLessThan(start + 20)
  }
})

it('goes on after a knock', () => {
  const { cues } = run(0.05, (i) => (i > 40 && i < 44 ? 0.3 : 0))
  expect(cues).toEqual(['duck', 'release'])
})

it('writes a file the speech service can read', async () => {
  const bytes = new DataView(await wav([new Int16Array([1, -1])]).arrayBuffer())
  expect([bytes.byteLength, bytes.getUint32(24, true), bytes.getInt16(46, true)]).toEqual([48, 16000, -1])
})
