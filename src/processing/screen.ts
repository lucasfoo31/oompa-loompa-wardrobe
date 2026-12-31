import type { Pixels } from './alpha'
import type { RGB } from './shop'

const RING = 0.02 // the frame around the picture that is looked at, as a share of its long side
const ALIKE = 0.055 // how far the tint of the background may wander
const CLOTH = 0.17, CLEAR = 0.045 // how far a tint is from the background's when it is surely cloth, and surely not

/** A color without its brightness, so a shadow on the background is still the background. */
const tint = (r: number, g: number, b: number): RGB => { const all = r + g + b + 1; return [r / all, g / all, b / all] }
const apart = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** The flat green or pink that an AI was asked to put behind the clothes. Null for any other picture. */
export function screenColor({ data, width, height }: Pixels): RGB | null {
  const r = Math.max(1, Math.round(Math.max(width, height) * RING)), seen: RGB[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (x >= r && y >= r && x < width - r && y < height - r) { x = width - r - 1; continue }
    const i = (y * width + x) * 4
    if (data[i + 3] < 255) return null
    seen.push([data[i], data[i + 1], data[i + 2]])
  }
  const color = [0, 1, 2].map((c) => middle(seen.map((p) => p[c]))) as RGB, [red, green, blue] = color
  const isGreen = green > 90 && green > 1.6 * Math.max(red, blue), isPink = red > 150 && blue > 90 && Math.min(red, blue) > 1.4 * green
  if (!isGreen && !isPink) return null
  const own = tint(...color)
  return seen.filter((p) => apart(tint(...p), own) < ALIKE).length > seen.length * 0.95 ? color : null
}

/** The largest connected piece of cloth. Everything else on the background is a speck or a button. */
function largest(solid: Uint8Array, width: number, height: number): Uint8Array {
  const group = new Int32Array(width * height), todo = new Int32Array(width * height)
  let best = 0, most = 0, now = 0
  for (let start = 0; start < solid.length; start++) {
    if (!solid[start] || group[start]) continue
    let count = 0, end = 1
    todo[0] = start
    group[start] = ++now
    while (count < end) {
      const i = todo[count++], x = i % width
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (j >= 0 && j < solid.length && solid[j] && !group[j]) {
        group[j] = now
        todo[end++] = j
      }
    }
    if (count > most) [best, most] = [now, count]
  }
  return Uint8Array.from(group, (g) => (g && g === best ? 1 : 0))
}

/** Each value becomes the mean of itself and its eight neighbors. */
function calm(from: Float32Array, width: number, height: number): Float32Array<ArrayBuffer> {
  const to = new Float32Array(from.length)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) sum += from[Math.min(height - 1, Math.max(0, y + v)) * width + Math.min(width - 1, Math.max(0, x + u))]
    to[y * width + x] = sum / 9
  }
  return to
}

/** Cuts clothes out of a flat green or pink background, with soft edges in the color of the cloth. Null when there is no such background. */
export function cutScreen(picture: Pixels): Pixels | null {
  const back = screenColor(picture)
  if (!back) return null
  const { width, height } = picture, n = width * height, data = picture.data.slice(), own = tint(...back)
  let part = new Float32Array(n) // how much of a pixel is cloth
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (apart(tint(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), own) - CLEAR) / (CLOTH - CLEAR)))
    part[i] = t * t * (3 - 2 * t)
  }
  // A JPEG keeps colors in blocks of two pixels, which makes the edge of dark cloth jagged.
  part = calm(calm(part, width, height), width, height)
  const cloth = largest(Uint8Array.from(part, (p) => (p > 0.5 ? 1 : 0)), width, height)
  const around = (i: number, r: number, test: (j: number) => boolean) => {
    const x = i % width, y = Math.floor(i / width)
    for (let v = Math.max(0, y - r); v <= Math.min(height - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(width - 1, x + r); u++) if (test(v * width + u)) return true
    return false
  }
  const isEdge = (i: number) => !cloth[i] || part[i] < 0.97
  const inner = Uint8Array.from(cloth, (c, i) => (c && !around(i, 2, isEdge) ? 1 : 0)), green = back[1] > back[0]
  for (let i = 0; i < n; i++) {
    const a = i * 4
    // Half a pixel in, because the outermost one still has some of the background in it.
    data[a + 3] = cloth[i] ? Math.round(255 * Math.min(1, (part[i] - 0.5) / 0.38)) : 0
    if (!cloth[i] || inner[i]) continue
    // Near the edge the color comes from the cloth just inside. A thin thread has no inside, and only loses the background's tint.
    const sum = [0, 0, 0], x = i % width, y = Math.floor(i / width)
    let count = 0
    for (let v = Math.max(0, y - 4); v <= Math.min(height - 1, y + 4); v++) for (let u = Math.max(0, x - 4); u <= Math.min(width - 1, x + 4); u++) if (inner[v * width + u]) {
      for (let c = 0; c < 3; c++) sum[c] += picture.data[(v * width + u) * 4 + c]
      count++
    }
    const light = (data[a] + data[a + 1] + data[a + 2]) / 3
    for (let c = 0; c < 3; c++) data[a + c] = count ? sum[c] / count : light
    // Between loose threads the background shines through.
    if (green) data[a + 1] = Math.min(data[a + 1], 1.1 * Math.max(data[a], data[a + 2]))
  }
  return { data, width, height }
}
