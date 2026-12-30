import { type Field, type V3, clamp, curve, ellipsoid, limb, melt, profile } from './field'
import type { Leg, Limbs, Pose } from './poses'
import type { BodyShape } from './shape'

/** Thickness of the shoe under the foot, as a share of foot length. */
export const SOLE = 0.115
const ANKLE = 0.3 // height of the ankle joint, as a share of foot length

export type Side = { shoulder: V3; elbow: V3; wrist: V3; hip: V3; knee: V3; ankle: V3; toe: number }
export type Skeleton = {
  /** Where a bare foot would stand: the top of the shoe's sole. The shoe itself stands at 0. */
  floor: number
  crotch: number
  /** Top of the shoulder. */
  shoulder: number
  headTop: number
  /** Where the head is fitted on. */
  neck: V3
  left: Side
  right: Side
  /** Turns a point into the upright torso's own space, so a leaning body needs no extra shapes. */
  upright: (x: number, y: number, z: number) => V3
}

const direction = (side: number, out: number, forward: number): V3 =>
  [side * Math.sin(out), -Math.cos(out) * Math.cos(forward), Math.cos(out) * Math.sin(forward)]
const step = (from: V3, d: V3, length: number): V3 => [from[0] + d[0] * length, from[1] + d[1] * length, from[2] + d[2] * length]
const round = (girth: number) => girth / (2 * Math.PI)

export function skeleton(b: BodyShape, pose: Pose): Skeleton {
  const floor = b.foot * SOLE, ankleUp = b.foot * ANKLE, hipUp = 0.055 * b.inseam + 0.02
  const shin = 0.5 * b.inseam, thigh = b.inseam + hipUp - ankleUp - shin
  const drop = (l: Leg) => Math.cos(l.out) * Math.cos(l.forward) * thigh + Math.cos(l.shinOut) * Math.cos(l.shinForward) * shin
  const hipY = floor + ankleUp + Math.max(drop(pose.left.leg), drop(pose.right.leg)), crotch = hipY - hipUp
  const up = b.height - b.inseam // crotch to the top of the head
  const shoulderUp = up - b.head - b.neckLength, pivot = crotch + 0.06
  const sf = Math.sin(pose.lean.forward), cf = Math.cos(pose.lean.forward), ss = Math.sin(pose.lean.side), cs = Math.cos(pose.lean.side)
  const leaned = ([x, y, z]: V3): V3 => {
    const h = y - pivot, fz = z * cf + h * sf, fy = h * cf - z * sf
    return [x * cs + fy * ss, pivot + fy * cs - x * ss, fz]
  }
  const upright = (x: number, y: number, z: number): V3 => {
    const h = y - pivot, ux = x * cs - h * ss, uy = h * cs + x * ss
    return [ux, pivot + uy * cf + z * sf, z * cf - uy * sf]
  }
  const deltoid = round(b.upperArm) * 1.1
  const build = (side: number, { arm, leg }: Limbs): Side => {
    // A broad chest carries the arms further out, or they would sink into it.
    const shoulder = leaned([side * Math.max(b.shoulders / 2 - deltoid, b.chest * 0.176), crotch + shoulderUp - deltoid * 1.05, -0.02])
    // Wider hips, or a wide waist, push a hanging arm a little further out, whatever the build.
    let elbow = shoulder, wrist = shoulder
    for (let out = arm.out; out < arm.out + 0.4; out += 0.02) {
      elbow = step(shoulder, direction(side, out, arm.forward), b.arm * 0.54)
      wrist = step(elbow, direction(side, arm.foreOut, arm.foreForward), b.arm * 0.46)
      const atHip = Math.abs(wrist[1] - crotch - 0.05) < 0.15 && Math.abs(wrist[2]) < 0.2
      const clear = elbow[0] * side > Math.max(b.chest * 0.176 + 0.04, b.waist * 0.19 + 0.062) || Math.abs(elbow[2]) > 0.15
      if (clear && (!atHip || wrist[0] * side > b.hip * 0.185 + 0.05)) break
    }
    // A man's legs start inside his hips, or they would make them rounder than the tape measure says.
    const hip: V3 = [side * b.hip * (b.build === 'man' ? 0.083 : 0.092), hipY, -0.005]
    const knee = step(hip, direction(side, leg.out, leg.forward), thigh)
    return { shoulder, elbow, wrist, hip, knee, ankle: step(knee, direction(side, leg.shinOut, leg.shinForward), shin), toe: side * leg.toe }
  }
  return {
    floor, crotch, shoulder: crotch + shoulderUp, headTop: leaned([0, crotch + up, 0])[1],
    neck: leaned([0, crotch + shoulderUp + b.neckLength * 0.62, 0.002]), left: build(1, pose.left), right: build(-1, pose.right), upright,
  }
}

