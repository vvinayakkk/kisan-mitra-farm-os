import * as THREE from 'three'
import * as props from './props'
import { dice } from './shapes'

export type Weather = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'heavy_rain' | 'storm' | 'hail' | 'gale' | 'heat' | 'frost' | 'snow'
const WET = ['drizzle', 'rain', 'heavy_rain', 'storm', 'hail']

/** Clouds and everything that falls from them. */
export class Sky {
  private group = new THREE.Group()
  private clouds: { mesh: THREE.Mesh; x: number; speed: number }[] = []
  private fall: { points: Float32Array; shape: THREE.BufferGeometry; speed: number } | null = null
  private flash = new THREE.PointLight('#DDE9FF', 0, 90)
  private weather: Weather = 'clear'

  constructor(scene: THREE.Scene, private half: number) {
    this.flash.position.set(4, 14, 0)
    scene.add(this.group, this.flash)
  }

  set(weather: Weather) {
    this.weather = weather
    this.group.traverse((node) => (node as THREE.Mesh).geometry?.dispose())
    this.group.clear()
    this.clouds = []
    this.fall = null
    const random = dice(5)
    const wet = WET.includes(weather)
    const count = weather === 'heat' ? 0 : ['clear', 'frost'].includes(weather) ? 3 : 8
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(props.cloud(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.9, color: weather === 'storm' || weather === 'hail' ? '#8D99A6' : wet ? '#B8C2CB' : '#FFFFFF' }))
      const x = random() * 40 - 20
      const speed = (0.25 + random() * 0.3) * (weather === 'gale' ? 7 : 1)
      mesh.position.set(x, 9.4 + random() * 2.4, random() * 30 - 18)
      mesh.scale.setScalar(0.8 + random() * 0.8)
      this.group.add(mesh)
      this.clouds.push({ mesh, x, speed })
    }
    if (!wet && weather !== 'snow') return
    const hail = weather === 'hail'
    const drops = weather === 'drizzle' ? 350 : hail ? 700 : weather === 'rain' ? 900 : 1500
    const points = new Float32Array(drops * (hail ? 3 : 6))
    for (let i = 0; i < drops; i += 1) {
      const [x, y, z] = [(random() * 2 - 1) * this.half, random() * 11, (random() * 2 - 1) * this.half]
      points.set(hail ? [x, y, z] : [x, y, z, x - 0.05, y - 0.36, z], i * (hail ? 3 : 6))
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.BufferAttribute(points, 3))
    this.group.add(hail ? new THREE.Points(shape, new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.17 })) : new THREE.LineSegments(shape, new THREE.LineBasicMaterial({ color: '#BFD6E6', transparent: true, opacity: 0.6 })))
    this.fall = { points, shape, speed: hail ? 0.34 : 0.24 }
  }

  move(time: number) {
    for (const cloud of this.clouds) cloud.mesh.position.x = ((cloud.x + time * cloud.speed + 22) % 44) - 22
    this.flash.intensity = this.weather === 'storm' && Math.sin(time * 1.3) > 0.985 ? 2600 : this.flash.intensity * 0.8
    if (!this.fall) return
    const { points, shape, speed } = this.fall
    const step = this.weather === 'hail' ? 3 : 6
    for (let i = 0; i < points.length; i += step) {
      const drop = points[i + 1] < 0 ? -11 : speed
      points[i + 1] -= drop
      if (step === 6) points[i + 4] -= drop
    }
    shape.getAttribute('position').needsUpdate = true
  }
}
