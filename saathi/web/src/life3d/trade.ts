import * as THREE from 'three'
import { rupee } from '../lib/format'
import { box, clamp, near, orb, paint, tube, type Maker } from './stage'

const GOLD = { color: '#eeb93b', metalness: 0.55, roughness: 0.3 }

/** Coins of one bill: what was cut slides away, what is missing turns red and floats. */
export const bill: Maker = {
  wide: 1.25, eye: [0, 3.6, 7.4], aim: [0, 1.15, 0], sky: ['#f6e9d2', '#f7f6f2'], ground: '#d9c49a',
  make: (kit) => {
    const COUNT = 30
    const coin = new THREE.CylinderGeometry(0.62, 0.62, 0.1, 36)
    const gold = kit.plain('#eeb93b', GOLD)
    const cut = kit.plain('#c4614e', { metalness: 0.4, roughness: 0.4 })
    const gone = kit.plain('#d8443a', { transparent: true, opacity: 0.55, emissive: '#7a1510' })
    const coins = Array.from({ length: COUNT }, (_, i) => kit.shape(coin.clone(), gold, [0, 4 + i * 0.3, 0]))
    kit.model('scale', [-2.05, 0, -0.9], 1.6)
    kit.model('bag', [2.1, 0, -1], 1.2)
    const paid = kit.words('', [0, 4, 0], 0.42, kit.root, { ink: '#365333' })
    const taken = kit.words('', [1.7, 1.4, 0.6], 0.34, kit.root, { ink: '#a84535' })
    const lost = kit.words('', [-1.7, 2.6, 0.6], 0.34, kit.root, { ink: '#ffffff', back: '#c4614e' })
    let [cuts, miss] = [0, 0]
    return {
      set: ({ gross = 0, taken: off = 0, paid: got = 0 }) => {
        const missing = Math.max(0, gross - off - got)
        const part = (sum: number) => (sum > 0 && gross ? Math.max(1, Math.round((sum / gross) * COUNT)) : 0)
        cuts = part(off); miss = missing > gross * 0.002 ? part(missing) : 0
        kit.write(paid, gross ? rupee(got) : '', 0.42, { ink: '#365333' })
        kit.write(taken, cuts ? `− ${rupee(off)}` : '', 0.34, { ink: '#a84535' })
        kit.write(lost, miss ? `? ${rupee(missing)}` : '', 0.34, { ink: '#ffffff', back: '#c4614e' })
      },
      tick: (time, step) => {
        const keep = COUNT - cuts - miss
        coins.forEach((mesh, i) => {
          const away = i - keep
          const [x, y, z] = i < keep ? [Math.sin(i * 2.3) * 0.05, 0.06 + i * 0.105, Math.cos(i * 1.7) * 0.05]
            : away < cuts ? [1.7 + Math.sin(i) * 0.06, 0.06 + away * 0.105, 0.6]
              : [-1.7 + Math.sin(time * 1.2 + i) * 0.16, 1.1 + (away - cuts) * 0.2 + Math.sin(time * 2 + i) * 0.08, 0.6]
          mesh.material = i < keep ? gold : away < cuts ? cut : gone
          mesh.position.set(near(mesh.position.x, x, step, 3), near(mesh.position.y, y, step, 4), near(mesh.position.z, z, step, 3))
          mesh.rotation.z = i >= keep + cuts ? Math.sin(time * 2 + i) * 0.5 : near(mesh.rotation.z, 0, step)
        })
        paid.position.y = near(paid.position.y, 0.75 + keep * 0.105, step, 3)
        taken.position.y = 0.6 + cuts * 0.105
        lost.position.y = 1.7 + miss * 0.2
      },
    }
  },
}

