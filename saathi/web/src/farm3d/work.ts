import * as THREE from 'three'
import { make } from '../world/models'
import * as props from './props'
import { HALF, inside, type FarmScene } from './scene'

export type JobKind = 'plough' | 'level' | 'sow' | 'spray' | 'harvest' | 'carry' | 'drone' | 'fertilise'
export interface Job { kind: JobKind; /** Working width in metres. */ wide: number }
export interface JobTick { share: number; pass: number; passes: number; done: boolean }
type Leg = { a: THREE.Vector2; b: THREE.Vector2; working: boolean; pass: number }
const SOIL: Record<JobKind, string | null> = { plough: 'rgba(58,34,20,.72)', level: 'rgba(196,158,112,.6)', sow: 'rgba(92,60,36,.55)', spray: null, harvest: 'rgba(214,178,96,.55)', carry: null, drone: null, fertilise: 'rgba(238,236,226,.34)' }

/** The tractor (or drone): idles round the field, and works it row by row when given a job. */
export class Work {
  private body = new THREE.Group()
  private wheels: THREE.Mesh[] = []
  private kit: THREE.Mesh | null = null
  private drone: THREE.Mesh
  private legs: Leg[] = []
  private leg = 0
  private along = 0
  private job: Job | null = null
  private tick: (now: JobTick) => void = () => undefined
  private left = new THREE.Group()
  private mist: THREE.Points
  private round: THREE.CatmullRomCurve3
  private last = performance.now()
  private idle = 0
  pace = 1

  constructor(private farm: FarmScene) {
    const { body, big, small } = props.tractor()
    const add = (part: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(part, farm.material)
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      this.body.add(mesh)
      return mesh
    }
    add(body, 0, 0, 0)
    this.wheels = [add(big, -0.36, 0.42, 0.42), add(big, -0.36, 0.42, -0.42), add(small, 0.7, 0.25, 0.32), add(small, 0.7, 0.25, -0.32)]
    this.drone = new THREE.Mesh(make('drone'), farm.material)
    this.drone.scale.setScalar(1.8)
    this.drone.castShadow = true
    this.drone.visible = false
    const spray = new THREE.BufferGeometry()
    spray.setAttribute('position', new THREE.BufferAttribute(new Float32Array(300 * 3), 3))
    this.mist = new THREE.Points(spray, new THREE.PointsMaterial({ color: '#E9F6FF', size: 0.09, transparent: true, opacity: 0.8 }))
    this.mist.frustumCulled = false
    this.mist.visible = false
    farm.scene.add(this.body, this.drone, this.left, this.mist)
    farm.tag('tractor', this.body)
    const track = farm.ring.map((p) => {
      const out = p.clone().sub(farm.centre)
      return farm.centre.clone().add(out.setLength(out.length() + 1.35)).clampScalar(-HALF + 1, HALF - 1)
    }).map((p) => new THREE.Vector3(p.x, 0, p.y))
    this.round = new THREE.CatmullRomCurve3(track, true, 'catmullrom', 0.25)
  }

  /** Straight passes across the field, one working width apart; `wide` is in scene units. */
  lanes(wide: number): [THREE.Vector2, THREE.Vector2][] {
    const rows: [THREE.Vector2, THREE.Vector2][] = []
    const zs = this.farm.ring.map((p) => p.y)
    for (let z = Math.min(...zs) + wide / 2; z < Math.max(...zs); z += wide) {
      const hits: number[] = []
      for (let x = -HALF; x < HALF; x += 0.2) if (inside(x, z, this.farm.ring)) hits.push(x)
      if (hits.length > 2) rows.push([new THREE.Vector2(hits[0] + 0.3, z), new THREE.Vector2(hits[hits.length - 1] - 0.3, z)])
    }
    return rows
  }

  start(job: Job, tick: (now: JobTick) => void) {
    this.clear()
    this.job = job
    this.tick = tick
    const shown = Math.min(3.4, Math.max(1.05, job.wide / this.farm.metresOf(1)))
    this.legs = []
    this.lanes(shown).forEach(([a, b], i) => {
      const [from, to] = i % 2 ? [b, a] : [a, b]
      const before = this.legs[this.legs.length - 1]
      if (before) this.legs.push({ a: before.b, b: from, working: false, pass: i })
      this.legs.push({ a: from, b: to, working: true, pass: i + 1 })
    })
    this.leg = 0
    this.along = 0
    const flying = job.kind === 'drone'
    this.drone.visible = flying
    if (!flying) {
      this.kit = new THREE.Mesh(props.tool(job.kind === 'fertilise' ? 'sow' : job.kind), this.farm.material)
      this.kit.castShadow = true
      this.body.add(this.kit)
    }
    this.mist.visible = flying || job.kind === 'spray'
    if (job.kind === 'plough' || job.kind === 'sow' || job.kind === 'level') this.farm.touch(() => true, { keep: job.kind === 'plough' ? 1 : 0 })
  }

