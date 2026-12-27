import * as THREE from 'three'
import { at, ball, box, cone, merge, paint, stem, type Part } from './shapes'

const cyl = (radius: number, length: number, color: string, sides = 14) => paint(new THREE.CylinderGeometry(radius, radius, length, sides), color)

export function house(): Part {
  const roof = (side: number) => at(paint(new THREE.BoxGeometry(2.5, 0.09, 1.2), '#B4573B', '#CF7450'), 0, 1.55, side * 0.5, side * 0.62)
  return merge([
    box(2.5, 0.12, 2, '#A89B86'), box(2.1, 1.15, 1.5, '#F0E4CB', '#FBF3E0').translate(0, 0.12, 0), roof(1), roof(-1),
    at(paint(new THREE.CylinderGeometry(0.001, 0.76, 0.52, 4, 1).rotateY(Math.PI / 4).scale(1.93, 1, 1.35), '#F0E4CB'), 0, 1.5, 0),
    box(0.42, 0.78, 0.05, '#5E7F55').translate(0, 0.12, 0.76), box(0.36, 0.34, 0.05, '#7FB0C4').translate(-0.68, 0.55, 0.76), box(0.36, 0.34, 0.05, '#7FB0C4').translate(0.68, 0.55, 0.76),
    box(0.44, 0.05, 0.08, '#8B6B4A').translate(-0.68, 0.5, 0.78), box(0.44, 0.05, 0.08, '#8B6B4A').translate(0.68, 0.5, 0.78),
    box(2.3, 0.05, 0.75, '#C98B5B').translate(0, 1.08, 1.12), stem(1, 0.035, '#7A5A3C').translate(-1.05, 0.08, 1.42), stem(1, 0.035, '#7A5A3C').translate(1.05, 0.08, 1.42),
    cyl(0.2, 0.42, '#3C4B57').translate(0.72, 1.98, -0.32), box(0.9, 0.04, 0.55, '#26415F', '#3E6791').rotateX(0.62).translate(-0.4, 1.68, 0.5),
  ])
}

export function tree(tone = 0): Part {
  const [low, high] = [['#3E7434', '#8DBB59'], ['#4C7F35', '#A9C95F'], ['#2F6A3A', '#76AE5C']][tone % 3]
  return merge([
    stem(1.1, 0.12, '#76573A', '#8F6E4B', 6), at(stem(0.5, 0.06, '#76573A'), 0, 0.75, 0, 0, 0, 0.7),
    ball(0.72, low, high).translate(0, 1.75, 0), ball(0.5, low, high).translate(0.55, 1.4, 0.1), ball(0.52, low, high).translate(-0.5, 1.5, -0.12),
    ball(0.44, low, high).translate(0.08, 1.42, 0.52), ball(0.42, low, high).translate(-0.05, 2.25, -0.05),
  ])
}
export const coconut = (): Part => {
  const fronds: Part[] = []
  for (let i = 0; i < 9; i += 1) {
    const turn = (i / 9) * Math.PI * 2
    const shape = paint(new THREE.ConeGeometry(0.17, 1.5, 4).scale(1, 1, 0.16).translate(0, 0.72, 0), '#3F8239', '#94C25B')
    fronds.push(at(shape, 0.12, 2.9, 0, 0, 0, -1.75 + (i % 2) * 0.35).rotateY(turn))
  }
  return merge([at(stem(3, 0.12, '#8A7152', '#A58B68', 7), 0, 0, 0, 0, 0, 0), ...fronds, ball(0.12, '#7A5A36').translate(0.13, 2.8, 0.06), ball(0.12, '#6B8E3D').translate(-0.1, 2.78, 0.1)])
}

export function well(): Part {
  return merge([
    paint(new THREE.CylinderGeometry(0.55, 0.6, 0.55, 16, 1, true).translate(0, 0.27, 0), '#8F8A80', '#B9B3A6'), paint(new THREE.TorusGeometry(0.56, 0.07, 6, 18).rotateX(Math.PI / 2).translate(0, 0.55, 0), '#C5BFB1'),
    paint(new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2).translate(0, 0.38, 0), '#3A7FA3'), stem(1.35, 0.05, '#7A5A3C').translate(-0.55, 0, 0), stem(1.35, 0.05, '#7A5A3C').translate(0.55, 0, 0),
    at(cyl(0.05, 1.2, '#6B4C31', 6), 0, 1.18, 0, 0, 0, Math.PI / 2), cone(0.85, 0.42, '#B4573B', '#D27B55', 4).rotateY(Math.PI / 4).translate(0, 1.33, 0), cyl(0.1, 0.16, '#9AA7AE').translate(0, 0.86, 0),
  ])
}

