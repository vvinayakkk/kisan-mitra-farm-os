import { expect, test, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined })
const { unpack } = await import('./live')

test('sound from the line keeps its sign and size', () => {
  const sound = new Int16Array([0, 32767, -32768, -1, 256])
  const text = String.fromCharCode(...new Uint8Array(sound.buffer))
  expect([...unpack(btoa(text))].map((v) => Math.round(v * 32768))).toEqual([...sound])
})
