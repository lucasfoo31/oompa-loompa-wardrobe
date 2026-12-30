import type { Settled } from './drape'
import { mix, smooth } from './field'
import type { Mesh } from './finish'
import type { P2 } from './outline'
import { pointOn } from './pattern'

const RIB = 0.0034
/** How far the band is from the neck edge (as a share of its width) and how far it stands off the cloth. */
const SHAPE: [number, number][] = [[0.04, -0.0012], [0, 0.0006], [0.05, 0.002], [0.3, 0.0025], [0.7, 0.0024], [0.94, 0.0018], [1, 0.0002]]

/** A knitted band that follows the neck edge of a settled top. Its color is the collar's own, from the front photo. */
export function collar({ cloth, position }: Settled, normal: Float32Array, light: Float32Array, wide: number): Mesh {
  const k = cloth.pattern.front.findIndex((e) => e.name === 'neck'), find = finder(cloth.flat), shoulder = cloth.pattern.front[0].at, p: number[] = [], n: number[] = [], shade: number[] = [], uv: number[] = [], index: number[] = []
  for (const side of [1, -1]) {
    const line = cloth.pattern[side > 0 ? 'front' : 'back'][k].at, front = cloth.pattern.front[k].at, tris = side > 0 ? cloth.front : cloth.back
    const long = line.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0), 0), steps = Math.round(long / RIB) * 2, first = p.length / 3
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, rib = i & 1 ? 1 : 0
      for (const [far, off] of SHAPE) {
        const hit = find(tris, inward(line, t, far * wide, shoulder), side > 0 ? 'front' : 'back'), own = side > 0 ? hit : find(cloth.front, inward(front, t, far * wide, shoulder), 'front')
        const at = [0, 0, 0], up = [0, 0, 0]
        let s = 0
        hit.ids.forEach((v, e) => { for (let c = 0; c < 3; c++) { at[c] += position[v * 3 + c] * hit.w[e]; up[c] += normal[v * 3 + c] * hit.w[e] } s += light[v] * hit.w[e] })
        const l = Math.hypot(...up) || 1, lift = off + (off > 0.001 ? rib * 0.0005 : 0)
        for (let c = 0; c < 3; c++) { p.push(at[c] + (up[c] / l) * lift); n.push(up[c] / l) }
        shade.push(Math.max(0.84, s) * (rib ? 1 : 0.93) * (far === 1 ? 0.86 : far === 0.04 ? 0.8 : 1))
        let u = 0, v = 0
        own.ids.forEach((q, e) => { u += cloth.uvFront[q][0] * own.w[e]; v += cloth.uvFront[q][1] * own.w[e] })
        uv.push(u, v)
      }
    }
    const row = SHAPE.length
    for (let i = 0; i < steps; i++) for (let j = 0; j + 1 < row; j++) {
      const a = first + i * row + j, b = a + row
      if (side > 0) index.push(a, a + 1, b, b, a + 1, b + 1); else index.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  return { position: Float32Array.from(p), normal: Float32Array.from(n), shade: Float32Array.from(shade), uv: Float32Array.from(uv), index: Uint32Array.from(index), split: index.length }
}

/** A point `far` metres into the cloth from the neck edge. */
function inward(line: P2[], t: number, far: number, shoulder: P2[]): P2 {
  const at = pointOn(line, t), a = pointOn(line, t - 0.03), b = pointOn(line, t + 0.03), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  // The edge is drawn from the wearer's right to left with the opening above it, so the cloth is below.
  let x = (b[1] - a[1]) / l, y = -(b[0] - a[0]) / l
  // At its ends the band runs along the shoulder seam, so the front and back halves meet.
  const s = pointOn(shoulder, 0.1), sx = (s[0] - shoulder[0][0]) * (t < 0.5 ? -1 : 1), sy = s[1] - shoulder[0][1], sl = Math.hypot(sx, sy), k = smooth(Math.min(t, 1 - t) / 0.16)
  x = mix(sx / sl, x, k); y = mix(sy / sl, y, k)
  const n = Math.hypot(x, y) || 1
  return [at[0] + (x / n) * far, at[1] + (y / n) * far]
}

type Hit = { ids: [number, number, number]; w: [number, number, number] }
/** Finds the triangle of the flat pattern a point lies in, or the nearest one. */
function finder(flat: P2[]) {
  const near = new Map<string, number[]>()
  return (tris: number[], [x, y]: P2, name: 'front' | 'back'): Hit => {
    let list = near.get(name)
    if (!list) { list = []; for (let t = 0; t < tris.length; t += 3) { const a = flat[tris[t]]; if (Math.abs(a[0]) < 0.22 && a[1] > -0.3) list.push(t) } near.set(name, list) }
    let best: Hit | null = null, worst = -Infinity
    for (const t of list) {
      const [i, j, k] = [tris[t], tris[t + 1], tris[t + 2]], a = flat[i], b = flat[j], c = flat[k]
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, m = Math.min(u, v, 1 - u - v)
      if (m > worst) { worst = m; best = { ids: [i, j, k], w: [u, v, 1 - u - v] }; if (m >= 0) break }
    }
    if (worst < 0) { const w = best!.w.map((q) => Math.max(0, q)), s = w[0] + w[1] + w[2]; best!.w = [w[0] / s, w[1] / s, w[2] / s] }
    return best!
  }
}

/** Puts the collar into the garment's own mesh, among the triangles that use the front picture. */
export function join(a: Mesh, b: Mesh): Mesh {
  const n = a.position.length / 3, both = (p: Float32Array, q: Float32Array) => { const r = new Float32Array(p.length + q.length); r.set(p); r.set(q, p.length); return r }
  const index = new Uint32Array(a.index.length + b.index.length)
  index.set(a.index.subarray(0, a.split)); index.set(b.index.map((i) => i + n), a.split); index.set(a.index.subarray(a.split), a.split + b.index.length)
  return { position: both(a.position, b.position), normal: both(a.normal, b.normal), shade: both(a.shade, b.shade), uv: both(a.uv, b.uv), index, split: a.split + b.index.length }
}
