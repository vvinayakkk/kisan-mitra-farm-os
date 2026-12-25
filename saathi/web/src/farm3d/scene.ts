import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { HeightGrid, Point } from '../lib/types'
import { GAP, height as plantHeight, plant } from './plants'
import * as props from './props'
import { dice, type Part } from './shapes'

export interface FarmPlan {
  points: Point[]
  heights?: HeightGrid | null
  crop?: { id: string; model: string; color: string } | null
  share: number
  sky?: string
  hour?: number
  soil?: string
  layer?: 'farm' | 'height' | 'photo'
}
const SIZE = 22
const HALF = 17
const TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile'
const SOILS: Record<string, string> = { clay: '#5A4334', clay_loam: '#6F513A', sandy_clay_loam: '#8A6343', loam: '#7B5A3F', sandy_loam: '#9C7650', sandy: '#C2A071' }

const inside = (x: number, z: number, ring: THREE.Vector2[]) => {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [a, b] = [ring[i], ring[j]]
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}
const edgeGap = (x: number, z: number, ring: THREE.Vector2[]) => ring.reduce((best, a, i) => {
  const b = ring[(i + 1) % ring.length]
  const [dx, dz] = [b.x - a.x, b.y - a.y]
  const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1)))
  return Math.min(best, Math.hypot(x - a.x - dx * k, z - a.y - dz * k))
}, Infinity)

