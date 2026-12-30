import { triangulate } from './delaunay'
import type { HalfMarks, Landmarks } from './landmarks'
import { type P2, gap, relax, resample } from './outline'

/** One side of a panel: where it lies on the clean pattern (metres, y up) and on the photo (pixels). */
export type Edge = { name: 'outer' | 'cuff' | 'inner' | 'side' | 'hem' | 'neck' | 'waist' | 'zip'; open: boolean; at: P2[]; photo: P2[] }
export type Panel = Edge[]
export type Pattern = { front: Panel; back: Panel; kind: Landmarks['kind'] }
export type Cutting = {
  scale: number
  /** Stretches the garment sideways only. */
  widen: number
  /** How much wider than that it is at the chest. It grows from the neck outwards, and sleeves only move along. */
  room?: number
  /** The widest a short sleeve's opening may be, laid flat, in metres. */
  snug?: number | null
  /** The least room a sleeve has round the upper arm, laid flat, in metres. */
  arm?: number
  /** How much smaller things look per metre towards the top, because the phone was held at the hem end. */
  perspective: number
  /** Longest believable distance from waist to crotch, in metres. */
  rise: number
  /** Longest believable sleeve from the shoulder, in metres, so cuffs end at the wrist. */
  sleeve: number
  /** The front neck opening: its depth compared with half its width, and how round it is (below 1 is a V). */
  neckline: { depth: number; round: number }
}

const FINE = 64
const INSET = 5 // photo pixels; keeps the rough edge of the cut-out off the cloth
const SEAM = 11 // more on seams, where the photo shows both sides of the fold. The back takes even more, or both sides of a seam would mirror each other
const mid = (a: number, b: number) => (a + b) / 2

