import type { BodyShape, Shapes } from '../body/shape'
import type { Profile } from '../domain/types'

/** What a grown person's numbers can be, in meters. It catches centimeters, a slipped decimal and two numbers that were swapped. */
const RANGE: Record<Exclude<keyof BodyShape, 'build'>, [least: number, most: number]> = {
  height: [1.3, 2.2], inseam: [0.55, 1.1], arm: [0.4, 0.8], shoulders: [0.3, 0.65], neckLength: [0.04, 0.18], neck: [0.25, 0.6],
  chest: [0.65, 1.6], waist: [0.5, 1.6], hip: [0.65, 1.7], thigh: [0.35, 1], calf: [0.22, 0.6], upperArm: [0.18, 0.6], wrist: [0.11, 0.26], head: [0.17, 0.29], foot: [0.18, 0.35],
}
const TORSO = 0.35 // the least that is left between the legs and the neck

/** The bodies that can be used. Anyone whose numbers are missing or make no sense is left out, and gets the average body. */
export function shapesOf(profiles: Profile[]): Shapes {
  const shapes: Shapes = {}
  for (const { id, shape } of profiles) {
    const read = readShape(shape)
    if (read) shapes[id] = read
  }
  return shapes
}

function readShape(value: unknown): BodyShape | null {
  if (typeof value !== 'object' || !value) return null
  const given = value as Record<string, unknown>, { build } = given
  if (build !== 'man' && build !== 'woman') return null
  const shape = { build } as BodyShape
  for (const [name, [least, most]] of Object.entries(RANGE) as [Exclude<keyof BodyShape, 'build'>, [number, number]][]) {
    const n = given[name]
    if (typeof n !== 'number' || !(n >= least && n <= most)) return null
    shape[name] = n
  }
  return shape.height - shape.inseam - shape.head - shape.neckLength >= TORSO ? shape : null
}