export class FarmScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 260)
  private controls: OrbitControls
  private clock = performance.now()
  private wind = { value: 0 }
  private material: THREE.MeshStandardMaterial
  private swaying: THREE.MeshStandardMaterial
  private crops: THREE.InstancedMesh | null = null
  private spots: { x: number; z: number; turn: number; size: number }[] = []
  private ring: THREE.Vector2[] = []
  private moving: ((time: number) => void)[] = []
  private frame = 0
  private plan: FarmPlan
  private meters = 1
  private origin = { lat: 0, lon: 0, x: 1, z: 1 }
  private ground: THREE.Mesh | null = null
  private photo: THREE.Texture | null = null
  private heat: THREE.Texture | null = null
  private bed: THREE.Mesh | null = null
  private low = 0
  private rise = 0
  private observer: ResizeObserver
  private visible = true
  private watcher: IntersectionObserver
  private born = performance.now()
  onReady: () => void = () => undefined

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
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 7, maxDistance: 62, maxPolarAngle: 1.42, minPolarAngle: 0.15, enablePan: false, autoRotate: !still, autoRotateSpeed: 0.55 })
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false })
    this.renderer.domElement.style.touchAction = 'none'
    this.measure()
    this.build()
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
  private up(x: number, z: number): number {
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

  private put(part: Part, x: number, z: number, scale = 1, turn = 0, lift = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(part, this.material)
    mesh.position.set(x, this.up(x, z) + lift, z)
    mesh.scale.setScalar(scale)
    mesh.rotation.y = turn
    mesh.castShadow = mesh.receiveShadow = true
    this.scene.add(mesh)
    return mesh
  }

  private build() {
    this.light()
    this.land()
    this.field()
    this.surroundings()
    this.sow()
    this.weather()
    const radius = this.ring.reduce((far, p) => Math.max(far, p.length()), 6)
    this.camera.position.set(radius * 1.25, radius * 1.65, radius * 2.35)
    this.controls.target.set(0, 0.6, 0)
  }

  private light() {
    const hour = this.plan.hour ?? 10
    const night = hour < 5.6 || hour > 19
    const low = Math.min(1, Math.max(0, Math.sin(((hour - 5.8) / 13) * Math.PI)))
    const dull = ['cloudy', 'fog', 'rain', 'heavy_rain', 'storm', 'drizzle'].includes(this.plan.sky ?? '')
    const warm = new THREE.Color('#FFB066').lerp(new THREE.Color('#FFF6E2'), Math.min(1, low * 1.6))
    const sun = new THREE.DirectionalLight(night ? '#C3D4FA' : warm, night ? 3 : dull ? 1.7 : 2.9)
    const angle = ((hour - 6) / 12) * Math.PI
    sun.position.set(Math.cos(night ? 1 : angle) * 26, 9 + (night ? 18 : low * 22), 13)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -HALF - 3, right: HALF + 3, top: HALF + 3, bottom: -HALF - 3, near: 1, far: 90 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.04
    this.scene.add(sun, new THREE.HemisphereLight(night ? '#B4C6EE' : '#DCEBFF', '#7E8F5B', night ? 2.9 : dull ? 1.5 : 1.25))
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
      const color = colors[Math.floor(step)].clone().lerp(colors[Math.floor(step) + 1], step % 1)
      if (Math.abs((share * 9) % 1) < 0.09) color.multiplyScalar(0.78)
      pen.fillStyle = `#${color.getHexString()}`
      pen.fillRect(x, y, 1, 1)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  private applyLayer() {
    const layer = this.plan.layer ?? 'farm'
    const cover = this.ground!.material as THREE.MeshStandardMaterial
    if (layer === 'height') this.heat ??= this.heights()
    cover.map = layer === 'height' ? this.heat : this.photo
    cover.color.set(cover.map ? '#FFFFFF' : '#8FAF63')
    cover.needsUpdate = true
    if (this.bed) this.bed.visible = layer === 'farm'
    if (this.crops) this.crops.visible = layer === 'farm'
  }

  private field() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const pen = canvas.getContext('2d')!
    const base = new THREE.Color(SOILS[this.plan.soil ?? ''] ?? '#7B5A3F')
    const wet = this.plan.crop?.model === 'paddy' && this.plan.share < 0.8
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
    const row = GAP[this.plan.crop?.model ?? 'cereal'][0]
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

  private many(part: Part, spots: { x: number; z: number; turn: number; size: number }[], material: THREE.Material, lift = 0): THREE.InstancedMesh {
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
    if (this.crops) {
      this.scene.remove(this.crops)
      this.crops.geometry.dispose()
      this.crops = null
    }
    const crop = this.plan.crop
    if (!crop) return
    const [wide, close] = GAP[crop.model] ?? GAP.bush
    const random = dice(11)
    this.spots = []
    for (let z = -HALF; z < HALF; z += wide) for (let x = -HALF; x < HALF; x += close) {
      const [px, pz] = [x + (random() - 0.5) * close * 0.3, z + (random() - 0.5) * wide * 0.12]
      if (inside(px, pz, this.ring) && edgeGap(px, pz, this.ring) > 0.42) this.spots.push({ x: px, z: pz, turn: random() * 6.3, size: 0.84 + random() * 0.3 })
    }
    const size = plantHeight(crop.model, this.plan.share) * (['tree', 'palm'].includes(crop.model) ? 1.15 : 0.92)
    this.crops = this.many(plant(crop.model, crop.id, this.plan.share, crop.color), this.spots.map((s) => ({ ...s, size: s.size * size })), this.swaying, 0.06)
    const tint = new THREE.Color()
    this.spots.forEach((_, i) => this.crops!.setColorAt(i, tint.setHSL(0, 0, 0.86 + random() * 0.16)))
    this.crops.visible = (this.plan.layer ?? 'farm') === 'farm'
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
      this.put(props.house(), ...home, 1.35, Math.atan2(-home[0], -home[1]))
      const stack = find(1.1, 5)
      if (stack) this.put(props.hay(), ...stack, 1.05)
    }
    const spring = find(1, 3.5)
    if (spring) this.put(props.well(), ...spring, 1.15, 0.4)
    for (let i = 0; i < 3; i += 1) {
      const spot = find(0.8, 5)
      if (!spot) continue
      const animal = this.put(props.cow(i === 1 ? '#8A5A3C' : '#F4EFE6', i === 1 ? '#5D3A26' : '#9C6B45'), ...spot, 1, random() * 6)
      const phase = random() * 6
      this.moving.push((time) => { animal.rotation.x = Math.sin(time * 0.9 + phase) * 0.025 })
    }
    for (let i = 0; i < 17; i += 1) {
      const spot = find(1.1)
      if (spot) this.put(i % 6 === 5 ? props.coconut() : props.tree(i), ...spot, 0.85 + random() * 0.55, random() * 6)
    }
    const spots = (count: number, gap: number, low: number, high: number) => Array.from({ length: count }, () => ({ x: (random() * 2 - 1) * (HALF - 0.4), z: (random() * 2 - 1) * (HALF - 0.4), turn: random() * 6, size: low + random() * (high - low) })).filter((s) => !inside(s.x, s.z, this.ring) && edgeGap(s.x, s.z, this.ring) > gap)
    this.many(props.tuft(), spots(460, 0.25, 0.7, 1.7), this.swaying)
    this.many(props.rock(), spots(26, 0.5, 0.4, 1.2), this.material)
    const centre = this.ring.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(this.ring.length)
    if (inside(centre.x, centre.y, this.ring)) this.put(props.scarecrow(), centre.x, centre.y, 1.25, 0.5)
    this.drive()
    const flock = Array.from({ length: 5 }, (_, i) => {
      const mesh = new THREE.Mesh(props.bird(), this.material)
      this.scene.add(mesh)
      return { mesh, i }
    })
    this.moving.push((time) => flock.forEach(({ mesh, i }) => {
      const turn = time * 0.16 + i * 0.13
      mesh.position.set(Math.cos(turn) * (11 + (i % 2)), 8.4 + Math.sin(time + i) * 0.3 + i * 0.12, Math.sin(turn) * (11 + (i % 2)))
      mesh.rotation.y = -turn
      mesh.scale.y = Math.sin(time * 9 + i) * 1.4
    }))
  }

  private drive() {
    const centre = this.ring.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(this.ring.length)
    const track = this.ring.map((p) => {
      const out = p.clone().sub(centre)
      return centre.clone().add(out.setLength(out.length() + 1.35)).clampScalar(-HALF + 1, HALF - 1)
    }).map((p) => new THREE.Vector3(p.x, 0, p.y))
    const path = new THREE.CatmullRomCurve3(track, true, 'catmullrom', 0.25)
    const { body, big, small } = props.tractor()
    const group = new THREE.Group()
    const add = (part: Part, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(part, this.material)
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      group.add(mesh)
      return mesh
    }
    add(body, 0, 0, 0)
    const wheels = [add(big, -0.36, 0.42, 0.42), add(big, -0.36, 0.42, -0.42), add(small, 0.7, 0.25, 0.32), add(small, 0.7, 0.25, -0.32)]
    this.scene.add(group)
    const length = path.getLength()
    this.moving.push((time) => {
      const share = ((time * 0.85) / length) % 1
      const p = path.getPointAt(share)
      const ahead = path.getPointAt((share + 0.01) % 1)
      group.position.set(p.x, this.up(p.x, p.z) + 0.02, p.z)
      group.rotation.y = Math.atan2(-(ahead.z - p.z), ahead.x - p.x)
      wheels.forEach((wheel, i) => { wheel.rotation.z = -time * (i < 2 ? 2 : 3.4) })
    })
  }

  private weather() {
    const sky = this.plan.sky ?? 'clear'
    const count = sky === 'clear' ? 3 : 7
    const random = dice(5)
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(props.cloud(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.9, color: sky.includes('rain') || sky === 'storm' ? '#B8C2CB' : '#FFFFFF' }))
      const [x, z, speed] = [random() * 40 - 20, random() * 30 - 18, 0.25 + random() * 0.3]
      mesh.position.set(x, 9.4 + random() * 2.4, z)
      mesh.scale.setScalar(0.8 + random() * 0.8)
      this.scene.add(mesh)
      this.moving.push((time) => { mesh.position.x = ((x + time * speed + 22) % 44) - 22 })
    }
    if (!['rain', 'heavy_rain', 'storm', 'drizzle'].includes(sky)) return
    const drops = sky === 'drizzle' ? 350 : 1100
    const place = new Float32Array(drops * 6)
    for (let i = 0; i < drops; i += 1) {
      const [x, y, z] = [(random() * 2 - 1) * HALF, random() * 11, (random() * 2 - 1) * HALF]
      place.set([x, y, z, x - 0.05, y - 0.36, z], i * 6)
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.BufferAttribute(place, 3))
    const rain = new THREE.LineSegments(shape, new THREE.LineBasicMaterial({ color: '#BFD6E6', transparent: true, opacity: 0.6 }))
    this.scene.add(rain)
    this.moving.push(() => {
      for (let i = 0; i < drops; i += 1) {
        const fall = place[i * 6 + 1] < 0 ? -11 : 0.24
        place[i * 6 + 1] -= fall
        place[i * 6 + 4] -= fall
      }
      shape.getAttribute('position').needsUpdate = true
    })
  }

  update(change: Partial<FarmPlan>) {
    const before = this.plan
    this.plan = { ...before, ...change }
    if (change.crop?.id !== before.crop?.id || change.share !== before.share) this.sow()
    if (this.plan.layer !== before.layer) this.applyLayer()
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
    this.wind.value = time
    this.moving.forEach((move) => move(time))
    const intro = Math.min(1, (performance.now() - this.born) / 1500)
    if (this.crops && intro < 1.0001 && !this.still) this.crops.scale.y = 1 - (1 - intro) ** 3
    if (intro >= 1 && this.crops) this.crops.scale.y = 1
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
