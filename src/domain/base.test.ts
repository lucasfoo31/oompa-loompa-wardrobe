import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import { goesOnBase, isBase, neckHole, onBase, piecesOf, underTee } from './base'
import { inPhoto, inside, onCanvas } from './fit'
import { CANVAS, layOut } from './placement'
import { LONG as LONG_SLEEVES, OUTWARD, SHORT } from '../test/sleeves'
import type { Fit, Item, ItemType, Layer } from './types'

/** Measured from the real cut-outs of a T-shirt and a long-sleeved shirt, whose sleeves lie against the body. */
const TEE: Fit = { v: 3, tilt: 0, neck: { x: 0.5, y: 0.026, width: 0.29, depth: 0.025, hood: 0 }, chest: 0.556, hem: { x: 0.506, y: 0.974, width: 0.564 }, sleeves: SHORT }
const LONG: Fit = { v: 3, tilt: 0, neck: { x: 0.502, y: 0.021, width: 0.35, depth: 0.032, hood: 0 }, chest: 0.799, hem: { x: 0.502, y: 0.979, width: 0.593 }, sleeves: LONG_SLEEVES }
const VEST: Fit = { ...TEE, chest: 0.89, hem: { x: 0.5, y: 0.98, width: 0.9 }, sleeves: null }
const zip = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.97 } }
const piece = (id: string, type: ItemType, width: number, height: number, fit: Fit | null, patch: Partial<Item> = {}) => makeItem({ id, type, width, height, fit, ...patch })
const tee = piece('tee', 'top', 740, 810, TEE), thermal = piece('thermal', 'top', 807, 850, LONG), vest = piece('vest', 'top', 558, 878, VEST)
const jeans = piece('jeans', 'bottom', 714, 1000, null), shoes = piece('shoes', 'shoes', 990, 670, null), watch = piece('watch', 'watch', 490, 880, null)
const jacket = piece('jacket', 'jacket', 1000, 900, { ...LONG, chest: 0.72 }, { zip })
const of = (layers: Layer[], id: string) => layers.find((l) => l.itemId === id)!
const body = (l: Layer, i: Item) => l.width * Math.min(i.fit!.chest, i.fit!.hem.width)
const neck = (l: Layer, i: Item) => onCanvas(i.fit!.neck.x, i.fit!.neck.y, l, i)
/** Whether something of a layer can be drawn at a point. */
const sees = (p: { x: number; y: number }, l: Layer, i: Item, layers: Layer[], items: Item[]) => piecesOf(l, layers, items).some(({ layer, seen }) => {
  const { u, v } = inPhoto(p, layer, i)
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 && (!seen || inside(seen, u, v))
})

