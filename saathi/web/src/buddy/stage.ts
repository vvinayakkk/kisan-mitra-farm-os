import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Friend } from '../components/friends'
import { Buddy } from './buddy'
import { PLAYS, type PlayId } from './plays'
import { sound } from './sounds'

const AIM = new THREE.Vector3(0, 1.2, 0)

export class Stage {
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60)
  private renderer: THREE.WebGLRenderer
  private controls: OrbitControls
  private upright = new THREE.Group()
  private shadow: THREE.Mesh
  private buddy: Buddy | null = null
  private pose: (t: number) => void = () => undefined
  private play: PlayId = 'wave'
  private began = 0
  private last = 0
  private slow = 0
  private before = 0
  private poked = -9
  private frame = 0
  private watcher: ResizeObserver
  loud = true
  /** Called after a tap on the character. */
  onPoke: () => void = () => undefined

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    host.appendChild(this.renderer.domElement)
    const key = new THREE.DirectionalLight('#fff3e0', 2.1)
    key.position.set(-3.2, 4.8, 4.4)
    const fill = new THREE.DirectionalLight('#e6f0ff', 0.55)
    fill.position.set(4, 2.2, 3)
    const rim = new THREE.DirectionalLight('#ffeed6', 1.1)
    rim.position.set(1, 4, -4)
    this.scene.add(key, fill, rim, new THREE.HemisphereLight('#ffffff', '#f4efe2', 2.1), this.upright)
    this.upright.rotation.x = -Math.PI / 2
    this.shadow = this.floor()
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minPolarAngle: 0.5, maxPolarAngle: 1.62, minDistance: 4.5, maxDistance: 14 })
    this.controls.target.copy(AIM)
    this.watcher = new ResizeObserver(() => this.resize())
    this.watcher.observe(host)
    this.resize()
    this.face()
    let from = { x: 0, y: 0 }
    this.renderer.domElement.addEventListener('pointerdown', (event) => { from = { x: event.clientX, y: event.clientY } })
    this.renderer.domElement.addEventListener('pointerup', (event) => { if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8) this.tap(event) })
    this.frame = requestAnimationFrame(this.draw)
  }

  private floor(): THREE.Mesh {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const brush = canvas.getContext('2d')!
    const fade = brush.createRadialGradient(64, 64, 6, 64, 64, 62)
    fade.addColorStop(0, 'rgba(54,83,51,0.34)')
    fade.addColorStop(1, 'rgba(54,83,51,0)')
    brush.fillStyle = fade
    brush.fillRect(0, 0, 128, 128)
    const made = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }))
    this.upright.add(made)
    return made
  }

  private resize() {
    const { clientWidth: wide, clientHeight: high } = this.host
    if (!wide || !high) return
    this.renderer.setSize(wide, high)
    this.camera.aspect = wide / high
    this.camera.fov = wide / high >= 1 ? 26 : 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(13)) / (wide / high)))
    this.camera.updateProjectionMatrix()
  }

  /** Looks at the character from the front again. */
  face() {
    this.camera.position.set(0, 1.75, 8)
    this.controls.update()
  }

  show(who: Friend, scarf: boolean) {
    if (this.buddy?.who !== who) {
      if (this.buddy) {
        this.upright.remove(this.buddy.root, this.buddy.around)
        this.buddy.dispose()
      }
      this.buddy = new Buddy(who)
      this.upright.add(this.buddy.root, this.buddy.around)
      this.start(this.play)
    }
    this.buddy.wear(scarf)
  }

  start(play: PlayId) {
    this.play = play
    if (!this.buddy) return
    this.buddy.held.clear()
    this.buddy.around.clear()
    this.pose = PLAYS[play].make(this.buddy)
    this.began = performance.now()
    this.last = 0
  }

  private tap(event: PointerEvent) {
    if (!this.buddy) return
    const box = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera)
    if (!ray.ray.intersectsSphere(new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 1.05))) return
    this.poked = performance.now()
    if (this.loud) sound('giggle')
    this.onPoke()
  }

  private draw = (now: number) => {
    this.frame = requestAnimationFrame(this.draw)
    // A phone that cannot keep up draws fewer dots instead of stuttering.
    this.slow = now - this.before > 34 ? this.slow + 1 : Math.max(0, this.slow - 1)
    this.before = now
    if (this.slow > 30 && this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1)
      this.slow = 0
    }
    this.controls.update()
    if (this.buddy) {
      const { length = 2.5, beats } = PLAYS[this.play]
      const age = Math.max(0, now - this.began) / 1000 / length
      const t = age % 1
      this.buddy.rest(t)
      this.pose(t)
      // The sound plays for two rounds, so a long look stays quiet.
      if (this.loud && age < 2) for (const [at, name] of beats) for (const round of [0, 1]) if (at + round >= this.last && at + round < age) sound(name)
      this.last = Math.max(age, 0.0001)
      const since = (now - this.poked) / 1000
      if (since < 0.5) {
        const push = Math.sin(since * 26) * 0.13 * (1 - since * 2)
        this.buddy.root.scale.multiply(new THREE.Vector3(1 + push, 1 + push, 1 - push))
        this.buddy.face({ happy: true, mouth: 0.8 })
      }
      const up = Math.max(0, this.buddy.root.position.z)
      this.shadow.position.set(this.buddy.root.position.x, this.buddy.root.position.y, 0.01)
      this.shadow.scale.setScalar(1 / (1 + up * 0.8))
    }
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.watcher.disconnect()
    this.controls.dispose()
    this.buddy?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
