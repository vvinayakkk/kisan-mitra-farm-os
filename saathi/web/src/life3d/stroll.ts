import * as THREE from 'three'
import { bird, coconut, hay, house, scarecrow, tree, well } from '../farm3d/props'
import { merge, type Part } from '../farm3d/shapes'
import { make } from '../world/models'
import { box, clamp, cone, near, orb, paint, tube, type Kit, type Maker } from './stage'

/** How far the field reaches ahead, how many plants stand in a row, and the rows beside the path. */
const [DEEP, EACH] = [30, 26]
const ROWS = [-5.6, -4.3, -3, -1.75, 1.75, 3, 4.3, 5.6]
const [GAP, BEHIND] = [DEEP / EACH, 5]
const TONE: Record<string, string> = { good: '#52734d', note: '#6fa9d6', dry: '#d9962b', wet: '#4b8fc4', weed: '#7d9a3a', broken: '#8a6a4a', pest: '#b4513f', sick: '#d1a62a' }

/** The land falls away in the distance like a real horizon. */
const bend = <T extends THREE.Material>(material: T): T => {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 landed = modelMatrix * mvPosition;
      float far = min(0.0, landed.z);
      landed.y -= far * far * 0.0065;
      mvPosition = viewMatrix * landed;
      gl_Position = projectionMatrix * mvPosition;`)
  }
  return material
}

interface Limb { top: THREE.Group; low: THREE.Group }
interface Walker { root: THREE.Group; body: THREE.Group; head: THREE.Group; legs: Limb[]; arms: Limb[] }

const capsule = (r: number, long: number, color: string, top?: string) => paint(new THREE.CapsuleGeometry(r, long, 6, 14).translate(0, -long / 2, 0), color, top)

/** A farmer with knees and elbows, seen mostly from the back. */
function walker(kit: Kit): Walker {
  const root = kit.group()
  const body = kit.group([0, 0.78, 0], root)
  const [shirt, light, skin, cloth] = ['#e9e4d6', '#ffffff', '#a9744c', '#e2843b']
  kit.add(merge([
    paint(new THREE.CapsuleGeometry(0.2, 0.34, 8, 20).scale(1, 1, 0.72).translate(0, 0.3, 0), shirt, light),
    paint(new THREE.CylinderGeometry(0.2, 0.27, 0.3, 20).scale(1, 1, 0.78).translate(0, -0.02, 0), shirt, light),
    paint(new THREE.TorusGeometry(0.2, 0.035, 8, 24).rotateX(Math.PI / 2).rotateZ(0.5).scale(1, 1.5, 0.85).translate(0, 0.44, 0), '#b4513f', '#d8705c'),
  ]), [0, 0, 0], body)
  const head = kit.group([0, 0.7, 0], body)
  kit.add(merge([
    orb(0.15, skin, '#bd8558').translate(0, 0.08, 0), paint(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 12).translate(0, -0.06, 0), skin),
    paint(new THREE.SphereGeometry(0.175, 22, 14, 0, Math.PI * 2, 0, 1.75).scale(1, 0.82, 1).translate(0, 0.13, 0), cloth, '#f6b062'),
    paint(new THREE.TorusGeometry(0.155, 0.04, 8, 26).rotateX(1.35).translate(0, 0.14, 0), '#d06f29', '#f4a85c'),
    paint(new THREE.CapsuleGeometry(0.035, 0.16, 4, 8).rotateX(0.35).translate(0.03, 0.02, -0.17), cloth, '#f6b062'),
    ...[-0.052, 0.052].map((x) => orb(0.018, '#231a14').translate(x, 0.08, 0.14)), orb(0.028, '#b57b52').translate(0, 0.05, 0.155),
  ]), [0, 0, 0], head)
  const limb = (x: number, y: number, into: THREE.Object3D, upper: Part, lower: Part, knee: number): Limb => {
    const top = kit.group([x, y, 0], into)
    kit.add(upper, [0, 0, 0], top)
    const low = kit.group([0, -knee, 0], top)
    kit.add(lower, [0, 0, 0], low)
    return { top, low }
  }
  const legs = [-0.1, 0.1].map((x) => limb(x, 0.8, root, capsule(0.085, 0.3, '#f3efe3', light), merge([capsule(0.06, 0.27, skin, '#f3efe3'), box(0.1, 0.07, 0.22, '#5b3d28', '#7a553a').translate(0, -0.4, 0.05)]), 0.38))
  const arms = [-0.25, 0.25].map((x) => limb(x, 0.48, body, capsule(0.062, 0.2, shirt, light), merge([capsule(0.047, 0.2, skin, skin), orb(0.058, skin).translate(0, -0.25, 0)]), 0.26))
  arms.forEach((arm, i) => { arm.top.rotation.z = i ? 0.16 : -0.16 })
  // A stick for the wild side of the path, in the right hand.
  kit.add(tube(0.016, 1.05, '#6d4c30', '#a97c50'), [0, -0.98, 0.02], arms[1].low)
  return { root, body, head, legs, arms }
}

/** Colours of the sky from the hour of the day. */
const skyAt = (hour: number, rain: boolean): [string, string] => rain ? ['#9fb0b8', '#d8dfda'] : hour < 6 || hour >= 20 ? ['#26385a', '#7b88a6'] : hour < 8 ? ['#f3c9a0', '#fbeed6'] : hour < 17 ? ['#9dcfe8', '#eef3df'] : ['#f0a675', '#fae0b8']

export const stroll: Maker = {
  wide: 0.98, eye: [1.15, 2.5, 5], aim: [0, 1.05, -1.1], sky: ['#9dcfe8', '#eef3df'],
  make: (kit) => {
    const earth = bend(kit.plain('#ffffff', { roughness: 1 }))
    const soil = kit.draw(512, 512, (brush) => {
      brush.fillStyle = '#8d6242'; brush.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 2600; i += 1) { brush.fillStyle = ['#7a5236', '#a07450', '#6b472e', '#94694a'][i % 4]; brush.globalAlpha = 0.35; brush.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 7, 2 + Math.random() * 4) }
      brush.globalAlpha = 1
    })
    soil.wrapS = soil.wrapT = THREE.RepeatWrapping
    soil.repeat.set(5, 10)
    earth.map = soil
    const land = kit.shape(new THREE.PlaneGeometry(17, DEEP + BEHIND, 1, 60).rotateX(-Math.PI / 2), earth, [0, -0.02, BEHIND - (DEEP + BEHIND) / 2])
    land.castShadow = false
    const dust = kit.draw(256, 512, (brush) => {
      brush.fillStyle = '#cda877'; brush.fillRect(0, 0, 256, 512)
      for (let i = 0; i < 900; i += 1) { brush.globalAlpha = 0.3; brush.fillStyle = i % 2 ? '#b8915f' : '#e0c092'; brush.fillRect(Math.random() * 256, Math.random() * 512, 3 + Math.random() * 10, 2 + Math.random() * 5) }
      brush.globalAlpha = 0.5; brush.fillStyle = '#6f9a48'
      for (let y = 0; y < 512; y += 9) { brush.fillRect(0, y, 8 + ((y * 7) % 23), 6); brush.fillRect(256 - 8 - ((y * 13) % 23), y, 34, 6) }
      brush.globalAlpha = 1
    })
    dust.wrapS = dust.wrapT = THREE.RepeatWrapping
    dust.repeat.set(1, 9)
    const path = kit.shape(new THREE.PlaneGeometry(1.75, DEEP + BEHIND, 1, 60).rotateX(-Math.PI / 2), bend(kit.plain('#ffffff', { roughness: 1, map: dust })), [0, 0.005, BEHIND - (DEEP + BEHIND) / 2])
    path.castShadow = false
    const grass = bend(kit.plain('#8fb35c', { roughness: 1 }))
    ;[-1, 1].forEach((side) => { kit.shape(new THREE.PlaneGeometry(30, DEEP + BEHIND + 20, 1, 60).rotateX(-Math.PI / 2), grass, [side * 22, -0.05, -20]).castShadow = false })

    const leafy = bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }))
    const seat = new THREE.Object3D()
    const shade = new THREE.Color()
    const total = ROWS.length * EACH
    const offs = Array.from({ length: total }, (_, i) => ({ x: ROWS[Math.floor(i / EACH)] + Math.sin(i * 12.9) * 0.12, z: (i % EACH) * GAP + Math.sin(i * 7.3) * 0.2, turn: i * 2.4, tall: 0.86 + ((i * 37) % 28) / 100 }))
    let plants: THREE.InstancedMesh | null = null
    const tint = Float32Array.from({ length: total * 3 }, () => 1)
    let [crop, share] = ['', 0]

    // Things at the edge of the land pass by one after another.
    const shapes: Part[] = [tree(0), coconut(), house(), tree(1), hay(), well(), tree(2), scarecrow(), coconut(), hay()]
    const passing = shapes.map((shape, i) => {
      const mesh = kit.shape(shape, leafy, [(i % 2 ? 1 : -1) * (8.4 + (i % 3) * 1.2), 0, 0])
      mesh.scale.setScalar(i === 2 ? 1.5 : 1.25)
      mesh.rotation.y = i * 1.7
      return { mesh, z: i * 5.2 }
    })
    const LOOP = passing.length * 5.2

    const cloudSkin = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: 0.92 })
    const clouds = [[-7, 7.4, -23, 1.3], [5, 8.4, -26, 1.7], [12, 6.8, -22, 1], [-14, 8.8, -27, 1.6]].map(([x, y, z, size]) => {
      const mesh = kit.shape(merge([[0, 0, 0.9], [0.95, -0.12, 0.65], [-0.95, -0.1, 0.7], [0.35, 0.36, 0.6]].map(([cx, cy, r]) => paint(new THREE.SphereGeometry(r, 16, 12).translate(cx, cy, 0), '#ffffff'))), cloudSkin, [x, y, z])
      mesh.scale.setScalar(size)
      mesh.castShadow = false
      return mesh
    })
    const sun = kit.shape(new THREE.SphereGeometry(1.2, 28, 20), new THREE.MeshBasicMaterial({ color: '#ffe08a' }), [-6.5, 7, -28])
    sun.castShadow = false
    const flock = Array.from({ length: 5 }, (_, i) => { const made = kit.shape(bird(), leafy, [i * 0.7, 6.4 - Math.abs(i - 2) * 0.24, -14]); made.castShadow = false; return made })
    const wing = new THREE.CircleGeometry(0.05, 10).scale(1, 1.5, 1).translate(0.07, 0, 0)
    const fluttering = ['#f2b33d', '#e9795d', '#8fb8de'].map((color, i) => {
      const skin = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      const made = kit.group([0, 1, 0])
      const wings = [1, -1].map((side) => { const one = kit.group([0, 0, 0], made); one.scale.x = side; const mesh = kit.shape(wing.clone(), skin, [0, 0, 0], one); mesh.castShadow = false; return one })
      return { made, wings, i }
    })

    const man = walker(kit)
    const puffs = Array.from({ length: 8 }, () => { const mesh = kit.shape(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: '#e7d2ae', transparent: true, opacity: 0 }), [0, 0.05, 0.3]); mesh.castShadow = false; return { mesh, age: 9 } })
    const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.32, 0.012), new THREE.MeshBasicMaterial({ color: '#dbeaf2', transparent: true, opacity: 0.6 }), 170)
    drops.visible = false
    kit.root.add(drops)

    interface Pin { id: string; kind: string; at: number; side: number; group: THREE.Group; age: number; moving: THREE.Object3D[] }
    const pins = new Map<string, Pin>()
    const plantPin = (row: any, index: number, at: number, fresh: boolean): Pin => {
      const side = index % 2 ? -1 : 1
      const group = kit.group([side * 1.2, 0, 0])
      const tone = TONE[row.kind] ?? TONE.note
      kit.shape(merge([tube(0.04, 1.35, '#7a5a3c', '#a9805a'), box(0.62, 0.42, 0.05, tone, tone).translate(0, 0.98, 0)]), leafy, [0, 0, 0], group)
      kit.words(String(index + 1), [0, 1.2, 0.06], 0.34, group, { ink: '#ffffff', back: tone })
      const moving: THREE.Object3D[] = []
      const beside = (part: Part, x: number, y: number, z: number, material: THREE.Material = leafy) => kit.shape(part, material, [side * x, y, z], group)
      if (row.kind === 'pest') for (let i = 0; i < 9; i += 1) moving.push(beside(make(i % 3 ? 'aphid' : 'caterpillar'), 0.8, 0.7, 0)), moving.at(-1)!.scale.setScalar(0.32)
      if (row.kind === 'wet') beside(new THREE.CircleGeometry(1.15, 40).rotateX(-Math.PI / 2).scale(1, 1, 0.8), 0.9, 0.02, 0.1, bend(kit.plain('#5c93b5', { roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.88 }))).castShadow = false
      if (row.kind === 'dry') for (let i = 0; i < 9; i += 1) beside(box(0.5 + (i % 3) * 0.14, 0.012, 0.03, '#4e3322'), 0.4 + (i % 3) * 0.44, 0.015, -0.5 + Math.floor(i / 3) * 0.5).rotation.y = i * 1.3
      if (row.kind === 'weed') for (let i = 0; i < 10; i += 1) beside(merge([0, 1, 2, 3].map((k) => cone(0.035, 0.5, '#54782f', '#a3c25a', 4).rotateZ((k - 1.5) * 0.4).rotateY(k))), 0.25 + (i % 5) * 0.32, 0, -0.5 + (i % 3) * 0.45)
      if (row.kind === 'broken') { beside(paint(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 14).rotateZ(Math.PI / 2), '#5f8fa8', '#9cc3d6'), 1, 0.12, 0.35); for (let i = 0; i < 8; i += 1) moving.push(beside(orb(0.045, '#a9d6ea', '#ffffff'), 0.6, 0.2, 0.35)) }
      return { id: row.id, kind: row.kind, at, side, group, age: fresh ? 0 : 3, moving }
    }

    let state: any = {}
    let [gone, wanted, pace, phase, stopFor, glance] = [0, -1, 0, 0, 0, 0]
    let first = true
    return {
      set: (next) => {
        state = next
        const id = next.crop || 'wheat'
        const grown = clamp(next.share ?? 0.7, 0.2, 1)
        if (id !== crop || Math.abs(grown - share) > 0.05) {
          ;[crop, share] = [id, grown]
          if (plants) kit.drop(plants)
          const shape = make(id, grown)
          shape.computeBoundingBox()
          const high = shape.boundingBox!.max.y || 1
          shape.scale(1.15 / Math.max(high, 0.7), 1.15 / Math.max(high, 0.7), 1.15 / Math.max(high, 0.7))
          plants = new THREE.InstancedMesh(shape, leafy, total)
          plants.castShadow = plants.receiveShadow = true
          plants.frustumCulled = false
          kit.root.add(plants)
        }
        const rows: any[] = next.pins ?? []
        const kept = new Set(rows.map((row) => row.id))
        pins.forEach((pin, key) => { if (!kept.has(key)) { kit.drop(pin.group); pins.delete(key) } })
        rows.forEach((row, i) => {
          const old = pins.get(row.id)
          if (old && old.kind === row.kind) return
          if (old) kit.drop(old.group)
          const fresh = !first && !old
          pins.set(row.id, plantPin(row, i, old?.at ?? (fresh ? gone + 1.7 : gone - (rows.length - 1 - i) * 5), fresh))
          if (fresh) { stopFor = 3.2; wanted = -1 }
        })
        if (next.look && pins.has(next.look)) wanted = pins.get(next.look)!.at - 1.5
        else if (!next.look) wanted = -1
        const colors = skyAt(next.hour ?? 10, Boolean(next.rain))
        const host = kit.host
        if (host) host.style.background = `linear-gradient(${colors[0]}, ${colors[1]} 62%)`
        drops.visible = Boolean(next.rain)
        sun.visible = !next.rain
        ;(sun.material as THREE.MeshBasicMaterial).color.set((next.hour ?? 10) < 6 || (next.hour ?? 10) >= 20 ? '#f4f1e2' : (next.hour ?? 10) >= 17 ? '#ffb066' : '#ffe08a')
        first = false
      },
      tick: (time, step) => {
        stopFor = Math.max(0, stopFor - step)
        const seeking = wanted >= 0 || wanted < -1
        const gap = seeking ? wanted - gone : 0
        const goal = seeking ? clamp(gap * 1.6, -5, 5) : stopFor > 0 || state.paused ? 0 : state.fast ? 1.9 : 1.15
        pace = near(pace, Math.abs(gap) < 0.02 && seeking ? 0 : goal, step, 5)
        gone += pace * step
        phase += pace * step * 3.6
        const stride = clamp(Math.abs(pace) / 1.2, 0, 1.15)
        const swing = Math.sin(phase)
        man.legs.forEach((leg, i) => {
          const turn = Math.sin(phase + (i ? Math.PI : 0))
          leg.top.rotation.x = -turn * 0.56 * stride
          leg.low.rotation.x = Math.max(0, Math.sin(phase + (i ? Math.PI : 0) - 1.9)) * 0.95 * stride
        })
        const looking = stopFor > 0 || seeking && Math.abs(pace) < 0.3
        const beside = [...pins.values()].reduce<Pin | null>((best, pin) => Math.abs(pin.at - gone - 1.6) < 1.4 && (!best || pin.at > best.at) ? pin : best, null)
        man.arms.forEach((arm, i) => {
          const point = looking && beside && (beside.side > 0) === Boolean(i)
          arm.top.rotation.x = near(arm.top.rotation.x, point ? -1.35 : Math.sin(phase + (i ? 0 : Math.PI)) * 0.46 * stride, step, 9)
          arm.low.rotation.x = near(arm.low.rotation.x, point ? -0.15 : -0.32 - 0.2 * stride, step, 9)
        })
        man.root.position.y = Math.abs(Math.cos(phase)) * 0.045 * stride + (looking ? -0.03 : 0)
        man.root.rotation.y = near(man.root.rotation.y, Math.PI + (looking && beside ? -beside.side * 0.75 : Math.sin(time * 0.4) * 0.05), step, 5)
        man.root.position.x = near(man.root.position.x, looking && beside ? beside.side * 0.2 : Math.sin(gone * 0.35) * 0.16, step, 3)
        man.body.rotation.x = near(man.body.rotation.x, looking ? 0.26 : 0.05 + stride * 0.05, step, 5)
        man.body.rotation.z = swing * 0.03 * stride
        glance = near(glance, looking ? 0 : Math.sin(time * 0.6) > 0.55 ? 0.75 : Math.sin(time * 0.6) < -0.75 ? -0.7 : 0, step, 3)
        man.head.rotation.y = glance
        man.head.rotation.x = looking ? 0.32 : 0.06

        soil.offset.y = (gone * 10) / (DEEP + BEHIND)
        dust.offset.y = (gone * 9) / (DEEP + BEHIND)
        if (plants) {
          const near_ = [...pins.values()]
          for (let i = 0; i < total; i += 1) {
            const { x, z, turn, tall } = offs[i]
            const at = BEHIND - ((((z - gone) % DEEP) + DEEP) % DEEP)
            const field = gone - at
            let [ill, low, wild] = [0, 1, 0]
            for (const pin of near_) {
              if (pin.kind === 'good' || pin.kind === 'note' || pin.kind === 'broken') continue
              const away = Math.hypot((x - pin.side * 2) * 0.75, field - pin.at)
              const touch = clamp(1.6 - away * 0.62) * clamp(pin.age * 1.3)
              if (touch > ill) { ill = touch; wild = pin.kind === 'wet' ? 0.4 : 1; low = 1 - touch * (pin.kind === 'dry' ? 0.42 : pin.kind === 'wet' ? 0.3 : 0.14) }
            }
            const brush = Math.exp(-((x - man.root.position.x) ** 2 + (at + 0.1) ** 2) * 0.55)
            seat.position.set(x, 0, at)
            seat.rotation.set(Math.sin(time * 1.7 + x + field * 0.7) * 0.045, turn, Math.sin(time * 1.3 + field) * 0.04 - Math.sign(x) * brush * 0.24 - ill * 0.16)
            seat.scale.set(tall, tall * low, tall)
            seat.updateMatrix()
            plants.setMatrixAt(i, seat.matrix)
            tint[i * 3] = 1 + ill * wild * 0.75
            tint[i * 3 + 1] = 1 - ill * 0.12
            tint[i * 3 + 2] = 1 - ill * 0.45
            plants.setColorAt(i, shade.setRGB(tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2]))
          }
          plants.instanceMatrix.needsUpdate = true
          if (plants.instanceColor) plants.instanceColor.needsUpdate = true
        }
        passing.forEach(({ mesh, z }) => { mesh.position.z = 7 - ((((z - gone) % LOOP) + LOOP) % LOOP) })
        pins.forEach((pin) => {
          pin.age += step
          const z = gone - pin.at
          pin.group.visible = z > -26 && z < 6
          pin.group.position.z = z
          const pop = pin.age < 0.7 ? 1 + Math.sin(pin.age * 9) * 0.35 * (1 - pin.age / 0.7) : 1
          pin.group.scale.setScalar(clamp(pin.age * 4) * pop || 0.001)
          pin.group.position.y = -Math.max(0, z < 0 ? z * z * 0.0065 : 0)
          pin.moving.forEach((mesh, i) => {
            if (pin.kind === 'broken') { const life = (time * 1.4 + i / 8) % 1; mesh.position.set(pin.side * (0.6 + (i % 3) * 0.12 + life * 0.25), 0.2 + Math.sin(life * Math.PI) * 0.75, 0.35 + ((i % 4) - 1.5) * life * 0.4) }
            else { mesh.position.set(pin.side * (0.8 + Math.sin(time * 1.1 + i * 2) * 0.55), 0.65 + Math.sin(time * 2.3 + i) * 0.3, Math.cos(time * 0.9 + i * 1.7) * 0.6); mesh.rotation.y = time + i }
          })
        })
        puffs.forEach((puff, i) => {
          puff.age += step
          if (stride > 0.4 && puff.age > 0.9 + i * 0.05 && Math.abs(swing) > 0.93) { puff.age = 0; puff.mesh.position.set(man.root.position.x + Math.sign(swing) * 0.1, 0.06, 0.1) }
          puff.mesh.position.z += pace * step
          puff.mesh.scale.setScalar(1 + puff.age * 2.6)
          ;(puff.mesh.material as THREE.MeshBasicMaterial).opacity = clamp(0.3 - puff.age * 0.5) * stride
        })
        clouds.forEach((cloud, i) => { cloud.position.x += step * (0.1 + i * 0.03); if (cloud.position.x > 18) cloud.position.x = -18 })
        flock.forEach((one, i) => { one.position.x = ((time * 1.1 + i * 0.7) % 26) - 13; one.position.y = 6.2 - Math.abs(i - 2) * 0.25 + Math.sin(time * 5 + i) * 0.09; one.rotation.z = Math.sin(time * 7 + i) * 0.22 })
        fluttering.forEach(({ made, wings, i }) => {
          made.position.set(Math.sin(time * 0.7 + i * 2.4) * 1.9, 1.15 + Math.sin(time * 1.9 + i) * 0.35, -0.8 + Math.cos(time * 0.5 + i * 1.9) * 1.6)
          made.rotation.y = time * 0.7 + i
          wings.forEach((one) => { one.rotation.y = Math.sin(time * 16 + i) * 0.95 * one.scale.x })
        })
        if (drops.visible) {
          for (let i = 0; i < 170; i += 1) {
            seat.position.set(((i * 37) % 100) / 9 - 5.5, 6 - ((time * 9 + i * 0.37) % 6), 3 - ((i * 53) % 100) / 9)
            seat.rotation.set(0.1, 0, 0.05)
            seat.scale.setScalar(1)
            seat.updateMatrix()
            drops.setMatrixAt(i, seat.matrix)
          }
          drops.instanceMatrix.needsUpdate = true
        }
      },
    }
  },
}
