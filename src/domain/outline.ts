import type { Pixels } from '../processing/alpha'
import type { Fit } from './types'
import { DEEP } from './zip'
import type { Body } from './zipBody'

const STEEPEST = 36 // degrees
const COARSE = 140, FINE = 360 // how many lines the outline is looked at with
/** An evenly laid garment is about this much alike on both sides. One with an odd sleeve or hood is not. */
const EVEN = 0.93

/** The value that this part of the list lies below. */
function at(list: number[], part: number): number {
  const sorted = [...list].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]
}

/** The outline, turned back by `angle` degrees, as rows of ones where the garment is. */
function outline({ data, width, height }: Pixels, angle: number, lines: number) {
  const step = Math.max(1, Math.hypot(width, height) / lines), center = lines / 2
  const cos = Math.cos((angle * Math.PI) / 180), sin = Math.sin((angle * Math.PI) / 180)
  const toPhoto = (u: number, v: number) =>
    [width / 2 + ((u - center) * cos - (v - center) * sin) * step, height / 2 + ((u - center) * sin + (v - center) * cos) * step] as const
  const rows = Array.from({ length: lines }, (_, v) => Uint8Array.from({ length: lines }, (_, u) => {
    const [x, y] = toPhoto(u, v)
    return x >= 0 && y >= 0 && x < width && y < height && data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] >= 128 ? 1 : 0
  }))
  return { rows, step, toPhoto }
}

/** The upright line whose two sides are most alike, looking up to `spread` beside `about`. */
function mirrorLine(rows: Uint8Array[], about: number, spread: number) {
  let middle = about, most = 0, size = 0
  for (const row of rows) for (const on of row) size += on
  for (let twice = Math.round(2 * (about - spread)); twice <= 2 * (about + spread); twice++) {
    let alike = 0
    for (const row of rows) for (let l = Math.floor((twice - 1) / 2), r = twice - l; l >= 0 && r < row.length; l--, r++) alike += row[l] & row[r]
    if (alike > most) [middle, most] = [twice / 2, alike]
  }
  return { middle, alike: size ? (2 * most) / size : 0 }
}

/** The widest unbroken part of a row: the body, sometimes with a sleeve against it. */
function widest(row: Uint8Array) {
  let best = { left: 0, right: 0 }, start = 0
  row.forEach((on, u) => {
    if (!on) start = u + 1
    else if (u + 1 - start > best.right - best.left) best = { left: start, right: u + 1 }
  })
  return best
}
const widthOf = ({ left, right }: { left: number; right: number }) => right - left

function measure(photo: Pixels, angle: number) {
  const { rows, step, toPhoto } = outline(photo, angle, FINE)
  const wide = rows.map(widest), usual = at(wide.map(widthOf).filter(Boolean), 0.5) || 0
  const first = wide.findIndex(widthOf), hem = wide.findLastIndex((row) => widthOf(row) > 0 && widthOf(row) >= usual * 0.6) // lower down are only cuffs
  if (first < 0 || hem - first < 20) return null
  const neck = wide.findIndex((row) => widthOf(row) >= usual * 0.75)
  const low = wide.slice(Math.round(first + (hem - first) * 0.4), Math.round(first + (hem - first) * 0.96))
  return { rows, step, toPhoto, wide, first, hem, neck, low }
}

/** How far the garment is tilted, in degrees. */
function findTilt(photo: Pixels): number {
  let best = { angle: 0, alike: 0 }
  for (let angle = -STEEPEST; angle <= STEEPEST; angle += 3) {
    const { rows } = outline(photo, angle, COARSE)
    const middles = rows.map(widest).filter(widthOf).map(({ left, right }) => (left + right) / 2)
    if (!middles.length) return 0
    const { alike } = mirrorLine(rows, at(middles, 0.5), COARSE / 6)
    if (alike > best.alike) best = { angle, alike }
  }
  if (best.alike >= EVEN) return best.angle

  // An uneven outline only counts as tilted when both sides of the body lean the same way. A sleeve against one side
  // or a hood hanging to one side also look crooked, but then the other side is upright.
  let angle = 0
  for (let turn = 0; turn < 4; turn++) {
    const low = measure(photo, angle)?.low
    if (!low) return 0
    const apart = Math.max(4, Math.round(low.length * 0.12))
    const lean = (side: 'left' | 'right') => at(low.slice(apart).map((row, i) => (row[side] - low[i][side]) / apart), 0.5)
    const left = lean('left'), right = lean('right')
    if (left * right <= 0) return angle
    angle -= (Math.atan(Math.sign(left) * Math.min(Math.abs(left), Math.abs(right))) * 180) / Math.PI
    if (Math.abs(angle) > STEEPEST) return 0
  }
  return angle
}

