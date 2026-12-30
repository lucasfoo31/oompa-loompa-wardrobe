/** Shapes are described by a distance: how far a point is from the surface, negative inside. */
export type Field = (x: number, y: number, z: number) => number
export type V3 = [number, number, number]

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c) }

/** Joins two shapes and rounds the crease between them over a width of `k`. */
export function melt(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

/** Cuts one shape with another and rounds the edge that is left. */
export const trim = (a: number, b: number, k: number) => -melt(-a, -b, k)

export function ellipsoid(x: number, y: number, z: number, a: number, b: number, c: number): number {
  const k = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2)
  const g = Math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2)
  return g < 1e-6 ? -Math.min(a, b, c) : (k * (k - 1)) / g
}

const STEPS = 32
/** Turns a few [position, value] pairs into an evenly spaced, smooth table. */
export function profile(points: [number, number][]): Float32Array {
  const table = new Float32Array(STEPS + 1)
  for (let i = 0; i <= STEPS; i++) table[i] = curve(points, i / STEPS)
  return table
}
export function curve(points: [number, number][], at: number): number {
  let k = 0
  while (k < points.length - 2 && at > points[k + 1][0]) k++
  const a = points[k], b = points[k + 1], before = points[k - 1] ?? a, after = points[k + 2] ?? b
  const span = b[0] - a[0], t = clamp((at - a[0]) / span, 0, 1)
  const slope = (p: [number, number], q: [number, number]) => (q[0] === p[0] ? 0 : ((q[1] - p[1]) / (q[0] - p[0])) * span)
  const m0 = slope(before, b), m1 = slope(a, after), t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * m1
}

/** A rounded limb from `a` to `b` whose thickness follows a table; `bow` bends its middle back or forth. */
export function limb(x: number, y: number, z: number, a: V3, b: V3, radii: Float32Array, bow = 0): number {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
  const t = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1)
  const f = t * STEPS, i = Math.min(STEPS - 1, f | 0), r = radii[i] + (radii[i + 1] - radii[i]) * (f - i)
  const dx = x - a[0] - ux * t, dy = y - a[1] - uy * t, dz = z - a[2] - uz * t - bow * 16 * t * t * (1 - t) * (1 - t)
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r
}

/** Works a shape out once on a grid, so asking for a distance is quick. */
export type Grid = { lo: V3; size: V3; step: number; data: Float32Array }

export function bake(field: Field, lo: V3, hi: V3, step: number): Grid {
  const size = [0, 1, 2].map((c) => Math.ceil((hi[c] - lo[c]) / step) + 1) as V3
  const [nx, ny, nz] = size, data = new Float32Array(nx * ny * nz), B = 6, reach = B * step * 0.9
  // Blocks that are far from the surface get one rough value; only near ones are worked out in full.
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const mid = field(lo[0] + (i0 + B / 2) * step, lo[1] + (j0 + B / 2) * step, lo[2] + (k0 + B / 2) * step)
    const far = Math.abs(mid) > reach * 1.7
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++)
      data[(k * ny + j) * nx + i] = far ? mid : field(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step)
  }
  return { lo, size, step, data }
}

/** Distance at a point, and the direction away from the surface written into `out`. Far outside the grid it reads as empty. */
export function sample(g: Grid, x: number, y: number, z: number, out?: V3): number {
  const [nx, ny, nz] = g.size, fx = (x - g.lo[0]) / g.step, fy = (y - g.lo[1]) / g.step, fz = (z - g.lo[2]) / g.step
  if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 1
  const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, d = g.data, o = (k * ny + j) * nx + i, p = nx, q = nx * ny
  const a = d[o], b = d[o + 1], c = d[o + p], e = d[o + p + 1], a2 = d[o + q], b2 = d[o + q + 1], c2 = d[o + q + p], e2 = d[o + q + p + 1]
  const x0 = a + (b - a) * u, x1 = c + (e - c) * u, x2 = a2 + (b2 - a2) * u, x3 = c2 + (e2 - c2) * u
  const y0 = x0 + (x1 - x0) * v, y1 = x2 + (x3 - x2) * v
  if (out) {
    const gx = ((b - a) * (1 - v) + (e - c) * v) * (1 - w) + ((b2 - a2) * (1 - v) + (e2 - c2) * v) * w
    const gy = (x1 - x0) * (1 - w) + (x3 - x2) * w, gz = y1 - y0, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l
  }
  return y0 + (y1 - y0) * w
}