test('a long-sleeved top can be worn under a T-shirt, and is told apart by its outline', () => {
  expect([thermal, tee, vest].map(isBase)).toEqual([true, false, false])
  expect([thermal, tee, vest].map(goesOnBase)).toEqual([false, true, false])
})
test('shirts that open, jumpers and clothes without measurements are never a layer under a T-shirt', () => {
  expect(isBase({ ...thermal, zip })).toBe(false)
  expect(isBase({ ...thermal, type: 'jumper' })).toBe(false)
  expect(isBase({ ...thermal, fit: null })).toBe(false)
  expect(goesOnBase({ ...tee, zip })).toBe(false)
  expect(goesOnBase({ ...tee, fit: { ...TEE, sleeves: undefined } })).toBe(false) // not looked at yet
})
test('the T-shirt lies over the thermal, whichever was chosen first, and nothing else changes place in the pile', () => {
  for (const items of [[tee, thermal, jeans, shoes, watch], [thermal, jeans, watch, tee, shoes]]) {
    const layers = layOut(items), [over, under] = [of(layers, 'tee'), of(layers, 'thermal')]
    expect(under.z).toBe(over.z - 1)
    expect(layers.map((l) => l.z).sort((a, b) => a - b)).toEqual(layers.map((_, i) => i))
    expect(Math.abs(neck(under, thermal).x - neck(over, tee).x)).toBeLessThan(4)
  }
})
test('its sleeves are as full as they are, and its cuffs come out below the hem of the T-shirt', () => {
  const boxy = tee, short = piece('tee', 'top', 860, 727, { ...TEE, sleeves: OUTWARD })
  for (const top of [boxy, short]) {
    const items = [top, thermal, jeans], layers = layOut(items), [over, under] = [of(layers, 'tee'), of(layers, 'thermal')]
    expect(body(under, thermal) / body(over, top)).toBeGreaterThan(1.1) // the body of the thermal is never seen, so it may be larger
    const hem = onCanvas(0.5, TEE.hem.y, over, top).y, all = piecesOf(under, layers, items)
    expect(all).toHaveLength(3)
    for (const [i, way] of (['left', 'right'] as const).entries()) {
      const cuff = LONG.sleeves![way].end, at = onCanvas(cuff.x, cuff.y, all[i].layer, thermal)
      expect((at.y - hem) / body(over, top)).toBeGreaterThan(0.12)
      expect((at.y - hem) / body(over, top)).toBeLessThan(0.28)
      expect(Math.abs(at.x - onCanvas(0.5, 0.5, over, top).x) / body(over, top)).toBeGreaterThan(0.6) // beside the body, not behind it
      expect(sees({ x: at.x, y: at.y - 6 }, under, thermal, layers, items)).toBe(true)
    }
  }
})
test('the thermal shows in the neck and below the short sleeves, but not above them, beside the body or below the hem', () => {
  const items = [tee, thermal, jeans], layers = layOut(items), [over, under] = [of(layers, 'tee'), of(layers, 'thermal')]
  const at = (u: number, v: number) => sees(onCanvas(u, v, over, tee), under, thermal, layers, items)
  expect(at(0.5, 0.01)).toBe(true)
  expect(at(0.1, 0.7)).toBe(true)
  expect(at(0.9, 0.7)).toBe(true)
  expect(at(0.25, 0.03)).toBe(false)
  expect(at(0.1, 0.2)).toBe(false) // above the short sleeve
  expect(at(0.95, 0.3)).toBe(false)
  expect(at(0.5, 1.03)).toBe(false)
  expect(piecesOf(over, layers, items)).toEqual([{ layer: over, seen: null }])
})
test('the T-shirt has a hole at its neck only while the thermal is in it', () => {
  const items = [tee, thermal, jeans], layers = layOut(items), hole = neckHole(of(layers, 'tee'), layers, items)!
  expect(hole.x).toBeCloseTo(TEE.neck.x)
  expect(hole.y).toBeCloseTo(TEE.neck.y)
  expect(hole.across).toBeLessThan(TEE.neck.width / 2)
  expect(neckHole(of(layers, 'thermal'), layers, items)).toBeNull()
  expect(neckHole(of(layOut([tee, jeans]), 'tee'), layOut([tee, jeans]), items)).toBeNull()
  for (const patch of [{ x: 100 }, { rotation: 40 }, { width: 150 }]) {
    const moved = layers.map((l) => (l.itemId === 'thermal' ? { ...l, ...patch } : l))
    expect(neckHole(of(moved, 'tee'), moved, items)).toBeNull()
    expect(piecesOf(of(moved, 'thermal'), moved, items)).toEqual([{ layer: of(moved, 'thermal'), seen: null }]) // drawn whole again
  }
})
test('under an open jacket only the collar of the thermal shows', () => {
  const items = [tee, thermal, jeans, jacket], layers = layOut(items), [over, under] = [of(layers, 'tee'), of(layers, 'thermal')]
  expect([...layers].sort((a, b) => a.z - b.z).map((l) => l.itemId)).toEqual(['jeans', 'thermal', 'tee', 'jacket'])
  const at = (u: number, v: number) => sees(onCanvas(u, v, over, tee), under, thermal, layers, items)
  expect(at(0.5, 0.01)).toBe(true)
  expect(at(0.06, 0.8)).toBe(false)
  expect(at(0.5, 1.03)).toBe(false)
  expect(piecesOf(under, layers, items)).toHaveLength(1)
  expect(piecesOf(over, layers, items)[0].seen).not.toBeNull()
})
test('a T-shirt that is turned takes the thermal with it', () => {
  const layers = [{ itemId: 'tee', x: 500, y: 500, width: 500, rotation: 20, z: 1, open: 0 }], under = underTee(layers[0], tee, thermal)
  expect(under.rotation).toBe(20)
  const [left, right] = piecesOf({ ...under, z: 0 }, [{ ...under, z: 0 }, layers[0]], [tee, thermal])
  expect(left.layer.rotation).toBeGreaterThan(20)
  expect(right.layer.rotation).toBeLessThan(20)
  const back = onBase({ ...under, z: 0 }, thermal, tee)
  for (const key of ['x', 'y', 'width', 'rotation'] as const) expect(back[key]).toBeCloseTo(layers[0][key], 0)
})
test('two T-shirts, or two thermals, still lie next to each other', () => {
  const second = { ...tee, id: 'second' }, other = { ...thermal, id: 'other' }
  for (const [a, b] of [[tee, second], [thermal, other]]) {
    const layers = layOut([a, b, jeans])
    expect(Math.abs(of(layers, a.id).x - of(layers, b.id).x)).toBeGreaterThan(80)
  }
})
test('the thermal stays inside the picture', () => {
  for (const items of [[tee, thermal], [tee, thermal, jeans, shoes, watch], [tee, thermal, jacket, jeans]]) {
    const l = of(layOut(items), 'thermal')
    expect(l.x - l.width / 2).toBeGreaterThan(0)
    expect(l.x + l.width / 2).toBeLessThan(CANVAS.w)
  }
})
test('of several thermals the T-shirt keeps the one that comes right before it, so laying out again changes nothing', () => {
  const other = { ...thermal, id: 'other' }
  const over = (items: Item[]) => { const layers = layOut(items), z = of(layers, 'tee').z; return layers.find((l) => l.z === z - 1)!.itemId }
  expect(over([other, thermal, tee])).toBe('thermal')
  expect(over([thermal, tee, other])).toBe('thermal')
  expect(over([tee, thermal, other])).toBe('thermal')
})

