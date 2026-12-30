import type { CalendarEntry, Color, Item } from './types'

export type ItemWear = { itemId: string; count: number; lastWorn: string | null }

/** How often each item was worn. A day counts once it has passed, and only once, whoever wore the item. */
export function wearStats(items: Item[], entries: CalendarEntry[], today: string): ItemWear[] {
  const days = new Map(items.map((item) => [item.id, new Set<string>()]))
  for (const { date, itemIds } of entries) if (date < today) for (const id of itemIds) days.get(id)?.add(date)
  return items.map(({ id }) => {
    const worn = [...days.get(id)!].sort()
    return { itemId: id, count: worn.length, lastWorn: worn.at(-1) ?? null }
  })
}

export function colorWear(items: Item[], stats: ItemWear[]): { color: Color; count: number }[] {
  const counts = new Map<Color, number>()
  for (const { itemId, count } of stats) {
    const color = items.find((i) => i.id === itemId)?.color
    if (color && count) counts.set(color, (counts.get(color) ?? 0) + count)
  }
  return [...counts].map(([color, count]) => ({ color, count })).sort((a, b) => b.count - a.count)
}