  stop() {
    this.job = null
    this.mist.visible = false
    this.drone.visible = false
    if (this.kit) {
      this.body.remove(this.kit)
      this.kit.geometry.dispose()
      this.kit = null
    }
  }
  clear() {
    this.stop()
    this.left.traverse((node) => (node as THREE.Mesh).geometry?.dispose())
    this.left.clear()
  }

  move() {
    const now = performance.now()
    const passed = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    if (this.job) this.drive(passed)
    if (this.job && this.job.kind !== 'drone') return
    this.idle += passed * 0.85
    const length = this.round.getLength()
    const share = (this.idle / length) % 1
    const [here, ahead] = [this.round.getPointAt(share), this.round.getPointAt((share + 0.01) % 1)]
    this.stand(this.body, here.x, here.z, Math.atan2(-(ahead.z - here.z), ahead.x - here.x), passed * 0.85)
  }

  private stand(object: THREE.Object3D, x: number, z: number, turn: number, moved: number, lift = 0.02) {
    object.position.set(x, this.farm.up(x, z) + lift, z)
    const gap = ((turn - object.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    object.rotation.y += gap * 0.18
    if (object === this.body) this.wheels.forEach((wheel, i) => { wheel.rotation.z -= moved / (i < 2 ? 0.42 : 0.25) })
  }

  private drive(passed: number) {
    const job = this.job!
    const leg = this.legs[this.leg]
    if (!leg) return
    const long = Math.max(0.01, leg.a.distanceTo(leg.b))
    const speed = (leg.working ? 5.4 : 4) * this.pace
    const step = passed * speed
    this.along += step
    const k = Math.min(1, this.along / long)
    const at = leg.a.clone().lerp(leg.b, k)
    const turn = Math.atan2(-(leg.b.y - leg.a.y), leg.b.x - leg.a.x)
    const flying = job.kind === 'drone'
    this.stand(flying ? this.drone : this.body, at.x, at.y, turn, step, flying ? 3 + Math.sin(performance.now() / 300) * 0.1 : 0.05)
    const passes = this.legs[this.legs.length - 1].pass
    if (leg.working) this.leave(job, at, step + 0.3)
    if (this.mist.visible) this.puff(at, turn, flying)
    const share = (this.leg + k) / this.legs.length
    const done = k === 1 && this.leg === this.legs.length - 1
    this.tick({ share: done ? 1 : share, pass: leg.pass, passes, done })
    if (done) this.stop()
    else if (k === 1) { this.leg += 1; this.along = 0 }
  }

  /** What the machine leaves behind it. */
  private leave(job: Job, at: THREE.Vector2, long: number) {
    const lanes = this.legs.filter((leg) => leg.working)
    const wide = lanes.length > 1 ? Math.abs(lanes[1].a.y - lanes[0].a.y) : 2
    const soil = SOIL[job.kind]
    if (soil) this.farm.brush(at.x, at.y, wide * 0.94, soil.replace(/[\d.]+\)$/, (alpha) => `${Number(alpha.slice(0, -1)) * 0.4})`), long)
    const near = (x: number, z: number) => Math.abs(z - at.y) <= wide / 2 && Math.abs(x - at.x) < long
    if (job.kind === 'plough' || job.kind === 'harvest') this.farm.touch(near, { keep: 0 })
    if (job.kind === 'sow') this.farm.touch(near, { keep: 0.34 })
    if (job.kind === 'harvest' && Math.random() < 0.012 * this.pace) {
      const bale = this.farm.put(props.bale(), at.x, at.y, 1, Math.random() * 6, 0.04, this.left)
      bale.receiveShadow = true
    }
  }

  private puff(at: THREE.Vector2, turn: number, flying: boolean) {
    const place = this.mist.geometry.getAttribute('position') as THREE.BufferAttribute
    const ground = this.farm.up(at.x, at.y)
    for (let i = 0; i < place.count; i += 1) {
      const [back, side, high] = [Math.random() * (flying ? 0.5 : 1) + (flying ? -0.2 : 1.2), (Math.random() - 0.5) * (flying ? 2.6 : 3.7), Math.random()]
      place.setXYZ(i, at.x - Math.cos(turn) * back + Math.sin(turn) * side, ground + high * (flying ? 2.9 : 0.75), at.y + Math.sin(turn) * back + Math.cos(turn) * side)
    }
    place.needsUpdate = true
  }
}
