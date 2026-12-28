import * as THREE from 'three'
import { box, clamp, near, orb, paint, tube, type Maker, type Spot } from './stage'

/** The farmer's own radio. The little world on top follows what is being told. */
export const radio: Maker = {
  eye: [0, 2.7, 6.8], aim: [0, 1.35, 0], sky: ['#f3e2c4', '#f7f6f2'], ground: '#c9a56d',
  make: (kit) => {
    const set = kit.group([0, 0.12, 0])
    kit.add(box(3.5, 1.9, 1.05, '#7a4527', '#a9673d'), [0, 0, 0], set)
    kit.add(box(3.24, 1.62, 0.06, '#f3e6c9', '#fff6e0'), [0, 0.14, 0.53], set)
    const cones = [-0.95].map((x) => {
      kit.shape(new THREE.TorusGeometry(0.62, 0.07, 14, 48), kit.plain('#c98f1c', { metalness: 0.5, roughness: 0.35 }), [x, 0.96, 0.58], set)
      const mesh = kit.shape(new THREE.SphereGeometry(0.58, 32, 20).scale(1, 1, 0.24), kit.plain('#3a322b', { roughness: 0.95 }), [x, 0.96, 0.54], set)
      ;[0.2, 0.34, 0.48].forEach((r) => kit.shape(new THREE.TorusGeometry(r, 0.012, 6, 40), kit.plain('#8a7a66'), [0, 0, 0.13 - r * 0.12], mesh))
      return mesh
    })
    const dial = kit.shape(new THREE.PlaneGeometry(1.5, 0.52), new THREE.MeshStandardMaterial({ emissive: '#ffd98a', emissiveIntensity: 0.35, map: kit.draw(384, 132, (brush) => {
      brush.fillStyle = '#fff3cf'; brush.fillRect(0, 0, 384, 132)
      brush.fillStyle = '#7a4527'; brush.font = '600 24px Poppins, sans-serif'; brush.textAlign = 'center'
      ;['88', '92', '96', '100', '104', '108'].forEach((text, i) => brush.fillText(text, 34 + i * 63, 48))
      for (let i = 0; i < 31; i += 1) brush.fillRect(33 + i * 10.6, 66, 2, i % 5 ? 14 : 28)
    }) }), [0.72, 1.28, 0.6], set)
    dial.castShadow = false
    const needle = kit.shape(new THREE.BoxGeometry(0.025, 0.46, 0.02), kit.plain('#c4463a'), [0.72, 1.28, 0.62], set)
    const knobs = [0.28, 1.16].map((x) => {
      const knob = kit.group([x, 0.6, 0.6], set)
      kit.shape(new THREE.CylinderGeometry(0.22, 0.25, 0.18, 30).rotateX(Math.PI / 2), kit.plain('#c98f1c', { metalness: 0.5, roughness: 0.35 }), [0, 0, 0.05], knob)
      kit.shape(new THREE.BoxGeometry(0.03, 0.16, 0.02), kit.plain('#7a4527'), [0, 0.09, 0.15], knob)
      return knob
    })
    kit.shape(new THREE.CylinderGeometry(0.018, 0.03, 1.9, 8).translate(0, 0.95, 0), kit.plain('#d5d1c6', { metalness: 0.7, roughness: 0.3 }), [1.55, 1.9, -0.35], set).rotation.z = -0.42
    const world = kit.group([-0.35, 1.92, 0], set)
    const waves = [0, 1, 2].map(() => { const ring = kit.shape(new THREE.TorusGeometry(0.6, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color: '#c98f1c', transparent: true }), [-0.95, 0.96, 0.7], set); ring.castShadow = false; return ring })
    kit.touch(set, 'play')
    let state: any = {}
    let [shown, loud] = ['', 0]
    const PIECE: Record<string, string[]> = { hello: ['farmer'], work: ['worker', 'tractor'], price: ['mandi', 'coins'], near: ['warning', 'caterpillar'], tip: ['farmer', 'leaf'], bye: ['farmer', 'flower'] }
    return {
      set: (next) => {
        state = next
        const mark = `${next.kind}${next.crop ?? ''}${next.sky ?? ''}`
        if (mark === shown) return
        shown = mark
        kit.empty(world)
        const wet = /rain|storm|drizzle/.test(next.sky ?? '')
        const list = next.kind === 'sky' ? [wet ? 'water' : 'sun', 'tree'] : [...(PIECE[next.kind] ?? ['farmer'])]
        if (next.crop) list[list.length - 1] = next.crop
        kit.add(tube(1.15, 0.08, '#7f9a55', '#a9c978', 1.15, 44), [0, 0, 0], world)
        list.forEach((name, i) => kit.model(name, [list.length > 1 ? i * 1.05 - 0.5 : 0, 0.08, 0], 1.02, world))
        world.scale.setScalar(0.05)
      },
      tick: (time, step) => {
        loud = near(loud, state.playing ? 0.5 + Math.sin(time * 13) * 0.3 + Math.sin(time * 7.3) * 0.2 : 0, step, 16)
        cones.forEach((mesh) => { mesh.scale.z = 1 + loud * 0.9 })
        set.rotation.z = state.playing ? Math.sin(time * 6) * 0.008 : 0
        set.scale.y = 1 + loud * 0.015
        needle.position.x = near(needle.position.x, 0.1 + clamp(state.share ?? 0) * 1.24, step, 2)
        knobs.forEach((knob, i) => { knob.rotation.z = near(knob.rotation.z, (state.share ?? 0) * (i ? -5 : 4), step, 2) })
        world.scale.setScalar(near(world.scale.x, 1, step, 6))
        world.rotation.y = Math.sin(time * 0.6) * 0.35
        waves.forEach((ring, i) => {
          const wave = (time * 0.7 + i / 3) % 1
          ring.visible = Boolean(state.playing)
          ring.scale.setScalar(1 + wave * 1.1)
          ring.position.z = 0.7 + wave * 0.9
          ;(ring.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - wave)
        })
      },
    }
  },
}

