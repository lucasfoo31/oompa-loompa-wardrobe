import type { P2 } from './outline'

/** Joins points into well-shaped triangles (Delaunay). Neighbours in the list should be near each other for speed. */
export function triangulate(input: P2[]): number[] {
  const n = input.length, xs = input.map((p) => p[0]), ys = input.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), size = Math.max(x1 - x0, y1 - y0) * 20, mx = (x0 + x1) / 2, my = (y0 + y1) / 2
  const px = Float64Array.from([...xs, mx - size, mx + size, mx]), py = Float64Array.from([...ys, my - size, my - size, my + size])
  // Each triangle: three points, and the neighbour opposite each of them.
  const tri: number[] = [n, n + 1, n + 2], side: number[] = [-1, -1, -1], dead: boolean[] = [false]
  const cross = (a: number, b: number, x: number, y: number) => (px[b] - px[a]) * (y - py[a]) - (py[b] - py[a]) * (x - px[a])
  const inside = (t: number, x: number, y: number) => {
    const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2]
    const ax = px[a] - x, ay = py[a] - y, bx = px[b] - x, by = py[b] - y, cx = px[c] - x, cy = py[c] - y
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 0
  }
  let last = 0
  for (let p = 0; p < n; p++) {
    const x = px[p], y = py[p]
    let t = last
    for (let guard = 0; guard < dead.length + 10; guard++) {
      let moved = false
      for (let e = 0; e < 3 && !moved; e++) if (cross(tri[t * 3 + ((e + 1) % 3)], tri[t * 3 + ((e + 2) % 3)], x, y) < 0 && side[t * 3 + e] >= 0) { t = side[t * 3 + e]; moved = true }
      if (!moved) break
    }
    // Clear every triangle whose circle holds the new point, then fan out from it.
    const hole = new Set([t]), queue = [t], rim: [number, number, number][] = []
    while (queue.length) {
      const q = queue.pop()!
      for (let e = 0; e < 3; e++) {
        const o = side[q * 3 + e]
        if (o >= 0 && hole.has(o)) continue
        if (o >= 0 && inside(o, x, y)) { hole.add(o); queue.push(o) } else rim.push([tri[q * 3 + ((e + 1) % 3)], tri[q * 3 + ((e + 2) % 3)], o])
      }
    }
    const from = new Map<number, number>(), to = new Map<number, number>()
    const edges = rim.filter(([, , o]) => o < 0 || !hole.has(o))
    for (const h of hole) dead[h] = true
    for (const [a, b, o] of edges) {
      const id = dead.length
      dead.push(false); tri.push(p, a, b); side.push(o, -1, -1)
      if (o >= 0) for (let e = 0; e < 3; e++) { const c = tri[o * 3 + ((e + 1) % 3)], d = tri[o * 3 + ((e + 2) % 3)]; if (c === b && d === a) side[o * 3 + e] = id }
      from.set(a, id); to.set(b, id)
      last = id
    }
    for (const [a, id] of from) { const o = to.get(a); if (o !== undefined) { side[id * 3 + 2] = o; side[o * 3 + 1] = id } }
  }
  const out: number[] = []
  for (let t = 0; t < dead.length; t++) if (!dead[t] && tri[t * 3] < n && tri[t * 3 + 1] < n && tri[t * 3 + 2] < n) out.push(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2])
  return out
}
