import type { ItemType } from '../domain/types'
import { type P2, type Pocket, gap, pockets, relax, resample, trace } from './outline'

/** Fitting points of one half. `outer` runs from the neck or waist to the cuff, `inner` from the cuff to the armpit or crotch. */
export type HalfMarks = {
  /** Where the neck meets the shoulder, or the end of the waistband. */
  neck: P2
  /** Foot of a standing collar, when there is one. */
  collar: P2 | null
  /** The two corners of the sleeve or leg opening. On a sleeveless top: the armhole's top and bottom. */
  cuff: [P2, P2] | null
  armpit: P2 | null
  hem: P2
  lines: { top: P2[]; outer: P2[]; cuff: P2[]; inner: P2[]; side: P2[]; hem: P2[] }
}
export type Landmarks = {
  kind: 'top' | 'trousers' | 'skirt'
  sleeve: 'none' | 'short' | 'long'
  /** The wearer's left (right in the photo) and right, in a straightened frame where the middle is x = 0. */
  sides: [HalfMarks, HalfMarks]
  crotch: P2 | null
  /** True when the sleeves hang beside the body and hide part of it, so it is wider than it looks. */
  hanging: boolean
  height: number
  toPhoto: (p: P2) => P2
  fromPhoto: (p: P2) => P2
}
export type Problem = { problem: string }
const no = (problem: string): Problem => ({ problem })

const POINTS = 1100
const SEEN = 0.2 // the least of a top's height that has to show between armpit and hem
const TOPS: (ItemType | null)[] = ['top', 'jumper', 'jacket', 'dress']

