import { expect, test } from 'vitest'
import { filterOutfits, outfitName } from './outfitFilters'
import type { Outfit } from './types'

const make = (id: string, patch: Partial<Outfit> = {}): Outfit => ({
  id, owner: 'oompa', name: null, note: null, seasons: ['summer'], favorite: false, layers: [], createdAt: '2026-12-01T00:00:00Z', deletedAt: null, ...patch,
})
const all = [
  make('both', { seasons: ['spring', 'autumn'], createdAt: '2026-12-02T00:00:00Z' }), make('his', { owner: 'loompa', favorite: true }),
  make('mine', { favorite: true, createdAt: '2026-12-03T00:00:00Z' }), make('gone', { deletedAt: '2026-12-04T00:00:00Z', favorite: true }),
]
const ids = (filter: Partial<Parameters<typeof filterOutfits>[1]>) => filterOutfits(all, { owner: 'both', season: 'all', favoritesOnly: false, ...filter }).map((o) => o.id)

test('an outfit for spring and autumn is in both seasons', () => {
  expect(ids({ season: 'spring' })).toEqual(['both'])
  expect(ids({ season: 'autumn' })).toEqual(['both'])
  expect(ids({ season: 'winter' })).toEqual([])
})
test('owner, favorites and season count together, with the newest first and deleted outfits left out', () => {
  expect(ids({})).toEqual(['mine', 'both', 'his'])
  expect(ids({ favoritesOnly: true })).toEqual(['mine', 'his'])
  expect(ids({ favoritesOnly: true, owner: 'oompa' })).toEqual(['mine'])
  expect(ids({ favoritesOnly: true, owner: 'oompa', season: 'spring' })).toEqual([])
})
test('an outfit without a name is called after its seasons', () => {
  expect(outfitName(make('a', { name: 'Sunday' }))).toBe('Sunday')
  expect(outfitName(make('a'))).toBe('Summer outfit')
  expect(outfitName(make('a', { seasons: ['autumn', 'spring'] }))).toBe('Spring and autumn outfit')
  expect(outfitName(make('a', { seasons: ['autumn', 'spring', 'winter', 'summer'] }))).toBe('All-year outfit')
})