export function tractor(): { body: Part; big: Part; small: Part } {
  const wheel = (radius: number, wide: number) => merge([
    at(cyl(radius, wide, '#2E2F31', 18), 0, 0, 0, Math.PI / 2), at(cyl(radius * 0.55, wide * 1.08, '#E9B949', 12), 0, 0, 0, Math.PI / 2), at(cyl(radius * 0.16, wide * 1.2, '#8A6A20', 8), 0, 0, 0, Math.PI / 2),
  ])
  return {
    body: merge([
      box(0.95, 0.36, 0.42, '#B8332A', '#D9493C').translate(0.4, 0.42, 0), box(0.08, 0.28, 0.36, '#333333').translate(0.88, 0.44, 0), box(0.6, 0.16, 0.6, '#A02B23').translate(-0.36, 0.4, 0),
      box(0.32, 0.1, 0.36, '#2F3436').translate(-0.36, 0.58, 0), box(0.07, 0.36, 0.36, '#2F3436').translate(-0.52, 0.6, 0), stem(0.4, 0.028, '#3A3A3A').translate(0.55, 0.76, 0.12),
      at(paint(new THREE.TorusGeometry(0.11, 0.02, 5, 12), '#222222'), -0.05, 0.84, 0, 0, 1.2, 0.35),
      ...[[-0.66, 0.3], [-0.66, -0.3], [0.02, 0.3], [0.02, -0.3]].map(([x, z]) => stem(1.02, 0.022, '#C8CCCE').translate(x, 0.45, z)), box(0.92, 0.05, 0.76, '#E9B949').translate(-0.32, 1.46, 0),
      stem(0.3, 0.1, '#EFEFEA', '#FFFFFF', 8).translate(-0.36, 0.68, 0), ball(0.085, '#9A6A45').translate(-0.36, 1.08, 0), ball(0.1, '#F4F1E6').scale(1, 0.62, 1).translate(-0.36, 1.15, 0),
    ]),
    big: wheel(0.42, 0.2), small: wheel(0.25, 0.15),
  }
}

export function cow(coat = '#F4EFE6', patch = '#9C6B45'): Part {
  const leg = (x: number, z: number) => stem(0.34, 0.045, '#3E342C', coat).translate(x, 0, z)
  return merge([
    at(ball(0.26, coat, '#FFFFFF'), 0, 0.52, 0).scale(1.45, 1, 0.9), ball(0.15, patch).translate(0.12, 0.62, 0.12), ball(0.13, patch).translate(-0.22, 0.58, -0.12), ball(0.12, coat).translate(0.24, 0.78, 0),
    leg(0.24, 0.12), leg(0.24, -0.12), leg(-0.24, 0.12), leg(-0.24, -0.12), at(ball(0.13, coat, '#FFFFFF'), 0.52, 0.74, 0), ball(0.075, '#C99C86').translate(0.63, 0.7, 0),
    at(cone(0.022, 0.16, '#6B5B4A'), 0.5, 0.83, 0.07, 0.4), at(cone(0.022, 0.16, '#6B5B4A'), 0.5, 0.83, -0.07, -0.4), at(stem(0.34, 0.014, '#6B5B4A'), -0.38, 0.6, 0, 0, 0, 2.7),
  ])
}

export const hay = (): Part => merge([
  paint(new THREE.CylinderGeometry(0.62, 0.7, 0.7, 14).translate(0, 0.35, 0), '#C99B3F', '#E8C772'), cone(0.72, 0.75, '#D9AF55', '#F1D88D', 14).translate(0, 0.68, 0), stem(0.4, 0.03, '#7A5A3C').translate(0, 1.3, 0),
])
export const scarecrow = (): Part => merge([
  stem(1.2, 0.035, '#7A5A3C'), at(cyl(0.028, 1, '#7A5A3C', 5), 0, 0.85, 0, 0, 0, Math.PI / 2), cone(0.3, 0.6, '#C4614E', '#E2856E', 8).translate(0, 0.42, 0), ball(0.14, '#E7C993').translate(0, 1.18, 0),
  paint(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 12).translate(0, 1.27, 0), '#B98B45'), cone(0.15, 0.17, '#C99B4F', undefined, 10).translate(0, 1.27, 0),
])
export const post = (): Part => merge([stem(0.42, 0.03, '#8B6B4A', '#A98962', 5)])
export const rock = (): Part => ball(0.2, '#8F8B80', '#BDB8AB', 0).scale(1.3, 0.7, 1)
export const tuft = (): Part => merge([0, 1, 2, 3].map((i) => at(cone(0.03, 0.26, '#5C8B3E', '#A2C766', 3), Math.cos(i * 1.7) * 0.05, 0, Math.sin(i * 1.7) * 0.05, Math.sin(i * 1.7) * 0.3, 0, -Math.cos(i * 1.7) * 0.3)))
export const cloud = (): Part => merge([[0, 0, 0, 0.8], [0.8, -0.08, 0.1, 0.6], [-0.8, -0.05, 0, 0.62], [0.3, 0.3, -0.2, 0.55], [1.35, -0.15, 0, 0.36]].map(([x, y, z, r]) => ball(r, '#E6ECEF', '#FFFFFF', 2).translate(x, y, z)))
export const bird = (): Part => {
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.08, 0.32, 0.12, 0, 0, 0, -0.06, 0, 0, 0.08, 0, 0, -0.06, -0.32, 0.12, 0], 3))
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(18), 3))
  return paint(shape, '#4B4B4B')
}