/** The farmer's crop with a face. It droops, shivers, sways or shines with how it feels. */
export const talking: Maker = {
  eye: [0, 2.3, 6.8], aim: [0, 1.45, 0], sky: ['#d3e8ee', '#f7f6f2'], ground: '#a9c978',
  make: (kit) => {
    const pot = kit.group()
    const soil = kit.shape(new THREE.SphereGeometry(1.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.92, 1), kit.plain('#8a5f3f', { roughness: 1 }), [0, 0, 0], pot)
    const plant = kit.group([0, 0.96, -0.1], pot)
    const face = kit.group([0, 0.56, 1.02], pot)
    const eyes = [-1, 1].map((side) => {
      const eye = kit.group([side * 0.33, 0.1, 0], face)
      kit.add(orb(0.2, '#ffffff'), [0, 0, 0], eye)
      const ball = kit.group([0, 0, 0.12], eye)
      kit.add(orb(0.115, '#2b2f33'), [0, 0, 0], ball)
      kit.add(orb(0.035, '#ffffff'), [0.04, 0.05, 0.09], ball)
      return { eye, ball }
    })
    const brows = [-1, 1].map((side) => kit.add(paint(new THREE.CapsuleGeometry(0.03, 0.2, 4, 10).rotateZ(Math.PI / 2), '#4a3222'), [side * 0.33, 0.38, 0.05], face))
    ;[-1, 1].forEach((side) => kit.shape(new THREE.SphereGeometry(0.12, 18, 12).scale(1, 0.62, 0.3), kit.plain('#e59a83'), [side * 0.62, -0.13, -0.05], face))
    const mouth = kit.shape(new THREE.SphereGeometry(0.2, 26, 16).scale(1, 1, 0.35), kit.plain('#5a1f1b'), [0, -0.25, 0.07], face)
    const smile = kit.shape(new THREE.TorusGeometry(0.2, 0.032, 10, 30, Math.PI).rotateZ(Math.PI), kit.plain('#5a1f1b'), [0, -0.16, 0.08], face)
    const sun = kit.group([-2.1, 3.1, -1.2])
    kit.shape(new THREE.SphereGeometry(0.45, 28, 18), new THREE.MeshBasicMaterial({ color: '#f5c542' }), [0, 0, 0], sun)
    for (let i = 0; i < 10; i += 1) { const ray = kit.shape(new THREE.ConeGeometry(0.07, 0.3, 8).translate(0, 0.72, 0), new THREE.MeshBasicMaterial({ color: '#f5c542' }), [0, 0, 0], sun); ray.rotation.z = (i / 10) * Math.PI * 2 }
    const bits = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), kit.plain('#ffffff', { roughness: 0.2 }), 80)
    kit.root.add(bits)
    kit.touch(pot, 'poke')
    let state: any = { mood: 'happy' }
    let [mark, open, droop, poked, clock] = ['', 0, 0, -9, 0]
    const seat = new THREE.Object3D()
    const dry = new THREE.Color('#c4a27c')
    const damp = new THREE.Color('#7b5236')
    return {
      set: (next) => {
        if (next.poke !== state.poke) poked = clock
        state = next
        const now = `${next.crop}${Math.round((next.share ?? 0.6) * 10)}`
        if (now === mark) return
        mark = now
        kit.empty(plant)
        const share = clamp(next.share ?? 0.6, 0.15, 1)
        kit.model(next.crop || 'wheat', [0, 0, 0], 2.1, plant, share)
        ;[[-0.5, 0.15], [0.52, 0.1]].forEach(([x, z]) => kit.model(next.crop || 'wheat', [x, -0.12, z - 0.3], 1.25, plant, share))
      },
      tick: (time, step) => {
        clock = time
        const { mood } = state
        const sad = ['thirsty', 'hot'].includes(mood) ? 1 : ['worried', 'cold', 'storm'].includes(mood) ? 0.5 : 0
        droop = near(droop, sad, step, 2)
        open = near(open, state.speaking ? 0.45 + Math.abs(Math.sin(time * 11)) * 0.55 : 0, step, 18)
        const since = time - poked
        const jolly = since < 0.8 ? Math.sin(since * 20) * 0.1 * (1 - since) : 0
        const sway = mood === 'storm' ? 0.3 : 0.05
        pot.position.x = mood === 'cold' ? Math.sin(time * 42) * 0.025 : 0
        pot.scale.set(1 + jolly, 1 - jolly + (['happy', 'ready'].includes(mood) ? Math.abs(Math.sin(time * 2.6)) * 0.035 : 0), 1 + jolly)
        plant.rotation.z = Math.sin(time * (mood === 'storm' ? 5 : 1.4)) * sway + droop * 0.16
        plant.scale.set(1, 1 - droop * 0.16, 1)
        ;(soil.material as THREE.MeshStandardMaterial).color.lerpColors(damp, dry, mood === 'thirsty' ? 1 : mood === 'hot' ? 0.6 : 0.1)
        eyes.forEach(({ eye, ball }) => { eye.scale.y = time % 3.9 < 0.13 ? 0.08 : 1 - droop * 0.28; ball.position.x = Math.sin(time * 0.6) * 0.05; ball.position.y = -droop * 0.05 })
        brows.forEach((brow, i) => { brow.rotation.z = (i ? -1 : 1) * droop * 0.55; brow.position.y = 0.38 + (state.speaking ? Math.sin(time * 5) * 0.03 : 0) })
        mouth.visible = open > 0.06
        mouth.scale.set(0.7 + open * 0.35, open * 1.1, 1)
        smile.visible = !mouth.visible
        smile.rotation.z = droop > 0.4 ? Math.PI : 0
        smile.position.y = droop > 0.4 ? -0.32 : -0.16
        sun.scale.setScalar(near(sun.scale.x, mood === 'hot' ? 1.7 : mood === 'storm' || mood === 'cold' ? 0.001 : 0.85, step, 3))
        sun.rotation.z = time * 0.2
        const kind = mood === 'storm' ? 'rain' : mood === 'cold' ? 'snow' : mood === 'ready' ? 'spark' : mood === 'thirsty' || mood === 'hot' ? 'sweat' : ''
        ;(bits.material as THREE.MeshStandardMaterial).color.set(kind === 'spark' ? '#f5c542' : kind === 'snow' ? '#ffffff' : '#8ccbf0')
        for (let i = 0; i < 80; i += 1) {
          const [r, a] = [0.5 + ((i * 0.618) % 1) * 2.1, i * 2.39]
          const down = (time * (kind === 'rain' ? 2.2 : kind === 'snow' ? 0.35 : 0.4) + i * 0.137) % 1
          if (kind === 'sweat') { seat.position.set((i % 2 ? 0.7 : -0.7), 1.1 - down * 0.7, 0.85); seat.scale.setScalar(i < 4 ? 0.05 * (1 - down) : 0) }
          else {
            seat.position.set(Math.cos(a) * r, kind === 'spark' ? 0.6 + down * 2.6 : 3.8 - down * 3.8, Math.sin(a) * r)
            if (kind === 'rain') seat.scale.set(0.014, 0.13, 0.014)
            else seat.scale.setScalar(!kind ? 0 : kind === 'spark' ? 0.045 * Math.sin(down * Math.PI) : 0.04)
          }
          seat.updateMatrix()
          bits.setMatrixAt(i, seat.matrix)
        }
        bits.instanceMatrix.needsUpdate = true
      },
    }
  },
}

