import { type Color, ITEM_TYPES, type Item, type ItemType, type ProfileId, isAccessory } from './types'

const ORDER: ItemType[] = ['top', 'jumper', 'jacket', 'dress', 'bottom', 'shoes', ...ITEM_TYPES.filter(isAccessory)]
/** Neutrals first, then colors, both from light to dark. */
const SHADES: Color[] = ['white', 'beige', 'grey', 'brown', 'black', 'yellow', 'pink', 'orange', 'red', 'green', 'blue', 'purple', 'multicolor']

export function byColor(items: Item[]): Item[] {
  const place = (item: Item) => (item.color ? SHADES.indexOf(item.color) : SHADES.length)
  return [...items].sort((a, b) => place(a) - place(b) || b.createdAt.localeCompare(a.createdAt))
}

/** The accessories to choose from: a person's own first, each kind together. Those in `worn` stay, also when they were deleted. */
export function accessoriesFor(owner: ProfileId, items: Item[], worn: string[]): Item[] {
  const offered = items.filter((i) => i.type && isAccessory(i.type) && (worn.includes(i.id) || (i.status === 'ready' && !i.deletedAt)))
  const [own, other] = [true, false].map((isOwn) => offered.filter((i) => (i.owner === owner) === isOwn))
  return [own, other].flatMap(closetSections).flatMap((section) => section.items)
}

export type Section = { type: ItemType; items: Item[] }
/** The closet in tidy sections, without the empty ones. */
export function closetSections(items: Item[]): Section[] {
  return ORDER.map((type) => ({ type, items: byColor(items.filter((i) => i.type === type)) })).filter((s) => s.items.length > 0)
}
