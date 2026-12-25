import { at, ball, cone, leaf, merge, paint, stem, type Part } from './shapes'
import * as THREE from 'three'

const GOLDEN = 2.399963
const FLOWER: Record<string, string> = {
  mustard: '#F4CF1B', sunflower: '#F8B91C', cotton: '#FBFAF4', gram: '#B98BC9', tur: '#F0C53A', groundnut: '#F2C52E', potato: '#F4EEFA', tomato: '#F5D33C',
  brinjal: '#9C6BC0', okra: '#F7EFB2', chilli: '#FFFFFF', sesame: '#F6E7EF', cumin: '#F3DCE8', coriander: '#FFFFFF', soybean: '#C9A3DB', moong: '#EFD54A',
}
const FRUIT: Record<string, string> = {
  tomato: '#DB3A2C', chilli: '#D32F2F', brinjal: '#5B2A6E', okra: '#5E9A35', cotton: '#FDFCF7', grapes: '#6A3D7C', pomegranate: '#C62839', mango: '#F6A821', lemon: '#EBDD3A',
  papaya: '#F28C28', banana: '#EBCB3B', coconut: '#7A5A36', mustard: '#C9A227', sunflower: '#5D4025',
}

/** One plant (or one tuft) of the crop at a share of its life, about one unit tall when full grown. */
export function plant(model: string, crop: string, share: number, color: string): Part {
  const dry = share > 0.86 && !['tree', 'palm', 'vine', 'root'].includes(model)
  const green = dry ? '#B79A45' : '#4F8A35'
  const light = dry ? '#E0C36A' : '#8FC254'
  const flowering = share > 0.45 && share < 0.78
  const bearing = share >= 0.6
  const parts: Part[] = []
  const ring = (count: number, make: (turn: number, index: number) => Part) => {
    for (let i = 0; i < count; i += 1) parts.push(make(i * GOLDEN, i))
  }
  if (share < 0.1) {
    parts.push(stem(0.12, 0.012, '#7DB355', '#A4D26E'))
    ring(2, (turn) => leaf(0.16, 0.07, 0.07, 0.02, '#74AE4B', '#A9D777', turn).translate(0, 0.11, 0))
    return merge(parts)
  }
  if (model === 'paddy' || model === 'cereal') {
    const tall = model === 'paddy' ? 0.78 : 0.86
    ring(8, (turn, i) => leaf(0.34 + (i % 3) * 0.06, 0.035, 0.62 * tall, 0.12, green, light, turn))
    ring(6, (turn, i) => at(stem(tall * (0.78 + (i % 3) * 0.1), 0.012, green, light, 4), 0, 0, 0, Math.sin(turn) * 0.16, 0, Math.cos(turn) * 0.16))
    if (bearing) ring(6, (turn, i) => {
      const height = tall * (0.8 + (i % 3) * 0.1)
      const ear = ball(0.05, dry ? color : '#A9BD52', dry ? '#F3D98A' : '#CBD977', 0).scale(0.7, 2.5, 0.7)
      return at(ear, Math.cos(turn) * height * -0.16, height + 0.04, Math.sin(turn) * height * 0.16, model === 'paddy' ? 0.5 : 0.1, turn, 0)
    })
  } else if (model === 'tallbroad') {
    parts.push(stem(1.45, 0.035, '#5B8F3A', light))
    ring(8, (turn, i) => leaf(0.55 - i * 0.03, 0.11, 0.2, 0.2, green, light, turn).translate(0, 0.2 + i * 0.14, 0))
    if (crop === 'sunflower' && share > 0.45) {
      parts.push(at(paint(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 12), '#5D4025'), 0, 1.5, 0.06, 1.1))
      ring(12, (turn) => at(leaf(0.18, 0.09, 0, 0, '#F2A81D', '#FBCB3A', turn).translate(Math.cos(turn) * 0.12, 0, -Math.sin(turn) * 0.12), 0, 1.5, 0.05, 1.1))
    } else {
      if (share > 0.45) ring(5, (turn) => leaf(0.2, 0.025, 0.2, 0.02, '#D9B95B', '#F0DA8E', turn).translate(0, 1.42, 0))
      if (bearing) parts.push(at(ball(0.07, color, '#FBE48A', 1).scale(0.9, 2.1, 0.9), 0.09, 0.8, 0, 0, 0, -0.4), at(ball(0.065, color, '#FBE48A', 1).scale(0.9, 2.1, 0.9), -0.09, 0.62, 0.03, 0, 0, 0.4))
    }
  } else if (model === 'cane') {
    ring(5, (turn, i) => at(stem(1.7, 0.04, i % 2 ? '#8C9A45' : '#A9A152', '#7FA548'), Math.cos(turn) * 0.09, 0, Math.sin(turn) * 0.09, Math.sin(turn) * 0.07, 0, Math.cos(turn) * -0.07))
    ring(12, (turn, i) => leaf(0.7, 0.06, 0.5, 0.42, green, light, turn).translate(Math.cos(turn) * 0.1, 1.05 + (i % 4) * 0.18, -Math.sin(turn) * 0.1))
  } else if (model === 'root') {
    if (crop === 'cabbage' || crop === 'cauliflower') {
      ring(9, (turn) => leaf(0.36, 0.24, 0.16, 0.04, '#5F9A57', '#A7CE8A', turn))
      if (share > 0.45) parts.push(ball(0.17, crop === 'cabbage' ? '#8EC06C' : '#E9E3C6', crop === 'cabbage' ? '#C5E3A2' : '#FFFBEA').translate(0, 0.15, 0))
    } else if (crop === 'onion' || crop === 'garlic') {
      ring(7, (turn, i) => leaf(0.2 + (i % 3) * 0.07, 0.07, 0.62, 0.08, '#4C8B48', '#A5D07C', turn))
      if (share > 0.5) parts.push(ball(0.11, color, crop === 'onion' ? '#D9829C' : '#FFFFFF').translate(0, 0.05, 0))
    } else {
      ring(10, (turn, i) => leaf(0.3 + (i % 3) * 0.07, 0.16, 0.3, 0.1, green, light, turn))
      if (flowering && FLOWER[crop]) ring(3, (turn) => ball(0.035, FLOWER[crop], undefined, 0).translate(Math.cos(turn) * 0.1, 0.36, Math.sin(turn) * 0.1))
    }
  } else if (model === 'vine') {
    parts.push(at(stem(1.05, 0.03, '#7A5B3A'), 0, 0, 0), at(paint(new THREE.BoxGeometry(0.9, 0.03, 0.03), '#8B7355'), 0, 1.0, 0))
    ring(16, (turn, i) => leaf(0.24, 0.22, 0.05, 0.12, green, light, turn).translate((i / 15 - 0.5) * 0.85, 0.95 + (i % 3) * 0.05, 0))
    if (bearing) for (let i = 0; i < 4; i += 1) parts.push(at(cone(0.08, 0.22, '#8D5AA0', color), -0.33 + i * 0.22, 0.86, 0.05, Math.PI))
  } else if (model === 'tree') {
    parts.push(stem(0.8, 0.09, '#7A5A3C', '#8D6B49', 6))
    for (const [x, y, z, r] of [[0, 1.25, 0, 0.5], [0.34, 1.05, 0.1, 0.36], [-0.32, 1.08, -0.08, 0.38], [0.05, 1.05, 0.34, 0.34], [0, 1.58, -0.04, 0.32]])
      parts.push(ball(r, '#3F7A34', '#8ABB57').translate(x, y, z))
    if (bearing) ring(9, (turn, i) => ball(0.075, FRUIT[crop] ?? color, undefined, 1).translate(Math.cos(turn) * 0.47, 0.95 + (i % 4) * 0.17, Math.sin(turn) * 0.47))
  } else if (model === 'palm') {
    const height = crop === 'coconut' ? 1.7 : 0.95
    parts.push(stem(height, crop === 'coconut' ? 0.07 : 0.1, crop === 'banana' ? '#7E9A4B' : '#8A7152', crop === 'banana' ? '#A7C168' : '#A58B68', 7))
    ring(9, (turn, i) => leaf(0.95, crop === 'banana' ? 0.28 : 0.17, 0.45 - (i % 3) * 0.12, 0.62, '#3F8239', '#9CCB59', turn).translate(0, height, 0))
    if (bearing) ring(crop === 'banana' ? 7 : 5, (turn, i) => ball(0.085, FRUIT[crop] ?? color, undefined, 1).scale(1, 1.3, 1).translate(Math.cos(turn) * 0.13, height - 0.1 - (i % 3) * 0.07, Math.sin(turn) * 0.13))
  } else {
    parts.push(stem(0.5, 0.03, '#66893C', green))
    ring(14, (turn, i) => leaf(0.32 - (i % 4) * 0.03, 0.17, 0.14, 0.06, green, light, turn).translate(0, 0.12 + i * 0.037, 0))
    if (crop === 'mustard' && share > 0.4) ring(9, (turn, i) => at(ball(0.05, dry ? '#C9A227' : '#F2CA12', dry ? undefined : '#FFE65A', 0), Math.cos(turn) * 0.15, 0.66 + (i % 3) * 0.08, Math.sin(turn) * 0.15))
    else if (flowering && FLOWER[crop]) ring(6, (turn, i) => ball(0.045, FLOWER[crop], undefined, 0).translate(Math.cos(turn) * 0.2, 0.34 + (i % 3) * 0.12, Math.sin(turn) * 0.2))
    if (bearing && (FRUIT[crop] || !FLOWER[crop])) ring(7, (turn, i) => {
      const size = crop === 'cotton' ? 0.075 : crop === 'brinjal' ? 0.075 : 0.058
      const long = ['chilli', 'okra', 'brinjal'].includes(crop) ? 1.9 : 1
      return ball(size, FRUIT[crop] ?? color, undefined, 1).scale(1, long, 1).translate(Math.cos(turn) * 0.25, 0.2 + (i % 4) * 0.1, Math.sin(turn) * 0.25)
    })
  }
  return merge(parts)
}

export function height(model: string, share: number): number {
  const full = { paddy: 0.95, cereal: 0.95, tallbroad: 1.05, cane: 1.15, bush: 1.05, root: 0.95, vine: 1.2, tree: 1.35, palm: 1.35 }[model] ?? 1
  const old = ['tree', 'palm', 'vine'].includes(model)
  return share < 0.1 ? full : full * (old ? 0.75 + 0.25 * share : Math.min(1, 0.3 + share * 1.25))
}

/** Gap between plants, in scene units: rows wide apart, plants closer in the row. */
export const GAP: Record<string, [number, number]> = {
  paddy: [0.42, 0.34], cereal: [0.42, 0.3], tallbroad: [0.7, 0.5], cane: [0.85, 0.5], bush: [0.72, 0.56], root: [0.52, 0.42], vine: [1.3, 0.95], tree: [2, 2], palm: [1.6, 1.6],
}
