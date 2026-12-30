import { type Grid, type V3, sample } from './field'

const CELL = 0.014, REACH = 0.26
/** Which small boxes of the room are filled, so light can be blocked by bodies and clothes. */
export type Room = { lo: V3; size: V3; full: Uint8Array }

export function room(solid: Grid, clothes: Float32Array[]): Room {
  const size = solid.size.map((n) => Math.ceil(((n - 1) * solid.step) / CELL) + 1) as V3, [nx, ny, nz] = size, full = new Uint8Array(nx * ny * nz), lo = solid.lo
  for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) if (sample(solid, lo[0] + i * CELL, lo[1] + j * CELL, lo[2] + k * CELL) < -0.004) full[o] = 1
  const r: Room = { lo, size, full }
  for (const p of clothes) for (let i = 0; i < p.length; i += 3) { const o = cell(r, p[i], p[i + 1], p[i + 2]); if (o >= 0) full[o] = 1 }
  return r
}
function cell({ lo, size: [nx, ny, nz] }: Room, x: number, y: number, z: number): number {
  const i = Math.round((x - lo[0]) / CELL), j = Math.round((y - lo[1]) / CELL), k = Math.round((z - lo[2]) / CELL)
  return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (k * ny + j) * nx + i
}

const DARKEST = 0.45
const RAYS: V3[] = Array.from({ length: 40 }, (_, i) => { const y = 1 - (2 * i + 1) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r] })

/** How open the space in front of each point is: 1 in the open, lower in creases, under hems and between limbs. */
export function openness(r: Room, position: Float32Array, normal: Float32Array, strength = 0.85): Float32Array {
  const out = new Float32Array(position.length / 3), STEP = CELL * 1.25
  for (let v = 0; v < out.length; v++) {
    const o = v * 3, nx = normal[o], ny = normal[o + 1], nz = normal[o + 2], x = position[o] + nx * CELL * 1.7, y = position[o + 1] + ny * CELL * 1.7, z = position[o + 2] + nz * CELL * 1.7
    let light = 0, total = 0
    for (const [dx, dy, dz] of RAYS) {
      const facing = dx * nx + dy * ny + dz * nz
      if (facing < 0.12) continue
      const weight = facing * (0.75 + 0.25 * dy) // a little more light comes from above
      total += weight
      let seen = 1
      for (let t = STEP; t < REACH; t += STEP) {
        const c = cell(r, x + dx * t, y + dy * t, z + dz * t)
        if (c < 0) break
        if (r.full[c]) { seen = (t / REACH) ** 1.2 * 0.7; break }
      }
      light += weight * seen
    }
    // Light also passes through cloth and bounces around in it, so nothing is ever black in there.
    out[v] = Math.max(DARKEST, 1 - strength * (1 - light / total))
  }
  return out
}
