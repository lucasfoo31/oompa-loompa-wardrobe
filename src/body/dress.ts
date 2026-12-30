import type { Color, Cut, ItemType } from '../domain/types'
import type { Pixels } from '../processing/alpha'
import { collar, join } from './collar'
import { type Wearer, cover, dressOn, wearer } from './drape'
import { type Sheets, plainSheet, prepare } from './fabric'
import { mannequin } from './figure'
import { type Mesh, clothNormals, finishCloth } from './finish'
import { findLandmarks } from './landmarks'
import { findNeckline } from './neckline'
import { solidMask } from './outline'
import type { Mannequin, Part } from './parts'
import { type Cloth, cutPattern, withBack } from './pattern'
import type { Pose } from './poses'
import { type Room, openness, room } from './shade'
import type { BodyShape } from './shape'
import { garmentSize } from './sizing'

export type Clothing = { type: ItemType; color: Color | null; owner: BodyShape; shopPhoto: boolean; cut?: Cut | null; open?: number; front: Pixels; back?: Pixels }
export type Fitted = { mesh: Mesh; sheets: Sheets }

export class CannotDress extends Error {}

/** Whether a garment covers the arms, so the sleeves of what is worn under it are out of sight. */
export function coversArms(item: Clothing, body: Wearer): boolean {
  const front = measure(item, item.front, body.shape)
  return !('problem' in front) && front.marks.kind === 'top' && front.marks.sleeve === 'long' && (item.type === 'jumper' || item.type === 'jacket')
}

/**
 * Cuts, sews and hangs one garment. The body remembers it, so the next one lies on top.
 * With `under`, something with long sleeves goes over it. Its own sleeves are then left out, or their stiff ends would poke through.
 */
export function hang(item: Clothing, body: Wearer, under = false): Fitted {
  const { type } = item, front = measure(item, item.front, body.shape)
  if ('problem' in front) throw new CannotDress(front.problem)
  const rear = item.back && measure(item, item.back, body.shape), both = rear && !('problem' in rear) ? withBack(front.pattern, rear.pattern) : null, pattern = both ?? front.pattern
  const sheets = prepare(item, front.mask, front.marks, front.scale), behind = both && item.back && rear && !('problem' in rear) ? plainSheet(item, item.back, rear.mask, rear.marks) : null
  if (behind) sheets.back = behind
  const settled = dressOn(pattern, type, body, type === 'dress' || type === 'bottom' ? 0 : item.open, item.cut), { marks } = front
  if (marks.kind === 'top') {
    let top = -Infinity
    for (let i = 1; i < settled.position.length; i += 3) top = Math.max(top, settled.position[i])
    if (top < body.skeleton.shoulder - 0.08) throw new CannotDress('It would slip off the shoulders.')
  }
  const normal = clothNormals(settled), light = openness(room(body.solid, [settled.position]), settled.position, normal)
  const hidden = under && marks.kind === 'top' && marks.sleeve !== 'none'
  let mesh = finishCloth(hidden ? { ...settled, cloth: withoutSleeves(settled.cloth) } : settled, normal, light)
  const count = mesh.position.length / 3, isBack = new Uint8Array(count)
  for (let t = mesh.split; t < mesh.index.length; t++) isBack[mesh.index[t]] = 1
  if (type === 'top' && marks.kind === 'top' && marks.sleeve !== 'none') mesh = join(mesh, collar(settled, normal, light, 0.019))
  cover(body, settled, normal, hidden)
  for (let i = 0; i < mesh.uv.length / 2; i++) {
    const s = isBack[i] ? sheets.back : sheets.front // the collar comes after the cloth and uses the front
    mesh.uv[i * 2] = (mesh.uv[i * 2] - s.x) / s.width
    mesh.uv[i * 2 + 1] = (mesh.uv[i * 2 + 1] - s.y) / s.height
  }
  return { mesh, sheets }
}

/** The cloth without its sleeves, cut a little outside the armhole. */
function withoutSleeves(cloth: Cloth): Cloth {
  const [pit] = cloth.pattern.front.find((e) => e.name === 'side')!.at, keep = (tris: number[]) => tris.filter((_, i) => { const t = i - (i % 3); return [0, 1, 2].some((e) => Math.abs(cloth.flat[tris[t + e]][0]) < pit[0] * 1.06) })
  return { ...cloth, front: keep(cloth.front), back: keep(cloth.back) }
}

const measured = new WeakMap<Pixels, { same: string; result: ReturnType<typeof look> }>()
/** Finds the fitting points in one photo and draws the pattern from them. */
function measure(item: Clothing, photo: Pixels, wearer: BodyShape) {
  const same = JSON.stringify([item.type, item.shopPhoto, item.cut, item.owner, wearer]), before = measured.get(photo)
  if (before?.same === same) return before.result
  const result = look(item, photo, wearer)
  measured.set(photo, { same, result })
  return result
}
function look({ type, owner, shopPhoto, cut = null }: Clothing, photo: Pixels, wearer: BodyShape) {
  const { width: w, height: h, data } = photo, alpha = new Uint8Array(w * h)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]
  const mask = solidMask(alpha, w, h, 3), marks = findLandmarks(type, mask, w, h)
  if ('problem' in marks) return marks
  const { scale, widen, room, snug, arm } = garmentSize(type, marks, owner, cut, wearer), span = owner.height - owner.inseam - owner.head - owner.neckLength
  const pattern = cutPattern(marks, { scale, widen, room, snug, arm, perspective: shopPhoto ? 0 : 0.1, rise: span * 0.435, sleeve: Math.min(owner.arm, wearer.arm + 0.03) - 0.02, neckline: findNeckline(photo, marks) })
  const shoulder = pattern.front[0].at
  if (marks.kind === 'top' && marks.sleeve === 'none' && shoulder[shoulder.length - 1][0] - shoulder[0][0] < 0.03) return { problem: 'Thin straps do not hang well on the model yet.' }
  return { mask, marks, scale, pattern }
}

export { wearer }

/** The mannequin itself, shaded by the clothes it wears. */
export function undressed(shape: BodyShape, pose: Pose): Mannequin {
  return mannequin(shape, pose)
}
export function shadeBody(m: Mannequin, body: Wearer, clothes: { position: Float32Array }[]): Mannequin {
  const r: Room = room(body.solid, clothes.map((c) => c.position)), lit = <T extends Part>(p: T): T => ({ ...p, shade: openness(r, p.position, p.normal) })
  return { parts: m.parts.map(lit), shoes: m.shoes.map(lit) }
}
