import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import { accessoriesFor, byColor, closetSections } from './sections'
import { COLORS, type Color, ITEM_TYPES } from './types'

test('sections come in the order of getting dressed, and empty types are left out', () => {
  const items = [...ITEM_TYPES].reverse().map((type) => makeItem({ id: type, type }))
  expect(closetSections(items).map((s) => s.type)).toEqual([
    'top', 'jumper', 'jacket', 'dress', 'bottom', 'shoes', 'bag', 'sunglasses', 'hat', 'jewellery', 'watch', 'belt', 'scarf', 'other',
  ])
  expect(closetSections(items.filter((i) => i.type === 'hat' || i.type === 'bottom')).map((s) => s.type)).toEqual(['bottom', 'hat'])
  expect(closetSections([])).toEqual([])
})
test('inside a section neutrals come first and then colors, both from light to dark', () => {
  const items = [...COLORS].sort().map((color) => makeItem({ id: color, color }))
  expect(byColor(items).map((i) => i.color)).toEqual(['white', 'beige', 'grey', 'brown', 'black', 'yellow', 'pink', 'orange', 'red', 'green', 'blue', 'purple', 'multicolor'])
  expect(byColor(items)).toHaveLength(COLORS.length)
})
test('pieces of the same color are sorted newest first, and one without a color comes last', () => {
  const items = (['black', 'white', 'white', null] as (Color | null)[]).map((color, i) => makeItem({ id: `${i}`, color, createdAt: `2026-12-0${i + 1}T00:00:00Z` }))
  expect(byColor(items).map((i) => i.id)).toEqual(['2', '1', '0', '3'])
})
test('accessories to choose from: my own first, and no clothes or deleted ones, unless they are worn', () => {
  const deletedAt = '2026-12-20T00:00:00Z'
  const items = [
    makeItem({ id: 'tee' }), makeItem({ id: 'theirs', type: 'bag', owner: 'loompa' }), makeItem({ id: 'belt', type: 'belt' }), makeItem({ id: 'bag', type: 'bag' }),
    makeItem({ id: 'gone', type: 'hat', deletedAt }), makeItem({ id: 'worn', type: 'hat', deletedAt }), makeItem({ id: 'new', type: 'hat', status: 'check' }),
  ]
  expect(accessoriesFor('oompa', items, ['worn']).map((i) => i.id)).toEqual(['bag', 'worn', 'belt', 'theirs'])
})
