import { describe, expect, it, vi } from 'vitest'
import { makeItem } from '../test/makeItem'
import { orderOf } from './order'
import { HALVES, paint, whole } from './drawn'
import type { P2 } from './outline'
import { bare, dress } from './work'

// Stands in for any garment that measures well and then does not stay on.
const refuse = vi.hoisted(() => ({ type: '', cut: '' }))
vi.mock('./dress', async (real) => {
  const all = await real<typeof import('./dress')>()
  return { ...all, hang: (...given: Parameters<typeof all.hang>) => { if (given[0].type === refuse.type || given[0].cut === refuse.cut) throw new all.CannotDress('It slips.'); return all.hang(...given) } }
})

const order = orderOf({ profile: 'oompa', clothes: [{ item: makeItem(), image: new Blob([]) }] })

const photo = (half: P2[]) => {
  const d = paint(whole(half)), data = new Uint8ClampedArray(d.width * d.height * 4)
  for (let i = 0; i < d.mask.length; i++) if (d.mask[i]) data.set([90, 90, 90, 255], i * 4)
  return { front: { data, width: d.width, height: d.height } }
}
describe('layers', () => {
  const outfit = orderOf({ profile: 'loompa', clothes: [{ item: makeItem({ id: 'tee', owner: 'loompa' }), image: new Blob([]) }, { item: makeItem({ id: 'jumper', type: 'jumper', owner: 'loompa' }), image: new Blob([]) }] })
  const reach = (p: Float32Array) => { let far = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 1] > 1.1) far = Math.max(far, Math.abs(p[i])); return far }
  it('hides the sleeves of a tee under a jumper, but not when the jumper turns out not to fit', () => {
    const from = bare(outfit), tee = photo(HALVES.tee), both = dress(outfit, from, [tee, photo(HALVES.longSleeve)]).figure
    const missing = dress(outfit, from, [tee, null])
    refuse.type = 'jumper'
    const alone = dress(outfit, from, [tee, photo(HALVES.longSleeve)])
    refuse.type = ''
    expect(both.garments).toHaveLength(2)
    expect(missing.figure.skipped).toEqual(['jumper'])
    const sleeves = reach(missing.figure.garments[0].position)
    expect(reach(both.garments[0].position)).toBeLessThan(sleeves - 0.02)
    expect(reach(alone.figure.garments[0].position)).toBeCloseTo(sleeves, 2)
    expect(alone).toMatchObject({ sure: true, figure: { skipped: ['jumper'], garments: { length: 1 } } })
  }, 60000)
})

it('shows a baggy top in its normal width on someone it would slip off, instead of not at all', () => {
  const his = orderOf({ profile: 'oompa', clothes: [{ item: makeItem({ id: 'his', type: 'jumper', owner: 'loompa', cut: 'baggy' }), image: new Blob([]) }] })
  refuse.cut = 'baggy'
  const { skipped, garments } = dress(his, bare(his), [photo(HALVES.longSleeve)]).figure
  refuse.cut = ''
  expect([skipped, garments.length]).toEqual([[], 1])
}, 60000)

describe('the work of dressing', () => {
  it('makes a bare mannequin that can be kept on the phone and used again', () => {
    const kept = structuredClone(bare(order)), blank = { data: new Uint8ClampedArray(40 * 40 * 4), width: 40, height: 40 }
    const before = kept.body.solid.data.slice(), { figure, sure } = dress(order, kept, [{ front: blank }])
    expect(figure.mannequin.shoes).toHaveLength(2)
    expect(sure).toBe(true)
    expect(figure.skipped).toEqual(['item']) // an empty photo is left out, the person still shows
    expect(kept.body.solid.data).toEqual(before)
    expect(() => structuredClone(figure)).not.toThrow()
  }, 20000)
})
