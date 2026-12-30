import { useCallback, useSyncExternalStore } from 'react'
import type { Backend } from '../../data/backend'
import { useBackend } from '../../data/hooks'
import type { Item, Outfit, ProfileId } from '../../domain/types'

/** The outfits someone takes on a trip, and which clothes are in the bag already. */
export type PackingList = { outfitIds: string[]; packed: string[] }
export const EMPTY: PackingList = { outfitIds: [], packed: [] }

// Kept on the phone, so ticking works on the way without a connection. It holds only ids, which say nothing without the
// login. The demo shares the address with the real closet, so it keeps its own.
const placeFor = (backend: Backend) => (backend.persistent ? localStorage : sessionStorage)
const keyFor = (owner: ProfileId) => `packing-${owner}`
const isIds = (value: unknown) => Array.isArray(value) && value.every((id) => typeof id === 'string')

function read(backend: Backend, owner: ProfileId): PackingList {
  try {
    const { outfitIds, packed } = JSON.parse(placeFor(backend).getItem(keyFor(owner))!)
    return isIds(outfitIds) && isIds(packed) ? { outfitIds, packed } : EMPTY
  } catch {
    return EMPTY
  }
}

const lists = new WeakMap<Backend, Partial<Record<ProfileId, PackingList>>>()
const watchers = new Set<() => void>()
const watch = (changed: () => void) => {
  watchers.add(changed)
  return () => void watchers.delete(changed)
}

/** Someone's list, and a way to change it that also works once the page is closed, for Undo. */
export function usePacking(owner: ProfileId): [PackingList, (list: PackingList) => void] {
  const backend = useBackend()
  const list = useSyncExternalStore(watch, () => {
    if (!lists.has(backend)) lists.set(backend, {})
    return (lists.get(backend)![owner] ??= read(backend, owner))
  })
  const keep = useCallback((next: PackingList) => {
    lists.set(backend, { ...lists.get(backend), [owner]: next })
    try {
      placeFor(backend).setItem(keyFor(owner), JSON.stringify(next))
    } catch { /* The phone is full or blocks storage. The list lasts until the app is closed. */ }
    for (const changed of watchers) changed()
  }, [backend, owner])
  return [list, keep]
}

/** The clothes to pack, each once, with how many of the outfits need it. Deleted outfits and clothes are left out. */
export function clothesToPack(list: PackingList, outfits: Outfit[], items: Item[]): { item: Item; outfits: number }[] {
  const taken = outfits.filter((o) => list.outfitIds.includes(o.id) && !o.deletedAt)
  return items.filter((i) => !i.deletedAt)
    .map((item) => ({ item, outfits: taken.filter((o) => o.layers.some((l) => l.itemId === item.id)).length }))
    .filter((piece) => piece.outfits > 0)
}
