import { expect, test } from 'vitest'
import { daysLeft, outfitsUsing } from './trash'
import type { Outfit } from './types'

const now = new Date('2026-12-31T12:00:00Z')
test('counts down from 30 days and never below zero', () => {
  expect(daysLeft('2026-12-31T11:00:00Z', now)).toBe(30)
  expect(daysLeft('2026-12-02T12:00:00Z', now)).toBe(1)
  expect(daysLeft('2026-11-01T12:00:00Z', now)).toBe(0)
})
test('finds the outfits that use an item, skipping deleted ones', () => {
  const outfit = (id: string, itemId: string, deletedAt: string | null = null): Outfit => ({
    id, owner: 'oompa', name: id, note: null, seasons: ['summer'], favorite: false, createdAt: '', deletedAt,
    layers: [{ itemId, x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }],
  })
  expect(outfitsUsing([outfit('a', 'tee'), outfit('b', 'bag'), outfit('c', 'tee', '2026-12-01')], 'tee').map((o) => o.id)).toEqual(['a'])
})
