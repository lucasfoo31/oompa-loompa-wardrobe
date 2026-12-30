import { type Field, type V3, clamp, curve, limb, melt, mix, profile, smooth, trim } from './field'
import type { Part } from './parts'
import type { BodyShape } from './shape'
import { surface } from './surface'

// A white low-top with a thick cupsole, modelled on the Air Force 1. Everything is drawn for a shoe
// of LENGTH metres and scaled to the foot. `t` runs from the heel (0) to the toe (1); +x is the outer side.
const LENGTH = 0.303
const BACK = -0.068 // the back of the heel, measured from the ankle

type P2 = [number, number]
const OUTER: P2[] = [[0, 0.0155], [0.012, 0.0215], [0.04, 0.031], [0.1, 0.038], [0.2, 0.0415], [0.35, 0.041], [0.5, 0.0438], [0.64, 0.051], [0.74, 0.0525], [0.84, 0.0475], [0.92, 0.0375], [0.965, 0.0265], [0.99, 0.0145], [1, 0.004]]
const INNER: P2[] = [[0, 0.0155], [0.012, 0.0215], [0.04, 0.031], [0.1, 0.0375], [0.2, 0.0405], [0.35, 0.038], [0.5, 0.0375], [0.64, 0.044], [0.74, 0.0465], [0.84, 0.0435], [0.92, 0.036], [0.965, 0.0265], [0.99, 0.0155], [1, 0.004]]
const TOP: P2[] = [[0, 0.103], [0.06, 0.102], [0.2, 0.1], [0.34, 0.121], [0.42, 0.119], [0.52, 0.1055], [0.64, 0.0855], [0.74, 0.0745], [0.85, 0.0675], [0.94, 0.0605], [1, 0.054]]
const FLANK: P2[] = [[0, 0.012], [0.15, 0.012], [0.3, 0.022], [0.42, 0.035], [0.6, 0.041], [0.75, 0.043], [1, 0.034]]
const SOLE_TOP: P2[] = [[0, 0.036], [0.3, 0.033], [0.65, 0.0285], [1, 0.029]]

/** Signed distance to a closed outline, negative inside. */
function outline(points: P2[]): (x: number, y: number) => number {
  const n = points.length
  return (x, y) => {
    let best = 9, inside = false
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = points[j], [bx, by] = points[i], ux = bx - ax, uy = by - ay
      const t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1), 0, 1), dx = x - ax - ux * t, dy = y - ay - uy * t
      best = Math.min(best, dx * dx + dy * dy)
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best)
  }
}
/** Rounds the corners of a hand-placed outline. */
function rounded(points: P2[], times = 2): P2[] {
  let out = points
  for (let k = 0; k < times; k++) out = out.flatMap((p, i) => { const q = out[(i + 1) % out.length]; return [[mix(p[0], q[0], 0.25), mix(p[1], q[1], 0.25)], [mix(p[0], q[0], 0.75), mix(p[1], q[1], 0.75)]] as P2[] })
  return out
}
const along = (points: P2[]): P2[] => points.map(([t, y]) => [t * LENGTH, y])

/** The sole seen from above, as a quick lookup of the distance to its edge. */
const footprint = (() => {
  const edge: P2[] = []
  for (let i = 0; i <= 60; i++) { const t = (1 - Math.cos((i / 60) * Math.PI)) / 2; edge.push([t * LENGTH, curve(OUTER, t)]) }
  for (let i = 60; i >= 0; i--) { const t = (1 - Math.cos((i / 60) * Math.PI)) / 2; edge.push([t * LENGTH, -curve(INNER, t)]) }
  const d = outline(edge), Q = 0.003, W = 124, H = 50, X0 = -0.034, Y0 = -0.074, table = new Float32Array(W * H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) table[j * W + i] = d(X0 + i * Q, Y0 + j * Q)
  return (z: number, x: number) => {
    const fx = clamp((z - X0) / Q, 0, W - 1.001), fy = clamp((x - Y0) / Q, 0, H - 1.001), i = fx | 0, j = fy | 0, o = j * W + i
    return mix(mix(table[o], table[o + 1], fx - i), mix(table[o + W], table[o + W + 1], fx - i), fy - j)
  }
})()
const lookup = (points: P2[]) => { const table = profile(points); return (t: number) => { const f = clamp(t, 0, 1) * 32, i = Math.min(31, f | 0); return mix(table[i], table[i + 1], f - i) } }
const topAt = lookup(TOP), flankAt = lookup(FLANK), soleAt = lookup(SOLE_TOP)
const spring = (t: number) => 0.007 * smooth((t - 0.72) / 0.3) ** 1.5 // the toe lifts off the floor a little
const INSET = 0.0028, BULGE = 2.25

