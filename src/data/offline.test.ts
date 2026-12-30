import { afterEach, expect, test, vi } from 'vitest'
import type { Outfit } from '../domain/types'
import { makeItem } from '../test/makeItem'
import { forgetLists, keepList, savedList } from './offline'

const outfit: Outfit = {
  id: 'o', owner: 'oompa', name: null, note: null, seasons: ['spring'], favorite: false, createdAt: '', deletedAt: null,
  layers: [{ itemId: 'item', x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }],
}
const full = () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
afterEach(() => vi.restoreAllMocks())

test('a loaded list can be read again after a restart', async () => {
  expect(savedList('items')).toBeUndefined()
  expect(await keepList('items', async () => [makeItem()])).toEqual([makeItem()])
  await keepList('outfits', async () => [outfit])
  expect(savedList('items')).toEqual([makeItem()])
  expect(savedList('outfits')).toEqual([outfit])
})
test('the bodies are kept like the lists, and go when logging out', async () => {
  const people = [{ id: 'oompa' as const, shape: null }]
  await keepList('profiles', async () => people)
  expect(savedList('profiles')).toEqual(people)
  forgetLists()
  expect(savedList('profiles')).toBeUndefined()
  expect(localStorage).toHaveLength(0)
})
test('a failed load keeps the list saved before', async () => {
  await keepList('items', async () => [makeItem()])
  await expect(keepList('items', async () => { throw new Error('offline') })).rejects.toThrow('offline')
  expect(savedList('items')).toHaveLength(1)
})
test('a full phone still shows what was just loaded, and keeps the older copy', async () => {
  await keepList('items', async () => [makeItem({ id: 'old' })])
  full()
  expect(await keepList('items', async () => [makeItem({ id: 'new' })])).toMatchObject([{ id: 'new' }])
  expect(savedList('items')).toMatchObject([{ id: 'old' }])
})
test('blocked storage behaves like nothing was saved', async () => {
  for (const method of ['getItem', 'setItem', 'removeItem'] as const)
    vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
  expect(await keepList('items', async () => [makeItem()])).toHaveLength(1)
  expect(savedList('items')).toBeUndefined()
  expect(forgetLists).not.toThrow()
})
test('damaged or old saved lists are ignored', async () => {
  await keepList('items', async () => [makeItem()])
  await keepList('outfits', async () => [outfit])
  const keys = Object.keys(localStorage)
  expect(keys).toHaveLength(2)
  const good = Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)!]))
  const bad = [
    '', '{"version', 'null', '[]', '7', '{}',
    ...Object.values(good).map((text) => JSON.stringify({ ...JSON.parse(text), version: 0 })),
    ...[null, {}, [null], [{}], [{ id: 'a' }], [{ ...outfit, layers: null }], [{ ...makeItem(), status: undefined }]]
      .map((rows) => JSON.stringify({ ...JSON.parse(Object.values(good)[0]), rows })),
  ]
  for (const text of bad) {
    for (const key of keys) localStorage.setItem(key, text)
    expect(savedList('items'), text).toBeUndefined()
    expect(savedList('outfits'), text).toBeUndefined()
  }
})
test('logging out removes the lists, even one that was still loading', async () => {
  await keepList('outfits', async () => [outfit])
  let arrive = (_: ReturnType<typeof makeItem>[]) => {}
  const loading = keepList('items', () => new Promise((done) => (arrive = done)))
  forgetLists()
  arrive([makeItem()])
  await loading
  expect(savedList('items')).toBeUndefined()
  expect(savedList('outfits')).toBeUndefined()
  expect(localStorage).toHaveLength(0)
})
test('an older load that answers last does not replace a newer list', async () => {
  let answerOld = (_: ReturnType<typeof makeItem>[]) => {}
  const slow = keepList('items', () => new Promise((done) => (answerOld = done)))
  await keepList('items', async () => [makeItem({ id: 'new' })])
  answerOld([makeItem({ id: 'old' })])
  await slow
  expect(savedList('items')).toMatchObject([{ id: 'new' }])
})
test('a newer load that fails does not stop the older one from being kept', async () => {
  let answerOld = (_: ReturnType<typeof makeItem>[]) => {}
  const slow = keepList('items', () => new Promise((done) => (answerOld = done)))
  await keepList('items', async () => { throw new Error('offline') }).catch(() => {})
  answerOld([makeItem({ id: 'old' })])
  await slow
  expect(savedList('items')).toMatchObject([{ id: 'old' }])
})

test('the calendar is kept too, unless it looks damaged, and goes when logging out', async () => {
  const days = [{ id: 'e', owner: 'oompa' as const, date: '2027-01-01', outfitId: null, itemIds: ['a'] }]
  await keepList('calendar', async () => days)
  expect(savedList('calendar')).toEqual(days)
  localStorage.setItem('saved-calendar', JSON.stringify({ version: 1, rows: [{ ...days[0], itemIds: null }] }))
  expect(savedList('calendar')).toBeUndefined()
  forgetLists()
  expect(localStorage).toHaveLength(0)
})
