import type { Pixels } from '../processing/alpha'
import { findFit } from './outline'
import type { Fit, Sleeve, Sleeves } from './types'

const LINES = 360 // how many rows are looked at
const LEANING = 6 // degrees. Sleeves are only looked for on clothes that lie about straight
const GAP = 0.008, CLOTH = 0.03 // of the photo's width: the smallest gap beside the body, and the narrowest sleeve
const OUT = 0.06 // of the body's width: further out than its usual side is a sleeve
const LONG = 0.62 // of the way from the neck to the hem: short sleeves end above this
const SEAM = 0.015, CORNER = 0.012 // of the photo's width
const SHORTEST = 0.12 // of the body's width: how far a sleeve sticks out at least

type Row = { edge: number; outer: number; sleeve: [number, number] | null }

/** What is saved about the outline of a garment. */
export function measure(photo: Pixels): Fit | null {
  const fit = findFit(photo)
  return fit && { ...fit, sleeves: findSleeves(photo, fit) }
}

/** Finds the sleeves of a top from its outline: where they leave the body, how far they reach and where they end. Null without two sleeves. */
export function findSleeves({ data, width, height }: Pixels, fit: Fit): Sleeves | null {
  if (Math.abs(fit.tilt) > LEANING) return null
  const middle = Math.round(fit.hem.x * width), body = Math.min(fit.chest, fit.hem.width) * width
  const from = Math.round(fit.neck.y * LINES), to = Math.min(LINES - 1, Math.floor(fit.hem.y * LINES)), last = LINES - 1
  const isCloth = (x: number, v: number) => data[(Math.min(height - 1, Math.floor(((v + 0.5) * height) / LINES)) * width + x) * 4 + 3] >= 128

  /** One row, looked at from the middle outward. */
  function look(v: number, way: -1 | 1): Row {
    let edge = 0, outer = 0, start = -1, sleeve: Row['sleeve'] = null, isBody = true
    const room = way > 0 ? width - 1 - middle : middle
    for (let far = 0; far <= room + 1; far++) {
      const on = far <= room && isCloth(middle + way * far, v)
      if (on && start < 0) start = far
      if (!on && start >= 0) {
        outer = far
        if (isBody) edge = far
        else if (start - edge >= GAP * width && far - start >= CLOTH * width) sleeve = [start, far]
        if (!on && isBody && !Array.from({ length: Math.ceil(GAP * width) }, (_, i) => far + i <= room && isCloth(middle + way * (far + i), v)).includes(true)) isBody = false
        start = -1
      }
    }
    return { edge, outer, sleeve }
  }
  function side(way: -1 | 1): Sleeve | null {
    const rows = Array.from({ length: LINES }, (_, v) => look(v, way)), at = (far: number, v: number) => ({ x: (middle + way * far) / width, y: (v + 0.5) / LINES })
    const low = rows.slice(Math.round(to - (to - from) * 0.3), Math.round(to - (to - from) * 0.03)).map((r) => r.edge).sort((a, b) => a - b), usual = low[Math.floor(low.length / 2)]
    let tip = from
    for (let v = from; v <= last; v++) if (rows[v].outer > rows[tip].outer) tip = v
    if (rows[tip].outer - usual < SHORTEST * body) return null
    /** The highest cloth, a little inside of where the sleeve leaves the body. */
    const seam = Math.round(usual - SEAM * width), shoulder = at(seam, Math.max(0, rows.findIndex((_, v) => isCloth(middle + way * seam, v))))
    // A gap between sleeve and body, at least a few rows long.
    const gap = rows.findIndex((r, v) => v > from && r.sleeve && rows[Math.min(last, v + 3)].sleeve)
    if (gap >= 0) {
      let end = gap // down along the sleeve without a break, or a wavy hem would look like a cuff
      while (end < last && rows.slice(end + 1, end + 4).some((r) => r.sleeve)) end++
      while (!rows[end].sleeve) end--
      const cuff = rows[Math.max(gap, end - 3)].sleeve ?? rows[end].sleeve!
      if ((end - from) / (to - from) > LONG) {
        const half = Math.min(gap, Math.round(from + (to - from) * 0.5)), inner = Math.min(rows[gap].edge, 0.97 * (body / 2)), wide = rows[half].outer - inner
        return { shoulder, pit: at(rows[gap].edge, gap), tip: at(rows[tip].outer, tip), low: at(cuff[0], end), mid: at(inner + wide / 2, half), end: at((cuff[0] + cuff[1]) / 2, end), wide: wide / width }
      }
    }
    let pit = Math.round(to - (to - from) * 0.12) // a hem may be wider than the body
    while (pit > tip && rows[pit].edge <= usual + OUT * body && !rows[pit].sleeve) pit--
    if (pit <= tip) return null
    // The under corner of the opening sticks out beyond the straight line from the arm to the tip, unless the opening ends at the body.
    const px = (far: number, v: number) => [far, (v * height) / LINES], [ax, ay] = px(usual, pit), [bx, by] = px(rows[tip].outer, tip), length = Math.hypot(bx - ax, by - ay)
    let corner = { far: usual, v: pit }, most = CORNER * width
    for (let v = tip; v <= pit; v++) {
      const [x, y] = px(rows[v].outer, v), beyond = ((x - ax) * (ay - by) + (y - ay) * (bx - ax)) / length
      if (beyond > most) [corner, most] = [{ far: rows[v].outer, v }, beyond]
    }
    const [cx, cy] = px(corner.far, corner.v), mid = at((corner.far + rows[tip].outer) / 2, (corner.v + tip) / 2)
    return { shoulder, pit: at(usual, pit), tip: at(rows[tip].outer, tip), low: at(corner.far, corner.v), mid, end: mid, wide: Math.hypot(bx - cx, by - cy) / width }
  }
  const [left, right] = [side(-1), side(1)]
  return left && right ? { left, right } : null
}
