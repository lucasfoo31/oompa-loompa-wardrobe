import type { Cut, ItemType } from '../domain/types'
import { type Field, type Grid, type V3, bake, clamp, melt, mix, sample, smooth } from './field'
import { JOIN, type Skeleton, bodyField, limbField, skeleton, trunkField } from './mannequin'
import type { P2 } from './outline'
import { type Cloth, type Pattern, refine, sew } from './pattern'
import type { Arm, Leg, Pose } from './poses'
import type { BodyShape } from './shape'
import { shoe } from './shoes'

/** A body ready to be dressed. `solid` is everything cloth must stay outside of; it grows with each garment. */
export type Wearer = { shape: BodyShape; pose: Pose; skeleton: Skeleton; trunk: Grid; solid: Grid; /** The torso with nothing on. */ bare: Grid }
/** What a straight-cut top rests on, and how far its hem may stand away from that. */
type Hanger = { shape: Field; high: number; low: number; loose: number }

export function wearer(shape: BodyShape, pose: Pose): Wearer {
  const s = skeleton(shape, pose), xs = [s.left, s.right].flatMap((l) => [l.elbow, l.wrist, l.knee, l.ankle].map((p) => p[0])), zs = [s.left, s.right].flatMap((l) => [l.elbow, l.wrist, l.knee, l.ankle].map((p) => p[2]))
  const lo: V3 = [Math.min(-shape.shoulders / 2, ...xs) - 0.16, -0.04, Math.min(-0.24, ...zs) - 0.14], hi: V3 = [Math.max(shape.shoulders / 2, ...xs) + 0.16, s.neck[1] + 0.12, Math.max(0.3, ...zs) + 0.26]
  const whole = bodyField(shape, s), feet = shoeField(shape, s)
  const trunk = bake(trunkField(shape, s), [-0.4, s.crotch - 0.45, -0.32], [0.4, hi[1], 0.36], 0.012)
  return { shape, pose, skeleton: s, trunk, bare: { ...trunk, data: trunk.data.slice() }, solid: bake((x, y, z) => (y < 0.2 ? Math.min(whole(x, y, z), feet(x, y, z)) : whole(x, y, z)), lo, hi, 0.009) }
}

function shoeField(shape: BodyShape, s: Skeleton): Field {
  const { field } = shoe(shape), feet = [s.left, s.right].map((l) => ({ x: l.ankle[0], z: l.ankle[2], c: Math.cos(l.toe), n: Math.sin(l.toe) }))
  return (x, y, z) => {
    let d = 1
    feet.forEach((f, i) => {
      const dx = x - f.x, dz = z - f.z, lx = dx * f.c - dz * f.n, lz = dx * f.n + dz * f.c
      if (Math.abs(lx) < 0.16 && lz > -0.17 && lz < 0.36) d = Math.min(d, field(i ? -lx : lx, y, lz))
    })
    return d
  }
}

export type Settled = { cloth: Cloth; position: Float32Array }
type Fabric = { bend: number; fold: number; drag: number; skin: number }
const FABRIC: Partial<Record<ItemType, Fabric>> = {
  top: { bend: 0.09, fold: 0.5, drag: 0.6, skin: 0.0045 },
  dress: { bend: 0.06, fold: 0.5, drag: 0.5, skin: 0.005 },
  bottom: { bend: 0.12, fold: 0.7, drag: 0.6, skin: 0.006 },
  jumper: { bend: 0.12, fold: 0.7, drag: 0.6, skin: 0.008 },
  jacket: { bend: 0.16, fold: 0.7, drag: 0.6, skin: 0.009 },
}

/** From here on a zip counts as undone. How far it is open then says how far apart the two halves hang. */
const UNDONE = 0.3
const COARSE = 0.024
const GRAVITY = 0.00062

