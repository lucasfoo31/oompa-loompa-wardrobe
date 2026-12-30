import { type Color, type Item, type ItemType, type ProfileId, isAccessory } from './types'

export type ItemFilter = {
  owner: ProfileId | 'both'
  type: ItemType | 'accessories' | 'all'
  color: Color | 'all'
}

export function filterItems(items: Item[], filter: ItemFilter): Item[] {
  return items
    .filter((item) => item.status === 'ready' && !item.deletedAt && item.type !== null)
    .filter((item) => filter.owner === 'both' || item.owner === filter.owner)
    .filter((item) => {
      if (filter.type === 'all') return true
      return filter.type === 'accessories' ? isAccessory(item.type!) : item.type === filter.type
    })
    .filter((item) => filter.color === 'all' || item.color === filter.color)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