/** Draws a clean, mirrored front and back from the fitting points, and notes where each edge lies in the photo. */
export function cutPattern(l: Landmarks, { scale, widen, room = 1, snug, arm = 0, perspective, rise, sleeve, neckline }: Cutting): Pattern {
  const [r, m] = l.sides, y0 = mid(r.neck[1], m.neck[1]), centre = (l.height * scale) / 2
  const own = scale * widen, neck = (Math.abs(r.neck[0] - m.neck[0]) / 2) * own, chest = r.armpit && m.armpit ? (Math.abs(r.armpit[0] - m.armpit[0]) / 2) * own : 0
  const roomy = (x: number) => { const a = Math.abs(x); return room === 1 || a <= neck || chest <= neck ? x : Math.sign(x) * (a + chest * (room - 1) * Math.min(1, (a - neck) / (chest - neck))) }
  const metres = ([x, y]: P2): P2 => { const down = (y - y0) * scale; return [roomy(x * own * (1 - perspective * (down - centre))), -down] }
  /** The average of the left and the right side, so a crooked photo still gives a straight garment. */
  const pair = (get: (h: HalfMarks) => P2[], smooth: number, straight = false) => {
    const pr = resample(get(r), FINE), pl = resample(get(m), FINE), both = pr.map((p, i): P2 => { const a = metres(p), b = metres(pl[i]); return [mid(a[0], -b[0]), mid(a[1], b[1])] })
    const at = straight ? resample([both[0], both[FINE - 1]], FINE) : relax(both, smooth)
    return { at, right: relax(pr, 4), left: relax(pl, 4) }
  }
  const mirror = (at: P2[]) => at.map(([x, y]): P2 => [-x, y])
  const edges: { name: Edge['name']; open: boolean; at: P2[]; right: P2[]; left: P2[] }[] = []
  const add = (name: Edge['name'], open: boolean, e: { at: P2[]; right: P2[]; left: P2[] }) => edges.push({ name, open, ...e })

  const outer = (h: HalfMarks) => (h.collar ? [h.neck, ...h.lines.outer] : h.lines.outer)
  if (l.kind === 'trousers') {
    const crotch = Math.max(metres(l.crotch!)[1], -rise), pocket = l.crotch!
    const seam = (h: HalfMarks) => {
      const top = y0 - crotch / scale, s = Math.sign(h.cuff![1][0])
      // Where the legs lie on each other in the photo, the seam is the middle line.
      return pocket[1] - top < 4 ? h.lines.inner : [...h.lines.inner.slice(0, -1), [s * 2, pocket[1] - 4] as P2, [s * 2, top] as P2]
    }
    add('outer', false, pair(outer, 24))
    add('cuff', true, pair((h) => h.lines.cuff, 0, true))
    const inner = pair(seam, 6)
    inner.at[FINE - 1] = [0, inner.at[FINE - 1][1]]
    add('inner', false, inner)
    // Stretchy legs look thinner lying flat than any ankle is.
    const [leg, cuff] = edges, thin = 0.112 - Math.abs(cuff.at[0][0] - cuff.at[FINE - 1][0]), end = cuff.at[0][1]
    if (thin > 0) {
      const spread = (line: P2[], side: number) => line.forEach((p) => { if (p[1] < crotch) p[0] += (side * thin * (p[1] - crotch)) / (end - crotch) / 2 })
      spread(leg.at, 1); spread(inner.at, -1)
      cuff.at.forEach((p, i) => { p[0] += thin * (0.5 - i / (FINE - 1)) })
    }
  } else {
    add('outer', false, pair(outer, l.kind === 'skirt' ? 40 : 12))
    if (l.kind === 'top') {
      add('cuff', true, pair((h) => h.lines.cuff, 30, l.sleeve !== 'none'))
      if (l.sleeve !== 'none') add('inner', false, pair((h) => h.lines.inner, 20))
      add('side', false, pair((h) => h.lines.side, 90))
      if (l.sleeve !== 'none') openSleeve(l.sleeve === 'long', edges[0].at, edges[1].at, edges[2].at, edges[3].at, sleeve, snug ?? null, arm)
    }
    const hem = pair((h) => h.lines.hem, 200)
    hem.at[FINE - 1] = [0, hem.at[FINE - 1][1]]
    add('hem', true, hem)
  }

  const right = edges.map((e): Edge => ({ name: e.name, open: e.open, at: e.at, photo: e.right }))
  const left = [...edges].reverse().map((e): Edge => ({ name: e.name, open: e.open, at: mirror(e.at).reverse(), photo: [...e.left].reverse() }))
  const last = right[right.length - 1], first = left[0]
  // The hem is one edge from side to side; only its two ends are sewn.
  const shared: Panel = last.name === 'hem' ? [...right.slice(0, -1), { ...last, at: [...last.at, ...first.at.slice(1)], photo: [...last.photo, ...first.photo.slice(1)] }, ...left.slice(1)] : [...right, ...left]
  const wide = edges[0].at[0][0], topPhoto = resample([...[...m.lines.top].reverse(), ...r.lines.top], FINE), name = l.kind === 'top' ? 'neck' as const : 'waist' as const
  const dipPhoto = (Math.max(...topPhoto.map((p) => p[1])) - y0) * scale
  const opening = (depth: number, round: number): P2[] => Array.from({ length: FINE }, (_, i) => { const a = Math.PI * (1 - i / (FINE - 1)); return [wide * Math.cos(a), -depth * Math.sin(a) ** round] })
  const dip = l.kind === 'top' ? Math.min(0.03, Math.max(0.014, dipPhoto)) : 0.006
  const backNeck: Edge = { name, open: true, at: opening(dip, 1), photo: topPhoto }
  const depth = neckline.depth * wide
  const frontNeck: Edge = l.kind !== 'top' || depth <= dip ? { ...backNeck, at: opening(l.kind === 'top' ? dip : 0.016, 1) } : {
    name, open: true, at: opening(depth, neckline.round),
    photo: opening(depth + 0.12 * wide, neckline.round).map(([x, y]): P2 => { const t = (x / wide + 1) / 2; return [m.neck[0] + (r.neck[0] - m.neck[0]) * t, m.neck[1] + (r.neck[1] - m.neck[1]) * t - y / scale] }),
  }
  const finish = (panel: Panel, seam: number): Panel => inset(panel, seam).map((e) => ({ ...e, photo: e.photo.map(l.toPhoto) }))
  return { front: finish([...shared, frontNeck], SEAM), back: finish([...shared, backNeck], SEAM * 2.6), kind: l.kind }
}