export function dressOn(pattern: Pattern, type: ItemType, own: Wearer, open = 0, cut: Cut | null = null): Settled {
  const straight = type === 'top' || type === 'jumper' || type === 'jacket' ? hangStraight(own, cut) : null, body = straight?.body ?? own, hanger = straight?.hanger
  const fabric = FABRIC[type] ?? FABRIC.top!, fit = pattern.kind === 'top' ? topFit(pattern, body) : waistFit(pattern, body), rough = sew(clearFloor(pattern, fit.y), COARSE, open >= UNDONE)
  const loose = new Net(rough, fabric, fit, body.shape.neck, open, type === 'dress', hanger)
  loose.putOn(body)
  loose.settle(body)
  const fine = refine(rough), net = new Net(fine, fabric, fit, body.shape.neck, open, type === 'dress', hanger)
  net.takeFrom(loose, fine.parents)
  net.finish(body)
  return { cloth: fine, position: net.p }
}

/**
 * A straight-cut top hangs from the chest to the hips and does not follow the waist. Cloth this light would fall in there
 * and bulge out elsewhere, so it is given an even shape to rest on. `keep` is how straight that is: at 0 it is the body.
 */
function hangStraight(body: Wearer, cut: Cut | null): { body: Wearer; hanger: Hanger } {
  const keep = cut === 'tight' ? 0.35 : 0.92
  const { crotch, shoulder } = body.skeleton, span = shoulder - crotch, high = crotch + span * 0.7, low = crotch + span * 0.1, end = crotch - 0.07
  const reach = (g: Grid, y: number) => {
    const { ring } = contour(g, y)
    return { wide: Math.max(...ring.map((p) => Math.abs(p[0]))), front: Math.max(...ring.map((p) => p[1])), back: Math.min(...ring.map((p) => p[1])) }
  }
  // What is worn underneath adds a little, but its armholes and loose folds must not push the arms out of their sleeves.
  const around = (y: number) => {
    const own = reach(body.bare, y), all = reach(body.trunk, y), MORE = 0.014
    return { wide: Math.min(all.wide, own.wide + MORE), front: Math.min(all.front, own.front + MORE), back: Math.max(all.back, own.back - MORE) }
  }
  const top = around(high), bottom = around(low), ROWS = 24
  const rows = Array.from({ length: ROWS + 1 }, (_, i) => {
    const y = end + ((high - end) * i) / ROWS, t = clamp((y - low) / (high - low), 0, 1), own = around(Math.max(y, low)), to = (k: 'wide' | 'front' | 'back') => mix(own[k], mix(bottom[k], top[k], t), keep)
    // A little smaller than what it stands for, so it only shows where the body falls away.
    return { a: to('wide') - 0.006, c: (to('front') - to('back')) / 2 - 0.006, z: (to('front') + to('back')) / 2 }
  })
  const shape: Field = (x, y, z) => {
    const f = clamp((y - end) / (high - end), 0, 1) * ROWS, i = Math.min(ROWS - 1, f | 0), t = f - i, p = rows[i], q = rows[i + 1], a = mix(p.a, q.a, t), c = mix(p.c, q.c, t)
    const X = Math.abs(x) / a, Z = Math.abs(z - mix(p.z, q.z, t)) / c, size = (X ** 2.3 + Z ** 2.3) ** (1 / 2.3)
    if (size < 0.05) return -Math.min(a, c)
    const g = size ** -1.3, d = (size - 1) / Math.hypot((g * X ** 1.3) / a, (g * Z ** 1.3) / c), past = Math.max(end - y, y - high)
    return past > 0 ? (d > 0 ? Math.hypot(d, past) : past) : d
  }
  const add = (g: Grid): Grid => {
    const data = g.data.slice(), [nx, ny, nz] = g.size
    for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
      const y = g.lo[1] + j * g.step
      if (y < end - 0.05 || y > high + 0.05) { o += nx; continue }
      for (let i = 0; i < nx; i++, o++) data[o] = Math.min(data[o], shape(g.lo[0] + i * g.step, y, g.lo[2] + k * g.step))
    }
    return { ...g, data }
  }
  return { body: { ...body, trunk: add(body.trunk), solid: add(body.solid) }, hanger: { shape, high, low, loose: cut === 'tight' ? 0.012 : cut === 'baggy' ? 0.045 : 0.024 } }
}

type Fit = {
  /** Body pose while putting the garment on: limbs lie where the flat garment has its sleeves or legs. */
  open: Pose
  /** Height of the pattern's 0 line on the body. */
  y: number
  /** Makes the waistband as long as the body is round there. */
  width: (y: number) => number
  /** Fixed places for a waistband, or null. */
  pin: ((flat: P2, side: number) => V3) | null
}

