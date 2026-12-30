import type { CheckReason, Cut, Item, ItemType, ProfileId } from './types'

export const PROFILE_NAMES: Record<ProfileId, string> = { oompa: 'Oompa', loompa: 'Loompa' }

export const TYPE_NAMES: Record<ItemType, { one: string; many: string }> = {
  top: { one: 'top', many: 'Tops' },
  jumper: { one: 'jumper', many: 'Jumpers' },
  bottom: { one: 'bottoms', many: 'Bottoms' },
  dress: { one: 'dress', many: 'Dresses' },
  jacket: { one: 'jacket', many: 'Jackets' },
  shoes: { one: 'shoes', many: 'Shoes' },
  bag: { one: 'bag', many: 'Bags' },
  sunglasses: { one: 'sunglasses', many: 'Sunglasses' },
  hat: { one: 'hat', many: 'Hats' },
  jewellery: { one: 'jewellery', many: 'Jewellery' },
  watch: { one: 'watch', many: 'Watches' },
  belt: { one: 'belt', many: 'Belts' },
  scarf: { one: 'scarf', many: 'Scarves' },
  other: { one: 'accessory', many: 'Other' },
}

export const CUT_NAMES: Record<Cut, string> = { tight: 'Tight', baggy: 'Baggy' }

export const REASONS: Record<CheckReason, string> = {
  waiting_label: 'Choose type and color',
  unsure: 'Not sure about this one',
  no_transparency: 'Background not removed',
  empty_cutout: 'Nothing found in the photo',
  failed: "This photo couldn't be opened",
}

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function describeItem(item: Item): string {
  if (item.name) return item.name
  if (!item.type) return 'New item'
  return capital([item.color, TYPE_NAMES[item.type].one].filter(Boolean).join(' '))
}
