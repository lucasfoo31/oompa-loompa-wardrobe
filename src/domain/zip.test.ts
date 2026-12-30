import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import type { Fit, ItemType, Layer, Zip } from './types'
import { backLayerZ, canZip, drawOrder, normalizeZip, openFromDrag, sliderAt, zipGap } from './zip'

const full: Zip = { top: { x: 0.45, y: 0.02 }, bottom: { x: 0.5, y: 0.95 } }
const half: Zip = { top: { x: 0.5, y: 0.02 }, bottom: { x: 0.5, y: 0.4 } }
const heights = Array.from({ length: 101 }, (_, i) => i / 100)
const gaps = (z: Zip, open: number) => heights.map((y) => zipGap(z, open, y))

test('a closed zip has no opening anywhere', () => {
  expect(Math.max(...gaps(full, 0))).toBe(0)
  expect(Math.max(...gaps(half, 0))).toBe(0)
})
test('partly open, it is shut below the slider and gets wider towards the chest', () => {
  const slider = sliderAt(full, 0.45).y
  expect(slider).toBeCloseTo(0.485, 2)
  heights.forEach((y, i) => (y >= slider ? expect(gaps(full, 0.45)[i]).toBe(0) : expect(gaps(full, 0.45)[i]).toBeGreaterThan(0)))
  const widest = heights[gaps(full, 0.45).indexOf(Math.max(...gaps(full, 0.45)))]
  expect(widest).toBeLessThan(0.25)
  expect(zipGap(full, 0.45, 0.4)).toBeLessThan(zipGap(full, 0.45, 0.3))
})
test('only the last part of the slider opens the hem', () => {
  expect(zipGap(full, 0.9, 1)).toBe(0)
  expect(zipGap(full, 0.95, 1)).toBeGreaterThan(0)
  expect(zipGap(full, 1, 1)).toBeGreaterThan(zipGap(full, 0.95, 1))
})
const fitOf = (chest: number, neckY = 0.02): Fit => ({ v: 1, tilt: 0, neck: { x: 0.5, y: neckY, width: 0.2, depth: 0, hood: neckY > 0.2 ? 0.2 : 0 }, chest, hem: { x: 0.5, y: 0.97, width: chest } })
test('fully undone, about a third of the body shows, held at the collar and falling a little wider apart towards the hem', () => {
  for (const chest of [0.45, 0.6, 0.9]) {
    const shown = heights.map((y) => 2 * zipGap({ ...full, top: { x: 0.5, y: 0.02 } }, 1, y, fitOf(chest)))
    const [collar, breast, waist, hem] = [shown[2], shown[35], shown[65], shown[95]]
    expect(breast / chest).toBeGreaterThan(0.28)
    expect(hem / chest).toBeLessThan(0.42)
    expect(collar).toBeLessThan(breast * 0.8)
    expect(hem).toBeGreaterThan(breast * 1.1)
    expect(hem).toBeLessThan(breast * 1.35)
    expect(waist).toBeGreaterThanOrEqual(breast * 0.97)
    expect(Math.abs(waist - (breast + hem) / 2)).toBeGreaterThan(0.004) // a curve, not a straight cut
  }
})
test('a hood above the zip stays in one piece, but a collar opens along', () => {
  const hooded: Zip = { top: { x: 0.5, y: 0.25 }, bottom: { x: 0.5, y: 0.97 } }
  expect(zipGap(hooded, 1, 0.23, fitOf(0.6, 0.25))).toBeGreaterThan(0.03)
  expect(zipGap(hooded, 1, 0.05, fitOf(0.6, 0.25))).toBe(0)
  expect(zipGap(hooded, 1, 0.01, fitOf(0.6, 0.03))).toBeGreaterThan(0.03) // a zip that starts low on a plain collar
})
test('a V-neck cardigan opens from the shoulders down in one line, without a pinch where the zip starts', () => {
  const deep: Zip = { top: { x: 0.5, y: 0.36 }, bottom: { x: 0.5, y: 0.97 } }, fit = { ...fitOf(0.6), neck: { x: 0.5, y: 0.03, width: 0.22, depth: 0.3, hood: 0 } }
  const edge = (y: number) => zipGap(deep, 1, y, fit) + Math.max(0, 0.11 * (1 - (y - 0.03) / 0.33)) // the V itself is already apart
  const at = [0.04, 0.12, 0.2, 0.28, 0.36, 0.5, 0.7, 0.9].map(edge)
  for (const gap of at) expect(gap).toBeGreaterThan(0.085)
  expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.085)
  expect(zipGap(deep, 1, 0.1, fit)).toBeLessThan(zipGap(deep, 1, 0.36, fit))
})
test('a half-zip never opens below its end', () => {
  for (const open of [0.5, 0.9, 1]) for (const y of heights.filter((y) => y >= half.bottom.y)) expect(zipGap(half, open, y)).toBe(0)
  expect(zipGap(half, 1, 0.1)).toBeGreaterThan(0)
})
test('opening further never closes any part, and it stays within a quarter of the photo', () => {
  for (const zip of [full, half]) {
    heights.forEach((open, i) => {
      if (!i) return
      const before = gaps(zip, heights[i - 1])
      gaps(zip, open).forEach((gap, j) => {
        expect(gap).toBeGreaterThanOrEqual(before[j] - 1e-9)
        expect(gap).toBeLessThanOrEqual(0.25)
      })
    })
  }
})
test('a zip near one side does not push that side out of the photo', () => {
  const side: Zip = { top: { x: 0.1, y: 0 }, bottom: { x: 0.95, y: 1 } }
  for (const y of heights) {
    const middle = 0.1 + 0.85 * y
    expect(zipGap(side, 1, y)).toBeLessThan(Math.min(middle, 1 - middle))
  }
})
test('points marked upside down, outside the photo or on the same spot still make a zip', () => {
  expect(normalizeZip({ top: full.bottom, bottom: full.top })).toEqual(full)
  expect(normalizeZip({ top: { x: -1, y: -0.2 }, bottom: { x: 2, y: 3 } })).toEqual({ top: { x: 0, y: 0 }, bottom: { x: 1, y: 1 } })
  for (const y of [0, 0.5, 1]) {
    const z = normalizeZip({ top: { x: 0.5, y }, bottom: { x: 0.5, y } })
    expect(z.bottom.y).toBeGreaterThan(z.top.y)
    expect(z.top.y).toBeGreaterThanOrEqual(0)
    expect(z.bottom.y).toBeLessThanOrEqual(1)
    expect(zipGap({ top: { x: 0.5, y }, bottom: { x: 0.5, y } }, 1, y)).not.toBeNaN()
  }
  expect(zipGap({ top: full.bottom, bottom: full.top }, 0.6, 0.1)).toBe(zipGap(full, 0.6, 0.1))
})
test('the slider follows the finger, and pulling past the end opens the hem', () => {
  for (const open of [0, 0.3, 0.6, 0.9]) expect(openFromDrag(full, sliderAt(full, open).y)).toBeCloseTo(open)
  expect(openFromDrag(full, -1)).toBe(0)
  expect(openFromDrag(full, 1.2)).toBe(1)
  expect(sliderAt(full, 0.45).x).toBeCloseTo(0.475)
})

