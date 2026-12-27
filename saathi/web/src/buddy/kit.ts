import * as THREE from 'three'

/** Height is z and the character looks towards minus y; the scene turns the whole thing upright. */
export type Spot = [number, number, number]
type Size = number | Spot

export const COLORS = {
  red: '#c4463a', cream: '#fff3dc', leaf: '#79a862', fresh: '#a2cb84', stem: '#5f8352', dark: '#2b2f33', soft: '#3e444a', steel: '#c6cbd0', gold: '#f0b93a',
  blue: '#6fa9d6', drop: '#8ccbf0', paper: '#fffdf6', wood: '#c48b52', soil: '#6b4630', tomato: '#db3e2e', cloud: '#f4f6f8', pink: '#ee8d7c', sun: '#f5c542',
  violet: '#9a7bc4', orange: '#ee8a3a', navy: '#2d4a86', clay: '#b9693f', melon: '#e8584f', ice: '#f7c6cf',
}
export type Color = keyof typeof COLORS

const SHINY: Color[] = ['gold', 'drop', 'tomato', 'steel']
const GLOWING: Color[] = ['sun']
const materials = new Map<string, THREE.MeshStandardMaterial>()

export function matte(color: Color | string, alpha = 1): THREE.MeshStandardMaterial {
  const key = `${color}${alpha}`
  const known = materials.get(key)
  if (known) return known
  const value = COLORS[color as Color] ?? color
  const made = new THREE.MeshStandardMaterial({ color: value, roughness: SHINY.includes(color as Color) ? 0.25 : 0.7, transparent: alpha < 1, opacity: alpha, depthWrite: alpha === 1, side: THREE.DoubleSide })
  if (GLOWING.includes(color as Color)) made.emissive.set(value).multiplyScalar(0.55)
  materials.set(key, made)
  return made
}

/** A group that owns simple shapes. */
export class Part extends THREE.Group {
  part(at: Spot = [0, 0, 0]): Part {
    const made = new Part()
    made.position.set(...at)
    this.add(made)
    return made
  }

  mesh(shape: THREE.BufferGeometry, color: Color | string | THREE.Material, at: Spot = [0, 0, 0]): THREE.Mesh {
    const made = new THREE.Mesh(shape, color instanceof THREE.Material ? color : matte(color))
    made.position.set(...at)
    this.add(made)
    return made
  }

  ball(color: Color | string | THREE.Material, at: Spot, size: Size, detail = 24): THREE.Mesh {
    const made = this.mesh(new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)).rotateX(Math.PI / 2), color, at)
    if (typeof size === 'number') made.scale.setScalar(size)
    else made.scale.set(...size)
    return made
  }

  box(color: Color | string, at: Spot, size: Spot): THREE.Mesh {
    return this.mesh(new THREE.BoxGeometry(...size), color, at)
  }

  rod(color: Color | string, from: Spot, to: Spot, wide: number, end = wide): THREE.Mesh {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const along = b.clone().sub(a)
    const made = this.mesh(new THREE.CylinderGeometry(end, wide, along.length(), 24), color)
    made.position.copy(a.add(b).multiplyScalar(0.5))
    made.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
    return made
  }

  tube(color: Color | string, points: Spot[], wide: number, closed = false): THREE.Mesh {
    const line = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed)
    return this.mesh(new THREE.TubeGeometry(line, points.length * 6, wide, 8, closed), color)
  }

  ring(color: Color | string | THREE.Material, at: Spot, radius: number, wide: number): THREE.Mesh {
    return this.mesh(new THREE.TorusGeometry(radius, wide, 14, 56), color, at)
  }

  /** A leaf that grows upwards from its base. */
  blade(color: Color | string, wide: number, tall: number): THREE.Mesh {
    const points: number[] = []
    const faces: number[] = []
    for (let i = 0; i <= 14; i += 1) {
      const u = i / 14
      const half = i === 0 || i === 14 ? 0.002 : wide * Math.sin(Math.PI * u ** 0.75) ** 0.9
      for (let j = 0; j <= 6; j += 1) {
        const x = (j / 3 - 1) * half
        points.push(x, -0.3 * tall * u * u + Math.abs(x) * 0.35, u * tall)
        if (i < 14 && j < 6) faces.push(i * 7 + j, i * 7 + j + 1, i * 7 + j + 8, i * 7 + j, i * 7 + j + 8, i * 7 + j + 7)
      }
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    shape.setIndex(faces)
    shape.computeVertexNormals()
    return this.mesh(shape, color)
  }

  flat(color: Color | string, outline: [number, number][], thick = 0.05): THREE.Mesh {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
    return this.mesh(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }).rotateX(Math.PI / 2), color)
  }

  star(color: Color | string, size: number): THREE.Mesh {
    return this.flat(color, Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? size * 0.45 : size
      return [r * Math.sin((i * Math.PI) / 5), r * Math.cos((i * Math.PI) / 5)] as [number, number]
    }))
  }

  heart(color: Color | string, size: number): THREE.Mesh {
    return this.flat(color, Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2
      return [size * Math.sin(a) ** 3, (size / 16) * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] as [number, number]
    }))
  }

  note(color: Color | string): Part {
    const made = this.part()
    made.ball(color, [0, 0, 0], [0.075, 0.05, 0.058], 14)
    made.rod(color, [0.06, 0, 0], [0.06, 0, 0.27], 0.015)
    made.tube(color, [[0.06, 0, 0.27], [0.12, 0, 0.22], [0.15, 0, 0.15]], 0.017)
    return made
  }

  clear(): this {
    this.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose() })
    return super.clear()
  }
}

export const TAU = Math.PI * 2
export const wave = (x: number) => Math.sin(TAU * x)
export const swing = (x: number) => Math.cos(TAU * x)
/** The part after the point, also right for numbers below zero. */
export const part = (x: number) => ((x % 1) + 1) % 1
export const limit = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
/** 0 before a, 1 after b, smooth between. */
export const ease = (x: number, a: number, b: number) => {
  const u = limit((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
/** Grows in, stays, shrinks out, over a life from 0 to 1. */
export const life = (u: number, soft = 6) => limit(Math.min(u * soft, (1 - u) * soft))
export const hop = (u: number) => 4 * u * (1 - u)
