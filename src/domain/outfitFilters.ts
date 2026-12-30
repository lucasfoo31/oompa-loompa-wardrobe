import { capital } from './names'
import type { Item, Outfit, ProfileId, Season } from './types'

export const SEASONS: Season[] = ['summer', 'autumn', 'winter', 'spring']
const YEAR: Season[] = ['spring', 'summer', 'autumn', 'winter']

export type OutfitFilter = { owner: ProfileId | 'both'; season: Season | 'all'; favoritesOnly: boolean }

export function filterOutfits(outfits: Outfit[], { owner, season, favoritesOnly }: OutfitFilter): Outfit[] {
  return outfits
    .filter((o) => !o.deletedAt)
    .filter((o) => owner === 'both' || o.owner === owner)
    .filter((o) => season === 'all' || o.seasons.includes(season))
    .filter((o) => !favoritesOnly || o.favorite)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

const inOrder = (outfit: Pick<Outfit, 'seasons'>) => YEAR.filter((season) => outfit.seasons.includes(season))
export const seasonNames = (outfit: Outfit) => capital(inOrder(outfit).join(', '))

export function outfitName(outfit: Pick<Outfit, 'name' | 'seasons'>): string {
  if (outfit.name) return outfit.name
  const seasons = inOrder(outfit)
  if (seasons.length === YEAR.length) return 'All-year outfit'
  return capital(`${[seasons.slice(0, -1).join(', '), seasons.at(-1)].filter(Boolean).join(' and ')} outfit`)
}

/** Counts what is left of an outfit; items that are gone for good are not in `items`. */
export function pieceCount(outfit: Outfit, items: Item[]): string {
  const count = items.filter((i) => outfit.layers.some((l) => l.itemId === i.id)).length
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`
}
