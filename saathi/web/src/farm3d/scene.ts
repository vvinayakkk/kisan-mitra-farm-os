import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { HeightGrid, Point } from '../lib/types'
import { make } from '../world/models'
import { gapOf, height as plantHeight, plant, roots } from './plants'
import * as props from './props'
import { dice, type Part } from './shapes'
import { Sky, type Weather } from './sky'
import { Work, type Job, type JobTick } from './work'

export interface PlotCrop { id: string; model: string; color: string; spacing?: number[] }
export interface Plot { crop: PlotCrop; share: number; part: number }
export type Layer = 'farm' | 'photo' | 'height' | 'flow'
export type View = 'corner' | 'top' | 'walk' | 'low'
export interface Mark { id: string; kind: string; lat: number; lon: number }
export interface FarmPlan {
  points: Point[]
  heights?: HeightGrid | null
  plots?: Plot[]
  sky?: string
  hour?: number
  soil?: string
  layer?: Layer
  marks?: Mark[]
  /** How much water stands in the low places, 0 to 1. */
  flood?: number
  /** 0 is healthy, 1 is as dry as it gets. */
  thirst?: number
}
export interface Spot { lat: number; lon: number; x: number; z: number; inside: boolean; rise: number; slope: number; edge: number; low: boolean }
export type Pick = { kind: 'spot'; spot: Spot } | { kind: 'thing'; name: string; id?: string; spot: Spot }
interface Bed { plot: Plot; mesh: THREE.InstancedMesh; spots: { x: number; z: number; turn: number; size: number }[]; size: number; keep: Float32Array; lean: Float32Array }
const SIZE = 22
export const HALF = 17
const TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile'
const SOILS: Record<string, string> = { clay: '#5A4334', clay_loam: '#6F513A', sandy_clay_loam: '#8A6343', loam: '#7B5A3F', sandy_loam: '#9C7650', sandy: '#C2A071' }

export const inside = (x: number, z: number, ring: THREE.Vector2[]) => {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [a, b] = [ring[i], ring[j]]
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}
export const edgeGap = (x: number, z: number, ring: THREE.Vector2[]) => ring.reduce((best, a, i) => {
  const b = ring[(i + 1) % ring.length]
  const [dx, dz] = [b.x - a.x, b.y - a.y]
  const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1)))
  return Math.min(best, Math.hypot(x - a.x - dx * k, z - a.y - dz * k))
}, Infinity)

const PINS: Record<string, string> = { dry: '#E2B84F', wet: '#4E8FB8', pest: '#C4614E', weed: '#7FA04A', sick: '#A65A9A', good: '#52734D', soil: '#8A6343', note: '#5B6470' }
/** Triangles the whole crop may use, so a phone keeps moving smoothly. */
const BUDGET = 620000

