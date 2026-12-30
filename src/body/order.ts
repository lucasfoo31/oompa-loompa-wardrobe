import type { Color, Cut, Item, ItemType, ProfileId } from '../domain/types'
import { POSES, type PoseName } from './poses'
import { BODY, type BodyShape, type Shapes, numbersOf } from './shape'

/** `open` is the zip, 0 to 1. `clean` marks a picture that is already flat, straight and evenly lit, so its colors are left alone. */
export type WornItem = { item: Item; image: Blob; back?: Blob; open?: number; clean?: boolean }
export type Figure = { profile: ProfileId; clothes: WornItem[]; pose?: PoseName }

/** Raise this whenever the clothes would come out differently, so old results are not shown. */
export const VERSION = 7

/** From the skin outwards. */
const LAYERS: ItemType[] = ['bottom', 'dress', 'top', 'jumper', 'jacket']

export type OrderItem = { id: string; type: ItemType; color: Color | null; owner: BodyShape; shopPhoto: boolean; cut: Cut | null; open: number; image: Blob; back?: Blob }
/**
 * Everything the worker needs to dress one person. `same` tells two outfits apart while the app is open.
 * `key` names the saved result, or is null when it must not be saved.
 */
export type Order = { key: string | null; same: string; bareKey: string; shape: BodyShape; pose: PoseName; clothes: OrderItem[] }

export function orderOf({ profile, clothes, pose = 'standing' }: Figure, shapes: Shapes = {}): Order {
  const body = { oompa: shapes.oompa ?? BODY.oompa, loompa: shapes.loompa ?? BODY.loompa } // a person may still be loading
  const worn = clothes.filter((c) => c.item.type && LAYERS.includes(c.item.type)).map((c) => ({ ...c, type: c.item.type!, open: Math.round((c.open ?? 0) * 20) / 20, clean: c.clean ?? false }))
  worn.sort((a, b) => LAYERS.indexOf(a.type) - LAYERS.indexOf(b.type))
  const named = worn.every((c) => c.item.imagePath && (!c.back || c.item.backPhoto?.imagePath))
  const parts = worn.map(({ item, type, back, open, clean }) => [item.imagePath ?? item.id, back ? item.backPhoto?.imagePath ?? 'back' : null, type, item.color, item.photoIsShop, item.cut ?? null, clean, open, numbersOf(body[item.owner])])
  const bareKey = JSON.stringify([VERSION, numbersOf(body[profile]), POSES[pose]]), same = JSON.stringify([bareKey, parts])
  return {
    key: named ? same : null, same, bareKey, shape: body[profile], pose,
    clothes: worn.map(({ item, type, image, back, open, clean }) => ({ id: item.id, type, color: item.color, owner: body[item.owner], shopPhoto: item.photoIsShop || clean, cut: item.cut ?? null, open, image, back })),
  }
}