const armOut = (a: Arm, out: number): Arm => ({ ...a, out, forward: 0, foreOut: out, foreForward: 0 })
const legOut = (l: Leg, out: number): Leg => ({ ...l, out, forward: 0, shinOut: out, shinForward: 0 })

function topFit(pattern: Pattern, { shape, pose, skeleton: s, trunk }: Wearer): Fit {
  const cuff = pattern.front.find((e) => e.name === 'cuff')
  // Hold it just high enough for its whole shoulder line, from the neck outwards, to clear the body.
  const top = (x: number) => { let h = s.shoulder + 0.16; while (h > s.shoulder - 0.12 && sample(trunk, x, h, -0.016) > 0.005) h -= 0.002; return h }
  let y = -Infinity
  for (const [x, down] of pattern.front[0].at) if (x > 0.055 && x < shape.shoulders / 2 - 0.05) y = Math.max(y, top(x) - down)
  if (y === -Infinity) y = top(Math.max(pattern.front[0].at[0][0], 0.055))
  let out = pose.left.arm.out
  if (cuff) {
    const a = cuff.at[0], b = cuff.at[cuff.at.length - 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, sleeves = pattern.front.some((e) => e.name === 'inner')
    if (sleeves) out = Math.max(0.12, Math.min(1.5, Math.atan2(mx - (shape.shoulders / 2 - 0.04), s.left.shoulder[1] - y - my)))
  }
  return { open: { ...pose, left: { ...pose.left, arm: armOut(pose.left.arm, out) }, right: { ...pose.right, arm: armOut(pose.right.arm, out) } }, y, width: () => 1, pin: null }
}

function waistFit(pattern: Pattern, { shape, pose, skeleton: s, trunk }: Wearer): Fit {
  const wide = pattern.front[0].at[0][0], around = wide * 4
  // A waistband sits at one steady place for each build, and only slides a little when it is snug or loose.
  const span = s.shoulder - s.crotch, seat = shape.build === 'man' ? 0.32 : 0.4
  const y = s.crotch + span * (seat + Math.max(-0.015, Math.min(0.015, (contour(trunk, s.crotch + span * seat).length / around - 1) * 0.35))), ring = contour(trunk, y)
  const cuff = pattern.front.find((e) => e.name === 'cuff'), hip = s.left.hip
  let out = pose.left.leg.out
  if (cuff) { const mx = (cuff.at[0][0] + cuff.at[cuff.at.length - 1][0]) / 2, my = cuff.at[0][1]; out = Math.max(0.02, Math.min(0.5, Math.atan2(mx - hip[0], hip[1] - y - my))) }
  const tight = ring.length / around
  return {
    open: { ...pose, left: { ...pose.left, leg: legOut(pose.left.leg, out) }, right: { ...pose.right, leg: legOut(pose.right.leg, out) } },
    y, width: (down) => 1 + (tight - 1) * (1 - smooth(down / 0.16)),
    pin: ([x, py], side) => { const p = ring.at((x / wide + 1) / 4, side >= 0); return [p[0], y + py + (side > 0 ? -0.006 : 0.006), p[1]] },
  }
}

/** Slim legs end on the shoe and skirts end above the floor. Wide legs may be a little longer and fall in folds. */
function clearFloor(pattern: Pattern, y: number): Pattern {
  const cuff = pattern.front.find((e) => e.name === 'cuff'), inner = pattern.front.find((e) => e.name === 'inner'), legs = pattern.kind === 'trousers'
  const wide = legs && Math.abs(cuff!.at[0][0] - cuff!.at[cuff!.at.length - 1][0]) > 0.165
  const from = legs ? inner!.at[inner!.at.length - 1][1] : pattern.kind === 'top' ? pattern.front.find((e) => e.name === 'side')!.at[0][1] : 0, low = Math.min(...pattern.front.flatMap((e) => e.at.map((p) => p[1]))), k = ((wide ? -0.05 : legs ? 0.112 : 0.1) - y - from) / (low - from)
  if (k >= 1) return pattern
  const fit = (e: Pattern['front'][number]) => ({ ...e, at: e.at.map(([x, h]): P2 => [x, h < from ? from + (h - from) * k : h]) })
  return { ...pattern, front: pattern.front.map(fit), back: pattern.back.map(fit) }
}

/** The line a waistband follows round the body at one height. */
function contour(trunk: Grid, y: number) {
  const N = 96, ring: P2[] = []
  for (let i = 0; i <= N; i++) {
    const a = Math.PI + (i / N) * 2 * Math.PI, c = -Math.cos(a), n = -Math.sin(a) // from the -x side, round the front, and back
    let r = 0.32
    while (r > 0.02 && sample(trunk, -c * r, y, n * r - 0.005) > 0.006) r -= 0.002
    ring.push([-c * r, n * r - 0.005])
  }
  const run = [0]
  for (let i = 1; i <= N; i++) run.push(run[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]))
  const at = (t: number, front: boolean): P2 => {
    const want = run[N] * (front ? t : 1 - t)
    let k = 0
    while (k < N - 1 && run[k + 1] < want) k++
    const f = (want - run[k]) / (run[k + 1] - run[k] || 1)
    return [ring[k][0] + (ring[k + 1][0] - ring[k][0]) * f, ring[k][1] + (ring[k + 1][1] - ring[k][1]) * f]
  }
  return { length: run[N], at, ring }
}

