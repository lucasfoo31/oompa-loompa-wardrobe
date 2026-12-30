import { beforeEach, expect, test, vi } from 'vitest'
import type { Item } from '../domain/types'
import { makeItem } from '../test/makeItem'
import { type QueueDeps, createQueue } from './queue'

const photo = {
  imagePath: 'i', thumbPath: 't', originalPath: 'o', width: 10, height: 10,
  crop: { x: 0, y: 0, w: 10, h: 10 }, zip: null, adjust: null, fit: null, clean: false,
}
const incoming = (id: string) => makeItem({ id, status: 'incoming', type: null, color: null, imagePath: null, thumbPath: null })
let items: Map<string, Item>
let deps: QueueDeps
const taken = new Set<string>() // items somebody changed after the queue claimed them

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  items = new Map()
  taken.clear()
  deps = {
    listPending: async () => [...items.values()].filter((i) => i.status === 'incoming' || i.checkReason === 'waiting_label'),
    claim: vi.fn(async (id: string) => `claim-${id}`),
    release: vi.fn(async () => {}),
    discard: vi.fn(async () => {}),
    processUpload: vi.fn(async () => ({ photo, problem: null })),
    label: vi.fn(async () => ({ type: 'jacket' as const, color: 'blue' as const, sure: true })),
    updateItem: async (id, patch, claimId) => {
      if (taken.has(id) && claimId) return false
      items.set(id, { ...items.get(id)!, ...patch })
      return true
    },
    cleanUp: vi.fn(async () => {}),
    pause: vi.fn(async () => {}),
    measureOld: vi.fn(async () => {}),
  }
})
const add = (...list: Item[]) => list.forEach((i) => items.set(i.id, i))

