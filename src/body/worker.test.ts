// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeItem } from '../test/makeItem'
import { HALVES, paint, whole } from './drawn'
import { FakeStorage, fakePictures, photoBlob } from './fakePhone'
import { type Order, type WornItem, orderOf } from './order'
import type { Dressed } from './parts'
import type { Answer } from './worker'

function garment(half = HALVES.tee) {
  const d = paint(whole(half)), data = new Uint8ClampedArray(d.width * d.height * 4)
  for (let i = 0; i < d.mask.length; i++) if (d.mask[i]) data.set([40, 140, 60, 255], i * 4)
  return photoBlob({ data, width: d.width, height: d.height })
}
const worn = (id: string, image: Blob, patch = {}): WornItem => ({ item: makeItem({ id, imagePath: `${id}.webp`, ...patch }), image })
const tee = () => worn('tee', garment()), broken = () => new Blob(['not a picture'])

let phone: FakeStorage, answers: Answer[], ask: (orders: Order[], more?: { bareOnly?: boolean }) => Promise<Answer>
/** Starts a new worker, as after opening the app again. Saved things stay on the phone. */
async function start() {
  vi.resetModules()
  answers = []
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('postMessage', (a: Answer) => answers.push(a))
  await import('./worker')
  let id = 0
  ask = async (orders, more = {}) => { await (globalThis as unknown as { onmessage: (e: unknown) => Promise<void> }).onmessage({ data: { id: ++id, orders, ...more } }); return answers.at(-1)! }
}
const people = (a: Answer) => { if ('failed' in a) throw new Error(a.failed); return a.figures as Dressed[] }

beforeEach(async () => {
  phone = new FakeStorage()
  vi.stubGlobal('indexedDB', phone)
  for (const [k, v] of Object.entries(fakePictures())) vi.stubGlobal(k, v)
  await start()
})
afterEach(() => vi.unstubAllGlobals())

describe('the dressing worker with real saving', () => {
  it('saves a figure and shows it again without the photo', async () => {
    const first = people(await ask([orderOf({ profile: 'oompa', clothes: [tee()] })]))[0]
    expect(first.garments).toHaveLength(1)
    expect([phone.rows('figures').size, phone.rows('bodies').size]).toEqual([1, 1])
    await start()
    const again = people(await ask([orderOf({ profile: 'oompa', clothes: [worn('tee', broken())] })]))[0]
    expect(again.garments[0].position).toEqual(first.garments[0].position)
    expect(again.garments[0].sheets[0].width).toBe(first.garments[0].sheets[0].width)
  }, 60000)

  it('keeps nothing, not even a body, for clothes without a name, as in the demo closet', async () => {
    expect(people(await ask([orderOf({ profile: 'oompa', clothes: [worn('tee', garment(), { imagePath: null })] })]))[0].garments).toHaveLength(1)
    expect([phone.rows('figures')?.size ?? 0, phone.rows('bodies')?.size ?? 0]).toEqual([0, 0])
  }, 60000)

  it('throws away a damaged saved figure and a damaged body, and dresses again', async () => {
    const order = orderOf({ profile: 'oompa', clothes: [tee()] })
    await ask([order])
    for (const damage of [{ garments: [{ sheets: [broken(), broken()] }] }, { mannequin: 3 }, 'x']) {
      phone.rows('figures').set(order.key!, damage)
      phone.rows('bodies').set(order.bareKey, { body: {} })
      await start()
      expect(people(await ask([order]))[0].garments).toHaveLength(1)
      expect((phone.rows('figures').get(order.key!) as Dressed).garments[0].position.length).toBeGreaterThan(1000)
      expect(phone.rows('bodies').get(order.bareKey)).toHaveProperty('plain')
    }
  }, 90000)

  it('leaves out a photo it cannot read, dresses the rest, and does not save that', async () => {
    const jeans = worn('jeans', broken(), { type: 'bottom' }), order = orderOf({ profile: 'oompa', clothes: [tee(), jeans] })
    const [figure] = people(await ask([order]))
    expect(figure.skipped).toEqual(['jeans'])
    expect(figure.garments).toHaveLength(1)
    expect(phone.rows('figures').size).toBe(0)
    // Next time the photo is fine, and so is the outfit.
    const mended = people(await ask([orderOf({ profile: 'oompa', clothes: [tee(), { ...jeans, image: garment(HALVES.trousers) }] })]))[0]
    expect(mended.skipped).toEqual([])
    expect(phone.rows('figures').size).toBe(1)
  }, 60000)

  it('dresses without saved results when the storage does not open', async () => {
    phone.stuck = true
    const began = Date.now()
    expect(people(await ask([orderOf({ profile: 'oompa', clothes: [tee()] })]))[0].garments).toHaveLength(1)
    expect(Date.now() - began).toBeLessThan(15000)
  }, 60000)

  it('saves the bare body before it starts dressing, so a slow phone gets further on every try', async () => {
    // The worker is stopped while it dresses: it reads the photo last thing before that.
    const read = globalThis.createImageBitmap
    vi.stubGlobal('createImageBitmap', () => new Promise(() => {}))
    void ask([orderOf({ profile: 'oompa', clothes: [tee()] })])
    await vi.waitFor(() => expect(phone.rows('bodies').size).toBe(1), { timeout: 20000 })
    vi.stubGlobal('createImageBitmap', read)
  }, 60000)

  it('can make the bare body ahead of time', async () => {
    const order = orderOf({ profile: 'oompa', clothes: [] })
    await ask([order], { bareOnly: true })
    expect([phone.rows('bodies').size, phone.rows('figures').size]).toEqual([1, 0])
  }, 60000)

  it('forgets everything, and a worker that is still busy cannot save again', async () => {
    await ask([orderOf({ profile: 'oompa', clothes: [tee()] })])
    const { forgetFigures } = await import('./ready')
    expect(await forgetFigures()).toBe(true)
    expect(phone.data).toBeNull()
    await ask([orderOf({ profile: 'oompa', clothes: [tee()] })])
    expect(phone.rows('figures').size + phone.rows('bodies').size).toBe(0)
  }, 60000)
})
