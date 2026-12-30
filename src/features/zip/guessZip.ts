import type { Zip } from '../../domain/types'
import { zipX } from '../../domain/zip'
import { findBody, isHooded } from '../../domain/outline'
import { type Body, LEAN } from '../../domain/zipBody'
import type { Pixels } from '../../processing/alpha'

const MIDDLE: Body = { axis: { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }, half: 0.3, neck: 0 }
const RANGE = 0.07 // how far beside the middle a zip is looked for
const FAINTEST = 3 // of 255
const ROWS = 120

/** Looks for a straight line, darker or lighter than both sides of it, that runs down close to the middle. */
function findLine({ data, width, height }: Pixels, { axis }: Body): Zip | null {
  const beside = Math.max(2, Math.round(width * 0.012))
  const light = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return data[i + 3] < 200 ? NaN : data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11
  }
  const reach = Math.ceil(width * RANGE), lean = width * LEAN
  // How much each pixel near the middle stands out from its two sides, on rows from under the collar to above the hem.
  const rows = Array.from({ length: ROWS }, (_, i) => {
    const part = 0.12 + (0.8 * i) / (ROWS - 1)
    const y = Math.round((axis.top.y + (axis.bottom.y - axis.top.y) * part) * height)
    const middle = Math.round((axis.top.x + (axis.bottom.x - axis.top.x) * part) * width)
    return { part, stands: Array.from({ length: 2 * reach + 1 }, (_, k) => {
      const x = middle + k - reach
      if (x < beside || x >= width - beside || y < 0 || y >= height) return NaN
      return light(x, y) - (light(x - beside, y) + light(x + beside, y)) / 2
    }) }
  })
  let best = { score: 0, top: 0, bottom: 0 }
  for (let top = -reach; top <= reach; top++) {
    for (let bottom = Math.max(-reach, Math.ceil(top - lean)); bottom <= Math.min(reach, top + lean); bottom++) {
      let sum = 0, darker = 0, lighter = 0, seen = 0
      for (const { part, stands } of rows) {
        const value = stands[Math.round(top + (bottom - top) * part) + reach]
        if (Number.isNaN(value)) continue
        sum += value
        seen++
        if (value < -1) darker++
        if (value > 1) lighter++
      }
      if (seen < ROWS * 0.8) continue
      const same = Math.max(darker, lighter) / seen, strength = Math.abs(sum / seen)
      if (same < 0.8 || strength < FAINTEST) continue // a fold comes and goes, a zip does not
      const score = strength * same * (1 - (0.4 * Math.abs(top + bottom)) / (2 * reach))
      if (score > best.score) best = { score, top, bottom }
    }
  }
  if (!best.score) return null
  return {
    top: { x: axis.top.x + best.top / width, y: axis.top.y },
    bottom: { x: axis.bottom.x + best.bottom / width, y: axis.bottom.y },
  }
}

/** Works out where a jacket's zip most likely is: down the middle of its body, or on a clear line close to that. */
export function guessZip(photo: Pixels): { zip: Zip; body: Body } {
  const body = findBody(photo)
  if (!body) return { zip: MIDDLE.axis, body: MIDDLE }
  const zip = findLine(photo, body) ?? body.axis
  // The zip of a hooded jacket starts below the hood.
  return { zip: isHooded(body) ? { ...zip, top: { x: zipX(zip, body.neck), y: body.neck } } : zip, body }
}