test('short sleeves that point outward are turned down at the shoulder, as they hang when worn, and ones that hang already stay', () => {
  const wide = piece('tee', 'top', 860, 727, { ...TEE, sleeves: OUTWARD }), items = [wide, thermal, jeans], layers = layOut(items), over = of(layers, 'tee')
  const [left, right, trunk] = piecesOf(over, layers, items)
  expect([left.isSleeve, right.isSleeve, trunk.isSleeve]).toEqual([true, true, undefined])
  expect(trunk.layer).toEqual(over)
  expect(left.layer.rotation).toBeLessThan(-15)
  expect(right.layer.rotation).toBeGreaterThan(15)
  for (const [way, sleeve] of [['left', left], ['right', right]] as const) {
    const { shoulder, tip } = OUTWARD[way], at = (p: { x: number; y: number }, l: Layer) => onCanvas(p.x, p.y, l, wide)
    expect(at(shoulder, sleeve.layer).x).toBeCloseTo(at(shoulder, over).x) // it stays sewn on
    expect(at(shoulder, sleeve.layer).y).toBeCloseTo(at(shoulder, over).y)
    expect(at(tip, sleeve.layer).y).toBeGreaterThan(at(tip, over).y + 0.1 * body(over, wide))
    expect(inside(trunk.seen!, tip.x + (way === 'left' ? 0.03 : -0.03), tip.y)).toBe(false) // and is not drawn twice
  }
  expect(inside(trunk.seen!, 0.5, 0.5)).toBe(true)
  expect(piecesOf(of(layOut([wide, jeans]), 'tee'), layOut([wide, jeans]), items)).toHaveLength(1) // alone it stays as it is in the photo
})