/** Adds a garment to what the next one must stay outside of. */
export function cover(body: Wearer, { cloth, position }: Settled, normal: Float32Array, noSleeves = false) {
  // Sleeves are left out here, because the arms still move while the next garment goes on.
  const pit = cloth.pattern.kind === 'top' ? cloth.pattern.front.find((e) => e.name === 'side')!.at[0][0] : 9
  wrap(body.solid, position, normal, (i) => !noSleeves || Math.abs(cloth.flat[i][0]) < pit * 1.06)
  wrap(body.trunk, position, normal, (i) => Math.abs(cloth.flat[i][0]) < pit)
}
function wrap({ lo, size: [nx, ny, nz], step, data }: Grid, p: Float32Array, normal: Float32Array, use: (i: number) => boolean) {
  const R = 0.024, near = new Float32Array(data.length).fill(R * R), over = new Float32Array(data.length).fill(9), reach = Math.ceil(R / step)
  for (let i = 0; i < p.length; i += 3) {
    if (!use(i / 3)) continue
    const ci = Math.round((p[i] - lo[0]) / step), cj = Math.round((p[i + 1] - lo[1]) / step), ck = Math.round((p[i + 2] - lo[2]) / step)
    for (let k = Math.max(0, ck - reach); k <= Math.min(nz - 1, ck + reach); k++) for (let j = Math.max(0, cj - reach); j <= Math.min(ny - 1, cj + reach); j++) for (let c = Math.max(0, ci - reach); c <= Math.min(nx - 1, ci + reach); c++) {
      const dx = lo[0] + c * step - p[i], dy = lo[1] + j * step - p[i + 1], dz = lo[2] + k * step - p[i + 2], d = dx * dx + dy * dy + dz * dz, o = (k * ny + j) * nx + c
      if (d < near[o]) { near[o] = d; over[o] = dx * normal[i] + dy * normal[i + 1] + dz * normal[i + 2] }
    }
  }
  for (let o = 0; o < data.length; o++) if (over[o] < 1) data[o] = Math.min(data[o], over[o] - 0.002)
}

type Touch = (x: number, y: number, z: number, out: V3) => number

/** The cloth: points held together by threads that do not stretch, resting on the body. */
class Net {
  readonly p: Float32Array
  private q: Float32Array
  private a: Int32Array
  private b: Int32Array
  private rest: Float32Array
  private stiff: Float32Array
  private threads = 0
  private n: number
  private pins: { i: number; at: V3 }[] = []
  private leg: Int8Array
  /** The neck edge in order. Its rib does not let it get longer. */
  private neck: number[] = []
  private round = 0
  private zip: { i: number; side: number; far: number }[] = []
  private apartness = 1
  /** The points of a top's body, without the sleeves. */
  private body: number[] = []

