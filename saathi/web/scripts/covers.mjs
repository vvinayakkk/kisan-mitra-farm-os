// Draws the pictures on the home tiles from the app's own 3D models: `node scripts/covers.mjs [id ...]` with the dev server on 5190.
import puppeteer from 'puppeteer-core'
import { writeFileSync } from 'node:fs'

const [SIDE, OUT] = [440, new URL('../public/covers/', import.meta.url).pathname]
// [model, x, y, z, size, turn]
const MADE = {
  market: { sky: ['#ffe0a8', '#fff4dc'], ground: '#e9c98c', rows: [['mandi', -0.75, 0, -0.5, 2.1, 0.35], ['scale', 1.05, 0, 0.55, 1.35, -0.4], ['crate', 0.15, 0, 1.25, 1, 0.3], ['vegetables', -0.95, 0, 1.35, 1, 0]] },
  land: { sky: ['#bfe3ee', '#eef6e4'], ground: '#9dbf63', rows: [['tree', -1.7, 0, -0.9, 1.7, 0], ['house', 1.5, 0, -1, 1.5, -0.5], ['wheat', -0.7, 0, 0.7, 1.1, 0], ['wheat', 0, 0, 0.7, 1.1, 1], ['wheat', 0.7, 0, 0.7, 1.1, 2], ['wheat', -0.7, 0, 1.4, 1.1, 3], ['wheat', 0, 0, 1.4, 1.1, 0.5], ['wheat', 0.7, 0, 1.4, 1.1, 1.5], ['tractor', 1.6, 0, 1, 0.9, -0.5]] },
  doctor: { sky: ['#d9ecc6', '#f5faec'], rows: [['sickleaf', -0.25, 0.05, 0, 2.1, 0.25], ['lens', 0.85, 0.2, 0.9, 1.75, -0.3], ['beetle', -1.25, 0, 1.2, 0.95, 0.6]], look: [[0.4, 2, 6.2], [0.1, 1.15, 0]] },
  exchange: { sky: ['#ffd0b8', '#fff1e6'], ground: '#e6b592', rows: [['trolley', 1.35, 0, -0.8, 1.35, 0.5], ['handshake', -0.45, 0, 0.75, 2, 0.1], ['sheep', 1.45, 0, 1.15, 1, -0.6]] },
  schemes: { sky: ['#cfdcf6', '#f1f4fd'], ground: '#c4cfe6', rows: [['bank', -0.3, 0, -0.3, 2.3, 0.3], ['rupee', 1.35, 0, 1, 1.25, -0.35], ['shield', -1.55, 0, 1.15, 1.1, 0.4]] },
  weather: { sky: ['#7fbfe6', '#dff1fb'], rows: [['sun', 0.85, 1.25, -0.6, 1.7, 0], ['rain', -0.55, 0.35, 0.4, 2, 0.2]], look: [[0, 1.8, 6.4], [0.05, 1.4, 0]] },
  crops: { sky: ['#cfe8a8', '#f3f9e2'], ground: '#a9784f', rows: [['sprout', -1.55, 0, 0.6, 0.95, 0], ['tomato', -0.25, 0, 0.1, 1.55, 0.4], ['maize', 1.25, 0, -0.3, 2.2, 1]] },
  calendar: { sky: ['#ffe3d3', '#fff6ef'], rows: [['calendar', -0.2, 0, 0, 2.2, 0.35], ['clock', 1.25, 0, 0.95, 1.25, -0.4]] },
  money: { sky: ['#fbe08f', '#fff7da'], ground: '#f0cf6f', rows: [['rupee', -0.75, 0, 0, 2.1, 0.35], ['coins', 0.95, 0, 0.6, 2, 0.1]] },
  diary: { sky: ['#dfd3f0', '#f7f3fc'], rows: [['book', -0.1, 0, 0, 2.1, 0.45], ['sprout', 1.45, 0, 0.6, 1.05, 0]] },
  forms: { sky: ['#cfe6ea', '#f1f9fa'], rows: [['form', -0.35, 0, 0, 2.15, 0.35], ['check', 1.15, 0, 0.85, 1.35, -0.25]] },
  alerts: { sky: ['#ffc7b5', '#fff1ea'], rows: [['growth', -0.35, 0, 0, 2.3, 0.15], ['rupee', 1.3, 0, 0.9, 1.15, -0.3]] },
  near: { sky: ['#ccdcae', '#f1f6e4'], ground: '#a9bf7a', rows: [['house', -1.45, 0, 0.7, 1.35, 0.5], ['tomato', 0.1, 0, 0.9, 1, 0], ['sickleaf', 1.25, 0, -0.4, 1.7, -0.3], ['beetle', 0.4, 0, -0.9, 0.9, 0.4], ['warning', 1.75, 0, 1.05, 0.95, -0.4]] },
  tools: { sky: ['#d5dfc8', '#f4f7ee'], rows: [['urea', -1, 0, 0.1, 1.75, 0.3], ['scale', 0.55, 0, 0.5, 1.7, -0.1], ['flask', 1.7, 0, 0.9, 1.05, 0]] },
  profile: { sky: ['#dcebc9', '#f5faee'], ground: '#a9c49a', rows: [['farmer', -0.2, 0, 0, 2.5, 0.2], ['cow', 1.35, 0, 0.3, 1.3, -0.5]] },
  call: { sky: ['#a9c49a', '#e3f0d6'], rows: [['phone', -0.35, 0, 0.2, 2.2, 0.35], ['sickleaf', 1.2, 0, 0.3, 1.5, -0.5]] },
}
// Rows of a field from space: greener in the middle, one dry corner.
const cells = Array.from({ length: 144 }, (_, i) => { const [x, z] = [i % 12, Math.floor(i / 12)]; return x < 4 && z > 7 ? 0.22 : 0.5 + 0.3 * Math.sin(x * 0.5) * Math.cos(z * 0.4) })
const LIFE = {
  bill: ['bill', { gross: 40000, taken: 2350, paid: 36400 }], haggle: ['trader', {}], truck: ['truck', { room: 40, members: [{ qty: 14 }, { qty: 9 }, { qty: 8 }] }], health: ['health', { cells, size: 12, weak: '', level: '' }],
  label: ['packet', { kind: 'pesticide', name: '', danger: 4, level: 'stop' }], claim: ['loss', { crop: 'wheat', cause: 'hail', share: 60, left: 60 }], radio: ['radio', { playing: true, share: 0.5 }],
  talk: ['talking', { crop: 'tomato', share: 0.8, mood: 'happy', speaking: true, poke: 0 }], family: ['home', { people: 3, sees: ['money', 'work'] }], school: ['school', { art: 'seed', crop: 'wheat', title: 'ABC', total: 6, badges: 3, score: '' }],
  story: ['season', { at: 0.7, crop: 'wheat' }], walk: ['stroll', { crop: 'cotton', share: 0.9, hour: 10, pins: [] }],
}

