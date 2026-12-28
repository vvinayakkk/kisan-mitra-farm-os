import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { box, cone, paint, type Part } from '../farm3d/shapes'
import { make } from '../world/models'

export type Spot = [number, number, number]
export interface Act { set: (state: any) => void; tick?: (time: number, step: number) => void }
export interface Maker { make: (kit: Kit) => Act; eye: Spot; aim: Spot; sky: [string, string]; ground?: string; spin?: boolean; wide?: number }

const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
/** Moves a number towards its goal at the same speed on slow and fast phones. */
export const near = (now: number, goal: number, step: number, speed = 5) => now + (goal - now) * (1 - Math.exp(-step * speed))
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const tube = (r: number, high: number, color: string, top?: string, end = r, sides = 28) => paint(new THREE.CylinderGeometry(end, r, high, sides).translate(0, high / 2, 0), color, top)
export const orb = (r: number, color: string, top?: string) => paint(new THREE.SphereGeometry(r, 26, 18), color, top)
export { box, cone, paint }

const toon = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide })

/** What a scene builds with. Everything it adds is cleaned up with it. */
export class Kit {
  readonly root = new THREE.Group()
  readonly targets: THREE.Object3D[] = []
  /** The box on the page, for scenes that change their own sky. */
  host: HTMLElement | null = null
  private bits: { mesh: THREE.Mesh; speed: THREE.Vector3; age: number }[] = []
  private textures = new Set<THREE.Texture>()

  group(at: Spot = [0, 0, 0], into: THREE.Object3D = this.root): THREE.Group {
    const made = new THREE.Group()
    made.position.set(...at)
    into.add(made)
    return made
  }

  add(shape: Part, at: Spot = [0, 0, 0], into: THREE.Object3D = this.root, material: THREE.Material = toon): THREE.Mesh {
    const made = new THREE.Mesh(shape, material)
    made.position.set(...at)
    made.castShadow = made.receiveShadow = true
    into.add(made)
    return made
  }

  /** A ready model from the app's own set, `size` units tall. */
  model(name: string, at: Spot = [0, 0, 0], size = 1, into: THREE.Object3D = this.root, share?: number): THREE.Mesh {
    const made = this.add(make(name, share), at, into)
    made.scale.setScalar(size)
    return made
  }

  plain(color: string, more: THREE.MeshStandardMaterialParameters = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...more })
  }

  shape(geometry: THREE.BufferGeometry, material: THREE.Material, at: Spot = [0, 0, 0], into: THREE.Object3D = this.root): THREE.Mesh {
    return this.add(geometry, at, into, material)
  }

  /** Marks a thing the farmer can touch. */
  touch(object: THREE.Object3D, id: string) {
    object.userData.id = id
    this.targets.push(object)
    return object
  }

  draw(wide: number, high: number, paintIt: (brush: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high })
    paintIt(canvas.getContext('2d')!)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    this.textures.add(texture)
    return texture
  }

  /** Words that always face the farmer. */
  words(text: string, at: Spot, high = 0.3, into: THREE.Object3D = this.root, look: { ink?: string; back?: string } = {}): THREE.Sprite {
    const made = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    made.renderOrder = 9
    made.position.set(...at)
    into.add(made)
    this.write(made, text, high, look)
    return made
  }

  write(sprite: THREE.Sprite, text: string, high = 0.3, { ink = '#222822', back = '#ffffff' }: { ink?: string; back?: string } = {}) {
    const mark = `${text}|${ink}|${back}|${high}`
    if (sprite.userData.mark === mark) return
    sprite.userData.mark = mark
    const font = '600 46px Poppins, "Noto Sans", sans-serif'
    const ruler = document.createElement('canvas').getContext('2d')!
    ruler.font = font
    const wide = Math.ceil(ruler.measureText(text).width) + 56
    const old = sprite.material.map
    sprite.material.map = this.draw(wide, 84, (brush) => {
      if (back) { brush.fillStyle = back; brush.beginPath(); brush.roundRect(2, 2, wide - 4, 80, 40); brush.fill() }
      Object.assign(brush, { fillStyle: ink, font, textAlign: 'center', textBaseline: 'middle' })
      brush.fillText(text, wide / 2, 45)
    })
    sprite.material.needsUpdate = true
    sprite.scale.set((high * wide) / 84, high, 1)
    sprite.visible = Boolean(text)
    if (old) { this.textures.delete(old); old.dispose() }
  }

  burst(at: Spot, colors: string[], count = 26, power = 3) {
    if (calm) return
    for (let i = 0; i < count; i += 1) {
      const mesh = this.shape(new THREE.BoxGeometry(0.07, 0.07, 0.02), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }), at)
      mesh.castShadow = false
      const turn = Math.random() * Math.PI * 2
      this.bits.push({ mesh, age: 0, speed: new THREE.Vector3(Math.cos(turn) * power * Math.random() * 0.6, power * (0.6 + Math.random() * 0.6), Math.sin(turn) * power * Math.random() * 0.6) })
    }
  }

  tick(step: number) {
    this.bits = this.bits.filter((bit) => {
      bit.age += step
      bit.speed.y -= 6 * step
      bit.mesh.position.addScaledVector(bit.speed, step)
      bit.mesh.rotation.x += step * 7
      bit.mesh.rotation.y += step * 5
      if (bit.age < 1.8) return true
      this.drop(bit.mesh)
      return false
    })
  }

  drop(object: THREE.Object3D) {
    object.removeFromParent()
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      if (node.material !== toon) (node.material as THREE.Material).dispose()
    })
  }

  empty(group: THREE.Object3D) { [...group.children].forEach((child) => this.drop(child)) }

  dispose() {
    this.drop(this.root)
    this.textures.forEach((texture) => texture.dispose())
  }
}

