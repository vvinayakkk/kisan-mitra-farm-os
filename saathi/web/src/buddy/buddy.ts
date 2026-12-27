import * as THREE from 'three'
import type { Friend } from '../components/friends'
import { matte, Part, wave, type Spot } from './kit'

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const turned = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle)

interface Size { hand: number; shoulder: Spot; hip: Spot; eye: Spot; eyeSize: number; cheek: number; mouth: number; top: number; headWide: number; headAt: number; front: number; low: number; can: number }
const SIZES: Record<Friend, Size> = {
  mitra: { hand: 0.34, shoulder: [0.7, -0.12, 1.1], hip: [0.3, -0.05, 0.42], eye: [0.225, -0.835, 1.17], eyeSize: 0.052, cheek: 0.36, mouth: 1.06, top: 1.98, headWide: 0.88, headAt: 1.2, front: -0.98, low: 0.2, can: 0.86 },
  bholu: { hand: 0.52, shoulder: [0.54, -0.04, 1.1], hip: [0.27, 0, 0.42], eye: [0.165, -0.56, 1.605], eyeSize: 0.042, cheek: 0.25, mouth: 1.5, top: 2.16, headWide: 0.62, headAt: 1.62, front: -0.74, low: 0, can: 1.05 },
}

const SHELLS = 22
/** Real looking fur: the same shape drawn many times, each a little larger and with fewer hairs. */
function furry(shape: THREE.BufferGeometry, length: number, bareFace: boolean): THREE.InstancedMesh {
  const look = new THREE.MeshStandardMaterial({ color: '#ffe6bd', roughness: 1 })
  look.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 root; varying float layer;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      root = position; layer = float(gl_InstanceID) / ${(SHELLS - 1).toFixed(1)};
      ${bareFace ? 'float bare = position.y < 0.0 ? smoothstep(0.92, 1.12, length(vec2(position.x / 0.375, (position.z - 1.62) / 0.29))) : 1.0;' : 'float bare = 1.0;'}
      vec3 transformed = position + normal * layer * ${length.toFixed(3)} * bare + vec3(0.0, 0.0, -${(length * 0.55).toFixed(3)}) * layer * layer * bare;
      if (bare < 0.05) layer = 0.0;`)
    shader.fragmentShader = `varying vec3 root; varying float layer;
      float chance(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 grid = root * 46.0;
      vec3 cell = floor(grid);
      float tall = 0.45 + 0.55 * chance(cell);
      float away = length(fract(grid) - 0.5);
      if (layer > 0.0 && (layer > tall || away > 0.62 * (1.0 - layer / tall * 0.75))) discard;
      float patchy = chance(floor(root * 9.0));
      diffuseColor.rgb *= mix(0.80, 1.05, layer) * (0.97 + 0.05 * patchy);`)
  }
  const made = new THREE.InstancedMesh(shape, look, SHELLS)
  const same = new THREE.Matrix4()
  for (let i = 0; i < SHELLS; i += 1) made.setMatrixAt(i, same)
  made.frustumCulled = false
  return made
}

const round = (size: Spot, detail = 40) => new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.75)).rotateX(Math.PI / 2).scale(...size)

function blush(): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const brush = canvas.getContext('2d')!
  const fade = brush.createRadialGradient(32, 32, 2, 32, 32, 32)
  fade.addColorStop(0, 'rgba(238,120,104,0.75)')
  fade.addColorStop(1, 'rgba(238,120,104,0)')
  brush.fillStyle = fade
  brush.fillRect(0, 0, 64, 64)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, side: THREE.DoubleSide })
}

export interface Look { blink?: number; happy?: boolean; asleep?: boolean; angry?: boolean; mouth?: number; gaze?: [number, number]; blush?: number }

export class Buddy {
  readonly root = new Part()
  /** Things that move with the body. */
  readonly held = new Part()
  /** Things that stay where they are in the world. */
  readonly around = new Part()
  readonly size: Size
  readonly soft: boolean
  private arms: Record<number, Part> = {}
  private legs: Record<number, Part> = {}
  private features = new Part()
  private eyes: Part[] = []
  private happy: THREE.Object3D[] = []
  private closed: THREE.Object3D[] = []
  private brows: THREE.Object3D[] = []
  private cheeks: THREE.Mesh[] = []
  private smile: THREE.Mesh
  private open: THREE.Mesh
  private leaves: [Part, number][] = []
  private crown: Part | null = null
  private scarf = new Part()
  private knot: Part

  constructor(readonly who: Friend) {
    this.size = SIZES[who]
    this.soft = who === 'bholu'
    this.root.add(this.held, this.features, this.scarf)
    if (this.soft) this.cub()
    else this.sprout()
    this.knot = this.dress()

    const { eye: [ex, ey, ez], eyeSize: r, cheek, mouth } = this.size
    const ink = new THREE.MeshStandardMaterial({ color: '#17130f', roughness: 0.15 })
    const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    const arc = (x: number, z: number, wide: number, high: number, thick: number, y = this.surface(x, z) - 0.012) => {
      const made = this.features.tube('dark', [-1, -0.6, 0, 0.6, 1].map((u) => [x + wide * u, y, z + high * (1 - u * u)] as Spot), thick)
      made.material = ink
      return made
    }
    const pink = blush()
    for (const side of [-1, 1]) {
      const x = side * ex
      const spot = this.features.part([x, this.soft ? ey + 0.004 : this.surface(x, ez), ez])
      spot.ball(ink, [0, 0, 0], [r, r * 0.7, r * 1.22])
      spot.ball(shine, [-r * 0.3, -r * 0.62, r * 0.45], r * 0.27, 10)
      this.eyes.push(spot)
      this.happy.push(arc(x, ez - 0.02, r * 1.25, r * 1.2, 0.013))
      this.closed.push(arc(x, ez, r * 1.25, -r * 0.7, 0.013))
      const brow = arc(0, 0, r * 1.5, 0.008, 0.015, 0)
      brow.position.set(x, this.surface(x, ez + r * 2.3) - 0.02, ez + r * 2.3)
      brow.rotation.y = side * -0.45
      this.brows.push(brow)
      const cx = side * cheek
      const rosy = this.features.mesh(new THREE.CircleGeometry(0.085, 24).rotateX(Math.PI / 2).scale(1.15, 1, 0.8), pink, [cx, this.surface(cx, mouth + 0.02) - 0.008, mouth + 0.02])
      rosy.rotation.z = Math.atan2(cx, this.soft ? 0.55 : 0.8)
      this.cheeks.push(rosy)
    }
    const lip = this.surface(0, mouth) - 0.004
    this.smile = this.features.tube('dark', [-1, -0.6, 0, 0.6, 1].map((u) => [0.075 * u, lip, mouth + 0.045 * u * u - 0.02] as Spot), 0.012)
    this.smile.material = ink
    this.open = this.features.ball('#8e3a32', [0, lip + 0.012, mouth - 0.01], [0.07, 0.025, 0.05])
  }

  /** How far forward the face is at a spot. */
  private surface(x: number, z: number): number {
    return this.soft
      ? -0.39 - 0.185 * Math.sqrt(Math.max(0.01, 1 - (x / 0.42) ** 2 - ((z - 1.6) / 0.35) ** 2))
      : -Math.sqrt(Math.max(0.01, 0.862 ** 2 - x * x - (z - 1.12) ** 2))
  }

  private limb(at: Spot, make: (part: Part) => void): Part {
    const made = this.root.part(at)
    make(made)
    return made
  }

  private cub() {
    const body = new THREE.SphereGeometry(1, 72, 54).rotateX(Math.PI / 2)
    const p = body.getAttribute('position')
    for (let i = 0; i < p.count; i += 1) {
      const z = p.getZ(i)
      const wide = 0.67 - 0.1 * (z * 0.5 + 0.5) + 0.05 * Math.exp(-((z + 0.45) ** 2) * 5)
      p.setXYZ(i, p.getX(i) * wide, p.getY(i) * wide * 0.92, 1.2 + z * 0.96)
    }
    body.computeVertexNormals()
    this.root.add(furry(body, 0.075, true))
    this.root.ball(matte('#fde3c4'), [0, -0.39, 1.6], [0.42, 0.185, 0.35], 48)
    for (const side of [-1, 1]) {
      const ear = furry(round([0.16, 0.1, 0.16], 24), 0.05, false)
      ear.position.set(side * 0.4, 0.02, 2.06)
      this.root.add(ear)
      this.root.ball('pink', [side * 0.405, -0.1, 2.06], [0.09, 0.05, 0.09])
      this.arms[side] = this.limb([side * 0.54, -0.04, 1.1], (arm) => arm.add(furry(round([0.155, 0.155, 0.35]).translate(0, 0, -0.27), 0.06, false)))
      this.legs[side] = this.limb([side * 0.27, 0, 0.42], (leg) => leg.add(furry(round([0.2, 0.215, 0.255]).translate(0, -0.02, -0.17), 0.055, false)))
    }
  }

  private sprout() {
    const low = new THREE.Color('#c4dcb2')
    const high = new THREE.Color('#f8ffec')
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.5, vertexColors: true })
    const pale = (shape: THREE.BufferGeometry, from: number, to: number) => {
      const p = shape.getAttribute('position')
      const colors = new Float32Array(p.count * 3)
      const mixed = new THREE.Color()
      for (let i = 0; i < p.count; i += 1) mixed.copy(low).lerp(high, THREE.MathUtils.clamp((p.getZ(i) - from) / (to - from), 0, 1)).toArray(colors, i * 3)
      shape.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      return shape
    }
    this.root.mesh(pale(round([0.86, 0.86, 0.86], 72), -0.86, 0.86), skin, [0, 0, 1.12])
    this.crown = this.root.part([0, 0, 1.95])
    this.crown.tube('stem', [[0, 0, -0.02], [0, 0, 0.08], [0.02, 0, 0.17], [0.04, 0, 0.24]], 0.024)
    for (const side of [-1, 1]) {
      const leaf = this.crown.part([0.04, 0, 0.22])
      leaf.blade(side < 0 ? 'leaf' : 'fresh', 0.12, 0.44)
      this.leaves.push([leaf, side])
      this.arms[side] = this.limb([side * 0.7, -0.12, 1.1], (arm) => arm.mesh(pale(round([0.15, 0.15, 0.17], 28), -0.4, 0.2), skin, [0, 0, -0.34]))
      this.legs[side] = this.limb([side * 0.3, -0.05, 0.42], (leg) => leg.mesh(pale(round([0.19, 0.22, 0.13], 28), -0.3, 0.4), skin, [0, -0.04, -0.18]))
    }
  }

  private dress(): Part {
    const band = this.scarf.ring('red', [0, 0, this.soft ? 1.17 : 0.76], this.soft ? 0.675 : 0.79, this.soft ? 0.09 : 0.08)
    if (this.soft) band.scale.set(1, 0.96, 1.1)
    const knot = this.scarf.part(this.soft ? [0.27, -0.72, 1.13] : [0.3, -0.83, 0.72])
    knot.ball('red', [0, 0, 0], [0.1, 0.075, 0.09])
    for (const [x, tilt] of [[-0.06, 0.22], [0.07, -0.18]]) {
      const tail = knot.part([x, -0.02, -0.19])
      tail.rotation.y = tilt
      tail.box('red', [0, 0, 0], [0.13, 0.035, 0.32])
      for (const z of [-0.13, -0.1]) tail.box('cream', [0, 0, z], [0.134, 0.039, 0.014])
    }
    return knot
  }

  wear(scarf: boolean) {
    this.scarf.visible = scarf
  }

  /** Back to standing still, before every frame. */
  rest(t: number) {
    this.body({})
    this.hand(-1)
    this.hand(1)
    this.feet()
    this.face({ blink: this.blink(t) })
    if (this.crown) {
      this.crown.visible = true
      this.crown.quaternion.copy(turned(Y, 0.06 * wave(t + 0.1)))
    }
    for (const [leaf, side] of this.leaves) leaf.quaternion.copy(turned(Y, side * (0.95 + 0.09 * wave(t + (side > 0 ? 0.2 : 0))))).multiply(turned(Z, -side * 0.35))
    this.knot.quaternion.copy(turned(X, -0.06 - 0.08 * (1 + wave(t + 0.15))))
  }

  hideCrown() {
    if (this.crown) this.crown.visible = false
  }

  body({ x = 0, y = 0, z = 0, lean = 0, turn = 0, nod = 0, squash = 0, flip = 0 }: { x?: number; y?: number; z?: number; lean?: number; turn?: number; nod?: number; squash?: number; flip?: number }) {
    this.root.quaternion.copy(turned(Z, turn)).multiply(turned(Y, lean)).multiply(turned(X, nod + flip))
    this.root.position.set(x, y, z)
    if (flip) {
      const middle = new THREE.Vector3(0, 0, 1.1)
      this.root.position.add(middle.clone().sub(middle.clone().applyQuaternion(this.root.quaternion)))
    }
    this.root.scale.set(1 + squash * 0.5, 1 + squash * 0.5, 1 - squash)
  }

  /** Puts a hand on a place; without one it hangs at the side. */
  hand(side: number, at?: Spot) {
    const arm = this.arms[side]
    const goal = new THREE.Vector3(...(at ?? (this.soft ? [side * 0.74, -0.16, 0.66] : [side * 0.93, -0.22, 0.86]) as Spot)).sub(arm.position)
    const far = goal.length()
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), goal.normalize())
    if (this.soft) arm.scale.set(1, 1, THREE.MathUtils.clamp(far / this.size.hand, 0.75, 1.75))
    else arm.children[0].position.set(0, 0, -far)
  }

  hands(x: number, y: number, z: number) {
    this.hand(-1, [-x, y, z])
    this.hand(1, [x, y, z])
  }

  feet(left: [number, number] = [0, 0], right: [number, number] = [0, 0]) {
    for (const [side, [bend, lift]] of [[-1, left], [1, right]] as const) {
      this.legs[side].quaternion.copy(turned(X, bend))
      this.legs[side].position.z = 0.42 + lift
    }
  }

  blink(t: number, at = 0.6): number {
    const away = Math.abs(((t - at + 1.5) % 1) - 0.5)
    return away < 0.025 ? 0.1 : 1
  }

  face({ blink = 1, happy = false, asleep = false, angry = false, mouth = 0, gaze = [0, 0], blush: rosy = 1 }: Look) {
    this.eyes.forEach((eye) => { eye.visible = !happy && !asleep; eye.scale.z = blink })
    this.happy.forEach((node) => { node.visible = happy })
    this.closed.forEach((node) => { node.visible = asleep })
    this.brows.forEach((node) => { node.visible = angry })
    this.cheeks.forEach((node) => node.scale.setScalar(rosy))
    this.features.position.set(gaze[0] * 0.05, 0, gaze[1] * 0.04)
    this.open.visible = mouth >= 0.12
    this.smile.visible = !this.open.visible
    this.open.scale.set(0.06 + 0.02 * mouth, 0.03, 0.012 + 0.05 * mouth)
  }

  dispose() {
    for (const group of [this.root, this.around]) {
      group.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose() })
    }
  }
}