test('a sure label goes straight to the closet', async () => {
  add(incoming('a'))
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'ready', type: 'jacket', color: 'blue', checkReason: null, imagePath: 'i' })
  expect(deps.cleanUp).toHaveBeenCalledWith('a')
})
test('an unsure label waits with the guess filled in', async () => {
  deps.label = async () => ({ type: 'top', color: 'grey', sure: false })
  add(incoming('a'))
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'unsure', type: 'top', color: 'grey' })
})
test('reaching the free limit parks items and stops asking', async () => {
  deps.label = vi.fn(async () => 'limit' as const)
  add(incoming('a'), incoming('b'))
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'waiting_label', imagePath: 'i' })
  expect(items.get('b')).toMatchObject({ status: 'check', checkReason: 'waiting_label', imagePath: 'i' })
  expect(deps.label).toHaveBeenCalledTimes(1)
})
test('a parked item is labeled later without redoing its photo', async () => {
  add(makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null, color: null }))
  await createQueue(deps)()
  expect(items.get('a')?.status).toBe('ready')
  expect(deps.processUpload).not.toHaveBeenCalled()
})
test('a photo with a problem is kept for checking and never sent for labeling', async () => {
  deps.processUpload = async () => ({ photo, problem: 'empty_cutout' })
  add(incoming('a'))
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'empty_cutout', imagePath: 'i' })
  expect(deps.label).not.toHaveBeenCalled()
})
test('skips an item the other phone has claimed', async () => {
  deps.claim = async (id) => (id === 'a' ? null : 'mine')
  add(incoming('a'), incoming('b'))
  await createQueue(deps)()
  expect(items.get('a')?.status).toBe('incoming')
  expect(items.get('b')?.status).toBe('ready')
})
test('one broken photo does not stop the rest, and its upload is kept', async () => {
  deps.processUpload = async (item) => {
    if (item.id === 'a') throw new Error('broken')
    return { photo, problem: null }
  }
  add(incoming('a'), incoming('b'))
  await createQueue(deps)()
  expect(items.get('a')?.status).toBe('incoming')
  expect(items.get('b')?.status).toBe('ready')
  expect(deps.cleanUp).not.toHaveBeenCalledWith('a')
})
test('two calls at once run once', async () => {
  add(incoming('a'))
  const run = createQueue(deps)
  await Promise.all([run(), run()])
  expect(deps.processUpload).toHaveBeenCalledTimes(1)
})
test('waits between labels but not before the first', async () => {
  add(incoming('a'), incoming('b'), incoming('c'))
  await createQueue(deps)()
  expect(deps.pause).toHaveBeenCalledTimes(2)
})
test('a label that arrives after someone chose one by hand is dropped', async () => {
  add(makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null, color: null }))
  deps.label = async () => {
    items.set('a', { ...items.get('a')!, type: 'hat', color: 'green', status: 'ready', checkReason: null })
    taken.add('a')
    return { type: 'jacket', color: 'blue', sure: true }
  }
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ type: 'hat', color: 'green' })
})
test('a phone that lost its claim keeps the upload and removes only its own new files', async () => {
  add(incoming('a'))
  taken.add('a')
  await createQueue(deps)()
  expect(deps.cleanUp).not.toHaveBeenCalled()
  expect(deps.discard).toHaveBeenCalledWith(photo)
  expect(deps.label).not.toHaveBeenCalled()
})
test('every claim is let go at the end, even when something failed', async () => {
  add(incoming('a'), incoming('b'))
  deps.processUpload = async (item) => {
    if (item.id === 'a') throw new Error('broken')
    return { photo, problem: null }
  }
  await createQueue(deps)()
  expect(deps.release).toHaveBeenCalledWith('a', 'claim-a')
  expect(deps.release).toHaveBeenCalledWith('b', 'claim-b')
})
test('one picture that cannot be labeled does not hold up the others', async () => {
  add(incoming('a'), incoming('b'))
  deps.label = async (item) => (item.id === 'a' ? 'unavailable' : { type: 'jacket', color: 'blue', sure: true })
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'waiting_label' })
  expect(items.get('b')?.status).toBe('ready')
})
test('three failures in a row mean labeling is down, so it stops asking', async () => {
  add(...['a', 'b', 'c', 'd', 'e'].map(incoming))
  deps.label = vi.fn(async () => 'unavailable' as const)
  await createQueue(deps)()
  expect(deps.label).toHaveBeenCalledTimes(3)
  expect(items.get('e')).toMatchObject({ status: 'check', imagePath: 'i' })
})
test('a photo that has failed three times goes to Check these', async () => {
  add({ ...incoming('new'), attempts: 0 }, { ...incoming('third'), attempts: 2 })
  deps.processUpload = async () => { throw new Error('broken') }
  await createQueue(deps)()
  expect(items.get('new')?.status).toBe('incoming')
  expect(items.get('third')).toMatchObject({ status: 'check', checkReason: 'failed' })
})
test.each<[string, () => void]>([
  ['labeling', () => { deps.label = async () => { throw new Error('connection lost') } }],
  ['saving the label', () => {
    const updateItem = deps.updateItem
    deps.updateItem = async (id, patch, claimId) => { if (patch.type) throw new Error('connection lost'); return updateItem(id, patch, claimId) }
  }],
  ['hearing that the photo was saved', () => {
    const updateItem = deps.updateItem
    deps.updateItem = async (id, patch, claimId) => { await updateItem(id, patch, claimId); if (patch.imagePath) throw new Error('connection lost'); return true }
  }],
])('losing the connection on the third try while %s keeps the finished photo waiting for its label', async (_when, break_) => {
  add({ ...incoming('a'), attempts: 2 })
  break_()
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'waiting_label', imagePath: 'i' })
})
test('a photo with a problem that was saved on the third try keeps saying what the problem is', async () => {
  add({ ...incoming('a'), attempts: 2 })
  deps.processUpload = async () => ({ photo, problem: 'empty_cutout' })
  const updateItem = deps.updateItem
  deps.updateItem = async (...args) => { await updateItem(...args); if (args[1].imagePath) throw new Error('connection lost'); return true }
  await createQueue(deps)()
  expect(items.get('a')).toMatchObject({ status: 'check', checkReason: 'empty_cutout', imagePath: 'i' })
})
test('photos from before are measured last, also when a new one is broken', async () => {
  add(incoming('a'), incoming('b'))
  deps.processUpload = async (item) => {
    if (item.id === 'a') throw new Error('broken')
    return { photo, problem: null }
  }
  deps.measureOld = vi.fn(async () => expect(items.get('b')?.status).toBe('ready'))
  await createQueue(deps)()
  expect(deps.measureOld).toHaveBeenCalledOnce()
})

test('without automatic labels a new item is ready for someone to choose, and nothing is waited for', async () => {
  delete deps.label
  add(incoming('a'), incoming('b'))
  await createQueue(deps)()
  for (const id of ['a', 'b']) expect(items.get(id)).toMatchObject({ status: 'check', checkReason: 'waiting_label', imagePath: 'i' })
  expect(deps.pause).not.toHaveBeenCalled()
})
