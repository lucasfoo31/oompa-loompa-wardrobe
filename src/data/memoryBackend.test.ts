import { expect, test, vi } from 'vitest'
import { makeItem } from '../test/makeItem'
import type { Layer, Outfit, Photo } from '../domain/types'
import type { OutfitDraft } from './backend'
import { memoryBackend } from './memoryBackend'

const three = () => memoryBackend({ items: ['mine', 'shop1', 'shop2'].map((id) => makeItem({ id, imagePath: id })) })
const photos = async (b: ReturnType<typeof three>) => {
  const item = (await b.listItems()).find((i) => i.id === 'mine')!
  return [item.imagePath, item.altPhoto?.imagePath]
}

test('replacing the photo again keeps my own photo', async () => {
  const b = three()
  await b.replacePhoto('mine', 'shop1', 'main')
  await b.replacePhoto('mine', 'shop2', 'main')
  expect(await photos(b)).toEqual(['shop2', 'mine'])
  await b.switchPhoto('mine')
  expect(await photos(b)).toEqual(['mine', 'shop2'])
})
test('replacing after switching back still keeps my own photo', async () => {
  const b = three()
  await b.replacePhoto('mine', 'shop1', 'main')
  await b.switchPhoto('mine')
  await b.replacePhoto('mine', 'shop2', 'main')
  expect(await photos(b)).toEqual(['shop2', 'mine'])
})
test('what was measured on a photo goes along with it when photos are switched', async () => {
  const fit = { v: 1, tilt: 5, neck: { x: 0.5, y: 0, width: 0.3, depth: 0, hood: 0 }, chest: 0.5, hem: { x: 0.5, y: 1, width: 0.5 } }
  const b = memoryBackend({ items: [makeItem({ id: 'mine', imagePath: 'mine', fit }), makeItem({ id: 'shop', imagePath: 'shop' })] })
  const shown = async () => (await b.listItems())[0]
  await b.replacePhoto('mine', 'shop', 'main')
  expect(await shown()).toMatchObject({ fit: null, altPhoto: { fit } })
  await b.switchPhoto('mine')
  expect(await shown()).toMatchObject({ fit, altPhoto: { fit: null } })
})
test('the mark of a perfect picture stays with its own photo', async () => {
  const b = memoryBackend({ items: [makeItem({ id: 'mine', imagePath: 'mine' }), makeItem({ id: 'ironed', imagePath: 'ironed', clean: true })] })
  const shown = async () => (await b.listItems())[0]
  await b.replacePhoto('mine', 'ironed', 'main')
  expect(await shown()).toMatchObject({ clean: true, altPhoto: { clean: false } })
  await b.switchPhoto('mine')
  expect(await shown()).toMatchObject({ clean: false, altPhoto: { clean: true } })
})
test('both people are always there, without a body until someone gives one', async () => {
  expect(await memoryBackend().listProfiles()).toEqual([{ id: 'oompa', shape: null }, { id: 'loompa', shape: null }])
})
test('a photo that belongs to an item in an outfit cannot be used up', async () => {
  const layers = [{ itemId: 'shop1', x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }]
  const b = memoryBackend({ items: ['mine', 'shop1'].map((id) => makeItem({ id })),
    outfits: [{ id: 'o', owner: 'oompa', name: null, note: null, seasons: ['spring'], favorite: false, layers, createdAt: '', deletedAt: null }] })
  await expect(b.replacePhoto('mine', 'shop1', 'main')).rejects.toThrow(/outfit/)
  await expect(b.replacePhoto('mine', 'mine', 'main')).rejects.toThrow()
})
test('a change made with a claim is refused once someone else has changed the item', async () => {
  const b = memoryBackend({ items: [makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null })] })
  const claimId = (await b.claimItem('a'))!
  expect(await b.claimItem('a')).toBeNull()
  expect(await b.updateItem('a', { color: 'red' }, { claimId })).toBe(true)
  await b.updateItem('a', { type: 'hat' })
  expect(await b.updateItem('a', { type: 'jacket' }, { claimId })).toBe(false)
  expect((await b.listItems())[0].type).toBe('hat')
})
test('a released item can be claimed again, but not by letting go of someone else\'s claim', async () => {
  const b = memoryBackend({ items: [makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label' })] })
  const claimId = (await b.claimItem('a'))!
  await b.releaseItem('a', 'other')
  expect(await b.claimItem('a')).toBeNull()
  await b.releaseItem('a', claimId)
  expect(await b.claimItem('a')).not.toBeNull()
})
test('a photo edit is refused when the photo has been swapped meanwhile', async () => {
  const b = three()
  await b.replacePhoto('mine', 'shop1', 'main')
  expect(await b.updateItem('mine', { imagePath: 'edited' }, { imagePath: 'mine' })).toBe(false)
  expect(await photos(b)).toEqual(['shop1', 'mine'])
})

const layer = (itemId: string, patch: Partial<Layer> = {}): Layer => ({ itemId, x: 500, y: 360, width: 480, rotation: 0, z: 0, open: 0, ...patch })
const draft = (patch: Partial<OutfitDraft> = {}): OutfitDraft =>
  ({ owner: 'oompa', name: null, note: null, seasons: ['spring'], favorite: false, layers: [layer('mine')], ...patch })
const saved: Outfit = { ...draft(), id: 'o', name: 'Sunday', seasons: ['spring'], createdAt: '2026-01-01T00:00:00Z', deletedAt: null } as Outfit
const withOutfit = () => memoryBackend({ items: ['mine', 'other'].map((id) => makeItem({ id })), outfits: [saved] })

test('saving a new outfit gives it an id and a date, and it shows in the list', async () => {
  const b = three()
  const id = await b.saveOutfit(draft({ name: 'Beach', seasons: ['summer', 'spring'] }))
  const [outfit] = await b.listOutfits()
  expect(outfit).toMatchObject({ id, name: 'Beach', seasons: ['summer', 'spring'], layers: [layer('mine')], deletedAt: null })
  expect(Date.parse(outfit.createdAt)).toBeGreaterThan(0)
})
test('saving an outfit again replaces all its layers and keeps its date', async () => {
  const b = withOutfit()
  expect(await b.saveOutfit(draft({ id: 'o', name: 'Monday', layers: [layer('other', { open: 0.5 })] }))).toBe('o')
  expect(await b.listOutfits()).toEqual([{ ...saved, name: 'Monday', layers: [layer('other', { open: 0.5 })] }])
  expect(await b.listItems()).toHaveLength(2)
})
test('an outfit without a season is refused and nothing is saved', async () => {
  const b = withOutfit()
  await expect(b.saveOutfit(draft({ id: 'o', seasons: [] }))).rejects.toThrow('Choose at least one season.')
  expect(await b.listOutfits()).toEqual([saved])
})
test('like the database, an outfit cannot hold an item twice or one that is gone for good', async () => {
  const b = withOutfit()
  await expect(b.saveOutfit(draft({ layers: [layer('mine'), layer('mine', { z: 1 })] }))).rejects.toThrow()
  await expect(b.saveOutfit(draft({ layers: [layer('gone')] }))).rejects.toThrow()
  expect(await b.listOutfits()).toEqual([saved])
})
test('an outfit can be made a favorite, deleted and restored without touching the rest', async () => {
  const b = withOutfit()
  await b.updateOutfit('o', { favorite: true })
  await b.updateOutfit('o', { deletedAt: '2026-12-27T10:00:00Z' })
  expect(await b.listOutfits()).toEqual([{ ...saved, favorite: true, deletedAt: '2026-12-27T10:00:00Z' }])
  await b.updateOutfit('o', { deletedAt: null })
  expect(await b.listOutfits()).toEqual([{ ...saved, favorite: true }])
  await expect(b.updateOutfit('nope', { favorite: true })).rejects.toThrow('Outfit not found')
})
test('the outfits a closet started with are never changed, and later edits to a saved draft do not leak in', async () => {
  const before = structuredClone(saved)
  const b = withOutfit()
  const mine = draft({ id: 'o', layers: [layer('other')] })
  await b.saveOutfit(mine)
  mine.layers[0].x = 1
  ;(await b.listOutfits())[0].layers[0].x = 2
  expect((await b.listOutfits())[0].layers[0].x).toBe(500)
  expect(saved).toEqual(before)
})
test('an item in a newly saved outfit cannot be used up as a photo', async () => {
  const b = three()
  await b.saveOutfit(draft({ layers: [layer('shop1')] }))
  await expect(b.replacePhoto('mine', 'shop1', 'main')).rejects.toThrow(/outfit/)
})
test('like the database, an outfit refuses a layer order that is not a whole number and a zip outside 0 to 1', async () => {
  const b = withOutfit()
  for (const wrong of [{ z: 1.5 }, { z: NaN }, { open: -0.1 }, { open: 1.1 }, { open: NaN }])
    await expect(b.saveOutfit(draft({ id: 'o', layers: [layer('mine', wrong)] }))).rejects.toThrow()
  expect(await b.listOutfits()).toEqual([saved])
  await b.saveOutfit(draft({ layers: [layer('mine', { z: -2, open: 1 })] }))
})
test('saving over an outfit that was deleted on the other phone works, and it stays deleted', async () => {
  const b = withOutfit()
  await b.updateOutfit('o', { deletedAt: '2026-12-27T10:00:00Z' })
  expect(await b.saveOutfit(draft({ id: 'o', name: 'Monday' }))).toBe('o')
  expect(await b.listOutfits()).toEqual([{ ...saved, name: 'Monday', deletedAt: '2026-12-27T10:00:00Z' }])
})

test.each([[0, 'my-cutout', 'my-whole-photo'], [1, 'my-whole-photo', 'my-cutout'], [2, 'my-cutout', 'my-whole-photo']])(
  'with two photos of my own, after %i switches a shop photo keeps the one in use', async (switches, inUse, other) => {
    const altPhoto: Photo = { imagePath: 'my-whole-photo', thumbPath: 't', originalPath: 'o', width: 1, height: 1, crop: { x: 0, y: 0, w: 1, h: 1 }, zip: null, adjust: null, fit: null, clean: false }
    const b = memoryBackend({ items: [makeItem({ id: 'mine', imagePath: 'my-cutout', altPhoto, altIsOwn: true }),
      ...['shop1', 'shop2'].map((id) => makeItem({ id, imagePath: id }))] })
    const state = async () => {
      const i = (await b.listItems()).find((one) => one.id === 'mine')!
      return [i.imagePath, i.altPhoto?.imagePath, i.photoIsShop, i.altIsOwn]
    }
    for (let i = 0; i < switches; i++) await b.switchPhoto('mine')
    expect(await state()).toEqual([inUse, other, false, true])
    await b.replacePhoto('mine', 'shop1', 'main')
    expect(await state()).toEqual(['shop1', inUse, true, false])
    await b.replacePhoto('mine', 'shop2', 'main')
    await b.switchPhoto('mine')
    expect(await state()).toEqual([inUse, 'shop2', false, false])
  })

test('like the database, saving an outfit updates its days from today on, but not the past', async () => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 12) })
  const day = (id: string, date: string, outfitId: string | null = 'o') => ({ id, owner: 'oompa' as const, date, outfitId, itemIds: ['old'] })
  const backend = memoryBackend({ items: [makeItem({ id: 'a' }), makeItem({ id: 'b' })], calendar: [day('past', '2026-12-31'), day('today', '2027-01-01'), day('next', '2027-01-02'), day('other', '2027-01-02', null)] })
  const layer = { x: 0, y: 0, width: 1, rotation: 0, open: 0 }
  await backend.saveOutfit({ id: 'o', owner: 'oompa', name: null, note: null, seasons: ['summer'], favorite: false, layers: [{ ...layer, itemId: 'a', z: 1 }, { ...layer, itemId: 'b', z: 0 }] })
  expect(Object.fromEntries((await backend.listCalendar()).map((e) => [e.id, e.itemIds]))).toEqual({ past: ['old'], today: ['b', 'a'], next: ['b', 'a'], other: ['old'] })
  vi.useRealTimers()
})
test('a day is added once, however often it is sent, and can be taken off', async () => {
  const backend = memoryBackend()
  const entry = { id: 'e', owner: 'loompa' as const, date: '2027-01-01', outfitId: null, itemIds: ['a'] }
  await backend.addEntry(entry)
  await backend.addEntry(entry)
  expect(await backend.listCalendar()).toEqual([entry])
  await expect(backend.addEntry({ ...entry, id: 'x', outfitId: 'gone' })).rejects.toThrow()
  await backend.removeEntry('e')
  await backend.removeEntry('e')
  expect(await backend.listCalendar()).toEqual([])
})
test('clothes on a day cannot be used up as a photo', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'a' }), makeItem({ id: 'b' })], calendar: [{ id: 'e', owner: 'oompa', date: '2026-12-01', outfitId: null, itemIds: ['b'] }] })
  await expect(backend.replacePhoto('a', 'b', 'main')).rejects.toThrow(/used in an outfit/)
})
test('a try-on belongs to one person and one outfit, and saving the outfit again keeps it', async () => {
  const backend = memoryBackend({ items: [makeItem({ id: 'a' })] })
  const draft = { id: 'o', owner: 'oompa' as const, name: null, note: null, seasons: ['summer' as const], favorite: false, layers: [{ itemId: 'a', x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }] }
  await backend.saveOutfit(draft)
  await backend.saveTryOn('o', 'oompa', 'one')
  await backend.saveTryOn('o', 'loompa', 'two')
  await backend.saveTryOn('o', 'oompa', 'three')
  await backend.saveOutfit(draft)
  expect((await backend.listOutfits())[0].tryOns).toEqual([{ profile: 'loompa', resultPath: 'two' }, { profile: 'oompa', resultPath: 'three' }])
  await backend.saveTryOn('o', 'loompa', null)
  expect((await backend.listOutfits())[0].tryOns).toEqual([{ profile: 'oompa', resultPath: 'three' }])
  await expect(backend.saveTryOn('gone', 'oompa', 'x')).rejects.toThrow()
})