/** The practice trader: face and hands follow his mood and his last move. */
export const trader: Maker = {
  eye: [0, 2.5, 6.6], aim: [0, 1.65, 0], sky: ['#f5dfc6', '#f7f6f2'], ground: '#cfb98c',
  make: (kit) => {
    const man = kit.group([0, 0, -0.5])
    const skin = '#b97a4d'
    kit.add(tube(0.78, 1.5, '#e9e1cc', '#fffaf0', 0.5), [0, 0.1, 0], man)
    kit.add(box(1.12, 0.95, 0.72, '#7a4a2c', '#935c39').translate(0, 0.62, 0), [0, 0, 0], man)
    const head = kit.group([0, 2.1, 0], man)
    kit.add(orb(0.55, skin, '#cf9364'), [0, 0, 0], head)
    kit.add(orb(0.12, skin, '#cf9364'), [0, -0.05, 0.54], head)
    ;[-1, 1].forEach((side) => kit.add(orb(0.13, skin), [side * 0.54, -0.02, 0], head))
    ;[0, 1, 2, 3].forEach((i) => kit.shape(new THREE.TorusGeometry(0.5 - i * 0.06, 0.16, 12, 36).rotateX(Math.PI / 2 + (i % 2 ? 0.16 : -0.12)), kit.plain(i % 2 ? '#e2a12e' : '#c4463a'), [0, 0.3 + i * 0.13, 0], head))
    const eyes = [-1, 1].map((side) => {
      const eye = kit.group([side * 0.2, 0.08, 0.47], head)
      kit.add(orb(0.105, '#ffffff'), [0, 0, 0], eye)
      kit.add(orb(0.055, '#2b2f33'), [0, 0, 0.075], eye)
      return eye
    })
    const brows = [-1, 1].map((side) => kit.add(paint(new THREE.CapsuleGeometry(0.035, 0.19, 4, 10).rotateZ(Math.PI / 2), '#2f2a26'), [side * 0.2, 0.27, 0.5], head))
    const mouth = kit.add(orb(0.13, '#6d2420', '#8c332c'), [0, -0.27, 0.44], head)
    ;[-1, 1].forEach((side) => kit.add(paint(new THREE.ConeGeometry(0.075, 0.34, 12).rotateZ(side * -1.35), '#2f2a26'), [side * 0.16, -0.16, 0.51], head))
    const arms = [-1, 1].map((side) => {
      const arm = kit.group([side * 0.62, 1.42, 0.05], man)
      kit.add(paint(new THREE.CapsuleGeometry(0.15, 0.62, 6, 14).translate(0, -0.36, 0), '#fffaf0'), [0, 0, 0], arm)
      kit.add(orb(0.15, skin), [0, -0.84, 0], arm)
      return arm
    })
    kit.add(box(3.3, 0.14, 1.1, '#8a5f3b', '#b07f52'), [0, 0.86, 0.85])
    ;[-1.4, 1.4].forEach((x) => kit.add(box(0.14, 0.86, 0.9, '#74502f'), [x, 0, 0.85]))
    const heap = kit.group([-1.02, 1, 0.9])
    const pile = kit.group([1.05, 1, 0.9])
    const coins = Array.from({ length: 14 }, (_, i) => kit.shape(new THREE.CylinderGeometry(0.2, 0.2, 0.055, 22), kit.plain('#eeb93b', GOLD), [(i % 2) * 0.44 - 0.22, 0, 0], pile))
    const tag = kit.words('', [1.25, 2.95, 0.2], 0.4, kit.root, { ink: '#365333' })
    let game: any = {}
    let [crop, mood, share, moved, talk] = ['', 70, 0, -9, 0]
    let clock = 0
    return {
      set: (next) => {
        if (next.move !== game.move || next.offer !== game.offer || next.round !== game.round) moved = clock
        if (next.done === 'deal' && game.done !== 'deal') kit.burst([0, 2.6, 0.8], ['#eeb93b', '#52734d', '#fff3dc'], 44, 4)
        game = next
        if (next.crop && next.crop !== crop) {
          crop = next.crop
          kit.empty(heap)
          ;[[-0.3, 0], [0.12, 0.12], [0.3, -0.2]].forEach(([x, z]) => kit.model('bag', [x, 0, z], 0.62, heap))
          kit.model(crop, [0, 0.4, 0.1], 0.66, heap)
        }
        kit.write(tag, next.offer ? rupee(next.offer) : '', 0.5, next.done === 'walk' ? { ink: '#ffffff', back: '#c4614e' } : { ink: '#365333' })
      },
      tick: (time, step) => {
        clock = time
        const since = time - moved
        mood = near(mood, game.mood ?? 70, step, 3)
        share = near(share, game.fair ? clamp((game.offer - game.fair * 0.75) / (game.fair * 0.32)) : 0.3, step, 3)
        talk = since < 2.6 ? 0.5 + Math.sin(time * 17) * 0.5 : 0
        const cross = clamp((60 - mood) / 50)
        const { move } = game
        man.position.x = near(man.position.x, game.done === 'walk' ? 4.6 : 0, step, game.done === 'walk' ? 0.8 : 4)
        man.rotation.y = near(man.rotation.y, game.done === 'walk' ? 1.45 : 0, step, 4)
        man.position.y = game.done === 'walk' ? Math.abs(Math.sin(time * 8)) * 0.08 : Math.sin(time * 1.6) * 0.012
        head.rotation.y = since < 1.6 && ['angry', 'firm', 'last'].includes(move) ? Math.sin(since * 11) * 0.34 * (1 - since / 1.6) : Math.sin(time * 0.7) * 0.08
        head.rotation.x = since < 1.6 && ['up', 'deal'].includes(move) ? Math.sin(since * 9) * 0.2 * (1 - since / 1.6) : 0
        brows.forEach((brow, i) => { brow.rotation.z = (i ? 1 : -1) * (cross * 0.62 - 0.12); brow.position.y = 0.29 - cross * 0.06 + (move === 'up' && since < 1.5 ? 0.06 : 0) })
        eyes.forEach((eye) => { eye.scale.y = time % 4.3 < 0.13 ? 0.1 : 1 - cross * 0.34 })
        mouth.scale.set(1.25 - cross * 0.4, 0.22 + talk * 0.65, 0.5)
        arms[0].rotation.set(-0.72, 0, -0.16 - talk * 0.1)
        arms[1].rotation.set(game.done === 'deal' ? -1.35 + Math.sin(time * 9) * 0.14 : -0.72 - (since < 2 ? Math.abs(Math.sin(since * 5)) * (0.5 + cross * 0.6) : 0), 0, 0.16)
        coins.forEach((mesh, i) => {
          const on = i / coins.length < 0.2 + share * 0.8
          mesh.position.y = near(mesh.position.y, on ? 0.03 + Math.floor(i / 2) * 0.062 : 3.6, step, 6)
          mesh.visible = mesh.position.y < 3.2
        })
      },
    }
  },
}