const upper = (z: number, y: number, x: number) => {
  const t = z / LENGTH, base = soleAt(t) - 0.004, w = flankAt(t), h = topAt(t) - base
  const X = clamp(1 - (-footprint(z, x) - INSET) / w, 0, 9), Y = Math.max(0, (y - base) / h), k = (X ** BULGE + Y ** BULGE) ** (1 / BULGE)
  if (k < 0.05) return Math.max(-0.02, base - 0.004 - y)
  const g = k ** (1 - BULGE)
  return Math.max((k - 1) / Math.hypot((g * X ** (BULGE - 1)) / w, (g * Y ** (BULGE - 1)) / h), base - 0.004 - y)
}
const cupsole = (z: number, y: number, x: number) => {
  const t = z / LENGTH, top = soleAt(t), edge = footprint(z, x) + 0.0022 * clamp(y / top, 0, 1)
  return trim(trim(edge, y - top, 0.004), spring(t) - y, 0.006)
}
/** The opening for the leg. */
const opening = (z: number, y: number, x: number) => {
  const c = 0.203 * LENGTH, k = Math.hypot((z - c) / 0.0465, (x - 0.0005) / 0.0285)
  return Math.max((k - 1) * 0.031, 0.05 - y)
}
const tongueShape = profile([[0, 0.006], [0.8, 0.0065], [1, 0.005]])
const tongue = (z: number, y: number, x: number) => {
  // A flat strap: squeeze a round one from the sides.
  const flat = clamp(Math.abs(x) - 0.019, 0, 1)
  return limb(flat, y + x * x * 9, z, [0, 0.092, 0.52 * LENGTH], [0, 0.143, 0.325 * LENGTH], tongueShape)
}
const lace = profile([[0, 0.0026], [1, 0.0026]])
const LACES = [0.625, 0.583, 0.541, 0.499, 0.457, 0.418].map((t, i) => {
  const at = (x: number, f: number): V3 => [x, topAt(f) + 0.0016 - Math.abs(x) * 0.12, f * LENGTH]
  const w = 0.0165 + i * 0.0008
  return { t, a: at(-w, t), m: at(0, t + 0.004), b: at(w, t) }
})
const laces = (z: number, y: number, x: number) => {
  let d = 9
  for (const l of LACES) if (Math.abs(z / LENGTH - l.t) < 0.05) d = Math.min(d, limb(x, y, (z - l.t * LENGTH) * 0.62 + l.t * LENGTH, l.a, l.m, lace), limb(x, y, (z - l.t * LENGTH) * 0.62 + l.t * LENGTH, l.m, l.b, lace))
  return d
}

// The leather pieces, drawn from the side (distance from the heel, height) or from above (distance, across).
const SWOOSH = outline(([[24, 7.8], [6.44, 15.28], [4.4, 16], [2.77, 16.2], [1.2, 15.9], [0.34, 15.02], [0.03, 14.2], [0.06, 13.1], [0.45, 11.8], [1.09, 10.63], [2, 9.4], [3.39, 7.83], [2.9, 8.7], [2.6, 9.68], [2.5, 10.8], [2.75, 11.7], [3.36, 12.31], [4.1, 12.62], [4.9, 12.7], [5.8, 12.63], [6.66, 12.45]] as P2[])
  .map(([x, y]) => [mix(0.655, 0.055, x / 24) * LENGTH, 0.0455 + (16.2 - y) * 0.0049 - 0.00012 * x]))