/** The usual middle between the outermost parts of a row, which for trousers is between the legs. */
const between = (rows: Uint8Array[]) => at(rows.filter((row) => row.includes(1)).map((row) => (row.indexOf(1) + row.lastIndexOf(1) + 1) / 2), 0.5) || 0
/** The same to about half a degree, for turning a garment upright. Zips do with less. */
function findExactTilt(photo: Pixels): { angle: number; alike: number } {
  const rough = findTilt(photo)
  let best = { angle: rough, alike: 0 }
  for (let angle = rough - 2; angle <= rough + 2; angle += 0.5) {
    const { rows } = outline(photo, angle, FINE / 2)
    const { alike } = mirrorLine(rows, between(rows), FINE / 12)
    if (alike > best.alike) best = { angle, alike }
  }
  return Math.abs(best.angle) < 1 ? { ...best, angle: 0 } : best
}

const LIKELY = 0.75 // clothes are at least this much alike on both sides

/** The garment turned upright, with its middle line and how far its body reaches to each side. */
function stand(photo: Pixels, tilt: number) {
  const found = measure(photo, tilt)
  if (!found) return null
  const { rows, wide, first, hem, low } = found
  // One odd sleeve or hood cannot outweigh the rest of the garment.
  const about = at(low.map(({ left, right }) => (left + right) / 2), 0.5), spread = at(wide.slice(first, hem).map(widthOf), 0.5) / 2
  const garment = rows.slice(first, hem + 1)
  let { middle, alike } = mirrorLine(garment, about, spread)
  if (alike < LIKELY) { // the widest part of trousers is one leg, so the middle is looked for between both
    const other = mirrorLine(garment, between(garment), spread)
    if (other.alike > alike) ({ middle, alike } = other)
  }
  // Where a sleeve lies against the body, that side reaches too far out, so the nearer side counts.
  const half = Math.min(middle - at(low.map(({ left }) => left), 0.7), at(low.map(({ right }) => right), 0.3) - middle)
  const point = (u: number, v: number) => {
    const [x, y] = found.toPhoto(u + 0.5, v)
    return { x: x / photo.width, y: y / photo.height }
  }
  return { ...found, middle, alike, half, point }
}

/** Finds the middle line of a garment from its outline alone. */
export function findBody(photo: Pixels): Body | null {
  const found = stand(photo, findTilt(photo))
  if (!found) return null
  const { rows, step, first, hem, neck, middle, half, point } = found
  const inside = (v: number) => rows[v][Math.round(middle)]
  let top = first, bottom = hem
  while (top < hem && !inside(top)) top++
  while (bottom < FINE - 1 && inside(bottom + 1)) bottom++
  while (bottom > top && !inside(bottom)) bottom--
  const axis = { top: point(middle, top), bottom: point(middle, bottom + 1) }
  if (axis.bottom.y - axis.top.y < 0.2) return null
  return { axis, half: Math.min(0.45, Math.max(0.05, (half * step) / photo.width)), neck: Math.max(axis.top.y, point(middle, neck).y) }
}

const HOOD = 0.16 // of the garment's length
/** A collar is short. Anything longer above the shoulders is a hood. */
export const isHooded = ({ axis, neck }: Body) => neck - axis.top.y > HOOD * (axis.bottom.y - axis.top.y)

