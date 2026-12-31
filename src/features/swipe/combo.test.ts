import { expect, test } from 'vitest'
import { makeItem } from '../../test/makeItem'
import { LONG, SHORT } from '../../test/sleeves'
import { NO_PICKS, comboOf, rowItems } from './combo'

const tee = makeItem({ id: 'tee', createdAt: '2026-12-01T00:00:00Z' }), dress = makeItem({ id: 'dress', type: 'dress', createdAt: '2026-12-05T00:00:00Z' })
const jeans = makeItem({ id: 'jeans', type: 'bottom' }), hisTee = makeItem({ id: 'his', owner: 'loompa' })
const items = [dress, tee, jeans, hisTee]
const ids = (list: { id: string }[]) => list.map((i) => i.id)

test('a dress turns the bottoms off without forgetting them', () => {
  const picks = { ...NO_PICKS, top: 'dress', bottom: 'jeans' }
  expect(comboOf(picks, items)).toEqual({ dress })
  expect(comboOf({ ...picks, top: 'tee' }, items)).toEqual({ top: tee, bottom: jeans })
})
test('tops come before dresses, and other kinds of clothes stay out of the row', () => {
  expect(ids(rowItems(items, 'top', 'oompa', []))).toEqual(['tee', 'dress'])
  expect(ids(rowItems(items, 'shoes', 'both', []))).toEqual([])
})
test('a chosen piece stays in its row when the other closet is shown', () => {
  expect(ids(rowItems(items, 'top', 'loompa', []))).toEqual(['his'])
  expect(ids(rowItems(items, 'top', 'loompa', ['tee'])).sort()).toEqual(['his', 'tee'])
})
test('deleted clothes cannot be chosen, and one deleted on the other phone is let go', () => {
  const gone = [{ ...tee, deletedAt: '2026-12-20T00:00:00Z' }, jeans]
  expect(rowItems(gone, 'top', 'both', ['tee'])).toEqual([])
  expect(comboOf({ ...NO_PICKS, top: 'tee', bottom: 'jeans', shoes: 'never' }, gone)).toEqual({ bottom: jeans })
})

const zip = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.9 } }
test('a shirt that opens can also be chosen as the layer over a top', () => {
  const shirt = makeItem({ id: 'shirt', zip }), jumper = makeItem({ id: 'jumper', type: 'jumper' }), all = [...items, shirt, jumper]
  expect(ids(rowItems(all, 'jumper', 'both', [])).sort()).toEqual(['jumper', 'shirt'])
  expect(ids(rowItems(all, 'top', 'both', []))).toContain('shirt')
  expect(comboOf({ ...NO_PICKS, top: 'tee', jumper: 'shirt' }, all)).toEqual({ top: tee, jumper: shirt })
})
test('one shirt cannot be worn over itself', () => {
  const shirt = makeItem({ id: 'shirt', zip })
  expect(comboOf({ ...NO_PICKS, top: 'shirt', jumper: 'shirt' }, [shirt])).toEqual({ top: shirt })
})

test('a polo with a few buttons is not offered as an open shirt', () => {
  const polo = makeItem({ id: 'polo', zip: { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.3 } } })
  expect(rowItems([polo], 'jumper', 'both', [])).toEqual([])
})
test('a shirt chosen in one row is left out of the other', () => {
  const shirt = makeItem({ id: 'shirt', zip }), all = [tee, shirt]
  expect(ids(rowItems(all, 'jumper', 'both', [], { ...NO_PICKS, top: 'shirt' }))).toEqual([])
  expect(ids(rowItems(all, 'top', 'both', [], { ...NO_PICKS, jumper: 'shirt' }))).toEqual(['tee'])
  expect(ids(rowItems(all, 'top', 'both', [], { ...NO_PICKS, top: 'shirt' })).sort()).toEqual(['shirt', 'tee'])
})

const neck = { x: 0.5, y: 0.02, width: 0.3, depth: 0.03, hood: 0 }
const short = makeItem({ id: 'short', fit: { v: 3, tilt: 0, neck, chest: 0.56, hem: { x: 0.5, y: 0.97, width: 0.57 }, sleeves: SHORT } })
const thermal = makeItem({ id: 'thermal', fit: { v: 3, tilt: 0, neck, chest: 0.8, hem: { x: 0.5, y: 0.97, width: 0.59 }, sleeves: LONG } })
test('long-sleeved tops can be chosen as the layer under a T-shirt', () => {
  const all = [short, thermal, jeans]
  expect(ids(rowItems(all, 'base', 'both', []))).toEqual(['thermal'])
  expect(ids(rowItems(all, 'top', 'both', [])).sort()).toEqual(['short', 'thermal']) // or worn on its own
  expect(comboOf({ ...NO_PICKS, top: 'short', base: 'thermal' }, all)).toEqual({ top: short, base: thermal })
})
test('the layer under a T-shirt is left out while there is no T-shirt over it, without forgetting it', () => {
  const all = [short, thermal, dress]
  expect(comboOf({ ...NO_PICKS, base: 'thermal' }, all)).toEqual({})
  expect(comboOf({ ...NO_PICKS, top: 'dress', base: 'thermal' }, all)).toEqual({ dress })
})
test('one thermal is not worn over itself', () => {
  const all = [short, thermal]
  expect(ids(rowItems(all, 'top', 'both', [], { ...NO_PICKS, base: 'thermal' }))).toEqual(['short'])
  expect(ids(rowItems(all, 'base', 'both', [], { ...NO_PICKS, top: 'thermal' }))).toEqual([])
})
