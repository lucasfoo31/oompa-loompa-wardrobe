import type { Crop } from '../domain/types'

/** Same shape as the browser's ImageData, so real photos and test pictures both fit. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

export function alphaBounds(img: Pixels, threshold = 16): Crop | null {
  let left = img.width, right = -1, top = img.height, bottom = -1
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] < threshold) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}

/** A real cut-out has clear areas; a few stray clear pixels do not count. */
export function hasTransparency(img: Pixels): boolean {
  let clear = 0
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 16) clear++
  return clear > (img.width * img.height) / 100
}

export function padCrop(crop: Crop, width: number, height: number, fraction: number): Crop {
  const x = Math.max(0, Math.floor(crop.x - crop.w * fraction))
  const y = Math.max(0, Math.floor(crop.y - crop.h * fraction))
  return {
    x, y,
    w: Math.min(width, Math.ceil(crop.x + crop.w * (1 + fraction))) - x,
    h: Math.min(height, Math.ceil(crop.y + crop.h * (1 + fraction))) - y,
  }
}

/** One pass of a sliding window along rows or columns, repeating the last pixel at the picture's edge. */
function slide(src: Uint8ClampedArray, width: number, height: number, r: number, down: boolean, combine: 'min' | 'max' | 'mean') {
  const out = new Uint8ClampedArray(src.length)
  const length = down ? height : width, step = down ? width : 1
  for (let line = 0; line < (down ? width : height); line++) {
    const start = down ? line : line * width
    for (let i = 0; i < length; i++) {
      let min = 255, max = 0, sum = 0
      for (let k = -r; k <= r; k++) {
        const v = src[start + Math.min(length - 1, Math.max(0, i + k)) * step]
        if (v < min) min = v
        if (v > max) max = v
        sum += v
      }
      out[start + i * step] = combine === 'min' ? min : combine === 'max' ? max : sum / (2 * r + 1)
    }
  }
  return out
}
export const square = (src: Uint8ClampedArray, width: number, height: number, r: number, combine: 'min' | 'max' | 'mean') =>
  slide(slide(src, width, height, r, false, combine), width, height, r, true, combine)

const VISIBLE = 16
const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]]

/**
 * Marks the thin parts (chains, straps, the arms of sunglasses) that trimming wiped out. A pixel is lost when growing
 * the trimmed shape again does not bring it back. Little bumps on an ordinary edge are lost too, and should be: a
 * group of lost pixels only counts as a part if it reaches away from what is left, or joins two pieces of it.
 */
function thinParts(before: Uint8ClampedArray, after: Uint8ClampedArray, width: number, height: number, r: number) {
  const grown = square(after, width, height, r, 'max')
  const lost = new Uint8Array(before.length)
  const kept = before.slice()
  let any = false
  for (let i = 0; i < before.length; i++) {
    if (before[i] < VISIBLE || grown[i] >= before[i] * 0.75) continue
    lost[i] = 1
    kept[i] = 0
    any = true
  }
  if (!any) return null
  const nearby = square(kept, width, height, r, 'max')

  /** Walks from a lost pixel through the item: is there something equally solid that was not lost? */
  const meets = (i: number, dx: number, dy: number) => {
    let x = i % width, y = (i - x) / width
    for (let step = 0; step < 2 * r; step++) {
      x += dx
      y += dy
      if (x < 0 || y < 0 || x >= width || y >= height) return false
      const j = y * width + x
      if (before[j] < VISIBLE) return false
      if (kept[j] >= before[i] * 0.75) return true
    }
    return false
  }

  const strongest = before.reduce((most, v) => Math.max(most, v), 0)
  const touchesItem = (i: number) => {
    const x = i % width, y = (i - x) / width
    for (let ny = Math.max(0, y - GAP); ny <= Math.min(height - 1, y + GAP); ny++)
      for (let nx = Math.max(0, x - GAP); nx <= Math.min(width - 1, x + GAP); nx++)
        if (kept[ny * width + nx] >= strongest / 2) return true
    return false
  }

  const groups: Group[] = []
  for (let first = 0; first < lost.length; first++) {
    if (lost[first] !== 1) continue
    const pixels = [first]
    lost[first] = 2
    const box = { left: width, right: 0, top: height, bottom: 0 }
    let reaches = false, joins = false, joined = false, peak = 0
    for (let n = 0; n < pixels.length; n++) {
      const i = pixels[n], x = i % width, y = (i - x) / width
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
      peak = Math.max(peak, before[i])
      reaches ||= nearby[i] < before[i] * 0.75
      joined ||= nearby[i] >= strongest / 2
      joins ||= DIRECTIONS.some(([dx, dy]) => meets(i, dx, dy) && meets(i, -dx, -dy))
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx
          if (lost[next] !== 1) continue
          lost[next] = 2
          pixels.push(next)
        }
      }
    }
    if (!joins && (!reaches || longSide(box) < r + 1)) continue
    if (!joined && peak < strongest / 2) continue // a faint hair on its own is dirt, not clothing
    groups.push({ pixels, box, belongs: joined || pixels.some(touchesItem) })
  }

  const parts = new Uint8ClampedArray(before.length)
  const real = withoutSpecks(groups, boxOf(kept, width, height, strongest / 2))
  for (const { pixels } of real) for (const i of pixels) parts[i] = 255
  return real.length ? parts : null
}