const HEEL = outline(rounded(along([[-0.1, 0.02], [0.31, 0.02], [0.285, 0.046], [0.2, 0.066], [0.1, 0.077], [-0.1, 0.08]])))
const TAB = outline(rounded(along([[-0.1, 0.083], [0.075, 0.083], [0.1, 0.0925], [0.085, 0.12], [-0.1, 0.12]])))
const VAMP = outline(rounded(along([[0.925, 0.012], [0.905, 0.026], [0.84, 0.0335], [0.74, 0.035], [0.6, 0.033], [0.6, -0.031], [0.74, -0.0325], [0.84, -0.031], [0.905, -0.0245], [0.925, -0.012]])))
const EYESTAY = outline(rounded(along([[0.672, 0], [0.668, 0.022], [0.63, 0.031], [0.5, 0.0345], [0.4, 0.0375], [0.3, 0.039], [0.3, -0.037], [0.4, -0.0355], [0.5, -0.0325], [0.63, -0.029], [0.668, -0.02]])))
const THROAT = outline(rounded(along([[0.645, 0], [0.64, 0.0085], [0.6, 0.0125], [0.4, 0.0155], [0.3, 0.017], [0.3, -0.017], [0.4, -0.0155], [0.6, -0.0125], [0.64, -0.0085]])))

type Look = { height: number; tone: number }
/** How far each point stands out from the plain shoe, and how light it is. */
function detail(z: number, y: number, x: number): Look {
  const t = z / LENGTH, sole = soleAt(t)
  let height = 0, tone = 1
  const line = (d: number, width: number, depth: number) => { const g = Math.max(0, 1 - Math.abs(d) / width); tone -= depth * g }
  if (y < sole + 0.0006) {
    const groove = y - (sole - 0.0062)
    height -= 0.0011 * Math.max(0, 1 - Math.abs(groove) / 0.0014)
    line(groove, 0.0016, Math.sin((z + x * 0.8) * 1900) > -0.2 ? 0.17 : 0.3)
    line(y - 0.0085 - spring(t), 0.0013, 0.2)
    if ((t > 0.86 || t < 0.1) && y < sole - 0.011 && y > 0.011 + spring(t)) line(((y * 1000) % 3) / 1000 - 0.0015, 0.001, 0.1)
    line(y - sole, 0.0022, 0.3)
    return { height, tone }
  }
  const raise = (d: number, thick: number, stitched = true) => {
    height += thick * smooth(0.5 - d / 0.0016)
    line(d - 0.0009, 0.0016, 0.27)
    if (stitched) line(d + 0.0032, 0.0008, Math.sin((z + y) * 2400) > -0.3 ? 0.16 : 0.04)
  }
  const vamp = VAMP(z, x), eyestay = EYESTAY(z, x), throat = Math.max(THROAT(z, x), 0.05 - y)
  if (t > 0.6) raise(-vamp, 0.0013)
  if (vamp < -0.0045 && eyestay > 0.004) {
    // Rows of small holes across the toe.
    const row = Math.round((z - 0.7 * LENGTH) / 0.0078), across = x - (row & 1 ? 0.0039 : 0), hole = Math.hypot(z - 0.7 * LENGTH - row * 0.0078, across - Math.round(across / 0.0078) * 0.0078)
    if (row >= 1) { const g = smooth((0.0019 - hole) / 0.0013); height -= 0.001 * g; tone -= 0.5 * g }
  }
  if (throat > 0) {
    if (eyestay < 0.006) raise(eyestay, 0.0014)
    for (const l of LACES) tone -= 0.45 * smooth((0.0028 - Math.hypot(z - l.t * LENGTH, Math.abs(x) - 0.0215 - (0.62 - l.t) * 0.01)) / 0.0013)
  } else { height -= 0.0035 * smooth(-throat / 0.002); line(throat, 0.0022, 0.35) }
  if (t < 0.7) {
    raise(HEEL(z, y), 0.0013)
    raise(SWOOSH(z, y), 0.0016)
    raise(TAB(z, y), 0.0013, false)
  }
  line(y - sole - 0.0008, 0.003, 0.32)
  return { height, tone: Math.max(0.3, tone) }
}