/** Four doors of the farm. An open door is what the chosen family member sees; touching one opens or shuts it. */
export const home: Maker = {
  wide: 1.45, eye: [0, 3.7, 8], aim: [0, 1, 0], sky: ['#f6e6d0', '#f7f6f2'], ground: '#a9c978',
  make: (kit) => {
    kit.model('house', [0, 0, -1.9], 2.5)
    const DOORS: [string, string][] = [['work', 'clock'], ['crops', 'wheat'], ['money', 'coins'], ['land', 'tractor']]
    const doors = DOORS.map(([id, thing], i) => {
      const spot: Spot = [(i - 1.5) * 1.45, 0, 0.55 - Math.abs(i - 1.5) * 0.28]
      const group = kit.group(spot)
      kit.add(box(1.12, 0.1, 0.9, '#8a5f3b', '#b07f52'), [0, 0, 0], group)
      ;[-0.52, 0.52].forEach((x) => kit.add(box(0.09, 1.45, 0.12, '#7a4a2c', '#a06a42'), [x, 0, 0.38], group))
      kit.add(box(1.14, 0.12, 0.14, '#7a4a2c', '#a06a42'), [0, 1.42, 0.38], group)
      const model = kit.model(thing, [0, 0.1, -0.02], 0.8, group)
      const hinge = kit.group([-0.46, 0.1, 0.4], group)
      kit.add(box(0.92, 1.28, 0.06, '#c4614e', '#d9826f').translate(0.46, 0, 0), [0, 0, 0], hinge)
      const lamp = kit.shape(new THREE.SphereGeometry(0.1, 18, 12), kit.plain('#f5c542', { emissive: '#f5c542', emissiveIntensity: 0 }), [0, 1.64, 0.38], group)
      kit.touch(group, id)
      return { id, hinge, lamp, model }
    })
    const people = kit.group()
    let state: any = { sees: [] }
    let mark = -1
    return {
      set: (next) => {
        state = next
        const count = Math.min(5, next.people ?? 0)
        if (count === mark) return
        if (mark >= 0 && count > mark) kit.burst([0, 2, 1.8], ['#eeb93b', '#52734d', '#ee8d7c'], 30, 3)
        mark = count
        kit.empty(people)
        kit.model('farmer', [-2.6, 0, 1.7], 1.25, people)
        for (let i = 0; i < count; i += 1) kit.model(['woman', 'child', 'worker', 'people', 'doctor'][i % 5], [-1.5 + i * 0.95, 0, 2 + (i % 2) * 0.25], i % 2 ? 0.95 : 1.15, people)
      },
      tick: (time, step) => {
        doors.forEach(({ id, hinge, lamp, model }, i) => {
          const open = (state.sees ?? []).includes(id)
          hinge.rotation.y = near(hinge.rotation.y, open ? -1.9 : 0, step, 5)
          ;(lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = near((lamp.material as THREE.MeshStandardMaterial).emissiveIntensity, open ? 1.3 : 0, step)
          model.rotation.y = open ? time * 0.6 + i : 0
          model.position.y = 0.1 + (open ? Math.abs(Math.sin(time * 2 + i)) * 0.07 : 0)
        })
        people.children.forEach((one, i) => { one.position.y = Math.abs(Math.sin(time * 2.2 + i)) * 0.04; one.rotation.y = Math.sin(time * 0.8 + i) * 0.25 })
      },
    }
  },
}

/** An open-air class: the lesson stands on the table and every badge hangs on the string. */
export const school: Maker = {
  eye: [0, 3, 7.8], aim: [0, 1.4, 0], sky: ['#dbe8d3', '#f7f6f2'], ground: '#b7cf86',
  make: (kit) => {
    ;[-1.95, 1.95].forEach((x) => kit.add(box(0.14, 3, 0.14, '#7a4a2c', '#a06a42'), [x, 0, -0.9]))
    kit.add(box(4.1, 1.75, 0.12, '#7a4a2c', '#a06a42'), [0, 0.92, -0.92])
    const board = kit.shape(new THREE.PlaneGeometry(3.8, 1.5), kit.plain('#2f4f3f', { roughness: 0.95 }), [0, 1.8, -0.84])
    const chalk = kit.words('', [0, 1.95, -0.7], 0.3, kit.root, { ink: '#fffdf6', back: '' })
    const stars = kit.words('', [0, 1.45, -0.7], 0.34, kit.root, { ink: '#f5c542', back: '' })
    kit.add(box(1.7, 0.1, 0.9, '#8a5f3b', '#b07f52'), [0, 0.6, 0.6])
    ;[[-0.7, 0.3], [0.7, 0.3], [-0.7, 0.95], [0.7, 0.95]].forEach(([x, z]) => kit.add(box(0.1, 0.6, 0.1, '#74502f'), [x, 0, z]))
    kit.model('doctor', [-1.75, 0, 0.2], 1.35)
    const table = kit.group([0, 0.7, 0.6])
    const string = kit.group([0, 2.98, -0.85])
    const ART: Record<string, string> = { stage: 'sprout', food: 'bag', water: 'water', enemy: 'caterpillar', spray: 'sprayer', cover: 'shield', price: 'coins' }
    let [mark, medals] = ['', -1]
    let state: any = {}
    return {
      set: (next) => {
        const won = next.badges ?? 0
        if (medals >= 0 && won > medals) kit.burst([0, 2.4, 0.8], ['#f5c542', '#52734d', '#ee8d7c', '#6fa9d6'], 60, 4.4)
        if (won !== medals || next.total !== state.total) {
          medals = won
          kit.empty(string)
          const total = Math.min(12, next.total ?? 6)
          for (let i = 0; i < total; i += 1) {
            const x = total > 1 ? -1.8 + (3.6 * i) / (total - 1) : 0
            const badge = kit.group([x, -0.12 - Math.cos((x / 1.9) * 1.4) * 0.22, 0.12], string)
            const gold = i < won
            kit.shape(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 26).rotateX(Math.PI / 2), kit.plain(gold ? '#eeb93b' : '#cfcabb', { metalness: gold ? 0.55 : 0, roughness: 0.35 }), [0, 0, 0], badge)
            ;[-1, 1].forEach((side) => { const tail = kit.shape(new THREE.BoxGeometry(0.06, 0.18, 0.02), kit.plain(gold ? '#c4463a' : '#dedacb'), [side * 0.05, 0.17, -0.02], badge); tail.rotation.z = side * 0.25 })
          }
        }
        state = next
        const now = `${next.art}${next.crop}`
        if (now !== mark) {
          mark = now
          kit.empty(table)
          kit.model(next.art === 'stage' || !next.art ? next.crop || 'sprout' : next.art === 'enemy' && next.kind && !['insect', 'mite'].includes(next.kind) ? 'sickleaf' : ART[next.art] ?? 'sprout', [0, 0, 0], 1.15, table, 0.7)
          table.scale.setScalar(0.1)
        }
        kit.write(chalk, (next.title ?? '').slice(0, 26), 0.32, { ink: '#fffdf6', back: '' })
        kit.write(stars, next.score ?? '', 0.36, { ink: '#f5c542', back: '' })
        ;(board.material as THREE.MeshStandardMaterial).color.set(next.right === true ? '#2e6b35' : next.right === false ? '#7a3a30' : '#2f4f3f')
      },
      tick: (time, step) => {
        table.scale.setScalar(near(table.scale.x, 1, step, 5))
        table.rotation.y = time * 0.7
        string.children.forEach((badge, i) => { badge.rotation.z = Math.sin(time * 1.7 + i) * 0.12 })
      },
    }
  },
}

