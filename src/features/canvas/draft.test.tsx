import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Backend, OutfitDraft } from '../../data/backend'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import type { Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { NO_DETAILS, forgetDrafts, hasDraft, useDraft } from './draft'
import { ChangedError, DeletedError, NothingLeftError, storeOutfit } from './storeOutfit'

beforeEach(() => sessionStorage.clear())
const real = memoryBackend({ persistent: true })
const layer = (itemId: string, x = 500): Layer => ({ itemId, x, y: 500, width: 300, rotation: 0, z: 0, open: 0 })
const start = { ...NO_DETAILS, id: 'a', layers: [] as Layer[] }
const open = (backend: Backend = real, from = start) =>
  renderHook(() => useDraft('new', from), { wrapper: ({ children }: { children: ReactNode }) => <BackendProvider value={backend}>{children}</BackendProvider> })

test('a draft comes back after the app was closed, and is gone once it is cleared', () => {
  const first = open()
  act(() => first.result.current.change({ layers: [layer('tee')] }))
  act(() => first.result.current.keep({ name: 'Sunday' }))
  first.unmount()
  const again = open(real, { ...start, id: 'b' })
  expect(again.result.current.draft).toMatchObject({ id: 'a', name: 'Sunday', layers: [layer('tee')] })
  act(() => again.result.current.saved(again.result.current.draft, 'oompa'))
  again.unmount()
  expect(open().result.current.draft.layers).toEqual([])
})
test('opening a draft without changing it keeps nothing', () => {
  open().unmount()
  expect(hasDraft(real, 'new')).toBe(false)
})
test('one drag is one undo, and undo leaves a name typed meanwhile alone', () => {
  const { result } = open()
  act(() => result.current.change({ layers: [layer('tee', 1)] }))
  for (const x of [2, 3, 4]) act(() => result.current.change({ layers: [layer('tee', x)] }, 'drag'))
  act(() => result.current.settle())
  for (const x of [5, 6]) act(() => result.current.change({ layers: [layer('tee', x)] }, 'drag'))
  act(() => result.current.keep({ name: 'Sunday' }))
  const x = () => result.current.draft.layers[0]?.x
  act(() => result.current.undo())
  expect(x()).toBe(4)
  act(() => result.current.undo())
  expect(x()).toBe(1)
  act(() => result.current.undo())
  expect(result.current.draft.layers).toEqual([])
  expect(result.current.canUndo).toBe(false)
  expect(result.current.draft.name).toBe('Sunday')
})
test('starting over can be undone, name and all', () => {
  const { result } = open()
  act(() => result.current.change({ layers: [layer('tee')] }))
  act(() => result.current.keep({ name: 'Sunday' }))
  act(() => result.current.startOver())
  expect(result.current.draft).toEqual(start)
  expect(hasDraft(real, 'new')).toBe(false)
  act(() => result.current.undo())
  expect(result.current.draft).toMatchObject({ name: 'Sunday', layers: [layer('tee')] })
  expect(hasDraft(real, 'new')).toBe(true)
})
test('the demo never touches a draft of the real closet', () => {
  const first = open()
  act(() => first.result.current.change({ layers: [layer('tee')] }))
  first.unmount()
  const demo = open(memoryBackend())
  expect(demo.result.current.draft.layers).toEqual([])
  act(() => demo.result.current.change({ layers: [layer('other')] }))
  demo.unmount()
  expect(open().result.current.draft.layers[0].itemId).toBe('tee')
})
test('a draft that cannot be read is ignored', () => {
  localStorage.setItem('draft-new', '{"draft":{"layers":3},"start":{}}')
  expect(open().result.current.draft).toEqual(start)
  localStorage.setItem('draft-new', 'nonsense')
  expect(open().result.current.draft).toEqual(start)
})
test('logging out removes the drafts', () => {
  localStorage.setItem('draft-new', '{}')
  localStorage.setItem('other', 'stays')
  forgetDrafts(real)
  expect(Object.keys(localStorage)).toEqual(['other'])
})

test('what changed while saving is kept, and only what was sent is cleared', () => {
  const { result, unmount } = open()
  act(() => result.current.change({ layers: [layer('tee')] }))
  const sent = result.current.draft
  act(() => result.current.change({ layers: [layer('tee'), layer('jeans')] }))
  act(() => result.current.saved(sent, 'oompa'))
  expect(result.current.changed).toBe(true)
  unmount()
  expect(open().result.current.draft.layers).toHaveLength(2)
})
test('a save that ends after the screen was closed clears its own draft, never a newer or another one', () => {
  const first = open()
  act(() => first.result.current.change({ layers: [layer('tee')] }))
  const sent = first.result.current.draft
  first.unmount()
  const later = open()
  act(() => later.result.current.change({ layers: [layer('tee'), layer('jeans')] }))
  later.unmount()
  act(() => first.result.current.saved(sent, 'oompa'))
  expect(open().result.current.draft.layers).toHaveLength(2)

  localStorage.clear()
  const other = open(real, { ...start, id: 'other' })
  act(() => other.result.current.change({ layers: [layer('tee')] }))
  other.unmount()
  act(() => first.result.current.saved(sent, 'oompa')) // looks the same, but it is another outfit
  expect(hasDraft(real, 'new')).toBe(true)
  localStorage.clear()

  const same = open()
  act(() => same.result.current.change({ layers: [layer('tee')] }))
  same.unmount()
  act(() => first.result.current.saved(sent, 'oompa'))
  expect(hasDraft(real, 'new')).toBe(false)
})
test('a change that changes nothing is not an undo step', () => {
  const { result } = open()
  act(() => result.current.change({ layers: [] }))
  expect(result.current.canUndo).toBe(false)
})
test('taking the version of the other phone can be undone', () => {
  const { result } = open()
  act(() => result.current.change({ layers: [layer('tee')] }))
  act(() => result.current.take({ ...start, name: 'Theirs' }))
  expect(result.current.draft.name).toBe('Theirs')
  expect(result.current.changed).toBe(false)
  act(() => result.current.undo())
  expect(result.current.draft).toMatchObject({ name: '', layers: [layer('tee')] })
})

const outfit = (layers: Layer[], id = 'o'): OutfitDraft & { id: string } =>
  ({ id, owner: 'oompa', name: null, note: null, seasons: ['summer'], favorite: false, layers })
test('saving leaves out pieces that are gone for good, even if this phone did not know yet', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  await storeOutfit(backend, outfit([layer('gone'), layer('tee')]))
  expect((await backend.listOutfits())[0].layers.map((l) => l.itemId)).toEqual(['tee'])
  await expect(storeOutfit(backend, outfit([layer('gone')]))).rejects.toThrow(NothingLeftError)
})
test('saving an outfit that was deleted on the other phone brings it back', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  await storeOutfit(backend, outfit([layer('tee')]))
  await backend.updateOutfit('o', { deletedAt: '2026-12-01T00:00:00Z' })
  await storeOutfit(backend, { ...outfit([layer('tee', 9)]), name: 'Back' })
  expect(await backend.listOutfits()).toMatchObject([{ id: 'o', name: 'Back', deletedAt: null }])
})
test('trying again after a lost answer does not save the outfit twice', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  const flaky = { ...backend, saveOutfit: async (o: OutfitDraft) => { await backend.saveOutfit(o); throw new TypeError('Failed to fetch') } }
  await expect(storeOutfit(flaky, outfit([layer('tee')], 'new-one'))).rejects.toThrow()
  await storeOutfit(backend, outfit([layer('tee')], 'new-one'))
  expect(await backend.listOutfits()).toHaveLength(1)
})
test('a save based on an old copy stops and hands over what the other phone made', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' }), makeItem({ id: 'coat' })] })
  const base = outfit([layer('tee')])
  await storeOutfit(backend, base)
  await backend.saveOutfit({ ...base, name: 'Theirs', layers: [layer('tee'), layer('coat')] })
  const mine = outfit([layer('tee', 9)])
  const refused = await storeOutfit(backend, mine, base).catch((e) => e)
  expect(refused).toBeInstanceOf(ChangedError)
  expect(refused.theirs).toMatchObject({ name: 'Theirs', layers: [{}, {}] })
  await storeOutfit(backend, mine, refused.theirs) // keep mine
  expect(await backend.listOutfits()).toMatchObject([{ name: null, layers: [{ x: 9 }] }])
})
test('only real changes count: not rounding by the database, a piece that is gone, a heart, or this phone itself', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  const base = outfit([layer('tee', 351.23456789), layer('gone')])
  await backend.saveOutfit({ ...outfit([layer('tee', 351.2346)]), favorite: true })
  await storeOutfit(backend, outfit([layer('tee', 100)]), base)
  expect(await backend.listOutfits()).toMatchObject([{ favorite: true, layers: [{ x: 100 }] }])
  // The answer to that save got lost, so this phone still thinks the old copy is the last one.
  await storeOutfit(backend, outfit([layer('tee', 200)]), base)
  expect(await backend.listOutfits()).toMatchObject([{ layers: [{ x: 200 }] }])
})
test('a change by the other phone back to something this phone saved earlier is noticed', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  const first = outfit([layer('tee', 1)], 'back'), second = outfit([layer('tee', 2)], 'back')
  await storeOutfit(backend, first)
  await storeOutfit(backend, second, first)
  await backend.saveOutfit(first) // the other phone
  await expect(storeOutfit(backend, outfit([layer('tee', 3)], 'back'), second)).rejects.toThrow(ChangedError)
})
test('a save that ends after starting over does not tie the new outfit to the old one', () => {
  const { result } = open()
  act(() => result.current.change({ layers: [layer('tee')] }))
  const sent = result.current.draft, fresh = { ...start, id: 'fresh' }
  act(() => result.current.startOver(fresh))
  act(() => result.current.saved(sent, 'oompa'))
  expect(result.current).toMatchObject({ draft: fresh, start: fresh, savedFor: undefined, changed: false })
  act(() => result.current.undo())
  expect(result.current).toMatchObject({ draft: sent, start: sent, savedFor: 'oompa' })
})
test('a small edit never brings back an outfit that was deleted or is gone', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  const base = outfit([layer('tee', 1)], 'small')
  await expect(storeOutfit(backend, outfit([layer('tee', 2)], 'small'), base, { small: true })).rejects.toThrow(DeletedError)
  expect(await backend.listOutfits()).toEqual([])
  await storeOutfit(backend, base)
  const deletedAt = '2026-12-01T00:00:00Z'
  await backend.updateOutfit('small', { deletedAt })
  await expect(storeOutfit(backend, outfit([layer('tee', 2)], 'small'), base, { small: true })).rejects.toThrow(DeletedError)
  expect(await backend.listOutfits()).toMatchObject([{ deletedAt, layers: [{ x: 1 }] }])
})
test('two saves of one outfit arrive in the order they were made', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
  const save = backend.saveOutfit
  let release = () => {}
  const slow = { ...backend, saveOutfit: async (o: OutfitDraft) => { await new Promise<void>((go) => (release = go)); return save(o) } }
  const first = storeOutfit(slow, outfit([layer('tee', 1)], 'order'))
  const second = storeOutfit(backend, outfit([layer('tee', 2)], 'order'))
  await new Promise((r) => setTimeout(r, 20))
  release()
  await Promise.all([first, second])
  expect((await backend.listOutfits())[0].layers[0].x).toBe(2)
})
test('a save that never gets an answer gives up after 20 seconds, and does not hold up the next one', async () => {
  vi.useFakeTimers()
  try {
    const backend = memoryBackend({ items: [makeItem({ id: 'tee' })] })
    let late = (_: Awaited<ReturnType<Backend['listItems']>>) => {}
    const silent = { ...backend, listItems: () => new Promise<Awaited<ReturnType<Backend['listItems']>>>((go) => (late = go)) }
    const first = storeOutfit(silent, outfit([layer('tee', 1)], 'silent')).then(() => 'saved', () => 'failed')
    const second = storeOutfit(backend, outfit([layer('tee', 2)], 'silent')).then(() => 'saved', () => 'failed')
    await vi.advanceTimersByTimeAsync(19_000)
    expect(await backend.listOutfits()).toEqual([])
    await vi.advanceTimersByTimeAsync(2_000)
    expect([await first, await second]).toEqual(['failed', 'saved'])
    late(await backend.listItems()) // the answer comes after all, and must not undo the newer save
    await vi.advanceTimersByTimeAsync(100)
    expect((await backend.listOutfits())[0].layers[0].x).toBe(2)
  } finally {
    vi.useRealTimers()
  }
}, 2000)
