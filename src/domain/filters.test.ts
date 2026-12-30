import { expect, test } from 'vitest'
import { filterItems } from './filters'
import { makeItem } from '../test/makeItem'

const items = [
  makeItem({ id: 'tee', type: 'top', color: 'white', createdAt: '2026-12-01T00:00:00Z' }),
  makeItem({ id: 'bag', type: 'bag', color: 'black', createdAt: '2026-12-03T00:00:00Z' }),
  makeItem({ id: 'shades', type: 'sunglasses', color: 'black', owner: 'loompa', createdAt: '2026-12-02T00:00:00Z' }),
  makeItem({ id: 'shoes', type: 'shoes', color: 'black', createdAt: '2026-12-04T00:00:00Z' }),
  makeItem({ id: 'gone', type: 'top', color: 'white', deletedAt: '2026-12-05T00:00:00Z' }),
  makeItem({ id: 'new', type: null, color: null, status: 'incoming' }),
  makeItem({ id: 'unsure', type: 'top', color: 'white', status: 'check', checkReason: 'unsure' }),
]
const ids = (f: Parameters<typeof filterItems>[1]) => filterItems(items, f).map((i) => i.id)

test('newest first, hiding deleted, incoming and unchecked items', () => {
  expect(ids({ owner: 'both', type: 'all', color: 'all' })).toEqual(['shoes', 'bag', 'shades', 'tee'])
})
test('accessories covers bags and sunglasses but not shoes', () => {
  expect(ids({ owner: 'both', type: 'accessories', color: 'all' })).toEqual(['bag', 'shades'])
})
test('owner, type and color combine', () => {
  expect(ids({ owner: 'loompa', type: 'accessories', color: 'black' })).toEqual(['shades'])
  expect(ids({ owner: 'oompa', type: 'top', color: 'black' })).toEqual([])
})