// The torso, from crotch (0) to the top of the shoulders (1): which girth rules there, how deep it is
// compared with its width, and how far it sits forward.
type Level = [at: number, chest: number, waist: number, hip: number, deep: number, shift: number]
const TORSO: Record<BodyShape['build'], Level[]> = {
  man: [
    [-0.1, 0, 0, 0.36, 1, -0.014], [0, 0, 0, 0.86, 0.82, -0.014], [0.1, 0, 0, 1, 0.8, -0.012], [0.24, 0, 0.5, 0.49, 0.76, -0.004], [0.42, 0, 1, 0, 0.72, 0.004],
    [0.6, 0.64, 0.36, 0, 0.66, 0.002], [0.76, 1, 0, 0, 0.6, -0.004], [0.88, 0.97, 0, 0, 0.55, -0.014], [0.97, 0.68, 0, 0, 0.5, -0.022], [1.05, 0.3, 0, 0, 0.8, -0.02], [1.2, 0.22, 0, 0, 1, -0.012],
  ],
  woman: [
    [-0.1, 0, 0, 0.36, 1, -0.012], [0, 0, 0, 0.86, 0.72, -0.012], [0.1, 0, 0, 1, 0.66, -0.01], [0.24, 0, 0.32, 0.65, 0.67, -0.004], [0.46, 0, 1, 0, 0.74, 0.002],
    [0.6, 0.44, 0.53, 0, 0.76, 0], [0.74, 0.94, 0, 0, 0.74, -0.006], [0.87, 0.88, 0, 0, 0.62, -0.014], [0.97, 0.64, 0, 0, 0.52, -0.02], [1.05, 0.29, 0, 0, 0.8, -0.018], [1.2, 0.2, 0, 0, 1, -0.01],
  ],
}
const MEASURED = { chest: 0.76, waist: 0.43, hip: 0.1 }
type Measure = keyof typeof MEASURED
const ROWS = 160, LOW = -0.1, HIGH = 1.2, ROUND = 2.25

type Torso = { span: number; table: Float32Array }
function torsoTable(b: BodyShape, fit: Record<Measure, number>): Torso {
  const levels = TORSO[b.build], table = new Float32Array((ROWS + 1) * 3), col = (c: number) => levels.map((l) => [l[0], l[c]] as [number, number])
  const chest = col(1), waist = col(2), hip = col(3), deep = col(4), shift = col(5)
  for (let i = 0; i <= ROWS; i++) {
    const at = LOW + ((HIGH - LOW) * i) / ROWS
    const girth = curve(chest, at) * b.chest * fit.chest + curve(waist, at) * b.waist * fit.waist + curve(hip, at) * b.hip * fit.hip
    const r = curve(deep, at), wide = girth / (Math.PI * (3 * (1 + r) - Math.sqrt((3 + r) * (1 + 3 * r))) * 1.022)
    table.set([wide, wide * r, curve(shift, at)], i * 3)
  }
  return { span: b.height - b.inseam - b.head - b.neckLength, table }
}

