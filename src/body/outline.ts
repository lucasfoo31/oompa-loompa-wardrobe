export type P2 = [number, number]
export const gap = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Keeps the largest solid piece of a cut-out, without its rough edge and without holes. */
export function solidMask(alpha: Uint8Array | Uint8ClampedArray, w: number, h: number, trim: number): Uint8Array {
  let m = new Uint8Array(w * h)
  for (let i = 0; i < m.length; i++) m[i] = alpha[i] > 200 ? 1 : 0
  for (let r = 0; r < trim; r++) {
    const e = new Uint8Array(m)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (m[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w])) e[i] = 0
    }
    m = e
  }
  const label = new Int32Array(w * h), stack: number[] = []
  let best = 0, bestSize = 0, next = 0
  const flood = (from: number, value: number, id: number) => {
    let size = 0
    stack.push(from); label[from] = id
    while (stack.length) {
      const i = stack.pop()!, x = i % w
      size++
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && !label[j] && m[j] === value) { label[j] = id; stack.push(j) }
    }
    return size
  }
  for (let i = 0; i < m.length; i++) if (m[i] && !label[i]) { const size = flood(i, 1, ++next); if (size > bestSize) { bestSize = size; best = next } }
  const kept = new Uint8Array(w * h)
  if (!bestSize) return kept
  for (let i = 0; i < m.length; i++) kept[i] = label[i] === best ? 1 : 0
  // Anything empty that the outside cannot reach is a hole.
  m = kept; label.fill(0)
  for (let x = 0; x < w; x++) for (const i of [x, (h - 1) * w + x]) if (!m[i] && !label[i]) flood(i, 0, 1)
  for (let y = 0; y < h; y++) for (const i of [y * w, y * w + w - 1]) if (!m[i] && !label[i]) flood(i, 0, 1)
  return kept.map((_, i) => (label[i] === 1 ? 0 : 1))
}

/** Walks round the edge of a mask, clockwise as seen in the picture. */
export function trace(m: Uint8Array, w: number, h: number): P2[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1
  const start = m.indexOf(1)
  if (start < 0) return []
  const sx = start % w, sy = (start / w) | 0, points: P2[] = [], step = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
  let x = sx, y = sy, from = 6
  for (let n = 0; n < w * h; n++) {
    points.push([x, y])
    let k = 0
    for (; k < 8; k++) { const d = step[(from + k) % 8]; if (on(x + d[0], y + d[1])) break }
    if (k === 8) break
    const d = (from + k) % 8
    x += step[d][0]; y += step[d][1]
    from = (d + 6) % 8
    if (x === sx && y === sy && n > 2) break
  }
  return points
}

/** Evenly spaced points along a line. */
export function resample(path: P2[], count: number, closed = false): P2[] {
  const points = closed ? [...path, path[0]] : path, at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + gap(points[i], points[i - 1]))
  const total = at[at.length - 1], out: P2[] = []
  let k = 0
  for (let i = 0; i < count; i++) {
    const d = (total * i) / (closed ? count : count - 1)
    while (k < at.length - 2 && at[k + 1] < d) k++
    const t = at[k + 1] > at[k] ? (d - at[k]) / (at[k + 1] - at[k]) : 0, a = points[k], b = points[k + 1] ?? a
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

/** Irons out small bumps. The ends of an open line stay where they are. */
export function relax(path: P2[], times: number, closed = false): P2[] {
  let p = path
  const n = path.length
  for (let k = 0; k < times; k++) p = p.map((q, i) => {
    if (!closed && (i === 0 || i === n - 1)) return q
    const a = p[(i - 1 + n) % n], b = p[(i + 1) % n]
    return [q[0] / 2 + (a[0] + b[0]) / 4, q[1] / 2 + (a[1] + b[1]) / 4]
  })
  return p
}

/** The points of a line that a tight string around it would touch, as indices in order. */
export function hull(path: P2[]): number[] {
  const order = path.map((_, i) => i).sort((a, b) => path[a][0] - path[b][0] || path[a][1] - path[b][1])
  const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: number[]) => {
    const s: number[] = []
    for (const i of list) { while (s.length > 1 && turn(path[s[s.length - 2]], path[s[s.length - 1]], path[i]) <= 0) s.pop(); s.push(i) }
    return s
  }
  return [...new Set([...half(order), ...half(order.reverse())])].sort((a, b) => a - b)
}

export type Pocket = { from: number; to: number; deepest: number; depth: number }
/** Every dent in the outline: where it leaves the string, where it returns, and its deepest point. */
export function pockets(path: P2[]): Pocket[] {
  const h = hull(path), out: Pocket[] = []
  for (let k = 0; k + 1 < h.length; k++) {
    const from = h[k], to = h[k + 1], a = path[from], b = path[to], l = gap(a, b) || 1
    let deepest = from, depth = 0
    for (let i = from + 1; i < to; i++) {
      const d = Math.abs((b[0] - a[0]) * (path[i][1] - a[1]) - (b[1] - a[1]) * (path[i][0] - a[0])) / l
      if (d > depth) { depth = d; deepest = i }
    }
    if (depth > 0) out.push({ from, to, deepest, depth })
  }
  return out
}
