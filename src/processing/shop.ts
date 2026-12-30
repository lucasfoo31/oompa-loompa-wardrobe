import { type Pixels, alphaBounds, square } from './alpha'
import { composite } from './mask'

export type RGB = [number, number, number]

const RING = 0.03 // how wide the frame is, and how far from the item, as a share of the item's long side
const EVEN = 12 // how much a studio's background may differ from side to side
const SOLID = 128
const LIGHT = 170, COLORLESS = 25

/** A phone's screen is about twice as tall as it is wide. No camera or shop makes pictures of that shape. */
export const isScreenshot = ({ width, height }: Pixels) => height > width * 1.9

/**
 * The colors of the background. In a screenshot only a frame close to the item counts, because a shop has bars and
 * words around it. Null when too little of the background can be seen.
 */
function frame({ data, width, height }: Pixels, mask: Uint8ClampedArray) {
  const item = alphaBounds(composite({ data, width, height }, mask), SOLID)
  if (!item) return null
  const r = Math.max(2, Math.round(Math.max(item.w, item.h) * RING)), counts = [0, 1, 2].map(() => new Uint32Array(256))
  const right = item.x + item.w, bottom = item.y + item.h, far = isScreenshot({ data, width, height }) ? 2 * r : Infinity
  let free = 0
  for (let y = Math.max(0, item.y - far); y < Math.min(height, bottom + far); y++) {
    for (let x = Math.max(0, item.x - far); x < Math.min(width, right + far); x++) {
      if (y >= item.y - r && y < bottom + r && x >= item.x - r && x < right + r) continue
      const i = y * width + x
      if (mask[i] >= 16) continue
      if (data[i * 4 + 3] < 255) return null
      free++
      counts.forEach((count, c) => count[data[i * 4 + c]]++)
    }
  }
  const all = (item.w + 4 * r) * (item.h + 4 * r) - (item.w + 2 * r) * (item.h + 2 * r)
  if (free < all / 3) return null
  return (part: number) => counts.map((count) => {
    let sum = 0, v = 0
    while (v < 255 && (sum += count[v]) < free * part) v++
    return v
  }) as RGB
}

/**
 * The background of a shop's picture: plain, light and the same everywhere. Null for a photo of a floor, a bed or a
 * wall, because light in a room always falls off.
 */
export function studioColor(original: Pixels, mask: Uint8ClampedArray): RGB | null {
  const seen = frame(original, mask)
  if (!seen) return null
  const low = seen(0.03), high = seen(0.97), color = seen(0.5)
  if (high.some((v, c) => v - low[c] > EVEN)) return null
  return Math.min(...color) >= LIGHT && Math.max(...color) - Math.min(...color) <= COLORLESS ? color : null
}
/** The usual color around the item, or white when there is nothing to see. For when a person says it is a shop's. */
export const borderColor = (original: Pixels, mask: Uint8ClampedArray): RGB => frame(original, mask)?.(0.5) ?? [255, 255, 255]

const DEEP = 0.03 // a strip of shadow is narrower than this share of the item's long side
const TONES = 32

/**
 * Takes the strip of shadow off a cut-out from a shop's picture. Shadow is the background made darker. It is narrow, it
 * lies against the item on one side and below, and its tone is not found further inside. When any of that is in doubt it
 * stays, because a leftover shadow is a smaller fault than a missing piece of clothing. True when something was taken off.
 */
