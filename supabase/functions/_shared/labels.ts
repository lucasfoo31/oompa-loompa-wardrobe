// The one list of clothing types and colors, shared by the app and the server functions.
export const ITEM_TYPES = [
  'top', 'jumper', 'bottom', 'dress', 'jacket', 'shoes',
  'bag', 'sunglasses', 'hat', 'jewellery', 'watch', 'belt', 'scarf', 'other',
] as const
export const COLORS = [
  'black', 'white', 'grey', 'beige', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'multicolor',
] as const

export type ItemType = (typeof ITEM_TYPES)[number]
export type Color = (typeof COLORS)[number]
export type Label = { type: ItemType; color: Color; sure: boolean }

const FIRST_ACCESSORY = ITEM_TYPES.indexOf('bag')

export function isAccessory(type: ItemType): boolean {
  return ITEM_TYPES.indexOf(type) >= FIRST_ACCESSORY
}

export function parseLabel(raw: unknown): Label | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { type, color, sure } = raw as Record<string, unknown>
  if (!ITEM_TYPES.includes(type as ItemType) || !COLORS.includes(color as Color)) return null
  return { type: type as ItemType, color: color as Color, sure: sure === true }
}