export function findLandmarks(type: ItemType | null, mask: Uint8Array, w: number, h: number): Landmarks | Problem {
  if (type !== 'bottom' && !TOPS.includes(type)) return no('This kind of item is not dressed on the body.')
  const edge = trace(mask, w, h)
  if (edge.length < 200) return no('The cut-out is empty or too small.')
  const { angle, cx, cy, match } = straighten(mask, w, h), c = Math.cos(angle), s = Math.sin(angle)
  const toPhoto = ([x, y]: P2): P2 => [cx + x * c - y * s, cy + x * s + y * c]
  const fromPhoto = ([x, y]: P2): P2 => [(x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c]
  const line = relax(resample(edge, POINTS, true), 3, true).map(fromPhoto)
  if (match < 0.8) return no('The two halves are too different. Lay it flat and straight.')
  const halves = split(line)
  if (!halves) return no('The outline is broken.')
  const ys = line.map((p) => p[1]), top = Math.min(...ys), height = Math.max(...ys) - top
  const round = rollTo(line, halves.start)
  const between = pockets(round).find((p) => {
    const a = round[p.from], b = round[p.to], d = round[p.deepest]
    return a[0] * b[0] < 0 && a[1] > top + height * 0.5 && Math.abs(d[0]) < height * 0.12 && p.depth > height * 0.05
  })
  const found = halves.sides.map((path) => (type === 'bottom' ? bottomHalf(path, top, height, Boolean(between)) : type === 'dress' ? dressHalf(path, top, height) : topHalf(path, top, height)))
  if (type !== 'bottom' && between && between.depth > height * 0.15) {
    // Under a cropped top with long sleeves the space is as wide as its hem. Between two legs it ends in a point.
    const high = round.slice(between.from, between.to + 1).filter((p) => p[1] < round[between.deepest][1] + between.depth * 0.15).map((p) => p[0])
    if (Math.max(...high) - Math.min(...high) < height * 0.25) return no('This looks like trousers.')
  }
  const [a, b] = found
  if ('problem' in a) return a
  if ('problem' in b) return b
  const sides = type === 'bottom' ? [a, b] as Draft[] : neckPair([a, b] as Draft[], top, height)
  if (!sides) return no('The neck could not be found.')
  const marks = sides.map((d, i) => finish(d, i === 1)) as [HalfMarks, HalfMarks]
  if (type !== 'bottom') marks.forEach(freeSleeve)
  const problem = check(type!, sides as [Draft, Draft], height)
  if (problem) return no(problem)
  const reach = marks.map((m) => (m.cuff && m.armpit ? gap(middle(...m.cuff), m.armpit) : 0))
  const lowest = halves.sides[0][halves.sides[0].length - 1]
  return {
    kind: type !== 'bottom' ? 'top' : between ? 'trousers' : 'skirt',
    sleeve: type === 'bottom' || sides[0].sleeveless ? 'none' : (reach[0] + reach[1]) / 2 > Math.abs(marks[0].armpit![0]) * 1.05 ? 'long' : 'short',
    sides: marks, crotch: between ? lowest : null, hanging: sides.some((d) => d.hanging), height, toPhoto, fromPhoto,
  }
}

/** Finds the line that folds the item best onto itself. */
function straighten(mask: Uint8Array, w: number, h: number) {
  const q = Math.max(1, Math.round(Math.max(w, h) / 130)), dots: P2[] = []
  let cx = 0, cy = 0
  for (let y = 0; y < h; y += q) for (let x = 0; x < w; x += q) if (mask[y * w + x]) { dots.push([x, y]); cx += x; cy += y }
  cx /= dots.length; cy /= dots.length
  const on = (x: number, y: number) => { const i = Math.round(x), j = Math.round(y); return i >= 0 && j >= 0 && i < w && j < h && mask[j * w + i] === 1 }
  const score = (angle: number, shift: number) => {
    const c = Math.cos(angle), s = Math.sin(angle)
    let hit = 0
    for (const [px, py] of dots) {
      const x = (px - cx) * c + (py - cy) * s - shift, y = -(px - cx) * s + (py - cy) * c, m = shift - x
      if (on(cx + m * c - y * s, cy + m * s + y * c)) hit++
    }
    return hit / dots.length
  }
  let best = { match: -1, angle: 0, shift: 0 }
  const search = (a0: number, s0: number, da: number, ds: number, n: number) => {
    for (let i = -n; i <= n; i++) for (let j = -4; j <= 4; j++) {
      const angle = a0 + i * da, shift = s0 + j * ds, match = score(angle, shift) - Math.abs(angle) * 0.02
      if (match > best.match) best = { match, angle, shift }
    }
  }
  search(0, 0, 0.05, q * 1.5, 6)
  search(best.angle, best.shift, 0.012, q * 0.5, 4)
  return { angle: best.angle, match: best.match, cx: cx + best.shift * Math.cos(best.angle), cy: cy + best.shift * Math.sin(best.angle) }
}

const rollTo = (line: P2[], start: number) => [...line.slice(start), ...line.slice(0, start)]

/** Splits the outline at the middle. Both halves run from top to bottom with x pointing outwards. */
function split(line: P2[]): { sides: [P2[], P2[]]; start: number } | null {
  const cross = line.map((p, i) => ({ i, y: p[1], hit: p[0] <= 0 !== line[(i + 1) % line.length][0] <= 0 })).filter((k) => k.hit)
  if (cross.length < 2) return null
  const first = cross.reduce((a, b) => (b.y < a.y ? b : a)), last = cross.reduce((a, b) => (b.y > a.y ? b : a))
  const start = (first.i + 1) % line.length, turned = rollTo(line, start), end = (last.i - start + line.length) % line.length
  const right = turned.slice(0, end + 1), left = turned.slice(end + 1).reverse().map(([x, y]): P2 => [-x, y])
  return right.length > 40 && left.length > 40 ? { sides: [right, left], start } : null
}

type Draft = { path: P2[]; neck: number; collar: number | null; cuff: [number, number] | null; armpit: number | null; hem: number; sleeveless: boolean; hanging?: boolean }

const middle = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
/** How sharply the outline turns at a point, in degrees: positive on corners, negative in dents. */
function turnAt(path: P2[], i: number, arm: number): number {
  let a = i, b = i
  while (a > 0 && gap(path[a], path[i]) < arm) a--
  while (b < path.length - 1 && gap(path[b], path[i]) < arm) b++
  if (gap(path[a], path[i]) < arm * 0.6 || gap(path[b], path[i]) < arm * 0.6) return 0
  const ux = path[i][0] - path[a][0], uy = path[i][1] - path[a][1], vx = path[b][0] - path[i][0], vy = path[b][1] - path[i][1]
  return (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI
}
const furthest = (path: P2[], from: number, to: number, value: (p: P2, i: number) => number) => {
  let best = from
  for (let i = from; i <= to; i++) if (value(path[i], i) > value(path[best], best)) best = i
  return best
}

/** The corner where the side meets the hem. A tail may curve further down in the middle. */
const hemOf = (path: P2[], from: number) => furthest(path, from, path.length - 1, (p) => p[0] * 0.5 + p[1])

/** Finds the straight edge between two corners at the far end of a sleeve or leg. */
function openEnd(path: P2[], from: number, to: number, root: P2, size: number): [number, number] | null {
  const picks: number[] = []
  for (let i = from; i <= to; i += 2) picks.push(i)
  const sharp = new Map(picks.map((i) => [i, Math.min(1, Math.max(turnAt(path, i, size * 0.032), turnAt(path, i, size * 0.05)) / 75)]))
  const far = Math.max(...picks.map((i) => gap(path[i], root)))
  let best: [number, number] | null = null, bestScore = 2.6
  for (const i of picks) {
    if (sharp.get(i)! < 0.35) continue
    for (const j of picks) {
      if (j <= i || sharp.get(j)! < 0.3) continue
      const a = path[i], b = path[j], l = gap(a, b)
      if (l < size * 0.05 || l > size * 0.42) continue
      const m = middle(a, b), out = gap(m, root), across = Math.abs((b[0] - a[0]) * (m[1] - root[1]) - (b[1] - a[1]) * (m[0] - root[0])) / (l * out || 1)
      let bend = 0
      for (let k = i; k <= j; k += 2) bend = Math.max(bend, Math.abs((b[0] - a[0]) * (path[k][1] - a[1]) - (b[1] - a[1]) * (path[k][0] - a[0])) / l)
      if (bend > l * 0.22) continue
      const score = sharp.get(i)! + sharp.get(j)! + across + (1.6 * out) / far - (bend / l) * 3
      if (score > bestScore) { bestScore = score; best = [i, j] }
    }
  }
  return best
}

/** Cuts a narrow slit straight up into the outline, where a sleeve lies on the body. */
function openUp(path: P2[], at: number, length: number): P2[] {
  const [x, y] = path[at], steps = Math.ceil(length / gap(path[0], path[1])), up = Array.from({ length: steps }, (_, k) => y - (length * (k + 1)) / steps)
  return [...path.slice(0, at + 1), ...up.map((b): P2 => [x + 1, b]), ...up.reverse().map((b): P2 => [x - 1, b]), ...path.slice(at)]
}

/**
 * Shops lay a top down with the sleeves hanging beside the body, so no armpit shows. Only a notch at the bottom tells
 * where the sleeve ends and the hem begins. From there the side of the body is followed up to where the armpit must be,
 * as if the sleeve were lifted off a little.
 */
function liftSleeve(path: P2[], top: number, height: number): { path: P2[]; cuff: [number, number] | null } {
  const all = pockets(path), low = (i: number) => path[i][1] - top
  /** How much of the body shows below a dent. Without enough of it the dent is only the notch at the hem. */
  const below = (p: Pocket) => path[hemOf(path, p.deepest)][1] - path[p.deepest][1]
  /** How wide the outline is halfway from a point down to the bottom. */
  const halfway = (i: number) => { const y = (path[i][1] + top + height) / 2; return path[path.findIndex((q, k) => k >= i && q[1] >= y)]?.[0] ?? 0 }
  // A dent that starts at the top and ends on the side is an armhole, so there is no sleeve to lift. Below the dent
  // between a hood and the shoulder the outline goes on getting wider, because a sleeve follows.
  if (all.some((p) => p.depth > height * 0.02 && low(p.from) < height * 0.13 && low(p.to) > height * 0.2 && path[p.from][0] < path[p.to][0] * 1.05 && halfway(p.to) < path[p.to][0] * 1.15)) return { path, cuff: null }
  // A dent that starts on a sleeve and ends on the body is an armpit already.
  const fromSleeve = (p: Pocket) => low(p.from) > height * 0.13 || path[p.from][0] >= path[p.to][0] * 1.05
  if (all.some((p) => fromSleeve(p) && p.depth > height * 0.03 && below(p) > height * SEEN && low(p.to) > height * 0.3)) return { path, cuff: null }
  const beside = (p: Pocket) => {
    const [x, y] = path[p.deepest], sleeve = Math.max(...path.slice(0, p.deepest).filter((q) => Math.abs(q[1] - y) < height * 0.03).map((q) => q[0])) - x
    return below(p) <= height * SEEN && low(p.deepest) > height * 0.5 && low(p.from) > height * 0.7 && p.depth > height * 0.008 && x > height * 0.15 && sleeve > height * 0.05
  }
  const notch = all.filter(beside).sort((a, b) => b.depth - a.depth)[0]
  if (!notch) return { path, cuff: null }
  const [x, y] = path[notch.deepest], shoulder = path.findIndex((p) => p[0] >= x)
  const pit = path[shoulder][1] + (y - path[shoulder][1]) * 0.3
  const outer = furthest(path, shoulder, notch.deepest, (p) => p[0] + p[1])
  return {
    path: openUp(path, notch.deepest, y - pit),
    cuff: [outer, furthest(path, outer, notch.deepest, (p) => p[1] - p[0])],
  }
}

/** A hood lies above the shoulders or stands up. It is left out, so that the length counts from the neck. */
function withoutHood(path: P2[], top: number, height: number): P2[] {
  const low = (i: number) => path[i][1] - top
  // A hood is round, so it is widest a little below its top. The corners of a collar are at the very top.
  const foot = pockets(path).find((p) => p.depth > height * 0.014 && low(p.from) > height * 0.025 && low(p.from) < height * 0.13 && low(p.deepest) > height * 0.07 && low(p.to) < height * 0.4)
  if (!foot) return path
  const [x, y] = path[foot.deepest], neck: P2 = [Math.min(x * 0.95, height * 0.11), y - height * 0.015], step = gap(path[0], path[1])
  const line = (a: P2, b: P2) => { const n = Math.max(1, Math.round(gap(a, b) / step)); return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) }
  return [...line([0, y + height * 0.02], neck), ...line(neck, path[foot.deepest]), ...path.slice(foot.deepest)]
}

function topHalf(outline: P2[], top: number, height: number, opened = false): Draft | Problem {
  // Only a shop spreads a hood out like that, and then the sleeves hang too. Otherwise it is a collar.
  const plain = liftSleeve(outline, top, height), lifted = plain.cuff ? liftSleeve(withoutHood(outline, top, height), top, height) : plain, path = lifted.path, end = path.length - 1
  const dents = pockets(path).filter((p) => { const y = path[p.deepest][1] - top; return p.depth > height * 0.012 && y > height * 0.05 && y < height * 0.8 && path[p.to][1] - top > height * 0.1 })
  if (!dents.length) return no('The sleeves could not be told apart from the body.')
  const dent = dents.reduce((a, b) => (b.depth > a.depth ? b : a)), start = path[dent.from]
  if (start[1] - top < height * 0.13 && start[0] < path[dent.to][0] * 1.05) {
    const hem = hemOf(path, dent.to)
    return { path, neck: 0, collar: null, cuff: [dent.from, dent.to], armpit: dent.to, hem, sleeveless: true }
  }
  const hem = hemOf(path, dent.deepest)
  if (dent.depth < height * 0.03) return no('The sleeves could not be told apart from the body.')
  const root: P2 = [path[dent.deepest][0] * 0.85, top + height * 0.1]
  const cuff = lifted.cuff ?? openEnd(path, furthest(path, 0, dent.from, (p) => -Math.abs(p[0] - path[dent.deepest][0] * 0.6)), dent.deepest, root, height)
  // A short sleeve may lie right against the body, so that its opening ends in the armpit. Then it is lifted a little too.
  if (!cuff) return opened ? no('The ends of the sleeves could not be found.') : topHalf(openUp(path, dent.deepest, height * 0.08), top, height, true)
  const depthOf = (i: number) => { const a = path[dent.from], b = path[dent.to]; return Math.abs((b[0] - a[0]) * (path[i][1] - a[1]) - (b[1] - a[1]) * (path[i][0] - a[0])) / gap(a, b) / dent.depth }
  const armpit = furthest(path, cuff[1] + 4, Math.max(cuff[1] + 5, Math.min(end, dent.deepest + 3)), (_, i) => 1.6 * Math.min(1.2, -turnAt(path, i, height * 0.035) / 60) + 1.2 * depthOf(i))
  return { path, neck: 0, collar: null, cuff, armpit, hem, sleeveless: false, hanging: lifted.cuff !== null }
}

/** A dress is a top down to its waist. The dent of the waist itself must not be taken for the armpit. */
function dressHalf(path: P2[], top: number, height: number): Draft | Problem {
  const end = path.length - 1, wide = furthest(path, 0, end, (p) => (p[1] - top < height * 0.35 ? p[0] : -Infinity))
  const waist = furthest(path, wide, end, ([x, y]) => (y - top > height * 0.2 && y - top < height * 0.5 ? -x : -Infinity))
  const upper = topHalf(path.slice(0, waist + 1), top, (path[waist][1] - top) * 1.7)
  return 'problem' in upper ? topHalf(path, top, height) : { ...upper, path, hem: hemOf(path, waist) }
}

function bottomHalf(path: P2[], top: number, height: number, legs: boolean): Draft | Problem {
  const end = path.length - 1, neck = furthest(path, 0, end, (p) => p[0] * 0.8 - p[1])
  if (turnAt(path, neck, height * 0.05) < 38 && turnAt(path, neck, height * 0.09) < 38) return no('The waist could not be found.')
  if (!legs) {
    const hem = furthest(path, neck + 1, end, (p) => p[0] * 0.5 + p[1])
    if (turnAt(path, hem, height * 0.06) < 38) return no('The hem could not be found.')
    return { path, neck, collar: null, cuff: null, armpit: null, hem, sleeveless: true }
  }
  const cuff = openEnd(path, neck + 5, end, [path[neck][0] * 0.55, top], height)
  if (!cuff) return no('The ends of the legs could not be found.')
  return { path, neck, collar: null, cuff, armpit: null, hem: cuff[0], sleeveless: true }
}

/** Picks the two neck points together, because they sit at the same distance from the middle. */
function neckPair(sides: Draft[], top: number, height: number): Draft[] | null {
  const chest = (sides[0].path[sides[0].armpit!][0] + sides[1].path[sides[1].armpit!][0]) / 2
  const options = sides.map((d) => {
    const list: { i: number; x: number; score: number }[] = []
    for (let i = 2; i < d.cuff![0]; i++) {
      const [x, y] = d.path[i], share = x / chest
      if (share < 0.14 || share > 0.7 || y > top + height * (d.sleeveless ? 0.022 : 0.25)) continue
      const sharp = Math.max(turnAt(d.path, i, height * 0.03), turnAt(d.path, i, height * 0.05))
      list.push({ i, x, score: Math.min(1.3, sharp / 45) - ((share - 0.33) / 0.2) ** 2 })
    }
    return list
  })
  let best: [number, number] | null = null, bestScore = -9
  for (const a of options[0]) for (const b of options[1]) {
    const score = a.score + b.score - ((a.x - b.x) / (chest * 0.13)) ** 2
    if (score > bestScore) { bestScore = score; best = [a.i, b.i] }
  }
  if (!best || bestScore < -1) return null
  return sides.map((d, s) => {
    const neck = best[s], from = d.path[neck]
    // A standing collar drops steeply to the shoulder.
    let collar: number | null = null
    const foot = furthest(d.path, neck + 1, Math.min(d.cuff![0], neck + Math.round((height * 0.16) / gap(d.path[0], d.path[1]))), (_, i) => -turnAt(d.path, i, height * 0.03))
    const drop = d.path[foot][1] - from[1], run = Math.abs(d.path[foot][0] - from[0])
    if (drop > height * 0.022 && drop > run * 1.05 && -turnAt(d.path, foot, height * 0.03) > 18) collar = foot
    return { ...d, neck, collar }
  })
}

/** A long sleeve often lies against the body, which hides the armpit. Then the side seam is carried on up to where it must be. */
function freeSleeve(m: HalfMarks) {
  if (!m.armpit || !m.cuff) return
  const length = m.hem[1] - m.neck[1], y = m.neck[1] + length * 0.36
  if (m.armpit[1] < m.neck[1] + length * 0.47) return
  const lean = (m.armpit[0] - m.hem[0]) / (m.armpit[1] - m.hem[1]), pit: P2 = [m.armpit[0] + lean * (y - m.armpit[1]), y]
  m.lines.inner.push(pit)
  m.lines.side.unshift(pit)
  m.armpit = pit
}

function check(type: ItemType, [a, b]: [Draft, Draft], height: number): string | null {
  const at = (d: Draft, i: number) => d.path[i]
  const odd = (p: number, q: number, times: number) => Math.max(p, q) > Math.min(p, q) * times
  const hem = [at(a, a.hem), at(b, b.hem)]
  if (hem.some(([x]) => x < height * 0.04)) return 'The hem could not be found.'
  if (type === 'bottom') {
    const waist = at(a, a.neck)[0] + at(b, b.neck)[0]
    if (waist < height * 0.12 || waist > height * 2.2) return 'This does not look like trousers or a skirt.'
    if (a.cuff && b.cuff && odd(gap(at(a, a.cuff[0]), at(a, a.cuff[1])), gap(at(b, b.cuff[0]), at(b, b.cuff[1])), 1.8)) return 'The two legs are too different.'
    return null
  }
  const pit = [at(a, a.armpit!), at(b, b.armpit!)], chest = pit[0][0] + pit[1][0], body = (hem[0][1] + hem[1][1] - pit[0][1] - pit[1][1]) / 2
  if (chest < height * (type === 'dress' ? 0.14 : 0.32) || chest > height * 1.5) return 'This does not look like a top.'
  if (body < height * SEEN) return 'This does not look like a top.'
  if (a.sleeveless !== b.sleeveless) return 'The two sleeves are too different.'
  if (odd(gap(at(a, a.cuff![0]), at(a, a.cuff![1])), gap(at(b, b.cuff![0]), at(b, b.cuff![1])), a.hanging && b.hanging ? 4 : 2.1)) return 'The two sleeves are too different.'
  if (odd(pit[0][0], pit[1][0], 1.45)) return 'The two halves are too different. Lay it flat and straight.'
  return null
}

function finish(d: Draft, mirror: boolean): HalfMarks {
  const back = (p: P2): P2 => (mirror ? [-p[0], p[1]] : p), at = (i: number) => back(d.path[i]), part = (i: number, j: number) => d.path.slice(i, Math.max(i, j) + 1).map(back)
  const end = d.path.length - 1, legs = d.cuff && d.armpit === null, foot = d.collar ?? d.neck
  return {
    neck: at(d.neck), collar: d.collar === null ? null : at(d.collar), cuff: d.cuff && [at(d.cuff[0]), at(d.cuff[1])], armpit: d.armpit === null ? null : at(d.armpit), hem: at(d.hem),
    lines: {
      top: part(0, d.neck),
      outer: part(foot, d.cuff ? d.cuff[0] : d.hem),
      cuff: d.cuff ? part(d.cuff[0], d.cuff[1]) : [],
      inner: d.cuff ? part(d.cuff[1], legs ? end : d.armpit!) : [],
      side: d.armpit === null ? [] : part(d.armpit, d.hem),
      hem: legs ? [] : part(d.hem, end),
    },
  }
}