/** The torso and neck of an upright body, with the crotch at height 0. */
function torsoField(b: BodyShape, { span, table }: Torso): Field {
  const neck = round(b.neck), chestWide = b.chest * 0.17, hipWide = b.hip * 0.18, man = b.build === 'man'
  const trap: V3[] = [[0.012, span + b.neckLength * 0.1, -0.026], [b.shoulders * 0.37, span - 0.048, -0.022]]
  const slope = profile([[0, neck * 0.86], [0.5, 0.041 * (b.shoulders / 0.44)], [1, 0.045 * (b.shoulders / 0.44)]])
  const column = profile([[0, neck * 1.16], [0.4, neck * 1.03], [0.62, neck], [1, neck]])
  return (px, y, z) => {
    const x = Math.abs(px), at = clamp(y / span, LOW, HIGH), f = ((at - LOW) / (HIGH - LOW)) * ROWS, i = Math.min(ROWS - 1, f | 0), t = f - i, k = i * 3
    const a = table[k] + (table[k + 3] - table[k]) * t, c = table[k + 1] + (table[k + 4] - table[k + 1]) * t, zz = Math.abs(z - table[k + 2] - (table[k + 5] - table[k + 2]) * t)
    const X = x / a, Z = zz / c, size = (X ** ROUND + Z ** ROUND) ** (1 / ROUND)
    let d: number
    if (size < 0.05) d = -Math.min(a, c)
    else { const g = size ** (1 - ROUND); d = (size - 1) / Math.hypot((g * X ** (ROUND - 1)) / a, (g * Z ** (ROUND - 1)) / c) }
    const past = Math.max(LOW * span - y, y - HIGH * span)
    if (past > 0) d = d > 0 ? Math.hypot(d, past) : Math.max(d, past)
    // A man's seat is flatter and higher, and never wider than the hips.
    if (y < span * 0.62) d = man
      ? melt(d, ellipsoid(x - hipWide * 0.42, y - span * 0.12, z + hipWide * 0.27, hipWide * 0.4, hipWide * 0.56, hipWide * 0.27), 0.11)
      : melt(d, ellipsoid(x - hipWide * 0.52, y - span * 0.075, z + hipWide * 0.34, hipWide * 0.46, hipWide * 0.5, hipWide * 0.3), 0.09)
    if (y > span * 0.3) {
      if (!man) d = melt(d, ellipsoid(x - chestWide * 0.52, y - span * 0.715, z - chestWide * 0.44, chestWide * 0.36, chestWide * 0.4, chestWide * 0.29), 0.08)
      d = melt(d, limb(x, y, z, trap[0], trap[1], slope), 0.05)
      const blend = 0.045 - 0.039 * clamp((y - span) / (b.neckLength * 0.5), 0, 1)
      d = melt(d, limb(x, y, z, [0, span - 0.02, -0.024], [0, span + b.neckLength * 0.95, 0.004], column), blend)
    }
    return d
  }
}