export const pin = (color: string): Part => merge([stem(1, 0.035, '#7A5A3C', '#F4F1E6'), ball(0.24, color, undefined, 2).translate(0, 1.12, 0), cone(0.19, 0.3, color, undefined, 12).rotateX(Math.PI).translate(0, 1.03, 0), ball(0.09, '#FFFFFF', undefined, 1).translate(0, 1.15, 0.18)])
export const pond = (): Part => merge([
  paint(new THREE.CylinderGeometry(1.25, 1.35, 0.22, 26, 1, true).translate(0, 0.11, 0), '#8A6343', '#A58560'), paint(new THREE.TorusGeometry(1.25, 0.12, 6, 28).rotateX(Math.PI / 2).translate(0, 0.2, 0), '#7C9A4C'),
  paint(new THREE.CircleGeometry(1.2, 26).rotateX(-Math.PI / 2).translate(0, 0.12, 0), '#3F87AE'), ball(0.09, '#FFFFFF').translate(0.4, 0.2, 0.2), ball(0.05, '#FFFFFF').translate(0.5, 0.29, 0.2),
])
/** A cut block of earth: grass, dark top soil, lighter soil below, stones and worms. */
export function earth(tone: string): Part {
  const parts: Part[] = [box(2.7, 0.13, 1, '#6E8B45', '#8FB35C').translate(0, 2.1, 0), box(2.7, 0.75, 1, '#4A3324', tone).translate(0, 1.35, 0), box(2.7, 0.75, 1, '#8C6545', tone).translate(0, 0.6, 0), box(2.7, 0.6, 1, '#B2916A', '#8C6545')]
  for (let i = 0; i < 14; i += 1) parts.push(ball(0.05 + (i % 4) * 0.025, '#8F8B80', '#C9C4B6', 0).translate(-1.2 + ((i * 0.77) % 2.4), 0.15 + ((i * 0.53) % 1.2), 0.5))
  for (const [x, y] of [[-0.9, 1.75], [0.95, 1.55]]) for (let i = 0; i < 6; i += 1) parts.push(ball(0.036, '#D08C86', '#E8B1A6', 0).translate(x + i * 0.05, y + Math.sin(i * 1.1) * 0.05, 0.52))
  return merge(parts)
}
/** What the tractor pulls or carries, behind it (negative x). */
export function tool(kind: string): Part {
  const bar = box(0.12, 0.1, 1.5, '#4A5A66').translate(-0.95, 0.42, 0)
  const hitch = at(stem(0.45, 0.03, '#4A5A66'), -0.55, 0.42, 0, 0, 0, 1.5)
  const five = [-0.6, -0.3, 0, 0.3, 0.6]
  if (kind === 'plough') return merge([hitch, bar, ...five.map((z) => at(paint(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), '#8A949B', '#C5CED3'), -1.05, 0.2, z, Math.PI / 2, 0.45, 0))])
  if (kind === 'level') return merge([hitch, bar, box(0.08, 0.36, 1.7, '#C9A23F', '#E9C964').translate(-1.1, 0.06, 0)])
  if (kind === 'sow') return merge([hitch, bar, box(0.42, 0.36, 1.45, '#3F7A54', '#5E9E72').translate(-1.02, 0.55, 0), ...five.map((z) => stem(0.5, 0.025, '#4A5A66').translate(-1.15, 0.05, z))])
  if (kind === 'spray') return merge([hitch, ball(0.36, '#E8EEF0', '#FFFFFF', 2).scale(1, 0.9, 1.1).translate(-0.95, 0.8, 0), box(0.05, 0.05, 3.6, '#C4614E').translate(-1.3, 0.75, 0), ...[-1.6, -1.1, -0.6, 0.6, 1.1, 1.6].map((z) => stem(0.16, 0.02, '#333333').translate(-1.3, 0.6, z))])
  if (kind === 'harvest') return merge([at(paint(new THREE.CylinderGeometry(0.28, 0.28, 1.9, 8), '#D9A441', '#F0C868'), 1.45, 0.36, 0, Math.PI / 2), box(0.5, 0.08, 1.95, '#8A949B').translate(1.25, 0.14, 0), hitch, box(1.15, 0.55, 1.1, '#B8332A', '#D9493C').translate(-1.45, 0.42, 0), at(cyl(0.2, 1.25, '#2E2F31', 14), -1.45, 0.2, 0, Math.PI / 2)])
  return merge([hitch, box(1.5, 0.08, 1.05, '#7A5A3C').translate(-1.7, 0.42, 0), box(1.5, 0.4, 0.05, '#3F6F9E').translate(-1.7, 0.5, 0.52), box(1.5, 0.4, 0.05, '#3F6F9E').translate(-1.7, 0.5, -0.52), at(cyl(0.24, 1.25, '#2E2F31', 14), -1.7, 0.24, 0, Math.PI / 2)])
}
export const bale = (): Part => at(cyl(0.3, 0.42, '#D9AF55', 12), 0, 0.3, 0, Math.PI / 2)
