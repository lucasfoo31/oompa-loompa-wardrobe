import type { Pixels } from '../processing/alpha'
import { CannotDress, type Clothing, coversArms, hang, shadeBody, undressed, wearer } from './dress'
import type { Wearer } from './drape'
import { skeleton } from './mannequin'
import type { Order } from './order'
import type { Dressed, Garment, Mannequin } from './parts'
import { POSES } from './poses'

export type Photos = { front: Pixels; back?: Pixels }

/** The mannequin before it wears anything. It takes a while to make, so it is used again for every outfit. */
export type Bare = { body: Pick<Wearer, 'trunk' | 'solid'>; plain: Mannequin }
export function bare({ shape, pose }: Order): Bare {
  const { trunk, solid } = wearer(shape, POSES[pose])
  return { body: { trunk, solid }, plain: undressed(shape, POSES[pose]) }
}
function fresh({ body, plain }: Bare, { shape, pose }: Order): { body: Wearer; plain: Mannequin } {
  const copy = (g: Wearer['solid']) => ({ ...g, data: g.data.slice() })
  return { plain, body: { shape, pose: POSES[pose], skeleton: skeleton(shape, POSES[pose]), trunk: copy(body.trunk), bare: body.trunk, solid: copy(body.solid) } }
}

/** A baggy top may be too wide for someone smaller than its owner. In its normal width it still shows how it looks on them. */
function hangSomehow(item: Clothing, body: Wearer, under: boolean) {
  try { return hang(item, body, under) } catch (e) {
    if (e instanceof CannotDress && item.cut === 'baggy') return hang({ ...item, cut: null }, body, under)
    throw e
  }
}

/** `sure` is false when something went wrong that may go right next time, so the result must not be saved. */
export type Work = { figure: Dressed; sure: boolean }

/** Dresses one person. Slow: run it in the worker. A photo that could not be read is null, and only that garment is left out. */
export function dress(order: Order, from: Bare, photos: (Photos | null)[], told: (step: string) => void = () => {}): Work {
  const clothing = order.clothes.map((c, i) => { const photo = photos[i]; return photo && { ...c, front: photo.front, back: photo.back } })
  const refused = new Map<number, boolean>() // and whether that is for sure
  let plain!: Mannequin, body!: Wearer, garments: Garment[]
  for (let again = true; again;) {
    ;({ plain, body } = fresh(from, order))
    garments = []
    again = false
    for (const [i, c] of order.clothes.entries()) {
      const item = clothing[i]
      if (refused.has(i)) continue
      try {
        if (!item) throw new Error('unreadable photo')
        const under = clothing.some((over, k) => k > i && over && !refused.has(k) && coversArms(over, body))
        const { mesh, sheets } = hangSomehow(item, body, under)
        garments.push({ ...mesh, sheets: [sheets.front, sheets.back] })
      } catch (e) {
        refused.set(i, e instanceof CannotDress)
        // What is worn under it went without sleeves for its sake, so everyone dresses again without it.
        if (item && i > 0 && coversArms(item, body)) { again = true; break }
      }
      told(c.type)
    }
  }
  const skipped = [...refused.keys()].sort((a, b) => a - b).map((i) => order.clothes[i].id), sure = [...refused.values()].every(Boolean)
  const mannequin = shadeBody(plain, body, garments!)
  told('shade')
  return { figure: { mannequin, garments: garments!, place: POSES[order.pose].place, skipped }, sure }
}
