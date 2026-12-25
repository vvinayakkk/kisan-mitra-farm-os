import type { Scan } from './types'

type Box = Scan['boxes'][number]
const GRID = 96

/** Which cells of a small square copy of the photo are plant. Damage inside the leaf counts as plant; what reaches the photo edge without being leaf coloured does not. */
export function leafCells(pixels: Uint8ClampedArray, size: number): boolean[] | null {
  const green = Array.from({ length: size * size }, (_, i) => {
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    const high = Math.max(r, g, b)
    return high > 24 && (high - Math.min(r, g, b)) / high > 0.2 && g > b * 1.12 && g > r * 0.82
  })
  const outside = new Array<boolean>(size * size).fill(false)
  const open: number[] = []
  const visit = (x: number, y: number) => {
    const i = y * size + x
    if (x < 0 || y < 0 || x >= size || y >= size || green[i] || outside[i]) return
    outside[i] = true
    open.push(i)
  }
  for (let i = 0; i < size; i++) { visit(i, 0); visit(i, size - 1); visit(0, i); visit(size - 1, i) }
  while (open.length) {
    const i = open.pop()!
    const [x, y] = [i % size, Math.floor(i / size)]
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1)
  }
  const share = outside.filter(Boolean).length / outside.length
  return share < 0.04 || share > 0.85 ? null : outside.map((out) => !out)
}

/** Cells that are yellow, brown, pale or very dark instead of healthy green. */
export function hurtCells(pixels: Uint8ClampedArray, size: number): boolean[] {
  return Array.from({ length: size * size }, (_, i) => {
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    return r > g * 0.93 || Math.max(r, g, b) < 45
  })
}

/** Without the boxes that show only healthy leaf, unless that would leave none. */
export function onDamage(boxes: Box[], hurt: boolean[], size: number): Box[] {
  const unit = 1000 / size
  const kept = boxes.filter((box) => {
    let [all, bad] = [0, 0]
    for (let y = Math.floor(box.y / unit); y < (box.y + box.h) / unit && y < size; y++) for (let x = Math.floor(box.x / unit); x < (box.x + box.w) / unit && x < size; x++) { all++; if (hurt[y * size + x]) bad++ }
    return bad / all > 0.12
  })
  return kept.length ? kept : boxes
}

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0
}

/** Boxes pulled in to the leaf; one that is mostly background, or repeats another, is dropped. */
export function fitBoxes(boxes: Box[], cells: boolean[] | null, size: number): Box[] {
  const unit = 1000 / size
  const fitted = boxes.flatMap((box) => {
    if (!cells) return [box]
    const range = (from: number, length: number) => [Math.max(0, Math.floor(from / unit)), Math.min(size - 1, Math.ceil((from + length) / unit) - 1)]
    const [[x1, x2], [y1, y2]] = [range(box.x, box.w), range(box.y, box.h)]
    let [left, top, right, bottom, count] = [size, size, -1, -1, 0]
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) if (cells[y * size + x]) {
      count++
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
    if (count < 0.4 * (x2 - x1 + 1) * (y2 - y1 + 1)) return []
    const x = Math.max(box.x, left * unit)
    const y = Math.max(box.y, top * unit)
    return [{ ...box, x, y, w: Math.min(box.x + box.w, (right + 1) * unit) - x, h: Math.min(box.y + box.h, (bottom + 1) * unit) - y }]
  })
  return fitted.filter((box, i) => !fitted.some((other, j) => j !== i && overlap(box, other) > 0.6 && (box.w * box.h > other.w * other.h || (box.w * box.h === other.w * other.h && j < i))))
}

export function readLeaf(image: HTMLImageElement): { cells: boolean[] | null; hurt: boolean[]; size: number } {
  const canvas = Object.assign(document.createElement('canvas'), { width: GRID, height: GRID })
  const paint = canvas.getContext('2d', { willReadFrequently: true })!
  paint.drawImage(image, 0, 0, GRID, GRID)
  const pixels = paint.getImageData(0, 0, GRID, GRID).data
  return { cells: leafCells(pixels, GRID), hurt: hurtCells(pixels, GRID), size: GRID }
}