const ids = process.argv.slice(2)
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage()
page.on('pageerror', (error) => console.log(String(error).slice(0, 200)))
await page.goto(process.env.APP ?? 'http://127.0.0.1:5190/app/', { waitUntil: 'domcontentloaded' })
for (const id of [...Object.keys(MADE), ...Object.keys(LIFE)].filter((name) => !ids.length || ids.includes(name))) {
  const data = await page.evaluate(async (id, made, life, side) => {
    const base = '/app/src/life3d/'
    const { LifeStage } = await import(`${base}stage.ts`)
    let [maker, state] = [null, {}]
    if (life) {
      const all = Object.assign({}, ...await Promise.all(['trade', 'field', 'village', 'stroll'].map((name) => import(`${base}${name}.ts`))))
      ;[maker, state] = [all[life[0]], life[1]]
    } else {
      const [eye, aim] = made.look ?? [[0.6, 2.9, 6.6], [0.05, 0.85, 0.1]]
      maker = { eye, aim, sky: made.sky, ground: made.ground, wide: 1, make: (kit) => { made.rows.forEach(([name, x, y, z, size, turn]) => { const mesh = kit.model(name, [x, y, z], size, undefined, 0.9); mesh.rotation.y = turn }); return { set: () => undefined } } }
    }
    const host = Object.assign(document.createElement('div'), { style: `position:fixed;inset:0 auto auto 0;width:${side}px;height:${side}px;z-index:99` })
    document.body.append(host)
    const stage = new LifeStage(host, maker, state)
    await new Promise((done) => setTimeout(done, 1500))
    return new Promise((done) => { stage.onDrawn = () => {
      stage.onDrawn = () => undefined
      const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side })
      const brush = canvas.getContext('2d')
      const colors = getComputedStyle(host).backgroundImage.match(/rgba?\([^)]+\)/g)
      const sky = brush.createLinearGradient(0, 0, 0, side)
      colors.forEach((color, i) => sky.addColorStop(i / (colors.length - 1), color))
      brush.fillStyle = sky; brush.fillRect(0, 0, side, side)
      brush.drawImage(stage.renderer.domElement, 0, 0, side, side)
      const url = canvas.toDataURL('image/webp', 0.86)
      stage.dispose(); host.remove(); done(url)
    } })
  }, id, MADE[id], LIFE[id], SIDE)
  writeFileSync(`${OUT}${id}.webp`, Buffer.from(data.split(',')[1], 'base64'))
}
await browser.close()
