import type { Pixels } from '../processing/alpha'
import type { Landmarks } from './landmarks'

/** The front neck opening: depth compared with half its width, and shape (1 is round, higher is closer to a V). */
export type Neckline = { depth: number; round: number }
const USUAL: Neckline = { depth: 1.4, round: 1 }

/**
 * Through the neck opening the photo shows the inside of the back. This looks for the curve
 * where that stops, by measuring how much the picture changes across each likely curve.
 */
export function findNeckline(photo: Pixels, marks: Landmarks): Neckline {
  if (marks.kind !== 'top') return USUAL
  const [r, l] = marks.sides, wide = (r.neck[0] - l.neck[0]) / 2, mid = (r.neck[0] + l.neck[0]) / 2, top = (r.neck[1] + l.neck[1]) / 2
  if (r.collar || l.collar) return { depth: 0.35, round: 1 } // a standing collar has no scoop
  const step = Math.max(2, wide * 0.035), { data, width: w, height: h } = photo
  const look = (x: number, y: number): [number, number, number] | null => {
    const s = [0, 0, 0]
    let n = 0
    const [cx, cy] = marks.toPhoto([x, y])
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const px = Math.round(cx + a * 2), py = Math.round(cy + b * 2), o = (py * w + px) * 4
      if (px < 0 || py < 0 || px >= w || py >= h || data[o + 3] < 200) continue
      for (let c = 0; c < 3; c++) s[c] += data[o + c]
      n++
    }
    return n ? [s[0] / n, s[1] / n, s[2] / n] : null
  }
  const score = (depth: number, round: number) => {
    let sum = 0, n = 0
    for (let i = -12; i <= 12; i++) {
      const t = i / 14, at = (u: number) => depth * wide * (1 - u * u) ** (round / 2), slope = (at(t + 0.01) - at(t - 0.01)) / (0.02 * wide), k = Math.hypot(1, slope), nx = -slope / k, ny = 1 / k
      const x = mid + t * wide, y = top + at(t), a = look(x + nx * step, y + ny * step), b = look(x - nx * step, y - ny * step)
      if (a && b) { sum += Math.min(40, Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])); n++ }
    }
    return n > 14 ? sum / n : 0
  }
  const tries: { depth: number; round: number; s: number }[] = []
  for (const round of [1, 1.45, 1.9]) for (let depth = 0.95; depth < 2.3; depth += 0.05) tries.push({ depth, round, s: score(depth, round) * Math.exp(-(((depth - USUAL.depth) / 1.1) ** 2)) * (round === 1 ? 1.12 : 1) })
  const typical = tries.map((t) => t.s).sort((a, b) => a - b)[tries.length >> 1], best = tries.reduce((a, b) => (b.s > a.s ? b : a))
  // A collar has an upper and a lower edge. The opening is the upper one.
  // Labels and seams also make edges, so only a clear winner is trusted.
  if (best.s < 4 || best.s < typical * 2) return USUAL
  const upper = tries.filter((t) => t.round === best.round && t.depth < best.depth && t.depth > best.depth - 0.4 && t.s > best.s * 0.8 && t.s > typical * 1.35).sort((a, b) => b.s - a.s)[0]
  const pick = upper ?? best
  return { depth: pick.depth, round: pick.round }
}