  constructor(private cloth: Cloth, private fabric: Fabric, private fit: Fit, girth: number, open: number, private heavy: boolean, private hanger?: Hanger) {
    const n = (this.n = cloth.flat.length)
    this.p = new Float32Array(n * 3)
    this.q = new Float32Array(n * 3)
    const legs = cloth.pattern.kind === 'trousers', inner = cloth.pattern.front.find((e) => e.name === 'inner'), crotch = legs ? inner!.at[inner!.at.length - 1][1] : 0
    this.leg = Int8Array.from(cloth.flat, ([x, y]) => (legs && y < crotch - 0.01 ? Math.sign(x) : 0))
    const threads: [number, number, number, number][] = [], bends: [number, number, number, number][] = [], known = new Set<number>(), wing = new Map<number, number>()
    for (const tris of [cloth.front, cloth.back]) for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + ((e + 1) % 3)], o = tris[t + ((e + 2) % 3)], key = a < b ? a * n + b : b * n + a
      if (!known.has(key)) { known.add(key); threads.push([a, b, this.apart(a, b), 1]) }
      const w = wing.get(key)
      if (w === undefined) wing.set(key, o)
      else {
        const seam = cloth.side[w] * cloth.side[o] < 0 || (cloth.side[a] === 0 && cloth.side[b] === 0 && cloth.side[w] !== cloth.side[o])
        bends.push([w, o, seam ? this.height(w, a, b) + this.height(o, a, b) : this.apart(w, o), Math.min(0.9, fabric.bend * (seam ? 0.5 : cloth.rim[a] || cloth.rim[b] || cloth.rim[w] || cloth.rim[o] ? 3 : 1))])
      }
    }
    const all = [...threads, ...bends]
    this.threads = threads.length
    this.a = Int32Array.from(all, (e) => e[0] * 3); this.b = Int32Array.from(all, (e) => e[1] * 3)
    this.rest = Float32Array.from(all, (e) => e[2]); this.stiff = Float32Array.from(all, (e) => e[3])
    if (cloth.pattern.kind === 'top' && !cloth.slit.some(Boolean) && cloth.pattern.front[0].at[0][0] < 0.095) { // wider necks rest on the shoulders
      const k = cloth.pattern.front.findIndex((e) => e.name === 'neck'), on = cloth.marks.flatMap((m, i) => m.filter((q) => q.edge === k).map((q) => ({ i, t: cloth.side[i] < 0 ? 2 - q.t : q.t }))).sort((a, b) => a.t - b.t)
      this.neck = on.map((o) => o.i * 3)
      this.round = this.neck.reduce((s, i, j) => { const o = this.neck[(j + 1) % this.neck.length]; return s + this.apart(i / 3, o / 3) }, 0)
      this.round = Math.max(this.round * 1.03, girth * 1.24) // it still has to go round the neck
    }
    cloth.slit.forEach((side, i) => { if (side) this.zip.push({ i: i * 3, side, far: open * (0.022 + 0.085 * smooth(-cloth.flat[i][1] / 0.4)) }) })
    if (hanger && !cloth.slit.some(Boolean)) { // an open front has edges, and pushing on those would turn them inside out
      const side = cloth.pattern.front.find((e) => e.name === 'side')!.at
      cloth.flat.forEach(([x, y], i) => { if (y < side[0][1] && Math.abs(x) < side.reduce((a, b) => (Math.abs(b[1] - y) < Math.abs(a[1] - y) ? b : a))[0] + 0.004) this.body.push(i * 3) })
    }
    if (fit.pin) cloth.rim.forEach((r, i) => { if (r === 'waist') this.pins.push({ i: i * 3, at: fit.pin!(cloth.flat[i], cloth.side[i]) }) })
  }
  private apart(a: number, b: number) {
    const [p, q] = [this.cloth.flat[a], this.cloth.flat[b]]
    return Math.hypot((p[0] - q[0]) * this.fit.width(-(p[1] + q[1]) / 2), p[1] - q[1])
  }
  private height(o: number, a: number, b: number) {
    const f = this.cloth.flat, ux = f[b][0] - f[a][0], uy = f[b][1] - f[a][1]
    return Math.abs(ux * (f[o][1] - f[a][1]) - uy * (f[o][0] - f[a][0])) / (Math.hypot(ux, uy) || 1)
  }

  /** Lays the front and back on either side of the body, limbs in the sleeves, then lets the limbs move to the pose. */
  putOn(body: Wearer) {
    const limbs = limbField(body.shape, false, true), { cloth, p, fit } = this, first = touching(body.trunk, limbs(skeleton(body.shape, fit.open))), way: V3 = [0, 0, 0]
    // The panels start as one smooth curve round the body, so nothing begins tucked between the legs.
    const bulge = (h: number, side: number) => { for (let d = 0.26; d > 0.02; d -= 0.006) for (let x = 0; x < 0.17; x += 0.02) if (first(x, h, side * d, way) < this.fabric.skin + 0.003) return d; return 0.02 }
    const rows = [1, -1].map((side) => Array.from({ length: 40 }, (_, k) => bulge(fit.y - k * 0.03, side)))
    for (let i = 0; i < this.n; i++) {
      const [x, y] = cloth.flat[i], side = cloth.side[i], h = y + fit.y, row = rows[side > 0 ? 0 : 1][Math.min(39, Math.max(0, Math.round(-y / 0.03)))]
      let z = side * (fit.pin && cloth.pattern.kind === 'trousers' ? 0.004 : Math.max(0.004, row * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2))))
      if (side) for (let d = 0.26; d > 0.006; d -= 0.006) if (first(x, h, side * d, way) < this.fabric.skin + 0.003) { z = side * Math.max(z * side, d + 0.006); break }
      p[i * 3] = x; p[i * 3 + 1] = h; p[i * 3 + 2] = z
    }
    this.q.set(p)
    for (let f = 0; f < 10; f++) this.step(first, 0, 0.3, 10)
    this.hang(body)
    const FRAMES = 50
    let was = fit.open
    for (let f = 1; f <= FRAMES; f++) {
      const t = smooth(f / (FRAMES * 0.8)), pose = blend(fit.open, body.pose, t), bones = skeleton(body.shape, pose)
      this.carry(bones, pose.left.arm.out - was.left.arm.out, pose.right.arm.out - was.right.arm.out)
      was = pose
      this.apartness = t
      this.step(touching(body.trunk, limbs(bones)), GRAVITY * Math.min(1, f / 10), 0.93, 12)
    }
  }
  /** Turns the sleeves along with the arms, so an arm cannot slip out while it swings down. */
  private carry(bones: Skeleton, left: number, right: number) {
    const { p, q, cloth } = this, side = cloth.pattern.front.find((e) => e.name === 'side')
    if (!side || !cloth.pattern.front.some((e) => e.name === 'inner')) return
    const [pit, low] = side.at[0]
    cloth.flat.forEach(([x, y], i) => {
      // Below the armpit only what lies outside the side seam is sleeve; a wide skirt is not.
      if (y < low && Math.abs(x) < side.at.reduce((a, b) => (Math.abs(b[1] - y) < Math.abs(a[1] - y) ? b : a))[0] + 0.004) return
      const k = smooth((Math.abs(x) - pit * 0.85) / (pit * 0.3))
      if (!k) return
      const [jx, jy] = (x > 0 ? bones.left : bones.right).shoulder, a = k * (x > 0 ? left : -right), c = Math.cos(a), s = Math.sin(a)
      for (const v of [p, q]) { const dx = v[i * 3] - jx, dy = v[i * 3 + 1] - jy; v[i * 3] = jx + dx * c - dy * s; v[i * 3 + 1] = jy + dx * s + dy * c }
    })
  }
  /** With the zip open nothing holds a jacket at the front, and a dress is heavy and wide at the neck. Both hang from the back of the neck and the shoulder seams. */
  private hang(body: Wearer) {
    const { p, cloth, fit } = this
    if (!this.heavy && !cloth.slit.some(Boolean)) return
    const k = cloth.pattern.front.findIndex((e) => e.name === 'neck'), wide = cloth.pattern.front[0].at[0][0]
    cloth.marks.forEach((m, i) => {
      const neck = m.some((q) => q.edge === k), seam = cloth.side[i] === 0 && m.some((q) => q.edge === 0) && Math.abs(cloth.flat[i][0]) < wide + 0.09
      if (!(neck && (cloth.side[i] <= 0 || Math.abs(cloth.flat[i][0]) > wide * 0.45) || seam)) return
      const at: V3 = [p[i * 3], Math.min(p[i * 3 + 1], cloth.flat[i][1] + fit.y), p[i * 3 + 2]]
      if (this.heavy) for (let n = 0; n < 30 && sample(body.trunk, ...at) > this.fabric.skin + 0.003; n++) at[1] -= 0.003 // straps lie on the shoulder
      this.pins.push({ i: i * 3, at })
    })
  }
  settle(body: Wearer) {
    const solid = resting(body.solid)
    for (let f = 0; f < 50; f++) this.step(solid, GRAVITY * 0.35, 0.965, 12)
  }
  takeFrom(rough: Net, parents: [number, number][]) {
    this.p.set(rough.p)
    if (!this.pins.length && rough.pins.length) {
      // The first points of both nets are the same ones. New points between two held points are held too.
      const held = new Map(rough.pins.map((q) => [q.i / 3, q.at]))
      parents.forEach(([a, b], k) => { const p = held.get(a), q = held.get(b); if (p && q && this.cloth.rim[rough.n + k] !== null) held.set(rough.n + k, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]) })
      this.pins = [...held].map(([i, at]) => ({ i: i * 3, at }))
    }
    const start = rough.n
    parents.forEach(([a, b], k) => { for (let c = 0; c < 3; c++) this.p[(start + k) * 3 + c] = (rough.p[a * 3 + c] + rough.p[b * 3 + c]) / 2 })
    this.q.set(this.p)
  }
  finish(body: Wearer) {
    const solid = resting(body.solid)
    for (let f = 0; f < 34; f++) this.step(solid, GRAVITY * 0.15, f < 22 ? 0.95 : 0.8, 10)
    this.iron(solid)
  }

  private step(touch: Touch, gravity: number, keep: number, rounds: number) {
    const { p, q, a, b, rest, stiff } = this, n3 = this.n * 3, m = a.length, fold = this.fabric.fold
    for (let i = 0; i < n3; i++) { let v = (p[i] - q[i]) * keep; if (v > 0.012) v = 0.012; else if (v < -0.012) v = -0.012; q[i] = p[i]; p[i] += v }
    for (let i = 1; i < n3; i += 3) p[i] -= gravity
    for (let r = 0; r < rounds; r++) {
      const up = r & 1
      for (let k = 0; k < m; k++) {
        const e = up ? m - 1 - k : k, i = a[e], j = b[e], dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
        // Threads resist pulling fully and pushing less, so cloth can crumple into soft folds.
        const s = ((l - rest[e]) / l) * 0.5 * stiff[e] * (l < rest[e] && e < this.threads ? fold : 1), x = dx * s, y = dy * s, z = dz * s
        p[i] += x; p[i + 1] += y; p[i + 2] += z; p[j] -= x; p[j + 1] -= y; p[j + 2] -= z
      }
      if (r % 4 === 3 || r === rounds - 1) this.rub(touch, r === rounds - 1)
    }
  }
  /** Pushes points out of the body. On the last round, touching points also lose most of their sliding. */
  private rub(touch: Touch, last: boolean) {
    const { p, q, leg } = this, skin = this.fabric.skin, way: V3 = [0, 0, 0], grip = this.fabric.drag
    for (let i = 0; i < p.length; i += 3) {
      const d = touch(p[i], p[i + 1], p[i + 2], way)
      if (d < skin) {
        const push = Math.min(0.02, skin - d)
        p[i] += way[0] * push; p[i + 1] += way[1] * push; p[i + 2] += way[2] * push
        if (last) for (let c = 0; c < 3; c++) q[i + c] += (p[i + c] - q[i + c]) * grip
      }
      if (p[i + 1] < 0.003) { p[i + 1] = 0.003; if (last) { q[i] += (p[i] - q[i]) * grip; q[i + 2] += (p[i + 2] - q[i + 2]) * grip } }
      const side = leg[i / 3]
      if (side && p[i] * side < 0.003) p[i] = 0.003 * side
    }
    this.gather()
    // An undone zip: the edges stay apart, close together at the collar and further apart below.
    for (const { i, side, far } of this.zip) p[i] = Math.max(far * this.apartness, Math.min(far * this.apartness + 0.012, p[i] * side)) * side
    this.hug()
    for (const { i, at } of this.pins) for (let c = 0; c < 3; c++) p[i + c] = q[i + c] = at[c]
  }
  /** Loose cloth hangs in folds close to the body. A net this coarse would stand out like a tent instead. */
  private gather() {
    const { p, hanger } = this
    if (!hanger) return
    const { shape, high, low, loose } = hanger, e = 0.004
    for (const i of this.body) {
      const y = p[i + 1]
      if (y > high) continue
      const most = 0.012 + loose * smooth((high - y) / (high - low)), x = p[i], z = p[i + 2], d = shape(x, Math.max(y, low), z)
      if (d <= most) continue
      const at = Math.max(y, low), nx = shape(x + e, at, z) - d, nz = shape(x, at, z + e) - d, l = Math.hypot(nx, nz) || 1, by = Math.min(0.01, (d - most) * 0.5)
      p[i] -= (nx / l) * by; p[i + 2] -= (nz / l) * by
    }
  }
  private hug() {
    const { p, neck } = this
    if (!neck.length) return
    let long = 0
    const mid = [0, 0, 0]
    neck.forEach((i, j) => { const o = neck[(j + 1) % neck.length]; long += Math.hypot(p[i] - p[o], p[i + 1] - p[o + 1], p[i + 2] - p[o + 2]); for (let c = 0; c < 3; c++) mid[c] += p[i + c] / neck.length })
    if (long <= this.round) return
    const k = Math.max(0.92, this.round / long)
    for (const i of neck) for (let c = 0; c < 3; c++) p[i + c] = mid[c] + (p[i + c] - mid[c]) * k
  }
  /** Softens the last small ripples that come from the net itself, not from the cloth. */
  private iron(touch: Touch) {
    const { p, a, b } = this, sum = new Float32Array(this.n * 3), count = new Float32Array(this.n)
    for (let r = 0; r < 4; r++) {
      sum.fill(0); count.fill(0)
      for (let e = 0; e < this.threads; e++) {
        const i = a[e], j = b[e]
        for (let c = 0; c < 3; c++) { sum[i + c] += p[j + c]; sum[j + c] += p[i + c] }
        count[i / 3]++; count[j / 3]++
      }
      const k = r & 1 ? -0.36 : 0.4 // out and back again, so the cloth does not shrink
      for (let i = 0; i < this.n; i++) if (!this.cloth.rim[i]) for (let c = 0; c < 3; c++) p[i * 3 + c] += (sum[i * 3 + c] / count[i] - p[i * 3 + c]) * k
    }
    this.rub(touch, false)
  }
}

