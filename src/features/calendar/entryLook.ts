import { outfitName } from '../../domain/outfitFilters'
import { closetSections } from '../../domain/sections'
import type { CalendarEntry, Item, Layer, Outfit } from '../../domain/types'
import { addItem } from '../canvas/arrange'

export type EntryLook = { entry: CalendarEntry; outfit?: Outfit; name: string; pieces: Item[]; layers: Layer[] }

/** What a day in the calendar looks like. It shows what was worn, so an outfit that changed since then, or is gone, is laid out again from its clothes. */
export function entryLook(entry: CalendarEntry, outfits: Outfit[], items: Item[]): EntryLook {
  const outfit = outfits.find((o) => o.id === entry.outfitId)
  const pieces = closetSections(items.filter((i) => entry.itemIds.includes(i.id))).flatMap((section) => section.items)
  const unchanged = outfit && pieces.every((piece) => outfit.layers.some((l) => l.itemId === piece.id))
  return {
    entry, outfit, pieces, name: outfit ? outfitName(outfit) : 'Deleted outfit',
    layers: unchanged ? outfit.layers.filter((l) => entry.itemIds.includes(l.itemId)) : pieces.reduce<Layer[]>((layers, piece) => addItem(layers, piece, items), []),
  }
}
