import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { box, dice, paint, type Part } from '../farm3d/shapes'
import { isCrop, make, modelFor } from './models'

export type Look = 'flow' | 'branch' | 'cycle' | 'road' | 'steps' | 'layers' | 'compare' | 'bars' | 'pie' | 'line' | 'web' | 'pyramid' | 'parts' | 'place'
export interface StageItem { label: string; note?: string; icon?: string; value?: number; unit?: string; to?: number[]; when?: string; share?: number; shown?: string }
export interface StageSpec { title?: string; look: Look; items: StageItem[]; thing?: string; place?: string; sky?: string; seed: number }

type Spot = [number, number, number]
interface Placed { at: Spot; size: number; tag: Spot; side?: number }
interface Land { top: string; side: string; tufts: string[]; back: [string, string] }

const LANDS: Record<string, Land> = {
  meadow: { top: '#A9C978', side: '#8C6545', tufts: ['weeds', 'tree', 'flower'], back: ['#DDEEDC', '#F7F6F2'] },
  field: { top: '#93B65F', side: '#7B5A3F', tufts: ['wheat', 'weeds', 'scarecrow'], back: ['#E6F0CF', '#F7F6F2'] },
  paddy: { top: '#8FC0B4', side: '#6F513A', tufts: ['rice', 'palm', 'rice'], back: ['#D5ECEA', '#F4F7F0'] },
  orchard: { top: '#A5C46E', side: '#8A6343', tufts: ['mango', 'tree', 'beehive'], back: ['#EAF1D4', '#F7F6F2'] },
  village: { top: '#D9C49A', side: '#A58560', tufts: ['hut', 'palm', 'cow'], back: ['#F6E9D2', '#F7F6F2'] },
  mandi: { top: '#DCD2BC', side: '#A89B86', tufts: ['bag', 'truck', 'mandi'], back: ['#F5E6D8', '#F7F6F2'] },
  bank: { top: '#D5DDD0', side: '#8FA08C', tufts: ['tree', 'bank', 'coins'], back: ['#E3EADF', '#F7F6F2'] },
  office: { top: '#DADCD6', side: '#97A093', tufts: ['form', 'flag', 'tree'], back: ['#E6EAE6', '#F7F6F2'] },
  dairy: { top: '#B7CF86', side: '#8C6545', tufts: ['cow', 'bale', 'shed'], back: ['#EDF1DC', '#F7F6F2'] },
  store: { top: '#D8CDB4', side: '#9C8A6E', tufts: ['store', 'bag', 'silo'], back: ['#F1E9DA', '#F7F6F2'] },
  polyhouse: { top: '#BBD3A0', side: '#7B5A3F', tufts: ['polyhouse', 'sprout', 'drip'], back: ['#DFEFE6', '#F7F6F2'] },
  lab: { top: '#DCE6E8', side: '#93A7AE', tufts: ['flask', 'lens', 'leaf'], back: ['#E1ECEF', '#F7F6F2'] },
  river: { top: '#93C6D6', side: '#6F8E78', tufts: ['pond', 'palm', 'weeds'], back: ['#D3EAF2', '#F4F7F0'] },
  desert: { top: '#E3CB94', side: '#C2A071', tufts: ['weeds', 'tubewell', 'palm'], back: ['#FAEBCB', '#F7F6F2'] },
}
const ANY = ['meadow', 'field', 'paddy', 'orchard', 'village', 'dairy', 'river', 'desert']
const SKY: Record<string, [string, string] | undefined> = { night: ['#26365A', '#5B6F94'], evening: ['#F6B98A', '#FBE7CF'], morning: ['#FCE3B8', '#F7F6F2'], rain: ['#A9BAC4', '#DCE4E4'], storm: ['#6D7E8C', '#C2CDD0'], hot: ['#FAD79A', '#FBF1DA'], cold: ['#D3E4EE', '#F4F8F8'] }
const TONES = ['#52734D', '#E2B84F', '#C4614E', '#5B8DB0', '#9C6BC0', '#7FA56F', '#D9843B', '#3F6FA0']
const FLOATS = new Set(['bee', 'butterfly', 'drone', 'whitefly', 'cloud', 'rain', 'storm', 'sun', 'moon', 'heart', 'atom', 'virus', 'microbe'])
const SPINS = new Set(['rupee', 'coins', 'star', 'key', 'dna', 'atom', 'trophy', 'virus', 'shield', 'check', 'cross', 'question', 'water', 'frost', 'gift'])
const ALIVE = new Set(['farmer', 'woman', 'worker', 'officer', 'doctor', 'buyer', 'child', 'people', 'cow', 'buffalo', 'goat', 'sheep', 'bull', 'hen', 'rat', 'parrot', 'caterpillar', 'worm', 'snail', 'fish'])

