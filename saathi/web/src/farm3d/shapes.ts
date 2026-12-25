import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Part = THREE.BufferGeometry

/** Give every vertex one colour, shaded a little from bottom to top, so a whole model needs one material. */
export function paint(geometry: Part, color: string, top?: string): Part {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  flat.deleteAttribute('uv')
  const low = new THREE.Color(color)
  const high = new THREE.Color(top ?? color)
  flat.computeBoundingBox()
  const { min, max } = flat.boundingBox!
  const position = flat.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const mixed = new THREE.Color()
  for (let i = 0; i < position.count; i += 1) {
    mixed.copy(low).lerp(high, (position.getY(i) - min.y) / Math.max(0.0001, max.y - min.y))
    colors.set([mixed.r, mixed.g, mixed.b], i * 3)
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.computeVertexNormals()
  return flat
}

export const at = (geometry: Part, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
  return geometry.translate(x, y, z)
}
export const merge = (parts: Part[]) => mergeGeometries(parts, false)!
export const stem = (height: number, wide: number, color: string, top?: string, sides = 5) =>
  paint(new THREE.CylinderGeometry(wide * 0.7, wide, height, sides, 1).translate(0, height / 2, 0), color, top)
export const ball = (radius: number, color: string, top?: string, detail = 1) => paint(new THREE.IcosahedronGeometry(radius, detail), color, top)
export const box = (x: number, y: number, z: number, color: string, top?: string) => paint(new THREE.BoxGeometry(x, y, z).translate(0, y / 2, 0), color, top)
export const cone = (radius: number, height: number, color: string, top?: string, sides = 7) =>
  paint(new THREE.ConeGeometry(radius, height, sides).translate(0, height / 2, 0), color, top)

/** A bent leaf that starts at the origin, rises and falls outwards. */
export function leaf(length: number, width: number, lift: number, droop: number, color: string, top?: string, turn = 0): Part {
  const steps = 4
  const points: number[] = []
  const spine = (k: number): [number, number] => [length * k, lift * Math.sin(k * Math.PI * 0.62) - droop * k * k]
  const half = (k: number) => width * Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.12)) * 0.5
  for (let i = 0; i < steps; i += 1) {
    const [x1, y1] = spine(i / steps)
    const [x2, y2] = spine((i + 1) / steps)
    const [a, b] = [half(i / steps), i === steps - 1 ? 0 : half((i + 1) / steps)]
    points.push(x1, y1, -a, x2, y2, -b, x1, y1, a, x2, y2, -b, x2, y2, b, x1, y1, a)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(points.length), 3))
  return paint(geometry.rotateY(turn), color, top)
}

export function dice(seed: number) {
  let state = seed || 1
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