export class FarmScene {
  readonly scene = new THREE.Scene()
  readonly material: THREE.MeshStandardMaterial
  private renderer: THREE.WebGLRenderer
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 260)
  private controls: OrbitControls
  private clock = performance.now()
  private wind = { value: 0 }
  private swaying: THREE.MeshStandardMaterial
  private beds: Bed[] = []
  ring: THREE.Vector2[] = []
  centre = new THREE.Vector2()
  home: [number, number] | null = null
  spring: [number, number] | null = null
  private moving: ((time: number) => void)[] = []
  private frame = 0
  plan: FarmPlan
  private meters = 1
  private origin = { lat: 0, lon: 0, x: 1, z: 1 }
  private ground: THREE.Mesh | null = null
  private photo: THREE.Texture | null = null
  private heat: THREE.Texture | null = null
  private bed: THREE.Mesh | null = null
  private cover: THREE.Mesh | null = null
  private sheet = Object.assign(document.createElement('canvas'), { width: 512, height: 512 })
  private paper: THREE.CanvasTexture | null = null
  private things: THREE.Object3D[] = []
  private pins = new THREE.Group()
  private placed = new THREE.Group()
  private block: THREE.Group | null = null
  private halo: THREE.Mesh
  private drops: { mesh: THREE.InstancedMesh; at: { x: number; z: number; age: number }[] } | null = null
  private pool: THREE.Mesh | null = null
  private low = 0
  private rise = 0
  private fright = 0
  private sun = new THREE.DirectionalLight()
  private fill = new THREE.HemisphereLight()
  private air: Sky
  private work: Work
  private observer: ResizeObserver
  private visible = true
  private watcher: IntersectionObserver
  private born = performance.now()
  private flight: { from: THREE.Vector3; to: THREE.Vector3; aimFrom: THREE.Vector3; aimTo: THREE.Vector3; start: number } | null = null
  private walking = false
  onReady: () => void = () => undefined
  onPick: (pick: Pick) => void = () => undefined

  constructor(private host: HTMLElement, plan: FarmPlan, private still = false) {
    this.plan = plan
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    host.appendChild(this.renderer.domElement)
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide, flatShading: true })
    this.swaying = this.material.clone()
    this.swaying.flatShading = false
    this.swaying.onBeforeCompile = (shader) => {
      shader.uniforms.wind = this.wind
      shader.vertexShader = `uniform float wind;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.4;
        float push = (sin(wind * 1.7 + along) * 0.06 + sin(wind * 3.1 + along * 2.3) * 0.025) * position.y * position.y;
        transformed.x += push; transformed.z += push * 0.6;`)
    }
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 30).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.95 }))
    this.halo.visible = false
    this.scene.add(this.sun, this.sun.target, this.fill, this.pins, this.placed, this.halo)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 4, maxDistance: 62, maxPolarAngle: 1.42, minPolarAngle: 0.02, enablePan: false, autoRotate: !still, autoRotateSpeed: 0.55 })
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; this.flight = null })
    this.renderer.domElement.style.touchAction = 'none'
    this.measure()
    this.shine()
    this.land()
    this.field()
    this.surroundings()
    this.air = new Sky(this.scene, HALF)
    this.work = new Work(this)
    this.air.set((plan.sky ?? 'clear') as Weather)
    this.sow()
    this.mark()
    this.stand()
    this.look('corner', true)
    this.listen()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.watcher = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting })
    this.watcher.observe(host)
    this.resize()
    this.loop()
  }

  private measure() {
    const { points } = this.plan
    const lats = points.map((p) => p.lat)
    const lons = points.map((p) => p.lon)
    const middle = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: (Math.min(...lons) + Math.max(...lons)) / 2 }
    const perLon = 111320 * Math.cos((middle.lat * Math.PI) / 180)
    const widest = Math.max((Math.max(...lons) - Math.min(...lons)) * perLon, (Math.max(...lats) - Math.min(...lats)) * 110574, 12)
    this.meters = SIZE / widest
    this.origin = { ...middle, x: perLon * this.meters, z: 110574 * this.meters }
    this.ring = points.map((p) => new THREE.Vector2((p.lon - middle.lon) * this.origin.x, (middle.lat - p.lat) * this.origin.z))
    const values = this.plan.heights?.values
    if (values?.length) {
      this.low = Math.min(...values)
      const range = Math.max(...values) - this.low
      this.rise = range > 0.3 ? Math.min(this.meters * 2.4, 2.6 / range) : 0
    }
  }

  /** Real ground height at a spot, drawn a little stronger so a gentle slope can be seen. */
  up(x: number, z: number): number {
    const map = this.plan.heights
    if (!map?.values.length || !this.rise) return 0
    const lat = this.origin.lat - z / this.origin.z
    const lon = this.origin.lon + x / this.origin.x
    const clamp = (value: number) => Math.min(map.grid - 1.001, Math.max(0, value))
    const row = clamp(((map.north - lat) / (map.north - map.south)) * (map.grid - 1))
    const column = clamp(((lon - map.west) / (map.east - map.west)) * (map.grid - 1))
    const [r, c] = [Math.floor(row), Math.floor(column)]
    const [v, h] = [row - r, column - c]
    const read = (a: number, b: number) => map.values[a * map.grid + b]
    const value = (read(r, c) * (1 - h) + read(r, c + 1) * h) * (1 - v) + (read(r + 1, c) * (1 - h) + read(r + 1, c + 1) * h) * v
    return (value - this.low) * this.rise
  }

  toGround = (point: { lat: number; lon: number }): [number, number] => [(point.lon - this.origin.lon) * this.origin.x, (this.origin.lat - point.lat) * this.origin.z]
  /** Real metres for a length in the scene. */
  metresOf = (length: number) => length / this.meters

  put(part: Part, x: number, z: number, scale = 1, turn = 0, lift = 0, into: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(part, this.material)
    mesh.position.set(x, this.up(x, z) + lift, z)
    mesh.scale.setScalar(scale)
    mesh.rotation.y = turn
    mesh.castShadow = mesh.receiveShadow = true
    into.add(mesh)
    return mesh
  }

  tag(name: string, object: THREE.Object3D, id?: string) {
    object.userData = { ...object.userData, name, id }
    if (!this.things.includes(object)) this.things.push(object)
  }

  private shine() {
    const hour = this.plan.hour ?? 10
    const night = hour < 5.6 || hour > 19
    const low = Math.min(1, Math.max(0, Math.sin(((hour - 5.8) / 13) * Math.PI)))
    const dull = ['cloudy', 'fog', 'rain', 'heavy_rain', 'storm', 'drizzle', 'hail'].includes(this.plan.sky ?? '')
    const { sun } = this
    sun.color.set(night ? '#C3D4FA' : '#FFB066')
    if (!night) sun.color.lerp(new THREE.Color('#FFF6E2'), Math.min(1, low * 1.6))
    sun.intensity = night ? 3 : dull ? 1.7 : 2.9
    const angle = ((hour - 6) / 12) * Math.PI
    sun.position.set(Math.cos(night ? 1 : angle) * 26, 9 + (night ? 18 : low * 22), 13)
    if (!sun.castShadow) {
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      Object.assign(sun.shadow.camera, { left: -HALF - 3, right: HALF + 3, top: HALF + 3, bottom: -HALF - 3, near: 1, far: 90 })
      sun.shadow.bias = -0.0006
      sun.shadow.normalBias = 0.04
    }
    this.fill.color.set(night ? '#B4C6EE' : '#DCEBFF')
    this.fill.groundColor.set('#7E8F5B')
    this.fill.intensity = night ? 2.9 : dull ? 1.5 : 1.25
    this.host.dataset.sky = night ? 'night' : low < 0.35 ? 'dusk' : dull ? 'dull' : 'day'
  }

  private land() {
    const cells = 72
    const shape = new THREE.PlaneGeometry(HALF * 2, HALF * 2, cells, cells).rotateX(-Math.PI / 2)
    const position = shape.getAttribute('position')
    for (let i = 0; i < position.count; i += 1) position.setY(i, this.up(position.getX(i), position.getZ(i)))
    shape.computeVertexNormals()
    const cover = new THREE.MeshStandardMaterial({ color: '#8FAF63', roughness: 1 })
    this.ground = new THREE.Mesh(shape, cover)
    this.ground.receiveShadow = true
    this.scene.add(this.ground)
    void this.satellite().then((texture) => {
      if (!texture) return
      this.photo = texture
      this.applyLayer()
    }).finally(() => this.onReady())

    const layers = [['#6E8B45', 0.3], ['#6B4A31', 1.0], ['#8C6545', 1.1], ['#A58560', 1.3]] as const
    for (const [dx, dz, turn] of [[0, HALF, 0], [HALF, 0, Math.PI / 2], [0, -HALF, Math.PI], [-HALF, 0, -Math.PI / 2]] as const) {
      const steps = 60
      let depth = 0
      for (const [color, thick] of layers) {
        const points: number[] = []
        const at = (k: number, down: number): [number, number, number] => {
          const along = -HALF + (HALF * 2 * k) / steps
          const x = dx + along * Math.cos(turn)
          const z = dz - along * Math.sin(turn)
          const wave = down === 0 || down > 3 ? 0 : Math.sin(k * 0.7 + down * 3) * 0.09
          return [x, down > 3 ? -3.7 : this.up(x, z) - down + wave, z]
        }
        for (let k = 0; k < steps; k += 1) {
          const [a, b, c, d] = [at(k, depth), at(k + 1, depth), at(k, depth + thick), at(k + 1, depth + thick)]
          points.push(...a, ...c, ...b, ...b, ...c, ...d)
        }
        const side = new THREE.BufferGeometry()
        side.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
        side.computeVertexNormals()
        this.scene.add(new THREE.Mesh(side, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide })))
        depth += thick
      }
    }
  }

  private async satellite(): Promise<THREE.Texture | null> {
    const span = (HALF * 2) / this.meters
    const cos = Math.cos((this.origin.lat * Math.PI) / 180)
    const zoom = Math.min(18, Math.max(13, Math.floor(Math.log2((156543 * cos * 1100) / span))))
    const scale = 256 * 2 ** zoom
    const toX = (lon: number) => ((lon + 180) / 360) * scale
    const toY = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * scale
    const west = toX(this.origin.lon - HALF / this.origin.x)
    const east = toX(this.origin.lon + HALF / this.origin.x)
    const north = toY(this.origin.lat + HALF / this.origin.z)
    const south = toY(this.origin.lat - HALF / this.origin.z)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1024
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#7F9A5B'
    pen.fillRect(0, 0, 1024, 1024)
    pen.filter = 'brightness(1.3) contrast(.78) saturate(1.2)'
    const jobs: Promise<boolean>[] = []
    for (let x = Math.floor(west / 256); x <= Math.floor(east / 256); x += 1)
      for (let y = Math.floor(north / 256); y <= Math.floor(south / 256); y += 1)
        jobs.push(new Promise((resolve) => {
          const image = new Image()
          image.crossOrigin = 'anonymous'
          image.onload = () => {
            const [sx, sy] = [1024 / (east - west), 1024 / (south - north)]
            pen.drawImage(image, (x * 256 - west) * sx, (y * 256 - north) * sy, 256 * sx + 1, 256 * sy + 1)
            resolve(true)
          }
          image.onerror = () => resolve(false)
          image.src = `${TILE}/${zoom}/${y}/${x}`
        }))
    const loaded = await Promise.all(jobs)
    if (!loaded.some(Boolean)) return null
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
  }

  private heights(): THREE.Texture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const pen = canvas.getContext('2d')!
    const top = Math.max(0.001, Math.max(...(this.plan.heights?.values ?? [1])) - this.low) * (this.rise || 1)
    const colors = ['#2F7FB8', '#5DB6A5', '#B7D66B', '#F2C94C', '#D9663B'].map((c) => new THREE.Color(c))
    for (let x = 0; x < 128; x += 1) for (let y = 0; y < 128; y += 1) {
      const share = this.up((x / 127) * HALF * 2 - HALF, (y / 127) * HALF * 2 - HALF) / top
      const step = Math.min(3.999, Math.max(0, share * 4))
      const color = this.rise ? colors[Math.floor(step)].clone().lerp(colors[Math.floor(step) + 1], step % 1) : colors[2].clone()
      if (this.rise && Math.abs((share * 9) % 1) < 0.09) color.multiplyScalar(0.78)
      pen.fillStyle = `#${color.getHexString()}`
      pen.fillRect(x, y, 1, 1)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  private applyLayer() {
    const layer = this.plan.layer ?? 'farm'
    const heat = layer === 'height' || layer === 'flow'
    const cover = this.ground!.material as THREE.MeshStandardMaterial
    if (heat) this.heat ??= this.heights()
    cover.map = heat ? this.heat : this.photo
    cover.color.set(cover.map ? '#FFFFFF' : '#8FAF63')
    cover.needsUpdate = true
    for (const mesh of [this.bed, this.cover, ...this.beds.map((bed) => bed.mesh)]) if (mesh) mesh.visible = layer === 'farm'
    if (layer === 'flow') this.flow()
    if (this.drops) this.drops.mesh.visible = layer === 'flow'
  }

  /** Drops that run down the real slope of the land. */
  private flow() {
    if (this.drops) return
    const count = 420
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshStandardMaterial({ color: '#1F6FA8', roughness: 0.2, emissive: '#1F6FA8', emissiveIntensity: 0.35 }), count)
    mesh.frustumCulled = false
    const fresh = () => ({ x: (Math.random() * 2 - 1) * (HALF - 0.5), z: (Math.random() * 2 - 1) * (HALF - 0.5), age: Math.random() * 7 })
    const at = Array.from({ length: count }, fresh)
    const place = new THREE.Object3D()
    this.scene.add(mesh)
    this.drops = { mesh, at }
    this.moving.push(() => {
      if (!mesh.visible) return
      at.forEach((drop, i) => {
        const [dx, dz] = [this.up(drop.x + 0.3, drop.z) - this.up(drop.x - 0.3, drop.z), this.up(drop.x, drop.z + 0.3) - this.up(drop.x, drop.z - 0.3)]
        const steep = Math.hypot(dx, dz)
        if (steep > 0.0005) { drop.x -= (dx / steep) * 0.05; drop.z -= (dz / steep) * 0.05 }
        drop.age += 0.016
        if (drop.age > 8 || Math.abs(drop.x) > HALF - 0.2 || Math.abs(drop.z) > HALF - 0.2) Object.assign(at[i], fresh(), { age: 0 })
        place.position.set(drop.x, this.up(drop.x, drop.z) + 0.1, drop.z)
        place.scale.setScalar(Math.min(1, drop.age * 2, (8.2 - drop.age) * 2))
        place.updateMatrix()
        mesh.setMatrixAt(i, place.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    })
  }

  /** Water standing in the low places. */
  private stand() {
    const flood = this.plan.flood ?? 0
    if (!this.pool) {
      this.pool = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4C8FB5', transparent: true, opacity: 0.72, roughness: 0.08, metalness: 0.2 }))
      this.scene.add(this.pool)
    }
    this.pool.visible = flood > 0
    this.pool.position.y = 0.05 + flood * Math.max(0.35, this.rise * (Math.max(...(this.plan.heights?.values ?? [0])) - this.low) * 0.6)
  }
  /** The share of the field that lies under the standing water. */
  drowned(): number {
    if (!this.pool?.visible) return 0
    let [all, wet] = [0, 0]
    for (let x = -HALF; x < HALF; x += 0.5) for (let z = -HALF; z < HALF; z += 0.5) if (inside(x, z, this.ring)) {
      all += 1
      if (this.up(x, z) + 0.05 < this.pool.position.y) wet += 1
    }
    return all ? wet / all : 0
  }

  private field() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const pen = canvas.getContext('2d')!
    const base = new THREE.Color(SOILS[this.plan.soil ?? ''] ?? '#7B5A3F')
    const main = this.plan.plots?.[0] ?? null
    const wet = main?.crop.id === 'rice' && main.share > 0.2 && main.share < 0.85
    const random = dice(7)
    pen.fillStyle = `#${base.getHexString()}`
    pen.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 32) {
      const shade = pen.createLinearGradient(0, y, 0, y + 32)
      shade.addColorStop(0, 'rgba(30,16,8,.42)')
      shade.addColorStop(0.5, 'rgba(255,226,180,.20)')
      shade.addColorStop(1, 'rgba(30,16,8,.42)')
      pen.fillStyle = shade
      pen.fillRect(0, y, 256, 32)
    }
    for (let i = 0; i < 900; i += 1) {
      pen.fillStyle = random() > 0.5 ? 'rgba(255,230,190,.16)' : 'rgba(20,10,4,.2)'
      pen.fillRect(random() * 256, random() * 256, 2, 2)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.colorSpace = THREE.SRGBColorSpace
    const row = gapOf(main?.crop.model ?? 'cereal', main?.crop.spacing)[0]
    const step = 0.36
    const points: number[] = []
    const uvs: number[] = []
    const reach = Math.ceil(HALF / step)
    const corner = (i: number, j: number) => {
      const [x, z] = [i * step, j * step]
      return [x, this.up(x, z) + 0.05, z]
    }
    const flat = new THREE.ShapeGeometry(new THREE.Shape(this.ring.map((p) => new THREE.Vector2(p.x, -p.y))))
    if (!this.rise) {
      flat.rotateX(-Math.PI / 2).translate(0, 0.05, 0)
      const position = flat.getAttribute('position')
      for (let i = 0; i < position.count; i += 1) uvs.push(position.getX(i) / 4, position.getZ(i) / (row * 8))
      flat.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    } else for (let i = -reach; i < reach; i += 1) for (let j = -reach; j < reach; j += 1) {
      if (!inside((i + 0.5) * step, (j + 0.5) * step, this.ring)) continue
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)]
      for (const p of [a, c, b, b, c, d]) {
        points.push(...p)
        uvs.push(p[0] / 4, p[2] / (row * 8))
      }
    }
    const shape = this.rise ? new THREE.BufferGeometry() : flat
    if (this.rise) {
      shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      shape.computeVertexNormals()
    }
    this.bed = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ map: texture, roughness: wet ? 0.18 : 1, metalness: wet ? 0.25 : 0, color: wet ? '#9DB7B4' : '#FFFFFF' }))
    this.bed.receiveShadow = true
    this.scene.add(this.bed)
    const skin = shape.clone().translate(0, 0.03, 0)
    const spot = skin.getAttribute('position')
    const flatUv = new Float32Array(spot.count * 2)
    for (let i = 0; i < spot.count; i += 1) flatUv.set([(spot.getX(i) + HALF) / (HALF * 2), 1 - (spot.getZ(i) + HALF) / (HALF * 2)], i * 2)
    skin.setAttribute('uv', new THREE.BufferAttribute(flatUv, 2))
    this.paper = new THREE.CanvasTexture(this.sheet)
    this.paper.colorSpace = THREE.SRGBColorSpace
    this.cover = new THREE.Mesh(skin, new THREE.MeshStandardMaterial({ map: this.paper, transparent: true, roughness: 0.75, depthWrite: false }))
    this.cover.receiveShadow = true
    this.scene.add(this.cover)

    const line: THREE.Vector3[] = []
    const posts: [number, number][] = []
    this.ring.forEach((a, i) => {
      const b = this.ring[(i + 1) % this.ring.length]
      const length = a.distanceTo(b)
      const count = Math.max(1, Math.round(length / 0.35))
      for (let k = 0; k < count; k += 1) {
        const p = a.clone().lerp(b, k / count)
        line.push(new THREE.Vector3(p.x, this.up(p.x, p.y) + 0.06, p.y))
        if (k % 4 === 0) posts.push([p.x, p.y])
      }
    })
    const path = new THREE.CatmullRomCurve3(line, true, 'catmullrom', 0)
    const bund = new THREE.Mesh(new THREE.TubeGeometry(path, line.length * 2, 0.15, 6, true), new THREE.MeshStandardMaterial({ color: '#7C9A4C', roughness: 1 }))
    bund.receiveShadow = bund.castShadow = true
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line.map((p) => p.clone().setY(p.y + 0.36)), true, 'catmullrom', 0), line.length * 2, 0.018, 4, true), new THREE.MeshStandardMaterial({ color: '#F4F1E6' }))
    this.scene.add(bund, rope)
    this.many(props.post(), posts.map(([x, z]) => ({ x, z, turn: 0, size: 1.05 })), this.material)
  }

  many(part: Part, spots: { x: number; z: number; turn: number; size: number }[], material: THREE.Material, lift = 0): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(part, material, Math.max(1, spots.length))
    const place = new THREE.Object3D()
    spots.forEach((spot, i) => {
      place.position.set(spot.x, this.up(spot.x, spot.z) + lift, spot.z)
      place.rotation.y = spot.turn
      place.scale.setScalar(spot.size)
      place.updateMatrix()
      mesh.setMatrixAt(i, place.matrix)
    })
    mesh.count = spots.length
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.scene.add(mesh)
    return mesh
  }

  private sow() {
    for (const { mesh } of this.beds) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.beds = []
    const plots = this.plan.plots ?? []
    const columns: number[] = []
    for (let x = -HALF; x < HALF; x += 0.25) for (let z = -HALF; z < HALF; z += 0.5) if (inside(x, z, this.ring)) columns.push(x)
    const whole = plots.reduce((sum, plot) => sum + plot.part, 0) || 1
    let from = 0
    for (const plot of plots) {
      const [start, end] = [from, from + plot.part / whole]
      from = end
      const left = start <= 0.001 ? -HALF : columns[Math.floor(start * columns.length)]
      const right = end >= 0.999 ? HALF : columns[Math.min(columns.length - 1, Math.floor(end * columns.length))]
      const part = plant(plot.crop.model, plot.crop.id, plot.share, plot.crop.color)
      let [wide, close] = gapOf(plot.crop.model, plot.crop.spacing)
      const area = columns.length * 0.125 * (end - start)
      const heavy = Math.sqrt(((area / (wide * close)) * (part.getAttribute('position').count / 3)) / (BUDGET * (end - start)))
      if (heavy > 1) { wide *= Math.min(1.35, heavy); close *= Math.min(1.7, heavy) }
      const random = dice(11)
      const spots: Bed['spots'] = []
      for (let z = -HALF; z < HALF; z += wide) for (let x = -HALF; x < HALF; x += close) {
        const [px, pz] = [x + (random() - 0.5) * close * 0.3, z + (random() - 0.5) * wide * 0.12]
        const turn = random() * 6.3
        const size = 0.84 + random() * 0.3
        if (px >= left + (left > -HALF ? 0.35 : 0) && px < right && inside(px, pz, this.ring) && edgeGap(px, pz, this.ring) > 0.42) spots.push({ x: px, z: pz, turn, size })
      }
      const mesh = this.many(part, spots, this.swaying, 0.06)
      const size = plantHeight(plot.crop.id, plot.crop.model) * Math.min(1.35, heavy > 1 ? heavy ** 0.35 : 1)
      const bed: Bed = { plot, mesh, spots, size, keep: new Float32Array(spots.length).fill(1), lean: new Float32Array(spots.length) }
      this.beds.push(bed)
      spots.forEach((_, i) => this.shape(bed, i))
      mesh.visible = (this.plan.layer ?? 'farm') === 'farm'
      this.tint(bed)
    }
  }

  private place = new THREE.Object3D()
  private shape(bed: Bed, i: number) {
    const spot = bed.spots[i]
    this.place.position.set(spot.x, this.up(spot.x, spot.z) + 0.06, spot.z)
    this.place.rotation.set(bed.lean[i], spot.turn, bed.lean[i] * 0.6)
    this.place.scale.setScalar(Math.max(0.0001, spot.size * bed.size * bed.keep[i]))
    this.place.updateMatrix()
    bed.mesh.setMatrixAt(i, this.place.matrix)
    bed.mesh.instanceMatrix.needsUpdate = true
  }
  private tint(bed: Bed) {
    const random = dice(3)
    const thirst = this.plan.thirst ?? 0
    const tone = new THREE.Color()
    const dry = new THREE.Color('#E0B45C')
    bed.spots.forEach((_, i) => bed.mesh.setColorAt(i, tone.setHSL(0, 0, 0.86 + random() * 0.16).lerp(dry, thirst * (0.55 + random() * 0.35))))
    if (bed.mesh.instanceColor) bed.mesh.instanceColor.needsUpdate = true
  }

  /** Changes every plant in reach: `keep` is its size from 0 to 1, `lean` how far it has fallen. */
  touch(near: (x: number, z: number) => boolean, change: { keep?: number; lean?: number }) {
    for (const bed of this.beds) bed.spots.forEach((spot, i) => {
      if (!near(spot.x, spot.z)) return
      if (change.keep !== undefined && bed.keep[i] !== change.keep) bed.keep[i] = change.keep
      else if (change.keep !== undefined && change.lean === undefined) return
      if (change.lean !== undefined) bed.lean[i] = change.lean * (Math.sin(i * 7.3) > 0 ? 1 : -0.7)
      this.shape(bed, i)
    })
  }

  /** Colours a patch of the soil as work goes over it. */
  brush(x: number, z: number, wide: number, color: string, long = wide) {
    const pen = this.sheet.getContext('2d')!
    const k = 512 / (HALF * 2)
    pen.fillStyle = color
    pen.fillRect((x + HALF - long / 2) * k, (z + HALF - wide / 2) * k, long * k, wide * k)
    this.paper!.needsUpdate = true
  }
  soak(x: number, z: number, reach: number) {
    const pen = this.sheet.getContext('2d')!
    const k = 512 / (HALF * 2)
    pen.save()
    pen.globalCompositeOperation = 'source-over'
    const wash = pen.createRadialGradient((x + HALF) * k, (z + HALF) * k, 0, (x + HALF) * k, (z + HALF) * k, reach * k)
    wash.addColorStop(0, 'rgba(34,52,60,.10)')
    wash.addColorStop(0.8, 'rgba(34,52,60,.07)')
    wash.addColorStop(1, 'rgba(34,52,60,0)')
    pen.fillStyle = wash
    pen.fillRect(0, 0, 512, 512)
    pen.restore()
    this.paper!.needsUpdate = true
  }
  /** Clears all marks of work and stands every plant up again. */
  clean() {
    this.sheet.getContext('2d')!.clearRect(0, 0, 512, 512)
    this.paper!.needsUpdate = true
    for (const bed of this.beds) {
      bed.keep.fill(1)
      bed.lean.fill(0)
      bed.spots.forEach((_, i) => this.shape(bed, i))
    }
    this.work.clear()
  }

  private surroundings() {
    const random = dice(Math.round((this.origin.lat + this.origin.lon) * 1000))
    const free = (x: number, z: number, gap: number) => Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1 && !inside(x, z, this.ring) && edgeGap(x, z, this.ring) > gap
    const taken: [number, number, number][] = []
    const find = (gap: number, near = 99): [number, number] | null => {
      for (let tries = 0; tries < 260; tries += 1) {
        const [x, z] = [(random() * 2 - 1) * (HALF - 1.4), (random() * 2 - 1) * (HALF - 1.4)]
        if (free(x, z, gap) && edgeGap(x, z, this.ring) < near && taken.every(([a, b, r]) => Math.hypot(a - x, b - z) > r + gap)) {
          taken.push([x, z, gap])
          return [x, z]
        }
      }
      return null
    }
    const home = find(2.1, 6) ?? find(1.5)
    if (home) {
      this.home = home
      this.tag('house', this.put(props.house(), ...home, 1.35, Math.atan2(-home[0], -home[1])))
      const stack = find(1.1, 5)
      if (stack) this.tag('hay', this.put(props.hay(), ...stack, 1.05))
    }
    const spring = find(1, 3.5)
    if (spring) {
      this.spring = spring
      this.tag('well', this.put(props.well(), ...spring, 1.15, 0.4))
    }
    for (let i = 0; i < 3; i += 1) {
      const spot = find(0.8, 5)
      if (!spot) continue
      const animal = this.put(props.cow(i === 1 ? '#8A5A3C' : '#F4EFE6', i === 1 ? '#5D3A26' : '#9C6B45'), ...spot, 1, random() * 6)
      this.tag('cow', animal)
      const phase = random() * 6
      this.moving.push((time) => { animal.rotation.x = Math.sin(time * 0.9 + phase) * 0.025 })
    }
    for (let i = 0; i < 17; i += 1) {
      const spot = find(1.1)
      if (spot) this.tag('tree', this.put(i % 6 === 5 ? props.coconut() : props.tree(i), ...spot, 0.85 + random() * 0.55, random() * 6))
    }
    const spots = (count: number, gap: number, low: number, high: number) => Array.from({ length: count }, () => ({ x: (random() * 2 - 1) * (HALF - 0.4), z: (random() * 2 - 1) * (HALF - 0.4), turn: random() * 6, size: low + random() * (high - low) })).filter((s) => !inside(s.x, s.z, this.ring) && edgeGap(s.x, s.z, this.ring) > gap)
    this.many(props.tuft(), spots(460, 0.25, 0.7, 1.7), this.swaying)
    this.many(props.rock(), spots(26, 0.5, 0.4, 1.2), this.material)
    const centre = this.ring.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(this.ring.length)
    this.centre = centre
    if (inside(centre.x, centre.y, this.ring)) this.tag('scarecrow', this.put(props.scarecrow(), centre.x, centre.y, 1.25, 0.5))
    const flock = Array.from({ length: 5 }, (_, i) => {
      const mesh = new THREE.Mesh(props.bird(), this.material)
      this.scene.add(mesh)
      return { mesh, i }
    })
    this.moving.push((time) => flock.forEach(({ mesh, i }) => {
      const turn = time * (0.16 + this.fright * 0.5) + i * 0.13
      mesh.position.set(Math.cos(turn) * (11 + (i % 2)), 8.4 + this.fright * 5 + Math.sin(time + i) * 0.3 + i * 0.12, Math.sin(turn) * (11 + (i % 2)))
      mesh.rotation.y = -turn
      mesh.scale.y = Math.sin(time * 9 + i) * 1.4
    }))
  }

  private mark() {
    this.things = this.things.filter((thing) => thing.parent !== this.pins)
    this.pins.clear()
    for (const mark of this.plan.marks ?? []) {
      const [x, z] = this.toGround(mark)
      const pin = new THREE.Mesh(props.pin(PINS[mark.kind] ?? PINS.note), this.material)
      pin.position.set(x, this.up(x, z) + 0.05, z)
      pin.scale.setScalar(1.35)
      pin.castShadow = true
      this.pins.add(pin)
      this.tag('mark', pin, mark.id)
    }
  }

  /** Shows planned things (pond, shed, solar pump…) on the land. */
  build(items: { id: string; model: string; lat: number; lon: number; size?: number }[], lines: { from: Point; to: Point }[] = []) {
    this.things = this.things.filter((thing) => thing.parent !== this.placed)
    this.placed.traverse((node) => (node as THREE.Mesh).geometry?.dispose())
    this.placed.clear()
    for (const item of items) {
      const [x, z] = this.toGround(item)
      const mesh = item.model === 'pond' ? this.put(props.pond(), x, z, item.size ?? 1.5, 0, 0.05, this.placed) : this.put(make(item.model), x, z, item.size ?? 2, 0.4, 0.05, this.placed)
      this.tag('planned', mesh, item.id)
    }
    for (const line of lines) {
      const [a, b] = [this.toGround(line.from), this.toGround(line.to)]
      const points = Array.from({ length: 14 }, (_, i) => { const [x, z] = [a[0] + ((b[0] - a[0]) * i) / 13, a[1] + ((b[1] - a[1]) * i) / 13]; return new THREE.Vector3(x, this.up(x, z) + 0.13, z) })
      this.placed.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 26, 0.035, 5), new THREE.MeshStandardMaterial({ color: '#23282B' })))
    }
  }

  /** Lifts a block of earth out of the field to show the roots under the plant. */
  dig(spot: { x: number; z: number } | null) {
    if (this.block) {
      this.scene.remove(this.block)
      this.block.traverse((node) => (node as THREE.Mesh).geometry?.dispose())
      this.block = null
    }
    if (!spot) return
    const bed = this.beds.find(({ spots }) => spots.some((s) => Math.hypot(s.x - spot.x, s.z - spot.z) < 1.4)) ?? this.beds[0]
    const group = new THREE.Group()
    const earth = props.earth(SOILS[this.plan.soil ?? ''] ?? '#7B5A3F')
    this.put(earth, 0, 0, 1, 0, 0, group).position.y = 0
    if (bed) {
      const { crop, share } = bed.plot
      const size = crop.model === 'tree' || crop.model === 'palm' ? 0.95 : 1.6
      const top = new THREE.Mesh(plant(crop.model, crop.id, share, crop.color, true), this.material)
      top.scale.setScalar(size)
      const down = new THREE.Mesh(roots(crop.id, share, crop.color), this.material)
      down.scale.setScalar(size * 0.95)
      for (const part of [top, down]) { part.position.set(0, 2.2, 0.5); part.castShadow = true; group.add(part) }
    }
    const base = this.up(spot.x, spot.z)
    group.position.set(spot.x, base - 2.3, spot.z)
    this.scene.add(group)
    this.block = group
    const begin = performance.now()
    this.moving.push(() => {
      if (group !== this.block) return
      const k = Math.min(1, (performance.now() - begin) / 1300)
      group.position.y = base - 2.3 + (1 - (1 - k) ** 3) * 2.75
    })
    const out = new THREE.Vector3(1.4, 1.7, 7.6)
    this.fly(new THREE.Vector3(spot.x, base + 1.9, spot.z).add(out), new THREE.Vector3(spot.x, base + 1.75, spot.z))
  }

  private fly(to: THREE.Vector3, aim: THREE.Vector3) {
    this.controls.autoRotate = false
    this.flight = { from: this.camera.position.clone(), to, aimFrom: this.controls.target.clone(), aimTo: aim, start: performance.now() }
  }

  look(view: View, now = false) {
    const radius = this.ring.reduce((far, p) => Math.max(far, p.length()), 6)
    this.walking = view === 'walk'
    this.controls.maxPolarAngle = view === 'walk' ? 1.75 : 1.42
    this.controls.minDistance = view === 'walk' ? 0.5 : 4
    let to = new THREE.Vector3(radius * 1.25, radius * 1.65, radius * 2.35)
    let aim = new THREE.Vector3(0, 0.6, 0)
    if (view === 'top') to = new THREE.Vector3(0.01, radius * 3.4, 0.4)
    if (view === 'low') to = new THREE.Vector3(radius * 1.5, 2.6, radius * 1.4)
    if (view === 'walk') {
      const start = this.ring[0].clone().lerp(this.centre, 0.12)
      const inward = this.centre.clone().sub(start).setLength(1.6)
      const eye = this.up(start.x, start.y) + 1.75
      to = new THREE.Vector3(start.x, eye, start.y)
      aim = new THREE.Vector3(start.x + inward.x, eye - 0.22, start.y + inward.y)
    }
    if (now) { this.camera.position.copy(to); this.controls.target.copy(aim) } else this.fly(to, aim)
  }

  /** One step on foot: forward (or back) and a turn. */
  step(forward: number, turn = 0) {
    if (!this.walking) return
    const ahead = this.controls.target.clone().sub(this.camera.position).setY(0).normalize()
    if (turn) ahead.applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn)
    const stand = this.camera.position.clone().addScaledVector(ahead, forward)
    stand.x = Math.min(HALF - 1, Math.max(1 - HALF, stand.x))
    stand.z = Math.min(HALF - 1, Math.max(1 - HALF, stand.z))
    stand.y = this.up(stand.x, stand.z) + 1.75
    this.fly(stand, stand.clone().addScaledVector(ahead, 1.6).setY(stand.y - 0.22))
  }

  private listen() {
    const canvas = this.renderer.domElement
    const caster = new THREE.Raycaster()
    let down: [number, number, number] | null = null
    canvas.addEventListener('pointerdown', (event) => { down = [event.clientX, event.clientY, performance.now()] })
    canvas.addEventListener('pointerup', (event) => {
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 9 || performance.now() - down[2] > 700) return
      const box = canvas.getBoundingClientRect()
      caster.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera)
      const hit = caster.intersectObjects([...this.things.filter((thing) => thing.visible), this.ground!], true)[0]
      if (!hit) return
      let object: THREE.Object3D | null = hit.object
      while (object && !object.userData.name) object = object.parent
      const spot = this.spot(hit.point.x, hit.point.z)
      this.choose(spot)
      if (object?.userData.name === 'scarecrow') this.scare()
      this.onPick(object ? { kind: 'thing', name: object.userData.name, id: object.userData.id, spot } : { kind: 'spot', spot })
    })
  }
  /** The place a thing stands, for the buttons that do the same as a tap on it. */
  find(name: string): Spot | null {
    const thing = this.things.find((item) => item.userData.name === name)
    return thing ? this.spot(thing.position.x, thing.position.z) : null
  }

  choose(spot: { x: number; z: number } | null) {
    this.halo.visible = Boolean(spot)
    if (spot) this.halo.position.set(spot.x, this.up(spot.x, spot.z) + 0.16, spot.z)
  }

  spot(x: number, z: number): Spot {
    const step = 0.7
    const real = this.rise || 1
    const [dx, dz] = [(this.up(x + step, z) - this.up(x - step, z)) / real, (this.up(x, z + step) - this.up(x, z - step)) / real]
    const top = Math.max(...(this.plan.heights?.values ?? [0])) - this.low
    const rise = this.rise ? this.up(x, z) / this.rise : 0
    return {
      x, z, lat: this.origin.lat - z / this.origin.z, lon: this.origin.lon + x / this.origin.x, inside: inside(x, z, this.ring), rise, low: top > 0.3 && rise < top * 0.3,
      slope: this.rise ? (Math.hypot(dx, dz) / this.metresOf(step * 2)) * 100 : 0, edge: this.metresOf(edgeGap(x, z, this.ring)),
    }
  }
  /** The lowest or highest place inside the field; on level ground, the one nearest the edge. */
  extreme(high: boolean): Spot {
    let best = this.spot(this.centre.x, this.centre.y)
    const room = this.metresOf(1.9)
    for (let x = -HALF; x < HALF; x += 0.6) for (let z = -HALF; z < HALF; z += 0.6) if (inside(x, z, this.ring)) {
      const here = this.spot(x, z)
      const more = (here.rise - best.rise) * (high ? 1 : -1)
      if (here.edge > room && (more > 0.02 || (more > -0.02 && here.edge < best.edge))) best = here
    }
    return best
  }

  scare() {
    this.fright = 1
  }

  /** Water spreads from the well (or from a spot) over the field. */
  pour(from?: { x: number; z: number }) {
    const [x, z] = from ? [from.x, from.z] : this.spring ?? [this.centre.x, this.centre.y]
    const far = from ? 4.5 : HALF * 2
    const begin = performance.now()
    let last = 0
    this.moving.push(() => {
      const k = (performance.now() - begin) / (from ? 2600 : 5200)
      if (k > 1 || k - last < 0.02) return
      last = k
      this.soak(x, z, Math.max(0.5, far * k))
    })
  }

  hit(weather: Weather) {
    this.air.set(weather)
    this.plan = { ...this.plan, sky: weather }
    this.shine()
    if (weather === 'hail' || weather === 'gale') {
      const reach = weather === 'hail' ? 0.75 : 0.5
      let row = -HALF
      this.moving.push(() => {
        if (row > HALF) return
        const now = row
        row += 0.35
        this.touch((x, z) => z >= now && z < now + 0.35 && Math.sin(x * 3.1 + z * 5.7) < reach, { lean: weather === 'hail' ? 0.95 : 0.7 })
      })
    }
  }

  run(job: Job, tick: (now: JobTick) => void) {
    this.look('corner')
    this.work.start(job, tick)
  }
  stop() { this.work.stop() }
  set pace(value: number) { this.work.pace = value }
  passes(wide: number) { return this.work.lanes(wide / this.metresOf(1)).length }

  update(change: Partial<FarmPlan>) {
    const before = this.plan
    this.plan = { ...before, ...change }
    if (JSON.stringify(this.plan.plots) !== JSON.stringify(before.plots)) {
      this.sow()
      this.sheet.getContext('2d')!.clearRect(0, 0, 512, 512)
      this.paper!.needsUpdate = true
      this.work.clear()
      if (this.block) this.dig(null)
    } else if (this.plan.thirst !== before.thirst) this.beds.forEach((bed) => this.tint(bed))
    if (this.plan.layer !== before.layer) this.applyLayer()
    if (this.plan.hour !== before.hour) this.shine()
    if (this.plan.marks !== before.marks) this.mark()
    if (this.plan.flood !== before.flood) this.stand()
  }

  spin(on: boolean) {
    this.controls.autoRotate = on
  }

  picture(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/jpeg', 0.86)
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.fov = width < height ? 50 : 36
    this.camera.updateProjectionMatrix()
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop)
    if (!this.visible || document.hidden) return
    const time = (performance.now() - this.clock) / 1000
    this.wind.value = time * (this.plan.sky === 'gale' || this.plan.sky === 'storm' ? 2.4 : 1)
    this.fright *= 0.99
    this.moving.forEach((move) => move(time))
    this.air.move(time)
    this.work.move()
    const intro = Math.min(1, (performance.now() - this.born) / 1500)
    const grown = this.still ? 1 : 1 - (1 - intro) ** 3
    if (this.beds.some((bed) => bed.mesh.scale.y !== grown)) this.beds.forEach((bed) => { bed.mesh.scale.y = grown })
    if (this.halo.visible) this.halo.scale.setScalar(1 + Math.sin(time * 4) * 0.12)
    if (this.flight) {
      const k = Math.min(1, (performance.now() - this.flight.start) / (this.walking ? 520 : 1100))
      const ease = k * k * (3 - 2 * k)
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, ease)
      this.controls.target.lerpVectors(this.flight.aimFrom, this.flight.aimTo, ease)
      if (k === 1) this.flight = null
    }
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.watcher.disconnect()
    this.controls.dispose()
    this.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      mesh.geometry?.dispose()
      const material = mesh.material as THREE.MeshStandardMaterial | undefined
      material?.map?.dispose()
      material?.dispose?.()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