/** The bottle or packet, turning on a stand, with its danger colour and a stamp for the verdict. */
export const packet: Maker = {
  eye: [0, 2.6, 6.2], aim: [0, 1.35, 0], sky: ['#e6ecea', '#f7f6f2'], ground: '#dadfd2',
  make: (kit) => {
    kit.add(tube(1.05, 0.16, '#efe7d2', '#fffdf6', 1), [0, 0, 0])
    const thing = kit.group([0, 0.16, 0])
    const scan = kit.shape(new THREE.TorusGeometry(1.15, 0.035, 10, 60).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#52734d' }), [0, 0.4, 0])
    const stamp = kit.group([1.05, 5, 0.95])
    let state: any = {}
    let [mark, begun, clock] = ['', -9, 0]
    const TONES: Record<number, string> = { 1: '#3f9b4a', 2: '#3f73c4', 3: '#e9c12f', 4: '#d2352b' }
    const print = (next: any) => kit.draw(768, 384, (brush) => {
      brush.fillStyle = '#fffdf6'; brush.fillRect(0, 0, 768, 384)
      ;[0, 384].forEach((from) => {
        brush.fillStyle = next.kind === 'seed' ? '#e2a12e' : next.kind === 'fertiliser' ? '#4b8fc4' : '#365333'
        brush.fillRect(from + 20, 26, 344, 96)
        brush.fillStyle = '#ffffff'; brush.textAlign = 'center'
        brush.font = '700 40px Poppins, "Noto Sans", sans-serif'
        brush.fillText(String(next.name || '?').slice(0, 15), from + 192, 88, 320)
        brush.fillStyle = '#59665a'
        ;[0, 1, 2].forEach((i) => brush.fillRect(from + 40, 156 + i * 26, 180 - i * 34, 9))
        if (next.kind === 'pesticide' || next.danger) {
          brush.save(); brush.translate(from + 288, 246); brush.rotate(Math.PI / 4)
          brush.fillStyle = '#ffffff'; brush.fillRect(-62, -62, 124, 124)
          brush.beginPath(); brush.moveTo(-62, 62); brush.lineTo(62, 62); brush.lineTo(62, -62); brush.closePath()
          brush.fillStyle = TONES[next.danger] ?? '#b9b5a6'; brush.fill()
          brush.strokeStyle = '#222822'; brush.lineWidth = 4; brush.strokeRect(-62, -62, 124, 124); brush.restore()
        }
      })
    })
    return {
      set: (next) => {
        state = next
        const now = JSON.stringify([next.kind, next.name, next.danger, next.level])
        if (now === mark) return
        mark = now
        begun = clock
        kit.empty(thing)
        kit.empty(stamp)
        const paper = new THREE.MeshStandardMaterial({ map: print(next), roughness: 0.6 })
        if (next.kind === 'seed' || next.kind === 'fertiliser') {
          kit.add(box(1.5, 2.1, 0.55, '#d9c49a', '#efe0bd'), [0, 0, 0], thing)
          kit.add(box(1.58, 0.16, 0.2, '#b99a63', '#d9c49a'), [0, 2.08, 0], thing)
          ;[0, Math.PI].forEach((turn) => { const side = kit.shape(new THREE.PlaneGeometry(1.36, 1.36), paper, [0, 1.05, turn ? -0.285 : 0.285], thing); side.rotation.y = turn; paper.map!.repeat.set(0.5, 1) })
        } else {
          kit.add(tube(0.7, 1.75, '#dcd8c9', '#f6f3e9', 0.7, 44), [0, 0, 0], thing)
          kit.add(paint(new THREE.SphereGeometry(0.7, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), '#f6f3e9'), [0, 1.75, 0], thing)
          kit.add(tube(0.27, 0.36, '#c4463a', '#e0604f', 0.25), [0, 2.1, 0], thing)
          kit.shape(new THREE.CylinderGeometry(0.712, 0.712, 1.3, 48, 1, true), paper, [0, 0.92, 0], thing)
        }
        if (!next.level) return
        const tone = next.level === 'stop' ? '#c4463a' : next.level === 'care' ? '#e2a12e' : next.level === 'unknown' ? '#8a9a84' : '#52734d'
        kit.shape(new THREE.TorusGeometry(0.46, 0.075, 14, 44), kit.plain(tone), [0, 0, 0], stamp)
        kit.shape(new THREE.CircleGeometry(0.44, 40), kit.plain('#ffffff', { side: THREE.DoubleSide }), [0, 0, 0], stamp)
        const bar = (wide: number, x: number, y: number, turn: number) => { kit.shape(new THREE.BoxGeometry(wide, 0.11, 0.1), kit.plain(tone), [x, y, 0.05], stamp).rotation.z = turn }
        if (next.level === 'stop') { bar(0.58, 0, 0, Math.PI / 4); bar(0.58, 0, 0, -Math.PI / 4) }
        else if (next.level === 'care') { bar(0.36, 0, 0.08, Math.PI / 2); bar(0.11, 0, -0.22, 0) }
        else if (next.level === 'unknown') bar(0.44, 0, 0, 0)
        else { bar(0.24, -0.15, -0.07, -Math.PI / 4); bar(0.46, 0.09, 0.02, Math.PI / 4) }
      },
      tick: (time) => {
        clock = time
        thing.rotation.y = state.busy ? time * 3 : Math.sin(time * 0.55) * 0.75
        scan.visible = Boolean(state.busy)
        scan.position.y = 1.2 + Math.sin(time * 3.4) * 1.05
        const since = time - begun
        stamp.visible = since > 0.35
        const land = clamp((since - 0.35) / 0.28)
        stamp.position.set(1.05, 1.35 + (1 - land) * 2.4, 0.95)
        stamp.scale.setScalar(1 + (1 - land) * 1.6)
        stamp.rotation.z = -0.16
      },
    }
  },
}

/** A whole season in one place: `at` runs from bare soil to the money of the harvest. */
export const season: Maker = {
  wide: 1.32, eye: [0, 3, 8], aim: [0, 1.25, 0], sky: ['#bfdcea', '#f4efdd'],
  make: (kit) => {
    const land = kit.shape(new THREE.CylinderGeometry(3.4, 3.1, 0.5, 60), kit.plain('#7b5a3f', { roughness: 1 }), [0, -0.25, 0])
    land.castShadow = false
    const plants = kit.group()
    const spots = Array.from({ length: 21 }, (_, i) => [((i % 7) - 3) * 0.72, (Math.floor(i / 7) - 1) * 0.85] as const)
    const sun = kit.shape(new THREE.SphereGeometry(0.42, 26, 18), new THREE.MeshBasicMaterial({ color: '#f7c948' }))
    sun.castShadow = false
    const man = kit.model('farmer', [-1.55, 0, 1.9], 1.2)
    const tractor = kit.model('tractor', [-6, 0, 1.75], 1.25)
    const truckload = kit.model('truck', [7, 0, 1.8], 1.4)
    const rain = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ color: '#7fb8dd', transparent: true, opacity: 0.8 }), 90)
    kit.root.add(rain)
    const coins = Array.from({ length: 18 }, (_, i) => kit.shape(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 20), kit.plain('#eeb93b', { metalness: 0.5, roughness: 0.3 }), [2.35 + (i % 3) * 0.44, 5, 1.7]))
    const seat = new THREE.Object3D()
    let state: any = { at: 0 }
    let [mark, party] = ['', false]
    return {
      set: (next) => {
        state = next
        const share = clamp(next.at / 0.8)
        const now = `${next.crop}${Math.round(share * 11)}`
        if (now !== mark) {
          mark = now
          kit.empty(plants)
          if (next.at > 0.06) spots.forEach(([x, z], i) => { kit.model(next.crop || 'wheat', [x + Math.sin(i * 5) * 0.08, 0, z], 1.5, plants, Math.max(0.12, Math.round(share * 11) / 11)).rotation.y = i })
        }
        const over = next.at > 0.93
        if (over && !party) kit.burst([0, 2.4, 1], ['#eeb93b', '#52734d', '#ee8d7c', '#fff3dc'], 60, 5)
        party = over
      },
      tick: (time, step) => {
        const at = state.at ?? 0
        const day = (at * 14) % 1
        sun.position.set(-3.6 + day * 7.2, 2 + Math.sin(day * Math.PI) * 2, -3)
        plants.children.forEach((plant, i) => { plant.rotation.z = Math.sin(time * 1.8 + i) * 0.05; plant.scale.setScalar(at > 0.84 ? near(plant.scale.x, 0.001, step, 2.5) : plant.scale.x) })
        man.position.y = Math.abs(Math.sin(time * 3)) * 0.05
        tractor.visible = at < 0.16
        tractor.position.x = -5 + clamp(at / 0.14) * 10
        truckload.visible = at > 0.82
        truckload.position.x = near(truckload.position.x, at > 0.82 ? 0.6 : 7, step, 2)
        const wet = state.rain && ((at > 0.24 && at < 0.36) || (at > 0.5 && at < 0.58))
        for (let i = 0; i < 90; i += 1) {
          seat.position.set(((i * 0.618) % 1) * 6 - 3, 3.6 - ((time * 3 + i * 0.29) % 3.6), ((i * 0.377) % 1) * 3.4 - 1.7)
          seat.scale.set(wet ? 0.014 : 0, wet ? 0.13 : 0, wet ? 0.014 : 0)
          seat.updateMatrix()
          rain.setMatrixAt(i, seat.matrix)
        }
        rain.instanceMatrix.needsUpdate = true
        coins.forEach((coin, i) => { coin.position.y = near(coin.position.y, at > 0.9 ? 0.04 + Math.floor(i / 3) * 0.07 : 5, step, 4); coin.visible = coin.position.y < 4.4 })
      },
    }
  },
}