export function takeShadow({ data, width, height }: Pixels, background: RGB): boolean {
  const n = width * height, bounds = alphaBounds({ data, width, height }, SOLID)
  // Shoes, sunglasses and belts are wider than they are tall. A grey sole looks just like a shadow, so they are left alone.
  if (!bounds || bounds.w > bounds.h * 1.2) return false
  const deep = Math.max(4, Math.round(Math.max(bounds.w, bounds.h) * DEEP))
  const solid = (i: number) => data[i * 4 + 3] >= SOLID
  const next = (i: number) => {
    const x = i % width
    return [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width < n ? i + width : -1]
  }
  const outer = (i: number) => next(i).some((j) => j < 0 || !solid(j))
  /** How many steps from the outside a pixel lies, or 0 when that is further than a shadow reaches. */
  const rim = new Uint8Array(n)
  let edge: number[] = []
  for (let i = 0; i < n; i++) if (solid(i) && outer(i)) edge.push(i), rim[i] = 1
  for (let step = 1; step < deep; step++) {
    const further: number[] = []
    for (const i of edge) for (const j of next(i)) if (j >= 0 && !rim[j] && solid(j)) rim[j] = step + 1, further.push(j)
    edge = further
  }

  /** How dark a pixel is beside the background, in steps, or -1 when it has a color of its own. */
  const tone = (i: number) => {
    const [r, g, b] = background.map((v, c) => data[i * 4 + c] / v)
    if (Math.max(r, g, b) - Math.min(r, g, b) > 0.13) return -1
    return Math.min(TONES - 1, Math.floor(((r + g + b) / 3) * TONES))
  }
  const inside = new Uint32Array(TONES + 2)
  let whole = 0, core = 0
  for (let i = 0; i < n; i++) {
    if (!solid(i)) continue
    whole++
    if (rim[i]) continue
    core++
    inside[tone(i) + 1]++
  }
  const isShadow = Array.from({ length: TONES }, (_, t) =>
    t >= TONES * 0.18 && t < TONES * 0.85 && inside[t] + inside[t + 1] + inside[t + 2] - (t ? 0 : inside[0]) < core * 0.0025)

  const dark = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) if (solid(i) && isShadow[tone(i)]) dark[i] = 255
  // The line where a dark shirt blends into the background has the same tone, but it is only a few pixels wide.
  const thin = Math.max(1, Math.round(deep / 12))
  const touches = (group: number[], mine: Uint8Array) => group.reduce((n, i) => n + (next(i).some((j) => j >= 0 && solid(j) && mine[j] !== 2) ? 1 : 0), 0)
  const strip = square(square(dark, width, height, thin, 'min'), width, height, thin, 'max')

  // Follows each strip. It begins a little inside the item, because the edge of a shadow is soft itself.
  const soft = Math.max(4, Math.round(deep / 5)), seen = new Uint8Array(n), gone = new Uint8Array(n)
  let taken = 0
  for (let first = 0; first < n; first++) {
    if (!strip[first] || seen[first] || !rim[first] || rim[first] > soft) continue
    const group = [first], along = new Uint32Array(deep + 1)
    seen[first] = 1
    for (let k = 0; k < group.length; k++) {
      along[rim[group[k]]]++
      for (const j of next(group[k])) if (j >= 0 && !seen[j] && strip[j]) seen[j] = 1, group.push(j)
    }
    // One that runs inward instead of along the edge is part of the item, such as the fold of a collar.
    const length = Math.max(...along.slice(1, soft + 1)), depth = group.length / length
    if (depth > deep / 2 && length < depth * 2) continue
    // Shadow lies against the item. A strap or a chain hangs free, with the background on both sides.
    for (const i of group) gone[i] = 2
    if (touches(group, gone) < length / 2) { for (const i of group) gone[i] = 0; continue }
    taken += group.length
    for (const i of group) gone[i] = 1
  }
  if (!taken) return false

  if (!oneSided(gone, solid, width, height, soft)) return false

  // Slivers that only the shadow held in place, like its soft rim or the far edge of a sleeve, go with it.
  const keep = new Uint8ClampedArray(n), near = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) if (gone[i]) near[i] = 255; else if (solid(i)) keep[i] = 255
  const r = thin + 1
  const broad = square(square(keep, width, height, r, 'min'), width, height, r, 'max'), beside = square(near, width, height, r * 2, 'max')
  for (let i = 0; i < n; i++) if (gone[i] || (!broad[i] && beside[i])) data[i * 4 + 3] = keep[i] = 0
  // The new edge follows single pixels, so its corners are rounded off.
  const even = square(square(keep, width, height, thin + 1, 'mean'), width, height, thin + 1, 'mean')
  for (let i = 0; i < n; i++) if (beside[i] && even[i] < 128) data[i * 4 + 3] = 0
  // What has come loose beside the shadow was held on by it.
  const seenAt = new Uint8Array(n)
  for (let first = 0; first < n; first++) {
    if (seenAt[first] || !beside[first] || !solid(first)) continue
    const piece = [first]
    seenAt[first] = 1
    for (let k = 0; k < piece.length; k++) for (const j of next(piece[k])) if (j >= 0 && !seenAt[j] && solid(j)) seenAt[j] = 1, piece.push(j)
    if (piece.length < whole / 500) for (const i of piece) data[i * 4 + 3] = 0
  }
  return true
}

/**
 * A lamp stands on one side, so its shadow falls on the other side and below. A sole, a hem or a cuff lies only below,
 * and a border or a stripe lies on both sides.
 */
function oneSided(gone: Uint8Array, solid: (i: number) => boolean, width: number, height: number, soft: number): boolean {
  const share = (step: number, ends: (i: number) => boolean) => {
    let edge = 0, dark = 0
    for (let i = 0; i < gone.length; i++) {
      if (!solid(i) || !(ends(i) || !solid(i + step))) continue
      edge++
      for (let k = 0, j = i; k <= soft && j >= 0 && j < gone.length; k++, j -= step) if (gone[j]) { dark++; break }
    }
    return edge ? dark / edge : 0
  }
  const right = share(1, (i) => i % width === width - 1), left = share(-1, (i) => i % width === 0), below = share(width, (i) => i >= width * (height - 1))
  const side = Math.max(right, left)
  return below > 0.1 && side > 0.1 && Math.min(right, left) < side / 4
}