export type Shoe = { field: Field; part: Part & { color: Float32Array } }
const made = new Map<number, Shoe>()

/** A left shoe, with the ankle above 0 and the floor at 0. */
export function shoe(b: BodyShape): Shoe {
  if (!made.has(b.foot)) made.set(b.foot, make((b.foot * 1.113) / LENGTH))
  return made.get(b.foot)!
}

function make(k: number): Shoe {
  const leather = (x: number, y: number, z: number) => {
    const zz = z - BACK, hole = opening(zz, y, x), rim = 0.003 * Math.max(0, 1 - Math.abs(hole - 0.006) / 0.009) * smooth((y - 0.07) / 0.02)
    return trim(upper(zz, y, x) - rim, -hole, 0.007)
  }
  const plain: Field = (x, y, z) => Math.min(leather(x, y, z), cupsole(z - BACK, y, x))
  const strap: Field = (x, y, z) => tongue(z - BACK, y, x)
  const whole: Field = (x, y, z) => Math.min(plain(x, y, z), strap(x, y, z), laces(z - BACK, y, x))
  const s = surface(whole, [-0.066, -0.006, BACK - 0.012], [0.066, 0.16, BACK + LENGTH + 0.012], 0.0022)
  const n = s.position.length / 3, color = new Float32Array(n * 3), e = 0.0011
  for (let i = 0; i < n; i++) {
    const o = i * 3, p = s.position.subarray(o, o + 3), m = s.normal.subarray(o, o + 3), [x, y, z] = p, zz = z - BACK
    const onLace = laces(zz, y, x) < 0.0006, onTongue = !onLace && strap(x, y, z) < 0.0006, inside = opening(zz, y, x) < 0.002 && y < 0.093
    let tone = onLace ? 1 : onTongue ? 0.97 : inside ? 0.8 : 1
    if (!onLace && !onTongue && !inside) {
      // Slope the light over the raised edges without needing a finer mesh.
      const at = detail(zz, y, x), side: V3 = Math.abs(m[1]) < 0.9 ? [m[2], 0, -m[0]] : [1, 0, 0], l = Math.hypot(...side)
      const a = side.map((v) => v / l) as V3, b: V3 = [m[1] * a[2] - m[2] * a[1], m[2] * a[0] - m[0] * a[2], m[0] * a[1] - m[1] * a[0]]
      const slope = (d: V3) => (detail(zz + d[2] * e, y + d[1] * e, x + d[0] * e).height - detail(zz - d[2] * e, y - d[1] * e, x - d[0] * e).height) / (2 * e)
      const ga = slope(a), gb = slope(b), q = [0, 1, 2].map((c) => m[c] - ga * a[c] - gb * b[c]), ql = Math.hypot(...q)
      for (let c = 0; c < 3; c++) { p[c] += m[c] * at.height * 0.5; m[c] = q[c] / ql }
      tone = at.tone
    }
    const warm = y < soleAt(zz / LENGTH) ? 0.985 : 1
    color[o] = tone; color[o + 1] = tone * mix(1, warm, 0.4); color[o + 2] = tone * warm
  }
  const position = s.position.map((v) => v * k)
  return {
    field: (x, y, z) => (melt(plain(x / k, y / k, z / k), strap(x / k, y / k, z / k), 0.004) - 0.0035 * smooth((y / k - 0.07) / 0.02)) * k,
    part: { position, normal: s.normal, index: s.index, shade: new Float32Array(n).fill(1), color },
  }
}
