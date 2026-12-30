import { type P2, gap } from './outline'
import type { Cut, ItemType } from '../domain/types'
import type { Landmarks } from './landmarks'
import type { BodyShape } from './shape'

type Guess = { size: number; pixels: number; weight: number }

/** How much longer a garment is round the chest than its owner. */
function roomOf(type: ItemType, cut: Cut | null): number {
  const normal = type === 'top' ? 1.14 : type === 'dress' ? 1.06 : 1.24
  return cut === 'tight' ? 1 + (normal - 1) * 0.2 : cut === 'baggy' ? normal + 0.2 : normal
}

export type Size = {
  scale: number
  /** Stretches the garment sideways only. */
  widen: number
  /** How much wider than that it is at the chest. The neck stays as it is: a baggy top does not slip off its owner. */
  room: number
  /** The widest a short sleeve's opening is, laid flat, in metres. Null leaves it as it is in the photo. */
  snug: number | null
  /** The least room any sleeve needs round the upper arm, laid flat. */
  arm: number
}

/** Cloth lying on a floor is always a little rumpled, so it is wider than it looks. */
const RUMPLED = 1.06

/** The size of a garment, with its fit. Trousers and skirts show their own: their waist tells how big the rest is. */
export function garmentSize(type: ItemType, l: Landmarks, owner: BodyShape, cut: Cut | null, wearer: BodyShape = owner): Size {
  const scale = garmentScale(type, l, owner, cut)
  if (l.kind !== 'top') return { scale, widen: 1, room: 1, snug: null, arm: 0 }
  const [a, b] = l.sides, chest = owner.chest / 2, wide = (Math.abs(a.armpit![0] - b.armpit![0]) * scale * RUMPLED) / chest, wanted = roomOf(type, cut)
  // The photo decides how boxy a normal fit is, but clothes lying in folds, or drawn too slim, still have to go round their owner.
  const least = cut === 'baggy' ? wanted : cut === 'tight' ? 0 : wanted - 0.06, most = cut === 'tight' ? wanted : 9
  // On someone bigger than its owner it stretches, but it still goes round them.
  const small = (wearer.chest / 2) / chest, fits = Math.max(small, Math.min(most, Math.max(least, wide)))
  const room = Math.min(1.35, Math.max(0.75, fits / wide))
  // Shops cut a sleeve to the size of the chest, so it is snug on someone with strong arms.
  const arm = owner.upperArm / 2, own = wearer.upperArm / 2, snug = cut === 'baggy' ? null : cut === 'tight' ? arm * 1.03 : Math.max(arm * 1.07, owner.chest * 0.19)
  return { scale, widen: RUMPLED, room, snug: type === 'top' && snug !== null ? Math.max(snug, own * 1.02) : null, arm: own * (type === 'top' || type === 'dress' ? 1.02 : 1.12) }
}

const lengthOf = (line: P2[]) => line.reduce((sum, p, i) => sum + (i ? gap(p, line[i - 1]) : 0), 0)

/**
 * A photo has no ruler in it. The size comes from what such a garment usually measures for its owner,
 * so the photo's own proportions still decide whether it is boxy, cropped or long.
 */
export function garmentScale(type: ItemType, l: Landmarks, owner: BodyShape, cut: Cut | null = null): number {
  const [a, b] = l.sides, across = (p: number, q: number) => Math.abs(p - q)
  const guesses: Guess[] = []
  const add = (size: number, pixels: number, weight: number) => guesses.push({ size, pixels, weight })
  // Shops measure from the shoulder at the neck, so a standing collar does not count.
  const long = (a.hem[1] + b.hem[1] - (a.collar ?? a.neck)[1] - (b.collar ?? b.neck)[1]) / 2, top = across(a.neck[0], b.neck[0])
  if (l.kind === 'top') {
    const chest = across(a.armpit![0], b.armpit![0]), roomy = roomOf(type, cut === 'baggy' ? null : cut) // a baggy one is not a bigger one: it only gets wider afterwards
    if (l.hanging) {
      // The sleeves cover the sides of the body, but they hang straight, so they can be measured: from the neck to the wrist.
      const sleeve = l.sides.reduce((sum, s) => sum + Math.abs(s.neck[0]) + lengthOf(s.lines.outer), 0) / 2
      add(owner.shoulders / 2 + owner.arm + 0.02, sleeve, 3)
      add(owner.height * 0.392, long, 1)
    } else {
      add((owner.chest / 2) * roomy, chest, 1)
      if (type !== 'dress') add(owner.height * 0.392 * (cut === 'tight' ? 0.95 : 1), long, 3)
    }
  } else {
    add((owner.waist / 2) * 1.07, top, 2)
    if (l.kind === 'trousers' && long > top * 1.9) add(owner.inseam + 0.18, long, 3)
  }
  const total = guesses.reduce((s, g) => s + g.weight, 0)
  const scale = Math.exp(guesses.reduce((s, g) => s + g.weight * Math.log(g.size / g.pixels), 0) / total)
  if (l.kind !== 'top') return scale
  // However short a boxy or cropped top is, nobody's is much wider than this at the chest or the neck. It just ends higher.
  const widest = Math.min(((owner.chest / 2) * 1.34) / across(a.armpit![0], b.armpit![0]), (owner.shoulders * 0.6) / top)
  return Math.min(scale, widest)
}
