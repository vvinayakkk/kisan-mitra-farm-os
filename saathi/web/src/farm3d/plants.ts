import * as THREE from 'three'
import { at, ball as sphere, box, cone, leaf, merge, paint, stem, type Part } from './shapes'

const GOLDEN = 2.399963
/** Shares of life when each crop flowers, bears and ripens, from the stage lengths in the crop data. */
const LIFE: Record<string, { flower: [number, number]; bear: number; ripe: number }> = {
  rice: { flower: [0.62, 0.8], bear: 0.7, ripe: 0.88 }, wheat: { flower: [0.61, 0.75], bear: 0.62, ripe: 0.86 }, barley: { flower: [0.6, 0.76], bear: 0.6, ripe: 0.86 }, ragi: { flower: [0.6, 0.78], bear: 0.62, ripe: 0.86 },
  maize: { flower: [0.44, 0.62], bear: 0.56, ripe: 0.88 }, bajra: { flower: [0.5, 0.76], bear: 0.52, ripe: 0.86 }, jowar: { flower: [0.48, 0.68], bear: 0.54, ripe: 0.86 }, jute: { flower: [0.84, 0.97], bear: 2, ripe: 2 },
  sunflower: { flower: [0.5, 0.8], bear: 0.7, ripe: 0.9 }, sugarcane: { flower: [0.9, 1.1], bear: 2, ripe: 2 }, tur: { flower: [0.5, 0.74], bear: 0.68, ripe: 0.9 }, gram: { flower: [0.42, 0.68], bear: 0.64, ripe: 0.9 },
  moong: { flower: [0.5, 0.74], bear: 0.68, ripe: 0.86 }, urad: { flower: [0.47, 0.7], bear: 0.66, ripe: 0.86 }, masoor: { flower: [0.48, 0.72], bear: 0.68, ripe: 0.88 }, soybean: { flower: [0.45, 0.66], bear: 0.62, ripe: 0.9 },
  groundnut: { flower: [0.2, 0.6], bear: 0.64, ripe: 0.9 }, mustard: { flower: [0.38, 0.66], bear: 0.6, ripe: 0.87 }, sesame: { flower: [0.41, 0.74], bear: 0.62, ripe: 0.9 }, cotton: { flower: [0.35, 0.66], bear: 0.58, ripe: 0.83 },
  onion: { flower: [2, 2], bear: 0.62, ripe: 0.88 }, garlic: { flower: [2, 2], bear: 0.5, ripe: 0.86 }, ginger: { flower: [2, 2], bear: 0.46, ripe: 0.88 }, turmeric: { flower: [0.5, 0.75], bear: 0.44, ripe: 0.88 }, potato: { flower: [0.4, 0.62], bear: 0.45, ripe: 0.87 },
  tomato: { flower: [0.45, 0.85], bear: 0.58, ripe: 0.73 }, brinjal: { flower: [0.42, 0.9], bear: 0.56, ripe: 0.68 }, chilli: { flower: [0.42, 0.85], bear: 0.54, ripe: 0.72 }, okra: { flower: [0.4, 0.9], bear: 0.52, ripe: 2 },
  cabbage: { flower: [2, 2], bear: 0.62, ripe: 2 }, cauliflower: { flower: [2, 2], bear: 0.66, ripe: 2 }, coriander: { flower: [0.45, 0.78], bear: 0.75, ripe: 0.88 }, cumin: { flower: [0.45, 0.7], bear: 0.68, ripe: 0.88 },
  banana: { flower: [0.58, 0.75], bear: 0.7, ripe: 0.95 }, mango: { flower: [0.6, 0.8], bear: 0.79, ripe: 0.93 }, grapes: { flower: [0.21, 0.3], bear: 0.3, ripe: 0.47 }, pomegranate: { flower: [0.14, 0.34], bear: 0.33, ripe: 0.62 },
  papaya: { flower: [0.4, 0.62], bear: 0.5, ripe: 0.78 }, lemon: { flower: [0.24, 0.44], bear: 0.45, ripe: 0.8 }, coconut: { flower: [2, 2], bear: 0, ripe: 2 },
}
const life = (crop: string) => LIFE[crop] ?? { flower: [0.45, 0.75] as [number, number], bear: 0.65, ripe: 0.88 }
const mix = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, k))).getHexString()}`
const LONG = ['mango', 'pomegranate', 'lemon', 'coconut', 'grapes']

export type Moment = 'young' | 'growing' | 'flowering' | 'bearing' | 'ripe'
export const momentOf = (crop: string, share: number): Moment => {
  const { flower, bear, ripe } = life(crop)
  return share >= ripe ? 'ripe' : share >= flower[0] && share <= flower[1] && share < bear + 0.04 ? 'flowering' : share >= bear ? 'bearing' : share < 0.17 && !LONG.includes(crop) ? 'young' : 'growing'
}

/** One plant (or one tuft) of a crop at a share of its life, about one unit tall when full grown. `fine` adds leaves for a close look. */
export function plant(_model: string, crop: string, share: number, color = '#D9B44A', fine = false): Part {
  const parts: Part[] = []
  const { flower, bear, ripe } = life(crop)
  const ball = (radius: number, low: string, high?: string, detail = 1) => sphere(radius, low, high, fine || LONG.includes(crop) ? detail : 0)
  const grown = Math.min(1, share / Math.max(0.25, Math.min(0.7, bear)))
  const old = Math.min(1, Math.max(0, (share - ripe + 0.05) / Math.max(0.05, 1 - ripe)))
  const blooming = share >= flower[0] && share <= flower[1]
  const bearing = share >= bear
  const size = bearing ? Math.min(1, 0.45 + (share - bear) / Math.max(0.12, (Math.min(ripe, 1) - bear)) * 0.55) : 0
  const extra = fine ? 1.7 : 1
  const add = (...more: Part[]) => { parts.push(...more) }
  const ring = (count: number, make: (turn: number, i: number, k: number) => Part, more = true) => {
    const many = Math.round(count * (more ? extra : 1))
    for (let i = 0; i < many; i += 1) add(make(i * GOLDEN, i, i / Math.max(1, many - 1)))
  }
  const go = (part: Part, turn: number, away: number, high: number) => part.translate(Math.cos(turn) * away, high, -Math.sin(turn) * away)
  const petals = (count: number, long: number, wide: number, shade: string, heart: string, tip = shade): Part =>
    merge([...Array.from({ length: count }, (_, i) => leaf(long, wide, long * 0.35, 0, shade, tip, (i / count) * Math.PI * 2)), ball(long * 0.28, heart, undefined, 0).translate(0, long * 0.12, 0)])
  /** Three leaflets on a stalk, as pulses have. */
  const three = (long: number, wide: number, low: string, high: string, turn: number): Part => merge([-0.75, 0, 0.75].map((side) => leaf(long, wide, long * 0.18, long * 0.24, low, high, side, fine ? 4 : 3).translate(long * 0.55, 0, 0))).rotateY(turn)
  /** A feather: many small leaflets on both sides, as gram, coriander and mango shoots have. */
  const feather = (long: number, pairs: number, wide: number, lift: number, low: string, high: string, turn: number): Part => merge(Array.from({ length: pairs }, (_, i) => {
    const k = (i + 1) / pairs
    return [1, -1].map((side) => leaf(long * 0.36 * (1.15 - k * 0.6), wide, 0.02, 0.02 + wide * 0.6, low, high, side * 1.05, fine ? 4 : 2).translate(long * k * 0.85, lift * k, 0))
  }).flat()).rotateY(turn)

  if (share < 0.07 && !LONG.includes(crop)) {
    add(stem(0.12, 0.014, '#8CBB5E', '#B4DB7C'))
    const grassy = ['rice', 'wheat', 'barley', 'ragi', 'maize', 'bajra', 'jowar', 'sugarcane', 'onion', 'garlic', 'ginger', 'turmeric'].includes(crop)
    if (grassy) ring(2, (turn) => leaf(0.1, 0.03, 0.22, 0.02, '#7DB64F', '#B5DE80', turn), false)
    else ring(2, (turn) => leaf(0.13, 0.09, 0.05, 0.02, '#74AE4B', '#A9D777', turn * 1.31).translate(0, 0.11, 0), false)
    return merge(parts)
  }

  switch (crop) {
    case 'rice': case 'wheat': case 'barley': case 'ragi': {
      const [low, high] = { rice: ['#5C9A35', '#A6D25A'], wheat: ['#3F7F45', '#82B562'], barley: ['#5B8F55', '#A9C979'], ragi: ['#4E8A3A', '#8FBF55'] }[crop] as [string, string]
      const straw = { rice: ['#B79A3E', '#E8CB62'], wheat: ['#B98F43', '#EBC676'], barley: ['#BFA160', '#F0DDA0'], ragi: ['#96803C', '#CDB463'] }[crop] as [string, string]
      const [a, b] = [mix(low, straw[0], old), mix(high, straw[1], old)]
      const tall = { rice: 0.8, wheat: 0.92, barley: 0.84, ragi: 0.72 }[crop] * (0.28 + 0.72 * grown)
      ring(crop === 'rice' ? 10 : 8, (turn, i) => leaf(0.3 + (i % 3) * 0.07, crop === 'ragi' ? 0.045 : 0.034, tall * 0.8, crop === 'rice' ? 0.2 : 0.1, a, b, turn))
      if (grown > 0.5) ring(6, (turn, i) => at(stem(tall * (0.86 + (i % 3) * 0.07), 0.011, a, b, 4), 0, 0, 0, Math.sin(turn) * 0.13, 0, Math.cos(turn) * 0.13))
      if (share > bear) ring(6, (turn, i) => {
        const high2 = tall * (0.86 + (i % 3) * 0.07)
        const grain = mix('#A9C45C', crop === 'ragi' ? '#8B3A2B' : color, old)
        const tip = mix('#D3E08C', crop === 'ragi' ? '#B65F43' : '#F7DE9A', old)
        let ear: Part
        if (crop === 'rice') ear = merge([0, 1, 2, 3, 4].map((n) => ball(0.032, grain, tip, 0).scale(0.8, 1.8, 0.8).translate(0.045 * n, 0.03 * n - 0.017 * n * n * (0.6 + old * 0.6), (n % 2) * 0.03)))
        else if (crop === 'ragi') ear = merge([0, 1, 2, 3].map((n) => at(ball(0.027, grain, tip, 0).scale(1, 3.4, 1).translate(0, 0.08, 0), 0, 0, 0, Math.sin(n * 1.57) * 0.55, 0, Math.cos(n * 1.57) * 0.55)))
        else {
          const long = crop === 'barley' ? 0.34 : 0.16
          ear = merge([ball(0.036, grain, tip, 0).scale(0.85, 3.2, 0.85).translate(0, 0.09, 0), ...[0, 1, 2].map((n) => at(cone(0.008, long, tip, undefined, 3), 0, 0.12, 0, Math.sin(n * 2.1) * 0.2, 0, Math.cos(n * 2.1) * 0.2))])
          if (old > 0.4) ear.rotateZ(crop === 'barley' ? -1.1 * old : -0.45 * old)
        }
        return ear.rotateY(turn).translate(-Math.cos(turn) * high2 * 0.13, high2 * 0.99, Math.sin(turn) * high2 * 0.13)
      })
      break
    }
    case 'maize': case 'jowar': case 'bajra': {
      const tall = { maize: 1.5, jowar: 1.55, bajra: 1.35 }[crop] * (0.2 + 0.8 * grown)
      const [a, b] = [mix('#46802F', '#A98F49', old), mix(crop === 'maize' ? '#8CC24F' : '#7FB354', '#DDC47A', old)]
      add(stem(tall, crop === 'maize' ? 0.036 : 0.026, mix('#5B8F3A', '#B49A55', old), b))
      ring(crop === 'maize' ? 9 : 7, (_, i, k) => leaf((0.6 - k * 0.2) * (0.5 + grown / 2), crop === 'maize' ? 0.12 : 0.07, 0.2, 0.2 + old * 0.2, a, b, (i % 2) * Math.PI + i * 0.25).translate(0, tall * (0.12 + k * 0.72), 0))
      if (crop === 'maize') {
        if (share > flower[0]) ring(6, (turn) => at(cone(0.012, 0.24, '#D9B95B', '#F4E2A0', 4), 0, tall - 0.02, 0, Math.sin(turn) * 0.5, 0, Math.cos(turn) * 0.5))
        if (bearing) for (const side of [1, -1]) {
          const cob = [at(ball(0.062 * size, mix('#8FBE56', '#D9C27A', old), mix('#B9DB7E', '#EFE0A8', old), 1).scale(1, 2.5, 1), 0, 0.13, 0), at(ball(0.02, share < 0.75 ? '#B0513A' : '#6B3A25', undefined, 0).scale(1, 2.6, 1), 0, 0.29 * size + 0.02, 0)]
          if (old > 0.3) cob.push(at(ball(0.052, color, '#FBE07A', 1).scale(1, 2.4, 1), 0.018, 0.17, 0.012))
          add(at(merge(cob), side * 0.05, tall * (side > 0 ? 0.52 : 0.4), 0, 0, 0, side * -0.42))
        }
      } else if (share > flower[0]) add(crop === 'bajra'
        ? ball(0.06, mix('#A7B06A', '#8E8468', old), mix('#D9D48E', '#CBB98A', old), 1).scale(0.85, 4.3, 0.85).translate(0, tall + 0.2, 0)
        : merge([0, 1, 2, 3, 4, 5, 6].map((i) => ball(0.075, mix('#B9C47C', i % 2 ? '#C9A26B' : '#E8D9B0', bearing ? 0.5 + old / 2 : 0), mix('#DDE3A2', '#F3E6C6', bearing ? 1 : 0), 0).translate(Math.cos(i * GOLDEN) * 0.055, tall + 0.02 + i * 0.042, Math.sin(i * GOLDEN) * 0.055))))
      break
    }
    case 'jute': {
      const tall = 0.3 + 1.45 * share
      for (let n = 0; n < 4; n += 1) {
        const [x, z] = [Math.cos(n * 1.6) * 0.09, Math.sin(n * 1.6) * 0.09]
        add(stem(tall * (0.9 + n * 0.04), 0.014, '#7A9B4B', '#A3C268', 4).translate(x, 0, z))
        for (let i = 0; i < 5; i += 1) add(leaf(0.2, 0.06, 0.06, 0.1, '#47843A', '#97C867', i * GOLDEN + n).translate(x, tall * (0.5 + i * 0.1), z))
        if (blooming) add(ball(0.03, '#F2D13F', undefined, 0).translate(x, tall, z))
      }
      break
    }
    case 'sunflower': {
      const tall = 0.25 + 1.2 * grown
      add(stem(tall, 0.034, mix('#5B8F3A', '#8D7A45', old), '#8CB955'))
      ring(9, (turn, _, k) => leaf(0.38 - k * 0.12, 0.24, 0.12, 0.16 + old * 0.15, mix('#4A8536', '#8E7A44', old), mix('#93C45C', '#C2AA66', old), turn).translate(0, tall * (0.2 + k * 0.65), 0))
      if (share > flower[0]) {
        const face = merge([paint(new THREE.CylinderGeometry(0.15, 0.12, 0.05, 14), '#4C3018', '#7A5126'), ...(old < 0.6 ? Array.from({ length: 16 }, (_, i) => leaf(0.17, 0.08, 0.03, 0, '#F2A81D', '#FFD648', (i / 16) * Math.PI * 2).translate(Math.cos((i / 16) * Math.PI * 2) * 0.12, 0, -Math.sin((i / 16) * Math.PI * 2) * 0.12)) : [])])
        add(at(face, 0.02, tall + 0.02, 0.07, 0.95 + old * 1.1))
      } else if (share > 0.4) add(ball(0.08, '#7DAA48', '#C7D968', 1).translate(0, tall, 0))
      break
    }
    case 'sugarcane': {
      const tall = 0.3 + 1.5 * Math.min(1, share / 0.8)
      ring(share < 0.2 ? 3 : 6, (turn, i) => {
        const cane = [stem(tall * 0.8, 0.042, i % 2 ? '#8C9A45' : '#9A6B55', '#A9BE5C', 7)]
        for (let n = 1; n < tall * 5; n += 1) cane.push(paint(new THREE.CylinderGeometry(0.043, 0.043, 0.014, 7), '#E3DDAE').translate(0, n * 0.15, 0))
        return at(merge(cane), Math.cos(turn) * 0.1, 0, Math.sin(turn) * 0.1, Math.sin(turn) * 0.08, 0, Math.cos(turn) * -0.08)
      }, false)
      ring(13, (turn, i) => leaf(0.3 + 0.45 * grown, 0.055, 0.5 * (0.4 + grown), 0.35, '#4C8B3A', '#A6D06A', turn).translate(Math.cos(turn) * 0.1, tall * (0.5 + (i % 5) * 0.07), -Math.sin(turn) * 0.1))
      if (share > 0.93) ring(3, (turn) => at(cone(0.05, 0.42, '#D9CBC4', '#F6EEEA', 5), Math.cos(turn) * 0.12, tall * 0.95, Math.sin(turn) * 0.12), false)
      break
    }
    case 'tur': case 'gram': case 'moong': case 'urad': case 'masoor': case 'soybean': case 'groundnut': {
      const tall = { tur: 1.3, gram: 0.5, moong: 0.56, urad: 0.42, masoor: 0.42, soybean: 0.68, groundnut: 0.3 }[crop] * (0.3 + 0.7 * grown)
      const tone = { tur: ['#4F7F45', '#9ABF72'], gram: ['#4F8A62', '#A4CFA0'], moong: ['#4A8C34', '#9ACB55'], urad: ['#37702F', '#79A94A'], masoor: ['#6A9C68', '#B9D8A8'], soybean: ['#3F8434', '#92C558'], groundnut: ['#3E8A3C', '#8CCB62'] }[crop] as [string, string]
      const shed = crop === 'soybean' && old > 0.4
      const [a, b] = [mix(tone[0], '#A88B45', old * 0.85), mix(tone[1], '#DCC479', old * 0.85)]
      const branches = crop === 'tur' ? 7 : crop === 'groundnut' ? 7 : 5
      const spread = crop === 'groundnut' ? 1.15 : crop === 'gram' || crop === 'masoor' ? 0.55 : crop === 'tur' ? 0.42 : 0.34
      ring(branches, (turn, i) => at(stem(tall * (0.75 + (i % 3) * 0.12), 0.014, mix('#6C8D45', '#8D7447', old), a, 4), 0, 0, 0, Math.sin(turn) * spread, 0, -Math.cos(turn) * spread), false)
      if (!shed) ring(crop === 'tur' ? 20 : 17, (turn, i, k) => {
        const away = Math.sin(spread) * tall * (0.25 + k * 0.6)
        const lift = crop === 'groundnut' ? 0.05 + (i % 3) * 0.05 : tall * (0.2 + k * 0.72)
        const part = crop === 'gram' ? feather(0.24, 4, 0.045, 0.06, a, b, turn) : crop === 'masoor' ? feather(0.2, 4, 0.032, 0.09, a, b, turn)
          : crop === 'tur' ? three(0.17, 0.06, a, b, turn) : crop === 'groundnut' ? merge([0.4, -0.4, 1.1, -1.1].map((side) => leaf(0.13, 0.08, 0.02, 0.02, a, b, side).translate(0.1, 0, 0))).rotateY(turn) : three(crop === 'soybean' ? 0.19 : 0.17, crop === 'urad' ? 0.1 : 0.13, a, b, turn)
        return go(part, turn, away * 0.7, lift)
      })
      if (blooming) ring(crop === 'groundnut' ? 6 : 9, (turn, i) => {
        const shade = { tur: '#F3C63E', gram: '#C17BC9', moong: '#EFD54A', urad: '#F2DF5A', masoor: '#E3DAF2', soybean: '#B98BD9', groundnut: '#F7B92C' }[crop]!
        return go(merge([ball(0.03, shade, '#FFFFFF', 0), ball(0.022, crop === 'tur' ? '#C4452F' : shade, undefined, 0).translate(0.02, 0.015, 0)]), turn, Math.sin(spread) * tall * 0.55 + 0.05, crop === 'groundnut' ? 0.13 : tall * (0.5 + (i % 5) * 0.12))
      })
      if (bearing && crop !== 'groundnut') ring(crop === 'soybean' ? 12 : 10, (turn, i) => {
        const pod = { tur: ['#7FA04A', '#8A5F33', 2.7, 0.03], gram: ['#8DB75C', '#D2B06F', 1.35, 0.045], moong: ['#5F8F3B', '#3C3A24', 4.2, 0.017], urad: ['#6C9244', '#2C2A20', 2.9, 0.02], masoor: ['#A9C77A', '#C9A263', 1.4, 0.027], soybean: ['#8FB65A', '#A98A52', 2.5, 0.028] }[crop as 'tur'] as [string, string, number, number]
        const part = ball(pod[3] * (0.5 + size / 2), mix(pod[0], pod[1], old), mix('#C9DE93', pod[1], old), 0).scale(1, pod[2], 0.75)
        return go(at(part, 0, 0, 0, 0, 0, crop === 'moong' ? -1.2 : crop === 'urad' ? 0.15 : 2.7), turn, Math.sin(spread) * tall * 0.4 + 0.05, tall * (0.25 + (i % 6) * 0.12))
      })
      break
    }
    case 'mustard': case 'sesame': {
      const mustard = crop === 'mustard'
      const tall = (mustard ? 1.05 : 0.95) * (0.25 + 0.75 * grown)
      const [a, b] = [mix('#4C8A3C', '#A88F4C', old), mix('#96C75E', '#D9C27A', old)]
      add(stem(tall, 0.02, a, b))
      if (old < 0.7) ring(mustard ? 6 : 11, (turn, i, k) => (mustard ? leaf(0.34 - k * 0.12, 0.17, 0.12, 0.12, a, b, turn).translate(0, 0.05 + k * tall * 0.3, 0) : leaf(0.24 - k * 0.1, 0.08, 0.05, 0.05, a, b, Math.floor(i / 2) * 1.57 + (i % 2) * Math.PI).translate(0, tall * (0.15 + k * 0.75), 0)))
      if (mustard && share > 0.3) for (let i = 0; i < 6; i += 1) {
        const [turn, lean] = [i * GOLDEN, 0.42]
        const branch = [stem(tall * 0.42, 0.011, a, b, 4)]
        const k = Math.min(1, (share - 0.3) / 0.12)
        if (share <= flower[1]) for (let n = 0; n < 4; n += 1) branch.push(ball(0.035 * k, '#F2CA12', '#FFE65A', 0).translate(Math.cos(n * 2) * 0.03, tall * 0.42 - n * 0.025, Math.sin(n * 2) * 0.03))
        if (bearing) for (let n = 0; n < 5; n += 1) branch.push(at(cone(0.011, 0.14 * size, mix('#7EA54A', '#CDAA57', old), undefined, 4), 0, tall * (0.12 + n * 0.055), 0, Math.sin(n * 2.4) * 0.6, 0, Math.cos(n * 2.4) * 0.6))
        add(at(merge(branch), 0, tall * (0.42 + (i % 3) * 0.1), 0, Math.sin(turn) * lean, 0, Math.cos(turn) * lean))
      }
      if (!mustard) {
        if (blooming) ring(8, (turn, i) => go(at(cone(0.032, 0.09, '#F3DCE8', '#FFFFFF', 6), 0, 0, 0, 0, 0, -2), turn, 0.05, tall * (0.45 + (i % 5) * 0.11)))
        if (bearing) ring(12, (turn, _, k) => go(ball(0.02, mix('#7FA64F', '#B4934F', old), mix('#B7D486', '#E0C98A', old), 0).scale(1, 2.6, 1), turn, 0.045, tall * (0.25 + k * 0.6)))
      }
      break
    }
    case 'cotton': {
      const tall = 0.95 * (0.25 + 0.75 * grown)
      const [a, b] = [mix('#4C8038', '#8A6A3C', old * 0.8), mix('#8FBC5B', '#C39B5B', old * 0.8)]
      add(stem(tall, 0.026, '#7A5B3A', '#8D8A4C'))
      ring(6, (turn, i) => at(stem(tall * 0.42, 0.011, '#7A5B3A', a, 4), 0, tall * (0.18 + i * 0.1), 0, Math.sin(turn) * 1.05, 0, -Math.cos(turn) * 1.05), false)
      ring(old > 0.6 ? 9 : 16, (turn, _, k) => go(merge([-0.6, 0, 0.6].map((side) => leaf(0.2, 0.12, 0.03, 0.06, a, b, side))).rotateY(turn), turn, 0.1 + (1 - k) * 0.2, tall * (0.2 + k * 0.78)))
      if (blooming) ring(6, (turn, i) => go(petals(5, 0.075, 0.07, i % 3 ? '#FBF3C4' : '#EFA9BE', '#E8C840'), turn, 0.27, tall * (0.42 + (i % 4) * 0.13)))
      if (bearing) ring(9, (turn, i) => {
        const open = old > 0.15 && i / 9 < old + 0.25
        const boll = open ? merge([[0.03, 0], [-0.03, 0.01], [0, 0.035], [0, -0.03]].map(([x, z]) => ball(0.05, '#F1EEE6', '#FFFFFF', 1).translate(x, 0.04, z)).concat(at(cone(0.05, 0.05, '#7A5B3A', undefined, 5), 0, -0.02, 0))) : ball(0.05 * size, '#6F9A45', '#A4C76B', 1).scale(1, 1.25, 1)
        return go(boll, turn, 0.16 + (i % 3) * 0.09, tall * (0.3 + (i % 5) * 0.15))
      })
      break
    }
    case 'tomato': case 'brinjal': case 'chilli': case 'okra': {
      const tall = { tomato: 1, brinjal: 0.82, chilli: 0.72, okra: 1.15 }[crop] * (0.22 + 0.78 * grown)
      const tone = { tomato: ['#3F7D39', '#86B956'], brinjal: ['#5B7D55', '#9DB887'], chilli: ['#2F7A35', '#74B64F'], okra: ['#4B8A3B', '#97C561'] }[crop] as [string, string]
      const [a, b] = [mix(tone[0], '#8C8342', old * 0.35), mix(tone[1], '#C4B762', old * 0.35)]
      add(stem(tall * 0.92, crop === 'okra' ? 0.03 : 0.022, crop === 'brinjal' ? '#5E4A58' : '#66893C', b))
      if (crop === 'tomato' && share > 0.3) add(box(0.035, 1.12, 0.035, '#B08D5E', '#C9A877').translate(0.05, 0, 0.03))
      const leaves = { tomato: 17, brinjal: 13, chilli: 22, okra: 9 }[crop]
      ring(leaves, (turn, _, k) => {
        const [high2, away] = [tall * (0.16 + k * 0.82), 0.05 + (crop === 'okra' ? 0.02 : 0.12 * (1 - k * 0.5))]
        const part = crop === 'tomato' ? feather(0.34 - k * 0.1, 3, 0.11, -0.12, a, b, turn) : crop === 'brinjal' ? leaf(0.33 - k * 0.09, 0.21, 0.09, 0.1, a, b, turn) : crop === 'chilli' ? leaf(0.19, 0.075, 0.05, 0.06, a, b, turn) : merge([-0.85, -0.42, 0, 0.42, 0.85].map((side) => leaf(0.24, 0.085, 0.03, 0.05, a, b, side).translate(0.13, 0.05, 0))).rotateY(turn)
        return go(part, turn, away, high2)
      })
      if (blooming) ring(6, (turn, i) => go(crop === 'tomato' ? petals(5, 0.05, 0.028, '#F5D33C', '#E8A820') : crop === 'brinjal' ? petals(5, 0.07, 0.055, '#9C6BC0', '#F2D13F', '#C39BDD') : crop === 'chilli' ? petals(5, 0.045, 0.035, '#FFFFFF', '#8FA6B8') : petals(5, 0.085, 0.075, '#F7EFB2', '#7B2440'), turn, crop === 'okra' ? 0.1 : 0.24, tall * (0.5 + (i % 4) * 0.13)))
      if (bearing) ring({ tomato: 12, brinjal: 5, chilli: 15, okra: 7 }[crop], (turn, i, k) => {
        const red = Math.min(1, Math.max(0, (share - ripe) / 0.2 + 0.55 - k * 0.8))
        if (crop === 'tomato') return go(merge([ball(0.062 * size, mix('#8DB552', i % 3 && red > 0.2 ? '#DB3A2C' : '#EE8A34', red), undefined, 1), cone(0.028, 0.02, '#4F7F37', undefined, 5).translate(0, 0.05 * size, 0)]), turn + (i % 3) * 0.3, 0.2 + (i % 2) * 0.03, tall * (0.22 + Math.floor(i / 3) * 0.17))
        if (crop === 'brinjal') return go(merge([ball(0.075 * size, '#3D1A4E', '#7C4494', 1).scale(1, 1.9, 1), cone(0.045, 0.06, '#5F8245', undefined, 5).translate(0, 0.11 * size, 0)]), turn, 0.2, tall * (0.32 + (i % 3) * 0.15))
        if (crop === 'chilli') return go(cone(0.02, 0.16 * size, mix('#4E9A3A', '#CF2B22', red), mix('#6FB04A', '#E5493A', red), 5).rotateX(Math.PI), turn, 0.1 + (i % 4) * 0.04, tall * (0.38 + (i % 6) * 0.11))
        return go(at(cone(0.026, 0.22 * size, '#5B9438', '#A3CB6A', 5), 0, 0, 0, 0, 0, -0.35), turn, 0.06, tall * (0.35 + k * 0.5))
      })
      break
    }
    case 'potato': {
      const tall = 0.55 * (0.25 + 0.75 * grown) * (1 - old * 0.55)
      ring(16, (turn, _, k) => go(feather(0.3, 3, 0.11, 0.05 - old * 0.1, mix('#3E7F38', '#9A8544', old), mix('#86BB57', '#D0B96A', old), turn), turn, 0.05, tall * (0.2 + k * 0.7)))
      if (blooming) ring(5, (turn, i) => go(petals(5, 0.045, 0.035, i % 2 ? '#F4EEFA' : '#C9B2E6', '#F2C53A'), turn, 0.1, tall + 0.06))
      if (old > 0.5) ring(5, (turn) => go(ball(0.075, '#B08A52', '#DDBB84', 1).scale(1.2, 0.8, 1), turn, 0.2, 0.05), false)
      break
    }
    case 'onion': case 'garlic': {
      const onion = crop === 'onion'
      const fall = old * (onion ? 1.15 : 0.35)
      const [a, b] = [mix('#3F8157', '#A99354', old * 0.8), mix(onion ? '#86BE8A' : '#A8CE8F', '#D9C48A', old * 0.8)]
      ring(onion ? 8 : 7, (turn, i) => {
        const long = (0.42 + (i % 3) * 0.1) * (0.35 + 0.65 * grown)
        const part = onion ? merge([cone(0.021, long, a, b, 5)]) : leaf(long * 0.5, 0.06, long * 0.9, 0.12, a, b, 0)
        return onion ? at(part, 0, 0.05, 0, Math.sin(turn) * (0.28 + fall), 0, Math.cos(turn) * (0.28 + fall)) : part.rotateY(turn)
      })
      if (onion && bearing) add(ball(0.13 * size, color, '#D9829C', 1).scale(1, 0.85, 1).translate(0, 0.045 * size, 0))
      if (!onion) add(stem(0.2 * grown, 0.022, '#E9E6D4', '#B9D09A'))
      break
    }
    case 'ginger': case 'turmeric': {
      const ginger = crop === 'ginger'
      const tall = (ginger ? 0.85 : 0.95) * (0.3 + 0.7 * grown)
      const [a, b] = [mix(ginger ? '#4C8F3C' : '#3F8A3A', '#A78F47', old), mix(ginger ? '#A3D069' : '#93CC5C', '#DAC273', old)]
      if (ginger) for (let n = 0; n < 5; n += 1) {
        const shoot = [stem(tall * (0.8 + n * 0.05), 0.017, '#7DA653', a, 5)]
        for (let i = 0; i < 8; i += 1) shoot.push(leaf(0.24, 0.045, 0.08, 0.05, a, b, (i % 2) * Math.PI).translate(0, tall * (0.25 + i * 0.085), 0))
        add(at(merge(shoot).rotateY(n * 0.9), Math.cos(n * GOLDEN) * 0.1, 0, Math.sin(n * GOLDEN) * 0.1, Math.sin(n * GOLDEN) * 0.16, 0, Math.cos(n * GOLDEN) * -0.16))
      } else ring(8, (turn, i) => leaf(0.34 + (i % 3) * 0.05, 0.19, tall * (0.75 + (i % 3) * 0.12), 0.24 + old * 0.35, a, b, turn))
      if (!ginger && blooming) add(cone(0.06, 0.28, '#BFD9A0', '#F7E3EC', 7).translate(0, 0.22, 0))
      break
    }
    case 'cabbage': case 'cauliflower': {
      const cabbage = crop === 'cabbage'
      const wide = 0.2 + 0.24 * grown
      ring(cabbage ? 12 : 11, (turn, i) => leaf(wide * (1 + (i % 3) * 0.12), 0.29 * (0.4 + 0.6 * grown), (cabbage ? 0.12 : 0.36) * (0.4 + 0.6 * grown), cabbage ? 0.02 : 0.05, cabbage ? '#4E8C7A' : '#3E7D5C', cabbage ? '#A9D0B0' : '#93C08A', turn))
      if (bearing) {
        if (cabbage) { add(ball(0.2 * size, '#86BF83', '#CDE8B4', 2).scale(1, 0.92, 1).translate(0, 0.15 * size, 0)); ring(5, (turn) => leaf(0.2, 0.2, 0.2, 0, '#7FB98A', '#C0E0AE', turn).translate(Math.cos(turn) * 0.05, 0.02, -Math.sin(turn) * 0.05), false) }
        else ring(9, (turn, i) => go(ball(0.075 * size, '#E9E0C0', '#FFFDF0', 1), turn, i ? 0.09 * size : 0, 0.17 + (i ? 0 : 0.05)), false)
      }
      break
    }
    case 'coriander': case 'cumin': {
      const tall = (crop === 'coriander' ? 0.72 : 0.42) * (0.3 + 0.7 * grown)
      const [a, b] = [mix(crop === 'cumin' ? '#6C9B62' : '#3F8E3A', '#A6884B', old), mix(crop === 'cumin' ? '#B5D3A4' : '#94CD5E', '#DCC48A', old)]
      ring(7, (turn) => at(stem(tall, 0.01, a, b, 4), 0, 0, 0, Math.sin(turn) * 0.3, 0, -Math.cos(turn) * 0.3), false)
      ring(old > 0.5 ? 7 : 14, (turn, _, k) => go(feather(crop === 'cumin' ? 0.2 : 0.22, crop === 'cumin' ? 5 : 3, crop === 'cumin' ? 0.012 : 0.09 * (1 - k * 0.6), 0.05, a, b, turn), turn, 0.03 + k * 0.05, tall * (0.12 + k * 0.6)))
      if (share > flower[0]) ring(7, (turn) => go(merge([0, 1, 2, 3, 4].map((n) => ball(blooming ? 0.022 : 0.019, blooming ? (crop === 'cumin' ? '#F3C9DB' : '#FFFFFF') : mix('#93B457', color, old), undefined, 0).translate(Math.cos(n * 1.26) * 0.045, 0, Math.sin(n * 1.26) * 0.045))), turn, Math.sin(0.3) * tall, tall * 0.97), false)
      break
    }
    case 'banana': case 'papaya': case 'coconut': {
      const tall = crop === 'coconut' ? 1.75 : (crop === 'banana' ? 1.05 : 1.15) * (0.25 + 0.75 * Math.min(1, share / 0.6))
      if (crop === 'banana') {
        add(stem(tall, 0.1, '#7E9A4B', '#B5CB7C', 8))
        ring(9, (turn, i) => leaf(0.45 + 0.55 * grown, 0.3, 0.5 - (i % 3) * 0.12, 0.5, '#3B8A3A', '#A4D663', turn).translate(0, tall, 0))
        if (share > flower[0]) add(at(stem(0.42, 0.024, '#7E9A4B'), 0.05, tall + 0.02, 0, 0, 0, -2.45), at(ball(0.07, '#6B2646', '#A04A6E', 1).scale(1, 1.6, 1), 0.33, tall - 0.42, 0))
        if (bearing) for (let row = 0; row < 4; row += 1) for (let n = 0; n < 5; n += 1) add(at(ball(0.034 * size, mix('#7DAE45', '#EBCB3B', old), mix('#A9CF6B', '#FFE680', old), 0).scale(0.85, 2.6, 0.85), 0.2 + row * 0.03 + Math.cos(n * 1.26) * 0.06, tall - 0.1 - row * 0.075, Math.sin(n * 1.26) * 0.06, Math.sin(n * 1.26) * 0.5, 0, -Math.cos(n * 1.26) * 0.5))
      } else if (crop === 'papaya') {
        add(stem(tall, 0.06, '#9A9276', '#B9B78E', 7))
        ring(9, (turn, i) => merge([at(stem(0.45, 0.011, '#A9BF6B', undefined, 4), 0, 0, 0, 0, 0, -1.05), merge([-1.2, -0.6, 0, 0.6, 1.2].map((side) => leaf(0.26, 0.1, 0.02, 0.07, '#3F8A3C', '#92C85E', side))).translate(0.4, 0.23, 0)]).rotateY(turn).translate(0, tall - (i % 3) * 0.05, 0))
        if (blooming) ring(6, (turn) => go(ball(0.028, '#FFF6D9', undefined, 0), turn, 0.08, tall - 0.1), false)
        if (bearing) ring(9, (turn, i) => go(ball(0.075 * size, mix('#5E9440', i % 3 ? '#F2A03A' : '#8DB04A', old), mix('#93BE62', '#FFC461', old), 1).scale(1, 1.5, 1), turn, 0.1, tall - 0.14 - Math.floor(i / 3) * 0.13), false)
      } else {
        for (let i = 0; i < 6; i += 1) add(at(stem(0.31, 0.075 - i * 0.004, '#8A7152', '#A58B68', 7), Math.sin(i * 0.25) * 0.05, i * 0.29, 0))
        ring(10, (turn, i) => feather(0.95, 7, 0.07, 0.34 - (i % 3) * 0.32, '#3C7F39', '#9CCB59', turn).translate(0.05, tall, 0))
        ring(6, (turn, i) => go(ball(0.085, i % 2 ? '#7A9A43' : '#B98B45', undefined, 1).scale(1, 1.2, 1), turn, 0.13, tall - 0.11), false)
      }
      break
    }
    case 'mango': case 'lemon': case 'pomegranate': {
      const tone = { mango: ['#2F6B34', '#7DAE52'], lemon: ['#3B7E34', '#93C655'], pomegranate: ['#4B8436', '#A3C45C'] }[crop] as [string, string]
      const round = { mango: 1.05, lemon: 0.78, pomegranate: 0.74 }[crop]
      if (crop === 'pomegranate') ring(4, (turn) => at(stem(0.85, 0.04, '#8D6B4B', '#A58560', 5), 0, 0, 0, Math.sin(turn) * 0.28, 0, Math.cos(turn) * 0.28), false)
      else add(stem(0.8, crop === 'mango' ? 0.11 : 0.07, '#6E5138', '#8D6B49', 7), at(stem(0.5, 0.05, '#76573A'), 0, 0.5, 0, 0, 0, 0.7), at(stem(0.5, 0.05, '#76573A'), 0, 0.55, 0, 0.6, 0, -0.5))
      const high = crop === 'pomegranate' ? 0.85 : 0.98
      for (const [x, y, z, r] of [[0, 0.34, 0, 0.44], [0.36, 0.08, 0.1, 0.33], [-0.34, 0.1, -0.08, 0.34], [0.04, 0.08, 0.36, 0.32], [-0.05, 0.12, -0.35, 0.31], [0, 0.6, -0.02, 0.28]]) add(ball(r * round, tone[0], tone[1], 1).translate(x * round, high + y * round, z * round))
      ring(crop === 'pomegranate' ? 26 : 20, (turn, _, k) => go(leaf(0.2, 0.08, 0.04, 0.06, tone[0], mix(tone[1], share < 0.16 && crop === 'mango' ? '#C4624A' : tone[1], 0.7), turn), turn, round * (0.48 - k * 0.25), high + round * (-0.02 + k * 0.72)))
      if (blooming) ring(16, (turn, _, k) => go(crop === 'mango' ? cone(0.05, 0.2, '#E9D79A', '#F9EFC8', 5) : crop === 'lemon' ? petals(5, 0.06, 0.035, '#FFFFFF', '#F2D13F') : at(cone(0.045, 0.12, '#F0502E', '#D3341F', 6), 0, 0, 0, Math.PI), turn, round * (0.56 - k * 0.3), high + round * (0.08 + k * 0.72)))
      if (bearing) ring(15, (turn, i, k) => {
        const fresh = { mango: ['#6FA044', '#F2A83A'], lemon: ['#6FA544', '#F0DF3A'], pomegranate: ['#A9A552', '#C42A35'] }[crop] as [string, string]
        const big = { mango: 0.085, lemon: 0.052, pomegranate: 0.08 }[crop] * size
        const fruit = [ball(big, mix(fresh[0], fresh[1], old + (share > ripe ? 0.3 : 0)), mix('#A8CB6B', crop === 'mango' ? '#E8713A' : fresh[1], old), 1).scale(1, crop === 'mango' ? 1.35 : 1, 1)]
        if (crop === 'mango') fruit.push(stem(0.14, 0.006, '#7E8F4A', undefined, 3).translate(0, big, 0))
        if (crop === 'pomegranate') fruit.push(cone(0.03, 0.04, '#B5563E', undefined, 5).rotateX(Math.PI).translate(0, -big * 0.85, 0))
        return go(merge(fruit), turn, round * (0.55 - (i % 4) * 0.05), high + round * (-0.18 + k * 0.5))
      }, false)
      break
    }
    case 'grapes': {
      const bare = share < 0.05 || share > 0.92
      add(at(stem(1.02, 0.035, '#6B4C33', '#7A5B3A'), 0, 0, 0), box(1.05, 0.035, 0.035, '#9A8468').translate(0, 1.02, 0), box(1.05, 0.012, 0.012, '#C9CCC8').translate(0, 0.78, 0), box(0.045, 1.1, 0.045, '#8B7355').translate(-0.5, 0, 0))
      ring(5, (_, i) => at(stem(0.35, 0.013, '#7A5B3A', undefined, 4), (i / 4 - 0.5) * 0.9, 0.95, 0, 0.35 * (i % 2 ? 1 : -1)), false)
      const leaves = bare ? 0 : Math.min(1, (share - 0.03) / 0.16)
      const turning = Math.max(0, (share - 0.72) / 0.2)
      if (leaves > 0) ring(24, (turn, i, k) => merge([-0.55, 0, 0.55].map((side) => leaf(0.17 * leaves + 0.04, 0.13 * leaves + 0.02, 0.03, 0.08, mix('#4A8A38', '#B06A34', turning), mix('#9BCB5C', '#E0A04A', turning), side))).rotateY(turn).translate((k - 0.5) * 0.95, 0.92 + (i % 4) * 0.07, ((i % 3) - 1) * 0.09))
      if (bearing && share < 0.62) for (let i = 0; i < 5; i += 1) for (let n = 0; n < (fine ? 18 : 9); n += 1) {
        const [level, turn] = [Math.floor(n / (fine ? 6 : 3)), n * 2.1]
        add(ball(0.035 * (0.5 + size / 2), mix('#8DBB55', color, (share - 0.42) / 0.1), mix('#C5DF8E', '#8D5AA0', (share - 0.42) / 0.1), fine ? 1 : 0).translate((i - 2) * 0.21 + Math.cos(turn) * (0.05 - level * 0.014), 0.83 - level * 0.055, 0.06 + Math.sin(turn) * (0.05 - level * 0.014)))
      }
      break
    }
    default:
      add(stem(0.5, 0.03, '#66893C', '#8FC254'))
      ring(14, (turn, _, k) => leaf(0.3, 0.16, 0.14, 0.06, '#4F8A35', '#8FC254', turn).translate(0, 0.12 + k * 0.5, 0))
  }
  return merge(parts)
}

/** What grows under the ground at this share of life: roots for all, and the crop itself for bulbs, tubers and nuts. */
export function roots(crop: string, share: number, color: string): Part {
  const deep = (['tur', 'cotton', 'sunflower', 'mango', 'lemon', 'pomegranate', 'grapes', 'gram', 'mustard'].includes(crop) ? 1.1 : ['rice', 'onion', 'garlic', 'wheat', 'barley', 'ragi', 'potato'].includes(crop) ? 0.55 : 0.8) * Math.min(1, 0.25 + share * 1.3)
  const parts: Part[] = []
  const tap = ['tur', 'cotton', 'sunflower', 'mango', 'lemon', 'pomegranate', 'grapes', 'gram', 'mustard', 'tomato', 'brinjal', 'chilli', 'okra', 'soybean', 'moong', 'urad', 'masoor', 'groundnut', 'papaya', 'jute', 'sesame', 'coriander', 'cumin', 'cabbage', 'cauliflower'].includes(crop)
  const hair = (from: number, long: number, turn: number, lean: number, wide = 0.012) => at(cone(wide, long, '#E9DCC0', '#C9B48E', 4).rotateX(Math.PI), 0, -from, 0, Math.sin(turn) * lean, 0, Math.cos(turn) * lean)
  if (tap) parts.push(cone(0.035, deep, '#D9C6A0', '#B99E74', 6).rotateX(Math.PI))
  for (let i = 0; i < (tap ? 14 : 20); i += 1) parts.push(hair(tap ? deep * (0.08 + (i / 14) * 0.7) : 0, deep * (tap ? 0.4 : 0.8 + (i % 3) * 0.12), i * GOLDEN, tap ? 1.1 - i * 0.03 : 0.25 + (i % 5) * 0.16))
  const { bear, ripe } = life(crop)
  const size = share < bear ? 0 : Math.min(1, 0.35 + ((share - bear) / Math.max(0.1, ripe - bear)) * 0.65)
  if (['soybean', 'gram', 'moong', 'urad', 'masoor', 'tur', 'groundnut'].includes(crop) && share > 0.2) for (let i = 0; i < 12; i += 1) parts.push(sphere(0.018, '#D98C7A', '#F0B6A4', 0).translate(Math.cos(i * GOLDEN) * (0.04 + (i % 4) * 0.03), -0.12 - i * 0.04, Math.sin(i * GOLDEN) * (0.04 + (i % 4) * 0.03)))
  if (size) for (let i = 0; i < 9; i += 1) {
    const [turn, x, z] = [i * GOLDEN, Math.cos(i * GOLDEN), Math.sin(i * GOLDEN)]
    if (crop === 'potato') parts.push(sphere(0.1 * size * (0.7 + (i % 3) * 0.2), '#B08A52', '#DDBB84', 1).scale(1.25, 0.85, 1).translate(x * (0.14 + (i % 3) * 0.08), -0.16 - (i % 4) * 0.08, z * (0.14 + (i % 3) * 0.08)))
    if (crop === 'groundnut') parts.push(at(merge([sphere(0.045 * size, '#C19A6B', '#E2C396', 1), sphere(0.04 * size, '#C19A6B', '#E2C396', 1).translate(0, 0.06 * size, 0)]), x * (0.12 + (i % 3) * 0.06), -0.14 - (i % 3) * 0.06, z * (0.12 + (i % 3) * 0.06), turn), at(cone(0.006, 0.16, '#7E9A4B', undefined, 3), x * 0.13, -0.12, z * 0.13))
    if ((crop === 'ginger' || crop === 'turmeric') && i < 7) parts.push(at(sphere(0.07 * size, crop === 'ginger' ? '#C8A165' : '#D98A1C', crop === 'ginger' ? '#E8CFA0' : '#F2B544', 1).scale(1, 1.9, 1), x * 0.1, -0.12, z * 0.1, x * 1.2, 0, z * 1.2))
  }
  if (crop === 'onion') parts.push(sphere(0.14 * Math.max(0.25, size), color, '#D9829C', 2).scale(1, 0.9, 1).translate(0, -0.03, 0))
  if (crop === 'garlic') for (let i = 0; i < 6; i += 1) parts.push(sphere(0.055 * Math.max(0.3, size), '#F3EEE2', '#E2D2DA', 1).scale(1, 1.6, 1).translate(Math.cos(i * 1.05) * 0.05, -0.06, Math.sin(i * 1.05) * 0.05))
  return merge(parts)
}

export function height(crop: string, _model: string): number {
  return { banana: 1.35, papaya: 1.35, coconut: 1.45, mango: 1.5, lemon: 1.35, pomegranate: 1.25, grapes: 1.2 }[crop] ?? 1
}

/** Gap between rows and between plants, in scene units, wider for crops planted wider. */
export function gapOf(model: string, spacing?: number[]): [number, number] {
  if (model === 'tree') return [2.2, 2.2]
  if (model === 'palm') return [1.7, 1.7]
  if (model === 'vine') return [1.4, 1.02]
  const [row, close] = spacing ?? [45, 20]
  return [Math.min(0.95, Math.max(0.44, 0.34 + row / 160)), Math.min(0.8, Math.max(0.36, 0.3 + close / 130))]
}
