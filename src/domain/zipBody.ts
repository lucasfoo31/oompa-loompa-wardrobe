import type { Zip } from './types'
import { normalizeZip } from './zip'

/** The part of a garment a zip can be on, without the sleeves: its middle line from top to hem, half its width, and
 *  the height where the shoulders start, below a collar or hood. All run from 0 to 1 across the photo, like a zip. */
export type Body = { axis: Zip; half: number; neck: number }

/** How far a full-length zip may lean away from the garment's middle line or from straight down. */
export const LEAN = 0.06
const SLANTED = 0.25 // the same, for a zip that is meant to be slanted, as on a biker jacket
const SHORTEST = 0.25 // of the garment's length
const LOWEST_TOP = 0.2 // of the garment's length: a zip starts near the collar
const BELOW_NECK = 0.08 // of the garment's length
const SIDEWAYS = 0.4 // of half the body's width: further out is the shoulder

type Range = [low: number, high: number]
const clamp = (n: number, [low, high]: Range) => Math.min(high, Math.max(low, n))
/** A range that always lets things stay as they are, so touching a handle never makes a zip jump. */
const allowing = (now: number, [low, high]: Range): Range => [Math.min(now, low), Math.max(now, high)]
const both = (a: Range, b: Range): Range => [Math.max(a[0], b[0]), Math.min(a[1], b[1])]

const lengthOf = ({ axis }: Body) => axis.bottom.y - axis.top.y
const slopeOf = ({ top, bottom }: Zip) => (bottom.x - top.x) / (bottom.y - top.y)

/** Where the garment's middle line is at height y. */
export const axisX = (body: Body, y: number) => body.axis.top.x + slopeOf(body.axis) * (y - body.axis.top.y)

const topRange = (body: Body): Range =>
  [body.axis.top.y, Math.max(body.axis.top.y + LOWEST_TOP * lengthOf(body), body.neck + BELOW_NECK * lengthOf(body))]
/** Anything between straight down and along the garment is fine, and a little more on both sides. */
function slopeRange(body: Body, slanted: boolean): Range {
  const garment = slopeOf(body.axis), more = (slanted ? SLANTED : LEAN) / lengthOf(body)
  return [Math.min(0, garment) - more, Math.max(0, garment) + more]
}
const middleRange = (body: Body, y: number): Range => [axisX(body, y) - body.half * SIDEWAYS, axisX(body, y) + body.half * SIDEWAYS]
const bodyRange = (body: Body, y: number): Range => [axisX(body, y) - body.half, axisX(body, y) + body.half]
const isWithin = (n: number, [low, high]: Range) => n >= low - 1e-6 && n <= high + 1e-6

/** A zip that leans more than a straight one can. */
export const isSlanted = (zip: Zip, body: Body) => !isWithin(slopeOf(normalizeZip(zip)), slopeRange(body, false))

/** Leaves a zip that is on the garment alone, and brings any other back onto it. */
export function ontoBody(zip: Zip, body: Body): Zip {
  const z = normalizeZip(zip), heights: Range = [body.axis.top.y - 0.03, body.axis.bottom.y + 0.03]
  const isOn = [z.top, z.bottom].every((p) => isWithin(p.y, heights) && isWithin(p.x, bodyRange(body, p.y)))
  return isOn ? z : straighten(z, body)
}

/** Brings a zip to a height, place and lean that a straight zip can have. */
export function straighten(zip: Zip, body: Body): Zip {
  const z = normalizeZip(zip)
  const top = clamp(z.top.y, topRange(body)), bottom = clamp(z.bottom.y, [top + SHORTEST * lengthOf(body), body.axis.bottom.y])
  const slope = clamp(slopeOf(z), slopeRange(body, false)), y = (top + bottom) / 2
  const x = clamp((z.top.x + z.bottom.x) / 2, middleRange(body, y))
  return { top: { x: x + slope * (top - y), y: top }, bottom: { x: x + slope * (bottom - y), y: bottom } }
}

/** Moves the whole zip left or right. */
export function slideZip(zip: Zip, body: Body, by: number): Zip {
  const { top, bottom } = zip, x = (top.x + bottom.x) / 2
  const moved = clamp(x + by, allowing(x, middleRange(body, (top.y + bottom.y) / 2))) - x
  return { top: { ...top, x: top.x + moved }, bottom: { ...bottom, x: bottom.x + moved } }
}

/** Moves one end and leaves the other where it is. Only a `slanted` zip can be made to lean much. */
export function moveEnd(zip: Zip, body: Body, end: keyof Zip, to: { x: number; y: number }, slanted = false): Zip {
  const now = zip[end], other = zip[end === 'top' ? 'bottom' : 'top'], shortest = SHORTEST * lengthOf(body)
  const [highest, lowest] = topRange(body)
  const y = clamp(to.y, allowing(now.y, end === 'top' ? [highest, Math.min(lowest, other.y - shortest)] : [other.y + shortest, body.axis.bottom.y]))
  const alongside = other.x + slopeOf(zip) * (y - other.y) // where this end is if the zip keeps its lean
  const bySlope = slopeRange(body, slanted).map((slope) => other.x + slope * (y - other.y)).sort((a, b) => a - b) as Range
  const byMiddle = middleRange(body, (y + other.y) / 2).map((x) => 2 * x - other.x) as Range
  const x = clamp(to.x, both(both(allowing(alongside, bySlope), allowing(alongside, byMiddle)), allowing(alongside, bodyRange(body, y))))
  return { ...zip, [end]: { x, y } }
}