const SLOPE = 0.55 // radians below level

/**
 * Folds hide how wide a sleeve is, and long sleeves lie bent or on top of the body. The pattern gives every sleeve
 * the room an arm needs, and has long ones straight out from the shoulder, as long as they are.
 */
function openSleeve(long: boolean, outer: P2[], cuff: P2[], inner: P2[], side: P2[], longest: number, snug: number | null, arm: number) {
  let armpit = side[0], k = outer.findIndex((p) => p[0] > armpit[0] * (long ? 0.9 : 0.75))
  if (k < 1 || k > outer.length - 8) k = Math.floor(outer.length / 3)
  const [x, y] = outer[k], tip = outer[outer.length - 1], slope = long ? SLOPE : Math.min(1, Math.max(0.2, Math.atan2(y - tip[1], tip[0] - x))), c = Math.cos(slope), s = -Math.sin(slope)
  const seen = gap(cuff[0], cuff[cuff.length - 1]), wide = long ? Math.min(Math.max(0.17, arm), Math.max(0.1, seen)) : Math.max(arm, Math.min(snug ?? 9, Math.max(seen, armpit[0] * 0.58)))
  // How far the armpit is below the sleeve's upper edge. It is never much less than this next to the chest.
  const need = Math.max(armpit[0] * (long ? 0.66 : 0.6), arm * (long ? 1.12 : 1)), short = need - ((x - armpit[0]) * -s + (y - armpit[1]) * c)
  if (short > 0) {
    const lower = armpit[1] - short / c, from = side.findIndex((p) => p[1] < lower)
    if (from > 0) side.splice(0, side.length, ...resample(side.slice(from), side.length))
    armpit = side[0]
  }
  if (long) {
    const all = outer.reduce((d, p, i) => (i > k ? d + gap(p, outer[i - 1]) : 0), 0), fit = Math.min(1, longest / all)
    let run = 0
    for (let i = k + 1, was = outer[k]; i < outer.length; i++) { const now = outer[i]; run += gap(now, was) * fit; was = now; outer[i] = [x + c * run, y + s * run] }
    outer.splice(0, outer.length, ...relax(outer, 6))
  } else if (Math.abs(seen - wide) < 1e-6 && short <= 0) return
  const end = outer[outer.length - 1], fill = (line: P2[], a: P2, b: P2) => line.forEach((_, i) => { const t = i / (line.length - 1); line[i] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] })
  const low: P2 = [Math.max(end[0] + s * wide, armpit[0] + 0.02), end[1] - c * wide]
  fill(cuff, end, low)
  fill(inner, low, armpit)
}

/** Takes the back panel's picture places from a photo of the back. Seen from behind, left and right are swapped. */
export function withBack(pattern: Pattern, seen: Pattern): Pattern | null {
  const n = pattern.back.length - 1, twin = (k: number) => seen.back[k === n ? n : n - 1 - k]
  if (seen.back.length !== n + 1 || seen.kind !== pattern.kind || pattern.back.some((e, k) => twin(k).name !== e.name)) return null
  return { ...pattern, back: pattern.back.map((e, k) => ({ ...e, photo: [...twin(k).photo].reverse() })) }
}

/** Moves the photo side of every edge a little into the cloth. */
function inset(panel: Panel, seam: number): Panel {
  return panel.map((e) => ({
    ...e,
    photo: e.photo.map((p, i): P2 => {
      const by = e.name === 'neck' ? 8 : INSET + (e.open ? 0 : (seam - INSET) * Math.min(1, i / 6, (e.photo.length - 1 - i) / 6))
      const a = e.photo[Math.max(0, i - 2)], b = e.photo[Math.min(e.photo.length - 1, i + 2)], l = gap(a, b) || 1
      // The panel runs clockwise in the photo, so the cloth is to the right of the way we walk.
      return [p[0] - ((b[1] - a[1]) / l) * by, p[1] + ((b[0] - a[0]) / l) * by]
    }),
  }))
}