const FULL = 0.98 // of the photo
/** Goes up whenever clothes are measured differently, so photos measured before are measured again. */
export const FIT_VERSION = 3
/** Works out how a garment lies and where its neckline and hem are. Null when the outline is no garment's. */
export function findFit(photo: Pixels): Fit | null {
  const { angle, alike } = findExactTilt(photo), found = stand(photo, angle)
  if (!found || found.alike < LIKELY) return null
  const { rows, step, wide, first, hem, low, middle, point } = found
  const cloth = rows.reduce((sum, row) => row.reduce((n, on) => n + on, sum), 0) * step ** 2
  if (cloth > FULL * photo.width * photo.height) return null // nothing was cut out
  const half = found.half > 0 ? found.half : Math.max(...low.map(({ left, right }) => Math.max(middle - left, right - middle)))
  const part = (n: number) => (n * step) / photo.width, length = hem + 1 - first
  /** From the first to the last bit of the garment in a row, looking no further out than its body. */
  const across = (v: number, reach = half) => {
    const from = Math.max(0, Math.ceil(middle - reach)), row = rows[v].subarray(from, Math.floor(middle + reach) + 1)
    return row.includes(1) ? { left: from + row.indexOf(1), right: from + row.lastIndexOf(1) + 1 } : { left: 0, right: 0 }
  }
  let top = first
  while (top < hem && !widthOf(across(top, half * 0.75))) top++
  const at = Math.round(middle)
  let dip = top
  while (dip < hem && !rows[dip][at]) dip++
  const collar = across(Math.min(hem, top + Math.round(length * 0.025))), ends = wide[Math.max(top, hem - Math.round(length * 0.03))]
  const hood = hoodAbove(found, top, half)
  const outer = widthOf(collar), strapless = !hood && outer >= NO_SHOULDERS * 2 * half
  const width = !hood && !strapless && part(dip - top) > DEEP ? innerWidth(rows[top + Math.round(length * 0.025)], at) / (1 - (0.025 * length) / (dip - top)) : outer
  const neck = strapless ? point(middle, dip) : point((collar.left + collar.right - 1) / 2, top + hood)
  return {
    v: FIT_VERSION,
    tilt: alike >= CLEAR ? angle : agreedTilt(found, angle, half, width),
    neck: { ...neck, width: part(width), depth: hood || strapless ? 0 : part(dip - top), hood: part(hood) },
    chest: part(2 * half),
    hem: { ...point((ends.left + ends.right - 1) / 2, hem + 1), width: part(widthOf(ends)) },
  }
}

/** How far apart the two sides of a neckline are in a row, from the empty middle outward. */
const innerWidth = (row: Uint8Array, middle: number) => row.indexOf(1, middle) - row.lastIndexOf(1, middle)

const NO_SHOULDERS = 0.93 // of the chest: a neckline this wide is the upper edge of a strapless top
type Standing = NonNullable<ReturnType<typeof stand>>
/** How many rows of hood there are above the shoulders. Straps, a V-neck, a turtleneck or a slim bodice are none: a hood is
 *  whole in the middle, wide, and ends where the shoulders suddenly begin. */
function hoodAbove({ rows, wide, first, hem, neck, middle }: Standing, top: number, half: number): number {
  const length = hem + 1 - first, tall = neck - top
  if (tall <= HOOD * length || tall > 0.45 * length) return 0
  const start = Math.max(top, neck - Math.round(length * 0.1)) // from here down the shoulders spread
  const isWhole = rows.slice(top + 2, neck).every((row) => row[Math.round(middle)])
  const isWide = Math.max(...wide.slice(top, start + 1).map(widthOf)) >= 1.1 * half
  return isWhole && isWide && Math.min(...wide.slice(start, neck).map(widthOf)) < 0.8 * widthOf(wide[neck]) ? tall : 0
}

const CLEAR = 0.88 // this much alike on both sides, the angle is beyond doubt
const SAME = 0.06 // about 3 degrees
/** The tilt that the hem agrees on with the shoulders or the neckline, or 0. A swept skirt or curved legs only lean at one
 *  end, and a sleeve folded over the body can hide one shoulder. */
function agreedTilt({ rows, middle }: Standing, angle: number, half: number, neck: number): number {
  const slope = (out: number, end: 'indexOf' | 'lastIndexOf') => {
    const [left, right] = [middle - out, middle + out].map((u) => rows.map((row) => row[Math.round(u)])[end](1))
    return (right - left) / (2 * out)
  }
  const hem = slope(0.7 * half, 'lastIndexOf')
  const top = [slope(0.7 * half, 'indexOf'), slope(0.35 * neck, 'indexOf')].find((lean) => Math.abs(lean - hem) < SAME)
  const agreed = top === undefined ? 0 : angle + (Math.atan((top + hem) / 2) * 180) / Math.PI
  return Math.abs(agreed) < 1 ? 0 : agreed
}