function measure(field: Field, y: number): number {
  const N = 72, ring: [number, number][] = []
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI
    let lo = 0, hi = 0.5
    for (let s = 0; s < 18; s++) { const m = (lo + hi) / 2; if (field(Math.cos(a) * m, y, Math.sin(a) * m - 0.01) < 0) lo = m; else hi = m }
    ring.push([Math.cos(a) * lo, Math.sin(a) * lo])
  }
  // A tape measure spans hollows, so walk the outer hull.
  const turn = (o: [number, number], p: [number, number], q: [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const hull = (points: [number, number][]) => points.reduce<[number, number][]>((h, p) => {
    while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop()
    return [...h, p]
  }, [])
  ring.sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const all = [...hull(ring).slice(0, -1), ...hull([...ring].reverse()).slice(0, -1)]
  return all.reduce((sum, p, i) => sum + Math.hypot(p[0] - all[(i + 1) % all.length][0], p[1] - all[(i + 1) % all.length][1]), 0)
}

/** Adjusts the outline until a tape measure would read the numbers in the body shape. */
function fittedTorso(b: BodyShape): Field {
  const fit = { chest: 1, waist: 1, hip: 1 }
  let field = torsoField(b, torsoTable(b, fit))
  const span = b.height - b.inseam - b.head - b.neckLength
  for (let pass = 0; pass < 4; pass++) {
    for (const m of ['chest', 'waist', 'hip'] as const) fit[m] *= b[m] / measure(field, MEASURED[m] * span)
    field = torsoField(b, torsoTable(b, fit))
  }
  return field
}

export function girthAt(b: BodyShape, m: Measure): number {
  return measure(fittedTorso(b), MEASURED[m] * (b.height - b.inseam - b.head - b.neckLength))
}

/** Arms and legs on their own; these move while the clothes are being put on. */
export function limbField(b: BodyShape, withHands = true, withFeet = false): (s: Skeleton) => Field {
  const thigh = round(b.thigh), calf = round(b.calf), bicep = round(b.upperArm), wrist = round(b.wrist), hand = b.height * 0.105
  const upperLeg = profile([[0, thigh * (b.build === 'man' ? 0.88 : 0.96)], [0.2, thigh], [0.45, thigh * 0.9], [0.78, thigh * 0.7], [0.94, thigh * 0.655], [1, thigh * 0.655]])
  const lowerLeg = profile([[0, thigh * 0.655], [0.05, thigh * 0.655], [0.3, calf], [0.5, calf * 0.88], [0.8, calf * 0.58], [1, calf * 0.53]])
  const upperArm = profile([[0, bicep * 1.1], [0.2, bicep * 1.07], [0.5, bicep * 0.98], [0.8, bicep * 0.84], [0.95, bicep * 0.8], [1, bicep * 0.8]])
  const foreArm = profile([[0, bicep * 0.8], [0.05, bicep * 0.8], [0.24, bicep * 0.85], [0.45, bicep * 0.76], [0.8, wrist * 1.12], [1, wrist]])
  const foot = profile([[0, b.foot * 0.17], [0.4, b.foot * 0.185], [1, b.foot * 0.15]])
  return (s) => {
    const leg = (x: number, y: number, z: number, l: Side) =>
      melt(limb(x, y, z, l.hip, l.knee, upperLeg, 0.008), limb(x, y, z, l.knee, l.ankle, lowerLeg, -0.014), 0.004)
    const arm = (x: number, y: number, z: number, l: Side) => {
      const d = melt(limb(x, y, z, l.shoulder, l.elbow, upperArm), limb(x, y, z, l.elbow, l.wrist, foreArm), 0.004)
      if (!withHands) return d
      const ux = l.wrist[0] - l.elbow[0], uy = l.wrist[1] - l.elbow[1], uz = l.wrist[2] - l.elbow[2], n = hand / 2 / Math.hypot(ux, uy, uz)
      return Math.min(d, ellipsoid(x - l.wrist[0] - ux * n, y - l.wrist[1] - uy * n, z - l.wrist[2] - uz * n, hand * 0.17, hand * 0.62, hand * 0.28))
    }
    return (x, y, z) => {
      const l = x > 0 ? s.left : s.right
      let d = 9
      if (y < s.crotch + 0.25) d = melt(leg(x, y, z, s.left), leg(x, y, z, s.right), 0.012)
      if (withFeet && y < s.crotch * 0.35) for (const f of [s.left, s.right]) {
        const [ax, ay, az] = f.ankle, down = ay - b.foot * 0.24, c = Math.cos(f.toe), n = Math.sin(f.toe)
        d = Math.min(d, limb(x, y, z, [ax - n * b.foot * 0.07, down, az - c * b.foot * 0.07], [ax + n * b.foot * 0.68, down - 0.01, az + c * b.foot * 0.68], foot))
      }
      if (Math.abs(x) > 0.05) d = Math.min(d, arm(x, y, z, l))
      return d
    }
  }
}

const torsos = new WeakMap<BodyShape, Field>()
export function trunkField(b: BodyShape, s: Skeleton): Field {
  if (!torsos.has(b)) torsos.set(b, fittedTorso(b))
  const torso = torsos.get(b)!
  return (x, y, z) => { const p = s.upright(x, y, z); return torso(p[0], p[1] - s.crotch, p[2]) }
}

export const JOIN = 0.05 // how softly limbs run into the torso
export function bodyField(b: BodyShape, s: Skeleton, withHands = true): Field {
  const trunk = trunkField(b, s), limbs = limbField(b, withHands)(s)
  return (x, y, z) => melt(trunk(x, y, z), limbs(x, y, z), JOIN)
}

/** A plain egg. It has its own space, with the middle of the neck at 0, so another head can take its place. */
export function headField(b: BodyShape): Field {
  const h = b.head, chin = b.neckLength * 0.38, neck = round(b.neck), man = b.build === 'man' ? 1 : 0.97
  const column = profile([[0, neck * 1.03], [0.35, neck], [1, neck * 0.94]])
  return (x, y, z) => {
    const skull = ellipsoid(x, y - chin - h * 0.605, z - 0.012, h * 0.338, h * 0.395, h * 0.408)
    const face = ellipsoid(x, y - chin - h * 0.33, z - 0.036, h * 0.28 * man, h * 0.33, h * 0.31)
    return melt(melt(skull, face, 0.07), limb(x, y, z, [0, -0.06, -0.01], [0, chin + h * 0.32, 0.006], column), 0.022)
  }
}

/** A left hand hanging from the wrist at 0: fingers down, thumb forward, palm to the thigh. */
export function handField(b: BodyShape): Field {
  const k = (b.height * 0.105) / 0.19, wrist = round(b.wrist), slim = b.build === 'man' ? 1 : 0.9
  const heel = profile([[0, wrist], [0.35, wrist * 0.98], [1, wrist * 0.8]])
  const P = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k]
  const fingers = [ // root, knuckle, tip, thickness
    [P(0.003, -0.092, 0.026), P(0.001, -0.13, 0.029), P(-0.008, -0.166, 0.028), 0.0095],
    [P(0.005, -0.097, 0.009), P(0.002, -0.138, 0.01), P(-0.01, -0.178, 0.0095), 0.0098],
    [P(0.004, -0.094, -0.0085), P(-0.001, -0.132, -0.0095), P(-0.014, -0.169, -0.009), 0.0094],
    [P(0.001, -0.086, -0.025), P(-0.005, -0.116, -0.0275), P(-0.017, -0.144, -0.026), 0.0082],
  ].map(([a, m, e, r]) => {
    const size = (r as number) * k * slim
    return { a: a as V3, m: m as V3, e: e as V3, upper: profile([[0, size * 1.08], [1, size]]), lower: profile([[0, size], [0.7, size * 0.9], [1, size * 0.72]]) }
  })
  const thumb = profile([[0, 0.014 * k * slim], [0.5, 0.0105 * k * slim], [1, 0.0085 * k * slim]])
  return (x, y, z) => {
    const palm = ellipsoid(x - 0.002 * k, y + 0.06 * k, z - 0.004 * k, 0.0165 * k * slim, 0.055 * k, 0.041 * k * slim)
    let d = melt(palm, limb(x, y, z, [0, 0.01, 0], P(0, -0.045, 0.002), heel), 0.03 * k)
    for (const f of fingers) d = melt(d, melt(limb(x, y, z, f.a, f.m, f.upper), limb(x, y, z, f.m, f.e, f.lower), 0.006 * k), 0.0065 * k)
    d = melt(d, limb(x, y, z, P(-0.002, -0.028, 0.022), P(-0.01, -0.07, 0.049), thumb), 0.018 * k)
    return melt(d, limb(x, y, z, P(-0.01, -0.07, 0.049), P(-0.014, -0.103, 0.052), thumb), 0.007 * k)
  }
}