type Mark = { edge: number; t: number }
/** The two panels as one sewn net. Seam points belong to both panels. */
export type Cloth = {
  pattern: Pattern
  /** Where each point lies on the flat pattern. Distances between neighbours are the cloth's true size. */
  flat: P2[]
  /** 1 front, -1 back, 0 on a seam. */
  side: number[]
  /** Which opening a point lies on, if any. */
  rim: (Edge['name'] | null)[]
  front: number[]
  back: number[]
  uvFront: P2[]
  uvBack: P2[]
  marks: Mark[][]
  /** Points on an open zip: 1 for the wearer's left half, -1 for the right, 0 elsewhere. */
  slit: number[]
  /** For a refined net: the two points each new point lies between. */
  parents: [number, number][]
}

export function pointOn(line: P2[], t: number): P2 {
  const f = Math.min(1, Math.max(0, t)) * (line.length - 1), i = Math.min(line.length - 2, Math.floor(f)), k = f - i
  return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]
}
const lengthOf = (line: P2[]) => line.reduce((s, p, i) => (i ? s + gap(p, line[i - 1]) : 0), 0)

/** `open` cuts the front down the middle, for a zip that is undone. */
export function sew(pattern: Pattern, step: number, open = false): Cloth {
  const c: Cloth = { pattern, flat: [], side: [], rim: [], front: [], back: [], uvFront: [], uvBack: [], marks: [], slit: [], parents: [] }
  const point = (at: P2, side: number, rim: Cloth['rim'][number], marks: Mark[]) => { c.flat.push(at); c.side.push(side); c.rim.push(rim); c.marks.push(marks); c.slit.push(0); c.uvFront.push([0, 0]); c.uvBack.push([0, 0]); return c.flat.length - 1 }
  const n = pattern.front.length, even = pattern.front.map((e) => resample(e.at, FINE)), counts = even.map((line) => Math.max(2, Math.round(lengthOf(line) / step)))
  // Corners first: every edge starts at one, and both panels share it.
  const corner: number[] = []
  for (let k = 0; k < n; k++) {
    const before = (k - 1 + n) % n
    corner.push(point(even[k][0], 0, pattern.front[k].open ? pattern.front[k].name : pattern.front[before].open ? pattern.front[before].name : null, [{ edge: k, t: 0 }, { edge: before, t: 1 }]))
  }
  const ring: { front: number[]; back: number[] } = { front: [], back: [] }
  for (let k = 0; k < n; k++) {
    const e = pattern.front[k]
    ring.front.push(corner[k]); ring.back.push(corner[k])
    for (let i = 1; i < counts[k]; i++) {
      const t = i / counts[k], mark = [{ edge: k, t }]
      if (!e.open) { const id = point(pointOn(even[k], t), 0, null, mark); ring.front.push(id); ring.back.push(id) } else {
        // An open zip needs a point exactly in the middle of the neck and the hem.
        const middle = open && e.name !== 'cuff' && i === Math.round(counts[k] / 2), m = middle ? 0.5 : t, at = pointOn(even[k], m)
        ring.front.push(point(middle ? [0, at[1]] : at, 1, e.name, [{ edge: k, t: m }]))
        ring.back.push(point(pointOn(resample(pattern.back[k].at, FINE), t), -1, e.name, mark))
      }
    }
  }
  for (const side of [1, -1]) {
    const own = side > 0 ? ring.front : ring.back, poly = own.map((i) => c.flat[i]), ids = [...own]
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), row = step * 0.866, half = Math.ceil(Math.max(...xs) / step) + 1
    for (let y = Math.max(...ys) - row * 0.7, j = 0; y > Math.min(...ys); y -= row, j++) for (let i = -half; i <= half; i++) {
      const p: P2 = [(i + (j & 1 ? 0.5 : 0)) * step, y]
      if (open && side > 0 && Math.abs(p[0]) < step * 0.6) continue
      if (inside(poly, p) && away(poly, p) > step * 0.52) ids.push(point(p, side, null, []))
    }
    if (open && side > 0) {
      const mids = own.filter((i) => Math.abs(c.flat[i][0]) < 1e-9).map((i) => c.flat[i][1]).sort((a, b) => a - b), n = Math.round((mids[1] - mids[0]) / step)
      for (let i = 1; i < n; i++) ids.push(point([0, mids[0] + ((mids[1] - mids[0]) * i) / n], side, null, []))
    }
    const all = ids.map((i) => c.flat[i]), t = triangulate(all.map(([x, y], i): P2 => [x + Math.sin(i * 12.9) * step * 1e-4, y + Math.cos(i * 7.3) * step * 1e-4]))
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, d] = [all[t[i]], all[t[i + 1]], all[t[i + 2]]]
      if (!inside(poly, [(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3])) continue
      if (Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) < step * step * 0.03) continue
      if (side > 0) c.front.push(ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]); else c.back.push(ids[t[i]], ids[t[i + 2]], ids[t[i + 1]])
    }
  }
  if (open) unzip(c)
  spread(c, 'front', 160)
  spread(c, 'back', 160)
  return c
}

