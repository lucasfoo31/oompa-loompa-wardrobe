import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import type { CalendarEntry } from './types'
import { colorWear, wearStats } from './wear'

const today = '2027-01-01'
const tee = makeItem({ id: 'tee', color: 'white' }), jeans = makeItem({ id: 'jeans', type: 'bottom', color: 'blue' }), hat = makeItem({ id: 'hat', type: 'hat', color: 'white' })
let n = 0
const on = (date: string, itemIds: string[], owner: CalendarEntry['owner'] = 'oompa'): CalendarEntry => ({ id: `e${n++}`, owner, date, outfitId: null, itemIds })
const of = (id: string, entries: CalendarEntry[]) => wearStats([tee, jeans, hat], entries, today).find((s) => s.itemId === id)!

test('yesterday counts, also over New Year, but today and tomorrow do not', () => {
  const entries = [on('2026-12-31', ['tee']), on('2027-01-01', ['tee', 'jeans']), on('2027-01-02', ['tee'])]
  expect(of('tee', entries)).toEqual({ itemId: 'tee', count: 1, lastWorn: '2026-12-31' })
  expect(of('jeans', entries)).toEqual({ itemId: 'jeans', count: 0, lastWorn: null })
})
test('an item in two outfits on one day counts once', () => {
  expect(of('tee', [on('2026-12-30', ['tee']), on('2026-12-30', ['tee', 'jeans'])]).count).toBe(1)
})
test('wear by the other person counts too', () => {
  expect(of('tee', [on('2026-12-30', ['tee'], 'loompa'), on('2026-12-29', ['tee'])])).toEqual({ itemId: 'tee', count: 2, lastWorn: '2026-12-30' })
})
test('clothes that are gone for good are left out', () => {
  expect(wearStats([tee], [on('2026-12-30', ['gone', 'tee'])], today)).toEqual([{ itemId: 'tee', count: 1, lastWorn: '2026-12-30' }])
})
test('colors add up over their clothes, most worn first, without the ones never worn', () => {
  const entries = [on('2026-12-30', ['tee', 'jeans']), on('2026-12-29', ['tee', 'jeans']), on('2026-12-28', ['hat'])]
  const items = [jeans, tee, hat, makeItem({ id: 'red', color: 'red' }), makeItem({ id: 'none', color: null })]
  expect(colorWear(items, wearStats(items, entries, today))).toEqual([{ color: 'white', count: 3 }, { color: 'blue', count: 2 }])
})