type Box = { left: number; right: number; top: number; bottom: number }
type Group = { pixels: number[]; box: Box; belongs: boolean }

const GAP = 8 // pieces this close together are one thing, such as a chain that is broken in the cut-out
const longSide = (box: Box) => Math.max(box.right - box.left, box.bottom - box.top)

function boxOf(alpha: Uint8ClampedArray, width: number, height: number, least: number): Box {
  const box = { left: width, right: 0, top: height, bottom: 0 }
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < least) continue
    const x = i % width, y = (i - x) / width
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
  }
  return box
}

/** Drops thin things that lie apart from the item and are tiny beside it, because one hair can double the picture's size. */
function withoutSpecks(groups: Group[], item: Box): Group[] {
  const cluster = groups.map((_, i) => i)
  const find = (i: number): number => (cluster[i] === i ? i : (cluster[i] = find(cluster[i])))
  const near = (a: Box, b: Box) =>
    a.left - b.right <= GAP && b.left - a.right <= GAP && a.top - b.bottom <= GAP && b.top - a.bottom <= GAP
  for (let i = 0; i < groups.length; i++)
    for (let j = 0; j < i; j++) if (near(groups[i].box, groups[j].box)) cluster[find(i)] = find(j)

  const whole = new Map<number, { box: Box; belongs: boolean }>()
  groups.forEach(({ box, belongs }, i) => {
    const so = whole.get(find(i)) ?? { box, belongs: false }
    whole.set(find(i), {
      belongs: so.belongs || belongs,
      box: {
        left: Math.min(so.box.left, box.left), right: Math.max(so.box.right, box.right),
        top: Math.min(so.box.top, box.top), bottom: Math.max(so.box.bottom, box.bottom),
      },
    })
  })
  const largest = Math.max(longSide(item), ...[...whole.values()].map(({ box }) => longSide(box)))
  return groups.filter((_, i) => {
    const { box, belongs } = whole.get(find(i))!
    return belongs || longSide(box) >= largest / 20
  })
}

/**
 * Removes the outer rim, where the floor's color bleeds into the clothing, then softens the new edge.
 * Parts too thin to lose a rim keep the edge they had.
 */
export function trimEdge(img: Pixels, radius: number): void {
  const { data, width, height } = img
  const before = new Uint8ClampedArray(width * height)
  for (let i = 0; i < before.length; i++) before[i] = data[i * 4 + 3]
  const after = square(square(before, width, height, radius, 'min'), width, height, 1, 'mean')
  const reach = radius + 1 // how far trimming and softening together eat into an edge
  const parts = thinParts(before, after, width, height, reach)
  // A little beyond each part is kept as well, so that it stays joined to the rest.
  const keep = parts && square(parts, width, height, reach, 'max')
  for (let i = 0; i < before.length; i++) data[i * 4 + 3] = keep?.[i] ? before[i] : Math.min(before[i], after[i])
}

const REACH = 12 // pixels, more than the blocks that a compressed picture stores its colors in

/** Gives the hidden pixels around the cloth its color. Saved pictures mix the colors of neighbors, hidden ones too, and the old background would show as a thin rim. */
export function spreadColor({ data: from, width, height }: Pixels): Pixels {
  const data = from.slice(), known = Uint8Array.from({ length: width * height }, (_, i) => (from[i * 4 + 3] ? 1 : 0))
  const around = (i: number) => {
    const x = i % width, list: number[] = []
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const j = i + v * width + u
      if ((u || v) && x + u >= 0 && x + u < width && j >= 0 && j < known.length) list.push(j)
    }
    return list
  }
  let edge: number[] = []
  for (let i = 0; i < known.length; i++) if (known[i] && around(i).some((j) => !known[j])) edge.push(i)
  for (let step = 0; step < REACH && edge.length; step++) {
    const next = [...new Set(edge.flatMap((i) => around(i).filter((j) => !known[j])))]
    for (const i of next) {
      const beside = around(i).filter((j) => known[j])
      for (let c = 0; c < 3; c++) data[i * 4 + c] = beside.reduce((sum, j) => sum + data[j * 4 + c], 0) / beside.length
    }
    for (const i of next) known[i] = 1
    edge = next
  }
  return { data, width, height }
}