/** A shared truck: every farmer's load has its own shade. */
export const truck: Maker = {
  wide: 1.42, eye: [3.8, 3, 7], aim: [0, 1, 0], sky: ['#dfeadb', '#f7f6f2'],
  make: (kit) => {
    const SHADES = ['#52734d', '#e2a12e', '#c4614e', '#6fa9d6', '#9a7bc4', '#a9c49a', '#b9693f', '#f0b93a']
    const road = kit.shape(new THREE.BoxGeometry(13, 0.1, 3.4), kit.plain('#83827c', { roughness: 1 }), [0, -0.05, 0])
    road.castShadow = false
    const dashes = Array.from({ length: 9 }, (_, i) => kit.shape(new THREE.BoxGeometry(0.7, 0.02, 0.1), kit.plain('#f7f6f2'), [i * 1.5 - 6, 0.01, 1.15]))
    const grass = kit.shape(new THREE.BoxGeometry(13, 0.1, 2.6), kit.plain('#a9c978', { roughness: 1 }), [0, -0.04, -3])
    grass.castShadow = false
    const trees = [0, 1, 2, 3].map((i) => kit.model(i % 2 ? 'mango' : 'palm', [i * 3.4 - 5, 0, -3 - (i % 2) * 0.5], 1.9))
    const lorry = kit.group()
    kit.add(box(1.15, 1.35, 1.6, '#d0643c', '#ec8a4e'), [1.98, 0.42, 0], lorry)
    kit.shape(new THREE.BoxGeometry(0.05, 0.55, 1.3), kit.plain('#bfe0ee', { roughness: 0.15 }), [2.57, 1.32, 0], lorry)
    ;[-0.82, 0.82].forEach((z) => kit.shape(new THREE.BoxGeometry(0.6, 0.45, 0.03), kit.plain('#bfe0ee', { roughness: 0.15 }), [2.05, 1.38, z], lorry))
    kit.add(box(0.12, 0.2, 1.7, '#efe7d2'), [2.6, 0.45, 0], lorry)
    ;[-0.55, 0.55].forEach((z) => kit.add(orb(0.11, '#fff3b0'), [2.62, 0.8, z], lorry))
    kit.add(box(3.4, 0.16, 1.7, '#7a4a2c', '#93603c'), [-0.38, 0.55, 0], lorry)
    ;[-0.83, 0.83].forEach((z) => [0, 0.32].forEach((y) => kit.add(box(3.4, 0.2, 0.06, '#365333', '#52734d'), [-0.38, 0.72 + y, z], lorry)))
    const wheels = [[1.9, 0.86], [1.9, -0.86], [-0.7, 0.86], [-0.7, -0.86], [-1.5, 0.86], [-1.5, -0.86]].map(([x, z]) => {
      const wheel = kit.group([x, 0.38, z], lorry)
      kit.add(paint(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 24).rotateX(Math.PI / 2), '#2b2f33'), [0, 0, 0], wheel)
      kit.add(paint(new THREE.CylinderGeometry(0.17, 0.17, 0.26, 6).rotateX(Math.PI / 2), '#d9d4c5'), [0, 0, 0], wheel)
      return wheel
    })
    const load = kit.group([0, 0, 0], lorry)
    let crates: THREE.Mesh[] = []
    let [moving, speed, full] = [false, 0, 0]
    let before = ''
    const label = kit.words('', [-0.4, 2.75, 0], 0.4, lorry)
    return {
      set: ({ members = [], room = 40, going = false }) => {
        moving = going
        const mark = JSON.stringify([members.map((row: any) => row.qty), room])
        const total = members.reduce((sum: number, row: any) => sum + row.qty, 0)
        full = total / room
        kit.write(label, total ? `${Math.round(total * 10) / 10} / ${room} q` : '', 0.4)
        if (mark === before) return
        before = mark
        kit.empty(load)
        crates = []
        const spots = 45
        members.forEach((row: any, who: number) => {
          for (let n = Math.max(1, Math.round((row.qty / room) * spots)); n > 0 && crates.length < spots; n -= 1) {
            const at = crates.length
            const crate = kit.add(box(0.58, 0.3, 0.46, SHADES[who % SHADES.length], `#${new THREE.Color(SHADES[who % SHADES.length]).lerp(new THREE.Color('#ffffff'), 0.28).getHexString()}`), [-1.8 + (at % 5) * 0.68, 4 + at * 0.25, -0.52 + (Math.floor(at / 5) % 3) * 0.52], load)
            crate.userData.y = 0.72 + Math.floor(at / 15) * 0.33
            kit.touch(crate, String(who))
            crates.push(crate)
          }
        })
      },
      tick: (time, step) => {
        speed = near(speed, moving ? 4 : full > 0.95 ? 1.4 : 0, step, 1.2)
        crates.forEach((crate) => { crate.position.y = near(crate.position.y, crate.userData.y, step, 5) })
        wheels.forEach((wheel) => { wheel.rotation.z -= speed * step * 2.4 })
        lorry.position.y = speed > 0.1 ? Math.abs(Math.sin(time * 14)) * 0.025 : 0
        dashes.forEach((dash) => { dash.position.x -= speed * step; if (dash.position.x < -6.5) dash.position.x += 13.5 })
        trees.forEach((tree) => { tree.position.x -= speed * step * 0.8; if (tree.position.x < -7) tree.position.x += 13.6 })
      },
    }
  },
}

