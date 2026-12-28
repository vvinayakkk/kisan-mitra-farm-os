import * as THREE from 'three'
import { box, clamp, cone, near, orb, paint, tube, type Maker, type Spot } from './stage'

const tint = new THREE.Color()
/** Bare soil to thick green, the way the satellite reading grows. */
export const greenTone = (value: number) => {
  const stops: [number, string][] = [[0.05, '#a9784a'], [0.25, '#d9b45a'], [0.42, '#c3cf62'], [0.6, '#6da04c'], [0.85, '#2e6b35']]
  const next = stops.findIndex(([at]) => value <= at)
  if (next === 0) return stops[0][1]
  if (next < 0) return stops[4][1]
  const [a, b] = [stops[next - 1], stops[next]]
  return `#${tint.set(a[1]).lerp(new THREE.Color(b[1]), (value - a[0]) / (b[0] - a[0])).getHexString()}`
}

/** The field from the sky: every dot rises with how green it is, and dates melt into each other. */
export const health: Maker = {
  wide: 1.45, eye: [0, 5.6, 6.2], aim: [0, 0.35, 0], sky: ['#cfe0ea', '#f7f6f2'], spin: true,
  make: (kit) => {
    const MOST = 625
    const shape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    const cells = new THREE.InstancedMesh(shape, kit.plain('#ffffff', { roughness: 0.85 }), MOST)
    cells.castShadow = cells.receiveShadow = true
    kit.root.add(cells)
    const base = kit.shape(new THREE.BoxGeometry(5.7, 0.3, 5.7), kit.plain('#8c6545', { roughness: 1 }), [0, -0.16, 0])
    base.castShadow = false
    const craft = kit.group([0, 3.3, 0])
    kit.add(box(0.36, 0.3, 0.3, '#d9d4c5', '#ffffff'), [0, 0, 0], craft)
    ;[-1, 1].forEach((side) => kit.add(box(0.78, 0.03, 0.36, '#27466d', '#4f7eb4'), [side * 0.62, 0.14, 0], craft))
    kit.add(cone(0.12, 0.2, '#b9b5a6', '#ffffff', 16), [0, -0.18, 0], craft)
    const beam = kit.shape(new THREE.ConeGeometry(0.9, 2.9, 32, 1, true).translate(0, -1.55, 0), new THREE.MeshBasicMaterial({ color: '#fff7c9', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), [0, 0, 0], craft)
    beam.castShadow = false
    const letters = ([['north', [0, 0.35, -3.15]], ['south', [0, 0.35, 3.15]], ['east', [3.15, 0.35, 0]], ['west', [-3.15, 0.35, 0]]] as [string, Spot][]).map(([name, at]) => [name, kit.words('', at, 0.3)] as const)
    const arrow = kit.add(cone(0.24, 0.5, '#c4614e', '#e0806e', 20).rotateX(Math.PI), [0, 2, 0])
    const heights = new Float32Array(MOST)
    let state: any = {}
    let size = 20
    const seat = new THREE.Object3D()
    return {
      set: (next) => {
        state = next
        size = next.size ?? 20
        letters.forEach(([name, sprite]) => kit.write(sprite, next.sides?.[name] ?? '', 0.3, name === next.weak ? { ink: '#ffffff', back: '#c4614e' } : {}))
      },
      tick: (time, step) => {
        const values: number[] = state.cells ?? []
        const wide = 5.4 / size
        cells.count = Math.min(MOST, values.length)
        values.forEach((value, i) => {
          const [x, z] = [((i % size) - size / 2 + 0.5) * wide, (Math.floor(i / size) - size / 2 + 0.5) * wide]
          heights[i] = near(heights[i], value < 0 ? 0 : 0.12 + clamp(value) * 1.15, step, 4)
          seat.position.set(x, 0, z)
          seat.scale.set(value < 0 && heights[i] < 0.03 ? 0.0001 : wide * 0.93, Math.max(0.001, heights[i] * (1 + Math.sin(time * 1.4 + x * 1.7 + z) * 0.02)), wide * 0.93)
          seat.updateMatrix()
          cells.setMatrixAt(i, seat.matrix)
          cells.setColorAt(i, tint.set(greenTone((heights[i] - 0.12) / 1.15)))
        })
        cells.instanceMatrix.needsUpdate = true
        if (cells.instanceColor) cells.instanceColor.needsUpdate = true
        craft.position.set(Math.sin(time * 0.5) * 2.3, 3.2 + Math.sin(time) * 0.06, Math.sin(time * 0.33) * 1.8)
        craft.rotation.y = Math.sin(time * 0.5) * 0.4
        const spot = { north: [0, -1.8], south: [0, 1.8], east: [1.8, 0], west: [-1.8, 0] }[state.weak as string]
        arrow.visible = Boolean(spot) && ['patch', 'fell'].includes(state.level)
        if (spot) arrow.position.set(spot[0], 1.75 + Math.abs(Math.sin(time * 3)) * 0.25, spot[1])
      },
    }
  },
}

/** Rings around the village; each pin is a disease at its rough distance and side. */
export const radar: Maker = {
  wide: 1.4, eye: [0, 6.2, 6.4], aim: [0, 0.2, 0], sky: ['#e8eedd', '#f7f6f2'],
  make: (kit) => {
    const disc = kit.shape(new THREE.CylinderGeometry(3.3, 3.15, 0.26, 72), kit.plain('#cfdcb8', { roughness: 1 }), [0, -0.13, 0])
    disc.castShadow = false
    ;[1.1, 2.2, 3.24].forEach((r, i) => {
      const ring = kit.shape(new THREE.TorusGeometry(r, 0.018, 8, 90).rotateX(Math.PI / 2), kit.plain('#7f9a72'), [0, 0.01, 0])
      ring.castShadow = false
      kit.words(`${(i + 1) * 20} km`, [0, 0.12, r], 0.2, kit.root, { ink: '#59665a', back: '#f7f6f2' })
    })
    const beam = kit.shape(new THREE.RingGeometry(0.1, 3.2, 40, 1, 0, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#52734d', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), [0, 0.02, 0])
    beam.castShadow = false
    kit.model('hut', [0, 0, 0], 0.75)
    ;[[-1.7, 0.9], [1.5, -1.6], [2.3, 1.2], [-2.4, -1], [-0.7, -2.4], [0.9, 2.1]].forEach(([x, z], i) => kit.model(['tree', 'palm', 'mango'][i % 3], [x, 0, z], 0.42))
    const pins = kit.group()
    let rows: any[] = []
    let made: { group: THREE.Group; halo: THREE.Mesh }[] = []
    let [mark, chosen] = ['', -1]
    return {
      set: (next) => {
        chosen = next.at ?? -1
        rows = next.rows ?? []
        const now = JSON.stringify(rows.map((row) => [row.problem, row.km, row.turn, row.level]))
        if (now === mark) return
        mark = now
        kit.empty(pins)
        kit.targets.length = 0
        made = rows.map((row, i) => {
          const far = clamp(row.km / 60) * 3.2
          const turn = (row.turn * Math.PI) / 180
          const group = kit.group([Math.sin(turn) * far, 0, -Math.cos(turn) * far], pins)
          const tone = row.level === 'stop' ? '#c4614e' : row.level === 'care' ? '#e2a12e' : '#8a9a84'
          const high = 0.5 + Math.min(1.1, row.farmers * 0.22)
          kit.add(tube(0.035, high, '#7a5a3c'), [0, 0, 0], group)
          kit.add(orb(0.23, tone, '#ffffff'), [0, high + 0.1, 0], group)
          kit.model(row.crop || 'leaf', [0.26, 0, 0.1], 0.5, group)
          kit.words(String(row.farmers), [0, high + 0.1, 0.02], 0.26, group, { ink: '#ffffff', back: tone })
          const halo = kit.shape(new THREE.RingGeometry(0.26, 0.34, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: tone, transparent: true, side: THREE.DoubleSide, depthWrite: false }), [0, 0.03, 0], group)
          kit.touch(group, String(i))
          return { group, halo }
        })
      },
      tick: (time, step) => {
        beam.rotation.y = -time * 0.8
        made.forEach(({ group, halo }, i) => {
          const wave = (time * 0.6 + i * 0.3) % 1
          halo.scale.setScalar(1 + wave * (rows[i].level === 'stop' ? 3 : 1.6))
          ;(halo.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - wave)
          group.scale.setScalar(near(group.scale.x, i === chosen ? 1.35 : 1, step))
          group.position.y = i === chosen ? Math.abs(Math.sin(time * 3)) * 0.12 : 0
        })
      },
    }
  },
}

/** A walk through the field when it is not marked on the map: pins stand along the path. */
export const path: Maker = {
  wide: 1.3, eye: [0, 5, 7.4], aim: [0, 0.4, 0], sky: ['#d7e7dc', '#f7f6f2'],
  make: (kit) => {
    const land = kit.shape(new THREE.BoxGeometry(7, 0.3, 5), kit.plain('#93b65f', { roughness: 1 }), [0, -0.15, 0])
    land.castShadow = false
    const line = new THREE.CatmullRomCurve3([[-3, 1.8], [2.7, 1.7], [2.7, 0.5], [-2.7, 0.4], [-2.7, -0.8], [2.7, -0.9], [2.8, -2], [-3, -2]].map(([x, z]) => new THREE.Vector3(x, 0.02, z)), false, 'catmullrom', 0.15)
    kit.shape(new THREE.TubeGeometry(line, 160, 0.13, 6).scale(1, 0.12, 1), kit.plain('#c9a56d', { roughness: 1 })).castShadow = false
    const plants = kit.group()
    const man = kit.model('farmer', [0, 0, 0], 1)
    const pins = kit.group()
    const TONES: Record<string, string> = { good: '#52734d', note: '#6fa9d6', dry: '#e2a12e', wet: '#4b8fc4' }
    let [crop, count, at] = ['', 0, 0]
    return {
      set: (next) => {
        if ((next.crop || 'wheat') !== crop) {
          crop = next.crop || 'wheat'
          kit.empty(plants)
          ;[1.15, -0.2, -1.45].forEach((z) => { for (let i = 0; i < 9; i += 1) kit.model(crop, [-2.3 + i * 0.56, 0, z], 0.62, plants) })
        }
        const rows = next.pins ?? []
        count = rows.length
        kit.empty(pins)
        rows.slice(-12).forEach((row: any, i: number) => {
          const spot = line.getPointAt((i + 1) / 13)
          const tone = TONES[row.kind] ?? '#c4614e'
          const pin = kit.group([spot.x, 0, spot.z], pins)
          kit.add(tube(0.035, 0.85, '#7a5a3c'), [0, 0, 0], pin)
          kit.add(orb(0.2, tone, '#ffffff'), [0, 0.95, 0], pin)
          kit.words(String(i + 1), [0, 0.95, 0.02], 0.27, pin, { ink: '#ffffff', back: tone })
        })
      },
      tick: (time, step) => {
        const goal = clamp((Math.min(count, 12) + 0.4) / 13, 0.02, 0.98)
        const moving = Math.abs(goal - at) > 0.004
        at += clamp(goal - at, -step * 0.07, step * 0.07)
        const spot = line.getPointAt(at)
        const way = line.getTangentAt(at)
        man.position.set(spot.x, moving ? Math.abs(Math.sin(time * 9)) * 0.07 : 0, spot.z)
        man.rotation.y = near(man.rotation.y, moving ? Math.atan2(way.x, way.z) : 0.2, step, 6)
      },
    }
  },
}

/** The damage as it happens, with the 72 hour clock around it. */
export const loss: Maker = {
  wide: 1.25, eye: [0, 4.1, 7.8], aim: [0, 0.95, 0], sky: ['#b9c4c8', '#eef0ea'],
  make: (kit) => {
    const land = kit.shape(new THREE.CylinderGeometry(2.5, 2.35, 0.32, 56), kit.plain('#7b5a3f', { roughness: 1 }), [0, -0.16, 0])
    land.castShadow = false
    const plants = kit.group()
    const track = kit.shape(new THREE.TorusGeometry(2.95, 0.09, 12, 100).rotateX(Math.PI / 2), kit.plain('#dedacb'), [0, 0.02, 0])
    track.castShadow = false
    let arc: THREE.Mesh | null = null
    const cloud = kit.group([0, 3.1, -0.3])
    ;[[-0.9, 0, 0.55], [0, 0.2, 0.8], [0.9, 0, 0.6], [0.3, -0.1, 0.6]].forEach(([x, y, r]) => kit.shape(new THREE.SphereGeometry(r, 20, 14), kit.plain('#8b979c'), [x, y, 0], cloud))
    const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), kit.plain('#ffffff', { roughness: 0.2 }), 140)
    kit.root.add(drops)
    const water = kit.shape(new THREE.CylinderGeometry(2.46, 2.46, 0.02, 56), kit.plain('#7d8f7c', { transparent: true, opacity: 0.82, roughness: 0.1 }), [0, 0, 0])
    const flames = Array.from({ length: 12 }, (_, i) => kit.shape(new THREE.ConeGeometry(0.17, 0.75, 10).translate(0, 0.37, 0), kit.plain(i % 2 ? '#f08a2c' : '#f6c443', { emissive: '#d2490f', emissiveIntensity: 0.8 }), [Math.sin(i * 2.4) * (0.4 + i * 0.13), 0, Math.cos(i * 2.4) * (0.4 + i * 0.13)]))
    const boar = kit.group()
    kit.add(paint(new THREE.CapsuleGeometry(0.34, 0.62, 8, 18).rotateX(Math.PI / 2), '#4a3a30', '#6d574a'), [0, 0.55, 0], boar)
    kit.add(cone(0.24, 0.5, '#4a3a30', '#5f4b3f', 16).rotateX(Math.PI / 2), [0, 0.5, 0.52], boar)
    kit.add(paint(new THREE.CylinderGeometry(0.09, 0.11, 0.12, 14).rotateX(Math.PI / 2), '#b98a7a'), [0, 0.5, 1.05], boar)
    ;[-1, 1].forEach((side) => { kit.add(cone(0.035, 0.2, '#fff8e6'), [side * 0.13, 0.5, 0.92], boar); kit.add(cone(0.1, 0.2, '#3a2d25'), [side * 0.17, 0.8, 0.42], boar); [-0.3, 0.3].forEach((z) => kit.add(tube(0.06, 0.32, '#3a2d25'), [side * 0.17, 0, z], boar)) })
    const rocks = Array.from({ length: 16 }, (_, i) => kit.add(paint(new THREE.IcosahedronGeometry(0.18 + (i % 4) * 0.07, 0), '#7d6f5e', '#a99a86'), [0, -2, 0]))
    let state: any = {}
    let [mark, fall, wet] = ['', 0, 0]
    const seat = new THREE.Object3D()
    const spots = Array.from({ length: 26 }, (_, i) => ({ r: 0.35 + Math.sqrt(i / 26) * 1.85, a: i * 2.4, lean: Math.sin(i * 7) }))
    return {
      set: (next) => {
        const now = `${next.crop}`
        if (now !== mark) { mark = now; kit.empty(plants); spots.forEach(({ r, a }) => kit.model(next.crop || 'wheat', [Math.cos(a) * r, 0, Math.sin(a) * r], 0.95, plants)) }
        const left = clamp((next.left ?? 72) / 72)
        if (!arc || state.left !== next.left) {
          if (arc) kit.drop(arc)
          arc = kit.shape(new THREE.TorusGeometry(2.95, 0.15, 14, 100, Math.max(0.05, left * Math.PI * 2)).rotateX(Math.PI / 2), kit.plain(next.status === 'sent' ? '#52734d' : left > 0.5 ? '#6da04c' : left > 0.2 ? '#e2a12e' : '#c4614e'), [0, 0.05, 0])
          arc.rotation.y = Math.PI / 2
        }
        state = next
      },
      tick: (time, step) => {
        const cause = state.cause ?? 'hail'
        const share = clamp((state.share ?? 50) / 100)
        const ice = cause === 'hail'
        const rain = ['flood', 'cloudburst', 'cut_rain', 'cut_storm'].includes(cause)
        cloud.visible = ice || rain || cause === 'lightning_fire'
        cloud.position.x = Math.sin(time * 0.5) * 0.3
        fall = near(fall, share, step, 1.5)
        wet = near(wet, ['flood', 'cloudburst'].includes(cause) ? 0.45 : cause === 'cut_rain' ? 0.14 : 0, step, 1)
        water.visible = wet > 0.02
        water.position.y = wet + Math.sin(time * 1.5) * 0.02
        plants.children.forEach((plant, i) => {
          const hit = i / spots.length < fall || cause.startsWith('cut')
          plant.rotation.z = near(plant.rotation.z, hit ? 1.25 * Math.sign(spots[i].lean || 1) : Math.sin(time * 2 + i) * 0.06, step, 3)
          plant.rotation.y = spots[i].a
        })
        for (let i = 0; i < 140; i += 1) {
          const y = 2.8 - ((time * (ice ? 3.6 : 5) + i * 0.37) % 2.8)
          const [r, a] = [Math.sqrt((i * 0.618) % 1) * 2.1, i * 2.39]
          seat.position.set(Math.cos(a) * r + (cause === 'cut_storm' ? y * 0.5 : 0), y, Math.sin(a) * r)
          seat.scale.set(...((ice ? [0.055, 0.055, 0.055] : rain ? [0.012, 0.11, 0.012] : [0, 0, 0]) as Spot))
          seat.updateMatrix()
          drops.setMatrixAt(i, seat.matrix)
        }
        drops.instanceMatrix.needsUpdate = true
        flames.forEach((flame, i) => { flame.visible = cause === 'lightning_fire' && i / 12 < share + 0.2; flame.scale.set(1, 0.8 + Math.sin(time * 9 + i * 2) * 0.35, 1) })
        boar.visible = cause === 'animals'
        boar.position.set(Math.cos(time * 0.7) * 1.35, Math.abs(Math.sin(time * 9)) * 0.06, Math.sin(time * 0.7) * 1.35)
        boar.rotation.y = -time * 0.7
        rocks.forEach((rock, i) => {
          rock.visible = cause === 'landslide'
          const run = clamp((time * 0.28 + i * 0.09) % 1.6)
          rock.position.set(-2.2 + run * (1.8 + (i % 5) * 0.55), 1.4 * (1 - run) + 0.14, Math.sin(i * 2.1) * 1.5)
          rock.rotation.z = -run * 9
        })
      },
    }
  },
}