/** Cuts the front along its middle line, so each half has its own edge. */
function unzip(c: Cloth) {
  const line = [...new Set(c.front)].filter((i) => Math.abs(c.flat[i][0]) < 1e-9), twin = new Map<number, number>()
  for (const i of line) {
    c.slit[i] = 1
    c.rim[i] ??= 'zip'
    twin.set(i, c.flat.push([...c.flat[i]]) - 1)
    c.side.push(1); c.rim.push(c.rim[i]); c.marks.push(c.marks[i]); c.slit.push(-1); c.uvFront.push([0, 0]); c.uvBack.push([0, 0])
  }
  for (let t = 0; t < c.front.length; t += 3) {
    const x = c.flat[c.front[t]][0] + c.flat[c.front[t + 1]][0] + c.flat[c.front[t + 2]][0]
    if (x < 0) for (let e = 0; e < 3; e++) c.front[t + e] = twin.get(c.front[t + e]) ?? c.front[t + e]
  }
}

/** Finds the photo position of every point: exact on the edges, and spread evenly between them. */
function spread(c: Cloth, which: 'front' | 'back', rounds: number) {
  const uv = which === 'front' ? c.uvFront : c.uvBack, tris = c[which], panel = c.pattern[which], near = new Map<number, Set<number>>()
  for (let i = 0; i < tris.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = tris[i + e], b = tris[i + ((e + 1) % 3)]
    for (const [p, q] of [[a, b], [b, a]]) { if (!near.has(p)) near.set(p, new Set()); near.get(p)!.add(q) }
  }
  // Start from a plain straight copy and spread only the difference, so the weave is not distorted.
  const pairs = panel.flatMap((e) => [0, 21, 42].map((i) => [e.at[i], e.photo[i]])), fit = affine(pairs as [P2, P2][])
  const shift = new Map<number, P2>()
  for (const p of near.keys()) {
    const m = c.marks[p][0], base = fit(c.flat[p])
    if (m) { const q = pointOn(resampled(panel[m.edge]), m.t); shift.set(p, [q[0] - base[0], q[1] - base[1]]) } else shift.set(p, [0, 0])
  }
  const free = [...near.keys()].filter((p) => !c.marks[p].length).map((p) => ({ p, around: [...near.get(p)!] }))
  for (let r = 0; r < rounds; r++) for (const { p, around } of r & 1 ? free : [...free].reverse()) {
    let x = 0, y = 0
    for (const q of around) { const s = shift.get(q)!; x += s[0]; y += s[1] }
    const s = shift.get(p)!, k = 1.6
    s[0] += (x / around.length - s[0]) * k; s[1] += (y / around.length - s[1]) * k
  }
  for (const [p, s] of shift) { const base = fit(c.flat[p]); uv[p] = [base[0] + s[0], base[1] + s[1]] }
}
const kept = new WeakMap<Edge, P2[]>()
const resampled = (e: Edge) => { if (!kept.has(e)) kept.set(e, matched(e)); return kept.get(e)! }
/** The photo line, spaced so that equal steps match equal steps along the pattern. */
function matched(e: Edge): P2[] {
  const at = [0]
  for (let i = 1; i < e.at.length; i++) at.push(at[i - 1] + gap(e.at[i], e.at[i - 1]))
  const total = at[at.length - 1]
  let k = 0
  return e.at.map((_, i) => {
    const d = (total * i) / (e.at.length - 1)
    while (k < at.length - 2 && at[k + 1] < d) k++
    return pointOn(e.photo, (k + (at[k + 1] > at[k] ? (d - at[k]) / (at[k + 1] - at[k]) : 0)) / (e.at.length - 1))
  })
}

