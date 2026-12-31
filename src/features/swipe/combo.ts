import { filterItems } from '../../domain/filters'
import { goesOnBase, isBase } from '../../domain/base'
import type { Combo } from '../../domain/placement'
import { type Item, type ItemType, type ProfileId, isAccessory } from '../../domain/types'
import { goesOver } from '../../domain/zip'

export const ROWS = [
  { id: 'top', name: 'Top or dress', types: ['top', 'dress'], empty: 'No tops or dresses yet' },
  { id: 'base', name: 'Under the T-shirt', types: ['top'], empty: 'No long-sleeved tops yet' },
  { id: 'bottom', name: 'Bottoms', types: ['bottom'], empty: 'No bottoms yet' },
  { id: 'shoes', name: 'Shoes', types: ['shoes'], empty: 'No shoes yet' },
  { id: 'jumper', name: 'Jumper or open shirt', types: ['jumper'], empty: 'No jumpers yet' },
  { id: 'jacket', name: 'Jacket', types: ['jacket'], empty: 'No jackets yet' },
] as const satisfies { id: string; name: string; types: ItemType[]; empty: string }[]
export type RowId = (typeof ROWS)[number]['id']
/** The chosen item's id in each row. */
export type Picks = Record<RowId, string | null>
export const NO_PICKS: Picks = { jacket: null, jumper: null, base: null, top: null, bottom: null, shoes: null }

/** What a row offers. Pieces in `kept` stay in it, so switching closets never drops anything.
 *  A shirt that is chosen in one row of `picks` is left out of the other: nobody wears it over itself. */
export function rowItems(items: Item[], row: RowId, owner: ProfileId | 'both', kept: string[], picks = NO_PICKS): Item[] {
  const types: readonly ItemType[] = ROWS.find((r) => r.id === row)!.types
  // A shirt with buttons can be the only top, or be worn open over another one.
  const shirts = row === 'jumper' ? filterItems(items, { owner: 'both', type: 'top', color: 'all' }).filter(goesOver) : []
  return [...types.flatMap((type) => filterItems(items, { owner: 'both', type, color: 'all' })), ...shirts]
    .filter((item) => row !== 'base' || (isBase(item) && item.id !== picks.top))
    .filter((item) => !(row === 'top' && item.id === picks.base && item.id !== picks.top))
    .filter((item) => owner === 'both' || item.owner === owner || kept.includes(item.id))
    .filter((item) => !(row === 'jumper' && item.id === picks.top) && !(row === 'top' && item.id === picks.jumper && item.id !== picks.top))
}

/** The clothes to wear. A dress leaves the bottoms out, and they come back with the next top. */
export function comboOf(picks: Picks, items: Item[]): Combo {
  const combo: Combo = {}
  for (const { id } of ROWS) {
    const item = rowItems(items, id, 'both', []).find((i) => i.id === picks[id])
    if (item) combo[item.type === 'dress' ? 'dress' : id] = item
  }
  if (combo.dress) delete combo.bottom
  if (!combo.top || !goesOnBase(combo.top)) delete combo.base
  if (combo.jumper && combo.jumper.id === combo.top?.id) delete combo.jumper
  return combo
}

/** The row a piece belongs to. None for an accessory. */
export const rowOf = (item: Item) => ROWS.find((r) => (r.types as readonly (ItemType | null)[]).includes(item.type))?.id

/** The accessories that are put on, in that order. */
export const extrasOf = (ids: string[] | undefined, items: Item[]) =>
  (ids ?? []).flatMap((id) => items.find((i) => i.id === id && i.type && isAccessory(i.type) && i.status === 'ready' && !i.deletedAt) ?? [])