const ease = (k: number) => 1 - (1 - k) ** 3
const bounce = (k: number) => (k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2)
const pale = (color: string) => `#${new THREE.Color(color).lerp(new THREE.Color('#FFF3DC'), 0.38).getHexString()}`
const slab = (points: number, radius: number, thick: number, color: string, top?: string) => paint(new THREE.CylinderGeometry(radius, radius * 0.94, thick, points).translate(0, -thick / 2, 0), color, top)

/** Draws an idea as a small living world: things stand on land, linked the way the idea needs, each with a name that can be tapped. */
export class Stage {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120)
  private controls: OrbitControls
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide })
  private things: THREE.Group[] = []
  private placed: Placed[] = []
  private tags: HTMLButtonElement[] = []
  private moving: ((time: number, step: number) => void)[] = []
  private halo: THREE.Mesh
  private centre = new THREE.Vector3()
  private home = { target: new THREE.Vector3(), from: new THREE.Vector3() }
  private want: { target: THREE.Vector3; from: THREE.Vector3 } | null = null
  private focused = -1
  private frame = 0
  private started = performance.now()
  private before = this.started
  private visible = true
  private random: () => number
  private observer: ResizeObserver
  private watcher: IntersectionObserver
  private aim = new THREE.Raycaster()
  private pressed = { x: 0, y: 0 }
  private night: boolean

  constructor(private host: HTMLElement, private spec: StageSpec, private onPick: (index: number) => void) {
    this.random = dice(spec.seed)
    this.night = spec.sky === 'night'
    const land = LANDS[spec.place ?? ''] ?? LANDS[ANY[spec.seed % ANY.length]]
    const [high, low] = SKY[spec.sky ?? ''] ?? land.back
    host.style.background = `linear-gradient(180deg, ${high}, ${low})`
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.18
    host.appendChild(this.renderer.domElement)
    this.light()
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#E2B84F', transparent: true, opacity: 0, depthWrite: false }))
    this.scene.add(this.halo)
    this.placed = this.arrange()
    this.ground(land)
    this.weather()
    this.stand()
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minPolarAngle: 0.2, maxPolarAngle: 1.45 })
    this.renderer.domElement.style.touchAction = 'pan-y'
    this.controls.addEventListener('start', () => { this.want = null })
    this.renderer.domElement.addEventListener('pointerdown', (event) => { this.pressed = { x: event.clientX, y: event.clientY } })
    this.renderer.domElement.addEventListener('pointerup', this.tap)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.watcher = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting })
    this.watcher.observe(host)
    this.resize()
    this.loop()
  }

  private light() {
    const sun = new THREE.DirectionalLight(this.night ? '#BFD0F5' : this.spec.sky === 'evening' ? '#FFC58E' : '#FFF4DE', this.night ? 1.9 : 2.7)
    sun.position.set(-4.5, 9, 5.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 26 })
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.03
    this.scene.add(sun, new THREE.HemisphereLight('#EAF3FF', '#A89B76', this.night ? 1.5 : 1.7))
  }

  private mesh(part: Part, at: Spot = [0, 0, 0], parent: THREE.Object3D = this.scene): THREE.Mesh {
    const made = new THREE.Mesh(part, this.material)
    made.position.set(...at)
    made.castShadow = made.receiveShadow = true
    parent.add(made)
    return made
  }

  /** Lines, roads and arrows between things; a bead runs along so the direction is plain. */
  private link(points: Spot[], color: string, kind: 'rope' | 'road' | 'beam' = 'rope', closed = false) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.5)
    const length = curve.getLength()
    if (kind === 'road') {
      const steps = Math.ceil(length * 9)
      const strip = (wide: number, lift: number, tone: string) => {
        const shape: number[] = []
        const edge = (k: number) => {
          const p = curve.getPointAt(Math.min(1, k / steps))
          const side = curve.getTangentAt(Math.min(1, k / steps)).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(wide)
          return [[p.x + side.x, p.y + lift, p.z + side.z], [p.x - side.x, p.y + lift, p.z - side.z]]
        }
        for (let k = 0; k < steps; k += 1) {
          const [a, b] = edge(k)
          const [c, d] = edge(k + 1)
          shape.push(...a, ...c, ...b, ...b, ...c, ...d)
        }
        const made = new THREE.BufferGeometry()
        made.setAttribute('position', new THREE.Float32BufferAttribute(shape, 3))
        this.mesh(paint(made, tone)).castShadow = false
      }
      strip(0.3, 0.012, '#E9DFC8')
      strip(0.24, 0.02, color)
    } else {
      this.mesh(paint(new THREE.TubeGeometry(curve, Math.ceil(length * 10), kind === 'beam' ? 0.018 : 0.035, 6, closed), color))
    }
    const beads = Math.max(1, Math.round(length / 1.1))
    const arrow = paint(new THREE.ConeGeometry(kind === 'road' ? 0.1 : 0.085, 0.2, 12).rotateX(Math.PI / 2), kind === 'road' ? '#FFFDF6' : color)
    for (let i = 0; i < beads; i += 1) {
      const bead = this.mesh(arrow)
      this.moving.push((time) => {
        const k = (time * (0.55 / length) + i / beads) % 1
        const p = curve.getPointAt(k)
        bead.position.set(p.x, p.y + (kind === 'road' ? 0.07 : 0), p.z)
        bead.lookAt(p.clone().add(curve.getTangentAt(k)))
        bead.scale.setScalar(Math.min(1, Math.sin(k * Math.PI) * 5) * (this.age() > 1 ? 1 : 0.001))
      })
    }
    return { curve, length }
  }

  private age() { return (performance.now() - this.started) / 1000 }

  /** Where every thing stands for this look, with whatever joins them. */
  private arrange(): Placed[] {
    const { look, items, seed } = this.spec
    const n = items.length
    const flip = seed % 2 ? 1 : -1
    const top = Math.max(...items.map((item) => Math.abs(item.value ?? 0)), 0.0001)
    const tone = (i: number) => TONES[(seed + i) % TONES.length]
    const plain = (at: Spot, size = 0.95, lift = -0.16): Placed => ({ at, size, tag: [at[0], at[1] + lift, at[2] + 0.42] })
    if (look === 'flow' || look === 'road') {
      const gap = Math.min(1.35, 6.4 / Math.max(1, n - 1))
      const start = -((n - 1) * gap) / 2
      const spots = items.map((_, i): Spot => [(i % 2 ? 1 : -1) * flip * (look === 'road' ? 1.15 : 0.95), 0, start + i * gap])
      if (look === 'road') {
        const line = spots.map(([x, , z]): Spot => [-x * 0.35, 0, z])
        const { curve, length } = this.link([[line[0][0], 0, start - 0.8], ...line, [line[n - 1][0], 0, start + (n - 1) * gap + 0.8]], '#6B7278', 'road')
        const rider = this.mesh(make(['tractor', 'truck', 'cart', 'bull'][seed % 4]))
        rider.scale.setScalar(0.62)
        this.moving.push((time) => {
          const k = ((time * 0.5) / length) % 1
          const [p, d] = [curve.getPointAt(k), curve.getTangentAt(k)]
          rider.position.set(p.x, 0.03, p.z)
          rider.rotation.y = Math.atan2(-d.z, d.x)
        })
      } else spots.slice(1).forEach((spot, i) => { const [a, b] = [spots[i], spot]; this.link([[a[0] * 0.55, 0.09, a[2] + 0.18], [(a[0] + b[0]) / 2, 0.42, (a[2] + b[2]) / 2], [b[0] * 0.55, 0.09, b[2] - 0.18]], tone(i)) })
      if (look === 'flow') spots.forEach((spot, i) => this.mesh(slab(seed % 3 ? 24 : 6, 0.56, 0.1, tone(i), '#FFFDF6'), [spot[0], 0.08, spot[2]]))
      return spots.map((spot) => plain([spot[0], look === 'flow' ? 0.08 : 0, spot[2]], 1.12))
    }
    if (look === 'steps') return items.map((_, i) => {
      const rise = 0.3 + i * Math.min(0.42, 2.6 / n)
      const z = 1.9 - i * Math.min(0.95, 5 / n)
      const x = flip * (i % 2 ? 0.75 : -0.75)
      this.mesh(box(1.15, rise, 0.9, tone(i), pale(tone(i))), [x, 0, z])
      if (i) this.link([[flip * (i % 2 ? -0.75 : 0.75), rise - 0.1, z + 0.7], [0, rise + 0.32, z + 0.35], [x, rise + 0.12, z + 0.3]], '#E2843B', 'beam')
      return { at: [x, rise, z], size: 0.98, tag: [x, rise - 0.14, z + 0.5] }
    })
    if (look === 'cycle') {
      const spots = items.map((_, i): Spot => { const turn = -Math.PI / 2 + (i / n) * Math.PI * 2; return [Math.cos(turn) * 1.55, 0, Math.sin(turn) * 1.75] })
      this.link(spots.map(([x, , z]) => [x * 0.62, 0.1, z * 0.62]), tone(0), 'rope', true)
      const middle = this.mesh(make(modelFor(this.spec.thing, this.spec.title, 'sun')))
      middle.scale.setScalar(0.95)
      this.moving.push((time) => { middle.rotation.y = time * 0.35 })
      return spots.map((spot) => plain(spot, 1.05))
    }
    if (look === 'web' || look === 'parts') {
      const wide = look === 'parts' ? 1.65 : 1.55
      const middle = this.mesh(make(modelFor(this.spec.thing, this.spec.title, items[0].icon)))
      const large = look === 'parts' ? 2.1 : 1.25
      this.moving.push((time) => { middle.scale.setScalar(large * Math.min(1, bounce(this.age() / 0.8))); middle.rotation.y = -0.5 + Math.sin(time * 0.35) * 0.5 })
      return items.map((_, i) => {
        const turn = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2
        const [x, z] = [Math.cos(turn) * wide, Math.sin(turn) * 2.05]
        const y = look === 'parts' ? 0.35 + ((i * 7) % 5) * 0.28 : 0
        this.link([[x * 0.78, y + 0.3, z * 0.78], [x * 0.5, y * 0.8 + (look === 'parts' ? 0.42 : 0.62), z * 0.5], [x * 0.14, look === 'parts' ? 0.5 + ((i * 3) % 4) * 0.3 : 0.5, z * 0.14]], tone(i), 'beam')
        if (look === 'parts') this.mesh(slab(20, 0.34, 0.07, tone(i), '#FFFDF6'), [x, y, z])
        return plain([x, y, z], look === 'parts' ? 0.68 : 1)
      })
    }
    if (look === 'branch') {
      const level = items.map(() => -1)
      const links = items.some((item) => item.to?.length) ? items.flatMap((item, i) => (item.to ?? []).map((to) => [i, to - 1])) : items.slice(1).map((_, i) => [i < 2 ? 0 : i - 1, i + 1])
      level[0] = 0
      for (let round = 0; round < n; round += 1) links.forEach(([a, b]) => { if (level[a] >= 0 && level[b] < 0 && a !== b) level[b] = level[a] + 1 })
      level.forEach((value, i) => { if (value < 0) level[i] = Math.max(...level) })
      const deep = Math.max(...level) + 1
      const spots = items.map((_, i): Spot => {
        const row = level.flatMap((value, k) => (value === level[i] ? [k] : []))
        return [(row.indexOf(i) - (row.length - 1) / 2) * Math.min(1.75, 3.7 / row.length), 0, (level[i] - (deep - 1) / 2) * Math.min(1.9, 5.4 / deep)]
      })
      links.forEach(([a, b], i) => { if (a !== b && spots[a] && spots[b]) this.link([[spots[a][0], 0.08, spots[a][2] + 0.45], [(spots[a][0] + spots[b][0] * 2) / 3, 0.3, (spots[a][2] + spots[b][2]) / 2], [spots[b][0], 0.08, spots[b][2] - 0.42]], ['#4E9A45', '#C4614E', '#E2B84F'][i % 3]) })
      return spots.map((spot, i) => { this.mesh(slab(i ? 24 : 4, i ? 0.5 : 0.7, 0.08, tone(level[i]), '#FFFDF6'), [spot[0], 0.07, spot[2]]); return plain([spot[0], 0.07, spot[2]], n > 5 ? 0.85 : 1.02) })
    }
    if (look === 'layers' || look === 'pyramid') {
      const each = Math.min(0.62, 3.1 / n)
      return items.map((_, i) => {
        const y = (n - 1 - i) * (each + 0.14)
        const share = look === 'pyramid' ? (i + 1) / n : 1
        const wide = look === 'pyramid' ? 0.4 + share * 1.35 : 1.5
        const colors = ['#8FB45A', '#7B5A3F', '#A58560', '#C2A071', '#8D98A0', '#6B7278', '#4C9CC4']
        const color = look === 'pyramid' ? tone(i) : colors[i % colors.length]
        const tier = look === 'pyramid' ? paint(new THREE.CylinderGeometry(wide - 1.35 / n * 0.8, wide, each, 4).rotateY(Math.PI / 4).translate(0, each / 2, 0), color, pale(color)) : box(2.5, each, 1.9, color)
        const made = this.mesh(tier, [0, y, 0])
        this.moving.push((time) => { made.position.y = y + (this.focused === i ? 0.1 : 0) + (1 - ease(Math.min(1, Math.max(0, this.age() - i * 0.12) / 0.7))) * 3; made.rotation.y = look === 'pyramid' ? 0 : Math.sin(time * 0.3 + i) * 0.02 })
        const side = (i % 2 ? 1 : -1) * flip
        return { at: [side * wide * (look === 'pyramid' ? 0.2 : 0.55), y + each, look === 'pyramid' ? wide * 0.45 : 0.55], size: Math.min(0.62, each + 0.2), tag: [-side * wide * 0.36, y + each * 0.5, look === 'pyramid' ? wide * 0.72 : 0.98] }
      })
    }
    if (look === 'compare' || look === 'bars') {
      const valued = items.every((item) => item.value !== undefined)
      const wide = Math.min(look === 'bars' ? 0.78 : 1.5, 4 / n)
      return items.map((item, i) => {
        const tall = valued ? 0.18 + (Math.abs(item.value!) / top) * 1.9 : 0.55 - (i % 2) * 0.22
        const x = (i - (n - 1) / 2) * wide
        const shape = seed % 3 === 0 ? slab(28, wide * 0.4, 1, tone(i), pale(tone(i))).translate(0, 1, 0) : seed % 3 === 1 ? box(wide * 0.76, 1, wide * 0.76, tone(i), pale(tone(i))) : slab(6, wide * 0.44, 1, tone(i), pale(tone(i))).translate(0, 1, 0)
        const bar = this.mesh(shape, [x, 0, 0])
        const spot: Placed = { at: [x, tall, 0], size: wide * 0.92, tag: [x, 0.02, 0.55] }
        this.moving.push(() => { const k = ease(Math.min(1, Math.max(0, this.age() - 0.2 - i * 0.1) / 0.9)); bar.scale.y = Math.max(0.01, tall * k); spot.at[1] = tall * k })
        return spot
      })
    }
    if (look === 'pie') {
      const sum = items.reduce((total, item) => total + Math.abs(item.value ?? 1), 0) || 1
      let turn = -Math.PI / 2
      return items.map((item, i) => {
        const part = (Math.abs(item.value ?? 1) / sum) * Math.PI * 2
        const middle = turn + part / 2
        const outline = new THREE.Shape()
        outline.absarc(0, 0, 1.6, turn + 0.02, turn + part - 0.02, false)
        outline.absarc(0, 0, 0.55, turn + part - 0.02, turn + 0.02, true)
        const high = 0.28 + ((i * 5) % 3) * 0.12
        const slice = this.mesh(paint(new THREE.ExtrudeGeometry(outline, { depth: high, bevelEnabled: false, curveSegments: 26 }).rotateX(Math.PI / 2).translate(0, high, 0), tone(i), pale(tone(i))))
        this.moving.push(() => { const k = ease(Math.min(1, Math.max(0, this.age() - i * 0.1) / 0.8)); const out = (this.focused === i ? 0.3 : 0.04) + (1 - k) * 2; slice.position.set(Math.cos(middle) * out, 0, Math.sin(middle) * out) })
        turn += part
        return { at: [Math.cos(middle) * 1.08, high, Math.sin(middle) * 1.08], size: part > 0.5 ? 0.66 : 0.4, tag: [Math.cos(middle) * 1.62, 0.1, Math.sin(middle) * 1.75 + 0.12] }
      })
    }
    if (look === 'line') {
      const values = items.map((item) => item.value ?? 0)
      const [low, high] = [Math.min(...values), Math.max(...values)]
      const up = (value: number) => 0.35 + ((value - low) / (high - low || 1)) * 1.7
      const wide = 3.9 / Math.max(1, n - 1)
      const spots = items.map((item, i): Spot => [(i - (n - 1) / 2) * wide, up(item.value ?? 0), 0])
      const curve = new THREE.CatmullRomCurve3(spots.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.35)
      const hill: number[] = []
      const steps = 60
      for (let k = 0; k < steps; k += 1) {
        const [a, b] = [curve.getPoint(k / steps), curve.getPoint((k + 1) / steps)]
        for (const z of [-0.45, 0.45]) hill.push(a.x, 0, z, b.x, 0, z, a.x, a.y, z, b.x, 0, z, b.x, b.y, z, a.x, a.y, z)
        hill.push(a.x, a.y, -0.45, a.x, a.y, 0.45, b.x, b.y, -0.45, b.x, b.y, -0.45, a.x, a.y, 0.45, b.x, b.y, 0.45)
      }
      const shape = new THREE.BufferGeometry()
      shape.setAttribute('position', new THREE.Float32BufferAttribute(hill, 3))
      const made = this.mesh(paint(shape, '#7FA56F', tone(1)))
      this.moving.push(() => { made.scale.y = Math.max(0.01, ease(Math.min(1, this.age() / 1.1))) })
      this.link(spots.map(([x, y]) => [x, y + 0.05, 0.47]), '#365333', 'beam')
      return spots.map(([x, y], i) => ({ at: [x, y, 0], size: Math.min(0.62, wide * 0.8), tag: [x, i % 2 ? 0.05 : 0.38, 0.62] }))
    }
    const rows = n > 4 ? 2 : 1
    return items.map((_, i) => {
      const row = i % rows
      const each = Math.ceil(n / rows)
      const column = Math.floor(i / rows)
      const count = row === 0 ? each : n - each
      const x = (column - (count - 1) / 2) * Math.min(1.5, 3.9 / count)
      return plain([x + (row ? 0.2 : 0), 0, (rows === 1 ? 0.7 : row ? -0.3 : 1.35) + Math.abs(x) * -0.18], n > 5 ? 1.02 : 1.25)
    })
  }

  private ground(land: Land) {
    const { look, seed } = this.spec
    const far = this.placed.reduce((most, { at }) => Math.max(most, Math.hypot(at[0], at[2] * 0.82)), 1.4) + 1
    const sides = [40, 6, 8, 4, 40][seed % 5]
    const base = new THREE.Group()
    const turn = sides === 4 ? Math.PI / 4 : 0
    const wide = sides === 4 ? far * 1.2 : far
    for (const [part, y] of [[slab(sides, wide, 0.16, land.top), 0], [slab(sides, wide * 0.985, 0.32, land.side), -0.15], [slab(sides, wide * 0.92, 0.26, '#6B4A31'), -0.46]] as const) {
      const made = this.mesh(part, [0, y, 0], base)
      made.rotation.y = turn
      made.castShadow = false
    }
    base.scale.z = 1.18
    this.scene.add(base)
    const busy = look === 'place' ? 9 : 6
    const free = (x: number, z: number, gap: number) => this.placed.every(({ at, tag }) => Math.hypot(at[0] - x, at[2] - z) > gap && Math.hypot(tag[0] - x, tag[2] - z) > gap * 0.8)
    for (let i = 0; i < busy; i += 1) {
      const name = land.tufts[i % land.tufts.length]
      const small = ['weeds', 'flower', 'rice', 'wheat', 'sprout', 'bag', 'flask', 'lens', 'leaf', 'coins'].includes(name)
      for (let tries = 0; tries < 30; tries += 1) {
        const angle = this.random() * Math.PI + Math.PI
        const reach = far * (0.62 + this.random() * 0.22)
        const [x, z] = [Math.cos(angle) * reach, Math.sin(angle) * reach * 1.1]
        if (!free(x, z, small ? 0.62 : 0.95)) continue
        const thing = this.mesh(make(name), [x, 0, z])
        thing.scale.setScalar((small ? 0.4 : 0.85) * (0.85 + this.random() * 0.4))
        thing.rotation.y = this.random() * 6
        break
      }
    }
    this.centre.set(0, look === 'layers' || look === 'pyramid' ? 1.4 : look === 'steps' ? 1.1 : look === 'bars' || look === 'line' || look === 'compare' ? 0.95 : look === 'parts' ? 0.7 : 0.25, 0.1)
    const lean = look === 'layers' || look === 'pyramid' ? 0.32 : look === 'bars' || look === 'line' || look === 'compare' || look === 'place' ? 0.42 : look === 'steps' ? 0.55 : 0.82
    this.home.target.copy(this.centre)
    this.home.from.set(Math.sin(0.12 * (seed % 2 ? 1 : -1)) * Math.cos(lean), Math.sin(lean), Math.cos(lean))
  }

  private weather() {
    const { sky } = this.spec
    const above = (name: string, at: Spot, size: number, drift = 0.1) => {
      const made = this.mesh(make(name), at)
      made.castShadow = false
      made.scale.setScalar(size)
      this.moving.push((time) => { made.position.x = at[0] + Math.sin(time * drift) * 0.7 })
    }
    if (sky === 'night') above('moon', [1.7, 3, -2.6], 0.7, 0.05)
    if (sky === 'hot' || sky === 'day' || sky === 'morning') above('sun', [-1.8, 2.9, -2.6], 0.9, 0.05)
    if (sky === 'rain' || sky === 'storm' || this.spec.seed % 3 === 0) for (let i = 0; i < (sky ? 3 : 2); i += 1) above(sky === 'storm' && i === 1 ? 'storm' : 'cloud', [-1.8 + i * 1.8, 2.8 + (i % 2) * 0.3, -2.4], 0.95, 0.2 + i * 0.07)
    if (sky !== 'rain' && sky !== 'storm' && sky !== 'cold') return
    const count = 160
    const spots = new Float32Array(count * 6)
    const long = sky === 'cold' ? 0.03 : 0.2
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = [this.random() * 6 - 3, this.random() * 3.2, this.random() * 6 - 3]
      spots.set([x, y, z, x, y - long, z], i * 6)
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.BufferAttribute(spots, 3))
    this.scene.add(new THREE.LineSegments(shape, new THREE.LineBasicMaterial({ color: sky === 'cold' ? '#FFFFFF' : '#6FA9CB', transparent: true, opacity: 0.75 })))
    this.moving.push((_, step) => {
      const fall = step * (sky === 'cold' ? 0.6 : 5)
      for (let i = 0; i < count; i += 1) {
        const back = spots[i * 6 + 4] < 0 ? 3.2 : 0
        spots[i * 6 + 1] += back - fall
        spots[i * 6 + 4] += back - fall
      }
      shape.getAttribute('position').needsUpdate = true
    })
  }

  private stand() {
    const entry = this.spec.seed % 5
    this.spec.items.forEach((item, i) => {
      const name = modelFor(item.icon, item.label, item.note, this.spec.thing)
      const spot = this.placed[i]
      const group = new THREE.Group()
      const body = this.mesh(make(name, item.share ?? 0.82), [0, 0, 0], group)
      group.userData.index = i
      const phase = i * 1.7
      const face = ALIVE.has(name) && !['farmer', 'woman', 'worker', 'officer', 'doctor', 'buyer', 'child', 'people'].includes(name) ? -0.6 : name === 'tractor' || name === 'truck' ? -0.5 : 0
      this.things.push(group)
      this.scene.add(group)
      this.moving.push((time) => {
        const k = Math.min(1, Math.max(0, this.age() - 0.25 - i * 0.16) / 0.65)
        const on = this.focused === i
        const lift = (entry === 0 ? (1 - ease(k)) * 2.6 : 0) + (FLOATS.has(name) ? 0.16 + Math.sin(time * 1.8 + phase) * 0.07 : 0) + (on ? Math.abs(Math.sin(time * 3.2)) * 0.12 : 0)
        group.position.set(spot.at[0] + (entry === 3 ? (1 - ease(k)) * (i % 2 ? 3 : -3) : 0), spot.at[1] + lift, spot.at[2])
        group.scale.setScalar(Math.max(0.001, spot.size * bounce(k) * (on ? 1.22 : 1)))
        body.rotation.y = SPINS.has(name) ? time * 0.8 + phase : face + Math.sin(time * 0.6 + phase) * 0.16 + (entry === 2 ? (1 - ease(k)) * 7 : 0)
        body.rotation.z = isCrop(name) || ['leaf', 'sprout', 'flower', 'weeds', 'tree', 'palm'].includes(name) ? Math.sin(time * 1.3 + phase) * 0.045 : ALIVE.has(name) ? Math.sin(time * 2.1 + phase) * 0.03 : 0
        const breath = ALIVE.has(name) ? 1 + Math.sin(time * 2.6 + phase) * 0.018 : 1
        body.scale.set(1, breath, 1)
      })
      const tag = document.createElement('button')
      tag.type = 'button'
      tag.className = `w3-tag ${this.spec.items.length > 3 && ['bars', 'line', 'compare'].includes(this.spec.look) ? 'mini' : ''}`
      const shown = item.shown ?? (item.value !== undefined ? `${item.value.toLocaleString('en-IN')}${item.unit ? ` ${item.unit}` : ''}` : item.when ?? '')
      tag.innerHTML = '<i></i><span><b></b><small></small></span>'
      tag.querySelector('i')!.textContent = String(i + 1)
      tag.querySelector('b')!.textContent = item.label
      const small = tag.querySelector('small')!
      if (shown) small.textContent = shown
      else small.remove()
      tag.setAttribute('aria-label', `${i + 1}. ${item.label} ${shown}`)
      tag.addEventListener('click', () => this.onPick(i))
      this.host.appendChild(tag)
      this.tags.push(tag)
    })
  }

  private tap = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - this.pressed.x, event.clientY - this.pressed.y) > 7) return
    const frame = this.host.getBoundingClientRect()
    this.aim.setFromCamera(new THREE.Vector2(((event.clientX - frame.left) / frame.width) * 2 - 1, 1 - ((event.clientY - frame.top) / frame.height) * 2), this.camera)
    const hit = this.aim.intersectObjects(this.things, true)[0]
    this.onPick(hit?.object.parent ? hit.object.parent.userData.index as number : -1)
  }

  /** Brings one thing close and dims the names of the rest; -1 goes back to the whole picture. */
  focus(index: number) {
    if (index === this.focused) return
    this.focused = index
    this.tags.forEach((tag, i) => { tag.classList.toggle('on', i === index); tag.classList.toggle('dim', index >= 0 && i !== index) })
    this.want = this.view(index)
  }

  private view(index: number) {
    const reach = this.reach()
    if (index < 0 || !this.placed[index]) return { target: this.home.target.clone(), from: this.home.target.clone().addScaledVector(this.home.from, reach) }
    const { at } = this.placed[index]
    const target = new THREE.Vector3(at[0] * 0.8, at[1] + 0.3, at[2] * 0.8)
    return { target, from: target.clone().addScaledVector(this.home.from, reach * 0.6) }
  }

  /** How far back the camera stands so every name fits. */
  private reach(): number {
    const spread = this.placed.reduce((most, { tag }) => ({ x: Math.max(most.x, Math.abs(tag[0])), z: Math.max(most.z, Math.abs(tag[2]) * 0.72 + Math.abs(tag[1] - this.centre.y)) }), { x: 1, z: 1 })
    const tan = Math.tan((this.camera.fov * Math.PI) / 360)
    return Math.max((spread.x + 0.72) / (tan * this.camera.aspect), (spread.z + 0.95) / tan) + 0.8
  }

  picture(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const { target, from } = this.view(this.focused)
    this.controls.target.copy(target)
    this.camera.position.copy(from)
    this.want = null
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop)
    const now = performance.now()
    const step = Math.min(0.05, (now - this.before) / 1000)
    this.before = now
    if (!this.visible || document.hidden) return
    const time = this.age()
    this.moving.forEach((move) => move(time, step))
    if (this.want) {
      const k = 1 - Math.exp(-step * 4.2)
      this.controls.target.lerp(this.want.target, k)
      this.camera.position.lerp(this.want.from, k)
      if (this.camera.position.distanceTo(this.want.from) < 0.02) this.want = null
    }
    const halo = this.halo.material as THREE.MeshBasicMaterial
    const spot = this.placed[this.focused]
    halo.opacity += ((spot ? 0.75 + Math.sin(time * 4) * 0.2 : 0) - halo.opacity) * 0.15
    if (spot) { this.halo.position.set(spot.at[0], spot.at[1] + 0.03, spot.at[2]); this.halo.scale.setScalar(spot.size * (1 + Math.sin(time * 4) * 0.05)) }
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.name(time)
  }

  /** Keeps every name under its thing and stops two names from covering each other. */
  private name(time: number) {
    const { clientWidth: width, clientHeight: height } = this.host
    const point = new THREE.Vector3()
    const boxes: { x: number; y: number; w: number; h: number }[] = []
    this.placed.forEach(({ tag }, i) => {
      const node = this.tags[i]
      point.set(...tag).project(this.camera)
      const [w, h] = [node.offsetWidth, node.offsetHeight]
      const spot = { x: Math.min(width - w / 2 - 4, Math.max(w / 2 + 4, ((point.x + 1) / 2) * width)), y: Math.min(height - h - 4, Math.max(4, ((1 - point.y) / 2) * height)), w, h }
      for (const other of boxes) {
        const across = (spot.w + other.w) / 2 + 3 - Math.abs(spot.x - other.x)
        const down = spot.y < other.y ? spot.y + spot.h + 3 - other.y : other.y + other.h + 3 - spot.y
        if (across > 0 && down > 0) spot.y += spot.y < other.y ? -down : down
      }
      spot.y = Math.min(height - h - 4, Math.max(4, spot.y))
      boxes.push(spot)
      node.style.transform = `translate(${(spot.x - w / 2).toFixed(1)}px, ${spot.y.toFixed(1)}px)`
      node.style.opacity = time > 0.5 + i * 0.16 ? '' : '0'
    })
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.watcher.disconnect()
    this.controls.dispose()
    this.tags.forEach((tag) => tag.remove())
    this.scene.traverse((node) => (node as THREE.Mesh).geometry?.dispose())
    this.material.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
