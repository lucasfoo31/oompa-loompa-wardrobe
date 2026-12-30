import { type Field, type V3, bake } from './field'

export type Surface = { position: Float32Array; normal: Float32Array; index: Uint32Array }

/** Turns a shape into triangles (surface nets), then slides every point exactly onto the surface so it looks smooth. */
export function surface(field: Field, lo: V3, hi: V3, step: number): Surface {
  const { data: f, size: [nx, ny, nz] } = bake(field, lo, hi, step), id = new Int32Array(f.length).fill(-1), pos: number[] = [], index: number[] = []
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = at(i, j, k)
    let inside = 0
    for (let m = 0; m < 8; m++) if (f[o + corner[m]] < 0) inside++
    if (inside === 0 || inside === 8) continue
    let n = 0, x = 0, y = 0, z = 0
    for (let m = 0; m < 8; m++) for (let b = 1; b < 5; b *= 2) {
      if (m & b) continue
      const p = f[o + corner[m]], q = f[o + corner[m | b]]
      if (p < 0 === q < 0) continue
      const t = p / (p - q)
      x += (m & 1) + (b === 1 ? t : 0); y += ((m >> 1) & 1) + (b === 2 ? t : 0); z += (m >> 2) + (b === 4 ? t : 0); n++
    }
    id[o] = pos.length / 3
    pos.push(lo[0] + (i + x / n) * step, lo[1] + (j + y / n) * step, lo[2] + (k + z / n) * step)
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = at(i, j, k), p = f[o] < 0
    if (p !== f[o + 1] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[o], id[at(i, j - 1, k)], !p)
    if (p !== f[o + nx] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[o], id[at(i, j, k - 1)], !p)
    if (p !== f[o + nx * ny] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[o], id[at(i - 1, j, k)], !p)
  }
  const position = Float32Array.from(pos), normal = new Float32Array(pos.length)
  polish(field, position, normal)
  return { position, normal, index: Uint32Array.from(index) }
}

function polish(field: Field, position: Float32Array, normal: Float32Array) {
  const e = 0.0015
  for (let i = 0; i < position.length; i += 3) for (let pass = 0; pass < 3; pass++) {
    const x = position[i], y = position[i + 1], z = position[i + 2], d = field(x, y, z)
    const nx = field(x + e, y, z) - d, ny = field(x, y + e, z) - d, nz = field(x, y, z + e) - d, l = Math.hypot(nx, ny, nz) || 1
    normal[i] = nx / l; normal[i + 1] = ny / l; normal[i + 2] = nz / l
    if (pass === 2) continue
    const move = (d * e) / l
    if (Math.abs(move) < 0.009) { position[i] -= (nx / l) * move; position[i + 1] -= (ny / l) * move; position[i + 2] -= (nz / l) * move }
  }
}