function affine(pairs: [P2, P2][]): (p: P2) => P2 {
  const n = pairs.length, mean = (f: (p: [P2, P2]) => number) => pairs.reduce((s, p) => s + f(p), 0) / n
  const ax = mean((p) => p[0][0]), ay = mean((p) => p[0][1]), bx = mean((p) => p[1][0]), by = mean((p) => p[1][1])
  let re = 0, im = 0, size = 0
  // The pattern has y up and the photo y down, so flip while fitting a turn and a scale.
  for (const [p, q] of pairs) { const x = p[0] - ax, y = -(p[1] - ay), u = q[0] - bx, v = q[1] - by; re += x * u + y * v; im += x * v - y * u; size += x * x + y * y }
  re /= size; im /= size
  return ([x, y]) => { const px = x - ax, py = -(y - ay); return [bx + re * px - im * py, by + im * px + re * py] }
}

export function inside(poly: P2[], [x, y]: P2): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit
  }
  return hit
}
function away(poly: P2[], [x, y]: P2): number {
  let best = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], ux = poly[j][0] - ax, uy = poly[j][1] - ay, t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)))
    best = Math.min(best, (x - ax - ux * t) ** 2 + (y - ay - uy * t) ** 2)
  }
  return Math.sqrt(best)
}

/** Splits every triangle in four. New points on an edge are placed on its true curve. */
export function refine(c: Cloth): Cloth {
  const f: Cloth = { ...c, flat: [...c.flat], side: [...c.side], rim: [...c.rim], uvFront: [...c.uvFront], uvBack: [...c.uvBack], marks: [...c.marks], slit: [...c.slit], parents: [], front: [], back: [] }
  const between = new Map<string, number>(), half = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const middle = (a: number, b: number, side: number) => {
    let shared: { edge: number; t: number } | null = null
    for (const p of c.marks[a]) for (const q of c.marks[b]) if (p.edge === q.edge && Math.abs(p.t - q.t) < 0.6) shared = { edge: p.edge, t: (p.t + q.t) / 2 }
    const seam = shared && !c.pattern.front[shared.edge].open, key = `${Math.min(a, b)},${Math.max(a, b)},${seam ? 0 : side}`
    const known = between.get(key)
    if (known !== undefined) return known
    const panel = c.pattern[side > 0 ? 'front' : 'back'], at = shared ? pointOn(resample(panel[shared.edge].at, FINE), shared.t) : half(c.flat[a], c.flat[b])
    const id = f.flat.push(at) - 1
    f.side.push(seam ? 0 : side); const cut = c.slit[a] && c.slit[a] === c.slit[b] && c.flat[a][0] === 0 && c.flat[b][0] === 0 ? c.slit[a] : 0
    f.slit.push(cut); f.rim.push(shared && !seam ? panel[shared.edge].name : cut ? 'zip' : null); f.marks.push(shared ? [shared] : [])
    f.uvFront.push(shared && side > 0 ? pointOn(resampled(c.pattern.front[shared.edge]), shared.t) : half(c.uvFront[a], c.uvFront[b]))
    f.uvBack.push(shared ? pointOn(resampled(c.pattern.back[shared.edge]), shared.t) : half(c.uvBack[a], c.uvBack[b]))
    f.parents.push([a, b])
    between.set(key, id)
    return id
  }
  for (const [from, to, side] of [[c.front, f.front, 1], [c.back, f.back, -1]] as const) for (let i = 0; i < from.length; i += 3) {
    const [a, b, d] = [from[i], from[i + 1], from[i + 2]], ab = middle(a, b, side), bd = middle(b, d, side), da = middle(d, a, side)
    to.push(a, ab, da, ab, b, bd, da, bd, d, ab, bd, da)
  }
  return f
}