export class LifeStage {
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80)
  readonly renderer: THREE.WebGLRenderer
  private controls: OrbitControls
  private kit = new Kit()
  private act: Act
  private frame = 0
  private last = 0
  private slow = 0
  private began = performance.now()
  private seen = true
  private size: ResizeObserver
  private view: IntersectionObserver
  onPick: (id: string) => void = () => undefined
  /** Runs after each picture, for the film. */
  onDrawn: () => void = () => undefined

  constructor(private host: HTMLElement, private maker: Maker, state: unknown) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.18
    host.appendChild(this.renderer.domElement)
    host.style.background = `linear-gradient(${maker.sky[0]}, ${maker.sky[1]})`
    const sun = new THREE.DirectionalLight('#fff1d6', 2.7)
    sun.position.set(-4, 8, 5)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.radius = 6
    sun.shadow.normalBias = 0.04
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 })
    const back = new THREE.DirectionalLight('#dbe9ff', 0.8)
    back.position.set(5, 3, -4)
    this.scene.add(sun, back, new THREE.HemisphereLight('#ffffff', '#d9cfb4', 1.7), this.kit.root)
    if (maker.ground) {
      const floor = this.kit.shape(new THREE.CylinderGeometry(3.6, 3.3, 0.36, 60), this.kit.plain(maker.ground, { roughness: 0.95 }), [0, -0.18, 0])
      floor.castShadow = false
    }
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(...maker.aim)
    Object.assign(this.controls, { enableDamping: true, enablePan: false, enableZoom: false, minPolarAngle: 0.35, maxPolarAngle: 1.5, autoRotate: Boolean(maker.spin) && !calm, autoRotateSpeed: 0.8 })
    // The page still scrolls when the finger moves up or down over the picture.
    this.renderer.domElement.style.touchAction = 'pan-y'
    this.kit.host = host
    this.act = maker.make(this.kit)
    this.act.set(state)
    this.size = new ResizeObserver(() => this.fit())
    this.size.observe(host)
    this.view = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting })
    this.view.observe(host)
    this.fit()
    let from = { x: 0, y: 0 }
    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', (event) => { from = { x: event.clientX, y: event.clientY } })
    canvas.addEventListener('pointerup', (event) => { if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < 9) this.pick(event) })
    this.frame = requestAnimationFrame(this.draw)
  }

  set(state: unknown) { this.act.set(state) }

  private fit() {
    const { clientWidth: wide, clientHeight: high } = this.host
    if (!wide || !high) return
    this.renderer.setSize(wide, high)
    this.camera.aspect = wide / high
    const wanted = this.maker.wide ?? 1.15
    const pull = this.camera.aspect < wanted ? wanted / this.camera.aspect : 1
    const { eye, aim } = this.maker
    this.camera.position.set(aim[0] + (eye[0] - aim[0]) * pull, aim[1] + (eye[1] - aim[1]) * pull, aim[2] + (eye[2] - aim[2]) * pull)
    this.camera.updateProjectionMatrix()
    this.controls.update()
  }

  private pick(event: PointerEvent) {
    const frame = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((event.clientX - frame.left) / frame.width) * 2 - 1, 1 - ((event.clientY - frame.top) / frame.height) * 2), this.camera)
    let hit: THREE.Object3D | null = ray.intersectObjects(this.kit.targets, true)[0]?.object ?? null
    while (hit && !hit.userData.id) hit = hit.parent
    if (hit) this.onPick(hit.userData.id as string)
  }

  private draw = (now: number) => {
    this.frame = requestAnimationFrame(this.draw)
    const step = Math.min(0.06, (now - this.last) / 1000)
    this.slow = now - this.last > 40 ? this.slow + 1 : Math.max(0, this.slow - 1)
    this.last = now
    if (!this.seen) return
    if (this.slow > 30 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(1); this.renderer.shadowMap.enabled = false; this.slow = 0 }
    this.act.tick?.(calm ? 1 : (now - this.began) / 1000, step)
    this.kit.tick(step)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.onDrawn()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.size.disconnect()
    this.view.disconnect()
    this.controls.dispose()
    this.kit.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