/** Past weeks as steps of money; the farmer walks to the week that is chosen. */
export const river: Maker = {
  wide: 1.35, eye: [0.4, 4.2, 9], aim: [0, 1.1, 0], sky: ['#e3ead6', '#f7f6f2'],
  make: (kit) => {
    const steps = kit.group()
    const man = kit.model('farmer', [0, 0, 0.1], 1.15)
    const cart = kit.model('bag', [0, 0, 0.1], 0.5)
    const tag = kit.words('', [0, 0, 0], 0.42)
    let bars: { mesh: THREE.Mesh; x: number; high: number }[] = []
    let [mark, at] = ['', 0]
    return {
      set: ({ points = [], at: chosen = 0 }) => {
        const next = JSON.stringify(points)
        if (next !== mark) {
          mark = next
          kit.empty(steps)
          kit.targets.length = 0
          const low = Math.min(...points.map((p: any) => p.price)) * 0.93
          const high = Math.max(...points.map((p: any) => p.price))
          const top = points.reduce((best: any, p: any) => (p.week > 0 && p.price > (best?.price ?? 0) ? p : best), null)
          bars = points.map((p: any, i: number) => {
            const x = (i - (points.length - 1) / 2) * (7.4 / Math.max(points.length, 9))
            const tone = p.week === 0 ? ['#a84535', '#d9725e'] : p === top && top.gain > 0 ? ['#c98f1c', '#f4c94f'] : p.week < 0 ? ['#b9b5a6', '#dedacb'] : p.gain > 0 ? ['#42633d', '#86ab74'] : ['#8a9a84', '#c4d0ba']
            const mesh = kit.add(box(6.6 / Math.max(points.length, 9), 1, 1.1, tone[0], tone[1]), [x, 0, 0], steps)
            mesh.scale.y = 0.02
            kit.touch(mesh, String(i))
            return { mesh, x, high: 0.35 + (2.3 * (p.price - low)) / (high - low || 1) }
          })
        }
        at = clamp(chosen, 0, Math.max(0, bars.length - 1))
        if (points[at]) kit.write(tag, rupee(points[at].price), 0.42, points[at].gain > 0 ? { ink: '#ffffff', back: '#52734d' } : points[at].gain < 0 ? { ink: '#ffffff', back: '#c4614e' } : {})
      },
      tick: (time, step) => {
        bars.forEach((bar, i) => { bar.mesh.scale.y = near(bar.mesh.scale.y, bar.high, step, 3 + i * 0.1) })
        const bar = bars[at]
        man.visible = cart.visible = Boolean(bar)
        if (!bar) return
        const walk = Math.abs(bar.x - man.position.x)
        man.position.x = near(man.position.x, bar.x, step, 4)
        const under = bars.reduce((best, row) => (Math.abs(row.x - man.position.x) < Math.abs(best.x - man.position.x) ? row : best), bar)
        man.position.y = near(man.position.y, under.mesh.scale.y, step, 14) + (walk > 0.05 ? Math.abs(Math.sin(time * 12)) * 0.05 : 0)
        man.rotation.y = near(man.rotation.y, walk > 0.05 ? Math.sign(bar.x - man.position.x) * 0.9 : 0, step)
        cart.position.set(man.position.x + 0.28, man.position.y + 0.02, 0.4)
        tag.position.set(man.position.x, man.position.y + 1.6, 0.1)
      },
    }
  },
}
