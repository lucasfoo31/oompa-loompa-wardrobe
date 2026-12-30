import type { Settled } from './drape'
import type { P2 } from './outline'

export type Mesh = { position: Float32Array; normal: Float32Array; shade: Float32Array; uv: Float32Array; index: Uint32Array; split: number }

type Net = { p: Float32Array; tris: Uint32Array; split: number; uvFront: Float32Array; uvBack: Float32Array; shade: Float32Array }

/** Rounds the settled cloth into a smooth surface and gives front and back their own picture positions. */
export function finishCloth({ cloth, position }: Settled, normal: Float32Array, shade: Float32Array): Mesh {
  const tris = Uint32Array.from([...cloth.front, ...cloth.back]), split = cloth.front.length
  crease({ position, normal, tris, shade })
  const net = subdivide({ p: position, tris, split, uvFront: flat(cloth.uvFront), uvBack: flat(cloth.uvBack), shade })
  return unfold(net)
}
const flat = (uv: P2[]) => Float32Array.from(uv.flat())

export const clothNormals = ({ cloth, position }: Settled) => normals(position, Uint32Array.from([...cloth.front, ...cloth.back]))

function normals(p: Float32Array, tris: Uint32Array): Float32Array {
  const n = new Float32Array(p.length)
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const o of [a, b, c]) { n[o] += x; n[o + 1] += y; n[o + 2] += z }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l }
  return n
}

/** Darkens the bottom of folds a touch. */
function crease({ position: p, normal: n, tris, shade }: { position: Float32Array; normal: Float32Array; tris: Uint32Array; shade: Float32Array }) {
  const bend = new Float32Array(shade.length), count = new Float32Array(shade.length)
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = tris[t + e], b = tris[t + ((e + 1) % 3)]
    for (const [i, j] of [[a, b], [b, a]]) {
      const dx = p[j * 3] - p[i * 3], dy = p[j * 3 + 1] - p[i * 3 + 1], dz = p[j * 3 + 2] - p[i * 3 + 2]
      bend[i] += (dx * n[i * 3] + dy * n[i * 3 + 1] + dz * n[i * 3 + 2]) / (Math.hypot(dx, dy, dz) || 1); count[i]++
    }
  }
  for (let i = 0; i < shade.length; i++) shade[i] *= Math.min(1.04, Math.max(0.72, 1 - 0.9 * (bend[i] / (count[i] || 1))))
}

function subdivide(m: Net): Net {
  const n = m.p.length / 3, far = new Map<number, number[]>(), key = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  for (let t = 0; t < m.tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const k = key(m.tris[t + e], m.tris[t + ((e + 1) % 3)])
    if (!far.has(k)) far.set(k, [])
    far.get(k)!.push(m.tris[t + ((e + 2) % 3)])
  }
  const total = n + far.size, p = new Float32Array(total * 3), uvFront = new Float32Array(total * 2), uvBack = new Float32Array(total * 2), shade = new Float32Array(total), id = new Map<number, number>()
  // Old points move towards the average of their neighbours; points on an open edge only follow that edge.
  const sum = new Float32Array(n * 3), count = new Float32Array(n), edge = new Float32Array(n * 3), rim = new Uint8Array(n)
  let next = n
  for (const [k, o] of far) {
    const a = Math.floor(k / n), b = k % n, i = next++
    id.set(k, i)
    for (let c = 0; c < 3; c++) {
      const s = m.p[a * 3 + c] + m.p[b * 3 + c]
      p[i * 3 + c] = o.length === 2 ? s * 0.375 + (m.p[o[0] * 3 + c] + m.p[o[1] * 3 + c]) * 0.125 : s / 2
      sum[a * 3 + c] += m.p[b * 3 + c]; sum[b * 3 + c] += m.p[a * 3 + c]
      if (o.length === 1) { edge[a * 3 + c] += m.p[b * 3 + c]; edge[b * 3 + c] += m.p[a * 3 + c] }
    }
    if (o.length === 1) { rim[a]++; rim[b]++ }
    count[a]++; count[b]++
    for (let c = 0; c < 2; c++) { uvFront[i * 2 + c] = (m.uvFront[a * 2 + c] + m.uvFront[b * 2 + c]) / 2; uvBack[i * 2 + c] = (m.uvBack[a * 2 + c] + m.uvBack[b * 2 + c]) / 2 }
    shade[i] = (m.shade[a] + m.shade[b]) / 2
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = rim[i] ? m.p[i * 3 + c] * 0.75 + (edge[i * 3 + c] / rim[i]) * 0.25 : m.p[i * 3 + c] * 0.625 + (sum[i * 3 + c] / count[i]) * 0.375
  uvFront.set(m.uvFront); uvBack.set(m.uvBack); shade.set(m.shade)
  const tris = new Uint32Array(m.tris.length * 4)
  for (let t = 0, o = 0; t < m.tris.length; t += 3) {
    const a = m.tris[t], b = m.tris[t + 1], c = m.tris[t + 2], ab = id.get(key(a, b))!, bc = id.get(key(b, c))!, ca = id.get(key(c, a))!
    for (const v of [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca]) tris[o++] = v
  }
  return { p, tris, split: m.split * 4, uvFront, uvBack, shade }
}

/** Gives the back panel its own copy of the seam points, because its picture is a different one. */
function unfold(m: Net): Mesh {
  const normal = normals(m.p, m.tris), place = new Map<number, number>(), from: number[] = [], index = new Uint32Array(m.tris.length), n = m.p.length / 3
  for (let t = 0; t < m.tris.length; t++) {
    const k = m.tris[t] + (t < m.split ? 0 : n)
    let i = place.get(k)
    if (i === undefined) { i = from.push(k) - 1; place.set(k, i) }
    index[t] = i
  }
  const position = new Float32Array(from.length * 3), nn = new Float32Array(from.length * 3), uv = new Float32Array(from.length * 2), shade = new Float32Array(from.length)
  from.forEach((k, i) => {
    const v = k % n, own = k < n ? m.uvFront : m.uvBack
    for (let c = 0; c < 3; c++) { position[i * 3 + c] = m.p[v * 3 + c]; nn[i * 3 + c] = normal[v * 3 + c] }
    uv[i * 2] = own[v * 2]; uv[i * 2 + 1] = own[v * 2 + 1]; shade[i] = m.shade[v]
  })
  return { position, normal: nn, shade, uv, index, split: m.split }
}
