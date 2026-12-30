import { describe, expect, it } from 'vitest'
import { makeItem } from '../test/makeItem'
import { tooOld } from './cache'
import { orderOf, type Figure, type WornItem } from './order'
import { BODY } from './shape'

const photo = new Blob(['x'])
const worn = (patch = {}, more: Partial<WornItem> = {}): WornItem => ({ item: makeItem(patch), image: photo, ...more })
const figure = (clothes: WornItem[], patch: Partial<Figure> = {}): Figure => ({ profile: 'loompa', clothes, ...patch })
const tee = worn({ imagePath: 'items/tee/1-image.webp' }), jeans = worn({ type: 'bottom', imagePath: 'items/jeans/1-image.webp' })

describe('an order for the dressing worker', () => {
  it('puts trousers on first and a jacket last', () => {
    const jacket = worn({ type: 'jacket' }), jumper = worn({ type: 'jumper' })
    expect(orderOf(figure([jacket, tee, jumper, jeans])).clothes.map((c) => c.type)).toEqual(['bottom', 'top', 'jumper', 'jacket'])
  })
  it('tells the worker how tight something is worn', () => {
    expect(orderOf(figure([worn({ cut: 'baggy' }), jeans])).clothes.map((c) => c.cut)).toEqual([null, 'baggy'])
  })
  it('has the same key for the same outfit, whichever way it was listed', () => {
    expect(orderOf(figure([tee, jeans])).key).toBe(orderOf(figure([jeans, tee])).key)
  })
  it('has another key for another photo, person, owner, color, zip, fit or layer underneath', () => {
    const base = figure([tee, jeans]), others = [
      figure([tee, jeans], { profile: 'oompa' }),
      figure([tee]),
      figure([worn({ imagePath: 'items/tee/2-image.webp' }), jeans]),
      figure([worn({ imagePath: 'items/tee/1-image.webp', owner: 'loompa' }), jeans]),
      figure([worn({ imagePath: 'items/tee/1-image.webp', color: 'black' }), jeans]),
      figure([worn({ imagePath: 'items/tee/1-image.webp' }, { open: 0.5 }), jeans]),
      figure([worn({ imagePath: 'items/tee/1-image.webp', cut: 'tight' }), jeans]),
    ]
    const keys = [base, ...others].map((f) => orderOf(f).key)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('has another key when the body or the owner of the clothes changes shape', () => {
    const before = orderOf(figure([tee])).key, waist = BODY.loompa.waist, chest = BODY.oompa.chest
    try {
      BODY.loompa.waist = 0.9
      const wearer = orderOf(figure([tee])).key
      BODY.loompa.waist = waist
      BODY.oompa.chest = 0.9
      expect(new Set([before, wearer, orderOf(figure([tee])).key]).size).toBe(3)
    } finally { BODY.loompa.waist = waist; BODY.oompa.chest = chest }
  })
  it('uses the body shapes it is given, for the wearer and for the owner of the clothes', () => {
    const shapes = { oompa: { ...BODY.oompa, height: 1.5, chest: 0.8 } }, plain = orderOf(figure([tee])), told = orderOf(figure([tee]), shapes)
    expect(told.shape).toBe(BODY.loompa)
    expect(told.clothes[0].owner).toBe(shapes.oompa)
    expect(orderOf(figure([tee], { profile: 'oompa' }), shapes).shape).toBe(shapes.oompa)
    expect(told.key).not.toBe(plain.key)
    // The order in which the numbers were written down does not matter.
    const turned = { oompa: Object.fromEntries(Object.entries(shapes.oompa).reverse()) as typeof BODY.oompa }
    expect(orderOf(figure([tee]), turned).key).toBe(told.key)
  })
  it('falls back to an average body while a person is still loading', () => {
    const o = orderOf(figure([tee], { profile: 'oompa' }), { oompa: undefined, loompa: undefined })
    expect(o.shape).toBe(BODY.oompa)
    expect(o.key).toBe(orderOf(figure([tee], { profile: 'oompa' })).key)
  })
  it('has another key for a clean picture', () => {
    expect(orderOf(figure([{ ...tee, clean: true }])).key).not.toBe(orderOf(figure([tee])).key)
    expect(orderOf(figure([{ ...tee, clean: true }])).clothes[0].shopPhoto).toBe(true)
  })
  it('can always tell two outfits apart, even without a file name', () => {
    const own = (patch = {}, more = {}) => orderOf(figure([worn({ imagePath: null, ...patch })], more)).same
    const all = [own(), own({}, { profile: 'oompa' }), own({ owner: 'loompa' }), own({ color: 'black' }), own({ type: 'jumper' }), own({ id: 'other' })]
    expect(new Set(all).size).toBe(all.length)
  })
  it('has no key when a photo has no file name, so nothing wrong is kept', () => {
    expect(orderOf(figure([worn({ imagePath: null })])).key).toBeNull()
  })
  it('leaves out things it does not dress', () => {
    expect(orderOf(figure([worn({ type: 'shoes' }), tee])).clothes).toHaveLength(1)
  })
})

describe('kept results', () => {
  it('drop the ones not used for longest', () => {
    const all = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, used: 100 - i }))
    expect(tooOld(all, 4).sort()).toEqual(['k4', 'k5'])
  })
})