const layer = (itemId: string, z: number): Layer => ({ itemId, x: 0, y: 0, width: 1, rotation: 0, z, open: 0.5 })
const item = (id: string, type: ItemType | null, zip: Zip | null = null) => makeItem({ id, type, zip })
const closet = [item('jeans', 'bottom'), item('tee', 'top'), item('hoodie', 'jumper', half), item('coat', 'jacket', full), item('bag', 'bag')]

test('the inside of a jacket goes just below the lowest clothes under it, but not below a bag', () => {
  const layers = [layer('bag', 0), layer('jeans', 1), layer('tee', 2), layer('coat', 3)]
  const z = backLayerZ(layers[3], layers, closet)
  expect(z).toBeLessThan(1)
  expect(z).toBeGreaterThan(0)
})
test('with nothing under it, the inside goes just below the jacket itself', () => {
  const layers = [layer('coat', 3), layer('tee', 5)]
  const z = backLayerZ(layers[0], layers, closet)
  expect(z).toBeLessThan(3)
  expect(z).toBeGreaterThan(2)
})
test('everything is drawn from back to front, with the outer jacket\'s inside behind the inner one\'s', () => {
  const layers = [layer('coat', 8), layer('tee', 2), layer('jeans', 1), layer('hoodie', 5)]
  expect(drawOrder(layers, closet).map((d) => `${d.item.id} ${d.part}`))
    .toEqual(['coat back', 'hoodie back', 'jeans front', 'tee front', 'hoodie front', 'coat front'])
})
test('items that are gone for good are left out, and a changed type does no harm', () => {
  const layers = [layer('gone', 0), layer('tee', 1), layer('coat', 2)]
  const changed = [item('tee', null), item('coat', 'shoes', full)]
  expect(drawOrder(layers, changed).map((d) => `${d.item.id} ${d.part}`)).toEqual(['tee front', 'coat back', 'coat front'])
  expect(drawOrder(layers, [])).toEqual([])
})
test('only tops, jumpers and jackets can open at the front', () => {
  expect(closet.filter(canZip).map((i) => i.id)).toEqual(['tee', 'hoodie', 'coat'])
  expect(canZip(item('x', null))).toBe(false)
})

test('shirts can have buttons, like jackets and jumpers have zips', () => {
  const can = (type: 'top' | 'jumper' | 'jacket' | 'bottom' | 'dress') => canZip(makeItem({ type }))
  expect([can('top'), can('jumper'), can('jacket'), can('bottom'), can('dress')]).toEqual([true, true, true, false, false])
})
