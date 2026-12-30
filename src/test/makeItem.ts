import type { Item } from '../domain/types'

export function makeItem(patch: Partial<Item> = {}): Item {
  return {
    id: 'item', owner: 'oompa', type: 'top', color: 'white', name: null, brand: null, note: null, cut: null,
    imagePath: 'items/item/1-image.webp', thumbPath: 'items/item/1-thumb.webp', originalPath: 'items/item/1-original.webp',
    width: 800, height: 1000, crop: { x: 0, y: 0, w: 800, h: 1000 }, zip: null, adjust: null, fit: null, clean: false, altPhoto: null, photoIsShop: false, altIsOwn: false, backPhoto: null,
    status: 'ready', checkReason: null, attempts: 0, createdAt: '2026-12-01T00:00:00Z', deletedAt: null, ...patch,
  }
}