const resting = (g: Grid): Touch => (x, y, z, out) => sample(g, x, y, z, out)
/** The torso from its grid, with moving arms and legs worked out on the spot. */
function touching(trunk: Grid, limbs: Field): Touch {
  const e = 0.002
  return (x, y, z, out) => {
    const a = sample(trunk, x, y, z, out), b = limbs(x, y, z)
    if (b > 0.04 && a > 0.04) return Math.min(a, b)
    if (a < b - JOIN) return a
    const nx = limbs(x + e, y, z) - b, ny = limbs(x, y + e, z) - b, nz = limbs(x, y, z + e) - b, l = Math.hypot(nx, ny, nz) || 1
    if (b < a - JOIN || a === 1) { out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return b }
    const t = Math.min(1, Math.max(0, 0.5 + (a - b) / (2 * JOIN)))
    out[0] += (nx / l - out[0]) * t; out[1] += (ny / l - out[1]) * t; out[2] += (nz / l - out[2]) * t
    const n = Math.hypot(...out) || 1
    out[0] /= n; out[1] /= n; out[2] /= n
    return melt(a, b, JOIN)
  }
}

function blend(a: Pose, b: Pose, t: number): Pose {
  const mixed = <T extends Record<string, number>>(p: T, q: T) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v + (q[k] - v) * t])) as T
  const side = (k: 'left' | 'right') => ({ arm: mixed(a[k].arm, b[k].arm), leg: mixed(a[k].leg, b[k].leg) })
  return { ...b, left: side('left'), right: side('right') }
}
