import { expect, test } from 'vitest'
import { cutPhoto, maskFrom, moveZip, placeMask, scaleMask } from './cut'
import { NO_ADJUST } from './adjust'
import { at, block, solid } from '../test/pixels'

const photo = solid(200, 200, [90, 120, 160, 255])
const box = { x: 50, y: 60, w: 80, h: 100 }

test('crops to the item with a small margin and keeps its colors', () => {
  const cut = cutPhoto(photo, maskFrom(block(200, 200, box)), NO_ADJUST)!
  expect(cut.crop).toEqual({ x: 48, y: 58, w: 84, h: 104 })
  expect(cut.image.width).toBe(84)
  expect(at(cut.image, 42, 52)).toEqual([90, 120, 160, 255])
  expect(at(cut.image, 0, 0)[3]).toBe(0)
})
test('an empty mask gives nothing to show', () => {
  expect(cutPhoto(photo, new Uint8ClampedArray(200 * 200), NO_ADJUST)).toBeNull()
})
test('color settings are applied to the original, so repeating them does not pile up', () => {
  const mask = maskFrom(block(200, 200, box))
  const warm = { ...NO_ADJUST, warmth: 0.5 }
  const once = cutPhoto(photo, mask, warm)!
  expect(at(cutPhoto(photo, mask, warm)!.image, 40, 40)).toEqual(at(once.image, 40, 40))
  expect(at(once.image, 40, 40)[0]).toBeGreaterThan(90)
})
test('a saved cut-out can be laid back over its original photo', () => {
  const cut = cutPhoto(photo, maskFrom(block(200, 200, box)), NO_ADJUST)!
  const mask = placeMask(cut.image, cut.crop, 200, 200)
  expect(mask[100 * 200 + 90]).toBe(255)
  expect(mask[10 * 200 + 10]).toBe(0)
  expect(cutPhoto(photo, mask, NO_ADJUST)!.crop).toEqual(cut.crop)
})
test('a zip stays on the same spot of the item when the crop changes', () => {
  const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
  expect(moveZip(zip, { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 200, h: 100 })).toEqual({
    top: { x: 0.25, y: 0 }, bottom: { x: 0.25, y: 1 } })
  expect(moveZip(zip, { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 20, w: 100, h: 50 })).toEqual({
    top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } })
})
test('a mask is stretched to the size of the original photo', () => {
  const small = maskFrom(block(100, 100, { x: 25, y: 30, w: 40, h: 50 }))
  const big = scaleMask(small, 100, 100, 200, 201)
  expect(big).toHaveLength(200 * 201)
  const { crop } = cutPhoto(solid(200, 201, [1, 2, 3, 255]), big, NO_ADJUST)!
  expect(Math.abs(crop.x + crop.w / 2 - 90)).toBeLessThanOrEqual(1)
  expect(Math.abs(crop.y + crop.h / 2 - 110)).toBeLessThanOrEqual(1)
  expect(Math.abs(crop.w - 84)).toBeLessThanOrEqual(5) // the stretched edge is a little softer
  expect(Math.abs(crop.h - 104)).toBeLessThanOrEqual(5)
  expect(big[100 * 200 + 90]).toBe(255)
  expect(big[10 * 200 + 10]).toBe(0)
})
test('a mask that already fits is left exactly as it is', () => {
  const mask = maskFrom(block(50, 40, { x: 5, y: 5, w: 20, h: 20 }))
  expect(scaleMask(mask, 50, 40, 50, 40)).toEqual(mask)
})
